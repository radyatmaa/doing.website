# Panduan pengembangan portal (wajib dibaca agen)

Prototipe statis: HTML + CSS + JS murni, tanpa framework/npm/CDN. Semua isian tersimpan di browser
(localStorage untuk data/dokumen, IndexedDB untuk foto/file). Bahasa UI: Indonesia. Warna hitam-putih;
badge status boleh hijau/kuning/merah + teks.

**Prinsip pemilik (3 Des 2026):** *konten boleh contoh, fitur tidak boleh dummy.* Setiap tombol harus
mengubah sesuatu yang terlihat (menyimpan, membuka, mengunduh, berpindah halaman, menampilkan pesan).
Tombol yang belum bisa dibuat berfungsi **dihapus**, bukan dibiarkan. Format laporan sudah disetujui
pemilik: kop logo + blok PROYEK/LOKASI + tabel bergaris gaya Excel [1][2]… + tanda tangan + kaki.
Input di web lewat formulir sederhana; tombol **Unduh PDF** menghasilkan format seragam A4,
**tegak diutamakan**, mendatar hanya bila tabel memang lebar (RAB, RAP, Kurva S).

## 1. Berkas inti (milik orkestrator — JANGAN disunting; minta perubahan lewat balasan)

| Berkas | Isi |
|---|---|
| `portal/assets/store.js` | `DAStore`, `DAFiles`, `DAImage`, `DABrand`, `DACalc` |
| `portal/assets/forms.js` | `DAForms` — mesin formulir → daftar, editor, alur status, laporan, PDF |
| `portal/assets/report.js` | kop/tanda tangan/kaki + cetak (`DAReport.decorate`, `DAReport.print`) |
| `portal/assets/portal.js` | sesi, peran, menu, proyek aktif, D11 akun (`DAPortal`) |
| `portal/assets/portal.css` | gaya umum + bagian `[FORMS]` |
| `_build/build_portal.py` | `shell()` + helper; halaman login & `proyek/` |

Urutan muat di setiap halaman (otomatis oleh `shell()`): store.js → portal.js → report.js → forms.js →
skrip halaman (`scripts=[...]`). Pustaka (`data/lib.js`, kosong pada v1.0) dimuat otomatis oleh
`DAStore.ready()` — **jangan** cantumkan di `scripts`. Kode yang butuh data proyek dijalankan dalam
`DAStore.ready().then(fn)`. `[data-forms]` di-mount otomatis setelah ready.

## 2. Membuat halaman

```python
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_portal as bp          # bp.shell, bp.badge, bp.table, bp.rp …
bp.OUT = os.path.join(sys.argv[1], "portal")   # argumen = folder situs (mis. "..")
bp.shell("D4", "konstruksi/harian", "Laporan harian", "Intro singkat.",
         '<div data-forms="LH"></div>', scripts=["assets/d4-progres.js"],
         styles=["assets/css/d4-progres.css"], subnav=D4_SUBNAV)
```
`subnav` = daftar `(label, folder)`. Gunakan persis daftar di §6 agar menu sub-halaman sama di semua halaman deck.
Satu halaman boleh memuat beberapa jenis: `<div data-forms="RPB LPB"></div>` → tab otomatis.

## 3. Skema dokumen (`DAForms.define`)

```js
DAForms.define({
  type: "LH",                     // kode jenis (huruf besar), unik
  title: "Laporan Harian",        // nama di daftar & tombol "Buat …"
  reportTitle: "LAPORAN HARIAN",  // judul di kop (opsional; bawaan = title)
  no: "LH-{S}-{nnn}",             // {S}=kode singkat proyek, {nnn}/{nn}=urutan, {YY} {MM} {ww}=minggu proyek
  orientation: "portrait",        // atau "landscape" / function(doc, ctx)
  scope: "project",               // "global" untuk registri lintas proyek (vendor, karyawan, lead)
  workflow: true,                 // false = registri tanpa persetujuan (status "Aktif")
  create: "Staff",                // tingkat minimum untuk membuat (CEO > Head > Team Leader > Staff)
  approve: { check: "Team Leader", approve: "Head" },   // tingkat minimum memeriksa / menyetujui
  single: false,                  // true = satu dokumen per proyek (mis. Kontrak)
  sign: [["Dibuat oleh","Pelaksana"],["Diperiksa oleh","Site Manager"],["Disetujui oleh","Head Konstruksi"]], // atau "none"
  intro: "Teks bantu di atas daftar",
  list: [{ label: "Tanggal", get: (d, c) => c.fmt.dateShort(d.data.date) }, { label: "Progres", num: true, get: … }],
  summary: (d, c) => "ringkasan 1 baris",
  fields: [ …lihat bawah… ],
  meta: (doc, ctx) => [["TANGGAL", ctx.fmt.date(doc.data.date)], ["MINGGU KE", "1"]], // baris tambahan kop (opsional;
                                    // bawaan: field ber-`meta:true`)
  init: (doc, ctx) => {},          // isi awal saat "Buat baru"
  compute: (doc, ctx) => {},       // hitung turunan sebelum simpan/render
  onChange: (doc, path, value, ctx) => {},
  validate: (doc, ctx) => ["pesan kekurangan", …],   // dicek saat Ajukan
  actions: [{ label: "Buat PO dari MR ini", show: (d, c) => d.status === "disetujui",
              run: (d, c) => DAForms.createFrom("PO", { data: {...}, links: [d.id] }, "Dari " + d.no) }], // kembalikan URL → dibuka
  report: (doc, ctx) => "html isi laporan"   // opsional; bawaan = render otomatis semua field
  seed: (ctx) => [{ data: {...}, status: "disetujui", author: "sm.leis", title: "" }]  // contoh awal, sekali per proyek
});
```

**Field** `{ key, label, type, required, help, placeholder, default, meta, print:false, printLabel, half:false, full, show:(doc,ctx)=>bool, readonly, calc:(doc,ctx)=>v, decimals }`
Tipe: `section` (judul bagian), `text` (opsi `list` = saran), `textarea`, `number`, `money`, `percent`, `date`, `time`,
`checkbox`, `select` (`options` array/func), `user`, `doc` (`docType`, `where`), `wbs` (pilih item RAB),
`computed` (`calc`, `format: money|number|percent`), `photos` (foto, **dikompres otomatis**), `files` (`accept`;
gambar dikompres, PDF/DWG apa adanya ≤25 MB), `html` (`render(doc,ctx,readonly)` → html, `print(doc,ctx)` → html laporan),
`table`:
```js
{ key: "pekerjaan", label: "Pekerjaan", type: "table", totals: ["jml"], seedLabel: "Isi dari jadwal",
  seed: (doc, ctx) => rows, newRow: (doc, ctx, rows) => ({...}), fixedRows: false, addLabel: "Tambah item",
  columns: [ { key: "wbs", label: "Kode WBS", type: "wbs", fill: { uraian: "name", sat: "unit", volRab: "vol" }, width: "14%" },
             { key: "vol", label: "Volume", type: "number" },
             { key: "bobot", label: "Bobot %", type: "computed", format: "percent", decimals: 3,
               calc: (row, doc, ctx, i) => … } ] }
```
Nilai `computed` ikut tersimpan di `doc.data` (agar format lain bisa membacanya).

Tombol yang disediakan mesin (berfungsi semua): Buat baru, Sunting/Buka, Simpan draf (+ simpan otomatis),
Ajukan, Tandai diperiksa, Setujui, Kembalikan (wajib alasan), Buat revisi, Pratinjau (A4), Unduh PDF,
Duplikat, Hapus, + Tambah baris, × hapus baris, Isi otomatis, + Tambah foto/Unggah file, Unduh/Hapus file.
Jangan membuat tombol tiruan untuk hal yang sama.

## 4. API data

- `DAStore.project()` → `{code, short, name, client, location, type, scope, work, area, start, weeks, value, stage, dataFile}`
- `DAStore.data(key)` / `setData(key, val)` / `resetData(key)` / `isEdited(key)` — kunci: `rab`, `ahsp`, `dhsp`,
  `schedule`, `kurvaS`, `weeks`, `drawings`, `tukang`, `material`, `cek`, `rekap` (+ kunci baru bebas, mis. `rpb`).
  Proyek baru tanpa Excel → kosong; semua editor harus bisa **membuat dari nol** (tambah seksi/item/kode).
- `DAStore.docs.list({type, status, where, scope})`, `.get(id)`, `.create(type, {data,title,links}, {persist:false})`, `.save(doc)`,
  `.remove(id)`, `.transition(id, "ajukan|periksa|setujui|kembalikan|revisi", note)`, `.perms(doc)`, `.pending()`
- `DAStore.session()`, `.atLeast("Head")`, `.users()`, `.audit(action, detail)`, `.href(type, id)` (URL ke formulir jenis lain),
  `.fmt` (`num, rp, pct, date, dateShort, time, bytes, terbilang, esc`), `.today()`, `.on("data"|"docs"|"project", fn)`
- `DAFiles.upload(file, {preset})` → meta `{fileId,name,size,origSize,w,h}`; `.url(id)`, `.download(id)`, `.remove(id)`
- `DAImage.compress(file, {preset: "laporan"|"portofolio"|"sampul"|"logo"|"thumb"})`, `.compressToDataUrl(file, opts)`
- `DABrand.logo()`, `.name()`, `.setLogoFile(file)`, `.set({name})`, `.reset()` (CEO/Head)
- `DACalc`: `rabItems()` (datar + `bobotCalc`), `rabTotal()`, `recalcRab(rab)`, `findItem(wbs)`, `ahspPrice(a, dhsp)`,
  `dhspFind(code, name, group)`, `dhspGroup(namaKelompokAhsp)`, `weekOf(date)`, `dayOf(date)`, `kurvaS()`, `planCumAt(date)`,
  `realisasi({upTo})` (dari LH), `termin()` (dari KTR), `sum(arr, key)`
- `DAForms.print(doc)`, `DAForms.reportHtml(doc)`, `DAForms.tableReport(field, rows, ctx, doc)`, `DAForms.createFrom(type, init, note)`

Escape semua teks pengguna (`DAStore.fmt.esc`) sebelum masuk innerHTML.

## 4b. UI bersama (ui.js) — wajib dipakai

- Jangan pakai `alert/confirm/prompt` bawaan di kode baru. Pakai `DAUI.alert(msg,{title})`, `DAUI.confirm(msg,{okLabel,danger}) → Promise<bool>`, `DAUI.prompt(msg,{value,required,multiline}) → Promise<string|null>`, `DAUI.toast(msg,"ok"|"bad"|"info")`, `DAUI.modal({...})`. (Kode lama tetap jalan lewat pengganti otomatis, tetapi pola "Batal = aksi lain" tidak didukung.)
- Urungkan: `DAUndo.push({label, undo(), redo()})`. `setData`/`setLib`/hapus dokumen/isian formulir sudah otomatis masuk riwayat. Editor yang menyimpan state sendiri wajib mendengar `DAStore.on("data")`/`on("lib")` lalu render ulang.
- Tanda tangan: `DASign.has/img/set/pad/esign`. Alur dokumen memakai E-Sign otomatis (`doc.signs = [{slot, user, name, tier, at, ver}]`), tampil di PDF dengan tanggal & jam.
- Notifikasi: `DAStore.notif.add({to, text, href, type, project})`; alur ajukan/periksa/setujui/kembalikan sudah otomatis.

## 5. Kontrak data antar-format (kunci yang dibaca format lain — WAJIB dipakai persis)

| Jenis | Halaman | `doc.data` |
|---|---|---|
| KTR Kontrak | perencanaan/kontrak/ | `nilai, tanggal, pihak1, pihak2, mulai, durasiMinggu, pemeliharaanHari, retensiPct, termin:[{label, pct, syarat, progress}]` |
| RAB/RAP/AHSP/DHSP | perencanaan/… | data proyek `rab`; pustaka global `DAStore.harga()` (bahan/jasa/sewa) dan `DAStore.ahsp(set)` dengan set `PUPR` (RAB), `DOING` (RAP), `PROYEK` (analisa sendiri, data proyek `ahspProyek`). `data("ahsp")`/`data("dhsp")` masih jalan (= PUPR/harga); dokumen `RAB`/`RAP`/`AHSP`/`DHSP` = snapshot untuk persetujuan & PDF: `{snapshot, total}` |
| JDW Jadwal | perencanaan/jadwal/ | data proyek `rab[*].subs[*].items[*].plan` (bobot % per minggu); dokumen `JDW` = snapshot `{kurvaS}` |
| RPB / LPB | perencanaan/pengawasan/ | RPB `{rows:[{tahap, wbs, titik, kriteria, acuan, jenis, minggu, pemeriksa}]}`; LPB laporan pengawasan berkala `{date, periode, rows:[{wbs, butir, hasil, status}], kesimpulan, foto}` |
| DOK Dokumen | perencanaan/dokumen/ | `{kategori: "Gambar|RKS|RKK|Justek|RMPK|Laporan awal|Laporan menengah|Laporan akhir|Lainnya", kode, versi, file:[meta], catatan}` |
| LH Laporan harian | konstruksi/harian/ (+ lapangan/) | `{date, cuaca, jamKerja, pekerjaan:[{wbs, uraian, sat, vol, lokasi, bobot}], tenaga:[{jenis, jumlah}], material:[{nama, sat, vol, ket}], alat:[…], kendala, foto}` — `DACalc.realisasi` membaca `pekerjaan[].wbs/vol` |
| ABS Absensi | konstruksi/absensi/ | `{week, date, rows:[{nama, jenis, kodeUpah, upah, hari:[7× angka 0/0.5/1], oh, jumlah}], totalOH, totalUpah}` |
| LM / LB | konstruksi/mingguan/, bulanan/ | `{week | bulan, rencanaKum, realisasiKum, deviasi, rows:[…]}` |
| OPN Opname | konstruksi/opname/ | `{date, week, rows:[{wbs, uraian, sat, volRab, volLalu, volIni, volKum, pct, bobotKum}], progress}` |
| MR Permintaan material | konstruksi/material/ | `{date, perlu, items:[{nama, sat, vol, wbs, ket}]}` |
| LPI Inspeksi | konstruksi/inspeksi/ | `{date, rows:[{wbs, butir, kriteria, hasil, status: "Sesuai|Perlu konfirmasi|Tidak sesuai"}], kesimpulan, foto}` |
| NCR | konstruksi/ncr/ | `{date, lpi, wbs, uraian, acuan, penyebab, tindakan, pic, target, statusNcr, biaya, hari}` |
| CCO Perubahan | konstruksi/perubahan/ | `{date, ncr, alasan, items:[{wbs, uraian, sat, vol, hs, jumlah}], total, hari}` |
| BA Berita acara | konstruksi/berita-acara/ | `{jenis: "MK|STS|ST1|ST2|PK", date, …}` |
| PO | pengadaan/ | `{mr, vendor, date, kirim, items:[{nama, sat, vol, harga, jumlah}], total}` |
| PNR Penerimaan | pengadaan/ | `{po, date, items:[{nama, sat, volPesan, volTerima, kondisi}]}` |
| INV Tagihan | finance/ | `{termin (indeks 0..), kontrak, opn, date, nilai, ppnPct, pphPct, jatuhTempo, statusBayar}` |
| BYR Pengeluaran | finance/ | `{date, kategori: "Material|Upah|Alat|Subkon|Umum", po, abs, nilai, ket}` |
| KRY Tenaga (global) | hr/ | `{nama, jenis, kodeUpah, upah, telp, mulai, statusKerja}` |
| UPH Upah mingguan | hr/ | `{week, abs, rows:[{nama, oh, upah, jumlah}], total}` |
| VND Vendor (global) | data/ | `{nama, jenis: "Supplier|Subkon|Mandor", kontak, telp, alamat, npwp, rekening, catatan}` |
| LEAD / PNW (global) | crm/ | LEAD `{nama, kontak, sumber, kebutuhan, lokasi, anggaran, tahap}`; PNW `{lead, nilai, lingkup, berlaku}` |
| SRT / LGL | administrasi/ | SRT `{arah: "Keluar|Masuk", kepada, perihal, isi, lampiran}`; LGL `{jenis, nomor, terbit, berlaku, file}` |
| PL / GRS | serah-terima/ | PL punch list `{date, rows:[{lokasi, uraian, pic, target, selesai}]}`; GRS `{date, pelapor, uraian, kategori, tindakan, selesai, foto}` |
| ART Artikel | jurnal/ | dikelola editor D10 |

Jenis baru: tambahkan `page:` di skema dan sebutkan di balasan agar orkestrator memperbarui `DAStore.pages`.

## 6. Sub-menu deck (pakai persis)

Sumber tunggal: `SUBNAV` di `_build/build_portal.py` (D0, D3, D5, D6, D7, D8) — builder memakai `bp.SUBNAV["D3"]` dst.
Jangan menyalin daftar ke builder lain. D4 tetap di `build_d4_*.py`:

```python
D4_SUBNAV = [("Ringkasan","konstruksi"),("Input lapangan","konstruksi/lapangan"),("Harian","konstruksi/harian"),
             ("Absensi","konstruksi/absensi"),("Mingguan","konstruksi/mingguan"),("Bulanan","konstruksi/bulanan"),
             ("Opname","konstruksi/opname"),("Material","konstruksi/material"),("Inspeksi","konstruksi/inspeksi"),
             ("NCR","konstruksi/ncr"),("Perubahan","konstruksi/perubahan"),("Berita acara","konstruksi/berita-acara")]
```

## 6b. Fase 2–3 (plus-biaya.js, plus-teknik.js, build_plus.py)

| Jenis | Halaman | Isi |
|---|---|---|
| BIL | finance/billing/ | Paket tagihan: uang muka, progres (potong uang muka pro-rata + retensi), pelepasan retensi, pajak, kuitansi + e-Meterai |
| — | finance/pajak/ | Profil pajak proyek (`S.data("taxprofile")`), kalkulator, rekap masa dari BIL |
| — | finance/arus-kas/ | CPI<sub>RAP</sub>, SPI, EAC, margin; Kurva S arus kas rencana vs aktual |
| KAS | finance/kas-kecil/ | Kas kecil (imprest) |
| RPL | perencanaan/rapl/ | RAPL: realisasi riil lapangan per WBS (dari KAS, PNR, UPH, MDR, dll. + realisasi manual RPL) vs RAB & RAP. BTL (overhead, BPJS Jakon, SMKK, kontinjensi) kini bagian dari RAP |
| GBR MAR RFI HP EOT | perencanaan/teknik/ | Register gambar (SUPERSEDED otomatis), material approval + mock-up, RFI, hold point (mengunci LH & MDR), EOT |
| STK | pengadaan/stok/ | Stok opname, waste, material on site |
| MDR KSB LBR | hr/mandor/ | Opname mandor borongan (potong kasbon otomatis), kasbon, lembur |
| IZN | administrasi/perizinan/ | Tahapan PBG/SLF SIMBG, izin cluster/lingkungan |
| — | proyek/klien/ | Tautan portal klien (`api/client.php`) + WhatsApp ops kit |

API bersama: `window.DATax` (calc, profile, pphPct, describe, dueDates), `window.DAWA` (url, open, clientPhone, clientLink),
`window.DAHold.blocks(wbsList)`, `window.DAPlus` (util + `panels` untuk panel `[data-plus="…"]`).
Kunci data proyek baru: `taxprofile` (profil pajak), `klienwa` ({phone}).
Portal klien publik: `/klien/#TOKEN` (token di fragmen URL → tidak terkirim ke log/Referer), data dari `client.php?action=view`.

## 7. Kepemilikan berkas
Setiap agen hanya menyunting berkas miliknya (dicantumkan di tugasnya): satu builder `_build/build_*.py`,
satu atau dua JS di `portal/assets/`, satu CSS di `portal/assets/css/`, dan folder halaman miliknya.
CSS: hanya di berkas CSS milik sendiri (jangan menyunting portal.css). Builder dijalankan dari `_build/`:
`python3 build_xxx.py ..`. Semua builder lewat `python3 _build/build_all.py`.

## 8. Uji sebelum selesai
Buat akun uji di D11 Akses & akun pada salinan lokal; jangan menaruh kata sandi di repo.
Setelah mengubah HTML, muat ulang penuh (`location.reload()`), karena ganti hash saja tidak memuat ulang.
Cek: tidak ada error konsol, setiap tombol mengubah sesuatu, PDF (override `window.print` saat uji) memberi kelas
`is-printing` pada laporan yang benar, lebar 390 px tanpa scroll samping halaman, proyek baru (tanpa Excel) tidak error.

## 6c. Hierarki menu Perusahaan / Proyek (Des 2026)
Sidebar dibagi dua grup, didefinisikan di `NAV` pada `_build/build_portal.py`. Pencocokan halaman aktif memakai `nav_match` (prefix terpanjang menang).

- **Perusahaan**: Dashboard perusahaan (`dashboard/`), Daftar proyek (`proyek/`), Klien (`perusahaan/klien/`, minimal Team Leader), CRM (`crm/`), Finance / HR / Pengadaan / Administrasi perusahaan (`perusahaan/finance|hr|pengadaan|administrasi/`), Master data (`data/`, sub: AHSP master `data/ahsp/`, DHSP master `data/dhsp/`, Harga dasar per kota `data/harga/`), Jurnal & situs, Akses & akun.
- **Proyek** (bekerja pada proyek aktif): Dashboard proyek (`proyek/dashboard/`), Perencanaan, Konstruksi, Pengadaan, Finance, HR, Administrasi, Serah terima, Portal klien (`proyek/klien/`).

**Gerbang tingkat.** Entri NAV boleh memakai tier minimum. Nilainya dikirim sebagai `data-min-tier` di body dan menu; `portal.js` `tierOk()` menyembunyikan menu dan menolak halaman yang tidak memenuhi tier.

**Berkas baru**

| Berkas | Fungsi |
|---|---|
| `portal/api/summary.php` | Rollup lintas proyek. `?action=company\|finance\|hr\|pengadaan\|administrasi`. Hanya proyek yang boleh diakses pengguna. |
| `portal/assets/perusahaan.js`, `css/perusahaan.css`, `_build/build_perusahaan.py` | Halaman grup Perusahaan. |
| Dashboard perusahaan | `initDash` di `core-decks.js`; builder `d0()` di `build_core.py`. |
| Dashboard proyek | `_build/build_dash.py`, `proyek-dash.js`, `css/proyek-dash.css`. |
| Registri klien | `portal/api/clients.php`, `_build/build_klien.py`, `klien-reg.js`, `css/klien-reg.css`. |
| Master AHSP/DHSP/harga | `_build/build_ahsp_master.py`, `ahsp-master.js`, `master-data.js`, `master-import.js`, `css/ahsp-master.css`, `css/master-import.css`. |

**Aturan data `summary.php`**
- `finance` bernilai null tanpa D6; RFI dan hold null tanpa D3/D4; izin null tanpa D8.
- Daftar tahap IZN disalin di `sm_izn_names()`. Perbarui bila `IZN_JENIS` di `plus-teknik.js` berubah.
- Definisi "ditagih" = neto (setelah PPh), baik di `summary.php` maupun dashboard proyek. "Dibayar" dibatasi maksimum neto.

**Registri klien**
- Memakai tabel `clients` sendiri (tidak ikut bootstrap).
- Akses: tier ≥ Team Leader (diperiksa server). TL hanya melihat klien yang tertaut ke proyeknya atau yang dibuatnya. Hapus hanya Head/CEO.
- NIK/NPWP disamarkan di daftar. NIK penuh lewat `action=get`, diaudit sebagai `client_view_pii`, dibatasi 40 kali per 10 menit per pengguna.
- Audit tidak menyimpan NIK, NPWP, maupun nama.
- Endpoint: `list` (+ ringkasan portal klien per proyek dari `client_links`), `get`, `by_project` (prefill WA, kartu "Klien proyek", saran pajak), `save`, `link` (tautkan/lepas satu proyek), `delete` (POST JSON + csrf).
- Sumber kebenaran relasi klien-proyek = `projects_json` di registri. Form proyek (`proyek.js`) menautkan lewat `link` dan menyalin nama ke kolom `client` proyek (teks bebas, untuk tampilan/dokumen). Kolom `lead_id` menandai klien dari CRM; lead menyimpan `data.clientId` (tombol "Jadikan klien" membuka `perusahaan/klien/#new?lead=ID`). `#<id>` membuka klien tertentu.
- `summary.php?action=company` mengisi `client` dari registri (TL+), selain itu dari isian bebas proyek. Snapshot portal publik boleh memuat `clientName` (nama saja).

**AHSP master dan salinan proyek (alur data)**
- **Master** (pustaka perusahaan, tabel `library_data`, dibaca semua, disunting Team Leader ke atas, dicek server `save_lib`/`reset_lib`): `ahsp:PUPR`, `ahsp:DKI`, `ahsp:RABSENDIRI` (RAB), `ahsp:DOING` ("AHSP Pelaksanaan DA"), `ahsp:ANALISIS` (templat "analisis sendiri", RAP); harga: `harga` (kota bawaan), `harga:<KODE>` per kota (dimuat malas lewat `GET data.php?action=lib&key=`), `harga:index` (daftar kota; bootstrap hanya membawa index + bawaan).
- **Proyek** (data proyek, mandiri setelah dipanggil): `ahsp:PUPR|DKI|RABSENDIRI|DOING`, `ahspProyek` (salinan ANALISIS; kunci set `PROYEK`), dan `harga`. Tiap analisa hasil panggilan membawa `src {set, at, by}`. Master baru dipakai saat proyek memanggilnya.
- Halaman master: `data/ahsp/` (kartu + penyunting master, `#SET` atau `#SET:kode`, editor AHSP yang sama dengan mode master), `data/dhsp/` (daftar pekerjaan dari AHSP master, hanya baca), `data/harga/` (daftar kota + harga bawaan). Halaman proyek `perencanaan/ahsp|harga|dhsp|rab|rap` hanya membaca salinan proyek; tombol "Panggil dari master" dan "Panggil harga dasar kota".
- API `DAStore`: `ahsp(set, code)`/`harga()`/`data("dhsp"|"ahsp")` = salinan proyek; `masterAhsp`, `setMasterAhsp`, `masterAhspInfo`, `masterHarga(kode)`, `loadMasterHarga(kode)` (Promise), `pullAhsp(set, kode[]|"all", {overwrite})`, `pullHarga(kode, {mode:"replace"|"merge"})` (Promise), `ahspSame`.
- **Migrasi** (`ensureProject` di `store.js`, otomatis dan idempotent): proyek lama tanpa salinan tetapi item RAB/RAP merujuk kode AHSP diberi salinan persis kode yang dirujuk dari pustaka saat ini, dan harga proyek dari harga bawaan (juga bila RAB tidak kosong atau `ahspProyek` terisi). Team Leader ke atas: disimpan; peran lain: hanya di memori. Proyek tanpa rujukan mulai kosong.
- Set (lihat `DAStore.AHSP_META`): `PUPR`, `DKI`, `RABSENDIRI` untuk RAB; `DOING`, `PROYEK` untuk RAP.
**Impor / ekspor master (Des 2026)** — hanya Team Leader ke atas; peran lain hanya ekspor. Tanpa pustaka luar: CSV/TSV (pemisah koma, titik koma, tab terdeteksi otomatis; UTF-8 atau Windows-1252), atau tempel sel dari Excel. Berkas `.xlsx` ditolak dengan petunjuk "Simpan Sebagai CSV". Pembantu bersama: `assets/master-import.js` (`DAImport`: `parse`, `num`, `csv`, `download`, `readFile`), gaya `css/master-import.css`. Angka: `1.234.567,89`, `1,234.56`, `Rp 1.000`, `(1.000)`; satu titik dengan tepat tiga digit di belakangnya dibaca ribuan (`1.234` = 1234). Ekspor memakai titik koma, desimal koma, BOM (terbaca Excel Indonesia); sel berawalan `= + @` diberi tanda petik di depan dan dibuang lagi saat impor.
- **Harga per kota** (`data/harga/`, `master-data.js`): kota dikelola di indeks `harga:index` (tambah, ubah info, hapus; kode `^[A-Z0-9_]{2,32}$`, maks. 500; tanpa kota bawaan, pemilik mengisi sendiri). Per kota ada penyunting tab Bahan / Upah / Sewa (cari, urut, tambah/sunting/hapus baris, 100 baris per halaman), kolom "dasar harga / periode" (`basis`), "Salin dari kota lain", ekspor CSV, dan import. Baris: `{code,name,unit,price,note,src}`. Kolom berkas: `kelompok` (bahan|upah|sewa; alias jasa/alat), `kode`, `uraian`, `satuan`, `harga`, `sumber`, `catatan`; templat hanya baris judul. Alur: pilih kota tujuan, pilih berkas atau tempel, Periksa (pratinjau dengan status baru/diperbarui/sama/galat/duplikat; galat = kelompok tak dikenal, kode/uraian/satuan kosong, harga bukan angka atau negatif), pilih mode Gabung (kode sama diperbarui, sisanya tetap) atau Ganti (kelompok yang ada di berkas diganti seluruhnya, dengan konfirmasi), Terapkan lewat `setMasterHarga`. Baris galat dan duplikat (baris terakhir menang) dilewati. Jumlah baris (`n`) dan `updated` di indeks diperbarui otomatis. Hapus kota memakai `DAStore.resetMasterHarga(kode)`.
- **AHSP** (`data/ahsp/`, `ahsp-master.js`): per set, tombol Import CSV dan Ekspor CSV di kartu. Kolom: `kode_analisa, uraian_analisa, satuan_analisa, kelompok (upah|bahan|alat), kode_komponen, uraian_komponen, satuan_komponen, koefisien, harga (opsional), overhead_pct (opsional, per analisa)`; satu baris per komponen; baris tanpa data komponen = analisa kosong. Pratinjau dikelompokkan per analisa (jumlah komponen U/B/A, OH, galat). Opsi "lewati analisa yang punya baris galat" (bawaan aktif). Mode Gabung (analisa dengan kode sama diganti utuh) atau Ganti (seluruh set; konfirmasi). Hasil: tiga kelompok tetap `TENAGA KERJA`, `BAHAN`, `PERALATAN`; `harga` kosong = 0 (harga proyek mengikuti harga dasar kota); `overhead_pct` kosong = nilai lama atau 0; subtotal/ohAmount/total dihitung; disimpan lewat `setMasterAhsp`.
- **Batas server** (`api/data.php`): badan permintaan maks. 12 MB (`da_read_json`), satu pustaka maks. 8 MB (`DA_LIB_MAX_BYTES`), `save_lib` memvalidasi data berupa objek/larik, `harga:index` berisi kota valid (kode unik, maks. 500) dan kelompok harga berupa larik. Antrean sinkronisasi `store.js` dipecah per batch maks. ~3 MB / 100 op. Pastikan `post_max_size` dan `upload_max_filesize` PHP di hosting minimal 20M, karena company profile PDF (`site-files.php`) dan impor Excel boleh sampai 20 MB.

## 9. Data kosong saat rilis (v1.0)
- Rilis tidak membawa data demo: `SEED_PROJECTS` di `store.js` kosong, `da_seed_defaults` di `api/db.php` hanya membuat dua akun CEO, dan `portal/data/lib.js` berisi `window.DA_LIB = {}`. Pemilik mengisi AHSP/DHSP/harga lewat impor Excel di Master data.
- Kode wajib tahan keadaan kosong: `DAStore.current()` dan `DAStore.project()` bisa `null`; `harga()` kembali ke `{basis:"", bahan:[], jasa:[], sewa:[]}`; AHSP kembali ke `{}`. Jangan menambah seed contoh di skema dokumen (`seed:`) yang memuat angka, harga, atau nama nyata.
- Halaman grup Proyek (`data-scope="proyek"`) otomatis memakai keadaan kosong "Belum ada proyek" dari `topbar.js` bila daftar proyek kosong.
- Label versi: `VERSION` di `topbar.js`, `README.md`, dan `CHANGELOG.md` diubah bersamaan.
