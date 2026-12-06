(function () {
  'use strict';
  var dlg = document.getElementById('lb'); if (!dlg || !dlg.showModal) return;
  var im = document.getElementById('lbI'), items = [], idx = 0;
  function collect() {
    var seen = {}; items = [];
    document.querySelectorAll('.res-i img, .t-photo img').forEach(function (i) {
      var k = i.getAttribute('data-full') || i.src; if (seen[k]) return; seen[k] = 1;
      items.push({ src: i.getAttribute('data-full') || i.getAttribute('src').replace(/\.jpg$/, '.webp'), alt: i.alt, k: i.getAttribute('data-full') || i.getAttribute('src') });
    });
  }
  function show(i) { idx = (i + items.length) % items.length; im.src = items[idx].src; im.alt = items[idx].alt; }
  document.addEventListener('click', function (e) {
    var t = e.target.closest('.res-i img, .t-photo img'); if (!t) { var b = e.target.closest('.res-b'); t = b && b.querySelector('img'); } if (!t) return;
    e.preventDefault(); collect(); var s = t.getAttribute('data-full') || t.getAttribute('src'), n = 0;
    items.forEach(function (it, j) { if (it.k === s) n = j; });
    show(n); dlg.showModal();
  });
  document.getElementById('lbX').addEventListener('click', function () { dlg.close(); });
  document.getElementById('lbP').addEventListener('click', function () { show(idx - 1); });
  document.getElementById('lbN').addEventListener('click', function () { show(idx + 1); });
  dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('keydown', function (e) { if (e.key === 'ArrowLeft') show(idx - 1); if (e.key === 'ArrowRight') show(idx + 1); });
})();
