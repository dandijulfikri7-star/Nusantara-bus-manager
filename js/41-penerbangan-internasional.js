/* ===== Fase 2al: Bandara Internasional + slot maskapai asing =====
   - Bandara buatan pemain (punya terminal + taxiway) bisa di-upgrade ke Internasional.
   - Pemain memilih maskapai asing yang boleh memakai slot. Maskapai membayar biaya slot tiap mendarat,
     membuat jadwal sendiri (menyesuaikan kepadatan gate), dan membawa penumpang transit.
   - Pesawatnya tampak betulan: terbang masuk dari ujung peta, mendarat, taxi ke gate, parkir,
     taxi, lepas landas, lalu hilang ke arah kota tujuan. Memakai mesin lintasan/landasan/gate yang sama dengan armada pemain,
     tapi tidak mengambil BBM/perawatan dari kas pemain. */
(function () {
    'use strict';
    const LEAD_MIN = 9;          // menit game: spawn sebelum jam mendarat
    const FAR_KM = 85;           // jarak titik muncul/hilang dari bandara
    const MAX_FLIGHTS = 16;       // batas pesawat asing bersamaan (performa)
    const MIN_SEP = 25;          // jarak minimal antar kedatangan (menit)
    const AIRLINES = [
        { id: 'sq', code: 'SQ', op: 'Singapore Airlines', city: 'Singapura', to: [1.36, 103.99], name: 'Airbus A350-900', cap: 300, speed: 880, color: '#1e3a8a', rwy: 2.4, fee: 60e6 },
        { id: 'mh', code: 'MH', op: 'Malaysia Airlines', city: 'Kuala Lumpur', to: [2.74, 101.70], name: 'Boeing 737-800', cap: 160, speed: 830, color: '#dc2626', rwy: 1.8, fee: 32e6 },
        { id: 'tg', code: 'TG', op: 'Thai Airways', city: 'Bangkok', to: [13.69, 100.75], name: 'Airbus A330-300', cap: 270, speed: 860, color: '#7c3aed', rwy: 2.2, fee: 48e6 },
        { id: 'hk', code: 'CX', op: 'Cathay Pacific', city: 'Hong Kong', to: [22.31, 113.91], name: 'Airbus A350-900', cap: 280, speed: 880, color: '#0f766e', rwy: 2.4, fee: 58e6 },
        { id: 'ke', code: 'KE', op: 'Korean Air', city: 'Seoul', to: [37.46, 126.44], name: 'Airbus A330-300', cap: 277, speed: 860, color: '#38bdf8', rwy: 2.4, fee: 56e6 },
        { id: 'ca', code: 'CA', op: 'Air China', city: 'Beijing', to: [40.08, 116.58], name: 'Airbus A330-300', cap: 280, speed: 860, color: '#b91c1c', rwy: 2.4, fee: 56e6 },
        { id: 'jl', code: 'JL', op: 'Japan Airlines', city: 'Tokyo', to: [35.55, 139.78], name: 'Boeing 787-8', cap: 240, speed: 880, color: '#f1f5f9', rwy: 2.6, fee: 68e6 },
        { id: 'qf', code: 'QF', op: 'Qantas', city: 'Sydney', to: [-33.94, 151.18], name: 'Boeing 787-9', cap: 236, speed: 880, color: '#e11d48', rwy: 2.6, fee: 70e6 },
        { id: 'sv', code: 'SV', op: 'Saudia', city: 'Jeddah', to: [21.68, 39.16], name: 'Boeing 777-300ER', cap: 380, speed: 890, color: '#15803d', rwy: 2.8, fee: 82e6 },
        { id: 'ek', code: 'EK', op: 'Emirates', city: 'Dubai', to: [25.25, 55.36], name: 'Boeing 777-300ER', cap: 354, speed: 890, color: '#ef4444', rwy: 2.8, fee: 86e6 },
        { id: 'tk', code: 'TK', op: 'Turkish Airlines', city: 'Istanbul', to: [41.26, 28.74], name: 'Airbus A330-300', cap: 289, speed: 870, color: '#dc2626', rwy: 2.6, fee: 66e6 }
    ];
    "Bandar Seri Begawan,4.94,114.93,0;Manila,14.51,121.02,0;Ho Chi Minh,10.82,106.65,0;Hanoi,21.22,105.81,0;Phnom Penh,11.55,104.84,0;Vientiane,17.99,102.56,0;Yangon,16.91,96.13,0;Dili,-8.55,125.52,0;Hong Kong,22.31,113.91,1;Beijing,40.08,116.58,1;Shanghai,31.14,121.81,1;Guangzhou,23.39,113.30,1;Taipei,25.08,121.23,1;Seoul,37.46,126.44,1;Osaka,34.43,135.23,1;New Delhi,28.56,77.10,1;Mumbai,19.09,72.87,1;Kolombo,7.18,79.88,0;Dhaka,23.84,90.40,0;Kathmandu,27.70,85.36,0;Islamabad,33.55,72.83,1;Abu Dhabi,24.43,54.65,1;Riyadh,24.96,46.70,1;Jeddah,21.68,39.16,1;Muscat,23.59,58.28,1;Teheran,35.42,51.15,1;Kairo,30.12,31.41,1;Addis Ababa,8.98,38.80,1;Nairobi,-1.32,36.93,1;Johannesburg,-26.14,28.24,1;Casablanca,33.37,-7.59,1;Lagos,6.58,3.32,1;London,51.47,-0.45,1;Paris,49.01,2.55,1;Frankfurt,50.04,8.56,1;Berlin,52.36,13.50,1;Roma,41.80,12.25,1;Madrid,40.47,-3.56,1;Lisbon,38.77,-9.13,1;Zurich,47.46,8.55,1;Wina,48.11,16.57,1;Brussels,50.90,4.48,1;Stockholm,59.65,17.92,1;Moskow,55.97,37.41,1;Athena,37.94,23.94,1;Sydney,-33.95,151.18,1;Melbourne,-37.67,144.84,1;Perth,-31.94,115.97,0;Canberra,-35.31,149.19,0;Auckland,-37.01,174.79,1;Port Moresby,-9.44,147.22,0;New York,40.64,-73.78,1;Washington,38.95,-77.46,1;Los Angeles,33.94,-118.41,1;Toronto,43.68,-79.63,1;Mexico City,19.44,-99.07,1;Havana,22.99,-82.41,1;Bogota,4.70,-74.15,1;Lima,-12.02,-77.11,1;Sao Paulo,-23.44,-46.47,1;Buenos Aires,-34.82,-58.54,1;Santiago,-33.39,-70.79,1".split(';').forEach(x => { const [city, la, lo, w] = x.split(','), big = +w; AIRLINES.push({ id: 'c_' + city.toLowerCase().replace(/ /g, ''), code: city.slice(0, 2).toUpperCase(), op: 'Maskapai ' + city, city, to: [+la, +lo], name: big ? 'Boeing 787-9' : 'Airbus A320', cap: big ? 290 : 170, speed: big ? 900 : 830, color: big ? '#7c3aed' : '#0891b2', rwy: big ? 2.6 : 1.8, fee: big ? 70e6 : 30e6 }); });
    const byId = (id) => AIRLINES.find(a => a.id === id);
    const MODELS = {}; AIRLINES.forEach(a => { MODELS['fx_' + a.id] = { id: 'fx_' + a.id, kind: 'AIR', op: a.op, name: a.name, cap: a.cap, speed: a.speed, price: 0, fuelPerKm: 0, color: a.color, foreign: true, desc: 'Maskapai asing' }; });
    const rp = (n) => 'Rp ' + Math.round(n).toLocaleString('id-ID');
    const hash = (s) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; };
    const hhmm = (m) => { m = ((Math.round(m) % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
    const flights = [];
    let seq = 1;

    // ---------- ekonomi ----------
    function nearRealIntl(ap) {
        try {
            const c = hubCoords(ap); let best = null;
            (typeof REAL_POIS !== 'undefined' ? REAL_POIS : []).forEach(p => {
                if (p.cat !== 'AIRPORT' || !/Internasional/i.test(p.name)) return;
                const d = map.distance(c, p.coords); if (d <= 8000 && (!best || d < best.d)) best = { d, name: p.name };
            });
            return best;
        } catch (e) { return null; }
    }
    function upgradeCost(ap) {
        const g = (ap.terminal && ap.terminal.gates) || 2, base = 3.0e9 + 4.0e8 * g, near = nearRealIntl(ap);
        return { cost: Math.round(base * (near ? 0.6 : 1)), near, full: Math.round(base) };
    }
    const maxContracts = (ap) => Math.max(1, Math.floor(((ap.terminal && ap.terminal.gates) || 2) / 2));
    const basePerDay = (ap) => { const g = (ap.terminal && ap.terminal.gates) || 2; return g >= 8 ? 3 : g >= 4 ? 2 : 1; };

    // ---------- jadwal buatan maskapai ----------
    function genTimes(ap) {
        const cs = (ap.intl && ap.intl.contracts) || [], taken = [];
        cs.forEach(c => {
            const a = byId(c.aid); if (!a) return;
            if (c.times && c.times.length) { taken.push(...c.times); return; }
            const n = Math.max(1, c.perDay | 0), start = 6 * 60 + (hash(a.id) % 240), step = Math.floor((16 * 60) / n), ts = [];
            for (let k = 0; k < n; k++) {
                let t = start + k * step, guard = 0;
                while (taken.some(x => Math.abs(x - t) < MIN_SEP) && guard++ < 40) t += 10;
                t = Math.min(t, 23 * 60 + 30); taken.push(t); ts.push(t);
            }
            c.times = ts.sort((x, y) => x - y); c.done = c.done || {};
        });
    }
    // ---------- penerbangan ----------
    function legsIn(ap, a, ff) {
        const L = [], m = MODELS['fx_' + a.id];
        const push = (p, q, v0, v1, tag, extra) => { const len = airSeaKm(p, q); if (len > 0.0005) L.push(Object.assign({ a: p, b: q, v0, v1, tag, len, alt0: 0, alt1: 0 }, extra || {})); };
        const brgToCity = airSeaBearing(hubCoords(ap), a.to);
        const F = airSeaPoint(hubCoords(ap), brgToCity, FAR_KM);
        const B1 = ap.rwy.a, B2 = ap.rwy.b;
        const touch = airSeaKm(F, B1) <= airSeaKm(F, B2) ? B1 : B2, far = touch === B1 ? B2 : B1;
        const rwBrg = airSeaBearing(touch, far), app = airSeaPoint(touch, rwBrg + 180, 10);
        ff.F = F; ff.startPos = F;
        push(F, app, m.speed, m.speed, 'cruise', { alt0: 1, alt1: 1 });
        push(app, touch, m.speed * 0.45, 240, 'approach', { alt0: 1, alt1: 0, needRwy: ap.id });
        const rollEnd = airSeaLerp(touch, far, 0.75);
        push(touch, rollEnd, 230, 35, 'land');
        push(rollEnd, ap.rwy.a, 25, 25, 'backtrack', { releaseRwy: ap.id });
        const rt = ap.taxiway.slice().reverse();
        for (let i = 1; i < rt.length; i++) push(rt[i - 1], rt[i], 28, 28, 'taxi', i === 1 ? { needGate: ap.id } : {});
        return L;
    }
    function legsOut(ap, a, ff) {
        const L = [], m = MODELS['fx_' + a.id];
        const push = (p, q, v0, v1, tag, extra) => { const len = airSeaKm(p, q); if (len > 0.0005) L.push(Object.assign({ a: p, b: q, v0, v1, tag, len, alt0: 0, alt1: 0 }, extra || {})); };
        const tx = ap.taxiway, gate = gateCoordsFor(ap, ff);
        push(gate, tx[0], 10, 25, 'taxi');
        for (let i = 1; i < tx.length; i++) push(tx[i - 1], tx[i], 28, 28, 'taxi');
        const R1 = ap.rwy.a, R2 = ap.rwy.b, brgA = airSeaBearing(R1, R2), lift = airSeaLerp(R1, R2, 0.85);
        push(R1, lift, 20, 270, 'roll', { needRwy: ap.id });
        const climbEnd = airSeaPoint(R2, brgA, 9);
        push(lift, climbEnd, 270, m.speed * 0.65, 'climb', { alt0: 0, alt1: 1, releaseRwy: ap.id, relAtStart: true });
        const brgCity = airSeaBearing(hubCoords(ap), a.to);
        push(climbEnd, airSeaPoint(hubCoords(ap), brgCity, FAR_KM + 25), m.speed, m.speed, 'cruise', { alt0: 1, alt1: 1 });
        return L;
    }
    function spawn(ap, c, a, t) {
        if (flights.length >= MAX_FLIGHTS || !map) return false;
        const ff = { id: 'ff' + (seq++), modelId: 'fx_' + a.id, code: a.code + ' ' + (100 + (hash(ap.id + a.id + t) % 880)), aid: a.id, apId: ap.id, state: 'MOVING', phase: 'IN', gateIdx: null, alt: 1, heading: 0, onboard: 0, revToday: 0, holdTicks: 0 };
        ff.legs = legsIn(ap, a, ff);
        if (!ff.legs.length) return false;
        ff.legIdx = 0; ff.legKm = 0; ff.pos = ff.legs[0].a; ff.destHubId = ap.id; ff.curHubId = ap.id;
        ff.heading = airSeaBearing(ff.legs[0].a, ff.legs[0].b);
        const m = MODELS[ff.modelId];
        ff.marker = L.marker(ff.pos, { zIndexOffset: 790, dc: 'veh', icon: L.divIcon({ className: 'av-marker', html: vehIconHtml(ff, m, ff.heading, 1), iconSize: [1, 1], iconAnchor: [0, 0] }) }).addTo(map);
        ff.marker.bindTooltip(`<b>✈️ ${ff.code}</b><br>${a.op} • dari ${a.city}`);
        ff.marker.on('click', (e) => { try { L.DomEvent.stopPropagation(e); } catch (er) { } showToast(`✈️ ${ff.code} • ${a.op} ${a.name} • ${ff.phase === 'IN' ? 'datang dari ' : 'menuju '}${a.city}`); });
        flights.push(ff);
        try { showToast(`✈️ ${ff.code} (${a.op}) dari ${a.city} sedang menuju ${ap.name} • ketuk ikon bandara & zoom ke sana untuk melihatnya mendarat`); } catch (e) { }
        return true;
    }
    function arrived(ff, ap, a) {
        // sampai di gate: bayar slot + penumpang transit
        const fee = a.fee * (0.9 + (ap.terminal.gates >= 6 ? 0.2 : 0));
        gameState.money += fee;
        const ft = gameState.financeToday; ft.slotRev = (ft.slotRev || 0) + fee;
        const c = (ap.intl.contracts || []).find(x => x.aid === a.id);
        if (c) { c.today = (c.today || 0) + fee; c.total = (c.total || 0) + fee; c.flightsToday = (c.flightsToday || 0) + 1; }
        ap.intl.income = (ap.intl.income || 0) + fee; ap.intl.incomeToday = (ap.intl.incomeToday || 0) + fee;
        const pax = Math.round(a.cap * (0.62 + Math.random() * 0.3)); ff.onboard = pax;
        if (window.PI) window.PI.add(pax, 0, a.city);
        try { stopCnt(ap).aT += pax; } catch (e) { }
        const st = gameState.airSea, routes = st.routes.filter(r => r.fromId === ap.id || r.toId === ap.id);
        const dom = Math.round(pax * 0.35);
        if (routes.length) routes.forEach(r => { ap.waiting[r.id] = Math.min(900, (ap.waiting[r.id] || 0) + dom / routes.length); });
        const gnd = Math.round(pax * (routes.length ? 0.3 : 0.5));
        try { window._integSrc = { cls: 'OTH', h: 0 }; connTransferFrom('AIRPORT', ap.id, gnd); } catch (e) { }
        try { recordRegionPax(hubCoords(ap), 'air', pax); } catch (e) { }
        try { spawnPaxBubbles(ff.pos, 0, Math.min(pax, 30)); } catch (e) { }
        ff.state = 'DWELL'; ff.holdTicks = 150; ff.legs = null; ff.alt = 0;
        ff.pos = gateCoordsFor(ap, ff);
    }
    function depart(ff, ap, a) {
        ff.phase = 'OUT'; ff.destHubId = null;
        ff.legs = legsOut(ap, a, ff); ff.legIdx = 0; ff.legKm = 0; ff.state = 'MOVING';
        const owners = ap.gateOwners; if (owners && ff.gateIdx !== null && ff.gateIdx !== undefined) owners[ff.gateIdx] = null;
        ff.gateIdx = null;
        // penumpang tujuan luar negeri yang sudah menunggu di bandara ikut naik
        const W = ap.intl.waitIntl = ap.intl.waitIntl || {};
        const board = Math.min(a.cap, Math.floor(W[a.id] || 0));
        W[a.id] = (W[a.id] || 0) - board; ff.onboard = board;
        const k = ap.intl.contracts.find(x => x.aid === a.id); if (k && ff.t != null) { k.load = k.load || {}; k.load[ff.t] = board / a.cap; }
        if (window.PI && board > 0) window.PI.add(0, board, a.city);
        if (board > 0) { try { stopCnt(ap).bT += board; spawnPaxBubbles(gateCoordsAt(ap, 0), board > 40 ? 40 : board, 0); } catch (e) { } const c = (ap.intl.contracts || []).find(x => x.aid === a.id); if (c) c.paxOut = (c.paxOut || 0) + board; try { recordRegionPax(hubCoords(ap), 'air', board); } catch (e) { } gameState.paxToday = (gameState.paxToday || 0) + board; gameState.passengers += board; }
    }
    function remove(ff) {
        try { releaseVehicleResources(ff); } catch (e) { }
        try { if (ff.marker && map.hasLayer(ff.marker)) map.removeLayer(ff.marker); } catch (e) { }
        const i = flights.indexOf(ff); if (i >= 0) flights.splice(i, 1);
    }
    function stepFlight(ff) {
        const ap = hubById(ff.apId), a = byId(ff.aid), m = MODELS[ff.modelId];
        if (!ap || !a || !ap.intl || !ap.taxiway) { remove(ff); return; }
        if (ff.state === 'DWELL') {
            if (ff.holdTicks-- > 0) return;
            depart(ff, ap, a); return;
        }
        let leg = ff.legs && ff.legs[ff.legIdx];
        if (!leg) { if (ff.phase === 'IN') arrived(ff, ap, a); else remove(ff); return; }
        if (ff.legKm === 0 && !leg._acq) {
            if (!legAcquire(ff, leg)) {
                ff.hold = true; ff.holdT = (ff.holdT || 0) + 1;
                const c = (ap.intl.contracts || []).find(x => x.aid === a.id); if (c) c.holdToday = (c.holdToday || 0) + 1;
                if (leg.tag === 'approach') {
                    ff.orbit = (ff.orbit || 0) + 0.05;
                    ff.pos = [leg.a[0] + Math.cos(ff.orbit) * 0.006, leg.a[1] + Math.sin(ff.orbit) * 0.006];
                    ff.heading = (ff.orbit * 180 / Math.PI + 180) % 360; ff.alt = 1;
                }
                updateVehMarker(ff, m, 'Menunggu giliran (holding) • ' + a.op, leg);
                return;
            }
            leg._acq = true; ff.hold = false; if (ff.orbit) { ff.pos = leg.a; ff.orbit = 0; }
        }
        const frac = leg.len > 0 ? ff.legKm / leg.len : 1, speed = Math.max(3, leg.v0 + (leg.v1 - leg.v0) * frac);
        ff.curSpeed = speed;
        ff.legKm += speed / 60 * 0.1;
        if (ff.legKm >= leg.len) {
            ff.legKm = 0;
            if (leg.releaseRwy) { const h = hubById(leg.releaseRwy); if (h && h.rwyOwner === ff.id) h.rwyOwner = null; }
            ff.legIdx++;
            if (ff.legIdx >= ff.legs.length) { ff.pos = leg.b; if (ff.phase === 'IN') arrived(ff, ap, a); else { remove(ff); return; } updateVehMarker(ff, m); return; }
            leg = ff.legs[ff.legIdx]; ff.pos = leg.a;
        } else ff.pos = airSeaLerp(leg.a, leg.b, ff.legKm / leg.len);
        if (leg.relAtStart && leg.releaseRwy) { const h = hubById(leg.releaseRwy); if (h && h.rwyOwner === ff.id) h.rwyOwner = null; }
        const t2 = leg.len > 0 ? ff.legKm / leg.len : 0;
        ff.alt = leg.alt0 + (leg.alt1 - leg.alt0) * t2;
        const target = leg.a === leg.b ? (ff.heading || 0) : airSeaBearing(leg.a, leg.b), diff = angDiff(ff.heading || 0, target);
        const mt = leg.tag === 'taxi' ? 9 : 4;
        ff.heading = (ff.heading + Math.max(-mt, Math.min(mt, diff)) + 360) % 360;
        updateVehMarker(ff, m, (ff.phase === 'IN' ? 'Datang dari ' : 'Menuju ') + a.city + ' • ' + a.op, leg);
    }
    function onNewDay(prev) {
        const note = [];
        (gameState.airSea.airports || []).forEach(ap => {
            if (!ap.intl) return;
            let sum = 0, n = 0;
            (ap.intl.contracts || []).forEach(c => {
                sum += c.today || 0; n += c.flightsToday || 0;
                const base = basePerDay(ap), a = byId(c.aid);
                review(c, a, note);
                c.today = 0; c.holdToday = 0; c.flightsToday = 0; c.done = {};
            });
            genTimes(ap);
            ap.intl.lastDay = sum; ap.intl.incomeToday = 0;
            if (n > 0) showToast(`🌐 ${ap.name}: ${n} penerbangan asing kemarin, slot Rp ${Math.round(sum).toLocaleString('id-ID')}${note.length ? ' • ' + note.join(', ') : ''}`);
        });
    }
    let lastDay = null;
    function feedDemand(ap) {
        const I = ap.intl; if (!I || !I.contracts.length) return;
        const W = I.waitIntl = I.waitIntl || {}, g = (ap.terminal && ap.terminal.gates) || 2;
        let dm = 1; try { dm = (getActiveHolidayAndMultiplier().mult || 1) * (getTimeBandByMinutes(gameState.gameMinutes).demandMult || 1); } catch (e) { }
        I.contracts.forEach(c => { const a = byId(c.aid); if (!a) return; W[a.id] = Math.min(a.cap * 1.3, (W[a.id] || 0) + 0.06 * (1 + 0.4 * g) * (a.cap / 250) * dm); });
    }
    function tick() {
        const st = gameState.airSea; if (!st || !map) return;
        if (lastDay === null) lastDay = gameState.day;
        if (gameState.day !== lastDay) { const p = lastDay; lastDay = gameState.day; try { onNewDay(p); } catch (e) { console.warn('FI day', e); } }
        const now = gameState.day * 1440 + gameState.gameMinutes;
        (st.airports || []).forEach(ap => {
            if (!ap.intl || !airportReady(ap)) return;
            feedDemand(ap);
            (ap.intl.contracts || []).forEach(c => {
                const a = byId(c.aid); if (!a) return;
                if (!c.times) genTimes(ap);
                (c.times || []).forEach(t => {
                    const when = gameState.day * 1440 + t - LEAD_MIN;
                    c.done = c.done || {};
                    if (now >= when && c.done[t] !== gameState.day) {
                        if (now - when > 90) { c.done[t] = gameState.day; return; }     // terlewat (mis. baru memuat save)
                        if (spawn(ap, c, a, t)) { c.done[t] = gameState.day; flights[flights.length - 1].t = t; }
                    }
                });
            });
        });
        for (let i = flights.length - 1; i >= 0; i--) { try { stepFlight(flights[i]); } catch (e) { console.warn('FI step', e); remove(flights[i]); } }
    }

    // ---------- aksi pemain ----------
    function reopen() { try { openAirSeaModal('HUB'); } catch (e) { } try { saveGameToLocalStorage(false); } catch (e) { } }
    function upgrade(id) {
        const ap = hubById(id); if (!ap || ap.intl || !airportReady(ap)) return;
        const u = upgradeCost(ap);
        if (gameState.money < u.cost) { showToast('Uang tidak cukup untuk upgrade bandara.'); return; }
        gameState.money -= u.cost; gameState.financeToday.infraExpense = (gameState.financeToday.infraExpense || 0) + u.cost;
        ap.intl = { since: gameState.day, contracts: [], income: 0, incomeToday: 0 };
        try { drawAirport(ap); } catch (e) { }
        showToast(`🌐 ${ap.name} resmi menjadi Bandara Internasional! Pilih maskapai asing yang boleh memakai slot.`);
        reopen();
    }
    function addAirline(id, aid) {
        const ap = hubById(id), a = byId(aid); if (!ap || !ap.intl || !a) return;
        if (ap.intl.contracts.some(c => c.aid === aid)) return;
        if (ap.intl.contracts.length >= maxContracts(ap)) { showToast('Slot kontrak penuh. Tambah gate untuk menampung lebih banyak maskapai.'); return; }
        if (ap.rwy.lengthKm < a.rwy) { showToast(`Landasan terlalu pendek untuk ${a.op} (min ${Math.round(a.rwy * 1000)} m).`); return; }
        ap.intl.contracts.push({ aid, perDay: basePerDay(ap), times: null, done: {}, today: 0, total: 0, holdToday: 0, flightsToday: 0 });
        genTimes(ap);
        // penerbangan perdana: datang beberapa menit game lagi supaya pemain langsung melihat pesawatnya (bukan menunggu jadwal pagi)
        try {
            const c = ap.intl.contracts[ap.intl.contracts.length - 1], t = Math.ceil(gameState.gameMinutes) + LEAD_MIN + 6;
            if (t <= 23 * 60 + 30 && !(c.times || []).some(x => Math.abs(x - t) < MIN_SEP) && !ap.intl.contracts.some(o => o !== c && (o.times || []).some(x => Math.abs(x - t) < MIN_SEP))) {
                c.times = (c.times || []).concat([t]).sort((x, y) => x - y); 
            }
        } catch (e) { }
        showToast(`✅ ${a.op} (${a.city}) mulai memakai slot bandaramu. Mereka menyusun jadwalnya sendiri.`);
        reopen();
    }
    function dropAirline(id, aid) {
        const ap = hubById(id); if (!ap || !ap.intl) return;
        ap.intl.contracts = ap.intl.contracts.filter(c => c.aid !== aid);
        flights.filter(f => f.apId === id && f.aid === aid && f.phase === 'IN' && f.state === 'MOVING' && f.legIdx < 2).forEach(remove);
        genTimes(ap); reopen();
    }
    // jadwal datang: ✓ = sudah lewat/terlaksana hari ini, ▶ = berikutnya; plus status pesawat yang sedang ada
    function flightStatus(f) {
        if (f.state === 'DWELL') return '🅿️ parkir di gate';
        const tag = f.legs && f.legs[f.legIdx] ? f.legs[f.legIdx].tag : '';
        if (f.hold) return '🔄 menunggu giliran mendarat';
        if (f.phase === 'IN') return tag === 'cruise' ? '✈️ terbang mendekat' : tag === 'approach' ? '🛬 final approach' : tag === 'taxi' ? '🚕 taxi ke gate' : '🛬 mendarat';
        return tag === 'taxi' ? '🚕 taxi ke landasan' : tag === 'roll' || tag === 'climb' ? '🛫 lepas landas' : '🛫 meninggalkan bandara';
    }
    function timesHtml(h, c) {
        const day = gameState.day, now = gameState.gameMinutes, ts = c.times || [];
        if (!ts.length) return '-';
        const nextT = ts.find(t => (c.done || {})[t] !== day && t + 5 >= now - LEAD_MIN);
        return ts.map(t => {
            const done = (c.done || {})[t] === day;
            if (done) return `<span style="color:#64748b;text-decoration:line-through;">${hhmm(t)}</span> ✓`;
            if (t === nextT) return `<span style="color:#facc15;">${hhmm(t)} ▶ berikutnya</span>`;
            return hhmm(t);
        }).join(', ');
    }
    // ---------- jadwal manual + pengajuan maskapai ----------
    const contract = (id, aid) => { const ap = hubById(id); return ap && ap.intl && ap.intl.contracts.find(c => c.aid === aid); };
    const toMin = (v) => [...new Set((String(v).match(/\b([01]?\d|2[0-3])[:.][0-5]\d\b/g) || []).map(x => { const p = x.split(/[:.]/); return +p[0] * 60 + +p[1]; }))].sort((a, b) => a - b);
    function review(c, a, note) {
        const load = c.load || {}, ts = c.times || [];
        const quiet = ts.filter(t => load[t] != null && load[t] < 0.3).sort((x, y) => load[x] - load[y])[0];
        if (quiet !== undefined && ts.length > 1) { c.times = ts.filter(t => t !== quiet); delete load[quiet]; c.request = false; note.push(`${a.op} menghapus jadwal sepi ${hhmm(quiet)}`); }
        else if (ts.length && ts.length < 8 && ts.every(t => load[t] > 0.7)) { c.request = true; note.push(`${a.op} mengajukan tambah jadwal`); }
        c.perDay = (c.times || []).length || c.perDay;
    }
    function setTimes(id, aid) {
        const c = contract(id, aid), L = toMin((document.getElementById('fi-t-' + aid) || {}).value);
        if (!c || !L.length) { showToast('Isi jam, contoh: 07:00, 19:30'); return; }
        c.times = L; c.perDay = L.length; c.load = {}; reopen();
    }
    function answer(id, aid, ok) {
        const c = contract(id, aid); if (!c) return;
        if (ok) {
            const L = toMin((document.getElementById('fi-r-' + aid) || {}).value);
            if (!L.length) { showToast('Isi jam tambahan dulu.'); return; }
            c.times = [...new Set((c.times || []).concat(L[0]))].sort((a, b) => a - b); c.perDay = c.times.length;
        }
        c.request = false; reopen();
    }
    function ctl(h, c) {
        const arg = `'${h.id}','${c.aid}'`;
        return `<div style="margin:4px 0"><input id="fi-t-${c.aid}" value="${(c.times || []).map(hhmm).join(', ')}" style="width:68%"><button class="secondary" onclick="FI.setTimes(${arg})">Simpan jam</button></div>`
            + (c.request ? `<div style="padding:4px;border:1px solid #facc15">📨 Minta tambah 1 jadwal. Jam: <input id="fi-r-${c.aid}" type="time"><button class="success" onclick="FI.answer(${arg},true)">Setujui</button><button class="secondary" onclick="FI.answer(${arg},false)">Tolak</button></div>` : '');
    }
    // ---------- upgrade gate ----------
    const MAX_GATES = 120;
    function addGates(id, n) {
        const ap = hubById(id); if (!ap || !ap.terminal) return;
        n = Math.min(n, MAX_GATES - ap.terminal.gates); const cost = AIRSEA_COST.gateEach * n;
        if (n <= 0 || gameState.money < cost) { showToast(n <= 0 ? 'Gate sudah maksimum.' : 'Uang tidak cukup.'); return; }
        gameState.money -= cost; gameState.financeToday.infraExpense = (gameState.financeToday.infraExpense || 0) + cost;
        ap.terminal.gates += n; ap.gateOwners = (ap.gateOwners || []).concat(new Array(n).fill(null));
        drawAirport(ap); reopen();
    }
    const gateBox = (h) => !h || !h.terminal ? '' : `<div style="margin-top:6px;font-size:11px">🚪 Gate: <b>${h.terminal.gates}</b>/${MAX_GATES} ${[2, 10].map(n => `<button class="secondary" onclick="FI.addGates('${h.id}',${n})">+${n} (${rp(AIRSEA_COST.gateEach * n)})</button>`).join(' ')}</div>`;
    function hubHtml(h) {
        if (!h || !h.rwy) return '';
        if (!airportReady(h)) return `<div style="margin-top:8px;padding:6px;border:1px dashed #475569;border-radius:6px;font-size:10.5px;color:#94a3b8;">🌐 Selesaikan Port Pesawat dan Jalur Penghubung dulu untuk bisa upgrade ke Bandara Internasional.</div>`;
        if (!h.intl) {
            const u = upgradeCost(h), ok = gameState.money >= u.cost;
            return `<div style="margin-top:8px;padding:8px;border:1px solid #6366f1;border-radius:8px;background:#161b33;">
                <div style="font-weight:800;color:#a5b4fc;">🌐 Upgrade ke Bandara Internasional</div>
                <div style="font-size:10.5px;color:#cbd5e1;margin:3px 0 6px;">Maskapai asing membayar biaya slot tiap mendarat dan membawa penumpang transit ke bandaramu. Kamu tidak perlu membeli pesawat; cukup memilih maskapainya.</div>
                <div style="font-size:11px;">Biaya: <b style="color:${ok ? '#4ade80' : '#f87171'};">${rp(u.cost)}</b>${u.near ? ` <span style="color:#4ade80;">(diskon 40%: dekat ${u.near.name})</span>` : ''}</div>
                <button class="success" style="width:100%;margin-top:6px;" ${ok ? '' : 'disabled'} onclick="FI.upgrade('${h.id}')">🌐 Upgrade Sekarang</button></div>`;
        }
        const I = h.intl, mx = maxContracts(h);
        let t = `<div style="margin-top:8px;padding:8px;border:1px solid #6366f1;border-radius:8px;background:#161b33;">
            <div style="display:flex;justify-content:space-between;"><b style="color:#a5b4fc;">🌐 Bandara Internasional</b><span style="font-size:10.5px;color:#4ade80;">Slot hari ini ${rp(I.incomeToday || 0)}</span></div>
            <div style="font-size:10.5px;color:#94a3b8;">Total pendapatan slot: <b style="color:#4ade80;">${rp(I.income || 0)}</b> • Kontrak ${I.contracts.length}/${mx}</div>`;
        I.contracts.forEach(c => {
            const a = byId(c.aid); if (!a) return;
            t += `<div style="margin-top:6px;padding:5px;background:#0f172a;border-radius:6px;font-size:10.5px;">
                <span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${a.color};border:1px solid #fff;"></span> <b>${a.op}</b> ⇄ ${a.city}<br>
                ${a.name} • ${c.perDay}×/hari • Datang: <b>${timesHtml(h, c)}</b>${(() => { const f = flights.find(x => x.apId === h.id && x.aid === a.id); return f ? `<br><span style="color:#38bdf8;">${f.code}: ${flightStatus(f)}</span>` : ''; })()}<br>
                Menunggu ke ${a.city}: <b>${Math.floor((I.waitIntl && I.waitIntl[a.id]) || 0)}</b> orang • Berangkat total: ${c.paxOut || 0}<br>Biaya slot: <b style="color:#4ade80;">${rp(a.fee)}</b>/pendaratan • Total: ${rp(c.total || 0)}
                ${ctl(h, c)}
                <button class="danger" style="float:right;padding:1px 7px;font-size:10px;" onclick="FI.drop('${h.id}','${a.id}')">Hentikan</button></div>`;
        });
        const avail = AIRLINES.filter(x => !I.contracts.some(c => c.aid === x.id)).sort((x, y) => x.city.localeCompare(y.city));
        if (avail.length) t += `<div style="margin-top:7px;font-size:11px;"><b>Tambah trayek (${avail.length} tujuan):</b><select onchange="if(this.value)FI.add('${h.id}',this.value)" style="width:100%"><option value="">Pilih kota…</option>${avail.map(x => `<option value="${x.id}">${x.city} – ${x.op}${h.rwy.lengthKm < x.rwy ? ' 🔒' : ''}</option>`).join('')}</select></div>`;
        return t + '</div>';
    }

    window.FI = { AIRLINES, MODELS, model: (id) => MODELS[id], flights, upgrade, add: addAirline, drop: dropAirline, setTimes, answer, addGates, hubHtml: (h) => gateBox(h) + hubHtml(h), tick, upgradeCost, genTimes, spawn, byId };

    // ---------- kait ke game ----------
    const _gm = getAirSeaModel; getAirSeaModel = function (id) { return MODELS[id] || _gm(id); };
    const _sim = simulateAirSeaTick; simulateAirSeaTick = function () { const r = _sim.apply(this, arguments); try { tick(); } catch (e) { console.warn('FI tick', e); } return r; };
    const _hu = airportHangarUpkeep; airportHangarUpkeep = function (ap, ox) { return _hu(ap, ox) + (ap && ap.intl ? Math.round(1.5e6 * ((ap.terminal && ap.terminal.gates) || 2) * (ox || 1)) : 0); };
    const _da = drawAirport; drawAirport = function (ap) {
        const r = _da.apply(this, arguments);
        try {
            if (ap.intl && ap.terminal && ap._layers) ap._layers.push(L.marker(airSeaPoint(ap.terminal.coords, 0, 0.075), { interactive: false, zIndexOffset: 520, icon: L.divIcon({ className: '', html: '<div style="transform:translate(-50%,-50%);background:#4338ca;color:#fff;font:800 9px system-ui;padding:1px 5px;border-radius:8px;border:1px solid #fff;white-space:nowrap;">🌐 INTL</div>', iconSize: [1, 1] }) }).addTo(map));
        } catch (e) { }
        return r;
    };
    const _tt = transitToHubs; transitToHubs = function (coords, count) {
        const r = _tt.apply(this, arguments);
        try {
            const st = gameState.airSea; if (!st || !count || count <= 0) return r;
            st.airports.forEach(ap => {
                if (!ap.intl || !ap.intl.contracts.length || !ap.terminal) return;
                if (map.distance(coords, hubCoords(ap)) > 450) return;
                const W = ap.intl.waitIntl = ap.intl.waitIntl || {}, cs = ap.intl.contracts, share = Math.max(1, Math.round(count * 0.4)) / cs.length;
                cs.forEach(c => { const a = byId(c.aid); if (a) W[a.id] = Math.min(a.cap * 1.3, (W[a.id] || 0) + share); });
            });
        } catch (e) { }
        return r;
    };
    // bandara internasional menarik demand di halte/stasiun sekitarnya (seperti POI Bandara)
    const _gp = getCombinedPoisAndPlayerStations; getCombinedPoisAndPlayerStations = function () {
        const base = _gp.apply(this, arguments);
        try {
            const ex = ((gameState.airSea && gameState.airSea.airports) || []).filter(a => a.intl && a.terminal).map(a => ({ id: 'poi_intl_' + a.id, name: a.name, cat: 'AIRPORT', coords: hubCoords(a), demandBoost: Math.min(60, 30 + 5 * a.intl.contracts.length), isPlayerStation: true }));
            return ex.length ? base.concat(ex) : base;
        } catch (e) { return base; }
    };
    const _ra = restoreAirSea; restoreAirSea = function () { flights.slice().forEach(remove); flights.length = 0; lastDay = null; return _ra.apply(this, arguments); };
})();
