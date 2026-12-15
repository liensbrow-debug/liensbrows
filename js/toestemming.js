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
    var M = 18, W = 210, y = 16;
    var brown = [70, 48, 27], gold = [163, 122, 88], ink = [58, 44, 30], muted = [138, 122, 102], line = [218, 204, 187];
    function sd(a, c) { doc['set' + a].apply(doc, c); }
    function page(need) { if (y + (need || 0) > 282) { doc.addPage(); y = 18; } }

    if (logoImg && logoImg.complete && logoImg.naturalWidth) { try { doc.addImage(logoImg, 'PNG', M, y - 4, 16, 11.5); } catch (e) {} }
    doc.setFont('times', 'normal'); sd('TextColor', brown); doc.setFontSize(15);
    doc.text('LIENSBROWS', M + 21, y + 4);
    doc.setFont('helvetica', 'normal'); sd('TextColor', muted); doc.setFontSize(7.5);
    doc.text('TOESTEMMINGS- & INTAKEFORMULIER', W - M, y + 2, { align: 'right' });
    y += 13; sd('DrawColor', line); doc.setLineWidth(0.3); doc.line(M, y, W - M, y); y += 9;

    doc.setFont('times', 'normal'); sd('TextColor', brown); doc.setFontSize(20);
    doc.text(d.behandeling || 'Behandeling', M, y); y += 9;

    function h2(t) { page(14); doc.setFont('helvetica', 'bold'); sd('TextColor', gold); doc.setFontSize(8.5); doc.text(t.toUpperCase(), M, y); y += 1.6; sd('DrawColor', line); doc.line(M, y, W - M, y); y += 5.5; }
    function row(label, value) {
      page(8); doc.setFont('helvetica', 'bold'); sd('TextColor', muted); doc.setFontSize(7.6); doc.text(label.toUpperCase(), M, y);
      doc.setFont('helvetica', 'normal'); sd('TextColor', ink); doc.setFontSize(10);
      var lines = doc.splitTextToSize(value || '-', W - 2 * M - 42); doc.text(lines, M + 42, y); y += Math.max(6, lines.length * 4.8);
    }
    function bullets(arr) {
      doc.setFont('helvetica', 'normal'); sd('TextColor', ink); doc.setFontSize(9.5);
      arr.forEach(function (t) { var lines = doc.splitTextToSize(t, W - 2 * M - 5); page(lines.length * 4.4 + 2); sd('TextColor', gold); doc.text('•', M, y); sd('TextColor', ink); doc.text(lines, M + 4, y); y += lines.length * 4.4 + 1.5; });
    }

    h2('Jouw gegevens');
    row('Naam', d.naam); row('Geboortedatum', d.dob); row('Telefoon', d.tel);
    if (d.email) row('E-mail', d.email); row('Datum', d.datum); y += 2;

    h2('Gezondheidsverklaring');
    if (d.punten.length) bullets(d.punten);
    else { doc.setFont('helvetica', 'italic'); sd('TextColor', muted); doc.setFontSize(9.5); doc.text('Niets aangevinkt.', M, y); y += 5; }
    if (d.toelichting) { y += 1; doc.setFont('helvetica', 'bold'); sd('TextColor', muted); doc.setFontSize(7.6); doc.text('TOELICHTING / PRODUCTEN', M, y); y += 4; doc.setFont('helvetica', 'normal'); sd('TextColor', ink); doc.setFontSize(9.5); var tl = doc.splitTextToSize(d.toelichting, W - 2 * M); page(tl.length * 4.4); doc.text(tl, M, y); y += tl.length * 4.4; }
    y += 3;

    h2('Toestemming');
    bullets([
      'Ik ben 18 jaar of ouder.',
      'De behandeling, risico’s en nazorg zijn mij uitgelegd / ik heb ze gelezen en begrepen, en ik geef vrijwillig toestemming.',
      'Ik begrijp dat er geen garantie op een specifiek resultaat is en dat een nabehandeling (touch-up) nodig kan zijn.',
      'Ik heb de nazorginstructies ontvangen / gelezen.',
      'Ik geef toestemming voor het verwerken van mijn (gezondheids)gegevens voor deze behandeling.',
      'Voor/na-foto’s voor promotie: ' + (d.foto ? 'toestemming gegeven.' : 'geen toestemming.')
    ]);
    y += 4;

    h2('Handtekening');
    page(34);
    if (sigURL) { try { doc.addImage(sigURL, 'PNG', M, y, 60, 24); } catch (e) {} }
    sd('DrawColor', ink); doc.setLineWidth(0.3); doc.line(M, y + 26, M + 70, y + 26);
    doc.line(W - M - 55, y + 26, W - M, y + 26);
    doc.setFont('helvetica', 'normal'); sd('TextColor', muted); doc.setFontSize(7.6);
    doc.text(d.naam, M, y + 30); doc.text('Datum: ' + d.datum, W - M - 55, y + 30);
    y += 36;

    sd('DrawColor', line); doc.line(M, 288, W - M, 288);
    doc.setFont('helvetica', 'normal'); sd('TextColor', muted); doc.setFontSize(7.5);
    doc.text('LiensBrows Brow Studio  ·  Den Haag  ·  liensbrows.nl', W / 2, 292, { align: 'center' });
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
      if (res.ok) { showOk('Bedankt! Je ondertekende formulier is naar LiensBrows verstuurd.'); f.reset(); if (sig) sig.clear(); return; }
      return res.json().catch(function () { return {}; }).then(function () { fallback(doc, d, sv); });
    }).catch(function () { fallback(doc, d, sv); })
      .then(function () { btn.disabled = false; btn.textContent = orig; });
  });

  function fallback(doc, d, sv) {
    doc.save('Toestemmingsformulier - ' + (d.naam || 'klant') + '.pdf');
    var body = encodeURIComponent('Hallo LiensBrows,\n\nIn de bijlage mijn ondertekende toestemmingsformulier (zojuist gedownload — voeg het bestand toe als bijlage).\n\n' + sv);
    window.location.href = 'mailto:liensbrow@gmail.com?subject=' + encodeURIComponent('Toestemmingsformulier ' + d.naam) + '&body=' + body;
    showOk('Je ondertekende PDF is gedownload. Voeg ’m toe als bijlage in de e-mail die opent, en verstuur.');
  }
})();
