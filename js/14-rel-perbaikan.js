/* ===== Fase 1k: Perbaikan rel =====
   1) BULDOSER AMAN  — hanya memotong bagian rel yang diketuk (bukan seluruh ruas). Selalu ada konfirmasi
      dengan ukuran kerusakan ("Rel 27,9 km akan hilang · 2 lini terdampak"), peringatan khusus bila rel dipakai
      lini, ketuk-dua-kali untuk penghapusan yang memutus lini, dan tombol ↩ Urungkan setelahnya.
   2) SAMBUNGAN MULUS — ruas lurus antar ketukan dibuat sebagai lengkung yang menyinggung arah rel yang ada:
      cabang (Y) meninggalkan rel lama secara tangensial, perpanjangan rel lurus tetap lurus, dan tiap ketukan
      lanjut mulus dari arah ketukan sebelumnya (tanpa patahan).
   3) PEMBERSIH "JARUM" — spur / titik balik tajam & titik ganda dibuang saat rel dibangun dan saat save dimuat.
   Hanya mengubah geometri rel & alat bulldoser; tidak mengubah ekonomi / simulasi. */
(function () {
  'use strict';
  const KY = 110540;
  const kxAt = lat => 111320 * Math.cos(lat * Math.PI / 180);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const isTouch = () => ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
  const fmtLen = m => m >= 1000 ? (m / 1000).toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' km' : Math.max(1, Math.round(m)) + ' m';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* ---------- geometri dasar (meter, bidang lokal) ---------- */
  function hav(a, b) {
    const dx = (b[1] - a[1]) * kxAt((a[0] + b[0]) / 2), dy = (b[0] - a[0]) * KY;
    return Math.hypot(dx, dy);
  }
  function polyLenM(c) { let s = 0; for (let i = 0; i < c.length - 1; i++) s += hav(c[i], c[i + 1]); return s; }
  function lerp(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }

  // titik terdekat pada polyline: {d (m), i (ruas), t, pt, s (jarak dari awal, m)}
  function nearestOnPolyline(c, p) {
    if (!c || c.length < 2) return null;
    const kx = kxAt(p[0]);
    let best = null, acc = 0;
    for (let i = 0; i < c.length - 1; i++) {
      const ax = (c[i][1] - p[1]) * kx, ay = (c[i][0] - p[0]) * KY;
      const bx = (c[i + 1][1] - p[1]) * kx, by = (c[i + 1][0] - p[0]) * KY;
      const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, L = Math.sqrt(l2);
      const t = l2 ? clamp((-ax * dx - ay * dy) / l2, 0, 1) : 0;
      const d = Math.hypot(ax + t * dx, ay + t * dy);
      if (!best || d < best.d) best = { d, i, t, pt: lerp(c[i], c[i + 1], t), s: acc + t * L };
      acc += L;
    }
    return best;
  }
  function pointAtS(c, s) {
    if (s <= 0) return { pt: [...c[0]], i: 0 };
    let acc = 0;
    for (let i = 0; i < c.length - 1; i++) {
      const L = hav(c[i], c[i + 1]);
      if (acc + L >= s) return { pt: lerp(c[i], c[i + 1], L ? (s - acc) / L : 0), i };
      acc += L;
    }
    return { pt: [...c[c.length - 1]], i: c.length - 2 };
  }
  // potong polyline pada rentang jarak [s0, s1]
  function sliceByS(c, s0, s1) {
    if (s1 <= s0) return [];
    const out = []; let acc = 0;
    const a = pointAtS(c, s0); out.push(a.pt);
    for (let i = 0; i < c.length - 1; i++) {
      const L = hav(c[i], c[i + 1]), end = acc + L;
      if (end > s0 + 0.01 && end < s1 - 0.01) out.push([...c[i + 1]]);
      acc = end;
    }
    out.push(pointAtS(c, s1).pt);
    return out;
  }
  function densify(c, stepM) {
    const out = [];
    for (let i = 0; i < c.length - 1; i++) {
      const L = hav(c[i], c[i + 1]), n = Math.max(1, Math.ceil(L / stepM));
      for (let k = 0; k < n; k++) out.push(lerp(c[i], c[i + 1], k / n));
    }
    if (c.length) out.push([...c[c.length - 1]]);
    return out;
  }
  // semua titik sampel `pts` yang berada <= tol meter dari polyline `line` (pakai grid agar cepat)
  function anyNear(pts, line, tol) {
    if (!pts.length || !line || line.length < 2) return false;
    const CELL = Math.max(20, tol * 1.5);
    const kx = kxAt(pts[0][0]);
    const key = (p) => Math.floor(p[1] * kx / CELL) + '_' + Math.floor(p[0] * KY / CELL);
    const grid = new Set();
    densify(line, CELL * 0.6).forEach(p => {
      const gx = Math.floor(p[1] * kx / CELL), gy = Math.floor(p[0] * KY / CELL);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) grid.add((gx + dx) + '_' + (gy + dy));
    });
    return pts.some(p => grid.has(key(p)));
  }
  function metersPerPx(lat) {
    try { return 40075016 * Math.cos(lat * Math.PI / 180) / (256 * Math.pow(2, map.getZoom())); } catch (e) { return 3; }
  }

  /* =====================================================================
     1) BULDOSER AMAN
     ===================================================================== */
  let undoSnap = null, undoTimer = null, hiLayers = [];

  function clearHighlight() { hiLayers.forEach(l => { try { if (map.hasLayer(l)) map.removeLayer(l); } catch (e) {} }); hiLayers = []; }
  function showHighlight(polys) {
    clearHighlight();
    polys.forEach(p => {
      if (!p || p.length < 2) return;
      try {
        hiLayers.push(L.polyline(p, { color: '#ffffff', weight: 11, opacity: 0.9, interactive: false }).addTo(map));
        hiLayers.push(L.polyline(p, { color: '#ef4444', weight: 7, opacity: 1, dashArray: '10, 7', interactive: false }).addTo(map));
      } catch (e) {}
    });
  }

  // lini kereta yang lintasannya memakai bagian rel yang akan dihapus
  function linesUsing(polys) {
    const samples = [];
    polys.forEach(p => { if (p && p.length >= 2) samples.push(...densify(p, 25)); });
    if (!samples.length) return [];
    return (gameState.trainLines || []).filter(tl => {
      const path = tl.pathCoords || [];
      return path.length >= 2 && anyNear(samples, path, 14);
    });
  }
  function stationsOn(polys) {
    return (gameState.trainStations || []).filter(st => polys.some(p => {
      if (!p || p.length < 2) return false;
      const h = nearestOnPolyline(p, st.coords);
      return h && h.d <= 30;
    }));
  }

  // rencana potong: {removed:[polylines], kept:[polylines], removedM}
  function planCut(tk, s0, halfM, whole) {
    const c = tk.coords, L = polyLenM(c);
    if (whole || L <= halfM * 2 + 30) return { removed: [c.map(p => [...p])], kept: [], removedM: L, whole: true, L };
    let a = Math.max(0, s0 - halfM), b = Math.min(L, s0 + halfM);
    // dorong jendela potong agar tidak menyisakan serpihan < 15 m di ujung
    if (a < 15) a = 0;
    if (L - b < 15) b = L;
    if (a <= 0 && b >= L) return { removed: [c.map(p => [...p])], kept: [], removedM: L, whole: true, L };
    const kept = [];
    if (a > 0) kept.push(sliceByS(c, 0, a));
    if (b < L) kept.push(sliceByS(c, b, L));
    return { removed: [sliceByS(c, a, b)], kept, removedM: b - a, whole: false, L };
  }

  function ensureStyle() {
    if (document.getElementById('relfix-style')) return;
    const st = document.createElement('style'); st.id = 'relfix-style';
    st.textContent = `
#relfix-ov{position:fixed;inset:0;z-index:100000;background:rgba(2,6,23,.62);display:flex;align-items:flex-end;justify-content:center;padding:10px 10px calc(10px + env(safe-area-inset-bottom,0px));}
#relfix-ov .rf-card{width:100%;max-width:440px;background:#0f172a;border:1px solid #334155;border-radius:16px;padding:14px;color:#e2e8f0;font:13px/1.4 system-ui,sans-serif;box-shadow:0 10px 40px rgba(0,0,0,.6)}
#relfix-ov h3{margin:0 0 8px;font-size:15px;color:#f8fafc}
#relfix-ov .rf-big{font-size:17px;font-weight:800;color:#fca5a5;margin:2px 0 6px}
#relfix-ov .rf-warn{background:rgba(239,68,68,.14);border:1px solid #ef4444;color:#fecaca;border-radius:10px;padding:8px 10px;margin:8px 0;font-size:12px}
#relfix-ov .rf-info{background:rgba(250,204,21,.1);border:1px solid #ca8a04;color:#fde68a;border-radius:10px;padding:8px 10px;margin:8px 0;font-size:12px}
#relfix-ov .rf-ok{color:#86efac;font-size:12px;margin:6px 0}
#relfix-ov .rf-btn{display:block;width:100%;margin-top:8px;padding:11px 12px;border-radius:12px;border:1px solid #475569;background:#1e293b;color:#f1f5f9;font:700 13px system-ui;text-align:left;cursor:pointer}
#relfix-ov .rf-btn small{display:block;font-weight:500;opacity:.85;margin-top:2px;font-size:11px}
#relfix-ov .rf-btn.pri{background:#b45309;border-color:#f59e0b}
#relfix-ov .rf-btn.dan{background:#7f1d1d;border-color:#ef4444}
#relfix-ov .rf-btn.arm{background:#dc2626;border-color:#fecaca;animation:rfp .6s ease-in-out infinite alternate}
#relfix-ov .rf-btn.can{text-align:center;background:transparent}
@keyframes rfp{from{transform:scale(1)}to{transform:scale(1.015)}}
#relfix-undo{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(86px + env(safe-area-inset-bottom,0px));z-index:99999;background:#0f172a;border:1px solid #f59e0b;color:#fde68a;border-radius:999px;padding:8px 8px 8px 14px;font:700 12px system-ui;display:flex;gap:10px;align-items:center;box-shadow:0 6px 24px rgba(0,0,0,.55);max-width:94vw}
#relfix-undo button{background:#f59e0b;color:#1c1917;border:0;border-radius:999px;padding:7px 12px;font:800 12px system-ui;cursor:pointer}`;
    document.head.appendChild(st);
  }

  function closeConfirm() { const o = document.getElementById('relfix-ov'); if (o) o.remove(); clearHighlight(); }

  // dialog pilihan; resolve 'cut' | 'whole' | null
  function askConfirm(info) {
    ensureStyle();
    return new Promise(resolve => {
      closeConfirm();
      const { small, whole, hasWhole } = info;
      const ov = document.createElement('div'); ov.id = 'relfix-ov';
      const lineNames = ls => ls.slice(0, 4).map(l => esc(l.name)).join(', ') + (ls.length > 4 ? ` +${ls.length - 4} lainnya` : '');
      const dmg = (p) => `Rel <b>${fmtLen(p.removedM)}</b> akan hilang` + (p.lines.length ? ` · <b>${p.lines.length} lini terdampak</b>` : ' · tidak ada lini terdampak');
      let html = `<div class="rf-card"><h3>🚜 Hapus rel?</h3>
        <div class="rf-big" id="rf-big">${dmg(small)}</div>
        <div id="rf-detail"></div>`;
      html += `<button class="rf-btn pri" data-a="cut">✂️ Potong bagian yang diketuk saja<small>${fmtLen(small.removedM)}${small.lines.length ? ' · ' + small.lines.length + ' lini' : ''} — sisa rel di kiri/kanan tetap utuh</small></button>`;
      if (hasWhole) html += `<button class="rf-btn dan" data-a="whole">🗑️ Hapus SELURUH ruas<small>${fmtLen(whole.removedM)}${whole.lines.length ? ' · ' + whole.lines.length + ' lini terdampak' : ' · tidak ada lini terdampak'}</small></button>`;
      html += `<button class="rf-btn can" data-a="no">Batal</button></div>`;
      ov.innerHTML = html;
      document.body.appendChild(ov);

      const detail = ov.querySelector('#rf-detail');
      const fill = (p) => {
        let h = '';
        if (p.lines.length) h += `<div class="rf-warn">⚠️ Rel ini dipakai lini: <b>${lineNames(p.lines)}</b>.<br>Kereta di lini itu tidak bisa lewat lagi — lini bisa terputus sampai rel disambung ulang.</div>`;
        else h += `<div class="rf-ok">✓ Tidak ada lini kereta yang memakai bagian ini.</div>`;
        if (p.stations.length) h += `<div class="rf-info">🚉 ${p.stations.length} stasiun (${esc(p.stations.slice(0, 3).map(s => s.name).join(', '))}${p.stations.length > 3 ? '…' : ''}) akan kehilangan rel di bawahnya.</div>`;
        detail.innerHTML = h;
      };
      fill(small); showHighlight(small.removed);

      let armed = null;
      ov.addEventListener('click', ev => {
        const b = ev.target.closest('.rf-btn');
        if (!b) { if (ev.target === ov) { closeConfirm(); resolve(null); } return; }
        const a = b.dataset.a;
        if (a === 'no') { closeConfirm(); resolve(null); return; }
        const plan = a === 'whole' ? whole : small;
        // lihat dulu pratinjau & rincian opsi yang dipilih
        if (a === 'whole') { document.getElementById('rf-big').innerHTML = dmg(whole); fill(whole); showHighlight(whole.removed); }
        else { document.getElementById('rf-big').innerHTML = dmg(small); fill(small); showHighlight(small.removed); }
        // penghapusan yang memutus lini: wajib ketuk dua kali
        if (plan.lines.length && armed !== a) {
          ov.querySelectorAll('.rf-btn').forEach(x => { x.classList.remove('arm'); });
          b.classList.add('arm'); armed = a;
          const sm = b.querySelector('small'); if (sm) sm.innerHTML = '⚠️ Ketuk sekali lagi untuk MENGHAPUS & memutus ' + plan.lines.length + ' lini';
          return;
        }
        closeConfirm(); resolve(a);
      });
    });
  }

  function clearGraphCaches() {
    try { _railGraphCache = null; } catch (e) {}
    try { _railPathCache = new Map(); } catch (e) {}
    try { _railGraphSig = ''; } catch (e) {}
    try { stitchedRealRailGraph = null; } catch (e) {}
  }
  function removeTrackLayers(tk) {
    if (tk && Array.isArray(tk.layers)) tk.layers.forEach(l => { try { if (map.hasLayer(l)) map.removeLayer(l); } catch (e) {} });
    if (tk) tk.layers = [];
  }
  function afterTrackChange() {
    clearGraphCaches();
    try { renderRailBuilderTabContent(); } catch (e) {}
    try { updateHUD(); } catch (e) {}
    try { refreshRailEndpointDots(); } catch (e) {}
    try { saveGameToLocalStorage(false); } catch (e) {}
  }

  function applyCut(tk, plan) {
    const idx = gameState.railTracks.indexOf(tk);
    if (idx < 0) return null;
    removeTrackLayers(tk);
    const pieces = plan.kept.filter(c => c.length >= 2 && polyLenM(c) >= 12).map(c => {
      const o = Object.assign({}, tk, { id: 'trk_' + Date.now() + Math.floor(Math.random() * 99999), coords: c, distanceKm: polyLenM(c) / 1000, layers: [] });
      return o;
    });
    gameState.railTracks.splice(idx, 1, ...pieces);
    pieces.forEach(p => drawBuiltRailTrackOnMap(p));
    return { orig: tk, pieces, idx };
  }
  function undoCut() {
    const u = undoSnap; if (!u) return;
    undoSnap = null; hideUndoBar();
    u.pieces.forEach(p => { removeTrackLayers(p); const i = gameState.railTracks.indexOf(p); if (i >= 0) gameState.railTracks.splice(i, 1); });
    const at = Math.min(u.idx, gameState.railTracks.length);
    gameState.railTracks.splice(at, 0, u.orig);
    drawBuiltRailTrackOnMap(u.orig);
    afterTrackChange();
    showToast('↩ Rel dikembalikan.');
  }
  function hideUndoBar() { clearTimeout(undoTimer); const b = document.getElementById('relfix-undo'); if (b) b.remove(); }
  function showUndoBar(text) {
    ensureStyle(); hideUndoBar();
    const b = document.createElement('div'); b.id = 'relfix-undo';
    b.innerHTML = `<span>${esc(text)}</span><button type="button">↩ Urungkan</button>`;
    b.querySelector('button').onclick = undoCut;
    document.body.appendChild(b);
    undoTimer = setTimeout(() => { hideUndoBar(); undoSnap = null; }, 12000);
  }

  // lini yang masih tersambung rel setelah rel dipotong?
  function brokenLines(lines) {
    const out = [];
    lines.forEach(tl => {
      try {
        const rt = railTypeForService(tl.serviceType), nodes = tl.nodes || [];
        for (let i = 0; i < nodes.length - 1; i++) {
          findBuiltRailPathBetweenStations(nodes[i].coords, nodes[i + 1].coords, rt);
          if (!lastRailPathConnected) { out.push(tl); return; }
        }
      } catch (e) { /* abaikan */ }
    });
    return out;
  }

  let busy = false;
  // dipanggil oleh alat bulldoser; true = ada rel di bawah ketukan (sudah ditangani / dibatalkan)
  async function relfixBulldoze(raw) {
    if (!map || busy) return true;
    const mpp = metersPerPx(raw[0]);
    const tolM = clamp(mpp * (isTouch() ? 30 : 18), 15, 90);
    let best = null;
    (gameState.railTracks || []).forEach(tk => {
      if (!tk.coords || tk.coords.length < 2 || !railElevVisible(tk.elevation)) return;
      const h = nearestOnPolyline(tk.coords, raw);
      if (h && h.d <= tolM && (!best || h.d < best.d)) best = Object.assign({ tk }, h);
    });
    if (!best) return false;
    busy = true;
    try {
      const tk = best.tk;
      const halfM = clamp(mpp * 34, 50, 250);
      const mk = (p) => Object.assign(p, { lines: linesUsing(p.removed), stations: stationsOn(p.removed) });
      const small = mk(planCut(tk, best.s, halfM, false));
      const whole = mk(planCut(tk, best.s, halfM, true));
      const hasWhole = !small.whole;                // bila potongan kecil sudah = seluruh ruas, tidak perlu 2 tombol
      const choice = await askConfirm({ small, whole, hasWhole });
      if (!choice) return true;
      const plan = choice === 'whole' ? whole : small;
      const res = applyCut(tk, plan);
      if (!res) return true;
      afterTrackChange();
      const broken = brokenLines(plan.lines);
      undoSnap = { orig: res.orig, pieces: res.pieces, idx: res.idx };
      showUndoBar(`🚜 ${fmtLen(plan.removedM)} rel dihapus`);
      if (broken.length) showToast(`⚠️ ${broken.length} lini terputus: ${broken.slice(0, 3).map(l => l.name).join(', ')}${broken.length > 3 ? '…' : ''}. Sambungkan rel lagi atau ubah rute.`);
      else showToast(`🚜 ${fmtLen(plan.removedM)} rel dihapus${plan.whole ? '' : ' (sisanya tetap utuh)'}.`);
    } finally { busy = false; }
    return true;
  }
  window.relfixBulldoze = relfixBulldoze;
  // radius ketuk untuk stasiun/depo: mengikuti ukuran ikon di layar (bukan 120-145 m tetap) agar rel di dekat stasiun tetap bisa dipotong
  window.relfixIconR = function (raw, maxM) {
    try { return clamp(metersPerPx(raw[0]) * 26, 35, maxM || 135); } catch (e) { return maxM || 135; }
  };

  /* =====================================================================
     2) SAMBUNGAN MULUS (cabang Y & perpanjangan lurus)
     ===================================================================== */
  const toXY = (p, o) => [(p[1] - o[1]) * kxAt(o[0]), (p[0] - o[0]) * KY];
  const unit = v => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1];

  // arah rel yang ada di titik pt (vektor satuan [x timur, y utara]); kandidat = ujung rel (keluar) atau tengah rel (dua arah)
  function junctionCandidates(pt, railType, tolM) {
    const out = [];
    const pools = [...(gameState.railTracks || []), ...((railBlueprint && railBlueprint.segments) || [])];
    pools.forEach(tk => {
      const c = tk.coords; if (!c || c.length < 2) return;
      if ((tk.railType || 'KA') !== railType) return;
      if (typeof railSnapElevOK === 'function' && !railSnapElevOK(tk)) return;
      const h = nearestOnPolyline(c, pt);
      if (!h || h.d > tolM) return;
      const L = polyLenM(c), W = 8;
      if (h.s <= 2.5) {                                   // ujung awal rel -> arah keluar = menjauhi badan rel
        const q = pointAtS(c, Math.min(L, W)).pt;
        out.push({ kind: 'END', v: unit(toXY(c[0], q)) });
      } else if (h.s >= L - 2.5) {                        // ujung akhir
        const q = pointAtS(c, Math.max(0, L - W)).pt;
        out.push({ kind: 'END', v: unit(toXY(c[c.length - 1], q)) });
      } else {                                            // tengah rel -> dua arah
        const a = pointAtS(c, Math.max(0, h.s - W)).pt, b = pointAtS(c, Math.min(L, h.s + W)).pt;
        const v = unit(toXY(b, a));
        out.push({ kind: 'MID', v }, { kind: 'MID', v: [-v[0], -v[1]] });
      }
    });
    return out;
  }
  // arah berangkat dari sambungan A menuju chord (u): END -> hanya keluar; MID -> arah yang searah chord
  function departTangent(A, railType, u, tol) {
    let best = null;
    junctionCandidates(A, railType, tol).forEach(c => { const d = dot(c.v, u); if (!best || d > best.d) best = { v: c.v, d, kind: c.kind }; });
    return best;
  }
  // arah tiba di sambungan B: kebalikan dari arah berangkat (END: masuk ke badan rel; MID: searah chord)
  function arriveTangent(B, railType, u, tol) {
    let best = null;
    junctionCandidates(B, railType, tol).forEach(c => {
      const v = c.kind === 'END' ? [-c.v[0], -c.v[1]] : c.v;
      const d = dot(v, u); if (!best || d > best.d) best = { v, d, kind: c.kind };
    });
    return best;
  }

  const MIN_R = { KA: 110, HSR: 300, MRT: 80, LRT: 60, TREM: 25 };
  function bezier(P, n) {
    const out = [];
    for (let k = 1; k <= n; k++) {
      const t = k / n, m = 1 - t;
      const a = m * m * m, b = 3 * m * m * t, c = 3 * m * t * t, d = t * t * t;
      out.push([0, 1].map(ax => a * P[0][ax] + b * P[1][ax] + c * P[2][ax] + d * P[3][ax]));
    }
    return out;
  }
  function minRadius(pts) {
    let r = Infinity;
    for (let i = 1; i < pts.length - 1; i++) {
      const a = toXY(pts[i - 1], pts[i]), b = [0, 0], c = toXY(pts[i + 1], pts[i]);
      const ab = Math.hypot(a[0], a[1]), bc = Math.hypot(c[0], c[1]), ca = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const area2 = Math.abs(a[0] * c[1] - a[1] * c[0]);       // 2 × luas segitiga
      if (area2 < 1e-6 || ab < 2 || bc < 2) continue;
      r = Math.min(r, (ab * bc * ca) / (2 * area2));
    }
    return r;
  }

  let warnedAt = 0;
  const warnOnce = msg => { if (Date.now() - warnedAt > 2500) { warnedAt = Date.now(); try { showToast(msg); } catch (e) {} } };

  // bentuk ulang satu ruas lurus A->B menjadi lengkung yang menyinggung arah sebelumnya / arah rel yang ada
  function shapeLeg(sMeta, eMeta, pts) {
    if (!pts || pts.length !== 1) return pts;                       // jejak rel asli / jalan: jangan diubah
    if (gameState.railManual) return pts;                           // mode Bebas = persis di ketukan
    const mode = gameState.railSnapMode || 'REAL_RAIL';
    if (mode === 'ROAD_ALIGN' || mode === 'PARALLEL_RAIL') return pts;
    if (sMeta && eMeta && sMeta.lineRef && sMeta.lineRef === eMeta.lineRef) return pts;
    const stroke = activeRailStrokeCoords;
    if (!stroke || !stroke.length) return pts;
    const A = stroke[stroke.length - 1], B = pts[0];
    const chord = hav(A, B);
    if (chord < 10) return pts;
    const rt = gameState.railBuildType || 'KA';
    const u = unit(toXY(B, A));

    // arah berangkat: lanjut dari ruas sebelumnya, atau (ketukan pertama) dari rel yang disambung
    let hs = null, hsKind = null;
    if (stroke.length >= 2) {
      let j = stroke.length - 2;
      while (j > 0 && hav(stroke[j], A) < 3) j--;
      if (hav(stroke[j], A) >= 3) { hs = unit(toXY(A, stroke[j])); hsKind = 'CONT'; }
    } else if (sMeta && (sMeta.joint || sMeta.isStationSnap)) {
      const d = departTangent(A, rt, u, sMeta.isStationSnap ? 8 : 3);
      if (d) { hs = d.v; hsKind = d.kind; }
    }
    // arah tiba: bila ketukan berakhir di sambungan rel / stasiun
    let he = null;
    if (eMeta && (eMeta.joint || eMeta.isStationSnap)) {
      const a = arriveTangent(B, rt, u, eMeta.isStationSnap ? 8 : 3);
      if (a) he = a.v;
    }
    if (!hs && !he) return pts;

    // belokan lebih dari ~110° dari arah berangkat tidak bisa dibuat mulus tanpa lingkaran balik
    if (hs && dot(hs, u) < -0.35) { warnOnce('↩️ Belokan terlalu tajam untuk disambung mulus — letakkan titik lebih ke depan searah rel.'); return pts; }
    if (he && dot(he, u) < -0.35) { warnOnce('↩️ Sudut masuk ke rel terlalu tajam — mulai cabang dari titik yang lebih jauh.'); return pts; }

    const kx = kxAt(A[0]);
    const Axy = [0, 0], Bxy = toXY(B, A);
    let P1, P2;
    if (hs && he) {
      const k = chord * 0.38;
      P1 = [hs[0] * k, hs[1] * k]; P2 = [Bxy[0] - he[0] * k, Bxy[1] - he[1] * k];
    } else if (hs) {
      const k = chord * 0.42;
      P1 = [hs[0] * k, hs[1] * k];
      const w = unit([Bxy[0] - P1[0], Bxy[1] - P1[1]]), k2 = Math.hypot(Bxy[0] - P1[0], Bxy[1] - P1[1]) * 0.45;
      P2 = [Bxy[0] - w[0] * k2, Bxy[1] - w[1] * k2];
    } else {
      const k = chord * 0.42;
      P2 = [Bxy[0] - he[0] * k, Bxy[1] - he[1] * k];
      const w = unit(P2), k1 = Math.hypot(P2[0], P2[1]) * 0.45;
      P1 = [w[0] * k1, w[1] * k1];
    }
    const n = clamp(Math.ceil(chord / 18), 5, 48);
    const toLL = p => [A[0] + p[1] / KY, A[1] + p[0] / kx];
    const curve = bezier([Axy, P1, P2, Bxy], n).map(toLL);
    curve[curve.length - 1] = [...B];                               // ujung persis di titik ketukan / sambungan

    const R = minRadius([A, ...curve]);
    const need = MIN_R[rt] || MIN_R.KA;
    if (R < need * 0.7) warnOnce(`⚠️ Tikungan sempit (R≈${Math.round(R)} m, ideal ≥ ${need} m). Jauhkan titik ketukan agar lebih landai.`);
    return curve;
  }

  if (typeof computeSmartRailWaypointsBetween === 'function') {
    const orig = computeSmartRailWaypointsBetween;
    computeSmartRailWaypointsBetween = async function (sMeta, eMeta) {
      const pts = await orig.apply(this, arguments);
      try { return shapeLeg(sMeta, eMeta, pts); } catch (e) { console.warn('relfix shapeLeg', e); return pts; }
    };
  }

  /* =====================================================================
     3) PEMBERSIH "JARUM"
     ===================================================================== */
  // buang titik ganda & spur (titik balik hampir 180° dengan lengan pendek). keep(pt) = true -> titik penting, jangan dibuang
  function cleanCoords(c, keep) {
    if (!c || c.length < 3) return c;
    let a = [c[0]];
    for (let i = 1; i < c.length; i++) if (hav(a[a.length - 1], c[i]) >= 0.6) a.push(c[i]);
    if (a.length < 2) return c;
    let changed = true, guard = 0;
    while (changed && guard++ < 60) {
      changed = false;
      for (let i = 1; i < a.length - 1; i++) {
        const p = toXY(a[i - 1], a[i]), q = toXY(a[i + 1], a[i]);
        const lp = Math.hypot(p[0], p[1]), lq = Math.hypot(q[0], q[1]);
        if (lp < 0.5 || lq < 0.5) { if (!keep || !keep(a[i])) { a.splice(i, 1); changed = true; break; } continue; }
        const cosA = dot(p, q) / (lp * lq);                  // ~ +1 = lengan saling menumpuk (jarum)
        if (cosA > 0.985 && Math.min(lp, lq) <= 60 && (!keep || !keep(a[i]))) { a.splice(i, 1); changed = true; break; }
      }
    }
    return a;
  }

  if (typeof commitActiveRailStroke === 'function') {
    const orig = commitActiveRailStroke;
    commitActiveRailStroke = function () {
      try {
        if (activeRailStrokeCoords && activeRailStrokeCoords.length >= 3) {
          const first = activeRailStrokeCoords[0], last = activeRailStrokeCoords[activeRailStrokeCoords.length - 1];
          const c = cleanCoords(activeRailStrokeCoords, p => p === first || p === last);
          if (c && c.length >= 2) activeRailStrokeCoords = c;
        }
      } catch (e) { console.warn('relfix clean', e); }
      return orig.apply(this, arguments);
    };
  }

  // rel lama yang sudah punya jarum: rapikan saat save dimuat (titik yang dipakai rel lain tidak disentuh)
  function repairNeedles() {
    const tracks = gameState.railTracks || [];
    if (!tracks.length) return 0;
    let fixed = 0;
    const shared = (tk, p) => tracks.some(o => o !== tk && (o.coords || []).some(q => Math.abs(q[0] - p[0]) < 0.000015 && Math.abs(q[1] - p[1]) < 0.000015));
    tracks.forEach(tk => {
      const before = (tk.coords || []).length;
      const c = cleanCoords(tk.coords, p => shared(tk, p));
      if (c && c.length >= 2 && c.length < before) {
        fixed += before - c.length;
        tk.coords = c; tk.distanceKm = polyLenM(c) / 1000;
        removeTrackLayers(tk); try { drawBuiltRailTrackOnMap(tk); } catch (e) {}
      }
    });
    if (fixed) clearGraphCaches();
    return fixed;
  }
  window.relfixRepairNeedles = function () { const n = repairNeedles(); if (n) { afterTrackChange(); showToast(`🧹 ${n} titik "jarum" rel dirapikan.`); } else showToast('Tidak ada jarum rel yang perlu dirapikan.'); return n; };

  if (typeof restoreRailSystemFromSavedData === 'function') {
    const orig = restoreRailSystemFromSavedData;
    restoreRailSystemFromSavedData = function () {
      const r = orig.apply(this, arguments);
      try { const n = repairNeedles(); if (n) setTimeout(() => showToast(`🧹 ${n} titik "jarum" rel dirapikan.`), 1500); } catch (e) { console.warn('relfix repair', e); }
      return r;
    };
  }

  // uji / debug
  window.RelFix = { linesUsing, stationsOn, applyCut, undoCut, brokenLines, departTangent, arriveTangent, polyLenM, nearestOnPolyline, sliceByS, planCut, cleanCoords, shapeLeg, minRadius, bezier, fmtLen };
})();
