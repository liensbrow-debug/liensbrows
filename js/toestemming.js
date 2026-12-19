/* Toestemmingsformulier: handtekening + huisstijl-PDF + versturen (Netlify-functie, met terugval). */
(function () {
  var f = document.getElementById('intakeForm');
  if (!f) return;
  var err = document.getElementById('formErr'), ok = document.getElementById('formOk');

  /* prefill behandeling via ?b= */
  try {
    var b = new URLSearchParams(location.search).get('b');
    if (b) { var sel = document.getElementById('behandeling'); for (var i = 0; i < sel.options.length; i++) { if (sel.options[i].value.toLowerCase() === b.toLowerCase()) { sel.selectedIndex = i; break; } } }
  } catch (e) {}

  /* ---- Handtekening-pad ---- */
  var canvas = document.getElementById('sigPad');
  var sig = canvas ? initSig(canvas) : null;
  var clearBtn = document.getElementById('sigClear');
  if (clearBtn && sig) clearBtn.addEventListener('click', function () { sig.clear(); });

  function initSig(cv) {
    var ctx = cv.getContext('2d'), drawing = false, dirty = false, last = null;
    var r = cv.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.max(1, r.width) * dpr; cv.height = Math.max(1, r.height) * dpr; ctx.scale(dpr, dpr);
    ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#3a2c1e';
    function pos(e) { var rr = cv.getBoundingClientRect(), t = e.touches ? e.touches[0] : e; return { x: t.clientX - rr.left, y: t.clientY - rr.top }; }
    function start(e) { drawing = true; last = pos(e); e.preventDefault(); }
    function move(e) { if (!drawing) return; var p = pos(e); ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(p.x, p.y); ctx.stroke(); last = p; dirty = true; e.preventDefault(); }
    function end() { drawing = false; }
    cv.addEventListener('mousedown', start); cv.addEventListener('mousemove', move); window.addEventListener('mouseup', end);
    cv.addEventListener('touchstart', start, { passive: false }); cv.addEventListener('touchmove', move, { passive: false }); cv.addEventListener('touchend', end);
    return {
      clear: function () { ctx.clearRect(0, 0, cv.width, cv.height); dirty = false; },
      isEmpty: function () { return !dirty; },
      dataURL: function () { return cv.toDataURL('image/png'); }
    };
  }

  /* ---- Logo vooraf laden voor de PDF ---- */
  var logoImg = new Image(); logoImg.src = '/images/logo-mark-brown.png?v=3';

  function val(id) { var el = document.getElementById(id); return el ? el.value.trim() : ''; }
  function vandaag() { var d = new Date(); function p(n) { return (n < 10 ? '0' : '') + n; } return p(d.getDate()) + '-' + p(d.getMonth() + 1) + '-' + d.getFullYear(); }

  function collect() {
    var punten = [].slice.call(f.querySelectorAll('input[name="punt"]:checked')).map(function (c) { return c.value; });
    return {
      behandeling: val('behandeling'), naam: val('naam'), dob: val('dob'),
      tel: val('tel'), email: val('email'),
      punten: punten, toelichting: val('toelichting'),
      foto: document.getElementById('foto').checked, datum: vandaag()
    };
  }

  function samenvatting(d) {
    var L = ['Behandeling: ' + d.behandeling, 'Naam: ' + d.naam, 'Geboortedatum: ' + d.dob, 'Telefoon: ' + d.tel];
    if (d.email) L.push('E-mail: ' + d.email);
    L.push('Datum: ' + d.datum, '', 'Gezondheid: ' + (d.punten.length ? d.punten.join('; ') : 'niets aangevinkt'));
    if (d.toelichting) L.push('Toelichting/producten: ' + d.toelichting);
    L.push('Voor/na-foto’s: ' + (d.foto ? 'toestemming gegeven' : 'geen toestemming'));
    L.push('Toestemming: akkoord met alle verklaringen (18+, risico’s & nazorg gelezen en begrepen, geen garantie/touch-up, gegevensverwerking).');
    L.push('Ondertekend op ' + d.datum + '.');
    return L.join('\n');
  }

  /* ---- Huisstijl-PDF ---- */
  function buildPDF(d, sigURL) {
    var jsPDF = window.jspdf.jsPDF;
    var doc = new jsPDF({ unit: 'mm', format: 'a4' });
    var W = 210, H = 297, M = 20, CW = W - 2 * M;
    var brown = [70, 48, 27], gold = [163, 122, 88], gold2 = [205, 164, 124],
        ink = [58, 44, 30], muted = [140, 124, 106], line = [224, 212, 197],
        cream = [244, 236, 230], card = [248, 242, 235], soft = [236, 228, 218],
        sigbg = [252, 249, 245];
    function font(fam, st) { doc.setFont(fam, st); }
    function size(n) { doc.setFontSize(n); }
    function fill(c) { doc.setFillColor(c[0], c[1], c[2]); }
    function stroke(c) { doc.setDrawColor(c[0], c[1], c[2]); }
    function color(c) { doc.setTextColor(c[0], c[1], c[2]); }
    var y;
    function page(need) { if (y + (need || 0) > H - 24) { doc.addPage(); y = 24; } }

    /* ---- Masthead (crème band) ---- */
    fill(cream); doc.rect(0, 0, W, 34, 'F');
    if (logoImg && logoImg.complete && logoImg.naturalWidth) { try { doc.addImage(logoImg, 'PNG', M, 10.4, 13, 9.3); } catch (e) {} }
    font('times', 'normal'); color(brown); size(17);
    doc.text('DLF AESTHETICS', M + 18, 18, { charSpace: 0.7 });
    font('helvetica', 'normal'); color(gold); size(6.4);
    doc.text('BROW STUDIO  ·  DEN HAAG', M + 18.6, 23, { charSpace: 1.1 });
    color(muted); size(7);
    doc.text('TOESTEMMINGS- & INTAKEFORMULIER', W - M, 15, { align: 'right', charSpace: 0.3 });
    font('times', 'italic'); color(brown); size(10);
    doc.text('Den Haag, ' + d.datum, W - M, 21.5, { align: 'right' });
    stroke(gold2); doc.setLineWidth(0.5); doc.line(0, 34, W, 34);
    stroke(line); doc.setLineWidth(0.2); doc.line(0, 34.8, W, 34.8);

    y = 47;

    /* ---- Titel ---- */
    font('helvetica', 'bold'); color(gold); size(7.5);
    doc.text('BEHANDELING', M, y, { charSpace: 1.4 });
    y += 7.5;
    font('times', 'normal'); color(brown); size(22);
    doc.text(d.behandeling || 'Behandeling', M, y);
    y += 3.2;
    stroke(gold); doc.setLineWidth(0.8); doc.line(M, y, M + 24, y);
    y += 8;

    function h2(t) {
      page(16);
      font('helvetica', 'bold'); color(brown); size(8.6);
      doc.text(t.toUpperCase(), M, y, { charSpace: 0.8 });
      y += 2.3;
      stroke(line); doc.setLineWidth(0.3); doc.line(M, y, W - M, y);
      y += 5.2;
    }

    function bullets(arr) {
      font('helvetica', 'normal'); color(ink); size(9.6);
      arr.forEach(function (t) {
        var lines = doc.splitTextToSize(t, CW - 6);
        page(lines.length * 4.5 + 2);
        fill(gold); doc.circle(M + 1.2, y - 1.1, 0.7, 'F');
        color(ink); doc.text(lines, M + 5.5, y);
        y += lines.length * 4.5 + 1.5;
      });
    }

    /* ---- Gegevens (crème kaart) ---- */
    h2('Jouw gegevens');
    var rows = [['Naam', d.naam], ['Geboortedatum', d.dob], ['Telefoon', d.tel]];
    if (d.email) rows.push(['E-mail', d.email]);
    rows.push(['Ingevuld op', d.datum]);
    var rowH = 8.0, padT = 7, cardH = (rows.length - 1) * rowH + padT + 4.5;
    page(cardH + 4);
    fill(card); stroke(line); doc.setLineWidth(0.3);
    doc.roundedRect(M, y, CW, cardH, 2.6, 2.6, 'FD');
    rows.forEach(function (r, i) {
      var by = y + padT + i * rowH;
      font('helvetica', 'bold'); color(muted); size(7.4);
      doc.text(r[0].toUpperCase(), M + 7, by, { charSpace: 0.4 });
      font('helvetica', 'normal'); color(ink); size(10.5);
      doc.text(r[1] || '—', M + 50, by);
      if (i < rows.length - 1) { stroke(soft); doc.setLineWidth(0.2); doc.line(M + 7, by + rowH - 3.1, M + CW - 7, by + rowH - 3.1); }
    });
    y += cardH + 6;

    /* ---- Gezondheidsverklaring ---- */
    h2('Gezondheidsverklaring');
    if (d.punten.length) bullets(d.punten);
    else { font('helvetica', 'italic'); color(muted); size(9.5); doc.text('Niets van toepassing aangevinkt.', M, y); y += 5.2; }
    if (d.toelichting) {
      y += 1.5;
      font('helvetica', 'bold'); color(muted); size(7.4); doc.text('TOELICHTING / PRODUCTEN', M, y, { charSpace: 0.4 }); y += 4.2;
      font('helvetica', 'normal'); color(ink); size(9.5);
      var tl = doc.splitTextToSize(d.toelichting, CW); page(tl.length * 4.4); doc.text(tl, M, y); y += tl.length * 4.4;
    }
    y += 3.5;

    /* ---- Toestemming (gouden vinkjes) ---- */
    h2('Toestemming & akkoord');
    var consent = [
      'Ik ben 18 jaar of ouder.',
      'De behandeling, risico’s en nazorg zijn mij uitgelegd / ik heb ze gelezen en begrepen, en ik geef vrijwillig toestemming.',
      'Ik begrijp dat er geen garantie op een specifiek resultaat is en dat een nabehandeling (touch-up) nodig kan zijn.',
      'Ik heb de nazorginstructies ontvangen / gelezen.',
      'Ik geef toestemming voor het verwerken van mijn (gezondheids)gegevens voor deze behandeling.',
      'Voor/na-foto’s voor promotie: ' + (d.foto ? 'toestemming gegeven.' : 'geen toestemming.')
    ];
    font('helvetica', 'normal'); color(ink); size(9.6);
    consent.forEach(function (t) {
      var lines = doc.splitTextToSize(t, CW - 7);
      page(lines.length * 4.5 + 2);
      stroke(gold); doc.setLineWidth(0.6);
      var cx = M + 0.4, cy = y - 1.2;
      doc.line(cx, cy, cx + 1.2, cy + 1.3);
      doc.line(cx + 1.2, cy + 1.3, cx + 3.4, cy - 2);
      color(ink); doc.text(lines, M + 6, y);
      y += lines.length * 4.5 + 1.8;
    });
    y += 4;

    /* ---- Handtekening (omkaderd) ---- */
    page(46);
    h2('Handtekening');
    var boxH = 33;
    fill(sigbg); stroke(line); doc.setLineWidth(0.3);
    doc.roundedRect(M, y, CW, boxH, 2.6, 2.6, 'FD');
    if (sigURL) { try { doc.addImage(sigURL, 'PNG', M + 7, y + 4, 54, 19); } catch (e) {} }
    stroke(ink); doc.setLineWidth(0.3);
    doc.line(M + 7, y + 24.5, M + 65, y + 24.5);
    doc.line(W - M - 62, y + 24.5, W - M - 7, y + 24.5);
    font('times', 'italic'); color(brown); size(10.5);
    doc.text(d.datum, W - M - 62, y + 21.5);
    font('helvetica', 'bold'); color(muted); size(7);
    doc.text('HANDTEKENING  ·  ' + (d.naam || ''), M + 7, y + 28.8, { charSpace: 0.3 });
    doc.text('DATUM', W - M - 62, y + 28.8, { charSpace: 0.3 });
    y += boxH + 8;

    /* ---- Footer ---- */
    stroke(line); doc.setLineWidth(0.3); doc.line(M, H - 18, W - M, H - 18);
    font('helvetica', 'normal'); color(muted); size(7.3);
    doc.text('DLF Aesthetics Brow Studio  ·  Den Haag  ·  dlfaesthetics.nl', W / 2, H - 13, { align: 'center', charSpace: 0.3 });
    return doc;
  }

  function check() {
    err.classList.remove('on'); err.textContent = '';
    var m = [];
    if (!val('behandeling')) m.push('behandeling');
    if (!val('naam')) m.push('naam');
    if (!val('dob')) m.push('geboortedatum');
    if (!val('tel')) m.push('telefoon');
    var akk = f.querySelectorAll('input[name="akk"]'), akkOk = f.querySelectorAll('input[name="akk"]:checked');
    if (akk.length !== akkOk.length) m.push('alle toestemmings-vinkjes');
    if (sig && sig.isEmpty()) m.push('je handtekening');
    if (m.length) { err.textContent = 'Vul nog even in: ' + m.join(', ') + '.'; err.classList.add('on'); err.scrollIntoView({ behavior: 'smooth', block: 'center' }); return false; }
    return true;
  }
  function showOk(msg) { ok.textContent = msg; ok.classList.add('on'); ok.scrollIntoView({ behavior: 'smooth', block: 'center' }); }

  var btn = document.getElementById('sendForm');
  if (btn) btn.addEventListener('click', function () {
    if (!check()) return;
    btn.disabled = true; var orig = btn.textContent; btn.textContent = 'Bezig met versturen…';
    var d = collect(); var sv = samenvatting(d);
    var doc = buildPDF(d, sig ? sig.dataURL() : null);
    var pdfBase64 = doc.output('datauristring').split(',')[1];

    fetch('/.netlify/functions/toestemming', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ naam: d.naam, behandeling: d.behandeling, email: d.email, samenvatting: sv, pdfBase64: pdfBase64 })
    }).then(function (res) {
      if (res.ok) { showOk('Bedankt! Je ondertekende formulier is naar DLF Aesthetics verstuurd.'); f.reset(); if (sig) sig.clear(); return; }
      return res.json().catch(function () { return {}; }).then(function () { fallback(doc, d, sv); });
    }).catch(function () { fallback(doc, d, sv); })
      .then(function () { btn.disabled = false; btn.textContent = orig; });
  });

  function fallback(doc, d, sv) {
    doc.save('Toestemmingsformulier - ' + (d.naam || 'klant') + '.pdf');
    var body = encodeURIComponent('Hallo DLF Aesthetics,\n\nIn de bijlage mijn ondertekende toestemmingsformulier (zojuist gedownload — voeg het bestand toe als bijlage).\n\n' + sv);
    window.location.href = 'mailto:dlfaestheticss@gmail.com?subject=' + encodeURIComponent('Toestemmingsformulier ' + d.naam) + '&body=' + body;
    showOk('Je ondertekende PDF is gedownload. Voeg ’m toe als bijlage in de e-mail die opent, en verstuur.');
  }
})();
