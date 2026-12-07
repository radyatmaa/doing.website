# do/ing architecture — website & portal internal (v1.0)

Situs publik dan portal manajemen proyek untuk **do/ing architecture** (Do/ing Architecture), studio Design & Build di Jakarta.

- **Situs publik:** bahasa Indonesia dan Inggris. Berisi profil studio, layanan, proses Design & Build, portofolio, jurnal, dan form brief proyek.
- **Portal internal** (`/portal/`): proyek, perencanaan biaya, konstruksi, pengadaan, keuangan, HR, administrasi, dan serah terima. Ada akses berjenjang dan alur persetujuan.
- **Portal klien** (`/klien/`): halaman pantau proyek untuk klien, dibuka lewat tautan khusus.

Teknologinya HTML, CSS, dan JavaScript biasa, ditambah PHP 8.3 + SQLite di server. Tidak ada framework, npm, atau CDN.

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

1. Masuk ke `/portal/` dengan akun CEO awal, lalu **ganti kata sandinya**.
2. Buat akun tim di **Akses & akun**.
3. Impor AHSP, DHSP, dan harga Bahan/Upah/Sewa per kota dari Excel di **Master data**. Setiap halaman impor punya tombol **Unduh template**.
4. Buat proyek di **Daftar proyek**.
5. Isi portofolio, jurnal, tim, dan unggah **company profile (PDF)** di **Jurnal & situs**.

## Unggah ke Hostinger

1. Unggah seluruh isi folder (kecuali `_build/` dan `docs/`) ke `public_html`, termasuk file tersembunyi `.htaccess`. Bisa lewat File Manager (zip lalu *Extract*) atau hPanel → GIT dari branch `main`.
2. Pilih PHP 8.3. Atur `upload_max_filesize` dan `post_max_size` minimal **20M** agar company profile dan impor Excel besar bisa diunggah.
3. Pastikan folder `portal/api/data/` bisa ditulis server.
4. Aktifkan SSL di hPanel. `.htaccess` sudah mengalihkan semua alamat ke `https://www.doing-architecture.com`.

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
| [`CLAUDE.md`](CLAUDE.md) | Brief awal dan keputusan pemilik |
| [`_build/README.md`](_build/README.md) | Penjelasan skrip build |
