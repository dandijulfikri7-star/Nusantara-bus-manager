/* ===== Fase 2ak: Jadwal Tetap (jam & hari) untuk AKDP / AKAP / Perintis (bus) dan KA jarak jauh =====
   Mode ketiga di samping Headway dan Jumlah Bus Manual. Rute memegang:
     fixedTimes  : ['06:00','09:30',...]  jam berangkat dari ujung awal
     fixedTimesB : jam berangkat dari ujung seberang (kosong = otomatis: jam awal + lama tempuh + istirahat)
     fixedDays   : [Sen..Min] true/false
   Mesin slot (27-jadwal-slot.js) memakai daftar slot ini menggantikan grid headway.
   Armada yang dibutuhkan dihitung dari jam, lama tempuh, dan istirahat; bus parkir di depo bila belum ada jadwal. */
(function () {
    'use strict';
    const DAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
    const PRESET = {
        all: [1, 1, 1, 1, 1, 1, 1], wk: [1, 1, 1, 1, 1, 0, 0], we: [0, 0, 0, 0, 0, 1, 1], jmn: [0, 0, 0, 0, 1, 1, 1]
    };
    const ELIGIBLE = { AKDP: 1, AKAP: 1, PERINTIS: 1 };
    const ELIG_TRAIN = { KA_JARAK_JAUH: 1, KA_LOKAL: 1, KRL: 1, MRT: 1, LRT: 1, MRT_LRT: 1, TREM: 1, HSR: 1 };
    const isTrain = (r) => !r.assignedBuses && Array.isArray(r.nodes) && r.nodes.some(n => n.type === 'STATION');
    const SPEED = { AKDP: 52, AKAP: 72, PERINTIS: 42, TRANSUM: 42, MIKROTRANS: 38 };
    const LAYOVER = 25;      // istirahat di ujung seberang (menit)
    const LEAD = 120;        // bus mulai disiapkan sekian menit sebelum jam berangkat
    const TAIL = 20;
    const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const tm = (s) => { const m = /^(\d{1,2}):(\d{2})/.exec(s || ''); return m ? ((+m[1]) % 24) * 60 + Math.min(59, +m[2]) : null; };
    const hh = (m) => { m = ((Math.round(m) % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
    const wdOf = (day) => { const b = new Date(2026, 11, 2); b.setDate(b.getDate() + (day | 0) - 1); return (b.getDay() + 6) % 7; };   // 0 = Senin
    const dayOn = (r, day) => { const d = r.fixedDays; return !Array.isArray(d) || d.length !== 7 ? true : !!d[wdOf(day)]; };

    // ---- data jadwal ----
    function listA(r) { const o = {}; (r.fixedTimes || []).forEach(s => { const m = tm(s); if (m !== null) o[m] = 1; }); return Object.keys(o).map(Number).sort((a, b) => a - b); }
    function listB(r) { const o = {}; (r.fixedTimesB || []).forEach(s => { const m = tm(s); if (m !== null) o[m] = 1; }); return Object.keys(o).map(Number).sort((a, b) => a - b); }
    function oneWay(r) {
        if (isTrain(r)) {
            const k = Math.floor((gameState.day * 1440 + gameState.gameMinutes) / 30);
            if (r._fxOW && r._fxOWk === k) return r._fxOW;
            let v = 60; try { v = Math.max(8, window._tx19.trainFleetNeed(r, { headway: 60 }).run); } catch (e) { v = Math.max(8, (parseFloat(r.distanceKm) || 60) / 70 * 60); }
            r._fxOW = v; r._fxOWk = k; return v;
        }
        const km = parseFloat(r.distanceKm) || 20;
        let spd = SPEED[r.type] || 50;
        const b = (r.assignedBuses || [])[0]; if (b && b.model && b.model.speedKmh) spd = Math.min(spd, b.model.speedKmh * 0.95);
        const stops = (r.nodes || []).filter(n => n.type === 'STOP').length;
        return Math.max(8, km / spd * 60 + stops * 1.5);
    }
    function cycle(r) { return r.pattern === 'LOOP' ? oneWay(r) + 10 : 2 * oneWay(r) + 2 * LAYOVER; }
    function minGap(r) {
        const all = listA(r).concat(r.fixedTimesB && r.fixedTimesB.length ? listB(r) : []);
        const s = all.slice().sort((a, b) => a - b); let g = 1440;
        for (let i = 1; i < s.length; i++) if (s[i] - s[i - 1] > 0) g = Math.min(g, s[i] - s[i - 1]);
        return Math.max(2, Math.min(g, 720));
    }
    function need(r) {
        const a = listA(r), b = r.fixedTimesB && r.fixedTimesB.length ? listB(r) : [], cyc = cycle(r);
        const cnt = (L) => { let mx = 0; L.forEach(s => { let c = 0; L.forEach(t => { const d = ((t - s) % 1440 + 1440) % 1440; if (d < cyc) c++; }); mx = Math.max(mx, c); }); return mx; };
        return Math.max(1, cnt(a), cnt(b));
    }
    // departure di ujung awal ('S') atau ujung seberang ('T'), dalam menit absolut, untuk hari-hari d0..d1
    function slots(r, term, d0, d1, turnOff) {
        const out = [], a = listA(r), b = listB(r), ow = oneWay(r) + LAYOVER;
        for (let d = d0; d <= d1; d++) {
            if (!dayOn(r, d)) continue;
            if (term === 'S') a.forEach(t => out.push(d * 1440 + t));
            else if (r.pattern === 'LOOP') continue;
            else if (b.length) b.forEach(t => out.push(d * 1440 + t));
            else a.forEach(t => out.push(d * 1440 + t + (turnOff != null ? turnOff : ow)));
        }
        return out.sort((x, y) => x - y);
    }
    function active(r, abs) {
        const k = Math.floor(abs);
        if (r._fxAct && r._fxAct.k === k) return r._fxAct.v;
        const d = Math.floor(abs / 1440), cyc = cycle(r), ow = oneWay(r) + LAYOVER;
        let v = false;
        const chk = (L, extra) => { for (const s of L) { if (abs >= s - LEAD && abs <= s + cyc + TAIL + (extra || 0)) return true; } return false; };
        v = chk(slots(r, 'S', d - 1, d + 1)) || (r.pattern !== 'LOOP' && chk(slots(r, 'T', d - 1, d + 1, ow), 0));
        r._fxAct = { k, v }; return v;
    }
    function bandSetting(r, band, gm) {
        const abs = gameState.day * 1440 + (gm != null ? gm : gameState.gameMinutes);
        const n = r._fxNeed || (r._fxNeed = need(r)), hw = Math.max(1, Math.round(cycle(r) / n));
        return active(r, abs) ? { band, mode: 'FIXED', targetUnits: n, headwayMin: Math.min(hw, 998) } : { band, mode: 'FIXED', targetUnits: 0, headwayMin: Math.min(hw, 998) };
    }
    // rute tercatat ulang bila jam/hari/jarak berubah
    function invalidate(r) { delete r._fxNeed; delete r._fxAct; delete r._fxOW; delete r._fxOWk; if (r._grid) r._grid = {}; }
    function applyToRoute(r, d) {
        r.fixedTimes = d.times.slice(); r.fixedTimesB = d.customB ? d.timesB.slice() : []; r.fixedDays = d.days.map(x => !!x);
        derive(r);
    }
    function derive(r) {
        invalidate(r);
        const a = listA(r); if (!a.length) return;
        const n = need(r), cyc = cycle(r), last = Math.max(a[a.length - 1], r.fixedTimesB && r.fixedTimesB.length ? listB(r).slice(-1)[0] : 0);
        r._fxNeed = n; r.fixedNeed = n;
        r.headway = Math.max(1, Math.round(cyc / n));
        const st = a[0] - 45, span = (last + cyc + 30) - st;
        r.startTime = hh(st);
        r.endTime = span >= 1440 ? hh(st - 1) : hh(last + cyc + 30);
        r.dispatchMode = 'FIXED'; r.bandMode = 'DAY';
    }
    function summary(r) {
        const a = listA(r); if (!a.length) return 'Belum ada jam berangkat';
        const days = Array.isArray(r.fixedDays) && r.fixedDays.length === 7 ? r.fixedDays : [1, 1, 1, 1, 1, 1, 1];
        const dn = days.every(Boolean) ? 'Setiap hari' : days.map((x, i) => x ? DAYS[i] : null).filter(Boolean).join(' ');
        return `${a.length}× berangkat (${a.slice(0, 4).map(hh).join(', ')}${a.length > 4 ? '…' : ''}) • ${dn}`;
    }

    // ---- papan jadwal halte ----
    function boardRows(pk) {
        const rows = [];
        if (pk && pk.slice(0, 2) === 'T|') return trainBoardRows(pk.slice(2));
        if (!pk || pk.slice(0, 2) !== 'B|') return rows;
        const stopId = pk.slice(2), now = gameState.day * 1440 + gameState.gameMinutes;
        (gameState.routes || []).forEach(r => {
            if (r.dispatchMode !== 'FIXED') return;
            if (!(r.nodes || []).some(n => n.type === 'STOP' && n.stopId === stopId)) return;
            try {
            const d = Math.floor(now / 1440);
            const cand = [];
            let turn = null, list = []; try { turn = getRouteTurnInfo(r); list = getRouteStopPathIdx(r); } catch (e) { }
            const so = (dir) => { try { const v = window.schedStopOffset ? schedStopOffset(r, stopId, dir) : 0; return v == null ? 0 : v; } catch (e) { return 0; } };
            const ow = oneWay(r) + LAYOVER;
            slots(r, 'S', d - 1, d + 2).forEach(s => cand.push({ t: s + so(0), dir: 0 }));
            if (turn) slots(r, 'T', d - 1, d + 2, ow).forEach(s => cand.push({ t: s + so(1), dir: 1 }));
            cand.sort((x, y) => x.t - y.t);
            const nm = (id) => { const s = (gameState.stops || []).find(x => x.id === id); return s ? s.name : 'Halte'; };
            cand.filter(c => c.t >= now - 2).slice(0, 2).forEach(c => {
                const lastN = (r.nodes || []).filter(n => n.type === 'STOP'), dest = r.pattern === 'LOOP' ? 'Keliling' : nm(c.dir === 0 ? (turn ? turn.stopId : (list.length ? list[list.length - 1].stopId : (lastN.length ? lastN[lastN.length - 1].stopId : ''))) : (list.length ? list[0].stopId : (lastN.length ? lastN[0].stopId : '')));
                const wait = Math.round(c.t - now);
                rows.push({ o: { label: r.signageText || r.name, color: r.signageColor, ic: '📅', dest: dest }, next: c.t, st: wait <= 1.5 ? 'segera' : 'terjadwal', col: wait <= 1.5 ? '#4ade80' : '#7dd3fc', wait });
            });
            } catch (e) { }
        });
        return rows;
    }

    function trainBoardRows(stId) {
        const rows = [], now = gameState.day * 1440 + gameState.gameMinutes, d = Math.floor(now / 1440);
        (gameState.trainLines || []).forEach(r => {
            if (r.dispatchMode !== 'FIXED') return;
            try {
                const ns = (r.nodes || []).filter(n => n.type === 'STATION'), idx = ns.findIndex(n => n.stationId === stId);
                if (idx < 0 || ns.length < 2) return;
                const ow = oneWay(r), f = idx / (ns.length - 1), cand = [];
                slots(r, 'S', d - 1, d + 2).forEach(s => { if (idx < ns.length - 1) cand.push({ t: s + f * ow, dest: ns[ns.length - 1].name }); });
                if (r.pattern !== 'LOOP') slots(r, 'T', d - 1, d + 2, ow + LAYOVER).forEach(s => { if (idx > 0) cand.push({ t: s + (1 - f) * ow, dest: ns[0].name }); });
                cand.sort((x, y) => x.t - y.t);
                cand.filter(c => c.t >= now - 2).slice(0, 2).forEach(c => {
                    const wait = Math.round(c.t - now);
                    rows.push({ o: { label: r.signageText || r.name, color: r.signageColor || r.color, ic: '📅', dest: c.dest }, next: c.t, st: wait <= 1.5 ? 'segera' : 'terjadwal', col: wait <= 1.5 ? '#4ade80' : '#7dd3fc', wait });
                });
            } catch (e) { }
        });
        return rows;
    }

    // ---- UI form (new / edit / tx) ----
    const DR = { new: null, edit: null, tx: null };
    const blank = () => ({ times: [], timesB: [], customB: false, days: [1, 1, 1, 1, 1, 1, 1] });
    DR.new = blank(); DR.edit = blank(); DR.tx = blank();
    const boxId = (p) => 'fx-box-' + p;
    const selId = (p) => p === 'new' ? 'route-dispatch-mode' : (p === 'edit' ? 'edit-route-dispatch-mode' : 'tx-mode');
    function boxHtml(p) {
        return `<div style="display:flex;justify-content:space-between;align-items:center;"><strong style="font-size:11px;color:#fbbf24;">📅 Jadwal Tetap (jam & hari)</strong></div>
        <p style="font-size:10px;color:#94a3b8;margin:3px 0 5px;">Bus berangkat di jam yang kamu tentukan, bukan tiap sekian menit. Jumlah armada dihitung otomatis dari jam berangkat dan lama tempuh.</p>
        <label style="margin-top:2px;">Hari operasi</label>
        <div id="fx-days-${p}" style="display:flex;gap:3px;flex-wrap:wrap;"></div>
        <div style="display:flex;gap:3px;flex-wrap:wrap;margin-top:4px;">
          <button type="button" class="secondary" style="padding:3px 6px;font-size:9.5px;" onclick="FX.preset('${p}','all')">Harian</button>
          <button type="button" class="secondary" style="padding:3px 6px;font-size:9.5px;" onclick="FX.preset('${p}','wk')">Sen–Jum</button>
          <button type="button" class="secondary" style="padding:3px 6px;font-size:9.5px;" onclick="FX.preset('${p}','jmn')">Jum–Min</button>
          <button type="button" class="secondary" style="padding:3px 6px;font-size:9.5px;" onclick="FX.preset('${p}','we')">Sab–Min</button>
        </div>
        <label style="margin-top:6px;">Jam berangkat dari <b>ujung awal</b></label>
        <div style="display:flex;gap:4px;"><input type="time" id="fx-in-${p}-A" style="flex:1;"><button type="button" class="secondary" style="padding:4px 9px;" onclick="FX.add('${p}','A')">+ Tambah</button></div>
        <div style="display:flex;gap:3px;flex-wrap:wrap;margin-top:3px;"><button type="button" class="secondary" style="padding:3px 6px;font-size:9.5px;" onclick="FX.fill('${p}','2h')">Tiap 2 jam</button><button type="button" class="secondary" style="padding:3px 6px;font-size:9.5px;" onclick="FX.fill('${p}','3x')">3× sehari</button><button type="button" class="secondary" style="padding:3px 6px;font-size:9.5px;" onclick="FX.fill('${p}','night')">Bus malam</button><button type="button" class="secondary" style="padding:3px 6px;font-size:9.5px;" onclick="FX.fill('${p}','clear')">Kosongkan</button></div>
        <div id="fx-chips-${p}-A" style="display:flex;gap:4px;flex-wrap:wrap;margin-top:4px;"></div>
        <label style="margin-top:6px;display:flex;gap:6px;align-items:center;font-weight:500;"><input type="checkbox" id="fx-cb-${p}" style="width:auto;margin:0;" onchange="FX.toggleB('${p}')"> Atur jam berangkat balik sendiri (dari ujung seberang)</label>
        <div id="fx-b-${p}" style="display:none;margin-top:3px;"><div style="display:flex;gap:4px;"><input type="time" id="fx-in-${p}-B" style="flex:1;"><button type="button" class="secondary" style="padding:4px 9px;" onclick="FX.add('${p}','B')">+ Tambah</button></div><div id="fx-chips-${p}-B" style="display:flex;gap:4px;flex-wrap:wrap;margin-top:4px;"></div></div>
        <p id="fx-info-${p}" style="font-size:10px;color:#cbd5e1;margin:6px 0 0;"></p>`;
    }
    function ensureBox(p) {
        let b = document.getElementById(boxId(p));
        const sel = document.getElementById(selId(p));
        if (!sel) return null;
        if (!b) {
            b = document.createElement('div'); b.id = boxId(p); b.className = 'card';
            b.style.cssText = 'display:none;margin-top:6px;background:#131b2e;border-color:#f59e0b;padding:8px;';
            b.innerHTML = boxHtml(p);
            const row = sel.closest('.form-row-2') || sel.parentNode;
            row.parentNode.insertBefore(b, row.nextSibling);
        }
        return b;
    }
    function render(p) {
        const b = ensureBox(p); if (!b) return;
        const d = DR[p];
        const dv = document.getElementById('fx-days-' + p);
        dv.innerHTML = DAYS.map((n, i) => `<button type="button" class="secondary" onclick="FX.day('${p}',${i})" style="padding:4px 7px;font-size:10px;${d.days[i] ? 'background:#f59e0b;color:#0f172a;font-weight:800;' : ''}">${n}</button>`).join('');
        ['A', 'B'].forEach(k => {
            const arr = k === 'A' ? d.times : d.timesB, el = document.getElementById(`fx-chips-${p}-${k}`);
            el.innerHTML = arr.length ? arr.map((t, i) => `<span style="background:#1e293b;border:1px solid #475569;border-radius:12px;padding:2px 4px 2px 8px;font-size:11px;">${esc(t)} <a href="javascript:void(0)" onclick="FX.del('${p}','${k}',${i})" style="color:#f87171;text-decoration:none;padding:0 3px;">✕</a></span>`).join('') : `<span style="font-size:10px;color:#64748b;">Belum ada jam.</span>`;
        });
        document.getElementById('fx-cb-' + p).checked = !!d.customB;
        document.getElementById('fx-b-' + p).style.display = d.customB ? 'block' : 'none';
        const info = document.getElementById('fx-info-' + p), n = d.times.length;
        info.innerHTML = n ? `✅ <b>${n}</b> keberangkatan/hari${d.customB ? ' (dua arah sesuai jam masing-masing)' : ' • jam balik otomatis (jam awal + lama tempuh + istirahat)'} • Hari: ${d.days.every(Boolean) ? 'setiap hari' : d.days.map((x, i) => x ? DAYS[i] : null).filter(Boolean).join(', ') || '<b style="color:#f87171">tidak ada</b>'}` : '⚠️ Tambahkan minimal satu jam berangkat.';
    }
    const sort = (a) => { const o = {}; a.forEach(t => { if (tm(t) !== null) o[hh(tm(t))] = 1; }); return Object.keys(o).sort(); };
    const api = {
        DAYS, tm, hh, listA, listB, slots, need, cycle, oneWay, minGap, active, bandSetting, applyToRoute, derive, invalidate, summary, boardRows, dayOn, wdOf, ELIGIBLE,
        isTrain,
        isFixed: (r) => !!r && r.dispatchMode === 'FIXED',
        eligible: (type) => !!ELIGIBLE[type],
        readDraft: (p) => DR[p],
        draftOk: (p) => DR[p].times.length > 0 && DR[p].days.some(Boolean),
        add(p, k) {
            const inp = document.getElementById(`fx-in-${p}-${k}`); if (!inp || !inp.value) return;
            const d = DR[p]; (k === 'A' ? d.times : d.timesB).push(inp.value);
            if (k === 'A') d.times = sort(d.times); else d.timesB = sort(d.timesB);
            inp.value = ''; render(p); refreshEst(p);
        },
        del(p, k, i) { const d = DR[p]; (k === 'A' ? d.times : d.timesB).splice(i, 1); render(p); refreshEst(p); },
        day(p, i) { DR[p].days[i] = DR[p].days[i] ? 0 : 1; render(p); },
        preset(p, k) { DR[p].days = PRESET[k].slice(); render(p); },
        toggleB(p) { const d = DR[p]; d.customB = !!document.getElementById('fx-cb-' + p).checked; if (d.customB && !d.timesB.length) d.timesB = d.times.slice(); render(p); },
        fill(p, k) {
            const d = DR[p];
            if (k === 'clear') d.times = [];
            else if (k === '2h') { d.times = []; for (let h = 5; h <= 21; h += 2) d.times.push(hh(h * 60)); }
            else if (k === '3x') d.times = ['06:00', '12:00', '18:00'];
            else if (k === 'night') d.times = ['19:00', '20:30', '22:00'];
            render(p); refreshEst(p);
        },
        loadDraft(p, r) {
            DR[p] = r && r.fixedTimes ? { times: sort(r.fixedTimes), timesB: sort(r.fixedTimesB || []), customB: !!(r.fixedTimesB && r.fixedTimesB.length), days: (Array.isArray(r.fixedDays) && r.fixedDays.length === 7 ? r.fixedDays : [1, 1, 1, 1, 1, 1, 1]).map(x => x ? 1 : 0) } : blank();
            render(p);
        },
        syncBox(p) {
            const b = ensureBox(p); if (!b) return;
            const sel = document.getElementById(selId(p)); if (!sel) return;
            const on = sel.value === 'FIXED';
            if (p === 'tx') { const c = document.getElementById('tx-bandmode'); const card = c && c.closest('.card'); if (card) card.style.display = on ? 'none' : ''; const hw = document.getElementById('tx-hw'); if (hw && hw.parentNode) hw.parentNode.style.display = on ? 'none' : ''; }
            b.style.display = on ? 'block' : 'none';
            if (on) render(p);
            if (p === 'edit') { const c = document.getElementById('edit-route-band-mode'); const card = c && c.closest('.card'); if (card) card.style.display = on ? 'none' : ''; }
            if (p === 'edit') { ['edit-route-start', 'edit-route-end'].forEach(id => { const e = document.getElementById(id); const w = e && e.parentNode; if (w) w.style.opacity = on ? '0.5' : ''; if (e) e.disabled = on; }); }
            if (p === 'new') { ['route-start-time', 'route-end-time'].forEach(id => { const e = document.getElementById(id); if (e) e.disabled = on; }); }
        },
        syncType(p, type) {
            const sel = document.getElementById(p === 'new' ? 'route-dispatch-mode' : 'edit-route-dispatch-mode'); if (!sel) return;
            const opt = Array.from(sel.options).find(o => o.value === 'FIXED'); if (!opt) return;
            const ok = !!ELIGIBLE[type];
            opt.hidden = !ok; opt.disabled = !ok;
            if (!ok && sel.value === 'FIXED') { sel.value = 'HEADWAY'; try { (p === 'new' ? onChangeNewRouteDispatchMode : onChangeEditRouteDispatchMode)(); } catch (e) { } }
            api.syncBox(p);
        },
        onOpenEdit(route) { api.syncType('edit', route.type); api.loadDraft('edit', route); api.syncBox('edit'); },
        mountTx() { ensureBox('tx'); render('tx'); api.syncBox('tx'); },
        eligibleTrain: (svc) => !!ELIG_TRAIN[svc],
        resetNew() { DR.new = blank(); render('new'); }
    };
    function refreshEst(p) { try { if (p === 'new') updateNewRouteFleetEstimate(); else if (p === 'tx') txOnInput(); else updateEditRouteFleetCalc(); } catch (e) { } }
    window.FX = api;

    // ---- kait ke form ----
    function wire() {
        ['new', 'edit'].forEach(p => { ensureBox(p); render(p); });
        const t = document.getElementById('route-type'); if (t) api.syncType('new', t.value);
        if (typeof onChangeNewRouteDispatchMode === 'function' && !window._fxW1) {
            window._fxW1 = 1;
            const o1 = onChangeNewRouteDispatchMode; onChangeNewRouteDispatchMode = function () { const r = o1.apply(this, arguments); try { api.syncBox('new'); } catch (e) { } return r; };
            const o2 = onChangeEditRouteDispatchMode; onChangeEditRouteDispatchMode = function () { const r = o2.apply(this, arguments); try { api.syncBox('edit'); } catch (e) { } return r; };
            const o3 = updateDefaultFare; updateDefaultFare = function () { const r = o3.apply(this, arguments); try { api.syncType('new', document.getElementById('route-type').value); } catch (e) { } return r; };
        }
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
})();
