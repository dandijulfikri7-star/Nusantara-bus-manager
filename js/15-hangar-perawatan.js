/* ===== Fase 1n: Hangar di samping tiap Port Pesawat + perawatan kapal di dermaga =====
   - Setiap Port Pesawat (terminal) otomatis punya hangar di sisi timur apron (kapasitas = 2 x gate).
   - Di luar jam operasi rute, pesawat yang sedang parkir di gate masuk hangar (ikon disembunyikan, gate dikosongkan)
     dan keluar lagi saat jam operasi mulai. Hangar penuh -> pesawat tetap di apron, perawatan +25%.
   - Kapal berlabuh di dermaga & dirawat di sana (tanpa tempat khusus).
   - Biaya perawatan harian kapal/pesawat + biaya hangar dipotong dari kas saat ganti hari (lihat 02-game-inti.js). */
(function () {
  'use strict';
  const rp = n => 'Rp ' + Math.round(n).toLocaleString('id-ID');
  const st = () => (window.gameState && gameState.airSea) || null;

  function hangarUsed(ap) {
    const s = st(); if (!s) return 0;
    const stored = (gameState.storedFleet || []).filter(x => (x.kind === 'AIR' || x.kind === 'SEA') && x.depotId === ap.id).length;
    const parked = (s.vehicles || []).filter(v => v.inHangar && v.curHubId === ap.id).length;
    return stored + parked;
  }

  // ---------- gambar hangar ----------
  function hangarCenter(ap) {
    const n = ap.terminal.gates;
    return airSeaPoint(ap.terminal.coords, 90, ((n - 1) / 2) * 0.032 + 0.075);
  }
  function chipHtml(ap) {
    const z = map.getZoom();
    if (z < 13.5) return '<div></div>';
    return `<div class="hub-wrap"><div class="hub-chip air" style="font-size:9.5px;opacity:.95">🛠️ Hangar ${hangarUsed(ap)}/${airportHangarCap(ap)}</div></div>`;
  }
  function addHangar(ap) {
    if (!ap.terminal || !map) return;
    const H = hangarCenter(ap), cap = airportHangarCap(ap);
    const half = Math.min(0.06, 0.018 + 0.006 * cap);
    const a = airSeaPoint(H, 0, half), b = airSeaPoint(H, 180, half);
    const g1 = gateCoordsAt(ap, ap.terminal.gates - 1);
    const add = l => { ap._layers.push(l); airSeaLayers.push(l); return l; };
    add(L.polyline([g1, H], { color: '#4b5563', weight: 12, opacity: 0.92, interactive: false }).addTo(map));
    add(L.polyline([a, b], { color: '#334155', weight: 24, opacity: 0.97, interactive: false }).addTo(map));
    add(L.polyline([a, b], { color: '#94a3b8', weight: 18, opacity: 0.97, interactive: false }).addTo(map));
    add(L.polyline([a, b], { color: '#e2e8f0', weight: 1.6, opacity: 0.85, interactive: false }).addTo(map));
    const mk = L.marker(airSeaPoint(H, 90, 0.02), { interactive: false, zIndexOffset: 515, icon: L.divIcon({ className: '', html: chipHtml(ap), iconSize: [10, 10], iconAnchor: [0, 0] }) }).addTo(map);
    ap._hangarMarker = mk; ap._hgKey = null;
    add(mk);
    try { scaleAirSeaLayerWeights(); } catch (e) {}
  }
  const _draw = drawAirport;
  drawAirport = function (ap) {
    _draw.apply(this, arguments);
    try { addHangar(ap); } catch (e) { console.warn('hangar', e); }
  };
  // airport yang sudah ada di save lama
  try { (st() ? st().airports : []).forEach(ap => { if (ap.terminal) addHangar(ap); }); } catch (e) {}

  setInterval(() => {
    try {
      const s = st(); if (!s || !map) return;
      const zb = map.getZoom() < 13.5 ? 0 : 1;
      s.airports.forEach(ap => {
        if (!ap.terminal || !ap._hangarMarker) return;
        const key = hangarUsed(ap) + '/' + airportHangarCap(ap) + '|' + zb;
        if (ap._hgKey === key) return;
        ap._hgKey = key;
        ap._hangarMarker.setIcon(L.divIcon({ className: '', html: chipHtml(ap), iconSize: [10, 10], iconAnchor: [0, 0] }));
      });
    } catch (e) {}
  }, 1500);

  // ---------- parkir otomatis di luar jam operasi ----------
  function hideMarker(v, hide) { try { if (v.marker && v.marker._el) v.marker._el.style.display = hide ? 'none' : ''; } catch (e) {} }
  function tryPark(v) {
    const hub = hubById(v.curHubId);
    if (!hub || !hub.terminal) return;
    if (hangarUsed(hub) >= airportHangarCap(hub)) { v.hangarFull = true; return; }
    releaseVehicleResources(v);
    v.gateIdx = null;
    v.inHangar = true; v.hangarFull = false;
    hideMarker(v, true);
  }
  function unpark(v) {
    v.inHangar = false; v.hangarFull = false;
    const hub = hubById(v.curHubId);
    if (hub) {
      v.gateIdx = null;
      v.pos = gateCoordsFor(hub, v);
      try { v.marker.setLatLng(v.pos); } catch (e) {}
    }
    v.holdTicks = Math.min(v.holdTicks || 0, 30);
    hideMarker(v, false);
  }

  const _step = stepAirSeaVehicle;
  stepAirSeaVehicle = function (veh, route) {
    try {
      const m = getAirSeaModel(veh.modelId);
      if (m.kind === 'AIR' && veh.marker) {
        if (veh.state === 'DWELL') {
          const within = isWithinOperatingHours(gameState.gameMinutes, route.startTime, route.endTime);
          if (!within && !veh.inHangar) { if (!veh.hangarFull || (veh._hgRetry = ((veh._hgRetry || 0) + 1) % 60) === 0) tryPark(veh); }
          else if (within && veh.inHangar) unpark(veh);
          if (veh.inHangar) { hideMarker(veh, true); return; }
        } else if (veh.inHangar) unpark(veh);
      }
    } catch (e) { console.warn('hangar-step', e); }
    return _step.apply(this, arguments);
  };

  // ---------- status & panel info ----------
  const _status = airSeaVehStatus;
  airSeaVehStatus = function (veh, m, leg) {
    try {
      const hub = hubById(veh.curHubId), nm = hub ? hub.name : '';
      if (veh.inHangar) return `🛠️ Dirawat di hangar • ${nm}`;
      if (veh.state === 'DWELL') {
        const r = st().routes.find(x => x.id === veh.routeId);
        const off = r && !isWithinOperatingHours(gameState.gameMinutes, r.startTime, r.endTime);
        if (off && m.kind === 'SEA') return `⚓ Berlabuh & dirawat di dermaga • ${nm}`;
        if (off && m.kind === 'AIR' && veh.hangarFull) return `Parkir di apron (hangar penuh, rawat +25%) • ${nm}`;
      }
    } catch (e) {}
    return _status.apply(this, arguments);
  };

  const _vehHtml = airSeaVehicleDetailHtml;
  airSeaVehicleDetailHtml = function () {
    const base = _vehHtml.apply(this, arguments);
    try {
      const v = st().vehicles.find(x => x.id === airSeaDetailId); if (!v) return base;
      const m = getAirSeaModel(v.modelId), c = airSeaDailyMaint(m) * getModeConfig().opexMult;
      const where = m.kind === 'AIR' ? 'di hangar bandara (di luar jam operasi)' : 'di dermaga pelabuhan (di luar jam operasi)';
      return base + `<div class="card" style="font-size:11px;margin-top:6px;">🛠️ Perawatan harian: <b>${rp(c)}</b> — dirawat ${where}.</div>`;
    } catch (e) { return base; }
  };

  const _hubHtml = airSeaHubDetailHtml;
  airSeaHubDetailHtml = function () {
    const base = _hubHtml.apply(this, arguments);
    try {
      const h = hubById(airSeaDetailId); if (!h) return base;
      const opex = getModeConfig().opexMult;
      if (h.terminal) {
        const cap = airportHangarCap(h), used = hangarUsed(h);
        const inside = st().vehicles.filter(v => v.inHangar && v.curHubId === h.id).map(v => v.code);
        return base + `<div class="card" style="font-size:11px;margin-top:6px;"><div style="font-weight:800;color:#a78bfa;">🛠️ Hangar Bandara</div>
          <div>Kapasitas: <b>${used}/${cap}</b> pesawat • Biaya hangar: <b>${rp(airportHangarUpkeep(h, opex))}</b>/hari</div>
          <div style="color:#94a3b8;margin-top:2px;">Pesawat yang parkir di luar jam operasi otomatis masuk hangar untuk dirawat. Hangar penuh: pesawat tetap di apron dan biaya rawatnya naik 25%.</div>
          <div style="margin-top:3px;">Di dalam hangar: <b>${inside.length ? inside.join(', ') : '-'}</b></div></div>`;
      }
      const ships = st().vehicles.filter(v => v.curHubId === h.id && v.state === 'DWELL').length;
      return base + `<div class="card" style="font-size:11px;margin-top:6px;"><div style="font-weight:800;color:#38bdf8;">⚓ Perawatan Kapal</div>
        <div>Kapal berlabuh di dermaga & dirawat di sini saat di luar jam operasi (${ships} kapal sandar sekarang).</div></div>`;
    } catch (e) { return base; }
  };
})();
