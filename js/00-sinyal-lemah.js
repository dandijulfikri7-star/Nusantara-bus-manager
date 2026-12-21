/* ===== Sinyal lemah / offline: permintaan jaringan tidak boleh membuat game macet =====
   1. Semua permintaan ke server luar (Overpass, OSRM, Nominatim, Wikimedia, BRouter, dll.) diberi batas waktu,
      dibatasi jumlah paralelnya, dan diputus cepat (pemutus sirkuit) bila server berkali-kali gagal.
   2. Data rel & titik keramaian (Overpass) disimpan di IndexedDB: dipakai langsung saat sinyal lemah / offline.
   3. Lencana kecil menunjukkan status sinyal. Game tetap jalan dengan data tersimpan. */
(function (g) {
  'use strict';
  const realFetch = g.fetch.bind(g);
  const SAME = location.origin;
  // peta (tile/style/font) ditangani service worker, bukan di sini
  const SKIP = /(^|\.)(openfreemap\.org|tile\.openstreetmap\.org|unpkg\.com|fonts\.googleapis\.com|fonts\.gstatic\.com|upload\.wikimedia\.org)$/;
  const HOST_CFG = [
    [/overpass|kumi\.systems|mail\.ru|private\.coffee/, { timeout: 45000, par: 2 }],
    [/router\.project-osrm\.org|routing\.openstreetmap\.de/, { timeout: 6000, par: 3 }],
    [/nominatim/, { timeout: 4000, par: 2 }],
    [/brouter/, { timeout: 7000, par: 1 }],
    [/wikimedia|commons/, { timeout: 9000, par: 3 }]
  ];
  const cfgOf = (host) => { for (const [re, c] of HOST_CFG) if (re.test(host)) return c; return { timeout: 8000, par: 3 }; };
  const st = {};   // per host: {fails, openUntil, active, queue}
  const hostState = (h) => st[h] || (st[h] = { fails: 0, openUntil: 0, active: 0, queue: [] });

  let lastOk = Date.now(), recentFails = 0;
  function noteOk() { lastOk = Date.now(); recentFails = 0; badge(); }
  function noteFail() { recentFails++; badge(); }

  function offlineErr() { const e = new TypeError('Offline'); e.offline = true; return e; }

  function run(url, init, host, cfg, S) {
    return new Promise((resolve, reject) => {
      const go = () => {
        S.active++;
        const ctl = new AbortController();
        const outer = init && init.signal;
        if (outer) { if (outer.aborted) ctl.abort(); else outer.addEventListener('abort', () => ctl.abort(), { once: true }); }
        const tm = setTimeout(() => ctl.abort(), cfg.timeout);
        realFetch(url, Object.assign({}, init || {}, { signal: ctl.signal })).then(res => {
          clearTimeout(tm);
          if (res.status >= 500) { S.fails++; noteFail(); } else { S.fails = 0; noteOk(); }
          if (S.fails >= 2) S.openUntil = Date.now() + 45000;
          resolve(res);
        }, err => {
          clearTimeout(tm);
          if (!(outer && outer.aborted)) { S.fails++; noteFail(); if (S.fails >= 2) S.openUntil = Date.now() + 45000; }
          reject(err);
        }).finally(() => { S.active--; const nx = S.queue.shift(); if (nx) nx(); });
      };
      if (S.active >= cfg.par) S.queue.push(go); else go();
    });
  }

  g.fetch = function (input, init) {
    let u;
    try { u = new URL(typeof input === 'string' ? input : input.url, location.href); } catch (e) { return realFetch(input, init); }
    if (u.origin === SAME || SKIP.test(u.hostname) || !/^https?:$/.test(u.protocol)) return realFetch(input, init);
    if (navigator.onLine === false) return Promise.reject(offlineErr());
    const S = hostState(u.hostname), cfg = cfgOf(u.hostname);
    if (Date.now() < S.openUntil) return Promise.reject(offlineErr());   // server sedang gagal: langsung pakai cadangan, jangan menunggu
    return run(input, init, u.hostname, cfg, S);
  };

  /* ---------- Cache IndexedDB untuk Overpass (data rel / POI jarang berubah) ---------- */
  const DB = 'nt_net_cache';
  function db() {
    return new Promise((res, rej) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore('q');
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
  }
  async function idbGet(k) { const d = await db(); return new Promise((res) => { const q = d.transaction('q').objectStore('q').get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(null); }); }
  async function idbSet(k, v) {
    try {
      const d = await db();
      await new Promise((res) => { const t = d.transaction('q', 'readwrite'); t.objectStore('q').put(v, k); t.oncomplete = res; t.onerror = res; t.onabort = res; });
    } catch (e) {}
  }
  async function idbPrune(max) {
    try {
      const d = await db();
      const all = await new Promise(res => { const o = d.transaction('q').objectStore('q'); const out = []; const c = o.openCursor(); c.onsuccess = () => { const cur = c.result; if (cur) { out.push([cur.key, (cur.value && cur.value.t) || 0]); cur.continue(); } else res(out); }; c.onerror = () => res(out); });
      if (all.length <= max) return;
      all.sort((a, b) => a[1] - b[1]);
      const t = d.transaction('q', 'readwrite');
      all.slice(0, all.length - max).forEach(([k]) => t.objectStore('q').delete(k));
    } catch (e) {}
  }
  const TTL_RAIL = 45 * 86400000, TTL_POI = 14 * 86400000;
  function hashKey(q) { let h = 5381; for (let i = 0; i < q.length; i++) h = ((h << 5) + h + q.charCodeAt(i)) | 0; return 'ov:' + q.length + ':' + (h >>> 0).toString(36); }

  function hookOverpass() {
    if (typeof g.fetchOverpassWithMirrors !== 'function' || g.fetchOverpassWithMirrors._nt) return false;
    const orig = g.fetchOverpassWithMirrors;
    const wrapped = async function (query) {
      const key = hashKey(String(query));
      const isRail = /railway/.test(query);
      const ttl = isRail ? TTL_RAIL : TTL_POI;
      let hit = null;
      try { hit = await idbGet(key); } catch (e) {}
      const fresh = hit && hit.d && (Date.now() - hit.t) < ttl;
      // data tersimpan & masih segar -> langsung dipakai (cepat, hemat kuota, aman saat sinyal lemah)
      if (fresh) return hit.d;
      let data = null;
      try { data = await orig.call(this, query); } catch (e) { data = null; }
      if (data) { idbSet(key, { t: Date.now(), d: data }); idbPrune(80); return data; }
      return hit && hit.d ? hit.d : null;   // gagal: pakai data lama daripada kosong
    };
    wrapped._nt = true;
    g.fetchOverpassWithMirrors = wrapped;
    return true;
  }
  // 02-game-inti.js dimuat setelah file ini: tunggu sampai fungsinya ada
  let tries = 0;
  (function wait() { if (!hookOverpass() && tries++ < 200) setTimeout(wait, 50); })();

  /* ---------- Lencana status sinyal ---------- */
  let badgeEl = null, badgeTimer = 0;
  const conn = () => navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  function isSlow() { const c = conn(); return !!(c && (c.saveData || /(^|-)2g$/.test(c.effectiveType || ''))); }
  function state() {
    if (navigator.onLine === false) return 'off';
    if (isSlow() || recentFails >= 3) return 'low';
    return 'ok';
  }
  function badge() {
    clearTimeout(badgeTimer);
    badgeTimer = setTimeout(() => {
      const s = state();
      g.ntLowSignal = s !== 'ok';
      if (!badgeEl) {
        if (!document.body) return;
        badgeEl = document.createElement('div');
        badgeEl.id = 'nt-net-badge';
        badgeEl.style.cssText = 'position:fixed;left:8px;top:calc(env(safe-area-inset-top,0px) + 8px);z-index:99989;padding:3px 8px;border-radius:999px;font:700 10.5px system-ui,sans-serif;pointer-events:none;box-shadow:0 2px 8px rgba(0,0,0,.45);display:none;max-width:70vw;';
        document.body.appendChild(badgeEl);
      }
      if (s === 'ok') { badgeEl.style.display = 'none'; return; }
      badgeEl.style.display = 'block';
      if (s === 'off') { badgeEl.style.background = '#7f1d1d'; badgeEl.style.color = '#fee2e2'; badgeEl.textContent = '📴 Offline • memakai data tersimpan'; }
      else { badgeEl.style.background = '#78350f'; badgeEl.style.color = '#fef3c7'; badgeEl.textContent = '📶 Sinyal lemah • memakai data tersimpan'; }
    }, 250);
  }
  g.addEventListener('online', () => { Object.keys(st).forEach(h => { st[h].fails = 0; st[h].openUntil = 0; }); recentFails = 0; badge(); });
  g.addEventListener('offline', badge);
  try { const c = conn(); if (c && c.addEventListener) c.addEventListener('change', badge); } catch (e) {}
  setInterval(() => { if (recentFails && Date.now() - lastOk > 60000) recentFails = 0; badge(); }, 15000);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', badge); else badge();

  g.ntNet = { state, isSlow, reset() { Object.keys(st).forEach(h => { st[h].fails = 0; st[h].openUntil = 0; }); recentFails = 0; badge(); } };
})(window);
