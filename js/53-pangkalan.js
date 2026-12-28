/* Fase 2ay: pangkalan bus di Titik A / Titik B (titik putar) + garasi terkunci */
(function () {
    'use strict';
    const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
    const all = () => gameState.base = gameState.base || {};
    const cfg = (bus) => { const c = bus && all()[bus.id]; return c && bus.route && c.route === bus.route.id ? c : null; };
    const turn = (bus) => { const c = cfg(bus); if (!c || c.side !== 'B') return null; return getRouteTurnInfo(bus.route); };
    window.PK = {
        cfg,
        idx: (bus) => { const s = window.PR && !PR.off(bus) && PR.seg(bus); if (s) return Math.max(0, s.a.idx - 1);   // bus poros: langsung ke halte awal poros
            const t = turn(bus); return t ? t.idx : 0; },
        pos: (bus, path) => path[window.PK.idx(bus)] || path[0],
        // headway di titik B: satu per satu, sesuai urutan tiba
        releaseB(bus, hw) {
            const route = bus.route, now = gameState.day * 1440 + gameState.gameMinutes;
            if (route.dispatchMode === 'FIXED') {   // ikut daftar jam berangkat balik
                const L = (route.fixedTimesB && route.fixedTimesB.length ? route.fixedTimesB : route.fixedTimes || []).map(x => { const p = String(x).split(/[:.]/); return +p[0] * 60 + +p[1]; });
                const t = L.find(m => gameState.gameMinutes >= m && gameState.gameMinutes - m < 30 && route.slotB !== gameState.day * 1440 + m);
                bus.waitStartTicks = 0;
                if (t === undefined) return false;
                route.slotB = gameState.day * 1440 + t; return true;
            }
            if ((route.assignedBuses || []).some(b => b !== bus && b.atB && b.opState === 'WAITING_START' && (b.arrivedStartSeq || 0) < (bus.arrivedStartSeq || 0))) return false;
            const last = route.lastReleaseB;
            if (last != null && now >= last && now - last < hw) { bus.waitStartTicks = 0; return false; }
            route.lastReleaseB = now; return true;
        },
        // jam berangkat pertama hari ini
        hold(bus) {
            const c = cfg(bus);
            if (!c || c.t == null || c.day === gameState.day) return false;
            if (gameState.gameMinutes < c.t) { bus.waitStartTicks = 0; return true; }
            c.day = gameState.day; return false;
        },
        // bus pangkalan B pulang ke garasi dari titik putar, bukan dari A
        stayOut: (bus) => !!turn(bus) && bus.pendingRestReason !== 'MAINTENANCE',
        endsHere(bus, prevIdx) {
            const t = turn(bus);
            return !!t && !!bus.pendingRestReason && bus.pendingRestReason !== 'MAINTENANCE' && prevIdx < t.idx && bus.pathIdx >= t.idx;
        }
    };
    window.openPangkalan = function (routeId) {
        const route = (gameState.routes || []).find(r => r.id === routeId); if (!route) return;
        const L = getRouteStopPathIdx(route), ti = getRouteTurnInfo(route), path = route.pathCoords || [];
        const stopName = (id) => (gameState.stops.find(s => s.id === id) || {}).name || id;
        const buses = (gameState.buses || []).filter(b => b.route && b.route.id === routeId);
        const km = (d, p) => map.distance(d.coords, p) / 1000;
        const depots = (side) => { const p = side === 'B' && ti ? path[ti.idx] : path[0]; return (gameState.depots || []).slice().sort((x, y) => km(x, p) - km(y, p)).map(d => ({ d, km: km(d, p) })); };
        const o = window.panelView();
        o.innerHTML = `<button data-x="1" style="float:right">✕ Tutup</button><b>🅿️ Pangkalan – ${esc(route.name)}</b>
            <div style="margin-top:6px">A: ${L[0] ? esc(stopName(L[0].stopId)) : '-'}<br>B: ${ti ? esc(stopName(ti.stopId)) : 'tidak ada (rute bukan pulang-pergi)'}</div>`
            + buses.map(b => {
                const c = cfg(b) || { side: 'A' }, hh = c.t == null ? '' : String(Math.floor(c.t / 60)).padStart(2, '0') + ':' + String(c.t % 60).padStart(2, '0');
                return `<div data-bus="${b.id}" style="padding:8px 0;border-bottom:1px solid #1e293b"><b>${esc(b.code || b.id)}</b>
                <select class="s"><option value="A">Titik A</option>${ti ? `<option value="B" ${c.side === 'B' ? 'selected' : ''}>Titik B</option>` : ''}</select>
                Jam pertama <input class="t" type="time" value="${hh}">
                <select class="d" style="width:100%">${depots(c.side).map(x => `<option value="${x.d.id}" ${x.d.id === b.homeDepotId ? 'selected' : ''}>${esc(x.d.name || x.d.id)} (${x.km.toFixed(1)} km)</option>`).join('')}</select>
                <button class="ok">Simpan</button></div>`;
            }).join('');
        o.onchange = (e) => {
            if (e.target.className !== 's') return;
            e.target.parentNode.querySelector('.d').innerHTML = depots(e.target.value).map(x => `<option value="${x.d.id}">${esc(x.d.name || x.d.id)} (${x.km.toFixed(1)} km)</option>`).join('');
        };
        o.onclick = (e) => {
            if (e.target.dataset.x) { o.remove(); return; }
            if (e.target.className !== 'ok') return;
            const row = e.target.parentNode, bus = buses.find(b => String(b.id) === row.dataset.bus);
            const dep = (gameState.depots || []).find(d => String(d.id) === row.querySelector('.d').value);
            if (!dep) { showToast('Belum ada garasi.'); return; }
            const cap = dep.capacity || (getDepotTypeMeta(dep.typeId) || {}).capacity;
            const used = (gameState.buses || []).filter(b => b !== bus && b.homeDepotId === dep.id).length;
            if (cap && used >= cap) { showToast(`Garasi penuh (${used}/${cap}).`); return; }
            const t = row.querySelector('.t').value.split(':');
            all()[bus.id] = { route: routeId, side: row.querySelector('.s').value, t: t.length === 2 ? +t[0] * 60 + +t[1] : null };
            bus.homeDepotId = dep.id;
            try { saveGameToLocalStorage(false); } catch (err) { }
            showToast('Disimpan. Berlaku penuh saat bus berikutnya keluar dari garasi.');
        };
    };
    const _open = window.openLiniDetailModal;
    window.openLiniDetailModal = function (id) {
        const r = _open.apply(this, arguments), body = document.getElementById('lini-modal-body');
        if (body && (gameState.routes || []).some(x => x.id === id) && !document.getElementById('pk-btn')) {
            const b = document.createElement('button'); b.id = 'pk-btn'; b.textContent = '🅿️ Pangkalan A / B';
            b.style.cssText = 'width:100%;margin:4px 0'; b.onclick = () => window.openPangkalan(id); body.prepend(b);
        }
        return r;
    };
})();
