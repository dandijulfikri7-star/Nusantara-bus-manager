/* ============================================================
   11-diagram-rute.js
   Diagram skematik rute:
   - Diagram KELOMPOK: semua lini dalam satu kelompok digambar berdampingan,
     stasiun/halte yang dipakai bersama digabung (kapsul putih = pindah lini).
   - Helper tampilan per LINI (garis kecil pindah lini di tiap perhentian).
   Berlaku untuk trayek bus (halte) dan lini kereta (stasiun).
   ============================================================ */
(function () {
  'use strict';

  const ROW_H = 30, PAD_T = 24, PAD_B = 24, PAD_X = 6;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function fmtNum(n) { return Math.round(n || 0).toLocaleString('id-ID'); }
  function fmtRp(n) { return (n >= 0 ? '+' : '-') + 'Rp ' + fmtNum(Math.abs(n)); }

  /* ---------------------------------------------------------
     TATA LETAK
     input : lines = [{ i, id, seq:[{key,name,coords,kind}] ... }]
     output: { rows:[{key,name,coords,kind,lineIdx:[..]}], lines (dengan lane, pos) }
     --------------------------------------------------------- */
  function layout(inLines) {
    // 1) bersihkan: satu halte hanya sekali per lini (urutan pertama)
    const lines = inLines.map((l, i) => {
      const seen = new Set(), seq = [];
      (l.seq || []).forEach(s => { if (s && s.key && !seen.has(s.key)) { seen.add(s.key); seq.push(s); } });
      return Object.assign({}, l, { i, seq });
    }).filter(l => l.seq.length > 0);

    const mkPos = l => { const m = new Map(); l.seq.forEach((s, k) => m.set(s.key, k)); return m; };
    lines.forEach(l => { l.pos = mkPos(l); });
    const shared = (a, b) => a.seq.filter(s => b.pos.has(s.key)); // urutan milik a

    // 2) samakan arah: lini yang berlawanan arah dibalik supaya semua turun ke bawah
    const placed = [], rest = lines.slice();
    while (rest.length) {
      let bi = 0, bs = -1;
      if (placed.length) rest.forEach((l, k) => { let s = 0; placed.forEach(p => { s += shared(l, p).length; }); if (s > bs) { bs = s; bi = k; } });
      const l = rest.splice(bi, 1)[0];
      if (placed.length && bs > 0) {
        let score = 0;
        placed.forEach(p => {
          const sh = shared(l, p);
          for (let k = 1; k < sh.length; k++) score += (p.pos.get(sh[k - 1].key) < p.pos.get(sh[k].key)) ? 1 : -1;
        });
        if (score < 0) { l.seq.reverse(); l.pos = mkPos(l); }
      }
      placed.push(l);
    }

    // 3) urutan baris global (topologi). Utamakan lanjut ke halte berikutnya di lini yang sama
    const nodes = new Map(), order0 = [], succ = new Map(), indeg = new Map();
    placed.forEach(l => l.seq.forEach(s => {
      if (!nodes.has(s.key)) {
        nodes.set(s.key, { key: s.key, name: s.name, coords: s.coords, kind: s.kind, idx: order0.length, lineIdx: [] });
        order0.push(s.key); succ.set(s.key, []); indeg.set(s.key, 0);
      }
      nodes.get(s.key).lineIdx.push(l.i);
    }));
    placed.forEach(l => {
      for (let k = 1; k < l.seq.length; k++) {
        const a = l.seq[k - 1].key, b = l.seq[k].key;
        if (a === b) continue;
        if (!succ.get(a).includes(b)) { succ.get(a).push(b); indeg.set(b, indeg.get(b) + 1); }
      }
    });
    const done = new Set(), rows = [];
    let last = null;
    while (rows.length < nodes.size) {
      let pick = null;
      if (last != null) pick = succ.get(last).find(s => !done.has(s) && indeg.get(s) <= 0) || null;
      if (pick == null) pick = order0.find(k => !done.has(k) && indeg.get(k) <= 0) || null;
      if (pick == null) { // siklus (mis. lini melingkar): paksa node dengan in-degree terkecil
        pick = order0.filter(k => !done.has(k)).sort((a, b) => (indeg.get(a) - indeg.get(b)) || (nodes.get(a).idx - nodes.get(b).idx))[0];
      }
      done.add(pick); rows.push(nodes.get(pick));
      succ.get(pick).forEach(s => indeg.set(s, indeg.get(s) - 1));
      last = pick;
    }
    const rowOf = new Map(); rows.forEach((r, k) => rowOf.set(r.key, k));

    // 4) urutan lajur (lane): lini yang banyak berbagi halte ditaruh bersebelahan
    const sc = new Map();
    const scKey = (a, b) => a.i + '_' + b.i;
    placed.forEach(a => placed.forEach(b => { if (a !== b) sc.set(scKey(a, b), shared(a, b).length); }));
    const S = (a, b) => sc.get(scKey(a, b)) || 0;
    const lanes = [];
    const pool = placed.slice().sort((a, b) => a.i - b.i);
    if (pool.length) {
      let first = pool[0], best = -1;
      pool.forEach(a => { let t = 0; pool.forEach(b => { if (a !== b) t += S(a, b); }); if (t > best) { best = t; first = a; } });
      lanes.push(first); pool.splice(pool.indexOf(first), 1);
    }
    while (pool.length) {
      let ci = 0, cs = -1;
      pool.forEach((l, k) => { let t = 0; lanes.forEach(p => { t += S(l, p); }); if (t > cs) { cs = t; ci = k; } });
      const l = pool.splice(ci, 1)[0];
      let bestSlot = lanes.length, bestCost = Infinity;
      for (let s = 0; s <= lanes.length; s++) {
        let cost = 0;
        lanes.forEach((p, j) => { cost += S(l, p) * Math.abs(s - (j >= s ? j + 1 : j)); });
        // menyisip di tengah menjauhkan lini yang sudah berpasangan -> beri penalti
        for (let a = 0; a < s; a++) for (let b = s; b < lanes.length; b++) cost += S(lanes[a], lanes[b]);
        if (cost <= bestCost) { bestCost = cost; bestSlot = s; }
      }
      lanes.splice(bestSlot, 0, l);
    }
    lanes.forEach((l, k) => { l.lane = k; });

    placed.forEach(l => {
      const rs = l.seq.map(s => rowOf.get(s.key));
      l.minRow = Math.min.apply(null, rs); l.maxRow = Math.max.apply(null, rs);
      l.rowIdx = rs;
    });
    return { rows, lines: placed, rowOf, laneCount: lanes.length };
  }

  /* ---------------------------------------------------------
     GAMBAR (SVG + label HTML)
     --------------------------------------------------------- */
  function renderDiagram(inLines, opts) {
    opts = opts || {};
    const L = layout(inLines);
    if (!L.rows.length) return '<p style="font-size:11px;color:#64748b;text-align:center;padding:14px;">Belum ada perhentian untuk digambar.</p>';
    const laneW = Math.max(16, Math.min(22, Math.floor(170 / Math.max(1, L.laneCount))));
    const W = PAD_X * 2 + L.laneCount * laneW;
    const H = PAD_T + L.rows.length * ROW_H + PAD_B;
    const X = l => PAD_X + l.lane * laneW + laneW / 2;
    const Y = r => PAD_T + r * ROW_H + ROW_H / 2;
    const byI = new Map(); L.lines.forEach(l => byI.set(l.i, l));

    let svg = '';
    // garis lini
    L.lines.forEach(l => {
      if (l.seq.length < 2) return;
      const pts = l.rowIdx.map(r => X(l).toFixed(1) + ',' + Y(r).toFixed(1)).join(' ');
      svg += `<polyline points="${pts}" fill="none" stroke="${esc(l.color)}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`;
    });
    // titik / kapsul pindah lini
    L.rows.forEach((row, r) => {
      const ls = row.lineIdx.map(i => byI.get(i)).filter(Boolean).sort((a, b) => a.lane - b.lane);
      const yc = Y(r);
      if (ls.length >= 2) {
        const x1 = X(ls[0]), x2 = X(ls[ls.length - 1]);
        svg += `<rect x="${(x1 - 8).toFixed(1)}" y="${(yc - 8).toFixed(1)}" width="${(x2 - x1 + 16).toFixed(1)}" height="16" rx="8" fill="#f8fafc" stroke="#0b1220" stroke-width="2"/>`;
        // lini yang hanya lewat (tidak berhenti) tetap tampak melintasi kapsul
        L.lines.forEach(o => {
          if (ls.includes(o) || o.lane < ls[0].lane || o.lane > ls[ls.length - 1].lane) return;
          if (r < o.minRow || r > o.maxRow) return;
          svg += `<line x1="${X(o).toFixed(1)}" y1="${(yc - 8).toFixed(1)}" x2="${X(o).toFixed(1)}" y2="${(yc + 8).toFixed(1)}" stroke="${esc(o.color)}" stroke-width="5"/>`;
        });
        ls.forEach(l => { svg += `<circle cx="${X(l).toFixed(1)}" cy="${yc.toFixed(1)}" r="4.2" fill="${esc(l.color)}"/>`; });
      } else if (ls.length === 1) {
        svg += `<circle cx="${X(ls[0]).toFixed(1)}" cy="${yc.toFixed(1)}" r="5.6" fill="#0f172a" stroke="${esc(ls[0].color)}" stroke-width="3"/>`;
      }
    });
    // lencana lini di ujung atas & bawah
    const badge = (l, cy) => {
      const t = String(l.text || '?');
      const fs = t.length > 2 ? 6.5 : (t.length > 1 ? 8 : 9.5);
      return `<g class="ntd-badge" data-nt-line="${esc(l.id)}" style="cursor:pointer"><circle cx="${X(l).toFixed(1)}" cy="${cy.toFixed(1)}" r="7.6" fill="${esc(l.color)}" stroke="rgba(255,255,255,.55)" stroke-width="1.2"/>` +
        `<text x="${X(l).toFixed(1)}" y="${(cy + 0.4).toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-size="${fs}" font-weight="800" fill="${esc(l.fg || '#fff')}" font-family="system-ui,sans-serif">${esc(t.slice(0, 4))}</text></g>`;
    };
    L.lines.forEach(l => {
      svg += badge(l, Y(l.minRow) - 15);
      if (l.maxRow > l.minRow) svg += badge(l, Y(l.maxRow) + 15);
    });

    // label
    const labels = L.rows.map(row => {
      const ls = row.lineIdx.map(i => byI.get(i)).filter(Boolean).sort((a, b) => a.lane - b.lane);
      return `<div class="ntd-row${ls.length >= 2 ? ' xfer' : ''}" style="height:${ROW_H}px" data-nt-stop="${esc(row.key)}" data-nt-kind="${esc(row.kind || '')}"><span class="ntd-name">${esc(row.name)}</span></div>`;
    }).join('');

    return `<div class="ntd-wrap"><svg class="ntd-svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Diagram rute">${svg}</svg>` +
      `<div class="ntd-labels" style="padding-top:${PAD_T}px;padding-bottom:${PAD_B}px">${labels}</div></div>`;
  }

  /* ---------------------------------------------------------
     DATA -> LINI (bus / kereta)
     --------------------------------------------------------- */
  function busLineData(r) {
    return {
      id: r.id, kind: 'bus', name: r.name, text: r.signageText || 'R', color: r.signageColor || '#0284c7', fg: r.signageTextColor || '#fff',
      seq: (r.nodes || []).filter(n => n.type === 'STOP' && (n.stopId || n.name)).map(n => ({ key: n.stopId || ('n:' + n.name), name: n.name, coords: n.coords, kind: 'bus' })),
      pax: r.paxToday || 0,
      net: (typeof getRouteFinancialMetrics === 'function') ? getRouteFinancialMetrics(r).netProfit : (r.revToday || 0),
      netLabel: 'Laba/Rugi'
    };
  }
  function trainLineData(l) {
    return {
      id: l.id, kind: 'train', name: l.name, text: l.signageText || 'KA', color: l.signageColor || '#0ea5e9', fg: '#fff',
      seq: (l.nodes || []).filter(n => n.type === 'STATION' && (n.stationId || n.name)).map(n => ({ key: n.stationId || ('n:' + n.name), name: n.name, coords: n.coords, kind: 'train' })),
      pax: l.paxToday || 0, net: l.revToday || 0, netLabel: 'Pendapatan'
    };
  }

  /* ---------------------------------------------------------
     MODAL DIAGRAM KELOMPOK
     --------------------------------------------------------- */
  let REG = [];
  window.ntGroupDiagReset = function () { REG = []; };
  window.ntGroupDiagBtn = function (kind, ids, title) {
    REG.push({ kind: kind, ids: ids.slice(), title: title });
    return `<button type="button" class="secondary ntd-open-btn" title="Lihat diagram jaringan kelompok ini" onclick="event.stopPropagation(); ntOpenGroupDiagram(${REG.length - 1})">🗺️ Diagram</button>`;
  };

  window.ntOpenGroupDiagram = function (idx) {
    const g = REG[idx]; if (!g) return;
    const data = [];
    g.ids.forEach(id => {
      if (g.kind === 'train') { const l = (gameState.trainLines || []).find(x => x.id === id); if (l) data.push(trainLineData(l)); }
      else { const r = (gameState.routes || []).find(x => x.id === id); if (r) data.push(busLineData(r)); }
    });
    if (!data.length) return;
    const title = String(g.title || 'Kelompok').replace(/^[^\p{L}\p{N}]+/u, '');
    const totPax = data.reduce((s, l) => s + l.pax, 0), totNet = data.reduce((s, l) => s + l.net, 0);
    const netLabel = data[0].netLabel;
    const legend = data.map(l => `<div class="ntd-legend-row" data-nt-line="${esc(l.id)}"><span class="lini-circle-badge" style="background:${esc(l.color)};color:${esc(l.fg)};width:24px;height:24px;font-size:${String(l.text).length > 2 ? 8 : 11}px;">${esc(String(l.text).slice(0, 4))}</span>` +
      `<span class="ntd-legend-name">${esc(l.name)}</span><span class="ntd-legend-num">${fmtNum(l.pax)} pnp</span><span class="ntd-legend-num" style="color:${l.net >= 0 ? '#4ade80' : '#f87171'}">${fmtRp(l.net)}</span></div>`).join('');

    document.getElementById('lini-modal-title').innerText = '🗺️ Diagram Kelompok — ' + title;
    window._busInfoRouteId = null; window._trainInfoLineId = null;
    const body = document.getElementById('lini-modal-body');
    body.innerHTML = `
      <div class="lini-detail-card" style="margin-top:0;">
        <div class="lini-header-bar">
          <div style="min-width:0;">
            <strong style="font-size:14px;color:#f8fafc;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(title)}</strong>
            <span style="font-size:10px;color:#94a3b8;">${data.length} ${g.kind === 'train' ? 'lini kereta' : 'rute'} • 👥 ${fmtNum(totPax)} pnp/hari</span>
          </div>
          <button class="secondary" style="padding:5px 8px;font-size:11px;" title="Fokus peta ke semua jalur kelompok ini" id="ntd-fit">🎯</button>
        </div>
        <div class="lini-stat-row"><span>${esc(netLabel)} Hari Ini (kelompok)</span><strong style="color:${totNet >= 0 ? '#4ade80' : '#f87171'};">${fmtRp(totNet)}</strong></div>
        <div class="ntd-scroll">${renderDiagram(data)}</div>
        <div style="margin-top:10px;font-size:11px;color:#38bdf8;font-weight:700;">Lini dalam kelompok</div>
        <div class="ntd-legend">${legend}</div>
        <p style="font-size:10px;color:#64748b;margin:8px 0 0;">Kapsul putih = tempat pindah lini. Ketuk lencana/lini untuk detailnya, ketuk nama perhentian untuk melihat inspeksinya.</p>
      </div>`;

    const openLine = id => {
      const d = data.find(x => x.id === id); if (!d) return;
      if (g.kind === 'train') openTrainLineDetailModal(id); else openLiniDetailModal(id);
    };
    body.querySelectorAll('[data-nt-line]').forEach(el => el.addEventListener('click', e => { e.stopPropagation(); openLine(el.getAttribute('data-nt-line')); }));
    body.querySelectorAll('.ntd-row').forEach(el => el.addEventListener('click', () => {
      const key = el.getAttribute('data-nt-stop'), kind = el.getAttribute('data-nt-kind');
      if (key.indexOf('n:') === 0) return;
      closeModal('lini-detail-modal');
      if (kind === 'train') openTrainStationInspector(key); else openStopInspector(key);
    }));
    const fit = document.getElementById('ntd-fit');
    if (fit) fit.addEventListener('click', () => {
      const pts = [];
      data.forEach(l => l.seq.forEach(s => { if (s.coords) pts.push(s.coords); }));
      if (!pts.length) return;
      closeModal('lini-detail-modal');
      try { map.fitBounds(L.latLngBounds(pts), { padding: [40, 40] }); } catch (e) { /* abaikan */ }
    });
    document.getElementById('lini-detail-modal').style.display = 'flex';
  };

  /* ---------------------------------------------------------
     TAMPILAN PER LINI: garis kecil warna lini lain di tiap perhentian pindah
     --------------------------------------------------------- */
  window.ntXferStubsHTML = function (colors) {
    if (!colors || !colors.length) return '';
    const n = Math.min(3, colors.length);
    return colors.slice(0, n).map((c, k) => `<span class="lini-xstub" style="background:${esc(c)};top:calc(50% + ${((k - (n - 1) / 2) * 4 - 2).toFixed(1)}px)"></span>`).join('');
  };


  /* ---------------------------------------------------------
     TOMBOL "PERBARUI GAME" (sinkron file game terbaru saat online)
     Progres/save tetap di perangkat; yang diperbarui hanya file game.
     --------------------------------------------------------- */
  let updating = false;
  window.ntUpdateGame = async function () {
    if (updating) return;
    const toast = m => { try { showToast(m); } catch (e) { alert(m); } };
    if (!navigator.onLine) { toast('📴 Tidak ada internet. Coba lagi saat sinyal ada. Game tetap bisa dimainkan dari versi tersimpan.'); return; }
    updating = true;
    toast('⏳ Mengunduh versi game terbaru…');
    const urls = ['./', './index.html', './css/style.css', './manifest.json'];
    document.querySelectorAll('script[src]').forEach(s => { try { const u = new URL(s.src, location.href); if (u.origin === location.origin) urls.push(u.pathname.replace(/^.*\/(?=js\/)/, './')); } catch (e) {} });
    let ok = 0, fail = 0;
    for (const u of [...new Set(urls)]) {
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 20000);
      try { const r = await fetch(u + (u.indexOf('?') < 0 ? '?' : '&') + 'u=' + Date.now(), { cache: 'reload', signal: ctl.signal }); if (r.ok) { ok++; } else fail++; }
      catch (e) { fail++; }
      clearTimeout(t);
    }
    try { const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration(); if (reg) await reg.update(); } catch (e) {}
    updating = false;
    if (fail === 0) {
      toast('✅ Game diperbarui (' + ok + ' file).');
      setTimeout(() => { if (confirm('Versi terbaru sudah diunduh.\nMuat ulang sekarang? (Simpan dulu progres Anda)')) location.reload(); }, 400);
    } else {
      toast('⚠️ ' + ok + ' file berhasil, ' + fail + ' gagal (sinyal lemah?). Coba lagi nanti.');
    }
  };

  /* ---------------------------------------------------------
     PANEL "UNDUH PETA OFFLINE"
     Menampilkan langsung (saat peta digeser/zoom) berapa potongan peta
     yang akan diunduh untuk area layar, dan saran zoom bila terlalu luas.
     Tile masuk lewat service worker -> cache yang sama dengan peta biasa.
     --------------------------------------------------------- */
  const MAX_TILES = 800, CACHE_LIMIT = 4000, KB_PER_TILE = 40;
  function lonToX(lon, z) { return Math.floor((lon + 180) / 360 * Math.pow(2, z)); }
  function latToY(lat, z) {
    const r = lat * Math.PI / 180, n = Math.pow(2, z);
    return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n);
  }
  // b = {w,e,n,s}; z0 = zoom bulat
  function tilePlan(b, z0raw, src) {
    const maxZ = (src && typeof src.maxzoom === 'number') ? src.maxzoom : 14;
    const minZ = (src && typeof src.minzoom === 'number') ? src.minzoom : 0;
    const z0 = Math.min(maxZ, Math.round(z0raw));
    const build = hi => {
      const list = [];
      for (let z = Math.max(minZ, z0 - 2); z <= hi; z++) {
        const n = Math.pow(2, z);
        const x1 = Math.max(0, lonToX(b.w, z)), x2 = Math.min(n - 1, lonToX(b.e, z));
        const y1 = Math.max(0, latToY(b.n, z)), y2 = Math.min(n - 1, latToY(b.s, z));
        for (let x = x1; x <= x2; x++) for (let y = y1; y <= y2; y++) list.push([z, x, y]);
      }
      return list;
    };
    let hi = Math.min(maxZ, z0 + 2), list = build(hi);
    while (list.length > MAX_TILES && hi > z0) { hi--; list = build(hi); }
    return { list, hi, z0, lo: Math.max(minZ, z0 - 2) };
  }
  // seberapa banyak harus zoom in agar muat? (hitungan: tiap zoom in -> lebar & tinggi area separuh)
  function zoomInNeeded(b, zRaw, src) {
    const cx = (b.w + b.e) / 2, cy = (b.n + b.s) / 2;
    for (let k = 1; k <= 8; k++) {
      const f = Math.pow(2, k), hw = (b.e - b.w) / f / 2, hh = (b.n - b.s) / f / 2;
      const p = tilePlan({ w: cx - hw, e: cx + hw, n: cy + hh, s: cy - hh }, zRaw + k, src);
      if (p.list.length <= MAX_TILES) return k;
    }
    return null;
  }
  function mapSource() {
    const gl = map._gl, st = gl.getStyle();
    const sid = Object.keys(st.sources).find(k => st.sources[k].type === 'vector') || Object.keys(st.sources).find(k => st.sources[k].type === 'raster');
    const src = sid && gl.getSource(sid);
    const tpl = src && ((src.tiles && src.tiles[0]) || (src._options && src._options.tiles && src._options.tiles[0]));
    return { gl, src, tpl };
  }
  function viewBounds(gl) { const b = gl.getBounds(); return { w: b.getWest(), e: b.getEast(), n: b.getNorth(), s: b.getSouth() }; }
  function fmtMB(tiles) { const mb = tiles * KB_PER_TILE / 1024; return mb < 1 ? '<1 MB' : '±' + (mb < 10 ? mb.toFixed(1) : Math.round(mb)).toString().replace('.', ',') + ' MB'; }

  let dl = null, panelUpd = null;
  async function storedCount() {
    try {
      const names = (await caches.keys()).filter(k => /-tiles$/.test(k));
      let n = 0; for (const k of names) n += (await (await caches.open(k)).keys()).length;
      return n;
    } catch (e) { return null; }
  }
  function closePanel() {
    const el = document.getElementById('ntmd-panel'); if (el) el.remove();
    try { if (panelUpd) map._gl.off('moveend', panelUpd); } catch (e) {}
    panelUpd = null;
    if (dl) dl.cancel = true;
  }

  window.ntDownloadMapArea = function () { // dipanggil tombol di menu
    if (document.getElementById('ntmd-panel')) { closePanel(); return; }
    const el = document.createElement('div');
    el.id = 'ntmd-panel';
    el.innerHTML = `
      <div class="ntmd-head"><strong>🗺️ Unduh Peta Offline</strong><button type="button" class="secondary ntmd-x" id="ntmd-close">✕</button></div>
      <div class="ntmd-status" id="ntmd-status">Memeriksa peta…</div>
      <div class="ntmd-sub" id="ntmd-sub"></div>
      <div class="ntmd-bar"><i id="ntmd-fill"></i></div>
      <div class="ntmd-sub" id="ntmd-stored"></div>
      <div class="ntmd-btns"><button type="button" class="success" id="ntmd-go">⬇ Unduh area di layar</button></div>
      <div class="ntmd-hint">Geser/zoom peta, angka di atas ikut berubah. Untuk detail jalan, zoom in ke 12 atau lebih lalu unduh. Wilayah luas: unduh bertahap sambil menggeser peta.</div>`;
    document.body.appendChild(el);
    document.getElementById('ntmd-close').onclick = closePanel;
    document.getElementById('ntmd-go').onclick = startDownload;

    const $ = id => document.getElementById(id);
    let state = { ok: false, plan: null, tpl: null };
    const upd = async () => {
      if (dl) return;
      const st = $('ntmd-status'), sub = $('ntmd-sub'), go = $('ntmd-go'); if (!st) return;
      state = { ok: false, plan: null, tpl: null };
      go.disabled = true;
      let ms; try { ms = mapSource(); } catch (e) { ms = {}; }
      if (!ms.tpl) { st.className = 'ntmd-status warn'; st.textContent = '⏳ Peta belum siap. Tunggu peta tampil.'; sub.textContent = ''; }
      else {
        const b = viewBounds(ms.gl), zr = ms.gl.getZoom(), plan = tilePlan(b, zr, ms.src), n = plan.list.length;
        const kmW = (b.e - b.w) * 111.32 * Math.cos(((b.n + b.s) / 2) * Math.PI / 180), kmH = (b.n - b.s) * 110.57;
        const q = plan.hi >= 14 ? 'detail jalan ✅' : (plan.hi >= 12 ? 'detail kota (kurang detail untuk jalan kecil)' : 'gambaran luas saja (zoom in untuk detail jalan)');
        sub.textContent = 'Area di layar ±' + Math.round(kmW) + ' × ' + Math.round(kmH) + ' km • zoom ' + zr.toFixed(1) + ' • tersimpan sampai zoom ' + plan.hi + ': ' + q;
        if (n > MAX_TILES) {
          const k = zoomInNeeded(b, zr, ms.src);
          st.className = 'ntmd-status bad';
          st.textContent = '🔎 Area terlalu luas (' + n.toLocaleString('id-ID') + ' potongan, maks ' + MAX_TILES + '). ' + (k ? 'Perbesar (zoom in) sekitar ' + k + ' tingkat, sampai zoom ±' + Math.ceil(zr + k) + '.' : 'Perbesar peta ke wilayah yang lebih kecil.');
        } else if (!navigator.onLine) {
          st.className = 'ntmd-status warn'; st.textContent = '📴 Tidak ada internet. Unduh hanya bisa saat online.';
        } else if (!(navigator.serviceWorker && navigator.serviceWorker.controller)) {
          st.className = 'ntmd-status warn'; st.textContent = 'ℹ️ Mode offline belum aktif. Muat ulang game sekali saat online.';
        } else {
          st.className = 'ntmd-status good';
          st.textContent = '✅ Muat: ' + n.toLocaleString('id-ID') + ' potongan (' + fmtMB(n) + ', perkiraan).';
          state = { ok: true, plan, tpl: ms.tpl };
          go.disabled = false;
        }
      }
      const sc = await storedCount();
      const stEl = $('ntmd-stored');
      if (stEl) stEl.textContent = sc == null ? '' : 'Tersimpan di perangkat: ' + sc.toLocaleString('id-ID') + ' / ' + CACHE_LIMIT.toLocaleString('id-ID') + ' potongan' + (sc > CACHE_LIMIT * 0.9 ? ' (hampir penuh, yang lama akan tergeser)' : '');
    };
    panelUpd = upd;
    try { map._gl.on('moveend', upd); } catch (e) {}
    upd();

    async function startDownload() {
      if (dl) { dl.cancel = true; return; }
      if (!state.ok) return;
      const plan = state.plan, tpl = state.tpl, go = $('ntmd-go'), fill = $('ntmd-fill'), st = $('ntmd-status');
      dl = { cancel: false };
      go.textContent = '⏹ Batalkan'; go.disabled = false; go.className = 'danger';
      st.className = 'ntmd-status'; st.textContent = '⏳ Mengunduh…';
      let done = 0, fail = 0, idx = 0;
      const urlOf = t => tpl.replace('{z}', t[0]).replace('{x}', t[1]).replace('{y}', t[2]).replace('{ratio}', '').replace('{r}', '');
      const worker = async () => {
        while (!dl.cancel) {
          const t = plan.list[idx++]; if (!t) return;
          const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 15000);
          try { const r = await fetch(urlOf(t), { signal: ctl.signal }); if (!r.ok) fail++; else await r.arrayBuffer(); }
          catch (e) { fail++; }
          clearTimeout(to);
          done++;
          const s2 = $('ntmd-status'); if (s2 && done % 5 === 0) s2.textContent = '⏳ Mengunduh… ' + done + ' / ' + plan.list.length;
          if (fill) fill.style.width = Math.round(done / plan.list.length * 100) + '%';
        }
      };
      await Promise.all([worker(), worker(), worker(), worker(), worker(), worker()]);
      const cancelled = dl.cancel; dl = null;
      if (!$('ntmd-panel')) return;
      go.textContent = '⬇ Unduh area di layar'; go.className = 'success';
      if (fill) fill.style.width = '0%';
      await upd();
      const s3 = $('ntmd-status');
      if (s3) {
        s3.className = 'ntmd-status ' + (cancelled ? 'warn' : (fail ? 'warn' : 'good'));
        s3.textContent = cancelled ? '⏹ Dibatalkan. Yang sudah terunduh tetap tersimpan.'
          : (fail === 0 ? '✅ Selesai: ' + plan.list.length + ' potongan tersimpan untuk offline.' : '⚠️ ' + (plan.list.length - fail) + ' tersimpan, ' + fail + ' gagal (sinyal lemah?). Coba lagi.');
      }
    }
  };
  window._ntTilePlan = tilePlan;

  // dipakai uji
  window._ntDiagLayout = layout;
  window._ntDiagRender = renderDiagram;
})();
