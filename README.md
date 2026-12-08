# do/ing architecture — website & portal internal (v1.0)

Situs publik dan portal manajemen proyek untuk **do/ing architecture** (Do/ing Architecture), studio Design & Build di Jakarta.

- **Situs publik:** bahasa Indonesia dan Inggris. Berisi profil studio, layanan, proses Design & Build, portofolio, jurnal, dan form brief proyek.
- **Portal internal** (`/portal/`): proyek, perencanaan biaya, konstruksi, pengadaan, keuangan, HR, administrasi, dan serah terima. Ada akses berjenjang dan alur persetujuan.
- **Portal klien** (`/klien/`): halaman pantau proyek untuk klien, dibuka lewat tautan khusus.

Teknologinya HTML, CSS, dan JavaScript biasa, ditambah PHP 8.3 + SQLite di server. Tidak ada framework, npm, atau CDN.

## Pembaruan terbaru (7–8 Desember 2026)

Ringkasan perubahan setelah rilis v1.0, dari yang paling baru:

**Mode perusahaan & mode proyek; master data terpusat**
- Pemilih proyek punya pilihan **Mode perusahaan · tanpa proyek**. Dalam mode ini menu proyek meminta memilih proyek dulu. Saat proyek dipilih, menu Perusahaan tetap menyala dan dashboard perusahaan tetap merekap semua proyek.
- Halaman perusahaan (termasuk Master data) tidak lagi memakai data proyek aktif. Master data menampilkan isi master: AHSP PUPR, Jakarta, RAP do/ing, dan harga per kota.
- Harga bawaan ditulis sebagai kota biasa: **JKT · Jakarta & sekitarnya**. Tidak ada lagi baris berwarna kuning; baris terpilih ditandai abu-abu dengan garis hitam.
- **RAPL** pindah ke menu **Konstruksi** (alamat lama otomatis dialihkan).
- **CEO bisa menghapus RAB** proyek (tombol *Hapus RAB*, dengan konfirmasi dan catatan audit), juga dokumen RAB dalam status apa pun. Server menolak penghapusan RAB dari peran lain.

**Data tidak hilang saat deploy ulang; 2FA hanya di perangkat baru**
- Akun, kata sandi, 2FA, data proyek, dan unggahan portal sekarang disimpan di folder `doing-data/` **di samping** `public_html` (bukan di dalamnya). Deploy ulang yang menimpa `public_html` tidak lagi mereset kata sandi. Data lama dipindah otomatis saat portal pertama dibuka.
- Setelah deploy, buka portal sekali: foto, company profile, dan data portofolio/jurnal/tim yang tertimpa dipulihkan otomatis.
- 2FA diminta saat masuk dari **perangkat yang belum dikenal**. Perangkat yang sudah lolos 2FA diingat 30 hari (diperpanjang tiap dipakai). Daftar perangkat bisa dilihat dan dilupakan di menu **Keamanan**.
- Mengganti kata sandi (dan mereset sandi orang lain) memerlukan kode 2FA bila 2FA aktif. Mengganti sandi membuat perangkat tepercaya lain dilupakan.
- Kalender & material memakai AHSP master bila analisa belum dipanggil ke proyek; editor AHSP master tidak lagi tampil "(0)" saat data baru dimuat.
- Kategori AHSP sendiri dapat ditambah Head/CEO di Master data › AHSP master; kode AHSP di RAB/RAP otomatis tersalin dari master; MR terisi dari Kalender & material. Sub menu tampil bertumpuk tanpa gulir samping. Kajian alur: `docs/alur-master-perencanaan-konstruksi.md`.
- Jadwal: tanggal mulai (MC0/W0) dan tambah minggu; Kalender membaca Laporan Harian, mengurangi pesanan berjalan, membuat MR satu klik, dan membandingkan RAP vs RAPL per minggu.

**Company profile sebagai buku A5 yang bisa dibalik** (halaman Profil perusahaan)
- Kiri: judul dan tombol **Unduh company profile (PDF)**. Kanan: buku A5 tegak yang terbuka dan tertutup dengan animasi balik halaman. Halaman bisa diklik, digeser dengan jari/mouse, atau dibalik dengan tombol panah.
- Cara mengisi: di portal, buka **Jurnal & Situs › Company profile (PDF)**, lalu unggah PDF (ukuran A5 tegak, maks. 20 MB). Portal otomatis mengubah setiap halaman PDF menjadi gambar untuk buku ini. Biarkan halaman portal terbuka sampai muncul tulisan "Selesai".
- Pengunjung hanya memuat gambar halaman yang sedang dilihat, bukan PDF utuh, jadi tetap cepat walau PDF beresolusi tinggi. PDF utuh hanya diunduh lewat tombol unduh.
- Company profile Desember 2026 (48 halaman) sudah terpasang sebagai isi bawaan di `assets/company-profile/` (PDF dikompres dari 27,8 MB menjadi 13,9 MB agar di bawah batas unggah 20 MB). PDF yang diunggah lewat portal otomatis menggantikannya.

**Kalender proyek, jadwal harian & kebutuhan material** (mengikuti format BoQ LEIS)
- Menu baru **Perencanaan › Kalender & material**, dengan lima tab: Kalender, Jadwal mingguan, Jadwal harian, Breakdown material, Ringkasan belanja.
- **Jadwal mingguan** diambil dari rencana mingguan di Jadwal & Kurva S (kolom Mulai, Selesai, Durasi, W1…Wn seperti LEIS).
- **Jadwal harian**: atur mingguan dulu, lalu tandai hari kerjanya. Ketuk sel: kosong → x (rencana) → ✓ (selesai). Ada kolom Hari kerja dan Cek jadwal (OK / Belum dijadwalkan), tombol "Isi otomatis minggu ini", dan pilihan hari kerja (bawaan Senin–Sabtu).
- **Kalender** bulanan: tiap tanggal menampilkan pekerjaan dan tanda 🛒 bila ada belanja. Pilih tanggal untuk melihat pekerjaan, volume hari itu, dan material yang dipakai; pekerjaan bisa ditandai selesai.
- **Breakdown material**: kebutuhan per item RAB = volume × koefisien bahan AHSP proyek (RAP do/ing bila ada, selain itu AHSP RAB), termasuk bahan pekerjaan penunjang. Total proyek ditampilkan juga dalam satuan beli pasar (zak, batang, rit) dari daftar material riil.
- **Ringkasan belanja**: hari apa harus membeli material apa untuk 1–4 minggu ke depan (atau jumlah hari bebas). Tanggal beli = tanggal dipakai dikurangi waktu kirim (bawaan 1 hari). Pola beli bisa tiap hari, sekali seminggu, atau sekaligus. Bisa dicetak/PDF.
- **Dashboard proyek** menampilkan kartu "Kalender proyek · minggu ini" dan jadwal belanja 7 hari ke depan.

**Master data AHSP & harga dari database biaya do/ing 2026**
- Database biaya Excel v4 (DA_01–DA_05) sudah dikemas di portal. Head atau CEO cukup menekan **Master data › AHSP master › Muat database biaya do/ing 2026** sekali setelah unggah.
- Isinya: AHSP PUPR Cipta Karya (2.818 analisa, untuk RAB resmi), AHSP Jakarta (2.227, untuk RAB Jakarta), AHSP RAP do/ing (3.436, koefisien tenaga lebih rendah, overhead 4%), harga Bahan/Upah/Sewa untuk Jabodetabek, Semarang, Surabaya, dan Sukabumi, serta 442 material riil lapangan (zak, batang, rit).
- Koefisien tetap per analisa; harga ikut kota proyek. Saat proyek memanggil harga kota, bisa ditambah **tambahan harga lokasi (%)** untuk bahan, upah, dan sewa. Tiap kota juga punya isian "tambahan kota" bawaan.
- **Head dan CEO** menyunting koefisien dan harga master langsung. **Team Leader dan Staff** mengajukan usulan material baru atau harga baru (di Harga dasar per kota, atau di Perencanaan › Bahan, Jasa & Sewa). Usulan masuk master setelah disetujui Team Leader, Head, atau CEO. Team Leader tidak bisa menyetujui usulannya sendiri.
- Untuk memperbarui data dari Excel versi baru: lihat `_build/README.md` (alat `import_cost_db.py`).

**Keamanan portal** (PR #17)
- Saat pertama masuk, setiap akun **wajib mengganti kata sandi** sebelum bisa memakai portal.
- Kata sandi harus memuat huruf kecil, huruf besar, angka, dan simbol. Daftar periksanya tampil langsung saat mengetik.
- **Verifikasi dua langkah (2FA)** dengan aplikasi authenticator (scan kode QR), plus 10 kode cadangan. CEO mengatur kebijakannya di **Akses & akun**: tidak wajib, wajib untuk CEO & Head (bawaan), atau wajib untuk semua akun. CEO juga bisa mereset 2FA seseorang.
- Terlalu sering salah kata sandi membuat akun terkunci 15 menit, dan terus berlipat sampai paling lama 24 jam.
- Saat kata sandi, 2FA, atau peran diubah, sesi di perangkat lain otomatis keluar. Sesi juga keluar setelah 2 jam tidak dipakai.
- Akun non-CEO wajib punya divisi. Akun tanpa divisi hanya bisa membuka Dashboard.
- Data sensitif (gaji, NIK, NPWP, rekening, BPJS, data klien) **dienkripsi** di basis data.
- **Cadangan terenkripsi otomatis setiap hari pukul 23.59 WIB**, disimpan 7 hari. Panelnya ada di **Akses & akun → Cadangan & enkripsi**.
- Penting: simpan salinan berkas kunci `da.key` di tempat aman di luar server. Tanpa kunci itu, data terenkripsi dan cadangan tidak bisa dibuka. Langkahnya ada di [`docs/launch-checklist.md`](docs/launch-checklist.md) bagian 7.

**Kenyamanan portal** (PR #14–#16)
- Tampilan portal diseragamkan dengan gaya hitam-putih situs publik, dengan ikon garis yang rapi di semua menu.
- **Pencarian cepat**: tekan `Ctrl+K` (Mac: `Cmd+K`) atau `/` untuk langsung melompat ke halaman, proyek, atau dokumen.
- **Urutan menu bisa diatur sendiri**: seret gagang titik-titik di menu samping (atau `Alt+↑`/`Alt+↓`). Urutan disimpan per akun, jadi ikut ke perangkat lain. Ada tombol "Kembalikan urutan bawaan".
- Menu Perusahaan kini selalu tampil lengkap (tanpa tombol "tampilkan lebih banyak").
- Kolom CAPTCHA di halaman masuk kini membuka keyboard huruf di HP, karena kodenya berisi huruf dan angka.

**Situs publik** (PR #9–#13)
- Beranda baru bergaya gambar kerja arsitektur hitam-putih: hero penuh layar, angka studio yang berhitung, portofolio bergaya monograf, dan 5 langkah Design & Build yang bisa diklik.
- Gaya yang sama diterapkan ke semua halaman publik ID dan EN (Proyek, Layanan, Proses, Studio, Jurnal, Kontak, 404).
- Pop-up profil tim di halaman Studio menjadi "Studio Dossier": bisa berpindah antar anggota, ganti foto hitam-putih/warna, dan punya tautan langsung per orang (`#tim=<id>`).
- Penulisan merek diseragamkan menjadi **do/ing architecture** di seluruh situs, portal, logo, dan dokumen.

Gambaran lengkap fitur dan arsitektur ada di [`docs/tentang-proyek.md`](docs/tentang-proyek.md). Riwayat versi ada di [`CHANGELOG.md`](CHANGELOG.md).

---

## Mulai cepat

```bash
python3 _build/build_all.py        # bangun ulang semua halaman setelah mengubah skrip _build/
python3 -m http.server 8000        # pratinjau situs publik (tanpa PHP)
```

Buka `http://localhost:8000`. Portal dan form brief butuh PHP. Untuk mencobanya di komputer sendiri:

```bash
php -S 127.0.0.1:8000
```

## Struktur folder

```
index.html, proyek/, layanan/, proses/, studio/, jurnal/, kontak/   Situs publik (ID)
en/                     Situs publik (EN)
profil-perusahaan/      Profil perusahaan (bisa dicetak PDF)
klien/                  Portal klien (noindex)
form/brief.php          Penerima form brief (email + salinan CSV)
assets/                 CSS, JS, gambar, data CMS (data/*.js), file unduhan (files/)
portal/                 Portal internal (noindex)
  ├─ assets/            Modul JS & CSS portal
  ├─ api/               Server PHP + SQLite (data/ berisi basis data, terkunci dari publik)
  └─ <deck>/            Halaman hasil build
_build/                 Skrip Python pembangun halaman (tidak perlu diunggah)
docs/                   Dokumentasi
```

## Data saat rilis

Versi 1.0 dirilis **tanpa data contoh**: tidak ada proyek, AHSP, DHSP, harga dasar, klien, atau isi portofolio dan jurnal. Setelah tayang:

1. Masuk ke `/portal/` dengan akun CEO awal. Portal akan langsung meminta **kata sandi baru**.
2. Pasang 2FA dengan aplikasi authenticator di HP. Untuk CEO dan Head, portal memintanya otomatis. Kebijakan 2FA tim diatur di **Akses & akun**.
3. Buka **Akses & akun → Cadangan & enkripsi**: pastikan kunci berstatus *Di luar folder web*, lalu unduh dan simpan salinan `da.key`.
4. Buat akun tim di **Akses & akun**. Setiap akun selain CEO harus punya divisi.
5. Impor AHSP, DHSP, dan harga Bahan/Upah/Sewa per kota dari Excel di **Master data**. Setiap halaman impor punya tombol **Unduh template**.
6. Buat proyek di **Daftar proyek**.
7. Isi portofolio, jurnal, tim, dan unggah **company profile (PDF)** di **Jurnal & situs**.

## Unggah ke Hostinger

1. Unggah seluruh isi folder (kecuali `_build/` dan `docs/`) ke `public_html`, termasuk file tersembunyi `.htaccess`. Bisa lewat File Manager (zip lalu *Extract*) atau hPanel → GIT dari branch `main`.
2. Pilih PHP 8.3. Atur `upload_max_filesize` dan `post_max_size` minimal **20M** agar company profile dan impor Excel besar bisa diunggah.
3. Data portal disimpan di `doing-data/` di samping `public_html` (dibuat otomatis). Cek di **Akses & akun → Cadangan & enkripsi** bahwa *Data portal* berstatus *Di luar folder web*. Jangan hapus `doing-data/` saat memperbarui situs, dan buka portal sekali setelah setiap deploy.
4. Aktifkan SSL di hPanel. `.htaccess` sudah mengalihkan semua alamat ke `https://www.doing-architecture.com`.
5. Pindahkan kunci enkripsi ke folder `.doing-secrets/` di **luar** `public_html`, dan pasang cron cadangan harian (jam `59 16 * * *` bila server memakai UTC). Jangan pernah mengunggah ulang atau menghapus `.doing-secrets/` saat memperbarui situs.

Daftar periksa lengkap ada di [`docs/launch-checklist.md`](docs/launch-checklist.md).

## Yang masih perlu diisi pemilik

- Alamat, nomor telepon, dan nomor WhatsApp: cari `Jl. Lorem Ipsum`, `0000 0000`, dan `62XXXXXXXXXX` di `_build/build_public.py`, lalu jalankan build.
- Email pengirim/penerima form di bagian atas `form/brief.php`.
- Foto hero dan foto tim (sekarang masih placeholder abu-abu).
- Tautan media sosial dan `sameAs` di JSON-LD setelah profilnya ada.

## Dokumentasi

| Berkas | Isi |
|---|---|
| [`docs/tentang-proyek.md`](docs/tentang-proyek.md) | Gambaran proyek: tujuan, fitur per modul, arsitektur, hak akses, alur data |
| [`docs/panduan-pengembangan-portal.md`](docs/panduan-pengembangan-portal.md) | Panduan teknis mengembangkan portal |
| [`docs/konsep-format-laporan.md`](docs/konsep-format-laporan.md) | Spesifikasi format laporan dan keterhubungannya |
| [`docs/launch-checklist.md`](docs/launch-checklist.md) | Langkah sebelum dan sesudah tayang |
| [`CLAUDE.md`](CLAUDE.md) | Catatan untuk Claude: keadaan proyek sekarang, aturan kerja, dan keputusan pemilik |
| [`_build/README.md`](_build/README.md) | Penjelasan skrip build |
