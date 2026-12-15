/* =========================================================
   do/ing architecture — Pusat Template & Migrasi Excel (D0 Dashboard)
   1. Unduh template Excel resmi lengkap (1 berkas multi-lembar semua fitur)
      maupun per fitur (RAB/RAP+Jadwal, AHSP, Harga Dasar, Spesifikasi, Gambar, Vendor).
   2. Impor Paket Migrasi Excel (1-Klik): baca .xlsx multi-lembar lewat DAXlsx,
      tampilkan pratinjau audit lengkap (RAB == RAP, sinkronisasi AHSP, DHSP,
      Jadwal Kurva S, Spesifikasi Teknik, Register Gambar), lalu tulis berurutan
      melalui API resmi DAStore + sinkron penuh ke SQLite server.
   Tanpa pustaka luar; patuh CSP ketat.
   ========================================================= */
(function () {
  "use strict";

  var S = window.DAStore;
  if (!S) return;
  var F = S.fmt || {}, esc = F.esc || function (x) { return String(x == null ? "" : x).replace(/[&<>"']/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]; }); };
  var rp = function (n) { return F.rp ? F.rp(n || 0) : "Rp " + Math.round(n || 0).toLocaleString("id-ID"); };
  var nf = function (n, d) { return F.num ? F.num(n || 0, d) : String(n || 0); };
  var r2 = function (x) { return Math.round((+x || 0) * 100) / 100; };
  var r4 = function (x) { return Math.round((+x || 0) * 10000) / 10000; };

  function $(s, r) { return (r || document).querySelector(s); }
  function toast(m, t, o) { if (window.DAUI && DAUI.toast) DAUI.toast(m, t || "info", o || {}); }
  function norm(s) { return String(s == null ? "" : s).toLowerCase().replace(/[^a-z0-9]/g, ""); }

  function numVal(v, dec) {
    if (window.DAImport && DAImport.num) return DAImport.num(v, dec ? { dec: true } : undefined);
    if (typeof v === "number") return isFinite(v) ? v : NaN;
    var s = String(v == null ? "" : v).trim().replace(/^rp\.?\s*/i, "");
    if (!s) return NaN;
    if (dec) s = s.replace(",", ".");
    var n = Number(s);
    return isFinite(n) ? n : NaN;
  }

  function cellStr(v) {
    if (v == null) return "";
    var s = String(v).trim();
    return /^'[=+@\-]/.test(s) ? s.slice(1) : s;
  }

  function roman(n) {
    var v = [1000, 900, 500, 400, 100, 90, 50, 40, 10, 9, 5, 4, 1];
    var s = ["M", "CM", "D", "CD", "C", "XC", "L", "XL", "X", "IX", "V", "IV", "I"];
    var o = "";
    for (var i = 0; i < v.length; i++) while (n >= v[i]) { o += s[i]; n -= v[i]; }
    return o || "I";
  }

  function letter(i) {
    var o = "";
    i = Math.max(0, i);
    do { o = String.fromCharCode(65 + (i % 26)) + o; i = Math.floor(i / 26) - 1; } while (i >= 0);
    return o;
  }

  function excelDateToIso(v) {
    if (v == null || v === "") return "";
    if (typeof v === "number" && v > 20000 && v < 80000) {
      var d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000);
      return d.toISOString().slice(0, 10);
    }
    var s = cellStr(v);
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    var m = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/.exec(s);
    if (m) return m[3] + "-" + String(m[2]).padStart(2, "0") + "-" + String(m[1]).padStart(2, "0");
    return "";
  }

  /* =========================================================
     1. GENERATOR TEMPLATE EXCEL (LENGKAP & PER FITUR)
     ========================================================= */
  function fullTemplateSheets() {
    var today = S.today ? S.today() : new Date().toISOString().slice(0, 10);
    var proyek = [
      ["field", "nilai", "keterangan"],
      ["kode_singkat", "PROYEK1", "Kode singkat proyek (maks. 8 huruf/angka, contoh: LEIS, ARYA)"],
      ["kode_proyek", "", "Opsional — kosongkan agar sistem membuat kode otomatis (DA-XXXX-YYNN)"],
      ["nama_proyek", "Renovasi / Pembangunan Baru", "Nama resmi proyek"],
      ["klien", "Nama Klien / Internal Perusahaan", "Nama pemilik proyek atau Internal / do/ing architecture"],
      ["lokasi", "Jakarta / Bandung / Sukabumi", "Lokasi proyek"],
      ["lingkup", "Desain & Bangun", "Desain & Bangun · Konstruksi · Desain saja · Manajemen Konstruksi"],
      ["jenis", "Renovasi", "Rumah tinggal · Renovasi · Komersial · Interior · Vila / Resort"],
      ["luas_m2", 0, "Luas bangunan dalam m² (angka)"],
      ["nilai_kontrak", 0, "Opsional — kosong/0 akan otomatis memakai total RAB hasil impor"],
      ["tanggal_mulai", today, "Tanggal mulai jadwal W1 (format YYYY-MM-DD)"],
      ["durasi_minggu", 12, "Jumlah minggu pelaksanaan (sesuaikan dengan kolom W1..Wn di lembar RAB_RAP)"],
      ["tahap", "Perencanaan", "Prospek · Desain · Perencanaan · Pelaksanaan · Serah Terima"],
      ["basis_harga", "Harga Satuan Dasar Proyek 2026", "Keterangan kota & referensi SE/SSH harga dasar"],
      ["default_kelas_spek", "B", "Kelas material bawaan pada Spesifikasi Teknik (A / B / C / D)"]
    ];

    var hargaHdr = ["kelompok", "kode", "uraian", "satuan", "harga", "sumber", "catatan"];
    var hargaBahan = [
      hargaHdr,
      ["# CONTOH (diabaikan) bahan", "B.001", "Semen Portland 50 kg", "kg", 1500, "Survei pasar", "Baris bertanda # diabaikan otomatis"]
    ];
    var hargaUpah = [
      hargaHdr,
      ["# CONTOH (diabaikan) upah", "L.01.01", "Pekerja", "OH", 160000, "SE Bina Konstruksi", ""],
      ["# CONTOH (diabaikan) upah", "L.01.02", "Tukang", "OH", 180000, "SE Bina Konstruksi", ""]
    ];
    var hargaSewa = [
      hargaHdr,
      ["# CONTOH (diabaikan) sewa", "E.001", "Concrete Vibrator", "Jam", 45000, "Vendor sewa", ""]
    ];

    var ahspHdr = ["kode_analisa", "uraian_analisa", "satuan_analisa", "kelompok", "kode_komponen", "uraian_komponen", "satuan_komponen", "koefisien", "harga", "overhead_pct"];
    var ahspRab = [
      ahspHdr,
      ["# CONTOH (diabaikan) 1.1.1", "Pemasangan 1 m² dinding bata ringan", "m²", "upah", "L.01.01", "Pekerja", "OH", 0.3, 160000, 0],
      ["# CONTOH (diabaikan) 1.1.1", "Pemasangan 1 m² dinding bata ringan", "m²", "bahan", "B.001", "Semen Portland 50 kg", "kg", 10, 1500, 0]
    ];
    var ahspRap = [
      ahspHdr,
      ["# CONTOH (diabaikan) 1.1.1", "Pemasangan 1 m² dinding bata ringan", "m²", "upah", "L.01.01", "Pekerja", "OH", 0.3, 160000, 0],
      ["# CONTOH (diabaikan) 1.1.1", "Pemasangan 1 m² dinding bata ringan", "m²", "bahan", "B.001", "Semen Portland 50 kg", "kg", 10, 1500, 0],
      ["# CONTOH (diabaikan) RAP.001", "Pekerjaan khusus tanpa rumusan PUPR", "Ls", "upah", "J.001", "Jasa pelaksanaan lump-sum", "Ls", 1, 500000, 0]
    ];

    var rabHdr = [
      "kode_wbs", "kategori_pekerjaan", "sub_kategori", "kelompok_pekerjaan", "uraian_pekerjaan",
      "spesifikasi", "satuan", "volume",
      "hs_material_rap", "hs_jasa_rap", "hs_rap", "hs_rab",
      "set_ahsp_rab", "kode_ahsp_rab", "set_ahsp_rap", "kode_ahsp_rap",
      "jumlah_rab", "bobot_pct",
      "W1", "W2", "W3", "W4", "W5", "W6", "W7", "W8", "W9", "W10", "W11", "W12"
    ];
    var rabRap = [
      rabHdr,
      ["# CONTOH (diabaikan) 1.00.00.01", "PEKERJAAN PERSIAPAN", "", "PEK. BONGKARAN", "Pembersihan & bongkar dinding eksisting", "Manual, puing dibuang keluar lokasi", "m²", 100, 0, 25000, 25000, 25000, "PUPR", "1.1.1", "DOING", "1.1.1", 2500000, 50, 100, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      ["# CONTOH (diabaikan) 3.03.00.01", "PEKERJAAN STRUKTUR", "PEKERJAAN KOLOM & BALOK PRAKTIS", "PEK. KOLOM PRAKTIS 15 x 15 CM", "Pasang bekisting kolom praktis", "Plywood 9mm + kaso 5/7", "m²", 21.3, 60000, 30000, 90000, 90000, "PUPR", "1.1.1", "DOING", "1.1.1", 1917000, 50, 0, 100, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
    ];

    var spekHdr = ["kode_wbs", "kategori_pekerjaan", "sub_kategori", "kelompok_pekerjaan", "uraian_pekerjaan", "kode_material", "nama_material", "kelas", "merek", "standar", "spesifikasi", "catatan_pekerjaan"];
    var spek = [
      spekHdr,
      ["# CONTOH (diabaikan) 3.03.00.01", "PEKERJAAN STRUKTUR", "PEKERJAAN KOLOM & BALOK PRAKTIS", "PEK. KOLOM PRAKTIS 15 x 15 CM", "Sitemix beton K250", "B.001", "Semen Portland 50 kg", "B", "Tiga Roda / Semen Gresik", "SNI 7064:2014", "PCC kemasan 50 kg, umur produksi < 3 bulan", "Mutu beton K-250 sesuai gambar struktur"]
    ];

    var gbrHdr = ["no_gambar", "judul", "disiplin", "tahap", "revisi", "skala", "tanggal", "status", "keterangan"];
    var gbr = [
      gbrHdr,
      ["# CONTOH (diabaikan) A1-01", "SITEPLAN & LAYOUT", "Arsitektur", "Gambar kerja / IFC", 0, "1:100", today, "disetujui", "Siap pelaksanaan lapangan"]
    ];

    var panduan = [
      ["Lembar / Sheet", "Wajib?", "Keterangan & Cara Pengisian"],
      ["Proyek", "Disarankan", "Identitas proyek baru (kode singkat, nama, lokasi, luas, tanggal mulai W1, durasi minggu). Wajib jika memilih opsi Buat Proyek Baru saat impor 1-klik."],
      ["Harga_Bahan", "Opsional", "Daftar harga satuan bahan (DHSP). Kolom kode dipakai oleh AHSP untuk menghitung harga satuan otomatis."],
      ["Harga_Upah", "Opsional", "Daftar upah tenaga kerja / jasa per OH atau Ls (DHSP)."],
      ["Harga_Sewa", "Opsional", "Daftar harga sewa alat / peralatan (DHSP)."],
      ["AHSP_RAB", "Opsional", "Analisa Harga Satuan Pekerjaan untuk mode RAB (masuk ke set PUPR). Satu kode analisa dapat terdiri dari beberapa baris komponen upah, bahan, dan alat."],
      ["AHSP_RAP", "Opsional", "Analisa Harga Satuan Pekerjaan untuk mode RAP (masuk ke set DOING). Jika suatu item tidak memiliki rumusan AHSP RAB, cukup isi AHSP RAP di sini."],
      ["RAB_RAP", "Ya (inti)", "Struktur 4 tingkat lengkap: kategori_pekerjaan (I..IX: PEK. PERSIAPAN, STRUKTUR, dll.) → sub_kategori (A..O: PEK. KOLOM & BALOK PRAKTIS, dll.) → kelompok_pekerjaan (PEK. KOLOM PRAKTIS 15 x 15 CM, dll.) → uraian_pekerjaan. Kolom W1..Wn diisi % rencana mingguan (total 100 per item)."],
      ["Spesifikasi_Teknik", "Opsional", "Spesifikasi teknis & pemilihan kelas material (A–D) per kode_wbs dan kode_material. Menampilkan kategori_pekerjaan, sub_kategori, dan kelompok_pekerjaan agar posisi pekerjaan selalu jelas."],
      ["Drawing_List", "Opsional", "Register gambar kerja (GBR) yang otomatis masuk ke menu Perencanaan > Teknik & Gambar."],
      ["Aturan Baris Contoh (#)", "Penting", "Setiap baris yang sel pertamanya diawali tanda # otomatis diabaikan saat impor."],
      ["Aturan Angka", "Penting", "Gunakan angka biasa di Excel (atau format Indonesia 1.250.000,50). Jangan ketik teks 'Rp' di dalam sel angka."],
      ["Langkah Impor 1-Klik", "Panduan", "Buka Dashboard Perusahaan → Pusat Template & Migrasi Excel → pilih berkas Excel yang sudah diisi → tinjau hasil audit angka → klik Eksekusi Migrasi. Seluruh data tersimpan ke database SQLite persis seperti input manual."]
    ];

    return [
      { name: "Proyek", rows: proyek, widths: [22, 40, 62] },
      { name: "Harga_Bahan", rows: hargaBahan, widths: [12, 16, 44, 9, 16, 28, 34] },
      { name: "Harga_Upah", rows: hargaUpah, widths: [12, 16, 44, 9, 16, 28, 34] },
      { name: "Harga_Sewa", rows: hargaSewa, widths: [12, 16, 44, 9, 16, 28, 34] },
      { name: "AHSP_RAB", rows: ahspRab, widths: [14, 42, 10, 10, 15, 38, 10, 12, 15, 12] },
      { name: "AHSP_RAP", rows: ahspRap, widths: [14, 42, 10, 10, 15, 38, 10, 12, 15, 12] },
      { name: "RAB_RAP", rows: rabRap, widths: [13, 30, 32, 32, 42, 32, 8, 10, 15, 15, 15, 15, 12, 13, 12, 13, 16, 10, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7] },
      { name: "Spesifikasi_Teknik", rows: spek, widths: [13, 28, 30, 30, 38, 16, 34, 8, 24, 24, 38, 38] },
      { name: "Drawing_List", rows: gbr, widths: [13, 38, 14, 22, 8, 12, 14, 12, 32] },
      { name: "Panduan", rows: panduan, widths: [24, 14, 88] }
    ];
  }

  function downloadTemplate(kind) {
    if (!window.DAXlsx) { toast("Modul Excel belum siap. Muat ulang halaman.", "bad"); return; }
    var all = fullTemplateSheets();
    var byName = {};
    all.forEach(function (sh) { byName[sh.name] = sh; });

    if (kind === "full") {
      DAXlsx.download("template-migrasi-lengkap-doing.xlsx", all);
      toast("Template Migrasi Lengkap (10 lembar) diunduh.", "ok");
      return;
    }
    if (kind === "rab") {
      DAXlsx.download("template-rab-rap-jadwal-doing.xlsx", [byName.RAB_RAP, byName.Panduan]);
      toast("Template RAB, RAP & Jadwal Mingguan diunduh.", "ok");
      return;
    }
    if (kind === "ahsp") {
      DAXlsx.download("template-ahsp-rab-rap-doing.xlsx", [byName.AHSP_RAB, byName.AHSP_RAP, byName.Panduan]);
      toast("Template AHSP (RAB & RAP) diunduh.", "ok");
      return;
    }
    if (kind === "harga") {
      DAXlsx.download("template-harga-bahan-upah-sewa-doing.xlsx", [byName.Harga_Bahan, byName.Harga_Upah, byName.Harga_Sewa, byName.Panduan]);
      toast("Template Harga Bahan, Upah & Sewa diunduh.", "ok");
      return;
    }
    if (kind === "spek") {
      var refRows = [["no", "divisi", "material", "spesifikasi", "standar", "parameter", "kelas_a", "kelas_b", "kelas_c", "kelas_d", "catatan"]];
      var seed = (S.lib && Array.isArray(S.lib("spek:material")) && S.lib("spek:material").length) ? S.lib("spek:material") : (window.DASpekSeed || []);
      seed.forEach(function (x, i) {
        refRows.push([x.no || (i + 1), x.divisi || "", x.material || "", x.spesifikasi || "", x.standar || "", x.parameter || "", x.kelasA || "", x.kelasB || "", x.kelasC || "", x.kelasD || "", x.catatan || ""]);
      });
      DAXlsx.download("template-spesifikasi-material-doing.xlsx", [
        byName.Spesifikasi_Teknik,
        { name: "Referensi_Kelas_A-D", rows: refRows, widths: [6, 16, 30, 40, 26, 32, 26, 26, 26, 26, 34] },
        byName.Panduan
      ]);
      toast("Template Spesifikasi Teknik + Referensi Kelas A–D diunduh.", "ok");
      return;
    }
    if (kind === "gbr") {
      DAXlsx.download("template-drawing-list-gbr-doing.xlsx", [byName.Drawing_List, byName.Panduan]);
      toast("Template Register Gambar (Drawing List) diunduh.", "ok");
      return;
    }
    if (kind === "vnd") {
      var vndRows = [
        ["nama", "jenis", "kontak", "telp", "alamat", "npwp", "rekening", "catatan"],
        ["# CONTOH (diabaikan) TB Maju Jaya", "Supplier", "Budi", "08123456789", "Jl. Raya Sukabumi No. 10", "", "BCA 1234567890 a.n. TB Maju Jaya", "Material alam & semen, tempo 14 hari"]
      ];
      DAXlsx.download("template-vendor-master-doing.xlsx", [
        { name: "Vendor", rows: vndRows, widths: [28, 12, 18, 18, 34, 20, 32, 36] },
        { name: "Panduan", rows: [["Kolom", "Keterangan"], ["jenis", "Supplier, Subkon, atau Mandor"], ["Impor", "Gunakan menu Master Data > Vendor atau unggah bersama paket migrasi."]], widths: [18, 72] }
      ]);
      toast("Template Master Vendor diunduh.", "ok");
    }
  }

  /* =========================================================
     2. PARSER PAKET MIGRASI MULTI-SHEET (.XLSX)
     ========================================================= */
  function stripRows(rows) {
    var out = [];
    (rows || []).forEach(function (r, idx) {
      if (!r || !r.some(function (x) { return cellStr(x) !== ""; })) return;
      if (out.length && /^\s*#/.test(cellStr(r[0]))) return;
      out.push({ row: r, line: idx + 1 });
    });
    return out;
  }

  function hdrMap(hdrRow, aliases) {
    var m = {}, h = (hdrRow || []).map(norm);
    Object.keys(aliases).forEach(function (k) {
      m[k] = -1;
      for (var i = 0; i < aliases[k].length; i++) {
        var ix = h.indexOf(aliases[k][i]);
        if (ix >= 0) { m[k] = ix; break; }
      }
    });
    return m;
  }

  function findSheet(sheets, names) {
    for (var i = 0; i < names.length; i++) {
      var want = norm(names[i]);
      for (var j = 0; j < sheets.length; j++) {
        if (norm(sheets[j].name) === want) return sheets[j];
      }
    }
    return null;
  }

  function parseProyek(sh) {
    if (!sh) return null;
    var rows = stripRows(sh.rows);
    if (rows.length < 2) return null;
    var kv = {};
    rows.slice(1).forEach(function (o) {
      var k = norm(o.row[0]);
      if (k) kv[k] = o.row[1];
    });
    var short = cellStr(kv.kodesingkat || kv.short || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
    var name = cellStr(kv.namaproyek || kv.nama || kv.name || "");
    if (!short && name) short = name.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 6) || "PROYEK";
    var start = excelDateToIso(kv.tanggalmulai || kv.start || kv.mulai) || (S.today ? S.today() : "");
    var weeks = Math.max(1, Math.min(260, Math.round(numVal(kv.durasiminggu || kv.weeks || kv.minggu) || 12)));
    var luas = numVal(kv.luasm2 || kv.luas || 0);
    var val = numVal(kv.nilaikontrak || kv.value || kv.nilai || 0);
    return {
      short: short || "PROYEK",
      code: cellStr(kv.kodeproyek || kv.code || "").toUpperCase().replace(/[^A-Z0-9\-]/g, ""),
      name: name || "Proyek Migrasi Excel",
      client: cellStr(kv.klien || kv.client || ""),
      location: cellStr(kv.lokasi || kv.location || ""),
      scope: cellStr(kv.lingkup || kv.scope || "Desain & Bangun"),
      type: cellStr(kv.jenis || kv.type || "Renovasi"),
      area: isFinite(luas) && luas > 0 ? r2(luas) : 0,
      value: isFinite(val) && val > 0 ? r2(val) : 0,
      start: start,
      weeks: weeks,
      stage: cellStr(kv.tahap || kv.stage || "Pelaksanaan"),
      basis: cellStr(kv.basisharga || kv.basis || "Harga Satuan Dasar Proyek"),
      defaultKelas: (cellStr(kv.defaultkelasspek || kv.kelasspek || "B").toUpperCase().match(/^[ABCD]$/) || ["B"])[0]
    };
  }

  function parseHargaSheets(sheets) {
    var H = { bahan: [], jasa: [], sewa: [] };
    var defs = [
      { sh: findSheet(sheets, ["Harga_Bahan", "Bahan"]), defG: "bahan" },
      { sh: findSheet(sheets, ["Harga_Upah", "Upah", "Harga_Jasa", "Jasa"]), defG: "jasa" },
      { sh: findSheet(sheets, ["Harga_Sewa", "Sewa", "Harga_Alat", "Alat"]), defG: "sewa" },
      { sh: findSheet(sheets, ["Harga", "DHSP", "Harga_Dasar"]), defG: "" }
    ];
    var seen = { bahan: {}, jasa: {}, sewa: {} };
    var count = 0;
    var ALIAS = {
      g: ["kelompok", "group", "jenis", "kategori"],
      code: ["kode", "code", "kodeharga"],
      name: ["uraian", "nama", "name", "deskripsi"],
      unit: ["satuan", "unit", "sat"],
      price: ["harga", "price", "hargasatuan", "hargadasar"],
      src: ["sumber", "source"],
      note: ["catatan", "note", "keterangan"]
    };
    defs.forEach(function (d) {
      if (!d.sh) return;
      var rows = stripRows(d.sh.rows);
      if (rows.length < 2) return;
      var m = hdrMap(rows[0].row, ALIAS);
      if (m.code < 0 || m.name < 0 || m.price < 0) return;
      rows.slice(1).forEach(function (o) {
        var r = o.row;
        var gRaw = m.g >= 0 ? norm(r[m.g]) : "";
        var g = /^(bahan|material)$/.test(gRaw) ? "bahan" : /^(upah|jasa|tenaga|tenagakerja)$/.test(gRaw) ? "jasa" : /^(sewa|alat|peralatan)$/.test(gRaw) ? "sewa" : d.defG;
        var code = cellStr(r[m.code]), name = cellStr(r[m.name]), unit = m.unit >= 0 ? cellStr(r[m.unit]) : "Ls";
        var price = numVal(r[m.price]);
        if (!g || !code || !name || !isFinite(price) || price < 0) return;
        var rec = { code: code, name: name, unit: unit || "Ls", price: r2(price), note: m.note >= 0 ? (cellStr(r[m.note]) || null) : null };
        if (m.src >= 0 && cellStr(r[m.src])) rec.src = cellStr(r[m.src]);
        var k = code.toLowerCase();
        if (seen[g][k] != null) H[g][seen[g][k]] = rec;
        else { seen[g][k] = H[g].length; H[g].push(rec); count++; }
      });
    });
    return { data: H, count: count };
  }

  function parseAhspSheet(sh) {
    if (!sh) return { map: {}, count: 0, comps: 0 };
    var rows = stripRows(sh.rows);
    if (rows.length < 2) return { map: {}, count: 0, comps: 0 };
    var ALIAS = {
      ka: ["kodeanalisa", "kodeanalisis", "kodeahsp"],
      na: ["uraiananalisa", "namaanalisa", "uraianpekerjaan"],
      ua: ["satuananalisa", "satuanpekerjaan", "satuan"],
      g: ["kelompok", "group", "jenis", "kategori"],
      kk: ["kodekomponen", "kodeharga"],
      nk: ["uraiankomponen", "namakomponen"],
      uk: ["satuankomponen"],
      koef: ["koefisien", "koef", "koefisienkomponen"],
      price: ["harga", "hargasatuan", "price"],
      oh: ["overheadpct", "ohpct", "overhead", "oh"]
    };
    var m = hdrMap(rows[0].row, ALIAS);
    if (m.ka < 0 || m.g < 0 || m.kk < 0 || m.koef < 0) return { map: {}, count: 0, comps: 0 };
    var by = {}, order = [];
    rows.slice(1).forEach(function (o) {
      var r = o.row, code = cellStr(r[m.ka]);
      if (!code) return;
      var a = by[code];
      if (!a) {
        a = by[code] = { code: code, name: m.na >= 0 ? cellStr(r[m.na]) : code, unit: m.ua >= 0 ? cellStr(r[m.ua]) : "Ls", oh: 0, upah: [], bahan: [], alat: [] };
        order.push(a);
      }
      if (m.oh >= 0 && r[m.oh] !== "" && r[m.oh] != null) {
        var ov = numVal(r[m.oh], true);
        if (isFinite(ov) && ov >= 0 && ov <= 100) a.oh = ov;
      }
      var gn = norm(r[m.g]);
      var grp = /^(upah|jasa|tenaga|tenagakerja)$/.test(gn) ? "upah" : /^(bahan|material)$/.test(gn) ? "bahan" : /^(alat|peralatan|sewa)$/.test(gn) ? "alat" : "";
      var kk = cellStr(r[m.kk]), nk = m.nk >= 0 ? cellStr(r[m.nk]) : kk, uk = m.uk >= 0 ? cellStr(r[m.uk]) : "Ls";
      var koef = numVal(r[m.koef], true), pr = m.price >= 0 ? numVal(r[m.price]) : 0;
      if (!grp || !kk || !isFinite(koef) || koef < 0) return;
      if (!isFinite(pr) || pr < 0) pr = 0;
      a[grp].push({ code: kk, name: nk || kk, unit: uk || "Ls", koef: koef, price: r2(pr), amount: r2(koef * pr) });
    });
    var map = {}, comps = 0;
    order.forEach(function (a) {
      var sub = 0;
      ["upah", "bahan", "alat"].forEach(function (k) { a[k].forEach(function (x) { sub += x.koef * x.price; comps++; }); });
      var ohAmt = r2(sub * a.oh / 100);
      map[a.code] = {
        name: a.name,
        unit: a.unit,
        groups: [
          { name: "TENAGA KERJA", rows: a.upah },
          { name: "BAHAN", rows: a.bahan },
          { name: "PERALATAN", rows: a.alat }
        ],
        subtotal: r2(sub),
        ohPct: a.oh,
        ohAmount: ohAmt,
        total: r2(sub + ohAmt)
      };
    });
    return { map: map, count: order.length, comps: comps };
  }

  function parseRabSheet(sh) {
    if (!sh) return { tree: [], items: [], totalRab: 0, totalRap: 0, nWeeks: 0, scheduled: 0, anomalies: [] };
    var rows = stripRows(sh.rows);
    if (rows.length < 2) return { tree: [], items: [], totalRab: 0, totalRap: 0, nWeeks: 0, scheduled: 0, anomalies: [] };
    var hdr = rows[0].row;
    var ALIAS = {
      wbs: ["kodewbs", "wbs", "kode", "kodeitem"],
      sec: ["kategoripekerjaan", "kategori", "seksi", "section", "bagian", "divisi"],
      sub: ["subkategori", "subkategoripekerjaan", "sub", "subseksi", "subbagian"],
      grp: ["kelompokpekerjaan", "subkategoridetail", "kelompok", "group", "subkelompok"],
      name: ["uraianpekerjaan", "uraian", "item", "pekerjaan", "nama"],
      spec: ["spesifikasi", "spec", "spesifikasiteknis"],
      unit: ["satuan", "sat", "unit"],
      vol: ["volume", "vol", "kuantitas", "qty"],
      hsMat: ["hsmaterialrap", "hsmaterial", "materialrap", "hargamaterial"],
      hsJasa: ["hsjasarap", "hsjasa", "jasarap", "hargajasa"],
      hsRap: ["hsrap", "hargarap", "hargasatuanrap"],
      hsRab: ["hsrab", "hargasatuan", "hs", "harga", "hargasatuanrab"],
      setRab: ["setahsprab", "setahsp", "set"],
      ahspRab: ["kodeahsprab", "kodeahsp", "ahsp"],
      setRap: ["setahsprap", "setrap"],
      ahspRap: ["kodeahsprap", "ahsprap"]
    };
    var m = hdrMap(hdr, ALIAS);
    if (m.sec < 0 || m.name < 0 || m.unit < 0 || m.vol < 0) return { tree: [], items: [], totalRab: 0, totalRap: 0, nWeeks: 0, scheduled: 0, nSubs: 0, nGroups: 0, anomalies: ["Kolom wajib RAB_RAP tidak lengkap (kategori_pekerjaan, uraian_pekerjaan, satuan, volume)."] };

    // Detect weekly schedule columns W1..Wn or M1..Mn
    var wCols = [];
    hdr.forEach(function (h, idx) {
      var mm = /^[WM](\d+)$/i.exec(cellStr(h));
      if (mm) wCols.push({ w: parseInt(mm[1], 10), idx: idx });
    });
    wCols.sort(function (a, b) { return a.w - b.w; });
    var nWeeks = wCols.length ? wCols[wCols.length - 1].w : 0;

    var tree = [], items = [], anomalies = [];
    function secOf(nm) {
      var u = nm.toUpperCase();
      var s = tree.filter(function (x) { return x.name === u; })[0];
      if (!s) { s = { no: "", name: u, total: 0, subs: [] }; tree.push(s); }
      return s;
    }
    function subOf(sec, nm) {
      var u = nm.toUpperCase();
      if (!u) {
        var d = sec.subs.filter(function (b) { return b.no === "-"; })[0];
        if (!d) { d = { no: "-", name: "", total: 0, items: [] }; sec.subs.unshift(d); }
        return d;
      }
      var b = sec.subs.filter(function (x) { return x.no !== "-" && x.name === u; })[0];
      if (!b) { b = { no: "?", name: u, total: 0, items: [] }; sec.subs.push(b); }
      return b;
    }

    var RAB_SET = { PUPR: "PUPR", DKI: "DKI", RABSENDIRI: "RABSENDIRI", PROYEK: "PROYEK" };
    var RAP_SET = { DOING: "DOING", PROYEK: "PROYEK" };
    if (S && S.refreshAhspSets) S.refreshAhspSets();
    ((S && S.PSETS) || []).forEach(function (k) {
      var u = String(k || "").toUpperCase();
      if (!u) return;
      var meta = (S.AHSP_META || {})[k];
      if (meta && meta.purpose === "RAP") RAP_SET[u] = k;
      else RAB_SET[u] = k;
    });

    rows.slice(1).forEach(function (o) {
      var r = o.row;
      var secName = cellStr(r[m.sec]), name = cellStr(r[m.name]), unit = cellStr(r[m.unit]);
      var vol = numVal(r[m.vol]);
      if (!secName || !name || !unit || !isFinite(vol)) return;
      var hsRab = m.hsRab >= 0 ? numVal(r[m.hsRab]) : NaN;
      var hsMat = m.hsMat >= 0 ? numVal(r[m.hsMat]) : 0;
      var hsJasa = m.hsJasa >= 0 ? numVal(r[m.hsJasa]) : 0;
      var hsRap = m.hsRap >= 0 ? numVal(r[m.hsRap]) : NaN;
      if (!isFinite(hsMat) || hsMat < 0) hsMat = 0;
      if (!isFinite(hsJasa) || hsJasa < 0) hsJasa = 0;
      if (!isFinite(hsRab) || hsRab < 0) hsRab = isFinite(hsRap) ? hsRap : (hsMat + hsJasa);
      if (!isFinite(hsRap) || hsRap < 0) hsRap = (hsMat + hsJasa) > 0 ? (hsMat + hsJasa) : hsRab;
      if ((hsMat + hsJasa) > 0 && Math.abs((hsMat + hsJasa) - hsRap) > 0.5) {
        anomalies.push("Baris " + o.line + " (" + name + "): HS Material + Jasa ≠ HS RAP");
      }

      var sRabRaw = m.setRab >= 0 ? cellStr(r[m.setRab]).toUpperCase() : "";
      var aRab = m.ahspRab >= 0 ? cellStr(r[m.ahspRab]) : "";
      var sRapRaw = m.setRap >= 0 ? cellStr(r[m.setRap]).toUpperCase() : "";
      var aRap = m.ahspRap >= 0 ? cellStr(r[m.ahspRap]) : "";

      var rawW = [];
      for (var wi = 0; wi < nWeeks; wi++) rawW.push(0);
      wCols.forEach(function (wc) {
        var v = numVal(r[wc.idx], true);
        if (isFinite(v) && v > 0) rawW[wc.w - 1] = v;
      });

      var sec = secOf(secName);
      var sub = subOf(sec, m.sub >= 0 ? cellStr(r[m.sub]) : "");
      var it = {
        wbs: m.wbs >= 0 ? cellStr(r[m.wbs]) : "",
        name: name,
        group: m.grp >= 0 ? cellStr(r[m.grp]) : "",
        spec: m.spec >= 0 ? (cellStr(r[m.spec]) || null) : null,
        unit: unit,
        vol: vol,
        hsMaterial: r2(hsMat),
        hsJasa: r2(hsJasa),
        hsRAP: r2(hsRap),
        jmlRAP: r2(vol * hsRap),
        margin: r2(vol * hsRab - vol * hsRap),
        hs: r2(hsRab),
        jml: r2(vol * hsRab),
        bobot: 0,
        ahsp: aRab,
        ahspSet: RAB_SET[sRabRaw] || (aRab ? "PUPR" : "PUPR"),
        ahspRap: aRap || aRab || "",
        ahspRapSet: RAP_SET[sRapRaw] || "DOING",
        plan: [],
        _rawW: rawW
      };
      sub.items.push(it);
      items.push(it);
    });

    // Number sections, subs & ensure ascending 4-level WBS (Seksi.Sub.Kelompok.Item) if missing
    var totalRab = 0, totalRap = 0;
    tree.forEach(function (s, si) {
      s.no = roman(si + 1);
      var subIdx = 0;
      var st = 0;
      s.subs.forEach(function (b) {
        var bNum = 0;
        if (b.no !== "-") { subIdx++; b.no = letter(subIdx - 1); bNum = subIdx; }
        var ss = 0;
        var grpIdx = {}, grpSeq = 0, grpCount = {};
        b.items.forEach(function (it) {
          var gName = String(it.group || "").trim(), gNum = 0;
          if (gName) {
            var gk = gName.toLowerCase();
            if (grpIdx[gk] == null) { grpSeq++; grpIdx[gk] = grpSeq; }
            gNum = grpIdx[gk];
          }
          grpCount[gNum] = (grpCount[gNum] || 0) + 1;
          if (!it.wbs) it.wbs = (si + 1) + "." + String(bNum).padStart(2, "0") + "." + String(gNum).padStart(2, "0") + "." + String(grpCount[gNum]).padStart(2, "0");
          ss += it.jml;
          totalRap += it.jmlRAP;
        });
        b.total = r2(ss);
        st += ss;
      });
      s.total = r2(st);
      totalRab += st;
    });
    totalRab = r2(totalRab);
    totalRap = r2(totalRap);

    // Compute bobot & scale raw weekly % into exact weekly bobot% so sum(it.plan) === it.bobot
    var scheduled = 0;
    items.forEach(function (it) {
      it.bobot = totalRab > 0 ? r4(it.jml / totalRab * 100) : 0;
      var rw = it._rawW || [];
      var wSum = rw.reduce(function (a, b) { return a + b; }, 0);
      if (wSum > 0 && it.bobot > 0) {
        scheduled++;
        var pl = rw.map(function (v) { return v > 0 ? r4(it.bobot * v / wSum) : 0; });
        var lastActive = -1;
        for (var j = pl.length - 1; j >= 0; j--) if (rw[j] > 0) { lastActive = j; break; }
        if (lastActive >= 0) {
          var sPl = pl.reduce(function (a, b) { return a + b; }, 0);
          pl[lastActive] = r4(pl[lastActive] + (it.bobot - sPl));
        }
        it.plan = pl;
      } else {
        it.plan = [];
      }
      delete it._rawW;
    });

    var nSubs = 0, grpSet = {};
    tree.forEach(function (s) {
      (s.subs || []).forEach(function (b) {
        if (b.no !== "-") nSubs++;
        (b.items || []).forEach(function (it) { if (it.group) grpSet[s.name + "|" + b.name + "|" + it.group] = 1; });
      });
    });
    return { tree: tree, items: items, totalRab: totalRab, totalRap: totalRap, nWeeks: nWeeks, scheduled: scheduled, nSubs: nSubs, nGroups: Object.keys(grpSet).length, anomalies: anomalies };
  }

  function parseSpektekSheet(sh, defaultKelas) {
    if (!sh) return { state: { defaultKelas: defaultKelas || "B", items: {} }, count: 0 };
    var rows = stripRows(sh.rows);
    if (rows.length < 2) return { state: { defaultKelas: defaultKelas || "B", items: {} }, count: 0 };
    var ALIAS = {
      wbs: ["kodewbs", "wbs"],
      code: ["kodematerial", "kode", "key"],
      mat: ["namamaterial", "material", "uraianmaterial"],
      kelas: ["kelas", "class"],
      merek: ["merek", "brand"],
      standar: ["standar", "sni"],
      spec: ["spesifikasi", "spec"],
      note: ["catatanpekerjaan", "catatan", "note"]
    };
    var m = hdrMap(rows[0].row, ALIAS);
    if (m.wbs < 0) return { state: { defaultKelas: defaultKelas || "B", items: {} }, count: 0 };

    // Build master lookup for auto-enriching empty merek/standar when kelas is chosen
    var master = (S.lib && Array.isArray(S.lib("spek:material")) && S.lib("spek:material").length) ? S.lib("spek:material") : (window.DASpekSeed || []);
    function matchRef(matName) {
      var low = String(matName || "").toLowerCase();
      var toks = low.replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(function (t) { return t.length >= 3; });
      if (!toks.length) return null;
      var best = null, bestSc = 0;
      master.forEach(function (ref) {
        var rn = String(ref.material || "").toLowerCase();
        var rToks = rn.replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(function (t) { return t.length >= 3; });
        var sc = 0;
        if (low.indexOf(rn.split("(")[0].trim()) >= 0 && rn.split("(")[0].trim().length >= 4) sc += 6;
        toks.forEach(function (t) { if (rToks.indexOf(t) >= 0) sc += 3; else if (rn.indexOf(t) >= 0) sc += 2; });
        if (sc > bestSc) { bestSc = sc; best = ref; }
      });
      return bestSc >= 3 ? best : null;
    }

    var state = { defaultKelas: defaultKelas || "B", items: {} };
    var count = 0;
    rows.slice(1).forEach(function (o) {
      var r = o.row, wbs = cellStr(r[m.wbs]);
      if (!wbs) return;
      var rec = state.items[wbs] || (state.items[wbs] = { note: "", materials: {} });
      var note = m.note >= 0 ? cellStr(r[m.note]) : "";
      if (note && !rec.note) rec.note = note;
      var code = m.code >= 0 ? cellStr(r[m.code]) : "";
      var mat = m.mat >= 0 ? cellStr(r[m.mat]) : "";
      var matKey = (code || mat).trim();
      if (matKey) {
        var kls = m.kelas >= 0 ? cellStr(r[m.kelas]).toUpperCase() : "";
        if (!/^[ABCDK]$/.test(kls)) kls = "";
        var merek = m.merek >= 0 ? cellStr(r[m.merek]) : "";
        var standar = m.standar >= 0 ? cellStr(r[m.standar]) : "";
        var spec = m.spec >= 0 ? cellStr(r[m.spec]) : "";
        var ref = matchRef(mat);
        if (ref) {
          if (!standar && ref.standar) standar = ref.standar;
          if (!merek && kls && kls !== "K") merek = ref["kelas" + kls] || "";
          if (!spec && ref.spesifikasi) spec = ref.spesifikasi;
        }
        rec.materials[matKey] = {
          refId: ref ? ref.id : "",
          kelas: kls,
          merek: merek,
          standar: standar,
          spec: spec
        };
        count++;
      } else if (note) {
        count++;
      }
    });
    return { state: state, count: count };
  }

  function parseDrawingSheet(sh) {
    if (!sh) return [];
    var rows = stripRows(sh.rows);
    if (rows.length < 2) return [];
    var ALIAS = {
      no: ["nogambar", "kode", "kodegambar", "nomor"],
      judul: ["judul", "judulgambar", "nama", "uraian"],
      dis: ["disiplin", "bidang", "kategori"],
      tahap: ["tahap", "stage"],
      rev: ["revisi", "rev", "revno"],
      skala: ["skala", "scale"],
      tgl: ["tanggal", "date", "tgl"],
      st: ["status"],
      ket: ["keterangan", "catatan", "perubahan", "note"]
    };
    var m = hdrMap(rows[0].row, ALIAS);
    if (m.no < 0 || m.judul < 0) return [];
    var out = [];
    rows.slice(1).forEach(function (o) {
      var r = o.row, no = cellStr(r[m.no]), judul = cellStr(r[m.judul]);
      if (!no || !judul) return;
      var revNo = m.rev >= 0 ? Math.max(0, Math.round(numVal(r[m.rev]) || 0)) : 0;
      var stRaw = m.st >= 0 ? cellStr(r[m.st]).toLowerCase() : "";
      out.push({
        noGambar: no,
        judul: judul,
        disiplin: (m.dis >= 0 && cellStr(r[m.dis])) || "Arsitektur",
        tahap: (m.tahap >= 0 && cellStr(r[m.tahap])) || "Gambar kerja / IFC",
        revNo: revNo,
        rev: "R" + String(revNo).padStart(2, "0"),
        skala: (m.skala >= 0 && cellStr(r[m.skala])) || "NTS",
        date: (m.tgl >= 0 && excelDateToIso(r[m.tgl])) || (S.today ? S.today() : ""),
        status: /setuju|done|selesai|ifc|approved/.test(stRaw) ? "disetujui" : "draf",
        perubahan: m.ket >= 0 ? cellStr(r[m.ket]) : ""
      });
    });
    return out;
  }

  function auditAhspSync(rab, ahspRab, ahspRap, harga) {
    var dhsp = { bahan: harga.bahan || [], upah: harga.jasa || [], sewa: harga.sewa || [] };
    var calcPrice = function (a) {
      if (!a) return null;
      var sub = 0;
      (a.groups || []).forEach(function (g) {
        var gk = /TENAGA|UPAH/i.test(g.name) ? "upah" : /ALAT|SEWA/i.test(g.name) ? "sewa" : "bahan";
        (g.rows || []).forEach(function (x) {
          var hit = (dhsp[gk] || []).filter(function (d) { return d.code === x.code; })[0];
          sub += (+x.koef || 0) * (hit ? +hit.price : (+x.price || 0));
        });
      });
      return r2(sub * (1 + (+a.ohPct || 0) / 100));
    };
    var matched = 0, mismatched = 0, unlinked = 0, maxDiff = 0;
    (rab.items || []).forEach(function (it) {
      var a = (it.ahsp && ahspRab.map[it.ahsp]) || (it.ahspRap && ahspRap.map[it.ahspRap]);
      if (!a) { unlinked++; return; }
      var hsp = calcPrice(a);
      var diff = Math.abs(hsp - (+it.hs || 0));
      if (diff <= 1.0) matched++;
      else { mismatched++; if (diff > maxDiff) maxDiff = diff; }
    });
    return { matched: matched, mismatched: mismatched, unlinked: unlinked, maxDiff: r2(maxDiff) };
  }

  function analyzeWorkbook(book, fileName) {
    var sheets = (book && book.sheets) || [];
    var proyek = parseProyek(findSheet(sheets, ["Proyek", "Project", "Info_Proyek", "Info"]));
    var harga = parseHargaSheets(sheets);
    var ahspRab = parseAhspSheet(findSheet(sheets, ["AHSP_RAB", "AHSP_PUPR", "AHSP"]));
    var ahspRap = parseAhspSheet(findSheet(sheets, ["AHSP_RAP", "AHSP_DOING"]));
    var rab = parseRabSheet(findSheet(sheets, ["RAB_RAP", "RAB", "BoQ"]));
    var spektek = parseSpektekSheet(findSheet(sheets, ["Spesifikasi_Teknik", "Spesifikasi", "Spektek"]), proyek ? proyek.defaultKelas : "B");
    var drawings = parseDrawingSheet(findSheet(sheets, ["Drawing_List", "Gambar", "GBR"]));

    var found = {
      proyek: !!proyek,
      harga: harga.count > 0,
      ahspRab: ahspRab.count > 0,
      ahspRap: ahspRap.count > 0,
      rab: rab.items.length > 0,
      spektek: spektek.count > 0,
      drawings: drawings.length > 0
    };
    var anyFound = Object.keys(found).some(function (k) { return k !== "proyek" && found[k]; });
    var syncAudit = rab.items.length ? auditAhspSync(rab, ahspRab, ahspRap, harga.data) : null;

    if (proyek) {
      if (!proyek.value && rab.totalRab > 0) proyek.value = rab.totalRab;
      if (rab.nWeeks > 0 && proyek.weeks < rab.nWeeks) proyek.weeks = rab.nWeeks;
    }

    return {
      fileName: fileName,
      sheetNames: sheets.map(function (s) { return s.name; }),
      found: found,
      anyFound: anyFound,
      proyek: proyek,
      harga: harga,
      ahspRab: ahspRab,
      ahspRap: ahspRap,
      rab: rab,
      spektek: spektek,
      drawings: drawings,
      syncAudit: syncAudit
    };
  }

  /* =========================================================
     3. EKSEKUSI MIGRASI BERURUTAN & AMAN SQLITE
     ========================================================= */
  function flushStep() {
    if (!S.flushPending) return Promise.resolve();
    return S.flushPending().catch(function () { return null; });
  }

  async function executeMigration(pkg, opts, onProgress) {
    var step = function (pct, label) { if (onProgress) onProgress(pct, label); };
    var code = "";

    step(5, "Menyiapkan proyek tujuan…");
    if (opts.targetMode === "new") {
      if (!S.atLeast("Head")) throw new Error("Hanya CEO dan Head yang dapat membuat proyek baru.");
      var meta = Object.assign({}, pkg.proyek || {});
      var shortCode = String(opts.newShort || meta.short || "PROYEK").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8) || "PROYEK";
      var projName = String(opts.newName || meta.name || "Proyek Migrasi").trim();
      var wantCode = String(opts.newCode || "").trim().toUpperCase();
      if (wantCode && S.projects.get(wantCode)) wantCode = ""; // otomatis buat kode unik jika sudah dipakai
      var created = S.projects.create({
        short: shortCode,
        code: wantCode || undefined,
        name: projName,
        client: meta.client || "",
        location: meta.location || "",
        scope: meta.scope || "Desain & Bangun",
        type: meta.type || "Renovasi",
        area: meta.area || 0,
        value: pkg.rab.totalRab || meta.value || 0,
        start: meta.start || S.today(),
        weeks: Math.max(1, pkg.rab.nWeeks || meta.weeks || 12),
        stage: meta.stage || "Pelaksanaan",
        status: "aktif"
      });
      code = created.code;
      S.setCurrent(code);
      await flushStep(); // WAJIB commit proyek ke SQLite sebelum data proyek dikirim!
    } else {
      code = opts.existingCode;
      var exProj = S.projects.get(code);
      if (!exProj) throw new Error("Proyek tujuan tidak ditemukan.");
      var patch = {};
      if (pkg.rab.totalRab > 0) patch.value = pkg.rab.totalRab;
      if (pkg.rab.nWeeks > 0) patch.weeks = pkg.rab.nWeeks;
      if (pkg.proyek && pkg.proyek.start) patch.start = pkg.proyek.start;
      if (pkg.proyek && pkg.proyek.location && !exProj.location) patch.location = pkg.proyek.location;
      if (Object.keys(patch).length && S.atLeast("Head")) {
        S.projects.update(code, patch);
      }
      S.setCurrent(code);
      await flushStep();
    }

    var summary = { code: code, harga: 0, ahspRab: 0, ahspRap: 0, rab: 0, weeks: 0, spektek: 0, drawings: 0 };

    if (opts.incHarga && pkg.found.harga) {
      step(20, "Menyimpan Daftar Harga Satuan Dasar (Bahan, Upah, Sewa)…");
      var hPayload = {
        basis: (pkg.proyek && pkg.proyek.basis) || "Migrasi Excel " + S.today(),
        bahan: pkg.harga.data.bahan,
        jasa: pkg.harga.data.jasa,
        sewa: pkg.harga.data.sewa
      };
      S.setData("dhsp", hPayload, code);
      summary.harga = pkg.harga.count;
      await flushStep();
    }

    if (opts.incAhspRab && pkg.found.ahspRab) {
      step(35, "Menyimpan " + pkg.ahspRab.count + " analisa AHSP RAB (PUPR)…");
      S.setAhsp("PUPR", pkg.ahspRab.map, code);
      summary.ahspRab = pkg.ahspRab.count;
      await flushStep();
    }

    if (opts.incAhspRap && pkg.found.ahspRap) {
      step(48, "Menyimpan " + pkg.ahspRap.count + " analisa AHSP RAP (DOING)…");
      S.setAhsp("DOING", pkg.ahspRap.map, code);
      summary.ahspRap = pkg.ahspRap.count;
      await flushStep();
    }

    if (opts.incRab && pkg.found.rab) {
      step(62, "Menyimpan " + pkg.rab.items.length + " item RAB, RAP & Jadwal Kurva S…");
      var treeClone = S.clone(pkg.rab.tree);
      if (window.DACalc && DACalc.recalcRab) DACalc.recalcRab(treeClone);
      S.setData("rab", treeClone, code);
      summary.rab = pkg.rab.items.length;
      await flushStep();

      var nW = Math.max(1, pkg.rab.nWeeks || (pkg.proyek && pkg.proyek.weeks) || 12);
      var stDate = (pkg.proyek && pkg.proyek.start) || (S.projects.get(code) || {}).start || S.today();
      if (S.weeksFrom) {
        S.setData("weeks", S.weeksFrom(stDate, nW), code);
        summary.weeks = nW;
        await flushStep();
      }
    }

    if (opts.incSpek && pkg.found.spektek) {
      step(74, "Menyimpan " + pkg.spektek.count + " data Spesifikasi Teknik…");
      S.setData("spektek", S.clone(pkg.spektek.state), code);
      summary.spektek = pkg.spektek.count;
      await flushStep();
    }

    if (opts.incGbr && pkg.found.drawings) {
      var list = pkg.drawings;
      var batchSize = 5;
      for (var i = 0; i < list.length; i += batchSize) {
        var chunk = list.slice(i, i + batchSize);
        var pct = 78 + Math.round((i / Math.max(1, list.length)) * 18);
        step(pct, "Mendaftarkan gambar kerja (" + Math.min(i + chunk.length, list.length) + " / " + list.length + ")…");
        chunk.forEach(function (g) {
          var doc = S.docs.create("GBR", {
            title: g.noGambar + " — " + g.judul,
            data: {
              noGambar: g.noGambar,
              judul: g.judul,
              disiplin: g.disiplin,
              tahap: g.tahap,
              revNo: g.revNo,
              rev: g.rev,
              skala: g.skala,
              date: g.date,
              perubahan: g.perubahan || "Migrasi awal dari Drawing List Excel"
            }
          }, { project: code, pattern: "GBR-{S}-{nnn}", note: "Migrasi dari Excel", persist: false });
          S.docs.save(doc, true);
          if (g.status === "disetujui") {
            try {
              S.docs.transition(doc.id, "ajukan", "Migrasi awal dari Drawing List Excel");
              if (S.atLeast("Head")) {
                S.docs.transition(doc.id, "setujui", "Status Done di Drawing List Excel");
              } else {
                summary.drawingsPending = (summary.drawingsPending || 0) + 1;
              }
            } catch (e) {
              summary.drawingsPending = (summary.drawingsPending || 0) + 1;
            }
          }
          summary.drawings++;
        });
        await flushStep();
      }
    }

    step(98, "Memastikan sinkronisasi akhir ke server SQLite…");
    S.audit("Migrasi paket Excel", code + " · RAB " + summary.rab + " item · AHSP " + summary.ahspRab + "/" + summary.ahspRap + " · GBR " + summary.drawings + (summary.drawingsPending ? " (" + summary.drawingsPending + " menunggu persetujuan Head)" : ""));
    await flushStep();
    step(100, "Migrasi selesai & tersinkron penuh ke server!");
    return summary;
  }

  /* =========================================================
     4. ANTARMUKA DASHBOARD (PUSAT TEMPLATE & MIGRASI EXCEL)
     ========================================================= */
  function initHub() {
    var host = $("#dash-migration");
    if (!host) return;

    var st = { pkg: null, err: "", busy: false, progPct: 0, progText: "", done: null };

    function render() {
      var canImport = S.atLeast("Team Leader");
      var canNewProj = S.atLeast("Head");
      var projs = S.projects.list();

      var h = '<div class="panel__head">' +
        '<div><p class="core-eyebrow">Standardisasi &amp; Migrasi Data</p><h2 id="h-mig">Pusat Template &amp; Migrasi Excel</h2></div>' +
        '<button type="button" class="btn btn--sm btn--primary" data-mig-tpl="full">Unduh Template Lengkap (.xlsx)</button>' +
      "</div>" +
      '<p class="muted small" style="margin:0 0 14px">Gunakan template resmi agar migrasi dari Excel ke Portal Internal berjalan presisi seperti input manual — langsung terhubung ke RAB, RAP, AHSP, DHSP, Jadwal Kurva S, Spesifikasi Teknik, dan Register Gambar.</p>';

      h += '<div class="mig-grid">';

      // --- KOLOM KIRI: IMPOR PAKET MIGRASI 1-KLIK ---
      h += '<div class="mig-card">' +
        '<div class="mig-card__head"><strong>Impor Paket Migrasi Excel (1-Klik)</strong><span class="badge badge--neutral">Multi-Sheet .xlsx</span></div>' +
        '<p class="muted small">Unggah berkas Excel hasil konversi atau template lengkap yang sudah diisi. Sistem akan mengaudit kecocokan RAB, RAP, AHSP, dan jadwal sebelum mengeksekusi ke database.</p>';

      if (!canImport) {
        h += '<p class="muted small">Hanya Team Leader, Head, atau CEO yang dapat menjalankan impor migrasi.</p>';
      } else {
        h += '<div class="mig-drop">' +
          '<label class="btn btn--primary" style="cursor:pointer">' + (st.pkg ? "Ganti berkas Excel…" : "Pilih berkas Migrasi (.xlsx)") +
            '<input type="file" id="mig-file" accept=".xlsx,.xlsm,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden>' +
          "</label>" +
          '<span class="muted small" id="mig-fname">' + esc(st.pkg ? st.pkg.fileName : "Belum ada berkas dipilih") + "</span>" +
        "</div>";
      }
      if (st.err) h += '<p class="form-msg form-msg--bad" role="alert" style="margin-top:10px">' + esc(st.err) + "</p>";
      h += "</div>";

      // --- KOLOM KANAN: TEMPLATE PER FITUR ---
      h += '<div class="mig-card">' +
        '<div class="mig-card__head"><strong>Unduh Format Template Resmi</strong><span class="badge badge--ok">Siap Pakai Ulang</span></div>' +
        '<p class="muted small">Butuh mengisi sebagian modul saja? Unduh format standar per fitur di bawah ini (lengkap dengan lembar Panduan &amp; baris contoh).</p>' +
        '<div class="mig-tpl-grid">' +
          '<button type="button" class="mig-tpl-btn" data-mig-tpl="full"><strong>Paket Lengkap (10 Lembar)</strong><span>Proyek, DHSP, AHSP, RAB/RAP, Jadwal, Spek, GBR</span></button>' +
          '<button type="button" class="mig-tpl-btn" data-mig-tpl="rab"><strong>RAB, RAP &amp; Jadwal Mingguan</strong><span>WBS, Seksi, Sub, HS Material/Jasa, W1–W12</span></button>' +
          '<button type="button" class="mig-tpl-btn" data-mig-tpl="ahsp"><strong>AHSP (Mode RAB &amp; RAP)</strong><span>Analisa PUPR &amp; Analisa RAP (DOING)</span></button>' +
          '<button type="button" class="mig-tpl-btn" data-mig-tpl="harga"><strong>Harga Bahan, Upah &amp; Sewa</strong><span>Daftar harga satuan dasar proyek (DHSP)</span></button>' +
          '<button type="button" class="mig-tpl-btn" data-mig-tpl="spek"><strong>Spesifikasi Teknik &amp; Kelas A–D</strong><span>Mapping WBS + 70 referensi merek SNI</span></button>' +
          '<button type="button" class="mig-tpl-btn" data-mig-tpl="gbr"><strong>Register Gambar (GBR)</strong><span>Drawing list Arsitektur, Struktur, MEP</span></button>' +
        "</div>" +
      "</div>";

      h += "</div>"; // end .mig-grid

      // --- PANEL PRATINJAU AUDIT & EKSEKUSI ---
      if (st.pkg) {
        var p = st.pkg, pr = p.proyek || {};
        var sync = p.syncAudit;
        var margin = r2(p.rab.totalRab - p.rab.totalRap);
        h += '<div class="mig-preview" id="mig-preview">' +
          '<div class="mig-preview__head">' +
            '<div><p class="core-eyebrow">Pratinjau Audit Migrasi</p><h3>' + esc(pr.name || p.fileName) + "</h3></div>" +
            '<button type="button" class="btn btn--sm" data-mig-act="clear"' + (st.busy ? " disabled" : "") + ">Batal / Tutup</button>" +
          "</div>";

        if (!p.anyFound) {
          h += '<p class="form-msg form-msg--bad">Tidak ditemukan lembar migrasi yang dikenali (Proyek, Harga_Bahan, AHSP_RAB, AHSP_RAP, RAB_RAP, Spesifikasi_Teknik, Drawing_List). Pastikan berkas memakai format template resmi.</p>';
        } else {
          // Ringkasan KPI Audit
          h += '<div class="mig-kpis">' +
            '<div class="mig-kpi"><span>Total RAB</span><strong>' + esc(rp(p.rab.totalRab)) + "</strong><small>" + nf(p.rab.items.length) + " item pekerjaan</small></div>" +
            '<div class="mig-kpi"><span>Total RAP</span><strong>' + esc(rp(p.rab.totalRap)) + "</strong><small>" + (Math.abs(margin) < 1 ? "RAB = RAP (Margin 0%)" : "Margin " + rp(margin)) + "</small></div>" +
            '<div class="mig-kpi"><span>Sinkronisasi AHSP</span><strong>' + (sync ? (sync.matched + " / " + p.rab.items.length) : "—") + "</strong><small>" + (sync ? (sync.mismatched === 0 && sync.unlinked === 0 ? "100% HSP = HS RAB/RAP" : (sync.mismatched + " selisih · " + sync.unlinked + " tanpa AHSP")) : "Tanpa RAB") + "</small></div>" +
            '<div class="mig-kpi"><span>Jadwal &amp; Kurva S</span><strong>' + (p.rab.nWeeks ? p.rab.nWeeks + " Minggu" : "—") + "</strong><small>" + (p.rab.scheduled ? p.rab.scheduled + "/" + p.rab.items.length + " item terjadwal" : "Belum ada jadwal") + "</small></div>" +
          "</div>";

          if (p.rab.anomalies.length) {
            h += '<p class="form-msg form-msg--bad" style="margin:10px 0">' + esc(p.rab.anomalies.slice(0, 3).join(" · ")) + "</p>";
          }

          // Pilihan Tujuan Proyek
          var defMode = (canNewProj && p.found.proyek) ? "new" : (projs.length ? "existing" : "new");
          h += '<div class="mig-opts">' +
            '<div class="mig-opt-col">' +
              '<h4>1. Tujuan Proyek</h4>' +
              (canNewProj ? '<label class="mig-radio"><input type="radio" name="mig-target" value="new"' + (defMode === "new" ? " checked" : "") + '> <strong>Buat proyek baru otomatis</strong> (disarankan untuk proyek baru)</label>' : "") +
              (projs.length ? '<label class="mig-radio"><input type="radio" name="mig-target" value="existing"' + (defMode === "existing" ? " checked" : "") + '> <strong>Impor ke proyek yang sudah ada</strong> (mengganti data modul yang dicentang)</label>' : "") +
              '<div id="mig-new-fields" class="mig-subform"' + (defMode === "new" ? "" : " hidden") + ">" +
                '<label><span>Kode singkat</span><input type="text" id="mig-short" maxlength="8" value="' + esc(pr.short || "LEIS") + '"></label>' +
                '<label><span>Nama proyek</span><input type="text" id="mig-name" value="' + esc(pr.name || "") + '"></label>' +
                '<label><span>Kode proyek (opsional)</span><input type="text" id="mig-code" placeholder="Otomatis" value="' + esc(pr.code && !S.projects.get(pr.code) ? pr.code : "") + '"></label>' +
              "</div>" +
              '<div id="mig-ex-fields" class="mig-subform"' + (defMode === "existing" ? "" : " hidden") + ">" +
                '<label><span>Pilih proyek tujuan</span><select id="mig-existing">' +
                  projs.map(function (x) { return '<option value="' + esc(x.code) + '"' + (x.code === S.current() ? " selected" : "") + ">" + esc(x.code + " — " + x.name) + "</option>"; }).join("") +
                "</select></label>" +
              "</div>" +
            "</div>" +
            '<div class="mig-opt-col">' +
              '<h4>2. Modul yang Akan Diimpor</h4>' +
              '<div class="mig-checks">' +
                chk("mig-c-harga", p.found.harga, "Harga Dasar (DHSP): " + p.harga.data.bahan.length + " Bahan · " + p.harga.data.jasa.length + " Upah · " + p.harga.data.sewa.length + " Sewa") +
                chk("mig-c-ahsp-rab", p.found.ahspRab, "AHSP Mode RAB (PUPR): " + p.ahspRab.count + " analisa (" + p.ahspRab.comps + " komponen)") +
                chk("mig-c-ahsp-rap", p.found.ahspRap, "AHSP Mode RAP (DOING): " + p.ahspRap.count + " analisa (" + p.ahspRap.comps + " komponen)") +
                chk("mig-c-rab", p.found.rab, "RAB, RAP & Jadwal Kurva S: " + p.rab.items.length + " item · " + p.rab.tree.length + " kategori · " + (p.rab.nSubs || 0) + " sub kategori · " + (p.rab.nGroups || 0) + " kelompok") +
                chk("mig-c-spek", p.found.spektek, "Spesifikasi Teknik: " + p.spektek.count + " baris material & catatan") +
                chk("mig-c-gbr", p.found.drawings, "Register Gambar (GBR): " + p.drawings.length + " lembar gambar kerja") +
              "</div>" +
            "</div>" +
          "</div>";

          if (st.busy || st.done) {
            h += '<div class="mig-prog">' +
              '<div class="mig-prog__bar"><span style="width:' + st.progPct + '%"></span></div>' +
              '<p class="small" style="margin:6px 0 0"><strong>' + st.progPct + '%</strong> — ' + esc(st.progText) + "</p>" +
            "</div>";
          }

          if (st.done) {
            var d = st.done;
            h += '<div class="mig-done">' +
              '<p><strong>Migrasi berhasil dieksekusi ke proyek ' + esc(d.code) + '!</strong> Seluruh data sudah tersimpan di server database dan siap dipakai operasional.</p>' +
              '<div class="btn-row" style="margin-top:8px">' +
                '<a class="btn btn--sm btn--primary" href="../proyek/dashboard/">Dashboard Proyek</a>' +
                '<a class="btn btn--sm" href="../perencanaan/rab/">Buka RAB</a>' +
                '<a class="btn btn--sm" href="../perencanaan/rap/">Buka RAP</a>' +
                '<a class="btn btn--sm" href="../perencanaan/ahsp/">Buka AHSP</a>' +
                '<a class="btn btn--sm" href="../perencanaan/spesifikasi/">Spesifikasi Teknik</a>' +
                '<a class="btn btn--sm" href="../perencanaan/jadwal/">Jadwal &amp; Kurva S</a>' +
                '<a class="btn btn--sm" href="../perencanaan/teknik/">Register Gambar</a>' +
              "</div>" +
            "</div>";
          } else {
            h += '<div class="mig-actions">' +
              '<button type="button" class="btn btn--primary" data-mig-act="run"' + (st.busy ? " disabled" : "") + '>' + (st.busy ? "Mengeksekusi migrasi…" : "Eksekusi Migrasi ke Portal") + "</button>" +
              '<span class="muted small">Data ditulis lewat API resmi portal &amp; langsung disinkronkan ke SQLite.</span>' +
            "</div>";
          }
        }
        h += "</div>";
      }

      host.innerHTML = h;
    }

    function chk(id, avail, label) {
      return '<label class="mig-chk' + (avail ? "" : " is-off") + '"><input type="checkbox" id="' + id + '"' + (avail ? " checked" : " disabled") + "> " + esc(label) + "</label>";
    }

    host.addEventListener("change", function (e) {
      var t = e.target;
      if (t.id === "mig-file") {
        var file = t.files && t.files[0];
        if (!file) return;
        st.err = ""; st.done = null; st.pkg = null;
        if (!window.DAXlsx) { st.err = "Modul Excel belum termuat. Muat ulang halaman."; render(); return; }
        var fr = new FileReader();
        fr.onerror = function () { st.err = "Gagal membaca berkas."; render(); };
        fr.onload = function () {
          DAXlsx.read(fr.result).then(function (book) {
            st.pkg = analyzeWorkbook(book, file.name);
            render();
          }, function (err) {
            st.err = (err && err.message) || "Berkas Excel tidak dapat dibaca.";
            render();
          });
        };
        fr.readAsArrayBuffer(file);
        return;
      }
      if (t.name === "mig-target") {
        var nfEl = $("#mig-new-fields", host), efEl = $("#mig-ex-fields", host);
        if (nfEl) nfEl.hidden = t.value !== "new";
        if (efEl) efEl.hidden = t.value !== "existing";
      }
    });

    host.addEventListener("click", function (e) {
      var tplBtn = e.target.closest("[data-mig-tpl]");
      if (tplBtn) {
        downloadTemplate(tplBtn.getAttribute("data-mig-tpl"));
        return;
      }
      var actBtn = e.target.closest("[data-mig-act]");
      if (!actBtn) return;
      var act = actBtn.getAttribute("data-mig-act");
      if (act === "clear") {
        if (st.busy) return;
        st.pkg = null; st.err = ""; st.done = null;
        render();
        return;
      }
      if (act === "run") {
        if (st.busy || !st.pkg) return;
        var tgtRadio = host.querySelector('input[name="mig-target"]:checked');
        var targetMode = tgtRadio ? tgtRadio.value : "existing";
        var opts = {
          targetMode: targetMode,
          newShort: ($("#mig-short", host) || {}).value || "",
          newName: ($("#mig-name", host) || {}).value || "",
          newCode: ($("#mig-code", host) || {}).value || "",
          existingCode: ($("#mig-existing", host) || {}).value || "",
          incHarga: !!($("#mig-c-harga", host) && $("#mig-c-harga", host).checked),
          incAhspRab: !!($("#mig-c-ahsp-rab", host) && $("#mig-c-ahsp-rab", host).checked),
          incAhspRap: !!($("#mig-c-ahsp-rap", host) && $("#mig-c-ahsp-rap", host).checked),
          incRab: !!($("#mig-c-rab", host) && $("#mig-c-rab", host).checked),
          incSpek: !!($("#mig-c-spek", host) && $("#mig-c-spek", host).checked),
          incGbr: !!($("#mig-c-gbr", host) && $("#mig-c-gbr", host).checked)
        };
        if (targetMode === "new" && !opts.newName.trim()) {
          st.err = "Nama proyek baru wajib diisi."; render(); return;
        }
        if (targetMode === "existing" && !opts.existingCode) {
          st.err = "Pilih proyek tujuan terlebih dahulu."; render(); return;
        }
        st.busy = true; st.err = ""; st.progPct = 2; st.progText = "Memulai migrasi…";
        render();
        executeMigration(st.pkg, opts, function (pct, text) {
          st.progPct = pct; st.progText = text;
          var bar = $(".mig-prog__bar span", host);
          var lbl = $(".mig-prog p", host);
          if (bar) bar.style.width = pct + "%";
          if (lbl) lbl.innerHTML = "<strong>" + pct + "%</strong> — " + esc(text);
        }).then(function (summary) {
          st.busy = false; st.done = summary; st.progPct = 100; st.progText = "Migrasi selesai & tersinkron penuh ke server!";
          toast("Migrasi selesai! Proyek " + summary.code + " siap digunakan.", "ok", { ms: 4500 });
          render();
        }, function (err) {
          st.busy = false; st.err = (err && err.message) || "Terjadi kendala saat migrasi.";
          toast(st.err, "bad");
          render();
        });
      }
    });

    S.ready().then(render);
  }

  window.DAMigrasi = {
    downloadTemplate: downloadTemplate,
    fullTemplateSheets: fullTemplateSheets,
    analyzeWorkbook: analyzeWorkbook
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initHub);
  else initHub();
})();
