# Alur data: Master data → Perencanaan → Konstruksi

Kajian keterhubungan RAB, Jadwal & Kurva S, Kalender & material, dan Konstruksi (9 Des 2026).

## 1. Alur yang berlaku

```
MASTER DATA (perusahaan, satu pool)
  AHSP: PUPR · DKI · RAB sendiri · RAP do/ing · Analisis sendiri · + kategori tambahan
  Harga dasar per kota (JKT bawaan + kota lain) · Material riil (satuan beli)
        │  "Panggil dari master" (salinan; proyek independen sesudahnya)
        ▼
PERENCANAAN (per proyek)
  Bahan, Jasa & Sewa proyek ──┐
  AHSP proyek ────────────────┼─► RAB (harga kontrak) ──► RAP (biaya pelaksanaan) ──► RAPL (Konstruksi)
                              │        │ item WBS, volume, bobot
                              │        ▼
                              │   Jadwal & Kurva S (rencana mingguan per item, it.plan)
                              │        ▼
                              └─► Kalender & material (jadwal harian → material per tanggal → belanja)
        ▼
KONSTRUKSI
  LH (volume harian per WBS) ─► LM/LB ─► Kurva S realisasi ─► OPN ─► tagihan termin
  MR (permintaan material) ─► PO ─► PNR (penerimaan) ─► RAPL (biaya nyata)
  ABS/UPH (upah) ─► RAPL
```

Satu kunci menghubungkan semuanya: **kode WBS item RAB**. Satu sumber angka per item: **AHSP proyek** (salinan dari master).

## 2. Temuan

| # | Temuan | Dampak | Status |
|---|---|---|---|
| 1 | Kode AHSP diketik di RAB/RAP tetapi analisanya belum dipanggil ke proyek. Kalender memakai master sebagai cadangan, tetapi hanya di halaman yang memuat master. | Angka material Kalender bisa berbeda dengan halaman lain; RAB tidak punya harga satuan dari AHSP. | **Diperbaiki**: kode yang diketik di RAB/RAP langsung disalin dari master ke proyek (beserta analisa penunjangnya). Untuk Team Leader ke atas. |
| 2 | Permintaan Material (MR) mengisi otomatis dari data `material` lama (rencana statis P1–P6), bukan dari Kalender. | MR tidak mengikuti RAB, AHSP, dan jadwal yang sedang berlaku. | **Diperbaiki**: MR memakai `DAKalender.mats()`: volume RAB × koefisien AHSP proyek × jadwal harian/mingguan, dalam satuan beli riil, WBS pemakai, dan tanggal mulai dipakai. Data lama hanya cadangan. |
| 3 | Periode MR dibatasi P1–P6 (12 minggu). | Proyek lebih dari 12 minggu tidak bisa meminta material di periode akhir. | **Diperbaiki**: jumlah periode mengikuti jumlah minggu Jadwal & Kurva S. |
| 4 | Daftar set AHSP ditulis keras di banyak tempat. | Kategori AHSP baru tidak bisa ditambah. | **Diperbaiki**: registri `ahsp:index`, semua halaman membaca `S.PSETS`. |
| 5 | Kalender: centang "selesai" per hari diisi manual, terpisah dari volume LH. | Dua sumber realisasi (Kalender vs LH) bisa berbeda. | **Diperbaiki** (A) |
| 6 | Belanja Kalender belum dikurangi material yang sudah dipesan (PO) atau diminta (MR). | Ringkasan belanja bisa menghitung dobel material yang sudah dibeli. | **Diperbaiki** (B, C) |
| 8 | Tanggal minggu jadwal tidak bisa diatur dari halaman Jadwal; jumlah minggu tetap. | Proyek mundur/maju sulit disesuaikan. | **Diperbaiki**: tanggal mulai (MC0/W0) + tambah/kurangi minggu |
| 9 | Biaya rencana per minggu tidak bisa dibandingkan dengan biaya nyata. | Pemborosan baru terlihat di akhir. | **Diperbaiki** (D) |
| 7 | Perubahan AHSP master tidak otomatis masuk ke proyek (disengaja: proyek independen). Lencana "master berubah" sudah ada di AHSP proyek. | Aman, tetapi perlu disiplin memperbarui. | Sesuai desain |

## 3. Usulan yang sudah dikerjakan (9 Des 2026)

**A. LH sebagai sumber realisasi harian.** Kalender membaca volume LH (diajukan/diperiksa/disetujui) per WBS per tanggal: hari dengan LH otomatis bertanda ✓ dengan volume LH (kolom "Realisasi LH" di Jadwal harian). Untuk item yang sudah berjalan, sisa volume (volume RAB − total LH) dibagi ke rencana mulai hari ini sehingga kebutuhan material ikut menyesuaikan; item yang volumenya sudah tercapai tidak lagi membutuhkan material. Centang manual tetap ada untuk hari tanpa LH.

**B. Belanja = kebutuhan − pesanan berjalan.** Ringkasan belanja dan isi otomatis MR mengurangi PO (diajukan s.d. dibayar) dan MR aktif yang belum dijadikan PO, dicocokkan per nama material; satuan beli (zak, batang) dikonversi lewat material riil. Pesanan bertanggal sebelum rentang dianggap dipakai dulu untuk kebutuhan sebelumnya. Stok opname (STK) belum ikut dihitung.

**C. MR satu klik dari Kalender.** Tombol "Buat Permintaan Material (MR) dari rentang ini" di Ringkasan belanja membuat MR draf berisi kekurangan (satuan beli), tanggal perlu = pemakaian pertama − waktu kirim, lalu membuka MR itu.

**D. Biaya mingguan (RAP vs RAPL).** Tab baru di Kalender: RAP rencana per minggu (nilai RAP item × bobot rencana mingguan) dibandingkan RAPL nyata per tanggal dokumen, termasuk kolom bahan dan selisih kumulatif.

## 4. Cara kerja yang disarankan

1. Master data: Head/CEO menjaga AHSP dan harga kota (termasuk kategori AHSP tambahan).
2. Proyek baru: panggil harga kota, lalu susun RAB. Kode AHSP yang diketik langsung tersalin ke proyek.
3. RAP: pilih AHSP RAP do/ing (atau kategori RAP lain) per item; selisih RAB − RAP = margin.
4. Jadwal & Kurva S: isi tanggal mulai (MC0/W0, progres 0%) dan jumlah minggu; W1 = 7 hari pertama sejak tanggal mulai. Isi rencana mingguan per item; tambah minggu bila proyek mundur.
5. Kalender: pecah ke jadwal harian bila perlu; lihat material per tanggal dan ringkasan belanja.
6. Konstruksi: MR (dari Kalender › Ringkasan belanja atau "Isi otomatis") → PO → PNR. LH mengisi realisasi Kurva S dan Kalender; RAPL mengumpulkan biaya nyata, dibandingkan per minggu di Kalender › Biaya mingguan.

## 5. Peningkatan Mesin Material Site Manager (PR #30)

- **Mapping item pasar (`material-riil.json.gz`):** Penambahan +120 tautan `ref` DHSP terverifikasi (102 → 222 item tertaut) ditambah fallback pencocokan nama + satuan dasar.
- **Kemasan pasar terkunci & proporsional:** Site Manager dapat mengunci kemasan/merek per material di tab *Breakdown material* (`harian.pkg`), serta pemilihan otomatis menghindari kemasan berlebih (mis. tronton 24 m³ untuk kebutuhan kecil).
- **Anggaran belanja riil:** Kolom *Belanja riil (Rp)* menghitung `jumlah_kemasan × harga_kemasan_pasar`, dan `hargaPasar` diteruskan ke MR → PO.
- **Carry-over sisa kemasan:** Sisa dari pembulatan ke atas (`Math.ceil`) pada tanggal beli sebelumnya otomatis mengurangi kebutuhan tanggal berikutnya agar tidak terjadi *over-order*.
- **Potong stok gudang (`STK`) + pencocokan berbasis kode (`kode`):** Ringkasan belanja & MR memotong stok fisik opname `STK` terbaru dan PO/MR aktif melalui kode DHSP (`kode`) yang mengalir utuh dari `Kalender → MR → PO → PNR → STK`.
- **Lead time per kategori/material & tanggal perlu per baris:** Lead time cerdas bawaan (Agregat 1 hr, Beton/Besi 3 hr, Finishing 7 hr, Kusen/Sanitair/MEP 14 hr) + override per material (`harian.leadMap`); setiap baris MR memakai `tgl` masing-masing item.
- **Profil pemakaian material (`awal` / `rata` / `akhir`), Waste lapangan (%), & peringatan item molor:** Tersedia di *Jadwal harian*, *Breakdown material*, dan banner peringatan otomatis bila ada item ber-sisa volume yang jadwalnya sudah lewat.

## 6. Kecerdasan Konstruksi Lanjutan: Dependensi, MAR, Vendor/MOQ, 3-Way Match & EVM (PR #31)

- **Dependensi antar-WBS (Finish-to-Start), Auto-Shift Jadwal & Jalur Kritis (`d3-umum.js`, `kalender.js`):** Setiap item RAB di *Jadwal & Kurva S* memiliki kolom **Prasyarat (FS)** (`it.pred`). Sistem otomatis mendeteksi jalur kritis (**Kritis**) dan bentrok urutan (**Bentrok**), serta menyediakan tombol **Auto-shift dependensi** yang otomatis menggeser pekerjaan turunan jika pendahulunya molor (termasuk jika realisasi `LH` belum 100% melewati minggu rencana) dan memperpanjang minggu bila perlu — jadwal harian dan belanja material ikut bergeser otomatis.
- **Keterhubungan MAR → Kemasan Pasar (`kalender.js`):** Dokumen *Material Approval Request* (`MAR`) yang sudah disetujui otomatis diprioritaskan pada pemilihan merek kemasan pasar di *Breakdown material*, *Ringkasan belanja*, dan *MR*, lengkap dengan lencana `MAR ✓ <merek>`.
- **Grouping Belanja Per Vendor/Toko + MOQ Pengiriman (`kalender.js`):** Di *Breakdown material* Site Manager bisa menetapkan **Vendor / Toko** per material (otomatis terisi dari pemasok MAR atau riwayat PO sebelumnya, terhubung ke master `VND`). Di *Ringkasan belanja*, tersedia mode **Per vendor / toko**, kontrol **MOQ kirim (Rp)** dengan alarm `< MOQ · gabung belanja`, info kontak vendor, dan tombol 1-klik **Buat MR vendor ini**.
- **3-Way Matching (`PO ↔ PNR ↔ BYR`) & Alarm Over-Budget RAP Real-Time (`ops-decks.js`):** Di daftar & form PO, sistem membandingkan kumulatif PO material proyek terhadap pagu RAP material secara langsung (alarm `Over RAP`) serta memverifikasi kesesuaian 3 arah antara nilai PO, barang diterima (`PNR`), dan pembayaran (`BYR`) — baik di form PO maupun di form Pembayaran (`BYR`).
- **Earned Value Management (EVM) di Dashboard Proyek (`proyek-dash.js`):** Dashboard proyek kini menampilkan indeks efisiensi biaya **CPI** (`EV / AC`), proyeksi biaya akhir **EAC** (`BAC / CPI`), dan proyeksi selisih anggaran **VAC** (`hemat` / `tekor`) berdampingan dengan **SPI** Kurva S.


