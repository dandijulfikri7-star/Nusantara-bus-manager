/* Fase 2bk: kebutuhan armada untuk 5 pembagian waktu */
(function () {
    'use strict';
    const per = (route) => TIME_BANDS.map(b => {
        const m = b.startHour * 60 + 30;
        const hw = getRouteActiveHeadwayMinutes(route, m), n = getRequiredActiveBusesForHeadway(route, m) || 0;
        return { b, hw, n };
    });
    window.peakNeed = (route) => Math.max(0, ...per(route).map(x => x.n));
    function table(route) {
        if (route.dispatchMode === 'FIXED') { const x = document.createElement('div'); x.className = 'fleet-bands'; x.textContent = '🕒 Jadwal tetap: ' + (route.fixedTimes || []).join(', '); return x; }
        const rows = per(route), peak = Math.max(...rows.map(x => x.n));
        const have = (route.assignedBuses || []).filter(v => !(gameState.poros || {})[v.id]).length;
        const d = document.createElement('div'); d.className = 'fleet-bands';
        d.style.cssText = 'margin:6px 0;font-size:11px;line-height:1.7';
        d.innerHTML = `<b>🕒 Kebutuhan bus jalan per waktu</b> (punya ${have})<br>` + rows.map(x =>
            `${x.b.label.replace(/\s*\(.*\)/, '')} <small>${x.b.hoursLabel}</small>: ${x.n ? `<b style="color:${have >= x.n ? '#4ade80' : '#facc15'}">${x.n} bus</b> (tiap ${x.hw} mnt)` : 'tidak beroperasi'}`).join('<br>')
            + `<br>Puncak: <b>${peak}</b> bus, saran cadangan ${peak ? Math.max(1, Math.ceil(peak * 0.15)) : 0}`;
        return d;
    }
    const put = (route, where, how) => {
        if (!route || !where) return;
        where.parentNode.querySelectorAll('.fleet-bands').forEach(e => e.remove());
        where[how](table(route));
    };
    const _edit = updateEditRouteFleetCalc;
    updateEditRouteFleetCalc = function () {
        const r = _edit.apply(this, arguments);
        put((gameState.routes || []).find(x => x.id === gameState.editingRouteId), document.getElementById('edit-route-fleet-calc'), 'after');
        return r;
    };
    const _open = window.openLiniDetailModal;
    window.openLiniDetailModal = function (id) {
        const r = _open.apply(this, arguments), body = document.getElementById('lini-modal-body');
        if (body) { body.querySelectorAll('.fleet-bands').forEach(e => e.remove()); const route = (gameState.routes || []).find(x => x.id === id); if (route) body.prepend(table(route)); }
        return r;
    };
})();
