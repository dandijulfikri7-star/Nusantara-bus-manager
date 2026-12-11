/* ===== Kotak Pesan (Inbox): Info & Peringatan + riwayat pesan ===== */
(function () {
  'use strict';
  const MAX_MSG = 200;
  const CATS = [['ALL', 'Semua'], ['KEU', '💰 Keuangan'], ['PEMDA', '🏛️ Pemda'], ['ARMADA', '🚌 Armada'], ['INFO', 'ℹ️ Info']];
  const ui = { view: 'WARN', cat: 'ALL' };
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const box = () => (gameState.inbox = gameState.inbox || []);
  const stamp = () => { try { return `Hari ${gameState.day} • ${document.getElementById('hud-clock').innerText}`; } catch (e) { return ''; } };

  function catOf(msg) {
    if (/subsidi|pemda|hibah|lencana|tier/i.test(msg)) return 'PEMDA';
    if (/rp |kas|untung|rugi|bayar|pendapatan|biaya|jual|beli/i.test(msg)) return 'KEU';
    if (/armada|bus |kereta|rangkaian|pesawat|kapal|servis|rusak|mogok|kondisi/i.test(msg)) return 'ARMADA';
    return 'INFO';
  }
  // Semua toast dicatat agar bisa dibaca ulang; pesan sama berturut-turut digabung
  window.inboxLogToast = function (msg) {
    if (!window.gameState || !msg) return;
    const b = box(), last = b[0];
    if (last && last.text === msg) { last.n = (last.n || 1) + 1; last.at = stamp(); last.read = false; }
    else b.unshift({ text: String(msg), cat: catOf(msg), at: stamp(), read: false });
    if (b.length > MAX_MSG) b.length = MAX_MSG;
    updateInboxBadge();
  };
  window.inboxPost = function (cat, text) { window.inboxLogToast(text); const m = box()[0]; if (m) m.cat = cat; };

  // ---- Peringatan langsung: dihitung dari kondisi game, otomatis hilang saat beres ----
  function collectWarnings() {
    const W = [];
    const full = (gameState.stops || []).filter(s => s.isFull);
    if (full.length) W.push({ lvl: 'red', icon: '🚏', title: `${full.length} halte penuh`, desc: 'Penumpang tidak bisa menunggu lagi. Tambah armada atau perapat headway.', items: full.slice(0, 30).map(s => ({ label: s.name, go: () => { map.flyTo(s.coords, 16); openStopInspector(s.id); } })) });
    const bad = (gameState.buses || []).filter(b => b.condition < 45);
    if (bad.length) W.push({ lvl: 'amber', icon: '🔧', title: `${bad.length} bus kondisi rendah (< 45%)`, desc: 'Lebih sering mogok & lambat. Kirim ke servis.', items: bad.slice(0, 30).map(b => ({ label: `${b.code || b.id} • ${Math.round(b.condition)}%`, go: () => openBusInspector(b.id) })) });
    if (gameState.money < 0) W.push({ lvl: 'red', icon: '💸', title: 'Kas PO negatif', desc: 'Kurangi biaya atau jual aset yang tidak menguntungkan.', items: [{ label: 'Buka laporan keuangan', go: () => switchTab('finance') }] });
    try {
      const net = getTodayFinancialTotals().netOperating;
      if (net < 0 && gameState.money >= 0) W.push({ lvl: 'amber', icon: '📉', title: 'Operasional hari ini rugi', desc: 'Pendapatan belum menutup biaya hari ini.', items: [{ label: 'Lihat rincian', go: () => switchTab('finance') }] });
    } catch (e) {}
    const idleRoutes = (gameState.routes || []).filter(r => !(gameState.buses || []).some(b => b.routeId === r.id || (b.route && b.route.id === r.id)));
    if (idleRoutes.length) W.push({ lvl: 'amber', icon: '🧭', title: `${idleRoutes.length} trayek bus tanpa armada`, desc: 'Trayek ini tidak mengangkut penumpang.', items: idleRoutes.slice(0, 30).map(r => ({ label: r.signageText || r.name, go: () => { try { openLiniDetailModal(r.id); } catch (e) { switchTab('trayek'); } } })) });
    const since = (gameState.day || 0) - (gameState.lastBackupDay || 0);
    if (since >= 7) W.push({ lvl: 'blue', icon: '💾', title: `Belum backup save selama ${since} hari game`, desc: 'Data browser bisa hilang jika cache dibersihkan. Unduh file save ke penyimpanan HP.', items: [{ label: '⬇️ Unduh save sekarang', go: () => exportSaveFile() }] });
    return W;
  }
  let lastWarn = [];
  function updateInboxBadge() {
    const el = document.getElementById('inbox-badge');
    if (!el || !window.gameState) return;
    const n = lastWarn.filter(w => w.lvl === 'red').length + box().filter(m => !m.read).length;
    el.style.display = n ? '' : 'none';
    el.textContent = n > 99 ? '99+' : n;
    el.style.background = lastWarn.some(w => w.lvl === 'red') ? '#ef4444' : '#0ea5e9';
  }
  setInterval(() => {
    if (!window.gameState) return;
    try { lastWarn = collectWarnings(); } catch (e) {}
    updateInboxBadge();
    if (document.getElementById('inbox-overlay') && ui.view === 'WARN') render();
  }, 4000);

  const COL = { red: '#ef4444', amber: '#f59e0b', blue: '#38bdf8' };
  let goFns = [];
  function render() {
    const body = document.getElementById('inbox-body');
    if (!body) return;
    goFns = [];
    document.querySelectorAll('#inbox-overlay [data-v]').forEach(p => p.classList.toggle('active', p.dataset.v === ui.view));
    if (ui.view === 'WARN') {
      if (!lastWarn.length) { body.innerHTML = '<p style="text-align:center; color:#4ade80; font-size:12px; padding:20px;">✅ Tidak ada peringatan. Semua berjalan lancar!</p>'; return; }
      body.innerHTML = lastWarn.map((w, wi) => `<details class="card" style="border-color:${COL[w.lvl]}; margin-bottom:6px;" ${wi === 0 ? 'open' : ''}>
          <summary style="cursor:pointer; font-size:12px; font-weight:700; color:${COL[w.lvl]};">${w.icon} ${esc(w.title)}</summary>
          <div style="font-size:10.5px; color:#94a3b8; margin:4px 0;">${esc(w.desc)}</div>
          <div style="display:flex; flex-direction:column; gap:3px;">${w.items.map(it => { goFns.push(it.go); return `<button class="secondary" style="text-align:left; font-size:10.5px; padding:4px 8px;" onclick="inboxGo(${goFns.length - 1})">${esc(it.label)} ›</button>`; }).join('')}</div></details>`).join('');
    } else {
      const list = box().filter(m => ui.cat === 'ALL' || m.cat === ui.cat);
      const chips = `<div class="filter-row" style="margin-bottom:6px;">${CATS.map(([k, l]) => `<span class="pill${ui.cat === k ? ' active' : ''}" onclick="inboxCat('${k}')">${l}</span>`).join('')}</div>`;
      body.innerHTML = chips + (list.length ? list.map(m => `<div style="padding:6px 4px; border-bottom:1px solid #1e293b; ${m.read ? 'opacity:.7;' : ''}">
          <div style="font-size:11.5px; color:#e2e8f0;">${m.read ? '' : '<span style="color:#38bdf8;">● </span>'}${esc(m.text)}${m.n > 1 ? ` <span style="color:#64748b;">×${m.n}</span>` : ''}</div>
          <div style="font-size:9.5px; color:#64748b;">${esc(m.at)}</div></div>`).join('') : '<p style="text-align:center; color:#94a3b8; font-size:11px; padding:16px;">Belum ada pesan.</p>');
      box().forEach(m => { if (ui.cat === 'ALL' || m.cat === ui.cat) m.read = true; });
      updateInboxBadge();
    }
  }
  window.inboxGo = (i) => { const f = goFns[i]; closeInbox(); try { f && f(); } catch (e) {} };
  window.inboxCat = (k) => { ui.cat = k; render(); };
  window.inboxView = (v) => { ui.view = v; render(); };
  function closeInbox() { const o = document.getElementById('inbox-overlay'); if (o) o.remove(); }
  window.closeInbox = closeInbox;
  window.openInbox = function () {
    try { lastWarn = collectWarnings(); } catch (e) {}
    closeInbox();
    const ov = document.createElement('div');
    ov.id = 'inbox-overlay';
    ov.style.cssText = 'position:fixed; inset:0; z-index:99998; background:rgba(2,6,23,.8); display:flex; align-items:center; justify-content:center; padding:12px;';
    ov.onclick = (e) => { if (e.target === ov) closeInbox(); };
    ov.innerHTML = `<div style="background:#0f172a; border:1px solid #334155; border-radius:12px; width:100%; max-width:520px; max-height:85vh; display:flex; flex-direction:column; overflow:hidden;">
      <div style="display:flex; justify-content:space-between; align-items:center; padding:10px 12px; border-bottom:1px solid #334155;">
        <strong style="font-size:13px; color:#38bdf8;">📬 Kotak Pesan</strong>
        <button class="secondary" style="padding:3px 9px;" onclick="closeInbox()">✕</button></div>
      <div class="filter-row" style="padding:8px 12px 0;">
        <span class="pill" data-v="WARN" onclick="inboxView('WARN')">⚠️ Info & Peringatan</span>
        <span class="pill" data-v="MSG" onclick="inboxView('MSG')">💬 Riwayat Pesan</span></div>
      <div id="inbox-body" style="padding:8px 12px 12px; overflow-y:auto;"></div></div>`;
    document.body.appendChild(ov);
    if (ui.view === 'WARN' && !lastWarn.length && box().some(m => !m.read)) ui.view = 'MSG';
    render();
  };
})();
