/* ===== Fase 2g: Upgrade jalur rel =====
   Naikkan jumlah jalur rel yang sudah dibangun: Single -> DT -> DDT (atau langsung Single -> DDT).
   Dua cakupan:
     1) "Ruas ini"      : seluruh ruas rel yang diketuk.
     2) "Seluruh lini"  : semua rel yang dilalui satu lini kereta sekaligus. Bila lini hanya memakai sebagian
                          sebuah rel panjang, rel itu dipecah dan hanya bagian yang dilalui lini yang di-upgrade.
   Biaya = selisih biaya bangun per km (menurut elevasi, jenis rel & jumlah jalur) x panjang. Ada tombol Urungkan (12 dtk, uang kembali).
   Alat: tombol "⬆️ Upgrade" (ketuk rel) dan "⬆️ Lini" (pilih lini langsung) di Alat Bangun Rel. Pintasan keyboard: 6. */
(function () {
  'use strict';
  const KY = 110540;
  const kxAt = lat => 111320 * Math.cos(lat * Math.PI / 180);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const isTouch = () => ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmtRp = n => (typeof formatJtOrM === 'function') ? formatJtOrM(Math.round(n)) : 'Rp ' + Math.round(n).toLocaleString('id-ID');
  const fmtKm = km => km.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' km';
  const laneName = n => (typeof getRailLaneCfg === 'function' ? getRailLaneCfg(n).name : (n >= 4 ? 'DDT' : n === 2 ? 'DT' : 'Single'));
  const RF = () => window.RelFix || null;

  /* ---------- geometri ---------- */
  function hav(a, b) {
    const dx = (b[1] - a[1]) * kxAt((a[0] + b[0]) / 2), dy = (b[0] - a[0]) * KY;
    return Math.hypot(dx, dy);
  }
  function polyLenM(c) { let s = 0; for (let i = 0; i < c.length - 1; i++) s += hav(c[i], c[i + 1]); return s; }
  function metersPerPx(lat) {
    try { return 40075016 * Math.cos(lat * Math.PI / 180) / (256 * Math.pow(2, map.getZoom())); } catch (e) { return 3; }
  }
  // titik sampel tiap stepM meter sepanjang polyline: [{p, s}]
  function sampleAlong(c, stepM) {
    const out = []; let acc = 0;
    for (let i = 0; i < c.length - 1; i++) {
      const L = hav(c[i], c[i + 1]), n = Math.max(1, Math.ceil(L / stepM));
      for (let k = 0; k < n; k++) {
        const t = k / n;
        out.push({ p: [c[i][0] + (c[i + 1][0] - c[i][0]) * t, c[i][1] + (c[i + 1][1] - c[i][1]) * t], s: acc + L * t });
      }
      acc += L;
    }
    if (c.length) out.push({ p: [...c[c.length - 1]], s: acc });
    return out;
  }
  // indeks spasial titik jalur lini (bucket 30 m) untuk uji "dekat jalur" cepat & akurat
  function buildPathIndex(path) {
    const CELL = 30, ref = path.length ? path[0][0] : -6;
    const kx = kxAt(ref), map_ = new Map();
    const keyOf = (p) => Math.floor(p[1] * kx / CELL) + '_' + Math.floor(p[0] * KY / CELL);
    sampleAlong(path, 8).forEach(o => {
      const k = keyOf(o.p);
      let a = map_.get(k); if (!a) { a = []; map_.set(k, a); }
      a.push(o.p);
    });
    return {
      near(p, tolM) {
        const gx = Math.floor(p[1] * kx / CELL), gy = Math.floor(p[0] * KY / CELL);
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
          const a = map_.get((gx + dx) + '_' + (gy + dy));
          if (!a) continue;
          for (let i = 0; i < a.length; i++) {
            const ex = (a[i][1] - p[1]) * kx, ey = (a[i][0] - p[0]) * KY;
            if (ex * ex + ey * ey <= tolM * tolM) return true;
          }
        }
        return false;
      }
    };
  }
  const LINE_TOL_M = 12;
  // rentang jarak [a,b] (meter dari awal rel) yang dilalui jalur lini; celah <120 m disambung, serpihan <40 m dibuang
  function coveredRanges(tk, idx) {
    const L = polyLenM(tk.coords);
    const S = sampleAlong(tk.coords, 20);
    const ranges = []; let cur = null;
    S.forEach(o => {
      if (idx.near(o.p, LINE_TOL_M)) { if (!cur) cur = [o.s, o.s]; else cur[1] = o.s; }
      else if (cur) { ranges.push(cur); cur = null; }
    });
    if (cur) ranges.push(cur);
    const merged = [];
    ranges.forEach(r => {
      const last = merged[merged.length - 1];
      if (last && r[0] - last[1] < 120) last[1] = r[1]; else merged.push([r[0], r[1]]);
    });
    const out = merged.filter(r => r[1] - r[0] >= 40 || (r[1] - r[0]) >= L - 5).map(r => {
      let a = r[0], b = r[1];
      if (a < 30) a = 0;
      if (L - b < 30) b = L;
      return [a, b];
    });
    return { L, ranges: out };
  }

  /* ---------- rencana upgrade ---------- */
  function costPerKm(tk, fromL, toL) {
    const base = getEffectiveElevBaseCostPerKm(Number(tk.elevation || 0));
    const rt = getRailType(tk.railType || 'KA');
    return Math.max(0, base * rt.costMult * (getRailLaneCfg(toL).costMult - getRailLaneCfg(fromL).costMult));
  }
  const _idxCache = new Map();
  function lineIndex(line) {
    const key = line.id + '|' + (line.pathCoords ? line.pathCoords.length : 0);
    let v = _idxCache.get(key);
    if (!v) { if (_idxCache.size > 6) _idxCache.clear(); v = buildPathIndex(line.pathCoords || []); _idxCache.set(key, v); }
    return v;
  }
  // scope: {type:'seg', tk} | {type:'line', line}; target: 2 | 4
  function planUpgrade(scope, target) {
    const plan = { ops: [], upKm: 0, skipKm: 0, cost: 0, lanesFrom: new Set(), polys: [], lines: [] };
    if (!scope) return plan;
    let cands = [];
    if (scope.type === 'seg') {
      cands = [{ tk: scope.tk, ranges: null }];
    } else {
      const line = scope.line;
      if (!line || !line.pathCoords || line.pathCoords.length < 2) return plan;
      const idx = lineIndex(line);
      const rt = (typeof railTypeForService === 'function') ? railTypeForService(line.serviceType) : null;
      (gameState.railTracks || []).forEach(tk => {
        if (!tk.coords || tk.coords.length < 2) return;
        if (rt && (tk.railType || 'KA') !== rt) return;
        const cv = coveredRanges(tk, idx);
        if (cv.ranges.length) cands.push({ tk, ranges: cv.ranges, L: cv.L });
      });
    }
    cands.forEach(c => {
      const tk = c.tk, L = c.L || polyLenM(tk.coords);
      const now = tk.lanes || 1;
      const ranges = c.ranges || [[0, L]];
      const km = ranges.reduce((s, r) => s + (r[1] - r[0]), 0) / 1000;
      if (now >= target) { plan.skipKm += km; return; }
      plan.ops.push({ tk, ranges, from: now, to: target, L, km });
      plan.upKm += km;
      plan.lanesFrom.add(now);
      plan.cost += km * costPerKm(tk, now, target);
      const R = RF();
      ranges.forEach(r => { if (R) { const sl = R.sliceByS(tk.coords, r[0], r[1]); if (sl.length >= 2) plan.polys.push(sl); } });
    });
    plan.cost = Math.round(plan.cost);
    return plan;
  }

  /* ---------- terapkan / urungkan ---------- */
  function removeLayers(tk) {
    if (tk && Array.isArray(tk.layers)) tk.layers.forEach(l => { try { if (map.hasLayer(l)) map.removeLayer(l); } catch (e) {} });
    if (tk) tk.layers = [];
  }
  function clearCaches() {
    try { _railGraphCache = null; } catch (e) {}
    try { _railPathCache = new Map(); } catch (e) {}
    try { _railGraphSig = ''; } catch (e) {}
    try { stitchedRealRailGraph = null; } catch (e) {}
  }
  function afterChange() {
    clearCaches();
    try { refreshStationFootprints(); } catch (e) {}
    try { renderRailBuilderTabContent(); } catch (e) {}
    try { updateHUD(); } catch (e) {}
    try { refreshRailEndpointDots(); } catch (e) {}
    try { saveGameToLocalStorage(false); } catch (e) {}
  }
  function mkPiece(tk, coords, lanes, first, last, single) {
    const o = Object.assign({}, tk, {
      id: 'trk_' + Date.now() + Math.floor(Math.random() * 99999),
      coords, lanes, distanceKm: polyLenM(coords) / 1000, layers: []
    });
    // tanjakan menempel pada ujung rel: ujung awal -> potongan pertama, ujung akhir -> potongan terakhir
    if (tk.ramps && tk.ramps.length && !single) {
      const rs = tk.ramps.filter(r => (r.side === 1 ? last : first));
      if (rs.length) o.ramps = rs; else delete o.ramps;
    }
    return o;
  }
  function applyPlan(plan) {
    const R = RF();
    if (!R || !plan.ops.length) return null;
    if (gameState.money < plan.cost) { showToast(`Kas PO tidak cukup (butuh ${fmtRp(plan.cost)}).`); return null; }
    const undo = [];
    plan.ops.forEach(op => {
      const tk = op.tk, arr = gameState.railTracks, at = arr.indexOf(tk);
      if (at < 0) return;
      // batas potongan: [0 ... a1 | a1..b1 | b1..a2 ...L]
      const segs = []; let pos = 0;
      op.ranges.slice().sort((x, y) => x[0] - y[0]).forEach(r => {
        if (r[0] - pos > 1) segs.push({ a: pos, b: r[0], up: false });
        segs.push({ a: r[0], b: r[1], up: true });
        pos = r[1];
      });
      if (op.L - pos > 1) segs.push({ a: pos, b: op.L, up: false });
      const whole = segs.length === 1;
      const pieces = segs.map((sg, i) => {
        const coords = whole ? tk.coords.map(p => [...p]) : R.sliceByS(tk.coords, sg.a, sg.b);
        return mkPiece(tk, coords, sg.up ? op.to : (tk.lanes || 1), i === 0, i === segs.length - 1, whole);
      }).filter(p => p.coords.length >= 2);
      removeLayers(tk);
      arr.splice(at, 1, ...pieces);
      pieces.forEach(p => { try { drawBuiltRailTrackOnMap(p); } catch (e) { console.warn('upg draw', e); } });
      undo.push({ orig: tk, pieces });
    });
    gameState.money -= plan.cost;
    if (gameState.financeToday) gameState.financeToday.infraExpense = (gameState.financeToday.infraExpense || 0) + plan.cost;
    afterChange();
    return { undo, cost: plan.cost, km: plan.upKm };
  }
  let undoState = null, undoTimer = null;
  function undoUpgrade() {
    const u = undoState; if (!u) return;
    undoState = null; hideUndoBar();
    u.undo.forEach(({ orig, pieces }) => {
      const arr = gameState.railTracks;
      let at = arr.length;
      pieces.forEach(p => { removeLayers(p); const i = arr.indexOf(p); if (i >= 0) { at = Math.min(at, i); arr.splice(i, 1); } });
      arr.splice(Math.min(at, arr.length), 0, orig);
      try { drawBuiltRailTrackOnMap(orig); } catch (e) {}
    });
    gameState.money += u.cost;
    if (gameState.financeToday) gameState.financeToday.infraExpense = Math.max(0, (gameState.financeToday.infraExpense || 0) - u.cost);
    afterChange();
    showToast('↩ Upgrade dibatalkan, uang dikembalikan.');
  }
  function hideUndoBar() { clearTimeout(undoTimer); const b = document.getElementById('relup-undo'); if (b) b.remove(); }
  function showUndoBar(text) {
    ensureStyle(); hideUndoBar();
    const b = document.createElement('div'); b.id = 'relup-undo';
    b.innerHTML = `<span>${text}</span><button type="button">↩ Urungkan</button>`;
    b.querySelector('button').onclick = undoUpgrade;
    document.body.appendChild(b);
    undoTimer = setTimeout(() => { hideUndoBar(); undoState = null; }, 12000);
  }

  /* ---------- sorotan peta ---------- */
  let hi = [];
  function clearHi() { hi.forEach(l => { try { if (map.hasLayer(l)) map.removeLayer(l); } catch (e) {} }); hi = []; }
  function showHi(polys) {
    clearHi();
    polys.forEach(p => {
      try {
        hi.push(L.polyline(p, { color: '#ffffff', weight: 12, opacity: 0.85, interactive: false }).addTo(map));
        hi.push(L.polyline(p, { color: '#22c55e', weight: 7, opacity: 1, dashArray: '10, 7', interactive: false }).addTo(map));
      } catch (e) {}
    });
  }

  /* ---------- dialog ---------- */
  function ensureStyle() {
    if (document.getElementById('relup-style')) return;
    const st = document.createElement('style'); st.id = 'relup-style';
    st.textContent = `
#relup-ov{position:fixed;inset:0;z-index:100000;background:rgba(2,6,23,.55);display:flex;align-items:flex-end;justify-content:center;padding:10px 10px calc(10px + env(safe-area-inset-bottom,0px));}
#relup-ov .ru-card{width:100%;max-width:460px;max-height:88vh;overflow:auto;background:#0f172a;border:1px solid #334155;border-radius:16px;padding:14px;color:#e2e8f0;font:13px/1.4 system-ui,sans-serif;box-shadow:0 10px 40px rgba(0,0,0,.6)}
#relup-ov h3{margin:0 0 4px;font-size:15px;color:#f8fafc}
#relup-ov .ru-sub{font-size:11.5px;color:#94a3b8;margin-bottom:8px}
#relup-ov .ru-lbl{font-size:10.5px;color:#94a3b8;margin:10px 0 4px;font-weight:700;text-transform:uppercase;letter-spacing:.04em}
#relup-ov .ru-row{display:flex;gap:6px;flex-wrap:wrap}
#relup-ov .ru-chip{flex:1 1 auto;padding:8px 10px;border-radius:10px;border:1.5px solid #334155;background:#1e293b;color:#cbd5e1;font:700 12px system-ui;cursor:pointer;text-align:center}
#relup-ov .ru-chip small{display:block;font-weight:500;opacity:.85;font-size:10.5px;margin-top:1px}
#relup-ov .ru-chip.on{background:#0c2a1c;border-color:#22c55e;color:#86efac}
#relup-ov .ru-chip.off{opacity:.4;cursor:not-allowed}
#relup-ov select{width:100%;margin-top:6px;padding:8px;border-radius:10px;background:#1e293b;color:#e2e8f0;border:1.5px solid #334155;font:600 12px system-ui}
#relup-ov .ru-sum{background:#111c33;border:1px solid #334155;border-radius:12px;padding:10px 12px;margin-top:10px;font-size:12.5px}
#relup-ov .ru-sum b{color:#f8fafc}
#relup-ov .ru-big{font-size:17px;font-weight:800;color:#86efac;margin-bottom:4px}
#relup-ov .ru-big.bad{color:#fca5a5}
#relup-ov .ru-note{font-size:11px;color:#94a3b8;margin-top:4px}
#relup-ov .ru-warn{color:#fde68a}
#relup-ov .ru-btn{display:block;width:100%;margin-top:8px;padding:12px;border-radius:12px;border:1px solid #475569;background:#1e293b;color:#f1f5f9;font:800 13px system-ui;cursor:pointer}
#relup-ov .ru-btn.go{background:#15803d;border-color:#4ade80}
#relup-ov .ru-btn.go[disabled]{opacity:.45;cursor:not-allowed}
#relup-undo{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(86px + env(safe-area-inset-bottom,0px));z-index:99999;background:#0f172a;border:1px solid #22c55e;color:#bbf7d0;border-radius:999px;padding:8px 8px 8px 14px;font:700 12px system-ui;display:flex;gap:10px;align-items:center;box-shadow:0 6px 24px rgba(0,0,0,.55);max-width:94vw}
#relup-undo button{background:#22c55e;color:#052e16;border:0;border-radius:999px;padding:7px 12px;font:800 12px system-ui;cursor:pointer}`;
    document.head.appendChild(st);
  }
  function closeDlg() { const o = document.getElementById('relup-ov'); if (o) o.remove(); clearHi(); }

  // opts: {tk, lines:[line...] (lini yang lewat titik ketukan), startScope:'seg'|'line'}
  function openDialog(opts) {
    if (!RF()) { showToast('⚠️ Modul perbaikan rel (js/14-rel-perbaikan.js) belum terpasang.'); return; }
    ensureStyle(); closeDlg();
    const allLines = (gameState.trainLines || []).filter(l => l.pathCoords && l.pathCoords.length >= 2);
    const tk = opts.tk || null;
    const nearLines = (opts.lines || []).filter(l => allLines.includes(l));
    let scope = tk && opts.startScope !== 'line' ? { type: 'seg', tk } : { type: 'line', line: nearLines[0] || allLines[0] || null };
    let target = tk ? ((tk.lanes || 1) < 2 ? 2 : 4) : 2;

    const ov = document.createElement('div'); ov.id = 'relup-ov';
    document.body.appendChild(ov);

    const render = () => {
      const plan = planUpgrade(scope, target);
      showHi(plan.polys);
      const cash = gameState.money || 0;
      const enough = cash >= plan.cost;
      const isSeg = scope.type === 'seg';
      const lineOpts = allLines.map(l => `<option value="${esc(l.id)}"${scope.type === 'line' && scope.line && scope.line.id === l.id ? ' selected' : ''}>${esc(l.name)}</option>`).join('');
      // chip cakupan
      let chips = '';
      if (tk) chips += `<button type="button" class="ru-chip ${isSeg ? 'on' : ''}" data-sc="seg">📍 Ruas ini<small>${fmtKm(polyLenM(tk.coords) / 1000)} · ${laneName(tk.lanes || 1)}</small></button>`;
      nearLines.slice(0, 3).forEach(l => {
        chips += `<button type="button" class="ru-chip ${!isSeg && scope.line && scope.line.id === l.id ? 'on' : ''}" data-ln="${esc(l.id)}">🚆 ${esc(l.name)}<small>seluruh rel lini</small></button>`;
      });
      // chip target
      const tgt = [2, 4].map(n => {
        const p = planUpgrade(scope, n);
        const dead = p.ops.length === 0;
        return `<button type="button" class="ru-chip ${target === n ? 'on' : ''} ${dead ? 'off' : ''}" data-tg="${n}">${n === 2 ? '⏸ DT (2 jalur)' : '☰ DDT (4 jalur)'}<small>${dead ? 'sudah ' + (isSeg ? 'terpenuhi' : 'semua ≥ ini') : fmtRp(p.cost)}</small></button>`;
      }).join('');
      const fromTxt = plan.lanesFrom.size ? [...plan.lanesFrom].sort().map(laneName).join('/') + ' → ' + laneName(target) : '';
      let sum;
      if (!scope || (scope.type === 'line' && !scope.line)) {
        sum = `<div class="ru-big bad">Belum ada lini kereta</div><div class="ru-note">Buat lini kereta dulu, atau ketuk ruas rel untuk upgrade per ruas.</div>`;
      } else if (!plan.ops.length) {
        sum = `<div class="ru-big bad">Tidak ada yang perlu di-upgrade</div><div class="ru-note">${plan.skipKm > 0 ? `Rel sepanjang ${fmtKm(plan.skipKm)} sudah ${laneName(target)} atau lebih.` : (isSeg ? 'Pilih target lebih tinggi dari jumlah jalur saat ini.' : 'Lini ini tidak memakai rel yang sudah dibangun.')}</div>`;
      } else {
        sum = `<div class="ru-big ${enough ? '' : 'bad'}">${fmtRp(plan.cost)}</div>
          <div>Di-upgrade: <b>${fmtKm(plan.upKm)}</b> · ${fromTxt}${plan.ops.length > 1 ? ` · ${plan.ops.length} ruas rel` : ''}</div>
          ${plan.skipKm > 0 ? `<div class="ru-note">Dilewati ${fmtKm(plan.skipKm)} (sudah ${laneName(target)} atau lebih).</div>` : ''}
          ${enough ? '' : `<div class="ru-note ru-warn">⚠️ Kas PO ${fmtRp(cash)} — kurang ${fmtRp(plan.cost - cash)}.</div>`}
          <div class="ru-note">Rel yang dipecah (hanya sebagian dilalui lini) tetap tersambung. Lini & jadwal tidak berubah; kereta tetap berjalan selama upgrade.</div>`;
      }
      ov.innerHTML = `<div class="ru-card">
        <h3>⬆️ Upgrade Jalur Rel</h3>
        <div class="ru-sub">Naikkan jumlah jalur: Single → DT → DDT. Sorotan hijau = bagian yang di-upgrade.</div>
        <div class="ru-lbl">Cakupan</div>
        <div class="ru-row">${chips}</div>
        <select id="ru-sel"><option value="">${tk ? 'Lini lain…' : 'Pilih lini…'}</option>${lineOpts}</select>
        <div class="ru-lbl">Upgrade ke</div>
        <div class="ru-row">${tgt}</div>
        <div class="ru-sum">${sum}</div>
        <button type="button" class="ru-btn go" data-a="go" ${plan.ops.length && enough ? '' : 'disabled'}>⬆️ Upgrade sekarang</button>
        <button type="button" class="ru-btn" data-a="no">Batal</button>
      </div>`;
      ov._plan = plan;
    };
    ov.addEventListener('click', ev => {
      if (ev.target === ov) { closeDlg(); return; }
      const b = ev.target.closest('button'); if (!b) return;
      if (b.dataset.sc) { scope = { type: 'seg', tk }; target = (tk.lanes || 1) < 2 ? 2 : 4; render(); return; }
      if (b.dataset.ln) { scope = { type: 'line', line: allLines.find(l => String(l.id) === b.dataset.ln) }; render(); return; }
      if (b.dataset.tg) { if (!b.classList.contains('off')) { target = Number(b.dataset.tg); render(); } return; }
      if (b.dataset.a === 'no') { closeDlg(); return; }
      if (b.dataset.a === 'go' && !b.disabled) {
        const plan = ov._plan;
        closeDlg();
        const res = applyPlan(plan);
        if (res) {
          undoState = res;
          showUndoBar(`⬆️ ${fmtKm(res.km)} di-upgrade · ${fmtRp(res.cost)}`);
          showToast(`✅ ${fmtKm(res.km)} rel di-upgrade ke ${laneName(target)} (${fmtRp(res.cost)}).`);
        }
      }
    });
    ov.addEventListener('change', ev => {
      if (ev.target && ev.target.id === 'ru-sel' && ev.target.value) {
        const l = allLines.find(x => String(x.id) === ev.target.value);
        if (l) { scope = { type: 'line', line: l }; render(); }
      }
    });
    render();
  }

  /* ---------- titik masuk ---------- */
  function relUpgradeTap(raw) {
    if (!map) return true;
    const R = RF();
    if (!R) { showToast('⚠️ Modul perbaikan rel (js/14-rel-perbaikan.js) belum terpasang.'); return true; }
    const tolM = clamp(metersPerPx(raw[0]) * (isTouch() ? 30 : 18), 15, 90);
    let best = null;
    (gameState.railTracks || []).forEach(tk => {
      if (!tk.coords || tk.coords.length < 2 || !railElevVisible(tk.elevation)) return;
      const h = R.nearestOnPolyline(tk.coords, raw);
      if (h && h.d <= tolM && (!best || h.d < best.d)) best = { tk, d: h.d };
    });
    if (!best) { showToast('Ketuk tepat di atas rel yang ingin di-upgrade.'); return true; }
    const lines = (gameState.trainLines || []).filter(l => {
      if (!l.pathCoords || l.pathCoords.length < 2) return false;
      const h = R.nearestOnPolyline(l.pathCoords, raw);
      return h && h.d <= tolM + 10;
    });
    openDialog({ tk: best.tk, lines });
    return true;
  }
  function relUpgradeLines() { openDialog({ tk: null, lines: [], startScope: 'line' }); }

  window.relUpgradeTap = relUpgradeTap;
  window.relUpgradeLines = relUpgradeLines;
  window.RelUpgrade = { planUpgrade, applyPlan, undoUpgrade, coveredRanges, buildPathIndex };

  // tombol di Alat Bangun Rel (disisipkan lewat JS agar tidak bergantung susunan HTML)
  function injectButtons() {
    const grid = document.querySelector('.rail-tool-grid');
    if (!grid || document.getElementById('rtool-upgrade')) return;
    const b1 = document.createElement('button');
    b1.type = 'button'; b1.className = 'rail-tool-btn'; b1.id = 'rtool-upgrade';
    b1.textContent = '⬆️ Upgrade';
    b1.title = 'Ketuk rel untuk menaikkan Single → DT → DDT';
    b1.onclick = () => setRailBuilderTool('UPGRADE');
    const b2 = document.createElement('button');
    b2.type = 'button'; b2.className = 'rail-tool-btn'; b2.id = 'rtool-upgrade-line';
    b2.textContent = '⬆️ Lini';
    b2.title = 'Upgrade seluruh rel yang dilalui satu lini';
    b2.onclick = relUpgradeLines;
    grid.appendChild(b1); grid.appendChild(b2);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', injectButtons); else injectButtons();
})();
