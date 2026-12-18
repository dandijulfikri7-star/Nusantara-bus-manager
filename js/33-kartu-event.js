/* ===== Fase 2aa: Kartu Langganan + Tarif per jarak (bus) + Event kota =====
   Kartu langganan: pelanggan bayar flat/bulan (dibagi per hari) dan dapat potongan per naik di bus kota & komuter.
   Jumlah pelanggan mengikuti penumpang komuter, daya tarik harga/potongan, dan ketepatan jadwal.
   Tarif per jarak: tiap trayek bus bisa memakai tarif dasar + per km (dibulatkan Rp 500).
   Event kota: konser / pertandingan / pasar malam / banjir menggeser permintaan di sekitar lokasi. */
(function () {
    'use strict';
    const rp = (n) => 'Rp ' + Math.round(n).toLocaleString('id-ID');
    const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const nowAbs = () => gameState.day * 1440 + gameState.gameMinutes;
    const hhmm = (abs) => { const m = Math.round(((abs % 1440) + 1440) % 1440); return String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };

    // ---------------- tarif per jarak ----------------
    window.busFareFor = function (route, fromId, toId) {
        const k = route.fareKm; if (!k || !k.on) return route.fare;
        try {
            const path = route.pathCoords || [], sig = path.length + '|' + k.base + '|' + k.perKm;
            if (!route._fkm || route._fkm.sig !== sig) route._fkm = { sig, m: new Map(), cum: getPathSegKm(path).cum };
            const key = fromId + '>' + toId; let v = route._fkm.m.get(key);
            if (v === undefined) {
                const list = getRouteStopPathIdx(route), f = list.findIndex(x => x.stopId === fromId);
                let t = -1; if (f >= 0) for (let i = f + 1; i < list.length; i++) if (list[i].stopId === toId) { t = i; break; }
                if (f < 0 || t < 0) v = route.fare;
                else { const km = Math.max(0, route._fkm.cum[list[t].idx] - route._fkm.cum[list[f].idx]); v = Math.max(k.base, Math.round((k.base + k.perKm * km) / 500) * 500); }
                route._fkm.m.set(key, v);
            }
            return v;
        } catch (e) { return route.fare; }
    };
    function fareCard(route) {
        const k = route.fareKm || { on: false, base: Math.max(2000, Math.round(route.fare * 0.6 / 500) * 500), perKm: 300 };
        const ex = (km) => Math.max(k.base, Math.round((k.base + k.perKm * km) / 500) * 500);
        return `<div style="display:flex;align-items:center;justify-content:space-between;"><strong style="font-size:11.5px;color:#34d399;">💵 Tarif per jarak</strong>
            <button onclick="fareKmSet('${route.id}','on')" style="padding:2px 10px;border-radius:12px;border:1px solid #334155;background:${k.on ? '#059669' : 'transparent'};color:#e2e8f0;font-size:10px;cursor:pointer;">${k.on ? 'Aktif' : 'Mati'}</button></div>
            ${k.on ? `<div style="display:flex;gap:6px;margin-top:6px;font-size:10px;color:#94a3b8;">
              <label style="flex:1;">Dasar (Rp)<input type="number" min="0" step="500" value="${k.base}" onchange="fareKmSet('${route.id}','base',this.value)" style="width:100%;"></label>
              <label style="flex:1;">Per km (Rp)<input type="number" min="0" step="50" value="${k.perKm}" onchange="fareKmSet('${route.id}','perKm',this.value)" style="width:100%;"></label></div>
              <div style="font-size:10px;color:#64748b;margin-top:4px;">Contoh: 3 km ${rp(ex(3))} • 8 km ${rp(ex(8))} • 15 km ${rp(ex(15))} (tarif flat ${rp(route.fare)} tak dipakai)</div>`
            : `<div style="font-size:10px;color:#64748b;margin-top:4px;">Mati: semua penumpang bayar tarif flat ${rp(route.fare)}.</div>`}`;
    }
    window.fareKmSet = function (id, f, v) {
        const r = gameState.routes.find(x => x.id === id); if (!r) return;
        r.fareKm = r.fareKm || { on: false, base: Math.max(2000, Math.round(r.fare * 0.6 / 500) * 500), perKm: 300 };
        if (f === 'on') r.fareKm.on = !r.fareKm.on; else r.fareKm[f] = Math.max(0, parseFloat(v) || 0);
        r._fkm = null; const b = document.getElementById('farekm-box'); if (b) b.innerHTML = fareCard(r);
        try { saveGameToLocalStorage(false); } catch (e) { }
    };
    const _oe = openRouteEditor;
    openRouteEditor = function (id) {
        const res = _oe.apply(this, arguments);
        try {
            const r = gameState.routes.find(x => x.id === id), a = document.getElementById('sched-box') || document.getElementById('pp-turn-box'); if (!r || !a) return res;
            const old = document.getElementById('farekm-box'); if (old) old.remove();
            const b = document.createElement('div'); b.id = 'farekm-box'; b.className = 'card';
            b.style.cssText = 'background:#0f172a;border:1px solid #334155;border-left:3px solid #10b981;border-radius:10px;margin:8px 0;padding:9px 10px;';
            b.innerHTML = fareCard(r); a.parentNode.insertBefore(b, a.nextSibling);
        } catch (e) { console.warn('kartu tarif jarak', e); }
        return res;
    };

    // ---------------- kartu langganan ----------------
    const DEF = { on: false, price: 150000, disc: 25, subs: 0, lastIncome: 0, lastRebate: 0, lastNet: 0, totalNet: 0, days: 0 };
    const K = () => { if (!gameState.kartu) gameState.kartu = Object.assign({}, DEF); else for (const k in DEF) if (gameState.kartu[k] === undefined) gameState.kartu[k] = DEF[k]; return gameState.kartu; };
    const comRoutes = () => gameState.routes.filter(r => window.integRouteCls && integRouteCls(r) === 'COM');
    const comLines = () => (gameState.trainLines || []).filter(l => window.integLineCls && integLineCls(l) === 'COM');
    let snap = null, lastDay = null;
    function takeSnap() {
        let pax = 0, rev = 0, ok = 0, tot = 0;
        comRoutes().forEach(r => { pax += r.paxToday || 0; rev += r.revToday || 0; });
        comLines().forEach(l => { pax += l.paxToday || 0; rev += l.revToday || 0; });
        [...comRoutes(), ...comLines()].forEach(e => { const y = e.schedToday; if (y) { ok += y.ok || 0; tot += (y.ok || 0) + (y.late || 0) + (y.empty || 0); } });
        snap = { pax, rev, q: tot > 20 ? ok / tot : 0.9 };
    }
    function settleKartu() {
        const c = K(); if (!snap) return;
        const avgFare = snap.pax > 50 ? snap.rev / snap.pax : 4000, ridesPer = 1.8;
        const pool = snap.pax / ridesPer * 0.5;                       // setengah pengguna rutin adalah komuter
        const spend = ridesPer * 30 * avgFare;                         // pengeluaran tiket per bulan tanpa kartu
        const saving = spend * c.disc / 100 - c.price;                 // hemat bila pakai kartu
        const appeal = Math.max(0, Math.min(1, 0.5 + (saving / Math.max(1, spend)) * 1.5)) * Math.max(0.3, Math.min(1, snap.q + 0.1));
        const target = c.on ? pool * appeal : 0;
        c.subs = Math.max(0, c.subs + (target - c.subs) * (c.on ? 0.15 : 0.5));
        if (c.subs < 1) c.subs = 0;
        c.days++;
        if (!c.on || c.subs <= 0) { c.lastIncome = c.lastRebate = c.lastNet = 0; return; }
        const income = c.subs * c.price / 30, rebate = c.subs * ridesPer * avgFare * c.disc / 100;
        c.lastIncome = income; c.lastRebate = rebate; c.lastNet = income - rebate; c.totalNet += c.lastNet;
        gameState.money += c.lastNet;
        try { gameState.financeToday.ticketRev += 0; } catch (e) { }
        try { inboxPost('KEU', `🎫 Kartu langganan: ${Math.round(c.subs).toLocaleString('id-ID')} pelanggan • pemasukan ${rp(income)} − potongan naik ${rp(rebate)} = ${c.lastNet >= 0 ? '+' : ''}${rp(c.lastNet)}/hari`); } catch (e) { }
    }

    // ---------------- event kota ----------------
    const EV = [
        { t: 'KONSER', ic: '🎵', n: 'Konser', m: 2.6, rad: 1.3, h: [17, 20], dur: [3, 4], w: 3 },
        { t: 'BOLA', ic: '⚽', n: 'Pertandingan', m: 2.2, rad: 1.5, h: [15, 19], dur: [2, 3], w: 3 },
        { t: 'PASAR', ic: '🛍️', n: 'Pasar malam', m: 1.7, rad: 1.0, h: [16, 18], dur: [4, 6], w: 3 },
        { t: 'CFD', ic: '🚴', n: 'Car free day', m: 1.8, rad: 1.8, h: [6, 7], dur: [4, 5], w: 1 },
        { t: 'BANJIR', ic: '🌊', n: 'Banjir', m: 0.45, rad: 1.6, h: [5, 15], dur: [5, 9], w: 2 }
    ];
    const E = () => { if (!gameState.events || !Array.isArray(gameState.events.list)) gameState.events = { list: [], lastGen: -1, done: 0 }; return gameState.events; };
    const inArea = (ev, c) => { if (!c) return false; const dLat = (c[0] - ev.lat) * 111.2, dLng = (c[1] - ev.lng) * 111.2 * Math.cos(ev.lat * Math.PI / 180); return dLat * dLat + dLng * dLng <= ev.rad * ev.rad; };
    function evMult(ev, abs) {
        if (ev.t === 'BANJIR') return (abs >= ev.s && abs <= ev.e) ? ev.m : 1;
        if (abs >= ev.s - 60 && abs < ev.s) return 1 + (ev.m - 1) * 0.8;     // datang
        if (abs >= ev.s && abs <= ev.e) return 1 + (ev.m - 1) * 0.5;         // berlangsung
        if (abs > ev.e && abs <= ev.e + 90) return ev.m * 1.3;               // bubar
        return 1;
    }
    function genEvent() {
        const e = E(), pts = [];
        (gameState.trainStations || []).forEach(s => pts.push({ c: s.coords, n: s.name })); gameState.stops.forEach(s => pts.push({ c: s.coords, n: s.name }));
        if (pts.length < 4) return;
        const tot = EV.reduce((a, x) => a + x.w, 0); let r = Math.random() * tot, d = EV[0]; for (const x of EV) { r -= x.w; if (r <= 0) { d = x; break; } }
        const p = pts[Math.floor(Math.random() * pts.length)], hour = d.h[0] + Math.random() * (d.h[1] - d.h[0]), dur = d.dur[0] + Math.random() * (d.dur[1] - d.dur[0]);
        const s = gameState.day * 1440 + Math.round(hour * 60 / 5) * 5, id = 'ev_' + gameState.day + '_' + Math.floor(Math.random() * 999);
        e.list.push({ id, t: d.t, ic: d.ic, n: d.n, place: p.n, lat: p.c[0], lng: p.c[1], rad: d.rad, m: d.m, s, e: s + Math.round(dur * 60) });
        try { inboxPost('INFO', d.t === 'BANJIR' ? `🌊 Banjir di sekitar ${p.n} (${hhmm(s)}–${hhmm(s + dur * 60)}). Penumpang di area itu berkurang, jalan bisa lengang.` : `${d.ic} ${d.n} di sekitar ${p.n}, ${hhmm(s)}–${hhmm(s + dur * 60)}. Siapkan armada tambahan: penumpang ramai sejam sebelum dan sesudahnya.`); } catch (x) { }
    }
    const MK = new Map();
    function syncMarkers() {
        const e = E(), now = nowAbs(), live = new Set();
        e.list.forEach(ev => {
            if (now > ev.e + 120 || now < ev.s - 180) return; live.add(ev.id);
            if (!MK.has(ev.id)) {
                const mk = L.marker([ev.lat, ev.lng], { icon: L.divIcon({ html: `<div style="font-size:22px;filter:drop-shadow(0 1px 2px #000);">${ev.ic}</div>`, className: '', iconSize: [28, 28], iconAnchor: [14, 14] }), zIndexOffset: 500 });
                mk.addTo(map); try { mk.bindTooltip(`<b>${ev.ic} ${ev.n}</b> • ${esc(ev.place)}<br>${hhmm(ev.s)}–${hhmm(ev.e)}`); } catch (x) { }
                MK.set(ev.id, mk);
            }
        });
        MK.forEach((mk, id) => { if (!live.has(id)) { try { map.removeLayer(mk); } catch (x) { } MK.delete(id); } });
    }
    function activeMult(c, abs) { let m = 1; E().list.forEach(ev => { if (abs > ev.e + 100 || abs < ev.s - 70) return; if (inArea(ev, c)) m *= evMult(ev, abs); }); return Math.max(0.2, Math.min(4, m)); }
    const _sp = spawnWaitingPassengersAtStops;
    spawnWaitingPassengersAtStops = function () {
        const e = E(), abs = nowAbs();
        if (!e.list.some(ev => abs <= ev.e + 100 && abs >= ev.s - 70)) return _sp.apply(this, arguments);
        const bak = [];
        gameState.stops.forEach(s => { const m = activeMult(s.coords, abs); if (m !== 1) { bak.push([s, s.demand]); s.demand = s.demand * m; } });
        try { return _sp.apply(this, arguments); } finally { bak.forEach(([s, d]) => s.demand = d); }
    };
    const _st = spawnTrainStationPassengers;
    spawnTrainStationPassengers = function () {
        const e = E(), abs = nowAbs();
        if (!e.list.some(ev => abs <= ev.e + 100 && abs >= ev.s - 70)) return _st.apply(this, arguments);
        const bak = [];
        (gameState.trainStations || []).forEach(s => { const m = activeMult(s.coords, abs); if (m !== 1) { bak.push([s, s._baseDemand, s._feeder, s._demandAt]); s._baseDemand = (s._baseDemand || 0) * m; s._feeder = (s._feeder || 0) * m; } });
        try { return _st.apply(this, arguments); } finally { bak.forEach(([s, b, f, at]) => { if (s._demandAt === at) { s._baseDemand = b; s._feeder = f; } }); }
    };

    // ---------------- tick ----------------
    let _k = -1;
    const _sim = simulateTick;
    simulateTick = function () {
        if (gameState.gameMinutes > 1380) { const k = Math.floor(gameState.gameMinutes * 2); if (k !== _k) { _k = k; try { takeSnap(); } catch (e) { } } }
        const r = _sim.apply(this, arguments);
        try {
            if (lastDay === null) lastDay = gameState.day;
            if (gameState.day !== lastDay) {
                lastDay = gameState.day; settleKartu();
                const e = E(); e.list = e.list.filter(ev => gameState.day * 1440 - ev.e < 2880);
            }
            const e = E();
            if (e.lastGen !== gameState.day && gameState.gameMinutes >= 330) {
                e.lastGen = gameState.day;
                if (Math.random() < 0.45) genEvent();
            }
            const k2 = Math.floor(gameState.gameMinutes / 5); if (k2 !== window._evK) { window._evK = k2; syncMarkers(); }
        } catch (x) { console.warn('kartu/event', x); }
        return r;
    };

    // ---------------- panel ----------------
    function ensure() {
        if (document.getElementById('kartu-modal')) return;
        const d = document.createElement('div'); d.id = 'kartu-modal'; d.className = 'modal-overlay'; d.style.display = 'none';
        d.innerHTML = `<div class="modal-box"><div class="modal-header"><strong style="font-size:13.5px;color:#34d399;">🎫 Kartu & Event Kota</strong><button class="secondary" style="padding:2px 9px;" onclick="document.getElementById('kartu-modal').style.display='none'">✕</button></div><div id="kartu-body" style="font-size:11px;color:#cbd5e1;"></div></div>`;
        document.body.appendChild(d);
        d.addEventListener('click', ev => { const b = ev.target.closest('button[data-k]'); if (!b) return; kartuAct(b.dataset.k, b.dataset.v); });
        d.addEventListener('change', ev => { const i = ev.target; if (i.dataset && i.dataset.f) { const c = K(); c[i.dataset.f] = Math.max(0, Math.min(i.dataset.f === 'disc' ? 90 : 1e7, parseFloat(i.value) || 0)); render(); try { saveGameToLocalStorage(false); } catch (e) { } } });
    }
    function kartuAct(a, v) {
        const c = K();
        if (a === 'on') c.on = !c.on;
        else if (a === 'loc') { const ev = E().list.find(x => x.id === v); if (ev) { document.getElementById('kartu-modal').style.display = 'none'; try { map.setView([ev.lat, ev.lng], Math.max(map.getZoom(), 14)); } catch (x) { } } return; }
        render(); try { saveGameToLocalStorage(false); } catch (e) { }
    }
    function render() {
        const c = K(), abs = nowAbs(), box = document.getElementById('kartu-body'); if (!box) return;
        const evs = E().list.filter(ev => ev.e + 30 >= abs).sort((a, b) => a.s - b.s);
        const inp = (f, lbl, step) => `<label style="flex:1;font-size:10px;color:#94a3b8;">${lbl}<input type="number" data-f="${f}" value="${c[f]}" step="${step}" min="0" style="width:100%;"></label>`;
        box.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;"><b style="color:#fbbf24;">Kartu langganan</b><button data-k="on" style="padding:2px 12px;border-radius:12px;border:1px solid #334155;background:${c.on ? '#059669' : 'transparent'};color:#e2e8f0;cursor:pointer;">${c.on ? 'Aktif' : 'Mati'}</button></div>
        <div style="font-size:10px;color:#94a3b8;margin:4px 0 6px;line-height:1.45;">Berlaku di bus kota & komuter (Transum, Mikrotrans, KRL, MRT/LRT, Trem, KA Lokal). Pelanggan bayar flat sebulan dan dapat potongan tiap naik. Makin tepat jadwalmu dan makin menarik harganya, makin banyak pelanggan.</div>
        <div style="display:flex;gap:8px;">${inp('price', 'Harga / bulan (Rp)', 10000)}${inp('disc', 'Potongan per naik (%)', 5)}</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:8px;">
          <div style="background:#131b2e;border-radius:8px;padding:6px 8px;">Pelanggan<b style="display:block;font-size:15px;color:#38bdf8;">${Math.round(c.subs).toLocaleString('id-ID')}</b></div>
          <div style="background:#131b2e;border-radius:8px;padding:6px 8px;">Bersih / hari<b style="display:block;font-size:15px;color:${c.lastNet >= 0 ? '#4ade80' : '#f87171'};">${c.lastNet >= 0 ? '+' : ''}${rp(c.lastNet)}</b></div></div>
        <div style="font-size:10px;color:#64748b;margin-top:4px;">Pemasukan ${rp(c.lastIncome)} − potongan naik ${rp(c.lastRebate)} • total sejak aktif ${rp(c.totalNet)}${c.on && !c.days ? ' • dihitung tiap pergantian hari' : ''}</div>
        <b style="display:block;margin-top:12px;color:#fbbf24;">📅 Event kota</b>
        <div style="font-size:10px;color:#94a3b8;margin:3px 0 6px;">Muncul acak. Konser/pertandingan/pasar malam menaikkan penumpang di sekitarnya (ramai sejam sebelum dan sesudah acara), banjir menguranginya.</div>
        ${evs.length ? evs.map(ev => { const st = abs < ev.s ? (abs >= ev.s - 60 ? 'segera' : 'hari ini') : (abs <= ev.e ? 'berlangsung' : 'bubar'); return `<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;padding:5px 0;border-top:1px solid #1e293b;"><span>${ev.ic} <b>${ev.n}</b> • ${esc(ev.place)}<br><span style="color:#64748b;">${hhmm(ev.s)}–${hhmm(ev.e)} • ${st} • ×${ev.m.toFixed(1)} dalam ${ev.rad} km</span></span><button data-k="loc" data-v="${ev.id}" style="padding:3px 8px;border-radius:8px;border:1px solid #334155;background:#131b2e;color:#e2e8f0;cursor:pointer;">📍</button></div>`; }).join('') : '<div style="color:#64748b;">Belum ada event hari ini.</div>'}
        <div style="font-size:10px;color:#64748b;margin-top:10px;">💵 Tarif per jarak diatur di editor tiap trayek bus.</div>`;
    }
    window.openKartuEventModal = function () { ensure(); render(); document.getElementById('kartu-modal').style.display = 'flex'; };
    window.kartuEventDebug = { genEvent, settleKartu, takeSnap, K, E, activeMult };
})();
