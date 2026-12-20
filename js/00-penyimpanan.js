/* ===== Penyimpanan save: localStorage (cepat, terbatas ~5MB) + IndexedDB (besar) ===== */
(function (g) {
  'use strict';
  const LS_LIMIT = 4000000; // karakter; di atas ini save penuh hanya di IndexedDB
  const cache = {}; let ready = false, failed = false;
  function db() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('nusantara_transit_db', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
  }
  async function idbGet(k) { const d = await db(); return new Promise((res, rej) => { const q = d.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); }
  async function idbSet(k, v) { const d = await db(); return new Promise((res, rej) => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); }); }
  g.saveStoreReady = (async () => {
    try { cache.main = await idbGet('save_main'); } catch (e) { failed = true; }
    ready = true;
  })();
  g.saveStoreIsReady = () => ready;
  g.saveStoreFailed = () => failed;
  g.saveStoreWrite = function (key, json, payload) {
    cache.main = json;
    let lsOk = false;
    // save kecil: langsung ke localStorage (sinkron, aman walau game segera ditutup)
    if (json.length <= LS_LIMIT) {
      try { localStorage.setItem(key, json); lsOk = true; } catch (e) { /* penuh: andalkan IndexedDB, save lama di localStorage dibiarkan */ }
    }
    return idbSet('save_main', json).then(() => true, () => false).then(idbOk => {
      if (json.length > LS_LIMIT) {
        if (idbOk) {
          // stub HANYA ditulis setelah data lengkap pasti tersimpan di IndexedDB (sebelumnya ditulis lebih dulu -> save hilang bila game ditutup/gagal)
          try {
            const p = payload || JSON.parse(json);
            const stub = JSON.stringify({ __idb: true, savedAt: p.savedAt, savedAtTs: p.savedAtTs, day: p.day,
              companyProfile: { companyName: (p.companyProfile || {}).companyName }, region: { name: (p.region || {}).name },
              routes: (p.routes || []).map(() => 0), buses: (p.buses || []).map(() => 0) });
            try { localStorage.setItem(key, stub); } catch (e) { try { localStorage.removeItem(key); localStorage.setItem(key, stub); } catch (e2) {} }
          } catch (e) {}
        } else {
          // IndexedDB gagal: coba simpan penuh di localStorage; bila tak muat, save lama tetap utuh
          try { localStorage.setItem(key, json); lsOk = true; } catch (e) {}
        }
      }
      return idbOk || lsOk;
    });
  };
  // muat ulang salinan IndexedDB (dipakai saat tombol Lanjutkan ditekan dan salinan belum ada di memori)
  g.saveStoreReload = async function () { try { cache.main = await idbGet('save_main'); } catch (e) { failed = true; } return !!cache.main; };
  g.saveStoreRead = function (key) {
    const ls = localStorage.getItem(key);
    const stub = ls && ls.indexOf('"__idb":true') > -1;
    if (cache.main && (!ls || stub)) return cache.main;
    if (cache.main && ls) { // pakai yang paling baru
      try { const a = JSON.parse(ls).savedAtTs || 0; const m = /"savedAtTs":(\d+)/.exec(cache.main); if (m && +m[1] > a) return cache.main; } catch (e) {}
    }
    return ls;
  };
})(window);
