(function () {
  'use strict';
  var v = document.getElementById('studioV'); if (!v) return;
  var play = document.getElementById('studioPlay');   // grote play-knop in het midden
  var snd  = document.getElementById('studioSnd');    // geluid aan/uit
  var tog  = document.getElementById('studioToggle'); // pauze/afspelen
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var userPaused = false;
  v.muted = true; // altijd gedempt starten: geen onverwacht geluid (WCAG 1.4.2)

  function playV() { var p = v.play(); if (p && p.catch) p.catch(function () { if (play) play.hidden = false; }); }
  function setUI(paused) {
    if (tog) { tog.setAttribute('aria-label', paused ? 'Video afspelen' : 'Video pauzeren'); tog.textContent = paused ? 'Afspelen' : 'Pauze'; }
    if (play) play.hidden = !paused;
  }

  if (play) play.addEventListener('click', function () { userPaused = false; playV(); setUI(false); });
  if (tog) tog.addEventListener('click', function () {
    if (v.paused) { userPaused = false; playV(); setUI(false); }
    else { userPaused = true; v.pause(); setUI(true); }
  });
  if (snd) snd.addEventListener('click', function () {
    v.muted = !v.muted;
    snd.setAttribute('aria-pressed', String(!v.muted));
    snd.setAttribute('aria-label', v.muted ? 'Geluid aanzetten' : 'Geluid uitzetten');
    snd.textContent = v.muted ? 'Geluid' : 'Geluid uit';
    if (!v.muted && v.paused) { userPaused = false; playV(); setUI(false); }
  });

  // Respecteer reduced-motion: niet automatisch afspelen, toon de play-knop.
  if (reduce) { v.pause(); setUI(true); return; }

  // Start de video pas ná het laden van de pagina (snelle LCP; video laadt niet mee met de kritieke render).
  function boot() {
    playV(); setUI(false);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) v.pause();
      else if (!userPaused) playV();
    });
  }
  function defer() { if ('requestIdleCallback' in window) requestIdleCallback(boot, { timeout: 1500 }); else setTimeout(boot, 300); }
  if (document.readyState === 'complete') defer(); else window.addEventListener('load', defer, { once: true });
})();
