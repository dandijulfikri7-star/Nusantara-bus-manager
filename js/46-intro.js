/* ===========================================================================
   Fase 2ar — Intro game (logo / foto) sebelum menu utama
   CARA UBAH: edit daftar SLIDES di bawah, taruh gambar di folder assets/intro/.
   Slide yang gambarnya tidak ada otomatis dilewati; bila semua tidak ada, intro tidak tampil.
   =========================================================================== */
(function () {
    'use strict';
    const SLIDES = [
        { img: 'assets/intro/logo.png', title: '', sub: '', ms: 3200 },
        { video: 'assets/intro/klip.mp4', ms: 6000 },       // klip: lanjut otomatis saat video selesai
    ];
    const BG = '#05070d', EVERY_LAUNCH = true;   // false = hanya sekali per sesi tab

    try { if (!EVERY_LAUNCH && sessionStorage.getItem('nt_intro_done')) return; } catch (e) { }
    const ov = document.createElement('div');
    ov.id = 'nt-intro';
    ov.style.cssText = `position:fixed;inset:0;z-index:20000;background:${BG};display:flex;align-items:center;justify-content:center;flex-direction:column;opacity:1;transition:opacity .6s;`;
    ov.innerHTML = `<div id="ni-slide" style="text-align:center;opacity:0;transition:opacity .7s;padding:20px;max-width:90vw;"></div>
      <div id="ni-skip" style="position:absolute;right:14px;bottom:calc(14px + env(safe-area-inset-bottom));color:#64748b;font:12px sans-serif;padding:6px 10px;border:1px solid #334155;border-radius:14px;">Lewati ›</div>`;
    (document.body || document.documentElement).appendChild(ov);
    let done = false, timer = 0;
    function finish() {
        if (done) return; done = true; clearTimeout(timer);
        try { sessionStorage.setItem('nt_intro_done', '1'); } catch (e) { }
        ov.style.opacity = '0'; ov.style.pointerEvents = 'none';
        setTimeout(() => ov.remove(), 700);
    }
    ov.addEventListener('click', finish);
    const load = (s) => new Promise(res => {
        if (s.video) {
            const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.setAttribute('playsinline', ''); v.setAttribute('muted', '');
            const to = setTimeout(() => res(null), 5000);
            v.onloadeddata = () => { clearTimeout(to); s.vid = v; res(s); };
            v.onerror = () => { clearTimeout(to); res(null); };
            v.src = s.video; return;
        }
        if (!s.img) return res(s);
        const im = new Image(); const to = setTimeout(() => res(null), 5000); im.onload = () => { clearTimeout(to); s.el = im; res(s); }; im.onerror = () => { clearTimeout(to); res(null); }; im.src = s.img;
    });
    Promise.all(SLIDES.map(load)).then(list => {
        const ok = list.filter(s => s && (s.el || s.vid || s.title));
        if (!ok.length) return finish();
        const box = ov.querySelector('#ni-slide');
        let i = 0;
        const show = () => {
            if (done) return;
            if (i >= ok.length) return finish();
            const s = ok[i++];
            box.style.opacity = '0';
            setTimeout(() => {
                box.innerHTML = ''; box.style.maxWidth = s.vid ? '100vw' : '90vw'; box.style.padding = s.vid ? '0' : '20px';
                if (s.vid) {
                    const v = s.vid; v.style.cssText = 'display:block;width:min(88vw,720px);height:auto;max-height:78vh;border-radius:14px;box-shadow:0 8px 30px rgba(0,0,0,.6);'; box.appendChild(v);
                    box.style.opacity = '1';
                    let moved = false; const nxt = () => { if (moved) return; moved = true; clearTimeout(timer); show(); };
                    v.onended = nxt; v.onerror = nxt; timer = setTimeout(nxt, s.ms || 6000);
                    v.currentTime = 0; const pr = v.play(); if (pr && pr.catch) pr.catch(nxt);
                    return;
                }
                if (s.el) { s.el.style.cssText = 'max-width:80vw;max-height:55vh;object-fit:contain;border-radius:12px;'; box.appendChild(s.el); }
                if (s.title) { const t = document.createElement('div'); t.textContent = s.title; t.style.cssText = 'color:#94a3b8;font:13px sans-serif;letter-spacing:2px;text-transform:uppercase;margin-top:14px;'; box.appendChild(t); }
                if (s.sub) { const t = document.createElement('div'); t.textContent = s.sub; t.style.cssText = 'color:#f8fafc;font:700 22px sans-serif;margin-top:6px;'; box.appendChild(t); }
                box.style.opacity = '1';
                timer = setTimeout(show, s.ms || 2500);
            }, 700);
        };
        show();
    });
})();
