/* Fase 2ac: lembar info menempel di bawah baris tab (tidak menutupi peta) */
(function () {
    const SHEET_IDS = ['stop-modal', 'bus-modal', 'route-modal', 'lini-detail-modal', 'train-station-modal', 'depot-modal',
        'train-depot-modal', 'airsea-modal', 'sb-modal', 'kartu-modal', 'tx-edit-modal', 'kcn-line-modal', 'integ-modal'];
    const seen = new WeakSet();
    function body() { return document.getElementById('sidebar-body'); }
    function place(m) {
        const b = body(); if (!b) return;
        const r = b.getBoundingClientRect();
        m.style.left = r.left + 'px'; m.style.top = r.top + 'px';
        m.style.width = r.width + 'px'; m.style.height = Math.max(120, r.height) + 'px';
    }
    function sheetOn(m) {
        if (m.classList.contains('dock-sheet')) { place(m); return; }
        const sb = document.getElementById('sidebar');
        if (sb && typeof panelViewMode !== 'undefined' && panelViewMode === 'DOCK' && typeof setPanelViewMode === 'function') {
            try { setPanelViewMode('SPLIT'); } catch (e) { }
        }
        if (sb && sb.classList.contains('collapsed') && typeof toggleSidebar === 'function') { try { toggleSidebar(); } catch (e) { } }
        m.classList.add('dock-sheet');
        place(m);
        const box = m.querySelector('.modal-box');
        if (box) {
            box.querySelectorAll('.modal-header button, .modal-header .close-btn, .modal-close').forEach(x => {
                if (!x.dataset.dk && /^[\s✕×xX❌✖]*$/.test(x.textContent)) { x.dataset.dk = 1; x.textContent = '← Kembali'; x.classList.add('dock-back'); }
            });
            if (!box.querySelector('.dock-back')) {
                const bk = document.createElement('button');
                bk.type = 'button'; bk.className = 'dock-back dock-auto'; bk.textContent = '← Kembali';
                bk.onclick = () => { try { closeModal(m.id); } catch (e) { m.style.display = 'none'; } };
                box.insertBefore(bk, box.firstChild);
            }
        }
    }
    function sheetOff(m) {
        if (!m.classList.contains('dock-sheet')) return;
        m.classList.remove('dock-sheet');
        ['left', 'top', 'width', 'height'].forEach(k => m.style[k] = '');
    }
    function check(m) {
        (m.style.display && m.style.display !== 'none') ? sheetOn(m) : sheetOff(m);
        document.body.classList.toggle('dock-sheet-open', !!document.querySelector('.dock-sheet'));
        requestAnimationFrame(() => { try { window.dockSheetPlace(); } catch (e) { } });
        setTimeout(() => { try { window.dockSheetPlace(); } catch (e) { } }, 250);
    }
    function hook(m) {
        if (!m || seen.has(m) || !m.id || SHEET_IDS.indexOf(m.id) < 0) return;
        seen.add(m);
        new MutationObserver(() => check(m)).observe(m, { attributes: true, attributeFilter: ['style'] });
        check(m);
    }
    function scan() { SHEET_IDS.forEach(id => hook(document.getElementById(id))); }
    function init() {
        scan();
        new MutationObserver(scan).observe(document.body, { childList: true });
        window.addEventListener('resize', () => document.querySelectorAll('.dock-sheet').forEach(place));
        // ketuk tab / chip = tutup lembar (bukan modal-nya yang menutup layar)
        document.addEventListener('click', e => {
            if (!e.target.closest || !e.target.closest('#po-tabs-bar, #sub-bar')) return;
            document.querySelectorAll('.dock-sheet').forEach(m => { try { closeModal(m.id); } catch (er) { m.style.display = 'none'; } });
        }, true);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
    window.dockSheetPlace = () => document.querySelectorAll('.dock-sheet').forEach(place);
})();
