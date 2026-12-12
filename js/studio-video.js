(function () {
  'use strict';
  var v = document.getElementById('studioV'); if (!v) return;
  var play = document.getElementById('studioPlay');
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches, unlocked = false, tries = {};
  // Eerst direct mét geluid proberen (lukt als de browser het toestaat: eerder bezoek, site-instelling "Geluid: toestaan"); anders stil starten en bij de eerste aanraking geluid aan.
  function start() {
    v.muted = false; v.volume = .85;
    var p = v.play();
    if (p && p.then) p.then(function () { if (!v.muted) { unlocked = true; off(); } }).catch(function () {
      v.muted = true; var q = v.play(); if (q && q.catch) q.catch(function () { if (play) play.hidden = false; });
    });
  }
  function unmute() {
    if (unlocked) return;
    v.muted = false; v.volume = .85;
    var p = v.play();
    var back = function () { v.muted = true; v.play().catch(function () {}); };
    if (p && p.catch) p.catch(back);
    setTimeout(function () { if (v.paused && !v.muted) back(); else if (!v.muted) { unlocked = true; off(); } }, 250);
  }
  var EV = ['pointerdown', 'touchstart', 'touchend', 'click', 'keydown', 'wheel', 'scroll', 'mousemove'];
  function onEvt(e) { if (e.type in tries && tries[e.type] > 2) return; tries[e.type] = (tries[e.type] || 0) + 1; unmute(); }
  function off() { EV.forEach(function (t) { window.removeEventListener(t, onEvt, true); }); }
  if (play) play.addEventListener('click', function () { play.hidden = true; v.muted = false; v.play().catch(function () { v.muted = true; v.play(); }); });
  if (reduce) { v.pause(); if (play) play.hidden = false; return; }
  // Start de video pas ná het laden van de pagina, zodat de poster eerst schildert (snelle LCP)
  // en de ~1,4 MB videodata niet met de kritieke render concurreert.
  function boot() {
    start();
    EV.forEach(function (t) { window.addEventListener(t, onEvt, { capture: true, passive: true }); });
    document.addEventListener('visibilitychange', function () { if (document.hidden) v.pause(); else start(); });
  }
  function defer() { if ('requestIdleCallback' in window) requestIdleCallback(boot, { timeout: 1500 }); else setTimeout(boot, 300); }
  if (document.readyState === 'complete') defer(); else window.addEventListener('load', defer, { once: true });
})();
