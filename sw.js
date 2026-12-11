/* Service worker: game bisa dibuka offline. File game selalu diambil terbaru saat online (tanpa perlu menaikkan VERSION); cache hanya dipakai saat offline. */
const VERSION = 'nt-v3';
const SHELL = [
  './', './index.html', './css/style.css', './manifest.json', './assets/icon.png', './assets/icon-192.png', './assets/icon-512.png',
    "./js/00-penyimpanan.js",   "./js/01-peta-maplibre.js",   "./js/02-game-inti.js",   "./js/03-intro-maskot.js",   "./js/04-label-stasiun.js",   "./js/05-pengaturan-garis.js",   "./js/06-tutorial-achievement.js",   "./js/07-pilih-jenis-trayek.js",   "./js/08-jaringan-inbox.js",   "./js/10-performa-offline.js",  "./js/11-diagram-rute.js", 
  'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js', 'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css'
];
const LIMITS = { tiles: 4000, img: 300, lib: 60 };

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION + '-shell').then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => !k.startsWith(VERSION)).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
async function trim(name, max) {
  const c = await caches.open(name); const keys = await c.keys();
  for (let i = 0; i < keys.length - max; i++) await c.delete(keys[i]);
}
async function cacheFirst(req, name, max) {
  const c = await caches.open(name);
  const hit = await c.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res && (res.ok || res.type === 'opaque')) { c.put(req, res.clone()); trim(name, max); }
  return res;
}
async function staleWhileRevalidate(req, name, max) {
  const c = await caches.open(name);
  const hit = await c.match(req);
  const net = fetch(req).then(res => { if (res && (res.ok || res.type === 'opaque')) { c.put(req, res.clone()); trim(name, max); } return res; }).catch(() => hit);
  return hit || net;
}
async function networkFirst(req) {
  // Online & sinyal bagus: ambil terbaru. Sinyal lemah (>4 detik) atau offline: pakai cache supaya game tetap cepat terbuka.
  const c = await caches.open(VERSION + '-shell');
  const net = fetch(req, { cache: 'no-cache' }).then(res => { if (res && res.ok) c.put(req, res.clone()); return res; });
  net.catch(() => {});
  const hit = await c.match(req);
  try {
    if (!hit) return await net; // belum pernah disimpan: tunggu jaringan
    return await Promise.race([net, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 4000))]);
  } catch (e) { return hit || (await c.match('./index.html')) || Response.error(); }
}
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return; // Overpass/OSRM POST tetap online
  const u = new URL(req.url);
  if (u.origin === location.origin) return e.respondWith(networkFirst(req)); // file game: terbaru saat online, cache saat offline
  if (/openfreemap\.org|tile\.openstreetmap\.org/.test(u.host)) return e.respondWith(staleWhileRevalidate(req, VERSION + '-tiles', LIMITS.tiles));
  if (/upload\.wikimedia\.org/.test(u.host)) return e.respondWith(cacheFirst(req, VERSION + '-img', LIMITS.img));
  if (/unpkg\.com|fonts\.(googleapis|gstatic)\.com/.test(u.host)) return e.respondWith(cacheFirst(req, VERSION + '-lib', LIMITS.lib));
});
