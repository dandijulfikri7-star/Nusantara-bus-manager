/* Fase 2bh: menu Lini Poros (anak rute induk, tidak masuk diagram/peta grafis) */
(function () {
    'use strict';
    const esc = (t) => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
    const rp = (n) => 'Rp ' + Math.round(n || 0).toLocaleString('id-ID');
    const lines = () => gameState.porosLines = gameState.porosLines || [];
    const cfgs = () => gameState.poros = gameState.poros || {};
    const routeOf = (id) => (gameState.routes || []).find(r => r.id === id);
    const stopOf = (id) => (gameState.stops || []).find(s => s.id === id) || {};
    const busesOf = (l) => (gameState.buses || []).filter(b => (cfgs()[b.id] || {}).line === l.id);
    const hoursOf = (l) => [[l.s1, l.e1], [l.s2, l.e2]].filter(x => x[0] && x[1]).map(x => x.join('-')).join(', ');
    const apply = (l, bus) => cfgs()[bus.id] = { line: l.id, route: l.route, a: l.a, b: l.b, ra: l.ra, rb: l.rb, hw: l.hw, hours: hoursOf(l) };
    const save = () => { try { saveGameToLocalStorage(false); } catch (e) { } };
    const stat = (l) => { if (!l.stat || l.stat.day !== gameState.day) l.stat = { day: gameState.day, pax: 0, rev: 0 }; return l.stat; };
    // pindahkan poros versi lama ke daftar baru
    function migrate() {
        Object.values(cfgs()).forEach(c => {
            if (c.line) return;
            let l = lines().find(x => x.route === c.route && x.a === c.a && x.b === c.b);
            if (!l) {
                const t = String(c.hours || '').match(/\d\d:\d\d/g) || [];
                lines().push(l = { id: 'PL' + Date.now() + lines().length, route: c.route, name: stopOf(c.a).name + ' – ' + stopOf(c.b).name, a: c.a, b: c.b, ra: c.ra || '', rb: c.rb || '', hw: c.hw || 10, s1: t[0] || '', e1: t[1] || '', s2: t[2] || '', e2: t[3] || '' });
            }
            c.line = l.id;
        });
    }
    function summary(routeId) {
        const r = routeOf(routeId), L = lines().filter(l => l.route === routeId); if (!r || !L.length) return '';
        const tp = r.paxToday || 0, tr = r.revToday || 0;
        const pp = L.reduce((n, l) => n + stat(l).pax, 0), pr = L.reduce((n, l) => n + stat(l).rev, 0);
        return `<div style="font-size:11px;line-height:1.6">Hari ini — Gabungan: <b>${tp}</b> pnp, <b>${rp(tr)}</b><br>Induk: ${Math.max(0, tp - pp)} pnp, ${rp(Math.max(0, tr - pr))}<br>`
            + L.map(l => `Poros ${esc(l.name)}: ${stat(l).pax} pnp, ${rp(stat(l).rev)} (${busesOf(l).length} bus)`).join('<br>') + '</div>';
    }
    window.LP = {
        add(bus, pax, rev) { const c = cfgs()[bus.id], l = c && lines().find(x => x.id === c.line); if (l) { const s = stat(l); s.pax += pax; s.rev += rev; } }
    };
    // tampil di panel bawah (tab Jaringan), bukan popup
    let marks = [];
    const clearMarks = () => { marks.forEach(m => m.remove()); marks = []; };
    const close = () => { clearMarks(); document.getElementById('lp-view')?.remove(); document.getElementById('tab-routes')?.classList.remove('lp-on'); };
    function view() {
        clearMarks();
        const host = document.getElementById('tab-routes');
        let o = document.getElementById('lp-view');
        if (!o) {
            o = document.createElement('div'); o.id = 'lp-view'; o.style.cssText = 'padding:8px;font-size:12px'; host.appendChild(o);
            const st = document.createElement('style'); st.textContent = '#tab-routes.lp-on>*:not(#lp-view){display:none!important}'; st.id = 'lp-css'; if (!document.getElementById('lp-css')) document.head.appendChild(st);
        }
        host.classList.add('lp-on'); o.onclick = o.oninput = o.onchange = null;
        return o;
    }
    window.openLiniPoros = function () {
        migrate();
        const o = view();
        o.innerHTML = '<button data-x style="float:right">← Daftar Lini</button><b>🔁 Lini Poros</b><button data-new style="width:100%;margin:10px 0">➕ Buat Lini Poros</button>'
            + lines().map(l => { const r = routeOf(l.route) || {}; return `<div style="border:1px solid #334155;border-radius:8px;padding:8px;margin-bottom:8px"><b>${esc(l.name)}</b><br>Induk: ${esc(r.name)}<br>Jam: ${esc(hoursOf(l) || 'ikut induk')} • headway ${l.hw} mnt • ${busesOf(l).length} bus<br><button onclick="pantauPoros('${l.id}')">📍 Pantau bus</button> <button data-edit="${l.id}">✏️ Edit & Armada</button> <button data-del="${l.id}">🗑️ Hapus</button></div>`; }).join('');
        o.onclick = (e) => {
            const d = e.target.dataset;
            if ('x' in d) close();
            else if ('new' in d) edit({ id: 'PL' + Date.now(), route: (gameState.routes || [])[0]?.id, name: '', a: '', b: '', ra: '', rb: '', hw: 10, s1: '06:00', e1: '09:00', s2: '16:00', e2: '19:00' });
            else if (d.edit) edit(lines().find(l => l.id === d.edit));
            else if (d.del) { busesOf({ id: d.del }).forEach(b => delete cfgs()[b.id]); gameState.porosLines = lines().filter(l => l.id !== d.del); save(); window.openLiniPoros(); }
        };
    };
    // pilih halte: ketuk penanda di peta ATAU pilih dari daftar di panel bawah
    function pick(l) {
        const r = routeOf(l.route), S = getRouteStopPathIdx(r), got = [], o = view();
        const label = ['halte AWAL berangkat', 'halte AKHIR berangkat', 'halte mulai PULANG', 'halte akhir PULANG'];
        const done = () => { [l.a, l.b, l.ra, l.rb] = [got[0] || l.a, got[1] || l.b, got[2] || '', got[3] || '']; edit(l); };
        const add = (id) => { got.push(id); showToast(stopOf(id).name); if (got.length === 4) done(); else draw(); };
        const draw = () => {
            o.innerHTML = `<b>Ketuk di peta: ${label[got.length]}</b><br>${got.map((id, i) => label[i] + ': ' + esc(stopOf(id).name)).join('<br>')}
                <select id="lp-sel" style="width:100%;margin:8px 0"><option value="">…atau pilih dari daftar</option>${S.map((x, i) => `<option value="${x.stopId}">${i + 1}. ${esc(stopOf(x.stopId).name)}</option>`).join('')}</select>
                <button id="lp-ok">${got.length >= 2 ? '✔️ Selesai (pulang otomatis)' : 'Batal'}</button>`;
            o.querySelector('#lp-sel').onchange = (e) => e.target.value && add(e.target.value);
            o.querySelector('#lp-ok').onclick = () => { if (got.length < 2) got.length = 0; done(); };
        };
        draw();
        const pts = [], seen = new Set();
        S.forEach(x => {
            const p = r.pathCoords && r.pathCoords[x.idx]; if (!p || seen.has(x.stopId)) return;
            seen.add(x.stopId); pts.push(p);
            const m = L.marker(p, { icon: L.divIcon({ className: '', html: '<div style="width:22px;height:22px;border-radius:50%;background:#facc15;border:3px solid #0f172a"></div>', iconSize: [22, 22], iconAnchor: [11, 11] }), zIndexOffset: 2000 }).addTo(map);
            m.on('click', () => add(x.stopId)); marks.push(m);
        });
        if (pts.length > 1) map.fitBounds(pts, { padding: [30, 30] });
    }
    function edit(l) {
        const o = view(), r = routeOf(l.route);
        if (!r) { close(); showToast('Buat rute bus induk dulu.'); return; }
        const time = (k) => `<input type="time" data-k="${k}" value="${l[k]}">`;
        const name = (id) => id ? esc(stopOf(id).name) : 'otomatis';
        const saved = lines().includes(l), mine = busesOf(l);
        o.innerHTML = `<button data-back style="float:right">← Daftar</button><b>Lini Poros</b>
            <div>Rute induk<select data-k="route" style="width:100%">${(gameState.routes || []).map(x => `<option value="${x.id}" ${x.id === l.route ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
            Nama<input data-k="name" value="${esc(l.name)}" style="width:100%">
            <button data-pick style="width:100%;margin:8px 0">🗺️ Pilih halte di peta</button>
            Berangkat: <b>${l.a ? name(l.a) : '-'} → ${l.b ? name(l.b) : '-'}</b><br>Pulang: <b>${name(l.ra)} → ${name(l.rb)}</b><br>
            Headway (menit)<input data-k="hw" type="number" min="1" value="${l.hw}" style="width:100%">
            Sesi 1: ${time('s1')} – ${time('e1')}<br>Sesi 2: ${time('s2')} – ${time('e2')}
            <button data-ok style="width:100%;margin:10px 0">💾 Simpan</button></div>`
            + (saved ? `<b>Armada: ${mine.length} bus</b><div id="lp-need"></div>${mine.map(b => `<div>${esc(b.code || b.id)} <small>${why(b)}</small> <button data-out="${b.id}">Kembalikan ke induk</button></div>`).join('')}
            <button data-buy style="width:100%;margin-top:8px">🛒 Beli bus baru untuk poros</button><button data-res style="width:100%;margin-top:6px">📦 Pakai bus cadangan</button>` : '<div>Simpan dulu untuk membeli armada.</div>');
        o.oninput = (e) => { const k = e.target.dataset.k; if (!k) return; l[k] = k === 'hw' ? Math.max(1, +e.target.value || 10) : e.target.value; if (k === 'route') { l.a = l.b = l.ra = l.rb = ''; edit(l); } };
        const need = o.querySelector('#lp-need'), m = (gameState.buses || []).find(b => b.route && b.route.id === l.route)?.model;
        if (need && m) {
            const S = getRouteStopPathIdx(r), a = S.find(x => x.stopId === l.a), b = a && S.find(x => x.stopId === l.b && x.idx > a.idx);
            if (b) { let km = 0; for (let i = a.idx + 1; i <= b.idx; i++) km += map.distance(r.pathCoords[i - 1], r.pathCoords[i]) / 1000; need.textContent = 'Perkiraan butuh ' + Math.ceil(2 * km / (m.speedKmh * GROUND_SPEED_SCALE / 60) / l.hw + 0.5) + ' bus'; }
        }
        o.onclick = (e) => {
            const d = e.target.dataset;
            if ('back' in d) window.openLiniPoros();
            else if ('pick' in d) pick(l);
            else if ('ok' in d) {
                const S = getRouteStopPathIdx(r), a = S.find(x => x.stopId === l.a);
                if (!a || !S.some(x => x.stopId === l.b && x.idx > a.idx)) { showToast('Pilih halte awal lalu akhir sesuai urutan berangkat.'); return; }
                l.name = l.name || stopOf(l.a).name + ' – ' + stopOf(l.b).name;
                if (!lines().includes(l)) lines().push(l);
                busesOf(l).forEach(b => apply(l, b)); save(); edit(l);
            } else if (d.out) { delete cfgs()[mine.find(b => String(b.id) === d.out).id]; save(); edit(l); }
            else if ('buy' in d || 'res' in d) { const nb = window.porosBus(r, 'buy' in d); if (nb) { apply(l, nb); save(); edit(l); } }
        };
    }
    // alasan bus poros belum keluar (ditampilkan di daftar armada)
    function why(b) {
        const c = cfgs()[b.id], t = gameState.gameMinutes;
        if (!b.route || c.route !== b.route.id) return '⚠️ bus tidak terdaftar di rute induk';
        if (!isWithinOperatingHours(t, b.route.startTime, b.route.endTime)) return '💤 rute induk tutup';
        if (PR.off(b)) return '💤 di luar jam poros (' + (c.hours || '-') + ')';
        if (b.condition < 35) return '🔧 rusak';
        if (b.opState === 'AT_DEPOT') return (gameState.depots || []).length ? '🅿️ di garasi, segera dikeluarkan' : '⚠️ belum ada garasi';
        return '🟢 ' + b.opState;
    }
    // keluarkan paksa bus poros pada jamnya, tanpa menunggu aturan kebutuhan headway rute induk
    const _tick = simulateTick;
    simulateTick = function () {
        const r = _tick.apply(this, arguments);
        lines().forEach(l => busesOf(l).forEach(b => {
            cfgs()[b.id].hours = hoursOf(l);
            const path = b.route && b.route.pathCoords;
            // belum berangkat: nanti di halte awal poros ditahan sesuai headway poros
            if (b.opState !== 'OPERATING') { const c = cfgs()[b.id]; c.wait = true; c.ready = 0; c.leg = 'go'; }
            if (b.opState !== 'AT_DEPOT' || !path || path.length < 2 || !PR.fixed(b) || b.condition < 35) return;
            const dep = (gameState.depots || []).find(d => d.id === b.homeDepotId) || findNearestDepotWithSpace(path[0], false);
            if (!dep) return;
            b.homeDepotId = dep.id; b.pendingRestReason = null; b.opState = 'DISPATCH_TO_START';
            setBusVisibilityInDepot(b, false);
            assignDeadheadRoadPath(b, dep.coords, PK.pos(b, path));
            b.marker.setIcon(buildBusLeafletDivIcon(b, false));
        }));
        return r;
    };
    // tombol menu di tab Jaringan
    setInterval(() => {
        if (document.getElementById('lp-menu')) return;
        const ref = [...document.querySelectorAll('button')].find(b => b.textContent.includes('Daftar Lini'));
        if (!ref) return;
        const b = document.createElement('button'); b.id = 'lp-menu'; b.className = ref.className.replace(/\bactive\b/, ''); b.textContent = '🔁 Lini Poros';
        b.onclick = window.openLiniPoros; ref.after(b);
    }, 1500);
    const _open = window.openLiniDetailModal;
    window.openLiniDetailModal = function (id) {
        const res = _open.apply(this, arguments), body = document.getElementById('lini-modal-body');
        if (body && routeOf(id) && !document.getElementById('lp-info')) {
            migrate();
            const d = document.createElement('div'); d.id = 'lp-info';
            d.innerHTML = summary(id) + '<button style="margin:4px 0">✏️ Edit Poros</button> <button style="margin:4px 0">📊 Asal–Tujuan</button>';
            const bt = d.querySelectorAll('button'); bt[0].onclick = () => {
                closeModal('lini-detail-modal');
                [...document.querySelectorAll('#po-tabs-bar .tab')].find(x => x.textContent.includes('Jaringan'))?.click();
                window.openLiniPoros();
            }; bt[1].onclick = () => window.openOD(routeOf(id).name);
            body.prepend(d);
        }
        return res;
    };
})();
