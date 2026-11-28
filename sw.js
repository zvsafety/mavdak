// עבודה ללא רשת: שומר את קבצי האפליקציה במטמון.
const CACHE = 'mavdak-v4';
const FILES = ['./', './index.html', './app.js', './report.js', './data/presets.js', './data/clauses.json', './data/approvals.json', './data/consultant.json', './fire.js', './forms/form1-p1.jpg', './forms/form1-p2.jpg', './forms/form2-p1.jpg', './forms/form2-p2.jpg', './vendor/docx.iife.js', './manifest.json', './icon.svg', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(res => { if (res.ok && new URL(e.request.url).origin === location.origin) { const cp = res.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); } return res; }).catch(() => r)));
});
