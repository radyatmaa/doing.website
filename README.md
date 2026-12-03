# doing architecture — prototipe website

Situs publik (Indonesia + English) dan portal internal (mock) untuk **doing architecture**.
HTML + CSS + sedikit JavaScript. Tanpa framework, tanpa build, tanpa CDN.
Semua foto dan teks masih **dummy**. Brief lengkap ada di [`CLAUDE.md`](CLAUDE.md).

## Isi folder

```
/                     Beranda (ID)
proyek/ proses/ studio/ jurnal/ kontak/    Halaman ID
en/                   Versi English (projects/ process/ studio/ journal/ contact/)
404.html              Halaman tidak ditemukan
portal/               Portal internal (mock, noindex)
assets/css/site.css   Satu-satunya CSS situs publik (warna & font di bagian :root)
assets/js/site.js     Menu mobile, filter proyek, tahun footer
assets/img/           Gambar placeholder + gambar Open Graph
sitemap.xml  robots.txt  llms.txt  favicon.svg
.htaccess             Pengaturan Hostinger (404, cache, sembunyikan file .md)
_headers              Pengaturan Cloudflare Pages (noindex portal)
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

## Ganti domain

Domain sementara ditulis `https://doingarchitecture.id`. Kalau domain berbeda, cari-dan-ganti teks itu
di semua file `.html`, `sitemap.xml`, `robots.txt`, dan `llms.txt`.

## Ganti nomor WhatsApp, email, warna

- WhatsApp: cari `62XXXXXXXXXX` di semua file `.html`, ganti dengan nomor (format 62…, tanpa + dan spasi).
- Email/telepon/alamat: ada di footer setiap halaman dan di halaman Kontak.
- Warna aksen: `--accent` di bagian atas `assets/css/site.css` **dan** `portal/assets/portal.css`.

## Portal internal (prototipe)

- Alamat: `/portal/`
- Akun CEO prototipe: **admin157 / admin157**
- Akun contoh lain (kata sandi `demo1234`): `head.konstruksi`, `head.desain`, `sm.dolor` (Team Leader), `staf.finance`.
- CEO bisa membuat akun baru di **D11 Akses & akun**.

**Kasta penambahan akun**

| Pembuat | Boleh membuat | Divisi |
|---|---|---|
| CEO | Head, Team Leader, Staff | semua |
| Head | Team Leader, Staff | divisinya sendiri |
| Team Leader, Staff | — | — |

**Menu per peran:** CEO semua deck · Head: Dashboard + deck divisi + Jurnal + Akses (akun timnya) · Team Leader/Staff: Dashboard + deck divisi + Jurnal.

> ⚠️ **Bukan keamanan sungguhan.** Akun & kata sandi disimpan di `localStorage` browser dan bisa dibaca
> siapa pun yang membuka `portal/assets/portal.js`. Akun yang dibuat hanya ada di browser tempat ia dibuat.
> Jangan memasukkan data asli. Login sungguhan dibuat nanti di server (`portal.doingarchitecture.id`).
