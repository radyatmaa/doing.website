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
- [ ] Buat/klaim profil di business.google.com dengan nama **persis** "doing architecture" dan alamat yang sama dengan situs (NAP konsisten)
- [ ] Kategori utama "Kontraktor umum" (General contractor), tambahan "Arsitek", "Desainer interior", "Kontraktor renovasi rumah"
- [ ] Area layanan: Jakarta, Bogor, Depok, Tangerang, Tangerang Selatan, Bekasi
- [ ] Jam buka sama dengan situs (Senin–Jumat 09.00–17.00)
- [ ] Situs web: https://www.doing-architecture.com/ ; tombol chat/WhatsApp ke nomor resmi
- [ ] Unggah ≥ 10 foto proyek nyata + logo + sampul
- [ ] Verifikasi (kartu pos/video), lalu tempel URL Maps ke `sameAs` dan footer
- [ ] Minta ulasan dari 3–5 klien terakhir (tautan ulasan GBP)

## 5. Setelah unggah ke Hostinger
- [ ] `https://www.doing-architecture.com/portal/data/leis.js` → 403
- [ ] `/klien/` tidak terindeks (robots `Disallow: /klien/` + meta noindex)
- [ ] Buat tautan portal klien dari Proyek → Portal klien & WhatsApp, buka di ponsel
- [ ] Kirim form brief uji, pastikan masuk ke CRM (D2) dan email
- [ ] Flush cache CDN Hostinger
- [ ] Daftarkan sitemap `https://www.doing-architecture.com/sitemap.xml` di Search Console
