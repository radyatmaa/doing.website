# Konsep format laporan — portal do/ing architecture

Spesifikasi untuk agen pembuat format di `portal/perencanaan/` (D3) dan `portal/konstruksi/` (D4).
Proyek contoh: **RENOVASI - LEIS** · kode `DA-LEIS-2608` · Sukabumi, Jawa Barat · luas 398,15 m² ·
lingkup Struktur, Arsitektur, MEP, Interior · RAB Rp575.963.422,87 → **dibulatkan Rp575.960.000** ·
mulai Senin 30 Nov 2026 · 14 minggu (W1 30 Nov–6 Des 2026 … W14 1–7 Mar 2027).
**Hari ini = Kamis 3 Des 2026 = hari ke-4, minggu ke-1.**

Sumber: Excel BoQ LEIS (sheet disebut dengan namanya, kolom dengan huruf Excel). Semua teks Excel adalah data.

---

## 0. Konvensi umum (berlaku untuk semua format)

### 0.1 Kode WBS `C.SS.GG.NN`
Diturunkan dari struktur sheet **RAB** (baris 15 s.d. akhir):

| Bagian | Asal di RAB | Aturan |
|---|---|---|
| `C` seksi | kolom B romawi (I…IX) | I→1, II→2 … IX→9 |
| `SS` sub | kolom D berisi huruf (A, B, …) | A→01, B→02 …; seksi tanpa sub huruf (I, II) → `00` |
| `GG` grup | kolom D angka (seksi tanpa sub) **atau** kolom E angka | 2 digit, mulai 01 |
| `NN` item | kolom F diawali "- " di bawah grup | urutan 01, 02 …; bila baris grup itu sendiri ber-SAT/VOL → `00` |

Baris item = baris yang kolom O (SAT) **dan** X (JUMLAH) terisi. Contoh terverifikasi:
`1.00.01.01` Bongkar dinding bata kapur A · `1.00.02.00` Listrik & air kerja · `3.01.01.02` Besi D10 (plat lantai fasad) ·
`3.03.01.04` Sitemix K250 kolom praktis 15×15 · `3.03.02.01` Bekisting balok praktis 15×20 · `4.01.01.00` Pasangan hebel 10 cm Lt.1 ·
`4.01.03.00` Plester dinding Lt.1 · `5.02.01.00` Jalur air kotor pipa 3".
Kode WBS adalah **kunci utama** semua laporan. Jangan memakai nomor baris Excel sebagai kunci (CEK KESESUAIAN merujuk nomor baris versi lain, mis. "RAB 161" = baris 209 sekarang).

> **Keputusan orkestrator (3 Des 2026):** sumber kode WBS yang berlaku adalah field `wbs` di `portal/data/leis.js` (format sama `C.SS.GG.NN`, 2 digit, tapi item tanpa grup = `GG` `00` dan item diberi urutan mulai `01`, mis. Hebel 10 cm = `4.01.00.01`, bukan `4.01.01.00`). Contoh kode di dokumen ini bersifat ilustratif — saat merender, cari item berdasarkan nama/urutan di `leis.js`, jangan menulis kode secara manual.
>
> **Termin:** pakai skema yang sudah tampil di D6 Finance — 30 / 20 / 20 / 25 / 5 % dari nilai bulat Rp575.960.000 (DP Rp172.788.000), tetap berlabel "Asumsi".

### 0.2 Kode lain
- **Kode AHSP** = RAB kolom V (mis. `2.3.1`, `3.1.1`); dianalisa di sheet AHSP PERSIAPAN…AHSP LAIN-LAIN, harga di DHSP kolom I.
- **Minggu** `W1…W14`; tanggal mulai minggu ada di RAB baris 12 (serial Excel 46356 = 30 Nov 2026, +7 per minggu).
  Kolom mingguan RAB (pasangan *fraksi volume* | *bobot*): W1 AA|AB, W2 AC|AD, W3 AE|AF, W4 AG|AH, W5 AI|AJ, W6 AK|AL, W7 AM|AN,
  W8 AO|AP, W9 AQ|AR, W10 AS|AT, W11 AU|AV, W12 AW|AX, W13 AY|AZ, W14 BA|BB; total BE|BF.
  Label baris 12–13 Excel salah tulis ("M12", "M13" ganda, "Realisasi") — abaikan label, pakai urutan kolom.
- **Hari ke-n** = tanggal − 30 Nov 2026 + 1 (kalender, termasuk Minggu; JADWAL HARIAN & KEBUTUHAN TUKANG memakai 7 hari/minggu).
- **Periode material** `P1…P6` = 2 minggu (P1 W1–W2 … P6 W11–W12), dari SCHEDULE kolom W…AB.

### 0.3 Nomor dokumen
Pola: `{JENIS}-LEIS-{urut}` (LEIS = bagian tengah kode proyek). Revisi: akhiran `-R1`, `-R2` (R0 tidak ditulis).
Urut 3 digit untuk dokumen harian/insidental, 2 digit untuk mingguan/periodik. Untuk laporan harian, urut = hari ke- (`LH-LEIS-004`).

### 0.4 Angka
Format Indonesia: ribuan titik, desimal koma. Rupiah tanpa desimal di tabel (`1.799.700`), total RAB boleh dua desimal.
Volume 2–3 desimal. **Bobot disimpan sebagai pecahan (RAB Z), ditampilkan persen 3 desimal** (`0,312%`); total 100,000%.

---

## 1. Inventaris format

Ringkasan (detail di 1.1–1.3):

| Kode | Format | Deck | Mode | Frekuensi |
|---|---|---|---|---|
| KTR | Ringkasan Kontrak + Termin Pembayaran | D3 | render | sekali + revisi adendum |
| RAB | Rencana Anggaran Biaya (BoQ) | D3 | render | sekali + revisi |
| RAP | Rencana Anggaran Pelaksanaan (RAB vs biaya) | D3 | render | sekali + revisi |
| AHSP | Analisa Harga Satuan per kode | D3 | render | sekali + revisi |
| JDW | Jadwal Pelaksanaan + Kurva S | D3 | render | sekali + revisi |
| RPB | Rencana Pengawasan Berkala (checklist per tahap) | D3 | render | sekali + revisi |
| GBR | Gambar kerja (daftar = DRAWING LIST) | D3 | unggah | per lembar/versi |
| RKS · RKK · RMPK | Spesifikasi · K3 · Mutu | D3 | unggah | sekali + revisi |
| LAP-AWL/MNG/AKH | Laporan Awal / Menengah / Akhir | D3 | unggah | 3× per proyek |
| LH | Laporan Harian | D4 | form + cetak | harian |
| ABS | Rekap Absensi & Upah Mingguan | D4 | form + cetak | mingguan |
| LM | Laporan Mingguan (progres vs Kurva S) | D4 | turunan + cetak | mingguan |
| LB | Laporan Progres Bulanan (per 4 minggu) | D4 | turunan + cetak | 4-mingguan |
| OPN | Opname + Berita Acara Kemajuan Pekerjaan (BAKP) | D4 | form + cetak | 2-mingguan / per termin |
| MR | Permintaan Material | D4 | form + cetak | saat dibutuhkan |
| LPI | Laporan Pengawasan / Inspeksi | D4 | form + cetak | sesuai RPB |
| NCR | Laporan Ketidaksesuaian & tindak lanjut | D4 | form + cetak | saat ada temuan |
| CCO | Usulan Perubahan Pekerjaan (tambah/kurang) | D4 | form + cetak | saat dibutuhkan |
| BA | Berita Acara (mulai kerja, serah terima sebagian, BAST-1/2) | D4 | form + cetak | per peristiwa |

**Tambahan dengan alasan:** `CCO` ditambahkan karena D6 punya kolom "Adendum · CCO pending" dan CEK KESESUAIAN sudah memuat temuan yang mengubah volume/satuan (no. 3, 4, 15). `ABS` dipisah dari LH karena upah dibayar mingguan (D7) dan butuh tarif UPAH; LH hanya memuat jumlah hadir per jenis. **Tidak dibuat terpisah:** material masuk & K3 harian (menjadi bagian LH), RFI (dicatat sebagai baris "Kendala" di LH / sumber NCR).

Peran (singkatan di tabel): **ST** Staff lapangan (pelaksana) · **TL** Team Leader / Site Manager · **HK** Head Konstruksi ·
**HD** Head Desain · **HF** Head Finance · **CEO**.

### 1.1 D3 Perencanaan — dirender dari data

#### KTR — Ringkasan Kontrak & Termin (`KTR-LEIS-01`)
- Tujuan: satu halaman acuan nilai, waktu, pihak, dan jadwal tagihan. Dibuat HF · diperiksa HK · disetujui CEO.
- **Catatan data:** Excel tidak memuat data kontrak. Isian di bawah bertanda *(asumsi)* harus tampil dengan badge `--warn` "Asumsi — konfirmasi HF" sampai diganti.
- Meta kop: `NILAI KONTRAK|Rp575.960.000` · `MASA PELAKSANAAN|30 Nov 2026 – 7 Mar 2027 (14 minggu)` · `NO. KONTRAK|(asumsi) 001/DA-LEIS/XI/2026`.
- Tabel A "Ringkasan" (2 kolom label–nilai, tanpa colno): Pemberi tugas (klien, dari D1) · Penyedia: do/ing architecture · Lingkup: REKAP F7 · Lokasi: REKAP F8 · Luas: RAB F9 · Nilai sebelum pembulatan: REKAP I67 · Nilai kontrak: REKAP I68 · Terbilang: REKAP B70 · PPN: *tidak tercantum di Excel — konfirmasi* · Tanggal mulai: RAB AA12 · Selesai fisik rencana: W11 (14 Feb 2027, Kurva S 100%) · Serah terima/BAST-1: W14 · Masa pemeliharaan *(asumsi 90 hari)* · Dasar harga: UPAH F10.
- Tabel B "Termin pembayaran":

| [1] Termin | [2] Syarat | [3] % | [4] Nilai (Rp) | [5] Rencana minggu | [6] Dokumen dasar | [7] Status |
|---|---|---|---|---|---|---|
| I Uang muka | Tanda tangan kontrak | 30 | 172.788.000 | W0 (sebelum 30 Nov) | KTR | Lunas/Belum (D6) |
| II | Progres fisik ≥ 35% | 25 | 143.990.000 | W6 (kum. 45,589%) | BAKP di OPN | |
| III | Progres fisik ≥ 70% | 25 | 143.990.000 | W8 (kum. 71,310%) | BAKP di OPN | |
| IV | Progres 100% + BAST-1 | 15 | 86.394.000 | W14 | BA-ST1 | |
| V Retensi | Akhir masa pemeliharaan + BAST-2 | 5 | 28.798.000 | ±Jun 2027 | BA-ST2 | |

  Rumus: [4] = [3] × nilai kontrak; [5] = minggu pertama dengan **kumulatif rencana** Kurva S ≥ syarat; tfoot Σ[3]=100, Σ[4]=575.960.000. Persentase termin *(asumsi)*.

#### RAB — Rencana Anggaran Biaya (`RAB-LEIS`, revisi `-R1`…)
- Dibuat HD/estimator · diperiksa HK · disetujui CEO. Sumber: sheet RAB (kop: RAB B3 "BILL OF QUANTITY").
- Kolom (A4 landscape):

| No | Kolom | Sumber | Rumus |
|---|---|---|---|
| [1] | Kode WBS | turunan 0.1 | — |
| [2] | Uraian pekerjaan | RAB D/E/F (+ H dimensi grup) | — |
| [3] | Spesifikasi teknis | RAB I | — |
| [4] | Sat | RAB O | — |
| [5] | Vol | RAB P | — |
| [6] | HS material | RAB Q | — |
| [7] | HS jasa | RAB R | — |
| [8] | Harga satuan | RAB W | = [6]+[7] (cek: RAB S) |
| [9] | Jumlah harga | RAB X | = [5]×[8] |
| [10] | Bobot % | RAB Z | = [9] ÷ Σ[9] |
| [11] | Kode AHSP | RAB V | — |

- Baris: `tr.sec` "I PEKERJAAN PERSIAPAN" (nilai seksi di [9] dari RAB X baris seksi) · `tr.sub` "A PEKERJAAN …" · grup bertanda `td.ind1` · item `td.ind2` · `tr.subtot` "Sub Jumlah I." (RAB X baris sub jumlah). tfoot: TOTAL JUMLAH 575.963.422,87 · PEMBULATAN 575.960.000 · Terbilang.
- Tab kedua "Rekapitulasi" (sheet REKAP): [1] No (romawi/huruf) · [2] Uraian (REKAP D/E) · [3] Jumlah (REKAP J) · [4] Bobot % = [3]÷total.
- Kolom HS RAPL (S), Jumlah RAPL (T), Margin (U) **tidak** ditampilkan di RAB (milik RAP; RAB adalah dokumen ke klien).

#### RAP — Rencana Anggaran Pelaksanaan (`RAP-LEIS`)
- Tujuan: membandingkan harga jual RAB dengan biaya pelaksanaan; dasar cost control D6. **Rahasia internal** (tidak ke klien).
- Dibuat HK · diperiksa HF · disetujui CEO.
- **Temuan data:** di Excel margin U = 0 dan HS RAPL (S) = harga (W) untuk semua item, jadi biaya pelaksanaan **harus diambil dari AHSP** (baris "D JUMLAH (A+B+C)" = biaya langsung tanpa overhead). 45 analisa AHSP masih 0 (CEK KESESUAIAN no. 13) → item tersebut berstatus "AHSP belum lengkap".

| No | Kolom | Sumber | Rumus |
|---|---|---|---|
| [1] | Kode WBS | 0.1 | |
| [2] | Uraian | RAB | |
| [3] | Sat | RAB O | |
| [4] | Vol | RAB P | |
| [5] | HS RAB | RAB W | |
| [6] | Jumlah RAB | RAB X | |
| [7] | Kode AHSP | RAB V | |
| [8] | HS upah | AHSP baris "JUMLAH HARGA TENAGA KERJA" | |
| [9] | HS bahan | AHSP "JUMLAH HARGA BAHAN" | |
| [10] | HS alat | AHSP "JUMLAH HARGA PERALATAN" | |
| [11] | HS biaya langsung | AHSP "D JUMLAH (A+B+C)" | = [8]+[9]+[10] |
| [12] | Jumlah RAP | | = [4]×[11] |
| [13] | Selisih (margin kotor) | | = [6]−[12] |
| [14] | Margin % | | = [13]÷[6] |
| [15] | Status | | [11]=0 → "AHSP belum lengkap" (warn); [13]<0 → "Rugi" (bad); [14]<10% → "Tipis" (warn); lainnya "OK" |

- Contoh terverifikasi: `2.00.01.00` urugan pasir taman belakang, AHSP 1.3.1: HS RAB 300.000; upah 33.250 + bahan 234.960 + alat 0 = 268.210 → margin 31.790/m³ (10,6%). `1.00.02.00` listrik & air kerja: HS RAB 300.000/bln vs DHSP 1.1.3 = 880.000/bln → **rugi**, tandai merah.
- Ringkasan bawah: Σ RAB, Σ RAP, margin kotor, overhead proyek (input HF), margin bersih.

#### AHSP — Analisa Harga Satuan (`AHSP-LEIS`)
- Dibuat HD/estimator · diperiksa HK · disetujui CEO. Tampil satu blok per kode, dikelompokkan per sheet divisi (Persiapan, Tanah, Struktur, Arsitektur, MEP, Lansekap, Interior, Lain-lain). Daftar isi = DHSP (kode B, uraian D, sat H, harga I).
- Kepala blok: kode (AHSP kol. B), uraian (C), harga satuan (L), baris "Sumber : …".
- Tabel per kode: [1] No (B) · [2] Uraian (C) · [3] Kode komponen (H; L.xx upah, A.xx/Q.xx bahan) · [4] Sat (I) · [5] Koefisien (J) · [6] Harga satuan (K) · [7] Jumlah (L) = [5]×[6].
  Baris `tr.sec`: A TENAGA KERJA, B BAHAN, C PERALATAN; `tr.subtot` "JUMLAH HARGA …"; tfoot: D JUMLAH (A+B+C) · E BIAYA UMUM & KEUNTUNGAN (K = persen, mis. 10%) · F HARGA SATUAN PEKERJAAN (D+E).
- Bila semua koefisien kosong → badge warn "Belum berisi koefisien".
- Footnote: "Kolom [3] mengacu ke sheet UPAH/BAHAN/SEWA". Catat juga: UPAH F10 merujuk SE untuk Kab. Bogor padahal lokasi Sukabumi → tampilkan sebagai catatan konfirmasi.

#### JDW — Jadwal Pelaksanaan + Kurva S (`JDW-LEIS`)
- Dibuat TL · diperiksa HK · disetujui CEO. Tiga tab: **Kurva S**, **Mingguan**, **Harian**.
- **Kurva S** (sheet KURVA-S, level seksi/sub): [1] No (B/C) · [2] Uraian (C/D) · [3] Bobot % (H) · [4]…[17] W1…W14 (I…S untuk W1–W11; W12–W14 = 0) · [18] Total (V).
  Baris bawah (tfoot): RENCANA per minggu (baris 61) · KUMULATIF RENCANA (baris 62) · REALISASI per minggu (dari LM) · KUMULATIF REALISASI · DEVIASI = kum. realisasi − kum. rencana.
  Kumulatif rencana: W1 4,146 · W2 12,569 · W3 19,885 · W4 27,624 · W5 32,739 · W6 45,589 · W7 57,175 · W8 71,310 · W9 80,546 · W10 97,733 · W11 100,000 · W12–W14 100,000.
  Grafik SVG statis: garis rencana (solid) + realisasi (putus-putus, s.d. minggu berjalan), sumbu X W1–W14, Y 0–100%.
  **Catatan:** Kurva S Excel hanya W1–W11; W12–W14 adalah cadangan/penyelesaian & serah terima — tampilkan sebagai catatan, bukan error.
- **Mingguan** (sheet JADWAL PEKERJAAN - WEEK): [1] No · [2] Kode WBS · [3] Uraian · [4] Sat (H) · [5] Volume (I) · [6] Bobot % (J) · [7] Minggu mulai (K) · [8] Minggu selesai (L) · [9] Durasi minggu (M) · [10]…[23] W1…W14 (N…AA, bobot; render sel berisi >0 sebagai blok berwarna gaya Gantt + angka kecil).
- **Harian** (sheet JADWAL PEKERJAAN - HARIAN): per minggu (pilih minggu), kolom [1] Kode WBS · [2] Uraian · [3] Sat · [4] Vol · [5] Hari kerja (M) · [6] Cek jadwal (N: "OK"/"Belum dijadwalkan") · [7]…[13] Sen…Min (sel "x" → blok). Baris "Belum dijadwalkan" diberi badge warn.

#### RPB — Rencana Pengawasan Berkala (`RPB-LEIS`)
- Tujuan: daftar titik periksa (hold/witness point) per tahap, menjadi sumber checklist LPI. Dibuat TL · diperiksa HK · disetujui CEO (HD ikut memeriksa butir desain).
- Kolom: [1] No · [2] Tahap · [3] Kode WBS (rentang, mis. `3.03.*`) · [4] Titik periksa · [5] Kriteria penerimaan · [6] Acuan (RAB I spektek / kode gambar DRAWING LIST O / pasal RKS) · [7] Jenis (H = hold, W = witness, R = review dokumen) · [8] Minggu rencana (JADWAL WEEK K–L) · [9] Pemeriksa (peran) · [10] Temuan desain terkait (CEK KESESUAIAN No + status).
- Baris contoh wajib (dari data):

| Tahap | WBS | Titik periksa | Minggu | CEK terkait |
|---|---|---|---|---|
| Bongkaran | 1.00.01.* | Batas bongkar sesuai gambar, puing keluar lokasi, K3 | W1–W9 | — |
| Struktur praktis | 3.03.* | Bekisting tegak, tulangan 4D10 & sengkang D6, beton K250 (slump, sampel) — **H** sebelum cor | W1–W3 | — |
| Struktur atap fasad | 3.04.*, 4.14.* | Dimensi kolom 20×40, base plate & angkur | W5–W6 | No. 2, 10 (plat baja) |
| Dinding | 4.01.*, 4.03.* | Kelurusan hebel, tebal plester, acian | W1–W4 | — |
| Plafond | 4.05.*, 4.06.* | Jenis rangka — **H** sebelum pembelian | sesuai jadwal | No. 6 (baja ringan vs hollow) |
| Lantai | 4.07.*, 4.08.* | Ukuran & jenis keramik, kerataan, nat | sesuai jadwal | No. 7, 8, 9 |
| Kusen & pintu | 4.09.*, 4.10.* | Satuan/jumlah unit D03, D06; dimensi vs A8-03 | sesuai jadwal | No. 4, 13 |
| Atap | 4.12.*–4.14.* | Panjang nok, kemiringan, uji siram talang | sesuai jadwal | No. 3, 15 |
| MEP plumbing | 5.01.*–5.06.* | Uji tekan pipa air bersih, kemiringan pipa kotor | W1, W6–W10 | No. 11 |
| MEP listrik | 5.07.* | Titik lampu/stop kontak vs gambar, MCB, uji isolasi | W2–W10 | No. 5 |
| Interior & landscape | 6.*–8.* | Dimensi built-in, finishing, tanaman | W7–W11 | No. 13 |
| Serah terima | semua | Punch list sebelum BAST-1 | W12–W14 | — |

  Rentang WBS 4.xx mengikuti huruf sub di REKAP (A=01 … O=15); agen memverifikasi saat render.
- Lampiran "Status QA estimasi": render sheet CEK KESESUAIAN apa adanya: [1] No (B) · [2] Sheet (C) · [3] Lokasi (D) · [4] Uraian (E) · [5] Temuan (F) · [6] Rekomendasi (G) · [7] Status (H → badge: Sesuai/Diperbaiki = ok, Perlu konfirmasi = warn, Perlu tindak lanjut = bad). Butir "Perlu tindak lanjut" dapat diangkat menjadi NCR kategori Desain.

### 1.2 D3 — dokumen unggah saja (tidak dirender)
Semua memakai `.upload-slot` + tabel daftar versi: [1] No · [2] Kode dok · [3] Judul · [4] Versi (R0, R1…) · [5] Tanggal unggah · [6] Oleh · [7] Status (WIP/Review/Published/Digantikan) · [8] Berkas (tautan dummy). Unggah dibuat pemilik, diperiksa/diterbitkan sesuai §5.

| Kode | Dokumen | Pemilik → pemeriksa → penyetuju | Catatan |
|---|---|---|---|
| GBR | Gambar kerja | HD → HK → CEO | Daftar = sheet DRAWING LIST: [1] No (D) · [2] Kode lembar (O: A1-01…, S1-01…, L1-01…) · [3] Judul (E) · [4] Jumlah lembar (P) · [5] Status (Q, atau sel "Done" pada kolom tanggal S… → tanggal selesai) · [6] Keterangan (R) · [7] Versi/berkas. Dikelompokkan I Arsitektur, II Struktur, III MEP (A Mekanikal, B Elektrikal, C Plumbing), IV Landscape. Nomor dokumen = `GBR-LEIS-{kode lembar}` (mis. `GBR-LEIS-A3-01`). |
| RKS | Rencana Kerja & Syarat | HD → HK → CEO | Bisa disusun dari sheet SPEKTEK (nanti dirender); prototipe: unggah. `RKS-LEIS` |
| RKK | Rencana Keselamatan Konstruksi (K3) | TL → HK → CEO | `RKK-LEIS` |
| RMPK | Rencana Mutu Pekerjaan Konstruksi | TL → HK → CEO | `RMPK-LEIS`; RPB adalah turunan terstrukturnya |
| LAP-AWL | Laporan Awal (MC-0, rencana mobilisasi) | TL → HK → CEO | `LAP-AWL-LEIS`, W1 |
| LAP-MNG | Laporan Menengah | TL → HK → CEO | `LAP-MNG-LEIS`, ±W7 (kum. rencana 57%) |
| LAP-AKH | Laporan Akhir (as-built, dokumentasi) | TL → HK → CEO | `LAP-AKH-LEIS`, W14 |

### 1.3 D4 Konstruksi — laporan lapangan (form mobile + tampilan cetak + Unduh PDF)

#### LH — Laporan Harian (`LH-LEIS-{hari ke-, 3 digit}`)
- Dibuat ST (atau TL) setiap hari kerja s.d. 17.00 · diperiksa TL · diketahui HK. `data-report-sign="Dibuat oleh|Pelaksana Lapangan;Diperiksa oleh|Site Manager;Diketahui oleh|Head Konstruksi"`.
- Meta kop: `HARI / TANGGAL|Kamis, 3 Desember 2026` · `HARI KE-|4 dari 98` · `MINGGU KE-|1 (30 Nov – 6 Des 2026)` · `CUACA|Pagi cerah · Siang berawan · Sore hujan` · `JAM KERJA|08.00–16.00 (efektif 7 jam)`.
- **A. Tenaga kerja**: [1] No · [2] Jenis tenaga (KEBUTUHAN TUKANG C) · [3] Rencana (org) (KEBUTUHAN TUKANG, kolom hari: hari ke-4 = kolom R) · [4] Hadir (org) *input* · [5] Selisih = [4]−[3] · [6] Keterangan. tfoot Σ. Rencana hari ke-4: Mandor 1 · Kepala Tukang 1 · Tukang Batu 3 · Tukang Kayu 4 · Tukang Besi 2 · Pekerja 7 = **18**.
- **B. Pekerjaan dilaksanakan**:

| No | Kolom | Sumber | Rumus |
|---|---|---|---|
| [1] | Kode WBS | 0.1 | |
| [2] | Uraian | RAB | |
| [3] | Sat | RAB O | |
| [4] | Vol kontrak | RAB P | |
| [5] | Rencana hari ini | RAB P × fraksi Wk (RAB AA/AC…) ÷ jumlah hari "x" item itu di JADWAL HARIAN minggu k | |
| [6] | Terpasang hari ini | *input* | |
| [7] | Kumulatif s.d. kemarin | Σ [6] LH sebelumnya | |
| [8] | Kumulatif s.d. hari ini | | = [6]+[7] |
| [9] | Progres item % | | = [8]÷[4] |
| [10] | Bobot item % | RAB Z | |
| [11] | Bobot terealisasi % | | = [9]×[10] |
| [12] | Lokasi / as | *input* | |
| [13] | Foto | *input* (nomor foto) | |

  Baris default = item yang bertanda "x" pada hari itu di JADWAL HARIAN (hari ke-4, kolom R): `1.00.01.13` Bongkar dak fasad Lt.2 · `3.03.01.04` Sitemix K250 kolom praktis · `3.03.02.01`–`.04` Bekisting, besi 4D10, besi D6, sitemix balok praktis · `4.01.01.00` Hebel 10 cm · `4.01.02.00` Plester trasram · `4.01.03.00` Plester dinding. Pelaksana boleh menambah item WBS lain (dropdown seluruh item). tfoot: Σ[11] hari ini.
- **C. Material masuk**: [1] No · [2] No. MR / PO · [3] Material (KEBUTUHAN MATERIAL C) · [4] Sat beli (E) · [5] Jumlah diterima *input* · [6] Kondisi (Baik/Rusak/Kurang) · [7] Diterima oleh.
- **D. Alat**: [1] No · [2] Alat (SEWA) · [3] Jumlah · [4] Kondisi · [5] Jam pakai.
- **E. Kendala, RFI & tindakan**: [1] No · [2] Kode WBS · [3] Uraian kendala · [4] Tindakan/usulan · [5] Ref (NCR/CCO no.) · [6] Perlu keputusan dari (peran).
- **F. K3**: Toolbox meeting (Ya/Tidak) · Pekerja ber-APD lengkap (org/total) · Insiden/nyaris celaka (jumlah + uraian) · Ref RKK.
- **G. Foto progres**: grid 2×2 per halaman cetak, keterangan = kode WBS + lokasi.

#### ABS — Rekap Absensi & Upah Mingguan (`ABS-LEIS-{minggu 2 digit}`)
- Input harian per orang (form), rekap dicetak mingguan. Dibuat ST · diperiksa TL · disetujui HK · diketahui HF (pembayaran upah, D7).
- Meta: `MINGGU KE-|1` · `PERIODE|30 Nov – 6 Des 2026` · `MANDOR|(nama)`.
- Tabel per orang: [1] No · [2] Nama (master D1/D7) · [3] Jenis tenaga · [4] Kode upah (UPAH B, mis. L.01.04) · [5]…[11] Sen…Min (1 / ½ / 0) · [12] Total OH = Σ[5..11] · [13] Upah/OH (UPAH I: Pekerja 160.000, Tukang 180.000, Kepala Tukang 210.000, Mandor 250.000) · [14] Lembur (jam) · [15] Jumlah upah = [12]×[13] + lembur · [16] Paraf.
- Tabel rekap per jenis: [1] Jenis · [2] OH rencana minggu (Σ KEBUTUHAN TUKANG kolom hari minggu itu) · [3] OH realisasi = Σ[12] · [4] Selisih · [5] Biaya upah realisasi · [6] OH total RAB (KEBUTUHAN TUKANG I). Catatan: kolom N KEBUTUHAN TUKANG memuat OH yang "belum terjadwal" — tampilkan sebagai peringatan di D3/JDW, bukan di ABS.

#### LM — Laporan Mingguan (`LM-LEIS-{minggu 2 digit}`)
- Turunan otomatis dari LH + ABS; TL menambah narasi. Dibuat TL (Senin minggu berikut) · diperiksa HK · disetujui CEO. Salinan ke klien opsional.
- Meta: `MINGGU KE-|1` · `PERIODE|30 Nov – 6 Des 2026` · `STATUS JADWAL|badge`.
- **Blok ringkasan** (tabel 2 kolom): Rencana minggu ini (RAB Σ bobot Wk; W1 = 4,146%) · Rencana kumulatif · Realisasi minggu ini · Realisasi kumulatif · Deviasi · Status: deviasi ≥ 0 "Sesuai/lebih cepat" (ok), 0 s.d. −5% "Terlambat ringan" (warn), < −5% "Kritis" (bad).
- **A. Progres per item** (item dengan rencana atau realisasi minggu ini, digrup per seksi `tr.sec`):

| No | Kolom | Sumber | Rumus |
|---|---|---|---|
| [1] | Kode WBS | | |
| [2] | Uraian | RAB | |
| [3] | Sat | RAB O | |
| [4] | Vol kontrak | RAB P | |
| [5] | Bobot % | RAB Z | |
| [6] | Rencana bobot minggu ini | RAB kolom bobot Wk (AB, AD …) | |
| [7] | Rencana bobot kumulatif | Σ bobot W1..Wk | |
| [8] | Vol realisasi minggu ini | Σ LH [6] minggu k | |
| [9] | Vol realisasi kumulatif | Σ LH [6] s.d. minggu k | |
| [10] | Progres item % | | = [9]÷[4] |
| [11] | Realisasi bobot minggu ini | | = [8]÷[4]×[5] |
| [12] | Realisasi bobot kumulatif | | = [10]×[5] |
| [13] | Deviasi | | = [12]−[7] |

  tfoot: Σ[6], Σ[7], Σ[11], Σ[12], Σ[13].
- **B.** Rekap tenaga kerja (dari ABS rekap). **C.** Material masuk minggu ini (Σ LH-C). **D.** Kendala & NCR terbuka. **E.** Rencana minggu depan: item dengan RAB fraksi Wk+1 > 0 ([1] Kode · [2] Uraian · [3] Vol rencana = P × fraksi · [4] Bobot rencana). **F.** Kurva S mini (SVG, sama dengan JDW).

#### LB — Laporan Progres Bulanan (`LB-LEIS-{2 digit}`)
- Per 4 minggu: LB-01 W1–W4 · LB-02 W5–W8 · LB-03 W9–W12 · LB-04 W13–W14 (penutup). Dibuat TL · diperiksa HK (fisik) & HF (keuangan) · disetujui CEO. Untuk klien + manajemen.
- **A. Progres per seksi** (level romawi REKAP): [1] No · [2] Uraian seksi · [3] Nilai RAB (REKAP J) · [4] Bobot % · [5] Rencana kum. s.d. periode lalu · [6] Rencana periode ini · [7] Rencana kum. = [5]+[6] · [8] Realisasi kum. lalu · [9] Realisasi periode ini · [10] Realisasi kum. = [8]+[9] · [11] Deviasi = [10]−[7] · [12] Nilai prestasi (Rp) = [10] × total RAB.
- **B. Keuangan** (dari D6, tabel label–nilai): termin tertagih / terbayar · biaya realisasi (PO + upah) · RAP s.d. periode · SPI = Σ[10] ÷ Σ[7] · CPI = nilai prestasi ÷ biaya realisasi · CCO disetujui/pending.
- **C.** Kendala utama & keputusan yang dibutuhkan · **D.** Foto pilihan (maks. 6) · **E.** Rencana periode berikut.

#### OPN — Opname & Berita Acara Kemajuan Pekerjaan (`OPN-LEIS-{2 digit}`)
- Pemeriksaan volume bersama per 2 minggu (selaras P1…P6) untuk pembayaran mandor/borongan; pada minggu syarat termin (W6, W8, W14) menjadi dasar BAKP penagihan.
- Dibuat TL · diperiksa HK · disetujui CEO; untuk termin ditandatangani juga wakil klien: `data-report-sign="Dibuat oleh|Site Manager;Diperiksa oleh|Head Konstruksi;Disetujui oleh|CEO;Mengetahui|Pemberi Tugas"`.
- Meta: `PERIODE OPNAME|W1–W2 (30 Nov – 13 Des 2026)` · `OPNAME KE-|1` · `TERMIN TERKAIT|— / II / III / IV`.

| No | Kolom | Sumber | Rumus |
|---|---|---|---|
| [1] | Kode WBS | | |
| [2] | Uraian | RAB | |
| [3] | Sat | RAB O | |
| [4] | Vol kontrak | RAB P | |
| [5] | Harga satuan | RAB W | |
| [6] | Jumlah harga | RAB X | |
| [7] | Bobot % | RAB Z | |
| [8] | Vol s.d. opname lalu | OPN sebelumnya [10] | |
| [9] | Vol periode ini | usulan = Σ LH periode; *koreksi hasil ukur* | |
| [10] | Vol s.d. opname ini | | = [8]+[9] |
| [11] | Progres item % | | = [10]÷[4] (maks. 100%) |
| [12] | Nilai prestasi s.d. ini (Rp) | | = [10]×[5] |
| [13] | Bobot prestasi s.d. ini % | | = [11]×[7] |
| [14] | Keterangan | | selisih vs LH > 5% wajib diberi alasan |

  Baris `tr.sec` per seksi dengan subtotal [12], [13]; tfoot total. Ringkasan: prestasi kumulatif, prestasi lalu, prestasi periode ini (Rp & %).
- **BAKP** (paragraf di bawah tabel, `.report__note` tidak dipakai — paragraf biasa): "Pada hari ini … telah dilakukan pemeriksaan bersama atas kemajuan pekerjaan RENOVASI - LEIS dengan hasil progres fisik kumulatif sebesar X,XXX% senilai Rp…, sehingga memenuhi/belum memenuhi syarat Termin …". Jika memenuhi → D6 membuat tagihan (`INV-LEIS-xx`).

#### MR — Permintaan Material (`MR-LEIS-{3 digit}`)
- Dibuat ST/TL saat dibutuhkan (patokan: SCHEDULE "TANGGAL MATERIAL HARUS DIBELI" kolom U) · diperiksa TL · disetujui HK → diteruskan ke D5 menjadi PO.
- Meta: `PERIODE MATERIAL|P1 (W1–W2)` · `DIBUTUHKAN TANGGAL|…` · `PRIORITAS|Normal/Mendesak`.

| No | Kolom | Sumber | Rumus |
|---|---|---|---|
| [1] | Kode WBS | item pemakai (SCHEDULE baris pekerjaan di atas material) | |
| [2] | Material | SCHEDULE G / KEBUTUHAN MATERIAL C | |
| [3] | Spesifikasi | SCHEDULE K (spektek) | |
| [4] | Sat beli | SCHEDULE N | |
| [5] | Isi per sat beli | SCHEDULE O | |
| [6] | Kebutuhan periode | SCHEDULE kolom periode (W=P1 … AB=P6) | |
| [7] | Sudah diminta s.d. lalu | Σ MR sebelumnya | |
| [8] | Stok di lokasi | *input* | |
| [9] | Diminta sekarang | *input* | |
| [10] | Sisa kebutuhan | | = [6]−[7]−[9] |
| [11] | Tgl on-site | SCHEDULE V | |
| [12] | Harga satuan est. | SCHEDULE S | |
| [13] | Nilai est. | | = [9]×[12] |

  Aturan: [7]+[9] > [6]×1,10 → badge warn "Melebihi rencana" dan wajib persetujuan HK dengan alasan; [11] < hari ini + 3 hari → prioritas Mendesak.

#### LPI — Laporan Pengawasan / Inspeksi (`LPI-LEIS-{3 digit}`)
- Dibuat TL (atau HK saat kunjungan berkala) sesuai titik RPB · diperiksa HK · diketahui CEO (hanya untuk titik H yang gagal).
- Meta: `TAHAP|Struktur praktis` · `REF RPB|RPB-LEIS baris 2` · `REF GAMBAR|S2-01, S3-01` · `JENIS|Hold point`.
- Tabel: [1] No · [2] Kode WBS · [3] Butir periksa (RPB [4]) · [4] Kriteria/acuan (RPB [5]/[6]) · [5] Metode (visual/ukur/uji) · [6] Hasil ukur/temuan *input* · [7] Status (Sesuai · Perlu konfirmasi · Tidak sesuai) · [8] No. NCR (wajib bila "Tidak sesuai") · [9] Foto.
- Kesimpulan: "Boleh lanjut / Lanjut dengan catatan / Tahan" (titik H berstatus "Tahan" memblokir item WBS di LH — tampilkan badge bad di form LH).

#### NCR — Laporan Ketidaksesuaian (`NCR-LEIS-{3 digit}`)
- Dibuat siapa pun (ST/TL/HK/HD) · diperiksa HK · ditutup (disetujui) HK; kategori Desain/biaya > Rp5 jt *(asumsi)* disetujui CEO.
- Meta: `SUMBER|LPI-LEIS-… / CEK KESESUAIAN No. … / Klien` · `KATEGORI|Mutu / K3 / Desain / Administrasi` · `TINGKAT|Minor / Mayor / Kritis`.
- Tabel: [1] No · [2] Kode WBS · [3] Uraian ketidaksesuaian · [4] Acuan yang dilanggar · [5] Akar penyebab · [6] Tindakan koreksi · [7] PIC · [8] Target selesai · [9] Status (Terbuka · Proses · Menunggu verifikasi · Tutup) · [10] Tgl verifikasi · [11] Dampak biaya/waktu (→ CCO bila ya).
- Contoh prototipe: NCR-LEIS-001 dari CEK KESESUAIAN no. 6 (rangka plafond baja ringan vs hollow, WBS `4.05.01.00`), kategori Desain, status Terbuka, target sebelum MR plafond.

#### CCO — Usulan Perubahan Pekerjaan (`CCO-LEIS-{2 digit}`)
- Dibuat TL/HD · diperiksa HK & HF · disetujui CEO + klien. Setelah disetujui → RAB `-R{n}` dan kolom "Adendum" D6.
- Tabel: [1] Kode WBS · [2] Uraian · [3] Sat · [4] Vol kontrak · [5] Vol revisi · [6] Δ vol = [5]−[4] · [7] Harga satuan (RAB W atau AHSP baru) · [8] Δ jumlah = [6]×[7] · [9] Alasan (ref NCR/RFI/permintaan klien). tfoot: Σ tambah, Σ kurang, netto, nilai kontrak baru.
- Kandidat dari data: CEK no. 3 (nok atap m² → m¹), no. 4 (kusen D03/D06 Ls vol 2), no. 15 (baja hollow vol 0).

#### BA — Berita Acara (`BA-LEIS-{jenis}-{2 digit}`)
- Jenis: `MK` mulai kerja/serah terima lapangan (30 Nov 2026) · `STS` serah terima sebagian (area) · `ST1` BAST-1 (selesai fisik) · `ST2` BAST-2 (akhir pemeliharaan) · `PK` pemeriksaan/kesepakatan lain. (BAKP ada di OPN.)
- Dibuat TL · diperiksa HK · disetujui CEO · ditandatangani klien: `data-report-sign="Pihak Pertama|Pemberi Tugas;Pihak Kedua|CEO do/ing architecture;Saksi|Head Konstruksi"`.
- Isi: paragraf pembuka (hari, tanggal, tempat, para pihak) + tabel: [1] No · [2] Kode WBS / area · [3] Uraian pekerjaan/area · [4] Kondisi (Baik / Dengan catatan) · [5] Catatan cacat (punch list) · [6] Batas perbaikan. Paragraf penutup (masa pemeliharaan, retensi terkait termin V).

---

## 2. Peta keterhubungan

```mermaid
flowchart LR
  subgraph D3[Perencanaan]
    RAB[RAB · WBS C.SS.GG.NN<br/>vol P, harga W, bobot Z]
    AHSP[AHSP · kode V<br/>upah/bahan/alat]
    RAP[RAP · RAB vs biaya AHSP]
    JDW[JDW · Kurva S rencana<br/>W1..W14 + harian]
    KTR[KTR · termin %]
    RPB[RPB · titik periksa]
    CEK[CEK KESESUAIAN]
    SCH[SCHEDULE material P1..P6]
    TKG[KEBUTUHAN TUKANG]
  end
  subgraph D4[Konstruksi]
    LH[LH harian · vol terpasang per WBS]
    ABS[ABS absensi & upah]
    LM[LM mingguan · bobot realisasi]
    LB[LB bulanan]
    OPN[OPN + BAKP]
    MR[MR]
    LPI[LPI inspeksi]
    NCR[NCR]
    CCO[CCO]
    BA[BA serah terima]
  end
  subgraph D5D6[Pengadaan & Finance]
    PO[PO / penerimaan]
    INV[Termin / tagihan]
    CC[Cost control RAP vs realisasi]
  end
  RAB --> JDW --> LH --> LM --> LB
  LM --> OPN --> INV
  KTR --> INV
  RAB --> AHSP --> RAP --> CC
  OPN --> CC
  SCH --> MR --> PO --> LH
  PO --> CC
  TKG --> ABS
  TKG --> LH
  ABS --> CC
  CEK --> RPB --> LPI --> NCR
  CEK --> NCR
  NCR --> CCO --> RAB
  NCR -->|tindakan koreksi| LPI
  OPN --> BA --> INV
```

Kunci penghubung:

| Dari → ke | Kunci | Nilai yang mengalir |
|---|---|---|
| RAB → JDW | Kode WBS | fraksi & bobot per Wk (RAB AA…BB) |
| JDW → LH | Kode WBS + tanggal (hari ke-) | item terjadwal hari itu, vol rencana |
| LH → LM | Kode WBS + minggu Wk | Σ vol terpasang → bobot realisasi |
| LM → OPN | Kode WBS + periode (2 minggu) | vol usulan opname |
| OPN → Termin | No. OPN/BAKP + % kumulatif | memenuhi syarat termin KTR? → tagihan D6 |
| RAB/AHSP → RAP → D6 | Kode WBS + kode AHSP | biaya rencana per WBS |
| OPN/PO/ABS → D6 | Kode WBS | nilai prestasi (EV), biaya aktual (AC) |
| SCHEDULE → MR → PO | Nama material + satuan beli + periode P | qty rencana vs diminta |
| PO → LH-C | No. PO/MR | material diterima |
| KEBUTUHAN TUKANG → LH-A/ABS | Jenis tenaga + tanggal | org rencana vs hadir; tarif dari UPAH (kode L.01.xx) |
| CEK/RPB → LPI → NCR | No. CEK, baris RPB, kode WBS | butir periksa, status |
| NCR → CCO → RAB-R1 | No. NCR + kode WBS | Δ volume/harga |

Deck lain yang ikut membaca: **D8 Administrasi** (parameter kontrak/termin dari KTR, register CCO → adendum), **D9 Serah terima** (punch list & BA-ST1/ST2, retensi), **D7 HR** (ABS → upah), **D0 Dashboard** (deviasi LM, SPI/CPI LB, antrean persetujuan §5).

Kunci data untuk JS (saran nama, satu objek `window.DA_DATA`, opsional): `project`, `wbs[]` {kode, uraian, sat, vol, hs, jumlah, bobot, ahsp, w:[fraksi W1..W14]}, `kurvaS.rencana[14]`, `tukang[]`, `material[]`, `cek[]`, `drawings[]`. `report.js` sudah membaca `DA_DATA.project` (fallback bawaan bila tidak ada).

---

## 3. Aturan seragam laporan (pakai `portal/assets/report.js` + `.report/.rtable` di `portal.css`)

### 3.1 Struktur HTML wajib
```html
<script src="../assets/report.js" defer></script>   <!-- sekali per halaman; body punya data-base="../" -->

<div class="report-actions no-print">
  <button class="btn" type="button" data-print-report="lh-leis-004">Unduh PDF</button>
  <span class="badge badge--warn">Diajukan</span>
</div>
<article class="report" id="lh-leis-004"
  data-report-title="LAPORAN HARIAN"
  data-report-no="LH-LEIS-004"
  data-report-date="2026-12-03"
  data-report-meta="HARI KE-|4 dari 98;MINGGU KE-|1 (30 Nov – 6 Des 2026);CUACA|Pagi cerah, sore hujan"
  data-report-sign="Dibuat oleh|Pelaksana Lapangan;Diperiksa oleh|Site Manager;Diketahui oleh|Head Konstruksi">
  <h3>A. Tenaga kerja</h3>
  <div class="rtable-wrap"><table class="rtable"> … </table></div>
  <p class="report__note">Sumber rencana: KEBUTUHAN TUKANG, hari ke-4.</p>
</article>
```
- `report.js` otomatis menambah: kop (logo `assets/logo.svg`, "No. dokumen", tanggal Indonesia, judul tengah huruf kapital, blok **PROYEK / KODE PROYEK / PEKERJAAN / LOKASI** + baris dari `data-report-meta`), blok tanda tangan, dan kaki halaman `do/ing architecture · DA-LEIS-2608 · {No}` | "Dicetak dari portal internal". **Jangan** menulis kop/ttd/kaki secara manual.
- `id` = nomor dokumen huruf kecil (`rab-leis`, `lm-leis-01`), unik per halaman. Judul PDF otomatis `{No} — DA-LEIS-2608`.
- `data-report-meta` & `data-report-sign`: pemisah `;` antarpasangan dan `|` label–nilai — **nilai tidak boleh berisi `;` atau `|`**. Tanggal `data-report-date` format ISO `YYYY-MM-DD`.
- `data-report-sign="none"` hanya untuk lampiran tanpa tanda tangan (mis. daftar gambar). Default (tanpa atribut): Site Manager / Head Konstruksi / CEO.
- Laporan di dalam tab tersembunyi tetap bisa dicetak (CSS `:has(.is-printing)` sudah menangani `[hidden]` dan `.tab-panel`).
- Konten dinamis yang disisipkan JS setelah DOMContentLoaded: panggil `DAReport.decorate(container)` setelah menyisipkan.

### 3.2 Tabel `.rtable` (gaya Excel bergaris)
```html
<table class="rtable">
  <thead>
    <tr><th>No</th><th>Kode WBS</th><th>Uraian pekerjaan</th><th>Sat</th><th>Vol</th><th>Harga satuan (Rp)</th><th>Jumlah (Rp)</th></tr>
    <tr class="colno"><th>[1]</th><th>[2]</th><th>[3]</th><th>[4]</th><th>[5]</th><th>[6]</th><th>[7] = [5]×[6]</th></tr>
  </thead>
  <tbody>
    <tr class="sec"><td class="ctr">I</td><td></td><td>PEKERJAAN PERSIAPAN</td><td></td><td></td><td></td><td class="num">40.272.000</td></tr>
    <tr class="sub"><td class="ctr">1</td><td class="ctr">1.00.01</td><td class="ind1">PEK. BONGKARAN</td><td></td><td></td><td></td><td></td></tr>
    <tr><td></td><td class="ctr">1.00.01.01</td><td class="ind2">Bongkar dinding bata kapur A</td><td class="ctr">m²</td><td class="num">51,42</td><td class="num">35.000</td><td class="num">1.799.700</td></tr>
    <tr class="subtot"><td colspan="6">Sub Jumlah I.</td><td class="num">40.272.000</td></tr>
  </tbody>
  <tfoot><tr><td colspan="6">TOTAL</td><td class="num">575.963.423</td></tr></tfoot>
</table>
```
| Elemen | Pakai untuk |
|---|---|
| `thead tr.colno` | baris nomor kolom `[1] [2] …`; boleh memuat rumus (`[9] = [7]+[8]`). Wajib di semua tabel data (tidak untuk tabel label–nilai 2 kolom). |
| `tr.sec` | seksi romawi (I. PEKERJAAN …) — tebal, latar abu |
| `tr.sub` | sub huruf (A. …) atau grup bernomor |
| `td.ind1/ind2/ind3` | indentasi grup → item → sub-item |
| `tr.subtot` | Sub Jumlah per seksi/sub (garis atas tebal) |
| `tfoot` | TOTAL, PEMBULATAN, rekap akhir, terbilang |
| `td.num` | semua angka (rata kanan, tidak terputus) |
| `td.ctr` | No, kode WBS/AHSP, satuan, tanda "x", status singkat |
| `.rtable-wrap` | wajib membungkus tabel > 8 kolom (gulir horizontal di layar) |
| `.report h3` | judul bagian `A. TENAGA KERJA` |
| `.report__note` | sumber data, asumsi, catatan kaki (11 px) |
| `.badge--ok/warn/bad/neutral/info` | status di sel tabel; selalu dengan teks |

- Input form (D4) **tidak** dicetak: form mobile terpisah; tampilan cetak memakai `.report` dengan nilai statis (angka di sel, bukan `<input>`).
- Kolom input lapangan diberi latar kuning muda hanya di layar (opsional) — jangan memakai warna sebagai satu-satunya penanda.

### 3.3 Kertas
- A4 tegak (`@page size: A4; margin 12mm` sudah ada). Tabel lebar (RAB, RAP, Kurva S, JDW mingguan, OPN) perlu A4 **mendatar**: beri kelas `report--landscape` pada `<article>`; aturan CSS bersama (`@page landscape { size: A4 landscape; } .report--landscape { page: landscape; }`) ditambahkan sekali oleh orkestrator di bagian umum portal.css — agen D3/D4 hanya menulis di blok `[D3-PERENCANAAN]` / `[D4-KONSTRUKSI]` masing-masing.
- `thead` diulang tiap halaman, baris tidak terpotong (sudah di CSS cetak).
- Maks. satu laporan per `<article>`; lampiran foto boleh `<article>` terpisah dengan nomor sama + akhiran `-LAMP`.

---

## 4. Prioritas prototipe

**P1 — lengkap dengan data LEIS asli** (render tabel penuh, angka dari Excel, contoh status):
1. **RAB** (semua item, rekap, total & pembulatan) — fondasi semua kode WBS.
2. **JDW / Kurva S** (tabel level seksi + SVG; realisasi W1 berjalan s.d. hari ke-4).
3. **LH-LEIS-004** (3 Des 2026): tenaga kerja rencana 18 org, hadir contoh 17 (Tukang Kayu 3 dari 4); pekerjaan = 8 item hari ke-4 (daftar di 1.3); contoh nilai terpasang konsisten dengan rencana harian; 1 material masuk (Semen Portland, sak, dari MR-LEIS-001); 1 kendala (hujan sore, jam efektif berkurang); K3 nihil insiden. Juga sediakan riwayat ringkas LH-LEIS-001…003 (status Disetujui) di daftar.
4. **LM-LEIS-01** status *Draf berjalan* (data s.d. hari ke-4): rencana W1 4,146%, realisasi contoh ±3,1% → deviasi negatif kecil (badge warn).
5. **RAP** (minimal seksi I–III lengkap + contoh rugi `1.00.02.00` dan status "AHSP belum lengkap" pada kusen/interior; seksi lain boleh ringkas per sub).
6. **KTR** dengan tabel termin (badge "Asumsi").
7. **MR-LEIS-001** (P1: semen, pasir pasang, besi, hebel — angka dari SCHEDULE/KEBUTUHAN MATERIAL periode P1), status Disetujui → PO di D5.

**P2 — kerangka + 1–3 baris contoh:** AHSP (render 3 kode contoh: 1.3.1, 2.3.1, 3.1.1 + daftar DHSP), RPB (tabel contoh §1.1 + lampiran CEK KESESUAIAN penuh — data kecil, boleh lengkap), LPI-LEIS-001 (kolom praktis, hold point cor), NCR-LEIS-001 (CEK no. 6), ABS-LEIS-01 (5 orang contoh + rekap per jenis), OPN-LEIS-01 (kerangka periode W1–W2, status Belum dibuat), BA-LEIS-MK-01 (mulai kerja 30 Nov 2026, Disetujui).

**P3 — kerangka kosong saja (judul, kop, kolom, status "Belum ada"):** LB, CCO, BA-STS/ST1/ST2, dan semua slot unggah D3 (GBR memakai daftar DRAWING LIST penuh sebagai baris dengan status "Done" dari Excel; RKS, RKK, RMPK, LAP-AWL dengan 1 berkas dummy R0 Published; LAP-MNG/AKH kosong).

Data acuan cepat W1: 23 item ber-rencana di W1 (bongkaran 1.00.01.01/.02/.03/.04/.07/.11/.13/.15, 1.00.02.00, 1.00.03.00, kolom & balok praktis 3.03.01.01–.04 dan 3.03.02.01–.04 @60%, hebel 70%, plester trasram 20%, plester 40%, pipa 5.02.01.00 80%, 5.03.01.00 100%); Σ bobot = 4,146%.

---

## 5. Alur persetujuan

Status dokumen (badge): **Draf** (neutral) → **Diajukan** (info) → **Diperiksa** (warn) → **Disetujui** (ok); cabang **Dikembalikan** (bad, kembali ke Draf dengan catatan) dan **Digantikan** (neutral, saat revisi baru disetujui).
Pemetaan ke badge D3: Draf = WIP · Diajukan/Diperiksa = Review · Disetujui = Published · Digantikan = Digantikan.

Aturan:
1. Penyetuju selalu **satu tingkat atau lebih di atas** pembuat (CEO > Head > Team Leader > Staff); tidak boleh menyetujui dokumen sendiri. CEO boleh mengambil alih semua langkah.
2. Dokumen yang sudah Disetujui terkunci; perubahan = revisi baru (`-R1`) yang menggantikan versi lama (riwayat tetap tampil).
3. Data turunan (LM dari LH, OPN dari LM) hanya menghitung LH berstatus **Diperiksa** atau **Disetujui**; LH Draf tampil abu-abu "belum dihitung".
4. Setiap transisi dicatat di riwayat: tanggal, peran, aksi, catatan (log audit D11).
5. Pemilih peran mock: tombol aksi hanya tampil bagi peran yang berhak (mis. "Setujui" LH hanya untuk TL ke atas di divisi Konstruksi).

| Dokumen | Membuat (Draf→Diajukan) | Memeriksa (→Diperiksa) | Menyetujui (→Disetujui) | Diketahui / tembusan | Batas waktu |
|---|---|---|---|---|---|
| KTR | HF | HK | CEO | HD | sebelum W1 |
| RAB · AHSP | HD (estimator) | HK | CEO | HF | sebelum kontrak |
| RAP | HK | HF | CEO | — | sebelum W1 |
| JDW | TL | HK | CEO | HF (arus kas) | sebelum W1 |
| RPB | TL | HK + HD | CEO | — | sebelum W1 |
| GBR · RKS | HD | HK | CEO | TL | sebelum item terkait |
| RKK · RMPK · LAP-AWL/MNG/AKH | TL | HK | CEO | — | W1 / ±W7 / W14 |
| LH | ST | TL | HK | — | H+0 17.00 / H+1 |
| ABS | ST | TL | HK | HF (bayar upah) | Senin minggu berikut |
| LM | TL | HK | CEO | HF, klien (opsional) | Senin minggu berikut |
| LB | TL | HK + HF | CEO | klien | 3 hari setelah periode |
| OPN + BAKP | TL | HK | CEO (+ klien bila termin) | HF → tagihan | akhir periode 2 minggu |
| MR | ST / TL | TL | HK | D5 Pengadaan; PO > Rp25 jt *(asumsi)* disetujui HF, > Rp100 jt CEO | ≥ 3 hari sebelum tgl on-site |
| LPI | TL | HK | HK (gagal titik H → CEO diketahui) | HD bila butir desain | saat inspeksi |
| NCR | siapa pun | HK | HK menutup; Desain/biaya > Rp5 jt *(asumsi)* → CEO | HD, HF | sesuai target tindakan |
| CCO | TL / HD | HK + HF | CEO + klien | — | sebelum pekerjaan berubah |
| BA | TL | HK | CEO + klien | HF (termin/retensi) | saat peristiwa |

Blok tanda tangan di cetakan mengikuti kolom "Membuat / Memeriksa / Menyetujui" (label peran, bukan nama, karena data dummy).

---

## 6. Catatan data yang perlu ditampilkan (jangan disembunyikan)
- Margin RAB = 0 dan HS RAPL = harga → RAP memakai AHSP (§1.1 RAP).
- 45 AHSP tanpa koefisien; beberapa bahan berharga 0 (CEK no. 12–13) → RAP tidak lengkap untuk kusen, interior, lansekap sebagian.
- Kurva S Excel berakhir di W11; proyek 14 minggu.
- Label kolom minggu RAB keliru (M12/M13); gunakan urutan kolom.
- Beberapa item W1 "Belum dijadwalkan" di JADWAL HARIAN (mis. 1.00.01.04 bongkar kusen Lt.1); jadwal harian menjadwalkan volume penuh sementara fraksi RAB W1 = 60% (kolom/balok praktis) — LH memakai rumus §1.3 dan menampilkan selisih sebagai catatan.
- KEBUTUHAN TUKANG: ada OH RAB yang belum terjadwal (kolom N, mis. Tukang Cat 22,2 OH).
- UPAH merujuk SE Kab. Bogor untuk proyek Sukabumi; PPN tidak tercantum; data kontrak/termin tidak ada di Excel (asumsi).
- Sheet RAB REZZA (tersembunyi) dan ADENDUM_1 (proyek lain) tidak dipakai.
