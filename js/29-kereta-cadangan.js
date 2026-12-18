/* ===== Fase 2y: Kereta - pool cadangan + kebutuhan armada (jalan + cadangan) =====
   - Beli rangkaian TANPA lini: dealer -> "Pool Cadangan (tanpa lini)" (disimpan di depo / jalur parkir).
   - Lini yang kekurangan rangkaian (atau ada jadwal kosong & tak ada kereta standby) meminjam dari pool: model & gerbong sama dulu,
     lalu layanan sama (KRL/MRT-LRT/Trem/KA Lokal/Jarak Jauh). Kereta pinjaman keluar dari depo lewat jalur normal (sinyal & petak tetap berlaku).
   - Pinjaman dikembalikan ke pool saat standby (tidak dibutuhkan) >= 60 menit. */
(function () {
    'use strict';
    const nowAbs = () => gameState.day * 1440 + gameState.gameMinutes;
    const modelOf = (id) => BUS_MODELS.find(m => m.id === id);
    const pool = () => (gameState.storedFleet || []).filter(s => s.kind === 'TRAIN');
    const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    window.buyTrainToPool = function (model, coaches) {
        const cfg = getTrainConfigByCoaches(model, coaches);
        const qtyEl = document.getElementById(`buy-qty-${model.id}`);
        const qty = Math.max(1, parseInt(qtyEl && qtyEl.value || '1') || 1);
        const achDisc = (window.NSTUT ? NSTUT.claim('rail', cfg.unitPrice) : 0);
        const total = cfg.unitPrice * qty - achDisc;
        if (gameState.money < total) { showToast(`Kas tidak cukup untuk ${qty} rangkaian (butuh ${formatJtOrM(total)})!`); return; }
        const deps = (gameState.trainDepots || []).map(d => ({ d, free: d.capacity - trainDepotLoad(d) })).filter(x => x.free > 0).sort((a, b) => b.free - a.free);
        if (!deps.length) { showToast('🏭 Tidak ada depo / jalur parkir KA dengan slot kosong. Bangun dulu di tab Kantor/Pool.'); return; }
        const codes = new Set([...(gameState.trains || []).map(t => t.code), ...(gameState.storedFleet || []).map(s => s.code)]);
        gameState.storedFleet = gameState.storedFleet || [];
        let bought = 0, where = deps[0].d.name;
        for (let i = 0; i < qty; i++) {
            const slot = deps.find(x => x.free > 0); if (!slot) break;
            let n = 200 + (gameState.trains || []).length + gameState.storedFleet.length + 1, code;
            do { code = 'KA-' + (n++); } while (codes.has(code));
            codes.add(code);
            gameState.storedFleet.push({ sid: newStoredId(), kind: 'TRAIN', depotId: slot.d.id, modelId: model.id, coachCount: cfg.coachCount, code, condition: 100 });
            slot.free--; bought++; where = slot.d.name;
        }
        gameState.money -= Math.round(cfg.unitPrice * bought - (bought === qty ? achDisc : 0));
        if (achDisc && window.NSTUT && bought === qty) NSTUT.commit('rail', achDisc);
        try { updateHUD(); renderBusCatalog(); renderTrainTabContent(); renderDepotsList(); } catch (e) { }
        try { saveGameToLocalStorage(false); } catch (e) { }
        showToast(bought < qty ? `📦 ${bought} dari ${qty} rangkaian ${model.name} masuk pool (slot depo penuh).` : `📦 ${bought} rangkaian ${model.name} (${cfg.coachCount} gerbong) masuk Pool Cadangan (${where}). Dipinjamkan otomatis ke lini yang kekurangan.`);
    };

    function mainOf(line) {
        const cnt = {}; (gameState.trains || []).filter(t => t.lineId === line.id && !t.loan).forEach(t => { const k = t.model.id + '|' + (t.coachCount || 8); cnt[k] = (cnt[k] || 0) + 1; });
        let best = null, bn = 0; Object.keys(cnt).forEach(k => { if (cnt[k] > bn) { bn = cnt[k]; best = k; } });
        if (!best) { const t = (gameState.trains || []).find(x => x.lineId === line.id); return t ? { id: t.model.id, svc: t.model.trainService } : null; }
        const m = modelOf(best.split('|')[0]); return { id: m.id, svc: m.trainService, coaches: +best.split('|')[1] };
    }
    function reserveFor(line) {
        const main = mainOf(line); if (!main) return null;
        const list = pool().filter(s => (s.condition === undefined ? 100 : s.condition) >= 60);
        const svc = (s) => { const m = modelOf(s.modelId); return m ? m.trainService : null; };
        let c = list.filter(s => s.modelId === main.id), tier = 'sama';
        if (!c.length) { c = list.filter(s => svc(s) === main.svc); tier = 'layanan'; }
        if (!c.length) return null;
        c.sort((a, b) => (Math.abs((a.coachCount || 8) - (main.coaches || 8)) - Math.abs((b.coachCount || 8) - (main.coaches || 8))) || ((b.condition === undefined ? 100 : b.condition) - (a.condition === undefined ? 100 : a.condition)));
        return { s: c[0], tier };
    }
    function borrow(line, pick) {
        const s = pick.s, model = modelOf(s.modelId); if (!model) return false;
        const cfg = getTrainConfigByCoaches(model, s.coachCount || 8);
        gameState.storedFleet = gameState.storedFleet.filter(x => x.sid !== s.sid);
        gameState.money += cfg.unitPrice;
        deployTrainSetToLine(model, line, s.coachCount || 8);
        const nt = gameState.trains[gameState.trains.length - 1]; if (!nt) return false;
        nt.code = s.code; nt.condition = s.condition === undefined ? 100 : s.condition;
        const dep = (gameState.trainDepots || []).find(d => d.id === s.depotId);
        if (dep && trainDepotServesLine(dep, line)) nt.homeDepotId = dep.id;
        nt.loan = { sid: s.sid, depotId: s.depotId, since: nowAbs() };
        try { nt.marker.setIcon(buildTrainDivIcon(nt, line)); nt.marker.setTooltipContent(`<b>🚆 ${nt.code} • ${model.name} (${nt.coachCount} Gerbong)</b><br>🔁 Cadangan dipinjam ke ${esc(line.name)}`); } catch (e) { }
        // masuk lewat depo (bukan muncul di rel): keluar mengikuti aturan sinyal/petak & rotasi standby
        try { if (window.trainGoStandby) { window.trainGoStandby(nt, line); nt._restSince = nowAbs() - 999; } } catch (e) { }
        showToast(`🔁 ${nt.code} (${model.name}) dari pool dipinjam ke ${line.name}${pick.tier === 'layanan' ? ' (model berbeda, layanan sama)' : ''}.`);
        return true;
    }
    function giveBack(tr) {
        const dep = (gameState.trainDepots || []).find(d => d.id === (tr.loan && tr.loan.depotId) && d.capacity - trainDepotLoad(d) > 0)
            || (gameState.trainDepots || []).find(d => d.id === tr.homeDepotId && d.capacity - trainDepotLoad(d) > 0)
            || (gameState.trainDepots || []).find(d => d.capacity - trainDepotLoad(d) > 0);
        if (!dep) return false;
        const sid = (tr.loan && tr.loan.sid) || newStoredId();
        gameState.storedFleet.push({ sid, kind: 'TRAIN', depotId: dep.id, modelId: tr.model.id, coachCount: tr.coachCount || 8, code: tr.code, condition: tr.condition === undefined ? 100 : tr.condition });
        removeTrainFromWorld(tr);
        return true;
    }
    function check(line) {
        const ts = (gameState.trains || []).filter(t => t.lineId === line.id);
        const within = isWithinOperatingHours(gameState.gameMinutes, line.startTime, line.endTime);
        const reqRaw = window.trainRequiredActive ? window.trainRequiredActive(line) : 0, req = isFinite(reqRaw) ? reqRaw : 0;
        const regular = ts.filter(t => !t.loan && t.condition >= 35).length;
        ts.filter(t => t.loan && t.opState === 'AT_DEPOT' && (t._standby || !within) && nowAbs() - (t.loan.since || 0) >= 60 && (!within || regular >= req)).forEach(giveBack);
        if (!within) return;
        const usable = ts.filter(t => t.condition >= 35 && !t.retireNow && !t.endingService).length;
        let want = Math.max(0, req - usable);
        const t = line.schedToday, em = t ? t.empty : 0;
        if (line._emD !== (t ? t.day : -1)) { line._emD = t ? t.day : -1; line._emSeen = 0; }
        if (!want && em > (line._emSeen || 0) && !ts.some(x => x._standby && x.condition >= 35) && nowAbs() - (line._lastLoan || -1e9) > 120) want = 1;
        line._emSeen = em;
        for (let i = 0; i < want; i++) { const pick = reserveFor(line); if (!pick) { line._noReserve = nowAbs(); break; } if (!borrow(line, pick)) break; line._lastLoan = nowAbs(); }
    }
    let _lastChk = -1;
    if (typeof simulateTick === 'function') {
        const _st = simulateTick;
        simulateTick = function () {
            const res = _st.apply(this, arguments);
            try {
                const k = Math.floor(gameState.gameMinutes / 3);
                if (k !== _lastChk) { _lastChk = k; (gameState.trainLines || []).forEach(l => { if (l.pathCoords && l.pathCoords.length >= 4) check(l); }); }
            } catch (e) { console.warn('kereta cadangan', e); }
            return res;
        };
    }
    window.trainFleetPool = function (line) {
        const reqRaw = window.trainRequiredActive ? window.trainRequiredActive(line) : 0, run = isFinite(reqRaw) ? reqRaw : 0;
        const res = Math.max(1, Math.ceil(run * 0.15)), main = mainOf(line), list = pool();
        const ts = (gameState.trains || []).filter(t => t.lineId === line.id);
        return { run, res, ideal: run + res, have: ts.length, loans: ts.filter(t => t.loan).length,
            same: main ? list.filter(s => s.modelId === main.id).length : 0, svc: main ? list.filter(s => { const m = modelOf(s.modelId); return m && m.trainService === main.svc; }).length : 0 };
    };
})();
