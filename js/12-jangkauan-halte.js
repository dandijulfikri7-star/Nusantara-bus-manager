/* ===== Fase 1h: Lingkaran jangkauan halte/stasiun =====
   Saat membangun trayek / menambah halte ke trayek / menempel stasiun, tampil:
   - lingkaran jangkauan jalan kaki (halte 600 m, stasiun 800 m)
   - jumlah warga dalam jangkauan + potensi penumpang (rumus yang sama dengan game)
   - jarak dari halte sebelumnya (menurut jalur jalan bila sudah tergambar, selain itu garis lurus)
   Tidak mengubah mekanik game: hanya tampilan. */
(function () {
  'use strict';
  const R_STOP = 600, R_STATION = 800;
  const fmt = n => Math.round(n).toLocaleString('id-ID');
  const fmtM = m => m >= 1000 ? (m / 1000).toFixed(m >= 10000 ? 0 : 1).replace('.', ',') + ' km' : Math.round(m) + ' m';
  let gDraft = null, gMulti = null;
  // mode info: FULL (lengkap) -> MINI (satu baris kecil, transparan) -> OFF (hanya lingkaran). Tersimpan.
  let infoMode = 'FULL';
  try { const m = localStorage.getItem('nt-ntj-mode'); if (['FULL', 'MINI', 'OFF'].includes(m)) infoMode = m; } catch (e) {}
  const MODE_TXT = { FULL: 'ℹ️ Info: Lengkap', MINI: 'ℹ️ Info: Ringkas', OFF: 'ℹ️ Info: Sembunyi' };
  function chip() {
    let c = document.getElementById('ntj-mode-chip');
    if (!c) {
      c = document.createElement('button');
      c.id = 'ntj-mode-chip'; c.type = 'button';
      c.style.cssText = 'position:fixed;left:8px;bottom:128px;z-index:900;display:none;padding:5px 9px;border-radius:14px;border:1px solid #38bdf8;background:rgba(15,23,42,.92);color:#e2e8f0;font:700 10.5px system-ui;box-shadow:0 2px 8px rgba(0,0,0,.5);';
      c.onclick = () => {
        infoMode = infoMode === 'FULL' ? 'MINI' : (infoMode === 'MINI' ? 'OFF' : 'FULL');
        try { localStorage.setItem('nt-ntj-mode', infoMode); } catch (e) {}
        c.innerText = MODE_TXT[infoMode];
        try { if (gameState.isBuildingRoute) renderDraft(); if (gameState.multiAddEdit) renderMulti(); } catch (e) {}
      };
      document.body.appendChild(c);
    }
    c.innerText = MODE_TXT[infoMode];
    return c;
  }
  function chipShow(on) { try { chip().style.display = on ? 'block' : 'none'; } catch (e) {} }

  function grp(which) {
    if (!window.map || !map._gl) return null;
    if (which === 'd') { if (!gDraft) gDraft = L.layerGroup().addTo(map); return gDraft; }
    if (!gMulti) gMulti = L.layerGroup().addTo(map); return gMulti;
  }
  function clearG(which) {
    try { if (which === 'd' && gDraft) gDraft.clearLayers(); if (which === 'm' && gMulti) gMulti.clearLayers(); } catch (e) {}
  }

  // potensi di sekitar titik (rumus sama dengan pembuatan halte di game)
  function stopInfo(coords, r) {
    const c = computeStopCatchment(coords);
    const pop = Math.round(c.density * Math.PI * (r / 1000) * (r / 1000));
    let bonus = 0;
    try { bonus = findNearbyWalkablePOIs(coords).reduce((s, i) => s + i.poi.demandBoost, 0); } catch (e) {}
    const demand = Math.max(10, Math.min(150, Math.round(c.baseDemand + bonus * 0.5)));
    return { pop, dens: c.density, perDay: Math.floor(demand / 900 * 1440 * 0.95), lab: potentialLabel(c.density), area: c.areaName };
  }

  function distChip(d, label) {
    if (d == null) return `<span style="color:#94a3b8;">📏 ${label}: halte pertama</span>`;
    const col = d < 300 ? '#f87171' : d > 1500 ? '#facc15' : '#4ade80';
    const note = d < 300 ? ' • terlalu rapat' : d > 1500 ? ' • jauh' : '';
    return `<span style="color:${col};">📏 ${fmtM(d)} dari ${label}${note}</span>`;
  }

  function labelHtml(inf, dTxt, full) {
    if (infoMode === 'MINI') {
      const plain = String(dTxt || '').replace(/<[^>]*>/g, '').replace('halte sebelumnya', 'sebelumnya').replace('halte terdekat', 'terdekat');
      return `<div class="ntj-lbl" style="opacity:.82;font-size:9px;padding:1px 5px;"><b style="color:${inf.lab.c};">👥${fmt(inf.pop)}</b>` + (full ? ` · 🚶${fmt(inf.perDay)}/hr` : '') + (plain ? ` · ${plain.replace('📏 ', '📏')}` : '') + `</div>`;
    }
    return `<div class="ntj-lbl"><b style="color:${inf.lab.c};">👥 ±${fmt(inf.pop)} warga</b>`
      + (full ? `<br>🚶 potensi ±${fmt(inf.perDay)} pnp/hari<br>${dTxt}` : `<br>${dTxt}`) + `</div>`;
  }

  function drawOne(g, coords, r, inf, dTxt, full, color) {
    L.circle(coords, { radius: r, color: color || '#0284c7', weight: 1.4, dashArray: '5, 5', fillColor: color || '#38bdf8', fillOpacity: 0.10, interactive: false }).addTo(g);
    const top = [coords[0] + r / 111320, coords[1]];
    if (infoMode === 'OFF') return;
    const mini = infoMode === 'MINI';
    L.marker(top, {
      interactive: false, zIndexOffset: 900,
      icon: L.divIcon({ className: '', html: labelHtml(inf, dTxt, full), iconSize: mini ? [200, 16] : [150, full ? 46 : 32], iconAnchor: mini ? [100, 16] : [75, full ? 46 : 32] })
    }).addTo(g);
  }

  // jarak sepanjang jalur yang tergambar untuk tiap halte (urut); null bila jalur belum ada
  function pathStopDistances(nodes) {
    try {
      if (typeof draftPolyline === 'undefined' || !draftPolyline) return null;
      const pts = draftPolyline.getLatLngs();
      if (!pts || pts.length < 3) return null;
      const cum = [0];
      for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i - 1].distanceTo(pts[i]));
      const out = []; let prevIdx = 0;
      for (const n of nodes) {
        let best = -1, bd = Infinity;
        for (let i = prevIdx; i < pts.length; i++) { const d = map.distance([pts[i].lat, pts[i].lng], n.coords); if (d < bd) { bd = d; best = i; } }
        if (best < 0 || bd > 150) return null;
        out.push(cum[best] - cum[prevIdx]); prevIdx = best;
      }
      return out;
    } catch (e) { return null; }
  }

  function renderDraft() {
    clearG('d');
    chipShow(!!(window.gameState && (gameState.isBuildingRoute || gameState.multiAddEdit)));
    if (!window.gameState || !gameState.isBuildingRoute || !window.map) return;
    const nodes = gameState.draftNodes || [];
    const stops = nodes.filter(n => n.type === 'STOP');
    if (!stops.length) return;
    const g = grp('d'); if (!g) return;
    const pd = pathStopDistances(stops);
    const z = map.getZoom();
    stops.forEach((n, i) => {
      const inf = stopInfo(n.coords, R_STOP);
      let d = null;
      if (i > 0) d = pd ? pd[i] : map.distance(stops[i - 1].coords, n.coords);
      const last = i === stops.length - 1;
      if (!last && z < 14) { drawOne(g, n.coords, R_STOP, inf, '', false); return; }
      drawOne(g, n.coords, R_STOP, inf, distChip(d, 'halte sebelumnya'), last || z >= 15);
    });
  }

  function renderMulti() {
    clearG('m');
    chipShow(!!(window.gameState && (gameState.isBuildingRoute || gameState.multiAddEdit)));
    const ma = window.gameState && gameState.multiAddEdit;
    if (!ma || !ma.pending) return;
    const g = grp('m'); if (!g) return;
    const route = (gameState.routes || []).find(r => r.id === ma.routeId);
    const existing = route ? (route.nodes || []).filter(n => n.type === 'STOP').map(n => n.coords) : [];
    const pend = ma.pending.filter(it => it.mode === 'STOP');
    pend.forEach((it, i) => {
      const inf = stopInfo(it.coords, R_STOP);
      const others = existing.concat(pend.slice(0, i).map(p => p.coords));
      let d = null;
      others.forEach(c => { const x = map.distance(c, it.coords); if (d == null || x < d) d = x; });
      drawOne(g, it.coords, R_STOP, inf, distChip(d, 'halte terdekat'), i === pend.length - 1 || map.getZoom() >= 15);
    });
  }

  // dipanggil dari renderPendingStationPreview (02-game-inti.js): baris tambahan di tooltip stasiun
  window.ntjStationHtml = function (st) {
    try {
      const inf = stopInfo(st.coords, R_STATION);
      let near = null;
      [...(gameState.trainStations || []), ...((window.railBlueprint && railBlueprint.stations) || [])].forEach(s => {
        if (s === st || s.id === st.id) return;
        const d = map.distance(s.coords, st.coords);
        if (d > 30 && (!near || d < near.d)) near = { d, s };   // >30 m: abaikan stasiun di titik yang sama (kompleks)
      });
      const dl = near ? distChip(near.d, 'stasiun terdekat (' + near.s.name.replace(/^Stasiun\s+/i, '') + ')') : '<span style="color:#94a3b8;">📏 stasiun pertama</span>';
      return `<br><span style="color:${inf.lab.c};">👥 ±${fmt(inf.pop)} warga dlm ${R_STATION} m • Potensi ${inf.lab.t}</span><br>${dl}`;
    } catch (e) { return ''; }
  };

  function wrap(name, fn) {
    try { const o = window[name]; if (typeof o !== 'function') return; window[name] = fn(o); } catch (e) { console.warn('jangkauan: gagal membungkus', name, e); }
  }
  // redrawDraftMap: gambar lingkaran segera (jarak garis lurus), lalu perbarui setelah jalur jalan tergambar
  wrap('redrawDraftMap', o => async function () {
    const p = o.apply(this, arguments);
    try { renderDraft(); } catch (e) {}
    const r = await p;
    try { renderDraft(); } catch (e) {}
    return r;
  });
  wrap('clearDraftLayers', o => function () { const r = o.apply(this, arguments); clearG('d'); try { chipShow(!!(window.gameState && (gameState.isBuildingRoute || gameState.multiAddEdit))); } catch (e) {} return r; });
  wrap('redrawMultiAddMarkers', o => function () { const r = o.apply(this, arguments); try { renderMulti(); } catch (e) {} return r; });
  wrap('clearMultiAddMarkers', o => function () { const r = o.apply(this, arguments); clearG('m'); try { chipShow(!!(window.gameState && (gameState.isBuildingRoute || gameState.multiAddEdit))); } catch (e) {} return r; });

  // perbarui label saat zoom berubah
  const hook = setInterval(() => {
    if (!window.map || !map._gl) return;
    clearInterval(hook);
    map.on('zoomend', () => { try { if (gameState.isBuildingRoute) renderDraft(); if (gameState.multiAddEdit) renderMulti(); } catch (e) {} });
  }, 600);
})();
