/* Fase 2aw: statistik asal–tujuan penumpang (bus & kereta) */
(function () {
    'use strict';
    const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
    const num = (n) => Math.round(n).toLocaleString('id-ID');
    window.OD = {
        add(line, from, to, n) {
            if (!n || !from || !to) return;
            const m = gameState.od = gameState.od || { since: gameState.day, d: {} };
            const k = [line || '-', from, to].join('|');
            m.d[k] = (m.d[k] || 0) + n;
            const keys = Object.keys(m.d);
            if (keys.length > 3000) keys.sort((a, b) => m.d[a] - m.d[b]).slice(0, 500).forEach(x => delete m.d[x]);
        }
    };
    function top(map, title) {
        const L = Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, 15);
        return `<h4 style="margin:12px 0 4px">${title}</h4>` + (L.length ? L.map(([k, v], i) => `<div style="display:flex;justify-content:space-between;gap:8px;padding:3px 0;border-bottom:1px solid #1e293b"><span>${i + 1}. ${esc(k)}</span><b>${num(v)}</b></div>`).join('') : '<div>Belum ada data.</div>');
    }
    window.openOD = function (line) {
        const m = gameState.od || { since: gameState.day, d: {} }, pair = {}, to = {}, from = {}, lines = {};
        Object.entries(m.d).forEach(([k, v]) => {
            const [l, a, b] = k.split('|'); lines[l] = 1;
            if (line && l !== line) return;
            pair[a + ' → ' + b] = (pair[a + ' → ' + b] || 0) + v; from[a] = (from[a] || 0) + v; to[b] = (to[b] || 0) + v;
        });
        let o = document.getElementById('od-ov'); if (o) o.remove();
        o = document.createElement('div'); o.id = 'od-ov';
        o.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#0f172a;color:#e2e8f0;overflow:auto;padding:36px 14px;font-size:12px';
        o.innerHTML = `<button id="od-x" style="float:right">✕ Tutup</button><b>📊 Asal–Tujuan Penumpang</b><div>Bus & kereta, sejak hari ${m.since}</div>
            <select id="od-l" style="width:100%;margin-top:8px"><option value="">Semua lini</option>${Object.keys(lines).sort().map(l => `<option ${l === line ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`
            + top(pair, '🔁 Perjalanan paling ramai (dari → ke)') + top(to, '🎯 Tujuan paling ramai') + top(from, '🚏 Asal paling ramai');
        document.body.appendChild(o);
        o.querySelector('#od-x').onclick = () => o.remove();
        o.querySelector('#od-l').onchange = (e) => window.openOD(e.target.value);
    };
    const _fin = renderFinancePanel;
    renderFinancePanel = function () {
        const r = _fin.apply(this, arguments), k = document.getElementById('finance-summary-kpis');
        if (k && !document.getElementById('od-btn')) k.insertAdjacentHTML('beforebegin', '<button id="od-btn" style="width:100%;margin-bottom:8px" onclick="openOD()">📊 Statistik Asal–Tujuan</button>');
        return r;
    };
})();
