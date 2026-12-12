/* ===== Fase 1q: Pilihan jenis peta =====
   Terang (bawaan) • Berwarna • Satelit • Standar OSM. Pilihan tersimpan di perangkat.
   Mode gelap tetap lewat tombol 🌙 yang sudah ada (bisa dikombinasikan dengan Terang/Berwarna).
   Terang & Berwarna = peta vektor (deteksi laut/air untuk pelabuhan & label stasiun asli jalan);
   Satelit & OSM = peta gambar (fitur yang butuh data vektor otomatis dilewati). */
(function () {
  'use strict';
  const KEY = 'nt-basemap';
  const SAT = {
    version: 8,
    sources: {
      sat: { type: 'raster', tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'], tileSize: 256, maxzoom: 19, attribution: 'Imagery &copy; Esri, Maxar, Earthstar Geographics' },
      lab: { type: 'raster', tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}'], tileSize: 256, maxzoom: 19 }
    },
    layers: [{ id: 'sat', type: 'raster', source: 'sat' }, { id: 'lab', type: 'raster', source: 'lab' }]
  };
  const OSM = { version: 8, sources: { osm: { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 19, attribution: '&copy; OpenStreetMap contributors' } }, layers: [{ id: 'osm', type: 'raster', source: 'osm' }] };
  const MAPS = {
    terang:  { icon: '🗺️', name: 'Terang',        desc: 'Bersih & minimalis (bawaan)', style: 'https://tiles.openfreemap.org/styles/positron', vector: true },
    warna:   { icon: '🌈', name: 'Berwarna',      desc: 'Jalan, taman & air berwarna jelas', style: 'https://tiles.openfreemap.org/styles/liberty', vector: true },
    satelit: { icon: '🛰️', name: 'Satelit',       desc: 'Citra satelit + nama tempat', style: SAT, vector: false },
    osm:     { icon: '🧭', name: 'Standar OSM',   desc: 'Peta OpenStreetMap klasik', style: OSM, vector: false }
  };
  let current = 'terang', timer = 0;
  try { const m = localStorage.getItem(KEY); if (MAPS[m]) current = m; } catch (e) {}

  function apply(id, silent) {
    const def = MAPS[id]; if (!def || !window.map || !map._gl) return;
    const gl = map._gl, prev = current;
    current = id;
    try { localStorage.setItem(KEY, id); } catch (e) {}
    try { _waterLayerIds = null; } catch (e) {}          // daftar layer air dibaca ulang dari style baru
    map._styleOk = false; map._fellBack = false;          // bila gagal dimuat, bawaan peta jatuh ke OSM
    gl.once('style.load', () => { clearTimeout(timer); map._styleOk = true; try { applyMapThemeFilter(); } catch (e) {} });
    try { gl.setStyle(def.style, { diff: false }); } catch (e) { console.warn('setStyle', e); }
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!map._styleOk) {
        showToast('⚠️ Peta ' + def.name + ' gagal dimuat (sinyal?). Kembali ke ' + MAPS[prev === id ? 'osm' : prev].name + '.');
        apply(prev === id ? 'osm' : prev, true);
      }
    }, 20000);
    if (!silent) {
      showToast(def.icon + ' Peta ' + def.name + (def.vector ? '' : ' — deteksi laut/air otomatis & label stasiun asli tidak tersedia di jenis ini.'));
    }
    render();
  }

  function render() {
    const box = document.getElementById('nt-basemap-panel'); if (!box) return;
    box.innerHTML = '<div style="font:800 11px system-ui;color:#e2e8f0;margin-bottom:5px;">Jenis Peta</div>' + Object.keys(MAPS).map(k => {
      const m = MAPS[k], on = k === current;
      return `<button type="button" data-bm="${k}" style="display:flex;gap:7px;align-items:center;width:100%;text-align:left;margin-bottom:4px;padding:6px 8px;border-radius:8px;border:1.5px solid ${on ? '#38bdf8' : '#334155'};background:${on ? '#0c4a6e' : '#0f172a'};color:#e2e8f0;cursor:pointer;">
        <span style="font-size:17px;">${m.icon}</span><span><b style="font-size:11.5px;">${m.name}${on ? ' ✓' : ''}</b><br><span style="font-size:9.5px;color:#94a3b8;">${m.desc}</span></span></button>`;
    }).join('') + '<div style="font-size:9px;color:#64748b;margin-top:2px;">Mode gelap: tombol 🌙 di pengaturan.</div>';
    box.querySelectorAll('button[data-bm]').forEach(b => { b.onclick = () => { apply(b.dataset.bm, false); box.style.display = 'none'; }; });
  }

  function addControl() {
    const ctl = {
      onAdd() {
        const wrap = document.createElement('div');
        wrap.className = 'maplibregl-ctrl maplibregl-ctrl-group';
        wrap.style.cssText = 'position:relative;';
        wrap.innerHTML = '<button type="button" title="Jenis peta" style="width:30px;height:30px;font-size:15px;border:0;background:transparent;cursor:pointer;">🗺️</button>';
        const panel = document.createElement('div');
        panel.id = 'nt-basemap-panel';
        panel.style.cssText = 'display:none;position:absolute;left:36px;top:0;width:200px;background:rgba(15,23,42,.97);border:1px solid #38bdf8;border-radius:10px;padding:8px;z-index:50;box-shadow:0 6px 20px rgba(0,0,0,.55);';
        wrap.appendChild(panel);
        wrap.firstChild.onclick = (e) => { e.stopPropagation(); render(); panel.style.display = panel.style.display === 'none' ? 'block' : 'none'; };
        panel.onclick = e => e.stopPropagation();
        document.addEventListener('click', () => { panel.style.display = 'none'; });
        this._w = wrap; return wrap;
      },
      onRemove() { if (this._w) this._w.remove(); }
    };
    map._gl.addControl(ctl, 'top-left');
  }

  const hook = setInterval(() => {
    if (!window.map || !map._gl) return;
    clearInterval(hook);
    try { addControl(); } catch (e) { console.warn('basemap ctl', e); }
    if (current !== 'terang') {
      const go = () => apply(current, true);
      if (map._styleOk) go(); else map._gl.once('style.load', () => setTimeout(go, 50));
    }
  }, 500);
})();
