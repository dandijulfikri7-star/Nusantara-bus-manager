/* ===========================================================================
   Fase 2ao — Bangun Jalan Baru + pencari rute bus yang tidak terlalu bergantung pada satu server

   A. Jalan buatan pemain (dua arah / satu arah) di atas peta. Rute bus otomatis memakainya
      bila lebih pendek (mis. putar balik Terminal Pulogadung -> Pasar Pulogadung).
   B. Pencari rute (OSRM) lebih tangguh:
      - server cadangan (router.project-osrm.org -> routing.openstreetmap.de)
      - cache per ruas di IndexedDB (rute yang sama tidak diminta ulang; tetap jalan saat offline)
      - satu ruas gagal tidak lagi membuat SELURUH rute jadi garis lurus (dicoba per ruas)
      - peringatan bila ada ruas yang terpaksa garis lurus
   =========================================================================== */
(function (g) {
    'use strict';

    // ------------------------------------------------------------------ util
    const R_EARTH = 6371;
    function hav(a, b) {
        const rad = Math.PI / 180, dLat = (b[0] - a[0]) * rad, dLng = (b[1] - a[1]) * rad;
        const s = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLng / 2) ** 2;
        return 2 * R_EARTH * Math.asin(Math.min(1, Math.sqrt(s)));
    }
    function pathKm(c) { let s = 0; for (let i = 0; i < c.length - 1; i++) s += hav(c[i], c[i + 1]); return s; }
    const r5 = (n) => Math.round(n * 1e5) / 1e5;
    const ptKey = (p) => r5(p[0]) + ',' + r5(p[1]);
    function toast(m) { try { showToast(m); } catch (e) { console.log(m); } }
    function rp(n) { try { return formatJtOrM(n); } catch (e) { return 'Rp ' + Math.round(n).toLocaleString('id-ID'); } }

    // ============================================================ B. OSRM tangguh
    const HOSTS = [
        'https://router.project-osrm.org/route/v1/driving',
        'https://routing.openstreetmap.de/routed-car/route/v1/driving'
    ];
    const TTL = 60 * 86400000, MAX_CACHE = 1500;
    const mem = new Map();                       // key -> {d, c}
    let _db = null;
    function db() {
        if (_db) return _db;
        _db = new Promise((res, rej) => {
            try {
                const r = indexedDB.open('nt_osrm_cache', 1);
                r.onupgradeneeded = () => r.result.createObjectStore('leg');
                r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
            } catch (e) { rej(e); }
        });
        return _db;
    }
    async function idbGet(k) { try { const d = await db(); return await new Promise(res => { const q = d.transaction('leg').objectStore('leg').get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(null); }); } catch (e) { return null; } }
    async function idbPut(items) {
        try {
            const d = await db();
            await new Promise(res => { const t = d.transaction('leg', 'readwrite'); const s = t.objectStore('leg'); items.forEach(([k, v]) => s.put(v, k)); t.oncomplete = res; t.onerror = res; t.onabort = res; });
        } catch (e) { }
    }
    let putCount = 0;
    async function idbPrune() {
        try {
            const d = await db();
            const all = await new Promise(res => { const out = []; const c = d.transaction('leg').objectStore('leg').openCursor(); c.onsuccess = () => { const cur = c.result; if (cur) { out.push([cur.key, (cur.value && cur.value.t) || 0]); cur.continue(); } else res(out); }; c.onerror = () => res(out); });
            if (all.length <= MAX_CACHE) return;
            all.sort((a, b) => a[1] - b[1]);
            const t = d.transaction('leg', 'readwrite');
            all.slice(0, all.length - MAX_CACHE).forEach(([k]) => t.objectStore('leg').delete(k));
        } catch (e) { }
    }
    const legKey = (a, b) => ptKey(a) + '>' + ptKey(b);
    async function cacheGet(a, b) {
        const k = legKey(a, b);
        if (mem.has(k)) return mem.get(k);
        const v = await idbGet(k);
        if (v && v.c && v.c.length >= 2 && Date.now() - (v.t || 0) < TTL) { const o = { d: v.d, c: v.c }; mem.set(k, o); return o; }
        return null;
    }
    function cacheStore(legs, pts) {
        const items = [];
        legs.forEach((l, i) => {
            if (!l || l.approx || l.local) return;
            const k = legKey(pts[i], pts[i + 1]);
            const o = { d: l.d, c: l.c };
            mem.set(k, o);
            items.push([k, { t: Date.now(), d: l.d, c: l.c.map(p => [r5(p[0]), r5(p[1])]) }]);
        });
        if (items.length) { idbPut(items); if (++putCount % 40 === 0) idbPrune(); }
        if (mem.size > 4000) { const it = mem.keys(); for (let i = 0; i < 1000; i++) mem.delete(it.next().value); }
    }
    function straightLeg(a, b) { return { d: Math.max(0.01, hav(a, b) * 1.25), c: [a, b], approx: true }; }

    // satu permintaan OSRM berisi N titik -> N-1 ruas (geometri tiap ruas dari steps)
    async function osrmRequest(pts) {
        const cs = pts.map(p => p[1] + ',' + p[0]).join(';');
        let lastErr = null;
        for (const host of HOSTS) {
            try {
                const res = await fetch(`${host}/${cs}?overview=false&steps=true&geometries=geojson`);
                const data = await res.json();
                if (data.code === 'Ok' && data.routes && data.routes[0] && data.routes[0].legs && data.routes[0].legs.length === pts.length - 1) {
                    return data.routes[0].legs.map(leg => {
                        const c = [];
                        (leg.steps || []).forEach(st => (st.geometry && st.geometry.coordinates || []).forEach(q => {
                            const p = [q[1], q[0]]; const last = c[c.length - 1];
                            if (!last || last[0] !== p[0] || last[1] !== p[1]) c.push(p);
                        }));
                        return { d: leg.distance / 1000, c };
                    }).map((l, i) => (l.c.length >= 2 ? l : straightLeg(pts[i], pts[i + 1])));
                }
                lastErr = data.code || 'bad';
                if (data.code === 'NoRoute' || data.code === 'NoSegment' || data.code === 'InvalidQuery') return { fail: lastErr };   // deterministik: server lain sama saja
            } catch (e) { lastErr = e; }
        }
        return { fail: lastErr || 'unreachable' };
    }
    function rpMode() { try { return g.RoadPack ? g.RoadPack.mode() : 'osrm'; } catch (e) { return 'osrm'; } }
    async function localOne(a, b) {
        try { const rp = g.RoadPack; if (rp && rp.covers(a, b)) return await rp.leg(a, b); } catch (e) { }
        return null;
    }
    async function getLegs(pts) {
        const n = pts.length - 1, legs = new Array(n);
        if (rpMode() === 'local') {
            const L = [];
            for (let i = 0; i < n; i++) { const l = await localOne(pts[i], pts[i + 1]); if (!l) break; L.push(l); }
            if (L.length === n) return L;
        }
        let missing = 0;
        for (let i = 0; i < n; i++) { legs[i] = await cacheGet(pts[i], pts[i + 1]); if (!legs[i]) missing++; }
        if (!missing) return legs;
        const whole = await osrmRequest(pts);
        if (Array.isArray(whole)) { cacheStore(whole, pts); return whole; }
        // seluruh permintaan gagal: coba per ruas yang belum ada, supaya satu ruas buruk tidak merusak semuanya
        if (n > 1 || whole.fail) {
            for (let i = 0; i < n; i++) {
                if (legs[i]) continue;
                const one = n === 1 ? whole : await osrmRequest([pts[i], pts[i + 1]]);
                if (Array.isArray(one)) { legs[i] = one[0]; cacheStore(one, [pts[i], pts[i + 1]]); }
                else legs[i] = (await localOne(pts[i], pts[i + 1])) || straightLeg(pts[i], pts[i + 1]);
            }
        } else legs[0] = (await localOne(pts[0], pts[1])) || straightLeg(pts[0], pts[1]);
        return legs;
    }
    let lastWarn = 0;
    function warnApprox(count) {
        if (Date.now() - lastWarn < 20000) return;
        lastWarn = Date.now();
        toast('⚠️ ' + count + ' ruas rute memakai garis lurus karena server rute tidak terjangkau / jalan tidak ditemukan. Gunakan "Hitung ulang rute" saat sinyal baik.');
    }

    // ============================================================ A. Jalan buatan pemain
    let roads = [];                  // {id,name,coords,oneWay,lenKm,cost}
    let layer = null, layerMap = null;
    const COST_PER_KM = () => Math.max(1500000, Math.round(getEffectiveElevBaseCostPerKm(0) * 0.6 / 250000) * 250000);
    const MAINT_PER_KM = 20000;
    const SNAP_M = 25;

    function ensureLayer() {
        if (typeof map === 'undefined' || !map) return null;
        if (layer && layerMap === map) return layer;
        layer = L.layerGroup().addTo(map); layerMap = map;
        return layer;
    }
    function dot(p, fill, size) {   // pustaka peta ringan tidak punya circleMarker: pakai divIcon
        const px = size || 12;
        return L.marker(p, { interactive: false, icon: L.divIcon({ className: '', iconSize: [px, px], iconAnchor: [px / 2, px / 2], html: `<div style="width:${px}px;height:${px}px;border-radius:50%;background:${fill};border:2px solid #0f172a;box-sizing:border-box"></div>` }) });
    }
    function bearing(a, b) { const rad = Math.PI / 180; return Math.atan2((b[1] - a[1]) * Math.cos(a[0] * rad), b[0] - a[0]) / rad; }
    function arrowAt(coords, targetKm) {   // titik & arah pada jarak tertentu
        let acc = 0;
        for (let i = 0; i < coords.length - 1; i++) {
            const d = hav(coords[i], coords[i + 1]);
            if (acc + d >= targetKm) { const f = d ? (targetKm - acc) / d : 0; return { p: [coords[i][0] + (coords[i + 1][0] - coords[i][0]) * f, coords[i][1] + (coords[i + 1][1] - coords[i][1]) * f], b: bearing(coords[i], coords[i + 1]) }; }
            acc += d;
        }
        return null;
    }
    function drawRoad(r) {
        const lg = ensureLayer(); if (!lg) return;
        (r._l || []).forEach(l => { try { lg.removeLayer(l); } catch (e) { } });
        r._l = [];
        const base = L.polyline(r.coords, { color: '#334155', weight: 8, opacity: 0.96, interactive: false, lineCap: 'round', lineJoin: 'round' }).addTo(lg);
        const mid = L.polyline(r.coords, { color: '#fde68a', weight: 1.6, opacity: 0.95, dashArray: '6 8', interactive: false }).addTo(lg);
        r._l.push(base, mid);
        if (r.oneWay) {
            const step = Math.max(0.08, Math.min(0.25, r.lenKm / 6));
            for (let km = step / 2; km < r.lenKm; km += step) {
                const a = arrowAt(r.coords, km); if (!a) continue;
                const mk = L.marker(a.p, { interactive: false, icon: L.divIcon({ className: '', iconSize: [16, 16], iconAnchor: [8, 8], html: `<div style="width:16px;height:16px;line-height:16px;text-align:center;font-size:13px;color:#fde68a;text-shadow:0 0 2px #000,0 0 3px #000;transform:rotate(${(a.b - 90).toFixed(0)}deg)">➤</div>` }) }).addTo(lg);
                r._l.push(mk);
            }
        }
        [r.coords[0], r.coords[r.coords.length - 1]].forEach((p, i) => {
            r._l.push(dot(p, i === 0 && r.oneWay ? '#22c55e' : '#e2e8f0', 11).addTo(lg));
        });
    }
    function redrawAll() { ensureLayer(); if (layer) { layer.clearLayers(); roads.forEach(r => { r._l = []; drawRoad(r); }); } }
    function clearRoads() { try { if (layer) layer.clearLayers(); } catch (e) { } roads = []; }
    g.customRoadsDailyUpkeep = function () {
        try { const km = roads.reduce((s, r) => s + r.lenKm, 0); return Math.round(km * MAINT_PER_KM * getModeConfig().opexMult); } catch (e) { return 0; }
    };

    // ---------- gambar (ketuk-ketuk seperti jalur kereta, dengan magnet ke jalan asli & jalan buatan) ----------
    let tool = null;      // {pts, snaps, oneWay, magnet, layers}
    let ways = [], wayLayer = null, wayState = '', waySeq = 0, wayBox = null, dragAt = 0;
    const MAGNET_PX = 26;
    const HW = 'motorway|motorway_link|trunk|trunk_link|primary|primary_link|secondary|secondary_link|tertiary|tertiary_link|unclassified|residential|living_street|service|road|busway';
    function otherModeActive() {
        const s = gameState || {};
        return !!(s.isBulldozeMode || s.isBuildingRoute || s.isRailBuilderActive || s.isBuildingRail || s.airSeaTool || s.isPlacingDepot || s.placingRailInfraMode);
    }
    // muat SEMUA kelas jalan di layar: dari Jalan Offline bila ada, kalau tidak dari server
    async function loadWays(force) {
        if (!tool || !map) return;
        if (map.getZoom() < 15) { wayState = 'zoom'; updateBar(); return; }
        const b = map.getBounds(), box = { s: b.getSouth(), w: b.getWest(), n: b.getNorth(), e: b.getEast() };
        if (!force && wayBox && box.s >= wayBox.s && box.n <= wayBox.n && box.w >= wayBox.w && box.e <= wayBox.e) { if (wayState === 'zoom') { wayState = 'ok'; updateBar(); } return; }
        const py = (box.n - box.s) * 0.3, px = (box.e - box.w) * 0.3;
        const big = { s: box.s - py, w: box.w - px, n: box.n + py, e: box.e + px };
        const seq = ++waySeq; wayState = 'load'; updateBar();
        let list = [];
        try { if (g.RoadPack) list = await g.RoadPack.waysIn(big); } catch (e) { }
        if (!list.length) {
            const q = `[out:json][timeout:20];way["highway"~"^(${HW})$"](${[big.s, big.w, big.n, big.e].map(v => v.toFixed(5)).join(',')});out geom qt;`;
            for (const ep of ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter']) {
                try {
                    const ac = new AbortController(), to = setTimeout(() => ac.abort(), 20000);
                    const res = await g.ntOverpass(ep, q, ac.signal, 20000);
                    const data = res.ok ? await res.json() : null; clearTimeout(to);
                    if (data && data.elements) { list = data.elements.filter(x => x.geometry).map(x => x.geometry.map(p => [p.lat, p.lon])); break; }
                } catch (e) { }
                if (!tool || seq !== waySeq) return;
            }
        }
        if (!tool || seq !== waySeq) return;
        if (!list.length) { wayState = 'fail'; updateBar(); return; }
        ways = list; wayBox = big; wayState = 'ok';
        const lg = ensureLayer(); if (wayLayer) wayLayer.forEach(l => lg.removeLayer(l));
        wayLayer = ways.map(c => L.polyline(c, { color: '#38bdf8', weight: 3, opacity: 0.55, interactive: false }).addTo(lg));
        drawDraft();
    }
    function clearWays() { waySeq++; try { (wayLayer || []).forEach(l => layer.removeLayer(l)); } catch (e) { } wayLayer = null; ways = []; wayBox = null; wayState = ''; }
    // magnet: 1) titik/ujung jalan buatan  2) badan jalan buatan  3) jalan asli (simpul, lalu badan ruas)
    function snapPoint(p) {
        if (!tool || !tool.magnet || !map) return { p, snapped: false };
        const P = map.latLngToLayerPoint(L.latLng(p[0], p[1]));
        const px = (q) => { const Q = map.latLngToLayerPoint(L.latLng(q[0], q[1])); return Math.hypot(Q.x - P.x, Q.y - P.y); };
        const search = (lines, label, vertexPx) => {
            let v = null, s = null;
            lines.forEach(c => {
                c.forEach(q => { const d = px(q); if (d <= vertexPx && (!v || d < v.d)) v = { d, p: q }; });
                for (let i = 0; i < c.length - 1; i++) { const h = project(p, c[i], c[i + 1]); const d = px(h.q); if (d <= MAGNET_PX && (!s || d < s.d)) s = { d, p: h.q }; }
            });
            const hit = v || s;
            return hit ? { p: [hit.p[0], hit.p[1]], snapped: true, to: label, d: hit.d } : null;
        };
        const own = search(roads.map(r => r.coords), 'jalan buatan', 20);
        const real = search(ways, 'jalan asli', 16);
        if (own && (!real || own.d <= real.d + 8)) return own;
        return real || { p, snapped: false };
    }
    function toolStats() {
        const km = pathKm(tool ? tool.pts : []);
        return { km, cost: Math.round(km * COST_PER_KM()) };
    }
    function drawDraft() {
        const lg = ensureLayer(); if (!lg || !tool) return;
        (tool.layers || []).forEach(l => { try { lg.removeLayer(l); } catch (e) { } });
        tool.layers = [];
        if (tool.pts.length >= 2) tool.layers.push(L.polyline(tool.pts, { color: '#f59e0b', weight: 7, opacity: 0.95, interactive: false }).addTo(lg));
        tool.pts.forEach((p, i) => {
            const c = tool.snaps[i] ? '#22c55e' : '#f97316';
            const h = L.marker(p, { draggable: true, zIndexOffset: 1200, icon: L.divIcon({ className: 'jb-handle', iconSize: [30, 30], iconAnchor: [15, 15], html: `<div style="width:30px;height:30px;display:flex;align-items:center;justify-content:center"><div style="width:16px;height:16px;border-radius:50%;background:${c};border:3px solid #fff;box-shadow:0 0 4px #000a"></div></div>` }) }).addTo(lg);
            h.on('dragend', () => {
                if (!tool) return;
                dragAt = Date.now();
                const q = h.getLatLng(), s = snapPoint([q.lat, q.lng]);
                tool.pts[i] = s.p; tool.snaps[i] = s.snapped; drawDraft();
            });
            tool.layers.push(h);
        });
        updateBar();
    }
    function updateBar() {
        const bar = document.getElementById('jb-bar'); if (!bar) return;
        if (!tool) { bar.style.display = 'none'; return; }
        const s = toolStats(), n = tool.pts.length;
        const info = { load: '⏳ Memuat jalan asli…', zoom: '🔍 Perbesar peta supaya bisa nempel ke jalan asli.', fail: '⚠️ Jalan asli gagal dimuat. Ketuk 🔄.', ok: '🧲 Ketuk dekat garis biru untuk menyambung.' }[wayState] || '';
        const big = 'padding:9px 12px;font-size:15px;min-width:44px;';
        bar.style.display = 'block';
        bar.innerHTML = `<div style="font-weight:700;color:#fde68a;">🛣️ ${n} titik • ${s.km.toFixed(2)} km • ${rp(s.cost)}</div>
            <div style="font-size:11px;color:#cbd5e1;">${info}</div>
            <div style="display:flex;gap:6px;margin-top:6px;">
                <button class="secondary" style="${big}font-size:11px" onclick="JB.oneWay()">${tool.oneWay ? '➤ Satu arah' : '↔ Dua arah'}</button>
                <button class="secondary" style="${big}font-size:11px" onclick="JB.magnet()">🧲 ${tool.magnet ? 'ON' : 'OFF'}</button>
                <button class="secondary" style="${big}" onclick="JB.reload()">🔄</button>
            </div>
            <div style="display:flex;gap:8px;margin-top:6px;justify-content:center;">
                <button class="success" style="${big}flex:1" onclick="JB.finish()" ${n < 2 ? 'disabled' : ''}>✓</button>
                <button class="secondary" style="${big}flex:1" onclick="JB.undo()">↩</button>
                <button class="danger" style="${big}flex:1" onclick="JB.cancel()">✕</button>
            </div>`;
    }
    function ensureBar() {
        if (document.getElementById('jb-bar')) return;
        const b = document.createElement('div'); b.id = 'jb-bar';
        b.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(env(safe-area-inset-bottom,0px) + 90px);z-index:10020;background:rgba(15,23,42,.96);border:1px solid #f59e0b;border-radius:12px;padding:8px 10px;width:min(300px,92vw);display:none;box-shadow:0 6px 20px rgba(0,0,0,.5);font-size:12px;color:#e2e8f0;';
        document.body.appendChild(b);
    }
    function onMapClick(e) {
        if (!tool || Date.now() - dragAt < 400) return;
        if (otherModeActive()) { cancel(true); return; }
        const s = snapPoint([e.latlng.lat, e.latlng.lng]);
        tool.pts.push(s.p); tool.snaps.push(s.snapped);
        drawDraft();
        if (s.snapped) toast('🧲 Menempel ke ' + s.to);
    }
    function hookMap() {
        if (typeof map === 'undefined' || !map || map.__jbHook) return;
        map.__jbHook = true;
        map.on('click', onMapClick);
        map.on('moveend', () => { if (tool) loadWays(); });
    }
    function start(oneWay) {
        if (typeof gameState === 'undefined' || !gameState || !gameState.region) { toast('Mulai permainan dulu.'); return; }
        if (otherModeActive()) { toast('Selesaikan / batalkan mode bangun lain dulu.'); return; }
        ensureBar(); hookMap(); ensureLayer();
        tool = { pts: [], snaps: [], oneWay: !!oneWay, magnet: true, layers: [] };
        try { if (window.innerWidth <= 768 && typeof setPanelViewMode === 'function') setPanelViewMode('DOCK'); } catch (e) { }
        if (g.ntSyncDrawMode) g.ntSyncDrawMode();
        drawDraft(); loadWays(true);
        renderCard();
    }
    function undo() { if (!tool) return; tool.pts.pop(); tool.snaps.pop(); drawDraft(); }
    function endTool() {
        (tool.layers || []).forEach(l => { try { layer.removeLayer(l); } catch (e) { } });
        tool = null; clearWays(); updateBar();
        if (g.ntSyncDrawMode) g.ntSyncDrawMode();
    }
    function cancel(silent) {
        if (!tool) return;
        endTool();
        if (!silent) toast('Gambar jalan dibatalkan.');
        renderCard();
    }
    function finish() {
        if (!tool || tool.pts.length < 2) { toast('Minimal 2 titik.'); return; }
        const s = toolStats();
        if (s.km < 0.02) { toast('Jalan terlalu pendek.'); return; }
        if (gameState.money < s.cost) { toast('💸 Kas tidak cukup. Butuh ' + rp(s.cost) + '.'); return; }
        const name = (document.getElementById('jb-name') || {}).value || ('Jalan ' + (roads.length + 1));
        gameState.money -= s.cost;
        try { gameState.financeToday.infraExpense += s.cost; } catch (e) { }
        const r = { id: 'jln_' + Date.now() + Math.floor(Math.random() * 900), name: name.trim() || ('Jalan ' + (roads.length + 1)), coords: tool.pts.map(p => [p[0], p[1]]), oneWay: tool.oneWay, lenKm: s.km, cost: s.cost };
        endTool();
        roads.push(r); drawRoad(r);
        try { updateHUD(); } catch (e) { }
        try { saveGameToLocalStorage(false); } catch (e) { }
        renderCard();
        toast('✅ ' + r.name + ' dibangun (' + s.km.toFixed(2) + ' km, ' + rp(s.cost) + '). Tekan "🔄 Hitung ulang rute bus" agar rute yang ada memakainya.');
    }
    function remove(id) {
        const r = roads.find(x => x.id === id); if (!r) return;
        if (!confirm('Bongkar "' + r.name + '"? Dapat kembali 50% biaya (' + rp(r.cost * 0.5) + ').')) return;
        (r._l || []).forEach(l => { try { layer.removeLayer(l); } catch (e) { } });
        roads = roads.filter(x => x.id !== id);
        gameState.money += Math.round(r.cost * 0.5);
        try { updateHUD(); saveGameToLocalStorage(false); } catch (e) { }
        renderCard();
        toast('🗑️ ' + r.name + ' dibongkar. Hitung ulang rute agar rute yang memakainya mencari jalan lain.');
    }
    function flip(id) {
        const r = roads.find(x => x.id === id); if (!r) return;
        if (!r.oneWay) { r.oneWay = true; } else { r.coords.reverse(); }
        drawRoad(r); try { saveGameToLocalStorage(false); } catch (e) { } renderCard();
    }
    function twoWay(id) { const r = roads.find(x => x.id === id); if (!r) return; r.oneWay = false; drawRoad(r); try { saveGameToLocalStorage(false); } catch (e) { } renderCard(); }
    function focus(id) { const r = roads.find(x => x.id === id); if (r && map) { map.fitBounds(L.latLngBounds(r.coords), { padding: [40, 40] }); try { setPanelViewMode('DOCK'); } catch (e) { } } }

    // ---------- hitung ulang rute bus ----------
    let recalcBusy = false;
    async function recalcAll() {
        if (recalcBusy) return; recalcBusy = true;
        const rs = (gameState.routes || []).filter(r => r.nodes && r.nodes.length >= 2);
        let changed = 0, done = 0;
        toast('🔄 Menghitung ulang ' + rs.length + ' rute bus…');
        for (const r of rs) {
            try {
                const old = parseFloat(r.distanceKm) || 0;
                const { pathCoords, distanceKm } = await fetchOSRMRoadPath(r.nodes);
                r.pathCoords = pathCoords; r.distanceKm = distanceKm.toFixed(1);
                if (Math.abs(distanceKm - old) > 0.05) changed++;
                if (r.polyline) r.polyline.setLatLngs(pathCoords);
                (r.assignedBuses || []).forEach((b, idx) => {
                    b.pathIdx = Math.min(pathCoords.length - 1, Math.floor((idx / Math.max(1, r.assignedBuses.length)) * pathCoords.length));
                    if (b.marker) b.marker.setLatLng(pathCoords[b.pathIdx]);
                });
                done++;
            } catch (e) { console.warn('hitung ulang rute', r && r.name, e); }
        }
        recalcBusy = false;
        try { renderRoutesList(); updateHUD(); saveGameToLocalStorage(false); } catch (e) { }
        toast('✅ ' + done + ' rute dihitung ulang; ' + changed + ' berubah jaraknya.');
    }

    // ---------- kartu di tab Bangun ----------
    function renderCard() {
        const host = document.getElementById('jb-card'); if (!host) return;
        const list = roads.map(r => `<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;padding:5px 0;border-top:1px solid #1e293b;">
            <div style="min-width:0;"><b style="font-size:11.5px;">${r.name}</b><div style="font-size:10px;color:#94a3b8;">${r.lenKm.toFixed(2)} km • ${r.oneWay ? 'satu arah ➤' : 'dua arah ↔'}</div></div>
            <div style="display:flex;gap:4px;flex-shrink:0;">
                <button class="secondary" style="padding:3px 6px;font-size:10.5px;" title="Fokus" onclick="JB.focus('${r.id}')">👁</button>
                <button class="secondary" style="padding:3px 6px;font-size:10.5px;" title="${r.oneWay ? 'Balik arah' : 'Jadikan satu arah'}" onclick="JB.flip('${r.id}')">${r.oneWay ? '🔁' : '➤'}</button>
                ${r.oneWay ? `<button class="secondary" style="padding:3px 6px;font-size:10.5px;" title="Jadikan dua arah" onclick="JB.twoWay('${r.id}')">↔</button>` : ''}
                <button class="danger" style="padding:3px 6px;font-size:10.5px;" onclick="JB.remove('${r.id}')">🗑</button>
            </div></div>`).join('');
        host.innerHTML = `<div style="color:#fde68a;font-weight:700;margin-bottom:4px;">🛣️ Bangun Jalan Baru</div>
            <div style="font-size:10.5px;color:#94a3b8;line-height:1.4;">Buat jalan sendiri (mis. putar balik terminal). Rute bus otomatis memakainya bila lebih pendek. Biaya ±${rp(COST_PER_KM())}/km.</div>
            <input id="jb-name" placeholder="Nama jalan (opsional)" style="margin-top:6px;font-size:11px;" ${tool ? 'disabled' : ''}>
            <div style="display:flex;gap:6px;margin-top:6px;">
                <button style="flex:1;font-size:11px;" onclick="JB.start(false)" ${tool ? 'disabled' : ''}>✏️ Gambar Jalan</button>
            </div>
            <button class="secondary" style="width:100%;margin-top:6px;font-size:11px;" onclick="JB.recalc()">🔄 Hitung ulang rute bus</button>
            ${roads.length ? `<div style="margin-top:8px;font-size:11px;color:#cbd5e1;">Jalan buatan (${roads.length}) • pemeliharaan ${rp(g.customRoadsDailyUpkeep())}/hari</div>${list}` : ''}`;
    }
    function injectCard() {
        const tab = document.getElementById('tab-build');
        if (!tab || document.getElementById('jb-card')) return;
        const c = document.createElement('div'); c.id = 'jb-card'; c.className = 'calc-box';
        c.style.cssText = 'margin:8px 0;padding:10px;border:1px solid #475569;border-radius:10px;background:#0f172a;';
        tab.insertBefore(c, tab.firstChild);
        renderCard();
    }

    // ---------- jaringan jalan buatan (cabang & sambungan antar jalan) ----------
    const WELD_M = 8;    // ujung/titik yang berjarak <= 8 m dari jalan buatan lain dianggap tersambung
    function project(p, a, b) {
        const k = Math.cos(p[0] * Math.PI / 180), vx = (b[1] - a[1]) * k, vy = b[0] - a[0], wx = (p[1] - a[1]) * k, wy = p[0] - a[0];
        const L2 = vx * vx + vy * vy, t = L2 ? Math.max(0, Math.min(1, (wx * vx + wy * vy) / L2)) : 0;
        const q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        return { q, t, m: hav(p, q) * 1000 };
    }
    function buildNet() {
        const lines = roads.map(r => r.coords.map(p => [p[0], p[1]]));
        // sisipkan simpul bersama: titik jalan A yang menempel di tengah ruas jalan B
        lines.forEach((a, ai) => a.forEach((p, pi) => lines.forEach((b, bi) => {
            if (ai === bi) return;
            let best = null;
            for (let i = 0; i < b.length - 1; i++) { const h = project(p, b[i], b[i + 1]); if (h.m <= WELD_M && (!best || h.m < best.m)) best = { m: h.m, i, q: h.q }; }
            if (!best) return;
            if (hav(p, b[best.i]) * 1000 <= WELD_M) a[pi] = b[best.i].slice();
            else if (hav(p, b[best.i + 1]) * 1000 <= WELD_M) a[pi] = b[best.i + 1].slice();
            else { b.splice(best.i + 1, 0, best.q); a[pi] = best.q.slice(); }
        })));
        const nodes = new Map(), ends = new Map();
        const node = (p) => { const k = ptKey(p); if (!nodes.has(k)) nodes.set(k, { k, p, out: [] }); return nodes.get(k); };
        lines.forEach((c, li) => {
            for (let i = 0; i < c.length - 1; i++) {
                const u = node(c[i]), v = node(c[i + 1]); if (u === v) continue;
                const d = hav(c[i], c[i + 1]);
                u.out.push({ to: v, d });
                if (!roads[li].oneWay) v.out.push({ to: u, d });
            }
            [c[0], c[c.length - 1]].forEach(p => ends.set(ptKey(p), node(p)));
        });
        return { ends: [...ends.values()] };
    }
    function netPaths(from) {       // Dijkstra kecil (jalan buatan jumlahnya sedikit)
        const dist = new Map([[from, 0]]), prev = new Map(), open = new Set([from]);
        while (open.size) {
            let u = null; open.forEach(n => { if (!u || dist.get(n) < dist.get(u)) u = n; });
            open.delete(u);
            u.out.forEach(e => { const d = dist.get(u) + e.d; if (!dist.has(e.to) || d < dist.get(e.to)) { dist.set(e.to, d); prev.set(e.to, u); open.add(e.to); } });
        }
        return { dist, path: (n) => { const c = []; for (let x = n; x; x = prev.get(x)) c.unshift(x.p); return c; } };
    }
    // jalan buatan WAJIB dipakai bila kedua ujungnya dekat (<=150 m) jalur ruas yang dilalui
    const WAJIB_M = 150;
    function forceRoads(legs) {
        return legs.map(leg => {
            let c = leg.c, used = false;
            roads.forEach(r => {
                const near = (p) => { let b = null; for (let i = 0; i < c.length - 1; i++) { const h = project(p, c[i], c[i + 1]); if (h.m <= WAJIB_M && (!b || h.m < b.m)) b = { m: h.m, i, q: h.q, at: i + hav(c[i], h.q) / (hav(c[i], c[i + 1]) || 1) }; } return b; };
                let x = near(r.coords[0]), y = near(r.coords[r.coords.length - 1]), road = r.coords;
                if (!x || !y) return;
                if (x.at > y.at) { if (r.oneWay) return; [x, y] = [y, x]; road = r.coords.slice().reverse(); }
                c = [...c.slice(0, x.i + 1), x.q, ...road, y.q, ...c.slice(y.i + 1)]; used = true;
            });
            return used ? { d: pathKm(c), c, via: 'jalan_buatan' } : leg;
        });
    }
    async function routeWithRoads(pts, legs) {
        if (!roads.length) return legs;
        const out = legs.slice(), net = buildNet();
        const trips = net.ends.map(e => ({ e, t: netPaths(e) }));
        for (let i = 0; i < out.length; i++) {
            const a = pts[i], b = pts[i + 1], D = out[i].d;
            const cands = [];
            trips.forEach(({ e, t }) => net.ends.forEach(x => {
                if (x === e || !t.dist.has(x)) return;
                const len = t.dist.get(x), lb = hav(a, e.p) + len + hav(x.p, b);
                if (lb < D * 0.99) cands.push({ e1: e.p, e2: x.p, len, lb, t, x });
            }));
            if (!cands.length) continue;
            cands.sort((p, q) => p.lb - q.lb);
            let best = null;
            for (const c of cands.slice(0, 5)) {
                const zero = (p, q) => ({ d: 0, c: [p, q] });
                const [L1, L2] = await Promise.all([
                    hav(a, c.e1) < 0.005 ? zero(a, c.e1) : getLegs([a, c.e1]).then(x => x[0]),
                    hav(c.e2, b) < 0.005 ? zero(c.e2, b) : getLegs([c.e2, b]).then(x => x[0])]);
                if (!L1 || !L2 || L1.approx || L2.approx) continue;
                const total = L1.d + c.len + L2.d;
                if (!best || total < best.total) best = { total, L1, L2, c };
            }
            if (best && best.total < D * 0.99) out[i] = { d: best.total, c: [...best.L1.c, ...best.c.t.path(best.c.x), ...best.L2.c], via: 'jalan_buatan' };
        }
        return out;
    }
    function installRouter() {
        if (typeof g.fetchOSRMRoadPath !== 'function' || g.fetchOSRMRoadPath._jb) return false;
        const orig = g.fetchOSRMRoadPath;
        const wrapped = async function (nodes) {
            try {
                const ns = nodes || [];
                if (ns.length < 2) return orig.call(this, nodes);
                const pts = ns.map(n => n.coords);
                let legs = await getLegs(pts);
                const isBus = ns.some(n => n.type === 'STOP');
                if (isBus) legs = forceRoads(await routeWithRoads(pts, legs));
                const approx = legs.filter(l => l.approx).length;
                if (approx) warnApprox(approx);
                const pathCoords = [];
                legs.forEach(l => l.c.forEach(p => { const last = pathCoords[pathCoords.length - 1]; if (!last || last[0] !== p[0] || last[1] !== p[1]) pathCoords.push(p); }));
                let distanceKm = legs.reduce((s, l) => s + l.d, 0);
                if (approx === legs.length) distanceKm = Math.max(1, distanceKm);
                return { pathCoords, distanceKm, approx: approx > 0 };
            } catch (e) {
                console.warn('router baru gagal, memakai bawaan', e);
                return orig.call(this, nodes);
            }
        };
        wrapped._jb = true;
        g.fetchOSRMRoadPath = wrapped;
        return true;
    }
    function installDeadhead() {
        if (typeof g.fetchDeadheadRoadCoords !== 'function' || g.fetchDeadheadRoadCoords._jb) return false;
        const orig = g.fetchDeadheadRoadCoords;
        const wrapped = async function (from, to) {
            try {
                const legs = await getLegs([from, to]);
                if (legs[0] && !legs[0].approx && legs[0].c.length >= 2) return legs[0].c;
            } catch (e) { }
            return orig.call(this, from, to);
        };
        wrapped._jb = true; g.fetchDeadheadRoadCoords = wrapped; return true;
    }

    // ---------- simpan / muat / game baru ----------
    function installPersistence() {
        if (typeof g.serializeGameState === 'function' && !g.serializeGameState._jb) {
            const o = g.serializeGameState;
            const w = function () {
                const p = o.apply(this, arguments);
                try { if (p && typeof p === 'object') p.customRoads = roads.map(r => ({ id: r.id, name: r.name, coords: r.coords, oneWay: r.oneWay, lenKm: r.lenKm, cost: r.cost })); } catch (e) { }
                return p;
            };
            w._jb = true; g.serializeGameState = w;
        }
        if (typeof g.restoreFromSavedObject === 'function' && !g.restoreFromSavedObject._jb) {
            const o = g.restoreFromSavedObject;
            const w = function (data) {
                const r = o.apply(this, arguments);
                try {
                    clearRoads();
                    (data && data.customRoads || []).forEach(x => { if (x && Array.isArray(x.coords) && x.coords.length >= 2) roads.push({ id: x.id, name: x.name || 'Jalan', coords: x.coords, oneWay: !!x.oneWay, lenKm: x.lenKm || pathKm(x.coords), cost: x.cost || 0 }); });
                    redrawAll(); hookMap(); injectCard(); renderCard();
                } catch (e) { console.warn('muat jalan buatan', e); }
                return r;
            };
            w._jb = true; g.restoreFromSavedObject = w;
        }
        if (typeof g.startGame === 'function' && !g.startGame._jb) {
            const o = g.startGame;
            const w = function () {
                clearRoads(); if (tool) { tool = null; updateBar(); }
                const r = o.apply(this, arguments);
                try { setTimeout(() => { hookMap(); injectCard(); renderCard(); }, 600); } catch (e) { }
                return r;
            };
            w._jb = true; g.startGame = w;
        }
    }

    g.JB = { drawing: () => !!tool, oneWay: () => { if (tool) { tool.oneWay = !tool.oneWay; updateBar(); } }, magnet: () => { if (tool) { tool.magnet = !tool.magnet; updateBar(); } }, reload: () => loadWays(true), _route: routeWithRoads, _snap: snapPoint, start, undo, cancel, finish, remove, flip, twoWay, focus, recalc: recalcAll, roads: () => roads, getLegs, routeWithRoads };

    let tries = 0;
    (function wait() {
        const a = installRouter(), b = installDeadhead();
        let c = false; try { installPersistence(); c = typeof g.startGame === 'function' && g.startGame._jb; } catch (e) { }
        if (!(a && b && c) && tries++ < 300) setTimeout(wait, 50);
    })();
    document.addEventListener('DOMContentLoaded', () => { ensureBar(); injectCard(); });
    if (document.readyState !== 'loading') { ensureBar(); injectCard(); }
})(window);
