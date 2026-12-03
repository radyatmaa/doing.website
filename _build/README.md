# Skrip pembangun (tidak perlu diunggah ke Hostinger — .htaccess memblokir .py/.md)

Python 3 standar, tanpa paket tambahan. Jalankan dari folder `_build/`, argumen = folder situs (`..`).

| Skrip | Menghasilkan |
|---|---|
| `build_public.py` (+ `copy_text.py`) | Situs publik ID/EN |
| `build_portal.py` | Portal: login, D0–D2, D5–D9, D11 (`shell()` dipakai skrip lain) |
| `build_d3.py` | D3 Perencanaan (kontrak, RAB, RAP, AHSP, jadwal, pengawasan, dokumen) |
| `build_d4.py` | D4 Konstruksi (laporan harian … berita acara) |
| `build_d10.py` | D10 Jurnal + editor portofolio + halaman cerita publik (jalankan **setelah** build_public.py) |
| `tools/extract_leis.py` | `portal/data/leis.js` dari BoQ Excel |

Urutan: `extract_leis.py` → `build_public.py ..` → `build_portal.py ..` → `build_d3.py ..` → `build_d4.py ..` → `build_d10.py ..`

Excel BoQ tidak disimpan di repo. Untuk ekstrak ulang, salin `261130_BoQ - LEIS.xlsx` ke `_build/leis_in/boq.xlsx`
lalu `python3 -I tools/extract_leis.py` (lihat bagian atas skrip untuk path).
