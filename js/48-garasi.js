/* ===========================================================================
   Fase 2aw — Sub-tab "Garasi" + "Armada Saya" versi ringkas + pemindah armada (atur jumlahnya)
   - Armada > 🏢 Garasi : daftar garasi/depo, isi tiap garasi, dan satu kartu "Pindahkan armada"
     (Dari garasi/lini  ->  Ke garasi/lini,  jumlah bebas, bisa dibatalkan).
   - Armada > 🚦 Armada Saya : satu kotak cari + satu baris pilihan kelompok; baris unit ringkas
     (jauh lebih ringan daripada ratusan kartu penuh).
   =========================================================================== */
(function (g) {
    'use strict';
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const rp = (n) => 'Rp ' + Math.round(n).toLocaleString('id-ID');
    const isTrain = () => { try { return hubState.armada.type === 'train'; } catch (e) { return false; } };
    const toast = (m) => { try { showToast(m); } catch (e) { } };
    const css = document.createElement('style');
    css.textContent = `
      .fm-row{display:flex;flex-wrap:wrap;align-items:center;gap:4px 6px;padding:5px 8px;border-top:1px solid #1e293b;font-size:11px}
      .fm-row b{color:#f8fafc}.fm-sub{flex-basis:100%;font-size:9.5px;color:#64748b;margin-top:-2px}
      .fm-row button{padding:3px 7px;font-size:10px;margin:0}
      .gr-grid{display:grid;grid-template-columns:1fr;gap:4px}
      .gr-bar{height:6px;background:#1e293b;border-radius:4px;overflow:hidden;margin-top:4px}.gr-bar>i{display:block;height:100%}
      #tab-garasi label{margin-top:6px}`;
    document.head.appendChild(css);

    // ---------- data ----------
    const mv = { bus: { from: '', to: '', n: 1 }, train: { from: '', to: '', n: 1 } };
    const M = () => mv[isTrain() ? 'train' : 'bus'];
    let lastMove = null;

    function units() { return isTrain() ? (gameState.trains || []) : (gameState.buses || []); }
    const depotIdOf = (u) => u.homeDepotId || '';
    const lineIdOf = (u) => isTrain() ? (u.lineId || '') : (u.route ? u.route.id : '');
    function paxOf(u) { return isTrain() ? (u.onboardPax || 0) : (u.onboardPax || []).reduce((s, p) => s + p.count, 0); }
    function snapshot() {
        const T = isTrain(), us = units(), byDep = new Map(), byLine = new Map(), stored = new Map();
        us.forEach(u => {
            const dk = depotIdOf(u), lk = lineIdOf(u);
            if (!byDep.has(dk)) byDep.set(dk, []); byDep.get(dk).push(u);
            if (!byLine.has(lk)) byLine.set(lk, []); byLine.get(lk).push(u);
        });
        (gameState.storedFleet || []).forEach(s => { if (s.kind === (T ? 'TRAIN' : 'BUS')) stored.set(s.depotId, (stored.get(s.depotId) || 0) + 1); });
        const deps = T
            ? (gameState.trainDepots || []).map(d => ({ id: d.id, name: d.name || 'Depo', cap: d.capacity || 0, icon: '🚉', color: '#a78bfa' }))
            : (gameState.depots || []).map(d => { const m = getDepotTypeMeta(d.typeId); return { id: d.id, name: d.name, cap: m.capacity, icon: m.icon, color: m.color }; });
        const lines = T
            ? (gameState.trainLines || []).map(l => ({ id: l.id, name: l.name, sign: l.signageText || '' }))
            : (gameState.routes || []).map(r => ({ id: r.id, name: r.name, sign: r.signageText || '' }));
        deps.forEach(d => { d.n = (byDep.get(d.id) || []).length; d.load = d.n + (stored.get(d.id) || 0); d.free = Math.max(0, d.cap - d.load); });
        return { T, byDep, byLine, deps, lines };
    }
    function unitsOf(key, S) {
        if (!key) return [];
        const id = key.slice(2);
        return ((key[0] === 'd' ? S.byDep : S.byLine).get(id) || []);
    }
    function pick(list, n) {
        const T = isTrain();
        const rank = (u) => u.opState === 'AT_DEPOT' ? 0 : (paxOf(u) === 0 ? 1 : 2);
        return list.slice().sort((a, b) => rank(a) - rank(b)).slice(0, n);
    }

    // ---------- kartu pemindah ----------
    function moveHtml(S) {
        const m = M(), T = S.T;
        const nm = (x) => (x.sign ? '[' + esc(x.sign) + '] ' : '') + esc(x.name);
        const noDep = (S.byDep.get('') || []).length;
        const fromOpts = `<option value="">— pilih asal —</option>
            <optgroup label="🏢 ${T ? 'Depo' : 'Garasi'}">${S.deps.filter(d => d.n > 0).map(d => `<option value="d:${esc(d.id)}" ${m.from === 'd:' + d.id ? 'selected' : ''}>${esc(d.name)} (${d.n} unit)</option>`).join('')}
                ${noDep ? `<option value="d:" ${m.from === 'd:' ? 'selected' : ''}>Belum punya garasi (${noDep} unit)</option>` : ''}</optgroup>
            <optgroup label="🛣️ Lini / Trayek">${S.lines.filter(l => (S.byLine.get(l.id) || []).length > 0).map(l => `<option value="l:${esc(l.id)}" ${m.from === 'l:' + l.id ? 'selected' : ''}>${nm(l)} (${(S.byLine.get(l.id) || []).length} unit)</option>`).join('')}</optgroup>`;
        const toOpts = `<option value="">— pilih tujuan —</option>
            <optgroup label="🏢 ${T ? 'Depo' : 'Garasi'}">${S.deps.map(d => `<option value="d:${esc(d.id)}" ${m.to === 'd:' + d.id ? 'selected' : ''}>${esc(d.name)} (sisa ${d.free} slot)</option>`).join('')}</optgroup>
            ${T ? '' : `<optgroup label="🛣️ Lini / Trayek">${S.lines.map(l => `<option value="l:${esc(l.id)}" ${m.to === 'l:' + l.id ? 'selected' : ''}>${nm(l)}</option>`).join('')}</optgroup>`}`;
        const src = unitsOf(m.from, S);
        let avail = src.length;
        if (m.to && m.to[0] === 'd') avail = src.filter(u => depotIdOf(u) !== m.to.slice(2)).length;
        else if (m.to && m.to[0] === 'l') avail = src.filter(u => lineIdOf(u) !== m.to.slice(2)).length;
        m.n = Math.max(1, Math.min(m.n || 1, Math.max(1, avail)));
        let cap = '';
        if (m.to && m.to[0] === 'd') { const d = S.deps.find(x => x.id === m.to.slice(2)); if (d) cap = `Muat di tujuan: <b>${d.free}</b> unit`; }
        const undo = lastMove ? `<button class="secondary" style="width:100%;margin-top:6px;" onclick="Garasi.undo()">↩ Batalkan pemindahan terakhir (${lastMove.items.length} unit)</button>` : '';
        return `<div class="card" style="border-color:#38bdf8;background:#131b2e;">
            <h3 style="font-size:13px;color:#38bdf8;">↔ Pindahkan Armada ${T ? 'Kereta' : 'Bus'}</h3>
            <label>Dari</label><select onchange="Garasi.set('from',this.value)">${fromOpts}</select>
            <label>Ke</label><select onchange="Garasi.set('to',this.value)">${toOpts}</select>
            <label>Jumlah unit <span style="color:#94a3b8;font-weight:400;">(bisa dipindah: ${avail}${cap ? ' • ' + cap : ''})</span></label>
            <div style="display:flex;gap:4px;align-items:center;">
                <button class="secondary" style="padding:8px 12px;font-size:15px;margin:0;" onclick="Garasi.step(-1)">−</button>
                <input id="gr-n" type="number" inputmode="numeric" min="1" max="${avail}" value="${m.n}" onchange="Garasi.set('n',this.value)" style="flex:1;min-width:0;text-align:center;margin:0;font-size:15px;">
                <button class="secondary" style="padding:8px 12px;font-size:15px;margin:0;" onclick="Garasi.step(1)">+</button>
                <button class="secondary" style="padding:8px 10px;font-size:11px;margin:0;" onclick="Garasi.step(5)">+5</button>
                <button class="secondary" style="padding:8px 10px;font-size:11px;margin:0;" onclick="Garasi.all()">Semua</button>
            </div>
            <button class="success" style="width:100%;margin-top:8px;padding:9px;" onclick="Garasi.go()" ${avail > 0 && m.from && m.to ? '' : 'disabled'}>➡️ Pindahkan ${avail > 0 && m.from && m.to ? m.n + ' unit' : ''}</button>
            ${undo}
            ${T ? '<div style="font-size:10px;color:#94a3b8;margin-top:6px;">Kereta hanya bisa dipindah antar depo yang tersambung ke rel lininya.</div>' : '<div style="font-size:10px;color:#94a3b8;margin-top:6px;">Yang dipindah lebih dulu: unit yang sedang parkir / tanpa penumpang.</div>'}
        </div>`;
    }

    function listHtml(S) {
        if (!S.deps.length) {
            return `<div class="card"><p style="font-size:11px;color:#94a3b8;text-align:center;padding:8px;">Belum ada ${S.T ? 'depo kereta' : 'garasi'}.</p>
                <button class="warning" style="width:100%;" onclick="buildAction('depot')">🏗️ Bangun ${S.T ? 'Depo' : 'Garasi'}</button></div>`;
        }
        const lname = (id) => { const l = S.lines.find(x => x.id === id); return l ? (l.sign || l.name) : 'Tanpa lini'; };
        const card = (d) => {
            const us = S.byDep.get(d.id) || [];
            const run = us.filter(u => u.opState === 'OPERATING').length;
            const per = new Map(); us.forEach(u => { const k = lineIdOf(u); per.set(k, (per.get(k) || 0) + 1); });
            const top = [...per].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, c]) => `${esc(lname(k))} ×${c}`).join(' • ');
            const pct = d.cap ? Math.min(100, Math.round(d.load / d.cap * 100)) : 0;
            const col = pct >= 100 ? '#ef4444' : (pct >= 85 ? '#facc15' : '#4ade80');
            return `<div class="card" style="border-left:4px solid ${d.color};padding:8px;">
                <div style="display:flex;justify-content:space-between;gap:6px;align-items:center;">
                    <strong style="font-size:11.5px;color:#f8fafc;">${d.icon || '🏢'} ${esc(d.name)}</strong>
                    <span class="badge" style="background:${d.color};color:#fff;">${d.load}/${d.cap}</span></div>
                <div class="gr-bar"><i style="width:${pct}%;background:${col}"></i></div>
                <div style="font-size:10px;color:#94a3b8;margin-top:4px;">${us.length} unit • 🟢 ${run} jalan • 💤 ${us.length - run} parkir${top ? '<br>' + top : ''}</div>
                <div style="display:flex;gap:5px;margin-top:6px;">
                    <button class="secondary" style="flex:1;padding:5px;font-size:10px;margin:0;" onclick="Garasi.pickFrom('d:${esc(d.id)}')" ${us.length ? '' : 'disabled'}>↗ Pindahkan dari sini</button>
                    <button class="secondary" style="flex:1;padding:5px;font-size:10px;margin:0;" onclick="Garasi.pickTo('d:${esc(d.id)}')">↘ Pindahkan ke sini</button>
                </div></div>`;
        };
        const none = (S.byDep.get('') || []);
        let h = S.deps.map(card).join('');
        if (none.length) h += `<div class="card" style="border-left:4px solid #64748b;padding:8px;"><strong style="font-size:11.5px;">❔ Belum punya garasi</strong>
            <div style="font-size:10px;color:#94a3b8;margin-top:3px;">${none.length} unit parkir otomatis di garasi terdekat.</div>
            <button class="secondary" style="width:100%;padding:5px;font-size:10px;margin-top:5px;" onclick="Garasi.pickFrom('d:')">↗ Pindahkan dari sini</button></div>`;
        h += `<button class="secondary" style="width:100%;margin-top:2px;" onclick="buildAction('depot')">🏗️ Bangun ${S.T ? 'depo' : 'garasi'} baru</button>`;
        return h;
    }

    function renderGarasi(onlyList) {
        const el = document.getElementById('tab-garasi'); if (!el) return;
        if (!el.dataset.built) { el.dataset.built = '1'; el.innerHTML = '<div id="gr-move"></div><div id="gr-list" class="gr-grid"></div>'; onlyList = false; }
        const S = snapshot();
        if (!onlyList) document.getElementById('gr-move').innerHTML = moveHtml(S);
        document.getElementById('gr-list').innerHTML = listHtml(S);
    }

    // ---------- eksekusi ----------
    function busToRoute(b, route) {
        if (b.route) b.route.assignedBuses = b.route.assignedBuses.filter(x => x.id !== b.id);
        b.route = route; route.assignedBuses.push(b);
        b.pathIdx = 0; b.direction = 1; b.onboardPax = [];
        try { if (b.marker) b.marker.setLatLng(route.pathCoords[0]); } catch (e) { }
    }
    function afterChange() {
        try { renderDepotsList(); } catch (e) { }
        try { renderRoutesList(); } catch (e) { }
        try { updateHUD(); } catch (e) { }
        try { saveGameToLocalStorage(false); } catch (e) { }
        renderGarasi(false);
        if (document.getElementById('tab-fleet') && document.getElementById('tab-fleet').classList.contains('active')) renderFleetList();
    }
    function go() {
        const m = M(), S = snapshot();
        if (!m.from || !m.to) { toast('Pilih asal dan tujuan dulu.'); return; }
        if (m.from === m.to) { toast('Asal dan tujuan sama.'); return; }
        const items = [];   // untuk batalkan
        let list = pick(unitsOf(m.from, S), 9999), msg = '', skipped = 0, name = '';
        if (m.to[0] === 'd') {
            const dep = S.deps.find(d => d.id === m.to.slice(2)); if (!dep) return;
            name = dep.name;
            list = list.filter(u => depotIdOf(u) !== dep.id);
            if (S.T) {
                const depObj = (gameState.trainDepots || []).find(d => d.id === dep.id);
                const ok = list.filter(u => { try { return trainDepotServesLine(depObj, (gameState.trainLines || []).find(l => l.id === u.lineId)); } catch (e) { return false; } });
                skipped += list.length - ok.length; list = ok;
            }
            list = pick(list, m.n);
            const take = list.slice(0, dep.free); skipped += list.length - take.length;
            take.forEach(u => { items.push({ u, depot: u.homeDepotId || null }); u.homeDepotId = dep.id; });
            msg = `🏢 ${take.length} unit dipindahkan ke ${name}.`;
        } else {
            if (S.T) { toast('Kereta tidak bisa dipindah antar lini.'); return; }
            const route = (gameState.routes || []).find(r => r.id === m.to.slice(2)); if (!route) return;
            name = route.name;
            list = pick(list.filter(u => lineIdOf(u) !== route.id), m.n);
            list.forEach(b => { items.push({ u: b, route: b.route }); busToRoute(b, route); });
            msg = `🛣️ ${list.length} bus dipindahkan ke ${name}.`;
        }
        if (!items.length) { toast(skipped ? `Tidak ada yang bisa dipindah (${skipped} terlewat: tujuan penuh / tidak tersambung).` : 'Tidak ada unit yang perlu dipindah.'); return; }
        lastMove = { items, to: m.to };
        toast(msg + (skipped ? ` ${skipped} unit dilewati (tujuan penuh / tidak tersambung).` : ''));
        m.from = ''; m.n = 1;
        afterChange();
    }
    function undo() {
        if (!lastMove) return;
        lastMove.items.forEach(it => {
            if ('route' in it) { if (it.route) busToRoute(it.u, it.route); } else it.u.homeDepotId = it.depot;
        });
        toast('↩ ' + lastMove.items.length + ' unit dikembalikan.');
        lastMove = null; afterChange();
    }

    g.Garasi = {
        render: renderGarasi,
        set(k, v) { const m = M(); m[k] = k === 'n' ? Math.max(1, parseInt(v, 10) || 1) : v; renderGarasi(false); },
        step(d) { const m = M(); m.n = Math.max(1, (m.n || 1) + d); renderGarasi(false); },
        all() { const m = M(), S = snapshot(); m.n = 9999; renderGarasi(false); void S; },
        pickFrom(k) { M().from = k; M().n = 1; renderGarasi(false); const e = document.getElementById('gr-move'); if (e) e.scrollIntoView({ block: 'start', behavior: 'smooth' }); },
        pickTo(k) { M().to = k; renderGarasi(false); const e = document.getElementById('gr-move'); if (e) e.scrollIntoView({ block: 'start', behavior: 'smooth' }); },
        openMove(from) { M().from = from; M().n = 1; try { openArmada(hubState.armada.type, 'garasi'); } catch (e) { } renderGarasi(false); },
        go, undo
    };
    setInterval(() => { const t = document.getElementById('tab-garasi'); if (t && t.classList.contains('active') && !document.hidden) renderGarasi(true); }, 4000);

    // ---------- Armada Saya (ringkas) ----------
    const LS = 'nt_fm2';
    let fm = { by: 'depo', q: '', bad: false, open: {}, lim: {} };
    try { Object.assign(fm, JSON.parse(localStorage.getItem(LS) || '{}'), { q: '', bad: false, lim: {} }); } catch (e) { }
    const saveFm = () => { try { localStorage.setItem(LS, JSON.stringify({ by: fm.by, open: fm.open })); } catch (e) { } };
    const STEP = 40;

    function fleetItems() {
        const T = isTrain(), grp = hubState.armada.group;
        if (T) {
            const lineOf = (t) => (gameState.trainLines || []).find(x => x.id === t.lineId);
            const depOf = (t) => (gameState.trainDepots || []).find(d => d.id === t.homeDepotId);
            return (gameState.trains || []).filter(t => { const l = lineOf(t), svc = l ? l.serviceType : (t.model && t.model.trainService) || 'KRL'; return grp === 'ALL' || svc === grp; })
                .map(t => { const l = lineOf(t), d = depOf(t); return { u: t, id: t.id, code: t.code || '', model: t.model ? t.model.name : '?', cond: t.condition !== undefined ? t.condition : 100, st: t.opState === 'OPERATING' ? 'run' : 'park', line: l ? '[' + (l.signageText || '') + '] ' + l.name : 'Belum ditugaskan', lineId: t.lineId || '', depot: d ? d.name : 'Tanpa depo', depotId: t.homeDepotId || '' }; });
        }
        return (gameState.buses || []).filter(b => grp === 'ALL' || (b.model && b.model.category) === grp)
            .map(b => {
                const d = (gameState.depots || []).find(x => x.id === b.homeDepotId), r = b.route;
                const st = b.opState === 'OPERATING' ? 'run' : (b.opState === 'DISPATCH_TO_START' ? 'go' : (b.opState === 'RETURNING_TO_DEPOT' ? 'back' : (b.condition < 35 ? 'fix' : 'park')));
                return { u: b, id: b.id, code: b.code || '', model: b.model ? b.model.name : '?', cond: b.condition, st, line: r ? (r.signageText ? '[' + r.signageText + '] ' : '') + r.name : '—', lineId: r ? r.id : '', depot: d ? d.name : 'Tanpa garasi (otomatis)', depotId: b.homeDepotId || '' };
            });
    }
    const ST = { run: ['🟢', 'Jalan'], go: ['🚀', 'Ke rute'], back: ['🏠', 'Pulang'], fix: ['🔧', 'Perawatan'], park: ['💤', 'Parkir'] };

    function ensureFmBar() {
        const list = document.getElementById('fleet-list'); if (!list) return;
        let bar = document.getElementById('fm-bar');
        if (!bar) {
            bar = document.createElement('div'); bar.id = 'fm-bar'; bar.className = 'card'; bar.style.cssText = 'padding:7px 8px;margin-bottom:8px;';
            bar.innerHTML = `<input id="fm-q" type="search" placeholder="🔍 Cari kode, model, lini, atau garasi" style="width:100%;margin:0;font-size:12px;padding:7px 8px;">
                <div id="fm-chips" class="filter-row" style="margin-top:6px;"></div>`;
            list.parentNode.insertBefore(bar, list);
            let tm = 0;
            bar.querySelector('#fm-q').addEventListener('input', (e) => { clearTimeout(tm); tm = setTimeout(() => { fm.q = e.target.value.trim().toLowerCase(); fm.lim = {}; renderFleet(); }, 200); });
        }
        const old = document.getElementById('fg-bar'); if (old) old.remove();
        const T = isTrain();
        const pill = (k, t) => `<span class="pill ${fm.by === k ? 'active' : ''}" onclick="Garasi.by('${k}')">${t}</span>`;
        bar.querySelector('#fm-chips').innerHTML = pill('depo', T ? '🚉 Per Depo' : '🏢 Per Garasi') + pill('line', '🛣️ Per Lini') + pill('model', '🚌 Per Jenis') + pill('all', '☰ Semua')
            + `<span class="pill ${fm.bad ? 'active' : ''}" onclick="Garasi.bad()">🔧 Perlu servis</span>`;
    }

    function renderFleet() {
        const box = document.getElementById('fleet-list'); if (!box) return;
        ensureFmBar();
        const T = isTrain(), body = document.getElementById('sidebar-body'), sc = body ? body.scrollTop : 0;
        let items = fleetItems();
        if (fm.bad) items = items.filter(x => x.cond < 60);
        if (fm.q) items = items.filter(x => (x.code + ' ' + x.model + ' ' + x.line + ' ' + x.depot).toLowerCase().includes(fm.q));
        if (!items.length) { box.innerHTML = `<p style="font-size:11px;color:#64748b;text-align:center;padding:14px;">${fm.q || fm.bad ? 'Tidak ada yang cocok.' : 'Belum ada armada di kelompok ini.'}</p>`; return; }
        const keyOf = (x) => fm.by === 'line' ? ['l:' + x.lineId, x.line] : (fm.by === 'model' ? ['m:' + x.model, x.model] : (fm.by === 'all' ? ['a', 'Semua armada'] : ['d:' + x.depotId, x.depot]));
        const groups = new Map();
        items.forEach(x => { const [k, n] = keyOf(x); let a = groups.get(k); if (!a) groups.set(k, a = { k, n, arr: [] }); a.arr.push(x); });
        const gs = [...groups.values()].sort((a, b) => (/^Tanpa|^Belum|^—/.test(a.n) ? 1 : 0) - (/^Tanpa|^Belum|^—/.test(b.n) ? 1 : 0) || a.n.localeCompare(b.n, 'id', { numeric: true }));
        const T2 = T ? 'T' : 'B';
        const html = [];
        gs.forEach(G => {
            const n = G.arr.length, run = G.arr.filter(x => x.st === 'run').length, avg = Math.round(G.arr.reduce((s, x) => s + x.cond, 0) / n), low = G.arr.filter(x => x.cond < 40).length;
            const fk = T2 + fm.by + G.k, open = fm.q ? true : (fm.by === 'all' ? true : !!fm.open[fk]);
            const col = avg > 60 ? '#4ade80' : (avg > 30 ? '#facc15' : '#ef4444');
            const movable = fm.by === 'depo' || fm.by === 'line';
            html.push(`<div style="border:1px solid #334155;border-radius:10px;background:#0f172a;overflow:hidden;">
                <div style="display:flex;align-items:center;gap:6px;padding:7px 9px;background:#17223d;">
                    <div style="flex:1;min-width:0;cursor:pointer;" onclick="Garasi.fold('${esc(fk)}')">
                        <div style="font-size:12px;font-weight:700;color:#e2e8f0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${open ? '▾' : '▸'} ${esc(G.n)}</div>
                        <div style="font-size:10px;color:#94a3b8;">${n} unit • 🟢 ${run} jalan • kondisi <b style="color:${col};">${avg}%</b>${low ? ' • <span style="color:#f87171;">' + low + ' perlu servis</span>' : ''}</div></div>
                    ${movable ? `<button class="secondary" style="padding:4px 8px;font-size:10px;margin:0;" onclick="Garasi.openMove('${esc(G.k)}')">↔ Pindah</button>` : ''}
                    ${!T ? `<button class="success" style="padding:4px 8px;font-size:10px;margin:0;" onclick="Garasi.serviceGroup('${esc(G.k)}')" ${low || avg < 95 ? '' : 'disabled'}>🛠️</button>` : ''}
                </div>`);
            if (open) {
                const lim = fm.lim[fk] || STEP, show = G.arr.slice().sort((a, b) => a.code.localeCompare(b.code, 'id', { numeric: true })).slice(0, lim);
                show.forEach(x => {
                    const s = ST[x.st] || ST.park, c = x.cond > 60 ? '#4ade80' : (x.cond > 30 ? '#facc15' : '#ef4444');
                    const sub = fm.by === 'depo' ? x.line : (fm.by === 'line' ? x.depot : x.line + ' • ' + x.depot);
                    html.push(`<div class="fm-row"><span title="${s[1]}">${s[0]}</span><b>${esc(x.code)}</b><span style="color:#94a3b8;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(x.model)}</span>
                        <span style="color:${c};font-weight:700;">${Math.floor(x.cond)}%</span>
                        ${T ? `<button class="secondary" onclick="openTrainInspector('${x.id}')">📋</button>`
                            : `<button class="warning" onclick="followBus('${x.id}')">🎥</button><button class="secondary" onclick="openBusInspector('${x.id}')">📋</button><button class="secondary" onclick="serviceSingleBus('${x.id}')" ${x.cond >= 95 ? 'disabled' : ''}>🔧</button>`}
                        <span class="fm-sub">${esc(sub)}</span></div>`);
                });
                if (G.arr.length > lim) html.push(`<div style="padding:6px;text-align:center;border-top:1px solid #1e293b;"><button class="secondary" style="padding:4px 12px;font-size:10px;margin:0;" onclick="Garasi.more('${esc(fk)}')">Tampilkan ${Math.min(STEP, G.arr.length - lim)} lagi (sisa ${G.arr.length - lim})</button></div>`);
            }
            html.push('</div>');
        });
        box.innerHTML = html.join('');
        if (body) body.scrollTop = sc;
    }

    Object.assign(g.Garasi, {
        by(k) { fm.by = k; fm.lim = {}; saveFm(); renderFleet(); ensureFmBar(); },
        bad() { fm.bad = !fm.bad; fm.lim = {}; renderFleet(); },
        fold(k) { fm.open[k] = !fm.open[k]; saveFm(); renderFleet(); },
        more(k) { fm.lim[k] = (fm.lim[k] || STEP) + STEP; renderFleet(); },
        serviceGroup(k) {
            const arr = fleetItems().filter(x => { const [kk] = fm.by === 'line' ? ['l:' + x.lineId] : (fm.by === 'model' ? ['m:' + x.model] : (fm.by === 'all' ? ['a'] : ['d:' + x.depotId])); return kk === k; }).map(x => x.u);
            let cost = 0, cnt = 0; arr.forEach(b => { if (b.condition < 98) { cost += Math.floor((100 - b.condition) * 15000); cnt++; } });
            if (!cnt) { toast('Semua unit di sini sudah prima.'); return; }
            if (!confirm('Servis ' + cnt + ' bus? Biaya ' + rp(cost))) return;
            if (gameState.money < cost) { toast('Kas tidak cukup (butuh ' + rp(cost) + ').'); return; }
            gameState.money -= cost; try { gameState.financeToday.serviceExpense += cost; } catch (e) { }
            arr.forEach(b => { if (b.condition < 98) b.condition = 100; });
            try { updateHUD(); } catch (e) { }
            toast('🛠️ ' + cnt + ' bus diservis (' + rp(cost) + ').'); renderFleet();
        }
    });
    g.renderFleetList = function () { try { renderFleet(); } catch (e) { console.warn('renderFleet', e); } };

    // sembunyikan baris kategori lama di sub-bar saat melihat Armada Saya / Garasi (cari & kelompok sudah ada di panel)
    const origSub = g.renderSubBar;
    // renderSubBar adalah fungsi biasa; patch dilakukan langsung di 02-game-inti.js (lihat chip Garasi)
    void origSub;
})(window);
