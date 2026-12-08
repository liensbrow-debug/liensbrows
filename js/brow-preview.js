/* Brow Preview. De foto blijft op het toestel: gezichtsherkenning en de getekende preview draaien in de browser.
   Alleen als de bezoeker zelf om een AI-versie vraagt, gaat een uitsnede van de wenkbrauwzone naar /api/brow-preview. */
(function () {
  'use strict';
  var WA = 'https://wa.me/31685638763?text=';
  var STYLES = { powder: 'Powder Brows', ombre: 'Ombré Powder Brows', micro: 'Microblading', nano: 'Nano Brows' };
  var MAX_FILE = 10 * 1024 * 1024, TYPES = ['image/jpeg', 'image/png', 'image/webp'], WORK = 1280, AI_PER_DAY = 2;
  /* Face Mesh-punten per wenkbrauw, van de kop (bij de neus) naar de staart */
  var BROWS = [
    { top: [107, 66, 105, 63, 70], bot: [55, 65, 52, 53, 46] },
    { top: [336, 296, 334, 293, 300], bot: [285, 295, 282, 283, 276] }
  ];
  var $ = function (id) { return document.getElementById(id); };
  var el = {
    consent: $('bp-consent'), pick: $('bp-pick'), cam: $('bp-cam'), file: $('bp-file'), fileCam: $('bp-file-cam'), drop: $('bp-drop'),
    msg: $('bp-msg'), styles: $('bp-styles'), stage: $('bp-stage'), before: $('bp-before'), after: $('bp-after'), empty: $('bp-empty'),
    range: $('bp-range'), busy: $('bp-busy'), result: $('bp-result'), label: $('bp-label'), kind: $('bp-kind'), tools: $('bp-tools'),
    dl: $('bp-dl'), del: $('bp-del'), ai: $('bp-ai'), aiBtn: $('bp-ai-btn'), aiMsg: $('bp-ai-msg'), book: $('bp-book'), bookBand: $('bp-book-band')
  };
  var S = { img: null, brows: null, style: null, mesh: null, aiOk: false };

  function say(t, err) { el.msg.textContent = t || ''; el.msg.className = 'bp-msg' + (err ? ' err' : ''); }
  function busy(t) { el.busy.hidden = !t; el.busy.textContent = t || ''; }
  function mk(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function rng(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  /* ---------- foto inlezen ---------- */
  function setEnabled() {
    var ok = el.consent.checked;
    el.pick.disabled = !ok; el.cam.disabled = !ok;
    el.drop.setAttribute('aria-disabled', String(!ok));
  }
  function take(file) {
    if (!file) return;
    if (!el.consent.checked) return say('Vink eerst de toestemming aan.', true);
    if (TYPES.indexOf(file.type) < 0) return say('Dit bestandstype werkt niet. Kies een JPG, PNG of WebP.', true);
    if (file.size > MAX_FILE) return say('Deze foto is groter dan 10 MB. Kies een kleinere foto.', true);
    var url = URL.createObjectURL(file), im = new Image();
    im.onload = function () {
      URL.revokeObjectURL(url);
      var k = Math.min(1, WORK / Math.max(im.naturalWidth, im.naturalHeight));
      var c = mk(Math.round(im.naturalWidth * k), Math.round(im.naturalHeight * k));
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      load(c);
    };
    im.onerror = function () { URL.revokeObjectURL(url); say('Deze foto kon niet worden geopend. Probeer een andere.', true); };
    im.src = url;
  }
  function load(canvas) {
    clearAll(true);
    S.img = canvas;
    fit(el.before, canvas); fit(el.after, canvas);
    el.stage.style.aspectRatio = canvas.width + ' / ' + canvas.height;
    el.empty.hidden = true; el.result.dataset.empty = 'false';
    busy('Je gezicht wordt herkend op je eigen toestel…'); say('');
    detect(canvas).then(function (pts) {
      busy('');
      if (!pts) { say('We konden geen gezicht met twee zichtbare wenkbrauwen vinden. Probeer een foto recht van voren, met goed licht.', true); return; }
      S.brows = BROWS.map(function (b) {
        var f = function (i) { return { x: pts[i].x * canvas.width, y: pts[i].y * canvas.height }; };
        return { top: b.top.map(f), bot: b.bot.map(f) };
      });
      align(canvas);
      el.tools.hidden = false;
      [].forEach.call(el.styles.querySelectorAll('button'), function (b) { b.disabled = false; });
      say('Kies een stijl om je preview te zien.');
      if (S.style) choose(S.style);
    }).catch(function () { busy(''); say('De gezichtsherkenning kon niet starten op dit toestel. Probeer een andere browser.', true); });
  }
  function fit(target, src) { target.width = src.width; target.height = src.height; target.getContext('2d').drawImage(src, 0, 0); }

  /* ---------- gezichtsherkenning (MediaPipe Face Mesh, lokaal gehost) ---------- */
  function mesh() {
    if (S.mesh) return S.mesh;
    S.mesh = new Promise(function (res, rej) {
      var s = document.createElement('script'); s.src = '/vendor/face_mesh/face_mesh.js';
      s.onload = function () {
        try {
          var fm = new window.FaceMesh({ locateFile: function (f) { return '/vendor/face_mesh/' + f; } });
          fm.setOptions({ maxNumFaces: 1, refineLandmarks: false, minDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
          fm.initialize().then(function () { res(fm); }, rej);
        } catch (e) { rej(e); }
      };
      s.onerror = rej; document.head.appendChild(s);
    });
    S.mesh.catch(function () { S.mesh = null; });
    return S.mesh;
  }
  function detect(canvas) {
    return mesh().then(function (fm) {
      return new Promise(function (res, rej) {
        var t = setTimeout(function () { rej(new Error('timeout')); }, 25000);
        fm.onResults(function (r) { clearTimeout(t); res(r.multiFaceLandmarks && r.multiFaceLandmarks[0] ? r.multiFaceLandmarks[0] : null); });
        fm.send({ image: canvas }).catch(function (e) { clearTimeout(t); rej(e); });
      });
    });
  }

  /* ---------- wenkbrauwvorm ---------- */
  function at(b, t) {
    var n = b.top.length - 1, f = Math.max(0, Math.min(n - 1e-6, t * n)), i = Math.floor(f), u = f - i;
    var T = { x: lerp(b.top[i].x, b.top[i + 1].x, u), y: lerp(b.top[i].y, b.top[i + 1].y, u) };
    var B = { x: lerp(b.bot[i].x, b.bot[i + 1].x, u), y: lerp(b.bot[i].y, b.bot[i + 1].y, u) };
    var tx = (b.top[i + 1].x + b.bot[i + 1].x - b.top[i].x - b.bot[i].x) / 2, ty = (b.top[i + 1].y + b.bot[i + 1].y - b.top[i].y - b.bot[i].y) / 2, tl = Math.hypot(tx, ty) || 1;
    var nx = T.x - B.x, ny = T.y - B.y, th = Math.hypot(nx, ny) || 1;
    return { T: T, B: B, tan: { x: tx / tl, y: ty / tl }, nor: { x: nx / th, y: ny / th }, th: th };
  }
  /* De herkenning gaat uit van een gemiddelde wenkbrauw. Hier schuift de vorm naar waar de eigen haartjes echt zitten. */
  function align(canvas) {
    var w = canvas.width, h = canvas.height, d = canvas.getContext('2d').getImageData(0, 0, w, h).data;
    var lum = function (x, y) { x = Math.max(0, Math.min(w - 1, Math.round(x))); y = Math.max(0, Math.min(h - 1, Math.round(y))); var i = (y * w + x) * 4; return 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]; };
    S.brows.forEach(function (b) {
      var th = thick(b), best = 0, bestV = Infinity, base = 0, k, i, j, p, v, off;
      for (k = -5; k <= 10; k++) {
        off = k * th * 0.1; v = 0;
        for (i = 1; i < 12; i++) { p = at(b, i / 12); for (j = 1; j <= 3; j++) v += lum(p.B.x + p.nor.x * (p.th * j / 4 - off), p.B.y + p.nor.y * (p.th * j / 4 - off)); }
        v /= 33; if (k === 0) base = v;
        if (v < bestV) { bestV = v; best = off; }
      }
      if (base - bestV < 5 || !best) return;
      var m = at(b, 0.5), sx = -m.nor.x * best, sy = -m.nor.y * best;
      b.top.concat(b.bot).forEach(function (q) { q.x += sx; q.y += sy; });
    });
  }
  function thick(b) { var s = 0; for (var i = 0; i < 5; i++) s += at(b, i / 4).th; return s / 5; }
  function shape(ctx, b, grow) {
    var pts = [], i, p, g = grow || 1, N = 16;
    for (i = 0; i <= N; i++) { p = at(b, i / N); pts.push({ x: p.B.x + p.nor.x * p.th * (0.5 + 0.5 * g), y: p.B.y + p.nor.y * p.th * (0.5 + 0.5 * g) }); }
    for (i = N; i >= 0; i--) { p = at(b, i / N); pts.push({ x: p.B.x - p.nor.x * p.th * (0.5 * g - 0.5), y: p.B.y - p.nor.y * p.th * (0.5 * g - 0.5) }); }
    ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
    for (i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
  }
  function soften(src, r) {
    var out = mk(src.width, src.height), o = out.getContext('2d');
    if (typeof o.filter === 'string') { o.filter = 'blur(' + r.toFixed(1) + 'px)'; o.drawImage(src, 0, 0); if (o.filter !== 'none') { o.filter = 'none'; return out; } }
    var k = Math.max(2, r), s = mk(Math.max(1, Math.round(src.width / k)), Math.max(1, Math.round(src.height / k)));
    s.getContext('2d').drawImage(src, 0, 0, s.width, s.height);
    o.clearRect(0, 0, out.width, out.height); o.imageSmoothingEnabled = true; o.imageSmoothingQuality = 'high'; o.drawImage(s, 0, 0, out.width, out.height);
    return out;
  }
  function maskOf(grow, blur) {
    var m = mk(S.img.width, S.img.height), c = m.getContext('2d'); c.fillStyle = '#fff';
    S.brows.forEach(function (b) { shape(c, b, grow); c.fill(); });
    return blur ? soften(m, blur) : m;
  }
  /* Pigmentkleur: afgeleid van de donkerste haartjes in de eigen wenkbrauw, zodat de tint bij de persoon past */
  function pigment() {
    var m = maskOf(1, 0), w = m.width, h = m.height, a = m.getContext('2d').getImageData(0, 0, w, h).data, d = S.img.getContext('2d').getImageData(0, 0, w, h).data, px = [], i;
    for (i = 0; i < a.length; i += 16) if (a[i + 3] > 128) px.push([0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2], d[i], d[i + 1], d[i + 2]]);
    if (px.length < 20) return [86, 58, 42];
    px.sort(function (x, y) { return x[0] - y[0]; });
    var n = Math.max(5, Math.floor(px.length * 0.35)), r = 0, g = 0, bl = 0;
    for (i = 0; i < n; i++) { r += px[i][1]; g += px[i][2]; bl += px[i][3]; }
    r /= n; g /= n; bl /= n;
    var lum = 0.3 * r + 0.59 * g + 0.11 * bl, k = Math.max(0.55, Math.min(1.5, 78 / Math.max(1, lum)));
    return [Math.round(Math.min(150, r * k)), Math.round(Math.min(120, g * k)), Math.round(Math.min(105, bl * k))];
  }

  /* ---------- getekende preview per stijl ---------- */
  function draw(style) {
    var w = S.img.width, h = S.img.height, col = pigment(), css = 'rgb(' + col.join(',') + ')', layer = mk(w, h), L = layer.getContext('2d');
    var base = { powder: 0.6, ombre: 0.78, micro: 0.22, nano: 0.28 }[style];
    S.brows.forEach(function (b) {
      var th = thick(b), part = mk(w, h), P = part.getContext('2d'), a0 = at(b, 0), a1 = at(b, 1);
      P.fillStyle = css; shape(P, b, 1.12); P.fill();
      var g = P.createLinearGradient((a0.T.x + a0.B.x) / 2, (a0.T.y + a0.B.y) / 2, (a1.T.x + a1.B.x) / 2, (a1.T.y + a1.B.y) / 2);
      if (style === 'ombre') { g.addColorStop(0, 'rgba(0,0,0,.06)'); g.addColorStop(0.45, 'rgba(0,0,0,.5)'); g.addColorStop(1, 'rgba(0,0,0,1)'); }
      else { g.addColorStop(0, 'rgba(0,0,0,.55)'); g.addColorStop(0.25, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,.92)'); }
      P.globalCompositeOperation = 'destination-in'; P.fillStyle = g; P.fillRect(0, 0, w, h);
      L.globalAlpha = base; L.drawImage(soften(part, Math.max(1.2, th * 0.28)), 0, 0); L.globalAlpha = 1;
      if (style === 'micro' || style === 'nano') strokes(L, b, th, css, style === 'nano');
    });
    var out = mk(w, h), O = out.getContext('2d');
    O.drawImage(S.img, 0, 0); O.globalCompositeOperation = 'multiply'; O.drawImage(layer, 0, 0); O.globalCompositeOperation = 'source-over';
    return out;
  }
  function strokes(L, b, th, css, nano) {
    var R = rng(nano ? 7 : 3), n = nano ? 96 : 60, i, c = css.match(/\d+/g).map(function (v) { return Math.round(v * 0.62); });
    L.save(); L.strokeStyle = 'rgb(' + c.join(',') + ')'; L.lineCap = 'round';
    for (i = 0; i < n; i++) {
      var t = Math.min(1, Math.max(0, (i + R()) / n)), p = at(b, t), up = i % 4 !== 3 || t < 0.5;
      var ang = (up ? lerp(78, 22, t) : -lerp(12, 30, t)) * Math.PI / 180 + (R() - 0.5) * 0.25;
      var len = p.th * (up ? lerp(0.95, 0.75, t) : 0.6) * (0.8 + R() * 0.4);
      var o = up ? R() * 0.3 : 1 - R() * 0.25;
      var x0 = p.B.x + p.nor.x * p.th * o, y0 = p.B.y + p.nor.y * p.th * o;
      var dx = p.tan.x * Math.cos(ang) + p.nor.x * Math.sin(ang), dy = p.tan.y * Math.cos(ang) + p.nor.y * Math.sin(ang);
      var x2 = x0 + dx * len, y2 = y0 + dy * len;
      L.globalAlpha = (nano ? 0.6 : 0.78) * (0.65 + R() * 0.35);
      L.lineWidth = Math.max(0.7, th * (nano ? 0.05 : 0.075) * (0.8 + R() * 0.4));
      L.beginPath(); L.moveTo(x0, y0);
      L.quadraticCurveTo((x0 + x2) / 2 + p.tan.x * len * 0.18, (y0 + y2) / 2 + p.tan.y * len * 0.18, x2, y2); L.stroke();
    }
    L.restore();
  }

  /* ---------- stijl kiezen en tonen ---------- */
  function choose(style) {
    S.style = style;
    [].forEach.call(el.styles.querySelectorAll('button'), function (b) { b.setAttribute('aria-pressed', String(b.dataset.style === style)); });
    if (!S.img || !S.brows) return say('Upload eerst een selfie.');
    show(draw(style), 'Getekende preview, gemaakt op je eigen toestel');
    el.aiMsg.textContent = '';
    say('');
  }
  function show(canvas, kind) {
    fit(el.after, canvas);
    el.label.textContent = STYLES[S.style]; el.kind.textContent = kind;
    el.range.hidden = false; el.dl.hidden = false; el.label.hidden = false; el.kind.hidden = false;
    $('bp-line').hidden = false; $('bp-tag-l').hidden = false; $('bp-tag-r').hidden = false; $('bp-disclaimer').hidden = false;
    el.ai.hidden = !S.aiOk;
    var txt = 'Hallo LiensBrows, ik heb de Brow Preview geprobeerd en wil graag een afspraak maken voor ' + STYLES[S.style] + '. Kunnen we een moment plannen?';
    el.book.href = WA + encodeURIComponent(txt); el.bookBand.hidden = false;
  }
  function cut() { el.stage.style.setProperty('--cut', el.range.value + '%'); }

  /* ---------- AI-versie (alleen op verzoek) ---------- */
  function quota() { try { var q = JSON.parse(localStorage.getItem('lb-bp') || '{}'), d = new Date().toISOString().slice(0, 10); return q.d === d ? q.n : 0; } catch (e) { return 0; } }
  function bump() { try { localStorage.setItem('lb-bp', JSON.stringify({ d: new Date().toISOString().slice(0, 10), n: quota() + 1 })); } catch (e) { /* privémodus */ } }
  function region() {
    var xs = [], ys = [];
    S.brows.forEach(function (b) { b.top.concat(b.bot).forEach(function (p) { xs.push(p.x); ys.push(p.y); }); });
    var x0 = Math.min.apply(0, xs), x1 = Math.max.apply(0, xs), y0 = Math.min.apply(0, ys), y1 = Math.max.apply(0, ys), bw = x1 - x0, bh = y1 - y0;
    var cw = bw * 1.3, ch = Math.max(bh * 3.4, cw * 0.5), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2 + bh * 0.45;
    var k = Math.min(4, 496 / cw, 496 / ch), tw = Math.max(128, Math.floor(cw * k / 16) * 16), th = Math.max(64, Math.floor(ch * k / 16) * 16);
    cw = tw / k; ch = th / k;
    var x = Math.max(0, Math.min(S.img.width - cw, cx - cw / 2)), y = Math.max(0, Math.min(S.img.height - ch, cy - ch / 2));
    return { x: x, y: y, w: Math.min(cw, S.img.width), h: Math.min(ch, S.img.height), tw: tw, th: th };
  }
  function askAi() {
    if (!S.img || !S.brows || !S.style) return;
    if (!S.test && quota() >= AI_PER_DAY) { el.aiMsg.textContent = 'Je hebt vandaag ' + AI_PER_DAY + ' AI-versies gemaakt. Morgen kan het weer; de getekende preview blijft werken.'; return; }
    var r = region(), crop = mk(r.tw, r.th), style = S.style;
    crop.getContext('2d').drawImage(S.img, r.x, r.y, r.w, r.h, 0, 0, r.tw, r.th);
    el.aiBtn.disabled = true; busy('De AI-versie wordt gemaakt. Dit duurt meestal 5 tot 20 seconden…'); el.aiMsg.textContent = '';
    fetch('/api/brow-preview', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ style: style, width: r.tw, height: r.th, consent: true, model: S.test && $('bp-model') ? $('bp-model').value : undefined, image: crop.toDataURL('image/jpeg', 0.9) }) })
      .then(function (res) { return res.json().then(function (j) { return { ok: res.ok, j: j }; }); })
      .then(function (o) {
        if (!o.ok) { if (S.test && o.j && o.j.detail) console.log('Brow Preview test:', o.j.detail); throw new Error(o.j && o.j.error || 'ai'); }
        return new Promise(function (res, rej) { var im = new Image(); im.onload = function () { res(im); }; im.onerror = function () { rej(new Error('ai')); }; im.src = 'data:image/png;base64,' + o.j.image; });
      })
      .then(function (im) {
        bump();
        if (style !== S.style || !S.img) return;
        var out = blend(im, r, crop);
        if (!out) { el.aiMsg.textContent = 'De AI veranderde meer dan alleen je wenkbrauwen. Dat resultaat tonen we niet; je ziet de getekende preview.'; return; }
        show(out, 'AI-versie: alleen de wenkbrauwzone is aangepast');
      })
      .catch(function (e) {
        var m = { daily_limit: 'Het gratis AI-tegoed van vandaag is op. Morgen kan het weer; de getekende preview blijft werken.', visitor_limit: 'Je hebt vandaag het maximum aantal AI-versies bereikt.', not_configured: 'De AI-versie is nu niet beschikbaar.', timeout: 'De AI reageerde te traag. Probeer het zo nog eens.' };
        el.aiMsg.textContent = m[e.message] || 'De AI-versie lukte niet. Je ziet de getekende preview.';
      })
      .then(function () { busy(''); el.aiBtn.disabled = false; });
  }
  /* Alleen de wenkbrauwzone uit het AI-beeld wordt teruggezet; alle andere pixels blijven die van de eigen foto. */
  function blend(im, r, crop) {
    var w = S.img.width, h = S.img.height, small = mk(64, Math.max(8, Math.round(64 * r.th / r.tw))), a, b, m, i, sum = 0, n = 0;
    var mask = maskOf(1.5, Math.max(2, thick(S.brows[0]) * 0.3));
    var sm = mk(small.width, small.height); sm.getContext('2d').drawImage(mask, r.x, r.y, r.w, r.h, 0, 0, sm.width, sm.height);
    m = sm.getContext('2d').getImageData(0, 0, sm.width, sm.height).data;
    small.getContext('2d').drawImage(crop, 0, 0, small.width, small.height); a = small.getContext('2d').getImageData(0, 0, small.width, small.height).data;
    small.getContext('2d').drawImage(im, 0, 0, small.width, small.height); b = small.getContext('2d').getImageData(0, 0, small.width, small.height).data;
    for (i = 0; i < a.length; i += 4) if (m[i + 3] < 10) { sum += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); n += 3; }
    if (n && sum / n > 26) return null;
    var ai = mk(w, h), A = ai.getContext('2d');
    A.drawImage(im, 0, 0, im.naturalWidth, im.naturalHeight, r.x, r.y, r.w, r.h);
    A.globalCompositeOperation = 'destination-in'; A.drawImage(mask, 0, 0);
    var out = mk(w, h), O = out.getContext('2d'); O.drawImage(S.img, 0, 0); O.drawImage(ai, 0, 0);
    return out;
  }

  /* ---------- opruimen ---------- */
  function clearAll(keepStyle) {
    [el.before, el.after].forEach(function (c) { c.getContext('2d').clearRect(0, 0, c.width, c.height); c.width = c.height = 1; });
    S.img = null; S.brows = null; if (!keepStyle) S.style = null;
    el.empty.hidden = false; el.result.dataset.empty = 'true'; el.tools.hidden = true; el.ai.hidden = true; el.bookBand.hidden = true;
    ['bp-line', 'bp-tag-l', 'bp-tag-r', 'bp-disclaimer'].forEach(function (id) { $(id).hidden = true; });
    el.range.hidden = true; el.dl.hidden = true; el.label.hidden = true; el.kind.hidden = true;
    el.stage.style.aspectRatio = ''; el.file.value = ''; el.fileCam.value = ''; busy('');
    [].forEach.call(el.styles.querySelectorAll('button'), function (b) { b.disabled = true; if (!keepStyle) b.setAttribute('aria-pressed', 'false'); });
  }

  /* ---------- koppelen ---------- */
  el.consent.addEventListener('change', setEnabled);
  el.pick.addEventListener('click', function () { el.file.click(); });
  el.cam.addEventListener('click', function () { el.fileCam.click(); });
  el.file.addEventListener('change', function () { take(el.file.files[0]); });
  el.fileCam.addEventListener('change', function () { take(el.fileCam.files[0]); });
  ['dragenter', 'dragover'].forEach(function (t) { el.drop.addEventListener(t, function (e) { e.preventDefault(); el.drop.classList.add('over'); }); });
  ['dragleave', 'drop'].forEach(function (t) { el.drop.addEventListener(t, function (e) { e.preventDefault(); el.drop.classList.remove('over'); }); });
  el.drop.addEventListener('drop', function (e) { take(e.dataTransfer && e.dataTransfer.files[0]); });
  el.styles.addEventListener('click', function (e) { var b = e.target.closest('button[data-style]'); if (b && !b.disabled) choose(b.dataset.style); });
  el.range.addEventListener('input', cut);
  el.del.addEventListener('click', function () { clearAll(false); say('Je foto is verwijderd uit deze pagina.'); });
  el.dl.addEventListener('click', function () {
    el.after.toBlob(function (blob) {
      if (!blob) return;
      var a = document.createElement('a'), u = URL.createObjectURL(blob);
      a.href = u; a.download = 'liensbrows-brow-preview-' + S.style + '.jpg'; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(u); }, 2000);
    }, 'image/jpeg', 0.92);
  });
  el.aiBtn.addEventListener('click', askAi);
  window.addEventListener('pagehide', function () { S.img = null; S.brows = null; });
  setEnabled(); clearAll(false); cut();
  fetch('/api/brow-preview').then(function (r) { return r.ok ? r.json() : { available: false }; }).then(function (j) {
    S.aiOk = !!(j && j.available);
    if (j && j.test && j.test.length) { /* alleen op een test-adres: model kiezen en geen daglimiet in de browser */
      S.test = true; var sel = document.createElement('select'); sel.id = 'bp-model'; sel.setAttribute('aria-label', 'Testmodel');
      j.test.forEach(function (m) { var o = document.createElement('option'); o.value = m; o.textContent = 'Testmodel: ' + m; sel.appendChild(o); });
      sel.value = 'klein9'; sel.style.cssText = 'margin:0 0 .7rem;padding:.5rem;border-radius:10px;border:1px solid rgba(122,84,54,.3);font:inherit;width:100%';
      el.aiBtn.parentNode.insertBefore(sel, el.aiBtn);
    }
  }).catch(function () { S.aiOk = false; });
})();
