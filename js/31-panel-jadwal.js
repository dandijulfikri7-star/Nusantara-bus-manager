/* ===== Fase 2z: Panel "Jadwal & Armada" seragam (bus, kereta, pesawat, kapal) =====
   Ringkas & interaktif: bar tepat/telat/kosong (ketuk untuk menyaring), Hari ini/Kemarin, ringkasan armada ideal + pool,
   tombol "＋ Cadangan" langsung ke dealer, rincian bisa dilipat. Status buka/tutup & filter diingat per rute. */
(function () {
    'use strict';
    const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const UI = (window._schedUI = window._schedUI || {});
    const hh = (abs) => { const m = Math.round(((abs % 1440) + 1440) % 1440); return String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
    const find = (kind, id) => kind === 'BUS' ? (gameState.routes || []).find(r => r.id === id)
        : kind === 'TRAIN' ? (gameState.trainLines || []).find(l => l.id === id)
        : ((gameState.airSea && gameState.airSea.routes) || []).find(r => r.id === id);
    function fleet(kind, e) {
        try {
            if (kind === 'BUS') {
                const i = window.reservePoolInfo ? reservePoolInfo(e) : { same: 0, cls: 0, loans: 0 }, have = (e.assignedBuses || []).length, ideal = e.requiredBuses || have;
                return { have, ideal, loans: i.loans, same: i.same, other: i.cls, unit: 'bus' };
            }
            if (kind === 'TRAIN') { const f = trainFleetPool(e); return { have: f.have, ideal: f.ideal, run: f.run, res: f.res, loans: f.loans, same: f.same, other: f.svc, unit: 'rangkaian' }; }
            const f = asFleetInfo(e); return { have: f.have, ideal: f.ideal, run: f.run, res: f.res, loans: f.loans, same: f.same, other: f.kind, unit: kind === 'AIR' ? 'pesawat' : 'kapal' };
        } catch (x) { return null; }
    }
    function html(kind, e) {
        const u = UI[e.id] = UI[e.id] || { d: 't', f: 'all', o: false };
        const cur = e.schedToday && e.schedToday.day === gameState.day ? e.schedToday : null;
        const t = (u.d === 'y' ? e.schedYest : cur) || { ok: 0, late: 0, empty: 0, lateMin: 0, rows: [] };
        const tot = t.ok + t.late + t.empty, pc = (n) => tot ? (n / tot * 100).toFixed(1) : 0;
        const chip = (k, lab, n, col) => `<button onclick="schedUI('${kind}','${e.id}','f','${k}')" style="flex:1;border:1px solid ${u.f === k ? col : '#334155'};background:${u.f === k ? col + '22' : '#131b2e'};color:#e2e8f0;border-radius:8px;padding:4px 2px;font-size:10px;cursor:pointer;line-height:1.25;">${lab}<b style="display:block;font-size:14px;color:${col};">${n}</b></button>`;
        const rows = (t.rows || []).filter(x => u.f === 'all' || (u.f === 'late' && x.st === 'late') || (u.f === 'empty' && x.st === 'empty')).slice(-12).reverse();
        const ter = (x) => kind === 'BUS' ? (x.term === 'T' ? 'titik putar' : 'titik awal') : (e.pattern === 'LOOP' ? '' : (x.term === 'T' ? 'ujung' : 'awal'));
        const rowHtml = (x) => `<div style="display:flex;justify-content:space-between;gap:6px;padding:2px 0;border-top:1px solid #1e293b;"><span>${hh(x.t)} <span style="color:#64748b;">${ter(x)}</span></span>${x.st === 'empty' ? '<b style="color:#f87171">kosong</b>' : `<b style="color:#fbbf24">telat ${x.late} mnt</b>`}</div>`;
        const f = fleet(kind, e), kurang = f ? Math.max(0, f.ideal - f.have) : 0;
        const bar = tot ? `<div style="display:flex;height:7px;border-radius:5px;overflow:hidden;background:#1e293b;margin:7px 0 6px;"><div style="width:${pc(t.ok)}%;background:#22c55e"></div><div style="width:${pc(t.late)}%;background:#f59e0b"></div><div style="width:${pc(t.empty)}%;background:#ef4444"></div></div>` : `<div style="height:7px;border-radius:5px;background:#1e293b;margin:7px 0 6px;"></div>`;
        const hint = t.empty ? 'Kosong = tak ada armada siap saat jam itu. Tambah cadangan agar terisi.' : (t.late ? 'Telat kecil: armada tiba terlambat lalu berangkat di slot berikutnya.' : (tot ? 'Semua jadwal terpenuhi 👍' : 'Jadwal mulai terhitung saat jam operasional.'));
        return `<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
            <strong style="font-size:11.5px;color:#fbbf24;">🕒 Jadwal</strong>
            <div style="display:flex;gap:3px;font-size:10px;">
              <button onclick="schedUI('${kind}','${e.id}','d','t')" style="padding:2px 8px;border-radius:12px;border:1px solid #334155;background:${u.d === 't' ? '#334155' : 'transparent'};color:#e2e8f0;cursor:pointer;">Hari ini</button>
              <button onclick="schedUI('${kind}','${e.id}','d','y')" style="padding:2px 8px;border-radius:12px;border:1px solid #334155;background:${u.d === 'y' ? '#334155' : 'transparent'};color:#e2e8f0;cursor:pointer;">Kemarin</button></div></div>
          ${bar}
          <div style="display:flex;gap:5px;">${chip('all', 'Semua', tot, '#38bdf8')}${chip('late', 'Telat', t.late, '#f59e0b')}${chip('empty', 'Kosong', t.empty, '#ef4444')}</div>
          ${f ? `<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:8px;font-size:10.5px;color:#cbd5e1;">
              <div style="line-height:1.4;">Armada <b style="color:${kurang ? '#fbbf24' : '#4ade80'}">${f.have}/${f.ideal}</b> ideal${f.run != null ? ` <span style="color:#64748b;">(${f.run} jalan + ${f.res} cadangan)</span>` : ''}${f.loans ? ` • ${f.loans} pinjaman` : ''}<br><span style="color:#94a3b8;">📦 Pool: ${f.same} model sama • ${f.other} sejenis</span></div>
              <button onclick="schedUI('${kind}','${e.id}','buy')" style="flex-shrink:0;padding:5px 9px;border-radius:8px;border:1px solid ${kurang || t.empty ? '#f59e0b' : '#334155'};background:${kurang || t.empty ? '#f59e0b22' : '#131b2e'};color:#fde68a;font-size:10.5px;cursor:pointer;">＋ Cadangan</button></div>` : ''}
          <div onclick="schedUI('${kind}','${e.id}','o')" style="margin-top:7px;font-size:10px;color:#94a3b8;cursor:pointer;user-select:none;">${u.o ? '▾' : '▸'} Rincian ${rows.length ? `(${rows.length})` : ''}</div>
          ${u.o ? `<div style="font-size:10.5px;color:#cbd5e1;margin-top:3px;">${rows.length ? rows.map(rowHtml).join('') : '<div style="color:#64748b;">Tidak ada.</div>'}<div style="font-size:9.5px;color:#64748b;margin-top:4px;line-height:1.4;">${hint}${kind === 'TRAIN' ? ' Sinyal & petak tetap berlaku.' : ''}</div></div>` : ''}`;
    }
    window.schedUI = function (kind, id, act, val) {
        const e = find(kind, id); if (!e) return;
        const u = UI[id] = UI[id] || { d: 't', f: 'all', o: false };
        if (act === 'd') u.d = val; else if (act === 'f') { u.f = u.f === val && val !== 'all' ? 'all' : val; u.o = true; } else if (act === 'o') u.o = !u.o;
        else if (act === 'buy') {
            document.querySelectorAll('.modal-overlay').forEach(m => { if (m.style.display === 'flex' || m.style.display === 'block') m.style.display = 'none'; });
            if (kind === 'AIR' || kind === 'SEA') { openAirSeaModal('FLEET'); return; }
            try { switchTab('garage'); gameState.catalogFilter = kind === 'TRAIN' ? 'TRAIN' : 'BUS_ALL'; renderBusCatalog(); } catch (x) { }
            showToast('📦 Pilih "Pool Cadangan" di dealer untuk membeli armada cadangan.');
            return;
        }
        const box = document.getElementById('sched-box'); if (box) box.innerHTML = html(kind, e);
    };
    function mount(kind, e, place) {
        const old = document.getElementById('sched-box'); if (old) old.remove();
        const box = document.createElement('div'); box.id = 'sched-box'; box.className = 'card';
        box.style.cssText = 'background:#0f172a;border:1px solid #334155;border-left:3px solid #f59e0b;border-radius:10px;margin:8px 0;padding:9px 10px;';
        box.innerHTML = html(kind, e); place(box);
    }
    // bus
    const _oe = openRouteEditor;
    openRouteEditor = function (id) { const r = _oe.apply(this, arguments); try { const e = find('BUS', id), a = document.getElementById('pp-turn-box') || document.getElementById('edit-route-nodes-list'); if (e && a) mount('BUS', e, b => a.parentNode.insertBefore(b, a.nextSibling)); } catch (x) { console.warn('panel jadwal bus', x); } return r; };
    // kereta
    const _ot = openTrainLineDetailModal;
    openTrainLineDetailModal = function (id) {
        const r = _ot.apply(this, arguments);
        try { const e = find('TRAIN', id), body = document.getElementById('lini-modal-body'); if (e && body) mount('TRAIN', e, b => { const sv = body.querySelector('button[onclick^="saveTrainLineEditsFromInfoRute("]'); if (sv && sv.parentNode) sv.parentNode.insertBefore(b, sv); else body.appendChild(b); }); } catch (x) { console.warn('panel jadwal kereta', x); }
        return r;
    };
    // pesawat / kapal
    const _oa = window.openAirSeaRouteInfo;
    if (_oa) window.openAirSeaRouteInfo = function (id) {
        const r = _oa.apply(this, arguments);
        try { const e = find('AIR', id), body = document.getElementById('lini-modal-body'); if (e && body) mount(e.kind, e, b => { const c = body.firstElementChild; if (c && c.nextSibling) body.insertBefore(b, c.nextSibling); else body.appendChild(b); }); } catch (x) { console.warn('panel jadwal udara-laut', x); }
        return r;
    };
    // badge ringkas di daftar rute (bus) tetap lewat schedBadge
})();
