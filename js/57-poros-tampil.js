/* Fase 2bq: pantau bus poros, info bus & halte, beli armada poros dari menu Armada */
(function () {
    'use strict';
    const esc = (t) => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
    const lines = () => gameState.porosLines || [], cfgs = () => gameState.poros || {};
    const stopName = (id) => ((gameState.stops || []).find(s => s.id === id) || {}).name || '-';
    const lineOf = (bus) => bus && lines().find(l => l.id === (cfgs()[bus.id] || {}).line);
    const hoursOf = (l) => [[l.s1, l.e1], [l.s2, l.e2]].filter(x => x[0] && x[1]).map(x => x.join('-')).join(', ');

    // ---- pantau posisi bus, tampilan seperti lini biasa ----
    let timer = null;
    window.pantauPoros = function (lineId) {
        const l = lines().find(x => x.id === lineId); if (!l) return;
        const o = window.panelView(); clearInterval(timer); setTimeout(() => o.scrollIntoView({ block: 'start' }), 50);
        const draw = () => {
            if (!o.isConnected) { clearInterval(timer); return; }
            const r = gameState.routes.find(x => x.id === l.route), S = getRouteStopPathIdx(r);
            const mine = gameState.buses.filter(b => lineOf(b) === l);
            const a = S.find(x => x.stopId === l.a), b = a && S.find(x => x.stopId === l.b && x.idx > a.idx);
            if (!b) { o.innerHTML = 'Halte poros belum lengkap.'; return; }
            const ra = l.ra && S.find(x => x.stopId === l.ra && x.idx >= b.idx);
            const rb = ra && S.find(x => x.stopId === l.rb && x.idx > ra.idx);
            const list = (lo, hi) => S.filter(x => x.idx >= lo && x.idx <= hi);
            const dir = (title, stops) => `<h4 style="margin:10px 0 4px">${title}</h4>` + stops.map((s, i) => {
                const next = stops[i + 1] ? stops[i + 1].idx : s.idx + 1;
                const here = mine.filter(v => v.opState !== 'AT_DEPOT' && v.pathIdx >= s.idx && v.pathIdx < next);
                return `<div style="border-left:3px solid #38bdf8;padding:5px 8px">● ${esc(stopName(s.stopId))}${here.map(v => `<div style="color:#4ade80">🚌 ${esc(v.code)} • ${(v.onboardPax || []).reduce((n, p) => n + p.count, 0)} pnp</div>`).join('')}</div>`;
            }).join('');
            const depot = mine.filter(v => v.opState === 'AT_DEPOT').length, to = mine.filter(v => v.opState === 'DISPATCH_TO_START').length;
            o.innerHTML = `<button data-x>← Lini Poros</button> <b>${esc(l.name)}</b><div>${mine.length} bus • 🅿️ ${depot} di garasi • ➡️ ${to} menuju halte awal</div>`
                + dir('Berangkat', list(a.idx, b.idx)) + (rb ? dir('Pulang', list(ra.idx, rb.idx)) : dir('Pulang (otomatis)', list(b.idx + 1, Infinity).slice(0, 40)));
            o.onclick = (e) => { if (e.target.dataset.x !== undefined) { clearInterval(timer); window.openLiniPoros(); } };
        };
        draw(); timer = setInterval(draw, 2000);
    };

    // ---- beli armada poros dari menu Armada (tipe bus bebas) ----
    let target = '';
    const _deploy = deployBusToRoute;
    deployBusToRoute = function (model, route, notify) {
        const l = lines().find(x => x.id === target);
        const parent = l && gameState.routes.find(r => r.id === l.route);
        if (!parent) return _deploy.apply(this, arguments);
        const before = new Set(gameState.buses.map(b => b.id));
        const res = _deploy.call(this, model, parent, notify);
        gameState.poros = gameState.poros || {};
        gameState.buses.filter(b => !before.has(b.id)).forEach(b => {
            gameState.poros[b.id] = { line: l.id, route: l.route, a: l.a, b: l.b, ra: l.ra, rb: l.rb, hw: l.hw, hours: hoursOf(l) };
            showToast('🔁 ' + b.code + ' masuk poros ' + l.name);
        });
        return res;
    };
    function fleetPicker() {
        const tab = document.getElementById('tab-fleet'); if (!tab) return;
        if (!lines().length) return;
        let box = document.getElementById('pr-buy');
        if (!box) { box = document.createElement('div'); box.id = 'pr-buy'; box.style.cssText = 'padding:6px;font-size:11px'; tab.prepend(box); }
        const html = `🔁 Bus yang dibeli untuk:<select style="width:100%"><option value="">Lini biasa (sesuai pilihan di bawah)</option>${lines().map(l => `<option value="${l.id}" ${l.id === target ? 'selected' : ''}>Poros ${esc(l.name)}</option>`).join('')}</select>`;
        if (box._h !== html) { box._h = html; box.innerHTML = html; box.querySelector('select').onchange = (e) => { target = e.target.value; box._h = ''; }; }
    }

    // ---- info bus & info halte ----
    function busInfo() {
        const m = document.getElementById('bus-modal'), bus = gameState.buses.find(b => b.id === gameState.inspectingBusId);
        const anchor = document.getElementById('bus-modal-route');
        if (!m || m.style.display === 'none' || !bus || !anchor) return;
        let d = document.getElementById('bus-extra');
        if (d && d.dataset.bus === String(bus.id)) return;
        if (d) d.remove();
        const l = lineOf(bus);
        d = document.createElement('div'); d.id = 'bus-extra'; d.dataset.bus = bus.id; d.style.cssText = 'margin:6px 0;font-size:11px';
        d.innerHTML = (l ? `<b style="color:#facc15">🔁 Rute poros: ${esc(l.name)}</b><br>` : '') + `Garasi asal<select style="width:100%">${(gameState.depots || []).map(x => `<option value="${x.id}" ${x.id === bus.homeDepotId ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>`;
        d.querySelector('select').onchange = (e) => {
            const dep = gameState.depots.find(x => String(x.id) === e.target.value);
            if (busPoolLoad(dep) >= getDepotTypeMeta(dep.typeId).capacity) { showToast('Garasi penuh.'); e.target.value = bus.homeDepotId; return; }
            bus.homeDepotId = dep.id; saveGameToLocalStorage(false); showToast('Garasi diubah. Berlaku saat bus pulang.');
        };
        anchor.parentNode.after(d);
    }
    function stopInfo() {
        const m = document.getElementById('stop-modal'), id = gameState.inspectingStopId, title = document.getElementById('stop-modal-title');
        if (!m || m.style.display === 'none' || !id || !title) return;
        const html = lines().map(l => { const role = id === l.a ? '🟢 halte keberangkatan' : id === l.ra ? '🟢 keberangkatan pulang' : (id === l.b || id === l.rb) ? '🔚 halte akhir' : ''; return role ? `<div>🔁 Poros ${esc(l.name)}: ${role}</div>` : ''; }).join('');
        let d = document.getElementById('stop-extra');
        if (!d) { d = document.createElement('div'); d.id = 'stop-extra'; d.style.cssText = 'font-size:11px;color:#facc15;margin:4px 0'; title.parentNode.after(d); }
        if (d._h !== html) { d._h = html; d.innerHTML = html; }
    }
    setInterval(() => { try { fleetPicker(); busInfo(); stopInfo(); } catch (e) { console.warn(e); } }, 800);
})();
