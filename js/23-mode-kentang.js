/* ===== Fase 2h: Mode Kentang + pengatur beban otomatis (HP entry-level) =====
   - Mode Kentang (⚙️ Pengaturan): CSS tanpa bayangan/blur/animasi, marker kereta & armada dijarangkan (800 ms),
     animasi pejalan/penghubung dijarangkan, resolusi peta 0,75x, antrean simulasi dibatasi supaya layar tidak membeku.
   - Otomatis: bila FPS rata-rata < 22 selama ~2x6 detik, Mode Kentang dinyalakan sendiri (sekali; bisa dimatikan di ⚙️).
   - Anggaran waktu per siklus (100 ms): tick simulasi tambahan di siklus yang sudah kehabisan waktu dilewati
     (game melambat halus, bukan macet). Tidak mengubah hasil perhitungan satu tick. */
(function () {
  'use strict';
  const prefs = window.perfPrefs || {};
  const save = () => { try { localStorage.setItem('nt_perf_prefs', JSON.stringify(prefs)); } catch (e) {} };
  let on = false;

  const st = document.createElement('style');
  st.textContent = `
body.mode-kentang *{box-shadow:none!important;text-shadow:none!important;filter:none!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;animation:none!important}
body.mode-kentang .maplibregl-marker.kcn-mv{transition:transform .8s linear!important}
body.mode-kentang .leaflet-tooltip,body.mode-kentang .maplibregl-popup-content{box-shadow:none!important}`;
  document.head.appendChild(st);

  // ---- jarangkan animasi non-esensial ----
  const slow = (name, every) => {
    const f = window[name]; if (typeof f !== 'function' || f.__kk) return;
    let n = 0;
    const w = function () { if (on && (++n % every) !== 0) return; return f.apply(this, arguments); };
    w.__kk = 1; window[name] = w;
  };
  slow('animateWalkingTransitPassengers', 3);
  slow('animateConnectors', 3);

  // ---- anggaran waktu simulasi per siklus 100 ms ----
  const BUDGET_MS = 70;
  (function () {
    const f = window.simulateTick; if (typeof f !== 'function' || f.__kk) return;
    let winStart = 0;
    const w = function () {
      if (!on) return f.apply(this, arguments);
      const now = performance.now();
      if (now - winStart > 90) winStart = now;             // siklus baru
      else if (now - winStart > BUDGET_MS) return;         // jatah siklus ini habis: lewati tick tambahan
      return f.apply(this, arguments);
    };
    w.__kk = 1; window.simulateTick = w;
  })();

  function apply(v, announce) {
    on = !!v; prefs.kentang = on; save();
    window.kcnThrottleMs = on ? 800 : 400;
    document.body.classList.toggle('mode-kentang', on);
    try { if (window.map && map._gl && map._gl.setPixelRatio) map._gl.setPixelRatio(on ? 0.75 : (prefs.hemat ? 1 : (window.devicePixelRatio || 1))); } catch (e) {}
    if (on && !prefs.hemat && typeof window.toggleHematMode === 'function') { try { window.toggleHematMode(); } catch (e) {} }
    if (announce) { try { showToast(on ? '🥔 Mode Kentang aktif: efek dimatikan & pembaruan dijarangkan. Matikan di ⚙️ Pengaturan.' : 'Mode Kentang dimatikan.'); } catch (e) {} }
  }
  window.kcnKentang = apply;
  if (prefs.kentang) setTimeout(() => apply(true, false), 2800);

  // ---- deteksi otomatis: game berat -> nyalakan Mode Kentang (sekali per perangkat) ----
  let frames = 0, t0 = 0, low = 0;
  function watch(t) {
    if (!t0) t0 = t;
    frames++;
    if (t - t0 >= 6000) {
      const fps = frames * 1000 / (t - t0);
      const playing = window.gameState && gameState.speed > 0 && document.visibilityState === 'visible' && (gameState.trains || gameState.buses || []).length > 0;
      if (playing && !on && fps < 22) low++; else low = 0;
      if (low >= 2 && !localStorage.getItem('nt_kentang_auto')) {
        try { localStorage.setItem('nt_kentang_auto', '1'); } catch (e) {}
        apply(true, false);
        try { showToast('🥔 Game terasa berat (' + Math.round(fps) + ' FPS) → Mode Kentang dinyalakan otomatis. Matikan di ⚙️ Pengaturan bila tidak perlu.'); } catch (e) {}
      }
      frames = 0; t0 = t;
    }
    requestAnimationFrame(watch);
  }
  requestAnimationFrame(watch);
})();
