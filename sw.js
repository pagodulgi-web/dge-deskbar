// 인터넷이 되면 항상 새 파일을 받고, 안 되면 마지막으로 받은 파일을 보여 준다.
const CACHE = 'deskbar-15';
const FILES = ['./', 'style.css', 'icons.js', 'common.js', 'app.js', 'board.html', 'board.js', 'server.js', 'download.html', 'download.js', 'board-config.js', 'manifest.webmanifest', 'data/식단표.csv', 'data/식당.csv',
  'font/R.woff2', 'font/B.woff2', 'img/ill_duty.png', 'img/ill_meal.png', 'img/ill_phone.png', 'img/ill_work.png',
  'img/day_good.png', 'img/day_out.png', 'img/day_like.png', 'img/day_bad.png', 'img/icon-192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('deskbar-') && x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request.url, { cache: 'no-cache' }).then(r => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request.url, copy))); }
    return r;
  }).catch(() => caches.match(e.request.url, { ignoreSearch: true }).then(r => r || Response.error())));
});
