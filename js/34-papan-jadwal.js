/* ===== Fase 2aa: Papan jadwal di halte & stasiun =====
   Tiap kendaraan yang berhenti dicatat (rute, tujuan, jam). Papan menampilkan kedatangan berikutnya per rute/tujuan:
   jam terakhir lewat + interval jadwal, dan status tepat / telat bila sudah lewat dari seharusnya. */
(function () {
    'use strict';
    const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const nowAbs = () => gameState.day * 1440 + gameState.gameMinutes;
    const hhmm = (abs) => { const m = Math.round(((abs % 1440) + 1440) % 1440); return String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
    const REC = new Map();   // "B|stopId" / "T|stationId" -> Map(key -> rec)
    function rec(pk, key, r) {
        let m = REC.get(pk); if (!m) { m = new Map(); REC.set(pk, m); }
        const o = m.get(key), now = nowAbs();
        if (o && now - o.last > 1 && now - o.last < 180) r.gap = o.gap ? o.gap * 0.7 + (now - o.last) * 0.3 : now - o.last; else r.gap = o ? o.gap : 0;
        r.last = now; m.set(key, r);
    }
    const hwOf = (e) => { try { const h = window.schedAS && schedAS.hwAt(e, nowAbs()); return h && h < 999 ? h : (parseInt(e.headway) || 15); } catch (x) { return 15; } };
    const stopName = (id) => { const s = gameState.stops.find(x => x.id === id); return s ? s.name : 'Halte'; };

    if (typeof processBusStopBoardingAndAlighting === 'function') {
        const _p = processBusStopBoardingAndAlighting;
        processBusStopBoardingAndAlighting = function (bus, specificStopId, forceTerminus, stopIdx) {
            const res = _p.apply(this, arguments);
            try {
                if (specificStopId && bus && bus.route) {
                    const r = bus.route, list = getRouteStopPathIdx(r), ti = getRouteTurnInfo(r);
                    let dest;
                    if (r.pattern === 'LOOP' || !list.length) dest = 'Keliling';
                    else if (ti && typeof stopIdx === 'number') dest = stopName(stopIdx <= ti.k ? ti.stopId : list[0].stopId);
                    else dest = stopName(list[list.length - 1].stopId);
                    rec('B|' + specificStopId, r.id + '|' + dest, { ic: '🚌', label: r.signageText || r.name, color: r.signageColor, dest, ent: r, kind: 'B' });
                }
            } catch (e) { }
            return res;
        };
    }
    function hookTrain() {
        if (typeof window.trainHeadwayHold !== 'function' || window._papanHook) return;
        window._papanHook = true;
        const _h = window.trainHeadwayHold;
        window.trainHeadwayHold = function (tr, line, stObj) {
            try {
                if (stObj && line) {
                    let dest = 'Akhir'; try { const up = trainUpcomingStations(tr, line); if (up.length) dest = getTrainStationName(up[up.length - 1]); } catch (e) { }
                    rec('T|' + stObj.id, line.id + '|' + dest, { ic: '🚆', label: line.name, color: line.color, dest, ent: line, kind: 'T' });
                }
            } catch (e) { }
            return _h.apply(this, arguments);
        };
    }
    hookTrain(); setTimeout(hookTrain, 1500);

    function boardHtml(pk) {
        const m = REC.get(pk), now = nowAbs(), rows = [];
        if (m) m.forEach(o => {
            const e = o.ent; if (!e || e.dispatchMode === 'FIXED' || !isWithinOperatingHours(gameState.gameMinutes, e.startTime, e.endTime)) return;
            const hw = hwOf(e), gap = o.gap && o.gap > 0 ? Math.max(hw, Math.min(hw * 1.6, o.gap)) : hw, el = now - o.last;
            if (el > 240) return;
            let next = o.last + hw, st, col = '#4ade80';
            if (now > next + 2) { const late = Math.round(now - next); next = now + Math.max(1, Math.min(hw, 3)); st = `telat ${late} mnt`; col = '#fbbf24'; if (late > hw * 1.5) col = '#f87171'; }
            else if (next - now <= 1.5) st = 'segera';
            else st = 'tepat';
            rows.push({ o, next, st, col, wait: Math.max(0, Math.round(next - now)) });
        });
        try { if (window.FX) FX.boardRows(pk).forEach(x => rows.push(x)); } catch (e) { }
        rows.sort((a, b) => a.next - b.next);
        const body = rows.length ? rows.slice(0, 6).map(r => `<div style="display:flex;align-items:center;gap:6px;padding:3px 0;border-top:1px solid #1e293b;">
            <span style="flex-shrink:0;min-width:36px;text-align:center;border-radius:5px;padding:1px 4px;font-weight:700;background:${esc(r.o.color || '#334155')};color:#fff;font-size:10px;">${esc(String(r.o.label).slice(0, 8))}</span>
            <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${r.o.ic} ${esc(r.o.dest)}</span>
            <b style="color:#e2e8f0;">${hhmm(r.next)}</b><span style="color:${r.col};font-size:10px;min-width:62px;text-align:right;">${r.st}${r.wait > 1 && r.st === 'tepat' ? ` • ${r.wait}′` : ''}</span></div>`).join('')
            : '<div style="color:#64748b;">Menunggu kendaraan lewat… (papan terisi setelah ada kendaraan yang berhenti di sini)</div>';
        return `<strong style="font-size:11px;color:#fbbf24;">🕘 Papan Jadwal</strong><div style="font-size:10.5px;color:#cbd5e1;margin-top:4px;">${body}</div>`;
    }
    function mountBox(id, pk, refId) {
        const ref = document.getElementById(refId); if (!ref || !ref.parentNode) return;
        let b = document.getElementById(id);
        if (!b) { b = document.createElement('div'); b.id = id; b.className = 'card'; b.style.cssText = 'margin-bottom:10px;background:#0f172a;border:1px solid #334155;border-left:3px solid #f59e0b;border-radius:10px;padding:8px 10px;'; ref.parentNode.insertBefore(b, ref); }
        b.innerHTML = boardHtml(pk);
    }
    if (typeof refreshStopInspectorContent === 'function') {
        const _r = refreshStopInspectorContent;
        refreshStopInspectorContent = function () { const x = _r.apply(this, arguments); try { if (gameState.inspectingStopId) mountBox('papan-halte', 'B|' + gameState.inspectingStopId, 'stop-linked-poi-box'); } catch (e) { } return x; };
    }
    if (typeof refreshTrainStationPaxBox === 'function') {
        const _t = refreshTrainStationPaxBox;
        refreshTrainStationPaxBox = function () { const x = _t.apply(this, arguments); try { const m = document.getElementById('train-station-modal'); if (gameState.inspectingTrainStationId && m && m.style.display === 'flex') mountBox('papan-stasiun', 'T|' + gameState.inspectingTrainStationId, 'tstation-pax-box'); } catch (e) { } return x; };
    }
    window.papanJadwalDebug = { REC, boardHtml };
})();
