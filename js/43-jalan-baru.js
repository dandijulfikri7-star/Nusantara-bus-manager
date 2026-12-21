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

    // ---------- gambar ----------
    let tool = null;      // {pts:[], oneWay, layers:[]}
    function otherModeActive() {
        const s = gameState || {};
        return !!(s.isBulldozeMode || s.isBuildingRoute || s.isRailBuilderActive || s.isBuildingRail || s.airSeaTool || s.isPlacingDepot || s.placingRailInfraMode);
    }
    function snapEnd(p) {
        // 1) ujung jalan buatan lain  2) jalan peta (garis biru Overpass)
        let best = null, bd = SNAP_M;
        roads.forEach(r => [r.coords[0], r.coords[r.coords.length - 1]].forEach(e => { const d = hav(e, p) * 1000; if (d < bd) { bd = d; best = e; } }));
        if (best) return { p: [...best], snapped: true };
        try {
            const q = snapCoordsToBlueRoad(p);
            if (q && (q[0] !== p[0] || q[1] !== p[1])) return { p: q, snapped: true };
        } catch (e) { }
        return { p, snapped: false };
    }
    function toolStats() {
        const pts = tool ? tool.pts : [];
        const km = pathKm(pts);
        return { km, cost: Math.round(km * COST_PER_KM()) };
    }
    function drawDraft() {
        const lg = ensureLayer(); if (!lg || !tool) return;
        (tool.layers || []).forEach(l => { try { lg.removeLayer(l); } catch (e) { } });
        tool.layers = [];
        if (tool.pts.length >= 2) tool.layers.push(L.polyline(tool.pts, { color: '#f59e0b', weight: 6, opacity: 0.9, dashArray: '8 6', interactive: false }).addTo(lg));
        tool.pts.forEach((p, i) => {
            const end = i === 0 || i === tool.pts.length - 1;
            const ok = !end || (i === 0 ? tool.snaps[0] : snapEnd(p).snapped);
            tool.layers.push(dot(p, end ? (ok ? '#22c55e' : '#f97316') : '#fde68a', end ? 15 : 10).addTo(lg));
        });
        updateBar();
    }
    function updateBar() {
        const bar = document.getElementById('jb-bar'); if (!bar) return;
        if (!tool) { bar.style.display = 'none'; return; }
        const s = toolStats();
        const n = tool.pts.length;
        const ends = n >= 2 ? [tool.snaps[0], snapEnd(tool.pts[n - 1]).snapped] : [];
        const warn = n >= 2 && ends.some(x => !x) ? '<div style="color:#fbbf24;font-size:10.5px;margin-top:2px;">⚠️ Ujung oranye belum menempel ke jalan (zoom ≥ 12 agar garis jalan terdeteksi). Bus tetap bisa masuk lewat jalan terdekat.</div>' : '';
        bar.style.display = 'block';
        bar.innerHTML = `<div style="font-weight:700;color:#fde68a;">🛣️ Gambar Jalan ${tool.oneWay ? '(satu arah →)' : '(dua arah)'}</div>
            <div style="font-size:11px;color:#cbd5e1;">${n} titik • ${s.km.toFixed(2)} km • <b style="color:#facc15">${rp(s.cost)}</b></div>${warn}
            <div style="display:flex;gap:6px;margin-top:6px;">
                <button class="secondary" style="padding:5px 9px;font-size:11px;" onclick="JB.undo()">↩️ Undo</button>
                <button class="success" style="padding:5px 9px;font-size:11px;" onclick="JB.finish()" ${n < 2 ? 'disabled' : ''}>✅ Selesai</button>
                <button class="danger" style="padding:5px 9px;font-size:11px;" onclick="JB.cancel()">✖ Batal</button>
            </div>`;
    }
    function ensureBar() {
        if (document.getElementById('jb-bar')) return;
        const b = document.createElement('div'); b.id = 'jb-bar';
        b.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(env(safe-area-inset-bottom,0px) + 150px);z-index:10020;background:rgba(15,23,42,.96);border:1px solid #f59e0b;border-radius:12px;padding:8px 12px;min-width:230px;max-width:92vw;display:none;box-shadow:0 6px 20px rgba(0,0,0,.5);font-size:12px;color:#e2e8f0;';
        document.body.appendChild(b);
    }
    function onMapClick(e) {
        if (!tool) return;
        if (otherModeActive()) { cancel(true); return; }
        const raw = [e.latlng.lat, e.latlng.lng];
        const first = tool.pts.length === 0;
        let p = raw, snapped = false;
        if (first) { const s = snapEnd(raw); p = s.p; snapped = s.snapped; }   // titik tengah bebas; ujung akhir menempel saat Selesai
        tool.pts.push(p); tool.snaps = tool.snaps || []; tool.snaps[tool.pts.length - 1] = snapped;
        drawDraft();
    }
    function hookMap() {
        if (typeof map === 'undefined' || !map || map.__jbHook) return;
        map.__jbHook = true;
        map.on('click', onMapClick);
        map.on('moveend', () => { if (tool) { try { fetchBlueRoadOverlay(); } catch (e) { } } });
    }
    function start(oneWay) {
        if (typeof gameState === 'undefined' || !gameState || !gameState.region) { toast('Mulai permainan dulu.'); return; }
        if (otherModeActive()) { toast('Selesaikan / batalkan mode bangun lain dulu.'); return; }
        ensureBar(); hookMap(); ensureLayer();
        tool = { pts: [], snaps: [], oneWay: !!oneWay, layers: [] };
        try { fetchBlueRoadOverlay(); } catch (e) { }
        try { if (window.innerWidth <= 768 && typeof setPanelViewMode === 'function') setPanelViewMode('DOCK'); } catch (e) { }
        drawDraft();
        toast('🛣️ Ketuk peta untuk menambah titik jalan. Ujung jalan akan menempel ke jalan terdekat. Tekan ✅ Selesai bila sudah.');
        renderCard();
    }
    function undo() { if (!tool) return; tool.pts.pop(); tool.snaps.pop(); drawDraft(); }
    function cancel(silent) {
        if (!tool) return;
        const lg = layer; (tool.layers || []).forEach(l => { try { lg && lg.removeLayer(l); } catch (e) { } });
        tool = null; updateBar();
        try { clearBlueRoadOverlay(); } catch (e) { }
        if (!silent) toast('Gambar jalan dibatalkan.');
        renderCard();
    }
    function finish() {
        if (!tool || tool.pts.length < 2) { toast('Minimal 2 titik.'); return; }
        const lastSnap = snapEnd(tool.pts[tool.pts.length - 1]); if (lastSnap.snapped) tool.pts[tool.pts.length - 1] = lastSnap.p;
        const s = toolStats();
        if (s.km < 0.03) { toast('Jalan terlalu pendek.'); return; }
        if (gameState.money < s.cost) { toast('💸 Kas tidak cukup. Butuh ' + rp(s.cost) + '.'); return; }
        const name = (document.getElementById('jb-name') || {}).value || ('Jalan ' + (roads.length + 1));
        gameState.money -= s.cost;
        try { gameState.financeToday.infraExpense += s.cost; } catch (e) { }
        const r = { id: 'jln_' + Date.now() + Math.floor(Math.random() * 900), name: name.trim() || ('Jalan ' + (roads.length + 1)), coords: tool.pts.map(p => [p[0], p[1]]), oneWay: tool.oneWay, lenKm: s.km, cost: s.cost };
        (tool.layers || []).forEach(l => { try { layer.removeLayer(l); } catch (e) { } });
        tool = null; updateBar();
        roads.push(r); drawRoad(r);
        try { clearBlueRoadOverlay(); } catch (e) { }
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
                <button style="flex:1;font-size:11px;" onclick="JB.start(false)" ${tool ? 'disabled' : ''}>↔ Dua Arah</button>
                <button style="flex:1;font-size:11px;" onclick="JB.start(true)" ${tool ? 'disabled' : ''}>➤ Satu Arah</button>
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

    // ---------- pencari rute: gabungan OSRM + jalan buatan ----------
    async function routeWithRoads(pts, legs) {
        if (!roads.length) return legs;
        const out = legs.slice();
        for (let i = 0; i < out.length; i++) {
            const a = pts[i], b = pts[i + 1], D = out[i].d;
            const cands = [];
            roads.forEach(r => {
                const f = r.coords, last = f.length - 1;
                const opts = [{ e1: f[0], e2: f[last], mid: f, fwd: true }];
                if (!r.oneWay) opts.push({ e1: f[last], e2: f[0], mid: f.slice().reverse(), fwd: false });
                opts.forEach(o => {
                    const lb = hav(a, o.e1) + r.lenKm + hav(o.e2, b);
                    if (lb < D * 0.95) cands.push({ r, o, lb });
                });
            });
            if (!cands.length) continue;
            cands.sort((x, y) => x.lb - y.lb);
            let best = null;
            for (const c of cands.slice(0, 3)) {
                const zero = (p, q) => ({ d: 0, c: [p, q] });
                const [L1, L2] = await Promise.all([
                    hav(a, c.o.e1) < 0.005 ? zero(a, c.o.e1) : getLegs([a, c.o.e1]).then(x => x[0]),
                    hav(c.o.e2, b) < 0.005 ? zero(c.o.e2, b) : getLegs([c.o.e2, b]).then(x => x[0])]);
                if (!L1 || !L2 || L1.approx || L2.approx) continue;
                const total = L1.d + c.r.lenKm + L2.d;
                if (!best || total < best.total) best = { total, L1, L2, c };
            }
            if (best && best.total < D * 0.95) {
                const coords = [...best.L1.c, ...best.c.o.mid, ...best.L2.c];
                out[i] = { d: best.total, c: coords, via: best.c.r.id };
            }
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
                if (isBus) legs = await routeWithRoads(pts, legs);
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

    g.JB = { start, undo, cancel, finish, remove, flip, twoWay, focus, recalc: recalcAll, roads: () => roads, getLegs, routeWithRoads };

    let tries = 0;
    (function wait() {
        const a = installRouter(), b = installDeadhead();
        let c = false; try { installPersistence(); c = typeof g.startGame === 'function' && g.startGame._jb; } catch (e) { }
        if (!(a && b && c) && tries++ < 300) setTimeout(wait, 50);
    })();
    document.addEventListener('DOMContentLoaded', () => { ensureBar(); injectCard(); });
    if (document.readyState !== 'loading') { ensureBar(); injectCard(); }
})(window);
