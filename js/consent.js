/* Cookiemelding + Google Analytics voor DLF Aesthetics.
   Opt-in volgens de AVG: Analytics start pas nadat de bezoeker op Accepteren klikt.
   De keuze wordt onthouden; via 'Cookievoorkeuren' in de voettekst kun je hem wijzigen. */
(function () {
  var GA_ID = 'G-58G96S24K3';
  var KEY = 'lb-consent';

  function getChoice() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function setChoice(v) { try { localStorage.setItem(KEY, v); } catch (e) {} }

  function loadGA() {
    if (window.__lbGA) return;
    window.__lbGA = true;
    var s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID;
    document.head.appendChild(s);
    window.dataLayer = window.dataLayer || [];
    function gtag() { dataLayer.push(arguments); }
    window.gtag = gtag;
    gtag('js', new Date());
    gtag('config', GA_ID, { anonymize_ip: true });
  }

  function addStyle() {
    if (document.getElementById('lb-cc-style')) return;
    var st = document.createElement('style');
    st.id = 'lb-cc-style';
    st.textContent =
      '.lb-cc{position:fixed;z-index:9999;left:18px;bottom:18px;width:300px;max-width:calc(100vw - 36px);background:var(--surface,#f4ece6);color:var(--ink,#46301b);border:1px solid rgba(122,84,54,.22);border-radius:16px;box-shadow:0 14px 40px -22px rgba(70,48,27,.45);padding:.9rem 1rem .95rem;font-family:var(--sans,"Inter",system-ui,-apple-system,"Segoe UI",sans-serif);font-size:.8rem;line-height:1.5}' +
      '.lb-cc p{margin:0 0 .75rem;color:var(--muted,#6a5240);font-weight:300}' +
      '.lb-cc a{color:var(--accent,#7a5436);text-decoration:underline;text-underline-offset:2px}' +
      '.lb-cc-btns{display:flex;gap:.5rem}' +
      '.lb-cc button{flex:1;cursor:pointer;border-radius:999px;padding:.5rem .75rem;font-size:.7rem;letter-spacing:.09em;text-transform:uppercase;font-weight:500;font-family:inherit;border:1px solid transparent;transition:background .2s,border-color .2s,color .2s}' +
      '.lb-cc-yes{background:var(--ink,#46301b);color:#f4ece6}' +
      '.lb-cc-yes:hover{background:var(--accent,#7a5436)}' +
      '.lb-cc-no{background:transparent;border-color:rgba(122,84,54,.3);color:var(--ink,#46301b)}' +
      '.lb-cc-no:hover{border-color:var(--ink,#46301b)}' +
      '.lb-cc button:focus-visible{outline:2px solid var(--accent,#7a5436);outline-offset:2px}' +
      '@media (max-width:560px){.lb-cc{left:10px;right:10px;bottom:calc(84px + env(safe-area-inset-bottom));width:auto}}' +
      '@media (prefers-reduced-motion:no-preference){.lb-cc{animation:lbccin .3s ease both}}' +
      '@keyframes lbccin{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}';
    document.head.appendChild(st);
  }

  function showBanner() {
    if (document.querySelector('.lb-cc')) return;
    addStyle();
    var w = document.createElement('div');
    w.className = 'lb-cc';
    w.setAttribute('role', 'dialog');
    w.setAttribute('aria-label', 'Cookiemelding');
    w.innerHTML =
      '<p>We gebruiken anonieme cookies om de site te verbeteren. <a href="/privacy">Meer info</a>.</p>' +
      '<div class="lb-cc-btns">' +
      '<button type="button" class="lb-cc-yes">Accepteren</button>' +
      '<button type="button" class="lb-cc-no">Weigeren</button>' +
      '</div>';
    document.body.appendChild(w);
    w.querySelector('.lb-cc-yes').addEventListener('click', function () { setChoice('granted'); w.remove(); loadGA(); });
    w.querySelector('.lb-cc-no').addEventListener('click', function () { setChoice('denied'); w.remove(); });
  }

  /* Heropenen via 'Cookievoorkeuren' in de voettekst. */
  window.lbCookies = function () { showBanner(); };

  function init() {
    var c = getChoice();
    if (c === 'granted') loadGA();
    else if (c !== 'denied') showBanner();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
