/* ===== Fase 2e: Edit lini penuh untuk KERETA, PESAWAT, KAPAL + info kebutuhan armada (seperti bus) =====
   - Kartu lini kereta: tombol "Info Rute" dan "✏️ Edit" (langsung membuka mode edit penuh).
   - Edit kereta: jenis lini, nama, lambang, warna, tarif, headway, jam, kelompok, pola (PP/Loop),
     urutan stasiun (tambah di posisi mana saja / ketuk peta / geser / hapus / gandakan), rangkaian.
   - Pesawat & Kapal: tombol "✏️ Edit" -> ubah nama, asal, tujuan, tarif, interval, jam layanan.
   - Saat headway / interval / jam / jenis / urutan stasiun diubah, kebutuhan armada dihitung otomatis
     (kartu lini, form edit, dan form buat rute pesawat/kapal). */
(function () {
    'use strict';

    // ---------- util ----------
    const esc = (v) => String(v == null ? '' : v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const num = (v, d) => { const n = parseFloat(v); return isFinite(n) ? n : d; };
    const opMinutes = (st, en) => (typeof getOperatingDurationMinutes === 'function') ? getOperatingDurationMinutes(st, en) : 1020;
    const calcBoxHtml = (title, have, need, unit, l2) => {
        const known = have !== null && have !== undefined;
        const col = !known ? '#38bdf8' : (have >= need ? '#4ade80' : '#facc15');
        const stat = known ? `Saat ini punya <b style="color:${col};">${have} ${unit}</b>${have >= need ? ' ✅ cukup' : ` • ⚠️ kurang <b>${need - have}</b>`}<br>` : 'Beli armadanya di tab Armada setelah rute dibuat.<br>';
        return `<div style="display:flex; justify-content:space-between; margin-bottom:3px;">
                <span style="color:#38bdf8; font-weight:700;">🧮 ${title}</span>
                <strong style="color:${col}; font-size:12px;">${need} ${unit}</strong></div>
            <div style="color:#cbd5e1; font-size:10px; line-height:1.4;">${stat}${l2}</div>`;
    };
    const miniRowHtml = (have, need, unit, hwLabel) => {
        const ok = have >= need, col = ok ? '#4ade80' : '#facc15';
        return `<div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-top:5px; font-size:10px; background:#131b2e; padding:4px 7px; border-radius:6px;">
            <span style="color:#94a3b8;">🧮 Butuh <b style="color:#f8fafc;">${need} ${unit}</b> • ${hwLabel}</span>
            <b style="color:${col};">${have} / ${need} ${ok ? '✅' : '⚠️'}</b></div>`;
    };

    // ==========================================
    // KERETA
    // ==========================================
    // kecepatan rata-rata efektif (km/j), waktu henti per stasiun (mnt), waktu putar di ujung (mnt)
    const TR = {
        KRL: { v: 45, dwell: 0.8, turn: 6 }, MRT: { v: 44, dwell: 0.7, turn: 5 }, LRT: { v: 38, dwell: 0.6, turn: 4 }, MRT_LRT: { v: 42, dwell: 0.7, turn: 5 }, TREM: { v: 22, dwell: 0.5, turn: 4 },
        KA_LOKAL: { v: 45, dwell: 1, turn: 8 }, KA_JARAK_JAUH: { v: 70, dwell: 2, turn: 15 }, HSR: { v: 180, dwell: 3, turn: 15 }
    };
    const trainSig = (line) => (line.nodes || []).map(n => n.stationId || '').join('>') + '|' + (line.pattern || 'PP');
    const ensureSaved = (line) => { if (line._sigSaved === undefined) line._sigSaved = trainSig(line); };

    // Jarak satu arah (PP) / satu putaran (Loop). Bila urutan stasiun sudah diubah tapi belum disimpan -> perkiraan garis lurus x1,2
    function trainDistKm(line) {
        ensureSaved(line);
        if (line._sigSaved === trainSig(line)) return num(line.distanceKm, 1.2);
        const st = (line.nodes || []).filter(n => n.coords);
        let km = 0;
        for (let i = 0; i < st.length - 1; i++) km += map.distance(st[i].coords, st[i + 1].coords) / 1000;
        if (line.pattern === 'LOOP' && st.length > 2) km += map.distance(st[st.length - 1].coords, st[0].coords) / 1000;
        return Math.max(1.2, km * 1.2);
    }
    function trainFleetNeed(line, ov) {
        ov = ov || {};
        const type = ov.type || line.serviceType, c = TR[type] || TR.KRL;
        const pattern = line.pattern || 'PP';
        const hw = Math.max(2, num(ov.headway, num(line.headway, 12)));
        const stations = (line.nodes || []).filter(n => n.type === 'STATION').length;
        const km = trainDistKm(line);
        const run = km / c.v * 60 + Math.max(0, stations - 1) * c.dwell;
        const cycle = pattern === 'LOOP' ? run + c.turn * 0.5 : run * 2 + c.turn * 2;
        const required = Math.max(1, Math.ceil(cycle / hw));
        const opMin = opMinutes(ov.start || line.startTime || '05:00', ov.end || line.endTime || '22:00');
        return { km, run, turn: c.turn, cycle: Math.round(cycle), required, hw, opHours: (opMin / 60).toFixed(1), trips: Math.floor(opMin / hw) + 1, approx: line._sigSaved !== trainSig(line) };
    }
    const trainsOf = (line) => (gameState.trains || []).filter(t => t.lineId === line.id).length;

    window.trainFleetCardHtml = function (tl, have) {
        const n = trainFleetNeed(tl);
        if (tl.dispatchMode === 'FIXED') return miniRowHtml(have, have, 'Set', 'jadwal tetap');
        return miniRowHtml(have, n.required, 'Set', `headway ${n.hw} mnt`);
    };
    window.trainFleetStatRowHtml = function (line, have) {
        if (line.dispatchMode === 'FIXED') return `<div class="lini-stat-row"><span>Jadwal tetap (tanpa headway)</span><strong>${(line.fixedTimes || []).join(', ')}</strong></div>`;
        const n = trainFleetNeed(line);
        const col = have >= n.required ? '#4ade80' : '#facc15';
        return `<div class="lini-stat-row"><span>Kebutuhan Armada (headway ${n.hw} mnt)</span><strong style="color:${col};">${have} / ${n.required} Set</strong></div>`;
    };
    window.tinfoFleetCalc = function () {
        const box = document.getElementById('tinfo-fleet-calc');
        const line = (gameState.trainLines || []).find(l => l.id === window._trainInfoLineId);
        if (!box || !line) return;
        const g = (id) => { const el = document.getElementById(id); return el ? el.value : undefined; };
        const n = trainFleetNeed(line, { type: g('tinfo-edit-type'), headway: g('tinfo-edit-hw'), start: g('tinfo-edit-start'), end: g('tinfo-edit-end') });
        box.innerHTML = calcBoxHtml('Kebutuhan Armada Ideal:', trainsOf(line), n.required, 'Set',
            `Siklus lini: <b>${n.cycle} menit</b> • Jarak: <b>${n.approx ? '≈ ' : ''}${n.km.toFixed(1)} km</b>${line.pattern === 'LOOP' ? ' (loop)' : ' (satu arah)'}<br>Operasional: <b>${n.opHours} jam/hari</b> (${n.trips} jadwal)${n.approx ? '<br><i style="color:#facc15;">Urutan stasiun berubah — jarak perkiraan, pasti setelah disimpan.</i>' : ''}`);
    };

    // ---- tombol kartu ----
    window.openTrainLineInfo = function (id) { trainInfoRuteEditMode = false; openTrainLineDetailModal(id); };
    window.openTrainLineEditor = function (id) {
        const line = (gameState.trainLines || []).find(l => l.id === id);
        if (!line) return;
        ensureSaved(line);
        trainInfoRuteEditMode = true;
        openTrainLineDetailModal(id);
        setTimeout(() => { const el = document.getElementById('tinfo-edit-type'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center' }); }, 60);
    };

    // ---- hitung ulang kebutuhan armada setiap modal dibuka / dirender ulang ----
    const _openDetail = openTrainLineDetailModal;
    openTrainLineDetailModal = function (id) { const r = _openDetail.apply(this, arguments); try { tinfoFleetCalc(); } catch (e) { } return r; };

    const _toggleEdit = toggleTrainInfoRuteEditMode;
    toggleTrainInfoRuteEditMode = function (id) {
        const line = (gameState.trainLines || []).find(l => l.id === id);
        if (line) ensureSaved(line);
        return _toggleEdit.apply(this, arguments);
    };

    // ---- sisipkan stasiun di posisi tertentu ----
    const nodeOf = (st) => ({ type: 'STATION', stationId: st.id, name: st.name, coords: [...st.coords], elevation: st.elevation || 0 });
    addStationToTrainLineInInfo = function (lineId) {
        const line = (gameState.trainLines || []).find(l => l.id === lineId);
        const sel = document.getElementById('train-info-add-station-select');
        if (!line || !sel || !sel.value) return;
        const st = (gameState.trainStations || []).find(s => s.id === sel.value);
        if (!st) return;
        const pos = (document.getElementById('train-info-add-pos') || {}).value || 'end';
        if (pos === 'end') line.nodes.push(nodeOf(st));
        else line.nodes.splice(Math.max(0, Math.min(line.nodes.length, parseInt(pos) || 0)), 0, nodeOf(st));
        showToast(`🚉 Stasiun "${st.name}" ditambahkan ke lini!`);
        openTrainLineDetailModal(lineId);
    };
    const _startPick = startPickStationOnMapForTrainInfo;
    startPickStationOnMapForTrainInfo = function (lineId) {
        window._tinfoPickPos = (document.getElementById('train-info-add-pos') || {}).value || 'end';
        return _startPick.apply(this, arguments);
    };
    const _handlePick = handlePickStationForTrainInfoRute;
    handlePickStationForTrainInfoRute = function (stationId) {
        const lineId = infoRuteTrainPickStationLineId;
        const line = (gameState.trainLines || []).find(l => l.id === lineId);
        const before = line ? line.nodes.length : 0;
        const r = _handlePick.apply(this, arguments);
        const pos = window._tinfoPickPos; window._tinfoPickPos = null;
        if (line && line.nodes.length === before + 1 && pos && pos !== 'end') {
            const nd = line.nodes.pop();
            line.nodes.splice(Math.max(0, Math.min(line.nodes.length, parseInt(pos) || 0)), 0, nd);
            openTrainLineDetailModal(lineId);
        }
        return r;
    };

    // ---- simpan: termasuk ganti jenis lini ----
    const _saveTrain = saveTrainLineEditsFromInfoRute;
    saveTrainLineEditsFromInfoRute = function (lineId) {
        const line = (gameState.trainLines || []).find(l => l.id === lineId);
        const sel = document.getElementById('tinfo-edit-type');
        let typeChanged = false;
        if (line && sel && sel.value && sel.value !== line.serviceType) {
            const newT = sel.value, needRail = railTypeForService(newT);
            const bad = (line.nodes || []).find(n => { const st = (gameState.trainStations || []).find(x => x.id === n.stationId); return st && stationRailType(st) !== needRail; });
            if (bad) { showToast(`⚠️ ${bad.name} berada di jalur rel yang tidak cocok untuk jenis ${TRAIN_SVC_LABEL[newT] || newT}. Pilih stasiun di jalur yang sama.`); return; }
            const needType = { HSR: 'HSR', MRT: 'MRT', LRT: 'LRT', MRT_LRT: 'MRT', TREM: 'TREM' }[newT];
            if (needType && !(gameState.railTracks || []).some(t => t.railType === needType)) { showToast(`⚠️ Jenis ${TRAIN_SVC_LABEL[newT] || newT} butuh jalur rel bertipe itu. Bangun dulu lewat Bangun Rel.`); return; }
            line.serviceType = newT; typeChanged = true;
        }
        const r = _saveTrain.apply(this, arguments);
        if (line) {
            line._sigSaved = trainSig(line);
            if (typeChanged) {
                const odd = (gameState.trains || []).filter(t => t.lineId === line.id && t.model && (t.model.trainService || 'KRL') !== line.serviceType).length;
                if (odd) showToast(`ℹ️ Jenis lini diganti. ${odd} rangkaian lama tetap berjalan; beli rangkaian sesuai jenis baru bila perlu.`);
            }
        }
        return r;
    };

    // ==========================================
    // PESAWAT & KAPAL
    // ==========================================
    const AS = {
        AIR: { v: 650, over: 30, turn: 40, unit: 'Pesawat' },   // over = taxi/naik/pendekatan per leg, turn = bongkar-muat di ujung
        SEA: { v: 25, over: 25, turn: 60, unit: 'Kapal' }
    };
    function asSpeed(route) {
        const vs = ((gameState.airSea && gameState.airSea.vehicles) || []).filter(v => v.routeId === route.id);
        if (vs.length) return vs.reduce((s, v) => s + (getAirSeaModel(v.modelId).speed || AS[route.kind].v), 0) / vs.length;
        return AS[route.kind].v;
    }
    function asNeedRaw(kind, km, speed, hw, start, end) {
        const c = AS[kind];
        hw = Math.max(5, num(hw, 120));
        const run = km / Math.max(5, speed) * 60 * (kind === 'AIR' ? 1.12 : 1.05) + c.over;
        const cycle = 2 * (run + c.turn);
        const opMin = opMinutes(start || '06:00', end || '21:00');
        return { cycle: Math.round(cycle), required: Math.max(1, Math.ceil(cycle / hw)), hw, opHours: (opMin / 60).toFixed(1), trips: Math.floor(opMin / hw) + 1 };
    }
    const asNeed = (r, ov) => { ov = ov || {}; return asNeedRaw(r.kind, ov.km != null ? ov.km : r.distanceKm, asSpeed(r), ov.headway != null ? ov.headway : r.headway, ov.start || r.startTime, ov.end || r.endTime); };
    window.airSeaFleetCardHtml = function (r, have) {
        const n = asNeed(r);
        return miniRowHtml(have, n.required, AS[r.kind].unit, `interval ${n.hw} mnt`);
    };

    // ---- form buat rute: kebutuhan armada langsung terlihat ----
    function attachCreateCalc() {
        ['AIR', 'SEA'].forEach(kind => {
            const hwEl = document.getElementById('asr-hw-' + kind);
            if (!hwEl) return;
            const card = hwEl.closest('.card'); const btn = card && card.querySelector('button.success');
            if (!btn) return;
            const box = document.createElement('div'); box.className = 'calc-box'; box.id = 'asr-calc-' + kind; box.style.marginTop = '6px';
            btn.parentNode.insertBefore(box, btn);
            const upd = () => {
                const A = hubById((document.getElementById('asr-from-' + kind) || {}).value), B = hubById((document.getElementById('asr-to-' + kind) || {}).value);
                if (!A || !B || A === B) { box.innerHTML = '<span style="color:#fbbf24;">Pilih dua titik yang berbeda.</span>'; return; }
                const km = airSeaKm(hubCoords(A), hubCoords(B));
                const n = asNeedRaw(kind, km, AS[kind].v, hwEl.value, (document.getElementById('asr-st-' + kind) || {}).value, (document.getElementById('asr-en-' + kind) || {}).value);
                box.innerHTML = calcBoxHtml('Kebutuhan Armada Ideal:', null, n.required, AS[kind].unit, `Jarak: <b>${km.toFixed(0)} km</b> • Siklus pergi-pulang: <b>${n.cycle} menit</b><br>Operasional: <b>${n.opHours} jam/hari</b> (${n.trips} jadwal)`);
            };
            ['from', 'to', 'hw', 'st', 'en'].forEach(k => { const el = document.getElementById('asr-' + k + '-' + kind); if (el) { el.addEventListener('input', upd); el.addEventListener('change', upd); } });
            upd();
        });
    }

    // ---- editor rute ----
    window.openAirSeaRouteEditor = function (rid) { window._asEditId = rid; openAirSeaModal('EDIT'); };

    function asEditCalc() {
        const r = ((gameState.airSea && gameState.airSea.routes) || []).find(x => x.id === window._asEditId);
        const box = document.getElementById('ase-calc');
        if (!r || !box) return;
        const g = (id) => (document.getElementById(id) || {}).value;
        const A = hubById(g('ase-from')), B = hubById(g('ase-to'));
        if (!A || !B || A === B) { box.innerHTML = '<span style="color:#fbbf24;">Pilih dua titik yang berbeda.</span>'; return; }
        const km = airSeaKm(hubCoords(A), hubCoords(B));
        const have = ((gameState.airSea.vehicles) || []).filter(v => v.routeId === r.id).length;
        const n = asNeed(r, { km, headway: g('ase-hw'), start: g('ase-st'), end: g('ase-en') });
        box.innerHTML = calcBoxHtml('Kebutuhan Armada Ideal:', have, n.required, AS[r.kind].unit, `Jarak: <b>${km.toFixed(0)} km</b> • Siklus pergi-pulang: <b>${n.cycle} menit</b><br>Operasional: <b>${n.opHours} jam/hari</b> (${n.trips} jadwal)`);
    }
    window.asEditCalc = asEditCalc;

    function editHtml(r) {
        const kind = r.kind, icon = kind === 'AIR' ? '✈️' : '🚢';
        const hubs = hubList(kind).slice();
        [r.fromId, r.toId].forEach(id => { const h = hubById(id); if (h && !hubs.includes(h)) hubs.push(h); });
        const opts = (cur) => hubs.map(h => `<option value="${h.id}" ${h.id === cur ? 'selected' : ''}>${esc(h.name)}</option>`).join('');
        return `<div class="card"><b>✏️ Edit Rute ${icon}</b>
            <label>Nama rute</label><input type="text" id="ase-name" value="${esc(r.name)}">
            <div class="form-row-2"><div><label>Dari</label><select id="ase-from" onchange="asEditCalc()">${opts(r.fromId)}</select></div>
            <div><label>Ke</label><select id="ase-to" onchange="asEditCalc()">${opts(r.toId)}</select></div></div>
            <div class="form-row-2"><div><label>Tarif (Rp)</label><input type="number" id="ase-fare" value="${r.fare}" step="5000"></div>
            <div><label>Interval (menit)</label><input type="number" id="ase-hw" value="${r.headway}" min="5" step="10" oninput="asEditCalc()"></div></div>
            <div class="form-row-2"><div><label>Jam mulai</label><input type="time" id="ase-st" value="${r.startTime}" oninput="asEditCalc()"></div>
            <div><label>Jam selesai</label><input type="time" id="ase-en" value="${r.endTime}" oninput="asEditCalc()"></div></div>
            <div class="calc-box" id="ase-calc" style="margin-top:6px;"></div>
            <div style="font-size:10px;color:#94a3b8;margin-top:4px;">Mengganti asal/tujuan memindahkan semua unit di rute ini ke titik asal yang baru (penumpang yang sedang di atas armada dianggap turun).</div>
            <div style="display:flex;gap:5px;margin-top:8px;">
                <button class="success" style="flex:1;" onclick="saveAirSeaRouteEdit('${r.id}')">💾 Simpan Rute</button>
                <button class="secondary" onclick="openAirSeaModal('LIST')">Batal</button>
                <button class="danger" onclick="deleteAirSeaRoute('${r.id}')">🗑️</button></div></div>`;
    }

    window.saveAirSeaRouteEdit = function (rid) {
        const st = airSeaState();
        const r = st.routes.find(x => x.id === rid);
        if (!r) return;
        const g = (id) => (document.getElementById(id) || {}).value;
        const fromId = g('ase-from'), toId = g('ase-to');
        const A = hubById(fromId), B = hubById(toId);
        if (!A || !B || A === B) { showToast('Pilih dua titik yang berbeda.'); return; }
        const s1 = g('ase-st'), e1 = g('ase-en');
        if (!/^\d{2}:\d{2}$/.test(s1 || '') || !/^\d{2}:\d{2}$/.test(e1 || '') || s1 === e1) { showToast('Jam mulai dan selesai tidak valid / tidak boleh sama.'); return; }
        const short = (n) => n.replace('Bandara ', '').replace('Pelabuhan ', '').split(' ').slice(0, 2).join(' ');
        const oldAuto = (() => { const a = hubById(r.fromId), b = hubById(r.toId); return a && b ? `${short(a.name)} ⇄ ${short(b.name)}` : null; })();
        const endpointsChanged = fromId !== r.fromId || toId !== r.toId;
        let nm = (g('ase-name') || '').trim();
        if (!nm || (endpointsChanged && nm === oldAuto)) nm = `${short(A.name)} ⇄ ${short(B.name)}`;
        r.name = nm;
        r.fare = Math.max(1000, parseInt(g('ase-fare')) || r.fare);
        r.headway = Math.max(5, parseInt(g('ase-hw')) || r.headway);
        r.startTime = s1; r.endTime = e1;
        if (endpointsChanged) {
            r.fromId = fromId; r.toId = toId;
            r.distanceKm = airSeaKm(hubCoords(A), hubCoords(B));
            delete r.seaPath; try { seaPathFailed.delete(r.id); seaPathBusy.delete(r.id); } catch (e) { }
            const vs = st.vehicles.filter(v => v.routeId === r.id);
            vs.forEach((v, i) => {
                try { releaseVehicleResources(v); } catch (e) { }
                if (v.marker && map.hasLayer(v.marker)) map.removeLayer(v.marker);
                v.marker = null; v.legs = null; v.legIdx = 0; v.legKm = 0; v.destHubId = null; v.onboard = 0; v.hold = false; v.orbit = 0;
                v.state = 'DWELL'; v.curHubId = fromId; v.holdTicks = i * r.headway * 10 + 20;
                attachAirSeaVehicle(v);
            });
            if (r.kind === 'SEA') ensureSeaPath(r);
        }
        saveGameToLocalStorage(false);
        showToast(`💾 Rute ${r.kind === 'AIR' ? '✈️' : '🚢'} ${r.name} disimpan (${r.distanceKm.toFixed(0)} km).`);
        try { renderAsInfo('trayek', r.kind === 'AIR' ? 'plane' : 'ship'); } catch (e) { }
        try { updateHUD(); } catch (e) { }
        openAirSeaModal('LIST');
    };

    window._tx19 = { trainFleetNeed, trainDistKm, trainSig, ensureSaved, asNeed, asNeedRaw, asSpeed, AS, TR, calcBoxHtml, miniRowHtml, esc };

    const _openAS = openAirSeaModal;
    openAirSeaModal = function (tab) {
        if (tab !== 'EDIT') {
            const r = _openAS.apply(this, arguments);
            if ((tab || airSeaTab) === 'ROUTE') { try { attachCreateCalc(); } catch (e) { console.warn(e); } }
            return r;
        }
        const route = ((gameState.airSea && gameState.airSea.routes) || []).find(x => x.id === window._asEditId);
        if (!route) return _openAS.call(this, 'LIST');
        _openAS.call(this, 'ROUTE');                       // bangun kerangka modal & tab
        airSeaTab = 'EDIT';
        const tabs = [['BUILD', '🏗️ Bangun'], ['ROUTE', '🧭 Rute'], ['FLEET', '🛒 Armada'], ['LIST', '📋 Daftar']];
        document.getElementById('airsea-tabs').innerHTML = tabs.map(t => `<button class="secondary" style="flex:1;padding:6px 2px;font-size:11px;" onclick="openAirSeaModal('${t[0]}')">${t[1]}</button>`).join('');
        document.getElementById('airsea-body').innerHTML = editHtml(route);
        document.getElementById('airsea-modal').style.display = 'flex';
        asEditCalc();
    };
})();
