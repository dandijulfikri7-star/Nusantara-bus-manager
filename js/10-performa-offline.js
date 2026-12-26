/* ===== Performa, Mode Hemat, Lapisan Peta, Progres Offline, PWA ===== */
(function () {
  'use strict';
  const PREF_KEY = 'nt_perf_prefs';
  const prefs = Object.assign({ hwstandby: true, kentang: false, petaringan: false, hemat: false, fps: false, stop: true, poi: true, veh: true, offline: true, ujung: true },(() => { try { return JSON.parse(localStorage.getItem(PREF_KEY) || '{}'); } catch (e) { return {}; } })());
  const savePrefs = () => { try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch (e) {} };
  window.perfPrefs = prefs;

  // ---------- 0. Pengukur waktu muat save (tampil di Indikator Performa) ----------
  const perfT = window.ntPerf = { loadMs: null, idleMs: null };
  try {
    if (typeof window.restoreFromSavedObject === 'function') {
      const _rs = window.restoreFromSavedObject;
      window.restoreFromSavedObject = function () {
        const t0 = performance.now(); perfT.loadMs = null; perfT.idleMs = null;
        const r = _rs.apply(this, arguments);
        perfT.loadMs = Math.round(performance.now() - t0);
        try { map._gl.once('idle', () => { perfT.idleMs = Math.round(performance.now() - t0); }); } catch (e) {}
        return r;
      };
    }
  } catch (e) {}

  // ---------- 0b. Profiler beban (aktif saat Indikator Performa dinyalakan) ----------
  // Mengukur total ms/detik yang dipakai tiap fungsi utama -> terlihat bagian mana yang membuat FPS turun.
  const profAcc = {}; let profOn = false;
  const PROF_FUNCS = ['simulateTick', 'updateHUD', 'animateWalkingTransitPassengers', 'animateConnectors', 'maybeUpdateRouteLanes', 'evaluateCitySubsidy',
    'renderFleetList', 'renderRoutesList', 'refreshTrainInspector', 'refreshTrainStationPaxBox', 'refreshAllBusesVisual', 'refreshAllStopsVisual',
    'refreshAllTrainsVisual', 'refreshAllPoisVisual', 'refreshAllDepotVisuals', 'refreshStationTransitBubbles', 'refreshRealRailwayGuides', 'refreshConnectorIcons',
    'simulateTrainTick', 'simulateAirSeaTick', 'updateTabBadges', 'getTodayFinancialTotals', 'checkBusWaitingAtLevelCrossing', 'spawnWaitingPassengersAtStops'];
  function profWrap(name, getFn, setFn) {
    try {
      const f = getFn(); if (typeof f !== 'function' || f.__prof) return;
      const w = function () { const t = performance.now(); try { return f.apply(this, arguments); } finally { const a = profAcc[name] || (profAcc[name] = { ms: 0, n: 0 }); a.ms += performance.now() - t; a.n++; } };
      w.__prof = 1; setFn(w);
    } catch (e) {}
  }
  function profStart() {
    if (profOn) return; profOn = true;
    PROF_FUNCS.forEach(n => profWrap(n, () => window[n], w => { window[n] = w; }));
    try {
      const MP = Object.getPrototypeOf(L.marker([0, 0]));
      ['setLatLng', 'setIcon'].forEach(n => profWrap('marker.' + n, () => MP[n], w => { MP[n] = w; }));
    } catch (e) {}
    try { if (window.PerformanceObserver) new PerformanceObserver(l => { l.getEntries().forEach(e => { const a = profAcc['longtask'] || (profAcc['longtask'] = { ms: 0, n: 0 }); a.ms += e.duration; a.n++; }); }).observe({ entryTypes: ['longtask'] }); } catch (e) {}
  }
  function profReport(secs) {
    const rows = Object.keys(profAcc).filter(k => k !== 'longtask').map(k => [k, profAcc[k].ms / secs, profAcc[k].n / secs]).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const lt = profAcc['longtask'] ? Math.round(profAcc['longtask'].ms / secs) : 0;
    Object.keys(profAcc).forEach(k => { profAcc[k].ms = 0; profAcc[k].n = 0; });
    return rows.filter(r => r[1] >= 1).map(r => r[0].replace('marker.', 'm.') + ' ' + Math.round(r[1]) + 'ms/d').join(' • ') + (lt ? '\nmacet total ' + lt + 'ms/d' : '');
  }

  // ---------- 1. Sembunyikan ikon menumpuk (halte & POI) + lapisan peta ----------
  const CELL = 30; // px: ikon yang jatuh di kotak yang sama dianggap menumpuk
  // Zoom jauh: hanya halte/stasiun UJUNG rute (awal & akhir tiap lini) yang tampil. Zoom dekat: semua.
  const ZOOM_ALL_STOP = 15, ZOOM_ALL_STATION = 14, ZOOM_STOP_DOTS = 12.5, ZOOM_OPP = 16.5;
  function terminalMarkers() {
    const out = { stop: new Set(), station: new Set(), servedStop: new Set(), servedStation: new Set() };
    try {
      const gs = window.gameState; if (!gs) return out;
      const stopById = new Map((gs.stops || []).map(s => [s.id, s]));
      (gs.routes || []).forEach(r => {
        const ns = (r.nodes || []).filter(n => n.type === 'STOP');
        const find = (n) => (n && (stopById.get(n.stopId) || (n.coords && (gs.stops || []).find(s => map.distance(s.coords, n.coords) < 25)))) || null;
        ns.forEach(n => { const s = find(n); if (s && s.marker) out.servedStop.add(s.marker); });
        [ns[0], ns[ns.length - 1]].forEach(n => { const s = find(n); if (s && s.marker) out.stop.add(s.marker); });
      });
      const stById = new Map((gs.trainStations || []).map(s => [s.id, s]));
      const byComplex = (st) => st.complexId ? (gs.trainStations || []).filter(x => x.complexId === st.complexId) : [st];
      (gs.trainLines || []).forEach(ln => {
        const ns = (ln.nodes || []).filter(n => n.type === 'STATION');
        ns.forEach(n => { const s = stById.get(n.stationId); if (s) byComplex(s).forEach(x => x.marker && out.servedStation.add(x.marker)); });
        [ns[0], ns[ns.length - 1]].forEach(n => { const s = n && stById.get(n.stationId); if (s) byComplex(s).forEach(x => x.marker && out.station.add(x.marker)); });
      });
    } catch (e) {}
    return out;
  }
  // Armada bus/kapal/pesawat: makin jauh zoom makin buram & samar; sangat jauh -> hilang (tinggal garis rute)
  let VEH_HIDE_Z = 10.5, VEH_FULL_Z = 14;
  function fadeVeh(l, z) {
    const el = l._el; if (!el) return;
    const HZ = l.options.dc === 'depot' ? 11.5 : VEH_HIDE_Z, FZ = l.options.dc === 'depot' ? 14.5 : VEH_FULL_Z;
    if (z >= FZ) { if (el._fd) { el.style.opacity = ''; el.style.filter = ''; el._fd = 0; } return; }
    const f = Math.max(0, Math.min(1, (z - HZ) / (FZ - HZ)));
    el.style.opacity = (0.12 + 0.88 * f * f).toFixed(2);
    el.style.filter = prefs.hemat ? '' : 'blur(' + ((1 - f) * 1.6).toFixed(1) + 'px)';
    el._fd = 1;
  }
  function fadeAllVeh() {
    if (!window.map || !map._reg) return;
    const z = map.getZoom();
    map._reg.forEach(l => { const d = l.options && l.options.dc; if ((d === 'veh' || d === 'depot') && l._el) { fadeVeh(l, z); l._el.style.visibility = ((d === 'depot' || prefs.veh !== false) && z >= (d === 'depot' ? 11.5 : VEH_HIDE_Z)) ? '' : 'hidden'; } });
  }
  function declutter() {
    if (!window.map || !map._reg || !map._gl) return;
    const gl = map._gl, z = map.getZoom();
    const items = [];
    const building = !!(window.gameState && (gameState.isRailBuilderActive || gameState.isBuildingRoute || gameState.isBuildingRail));
    const TM = (prefs.ujung !== false && !building) ? terminalMarkers() : null;
    map._reg.forEach(l => {
      const t = l.options && l.options.dc;
      if (!t || !l._el) return;
      let show = t === 'station' ? true : prefs[t] !== false;
      if (show && t === 'stop' && z < (TM ? ZOOM_STOP_DOTS : 13)) show = false; // zoom jauh: titik halte hilang, tinggal garis rute
      if (show && !building && t === 'stop' && l.options.dcPri === 9 && z < ZOOM_OPP) show = false; // peron seberang: hanya saat sangat dekat
      if (show && TM && t === 'stop' && z < ZOOM_ALL_STOP && !TM.stop.has(l)) show = false;
      if (show && TM && t === 'station' && z < ZOOM_ALL_STATION && TM.servedStation.has(l) && !TM.station.has(l)) show = false;
      if (show && t === 'poi' && z < ((l.options.dcPri || 1) >= 3 ? 11 : 14)) show = false;
      if (show && t !== 'veh' && t !== 'depot' && map._inVB && !map._inVB(l._ll)) show = false;
      if (t === 'veh' || t === 'depot') { show = show && z >= (t === 'depot' ? 11.5 : VEH_HIDE_Z); if (show && prefs.hemat && t === 'veh' && map._inVB && !map._inVB(l._ll)) show = false; fadeVeh(l, z); }
      if (show && t !== 'veh' && t !== 'depot') items.push(l); else l._el.style.visibility = show ? '' : 'hidden';
    });
    // yang lebih penting digambar dulu: halte (tier tinggi) > POI (rank tinggi)
    items.sort((a, b) => (b.options.dcPri || 0) - (a.options.dcPri || 0));
    const used = new Set();
    items.forEach(l => {
      const p = gl.project([l._ll.lng, l._ll.lat]);
      const k = Math.floor(p.x / CELL) + ':' + Math.floor(p.y / CELL);
      // stasiun berbentuk kapsul (zoom >= 13) tidak ikut disaring per-kotak agar tidak "hilang" saat didekati
      const free = !used.has(k) || z >= 17 || (l.options.dc === 'station' && z >= 13);
      if (free) used.add(k);
      l._el.style.visibility = free ? '' : 'hidden';
    });
  }
  let dcT = 0;
  const dcSoon = () => { clearTimeout(dcT); dcT = setTimeout(declutter, 120); };
  function hookMap() {
    if (!window.map || !map._gl) return setTimeout(hookMap, 1000);
    map._gl.on('moveend', dcSoon); map._gl.on('zoomend', dcSoon); map._gl.on('zoom', fadeAllVeh);
    setInterval(declutter, prefs.hemat ? 6000 : 3000); // halte/POI baru ikut tersaring
    declutter();
  }
  hookMap();

  // ---------- 2. Mode Hemat: armada di peta diperbarui lebih jarang, tanpa transisi halus ----------
  try {
    const MP = Object.getPrototypeOf(L.marker([0, 0]));
    const orig = MP.setLatLng;
    MP.setLatLng = function (ll) {
      if ((prefs.hemat || prefs.kentang) && this.options && (this.options.dc === 'veh' || this.options.kcnTrain) && this._gm) {
        const now = performance.now();
        if (this._hT && now - this._hT < (window.kcnThrottleMs || 400)) { this._ll = L.latLng(ll); this._hPend = true; return this; }
        this._hT = now; this._hPend = false;
      }
      return orig.call(this, ll);
    };
  } catch (e) {}
  // Mode Hemat = satu tombol: gerak halus mati, garis lebih tipis & solid, ikon armada detail hanya saat sangat dekat,
  // tanpa blur, armada di luar layar disembunyikan, resolusi peta diturunkan (beban GPU turun banyak di HP kelas entry).
  function applyHematLines(on) {
    try {
      const c = window.KCN_LINECFG; if (!c || !window.kcnApplyLineCfg) return;
      if (on) {
        if (!prefs.prevLine) prefs.prevLine = { smooth: c.smooth, busW: c.busW, railW: c.railW, trackMul: c.trackMul, opacity: c.opacity };
        Object.assign(c, { smooth: true, busW: Math.min(c.busW, 3.5), railW: Math.min(c.railW, 4.5), trackMul: Math.min(c.trackMul, 0.8), opacity: 1 });
      } else if (prefs.prevLine) { Object.assign(c, prefs.prevLine); prefs.prevLine = null; }
      savePrefs(); window.kcnApplyLineCfg(true);
    } catch (e) {}
  }
  function applyHematMap(on) {
    try { VEH_HIDE_Z = on ? 11.5 : 10.5; VEH_FULL_Z = on ? 15 : 14; } catch (e) {}
    try { VEH_DETAIL_MIN_ZOOM = on ? 16 : 14; } catch (e) {}
    try { if (window.map && map._gl && map._gl.setPixelRatio) map._gl.setPixelRatio(on ? 1 : (window.devicePixelRatio || 1)); } catch (e) {}
    try { fadeAllVeh(); declutter(); } catch (e) {}
  }
  const applyHemat = () => {
    document.body.classList.toggle('mode-hemat', !!prefs.hemat);
    applyHematLines(!!prefs.hemat); applyHematMap(!!prefs.hemat);
    const b = document.getElementById('btn-hemat'); if (b) { b.classList.toggle('success', !!prefs.hemat); b.classList.toggle('secondary', !prefs.hemat); b.innerText = prefs.hemat ? '🔋 Hemat: ON' : '🔋 Hemat'; }
  };
  window.toggleHematMode = function () {
    prefs.hemat = !prefs.hemat; savePrefs(); applyHemat();
    try { showToast(prefs.hemat ? '🔋 Mode Hemat aktif: pembaruan armada dijarangkan (tetap mulus), detail armada & resolusi peta dikurangi.' : 'Mode Hemat dimatikan.'); } catch (e) {}
  };
  // HP kelas entry (RAM <= 4 GB / inti <= 6): sarankan otomatis sekali saja, bisa dimatikan lewat tombol 🔋
  try {
    if (!localStorage.getItem('nt_hemat_auto')) {
      localStorage.setItem('nt_hemat_auto', '1');
      if ((navigator.deviceMemory && navigator.deviceMemory <= 4) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 6)) { prefs.hemat = true; savePrefs(); setTimeout(() => { try { showToast('🔋 HP terdeteksi kelas entry — Mode Hemat diaktifkan otomatis. Matikan lewat tombol 🔋 Hemat bila mau.'); } catch (e) {} }, 4000); }
    }
  } catch (e) {}
  const st = document.createElement('style');
  st.textContent = 'body.mode-hemat .kcn-smooth .maplibregl-marker.kcn-mv{transition:transform .4s linear!important;will-change:transform} body.mode-hemat *{animation-duration:0s!important}';
  document.head.appendChild(st);
  setTimeout(applyHemat, 2500);
  document.body.classList.toggle('mode-hemat', !!prefs.hemat);

  // ---------- 3. Indikator performa ----------
  let fpsEl = null, frames = 0, last = performance.now();
  function fpsLoop(t) {
    if (!prefs.fps) { if (fpsEl) { fpsEl.remove(); fpsEl = null; } return; }
    frames++;
    if (t - last >= 1000) {
      if (!fpsEl) { fpsEl = document.createElement('div'); fpsEl.style.cssText = 'position:fixed; left:6px; bottom:6px; z-index:99990; background:rgba(2,6,23,.85); color:#4ade80; font:600 10px monospace; padding:3px 6px; border-radius:6px; pointer-events:none;'; document.body.appendChild(fpsEl); }
      const fps = Math.round(frames * 1000 / (t - last)); profStart();
      const mem = performance.memory ? ` • RAM ${Math.round(performance.memory.usedJSHeapSize / 1048576)} MB` : '';
      let vis = 0; try { map._reg.forEach(l => { if (l._el && l._el.style.visibility !== 'hidden' && map._inVB(l._ll)) vis++; }); } catch (e) {}
      fpsEl.style.color = fps >= 45 ? '#4ade80' : fps >= 25 ? '#facc15' : '#f87171';
      const ld = perfT.loadMs != null ? ` • muat ${(perfT.loadMs / 1000).toFixed(1)}s` : '', pd = perfT.idleMs != null ? ` • peta ${(perfT.idleMs / 1000).toFixed(1)}s` : (perfT.loadMs != null ? ' • peta…' : '');
      const pr = profReport(Math.max(0.5, (t - last) / 1000));
      fpsEl.textContent = `${fps} FPS${mem} • ${vis} ikon${ld}${pd}` + (pr ? '\n' + pr : '');
      fpsEl.style.whiteSpace = 'pre-line'; fpsEl.style.maxWidth = '92vw';
      frames = 0; last = t;
    }
    requestAnimationFrame(fpsLoop);
  }
  if (prefs.fps) requestAnimationFrame(fpsLoop);

  // ---------- 4. Panel Pengaturan (⚙️) ----------
  const ROWS = [['hwstandby', '🚆 Armada Kelebihan Standby di Depo', 'Bila jumlah kereta lebih banyak dari kebutuhan headway yang kamu atur, kelebihannya parkir di depo (keluar lagi otomatis bila kebutuhan naik) supaya jarak antar kereta rapi sesuai headway. Matikan untuk menjalankan semua kereta (jarak bisa lebih rapat dari headway).'],
    ['petaringan', '🗺️ Peta Ringan (gambar)', 'Aktif: peta gambar terang, lebih ringan. Mati: peta halus. Tutup lalu buka lagi game untuk menerapkan.'],
    ['kentang', '🥔 Mode Kentang (ekstra ringan)', 'Untuk HP sangat lemah: efek bayangan/animasi dimatikan, kereta & armada diperbarui lebih jarang, resolusi peta diturunkan, simulasi dibatasi agar layar tidak membeku. Aktif otomatis bila game terasa berat; matikan di sini bila mau.'],
    ['hemat', '🔋 Mode Hemat', 'Satu tombol untuk HP kelas entry: gerak halus mati, garis lebih tipis, detail armada hanya saat zoom sangat dekat, armada di luar layar disembunyikan, resolusi peta diturunkan. Cocok saat HP panas atau lag.'],
    ['fps', '📊 Indikator Performa', 'Tampilkan FPS, pemakaian RAM & jumlah ikon di pojok kiri bawah.'],
    ['stop', '🚏 Tampilkan Halte Bus', 'Halte disembunyikan otomatis saat zoom jauh atau menumpuk.'],
    ['ujung', '🏁 Zoom Jauh: Hanya Halte/Stasiun Ujung Rute', 'Saat peta di-zoom keluar, hanya halte & stasiun awal/akhir lini yang tampil. Zoom dekat menampilkan semuanya. Otomatis tampil semua saat mode bangun aktif.'],
    ['poi', '📍 Tampilkan Titik Keramaian', 'POI kecil hanya muncul saat zoom dekat.'],
    ['veh', '🚌 Tampilkan Armada di Peta', 'Armada tetap beroperasi walau ikonnya disembunyikan.'],
    ['offline', '🌙 Progres Offline', 'Saat game dibuka lagi, hitung hasil operasional selama ditutup (maks. 3 hari game).']];
  window.openPerfSettings = function () {
    const old = document.getElementById('perf-overlay'); if (old) old.remove();
    const ov = document.createElement('div');
    ov.id = 'perf-overlay';
    ov.style.cssText = 'position:fixed; inset:0; z-index:99998; background:rgba(2,6,23,.8); display:flex; align-items:center; justify-content:center; padding:12px;';
    ov.onclick = (e) => { if (e.target === ov) ov.remove(); };
    ov.innerHTML = `<div style="background:#0f172a; border:1px solid #334155; border-radius:12px; width:100%; max-width:480px; max-height:85vh; overflow-y:auto; padding:12px;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;"><strong style="font-size:13px; color:#38bdf8;">⚙️ Pengaturan Game</strong>
      <button class="secondary" style="padding:3px 9px;" onclick="document.getElementById('perf-overlay').remove()">✕</button></div>
      ${ROWS.map(([k, l, d]) => `<label style="display:flex; gap:10px; align-items:flex-start; padding:8px 0; border-bottom:1px solid #1e293b; cursor:pointer;">
        <input type="checkbox" ${prefs[k] ? 'checked' : ''} onchange="setPerfPref('${k}', this.checked)" style="width:18px; height:18px; margin:2px 0 0; flex-shrink:0;">
        <span><b style="font-size:12px; color:#e2e8f0;">${l}</b><br><span style="font-size:10.5px; color:#94a3b8;">${d}</span></span></label>`).join('')}
      <div style="margin-top:10px; display:flex; flex-direction:column; gap:6px;">
        <button class="success" onclick="exportSaveFile()">💾 Unduh Save ke Penyimpanan HP (.json)</button>
        <button class="secondary" onclick="document.getElementById('perf-overlay').remove(); try{rapikanJarakKereta()}catch(e){}">📏 Rapikan Jarak Kereta Sekarang</button>
        <button class="secondary" onclick="document.getElementById('perf-overlay').remove(); try{saveGameToLocalStorage(true)}catch(e){}">📥 Simpan Sekarang di Browser</button>
      </div></div>`;
    document.body.appendChild(ov);
  };
  window.setPerfPref = function (k, v) {
    prefs[k] = v; savePrefs();
    if (k === 'hemat') applyHemat();
    if (k === 'kentang' && window.kcnKentang) window.kcnKentang(v, true);
    if (k === 'fps' && v) requestAnimationFrame(fpsLoop);
    declutter();
  };

  // ---------- 5. Progres offline ----------
  const MAX_OFFLINE_MIN = 3 * 1440; // 3 hari game
  function applyOfflineProgress(data) {
    if (!prefs.offline || !data || !data.savedAtTs) return;
    const realSec = (Date.now() - data.savedAtTs) / 1000;
    let mins = Math.min(MAX_OFFLINE_MIN, Math.floor(realSec)); // kecepatan 1x: 1 detik nyata = 1 menit game
    if (mins < 30) return;
    const fy = gameState.financeYesterday;
    if (!fy) return;
    const opex = (typeof getModeConfig === 'function' ? getModeConfig().opexMult : 1);
    const inDay = (fy.ticketRev || 0) + (fy.subsidyTicketRev || 0) + (fy.dailyGrantRev || 0) + (fy.slotRev || 0);
    const maint = (gameState.buses || []).reduce((a, b) => a + Math.round(((b.model || {}).dailyMaint || 0) * opex), 0);
    const outDay = (fy.fuelExpense || 0) + (fy.serviceExpense || 0) + maint;
    const paxDay = (gameState.paxHistory || []).slice(-1)[0] || 0;
    const frac = mins / 1440;
    const net = Math.round((inDay - outDay) * frac), pax = Math.round(paxDay * frac);
    gameState.money += net;
        try { window.PI && window.PI.offline(frac); } catch (e) { }
    gameState.passengers = (gameState.passengers || 0) + pax;
    const total = (gameState.gameMinutes || 0) + mins;
    gameState.day = (gameState.day || 1) + Math.floor(total / 1440);
    gameState.gameMinutes = total % 1440;
    gameState._lastSpawnClock = gameState.gameMinutes;
    const fmt = (n) => (typeof formatJtOrM === 'function' ? formatJtOrM(Math.abs(n)) : 'Rp ' + Math.abs(n).toLocaleString('id-ID'));
    const jam = Math.floor(mins / 60), mnt = mins % 60;
    const msg = `🌙 Selama game ditutup (${jam} jam ${mnt} menit waktu game${mins >= MAX_OFFLINE_MIN ? ', batas maksimal' : ''}): ${pax.toLocaleString('id-ID')} penumpang • ${net >= 0 ? '+' : '−'}${fmt(net)}. Dihitung dari rata-rata kemarin.`;
    try { showToast(msg); } catch (e) {}
    try { updateHUD(); } catch (e) {}
  }
  // hanya untuk save dari browser (bukan impor file lama), agar tidak bisa dimanfaatkan berulang
  const origLoad = window.loadGameFromLocalStorage;
  if (typeof origLoad === 'function') {
    window.loadGameFromLocalStorage = function () {
      window._offlineFrom = null;
      const r = origLoad.apply(this, arguments);
      const d = window._offlineFrom; window._offlineFrom = null;
      if (d && !d.__idb) setTimeout(() => applyOfflineProgress(d), 600);
      return r;
    };
  }

  // ---------- 6. PWA: bisa dipasang & dibuka offline ----------
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => { document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => {}); }); }).catch(() => {}); });
  }
})();
