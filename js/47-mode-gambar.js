/* Mode gambar: saat menggambar, ketukan tidak boleh membuka kereta / armada / stasiun / depo. */
(function () {
    'use strict';
    const st = () => { try { return gameState || {}; } catch (e) { return {}; } };
    const road = () => !!(window.JB && window.JB.drawing && window.JB.drawing());
    window.ntDrawingLines = () => !!st().isBuildingRoute || road();
    window.ntPassTap = (inner) => road() && !inner.classList.contains('jb-handle');
    const css = document.createElement('style');
    const off = (mode, sel) => sel.map(s => `body.${mode} ${s}, body.${mode} ${s} *`).join(',') + '{pointer-events:none !important}';
    const veh = ['.bus-map-marker .veh-hit', '.train-map-marker .veh-hit', '.av-marker'];
    const sta = ['.train-station-capsule.veh-hit', '.train-station-label-tag'];
    css.textContent = off('nt-bus-draw', veh.concat(sta)) + off('nt-rail-draw', veh)
        + off('nt-road-draw', veh.concat(sta, ['.lf-marker:not(.jb-handle)']));
    // kotak pembungkus stasiun/kereta lebih besar dari gambarnya: hanya gambar & labelnya yang bisa diketuk
    css.textContent += '.veh-real .train-station-capsule-wrap,.veh-real .bus-top-wrap{pointer-events:none}';
    document.head.appendChild(css);
    function sync() {
        const s = st(), c = document.body.classList;
        c.toggle('nt-bus-draw', !!s.isBuildingRoute);
        c.toggle('nt-rail-draw', !!(s.isRailBuilderActive || s.isBuildingRail));
        c.toggle('nt-road-draw', road());
    }
    setInterval(sync, 250);
    window.ntSyncDrawMode = sync;
})();
