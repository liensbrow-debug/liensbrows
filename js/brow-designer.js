/* LiensBrow - Brow Designer
 * Canvas-renderer voor wenkbrauwen op een fotorealistisch model of op de eigen selfie van de klant.
 * Gezichtsherkenning (MediaPipe Face Mesh) draait volledig op het apparaat van de klant.
 * Foto's worden nooit geupload of opgeslagen. */
(function () {
  'use strict';
  var root = document.getElementById('bdx');
  if (!root) return;
  var $ = function (s, r) { return (r || root).querySelector(s) || document.querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || root).querySelectorAll(s)); };

  /* ---------- opties ---------- */
  var SHAPES = {
    natural:  { n: 'Natural',  ua: .48, a: .085, s: .02,  d: -.03, k: 0 },
    soft:     { n: 'Soft Arch', ua: .52, a: .12,  s: .02,  d: -.07, k: 0 },
    high:     { n: 'High Arch', ua: .56, a: .19,  s: .02,  d: -.12, k: .25 },
    straight: { n: 'Straight', ua: .35, a: .03,  s: .025, d: .0,   k: 0 },
    round:    { n: 'Round',    ua: .5,  a: .15,  s: .0,   d: -.10, k: 0 },
    angled:   { n: 'Angled',   ua: .6,  a: .17,  s: .02,  d: -.15, k: 1 }
  };
  var THICK = [
    { n: 'Extra dun', f: .075 }, { n: 'Dun', f: .105 }, { n: 'Medium', f: .14 },
    { n: 'Vol', f: .175 }, { n: 'Extra vol', f: .21 }
  ];
  var COLORS = {
    light:    { n: 'Light Brown',  c: '#966143' },
    medium:   { n: 'Medium Brown', c: '#6e4a2e' },
    dark:     { n: 'Dark Brown',   c: '#4a2f1c' },
    choc:     { n: 'Chocolate',    c: '#3b2318' },
    black:    { n: 'Black Brown',  c: '#1f1410' },
    custom:   { n: 'Custom',       c: '#6e4a2e' }
  };
  var TECH = {
    shaping:    { n: 'Brow Shaping',    d: 'Vorm en lijn, zonder kleur' },
    mapping:    { n: 'Brow Mapping',    d: 'Met meetlijnen op je gezicht' },
    tint:       { n: 'Brow Tint',       d: 'Diepere kleur in je haartjes' },
    hybrid:     { n: 'Hybrid Brows',    d: 'Haartjes met zachte vulling' },
    lamination: { n: 'Brow Lamination', d: 'Omhoog geborsteld, glanzend' },
    henna:      { n: 'Henna Brows',     d: 'Huidkleuring met haartjes' }
  };
  var DEFAULT = { shape: 'soft', thick: 3, color: 'dark', custom: '#6e4a2e', tech: 'hybrid' };
  var st = JSON.parse(JSON.stringify(DEFAULT));

  /* ---------- hulpfuncties ---------- */
  function hex2rgb(h) { var n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
  function curColor() { return st.color === 'custom' ? st.custom : COLORS[st.color].c; }
  function colorName() { return st.color === 'custom' ? 'Custom (' + st.custom.toUpperCase() + ')' : COLORS[st.color].n; }
  function rngMaker(seed) { var s = seed >>> 0; return function () { s = (s + 0x6D2B79F5) >>> 0; var t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  function yfun(sh, u) {
    var t, sm, ln;
    if (u <= sh.ua) { t = u / sh.ua; sm = Math.sin(t * Math.PI / 2); ln = t; return sh.s + (sh.a - sh.s) * (sm * (1 - sh.k) + ln * sh.k); }
    t = (u - sh.ua) / (1 - sh.ua); sm = Math.cos(t * Math.PI / 2); ln = 1 - t;
    return sh.d + (sh.a - sh.d) * (sm * (1 - sh.k) + ln * sh.k);
  }
  function prof(u) {
    if (u < .15) return .78 + .22 * (u / .15);
    if (u < .55) return 1;
    return 1 - .88 * Math.pow((u - .55) / .45, 1.3);
  }
  /* zachte vorm tekenen zonder ctx.filter (werkt ook in Safari): schaduw-truc */
  function softPoly(ctx, pts, rgba, blur, W) {
    ctx.save();
    ctx.shadowColor = rgba; ctx.shadowBlur = blur; ctx.shadowOffsetX = W + 50; ctx.shadowOffsetY = 0;
    ctx.fillStyle = rgba; ctx.beginPath();
    pts.forEach(function (p, i) { if (i) ctx.lineTo(p.x - W - 50, p.y); else ctx.moveTo(p.x - W - 50, p.y); });
    ctx.closePath(); ctx.fill(); ctx.restore();
  }

  /* ---------- geometrie uit landmarks ---------- */
  var SIDES = [
    { up: [70, 63, 105, 66, 107], lo: [46, 53, 52, 65, 55], inA: [107, 55], tA: [70, 46], eyeO: 33, eyeI: 133, ala: 129, iris: 468 },
    { up: [300, 293, 334, 296, 336], lo: [276, 283, 282, 295, 285], inA: [336, 285], tA: [300, 276], eyeO: 263, eyeI: 362, ala: 358, iris: 473 }
  ];
  function geometry(lm, W, H) {
    function P(i) { return { x: lm[i][0] * W, y: lm[i][1] * H }; }
    function avg(a) { var x = 0, y = 0; a.forEach(function (i) { var p = P(i); x += p.x; y += p.y; }); return { x: x / a.length, y: y / a.length }; }
    return SIDES.map(function (sd) {
      var Pi = avg(sd.inA), Pt = avg(sd.tA);
      var dx = Pt.x - Pi.x, dy = Pt.y - Pi.y, L = Math.sqrt(dx * dx + dy * dy);
      var e1 = { x: dx / L, y: dy / L }, e2 = { x: e1.y, y: -e1.x };
      if (e2.y > 0) { e2.x = -e2.x; e2.y = -e2.y; }
      var th = 0; for (var i = 0; i < sd.up.length; i++) { var a = P(sd.up[i]), b = P(sd.lo[i]); th += Math.hypot(a.x - b.x, a.y - b.y); } th /= sd.up.length;
      var io = P(sd.eyeO), ii = P(sd.eyeI), ic = P(sd.iris), ir = Math.hypot(P(sd.iris + 1).x - ic.x, P(sd.iris + 1).y - ic.y);
      var od = { x: io.x - ii.x, y: io.y - ii.y }, om = Math.hypot(od.x, od.y); od.x /= om; od.y /= om;
      return {
        Pi: Pi, Pt: Pt, L: L, e1: e1, e2: e2, th: th,
        up: sd.up.map(P), lo: sd.lo.map(P), ala: P(sd.ala), eyeO: io, eyeI: ii,
        irisOut: { x: ic.x + od.x * ir, y: ic.y + od.y * ir }
      };
    });
  }

  /* ---------- bestaande wenkbrauwen onzichtbaar maken (kloon van huid erboven) ---------- */
  function eraseBrows(srcCanvas, geo) {
    var W = srcCanvas.width, H = srcCanvas.height;
    var out = document.createElement('canvas'); out.width = W; out.height = H;
    var octx = out.getContext('2d'); octx.drawImage(srcCanvas, 0, 0);
    var sdata = srcCanvas.getContext('2d').getImageData(0, 0, W, H).data;
    var odata = octx.getImageData(0, 0, W, H); var d = odata.data;
    geo.forEach(function (g) {
      var poly = g.up.concat(g.lo.slice().reverse());
      var cx = 0, cy = 0; poly.forEach(function (p) { cx += p.x; cy += p.y; }); cx /= poly.length; cy /= poly.length;
      var grow = poly.map(function (p) { return { x: cx + (p.x - cx) * 1.12, y: cy + (p.y - cy) * 1.75 - g.th * .1 }; });
      var m = document.createElement('canvas'); m.width = W; m.height = H;
      var mc = m.getContext('2d');
      var blur = Math.max(2, g.th * .42);
      softPoly(mc, grow, 'rgba(255,255,255,1)', blur, W);
      softPoly(mc, grow, 'rgba(255,255,255,1)', blur * .5, W);
      var md = mc.getImageData(0, 0, W, H).data;
      var pad = Math.ceil(blur * 2 + 4);
      var X0 = Math.max(0, Math.floor(Math.min.apply(null, grow.map(function (p) { return p.x; })) - pad)), X1 = Math.min(W - 1, Math.ceil(Math.max.apply(null, grow.map(function (p) { return p.x; })) + pad));
      var Y0 = Math.max(0, Math.floor(Math.min.apply(null, grow.map(function (p) { return p.y; })) - pad)), Y1 = Math.min(H - 1, Math.ceil(Math.max.apply(null, grow.map(function (p) { return p.y; })) + pad));
      var bw = X1 - X0 + 1, bh = Y1 - Y0 + 1, n = bw * bh;
      var R = new Float32Array(n), G = new Float32Array(n), B = new Float32Array(n), unk = new Uint8Array(n), al = new Float32Array(n);
      var xx, yy, i;
      for (yy = 0; yy < bh; yy++) for (xx = 0; xx < bw; xx++) {
        i = yy * bw + xx; var gi = ((yy + Y0) * W + (xx + X0)) * 4;
        R[i] = sdata[gi]; G[i] = sdata[gi + 1]; B[i] = sdata[gi + 2];
        al[i] = md[gi + 3] / 255; unk[i] = al[i] > .07 ? 1 : 0;
      }
      // 1) kolom voor kolom lineair invullen tussen bekende huid boven en onder
      for (xx = 0; xx < bw; xx++) {
        yy = 0;
        while (yy < bh) {
          if (!unk[yy * bw + xx]) { yy++; continue; }
          var ys = yy; while (yy < bh && unk[yy * bw + xx]) yy++;
          var ye = yy - 1, ia = ys - 1 >= 0 ? (ys - 1) * bw + xx : -1, ib = ye + 1 < bh ? (ye + 1) * bw + xx : -1;
          if (ia < 0 && ib < 0) continue; if (ia < 0) ia = ib; if (ib < 0) ib = ia;
          for (var y2 = ys; y2 <= ye; y2++) { var t = (y2 - ys + 1) / (ye - ys + 2), j = y2 * bw + xx; R[j] = R[ia] * (1 - t) + R[ib] * t; G[j] = G[ia] * (1 - t) + G[ib] * t; B[j] = B[ia] * (1 - t) + B[ib] * t; }
        }
      }
      // 2) zacht gladstrijken van de ingevulde zone
      for (var it = 0; it < 50; it++) {
        for (yy = 1; yy < bh - 1; yy++) for (xx = 1; xx < bw - 1; xx++) {
          i = yy * bw + xx; if (!unk[i]) continue;
          R[i] = (R[i - 1] + R[i + 1] + R[i - bw] + R[i + bw]) * .25; G[i] = (G[i - 1] + G[i + 1] + G[i - bw] + G[i + bw]) * .25; B[i] = (B[i - 1] + B[i + 1] + B[i - bw] + B[i + bw]) * .25;
        }
      }
      // 3) mengen met zachte rand en fijne huidkorrel
      var rn = rngMaker(99);
      for (yy = 0; yy < bh; yy++) for (xx = 0; xx < bw; xx++) {
        i = yy * bw + xx; var a2 = Math.min(1, al[i] * 1.2); if (a2 < .02) continue;
        var gi2 = ((yy + Y0) * W + (xx + X0)) * 4, gr = (rn() - .5) * 7 * a2;
        d[gi2] = d[gi2] * (1 - a2) + (R[i] + gr) * a2; d[gi2 + 1] = d[gi2 + 1] * (1 - a2) + (G[i] + gr) * a2; d[gi2 + 2] = d[gi2 + 2] * (1 - a2) + (B[i] + gr) * a2;
      }
    });
    octx.putImageData(odata, 0, 0);
    return out;
  }

  /* ---------- wenkbrauw tekenen ---------- */
  function drawBrow(ctx, g, W, sideIdx) {
    var sh = SHAPES[st.shape], TH = THICK[st.thick - 1].f, col = hex2rgb(curColor()), tech = st.tech;
    var L = g.L, N = 64, C = [], i, u;
    for (i = 0; i <= N; i++) {
      u = i / N;
      C.push({ x: g.Pi.x + g.e1.x * L * u + g.e2.x * L * yfun(sh, u), y: g.Pi.y + g.e1.y * L * u + g.e2.y * L * yfun(sh, u), u: u, T: L * TH * prof(u) });
    }
    for (i = 0; i <= N; i++) {
      var a = C[Math.max(0, i - 1)], b = C[Math.min(N, i + 1)], tx = b.x - a.x, ty = b.y - a.y, tm = Math.hypot(tx, ty) || 1;
      C[i].tx = tx / tm; C[i].ty = ty / tm; var nx = ty / tm, ny = -tx / tm; if (ny > 0) { nx = -nx; ny = -ny; } C[i].nx = nx; C[i].ny = ny;
    }
    function rgba(al, k) { var f = k || 1; return 'rgba(' + Math.min(255, Math.round(col[0] * f)) + ',' + Math.min(255, Math.round(col[1] * f)) + ',' + Math.min(255, Math.round(col[2] * f)) + ',' + al + ')'; }
    function fill(widthF, alpha, blur, front) {
      var up = [], lo = [];
      C.forEach(function (p) { var h = p.T * widthF / 2; up.push({ x: p.x + p.nx * h, y: p.y + p.ny * h }); lo.unshift({ x: p.x - p.nx * h, y: p.y - p.ny * h }); });
      softPoly(ctx, up.concat(lo), rgba(alpha), blur, W);
    }
    // zachte vulling
    if (tech === 'tint') fill(.9, .16, L * .018);
    if (tech === 'hybrid') { fill(.82, .20, L * .022); fill(.5, .26, L * .02); }
    if (tech === 'henna') { fill(1.15, .30, L * .03); }
    // haartjes
    var dens = { shaping: .7, mapping: .7, tint: 1, hybrid: .85, lamination: 1.05, henna: .6 }[tech];
    var alphaK = { shaping: .62, mapping: .62, tint: .9, hybrid: .8, lamination: .85, henna: .6 }[tech];
    var count = Math.round(L * 2.3 * dens * (.7 + TH * 1.8));
    var rnd = rngMaker(1234 + sideIdx * 77), up = Math.PI / 180;
    ctx.save(); ctx.lineCap = 'round';
    for (i = 0; i < count; i++) {
      u = rnd(); var v = (rnd() + rnd() - 1) * .96;
      var idx = Math.min(N, Math.round(u * N)), p = C[idx];
      var bx = p.x + p.nx * v * p.T * .5, by = p.y + p.ny * v * p.T * .5;
      var ang = (u < .35 ? (1 - u / .35) * 58 : 0) + (tech === 'lamination' ? 16 * (1 - u * .6) : 0) + (rnd() - .5) * 14 - (u > .6 ? (u - .6) * 14 : 0);
      var ar = ang * up, ca = Math.cos(ar), sa = Math.sin(ar);
      var dx = p.tx * ca + p.nx * sa, dy = p.ty * ca + p.ny * sa;
      var len = L * (.085 + .045 * rnd()) * (.65 + .35 * prof(u));
      var ex = bx + dx * len, ey = by + dy * len, mx = bx + dx * len * .5 + p.nx * len * .06, my = by + dy * len * .5 + p.ny * len * .06;
      var w = Math.max(.9, L * (.0042 + rnd() * .0028)), light = .84 + rnd() * .34;
      ctx.strokeStyle = rgba((alphaK * (.55 + .45 * rnd())).toFixed(3), light);
      ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(bx, by); ctx.quadraticCurveTo(mx, my, ex, ey); ctx.stroke();
      if (tech === 'lamination' && rnd() < .55) {
        ctx.strokeStyle = 'rgba(255,238,220,.20)'; ctx.lineWidth = Math.max(.7, w * .35);
        ctx.beginPath(); ctx.moveTo(bx + p.nx * w * .3, by + p.ny * w * .3); ctx.quadraticCurveTo(mx, my, ex, ey); ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawGuides(ctx, geo, W) {
    var fs = Math.max(13, W * .016), sh = SHAPES[st.shape];
    geo.forEach(function (g) {
      function line(a, b, c) { ctx.strokeStyle = c; ctx.lineWidth = Math.max(1.6, W * .0022); ctx.setLineDash([W * .009, W * .008]); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.setLineDash([]); }
      function dot(p, c) { ctx.fillStyle = '#fff'; ctx.strokeStyle = c; ctx.lineWidth = Math.max(2, W * .003); ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(4, W * .0055), 0, 7); ctx.fill(); ctx.stroke(); }
      function toY(a, b, y) { var k = (y - a.y) / (b.y - a.y); return { x: a.x + (b.x - a.x) * k, y: y }; }
      var yArch = g.Pi.y + g.e1.y * g.L * sh.ua + g.e2.y * g.L * yfun(sh, sh.ua);
      var begin = { x: g.ala.x, y: g.Pi.y }, arch = toY(g.ala, g.irisOut, yArch), end = toY(g.ala, g.eyeO, g.Pt.y);
      line(g.ala, begin, '#c8553d'); line(g.ala, arch, '#d6a13a'); line(g.ala, end, '#3f8a72');
      dot(begin, '#c8553d'); dot(arch, '#d6a13a'); dot(end, '#3f8a72');
      ctx.font = '600 ' + fs + 'px Inter, sans-serif'; ctx.textAlign = 'center'; ctx.lineJoin = 'round';
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(255,255,255,.9)';
      [[begin, 'begin'], [arch, 'boog'], [end, 'einde']].forEach(function (t) { ctx.strokeText(t[1], t[0].x, t[0].y - W * .016); ctx.fillStyle = '#3a2616'; ctx.fillText(t[1], t[0].x, t[0].y - W * .016); });
    });
  }

  /* ---------- weergave ---------- */
  var cvNa = $('#bdxNa'), cvVoor = $('#bdxVoor'), photo = $('#bdxPhoto'), handle = $('#bdxHandle'), loader = $('#bdxLoad'), statusEl = $('#bdxStatus');
  var base = null; // {orig:canvas, clean:canvas, geo:[], W,H, source:'model'|'selfie'}
  var split = 50; // % Voor links

  function setSplit(p) {
    split = Math.max(0, Math.min(100, p));
    cvVoor.style.clipPath = 'inset(0 ' + (100 - split) + '% 0 0)';
    handle.style.left = split + '%';
    handle.setAttribute('aria-valuenow', Math.round(split));
    $$('.bdx-vn button').forEach(function (b) { b.setAttribute('aria-pressed', (b.dataset.v === 'voor' && split > 90) || (b.dataset.v === 'na' && split < 10)); });
  }
  function render() {
    if (!base) return;
    var W = base.W, H = base.H;
    cvNa.width = W; cvNa.height = H; var ctx = cvNa.getContext('2d');
    ctx.drawImage(base.clean, 0, 0);
    base.geo.forEach(function (g, i) { drawBrow(ctx, g, W, i); });
    if (st.tech === 'mapping') drawGuides(ctx, base.geo, W);
    $('#bdxSum').innerHTML = '<b>' + TECH[st.tech].n + '</b> · ' + SHAPES[st.shape].n + ' · ' + THICK[st.thick - 1].n + ' · ' + colorName();
    $('#bdxSend').href = waLink();
  }
  function setBase(img, lm, source) {
    var W = img.width, H = img.height;
    var orig = document.createElement('canvas'); orig.width = W; orig.height = H; orig.getContext('2d').drawImage(img, 0, 0);
    var geo = geometry(lm, W, H);
    var clean = eraseBrows(orig, geo);
    base = { orig: orig, clean: clean, geo: geo, W: W, H: H, source: source };
    cvVoor.width = W; cvVoor.height = H; cvVoor.getContext('2d').drawImage(orig, 0, 0);
    render(); refreshThumbs();
  }

  /* ---------- WhatsApp ---------- */
  function designText() {
    return 'Mijn ontwerp:\n• Techniek: ' + TECH[st.tech].n + '\n• Vorm: ' + SHAPES[st.shape].n + '\n• Dikte: ' + THICK[st.thick - 1].n + '\n• Kleur: ' + colorName();
  }
  function waLink() {
    var msg = 'Hoi LiensBrow! Ik heb mijn wenkbrauwen ontworpen met de Brow Designer op jullie website.\n\n' + designText() + '\n\nKan ik een afspraak maken?';
    return 'https://wa.me/31613310529?text=' + encodeURIComponent(msg);
  }

  /* ---------- UI: tegels ---------- */
  /* ---------- close-up thumbnails (echt gerenderd op het gezicht) ---------- */
  var tcv = document.createElement('canvas'), thumbT = 0;
  function paintThumb(cv, ov) {
    if (!base) return;
    var g = base.geo[1], tw = Math.round(g.L * 1.5), th = Math.round(tw * .625);
    var cx = (g.Pi.x + g.Pt.x) / 2, cy = (g.Pi.y + g.Pt.y) / 2 + g.L * .02, x0 = Math.round(cx - tw / 2), y0 = Math.round(cy - th / 2);
    tcv.width = tw; tcv.height = th;
    var c = tcv.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, tw, th);
    c.drawImage(base.clean, -x0, -y0);
    var keep = st; st = Object.assign({}, st, ov);
    if (st.tech === 'mapping' && !(ov && ov.tech)) st.tech = 'hybrid';
    c.translate(-x0, -y0);
    drawBrow(c, g, base.W, 1);
    if (st.tech === 'mapping') drawGuides(c, [g], base.W);
    st = keep;
    var x = cv.getContext('2d'); x.clearRect(0, 0, cv.width, cv.height); x.drawImage(tcv, 0, 0, cv.width, cv.height);
  }
  /* Echte macrofoto's per vorm: zet bestanden in images/ als brow-natural.jpg, brow-soft.jpg, brow-high.jpg,
     brow-straight.jpg, brow-round.jpg, brow-angled.jpg en zet de sleutels hieronder in de lijst. Alleen foto's met licentie of eigen werk. */
  var PHOTO_SHAPES = [];
  function applyPhotos() {
    PHOTO_SHAPES.forEach(function (k) {
      var th = $('#bdxShape [data-v="' + k + '"] .th'); if (!th) return;
      var im = new Image(); im.alt = SHAPES[k].n + ' wenkbrauw'; im.decoding = 'async'; im.loading = 'lazy';
      im.onload = function () { th.classList.add('photo'); th.appendChild(im); };
      im.src = 'images/brow-' + k + '.jpg';
    });
  }
  function refreshThumbs() {
    cancelAnimationFrame(thumbT);
    thumbT = requestAnimationFrame(function () {
      if (!base) return;
      $$('.bdx-pane:not([hidden]) canvas[data-k]').forEach(function (cv) {
        if (cv.closest('.th.photo')) return;
        var o = {}; var k = cv.dataset.k, v = cv.dataset.v;
        if (k === 'thick') o.thick = +v; else o[k] = v;
        if (k === 'color' && v === 'custom') o.custom = st.custom;
        paintThumb(cv, o);
      });
    });
  }
  function thumbHtml(k, v) { return '<span class="th"><canvas width="260" height="162" data-k="' + k + '" data-v="' + v + '" aria-hidden="true"></canvas></span>'; }
  function buildTiles() {
    var box = $('#bdxShape');
    Object.keys(SHAPES).forEach(function (k) { var b = document.createElement('button'); b.type = 'button'; b.className = 'bdx-tile'; b.dataset.v = k; b.innerHTML = thumbHtml('shape', k) + '<span class="nm">' + SHAPES[k].n + '</span>'; box.appendChild(b); });
    box = $('#bdxThick');
    THICK.forEach(function (t, i) { var b = document.createElement('button'); b.type = 'button'; b.className = 'bdx-tile'; b.dataset.v = i + 1; b.innerHTML = thumbHtml('thick', i + 1) + '<span class="nm">' + t.n + '</span>'; box.appendChild(b); });
    box = $('#bdxColor');
    Object.keys(COLORS).forEach(function (k) {
      if (k === 'custom') {
        var l = document.createElement('label'); l.className = 'bdx-sw'; l.dataset.v = 'custom'; l.innerHTML = '<i class="cust"></i><span class="nm">Custom</span><input type="color" id="bdxCustom" value="' + st.custom + '" aria-label="Eigen kleur kiezen">'; box.appendChild(l);
      } else { var b = document.createElement('button'); b.type = 'button'; b.className = 'bdx-sw'; b.dataset.v = k; b.setAttribute('aria-label', COLORS[k].n); b.innerHTML = '<i style="--c:' + COLORS[k].c + '"></i><span class="nm">' + COLORS[k].n + '</span>'; box.appendChild(b); }
    });
    box = $('#bdxTech');
    Object.keys(TECH).forEach(function (k) { var b = document.createElement('button'); b.type = 'button'; b.className = 'bdx-tile tech'; b.dataset.v = k; b.innerHTML = thumbHtml('tech', k) + '<span class="nm"><b>' + TECH[k].n + '</b><em>' + TECH[k].d + '</em></span>'; box.appendChild(b); });
  }
  function syncUI() {
    $$('#bdxShape .bdx-tile').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.v === st.shape); });
    $$('#bdxThick .bdx-tile').forEach(function (b) { b.setAttribute('aria-pressed', +b.dataset.v === st.thick); });
    $$('#bdxColor .bdx-sw').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.v === st.color); });
    $$('#bdxTech .bdx-tile').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.v === st.tech); });
    var c = $('#bdxColor .cust'); if (c) c.style.background = st.custom;
    var ci = $('#bdxCustom'); if (ci) ci.value = st.custom;
    var r = $('#bdxThickR'); if (r) { r.value = st.thick; r.style.setProperty('--p', ((st.thick - 1) / 4 * 100) + '%'); $('#bdxThickN').textContent = THICK[st.thick - 1].n; }
    var cp = $('#bdxColorN'); if (cp) cp.textContent = colorName();
  }
  function recolorIcons() { }
  function change() { syncUI(); render(); refreshThumbs(); }

  /* tabs */
  function showTab(name) {
    $$('.bdx-tabs [role=tab]').forEach(function (t) { var on = t.dataset.tab === name; t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1; });
    $$('.bdx-pane').forEach(function (p) { p.hidden = p.dataset.pane !== name; });
    var T = { shape: ['01 / 04', 'Kies je vorm'], thick: ['02 / 04', 'Bepaal de dikte'], color: ['03 / 04', 'Kies je kleur'], tech: ['04 / 04', 'Kies je techniek'] }[name];
    var se = $('#bdxStepN'); if (se) { se.textContent = T[0]; $('#bdxStep').textContent = T[1]; }
    refreshThumbs();
  }

  /* ---------- bewaren / opnieuw ---------- */
  function save() {
    try { localStorage.setItem('lb_brow_design', JSON.stringify(st)); } catch (e) { toast('Opslaan lukt niet in deze browser.'); return; }
    toast('Ontwerp bewaard op dit apparaat.');
  }
  function load() {
    try { var s = JSON.parse(localStorage.getItem('lb_brow_design') || 'null'); if (s && SHAPES[s.shape] && TECH[s.tech] && COLORS[s.color] && s.thick >= 1 && s.thick <= 5) { st = { shape: s.shape, thick: +s.thick, color: s.color, custom: /^#[0-9a-f]{6}$/i.test(s.custom) ? s.custom : DEFAULT.custom, tech: s.tech }; return true; } } catch (e) { }
    return false;
  }
  var toastT;
  function toast(msg) { var t = $('#bdxToast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('on'); }, 2600); }
  function reset() { st = JSON.parse(JSON.stringify(DEFAULT)); try { localStorage.removeItem('lb_brow_design'); } catch (e) { } change(); setSplit(50); toast('Opnieuw begonnen.'); }

  /* ---------- model laden ---------- */
  var modelLM = null, modelImg = null;
  function loadModel() {
    loader.hidden = false; statusEl.textContent = '';
    var img = new Image(); img.decoding = 'async';
    var pimg = new Promise(function (res, rej) { img.onload = res; img.onerror = rej; img.src = 'images/model.jpg'; });
    var plm = fetch('js/model-lm.json').then(function (r) { return r.json(); });
    return Promise.all([pimg, plm]).then(function (r) { modelImg = img; modelLM = r[1]; setBase(img, modelLM, 'model'); loader.hidden = true; }).catch(function () { loader.hidden = false; loader.textContent = 'Het modelbeeld kon niet laden. Ververs de pagina.'; });
  }

  /* ---------- selfie ---------- */
  var fmPromise = null, fm = null, fmResolve = null;
  function loadFaceMesh() {
    if (fmPromise) return fmPromise;
    fmPromise = new Promise(function (res, rej) {
      var s = document.createElement('script'); s.src = 'vendor/facemesh/face_mesh.js';
      s.onload = function () {
        try {
          fm = new window.FaceMesh({ locateFile: function (f) { return 'vendor/facemesh/' + f; } });
          fm.setOptions({ maxNumFaces: 1, refineLandmarks: true, minDetectionConfidence: .5 });
          fm.onResults(function (r) { if (fmResolve) { var f = fmResolve; fmResolve = null; f(r.multiFaceLandmarks && r.multiFaceLandmarks[0] ? r.multiFaceLandmarks[0].map(function (p) { return [p.x, p.y]; }) : null); } });
          res();
        } catch (e) { rej(e); }
      };
      s.onerror = function () { rej(new Error('load')); };
      document.head.appendChild(s);
    }).catch(function (e) { fmPromise = null; throw e; });
    return fmPromise;
  }
  function detect(canvas) { return new Promise(function (res, rej) { fmResolve = res; fm.send({ image: canvas }).catch(rej); }); }
  function setStatus(msg, bad) { statusEl.textContent = msg; statusEl.className = 'bdx-status' + (bad ? ' bad' : ''); }

  function handleFile(file) {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type) && !/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)) { setStatus('Kies een foto (jpg, png of webp).', true); return; }
    if (file.size > 15 * 1024 * 1024) { setStatus('Die foto is te groot (maximaal 15 MB).', true); return; }
    loader.hidden = false; loader.textContent = 'Gezicht zoeken… (de eerste keer duurt het even)'; setStatus('');
    var bmpP = window.createImageBitmap ? createImageBitmap(file, { imageOrientation: 'from-image' }) : new Promise(function (res, rej) { var i = new Image(); i.onload = function () { res(i); }; i.onerror = rej; i.src = URL.createObjectURL(file); });
    bmpP.then(function (bmp) {
      var w = bmp.width, h = bmp.height, k = Math.min(1, 1100 / Math.max(w, h));
      var c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); if (bmp.close) bmp.close();
      return loadFaceMesh().then(function () { return detect(c); }).then(function (lm) {
        if (!lm) { setStatus('Ik vind geen gezicht. Gebruik een foto recht van voren, met goed licht en zonder haar voor je wenkbrauwen.', true); loader.hidden = true; return; }
        // kleine controle: voldoende groot en rechtop?
        var le = lm[33], re = lm[263], tilt = Math.abs(Math.atan2((re[1] - le[1]) * c.height, (re[0] - le[0]) * c.width)) * 180 / Math.PI;
        setBase(c, lm, 'selfie'); setSplit(50);
        $('#bdxSelfieBar').hidden = false; $('#bdxUploadBtn').hidden = true;
        setStatus(tilt > 12 ? 'Gelukt. Tip: een foto zonder kanteling geeft een nauwkeuriger resultaat. Je foto blijft op dit apparaat.' : 'Gelukt. Je foto blijft op dit apparaat en wordt niet verstuurd.');
        loader.hidden = true;
      });
    }).catch(function () { setStatus('De foto kon niet worden verwerkt. Probeer een andere foto of ververs de pagina.', true); loader.hidden = true; });
  }
  function clearSelfie() {
    var fi = $('#bdxFile'); fi.value = '';
    $('#bdxSelfieBar').hidden = true; $('#bdxUploadBtn').hidden = false; setStatus('Je foto is van dit apparaat gewist.');
    if (modelImg) setBase(modelImg, modelLM, 'model'); setSplit(50);
  }

  /* ---------- Brow Match overzicht ---------- */
  var dlg = $('#bdxDlg'), lastBlob = null;
  function snapshot(cb) {
    var c = document.createElement('canvas'), k = Math.min(1, 900 / base.W); c.width = Math.round(base.W * k); c.height = Math.round(base.H * k);
    c.getContext('2d').drawImage(cvNa, 0, 0, c.width, c.height);
    // klein merkje
    var x = c.getContext('2d'); x.fillStyle = 'rgba(255,255,255,.88)'; x.font = '600 ' + Math.round(c.width * .028) + 'px Inter, sans-serif'; x.textAlign = 'left'; x.fillText('LiensBrow · mijn ontwerp', c.width * .03, c.height - c.height * .035);
    c.toBlob(function (b) { cb(b, c.toDataURL('image/jpeg', .9)); }, 'image/jpeg', .9);
  }
  function openMatch() {
    snapshot(function (blob, url) {
      lastBlob = blob; $('#bdxPrev').src = url;
      $('#bdxList').innerHTML = [['Techniek', TECH[st.tech].n], ['Vorm', SHAPES[st.shape].n], ['Dikte', THICK[st.thick - 1].n], ['Kleur', colorName()]].map(function (r) { return '<li><span>' + r[0] + '</span><b>' + r[1] + '</b></li>'; }).join('');
      $('#bdxDlgNote').textContent = base.source === 'selfie' ? 'Je foto blijft op je eigen apparaat. Wil je de afbeelding delen, dan doe je dat zelf met de knop hieronder.' : 'Hoe dit op jouw gezicht staat, bepalen we samen met brow mapping tijdens je intake.';
      $('#bdxDlgWa').href = waLink();
      var canShare = false; try { canShare = navigator.canShare && navigator.canShare({ files: [new File([blob], 'x.jpg', { type: 'image/jpeg' })] }); } catch (e) { }
      $('#bdxShare').hidden = !canShare;
      if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
    });
  }
  function download() {
    if (!lastBlob) return; var a = document.createElement('a'); a.href = URL.createObjectURL(lastBlob); a.download = 'liensbrow-mijn-ontwerp.jpg'; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function share() {
    try { var f = new File([lastBlob], 'liensbrow-mijn-ontwerp.jpg', { type: 'image/jpeg' }); navigator.share({ files: [f], text: 'Mijn ontwerp voor LiensBrow\n\n' + designText() }).catch(function () { }); } catch (e) { download(); }
  }

  /* ---------- events ---------- */
  buildTiles(); applyPhotos();
  $('#bdxShape').addEventListener('click', function (e) { var b = e.target.closest('.bdx-tile'); if (b) { st.shape = b.dataset.v; change(); } });
  $('#bdxThick').addEventListener('click', function (e) { var b = e.target.closest('.bdx-tile'); if (b) { st.thick = +b.dataset.v; change(); } });
  $('#bdxColor').addEventListener('click', function (e) { var b = e.target.closest('.bdx-sw'); if (b && b.dataset.v !== 'custom') { st.color = b.dataset.v; change(); } });
  $('#bdxThickR').addEventListener('input', function (e) { st.thick = +e.target.value; change(); });
  $('#bdxCustom').addEventListener('input', function (e) { st.custom = e.target.value; st.color = 'custom'; change(); });
  $('#bdxTech').addEventListener('click', function (e) { var b = e.target.closest('.bdx-tile'); if (b) { st.tech = b.dataset.v; change(); } });
  $$('.bdx-tabs [role=tab]').forEach(function (t, i, all) {
    t.addEventListener('click', function () { showTab(t.dataset.tab); });
    t.addEventListener('keydown', function (e) { var j = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : -1; if (j < 0) return; var n = all[(j + all.length) % all.length]; n.focus(); showTab(n.dataset.tab); e.preventDefault(); });
  });
  $$('.bdx-vn button').forEach(function (b) { b.addEventListener('click', function () { setSplit(b.dataset.v === 'voor' ? 100 : 0); }); });
  $('#bdxReset').addEventListener('click', reset);
  $('#bdxSave').addEventListener('click', save);
  $('#bdxMatch').addEventListener('click', openMatch);
  $('#bdxDlgClose').addEventListener('click', function () { dlg.close(); });
  dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
  $('#bdxDl').addEventListener('click', download);
  $('#bdxShare').addEventListener('click', share);
  // vergelijkingsschuif
  (function () {
    var drag = false;
    function pos(e) { var r = photo.getBoundingClientRect(); setSplit((e.clientX - r.left) / r.width * 100); }
    handle.addEventListener('pointerdown', function (e) { drag = true; handle.setPointerCapture(e.pointerId); pos(e); e.preventDefault(); });
    handle.addEventListener('pointermove', function (e) { if (drag) pos(e); });
    handle.addEventListener('pointerup', function () { drag = false; });
    handle.addEventListener('pointercancel', function () { drag = false; });
    handle.addEventListener('keydown', function (e) { if (e.key === 'ArrowLeft') { setSplit(split - 4); e.preventDefault(); } if (e.key === 'ArrowRight') { setSplit(split + 4); e.preventDefault(); } });
  })();
  // upload
  var consent = $('#bdxConsent'), upBtn = $('#bdxUploadBtn'), file = $('#bdxFile');
  consent.addEventListener('change', function () { upBtn.disabled = !consent.checked; upBtn.setAttribute('aria-disabled', !consent.checked); });
  upBtn.addEventListener('click', function () { if (consent.checked) file.click(); });
  file.addEventListener('change', function () { handleFile(file.files && file.files[0]); });
  $('#bdxClear').addEventListener('click', clearSelfie);
  window.addEventListener('pagehide', function () { file.value = ''; });

  if (load()) { setTimeout(function () { toast('Je bewaarde ontwerp is hersteld.'); }, 900); }
  syncUI(); recolorIcons(); showTab('shape'); setSplit(50);
  // model pas laden als de sectie dichtbij komt (snelle eerste weergave)
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (en) { if (en[0].isIntersecting) { io.disconnect(); loadModel().then(change); } }, { rootMargin: '700px' });
    io.observe(root);
  } else { loadModel().then(change); }
})();
