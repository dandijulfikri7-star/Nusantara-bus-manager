/* ===== Fase 2v: Jadwal slot headway (bus) =====
   - Slot berangkat tetap di dua terminus (titik awal & titik putar PP). Tiba lebih awal = menunggu slot; telat = slot berikutnya.
   - Jam tiba di tiap halte diturunkan dari slot (dipakai jadwal halte).
   - Rotasi armada: saat tidak dibutuhkan, yang paling lama bertugas pulang garasi lebih dulu; yang paling lama istirahat berangkat lebih dulu.
   - Hitungan slot tepat / telat / kosong per trayek (kartu editor trayek, daftar trayek, kotak pesan harian). */
(function () {
    'use strict';
    const GRACE_MAX = 3.5;               // toleransi telat (menit game) sebelum slot dianggap terlewat
    const nowAbs = () => gameState.day * 1440 + gameState.gameMinutes;
    const ST = (r) => (r._sch = r._sch || { S: { used: null }, T: { used: null }, ow: null });
    const isTrain = (r) => !r.assignedBuses && Array.isArray(r.nodes) && r.nodes.some(n => n.type === 'STATION');
    const isAS = (r) => r && (r.kind === 'AIR' || r.kind === 'SEA');
    let _bm = null, _bmK = -1;
    const bandRaw = (r, m) => {
        m = ((m % 1440) + 1440) % 1440;
        if (r.dispatchMode === 'FIXED' && window.FX) { const b = FX.bandSetting(r, null, m); return { headwayMin: b.headwayMin, targetUnits: b.targetUnits }; }
        if (!isTrain(r) && !isAS(r)) return _getRouteActiveBandSettingRaw(r, m);
        const k = gameState.day * 1440 + Math.floor(gameState.gameMinutes);
        if (k !== _bmK) { _bmK = k; _bm = new Map(); }
        const key = r.id + '|' + Math.floor(m); let v = _bm.get(key);
        if (!v) { const b = txBand(isAS(r) ? r.kind : 'TRAIN', r, Math.floor(m)); v = { headwayMin: b.headway, targetUnits: b.target }; _bm.set(key, v); }
        return v;
    };
    const hasTurn = (r) => isAS(r) ? true : isTrain(r) ? (r.pattern !== 'LOOP' && r.nodes.filter(n => n.type === 'STATION').length >= 2) : !!getRouteTurnInfo(r);
    const hwAt = (r, abs) => { if (r.dispatchMode === 'FIXED' && window.FX) return FX.minGap(r);  const b = bandRaw(r, abs); return Math.max(1, (b && b.headwayMin && b.headwayMin < 999) ? b.headwayMin : (parseInt(r.headway) || 15)); };
    const graceAt = (r, abs) => Math.min(GRACE_MAX, 0.3 * hwAt(r, abs));
    const hhmm = (abs) => { const m = Math.round(((abs % 1440) + 1440) % 1440); return String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };

    // ---- perkiraan waktu tempuh ----
    const kmPerMin = (r) => { const b = (r.assignedBuses || [])[0]; const v = b && b.model ? b.model.speedKmh : 40; return v / 60 * 0.9 * GROUND_SPEED_SCALE; };
    function travelMinTo(r, pathIdx) {
        const path = r.pathCoords || []; if (path.length < 2) return 0;
        const c = getPathSegKm(path), km = c.cum[Math.max(0, Math.min(pathIdx, path.length - 1))];
        const n = getRouteStopPathIdx(r).filter(x => x.idx < pathIdx).length;
        return km / kmPerMin(r) + n * 0.35;
    }
    function trainTurnEst(r) {
        const path = r.pathCoords || []; if (path.length < 4) return 10;
        const c = getPathSegKm(path), half = Math.floor(path.length / 2);
        const tr = (gameState.trains || []).find(t => t.lineId === r.id);
        const v = Math.max(20, (tr && tr.model ? tr.model.speedKmh : 80)) * GROUND_SPEED_SCALE;
        const st = r.nodes.filter(n => n.type === 'STATION').length;
        return c.cum[half] / (v / 60) + st * 4 * TICK_GAME_MIN + 1.5;
    }
    function turnOffset(r) {
        if (isAS(r)) {
            const ow = ST(r).ow, k = Math.floor(gameState.gameMinutes / 5) + ':' + (ow ? ow.n : 0);
            if (r._toff && r._toff.k === k) return r._toff.v;
            const turn = r.kind === 'AIR' ? 18 : 24;
            let est = 60; try { est = window._tx19.asNeed(r).cycle / 2; } catch (e) { }
            const v = Math.max(5, Math.ceil((ow && ow.n >= 2) ? ow.ema * 1.03 + turn : est));
            r._toff = { k, v }; return v;
        }
        if (isTrain(r)) {
            if (!hasTurn(r)) return null;
            const ow = ST(r).ow, k = Math.floor(gameState.gameMinutes / 5) + ':' + (ow ? ow.n : 0) + ':' + (r.pathCoords || []).length;
            if (r._toff && r._toff.k === k) return r._toff.v;
            const v = Math.max(2, Math.ceil((ow && ow.n >= 3) ? ow.ema * 1.05 + 2.5 : trainTurnEst(r)));
            r._toff = { k, v }; return v;
        }
        const ti = getRouteTurnInfo(r); if (!ti) return null;
        const ow = ST(r).ow, m5 = Math.floor(gameState.gameMinutes / 5);
        const k = m5 + ':' + (ow ? ow.n : 0) + ':' + (r.pathCoords ? r.pathCoords.length : 0) + ':' + ti.idx;
        if (r._toff && r._toff.k === k) return r._toff.v;
        const est = travelMinTo(r, ti.idx) + 1.5;
        const v = Math.max(2, Math.ceil((ow && ow.n >= 3) ? ow.ema * 1.05 + 2.5 : est));
        r._toff = { k, v }; return v;
    }
    // ---- grid slot ----
    function grid(r, term) {
        const off = term === 'T' ? turnOffset(r) : 0; if (term === 'T' && off === null) return [];
        const M = Math.floor(gameState.gameMinutes);
        const sig = [r.startTime, r.endTime, r.headway, r.dispatchMode, (r.fixedTimes || []).join(','), (r.fixedTimesB || []).join(','), (r.fixedDays || []).join(''), r.bandMode, JSON.stringify(r.timeBandSchedule || 0), off, gameState.day, M < 1 ? 0 : 1].join('|');
        r._grid = r._grid || {};
        const c = r._grid[term]; if (c && c.k === sig) return c.list;
        if (r.dispatchMode === 'FIXED' && window.FX) {
            const fl = FX.slots(r, term, gameState.day - 1, gameState.day + 1, term === 'T' ? off + 25 : null);
            r._grid[term] = { k: sig, list: fl }; return fl;
        }
        const startMin = timeStrToMinutes(r.startTime), dur = getOperatingDurationMinutes(r.startTime, r.endTime), list = [];
        for (let d = gameState.day - 1; d <= gameState.day + 1; d++) {
            let el = 0, g = 0;
            while (el <= dur && g++ < 1500) {
                const b = bandRaw(r, startMin + el);
                if (!b || b.targetUnits <= 0 || b.headwayMin >= 999) { el += 30; continue; }
                list.push(d * 1440 + startMin + el + off); el += Math.max(1, b.headwayMin);
            }
        }
        r._grid[term] = { k: sig, list }; return list;
    }
    function bisect(list, x) { let lo = 0, hi = list.length; while (lo < hi) { const m = (lo + hi) >> 1; if (list[m] < x) lo = m + 1; else hi = m; } return lo; }
    function target(r, term, arrAbs) {
        const list = grid(r, term), used = ST(r)[term].used;
        for (let i = bisect(list, arrAbs - GRACE_MAX - 0.001); i < list.length; i++) {
            const s = list[i];
            if (used !== null && s < used + 0.5 * hwAt(r, s)) continue;
            if (s < arrAbs - graceAt(r, s)) continue;
            return s;
        }
        return null;
    }
    // ---- statistik ----
    function rollStats(r) {
        let t = r.schedToday;
        if (!t || t.day !== gameState.day) {
            if (t && (t.empty + t.late) > 0) {
                r.schedYest = t;
                try { inboxPost('ARMADA', `🕒 Jadwal ${r.signageText || r.name} kemarin: ${t.empty} kosong, ${t.late} telat${t.late ? ` (rata-rata ${Math.round(t.lateMin / t.late)} mnt)` : ''}. Pertimbangkan armada cadangan.`); } catch (e) { }
            } else if (t) r.schedYest = t;
            t = r.schedToday = { day: gameState.day, ok: 0, late: 0, empty: 0, lateMin: 0, rows: [] };
        }
        return t;
    }
    function rec(r, term, s, status, lateMin) {
        const t = rollStats(r); t[status]++;
        if (status === 'late') t.lateMin += lateMin;
        if (status !== 'ok') { t.rows.push({ t: s, term, st: status, late: Math.round(lateMin) }); if (t.rows.length > 80) t.rows.shift(); }
    }
    function mark(r, term, s, atAbs) {
        ST(r)[term].used = s; ST(r)[term].firstDay = gameState.day;
        const late = Math.max(0, atAbs - s);
        rec(r, term, s, late > 1.5 ? 'late' : 'ok', late);
    }
    // ---- titik awal ----
    window.schedCanReleaseS = function (bus) {
        const r = bus.route;
        if (bus._wSeq !== bus.arrivedStartSeq) { bus._wSeq = bus.arrivedStartSeq; bus.arrAbs = nowAbs(); }
        const s = target(r, 'S', bus.arrAbs != null ? bus.arrAbs : nowAbs());
        if (s === null) return r.dispatchMode === 'FIXED' ? false : null;
        return nowAbs() >= s - 1e-6;
    };
    window.schedDepartS = function (bus) {
        const r = bus.route, s = target(r, 'S', bus.arrAbs != null ? bus.arrAbs : nowAbs());
        if (s !== null) mark(r, 'S', s, nowAbs());
        bus.depAbsS = nowAbs();
    };
    window.schedUntilNextS = function (r) {
        if (!r.assignedBuses || !r.assignedBuses.length) return null;
        const s = target(r, 'S', nowAbs()); return s === null ? (r.dispatchMode === 'FIXED' ? 99999 : null) : Math.max(0, s - nowAbs());
    };
    // ---- titik putar: kembalikan menit menunggu (atau null) ----
    window.schedTurn = function (bus, ti) {
        const r = bus.route, now = nowAbs();
        if (bus.depAbsS != null) {
            const ow = now - bus.depAbsS;
            if (ow > 1 && ow < 600) { const st = ST(r); st.ow = st.ow || { ema: ow, n: 0 }; st.ow.ema = st.ow.n ? st.ow.ema * 0.8 + ow * 0.2 : ow; st.ow.n++; }
            bus.depAbsS = null;
        }
        const s = target(r, 'T', now); if (s === null) return null;
        mark(r, 'T', s, Math.max(now, s));
        return Math.max(0, s - now);
    };
    // slot yang lewat tanpa bus = kosong (terpaksa kosong)
    function resolve(r) {
        const now = nowAbs(); rollStats(r);
        ['S', 'T'].forEach(term => {
            if (term === 'T' && !hasTurn(r)) return;
            const o = ST(r)[term], list = grid(r, term);
            if (o.used === null) { let last = -1e9; for (const s of list) { if (s + graceAt(r, s) < now) last = s; else break; } o.used = last; r._openAbs = now; return; }
            if (r._openDay !== gameState.day) { r._openDay = gameState.day; r._openAbs = now; }
            // pagi hari: sebelum kendaraan pertama sempat tiba, slot yang lewat tidak dihitung kosong
            const quiet = o.firstDay !== gameState.day && now < (r._openAbs || 0) + ((isTrain(r) || isAS(r)) ? (term === 'T' ? 150 : 90) : (term === 'T' ? 90 : 25));
            for (let i = bisect(list, o.used + 0.001); i < list.length; i++) {
                const s = list[i];
                if (s < o.used + 0.5 * hwAt(r, s)) continue;
                if (s + graceAt(r, s) >= now) break;
                o.used = s; if (!quiet) rec(r, term, s, 'empty', 0);
            }
        });
    }
    let _lastRes = -1;
    if (typeof simulateTick === 'function') {
        const _st = simulateTick;
        simulateTick = function () {
            const r = _st.apply(this, arguments);
            try {
                const m = Math.floor(gameState.gameMinutes);
                if (m !== _lastRes) {
                    _lastRes = m;
                    (gameState.routes || []).forEach(rt => { if (rt.assignedBuses && rt.assignedBuses.length && rt.pathCoords && isWithinOperatingHours(gameState.gameMinutes, rt.startTime, rt.endTime)) resolve(rt); });
                    ((gameState.airSea && gameState.airSea.routes) || []).forEach(a => { if ((gameState.airSea.vehicles || []).some(v => v.routeId === a.id) && isWithinOperatingHours(gameState.gameMinutes, a.startTime, a.endTime)) resolve(a); });
                    (gameState.trainLines || []).forEach(l => { if (l.pathCoords && l.pathCoords.length >= 4 && (gameState.trains || []).some(t => t.lineId === l.id) && isWithinOperatingHours(gameState.gameMinutes, l.startTime, l.endTime)) resolve(l); });
                }
            } catch (e) { console.warn('jadwal slot', e); }
            return r;
        };
    }
    // ---- rotasi armada ----
    window.schedRank = function (bus) {
        const r = bus.route, buses = r.assignedBuses || [], m = Math.floor(gameState.gameMinutes);
        let c = r._rot;
        if (!c || c.m !== m || c.n !== buses.length || c.d !== gameState.day) {
            const now = nowAbs(), arr = buses.map((b, i) => {
                let k;
                if (b.condition < 35) k = 1e9;
                else if (b.opState === 'AT_DEPOT') { if (b._rs == null) b._rs = now; b._as = null; const rest = now - b._rs; k = rest >= 30 ? -rest : 1e5 - rest; }
                else if (b.opState === 'RETURNING_TO_DEPOT') { b._as = null; k = 1e6; }
                else { if (b._as == null) b._as = now; b._rs = null; const f = now - b._as; k = f < 240 ? f - 1e5 : f; }
                if (b.loan && k < 1e9) k += 2e5;   // bus pinjaman dari pool: paling akhir dipakai, paling dulu dipulangkan
                return { b, k, i };
            });
            arr.sort((x, y) => x.k - y.k || x.i - y.i);
            c = r._rot = { m, n: buses.length, d: gameState.day, map: new Map() };
            arr.forEach((e, i) => c.map.set(e.b, i));
        }
        const v = c.map.get(bus); return v === undefined ? buses.length : v;
    };
    window.shouldBusBeActiveNowRot = function (r, rank, gm) {
        gm = gm === undefined ? gameState.gameMinutes : gm;
        if (!isWithinOperatingHours(gm, r.startTime, r.endTime)) {
            const us = ((timeStrToMinutes(r.startTime) - gm) % 1440 + 1440) % 1440;
            if (us > 60) return false;
            gm = timeStrToMinutes(r.startTime);   // menjelang buka: penilaian memakai kebutuhan di menit pertama operasional
        }
        const b = getRouteActiveBandSetting(r, gm);
        if (b.targetUnits <= 0 || b.headwayMin >= 999) return false;
        return rank < Math.min(b.targetUnits, getRequiredActiveBusesForHeadway(r, gm));
    };
    // ---- jam tiba di halte ----
    window.schedStopOffset = function (r, stopId, dir) {
        try {
            const list = getRouteStopPathIdx(r); if (!list.length) return null;
            const ti = getRouteTurnInfo(r);
            const first = list.find(x => x.stopId === stopId); if (!first) return null;
            if (ti && dir === 1) {
                let after = null; list.forEach((x, k) => { if (k > ti.k && x.stopId === stopId) after = x; });
                if (after) return Math.max(0, Math.round(turnOffset(r) + travelMinTo(r, after.idx) - travelMinTo(r, ti.idx)));
            }
            if (ti) { const f2 = list.find((x, k) => k <= ti.k && x.stopId === stopId) || first; return Math.max(0, Math.round(travelMinTo(r, f2.idx))); }
            return Math.max(0, Math.round(travelMinTo(r, first.idx)));
        } catch (e) { return null; }
    };
    window.schedAS = { target, mark, ST, hwAt, graceAt, rollStats, grid, hhmm };
    // ---- kereta: slot di stasiun ujung (dipanggil dari trainHeadwayHold). Mengembalikan tick tambahan (selalu 0) atau null ----
    window.schedTrainSlot = function (tr, line, stObj, isTerm, sts, noHold) {
        if (!isTerm || !sts || sts.length < 2) return null;
        const term = sts[0].stationId === stObj.id ? 'S' : 'T';
        if (term === 'T' && line.pattern === 'LOOP') return null;
        const now = nowAbs(), baseDwell = 4 * TICK_GAME_MIN;
        if (term === 'T' && tr._depAbsS != null) {
            const ow = now - tr._depAbsS;
            if (ow > 1 && ow < 900) { const st = ST(line); st.ow = st.ow || { ema: ow, n: 0 }; st.ow.ema = st.ow.n ? st.ow.ema * 0.8 + ow * 0.2 : ow; st.ow.n++; }
            tr._depAbsS = null;
        }
        const arr = now + baseDwell, s = target(line, term, arr); if (s === null) return null;
        if (noHold) { mark(line, term, s, arr); if (term === 'S') tr._depAbsS = arr; tr._slotHold = null; return 0; }
        mark(line, term, s, Math.max(arr, s));
        const hw = hwAt(line, s), w = Math.min(Math.max(0, s - arr), Math.max(12, hw * 1.5 + 10));
        tr._slotHold = w > 0.05 ? arr + w : null; tr._hwHoldUntil = tr._slotHold || 0;
        if (term === 'S') tr._depAbsS = arr + w;
        if (tr.marker && w > 0.5) { try { tr.marker.setTooltipContent(`<b>🚆 ${tr.code} • ${tr.model.name}</b><br>⏳ Menunggu jadwal berangkat ${hhmm(s)} (${Math.ceil(w)} mnt)`); } catch (e) { } }
        return 0;
    };
    // ---- tampilan ----
    window.schedBadge = function (r) {
        const t = r.schedToday; if (!t || (t.late + t.empty) === 0) return '';
        return `<span style="font-size:10px;color:#f59e0b;font-weight:700;">⏱ Jadwal hari ini: ${t.late} telat, ${t.empty} kosong</span><br>`;
    };
    window.schedHhmm = hhmm;
})();
