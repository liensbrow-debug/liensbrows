(function () {
  'use strict';
  var v = document.getElementById('studioV'); if (!v) return;
  var play = document.getElementById('studioPlay'); // alleen voor reduced-motion
  var snd = document.getElementById('studioSnd');    // rond geluid-icoon onder het menu
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var ICON_ON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>';
  var ICON_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>';

  var GEST = ['pointerdown', 'touchstart', 'click', 'keydown', 'scroll', 'wheel', 'mousemove'];
  var armed = false;

  function setUI() {
    if (!snd) return;
    snd.innerHTML = v.muted ? ICON_OFF : ICON_ON;
    snd.setAttribute('aria-pressed', String(!v.muted));
    snd.setAttribute('aria-label', v.muted ? 'Geluid aanzetten' : 'Geluid uitzetten');
  }
  function disarm() {
    if (!armed) return; armed = false;
    GEST.forEach(function (t) { window.removeEventListener(t, onGesture, true); });
  }
  function arm() {
    if (armed) return; armed = true;
    GEST.forEach(function (t) { window.addEventListener(t, onGesture, { capture: true, passive: true }); });
  }
  function playMuted() {
    v.muted = true;
    var p = v.play();
    if (p && p.catch) p.catch(function () { if (play) play.hidden = false; });
    setUI();
  }
  function playWithSound() {
    v.muted = false; v.volume = 0.85;
    var p = v.play();
    if (p && p.then) p.then(function () { disarm(); setUI(); }).catch(playMuted);
    else { setUI(); }
  }
  // Geluid aanzetten bij de eerste interactie van de bezoeker (negeer de geluid-knop zelf).
  function onGesture(e) {
    if (e && e.target && e.target.closest && e.target.closest('#studioSnd')) return;
    if (v.muted) playWithSound(); else disarm();
  }

  if (snd) snd.addEventListener('click', function () {
    if (v.muted) { playWithSound(); } else { v.muted = true; disarm(); setUI(); }
  });
  if (play) play.addEventListener('click', function () { play.hidden = true; playWithSound(); });

  if (reduce) { v.pause(); if (play) play.hidden = false; setUI(); return; }

  // Bij binnenkomst: meteen afspelen, mét geluid waar de browser dat toestaat;
  // anders gedempt starten en het geluid aanzetten zodra de bezoeker iets doet.
  function boot() {
    v.muted = false; v.volume = 0.85;
    var p = v.play();
    if (p && p.then) p.then(setUI).catch(function () { playMuted(); arm(); });
    else { setUI(); arm(); }
  }
  function defer() { if ('requestIdleCallback' in window) requestIdleCallback(boot, { timeout: 1200 }); else setTimeout(boot, 200); }
  if (document.readyState === 'complete') defer(); else window.addEventListener('load', defer, { once: true });

  // Stoppen zodra de bezoeker de site verlaat of naar een ander tabblad gaat;
  // weer verdergaan (in dezelfde geluid-stand) als men terugkomt.
  function pauseForLeave() { if (!v.paused) v.pause(); }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) pauseForLeave(); else if (!reduce) v.play().catch(function () {});
  });
  // Echt verlaten / navigeren / terug-knop (incl. bfcache): hard pauzeren.
  window.addEventListener('pagehide', pauseForLeave);
})();
