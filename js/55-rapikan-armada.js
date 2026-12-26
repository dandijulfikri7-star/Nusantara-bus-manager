/* Fase 2bj: panel bawah bersama, urutan popup, dan Rapikan Armada (bus) */
(function () {
    'use strict';
    const esc = (t) => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
    const css = document.createElement('style'); css.id = 'lp-css'; css.textContent = '#tab-routes.lp-on>*:not(#lp-view){display:none!important}'; document.head.appendChild(css);
    const showSheet = () => { try { if (panelViewMode === 'DOCK') setPanelViewMode('SPLIT'); } catch (e) { } };
    // info lini & info armada tampil di panel bawah, bukan popup
    const st = document.createElement('style');
    st.textContent = `.modal-overlay.in-panel{position:static!important;inset:auto!important;width:auto!important;height:auto!important;background:none!important;backdrop-filter:none!important;padding:4px!important}
      .modal-overlay.in-panel>*{width:100%!important;max-width:100%!important;max-height:none!important;margin:0!important;box-shadow:none!important}
      .im-on>.panel-content{display:none!important}`;
    document.head.appendChild(st);
    ['lini-detail-modal', 'bus-modal'].forEach(id => {
        const m = document.getElementById(id); if (!m) return;
        let open = false;
        const sync = () => {
            const on = !!m.style.display && m.style.display !== 'none';   // game membuka dengan 'flex'
            if (on === open) return;
            open = on;
            // ditaruh di SAMPING isi tab (bukan di dalamnya) agar tidak terhapus saat daftar digambar ulang
            const host = document.getElementById('tab-routes').parentNode;
            if (on) {
                document.getElementById('lp-view')?.remove();
                document.getElementById('tab-routes').classList.remove('lp-on');
                m.classList.add('in-panel'); host.appendChild(m); host.classList.add('im-on'); showSheet(); m.scrollIntoView({ block: 'nearest' });
            } else if (![...host.querySelectorAll(':scope>.in-panel')].some(x => x.style.display && x.style.display !== 'none')) host.classList.remove('im-on');
        };
        new MutationObserver(sync).observe(m, { attributes: true, attributeFilter: ['class', 'style'] });
    });
    window.panelView = function () {
        try { closeModal('lini-detail-modal'); } catch (e) { }
        if (!document.getElementById('tab-routes').classList.contains('active')) switchTab('routes');
        showSheet();
        document.getElementById('lp-view')?.remove();
        const host = document.getElementById('tab-routes'), o = document.createElement('div');
        o.id = 'lp-view'; o.style.cssText = 'padding:8px;font-size:12px';
        o.remove = () => { Element.prototype.remove.call(o); host.classList.remove('lp-on'); };
        host.appendChild(o); host.classList.add('lp-on'); return o;
    };
    // popup yang dibuka belakangan selalu tampil paling depan
    let z = 20000;
    const shown = new WeakSet();
    const front = (el) => {
        const on = getComputedStyle(el).display !== 'none';
        if (on && !shown.has(el)) { shown.add(el); el.style.zIndex = ++z; } else if (!on) shown.delete(el);
    };
    const watch = new MutationObserver(list => list.forEach(m => front(m.target)));
    document.querySelectorAll('.modal-overlay').forEach(el => watch.observe(el, { attributes: true, attributeFilter: ['class', 'style'] }));

    document.addEventListener('click', (e) => {
        if (e.target.closest('#po-tabs-bar .tab')) document.querySelectorAll('.in-panel').forEach(m => { if (m.style.display !== 'none') closeModal(m.id); });
    }, true);
    const sel = new Set(), f = { route: '', depot: '', model: '', bad: false };
    const routes = () => gameState.routes || [], depots = () => gameState.depots || [];
    const isPoros = (b) => !!(gameState.poros || {})[b.id];
    const regular = (r) => (gameState.buses || []).filter(b => b.route && b.route.id === r.id && !isPoros(b));
    const need = (r) => window.peakNeed(r);
    const excess = (r) => { const n = need(r); return n ? Math.max(0, regular(r).length - Math.ceil(n * 1.2)) : 0; };
    const depName = (id) => (depots().find(d => d.id === id) || {}).name || '-';
    function act(kind, target) {
        const list = (gameState.buses || []).filter(b => sel.has(String(b.id)));
        let ok = 0, fail = 0;
        list.forEach(b => {
            try {
                if (kind === 'sell') { const v = busSellValue(b); removeBusFromWorld(b); gameState.money += v; }
                else if (kind === 'pool') { const id = b.id; storeBusInPool(id); if (gameState.buses.some(x => x.id === id)) throw 0; }
                else if (kind === 'depot') { const d = depots().find(x => String(x.id) === target); if (b.homeDepotId !== d.id) { if (busPoolLoad(d) >= getDepotTypeMeta(d.typeId).capacity) throw 0; b.homeDepotId = d.id; } }
                else {
                    const r = routes().find(x => String(x.id) === target); if (b.route.id === r.id || b.model.category !== r.type) throw 0;
                    const before = gameState.buses.length, price = getEffectiveBusPrice(b.model), money = gameState.money;
                    gameState.money += price; deployBusToRoute(b.model, r, false);
                    if (gameState.buses.length <= before) { gameState.money = money; throw 0; }
                    const n = gameState.buses[gameState.buses.length - 1]; n.code = b.code; n.condition = b.condition;
                    removeBusFromWorld(b);
                }
                if (gameState.poros) delete gameState.poros[b.id];
                ok++;
            } catch (e) { fail++; }
        });
        sel.clear();
        updateHUD(); try { renderRoutesList(); renderFleetList(); renderDepotsList(); refreshAllDepotVisuals(); } catch (e) { }
        try { saveGameToLocalStorage(false); } catch (e) { }
        showToast(`${ok} bus diproses` + (fail ? `, ${fail} ditolak (garasi penuh / jenis tidak cocok)` : ''));
    }
    window.openRapikan = function (confirmKind, target) {
        const o = panelView();
        const all = (gameState.buses || []).filter(b => b.route);
        const list = all.filter(b => (!f.route || String(b.route.id) === f.route) && (!f.depot || String(b.homeDepotId) === f.depot) && (!f.model || b.model.id === f.model) && (!f.bad || b.condition < 60));
        const opt = (k, label, items) => `<select data-f="${k}" style="width:100%;margin-top:4px"><option value="">${label}</option>${items.map(([v, n]) => `<option value="${v}" ${f[k] === String(v) ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
        const chosen = all.filter(b => sel.has(String(b.id)));
        const value = chosen.reduce((n, b) => n + busSellValue(b), 0);
        o.innerHTML = `<button data-x>← Daftar Lini</button> <b>🧹 Rapikan Armada</b>
            <div style="margin:6px 0;max-height:110px;overflow:auto">${routes().filter(r => regular(r).length).map(r => `${esc(r.name)}: punya <b>${regular(r).length}</b>, butuh ${need(r) || '-'}${excess(r) ? ' • <b style="color:#facc15">lebih ' + excess(r) + '</b>' : ''}`).join('<br>')}</div>
            ${opt('route', 'Semua lini', routes().map(r => [r.id, r.name]))}${opt('depot', 'Semua garasi', depots().map(d => [d.id, d.name]))}${opt('model', 'Semua model', [...new Map(all.map(b => [b.model.id, b.model.name]))])}
            <div style="margin:6px 0"><label><input type="checkbox" data-bad ${f.bad ? 'checked' : ''}> Kondisi di bawah 60%</label></div>
            <button data-over>Pilih semua kelebihan</button> <button data-all>Pilih semua tampil</button> <button data-none>Kosongkan</button>
            <div style="max-height:220px;overflow:auto;margin:6px 0">${list.map(b => `<label style="display:block;padding:4px 0;border-bottom:1px solid #1e293b"><input type="checkbox" data-id="${b.id}" ${sel.has(String(b.id)) ? 'checked' : ''}> <b>${esc(b.code)}</b> • ${esc(b.route.name)} • ${esc(depName(b.homeDepotId))} • ${Math.round(b.condition)}%</label>`).join('')}</div>
            <b id="rk-n">${sel.size} dipilih</b>`
            + (confirmKind ? `<div style="border:1px solid #facc15;padding:8px;margin-top:6px">${confirmKind === 'sell' ? `Jual ${chosen.length} bus, dapat ${formatJtOrM(value)}?` : `Proses ${chosen.length} bus?`}<br><button data-go>Ya, lanjutkan</button> <button data-no>Batal</button></div>`
                : `<select id="rk-r" style="width:100%;margin-top:6px">${routes().map(r => `<option value="${r.id}">${esc(r.name)}</option>`).join('')}</select><button data-act="route">Pindah ke lini ini</button>
                <select id="rk-d" style="width:100%;margin-top:6px">${depots().map(d => `<option value="${d.id}">${esc(d.name)}</option>`).join('')}</select><button data-act="depot">Pindah ke garasi ini</button>
                <div style="margin-top:6px"><button data-act="pool">📦 Jadikan cadangan</button> <button data-act="sell">💰 Jual</button></div>`);
        o.onchange = (e) => {
            const t = e.target, d = t.dataset;
            if (d.f) f[d.f] = t.value; else if ('bad' in d) f.bad = t.checked;
            else if (d.id) { t.checked ? sel.add(d.id) : sel.delete(d.id); o.querySelector('#rk-n').textContent = sel.size + ' dipilih'; return; }
            else return;
            window.openRapikan();
        };
        o.onclick = (e) => {
            const d = e.target.dataset;
            if ('x' in d) { o.remove(); return; }
            if ('go' in d) act(confirmKind, target);
            else if (d.act) {
                if (!sel.size) { showToast('Centang bus dulu.'); return; }
                window.openRapikan(d.act, d.act === 'route' ? o.querySelector('#rk-r').value : d.act === 'depot' ? o.querySelector('#rk-d').value : null); return;
            } else if ('all' in d) list.forEach(b => sel.add(String(b.id)));
            else if ('none' in d) sel.clear();
            else if ('over' in d) routes().forEach(r => regular(r).sort((a, b) => (b.opState === 'AT_DEPOT') - (a.opState === 'AT_DEPOT') || a.condition - b.condition).slice(0, excess(r)).forEach(b => sel.add(String(b.id))));
            else if (!('no' in d)) return;
            window.openRapikan();
        };
    };
    setInterval(() => {
        const ref = document.getElementById('lp-menu');
        if (!ref || document.getElementById('rk-menu')) return;
        const b = document.createElement('button'); b.id = 'rk-menu'; b.className = ref.className; b.textContent = '🧹 Rapikan Armada';
        b.onclick = () => window.openRapikan(); ref.after(b);
    }, 1500);
})();
