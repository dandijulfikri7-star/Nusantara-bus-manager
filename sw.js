/* Service worker: game & peta bisa dipakai saat sinyal lemah / tanpa internet.
   - File game: saat online ambil terbaru, tetapi sinyal lemah (>1,8 dtk) langsung pakai salinan tersimpan.
   - Potongan peta, font peta, ikon: cache-first (alamatnya berversi, tidak berubah) -> tidak menunggu jaringan.
   - Cache peta TIDAK ikut terhapus saat versi game naik (unduhan peta pengguna aman). */
const VERSION = 'nt-v109';
const SHELL_CACHE = VERSION + '-shell';
const TILE_CACHE = 'nt-tiles', IMG_CACHE = 'nt-img', LIB_CACHE = 'nt-lib', STYLE_CACHE = 'nt-style';
const SHELL = [
  './', './index.html', './css/style.css', './manifest.json', './assets/icon.png', './assets/icon-192.png', './assets/icon-512.png',
  './js/00-sinyal-lemah.js', './js/00-penyimpanan.js', './js/01-peta-maplibre.js', './js/02-game-inti.js', './js/03-intro-maskot.js',
  './js/04-label-stasiun.js', './js/05-pengaturan-garis.js', './js/06-tutorial-achievement.js', './js/07-pilih-jenis-trayek.js',
  './js/08-jaringan-inbox.js', './js/10-performa-offline.js', './js/11-diagram-rute.js', './js/12-jangkauan-halte.js', './js/13-tarif-integrasi.js', './js/14-rel-perbaikan.js', './js/15-hangar-perawatan.js', './js/16-rel-tanjakan.js', './js/17-pilihan-peta.js', './js/18-peta-file.js', './js/19-edit-lini-semua-moda.js', './js/20-editor-semua-moda.js', './js/21-gedung-stasiun.js', './js/22-upgrade-rel.js', './js/23-mode-kentang.js', './js/24-headway-kereta.js', './js/25-peron-otomatis.js', './js/26-pp-titik-putar.js', './js/27-jadwal-slot.js', './js/28-armada-cadangan.js', './js/29-kereta-cadangan.js', './js/30-jadwal-udara-laut.js', './js/31-panel-jadwal.js', './js/32-performa-lanjutan.js', './js/33-kartu-event.js', './js/34-papan-jadwal.js', './js/35-info-performa.js',
    './js/36-dock-ui.js',
    './js/37-rel-tab-halte.js',
    './js/38-peta-skema.js',
    './js/39-transit-info.js',
    './js/40-jadwal-tetap.js',
    './js/41-penerbangan-internasional.js',
    './js/42-konversi-lini.js',
    './js/43-jalan-baru.js',
    './js/44-jalan-offline.js',
    './js/45-armada-kelompok.js',
    './js/46-intro.js', './js/47-mode-gambar.js', './js/48-garasi.js', './js/49-laporan-untung.js', './js/50-intl-jadwal.js', './js/51-asal-tujuan.js', './js/52-poros.js', './js/53-pangkalan.js', './js/54-menu-poros.js', './js/55-rapikan-armada.js', './js/56-armada-per-waktu.js', './js/57-poros-tampil.js', './js/58-ab-otomatis.js', './css/rapi.css', './assets/intro/logo.png',
  './js/maplibre-gl.js', './css/maplibre-gl.css'
];
const LIBS = ['https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js', 'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css'];
const LIMITS = { tiles: 40000, img: 300, lib: 60, style: 400 };
const NET_TIMEOUT = 9000;          // batas tunggu jaringan untuk potongan peta / lib
const SHELL_WAIT = 1800;           // batas tunggu file game sebelum pakai salinan tersimpan

self.addEventListener('install', e => {
  e.waitUntil(Promise.all([
    caches.open(SHELL_CACHE).then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => {})))),
    caches.open(LIB_CACHE).then(c => Promise.all(LIBS.map(u => c.match(u).then(h => h || c.add(u)).catch(() => {}))))
  ]).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    // pindahkan tile hasil unduhan versi lama (nt-v3-tiles dst.) ke cache tetap, lalu hapus yang lama
    for (const k of keys) {
      if (/^nt-(v|apk-)\d+-tiles$/.test(k)) {
        try {
          const from = await caches.open(k), to = await caches.open(TILE_CACHE);
          for (const rq of await from.keys()) { const r = await from.match(rq); if (r) await to.put(rq, r); }
        } catch (err) {}
      }
    }
    // hapus cache versi lama (nt-v3-*, nt-apk-N-*); cache tetap nt-tiles/nt-style/nt-lib/nt-img TIDAK disentuh
    await Promise.all(keys.filter(k => /^nt-(v|apk-)\d+-/.test(k) && k !== SHELL_CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
    await migrateTiles();   // ubah kunci potongan lama (berversi) menjadi kunci tanpa versi
  })());
});

// OpenFreeMap menaruh nomor versi (tanggal) di alamat potongan: /planet/20260101_001001_pt/{z}/{x}/{y}.pbf.
// Versi itu berganti berkala -> potongan yang sudah diunduh "tidak dikenali" lagi dan peta jadi kosong.
// Solusi: simpan & cari potongan dengan kunci TANPA versi: /planet/{z}/{x}/{y}.pbf
const VER_TILE = /^(https:\/\/tiles\.openfreemap\.org\/planet)\/[^\/]+\/(\d+\/\d+\/\d+\.\w+)$/;
function tileKey(url) { const m = VER_TILE.exec(String(url).split('?')[0]); return m ? m[1] + '/' + m[2] : url; }
async function migrateTiles() {
  try {
    const c = await caches.open(TILE_CACHE);
    for (const rq of await c.keys()) {
      const k = tileKey(rq.url);
      if (k === rq.url) continue;
      const r = await c.match(rq);
      if (r) { if (!(await c.match(k))) await c.put(k, r); }
      await c.delete(rq);
    }
  } catch (err) {}
}

// Pemutus sirkuit jaringan peta: potongan yang TIDAK ada di penyimpanan tidak boleh membuat peta menunggu 9 detik per potongan
// saat sinyal lemah. Offline -> gagal seketika. Gagal/lambat 3x berturut-turut -> 30 detik berikutnya langsung gagal (potongan
// tersimpan tetap dilayani instan). Setelah itu dicoba lagi otomatis.
const TILE_NET_TIMEOUT = 3000;     // potongan yang belum ada di penyimpanan: tunggu jaringan paling lama 3 dtk
const NET_PAR = 4;                  // maksimal 4 unduhan peta bersamaan (sinyal lemah tidak dibanjiri)
const NET_OFF_MS = 45000;           // setelah 2x gagal/lambat: 45 dtk tanpa jaringan peta (yang tersimpan tetap instan)
let netFails = 0, netOpenUntil = 0, netActive = 0; const netQ = [];
function netSlot() { return new Promise(res => { if (netActive < NET_PAR) { netActive++; res(); } else netQ.push(res); }); }
function netFree() { const n = netQ.shift(); if (n) n(); else netActive--; }
async function netMap(req) {
  if (self.navigator.onLine === false || Date.now() < netOpenUntil) throw new TypeError('offline');
  await netSlot();
  try {
    if (Date.now() < netOpenUntil) throw new TypeError('offline');
    const r = await fetchTimeout(req, TILE_NET_TIMEOUT); netFails = 0; return r;
  } catch (e) { if (++netFails >= 2) { netOpenUntil = Date.now() + NET_OFF_MS; netFails = 0; } throw e; }
  finally { netFree(); }
}
// Pembaruan diam-diam (style/TileJSON) paling sering 1x per 12 jam, dan hanya bila koneksi sedang bagus
const REVAL_MS = 12 * 3600e3; const lastRev = new Map();
async function metaGet(k) { try { const c = await caches.open('nt-meta'); const r = await c.match('https://meta.local/' + encodeURIComponent(k)); return r ? +(await r.text()) : 0; } catch (e) { return 0; } }
async function metaSet(k, t) { try { const c = await caches.open('nt-meta'); await c.put('https://meta.local/' + encodeURIComponent(k), new Response(String(t))); } catch (e) { } }
function goodNet() { const c = self.navigator.connection; if (!c) return true; if (c.saveData) return false; return !/^(slow-2g|2g|3g)$/.test(c.effectiveType || '4g'); }

const putCount = {};
async function trim(name, max) {
  // keys() mahal untuk cache besar: cek hanya tiap ±60 penulisan
  putCount[name] = (putCount[name] || 0) + 1;
  if (putCount[name] % 60 !== 0) return;
  const c = await caches.open(name); const keys = await c.keys();
  for (let i = 0; i < keys.length - max; i++) await c.delete(keys[i]);
}
function fetchTimeout(req, ms, init) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  return fetch(req, Object.assign({}, init || {}, { signal: ctl.signal })).finally(() => clearTimeout(t));
}
function store(c, req, res, name, max) {
  if (res && (res.ok || res.type === 'opaque')) { c.put(req, res.clone()).then(() => trim(name, max)).catch(() => {}); }
}
// alamat tanpa query (?t=...&u=...) agar salinan tersimpan ketemu saat offline
function cleanKey(req) { const u = new URL(req.url); u.search = ''; return new Request(u.href); }

async function cacheFirst(req, name, max) {
  const c = await caches.open(name);
  const hit = await c.match(req, { ignoreVary: true });
  if (hit) return hit;
  const res = await netMap(req);
  store(c, req, res, name, max);
  return res;
}
async function tileFirst(req) {
  const c = await caches.open(TILE_CACHE);
  const key = tileKey(req.url);
  let hit = await c.match(key, { ignoreVary: true });
  if (!hit && key !== req.url) hit = await c.match(req, { ignoreVary: true });   // salinan lama yang belum dimigrasi
  if (!hit) {   // ikon (sprite .png) & huruf (glyph .pbf) hasil "Unduh Peta" disimpan di cache style
    try { const sc = await caches.open(STYLE_CACHE); hit = await sc.match(key, { ignoreVary: true }) || await sc.match(req, { ignoreVary: true }); } catch (e) {}
  }
  if (hit) return hit;
  const res = await netMap(req);
  if (res && (res.ok || res.type === 'opaque')) { c.put(key, res.clone()).then(() => trim(TILE_CACHE, LIMITS.tiles)).catch(() => {}); }
  return res;
}
async function staleWhileRevalidate(req, name, max) {
  const c = await caches.open(name);
  const hit = await c.match(req, { ignoreVary: true });
  if (hit) {
    // ada salinan: SELALU dipakai langsung. Perbarui diam-diam jarang saja (12 jam) & hanya saat koneksi bagus
    const k = req.url; let last = lastRev.get(k); if (last == null) { last = await metaGet(k); lastRev.set(k, last); }
    if (self.navigator.onLine !== false && goodNet() && Date.now() - last > REVAL_MS) {
      lastRev.set(k, Date.now());
      netMap(req).then(res => { store(c, req, res, name, max); metaSet(k, Date.now()); }).catch(() => { lastRev.set(k, last); });
    }
    return hit;
  }
  const res = await netMap(req);
  store(c, req, res, name, max); metaSet(req.url, Date.now()); lastRev.set(req.url, Date.now());
  return res;
}
async function networkFirst(req) {
  const c = await caches.open(SHELL_CACHE);
  const key = cleanKey(req);
  const hit = (await c.match(key)) || (await c.match(req, { ignoreSearch: true }));
  if (hit && self.navigator.onLine === false) return hit;
  if (hit && !goodNet()) { const k = 'shell:' + key.url, last = lastRev.get(k) || 0; if (Date.now() - last > 1800e3) { lastRev.set(k, Date.now()); fetchTimeout(req, 20000, { cache: 'no-cache' }).then(res => { if (res && res.ok) c.put(key, res.clone()); }).catch(() => {}); } return hit; }
  const net = fetchTimeout(req, hit ? 15000 : 30000, { cache: 'no-cache' }).then(res => { if (res && res.ok) c.put(key, res.clone()); return res; });
  net.catch(() => {});
  try {
    if (!hit) return await net;   // belum pernah disimpan: tunggu jaringan
    return await Promise.race([net, new Promise((_, rej) => setTimeout(() => rej(new Error('lambat')), SHELL_WAIT))]);
  } catch (e) { return hit || (await c.match('./index.html')) || Response.error(); }
}

const TILE_EXT = /\.(pbf|mvt|png|jpe?g|webp)$/i;
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return; // Overpass/OSRM POST tetap online
  if (req.headers.has('range')) return; // video/audio: biarkan browser yang mengurus
  const u = new URL(req.url);
  if (u.origin === location.origin) return e.respondWith(networkFirst(req));
  if (/server\.arcgisonline\.com/.test(u.host)) return e.respondWith(cacheFirst(req, TILE_CACHE, LIMITS.tiles));   // citra satelit (alamat berversi per tile)
  if (/openfreemap\.org|tile\.openstreetmap\.org/.test(u.host)) {
    // potongan peta, font (glyph) & ikon: alamat berversi -> cache-first. Style & TileJSON: stale-while-revalidate.
    if (TILE_EXT.test(u.pathname)) return e.respondWith(tileFirst(req));
    return e.respondWith(staleWhileRevalidate(req, STYLE_CACHE, LIMITS.style));
  }
  if (/upload\.wikimedia\.org/.test(u.host)) return e.respondWith(cacheFirst(req, IMG_CACHE, LIMITS.img));
  if (/unpkg\.com|fonts\.(googleapis|gstatic)\.com/.test(u.host)) return e.respondWith(cacheFirst(req, LIB_CACHE, LIMITS.lib));
});
