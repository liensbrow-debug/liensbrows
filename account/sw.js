/* Beauty Club service worker: maakt de app installeerbaar en laat de schil
   (pagina, stijl, scripts, lettertypen) offline openen. Klantgegevens en
   Supabase-verzoeken worden NOOIT gecachet. */
var CACHE = 'beauty-club-v4';
var SHELL = ['/account/', '/account/account.css?v=2', '/account/account.js?v=6', '/js/supa.js?v=3',
             '/beheer/beheer.css?v=2', '/css/fonts.css', '/images/logo-mark-brown.png?v=6',
             '/fonts/fraunces-opsz-normal.woff2', '/fonts/inter-wght-normal.woff2'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;     // o.a. Supabase: altijd live
  if (req.mode === 'navigate') {                                              // pagina: eerst netwerk, offline de schil
    e.respondWith(fetch(req).catch(function () { return caches.match('/account/'); }));
    return;
  }
  if (SHELL.indexOf(url.pathname + url.search) >= 0) {                        // vaste bestanden: cache, daarna netwerk
    e.respondWith(caches.match(req).then(function (r) { return r || fetch(req); }));
  }
});
