/* Fase 2as: penumpang internasional (harian/bulanan) + jam berangkat pesawat */
(function () {
    'use strict';
    const num = (n) => (n || 0).toLocaleString('id-ID');
    const mKey = (day) => { const d = new Date(2026, 11, 2); d.setDate(d.getDate() + day - 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
    function S() {
        const s = gameState.paxIntl = gameState.paxIntl || { in: 0, out: 0, days: [], months: {} };
        return s;
    }
    const month = (k) => { const s = S(); return s.months[k] = s.months[k] || { all: 0, in: 0, out: 0 }; };
    function addCity(m, src, f) {
        m.city = m.city || {};
        Object.entries(src || {}).forEach(([n, v]) => { const c = m.city[n] = m.city[n] || [0, 0]; c[0] += Math.round(v[0] * f); c[1] += Math.round(v[1] * f); });
    }
    function cities() {
        const s = S(), m = { city: {} };
        addCity(m, month(mKey(gameState.day)).city, 1); addCity(m, s.city, 1);
        const list = (i) => Object.entries(m.city).filter(x => x[1][i]).sort((a, b) => b[1][i] - a[1][i]).map(x => x[0] + ' <b>' + num(x[1][i]) + '</b>').join(' • ') || '-';
        return '<div style="margin-top:6px">🛬 Datang dari (bulan ini): ' + list(0) + '</div><div style="margin-top:4px">🛫 Berangkat ke (bulan ini): ' + list(1) + '</div>';
    }
    function card() {
        const s = S(), m = month(mKey(gameState.day)), y = s.days[s.days.length - 1];
        const row = (t, all, i, o) => `<div style="margin-top:4px">${t}: ${all === null ? '' : '<b>' + num(all) + '</b> penumpang • '}🌐 Internasional <b>${num(i + o)}</b> (datang ${num(i)}, berangkat ${num(o)})</div>`;
        return `<div class="card" id="intl-card" style="font-size:11px;margin-bottom:8px"><b>✈️ Penumpang</b>`
            + row('Hari ini', gameState.paxToday || 0, s.in, s.out)
            + (y ? row('Kemarin', y.all, y.in, y.out) : '')
            + row('Bulan ini', m.all + (gameState.paxToday || 0), m.in + s.in, m.out + s.out)
            + Object.keys(s.months).sort().reverse().filter(k => k !== mKey(gameState.day)).slice(0, 3).map(k => { const x = s.months[k]; return row(k, x.all, x.in, x.out); }).join('') + cities() + '</div>';
    }
    window.PI = {
        add(i, o, city) { const s = S(); s.city = s.city || {}; const c = s.city[city] = s.city[city] || [0, 0]; c[0] += i; c[1] += o; s.in += i; s.out += o; gameState.paxToday = (gameState.paxToday || 0) + i + o; },
        // perkiraan selama game ditutup: pola hari penuh terakhir × lama offline
        offline(frac) {
            const s = S(), y = s.days.slice().reverse().find(d => d.in + d.out > 0) || s, m = month(mKey(gameState.day));
            const i = Math.round(y.in * frac), o = Math.round(y.out * frac), all = Math.round((y.all || (gameState.paxHistory || []).slice(-1)[0] || 0) * frac);
            m.all += Math.max(all, i + o); m.in += i; m.out += o; addCity(m, y.city, frac);
            if (i + o) setTimeout(() => showToast('🌐 Penumpang internasional saat offline: ' + num(i + o)), 2500);
        },
        // dipanggil sebelum paxToday di-reset (gameState.day sudah hari baru)
        endDay() {
            const s = S(), day = gameState.day - 1, all = gameState.paxToday || 0, m = month(mKey(day));
            m.all += all; m.in += s.in; m.out += s.out; addCity(m, s.city, 1);
            s.days = s.days.concat([{ day, all, in: s.in, out: s.out, city: s.city || {} }]).slice(-7); s.in = 0; s.out = 0; s.city = {};
        }
    };
    const _fin = renderFinancePanel;
    renderFinancePanel = function () {
        const r = _fin.apply(this, arguments);
        const k = document.getElementById('finance-summary-kpis');
        if (k) { const old = document.getElementById('intl-card'); if (old) old.remove(); k.insertAdjacentHTML('beforebegin', card()); }
        return r;
    };

    // ---- jam berangkat pesawat (dipakai mesin slot udara) ----
    const parse = (str) => [...new Set((String(str || '').match(/\b([01]?\d|2[0-3])[:.][0-5]\d\b/g) || [])
        .map(t => { const p = t.split(/[:.]/); return +p[0] * 60 + +p[1]; }))].sort((a, b) => a - b);
    const fmt = (L) => (L || []).map(m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0')).join(', ');
    const A = window.schedAS;
    const _target = A.target;
    A.target = function (r, term, arr) {
        if (r.kind !== 'AIR' || !r.airTimes || !r.airTimes.length) return _target.apply(this, arguments);
        const L = term === 'S' || !(r.airTimesB || []).length ? r.airTimes : r.airTimesB, used = A.ST(r)[term].used;
        for (let d = Math.floor(arr / 1440) - 1; ; d++) {
            for (const t of L) { const s = d * 1440 + t; if (s >= arr - 15 && (used === null || used === undefined || s > used + 0.5)) return s; }
            if (d > arr / 1440 + 3) return arr;
        }
    };
    function form(r) {
        const b = document.createElement('div'); b.className = 'card'; b.id = 'air-times'; b.style.cssText = 'margin:6px 0;font-size:11px';
        const inp = (id, label, v) => `<div style="margin-top:4px">${label}<input id="${id}" value="${v}" placeholder="06:00, 09:30, 18:00" style="width:100%"></div>`;
        b.innerHTML = '<b>🕒 Jam berangkat pesawat (tiap hari)</b>' + inp('air-a', 'Dari bandara asal', fmt(r.airTimes)) + inp('air-b', 'Dari bandara tujuan (kosong = sama)', fmt(r.airTimesB))
            + '<button type="button" style="margin-top:6px">Simpan jadwal</button><div style="color:#94a3b8">Kosongkan jam asal untuk kembali ke jadwal interval. Satu jam = satu pesawat; bila pesawat belum siap, jam itu terlewat.</div>';
        b.querySelector('button').onclick = () => {
            const a = parse(b.querySelector('#air-a').value);
            if (a.length && !r.oldHours) r.oldHours = r.oldHours || [r.startTime, r.endTime];
            r.airTimes = a; r.airTimesB = a.length ? parse(b.querySelector('#air-b').value) : [];
            if (a.length) { r.startTime = '00:00'; r.endTime = '23:59'; }
            else if (r.oldHours) { r.startTime = r.oldHours[0]; r.endTime = r.oldHours[1]; delete r.oldHours; }
            try { saveGameToLocalStorage(false); } catch (e) { }
            showToast(a.length ? '🕒 Jadwal pesawat disimpan: ' + fmt(a) : 'Jadwal pesawat kembali ke interval.');
        };
        return b;
    }
    const _open = window.openAirSeaRouteInfo;
    window.openAirSeaRouteInfo = function (id) {
        const res = _open.apply(this, arguments);
        const r = airSeaState().routes.find(x => x.id === id), body = document.getElementById('lini-modal-body');
        if (r && r.kind === 'AIR' && body) { const old = document.getElementById('air-times'); if (old) old.remove(); body.insertBefore(form(r), body.children[1] || null); }
        return res;
    };
})();
