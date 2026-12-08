# Skrip pembangun (tidak perlu diunggah ke Hostinger — .htaccess memblokir .py/.md)

Python 3 standar, tanpa paket tambahan. Jalankan dari folder `_build/`, argumen = folder situs (`..`).

| Skrip | Menghasilkan |
|---|---|
| `build_public.py` (+ `copy_text.py`) | Situs publik ID/EN |
| `build_portal.py` | Portal: login, halaman Proyek, dan `shell()` yang dipakai skrip lain |
| `build_core.py` | D0 Dashboard, D1 Data, D2 CRM, D11 Akses |
| `build_ops.py` | D5 Pengadaan, D6 Finance, D7 HR, D8 Administrasi, D9 Serah terima |
| `build_d3_biaya.py` | D3 RAB, RAP, DHSP, AHSP |
| `build_d3_umum.py` | D3 Ringkasan, Kontrak, Jadwal/Kurva S, Kalender & material (kalender.js), Pengawasan, Dokumen |
| `build_d4_progres.py` | D4 Ringkasan, Input lapangan, Harian, Absensi, Mingguan, Bulanan, Opname |
| `build_d4_mutu.py` | D4 Material, Inspeksi, NCR, Perubahan, Berita acara |
| `build_d10.py` | D10 Jurnal + editor portofolio + halaman cerita publik (jalankan **setelah** build_public.py) |
| `build_all.py` | Menjalankan semuanya dengan urutan yang benar |
| `tools/extract_leis.py` | Alat lama (tidak dipakai v1.0, tidak ada di build_all): ekstrak BoQ Excel |

Cukup: `python3 build_all.py ..` (dari `_build/`) atau `python3 _build/build_all.py` (dari folder situs).
Setiap build memberi nomor versi baru (`?v=`) pada file portal supaya browser tidak memakai versi lama.

**Database biaya (Master data):** `tools/import_cost_db.py` mengubah Excel v4 (DA_01–DA_05) menjadi `portal/data/seed/*.json.gz` + `manifest.json`
(diblokir `.htaccess`, dibaca server saat Head/CEO menekan "Muat database biaya"). Taruh kelima Excel di `_build/costdb_in/` (tidak di-commit) lalu
`python3 -I _build/tools/import_cost_db.py`. Skrip memeriksa: harga tiap kota terisi, kode ganda diberi akhiran `#2`. Setelah membuat ulang, Head/CEO memakai "Muat ulang & timpa master".

Excel BoQ tidak disimpan di repo. Untuk ekstrak ulang, salin `261130_BoQ - LEIS.xlsx` ke `_build/leis_in/boq.xlsx`
lalu `python3 -I tools/extract_leis.py` (lihat bagian atas skrip untuk path).
