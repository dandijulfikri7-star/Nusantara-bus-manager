/* Fase 2bs: rute pulang-pergi otomatis berangkat dari dua ujung (bus & kereta) */
(function () {
    'use strict';
    const base = () => gameState.base = gameState.base || {};
    const isOff = (id) => !!base()['off_' + id];
    function nearestDepot(bus, p) {
        const used = {}; (gameState.buses || []).forEach(b => { if (b !== bus) used[b.homeDepotId] = (used[b.homeDepotId] || 0) + 1; });
        return (gameState.depots || []).filter(d => (used[d.id] || 0) < getDepotTypeMeta(d.typeId).capacity).sort((x, y) => map.distance(x.coords, p) - map.distance(y.coords, p))[0];
    }
    function assignBuses() {
        (gameState.routes || []).forEach(r => {
            if (r.pattern === 'LOOP' || isOff(r.id) || !r.pathCoords) return;
            const ti = getRouteTurnInfo(r); if (!ti) return;
            (window.indukBuses ? indukBuses(r) : r.assignedBuses || []).forEach((b, i) => {
                const c = base()[b.id];
                if (b.opState !== 'AT_DEPOT' || (c && c.route === r.id)) return;   // setelan manual tidak ditimpa
                const side = i % 2 ? 'B' : 'A';
                base()[b.id] = { route: r.id, side, t: null, auto: true };
                const d = nearestDepot(b, r.pathCoords[side === 'B' ? ti.idx : 0]); if (d) b.homeDepotId = d.id;
            });
        });
    }
    // kereta: saat keluar depo, bergantian mulai dari ujung awal dan ujung seberang
    const bIdx = (line) => {
        const st = (line.nodes || []).filter(n => n.type === 'STATION'); if (st.length < 2) return 0;
        const s = (gameState.trainStations || []).find(x => x.id === st[st.length - 1].stationId); if (!s || !s.coords) return 0;
        let best = 0, bd = Infinity; line.pathCoords.forEach((p, i) => { const d = map.distance(p, s.coords); if (d < bd - 1) { bd = d; best = i; } });
        return best;
    };
    window.AB = {
        trainStart(tr, line) {
            if (line.pattern === 'LOOP' || isOff(line.id) || !line.pathCoords) return;
            const list = (gameState.trains || []).filter(t => t.lineId === tr.lineId);
            tr.pathIdx = list.indexOf(tr) % 2 ? bIdx(line) : 0; tr._carryKm = 0; tr.lastStationId = null; tr.dockedStationId = null; tr.seqPtr = null;
            if (tr.marker) tr.marker.setLatLng(line.pathCoords[tr.pathIdx]);
        }
    };
    const _tick = simulateTick;
    simulateTick = function () { try { assignBuses(); } catch (e) { console.warn(e); } return _tick.apply(this, arguments); };
    // sakelar di halaman Pangkalan
    const _open = window.openPangkalan;
    window.openPangkalan = function (routeId) {
        const res = _open.apply(this, arguments), o = document.getElementById('lp-view');
        if (o) {
            const b = document.createElement('button'); b.style.cssText = 'width:100%;margin:6px 0';
            b.textContent = 'A & B otomatis: ' + (isOff(routeId) ? 'MATI' : 'NYALA');
            b.onclick = (e) => {
                e.stopPropagation();
                if (isOff(routeId)) delete base()['off_' + routeId];
                else { base()['off_' + routeId] = true; Object.keys(base()).forEach(k => { if (base()[k].auto && base()[k].route === routeId) delete base()[k]; }); }
                window.openPangkalan(routeId);
            };
            o.prepend(b);
            // hapus setelan manual: satu lini, atau semua lini sekaligus
            const reset = (label, ids) => {
                const x = document.createElement('button'); x.style.cssText = 'width:100%;margin:0 0 6px'; x.textContent = label;
                let sure = false;
                x.onclick = (e) => {
                    e.stopPropagation();
                    if (!sure) { sure = true; x.textContent = 'Ketuk sekali lagi untuk konfirmasi'; return; }
                    let n = 0;
                    Object.keys(base()).forEach(k => { const c = base()[k]; if (!k.startsWith('off_') && (!ids || c.route === ids)) { delete base()[k]; n++; } });
                    if (ids) delete base()['off_' + ids]; else Object.keys(base()).forEach(k => delete base()[k]);
                    try { saveGameToLocalStorage(false); } catch (err) { }
                    showToast(n + ' bus kembali ke otomatis. Berlaku saat bus berada di garasi.');
                    window.openPangkalan(routeId);
                };
                b.after(x);
            };
            reset('♻️ Reset SEMUA lini ke otomatis');
            reset('♻️ Reset lini ini ke otomatis', routeId);
        }
        return res;
    };
})();
