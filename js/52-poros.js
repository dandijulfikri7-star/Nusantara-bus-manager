/* Fase 2ax: bus poros (perbantuan) — melayani potongan rute, tetap satu lini */
(function () {
    'use strict';
    const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
    const all = () => gameState.poros = gameState.poros || {};
    const inHours = (str) => {
        const t = String(str || '').match(/\d{1,2}[:.]\d\d/g);
        if (!t || t.length < 2) return true;
        const m = t.map(x => { const p = x.split(/[:.]/); return +p[0] * 60 + +p[1]; }), now = gameState.gameMinutes;
        for (let i = 0; i + 1 < m.length; i += 2) if (m[i] <= m[i + 1] ? now >= m[i] && now < m[i + 1] : now >= m[i] || now < m[i + 1]) return true;
        return false;
    };
    // ruas aktif = indeks jalur halte awal & akhir
    function seg(bus) {
        const c = all()[bus.id];
        if (!c || !bus.route || c.route !== bus.route.id || !inHours(c.hours)) return null;
        const L = getRouteStopPathIdx(bus.route), a = L.find(x => x.stopId === c.a);
        const b = a && L.find(x => x.stopId === c.b && x.idx > a.idx);
        return b ? { a, b, ids: new Set(L.filter(x => x.idx >= a.idx && x.idx <= b.idx).map(x => x.stopId)) } : null;
    }
    window.PR = {
        seg,
        // setelah lewat ujung ruas, kembali ke halte awal
        step(bus) {
            const s = seg(bus);
            if (!s || (bus.pathIdx >= s.a.idx - 1 && bus.pathIdx <= s.b.idx)) return;
            if ((bus.onboardPax || []).some(p => s.ids.has(p.destStopId)) && bus.pathIdx < s.b.idx) return;
            bus.onboardPax = (bus.onboardPax || []).filter(p => s.ids.has(p.destStopId));
            bus.pathIdx = Math.max(0, s.a.idx - 1); bus._carryKm = 0; bus.lastVisitedStopId = null; bus.lastProcessedIdx = -1;
        }
    };
    window.openPoros = function (routeId) {
        const route = (gameState.routes || []).find(r => r.id === routeId); if (!route) return;
        const L = getRouteStopPathIdx(route), name = (id) => (gameState.stops.find(s => s.id === id) || {}).name || id;
        const buses = (gameState.buses || []).filter(b => b.route && b.route.id === routeId);
        const opts = L.map((x, i) => `<option value="${x.stopId}">${i + 1}. ${esc(name(x.stopId))}</option>`).join('');
        let o = document.getElementById('pr-ov'); if (o) o.remove();
        o = document.createElement('div'); o.id = 'pr-ov';
        o.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#0f172a;color:#e2e8f0;overflow:auto;padding:36px 14px;font-size:12px';
        o.innerHTML = `<button id="pr-x" style="float:right">✕ Tutup</button><b>🔁 Bus Poros – ${esc(route.name)}</b>
            <div style="margin-top:8px">Dari halte<select id="pr-a" style="width:100%">${opts}</select>Sampai halte<select id="pr-b" style="width:100%">${opts}</select>
            Jam aktif (kosong = sepanjang operasi)<input id="pr-h" placeholder="06:00-09:00, 16:00-19:00" style="width:100%"></div>
            <div style="margin-top:8px">${buses.map(b => { const c = all()[b.id]; return `<div style="padding:5px 0;border-bottom:1px solid #1e293b"><b>${esc(b.code || b.id)}</b> ${c ? 'Poros: ' + esc(name(c.a)) + ' → ' + esc(name(c.b)) + ' ' + esc(c.hours) : 'Reguler'}
            <button data-set="${b.id}">Jadikan poros</button>${c ? `<button data-del="${b.id}">Reguler</button>` : ''}</div>`; }).join('') || 'Belum ada bus di lini ini.'}</div>`;
        document.body.appendChild(o);
        o.querySelector('#pr-x').onclick = () => o.remove();
        o.onclick = (e) => {
            const set = e.target.dataset.set, del = e.target.dataset.del;
            if (set) {
                const a = o.querySelector('#pr-a').value, b = o.querySelector('#pr-b').value, x = L.find(s => s.stopId === a);
                if (!x || !L.some(s => s.stopId === b && s.idx > x.idx)) { showToast('Halte akhir harus sesudah halte awal dalam urutan rute.'); return; }
                const key = buses.find(v => String(v.id) === set).id;
                all()[key] = { route: routeId, a, b, hours: o.querySelector('#pr-h').value };
            } else if (del) delete all()[del]; else return;
            try { saveGameToLocalStorage(false); } catch (err) { }
            window.openPoros(routeId);
        };
    };
    // tombol di panel info rute + tombol statistik per lini
    const _info = window.openLiniDetailModal;
    if (_info) window.openLiniDetailModal = function (id) {
        const r = _info.apply(this, arguments), route = (gameState.routes || []).find(x => x.id === id), body = document.getElementById('lini-modal-body');
        if (route && body && !document.getElementById('pr-btn')) {
            const d = document.createElement('div'); d.id = 'pr-btn';
            d.innerHTML = '<button style="width:100%;margin:4px 0">🔁 Bus Poros (perbantuan)</button><button style="width:100%;margin-bottom:6px">📊 Asal–Tujuan lini ini</button>';
            d.children[0].onclick = () => window.openPoros(id); d.children[1].onclick = () => window.openOD(route.name);
            body.prepend(d);
        }
        return r;
    };
})();
