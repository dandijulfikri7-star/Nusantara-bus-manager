/* ===== Performa, Mode Hemat, Lapisan Peta, Progres Offline, PWA ===== */
(function () {
  'use strict';
  const PREF_KEY = 'nt_perf_prefs';
  const prefs = Object.assign({ hemat: false, fps: false, stop: true, poi: true, veh: true, offline: true }, (() => { try { return JSON.parse(localStorage.getItem(PREF_KEY) || '{}'); } catch (e) { return {}; } })());
  const savePrefs = () => { try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch (e) {} };
  window.perfPrefs = prefs;

  // ---------- 1. Sembunyikan ikon menumpuk (halte & POI) + lapisan peta ----------
  const CELL = 30; // px: ikon yang jatuh di kotak yang sama dianggap menumpuk
  function declutter() {
    if (!window.map || !map._reg || !map._gl) return;
    const gl = map._gl, z = map.getZoom();
    const items = [];
    map._reg.forEach(l => {
      const t = l.options && l.options.dc;
      if (!t || !l._el) return;
      let show = prefs[t] !== false;
      if (show && t === 'stop' && z < 13) show = false;
      if (show && t === 'poi' && z < ((l.options.dcPri || 1) >= 3 ? 11 : 14)) show = false;
      if (show && t !== 'veh' && map._inVB && !map._inVB(l._ll)) show = false;
      if (show && t !== 'veh') items.push(l); else l._el.style.visibility = show ? '' : 'hidden';
    });
    // yang lebih penting digambar dulu: halte (tier tinggi) > POI (rank tinggi)
    items.sort((a, b) => (b.options.dcPri || 0) - (a.options.dcPri || 0));
    const used = new Set();
    items.forEach(l => {
      const p = gl.project([l._ll.lng, l._ll.lat]);
      const k = Math.floor(p.x / CELL) + ':' + Math.floor(p.y / CELL);
      const free = !used.has(k) || z >= 17;
      if (free) used.add(k);
      l._el.style.visibility = free ? '' : 'hidden';
    });
  }
  let dcT = 0;
  const dcSoon = () => { clearTimeout(dcT); dcT = setTimeout(declutter, 120); };
  function hookMap() {
    if (!window.map || !map._gl) return setTimeout(hookMap, 1000);
    map._gl.on('moveend', dcSoon); map._gl.on('zoomend', dcSoon);
    setInterval(declutter, prefs.hemat ? 6000 : 3000); // halte/POI baru ikut tersaring
    declutter();
  }
  hookMap();

  // ---------- 2. Mode Hemat: armada di peta diperbarui lebih jarang, tanpa transisi halus ----------
  try {
    const MP = Object.getPrototypeOf(L.marker([0, 0]));
    const orig = MP.setLatLng;
    MP.setLatLng = function (ll) {
      if (prefs.hemat && this.options && this.options.dc === 'veh' && this._gm) {
        const now = performance.now();
        if (this._hT && now - this._hT < 400) { this._ll = L.latLng(ll); this._hPend = true; return this; }
        this._hT = now; this._hPend = false;
      }
      return orig.call(this, ll);
    };
  } catch (e) {}
  const applyHemat = () => document.body.classList.toggle('mode-hemat', !!prefs.hemat);
  const st = document.createElement('style');
  st.textContent = 'body.mode-hemat .kcn-mv{transition:none!important} body.mode-hemat *{animation-duration:0s!important}';
  document.head.appendChild(st);
  applyHemat();

  // ---------- 3. Indikator performa ----------
  let fpsEl = null, frames = 0, last = performance.now();
  function fpsLoop(t) {
    if (!prefs.fps) { if (fpsEl) { fpsEl.remove(); fpsEl = null; } return; }
    frames++;
    if (t - last >= 1000) {
      if (!fpsEl) { fpsEl = document.createElement('div'); fpsEl.style.cssText = 'position:fixed; left:6px; bottom:6px; z-index:99990; background:rgba(2,6,23,.85); color:#4ade80; font:600 10px monospace; padding:3px 6px; border-radius:6px; pointer-events:none;'; document.body.appendChild(fpsEl); }
      const fps = Math.round(frames * 1000 / (t - last));
      const mem = performance.memory ? ` • RAM ${Math.round(performance.memory.usedJSHeapSize / 1048576)} MB` : '';
      let vis = 0; try { map._reg.forEach(l => { if (l._el && l._el.style.visibility !== 'hidden' && map._inVB(l._ll)) vis++; }); } catch (e) {}
      fpsEl.style.color = fps >= 45 ? '#4ade80' : fps >= 25 ? '#facc15' : '#f87171';
      fpsEl.textContent = `${fps} FPS${mem} • ${vis} ikon`;
      frames = 0; last = t;
    }
    requestAnimationFrame(fpsLoop);
  }
  if (prefs.fps) requestAnimationFrame(fpsLoop);

  // ---------- 4. Panel Pengaturan (⚙️) ----------
  const ROWS = [['hemat', '🔋 Mode Hemat', 'Armada di peta diperbarui lebih jarang & tanpa animasi halus. Cocok saat HP panas atau baterai tipis.'],
    ['fps', '📊 Indikator Performa', 'Tampilkan FPS, pemakaian RAM & jumlah ikon di pojok kiri bawah.'],
    ['stop', '🚏 Tampilkan Halte Bus', 'Halte disembunyikan otomatis saat zoom jauh atau menumpuk.'],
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
        <button class="secondary" onclick="document.getElementById('perf-overlay').remove(); try{saveGameToLocalStorage(true)}catch(e){}">📥 Simpan Sekarang di Browser</button>
      </div></div>`;
    document.body.appendChild(ov);
  };
  window.setPerfPref = function (k, v) {
    prefs[k] = v; savePrefs();
    if (k === 'hemat') applyHemat();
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
    const inDay = (fy.ticketRev || 0) + (fy.subsidyTicketRev || 0) + (fy.dailyGrantRev || 0);
    const maint = (gameState.buses || []).reduce((a, b) => a + Math.round(((b.model || {}).dailyMaint || 0) * opex), 0);
    const outDay = (fy.fuelExpense || 0) + (fy.serviceExpense || 0) + maint;
    const paxDay = (gameState.paxHistory || []).slice(-1)[0] || 0;
    const frac = mins / 1440;
    const net = Math.round((inDay - outDay) * frac), pax = Math.round(paxDay * frac);
    gameState.money += net;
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
    window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
  }
})();
