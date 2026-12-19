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
      id: r.id, kind: 'bus', pattern: r.pattern || 'PP', name: r.name, text: r.signageText || 'R', color: r.signageColor || '#0284c7', fg: r.signageTextColor || '#fff',
      seq: (r.nodes || []).filter(n => n.type === 'STOP' && (n.stopId || n.name)).map(n => ({ key: n.stopId || ('n:' + n.name), name: n.name, coords: n.coords, kind: 'bus' })),
      pax: r.paxToday || 0,
      net: (typeof getRouteFinancialMetrics === 'function') ? getRouteFinancialMetrics(r).netProfit : (r.revToday || 0),
      netLabel: 'Laba/Rugi'
    };
  }
  function trainLineData(l) {
    return {
      id: l.id, kind: 'train', pattern: l.pattern || 'PP', name: l.name, text: l.signageText || 'KA', color: l.signageColor || '#0ea5e9', fg: '#fff',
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
    const i = REG.length - 1;
    return `<span style="margin-left:auto;display:inline-flex;gap:5px;flex-wrap:wrap;justify-content:flex-end;">` +
      `<button type="button" class="secondary ntd-open-btn" style="margin-left:0" title="Lihat diagram jaringan kelompok ini" onclick="event.stopPropagation(); ntOpenGroupDiagram(${i})">🗺️ Diagram</button>` +
      `<button type="button" class="secondary ntd-open-btn" style="margin-left:0" title="Buat gambar peta jaringan (garis rute, nama halte, wilayah, daratan) yang bisa disimpan" onclick="event.stopPropagation(); ntOpenSchemeMap(${i})">🖼️ Peta Grafis</button></span>`;
  };
  // data lini satu kelompok (dipakai Peta Grafis, js/38-peta-skema.js)
  window.ntGroupDiagData = function (idx) {
    const g = REG[idx]; if (!g) return null;
    const lines = [];
    g.ids.forEach(id => {
      if (g.kind === 'train') { const l = (gameState.trainLines || []).find(x => x.id === id); if (l) lines.push(trainLineData(l)); }
      else { const r = (gameState.routes || []).find(x => x.id === id); if (r) lines.push(busLineData(r)); }
    });
    return { kind: g.kind, title: g.title, lines };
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
          <span style="display:inline-flex;gap:5px;flex:none;">
            <button class="secondary" style="padding:5px 8px;font-size:11px;" title="Buat gambar peta jaringan yang bisa disimpan" onclick="ntOpenSchemeMap(${idx})">🖼️ Peta Grafis</button>
            <button class="secondary" style="padding:5px 8px;font-size:11px;" title="Fokus peta ke semua jalur kelompok ini" id="ntd-fit">🎯</button>
          </span>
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
  const MAX_TILES = 800, PRESET_MAX = 30000, CACHE_LIMIT = 40000, KB_PER_TILE = 40;
  // Wilayah siap unduh: [id, nama, [barat,timur,utara,selatan], zoom tertinggi]. Zoom 14 = detail jalan.
  const PRESETS = [
    ['jabodetabek', 'Jabodetabek', [106.45, 107.25, -5.95, -6.65], 14],
    ['bandung', 'Bandung Raya', [107.45, 107.85, -6.75, -7.10], 14],
    ['semarang', 'Semarang', [110.25, 110.60, -6.85, -7.15], 14],
    ['yogya', 'Yogyakarta', [110.20, 110.55, -7.65, -7.95], 14],
    ['surabaya', 'Surabaya Raya', [112.40, 113.00, -7.00, -7.60], 14],
    ['medan', 'Medan', [98.50, 98.85, 3.75, 3.40], 14],
    ['makassar', 'Makassar', [119.30, 119.60, -5.00, -5.30], 14],
    ['bali', 'Bali selatan (Denpasar-Badung)', [115.00, 115.45, -8.40, -8.90], 13],
    ['jawa12', 'Pulau Jawa: gambaran luas (zoom ≤12)', [105.0, 114.7, -5.8, -8.9], 12],
    ['jawa13', 'Pulau Jawa: detail kota (zoom ≤13, besar)', [105.0, 114.7, -5.8, -8.9], 13],
    ['id10', 'Seluruh Indonesia: gambaran luas (zoom ≤10)', [95.0, 141.1, 6.2, -11.1], 10]
  ];
  function presetPlan(pr, src) {
    const [w, e, n, s] = pr[2];
    const maxZ = (src && typeof src.maxzoom === 'number') ? src.maxzoom : 14, minZ = (src && typeof src.minzoom === 'number') ? src.minzoom : 0;
    const hi = Math.min(maxZ, pr[3]), list = [];
    for (let z = minZ; z <= hi; z++) {
      const nn = Math.pow(2, z);
      const x1 = Math.max(0, lonToX(w, z)), x2 = Math.min(nn - 1, lonToX(e, z));
      const y1 = Math.max(0, latToY(n, z)), y2 = Math.min(nn - 1, latToY(s, z));
      for (let x = x1; x <= x2; x++) for (let y = y1; y <= y2; y++) list.push([z, x, y]);
    }
    return { list, hi, z0: hi, lo: minZ };
  }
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
  const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
  const TILE_CACHE = 'nt-tiles', STYLE_CACHE = 'nt-style';
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  function viewBounds(gl) { const b = gl.getBounds(); return { w: b.getWest(), e: b.getEast(), n: b.getNorth(), s: b.getSouth() }; }
  function fmtMB(tiles) { const mb = tiles * KB_PER_TILE / 1024; return mb < 1 ? '<1 MB' : '±' + (mb < 10 ? mb.toFixed(1) : Math.round(mb)).toString().replace('.', ',') + ' MB'; }
  function fetchT(url, ms) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
    return fetch(url, { signal: ctl.signal }).finally(() => clearTimeout(t));
  }

  // Cari sumber peta aktif + pola alamat potongan. Tidak bergantung pada properti internal MapLibre:
  // bila pola belum ada di objek sumber, ambil dari TileJSON (sudah tersimpan di cache bila pernah dibuka).
  let srcMemo = null;
  async function resolveSource() {
    const gl = map._gl, st = gl.getStyle();
    const sid = Object.keys(st.sources).find(k => st.sources[k].type === 'vector') || Object.keys(st.sources).find(k => st.sources[k].type === 'raster');
    if (!sid) return {};
    const def = st.sources[sid] || {}, live = gl.getSource(sid) || {};
    const memoKey = sid + '|' + (def.url || '') + '|' + (st.sprite || '');
    if (srcMemo && srcMemo.key === memoKey && srcMemo.tpl) return Object.assign({ gl, st }, srcMemo);
    let tpl = (live.tiles && live.tiles[0]) || (live._options && live._options.tiles && live._options.tiles[0]) || (def.tiles && def.tiles[0]);
    let maxzoom = typeof live.maxzoom === 'number' ? live.maxzoom : (typeof def.maxzoom === 'number' ? def.maxzoom : undefined);
    let minzoom = typeof live.minzoom === 'number' ? live.minzoom : (typeof def.minzoom === 'number' ? def.minzoom : undefined);
    const tjUrl = def.url || live.url || null;
    if (!tpl && tjUrl) {
      try {
        const r = await fetchT(tjUrl, 12000), j = await r.json();
        tpl = j.tiles && j.tiles[0];
        if (maxzoom === undefined && typeof j.maxzoom === 'number') maxzoom = j.maxzoom;
        if (minzoom === undefined && typeof j.minzoom === 'number') minzoom = j.minzoom;
      } catch (e) {}
    }
    const out = { key: memoKey, sid, tpl, src: { maxzoom, minzoom }, tjUrl, vector: def.type === 'vector' };
    if (tpl) srcMemo = out;
    return Object.assign({ gl, st }, out);
  }
  // kunci cache tanpa nomor versi OpenFreeMap (sama dengan sw.js: tileKey)
  const normTile = u => String(u).replace(/^(https:\/\/tiles\.openfreemap\.org\/planet)\/[^\/]+\/(\d+\/\d+\/\d+\.\w+)$/, '$1/$2');
  const urlOfTile = (tpl, t) => tpl.replace('{z}', t[0]).replace('{x}', t[1]).replace('{y}', t[2]).replace('{ratio}', '').replace('{r}', '');

  // berkas pendukung peta vektor: style, TileJSON, ikon (sprite) & huruf (glyph) agar nama jalan/kota tetap tampil offline
  function supportUrls(ms) {
    const out = [];
    if (!ms.vector) return out;
    out.push(STYLE_URL);
    out.push('https://tiles.openfreemap.org/styles/liberty');   // jenis peta "Berwarna" juga harus tersimpan agar tidak kosong saat offline
    if (ms.tjUrl) out.push(ms.tjUrl);
    const st = ms.st;
    if (typeof st.sprite === 'string') ['.json', '.png', '@2x.json', '@2x.png'].forEach(x => out.push(st.sprite + x));
    if (typeof st.glyphs === 'string') {
      const stacks = new Set();
      (st.layers || []).forEach(l => {
        let f = l.layout && l.layout['text-font'];
        if (Array.isArray(f) && f[0] === 'literal' && Array.isArray(f[1])) f = f[1];
        if (Array.isArray(f) && f.length && f.every(x => typeof x === 'string')) stacks.add(f.join(','));
      });
      if (!stacks.size) stacks.add('Open Sans Regular,Arial Unicode MS Regular');
      stacks.forEach(fs => ['0-255', '256-511', '8192-8447'].forEach(r => out.push(st.glyphs.replace('{fontstack}', fs).replace('{range}', r))));
    }
    return [...new Set(out)];
  }

  let dl = null, panelUpd = null;
  async function storedCount() {
    try {
      let n = 0;
      for (const k of (await caches.keys()).filter(k => /-tiles$/.test(k))) n += (await (await caches.open(k)).keys()).length;
      return n;
    } catch (e) { return null; }
  }
  async function coverage(plan, tpl) { // berapa potongan area layar yang SUDAH tersimpan
    try {
      const c = await caches.open(TILE_CACHE); let have = 0;
      for (let i = 0; i < plan.list.length; i += 60) {
        const r = await Promise.all(plan.list.slice(i, i + 60).map(async t => { const u = urlOfTile(tpl, t); return (await c.match(normTile(u), { ignoreVary: true })) || (await c.match(u, { ignoreVary: true })); }));
        r.forEach(x => { if (x) have++; });
      }
      return have;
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
      <select id="ntmd-preset" class="ntmd-sel"><option value="">📍 Area yang tampil di layar</option>${PRESETS.map(p => '<option value="' + p[0] + '">' + p[1] + '</option>').join('')}</select>
      <div class="ntmd-status" id="ntmd-status">Memeriksa peta…</div>
      <div class="ntmd-sub" id="ntmd-sub"></div>
      <div class="ntmd-bar"><i id="ntmd-fill"></i></div>
      <div class="ntmd-sub" id="ntmd-cover"></div>
      <div class="ntmd-sub" id="ntmd-stored"></div>
      <div class="ntmd-btns"><button type="button" class="success" id="ntmd-go">⬇ Unduh area di layar</button><button type="button" class="secondary" id="ntmd-clear" style="margin-top:6px">🗑 Hapus semua peta tersimpan</button></div>
      <div class="ntmd-hint">Pilih wilayah siap pakai di atas (ukuran tampil sebelum unduh), atau pilih "Area yang tampil di layar" lalu geser/zoom peta. Pakai WiFi untuk wilayah besar. Unduhan bisa dilanjutkan; potongan yang sudah ada dilewati.</div>`;
    document.body.appendChild(el);
    document.getElementById('ntmd-close').onclick = closePanel;
    document.getElementById('ntmd-go').onclick = startDownload;

    const $ = id => document.getElementById(id);
    let state = { ok: false, plan: null, ms: null };
    let updSeq = 0;
    const upd = async () => {
      if (dl) return;
      const seq = ++updSeq;
      const st = $('ntmd-status'), sub = $('ntmd-sub'), go = $('ntmd-go'); if (!st) return;
      state = { ok: false, plan: null, ms: null };
      go.disabled = true;
      let ms; try { ms = await resolveSource(); } catch (e) { ms = {}; }
      if (seq !== updSeq || !$('ntmd-status')) return;
      if (!ms.tpl) { st.className = 'ntmd-status warn'; st.textContent = '⏳ Peta belum siap. Tunggu peta tampil, lalu geser sedikit.'; sub.textContent = ''; $('ntmd-cover').textContent = ''; }
      else {
        const prSel = $('ntmd-preset') ? $('ntmd-preset').value : '', pr = PRESETS.find(p => p[0] === prSel) || null;
        const b = pr ? { w: pr[2][0], e: pr[2][1], n: pr[2][2], s: pr[2][3] } : viewBounds(ms.gl), zr = pr ? pr[3] : ms.gl.getZoom(), plan = pr ? presetPlan(pr, ms.src) : tilePlan(b, zr, ms.src), n = plan.list.length;
        const kmW = (b.e - b.w) * 111.32 * Math.cos(((b.n + b.s) / 2) * Math.PI / 180), kmH = (b.n - b.s) * 110.57;
        const q = plan.hi >= 14 ? 'detail jalan ✅' : (plan.hi >= 12 ? 'detail kota (kurang detail untuk jalan kecil)' : 'gambaran luas saja (zoom in untuk detail jalan)');
        sub.textContent = 'Area di layar ±' + Math.round(kmW) + ' × ' + Math.round(kmH) + ' km • zoom ' + zr.toFixed(1) + ' • tersimpan sampai zoom ' + plan.hi + ': ' + q;
        if (pr) sub.textContent = pr[1] + ' • ±' + Math.round(kmW) + ' × ' + Math.round(kmH) + ' km • tersimpan sampai zoom ' + plan.hi + ': ' + q;
        if (n > (pr ? PRESET_MAX : MAX_TILES)) {
          const k = pr ? null : zoomInNeeded(b, zr, ms.src);
          st.className = 'ntmd-status bad';
          st.textContent = '🔎 Area terlalu luas (' + n.toLocaleString('id-ID') + ' potongan, maks ' + MAX_TILES + '). ' + (k ? 'Perbesar (zoom in) sekitar ' + k + ' tingkat, sampai zoom ±' + Math.ceil(zr + k) + '.' : 'Perbesar peta ke wilayah yang lebih kecil.');
          $('ntmd-cover').textContent = '';
        } else if (!window.caches) {
          st.className = 'ntmd-status bad'; st.textContent = '⚠️ Penyimpanan offline tidak tersedia. Buka game lewat alamat https:// (bukan file).';
        } else {
          const have = await coverage(plan, ms.tpl);
          if (seq !== updSeq || !$('ntmd-status')) return;
          const cv = $('ntmd-cover');
          if (cv) cv.textContent = have == null ? '' : (have >= n ? '✅ Seluruh area layar ini sudah tersimpan untuk offline.' : 'Sudah tersimpan di area ini: ' + have.toLocaleString('id-ID') + ' / ' + n.toLocaleString('id-ID') + ' potongan.');
          if (navigator.onLine === false) {
            st.className = 'ntmd-status warn'; st.textContent = '📴 Tidak ada internet. Unduh hanya bisa saat online.';
          } else if (have != null && have >= n && !ms.vector) {
            st.className = 'ntmd-status good'; st.textContent = '✅ Area ini sudah lengkap tersimpan.';
            state = { ok: true, plan, ms }; go.disabled = false;
          } else {
            st.className = 'ntmd-status good';
            const rest = have == null ? n : n - have;
            st.textContent = '✅ Siap: ' + rest.toLocaleString('id-ID') + ' potongan baru (' + fmtMB(rest) + ', perkiraan).';
            state = { ok: true, plan, ms }; go.disabled = false;
          }
        }
      }
      const sc = await storedCount();
      const stEl = $('ntmd-stored');
      if (stEl) stEl.textContent = sc == null ? '' : 'Tersimpan di perangkat: ' + sc.toLocaleString('id-ID') + ' / ' + CACHE_LIMIT.toLocaleString('id-ID') + ' potongan' + (sc > CACHE_LIMIT * 0.9 ? ' (hampir penuh, yang lama akan tergeser)' : '');
    };
    panelUpd = upd;
    $('ntmd-preset').onchange = () => upd();
    $('ntmd-clear').onclick = async () => {
      if (dl) return;
      if (!confirm('Hapus SEMUA peta offline yang tersimpan di perangkat ini? (Peta akan diunduh lagi saat online)')) return;
      try { await caches.delete(TILE_CACHE); await caches.delete(STYLE_CACHE); } catch (e) {}
      upd();
    };
    try { map._gl.on('moveend', upd); } catch (e) {}
    upd();

    async function startDownload() {
      if (dl) { dl.cancel = true; return; }
      if (!state.ok) return;
      const plan = state.plan, ms = state.ms, tpl = ms.tpl, go = $('ntmd-go'), fill = $('ntmd-fill'), st = $('ntmd-status');
      dl = { cancel: false };
      go.textContent = '⏹ Batalkan'; go.disabled = false; go.className = 'danger';
      st.className = 'ntmd-status'; st.textContent = '⏳ Menyiapkan…';
      try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {} // cegah browser menghapus peta saat memori penuh
      let tc, sc;
      try { tc = await caches.open(TILE_CACHE); sc = await caches.open(STYLE_CACHE); }
      catch (e) { dl = null; go.textContent = '⬇ Unduh area di layar'; go.className = 'success'; st.className = 'ntmd-status bad'; st.textContent = '⚠️ Penyimpanan offline ditolak browser.'; return; }

      let quotaHit = false;
      // ambil satu alamat -> simpan langsung ke cache (tidak bergantung pada service worker). Ulang 2x bila sinyal lemah.
      const grab = async (cache, url, ms2) => {
        const key = normTile(url);
        try { if (await cache.match(key, { ignoreVary: true }) || (key !== url && await cache.match(url, { ignoreVary: true }))) return 'have'; } catch (e) {}
        for (let k = 0; k < 3 && !dl.cancel; k++) {
          try {
            const r = await fetchT(url, ms2);
            if (r.ok) { try { await cache.put(key, r); } catch (e) { if (e && e.name === 'QuotaExceededError') { quotaHit = true; return 'quota'; } return 'fail'; } return 'new'; }
            if (r.status === 404 || r.status === 403) return 'miss';   // tidak ada (mis. glyph tak dipakai): bukan kegagalan sinyal
          } catch (e) { /* timeout / putus */ }
          await sleep(700 * (k + 1));
        }
        return 'fail';
      };

      // 1) berkas pendukung (style, ikon, huruf) -> label & ikon peta tetap tampil offline
      const sup = supportUrls(ms);
      let supFail = 0;
      for (let i = 0; i < sup.length && !dl.cancel; i++) {
        const s2 = $('ntmd-status'); if (s2) s2.textContent = '⏳ Menyimpan style & huruf peta… ' + (i + 1) + ' / ' + sup.length;
        const r = await grab(sc, sup[i], 15000);
        if (r === 'fail') supFail++;
      }

      // 2) potongan peta
      let done = 0, fail = 0, idx = 0;
      const total = plan.list.length;
      const worker = async () => {
        while (!dl.cancel && !quotaHit) {
          const t = plan.list[idx++]; if (!t) return;
          const r = await grab(tc, urlOfTile(tpl, t), 15000);
          if (r === 'fail') fail++;
          done++;
          const s2 = $('ntmd-status'); if (s2 && done % 4 === 0) s2.textContent = '⏳ Mengunduh potongan peta… ' + done + ' / ' + total;
          if (fill) fill.style.width = Math.round(done / total * 100) + '%';
        }
      };
      await Promise.all([worker(), worker(), worker(), worker()]);
      const cancelled = dl.cancel; dl = null;
      if (!$('ntmd-panel')) return;
      go.textContent = '⬇ Unduh area di layar'; go.className = 'success';
      if (fill) fill.style.width = '0%';
      await upd();
      const s3 = $('ntmd-status');
      if (s3) {
        const bad = fail > 0 || supFail > 0;
        s3.className = 'ntmd-status ' + (quotaHit ? 'bad' : (cancelled || bad ? 'warn' : 'good'));
        s3.textContent = quotaHit ? '⚠️ Penyimpanan HP penuh. Kosongkan ruang lalu coba lagi (yang sudah terunduh tetap tersimpan).'
          : cancelled ? '⏹ Dibatalkan. Yang sudah terunduh tetap tersimpan; tekan Unduh lagi untuk melanjutkan.'
          : (!bad ? '✅ Selesai: ' + total + ' potongan peta tersimpan untuk offline.' : '⚠️ ' + (total - fail) + ' tersimpan, ' + fail + (supFail ? ' (+' + supFail + ' pelengkap)' : '') + ' gagal (sinyal lemah?). Tekan Unduh lagi untuk melengkapi.');
      }
    }
  };
  window._ntTilePlan = tilePlan;

  // dipakai uji
  window._ntDiagLayout = layout;
  window._ntDiagRender = renderDiagram;
})();
