/* ===== Fase 2f: Gedung Stasiun Terpadu =====
   Bisa dibangun bila stasiun sudah TERINTEGRASI minimal dua: satu kompleks (titik bersama jenis rel berbeda)
   atau dihubungkan penghubung (JPO/terowongan/dll). Efek: +15% penumpang menunggu di stasiun anggota.
   Biaya sekali bayar + perawatan harian. Tersimpan di save & digambar di peta sebagai bingkai gedung. */
(function () {
    'use strict';
    const $ = (id) => document.getElementById(id);
    const esc = (v) => String(v == null ? '' : v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const COST_PER_STATION = 150e6, COST_PER_PLATFORM = 25e6, UPKEEP_PER_STATION = 300e3, BOOST = 0.15;
    const stations = () => gameState.trainStations || [];
    const stById = (id) => stations().find(s => s.id === id);
    const blds = () => (gameState.stationBuildings = gameState.stationBuildings || []);

    // semua stasiun yang terintegrasi dengan stasiun ini (kompleks + penghubung stasiun-stasiun)
    function groupOf(stId) {
        const seen = new Set([stId]), q = [stId];
        while (q.length) {
            const id = q.shift(), s = stById(id); if (!s) continue;
            const nxt = [];
            if (s.complexId) stations().forEach(o => { if (o.complexId === s.complexId) nxt.push(o.id); });
            (gameState.connectors || []).forEach(c => {
                if (c.aKind === 'STATION' && c.bKind === 'STATION') { if (c.aId === id) nxt.push(c.bId); else if (c.bId === id) nxt.push(c.aId); }
            });
            nxt.forEach(n => { if (!seen.has(n) && stById(n)) { seen.add(n); q.push(n); } });
        }
        return [...seen].map(stById).filter(Boolean);
    }
    const costOf = (list) => Math.round(list.length * COST_PER_STATION + list.reduce((a, s) => a + (s.platforms || 2), 0) * COST_PER_PLATFORM);
    const upkeepOf = (list) => Math.round(list.length * UPKEEP_PER_STATION);
    const buildingFor = (stId) => blds().find(b => b.stationIds.includes(stId));

    // ---- gambar di peta ----
    function ringOf(list) {
        const lats = list.map(s => s.coords[0]), lngs = list.map(s => s.coords[1]);
        const pad = 45, dLat = pad / 111320, dLng = pad / (111320 * Math.cos(lats[0] * Math.PI / 180));
        const a = Math.min(...lats) - dLat, b = Math.max(...lats) + dLat, c = Math.min(...lngs) - dLng, d = Math.max(...lngs) + dLng;
        return [[a, c], [a, d], [b, d], [b, c], [a, c]];
    }
    function drawBuilding(b) {
        try {
            clearLayers(b);
            if (!map) return;
            const list = b.stationIds.map(stById).filter(Boolean); if (!list.length) return;
            const g = L.layerGroup().addTo(map);
            const ring = ringOf(list);
            L.polyline(ring, { color: '#1d4ed8', weight: 5, opacity: 0.9, interactive: false }).addTo(g);
            L.polyline(ring, { color: '#93c5fd', weight: 2.5, opacity: 0.95, dashArray: '2, 5', interactive: false }).addTo(g);
            const cLat = (ring[0][0] + ring[2][0]) / 2, cLng = (ring[0][1] + ring[2][1]) / 2;
            const icon = L.divIcon({ className: '', html: `<div style="background:#1e3a8a; color:#fff; border:1.5px solid #93c5fd; border-radius:7px; padding:1px 6px; font-size:10px; font-weight:800; white-space:nowrap; transform:translate(-50%,-50%);">🏢 ${esc(b.name)}</div>`, iconSize: [0, 0] });
            L.marker([cLat, cLng], { icon, interactive: false, zIndexOffset: 500 }).addTo(g);
            b._layer = g;
        } catch (e) { console.warn('gedung stasiun', e); }
    }
    function clearLayers(b) { if (b._layer) { try { map.removeLayer(b._layer); } catch (e) { } b._layer = null; } }

    // ---- aksi ----
    window.sbBuild = function (stId) {
        const grp = groupOf(stId);
        if (grp.length < 2) { showToast('Gedung stasiun butuh minimal 2 stasiun yang terintegrasi.'); return; }
        const ex = buildingFor(stId);
        if (ex) {
            const add = grp.filter(s => !ex.stationIds.includes(s.id));
            if (!add.length) return;
            const cost = costOf(add);
            if (!spendInfra(cost)) return;
            ex.stationIds.push(...add.map(s => s.id)); ex.cost += cost; ex.upkeep = upkeepOf(ex.stationIds.map(stById).filter(Boolean));
            drawBuilding(ex); showToast(`🏢 Gedung "${ex.name}" diperluas (+${add.length} stasiun, ${formatJtOrM(cost)}).`);
        } else {
            const name = (prompt('Nama gedung stasiun terpadu:', `Stasiun Terpadu ${(stById(stId) || {}).name || ''}`) || '').trim();
            if (!name) return;
            const cost = costOf(grp);
            if (!spendInfra(cost)) return;
            const b = { id: 'sb_' + Date.now() + Math.floor(Math.random() * 999), name, stationIds: grp.map(s => s.id), cost, upkeep: upkeepOf(grp), day: gameState.day };
            blds().push(b); drawBuilding(b);
            showToast(`🏢 Gedung "${name}" dibangun (${formatJtOrM(cost)}). +${Math.round(BOOST * 100)}% penumpang & perawatan ${formatJtOrM(b.upkeep)}/hari.`);
        }
        try { saveGameToLocalStorage(false); } catch (e) { }
        openTrainStationInspector(stId);
    };
    window.sbDemolish = function (id, stId) {
        const i = blds().findIndex(b => b.id === id); if (i < 0) return;
        if (!confirm('Bongkar gedung stasiun terpadu ini? Biaya pembangunan tidak dikembalikan.')) return;
        clearLayers(blds()[i]); blds().splice(i, 1);
        showToast('🏚️ Gedung stasiun dibongkar.');
        try { saveGameToLocalStorage(false); } catch (e) { }
        openTrainStationInspector(stId);
    };

    // ---- kartu di inspektur stasiun ----
    const _insp = openTrainStationInspector;
    openTrainStationInspector = function (stationId) {
        const r = _insp.apply(this, arguments);
        try {
            const box = $('tstation-lines-and-transit-box'); if (!box) return r;
            const grp = groupOf(stationId), ex = buildingFor(stationId);
            let h;
            if (grp.length < 2) {
                h = `<div class="card" style="background:#0f172a; border-color:#475569;"><strong style="font-size:11px; color:#93c5fd;">🏢 Gedung Stasiun Terpadu</strong>
                    <div style="font-size:10px; color:#94a3b8; margin-top:3px;">Belum bisa dibangun: butuh minimal <b>2 stasiun terintegrasi</b> (satu kompleks di titik yang sama, atau dihubungkan penghubung stasiun ↔ stasiun). Saat ini: 1 stasiun.</div></div>`;
            } else {
                const names = grp.map(s => `${getRailType(stationRailType(s)).icon} ${esc(s.name)}`).join(' • ');
                if (ex) {
                    const add = grp.filter(s => !ex.stationIds.includes(s.id));
                    h = `<div class="card" style="background:#0f172a; border-color:#3b82f6;"><strong style="font-size:11px; color:#93c5fd;">🏢 ${esc(ex.name)}</strong>
                        <div style="font-size:10px; color:#cbd5e1; margin-top:3px;">${ex.stationIds.length} stasiun terpadu • +${Math.round(BOOST * 100)}% penumpang • perawatan ${formatJtOrM(ex.upkeep)}/hari<br><span style="color:#94a3b8;">${names}</span></div>
                        <div style="display:flex; gap:5px; margin-top:6px;">${add.length ? `<button class="success" style="flex:1; font-size:10px;" onclick="sbBuild('${stationId}')">➕ Perluas (+${add.length} stasiun, ${formatJtOrM(costOf(add))})</button>` : ''}
                        <button class="danger" style="font-size:10px;" onclick="sbDemolish('${ex.id}','${stationId}')">🏚️ Bongkar</button></div></div>`;
                } else {
                    h = `<div class="card" style="background:#0f172a; border-color:#3b82f6;"><strong style="font-size:11px; color:#93c5fd;">🏢 Gedung Stasiun Terpadu (${grp.length} stasiun terintegrasi)</strong>
                        <div style="font-size:10px; color:#94a3b8; margin-top:3px;">${names}<br>Satu gedung untuk semua stasiun ini: +${Math.round(BOOST * 100)}% penumpang menunggu, perawatan ${formatJtOrM(upkeepOf(grp))}/hari.</div>
                        <button class="success" style="width:100%; margin-top:6px; font-size:11px;" onclick="sbBuild('${stationId}')">🏗️ Bangun Gedung Stasiun — ${formatJtOrM(costOf(grp))}</button></div>`;
                }
            }
            box.insertAdjacentHTML('beforeend', h);
        } catch (e) { console.warn('kartu gedung', e); }
        return r;
    };

    // ---- efek penumpang ----
    const _spawn = spawnTrainStationPassengers;
    spawnTrainStationPassengers = function (dm) {
        const list = blds();
        if (!list.length) return _spawn.apply(this, arguments);
        const ids = new Set(); list.forEach(b => b.stationIds.forEach(i => ids.add(i)));
        const sum = (s) => (s.waitList || []).reduce((a, w) => a + w.count, 0);
        const before = new Map(); ids.forEach(id => { const s = stById(id); if (s) before.set(id, sum(s)); });
        const r = _spawn.apply(this, arguments);
        before.forEach((b0, id) => {
            const s = stById(id); if (!s || !s.waitList || !s.waitList.length) return;
            const extra = Math.round((sum(s) - b0) * BOOST);
            if (extra > 0 && sum(s) < 2500) s.waitList.reduce((m, x) => x.count > m.count ? x : m).count += extra;
        });
        return r;
    };

    // ---- perawatan harian, simpan, muat ----
    window.stationBuildingsDailyUpkeep = () => blds().reduce((a, b) => a + (b.upkeep || 0), 0);
    window.serializeStationBuildings = () => blds().map(b => ({ id: b.id, name: b.name, stationIds: b.stationIds, cost: b.cost, upkeep: b.upkeep, day: b.day }));
    window.restoreStationBuildings = function (list) {
        gameState.stationBuildings = (list || []).map(b => Object.assign({}, b));
        setTimeout(() => blds().forEach(drawBuilding), 400);
    };
    window.resetStationBuildings = function () { blds().forEach(clearLayers); gameState.stationBuildings = []; };
})();
