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
        if (!b) return null;
        // ruas arah balik: halte terdekat di paruh pulang
        const P = bus.route.pathCoords || [], ti = getRouteTurnInfo(bus.route);
        let ra = null, rb = null;
        const ma = c.ra && L.find(x => x.stopId === c.ra && x.idx >= b.idx);
        const mb = ma && c.rb && (c.rb === L[0].stopId ? { idx: P.length - 1 } : L.find(x => x.stopId === c.rb && x.idx > ma.idx));
        if (ma && mb) { ra = ma; rb = mb; }
        else if (ti && b.idx <= ti.idx && P.length) {
            const near = (p, min) => L.filter(x => x.idx >= min).map(x => ({ x, d: map.distance(P[p], P[x.idx]) })).filter(o => o.d < 500).sort((m, n) => m.d - n.d).map(o => o.x)[0];
            ra = near(b.idx, ti.idx);
            rb = ra && (a.idx === L[0].idx ? { idx: P.length - 1 } : near(a.idx, ra.idx + 1));
        }
        const back = ra && rb ? { ra, rb } : null;
        const range = (lo, hi) => new Set(L.filter(x => x.idx >= lo && x.idx <= hi).map(x => x.stopId));
        const onBack = back && c.leg === 'back';
        const ids = onBack ? range(ra.idx, rb.idx) : range(a.idx, b.idx);
        if (onBack && a.idx === L[0].idx) ids.add(a.stopId);
        return { a, b, back, turn: ti ? ti.idx : Infinity, ids };
    }
    const now = () => gameState.day * 1440 + gameState.gameMinutes;
    window.PR = {
        seg,
        fixed: (bus) => { const c = all()[bus.id]; return !!(c && bus.route && c.route === bus.route.id && isWithinOperatingHours(gameState.gameMinutes, bus.route.startTime, bus.route.endTime)); },
        // headway antar bus poros + berseling dengan bus rute penuh
        hold(bus) {
            const c = all()[bus.id], s = c && c.wait && seg(bus);
            if (!s || bus.pendingRestReason) return false;
            const t = now();
            if (t < c.ready) return true;
            const last = Math.max(0, ...Object.values(all()).filter(x => x !== c && x.route === c.route && x.dep).map(x => x.dep));
            if (last && t - last < (c.hw || 10)) return true;
            const near = t - c.ready < 4 && bus.marker && (bus.route.assignedBuses || []).some(b => b !== bus && !all()[b.id] && b.opState === 'OPERATING' && b.marker && map.distance(b.marker.getLatLng(), bus.marker.getLatLng()) < 350);
            if (near) return true;
            c.wait = false; c.dep = t; return false;
        },
        // setelah lewat ujung ruas, kembali ke halte awal
        step(bus) {
            const s = seg(bus);
            if (!s) return;
            const c = all()[bus.id], p = bus.pathIdx;
            const jump = (idx) => {
                bus.onboardPax = (bus.onboardPax || []).filter(x => s.ids.has(x.destStopId));
                bus.pathIdx = Math.max(0, idx - 1); bus._carryKm = 0; bus.lastVisitedStopId = null; bus.lastProcessedIdx = -1;
            };
            const restart = () => { c.leg = 'go'; c.wait = true; c.ready = now(); };
            if (c.leg === 'back' && s.back) {
                const { ra, rb } = s.back;
                if (p >= ra.idx - 1 && p <= rb.idx) return;
                restart();
                if (p >= s.turn) jump(s.a.idx);          // selesai arah balik di tengah rute
                return;                                  // (kalau sudah lewat ujung rute, bus memang sudah di A)
            }
            if (p >= s.a.idx - 1 && p <= s.b.idx) return;
            if (p > s.b.idx && s.back) {                 // sampai ujung: putar, angkut arah balik
                c.leg = 'back';
                if (s.back.ra.idx > s.b.idx) jump(s.back.ra.idx);
                return;
            }
            restart(); jump(s.a.idx);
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
            Jam aktif (kosong = sepanjang operasi)<input id="pr-h" placeholder="06:00-09:00, 16:00-19:00" style="width:100%">
            Headway antar bus poros (menit)<input id="pr-w" type="number" min="1" value="10" style="width:100%">
            Pulang: mulai dari<select id="pr-ra" style="width:100%"><option value="">Otomatis</option>${opts}</select>Pulang: sampai<select id="pr-rb" style="width:100%"><option value="">Otomatis</option>${opts}</select>
            <div id="pr-need" style="margin-top:6px;color:#facc15"></div></div>
            <div style="margin-top:8px">${buses.map(b => { const c = all()[b.id]; return `<div style="padding:5px 0;border-bottom:1px solid #1e293b"><b>${esc(b.code || b.id)}</b> ${c ? 'Poros: ' + esc(name(c.a)) + ' → ' + esc(name(c.b)) + ' ' + esc(c.hours) : 'Reguler'}
            <button data-set="${b.id}">Jadikan poros</button>${c ? `<button data-del="${b.id}">Reguler</button>` : ''}</div>`; }).join('') || 'Belum ada bus di lini ini.'}</div>`;
        document.body.appendChild(o);
        o.querySelector('#pr-x').onclick = () => o.remove();
        // kebutuhan armada = waktu pulang-pergi ruas / headway poros
        const need = () => {
            const P = route.pathCoords || [], a = L.find(x => x.stopId === o.querySelector('#pr-a').value), b = a && L.find(x => x.stopId === o.querySelector('#pr-b').value && x.idx > a.idx);
            const el = o.querySelector('#pr-need'), m = buses[0] && buses[0].model;
            if (!b || !m) { el.textContent = 'Pilih halte awal dan akhir untuk melihat kebutuhan bus.'; return; }
            let km = 0; for (let i = a.idx + 1; i <= b.idx; i++) km += map.distance(P[i - 1], P[i]) / 1000;
            const min = 2 * (km / (m.speedKmh * GROUND_SPEED_SCALE / 60) + 0.5 * L.filter(x => x.idx > a.idx && x.idx <= b.idx).length);
            const hw = Math.max(1, +o.querySelector('#pr-w').value || 10);
            const have = buses.filter(v => { const c = all()[v.id]; return c && c.a === a.stopId && c.b === b.stopId; }).length;
            el.textContent = 'Perkiraan butuh ' + Math.ceil(min / hw) + ' bus (pulang-pergi ±' + Math.round(min) + ' mnt). Sudah disiapkan: ' + have + '. Tambah bus lewat tombol + Bus di lini, lalu jadikan poros.';
        };
        o.oninput = o.onchange = need; need();
        o.onclick = (e) => {
            const add = e.target.dataset.add, del = e.target.dataset.del;
            let set = e.target.dataset.set;
            if (set || add) {
                const a = o.querySelector('#pr-a').value, b = o.querySelector('#pr-b').value, x = L.find(s => s.stopId === a);
                if (!x || !L.some(s => s.stopId === b && s.idx > x.idx)) { showToast('Halte akhir harus sesudah halte awal dalam urutan rute.'); return; }
                const nb = buses.find(v => String(v.id) === set);
                if (!nb) return;
                const key = nb.id;
                all()[key] = { route: routeId, a, b, hours: o.querySelector('#pr-h').value, hw: Math.max(1, +o.querySelector('#pr-w').value || 10), ra: o.querySelector('#pr-ra').value, rb: o.querySelector('#pr-rb').value };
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
