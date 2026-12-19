/* ===== Fase 2ab: Info performa (opsional) + penumpang stasiun tiap beberapa tick =====
   - Tombol kecil ⏱ (kiri bawah) membuka panel: FPS, ms simulasi per tick (kereta / bus / lainnya), tugas panjang browser, jumlah marker terlihat.
     Tombol "Salin" menyalin teksnya untuk dikirim saat melapor lag.
   - spawnTrainStationPassengers dijalankan paling cepat tiap 0,5 menit game (fungsinya menghitung dt dari jam sendiri, jadi total penumpang sama). */
(function () {
    'use strict';
    // ---- penumpang stasiun: gabung beberapa tick ----
    if (typeof spawnTrainStationPassengers === 'function') {
        const _sp = spawnTrainStationPassengers; let lastClock = null;
        spawnTrainStationPassengers = function () {
            const gm = gameState.gameMinutes;
            if (lastClock !== null) { let d = gm - lastClock; if (d < 0) d += 1440; if (d < 0.45 && d >= 0) return; }
            lastClock = gm; return _sp.apply(this, arguments);
        };
    }
    // ---- pengukur ----
    const S = { sim: 0, train: 0, n: 0, fps: 0, frame: 0, long: 0, vis: '', on: false };
    const ema = (o, v) => o ? o * 0.95 + v * 0.05 : v;
    const _sim = simulateTick;
    simulateTick = function () { const t0 = performance.now(); const r = _sim.apply(this, arguments); if (S.on) { S.sim = ema(S.sim, performance.now() - t0); S.n++; } return r; };
    if (typeof simulateTrainTick === 'function') {
        const _tt = simulateTrainTick;
        simulateTrainTick = function () { if (!S.on) return _tt.apply(this, arguments); const t0 = performance.now(); const r = _tt.apply(this, arguments); S.train = ema(S.train, performance.now() - t0); return r; };
    }
    let last = 0, fr = 0, acc = 0, lt = 0, po = null;
    function raf(t) { if (S.on) { if (last) { const d = t - last; S.frame = ema(S.frame, d); acc += d; fr++; if (acc >= 1000) { S.fps = fr * 1000 / acc; fr = 0; acc = 0; } } last = t; requestAnimationFrame(raf); } else last = 0; }
    function start() {
        S.on = true; last = 0; requestAnimationFrame(raf);
        try { po = new PerformanceObserver(l => l.getEntries().forEach(e => lt += e.duration)); po.observe({ entryTypes: ['longtask'] }); } catch (e) { po = null; }
        timer = setInterval(render, 1000);
    }
    let timer = 0, tick = 0;
    function stop() { S.on = false; clearInterval(timer); try { po && po.disconnect(); } catch (e) { } po = null; }
    function text() {
        const speed = gameState.speed || 0, sim = S.sim, tr = S.train, per = sim * (speed || 1) * 10;   // 10 tick/detik × kecepatan
        const vb = (gameState.buses || []).filter(b => b.marker && !b.marker._off).length, vt = (gameState.trains || []).filter(t => t.marker && !t.marker._off).length;
        return `FPS ${S.fps.toFixed(0)} • frame ${S.frame.toFixed(0)} ms\nSimulasi ${sim.toFixed(1)} ms/tick (kereta ${tr.toFixed(1)}, lainnya ${(sim - tr).toFixed(1)})\nBeban simulasi ±${per.toFixed(0)} ms per detik (kecepatan ×${speed || 0})\nTugas panjang browser ${lt.toFixed(0)} ms (total sejak dibuka)\nMarker terlihat: ${vb} bus, ${vt} kereta • zoom ${map ? map.getZoom().toFixed(1) : '-'}\nKendaraan: ${(gameState.buses || []).length} bus, ${(gameState.trains || []).length} kereta`;
    }
    function render() { const b = document.getElementById('perf-text'); if (b) b.textContent = text(); }
    function ui() {
        if (document.getElementById('perf-btn')) return;
        const btn = document.createElement('button'); btn.id = 'perf-btn'; btn.textContent = '⏱'; btn.title = 'Info performa';
        btn.style.cssText = 'position:fixed;left:6px;bottom:70px;z-index:9000;width:28px;height:28px;border-radius:50%;border:1px solid #334155;background:#0f172acc;color:#94a3b8;font-size:13px;padding:0;cursor:pointer;opacity:.55;';
        const box = document.createElement('div'); box.id = 'perf-box';
        box.style.cssText = 'position:fixed;left:6px;bottom:104px;z-index:9000;display:none;background:#0f172af2;border:1px solid #334155;border-radius:10px;padding:8px 10px;font:10.5px/1.5 monospace;color:#cbd5e1;max-width:84vw;';
        box.innerHTML = '<div id="perf-text" style="white-space:pre-wrap;"></div><div style="margin-top:6px;display:flex;gap:6px;"><button id="perf-copy" style="font-size:10px;padding:3px 8px;border-radius:8px;border:1px solid #334155;background:#131b2e;color:#e2e8f0;">Salin</button><button id="perf-reset" style="font-size:10px;padding:3px 8px;border-radius:8px;border:1px solid #334155;background:#131b2e;color:#e2e8f0;">Reset</button></div>';
        document.body.appendChild(btn); document.body.appendChild(box);
        btn.onclick = () => { if (S.on) { stop(); box.style.display = 'none'; btn.style.opacity = '.55'; } else { start(); box.style.display = 'block'; btn.style.opacity = '1'; render(); } };
        document.getElementById('perf-copy').onclick = () => { const t = text(); try { navigator.clipboard.writeText(t); showToast('Info performa disalin'); } catch (e) { showToast(t); } };
        document.getElementById('perf-reset').onclick = () => { S.sim = S.train = S.frame = 0; lt = 0; };
    }
    if (document.readyState !== 'loading') ui(); else document.addEventListener('DOMContentLoaded', ui);
    window.perfInfo = S;
})();
