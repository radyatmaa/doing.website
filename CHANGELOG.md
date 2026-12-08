# Catatan perubahan

## Setelah v1.0 (7–8 Des 2026)
- Situs: tombol "Unduh company profile (PDF)" di Beranda, Studio, dan footer diganti "Company profile" yang membuka halaman Profil perusahaan (unduh PDF ada di sana). Section Company profile di Studio kini langsung menampilkan flipbook.
- Jadwal & Kurva S: panel Waktu pelaksanaan dengan tanggal mulai (MC0/W0, progres 0%) dan tombol tambah/kurangi minggu. W1 = 7 hari pertama sejak tanggal mulai; tanggal minggu berikutnya mengikuti. Tabel seksi × minggu memuat kolom MC0 dan tanggal tiap minggu.
- Kalender & material: hari dengan Laporan Harian otomatis bertanda selesai dengan volume LH, sisa volume dibagi ke rencana ke depan; ringkasan belanja dikurangi PO dan MR berjalan; tombol buat MR dari rentang belanja; tab Biaya mingguan (RAP rencana vs RAPL nyata).
- Sitemap/llms buatan server tidak lagi memuat proyek dan jurnal contoh (Rumah Lorem dkk.).
- Master data › AHSP master: Head/CEO dapat menambah **kategori AHSP sendiri** (kode, nama, untuk RAB atau RAP). Kategori baru langsung muncul di AHSP master, AHSP proyek (Panggil dari master), pilihan set RAB/RAP, DHSP master, dan Kalender & material.
- Sub menu dan tab tidak lagi digulir ke samping: semua item tampil bertumpuk, item aktif ditandai blok hitam.
- Alur data: kode AHSP yang diketik di RAB/RAP otomatis disalin dari master ke proyek bila belum ada; Permintaan Material (MR) mengisi otomatis dari Kalender & material (RAB × AHSP proyek × jadwal, satuan beli riil); periode MR mengikuti jumlah minggu jadwal (tidak lagi terbatas P1–P6). Kajian alur di `docs/alur-master-perencanaan-konstruksi.md`.
- Mode perusahaan (tanpa proyek aktif) dan mode proyek; halaman perusahaan tidak memakai proyek aktif, rekap tetap dari semua proyek.
- Master data tidak lagi menampilkan data proyek aktif; harga bawaan berkode JKT (Jakarta), tanpa sorotan kuning.
- RAPL pindah ke menu Konstruksi. CEO dapat menghapus RAB proyek (dijaga juga di server).
- Data portal pindah ke `doing-data/` di luar `public_html` (migrasi otomatis); deploy ulang tidak lagi mereset kata sandi/data. Berkas publik CMS dipulihkan otomatis setelah deploy.
- 2FA hanya di perangkat baru (perangkat tepercaya 30 hari, bisa dilupakan di menu Keamanan); ganti/reset kata sandi memerlukan kode 2FA.
- Kalender & material memakai AHSP master bila analisa belum dipanggil ke proyek; editor AHSP master dan DHSP menyegarkan diri saat pustaka besar selesai dimuat.
- Profil perusahaan: flipbook A5 tegak (buka/tutup, klik, seret, keyboard) dengan tombol unduh di kiri. Gambar halaman dibuat portal dari PDF (pdf.js lokal di `portal/assets/vendor/pdfjs`) dan dimuat malas di situs.
- Perencanaan › Kalender & material: kalender proyek, jadwal mingguan → harian (format LEIS), breakdown material per pekerjaan AHSP, material per tanggal, ringkasan belanja dengan rentang dan waktu kirim yang bisa diatur; kartu minggu ini di Dashboard proyek.
- Master data: database biaya do/ing 2026 (AHSP PUPR CK, AHSP Jakarta, AHSP RAP do/ing, harga 4 kota, material riil) bisa dimuat sekali klik; tambahan harga lokasi saat memanggil harga kota; master disunting langsung hanya oleh Head & CEO; usulan material/harga baru dengan persetujuan Team Leader/Head/CEO; AHSP master besar dimuat saat dibutuhkan dan disimpan per analisa.
- Keamanan portal: wajib ganti kata sandi, aturan sandi kuat, 2FA dengan kode cadangan, kunci akun setelah salah berulang, sesi keluar otomatis, enkripsi data sensitif, cadangan terenkripsi harian 23.59 WIB (PR #17).
- Kolom CAPTCHA membuka keyboard huruf di HP (PR #16).
- Urutan menu samping bisa diatur per pengguna, menu Perusahaan selalu tampil penuh (PR #15).
- Tampilan portal monokrom, ikon garis, pencarian cepat `Ctrl+K` (PR #14).
- Penulisan merek diseragamkan menjadi "do/ing architecture" (PR #13).
- Situs publik bergaya gambar kerja arsitektur hitam-putih, termasuk pop-up tim "Studio Dossier" (PR #9–#12).

## V1.0 — Portal internal siap rilis
- Portal internal tanpa data demo: tidak ada proyek, harga, AHSP, klien, atau dokumen contoh. Pemilik mengisi data bersih lewat impor Excel.
- Keadaan kosong di seluruh halaman proyek ("Belum ada proyek. Buat proyek di Daftar proyek.").
- Proyek: RAB, RAP, AHSP, DHSP, harga dasar per kota, jadwal dan kurva S, kontrak, pengawasan.
- Konstruksi: laporan harian, mingguan, bulanan, absensi, opname, material, inspeksi, NCR, perubahan, berita acara.
- Pengadaan, finance (tagihan, pajak, arus kas, kas kecil), HR, administrasi, dan serah terima.
- Tingkat perusahaan: finance, HR (karyawan, absensi, gaji), administrasi (surat, legalitas, aset, kontrak), CRM, klien.
- Akses berjenjang (CEO, Head, Team Leader, Staff), alur persetujuan, tanda tangan elektronik, dan laporan PDF.
- Server PHP 8.3 + SQLite dengan sinkronisasi antrean dan kerja luring.
- Label versi "v1.0" di menu samping portal.
