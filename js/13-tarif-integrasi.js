/* ===== Fase 1j: Tarif Integrasi antar-rute & antar-moda =====
   Penumpang yang pindah lewat penghubung (zebra/JPO/terowongan/skybridge) dari satu halte/stasiun/bandara/pelabuhan
   ke simpul lain dianggap "penumpang transfer". Jika naik lagi dalam batas waktu, tarif perjalanan lanjutannya
   mendapat potongan. Potongan juga menaikkan minat berpindah (lebih banyak penumpang memakai penghubung). */
(function () {
  const DEF = { on: true, mode: 'PERSEN', pctSame: 30, pctCross: 50, rpSame: 2000, rpCross: 3000, window: 90, minFare: 1000, pctSea: 20, windowSea: 180, paxTotal: 0, discTotal: 0, sharedTotal: 0 };
  const cfg = () => {
    if (!window.gameState) return Object.assign({}, DEF);
    if (!gameState.integrasi) gameState.integrasi = Object.assign({}, DEF);
    else for (const k in DEF) if (gameState.integrasi[k] === undefined) gameState.integrasi[k] = DEF[k];
    return gameState.integrasi;
  };
  const rp = n => 'Rp ' + Math.round(n).toLocaleString('id-ID');

  // ---- moda yang berhak: komuter / bus kota saja. AKDP, AKAP, KA jarak jauh, kereta cepat & pesawat tidak. Kapal: potongan khusus. ----
  const COM_BUS = ['TRANSUM', 'MIKROTRANS'], COM_TRAIN = ['KRL', 'MRT', 'LRT', 'MRT_LRT', 'TREM', 'KA_LOKAL'];
  window.integRouteCls = r => (r && COM_BUS.includes(r.type)) ? 'COM' : 'OTH';
  window.integLineCls = l => (l && COM_TRAIN.includes(l.serviceType)) ? 'COM' : 'OTH';

  // tag penumpang transfer lewat penghubung; asal moda diisi sesaat sebelumnya oleh integOnAlight / bandara-pelabuhan
  window.integTag = function (same) {
    const src = window._integSrc || { cls: 'OTH', h: 0 }; window._integSrc = null;
    return cfg().on ? { t: gameState.gameMinutes, same: !!same, from: src.cls, h: (src.h || 0) + 1 } : null;
  };

  // tgt: 'COM' (bus kota / komuter), 'SEA' (kapal), selain itu tidak dapat potongan
  window.integFare = function (fare, xf, tgt) {
    const c = cfg(); if (!c.on || !xf || xf.from !== 'COM') return null;
    const el = (((gameState.gameMinutes - xf.t) % 1440) + 1440) % 1440;
    let raw;
    if (tgt === 'COM') {
      if (el > c.window || (xf.h || 1) > 2) return null;   // maks 2 kali potongan per perjalanan
      raw = c.mode === 'PERSEN' ? fare * (xf.same ? c.pctSame : c.pctCross) / 100 : (xf.same ? c.rpSame : c.rpCross);
    } else if (tgt === 'SEA') {
      if (el > c.windowSea) return null;
      raw = fare * c.pctSea / 100;
    } else return null;
    const nf = Math.max(Math.min(c.minFare, fare), fare - raw);
    return { fare: nf, disc: fare - nf };
  };

  // ---- berbagi halte/stasiun (<=150 m) = transfer antar-rute ----
  const NEAR_M = 150;
  const near = (a, b) => Math.abs(a[0] - b[0]) < 0.0017 && Math.abs(a[1] - b[1]) < 0.0017 && map.distance(a, b) <= NEAR_M;
  // groups: [{n, h}] penumpang yang turun (h = jumlah transfer sebelumnya)
  window.integOnAlight = function (kind, id, groups, srcObj, srcMode) {
    try {
      const c = cfg();
      const total = groups.reduce((s, g) => s + g.n, 0);
      const hMax = groups.reduce((m, g) => g.n > 0 ? Math.max(m, g.h) : m, 0);
      const srcCom = (srcMode === 'bus' ? integRouteCls(srcObj) : integLineCls(srcObj)) === 'COM';
      window._integSrc = { cls: srcCom ? 'COM' : 'OTH', h: hMax };
      if (!c.on || !srcCom || total <= 0) return;
      const here = kind === 'STOP' ? gameState.stops.find(s => s.id === id) : (gameState.trainStations || []).find(s => s.id === id);
      if (!here) return;
      const opts = [];
      gameState.stops.forEach(s => {
        if (!near(s.coords, here.coords)) return;
        gameState.routes.forEach(r => {
          if (integRouteCls(r) !== 'COM' || (srcMode === 'bus' && r.id === srcObj.id)) return;
          if (!isWithinOperatingHours(gameState.gameMinutes, r.startTime, r.endTime)) return;
          const rs = r.nodes.filter(n => n.type === 'STOP'), idx = rs.findIndex(n => n.stopId === s.id);
          if (idx < 0) return;
          const ds = rs.slice(idx + 1).filter(n => n.stopId !== s.id);
          if (ds.length) opts.push({ m: 'bus', s, r, ds });
        });
      });
      (gameState.trainStations || []).forEach(st => {
        if (!near(st.coords, here.coords)) return;
        (gameState.trainLines || []).forEach(line => {
          if (integLineCls(line) !== 'COM' || (srcMode === 'train' && line.id === srcObj.id)) return;
          if (!isWithinOperatingHours(gameState.gameMinutes, line.startTime, line.endTime)) return;
          const ids = [...new Set((line.nodes || []).filter(x => x.type === 'STATION').map(x => x.stationId))];
          if (!ids.includes(st.id) || ids.length < 2 || !(gameState.trains || []).some(t => t.lineId === line.id)) return;
          opts.push({ m: 'train', st, line, dests: ids.filter(x => x !== st.id) });
        });
      });
      if (!opts.length) return;
      const base = Math.min(0.28, 0.08 + 0.05 * Math.min(4, opts.length));
      groups.forEach(g => {
        if (g.n <= 0) return;
        const o = opts[Math.floor(Math.random() * opts.length)], same = o.m === srcMode;
        let n = Math.floor(g.n * Math.min(0.95, base * integBoost(same)) + Math.random()); if (n <= 0) return;
        const xf = { t: gameState.gameMinutes, same, from: 'COM', h: g.h + 1 };
        if (o.m === 'bus') {
          const cap = STOP_TIERS[o.s.tierLevel].capacity - o.s.waitingList.reduce((a, w) => a + w.count, 0);
          n = Math.min(n, cap); if (n <= 0) return;
          addWaitingPassengers(o.s, o.r, o.ds[Math.floor(Math.random() * o.ds.length)], n, xf);
          refreshStopMarkerVisual(o.s);
        } else {
          o.st.waitList = o.st.waitList || [];
          if (o.st.waitList.reduce((a, w) => a + w.count, 0) > 2500) return;
          const d = o.dests[Math.floor(Math.random() * o.dests.length)];
          const ex = o.st.waitList.find(w => w.lineId === o.line.id && w.destId === d && !!w.xf);
          if (ex) { ex.count += n; ex.xf = xf; } else o.st.waitList.push({ lineId: o.line.id, destId: d, count: n, xf });
        }
        c.sharedTotal = (c.sharedTotal || 0) + n;
      });
    } catch (e) { console.warn('integOnAlight', e); }
  };

  window.integNote = function (n, disc, mode, obj) {
    const c = cfg(), v = n * disc;
    if (obj) obj.integToday = (obj.integToday || 0) + v;
    c.paxTotal += n; c.discTotal += v;
    c.byMode = c.byMode || {}; c.byMode[mode] = (c.byMode[mode] || 0) + n;
    gameState.financeToday.integDisc = (gameState.financeToday.integDisc || 0) + v;
  };

  // diskon memancing lebih banyak penumpang memakai penghubung (maks +40%)
  window.integBoost = function (same) {
    const c = cfg(); if (!c.on) return 1;
    const frac = c.mode === 'PERSEN' ? (same ? c.pctSame : c.pctCross) / 100 : (same ? c.rpSame : c.rpCross) / 5000;
    return 1 + Math.min(0.4, frac * 0.5);
  };

  const css = document.createElement('style');
  css.textContent = `#integ-modal .modal-box{max-width:460px}
.ig-sec{font:800 12px system-ui;color:#38bdf8;margin:12px 0 4px}
.ig-row{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;color:#e2e8f0;padding:6px 0;border-bottom:1px solid #263247}
.ig-row input[type=number]{width:92px;margin:0;text-align:right}
.ig-seg{display:flex;gap:6px}.ig-seg button{flex:1;font-size:11px;padding:6px}
.ig-seg button.on{background:#0284c7;border-color:#38bdf8;color:#fff}
.ig-hint{font-size:10.5px;color:#94a3b8;line-height:1.45;margin:4px 0}
.ig-card{background:#131b2e;border:1px solid #334155;border-radius:8px;padding:8px;font-size:11px;color:#cbd5e1;line-height:1.5}
.ig-tg{width:42px;height:24px;border-radius:12px;border:0;background:#475569;position:relative;flex:none;cursor:pointer;padding:0}
.ig-tg::after{content:'';position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:#fff;transition:left .15s}
.ig-tg.on{background:#16a34a}.ig-tg.on::after{left:21px}`;
  document.head.appendChild(css);

  function ensure() {
    if (document.getElementById('integ-modal')) return;
    const d = document.createElement('div'); d.id = 'integ-modal'; d.className = 'modal-overlay';
    d.innerHTML = `<div class="modal-box"><div class="modal-header"><strong style="font-size:13.5px;color:#a78bfa;">🔗 Tarif Integrasi Antar-Rute & Moda</strong><button class="secondary" style="padding:3px 8px;" onclick="closeModal('integ-modal')">✕</button></div><div id="integ-body" style="max-height:72vh;overflow-y:auto;padding:2px 2px 8px;"></div></div>`;
    document.body.appendChild(d);
    d.addEventListener('click', e => { if (e.target === d) closeModal('integ-modal'); });
    d.addEventListener('click', onClick);
    d.addEventListener('change', onChange);
  }

  function render() {
    const c = cfg(), pct = c.mode === 'PERSEN', u = pct ? '%' : 'Rp';
    const val = (k, lbl) => `<div class="ig-row"><span>${lbl}</span><span><input type="number" data-k="${k}" value="${c[k]}" min="0" step="${pct ? 5 : 500}"> ${u}</span></div>`;
    document.getElementById('integ-body').innerHTML = `
      <div class="ig-row"><span><b>Aktifkan tarif integrasi</b></span><button class="ig-tg ${c.on ? 'on' : ''}" data-t="on"></button></div>
      <div class="ig-hint"><b>Berlaku:</b> bus kota (Transum/Mikrotrans), KRL, MRT/LRT, Trem & KA Lokal. Pindah rute di halte/stasiun yang sama (≤150 m) atau lewat penghubung dihitung transfer.<br><b>Tidak berlaku:</b> AKDP, AKAP, KA Jarak Jauh, kereta cepat, pesawat (bayar penuh). Maks 2 kali potongan per perjalanan.</div>

      <div class="ig-sec">Skema potongan</div>
      <div class="ig-seg"><button data-mode="PERSEN" class="secondary ${pct ? 'on' : ''}">% dari tarif lanjutan</button><button data-mode="TETAP" class="secondary ${pct ? '' : 'on'}">Potongan Rp tetap</button></div>
      ${val(pct ? 'pctSame' : 'rpSame', '🚌→🚌 Sesama moda (bus↔bus, KA↔KA)')}
      ${val(pct ? 'pctCross' : 'rpCross', '🚌→🚆 Antar-moda (bus/KA/pesawat/kapal)')}
      <div class="ig-row"><span>⏱️ Batas waktu transfer (menit)</span><span><input type="number" data-k="window" value="${c.window}" min="15" max="360" step="15"></span></div>
      <div class="ig-row"><span>🔻 Tarif lanjutan minimum</span><span><input type="number" data-k="minFare" value="${c.minFare}" min="0" step="500"> Rp</span></div>

      <div class="ig-sec">⛴️ Potongan khusus kapal</div>
      <div class="ig-hint" style="margin-top:0;">Untuk penumpang yang datang dari moda komuter lalu naik kapal.</div>
      <div class="ig-row"><span>Potongan tarif kapal</span><span><input type="number" data-k="pctSea" value="${c.pctSea}" min="0" max="100" step="5"> %</span></div>
      <div class="ig-row"><span>⏱️ Batas waktu (menit)</span><span><input type="number" data-k="windowSea" value="${c.windowSea}" min="30" max="720" step="30"></span></div>

      <div class="ig-sec">Saran penyetelan</div>
      <div class="ig-card">
        • <b>Antar-moda lebih besar dari sesama moda</b> (mis. 50% vs 30%) — pindah moda itu paling merepotkan, jadi paling perlu diberi insentif.<br>
        • Diskon <b>% dari tarif lanjutan</b> lebih adil untuk jaringan campuran (tiket KA mahal, bus murah); <b>Rp tetap</b> cocok bila tarif antar-lini mirip.<br>
        • Jangan sampai potongan &gt; margin per penumpang: tarif lanjutan tak akan turun di bawah <i>tarif minimum</i>.<br>
        • Diskon besar menaikkan jumlah transfer (hingga +40%) tapi menekan pendapatan per tiket. Pantau grafik untung-rugi lini.
      </div>
      <button class="secondary" style="width:100%;margin-top:8px;" data-preset="1">✨ Pakai preset disarankan (antar-moda 50% • sesama 30% • kapal 20%)</button>

      <div class="ig-sec">Hasil sejauh ini</div>
      <div class="ig-card">Penumpang pakai tarif integrasi: <b>${(c.paxTotal || 0).toLocaleString('id-ID')}</b><br>Penumpang pindah rute di halte/stasiun bersama: <b>${(c.sharedTotal || 0).toLocaleString('id-ID')}</b><br>Total potongan: <b style="color:#f87171;">${rp(c.discTotal || 0)}</b><br>
      Potongan hari ini: <b>${rp((gameState.financeToday && gameState.financeToday.integDisc) || 0)}</b><br>
      ${c.byMode ? Object.entries(c.byMode).map(([k, v]) => `${k}: ${v.toLocaleString('id-ID')}`).join(' • ') : ''}</div>`;
  }

  function onClick(e) {
    const t = e.target.closest('button'); if (!t) return; const c = cfg();
    if (t.dataset.t) { c[t.dataset.t] = !c[t.dataset.t]; }
    else if (t.dataset.mode) { c.mode = t.dataset.mode; }
    else if (t.dataset.preset) { Object.assign(c, { on: true, mode: 'PERSEN', pctSame: 30, pctCross: 50, rpSame: 2000, rpCross: 3000, window: 90, minFare: 1000, pctSea: 20, windowSea: 180 }); }
    else return;
    render(); try { saveGameToLocalStorage(false); } catch (x) {}
  }
  function onChange(e) {
    const t = e.target; if (!t.dataset || !t.dataset.k) return;
    const v = parseFloat(t.value); if (isNaN(v)) return;
    const c = cfg(); c[t.dataset.k] = Math.max(0, t.dataset.k.startsWith('pct') ? Math.min(100, v) : v);
    try { saveGameToLocalStorage(false); } catch (x) {}
  }

  window.openIntegrationFareModal = function () { ensure(); render(); document.getElementById('integ-modal').style.display = 'flex'; };
})();
