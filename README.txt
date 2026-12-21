FASE 2aq - ARMADA SAYA DIKELOMPOKKAN
- Tab Armada > Armada Saya (bus & kereta): dikelompokkan per Depo/Pool (default), Trayek/Lini, atau Jenis. Bisa dilipat, dicari, "Servis grup", "Pindahkan semua ke depo" (bus).
- Service worker nt-v74.

FASE 2ap - JALAN OFFLINE (tombol "🛣️ Jalan Offline" di bar atas)
- Unduh data jalan per wilayah (Jabodetabek, Banten, Bandung Raya, Cirebon, Seluruh Barat Jawa) dari Overpass.
  "Utama" = jalan arteri/kolektor (kecil, cepat). "Lengkap" = ditambah jalan lingkungan (besar, lama).
- Unduhan jalan di latar belakang: tekan "Sembunyikan", muncul chip kecil di kiri bawah (ketuk untuk membuka lagi).
  Bisa dijeda/dibatalkan/dilanjutkan; berhenti sendiri bila aplikasi di latar belakang.
- "Simpan ke file" (.ntroad) dan "Muat dari file" (.ntroad atau JSON Overpass).
- Router lokal memahami jalan satu arah. Pilihan sumber rute: OSRM dulu (cadangan lokal) atau Lokal dulu.
- Service worker nt-v73.

=== Fase 2ao: Bangun Jalan Baru + pencari rute lebih tangguh ===
- Tab Bangun (paling atas): kartu "Bangun Jalan Baru" -> Dua Arah / Satu Arah. Ketuk titik di peta, ujung menempel ke jalan terdekat, tekan Selesai. Biaya per km + pemeliharaan harian.
- Rute bus otomatis memakai jalan buatan bila lebih pendek (satu arah hanya searah panah). Rute lama: tekan "Hitung ulang rute bus".
- Pencari rute: server cadangan (routing.openstreetmap.de), cache per ruas di IndexedDB (nt_osrm_cache), ruas yang gagal tidak lagi merusak seluruh rute, peringatan bila ada garis lurus.
- Save: field customRoads. File baru js/43-jalan-baru.js; diubah: js/02-game-inti.js (pemeliharaan harian), js/00-sinyal-lemah.js, index.html, sw.js (nt-v72).

=== Fase 2an: Konversi jenis lini ===
- Tombol "🔄 Konversi" di Info Rute lini kereta: ubah lini (rel + stasiun + jenis layanan) ke KRL/KA, LRT, MRT, Trem atau Kereta Cepat sekaligus.
- Elevasi otomatis: ke LRT -> layang (+1); ke MRT -> permukaan jadi bawah tanah (-1); ke Trem -> permukaan (0); ke KA/Kereta Cepat -> tetap.
- Kereta lama di lini dijual otomatis (70% nilai). Biaya = biaya bangun jenis baru - 70% nilai rel/stasiun lama. Ada pratinjau sebelum konfirmasi.
- Lini yang berbagi rel/stasiun ikut dikonversi satu paket (maks 8 lini). Stasiun yang juga dipakai lini jenis lain: konversi ditolak (tahap 2).
- File baru js/42-konversi-lini.js; diubah: js/02-game-inti.js (tombol), index.html, sw.js (nt-v71).

=== Fase 2am: Perbaikan save tidak bisa dimuat ===
- (revisi 4) Panel Bandara Internasional: jadwal datang diberi tanda ✓ (sudah lewat) dan ▶ berikutnya, plus status pesawat yang sedang ada (terbang mendekat, mendarat, parkir di gate, lepas landas). File: js/41-penerbangan-internasional.js, sw.js (nt-v70).
- (revisi 3) Maskapai asing yang baru dikontrak kini mengirim penerbangan perdana beberapa menit game kemudian (sebelumnya menunggu jadwal pagi), dan muncul notifikasi tiap pesawat asing mulai mendekat. File: js/41-penerbangan-internasional.js, sw.js (nt-v69).
- (revisi 2) Notifikasi tertutup layar awal (z-index toast 3500 < layar awal 9999) sehingga tombol Lanjutkan tampak tidak merespons; kini z-index 10050. Bila hanya penanda save yang tersisa, layar awal menampilkan peringatan & menyembunyikan tombol. File: css/style.css, js/02-game-inti.js, sw.js (nt-v68).
- (revisi) 'Lanjutkan Save Terakhir' gagal pada save besar: penanda ringan di localStorage ditulis SEBELUM data lengkap di IndexedDB selesai (hilang bila game ditutup/gagal). Kini ditulis sesudahnya; tombol juga mencoba baca ulang IndexedDB. File: js/00-penyimpanan.js, js/02-game-inti.js, sw.js (nt-v67).
- Pemuatan save kini toleran: satu halte/trayek/bus/rel/stasiun/lini/kereta/bandara yang datanya bermasalah dilewati, bukan membatalkan seluruh save.
- Bagian yang dilewati dilaporkan lewat notifikasi "Save dimuat, tetapi N bagian dilewati: ..." (juga di console).
- Pesan gagal muat kini menampilkan penyebab asli (sebelumnya hanya "Data save rusak atau tidak kompatibel").
- File berubah: js/02-game-inti.js, sw.js (cache nt-v66). Unggah SEMUA isi zip, buka game saat online sekali agar service worker baru aktif.

=== Fase 2al: Bandara Internasional + slot maskapai asing ===
- Bandara buatan pemain (terminal + jalur penghubung selesai) bisa di-upgrade ke Internasional dari panel bandara. Biaya Rp 3 M + Rp 400 jt/gate (diskon 40% bila dalam 8 km dari bandara internasional dunia nyata di peta), plus biaya perawatan harian.
- Pilih maskapai asing (11 kota: Singapura, Kuala Lumpur, Bangkok, Hong Kong, Seoul, Beijing, Tokyo, Sydney, Jeddah, Dubai, Istanbul). Jumlah kontrak maksimum = gate / 2; maskapai badan lebar butuh landasan panjang (terkunci bila kurang).
- Maskapai membuat jadwal sendiri (jam datang otomatis), membayar biaya slot tiap mendarat (masuk laporan keuangan sebagai "Biaya Slot Maskapai Asing"), dan menyesuaikan frekuensi: gate padat -> kurangi, lancar -> tambah.
- Visual: pesawat asing terbang masuk dari ujung peta, mendarat, taxi ke gate, parkir, lepas landas, lalu hilang ke arah kota tujuan. Memakai gate dan landasan yang sama dengan armadamu (bisa antre). BBM mereka tidak membebani kas.
- Penumpang berangkat ke luar negeri: antrean per maskapai terisi dari penumpang yang turun di sekitar bandara (bus/kereta) ditambah permintaan dasar bandara. Mereka naik pesawat asing saat berangkat dan terhitung sebagai penumpangmu. Bandara internasional juga menaikkan demand halte/stasiun baru dalam radius jalan kaki.
- Penumpang transit: sebagian masuk antrean rute domestik di bandara itu, sebagian turun ke penghubung terintegrasi (jembatan/terowongan ke halte & stasiun).
- File baru js/41-penerbangan-internasional.js. Cache SW nt-v65.

=== Fase 2ak: AKDP & Perintis baru + Jadwal Tetap ===
- 11 armada AKDP baru: Mayasari Bakti Patas AC (APTB), JR Connexion (shuttle Hiace), Mayasari Bakti / Sinar Jaya / Marita / Bagong / Efisiensi / Handoyo (medium), DAMRI Antar Kota, Elf Long AKDP, Bus Besar Ekonomi Non-AC.
- Jenis rute baru PERINTIS (tarif awal Rp 8.000, subsidi PSO +60% dari pendapatan tiket) + 5 armada: DAMRI Perintis, Bus Perintis Kemenhub, Kopaja, Elf Pelosok Priangan, Elf 4x4 Pegunungan.
- Mode ketiga "Jadwal Tetap (jam & hari)" selain Headway dan Jumlah Bus Manual. Untuk rute AKDP/AKAP/Perintis (form buat & edit rute) dan KA Jarak Jauh/Lokal (editor lini). Jam berangkat per ujung, hari operasi, armada & jam operasional dihitung otomatis. Papan jadwal halte/stasiun menampilkan jam tetap. Mode Headway tetap tersedia dan jadi bawaan.
- File baru js/40-jadwal-tetap.js; mesin slot (27) dan papan jadwal (34) disambungkan. Cache SW nt-v64.

Fase 2aj — Peta Grafis: transit mengutamakan data game.
- Transit kini dihitung dari game dulu: stasiun/halte yang tersambung lewat GEDUNG TERINTEGRASI atau PENGHUBUNG (JPO, skybridge, terowongan, zebra)
  menampilkan lini/rute game di titik yang terhubung, mis. "🏢 Integrasi Dukuh Atas → Dukuh Atas BNI — MRT Utara Selatan".
- Urutan: terhubung (gedung/penghubung) > lini & rute game di sekitar > data dunia nyata. Default pilihan Transit = "Game saja" (Game + nyata tetap ada).
- Data dunia nyata tidak lagi menampilkan transit ke lini yang sedang digambar (mis. KRL Cikarang di peta KRL Cikarang).
- Rute bus dekat stasiun dicari sampai 230 m (sebelumnya 110 m); lencana per stasiun maks 6 (sebelumnya 4); legenda maks 10 baris.
- File yang berubah: sw.js, js/38-peta-skema.js, js/39-transit-info.js.

Fase 2ai — MRT & LRT dipisah, armada MRT, varian Transjakarta, LRT Jakarta & Skytrain, perbaikan freeze menu utama.
- PERBAIKAN FREEZE: js/36-dock-ui.js (MutationObserver berputar tanpa henti karena classList.remove memicu mutasi lagi).
- Jenis rel & lini dipisah: MRT (layang/bawah tanah) dan LRT (layang/sebidang). Lini baru: MRT, LRT. Save lama (MRT/LRT) dimigrasi otomatis
  (lini bernama LRT/Skytrain -> LRT, lainnya -> MRT; rangkaian LRT Jabodebek lama di lini MRT diganti MRT Ratangga).
- Armada kereta baru: MRT Jakarta Ratangga, LRT Jabodebek (INKA), LRT Jakarta (Hyundai Rotem), LRT Skytrain Kalayang Bandara Soekarno-Hatta.
- Armada Transjakarta baru (filter "Transjakarta" di dealer bus): BRT Single, Bus Gandeng, Bus Listrik, Bus Sedang, Bus Tingkat Wisata,
  Royaltrans, Klasik Gen-1 (merah-kuning), Klasik Daewoo (Trans Batavia). Pilihan jumlah gerbong mengikuti batas tiap model.
- File yang berubah: index.html, sw.js, css/style.css, js/02-game-inti.js, 13, 14, 19, 20, 36, 39.

Fase 1g — sinyal lemah/offline + sambungan rel.
Fase 1g. Ekstrak zip, unggah SEMUA isinya ke repo (timpa). WAJIB juga unggah maplibre-gl.js ke folder js dan maplibre-gl.css ke folder css (versi 4.7.1 dari unpkg) agar game bebas internet.
File yang berubah: index.html, sw.js, js/01-peta-maplibre.js, js/02-game-inti.js, js/11-diagram-rute.js.
Setelah mengunggah: buka game saat online SEKALI (agar service worker v4 aktif), tutup, lalu buka lagi.
Lalu buka menu "Peta Offline" dan unduh area yang sering dimainkan.

Fase 1h — Peta Offline: pilihan wilayah siap unduh (Jabodetabek, Bandung, Semarang, Yogyakarta, Surabaya, Medan, Makassar, Bali, Jawa, Indonesia), batas simpan 40.000 potongan, tombol hapus peta. File berubah: js/11-diagram-rute.js, sw.js (v5), css/style.css.
Untuk APK Capacitor: pastikan capacitor.config androidScheme = 'https' (default) agar service worker aktif. Unduh peta di dalam aplikasi APK itu sendiri (penyimpanan APK terpisah dari browser).

Fase 1i (gabungan 1g + 1h + ini) — unggah SEMUA isi zip ini sekaligus (timpa):
 - Baru: js/12-jangkauan-halte.js. Lingkaran jangkauan saat membuat trayek / menambah halte / menempel stasiun: warga dalam jangkauan (halte 600 m, stasiun 800 m), potensi penumpang, jarak dari halte sebelumnya.
 - Garis rute dirapikan (js/01-peta-maplibre.js, js/05-pengaturan-garis.js): titik ganda & "jarum" jalur dibuang, titik segaris disederhanakan, garis tidak lagi bergumpal gelap di sambungan.
 - Perbaikan: window.gameState/window.map kini terbaca (Kotak Pesan & perapih ikon halte sebelumnya tidak aktif).
 - sw.js v5 (daftar file bertambah). Buka game saat online sekali setelah upload.

Fase 1j — unggah SEMUA isi zip ini (timpa). Buka game saat online sekali agar service worker baru aktif.
 - Baru: js/13-tarif-integrasi.js + tombol "🔗 Tarif Integrasi" (potongan tarif lanjutan saat penumpang pindah rute/moda lewat penghubung; diskon % atau Rp tetap, beda sesama moda vs antar-moda, batas waktu, tarif minimum; tercatat di Keuangan & ikut tersimpan).
 - Form lini kereta kini punya kolom "Kelompok Lini": ketik nama baru atau ketuk chip kelompok yang sudah ada (juga di form trayek bus).
 - Garis trayek bus dirapikan (js/01-peta-maplibre.js): lintasan pulang yang menumpuk di jalan yang sama tidak digambar dua kali, kait/jarum/lingkaran kecil (<=150 m) dibuang. Hanya tampilan; rute & simulasi tidak berubah.
 File berubah: index.html, sw.js, css/style.css, js/01-peta-maplibre.js, js/02-game-inti.js, js/13-tarif-integrasi.js (baru).

Fase 1j (revisi tarif integrasi): berlaku hanya untuk bus kota (Transum/Mikrotrans), KRL, MRT/LRT, Trem, KA Lokal. Berbagi halte/stasiun (<=150 m) dihitung transfer. AKDP/AKAP/KA Jarak Jauh/HSR/pesawat tidak dapat potongan. Kapal: potongan % khusus untuk penumpang dari moda komuter. Maks 2 kali potongan per perjalanan. File berubah: js/13-tarif-integrasi.js, js/02-game-inti.js, sw.js (v7).

Fase 1j (mode hemat): tombol 🔋 Hemat di bilah atas (juga di ⚙️ Pengaturan). Mematikan gerak halus, menipiskan & men-solid-kan garis, detail armada hanya zoom >=16, tanpa blur, armada luar layar disembunyikan, resolusi peta 1x. Otomatis aktif sekali di HP RAM<=4GB. File berubah: js/10-performa-offline.js, js/02-game-inti.js (1 baris), index.html, sw.js.

Fase 1k (perbaikan rel) — unggah SEMUA isi zip ini (timpa). Buka game saat online sekali agar service worker v10 aktif.
 - Baru: js/14-rel-perbaikan.js.
 - BULDOSER AMAN: sebelumnya mengetuk dekat titik mana pun menghapus SELURUH ruas rel tanpa konfirmasi (bisa 27,9 km). Kini:
     * hanya bagian yang diketuk dipotong (sisa kiri/kanan tetap utuh); ada pilihan "Hapus seluruh ruas".
     * selalu ada konfirmasi dengan ukuran kerusakan: "Rel 27,9 km akan hilang · 2 lini terdampak" + sorotan merah di peta.
     * rel yang dipakai lini kereta -> peringatan nama lini; harus ketuk DUA KALI untuk menghapus. Stasiun yang kehilangan rel juga disebut.
     * tombol "↩ Urungkan" selama 12 detik setelah menghapus; lini yang terputus dilaporkan.
     * radius ketuk stasiun/depo mengikuti ukuran ikon, bukan 120-145 m tetap (rel dekat stasiun kini bisa dipotong).
 - SAMBUNGAN MULUS: ruas antar ketukan menjadi lengkung yang menyinggung arah rel yang ada (cabang Y keluar tangensial, perpanjangan
   lurus tetap lurus, tiba di rel lain tangensial), tiap ketukan lanjut mulus dari arah sebelumnya. Peringatan bila tikungan terlalu sempit
   atau belokan terlalu tajam. Mode "Bebas", "Sejajar" & "Ikuti jalan" tidak diubah. Radius tempel ke rel yang ada di layar sentuh 20 -> 30 px.
 - PEMBERSIH JARUM: titik ganda & spur (titik balik hampir 180°) dibuang saat rel dibangun, dan otomatis saat save lama dimuat.
 File berubah: js/14-rel-perbaikan.js (baru), js/02-game-inti.js (2 handler buldoser + radius), index.html, sw.js (v10).

Fase 1l (depo/pool kereta tersambung lewat rel) — unggah SEMUA isi zip ini (timpa). Buka game saat online sekali agar service worker v11 aktif.
 - Depo kereta kini melayani lini yang RELNYA TERSAMBUNG (ujung ke ujung, atau cabang dengan simbol Y; single <-> DT <-> DDT sama saja), sejenis rel & se-elevasi — bukan lagi "harus dilewati lini dalam 250 m". Depo di ujung rel di luar stasiun terakhir kini terhitung melayani lini itu.
 - Kereta pulang ke depo TERDEKAT (jarak menyusuri rel dari posisi kereta) yang tersambung & masih muat; keesokan harinya keluar di titik sambung terdekat pada lintasan lini. Antrean keluar dihitung per depo.
 - Panel depo menampilkan "Melayani lini: BK (1,1 km via rel)". Bila belum tersambung: ada petunjuk jarak celah ke rel terdekat.
 - Kereta tanpa depo otomatis dipindah ke depo terdekat yang tersambung saat save dimuat, saat depo dibangun, dan saat rel/depo berubah.
 - Toleransi sambungan = pencari jalur lini (ujung <= 12 m dari rel lain); simbol Y (las otomatis) tetap muncul bila <= 6 m.
 File berubah: js/02-game-inti.js, sw.js (v11), README.txt.
 - (1l, tambahan) BUS: saat pulang istirahat/perawatan/di luar jam, bus kini ke pool TERDEKAT dari posisinya sekarang yang masih muat (bukan selalu pool asal); pool asalnya ikut berpindah.

Fase 1m (laporan keuangan semua moda + rawat kereta dipotong dari kas tiap pergantian hari) — unggah SEMUA isi zip ini (timpa). Buka game saat online sekali agar service worker v12 aktif.
 - Keuangan > Laporan Keuangan > "Kinerja Untung / Rugi per Trayek" kini memuat bus, kereta, kapal & pesawat.
 - Pilihan filter: Semua Armada / Bus / Kereta / Kapal / Pesawat, plus ringkasan total (penumpang, tiket, BBM, rawat, potongan integrasi, bersih).
 - Info Tarif Integrasi (status, skema potongan, batas transfer, potongan hari ini per filter) + tombol Atur; tiap rute menampilkan potongan integrasinya sendiri.
 - Pencatatan baru per rute: BBM/energi kereta, kapal & pesawat, serta potongan integrasi (ikut tersimpan).
 File berubah: js/02-game-inti.js, js/13-tarif-integrasi.js, sw.js (v12), README.txt.

Fase 1n (hangar & perawatan kapal/pesawat) — unggah SEMUA isi zip ini (timpa). Buka game saat online sekali agar service worker v13 aktif.
 - Baru: js/15-hangar-perawatan.js. Tiap Port Pesawat punya hangar di sisi timur apron (kapasitas = 2 x gate; sudah termasuk saat membangun port, bandara lama otomatis dapat).
 - Di luar jam operasi rute, pesawat yang parkir di gate masuk hangar & dirawat (ikon disembunyikan, gate kosong), keluar lagi saat jam operasi mulai. Hangar penuh: pesawat tetap di apron, rawat +25%.
 - Kapal berlabuh & dirawat di dermaga pelabuhan.
 - Biaya: perawatan harian kapal/pesawat (0,08% harga unit) + biaya hangar (Rp 300 rb + 80 rb per slot) dipotong dari kas saat ganti hari; ikut tampil di Laporan Keuangan.
 File berubah: js/02-game-inti.js, js/15-hangar-perawatan.js (baru), index.html, sw.js (v13), README.txt.

Fase 1o (efisiensi grafis) — unggah SEMUA isi zip (timpa), buka online sekali agar service worker v14 aktif.
 - js/01-peta-maplibre.js: setIcon() tidak lagi menggambar ulang DOM bila ikon identik; setTooltipContent() dilewati bila teks sama (bus/kereta/pesawat/kapal sebelumnya memanggilnya tiap tick).
 - js/02-game-inti.js: tooltip kapal/pesawat diperbarui tiap 12 tick (bukan tiap tick); daftar untung/rugi per trayek hanya digambar ulang bila isinya berubah (filter tidak lagi "berkedip"/scroll tidak reset).
 - js/15-hangar-perawatan.js: pesawat yang hangarnya penuh mencoba lagi tiap 60 tick, bukan tiap tick.

Fase 1p (tanjakan/turunan rel, Rel Atas/Bawah, elevasi saat membuat lini) — unggah SEMUA isi zip (timpa), buka online sekali agar service worker v15 aktif.
 - Baru: js/16-rel-tanjakan.js. Berubah: js/02-game-inti.js, index.html, sw.js.
 - Tombol "🌉 Atas/Bawah" di bar elevasi mode Bangun Rel. OFF (bawaan): rel baru yang menempel ke ujung rel BEDA elevasi otomatis menyatu jadi tanjakan/turunan
   (350 m per level, ruas tanjakan dimulai dari titik sambung; terlalu pendek -> ditolak + info panjang minimal; kereta melambat 70%; stasiun tak bisa dibangun di tanjakan).
   ON: rel baru tidak menempel/menyatu ke rel elevasi lain (jalur di atas/bawah rel lain).
 - Simbol: gradasi warna + segitiga menunjuk sisi lebih tinggi + teks selisih level (mis. 0→+1), tampil di zoom >= 14.
 - Membuat lini: bar "Elevasi yang tampil" (pilih satu/lebih; sisanya redup & tidak bisa disentuh), lencana elevasi di label stasiun, dan pilihan bila stasiun beda elevasi bertumpuk.
 - Rel lama & cara membangun rel tidak diubah. Status tombol Atas/Bawah tidak disimpan (mati lagi saat game dibuka).

Fase 1q — unggah SEMUA isi zip (timpa), buka online sekali agar service worker v16 aktif.
 - Pilihan jenis peta: tombol 🗺️ di kiri atas peta (Terang / Berwarna / Satelit / Standar OSM), tersimpan. File baru: js/17-pilihan-peta.js (+ sw.js cache citra Esri).
 - Info bubble jangkauan saat edit lini bus: tombol "ℹ️ Info" (kiri bawah) bergantian Lengkap -> Ringkas (satu baris transparan) -> Sembunyi. File: js/12-jangkauan-halte.js.
 - Ikon penghubung (skybridge/JPO/terowongan/zebra) ukurannya mengikuti zoom (titik kecil saat jauh). File: js/02-game-inti.js.
 - Edit Rute Kereta: tambah Lambang/Kode (10 huruf), Warna Teks Lambang, Jam Awal/Akhir layanan, Kelompok Lini, dan pratinjau lambang.

Fase 1r — unggah SEMUA isi zip (timpa), buka online sekali agar service worker v17 aktif.
 - HEADWAY: tanpa menekan "Atur Per 5 Waktu", headway/jumlah bus kini SAMA SEHARIAN (sebelumnya otomatis memakai pola rush hour tersembunyi).
   Dua pilihan: "Satu nilai seharian" atau "Per 5 waktu". Form Edit Trayek punya pilihan Pola Jadwal. Save lama yang jadwalnya cuma pola otomatis dibaca sebagai "seharian". Tersimpan di save (bandMode).
 - GARIS: kait/loop di ujung lini sampai ~250 m dibuang, serpihan garis pendek (<70 m) yang membuat garis putus-putus dihapus, tikungan tajam dibulatkan (lajur paralel tidak menyembul di sudut).
 - MODE HEMAT: armada diperbarui tiap 0,4 dtk dengan transisi CSS linear (sebelumnya tanpa transisi = patah-patah). Gerak halus tidak lagi dimatikan.
 File berubah: js/02-game-inti.js, js/01-peta-maplibre.js, js/10-performa-offline.js, index.html, sw.js, README.txt.

Fase 1s — perbaikan peta offline hilang/kosong. Unggah SEMUA isi zip (timpa), buka online SEKALI agar service worker v18 aktif lalu tunggu ±1 menit sebelum menutup.
 - Penyebab: alamat potongan OpenFreeMap memuat nomor versi (tanggal) yang berganti berkala, sehingga potongan yang sudah diunduh tak dikenali lagi.
 - Kini potongan disimpan & dicari TANPA nomor versi (sw.js tileFirst/tileKey, js/11-diagram-rute.js normTile). Potongan lama otomatis dimigrasi saat SW baru aktif.
 - JANGAN tekan "Hapus semua peta tersimpan".
 File berubah: sw.js (v18), js/11-diagram-rute.js, README.txt.

Fase 1t — Cadangan peta offline ke FILE. Unggah SEMUA isi zip (timpa), buka online sekali (service worker v19).
 - Baru: js/18-peta-file.js. Di panel "Unduh Peta Offline" ada tombol "📤 Simpan peta ke file (.ntmap)" dan "📥 Pulihkan peta dari file".
 - File masuk folder Download (APK: Download/PO_Nusantara_Peta/), dibagi per ±50 MB: PetaOffline_TANGGAL-JAM_bagian01.ntmap dst. Pulihkan = pilih SEMUA bagian sekaligus.
 - Isi: potongan peta + style/ikon/huruf. Satelit (Esri) tidak ikut karena tidak bisa dibaca browser.
 File berubah: js/18-peta-file.js (baru), index.html, sw.js (v19), README.txt.

Fase 1u — perbaikan force close saat "Simpan peta ke file" di APK. Unggah SEMUA isi zip (timpa); service worker v20.
 - Penyebab: satu bagian ±50 MB dikirim sekaligus ke Android sebagai base64 (±67 MB) -> aplikasi mati. Kini ditulis per ±3 MB (writeFile lalu appendFile).
 - Pesan galat penyimpanan lebih jelas; info file yang dipilih tampil saat Pulihkan.
 File berubah: js/18-peta-file.js, sw.js, README.txt.

Fase 1v — peta tersimpan memuat lambat saat sinyal lemah/offline. sw.js v21.
 - Potongan peta yang TIDAK tersimpan tidak lagi ditunggu 9 detik per potongan: batas tunggu 4 dtk, offline = gagal seketika, 3x gagal beruntun = 30 dtk berikutnya langsung gagal (potongan tersimpan tetap instan).
 File berubah: sw.js, README.txt.

Fase 1w — pemuatan lebih cepat. sw.js v22.
 - js/01-peta-maplibre.js: hasil perapihan garis (collapseLine/tidyLine) disimpan per garis (memo); tidak dihitung ulang tiap gaya/lajur/zoom berubah. Dihitung ulang hanya bila koordinat garis berubah.
 File berubah: js/01-peta-maplibre.js, sw.js, README.txt.

Fase 1x — pemuatan peta/save lebih cepat. sw.js v23.
 - js/02-game-inti.js: cek POI ganda (osmPoiAdd) memakai indeks grid, bukan membandingkan dengan semua POI (sebelumnya O(n^2); makin lama makin lambat saat memuat peta/save).
 - js/11-diagram-rute.js: style peta "Berwarna" (liberty) ikut tersimpan saat unduh peta offline (sebelumnya hanya "Terang"), supaya peta tidak kosong bila jenis peta itu dipilih.
 File berubah: js/02-game-inti.js, js/11-diagram-rute.js, sw.js, README.txt.
 Catatan: jenis peta "Berwarna" perlu diunduh ULANG sekali agar sprite/huruf liberty tersimpan.

Fase 1y — tombol ⚙️ Pengaturan di bilah atas (membuka Pengaturan Game: Mode Hemat, 📊 Indikator Performa, dll.). Sebelumnya fitur ini ada di kode tetapi tidak punya tombol.
 - Indikator Performa kini juga menampilkan "muat X s" (waktu memuat save) dan "peta Y s" (sampai peta selesai tergambar).
 File berubah: index.html, js/10-performa-offline.js, sw.js (v24), README.txt.

Fase 1z — tombol "🗺️ Peta Rel Jawa" juga ada di bilah atas (sebelumnya hanya di Bangun > Studio Pembangunan Rel). Kedua tombol saling sinkron (ON/OFF).
 File berubah: index.html, js/02-game-inti.js, sw.js (v25), README.txt.

Fase 2a — Indikator Performa kini menampilkan profiler: baris kedua menunjukkan 4 fungsi yang paling banyak memakai waktu (ms per detik), mis. "simulateTick 420ms/d • m.setIcon 90ms/d", plus "macet total" (long task). Aktif otomatis saat 📊 Indikator Performa dinyalakan (⚙️ Pengaturan).
 File berubah: js/10-performa-offline.js, sw.js (v26), README.txt.

Fase 2b — optimasi beban simulasi berdasarkan profiler Fase 2a (FPS 1-5 pada 152 unit). sw.js v27.
 - js/02-game-inti.js:
   * Elevasi kereta (getTrainCurrentElevation) sebelumnya memindai SEMUA titik rel tiap dipanggil (beberapa kali per kereta per tick) -> kini di-cache per (lini, posisi) dan otomatis dibuang bila rel/lini/stasiun berubah; titik rel jauh disaring dengan kotak sebelum hitung jarak.
   * Pengaturan jadwal bus (getRouteActiveBandSetting / getRequiredActiveBusesForHeadway) dihitung sekali per rute per tick (sebelumnya ~5x per bus per tick). Memo hanya hidup selama satu tick.
   * Cek perlintasan sebidang: daftar kereta dihitung sekali per tick + saringan kotak sebelum map.distance.
   * Pencarian depo per bus memakai tabel (Map) per tick; findNearestDepotWithSpace tidak lagi menghitung isi depo bila tidak perlu.
   * advanceDeadhead memakai panjang ruas ter-cache (sebelumnya map.distance untuk semua ruas jalur OSRM tiap tick per bus).
   * updateHUD: teks hanya ditulis ke DOM bila berubah; lencana tab ~1x/detik; total keuangan dihitung sekali per HUD (sebelumnya 2x).
   * refreshStationTransitBubbles: saringan kotak sebelum map.distance (POI x halte).
   * Arah ikon bus/kereta dibulatkan 2 derajat -> ikon jarang digambar ulang di tikungan landai.
 - js/10-performa-offline.js: profiler kini juga mengukur simulateTrainTick, simulateAirSeaTick, updateTabBadges, getTodayFinancialTotals, checkBusWaitingAtLevelCrossing, spawnWaitingPassengersAtStops.
 Perilaku game tidak berubah. File berubah: js/02-game-inti.js, js/10-performa-offline.js, sw.js (v27), README.txt.

Fase 2c — putaran optimasi kedua (dari profiler Fase 2b: simulateTick ~400ms/d, simulateTrainTick ~150ms/d, spawnWaitingPassengersAtStops ~96ms/d). sw.js v28.
 - js/02-game-inti.js:
   * spawnWaitingPassengersAtStops: indeks halte->rute dibuat sekali per panggilan (sebelumnya tiap halte & tiap tautan POI memindai semua rute x semua node).
   * simulateTrainTick: lini dicari lewat tabel (Map) per tick, daftar stasiun-di-lini disimpan per tick, dan stasiun/kereta lain yang jelas >1 km disaring dengan kotak sebelum map.distance.
 - js/01-peta-maplibre.js: map.distance([lat,lng],[lat,lng]) tanpa membuat objek baru (rumus sama persis).
 Perilaku game tidak berubah. File berubah: js/01-peta-maplibre.js, js/02-game-inti.js, sw.js (v28), README.txt.


Fase 2d (performa, gameplay tidak diubah) — unggah SEMUA isi zip ini (timpa). Buka game saat online sekali agar service worker v29 aktif.
 - js/01-peta-maplibre.js: ikon bus/kereta yang hanya berubah sudut putar tidak lagi dibongkar-ulang; ikon di luar layar digambar saat terlihat.
 - js/02-game-inti.js: timeStrToMinutes ber-cache; hitungan subsidi kota, daftar halte/stasiun, dan spawn penumpang kereta dipercepat (hasil sama); Daftar Lini/Armada diperbarui tiap ~3,6 dtk.
 File berubah: js/01-peta-maplibre.js, js/02-game-inti.js, sw.js (v29), README.txt.

Fase 2e — Edit lini penuh untuk KERETA, PESAWAT, KAPAL + info kebutuhan armada otomatis (seperti bus). Unggah SEMUA isi zip (timpa), buka online sekali agar service worker v30 aktif.
 - Kartu lini kereta: tombol "Info Rute" + "✏️ Edit" (langsung mode edit penuh). Edit kereta kini juga bisa ganti JENIS LINI (KRL/MRT/Trem/KA Lokal/KA Jarak Jauh/HSR; dicek kecocokan jalur rel stasiun), dan stasiun bisa DISISIPKAN di posisi mana saja (pilihan "Di akhir / Di awal / Setelah N", juga untuk "Ketuk Peta").
 - Pesawat & Kapal: tombol "✏️ Edit" di Daftar Lini dan tab Daftar -> ubah nama, asal, tujuan, tarif, interval, jam layanan. Ganti asal/tujuan memindahkan unit ke asal baru & menghitung ulang jalur laut.
 - Kebutuhan armada otomatis: kartu lini menampilkan "Butuh N Set/unit • punya X"; di form edit kereta/pesawat/kapal dan form buat rute pesawat/kapal angkanya langsung berubah saat headway/interval, jam, jenis, atau urutan stasiun diubah (siklus = waktu tempuh + henti + putar di ujung, dibagi headway).
 File berubah: js/19-edit-lini-semua-moda.js (baru), js/02-game-inti.js, index.html, sw.js (v30), README.txt.

Fase 2f — Unggah SEMUA isi zip (timpa), buka online sekali agar service worker v31 aktif.
 - Tombol "✏️ Edit" kereta/pesawat/kapal kini membuka jendela bergaya Edit Trayek bus: nama, signage, kelompok, tarif (+skema tarif KA), jenis lini, mode headway / jumlah unit manual, Pola Jadwal (sama seharian / per 5 waktu), jam layanan, kebutuhan armada per waktu, armada terpasang (beli/tarik), urutan stasiun (tambah di posisi mana saja, ketuk peta, geser, gandakan, balik, loop). Perubahan baru berlaku saat Simpan; Batal tidak mengubah apa pun.
 - Jadwal Keberangkatan Seharian (24 jam) di Info Rute kereta, dan Info & Jadwal baru untuk rute pesawat/kapal.
 - Pola per 5 waktu dipakai simulasi: kuota unit yang dilepas dari depo/gate mengikuti target waktu itu; jarak antar keberangkatan mengikuti headway waktu itu.
 - Perbaikan: mode Otomatis di "Pilih Stasiun Rute di Peta" hanya memasukkan stasiun yang benar-benar di jalur itu (jenis rel sama, elevasi sama, menempel <=30 m). Simpan lini kereta ditolak bila ada ruas yang belum tersambung rel.
 - Gedung Stasiun Terpadu: di inspektur stasiun, bila >=2 stasiun terintegrasi (satu kompleks / dihubungkan penghubung). +15% penumpang, biaya sekali + perawatan harian, tersimpan di save.
 File: js/20-editor-semua-moda.js, js/21-gedung-stasiun.js (baru), js/19, js/02, index.html, sw.js.

Perbaikan sinyal (rel paralel): kereta tidak lagi berhenti "Sinyal merah / menunggu peron" karena kereta atau stasiun di rel LAIN yang hanya berdekatan di peta. Sinyal, petak blok, dan antrean peron kini hanya menghitung kereta/stasiun yang benar-benar berada di jalur yang sama (toleransi 12 m; konstanta SAME_TRACK_TOL_M).
 File: js/02-game-inti.js, sw.js (v32). Buka game saat online sekali agar service worker baru aktif.

Fase 2g — Upgrade jalur rel (Single -> DT -> DDT). Unggah SEMUA isi zip (timpa), buka game saat online sekali (service worker v33).
 - Baru: js/22-upgrade-rel.js. Di Alat Bangun Rel ada tombol "⬆️ Upgrade" (ketuk rel; pintasan keyboard 6) dan "⬆️ Lini" (pilih lini langsung).
 - Cakupan: "Ruas ini" atau "Seluruh rel yang dilalui lini X". Bila lini hanya memakai sebagian rel panjang, rel dipecah dan hanya bagian itu yang di-upgrade.
 - Target DT atau DDT (boleh loncat Single -> DDT). Biaya = selisih biaya bangun per km (elevasi & jenis rel). Bagian yang sudah >= target dilewati. Tombol Urungkan 12 detik (uang kembali).
 File berubah: js/22-upgrade-rel.js (baru), js/02-game-inti.js (alat UPGRADE), index.html, sw.js.

Fase 2g (perbaikan blok sinyal): petak antar stasiun yang panjang (mis. Whoosh, puluhan km tanpa stasiun) kini dibagi jadi blok sinyal ~2,5 km. Sebelumnya hanya SATU kereta per arah boleh ada di seluruh petak, sehingga kereta tertahan "sinyal merah" oleh kereta yang berpuluh km di depan. Kini hanya kereta di blok yang sama yang menahan; jalur tunggal tetap melarang kereta berlawanan arah pada rentetan blok jalur tunggal yang bersambung. File: js/02-game-inti.js, sw.js (v34).

Fase 2h — Performa HP kentang. Unggah SEMUA isi zip (timpa), buka game saat online sekali (service worker v35).
 - Simulasi kereta ~2x lebih cepat per tick (elevasi & jumlah jalur memakai indeks grid, jendela jalur di-cache, ikon kereta tidak dibangun ulang bila tampilan sama).
 - Marker kereta kini ikut dijarangkan di Mode Hemat (sebelumnya hanya bus/armada).
 - Baru: js/23-mode-kentang.js + opsi "Mode Kentang" di Pengaturan: tanpa bayangan/blur/animasi, marker dijarangkan 800 ms, resolusi peta 0,75x, anggaran waktu simulasi 70 ms per siklus. Aktif otomatis bila FPS rata-rata < 22 (sekali per perangkat).
 File: js/02-game-inti.js, js/10-performa-offline.js, js/23-mode-kentang.js (baru), index.html, sw.js.

Fase 2i (sinyal, lanjutan): (1) kereta satu lini kini memakai URUTAN JALUR (bukan arah kompas) untuk menentukan siapa di depan -> tidak lagi saling tunggu di tikungan/putar balik terminal; (2) arah kereta di blok ditentukan dari urutan stasiun (pasti), bukan arah kompas lokal; (3) blok sinyal 1 km (sebelumnya 2,5 km); (4) penanda penyebab sinyal merah (tr._why). File: js/02-game-inti.js, sw.js (v36).

Fase 2j — Headway kereta dijaga. Unggah SEMUA isi zip (timpa), buka game sekali saat online (service worker v37).
 - Baru: js/24-headway-kereta.js. (1) Penahanan di peron: kereta yang tiba terlalu rapat di belakang kereta lini yang sama ditahan sampai jaraknya = headway (stasiun ujung: penuh; stasiun lain: min 50%). Kereta yang tertahan sinyal tidak dipercepat/ditahan lagi. Tidak dilakukan di rel jalur tunggal atau stasiun bersama lini lain berperon <3 (agar tidak menutup rel kereta lain).
 (2) Kelebihan armada (lebih banyak dari kebutuhan headway) standby di depo setelah menurunkan penumpang di ujung lini, keluar lagi otomatis bila headway dikecilkan. Bisa dimatikan: Pengaturan > Armada Kelebihan Standby di Depo.
 (3) Tombol Pengaturan > Rapikan Jarak Kereta Sekarang (sebar merata; memindahkan kereta secara instan, bisa menimbulkan antrean sinyal sesaat).
 - Status kereta menampilkan "menunggu jadwal headway". File: js/02-game-inti.js, js/10-performa-offline.js, js/24-headway-kereta.js (baru), index.html, sw.js.


Fase 2k: Pulihkan peta dari file (.ntmap) dipercepat: baca per blok 4 MB + tulis ke cache paralel, progres menampilkan persen dan perkiraan sisa waktu.

Fase 2l: Save diperkecil (koordinat 6 desimal, JSON padat, disusun per bagian) agar tidak gagal "memori penuh" di HP; penyimpanan tidak lagi gagal bila localStorage penuh (IndexedDB cukup); pesan galat lebih jelas.

Fase 2m: Peta offline: service worker kini juga mencari huruf (glyph) & ikon (sprite) di cache style (tempat Unduh Peta menyimpannya) sehingga peta vektor tidak kosong saat offline; error ikon/huruf tidak lagi memindah ke peta cadangan OSM.

Fase 2n: Stasiun dilewati + Peron Tambahan Otomatis (js/25-peron-otomatis.js): editor rute baru & info/edit lini menampilkan stasiun yang dilewati (lingkaran di peta), tombol +Peron per stasiun dan "Tambah Peron Otomatis" (min. 3 peron agar ekspres bisa menyalip).

Fase 2o: (1) Save/Unduh tahan error: bagian data rusak (referensi melingkar, kereta/bus tanpa model/rute) diperbaiki otomatis, pesan galat menyebut penyebab asli; perbaikan file penyimpanan IndexedDB yang sempat ganda. (2) HUD "Penumpang Hari Ini" = penumpang hari berjalan, dihitung ulang tiap ganti hari.

Fase 2p: Save anti-gagal: tiap bagian data disusun terpisah; bagian yang tidak bisa dijadikan JSON (TypeError Illegal invocation, referensi melingkar, objek peta/DOM) dibersihkan otomatis jadi data murni atau memakai salinan terakhir yang baik; save pelabuhan/bandara tidak lagi menyertakan penanda peta; toast menyebut bagian yang diperbaiki.

Fase 2q (gedung stasiun terintegrasi + peta offline-first)
- Gedung: klik label gedung di peta -> panel arus transit (dari titik mana ke mana), anggota, tenant, tombol "Gabungkan ke bangunan".
  Penghubung (JPO/skybridge/terowongan/zebra) di antara anggota gedung dihapus otomatis (40% biaya kembali), save lama dimigrasi.
  Stasiun/halte yang berdempetan (<=130 m) bisa digabung. Denah tenant dinamis menutup peta; tombol 👁️ menampilkan peta kembali.
- Peta: potongan/style/font tersimpan SELALU dipakai dulu. Internet hanya untuk potongan yang belum ada (maks 4 bersamaan, tunggu 3 dtk,
  2x gagal -> istirahat 45 dtk) dan pembaruan style paling sering 12 jam sekali saat koneksi bagus. Koneksi lemah: file game langsung dari salinan.
- sw.js VERSION nt-v44 (buka game sekali saat online agar aktif).

Fase 2r
- Palang KA: bus hanya menunggu di perlintasan sebidang NYATA (jalur bus memotong rel Elevasi 0 <=20 m), bukan sekadar berdempetan dalam radius 235 m.
- Gedung terintegrasi: jangkauan gabung 200 m (+ halte/stasiun yang tersambung penghubung berapa pun jaraknya). Hanya darat; bandara/pelabuhan
  tidak ikut gedung, penghubung ke kapal/pesawat tetap berupa jembatan. sw.js nt-v45.

Fase 2s
- Stasiun/halte berdempetan tidak lagi menimpa yang sudah ada: stasiun baru tetap di titik yang diketuk dengan nama unik, otomatis satu kompleks
  dan otomatis bergabung ke gedung terintegrasi terdekat (<=200 m). Halte: ambang "sama dengan halte terpilih" 95 m -> 15 m, reuse saat finalisasi 25 m -> 6 m.
  Ketukan pada marker stasiun saat alat Stasiun memakai titik jari, bukan titik stasiun lama. sw.js nt-v46.
- Halte balik arah: ketukan <=30 m dari halte yang sudah dipilih di rute = peron seberang (nt-v47).

Fase 2u (PP dengan titik putar)
- Rute PP dibaca 2 terminus: titik putar otomatis (halte tempat urutan halte berbalik) atau pilihan pemain (editor trayek -> kartu "Pola & Titik Putar", route.turnStopId). Rute Loop tetap 1 terminus.
- Bus menunggu giliran sebentar di titik putar; saat jam habis/perawatan bus pulang ke depo dari titik putar.
- Penumpang naik hanya bila tujuan tercapai sebelum bus kembali ke halte yang sama (searah); kalau bus arah sebaliknya lebih cepat, menunggu bus itu.
- File baru js/26-pp-titik-putar.js, sw.js nt-v48.

Fase 2v (jadwal slot headway - TAHAP 1: BUS)
- Slot berangkat tetap di titik awal & titik putar (PP). Tiba lebih awal = menunggu slot, telat = slot berikutnya. Jam tiba halte diturunkan dari slot (jadwal halte).
- Rotasi: saat armada tidak dibutuhkan, yang paling lama bertugas pulang garasi dulu; yang paling lama istirahat berangkat dulu.
- Statistik tepat/telat/kosong per trayek: kartu "Jadwal Hari Ini" di editor trayek, badge di daftar trayek, ringkasan harian di kotak pesan.
- File baru js/27-jadwal-slot.js, sw.js nt-v49. Tahap 2 (kereta, sinyal tetap aktif) & tahap 3 (pesawat/kapal) menyusul.

Fase 2w
- Kalkulasi armada: siklus nyata (kecepatan efektif 0,765x, henti 0,6 mnt/halte, margin telat 8%) + cadangan 15% (min 1): "N jalan + R cadangan = ideal".
- Beli bus tanpa trayek: dealer -> "Pool Cadangan (tanpa trayek)" (disimpan di garasi/pool). Trayek yang kekurangan bus / ada slot kosong otomatis
  meminjam bus pool (model sama dulu, lalu kelas sama) dan dikembalikan saat tidak dibutuhkan. File baru js/28-armada-cadangan.js.
- Penghubung ke gedung terintegrasi: sambung ke salah satu titik anggota (atau ketuk label gedung saat memasang penghubung) = tersambung ke semua titik di gedung
  (hanya darat; bandara/pelabuhan tetap jembatan biasa). Daftar penghubung luar ada di panel gedung. sw.js nt-v50.

Fase 2x
- Bus keluar garasi sebelum jam operasional (<= 60 mnt) sebesar waktu tempuh garasi -> titik awal, tiba tepat slot pertama.
- Estimasi waktu tempuh garasi memakai panjang jalan nyata (cache rute jalan) atau garis lurus x1,4, kecepatan simulasi 0,85x, +2 mnt margin. sw.js nt-v51.

Fase 2y (jadwal slot - TAHAP 2: KERETA)
- Slot berangkat tetap di stasiun ujung (awal & putar). Kereta tiba lebih awal menunggu di peron; telat berangkat di slot berikutnya. Sinyal & petak tetap berlaku:
  di jalur tunggal / stasiun <3 peron yang dipakai lini lain kereta TIDAK menahan di peron, jadwal tetap dicatat (tepat/telat).
- Kartu "Jadwal Hari Ini" (tepat/telat/kosong) di detail lini kereta + ringkasan harian di kotak pesan.
- Kebutuhan ideal "N jalan + R cadangan" di detail lini; Dealer kereta: "Pool Cadangan (tanpa lini)". Lini yang kurang meminjam otomatis (model sama -> layanan sama),
  keluar lewat depo; pinjaman pulang ke pool saat tidak dibutuhkan/malam. File baru js/29-kereta-cadangan.js, sw.js nt-v52.

Fase 2z (jadwal slot - TAHAP 3: PESAWAT & KAPAL + panel jadwal baru)
- Pesawat/kapal: slot berangkat tetap di dua ujung rute (jam rute/interval), tiba awal menunggu, telat ke slot berikutnya; yang paling lama menunggu di gate/dermaga berangkat dulu.
  Gate/landasan/dermaga tetap diatur seperti sebelumnya.
- Pool Cadangan: tab Armada pesawat/kapal -> tombol "📦 Pool" (disimpan di hangar/buoy). Rute yang kekurangan meminjam otomatis (model sama dulu), dikembalikan saat tidak dibutuhkan.
- Panel "Jadwal" seragam (bus, kereta, pesawat, kapal): bar tepat/telat/kosong, ketuk untuk menyaring, Hari ini/Kemarin, armada ideal + pool, tombol "＋ Cadangan", rincian bisa dilipat.
- File baru js/30-jadwal-udara-laut.js, js/31-panel-jadwal.js; sw.js nt-v53.

Fase 2aa (enteng + seru)
- Enteng: palang kereta di-cache (sel ~5 m), jendela jalur kereta di-cache, kendaraan di luar layar tidak menyusun ikon/tooltip (LOD),
  HUD tiap 200 ms & animasi pejalan/penghubung bergantian, gambar denah gedung dibuat ulang lebih jarang & tidak saat peta digeser,
  simpan otomatis ditunda/digabung (saat idle, tidak saat peta bergerak, langsung saat app ke latar belakang). File js/32-performa-lanjutan.js.
- Seru: Papan Jadwal di halte & stasiun (js/34-papan-jadwal.js); Event kota acak (konser, pertandingan, pasar malam, car free day, banjir) menggeser
  permintaan di sekitar lokasi; Kartu langganan; Tarif per jarak untuk trayek bus (editor trayek). Tombol "🎫 Kartu & Event" (js/33-kartu-event.js). sw.js nt-v54.

Fase 2ab (performa ringan + Info performa)
- Elevasi rel di-memo per kereta; penumpang stasiun dihitung minimal tiap 0,5 menit game (total sama).
- Tombol ⏱ (kiri bawah): FPS, ms simulasi per tick (kereta/lainnya), tugas panjang browser, marker terlihat. Tombol Salin untuk melapor. js/35-info-performa.js, sw.js nt-v55.
- Cara uji tanpa GitHub: lihat catatan di chat (Netlify Drop / Cloudflare Pages / server lokal).

Fase 2ac (UI tahap 1): palet alat bangun tetap di sub-bar (Halte/Rel/Stasiun/Bandara-Pelabuhan/Depo/Hapus, ganti alat tanpa kembali ke menu); Pesawat+Kapal digabung jadi satu chip "Udara & Laut"; info halte/bus/stasiun/depo/lini muncul sebagai lembar tepat di bawah baris tab (peta tetap terlihat, tombol ← Kembali, ketuk tab menutupnya). File baru: js/36-dock-ui.js. sw nt-v56.

Fase 2ad (UI tahap 2): baris tab pindah ke kiri (rel ikon) di HP, tombol "⇄ Atas/Kiri" di header untuk kembali ke tata letak lama; saat menggambar/mengedit lini bus muncul strip jenis halte (Lv.1-9 + harga) melayang di atas panel, jadi tidak perlu ke tab bawah. File baru: js/37-rel-tab-halte.js. sw nt-v57.

Fase 2ae (Peta Grafis kelompok trayek/lini) — unggah SEMUA isi zip (timpa), buka online sekali agar service worker nt-v58 aktif.
 - Baru: js/38-peta-skema.js. Berubah: js/11-diagram-rute.js (tombol), index.html, sw.js (nt-v58).
 - Tab Trayek (bus & kereta): header tiap kelompok kini punya tombol "🖼️ Peta Grafis" (juga di jendela "🗺️ Diagram").
 - Hasilnya gambar PNG ala peta jaringan transit: garis rute berwarna (sudut 45°/90°, lini sejalur digambar berdampingan),
   nama halte/stasiun, lencana lini di ujung rute, penanda transit, nama kota/kabupaten yang dilewati (di peta + daftar "Melewati" per lini),
   nama laut/selat, kompas, skala, legenda, dan latar daratan/laut.
 - Pilihan: Nama (Semua / Ujung & transit), Latar (Daratan bersih / Peta samar / Polos), Ukuran (Standar 1600 px / Tajam 2400 px).
 - Simpan: tombol "⬇ Simpan PNG" (browser: folder Download; APK: Download atau Dokumen/PO_Nusantara), "📤 Bagikan" bila didukung, atau tekan lama gambar.
 - Latar daratan diambil dari petak OpenStreetMap (butuh internet; petak disimpan service worker). Tanpa internet peta tetap jadi tanpa daratan.
 - Hanya tampilan: tidak mengubah simulasi / data save.

Fase 2af (Peta Grafis: titik transit antarmoda + POI) — unggah SEMUA isi zip (timpa), buka online sekali agar service worker nt-v59 aktif.
 - Baru: js/39-transit-info.js. Berubah: js/38-peta-skema.js, index.html, sw.js (nt-v59).
 - PETA: lencana kecil di halte yang bisa pindah moda: KRL, LRT, MRT, KAJJ, KA (lokal/bandara), W (Whoosh), BDR (bandara), PLB (pelabuhan),
   TRM (terminal bus), serta AKAP / AKDP / TRS (Transum) / MKT (Mikrotrans) bila ada rute KELOMPOK LAIN yang berhenti di halte yang sama.
 - LEGENDA: kunci lencana + daftar "Titik Transit Antarmoda" per halte (KAJJ cukup ditulis KAJJ; KRL/LRT/MRT/KA lokal/Whoosh disebut nama lin/lininya;
   bandara, pelabuhan, terminal disebut namanya + jenis trayek) dan daftar "POI di Sekitar Halte" (RS, mal, kampus, pasar, kantor pemerintah, dst.).
 - Sumber transit: (1) data game kamu (stasiun & lini kereta, bandara/pelabuhan buatan, rute bus kelompok lain) = prioritas; (2) data dunia nyata bawaan
   di js/39-transit-info.js (array RAW, koordinat PERKIRAAN, dicocokkan dengan radius + nama halte) hanya melengkapi moda yang belum ada di game.
   Mau menambah/mengoreksi titik: tambah/ubah baris di RAW. Sumber POI: POI game (OSM yang termuat saat peta dijelajahi online + daftar bawaan).
 - Pilihan baru di bar atas Peta Grafis: Transit = Game + nyata / Game saja / Mati; POI = Legenda / Peta + legenda / Mati.
 - Hanya tampilan: tidak mengubah simulasi / data save.


Fase 2ag — Peta Grafis dirapikan + tata letak "Garis lurus" (gaya peta jaringan KAI Commuter). Unggah SEMUA isi zip (timpa); buka game saat online sekali agar service worker v60 aktif.
 - Penanda transit: lingkaran besar yang bertumpuk diganti kapsul rapi melintang jalur (peta geografis) / lingkaran kecil seragam (garis lurus).
 - Halte SEARAH (rute melingkar, atau halte tanpa peron seberang di rute PP): panah kecil samar pada jalur menunjukkan arah.
 - Legenda: kata "Kelompok" dihapus, langsung nama kelompoknya (juga "(kelompok lain)" pada kunci lencana).
 - Tombol baru "Tata letak": 🗺️ Geografis | 📏 Garis lurus. Garis lurus = jalur 0°/45°/90°, jarak antarhalte disetarakan, nama halte miring 45°, latar putih, header biru.
 File berubah: js/38-peta-skema.js, js/39-transit-info.js, js/11-diagram-rute.js, sw.js, README.txt.


Fase 2ah — unggah SEMUA isi zip (timpa); buka game saat online sekali agar service worker v61 aktif.
 - Peta Grafis: titik transit KOMUTER/LOKAL (KRL, MRT/LRT, KA Lokal/Trem), TRANSUM, MIKROTRANS & WHOOSH kini memakai SIMBOL LINI/RUTE-nya sendiri
   (teks + warna lini, mis. "Bk4", lini KRL Cikarang) di peta dan di legenda — bukan lencana "TRS"/"MKT"/"KRL". AKAP, AKDP, KAJJ, bandara, pelabuhan, terminal tetap lencana moda.
 - APK: lembar info yang menempel di bawah tab (Fase 2ac) dimatikan karena menutupi baris tab (tab tak bisa digeser). Hanya baris tab yang menempel di bawah;
   semua menu lain (Kartu & Event Kota, info halte/bus, dst.) kembali jadi pop up biasa dengan tombol ✕.
 File berubah: js/36-dock-ui.js, js/38-peta-skema.js, js/39-transit-info.js, css/style.css, sw.js, README.txt.

Fase 2ah (tambahan): toolbar Peta Grafis punya pilihan "Simbol": Lini (game + nyata) = simbol lini buatan pemain, dunia nyata sebagai pelengkap · Buatan pemain = hanya simbol yang kamu atur di game (dunia nyata kembali lencana moda) · Lencana moda = gaya lama (KRL/TRS/MKT).
