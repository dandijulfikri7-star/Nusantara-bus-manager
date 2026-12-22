/* Fase 2ah: semua menu di luar tab bawah KEMBALI jadi pop up biasa.
   (Fase 2ac sempat menempelkan lembar info di bawah baris tab; di APK itu menutupi tab sehingga tab tak bisa
   digeser/dipindah, dan tombol ✕ berubah jadi "← Kembali". Fitur lembar dimatikan; hanya baris tab yang menempel.)
   Mau menyalakan lagi? Ubah NT_DOCK_SHEETS menjadi true di sini + pulihkan versi js/36 Fase 2ac. */
(function () {
    const NT_DOCK_SHEETS = false;
    window.dockSheetPlace = function () { };
    function undock(m) {
        if (!m || !m.classList) return;
        m.classList.remove('dock-sheet');
        ['left', 'top', 'width', 'height'].forEach(k => { m.style[k] = ''; });
        m.querySelectorAll('.dock-back.dock-auto').forEach(x => x.remove());
        m.querySelectorAll('.dock-back').forEach(x => { x.classList.remove('dock-back'); x.textContent = '✕'; });
    }
    // PENTING: jangan menyentuh DOM kalau tidak ada yang perlu dibersihkan. classList.remove() pada kelas yang tidak ada
    // tetap menulis ulang atribut class -> memicu MutationObserver lagi -> loop tanpa akhir (game freeze di menu utama).
    let sweeping = false;
    function sweep() {
        if (sweeping) return;
        sweeping = true;
        try {
            const sheets = document.querySelectorAll('.modal-overlay.dock-sheet');
            if (sheets.length) sheets.forEach(undock);
            if (document.body.classList.contains('dock-sheet-open')) document.body.classList.remove('dock-sheet-open');
        } finally {
            // lepas kunci setelah mutasi akibat sweep ini selesai diproses observer
            if (window.MutationObserver) { try { obs && obs.takeRecords(); } catch (e) {} }
            sweeping = false;
        }
    }
    let obs = null;
    function init() {
        if (!NT_DOCK_SHEETS) { sweep(); return; }   // fitur lembar mati: tidak perlu memantau seluruh halaman
        sweep();
        obs = new MutationObserver(sweep);
        obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
