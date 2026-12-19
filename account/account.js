/* DLF Aesthetics Beauty Club — klantenportaal.
   Inloggen (code per e-mail), afspraken, kortingscodes, (optioneel) online boeken,
   profiel en privacy. Alle regels worden in de database afgedwongen
   (Row Level Security + functies); deze pagina is alleen de bediening. */
(function () {
  'use strict';
  var db = new window.Supa('lb_account_sessie', window.localStorage);
  var app = document.getElementById('app');
  var bar = document.getElementById('bar');
  var TZ = 'Europe/Amsterdam';
  var WA = 'https://wa.me/31685638763';
  var CONSENT_VERSION = 'beauty-club-2026-12';
  var HERE = window.location.origin + '/account/';
  var S = null;   // geladen gegevens van de ingelogde klant

  /* ---------- hulpfuncties ---------- */
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function euro(c) { return '€' + (c / 100).toLocaleString('nl-NL', { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 }); }
  function $(s, el) { return (el || app).querySelector(s); }
  function $$(s, el) { return Array.prototype.slice.call((el || app).querySelectorAll(s)); }
  function fTime(iso) { return new Date(iso).toLocaleTimeString('nl-NL', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }); }
  function fDay(iso) { return new Date(iso).toLocaleDateString('nl-NL', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' }); }
  function fDate(iso) { return new Date(iso).toLocaleDateString('nl-NL', { timeZone: TZ, day: 'numeric', month: 'long', year: 'numeric' }); }
  function todayYmd() { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
  function addDays(s, n) { var a = s.split('-').map(Number); return new Date(Date.UTC(a[0], a[1] - 1, a[2] + n)).toISOString().slice(0, 10); }
  function validEmail(v) { return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v); }

  var toastT;
  function toast(msg, bad) {
    var t = document.getElementById('toast');
    t.textContent = msg; t.className = 'toast show' + (bad ? ' bad' : '');
    clearTimeout(toastT); toastT = setTimeout(function () { t.className = 'toast'; }, 3600);
  }
  function fail(e) {
    if (e && e.status === 401) { db.signOut().then(function () { S = null; viewAuth('in'); }); }
    toast((e && e.message) || 'Er ging iets mis.', true);
  }
  async function busy(el, fn) {
    if (el) el.disabled = true;
    try { return await fn(); } catch (e) { fail(e); } finally { if (el) el.disabled = false; }
  }
  function render(html, narrow) {
    app.className = 'app' + (narrow ? ' narrow' : '');
    app.innerHTML = html; app.focus({ preventScroll: true }); window.scrollTo(0, 0);
  }
  function setTab(name) {
    $$('.tabs a', bar).forEach(function (a) {
      if (a.getAttribute('data-tab') === name) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  }

  /* ---------- inloggen: code per e-mail (standaard) of wachtwoord ---------- */
  var codeEmail = '', resendAt = 0;
  function viewAuth(mode, note) {
    bar.hidden = true;
    mode = mode || 'in';
    var emailField = '<div class="field"><label for="e">E-mailadres</label><input id="e" type="email" inputmode="email" autocomplete="email" autocapitalize="none" spellcheck="false" required value="' + esc(codeEmail) + '"></div>';
    var forms = {
      in: '<form id="f" novalidate>' + emailField +
        '<button class="btn btn-fill" type="submit">Stuur mij een inlogcode</button>' +
        '<p class="small muted">Nieuw? Dan maken we meteen je account aan. Geen wachtwoord nodig.</p>' +
        '<button class="linkbtn" type="button" data-mode="pw">Liever inloggen met wachtwoord</button></form>',
      code: '<form id="f" novalidate>' +
        '<div class="field"><label for="k">Inlogcode</label><input id="k" class="otp" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]*" maxlength="10" required></div>' +
        '<button class="btn btn-fill" type="submit">Inloggen</button>' +
        '<div class="row-links"><button class="linkbtn" type="button" id="again">Nieuwe code sturen</button><button class="linkbtn" type="button" data-mode="in">Ander e-mailadres</button></div></form>',
      pw: '<form id="f" novalidate>' + emailField +
        '<div class="field"><label for="p">Wachtwoord</label><input id="p" type="password" autocomplete="current-password" required></div>' +
        '<button class="btn btn-fill" type="submit">Inloggen</button>' +
        '<div class="row-links"><button class="linkbtn" type="button" data-mode="in">Inloggen met een code</button><button class="linkbtn" type="button" data-mode="reset">Wachtwoord vergeten?</button></div></form>',
      reset: '<form id="f" novalidate>' + emailField +
        '<button class="btn btn-fill" type="submit">Stuur herstellink</button>' +
        '<button class="linkbtn" type="button" data-mode="in">Inloggen met een code</button></form>'
    };
    var title = { in: 'Mijn account', code: 'Check je e-mail', pw: 'Inloggen', reset: 'Wachtwoord vergeten' }[mode];
    var sub = mode === 'code'
      ? 'We hebben een code gestuurd naar <strong>' + esc(codeEmail) + '</strong>. Vul die hieronder in. Niets ontvangen? Kijk ook in je spam.'
      : 'Al je afspraken op één plek.';
    render('<div class="auth"><div class="card">' +
      '<a class="brand" href="/" aria-label="Naar de website"><img src="/images/logo-mark-brown.png?v=6" alt="DLF Aesthetics" width="455" height="330"></a>' +
      '<p class="eyebrow">Beauty Club</p><h1>' + title + '</h1>' +
      '<p class="sub" style="margin-bottom:1.2rem">' + sub + '</p>' +
      (note ? '<p class="notice" role="status" style="margin-bottom:1rem">' + esc(note) + '</p>' : '') +
      forms[mode] + '</div></div>', true);

    $$('[data-mode]').forEach(function (b) { b.addEventListener('click', function () { if ($('#e')) codeEmail = $('#e').value.trim().toLowerCase(); viewAuth(b.getAttribute('data-mode')); }); });

    async function send(email) {
      await db.sendCode(email, HERE);
      codeEmail = email; resendAt = Date.now() + 60000;
      viewAuth('code');
    }
    if (mode === 'code') {
      var k = $('#k');
      k.addEventListener('input', function () { k.value = k.value.replace(/\D/g, ''); });
      $('#again').addEventListener('click', function () {
        var wait = Math.ceil((resendAt - Date.now()) / 1000);
        if (wait > 0) { toast('Je kunt over ' + wait + ' seconden een nieuwe code aanvragen.'); return; }
        busy($('#again'), function () { return send(codeEmail).then(function () { toast('Nieuwe code verstuurd.'); }); });
      });
      $('#f').addEventListener('submit', function (ev) {
        ev.preventDefault();
        var code = k.value.trim();
        if (code.length < 6) { toast('Vul de code uit de e-mail in.', true); return; }
        busy($('#f button[type=submit]'), async function () { await db.verifyCode(codeEmail, code); await start(); });
      });
      k.focus();
      return;
    }

    $('#f').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var email = $('#e').value.trim().toLowerCase();
      if (!validEmail(email)) { toast('Vul een geldig e-mailadres in.', true); return; }
      codeEmail = email;
      busy($('#f button[type=submit]'), async function () {
        if (mode === 'in') {
          await send(email);
        } else if (mode === 'pw') {
          var pw = $('#p').value;
          if (!pw) { toast('Vul je wachtwoord in.', true); return; }
          await db.signIn(email, pw);
          await start();
        } else {
          await db.recover(email, HERE);
          viewAuth('in', 'Als er een account is met ' + email + ', staat er nu een e-mail met een herstellink in je inbox.');
        }
      });
    });
    var first = $('#e'); if (first && !first.value) first.focus();
  }

  function viewNewPassword() {
    bar.hidden = true;
    render('<div class="auth"><div class="card"><p class="eyebrow">Beauty Club</p><h1>Nieuw wachtwoord</h1>' +
      '<form id="f" novalidate style="margin-top:1rem"><div class="field"><label for="p">Nieuw wachtwoord (minimaal 8 tekens)</label><input id="p" type="password" autocomplete="new-password" minlength="8" required></div>' +
      '<button class="btn btn-fill" type="submit">Opslaan</button></form></div></div>', true);
    $('#f').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var pw = $('#p').value;
      if (pw.length < 8) { toast('Kies een wachtwoord van minimaal 8 tekens.', true); return; }
      busy($('#f button'), async function () { await db.setPassword(pw); toast('Je wachtwoord is gewijzigd.'); await start(); });
    });
    $('#p').focus();
  }

  /* ---------- gegevens laden ---------- */
  async function load() {
    var me = (await db.get('customers?select=id,full_name,email,phone,status,created_at,email_reminders'))[0];
    if (!me) {
      var adm = await db.get('admin_users?select=role&limit=1').catch(function () { return []; });
      return { admin: adm.length > 0 };
    }
    var r = await Promise.all([
      db.get('consents?select=kind,granted,created_at&order=created_at.desc'),
      db.get('loyalty_accounts?select=stamps,lifetime_stamps'),
      db.get('loyalty_settings?select=active,visits_required,discount_percent,validity_days,terms&id=eq.1'),
      db.get('rewards?select=id,code,discount_percent,terms,status,issued_at,expires_at,redeemed_at&order=issued_at.desc'),
      db.get('appointments?select=id,starts_at,ends_at,status,price_cents,source,treatments(name)&order=starts_at.desc'),
      db.get('loyalty_transactions?select=type,delta,reason,created_at&order=created_at.desc&limit=50'),
      db.get('business_settings?select=online_booking_enabled,cancel_until_hours,max_days_ahead&id=eq.1')
    ]);
    var consent = {};
    r[0].forEach(function (c) { if (!(c.kind in consent)) consent[c.kind] = c.granted; });   // nieuwste per soort
    return { me: me, consent: consent, acct: r[1][0] || { stamps: 0, lifetime_stamps: 0 }, ls: r[2][0], rewards: r[3],
             appts: r[4], tx: r[5], bs: r[6][0] || {} };
  }

  async function start() {
    render('<p class="loading">Je account laden…</p>');
    try { S = await load(); } catch (e) { fail(e); if (!db.session) return; render('<div class="card"><p>Je gegevens konden niet worden geladen.</p><div class="actions"><button class="btn btn-ghost" id="rt">Opnieuw proberen</button></div></div>', true); $('#rt').onclick = start; return; }
    if (!S.me) {
      bar.hidden = true;
      render('<div class="auth"><div class="card"><h1>' + (S.admin ? 'Beheerdersaccount' : 'Even geduld') + '</h1><p class="sub">' +
        (S.admin ? 'Dit is een beheerdersaccount en heeft geen spaarkaart.' : 'Je account wordt nog klaargezet. Probeer het over een minuut opnieuw.') + '</p>' +
        '<div class="actions">' + (S.admin ? '<a class="btn btn-fill" href="/beheer/">Naar beheer</a>' : '<button class="btn btn-fill" id="rt">Opnieuw</button>') +
        '<button class="btn btn-ghost" id="lo">Uitloggen</button></div></div></div>', true);
      if ($('#rt')) $('#rt').onclick = start;
      $('#lo').onclick = logout;
      return;
    }
    if (!S.consent.privacy || !S.consent.terms) { viewConsent(); return; }
    bar.hidden = false;
    route();
  }

  async function logout() { await db.signOut(); S = null; viewAuth('in', 'Je bent uitgelogd.'); }

  /* Eerste keer: naam en toestemming vastleggen (bewijs voor de AVG) */
  function viewConsent() {
    bar.hidden = true;
    var me = S.me, guess = (me.email || '').split('@')[0];
    var name = me.full_name && me.full_name !== guess && me.full_name !== 'Klant' ? me.full_name : '';
    render('<div class="auth"><div class="card"><p class="eyebrow">Welkom bij de Beauty Club</p><h1>Nog één stap</h1>' +
      '<form id="f" novalidate style="margin-top:1rem">' +
      '<div class="field"><label for="n">Je naam</label><input id="n" type="text" autocomplete="name" maxlength="120" required value="' + esc(name) + '"></div>' +
      '<label class="check"><input id="c" type="checkbox"> <span>Ik ga akkoord met de <a href="/privacy" target="_blank" rel="noopener">privacyverklaring</a>.</span></label>' +
      '<button class="btn btn-fill" type="submit">Naar mijn account</button><button class="linkbtn" type="button" id="lo">Uitloggen</button></form></div></div>', true);
    $('#lo').onclick = logout;
    if (!name) $('#n').focus();
    $('#f').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var n = $('#n').value.trim();
      if (!n) { toast('Vul je naam in.', true); return; }
      if (!$('#c').checked) { toast('Vink het vakje aan om verder te gaan.', true); return; }
      busy($('#f button'), async function () {
        if (n !== me.full_name) await db.update('customers?id=eq.' + encodeURIComponent(me.id), { full_name: n });
        await db.rpc('set_consent', { p_kind: 'privacy', p_granted: true, p_version: CONSENT_VERSION });
        await db.rpc('set_consent', { p_kind: 'terms', p_granted: true, p_version: CONSENT_VERSION });
        await start();
      });
    });
  }

  /* ---------- schermen ---------- */
  var STATUS = { booked: ['Gepland', ''], completed: ['Geweest', 'ok'], cancelled: ['Geannuleerd', 'bad'], no_show: ['Niet gekomen', 'warn'] };
  function pill(s) { var x = STATUS[s] || [s, '']; return '<span class="pill ' + x[1] + '">' + esc(x[0]) + '</span>'; }
  function upcoming() { var now = Date.now(); return S.appts.filter(function (a) { return a.status === 'booked' && new Date(a.ends_at).getTime() > now; }).reverse(); }
  function bookBtn(cls) {
    return S.bs.online_booking_enabled
      ? '<a class="btn ' + (cls || 'btn-fill') + '" href="#/boeken">Afspraak maken</a>'
      : '<a class="btn ' + (cls || 'btn-fill') + '" href="' + WA + '" target="_blank" rel="noopener">Afspraak maken via WhatsApp</a>';
  }
  function apptItem(a, withCancel, withHist) {
    var canCancel = withCancel && S.bs.online_booking_enabled && a.status === 'booked' &&
      new Date(a.starts_at).getTime() - Date.now() > (S.bs.cancel_until_hours || 24) * 3600000;
    return '<div class="item"><div class="time">' + esc(fTime(a.starts_at)) + '<small>' + esc(fDate(a.starts_at)) + '</small></div>' +
      '<div><div class="who">' + esc(a.treatments ? a.treatments.name : 'Behandeling') + '</div><div class="what">' + esc(fDay(a.starts_at)) + ' · ' + euro(a.price_cents) + '</div></div>' +
      '<div>' + pill(a.status) + '</div>' + (withHist ? rebookBtn(a) : '') +
      (canCancel ? '<div class="acts"><button class="btn btn-bad btn-sm" data-cancel="' + esc(a.id) + '">Annuleren</button></div>' : '') + '</div>';
  }

  /* WhatsApp met een bericht dat al is ingevuld */
  function waText(t) { return WA + '?text=' + encodeURIComponent(t); }
  function tName(a) { return a.treatments ? a.treatments.name : 'een behandeling'; }

  /* Agenda-bestand (.ics): werkt met de agenda van iPhone, Android en Outlook. Met herinnering een dag vooraf. */
  function icsHref(a) {
    function z(iso) { return new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); }
    var ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//DLF Aesthetics//Beauty Club//NL', 'BEGIN:VEVENT',
      'UID:' + a.id + '@dlfaesthetics.nl', 'DTSTAMP:' + z(new Date().toISOString()),
      'DTSTART:' + z(a.starts_at), 'DTEND:' + z(a.ends_at),
      'SUMMARY:DLF Aesthetics: ' + tName(a).replace(/[,;\\]/g, ' '),
      'LOCATION:DLF Aesthetics\\, Den Haag', 'DESCRIPTION:Verzetten of vragen? WhatsApp ' + WA,
      'BEGIN:VALARM', 'TRIGGER:-P1D', 'ACTION:DISPLAY', 'DESCRIPTION:Morgen: afspraak bij DLF Aesthetics', 'END:VALARM',
      'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    return 'data:text/calendar;charset=utf-8,' + encodeURIComponent(ics);
  }

  /* Knoppen bij een geplande afspraak */
  function nextActions(a) {
    var when = fDay(a.starts_at) + ' om ' + fTime(a.starts_at);
    return '<div class="actions">' +
      '<a class="btn btn-fill btn-sm" href="' + icsHref(a) + '" download="afspraak-dlf-aesthetics.ics">Zet in agenda</a>' +
      '<a class="btn btn-ghost btn-sm" href="/toestemming/">Intake invullen</a>' +
      '<a class="btn btn-ghost btn-sm" href="' + waText('Hoi! Ik wil graag mijn afspraak voor ' + tName(a) + ' op ' + when + ' verzetten.') + '" target="_blank" rel="noopener">Verzetten</a>' +
      '</div>';
  }

  /* Geen afspraak gepland: laatste behandeling aanbieden om opnieuw te boeken */
  function lastRebook() {
    var last = S.appts.filter(function (a) { return a.status === 'completed' && a.treatments; })[0];
    if (!last || S.bs.online_booking_enabled) return '';
    return '<p class="small muted" style="margin-top:.4rem">Laatst: ' + esc(last.treatments.name) + ' op ' + esc(fDate(last.starts_at)) + '.</p>' +
      '<div class="actions"><a class="btn btn-fill" href="' + waText('Hoi! Ik wil graag opnieuw een afspraak maken voor ' + last.treatments.name + '.') + '" target="_blank" rel="noopener">Opnieuw boeken</a></div>';
  }

  /* Eerdere behandeling opnieuw boeken: één tik, WhatsApp met de behandeling al ingevuld */
  function rebookBtn(a) {
    if (a.status !== 'completed' || !a.treatments) return '';
    return S.bs.online_booking_enabled
      ? '<div class="acts"><a class="btn btn-ghost btn-sm" href="#/boeken">Opnieuw boeken</a></div>'
      : '<div class="acts"><a class="btn btn-ghost btn-sm" href="' + waText('Hoi! Ik wil graag opnieuw een afspraak maken voor ' + a.treatments.name + '.') + '" target="_blank" rel="noopener">Opnieuw boeken</a></div>';
  }

  function viewHome() {
    setTab('home');
    var now = Date.now();
    var avail = S.rewards.filter(function (r) { return r.status === 'available' && new Date(r.expires_at).getTime() > now; });
    var up = upcoming();
    render('<p class="eyebrow">Beauty Club</p><p class="hello">Hoi ' + esc(S.me.full_name.split(' ')[0]) + '</p>' +
      '<div class="stack section" style="margin-top:1.2rem">' +
      '<div class="card next"><h2>Je volgende afspraak</h2>' + (up.length ? '<div class="list">' + apptItem(up[0], false) + '</div>' + nextActions(up[0]) +
        (up.length > 1 ? '<p class="small" style="margin-top:.8rem"><a href="#/afspraken">Alle afspraken (' + up.length + ')</a></p>' : '')
        : '<p class="empty">Je hebt nog geen afspraak gepland.</p>' + lastRebook() + '<div class="actions">' + bookBtn(lastRebook() ? 'btn-ghost' : '') + '</div>') + '</div>' +
      (avail.length ? avail.map(function (r) {
        return '<div class="reward"><p class="eyebrow" style="margin:0">Jouw beloning</p><p class="hello" style="font-size:1.5rem">' + r.discount_percent + '% korting</p>' +
          '<p class="code" aria-label="Kortingscode">' + esc(r.code) + '</p><p class="small muted">Laat deze code zien bij je volgende afspraak. Geldig tot ' + esc(fDate(r.expires_at)) + '.</p>' +
          '<p class="small muted">' + esc(r.terms) + '</p></div>';
      }).join('') : '') +
      spaarkaartCard() +
      installCard() + '</div>', true);
    wireInstall();
  }

  /* Spaarkaart via 7Stamp (Apple Wallet en Google Wallet). De stempels staan daar, niet meer hier.
     Oude stempels uit dit account worden alleen nog getoond, zodat klanten ze kunnen laten overzetten. */
  var SPAARKAART_URL = 'https://my.7stamp.com/2038';
  function spaarkaartCard() {
    var old = S.acct.stamps || 0;
    return '<div class="card"><h2>Spaarkaart: 7 stempels = 20% korting</h2>' +
      '<div class="actions"><a class="btn btn-ghost" href="' + SPAARKAART_URL + '" target="_blank" rel="noopener">Zet in je Wallet</a></div>' +
      (old > 0 ? '<p class="small muted" style="margin-top:.6rem">Je hebt nog ' + old + ' ' + (old === 1 ? 'stempel' : 'stempels') + ' op je oude kaart: we zetten ze over bij je volgende afspraak.</p>' : '') + '</div>';
  }

  /* Eigen Wallet-kaart (Apple/Google) van vóór 7Stamp. Niet meer getoond sinds de spaarkaart
     via 7Stamp loopt; bewaard zodat we terug kunnen. */
  var WALLETS = {
    apple: { label: 'Toevoegen aan Apple Wallet', url: '/api/wallet/download?t=', status: '/api/wallet/status', cls: 'btn-wallet' },
    google: { label: 'Toevoegen aan Google Wallet', url: '/api/gwallet/save?t=', status: '/api/gwallet/status', cls: 'btn-wallet btn-gwallet' }
  };
  function deviceWallet() {
    var ua = navigator.userAgent;
    if (/Android/i.test(ua)) return 'google';
    if (/iPhone|iPad|iPod|Macintosh/.test(ua)) return 'apple';
    return null;
  }
  function walletBlock() {
    var w = deviceWallet();
    return '<div class="wallet" id="walletbox" hidden><p class="small muted">Zet je spaarkaart in je telefoon. Je stempels en beloningen worden daar automatisch bijgewerkt.</p>' +
      (w ? '<button class="btn ' + WALLETS[w].cls + '" id="wallet" type="button" data-w="' + w + '">' + WALLETS[w].label + '</button>'
         : '<p class="small muted">Open deze pagina op je telefoon om de kaart toe te voegen.</p>') + '</div>';
  }
  function wireWallet() {
    var box = $('#walletbox'), b = $('#wallet');
    if (!box) return;
    var w = b ? WALLETS[b.getAttribute('data-w')] : null;
    if (!w) { box.hidden = false; return; }
    // Alleen tonen als die Wallet op de server is ingesteld
    // (eigen status-adres: Netlify geeft een HEAD-verzoek als GET door aan de functie)
    fetch(w.status, { cache: 'no-store' }).then(function (r) { if (r.status === 204) box.hidden = false; }).catch(function () {});
    b.onclick = function () {
      busy(b, async function () {
        var code = await db.rpc('wallet_issue_download');
        if (typeof code !== 'string' || !/^[0-9a-f]{48}$/.test(code)) throw new Error('De kaart kon niet worden gemaakt. Probeer het later opnieuw.');
        window.location.href = w.url + code;
      });
    };
  }

  function viewAppointments() {
    setTab('afspraken');
    var up = upcoming(), upIds = up.map(function (a) { return a.id; });
    var past = S.appts.filter(function (a) { return upIds.indexOf(a.id) < 0; });
    render('<div class="head"><div><p class="eyebrow">Beauty Club</p><h1>Afspraken</h1></div>' + bookBtn('btn-fill btn-sm') + '</div>' +
      '<div class="card"><h2>Gepland</h2>' + (up.length ? '<div class="list">' + up.map(function (a) { return apptItem(a, true) + '<div style="margin:-.2rem 0 .6rem">' + nextActions(a) + '</div>'; }).join('') + '</div>' : '<p class="empty">Geen geplande afspraken.</p>') +
      (up.length && !S.bs.online_booking_enabled ? '<p class="small muted" style="margin-top:.8rem">Annuleren? <a href="' + WA + '" target="_blank" rel="noopener">Stuur een WhatsApp-bericht</a>.</p>' : '') + '</div>' +
      '<div class="card section"><h2>Geschiedenis</h2>' + (past.length ? '<div class="list">' + past.map(function (a) { return apptItem(a, false, true); }).join('') + '</div>' : '<p class="empty">Nog geen eerdere afspraken.</p>') + '</div>' +
      (S.rewards.length ? '<div class="card section"><h2>Kortingscodes</h2><div class="stack">' + S.rewards.map(function (r) {
        var st = r.status === 'available' && new Date(r.expires_at).getTime() <= Date.now() ? 'expired' : r.status;
        var lbl = { available: 'Te gebruiken tot ' + fDate(r.expires_at), redeemed: 'Gebruikt op ' + (r.redeemed_at ? fDate(r.redeemed_at) : ''), expired: 'Verlopen', revoked: 'Ingetrokken' }[st];
        return '<div class="reward' + (st === 'available' ? '' : ' used') + '"><span class="code">' + esc(r.code) + '</span><span class="small muted">' + r.discount_percent + '% · ' + esc(lbl) + '</span></div>';
      }).join('') + '</div></div>' : ''), true);

    $$('[data-cancel]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (!window.confirm('Weet je zeker dat je deze afspraak wilt annuleren?')) return;
        busy(b, async function () { await db.rpc('cancel_appointment', { p_appointment: b.getAttribute('data-cancel') }); toast('Je afspraak is geannuleerd.'); S = await load(); viewAppointments(); });
      });
    });
  }

  /* Online boeken — alleen als de eigenaar dit in het beheer heeft aangezet */
  async function viewBook() {
    setTab('afspraken');
    if (!S.bs.online_booking_enabled) { location.hash = '#/afspraken'; return; }
    render('<p class="loading">Behandelingen laden…</p>', true);
    var tr;
    try { tr = await db.get('treatments?select=id,name,category,price_cents,duration_minutes&active=eq.true&bookable_online=eq.true&order=sort_order,name'); } catch (e) { fail(e); return; }
    var today = todayYmd(), max = addDays(today, S.bs.max_days_ahead || 60);
    render('<p class="eyebrow">Beauty Club</p><h1>Afspraak maken</h1>' +
      (tr.length ? '<form id="f" class="card section" novalidate style="margin-top:1.2rem">' +
        '<div class="field"><label for="t">Behandeling</label><select id="t">' + tr.map(function (t) {
          return '<option value="' + esc(t.id) + '">' + esc(t.name) + ' · ' + euro(t.price_cents) + ' · ' + t.duration_minutes + ' min</option>';
        }).join('') + '</select></div>' +
        '<div class="field"><label for="d">Datum</label><input id="d" type="date" min="' + today + '" max="' + max + '" value="' + today + '"></div>' +
        '<div><p class="lbl" style="margin-bottom:.4rem">Beschikbare tijden</p><div id="sl" class="slots" role="group" aria-label="Beschikbare tijden"></div></div>' +
        '<p class="small muted">Staat de behandeling of tijd die je zoekt er niet bij? <a href="' + WA + '" target="_blank" rel="noopener">Stuur een WhatsApp-bericht</a>.</p>' +
        '<button class="btn btn-fill" type="submit" disabled>Boeken</button></form>'
        : '<div class="card section"><p>Er zijn op dit moment geen behandelingen online te boeken.</p><div class="actions"><a class="btn btn-fill" href="' + WA + '" target="_blank" rel="noopener">Boek via WhatsApp</a></div></div>'), true);
    if (!tr.length) return;
    var chosen = null;
    async function slots() {
      chosen = null; $('#f button[type=submit]').disabled = true;
      var box = $('#sl'); box.innerHTML = '<p class="small muted">Tijden zoeken…</p>';
      var d = $('#d').value;
      if (!d || d < today || d > max) { box.innerHTML = '<p class="small muted">Kies een datum tussen vandaag en ' + esc(fDate(max + 'T12:00:00Z')) + '.</p>'; return; }
      try {
        var r = await db.rpc('available_slots', { p_treatment: $('#t').value, p_day: d });
        box.innerHTML = r.length ? r.map(function (x) { return '<button type="button" aria-pressed="false" data-s="' + esc(x.slot_start) + '">' + esc(fTime(x.slot_start)) + '</button>'; }).join('')
          : '<p class="small muted">Geen vrije tijden op deze dag. Probeer een andere datum.</p>';
        $$('[data-s]', box).forEach(function (b) {
          b.addEventListener('click', function () {
            $$('[data-s]', box).forEach(function (o) { o.setAttribute('aria-pressed', 'false'); });
            b.setAttribute('aria-pressed', 'true'); chosen = b.getAttribute('data-s'); $('#f button[type=submit]').disabled = false;
          });
        });
      } catch (e) { box.innerHTML = ''; fail(e); }
    }
    $('#t').addEventListener('change', slots); $('#d').addEventListener('change', slots); slots();
    $('#f').addEventListener('submit', function (ev) {
      ev.preventDefault();
      if (!chosen) return;
      var name = $('#t').selectedOptions[0].textContent.split(' · ')[0];
      if (!window.confirm('Boek ' + name + ' op ' + fDay(chosen) + ' om ' + fTime(chosen) + '?')) return;
      busy($('#f button[type=submit]'), async function () {
        await db.rpc('book_appointment', { p_treatment: $('#t').value, p_starts_at: chosen });
        S = await load(); toast('Je afspraak is geboekt!'); location.hash = '#/afspraken';
      });
    });
  }

  function viewProfile() {
    setTab('profiel');
    var me = S.me;
    render('<p class="eyebrow">Beauty Club</p><h1>Profiel</h1>' +
      '<form id="fp" class="card section" novalidate style="margin-top:1.2rem"><h2>Je gegevens</h2>' +
      '<div class="field"><label for="n">Naam</label><input id="n" type="text" maxlength="120" autocomplete="name" value="' + esc(me.full_name) + '"></div>' +
      '<div class="field"><label for="t">Telefoonnummer (optioneel)</label><input id="t" type="tel" autocomplete="tel" value="' + esc(me.phone || '') + '" placeholder="06 12345678"></div>' +
      '<div class="field"><label for="e">E-mailadres</label><input id="e" type="email" value="' + esc(me.email || '') + '" disabled></div>' +
      '<p class="small muted">Wil je je e-mailadres wijzigen? Stuur ons een WhatsApp-bericht.</p>' +
      '<button class="btn btn-fill btn-sm" type="submit">Opslaan</button></form>' +
      '<div class="card section"><h2>Herinneringen</h2>' +
      '<label class="check"><input id="rem" type="checkbox"' + (me.email_reminders !== false ? ' checked' : '') + '> <span>Stuur mij een e-mail de dag vóór mijn afspraak, en als het tijd is voor onderhoud of een touch-up.</span></label></div>' +
      '<form id="fw" class="card section" novalidate><h2>Wachtwoord (niet nodig)</h2><p class="small muted">Je logt in met een code per e-mail. Wil je toch een wachtwoord gebruiken? Stel het hier in.</p>' +
      '<div class="field"><label for="w">Nieuw wachtwoord (minimaal 8 tekens)</label><input id="w" type="password" autocomplete="new-password" minlength="8"></div>' +
      '<button class="btn btn-ghost btn-sm" type="submit">Wachtwoord opslaan</button></form>' +
      '<div class="card section"><h2>Privacy</h2><p class="small muted">Je gegevens worden opgeslagen in de EU. Lees de <a href="/privacy" target="_blank" rel="noopener">privacyverklaring</a>.</p>' +
      '<div class="actions"><button class="btn btn-ghost btn-sm" id="dl">Mijn gegevens downloaden</button><button class="btn btn-ghost btn-sm" id="lo">Uitloggen</button></div></div>' +
      '<div class="card section danger"><h2>Account verwijderen</h2><p class="small muted">Je account en openstaande kortingscodes worden verwijderd en geplande afspraken geannuleerd. Afgeronde afspraken blijven zonder naam bewaard voor de administratie. Dit kan niet ongedaan worden gemaakt.</p>' +
      '<form id="fd" novalidate style="margin-top:.8rem"><div class="field"><label for="dv">Typ VERWIJDER om te bevestigen</label><input id="dv" type="text" autocomplete="off"></div>' +
      '<button class="btn btn-bad btn-sm" type="submit">Account definitief verwijderen</button></form></div>', true);

    $('#fp').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var n = $('#n').value.trim(), t = $('#t').value.trim();
      if (!n) { toast('Vul je naam in.', true); return; }
      if (t && !/^\+?[0-9 ()-]{8,20}$/.test(t)) { toast('Dit telefoonnummer klopt niet.', true); return; }
      busy($('#fp button'), async function () {
        var r = await db.update('customers?id=eq.' + encodeURIComponent(me.id), { full_name: n, phone: t || null });
        if (r && r[0]) S.me = Object.assign(S.me, r[0]);
        toast('Je gegevens zijn opgeslagen.');
      });
    });
    $('#fw').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var w = $('#w').value;
      if (w.length < 8) { toast('Kies een wachtwoord van minimaal 8 tekens.', true); return; }
      busy($('#fw button'), async function () { await db.setPassword(w); $('#w').value = ''; toast('Je wachtwoord is gewijzigd.'); });
    });
    $('#rem').addEventListener('change', function () {
      var box = $('#rem'), on = box.checked;
      busy(box, async function () {
        try {
          await db.update('customers?id=eq.' + encodeURIComponent(me.id), { email_reminders: on });
          S.me.email_reminders = on; toast(on ? 'Herinneringen staan aan.' : 'Herinneringen staan uit.');
        } catch (e) { box.checked = !on; throw e; }
      });
    });
    $('#lo').onclick = logout;
    $('#dl').addEventListener('click', function () {
      var data = { geexporteerd_op: new Date().toISOString(), profiel: S.me, toestemmingen: S.consent, oude_spaarkaart: S.acct,
                   stempelhistorie: S.tx, kortingscodes: S.rewards, afspraken: S.appts };
      var url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      var a = document.createElement('a'); a.href = url; a.download = 'dlf-aesthetics-mijn-gegevens.json';
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    });
    $('#fd').addEventListener('submit', function (ev) {
      ev.preventDefault();
      if ($('#dv').value.trim() !== 'VERWIJDER') { toast('Typ VERWIJDER om te bevestigen.', true); return; }
      busy($('#fd button'), async function () {
        await db.rpc('delete_my_account');
        db._save(null); S = null;
        viewAuth('in', 'Je account is verwijderd. Bedankt dat je lid was van de Beauty Club.');
      });
    });
  }

  /* ---------- app installeren (PWA) ---------- */
  var deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferredPrompt = e; var b = document.getElementById('inst'); if (b) b.hidden = false; });
  function standalone() { return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true; }
  function installCard() {
    if (standalone()) return '';
    var ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    return '<div class="card install"><div><h3>Zet de Beauty Club op je telefoon</h3><p class="small muted">' +
      (ios ? 'Tik in Safari op het deel-icoon en kies “Zet op beginscherm”.' : 'Dan heb je je afspraken altijd bij de hand.') + '</p></div>' +
      (ios ? '' : '<button class="btn btn-ghost btn-sm" id="inst"' + (deferredPrompt ? '' : ' hidden') + '>Installeren</button>') + '</div>';
  }
  function wireInstall() {
    var b = document.getElementById('inst');
    if (b) b.addEventListener('click', async function () {
      if (!deferredPrompt) return;
      deferredPrompt.prompt(); await deferredPrompt.userChoice.catch(function () {}); deferredPrompt = null; b.hidden = true;
    });
  }
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('/account/sw.js', { scope: '/account/' }).catch(function () {}); });
  }

  /* ---------- routering ---------- */
  function route() {
    if (!S || !S.me) return;
    var h = (location.hash || '#/').replace(/^#/, '');
    try {
      if (h === '/afspraken') viewAppointments();
      else if (h === '/boeken') viewBook();
      else if (h === '/profiel') viewProfile();
      else viewHome();
    } catch (e) { fail(e); }
  }
  window.addEventListener('hashchange', function () { if (S && S.me && db.session) route(); });

  (async function boot() {
    var type = null;
    try { type = await db.fromRedirect(); }
    catch (e) { viewAuth('in', e.message); return; }
    if (type === 'recovery') { viewNewPassword(); return; }
    if (!db.session) { viewAuth('in'); return; }
    if (type === 'signup') toast('Je e-mailadres is bevestigd. Welkom bij de Beauty Club!');
    await start();
  })();
})();
