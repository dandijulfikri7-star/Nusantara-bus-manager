/* ===== Fase 2u: Rute PP dengan titik putar ===== 
   Kartu di editor trayek: pilih pola (PP / Loop) dan titik putar (terminus ke-2) rute PP.
   Titik putar otomatis = halte tempat urutan halte berbalik; pilihanmu dikunci (route.turnStopId). */
(function () {
    'use strict';
    const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    function card(route) {
        const anchor = document.getElementById('edit-route-nodes-list'); if (!anchor) return;
        let box = document.getElementById('pp-turn-box');
        if (!box) { box = document.createElement('div'); box.id = 'pp-turn-box'; box.className = 'card'; box.style.cssText = 'background:#0f172a;border-color:#0ea5e9;margin:8px 0;'; anchor.parentNode.insertBefore(box, anchor); }
        const stops = []; const seen = new Set();
        (route.nodes || []).forEach(n => { if (n.type === 'STOP' && n.stopId && !seen.has(n.stopId)) { seen.add(n.stopId); stops.push(n); } });
        const ti = window.getRouteTurnInfo ? getRouteTurnInfo(route) : null;
        const auto = ti ? (stops.find(s => s.stopId === ti.stopId) || {}).name : null;
        const loop = route.pattern === 'LOOP';
        box.innerHTML = `<strong style="font-size:11.5px;color:#7dd3fc;">↔️ Pola & Titik Putar</strong>
          <div style="display:flex;gap:6px;margin-top:6px;">
            <button type="button" class="${loop ? 'secondary' : 'success'}" style="flex:1;font-size:11px;" onclick="ppSetPattern('PP')">🔄 PP (2 terminus)</button>
            <button type="button" class="${loop ? 'warning' : 'secondary'}" style="flex:1;font-size:11px;" onclick="ppSetPattern('LOOP')">⭕ Loop (1 terminus)</button>
          </div>
          ${loop ? '<div style="font-size:10px;color:#94a3b8;margin-top:6px;">Loop: bus berputar satu arah, menunggu giliran hanya di titik awal.</div>' : `
          <label style="display:block;font-size:10.5px;color:#cbd5e1;margin-top:6px;">Titik putar (terminus ke-2)
            <select style="width:100%;font-size:11px;margin-top:3px;" onchange="ppSetTurn(this.value)">
              <option value="">Otomatis${auto ? ' → ' + esc(auto) : ' (belum ada arah balik)'}</option>
              ${stops.map(s => `<option value="${esc(s.stopId)}"${route.turnStopId === s.stopId ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}
            </select></label>
          <div style="font-size:10px;color:#94a3b8;margin-top:5px;line-height:1.4;">Di titik putar bus menunggu giliran sebentar (atau pulang ke depo saat jam habis). Penumpang hanya naik bus yang searah menuju tujuannya.</div>`}`;
    }
    function cur() { return (gameState.routes || []).find(r => r.id === gameState.editingRouteId); }
    window.ppSetPattern = function (pt) {
        const r = cur(); if (!r) return; r.pattern = pt; r._turnC = null;
        showToast(pt === 'LOOP' ? '⭕ Rute dibaca sebagai Loop.' : '🔄 Rute dibaca sebagai Pulang-Pergi (2 terminus).');
        card(r); try { renderRoutesList(); saveGameToLocalStorage(false); } catch (e) { }
    };
    window.ppSetTurn = function (id) {
        const r = cur(); if (!r) return; r.turnStopId = id || null; r._turnC = null;
        showToast(id ? '📍 Titik putar dikunci.' : '📍 Titik putar otomatis.');
        card(r); try { saveGameToLocalStorage(false); } catch (e) { }
    };
    if (typeof openRouteEditor === 'function') {
        const _o = openRouteEditor;
        openRouteEditor = function (id) { const r = _o.apply(this, arguments); try { const rt = (gameState.routes || []).find(x => x.id === id); if (rt) card(rt); } catch (e) { console.warn('titik putar', e); } return r; };
    }
})();
