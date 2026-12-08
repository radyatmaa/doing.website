# Daftar periksa peluncuran (kontak, foto, legalitas, Google Business Profile)

Semua placeholder sengaja dibuat mencolok (`X…`, `Lorem`, `62XXXXXXXXXX`). Ganti di sumbernya lalu jalankan
`python3 _build/build_all.py` — jangan menyunting HTML hasil build.

## 1. Kontak & identitas — `_build/build_public.py`
- [ ] `WA_NUM` (format 62…, tanpa +), `WA_DISPLAY`, `PHONE`, `EMAIL`
- [ ] `T["id"]["address"]` dan `T["en"]["address"]` (alamat studio)
- [ ] `org_ld()`: `streetAddress`, `postalCode`, `geo` (lat/long kantor), `sameAs` (URL Instagram, LinkedIn, Google Maps)
- [ ] Footer: tautan Instagram / LinkedIn / Google Maps (sekarang `#`)
- [ ] Meta verifikasi Google Search Console & Bing di `home()` (hapus komentar, isi kode)
- [ ] Buat mailbox `halo@` dan `noreply@doing-architecture.com` di Hostinger (dipakai `form/brief.php`)

## 2. Legalitas — `LEGAL` di `_build/build_public.py`
Muncul di band "Legalitas & jaminan" beranda dan halaman Profil perusahaan (PDF).
- [ ] Nama badan usaha resmi (PT/CV) sesuai akta
- [ ] NIB (OSS RBA)
- [ ] SBU jasa konstruksi + kualifikasi (mis. BG002/BG009) dan SBU konsultansi bila ada
- [ ] SKK tenaga ahli (arsitek, sipil, K3)
- [ ] Asosiasi (IAI, Gapensi, dll.) — hapus baris yang tidak ada
- [ ] Sesuaikan profil pajak tiap proyek di portal (Finance → Pajak): kualifikasi SBU menentukan tarif PPh Final

## 3. Foto
- [ ] Ganti foto placeholder (`assets/img/ph-*.svg`) lewat portal D10 (Jurnal & situs → Portofolio): unggah otomatis dikompres ke WebP
- [ ] Hero beranda 1600×900, kartu proyek 4:3, foto tim 1:1
- [ ] Studi kasus renovasi: pasangan foto **sebelum/sesudah dari sudut yang sama** (slider membandingkan keduanya)
- [ ] Gambar OG 1200×630 (`assets/img/og-default.png`)

## 4. Google Business Profile (GBP)
- [ ] Buat/klaim profil di business.google.com dengan nama **persis** "do/ing architecture" dan alamat yang sama dengan situs (NAP konsisten)
- [ ] Kategori utama "Kontraktor umum" (General contractor), tambahan "Arsitek", "Desainer interior", "Kontraktor renovasi rumah"
- [ ] Area layanan: Jakarta, Bogor, Depok, Tangerang, Tangerang Selatan, Bekasi
- [ ] Jam buka sama dengan situs (Senin–Jumat 09.00–17.00)
- [ ] Situs web: https://www.doing-architecture.com/ ; tombol chat/WhatsApp ke nomor resmi
- [ ] Unggah ≥ 10 foto proyek nyata + logo + sampul
- [ ] Verifikasi (kartu pos/video), lalu tempel URL Maps ke `sameAs` dan footer
- [ ] Minta ulasan dari 3–5 klien terakhir (tautan ulasan GBP)

## 5. Setelah unggah ke Hostinger
- [ ] `https://www.doing-architecture.com/portal/api/data/` → 403 (folder basis data terkunci)
- [ ] `/klien/` tidak terindeks (robots `Disallow: /klien/` + meta noindex)
- [ ] Buat tautan portal klien dari Proyek → Portal klien & WhatsApp, buka di ponsel
- [ ] Kirim form brief uji, pastikan masuk ke CRM (D2) dan email
- [ ] Flush cache CDN Hostinger
- [ ] Daftarkan sitemap `https://www.doing-architecture.com/sitemap.xml` di Search Console

## 6. Portal v1.0 (data kosong)
- [ ] Unggah seluruh folder situs ke Hostinger (termasuk `portal/`, tanpa `_build/`)
- [ ] Atur PHP ke versi **8.3** di hPanel
- [ ] `post_max_size` ≥ **20M** dan `upload_max_filesize` ≥ 20M (company profile PDF dan impor Excel boleh sampai 20 MB; foto sampai 12 MB)
- [ ] Data portal (SQLite, unggahan privat, data form brief) disimpan di `<induk public_html>/doing-data/`, **di luar** folder web, supaya tidak ikut terhapus saat deploy ulang. Folder dibuat otomatis saat portal pertama dibuka; bila hosting menolak, buat sendiri lewat File Manager (`/home/<user>/domains/<domain>/doing-data`, izin 700). Alternatif: variabel lingkungan `DA_DATA_DIR`.
- [ ] Cek Akses → "Cadangan & enkripsi": baris **Data portal** harus **Di luar folder web**. Bila "Di dalam folder web", data masih di `portal/api/data/` dan bisa hilang saat deploy ulang.
- [ ] Masuk dengan akun CEO awal, lalu **ganti kata sandi awal** kedua akun CEO di Profil
- [ ] Impor data AHSP/DHSP/harga bersih dari Excel di Master data (portal kosong sampai ini dilakukan)
- [ ] Buat proyek pertama di Daftar proyek; pastikan halaman proyek tidak lagi menampilkan "Belum ada proyek"
- [ ] `robots.txt` memuat `Disallow: /portal/`; semua halaman portal `noindex`

## 6a. Deploy ulang (update situs)
- Deploy ulang boleh menimpa seluruh `public_html`. Akun, kata sandi, 2FA, data proyek, dan unggahan aman karena tersimpan di `doing-data/` (di luar folder web).
- Pindah otomatis dari versi lama: saat portal pertama dibuka setelah pembaruan ini, `portal/api/data/portal.sqlite` disalin ke `doing-data/portal.sqlite`, berkas lama diganti nama menjadi `portal.sqlite.moved-<waktu>` (jangan dihapus dulu sampai portal dicek). Unggahan dan data form ikut disalin.
- **Setelah setiap deploy, buka portal sekali** (halaman mana saja). Portal mendeteksi deploy baru lalu memulihkan sendiri berkas publik yang tertimpa: foto CMS (`assets/uploads/`), company profile (`assets/files/`, `site-files.json`), data portofolio/jurnal/tim (`assets/data/*.js`), dan halaman jurnal/proyek hasil CMS. Salinan berkas publik ini disimpan di `doing-data/public/`.
- Jangan unggah `portal/api/data/portal.sqlite` dari komputer lokal ke server; itu akan dianggap data lama dan dipindahkan ke `doing-data` hanya bila `doing-data` belum punya basis data.

## 7. Cadangan dan enkripsi (wajib sebelum data asli dimasukkan)

**Ringkasan:** data sensitif dienkripsi di basis data; cadangan terenkripsi dibuat setiap hari pukul 23:59 WIB dan disimpan 7 hari ("Cadangan disimpan 7 hari, lalu dihapus otomatis").

### 7.1 Kunci enkripsi
- [ ] Buka portal sebagai CEO sekali (kunci `da.key` dibuat otomatis). Cek Akses → "Cadangan & enkripsi": kunci harus berstatus **Di luar folder web**.
- [ ] Bila masih "Di dalam folder web": lewat File Manager buat folder `.doing-secrets` **di samping** `public_html` (satu tingkat di atas, bukan di dalamnya), pindahkan `public_html/portal/api/data/.da.key` ke `.doing-secrets/da.key` (nama berkas tetap `da.key`), izin folder 700 dan berkas 600. Muat ulang panel.
- [ ] **Unduh salinan `da.key`** (File Manager → klik kanan → Download) dan simpan di tempat aman yang bukan server ini (pengelola kata sandi, atau flashdisk di brankas). Tanpa kunci, data terenkripsi dan semua cadangan tidak bisa dibuka lagi.
- [ ] Jangan mengunggah ulang atau menghapus `.doing-secrets/` saat memperbarui situs. Unggah hanya isi `public_html`.

### 7.2 Cron Hostinger (cadangan 23:59 WIB)
Cron bersifat disarankan. Tanpa cron, cadangan tetap jalan otomatis saat ada yang membuka portal setelah 23:59, tetapi bisa terlambat bila portal sepi.

1. hPanel → **Advanced** → **Cron Jobs** → buat cron baru, jenis PHP / custom.
2. Perintah (sesuaikan `<user>` dan `<domain>`; lihat jalur sebenarnya di File Manager atau di bagian PHP hPanel):
   ```
   /usr/bin/php /home/<user>/domains/<domain>/public_html/portal/api/backup.php
   ```
   Contoh: `/usr/bin/php /home/u123456789/domains/doing-architecture.com/public_html/portal/api/backup.php`
3. Jadwal: `59 23 * * *` (menit 59, jam 23, setiap hari) **bila server berzona WIB**. Server Hostinger umumnya berzona **UTC**; setara 23:59 WIB adalah **16:59 UTC**, jadi pakai `59 16 * * *`.
4. Cara memeriksa zona server: buat cron sementara `date >> /home/<user>/cron-tes.txt` dengan jadwal tiap menit, lihat isi berkas (mis. `UTC`/`WIB`, dan jamnya), lalu hapus cron itu. Atau di SSH: `date`.
5. Setelah cron berjalan sekali, panel "Cadangan & enkripsi" menampilkan **Cron aktif** dan waktu jalan terakhir. Bila tetap "Cron belum terdeteksi", periksa jalur PHP dan jalur berkas.
6. Uji manual lebih dulu: tekan "Cadangkan sekarang" di panel, atau jalankan perintah cron lewat SSH; berkas `backup-…dab` harus muncul di `doing-backups/`.

### 7.3 Pemeriksaan rutin
- [ ] Setiap minggu: panel menunjukkan cadangan terakhir kurang dari 26 jam. Peringatan merah muncul bila lebih lama.
- [ ] Unduh satu cadangan berkala (tombol Unduh, khusus CEO) dan simpan di luar server.
- [ ] Setelah kenaikan versi PHP atau pemindahan hosting: jalankan cadangan manual dan uji pemulihan (7.4).

### 7.4 Memulihkan cadangan (manual, aman)
Pemulihan tidak pernah menimpa data aktif secara otomatis. Perlu akses SSH atau cron sekali pakai, dan berkas `da.key` yang sama.
1. Siapkan kunci: bila server baru, letakkan `da.key` cadangan Anda di `<induk public_html>/.doing-secrets/da.key` (atau set `DA_SECRET_KEY`).
2. Ekstrak ke folder kosong di luar situs:
   ```
   /usr/bin/php /home/<user>/domains/<domain>/public_html/portal/api/backup.php --restore /home/<user>/domains/<domain>/doing-backups/backup-YYYYMMDD-HHMM.dab --to /home/<user>/pulih
   ```
   Hasil: `portal.sqlite`, `uploads/`, `site-data/`, `manifest.json`. Pesan "kunci salah atau berkas rusak" berarti `da.key` tidak cocok.
3. Hentikan penulisan (beri tahu tim), lalu ganti nama sementara `doing-data/portal.sqlite` menjadi `portal.sqlite.lama` untuk berjaga-jaga.
4. Salin `pulih/portal.sqlite` ke `/home/<user>/domains/<domain>/doing-data/portal.sqlite`; hapus berkas `portal.sqlite-wal` dan `portal.sqlite-shm` di folder itu bila ada.
5. Salin isi `pulih/uploads/` ke `doing-data/uploads/`.
6. Salin isi `pulih/site-data/` ke `public_html/assets/data/` dan ke `doing-data/public/assets/data/` (salinan untuk pemulihan setelah deploy).
7. Buka portal, masuk, dan periksa: daftar proyek, satu dokumen Penggajian (angka terbaca), registri klien. Bila ada yang salah, kembalikan `portal.sqlite.lama`.
8. Hapus folder `pulih` setelah selesai (isinya tidak terenkripsi).

Perintah lain: `php backup.php` (cadangan sekarang), `php backup.php --status`, `php backup.php --migrate` (enkripsi ulang data lama, aman diulang).
