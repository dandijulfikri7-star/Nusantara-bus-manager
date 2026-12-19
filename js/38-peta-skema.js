/* ============================================================
   38-peta-skema.js  (Fase 2ae)
   PETA GRAFIS (skema transit) untuk satu kelompok trayek / lini kereta.
   Tombol "🖼️ Peta Grafis" ada di header tiap kelompok (tab Trayek) dan di
   jendela Diagram Kelompok. Hasilnya gambar PNG yang bisa dilihat, diperbesar,
   dan disimpan / dibagikan:
     - garis rute berwarna ala peta jaringan transit (sudut 45°/90°, tikungan membulat),
       lini yang berbagi ruas digambar berdampingan,
     - nama halte/stasiun (ujung & titik pindah lini diutamakan), lencana lini di ujung rute,
     - nama wilayah (kota/kabupaten) yang dilewati + daftar "Melewati: ..." per lini,
     - latar daratan & laut diambil dari peta OpenStreetMap (butuh internet / peta offline),
       lalu disederhanakan jadi warna bersih. Tanpa internet peta tetap jadi, tanpa latar daratan.
     - (Fase 2af) penanda TRANSIT antarmoda (lencana KRL/LRT/MRT/KAJJ/Whoosh/KA lokal, bandara, pelabuhan,
       terminal, rute AKAP/AKDP/Transum kelompok lain) di peta + daftar rinci di legenda, dan POI sekitar halte
       (data: js/39-transit-info.js).
   - (Fase 2ag) penanda transit dirapikan (kapsul / lingkaran kecil seragam), panah kecil samar untuk halte
     SEARAH (tanpa halte seberang), tanpa kata "kelompok" di legenda, dan tata letak baru "Garis lurus"
     bergaya peta jaringan KAI Commuter (garis 0°/45°/90°, nama halte miring 45°, latar putih).
   Tidak mengubah simulasi atau data save.
   ============================================================ */
(function () {
  'use strict';

  const FONT = '"Segoe UI", system-ui, -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const toast = m => { try { showToast(m); } catch (e) { try { console.log(m); } catch (e2) { /* abaikan */ } } };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const tick = () => new Promise(r => setTimeout(r, 16));

  /* ---------------------------------------------------------
     PROYEKSI (Web Mercator, sama dengan petak peta OSM)
     --------------------------------------------------------- */
  const mercU = lng => (lng + 180) / 360;
  const mercV = lat => { const s = Math.sin(clamp(lat, -85, 85) * Math.PI / 180); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };
  const invLng = u => u * 360 - 180;
  const invLat = v => { const n = Math.PI * (1 - 2 * v); return 180 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))); };
  function distKm(la1, ln1, la2, ln2) {
    const R = 6371, d2r = Math.PI / 180, dLa = (la2 - la1) * d2r, dLn = (ln2 - ln1) * d2r;
    const a = Math.sin(dLa / 2) ** 2 + Math.cos(la1 * d2r) * Math.cos(la2 * d2r) * Math.sin(dLn / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
  }
  function normCoords(c) {
    if (Array.isArray(c) && isFinite(c[0]) && isFinite(c[1])) return [+c[0], +c[1]];
    if (c && isFinite(c.lat) && isFinite(c.lng != null ? c.lng : c.lon)) return [+c.lat, +(c.lng != null ? c.lng : c.lon)];
    return null;
  }
  function hashStr(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return h; }
  function cleanName(n) { const t = String(n || '').replace(/^\s*(halte|stasiun|stn\.?)\s+/i, '').trim(); return t || String(n || ''); }
  function slug(s) { return String(s || 'kelompok').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase().slice(0, 40) || 'kelompok'; }

  /* ---------------------------------------------------------
     WILAYAH (kota/kabupaten) — memakai POP_CENTERS milik game
     --------------------------------------------------------- */
  function popCenters() { try { return (typeof POP_CENTERS !== 'undefined' && Array.isArray(POP_CENTERS)) ? POP_CENTERS : []; } catch (e) { return []; } }
  function regionAt(lat, lng) {
    const P = popCenters(); if (!P.length) return null;
    const kl = 110.54, kg = 111.32 * Math.cos(lat * Math.PI / 180);
    let best = null, bs = 1e9;
    for (let i = 0; i < P.length; i++) {
      const c = P[i], dx = (lng - c.lng) * kg, dy = (lat - c.lat) * kl, d = Math.sqrt(dx * dx + dy * dy);
      if (d > c.R * 1.35 + 4) continue;
      const s = d <= c.R * 0.95 ? -1 + c.R / 100 : d / (c.R + 4); // di dalam kota kecil menang atas kabupaten besar
      if (s < bs) { bs = s; best = c; }
    }
    return best ? best.name : null;
  }
  function regionsAlong(stops) {
    const out = [], push = n => { if (n && out[out.length - 1] !== n) out.push(n); };
    for (let i = 0; i < stops.length; i++) {
      const a = stops[i].c; push(regionAt(a[0], a[1]));
      if (i < stops.length - 1) {
        const b = stops[i + 1].c, steps = Math.min(40, Math.floor(distKm(a[0], a[1], b[0], b[1]) / 1.2));
        for (let s = 1; s <= steps; s++) { const t = s / (steps + 1); push(regionAt(lerp(a[0], b[0], t), lerp(a[1], b[1], t))); }
      }
    }
    return Array.from(new Set(out));
  }
  const SEAS = [
    ['Laut Jawa', -5.6, 112.5], ['Laut Jawa', -5.7, 108.2], ['Samudra Hindia', -9.2, 112.0], ['Samudra Hindia', -8.9, 106.4], ['Samudra Hindia', -9.0, 109.5],
    ['Selat Sunda', -5.95, 105.75], ['Teluk Jakarta', -5.97, 106.85], ['Selat Madura', -7.12, 112.8], ['Selat Bali', -8.28, 114.43],
    ['Laut Bali', -7.9, 115.1], ['Selat Lombok', -8.7, 115.75], ['Teluk Lampung', -5.62, 105.2], ['Selat Bangka', -2.5, 105.9], ['Laut Natuna Utara', 1.5, 108.0]
  ];

  /* ---------------------------------------------------------
     MODEL: lini, halte, ruas unik, ujung rute
     --------------------------------------------------------- */
  function buildModel(lines) {
    const stations = new Map(), out = [];
    lines.forEach((ln, li) => {
      const stops = [];
      (ln.seq || []).forEach(s => { const c = normCoords(s && s.coords); if (c && s.key) stops.push({ key: String(s.key), name: s.name, c }); });
      const seen = new Set(), edges = [], deg = new Map(), order = [], inOrder = new Set();
      stops.forEach((s, k) => {
        let st = stations.get(s.key);
        if (!st) { st = { key: s.key, name: s.name, lat: s.c[0], lng: s.c[1], lineIdx: new Set(), term: false, inc: [] }; stations.set(s.key, st); }
        st.lineIdx.add(li);
        if (!inOrder.has(s.key)) { inOrder.add(s.key); order.push(s.key); }
        if (k > 0) {
          const a = stops[k - 1].key, b = s.key;
          if (a !== b) {
            const ek = a < b ? a + '\u0001' + b : b + '\u0001' + a;
            if (!seen.has(ek)) { seen.add(ek); edges.push({ a, b, ek }); deg.set(a, (deg.get(a) || 0) + 1); deg.set(b, (deg.get(b) || 0) + 1); }
          }
        }
      });
      let terms = Array.from(deg.entries()).filter(e => e[1] === 1).map(e => e[0]);
      if (!terms.length && order.length) terms = [order[0]];
      terms.forEach(k => { stations.get(k).term = true; });
      // halte SEARAH: hanya satu peron pada lini ini (rute melingkar, atau halte tanpa peron seberang di rute PP)
      const cnt = new Map(); stops.forEach(q => cnt.set(q.key, (cnt.get(q.key) || 0) + 1));
      const oneWay = [], isLoop = ln.pattern === 'LOOP', hasTwo = Array.from(cnt.values()).some(v => v >= 2);
      if (stops.length >= 3 && (isLoop || hasTwo)) {
        stops.forEach((q, k) => {
          if (cnt.get(q.key) > 1) return;
          if (!isLoop && (k === 0 || k === stops.length - 1 || terms.includes(q.key))) return;
          let nk = null, rev = false;
          for (let j = k + 1; j < stops.length; j++) if (stops[j].key !== q.key) { nk = stops[j].key; break; }
          if (!nk) { for (let j = k - 1; j >= 0; j--) if (stops[j].key !== q.key) { nk = stops[j].key; rev = true; break; } }
          if (nk) oneWay.push({ key: q.key, next: nk, rev });
        });
      }
      out.push(Object.assign({}, ln, { li, stops, edges, order, terms, oneWay, geoms: [] }));
    });
    const lines2 = out.filter(l => l.stops.length > 0);
    return { lines: lines2, stations, nOneWay: lines2.reduce((a, l) => a + l.oneWay.length, 0) };
  }

  /* ---------------------------------------------------------
     TATA LETAK GEOGRAFIS -> PIKSEL
     --------------------------------------------------------- */
  function octi(ax, ay, bx, by, flip, thr) {
    const dx = bx - ax, dy = by - ay, adx = Math.abs(dx), ady = Math.abs(dy);
    if (adx < 1e-6 || ady < 1e-6) return [[ax, ay], [bx, by]];
    const ang = Math.atan2(ady, adx) * 180 / Math.PI, dev = Math.min(ang, Math.abs(45 - ang), 90 - ang);
    if (dev < (thr || 13)) return [[ax, ay], [bx, by]];                    // sudah nyaris lurus / 45° -> jangan dibengkokkan
    const sx = Math.sign(dx), sy = Math.sign(dy), d = Math.min(adx, ady);
    const mid = flip ? [ax + sx * d, ay + sy * d] : [bx - sx * d, by - sy * d];
    return [[ax, ay], mid, [bx, by]];
  }
  function offsetPts(pts, o) {
    if (!o) return pts.map(p => p.slice());
    const n = pts.length, nm = [];
    for (let i = 0; i < n - 1; i++) {
      const dx = pts[i + 1][0] - pts[i][0], dy = pts[i + 1][1] - pts[i][1], l = Math.hypot(dx, dy) || 1;
      nm.push([-dy / l, dx / l]);
    }
    const out = [[pts[0][0] + nm[0][0] * o, pts[0][1] + nm[0][1] * o]];
    for (let i = 1; i < n - 1; i++) {
      const a = nm[i - 1], b = nm[i], k = Math.max(0.35, 1 + a[0] * b[0] + a[1] * b[1]);
      out.push([pts[i][0] + (a[0] + b[0]) / k * o, pts[i][1] + (a[1] + b[1]) / k * o]);
    }
    out.push([pts[n - 1][0] + nm[n - 2][0] * o, pts[n - 1][1] + nm[n - 2][1] * o]);
    return out;
  }

  /* ---------------------------------------------------------
     TATA LETAK "GARIS LURUS" (gaya peta jaringan KAI Commuter)
     Relaksasi gaya: tiap ruas ditarik ke arah 0°/45°/90° terdekat dengan panjang disetarakan (soft constraint,
     pendekatan least-squares ala Nöllenburg & Wolff / Lutz dkk.), ditambah tolakan antarhalte dan jangkar lemah
     ke posisi geografis agar bentuk jaringan tetap dikenali. Hasilnya diskalakan ke lebar gambar.
     --------------------------------------------------------- */
  function schematize(model, W, k) {
    const sts = Array.from(model.stations.values()), N = sts.length, MX = 125 * k, MY = 95 * k, innerW = W - 2 * MX;
    const idx = new Map(); sts.forEach((s, i) => idx.set(s.key, i));
    const E = [], seen = new Set();
    model.lines.forEach(ln => ln.edges.forEach(e => { if (seen.has(e.ek)) return; seen.add(e.ek); E.push([idx.get(e.a), idx.get(e.b)]); }));
    if (!E.length || N < 2) { sts.forEach(s => { s.x = W / 2; s.y = 320 * k; }); return Math.round(640 * k); }
    const P = sts.map(s => [s.x, s.y]);
    const Lg = E.map(e => Math.hypot(P[e[1]][0] - P[e[0]][0], P[e[1]][1] - P[e[0]][1]) || 1e-3);
    const srt = Lg.slice().sort((a, b) => a - b), med = Math.max(srt[srt.length >> 1], 1e-3), unit = med / 2.2;
    const p = P.map(q => [q[0] / unit, q[1] / unit]), p0 = p.map(q => q.slice());
    const T = Lg.map(l => clamp(2.2 * Math.pow(l / med, 0.5), 1.5, 5.5));
    const q45 = Math.PI / 4, ITER = 520;
    for (let it = 0; it < ITER; it++) {
      const lr = 0.34 * (1 - 0.6 * it / ITER), f = p.map(() => [0, 0]);
      for (let j = 0; j < E.length; j++) {
        const a = E[j][0], b = E[j][1], dx = p[b][0] - p[a][0], dy = p[b][1] - p[a][1];
        const ang = Math.round(Math.atan2(dy, dx) / q45) * q45, ex = dx - Math.cos(ang) * T[j], ey = dy - Math.sin(ang) * T[j];
        f[a][0] += ex * 0.5; f[a][1] += ey * 0.5; f[b][0] -= ex * 0.5; f[b][1] -= ey * 0.5;
      }
      for (let i = 0; i < N; i++) { f[i][0] += (p0[i][0] - p[i][0]) * 0.02; f[i][1] += (p0[i][1] - p[i][1]) * 0.02; }
      for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
        const dx = p[j][0] - p[i][0], dy = p[j][1] - p[i][1], d2 = dx * dx + dy * dy;
        if (d2 >= 1.5625) continue;
        const d = Math.sqrt(d2) || 1e-3, push = (1.25 - d) * 0.5, ux = d < 1e-3 ? 1 : dx / d, uy = d < 1e-3 ? 0 : dy / d;
        f[i][0] -= ux * push; f[i][1] -= uy * push; f[j][0] += ux * push; f[j][1] += uy * push;
      }
      for (let i = 0; i < N; i++) { p[i][0] += f[i][0] * lr; p[i][1] += f[i][1] * lr; }
    }
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    p.forEach(q => { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); });
    const bw = Math.max(1, x1 - x0), bh = Math.max(1, y1 - y0);
    const G = Math.min(innerW / bw, 74 * k, (3400 * k - 2 * MY) / bh), offX = (W - bw * G) / 2;
    sts.forEach((s, i) => { s.x = offX + (p[i][0] - x0) * G; s.y = MY + (p[i][1] - y0) * G; });
    return Math.round(Math.max(600 * k, bh * G + 2 * MY));
  }

  function computeGeo(model, W, layout) {
    const k = W / 1600, sts = Array.from(model.stations.values());
    let u0 = 1, u1 = 0, v0 = 1, v1 = 0;
    sts.forEach(s => { s.u = mercU(s.lng); s.v = mercV(s.lat); u0 = Math.min(u0, s.u); u1 = Math.max(u1, s.u); v0 = Math.min(v0, s.v); v1 = Math.max(v1, s.v); });
    const MIN = 0.00006;
    if (u1 - u0 < MIN) { const c = (u0 + u1) / 2; u0 = c - MIN / 2; u1 = c + MIN / 2; }
    if (v1 - v0 < MIN) { const c = (v0 + v1) / 2; v0 = c - MIN / 2; v1 = c + MIN / 2; }
    const du = u1 - u0, dv = v1 - v0, MX = 125 * k, MY = 95 * k, innerW = W - 2 * MX;
    let mapH = Math.round(clamp(innerW * dv / du + 2 * MY, 640 * k, 1500 * k));
    const S = Math.min(innerW / du, (mapH - 2 * MY) / dv), uc = (u0 + u1) / 2, vc = (v0 + v1) / 2;
    const px = (lat, lng) => [(mercU(lng) - uc) * S + W / 2, (mercV(lat) - vc) * S + mapH / 2];
    sts.forEach(s => { const p = px(s.lat, s.lng); s.x = p[0]; s.y = p[1]; s.inc = []; });
    const skema = layout === 'skema';
    if (skema) mapH = schematize(model, W, k);

    const lw = 9 * k, gap = lw + 3.5 * k, share = new Map();
    model.lines.forEach(ln => ln.edges.forEach(e => {
      let ent = share.get(e.ek);
      if (!ent) {
        const ca = e.a < e.b ? e.a : e.b, cb = e.a < e.b ? e.b : e.a, A = model.stations.get(ca), B = model.stations.get(cb);
        ent = { ca, cb, lines: [], center: octi(A.x, A.y, B.x, B.y, (hashStr(e.ek) & 1) === 1, skema ? 3 : 13) };
        share.set(e.ek, ent);
        const c = ent.center;
        A.inc.push([c[1][0] - c[0][0], c[1][1] - c[0][1]]);
        B.inc.push([c[c.length - 2][0] - c[c.length - 1][0], c[c.length - 2][1] - c[c.length - 1][1]]);
      }
      if (!ent.lines.includes(ln.li)) ent.lines.push(ln.li);
    }));
    model.lines.forEach(ln => {
      ln.geoms = ln.edges.map(e => {
        const ent = share.get(e.ek), pos = ent.lines.indexOf(ln.li), n = ent.lines.length;
        return { ek: e.ek, ca: ent.ca, cb: ent.cb, pts: offsetPts(ent.center, (pos - (n - 1) / 2) * gap), n };
      });
    });
    const latC = invLat(vc), mpp = 40075016.686 * Math.cos(latC * Math.PI / 180) / S;
    return { W, k, mapH, S, uc, vc, px, lw, mpp, latC, uMin: uc - W / 2 / S, vMin: vc - mapH / 2 / S, share, gap, skema };
  }

  /* ---------------------------------------------------------
     LATAR DARATAN: petak OSM -> daratan/laut bersih
     --------------------------------------------------------- */
  function loadImg(url, ms) {
    return new Promise(res => {
      const im = new Image(); im.crossOrigin = 'anonymous'; let done = false;
      const fin = v => { if (!done) { done = true; clearTimeout(t); res(v); } };
      const t = setTimeout(() => fin(null), ms);
      im.onload = () => fin(im); im.onerror = () => fin(null); im.src = url;
    });
  }
  async function fetchTiles(geo) {
    const W = geo.W, H = geo.mapH, S = geo.S;
    let Z = clamp(Math.ceil(Math.log2(S / 256)), 3, 14), x0, x1, y0, y1;
    for (;;) {
      const n = Math.pow(2, Z);
      x0 = Math.floor(geo.uMin * n); x1 = Math.floor((geo.uMin + W / S) * n);
      y0 = Math.max(0, Math.floor(geo.vMin * n)); y1 = Math.min(n - 1, Math.floor((geo.vMin + H / S) * n));
      if ((x1 - x0 + 1) * (y1 - y0 + 1) <= 36 || Z <= 3) break;
      Z--;
    }
    const n = Math.pow(2, Z), jobs = [];
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) jobs.push({ tx, ty, wx: ((tx % n) + n) % n });
    const get = async (j, attempt) => { const im = await loadImg(`https://tile.openstreetmap.org/${Z}/${j.wx}/${j.ty}.png?nt=1`, attempt ? 12000 : 9000); return im; };
    const imgs = await Promise.all(jobs.map(j => get(j, 0)));
    for (let i = 0; i < jobs.length; i++) if (!imgs[i]) imgs[i] = await get(jobs[i], 1);
    const okN = imgs.filter(Boolean).length;
    if (!jobs.length || okN < Math.ceil(jobs.length * 0.85)) return { ok: false, got: okN, need: jobs.length };
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const cx = cv.getContext('2d', { willReadFrequently: true });
    cx.fillStyle = '#f2efe9'; cx.fillRect(0, 0, W, H); cx.imageSmoothingEnabled = true; cx.imageSmoothingQuality = 'high';
    const size = S / n;
    jobs.forEach((j, i) => {
      if (!imgs[i]) return;
      const dx = (j.tx / n - geo.uMin) * S, dy = (j.ty / n - geo.vMin) * S;
      cx.drawImage(imgs[i], Math.floor(dx), Math.floor(dy), Math.ceil(size) + 1, Math.ceil(size) + 1);
    });
    try { cx.getImageData(0, 0, 2, 2); } catch (e) { return { ok: false, tainted: true }; }
    return { ok: true, canvas: cv, z: Z, tiles: jobs.length };
  }
  function boxBlur(src, w, h, r) {
    r = Math.max(1, Math.round(r));
    const tmp = new Float32Array(w * h), out = new Float32Array(w * h), d = 2 * r + 1;
    for (let y = 0; y < h; y++) {
      const row = y * w; let acc = 0;
      for (let x = -r; x <= r; x++) acc += src[row + Math.min(w - 1, Math.max(0, x))];
      for (let x = 0; x < w; x++) { tmp[row + x] = acc / d; acc += src[row + Math.min(w - 1, x + r + 1)] - src[row + Math.max(0, x - r)]; }
    }
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let y = -r; y <= r; y++) acc += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
      for (let y = 0; y < h; y++) { out[y * w + x] = acc / d; acc += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x]; }
    }
    return out;
  }
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  function makeBg(tileCv, mode, k) {
    const w = tileCv.width, h = tileCv.height, id = tileCv.getContext('2d').getImageData(0, 0, w, h), px = id.data, N = w * h;
    let m = new Float32Array(N);
    for (let i = 0, j = 0; i < N; i++, j += 4) m[i] = (Math.abs(px[j] - 170) + Math.abs(px[j + 1] - 211) + Math.abs(px[j + 2] - 223)) < 36 ? 1 : 0;
    const r1 = Math.max(2, Math.round(3.2 * k));
    const b = boxBlur(boxBlur(m, w, h, r1), w, h, r1);
    const deep = boxBlur(boxBlur(b, w, h, 46 * k), w, h, 46 * k);
    const alpha = new Float32Array(N), cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const cx = cv.getContext('2d'), od = cx.createImageData(w, h), o = od.data;
    for (let i = 0, j = 0; i < N; i++, j += 4) {
      const a = sstep(0.38, 0.62, b[i]); alpha[i] = a;
      const dp = clamp(deep[i] * 1.25, 0, 1);
      let r = lerp(247, lerp(216, 189, dp), a), g = lerp(244, lerp(235, 218, dp), a), bl = lerp(237, lerp(245, 236, dp), a);
      const edge = Math.pow(1 - Math.abs(2 * a - 1), 1.4) * 0.8;
      r = lerp(r, 140, edge); g = lerp(g, 178, edge); bl = lerp(bl, 201, edge);
      if (mode === 'samar' && a < 0.9) {
        const lum = 0.3 * px[j] + 0.59 * px[j + 1] + 0.11 * px[j + 2], det = clamp((lum - 238) * 0.6, -30, 6) * (1 - a);
        r += det; g += det; bl += det;
      }
      o[j] = r; o[j + 1] = g; o[j + 2] = bl; o[j + 3] = 255;
    }
    cx.putImageData(od, 0, 0);
    return { canvas: cv, alpha, w, h };
  }
  function plainBg(W, H, k, clean) {
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const cx = cv.getContext('2d'); cx.fillStyle = clean ? '#ffffff' : '#f1f4f6'; cx.fillRect(0, 0, W, H);
    if (clean) return { canvas: cv, alpha: null, w: W, h: H };
    cx.strokeStyle = 'rgba(148,163,184,0.22)'; cx.lineWidth = 1;
    const s = 80 * k; cx.beginPath();
    for (let x = 0; x < W; x += s) { cx.moveTo(x, 0); cx.lineTo(x, H); }
    for (let y = 0; y < H; y += s) { cx.moveTo(0, y); cx.lineTo(W, y); }
    cx.stroke();
    return { canvas: cv, alpha: null, w: W, h: H };
  }

  /* ---------------------------------------------------------
     UTIL GAMBAR
     --------------------------------------------------------- */
  function rrect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2); ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function pathRounded(ctx, pts, r) {
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const p0 = pts[i - 1], p1 = pts[i], p2 = pts[i + 1];
      const rr = Math.min(r, Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) / 2, Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 2);
      if (rr < 1) ctx.lineTo(p1[0], p1[1]); else ctx.arcTo(p1[0], p1[1], p2[0], p2[1], rr);
    }
    const l = pts[pts.length - 1]; ctx.lineTo(l[0], l[1]);
  }
  function wrap(ctx, text, maxW, maxLines) {
    const words = String(text).split(/\s+/).filter(Boolean), lines = []; let cur = '';
    for (let i = 0; i < words.length; i++) {
      const t = cur ? cur + ' ' + words[i] : words[i];
      if (ctx.measureText(t).width <= maxW || !cur) cur = t; else { lines.push(cur); cur = words[i]; }
    }
    if (cur) lines.push(cur);
    if (maxLines && lines.length > maxLines) {
      lines.length = maxLines; let l = lines[maxLines - 1];
      while (l.length > 1 && ctx.measureText(l + '…').width > maxW) l = l.slice(0, -1);
      lines[maxLines - 1] = l.replace(/[\s,›•-]+$/, '') + '…';
    }
    return lines;
  }
  function ellipsis(ctx, text, maxW) {
    let t = String(text); if (ctx.measureText(t).width <= maxW) return t;
    while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
    return t + '…';
  }
  function spacedText(ctx, text, cx, cy, sp) { // teks huruf renggang, rata tengah
    const chars = Array.from(text); let w = 0; const ws = chars.map(c => { const x = ctx.measureText(c).width; w += x + sp; return x; }); w -= sp;
    let x = cx - w / 2; ctx.textAlign = 'left';
    chars.forEach((c, i) => { ctx.fillText(c, x, cy); x += ws[i] + sp; });
    return w;
  }
  function badgeW(ctx, text, k) { ctx.font = `800 ${11.5 * k}px ${FONT}`; return Math.max(30 * k, ctx.measureText(text).width + 14 * k); }
  function drawBadge(ctx, cx, cy, text, bg, fg, k) {
    const w = badgeW(ctx, text, k), h = 20 * k;
    rrect(ctx, cx - w / 2, cy - h / 2, w, h, 6 * k); ctx.fillStyle = bg; ctx.fill();
    ctx.lineWidth = 2 * k; ctx.strokeStyle = '#ffffff'; ctx.stroke();
    ctx.fillStyle = fg || '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `800 ${11.5 * k}px ${FONT}`;
    ctx.fillText(text, cx, cy + 0.5 * k);
    return { x: cx - w / 2, y: cy - h / 2, w, h };
  }

  /* ---------------------------------------------------------
     TRANSIT & POI: lencana moda, blok legenda
     --------------------------------------------------------- */
  const GL = {};
  function glyphPath(name) {
    if (name in GL) return GL[name];
    let p = null;
    try { if (typeof POI_GLYPHS !== 'undefined' && POI_GLYPHS[name] && typeof Path2D !== 'undefined') p = new Path2D(POI_GLYPHS[name]); } catch (e) { p = null; }
    return (GL[name] = p);
  }
  function modeInfo(code) {
    if (typeof code === 'string' && code.charAt(0) === 'S' && code.charAt(1) === '|') { const q = code.split('|'); return { chip: q[1] || '•', col: q[2] || '#475569', fg: q[3] || '#ffffff', name: q[1] || '' }; }   // simbol lini
    const M = window.ntTransitModes || {}; return M[code] || { chip: String(code), col: '#475569', name: String(code) };
  }
  function chipW(ctx, code, h) {
    const M = modeInfo(code);
    if (M.glyph && (M.glyph === 'boat' || glyphPath(M.glyph))) return h * 1.35;
    ctx.font = `800 ${h * 0.55}px ${FONT}`; return Math.max(h * 1.5, ctx.measureText(M.chip).width + h * 0.7);
  }
  function drawChip(ctx, x, cy, code, k, h) {   // x = tepi kiri, cy = tengah vertikal
    const M = modeInfo(code), w = chipW(ctx, code, h);
    rrect(ctx, x, cy - h / 2, w, h, h * 0.32); ctx.fillStyle = M.col; ctx.fill();
    ctx.lineWidth = 1.6 * k; ctx.strokeStyle = '#ffffff'; ctx.stroke();
    ctx.fillStyle = M.fg || '#ffffff';
    const gp = M.glyph && M.glyph !== 'boat' ? glyphPath(M.glyph) : null;
    if (gp) { ctx.save(); const sc = h * 0.72 / 24; ctx.translate(x + w / 2 - 12 * sc, cy - 12 * sc); ctx.scale(sc, sc); ctx.fill(gp); ctx.restore(); }
    else if (M.glyph === 'boat') {
      const u = h / 16, bx = x + w / 2, by = cy;
      ctx.beginPath(); ctx.moveTo(bx - 5.5 * u, by + 0.5 * u); ctx.lineTo(bx + 5.5 * u, by + 0.5 * u); ctx.lineTo(bx + 3.4 * u, by + 4.3 * u); ctx.lineTo(bx - 3.4 * u, by + 4.3 * u); ctx.closePath(); ctx.fill();
      ctx.fillRect(bx - 2.6 * u, by - 2.6 * u, 5.2 * u, 2.4 * u); ctx.fillRect(bx - 0.5 * u, by - 5 * u, 1.0 * u, 2.6 * u);
    } else { ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `800 ${h * 0.55}px ${FONT}`; ctx.fillText(M.chip, x + w / 2, cy + 0.5 * k); ctx.textAlign = 'left'; }
    return w;
  }
  // pilihan simbol: 'lini' = simbol lini (game + dunia nyata), 'pemain' = hanya simbol buatan pemain, 'moda' = lencana moda saja
  function tokOf(it, o) {
    const m = o && o.sym || 'lini';
    if (!it.tok || m === 'moda') return it.m;
    if (m === 'pemain' && it.src !== 'game') return it.m;
    return it.tok;
  }
  function trDetailText(it) {
    const far = (it.src !== 'game' || it.m === 'A' || it.m === 'P') && it.d >= 120 ? `  (±${Math.round(it.d / 50) * 50} m)` : '';
    if (it.bus) return it.detail;
    const nm = cleanName(it.title);
    const pre = it.via ? it.via + ' → ' : '';          // terhubung lewat gedung terintegrasi / penghubung game
    return it.detail ? `${pre}${nm} — ${it.detail}${far}` : `${pre}${nm}${far}`;
  }
  // blok daftar berkolom (transit / POI) di legenda
  function listBlock(ctx, k, W, pad, title, sub, entries, cols) {
    const colW = (W - pad * (cols + 1)) / cols, tx = 40 * k, textW = colW - tx - 2 * k, rowGap = 3 * k, lh = 15 * k;
    entries.forEach(e => {
      ctx.font = `800 ${13 * k}px ${FONT}`; e.tl = ellipsis(ctx, e.title, colW);
      ctx.font = `500 ${12 * k}px ${FONT}`;
      e.rows.forEach(r => { r.lines = wrap(ctx, r.text, textW, 3); r.h = Math.max(r.lines.length * lh, 17 * k) + rowGap; });
      e.h = 17 * k + e.rows.reduce((a, r) => a + r.h, 0) + 9 * k;
    });
    const total = entries.reduce((a, e) => a + e.h, 0), target = total / cols, colsArr = Array.from({ length: cols }, () => []), colH = new Array(cols).fill(0);
    let c = 0; entries.forEach(e => { if (c < cols - 1 && colH[c] >= target - e.h / 2 && colH[c] > 0) c++; colsArr[c].push(e); colH[c] += e.h; });
    const body = Math.max.apply(null, colH.concat([0]));
    const head = 34 * k + (sub ? 18 * k : 0);
    return { entries, colsArr, colW, tx, textW, lh, head, title, sub, pad, cols, h: head + body + 10 * k };
  }
  function drawListBlock(ctx, k, b, y0) {
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#0f172a'; ctx.font = `800 ${16 * k}px ${FONT}`; ctx.fillText(b.title, b.pad, y0 + 12 * k);
    if (b.sub) { ctx.fillStyle = '#64748b'; ctx.font = `500 ${11.5 * k}px ${FONT}`; ctx.fillText(b.sub, b.pad, y0 + 31 * k); }
    if (b.keyRows) {
      let ky = y0 + b.head + 10 * k; ctx.textBaseline = 'middle';
      b.keyRows.forEach(row => { let kx = b.pad; row.forEach(q => { const cw = drawChip(ctx, kx, ky, q.m, k, 15 * k); ctx.textAlign = 'left'; ctx.fillStyle = '#475569'; ctx.font = `600 ${11.5 * k}px ${FONT}`; ctx.fillText(modeInfo(q.m).name, kx + cw + 6 * k, ky + 0.5 * k); kx += q.w; }); ky += 21 * k; });
    }
    b.colsArr.forEach((col, ci) => {
      const x = b.pad + ci * (b.colW + b.pad); let y = y0 + b.head + (b.kh || 0);
      col.forEach(e => {
        ctx.textAlign = 'left'; ctx.fillStyle = '#0f172a'; ctx.font = `800 ${13 * k}px ${FONT}`; ctx.fillText(e.tl, x, y + 8 * k);
        y += 17 * k;
        e.rows.forEach(r => {
          if (r.code) drawChip(ctx, x, y + 8.5 * k, r.code, k, 15 * k);
          else if (r.dot) { ctx.beginPath(); ctx.arc(x + 6 * k, y + 8 * k, 4.6 * k, 0, Math.PI * 2); ctx.fillStyle = r.dot; ctx.fill(); }
          ctx.textAlign = 'left'; ctx.fillStyle = '#334155'; ctx.font = `500 ${12 * k}px ${FONT}`;
          r.lines.forEach((l, i) => ctx.fillText(l, x + b.tx, y + 8 * k + i * b.lh));
          y += r.h;
        });
        y += 9 * k;
      });
    });
  }
  function transitBlocks(ctx, model, W, k, TR, opts, pad) {
    const out = [], cols = W >= 1200 ? 2 : 1;
    if (!TR || !TR.byKey.size) return out;
    const order = [], seen = new Set();
    model.lines.forEach(ln => ln.order.forEach(key => { if (!seen.has(key)) { seen.add(key); order.push(key); } }));
    const tEnt = [], pEnt = [];
    order.forEach(key => {
      const v = TR.byKey.get(key); if (!v) return; const st = model.stations.get(key);
      if (v.items.length) tEnt.push({ title: cleanName(st.name), rows: v.items.slice(0, 10).map(it => ({ code: tokOf(it, opts), text: trDetailText(it) })) });
      if (opts.poi !== 'off' && v.pois.length) pEnt.push({ title: cleanName(st.name), rows: v.pois.slice(0, 3).map(p => { const M = (window.ntTransitPoiMeta || {})[p.cat] || {}; return { dot: M.col || '#64748b', text: `${M.tag ? M.tag + ' · ' : ''}${p.name}  (±${Math.max(50, Math.round(p.d / 50) * 50)} m)` }; }) });
    });
    if (tEnt.length) {
      // kunci lencana
      const mset = new Set(); TR.byKey.forEach(v => v.items.forEach(it => { if (tokOf(it, opts) === it.m) mset.add(it.m); }));
      const modes = Array.from(mset).sort((a, b) => ((modeInfo(a).order || 99) - (modeInfo(b).order || 99)));
      let kx = pad, ky = 0; const keyRows = modes.length ? [[]] : []; ctx.font = `600 ${11.5 * k}px ${FONT}`;
      modes.forEach(m => { const cw = chipW(ctx, m, 15 * k); ctx.font = `600 ${11.5 * k}px ${FONT}`; const w = cw + 6 * k + ctx.measureText(modeInfo(m).name).width + 18 * k; if (kx + w > W - pad && kx > pad) { keyRows.push([]); kx = pad; } keyRows[keyRows.length - 1].push({ m, w }); kx += w; });
      const kh = keyRows.length ? keyRows.length * 21 * k + 6 * k : 0;
      const b = listBlock(ctx, k, W, pad, 'Titik Transit Antarmoda', 'Halte yang bisa pindah ke lini / moda lain. Urutan: terhubung lewat gedung terintegrasi / penghubung (JPO, skybridge, terowongan) di game, lalu lini game di sekitarnya, lalu referensi dunia nyata. Lini komuter, Transum, Mikrotrans & Whoosh memakai simbol lininya sendiri. Jarak ± = perkiraan jalan kaki.', tEnt, cols);
      b.keyRows = keyRows.length ? keyRows : null; b.kh = kh; b.h += kh; out.push(b);
    }
    if (pEnt.length) out.push(listBlock(ctx, k, W, pad, 'POI di Sekitar Halte', 'Tempat penting dalam jarak jalan kaki (± 300 m).', pEnt, cols));
    return out;
  }

  /* ---------------------------------------------------------
     GAMBAR UTAMA
     --------------------------------------------------------- */
  function legendLayout(ctx, model, W, k, info, TR, opts) {
    const pad = 34 * k, cols = model.lines.length >= 4 ? 2 : 1, colW = (W - pad * (cols + 1)) / cols, textW = colW - 50 * k;
    let sum = [];
    if (info.allRegions.length) { ctx.font = `600 ${12.5 * k}px ${FONT}`; sum = wrap(ctx, 'Wilayah dilewati: ' + info.allRegions.join('  •  '), W - 2 * pad, 3); }
    if (model.nOneWay) { ctx.font = `600 ${12.5 * k}px ${FONT}`; sum = sum.concat(wrap(ctx, 'Panah kecil samar pada jalur = halte searah (hanya melayani satu arah, tanpa halte seberang).', W - 2 * pad, 2)); }
    const items = model.lines.map(ln => {
      ctx.font = `700 ${15 * k}px ${FONT}`; const name = ellipsis(ctx, ln.name, textW);
      ctx.font = `500 ${12 * k}px ${FONT}`;
      const tn = ln.terms.map(t => cleanName(model.stations.get(t).name));
      const ends = tn.length >= 2 ? `${tn[0]}  ⇄  ${tn[tn.length - 1]}` : (tn.length === 1 ? `Melingkar • mulai ${tn[0]}` : '');
      const infoLines = wrap(ctx, `${ends}${ends ? '  •  ' : ''}${ln.order.length} ${ln.kind === 'train' ? 'stasiun' : 'halte'}`, textW, 2);
      const regs = info.regionsByLine[ln.li] || [];
      const regLines = regs.length ? wrap(ctx, 'Melewati: ' + regs.join(' › '), textW, 3) : [];
      return { ln, name, infoLines, regLines, h: 12 * k + 20 * k + (infoLines.length + regLines.length) * 16 * k };
    });
    const rows = Math.ceil(items.length / cols), rowH = [];
    for (let r = 0; r < rows; r++) { let m = 0; for (let c = 0; c < cols; c++) { const it = items[r * cols + c]; if (it) m = Math.max(m, it.h); } rowH.push(m); }
    const topH = 52 * k + sum.length * 17 * k;
    const blocks = transitBlocks(ctx, model, W, k, TR, opts, pad), blkH = blocks.reduce((a, b) => a + b.h + 14 * k, 0);
    return { pad, cols, colW, items, rows, rowH, sum, topH, blocks, h: topH + rowH.reduce((a, b) => a + b, 0) + blkH + 40 * k };
  }

  function getTR(ST, o) {
    const key = o.transit + '|' + (o.poi !== 'off');
    if (!ST.trCache[key]) {
      let r = null;
      try { if (typeof window.ntTransitCollect === 'function') r = window.ntTransitCollect(ST.model, { transit: o.transit, poi: o.poi !== 'off', title: ST.title }); } catch (e) { console.warn('transit', e); }
      ST.trCache[key] = r || { byKey: new Map(), modes: new Set(), nPoi: 0, nTransit: 0 };
    }
    return ST.trCache[key];
  }

  function buildInfo(model) {
    const regionsByLine = {}, all = [];
    model.lines.forEach(ln => { const r = regionsAlong(ln.stops); regionsByLine[ln.li] = r; r.forEach(n => { if (!all.includes(n)) all.push(n); }); });
    return { regionsByLine, allRegions: all };
  }

  function drawAll(ST, geo, bg, opts) {
    const model = ST.model, W = geo.W, k = geo.k, HH = Math.round(96 * k);
    const m0 = document.createElement('canvas').getContext('2d');
    const info = ST.info, TR = getTR(ST, opts), lg = legendLayout(m0, model, W, k, info, TR, opts);
    const H = HH + geo.mapH + Math.round(lg.h);
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
    ctx.textBaseline = 'middle';

    /* ---- peta ---- */
    ctx.save(); ctx.translate(0, HH); ctx.beginPath(); ctx.rect(0, 0, W, geo.mapH); ctx.clip();
    const bgc = bg || plainBg(W, geo.mapH, k, geo.skema);
    ctx.drawImage(bgc.canvas, 0, 0);
    const obstacles = [], circles = [], placed = [];

    const lw = geo.lw, samples = new Map(), CELL = 26 * k;
    const addSample = (x, y) => { const key = Math.floor(x / CELL) + ',' + Math.floor(y / CELL); samples.set(key, (samples.get(key) || 0) + 1); };
    model.lines.forEach(ln => ln.geoms.forEach(g => {
      for (let i = 0; i < g.pts.length - 1; i++) {
        const a = g.pts[i], b = g.pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / (6 * k)));
        for (let q = 0; q <= n; q++) addSample(lerp(a[0], b[0], q / n), lerp(a[1], b[1], q / n));
      }
    }));
    const cellPen = (x, y, w, h) => {
      let p = 0; const cx0 = Math.floor(x / CELL), cx1 = Math.floor((x + w) / CELL), cy0 = Math.floor(y / CELL), cy1 = Math.floor((y + h) / CELL);
      for (let a = cx0; a <= cx1; a++) for (let b = cy0; b <= cy1; b++) p += samples.get(a + ',' + b) || 0;
      return p;
    };
    const inter = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
    const hitCircle = (r, c) => { const nx = clamp(c.x, r.x, r.x + r.w), ny = clamp(c.y, r.y, r.y + r.h); return Math.hypot(nx - c.x, ny - c.y) < c.r; };

    // ukuran penanda halte: transfer = kapsul rapi (peta geografis) / lingkaran kecil seragam (garis lurus)
    const stList = Array.from(model.stations.values()), sk = !!geo.skema;
    stList.forEach(s => {
      const n = s.lineIdx.size;
      let cs = 0, sn = 0, cnt = 0; (s.inc || []).forEach(v => { const a = Math.atan2(v[1], v[0]); cs += Math.cos(2 * a); sn += Math.sin(2 * a); cnt++; });
      s.ang = Math.round((cnt ? Math.atan2(sn, cs) / 2 : 0) / (Math.PI / 4)) * (Math.PI / 4);
      s.axisOk = cnt > 0 && Math.hypot(cs, sn) / cnt > 0.7;
      s.horiz = s.axisOk && Math.abs(Math.cos(s.ang)) > 0.92;
      s.cap = null;
      if (sk) s.R = n >= 2 ? Math.min(17 * k, (9.5 + 1.6 * (n - 2)) * k) : (s.term ? 7.2 * k : 4.8 * k);
      else if (n >= 2 && s.axisOk) { const nn = Math.min(n, 6), hl = ((nn - 1) * geo.gap + lw) / 2 + 3.4 * k, hw = lw / 2 + 3.4 * k; s.cap = { hl, hw, a: s.ang + Math.PI / 2 }; s.R = hl; }
      else s.R = n >= 2 ? Math.min(17 * k, (9.5 + 2 * (n - 1)) * k) : (s.term ? 8.6 * k : 6 * k);
      s.prio = s.term ? 0 : (n >= 2 ? 1 : 2);
      circles.push({ x: s.x, y: s.y, r: s.R + 1.5 * k, key: s.key });
    });

    // lencana lini di ujung rute (lini yang berakhir di halte yang sama ditumpuk rapi)
    const badgeSpecs = [], byTerm = new Map();
    model.lines.forEach(ln => {
      const txt = String(ln.text || ln.name || '').slice(0, 5) || '•';
      ln.terms.forEach(tk => {
        const g = ln.geoms.find(q => q.ca === tk || q.cb === tk); let dx = 0, dy = -1;
        if (g) {
          const p = g.pts, atStart = g.ca === tk, a = atStart ? p[0] : p[p.length - 1], b = atStart ? p[1] : p[p.length - 2];
          const l = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; dx = (a[0] - b[0]) / l; dy = (a[1] - b[1]) / l;
        }
        if (!byTerm.has(tk)) byTerm.set(tk, []); byTerm.get(tk).push({ ln, txt, dx, dy });
      });
    });
    byTerm.forEach((arr, tk) => {
      const s = model.stations.get(tk); let dx = 0, dy = 0; arr.forEach(q => { dx += q.dx; dy += q.dy; });
      let l = Math.hypot(dx, dy); if (l < 0.3) { dx = arr[0].dx; dy = arr[0].dy; l = Math.hypot(dx, dy) || 1; }
      dx /= l; dy /= l;
      const horiz = Math.abs(dx) >= Math.abs(dy), off = s.R + 17 * k;
      arr.forEach((q, i) => {
        const w = badgeW(m0, q.txt, k), h = 20 * k, step = horiz ? 24 * k : w + 6 * k, sh = (i - (arr.length - 1) / 2) * step;
        const cx0 = s.x + dx * (off + (horiz ? 0 : 0)) + (horiz ? 0 : sh), cy0 = s.y + dy * off + (horiz ? sh : 0);
        badgeSpecs.push({ ln: q.ln, txt: q.txt, x: cx0, y: cy0 });
        obstacles.push({ x: cx0 - w / 2 - 2 * k, y: cy0 - h / 2 - 2 * k, w: w + 4 * k, h: h + 4 * k });
      });
    });

    // lencana transit antarmoda (KRL/LRT/KAJJ/Whoosh/bandara/pelabuhan/terminal/rute kelompok lain)
    const chipSpecs = [];
    if (opts.transit !== 'off' && TR && TR.byKey.size) {
      const CH = 14 * k, GAP = 2.5 * k;
      stList.slice().sort((a, b) => a.prio - b.prio).forEach(s => {
        const v = TR.byKey.get(s.key); if (!v || !v.items.length) return;
        const codes = []; v.items.forEach(i => { const c0 = tokOf(i, opts); if (!codes.includes(c0)) codes.push(c0); });
        const shown = codes.slice(0, 6), extra = codes.length - shown.length, ws = shown.map(c => chipW(m0, c, CH));
        const total = ws.reduce((a, b) => a + b, 0) + GAP * (ws.length - 1) + (extra > 0 ? 17 * k : 0);
        const R = s.R + 4 * k, d = 0.72 * s.R + 2 * k;
        const cs = [[s.x - total / 2, s.y - R - CH], [s.x - total / 2, s.y + R], [s.x + R, s.y - CH / 2], [s.x - R - total, s.y - CH / 2],
          [s.x + d, s.y - d - CH], [s.x - d - total, s.y - d - CH], [s.x + d, s.y + d], [s.x - d - total, s.y + d]];
        let best = null;
        cs.forEach((c, ci) => {
          const r = { x: c[0] - 1.5 * k, y: c[1] - 1.5 * k, w: total + 3 * k, h: CH + 3 * k };
          const hard = r.x < 4 * k || r.x + r.w > W - 4 * k || r.y < 4 * k || r.y + r.h > geo.mapH - 4 * k;
          let clash = 0; if (obstacles.some(q => inter(r, q))) clash++; if (circles.some(q => q.key !== s.key && hitCircle(r, q))) clash++;
          const score = cellPen(r.x, r.y, r.w, r.h) * 1.4 + clash * 1000 + (hard ? 5000 : 0) + ci * 0.3;
          if (!best || score < best.score) best = { score, x: c[0], y: c[1], r };
        });
        if (!best) return;
        obstacles.push(best.r);
        chipSpecs.push({ x: best.x, y: best.y, codes: shown, ws, extra, CH, GAP });
      });
    }

    // label halte (ujung -> titik pindah -> lainnya)
    const labelSpecs = [], cands = [[1, 0], [-1, 0], [0, -1], [0, 1], [0.72, -0.72], [-0.72, -0.72], [0.72, 0.72], [-0.72, 0.72]];
    stList.slice().sort((a, b) => a.prio - b.prio).forEach(s => {
      if (opts.detail === 'ends' && s.prio === 2) return;
      const big = s.prio < 2, font = `${big ? 800 : 600} ${(s.prio === 0 ? 14.5 : 13) * k}px ${FONT}`;
      m0.font = font;
      const lines = wrap(m0, cleanName(s.name), 150 * k, 2), lh = 16 * k;
      let w = 0; lines.forEach(l => { w = Math.max(w, m0.measureText(l).width); });
      let ex = null; const sv = TR && TR.byKey.get(s.key);
      if (opts.poi === 'map' && sv && sv.pois.length) { m0.font = `italic 500 ${11 * k}px ${FONT}`; ex = ellipsis(m0, '· ' + sv.pois[0].name, 150 * k); w = Math.max(w, m0.measureText(ex).width); m0.font = font; }
      const h = lines.length * lh + (ex ? 13 * k : 0);
      let best = null;
      cands.forEach((c, ci) => {
        const R = s.R + 5 * k; let x, y, al;
        if (c[0] > 0) { x = s.x + R * c[0]; al = 'left'; } else if (c[0] < 0) { x = s.x + R * c[0] - w; al = 'right'; } else { x = s.x - w / 2; al = 'center'; }
        if (c[1] < 0) y = s.y + R * c[1] - h - (c[0] ? 2 * k : 0); else if (c[1] > 0) y = s.y + R * c[1] + (c[0] ? 2 * k : 0); else y = s.y - h / 2;
        const r = { x: x - 2 * k, y: y - k, w: w + 4 * k, h: h + 2 * k };
        const hard = r.x < 6 * k || r.x + r.w > W - 6 * k || r.y < 6 * k || r.y + r.h > geo.mapH - 6 * k;
        let clash = 0;
        if (placed.some(q => inter(r, q))) clash++;
        if (obstacles.some(q => inter(r, q))) clash++;
        if (circles.some(q => q.key !== s.key && hitCircle(r, q))) clash++;
        let dirPen = 0; (s.inc || []).forEach(v => { const l = Math.hypot(v[0], v[1]) || 1; dirPen = Math.max(dirPen, Math.abs((v[0] * c[0] + v[1] * c[1]) / l / Math.hypot(c[0], c[1]))); });
        const score = cellPen(r.x, r.y, r.w, r.h) * 1.4 + dirPen * 5 + (c[0] && c[1] ? 1.2 : 0) + ci * 0.15 + clash * 1000 + (hard ? 5000 : 0) + (sk && s.horiz && !ex ? 3 : 0);
        if (!best || score < best.score) best = { score, x, y, al, r, clash, hard, w };
      });
      if (sk && s.horiz && !ex) {                                              // nama miring 45° di jalur mendatar (gaya KAI)
        m0.font = font; const one = ellipsis(m0, cleanName(s.name), 190 * k), ow = m0.measureText(one).width, bb = (ow + 16 * k) * 0.7071;
        [[1, -1, 'left'], [-1, 1, 'right']].forEach((q, qi) => {
          const R0 = (s.R + 4 * k) * 0.72, ax = s.x + q[0] * R0, ay = s.y + q[1] * R0;
          const r = q[2] === 'left' ? { x: ax - k, y: ay - bb, w: bb + 2 * k, h: bb + k } : { x: ax - bb - k, y: ay - k, w: bb + 2 * k, h: bb + k };
          const hard = r.x < 6 * k || r.x + r.w > W - 6 * k || r.y < 6 * k || r.y + r.h > geo.mapH - 6 * k;
          let clash = 0; if (placed.some(z => inter(r, z))) clash++; if (obstacles.some(z => inter(r, z))) clash++; if (circles.some(z => z.key !== s.key && hitCircle(r, z))) clash++;
          const score = cellPen(r.x, r.y, r.w, r.h) * 1.4 + qi * 0.3 + clash * 1000 + (hard ? 5000 : 0);
          if (!best || score < best.score) best = { score, x: ax, y: ay, al: q[2], r, clash, hard, w: ow, rot: { text: one } };
        });
      }
      if (!best) return;
      if ((best.clash || best.hard) && s.prio === 2) return;               // halte biasa: lewati bila tak ada tempat
      placed.push(best.r);
      labelSpecs.push({ lines, font, x: best.x, y: best.y, al: best.al, w: best.w, lh, ex, rot: best.rot || null });
    });

    // nama wilayah: ditaruh di ruang kosong (tidak menimpa garis / nama halte)
    const regSpecs = [], passedSet = new Set(info.allRegions), P = popCenters();
    if (P.length && !geo.skema) {
      const cand = [];
      P.forEach(c => {
        const p = geo.px(c.lat, c.lng); if (p[0] < 40 * k || p[0] > W - 40 * k || p[1] < 20 * k || p[1] > geo.mapH - 20 * k) return;
        cand.push({ name: c.name, x: p[0], y: p[1], pop: c.pop, passed: passedSet.has(c.name) });
      });
      cand.sort((a, b) => (b.passed - a.passed) || (b.pop - a.pop));
      const shifts = [[0, 0], [0, -30], [0, 30], [70, 0], [-70, 0], [0, -60], [0, 60], [90, -30], [-90, 30], [90, 40], [-90, -40]];
      let nPass = 0, nOther = 0;
      for (const c of cand) {
        if (c.passed ? nPass >= 18 : nOther >= 10) continue;
        const txt = c.name.toUpperCase(), fs = (c.passed ? 14 : 12) * k; m0.font = `${c.passed ? 800 : 600} ${fs}px ${FONT}`;
        const w = m0.measureText(txt).width + txt.length * 2.5 * k, h = 16 * k; let ok = null;
        for (const sh of shifts) {
          const r = { x: c.x + sh[0] * k - w / 2, y: c.y + sh[1] * k - h / 2, w, h };
          if (r.x < 6 * k || r.x + r.w > W - 6 * k || r.y < 6 * k || r.y + r.h > geo.mapH - 6 * k) continue;
          const rr = { x: r.x - 6 * k, y: r.y - 4 * k, w: r.w + 12 * k, h: r.h + 8 * k };
          if (cellPen(rr.x, rr.y, rr.w, rr.h) > 0) continue;
          if (placed.some(q => inter(rr, q)) || obstacles.some(q => inter(rr, q)) || circles.some(q => hitCircle(rr, q)) || regSpecs.some(q => inter(rr, q.r))) continue;
          ok = { r, cx: r.x + w / 2, cy: r.y + h / 2 }; break;
        }
        if (!ok) continue;
        regSpecs.push({ txt, cx: ok.cx, cy: ok.cy, passed: c.passed, fs, r: { x: ok.r.x - 6 * k, y: ok.r.y - 4 * k, w: ok.r.w + 12 * k, h: ok.r.h + 8 * k } });
        if (c.passed) nPass++; else nOther++;
      }
    }

    /* ---- menggambar (urut dari bawah) ---- */
    // nama laut (hanya bila latar daratan ada, dan titiknya benar-benar air)
    if (bgc.alpha) {
      ctx.font = `italic 600 ${15 * k}px ${FONT}`; ctx.fillStyle = 'rgba(70,118,150,0.62)';
      const usedSea = new Set();
      SEAS.forEach(sea => {
        if (usedSea.has(sea[0])) return;
        const p = geo.px(sea[1], sea[2]); if (p[0] < 80 * k || p[0] > W - 80 * k || p[1] < 40 * k || p[1] > geo.mapH - 40 * k) return;
        let wet = true;
        for (let dy = -14; dy <= 14 && wet; dy += 7) for (let dx = -70; dx <= 70; dx += 14) {
          const ix = Math.round(p[0] + dx * k), iy = Math.round(p[1] + dy * k);
          if (ix < 0 || iy < 0 || ix >= bgc.w || iy >= bgc.h || bgc.alpha[iy * bgc.w + ix] < 0.9) { wet = false; break; }
        }
        if (!wet) return;
        const r = { x: p[0] - 90 * k, y: p[1] - 12 * k, w: 180 * k, h: 24 * k };
        if (cellPen(r.x, r.y, r.w, r.h) > 0 || placed.some(q => inter(r, q)) || regSpecs.some(q => inter(r, q.r))) return;
        usedSea.add(sea[0]); spacedText(ctx, sea[0].toUpperCase(), p[0], p[1], 4 * k);
      });
    }
    // nama wilayah
    regSpecs.forEach(q => {
      ctx.font = `${q.passed ? 800 : 600} ${q.fs}px ${FONT}`; ctx.fillStyle = q.passed ? 'rgba(71,85,105,0.78)' : 'rgba(120,134,152,0.55)';
      spacedText(ctx, q.txt, q.cx, q.cy, 2.5 * k);
    });
    // garis rute
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    model.lines.forEach(ln => {
      ln.geoms.forEach(g => { pathRounded(ctx, g.pts, 17 * k); ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = lw + 4.5 * k; ctx.stroke(); });
      ln.geoms.forEach(g => { pathRounded(ctx, g.pts, 17 * k); ctx.strokeStyle = ln.color || '#0284c7'; ctx.lineWidth = lw; ctx.stroke(); });
    });
    // panah kecil samar: halte searah (hanya satu peron, tanpa halte seberang)
    if (model.nOneWay) {
      const lumOf = c => { const m = /^#?([0-9a-f]{6})$/i.exec(String(c || '')); if (!m) return 0.3; const v = parseInt(m[1], 16); return (0.299 * ((v >> 16) & 255) + 0.587 * ((v >> 8) & 255) + 0.114 * (v & 255)) / 255; };
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      model.lines.forEach(ln => (ln.oneWay || []).forEach(ow => {
        const s = model.stations.get(ow.key); if (!s) return;
        const ek = ow.key < ow.next ? ow.key + '\u0001' + ow.next : ow.next + '\u0001' + ow.key, g = ln.geoms.find(z => z.ek === ek); if (!g) return;
        const pts = g.ca === ow.key ? g.pts : g.pts.slice().reverse();
        let total = 0; for (let i = 0; i < pts.length - 1; i++) total += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
        if (total < 30 * k) return;
        const want = Math.min(s.R + 13 * k, total * 0.5); let acc = 0, ax = pts[0][0], ay = pts[0][1], tx = 1, ty = 0;
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i], b = pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
          if (acc + L >= want || i === pts.length - 2) { const t = clamp((want - acc) / L, 0, 1); ax = lerp(a[0], b[0], t); ay = lerp(a[1], b[1], t); tx = (b[0] - a[0]) / L; ty = (b[1] - a[1]) / L; break; }
          acc += L;
        }
        const dx = ow.rev ? -tx : tx, dy = ow.rev ? -ty : ty, h = 6.2 * k, hs = 3.6 * k, nx = -dy, ny = dx;
        const x1 = ax - dx * h, y1 = ay - dy * h, x2 = ax + dx * h, y2 = ay + dy * h;
        ctx.strokeStyle = lumOf(ln.color) > 0.62 ? 'rgba(15,23,42,0.5)' : 'rgba(255,255,255,0.82)'; ctx.lineWidth = 1.8 * k;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
        ctx.moveTo(x2 - dx * hs + nx * hs * 0.8, y2 - dy * hs + ny * hs * 0.8); ctx.lineTo(x2, y2); ctx.lineTo(x2 - dx * hs - nx * hs * 0.8, y2 - dy * hs - ny * hs * 0.8); ctx.stroke();
      }));
    }
    // penanda halte
    stList.slice().sort((a, b) => a.R - b.R).forEach(s => {
      const n = s.lineIdx.size;
      if (s.cap) {                                                           // transfer: kapsul rapi melintang jalur
        ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.cap.a); rrect(ctx, -s.cap.hl, -s.cap.hw, s.cap.hl * 2, s.cap.hw * 2, s.cap.hw);
        ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.lineWidth = 3 * k; ctx.strokeStyle = '#111827'; ctx.stroke(); ctx.restore(); return;
      }
      ctx.beginPath(); ctx.arc(s.x, s.y, s.R, 0, Math.PI * 2); ctx.fillStyle = '#ffffff'; ctx.fill();
      ctx.lineWidth = (n >= 2 ? 3.2 : (s.term ? 3.4 : 2.4)) * k; ctx.strokeStyle = '#111827'; ctx.stroke();
      if (n === 1 && s.term) {
        const ln = model.lines.find(l => l.li === Array.from(s.lineIdx)[0]);
        ctx.beginPath(); ctx.arc(s.x, s.y, s.R * 0.42, 0, Math.PI * 2); ctx.fillStyle = (ln && ln.color) || '#111827'; ctx.fill();
      }
    });
    badgeSpecs.forEach(q => drawBadge(ctx, q.x, q.y, q.txt, q.ln.color || '#0284c7', q.ln.fg || '#fff', k));
    chipSpecs.forEach(q => {
      let x = q.x;
      q.codes.forEach((c, i) => { drawChip(ctx, x, q.y + q.CH / 2, c, k, q.CH); x += q.ws[i] + q.GAP; });
      if (q.extra > 0) { ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.font = `800 ${q.CH * 0.62}px ${FONT}`; ctx.lineWidth = 3 * k; ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.strokeText('+' + q.extra, x + 1 * k, q.y + q.CH / 2); ctx.fillStyle = '#0f172a'; ctx.fillText('+' + q.extra, x + 1 * k, q.y + q.CH / 2); }
    });
    // label halte
    ctx.lineJoin = 'round'; ctx.textBaseline = 'middle';
    labelSpecs.forEach(q => {
      ctx.textAlign = q.al; ctx.font = q.font;
      if (q.rot) {
        ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(-Math.PI / 4); ctx.textAlign = q.al;
        ctx.lineWidth = 4.6 * k; ctx.strokeStyle = 'rgba(255,255,255,0.92)'; ctx.strokeText(q.rot.text, 0, 0);
        ctx.fillStyle = '#0f172a'; ctx.fillText(q.rot.text, 0, 0); ctx.restore(); return;
      }
      q.lines.forEach((l, i) => {
        const tx = q.al === 'left' ? q.x : q.al === 'right' ? q.x + q.w : q.x + q.w / 2, ty = q.y + q.lh * (i + 0.5);
        ctx.lineWidth = 4.6 * k; ctx.strokeStyle = 'rgba(255,255,255,0.92)'; ctx.strokeText(l, tx, ty);
        ctx.fillStyle = '#0f172a'; ctx.fillText(l, tx, ty);
      });
      if (q.ex) {
        const tx = q.al === 'left' ? q.x : q.al === 'right' ? q.x + q.w : q.x + q.w / 2, ty = q.y + q.lh * q.lines.length + 6.5 * k;
        ctx.font = `italic 500 ${11 * k}px ${FONT}`; ctx.lineWidth = 4 * k; ctx.strokeStyle = 'rgba(255,255,255,0.92)'; ctx.strokeText(q.ex, tx, ty);
        ctx.fillStyle = '#475569'; ctx.fillText(q.ex, tx, ty);
      }
    });

    // kompas & skala
    if (!geo.skema) { const cx0 = W - 58 * k, cy0 = 62 * k, r = 22 * k;
      ctx.beginPath(); ctx.arc(cx0, cy0, r, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,255,0.88)'; ctx.fill(); ctx.lineWidth = 1.6 * k; ctx.strokeStyle = '#334155'; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx0, cy0 - r + 4 * k); ctx.lineTo(cx0 + 6 * k, cy0 + 4 * k); ctx.lineTo(cx0, cy0 + 0.5 * k); ctx.lineTo(cx0 - 6 * k, cy0 + 4 * k); ctx.closePath(); ctx.fillStyle = '#dc2626'; ctx.fill();
      ctx.fillStyle = '#0f172a'; ctx.font = `800 ${11 * k}px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText('U', cx0, cy0 + r + 11 * k);
      const target = 150 * k * geo.mpp / 1000, pw = Math.pow(10, Math.floor(Math.log10(target)));
      const nice = [1, 2, 5, 10].map(f => f * pw).filter(v => v <= target * 1.4).pop() || pw, len = nice * 1000 / geo.mpp;
      const x0 = 34 * k, y0 = geo.mapH - 36 * k;
      ctx.fillStyle = 'rgba(255,255,255,0.85)'; rrect(ctx, x0 - 10 * k, y0 - 22 * k, len + 20 * k, 40 * k, 8 * k); ctx.fill();
      ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 2.4 * k; ctx.lineCap = 'butt'; ctx.beginPath(); ctx.moveTo(x0, y0 + 4 * k); ctx.lineTo(x0, y0 - 2 * k); ctx.lineTo(x0 + len, y0 - 2 * k); ctx.lineTo(x0 + len, y0 + 4 * k); ctx.stroke();
      ctx.fillStyle = '#0f172a'; ctx.font = `700 ${11.5 * k}px ${FONT}`; ctx.textAlign = 'left'; ctx.fillText((nice >= 1 ? nice : nice.toFixed(1)).toString().replace('.', ',') + ' km', x0, y0 - 12 * k);
    }
    ctx.restore();

    /* ---- header ---- */
    const hg = ctx.createLinearGradient(0, 0, W, 0); hg.addColorStop(0, geo.skema ? '#1e3a8a' : '#0b1220'); hg.addColorStop(1, geo.skema ? '#2563eb' : '#16253d');
    ctx.fillStyle = hg; ctx.fillRect(0, 0, W, HH);
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillStyle = '#f8fafc'; ctx.font = `800 ${30 * k}px ${FONT}`;
    ctx.fillText(ellipsis(ctx, (geo.skema ? 'Peta Jaringan ' : 'Peta ') + ST.title, W - 360 * k), 34 * k, 38 * k);
    const nSt = model.stations.size, unit = ST.kind === 'train' ? ['lini', 'stasiun'] : ['trayek', 'halte'];
    ctx.fillStyle = '#94a3b8'; ctx.font = `500 ${15 * k}px ${FONT}`;
    ctx.fillText(`${model.lines.length} ${unit[0]}  •  ${nSt} ${unit[1]}` + (geo.skema ? '  •  skema garis lurus' : (info.allRegions.length ? `  •  ${info.allRegions.length} wilayah dilewati` : '')), 34 * k, 70 * k);
    { let bx = W - 34 * k; ctx.font = `800 ${11.5 * k}px ${FONT}`;
      model.lines.slice(0, 9).reverse().forEach(ln => { const t = String(ln.text || ln.name || '').slice(0, 5), w = badgeW(ctx, t, k); bx -= w / 2; drawBadge(ctx, bx, 48 * k, t, ln.color || '#0284c7', ln.fg || '#fff', k); bx -= w / 2 + 8 * k; });
    }
    ctx.fillStyle = geo.skema ? '#fbbf24' : '#38bdf8'; ctx.fillRect(0, HH - 4 * k, W, 4 * k);

    /* ---- legenda ---- */
    const ly = HH + geo.mapH; ctx.fillStyle = '#f8fafc'; ctx.fillRect(0, ly, W, H - ly);
    ctx.fillStyle = '#e2e8f0'; ctx.fillRect(0, ly, W, 2 * k);
    ctx.textAlign = 'left'; ctx.fillStyle = '#0f172a'; ctx.font = `800 ${17 * k}px ${FONT}`; ctx.fillText('Keterangan', lg.pad, ly + 28 * k);
    ctx.fillStyle = '#334155'; ctx.font = `600 ${12.5 * k}px ${FONT}`;
    lg.sum.forEach((t, i) => ctx.fillText(t, lg.pad, ly + 52 * k + i * 17 * k));
    let yy = ly + lg.topH;
    for (let r = 0; r < lg.rows; r++) {
      for (let c = 0; c < lg.cols; c++) {
        const it = lg.items[r * lg.cols + c]; if (!it) continue;
        const x = lg.pad + c * (lg.colW + lg.pad), ln = it.ln, cy0 = yy + 22 * k;
        const t = String(ln.text || ln.name || '').slice(0, 5);
        ctx.beginPath(); ctx.arc(x + 17 * k, cy0, 17 * k, 0, Math.PI * 2); ctx.fillStyle = ln.color || '#0284c7'; ctx.fill();
        ctx.fillStyle = ln.fg || '#fff'; ctx.textAlign = 'center'; ctx.font = `800 ${(t.length > 2 ? 10 : 13) * k}px ${FONT}`; ctx.fillText(t, x + 17 * k, cy0 + 0.5 * k);
        ctx.textAlign = 'left'; ctx.fillStyle = '#0f172a'; ctx.font = `700 ${15 * k}px ${FONT}`; ctx.fillText(it.name, x + 44 * k, yy + 14 * k);
        ctx.font = `500 ${12 * k}px ${FONT}`; ctx.fillStyle = '#334155';
        let ty = yy + 14 * k + 18 * k; it.infoLines.forEach(l => { ctx.fillText(l, x + 44 * k, ty); ty += 16 * k; });
        ctx.fillStyle = '#64748b'; it.regLines.forEach(l => { ctx.fillText(l, x + 44 * k, ty); ty += 16 * k; });
      }
      yy += lg.rowH[r];
    }
    lg.blocks.forEach(b => {
      yy += 8 * k; ctx.fillStyle = '#e2e8f0'; ctx.fillRect(lg.pad, yy, W - 2 * lg.pad, 1.5 * k); yy += 14 * k;
      drawListBlock(ctx, k, b, yy); yy += b.h;
    });
    ctx.fillStyle = '#94a3b8'; ctx.font = `500 ${11 * k}px ${FONT}`; ctx.textAlign = 'left';
    const credit = (bg && bg.alpha ? 'Latar daratan: © kontributor OpenStreetMap. ' : '') + (lg.blocks.length ? 'Info transit & POI: data game + referensi, lokasi perkiraan. ' : '') + 'Skema disederhanakan, bukan untuk navigasi. Dibuat di Nusantara Transit.';
    ctx.fillText(credit, lg.pad, H - 18 * k);
    return cv;
  }

  /* ---------------------------------------------------------
     ANTARMUKA (lapisan layar penuh)
     --------------------------------------------------------- */
  let ST = null;
  function el(id) { return document.getElementById(id); }
  function closeOverlay() {
    const o = el('nt-scheme-ov'); if (o) o.remove();
    if (ST && ST.url) { try { URL.revokeObjectURL(ST.url); } catch (e) { /* abaikan */ } }
    ST = null;
  }
  function pill(group, key, label, on) {
    return `<button type="button" data-g="${group}" data-k="${key}" style="padding:5px 10px;border-radius:999px;border:1.5px solid ${on ? '#38bdf8' : '#334155'};background:${on ? '#0c4a6e' : '#0f172a'};color:#e2e8f0;font:700 11px system-ui;cursor:pointer;white-space:nowrap;">${label}</button>`;
  }
  function paintToolbar() {
    const o = ST.opts, tb = el('nt-scheme-tools'); if (!tb) return;
    tb.innerHTML =
      `<span style="color:#94a3b8;font:600 10.5px system-ui;">Tata letak</span>` + pill('layout', 'geo', '🗺️ Geografis', o.layout === 'geo') + pill('layout', 'skema', '📏 Garis lurus', o.layout === 'skema') +
      `<span style="color:#94a3b8;font:600 10.5px system-ui;margin-left:6px;">Nama</span>` + pill('detail', 'all', 'Semua', o.detail === 'all') + pill('detail', 'ends', 'Ujung &amp; transit', o.detail === 'ends') +
      (o.layout === 'skema' ? '' : `<span style="color:#94a3b8;font:600 10.5px system-ui;margin-left:6px;">Latar</span>` + pill('bg', 'clean', 'Daratan bersih', o.bg === 'clean') + pill('bg', 'samar', 'Peta samar', o.bg === 'samar') + pill('bg', 'none', 'Polos', o.bg === 'none')) +
      `<span style="color:#94a3b8;font:600 10.5px system-ui;margin-left:6px;">Transit</span>` + pill('transit', 'all', 'Game + nyata', o.transit === 'all') + pill('transit', 'game', 'Game saja', o.transit === 'game') + pill('transit', 'off', 'Mati', o.transit === 'off') +
      (o.transit === 'off' ? '' : `<span style="color:#94a3b8;font:600 10.5px system-ui;margin-left:6px;">Simbol</span>` + pill('sym', 'lini', 'Lini (game + nyata)', o.sym === 'lini') + pill('sym', 'pemain', 'Buatan pemain', o.sym === 'pemain') + pill('sym', 'moda', 'Lencana moda', o.sym === 'moda')) +
      `<span style="color:#94a3b8;font:600 10.5px system-ui;margin-left:6px;">POI</span>` + pill('poi', 'legend', 'Legenda', o.poi === 'legend') + pill('poi', 'map', 'Peta + legenda', o.poi === 'map') + pill('poi', 'off', 'Mati', o.poi === 'off') +
      `<span style="color:#94a3b8;font:600 10.5px system-ui;margin-left:6px;">Ukuran</span>` + pill('size', '1600', 'Standar', o.size === 1600) + pill('size', '2400', 'Tajam', o.size === 2400);
    tb.querySelectorAll('button[data-g]').forEach(b => b.onclick = () => {
      const g = b.getAttribute('data-g'), v = b.getAttribute('data-k');
      ST.opts[g] = g === 'size' ? +v : v; paintToolbar(); schedule();
    });
  }
  function setStatus(t) { const s = el('nt-scheme-status'); if (s) s.innerHTML = t; }
  function applyZoom() {
    const img = el('nt-scheme-img'); if (!img) return;
    img.style.width = (ST.zoom * 100) + '%'; const z = el('nt-scheme-zoomv'); if (z) z.textContent = Math.round(ST.zoom * 100) + '%';
  }
  function buildOverlay() {
    const old = el('nt-scheme-ov'); if (old) old.remove();
    const o = document.createElement('div'); o.id = 'nt-scheme-ov';
    o.style.cssText = 'position:fixed;inset:0;z-index:100001;background:#0b1220;display:flex;flex-direction:column;font-family:system-ui,sans-serif;';
    o.innerHTML = `
      <div style="display:flex;align-items:center;gap:8px;padding:8px 10px;background:#0f172a;border-bottom:1px solid #1e293b;flex:none;">
        <strong style="flex:1;min-width:0;color:#f8fafc;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" id="nt-scheme-title">🖼️ Peta Grafis</strong>
        <button type="button" id="nt-scheme-save" style="padding:6px 11px;border-radius:8px;border:0;background:#16a34a;color:#fff;font:800 12px system-ui;cursor:pointer;">⬇ Simpan PNG</button>
        <button type="button" id="nt-scheme-share" style="display:none;padding:6px 11px;border-radius:8px;border:0;background:#2563eb;color:#fff;font:800 12px system-ui;cursor:pointer;">📤 Bagikan</button>
        <button type="button" id="nt-scheme-close" style="padding:6px 11px;border-radius:8px;border:1px solid #475569;background:#1e293b;color:#e2e8f0;font:800 12px system-ui;cursor:pointer;">✕</button>
      </div>
      <div id="nt-scheme-tools" style="display:flex;flex-wrap:wrap;gap:5px;align-items:center;padding:7px 10px;background:#0b1220;border-bottom:1px solid #1e293b;flex:none;"></div>
      <div style="display:flex;align-items:center;gap:6px;padding:4px 10px;background:#0b1220;flex:none;">
        <span id="nt-scheme-status" style="flex:1;min-width:0;color:#94a3b8;font:600 10.5px system-ui;"></span>
        <button type="button" id="nt-scheme-zm" style="width:28px;height:26px;border-radius:7px;border:1px solid #334155;background:#1e293b;color:#e2e8f0;font:800 14px system-ui;">−</button>
        <span id="nt-scheme-zoomv" style="color:#cbd5e1;font:700 11px system-ui;min-width:36px;text-align:center;">100%</span>
        <button type="button" id="nt-scheme-zp" style="width:28px;height:26px;border-radius:7px;border:1px solid #334155;background:#1e293b;color:#e2e8f0;font:800 14px system-ui;">＋</button>
      </div>
      <div id="nt-scheme-scroll" style="flex:1;min-height:0;overflow:auto;background:#020617;-webkit-overflow-scrolling:touch;text-align:center;">
        <div id="nt-scheme-wait" style="color:#94a3b8;font:600 13px system-ui;padding:40px 16px;">⏳ Menyusun peta…</div>
        <img id="nt-scheme-img" alt="Peta grafis" style="display:none;width:100%;height:auto;max-width:none;touch-action:pan-x pan-y pinch-zoom;">
      </div>
      <div style="padding:5px 10px;background:#0f172a;color:#64748b;font:500 10px system-ui;flex:none;">Di HP: tekan lama gambar untuk menyimpan, atau pakai tombol Simpan PNG / Bagikan.</div>`;
    document.body.appendChild(o);
    el('nt-scheme-title').textContent = '🖼️ Peta Grafis — ' + ST.title;
    el('nt-scheme-close').onclick = closeOverlay;
    el('nt-scheme-save').onclick = savePNG;
    el('nt-scheme-share').onclick = sharePNG;
    el('nt-scheme-zp').onclick = () => { ST.zoom = Math.min(4, ST.zoom * 1.35); applyZoom(); };
    el('nt-scheme-zm').onclick = () => { ST.zoom = Math.max(1, ST.zoom / 1.35); applyZoom(); };
    el('nt-scheme-img').ondblclick = () => { ST.zoom = ST.zoom > 1.2 ? 1 : 2.4; applyZoom(); };
    try { if (navigator.canShare && navigator.canShare({ files: [new File([new Blob(['x'])], 'a.png', { type: 'image/png' })] })) el('nt-scheme-share').style.display = ''; } catch (e) { /* abaikan */ }
    paintToolbar();
  }

  let timer = 0;
  function schedule() { clearTimeout(timer); timer = setTimeout(render, 60); }

  async function render() {
    if (!ST) return;
    const my = ++ST.token, o = ST.opts, W = o.size;
    setStatus('⏳ Menyusun peta…');
    await tick(); if (!ST || my !== ST.token) return;
    const gk = 'g' + W + o.layout, geo = ST.geoCache[gk] || (ST.geoCache[gk] = computeGeo(ST.model, W, o.layout));
    const show = cvs => new Promise(res => cvs.toBlob(b => {
      if (!ST || my !== ST.token || !b) return res(false);
      if (ST.url) { try { URL.revokeObjectURL(ST.url); } catch (e) { /* abaikan */ } }
      ST.url = URL.createObjectURL(b); ST.blob = b; ST.canvas = cvs;
      const img = el('nt-scheme-img'), wt = el('nt-scheme-wait');
      if (img) { img.onload = null; img.src = ST.url; img.style.display = 'block'; applyZoom(); } if (wt) wt.style.display = 'none';
      res(true);
    }, 'image/png'));

    let bg = null;
    if (o.bg !== 'none' && o.layout !== 'skema') {
      const ck = 'bg' + W + o.bg;
      if (ST.bgCache[ck]) bg = ST.bgCache[ck];
      else {
        await show(drawAll(ST, geo, null, o));                              // tampilkan dulu tanpa latar
        setStatus('⏳ Memuat latar daratan dari peta… (butuh internet atau peta offline)');
        let tl = ST.tileCache[gk];
        if (!tl) { tl = await fetchTiles(geo); if (tl.ok) ST.tileCache[gk] = tl; }
        if (!ST || my !== ST.token) return;
        if (tl.ok) {
          await tick(); bg = makeBg(tl.canvas, o.bg, geo.k); ST.bgCache[ck] = bg;
        } else {
          setStatus('⚠️ Latar daratan tidak termuat' + (tl.tainted ? ' (diblokir browser)' : ' (sinyal/offline?)') + ' — peta tetap jadi tanpa daratan. Coba lagi saat online.');
          await show(drawAll(ST, geo, null, o)); return;
        }
      }
    }
    if (!ST || my !== ST.token) return;
    const cvs = drawAll(ST, geo, bg, o);
    await show(cvs);
    if (my === ST.token) { const tr = getTR(ST, o); setStatus(`✓ Siap • ${cvs.width}×${cvs.height} px • ${ST.model.lines.length} ${ST.kind === 'train' ? 'lini' : 'trayek'}, ${ST.model.stations.size} ${ST.kind === 'train' ? 'stasiun' : 'halte'} • ${tr.nTransit} titik transit` + (o.poi !== 'off' ? `, ${tr.nPoi} POI` : '')); }
  }

  function fileName() { const d = new Date(), p = n => String(n).padStart(2, '0'); return `peta-${slug(ST.title)}-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}.png`; }
  function blobToB64(b) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = rej; r.readAsDataURL(b); }); }
  async function savePNG() {
    if (!ST || !ST.blob) { toast('Peta belum siap.'); return; }
    const name = fileName();
    try {                                                                   // aplikasi Android (Capacitor)
      const C = window.Capacitor, native = C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.Filesystem;
      if (native) {
        const FS = C.Plugins.Filesystem, data = await blobToB64(ST.blob);
        try { if (FS.requestPermissions) await FS.requestPermissions(); } catch (e) { /* abaikan */ }
        const targets = [{ directory: 'EXTERNAL_STORAGE', path: 'Download/' + name, label: 'Download' }, { directory: 'DOCUMENTS', path: 'PO_Nusantara/' + name, label: 'Dokumen/PO_Nusantara' }];
        for (const t of targets) {
          try { await FS.writeFile({ path: t.path, data, directory: t.directory, recursive: true }); toast('✅ Peta tersimpan → ' + t.label + '/' + name); return; } catch (e) { console.warn('simpan peta', t.label, e); }
        }
        if (C.Plugins.Share) {
          await FS.writeFile({ path: name, data, directory: 'CACHE' });
          const u = await FS.getUri({ path: name, directory: 'CACHE' });
          toast('⚠️ Penyimpanan langsung ditolak — pilih tujuan simpan.');
          await C.Plugins.Share.share({ title: name, url: u.uri, dialogTitle: 'Simpan peta' }); return;
        }
      }
    } catch (e) { console.warn('native simpan peta', e); }
    try {                                                                   // browser
      const a = document.createElement('a'); a.href = ST.url; a.download = name; document.body.appendChild(a); a.click();
      setTimeout(() => a.remove(), 1500); toast('⬇ Mengunduh ' + name + ' (cek folder Download).');
    } catch (e) { toast('Gagal mengunduh. Tekan lama gambar lalu pilih "Simpan gambar".'); }
  }
  async function sharePNG() {
    if (!ST || !ST.blob) return;
    try { const f = new File([ST.blob], fileName(), { type: 'image/png' }); await navigator.share({ files: [f], title: 'Peta ' + ST.title }); } catch (e) { if (e && e.name !== 'AbortError') toast('Gagal membagikan. Gunakan Simpan PNG.'); }
  }

  /* ---------------------------------------------------------
     PINTU MASUK
     --------------------------------------------------------- */
  function open(title, kind, lines) {
    const model = buildModel(lines || []);
    if (!model.lines.length || !model.stations.size) { toast('Belum ada halte/stasiun bertitik koordinat di kelompok ini.'); return; }
    ST = { title: String(title || 'Kelompok').replace(/^[^\p{L}\p{N}]+/u, '').trim() || 'Kelompok', kind: kind === 'train' ? 'train' : 'bus', model,
      info: null, opts: { sym: 'lini', layout: 'geo', detail: 'all', bg: 'clean', size: 1600, transit: 'game', poi: 'legend' }, token: 0, zoom: 1, geoCache: {}, bgCache: {}, tileCache: {}, trCache: {}, url: null, blob: null };
    ST.info = buildInfo(model);
    buildOverlay(); render();
  }
  window.ntOpenSchemeMap = function (idx) {
    const g = typeof ntGroupDiagData === 'function' ? ntGroupDiagData(idx) : null;
    if (!g || !g.lines.length) { toast('Kelompok tidak ditemukan. Buka ulang tab Trayek.'); return; }
    open(g.title, g.kind, g.lines);
  };
  window.ntOpenSchemeMapData = open;                 // untuk pemanggilan langsung / uji
  window._ntSchemeInternals = { buildModel, computeGeo, octi, regionAt, regionsAlong, buildInfo, drawAll };
})();
