# CLAUDE.md — website & portal do/ing architecture

Catatan untuk Claude Code. **Baca bagian 0 dulu**: isinya keadaan proyek sekarang dan berlaku di atas brief awal (bagian 1–10). Bagian 1–10 adalah brief prototipe awal (3 Des 2026) dan disimpan sebagai riwayat keputusan.

## 0. Keadaan sekarang (diperbarui 8 Des 2026, data tetap saat deploy, 2FA perangkat, master data AHSP + kalender & material)

**Status:** v1.0 sudah dirilis (PR #7–#8), lalu ditambah PR #9–#17. Portal **bukan mock lagi**: login sungguhan, server PHP 8.3 + SQLite, data tersimpan, akses berjenjang dijaga di server. Rilis tanpa data contoh. Bagian 6 ("mock") dan bagian 9 ("di luar cakupan") sudah tidak berlaku.

**Pemilik:** tim inti do/ing architecture (Head kontraktor & bisnis, Head desain & riset). Pemilik **bukan programmer**: jelaskan dengan bahasa sederhana, tulis dokumen dalam Bahasa Indonesia yang lugas. Pemilik juga memakai bahasa Inggris.

**Merek:** selalu tulis **do/ing architecture** (huruf kecil, dengan garis miring) di teks, judul, logo, dan metadata. `alternateName` di JSON-LD boleh tetap memuat variasi lain untuk pencarian.

**Dokumen acuan** (baca sesuai kebutuhan):
- `README.md`: ringkasan, pembaruan terbaru, cara unggah ke Hostinger.
- `docs/tentang-proyek.md`: fitur per modul, arsitektur, hak akses, enkripsi & cadangan.
- `docs/panduan-pengembangan-portal.md`: panduan teknis portal.
- `docs/launch-checklist.md`: langkah sebelum/sesudah tayang, kunci enkripsi, cron, pemulihan cadangan.
- `_build/README.md`: skrip build mana menghasilkan halaman apa.
- `CHANGELOG.md`: riwayat versi.

### Aturan kerja

1. **Jangan menyunting HTML hasil build.** Ubah skrip di `_build/` (atau `_templates/`), lalu jalankan `python3 _build/build_all.py`. Build memberi nomor versi baru (`?v=`) agar cache browser tidak tertahan.
2. Tetap tanpa framework, npm, maupun CDN. Satu-satunya permintaan ke luar: cuaca Open-Meteo di bilah atas portal.
3. CSP `script-src 'self'`: **tidak boleh ada skrip inline** di halaman.
4. Sebelum selesai, periksa: semua skrip build lulus, `php -l` untuk berkas PHP yang diubah, `node --check` untuk berkas JS yang diubah.
5. **Jangan pernah commit** kunci enkripsi (`da.key`, `.da.key`, `.doing-secrets/`), cadangan (`doing-backups/`, `portal/api/data/backups/`), atau basis data (`*.sqlite`). Semuanya sudah ada di `.gitignore`.
6. Kerjakan di branch baru dan buka pull request. Jangan push langsung ke `main` (Hostinger bisa menarik dari `main`).
7. Jangan mengarang angka: harga, AHSP, tarif pajak/BPJS, dan data legal diisi pemilik. Selama kosong, tampilkan keadaan kosong.
8. Badge status portal selalu warna **plus teks**. Portal tetap mobile-first (target sentuh 44 px, input 16 px). Situs publik tidak boleh disentuh saat mengubah portal, dan sebaliknya, kecuali diminta.

### Gaya tampilan sekarang

- **Situs publik** (PR #9–#12): gaya gambar kerja arsitektur hitam-putih. Hero gelap `#0e0e0e` dengan grid tipis, stempel lembar (`SHEET 01`–`07`), garis rambut yang tergambar, strip angka studio (ledger) beranimasi, kartu proyek bergaya monograf, band pernyataan dan CTA gelap. Animasi hanya `transform`/`opacity`, aktif lewat `html.has-motion`, dan menghormati `prefers-reduced-motion`.
- **Studio → Tim**: pop-up "Studio Dossier" (berpindah antar anggota, toggle hitam-putih/warna, tautan `#tim=<id>`). Data tim diisi dari portal (D10 › Tim Studio).
- **Portal** (PR #14): monokrom selaras situs publik, ikon garis SVG 16×16 di semua menu, halaman aktif ditandai blok hitam, pencarian cepat `Ctrl+K`/`Cmd+K`/`/` di `ui.js` (tetap menghormati hak akses). Tata letak cetak A4 tidak diubah.

- **Profil perusahaan** (`/profil-perusahaan/`, `/en/company-profile/`): flipbook A5 di kanan, tombol unduh PDF di kiri. Tombol di Beranda, Studio, dan footer berlabel "Company profile" dan hanya menautkan ke halaman ini (unduh PDF hanya di sini). Section Company profile di Studio menyematkan flipbook yang sama (`flipbook_block()` di `build_public.py`). Aset khusus halaman ini: `assets/css/flipbook.css`, `assets/js/flipbook.js`. Sumber halaman, berurutan: unggahan portal `assets/data/site-files.json` → `companyProfile.pages` (JPEG `assets/files/company-profile-pages/p-001.jpg` …); bawaan di repo `assets/company-profile/profile.json` (PDF Desember 2026, 48 halaman, dibuat ulang dengan `_build/tools/company_profile_default.py`); terakhir 8 halaman HTML cadangan dari `company_profile()` di `build_public.py`.

### Fitur portal terbaru

- **Company profile → flipbook** (D10): setelah PDF diunggah, `portal/assets/site-files.js` merender tiap halaman menjadi JPEG lebar 1000 px di browser pengunggah memakai pdf.js 4.10.38 (legacy build, disalin lokal ke `portal/assets/vendor/pdfjs/`, Apache-2.0, dimuat hanya saat dibutuhkan), lalu mengirimnya ke `site-files.php` (`action=page`, `action=pages_done`). Tombol "Buat ulang halaman flipbook" untuk PDF lama.

- **Urutan menu per pengguna** (PR #15): seret gagang `.navdrag` atau `Alt+↑/↓`. Disimpan di browser (`portal_nav_order:<username>`) dan di server (`users.nav_order_json`, `auth.php` `action=save_nav_order`). Menu Perusahaan selalu tampil penuh.
- **CAPTCHA masuk** (PR #16): huruf + angka, kolom memakai `inputmode="text"` agar HP membuka keyboard QWERTY.
- **Keamanan** (PR #17), semua dijaga di server (`portal/api/auth.php`, `db.php`):
  - wajib ganti kata sandi sebelum memakai portal; aturan sandi: huruf kecil, besar, angka, simbol;
  - 2FA TOTP dengan QR lokal (`portal/assets/qr.js`) dan 10 kode cadangan; kebijakan `off` / `leaders` (CEO & Head, bawaan) / `all`, diatur CEO di D11; CEO bisa mereset 2FA;
  - batas percobaan masuk per IP dan per akun: kunci 15 menit, berlipat sampai 24 jam;
  - versi sesi: sesi lain keluar saat sandi, 2FA, atau peran berubah; sesi keluar setelah 2 jam menganggur;
  - akun non-CEO wajib punya divisi; akun tanpa divisi hanya melihat Dashboard;
  - enkripsi AES-256-GCM (`crypto.php`, `seccrypt.php`) untuk gaji, NIK, NPWP, rekening, BPJS, dan data klien;
  - cadangan terenkripsi harian 23.59 WIB, disimpan 7 hari (`backup.php`, panel di D11 "Cadangan & enkripsi"). Detail di `docs/tentang-proyek.md` dan `docs/launch-checklist.md` bagian 7.

### Master data AHSP & harga (database biaya do/ing 2026)

- Data awal: `portal/data/seed/*.json.gz` dari `_build/tools/import_cost_db.py` (Excel v4 DA_01–DA_05). Dimuat ke `library_data` lewat `data.php` aksi `seed_master` (Head/CEO), logika di `portal/api/master.php`.
- Set: `ahsp:PUPR` = AHSP PUPR Cipta Karya (RAB), `ahsp:DKI` = AHSP Jakarta (RAB), `ahsp:DOING` = AHSP RAP do/ing (RAP, kode tambahan Jakarta berawalan `JKT-`, `rabRef` = pasangan RAB). `harga` = Jabodetabek, `harga:SMG|SBY|SKB`, `material:riil` = satuan beli lapangan.
- AHSP master besar **tidak** ikut bootstrap (`__lazy`), dimuat per halaman lewat `<body data-libs>` / `DAStore.loadLib`. Jangan simpan pustaka besar di localStorage (batas ±5 MB).
- Master diubah langsung hanya Head & CEO; peran lain lewat usulan (`master_proposals`, `master-usulan.js`), disetujui TL/Head/CEO.

### Kalender, jadwal harian & material (format BoQ LEIS)

- Halaman `perencanaan/kalender` (build di `build_d3_umum.py`) + kartu `#pd-kalender` di Dashboard proyek; logika di `portal/assets/kalender.js`, gaya `assets/css/kalender.css`.
- Data proyek `harian` = `{marks:{wbs:{tanggal:1 rencana|2 selesai}}, lead, ahead, pola, workdays}`. Sumber volume: `plan[]` mingguan di RAB; AHSP dari set proyek (RAP do/ing → AHSP RAB), lalu master (RAP do/ing pasangan → AHSP RAB master) bila belum dipanggil ke proyek. Satuan beli dari pustaka `material:riil`.

### Data tetap, deploy ulang & perangkat tepercaya

- Folder data: `portal/api/paths.php` → `da_data_dir()` = env `DA_DATA_DIR`, atau `<induk public_html>/doing-data`, atau (cadangan) `portal/api/data`. **Jangan** menulis path `portal/api/data/...` langsung; pakai `da_data_dir()`, `da_private_upload_dir()`, `da_private_upload_abs()`.
- `da_migrate_legacy_data()` memindah DB/unggahan/form lama sekali. `da_after_deploy()` (dipanggil `da_db()`) mendeteksi deploy baru lewat `deploy_sig` dan memulihkan cermin publik `doing-data/public/` (`assets/uploads`, `assets/files`, `site-files.json`), menulis ulang `assets/data/*.js` CMS, dan SSG. Berkas publik baru harus dicerminkan (`da_mirror_public_file` / `da_mirror_public_sync`).
- 2FA perangkat tepercaya: tabel `trusted_devices`, cookie `da_dev_<hash>` = `id.token` (hanya sha256 token disimpan), 30 hari bergeser. Dicabut oleh `da_bump_session` (kecuali perangkat saat ini bila `$keepCurrent`). `change_password` / `reset_password` meminta `code` bila 2FA aktif.
- Pustaka besar dimuat malas: tampilan yang membaca `S.masterAhsp` harus render ulang saat `S.on("lib", e => e.loaded)` (`onUndo` di `d3-biaya.js` sudah melakukannya). Kalender: AHSP proyek dulu, lalu master (`DOING` → set RAB).

### Mode perusahaan / proyek, master terpusat

- `da_project = "_perusahaan"` = mode perusahaan: `S.current()` → `null`, `S.companyMode()` → true; `S.setCurrent("")` masuk mode ini. Bootstrap mengirim `project=_perusahaan` (server tidak memilih proyek bawaan). Halaman `data-scope="proyek"` menampilkan pemilih proyek (`coModeState` di `topbar.js`).
- Halaman perusahaan (`data-scope="perusahaan"`) **jangan** membaca `S.data()` / `S.project()`; rekap lintas proyek lewat `summary.php`. Master data hanya pustaka (`S.masterAhsp`, `S.masterHarga`, …).
- Kota bawaan: kunci internal tetap `"DEFAULT"` (pustaka `harga`), tampilan pakai `S.kotaLabel()` / `S.defaultKotaInfo()` → kode `JKT` (dicadangkan). Jangan pakai warna kuning untuk sorotan.
- RAPL: `portal/konstruksi/rapl/` (deck akses D3, subnav `SUBNAV["D4"]`; entri subnav ke-3 = deck akses, link disembunyikan bila tidak berhak). `perencanaan/rapl/` hanya pengalihan.
- Hapus RAB: `Saver` opsi `del` (CEO), memanggil `S.resetData("rab")`; server `reset_project_data`/`save_project_data` menolak hapus/kosongkan RAB bila bukan CEO.

- Kategori AHSP tambahan: registri di pustaka `ahsp:index` = `{sets:[{key,label,short,purpose:"RAB"|"RAP",desc,source}]}`; isi di pustaka master `ahsp:<KEY>`, salinan proyek di data proyek `ahsp:<KEY>`. Kode `^[A-Z][A-Z0-9]{1,15}$`, kode bawaan dicadangkan. `S.PSETS` / `S.AHSP_META` / `S.AHSP_SETS` diperbarui di tempat oleh `S.refreshAhspSets()`; `S.ahspSetsFor("RAB"|"RAP")`, `S.addAhspSet`, `S.removeAhspSet` (Head/CEO). Jangan menulis daftar set secara keras; ambil dari `S.PSETS` (d3-biaya memakai `syncSets()`).
- Alur RAB → Kalender → MR: `DAKalender.mats(from, to)` (kalender.js) dipakai MR di `konstruksi/material/`; RAB/RAP menyalin analisa dari master otomatis saat kode diketik (`autoPull` di d3-biaya.js). Lihat `docs/alur-master-perencanaan-konstruksi.md`.
- Minggu jadwal: data proyek `weeks` dibuat `S.weeksFrom(tanggalMulai, n)`; tanggal mulai = MC0/W0 (progres 0%), W1 = 7 hari pertama. `DACalc.weekOf/dayOf` memakai `weeks[0].start` (bukan lagi `project.start`).
- Kalender: realisasi dari LH (`lhMap`), pengurangan pesanan PO/MR (`deductOrders`), `DAKalender.mats(from, to, excludeMrId)`, tab `#biaya` memakai `DAPlus.rapl()` (plus-biaya.js dimuat di halaman kalender).
- Sub menu/tab bertumpuk (flex-wrap, tanpa gulir samping) diatur di akhir `portal/assets/portal.css`; jangan menambah `overflow-x: auto` pada navigasi.

### Masih perlu diisi atau dicek pemilik

- Alamat, telepon, WhatsApp, email (di `_build/build_public.py`), foto asli, data legalitas, tautan media sosial / Google Business Profile (`sameAs`).
- Setelah unggah: Head/CEO menekan **Muat database biaya do/ing 2026** di Master data › AHSP master. Akun tim, company profile PDF.
- Lihat daftar lengkap di `docs/launch-checklist.md` dan `docs/tentang-proyek.md` bagian 7.

---

# Brief prototipe awal (3 Des 2026, sebagian sudah digantikan bagian 0)

Bahasa antarmuka dan isi: **Bahasa Indonesia**.

## 1. Konteks

- **doing architecture** (ditulis juga "Do/ing Architecture") adalah firma **Design & Build** kecil di Jakarta. Firma ini menangani desain sekaligus pembangunannya.
- Tim inti: Head desain & riset, dan Head kontraktor & bisnis. Teks tentang tim selalu memakai suara **"kami"**, tidak memakai orang ketiga.
- Pemilik proyek bukan programmer, jadi kode harus mudah dibaca dan mudah diunggah.
- Yang dibangun ada dua:
  1. **Situs publik:** portofolio dan halaman pertama untuk calon klien. Sederhana, cepat, dan mudah ditemukan Google maupun AI.
  2. **Portal internal (mock):** tampilan setelah login untuk manajemen proyek. Untuk saat ini **hanya tampilan**: tanpa server, tanpa database, tanpa login sungguhan.
- Pembeda utama firma ini adalah layanan **Design & Build satu pintu**. Riset terhadap 20 situs firma arsitektur Indonesia menunjukkan belum ada yang menjelaskannya. Halaman Proses harus menonjolkan hal ini.

## 2. Aturan teknis

1. **HTML + CSS + sedikit JavaScript biasa.** Tidak memakai framework, build tool, npm, maupun CDN. Situs harus bisa langsung diunggah ke Hostinger lewat File Manager (folder `public_html`), atau ke Cloudflare Pages.
2. Struktur file:
   - **Satu file CSS** untuk situs publik (`assets/css/site.css`) dan satu untuk portal (`portal/assets/portal.css`). Keduanya berbagi token warna dan tipografi.
   - **JavaScript seminimal mungkin:** menu mobile, filter proyek, dan pemilih peran di portal. FAQ memakai `<details>`/`<summary>`, bukan JS.
3. **URL bersih berbahasa Indonesia:** setiap halaman berupa folder berisi `index.html` (mis. `/proyek/`, `/proses/`). Tautan memakai path relatif.
4. Pratinjau lokal dijalankan dengan `python3 -m http.server` dari root.
5. **HTML semantik:**
   - Elemen `header`, `nav`, `main`, `article`, `footer`, dan satu `h1` per halaman.
   - Skip link di setiap halaman.
   - `alt` deskriptif pada setiap gambar, walaupun gambarnya dummy, mis. `alt="Foto placeholder: fasad rumah tampak depan"`.
6. **Gambar dummy:**
   - Berupa file SVG lokal di `assets/img/placeholder/` dengan rasio 16x9, 4x3, 3x4, 1x1, dan 3x2. Setiap file berwarna abu netral dengan label rasionya.
   - Jangan memakai layanan gambar eksternal.
   - Setiap `<img>` wajib punya atribut `width`/`height` dan `loading="lazy"` (kecuali hero).
7. **Teks dummy:** lorem ipsum untuk paragraf. Label, menu, judul bagian, tombol, dan nama field form ditulis dalam Bahasa Indonesia sungguhan, karena strukturnya yang sedang diuji.
8. **Dasar SEO** (isi dummy):
   - `<title>` dan `meta description` berbahasa Indonesia di setiap halaman.
   - Tag Open Graph dengan gambar 1200×630 placeholder.
   - JSON-LD `LocalBusiness` di beranda.
   - File `sitemap.xml`, `robots.txt`, dan `llms.txt` di root.
9. **Responsif:** situs publik dirancang desktop 1440 px dan mobile 390 px. Deck konstruksi di portal dirancang **mobile-first** karena dipakai di lapangan.
10. **Portal tidak boleh terindeks:** pasang `<meta name="robots" content="noindex">` di setiap halaman portal, dan `Disallow: /portal/` di `robots.txt`.

## 3. Struktur folder

```
/
├─ index.html                 Beranda
├─ proyek/index.html          Indeks proyek + filter
├─ proyek/rumah-lorem/        3 proyek dummy (template sama)
├─ proyek/flat-ipsum/
├─ proyek/komersial-dolor/
├─ proses/index.html          Proses Design & Build + layanan + FAQ
├─ studio/index.html
├─ jurnal/index.html          Daftar artikel
├─ jurnal/artikel-lorem/      2 artikel dummy (template sama)
├─ jurnal/artikel-ipsum/
├─ kontak/index.html
├─ 404.html
├─ sitemap.xml · robots.txt · llms.txt · favicon.svg
├─ assets/css/site.css
├─ assets/js/site.js
├─ assets/img/placeholder/*.svg
└─ portal/                    Portal internal (mock)
   ├─ index.html              Halaman masuk + pemilih peran
   ├─ dashboard/index.html    D0
   ├─ data/  crm/  perencanaan/  konstruksi/  pengadaan/
   ├─ finance/  hr/  administrasi/  serah-terima/  jurnal/  akses/
   └─ assets/portal.css · portal.js
```

Di versi produksi nanti, portal pindah ke `portal.doing-architecture.com` dengan server dan login sungguhan. Untuk prototipe, portal cukup ditaruh di subfolder `/portal/`.

## 4. Sistem desain

- **Kesan:** putih atau netral dengan **satu warna aksen**, foto besar, tipografi tegas, dan teks sedikit. Bahan acuan: foto bersih ala studio, kejelasan proses ala IBUKU, kemudahan kontak ala RAW, dan pola kartu proyek ala Coop Himmelb(l)au yang diperkecil.
- **Token CSS** di `:root`:
  - `--bg`, `--surface`, `--ink`, `--ink-muted`, `--line`;
  - `--accent` (sementara terakota `#B5532E`, akan diganti warna brand);
  - status `--ok`, `--warn`, `--bad` untuk portal.
- **Font:** system font stack untuk sekarang. Siapkan variabel `--font-display` dan `--font-body` supaya mudah diganti.
- **Skala:**
  - spasi berkelipatan 8 px;
  - lebar konten maksimal 1200 px;
  - grid 12 kolom di desktop, 4 kolom di mobile.
- **Komponen bersama:** tombol (utama/sekunder), kartu proyek, blok fakta, tag lingkup, banner kalimat besar, testimoni, form field, badge status, tabel, dan tab.
- Hindari preloader, GIF berat, dan animasi besar. Transisi halus seperlunya saja.

## 5. Situs publik

**Elemen global** (di semua halaman):

- Header berisi logo teks "doing architecture" dan menu **Proyek · Proses · Studio · Jurnal · Kontak**, plus menu mobile.
- Tombol **WhatsApp melayang**: tautan `https://wa.me/62XXXXXXXXXX?text=...` dengan pesan terisi otomatis.
- Footer berisi alamat, email, dan nomor sebagai **teks** (bukan gambar), tautan media sosial, tahun berjalan, serta tautan kecil **"Masuk"** ke `/portal/`.

### Beranda `/`
1. Hero: satu foto 16:9 layar penuh + satu kalimat posisi (contoh struktur: "Desain dan bangun, satu tim.") + 2 tombol: "Lihat proyek" dan "Diskusikan proyek".
2. Proyek pilihan: 6 kartu, lalu tombol "Semua proyek".
3. Ringkasan proses Design & Build: 5 langkah bernomor, lalu tautan ke `/proses/`.
4. Banner kalimat besar (lorem), sebagai pernyataan studio.
5. Dua testimoni klien.
6. CTA penutup: WhatsApp + form singkat.

### Indeks proyek `/proyek/`
- Filter: **Tipe** (Semua, Rumah, Komersial, Interior, Renovasi) dan **Lingkup** (Semua, Desain, Build, Design & Build). Filter memakai JS sederhana lewat atribut `data-`.
- Grid kartu: foto 4:3, nama proyek, lokasi, tahun, dan tag lingkup. Isi 9 kartu dummy; tiga di antaranya menaut ke halaman detail.

### Detail proyek `/proyek/<slug>/` (template sama untuk 3 proyek)
1. Hero foto 16:9 + nama proyek.
2. **Blok fakta:** tahun · lokasi · luas · tipe · **lingkup (Desain / Build / D&B)** · durasi · tim.
3. Cerita singkat dalam tiga sub-bagian: Kebutuhan → Tantangan → Solusi.
4. Galeri foto campuran ukuran: 1 lebar, lalu 2 berdampingan, lalu 3 berdampingan.
5. **Gambar kerja:** denah dan potongan (placeholder 3x2).
6. **Proses konstruksi:** 3–4 foto berlabel tahap. Bagian ini adalah bukti kemampuan "Build".
7. Testimoni klien.
8. Proyek serupa (2 kartu) + tombol "Diskusikan proyek serupa" ke WhatsApp.

### Proses `/proses/`
1. Pengantar: keuntungan Design & Build satu pintu (lorem, 1 paragraf).
2. **Dua layanan berdampingan:**
   - Opsi A, **Desain saja**: tahapan Preliminary, Mood board, Konsep, DED, EE/RAB, RKS, layanan lain (PBG, pengawasan). Ada **5 titik termin**.
   - Opsi B, **Design & Build**: desain dengan **2 termin**, lalu konstruksi dengan **6 termin progres** sampai serah terima.
   - Titik pembayaran ditandai dengan penanda yang berbeda dari tahap kerja biasa.
3. **Peta tahapan bernomor:** konsultasi → survei & brief → konsep → desain detail + RAB → perizinan → konstruksi → serah terima & pemeliharaan. Setiap langkah menampilkan output yang didapat klien dan perkiraan durasinya.
4. **Kisaran biaya:** "Desain mulai Rp X/m²" dan "Design & Build mulai Rp Y/m²" (placeholder).
5. **FAQ** dengan `<details>`: biaya, durasi, area layanan, renovasi, pembayaran bertahap, garansi.

### Studio `/studio/`
- Arti nama "Do/ing": berpraktik, meneliti, dan membangun (lorem).
- Pendekatan kerja.
- 2 kartu tim dengan foto 3x4 dan bio bersuara "kami".
- Nilai studio (3 butir).
- Opsional: deretan logo "Pernah diliput di".

### Jurnal `/jurnal/` dan `/jurnal/<slug>/`
- Daftar artikel: kartu dengan foto 3x2, judul, tanggal, kategori, dan ringkasan.
- Template artikel: judul, tanggal, penulis, foto utama, isi lorem (dengan h2, kutipan, gambar), dan artikel lain.

### Kontak `/kontak/`
- Tombol WhatsApp besar; email, alamat, dan jam kerja sebagai teks; kotak peta placeholder.
- **Form brief proyek** (belum terkirim ke mana pun, `action="#"`). Field: nama, nomor WhatsApp, lokasi proyek, tipe (pilihan), luas (m²), kisaran budget (pilihan), rencana mulai (pilihan), dan pesan.

### 404
Pesan singkat + tautan ke Beranda dan Proyek.

## 6. Portal internal (mock — sudah digantikan, lihat bagian 0)

**Aturan mock:**

- Tidak ada keamanan sungguhan.
- Halaman `/portal/` adalah form masuk dummy + **pemilih peran**: tingkat (CEO / Head / Team Leader / Staff) × divisi (Desain, Konstruksi, Finance, HR, Administrasi). Pilihan disimpan di `localStorage`. Setiap akses ke storage dibungkus `try/catch`, dengan nilai bawaan CEO.
- Setelah masuk, pengguna **selalu** diarahkan ke Dashboard.
- Menu samping hanya menampilkan deck yang boleh dibuka peran itu. Untuk mock, aturannya cukup sederhana:
  - CEO melihat semua deck;
  - Head melihat deck divisinya + Dashboard;
  - Staff hanya melihat Dashboard, deck divisinya, dan Jurnal.
- Semua angka adalah dummy yang masuk akal, dalam Rupiah. Kode proyek dummy: `DA-2601`, `DA-2602`, `DA-2603`. Kode item pekerjaan (WBS) berbentuk `C.03.02`.

**Tata letak portal:** menu samping (di mobile menjadi menu bawah), bilah atas berisi nama proyek aktif, peran, dan tombol keluar, lalu area isi. Status selalu ditampilkan dengan badge warna (hijau/kuning/merah) **plus teks**, tidak hanya warna.

| Kode | Halaman | Isi yang ditampilkan (dummy) |
|---|---|---|
| D0 | `dashboard/` Dashboard pusat | Kartu per proyek: fase, progres rencana vs realisasi (bar), deviasi Kurva S, SPI & CPI dengan badge warna, biaya vs anggaran. Panel "Menunggu persetujuan saya", panel peringatan, dan kalender tenggat. |
| D1 | `data/` Master data & Data pool | Tab: AHSP induk (versi `AHSP-2027.1`, status), Item pekerjaan/WBS, Klien, Vendor/Subkon/Mandor, Tenaga kerja, Material & alat, Parameter regulasi (dengan tanggal berlaku). |
| D2 | `crm/` CRM & Penawaran | Papan pipeline lead per tahap (Baru → Dikualifikasi → Estimasi → Penawaran → Negosiasi → Menang/Kalah) dan detail lead dari form situs. |
| D3 | `perencanaan/` Perencanaan | Per proyek, lima kelompok berkas: **Kontrak · Teknis (RKS, RKK, RMPK, gambar) · Biaya (RAB, RAP, AHSP) · Jadwal (Kurva S, mingguan, harian) · Laporan (awal, menengah, akhir, pengawasan berkala)**. Setiap berkas punya versi, badge status (WIP / Review / Published / Digantikan), dan riwayat. Grafik Kurva S berupa SVG statis. |
| D4 | `konstruksi/` Konstruksi, site manager | **Mobile-first.** Beranda lapangan dengan tombol besar "Isi laporan hari ini" dan penanda "offline/tersinkron". Tiga kelompok: **Harian** (laporan harian, absensi tukang, material masuk, foto progres), **Mingguan** (progres vs Kurva S, opname, rencana minggu depan, notulen), **Saat dibutuhkan** (permintaan material, masalah & RFI, checklist mutu, K3 & insiden). Form laporan harian lengkap (cuaca, jam efektif, alat, pekerjaan per kode WBS + volume, foto). |
| D5 | `pengadaan/` Pengadaan & Logistik | Tabel permintaan material → PO → penerimaan → invoice dengan status pencocokan, stok lokasi, alat, dan rapor vendor. |
| D6 | `finance/` Finance & cost control | Tabel cost control per WBS: RAB awal · Adendum · RAB revisi · CCO pending · RAP · Komitmen · Realisasi · Proyeksi akhir · Sisa/over. Kartu EV (SPI, CPI), tabel termin klien, kalender pajak, dan proyeksi kas. |
| D7 | `hr/` HR & Tenaga kerja | Data pekerja (skema harian/borongan), rekap upah mingguan, BPJS Jakon per proyek, dan SKK yang mendekati kedaluwarsa. |
| D8 | `administrasi/` Administrasi & Legal | Kontrak & parameter (uang muka, retensi, termin), register CCO → adendum, jaminan, perizinan (PBG, SLF), dan surat. |
| D9 | `serah-terima/` Serah terima & Pemeliharaan | Punch list, BAST I, tiket cacat, hitung mundur masa pemeliharaan, FHO, dan retensi. |
| D10 | `jurnal/` Jurnal & Situs | Editor jurnal (judul, isi, gambar, meta SEO) dengan alur Draf → Review → Terbit, draf halaman proyek, dan inbox form kontak. |
| D11 | `akses/` Admin pengguna & akses | Daftar pengguna, matriks peran (tingkat × divisi × proyek), delegasi, dan log audit. Hanya untuk CEO. |

## 7. Urutan kerja

Kerjakan per tahap. Setelah tiap tahap, berhenti dan tunjukkan hasilnya sebelum lanjut.

1. Fondasi: struktur folder, `site.css` (token + komponen), placeholder SVG, header/footer/WA, dan halaman Beranda.
2. Proyek: indeks + filter dan 3 halaman detail.
3. Proses, Studio, Jurnal (indeks + 2 artikel), Kontak, dan 404.
4. File SEO: meta/OG per halaman, JSON-LD, `sitemap.xml`, `robots.txt`, `llms.txt`.
5. Portal: halaman masuk + pemilih peran, kerangka tata letak, dan Dashboard (D0).
6. Portal: D3 Perencanaan dan D4 Konstruksi (mobile).
7. Portal: deck lainnya (D1, D2, D5–D11).
8. Pemeriksaan akhir (daftar di bawah).

## 8. Daftar periksa selesai

- [ ] Semua tautan menu dan antarhalaman berfungsi lewat `python3 -m http.server`.
- [ ] Tidak ada request ke domain luar (cek tab Network).
- [ ] Tampilan rapi di lebar 390 px dan 1440 px.
- [ ] Setiap gambar punya `alt`, `width`, dan `height`; setiap halaman punya satu `h1`, `title`, dan `meta description`.
- [ ] Filter proyek berfungsi, dan FAQ bisa dibuka/tutup tanpa JS.
- [ ] Pemilih peran di portal mengubah menu yang tampil, dan setiap halaman portal ber-`noindex`.
- [ ] Total ukuran situs publik (tanpa portal) di bawah 1 MB.

## 9. Di luar cakupan (brief awal — sudah tidak berlaku, lihat bagian 0)

- Login sungguhan, server, database, dan penyimpanan data.
- Pengiriman form, integrasi WhatsApp API, dan hitungan pajak/EV yang sungguhan.
- Foto dan teks final.

Spesifikasi lengkap logika portal (aliran data antar-deck, status, rumus, aturan) ada di dokumen "Spesifikasi Deck Portal Internal doing architecture". Untuk prototipe ini, cukup tampilkan bentuk dan isinya.

## 10. Keputusan pemilik (3 Des 2026) — berlaku di atas brief

1. **Warna hitam-putih saja** untuk teks dan latar (`--accent` = hitam). Badge status portal tetap warna + teks.
2. Domain resmi: `https://www.doing-architecture.com` (Hostinger). Non-www & http dialihkan ke sana lewat `.htaccess`.
3. Form brief dikirim lewat `form/brief.php` (PHP Hostinger): email + salinan CSV terkunci, anti-spam. Tanpa layanan pihak ketiga.
4. Halaman EN memakai teks Inggris sungguhan. Teks umum ID juga draf sungguhan; cerita proyek & testimoni tetap lorem sampai ada data asli.
5. Ada halaman **Layanan** untuk SEO: `/layanan/` (Design & Build, jasa arsitek, kontraktor rumah, renovasi rumah, desain interior) + versi `/en/services/`.
6. Tidak ada kalkulator biaya.
7. Tidak ada portal klien untuk sementara. *(Kemudian berubah: portal klien `/klien/` ada sejak PR #6.)*
8. Akun portal: CEO boleh membuat CEO lain (serah/bagi wewenang setara). Akun yang dibuat Head harus disetujui CEO sebelum aktif. Head melihat D11 terbatas untuk mengajukan akun timnya.
9. Proyek renovasi punya bagian **Sebelum & sesudah** (contoh: `/proyek/renovasi-consectetur/`).
10. Belum ada Google Business Profile / media sosial; situs disiapkan dengan JSON-LD, robots.txt ramah bot AI, `llms.txt`, dan `llms-full.txt`. Isi `sameAs` saat profil sudah ada.
