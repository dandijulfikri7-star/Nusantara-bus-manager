/* ===== Fase 2f: Editor lini bergaya BUS untuk KERETA, PESAWAT, KAPAL + Jadwal Keberangkatan Seharian =====
   - Tombol "Edit" membuka jendela yang sama bentuknya dengan Edit Trayek bus: nama, signage, kelompok, tarif,
     mode (headway / jumlah unit manual), Pola Jadwal (sama seharian / per 5 waktu), jam layanan, kebutuhan armada,
     armada terpasang (beli/tarik) dan urutan perhentian. Perubahan baru berlaku saat "Simpan" (Batal = tidak ada yang berubah).
   - Info Rute kereta + Info Rute pesawat/kapal punya "Jadwal Keberangkatan Seharian (24 Jam)" seperti bus.
   - Pola per 5 waktu benar-benar dipakai: jumlah unit yang dilepas dari depo/dermaga/gate mengikuti target per waktu,
     jarak antar-keberangkatan mengikuti headway waktu itu. Lini lama (tanpa pola) tidak berubah perilakunya. */
(function () {
    'use strict';
    const T = window._tx19;
    if (!T) { console.warn('20-editor-semua-moda: file 19 belum dimuat'); return; }
    const { esc, trainFleetNeed, asNeed, AS, miniRowHtml } = T;
    const $ = (id) => document.getElementById(id);
    const num = (v, d) => { const n = parseFloat(v); return isFinite(n) ? n : d; };
    const KIND_ICON = { TRAIN: '🚆', AIR: '✈️', SEA: '🚢' };
    const unitOf = (k) => k === 'TRAIN' ? 'Set' : AS[k].unit;

    const getEnt = (kind, id) => kind === 'TRAIN'
        ? (gameState.trainLines || []).find(l => l.id === id)
        : ((gameState.airSea && gameState.airSea.routes) || []).find(r => r.id === id);
    const kindOfRoute = (r) => r.kind === 'AIR' ? 'AIR' : 'SEA';
    const haveCount = (kind, e) => kind === 'TRAIN'
        ? (gameState.trains || []).filter(t => t.lineId === e.id).length
        : ((gameState.airSea && gameState.airSea.vehicles) || []).filter(v => v.routeId === e.id).length;
    const usesBands = (e) => e && (e.bandMode === 'BAND' || e.dispatchMode === 'MANUAL_FLEET' || e.dispatchMode === 'FIXED');

    // ==========================================
    // POLA JADWAL (sama seharian / per 5 waktu) — generik
    // ==========================================
    function cycleOf(kind, e) { return kind === 'TRAIN' ? trainFleetNeed(e, { headway: 60 }).cycle : asNeed(e, { headway: 60 }).cycle; }
    function txBand(kind, e, minute) {
        const band = getTimeBandByMinutes(minute);
        const mode = e.dispatchMode || 'HEADWAY';
        if (mode === 'FIXED' && window.FX && e.fixedTimes) { const f = FX.bandSetting(e, band, minute); return { band, mode, target: f.targetUnits, headway: f.headwayMin, cycle: Math.round(FX.cycle(e)) }; }
        const base = mode === 'MANUAL_FLEET' ? Math.max(1, parseInt(e.manualUnits) || 4) : Math.max(1, parseInt(e.headway) || 15);
        const sched = e.bandMode === 'BAND' ? (e.timeBandSchedule || getDefault5BandSchedule(mode, base)) : getFlatDaySchedule(mode, base);
        const raw = sched[band.id];
        const cyc = cycleOf(kind, e);
        if (mode === 'MANUAL_FLEET') {
            const t = raw !== undefined ? raw : base;
            return { band, mode, target: t, headway: t > 0 ? Math.max(2, Math.round(cyc / t)) : 999, cycle: cyc };
        }
        const hw = raw !== undefined ? raw : base;
        if (hw <= 0) return { band, mode, target: 0, headway: 999, cycle: cyc };
        return { band, mode, target: Math.max(1, Math.ceil(cyc / hw)), headway: hw, cycle: cyc };
    }
    window.txBand = txBand;

    // ---- dipakai simulasi ----
    window.trainEffHeadway = function (line) {
        if (!usesBands(line)) return line.headway;
        const s = txBand('TRAIN', line, gameState.gameMinutes);
        return s.headway >= 999 ? line.headway : s.headway;
    };
    const _ready = trainReadyToLeaveDepot;
    trainReadyToLeaveDepot = function (tr, line) {
        if (line && usesBands(line)) {
            const s = txBand('TRAIN', line, gameState.gameMinutes);
            const running = (gameState.trains || []).filter(t => t.lineId === line.id && t.opState === 'OPERATING').length;
            if (running >= s.target) return false;       // kuota unit untuk waktu ini sudah terpenuhi
        }
        return _ready.apply(this, arguments);
    };
    const _depart = startDeparture;
    startDeparture = function (veh, route, st) {
        if (route && usesBands(route)) {
            const s = txBand(kindOfRoute(route), route, gameState.gameMinutes);
            const moving = ((gameState.airSea && gameState.airSea.vehicles) || []).filter(v => v.routeId === route.id && v.state === 'MOVING').length;
            if (moving >= s.target) return;
        }
        return _depart.apply(this, arguments);
    };

    // ---- kartu lini: kebutuhan armada mengikuti pola (waktu sekarang) ----
    function miniFor(kind, e, have) {
        if (!usesBands(e)) {
            const n = kind === 'TRAIN' ? trainFleetNeed(e) : asNeed(e);
            return miniRowHtml(have, n.required, unitOf(kind), `${kind === 'TRAIN' ? 'headway' : 'interval'} ${n.hw} mnt`);
        }
        const s = txBand(kind, e, gameState.gameMinutes);
        const lbl = s.mode === 'MANUAL_FLEET' ? `target manual • ${s.band.label.replace(/^\S+\s/, '').replace(/\s*\(.*$/, '')}` : `${s.headway >= 999 ? 'libur' : s.headway + ' mnt'} • ${s.band.label.replace(/^\S+\s/, '').replace(/\s*\(.*$/, '')}`;
        return miniRowHtml(have, s.target, unitOf(kind), lbl);
    }
    window.trainFleetCardHtml = (tl, have) => miniFor('TRAIN', tl, have);
    window.airSeaFleetCardHtml = (r, have) => {
        const sig = r.signageText ? `<span class="route-signage-badge" style="background:${esc(r.signageColor || '#0ea5e9')}; color:${esc(r.signageTextColor || '#fff')}; margin-right:4px;">${esc(r.signageText)}</span>` : '';
        return (sig ? `<div style="margin-top:4px;">${sig}</div>` : '') + miniFor(kindOfRoute(r), r, have);
    };
    window.trainFleetStatRowHtml = function (line, have) {
        if (line.dispatchMode === 'FIXED') return `<div class="lini-stat-row"><span>Jadwal tetap (tanpa headway)</span><strong>${(line.fixedTimes || []).join(', ')}</strong></div>`;
        const s = usesBands(line) ? txBand('TRAIN', line, gameState.gameMinutes) : null;
        const n = s ? { required: s.target, hw: s.headway } : trainFleetNeed(line);
        const col = have >= n.required ? '#4ade80' : '#facc15';
        return `<div class="lini-stat-row"><span>Kebutuhan Armada (${n.hw >= 999 ? 'libur' : 'headway ' + n.hw + ' mnt'})</span><strong style="color:${col};">${have} / ${n.required} Set</strong></div>`;
    };

    // ==========================================
    // JADWAL KEBERANGKATAN SEHARIAN (24 jam)
    // ==========================================
    function buildHourly(kind, e, off, list) {
        const hourly = {}; for (let h = 0; h < 24; h++) hourly[h] = [];
        if (list) {
            list.forEach(t => { const p = String(t).split(/[:.]/), cur = Math.floor((+p[0] * 60 + +p[1] + off) % 1440), hh = Math.floor(cur / 60), mm = String(cur % 60).padStart(2, '0'); hourly[hh].push({ mm, full: `${String(hh).padStart(2, '0')}:${mm}`, tot: cur }); });
            Object.values(hourly).forEach(L => L.sort((a, b) => a.tot - b.tot));
            return { hourly, total: list.length };
        }
        const st = e.startTime || '05:00', en = e.endTime || '22:00';
        const startMin = timeStrToMinutes(st), dur = getOperatingDurationMinutes(st, en);
        const seen = new Set(); let el = 0, guard = 0, total = 0;
        while (el <= dur && guard < 1500) {
            guard++;
            const abs = (startMin + el) % 1440;
            const s = txBand(kind, e, abs);
            if (s.target <= 0 || s.headway >= 999) { el += 30; continue; }
            const cur = (((Math.floor(abs + off)) % 1440) + 1440) % 1440;
            if (!seen.has(cur)) {
                seen.add(cur); total++;
                const hh = Math.floor(cur / 60), mm = String(cur % 60).padStart(2, '0');
                hourly[hh].push({ mm, full: `${String(hh).padStart(2, '0')}:${mm}`, tot: cur });
            }
            el += Math.max(1, s.headway);
        }
        return { hourly, total };
    }
    function mergeHourly(a, b) {
        const hourly = {}; let total = 0;
        for (let h = 0; h < 24; h++) { hourly[h] = a.hourly[h].concat(b.hourly[h]).sort((x, y) => x.tot - y.tot); total += hourly[h].length; }
        return { hourly, total };
    }
    function hourRowsHtml(hourly) {
        const curMin = Math.floor(gameState.gameMinutes % 1440), curHour = Math.floor(curMin / 60);
        let next = null;
        for (let o = 0; o < 24 && next === null; o++) {
            const h = (curHour + o) % 24;
            for (const it of (hourly[h] || [])) { if (o === 0 && it.tot < curMin) continue; next = it.tot; break; }
        }
        let rows = '';
        for (let h = 0; h < 24; h++) {
            const en = hourly[h] || [];
            const chips = en.length ? en.map(e => `<span class="min-chip ${e.tot === next ? 'next-dep' : ''}" title="Berangkat pukul ${e.full} WIB">${e.mm}</span>`).join('') : '<span style="color:#475569; font-size:9.5px;">—</span>';
            rows += `<div class="fullday-hour-row ${h === curHour ? 'current-hour' : ''} ${en.length ? '' : 'inactive-hour'}"><div class="fullday-hour-col">${String(h).padStart(2, '0')}</div><div class="fullday-mins-col">${chips}</div></div>`;
        }
        return rows;
    }
    const schedState = {};
    function schedBox(kind, e, selectHtml, tabs, active, data, info) {
        const boxId = `txs-${kind}-${e.id}`;
        return `<div class="fullday-sched-box" id="${boxId}">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">
                <strong style="font-size:11.5px; color:#4ade80;">📅 Jadwal Keberangkatan Seharian (24 Jam)</strong>
                <span style="font-size:10px; color:#94a3b8;">Total: <b style="color:#f8fafc;">${data.total} Jadwal</b> • ${info}</span>
            </div>
            ${selectHtml || ''}
            <div class="dir-tab-row">${tabs.map((t, i) => `<button type="button" class="dir-tab-btn ${i === active ? 'active' : ''}" onclick="txSchedSet('${kind}','${e.id}',${t.stop ? `'${t.stop}'` : 'null'},${i})">${t.label}</button>`).join('')}</div>
            <div style="display:flex; justify-content:space-between; font-size:9.5px; color:#94a3b8; margin-top:6px; padding:0 4px;"><span>JAM</span><span>MENIT KEBERANGKATAN (HIJAU = BERIKUTNYA)</span></div>
            <div class="fullday-hour-grid">${hourRowsHtml(data.hourly)}</div>
        </div>`;
    }
    function infoText(kind, e) {
        if (!usesBands(e)) { const n = kind === 'TRAIN' ? trainFleetNeed(e) : asNeed(e); return `${kind === 'TRAIN' ? 'Headway' : 'Interval'} <b>${n.hw} mnt</b>`; }
        return e.dispatchMode === 'MANUAL_FLEET' ? '<b>Target unit per waktu</b>' : '<b>Headway per 5 waktu</b>';
    }
    function trainSched(line) {
        const sts = (line.nodes || []).filter(n => n.type === 'STATION');
        if (sts.length < 2) return '<div class="fullday-sched-box" style="font-size:10.5px; color:#facc15;">Lini belum punya cukup stasiun.</div>';
        const stt = schedState['TRAIN' + line.id] || {};
        const cur = sts.find(n => n.stationId === stt.stop) || sts[0];
        const loop = line.pattern === 'LOOP';
        const tab = loop ? 0 : (stt.tab != null ? Math.min(2, stt.tab) : 0);
        const cum = [0]; for (let i = 1; i < sts.length; i++) cum.push(cum[i - 1] + map.distance(sts[i - 1].coords, sts[i].coords));
        const tot = cum[cum.length - 1] || 1, frac = cum[sts.indexOf(cur)] / tot;
        const nd = trainFleetNeed(line, { headway: 60 }), run = nd.run;
        const half = Math.round(Math.max(2, num(trainEffHeadway(line), 10)) / 2);
        const fx = line.dispatchMode === 'FIXED';
        const A = buildHourly('TRAIN', line, frac * run, fx ? line.fixedTimes || [] : null), B = loop ? A : buildHourly('TRAIN', line, (1 - frac) * run + (fx ? 0 : half), fx ? (line.fixedTimesB && line.fixedTimesB.length ? line.fixedTimesB : line.fixedTimes || []) : null);
        const data = tab === 0 ? A : (tab === 1 ? B : mergeHourly(A, B));
        const sel = `<div style="margin-top:6px;"><label style="margin-top:0; font-size:10px; color:#94a3b8;">Pilih Stasiun untuk Cek Jam Keberangkatan:</label>
            <select style="font-size:11px; padding:5px 7px; margin-top:3px;" onchange="txSchedSet('TRAIN','${line.id}',this.value,${tab})">${sts.map(n => `<option value="${n.stationId}" ${n.stationId === cur.stationId ? 'selected' : ''}>🚉 ${esc(n.name)}</option>`).join('')}</select></div>`;
        const tabs = loop ? [{ label: '🔁 Satu Putaran (Loop)', stop: cur.stationId }] : [
            { label: `➡️ Arah ${esc(sts[sts.length - 1].name)}`, stop: cur.stationId },
            { label: `⬅️ Arah ${esc(sts[0].name)}`, stop: cur.stationId },
            { label: '📅 Dua Arah', stop: cur.stationId }];
        return schedBox('TRAIN', line, sel, tabs, tab, data, infoText('TRAIN', line));
    }
    function asSched(r) {
        const kind = kindOfRoute(r);
        const A = hubById(r.fromId), B = hubById(r.toId);
        const stt = schedState[kind + r.id] || {};
        const tab = stt.tab != null ? Math.min(2, stt.tab) : 0;
        const cyc = cycleOf(kind, r);
        const dA = buildHourly(kind, r, 0), dB = buildHourly(kind, r, cyc / 2);
        const data = tab === 0 ? dA : (tab === 1 ? dB : mergeHourly(dA, dB));
        const nm = (h) => h ? esc(h.name.replace('Bandara ', '').replace('Pelabuhan ', '')) : '?';
        const tabs = [{ label: `➡️ Dari ${nm(A)}` }, { label: `⬅️ Dari ${nm(B)}` }, { label: '📅 Dua Arah' }];
        return schedBox(kind, r, '', tabs, tab, data, infoText(kind, r));
    }
    window.txSchedSet = function (kind, id, stop, tab) {
        schedState[kind + id] = { stop: stop || (schedState[kind + id] || {}).stop, tab };
        const e = getEnt(kind, id); const box = $(`txs-${kind}-${id}`);
        if (!e || !box) return;
        box.outerHTML = kind === 'TRAIN' ? trainSched(e) : asSched(e);
    };

    // jadwal di Info Rute Kereta
    const _openDetail = openTrainLineDetailModal;
    openTrainLineDetailModal = function (id) {
        const r = _openDetail.apply(this, arguments);
        try {
            const line = getEnt('TRAIN', id), body = $('lini-modal-body');
            if (line && body && !body.querySelector('[id^="txs-TRAIN-"]')) {
                const card = body.querySelector('.lini-detail-card') || body;
                card.insertAdjacentHTML('beforeend', `<div style="margin-top:10px;">${trainSched(line)}</div>`);
            }
        } catch (e) { console.warn('jadwal kereta', e); }
        return r;
    };
    window.openTrainLineInfo = function (id) { trainInfoRuteEditMode = false; openTrainLineDetailModal(id); };

    // ==========================================
    // INFO RUTE PESAWAT / KAPAL (+ jadwal)
    // ==========================================
    window.openAirSeaRouteInfo = function (rid) {
        const r = getEnt('AIR', rid) || getEnt('SEA', rid);
        if (!r) return;
        const kind = kindOfRoute(r), icon = KIND_ICON[kind];
        window._trainInfoLineId = null; window._busInfoRouteId = null;
        const A = hubById(r.fromId), B = hubById(r.toId);
        const vs = (gameState.airSea.vehicles || []).filter(v => v.routeId === r.id);
        const col = r.signageColor || (kind === 'AIR' ? '#0ea5e9' : '#0891b2'), fg = r.signageTextColor || '#ffffff';
        const code = r.signageText || (kind === 'AIR' ? '✈' : '⚓');
        const s = usesBands(r) ? txBand(kind, r, gameState.gameMinutes) : null;
        const n = asNeed(r); const need = s ? s.target : n.required;
        const nodeRow = (h) => h ? `<div class="lini-stop-node" onclick="closeModal('lini-detail-modal'); openAirSeaHub('${h.id}');">
                <div class="lini-stop-line-seg" style="background:${col};"></div><div class="lini-stop-ring" style="border-color:${col};"></div>
                <div style="display:flex; align-items:center; flex-wrap:wrap; min-width:0;"><strong style="font-size:11.5px; color:#f8fafc;">${esc(h.name)}</strong></div></div>` : '';
        const chips = vs.length ? vs.map(v => { const m = getAirSeaModel(v.modelId); return `<span class="active-fleet-chip" style="cursor:pointer;" onclick="closeModal('lini-detail-modal'); openAirSeaVehicle('${v.id}')">${v.state === 'MOVING' ? '🟢' : '🅿️'} <b>${esc(v.code)}</b> • ${esc(m.name)}</span>`; }).join(' ')
            : '<span style="font-size:10px; color:#facc15;">Belum ada armada di rute ini.</span>';
        $('lini-modal-title').innerText = `${icon} Info Rute ${kind === 'AIR' ? 'Pesawat' : 'Kapal'} — ${r.name}`;
        $('lini-modal-body').innerHTML = `<div class="lini-detail-card" style="margin-top:0;">
            <div class="lini-header-bar">
                <div style="display:flex; align-items:center; gap:8px; min-width:0;">
                    <span class="lini-circle-badge" style="background:${esc(col)}; color:${esc(fg)};">${esc(code)}</span>
                    <div style="min-width:0;"><strong style="font-size:13.5px; color:#f8fafc; display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${esc(r.name)}</strong>
                    <span style="font-size:10px; color:#94a3b8;">${kind === 'AIR' ? 'Penerbangan' : 'Pelayaran'} • ${r.startTime} - ${r.endTime} WIB • Tarif Rp ${r.fare.toLocaleString('id-ID')}</span></div>
                </div>
                <div style="display:flex; gap:5px; flex-shrink:0;"><button class="warning" style="padding:5px 8px; font-size:11px;" onclick="closeModal('lini-detail-modal'); openAirSeaRouteEditor('${r.id}')">✏️ Edit Rute</button></div>
            </div>
            <div class="lini-stat-row"><span>Pendapatan Hari Ini</span><strong style="color:#4ade80;">+Rp ${Math.round(r.revToday || 0).toLocaleString('id-ID')}</strong></div>
            <div class="lini-stat-row"><span>Penumpang Hari Ini</span><strong>${(r.paxToday || 0).toLocaleString('id-ID')} pnp</strong></div>
            <div class="lini-stat-row"><span>Jarak & Waktu Tempuh</span><strong>${r.distanceKm.toFixed(0)} km (siklus pergi-pulang ${Math.round(n.cycle / 60 * 10) / 10} jam)</strong></div>
            <div class="lini-stat-row"><span>Kebutuhan Armada ${s ? '(waktu ini)' : `(interval ${n.hw} mnt)`}</span><strong style="color:${vs.length >= need ? '#4ade80' : '#facc15'};">${vs.length} / ${need} ${unitOf(kind)}</strong></div>
            <div style="margin-top:8px;"><div style="font-size:10px; color:#94a3b8; margin-bottom:4px;">Armada di Rute (${vs.length} unit):</div><div style="display:flex; flex-wrap:wrap; gap:4px;">${chips}</div></div>
            <div style="margin-top:10px;"><strong style="font-size:12px; color:#38bdf8;">${kind === 'AIR' ? '🛬 Bandara' : '⚓ Pelabuhan'} (2)</strong></div>
            <div class="lini-stops-timeline">${nodeRow(A)}${nodeRow(B)}</div>
            <div style="margin-top:10px;">${asSched(r)}</div>
        </div>`;
        $('lini-detail-modal').style.display = 'flex';
    };

    // ==========================================
    // EDITOR BERGAYA BUS
    // ==========================================
    let X = null;       // { kind, id, d }
    function ensureModal() {
        if ($('tx-edit-modal')) return;
        const m = document.createElement('div');
        m.id = 'tx-edit-modal'; m.className = 'modal-overlay';
        m.innerHTML = '<div class="modal-box"><div class="modal-header"><strong id="tx-edit-title" style="font-size:14px; color:#f59e0b;"></strong><button class="danger" style="padding:3px 8px;" onclick="txCancel()">✕</button></div><div id="tx-edit-body"></div></div>';
        document.body.appendChild(m);
    }
    function makeDraft(kind, e) {
        const have = haveCount(kind, e);
        const mode = e.dispatchMode || 'HEADWAY';
        const units = Math.max(1, parseInt(e.manualUnits) || have || 4);
        const base = mode === 'MANUAL_FLEET' ? units : (parseInt(e.headway) || 15);
        const d = {
            name: e.name, sigText: e.signageText || '', sigColor: e.signageColor || (kind === 'AIR' ? '#0ea5e9' : (kind === 'SEA' ? '#0891b2' : '#0ea5e9')),
            sigTColor: e.signageTextColor || '#ffffff', group: e.customGroup || '', fare: e.fare, mode, headway: e.headway, units,
            bandMode: e.bandMode === 'BAND' ? 'BAND' : 'DAY',
            sched: e.timeBandSchedule ? Object.assign({}, e.timeBandSchedule) : getDefault5BandSchedule(mode, base),
            start: e.startTime, end: e.endTime
        };
        if (kind === 'TRAIN') {
            T.ensureSaved(e);
            d.type = e.serviceType; d.pattern = e.pattern || 'PP';
            d.nodes = JSON.parse(JSON.stringify(e.nodes || []));
            d.fareScheme = { fareMode: e.fareMode || 'FLAT', fareBase: e.fareBase, fareFreeKm: e.fareFreeKm, farePerKm: e.farePerKm };
        } else { d.fromId = e.fromId; d.toId = e.toId; }
        return d;
    }
    function openTx(kind, id) {
        const e = getEnt(kind, id); if (!e) return;
        ensureModal();
        ['lini-detail-modal', 'airsea-modal'].forEach(m => { const el = $(m); if (el) el.style.display = 'none'; });
        X = { kind, id, d: makeDraft(kind, e) };
        if (window.FX && kind === 'TRAIN') FX.loadDraft('tx', e);
        txRender();
        $('tx-edit-modal').style.display = 'flex';
    }
    window.openTrainLineEditor = (id) => openTx('TRAIN', id);
    window.openAirSeaRouteEditor = (id) => { const r = getEnt('AIR', id) || getEnt('SEA', id); if (r) openTx(kindOfRoute(r), id); };
    toggleTrainInfoRuteEditMode = function (id) { trainInfoRuteEditMode = false; openTrainLineEditor(id); };

    // ---- baca isi form ke draft ----
    function txRead() {
        if (!X || !$('tx-name')) return;
        const d = X.d, g = (id) => { const el = $(id); return el ? el.value : undefined; };
        d.name = g('tx-name'); d.sigText = g('tx-sig-text'); d.sigColor = g('tx-sig-color'); d.sigTColor = g('tx-sig-tcolor');
        d.group = g('tx-group'); d.fare = g('tx-fare'); d.mode = g('tx-mode') || d.mode; d.headway = g('tx-hw'); d.units = g('tx-units');
        d.bandMode = g('tx-bandmode') || d.bandMode; d.start = g('tx-start'); d.end = g('tx-end');
        const sch = {}; TIME_BANDS.forEach(tb => { const el = $('tx-band-' + tb.id); sch[tb.id] = el ? Math.max(0, parseInt(el.value) || 0) : (d.sched[tb.id] || 0); });
        d.sched = sch;
        if (X.kind === 'TRAIN') {
            if (g('tx-type')) d.type = g('tx-type');
            d.fareScheme = readTrainFareScheme('tx-fare', d.fareScheme);
        } else { if (g('tx-from')) d.fromId = g('tx-from'); if (g('tx-to')) d.toId = g('tx-to'); }
    }
    function pseudo() {
        const e = getEnt(X.kind, X.id), d = X.d;
        const p = Object.assign({}, e, {
            name: d.name, headway: Math.max(2, num(d.headway, e.headway || 15)), startTime: d.start || e.startTime, endTime: d.end || e.endTime,
            dispatchMode: d.mode, bandMode: d.bandMode, timeBandSchedule: d.sched, manualUnits: Math.max(1, parseInt(d.units) || 4)
        });
        if (d.mode === 'FIXED' && window.FX && X.kind === 'TRAIN') { const q = FX.readDraft('tx'); p.fixedTimes = q.times.slice(); p.fixedTimesB = q.customB ? q.timesB.slice() : []; p.fixedDays = q.days.map(x => !!x); FX.invalidate(p); }
        if (X.kind === 'TRAIN') { p.serviceType = d.type; p.pattern = d.pattern; p.nodes = d.nodes; }
        else {
            const A = hubById(d.fromId), B = hubById(d.toId);
            p.fromId = d.fromId; p.toId = d.toId;
            if (A && B && A !== B) p.distanceKm = airSeaKm(hubCoords(A), hubCoords(B));
        }
        return p;
    }
    function bandShort(tb) { return tb.label.replace(/^\S+\s/, '').replace(/\s*\(.*$/, ''); }
    function txCalc() {
        const box = $('tx-calc'); if (!box || !X) return;
        const kind = X.kind, p = pseudo(), have = haveCount(kind, getEnt(kind, X.id)), unit = unitOf(kind);
        const cur = txBand(kind, p, gameState.gameMinutes);
        const opMin = getOperatingDurationMinutes(p.startTime || '05:00', p.endTime || '22:00');
        const col = have >= cur.target ? '#4ade80' : '#facc15';
        let km = '';
        if (kind === 'TRAIN') { const n = trainFleetNeed(p, { headway: 60 }); km = `Jarak: <b>${n.approx ? '≈ ' : ''}${n.km.toFixed(1)} km</b>${p.pattern === 'LOOP' ? ' (loop)' : ' (satu arah)'} • `; }
        else km = `Jarak: <b>${num(p.distanceKm, 0).toFixed(0)} km</b> • `;
        let chips = '';
        if (usesBands(p)) {
            chips = `<div style="display:flex; flex-wrap:wrap; gap:4px; margin-top:5px;">${TIME_BANDS.map(tb => {
                const s = txBand(kind, p, (tb.startHour || 0) * 60 + 1);
                return `<span style="font-size:9.5px; background:#0f172a; border:1px solid #334155; border-radius:5px; padding:2px 5px;">${tb.label.split(' ')[0]} ${bandShort(tb)}: <b style="color:${s.target > 0 ? '#f8fafc' : '#64748b'};">${s.target > 0 ? s.target + ' ' + unit : 'libur'}</b>${s.target > 0 && s.headway < 999 ? ` <span style="color:#94a3b8;">(${s.headway}′)</span>` : ''}</span>`;
            }).join('')}</div>`;
        }
        box.innerHTML = `<div style="display:flex; justify-content:space-between; margin-bottom:3px;">
                <span style="color:#38bdf8; font-weight:700;">🧮 ${p.dispatchMode === 'MANUAL_FLEET' ? `Target Unit Manual (${esc(bandShort(cur.band))}):` : `Kebutuhan Armada Ideal (${esc(bandShort(cur.band))}):`}</span>
                <strong style="color:${col}; font-size:12px;">${cur.target} ${unit}</strong></div>
            <div style="color:#cbd5e1; font-size:10px; line-height:1.4;">Saat ini punya <b style="color:${col};">${have} ${unit}</b>${have >= cur.target ? ' ✅ cukup' : ` • ⚠️ kurang <b>${cur.target - have}</b>`}<br>
                ${km}Siklus: <b>${cur.cycle} menit</b> • Operasional: <b>${(opMin / 60).toFixed(1)} jam/hari</b></div>${chips}`;
    }
    window.txOnInput = function () { if (!X) return; txRead(); txCalc(); const pv = $('tx-sig-preview'); if (pv) { pv.innerText = X.d.sigText || '•'; pv.style.background = X.d.sigColor; pv.style.color = X.d.sigTColor; } };
    window.txOnMode = function () {
        txRead(); const d = X.d;
        const base = d.mode === 'MANUAL_FLEET' ? (parseInt(d.units) || 4) : (parseInt(d.headway) || 15);
        d.sched = getDefault5BandSchedule(d.mode, base);
        txRender();
    };
    window.txOnBandMode = function () { txRead(); txRender(); };
    window.txRush = function () {
        txRead(); const d = X.d;
        const base = d.mode === 'MANUAL_FLEET' ? (parseInt(d.units) || 4) : (parseInt(d.headway) || 15);
        d.sched = getDefault5BandSchedule(d.mode, base); txRender();
        showToast('✨ Pola Rush Hour (Pagi & Sore padat, Siang landai, Malam & Dini hari hemat) diterapkan!');
    };
    const _calcBus = updateEditRouteFleetCalc;
    updateEditRouteFleetCalc = function () {
        const m = $('tx-edit-modal');
        if (X && m && m.style.display !== 'none') return window.txOnInput();
        return _calcBus.apply(this, arguments);
    };

    // ---- daftar perhentian ----
    function trainNodesHtml(d) {
        const rt = railTypeForService(d.type);
        const rows = d.nodes.map((n, i) => {
            let warn = '';
            if (i > 0) {
                try { findBuiltRailPathBetweenStations(d.nodes[i - 1].coords, n.coords, rt); if (!lastRailPathConnected) warn = ' <span style="color:#fca5a5; font-size:9px;" title="Belum ada rel yang menyambungkan stasiun ini dengan stasiun sebelumnya">⚠️ belum tersambung rel</span>'; } catch (e) { }
            }
            return `<div class="info-edit-node-row"><span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;"><b>${i + 1}.</b> 🚉 ${esc(n.name)}${warn}</span>
                <div class="info-edit-node-btns">
                    <button type="button" class="secondary" title="Tambah stasiun ini lagi (balik arah)" onclick="txNodeOp('dup',${i})">⧉</button>
                    <button type="button" class="secondary" onclick="txNodeOp('up',${i})" ${i === 0 ? 'disabled' : ''}>▲</button>
                    <button type="button" class="secondary" onclick="txNodeOp('down',${i})" ${i === d.nodes.length - 1 ? 'disabled' : ''}>▼</button>
                    <button type="button" class="danger" onclick="txNodeOp('del',${i})">✕</button>
                </div></div>`;
        }).join('');
        const opts = (gameState.trainStations || []).filter(s => stationRailType(s) === rt).map(s => `<option value="${s.id}">🚉 ${esc(s.name)} (${s.platforms || 2}P)</option>`).join('');
        return `<div style="display:flex; justify-content:space-between; align-items:center; margin-top:10px; margin-bottom:4px; gap:4px; flex-wrap:wrap;">
                <h4 style="font-size:12px; color:#38bdf8;">Urutan Stasiun KA (${d.nodes.length})</h4>
                <div style="display:flex; gap:4px;">
                    <button type="button" class="${d.pattern === 'LOOP' ? 'warning' : 'secondary'}" style="padding:3px 7px; font-size:10px;" onclick="txNodeOp('loop')">${d.pattern === 'LOOP' ? '🔁 Looping: ON' : '↔️ Pulang-Pergi'}</button>
                    <button type="button" class="secondary" style="padding:3px 7px; font-size:10px;" onclick="txNodeOp('rev')">🔄 Balik Urutan</button>
                    <button type="button" class="secondary" style="padding:3px 7px; font-size:10px;" onclick="txNodeOp('ret')" title="Salin stasiun perjalanan pulang agar bisa diatur manual">↩️ Jalur Balik</button>
                </div></div>
            <div style="max-height:190px; overflow-y:auto; margin-bottom:6px;">${rows}</div>
            <div style="display:flex; gap:5px; margin-bottom:6px;">
                <select id="tx-add-station" style="margin-top:0; flex:1;">${opts || '<option value="">Belum ada stasiun di jalur ini</option>'}</select>
                <select id="tx-add-pos" style="margin-top:0; flex:0.8;"><option value="end">Di akhir</option><option value="0">Di awal</option>${d.nodes.map((n, i) => `<option value="${i + 1}">Setelah ${i + 1}</option>`).join('')}</select>
                <button type="button" class="success" style="padding:5px 8px; font-size:10px;" onclick="txNodeOp('add')">+ Tambah</button>
                <button type="button" class="secondary" style="padding:5px 8px; font-size:10px;" onclick="txNodeOp('pick')">📍 Ketuk Peta</button>
            </div>
            <div style="font-size:9.5px; color:#94a3b8;">Kereta hanya berjalan di rel yang sudah dibangun. Stasiun yang belum tersambung rel ditandai ⚠️ dan lini tidak bisa disimpan sebelum tersambung.</div>`;
    }
    function airSeaNodesHtml(d) {
        const kind = X.kind, e = getEnt(kind, X.id);
        const hubs = hubList(kind).slice();
        [e.fromId, e.toId, d.fromId, d.toId].forEach(id => { const h = hubById(id); if (h && !hubs.includes(h)) hubs.push(h); });
        const opts = (cur) => hubs.map(h => `<option value="${h.id}" ${h.id === cur ? 'selected' : ''}>${esc(h.name)}</option>`).join('');
        return `<div style="display:flex; justify-content:space-between; align-items:center; margin-top:10px; margin-bottom:4px;">
                <h4 style="font-size:12px; color:#38bdf8;">${kind === 'AIR' ? '🛬 Bandara Asal & Tujuan' : '⚓ Pelabuhan Asal & Tujuan'}</h4>
                <button type="button" class="secondary" style="padding:3px 7px; font-size:10px;" onclick="txNodeOp('swap')">🔄 Tukar Arah</button></div>
            <div class="form-row-2"><div><label style="margin-top:0;">Dari</label><select id="tx-from" onchange="txOnInput()">${opts(d.fromId)}</select></div>
            <div><label style="margin-top:0;">Ke</label><select id="tx-to" onchange="txOnInput()">${opts(d.toId)}</select></div></div>
            <div style="font-size:9.5px; color:#94a3b8; margin-top:4px;">Mengganti asal/tujuan memindahkan semua unit ke asal yang baru (penumpang di atas armada dianggap turun) dan menghitung ulang jalur ${kind === 'SEA' ? 'laut' : 'udara'}.</div>`;
    }
    window.txNodeOp = function (op, i) {
        txRead(); const d = X.d;
        if (X.kind === 'TRAIN') {
            const mkNode = (st) => ({ type: 'STATION', stationId: st.id, name: st.name, coords: [...st.coords], elevation: st.elevation || 0 });
            if (op === 'up' && i > 0) [d.nodes[i - 1], d.nodes[i]] = [d.nodes[i], d.nodes[i - 1]];
            else if (op === 'down' && i < d.nodes.length - 1) [d.nodes[i + 1], d.nodes[i]] = [d.nodes[i], d.nodes[i + 1]];
            else if (op === 'del') { if (d.nodes.length <= 2) { showToast('⚠️ Lini kereta minimal harus memiliki 2 stasiun!'); return; } d.nodes.splice(i, 1); }
            else if (op === 'dup') d.nodes.splice(i + 1, 0, JSON.parse(JSON.stringify(d.nodes[i])));
            else if (op === 'rev') { d.nodes.reverse(); showToast('🔄 Urutan stasiun dibalik.'); }
            else if (op === 'loop') d.pattern = d.pattern === 'LOOP' ? 'PP' : 'LOOP';
            else if (op === 'ret') {
                if (d.nodes.length < 3) { showToast('Butuh minimal 3 stasiun.'); return; }
                d.nodes.push(...d.nodes.slice(1, -1).reverse().map(n => JSON.parse(JSON.stringify(n)))); d.pattern = 'LOOP';
                showToast('↩️ Jalur balik disalin & Looping aktif. Ubah sesuai keinginan lalu Simpan.');
            } else if (op === 'add') {
                const sel = $('tx-add-station'); const st = sel && (gameState.trainStations || []).find(s => s.id === sel.value);
                if (!st) return;
                const pos = ($('tx-add-pos') || {}).value || 'end';
                if (pos === 'end') d.nodes.push(mkNode(st)); else d.nodes.splice(Math.max(0, Math.min(d.nodes.length, parseInt(pos) || 0)), 0, mkNode(st));
            } else if (op === 'pick') {
                window._txPicking = { pos: ($('tx-add-pos') || {}).value || 'end' };
                infoRuteTrainPickStationLineId = X.id;
                $('tx-edit-modal').style.display = 'none';
                const b = $('action-banner');
                if (b) { b.style.display = 'block'; b.style.background = '#0284c7'; b.style.color = '#fff'; b.innerText = '🚉 Ketuk Stasiun KA di peta untuk menambahkannya ke lini (urutan ikut posisi yang dipilih)!'; }
                return;
            }
        } else if (op === 'swap') { const t = d.fromId; d.fromId = d.toId; d.toId = t; }
        txRender();
    };
    const _pickHandler = handlePickStationForTrainInfoRute;
    handlePickStationForTrainInfoRute = function (stationId) {
        if (!window._txPicking || !X) return _pickHandler.apply(this, arguments);
        const pick = window._txPicking; window._txPicking = null; infoRuteTrainPickStationLineId = null;
        const b = $('action-banner'); if (b) b.style.display = 'none';
        const st = (gameState.trainStations || []).find(s => s.id === stationId);
        if (st) {
            const nd = { type: 'STATION', stationId: st.id, name: st.name, coords: [...st.coords], elevation: st.elevation || 0 };
            if (pick.pos === 'end') X.d.nodes.push(nd); else X.d.nodes.splice(Math.max(0, Math.min(X.d.nodes.length, parseInt(pick.pos) || 0)), 0, nd);
            showToast(`🚉 ${st.name} ditambahkan ke draf lini.`);
        }
        $('tx-edit-modal').style.display = 'flex'; txRender();
    };

    // pilihan jumlah gerbong mengikuti batas min/maks model (mis. LRT Jakarta 2-4, MRT 4-8)
    function coachOptsHtml(m) {
        if (!m) return '<option value="8">8 Grb</option>';
        const lo = m.minCoaches || 2, hi = m.maxCoaches || 14, def = m.defaultCoaches || 8;
        let o = '';
        for (let c = lo; c <= hi; c++) o += `<option value="${c}" ${c === def ? 'selected' : ''}>${c} Grb</option>`;
        return o;
    }
    window.txCoachOpts = function () {
        const ms = $('tx-buy-model'), cs = $('tx-buy-coaches'); if (!ms || !cs) return;
        cs.innerHTML = coachOptsHtml(BUS_MODELS.find(m => m.id === ms.value));
    };

    // ---- render editor ----
    function fleetBuyHtml(kind, e) {
        const have = haveCount(kind, e);
        let controls;
        if (kind === 'TRAIN') {
            const models = BUS_MODELS.filter(m => m.category === 'TRAIN' && (m.trainService || 'KRL') === X.d.type);
            const all = models.length ? models : BUS_MODELS.filter(m => m.category === 'TRAIN');
            controls = `<select id="tx-buy-model" onchange="txCoachOpts()" style="margin-top:0; flex:1.5;">${all.map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join('')}</select>
                <select id="tx-buy-coaches" style="margin-top:0; flex:0.8;">${coachOptsHtml(all[0])}</select>`;
        } else {
            controls = `<select id="tx-buy-model" style="margin-top:0; flex:1;">${AIR_MODELS.filter(m => m.kind === kind).map(m => `<option value="${m.id}">${esc(m.op)} ${esc(m.name)} — ${formatJtOrM(m.price)}</option>`).join('')}</select>`;
        }
        return `<div class="card" style="margin-top:8px; background:#131b2e;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:5px;">
                <span style="font-size:12px; font-weight:700;">Armada Terpasang: <span style="color:#4ade80;">${have} Unit</span></span>
                <button class="danger" style="padding:4px 8px;" onclick="txFleet('remove')">- Tarik 1</button></div>
            <div style="display:flex; gap:4px; align-items:center;">${controls}<button class="success" style="padding:5px 8px; font-size:10px;" onclick="txFleet('add')">+ Beli 1</button></div></div>`;
    }
    window.txFleet = function (op) {
        txRead(); const kind = X.kind, e = getEnt(kind, X.id); if (!e) return;
        if (kind === 'TRAIN') {
            if (op === 'add') {
                if (!e.pathCoords || e.pathCoords.length < 2) { showToast('Simpan lini dulu agar jalurnya terbentuk.'); return; }
                const model = BUS_MODELS.find(m => m.id === ($('tx-buy-model') || {}).value); if (!model) return;
                const cfg = getTrainConfigByCoaches(model, parseInt(($('tx-buy-coaches') || {}).value) || model.defaultCoaches || 8), coaches = cfg.coachCount;
                if (gameState.money < cfg.unitPrice) { showToast(`Kas tidak cukup! Butuh ${formatJtOrM(cfg.unitPrice)}.`); return; }
                deployTrainSetToLine(model, e, coaches);
                showToast(`🚆 1 rangkaian ${model.name} (${coaches} gerbong) ditambahkan!`);
            } else {
                const lt = (gameState.trains || []).filter(t => t.lineId === e.id); if (!lt.length) return;
                const rem = lt[lt.length - 1];
                if (rem.marker && map && map.hasLayer(rem.marker)) map.removeLayer(rem.marker);
                gameState.trains = gameState.trains.filter(t => t.id !== rem.id);
                const refund = Math.floor(getTrainConfigByCoaches(rem.model, rem.coachCount || 8).unitPrice * 0.7); gameState.money += refund;
                showToast(`🗑️ 1 rangkaian ditarik (Refund ${formatJtOrM(refund)}).`);
            }
            renderTrainTabContent();
        } else {
            if (op === 'add') { const mid = ($('tx-buy-model') || {}).value; if (!mid) return; buyAirSeaVehicle(mid, e.id); }
            else { const vs = gameState.airSea.vehicles.filter(v => v.routeId === e.id); if (!vs.length) return; sellAirSeaVehicle(vs[vs.length - 1].id); }
            const am = $('airsea-modal'); if (am) am.style.display = 'none';
            try { renderAsInfo('trayek', kind === 'AIR' ? 'plane' : 'ship'); } catch (er) { }
        }
        try { updateHUD(); } catch (er) { }
        saveGameToLocalStorage(false);
        txRender();
    };

    function txRender() {
        const kind = X.kind, e = getEnt(kind, X.id), d = X.d, body = $('tx-edit-body');
        if (!e || !body) return;
        const isT = kind === 'TRAIN', manual = d.mode === 'MANUAL_FLEET';
        $('tx-edit-title').innerText = `🗺️ Edit ${isT ? 'Lini KA' : (kind === 'AIR' ? 'Rute Pesawat' : 'Rute Kapal')}: ${e.name}`;
        const unit = unitOf(kind).toLowerCase();
        const baseVal = manual ? (parseInt(d.units) || 4) : (parseInt(d.headway) || 15);
        const rowsHtml = render5BandInputsHTML('tx', d.mode, d.sched || getDefault5BandSchedule(d.mode, baseVal));
        const groupList = isT ? `<datalist id="tx-group-list">${trainGroupNames().map(g => `<option value="${esc(g)}">`).join('')}</datalist>` : '';
        const typeSel = isT ? `<label>Jenis Lini</label><select id="tx-type" onchange="txOnInput()">${TRAIN_GROUPS.filter(g => g[0] !== 'ALL').map(g => `<option value="${g[0]}" ${d.type === g[0] ? 'selected' : ''}>${g[1]}</option>`).join('')}</select>` : '';
        const fareExtra = isT ? trainFareFieldsHtml('tx-fare', Object.assign({}, e, d.fareScheme, { fare: parseInt(d.fare) || e.fare })) : '';
        body.innerHTML = `
            <label>Nama ${isT ? 'Lini' : 'Rute'}</label>
            <input type="text" id="tx-name" value="${esc(d.name)}" oninput="txOnInput()">
            <div class="card" style="margin-top:6px; background:#131b2e; border-color:#38bdf8; padding:8px;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
                    <span style="font-size:11px; font-weight:700; color:#38bdf8;">🚏 Simbol Signage & Warna Jalur</span>
                    <span id="tx-sig-preview" class="route-signage-badge" style="background:${esc(d.sigColor)}; color:${esc(d.sigTColor)};">${esc(d.sigText || '•')}</span>
                </div>
                <div style="display:flex; gap:6px; align-items:end;">
                    <div style="flex:1;"><label style="margin-top:2px;">Teks Signage</label><input type="text" id="tx-sig-text" value="${esc(d.sigText)}" maxlength="10" oninput="txOnInput()"></div>
                    <div style="width:52px;"><label style="margin-top:2px;">Warna</label><input type="color" id="tx-sig-color" value="${esc(d.sigColor)}" style="height:32px; padding:2px;" oninput="txOnInput()"></div>
                    <div style="width:52px;"><label style="margin-top:2px;">Teks</label><input type="color" id="tx-sig-tcolor" value="${esc(d.sigTColor)}" style="height:32px; padding:2px;" oninput="txOnInput()"></div>
                </div>
            </div>
            ${typeSel}
            <div style="display:flex; gap:6px;">
                <div style="flex:1;"><label>Kelompok ${isT ? 'Lini' : 'Rute'}</label><input type="text" id="tx-group" list="tx-group-list" value="${esc(d.group)}"></div>
                <div style="width:110px;"><label>Tarif Tiket (Rp)</label><input type="number" id="tx-fare" value="${esc(d.fare)}" step="${isT ? 500 : 5000}"></div>
            </div>${groupList}
            ${fareExtra}
            <div class="form-row-2">
                <div><label>Mode Pengaturan ${isT ? 'Lini' : 'Rute'}</label>
                    <select id="tx-mode" onchange="txOnMode()">
                        <option value="HEADWAY" ${!manual ? 'selected' : ''}>⏱️ Interval Waktu (Headway)</option>
                        <option value="MANUAL_FLEET" ${manual ? 'selected' : ''}>${KIND_ICON[kind]} Jumlah ${unitOf(kind)} Manual</option>
                        ${isT && window.FX && FX.eligibleTrain(d.type) ? `<option value="FIXED" ${d.mode === 'FIXED' ? 'selected' : ''}>📅 Jadwal Tetap (jam & hari)</option>` : ''}
                    </select></div>
                <div style="${manual ? 'display:none;' : ''}"><label>Headway Utama (Menit)</label><input type="number" id="tx-hw" value="${esc(d.headway)}" min="${kind === 'TRAIN' ? 2 : 5}" max="1440" oninput="txOnInput()"></div>
                <div style="${manual ? '' : 'display:none;'}"><label>Target ${unitOf(kind)} Beroperasi (Unit)</label><input type="number" id="tx-units" value="${esc(d.units)}" min="1" max="200" oninput="txOnInput()"></div>
            </div>
            <div class="card" style="margin-top:6px; background:#131b2e; border-color:#38bdf8; padding:8px;">
                <label style="margin-top:0;">Pola Jadwal Headway / Armada</label>
                <select id="tx-bandmode" onchange="txOnBandMode()">
                    <option value="DAY" ${d.bandMode === 'DAY' ? 'selected' : ''}>📅 Satu nilai, sama seharian</option>
                    <option value="BAND" ${d.bandMode === 'BAND' ? 'selected' : ''}>⏰ Per 5 waktu (Pagi–Dini Hari)</option>
                </select>
                <p style="font-size:9.5px; color:#94a3b8; margin:4px 0 0; ${d.bandMode === 'DAY' ? '' : 'display:none;'}">Headway / jumlah ${unit} di atas dipakai sama rata sepanjang jam operasional.</p>
                <div style="margin-top:6px; ${d.bandMode === 'BAND' ? '' : 'display:none;'}">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
                        <strong style="font-size:11px; color:#38bdf8;">${manual ? `⏰ Target Jumlah ${unitOf(kind)} per 5 Waktu Seharian (Unit)` : '⏰ Interval Headway per 5 Waktu Seharian (Menit)'}</strong>
                        <button type="button" class="secondary" style="padding:3px 7px; font-size:9.5px;" onclick="txRush()">✨ Auto Rush Hour</button>
                    </div>
                    <p style="font-size:9.5px; color:#94a3b8; margin-bottom:4px;">Sesuaikan interval (menit) atau target unit aktif per bagian hari (isi 0 jika libur di periode itu):</p>
                    <div class="timeband-grid" id="tx-5band-rows">${rowsHtml}</div>
                </div>
            </div>
            <div style="display:flex; gap:6px;">
                <div style="flex:1;"><label>Jam Awal Start Layanan</label><input type="time" id="tx-start" value="${esc(d.start)}" onchange="txOnInput()"></div>
                <div style="flex:1;"><label>Jam Akhir Layanan</label><input type="time" id="tx-end" value="${esc(d.end)}" onchange="txOnInput()"></div>
            </div>
            <div class="calc-box" id="tx-calc"></div>
            ${fleetBuyHtml(kind, e)}
            ${isT ? trainNodesHtml(d) : airSeaNodesHtml(d)}
            <div style="display:flex; gap:6px; margin-top:12px;">
                <button class="success" style="flex:1;" onclick="txSave()">💾 Simpan Perubahan</button>
                <button class="secondary" onclick="txCancel()">Batal</button>
                <button class="danger" onclick="txDelete()">🗑️</button>
            </div>`;
        txCalc();
        if (window.FX && isT) { try { FX.mountTx(); } catch (er) { console.warn('FX tx', er); } }
    }
    window.txCancel = function () { window._txPicking = null; infoRuteTrainPickStationLineId = null; const b = $('action-banner'); if (b && b.innerText.indexOf('Ketuk Stasiun KA di peta untuk menambahkannya ke lini') >= 0) b.style.display = 'none'; const m = $('tx-edit-modal'); if (m) m.style.display = 'none'; X = null; };
    window.txDelete = function () {
        if (!X) return; const { kind, id } = X;
        if (kind === 'TRAIN') { if (typeof deleteTrainLine === 'function') deleteTrainLine(id); }
        else { deleteAirSeaRoute(id); const am = $('airsea-modal'); if (am) am.style.display = 'none'; try { renderAsInfo('trayek', kind === 'AIR' ? 'plane' : 'ship'); } catch (e) { } }
        txCancel();
    };

    // ---- simpan ----
    function validTime(s) { return /^\d{2}:\d{2}$/.test(s || ''); }
    window.txSave = function () {
        if (!X) return; txRead();
        const kind = X.kind, e = getEnt(kind, X.id), d = X.d; if (!e) return;
        if (!validTime(d.start) || !validTime(d.end) || d.start === d.end) { showToast('Jam awal dan akhir tidak valid / tidak boleh sama.'); return; }
        if (d.mode === 'FIXED' && window.FX && (kind !== 'TRAIN' || !FX.eligibleTrain(d.type) || !FX.draftOk('tx'))) { showToast('📅 Jadwal Tetap hanya untuk KA Jarak Jauh / KA Lokal, dan butuh minimal satu jam berangkat + satu hari.'); return; }
        const fare = Math.max(1000, parseInt(d.fare) || e.fare);
        const mode = d.mode, bandMode = d.bandMode;
        const hw = Math.max(kind === 'TRAIN' ? 2 : 5, parseInt(d.headway) || e.headway || 15);
        const units = Math.max(1, parseInt(d.units) || 4);
        const common = () => {
            e.name = (d.name || '').trim() || e.name;
            e.signageText = (d.sigText || '').trim() || e.signageText || undefined; e.signageColor = d.sigColor; e.signageTextColor = d.sigTColor;
            e.customGroup = (d.group || '').trim(); e.fare = fare; e.headway = hw;
            e.dispatchMode = mode; e.bandMode = bandMode; e.manualUnits = units; e.timeBandSchedule = Object.assign({}, d.sched);
            e.startTime = d.start; e.endTime = d.end;
        };
        if (kind === 'TRAIN') {
            if (d.nodes.length < 2) { showToast('Minimal harus ada 2 stasiun!'); return; }
            const needRail = railTypeForService(d.type);
            const bad = d.nodes.find(n => { const st = (gameState.trainStations || []).find(x => x.id === n.stationId); return st && stationRailType(st) !== needRail; });
            if (bad) { showToast(`⚠️ ${bad.name} berada di jalur rel yang tidak cocok untuk jenis ${TRAIN_SVC_LABEL[d.type] || d.type}.`); return; }
            const needType = { HSR: 'HSR', MRT: 'MRT', LRT: 'LRT', MRT_LRT: 'MRT', TREM: 'TREM' }[d.type];
            if (needType && !(gameState.railTracks || []).some(t => t.railType === needType)) { showToast(`⚠️ Jenis ${TRAIN_SVC_LABEL[d.type] || d.type} butuh jalur rel bertipe itu. Bangun dulu lewat Bangun Rel.`); return; }
            // kereta hanya boleh berjalan di rel yang sudah dibangun
            let broken = 0, firstBad = '';
            const chk = (a, b) => { findBuiltRailPathBetweenStations(a.coords, b.coords, needRail); if (!lastRailPathConnected) { broken++; if (!firstBad) firstBad = `${a.name} → ${b.name}`; } };
            for (let i = 0; i < d.nodes.length - 1; i++) chk(d.nodes[i], d.nodes[i + 1]);
            if (d.pattern === 'LOOP' && d.nodes.length >= 3 && d.nodes[0].stationId !== d.nodes[d.nodes.length - 1].stationId) chk(d.nodes[d.nodes.length - 1], d.nodes[0]);
            if (broken) { showToast(`⚠️ ${broken} ruas belum tersambung rel (mis. ${firstBad}). Bangun rel penghubungnya dulu atau buang stasiun itu.`); return; }
            common();
            e.serviceType = d.type; e.pattern = d.pattern; e.nodes = d.nodes;
            Object.assign(e, d.fareScheme);
            if (e.customGroup) { gameState.customTrainGroups = gameState.customTrainGroups || []; if (!gameState.customTrainGroups.includes(e.customGroup)) gameState.customTrainGroups.push(e.customGroup); }
            e.pathCoords = buildFullRailRouteCoordinates(e.nodes, e.pattern, needRail);
            const km = getLinePathKm(e);
            e.distanceKm = Math.max(1.2, km).toFixed(1);
            e._cum = null; e._pk = null;
            if (mode === 'FIXED' && window.FX) FX.applyToRoute(e, FX.readDraft('tx'));
            if (e.fareMode === 'KM') e.fare = trainRepresentativeFare(e);
            drawTrainLineSegmentsOnMap(e);
            const lt = (gameState.trains || []).filter(t => t.lineId === e.id);
            lt.forEach((tr, idx) => {
                tr.pathIdx = Math.min(e.pathCoords.length - 1, Math.floor((idx / Math.max(1, lt.length)) * (e.pathCoords.length * 0.5)));
                if (tr.marker) { tr.marker.setLatLng(e.pathCoords[tr.pathIdx]); tr.marker.setIcon(buildTrainDivIcon(tr, e)); }
            });
            e._sigSaved = T.trainSig(e);
            const odd = lt.filter(t => t.model && (t.model.trainService || 'KRL') !== e.serviceType).length;
            if (odd) showToast(`ℹ️ ${odd} rangkaian lama bukan jenis ${TRAIN_SVC_LABEL[e.serviceType] || e.serviceType}; beli rangkaian sesuai jenis baru bila perlu.`);
            renderTrainTabContent();
        } else {
            const A = hubById(d.fromId), B = hubById(d.toId);
            if (!A || !B || A === B) { showToast('Pilih dua titik yang berbeda.'); return; }
            const short = (n) => n.replace('Bandara ', '').replace('Pelabuhan ', '').split(' ').slice(0, 2).join(' ');
            const oa = hubById(e.fromId), ob = hubById(e.toId);
            const oldAuto = oa && ob ? `${short(oa.name)} ⇄ ${short(ob.name)}` : null;
            const changed = d.fromId !== e.fromId || d.toId !== e.toId;
            common();
            if (!(d.name || '').trim() || (changed && d.name.trim() === oldAuto)) e.name = `${short(A.name)} ⇄ ${short(B.name)}`;
            if (changed) {
                e.fromId = d.fromId; e.toId = d.toId; e.distanceKm = airSeaKm(hubCoords(A), hubCoords(B));
                delete e.seaPath; try { seaPathFailed.delete(e.id); seaPathBusy.delete(e.id); } catch (er) { }
                gameState.airSea.vehicles.filter(v => v.routeId === e.id).forEach((v, i) => {
                    try { releaseVehicleResources(v); } catch (er) { }
                    if (v.marker && map.hasLayer(v.marker)) map.removeLayer(v.marker);
                    v.marker = null; v.legs = null; v.legIdx = 0; v.legKm = 0; v.destHubId = null; v.onboard = 0; v.hold = false; v.orbit = 0;
                    v.state = 'DWELL'; v.curHubId = e.fromId; v.holdTicks = i * e.headway * 10 + 20;
                    attachAirSeaVehicle(v);
                });
                if (e.kind === 'SEA') ensureSeaPath(e);
            }
            try { renderAsInfo('trayek', kind === 'AIR' ? 'plane' : 'ship'); } catch (er) { }
        }
        saveGameToLocalStorage(false);
        try { updateHUD(); } catch (er) { }
        showToast(`💾 ${e.name} disimpan!`);
        txCancel();
    };

})();
