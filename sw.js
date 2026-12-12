/* Mini Golf service worker: the game keeps working offline for solo play.
   Code and pages: network first, so a new upload shows up straight away.
   Sound, fonts and icons: cache first, they never change name. */
const CACHE = 'mg2-v1';
self.addEventListener('install', e => { self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  const longLived = /\/(audio|fonts|icons)\//.test(url.pathname);
  if (longLived) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok) { const c = res.clone(); caches.open(CACHE).then(cache => cache.put(req, c)); }
      return res;
    })));
    return;
  }
  e.respondWith(fetch(req).then(res => {
    if (res.ok) { const c = res.clone(); caches.open(CACHE).then(cache => cache.put(req, c)); }
    return res;
  }).catch(() => caches.match(req).then(hit => hit || caches.match('./'))));
});
