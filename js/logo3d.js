/* DLF Aesthetics — draaiend 3D L-monogram in het logo linksboven en linksonder (footer).
   Geen externe bibliotheek: een klein WebGL-programma tekent het 3D-model
   (/images/logo-3d.bin). Lukt WebGL niet, dan blijft het gewone logo staan.
   Respecteert "minder beweging" (dan staat het 3D-logo stil). */
(function () {
  'use strict';
  var targets = [];
  var nav = document.querySelector('.nav-logo') || document.querySelector('a.brand');
  if (nav && nav.querySelector('img')) targets.push(Array.prototype.slice.call(nav.querySelectorAll('img')));
  Array.prototype.forEach.call(document.querySelectorAll('img.f-logo'), function (im) { targets.push([im]); }); /* footer, linksonder */
  if (!targets.length || !window.WebGLRenderingContext) return;
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var css = document.createElement('style');
  css.textContent =
    '.lb3d,.nav-logo i.lb3d,a.brand i.lb3d{position:relative;display:inline-block;line-height:0;font-style:normal;flex:none}' +
    '.lb3d canvas{position:absolute;left:-30%;top:-30%;width:160%;height:160%;pointer-events:none;opacity:0;transition:opacity .45s}' +
    '.lb3d img{transition:opacity .45s}.lb3d.on canvas{opacity:1}.lb3d.on img{opacity:0}';
  document.head.appendChild(css);

  /* Load the 3D mesh only after the page itself is done, so it never slows the first paint. */
  function load3d() {
    fetch('/images/logo-3d.bin?v=1').then(function (r) { if (!r.ok) throw 0; return r.arrayBuffer(); })
      .then(function (buf) { targets.forEach(function (imgs) { try { mount(imgs, buf); } catch (e) {} }); })
      .catch(function () { /* keep the normal logo */ });
  }
  function later() { if (window.requestIdleCallback) requestIdleCallback(load3d, { timeout: 2500 }); else setTimeout(load3d, 300); }
  if (document.readyState === 'complete') later(); else window.addEventListener('load', later, { once: true });

  function mount(imgs, buf) {
  var canvas = document.createElement('canvas');
  var gl = canvas.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true });
  if (!gl) return;

  /* --- DOM: wrap the logo image(s); canvas sits on top, a bit larger so the turn never clips --- */
  var wrap = document.createElement('i'); /* not a <span>: the site hides '.nav-logo span' on phones */
  wrap.className = 'lb3d';
  if (!imgs[0].alt) wrap.setAttribute('aria-hidden', 'true'); /* keep the footer alt text readable */
  imgs[0].parentNode.insertBefore(wrap, imgs[0]);
  imgs.forEach(function (im) { wrap.appendChild(im); });
  wrap.appendChild(canvas);
  var mb = getComputedStyle(imgs[0]).marginBottom; /* footer logo: keep its spacing outside the 3D box */
  if (parseFloat(mb)) { wrap.style.marginBottom = mb; imgs[0].style.marginBottom = '0'; }

  /* --- shaders --- */
  var VS =
    'attribute vec3 p;attribute vec3 n;uniform vec3 s;uniform mat3 R;uniform float A;uniform vec3 T;' +
    'varying vec3 vn;varying vec3 vp;' +
    'void main(){vec3 q=vec3(p.x,p.z,-p.y)*vec3(s.x,s.z,s.y)/32767.;' +
    'vec3 w=R*q+T;vn=R*normalize(vec3(n.x,n.z,-n.y));vp=w;' +
    'float d=2.4-w.z;gl_Position=vec4(w.x*A*4.2/d,w.y*4.2/d,(d-2.)/2.,1.);}';
  var FS =
    'precision mediump float;varying vec3 vn;varying vec3 vp;uniform vec3 C;uniform vec3 L2;uniform float K;' +
    'void main(){vec3 N=normalize(vn);if(!gl_FrontFacing)N=-N;vec3 V=normalize(vec3(0.,0.,2.4)-vp);' +
    'vec3 L1=normalize(vec3(-.5,.6,.8));' +
    'float d1=max(dot(N,L1),0.),d2=max(dot(N,normalize(L2)),0.);' +
    'float sp=pow(max(dot(N,normalize(normalize(L2)+V)),0.),40.)*1.4+pow(max(dot(N,normalize(L1+V)),0.),18.)*.35;' +
    'float fr=pow(1.-max(dot(N,V),0.),3.);' +
    'vec3 pearl=mix(vec3(1.,.93,.86),vec3(.86,.9,1.),fr);' +   /* subtle iridescent edge */
    'vec3 c=C*(.42+.55*d1+.25*d2)+K*(sp*vec3(1.,.97,.92)+fr*.35*pearl);' +
    'gl_FragColor=vec4(c,1.);}';
  function sh(t, src) { var o = gl.createShader(t); gl.shaderSource(o, src); gl.compileShader(o); return o; }
  var prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
  gl.useProgram(prog);
  var U = {};
  ['s', 'R', 'A', 'T', 'C', 'L2', 'K'].forEach(function (k) { U[k] = gl.getUniformLocation(prog, k); });

  var count = 0, idxType = gl.UNSIGNED_SHORT;

    var dv = new DataView(buf);
    if (dv.getUint32(0, true) !== 0x4433424c) return; /* 'LB3D' */
    var nv = dv.getUint32(4, true), ni = dv.getUint32(8, true);
    gl.uniform3f(U.s, dv.getFloat32(12, true), dv.getFloat32(16, true), dv.getFloat32(20, true));
    var o = 24, pos = new Int16Array(buf, o, nv * 3); o += nv * 6; o += (4 - o % 4) % 4;
    var nrm = new Int8Array(buf, o, nv * 4); o += nv * 4;
    var big = nv >= 65536;
    if (big && !gl.getExtension('OES_element_index_uint')) return;
    var idx = big ? new Uint32Array(buf.slice(o, o + ni * 4)) : new Uint16Array(buf.slice(o, o + ni * 2));
    idxType = big ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT; count = ni;

    function attr(name, data, size, type, norm) {
      var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      var loc = gl.getAttribLocation(prog, name); gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, type, norm, size === 4 ? 4 : 6, 0);
    }
    attr('p', pos, 3, gl.SHORT, false);
    attr('n', nrm, 4, gl.BYTE, true);
    var ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.enable(gl.DEPTH_TEST);

  /* colour follows the logo image that is currently shown (light on the hero, brown elsewhere) */
  var LIGHT = [0.93, 0.87, 0.81], BROWN = [0.30, 0.19, 0.10];
  var col = LIGHT, gloss = 1, frame = 0;
  function pickColour() {
    var shown = imgs.filter(function (im) { return getComputedStyle(im).display !== 'none'; })[0] || imgs[0];
    var light = /light/.test(shown.getAttribute('src') || '');
    col = light ? LIGHT : BROWN; gloss = light ? 1 : 0.7;
  }

  var visible = true, drawn = false, t0 = performance.now(), rafId = 0, last = 0;
  canvas.addEventListener('webglcontextlost', function () { wrap.classList.remove('on'); });
  function schedule() { if (!rafId && !reduce) rafId = requestAnimationFrame(loop); }
  function start() {
    pickColour();
    if ('IntersectionObserver' in window) new IntersectionObserver(function (e) { visible = e[0].isIntersecting; if (visible) schedule(); }).observe(wrap);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) schedule(); });
    rafId = requestAnimationFrame(loop);
  }

  function loop(now) {
    rafId = 0;
    if (document.hidden || !visible) return;   /* gestopt; wordt opnieuw gestart door observer of visibilitychange */
    if (!reduce) schedule();                    /* precies 1 lopende loop per canvas (geen opstapeling) */
    if (now - last < 32) return;                /* ~30 fps: halveert het renderwerk, blijft vloeiend */
    last = now;
    if (frame++ % 15 === 0) pickColour();
    var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    var w = Math.round(canvas.clientWidth * dpr),
        h = Math.round(canvas.clientHeight * dpr);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    var t = reduce ? 1.2 : (now - t0) / 1000;
    var ry = Math.sin(t * 0.8) * 0.85,               /* turns left/right */
        rx = Math.sin(t * 0.55) * 0.12,              /* gentle tilt */
        cy = Math.cos(ry), sy = Math.sin(ry), cx = Math.cos(rx), sx = Math.sin(rx);
    /* R = Rx * Ry (column-major) */
    gl.uniformMatrix3fv(U.R, false, [cy, sx * sy, -cx * sy, 0, cx, sx, sy, -sx * cy, cx * cy]);
    gl.uniform1f(U.A, h / w);
    gl.uniform3f(U.T, 0, Math.sin(t * 1.2) * 0.012, 0);  /* floats */
    gl.uniform3fv(U.C, col);
    gl.uniform3f(U.L2, Math.sin(t * 1.1) * 1.6, 0.5, 1.0); /* travelling highlight */
    gl.uniform1f(U.K, gloss);
    gl.drawElements(gl.TRIANGLES, count, idxType, 0);
    if (!drawn) { drawn = true; if (!gl.getError()) wrap.classList.add('on'); }
  }
  start();
  }
})();
