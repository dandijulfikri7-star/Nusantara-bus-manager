/* ============================================================
   39-transit-info.js  (Fase 2af)
   DATA TRANSIT ANTARMODA & POI SEKITAR HALTE untuk Peta Grafis (js/38-peta-skema.js).
   Untuk tiap halte/stasiun pada peta, modul ini mencari:
     1) TRANSIT dari data game kamu sendiri (prioritas):
        - stasiun kereta + lini yang lewat (KRL, MRT/LRT, Trem, KA Lokal, KAJJ, Whoosh/HSR)
          -> KAJJ cukup disebut "KAJJ", moda lain disebut nama lininya
        - bandara & pelabuhan buatan pemain
        - rute bus kelompok LAIN (AKAP / AKDP / Transum / Mikrotrans) yang berhenti di halte yang sama
          (terminal bersama)
     2) TRANSIT dunia nyata (data bawaan, pelengkap): stasiun KRL/LRT/MRT/KA/Whoosh + lin,
        bandara, pelabuhan, terminal bus. Koordinat perkiraan -> dicocokkan dengan radius & nama.
        Moda yang sudah ada di data game tidak digandakan.
     3) POI: tempat penting di sekitar halte (RS, mal, kampus, pasar, kantor pemerintah, dst.)
        dari POI game (OSM yang termuat + daftar bawaan), radius jalan kaki.
   (Fase 2ah) Untuk lini KOMUTER/LOKAL (KRL, MRT/LRT, KA Lokal/Trem), Transum, Mikrotrans & Whoosh, titik transit
   memakai SIMBOL LINI-nya sendiri (teks + warna lini, mis. "Bk4"), bukan lencana moda/kelompok ("TRS"/"KRL").
   AKAP/AKDP/KAJJ/bandara/pelabuhan/terminal tetap memakai lencana moda.
   Hanya tampilan: tidak mengubah simulasi / data save.
   API: window.ntTransitCollect(model, opts) -> { byKey: Map, modes: Set, nPoi, nTransit }
        window.ntTransitModes  (metadata lencana & nama moda)
   Mau menambah titik transit sendiri? Tambahkan baris di RAW (format di bawah).
   ============================================================ */
(function () {
  'use strict';

  /* ---------- metadata moda (lencana peta & legenda) ---------- */
  const MODES = {
    W: { chip: 'W', col: '#be123c', name: 'Whoosh', order: 1 },
    J: { chip: 'KAJJ', col: '#854d0e', name: 'KA Jarak Jauh (KAJJ)', order: 2 },
    K: { chip: 'KRL', col: '#7c3aed', name: 'KRL Commuter Line', order: 3 },
    L: { chip: 'LRT', col: '#db2777', name: 'LRT', order: 4 },
    M: { chip: 'MRT', col: '#1e40af', name: 'MRT', order: 5 },
    O: { chip: 'KA', col: '#c2410c', name: 'KA Lokal / KA Bandara', order: 6 },
    A: { chip: 'BDR', col: '#0369a1', name: 'Bandara', glyph: 'plane', order: 7 },
    P: { chip: 'PLB', col: '#1e3a8a', name: 'Pelabuhan', glyph: 'boat', order: 8 },
    T: { chip: 'TRM', col: '#4d7c0f', name: 'Terminal bus', glyph: 'bus', order: 9 },
    AKAP: { chip: 'AKAP', col: '#d97706', name: 'AKAP', order: 10 },
    AKDP: { chip: 'AKDP', col: '#15803d', name: 'AKDP', order: 11 },
    PRT: { chip: 'PRT', col: '#b45309', name: 'Perintis', order: 11.5 },
    TRS: { chip: 'TRS', col: '#0284c7', name: 'Transum', order: 12 },
    MKT: { chip: 'MKT', col: '#0d9488', name: 'Mikrotrans', order: 13 }
  };
  window.ntTransitModes = MODES;

  const POI_META = {
    HOSPITAL: { tag: 'RS', col: '#dc2626', w: 9 }, MALL: { tag: 'Mal', col: '#2563eb', w: 8 }, UNIVERSITY: { tag: 'Kampus', col: '#6366f1', w: 8 },
    MARKET: { tag: 'Pasar', col: '#0ea5e9', w: 7 }, TOURISM: { tag: 'Wisata', col: '#0891b2', w: 7 }, GOV: { tag: 'Pemerintah', col: '#64748b', w: 6 },
    MUSEUM: { tag: 'Museum', col: '#0891b2', w: 6 }, HISTORIC: { tag: 'Sejarah', col: '#a16207', w: 5 }, WORSHIP: { tag: 'Ibadah', col: '#64748b', w: 5 },
    OFFICE: { tag: 'Kantor', col: '#78716c', w: 4 }, SCHOOL: { tag: 'Sekolah', col: '#7c3aed', w: 3 }, PARK: { tag: 'Taman', col: '#16a34a', w: 3 }
  };
  window.ntTransitPoiMeta = POI_META;

  /* ---------- simbol lini ----------
     token = 'S|teks|warna|warnaTeks' -> dipakai Peta Grafis sebagai lencana lini (bukan lencana moda) */
  const mkTok = (text, col, fg) => 'S|' + String(text || '•').replace(/[|]/g, '').trim().slice(0, 5) + '|' + (col || '#475569') + '|' + (fg || '#ffffff');
  // lini dunia nyata (warna perkiraan mengikuti peta jaringan resmi): [mode, pola nama, teks, warna]
  const REAL_SYM = [
    ['K', /cikarang/i, 'CK', '#1d4ed8'], ['K', /bogor/i, 'BGR', '#dc2626'], ['K', /rangkasbitung/i, 'RB', '#16a34a'],
    ['K', /tangerang/i, 'TNG', '#92400e'], ['K', /tanjung\s*priok/i, 'TPK', '#db2777'], ['K', /jogja|yogya|solo/i, 'YK-SL', '#ea580c'],
    ['L', /bekasi/i, 'Bks', '#dc2626'], ['L', /cibubur/i, 'Cbb', '#16a34a'],
    ['M', /utara|selatan/i, 'NS', '#1e40af'], ['O', /bandara/i, 'KAB', '#c2410c']
  ];
  function realTok(m, label) {
    for (let i = 0; i < REAL_SYM.length; i++) if (REAL_SYM[i][0] === m && REAL_SYM[i][1].test(label)) return mkTok(REAL_SYM[i][2], REAL_SYM[i][3], '#ffffff');
    return null;
  }
  const SYM_MODES = { K: 1, L: 1, M: 1, O: 1, W: 1 };   // komuter / lokal / Whoosh -> simbol lini

  /* ---------- util ---------- */
  const RAD = Math.PI / 180;
  function dm(a, b, c, d) { const dy = (c - a) * 110540, dx = (d - b) * 111320 * Math.cos((a + c) / 2 * RAD); return Math.sqrt(dx * dx + dy * dy); }
  const norm = s => String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  function coordOf(c) {
    if (Array.isArray(c) && isFinite(c[0]) && isFinite(c[1])) return [+c[0], +c[1]];
    if (c && isFinite(c.lat) && isFinite(c.lng != null ? c.lng : c.lon)) return [+c.lat, +(c.lng != null ? c.lng : c.lon)];
    return null;
  }
  function gs() { try { return (typeof gameState !== 'undefined') ? gameState : (window.gameState || null); } catch (e) { return window.gameState || null; } }
  function safe(fn, dflt) { try { return fn(); } catch (e) { return dflt; } }
  const short = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };

  /* ---------- DATA TRANSIT DUNIA NYATA (perkiraan) ----------
     [nama, lat, lng, radius_m, 'kode:detail|kode:detail', [alias nama halte]]
     kode: K=KRL (detail=lin) · L=LRT · M=MRT · J=KAJJ · O=KA Lokal/KA Bandara (detail=lini)
           W=Whoosh · A=bandara · P=pelabuhan · T=terminal (detail=jenis trayek)
     Koordinat perkiraan; radius dibuat longgar agar halte di sekitarnya tetap terhubung. */
  const RAW = [
    // ---- Bekasi - Cikarang ----
    ['Stasiun Bekasi', -6.2362, 107.0000, 400, 'K:Lin Cikarang|J'],
    ['Stasiun Bekasi Timur', -6.2480, 107.0140, 400, 'K:Lin Cikarang', ['stasiun bekasi timur']],
    ['Stasiun Tambun', -6.2586, 107.0535, 500, 'K:Lin Cikarang'],
    ['Stasiun Cibitung', -6.2650, 107.0840, 550, 'K:Lin Cikarang'],
    ['Stasiun Metland Telaga Murni', -6.2655, 107.1235, 550, 'K:Lin Cikarang', ['stasiun telaga murni', 'stasiun metland']],
    ['Stasiun Cikarang', -6.2557, 107.1465, 500, 'K:Lin Cikarang|J|O:KA Lokal Walahar (Cikampek / Purwakarta)'],
    ['Stasiun Kranji', -6.2268, 106.9755, 400, 'K:Lin Cikarang'],
    ['Terminal Induk Bekasi', -6.2496, 107.0135, 450, 'T:AKAP, AKDP, bus kota & angkot', ['terminal bekasi']],
    ['LRT Jati Mulya', -6.2760, 107.0215, 650, 'L:Lin Bekasi (Jati Mulya – Dukuh Atas)', ['lrt jatimulya', 'stasiun jatimulya', 'stasiun jati mulya', 'stasiun lrt jati mulya']],
    ['LRT Bekasi Barat', -6.2540, 106.9890, 650, 'L:Lin Bekasi'],
    ['LRT Cikunir 2', -6.2570, 106.9590, 600, 'L:Lin Bekasi'],
    ['LRT Cikunir 1', -6.2590, 106.9390, 600, 'L:Lin Bekasi'],
    ['LRT Jati Bening Baru', -6.2610, 106.9210, 600, 'L:Lin Bekasi', ['lrt jatibening baru']],
    // ---- Jakarta ----
    ['Stasiun Halim (LRT & Whoosh)', -6.2646, 106.8873, 600, 'W:Jakarta – Bandung|L:Lin Bekasi', ['stasiun halim', 'lrt halim', 'stasiun whoosh halim']],
    ['Bandara Halim Perdanakusuma', -6.2666, 106.8910, 1500, 'A'],
    ['Stasiun Cawang (KRL & LRT)', -6.2429, 106.8680, 400, 'K:Lin Bogor|L:Lin Bekasi, Lin Cibubur', ['stasiun cawang', 'lrt cawang']],
    ['Stasiun Jatinegara', -6.2150, 106.8700, 400, 'K:Lin Cikarang|J'],
    ['Stasiun Manggarai', -6.2099, 106.8500, 450, 'K:Lin Bogor, Lin Cikarang|J|O:KA Bandara (Soekarno-Hatta)'],
    ['Stasiun Pasar Senen', -6.1757, 106.8441, 400, 'K:Lin Cikarang|J'],
    ['Stasiun Gambir', -6.1767, 106.8307, 400, 'J'],
    ['Stasiun Jakarta Kota', -6.1376, 106.8143, 400, 'K:Lin Bogor, Lin Cikarang'],
    ['Stasiun Kampung Bandan', -6.1330, 106.8260, 400, 'K:Lin Cikarang, Lin Tanjung Priok'],
    ['Stasiun Tanah Abang', -6.1860, 106.8120, 400, 'K:Lin Rangkasbitung'],
    ['Stasiun Tanjung Priok', -6.1100, 106.8800, 400, 'K:Lin Tanjung Priok'],
    ['Stasiun Duri', -6.1500, 106.8010, 350, 'K:Lin Tangerang'],
    ['Stasiun Tangerang', -6.1760, 106.6330, 350, 'K:Lin Tangerang'],
    ['Stasiun Serpong', -6.3200, 106.6650, 350, 'K:Lin Rangkasbitung'],
    ['Stasiun Rangkasbitung', -6.3590, 106.2520, 400, 'K:Lin Rangkasbitung'],
    ['Stasiun Depok', -6.4040, 106.8170, 350, 'K:Lin Bogor'],
    ['Stasiun Bogor', -6.5950, 106.7900, 450, 'K:Lin Bogor|J'],
    ['LRT Dukuh Atas BNI', -6.2000, 106.8225, 450, 'L:Lin Bekasi, Lin Cibubur|M:Lin Utara – Selatan', ['stasiun dukuh atas', 'mrt dukuh atas']],
    ['LRT Kampung Rambutan', -6.3090, 106.8830, 450, 'L:Lin Cibubur', ['stasiun kampung rambutan']],
    ['MRT Blok M BCA', -6.2442, 106.7983, 400, 'M:Lin Utara – Selatan', ['mrt blok m']],
    ['MRT Bundaran HI', -6.1930, 106.8230, 400, 'M:Lin Utara – Selatan'],
    ['MRT Lebak Bulus', -6.2893, 106.7742, 450, 'M:Lin Utara – Selatan', ['mrt lebak bulus grab']],
    ['Terminal Pulogebang', -6.2125, 106.9335, 450, 'T:AKAP, AKDP, bus kota'],
    ['Terminal Kampung Rambutan', -6.3094, 106.8825, 450, 'T:AKAP, AKDP, bus kota & angkot'],
    ['Terminal Kalideres', -6.1552, 106.7058, 450, 'T:AKAP, AKDP, bus kota'],
    ['Terminal Pulo Gadung', -6.1860, 106.9080, 400, 'T:AKAP, AKDP, bus kota'],
    ['Terminal Kampung Melayu', -6.2250, 106.8650, 350, 'T:AKDP, bus kota & angkot'],
    ['Terminal Lebak Bulus', -6.2900, 106.7740, 350, 'T:bus kota & angkot'],
    ['Bandara Soekarno-Hatta', -6.1256, 106.6558, 2500, 'A|L:Skytrain Kalayang (Terminal 1 – 2 – 3 – Stasiun Bandara)|O:KA Bandara (Manggarai – Soekarno-Hatta)'],
    ['Pelabuhan Tanjung Priok', -6.1050, 106.8800, 2000, 'P'],
    ['Pelabuhan Sunda Kelapa', -6.1230, 106.8105, 900, 'P'],
    ['Pelabuhan Muara Angke', -6.1025, 106.7490, 900, 'P'],
    ['Pelabuhan Merak', -5.9328, 105.9975, 1500, 'P'],
    ['Pelabuhan Bakauheni', -5.8700, 105.7480, 1500, 'P'],
    ['Terminal Baranangsiang Bogor', -6.6022, 106.8053, 400, 'T:AKAP, AKDP, angkot'],
    // ---- Whoosh Jakarta - Bandung ----
    ['Stasiun Whoosh Karawang', -6.3400, 107.3850, 1000, 'W:Jakarta – Bandung'],
    ['Stasiun Whoosh Padalarang', -6.8410, 107.4770, 900, 'W:Jakarta – Bandung|O:KA Lokal Bandung Raya', ['stasiun padalarang']],
    ['Stasiun Whoosh Tegalluar', -6.9700, 107.7510, 900, 'W:Jakarta – Bandung'],
    // ---- Jawa Barat lainnya ----
    ['Stasiun Bandung', -6.9145, 107.6020, 400, 'J|O:KA Lokal Bandung Raya (Padalarang – Cicalengka)'],
    ['Stasiun Kiaracondong', -6.9250, 107.6510, 400, 'J|O:KA Lokal Bandung Raya'],
    ['Bandara Husein Sastranegara', -6.9006, 107.5763, 1100, 'A'],
    ['Bandara Kertajati', -6.6569, 108.1633, 2000, 'A'],
    ['Terminal Leuwipanjang', -6.9462, 107.5938, 400, 'T:AKAP, AKDP, angkot'],
    ['Terminal Cicaheum', -6.9016, 107.6558, 400, 'T:AKAP, AKDP, angkot'],
    ['Stasiun Cirebon Kejaksan', -6.7055, 108.5576, 400, 'J', ['stasiun cirebon']],
    ['Stasiun Cirebon Prujakan', -6.7160, 108.5640, 400, 'J', ['stasiun prujakan']],
    ['Terminal Harjamukti Cirebon', -6.7436, 108.5528, 450, 'T:AKAP, AKDP, angkot'],
    // ---- Jawa Tengah & DIY ----
    ['Stasiun Semarang Tawang', -6.9681, 110.4261, 400, 'J', ['stasiun tawang']],
    ['Stasiun Semarang Poncol', -6.9667, 110.4147, 400, 'J', ['stasiun poncol']],
    ['Bandara Ahmad Yani Semarang', -6.9728, 110.3753, 1500, 'A'],
    ['Pelabuhan Tanjung Emas', -6.9490, 110.4260, 1200, 'P'],
    ['Stasiun Yogyakarta (Tugu)', -7.7894, 110.3637, 400, 'J|K:Commuter Line Jogja – Solo|O:KA Bandara YIA', ['stasiun tugu', 'stasiun yogyakarta']],
    ['Stasiun Lempuyangan', -7.7900, 110.3755, 400, 'J|K:Commuter Line Jogja – Solo'],
    ['Bandara Internasional Yogyakarta (YIA)', -7.9006, 110.0569, 2200, 'A|O:KA Bandara YIA'],
    ['Terminal Giwangan', -7.8347, 110.3923, 450, 'T:AKAP, AKDP, angkot'],
    ['Stasiun Solo Balapan', -7.5565, 110.8210, 400, 'J|K:Commuter Line Jogja – Solo|O:KA Bandara Adi Soemarmo', ['stasiun balapan']],
    ['Stasiun Solo Purwosari', -7.5680, 110.8070, 400, 'K:Commuter Line Jogja – Solo', ['stasiun purwosari']],
    ['Bandara Adi Soemarmo', -7.5160, 110.7570, 1800, 'A'],
    ['Terminal Tirtonadi', -7.5515, 110.8178, 450, 'T:AKAP, AKDP, angkot'],
    // ---- Jawa Timur ----
    ['Stasiun Surabaya Gubeng', -7.2653, 112.7522, 400, 'J', ['stasiun gubeng']],
    ['Stasiun Surabaya Pasar Turi', -7.2455, 112.7290, 400, 'J', ['stasiun pasar turi']],
    ['Bandara Internasional Juanda', -7.3798, 112.7868, 2200, 'A'],
    ['Pelabuhan Tanjung Perak', -7.1994, 112.7327, 1500, 'P'],
    ['Terminal Purabaya (Bungurasih)', -7.3515, 112.7244, 450, 'T:AKAP, AKDP, angkot', ['terminal bungurasih']],
    ['Stasiun Malang', -7.9777, 112.6368, 400, 'J'],
    ['Terminal Arjosari Malang', -7.9344, 112.6589, 400, 'T:AKAP, AKDP, angkot'],
    ['Pelabuhan Ketapang Banyuwangi', -8.1416, 114.3965, 1200, 'P']
  ];
  const HUBS = RAW.map(r => ({
    name: r[0], lat: r[1], lng: r[2], r: r[3], nn: norm(r[0]), al: (r[5] || []).map(norm),
    modes: String(r[4]).split('|').map(t => { const i = t.indexOf(':'); return { m: i < 0 ? t : t.slice(0, i), l: i < 0 ? '' : t.slice(i + 1).trim() }; })
  }));

  /* ---------- POI tambahan bawaan (sedikit, yang pasti) ---------- */
  const EXTRA_POIS = [
    { name: 'Summarecon Mall Bekasi', cat: 'MALL', coords: [-6.2262, 107.0006] },
    { name: 'Stadion Patriot Candrabhaga', cat: 'TOURISM', coords: [-6.2234, 106.9905] }
  ];

  /* ---------- sumber POI ---------- */
  function poiPool() {
    const out = [], seen = new Set(), G = gs();
    const add = (name, cat, c, boost) => {
      c = coordOf(c); if (!c || !name || !cat) return;
      const nn = norm(name); if (nn.length < 3) return;
      const key = nn + '|' + Math.round(c[0] * 400) + '|' + Math.round(c[1] * 400);
      if (seen.has(key)) return; seen.add(key);
      out.push({ name: String(name), nn, cat, lat: c[0], lng: c[1], boost: +boost || 0 });
    };
    safe(() => (G && G.pois || []).forEach(p => add(p.name, p.cat, p.coords, p.demandBoost)));
    safe(() => { if (typeof REAL_POIS !== 'undefined' && Array.isArray(REAL_POIS)) REAL_POIS.forEach(p => add(p.name, p.cat, p.coords, p.demandBoost)); });
    EXTRA_POIS.forEach(p => add(p.name, p.cat, p.coords, 30));
    return out;
  }
  function gridOf(items) {
    const g = new Map(), CS = 0.004;
    items.forEach(it => { const k = Math.floor(it.lat / CS) + ',' + Math.floor(it.lng / CS); (g.get(k) || g.set(k, []).get(k)).push(it); });
    return { near(lat, lng, rM) {
      const n = Math.ceil(rM / 440) + 1, cy = Math.floor(lat / CS), cx = Math.floor(lng / CS), res = [];
      for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) { const l = g.get((cy + a) + ',' + (cx + b)); if (l) for (let i = 0; i < l.length; i++) res.push(l[i]); }
      return res;
    } };
  }

  /* ---------- sumber transit dari game ---------- */
  function svcToMode(l) {
    const t = l.serviceType;
    if (t === 'KRL') return 'K';
    if (t === 'MRT') return 'M';
    if (t === 'LRT') return 'L';
    if (t === 'MRT_LRT') return /lrt/i.test((l.name || '') + ' ' + (l.signageText || '')) ? 'L' : 'M';
    if (t === 'KA_JARAK_JAUH') return 'J';
    if (t === 'HSR') return 'W';
    if (t === 'KA_LOKAL' || t === 'TREM') return 'O';
    return 'O';
  }
  function lineLabel(l) {
    const nm = String(l.name || '').trim(), sg = String(l.signageText || '').trim();
    return nm || sg || 'Lini';
  }
  function busMode(t) { return t === 'AKAP' ? 'AKAP' : t === 'AKDP' ? 'AKDP' : t === 'PERINTIS' ? 'PRT' : t === 'TRANSUM' ? 'TRS' : 'MKT'; }

  function gameSources(excl) {
    const G = gs() || {}, src = { stations: [], airports: [], ports: [], routes: [] };
    const lines = (G.trainLines || []).filter(l => !excl.has(l.id));
    (G.trainStations || []).forEach(st => {
      const c = coordOf(st.coords); if (!c) return;
      const here = lines.filter(l => (l.nodes || []).some(n => n && n.stationId === st.id));
      if (here.length) src.stations.push({ id: st.id, name: st.name, lat: c[0], lng: c[1], lines: here });
    });
    const as = G.airSea || {};
    (as.airports || []).forEach(a => {
      const c = coordOf(a.terminal && a.terminal.coords) || (a.rwy && a.rwy.a && a.rwy.b ? [(a.rwy.a[0] + a.rwy.b[0]) / 2, (a.rwy.a[1] + a.rwy.b[1]) / 2] : null);
      if (c) src.airports.push({ name: a.name, lat: c[0], lng: c[1] });
    });
    (as.ports || []).forEach(p => { const c = coordOf(p.coords); if (c) src.ports.push({ name: p.name, lat: c[0], lng: c[1] }); });
    (G.routes || []).forEach(r => {
      if (excl.has(r.id)) return;
      const stops = (r.nodes || []).filter(n => n && n.type === 'STOP' && coordOf(n.coords)).map(n => ({ id: n.stopId, c: coordOf(n.coords) }));
      if (stops.length) src.routes.push({ r, stops });
    });
    return src;
  }

  const m1 = t => t.m;
  /* ---------- simpul game yang TERHUBUNG ke satu stasiun/halte: gedung terintegrasi + penghubung (JPO/skybridge/terowongan/zebra) ---------- */
  function linkedNodes(kind, id) {
    const out = [], seen = new Set([kind + ':' + id]), G = gs() || {};
    const addN = (k, i, via, viaName, ctype, dist) => {
      const key = k + ':' + i; if (!i || seen.has(key)) return; seen.add(key);
      let name = ''; if (k === 'AIRPORT' || k === 'PORT') name = safe(() => connNode(k, i, 'main').name, '');
      out.push({ kind: k, id: i, via, viaName, ctype, dist, name });
    };
    const group = [{ kind, id }];
    (G.stationBuildings || []).forEach(b => {
      const has = kind === 'STATION' ? (b.stationIds || []).includes(id) : (b.stopIds || []).includes(id);
      if (!has) return;
      (b.stationIds || []).forEach(i => { if (!(kind === 'STATION' && i === id)) { addN('STATION', i, 'gedung', b.name); group.push({ kind: 'STATION', id: i }); } });
      (b.stopIds || []).forEach(i => { if (!(kind === 'STOP' && i === id)) { addN('STOP', i, 'gedung', b.name); group.push({ kind: 'STOP', id: i }); } });
    });
    (G.connectors || []).forEach(c => {
      const A = { kind: c.aKind || 'STOP', id: c.aId || c.aStopId }, B = { kind: c.bKind || 'STOP', id: c.bId || c.bStopId };
      const hitA = group.some(g => g.kind === A.kind && g.id === A.id), hitB = group.some(g => g.kind === B.kind && g.id === B.id);
      if (hitA === hitB) return;
      const o = hitA ? B : A;
      const dist = safe(() => { const a = connEnd(c, 'a'), b = connEnd(c, 'b'); return map.distance(a.coords, b.coords); }, 0);
      addN(o.kind, o.id, 'penghubung', '', c.type, dist);
    });
    return out;
  }

  /* ---------- pengumpul utama ---------- */
  window.ntTransitCollect = function (model, opts) {
    opts = opts || {};
    const mode = opts.transit || 'all', wantPoi = opts.poi !== false;
    const byKey = new Map(), usedModes = new Set();
    let nPoi = 0, nTransit = 0;
    const excl = new Set(); model.lines.forEach(l => excl.add(l.id));
    const stations = Array.from(model.stations.values());
    const G = mode !== 'off' ? gameSources(excl) : null;
    const selfKind = (model.lines[0] && model.lines[0].kind === 'train') ? 'STATION' : 'STOP';
    // identitas kelompok yang sedang digambar (dipakai membuang "transit ke lini sendiri" dari data dunia nyata)
    const own = { text: norm(String(opts.title || '')), modes: new Set() };
    model.lines.forEach(l => { own.text += ' ' + norm((l.name || '') + ' ' + (l.signageText || '')); });
    safe(() => (gs().trainLines || []).filter(l => excl.has(l.id)).forEach(l => { own.modes.add(svcToMode(l)); own.text += ' ' + norm((l.name || '') + ' ' + (l.signageText || '')); }));
    const sameCorridor = (m, label) => {
      if (!own.modes.has(m)) return false;
      const ws = norm(String(label).replace(/^\s*lini?\s+/i, '')).split(' ').filter(w => w.length >= 4);
      return ws.length ? ws.some(w => own.text.includes(w)) : true;
    };
    // indeks game: stasiun per id & rute bus per halte
    const stById = new Map(), routesByStop = new Map();
    if (G) {
      G.stations.forEach(x => stById.set(x.id, x));
      G.routes.forEach(o => o.stops.forEach(t => { if (t.id) { if (!routesByStop.has(t.id)) routesByStop.set(t.id, []); routesByStop.get(t.id).push(o.r); } }));
    }
    const pool = wantPoi ? poiPool() : [], grid = gridOf(pool);
    // stasiun POI bertipe terminal / bandara / pelabuhan (pelengkap terakhir)
    const poiTransit = pool.filter(p => p.cat === 'TERMINAL' || p.cat === 'AIRPORT');

    stations.forEach(s => {
      const hn = norm(s.name), items = [], have = new Set();
      const push = it => { if (!items.some(x => x.m === it.m && x.title === it.title && (x.tok || '') === (it.tok || '') && (x.tok ? x.detail === it.detail : true))) { items.push(it); have.add(it.m); } };

      const coveredL = new Set(), coveredR = new Set();
      if (mode !== 'off') {
        /* 0) game: TERHUBUNG lewat gedung terintegrasi / penghubung (JPO, skybridge, terowongan, zebra) -> prioritas utama */
        linkedNodes(selfKind, s.key).forEach(L => {
          const via = L.via === 'gedung' ? '🏢 ' + (L.viaName || 'Gedung terintegrasi') : (((window.__ntConnTypes || {})[L.ctype] || {}).icon || '🔗') + ' ' + (((window.__ntConnTypes || {})[L.ctype] || {}).short || 'Penghubung');
          const dd = L.dist || 0;
          if (L.kind === 'STATION') {
            const st = stById.get(L.id); if (!st) return;
            const nm = st.name;
            st.lines.forEach(l => {
              coveredL.add(l.id); const m = svcToMode(l);
              if (SYM_MODES[m]) push({ m, tok: mkTok(l.signageText || lineLabel(l), l.signageColor || (MODES[m] || {}).col, l.signageTextColor), title: nm, detail: lineLabel(l), d: dd, src: 'game', via });
              else push({ m, title: nm, detail: lineLabel(l), d: dd, src: 'game', via });
            });
          } else if (L.kind === 'STOP') {
            const rs = routesByStop.get(L.id) || []; if (!rs.length) return;
            const nm = (safe(() => gs().stops.find(x => x.id === L.id).name, '') || 'Halte');
            const byM = {};
            rs.forEach(r => { if (coveredR.has(r.id)) return; coveredR.add(r.id); (byM[busMode(r.type)] = byM[busMode(r.type)] || []).push(r); });
            Object.keys(byM).forEach(m => {
              if (m === 'TRS' || m === 'MKT') byM[m].forEach(r => push({ m, tok: mkTok(r.signageText || r.name, r.signageColor || (MODES[m] || {}).col, r.signageTextColor), title: nm, detail: String(r.name || r.signageText || 'Rute'), d: dd, src: 'game', via }));
              else { const names = byM[m].map(r => String(r.name || r.signageText || 'Rute')); push({ m, title: nm, detail: names.slice(0, 3).join(', ') + (names.length > 3 ? ' +' + (names.length - 3) : ''), d: dd, src: 'game', via }); }
            });
          } else if (L.kind === 'AIRPORT') push({ m: 'A', title: L.name || 'Bandara', detail: '', d: dd, src: 'game', via });
          else if (L.kind === 'PORT') push({ m: 'P', title: L.name || 'Pelabuhan', detail: '', d: dd, src: 'game', via });
        });
        /* 1) game: stasiun + lini lain */
        G.stations.forEach(st => {
          const d = dm(s.lat, s.lng, st.lat, st.lng), sameName = norm(st.name) === hn;
          if (d > 230 && !(sameName && d < 800)) return;
          const by = {}; st.lines.filter(l => !coveredL.has(l.id)).forEach(l => { const m = svcToMode(l); (by[m] = by[m] || []).push(l); });
          Object.keys(by).forEach(m => {
            const ls = by[m], names = ls.map(lineLabel);
            if (SYM_MODES[m]) {                                       // simbol lini sendiri (teks + warna lini)
              ls.forEach(l => push({ m, tok: mkTok(l.signageText || lineLabel(l), l.signageColor || (MODES[m] || {}).col, l.signageTextColor), title: st.name, detail: lineLabel(l), d, src: 'game' }));
              return;
            }
            const detail = m === 'J' ? 'KAJJ' : (names.slice(0, 3).join(', ') + (names.length > 3 ? ' +' + (names.length - 3) : ''));
            push({ m, title: st.name, detail, d, src: 'game' });
          });
        });
        /* 2) game: bandara & pelabuhan */
        G.airports.forEach(a => { const d = dm(s.lat, s.lng, a.lat, a.lng); if (d <= 1500) push({ m: 'A', title: a.name, detail: '', d, src: 'game' }); });
        G.ports.forEach(p => { const d = dm(s.lat, s.lng, p.lat, p.lng); if (d <= 900) push({ m: 'P', title: p.name, detail: '', d, src: 'game' }); });
        /* 3) game: rute bus kelompok lain di halte yang sama (terminal bersama) */
        const by = {};
        G.routes.forEach(o => {
          let near = false;
          for (let i = 0; i < o.stops.length; i++) {
            const t = o.stops[i];
            if ((t.id && t.id === s.key) || dm(s.lat, s.lng, t.c[0], t.c[1]) <= (selfKind === 'STATION' ? 230 : 110)) { near = true; break; }
          }
          if (!near || coveredR.has(o.r.id)) return;
          const m = busMode(o.r.type); (by[m] = by[m] || []).push(o.r);
        });
        Object.keys(by).forEach(m => {
          const rs = by[m], grp = {};
          if (m === 'TRS' || m === 'MKT') {                               // Transum / Mikrotrans: simbol rute-nya sendiri
            const seenR = new Set();
            rs.forEach(r => { if (seenR.has(r.id)) return; seenR.add(r.id);
              push({ m, tok: mkTok(r.signageText || r.name, r.signageColor || (MODES[m] || {}).col, r.signageTextColor), title: 'Terminal bersama', detail: String(r.name || r.signageText || 'Rute'), d: 0, src: 'game', bus: true }); });
            return;
          }
          rs.forEach(r => { const g = (r.customGroup || '').trim(); (grp[g] = grp[g] || []).push(String(r.name || r.signageText || 'Rute')); });
          const parts = Object.keys(grp).slice(0, 3).map(g => { const nm = `${grp[g].slice(0, 2).join(', ')}${grp[g].length > 2 ? ' +' + (grp[g].length - 2) : ''}`; return g ? `“${g}”: ${nm}` : nm; });
          const more = Object.keys(grp).length - 3;
          push({ m, title: 'Terminal bersama', detail: parts.join(' · ') + (more > 0 ? ' · +' + more + ' lainnya' : ''), d: 0, src: 'game', bus: true });
        });
      }
      /* 4) dunia nyata (pelengkap) */
      if (mode === 'all') {
        const gameHave = new Set(have), cand = [];
        HUBS.forEach(h => {
          const d = dm(s.lat, s.lng, h.lat, h.lng);
          const byName = hn && (hn === h.nn || (' ' + hn + ' ').includes(' ' + h.nn + ' ') || h.al.some(a => a && (hn === a || (' ' + hn + ' ').includes(' ' + a + ' '))));
          if (d <= h.r || (byName && d <= Math.max(1500, h.r * 3))) cand.push({ h, d, byName });
        });
        // nama halte yang memuat nama hub lebih panjang menggugurkan hub bernama lebih pendek
        const nameHits = cand.filter(c => c.byName);
        const final = cand.filter(c => !nameHits.some(o => o !== c && o.h.nn.length > c.h.nn.length && o.h.nn.includes(c.h.nn)));
        final.sort((a, b) => a.d - b.d).slice(0, 3).forEach(c => {
          c.h.modes.forEach(t => {
            if (gameHave.has(t.m)) return;
            const dd = c.byName ? 0 : c.d;
            let tl = t.l;
            if (SYM_MODES[m1(t)] && t.m !== 'W' && t.l) {               // satu simbol per lini (Lin Bogor, Lin Cikarang, ...)
              const labs = t.l.replace(/\([^)]*\)/g, '').split(',').map(x => x.trim()).filter(Boolean);
              const keep = labs.filter(lb => !sameCorridor(t.m, lb));       // jangan tampilkan "transit" ke lini yang sedang digambar
              if (!keep.length) return;
              let any = false;
              keep.forEach(lb => { const tk = realTok(t.m, lb); if (tk) { any = true; push({ m: t.m, tok: tk, title: c.h.name, detail: lb, d: dd, src: 'nyata' }); } });
              if (any) return;
              tl = keep.join(', ');
            }
            push({ m: t.m, title: c.h.name, detail: t.m === 'J' ? 'KAJJ' : (t.m === 'A' || t.m === 'P' ? '' : tl), d: dd, src: 'nyata' });
          });
        });
        // terminal / bandara / pelabuhan dari POI game yang belum tercakup
        poiTransit.forEach(p => {
          const isAir = p.cat === 'AIRPORT' || /bandara|airport/i.test(p.name), isPort = /pelabuhan|dermaga|ferry/i.test(p.name);
          const m = isPort ? 'P' : isAir ? 'A' : 'T', lim = m === 'A' ? 1500 : m === 'P' ? 900 : 260;
          if (have.has(m)) return;
          const d = dm(s.lat, s.lng, p.lat, p.lng); if (d <= lim) push({ m, title: p.name, detail: '', d, src: 'peta' });
        });
      }
      // urutan: game terhubung (gedung/penghubung) > game sekitar > peta > data dunia nyata; lalu moda
      const srcRank = it => it.src === 'game' ? (it.via ? 0 : 1) : (it.src === 'peta' ? 2 : 3);
      items.sort((a, b) => srcRank(a) - srcRank(b) || ((MODES[a.m] || {}).order || 99) - ((MODES[b.m] || {}).order || 99) || a.d - b.d);

      /* POI sekitar halte (jalan kaki) */
      let pois = [];
      if (wantPoi) {
        const seenN = new Set();
        pois = grid.near(s.lat, s.lng, 300).map(p => ({ p, d: dm(s.lat, s.lng, p.lat, p.lng) }))
          .filter(o => o.d <= 300 && POI_META[o.p.cat] && !(hn && o.p.nn.length > 4 && (hn.includes(o.p.nn) || o.p.nn.includes(hn))))
          .map(o => ({ name: o.p.name, cat: o.p.cat, d: o.d, sc: POI_META[o.p.cat].w + o.p.boost / 10 - o.d / 90 }))
          .sort((a, b) => b.sc - a.sc)
          .filter(o => { const k = norm(o.name); if (seenN.has(k)) return false; seenN.add(k); return true; })
          .slice(0, 3);
      }
      if (items.length || pois.length) {
        byKey.set(s.key, { items, pois });
        items.forEach(i => { if (!i.tok) usedModes.add(i.m); }); nPoi += pois.length; if (items.length) nTransit++;
      }
    });
    return { byKey, modes: usedModes, nPoi, nTransit };
  };
  window.__ntConnTypes = safe(() => CONNECTOR_TYPES, {});
  window._ntTransitInternals = { HUBS, dm, norm };
})();
