/* ===== Fase 2w: Pool armada cadangan =====
   - Beli bus TANPA trayek: dealer -> pilihan "Pool Cadangan" (bus disimpan di garasi/pool, kind BUS di storedFleet).
   - Trayek yang kekurangan bus (atau ada slot kosong dan tak ada bus siap di garasi) otomatis MEMINJAM bus pool:
     model yang sama dulu, lalu kelas yang sama (Mikrotrans/Transum/AKDP/AKAP). Tidak ada kelas serupa = jadwal tercatat kosong.
   - Bus pinjaman otomatis kembali ke pool saat tidak dibutuhkan (rotasi garasi: bus pinjaman selalu dipulangkan duluan). */
(function () {
    'use strict';
    const nowAbs = () => gameState.day * 1440 + gameState.gameMinutes;
    const pool = () => (gameState.storedFleet || []).filter(s => s.kind === 'BUS');
    const modelOf = (id) => BUS_MODELS.find(m => m.id === id);
    const depotOf = (id) => (gameState.depots || []).find(d => d.id === id);

    window.buyBusToPool = function (model) {
        const unitPrice = getEffectiveBusPrice(model);
        const qtyEl = document.getElementById(`buy-qty-${model.id}`);
        const qty = Math.max(1, parseInt(qtyEl && qtyEl.value || '1') || 1);
        const achDisc = (window.NSTUT ? NSTUT.claim('bus', unitPrice) : 0);
        const total = unitPrice * qty - achDisc;
        if (gameState.money < total) { showToast(`Kas PO tidak cukup untuk ${qty} unit (butuh ${formatJtOrM(total)})!`); return; }
        const deps = (gameState.depots || []).map(d => ({ d, free: getDepotTypeMeta(d.typeId).capacity - busPoolLoad(d) })).filter(x => x.free > 0).sort((a, b) => b.free - a.free);
        if (!deps.length) { showToast('🏢 Tidak ada Pool/Garasi dengan slot kosong. Bangun atau perluas Pool di tab Kantor/Pool.'); return; }
        const codes = new Set([...(gameState.buses || []).map(b => b.code), ...(gameState.storedFleet || []).map(s => s.code)]);
        let bought = 0, where = deps[0].d.name;
        gameState.storedFleet = gameState.storedFleet || [];
        for (let i = 0; i < qty; i++) {
            const slot = deps.find(x => x.free > 0); if (!slot) break;
            let n = 1000 + (gameState.buses || []).length + gameState.storedFleet.length + 1, code;
            do { code = 'B ' + (n++) + ' NST'; } while (codes.has(code));
            codes.add(code);
            gameState.storedFleet.push({ sid: newStoredId(), kind: 'BUS', depotId: slot.d.id, modelId: model.id, code, condition: 100 });
            slot.free--; bought++; where = slot.d.name;
        }
        const cost = Math.round(unitPrice * bought - (bought === qty ? achDisc : 0));
        gameState.money -= cost;
        if (achDisc && window.NSTUT && bought === qty) NSTUT.commit('bus', achDisc);
        try { updateHUD(); renderBusCatalog(); renderDepotsList(); } catch (e) { }
        try { saveGameToLocalStorage(false); } catch (e) { }
        showToast(bought < qty
            ? `📦 ${bought} dari ${qty} unit ${model.name} masuk pool (slot garasi penuh, sisanya tidak dibeli).`
            : `📦 ${bought} unit ${model.name} dibeli ke Pool Cadangan (${where}). Dipinjamkan otomatis ke trayek yang kekurangan bus.`);
    };

    function mainModelId(route) {
        const cnt = {}; (route.assignedBuses || []).forEach(b => { if (b.model) cnt[b.model.id] = (cnt[b.model.id] || 0) + 1; });
        let best = null, bn = 0; Object.keys(cnt).forEach(k => { if (cnt[k] > bn) { bn = cnt[k]; best = k; } });
        return best;
    }
    function reserveFor(route) {
        const list = pool().filter(s => (s.condition === undefined ? 100 : s.condition) >= 60);
        const cat = (s) => { const m = modelOf(s.modelId); return m ? m.category : null; };
        const main = mainModelId(route);
        let c = main ? list.filter(s => s.modelId === main) : [];
        let tier = 'sama';
        if (!c.length) { c = list.filter(s => cat(s) === route.type); tier = 'kelas'; }
        if (!c.length) return null;
        const p0 = (route.pathCoords || [])[0];
        c.sort((a, b) => ((b.condition === undefined ? 100 : b.condition) - (a.condition === undefined ? 100 : a.condition)) ||
            ((p0 && depotOf(a.depotId) && depotOf(b.depotId)) ? map.distance(depotOf(a.depotId).coords, p0) - map.distance(depotOf(b.depotId).coords, p0) : 0));
        return { s: c[0], tier };
    }
    function borrow(route, pick) {
        const s = pick.s, model = modelOf(s.modelId); if (!model) return false;
        gameState.storedFleet = gameState.storedFleet.filter(x => x.sid !== s.sid);
        gameState.money += getEffectiveBusPrice(model);          // deployBusToRoute memotong harga beli; dikembalikan (bus sudah milik PO)
        deployBusToRoute(model, route, false);
        const nb = gameState.buses[gameState.buses.length - 1];
        if (!nb) return false;
        nb.code = s.code; nb.condition = s.condition === undefined ? 100 : s.condition;
        nb.loan = { sid: s.sid, depotId: s.depotId, since: nowAbs() };
        try { nb.marker.setIcon(buildBusLeafletDivIcon(nb, false)); nb.marker.setTooltipContent(`<b>${nb.code} • ${model.name}</b><br>🔁 Cadangan dipinjam ke ${route.signageText || route.name}`); } catch (e) { }
        showToast(`🔁 ${nb.code} (${model.name}) dari pool dipinjam ke ${route.signageText || route.name}${pick.tier === 'kelas' ? ' (model berbeda, kelas sama)' : ''}.`);
        return true;
    }
    function giveBack(bus) {
        const dep = depotOf(bus.homeDepotId) || depotOf(bus.loan && bus.loan.depotId); if (!dep) return false;
        const code = bus.code, m = bus.model, cond = bus.condition, sid = (bus.loan && bus.loan.sid) || newStoredId();
        removeBusFromWorld(bus);
        gameState.storedFleet = gameState.storedFleet || [];
        gameState.storedFleet.push({ sid, kind: 'BUS', depotId: dep.id, modelId: m.id, code, condition: cond });
        return true;
    }
    function check(r) {
        const bs = r.assignedBuses || [], within = isWithinOperatingHours(gameState.gameMinutes, r.startTime, r.endTime);
        const need = within ? getRequiredActiveBusesForHeadway(r) : 0;
        // kembalikan bus pinjaman yang tidak lagi dibutuhkan (hanya yang sudah di garasi & sudah bertugas >= 60 mnt)
        const regular = bs.filter(b => !b.loan && b.condition >= 35).length;
        bs.filter(b => b.loan && b.opState === 'AT_DEPOT' && nowAbs() - (b.loan.since || 0) >= 60 && (!within || regular >= need)).forEach(giveBack);
        if (!within) return;
        const usable = bs.filter(b => b.condition >= 35).length;
        let want = Math.max(0, need - usable);
        const t = r.schedToday, em = t ? t.empty : 0;
        if (r._emD !== (t ? t.day : -1)) { r._emD = t ? t.day : -1; r._emSeen = 0; }
        if (!want && em > (r._emSeen || 0) && !bs.some(b => b.opState === 'AT_DEPOT' && b.condition >= 35)) want = 1;   // slot kosong & tak ada bus siap
        r._emSeen = em;
        for (let i = 0; i < want; i++) { const pick = reserveFor(r); if (!pick) { r._noReserve = nowAbs(); break; } if (!borrow(r, pick)) break; }
    }
    let _lastChk = -1;
    if (typeof simulateTick === 'function') {
        const _st = simulateTick;
        simulateTick = function () {
            const res = _st.apply(this, arguments);
            try {
                const k = Math.floor(gameState.gameMinutes / 3);
                if (k !== _lastChk) { _lastChk = k; (gameState.routes || []).forEach(r => { if (r.assignedBuses && r.pathCoords) check(r); }); }
            } catch (e) { console.warn('armada cadangan', e); }
            return res;
        };
    }
    window.reservePoolInfo = function (r) {
        const main = mainModelId(r), list = pool();
        const same = list.filter(s => s.modelId === main).length, cls = list.filter(s => { const m = modelOf(s.modelId); return m && m.category === r.type; }).length;
        const loans = (r.assignedBuses || []).filter(b => b.loan).length;
        return { same, cls, loans };
    };
    if (typeof openRouteEditor === 'function') {
        const _o = openRouteEditor;
        openRouteEditor = function (id) {
            const res = _o.apply(this, arguments);
            try {
                const r = (gameState.routes || []).find(x => x.id === id), box = document.getElementById('sched-box'); if (!r || !box) return res;
                const i = reservePoolInfo(r);
                box.insertAdjacentHTML('beforeend', `<div style="font-size:10.5px;color:#a5b4fc;margin-top:6px;">📦 Pool cadangan: <b>${i.same}</b> bus model sama, <b>${i.cls}</b> bus kelas ${esc2(r.type)} • sedang dipinjam: <b>${i.loans}</b></div>`);
            } catch (e) { }
            return res;
        };
    }
    const esc2 = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
})();
