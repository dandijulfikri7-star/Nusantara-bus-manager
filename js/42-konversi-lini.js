/* ===========================================================================
   Fase 2an — Konversi jenis lini kereta (mis. KRL Cikarang -> LRT)
   Mengubah SEKALIGUS: jenis rel, elevasi rel & stasiun, jenis layanan lini.
   Kereta lama di lini dijual otomatis. Biaya = biaya bangun jenis baru - 70% nilai lama.
   Lini yang berbagi rel/stasiun ikut satu paket (opt-in lewat konfirmasi).
   =========================================================================== */
(function () {
    'use strict';
    const CELL = 0.0002;                 // ~22 m
    const TARGETS = [                    // jenis tujuan -> layanan lini
        { rt: 'KA',   svc: 'KRL',  label: '🚆 KRL / Rel KA' },
        { rt: 'LRT',  svc: 'LRT',  label: '🚈 LRT' },
        { rt: 'MRT',  svc: 'MRT',  label: '🚇 MRT' },
        { rt: 'TREM', svc: 'TREM', label: '🚋 Trem' },
        { rt: 'HSR',  svc: 'HSR',  label: '🚄 Kereta Cepat' }
    ];
    const SELL_BACK = 0.7;               // nilai rel/stasiun lama yang dihargai
    const MAX_LINES = 8;

    function lineType(l) { return railTypeForService(l.serviceType); }
    function dens(coords, step) {        // rapatkan titik agar pengecekan kedekatan tidak bolong
        const out = [];
        for (let i = 0; i < coords.length; i++) {
            const a = coords[i]; out.push(a);
            const b = coords[i + 1]; if (!b) break;
            const d = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
            const n = Math.floor(d / step);
            for (let k = 1; k <= n; k++) out.push([a[0] + (b[0] - a[0]) * k / (n + 1), a[1] + (b[1] - a[1]) * k / (n + 1)]);
        }
        return out;
    }
    function cellSet(coords) {
        const s = new Set();
        dens(coords || [], CELL * 0.7).forEach(c => s.add(Math.round(c[0] / CELL) + ',' + Math.round(c[1] / CELL)));
        return s;
    }
    function near(set, c) {
        const a = Math.round(c[0] / CELL), b = Math.round(c[1] / CELL);
        for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (set.has((a + i) + ',' + (b + j))) return true;
        return false;
    }
    function ratio(set, coords) {
        const pts = dens(coords || [], CELL * 0.7); if (!pts.length) return 0;
        const stp = Math.max(1, Math.floor(pts.length / 60));
        let n = 0, a = 0;
        for (let i = 0; i < pts.length; i += stp) { n++; if (near(set, pts[i])) a++; }
        return n ? a / n : 0;
    }
    function mapElev(e, rt) {
        e = Number(e) || 0;
        if (rt === 'TREM') return 0;
        if (rt === 'LRT') return e <= 0 ? 1 : e;       // LRT: layang (+1) bila dari permukaan / bawah tanah
        if (rt === 'MRT') return e === 0 ? -1 : e;     // MRT: bawah tanah (-1) bila dari permukaan
        return e;                                       // KA & HSR menerima semua elevasi
    }
    function trackCost(tk, rt, elev) {
        return (tk.distanceKm || 0) * getEffectiveElevBaseCostPerKm(elev) * getRailType(rt).costMult * getRailLaneCfg(tk.lanes || 1).costMult;
    }
    function stationCost(st, rt) { return getEffectiveStationBuildCost(st.coachLength || 8, st.platforms || 2) * getRailType(rt).costMult; }

    // ---------- analisis / pratinjau ----------
    function analyze(lineId, targetRt) {
        const lines = gameState.trainLines || [];
        const root = lines.find(l => l.id === lineId);
        if (!root) return { ok: false, reason: 'Lini tidak ditemukan.' };
        const fromRt = lineType(root);
        if (fromRt === targetRt) return { ok: false, reason: 'Lini sudah berjenis ' + getRailType(targetRt).name + '.' };
        const peers = lines.filter(l => lineType(l) === fromRt);
        const cells = {}; peers.forEach(l => { cells[l.id] = cellSet(l.pathCoords); });
        const stOf = l => (l.nodes || []).map(n => n.stationId).filter(Boolean);
        const tracksAll = (gameState.railTracks || []).filter(t => (t.railType || 'KA') === fromRt && t.coords && t.coords.length);
        const ratios = new Map();       // track -> {lineId: ratio}
        tracksAll.forEach(tk => { const r = {}; peers.forEach(l => { r[l.id] = ratio(cells[l.id], tk.coords); }); ratios.set(tk, r); });

        const set = new Set([root.id]);
        for (let guard = 0; guard < 12; guard++) {
            let changed = false;
            ratios.forEach(r => {
                const owners = peers.filter(l => set.has(l.id) && r[l.id] >= 0.6);
                if (!owners.length) return;
                peers.forEach(m => { if (!set.has(m.id) && r[m.id] >= 0.2) { set.add(m.id); changed = true; } });
            });
            const stIn = new Set(); peers.filter(l => set.has(l.id)).forEach(l => stOf(l).forEach(i => stIn.add(i)));
            peers.forEach(m => { if (!set.has(m.id) && stOf(m).some(i => stIn.has(i))) { set.add(m.id); changed = true; } });
            if (!changed || set.size > MAX_LINES) break;
        }
        const setLines = peers.filter(l => set.has(l.id));
        // lini jenis lain yang memakai stasiun yang sama (mis. kompleks transit) tidak ikut, tetapi stasiun bersama diblokir
        const stIds = new Set(); setLines.forEach(l => stOf(l).forEach(i => stIds.add(i)));
        const blockedBy = lines.filter(l => !set.has(l.id) && lineType(l) !== fromRt && stOf(l).some(i => stIds.has(i)));
        const tracks = [...ratios.entries()].filter(([tk, r]) => setLines.some(l => r[l.id] >= 0.6)).map(e => e[0]);
        const stations = (gameState.trainStations || []).filter(s => stIds.has(s.id));
        const trains = (gameState.trains || []).filter(t => set.has(t.lineId));
        const sellValue = trains.reduce((s, t) => s + trainSellValue(t), 0);

        let costNew = 0, costOld = 0, net = 0, elevChanged = 0;
        tracks.forEach(tk => {
            const e2 = mapElev(tk.elevation, targetRt); if (e2 !== (tk.elevation || 0)) elevChanged++;
            const n = trackCost(tk, targetRt, e2), o = trackCost(tk, fromRt, tk.elevation || 0) * SELL_BACK;
            costNew += n; costOld += o; net += Math.max(0, n - o);
        });
        let stElevChanged = 0;
        stations.forEach(st => {
            const e2 = mapElev(st.elevation, targetRt); if (e2 !== (st.elevation || 0)) stElevChanged++;
            const n = stationCost(st, targetRt), o = stationCost(st, st.railType || fromRt) * SELL_BACK;
            costNew += n; costOld += o; net += Math.max(0, n - o);
        });
        const tgt = TARGETS.find(t => t.rt === targetRt);
        const warn = [];
        if (set.size > MAX_LINES) return { ok: false, reason: 'Terlalu banyak lini terhubung (>' + MAX_LINES + ') berbagi rel/stasiun ini. Konversi tahap 2 akan menangani jaringan besar.' };
        if (blockedBy.length) return { ok: false, reason: 'Stasiun lini ini juga dipakai lini jenis lain (' + blockedBy.slice(0, 3).map(l => l.name).join(', ') + '). Pisahkan dulu stasiunnya.' };
        if (!tracks.length) warn.push('Tidak ada rel khusus lini ini yang ditemukan; hanya stasiun & jenis lini yang berubah.');
        if (targetRt === 'HSR') warn.push('Kereta cepat butuh trase lurus; kecepatan tetap dibatasi tikungan rel yang ada.');
        if (fromRt === 'KA' && (targetRt === 'LRT' || targetRt === 'MRT' || targetRt === 'TREM')) warn.push('Rel KA asli yang dipakai lini ini diubah menjadi rel ' + getRailType(targetRt).name + ' (trase tetap).');
        return {
            ok: true, root, fromRt, targetRt, tgt, setLines, tracks, stations, trains, sellValue,
            net: Math.round(net), costNew: Math.round(costNew), costOld: Math.round(costOld), elevChanged, stElevChanged, warn
        };
    }

    // ---------- eksekusi ----------
    function applyConversion(p) {
        const rt = p.targetRt;
        const total = p.net - p.sellValue;
        if (gameState.money < total) { showToast('💸 Kas tidak cukup. Butuh ' + formatJtOrM(p.net) + ' (dikurangi hasil jual kereta ' + formatJtOrM(p.sellValue) + ').'); return false; }
        // 1. jual kereta
        p.trains.forEach(t => { try { removeTrainFromWorld(t); } catch (e) { console.warn('konversi: jual kereta', e); } });
        gameState.money += p.sellValue;
        gameState.money -= p.net;
        try { gameState.financeToday.infraExpense = (gameState.financeToday.infraExpense || 0) + p.net; } catch (e) {}
        // 2. rel
        p.tracks.forEach(tk => {
            try { (tk.layers || []).forEach(l => { try { if (map.hasLayer(l)) map.removeLayer(l); } catch (e) {} }); } catch (e) {}
            const e2 = mapElev(tk.elevation, rt);
            if (e2 !== (tk.elevation || 0)) tk.ramps = undefined;
            tk.railType = rt; tk.elevation = e2;
            try { drawBuiltRailTrackOnMap(tk); } catch (e) { console.warn('konversi: gambar rel', e); }
        });
        // 3. stasiun
        p.stations.forEach(st => {
            st.railType = rt; st.elevation = mapElev(st.elevation, rt);
            try { st.marker && st.marker.setIcon(buildTrainStationDivIcon(st, map.getZoom(), false)); } catch (e) {}
            try { if (st.fpLayer) { st.fpLayer.clearLayers(); renderStationFootprint(st, false, st.fpLayer); } } catch (e) {}
        });
        // 4. lini
        p.setLines.forEach(l => { l.serviceType = p.tgt.svc; try { drawTrainLineSegmentsOnMap(l); } catch (e) {} });
        // 5. cache graf rel & penyegaran
        try { _railGraphCache = null; _railPathCache = new Map(); _railGraphSig = ''; stitchedRealRailGraph = null; } catch (e) {}
        try { weldNewTracksIntoNetwork(p.tracks); } catch (e) {}
        try { renderTrainTabContent(); } catch (e) {}
        try { renderFleetList(); } catch (e) {}
        try { updateHUD(); } catch (e) {}
        try { saveGameToLocalStorage(false); } catch (e) {}
        showToast('✅ ' + p.setLines.map(l => l.name).join(', ') + ' kini berjenis ' + p.tgt.label.replace(/^\S+\s/, '') + '. Beli kereta ' + p.tgt.label.replace(/^\S+\s/, '') + ' untuk menjalankannya lagi.');
        return true;
    }

    // ---------- UI ----------
    function ensureBox() {
        let ov = document.getElementById('kl-overlay');
        if (ov) return ov;
        ov = document.createElement('div'); ov.id = 'kl-overlay';
        ov.style.cssText = 'position:fixed;inset:0;z-index:10040;background:rgba(2,6,23,.72);display:none;align-items:center;justify-content:center;padding:12px;';
        ov.innerHTML = '<div id="kl-box" style="background:#0f172a;border:1px solid #334155;border-radius:14px;max-width:460px;width:100%;max-height:88vh;overflow:auto;padding:14px;color:#e2e8f0;font-size:12.5px;"></div>';
        ov.addEventListener('click', e => { if (e.target === ov) close(); });
        document.body.appendChild(ov); return ov;
    }
    function close() { const ov = document.getElementById('kl-overlay'); if (ov) ov.style.display = 'none'; }
    let curLine = null, curTarget = null;
    function render() {
        const ov = ensureBox(), box = document.getElementById('kl-box');
        const l = (gameState.trainLines || []).find(x => x.id === curLine); if (!l) { close(); return; }
        const from = lineType(l);
        const opts = TARGETS.filter(t => t.rt !== from);
        if (!curTarget || curTarget === from || !opts.some(o => o.rt === curTarget)) curTarget = opts[0].rt;
        const p = analyze(curLine, curTarget);
        let body = '';
        if (!p.ok) body = `<div style="background:#450a0a;border:1px solid #b91c1c;border-radius:8px;padding:8px;margin-top:8px;">⛔ ${p.reason}</div>`;
        else {
            const rows = [
                ['Lini ikut berubah', p.setLines.map(x => x.name).join(', ')],
                ['Rel', p.tracks.length + ' segmen (' + p.tracks.reduce((s, t) => s + (t.distanceKm || 0), 0).toFixed(1) + ' km), elevasi berubah: ' + p.elevChanged],
                ['Stasiun', p.stations.length + ' stasiun, elevasi berubah: ' + p.stElevChanged],
                ['Kereta dijual', p.trains.length + ' rangkaian → +' + formatJtOrM(p.sellValue)],
                ['Biaya konversi', '<b style="color:#facc15">' + formatJtOrM(p.net) + '</b> <span style="color:#94a3b8">(biaya jenis baru − 70% nilai lama)</span>']
            ];
            body = `<table style="width:100%;margin-top:8px;border-collapse:collapse;">${rows.map(r => `<tr><td style="padding:3px 6px 3px 0;color:#94a3b8;vertical-align:top;white-space:nowrap;">${r[0]}</td><td style="padding:3px 0;">${r[1]}</td></tr>`).join('')}</table>`
                + (p.setLines.length > 1 ? `<div style="margin-top:6px;color:#fbbf24;">⚠️ ${p.setLines.length} lini berbagi rel/stasiun, jadi dikonversi sebersama.</div>` : '')
                + p.warn.map(w => `<div style="margin-top:6px;color:#fbbf24;">ℹ️ ${w}</div>`).join('')
                + `<div style="margin-top:6px;color:#94a3b8;">Setelah konversi, lini berhenti sampai kamu membeli kereta jenis baru.</div>`;
        }
        box.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;"><b style="font-size:14px;">🔄 Konversi Jenis — ${l.name}</b><button class="secondary" style="padding:3px 9px;" onclick="KL.close()">✖</button></div>
            <div style="margin-top:8px;">Jenis sekarang: <b>${getRailType(from).icon} ${getRailType(from).name}</b></div>
            <label style="display:block;margin-top:6px;color:#94a3b8;">Ubah menjadi:</label>
            <select id="kl-target" onchange="KL.pick(this.value)" style="width:100%;margin-top:3px;">${opts.map(o => `<option value="${o.rt}" ${o.rt === curTarget ? 'selected' : ''}>${o.label}</option>`).join('')}</select>
            ${body}
            <div style="display:flex;gap:8px;margin-top:12px;justify-content:flex-end;">
                <button class="secondary" onclick="KL.close()">Batal</button>
                <button class="success" ${p.ok ? '' : 'disabled style="opacity:.45"'} onclick="KL.confirm()">🔄 Konversi Sekarang</button>
            </div>`;
        ov.style.display = 'flex';
    }
    function open(lineId) { curLine = lineId; curTarget = null; render(); }
    function pick(rt) { curTarget = rt; render(); }
    function confirmConv() {
        const p = analyze(curLine, curTarget); if (!p.ok) return;
        if (!confirm('Konversi ' + p.setLines.map(l => l.name).join(', ') + ' ke ' + p.tgt.label.replace(/^\S+\s/, '') + '?\nBiaya ' + formatJtOrM(p.net) + '. ' + p.trains.length + ' kereta dijual otomatis.')) return;
        if (applyConversion(p)) close();
    }

    window.KL = { open, pick, close, confirm: confirmConv, analyze, apply: applyConversion, mapElev };
    window.openLineConvert = open;
})();
