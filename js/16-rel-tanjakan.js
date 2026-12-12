/* ===== Fase 1p: Tanjakan/Turunan Rel, Rel Atas/Bawah, Elevasi saat membuat Lini =====
   - Rel baru yang menempel ke ujung rel BEDA elevasi otomatis menyatu & dibaca sebagai tanjakan/turunan
     (350 m per level, biaya +20%, kecepatan kereta 70%, simbol ▲ + teks selisih level).
   - Tombol "🌉 Atas/Bawah": rel baru tidak menempel/menyatu ke rel elevasi lain (jalur di atas/bawah rel lain).
   - Saat membuat lini: bar elevasi (tampilkan elevasi tertentu, sisanya redup & tidak bisa disentuh),
     lencana elevasi pada label stasiun, dan pilihan bila dua stasiun beda elevasi bertumpuk. */
(function () {
  'use strict';
  const RAMP_M_PER_LEVEL = 350, RAMP_COST_MULT = 1.2, RAMP_SPEED = 0.7;
  const ELEV_COL = { '2': '#f472b6', '1': '#fb923c', '0': '#4ade80', '-1': '#38bdf8', '-2': '#a78bfa' };
  const lbl = e => (e > 0 ? '+' + e : String(e));
  const mixHex = (a, b, t) => {
    const pa = [1, 3, 5].map(i => parseInt(a.substr(i, 2), 16)), pb = [1, 3, 5].map(i => parseInt(b.substr(i, 2), 16));
    return '#' + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('');
  };

  // ---------- geometri ----------
  function rampSlice(coords, side, lenM) {
    const c = side === 1 ? coords.slice().reverse() : coords;
    const out = [c[0]]; let acc = 0;
    for (let i = 1; i < c.length; i++) {
      const d = map.distance(c[i - 1], c[i]);
      if (acc + d >= lenM) {
        const f = d > 0 ? (lenM - acc) / d : 0;
        out.push([c[i - 1][0] + (c[i][0] - c[i - 1][0]) * f, c[i - 1][1] + (c[i][1] - c[i - 1][1]) * f]);
        return out;
      }
      out.push(c[i]); acc += d;
    }
    return out;
  }
  function bearingDeg(a, b) {
    const dy = b[0] - a[0], dx = (b[1] - a[1]) * Math.cos(a[0] * Math.PI / 180);
    return (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360;
  }
  // pecah polyline menjadi n potongan sama panjang (titik antara disisipkan) agar gradasi warna halus
  function chunks(pts, n) {
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + map.distance(pts[i - 1], pts[i]));
    const total = cum[cum.length - 1];
    if (total <= 0) return [pts];
    const at = d => {
      for (let i = 1; i < pts.length; i++) {
        if (d <= cum[i] || i === pts.length - 1) {
          const seg = cum[i] - cum[i - 1], f = seg > 0 ? Math.max(0, Math.min(1, (d - cum[i - 1]) / seg)) : 0;
          return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f, i];
        }
      }
      return [pts[0][0], pts[0][1], 1];
    };
    const out = [];
    for (let k = 0; k < n; k++) {
      const d0 = total * k / n, d1 = total * (k + 1) / n;
      const p0 = at(d0), p1 = at(d1);
      const part = [[p0[0], p0[1]]];
      for (let i = 1; i < pts.length; i++) if (cum[i] > d0 && cum[i] < d1) part.push(pts[i]);
      part.push([p1[0], p1[1]]);
      out.push(part);
    }
    return out;
  }

  // ---------- gambar tanjakan: gradasi warna + simbol ▲ + selisih level ----------
  const rampMarkers = [];
  window.drawRampOverlay = function (obj, sink) {
    if (!map || !obj || !obj.ramps || !obj.ramps.length || !obj.coords) return;
    const add = l => { if (Array.isArray(sink)) { l.addTo(map); sink.push(l); } else l.addTo(sink); };
    obj.ramps.forEach(r => {
      const pts = rampSlice(obj.coords, r.side, r.lenM);
      if (pts.length < 2) return;
      const cf = ELEV_COL[String(r.from)] || '#94a3b8', ct = ELEV_COL[String(r.to)] || '#94a3b8';
      const parts = chunks(pts, 8);
      parts.forEach((sg, i) => add(L.polyline(sg, { color: mixHex(cf, ct, (i + 0.5) / parts.length), weight: 3.4, opacity: 0.97, interactive: false })));
      // simbol di tengah ruas, menunjuk ke sisi yang lebih tinggi
      const mid = pts[Math.floor(pts.length / 2)];
      const hiIsEnd = r.to > r.from;
      const a = hiIsEnd ? pts[Math.max(0, Math.floor(pts.length / 2) - 1)] : pts[Math.min(pts.length - 1, Math.floor(pts.length / 2) + 1)];
      const b = hiIsEnd ? pts[Math.min(pts.length - 1, Math.floor(pts.length / 2) + 1)] : pts[Math.max(0, Math.floor(pts.length / 2) - 1)];
      const brg = Math.round(bearingDeg(a, b));
      const hi = hiIsEnd ? r.to : r.from, col = ELEV_COL[String(hi)] || '#e2e8f0';
      const html = `<div class="ramp-badge" style="transform:translate(-50%,-50%);display:flex;align-items:center;gap:2px;pointer-events:none;white-space:nowrap;">
          <svg width="12" height="12" viewBox="0 0 12 12" style="transform:rotate(${brg}deg);overflow:visible"><polygon points="6,0.5 11.5,11 0.5,11" fill="${col}" stroke="#0b1220" stroke-width="1.3" stroke-linejoin="round"/></svg>
          <span style="font:800 8.5px system-ui;color:#fff;text-shadow:0 0 3px #000,0 0 3px #000;">${lbl(r.from)}→${lbl(r.to)}</span></div>`;
      const mk = L.marker(mid, { interactive: false, zIndexOffset: 540, icon: L.divIcon({ className: '', html, iconSize: [1, 1], iconAnchor: [0, 0] }) });
      add(mk);
      rampMarkers.push(mk);
    });
  };
  setInterval(() => {
    try {
      if (!map || !rampMarkers.length) return;
      const show = map.getZoom() >= 14;
      for (let i = rampMarkers.length - 1; i >= 0; i--) {
        const m = rampMarkers[i];
        if (!m._map) { rampMarkers.splice(i, 1); continue; }
        if (m._el) m._el.style.display = show ? '' : 'none';
      }
    } catch (e) {}
  }, 800);

  // ---------- zona tanjakan: perlambatan kereta & larangan stasiun ----------
  let zoneSet = new Set(), zoneSig = '', zoneAt = 0;
  const zk = p => Math.floor(p[0] / 0.0002) + '_' + Math.floor(p[1] / 0.0002);
  function buildZone(force) {
    const now = Date.now();
    if (!force && now - zoneAt < 1000) return;
    zoneAt = now;
    const bpSegs = (typeof railBlueprint !== 'undefined' && railBlueprint && railBlueprint.segments) || [];
    const tracks = [...(gameState.railTracks || []), ...bpSegs];
    let sig = tracks.length + ':' + bpSegs.length;
    tracks.forEach(t => { sig += (t.coords ? t.coords.length : 0) + (t.ramps ? 'r' + t.ramps.length : ''); });
    if (sig === zoneSig) return;
    zoneSig = sig; zoneSet = new Set();
    tracks.forEach(t => {
      if (!t.ramps || !t.coords) return;
      t.ramps.forEach(r => {
        const pts = rampSlice(t.coords, r.side, r.lenM);
        for (let i = 1; i < pts.length; i++) {
          const d = map.distance(pts[i - 1], pts[i]), n = Math.max(1, Math.ceil(d / 12));
          for (let k = 0; k <= n; k++) {
            const f = k / n;
            zoneSet.add(zk([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f]));
          }
        }
      });
    });
  }
  window.rampSpeedMultAt = function (p) {
    if (!p || !map) return 1;
    buildZone(false);
    return zoneSet.size && zoneSet.has(zk(p)) ? RAMP_SPEED : 1;
  };
  window.isOnRampZone = function (p) {
    if (!p || !map) return false;
    buildZone(true);
    if (!zoneSet.size) return false;
    const cx = Math.floor(p[0] / 0.0002), cy = Math.floor(p[1] / 0.0002);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if (zoneSet.has((cx + dx) + '_' + (cy + dy))) return true;
    return false;
  };

  // ---------- Rel Atas/Bawah ----------
  window.toggleRailOverpass = function () {
    gameState.railOverpass = !gameState.railOverpass;
    showToast(gameState.railOverpass
      ? '🌉 Rel Atas/Bawah AKTIF: rel baru tidak menyatu dengan rel elevasi lain (jalur di atas/bawah rel yang ada).'
      : '🔗 Rel Atas/Bawah mati: rel yang menempel ke ujung rel beda elevasi otomatis jadi tanjakan/turunan.');
    refreshOverpassBtn();
    try { refreshRailEndpointDots(); } catch (e) {}
  };
  function refreshOverpassBtn() {
    const b = document.getElementById('rail-overpass-btn'); if (!b) return;
    b.classList.toggle('on', !!gameState.railOverpass);
    b.innerText = '🌉 Atas/Bawah: ' + (gameState.railOverpass ? 'ON' : 'OFF');
  }
  const _eye = refreshRailEyeBar;
  refreshRailEyeBar = function () { const r = _eye.apply(this, arguments); refreshOverpassBtn(); return r; };

  // ---------- deteksi & pembuatan tanjakan saat rel dikonfirmasi ----------
  function joinElevationAt(pt, elev, rt) {
    const tracks = [...(gameState.railTracks || []), ...((railBlueprint && railBlueprint.segments) || [])];
    let best = null, bd = 6.5, sameHere = false;
    tracks.forEach(t => {
      if ((t.railType || 'KA') !== rt || !t.coords || t.coords.length < 2) return;
      const e = Number(t.elevation || 0);
      [t.coords[0], t.coords[t.coords.length - 1]].forEach(q => {
        const d = map.distance(pt, q);
        if (d > 6.5) return;
        if (e === elev) sameHere = true;
        else if (!t.over && d < bd) { bd = d; best = e; }
      });
    });
    return sameHere ? null : best;
  }
  const _commit = commitActiveRailStroke;
  commitActiveRailStroke = function () {
    const over = !!gameState.railOverpass;
    let ramps = [];
    try {
      const sc = activeRailStrokeCoords;
      if (sc && sc.length >= 2 && !over) {
        const elev = Number(gameState.railElevation || 0), rt = gameState.railBuildType || 'KA';
        [[0, sc[0]], [1, sc[sc.length - 1]]].forEach(([side, pt]) => {
          const e2 = joinElevationAt(pt, elev, rt);
          if (e2 !== null) ramps.push({ side, from: e2, to: elev, lenM: RAMP_M_PER_LEVEL * Math.abs(elev - e2) });
        });
        if (ramps.length) {
          const totalM = computePolylineDistanceKm(sc) * 1000;
          const need = ramps.reduce((a, r) => a + r.lenM, 0);
          if (totalM < need) {
            showToast(`⛰️ Rel terlalu pendek untuk tanjakan ${ramps.map(r => lbl(r.from) + '→' + lbl(r.to)).join(' & ')}: minimal ${Math.ceil(need)} m (sekarang ${Math.round(totalM)} m). Perpanjang rel lalu konfirmasi lagi.`);
            return;
          }
        }
      }
    } catch (e) { console.warn('ramp-detect', e); ramps = []; }
    const before = railBlueprint.segments.length;
    const res = _commit.apply(this, arguments);
    try {
      if (railBlueprint.segments.length === before + 1) {
        const seg = railBlueprint.segments[before];
        if (over) seg.over = true;
        if (ramps.length) {
          seg.ramps = ramps;
          const elev = Number(seg.elevation || 0), base = getEffectiveElevBaseCostPerKm(elev);
          const mult = getRailType(seg.railType).costMult * getRailLaneCfg(seg.lanes || 1).costMult;
          let delta = 0;
          ramps.forEach(r => {
            const avg = (base + getEffectiveElevBaseCostPerKm(r.from)) / 2;
            delta += (r.lenM / 1000) * (avg * RAMP_COST_MULT - base) * mult;
          });
          seg.cost = Math.round(seg.cost + Math.max(0, delta));
          renderRailBlueprintLayers();
          try { updateRailBlueprintUI(); } catch (e) {}
          showToast(`⛰️ Tanjakan/turunan otomatis: ${ramps.map(r => `${lbl(r.from)}→${lbl(r.to)} (${r.lenM} m)`).join(', ')} • biaya ruas tanjakan menyesuaikan • kereta melambat 70% di sana.`);
        } else if (over) {
          showToast('🌉 Jalur Atas/Bawah ditambahkan (tidak menyatu dengan rel elevasi lain).');
        }
      }
    } catch (e) { console.warn('ramp-apply', e); }
    return res;
  };

  // ---------- elevasi saat membuat lini ----------
  const lineOn = () => (gameState.lineElevOn || (gameState.lineElevOn = []));
  window.lineElevOK = function (e) {
    if (!gameState.isBuildingRail) return true;
    const a = lineOn();
    return !a.length || a.includes(Number(e || 0));
  };
  function refreshLineBar() {
    const a = lineOn();
    document.querySelectorAll('#line-elev-bar .rail-eye-chip').forEach(b => {
      const k = b.dataset.lel;
      b.classList.toggle('on', k === 'all' ? a.length === 0 : a.includes(Number(k)));
      if (k !== 'all') b.classList.toggle('mode', a.includes(Number(k)));
    });
  }
  window.applyLineElevDim = function () {
    try {
      if (!map) return;
      const active = !!gameState.isBuildingRail && lineOn().length > 0;
      (gameState.railTracks || []).forEach(tk => {
        const ok = !active || lineElevOK(tk.elevation);
        (tk.layers || []).forEach(l => {
          try {
            if (!l.setStyle || !l.options) return;
            if (l.options._op0 === undefined) l.options._op0 = l.options.opacity === undefined ? 1 : l.options.opacity;
            l.setStyle({ opacity: ok ? l.options._op0 : l.options._op0 * 0.16 });
          } catch (e) {}
        });
      });
      (gameState.trainStations || []).forEach(st => {
        const el = st.marker && st.marker._el; if (!el) return;
        const ok = !active || lineElevOK(st.elevation);
        el.style.opacity = ok ? '' : '0.22';
        el.style.pointerEvents = ok ? '' : 'none';
      });
    } catch (e) { console.warn('lineElevDim', e); }
    refreshLineBar();
  };
  window.toggleLineElev = function (e) {
    e = Number(e);
    const a = lineOn(), i = a.indexOf(e);
    if (i >= 0) a.splice(i, 1); else a.push(e);
    applyLineElevDim();
  };
  window.clearLineElev = function () { gameState.lineElevOn = []; applyLineElevDim(); };

  // pilihan bila beberapa stasiun beda elevasi bertumpuk
  window.lineStationChooser = function (stations, cb) {
    const old = document.getElementById('line-elev-chooser'); if (old) old.remove();
    const box = document.createElement('div');
    box.id = 'line-elev-chooser';
    box.style.cssText = 'position:fixed;left:50%;bottom:90px;transform:translateX(-50%);z-index:99999;background:#0f172a;border:1px solid #38bdf8;border-radius:10px;padding:8px 10px;max-width:92vw;box-shadow:0 6px 24px rgba(0,0,0,.6);';
    box.innerHTML = '<div style="font:700 11px system-ui;color:#e2e8f0;margin-bottom:5px;">Ada beberapa stasiun di titik ini. Pilih elevasinya:</div>';
    const row = document.createElement('div'); row.style.cssText = 'display:flex;flex-wrap:wrap;gap:5px;';
    stations.slice().sort((a, b) => Number(b.elevation || 0) - Number(a.elevation || 0)).forEach(s => {
      const e = Number(s.elevation || 0), btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'secondary';
      btn.style.cssText = `font-size:10.5px;padding:5px 8px;border:1px solid ${ELEV_COL[String(e)] || '#475569'};`;
      btn.innerText = `Lv ${lbl(e)} • ${String(s.name || '').replace(/^Stasiun\s+/i, '')}`;
      btn.onclick = () => { box.remove(); cb(s); };
      row.appendChild(btn);
    });
    const x = document.createElement('button'); x.type = 'button'; x.className = 'danger'; x.style.cssText = 'font-size:10.5px;padding:5px 8px;'; x.innerText = '✖'; x.onclick = () => box.remove();
    row.appendChild(x); box.appendChild(row); document.body.appendChild(box);
  };

  // lencana elevasi pada label stasiun
  const _icon = buildTrainStationDivIcon;
  buildTrainStationDivIcon = function (station, zoom) {
    const ic = _icon.apply(this, arguments);
    try {
      const e = Number(station.elevation || 0);
      const modeOn = !!(gameState.isRailBuilderActive || gameState.isBuildingRail);
      if (ic && ic.options && ic.options.html && (e !== 0 || modeOn) && (zoom === undefined || zoom >= 14)) {
        const col = ELEV_COL[String(e)] || '#e2e8f0';
        ic.options.html = ic.options.html.replace(/(<div class="train-station-label-tag[^>]*>)/, `$1<b style="color:${col};text-shadow:0 0 2px #000;">${lbl(e)}</b> `);
      }
    } catch (er) {}
    return ic;
  };
  function refreshStationIcons() {
    try { (gameState.trainStations || []).forEach(st => { if (st.marker) st.marker.setIcon(buildTrainStationDivIcon(st, map.getZoom(), false)); }); } catch (e) {}
  }

  // gambar ulang rel -> pertahankan redup
  const _drawBuilt = drawBuiltRailTrackOnMap;
  drawBuiltRailTrackOnMap = function () {
    const r = _drawBuilt.apply(this, arguments);
    try { if (gameState.isBuildingRail && lineOn().length) applyLineElevDim(); } catch (e) {}
    return r;
  };

  // perubahan mode -> segarkan lencana & redup
  function afterMode() { setTimeout(() => { if (!gameState.isBuildingRail) gameState.lineElevOn = []; refreshStationIcons(); applyLineElevDim(); refreshOverpassBtn(); }, 0); }
  const _s1 = startCreatingTrainLineFromStations;
  startCreatingTrainLineFromStations = function () { const r = _s1.apply(this, arguments); afterMode(); return r; };
  const _s2 = cancelTrainLineDraft;
  cancelTrainLineDraft = function () { const r = _s2.apply(this, arguments); afterMode(); return r; };
  const _s3 = finishTrainLine;
  finishTrainLine = function () { const r = _s3.apply(this, arguments); afterMode(); return r; };
  const _s4 = toggleRailBuilderMode;
  toggleRailBuilderMode = function () { const r = _s4.apply(this, arguments); afterMode(); return r; };
})();
