/* ===== Fase 2aa: Performa lanjutan =====
   Simpan otomatis (bukan manual) ditunda & digabung: tidak jalan saat peta digeser/di-zoom, jalan saat idle,
   dan langsung disimpan saat aplikasi ke latar belakang / ditutup. Simpan manual (notif) tetap langsung. */
(function () {
    'use strict';
    if (typeof saveGameToLocalStorage !== 'function') return;
    const _save = saveGameToLocalStorage;
    let timer = 0, dirty = false, lastRun = 0;
    const moving = () => { try { return !!(map && map._gl && map._gl.isMoving && map._gl.isMoving()); } catch (e) { return false; } };
    function run() {
        timer = 0; if (!dirty) return;
        if (moving()) { timer = setTimeout(run, 1200); return; }
        dirty = false; lastRun = Date.now();
        try { _save(false); } catch (e) { console.warn('autosave', e); }
    }
    function sched() {
        if (timer) return;
        const wait = Math.max(2500, 15000 - (Date.now() - lastRun) < 0 ? 2500 : 2500);
        timer = setTimeout(() => { if (window.requestIdleCallback) requestIdleCallback(run, { timeout: 4000 }); else run(); }, wait);
    }
    saveGameToLocalStorage = function (notify) {
        if (notify !== false) { dirty = false; if (timer) { clearTimeout(timer); timer = 0; } return _save.apply(this, arguments); }
        dirty = true; sched();
    };
    window.flushAutosave = function () { if (dirty) { if (timer) { clearTimeout(timer); timer = 0; } dirty = false; try { _save(false); } catch (e) { } } };
    document.addEventListener('visibilitychange', () => { if (document.hidden) window.flushAutosave(); });
    window.addEventListener('pagehide', () => window.flushAutosave());
})();
