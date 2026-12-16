/* ===== Simpan / Pulihkan Peta Offline ke FILE (.ntmap) =====
   Menyalin semua potongan peta + style/huruf yang tersimpan di game ke file di HP (folder Download),
   dan memulihkannya dari file bila peta tersimpan hilang / gagal terbaca. File dibagi bagian (~50 MB)
   supaya aman di HP dengan RAM kecil. Format: "NTMAP1\n" + [u32 panjang header][header JSON][isi]... */
(function () {
  'use strict';
  const TILE_CACHE = 'nt-tiles', STYLE_CACHE = 'nt-style', PART_BYTES = 50 * 1024 * 1024;
  const normTile = u => String(u).replace(/^(https:\/\/tiles\.openfreemap\.org\/planet)\/[^\/]+\/(\d+\/\d+\/\d+\.\w+)$/, '$1/$2');
  const enc = new TextEncoder(), dec = new TextDecoder();
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const nfmt = n => n.toLocaleString('id-ID');
  let busy = false, cancel = false;

  const css = document.createElement('style');
  css.textContent = '.ntmf-box{margin-top:8px;padding-top:8px;border-top:1px solid #334155}.ntmf-box button{width:100%;margin-top:5px}.ntmf-st{margin-top:6px;font-size:11px;line-height:1.4;color:#cbd5e1}.ntmf-st.bad{color:#fca5a5}.ntmf-st.good{color:#bbf7d0}';
  document.head.appendChild(css);

  function isNative() { try { return !!(window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform() && Capacitor.Plugins && Capacitor.Plugins.Filesystem); } catch (e) { return false; } }
  function blobToBase64(blob) {
    return new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => { const s = String(fr.result); res(s.slice(s.indexOf(',') + 1)); }; fr.onerror = () => rej(fr.error); fr.readAsDataURL(blob); });
  }
  const NATIVE_TARGETS = [{ directory: 'EXTERNAL_STORAGE', base: 'Download/PO_Nusantara_Peta/' }, { directory: 'DOCUMENTS', base: 'PO_Nusantara_Peta/' }];
  const CHUNK = 3 * 1024 * 1024; // APK: kirim ke Android per ±3 MB (satu kiriman besar membuat aplikasi force close)

  async function exportAll(setSt) {
    if (!window.caches) throw new Error('Penyimpanan offline tidak tersedia (buka lewat https://).');
    const tc = await caches.open(TILE_CACHE), sc = await caches.open(STYLE_CACHE);
    const tk = await tc.keys(), sk = await sc.keys();
    const total = tk.length + sk.length;
    if (!total) throw new Error('Belum ada peta tersimpan untuk disimpan ke file.');
    const native = isNative(), FS = native ? Capacitor.Plugins.Filesystem : null;
    if (native) { try { if (FS.requestPermissions) await FS.requestPermissions(); } catch (e) {} }
    const d = new Date(), p2 = n => String(n).padStart(2, '0');
    const stamp = d.getFullYear() + p2(d.getMonth() + 1) + p2(d.getDate()) + '-' + p2(d.getHours()) + p2(d.getMinutes());
    let parts = [], bytes = 0, partBytes = 0, partNo = 0, done = 0, saved = 0, skipped = 0, partName = '', started = false, cur = null, nDir = null, nBase = null;
    const lastPaths = [];
    const startPart = () => { partNo++; partName = 'PetaOffline_' + stamp + '_bagian' + String(partNo).padStart(2, '0') + '.ntmap'; const h = enc.encode('NTMAP1\n'); parts = [h]; bytes = h.length; partBytes = h.length; started = false; cur = null; };
    // APK: tulis potongan kecil ke file (tulis awal, lalu tambah)
    const nativeFlush = async () => {
      if (!bytes) return;
      const data = await blobToBase64(new Blob(parts));
      if (!started) {
        const cands = nDir ? [{ directory: nDir, path: nBase + partName }] : NATIVE_TARGETS.map(t => ({ directory: t.directory, path: t.base + partName }));
        let ok = false, lastErr = null;
        for (const c of cands) {
          try { await FS.writeFile({ path: c.path, data, directory: c.directory, recursive: true }); nDir = c.directory; nBase = c.path.slice(0, c.path.length - partName.length); cur = c; ok = true; break; }
          catch (e) { lastErr = e; }
        }
        if (!ok) throw new Error('Android menolak akses penyimpanan' + (lastErr && lastErr.message ? ' (' + lastErr.message + ')' : '') + '. Aktifkan izin penyimpanan untuk aplikasi ini.');
        started = true; lastPaths.push(cur.path);
      } else await FS.appendFile({ path: cur.path, data, directory: cur.directory });
      parts = []; bytes = 0;
    };
    const endPart = async () => {
      if (partBytes <= 7) return;
      if (native) await nativeFlush();
      else {
        const url = URL.createObjectURL(new Blob(parts, { type: 'application/octet-stream' })), a = document.createElement('a');
        a.href = url; a.download = partName; document.body.appendChild(a); a.click(); document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 60000); lastPaths.push('Download/' + partName);
        await sleep(700); // jeda agar browser menerima unduhan berurutan
      }
      parts = []; bytes = 0; partBytes = 0;
    };
    startPart();
    const handle = async (cache, req, kind) => {
      const r = await cache.match(req);
      if (!r || r.type === 'opaque' || r.status === 0) { skipped++; return; }
      const body = await r.blob();
      const key = kind === 't' ? normTile(req.url) : req.url;
      const head = enc.encode(JSON.stringify({ c: kind, k: key, m: r.headers.get('content-type') || '', n: body.size }));
      const len = new Uint8Array(4); new DataView(len.buffer).setUint32(0, head.length, true);
      const add = 4 + head.length + body.size;
      parts.push(len, head, body); bytes += add; partBytes += add; saved++;
      if (native && bytes >= CHUNK) await nativeFlush();
      if (partBytes >= PART_BYTES) { await endPart(); startPart(); }
    };
    for (const [cache, keys, kind] of [[sc, sk, 's'], [tc, tk, 't']]) {
      for (const req of keys) {
        if (cancel) break;
        try { await handle(cache, req, kind); } catch (e) { if (native && e && /menolak|izin|permission/i.test(e.message || '')) throw e; skipped++; }
        if (++done % 50 === 0) { setSt('⏳ Menyimpan ke file… ' + nfmt(done) + ' / ' + nfmt(total)); await sleep(0); }
      }
    }
    await endPart();
    return { saved, skipped, partNo: lastPaths.length, lastPaths, cancelled: cancel };
  }

  async function importFiles(files, setSt) {
    if (!window.caches) throw new Error('Penyimpanan offline tidak tersedia (buka lewat https://).');
    const tc = await caches.open(TILE_CACHE), sc = await caches.open(STYLE_CACHE);
    let ok = 0, bad = 0, quota = false;
    const list = Array.from(files).sort((a, b) => a.name.localeCompare(b.name));
    const totalBytes = list.reduce((s, f) => s + f.size, 0) || 1;
    const BLOCK = 4 * 1024 * 1024, PAR = 12; // baca per blok 4 MB, tulis ke cache 12 sekaligus
    const t0 = Date.now(); let doneBytes = 0, lastUi = 0;
    const ui = (fi, pos, force) => {
      const now = Date.now(); if (!force && now - lastUi < 250) return; lastUi = now;
      const done = doneBytes + pos, pct = Math.min(100, Math.round(done * 100 / totalBytes));
      const el = (now - t0) / 1000, eta = done > 0 ? Math.max(0, Math.round(el * (totalBytes - done) / done)) : 0;
      setSt('⏳ Memulihkan file ' + (fi + 1) + '/' + list.length + '… ' + pct + '% • ' + nfmt(ok) + ' potongan' + (eta > 5 ? ' • sisa ±' + (eta >= 90 ? Math.round(eta / 60) + ' menit' : eta + ' dtk') : ''));
    };
    for (let fi = 0; fi < list.length && !quota && !cancel; fi++) {
      const f = list[fi];
      let pos = 0, wStart = 0, win = new Uint8Array(0), pend = [];
      // baca dari memori; muat blok baru hanya bila perlu (jauh lebih sedikit operasi baca file)
      const rd = async n => {
        if (pos < wStart || pos + n > wStart + win.length) {
          wStart = pos; win = new Uint8Array(await f.slice(pos, pos + Math.max(n, BLOCK)).arrayBuffer());
          if (win.length < n) throw new Error('rusak');
        }
        const o = pos - wStart; pos += n; return win.slice(o, o + n);
      };
      const flush = async () => { if (pend.length) { const p = pend; pend = []; await Promise.all(p); } };
      try {
        if (dec.decode(await rd(7)) !== 'NTMAP1\n') { bad++; continue; }
        while (pos < f.size && !cancel && !quota) {
          const hl = new DataView((await rd(4)).buffer).getUint32(0, true);
          if (hl <= 0 || hl > 65536) throw new Error('rusak');
          const h = JSON.parse(dec.decode(await rd(hl)));
          const body = await rd(h.n);
          const headers = h.m ? { 'content-type': h.m } : {};
          const isT = h.c === 't';
          pend.push((isT ? tc : sc).put(isT ? normTile(h.k) : h.k, new Response(body, { headers }))
            .then(() => { ok++; }, e => { if (e && e.name === 'QuotaExceededError') quota = true; else bad++; }));
          if (pend.length >= PAR) { await flush(); ui(fi, pos); }
        }
        await flush();
      } catch (e) { bad++; try { await flush(); } catch (e2) {} }
      doneBytes += f.size; ui(fi, 0, true);
    }
    return { ok, bad, quota, files: list.length };
  }

  function inject() {
    const panel = document.getElementById('ntmd-panel');
    if (!panel || panel.querySelector('.ntmf-box')) return;
    const box = document.createElement('div'); box.className = 'ntmf-box';
    box.innerHTML = '<div style="font-weight:700;color:#38bdf8;font-size:12px">💾 Cadangan Peta ke File</div>'
      + '<button type="button" class="secondary" id="ntmf-exp">📤 Simpan peta ke file (.ntmap)</button>'
      + '<button type="button" class="secondary" id="ntmf-imp">📥 Pulihkan peta dari file</button>'
      + '<input type="file" id="ntmf-file" multiple style="display:none">'
      + '<div class="ntmf-st" id="ntmf-st">File tersimpan di folder <b>Download</b> (dibagi per ±50 MB, nama <i>PetaOffline_…_bagianXX.ntmap</i>). Jika peta tersimpan hilang, tekan Pulihkan lalu pilih SEMUA bagian sekaligus.</div>';
    panel.appendChild(box);
    const st = box.querySelector('#ntmf-st'), eb = box.querySelector('#ntmf-exp'), ib = box.querySelector('#ntmf-imp'), fi = box.querySelector('#ntmf-file');
    const setSt = (t, cls) => { st.className = 'ntmf-st' + (cls ? ' ' + cls : ''); st.textContent = t; };
    const lock = on => { busy = on; eb.textContent = on && eb.dataset.run ? '⏹ Batalkan' : '📤 Simpan peta ke file (.ntmap)'; ib.disabled = on; };
    eb.onclick = async () => {
      if (busy) { cancel = true; return; }
      cancel = false; eb.dataset.run = '1'; lock(true); setSt('⏳ Menyiapkan…');
      try {
        const r = await exportAll(setSt);
        setSt('✅ ' + nfmt(r.saved) + ' potongan disimpan dalam ' + r.partNo + ' file' + (r.cancelled ? ' (dibatalkan di tengah)' : '') + '. Lokasi: ' + (r.lastPaths[0] || '').replace(/bagian\d+\.ntmap$/, '') + '… Simpan SEMUA bagian bersama-sama.' + (r.skipped ? ' (' + r.skipped + ' dilewati)' : ''), 'good');
      } catch (e) { setSt('⚠️ ' + (e && e.message || 'Gagal menyimpan'), 'bad'); }
      delete eb.dataset.run; lock(false); cancel = false;
    };
    ib.onclick = () => { if (!busy) fi.click(); };
    fi.onchange = async () => {
      const files = fi.files; if (!files || !files.length) return;
      cancel = false; lock(true); setSt('⏳ Membaca ' + files.length + ' file: ' + Array.from(files).slice(0, 3).map(f => f.name + ' (' + (f.size / 1048576).toFixed(1) + ' MB)').join(', ') + (files.length > 3 ? '…' : ''));
      try {
        const r = await importFiles(files, setSt);
        setSt(r.quota ? '⚠️ Penyimpanan HP penuh. ' + nfmt(r.ok) + ' potongan sempat dipulihkan.'
          : r.ok ? '✅ ' + nfmt(r.ok) + ' potongan peta dipulihkan dari ' + r.files + ' file' + (r.bad ? ' (' + r.bad + ' gagal/bukan file peta)' : '') + '. Tutup lalu geser peta untuk memuat ulang.'
          : '⚠️ Tidak ada potongan yang bisa dipulihkan. Pastikan memilih file .ntmap dari game ini.', r.ok && !r.quota ? 'good' : 'bad');
        try { if (r.ok && window.map && map._gl) map._gl.triggerRepaint(); } catch (e) {}
      } catch (e) { setSt('⚠️ ' + (e && e.message || 'Gagal memulihkan'), 'bad'); }
      fi.value = ''; lock(false);
    };
  }

  const orig = window.ntDownloadMapArea;
  if (typeof orig === 'function') {
    window.ntDownloadMapArea = function () {
      const had = !!document.getElementById('ntmd-panel');
      const r = orig.apply(this, arguments);
      if (!had) setTimeout(inject, 0);
      return r;
    };
  }
})();
