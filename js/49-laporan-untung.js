/* ===========================================================================
   Fase 2aw — Laporan untung per trayek (hari ini / kemarin / 7 hari / 30 hari / pilih hari)
   + kartu "Laba Kemarin" di tab Keuangan.
   Setiap pergantian hari, rapor tiap trayek disimpan ke gameState.profitHistory (30 hari terakhir, ikut tersimpan di save).
   =========================================================================== */
(function (g) {
    'use strict';
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const rp = (n) => 'Rp ' + Math.abs(Math.round(n)).toLocaleString('id-ID');
    const sg = (n) => (n >= 0 ? '+' : '-') + rp(n);
    const col = (n) => n >= 0 ? '#4ade80' : '#f87171';
    const MODE = { BUS: '🚌', KERETA: '🚆', KAPAL: '🚢', PESAWAT: '✈️' };
    const KEEP = 30;

    function finOf(ft) {
        ft = ft || {};
        const inc = (ft.ticketRev || 0) + (ft.subsidyTicketRev || 0) + (ft.dailyGrantRev || 0) + (ft.slotRev || 0);
        const opex = (ft.fuelExpense || 0) + (ft.maintExpense || 0) + (ft.serviceExpense || 0);
        return { inc, fuel: ft.fuelExpense || 0, maint: ft.maintExpense || 0, service: ft.serviceExpense || 0, infra: ft.infraExpense || 0, grant: ft.dailyGrantRev || 0, sub: ft.subsidyTicketRev || 0, tix: ft.ticketRev || 0, opNet: inc - opex, net: inc - opex - (ft.infraExpense || 0) };
    }

    // dipanggil game sesaat sebelum hari berganti (financeToday masih berisi hari yang baru selesai)
    g.ntSnapshotDay = function () {
        const rows = getAllRouteFinancialRows().map(x => [x.mode, x.id, x.name, x.sign, x.color, x.typeLabel, x.pax, Math.round(x.rev), Math.round(x.fuel), Math.round(x.maint || 0), Math.round(x.integ || 0), Math.round(x.net)]);
        const h = gameState.profitHistory = gameState.profitHistory || [];
        const day = gameState.day;
        const i = h.findIndex(d => d.day === day); if (i >= 0) h.splice(i, 1);
        h.push({ day, fin: finOf(gameState.financeToday), rows });
        while (h.length > KEEP) h.shift();
    };

    const st = { p: 'today', pick: null, mode: 'ALL' };

    function rowsFor() {
        const hist = gameState.profitHistory || [];
        let label = '', days = 0, list = [];
        const fromRows = (arr) => arr.map(r => ({ mode: r[0], id: r[1], name: r[2], sign: r[3], color: r[4], typeLabel: r[5], pax: r[6], rev: r[7], fuel: r[8], maint: r[9], integ: r[10], net: r[11] }));
        if (st.p === 'today') {
            label = 'Hari ini (berjalan, hari ke-' + gameState.day + ')';
            list = getAllRouteFinancialRows().map(x => ({ mode: x.mode, id: x.id, name: x.name, sign: x.sign, color: x.color, typeLabel: x.typeLabel, pax: x.pax, rev: x.rev, fuel: x.fuel, maint: x.maint || 0, integ: x.integ || 0, net: x.net })); days = 1;
        } else {
            let sel = [];
            if (st.p === 'yday') sel = hist.filter(d => d.day === gameState.day - 1);
            else if (st.p === 'pick') sel = hist.filter(d => d.day === st.pick);
            else if (st.p === '7') sel = hist.filter(d => d.day >= gameState.day - 7);
            else sel = hist.slice();
            label = st.p === 'yday' ? 'Kemarin (hari ke-' + (gameState.day - 1) + ')' : st.p === 'pick' ? 'Hari ke-' + st.pick : st.p === '7' ? '7 hari terakhir' : '30 hari terakhir';
            days = sel.length;
            const m = new Map();
            sel.forEach(d => fromRows(d.rows).forEach(r => {
                const o = m.get(r.mode + r.id);
                if (!o) m.set(r.mode + r.id, Object.assign({}, r));
                else { o.pax += r.pax; o.rev += r.rev; o.fuel += r.fuel; o.maint += r.maint; o.integ += r.integ; o.net += r.net; o.name = r.name; o.sign = r.sign; }
            }));
            list = [...m.values()];
        }
        if (st.mode !== 'ALL') list = list.filter(x => x.mode === st.mode);
        return { label, days, list: list.sort((a, b) => b.net - a.net) };
    }

    function card(x, i, tag) {
        return `<div style="background:#0f172a;border:1px solid #334155;border-left:4px solid ${esc(x.color)};border-radius:8px;padding:6px 9px;">
            <div style="display:flex;justify-content:space-between;gap:6px;align-items:center;">
                <strong style="font-size:11px;color:#f8fafc;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${tag || ''}${MODE[x.mode] || ''} [${esc(x.sign)}] ${esc(x.name)}</strong>
                <b style="font-size:12px;color:${col(x.net)};white-space:nowrap;">${sg(x.net)}</b></div>
            <div style="font-size:9.5px;color:#94a3b8;margin-top:2px;">👥 ${Math.round(x.pax).toLocaleString('id-ID')} • 🎫 +${rp(x.rev)} • ⛽ -${rp(x.fuel)} • 🛠️ -${rp(x.maint)}</div></div>`;
    }

    function render() {
        const el = document.getElementById('tab-untung'); if (!el) return;
        const hist = gameState.profitHistory || [];
        const r = rowsFor(), L = r.list;
        const pill = (k, t) => `<span class="pill ${st.p === k ? 'active' : ''}" onclick="Untung.p('${k}')">${t}</span>`;
        const mpill = (k, t) => `<span class="pill ${st.mode === k ? 'active' : ''}" onclick="Untung.m('${k}')">${t}</span>`;
        const tot = L.reduce((a, x) => { a.rev += x.rev; a.net += x.net; a.pax += x.pax; return a; }, { rev: 0, net: 0, pax: 0 });
        const top = L.filter(x => x.net > 0).slice(0, 5), bot = L.slice().reverse().filter(x => x.net < 0).slice(0, 5);
        const days = hist.map(d => d.day).sort((a, b) => b - a);
        let body;
        if (!L.length) body = `<p style="font-size:11px;color:#94a3b8;text-align:center;padding:14px;">${st.p === 'today' ? 'Belum ada trayek.' : 'Belum ada catatan untuk periode ini. Catatan per trayek mulai tersimpan sejak pergantian hari berikutnya.'}</p>`;
        else body = `
            <div class="card" style="padding:8px;border-color:${col(tot.net)};">
                <div style="font-size:10px;color:#94a3b8;">${esc(r.label)}${r.days > 1 ? ' • ' + r.days + ' hari' : ''}</div>
                <div style="font-size:15px;font-weight:800;color:${col(tot.net)};">${sg(tot.net)}</div>
                <div style="font-size:10px;color:#94a3b8;">Tiket ${rp(tot.rev)} • ${Math.round(tot.pax).toLocaleString('id-ID')} penumpang • ${L.length} trayek</div></div>
            <div style="font-size:11px;font-weight:700;color:#4ade80;margin:8px 0 4px;">🏆 Paling untung</div>
            <div style="display:flex;flex-direction:column;gap:4px;">${top.length ? top.map((x, i) => card(x, i, '#' + (i + 1) + ' ')).join('') : '<span style="font-size:10px;color:#64748b;">Belum ada yang untung.</span>'}</div>
            <div style="font-size:11px;font-weight:700;color:#f87171;margin:10px 0 4px;">⚠️ Paling rugi</div>
            <div style="display:flex;flex-direction:column;gap:4px;">${bot.length ? bot.map((x, i) => card(x, i, '')).join('') : '<span style="font-size:10px;color:#64748b;">Tidak ada yang rugi 🎉</span>'}</div>
            <details style="margin-top:10px;"><summary style="font-size:11px;color:#38bdf8;cursor:pointer;">Lihat semua trayek (${L.length})</summary>
                <div style="display:flex;flex-direction:column;gap:4px;margin-top:6px;">${L.map(x => card(x, 0, '')).join('')}</div></details>`;
        el.innerHTML = `<div class="card" style="border-color:#facc15;background:#131b2e;padding:8px;">
            <h3 style="font-size:13px;color:#facc15;margin-bottom:6px;">💰 Untung per Trayek</h3>
            <div class="filter-row">${pill('today', 'Hari ini')}${pill('yday', 'Kemarin')}${pill('7', '7 hari')}${pill('30', '30 hari')}</div>
            ${days.length ? `<select onchange="Untung.pick(this.value)" style="margin-top:6px;font-size:11px;"><option value="">📅 Pilih hari tertentu…</option>${days.map(d => `<option value="${d}" ${st.p === 'pick' && st.pick === d ? 'selected' : ''}>Hari ke-${d}${d === gameState.day - 1 ? ' (kemarin)' : ''}</option>`).join('')}</select>` : ''}
            <div class="filter-row" style="margin-top:6px;">${mpill('ALL', 'Semua')}${mpill('BUS', '🚌 Bus')}${mpill('KERETA', '🚆 Kereta')}${mpill('KAPAL', '🚢 Kapal')}${mpill('PESAWAT', '✈️ Pesawat')}</div>
        </div>${body}`;
    }
    g.Untung = {
        render,
        p(k) { st.p = k; render(); },
        m(k) { st.mode = k; render(); },
        pick(v) { if (!v) return; st.p = 'pick'; st.pick = parseInt(v, 10); render(); }
    };

    // ----- Keuangan: kartu "Laba Kemarin" -----
    function yCard() {
        const fy = gameState.financeYesterday; if (!fy) return `<div class="card" style="padding:8px;"><strong style="font-size:12px;">📅 Laba Kemarin</strong><div style="font-size:10.5px;color:#94a3b8;margin-top:3px;">Belum ada data — muncul setelah hari pertama selesai.</div></div>`;
        const f = finOf(fy), hist = (gameState.profitHistory || []).slice(-7).reverse();
        const line = (a, b, c) => `<div style="display:flex;justify-content:space-between;font-size:10.5px;color:#94a3b8;"><span>${a}</span><b style="color:${c || '#e2e8f0'};">${b}</b></div>`;
        return `<div class="card" style="padding:8px;border-color:${col(f.net)};">
            <div style="display:flex;justify-content:space-between;align-items:center;"><strong style="font-size:12px;color:#e2e8f0;">📅 Laba Kemarin (hari ke-${fy.day})</strong>
                <button class="secondary" style="padding:3px 8px;font-size:10px;margin:0;" onclick="Untung.p('yday');openSection('untung')">Per trayek ›</button></div>
            <div style="font-size:17px;font-weight:800;color:${col(f.net)};margin:3px 0;">${sg(f.net)}</div>
            ${line('🎫 Pemasukan (tiket+subsidi+hibah)', '+' + rp(f.inc), '#4ade80')}
            ${line('⛽ BBM', '-' + rp(f.fuel), '#f87171')}
            ${line('🛠️ Perawatan & gaji', '-' + rp(f.maint), '#f87171')}
            ${line('🔧 Servis bengkel', '-' + rp(f.service), '#f87171')}
            ${line('🏗️ Bangun infrastruktur', '-' + rp(f.infra), '#f87171')}
            ${line('Laba operasional (tanpa bangun)', sg(f.opNet), col(f.opNet))}
            ${hist.length > 1 ? `<details style="margin-top:6px;"><summary style="font-size:10.5px;color:#38bdf8;cursor:pointer;">Riwayat 7 hari terakhir</summary>
                ${hist.map(d => line('Hari ke-' + d.day, sg(d.fin.net), col(d.fin.net))).join('')}</details>` : ''}</div>`;
    }
    const origFin = g.renderFinancePanel;
    if (typeof origFin === 'function') {
        g.renderFinancePanel = function () {
            origFin.apply(this, arguments);
            try {
                const k = document.getElementById('finance-summary-kpis'); if (!k) return;
                let y = document.getElementById('fin-yday'); if (!y) { y = document.createElement('div'); y.id = 'fin-yday'; y.style.marginBottom = '8px'; k.parentNode.insertBefore(y, k.nextSibling); }
                y.innerHTML = yCard();
            } catch (e) { console.warn('yCard', e); }
        };
    }
})(window);
