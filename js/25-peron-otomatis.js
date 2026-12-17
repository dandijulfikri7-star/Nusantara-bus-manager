/* ===== Stasiun Dilewati (skip) + Peron Tambahan Otomatis untuk menyalip =====
   - Editor rute baru (draf): stasiun yang dilewati ditandai di peta + tombol "+Peron" & "Tambah Peron Otomatis".
   - Lini yang sudah jadi (info/edit lini kereta): kotak "Stasiun yang Dilewati" dengan tombol yang sama.
   Aturan game: kereta ekspres hanya bisa menyalip kereta yang sedang berhenti di stasiun berperon >= 3. */
(function () {
  'use strict';
  const FALLBACK_TIERS = [2, 3, 4, 6];
  const SKIP_TOL_M = 60;          // stasiun dianggap dilewati bila jaraknya ke jalur lini <= 60 m
  const OVERTAKE_MIN = 3;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const stById = id => (gameState.trainStations || []).find(s => s.id === id);
  const plat = st => st.platforms || 2;
  const tiers = () => (typeof PLATFORM_TIERS !== 'undefined' && PLATFORM_TIERS) || FALLBACK_TIERS;
  const nextTier = p => tiers().find(x => x > p) || null;
  const costTo = (st, to) => Math.round(3500000 * (to - plat(st)) * getRailDifficultyMult());
  const money = rp => (typeof formatJtOrM === 'function' ? formatJtOrM(rp) : 'Rp ' + rp.toLocaleString('id-ID'));
  const servedBy = (stId, exceptLineId) => (gameState.trainLines || []).filter(l => l.id !== exceptLineId && (l.nodes || []).some(n => n.type === 'STATION' && n.stationId === stId));

  const css = document.createElement('style');
  css.textContent = [
    '.pn-box{background:#0f2236;border:1px solid #38bdf8;border-radius:8px;padding:6px 8px;margin:6px 0;font-size:10.5px;color:#cbd5e1}',
    '.pn-head{font-weight:700;color:#38bdf8;margin-bottom:4px}',
    '.pn-sum{background:#0f2236;border:1px solid #38bdf8;border-radius:7px;padding:5px 7px;margin:0 0 6px;font-size:10px;color:#cbd5e1;display:flex;flex-direction:column;gap:4px}',
    '.pn-row{background:#132338;border:1px dashed #38bdf8;border-radius:6px;padding:4px 7px;margin:3px 0;display:flex;flex-wrap:wrap;align-items:center;gap:5px;font-size:9.8px}',
    '.pn-row .pn-nm{flex:1 1 130px;color:#7dd3fc}',
    '.pn-chip{padding:1px 6px;border-radius:9px;font-size:9px;font-weight:700;white-space:nowrap}',
    '.pn-ok{background:#14532d;color:#86efac}.pn-no{background:#78350f;color:#fcd34d}.pn-na{background:#334155;color:#cbd5e1}',
    '.pn-box button,.pn-sum button,.pn-row button{padding:2px 7px;font-size:9.5px}',
    '.pn-note{font-size:9px;color:#94a3b8;flex:1 0 100%}',
    '.pn-ringw{pointer-events:none!important}',
    '.pn-ring{width:34px;height:34px;border-radius:50%;border:3px dashed #f59e0b;background:rgba(245,158,11,.12);box-sizing:border-box}',
    '.pn-ring.ok{border-color:#22c55e;background:rgba(34,197,94,.12)}'
  ].join('');
  document.head.appendChild(css);

  // ---------- analisis ----------
  function analyze(ids, exceptLineId) {
    return ids.map(id => stById(id)).filter(Boolean).map(st => {
      const others = servedBy(st.id, exceptLineId);
      const p = plat(st), can = p >= OVERTAKE_MIN, nx = nextTier(p);
      const need = !can && others.length > 0;                // ada kereta lain yang berhenti di sini -> perlu peron agar bisa disalip
      return { st, p, can, others, need, nx, to: can ? null : OVERTAKE_MIN, cost: can ? 0 : costTo(st, OVERTAKE_MIN), nextCost: nx ? costTo(st, nx) : 0 };
    });
  }

  // ---------- tambah peron ----------
  function applyPlatforms(st, to) {
    const cost = costTo(st, to);
    if (gameState.money < cost) return { ok: false, cost };
    gameState.money -= cost;
    if (gameState.financeToday) gameState.financeToday.infraExpense = (gameState.financeToday.infraExpense || 0) + cost;
    st.platforms = to;
    try {
      if (st.marker && typeof map !== 'undefined' && map) {
        st.marker.setIcon(buildTrainStationDivIcon(st, map.getZoom(), false));
        st.marker.setTooltipContent(`<b>🚉 ${st.name}</b><br>Peron: <b>${st.platforms} Jalur Peron</b> (${st.coachLength} Gerbong)`);
      }
    } catch (e) {}
    return { ok: true, cost };
  }
  function afterChange() {
    try { updateHUD(); } catch (e) {}
    try { if (typeof renderRailBuilderTabContent === 'function') renderRailBuilderTabContent(); } catch (e) {}
    try { saveGameToLocalStorage(false); } catch (e) {}
  }
  window.pnAddPlatform = function (stId) {          // satu tingkat (2→3→4→6)
    const st = stById(stId); if (!st) return;
    const to = nextTier(plat(st));
    if (!to) { showToast('Peron sudah maksimal (6).'); return; }
    const r = applyPlatforms(st, to);
    if (!r.ok) { showToast(`Kas PO tidak cukup menambah peron (butuh ${money(r.cost)})!`); return; }
    showToast(`🛤️ ${st.name}: ${to} peron (${money(r.cost)})${to >= OVERTAKE_MIN ? ' — ekspres bisa menyalip di sini' : ''}`);
    afterChange(); refreshAll();
  };
  window.pnAuto = function (ids, exceptLineId) {   // semua stasiun yang perlu -> minimal 3 peron
    const items = analyze(ids, exceptLineId).filter(x => x.need);
    if (!items.length) { showToast('Tidak ada stasiun yang perlu peron tambahan.'); return; }
    let n = 0, total = 0, stopped = false;
    for (const it of items) {
      const r = applyPlatforms(it.st, it.to);
      if (!r.ok) { stopped = true; break; }
      n++; total += r.cost;
    }
    showToast(n ? `🛤️ ${n} stasiun kini ≥3 peron (${money(total)}).` + (stopped ? ' Sisanya batal: kas tidak cukup.' : '') : 'Kas PO tidak cukup untuk menambah peron.');
    if (n) afterChange();
    refreshAll();
  };

  // ---------- sorot di peta ----------
  let rings = [], ringTimer = 0, ringKeepAlive = 0;
  function clearRings() {
    rings.forEach(m => { try { m.remove(); } catch (e) {} }); rings = [];
    if (ringTimer) { clearTimeout(ringTimer); ringTimer = 0; }
    if (ringKeepAlive) { clearInterval(ringKeepAlive); ringKeepAlive = 0; }
  }
  function showRings(items, ms, guard) {
    clearRings();
    if (typeof map === 'undefined' || !map || !items.length) return;
    items.forEach(it => {
      try {
        const m = L.marker(it.st.coords, {
          icon: L.divIcon({ className: 'pn-ringw', html: `<div class="pn-ring ${it.can ? 'ok' : ''}"></div>`, iconSize: [34, 34], iconAnchor: [17, 17] }),
          zIndexOffset: 730, interactive: false
        }).addTo(map);
        rings.push(m);
      } catch (e) {}
    });
    if (ms) ringTimer = setTimeout(clearRings, ms);
    if (guard) ringKeepAlive = setInterval(() => { if (!guard()) clearRings(); }, 1500);   // hilang bila panel ditutup
  }

  // ---------- 1) Editor rute draf ----------
  function enhanceDraft() {
    const box = document.getElementById('draft-rail-nodes-list');
    if (!box) { clearRings(); return; }
    box.querySelectorAll('.pn-sum,.pn-act').forEach(e => e.remove());
    const btns = [...box.querySelectorAll('button[onclick^="insertSkippedStationIntoDraft("]')];
    const ids = [];
    btns.forEach(b => { const m = /'([^']+)'\)\s*$/.exec(b.getAttribute('onclick') || ''); if (m) ids.push(m[1]); });
    if (!ids.length) { clearRings(); return; }
    const items = analyze(ids);
    const byId = {}; items.forEach(it => { byId[it.st.id] = it; });
    btns.forEach(b => {
      const m = /'([^']+)'\)\s*$/.exec(b.getAttribute('onclick') || ''); const it = m && byId[m[1]]; if (!it) return;
      const row = b.parentElement; row.style.flexWrap = 'wrap';
      const act = document.createElement('span'); act.className = 'pn-act'; act.style.cssText = 'display:inline-flex;gap:4px;align-items:center;flex-wrap:wrap';
      act.innerHTML = rowActHtml(it);
      row.insertBefore(act, b);
      const note = document.createElement('div'); note.className = 'pn-note pn-act'; note.textContent = noteText(it); row.appendChild(note);
    });
    box.insertBefore(sumHtml(items, null), box.firstChild);
    showRings(items, 0, () => { const b2 = document.getElementById('draft-rail-nodes-list'); return !!(b2 && b2.offsetParent !== null && b2.querySelector('button[onclick^="insertSkippedStationIntoDraft("]')); });
  }
  function rowActHtml(it) {
    const chip = it.can ? `<span class="pn-chip pn-ok">✅ ${it.p} peron</span>` : `<span class="pn-chip ${it.need ? 'pn-no' : 'pn-na'}">${it.p} peron</span>`;
    const btn = it.nx ? `<button type="button" class="warning" onclick="pnAddPlatform('${it.st.id}')" title="Tambah peron">🛤️ +Peron (${money(it.nextCost)})</button>` : '';
    return chip + btn;
  }
  function noteText(it) {
    if (it.can) return it.others.length ? `Ekspres bisa menyalip kereta ${it.others.map(l => l.name).join(', ')} yang berhenti di sini.` : 'Sudah ≥3 peron (siap untuk menyalip).';
    if (it.need) return `⚠️ ${it.p} peron: ekspres belum bisa menyalip ${it.others.map(l => l.name).join(', ')} yang berhenti di sini. Tambah jadi ≥3 peron.`;
    return 'Belum ada lini lain yang berhenti di sini, peron tambahan belum diperlukan.';
  }
  function sumHtml(items, lineId) {
    const need = items.filter(x => x.need), tot = need.reduce((a, x) => a + x.cost, 0);
    const d = document.createElement('div'); d.className = 'pn-sum';
    const ids = JSON.stringify(items.map(x => x.st.id)).replace(/"/g, '&quot;');
    d.innerHTML = `<div><b>👀 ${items.length} stasiun dilewati</b> • ${need.length ? `<b style="color:#fcd34d">${need.length} perlu peron</b> agar ekspres bisa menyalip` : '<b style="color:#86efac">semua aman untuk menyalip</b>'}</div>`
      + (need.length ? `<button type="button" class="success" style="width:100%" onclick='pnAuto(${ids}, ${lineId ? JSON.stringify(lineId).replace(/"/g, '&quot;') : 'null'})'>🛤️ Tambah Peron Otomatis (${need.length} stasiun → 3 peron • ${money(tot)})</button>` : '')
      + `<div class="pn-note" style="flex:none">Lingkaran di peta: oranye = perlu peron, hijau = sudah bisa menyalip.</div>`;
    return d;
  }
  if (typeof renderDraftRailNodesList === 'function') {
    const _r = renderDraftRailNodesList;
    renderDraftRailNodesList = function () { const r = _r.apply(this, arguments); try { enhanceDraft(); } catch (e) { console.warn(e); } return r; };
  }

  // ---------- 2) Lini yang sudah jadi ----------
  function skippedOfLine(line) {
    const pc = line.pathCoords || [];
    if (pc.length < 2 || !window.RelFix) return [];
    const path = line.pattern === 'LOOP' ? pc : pc.slice(0, Math.ceil(pc.length / 2) + 1);   // PP: hanya perjalanan berangkat
    const nodes = (line.nodes || []).filter(n => n.type === 'STATION');
    const nodeIds = new Set(nodes.map(n => n.stationId));
    const nodeS = nodes.map(n => { const h = RelFix.nearestOnPolyline(path, n.coords); return h ? h.s : 0; });
    // daftar pemberhentian bisa memuat perjalanan pulang: hanya pakai bagian berangkat (jarak di jalur terus naik)
    let fwdN = nodes.length;
    if (line.pattern !== 'LOOP') { for (let i = 1; i < nodeS.length; i++) { if (nodeS[i] < nodeS[i - 1] - 50) { fwdN = i; break; } } }
    const out = [];
    (gameState.trainStations || []).forEach(st => {
      if (nodeIds.has(st.id)) return;
      const h = RelFix.nearestOnPolyline(path, st.coords);
      if (!h || h.d > SKIP_TOL_M) return;
      let after = -1; for (let i = 0; i < fwdN; i++) { if (nodeS[i] <= h.s + 1) after = i; }
      out.push({ id: st.id, s: h.s, after });
    });
    out.sort((a, b) => a.s - b.s);
    return out;
  }
  function renderInfoBox(lineId) {
    const holder = document.getElementById('pn-skip-box'); if (!holder) return;
    const line = (gameState.trainLines || []).find(l => l.id === lineId); if (!line) { holder.remove(); return; }
    const sk = skippedOfLine(line);
    if (!sk.length) { holder.innerHTML = ''; holder.style.display = 'none'; clearRings(); return; }
    holder.style.display = '';
    const items = analyze(sk.map(x => x.id), line.id);
    const pos = {}; sk.forEach(x => { pos[x.id] = x.after; });
    const nodes = (line.nodes || []).filter(n => n.type === 'STATION');
    const sum = sumHtml(items, line.id);
    holder.innerHTML = `<div class="pn-head">🚉 Stasiun yang Dilewati Lini Ini (${items.length})</div>`;
    holder.appendChild(sum);
    items.forEach(it => {
      const a = nodes[pos[it.st.id]], b = nodes[pos[it.st.id] + 1];
      const between = a && b ? `antara ${esc(a.name)} → ${esc(b.name)}` : a ? `setelah ${esc(a.name)}` : '';
      const row = document.createElement('div'); row.className = 'pn-row';
      row.innerHTML = `<span class="pn-nm"><b>${esc(it.st.name)}</b><br><span style="color:#94a3b8">${between}</span></span>`
        + `<span class="pn-act" style="display:inline-flex;gap:4px;align-items:center;flex-wrap:wrap">${rowActHtml(it)}</span>`
        + `<button type="button" class="success" onclick="pnStopHere('${line.id}','${it.st.id}')">+ Ikut Berhenti</button>`
        + `<div class="pn-note">${esc(noteText(it))}</div>`;
      holder.appendChild(row);
    });
    const bar = document.createElement('div'); bar.style.cssText = 'display:flex;gap:5px;margin-top:4px';
    bar.innerHTML = `<button type="button" class="secondary" style="flex:1" onclick="pnShowOnMap('${line.id}')">📍 Sorot di Peta</button>`;
    holder.appendChild(bar);
  }
  window.pnShowOnMap = function (lineId) {
    const line = (gameState.trainLines || []).find(l => l.id === lineId); if (!line) return;
    const items = analyze(skippedOfLine(line).map(x => x.id), lineId);
    if (!items.length) return;
    try { if (typeof closeModal === 'function') closeModal('lini-modal'); } catch (e) {}
    showRings(items, 20000, null);
    try { const c = items[0].st.coords; map.flyTo([c[0], c[1]], Math.min(map.getZoom(), 13), { duration: 0.8 }); } catch (e) {}
    showToast('📍 Lingkaran oranye = stasiun dilewati yang perlu peron; hijau = sudah bisa menyalip (hilang otomatis).');
  };
  window.pnStopHere = function (lineId, stId) {
    const line = (gameState.trainLines || []).find(l => l.id === lineId), st = stById(stId); if (!line || !st) return;
    const sk = skippedOfLine(line).find(x => x.id === stId);
    const idx = sk ? sk.after + 1 : line.nodes.length;
    const nodesIdx = []; (line.nodes || []).forEach((n, i) => { if (n.type === 'STATION') nodesIdx.push(i); });
    const at = idx <= 0 ? (nodesIdx.length ? nodesIdx[0] : 0) : (idx > nodesIdx.length ? line.nodes.length : nodesIdx[idx - 1] + 1);
    line.nodes.splice(at, 0, { type: 'STATION', stationId: st.id, name: st.name, coords: [...st.coords], elevation: st.elevation || 0 });
    showToast(`🚉 ${st.name} ditambahkan sebagai pemberhentian lini.`);
    try { openTrainLineDetailModal(lineId); } catch (e) {}
  };
  function refreshAll() {
    try { if (document.getElementById('draft-rail-nodes-list') && typeof renderDraftRailNodesList === 'function' && rings.length) { renderDraftRailNodesList(); } } catch (e) {}
    try { const id = window._trainInfoLineId; if (id && document.getElementById('pn-skip-box')) renderInfoBox(id); } catch (e) {}
  }
  if (typeof openTrainLineDetailModal === 'function') {
    const _o = openTrainLineDetailModal;
    openTrainLineDetailModal = function (id) {
      const r = _o.apply(this, arguments);
      try {
        const body = document.getElementById('lini-modal-body'); if (!body) return r;
        const old = document.getElementById('pn-skip-box'); if (old) old.remove();
        const holder = document.createElement('div'); holder.id = 'pn-skip-box'; holder.className = 'pn-box';
        const save = body.querySelector('button[onclick^="saveTrainLineEditsFromInfoRute("]');
        if (save && save.parentNode) save.parentNode.insertBefore(holder, save); else body.appendChild(holder);
        renderInfoBox(id);
      } catch (e) { console.warn(e); }
      return r;
    };
  }
  window.PeronOtomatis = { analyze, skippedOfLine };
})();
