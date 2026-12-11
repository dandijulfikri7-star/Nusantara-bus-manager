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

  // dipakai uji
  window._ntDiagLayout = layout;
  window._ntDiagRender = renderDiagram;
})();
