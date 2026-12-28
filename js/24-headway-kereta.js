/* ===== Fase 2j: Headway kereta yang benar-benar dijaga =====
   Sebelumnya headway hanya dipakai saat kereta keluar dari depo; setelah jalan tidak ada yang menjaga jarak,
   sehingga tahanan sinyal / antrean menumpuk jadi "konvoi" (kereta merapat). Kini:
   1) Penahanan di stasiun (timetable holding): kereta yang tiba terlalu dekat di belakang kereta lini yang sama
      ditahan di peron sampai jaraknya = headway.
        - Stasiun ujung (terminal): jarak penuh = headway.  -> "sampai titik akhir, armada menyesuaikan kembali headway"
        - Stasiun lain: jarak minimal 50% headway (penyangga ringan, tidak menunda berlebihan).
      Kereta yang terlambat (tertahan sinyal / kereta lain) TIDAK dipercepat & tidak ditahan lagi.
   2) Bila armada lebih banyak dari kebutuhan (siklus/jumlah kereta < headway) target jarak = siklus/jumlah kereta,
      agar peron ujung tidak antre panjang.
   3) "📏 Rapikan Jarak Kereta": menyebar ulang kereta yang sedang beroperasi secara merata sepanjang lintasan
      (otomatis sekali saat save dimuat bila terdeteksi menggerombol; tombol di ⚙️ Pengaturan). */
(function () {
  'use strict';
  const num = (v, d) => (isFinite(v) ? +v : d);
  const nowMin = () => (gameState.day || 1) * 1440 + (gameState.gameMinutes || 0);
  const effHw = (line) => {
    try { const h = typeof trainEffHeadway === 'function' ? trainEffHeadway(line) : line.headway; return num(h, 12); } catch (e) { return num(line.headway, 12); }
  };

  // panjang lintasan (km) + jarak kumulatif, di-cache per lini
  function pathInfo(line) {
    const p = line.pathCoords || [];
    if (line._hwPI && line._hwPI.n === p.length) return line._hwPI;
    const cum = new Float64Array(p.length);
    for (let i = 1; i < p.length; i++) cum[i] = cum[i - 1] + _fastDistM(p[i - 1], p[i]) / 1000;
    return (line._hwPI = { n: p.length, cum, km: p.length ? cum[p.length - 1] : 0 });
  }
  function opTrains(line) { return (gameState.trains || []).filter(t => t.lineId === line.id && t.opState === 'OPERATING'); }

  // perkiraan waktu satu siklus penuh (menit game) tanpa tahanan: jarak / kecepatan + dwell semua perhentian
  function cycleMin(line, sample) {
    const pi = pathInfo(line);
    const v = Math.max(20, num(sample && sample.model && sample.model.speedKmh, 80)) * (typeof GROUND_SPEED_SCALE === 'number' ? GROUND_SPEED_SCALE : 0.85);
    const stops = (line.nodes || []).filter(n => n.type === 'STATION').length;
    const visits = line.pattern === 'LOOP' ? stops : Math.max(0, stops * 2 - 2);
    return pi.km / (v / 60) + visits * 4 * TICK_GAME_MIN;
  }

  const standbyOn = () => !(window.perfPrefs && window.perfPrefs.hwstandby === false);
  const requiredActive = (line, sample) => {
    const hw = effHw(line);
    if (!(hw >= 2) || hw >= 999) return Infinity;
    return Math.max(1, Math.ceil((cycleMin(line, sample) * 1.05 + (window.schedTrainSlot ? hw : 0)) / hw));   // + tunggu slot di ujung
  };
  window.trainRequiredActive = (line) => requiredActive(line, (gameState.trains || []).find(t => t.lineId === line.id));
  const activeCount = (line) => (gameState.trains || []).filter(t => t.lineId === line.id && t.opState === 'OPERATING' && !t._goStandby).length;

  // apakah ada lini lain yang berhenti ATAU hanya melintas (jalur ≤ 60 m) di stasiun ini? hasil di-cache per lini/stasiun
  function stationSharedByOthers(stObj, line) {
    const sig = (gameState.trainLines || []).map(l => (l.pathCoords ? l.pathCoords.length : 0)).join(',');
    const c = line._hwSh && line._hwSh.sig === sig ? line._hwSh : (line._hwSh = { sig, m: {} });
    if (c.m[stObj.id] !== undefined) return c.m[stObj.id];
    let shared = false;
    for (const l of (gameState.trainLines || [])) {
      if (l === line || !l.pathCoords || l.pathCoords.length < 2) continue;
      if ((l.nodes || []).some(n => n.type === 'STATION' && n.stationId === stObj.id) || posNearPathRange(l.pathCoords, 0, l.pathCoords.length - 1, stObj.coords, 60)) { shared = true; break; }
    }
    c.m[stObj.id] = shared;
    return shared;
  }

  // dipanggil simulasi saat kereta tiba & mulai berhenti di stasiun: kembalikan tambahan tick tahan di peron
  window.trainHeadwayHold = function (tr, line, stObj) {
    if (!tr || !line || !stObj || tr.endingService || tr.retireNow || !line.pathCoords || line.pathCoords.length < 4) return 0;
    const hw = effHw(line);
    if (!(hw >= 2) || hw >= 999) return 0;
    const ops = opTrains(line);
    if (ops.length < 2 && !window.schedTrainSlot) return 0;
    // kelebihan armada (lebih banyak dari kebutuhan headway) -> kereta ini standby di depo setelah menurunkan penumpang di ujung lini
    if (standbyOn() && line.pattern !== 'LOOP' && !tr._goStandby) {
      const stsN = (line.nodes || []).filter(n => n.type === 'STATION');
      const atEnd = stsN.length >= 2 && (stsN[0].stationId === stObj.id || stsN[stsN.length - 1].stationId === stObj.id);
      if (atEnd && activeCount(line) > requiredActive(line, tr)) {
        // rotasi: yang paling lama bertugas pulang dulu
        const n = activeCount(line) - requiredActive(line, tr);
        const old = opTrains(line).filter(t => !t._goStandby).sort((a, b) => ((a.loan ? -1e12 : 0) + (a._workSince || 0)) - ((b.loan ? -1e12 : 0) + (b._workSince || 0))).slice(0, n);   // pinjaman pool pulang duluan
        if (old.includes(tr)) { tr._goStandby = true; return 0; }
      }
    }
    // Penahanan di peron tidak boleh menutup rel untuk kereta lain: lewati bila (a) rel jalur tunggal (menutup arah berlawanan)
    // atau (b) stasiun dipakai lini lain dan peronnya < 3 (menutup rel lini lain).
    try {
      if (getRailLanesAt(line.pathCoords[tr.pathIdx] || line.pathCoords[0]) <= 1 || ((stObj.platforms || 2) < 3 && stationSharedByOthers(stObj, line))) {
        // tidak boleh menahan di peron (menutup rel): jadwal tetap dicatat (tepat/telat) tanpa menunggu
        if (window.schedTrainSlot) {
          const sN = (line.nodes || []).filter(n => n.type === 'STATION');
          const tN = sN.length >= 2 && (line.pattern === 'LOOP' ? sN[0].stationId === stObj.id : (sN[0].stationId === stObj.id || sN[sN.length - 1].stationId === stObj.id));
          window.schedTrainSlot(tr, line, stObj, tN, sN, true);
        }
        return 0;
      }
    } catch (e) {}
    // jadwal slot di stasiun ujung (awal / putar): menunggu jam berangkat; sinyal & petak tetap berlaku
    if (window.schedTrainSlot) {
      const sts0 = (line.nodes || []).filter(n => n.type === 'STATION');
      const isTerm0 = sts0.length >= 2 && (line.pattern === 'LOOP' ? sts0[0].stationId === stObj.id : (sts0[0].stationId === stObj.id || sts0[sts0.length - 1].stationId === stObj.id));
      const r0 = window.schedTrainSlot(tr, line, stObj, isTerm0, sts0);
      if (r0 !== null) return r0;
    }
    const hwT = Math.max(1, Math.min(hw, cycleMin(line, tr) / Math.max(1, Math.min(ops.length, requiredActive(line, tr))))) * 0.95;

    const sts = (line.nodes || []).filter(n => n.type === 'STATION');
    const isTerm = sts.length >= 2 && (line.pattern === 'LOOP' ? sts[0].stationId === stObj.id : (sts[0].stationId === stObj.id || sts[sts.length - 1].stationId === stObj.id));
    const leg = isTerm ? 'T' : (tr.pathIdx > line.pathCoords.length / 2 ? 'R' : 'F');
    const key = stObj.id + '|' + leg;
    const slots = line._hwSlot || (line._hwSlot = {});
    const now = nowMin(), baseDwell = 4 * TICK_GAME_MIN;
    const depNatural = now + baseDwell;
    const prev = slots[key];
    let hold = 0;
    if (prev !== undefined && prev > now - 3 * hw) {
      const due = prev + (isTerm ? 1 : 0.5) * hwT;
      hold = Math.max(0, due - depNatural);
      hold = Math.min(hold, isTerm ? hwT : hwT * 0.5);
    }
    slots[key] = depNatural + hold;          // pesan slot keberangkatan
    if (hold > 0.05) tr._hwHoldUntil = now + baseDwell + hold; else tr._hwHoldUntil = 0;
    return Math.ceil(hold / TICK_GAME_MIN);
  };

  // masuk standby: kereta parkir di depo (bukan hilang), keluar lagi bila kebutuhan headway naik
  window.trainGoStandby = function (tr, line) {
    tr._goStandby = false; tr._standby = true;
    tr._restSince = nowMin(); tr._workSince = null;
    tr.opState = 'AT_DEPOT'; tr.onboardPax = 0; tr.paxByDest = {}; tr.seqPtr = null;
    tr.dwellTicks = 0; tr.dockedStationId = null; tr.isOvertaking = false; tr.overtakeOffsetPx = 0; tr._parked = false;
    try { if (tr.marker && map.hasLayer(tr.marker)) map.removeLayer(tr.marker); } catch (e) {}
    try { if (typeof refreshAllDepotVisuals === 'function') refreshAllDepotVisuals(); } catch (e) {}
  };
  (function () {
    const f = window.trainReadyToLeaveDepot || (typeof trainReadyToLeaveDepot === 'function' ? trainReadyToLeaveDepot : null);
    if (!f || f.__hw) return;
    const w = function (tr, line) {
      if (tr._standby) {
        if (line && standbyOn() && activeCount(line) >= requiredActive(line, tr)) return false;   // masih cukup: tetap standby
        // rotasi: yang paling lama istirahat berangkat dulu
        if (line) { const sb = (gameState.trains || []).filter(t => t.lineId === line.id && t._standby).sort((a, b) => (a._restSince || 0) - (b._restSince || 0)); if (sb[0] && sb[0] !== tr) return false; }
        tr._standby = false;
      }
      const ok = f.apply(this, arguments);
      if (ok && !tr._workSince) tr._workSince = nowMin();
      return ok;
    };
    w.__hw = 1;
    try { trainReadyToLeaveDepot = w; } catch (e) {}
    window.trainReadyToLeaveDepot = w;
  })();

  // ---- rapikan jarak: sebar kereta beroperasi merata sepanjang lintasan ----
  function bunched(line) {
    const ts = opTrains(line); if (ts.length < 3) return false;
    const pi = pathInfo(line); if (pi.km <= 0) return false;
    const pos = ts.map(t => pi.cum[Math.min(pi.n - 1, t.pathIdx | 0)]).sort((a, b) => a - b);
    const ideal = pi.km / ts.length;
    let tight = 0;
    for (let i = 0; i < pos.length; i++) {
      const gap = i < pos.length - 1 ? pos[i + 1] - pos[i] : pos[0] + pi.km - pos[i];
      if (gap < ideal * 0.35) tight++;
    }
    return tight >= Math.max(1, Math.round(ts.length * 0.25));
  }
  function respaceLine(line) {
    if (line && line.dispatchMode === 'FIXED') return 0;   // jadwal tetap tidak boleh digeser
    const ts = opTrains(line).sort((a, b) => (a.pathIdx | 0) - (b.pathIdx | 0));
    if (ts.length < 2) return 0;
    const pi = pathInfo(line), n = pi.n;
    const p = line.pathCoords;
    const off = (pi.km / ts.length) * 0.5;
    const start = ts.length ? pi.cum[Math.min(n - 1, ts[0].pathIdx | 0)] : 0;   // pertahankan kereta terdepan pada posisinya agar tidak "melompat" jauh
    ts.forEach((t, i) => {
      const target = (start + (i / ts.length) * pi.km) % pi.km;
      let lo = 0, hi = n - 1;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (pi.cum[mid] < target) lo = mid + 1; else hi = mid; }
      t.pathIdx = Math.max(0, Math.min(n - 1, lo)); t._carryKm = 0;
      t.dwellTicks = 0; t.dockedStationId = null; t.lastStationId = null; t.signalState = 'GREEN';
      t._hwHoldUntil = 0; t._forceGo = 0; t._redTicks = 0; t._win = null;
      if (t.marker) { try { t.marker.setLatLng(p[t.pathIdx]); t.marker.setIcon(buildTrainDivIcon(t, line)); } catch (e) {} }
    });
    line._hwSlot = {};
    return ts.length;
  }
  window.trainRespaceAll = function (onlyBunched) {
    const done = [];
    (gameState.trainLines || []).forEach(l => {
      if (!l.pathCoords || l.pathCoords.length < 4) return;
      if (onlyBunched && !bunched(l)) return;
      if (respaceLine(l)) done.push(l.name);
    });
    try { if (typeof rebuildPetakOccupancy === 'function') rebuildPetakOccupancy(); } catch (e) {}
    return done;
  };
  window.rapikanJarakKereta = function () {
    const d = window.trainRespaceAll(false);
    try { showToast(d.length ? `📏 Jarak kereta dirapikan di ${d.length} lini: ${d.slice(0, 3).join(', ')}${d.length > 3 ? '…' : ''}.` : 'Tidak ada kereta beroperasi untuk dirapikan.'); } catch (e) {}
  };

  // Catatan: sengaja TIDAK merapikan otomatis saat save dimuat. Memindahkan banyak kereta sekaligus menaruhnya di zona stasiun/petak
  // yang bentrok dengan lini lain (antrean sinyal panjang). Konvoi diurai bertahap oleh penahanan headway; tombol manual tetap ada.
})();
