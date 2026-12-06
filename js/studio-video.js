(function () {
  'use strict';
  var v = document.getElementById('studioV'); if (!v) return;
  var btn = document.getElementById('studioSnd'), txt = document.getElementById('studioSndT'), hint = document.getElementById('studioHint'), play = document.getElementById('studioPlay');
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches, visible = false, userMuted = false, armed = false;
  try { userMuted = sessionStorage.getItem('lb_snd') === 'off'; } catch (e) {}
  function ui() { var on = !v.muted; btn.setAttribute('aria-pressed', on ? 'true' : 'false'); txt.textContent = on ? 'Geluid uit' : 'Geluid aan'; hint.hidden = on; }
  function start() { var p = v.play(); if (p && p.catch) p.catch(function () { play.hidden = false; }); }
  function tryUnmute() {
    if (userMuted || !visible) return;
    v.muted = false; v.volume = .8;
    var p = v.play();
    if (p && p.catch) p.catch(function () { v.muted = true; v.play().catch(function () {}); arm(); ui(); });
    ui();
  }
  function onGesture(e) {
    if (e.target && e.target.closest && e.target.closest('#studioSnd')) return;
    disarm(); if (visible) tryUnmute(); else armed = false;
  }
  function arm() { if (armed) return; armed = true; ['pointerdown', 'keydown', 'touchend'].forEach(function (t) { document.addEventListener(t, onGesture, { once: true, passive: true }); }); }
  function disarm() { armed = false; ['pointerdown', 'keydown', 'touchend'].forEach(function (t) { document.removeEventListener(t, onGesture); }); }
  btn.addEventListener('click', function () {
    if (v.muted) { userMuted = false; try { sessionStorage.removeItem('lb_snd'); } catch (e) {} v.muted = false; v.volume = .8; v.play().catch(function () {}); }
    else { v.muted = true; userMuted = true; try { sessionStorage.setItem('lb_snd', 'off'); } catch (e) {} }
    ui();
  });
  play.addEventListener('click', function () { play.hidden = true; v.play().catch(function () {}); });
  if (reduce) { v.pause(); v.removeAttribute('autoplay'); play.hidden = false; ui(); return; }
  var io = new IntersectionObserver(function (en) {
    en.forEach(function (x) {
      visible = x.isIntersecting;
      if (visible) { start(); if (!userMuted && v.muted) { arm(); tryUnmute(); } } else v.pause();
    });
  }, { threshold: .45 });
  io.observe(v); ui();
})();
