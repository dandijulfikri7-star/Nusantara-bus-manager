/* ===========================================================================
   Fase 2aq — Armada Saya dikelompokkan (per Depo / Trayek / Jenis), bisa dilipat & dicari
   Membungkus renderFleetList: kartu bus/kereta yang sudah ada disusun ulang ke dalam grup.
   =========================================================================== */
(function (g) {
    'use strict';
    const LS_MODE = 'nt_fleet_group', LS_FOLD = 'nt_fleet_fold';
    let mode = 'depo', query = '', fold = {};
    try { mode = localStorage.getItem(LS_MODE) || 'depo'; fold = JSON.parse(localStorage.getItem(LS_FOLD) || '{}') || {}; } catch (e) { }
    const save = () => { try { localStorage.setItem(LS_MODE, mode); localStorage.setItem(LS_FOLD, JSON.stringify(fold)); } catch (e) { } };
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const isTrain = () => { try { return hubState.armada.type === 'train'; } catch (e) { return false; } };

    function items() {   // urutan sama dengan kartu yang dibuat renderFleetList asli
        const grp = hubState.armada.group;
        if (isTrain()) {
            const lineOf = (t) => (gameState.trainLines || []).find(x => x.id === t.lineId);
            return (gameState.trains || []).filter(t => {
                const l = lineOf(t), svc = l ? l.serviceType : (t.model && t.model.trainService) || 'KRL';
                return grp === 'ALL' || svc === grp;
            }).map(t => {
                const l = lineOf(t), dep = (gameState.trainDepots || []).find(d => d.id === t.homeDepotId);
                return { v: t, code: t.code || '', cond: t.condition !== undefined ? t.condition : 100, op: t.opState === 'OPERATING',
                    depot: dep ? dep.name : 'Tanpa depo', route: l ? '[' + l.signageText + '] ' + l.name : 'Belum ditugaskan', model: t.model ? t.model.name : '?' };
            });
        }
        return gameState.buses.filter(b => grp === 'ALL' || (b.model && b.model.category) === grp).map(b => {
            const dep = (gameState.depots || []).find(d => d.id === b.homeDepotId);
            return { v: b, code: b.code || '', cond: b.condition, op: b.opState === 'OPERATING',
                depot: dep ? dep.name : 'Tanpa pangkalan (otomatis)', route: b.route ? b.route.name : '—', model: b.model ? b.model.name : '?' };
        });
    }

    function ensureBar() {
        const tab = document.getElementById('tab-fleet'), list = document.getElementById('fleet-list');
        if (!tab || !list) return;
        let bar = document.getElementById('fg-bar');
        if (!bar) {
            bar = document.createElement('div'); bar.id = 'fg-bar'; bar.className = 'card';
            bar.style.cssText = 'padding:6px 8px;margin-bottom:8px;';
            list.parentNode.insertBefore(bar, list);
        }
        const chip = (m, t) => `<button class="${mode === m ? '' : 'secondary'}" style="padding:3px 8px;font-size:10px;" onclick="FleetGroup.setMode('${m}')">${t}</button>`;
        const focused = document.activeElement && document.activeElement.id === 'fg-q';
        if (!bar.dataset.built) {
            bar.dataset.built = '1';
            bar.innerHTML = `<div style="font-size:10px;color:#94a3b8;margin-bottom:4px;">Kelompokkan armada menurut:</div>
              <div id="fg-chips" style="display:flex;flex-wrap:wrap;gap:4px;"></div>
              <div style="display:flex;gap:4px;margin-top:5px;">
                <input id="fg-q" type="search" placeholder="🔍 Cari kode / model / trayek…" style="flex:1;min-width:0;font-size:11px;padding:4px 6px;">
                <button class="secondary" style="padding:3px 8px;font-size:10px;" onclick="FleetGroup.foldAll(true)">▾ Ciutkan</button>
                <button class="secondary" style="padding:3px 8px;font-size:10px;" onclick="FleetGroup.foldAll(false)">▸ Buka</button></div>`;
            bar.querySelector('#fg-q').addEventListener('input', (e) => { query = e.target.value.trim().toLowerCase(); renderFleetList(); });
        }
        bar.querySelector('#fg-chips').innerHTML = chip('depo', '🏢 Depo / Pool') + chip('trayek', '🛣️ Trayek / Lini') + chip('model', '🚌 Jenis') + chip('none', '☰ Tanpa grup');
        void focused;
    }

    function render() {
        const container = document.getElementById('fleet-list');
        if (!container) return;
        ensureBar();
        if (mode === 'none' && !query) return;
        const list = items(), cards = Array.from(container.children);
        if (!list.length || cards.length !== list.length) return;      // keadaan tak terduga: biarkan tampilan asli
        const groups = new Map();
        list.forEach((it, i) => {
            if (query && !(it.code + ' ' + it.model + ' ' + it.route + ' ' + it.depot).toLowerCase().includes(query)) return;
            const key = mode === 'trayek' ? it.route : (mode === 'model' ? it.model : (mode === 'none' ? 'Hasil pencarian' : it.depot));
            let a = groups.get(key); if (!a) groups.set(key, a = []);
            a.push({ it, card: cards[i] });
        });
        container.innerHTML = '';
        if (!groups.size) { container.innerHTML = '<p style="font-size:11px;color:#64748b;text-align:center;padding:14px;">Tidak ada yang cocok.</p>'; return; }
        const names = [...groups.keys()].sort((a, b) => (/^Tanpa|^Belum/.test(a) ? 1 : 0) - (/^Tanpa|^Belum/.test(b) ? 1 : 0) || a.localeCompare(b, 'id'));
        const depots = isTrain() ? [] : (gameState.depots || []);
        names.forEach(name => {
            const arr = groups.get(name);
            arr.sort((x, y) => (mode === 'depo' ? x.it.route.localeCompare(y.it.route, 'id') : x.it.depot.localeCompare(y.it.depot, 'id')) || x.it.code.localeCompare(y.it.code, 'id', { numeric: true }));
            const n = arr.length, avg = Math.round(arr.reduce((s, x) => s + x.it.cond, 0) / n), run = arr.filter(x => x.it.op).length, low = arr.filter(x => x.it.cond < 40).length;
            const fk = (isTrain() ? 'T|' : 'B|') + mode + '|' + name, folded = !!fold[fk] && !query;
            const sec = document.createElement('div');
            sec.style.cssText = 'border:1px solid #334155;border-radius:10px;background:#0f172a;overflow:hidden;';
            const head = document.createElement('div');
            head.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:6px;padding:7px 9px;cursor:pointer;background:#17223d;';
            const col = avg > 60 ? '#4ade80' : (avg > 30 ? '#facc15' : '#ef4444');
            head.innerHTML = `<div style="min-width:0;"><div style="font-size:12px;font-weight:700;color:#e2e8f0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${folded ? '▸' : '▾'} ${esc(name)}</div>
                <div style="font-size:10px;color:#94a3b8;">${n} unit • 🟢 ${run} jalan • kondisi rata-rata <b style="color:${col};">${avg}%</b>${low ? ' • <span style="color:#f87171;">' + low + ' perlu servis</span>' : ''}</div></div>`;
            head.onclick = () => { fold[fk] = !fold[fk]; save(); render(); };
            sec.appendChild(head);
            if (!folded) {
                const tools = document.createElement('div');
                tools.style.cssText = 'display:flex;flex-wrap:wrap;gap:4px;padding:5px 9px;border-bottom:1px solid #1e293b;';
                if (!isTrain()) {
                    const sv = document.createElement('button'); sv.className = 'success'; sv.style.cssText = 'padding:3px 8px;font-size:10px;';
                    sv.textContent = '🛠️ Servis grup'; sv.onclick = () => serviceGroup(arr.map(x => x.it.v)); tools.appendChild(sv);
                    if (depots.length) {
                        const sel = document.createElement('select'); sel.style.cssText = 'font-size:10px;padding:2px 4px;max-width:150px;';
                        sel.innerHTML = '<option value="">📦 Pindahkan semua ke…</option>' + depots.map(d => `<option value="${esc(d.id)}">${esc(d.name)}</option>`).join('');
                        sel.onchange = () => { if (sel.value) moveGroup(arr.map(x => x.it.v), sel.value); };
                        tools.appendChild(sel);
                    }
                }
                if (tools.children.length) sec.appendChild(tools);
                const body = document.createElement('div');
                body.style.cssText = 'display:flex;flex-direction:column;gap:6px;padding:6px;';
                arr.forEach(x => body.appendChild(x.card));
                sec.appendChild(body);
            }
            container.appendChild(sec);
        });
    }

    function serviceGroup(buses) {
        let cost = 0, cnt = 0;
        buses.forEach(b => { if (b.condition < 98) { cost += Math.floor((100 - b.condition) * 15000); cnt++; } });
        if (!cnt) { showToast('Semua armada di grup ini sudah prima.'); return; }
        if (!confirm('Servis ' + cnt + ' bus di grup ini? Biaya Rp ' + cost.toLocaleString('id-ID'))) return;
        if (gameState.money < cost) { showToast('Kas tidak cukup untuk servis grup (butuh Rp ' + cost.toLocaleString('id-ID') + ')!'); return; }
        gameState.money -= cost;
        try { gameState.financeToday.serviceExpense += cost; } catch (e) { }
        buses.forEach(b => { if (b.condition < 98) b.condition = 100; });
        try { updateHUD(); } catch (e) { }
        showToast('🛠️ ' + cnt + ' bus diservis (Rp ' + cost.toLocaleString('id-ID') + ').');
        renderFleetList();
    }
    function moveGroup(buses, depotId) {
        const d = (gameState.depots || []).find(x => x.id === depotId); if (!d) return;
        if (!confirm('Pindahkan ' + buses.length + ' bus ke ' + d.name + '?')) { renderFleetList(); return; }
        buses.forEach(b => { b.homeDepotId = depotId; });
        try { renderDepotsList(); } catch (e) { }
        showToast('🏢 ' + buses.length + ' bus dipindahkan ke ' + d.name + '.');
        renderFleetList();
    }

    function install() {
        if (typeof g.renderFleetList !== 'function' || g.renderFleetList._fg) return;
        const orig = g.renderFleetList;
        const w = function () {
            const r = orig.apply(this, arguments);
            try { render(); } catch (e) { console.warn('FleetGroup', e); }
            return r;
        };
        w._fg = true; g.renderFleetList = w;
    }
    install();
    g.FleetGroup = {
        setMode(m) { mode = m; save(); renderFleetList(); },
        foldAll(f) {
            const container = document.getElementById('fleet-list');
            const keys = []; (container ? container.children : []).length;
            const grp = new Set(items().map(it => mode === 'trayek' ? it.route : (mode === 'model' ? it.model : it.depot)));
            grp.forEach(n => { fold[(isTrain() ? 'T|' : 'B|') + mode + '|' + n] = f; });
            save(); renderFleetList(); void keys;
        },
        render
    };
})(window);
