
/* Lapisan kompatibilitas "L.*" di atas MapLibre GL (tanpa Leaflet).
   Koordinat game tetap [lat,lng]; zoom game = zoom MapLibre + 1 (skala sama dengan Leaflet). */
(function (global) {
  // Perbaikan: game memakai "let gameState / map / railBlueprint" sehingga TIDAK terbaca sebagai window.*.
  // Skrip lain (08-jaringan-inbox, 10-performa-offline) memeriksa window.gameState/window.map -> selama ini
  // Kotak Pesan mati & perapih ikon halte tidak terpasang. Getter ini mengaktifkannya sesuai rancangan.
  [['gameState', () => gameState], ['railBlueprint', () => railBlueprint], ['map', () => map]].forEach(([k, get]) => {
    try { Object.defineProperty(global, k, { get() { try { return get(); } catch (e) { return undefined; } }, set(v) {}, configurable: true }); } catch (e) {}
  });
  const RAD = Math.PI / 180;
  const ZOFF = 1;
  const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
  const RASTER_STYLE = { version: 8, sources: { osm: { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 19, attribution: '&copy; OpenStreetMap contributors' } }, layers: [{ id: 'osm', type: 'raster', source: 'osm' }] };
  let uid = 0;

  class LatLng {
    constructor(lat, lng) { this.lat = +lat; this.lng = +lng; }
    distanceTo(o) { return hav(this, toLL(o)); }
  }
  function toLL(a) {
    if (a instanceof LatLng) return a;
    if (Array.isArray(a)) return new LatLng(a[0], a[1]);
    if (a && a.lat !== undefined) return new LatLng(a.lat, a.lng !== undefined ? a.lng : a.lon);
    return new LatLng(NaN, NaN);
  }
  function hav(a, b) {
    const dLat = (b.lat - a.lat) * RAD, dLng = (b.lng - a.lng) * RAD;
    const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLng / 2) ** 2;
    return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(s)));
  }
  class Point {
    constructor(x, y) { this.x = x; this.y = y; }
    add(p) { p = toPt(p); return new Point(this.x + p.x, this.y + p.y); }
    subtract(p) { p = toPt(p); return new Point(this.x - p.x, this.y - p.y); }
    distanceTo(p) { p = toPt(p); return Math.hypot(this.x - p.x, this.y - p.y); }
  }
  function toPt(p) { return p instanceof Point ? p : Array.isArray(p) ? new Point(p[0], p[1]) : new Point(p.x, p.y); }

  class LatLngBounds {
    constructor(a, b) {
      this._s = Infinity; this._w = Infinity; this._n = -Infinity; this._e = -Infinity;
      if (a === undefined) return;
      if (b !== undefined) { this.extend(a); this.extend(b); }
      else if (Array.isArray(a) && Array.isArray(a[0])) a.forEach(p => this.extend(p));
      else if (Array.isArray(a)) this.extend(a);
    }
    extend(p) {
      if (p instanceof LatLngBounds) { this.extend([p._s, p._w]); this.extend([p._n, p._e]); return this; }
      const ll = toLL(p);
      if (isNaN(ll.lat) || isNaN(ll.lng)) return this;
      this._s = Math.min(this._s, ll.lat); this._n = Math.max(this._n, ll.lat);
      this._w = Math.min(this._w, ll.lng); this._e = Math.max(this._e, ll.lng);
      return this;
    }
    getSouth() { return this._s; } getNorth() { return this._n; } getWest() { return this._w; } getEast() { return this._e; }
    getCenter() { return new LatLng((this._s + this._n) / 2, (this._w + this._e) / 2); }
    isValid() { return this._s <= this._n && this._w <= this._e; }
    pad(r) { const h = (this._n - this._s) * r, w = (this._e - this._w) * r; return new LatLngBounds([this._s - h, this._w - w], [this._n + h, this._e + w]); }
    contains(p) { const ll = toLL(p); return ll.lat >= this._s && ll.lat <= this._n && ll.lng >= this._w && ll.lng <= this._e; }
  }

  class Evented {
    constructor() { this._h = {}; }
    on(t, fn) { (this._h[t] = this._h[t] || []).push(fn); return this; }
    off(t, fn) { if (this._h[t]) this._h[t] = fn ? this._h[t].filter(f => f !== fn) : []; return this; }
    fire(t, d) { (this._h[t] || []).slice().forEach(fn => { try { fn.call(this, d || {}); } catch (e) { console.error(e); } }); return this; }
    hasHandlers(t) { return !!(this._h[t] && this._h[t].length); }
  }

  // ---------- tooltip hover (satu elemen bersama) ----------
  let tipEl = null;
  function tipShow(html, x, y) {
    if (!tipEl) { tipEl = document.createElement('div'); tipEl.className = 'lf-tip'; document.body.appendChild(tipEl); }
    tipEl.innerHTML = html; tipEl.style.display = 'block';
    const w = tipEl.offsetWidth, h = tipEl.offsetHeight;
    let left = x + 12, top = y - h / 2;
    if (left + w > innerWidth - 4) left = x - w - 12;
    tipEl.style.left = Math.max(4, left) + 'px';
    tipEl.style.top = Math.max(4, Math.min(innerHeight - h - 4, top)) + 'px';
  }
  function tipHide() { if (tipEl) tipEl.style.display = 'none'; }

  // ---------- Marker ----------
  class DivIcon { constructor(o) { this.options = o || {}; } }
  class Marker extends Evented {
    constructor(ll, o) {
      super(); this._ll = toLL(ll); this.options = o || {};
      this._icon = this.options.icon || new DivIcon({});
      this._z = this.options.zIndexOffset || 0;
      this._map = null; this._gm = null; this._group = null; this._tip = null; this._tipOpts = null; this._ptip = null; this._dragged = false;
    }
    _geom() {
      const ic = this._icon.options;
      let size = ic.iconSize === undefined ? [12, 12] : ic.iconSize;
      if (size && !Array.isArray(size)) size = [size.x, size.y];
      const anc = ic.iconAnchor || (size ? [size[0] / 2, size[1] / 2] : [0, 0]);
      return { size, offset: size ? [size[0] / 2 - anc[0], size[1] / 2 - anc[1]] : [-anc[0], -anc[1]], anchor: size ? 'center' : 'top-left' };
    }
    _paint() {
      const ic = this._icon.options, g = this._geom();
      const inner = this._inner;
      inner.className = (ic.className === undefined ? 'lf-div-icon' : ic.className) + (this.options.interactive === false ? '' : ' lf-marker');
      inner.innerHTML = ic.html || '';
      if (this._el && this.options.interactive !== false) this._el.style.pointerEvents = /veh-real/.test(inner.className) ? 'none' : '';
      inner.style.width = g.size ? g.size[0] + 'px' : ''; inner.style.height = g.size ? g.size[1] + 'px' : '';
      if (this._gm) this._gm.setOffset(g.offset);
    }
    _add(map) {
      if (this._map === map) return;
      if (this._map) this._remove();
      this._map = map; map._reg.add(this);
      const el = document.createElement('div');
      this._inner = document.createElement('div'); el.appendChild(this._inner);
      el.style.zIndex = String(600 + this._z);
      if (this.options.interactive === false) el.style.pointerEvents = 'none';
      this._el = el;
      const g = this._geom();
      this._gm = new maplibregl.Marker({ element: el, anchor: g.anchor, offset: g.offset, draggable: !!this.options.draggable })
        .setLngLat([this._ll.lng, this._ll.lat]).addTo(map._gl);
      this._paint();
      el.addEventListener('click', ev => {
        if (this.options.interactive === false) return;
        // mode gambar jalan: ketukan pada halte dsb. diteruskan ke peta
        if (global.ntPassTap && global.ntPassTap(this._inner)) return;
        ev.stopPropagation();
        if (this._dragged) return;
        this.fire('click', { latlng: this._ll, originalEvent: ev, target: this, stopPropagation() {} });
      });
      el.addEventListener('dblclick', ev => ev.stopPropagation());
      el.addEventListener('mouseenter', () => { if (this._tip && !(this._tipOpts && this._tipOpts.permanent)) { const r = el.getBoundingClientRect(); tipShow(this._tip, r.right, r.top + r.height / 2); } });
      el.addEventListener('mouseleave', tipHide);
      if (this.options.draggable) {
        this._gm.on('dragstart', () => { this._dragged = true; tipHide(); this.fire('dragstart', { target: this }); });
        this._gm.on('drag', () => { const p = this._gm.getLngLat(); this._ll = new LatLng(p.lat, p.lng); this.fire('drag', { target: this, latlng: this._ll }); });
        this._gm.on('dragend', () => { const p = this._gm.getLngLat(); this._ll = new LatLng(p.lat, p.lng); this.fire('dragend', { target: this, latlng: this._ll }); setTimeout(() => { this._dragged = false; }, 60); });
      }
      if (this._ptip) this._ptip._add(map);
    }
    _remove() {
      if (!this._map) return;
      if (this._gm) this._gm.remove();
      if (this._ptip) this._ptip._remove();
      this._map._reg.delete(this); this._gm = null; this._map = null; tipHide();
    }
    addTo(t) { t.addLayer(this); return this; }
    remove() { if (this._group) this._group.removeLayer(this); else this._remove(); return this; }
    _fastXform(o, n) {
      try {
        if (o.className !== n.className || String(o.iconSize) !== String(n.iconSize) || String(o.iconAnchor) !== String(n.iconAnchor)) return false;
        const a = o.html, b = n.html;
        if (typeof a !== 'string' || typeof b !== 'string') return false;
        const inner = this._inner, root = inner && inner.firstElementChild;
        if (!root || inner.childElementCount !== 1) return false;
        const ia = a.indexOf('>'), ib = b.indexOf('>');
        if (ia < 0 || ia !== a.indexOf('>') || ib < 0) return false;
        // bagian setelah tag pembuka harus persis sama
        if (a.slice(ia) !== b.slice(ib)) return false;
        const ta = a.slice(0, ia), tb = b.slice(0, ib);
        const nrm = t => t.replace(/rotate\(-?[\d.]+deg\)/g, 'rotate(#)').replace(/translateY\(-?[\d.]+px\)/g, 'translateY(#)');
        if (nrm(ta) !== nrm(tb)) return false;
        const m = /transform:\s*([^;"]*)/.exec(tb);
        if (!m) return false;
        root.style.transform = m[1].trim();
        return true;
      } catch (e) { return false; }
    }
    setIcon(ic) {
      // hemat: ikon yang isinya persis sama tidak perlu menggambar ulang DOM (dipanggil tiap tick oleh bus/kereta/armada)
      const o = this._icon && this._icon.options, n = ic && ic.options;
      const same = !!(o && n && o.html === n.html && o.className === n.className && String(o.iconSize) === String(n.iconSize) && String(o.iconAnchor) === String(n.iconAnchor));
      this._icon = ic;
      if (this._gm) {
        // marker di luar layar: ikon baru cukup dicatat, digambar saat marker kembali terlihat (hasil di layar sama persis)
        if (!same && this._off) { this._icDirty = true; return this; }
        // gambar baru harus menempel di posisi terbaru (kalau tidak, kereta "meliuk di tempat")
        if (this._stale) { this._stale = false; this._gm.setLngLat([this._ll.lng, this._ll.lat]); }
        if (!same || this._icDirty) {
          // jalur cepat: bila beda ikon HANYA sudut putar/geser pada elemen pertama (mis. bus/kereta menikung), cukup ubah style-nya
          // (tidak perlu membongkar & membuat ulang DOM). Hasil di layar identik.
          if (!this._icDirty && o && n && this._fastXform(o, n)) return this;
          this._icDirty = false; this._paint();
        }
      }
      return this;
    }
    setLatLng(ll) {
      this._ll = toLL(ll);
      if (this._gm) {
        if (this._seen) { if (!this._mvOn && this._el && !this.options.draggable) { this._mvOn = 1; this._el.classList.add('kcn-mv'); } } else this._seen = 1;
        const m = this._map;
        // ikon besar (armada skala asli) bisa masih terlihat walau titik tengahnya di luar layar
        const sz = this._icon.options.iconSize, big = sz && (Array.isArray(sz) ? sz[0] : sz.x) > 60;
        if (m && m._vb && !(big ? m._nearVB(this._ll, Array.isArray(sz) ? sz[0] : sz.x) : m._inVB(this._ll))) {
          if (this._off) this._stale = true; else { this._off = true; this._stale = false; this._gm.setLngLat([this._ll.lng, this._ll.lat]); }
        } else { this._off = false; this._stale = false; this._gm.setLngLat([this._ll.lng, this._ll.lat]); if (this._icDirty) { this._icDirty = false; this._paint(); } }
      }
      if (this._ptip) this._ptip.setLatLng(this._ll);
      return this;
    }
    getLatLng() { return this._ll; }
    setZIndexOffset(z) { this._z = z; if (this._el) this._el.style.zIndex = String(600 + z); return this; }
    bindTooltip(c, o) {
      this._tip = c; this._tipOpts = o || {};
      if (this._tipOpts.permanent) {
        this._ptip = new Tooltip(Object.assign({}, this._tipOpts)).setLatLng(this._ll).setContent(c);
        if (this._map) this._ptip._add(this._map);
      }
      return this;
    }
    setTooltipContent(c) { if (c === this._tip) return this; this._tip = c; if (this._ptip) this._ptip.setContent(c); return this; }
    unbindTooltip() { this._tip = null; if (this._ptip) { this._ptip._remove(); this._ptip = null; } return this; }
  }

  // ---------- Tooltip permanen ----------
  class Tooltip extends Evented {
    constructor(o) { super(); this.options = o || {}; this._ll = null; this._c = ''; this._map = null; this._gm = null; }
    setLatLng(ll) { this._ll = toLL(ll); if (this._gm) this._gm.setLngLat([this._ll.lng, this._ll.lat]); return this; }
    setContent(c) { this._c = c; if (this._el) this._el.innerHTML = c; return this; }
    addTo(t) { t.addLayer(this); return this; }
    _add(map) {
      if (this._map === map || !this._ll) return;
      this._map = map; map._reg.add(this);
      const o = this.options, d = o.direction || 'right';
      const el = document.createElement('div');
      el.className = 'lf-ptip ' + (o.className || ''); el.innerHTML = this._c; el.style.pointerEvents = 'none'; el.style.zIndex = '900';
      this._el = el;
      const anchor = { right: 'left', left: 'right', top: 'bottom', bottom: 'top' }[d] || 'center';
      this._gm = new maplibregl.Marker({ element: el, anchor, offset: o.offset || [0, 0] }).setLngLat([this._ll.lng, this._ll.lat]).addTo(map._gl);
    }
    _remove() { if (this._gm) this._gm.remove(); if (this._map) this._map._reg.delete(this); this._gm = null; this._map = null; }
    remove() { if (this._group) this._group.removeLayer(this); else this._remove(); return this; }
  }

  // ---------- garis & lingkaran (layer GeoJSON) ----------
  function dashArr(s, w) {
    if (!s) return null;
    const a = (Array.isArray(s) ? s : String(s).split(/[ ,]+/)).map(Number).filter(n => n > 0);
    if (!a.length) return null;
    const k = Math.max(w || 1, 1);
    return a.map(n => Math.max(0.2, n / k));
  }
  // ---------- perapih garis (hanya tampilan; koordinat asli tidak diubah) ----------
  // Masalah umum garis rute dari OSRM: titik ganda, "jarum" (jalur masuk-keluar ke titik waypoint),
  // dan ratusan titik hampir segaris -> tepi bergerigi/bergelombang & lajur (offset) tampak berantakan.
  // Membulatkan tikungan tajam (maks. ~10 m dari sudut) -> garis tampak mulus, dan lajur paralel (line-offset)
  // tidak lagi "menyembul"/bertumpuk/berlubang di sudut runcing. Hanya tampilan; dilewati di Mode Hemat.
  function roundCorners(pts, maxCut) {
    const n = pts.length; if (n < 3 || (global.perfPrefs && global.perfPrefs.hemat)) return pts;
    const kx = 111320 * Math.cos(pts[0][1] * RAD), ky = 110540;
    const out = [pts[0]];
    for (let i = 1; i < n - 1; i++) {
      const a = pts[i - 1], b = pts[i], c = pts[i + 1];
      const ux = (b[0] - a[0]) * kx, uy = (b[1] - a[1]) * ky, vx = (c[0] - b[0]) * kx, vy = (c[1] - b[1]) * ky;
      const l1 = Math.hypot(ux, uy), l2 = Math.hypot(vx, vy);
      if (l1 < 0.5 || l2 < 0.5) { out.push(b); continue; }
      const cos = (ux * vx + uy * vy) / (l1 * l2);
      if (cos > 0.97) { out.push(b); continue; } // belokan < ~14 deg: biarkan
      const cut = Math.min(maxCut || 10, l1 * 0.4, l2 * 0.4);
      const t1 = cut / l1, t2 = cut / l2;
      const p1 = [b[0] - (b[0] - a[0]) * t1, b[1] - (b[1] - a[1]) * t1];
      const p2 = [b[0] + (c[0] - b[0]) * t2, b[1] + (c[1] - b[1]) * t2];
      out.push(p1, [(p1[0] + 2 * b[0] + p2[0]) / 4, (p1[1] + 2 * b[1] + p2[1]) / 4], p2);
    }
    out.push(pts[n - 1]);
    return out;
  }
  function tidyLine(pts) {
    const n = pts.length; if (n < 4) return pts;
    const kx = 111320 * Math.cos(pts[0][1] * RAD), ky = 110540;
    const d = (a, b) => Math.hypot((a[0] - b[0]) * kx, (a[1] - b[1]) * ky);
    let out = [pts[0]];
    for (let i = 1; i < n; i++) if (d(out[out.length - 1], pts[i]) >= 0.4 || i === n - 1) out.push(pts[i]);
    for (let pass = 0; pass < 3 && out.length > 3; pass++) {
      let changed = false; const res = [out[0]];
      for (let i = 1; i < out.length; i++) {
        const a = res[res.length - 1], b = out[i], c = out[i + 1];
        if (c && i < out.length - 1 && d(a, b) <= 18 && d(a, c) <= 6) { i++; changed = true; continue; } // jarum: a -> b -> kembali ke a
        res.push(b);
      }
      out = res; if (!changed) break;
    }
    if (out.length < 4) return out;
    // Douglas-Peucker toleransi 0,8 m: buang titik yang nyaris segaris
    const keep = new Uint8Array(out.length); keep[0] = keep[out.length - 1] = 1;
    const st = [[0, out.length - 1]];
    while (st.length) {
      const [i0, i1] = st.pop(); let md = 0, mi = -1;
      const ax = out[i0][0] * kx, ay = out[i0][1] * ky, bx = out[i1][0] * kx, by = out[i1][1] * ky, dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
      for (let i = i0 + 1; i < i1; i++) {
        const px = out[i][0] * kx - ax, py = out[i][1] * ky - ay;
        let t = L2 ? (px * dx + py * dy) / L2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const e = Math.hypot(px - t * dx, py - t * dy);
        if (e > md) { md = e; mi = i; }
      }
      if (md > 0.8 && mi > 0) { keep[mi] = 1; st.push([i0, mi], [mi, i1]); }
    }
    return roundCorners(out.filter((_, i) => keep[i]), 8);
  }

  // ---------- perapih lanjutan untuk lini bus (hanya tampilan) ----------
  // 1) buang "kait"/jarum/lingkaran kecil (<= ~150 m) yang kembali ke titik awalnya,
  // 2) lintasan PULANG yang menumpuk di jalan yang sama dengan lintasan BERANGKAT tidak digambar dua kali
  //    (sebelumnya tampak sebagai garis dobel/bergumpal), hanya bagian pulang yang lewat jalan lain yang digambar.
  function collapseLine(pts) {
    if (pts.length < 6) return [tidyLine(pts)];
    const lng0 = pts[0][0], lat0 = pts[0][1];
    const kx = 111320 * Math.cos(lat0 * RAD), ky = 110540;
    let P = pts.map(q => [(q[0] - lng0) * kx, (q[1] - lat0) * ky]);
    // a) padatkan tiap ~5 m
    const STEP = 5, D = [P[0]];
    for (let i = 1; i < P.length; i++) {
      const a = P[i - 1], b = P[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let k = 1; k * STEP < L; k++) D.push([a[0] + (b[0] - a[0]) * k * STEP / L, a[1] + (b[1] - a[1]) * k * STEP / L]);
      if (L > 0.05) D.push(b);
    }
    // b) buang kait / jarum / lingkaran kecil
    const n = D.length, K = 50, S = [];
    for (let i = 0; i < n;) {
      S.push(D[i]);
      let f = -1;
      for (let j = Math.min(n - 1, i + K); j >= i + 4; j--) if (Math.hypot(D[j][0] - D[i][0], D[j][1] - D[i][1]) <= 9) { f = j; break; }
      i = f > 0 ? f + 1 : i + 1;
    }
    // c) tandai titik yang menumpuk di lintasan lebih awal (>= 70 m sebelumnya)
    const CELL = 25, grid = new Map(), cov = new Uint8Array(S.length), GAP = 14;
    for (let i = 0; i < S.length; i++) {
      const cx = Math.floor(S[i][0] / CELL), cy = Math.floor(S[i][1] / CELL);
      outer: for (let gx = cx - 1; gx <= cx + 1; gx++) for (let gy = cy - 1; gy <= cy + 1; gy++) {
        const arr = grid.get(gx + ',' + gy); if (!arr) continue;
        for (const j of arr) if (j <= i - GAP && Math.hypot(S[j][0] - S[i][0], S[j][1] - S[i][1]) < 22) { cov[i] = 1; break outer; }
      }
      const key = cx + ',' + cy; const a = grid.get(key); if (a) a.push(i); else grid.set(key, [i]);
    }
    // tumpukan pendek (<~45 m, mis. persimpangan) tetap digambar supaya garis tidak putus
    for (let i = 0; i < S.length;) {
      if (!cov[i]) { i++; continue; }
      let j = i; while (j < S.length && cov[j]) j++;
      if (j - i < 9) for (let k = i; k < j; k++) cov[k] = 0;
      i = j;
    }
    // d) kumpulkan bagian yang tidak menumpuk, sederhanakan (Douglas-Peucker 1 m)
    const runs = []; let cur = [];
    const flush = () => { if (cur.length >= 2) runs.push(cur); cur = []; };
    for (let i = 0; i < S.length; i++) {
      if (cov[i]) { if (cur.length) cur.push(S[i]); flush(); } else cur.push(S[i]);
    }
    flush();
    const dp = (a) => {
      if (a.length < 4) return a;
      const keep = new Uint8Array(a.length); keep[0] = keep[a.length - 1] = 1;
      const st = [[0, a.length - 1]];
      while (st.length) {
        const [i0, i1] = st.pop(); let md = 0, mi = -1;
        const ax = a[i0][0], ay = a[i0][1], dx = a[i1][0] - ax, dy = a[i1][1] - ay, L2 = dx * dx + dy * dy;
        for (let i = i0 + 1; i < i1; i++) {
          const px = a[i][0] - ax, py = a[i][1] - ay;
          let t = L2 ? (px * dx + py * dy) / L2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
          const e = Math.hypot(px - t * dx, py - t * dy);
          if (e > md) { md = e; mi = i; }
        }
        if (md > 1 && mi > 0) { keep[mi] = 1; st.push([i0, mi], [mi, i1]); }
      }
      return a.filter((_, i) => keep[i]);
    };
    // e) buang serpihan pendek (< 70 m) yang terpisah (penyebab garis tampak putus-putus / "menghilang"),
    //    kecuali yang memegang ujung awal/akhir lini
    const runLen = r => { let L = 0; for (let i = 1; i < r.length; i++) L += Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]); return L; };
    const first = S[0], last = S[S.length - 1];
    let kept = runs.filter(r => runLen(r) >= 70 || r[0] === first || r[r.length - 1] === last);
    if (!kept.length) kept = runs;
    const res = kept.map(r => roundCorners(dp(r).map(q => [lng0 + q[0] / kx, lat0 + q[1] / ky]), 10)).filter(r => r.length >= 2);
    return res.length ? res : [tidyLine(pts)];
  }
  // opacity 0,85-0,99 pada garis tebal membuat bulatan gelap di tiap sambungan/titik belok. Jadikan solid.
  function solidOp(o, w) { return (o != null && o >= 0.85 && o < 1 && (+w || 0) >= 3) ? 1 : o; }
  global.KCN_solidOp = solidOp;

  // ---------- batch garis non-interaktif: banyak garis -> sedikit layer GPU ----------
  const BG = new Map(); let bgSeq = 0, bgPending = false, bgGl = null;
  function bgKey(pl) { const o = pl.options, d = dashArr(o.dashArray, o.weight); return (d ? d.map(n => n.toFixed(2)).join('_') : '-') + '|' + (d ? 'butt' : (o.lineCap || 'round')) + '|' + (o.lineJoin || 'round'); }
  function bgFeat(pl) {
    if (!pl._bf) { const f = pl._geo(), o = pl.options; f.properties = { c: o.color || '#3388ff', w: +o.weight || 1, o: o.opacity == null ? 1 : solidOp(+o.opacity, o.weight), f: +o.offset || 0, k: o.kcnKind || '' }; pl._bf = f; }
    return pl._bf;
  }
  function bgWidth() { try { if (global.KCN_batchWidth) return global.KCN_batchWidth(); } catch (e) {} return ['get', 'w']; }
  function bgEnsure(g, gl) {
    if (gl.getSource(g.id)) return;
    let before; try { const f = gl.getStyle().layers.find(l => /^lf\d/.test(l.id)); before = f && f.id; } catch (e) {}
    gl.addSource(g.id, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    const paint = { 'line-color': ['get', 'c'], 'line-width': bgWidth(), 'line-opacity': ['get', 'o'], 'line-offset': ['get', 'f'] };
    if (g.dash) paint['line-dasharray'] = g.dash;
    gl.addLayer({ id: g.id, type: 'line', source: g.id, layout: { 'line-cap': g.cap, 'line-join': g.join }, paint }, before);
  }
  function bgFlush() {
    bgPending = false; const gl = bgGl; if (!gl) return;
    BG.forEach(g => {
      if (!g.dirty && gl.getSource(g.id)) return;
      try { bgEnsure(g, gl); gl.getSource(g.id).setData({ type: 'FeatureCollection', features: [...g.m].map(bgFeat) }); g.dirty = false; }
      catch (e) { /* style belum siap: dicoba lagi saat style.load */ }
    });
  }
  function bgSchedule(gl) { if (gl) bgGl = gl; if (bgPending) return; bgPending = true; (global.queueMicrotask || setTimeout)(bgFlush); }
  function bgAdd(pl, gl) {
    const k = bgKey(pl); let g = BG.get(k);
    if (!g) { const o = pl.options, d = dashArr(o.dashArray, o.weight); g = { id: 'lfb' + (++bgSeq), m: new Set(), dash: d, cap: d ? 'butt' : (o.lineCap || 'round'), join: o.lineJoin || 'round', dirty: true }; BG.set(k, g); }
    pl._bg = g; pl._bf = null; g.m.add(pl); g.dirty = true; bgSchedule(gl);
  }
  function bgDel(pl, gl) { const g = pl._bg; if (!g) return; g.m.delete(pl); g.dirty = true; pl._bg = null; bgSchedule(gl); }
  function bgRestyle() { const gl = bgGl; if (!gl) return; BG.forEach(g => { try { if (gl.getLayer(g.id)) gl.setPaintProperty(g.id, 'line-width', bgWidth()); } catch (e) {} }); }

  class Vec extends Evented {
    constructor() { super(); this._map = null; this._on = false; this._id = 'lf' + (++uid); this._group = null; this._tip = null; }
    addTo(t) { t.addLayer(this); return this; }
    remove() { if (this._group) this._group.removeLayer(this); else this._remove(); return this; }
    _add(map) { if (this._map === map) return; this._map = map; map._reg.add(this); if (map._styleOk) this._install(); }
    _remove() { if (!this._map) return; this._uninstall(); this._map._reg.delete(this); this._map = null; }
    bindTooltip(c) { this._tip = c; return this; }
    setTooltipContent(c) { this._tip = c; return this; }
    _gl() { return this._map && this._map._gl; }
    _hit() { return this.options.interactive !== false && this._on && (this.hasHandlers('click') || this._tip); }
  }
  class Polyline extends Vec {
    constructor(ll, o) {
      super(); this._lls = ll || [];
      this.options = Object.assign({ color: '#3388ff', weight: 3, opacity: 1, interactive: true, lineCap: 'round', lineJoin: 'round' }, o || {});
    }
    // Hasil perapihan garis disimpan (memo): sebelumnya dihitung ulang tiap gaya/lajur berubah -> memuat save & zoom lambat
    _geo() {
      const o = this.options, key = (o.tidy !== false ? 1 : 0) + '|' + (o.collapse ? 1 : 0) + '|' + (o.dashArray ? 1 : 0) + '|' + ((+o.weight || 0) >= 3 ? 1 : 0) + '|' + (global.perfPrefs && global.perfPrefs.hemat ? 1 : 0);
      if (this._gc && this._gck === key) return { type: 'Feature', properties: {}, geometry: this._gc };
      const f = this._geo0(); this._gc = f.geometry; this._gck = key; return f;
    }
    _geo0() {
      const tidy = this.options.tidy !== false && !this.options.dashArray && (+this.options.weight || 0) >= 3;
      const conv = a => { const r = a.map(p => { const q = toLL(p); return [q.lng, q.lat]; }); return tidy ? tidyLine(r) : r; };
      const l = this._lls;
      const multi = l.length && Array.isArray(l[0]) && Array.isArray(l[0][0]);
      if (this.options.collapse && !multi && tidy && l.length > 5) {
        const raw = l.map(p => { const q = toLL(p); return [q.lng, q.lat]; });
        const runs = collapseLine(raw);
        return { type: 'Feature', properties: {}, geometry: runs.length > 1 ? { type: 'MultiLineString', coordinates: runs } : { type: 'LineString', coordinates: runs[0] } };
      }
      return { type: 'Feature', properties: {}, geometry: multi ? { type: 'MultiLineString', coordinates: l.map(conv) } : { type: 'LineString', coordinates: conv(l) } };
    }
    _paintProps() {
      const o = this.options;
      const p = { 'line-color': o.color, 'line-width': o.weight, 'line-opacity': solidOp(o.opacity, o.weight), 'line-offset': o.offset || 0 };
      if (this._kcn && global.KCN_linePaint) { try { global.KCN_linePaint(this, p); } catch (e) {} }
      return p;
    }
    _canBatch() { return this.options.interactive === false && !this.options.kcnNoBatch; }
    _install() {
      const gl = this._gl(); if (!gl) return;
      if (this._canBatch()) { bgAdd(this, gl); this._on = true; return; }
      if (gl.getLayer(this._id)) return;
      const o = this.options, d = dashArr(o.dashArray, o.weight);
      gl.addSource(this._id, { type: 'geojson', data: this._geo() });
      const paint = this._paintProps(); if (d) paint['line-dasharray'] = d;
      gl.addLayer({ id: this._id, type: 'line', source: this._id, layout: { 'line-cap': d ? 'butt' : (o.lineCap || 'round'), 'line-join': o.lineJoin || 'round' }, paint });
      this._on = true;
    }
    _uninstall() { const gl = this._gl(); if (this._bg) { bgDel(this, gl); this._on = false; return; } if (gl && this._on) { if (gl.getLayer(this._id)) gl.removeLayer(this._id); if (gl.getSource(this._id)) gl.removeSource(this._id); } this._on = false; }
    setLatLngs(ll) { this._lls = ll; this._gc = null; if (this._bg) { this._bf = null; this._bg.dirty = true; bgSchedule(this._gl()); return this; } const gl = this._gl(); if (gl && this._on) { const s = gl.getSource(this._id); if (s) s.setData(this._geo()); } return this; }
    getLatLngs() { return this._lls.map(toLL); }
    setStyle(st) {
      Object.assign(this.options, st);
      if (this._bg) { const gl = this._gl(); if (BG.get(bgKey(this)) !== this._bg) { bgDel(this, gl); bgAdd(this, gl); } else { this._bf = null; this._bg.dirty = true; bgSchedule(gl); } return this; }
      const gl = this._gl(); if (gl && this._on) {
        const p = this._paintProps(); Object.keys(p).forEach(k => gl.setPaintProperty(this._id, k, p[k]));
        gl.setPaintProperty(this._id, 'line-dasharray', dashArr(this.options.dashArray, this.options.weight));
      }
      return this;
    }
    getBounds() { const b = new LatLngBounds(); const f = a => a.forEach(p => Array.isArray(p) && Array.isArray(p[0]) ? f(p) : b.extend(p)); f(this._lls); return b; }
    bringToFront() { if (this._bg) return this; const gl = this._gl(); if (gl && this._on) gl.moveLayer(this._id); return this; }
    bringToBack() { return this; }
  }
  class Circle extends Vec {
    constructor(ll, o) {
      super(); this._ll = toLL(ll);
      this.options = Object.assign({ radius: 100, color: '#3388ff', weight: 3, opacity: 1, fillOpacity: 0.2, interactive: false }, o || {});
      if (!this.options.fillColor) this.options.fillColor = this.options.color;
    }
    _geo() {
      const r = this.options.radius, pts = [];
      for (let i = 0; i <= 72; i++) {
        const a = i / 72 * 2 * Math.PI;
        pts.push([this._ll.lng + (r * Math.cos(a)) / (111320 * Math.cos(this._ll.lat * RAD)), this._ll.lat + (r * Math.sin(a)) / 110540]);
      }
      return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [pts] } };
    }
    _install() {
      const gl = this._gl(); if (!gl || gl.getLayer(this._id + 'f')) return;
      const o = this.options, d = dashArr(o.dashArray, o.weight);
      gl.addSource(this._id, { type: 'geojson', data: this._geo() });
      gl.addLayer({ id: this._id + 'f', type: 'fill', source: this._id, paint: { 'fill-color': o.fillColor, 'fill-opacity': o.fillOpacity } });
      const paint = { 'line-color': o.color, 'line-width': o.weight, 'line-opacity': o.opacity }; if (d) paint['line-dasharray'] = d;
      gl.addLayer({ id: this._id, type: 'line', source: this._id, layout: { 'line-cap': 'butt' }, paint });
      this._on = true;
    }
    _uninstall() { const gl = this._gl(); if (gl && this._on) { ['f', ''].forEach(s => { if (gl.getLayer(this._id + s)) gl.removeLayer(this._id + s); }); if (gl.getSource(this._id)) gl.removeSource(this._id); } this._on = false; }
    setLatLng(ll) { this._ll = toLL(ll); const gl = this._gl(); if (gl && this._on) gl.getSource(this._id).setData(this._geo()); return this; }
  }

  class LayerGroup extends Evented {
    constructor(ls) { super(); this._layers = []; this._map = null; (ls || []).forEach(l => this.addLayer(l)); }
    addLayer(l) { if (!this._layers.includes(l)) this._layers.push(l); l._group = this; if (this._map) l._add(this._map); return this; }
    removeLayer(l) { this._layers = this._layers.filter(x => x !== l); l._group = null; l._remove(); return this; }
    clearLayers() { this._layers.forEach(l => { l._group = null; l._remove(); }); this._layers = []; return this; }
    addTo(m) { m.addLayer(this); return this; }
    _add(map) { this._map = map; map._reg.add(this); this._layers.forEach(l => l._add(map)); }
    _remove() { this._layers.forEach(l => l._remove()); if (this._map) this._map._reg.delete(this); this._map = null; }
    remove() { this._remove(); return this; }
    hasLayer(l) { return this._layers.includes(l); }
    getLayers() { return this._layers.slice(); }
    eachLayer(fn) { this._layers.forEach(fn); }
  }

  // ---------- Peta ----------
  class LMap extends Evented {
    constructor(id, o) {
      super(); o = o || {};
      this._reg = new Set(); this._styleOk = false; this._bridged = {}; this._fellBack = false;
      const gl = this._gl = new maplibregl.Map({
        container: id, style: STYLE_URL, center: [106.85, -6.22], zoom: 11,
        minZoom: 4, maxZoom: (o.maxZoom || 20) - ZOFF, dragRotate: false, pitchWithRotate: false, touchPitch: false,
        attributionControl: false, fadeDuration: 0
      });
      gl.touchZoomRotate.disableRotation();
      gl.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
      if (o.zoomControl !== false) gl.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-left');
      gl.on('style.load', () => {
        this._styleOk = true;
        this._reg.forEach(l => { if (l._install) { l._on = false; l._install(); } });
      });
      gl.on('error', e => {
        const m = e && e.error && String(e.error.message || '');
        // Hanya gagal memuat STYLE-nya yang memicu peta cadangan (butuh internet). Kegagalan ikon/huruf/potongan
        // (mis. belum tersimpan offline) diabaikan: peta tetap tampil dari style & potongan tersimpan.
        const info = String((e && e.error && e.error.url) || '') + ' ' + m;
        const minor = (e && (e.sourceId || e.tile)) || /sprite|glyph|\/fonts\/|\.pbf|\.mvt|\.png|\/planet/i.test(info);
        if (!this._styleOk && !this._fellBack && m && !minor) { this._fallback(); }
      });
      this._fbTimer = setTimeout(() => { if (!this._styleOk) this._fallback(); }, (navigator.onLine === false || global.ntLowSignal) ? 40000 : 12000);   // sinyal lemah: beri waktu style (atau salinan tersimpan) sebelum ganti ke peta cadangan
      gl.on('click', e => this._onClick(e));
      this._vb = null;
      const ct = gl.getContainer();
      const vbUpd = () => {
        try {
          const b = gl.getBounds(), w = b.getWest(), e2 = b.getEast(), s = b.getSouth(), n = b.getNorth();
          const px = (e2 - w) * 0.3, py = (n - s) * 0.3; this._vb = [s - py, w - px, n + py, e2 + px];
          this._reg.forEach(l => { if ((l._stale || l._icDirty) && l._gm && this._inVB(l._ll)) { l._stale = false; l._off = false; l._gm.setLngLat([l._ll.lng, l._ll.lat]); if (l._icDirty) { l._icDirty = false; l._paint(); } } });
        } catch (e) {}
      };
      let vbRaf = 0;
      gl.on('move', () => { if (vbRaf) return; vbRaf = requestAnimationFrame(() => { vbRaf = 0; vbUpd(); }); });
      gl.on('load', vbUpd); gl.on('resize', vbUpd);
      if (global.KCN_SMOOTH !== false) ct.classList.add('kcn-smooth');
      gl.on('movestart', () => ct.classList.remove('kcn-smooth'));
      gl.on('moveend', () => { if (global.KCN_SMOOTH !== false) ct.classList.add('kcn-smooth'); vbUpd(); });
      let raf = 0;
      gl.on('mousemove', e => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; this._onHover(e.point); }); });
      gl.getCanvas().addEventListener('mouseleave', tipHide);
    }
    _fallback() {
      if (this._fellBack) return; this._fellBack = true;
      try { this._styleOk = false; this._gl.setStyle(RASTER_STYLE); } catch (e) { console.warn(e); }
    }
    // jembatan event
    on(t, fn) {
      super.on(t, fn);
      if (!this._bridged[t] && t !== 'click') {
        this._bridged[t] = true;
        this._gl.on(t, e => this.fire(t, { latlng: e.lngLat ? new LatLng(e.lngLat.lat, e.lngLat.lng) : undefined, originalEvent: e.originalEvent, target: this }));
      }
      return this;
    }
    _ptLayers(pred) { const out = []; this._reg.forEach(l => { if (l instanceof Polyline && l._hit() && pred(l)) out.push(l); }); return out; }
    _query(pt, layers) {
      if (!layers.length) return null;
      const pad = 7, byId = {}; layers.forEach(l => { byId[l._id] = l; });
      let feats = []; try { feats = this._gl.queryRenderedFeatures([[pt.x - pad, pt.y - pad], [pt.x + pad, pt.y + pad]], { layers: layers.map(l => l._id) }); } catch (e) { return null; }
      return feats.length ? byId[feats[0].layer.id] : null;
    }
    _onClick(e) {
      const ev = {
        latlng: new LatLng(e.lngLat.lat, e.lngLat.lng), containerPoint: e.point, originalEvent: e.originalEvent, target: this, _stopped: false,
        stopPropagation() { this._stopped = true; }
      };
      const hit = this._query(e.point, this._ptLayers(l => l.hasHandlers('click')));
      // sedang menggambar lini bus / jalan: garis lini tidak menangkap ketukan
      if (hit && !(global.ntDrawingLines && global.ntDrawingLines())) { hit.fire('click', ev); if (ev._stopped) return; }
      this.fire('click', ev);
    }
    _onHover(pt) {
      const hit = this._query(pt, this._ptLayers(l => !!l._tip));
      const cv = this._gl.getCanvas();
      const clk = this._query(pt, this._ptLayers(l => l.hasHandlers('click')));
      if (!this._cursorLock) cv.style.cursor = clk ? 'pointer' : '';
      if (hit && hit._tip) { const r = cv.getBoundingClientRect(); tipShow(hit._tip, r.left + pt.x, r.top + pt.y); } else tipHide();
    }
    _nearVB(ll, px) {      // ikon besar: beri ruang selebar ikonnya sebelum dianggap di luar layar
      const v = this._vb; if (!v) return true;
      const d = px * 360 / (512 * Math.pow(2, this._gl.getZoom()));
      return ll.lat >= v[0] - d && ll.lat <= v[2] + d && ll.lng >= v[1] - d && ll.lng <= v[3] + d;
    }
    _inVB(ll) { const v = this._vb; return !v || (ll.lat >= v[0] && ll.lat <= v[2] && ll.lng >= v[1] && ll.lng <= v[3]); }
    addLayer(l) { l._add(this); return this; }
    removeLayer(l) { l.remove(); return this; }
    hasLayer(l) { return !!l._map; }
    distance(a, b) {
      // jalur cepat (array [lat,lng] x2): rumus sama persis, tanpa membuat objek LatLng (dipanggil ribuan kali per detik)
      if (Array.isArray(a) && Array.isArray(b)) {
        const dLat = (b[0] - a[0]) * RAD, dLng = (b[1] - a[1]) * RAD;
        const sa = Math.sin(dLat / 2), sb = Math.sin(dLng / 2);
        const s = sa * sa + Math.cos(a[0] * RAD) * Math.cos(b[0] * RAD) * sb * sb;
        return 12742000 * Math.asin(Math.min(1, Math.sqrt(s)));
      }
      return hav(toLL(a), toLL(b));
    }
    getZoom() { return this._gl.getZoom() + ZOFF; }
    getCenter() { const c = this._gl.getCenter(); return new LatLng(c.lat, c.lng); }
    setView(c, z) { const ll = toLL(c); this._gl.jumpTo({ center: [ll.lng, ll.lat], zoom: z === undefined ? this._gl.getZoom() : z - ZOFF }); return this; }
    flyTo(c, z, o) { const ll = toLL(c); this._gl.flyTo({ center: [ll.lng, ll.lat], zoom: z === undefined ? this._gl.getZoom() : z - ZOFF, essential: true, duration: o && o.duration ? o.duration * 1000 : 1200 }); return this; }
    panTo(c, o) { const ll = toLL(c); const p = { center: [ll.lng, ll.lat] }; if (o && o.animate === false) this._gl.jumpTo(p); else this._gl.easeTo(p); return this; }
    fitBounds(b, o) {
      o = o || {}; b = b instanceof LatLngBounds ? b : new LatLngBounds(b);
      if (!b.isValid()) return this;
      const pd = o.padding || [0, 0];
      this._gl.fitBounds([[b._w, b._s], [b._e, b._n]], { padding: { left: pd[0], right: pd[0], top: pd[1], bottom: pd[1] }, maxZoom: o.maxZoom ? o.maxZoom - ZOFF : undefined, duration: o.animate === false ? 0 : 800 });
      return this;
    }
    getBounds() { const b = this._gl.getBounds(); return new LatLngBounds([b.getSouth(), b.getWest()], [b.getNorth(), b.getEast()]); }
    setMaxBounds(b) { b = b instanceof LatLngBounds ? b : new LatLngBounds(b); this._gl.setMaxBounds([[b._w, b._s], [b._e, b._n]]); return this; }
    latLngToLayerPoint(ll) { ll = toLL(ll); const p = this._gl.project([ll.lng, ll.lat]); return new Point(p.x, p.y); }
    latLngToContainerPoint(ll) { return this.latLngToLayerPoint(ll); }
    layerPointToLatLng(pt) { pt = toPt(pt); const l = this._gl.unproject([pt.x, pt.y]); return new LatLng(l.lat, l.lng); }
    containerPointToLatLng(pt) { return this.layerPointToLatLng(pt); }
    getContainer() { return this._gl.getContainer(); }
    invalidateSize() { this._gl.resize(); return this; }
    remove() { clearTimeout(this._fbTimer); tipHide(); this._reg.forEach(l => { try { l._remove(); } catch (e) {} }); this._reg.clear(); this._gl.remove(); }
  }

  const L = {
    map: (id, o) => new LMap(id, o), marker: (ll, o) => new Marker(ll, o), divIcon: o => new DivIcon(o),
    polyline: (ll, o) => new Polyline(ll, o), circle: (ll, o) => new Circle(ll, o ? Object.assign({}, o) : {}),
    layerGroup: ls => new LayerGroup(ls), tooltip: o => new Tooltip(o),
    latLng: (a, b) => b === undefined ? toLL(a) : new LatLng(a, b), latLngBounds: (a, b) => new LatLngBounds(a, b),
    point: (x, y) => new Point(x, y), _bgRestyle: bgRestyle,
    LineUtil: {
      closestPointOnSegment(p, a, b) {
        const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
        const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
        return new Point(a.x + t * dx, a.y + t * dy);
      }
    },
    DomEvent: {
      stopPropagation(e) { if (!e) return; e._stopped = true; if (e.originalEvent && e.originalEvent.stopPropagation) e.originalEvent.stopPropagation(); if (e.stopPropagation && !e.originalEvent) e.stopPropagation(); },
      disableClickPropagation(el) { ['click', 'dblclick', 'mousedown', 'touchstart', 'wheel'].forEach(t => el.addEventListener(t, e => e.stopPropagation())); },
      disableScrollPropagation(el) { el.addEventListener('wheel', e => e.stopPropagation()); }
    },
    DomUtil: { create(tag, cls, parent) { const e = document.createElement(tag); if (cls) e.className = cls; if (parent) parent.appendChild(e); return e; } }
  };
  global.L = L;
})(window);

    