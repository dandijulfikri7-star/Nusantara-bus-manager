/* ===== Fase 2q: Gedung Stasiun Terintegrasi =====
   - Anggota gedung: stasiun KA dan halte yang berdempetan / sudah terintegrasi (kompleks atau penghubung).
   - Saat gedung dibangun, SEMUA penghubung (JPO, skybridge, terowongan, zebra) di antara anggota gedung dihapus
     (40% biaya dikembalikan) karena penumpang bebas berpindah di dalam gedung.
   - Klik gedung: panel berisi arus transit (dari titik mana ke titik mana), anggota, titik berdempetan yang bisa digabung.
   - Visual denah dalam gedung: lantai, jalur pejalan, tenant (jumlah & jenis bertambah mengikuti arus penumpang,
     tutup di malam hari) dan titik-titik orang. Denah menutup gambar peta di bawahnya; tombol 👁️ menampilkannya kembali.
   - Efek: +15% penumpang menunggu di stasiun anggota, biaya sekali bayar + perawatan harian. Tersimpan di save. */
(function () {
    'use strict';
    const $ = (id) => document.getElementById(id);
    const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const COST_ST = 150e6, COST_PLAT = 25e6, COST_STOP = 40e6, UP_ST = 300e3, UP_STOP = 60e3, BOOST = 0.15;
    const ADJ_M = 200;           // titik dianggap berdempetan bila jaraknya <= 200 m (sama dengan jangkauan transfer halte)
    const ADJ_PAD = 20;
    const stations = () => gameState.trainStations || [];
    const stopsL = () => gameState.stops || [];
    const stById = (id) => stations().find(s => s.id === id);
    const stopById = (id) => stopsL().find(s => s.id === id);
    const blds = () => (gameState.stationBuildings = gameState.stationBuildings || []);
    const objOf = (kind, id) => kind === 'STATION' ? stById(id) : stopById(id);
    const nk = (kind, id) => kind + ':' + id;
    const dist = (a, b) => { try { return map.distance(a, b); } catch (e) { return 1e9; } };
    const money = (v) => (typeof formatJtOrM === 'function' ? formatJtOrM(v) : 'Rp ' + Math.round(v).toLocaleString('id-ID'));
    const lite = () => !!((window.perfPrefs || {}).kentang || (window.perfPrefs || {}).hemat);

    // ---------- anggota ----------
    function members(b) {
        const out = [];
        (b.stationIds || []).forEach(id => { const o = stById(id); if (o) out.push({ kind: 'STATION', id, name: o.name, coords: o.coords, obj: o }); });
        (b.stopIds || []).forEach(id => { const o = stopById(id); if (o) out.push({ kind: 'STOP', id, name: o.name, coords: o.coords, obj: o }); });
        return out;
    }
    const buildingOf = (kind, id) => blds().find(b => (kind === 'STATION' ? (b.stationIds || []) : (b.stopIds || [])).includes(id));
    const upkeepOfNodes = (nodes) => nodes.reduce((a, n) => a + (n.kind === 'STATION' ? UP_ST : UP_STOP), 0);
    const costOfNodes = (nodes) => Math.round(nodes.reduce((a, n) => a + (n.kind === 'STATION' ? COST_ST + (n.obj.platforms || 2) * COST_PLAT : COST_STOP), 0));
    const iconOf = (n) => { try { return n.kind === 'STATION' ? getRailType(stationRailType(n.obj)).icon : '🚏'; } catch (e) { return n.kind === 'STATION' ? '🚆' : '🚏'; } };
    const asNode = (kind, id) => { const o = objOf(kind, id); return o ? { kind, id, name: o.name, coords: o.coords, obj: o } : null; };

    // stasiun yang terintegrasi dengan stasiun ini (satu kompleks + penghubung stasiun↔stasiun)
    function groupOf(stId) {
        const seen = new Set([stId]), q = [stId];
        while (q.length) {
            const id = q.shift(), s = stById(id); if (!s) continue;
            const nxt = [];
            if (s.complexId) stations().forEach(o => { if (o.complexId === s.complexId) nxt.push(o.id); });
            (gameState.connectors || []).forEach(c => {
                if (c.aKind === 'STATION' && c.bKind === 'STATION') { if (c.aId === id) nxt.push(c.bId); else if (c.bId === id) nxt.push(c.aId); }
            });
            nxt.forEach(n => { if (!seen.has(n) && stById(n)) { seen.add(n); q.push(n); } });
        }
        return [...seen].map(stById).filter(Boolean);
    }
    // titik (stasiun/halte) calon anggota di sekitar sebuah titik: yang terintegrasi + yang berdempetan, belum punya gedung
    function clusterFor(kind, id) {
        const map_ = new Map();
        const add = (k, i) => { if (map_.has(nk(k, i)) || buildingOf(k, i)) return; const n = asNode(k, i); if (n) map_.set(nk(k, i), n); };
        const seed = asNode(kind, id); if (!seed) return [];
        add(kind, id);
        if (kind === 'STATION') groupOf(id).forEach(s => add('STATION', s.id));
        (gameState.connectors || []).forEach(c => {   // halte yang tersambung penghubung ke stasiun-stasiun itu
            const A = (c.aKind || 'STOP') + ':' + (c.aId || c.aStopId), B = (c.bKind || 'STOP') + ':' + (c.bId || c.bStopId);
            if (A.startsWith('STOP:') && map_.has(B)) add('STOP', A.slice(5));
            if (B.startsWith('STOP:') && map_.has(A)) add('STOP', B.slice(5));
        });
        stations().forEach(s => { if (dist(seed.coords, s.coords) <= ADJ_M) { add('STATION', s.id); groupOf(s.id).forEach(g => add('STATION', g.id)); } });
        stopsL().forEach(s => { if (dist(seed.coords, s.coords) <= ADJ_M) add('STOP', s.id); });
        return [...map_.values()];
    }
    // titik yang bisa digabung ke gedung yang sudah ada
    function candidatesFor(b) {
        const mem = members(b), have = new Set(mem.map(m => nk(m.kind, m.id))), out = new Map();
        const add = (n) => { if (!n || have.has(nk(n.kind, n.id)) || buildingOf(n.kind, n.id) || out.has(nk(n.kind, n.id))) return; const d = Math.min(...mem.map(m => dist(m.coords, n.coords))); out.set(nk(n.kind, n.id), Object.assign({ d }, n)); };
        mem.forEach(m => { if (m.kind === 'STATION') groupOf(m.id).forEach(s => add(asNode('STATION', s.id))); });
        const key = (c, w) => (c[w + 'Kind'] || 'STOP') + ':' + (c[w + 'Id'] || c[w + 'StopId']);
        (gameState.connectors || []).forEach(c => {   // titik darat yang tersambung penghubung ke anggota gedung
            const A = key(c, 'a'), B = key(c, 'b');
            [[A, B], [B, A]].forEach(([x, y]) => { if (have.has(x) && /^(STOP|STATION):/.test(y)) { const i = y.indexOf(':'); add(asNode(y.slice(0, i), y.slice(i + 1))); } });
        });
        stations().forEach(s => { const n = asNode('STATION', s.id); if (mem.some(m => dist(m.coords, s.coords) <= ADJ_M + ADJ_PAD)) add(n); });
        stopsL().forEach(s => { const n = asNode('STOP', s.id); if (mem.some(m => dist(m.coords, s.coords) <= ADJ_M + ADJ_PAD)) add(n); });
        return [...out.values()].sort((a, b2) => a.d - b2.d);
    }
    function nearestBuilding(coords) {
        let best = null, bd = 1e9;
        blds().forEach(b => members(b).forEach(m => { const d = dist(m.coords, coords); if (d < bd) { bd = d; best = b; } }));
        return bd <= ADJ_M + ADJ_PAD ? { b: best, d: bd } : null;
    }

    // ---------- penghubung di dalam gedung dihapus ----------
    function absorbConnectors(b) {
        const keys = new Set(members(b).map(m => nk(m.kind, m.id)));
        const key = (c, w) => (c[w + 'Kind'] || 'STOP') + ':' + (c[w + 'Id'] || c[w + 'StopId']);
        const kill = (gameState.connectors || []).filter(c => keys.has(key(c, 'a')) && keys.has(key(c, 'b')));
        if (!kill.length) return { n: 0, refund: 0 };
        const refund = kill.reduce((a, c) => a + Math.round((c.cost || 0) * 0.4), 0);
        const ids = new Set(kill.map(c => c.id));
        gameState.connectors = gameState.connectors.filter(c => !ids.has(c.id));
        gameState.money += refund; b.absorbed = (b.absorbed || 0) + kill.length;
        try { redrawConnectors(); } catch (e) { }
        try { updateHUD(); } catch (e) { }
        return { n: kill.length, refund };
    }
    // tidak bisa membuat penghubung di antara dua titik dalam satu gedung
    if (typeof handleConnectorPickNode === 'function') {
        const _h = handleConnectorPickNode;
        handleConnectorPickNode = function (kind, id, side) {
            try {
                if (connState) {
                    const b1 = buildingOf(connState.aKind, connState.aId), b2 = buildingOf(kind, id);
                    if (b1 && b2 && b1 === b2) { showToast('Titik ini satu gedung: penumpang sudah bebas berpindah tanpa penghubung.'); return true; }
                }
            } catch (e) { }
            return _h.apply(this, arguments);
        };
    }

    // ---------- transit bebas di dalam gedung + pencatatan arus ----------
    const lineCount = (kind, id) => kind === 'STATION'
        ? (gameState.trainLines || []).filter(l => (l.nodes || []).some(n => n.type === 'STATION' && n.stationId === id)).length
        : (gameState.routes || []).filter(r => (r.nodes || []).some(n => n.type === 'STOP' && n.stopId === id)).length;
    function dayRoll(b) {
        if (b.flowDay !== gameState.day) { Object.values(b.flows || {}).forEach(f => { f.t = 0; }); b.flowDay = gameState.day; b.today = 0; }
    }
    function record(b, from, to, n) {
        b.flows = b.flows || {}; dayRoll(b);
        const k = nk(from.kind, from.id) + '>' + nk(to.kind, to.id);
        const f = b.flows[k] || (b.flows[k] = { fk: from.kind, fi: from.id, tk: to.kind, ti: to.id, n: 0, t: 0 });
        f.n += n; f.t += n; b.total = (b.total || 0) + n; b.today = (b.today || 0) + n;
    }
    function bldTransfer(kind, id, alighted, src) {
        const b = buildingOf(kind, id); if (!b || !(alighted > 0)) return;
        const all = members(b), me = all.find(m => m.kind === kind && m.id === id); if (!me) return;
        const others = all.filter(m => m !== me); if (!others.length) return;
        const W = others.map(o => 1 + lineCount(o.kind, o.id)), sumW = W.reduce((a, x) => a + x, 0);
        const S = Math.min(0.7, 0.28 + 0.06 * others.length);   // sebagian besar penumpang yang turun berpindah di dalam gedung
        others.forEach((to, i) => {
            const same = me.kind === to.kind, boost = (typeof integBoost === 'function') ? integBoost(same) : 1;
            let n = Math.floor(alighted * Math.min(0.95, S * W[i] / sumW * boost) + Math.random()); if (n <= 0) return;
            window._integSrc = src;
            const tag = (typeof integTag === 'function') ? integTag(same) : null;
            const end = connNode(to.kind, to.id, 'main'); if (!end) return;
            n = connDeliver(end, n, tag); if (n <= 0) return;
            record(b, me, to, n);
            try { gameState.financeToday.walkingTransitPaxToday = (gameState.financeToday.walkingTransitPaxToday || 0) + n; } catch (e) { }
            try { if (paxFxVisible(me.coords) || paxFxVisible(to.coords)) runPaxWalker(me.coords, to.coords, '#38bdf8', Math.min(4, n), 150); } catch (e) { }
        });
    }
    const isMem = (b, e) => !!e && (e.kind === 'STATION' || e.kind === 'STOP') && (e.kind === 'STATION' ? (b.stationIds || []) : (b.stopIds || [])).includes(e.id);
    // Penghubung dari titik luar ke SALAH SATU anggota gedung = tersambung ke SEMUA titik di dalam gedung (hanya darat)
    function bldExternal(kind, id, alighted, src) {
        const me = asNode(kind, id), b = buildingOf(kind, id); if (!me || !b) return;
        (gameState.connectors || []).forEach(c => {
            const A = connEnd(c, 'a'), B = connEnd(c, 'b'); if (!A || !B) return;
            const aIn = isMem(b, A), bIn = isMem(b, B); if (aIn === bIn) return;
            const mIn = aIn ? A : B, ext = aIn ? B : A;
            if ((mIn.kind === kind && mIn.id === id) || (ext.kind !== 'STATION' && ext.kind !== 'STOP')) return;
            const t = CONNECTOR_TYPES[c.type], same = me.kind === ext.kind;
            const boost = (typeof integBoost === 'function') ? integBoost(same) : 1;
            let n = Math.floor(alighted * Math.min(0.95, t.share * boost * 0.8) + Math.random()); if (n <= 0) return;
            window._integSrc = src;
            n = connDeliver(ext, n, (typeof integTag === 'function') ? integTag(same) : null); if (n <= 0) return;
            const extN = asNode(ext.kind, ext.id); if (extN) record(b, me, extN, n);
            c.paxTotal = (c.paxTotal || 0) + n; c.lastTransferAt = Date.now();
            try { gameState.financeToday.walkingTransitPaxToday = (gameState.financeToday.walkingTransitPaxToday || 0) + n; } catch (e) { }
            try { if (paxFxVisible(me.coords) || paxFxVisible(ext.coords)) runPaxWalker(me.coords, ext.coords, c.type === 'ZEBRA' ? '#fde68a' : '#c4b5fd', Math.min(4, n), 150); } catch (e) { }
        });
    }
    if (typeof connDeliver === 'function') {
        const _cd = connDeliver;
        connDeliver = function (end, n, xf) {
            try {
                const src = window._cfrom;
                if (src && n > 0 && end && (end.kind === 'STATION' || end.kind === 'STOP')) {
                    const b = buildingOf(end.kind, end.id), sb = buildingOf(src.kind, src.id);
                    if (b && sb !== b) {   // pengunjung dari luar masuk lewat penghubung: menyebar ke semua titik gedung
                        const all = members(b), W = all.map(m => (m.kind === end.kind && m.id === end.id ? 2 : 1) + lineCount(m.kind, m.id)), sum = W.reduce((a, x) => a + x, 0);
                        let left = n, done = 0; const from = asNode(src.kind, src.id);
                        all.forEach((m, i) => {
                            const share = i === all.length - 1 ? left : Math.min(left, Math.round(n * W[i] / sum));
                            left -= share; if (share <= 0) return;
                            const got = _cd.call(this, (m.kind === end.kind && m.id === end.id) ? end : connNode(m.kind, m.id, 'main'), share, xf);
                            if (got > 0) { done += got; if (from) record(b, from, m, got); }
                        });
                        return done;
                    }
                }
            } catch (e) { console.warn('sebar gedung', e); }
            return _cd.apply(this, arguments);
        };
    }
    if (typeof connTransferFrom === 'function') {
        const _c = connTransferFrom;
        connTransferFrom = function (kind, id, alighted) {
            const src = window._integSrc; let r;
            window._cfrom = (kind === 'STATION' || kind === 'STOP') ? { kind, id } : null;
            try { r = _c.apply(this, arguments); } finally { window._cfrom = null; }
            try { if (kind === 'STATION' || kind === 'STOP') { bldTransfer(kind, id, alighted, src); bldExternal(kind, id, alighted, src); } } catch (e) { console.warn('transit gedung', e); }
            return r;
        };
    }

    // ---------- denah (kanvas -> lapisan gambar di peta) ----------
    const TYPES = [
        { k: 'kopi', e: '☕', n: 'Kedai Kopi', c: '#fde68a', o: [6, 23] }, { k: 'resto', e: '🍔', n: 'Resto Cepat Saji', c: '#fecaca', o: [8, 22] },
        { k: 'warung', e: '🍜', n: 'Warung Makan', c: '#fed7aa', o: [5, 21] }, { k: 'mart', e: '🛒', n: 'Minimarket 24 Jam', c: '#bbf7d0', o: [0, 24] },
        { k: 'apotek', e: '💊', n: 'Apotek', c: '#bae6fd', o: [7, 22] }, { k: 'atm', e: '🏧', n: 'Gerai ATM', c: '#ddd6fe', o: [0, 24] },
        { k: 'buku', e: '📚', n: 'Toko Buku', c: '#fbcfe8', o: [9, 21] }, { k: 'tiket', e: '🎫', n: 'Loket Tiket', c: '#a7f3d0', o: [5, 23] },
        { k: 'salon', e: '💈', n: 'Salon', c: '#f5d0fe', o: [9, 20] }, { k: 'gadget', e: '📱', n: 'Gadget', c: '#c7d2fe', o: [9, 21] },
        { k: 'roti', e: '🥐', n: 'Toko Roti', c: '#fef08a', o: [6, 21] }, { k: 'boba', e: '🧋', n: 'Boba', c: '#fbcfe8', o: [9, 22] },
        { k: 'fashion', e: '👕', n: 'Fashion', c: '#a5f3fc', o: [10, 21] }, { k: 'beauty', e: '💄', n: 'Kecantikan', c: '#fecdd3', o: [10, 21] }
    ];
    function rng(seed) { let s = seed >>> 0; return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
    const hashStr = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

    function footprint(b) {
        const mem = members(b); if (!mem.length) return null;
        let s = Math.min(...mem.map(m => m.coords[0])), n = Math.max(...mem.map(m => m.coords[0])), w = Math.min(...mem.map(m => m.coords[1])), e = Math.max(...mem.map(m => m.coords[1]));
        const mLat = 1 / 111320, mLng = 1 / (111320 * Math.cos(((s + n) / 2) * Math.PI / 180));
        const pad = 40; s -= pad * mLat; n += pad * mLat; w -= pad * mLng; e += pad * mLng;
        const minH = 90, minW = 120, hM = (n - s) / mLat, wM = (e - w) / mLng;
        if (hM < minH) { const d = (minH - hM) / 2 * mLat; s -= d; n += d; }
        if (wM < minW) { const d = (minW - wM) / 2 * mLng; w -= d; e += d; }
        return { s, n, w, e, wM: Math.max(wM, minW), hM: Math.max(hM, minH) };
    }
    function slotsFor(W, H) {   // petak tenant di sisi atas/bawah/kiri/kanan, diselang-seling agar penuh merata
        const m = 11, sh = 34, sw = 46, out = [], midX = W / 2, midY = H / 2;
        const top = [], bot = [], lef = [], rig = [];
        for (let x = m + 4; x + sw <= W - m - 4; x += sw + 3) { if (Math.abs(x + sw / 2 - midX) < 16) continue; top.push({ x, y: m + 3, w: sw, h: sh }); bot.push({ x, y: H - m - 3 - sh, w: sw, h: sh }); }
        for (let y = m + 3 + sh + 6; y + sw <= H - m - 3 - sh - 6; y += sw + 3) { if (Math.abs(y + sw / 2 - midY) < 16) continue; lef.push({ x: m + 3, y, w: sh, h: sw }); rig.push({ x: W - m - 3 - sh, y, w: sh, h: sw }); }
        const mx = Math.max(top.length, lef.length);
        for (let i = 0; i < mx; i++) [top, bot, lef, rig].forEach(a => { if (a[i]) out.push(a[i]); });
        return out;
    }
    function tenantCount(b, slots) { return Math.max(0, Math.min(slots, 2 + 2 * members(b).length + Math.floor(Math.sqrt((b.total || 0) / 30)))); }
    function waitingNow(b) {
        let t = 0;
        members(b).forEach(m => {
            if (m.kind === 'STATION') t += (m.obj.waitList || []).reduce((a, w) => a + w.count, 0);
            else t += (m.obj.waitingList || []).reduce((a, w) => a + w.count, 0);
        });
        return t;
    }
    function render(b) {
        const fp = footprint(b); if (!fp) return null;
        const big = lite() ? 384 : 640, ratio = fp.wM / fp.hM;
        let W = ratio >= 1 ? big : Math.round(big * ratio), H = ratio >= 1 ? Math.round(big / ratio) : big;
        W = Math.max(256, W); H = Math.max(200, H);
        const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d'); if (!g) return null;
        const px = (c) => ({ x: (c[1] - fp.w) / (fp.e - fp.w) * W, y: (fp.n - c[0]) / (fp.n - fp.s) * H });
        // dinding & lantai
        g.fillStyle = '#1e3a8a'; rr(g, 0, 0, W, H, 16); g.fill();
        g.fillStyle = '#e9eef5'; rr(g, 6, 6, W - 12, H - 12, 12); g.fill();
        g.strokeStyle = 'rgba(148,163,184,.35)'; g.lineWidth = 1;
        for (let x = 22; x < W - 8; x += 16) { g.beginPath(); g.moveTo(x, 8); g.lineTo(x, H - 8); g.stroke(); }
        for (let y = 22; y < H - 8; y += 16) { g.beginPath(); g.moveTo(8, y); g.lineTo(W - 8, y); g.stroke(); }
        // jalur pejalan: salib tengah + jalur ke tiap titik
        const mem = members(b), cx = W / 2, cy = H / 2, walk = [];
        g.lineCap = 'round'; g.lineJoin = 'round';
        const road = (x1, y1, x2, y2, w) => { g.strokeStyle = '#cbd5e1'; g.lineWidth = w + 4; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); g.strokeStyle = '#ffffff'; g.lineWidth = w; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); walk.push([x1, y1, x2, y2]); };
        road(20, cy, W - 20, cy, 14); road(cx, 20, cx, H - 20, 14);
        const pts = mem.map(m => px(m.coords));
        pts.forEach(p => road(Math.max(14, Math.min(W - 14, p.x)), Math.max(14, Math.min(H - 14, p.y)), cx, cy, 9));
        // tenant
        const slots = slotsFor(W, H), cnt = tenantCount(b, slots.length), r = rng(hashStr(b.id));
        const perm = TYPES.map((t, i) => i); for (let i = perm.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
        const hour = ((gameState.gameMinutes || 0) / 60) % 24; const info = { total: slots.length, filled: cnt, open: 0, types: {} };
        slots.forEach((s, i) => {
            if (i >= cnt) { g.setLineDash([4, 3]); g.strokeStyle = '#94a3b8'; g.lineWidth = 1; rr(g, s.x, s.y, s.w, s.h, 5); g.stroke(); g.setLineDash([]); g.fillStyle = '#94a3b8'; g.font = '600 7px system-ui,sans-serif'; g.textAlign = 'center'; g.fillText('DISEWAKAN', s.x + s.w / 2, s.y + s.h / 2 + 2); return; }
            const t = TYPES[perm[i % TYPES.length]]; const open = t.o[0] === 0 && t.o[1] === 24 ? true : (hour >= t.o[0] && hour < t.o[1]);
            if (open) info.open++; info.types[t.e] = (info.types[t.e] || 0) + 1;
            g.fillStyle = t.c; rr(g, s.x, s.y, s.w, s.h, 5); g.fill();
            g.strokeStyle = 'rgba(15,23,42,.45)'; g.lineWidth = 1.2; rr(g, s.x, s.y, s.w, s.h, 5); g.stroke();
            g.textAlign = 'center'; g.fillStyle = '#0f172a'; g.font = '15px system-ui,"Apple Color Emoji","Noto Color Emoji",sans-serif'; g.fillText(t.e, s.x + s.w / 2, s.y + s.h / 2 + 2);
            g.font = '700 7px system-ui,sans-serif'; g.fillText(t.n.length > 11 ? t.n.slice(0, 10) + '…' : t.n, s.x + s.w / 2, s.y + s.h - 4);
            if (!open) { g.save(); rr(g, s.x, s.y, s.w, s.h, 5); g.clip(); g.fillStyle = 'rgba(30,41,59,.55)'; g.fillRect(s.x, s.y, s.w, s.h); g.strokeStyle = 'rgba(226,232,240,.5)'; g.lineWidth = 2; for (let k = -s.h; k < s.w; k += 7) { g.beginPath(); g.moveTo(s.x + k, s.y + s.h); g.lineTo(s.x + k + s.h, s.y); g.stroke(); } g.restore(); }
        });
        b._tenInfo = info;
        // orang yang berlalu-lalang (dinamis, mengikuti jumlah penumpang menunggu)
        const crowd = Math.max(4, Math.min(lite() ? 14 : 44, Math.round(waitingNow(b) / 25)));
        const palette = ['#ef4444', '#2563eb', '#16a34a', '#f59e0b', '#9333ea', '#0d9488'];
        for (let i = 0; i < crowd; i++) { const sgm = walk[Math.floor(Math.random() * walk.length)], t = Math.random(); g.fillStyle = palette[i % palette.length]; g.beginPath(); g.arc(sgm[0] + (sgm[2] - sgm[0]) * t + (Math.random() - 0.5) * 8, sgm[1] + (sgm[3] - sgm[1]) * t + (Math.random() - 0.5) * 8, 2.4, 0, 6.3); g.fill(); }
        // titik anggota (stasiun / halte)
        mem.forEach((m, i) => {
            const p = pts[i], x = Math.max(16, Math.min(W - 16, p.x)), y = Math.max(16, Math.min(H - 16, p.y));
            g.fillStyle = m.kind === 'STATION' ? '#2563eb' : '#f59e0b'; g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.beginPath(); g.arc(x, y, 11, 0, 6.3); g.fill(); g.stroke();
            g.fillStyle = '#fff'; g.font = '12px system-ui,"Apple Color Emoji","Noto Color Emoji",sans-serif'; g.textAlign = 'center'; g.fillText(m.kind === 'STATION' ? '🚆' : '🚏', x, y + 4);
            const nm = m.name.length > 20 ? m.name.slice(0, 19) + '…' : m.name;
            g.font = '800 9px system-ui,sans-serif'; g.lineWidth = 3; g.strokeStyle = '#fff'; g.strokeText(nm, x, y + 23); g.fillStyle = '#0f172a'; g.fillText(nm, x, y + 23);
        });
        return { url: cv.toDataURL('image/png'), fp };
    }
    function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

    const IMG = {};   // id gedung -> {key}
    const sid = (b) => 'sbimg_' + b.id;
    function firstGameLayer(gl) { try { const f = gl.getStyle().layers.find(l => /^(lf|l|bg)\d/.test(l.id)); return f && f.id; } catch (e) { return undefined; } }
    function paintCover(b, force) {
        try {
            const gl = map && map._gl; if (!gl || !gl.getStyle()) return;
            const key = [b.reveal ? 1 : 0, Math.floor((gameState.gameMinutes || 0) / 30), members(b).map(m => m.id).join(), b.total ? Math.floor(Math.sqrt(b.total / 30)) : 0, Math.floor(Date.now() / (lite() ? 45000 : 15000))].join('|');
            const st = IMG[b.id];
            if (!force && st && st.key === key && gl.getSource(sid(b))) return;
            const out = render(b); if (!out) return;
            const f = out.fp, coords = [[f.w, f.n], [f.e, f.n], [f.e, f.s], [f.w, f.s]];
            const op = b.reveal ? 0.2 : 1;
            if (gl.getSource(sid(b))) { gl.getSource(sid(b)).updateImage({ url: out.url, coordinates: coords }); gl.setPaintProperty(sid(b), 'raster-opacity', op); }
            else {
                gl.addSource(sid(b), { type: 'image', url: out.url, coordinates: coords });
                gl.addLayer({ id: sid(b), type: 'raster', source: sid(b), paint: { 'raster-opacity': op, 'raster-fade-duration': 0 } }, firstGameLayer(gl));
            }
            IMG[b.id] = { key };
        } catch (e) { console.warn('denah gedung', e); }
    }
    function removeCover(b) {
        try { const gl = map && map._gl; if (gl) { if (gl.getLayer(sid(b))) gl.removeLayer(sid(b)); if (gl.getSource(sid(b))) gl.removeSource(sid(b)); } } catch (e) { }
        delete IMG[b.id];
    }
    function visibleNow(b) {
        try { if (map.getZoom() < 14.5) return false; const fp = footprint(b); return !!fp && map.getBounds().intersects([[fp.s, fp.w], [fp.n, fp.e]]); } catch (e) { return false; }
    }
    setInterval(() => { try { if (!map || !blds().length || document.hidden || (map._gl && map._gl.isMoving && map._gl.isMoving())) return; blds().forEach(b => { if (visibleNow(b)) paintCover(b, false); }); } catch (e) { } }, 3000);

    // ---------- gambar di peta ----------
    function drawBuilding(b) {
        try {
            clearLayers(b); if (!map) return;
            const fp = footprint(b); if (!fp) return;
            const g = L.layerGroup().addTo(map);
            const ring = [[fp.s, fp.w], [fp.s, fp.e], [fp.n, fp.e], [fp.n, fp.w], [fp.s, fp.w]];
            L.polyline(ring, { color: '#1d4ed8', weight: 4, opacity: 0.95, interactive: false }).addTo(g);
            L.polyline(ring, { color: '#93c5fd', weight: 2, opacity: 0.95, dashArray: '2, 5', interactive: false }).addTo(g);
            const cLat = (fp.s + fp.n) / 2, cLng = (fp.w + fp.e) / 2;
            const icon = L.divIcon({ className: '', html: `<div style="background:#1e3a8a;color:#fff;border:1.5px solid #93c5fd;border-radius:7px;padding:1px 6px;font-size:10px;font-weight:800;white-space:nowrap;transform:translate(-50%,-50%);box-shadow:0 1px 4px rgba(0,0,0,.5);">🏢 ${esc(b.name)}</div>`, iconSize: [0, 0] });
            const mk = L.marker([fp.n, cLng], { icon, zIndexOffset: 520 }).addTo(g);
            mk.on('click', (e) => {
                try { L.DomEvent.stopPropagation(e); } catch (x) { }
                try {
                    if (typeof connState !== 'undefined' && connState) {   // sedang memasang penghubung: gedung = tujuan, titik anggota terdekat jadi ujung
                        const a = connNode(connState.aKind, connState.aId, connState.aSide);
                        const mem = members(b).filter(m => !(a && a.kind === m.kind && a.id === m.id));
                        if (a && mem.length) {
                            mem.sort((p, q) => dist(a.coords, p.coords) - dist(a.coords, q.coords));
                            showToast(`🏢 Tujuan: gedung "${b.name}" (lewat ${mem[0].name}). Semua titik di dalam gedung ikut tersambung.`);
                            handleConnectorPickNode(mem[0].kind, mem[0].id, 'main'); return;
                        }
                    }
                } catch (x) { console.warn('pilih gedung', x); }
                window.sbOpen(b.id);
            });
            const eye = L.divIcon({ className: '', html: `<div style="background:#0f172a;color:#fff;border:1.5px solid #93c5fd;border-radius:50%;width:26px;height:26px;display:flex;align-items:center;justify-content:center;font-size:14px;transform:translate(-50%,-50%);box-shadow:0 1px 4px rgba(0,0,0,.5);">${b.reveal ? '🙈' : '👁️'}</div>`, iconSize: [0, 0] });
            const em = L.marker([fp.n, fp.e], { icon: eye, zIndexOffset: 525 }).addTo(g);
            em.on('click', (e) => { try { L.DomEvent.stopPropagation(e); } catch (x) { } window.sbToggleReveal(b.id); });
            b._layer = g;
            paintCover(b, true);
        } catch (e) { console.warn('gedung stasiun', e); }
    }
    function clearLayers(b) { if (b._layer) { try { map.removeLayer(b._layer); } catch (e) { } b._layer = null; } }
    function drawAll() { blds().forEach(drawBuilding); }
    try { if (map && map._gl && !window.__sbStyleHook) { window.__sbStyleHook = true; map._gl.on('style.load', () => { Object.keys(IMG).forEach(k => delete IMG[k]); setTimeout(drawAll, 300); }); } } catch (e) { }

    // ---------- aksi ----------
    function after(stKind, stId) {
        try { saveGameToLocalStorage(false); } catch (e) { }
        try { if (stKind === 'STATION' && stId && $('train-station-modal') && $('train-station-modal').style.display !== 'none') openTrainStationInspector(stId); } catch (e) { }
        try { if (gameState.inspectingStopId) refreshStopInspectorContent(); } catch (e) { }
        try { if ($('sb-modal') && $('sb-modal').style.display === 'flex') panel(); } catch (e) { }
    }
    function absorbToast(r, head) { showToast(`${head}${r.n ? ` ${r.n} penghubung (JPO/skybridge/dll) di dalam gedung dihapus, ${money(r.refund)} dikembalikan.` : ''}`); }
    window.sbBuild = function (kind, id) {
        if (typeof kind === 'string' && kind.indexOf('sta_') === 0) { id = kind; kind = 'STATION'; }   // kompatibel dengan pemanggilan lama sbBuild(stationId)
        const nodes = clusterFor(kind, id);
        if (nodes.length < 2 || !nodes.some(n => n.kind === 'STATION')) { showToast('Gedung butuh minimal 2 titik (stasiun/halte) yang terintegrasi atau berdempetan.'); return; }
        const name = (prompt('Nama gedung stasiun terintegrasi:', `Stasiun Terintegrasi ${((nodes.find(n => n.kind === 'STATION') || {}).name || '')}`) || '').trim();
        if (!name) return;
        const cost = costOfNodes(nodes);
        if (!spendInfra(cost)) return;
        const b = { id: 'sb_' + Date.now() + Math.floor(Math.random() * 999), name, stationIds: nodes.filter(n => n.kind === 'STATION').map(n => n.id), stopIds: nodes.filter(n => n.kind === 'STOP').map(n => n.id), cost, upkeep: upkeepOfNodes(nodes), day: gameState.day, reveal: false, flows: {}, total: 0, today: 0, flowDay: gameState.day };
        blds().push(b);
        const r = absorbConnectors(b); drawBuilding(b);
        absorbToast(r, `🏢 Gedung "${name}" dibangun (${money(cost)}), ${nodes.length} titik. +${Math.round(BOOST * 100)}% penumpang, perawatan ${money(b.upkeep)}/hari.`);
        after(kind, id);
    };
    window.sbJoin = function (bid, kind, id) {
        const b = blds().find(x => x.id === bid), n = asNode(kind, id); if (!b || !n) return;
        if (buildingOf(kind, id)) { showToast('Titik ini sudah tergabung di sebuah gedung.'); return; }
        const adds = [n]; if (kind === 'STATION') groupOf(id).forEach(s => { if (s.id !== id && !buildingOf('STATION', s.id)) adds.push(asNode('STATION', s.id)); });
        const cost = costOfNodes(adds); if (!spendInfra(cost)) return;
        adds.forEach(a => { (a.kind === 'STATION' ? b.stationIds : (b.stopIds = b.stopIds || [])).push(a.id); });
        b.cost += cost; b.upkeep = upkeepOfNodes(members(b));
        const r = absorbConnectors(b); IMG[b.id] = null; drawBuilding(b);
        absorbToast(r, `🏢 ${adds.map(a => a.name).join(', ')} digabung ke "${b.name}" (${money(cost)}).`);
        after(kind, id);
    };
    window.sbDemolish = function (id, stId) {
        const i = blds().findIndex(b => b.id === id); if (i < 0) return;
        if (!confirm('Bongkar gedung stasiun terintegrasi ini? Biaya pembangunan tidak dikembalikan dan penghubung yang sudah dihapus tidak kembali.')) return;
        clearLayers(blds()[i]); removeCover(blds()[i]); blds().splice(i, 1);
        showToast('🏚️ Gedung stasiun dibongkar.');
        try { closeModal('sb-modal'); } catch (e) { }
        after('STATION', stId);
    };
    window.sbToggleReveal = function (id) {
        const b = blds().find(x => x.id === id); if (!b) return;
        b.reveal = !b.reveal; drawBuilding(b);
        showToast(b.reveal ? '🙈 Peta di bawah gedung ditampilkan kembali.' : '👁️ Gedung menutup peta di bawahnya.');
        try { saveGameToLocalStorage(false); } catch (e) { }
        if ($('sb-modal') && $('sb-modal').style.display === 'flex') panel();
    };
    window.sbRename = function (id) {
        const b = blds().find(x => x.id === id); if (!b) return;
        const nm = (prompt('Nama gedung:', b.name) || '').trim(); if (!nm) return;
        b.name = nm; drawBuilding(b); panel();
    };
    window.sbLocate = function (id) {
        const b = blds().find(x => x.id === id), fp = b && footprint(b); if (!fp) return;
        try { closeModal('sb-modal'); } catch (e) { }
        try { map.setView([(fp.s + fp.n) / 2, (fp.w + fp.e) / 2], Math.max(map.getZoom(), 17), { animate: true }); } catch (e) { }
    };

    // ---------- panel gedung (klik gedung) ----------
    let panelId = null, panelTimer = 0;
    const css = document.createElement('style');
    css.textContent = `#sb-modal .modal-box{max-width:480px}
.sb-sec{font:800 12px system-ui;color:#38bdf8;margin:12px 0 4px}
.sb-grid{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.sb-stat{background:#131b2e;border:1px solid #334155;border-radius:8px;padding:6px 8px;font-size:11px;color:#cbd5e1}
.sb-stat b{display:block;font-size:14px;color:#e2e8f0}
.sb-row{display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:11px;color:#e2e8f0;padding:5px 0;border-bottom:1px solid #263247}
.sb-row .sb-n{white-space:nowrap;color:#7dd3fc;font-weight:700}
.sb-hint{font-size:10.5px;color:#94a3b8;line-height:1.45;margin:3px 0}
.sb-btns{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}.sb-btns button{flex:1 1 130px;font-size:11px;padding:6px}
.sb-chip{display:inline-block;background:#0f172a;border:1px solid #334155;border-radius:9px;padding:1px 7px;font-size:10.5px;margin:2px 3px 2px 0;color:#cbd5e1}`;
    document.head.appendChild(css);
    function ensurePanel() {
        if ($('sb-modal')) return;
        const d = document.createElement('div'); d.id = 'sb-modal'; d.className = 'modal-overlay';
        d.innerHTML = `<div class="modal-box"><div class="modal-header"><strong id="sb-title" style="font-size:13.5px;color:#93c5fd;">🏢 Gedung</strong><button class="secondary" style="padding:3px 8px;" onclick="closeModal('sb-modal')">✕</button></div><div id="sb-body" style="max-height:74vh;overflow-y:auto;padding:2px 2px 8px;"></div></div>`;
        document.body.appendChild(d);
        d.addEventListener('click', e => { if (e.target === d) closeModal('sb-modal'); });
    }
    const nm = (kind, id) => { const o = objOf(kind, id); return o ? o.name : '(sudah dihapus)'; };
    const ic = (kind) => kind === 'STATION' ? '🚆' : '🚏';
    function extConns(b) {
        const out = [];
        (gameState.connectors || []).forEach(c => {
            const A = connEnd(c, 'a'), B = connEnd(c, 'b'); if (!A || !B) return;
            const aIn = isMem(b, A), bIn = isMem(b, B); if (aIn === bIn) return;
            const m = aIn ? A : B, e = aIn ? B : A, t = CONNECTOR_TYPES[c.type];
            out.push({ icon: t.icon, ext: e.name, mem: m.name, m: Math.round(dist(A.coords, B.coords)), pax: c.paxTotal || 0 });
        });
        return out;
    }
    function panel() {
        const b = blds().find(x => x.id === panelId), body = $('sb-body'); if (!b || !body) return;
        dayRoll(b);
        const keepTop = body.scrollTop, mem = members(b), flows = Object.values(b.flows || {}).filter(f => objOf(f.fk, f.fi) && objOf(f.tk, f.ti));
        const top = flows.slice().sort((a, c) => (c.t - a.t) || (c.n - a.n)).slice(0, 12);
        const cand = candidatesFor(b), inf = b._tenInfo;
        $('sb-title').textContent = '🏢 ' + b.name;
        // ringkasan per titik: masuk/keluar
        const inn = {}, out = {}; flows.forEach(f => { out[nk(f.fk, f.fi)] = (out[nk(f.fk, f.fi)] || 0) + f.t; inn[nk(f.tk, f.ti)] = (inn[nk(f.tk, f.ti)] || 0) + f.t; });
        body.innerHTML = `
          <div class="sb-grid">
            <div class="sb-stat">Transit hari ini<b>${(b.today || 0).toLocaleString('id-ID')} pax</b></div>
            <div class="sb-stat">Total transit<b>${(b.total || 0).toLocaleString('id-ID')} pax</b></div>
            <div class="sb-stat">Titik terintegrasi<b>${mem.length} (${mem.filter(m => m.kind === 'STATION').length} stasiun, ${mem.filter(m => m.kind === 'STOP').length} halte)</b></div>
            <div class="sb-stat">Perawatan<b>${money(b.upkeep || 0)}/hari</b></div>
          </div>
          <div class="sb-btns">
            <button class="${b.reveal ? 'warning' : 'secondary'}" onclick="sbToggleReveal('${b.id}')">${b.reveal ? '🏢 Tutup peta dengan gedung' : '👁️ Tampilkan peta di bawah'}</button>
            <button class="secondary" onclick="sbLocate('${b.id}')">📍 Lihat di peta</button>
            <button class="secondary" onclick="sbRename('${b.id}')">✏️ Ganti nama</button>
          </div>
          <div class="sb-sec">🔀 Arus transit hari ini: dari titik mana → ke mana</div>
          ${top.length && top[0].t > 0 ? top.filter(f => f.t > 0).map(f => `<div class="sb-row"><span>${ic(f.fk)} ${esc(nm(f.fk, f.fi))} <span style="color:#64748b">→</span> ${ic(f.tk)} ${esc(nm(f.tk, f.ti))}</span><span class="sb-n">${f.t.toLocaleString('id-ID')}<span style="color:#64748b;font-weight:400"> / ${f.n.toLocaleString('id-ID')}</span></span></div>`).join('')
            : '<div class="sb-hint">Belum ada penumpang yang berpindah hari ini. Penumpang yang turun di salah satu titik akan berjalan bebas ke titik lain di dalam gedung.</div>'}
          <div class="sb-hint">Angka: hari ini / total sejak gedung berdiri.</div>
          <div class="sb-sec">📍 Titik dalam gedung</div>
          ${mem.map(m => `<div class="sb-row"><span>${iconOf(m)} <b>${esc(m.name)}</b> <span style="color:#64748b">• ${lineCount(m.kind, m.id)} ${m.kind === 'STATION' ? 'lini' : 'trayek'}</span></span><span class="sb-n" title="masuk dari titik lain / keluar ke titik lain hari ini">⬇${(inn[nk(m.kind, m.id)] || 0).toLocaleString('id-ID')} ⬆${(out[nk(m.kind, m.id)] || 0).toLocaleString('id-ID')}</span></div>`).join('')}
          <div class="sb-sec">🔗 Penghubung dari luar gedung</div>
          ${extConns(b).length ? extConns(b).map(x => `<div class="sb-row"><span>${x.icon} <b>${esc(x.ext)}</b> <span style="color:#64748b">→ ${esc(x.mem)} • ${x.m} m</span></span><span class="sb-n">${x.pax.toLocaleString('id-ID')} pnp</span></div>`).join('') + '<div class="sb-hint">Tersambung ke seluruh titik di dalam gedung. Pasang penghubung baru lewat menu Penghubung, lalu ketuk label gedung sebagai tujuan.</div>' : '<div class="sb-hint">Belum ada. Pasang penghubung dari halte/stasiun di luar, lalu ketuk label gedung (atau salah satu titik di dalamnya) sebagai tujuan: halte luar langsung tersambung ke semua titik di gedung.</div>'}
          <div class="sb-sec">🏪 Tenant ${inf ? `(${inf.filled}/${inf.total} terisi • ${inf.open} buka)` : ''}</div>
          <div class="sb-hint">Tenant bertambah mengikuti arus penumpang gedung dan tutup di luar jam operasional. ${inf ? Object.keys(inf.types).map(e => `<span class="sb-chip">${e} × ${inf.types[e]}</span>`).join('') : 'Perbesar peta untuk melihat denah gedung.'}</div>
          <div class="sb-sec">➕ Gabungkan ke bangunan</div>
          ${cand.length ? cand.map(c => `<div class="sb-row"><span>${iconOf(c)} <b>${esc(c.name)}</b> <span style="color:#64748b">• ${Math.round(c.d)} m</span></span><button class="success" style="font-size:10.5px;padding:3px 8px;" onclick="sbJoin('${b.id}','${c.kind}','${c.id}')">Gabungkan ${money(costOfNodes([c]))}</button></div>`).join('')
            : '<div class="sb-hint">Tidak ada stasiun/halte berdempetan (≤ ' + (ADJ_M + ADJ_PAD) + ' m, atau tersambung penghubung) yang belum bergabung. Titik yang berdempetan dengan gedung muncul di sini.</div>'}
          <div class="sb-hint">Efek gedung: +${Math.round(BOOST * 100)}% penumpang menunggu di stasiun anggota. Penghubung (JPO/skybridge/terowongan/zebra) di antara titik anggota otomatis dihapus karena penumpang bebas berpindah di dalam gedung${b.absorbed ? ` (${b.absorbed} sudah dihapus)` : ''}.</div>
          <div class="sb-btns"><button class="danger" onclick="sbDemolish('${b.id}','${(b.stationIds || [])[0] || ''}')">🏚️ Bongkar Gedung</button></div>`;
        body.scrollTop = keepTop;
    }
    window.sbOpen = function (id) {
        const b = blds().find(x => x.id === id); if (!b) return;
        ensurePanel(); panelId = id; panel(); paintCover(b, true); panel();
        $('sb-modal').style.display = 'flex';
        if (panelTimer) clearInterval(panelTimer);
        panelTimer = setInterval(() => { if (!$('sb-modal') || $('sb-modal').style.display !== 'flex') { clearInterval(panelTimer); panelTimer = 0; return; } panel(); }, 2500);
    };

    // ---------- kartu di inspektur stasiun & halte ----------
    function cardFor(kind, id) {
        const ex = buildingOf(kind, id);
        const wrap = (inner, bc) => `<div class="card" style="background:#0f172a; border-color:${bc || '#3b82f6'};">${inner}</div>`;
        const head = (t) => `<strong style="font-size:11px; color:#93c5fd;">${t}</strong>`;
        if (ex) {
            dayRoll(ex);
            const cand = candidatesFor(ex);
            return wrap(`${head('🏢 ' + esc(ex.name))}
                <div style="font-size:10px; color:#cbd5e1; margin-top:3px;">${members(ex).length} titik terintegrasi • transit hari ini <b>${(ex.today || 0).toLocaleString('id-ID')}</b> pax • +${Math.round(BOOST * 100)}% penumpang • perawatan ${money(ex.upkeep || 0)}/hari<br><span style="color:#94a3b8">Penumpang bebas berpindah di dalam gedung (tanpa penghubung).</span></div>
                <div style="display:flex; gap:5px; margin-top:6px;"><button class="success" style="flex:1; font-size:10px;" onclick="sbOpen('${ex.id}')">🏢 Buka Panel Gedung</button>
                ${cand.length ? `<button class="secondary" style="flex:1; font-size:10px;" onclick="sbOpen('${ex.id}')">➕ Gabungkan titik berdempetan (${cand.length})</button>` : ''}</div>`);
        }
        const near = nearestBuilding((objOf(kind, id) || {}).coords || [0, 0]);
        const cl = clusterFor(kind, id);
        let h = '';
        if (near) {
            const n = asNode(kind, id);
            h += wrap(`${head('🏢 Gabungkan ke bangunan')}
                <div style="font-size:10px; color:#94a3b8; margin-top:3px;">Berdempetan (${Math.round(near.d)} m) dengan gedung <b>${esc(near.b.name)}</b>. Digabung = bebas berpindah di dalam gedung.</div>
                <button class="success" style="width:100%; margin-top:6px; font-size:11px;" onclick="sbJoin('${near.b.id}','${kind}','${id}')">🏢 Gabungkan ke "${esc(near.b.name)}" — ${money(costOfNodes(kind === 'STATION' ? [n].concat(groupOf(id).filter(s => s.id !== id && !buildingOf('STATION', s.id)).map(s => asNode('STATION', s.id))) : [n]))}</button>`);
        } else if (cl.length >= 2 && cl.some(n => n.kind === 'STATION')) {
            h += wrap(`${head(`🏢 Gedung Stasiun Terintegrasi (${cl.length} titik)`)}
                <div style="font-size:10px; color:#94a3b8; margin-top:3px;">${cl.map(n => `${iconOf(n)} ${esc(n.name)}`).join(' • ')}<br>Satu gedung untuk semua titik ini: penghubung di dalamnya dihapus, penumpang bebas berpindah, +${Math.round(BOOST * 100)}% penumpang menunggu, perawatan ${money(upkeepOfNodes(cl))}/hari, plus denah tenant yang menutup peta.</div>
                <button class="success" style="width:100%; margin-top:6px; font-size:11px;" onclick="sbBuild('${kind}','${id}')">🏗️ Bangun Gedung Terintegrasi — ${money(costOfNodes(cl))}</button>`);
        } else if (kind === 'STATION') {
            h += wrap(`${head('🏢 Gedung Stasiun Terintegrasi')}
                <div style="font-size:10px; color:#94a3b8; margin-top:3px;">Belum bisa dibangun: butuh minimal <b>2 titik</b> yang <b>berdempetan (≤ ${ADJ_M} m)</b> atau terintegrasi (satu kompleks / dihubungkan penghubung).</div>`, '#475569');
        }
        return h;
    }
    const _insp = openTrainStationInspector;
    openTrainStationInspector = function (stationId) {
        const r = _insp.apply(this, arguments);
        try { const box = $('tstation-lines-and-transit-box'); if (box) box.insertAdjacentHTML('beforeend', cardFor('STATION', stationId)); } catch (e) { console.warn('kartu gedung', e); }
        return r;
    };
    if (typeof refreshStopInspectorContent === 'function') {
        const _rs = refreshStopInspectorContent;
        refreshStopInspectorContent = function () {
            const r = _rs.apply(this, arguments);
            try {
                const sid_ = gameState.inspectingStopId, anchor = $('stop-connectors-box'); if (!sid_ || !anchor) return r;
                let box = $('sb-stop-box');
                if (!box) { box = document.createElement('div'); box.id = 'sb-stop-box'; box.style.marginBottom = '10px'; anchor.parentNode.insertBefore(box, anchor.nextSibling); }
                box.innerHTML = cardFor('STOP', sid_);
            } catch (e) { console.warn('kartu gedung halte', e); }
            return r;
        };
    }


    // ---------- titik baru yang berdempetan dengan gedung otomatis bergabung (tanpa menimpa yang lama) ----------
    function autoJoin(kind, o) {
        try {
            if (!o || buildingOf(kind, o.id)) return;
            const hit = nearestBuilding(o.coords); if (!hit) return;
            const b = hit.b; (kind === 'STATION' ? b.stationIds : (b.stopIds = b.stopIds || [])).push(o.id);
            b.upkeep = upkeepOfNodes(members(b)); b.cost += 0;
            const r = absorbConnectors(b); IMG[b.id] = null; drawBuilding(b);
            absorbToast(r, `🏢 ${o.name} otomatis bergabung ke "${b.name}" (berdempetan ${Math.round(hit.d)} m).`);
        } catch (e) { console.warn('auto gabung gedung', e); }
    }
    if (typeof registerOrGetTrainStation === 'function') {
        const _r = registerOrGetTrainStation;
        registerOrGetTrainStation = function (data) {
            const had = new Set((gameState.trainStations || []).map(s => s.id)), o = _r.apply(this, arguments);
            if (o && !had.has(o.id) && !(data && data.id)) autoJoin('STATION', o);
            return o;
        };
    }
    if (typeof createOrRegisterStop === 'function') {
        const _s = createOrRegisterStop;
        createOrRegisterStop = function (data) {
            const had = new Set((gameState.stops || []).map(s => s.id)), o = _s.apply(this, arguments);
            if (o && !had.has(o.id) && !(data && data.id)) autoJoin('STOP', o);
            return o;
        };
    }

    // ---------- efek penumpang ----------
    const _spawn = spawnTrainStationPassengers;
    spawnTrainStationPassengers = function (dm) {
        const list = blds();
        if (!list.length) return _spawn.apply(this, arguments);
        const ids = new Set(); list.forEach(b => (b.stationIds || []).forEach(i => ids.add(i)));
        const sum = (s) => (s.waitList || []).reduce((a, w) => a + w.count, 0);
        const before = new Map(); ids.forEach(id => { const s = stById(id); if (s) before.set(id, sum(s)); });
        const r = _spawn.apply(this, arguments);
        before.forEach((b0, id) => {
            const s = stById(id); if (!s || !s.waitList || !s.waitList.length) return;
            const extra = Math.round((sum(s) - b0) * BOOST);
            if (extra > 0 && sum(s) < 2500) s.waitList.reduce((m, x) => x.count > m.count ? x : m).count += extra;
        });
        return r;
    };

    // ---------- perawatan harian, simpan, muat ----------
    window.stationBuildingsDailyUpkeep = () => blds().reduce((a, b) => a + (b.upkeep || 0), 0);
    window.serializeStationBuildings = () => blds().map(b => ({
        id: b.id, name: b.name, stationIds: b.stationIds.slice(), stopIds: (b.stopIds || []).slice(), cost: b.cost, upkeep: b.upkeep, day: b.day,
        reveal: !!b.reveal, total: b.total || 0, today: b.today || 0, flowDay: b.flowDay, absorbed: b.absorbed || 0,
        flows: Object.values(b.flows || {}).filter(f => f.n > 0).map(f => [f.fk, f.fi, f.tk, f.ti, f.n, f.t])
    }));
    window.restoreStationBuildings = function (list) {
        blds().forEach(b => { clearLayers(b); removeCover(b); });
        gameState.stationBuildings = (list || []).map(o => {
            const b = { id: o.id, name: o.name, stationIds: (o.stationIds || []).slice(), stopIds: (o.stopIds || []).slice(), cost: o.cost || 0, upkeep: o.upkeep || 0, day: o.day, reveal: !!o.reveal, total: o.total || 0, today: o.today || 0, flowDay: o.flowDay, absorbed: o.absorbed || 0, flows: {} };
            (o.flows || []).forEach(a => { b.flows[a[0] + ':' + a[1] + '>' + a[2] + ':' + a[3]] = { fk: a[0], fi: a[1], tk: a[2], ti: a[3], n: a[4], t: a[5] }; });
            return b;
        });
        setTimeout(() => {   // save lama: penghubung di dalam gedung dihapus sekali
            try {
                let n = 0, refund = 0; blds().forEach(b => { const r = absorbConnectors(b); n += r.n; refund += r.refund; });
                if (n) { showToast(`🏢 ${n} penghubung di dalam gedung terintegrasi dihapus (penumpang kini bebas berpindah di gedung). ${money(refund)} dikembalikan.`); try { saveGameToLocalStorage(false); } catch (e) { } }
            } catch (e) { console.warn('migrasi gedung', e); }
            try { if (!window.__sbStyleHook && map && map._gl) { window.__sbStyleHook = true; map._gl.on('style.load', () => { Object.keys(IMG).forEach(k => delete IMG[k]); setTimeout(drawAll, 300); }); } } catch (e) { }
            drawAll();
        }, 700);
    };
    window.resetStationBuildings = function () { blds().forEach(b => { clearLayers(b); removeCover(b); }); gameState.stationBuildings = []; };
})();
