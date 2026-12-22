/* ===========================================================================
   Fase 2ap — Jalan Offline (data jalan tersimpan di perangkat)

   - Unduh jaringan jalan per wilayah dari Overpass (bertahap, di latar belakang, bisa
     diminimalkan sambil bermain, bisa dilanjutkan bila terputus).
   - Disimpan di IndexedDB per sel 0,05° (± 5,5 km) sebagai angka padat (Int32).
   - Pencari rute lokal (A*) yang memahami jalan satu arah. Dipakai sebagai cadangan
     saat OSRM gagal, atau sebagai pilihan utama ("Lokal dulu").
   - Simpan ke file (.ntroad) dan Muat dari file (.ntroad atau JSON Overpass).
   =========================================================================== */
(function (g) {
    'use strict';

    const CELL = 0.05;
    const DB_NAME = 'nt_roadpack';
    const GAP_MS = 650;
    const MAX_CELLS_GRAPH = 150;
    const MIRRORS = [
        'https://overpass-api.de/api/interpreter',
                'https://overpass.private.coffee/api/interpreter',
        'https://lz4.overpass-api.de/api/interpreter',
        'https://maps.mail.ru/osm/tools/overpass/api/interpreter'
    ];
    const CLS = { motorway: 1, trunk: 2, primary: 3, secondary: 4, tertiary: 5, unclassified: 6, residential: 7, living_street: 8, road: 9 };
    const SPEED = [0, 80, 60, 50, 40, 35, 30, 25, 15, 25];
    const Q_UTAMA = 'motorway|motorway_link|trunk|trunk_link|primary|primary_link|secondary|secondary_link|tertiary|tertiary_link';
    const Q_LENGKAP = Q_UTAMA + '|unclassified|residential|living_street|road';

    const PRESETS = [
        { id: 'jabodetabek', name: 'Jabodetabek', w: 106.45, e: 107.25, n: -5.95, s: -6.65 },
        { id: 'banten', name: 'Banten', w: 105.05, e: 106.75, n: -5.75, s: -7.05 },
        { id: 'bandung', name: 'Bandung Raya', w: 107.3, e: 107.95, n: -6.7, s: -7.25 },
        { id: 'cirebon', name: 'Cirebon & Pantura Timur', w: 108.1, e: 109.0, n: -6.2, s: -7.1 },
        { id: 'baratjawa', name: 'Seluruh Barat Jawa (Banten–Cirebon)', w: 105.05, e: 109.0, n: -5.75, s: -7.9 }
    ];

    const toast = (m) => { try { (g.showToast || console.log)(m); } catch (e) { } };
    const fmtMB = (b) => b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
    const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    const cellIdx = (lat, lon) => [Math.floor((lat + 90) / CELL + 1e-9), Math.floor((lon + 180) / CELL + 1e-9)];
    const ckey = (iy, ix) => iy + '_' + ix;
    const cellBox = (iy, ix) => ({ s: iy * CELL - 90, n: (iy + 1) * CELL - 90, w: ix * CELL - 180, e: (ix + 1) * CELL - 180 });

    // ------------------------------------------------------------------ IndexedDB
    let dbp = null;
    function db() {
        if (dbp) return dbp;
        dbp = new Promise((res, rej) => {
            try {
                const r = indexedDB.open(DB_NAME, 1);
                r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('cells'); d.createObjectStore('idx'); };
                r.onsuccess = () => res(r.result);
                r.onerror = () => rej(r.error);
            } catch (e) { rej(e); }
        });
        dbp.catch(() => { dbp = null; });
        return dbp;
    }
    const idx = new Map();      // key -> {d,n,t,s}
    async function loadIdx() {
        try {
            const d = await db();
            await new Promise((res) => {
                const c = d.transaction('idx').objectStore('idx').openCursor();
                c.onsuccess = () => { const cur = c.result; if (cur) { idx.set(cur.key, cur.value); cur.continue(); } else res(); };
                c.onerror = () => res();
            });
        } catch (e) { }
    }
    async function putCells(list) {   // list: [{k,d,n,buf}]
        const d = await db();
        await new Promise((res, rej) => {
            const t = d.transaction(['cells', 'idx'], 'readwrite');
            const cs = t.objectStore('cells'), is = t.objectStore('idx');
            list.forEach(o => {
                const meta = { d: o.d, n: o.n, t: Date.now(), s: o.buf.byteLength };
                cs.put(o.buf, o.k); is.put(meta, o.k);
                idx.set(o.k, meta);
            });
            t.oncomplete = () => res();
            t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error('abort'));
        });
        graphCache = null;
    }
    async function getCell(k) {
        const d = await db();
        return new Promise((res) => {
            const q = d.transaction('cells').objectStore('cells').get(k);
            q.onsuccess = () => res(q.result || null); q.onerror = () => res(null);
        });
    }
    async function delCells(keys) {
        const d = await db();
        await new Promise((res) => {
            const t = d.transaction(['cells', 'idx'], 'readwrite');
            keys.forEach(k => { t.objectStore('cells').delete(k); t.objectStore('idx').delete(k); idx.delete(k); });
            t.oncomplete = res; t.onerror = res; t.onabort = res;
        });
        graphCache = null;
    }

    // ------------------------------------------------------------------ encode / decode
    // rekaman: [id, cls | link<<4 | dir<<5, n, lat6, lon6, ...]
    function parseWay(el) {
        const tags = el.tags || {}, geom = el.geometry;
        if (!geom || geom.length < 2) return null;
        let hw = tags.highway || '', link = 0;
        if (/_link$/.test(hw)) { link = 1; hw = hw.replace(/_link$/, ''); }
        const cls = CLS[hw];
        if (!cls) return null;
        if (tags.area === 'yes') return null;
        if (/^(no|private)$/.test(tags.access || '') && !/^(yes|permissive|destination|customers)$/.test(tags.motor_vehicle || tags.motorcar || '')) return null;
        if (/^(no|private)$/.test(tags.motor_vehicle || '') || /^(no)$/.test(tags.motorcar || '')) return null;
        let dir = 0, ow = tags.oneway;
        const rev = ow === '-1' || ow === 'reverse';
        if (ow === 'yes' || ow === '1' || ow === 'true' || rev) dir = 1;
        else if (ow === 'no' || ow === '0' || ow === 'false') dir = 0;
        else if (tags.junction === 'roundabout' || tags.junction === 'circular' || cls === 1) dir = 1;
        let pts = geom.map(p => [p.lat, p.lon]);
        if (rev) pts.reverse();
        return { id: (el.id % 2147483647) | 0, cls, link, dir, pts };
    }
    function encodeWays(ways) {
        let len = 0;
        ways.forEach(w => len += 3 + w.pts.length * 2);
        const a = new Int32Array(len);
        let o = 0;
        ways.forEach(w => {
            a[o++] = w.id; a[o++] = w.cls | (w.link << 4) | (w.dir << 5); a[o++] = w.pts.length;
            w.pts.forEach(p => { a[o++] = Math.round(p[0] * 1e6); a[o++] = Math.round(p[1] * 1e6); });
        });
        return a.buffer;
    }
    function decodeWays(buf) {
        const a = new Int32Array(buf), out = [];
        let o = 0;
        while (o + 3 <= a.length) {
            const id = a[o++], f = a[o++], n = a[o++];
            if (n < 2 || o + n * 2 > a.length) break;
            out.push({ id, cls: f & 15, link: (f >> 4) & 1, dir: (f >> 5) & 1, off: o, n, a });
            o += n * 2;
        }
        return out;
    }

    // ------------------------------------------------------------------ unduhan
    const job = { active: false, paused: false, cancel: false, region: null, detail: 0, total: 0, done: 0, failed: 0, cur: '', msg: '', running: false };
    const JOB_KEY = 'nt_rp_job';

    function regionCells(r) {
        const a = cellIdx(r.s, r.w), b = cellIdx(r.n, r.e);
        return { iy0: Math.min(a[0], b[0]), iy1: Math.max(a[0], b[0]), ix0: Math.min(a[1], b[1]), ix1: Math.max(a[1], b[1]) };
    }
    function regionStats(r) {
        const c = regionCells(r);
        let total = 0, d1 = 0, d2 = 0, bytes = 0;
        for (let iy = c.iy0; iy <= c.iy1; iy++) for (let ix = c.ix0; ix <= c.ix1; ix++) {
            total++;
            const m = idx.get(ckey(iy, ix));
            if (m) { bytes += m.s || 0; if (m.d >= 1) d1++; if (m.d >= 2) d2++; }
        }
        return { total, d1, d2, bytes };
    }
    function planBlocks(r, detail) {
        const c = regionCells(r), blocks = [];
        const step = detail === 1 ? 2 : 1;
        const iy0 = detail === 1 ? c.iy0 - (((c.iy0 % 2) + 2) % 2) : c.iy0;
        const ix0 = detail === 1 ? c.ix0 - (((c.ix0 % 2) + 2) % 2) : c.ix0;
        for (let iy = iy0; iy <= c.iy1; iy += step) for (let ix = ix0; ix <= c.ix1; ix += step) {
            const keys = [];
            for (let dy = 0; dy < step; dy++) for (let dx = 0; dx < step; dx++) keys.push([iy + dy, ix + dx]);
            const need = keys.some(([a, b]) => { const m = idx.get(ckey(a, b)); return !m || m.d < detail; });
            if (need) blocks.push({ iy, ix, step, keys });
        }
        return blocks;
    }

    const host = (u) => u.split('/')[2];
    // Di APK (Capacitor) permintaan dikirim lewat jalur native Android: tanpa batasan CORS & boleh memberi identitas aplikasi.
    function ask(ep, query, signal, ms) {
        const C = g.Capacitor;
        if (C && C.isNativePlatform && C.isNativePlatform()) {
            const o = { url: ep + '?data=' + encodeURIComponent(query), method: 'GET', headers: { 'User-Agent': 'NusantaraTransportTycoon/1.0', 'Accept': 'application/json' }, connectTimeout: 30000, readTimeout: ms };
            const P = C.Plugins && C.Plugins.CapacitorHttp;
            const run = P && P.request ? P.request(o) : C.nativePromise('CapacitorHttp', 'request', o);
            return run.then(x => ({ status: x.status, ok: x.status >= 200 && x.status < 300, json: async () => typeof x.data === 'string' ? JSON.parse(x.data) : x.data }));
        }
        return fetch(ep, { method: 'POST', body: new URLSearchParams({ data: query }), referrerPolicy: 'strict-origin-when-cross-origin', signal });
    }
    g.ntOverpass = ask;
    async function overpass(query, tries) {
        const errs = {};
        for (let t = 0; t < tries; t++) {
            const good = (() => { try { return localStorage.getItem('nt_rp_mirror'); } catch (e) { return null; } })();
            const order = MIRRORS.slice().sort((a, b) => (b === good) - (a === good));
            for (const ep of order) {
                if (job.cancel) return null;
                while (job.paused && !job.cancel) await sleep(400);
                while ((navigator.onLine === false || document.hidden) && !job.cancel) { job.msg = document.hidden ? 'Dijeda: aplikasi di latar belakang' : 'Menunggu sinyal…'; ui(); await sleep(1500); }
                const ac = new AbortController();
                const to = setTimeout(() => ac.abort(), 90000);
                try {
                    job.msg = 'Meminta ke ' + host(ep) + '…'; ui();
                    const res = await ask(ep, query, ac.signal, 90000);
                    if (res.status === 429) { errs[host(ep)] = 'terlalu sering (429)'; await sleep(4000); continue; }
                    if (res.status === 406 || res.status === 403) { errs[host(ep)] = 'ditolak server (' + res.status + ')'; continue; }
                    if (!res.ok) { errs[host(ep)] = 'HTTP ' + res.status; continue; }
                    const data = await res.json();
                    if (data && data.remark && /error|timed out|out of memory/i.test(data.remark)) { errs[host(ep)] = 'server kewalahan'; continue; }
                    if (data && Array.isArray(data.elements)) { try { localStorage.setItem('nt_rp_mirror', ep); } catch (e) { } job.msg = ''; return data; }
                } catch (e) {
                    errs[host(ep)] = e && e.name === 'AbortError' ? 'lewat 90 detik (sinyal lambat)' : 'tidak bisa terhubung' + (e && e.message ? ' (' + String(e.message).slice(0, 60) + ')' : '');
                    await sleep(600);
                } finally { clearTimeout(to); }
            }
            if (t + 1 < tries) await sleep(2500 * (t + 1));
        }
        job.lastErr = Object.entries(errs).map(([h, m]) => h + ': ' + m).join(' • ');
        job.msg = 'Gagal. ' + job.lastErr;
        return null;
    }
    function bboxStr(b) { return b.s.toFixed(5) + ',' + b.w.toFixed(5) + ',' + b.n.toFixed(5) + ',' + b.e.toFixed(5); }
    function mkQuery(box, detail) {
        const re = detail === 1 ? Q_UTAMA : Q_LENGKAP;
        return `[out:json][timeout:35];way["highway"~"^(${re})$"](${bboxStr(box)});out geom qt;`;
    }

    async function fetchBlock(b, detail) {
        const first = cellBox(b.iy, b.ix), last = cellBox(b.iy + b.step - 1, b.ix + b.step - 1);
        const box = { s: first.s, w: first.w, n: last.n, e: last.e };
        let data = await overpass(mkQuery(box, detail), 2);
        let els = data ? data.elements : null;
        if (!els && !job.cancel && b.step === 1) {
            // sel terlalu padat: bagi 4
            els = [];
            const mx = (box.s + box.n) / 2, my = (box.w + box.e) / 2;
            const subs = [{ s: box.s, n: mx, w: box.w, e: my }, { s: box.s, n: mx, w: my, e: box.e }, { s: mx, n: box.n, w: box.w, e: my }, { s: mx, n: box.n, w: my, e: box.e }];
            const seen = new Set();
            for (const sb of subs) {
                await sleep(GAP_MS);
                const d2 = await overpass(mkQuery(sb, detail), 2);
                if (!d2) return null;
                d2.elements.forEach(el => { if (!seen.has(el.id)) { seen.add(el.id); els.push(el); } });
            }
        }
        if (!els) return null;
        // bagi ke sel milik blok ini (berdasarkan titik-titik jalan)
        const mine = new Map();
        b.keys.forEach(([iy, ix]) => mine.set(ckey(iy, ix), []));
        els.forEach(el => {
            if (el.type && el.type !== 'way') return;
            const w = parseWay(el); if (!w) return;
            const hit = new Set();
            w.pts.forEach(p => { const c = cellIdx(p[0], p[1]); const k = ckey(c[0], c[1]); if (mine.has(k)) hit.add(k); });
            hit.forEach(k => mine.get(k).push(w));
        });
        const out = [];
        mine.forEach((ways, k) => out.push({ k, d: detail, n: ways.length, buf: encodeWays(ways) }));
        return out;
    }

    async function runJob(region, detail) {
        if (job.running) { toast('Unduhan jalan sedang berjalan.'); return; }
        job.running = true; job.active = true; job.cancel = false; job.paused = false;
        job.region = region; job.detail = detail; job.failed = 0; job.msg = '';
        try { localStorage.setItem(JOB_KEY, JSON.stringify({ id: region.id, detail })); } catch (e) { }
        try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) { }
        const blocks = planBlocks(region, detail);
        let streak = 0; job.lastErr = '';
        job.total = blocks.length; job.done = 0;
        ui();
        let buffer = [];
        const flush = async () => { if (buffer.length) { const x = buffer; buffer = []; try { await putCells(x); } catch (e) { job.msg = 'Gagal menyimpan: ' + (e && e.message || e); throw e; } } };
        try {
            for (const b of blocks) {
                if (job.cancel) break;
                job.cur = 'sel ' + b.iy + ',' + b.ix; ui();
                const out = await fetchBlock(b, detail);
                if (job.cancel) break;
                if (!out) { job.failed++; streak++; }
                else { streak = 0; buffer.push(...out); }
                job.done++;
                if (buffer.length >= 6) await flush();
                ui();
                if (streak >= 3) break;
                await sleep(GAP_MS);
            }
            await flush();
        } catch (e) {
            job.failed++;
            toast('⚠️ Unduhan jalan berhenti: ' + (e && e.message || e));
        }
        const wasCancel = job.cancel;
        job.running = false; job.active = false;
        if (streak >= 3) {
            alert('Unduhan jalan dihentikan: 3 blok gagal berturut-turut.\n\n' + job.lastErr + '\n\nData yang sudah masuk tetap tersimpan. Coba lagi nanti / ganti jaringan.');
        } else if (!wasCancel) {
            try { localStorage.removeItem(JOB_KEY); } catch (e) { }
            toast(job.failed ? `🛣️ Unduhan jalan ${region.name} selesai, ${job.failed} blok gagal — tekan Unduh lagi untuk mengulang.` : `✅ Jalan offline ${region.name} selesai diunduh!`);
        } else { try { localStorage.removeItem(JOB_KEY); } catch (e) { } toast('Unduhan jalan dibatalkan (data yang sudah masuk tetap tersimpan).'); }
        ui();
    }

    // ------------------------------------------------------------------ graf & router
    let graphCache = null;    // {keys:Set, G}
    function needCells(a, b, margin) {
        const y0 = Math.min(a[0], b[0]), y1 = Math.max(a[0], b[0]), x0 = Math.min(a[1], b[1]), x1 = Math.max(a[1], b[1]);
        const i0 = cellIdx(y0, x0), i1 = cellIdx(y1, x1), keys = [];
        for (let iy = i0[0] - margin; iy <= i1[0] + margin; iy++) for (let ix = i0[1] - margin; ix <= i1[1] + margin; ix++) keys.push(ckey(iy, ix));
        return keys;
    }
    function covers(a, b) {
        if (!idx.size) return false;
        const core = needCells(a, b, 0);
        if (core.length > MAX_CELLS_GRAPH) return false;
        for (const k of core) { if (!idx.has(k)) return false; }
        return true;
    }
    const nkey = (lat, lon) => (Math.round(lat * 1e5) + 9000000) * 36000000 + (Math.round(lon * 1e5) + 18000000);
    const BUCKET = 0.002;
    const bkey = (lat, lon) => Math.floor(lat / BUCKET) * 100000 + Math.floor(lon / BUCKET);

    async function buildGraph(keys) {
        const nodeMap = new Map(), lat = [], lon = [];
        const eFrom = [], eTo = [], eW = [], eDir = [], eCls = [];   // segmen
        const seenWay = new Set();
        const getNode = (la, lo) => {
            const k = nkey(la, lo); let i = nodeMap.get(k);
            if (i === undefined) { i = lat.length; nodeMap.set(k, i); lat.push(la); lon.push(lo); }
            return i;
        };
        for (const k of keys) {
            if (!idx.has(k)) continue;
            const buf = await getCell(k); if (!buf) continue;
            for (const w of decodeWays(buf)) {
                const sig = w.id + ':' + w.off % 7 + ':' + w.n;
                if (seenWay.has(w.id + '|' + w.n + '|' + w.a[w.off])) continue;
                seenWay.add(w.id + '|' + w.n + '|' + w.a[w.off]);
                let prev = -1;
                for (let i = 0; i < w.n; i++) {
                    const la = w.a[w.off + i * 2] / 1e6, lo = w.a[w.off + i * 2 + 1] / 1e6;
                    const cur = getNode(la, lo);
                    if (prev >= 0 && prev !== cur) { eFrom.push(prev); eTo.push(cur); eDir.push(w.dir); eCls.push(w.link ? Math.max(1, w.cls) + 20 : w.cls); }
                    prev = cur;
                }
            }
        }
        const N = lat.length, M = eFrom.length;
        const cosL = Math.cos((lat[0] || 0) * Math.PI / 180);
        const hv = (i, j) => hav([lat[i], lon[i]], [lat[j], lon[j]]);
        const head = new Int32Array(N).fill(-1), nxt = new Int32Array(M * 2), to = new Int32Array(M * 2), cost = new Float32Array(M * 2), dist = new Float32Array(M * 2);
        let ec = 0;
        const addE = (u, v, d, speed) => { to[ec] = v; dist[ec] = d; cost[ec] = d / speed; nxt[ec] = head[u]; head[u] = ec++; };
        const segBuckets = new Map();
        for (let s = 0; s < M; s++) {
            const u = eFrom[s], v = eTo[s], d = hv(u, v);
            const c = eCls[s], isLink = c > 20, cl = isLink ? c - 20 : c;
            const sp = SPEED[cl] * (isLink ? 0.7 : 1);
            addE(u, v, d, sp);
            if (!eDir[s]) addE(v, u, d, sp);
            // daftarkan ke bucket spasial sepanjang ruas
            const steps = Math.max(1, Math.ceil(Math.max(Math.abs(lat[u] - lat[v]), Math.abs(lon[u] - lon[v])) / BUCKET));
            const last = new Set();
            for (let i = 0; i <= steps; i++) {
                const t = i / steps, bk = bkey(lat[u] + (lat[v] - lat[u]) * t, lon[u] + (lon[v] - lon[u]) * t);
                if (last.has(bk)) continue; last.add(bk);
                let arr = segBuckets.get(bk); if (!arr) segBuckets.set(bk, arr = []);
                arr.push(s);
            }
        }
        return { N, M, lat, lon, head, nxt, to, cost, dist, eFrom, eTo, eDir, eCls, segBuckets, cosL, keys: new Set(keys) };
    }
    async function getGraph(keys) {
        if (graphCache && keys.every(k => graphCache.keys.has(k) || !idx.has(k))) return graphCache.G;
        let all = keys;
        if (graphCache) { const u = new Set(keys); graphCache.keys.forEach(k => u.add(k)); if (u.size <= 1.5 * MAX_CELLS_GRAPH) all = [...u]; }
        const G = await buildGraph(all);
        graphCache = { keys: new Set(all), G };
        return G;
    }
    function hav(a, b) {
        const R = 6371, dLat = (b[0] - a[0]) * Math.PI / 180, dLon = (b[1] - a[1]) * Math.PI / 180;
        const x = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * Math.PI / 180) * Math.cos(b[0] * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
        return 2 * R * Math.asin(Math.min(1, Math.sqrt(x)));
    }
    // jepret titik ke ruas terdekat
    function snap(G, p, maxKm) {
        const by = Math.floor(p[0] / BUCKET), bx = Math.floor(p[1] / BUCKET);
        let best = null;
        for (let ring = 1; ring <= 3 && !best; ring++) {
            const seen = new Set();
            for (let dy = -ring; dy <= ring; dy++) for (let dx = -ring; dx <= ring; dx++) {
                const arr = G.segBuckets.get((by + dy) * 100000 + (bx + dx)); if (!arr) continue;
                for (const s of arr) {
                    if (seen.has(s)) continue; seen.add(s);
                    const u = G.eFrom[s], v = G.eTo[s];
                    const ax = G.lon[u] * G.cosL, ay = G.lat[u], bx2 = G.lon[v] * G.cosL, by2 = G.lat[v];
                    const px = p[1] * G.cosL, py = p[0];
                    const vx = bx2 - ax, vy = by2 - ay, L2 = vx * vx + vy * vy;
                    let t = L2 > 0 ? ((px - ax) * vx + (py - ay) * vy) / L2 : 0;
                    t = Math.max(0, Math.min(1, t));
                    const qx = ax + vx * t, qy = ay + vy * t;
                    const d2 = (px - qx) ** 2 + (py - qy) ** 2;
                    if (!best || d2 < best.d2) best = { s, t, d2, q: [qy, qx / G.cosL] };
                }
            }
        }
        if (!best) return null;
        if (Math.sqrt(best.d2) * 111.2 > maxKm) return null;
        return best;
    }
    class Heap {
        constructor() { this.k = []; this.v = []; }
        push(key, val) { const k = this.k, v = this.v; let i = k.length; k.push(key); v.push(val); while (i > 0) { const p = (i - 1) >> 1; if (k[p] <= key) break; k[i] = k[p]; v[i] = v[p]; i = p; } k[i] = key; v[i] = val; }
        pop() {
            const k = this.k, v = this.v, top = v[0], lk = k.pop(), lv = v.pop(), n = k.length;
            if (n) { let i = 0; for (; ;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && k[c + 1] < k[c]) c++; if (k[c] >= lk) break; k[i] = k[c]; v[i] = v[c]; i = c; } k[i] = lk; v[i] = lv; }
            return top;
        }
        get size() { return this.k.length; }
    }
    function segSpeed(G, s) { const c = G.eCls[s], l = c > 20; return SPEED[l ? c - 20 : c] * (l ? 0.7 : 1); }

    function routeOnGraph(G, a, b, sa, sb) {
        const N = G.N, GOAL = N;
        // titik masuk (awal) dan keluar (akhir) lewat ruas hasil jepretan
        const starts = [], ends = new Map();
        const segLen = (s) => hav([G.lat[G.eFrom[s]], G.lon[G.eFrom[s]]], [G.lat[G.eTo[s]], G.lon[G.eTo[s]]]);
        {
            const s = sa.s, u = G.eFrom[s], v = G.eTo[s], L = segLen(s), sp = segSpeed(G, s);
            if (sa.t * L < 0.012) { starts.push([u, 0, 0]); sa.q = [G.lat[u], G.lon[u]]; }          // tepat di simpul
            else if ((1 - sa.t) * L < 0.012) { starts.push([v, 0, 0]); sa.q = [G.lat[v], G.lon[v]]; }
            else {
                starts.push([v, (1 - sa.t) * L / sp, (1 - sa.t) * L]);
                if (!G.eDir[s]) starts.push([u, sa.t * L / sp, sa.t * L]);
            }
        }
        {
            const s = sb.s, u = G.eFrom[s], v = G.eTo[s], L = segLen(s), sp = segSpeed(G, s);
            if (sb.t * L < 0.012) { ends.set(u, [0, 0]); sb.q = [G.lat[u], G.lon[u]]; }
            else if ((1 - sb.t) * L < 0.012) { ends.set(v, [0, 0]); sb.q = [G.lat[v], G.lon[v]]; }
            else {
                ends.set(u, [sb.t * L / sp, sb.t * L]);                       // dari u maju ke titik akhir
                if (!G.eDir[s]) ends.set(v, [(1 - sb.t) * L / sp, (1 - sb.t) * L]);
            }
        }
        // satu ruas yang sama, searah -> langsung
        if (sa.s === sb.s && starts.length > 0 && ends.size > 0 && sa.t * segLen(sa.s) >= 0.012 && (1 - sa.t) * segLen(sa.s) >= 0.012 && sb.t * segLen(sb.s) >= 0.012 && (1 - sb.t) * segLen(sb.s) >= 0.012 && (!G.eDir[sa.s] || sb.t >= sa.t)) {
            const L = segLen(sa.s) * Math.abs(sb.t - sa.t);
            return { d: L, c: [sa.q, sb.q] };
        }
        const gC = new Float64Array(N + 1).fill(Infinity), prev = new Int32Array(N + 1).fill(-2), prevE = new Int32Array(N + 1).fill(-1);
        const closed = new Uint8Array(N + 1);
        const heap = new Heap();
        const hfun = (i) => hav([G.lat[i], G.lon[i]], b) / 80;
        starts.forEach(([n, c]) => { if (c < gC[n]) { gC[n] = c; prev[n] = -1; heap.push(c + hfun(n), n); } });
        let expansions = 0, goalCost = Infinity, goalVia = -1;
        while (heap.size) {
            const u = heap.pop();
            if (closed[u]) continue;
            if (u === GOAL) break;
            closed[u] = 1;
            if (++expansions > 600000) return null;
            const en = ends.get(u);
            if (en) { const c = gC[u] + en[0]; if (c < gC[GOAL]) { gC[GOAL] = c; prev[GOAL] = u; goalVia = u; heap.push(c, GOAL); } }
            for (let e = G.head[u]; e !== -1; e = G.nxt[e]) {
                const v = G.to[e], c = gC[u] + G.cost[e];
                if (c < gC[v]) { gC[v] = c; prev[v] = u; prevE[v] = e; heap.push(c + hfun(v), v); }
            }
        }
        if (!closed[GOAL] && gC[GOAL] === Infinity) return null;
        // rekonstruksi
        const nodes = [];
        let u = prev[GOAL];
        while (u >= 0) { nodes.push(u); u = prev[u]; }
        nodes.reverse();
        if (!nodes.length) return null;
        const c = [sa.q];
        nodes.forEach(n => c.push([G.lat[n], G.lon[n]]));
        c.push(sb.q);
        let d = 0;
        for (let i = 1; i < c.length; i++) d += hav(c[i - 1], c[i]);
        return { d, c };
    }

    async function leg(a, b) {
        try {
            if (!covers(a, b)) return null;
            const keys = needCells(a, b, 1).filter(k => idx.has(k));
            const G = await getGraph(keys);
            if (!G.N) return null;
            const sa = snap(G, a, 0.35), sb = snap(G, b, 0.35);
            if (!sa || !sb) return null;
            const r = routeOnGraph(G, a, b, sa, sb);
            if (!r) return null;
            const straight = hav(a, b);
            if (r.d > straight * 4 + 1) return null;
            // sambungkan titik asli ke titik jepretan bila agak jauh
            const c = r.c.slice();
            if (hav(a, c[0]) > 0.008) c.unshift(a);
            if (hav(b, c[c.length - 1]) > 0.008) c.push(b);
            return { d: Math.max(0.01, r.d), c, local: true };
        } catch (e) { console.warn('RoadPack.leg', e); return null; }
    }

    // ------------------------------------------------------------------ berkas
    async function waysIn(box) {      // dipakai pembangun jalan untuk magnet tanpa internet
        const a = cellIdx(box.s, box.w), b = cellIdx(box.n, box.e), out = [];
        for (let iy = a[0]; iy <= b[0]; iy++) for (let ix = a[1]; ix <= b[1]; ix++) {
            const m = idx.get(ckey(iy, ix));
            if (!m || m.d < 2) return [];          // hanya bila data LENGKAP tersedia
            const buf = await getCell(ckey(iy, ix)); if (!buf) return [];
            decodeWays(buf).forEach(w => {
                const c = []; let inside = false;
                for (let i = 0; i < w.n; i++) { const p = [w.a[w.off + i * 2] / 1e6, w.a[w.off + i * 2 + 1] / 1e6]; c.push(p); if (p[0] >= box.s && p[0] <= box.n && p[1] >= box.w && p[1] <= box.e) inside = true; }
                if (inside) out.push(c);
            });
        }
        return out;
    }
    function pickRegionKeys(r) {
        const c = regionCells(r), out = [];
        for (let iy = c.iy0; iy <= c.iy1; iy++) for (let ix = c.ix0; ix <= c.ix1; ix++) { const k = ckey(iy, ix); if (idx.has(k)) out.push(k); }
        return out;
    }
    async function exportRegion(r) {
        const keys = pickRegionKeys(r);
        if (!keys.length) { toast('Belum ada data jalan untuk wilayah ini.'); return; }
        toast('Menyiapkan file… (' + keys.length + ' sel)');
        const parts = [], metaCells = [];
        for (const k of keys) {
            const buf = await getCell(k); if (!buf) continue;
            const m = idx.get(k);
            metaCells.push([k, m.d, m.n, buf.byteLength]);
            parts.push(buf);
        }
        const meta = new TextEncoder().encode(JSON.stringify({ v: 1, region: r.id, cell: CELL, cells: metaCells, made: Date.now() }));
        const head = new Uint8Array(9 + meta.length);
        head.set([78, 84, 82, 68, 49]);   // NTRD1
        new DataView(head.buffer).setUint32(5, meta.length, true);
        head.set(meta, 9);
        const blob = new Blob([head, ...parts], { type: 'application/octet-stream' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = 'jalan_' + r.id + '.ntroad';
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 60000);
        toast('💾 File jalan_' + r.id + '.ntroad (' + fmtMB(blob.size) + ') dibuat.');
    }
    async function importFile(file) {
        if (!file) return;
        try {
            const head = new Uint8Array(await file.slice(0, 9).arrayBuffer());
            const isNt = head[0] === 78 && head[1] === 84 && head[2] === 82 && head[3] === 68 && head[4] === 49;
            if (isNt) {
                const mlen = new DataView(head.buffer).getUint32(5, true);
                const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(await file.slice(9, 9 + mlen).arrayBuffer())));
                let off = 9 + mlen, n = 0, buf = [];
                const cells = meta.cells || [];
                for (let i = 0; i < cells.length; i++) {
                    const [k, d, cnt, len] = cells[i];
                    const old = idx.get(k);
                    if (!(old && old.d > d)) buf.push({ k, d, n: cnt, buf: await file.slice(off, off + len).arrayBuffer() });
                    off += len; n++;
                    if (buf.length >= 40) { await putCells(buf); buf = []; setImportMsg('Memuat… ' + Math.round(100 * n / cells.length) + '%'); }
                }
                if (buf.length) await putCells(buf);
                toast('✅ ' + cells.length + ' sel jalan dimuat dari file.');
            } else {
                setImportMsg('Membaca JSON…');
                const data = JSON.parse(await file.text());
                if (!data || !Array.isArray(data.elements)) throw new Error('Bukan file jalan (JSON Overpass harus punya "elements").');
                const cells = new Map();
                let cnt = 0;
                data.elements.forEach(el => {
                    if (el.type && el.type !== 'way') return;
                    const w = parseWay(el); if (!w) return; cnt++;
                    const hit = new Set();
                    w.pts.forEach(p => { const c = cellIdx(p[0], p[1]); hit.add(ckey(c[0], c[1])); });
                    hit.forEach(k => { let a = cells.get(k); if (!a) cells.set(k, a = []); a.push(w); });
                });
                const list = [];
                cells.forEach((ways, k) => { const old = idx.get(k); if (!old || old.n <= ways.length) list.push({ k, d: 3, n: ways.length, buf: encodeWays(ways) }); });
                for (let i = 0; i < list.length; i += 40) await putCells(list.slice(i, i + 40));
                toast('✅ ' + cnt + ' jalan dari JSON dimuat (' + list.length + ' sel).');
            }
        } catch (e) { toast('❌ Gagal memuat file: ' + (e && e.message || e)); }
        setImportMsg('');
        ui();
    }
    function setImportMsg(t) { const el = document.getElementById('rp-import-msg'); if (el) el.textContent = t; }

    // ------------------------------------------------------------------ UI
    function mode() { try { return localStorage.getItem('nt_rp_mode') || 'osrm'; } catch (e) { return 'osrm'; } }
    function setMode(m) { try { localStorage.setItem('nt_rp_mode', m); } catch (e) { } toast(m === 'local' ? 'Rute memakai data lokal dulu bila area tersedia.' : 'Rute memakai OSRM dulu, data lokal sebagai cadangan.'); ui(); }
    function openPanel() { build(); document.getElementById('rp-modal').style.display = 'flex'; ui(); refreshQuota(); }
    function hide() { const m = document.getElementById('rp-modal'); if (m) m.style.display = 'none'; ui(); }
    let quotaTxt = '';
    async function refreshQuota() {
        try { if (navigator.storage && navigator.storage.estimate) { const e = await navigator.storage.estimate(); quotaTxt = 'Penyimpanan perangkat terpakai ' + fmtMB(e.usage || 0) + (e.quota ? ' dari ± ' + fmtMB(e.quota) : ''); ui(); } } catch (e) { }
    }
    function build() {
        if (document.getElementById('rp-modal')) return;
        const m = document.createElement('div'); m.id = 'rp-modal'; m.className = 'modal-overlay'; m.style.zIndex = 10030;
        m.innerHTML = `<div class="modal-box" style="max-width:520px;">
          <div class="modal-header"><strong style="font-size:14px;color:#38bdf8;">🛣️ Jalan Offline</strong>
            <span><button class="secondary" style="padding:3px 8px;" onclick="RoadPack.hide()" title="Tutup panel, unduhan tetap jalan">➖ Sembunyikan</button></span></div>
          <div style="font-size:11px;color:#94a3b8;line-height:1.5;margin-bottom:8px;">Simpan data jalan di perangkat supaya rute bus tidak bergantung pada server. Unduhan berjalan di latar belakang — tekan <b>Sembunyikan</b> lalu lanjut bermain. Unduhan berhenti sementara bila aplikasi ditutup/di latar belakang dan bisa dilanjutkan.</div>
          <div id="rp-job"></div>
          <div id="rp-list"></div>
          <div style="margin-top:10px;border-top:1px solid #334155;padding-top:8px;">
            <div style="font-size:12px;font-weight:700;color:#e2e8f0;margin-bottom:4px;">📥 Muat dari file</div>
            <input type="file" id="rp-file" accept=".ntroad,.json,application/json,application/octet-stream" style="font-size:11px;max-width:100%;">
            <div id="rp-import-msg" style="font-size:11px;color:#facc15;margin-top:3px;"></div>
            <div style="font-size:10px;color:#64748b;margin-top:2px;">Menerima file .ntroad (dari tombol “Simpan ke file”) atau JSON hasil Overpass.</div>
          </div>
          <div style="margin-top:10px;border-top:1px solid #334155;padding-top:8px;">
            <div style="font-size:12px;font-weight:700;color:#e2e8f0;margin-bottom:4px;">Sumber rute bus</div>
            <label style="display:block;font-size:11px;color:#cbd5e1;"><input type="radio" name="rp-mode" value="osrm"> OSRM dulu, data lokal sebagai cadangan (default)</label>
            <label style="display:block;font-size:11px;color:#cbd5e1;"><input type="radio" name="rp-mode" value="local"> Data lokal dulu bila area tersedia (hemat kuota, bisa offline)</label>
          </div>
          <div id="rp-quota" style="font-size:10px;color:#64748b;margin-top:8px;"></div>
        </div>`;
        document.body.appendChild(m);
        m.querySelector('#rp-file').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; importFile(f); });
        m.querySelectorAll('input[name=rp-mode]').forEach(r => r.addEventListener('change', () => setMode(r.value)));
        const chip = document.createElement('div'); chip.id = 'rp-chip';
        chip.style.cssText = 'position:fixed;left:8px;bottom:205px;z-index:10020;display:none;background:#0f172a;border:1px solid #38bdf8;color:#e2e8f0;font-size:11px;padding:6px 10px;border-radius:16px;box-shadow:0 4px 14px rgba(0,0,0,.6);cursor:pointer;max-width:70vw;';
        chip.onclick = openPanel;
        document.body.appendChild(chip);
    }
    function ui() {
        const modal = document.getElementById('rp-modal');
        const chip = document.getElementById('rp-chip');
        if (chip) {
            const open = modal && modal.style.display === 'flex';
            if (job.running && !open) {
                const pct = job.total ? Math.round(100 * job.done / job.total) : 0;
                chip.style.display = 'block';
                chip.innerHTML = '🛣️ ' + (job.region ? job.region.name : '') + ' ' + pct + '%' + (job.paused ? ' ⏸' : '') + (job.msg ? '<br><span style="color:#facc15;font-size:10px;">' + job.msg + '</span>' : '');
            } else chip.style.display = 'none';
        }
        if (!modal || modal.style.display !== 'flex') return;
        const jobEl = document.getElementById('rp-job');
        if (job.running) {
            const pct = job.total ? Math.round(100 * job.done / job.total) : 0;
            jobEl.innerHTML = `<div style="background:#0f172a;border:1px solid #38bdf8;border-radius:8px;padding:8px;margin-bottom:8px;">
              <div style="font-size:12px;color:#e2e8f0;"><b>${job.region.name}</b> — ${job.detail === 1 ? 'Jalan utama' : 'Jalan lengkap'} · ${job.done}/${job.total} blok (${pct}%)${job.failed ? ' · <span style="color:#f87171;">' + job.failed + ' gagal</span>' : ''}</div>
              <div class="cond-bar-bg"><div class="cond-bar-fill" style="width:${pct}%;background:#38bdf8;"></div></div>
              <div style="font-size:10px;color:#facc15;min-height:12px;">${job.msg || ''}</div>
              <div style="margin-top:4px;display:flex;gap:6px;">
                <button class="secondary" style="padding:3px 8px;" onclick="RoadPack.pause()">${job.paused ? '▶ Lanjut' : '⏸ Jeda'}</button>
                <button class="danger" style="padding:3px 8px;" onclick="RoadPack.stop()">⏹ Batalkan</button>
                <button style="padding:3px 8px;" onclick="RoadPack.hide()">➖ Sembunyikan</button></div></div>`;
        } else {
            let resume = null;
            try { resume = JSON.parse(localStorage.getItem(JOB_KEY) || 'null'); } catch (e) { }
            const pr = resume && PRESETS.find(p => p.id === resume.id);
            jobEl.innerHTML = pr ? `<div style="background:#1e293b;border:1px solid #facc15;border-radius:8px;padding:6px 8px;margin-bottom:8px;font-size:11px;color:#facc15;">Unduhan ${pr.name} sempat terhenti. <button style="padding:2px 8px;" onclick="RoadPack.download('${pr.id}',${resume.detail})">▶ Lanjutkan</button></div>` : '';
        }
        const list = document.getElementById('rp-list');
        list.innerHTML = PRESETS.map(r => {
            const s = regionStats(r), p1 = Math.round(100 * s.d1 / s.total), p2 = Math.round(100 * s.d2 / s.total);
            const busy = job.running;
            return `<div style="background:#131b2e;border:1px solid #334155;border-radius:8px;padding:7px 8px;margin-bottom:6px;">
              <div style="display:flex;justify-content:space-between;gap:6px;"><b style="font-size:12px;color:#e2e8f0;">${r.name}</b><span style="font-size:10px;color:#94a3b8;">${s.total} sel · ${s.bytes ? fmtMB(s.bytes) : 'kosong'}</span></div>
              <div style="font-size:10px;color:#94a3b8;margin:2px 0;">Utama ${p1 >= 100 ? '✅' : p1 + '%'} · Lengkap ${p2 >= 100 ? '✅' : p2 + '%'}</div>
              <div style="display:flex;flex-wrap:wrap;gap:4px;">
                <button class="secondary" style="padding:3px 7px;font-size:11px;" ${busy ? 'disabled' : ''} onclick="RoadPack.download('${r.id}',1)">⬇ Utama</button>
                <button class="secondary" style="padding:3px 7px;font-size:11px;" ${busy ? 'disabled' : ''} onclick="RoadPack.download('${r.id}',2)">⬇ Lengkap</button>
                <button class="secondary" style="padding:3px 7px;font-size:11px;" ${s.bytes ? '' : 'disabled'} onclick="RoadPack.exportRegion('${r.id}')">💾 Simpan ke file</button>
                <button class="danger" style="padding:3px 7px;font-size:11px;" ${s.bytes && !busy ? '' : 'disabled'} onclick="RoadPack.remove('${r.id}')">🗑</button></div></div>`;
        }).join('') + `<div style="font-size:10px;color:#64748b;">Utama = jalan arteri/kolektor (kecil &amp; cepat). Lengkap = ditambah jalan lingkungan (besar, lama; Jabodetabek bisa puluhan MB).</div>`;
        document.querySelectorAll('input[name=rp-mode]').forEach(r => r.checked = r.value === mode());
        const q = document.getElementById('rp-quota'); if (q) q.textContent = quotaTxt;
    }

    // ------------------------------------------------------------------ API
    const byId = (id) => PRESETS.find(p => p.id === id);
    function download(id, detail) {
        const r = byId(id); if (!r) return;
        if (!(navigator.onLine !== false)) { toast('Tidak ada internet untuk mengunduh.'); return; }
        runJob(r, detail || 1);
        setTimeout(ui, 50);
    }
    function pause() { job.paused = !job.paused; job.msg = job.paused ? 'Dijeda' : ''; ui(); }
    function stop() { if (!confirm('Batalkan unduhan? Data yang sudah masuk tetap tersimpan.')) return; job.cancel = true; job.paused = false; ui(); }
    async function remove(id) {
        const r = byId(id); if (!r || !confirm('Hapus data jalan ' + r.name + ' dari perangkat?')) return;
        await delCells(pickRegionKeys(r)); ui(); refreshQuota();
    }

    g.RoadPack = {
        openPanel, hide, download, pause, stop, remove, exportRegion: (id) => exportRegion(byId(id)),
        importFile, leg, covers, waysIn, mode, setMode, job, PRESETS,
        _idx: idx, _putCells: putCells, _encode: encodeWays, _parseWay: parseWay, _ready: null
    };
    g.RoadPack._ready = loadIdx().then(() => {
        try { if (localStorage.getItem(JOB_KEY)) setTimeout(() => { build(); const c = document.getElementById('rp-chip'); if (c) { c.style.display = 'block'; c.innerHTML = '🛣️ Unduhan jalan terhenti — ketuk untuk lanjut'; } }, 1500); } catch (e) { }
    });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) ui(); });
})(window);
