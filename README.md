# doing architecture — prototipe website

Situs publik (Indonesia + English) dan portal internal (mock) untuk **doing architecture**.
HTML + CSS + sedikit JavaScript. Tanpa framework, tanpa build, tanpa CDN.
Foto masih placeholder. Teks umum (beranda, layanan, proses, studio, jurnal, kontak) sudah berupa draf
ID + EN; cerita proyek dan testimoni masih lorem ipsum sampai data asli tersedia.
Brief lengkap dan keputusan desain ada di [`CLAUDE.md`](CLAUDE.md).

## Isi folder

```
/                     Beranda (ID)
proyek/ layanan/ proses/ studio/ jurnal/ kontak/    Halaman ID
terima-kasih/         Halaman setelah form terkirim (noindex)
en/                   Versi English (projects/ services/ process/ studio/ journal/ contact/ thank-you/)
form/brief.php        Penerima form brief (PHP, jalan di Hostinger)
form/data/            Salinan brief (brief.csv) — terkunci dari publik
404.html              Halaman tidak ditemukan
portal/               Portal internal (mock, noindex)
_build/               Skrip Python pembangun halaman (tidak perlu diunggah)
portal/data/leis.js   Data proyek DA-LEIS-2608 hasil ekstrak BoQ Excel
portal/data/lib.js    Pustaka global: harga Bahan/Jasa/Sewa + AHSP PUPR (dari BoQ Excel)
portal/assets/ui.js      Dialog bergaya, notifikasi (lonceng), urungkan/ulangi (Cmd/Ctrl+Z), tanda tangan & E-Sign
portal/assets/topbar.js  Jam, tanggal, dan cuaca lokasi proyek di bilah atas (Open-Meteo)
portal/assets/store.js   Inti data portal: proyek, dokumen + alur persetujuan, file/foto (IndexedDB), kompres foto, logo
portal/assets/forms.js   Mesin formulir: satu skema → daftar, editor sederhana (draf otomatis), pratinjau A4, PDF
portal/assets/report.js  Template laporan seragam (kop + logo + tanda tangan) & Unduh PDF
portal/assets/*-decks.js, d3-*.js, d4-*.js   Format per deck (skema + tombol keterhubungan)
assets/data/portfolio.js Cerita portofolio yang tayang di situs publik (ekspor dari portal)
docs/                 Konsep format laporan & keterhubungannya
assets/css/site.css   Satu-satunya CSS situs publik (warna & font di bagian :root)
assets/js/site.js     Menu mobile, filter proyek, tahun footer
assets/img/           Gambar placeholder + gambar Open Graph
sitemap.xml  robots.txt  llms.txt  llms-full.txt  humans.txt  site.webmanifest  favicon.svg
.htaccess             Pengaturan Hostinger (404, cache, sembunyikan file .md)
_headers              Pengaturan Cloudflare Pages (noindex portal)
```

## Bangun ulang halaman

Halaman dibuat oleh skrip Python di `_build/`. Setelah mengubah skrip, jalankan dari folder ini:

```bash
python3 _build/build_all.py
```

## Lihat di komputer sendiri

Buka Terminal di folder ini, lalu:

```bash
python3 -m http.server 8000
```

Buka `http://localhost:8000` di browser.

## Unggah ke Hostinger

**Cara A — File Manager (paling mudah)**
1. hPanel → Websites → Kelola → **File Manager** → buka folder `public_html`.
2. Unggah **seluruh isi** folder ini (bukan foldernya) ke `public_html`.
   Tip: zip dulu isinya, unggah zip, lalu klik kanan → *Extract*.
3. Pastikan file `.htaccess` ikut terunggah (aktifkan "show hidden files").

**Cara B — Git (otomatis dari GitHub)**
1. hPanel → Advanced → **GIT** → isi alamat repo GitHub, branch `main`, folder kosong (= `public_html`).
2. Klik *Create*, lalu *Deploy*. Aktifkan *Auto Deployment* dan pasang webhook di GitHub bila ingin setiap push langsung tayang.
   `public_html` harus kosong saat pertama kali deploy.

Setelah SSL aktif, buka `.htaccess` dan hapus tanda `#` di 3 baris "Paksa HTTPS".

## Form brief proyek

Form di Beranda dan Kontak dikirim ke `form/brief.php`. Di Hostinger, skrip ini:
1. menyaring spam (kolom jebakan tersembunyi, isian terlalu cepat, maks. 5 kiriman/jam per IP),
2. mengirim email ke `halo@doing-architecture.com`,
3. menyimpan salinan ke `form/data/brief.csv` (bisa diunduh lewat File Manager, tidak bisa dibuka publik).

Sebelum tayang: buat email `noreply@` dan `halo@` di hPanel → Email, lalu sesuaikan dua alamat di bagian atas `form/brief.php`.
Di pratinjau lokal (`python3 -m http.server`) PHP tidak jalan, jadi form menampilkan pesan "Pratinjau lokal".
Di Cloudflare Pages PHP juga tidak jalan — form hanya berfungsi di Hostinger.

## Agar mudah ditemukan Google dan AI

Sudah disiapkan: title/description per halaman, Open Graph, hreflang ID↔EN, data terstruktur JSON-LD
(profil bisnis, layanan, FAQ, artikel, breadcrumb), `sitemap.xml`, `robots.txt` yang mengizinkan
mesin pencari dan bot AI (Google, Bing, ChatGPT, Claude, Perplexity), serta `llms.txt` + `llms-full.txt`
(profil studio dalam teks biasa untuk asisten AI). Nama "doing architecture", "Do/ing Architecture",
dan "doingarchitecture" dicantumkan sebagai nama alternatif.

Setelah situs tayang:
1. **Google Search Console** → tambah domain → salin kode verifikasi ke `index.html` (bagian komentar
   "Verifikasi mesin pencari") → kirim `sitemap.xml`.
2. **Bing Webmaster Tools** → impor dari Search Console (Bing juga dipakai ChatGPT & Copilot).
3. **Google Business Profile** → buat profil dengan nama, alamat, dan nomor yang *persis sama* dengan footer situs.
4. Setelah punya Instagram/LinkedIn/Google Maps: isi tautan di footer (cari `href="#"`) dan isi
   `"sameAs": []` di JSON-LD `index.html`, `en/index.html`, `studio/`, `en/studio/` dengan alamat profil tersebut.
5. Ganti koordinat `geo` di JSON-LD beranda dengan titik lokasi studio sebenarnya.

## Ganti domain

Domain sementara ditulis `https://www.doing-architecture.com`. Kalau domain berbeda, cari-dan-ganti teks itu
di semua file `.html`, `sitemap.xml`, `robots.txt`, dan `llms.txt`.

## Ganti nomor WhatsApp, email, warna

- WhatsApp: cari `62XXXXXXXXXX` di semua file `.html`, ganti dengan nomor (format 62…, tanpa + dan spasi).
- Email/telepon/alamat: ada di footer setiap halaman dan di halaman Kontak.
- Warna: situs memakai hitam-putih saja (`--accent` = hitam). Token ada di bagian atas
  `assets/css/site.css` **dan** `portal/assets/portal.css`. Badge status di portal tetap hijau/kuning/merah + teks.

## Portal internal (prototipe)

**Fitur bilah atas:** urungkan/ulangi (Cmd/Ctrl+Z, Cmd+Shift+Z / Ctrl+Y), lonceng notifikasi (permintaan tanda tangan
dikirim ke atasan yang berwenang), profil & tanda tangan (klik nama), jam berjalan + jam analog + cuaca lokasi proyek.
Cuaca dan pencarian koordinat memakai Open-Meteo (tanpa kunci API) — satu-satunya permintaan ke luar, hanya di portal.
**AHSP:** tiga set — PUPR (dipakai RAB), RAP V1 doing (dipakai RAP), dan Analisa sendiri (khusus proyek), semuanya
memakai satu tabel harga **Bahan, Jasa & Sewa**.

**Satu proyek:** portal kini fokus ke **DA-LEIS-2608 · Renovasi LEIS** (Sukabumi). RAB, AHSP, jadwal, Kurva S,
kebutuhan tukang/material, daftar gambar, dan temuan CEK KESESUAIAN diambil dari `261130_BoQ - LEIS.xlsx`
(total Rp575.963.422,87 → dibulatkan Rp575.960.000). Termin, data personel, dan realisasi masih contoh.
Spesifikasi format laporan dan alur datanya: [`docs/konsep-format-laporan.md`](docs/konsep-format-laporan.md).

**Tambah proyek:** tombol **+ Proyek** di bilah atas (hanya CEO & Head) → `portal/proyek/`. Proyek baru
langsung aktif; RAB, AHSP, DHSP, jadwal, dan semua laporannya diisi dari web. Hapus proyek: hanya CEO.

**Semua laporan diisi lewat web** dengan formulir sederhana dan tersimpan sebagai **draf** otomatis.
Alur: Draf → Diajukan → Diperiksa → Disetujui (atau Dikembalikan dengan alasan; Revisi membuat rev.1, rev.2 …).
- **Perencanaan (dibuat di web):** Kontrak, RAB, RAP, DHSP, AHSP, Jadwal & Kurva S, Rencana/Laporan pengawasan.
  Gambar, RKS, RKK, justifikasi teknis, dan dokumen lain: **unggah file** di *Dokumen* (versi R0, R1 …).
- **Konstruksi (semua dibuat di web):** harian (+ input lapangan di HP), absensi, mingguan, bulanan, opname,
  permintaan material, inspeksi, NCR, perubahan (CCO), berita acara.
- **Saling terhubung:** laporan harian → realisasi Kurva S, mingguan, opname → tagihan termin (Finance);
  permintaan material → PO → penerimaan; absensi → upah mingguan → pembayaran; inspeksi/pengawasan → NCR →
  CCO → RAB; berita acara serah terima → masa pemeliharaan & retensi (D9).

**Unduh PDF:** setiap laporan punya tombol *PDF* → dialog cetak browser → pilih *Simpan sebagai PDF*.
Format seragam di kertas **A4**, tegak (bawaan) atau mendatar untuk tabel lebar (RAB lengkap, RAP, Kurva S, opname):
kop logo, blok PROYEK/LOKASI, nomor & status dokumen, tabel bergaris gaya Excel, tanda tangan + cap persetujuan.

**Ganti logo:** D11 *Akses* → *Identitas & logo* (CEO/Head): unggah logo baru (SVG/PNG/JPG) dan nama brand;
langsung dipakai di kop semua laporan. Logo situs publik: ganti file `assets/img/logo.svg`
(ukuran tampil 190×26 — pakai SVG atau PNG lebar dengan nama file yang sama).

**Foto dikompres otomatis** saat diunggah (laporan, dokumen, portofolio, jurnal, logo): diperkecil ke
maks. 1600–2000 px dan disimpan sebagai WebP/JPEG berkualitas tinggi, jadi tetap jelas tapi ringan (mis. 4 MB → ±300 KB).

**Batas penyimpanan prototipe:** data tersimpan di browser (localStorage ±5 MB untuk data, IndexedDB untuk foto/file).
Pindah browser/komputer = data tidak ikut; pakai D11 → *Data di browser* → *Unduh cadangan* untuk memindahkan.

**Portofolio (D10 → situs publik):** Head dan CEO menulis cerita proyek bergaya Medium di D10. Di prototipe,
situs publik di browser yang sama langsung menampilkannya. Untuk tayang sungguhan: *Ekspor untuk situs* →
unggah `portfolio.js` ke `assets/data/` di Hostinger.

- Alamat: `/portal/`
- Akun CEO prototipe: **admin157 / admin157**
- Akun contoh lain (kata sandi `demo1234`): `head.konstruksi`, `head.desain`, `sm.leis` (Team Leader), `staf.finance`,
  dan `tl.lapangan2` (contoh pengajuan Head yang menunggu persetujuan CEO).
- CEO bisa membuat akun baru di **D11 Akses & akun**.

**Kasta penambahan akun**

| Pembuat | Boleh membuat | Divisi | Status akun baru |
|---|---|---|---|
| CEO | CEO, Head, Team Leader, Staff | semua | langsung aktif |
| Head | Team Leader, Staff | divisinya sendiri | menunggu persetujuan CEO |
| Team Leader, Staff | — | — | — |

- **Serah/bagi wewenang CEO:** CEO membuat akun baru dengan tingkat CEO → wewenangnya sama penuh.
  Sistem menjaga minimal satu CEO tetap aktif.
- **Persetujuan:** pengajuan dari Head muncul di Dashboard CEO ("Menunggu persetujuan saya") dan di
  D11 → "Pengajuan akun". Sebelum disetujui, akun belum bisa dipakai masuk.

**Menu per peran:** CEO semua deck · Head: Dashboard + deck divisi + Jurnal + Akses (akun timnya) · Team Leader/Staff: Dashboard + deck divisi + Jurnal.

> ⚠️ **Bukan keamanan sungguhan.** Akun & kata sandi disimpan di `localStorage` browser dan bisa dibaca
> siapa pun yang membuka `portal/assets/portal.js`. Akun yang dibuat hanya ada di browser tempat ia dibuat.
> Jangan memasukkan data asli. Login sungguhan dibuat nanti di server (`portal.doing-architecture.com`).
