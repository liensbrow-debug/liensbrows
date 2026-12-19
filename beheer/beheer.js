/* DLF Aesthetics Beheer — agenda, klanten, spaarkaart, codes en instellingen.
   Alle regels (wie mag wat, stempels, dubbele boekingen) worden in de database
   afgedwongen; deze pagina is alleen de bediening. */
(function () {
  'use strict';
  var db = new window.Supa('lb_beheer_sessie', window.sessionStorage);
  var app = document.getElementById('app');
  var bar = document.getElementById('bar');
  var TZ = 'Europe/Amsterdam';
  var cache = { treatments: null, loyalty: null };
  var APPT = 'id,starts_at,ends_at,status,source,price_cents,guest_name,guest_phone,customer_id,customers(id,full_name,phone),treatments(name),appointment_notes(note)';

  /* ---------- hulpfuncties ---------- */
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function euro(c) { return '€' + (c / 100).toLocaleString('nl-NL', { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 }); }
  function $(s, el) { return (el || app).querySelector(s); }
  function $$(s, el) { return Array.prototype.slice.call((el || app).querySelectorAll(s)); }
  function enc(v) { return encodeURIComponent(v); }

  function tzOffsetMin(date) {
    var p = {};
    new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
      .formatToParts(date).forEach(function (x) { p[x.type] = x.value; });
    return Math.round((Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - date.getTime()) / 60000);
  }
  /* datum (JJJJ-MM-DD) + tijd (UU:MM) in Nederlandse tijd -> Date */
  function amsDate(ymd, hm) {
    var a = ymd.split('-').map(Number), b = (hm || '00:00').split(':').map(Number);
    var guess = Date.UTC(a[0], a[1] - 1, a[2], b[0], b[1]);
    var off = tzOffsetMin(new Date(guess));
    off = tzOffsetMin(new Date(guess - off * 60000));
    return new Date(guess - off * 60000);
  }
  function ymd(d) { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d); }
  function addDays(s, n) { var a = s.split('-').map(Number); return new Date(Date.UTC(a[0], a[1] - 1, a[2] + n)).toISOString().slice(0, 10); }
  function fTime(iso) { return new Date(iso).toLocaleTimeString('nl-NL', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }); }
  function fDay(iso) { return new Date(iso).toLocaleDateString('nl-NL', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' }); }
  function fDate(iso) { return new Date(iso).toLocaleDateString('nl-NL', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric' }); }
  function fDT(iso) { return fDate(iso) + ', ' + fTime(iso); }
  function waLink(phone) {
    var d = String(phone || '').replace(/\D/g, '');
    if (!d) return '';
    if (d.indexOf('00') === 0) d = d.slice(2); else if (d.charAt(0) === '0') d = '31' + d.slice(1);
    return 'https://wa.me/' + d;
  }

  var toastT;
  function toast(msg, bad) {
    var t = document.getElementById('toast');
    t.textContent = msg; t.className = 'toast show' + (bad ? ' bad' : '');
    clearTimeout(toastT); toastT = setTimeout(function () { t.className = 'toast'; }, 3200);
  }
  function fail(e) {
    if (e && e.status === 401) { db.signOut().then(showLogin); }
    toast((e && e.message) || 'Er ging iets mis.', true);
  }
  /* knop/formulier tijdelijk blokkeren tijdens een actie */
  async function busy(el, fn) {
    if (el) el.disabled = true;
    try { return await fn(); } catch (e) { fail(e); } finally { if (el) el.disabled = false; }
  }
  function render(html) { app.innerHTML = html; app.focus({ preventScroll: true }); window.scrollTo(0, 0); }

  async function treatments(force) {
    if (!cache.treatments || force) cache.treatments = await db.get('treatments?select=*&order=sort_order,name');
    return cache.treatments;
  }
  async function loyalty(force) {
    if (!cache.loyalty || force) cache.loyalty = (await db.get('loyalty_settings?select=*&id=eq.1'))[0];
    return cache.loyalty;
  }

  var STATUS = { booked: ['Gepland', ''], completed: ['Afgerond', 'ok'], cancelled: ['Geannuleerd', 'bad'], no_show: ['Niet gekomen', 'warn'] };
  var SOURCE = { online: 'Online', whatsapp: 'WhatsApp', admin: 'Handmatig' };
  function statusPill(s) { var x = STATUS[s] || [s, '']; return '<span class="pill ' + x[1] + '">' + esc(x[0]) + '</span>'; }

  function apptItem(a, withDate) {
    var c = a.customers;
    var who = c ? '<a href="#/klant/' + esc(c.id) + '">' + esc(c.full_name) + '</a>'
                : esc(a.guest_name || 'Onbekend') + ' <span class="pill warn">geen klantkaart</span>';
    var phone = (c && c.phone) || a.guest_phone;
    var wa = waLink(phone);
    var acts = '';
    if (a.status === 'booked') {
      acts = '<button class="btn btn-ok btn-sm" data-act="done" data-id="' + esc(a.id) + '">Afronden</button>' +
             '<button class="btn btn-ghost btn-sm" data-act="noshow" data-id="' + esc(a.id) + '">Niet gekomen</button>' +
             '<button class="btn btn-bad btn-sm" data-act="cancel" data-id="' + esc(a.id) + '">Annuleren</button>';
    }
    if (!c) acts += '<a class="btn btn-ghost btn-sm" href="#/koppel/' + esc(a.id) + '">Koppel aan klant</a>';
    if (wa) acts += '<a class="btn btn-ghost btn-sm" href="' + esc(wa) + '" target="_blank" rel="noopener">WhatsApp</a>';
    return '<div class="item">' +
      '<div class="time">' + esc(fTime(a.starts_at)) + (withDate ? '<div class="small muted">' + esc(fDate(a.starts_at)) + '</div>' : '') + '</div>' +
      '<div><div class="who">' + who + '</div>' +
      '<div class="what">' + esc(a.treatments ? a.treatments.name : '') + ' · ' + esc(euro(a.price_cents)) + ' · ' + esc(SOURCE[a.source] || a.source) + ' · tot ' + esc(fTime(a.ends_at)) + '</div>' +
      (a.appointment_notes && a.appointment_notes.note ? '<div class="note">' + esc(a.appointment_notes.note) + '</div>' : '') +
      '</div><div>' + statusPill(a.status) + '</div>' +
      (acts ? '<div class="acts">' + acts + '</div>' : '') + '</div>';
  }

  function bindApptActions(reload) {
    $$('[data-act]').forEach(function (b) {
      var act = b.getAttribute('data-act'), id = b.getAttribute('data-id');
      if (['done', 'noshow', 'cancel'].indexOf(act) < 0) return;
      b.addEventListener('click', function () {
        var q = { done: 'Afspraak afronden? De klant krijgt dan een stempel (als de behandeling meetelt).',
                  noshow: 'Markeren als niet gekomen? Er wordt geen stempel gegeven.',
                  cancel: 'Afspraak annuleren?' }[act];
        if (!window.confirm(q)) return;
        var fn = { done: 'complete_appointment', noshow: 'mark_no_show', cancel: 'cancel_appointment' }[act];
        busy(b, async function () {
          await db.rpc(fn, { p_appointment: id });
          toast({ done: 'Afgerond', noshow: 'Gemarkeerd als niet gekomen', cancel: 'Geannuleerd' }[act]);
          reload();
        });
      });
    });
  }

  /* ---------- inloggen ----------
     Standaard met een code per e-mail. Hier worden geen nieuwe accounts aangemaakt
     (create_user: false); alleen wie op de beheerderslijst staat, komt verder. */
  var loginEmail = '';
  function showLogin(msg, mode) {
    bar.hidden = true;
    mode = mode || 'code';
    var head = '<div class="login card"><a class="brand" href="/"><img src="/images/logo-mark-brown.png?v=6" alt="" width="455" height="330"></a>' +
      '<p class="eyebrow">Beauty Club</p><h1>Beheer</h1>';
    var html;
    if (mode === 'verify') {
      html = head + '<p class="sub">Als ' + esc(loginEmail) + ' een beheeraccount is, staat er nu een code in je inbox. Kijk ook bij spam.</p>' +
        '<form id="f" class="section" novalidate>' +
        '<div class="field"><label for="cd">Code uit de e-mail</label><input id="cd" class="otp" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="10" required></div>' +
        '<p class="err" id="er" role="alert">' + esc(msg || '') + '</p>' +
        '<button class="btn btn-fill" type="submit">Inloggen</button></form>' +
        '<p class="section hint"><button type="button" class="linkbtn" data-m="code">Ander e-mailadres of nieuwe code</button></p></div>';
    } else if (mode === 'pw') {
      html = head + '<p class="sub">Alleen voor DLF Aesthetics.</p><form id="f" class="section" novalidate>' +
        '<div class="field"><label for="em">E-mailadres</label><input id="em" type="email" autocomplete="username" required value="' + esc(loginEmail) + '"></div>' +
        '<div class="field"><label for="pw">Wachtwoord</label><input id="pw" type="password" autocomplete="current-password" required></div>' +
        '<p class="err" id="er" role="alert">' + esc(msg || '') + '</p>' +
        '<button class="btn btn-fill" type="submit">Inloggen</button></form>' +
        '<p class="section hint"><button type="button" class="linkbtn" data-m="code">Inloggen met een code per e-mail</button></p></div>';
    } else {
      html = head + '<p class="sub">Alleen voor DLF Aesthetics.</p><form id="f" class="section" novalidate>' +
        '<div class="field"><label for="em">E-mailadres</label><input id="em" type="email" autocomplete="username" required value="' + esc(loginEmail) + '"></div>' +
        '<p class="err" id="er" role="alert">' + esc(msg || '') + '</p>' +
        '<button class="btn btn-fill" type="submit">Stuur mij een inlogcode</button></form>' +
        '<p class="section hint"><button type="button" class="linkbtn" data-m="pw">Inloggen met wachtwoord</button></p></div>';
    }
    render(html);
    $$('[data-m]').forEach(function (btnM) {
      btnM.addEventListener('click', function () {
        if ($('#em')) loginEmail = $('#em').value.trim().toLowerCase();
        showLogin('', btnM.getAttribute('data-m'));
      });
    });
    var btn = $('#f button[type=submit]'), er = $('#er');
    if (mode === 'verify') $('#cd').focus(); else $('#em').focus();
    $('#f').addEventListener('submit', function (ev) {
      ev.preventDefault();
      er.textContent = '';
      if (mode === 'verify') {
        var code = $('#cd').value.replace(/\s+/g, '');
        if (!/^\d{6,10}$/.test(code)) { er.textContent = 'Vul de code uit de e-mail in.'; return; }
        btn.disabled = true;
        db.verifyCode(loginEmail, code).then(checkAdmin).catch(function (e) { er.textContent = e.message; btn.disabled = false; });
        return;
      }
      var em = $('#em').value.trim().toLowerCase();
      if (!em) { er.textContent = 'Vul je e-mailadres in.'; return; }
      loginEmail = em;
      if (mode === 'pw') {
        var pw = $('#pw').value;
        if (!pw) { er.textContent = 'Vul je wachtwoord in.'; return; }
        btn.disabled = true;
        db.signIn(em, pw).then(checkAdmin).catch(function (e) { er.textContent = e.message; btn.disabled = false; });
        return;
      }
      btn.disabled = true;
      db.sendCode(em, location.origin + '/beheer/', false).then(function () { showLogin('', 'verify'); }).catch(function (e) {
        /* Onbekend adres (422): toch hetzelfde scherm, zodat niet te zien is welke adressen beheerder zijn. */
        if (e.status === 422) { showLogin('', 'verify'); return; }
        er.textContent = e.message; btn.disabled = false;
      });
    });
  }

  async function checkAdmin() {
    var u = db.user();
    if (!u) return showLogin();
    try {
      var rows = await db.get('admin_users?select=role&user_id=eq.' + enc(u.id));
      if (!rows.length) { await db.signOut(); return showLogin('Dit account heeft geen beheerdersrechten.'); }
      bar.hidden = false;
      route();
    } catch (e) {
      await db.signOut(); showLogin(e.message);
    }
  }

  /* ---------- Agenda ---------- */
  async function viewAgenda() {
    render('<p class="loading">Agenda laden…</p>');
    var today = ymd(new Date());
    var from = amsDate(today, '00:00').toISOString(), to = amsDate(addDays(today, 15), '00:00').toISOString();
    var r = await Promise.all([
      db.get('appointments?select=' + APPT + '&status=eq.booked&starts_at=gte.' + enc(from) + '&starts_at=lt.' + enc(to) + '&order=starts_at'),
      db.get('appointments?select=' + APPT + '&status=eq.booked&starts_at=lt.' + enc(from) + '&order=starts_at&limit=50'),
      db.get('appointments?select=' + APPT + '&status=neq.booked&starts_at=gte.' + enc(from) + '&starts_at=lt.' + enc(amsDate(addDays(today, 1), '00:00').toISOString()) + '&order=starts_at')
    ]);
    var html = '<div class="head"><div><p class="eyebrow">Agenda</p><h1>Vandaag en de komende 2 weken</h1></div>' +
      '<a class="btn btn-fill" href="#/afspraak/nieuw">+ Afspraak</a></div>';
    if (r[1].length) {
      html += '<div class="card" style="border-color:rgba(154,90,28,.4)"><h2>Nog af te ronden</h2><p class="sub small">Deze afspraken zijn voorbij maar nog niet afgerond. Rond ze af (stempel) of markeer ze.</p><div class="list section" style="margin-top:1rem">' +
        r[1].map(function (a) { return apptItem(a, true); }).join('') + '</div></div>';
    }
    if (!r[0].length) html += '<p class="empty">Geen geplande afspraken de komende 2 weken.</p>';
    var lastDay = '';
    r[0].forEach(function (a) {
      var d = ymd(new Date(a.starts_at));
      if (d !== lastDay) { html += (lastDay ? '</div>' : '') + '<p class="day">' + esc(d === today ? 'Vandaag · ' + fDay(a.starts_at) : fDay(a.starts_at)) + '</p><div class="list">'; lastDay = d; }
      html += apptItem(a, false);
    });
    if (lastDay) html += '</div>';
    if (r[2].length) html += '<p class="day">Vandaag afgehandeld</p><div class="list">' + r[2].map(function (a) { return apptItem(a, false); }).join('') + '</div>';
    render(html);
    bindApptActions(viewAgenda);
  }

  /* ---------- Klant zoeken (herbruikbaar) ---------- */
  function cleanQ(q) { return q.replace(/[,()*%\\:"]/g, ' ').trim(); }
  async function searchCustomers(q, limit) {
    var path = 'customers?select=id,full_name,phone,email,status,user_id,loyalty_accounts(stamps)&status=neq.deleted&order=full_name&limit=' + (limit || 50);
    q = cleanQ(q || '');
    if (q) path += '&or=' + enc('(full_name.ilike.*' + q + '*,email.ilike.*' + q + '*,phone.ilike.*' + q + '*,member_no.ilike.*' + q + '*)');
    return db.get(path);
  }

  /* ---------- Nieuwe afspraak (WhatsApp / handmatig) ---------- */
  async function viewNewAppt(params) {
    render('<p class="loading">Laden…</p>');
    var tr = (await treatments()).filter(function (t) { return t.active; });
    var preset = null;
    if (params.klant) preset = (await db.get('customers?select=id,full_name,phone&id=eq.' + enc(params.klant)))[0] || null;
    var cats = {};
    tr.forEach(function (t) { (cats[t.category] = cats[t.category] || []).push(t); });
    var opts = Object.keys(cats).map(function (c) {
      return '<optgroup label="' + esc(c) + '">' + cats[c].map(function (t) {
        return '<option value="' + esc(t.id) + '">' + esc(t.name) + ' · ' + esc(euro(t.price_cents)) + '</option>';
      }).join('') + '</optgroup>';
    }).join('');
    var today = ymd(new Date());
    render('<div class="head"><div><p class="eyebrow">Agenda</p><h1>Nieuwe afspraak</h1><p class="sub">Voor afspraken die via WhatsApp of telefoon zijn gemaakt.</p></div></div>' +
      '<form id="f" class="card" novalidate>' +
      '<fieldset class="stack" style="border:0"><legend class="lbl">Klant</legend>' +
      '<div id="chosen"></div>' +
      '<div id="pick"><div class="field"><label for="q">Zoek bestaande klant (naam, telefoon of e-mail)</label><input id="q" type="search" autocomplete="off"></div><div id="res" class="list"></div>' +
      '<p class="hint" style="margin-top:.6rem">Nog geen klant? Vul hieronder de gegevens in.</p>' +
      '<div class="row"><div class="field"><label for="nn">Naam</label><input id="nn" type="text" maxlength="120"></div>' +
      '<div class="field"><label for="nt">Telefoon</label><input id="nt" type="tel" maxlength="20"></div>' +
      '<div class="field"><label for="ne">E-mail (optioneel)</label><input id="ne" type="email"></div></div>' +
      '<label class="check"><input id="save" type="checkbox" checked> Opslaan als klant, zodat ze stempels spaart</label>' +
      '<p class="hint">Met een e-mailadres wordt de klantkaart automatisch gekoppeld als ze later zelf een account maakt.</p></div>' +
      '</fieldset>' +
      '<div class="field"><label for="tr">Behandeling</label><select id="tr" required>' + opts + '</select></div>' +
      '<div class="row"><div class="field"><label for="dt">Datum</label><input id="dt" type="date" value="' + today + '" required></div>' +
      '<div class="field"><label for="tm">Tijd</label><input id="tm" type="time" step="300" required></div>' +
      '<div class="field"><label for="du">Duur (minuten)</label><input id="du" type="number" min="5" max="600" step="5"></div></div>' +
      '<p class="hint" id="duh"></p>' +
      '<div class="field"><label for="src">Gemaakt via</label><select id="src"><option value="whatsapp">WhatsApp</option><option value="admin">Telefoon / in de studio</option></select></div>' +
      '<div class="field"><label for="no">Notitie (alleen zichtbaar voor beheer)</label><textarea id="no" maxlength="2000"></textarea></div>' +
      '<p class="err" id="er" role="alert"></p>' +
      '<div class="actions"><button class="btn btn-fill" type="submit">Afspraak opslaan</button><a class="btn btn-ghost" href="#/vandaag">Annuleren</a></div>' +
      '</form>');

    var chosen = preset;
    function showChosen() {
      $('#chosen').innerHTML = chosen ? '<div class="linkrow"><span><strong>' + esc(chosen.full_name) + '</strong> <span class="muted small">' + esc(chosen.phone || '') + '</span></span><button type="button" class="btn btn-ghost btn-sm" id="unpick">Andere klant</button></div>' : '';
      $('#pick').hidden = !!chosen;
      if (chosen) $('#unpick').addEventListener('click', function () { chosen = null; showChosen(); });
    }
    showChosen();
    var t;
    $('#q').addEventListener('input', function (ev) {
      clearTimeout(t);
      var q = ev.target.value;
      t = setTimeout(async function () {
        if (cleanQ(q).length < 2) { $('#res').innerHTML = ''; return; }
        try {
          var rows = await searchCustomers(q, 8);
          $('#res').innerHTML = rows.length ? rows.map(function (c, i) {
            return '<button type="button" class="linkrow" data-i="' + i + '"><span><strong>' + esc(c.full_name) + '</strong> <span class="muted small">' + esc(c.phone || c.email || '') + '</span></span><span class="small">Kies</span></button>';
          }).join('') : '<p class="empty">Geen klant gevonden.</p>';
          $$('#res [data-i]').forEach(function (b) {
            b.addEventListener('click', function () { chosen = rows[+b.getAttribute('data-i')]; showChosen(); });
          });
        } catch (e) { fail(e); }
      }, 250);
    });
    function syncDur() {
      var tt = tr.filter(function (x) { return x.id === $('#tr').value; })[0];
      $('#du').value = tt && tt.duration_minutes ? tt.duration_minutes : '';
      $('#duh').textContent = tt && !tt.duration_minutes ? 'Voor deze behandeling is nog geen standaardduur ingesteld: vul de duur in (of stel hem in bij Instellingen).' : '';
    }
    $('#tr').addEventListener('change', syncDur); syncDur();

    $('#f').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var er = $('#er'); er.textContent = '';
      var name = $('#nn').value.trim(), phone = $('#nt').value.trim(), email = $('#ne').value.trim();
      if (!chosen && !name) { er.textContent = 'Kies een klant of vul een naam in.'; return; }
      if (!$('#dt').value || !$('#tm').value) { er.textContent = 'Vul datum en tijd in.'; return; }
      var dur = $('#du').value ? parseInt($('#du').value, 10) : null;
      if (!dur) { er.textContent = 'Vul de duur in.'; return; }
      var startsAt = amsDate($('#dt').value, $('#tm').value).toISOString();
      busy($('button[type=submit]'), async function () {
        var customerId = chosen ? chosen.id : null;
        if (!chosen && $('#save').checked) {
          var c = await db.insert('customers', { full_name: name, phone: phone || null, email: email ? email.toLowerCase() : null });
          customerId = c[0].id;
        }
        await db.rpc('admin_create_appointment', {
          p_customer: customerId,
          p_guest_name: customerId ? null : name,
          p_guest_phone: customerId ? null : (phone || null),
          p_treatment: $('#tr').value,
          p_starts_at: startsAt,
          p_duration_minutes: dur,
          p_source: $('#src').value,
          p_note: $('#no').value.trim() || null
        });
        toast('Afspraak opgeslagen');
        location.hash = '#/vandaag';
      });
    });
  }

  /* ---------- Klanten ---------- */
  async function viewCustomers() {
    render('<div class="head"><div><p class="eyebrow">Klanten</p><h1>Klanten</h1></div><a class="btn btn-fill" href="#/klant/nieuw">+ Klant</a></div>' +
      '<div class="field"><label for="q">Zoeken op naam, telefoon of e-mail</label><input id="q" type="search" autocomplete="off"></div>' +
      '<div id="res" class="list section" style="margin-top:1rem"><p class="loading">Laden…</p></div>');
    var t;
    async function load(q) {
      try {
        var rows = await searchCustomers(q, 100);
        $('#res').innerHTML = rows.length ? rows.map(function (c) {
          var st = c.loyalty_accounts ? c.loyalty_accounts.stamps : 0;
          return '<a class="linkrow" href="#/klant/' + esc(c.id) + '"><span><strong>' + esc(c.full_name) + '</strong><br><span class="muted small">' + esc([c.phone, c.email].filter(Boolean).join(' · ') || 'geen contactgegevens') + '</span></span>' +
            '<span class="small">' + st + ' stempel' + (st === 1 ? '' : 's') + (c.user_id ? '' : ' · <span class="muted">geen account</span>') + (c.status === 'blocked' ? ' <span class="pill bad">geblokkeerd</span>' : '') + '</span></a>';
        }).join('') : '<p class="empty">Nog geen klanten gevonden.</p>';
      } catch (e) { fail(e); }
    }
    $('#q').addEventListener('input', function (ev) { clearTimeout(t); t = setTimeout(function () { load(ev.target.value); }, 250); });
    load('');
  }

  function viewNewCustomer() {
    render('<div class="head"><div><p class="eyebrow">Klanten</p><h1>Nieuwe klant</h1></div></div>' +
      '<form id="f" class="card" novalidate>' +
      '<div class="field"><label for="n">Naam</label><input id="n" type="text" maxlength="120" required></div>' +
      '<div class="row"><div class="field"><label for="p">Telefoon</label><input id="p" type="tel" maxlength="20"></div>' +
      '<div class="field"><label for="e">E-mail</label><input id="e" type="email"></div></div>' +
      '<p class="hint">Met een e-mailadres wordt de klantkaart automatisch gekoppeld wanneer de klant later zelf een account aanmaakt en het e-mailadres bevestigt.</p>' +
      '<p class="err" id="er" role="alert"></p>' +
      '<div class="actions"><button class="btn btn-fill" type="submit">Opslaan</button><a class="btn btn-ghost" href="#/klanten">Annuleren</a></div></form>');
    $('#f').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var n = $('#n').value.trim();
      if (!n) { $('#er').textContent = 'Vul een naam in.'; return; }
      busy($('button[type=submit]'), async function () {
        var e = $('#e').value.trim();
        var c = await db.insert('customers', { full_name: n, phone: $('#p').value.trim() || null, email: e ? e.toLowerCase() : null });
        toast('Klant opgeslagen');
        location.hash = '#/klant/' + c[0].id;
      });
    });
  }

  async function viewCustomer(id) {
    render('<p class="loading">Klant laden…</p>');
    var r = await Promise.all([
      db.get('customers?select=*,loyalty_accounts(stamps,lifetime_stamps)&id=eq.' + enc(id)),
      db.get('rewards?select=*&customer_id=eq.' + enc(id) + '&order=issued_at.desc'),
      db.get('loyalty_transactions?select=*,appointments(starts_at,treatments(name))&customer_id=eq.' + enc(id) + '&order=created_at.desc&limit=40'),
      db.get('appointments?select=' + APPT + '&customer_id=eq.' + enc(id) + '&order=starts_at.desc&limit=60'),
      loyalty(),
      db.rpc('admin_wallet_status', { p_customer: id }).catch(function () { return null; })
    ]);
    var c = r[0][0];
    var wl = r[5];
    if (!c) { render('<p class="empty">Klant niet gevonden.</p>'); return; }
    var ls = r[4], st = c.loyalty_accounts ? c.loyalty_accounts.stamps : 0, need = ls.visits_required;
    var dots = '';
    for (var i = 1; i <= need; i++) dots += '<div class="stamp' + (i <= st ? ' on' : '') + '">' + i + '</div>';
    var TX = { stamp: 'Stempel', correction: 'Correctie', reward_conversion: 'Kaart vol → beloning' };
    var RW = { available: ['Te gebruiken', 'ok'], redeemed: ['Gebruikt', ''], expired: ['Verlopen', 'warn'], revoked: ['Ingetrokken', 'bad'] };

    render('<div class="head"><div><p class="eyebrow"><a href="#/klanten">Klanten</a></p><h1>' + esc(c.full_name) + '</h1>' +
      '<p class="sub">' + (c.member_no ? 'Klantnr. ' + esc(c.member_no) + ' · ' : '') + esc([c.phone, c.email].filter(Boolean).join(' · ') || 'Geen contactgegevens') + ' · ' + (c.user_id ? 'heeft een account' : 'geen account') + (c.status !== 'active' ? ' · <span class="pill bad">' + esc(c.status) + '</span>' : '') + '</p></div>' +
      '<a class="btn btn-fill" href="#/afspraak/nieuw?klant=' + esc(c.id) + '">+ Afspraak</a></div>' +
      '<div class="grid2">' +
      '<div class="card"><h2>Spaarkaart</h2><div class="stamps" style="grid-template-columns:repeat(' + Math.min(need, 10) + ',1fr)">' + dots + '</div>' +
      '<p class="small">' + st + ' van ' + need + ' · nog ' + Math.max(0, need - st) + ' tot ' + ls.discount_percent + '% korting · totaal ooit: ' + (c.loyalty_accounts ? c.loyalty_accounts.lifetime_stamps : 0) + '</p>' +
      '<form id="adj" class="section" novalidate style="margin-top:1rem"><h3>Stempels corrigeren</h3>' +
      '<div class="row"><div class="field"><label for="dl">Aantal (bijv. 1 of -1)</label><input id="dl" type="number" step="1" min="-50" max="50"></div>' +
      '<div class="field" style="grid-column:span 2"><label for="rs">Reden (verplicht)</label><input id="rs" type="text" maxlength="200"></div></div>' +
      '<button class="btn btn-ghost btn-sm" type="submit">Correctie opslaan</button></form></div>' +
      '<div class="card"><h2>Beloningen</h2>' + (r[1].length ? '<div class="list">' + r[1].map(function (w) {
        var s = RW[w.status] || [w.status, ''];
        return '<div class="linkrow"><span><span class="code">' + esc(w.code) + '</span><br><span class="small muted">' + w.discount_percent + '% · geldig tot ' + esc(fDate(w.expires_at)) + (w.redeemed_at ? ' · gebruikt ' + esc(fDate(w.redeemed_at)) : '') + '</span></span><span class="pill ' + s[1] + '">' + esc(s[0]) + '</span></div>';
      }).join('') + '</div>' : '<p class="empty">Nog geen beloningen.</p>') + '</div>' +
      '</div>' + walletCard(wl) +
      '<div class="section"><h2>Afspraken</h2><div class="list">' + (r[3].length ? r[3].map(function (a) { return apptItem(a, true); }).join('') : '<p class="empty">Nog geen afspraken.</p>') + '</div></div>' +
      '<div class="section card"><h2>Spaarhistorie</h2>' + (r[2].length ? '<div class="scroll"><table><thead><tr><th>Datum</th><th>Wat</th><th>Aantal</th><th>Toelichting</th></tr></thead><tbody>' + r[2].map(function (x) {
        return '<tr><td>' + esc(fDT(x.created_at)) + '</td><td>' + esc(TX[x.type] || x.type) + '</td><td>' + (x.delta > 0 ? '+' : '') + x.delta + '</td><td>' + esc(x.reason || (x.appointments ? (x.appointments.treatments ? x.appointments.treatments.name : '') + ' ' + fDate(x.appointments.starts_at) : '')) + '</td></tr>';
      }).join('') + '</tbody></table></div>' : '<p class="empty">Nog geen stempels.</p>') + '</div>' +
      '<details class="section card"><summary><strong>Gegevens wijzigen</strong></summary>' +
      '<form id="ed" novalidate style="margin-top:1rem">' +
      '<div class="field"><label for="en">Naam</label><input id="en" type="text" maxlength="120" value="' + esc(c.full_name) + '"></div>' +
      '<div class="row"><div class="field"><label for="ep">Telefoon</label><input id="ep" type="tel" maxlength="20" value="' + esc(c.phone || '') + '"></div>' +
      '<div class="field"><label for="ee">E-mail</label><input id="ee" type="email" value="' + esc(c.email || '') + '"></div>' +
      '<div class="field"><label for="es">Status</label><select id="es"><option value="active">Actief</option><option value="blocked">Geblokkeerd</option></select></div></div>' +
      '<button class="btn btn-fill btn-sm" type="submit">Opslaan</button></form></details>');
    $('#es').value = c.status === 'blocked' ? 'blocked' : 'active';

    bindApptActions(function () { viewCustomer(id); });
    if ($('#wrf')) $('#wrf').onclick = function () {
      busy($('#wrf'), async function () { await db.rpc('admin_wallet_refresh', { p_customer: id }); toast('Bijwerking naar Apple Wallet verstuurd'); viewCustomer(id); });
    };
    if ($('#wri')) $('#wri').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var why = $('#wrr').value.trim();
      if (why.length < 3) { toast('Geef een reden op.', true); return; }
      if (!confirm('De huidige Wallet-kaart van deze klant wordt ongeldig. De klant voegt daarna een nieuwe kaart toe via Mijn account. Doorgaan?')) return;
      busy($('#wri button'), async function () { await db.rpc('admin_wallet_reissue', { p_customer: id, p_reason: why }); toast('Kaart ingetrokken; klant kan een nieuwe toevoegen'); viewCustomer(id); });
    });
    $('#adj').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var d = parseInt($('#dl').value, 10), why = $('#rs').value.trim();
      if (!d) { toast('Vul een aantal in (niet 0).', true); return; }
      if (why.length < 3) { toast('Geef een reden op.', true); return; }
      busy($('#adj button'), async function () {
        await db.rpc('adjust_stamps', { p_customer: id, p_delta: d, p_reason: why });
        toast('Correctie opgeslagen'); viewCustomer(id);
      });
    });
    $('#ed').addEventListener('submit', function (ev) {
      ev.preventDefault();
      busy($('#ed button'), async function () {
        await db.rpc('admin_update_customer', { p_customer: id, p_full_name: $('#en').value, p_email: $('#ee').value, p_phone: $('#ep').value, p_status: $('#es').value });
        toast('Gegevens opgeslagen'); viewCustomer(id);
      });
    });
  }

  /* Apple Wallet-status van een klant. De pas werkt zichzelf bij; deze knoppen zijn alleen voor storingen. */
  function walletCard(w) {
    if (!w) return '<div class="section card"><h2>Wallet-kaart</h2><p class="small muted">Status kon niet worden geladen.</p></div>';
    if (!w.has_pass) return '<div class="section card"><h2>Wallet-kaart</h2><p class="small muted">Deze klant heeft nog geen Wallet-kaart. De klant voegt die zelf toe via Mijn account.</p></div>';
    return '<div class="section card"><h2>Wallet-kaart</h2>' +
      '<p class="small">Kaart gemaakt ' + esc(fDate(w.created_at)) + ' · laatst bijgewerkt ' + esc(fDT(w.updated_at)) + ' · Apple Wallet: ' + w.devices + ' ' + (w.devices === 1 ? 'toestel' : 'toestellen') + ' · Google Wallet: ' + (w.google ? 'ja' : 'nee') + '</p>' +
      '<p class="small muted">Stempels en beloningen worden automatisch naar de kaart gestuurd.</p>' +
      '<div class="actions"><button class="btn btn-ghost btn-sm" id="wrf" type="button">Opnieuw naar toestel sturen</button></div>' +
      '<form id="wri" class="section" novalidate style="margin-top:1rem"><h3>Kaart intrekken en opnieuw uitgeven</h3>' +
      '<p class="small muted">Bijvoorbeeld bij een verloren telefoon. De oude kaart werkt daarna niet meer.</p>' +
      '<div class="field"><label for="wrr">Reden (verplicht)</label><input id="wrr" type="text" maxlength="200"></div>' +
      '<button class="btn btn-bad btn-sm" type="submit">Kaart intrekken</button></form></div>';
  }

  /* ---------- Gastafspraak koppelen ---------- */
  async function viewLink(apptId) {
    render('<p class="loading">Laden…</p>');
    var a = (await db.get('appointments?select=' + APPT + '&id=eq.' + enc(apptId)))[0];
    if (!a) { render('<p class="empty">Afspraak niet gevonden.</p>'); return; }
    render('<div class="head"><div><p class="eyebrow">Agenda</p><h1>Koppel aan klant</h1><p class="sub">' + esc(a.guest_name || '') + ' · ' + esc(a.treatments ? a.treatments.name : '') + ' · ' + esc(fDT(a.starts_at)) + '</p></div></div>' +
      '<p class="hint">Is de afspraak al afgerond, dan krijgt de klant de stempel alsnog (één keer).</p>' +
      '<div class="field section" style="margin-top:1rem"><label for="q">Zoek klant</label><input id="q" type="search" autocomplete="off" value="' + esc(a.guest_name || '') + '"></div>' +
      '<div id="res" class="list" style="margin-top:1rem"></div>' +
      '<p class="section"><a class="btn btn-ghost" href="#/klant/nieuw">Klant bestaat nog niet? Eerst aanmaken</a></p>');
    var t;
    async function load(q) {
      var rows = await searchCustomers(q, 10);
      $('#res').innerHTML = rows.length ? rows.map(function (c) {
        return '<button type="button" class="linkrow" data-id="' + esc(c.id) + '"><span><strong>' + esc(c.full_name) + '</strong> <span class="muted small">' + esc(c.phone || c.email || '') + '</span></span><span class="small">Koppel</span></button>';
      }).join('') : '<p class="empty">Geen klant gevonden.</p>';
      $$('#res [data-id]').forEach(function (b) {
        b.addEventListener('click', function () {
          busy(b, async function () {
            await db.rpc('admin_link_appointment', { p_appointment: apptId, p_customer: b.getAttribute('data-id') });
            toast('Gekoppeld'); location.hash = '#/klant/' + b.getAttribute('data-id');
          });
        });
      });
    }
    $('#q').addEventListener('input', function (ev) { clearTimeout(t); t = setTimeout(function () { load(ev.target.value).catch(fail); }, 250); });
    load(a.guest_name || '').catch(fail);
  }

  /* ---------- Code inwisselen ---------- */
  function viewRedeem() {
    render('<div class="head"><div><p class="eyebrow">Beloningen</p><h1>Code inwisselen</h1><p class="sub">Controleer en gebruik een kortingscode van de spaarkaart.</p></div></div>' +
      '<form id="f" class="card" novalidate><div class="field"><label for="c">Kortingscode</label><input id="c" type="text" autocomplete="off" autocapitalize="characters" placeholder="LB-XXXX-XXXX" class="code"></div>' +
      '<button class="btn btn-fill" type="submit">Controleren</button></form><div id="out" class="section"></div>');
    $('#f').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var code = $('#c').value.trim().toUpperCase();
      if (!code) return;
      busy($('#f button'), async function () {
        var w = (await db.get('rewards?select=*,customers(id,full_name)&code=eq.' + enc(code)))[0];
        if (!w) { $('#out').innerHTML = '<p class="err">Deze code bestaat niet.</p>'; return; }
        var usable = w.status === 'available' && new Date(w.expires_at) > new Date();
        $('#out').innerHTML = '<div class="card"><p class="code">' + esc(w.code) + '</p><h2 style="margin-top:.4rem">' + w.discount_percent + '% korting</h2>' +
          '<p>Voor <a href="#/klant/' + esc(w.customers.id) + '">' + esc(w.customers.full_name) + '</a> · geldig tot ' + esc(fDate(w.expires_at)) + '</p>' +
          '<p class="small muted" style="margin-top:.4rem">' + esc(w.terms) + '</p>' +
          (usable ? '<div class="actions"><button class="btn btn-ok" id="use">Nu inwisselen</button></div>'
                  : '<p class="err" style="margin-top:.8rem">' + (w.status === 'redeemed' ? 'Al gebruikt op ' + esc(fDT(w.redeemed_at)) + '.' : 'Niet meer geldig.') + '</p>') + '</div>';
        if (usable) $('#use').addEventListener('click', function () {
          if (!window.confirm('Code ' + w.code + ' nu inwisselen? Dit kan niet ongedaan worden gemaakt.')) return;
          var b = this;
          busy(b, async function () {
            await db.rpc('redeem_reward', { p_code: w.code, p_appointment: null });
            toast('Ingewisseld'); $('#out').innerHTML = '<div class="card"><h2>Ingewisseld</h2><p>' + esc(w.code) + ' is gebruikt en kan niet nog eens worden ingewisseld.</p></div>';
          });
        });
      });
    });
  }

  /* ---------- Instellingen ---------- */
  var DAYS = ['Zondag', 'Maandag', 'Dinsdag', 'Woensdag', 'Donderdag', 'Vrijdag', 'Zaterdag'];
  async function viewSettings() {
    render('<p class="loading">Instellingen laden…</p>');
    var r = await Promise.all([loyalty(true), db.get('business_settings?select=*&id=eq.1'), db.get('business_hours?select=*&order=weekday,opens_at'), treatments(true), db.get('treatment_reminders?select=*&order=offset_days')]);
    var ls = r[0], bs = r[1][0], hours = r[2], tr = r[3], rem = r[4];
    var dayOrder = [1, 2, 3, 4, 5, 6, 0];

    render('<div class="head"><div><p class="eyebrow">Beheer</p><h1>Instellingen</h1></div><a class="btn btn-ghost" href="#/log">Logboek</a></div>' +

      '<div class="grid2"><form id="fl" class="card" novalidate><h2>Spaarkaart</h2>' +
      '<label class="check"><input id="la" type="checkbox"' + (ls.active ? ' checked' : '') + '> Spaarprogramma actief</label>' +
      '<div class="row"><div class="field"><label for="lv">Bezoeken voor beloning</label><input id="lv" type="number" min="1" max="50" value="' + ls.visits_required + '"></div>' +
      '<div class="field"><label for="lp">Korting (%)</label><input id="lp" type="number" min="1" max="100" value="' + ls.discount_percent + '"></div>' +
      '<div class="field"><label for="ld">Geldig (dagen)</label><input id="ld" type="number" min="7" max="730" value="' + ls.validity_days + '"></div></div>' +
      '<div class="field"><label for="lt">Voorwaarden (ziet de klant)</label><textarea id="lt" maxlength="1000">' + esc(ls.terms) + '</textarea></div>' +
      '<p class="hint">Wijzigingen gelden voor nieuwe beloningen; al uitgegeven codes houden hun eigen korting en geldigheid.</p>' +
      '<button class="btn btn-fill btn-sm" type="submit">Opslaan</button></form>' +

      '<form id="fb" class="card" novalidate><h2>Agenda</h2>' +
      '<div class="row"><div class="field"><label for="bb">Pauze tussen afspraken (min)</label><input id="bb" type="number" min="0" max="120" value="' + bs.buffer_minutes + '"></div>' +
      '<div class="field"><label for="bc">Klant mag annuleren tot (uur vooraf)</label><input id="bc" type="number" min="0" max="168" value="' + bs.cancel_until_hours + '"></div></div>' +
      '<div class="row"><div class="field"><label for="bs">Tijdstappen online (min)</label><input id="bs" type="number" min="5" max="60" value="' + bs.slot_step_minutes + '"></div>' +
      '<div class="field"><label for="bl">Online minimaal vooraf (uur)</label><input id="bl" type="number" min="0" max="168" value="' + bs.min_lead_hours + '"></div>' +
      '<div class="field"><label for="bm">Online max. vooruit (dagen)</label><input id="bm" type="number" min="1" max="365" value="' + bs.max_days_ahead + '"></div></div>' +
      '<label class="check"><input id="bo" type="checkbox"' + (bs.online_booking_enabled ? ' checked' : '') + '> Klanten mogen online boeken via dlfaesthetics.nl/account</label>' +
      '<p class="hint">Alleen behandelingen met een duur én het vinkje “Online” zijn te boeken, binnen je openingstijden. Uit = klanten boeken via WhatsApp.</p>' +
      '<button class="btn btn-fill btn-sm" type="submit">Opslaan</button></form></div>' +

      '<div class="card section"><h2>Openingstijden</h2>' +
      (hours.length ? '<div class="scroll"><table><tbody>' + dayOrder.map(function (d) {
        var hs = hours.filter(function (h) { return h.weekday === d; });
        return '<tr><td>' + DAYS[d] + '</td><td>' + (hs.length ? hs.map(function (h) {
          return esc(h.opens_at.slice(0, 5)) + '–' + esc(h.closes_at.slice(0, 5)) + ' <button class="btn btn-bad btn-sm" data-delh="' + d + '|' + esc(h.opens_at) + '" aria-label="Verwijder ' + DAYS[d] + ' ' + esc(h.opens_at.slice(0, 5)) + '">×</button>';
        }).join(' ') : '<span class="muted">gesloten</span>') + '</td></tr>';
      }).join('') + '</tbody></table></div>' : '<p class="empty">Nog geen openingstijden ingesteld.</p>') +
      '<form id="fh" novalidate class="section" style="margin-top:1rem"><div class="row">' +
      '<div class="field"><label for="hd">Dag</label><select id="hd">' + dayOrder.map(function (d) { return '<option value="' + d + '">' + DAYS[d] + '</option>'; }).join('') + '</select></div>' +
      '<div class="field"><label for="ho">Van</label><input id="ho" type="time" step="300"></div>' +
      '<div class="field"><label for="hc">Tot</label><input id="hc" type="time" step="300"></div></div>' +
      '<p class="hint">Pauze? Voeg twee blokken toe op dezelfde dag (bijv. 09:00–12:30 en 13:30–18:00).</p>' +
      '<button class="btn btn-ghost btn-sm" type="submit">Tijdblok toevoegen</button></form></div>' +

      '<div class="card section"><h2>Behandelingen</h2><p class="hint">Prijzen staan ook op de website; pas die daar ook aan als ze veranderen.</p>' +
      '<div class="scroll"><table><thead><tr><th>Behandeling</th><th>Prijs (€)</th><th>Duur (min)</th><th>Actief</th><th>Spaart mee</th><th>Online</th><th></th></tr></thead><tbody>' +
      tr.map(function (t) {
        return '<tr data-tr="' + esc(t.id) + '"><td>' + esc(t.name) + '<br><span class="small muted">' + esc(t.category) + '</span></td>' +
          '<td><input type="number" min="0" step="0.01" data-f="price" value="' + (t.price_cents / 100) + '" aria-label="Prijs ' + esc(t.name) + '"></td>' +
          '<td><input type="number" min="5" max="600" step="5" data-f="dur" value="' + (t.duration_minutes || '') + '" aria-label="Duur ' + esc(t.name) + '"></td>' +
          '<td><input type="checkbox" data-f="active"' + (t.active ? ' checked' : '') + ' aria-label="Actief ' + esc(t.name) + '"></td>' +
          '<td><input type="checkbox" data-f="loyal"' + (t.loyalty_eligible ? ' checked' : '') + ' aria-label="Spaart mee ' + esc(t.name) + '"></td>' +
          '<td><input type="checkbox" data-f="online"' + (t.bookable_online ? ' checked' : '') + ' aria-label="Online te boeken ' + esc(t.name) + '"></td>' +
          '<td><button class="btn btn-ghost btn-sm" data-savetr>Opslaan</button></td></tr>';
      }).join('') + '</tbody></table></div></div>' +

      '<div class="card section"><h2>Onderhoudsherinneringen</h2><p class="hint">Na het afronden van een behandeling krijgt de klant (met toestemming) op deze dagen een melding, tenzij ze al een nieuwe afspraak heeft. Jij bepaalt de dagen en teksten.</p>' +
      '<div class="field" style="margin-top:.8rem"><label for="rt">Behandeling</label><select id="rt">' + tr.map(function (t) { return '<option value="' + esc(t.id) + '">' + esc(t.name) + '</option>'; }).join('') + '</select></div>' +
      '<div id="rl" class="list section" style="margin-top:1rem"></div>' +
      '<form id="fr" novalidate class="section" style="margin-top:1rem"><h3>Herinnering toevoegen</h3>' +
      '<div class="row"><div class="field"><label for="ro">Na hoeveel dagen</label><input id="ro" type="number" min="1" max="730"></div>' +
      '<div class="field" style="grid-column:span 2"><label for="rti">Titel</label><input id="rti" type="text" maxlength="80"></div></div>' +
      '<div class="field"><label for="rb">Tekst</label><textarea id="rb" maxlength="300"></textarea></div>' +
      '<button class="btn btn-ghost btn-sm" type="submit">Toevoegen</button></form></div>');

    $('#fl').addEventListener('submit', function (ev) {
      ev.preventDefault();
      busy($('#fl button'), async function () {
        await db.update('loyalty_settings?id=eq.1', { active: $('#la').checked, visits_required: +$('#lv').value, discount_percent: +$('#lp').value, validity_days: +$('#ld').value, terms: $('#lt').value.trim(), updated_at: new Date().toISOString() });
        cache.loyalty = null; toast('Spaarkaart opgeslagen');
      });
    });
    $('#fb').addEventListener('submit', function (ev) {
      ev.preventDefault();
      busy($('#fb button'), async function () {
        await db.update('business_settings?id=eq.1', { buffer_minutes: +$('#bb').value, cancel_until_hours: +$('#bc').value, slot_step_minutes: +$('#bs').value, min_lead_hours: +$('#bl').value, max_days_ahead: +$('#bm').value, online_booking_enabled: $('#bo').checked });
        toast('Agenda-instellingen opgeslagen');
      });
    });
    $$('[data-delh]').forEach(function (b) {
      b.addEventListener('click', function () {
        var p = b.getAttribute('data-delh').split('|');
        busy(b, async function () {
          await db.remove('business_hours?weekday=eq.' + enc(p[0]) + '&opens_at=eq.' + enc(p[1]));
          toast('Tijdblok verwijderd'); viewSettings();
        });
      });
    });
    $('#fh').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var o = $('#ho').value, c = $('#hc').value;
      if (!o || !c || c <= o) { toast('Vul een geldige begin- en eindtijd in.', true); return; }
      busy($('#fh button'), async function () {
        await db.insert('business_hours', { weekday: +$('#hd').value, opens_at: o, closes_at: c });
        toast('Tijdblok toegevoegd'); viewSettings();
      });
    });
    $$('[data-savetr]').forEach(function (b) {
      b.addEventListener('click', function () {
        var row = b.closest('tr'), id = row.getAttribute('data-tr');
        var price = Math.round(parseFloat(row.querySelector('[data-f=price]').value.replace(',', '.')) * 100);
        var dur = row.querySelector('[data-f=dur]').value;
        if (!(price >= 0)) { toast('Ongeldige prijs.', true); return; }
        var online = row.querySelector('[data-f=online]').checked;
        if (online && !dur) { toast('Vul eerst een duur in; zonder duur kan een behandeling niet online geboekt worden.', true); return; }
        busy(b, async function () {
          await db.update('treatments?id=eq.' + enc(id), { price_cents: price, duration_minutes: dur ? +dur : null, active: row.querySelector('[data-f=active]').checked, loyalty_eligible: row.querySelector('[data-f=loyal]').checked, bookable_online: online });
          cache.treatments = null; toast('Behandeling opgeslagen');
        });
      });
    });
    function showRem() {
      var tid = $('#rt').value;
      var list = rem.filter(function (x) { return x.treatment_id === tid; });
      $('#rl').innerHTML = list.length ? list.map(function (x) {
        return '<div class="item" style="grid-template-columns:auto 1fr auto"><div class="time">' + x.offset_days + 'd</div><div><div class="who">' + esc(x.title) + '</div><div class="what">' + esc(x.body) + '</div></div>' +
          '<div><button class="btn btn-bad btn-sm" data-delr="' + esc(x.id) + '">Verwijder</button></div></div>';
      }).join('') : '<p class="empty">Nog geen herinneringen voor deze behandeling.</p>';
      $$('[data-delr]').forEach(function (b) {
        b.addEventListener('click', function () {
          busy(b, async function () {
            await db.remove('treatment_reminders?id=eq.' + enc(b.getAttribute('data-delr')));
            rem = rem.filter(function (x) { return x.id !== b.getAttribute('data-delr'); }); showRem(); toast('Herinnering verwijderd');
          });
        });
      });
    }
    $('#rt').addEventListener('change', showRem); showRem();
    $('#fr').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var o = +$('#ro').value, ti = $('#rti').value.trim(), bo = $('#rb').value.trim();
      if (!o || !ti || !bo) { toast('Vul dagen, titel en tekst in.', true); return; }
      busy($('#fr button'), async function () {
        var row = await db.insert('treatment_reminders', { treatment_id: $('#rt').value, offset_days: o, title: ti, body: bo });
        rem.push(row[0]); rem.sort(function (a, b) { return a.offset_days - b.offset_days; });
        $('#ro').value = ''; $('#rti').value = ''; $('#rb').value = ''; showRem(); toast('Herinnering toegevoegd');
      });
    });
  }

  /* ---------- Logboek ---------- */
  async function viewLog() {
    render('<p class="loading">Logboek laden…</p>');
    var rows = await db.get('audit_log?select=id,created_at,action,table_name&order=id.desc&limit=80');
    var A = { INSERT: 'aangemaakt', UPDATE: 'gewijzigd', DELETE: 'verwijderd' };
    var T = { customers: 'Klant', appointments: 'Afspraak', loyalty_transactions: 'Stempel/correctie', rewards: 'Beloning', treatments: 'Behandeling', treatment_reminders: 'Herinnering', loyalty_settings: 'Spaarkaart-instellingen', business_settings: 'Agenda-instellingen', business_hours: 'Openingstijden', closures: 'Sluiting', admin_users: 'Beheerder' };
    render('<div class="head"><div><p class="eyebrow"><a href="#/instellingen">Instellingen</a></p><h1>Logboek</h1><p class="sub">De laatste 80 wijzigingen. Wordt automatisch bijgehouden en kan niet worden aangepast.</p></div></div>' +
      '<div class="card scroll"><table><thead><tr><th>Wanneer</th><th>Wat</th><th>Actie</th></tr></thead><tbody>' +
      rows.map(function (x) { return '<tr><td>' + esc(fDT(x.created_at)) + '</td><td>' + esc(T[x.table_name] || x.table_name) + '</td><td>' + esc(A[x.action] || x.action) + '</td></tr>'; }).join('') +
      '</tbody></table></div>');
  }

  /* ---------- router ---------- */
  function route() {
    if (!db.user()) return showLogin();
    var h = location.hash.replace(/^#\/?/, '') || 'vandaag';
    var parts = h.split('?'), path = parts[0].split('/'), params = {};
    (parts[1] || '').split('&').forEach(function (kv) { if (kv) { var p = kv.split('='); params[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || ''); } });
    var tab = { vandaag: 'vandaag', afspraak: 'vandaag', koppel: 'vandaag', klanten: 'klanten', klant: 'klanten', inwisselen: 'inwisselen', instellingen: 'instellingen', log: 'instellingen' }[path[0]];
    $$('.tabs a', document).forEach(function (a) { if (a.getAttribute('data-tab') === tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    var p;
    switch (path[0]) {
      case 'afspraak': p = viewNewAppt(params); break;
      case 'klanten': p = viewCustomers(); break;
      case 'klant': p = path[1] === 'nieuw' ? viewNewCustomer() : viewCustomer(path[1]); break;
      case 'koppel': p = viewLink(path[1]); break;
      case 'inwisselen': p = viewRedeem(); break;
      case 'instellingen': p = viewSettings(); break;
      case 'log': p = viewLog(); break;
      default: p = viewAgenda();
    }
    Promise.resolve(p).catch(function (e) { fail(e); render('<p class="err">' + esc(e.message) + '</p>'); });
  }

  window.addEventListener('hashchange', route);
  document.getElementById('uitloggen').addEventListener('click', function () { db.signOut().then(function () { location.hash = ''; showLogin(); }); });
  if (db.user()) checkAdmin(); else showLogin();
})();
