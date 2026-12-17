/* Resultaten: voor/na-schuifbalk en filter per categorie. */
(function () {
  'use strict';
  Array.prototype.forEach.call(document.querySelectorAll('.ba'), function (box) {
    var r = box.querySelector('.ba-range');
    if (!r) return;
    function set() { box.style.setProperty('--pos', r.value + '%'); }
    r.addEventListener('input', set);
    set();
  });
  var btns = document.querySelectorAll('.ba-filter button');
  var items = document.querySelectorAll('.ba-card, .ba-empty');
  function show(f) {
    Array.prototype.forEach.call(btns, function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-f') === f ? 'true' : 'false'); });
    Array.prototype.forEach.call(items, function (el) {
      var cats = (el.getAttribute('data-cat') || '').split(' ');
      var empty = el.classList.contains('ba-empty');
      el.hidden = f === 'alle' ? empty : cats.indexOf(f) < 0;
    });
  }
  Array.prototype.forEach.call(btns, function (b) { b.addEventListener('click', function () { show(b.getAttribute('data-f')); }); });
  show('alle');
})();
