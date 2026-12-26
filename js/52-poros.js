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
    // bus milik rute induk saja (tanpa poros): dipakai semua hitungan headway induk
    window.indukBuses = (route) => (route.assignedBuses || []).filter(b => !all()[b.id]);
    window.PR = {
        seg,
        fixed(bus) { const c = all()[bus.id]; return !!(c && bus.route && c.route === bus.route.id && isWithinOperatingHours(gameState.gameMinutes, bus.route.startTime, bus.route.endTime) && inHours(c.hours)); },
        // di luar jam porosnya: pulang ke garasi
        off(bus) { const c = all()[bus.id]; return !!(c && bus.route && c.route === bus.route.id) && !this.fixed(bus); },
        ahead: (route, rank) => (route.assignedBuses || []).slice(0, Math.max(0, rank)).filter(b => all()[b.id]).length,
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
})();
