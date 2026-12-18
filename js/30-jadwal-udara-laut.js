/* ===== Fase 2z: Jadwal slot - TAHAP 3: PESAWAT & KAPAL =====
   - Slot berangkat tetap di dua ujung rute (jam rute / interval). Tiba lebih awal menunggu slot, telat berangkat di slot berikutnya.
   - Armada yang paling lama menunggu di dermaga/gate berangkat lebih dulu (rotasi); gate/landasan/dermaga tetap diatur seperti biasa.
   - Statistik tepat/telat/kosong per rute (sama dengan bus & kereta), Pool Cadangan (beli tanpa rute) + pinjam otomatis. */
(function () {
    'use strict';
    const A = () => window.schedAS;
    const nowAbs = () => gameState.day * 1440 + gameState.gameMinutes;
    const st = () => airSeaState();
    const modelOf = (id) => getAirSeaModel(id);
    const poolOf = (kind) => (gameState.storedFleet || []).filter(s => s.kind === kind);
    const need = (r) => { try { const b = window.txBand(r.kind, r, Math.floor(gameState.gameMinutes)); if (r.bandMode === 'BAND' || r.dispatchMode === 'MANUAL_FLEET') return b.target; } catch (e) { } return window._tx19.asNeed(r).required; };
    const vehsOf = (r) => st().vehicles.filter(v => v.routeId === r.id);

    // ---- jam berangkat ----
    const _fin = finishArrival;
    finishArrival = function (veh, route) {
        const dep = veh._depAbs, from = veh._depTerm;
        _fin.apply(this, arguments);
        try {
            const now = nowAbs();
            if (dep != null && from === 'S' && A()) { const o = A().ST(route); const ow = now - dep; if (ow > 3 && ow < 900) { o.ow = o.ow || { ema: ow, n: 0 }; o.ow.ema = o.ow.n ? o.ow.ema * 0.8 + ow * 0.2 : ow; o.ow.n++; } }
            veh._depAbs = null; veh._arrAbs = now; veh._minDep = now + (veh.holdTicks || 0) * TICK_GAME_MIN;
        } catch (e) { }
    };
    const _step = stepAirSeaVehicle;
    stepAirSeaVehicle = function (veh, route) {
        if (veh.state !== 'DWELL' || !veh.marker || !A()) return _step.apply(this, arguments);
        try {
            if (!isWithinOperatingHours(gameState.gameMinutes, route.startTime, route.endTime)) return _step.apply(this, arguments);
            const now = nowAbs();
            if (veh._arrAbs == null) { veh._arrAbs = now; veh._minDep = now + (veh.holdTicks || 0) * TICK_GAME_MIN; }
            const term = veh.curHubId === route.fromId ? 'S' : 'T';
            // rotasi: yang paling lama menunggu di hub ini berangkat dulu (pinjaman pool paling akhir)
            const mates = st().vehicles.filter(v => v.routeId === route.id && v.state === 'DWELL' && v.curHubId === veh.curHubId && v.marker);
            const key = (v) => (v.loan ? 1e9 : 0) + (v._arrAbs == null ? now : v._arrAbs);
            const first = mates.reduce((b, v) => (key(v) < key(b) || (key(v) === key(b) && v.id < b.id)) ? v : b, mates[0]);
            if (first !== veh) return;
            const arr = Math.max(veh._arrAbs, veh._minDep || 0);
            const s = A().target(route, term, arr);
            if (s === null) return _step.apply(this, arguments);
            if (now + 1e-6 < s) return;                      // menunggu jam berangkat
            veh.holdTicks = 0;
            _step.apply(this, arguments);
            if (veh.state === 'MOVING') { A().mark(route, term, s, now); veh._depAbs = now; veh._depTerm = term; veh._arrAbs = null; }
        } catch (e) { console.warn('jadwal udara-laut', e); return _step.apply(this, arguments); }
    };

    // ---- pool cadangan ----
    function hubCap(h) { return Math.max(2, hubSize(h) * 2); }
    function hubUsed(h) { return (gameState.storedFleet || []).filter(s => (s.kind === 'AIR' || s.kind === 'SEA') && s.depotId === h.id).length; }
    window.buyAirSeaToPool = function (modelId) {
        const m = modelOf(modelId), s = st();
        const hubs = (m.kind === 'AIR' ? s.airports.filter(a => a.terminal) : s.ports).filter(h => hubUsed(h) < hubCap(h));
        if (!hubs.length) { showToast(m.kind === 'AIR' ? '🛩️ Tidak ada hangar kosong (butuh bandara dengan Port Pesawat).' : '⚓ Tidak ada buoy kosong (butuh pelabuhan).'); return; }
        const use = (h) => s.routes.filter(r => r.kind === m.kind && (r.fromId === h.id || r.toId === h.id)).length;
        hubs.sort((a, b) => use(b) - use(a) || (hubCap(b) - hubUsed(b)) - (hubCap(a) - hubUsed(a)));
        const achDisc = (window.NSTUT ? NSTUT.claim('air', m.price) : 0);
        if (gameState.money < m.price - achDisc) { showToast(`Kas kurang! Butuh ${formatJtOrM(m.price - achDisc)}.`); return; }
        gameState.money -= m.price; if (achDisc && window.NSTUT) NSTUT.commit('air', achDisc);
        const codes = new Set([...s.vehicles.map(v => v.code), ...(gameState.storedFleet || []).map(x => x.code)]);
        let code; do { code = (m.kind === 'AIR' ? 'PK-' : 'KM-') + String.fromCharCode(65 + Math.floor(Math.random() * 26)) + String.fromCharCode(65 + Math.floor(Math.random() * 26)) + Math.floor(10 + Math.random() * 89); } while (codes.has(code));
        gameState.storedFleet = gameState.storedFleet || [];
        gameState.storedFleet.push({ sid: newStoredId(), kind: m.kind, depotId: hubs[0].id, modelId, code, condition: 100 });
        try { updateHUD(); saveGameToLocalStorage(false); openAirSeaModal('FLEET'); } catch (e) { }
        showToast(`📦 ${code} (${m.op} ${m.name}) masuk Pool Cadangan di ${hubs[0].name}. Dipinjamkan otomatis ke rute yang kekurangan.`);
    };
    function mainModel(r) { const c = {}; vehsOf(r).filter(v => !v.loan).forEach(v => c[v.modelId] = (c[v.modelId] || 0) + 1); let b = null, n = 0; Object.keys(c).forEach(k => { if (c[k] > n) { n = c[k]; b = k; } }); return b; }
    function pick(r) {
        const ends = [r.fromId, r.toId], list = poolOf(r.kind).filter(x => ends.includes(x.depotId));
        if (!list.length) return null;
        const mm = mainModel(r), same = mm ? list.filter(x => x.modelId === mm) : [];
        return { s: (same.length ? same : list)[0], tier: same.length ? 'sama' : 'jenis' };
    }
    function borrow(r, p) {
        const s0 = p.s, m = modelOf(s0.modelId), S = st(); if (!m) return false;
        gameState.storedFleet = gameState.storedFleet.filter(x => x.sid !== s0.sid);
        const veh = { id: 'asv_' + Date.now() + Math.floor(Math.random() * 999), modelId: s0.modelId, routeId: r.id, code: s0.code, curHubId: s0.depotId, state: 'DWELL', holdTicks: 20, onboard: 0, revToday: 0, loan: { sid: s0.sid, depotId: s0.depotId, since: nowAbs() } };
        S.vehicles.push(veh); attachAirSeaVehicle(veh);
        try { updateHUD(); } catch (e) { }
        showToast(`🔁 ${veh.code} (${m.op} ${m.name}) dari pool dipinjam ke ${r.name}${p.tier === 'jenis' ? ' (model berbeda)' : ''}.`);
        return true;
    }
    function giveBack(v) {
        const h = hubById(v.curHubId); if (!h || hubUsed(h) >= hubCap(h)) return false;
        const S = st(), i = S.vehicles.indexOf(v); if (i < 0) return false;
        releaseVehicleResources(v); try { if (v.marker && map.hasLayer(v.marker)) map.removeLayer(v.marker); } catch (e) { }
        S.vehicles.splice(i, 1);
        gameState.storedFleet.push({ sid: (v.loan && v.loan.sid) || newStoredId(), kind: modelOf(v.modelId).kind, depotId: h.id, modelId: v.modelId, code: v.code, condition: 100 });
        return true;
    }
    function check(r) {
        const within = isWithinOperatingHours(gameState.gameMinutes, r.startTime, r.endTime), vs = vehsOf(r);
        if (!vs.length && !poolOf(r.kind).length) return;
        const n = within ? need(r) : 0, regular = vs.filter(v => !v.loan).length;
        vs.filter(v => v.loan && v.state === 'DWELL' && nowAbs() - (v.loan.since || 0) >= 90 && (!within || regular >= n)).forEach(giveBack);
        if (!within) return;
        let want = Math.max(0, n - vehsOf(r).length);
        const t = r.schedToday, em = t ? t.empty : 0;
        if (r._emD !== (t ? t.day : -1)) { r._emD = t ? t.day : -1; r._emSeen = 0; }
        if (!want && em > (r._emSeen || 0) && !vs.some(v => v.state === 'DWELL' && v.curHubId) && nowAbs() - (r._lastLoan || -1e9) > 180) want = 1;
        r._emSeen = em;
        for (let i = 0; i < want; i++) { const p = pick(r); if (!p) break; if (!borrow(r, p)) break; r._lastLoan = nowAbs(); }
    }
    let _lc = -1;
    const _sim = simulateTick;
    simulateTick = function () {
        const res = _sim.apply(this, arguments);
        try { const k = Math.floor(gameState.gameMinutes / 3); if (k !== _lc) { _lc = k; st().routes.forEach(check); } } catch (e) { console.warn('cadangan udara-laut', e); }
        return res;
    };
    window.asFleetInfo = function (r) {
        const n = need(r), res = Math.max(1, Math.ceil(n * 0.15)), vs = vehsOf(r), mm = mainModel(r), list = poolOf(r.kind), ends = [r.fromId, r.toId];
        return { run: n, res, ideal: n + res, have: vs.length, loans: vs.filter(v => v.loan).length, same: mm ? list.filter(x => x.modelId === mm && ends.includes(x.depotId)).length : 0, kind: list.filter(x => ends.includes(x.depotId)).length };
    };
})();
