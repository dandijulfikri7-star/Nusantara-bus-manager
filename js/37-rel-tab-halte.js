/* Fase 2ad: rel tab di kiri (HP) + chip jenis halte melayang di peta */
(function () {
    const LS = 'po_rail_layout';
    function railOn() { try { return localStorage.getItem(LS) !== 'top'; } catch (e) { return true; } }
    function applyRail() {
        document.body.classList.toggle('dock-rail', railOn());
        const b = document.getElementById('btn-rail-layout');
        if (b) b.textContent = railOn() ? '⇄ Atas' : '⇄ Kiri';
        try { window.dockSheetPlace && window.dockSheetPlace(); } catch (e) { }
    }
    window.toggleRailLayout = function () {
        try { localStorage.setItem(LS, railOn() ? 'top' : 'rail'); } catch (e) { }
        applyRail();
    };

    // ---- strip jenis halte di peta ----
    let strip = null, lastSig = '';
    function ensure() {
        if (strip) return strip;
        strip = document.createElement('div');
        strip.id = 'stop-tier-strip';
        document.body.appendChild(strip);
        return strip;
    }
    function tiers() {
        const sel = document.getElementById('new-stop-tier-select'); if (!sel) return null;
        return { sel, opts: [...sel.options].map(o => {
            const t = o.textContent.trim(); const ic = t.split(' ')[0];
            const lv = (t.match(/Lv\.(\d+)/) || [])[1] || (+o.value + 1);
            const cost = ((t.match(/•\s*([^)]*)\)/) || [])[1] || '').replace('Rp ', '');
            return { v: o.value, ic, lv, cost, full: t };
        }) };
    }
    function render() {
        const T = tiers(); if (!T) return;
        const cur = T.sel.value;
        const sig = cur + '|' + T.opts.length;
        if (sig === lastSig && strip.firstChild) return;
        lastSig = sig;
        const c = T.opts.find(o => o.v === cur) || T.opts[0];
        strip.innerHTML = `<div class="sts-title">🏗️ Jenis halte: <b>${c.full.replace(/^\S+\s/, '')}</b></div>` +
            `<div class="sts-row">${T.opts.map(o => `<button type="button" class="sts-chip${o.v === cur ? ' on' : ''}" data-v="${o.v}"><span>${o.ic}</span><small>Lv.${o.lv}</small><small class="c">${o.cost}</small></button>`).join('')}</div>`;
    }
    function pos() {
        const sb = document.getElementById('sidebar');
        const r = sb ? sb.getBoundingClientRect() : null;
        if (window.innerWidth <= 768 && r) strip.style.bottom = (window.innerHeight - r.top + 6) + 'px';
        else strip.style.bottom = '12px';
    }
    function tick() {
        const ban = document.getElementById('route-status-banner');
        const on = ban && ban.classList.contains('active') && !gameState.isBulldozeMode && !gameState.isRailBuilderActive;
        const s = ensure();
        if (!on) { if (s.style.display !== 'none') s.style.display = 'none'; return; }
        if (s.style.display !== 'flex') { s.style.display = 'flex'; lastSig = ''; }
        render(); pos();
    }
    function init() {
        applyRail();
        // tombol tata letak di header panel
        const act = document.querySelector('.sidebar-header-actions');
        if (act && !document.getElementById('btn-rail-layout')) {
            const b = document.createElement('button');
            b.id = 'btn-rail-layout'; b.className = 'secondary'; b.style.cssText = 'padding:3px 7px;font-size:10px;';
            b.title = 'Pindah baris tab: kiri / atas'; b.onclick = window.toggleRailLayout;
            act.insertBefore(b, act.firstChild); applyRail();
        }
        ensure().addEventListener('click', e => {
            const c = e.target.closest('.sts-chip'); if (!c) return;
            const sel = document.getElementById('new-stop-tier-select'); if (!sel) return;
            sel.value = c.dataset.v;
            sel.dispatchEvent(new Event('change', { bubbles: true }));
            lastSig = ''; render();
        });
        strip.style.display = 'none';
        setInterval(() => { try { tick(); } catch (e) { } }, 400);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
