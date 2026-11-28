// עבודה ללא רשת: שומר את קבצי האפליקציה במטמון.
// קודם מנסים להביא מהרשת (כדי שעדכונים יגיעו מיד), ורק כשאין קליטה משתמשים בעותק השמור.
const CACHE = 'mavdak-v5';
const FILES = ['./', './index.html', './app.js', './report.js', './fire.js',
  './data/presets.js', './data/clauses.json', './data/approvals.json', './data/consultant.json',
  './forms/form1-p1.jpg', './forms/form1-p2.jpg', './forms/form2-p1.jpg', './forms/form2-p2.jpg',
  './vendor/docx.iife.js', './manifest.json',
  './icon.svg', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(FILES.map(u => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const sameOrigin = new URL(req.url).origin === location.origin;
  if (!sameOrigin) {
    // גופנים וכדומה: מהמטמון אם יש, אחרת מהרשת
    e.respondWith(caches.match(req).then(r => r || fetch(req).then(res => {
      if (res.ok) { const cp = res.clone(); caches.open(CACHE).then(c => c.put(req, cp)); }
      return res;
    })));
    return;
  }
  e.respondWith(fetch(req, { cache: 'no-cache' }).then(res => {
    if (res.ok) { const cp = res.clone(); caches.open(CACHE).then(c => c.put(req, cp)); }
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('./index.html'))));
});
