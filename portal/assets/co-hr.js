/* =========================================================
   do/ing architecture — HR perusahaan (karyawan kantor, bukan pekerja proyek)
   Skema DAForms (semua lingkup global, disimpan di proyek "_global"):
     KAR   Karyawan perusahaan            (tanpa alur persetujuan)
     ABK   Rekap absensi bulanan karyawan (alur: draf → disetujui)
     CUTI  Permohonan cuti                (alur: draf → diajukan → diperiksa → disetujui)
     GAJI  Penggajian bulanan             (alur: draf → disetujui → dibayar)
   + panel ringkasan [data-cohr="ringkasan"].
   Angka sensitif (gaji, NPWP, BPJS, rekening) hanya tampil untuk tingkat Head ke atas atau divisi HR / Finance.
   Tarif BPJS dan PPh 21 TIDAK ditetapkan di sini: semuanya isian yang bisa diubah.
   GAJI.data: { periode "YYYY-MM", rows[{karyawan,gaji,tunjangan,potongan,bpjsPerusahaan,bpjs,pph21,bersih}],
                total (biaya bruto perusahaan = gaji + tunjangan + BPJS perusahaan), totalBersih, totalPph21, totalBpjs, ... }
   ========================================================= */
(function () {
  "use strict";
  var S = window.DAStore, DF = window.DAForms;
  if (!S || !DF) return;
  var F = S.fmt, esc = F.esc;
  var MOUNTS = {};

  /* ---------- util ---------- */
  function num(x) { return +x || 0; }
  function round(x) { return Math.round(+x || 0); }
  function today() { return S.today(); }
  function pad(n) { return String(n).padStart(2, "0"); }
  function badge(kind, text) { return '<span class="badge badge--' + kind + '">' + esc(text) + "</span>"; }
  function sum(arr, f) { return (arr || []).reduce(function (a, r) { return a + num(f ? f(r) : r); }, 0); }
  function norm(s) { return String(s || "").trim().toLowerCase(); }
  var BLN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
  function monthLabel(k) { var p = String(k || "").split("-"); return p.length === 2 && BLN[+p[1] - 1] ? BLN[+p[1] - 1] + " " + p[0] : String(k || ""); }
  function monthOptions() {
    var t = new Date(), out = [];
    for (var i = -14; i <= 2; i++) { var d = new Date(t.getFullYear(), t.getMonth() + i, 1), k = d.getFullYear() + "-" + pad(d.getMonth() + 1); out.push({ value: k, label: monthLabel(k) }); }
    return out.reverse();
  }
  function curMonth() { return today().slice(0, 7); }
  function later(type) { setTimeout(function () { var m = MOUNTS[type]; if (m && m.doc) { m.save(true); m.edit(m.doc); } }, 0); }
  /* hari kerja Senin–Jumat dalam rentang tanggal (tanpa kalender libur nasional) */
  function weekdays(a, b) {
    if (!a || !b) return 0;
    var d = new Date(a + "T00:00:00"), e = new Date(b + "T00:00:00"), n = 0, guard = 0;
    while (d <= e && guard++ < 800) { var w = d.getDay(); if (w !== 0 && w !== 6) n++; d.setDate(d.getDate() + 1); }
    return n;
  }
  function monthRange(k) { var p = k.split("-"), y = +p[0], m = +p[1]; return [k + "-01", k + "-" + pad(new Date(y, m, 0).getDate())]; }
  function overlapDays(a, b, ra, rb) { var s = a > ra ? a : ra, e = b < rb ? b : rb; return s <= e ? weekdays(s, e) : 0; }
  /* Sama persis dengan da_user_can_payroll (api/db.php): CEO, divisi HR / Finance (termasuk lintas divisi), atau peran kustom berwewenang payroll_view. */
  function canSens() {
    var s = S.session() || {};
    if (S.atLeast && S.atLeast("CEO")) return true;
    var t = String(s.tier || "").trim().toLowerCase();
    if (/^(ceo|direktur|director)$/.test(t)) return true;
    if (Array.isArray(s.authorities) && s.authorities.indexOf("payroll_view") >= 0 && s.isCustomRole) return true;
    var divs = (window.DAPortal && DAPortal.userDivisions) ? DAPortal.userDivisions(s) : (Array.isArray(s.divisions) && s.divisions.length ? s.divisions : [s.division || ""]);
    return divs.some(function (d) { return /^(hr|finance)$/i.test(String(d || "").trim()); });
  }
  function kv(rows) {
    rows = rows.filter(function (r) { return r[1] !== "" && r[1] != null; });
    return rows.length ? '<table class="report__kv">' + rows.map(function (r) { return "<tr><th>" + esc(r[0]) + "</th><td>:</td><td>" + esc(r[1]) + "</td></tr>"; }).join("") + "</table>" : "";
  }
  function rtable(cols, rows, foot, title) {
    var h = (title ? "<h3>" + esc(title) + "</h3>" : "") + '<div class="rtable-wrap"><table class="rtable"><thead><tr>' +
      cols.map(function (c) { return "<th" + (c.w ? ' style="width:' + c.w + '"' : "") + ">" + esc(c.l) + "</th>"; }).join("") +
      '</tr><tr class="colno">' + cols.map(function (_, i) { return "<th>[" + (i + 1) + "]</th>"; }).join("") + "</tr></thead><tbody>";
    rows.forEach(function (r) { h += "<tr>" + r.map(function (v, i) { return "<td" + (cols[i].c ? ' class="' + cols[i].c + '"' : "") + ">" + v + "</td>"; }).join("") + "</tr>"; });
    if (!rows.length) h += '<tr><td colspan="' + cols.length + '" class="ctr">—</td></tr>';
    h += "</tbody>";
    if (foot && foot.length) h += "<tfoot>" + foot.map(function (f) { return "<tr>" + f.map(function (cell) { return "<td" + (cell.s ? ' colspan="' + cell.s + '"' : "") + (cell.c ? ' class="' + cell.c + '"' : "") + ">" + (cell.h || "") + "</td>"; }).join("") + "</tr>"; }).join("") + "</tfoot>";
    return h + "</table></div>";
  }
  function ptable(headers, rows, foot, numCols) {
    numCols = numCols || [];
    var h = '<div class="table-wrap"><table class="table"><thead><tr>' + headers.map(function (t, i) { return "<th" + (numCols.indexOf(i) >= 0 ? ' class="num"' : "") + ">" + esc(t) + "</th>"; }).join("") + "</tr></thead><tbody>";
    rows.forEach(function (r) { h += "<tr>" + r.map(function (v, i) { return "<td" + (numCols.indexOf(i) >= 0 ? ' class="num"' : "") + ">" + v + "</td>"; }).join("") + "</tr>"; });
    if (!rows.length) h += '<tr><td colspan="' + headers.length + '" class="muted">Belum ada data.</td></tr>';
    h += "</tbody>";
    if (foot) h += "<tfoot><tr>" + foot.map(function (v, i) { return "<td" + (numCols.indexOf(i) >= 0 ? ' class="num"' : "") + ">" + v + "</td>"; }).join("") + "</tr></tfoot>";
    return h + "</table></div>";
  }

  /* ---------- data karyawan ---------- */
  var JABATAN_DEF = ["Principal Architect", "Director / CEO", "Head of Division", "Project Manager", "Site Manager", "Senior Architect", "Architect", "Junior Architect", "Interior Designer", "3D Visualizer", "BIM Modeler", "CAD Drafter", "Structural Engineer", "MEP Engineer", "QS / Estimator", "Site Engineer", "Pelaksana Lapangan", "Quality Control (QC)", "HSE / K3 Officer", "Procurement / Purchasing", "Logistik Proyek", "Finance & Accounting", "HR & GA", "Admin Proyek", "Marketing & Business Development", "Legal & Perizinan"];
  var DIVISI_DEF = ["Desain", "Konstruksi", "Finance", "HR", "Administrasi", "Arsitektur", "Interior", "Struktur & MEP", "QS / Estimator", "Procurement / Logistik", "Project Management", "Marketing & BD", "Legal & Perizinan", "IT & Sistem", "Manajemen"];
  function jabatanOptions() {
    var src = (window.DAPortal && DAPortal.jobRoles) ? DAPortal.jobRoles() : JABATAN_DEF.slice();
    if (src.indexOf("Lainnya") < 0) src = src.concat(["Lainnya"]);
    return src;
  }
  function divisiOptions() {
    var src = (window.DAPortal && DAPortal.divisions) ? DAPortal.divisions() : DIVISI_DEF.slice();
    if (src.indexOf("Manajemen") < 0) src = src.concat(["Manajemen"]);
    return src;
  }
  var KEPEG = ["Tetap", "PKWT", "Freelance", "Magang"];
  function karAll() { return S.docs.list({ type: "KAR", scope: "global" }); }
  function karAktif() { return karAll().filter(function (d) { return (d.data.status || "Aktif") === "Aktif"; }); }
  function karNames() { return karAktif().map(function (d) { return d.data.nama; }).filter(Boolean); }
  function jabatanOf(d) { var x = d.data; return x.jabatan === "Lainnya" && x.jabatanLain ? x.jabatanLain : (x.jabatan || ""); }
  function karByName(n) { return karAll().filter(function (d) { return norm(d.data.nama) === norm(n); })[0] || null; }
  function sens(d) { return canSens(); }

  DF.define({
    type: "KAR", title: "Karyawan Perusahaan", tabLabel: "Karyawan perusahaan", reportTitle: "DATA KARYAWAN", scope: "global", page: "perusahaan/hr/karyawan/", no: "KAR-{nnn}",
    workflow: false, create: "Staff", sign: [["Dicatat oleh", "HR"]],
    intro: "Karyawan kantor do/ing architecture. Gaji, NPWP, BPJS, dan rekening hanya terlihat oleh Head ke atas serta divisi HR dan Finance. Pekerja proyek ada di HR proyek.", newLabel: "Tambah karyawan",
    list: [
      { label: "Nama", get: function (d) { return esc(d.data.nama); } },
      { label: "Jabatan", get: function (d) { return esc(jabatanOf(d)); } },
      { label: "Divisi", get: function (d) { return esc(d.data.divisi || ""); } },
      { label: "Kepegawaian", get: function (d) { return esc(d.data.kepegawaian || ""); } },
      { label: "Status", get: function (d) { var s = d.data.status || "Aktif"; return badge(s === "Aktif" ? "ok" : s === "Cuti" ? "warn" : "neutral", s); } }
    ],
    summary: function (d) { return (d.data.nama || "") + " · " + jabatanOf(d); },
    meta: function (d) { return [["NAMA", d.data.nama || ""], ["JABATAN", jabatanOf(d)], ["DIVISI", d.data.divisi || ""]]; },
    fields: [
      { type: "section", label: "Data pokok" },
      { key: "nama", label: "Nama lengkap", type: "text", required: true },
      { key: "jabatan", label: "Jabatan", type: "select", required: true, options: jabatanOptions },
      { key: "jabatanLain", label: "Nama jabatan", type: "text", show: function (d) { return d.data.jabatan === "Lainnya"; } },
      { key: "divisi", label: "Divisi", type: "select", required: true, options: divisiOptions },
      { key: "kepegawaian", label: "Status kepegawaian", type: "select", required: true, options: KEPEG, default: "Tetap" },
      { key: "tglMasuk", label: "Tanggal masuk", type: "date" },
      { key: "status", label: "Status", type: "select", options: ["Aktif", "Cuti", "Keluar"], default: "Aktif" },
      { key: "akun", label: "Akun portal (opsional)", type: "user", empty: "— tidak ada —", help: "Menautkan karyawan ke akun login portal." },
      { type: "section", label: "Kontak" },
      { key: "telp", label: "Telepon / WhatsApp", type: "text" },
      { key: "email", label: "Email", type: "text" },
      { key: "daruratNama", label: "Kontak darurat: nama", type: "text" },
      { key: "daruratHub", label: "Hubungan", type: "text" },
      { key: "daruratTelp", label: "Kontak darurat: telepon", type: "text" },
      { type: "section", label: "Penggajian (rahasia)", show: sens },
      { key: "gajiPokok", label: "Gaji pokok / bulan", type: "money", show: sens },
      { key: "tunjangan", label: "Tunjangan tetap / bulan", type: "money", show: sens },
      { key: "npwp", label: "NPWP", type: "text", show: sens },
      { key: "ptkp", label: "Status PTKP", type: "text", placeholder: "mis. TK/0, K/1", show: sens },
      { key: "bpjsTk", label: "No. BPJS Ketenagakerjaan", type: "text", show: sens },
      { key: "bpjsKes", label: "No. BPJS Kesehatan", type: "text", show: sens },
      { key: "bank", label: "Bank", type: "text", show: sens },
      { key: "rekening", label: "No. rekening", type: "text", show: sens }
    ],
    compute: function (d) { var x = d.data; if (!x.status) x.status = "Aktif"; if (!x.kepegawaian) x.kepegawaian = "Tetap"; },
    report: function (d) {
      var x = d.data, rows = [["Nama", x.nama], ["Jabatan", jabatanOf(d)], ["Divisi", x.divisi], ["Status kepegawaian", x.kepegawaian], ["Tanggal masuk", F.date(x.tglMasuk)], ["Status", x.status],
        ["Telepon", x.telp], ["Email", x.email], ["Kontak darurat", [x.daruratNama, x.daruratHub && "(" + x.daruratHub + ")", x.daruratTelp].filter(Boolean).join(" ")]];
      if (canSens()) rows = rows.concat([["Gaji pokok", x.gajiPokok ? F.rp(x.gajiPokok) : ""], ["Tunjangan tetap", x.tunjangan ? F.rp(x.tunjangan) : ""], ["NPWP", x.npwp], ["Status PTKP", x.ptkp],
        ["BPJS Ketenagakerjaan", x.bpjsTk], ["BPJS Kesehatan", x.bpjsKes], ["Rekening", [x.bank, x.rekening].filter(Boolean).join(" ")]]);
      return kv(rows);
    }
  });

  /* ---------- CUTI ---------- */
  var JENIS_CUTI = ["Cuti tahunan", "Cuti sakit", "Cuti melahirkan", "Izin khusus", "Cuti di luar tanggungan"];
  function cutiDays(name, periode) {
    var r = monthRange(periode), n = 0;
    S.docs.list({ type: "CUTI", scope: "global", status: "disetujui" }).forEach(function (d) {
      if (norm(d.data.karyawan) === norm(name)) n += overlapDays(d.data.mulai, d.data.selesai, r[0], r[1]);
    });
    return n;
  }
  DF.define({
    type: "CUTI", title: "Permohonan Cuti", tabLabel: "Cuti", reportTitle: "FORMULIR PERMOHONAN CUTI", scope: "global", page: "perusahaan/hr/absensi/", no: "CUTI-{YY}-{nnn}",
    orientation: "portrait", create: "Staff", approve: { check: "Team Leader", approve: "Head" },
    sign: [["Pemohon", "Karyawan"], ["Diperiksa oleh", "Atasan langsung"], ["Disetujui oleh", "Head / HR"]],
    intro: "Ajukan cuti, lalu atasan memeriksa dan Head menyetujui. Cuti yang disetujui masuk otomatis ke rekap absensi bulanan.", newLabel: "Ajukan cuti",
    list: [
      { label: "Karyawan", get: function (d) { return esc(d.data.karyawan || ""); } },
      { label: "Jenis", get: function (d) { return esc(d.data.jenis || ""); } },
      { label: "Tanggal", get: function (d) { return F.dateShort(d.data.mulai) + " – " + F.dateShort(d.data.selesai); } },
      { label: "Hari", num: true, get: function (d) { return String(num(d.data.hari)); } }
    ],
    summary: function (d) { return (d.data.karyawan || "") + " · " + (d.data.jenis || "") + " · " + num(d.data.hari) + " hari"; },
    meta: function (d) { return [["KARYAWAN", d.data.karyawan || ""], ["JENIS", d.data.jenis || ""], ["LAMA", num(d.data.hari) + " hari kerja"]]; },
    fields: [
      { key: "karyawan", label: "Karyawan", type: "text", required: true, list: karNames },
      { key: "jenis", label: "Jenis cuti", type: "select", required: true, options: JENIS_CUTI },
      { key: "mulai", label: "Mulai", type: "date", required: true },
      { key: "selesai", label: "Sampai", type: "date", required: true },
      { key: "hari", label: "Jumlah hari kerja", type: "number", help: "Dihitung Senin–Jumat; libur nasional tidak dikurangi otomatis. Boleh diubah." },
      { key: "alasan", label: "Alasan", type: "textarea" },
      { key: "pengganti", label: "Yang menggantikan (opsional)", type: "text", list: karNames },
      { key: "lampiran", label: "Lampiran (mis. surat dokter)", type: "files", accept: "image/*,application/pdf" }
    ],
    compute: function (d) {
      var x = d.data; if (!x.date) x.date = today();
      if (x.mulai && x.selesai && !x.hariManual) x.hari = weekdays(x.mulai, x.selesai);
    },
    onChange: function (d, p) { if (p === "hari") d.data.hariManual = true; if (p === "mulai" || p === "selesai") d.data.hariManual = false; },
    validate: function (d) { var x = d.data; return x.mulai && x.selesai && x.selesai < x.mulai ? ["tanggal selesai tidak boleh sebelum mulai"] : []; },
    report: function (d) {
      var x = d.data;
      return kv([["Nama karyawan", x.karyawan], ["Jenis cuti", x.jenis], ["Mulai", F.date(x.mulai)], ["Sampai", F.date(x.selesai)], ["Jumlah hari kerja", num(x.hari) + " hari"], ["Pengganti", x.pengganti]]) +
        (x.alasan ? '<div class="report__text"><strong>Alasan</strong><p>' + esc(x.alasan).replace(/\n/g, "<br>") + "</p></div>" : "");
    }
  });

  /* ---------- ABK: rekap absensi bulanan ---------- */
  function abkRows(periode, hariKerja) {
    return karAktif().map(function (k) {
      var c = cutiDays(k.data.nama, periode);
      return { karyawan: k.data.nama, hadir: Math.max(0, num(hariKerja) - c), sakit: 0, izin: 0, cuti: c, alpha: 0, telat: 0, lembur: 0 };
    });
  }
  DF.define({
    type: "ABK", title: "Absensi Bulanan Karyawan", tabLabel: "Absensi bulanan", reportTitle: "REKAP ABSENSI KARYAWAN", scope: "global", page: "perusahaan/hr/absensi/", no: "ABK-{YY}{MM}-{nn}",
    orientation: "landscape", create: "Staff", approve: { check: "Team Leader", approve: "Head" },
    sign: [["Dibuat oleh", "HR / Administrasi"], ["Diperiksa oleh", "Team Leader"], ["Disetujui oleh", "Head"]],
    intro: "Ringkasan kehadiran per karyawan tiap bulan. Hari cuti terisi dari cuti yang sudah disetujui; angka lain diisi manual.", newLabel: "Buat rekap bulan ini",
    list: [
      { label: "Periode", get: function (d) { return esc(monthLabel(d.data.periode)); } },
      { label: "Karyawan", num: true, get: function (d) { return String((d.data.rows || []).length); } },
      { label: "Hari kerja", num: true, get: function (d) { return String(num(d.data.hariKerja)); } }
    ],
    summary: function (d) { return monthLabel(d.data.periode) + " · " + (d.data.rows || []).length + " karyawan"; },
    meta: function (d) { return [["PERIODE", monthLabel(d.data.periode)], ["HARI KERJA", String(num(d.data.hariKerja))]]; },
    fields: [
      { key: "periode", label: "Periode", type: "select", required: true, options: monthOptions, default: curMonth() },
      { key: "hariKerja", label: "Hari kerja efektif bulan ini", type: "number", help: "Terisi Senin–Jumat tanpa pengurangan libur nasional; ubah sesuai kalender kantor." },
      { key: "rows", label: "Rekap per karyawan", type: "table", totals: ["hadir", "sakit", "izin", "cuti", "alpha", "telat", "lembur"], seedLabel: "Isi dari karyawan aktif", addLabel: "Tambah karyawan",
        seed: function (d) { return abkRows(d.data.periode, d.data.hariKerja); },
        columns: [
          { key: "karyawan", label: "Karyawan", type: "text", width: "24%", list: karNames },
          { key: "hadir", label: "Hadir", type: "number" }, { key: "sakit", label: "Sakit", type: "number" }, { key: "izin", label: "Izin", type: "number" },
          { key: "cuti", label: "Cuti", type: "number" }, { key: "alpha", label: "Alpa", type: "number" }, { key: "telat", label: "Terlambat (kali)", type: "number" },
          { key: "lembur", label: "Lembur (jam)", type: "number" }
        ] },
      { key: "catatan", label: "Catatan", type: "textarea" }
    ],
    compute: function (d) {
      var x = d.data; if (!x.date) x.date = today(); if (!x.periode) x.periode = curMonth();
      if (!x.hariKerja && x.periode) { var r = monthRange(x.periode); x.hariKerja = weekdays(r[0], r[1]); }
    },
    onChange: function (d, p) {
      var x = d.data;
      if (p === "periode") { var r = monthRange(x.periode); x.hariKerja = weekdays(r[0], r[1]); if (!(x.rows || []).length) { x.rows = abkRows(x.periode, x.hariKerja); later("ABK"); } }
    },
    afterRender: function (el, d, c, m) { MOUNTS.ABK = m; },
    validate: function (d) { return (d.data.rows || []).length ? [] : ["rekap per karyawan"]; },
    report: function (d) {
      var x = d.data, T = function (k) { return sum(x.rows, function (r) { return r[k]; }); };
      var cols = [{ l: "No", w: "4%", c: "ctr" }, { l: "Karyawan" }, { l: "Hadir", c: "num" }, { l: "Sakit", c: "num" }, { l: "Izin", c: "num" }, { l: "Cuti", c: "num" }, { l: "Alpa", c: "num" }, { l: "Terlambat", c: "num" }, { l: "Lembur (jam)", c: "num" }];
      var rows = (x.rows || []).map(function (r, i) { return [String(i + 1), esc(r.karyawan), F.num(r.hadir), F.num(r.sakit), F.num(r.izin), F.num(r.cuti), F.num(r.alpha), F.num(r.telat), F.num(r.lembur)]; });
      var foot = [[{ s: 2, h: "TOTAL", c: "num" }].concat(["hadir", "sakit", "izin", "cuti", "alpha", "telat", "lembur"].map(function (k) { return { h: F.num(T(k)), c: "num" }; }))];
      return kv([["Periode", monthLabel(x.periode)], ["Hari kerja efektif", String(num(x.hariKerja))]]) + rtable(cols, rows, foot, "Rekap kehadiran");
    }
  });

  /* ---------- GAJI ---------- */
  function gajiRows(x) {
    var pk = num(x.bpjsKesKaryawan), pt = num(x.bpjsTkKaryawan), ek = num(x.bpjsKesPerusahaan), et = num(x.bpjsTkPerusahaan), pph = num(x.pphPct);
    return karAktif().filter(function (k) { return num(k.data.gajiPokok) > 0 || num(k.data.tunjangan) > 0; }).map(function (k) {
      var g = num(k.data.gajiPokok), t = num(k.data.tunjangan);
      return { karyawan: k.data.nama, gaji: g, tunjangan: t, potongan: 0, bpjsPerusahaan: round(g * (ek + et) / 100), bpjs: round(g * (pk + pt) / 100), pph21: round((g + t) * pph / 100), bersih: 0 };
    });
  }
  function gajiBersih(r) { return num(r.gaji) + num(r.tunjangan) - num(r.potongan) - num(r.bpjs) - num(r.pph21); }
  function gajiStatusBadge(d) { return d.status === "disetujui" ? badge("warn", "Belum dibayar") : d.status === "dibayar" ? badge("ok", "Dibayar") : ""; }
  DF.define({
    type: "GAJI", title: "Penggajian Bulanan", tabLabel: "Penggajian", reportTitle: "REKAP PENGGAJIAN KARYAWAN", scope: "global", page: "perusahaan/hr/gaji/", no: "GAJI-{YY}{MM}-{nn}",
    orientation: "landscape", create: "Head", approve: { check: "Head", approve: "Head" },
    sign: [["Dibuat oleh", "HR / Finance"], ["Diperiksa oleh", "Head"], ["Disetujui oleh", "Direktur"]],
    intro: "Daftar gaji per bulan dari karyawan aktif. Tarif BPJS dan PPh 21 diisi sendiri: periksa tarif berlaku sebelum disetujui. Setelah disetujui, tandai dibayar.", newLabel: "Buat penggajian",
    list: [
      { label: "Periode", get: function (d) { return esc(monthLabel(d.data.periode)); } },
      { label: "Karyawan", num: true, get: function (d) { return String((d.data.rows || []).length); } },
      { label: "Biaya perusahaan", num: true, get: function (d) { return F.rp(d.data.total); } },
      { label: "Dibayar", get: function (d) { return d.status === "dibayar" ? badge("ok", "Dibayar " + F.dateShort(d.data.tglBayar)) : d.status === "disetujui" ? badge("warn", "Belum dibayar") : '<span class="muted small">—</span>'; } }
    ],
    summary: function (d) { return monthLabel(d.data.periode) + " · " + F.rp(d.data.total); },
    meta: function (d) { return [["PERIODE", monthLabel(d.data.periode)], ["KARYAWAN", String((d.data.rows || []).length)], ["BIAYA PERUSAHAAN", F.rp(d.data.total)]]; },
    fields: [
      { key: "periode", label: "Periode gaji", type: "select", required: true, options: monthOptions, default: curMonth() },
      { key: "date", label: "Tanggal dokumen", type: "date" },
      { type: "section", label: "Tarif iuran (isi sendiri)", help: "Periksa tarif BPJS dan ketentuan PPh 21 yang berlaku. Tarif tidak ditetapkan oleh aplikasi; dasar hitung BPJS = gaji pokok. Setelah mengubah tarif, pakai tombol Hitung ulang." },
      { key: "bpjsKesPerusahaan", label: "BPJS Kesehatan ditanggung perusahaan (%)", type: "percent" },
      { key: "bpjsKesKaryawan", label: "BPJS Kesehatan dipotong dari karyawan (%)", type: "percent" },
      { key: "bpjsTkPerusahaan", label: "BPJS Ketenagakerjaan ditanggung perusahaan (%)", type: "percent" },
      { key: "bpjsTkKaryawan", label: "BPJS Ketenagakerjaan dipotong dari karyawan (%)", type: "percent" },
      { key: "pphPct", label: "Tarif PPh 21 efektif (%) — hanya untuk isi awal", type: "percent", help: "Opsional. PPh 21 tiap baris tetap bisa diubah manual sesuai hitungan pajak Anda." },
      { type: "section", label: "Gaji per karyawan" },
      { key: "rows", label: "Daftar gaji", type: "table", totals: ["gaji", "tunjangan", "potongan", "bpjsPerusahaan", "bpjs", "pph21", "bersih"], seedLabel: "Isi dari karyawan aktif", addLabel: "Tambah karyawan",
        seed: function (d) { return gajiRows(d.data); },
        columns: [
          { key: "karyawan", label: "Karyawan", type: "text", width: "18%", list: karNames },
          { key: "gaji", label: "Gaji pokok", type: "money" }, { key: "tunjangan", label: "Tunjangan", type: "money" },
          { key: "potongan", label: "Potongan lain (kasbon, dll.)", type: "money" },
          { key: "bpjsPerusahaan", label: "BPJS ditanggung perusahaan", type: "money" },
          { key: "bpjs", label: "BPJS dipotong dari karyawan", type: "money" },
          { key: "pph21", label: "PPh 21", type: "money" },
          { key: "bersih", label: "Diterima bersih", type: "computed", format: "money", calc: function (r) { return gajiBersih(r); } }
        ] },
      { key: "total", label: "Biaya perusahaan (gaji + tunjangan + BPJS perusahaan)", type: "computed", format: "money", print: false },
      { key: "totalBersih", label: "Total diterima bersih", type: "computed", format: "money", print: false },
      { key: "totalPph21", label: "Total PPh 21", type: "computed", format: "money", print: false },
      { key: "totalBpjs", label: "Total BPJS (perusahaan + karyawan)", type: "computed", format: "money", print: false },
      { key: "tglBayar", label: "Tanggal dibayar", type: "date", show: function (d) { return d.status === "dibayar"; } },
      { key: "slipFor", label: "Cetak slip untuk", type: "select", empty: "Semua karyawan", print: false, options: function (c) { return []; }, help: "Pilih satu karyawan lalu Unduh PDF untuk satu slip. Kosong = semua slip menyusul rekap." },
      { key: "catatan", label: "Catatan", type: "textarea" }
    ],
    compute: function (d) {
      var x = d.data; if (!x.date) x.date = today(); if (!x.periode) x.periode = curMonth();
      var rows = x.rows || [];
      x.total = sum(rows, function (r) { return num(r.gaji) + num(r.tunjangan) + num(r.bpjsPerusahaan); });
      x.totalBersih = sum(rows, function (r) { return gajiBersih(r); });
      x.totalPph21 = sum(rows, function (r) { return r.pph21; });
      x.totalBpjs = sum(rows, function (r) { return num(r.bpjs) + num(r.bpjsPerusahaan); });
    },
    onChange: function (d, p) {
      if (p === "periode" && !(d.data.rows || []).length) { d.data.rows = gajiRows(d.data); if (d.data.rows.length) later("GAJI"); }
    },
    afterRender: function (el, d, c, m) {
      MOUNTS.GAJI = m;
      var sel = el.querySelector('[data-path="slipFor"]');
      if (sel && sel.tagName === "SELECT") {
        var cur = d.data.slipFor || "";
        sel.innerHTML = '<option value="">Semua karyawan</option>' + (d.data.rows || []).map(function (r) { return '<option value="' + esc(r.karyawan) + '"' + (r.karyawan === cur ? " selected" : "") + ">" + esc(r.karyawan) + "</option>"; }).join("");
      }
    },
    validate: function (d) {
      var m = [], rows = d.data.rows || [];
      if (!rows.length) m.push("daftar gaji");
      else if (rows.some(function (r) { return !r.karyawan; })) m.push("nama karyawan di setiap baris");
      return m;
    },
    actions: [
      { label: "Hitung ulang BPJS & PPh 21 dari tarif", show: function (d) { return d.status === "draf" || d.status === "dikembalikan"; },
        run: function (d, c, m) {
          var x = d.data, base = gajiRows(x), byName = {};
          base.forEach(function (r) { byName[norm(r.karyawan)] = r; });
          (x.rows || []).forEach(function (r) { var b = byName[norm(r.karyawan)]; if (b) { r.bpjsPerusahaan = b.bpjsPerusahaan; r.bpjs = b.bpjs; r.pph21 = b.pph21; } });
          if (m && m.save) { m.save(true); m.edit(d); }
        } },
      { label: "Tandai dibayar", show: function (d) { return d.status === "disetujui"; },
        run: function (d, c, m) {
          if (!S.atLeast("Head")) throw new Error("Hanya Head atau CEO yang bisa menandai dibayar.");
          d.data.tglBayar = today(); d.status = "dibayar";
          d.history = d.history || []; d.history.push({ t: S.now(), by: S.session().username, action: "Dibayar", note: "" });
          S.docs.save(d); if (m && m.edit) m.edit(d);
        } }
    ],
    report: function (d) {
      var x = d.data, rows = x.rows || [];
      var cols = [{ l: "No", w: "4%", c: "ctr" }, { l: "Karyawan" }, { l: "Gaji pokok (Rp)", c: "num" }, { l: "Tunjangan (Rp)", c: "num" }, { l: "Potongan lain (Rp)", c: "num" }, { l: "BPJS karyawan (Rp)", c: "num" }, { l: "PPh 21 (Rp)", c: "num" }, { l: "Diterima bersih (Rp)", c: "num" }, { l: "BPJS perusahaan (Rp)", c: "num" }];
      var tr = rows.map(function (r, i) { return [String(i + 1), esc(r.karyawan), F.num(r.gaji), F.num(r.tunjangan), F.num(r.potongan), F.num(r.bpjs), F.num(r.pph21), F.num(gajiBersih(r)), F.num(r.bpjsPerusahaan)]; });
      var T = function (f) { return F.num(sum(rows, f)); };
      var foot = [[{ s: 2, h: "TOTAL", c: "num" }, { h: T(function (r) { return r.gaji; }), c: "num" }, { h: T(function (r) { return r.tunjangan; }), c: "num" }, { h: T(function (r) { return r.potongan; }), c: "num" }, { h: T(function (r) { return r.bpjs; }), c: "num" },
        { h: T(function (r) { return r.pph21; }), c: "num" }, { h: F.num(x.totalBersih), c: "num" }, { h: T(function (r) { return r.bpjsPerusahaan; }), c: "num" }]];
      var one = x.slipFor ? rows.filter(function (r) { return r.karyawan === x.slipFor; }) : rows;
      var slips = one.map(function (r) {
        var k = karByName(r.karyawan), kd = (k && k.data) || {};
        return '<section class="slip"><h3>SLIP GAJI — ' + esc(monthLabel(x.periode)) + "</h3>" +
          kv([["Nama", r.karyawan], ["Jabatan", k ? jabatanOf(k) : ""], ["Divisi", kd.divisi], ["Status kepegawaian", kd.kepegawaian], ["Rekening", [kd.bank, kd.rekening].filter(Boolean).join(" ")]]) +
          rtable([{ l: "Penerimaan" }, { l: "Rp", c: "num", w: "25%" }, { l: "Potongan" }, { l: "Rp", c: "num", w: "25%" }], [
            ["Gaji pokok", F.num(r.gaji), "BPJS (bagian karyawan)", F.num(r.bpjs)],
            ["Tunjangan tetap", F.num(r.tunjangan), "PPh 21", F.num(r.pph21)],
            ["", "", "Potongan lain", F.num(r.potongan)]
          ], [[{ h: "Total penerimaan" }, { h: F.num(num(r.gaji) + num(r.tunjangan)), c: "num" }, { h: "Total potongan" }, { h: F.num(num(r.bpjs) + num(r.pph21) + num(r.potongan)), c: "num" }]]) +
          '<p class="slip__net"><strong>Diterima bersih: ' + esc(F.rp(gajiBersih(r))) + "</strong></p>" +
          '<p class="report__note">Slip ini rahasia dan hanya untuk yang bersangkutan.</p></section>';
      }).join("");
      return kv([["Periode", monthLabel(x.periode)], ["Tanggal dibayar", x.tglBayar ? F.date(x.tglBayar) : ""], ["Biaya perusahaan", F.rp(x.total)], ["Total PPh 21", F.rp(x.totalPph21)], ["Total BPJS", F.rp(x.totalBpjs)]]) +
        rtable(cols, tr, foot, "Rekap penggajian") +
        '<p class="report__note">Tarif BPJS dan PPh 21 diisi manual oleh penyusun; periksa tarif yang berlaku.</p>' + slips;
    }
  });

  /* ---------- panel ringkasan ---------- */
  var PANELS = {};
  function kpi(label, val, sub) { return '<section class="panel kpi"><span class="label">' + esc(label) + '</span><span class="value">' + val + '</span><span class="muted small">' + esc(sub || "") + "</span></section>"; }
  PANELS.ringkasan = function () {
    var all = karAll(), aktif = all.filter(function (d) { return (d.data.status || "Aktif") === "Aktif"; });
    var pending = S.docs.list({ type: "CUTI", scope: "global" }).filter(function (d) { return d.status === "diajukan" || d.status === "diperiksa"; });
    var byJab = {}, byDiv = {}, byKep = {};
    aktif.forEach(function (d) { var j = jabatanOf(d) || "—", v = d.data.divisi || "—", k = d.data.kepegawaian || "—"; byJab[j] = (byJab[j] || 0) + 1; byDiv[v] = (byDiv[v] || 0) + 1; byKep[k] = (byKep[k] || 0) + 1; });
    function tbl(map, head) { var ks = Object.keys(map).sort(function (a, b) { return map[b] - map[a]; }); return ptable([head, "Orang"], ks.map(function (k) { return [esc(k), String(map[k])]; }), null, [1]); }
    var h = '<div class="grid grid-4">' + kpi("Karyawan aktif", F.num(aktif.length), F.num(all.length) + " terdaftar") +
      kpi("Cuti menunggu", F.num(pending.length), "diajukan atau diperiksa") + kpi("Cuti", F.num(all.filter(function (d) { return d.data.status === "Cuti"; }).length), "karyawan berstatus cuti") +
      kpi("Tetap / PKWT", F.num((byKep.Tetap || 0) + (byKep.PKWT || 0)), "freelance / magang: " + F.num((byKep.Freelance || 0) + (byKep.Magang || 0))) + "</div>";
    if (!all.length) h += '<section class="panel"><p class="muted">Belum ada karyawan. Tambahkan di <a href="' + esc(S.href("KAR") || "#") + '">Karyawan perusahaan</a>.</p></section>';
    else h += '<div class="grid grid-2"><section class="panel"><h2>Per jabatan</h2>' + tbl(byJab, "Jabatan") + '</section><section class="panel"><h2>Per divisi</h2>' + tbl(byDiv, "Divisi") + "</section></div>";
    h += '<section class="panel"><h2>Cuti menunggu persetujuan</h2>' + (pending.length ? ptable(["Karyawan", "Jenis", "Tanggal", "Status"], pending.map(function (d) {
      return ['<a href="' + esc(S.href("CUTI", d.id) || "#") + '">' + esc(d.data.karyawan || d.no) + "</a>", esc(d.data.jenis || ""), esc(F.dateShort(d.data.mulai) + " – " + F.dateShort(d.data.selesai)), DF.statusBadge(d.status)];
    })) : '<p class="muted small">Tidak ada permohonan cuti yang menunggu.</p>') + "</section>";
    if (canSens()) {
      var by = {}, cnt = {};
      S.docs.list({ type: "GAJI", scope: "global" }).filter(function (d) { return d.status === "disetujui" || d.status === "dibayar"; }).forEach(function (d) { by[d.data.periode] = (by[d.data.periode] || 0) + num(d.data.total); cnt[d.data.periode] = 1; });
      var now = new Date(), ms = [];
      for (var i = 11; i >= 0; i--) { var dt = new Date(now.getFullYear(), now.getMonth() - i, 1); ms.push(dt.getFullYear() + "-" + pad(dt.getMonth() + 1)); }
      var max = Math.max.apply(null, ms.map(function (m) { return by[m] || 0; }).concat([1])), tot = sum(ms, function (m) { return by[m]; });
      h += '<section class="panel"><h2>Biaya gaji 12 bulan terakhir</h2>' + ptable(["Bulan", "Biaya perusahaan", ""], ms.map(function (m) {
        return [esc(monthLabel(m)), by[m] ? F.rp(by[m]) : '<span class="muted">—</span>', '<span class="co-bar"><span style="width:' + Math.round((by[m] || 0) / max * 100) + '%"></span></span>'];
      }), ["Total", F.rp(tot), ""], [1]) + '<p class="muted small">Hanya penggajian berstatus disetujui atau dibayar.</p></section>';
    } else h += '<section class="panel"><h2>Biaya gaji</h2><p class="muted small">Biaya gaji hanya terlihat oleh Head ke atas serta divisi HR dan Finance.</p></section>';
    return h;
  };
  function renderPanels() {
    document.querySelectorAll("[data-cohr]").forEach(function (el) {
      var fn = PANELS[el.getAttribute("data-cohr")]; if (!fn) return;
      try { el.innerHTML = fn(); } catch (e) { el.innerHTML = '<p class="muted small">Panel gagal dimuat: ' + esc(e.message) + "</p>"; console.error(e); }
    });
    vis();
  }
  function vis() { var editing = /^[A-Z]+:/.test(decodeURIComponent(location.hash.slice(1))); document.querySelectorAll("[data-cohr]").forEach(function (el) { el.hidden = editing; }); }
  window.addEventListener("hashchange", vis);

  /* halaman penggajian: tutup untuk yang tidak berhak */
  (function gate() {
    var el = document.querySelector('[data-forms="GAJI"]');
    if (el && !canSens()) {
      el.removeAttribute("data-forms");
      el.innerHTML = '<section class="panel"><p><strong>Penggajian bersifat rahasia.</strong></p><p class="muted small">Hanya Head ke atas serta divisi HR dan Finance yang dapat membuka halaman ini.</p></section>';
    }
  })();

  var tmr = null;
  function schedule() { clearTimeout(tmr); tmr = setTimeout(renderPanels, 150); }
  document.addEventListener("DOMContentLoaded", function () {
    S.ready().then(function () { setTimeout(renderPanels, 30); });
    S.on("docs", schedule);
  });
})();
