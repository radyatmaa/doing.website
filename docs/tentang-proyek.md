# Tentang proyek: website & portal do/ing architecture

Versi: **1.0** · Desember 2026

## 1. Latar belakang

do/ing architecture adalah studio **Design & Build** kecil di Jakarta. Satu tim mengerjakan desain dan pembangunannya. Proyek ini punya dua tujuan:

1. **Mencari klien.** Situs publik yang cepat, jelas, dan mudah ditemukan Google maupun asisten AI. Pembeda utamanya, layanan Design & Build satu pintu, dijelaskan di halaman Proses.
2. **Menjalankan usaha.** Portal internal untuk mengelola proyek dari penawaran sampai serah terima, sekaligus administrasi perusahaan: keuangan, karyawan, legalitas, dan aset.

Pemilik bukan programmer. Karena itu kode dibuat sederhana: file statis yang bisa diunggah langsung ke Hostinger, ditambah sedikit PHP untuk login dan penyimpanan data.

## 2. Situs publik

| Halaman | Isi |
|---|---|
| Beranda | Hero, tombol lihat proyek / diskusi / unduh company profile, proyek pilihan, ringkasan proses, form brief |
| Proyek | Daftar portofolio dengan filter tipe dan lingkup; halaman detail dibuat dari portal |
| Layanan | Design & Build, jasa arsitek, kontraktor rumah, renovasi, desain interior (halaman SEO) |
| Proses | Tahapan Design & Build, termin pembayaran, FAQ |
| Studio | Arti nama, pendekatan kerja, tim, nilai studio, unduh company profile |
| Jurnal | Artikel, ditulis dan diterbitkan dari portal |
| Kontak | WhatsApp, email, alamat, form brief proyek |
| Profil perusahaan | Ringkasan studio yang bisa dicetak atau diunduh sebagai PDF |

**Bahasa dan SEO:**
- Semua halaman tersedia dalam ID dan EN, dengan hreflang.
- JSON-LD, `sitemap.xml`, `robots.txt` yang ramah bot AI, `llms.txt`, dan `llms-full.txt`.

**Form brief:**
- Dikirim ke `form/brief.php`, yang mengirim email dan menyimpan salinan CSV yang terkunci.
- Ada perlindungan anti-spam.

**Konten dinamis:**
- Portofolio, jurnal, tim, dan company profile dikelola di portal (**Jurnal & situs**).
- Server menulis ulang `assets/data/*.js`, `assets/files/company-profile.pdf`, serta halaman detail proyek dan artikel.

**Tampilan:**
- Hitam-putih, dirancang untuk desktop 1440 px dan ponsel 390 px.
- Di ponsel, daftar panjang menjadi carousel geser dan footer bisa dilipat.

## 3. Portal internal

Menu dibagi dua: **Perusahaan** (lintas proyek) dan **Proyek** (mengikuti proyek aktif). Di ponsel, menu samping menjadi laci, ditambah bilah tab bawah: Perusahaan, Proyek, Lapangan, Menu.

- **Mode perusahaan**: pilih "Mode perusahaan · tanpa proyek" di pemilih proyek. Tidak ada proyek aktif; halaman proyek meminta memilih proyek dulu.
- **Mode proyek**: satu proyek aktif. Menu Perusahaan tetap menyala dan dashboard perusahaan tetap merekap semua proyek.
- Halaman perusahaan **tidak pernah** memakai proyek aktif. Rekapnya diambil server dari semua proyek yang boleh diakses (`summary.php`). Bilah atas menandai halaman dengan label PERUSAHAAN atau PROYEK.

### 3.1 Tingkat perusahaan

| Menu | Fitur |
|---|---|
| Dashboard perusahaan | Ringkasan semua proyek: tahap, progres, tagihan, biaya, dokumen menunggu, laporan harian terakhir |
| Daftar proyek | Membuat, mengubah, dan mengarsipkan proyek |
| Klien | Registri klien dan tautan ke proyek (Team Leader ke atas) |
| CRM | Pipeline lead dan penawaran |
| Finance | Ringkasan keuangan lintas proyek · **Laporan keuangan** standar SAK EMKM (IAI) · **Jurnal umum & bagan akun** |
| HR | Ringkasan · **Karyawan perusahaan** (Admin, Designer, Drafter, Site Manager, PM, Estimator, Finance, dll.) · **Absensi & cuti** · **Penggajian** dengan slip gaji |
| Pengadaan | Ringkasan PO dan penerimaan lintas proyek |
| Administrasi | Ringkasan · **Surat & arsip** (nomor otomatis) · **Legalitas & izin usaha** · **Aset & inventaris** · **Kontrak & langganan** |
| Master data | Vendor · **AHSP master** · **DHSP master** · **Harga dasar per kota** (Bahan, Upah, Sewa) |
| Jurnal & situs | Portofolio, artikel, tim, **company profile (PDF)** |
| Akses & akun | Pengguna, peran, persetujuan akun, identitas & logo, cadangan data |

**Laporan keuangan perusahaan:**
- Laporan posisi keuangan (neraca), laba rugi, arus kas (metode tidak langsung, opsional langsung), perubahan ekuitas, dan catatan atas laporan keuangan.
- Periode bulan, kuartal, tahun, atau rentang tanggal, dengan pembanding periode sebelumnya.
- Cek keseimbangan neraca, cetak A4, ekspor CSV dan Excel.
- Angka diambil dari jurnal umum yang disetujui, ditambah posting otomatis dari dokumen proyek (tagihan, pembayaran, penerimaan material, upah, kas kecil), penggajian, dan penyusutan aset.
- Kebijakan pengakuan pendapatan bisa dipilih: per tagihan progres yang disetujui (bawaan), persentase penyelesaian, atau kontrak selesai.
- Tab "Sumber data & asumsi" menjelaskan setiap pemetaan.

### 3.2 Tingkat proyek

| Menu | Fitur |
|---|---|
| Dashboard proyek | Progres, Kurva S, biaya, dokumen menunggu |
| Perencanaan | Kontrak · **RAB** (CEO dapat menghapus RAB proyek) · **RAP** · AHSP · DHSP · Bahan, Jasa & Sewa · Jadwal & Kurva S · **Kalender & material** (kalender, jadwal harian, breakdown material, ringkasan belanja) · Teknik (gambar, MAR, RFI, EOT) · Pengawasan · Dokumen unggah |
| Konstruksi | Laporan harian (dirancang untuk HP di lapangan), absensi, mingguan, bulanan, opname, **RAPL** (realisasi biaya; hak akses tetap Perencanaan karena memuat angka RAP), permintaan material, inspeksi, NCR, perubahan (CCO), berita acara |
| Pengadaan | PO & penerimaan, stok, waste & material on site |
| Finance | Tagihan & cost control, paket tagihan termin, pajak, arus kas & earned value, kas kecil, **laporan keuangan proyek** |
| HR | **Pekerja proyek** (tukang, mandor, laden; skema harian/borongan) & upah, mandor, kasbon & lembur |
| Administrasi | Surat & legal proyek, perizinan PBG/SIMBG |
| Serah terima | Punch list, BAST, masa pemeliharaan, retensi |
| Portal klien | Tautan pantau proyek dan kit pesan WhatsApp |

**Tiga anggaran biaya:**

| Anggaran | Untuk | Sumber harga satuan |
|---|---|---|
| **RAB** | Kontrak / tender dengan klien | AHSP resmi (PUPR, DKI) atau RAB sendiri |
| **RAP** | Acuan pelaksanaan internal, termasuk biaya tidak langsung (overhead, BPJS Jakon, SMKK, kontinjensi) | AHSP sendiri (analisis doing) |
| **RAPL** | Realisasi riil di lapangan | Pengeluaran nyata: pembelian, upah, mandor, kas kecil, dan realisasi manual |

**Kalender & material** (`portal/assets/kalender.js`, data proyek `harian`): jadwal harian disusun dari rencana mingguan (tanda x = rencana, ✓ = selesai per item WBS per tanggal). Minggu yang belum ditandai harian dibagi rata ke hari kerja sebagai perkiraan. Kebutuhan material per tanggal = volume hari itu × koefisien bahan AHSP proyek; tanggal beli = tanggal pakai − waktu kirim, digabung sesuai pola beli.

RAPL menampilkan RAB, RAP, realisasi, selisih, dan persen terserap per item WBS, lalu margin terhadap nilai kontrak.

**Excel:**
- RAB, AHSP, DHSP, Bahan, Upah, dan Sewa bisa diekspor dan diimpor dalam `.xlsx` (atau CSV/tempel), lengkap dengan template.
- Impor selalu melewati pratinjau, lalu pilihan *gabung* atau *ganti* (dengan konfirmasi).

### 3.3 Master data dan data proyek

- **Master data** adalah pool data terpusat perusahaan: AHSP, daftar pekerjaan (DHSP), dan harga bahan, upah, sewa per kota. Tidak bergantung pada proyek aktif. Isinya baru dipakai ketika proyek memanggilnya.
- Arah data: **proyek mengambil** dari Master data; **perusahaan merekap** dari semua proyek.
- Saat dipanggil, proyek menyimpan **salinannya sendiri**, yang boleh diubah tanpa memengaruhi master. DHSP proyek hanya berasal dari AHSP proyek tersebut.
- Isi awal master = database biaya do/ing 2026 (Excel v4), dimuat Head/CEO dari **AHSP master › Muat database**. Set: AHSP PUPR Cipta Karya & AHSP Jakarta (RAB), AHSP RAP do/ing (RAP; tiap analisa menyimpan pasangan RAB-nya di `rabRef`). Komponen `HSP.n` (pekerjaan penunjang) menaut ke analisa lain lewat `link` dan ikut terpanggil ke proyek.
- Harga master per kota: Jakarta & sekitarnya (kode **JKT**, bawaan; di data tersimpan sebagai pustaka `harga`), Semarang (SMG), Surabaya (SBY), Sukabumi (SKB). Kode JKT dicadangkan. Saat memanggil harga kota, proyek bisa memberi **tambahan harga lokasi (%)** per kelompok; tercatat di `harga.src.tambahan`.
- Hak ubah master: **Head & CEO** langsung (server: `save_lib`, `patch_lib`, level ≥ 4). Staff ke atas mengajukan **usulan** (`propose_master`, tabel `master_proposals`); Team Leader/Head/CEO menyetujui (`review_master`), Team Leader tidak untuk usulannya sendiri. Persetujuan menulis harga ke tiap kota yang diisi; material baru mendapat kode berikutnya di kategorinya (mis. `A.90`).
- Kategori AHSP tambahan: Head/CEO membuat set baru (kode, nama, untuk RAB atau RAP) di AHSP master; registri di pustaka `ahsp:index`, isi di `ahsp:<KODE>`. Alur master → perencanaan → konstruksi dijelaskan di `docs/alur-master-perencanaan-konstruksi.md`.
- Pustaka AHSP master (2–3,5 MB per set) tidak ikut bootstrap: halaman yang memerlukannya memuatnya lewat `data.php?action=lib` (atribut `<body data-libs>`), disimpan di memori halaman, bukan localStorage. Suntingan master dikirim per analisa (`patch_lib`).

### 3.4 Dokumen dan persetujuan

- Hampir semua laporan adalah dokumen dengan alur **Draf → Diajukan → Diperiksa → Disetujui**, atau Dikembalikan dengan alasan.
- Penggajian menambah tahap **Dibayar**.
- Ada tanda tangan elektronik, revisi bernomor (rev.1, rev.2…), notifikasi ke pemeriksa, dan cetak PDF A4 dengan kop seragam.
- Dokumen saling terhubung, misalnya:
  - laporan harian → Kurva S → opname → tagihan termin;
  - permintaan material → PO → penerimaan → biaya;
  - absensi → upah → pembayaran → RAPL & laporan keuangan.

## 4. Hak akses

**Tingkat:** CEO (5) · Head (4) · Team Leader (3) · Staff (2).

**Akses deck per divisi** (kode deck D0–D11):

| Divisi | Deck |
|---|---|
| Desain | Dashboard, Perencanaan, Jurnal & situs |
| Konstruksi | Dashboard, Perencanaan, Konstruksi, Pengadaan, HR, Serah terima, Jurnal & situs |
| Finance | Dashboard, Pengadaan, Finance, Jurnal & situs (dan memeriksa Kontrak/RAB/RAP) |
| HR | Dashboard, HR, Jurnal & situs |
| Administrasi | Dashboard, Master data, CRM, Administrasi, Jurnal & situs |

**Aturan khusus (dijaga di server):**
- **Gaji, NPWP, BPJS, dan rekening karyawan** hanya terlihat oleh CEO, Head, serta divisi HR dan Finance. Untuk pengguna lain, kolom tersebut dihapus sebelum data dikirim.
- **Jurnal umum, bagan akun, dan pengaturan laporan keuangan:** CEO dan divisi Finance.
- **Cuti:** diperiksa atasan di divisi yang sama, divisi HR, atau CEO.
- Penggajian dan jurnal yang sudah disetujui atau dibayar **tidak bisa diubah lagi**.
- Lampiran dokumen perusahaan mengikuti hak lihat dokumennya.

**Pembuatan akun:**
- CEO boleh membuat semua tingkat, termasuk CEO lain.
- Head membuat Team Leader/Staff di divisinya, dan akunnya menunggu persetujuan CEO.

## 5. Arsitektur

```
Browser ── HTML statis (hasil _build/*.py)
   │        └─ JS modul: store.js (data + antrean sinkron), forms.js (mesin dokumen),
   │           ui.js, d3-*.js, d4-*.js, ops-decks.js, plus-*.js, lapkeu.js, co-hr.js,
   │           co-adm.js, master-*.js, xlsx.js
   │        └─ localStorage + IndexedDB: salinan kerja & foto (bisa luring)
   ▼
portal/api/*.php ── SQLite (<induk public_html>/doing-data/portal.sqlite, di luar folder web)
   auth.php      login, sesi, CSRF, captcha
   data.php      bootstrap, dokumen, data proyek, pustaka master
   sync.php      antrean perubahan, CMS (portofolio/jurnal/tim → assets/data/*.js)
   summary.php   ringkasan lintas proyek & data laporan keuangan
   upload.php    foto & berkas
   site-files.php company profile (PDF)
   clients.php / client.php  registri klien & portal klien
   crypto.php / seccrypt.php  enkripsi AES-256-GCM (kunci da.key) untuk field sensitif
   backup.php    cadangan harian terenkripsi (cron CLI, pseudo-cron, manual CEO)
```

**Membangun halaman:**
- Halaman dibuat oleh skrip Python di `_build/` (`python3 _build/build_all.py`).
- `build_portal.py` berisi kerangka halaman portal, menu samping (`NAV`), dan sub-menu (`SUBNAV`).

**Kerja luring:**
- Perubahan disimpan dulu di browser, lalu dikirim lewat antrean saat tersambung.
- Penolakan dari server ditampilkan sebagai pesan dan salinan lokal dikembalikan ke versi server.

**Keamanan:**
- Kata sandi disimpan dengan PBKDF2.
- 2FA (TOTP) diminta saat masuk dari perangkat baru. Perangkat yang lolos 2FA diingat 30 hari lewat cookie `da_dev_*` (httpOnly, SameSite=Strict, path `/portal/`); server hanya menyimpan hash tokennya (tabel `trusted_devices`, maks. 10 per akun). Ganti kata sandi, reset 2FA, atau "Lupakan perangkat" mencabutnya. Ganti kata sandi dan reset sandi orang lain memerlukan kode 2FA bila 2FA aktif.
- Data tetap (basis data, unggahan privat, data form brief) ada di `doing-data/` di luar `public_html` (`paths.php`, atau `DA_DATA_DIR`), jadi deploy ulang tidak menghapusnya. Berkas publik hasil CMS/unggahan juga disalin ke `doing-data/public/` dan dipulihkan otomatis pada permintaan pertama setelah deploy.
- Sesi memakai cookie httpOnly dan token CSRF.
- Batas percobaan login, header keamanan, dan CSP `script-src 'self'` (tanpa skrip inline).
- Folder data diblokir dari publik.
- Data sensitif terenkripsi di basis data dan cadangan harian terenkripsi (lihat bagian "Enkripsi data dan cadangan harian" di bawah).

**Excel:**
- `xlsx.js` membaca dan menulis `.xlsx` tanpa pustaka luar (ZIP + OOXML).
- Ada batas ukuran 20 MB dan perlindungan zip bomb.

**Satu-satunya permintaan ke luar:** cuaca lokasi proyek di bilah atas portal (Open-Meteo, tanpa kunci API).

## Enkripsi data dan cadangan harian

**Data yang dienkripsi (AES-256-GCM, di basis data):**
- Karyawan (KAR): gaji pokok, tunjangan, NPWP, PTKP, BPJS TK/Kes, bank, rekening, NIK.
- Pekerja proyek (PKJ): NIK dan nomor BPJS.
- Penggajian (GAJI): daftar gaji per orang (`rows`) sebagai satu blok. Total (`total`, `totalBersih`, `totalPph21`, `totalBpjs`) tetap terbaca karena dipakai laporan keuangan.
- Registri klien: NIK/KTP, NPWP, HP, alamat. Pencarian sama-persis (NIK, NPWP, HP) lewat indeks HMAC; pencarian sebagian (mis. empat digit) pada kolom itu tidak didukung.
- Nilai tampil terdekripsi hanya untuk pengguna yang berhak (aturan penggajian: CEO, Head ke atas, divisi HR/Finance). Pengguna lain tidak menerima field itu sama sekali.
- Data lama (teks biasa) tetap terbaca dan otomatis dienkripsi sekali saat portal pertama dibuka setelah pembaruan (atau jalankan `php backup.php --migrate`).
- Tidak dienkripsi: berkas unggahan di disk (hanya ikut terenkripsi di dalam cadangan), email, nama, catatan.

**Kunci (`da.key`):**
- Dicari berurutan: variabel lingkungan `DA_SECRET_KEY`, `<induk public_html>/.doing-secrets/da.key` (disarankan, di luar folder web), lalu `portal/api/data/.da.key` (cadangan, dalam folder yang diblokir).
- Dibuat otomatis saat pertama dipakai. Panel Akses → "Cadangan & enkripsi" memberi peringatan bila kunci masih di dalam folder web.
- **Tanpa kunci, data terenkripsi dan semua cadangan tidak bisa dibuka.** Unduh `da.key` lewat File Manager, simpan di pengelola kata sandi atau penyimpanan lain yang bukan server ini. Jangan kirim lewat email biasa.
- Mengganti kunci memerlukan dekripsi ulang seluruh data; jangan menghapus atau mengganti file kunci.

**Cadangan harian:**
- Isi: salinan basis data, berkas unggahan portal, dan `assets/data/*.js` + `site-files.json`, dikemas lalu dienkripsi menjadi `backup-YYYYMMDD-HHMM.dab`. Foto publik di `assets/uploads/` tidak ikut; cadangkan lewat File Manager atau cadangan Hostinger.
- Lokasi: `<induk public_html>/doing-backups/` (di luar folder web) bila bisa ditulis, kalau tidak `backups/` di dalam folder data portal.
- Cadangan disimpan 7 hari, lalu dihapus otomatis (dijalankan setelah setiap cadangan berhasil).
- Jadwal 23:59 WIB lewat cron. Bila cron belum dipasang, portal menjalankan cadangan sendiri pada lalu lintas pertama setelah 23:59 WIB (hari itu belum ada cadangan), setelah respons dikirim.
- CEO dapat menekan "Cadangkan sekarang" dan mengunduh cadangan di Akses → "Cadangan & enkripsi". Semua tercatat di log audit.

**Memulihkan:** lihat bagian "Cadangan dan enkripsi" di `docs/launch-checklist.md` (perintah `php backup.php --restore`). Pemulihan tidak pernah menimpa data aktif otomatis.

## 6. Prinsip desain

- Hitam-putih. Badge status memakai warna **plus teks**.
- Portal dirancang mobile-first untuk dipakai di lapangan:
  - target sentuh 44 px dan input 16 px;
  - tabel menjadi kartu di ponsel;
  - bagian panjang bisa dilipat.
- Bahasa antarmuka Indonesia yang pendek dan lugas.
- Tidak ada angka karangan. Harga, AHSP, tarif pajak/BPJS, dan data legal diisi pemilik. Selama kosong, halaman menampilkan keadaan kosong.

## 7. Status v1.0 dan rencana berikutnya

**Sudah ada:** semua fitur di atas, dirilis tanpa data contoh.

**Perlu diisi pemilik sebelum tayang:**
- alamat, nomor telepon, dan WhatsApp;
- foto;
- data AHSP dan harga;
- akun tim;
- company profile PDF.

**Perlu dicek:**
- tarif BPJS Jakon di RAP (bertingkat atau satu tarif untuk seluruh nilai kontrak);
- buka file Excel hasil ekspor di Excel sungguhan;
- uji cetak PDF di printer.

**Ide berikutnya:**
- dokumen setoran pajak dan BPJS agar tidak lewat jurnal manual;
- integrasi profil Google Business dan media sosial (`sameAs`);
- portal di subdomain `portal.doing-architecture.com`.
