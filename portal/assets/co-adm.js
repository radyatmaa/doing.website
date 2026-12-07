/* =========================================================
   do/ing architecture — Administrasi perusahaan
   Skema DAForms (semua lingkup global, disimpan di proyek "_global"):
     SRP   Register surat masuk/keluar perusahaan (nomor otomatis, pola bisa diubah)
     LGP   Legalitas & izin usaha (badge masa berlaku)
     ASET  Aset tetap & inventaris (pratinjau penyusutan garis lurus; dibaca Finance)
     KNP   Kontrak & langganan perusahaan (badge jatuh tempo)
   + panel ringkasan [data-coadm="ringkasan"].
   ASET.data: nama, kategori, kode, tglPerolehan, nilai, umurBulan, residu, status (Aktif | Dijual | Dihapus), tglLepas, lokasi, pemegang, kondisi.
   ========================================================= */
(function () {
  "use strict";
  var S = window.DAStore, DF = window.DAForms;
  if (!S || !DF) return;
  var F = S.fmt, esc = F.esc;

  function num(x) { return +x || 0; }
  function round(x) { return Math.round(+x || 0); }
  function today() { return S.today(); }
  function badge(kind, text) { return '<span class="badge badge--' + kind + '">' + esc(text) + "</span>"; }
  function sum(arr, f) { return (arr || []).reduce(function (a, r) { return a + num(f ? f(r) : r); }, 0); }
  function diffDays(a, b) { return Math.round((new Date(b + "T00:00:00") - new Date(a + "T00:00:00")) / 864e5); }
  var ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
  function kv(rows) {
    rows = rows.filter(function (r) { return r[1] !== "" && r[1] != null; });
    return rows.length ? '<table class="report__kv">' + rows.map(function (r) { return "<tr><th>" + esc(r[0]) + "</th><td>:</td><td>" + esc(r[1]) + "</td></tr>"; }).join("") + "</table>" : "";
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
  /* badge masa berlaku: lewat = merah, <= batas hari = kuning, selain itu hijau */
  function expiry(date, limit) {
    if (!date) return { k: "neutral", t: "Tanpa batas waktu", days: null };
    var n = diffDays(today(), date);
    if (n < 0) return { k: "bad", t: "Lewat " + (-n) + " hari", days: n };
    if (n <= limit) return { k: "warn", t: n + " hari lagi", days: n };
    return { k: "ok", t: "Berlaku", days: n };
  }

  /* ---------- SRP: surat ---------- */
  var POLA_KELUAR = "{nnn}/DA/ADM/{RM}/{YYYY}", POLA_MASUK = "M-{nnn}/{YYYY}";
  function srpNomor(d) {
    var x = d.data, dt = x.date || today(), yr = dt.slice(0, 4), mo = +dt.slice(5, 7);
    var arah = x.arah || "Keluar", seq = d.seq || 0;
    var rank = S.docs.list({ type: "SRP", scope: "global" }).filter(function (o) {
      return o.id !== d.id && (o.data.arah || "Keluar") === arah && String(o.data.date || "").slice(0, 4) === yr && (o.seq || 0) < (seq || 1e9);
    }).length + 1;
    return (x.pola || (arah === "Masuk" ? POLA_MASUK : POLA_KELUAR))
      .replace("{nnn}", String(rank).padStart(3, "0")).replace("{nn}", String(rank).padStart(2, "0"))
      .replace("{RM}", ROMAN[mo - 1] || "").replace("{MM}", String(mo).padStart(2, "0")).replace("{YYYY}", yr).replace("{YY}", yr.slice(2));
  }
  var SRP_STATUS = { Keluar: ["Draf", "Terkirim", "Dibalas", "Arsip"], Masuk: ["Diterima", "Didisposisi", "Dibalas", "Arsip"] };
  DF.define({
    type: "SRP", title: "Surat Perusahaan", tabLabel: "Register surat", reportTitle: function (d) { return d.data.arah === "Masuk" ? "REGISTER SURAT MASUK" : "SURAT"; }, scope: "global", page: "perusahaan/administrasi/surat/", no: "SRP-{nnn}",
    orientation: "portrait", workflow: false, create: "Staff",
    sign: function (d) { return d.data.arah === "Masuk" ? "none" : [["Hormat kami", d.data.jabatan || "Direktur"]]; },
    intro: "Register surat masuk dan keluar kantor. Nomor terisi otomatis menurut pola yang bisa diubah; surat keluar siap cetak berkop.", newLabel: "Catat surat",
    list: [
      { label: "Nomor", get: function (d) { return esc(d.data.nomor || ""); } },
      { label: "Tanggal", get: function (d) { return F.dateShort(d.data.date); } },
      { label: "Arah", get: function (d) { return badge(d.data.arah === "Masuk" ? "info" : "neutral", d.data.arah || "Keluar"); } },
      { label: "Tujuan / pengirim", get: function (d) { return esc(d.data.pihak || ""); } },
      { label: "Perihal", get: function (d) { return esc(d.data.perihal || ""); } },
      { label: "Status", get: function (d) { var s = d.data.statusSurat || ""; return s ? badge(s === "Arsip" ? "neutral" : s === "Dibalas" || s === "Terkirim" ? "ok" : "warn", s) : ""; } }
    ],
    summary: function (d) { return (d.data.nomor || "") + " · " + (d.data.perihal || ""); },
    meta: function () { return []; },
    fields: [
      { key: "arah", label: "Arah surat", type: "select", required: true, options: ["Keluar", "Masuk"], default: "Keluar" },
      { key: "date", label: "Tanggal surat", type: "date", required: true },
      { key: "pola", label: "Pola nomor", type: "text", help: "Kode: {nnn} urutan per arah dan tahun, {RM} bulan romawi, {MM} bulan, {YYYY} tahun, {YY} dua digit tahun. Contoh hasil: 001/DA/ADM/XII/2026." },
      { key: "nomor", label: "Nomor surat", type: "text", help: "Terisi otomatis dari pola. Boleh diketik manual." },
      { key: "pihak", label: "Tujuan / pengirim", type: "text", required: true, help: "Keluar: tujuan surat. Masuk: pengirim." },
      { key: "nomorAsal", label: "Nomor surat dari pengirim", type: "text", show: function (d) { return d.data.arah === "Masuk"; } },
      { key: "perihal", label: "Perihal", type: "text", required: true },
      { key: "statusSurat", label: "Status", type: "select", options: function () { return SRP_STATUS.Keluar.concat(SRP_STATUS.Masuk.filter(function (v) { return SRP_STATUS.Keluar.indexOf(v) < 0; })); } },
      { key: "isi", label: "Isi surat / ringkasan", type: "textarea", rows: 8, help: "Surat keluar: pisahkan alinea dengan baris kosong." },
      { key: "jabatan", label: "Jabatan penandatangan", type: "text", default: "Direktur", show: function (d) { return d.data.arah !== "Masuk"; } },
      { key: "tembusan", label: "Tembusan", type: "text", show: function (d) { return d.data.arah !== "Masuk"; } },
      { key: "lampiran", label: "Lampiran / pindaian surat", type: "files", accept: "image/*,application/pdf,.doc,.docx,.xls,.xlsx" }
    ],
    compute: function (d) {
      var x = d.data; if (!x.date) x.date = today(); if (!x.arah) x.arah = "Keluar";
      if (!x.pola || x.pola === x.polaAuto) { x.pola = x.polaAuto = x.arah === "Masuk" ? POLA_MASUK : POLA_KELUAR; }
      var auto = srpNomor(d);
      if (!x.nomor || x.nomor === x.nomorAuto) { x.nomor = x.nomorAuto = auto; }
      if (!x.statusSurat) x.statusSurat = x.arah === "Masuk" ? "Diterima" : "Draf";
    },
    onChange: function (d, p) {
      if (p === "arah") { d.data.pola = ""; d.data.nomor = ""; d.data.statusSurat = ""; setTimeout(function () { var m = MOUNT; if (m && m.doc) { m.save(true); m.edit(m.doc); } }, 0); }
      if (p === "pola" || p === "date") { if (p === "pola") d.data.polaAuto = ""; d.data.nomor = d.data.nomorAuto === d.data.nomor ? "" : d.data.nomor; }
    },
    afterRender: function (el, d, c, m) { MOUNT = m; },
    report: function (d) {
      var x = d.data;
      if (x.arah === "Masuk") {
        return kv([["Nomor agenda", x.nomor], ["Tanggal surat", F.date(x.date)], ["Dari", x.pihak], ["Nomor dari pengirim", x.nomorAsal], ["Perihal", x.perihal], ["Status", x.statusSurat], ["Lampiran", (x.lampiran || []).map(function (m) { return m.name; }).join(", ")]]) +
          (x.isi ? '<div class="report__text"><strong>Ringkasan isi</strong><p>' + esc(x.isi).replace(/\n/g, "<br>") + "</p></div>" : "");
      }
      var n = (x.lampiran || []).length;
      var paras = String(x.isi || "").split(/\n\s*\n/).map(function (t) { return '<p class="srt-p">' + esc(t).replace(/\n/g, "<br>") + "</p>"; }).join("");
      return '<p class="srt-date">' + esc(F.date(x.date)) + "</p>" +
        '<div class="srt-meta"><div><span>Nomor</span>: ' + esc(x.nomor || "") + "</div><div><span>Lampiran</span>: " + (n ? n + " berkas" : "—") + "</div><div><span>Perihal</span>: <strong>" + esc(x.perihal || "") + "</strong></div></div>" +
        '<p class="srt-to">Kepada Yth.<br><strong>' + esc(x.pihak || "") + "</strong><br>di tempat</p>" + paras +
        (x.tembusan ? '<p class="report__note">Tembusan: ' + esc(x.tembusan) + "</p>" : "");
    }
  });
  var MOUNT = null;

  /* ---------- LGP: legalitas ---------- */
  var LGP_JENIS = ["Akta pendirian", "Akta perubahan", "SK Kemenkumham", "NIB / OSS", "NPWP badan", "SBU", "SKK tenaga ahli", "KTA asosiasi", "PKP", "Surat domisili", "TDP / izin lain", "Lainnya"];
  function lgpStatus(d) { return expiry(d.data.berlaku, 60); }
  DF.define({
    type: "LGP", title: "Legalitas & Izin Usaha", tabLabel: "Legalitas & izin usaha", reportTitle: "REGISTER LEGALITAS PERUSAHAAN", scope: "global", page: "perusahaan/administrasi/legal/", no: "LGP-{nnn}",
    workflow: false, create: "Staff", sign: [["Dicatat oleh", "Administrasi"]],
    intro: "Dokumen legalitas perusahaan beserta masa berlakunya. Kuning bila berakhir dalam 60 hari, merah bila sudah lewat.", newLabel: "Catat dokumen",
    list: [
      { label: "Jenis", get: function (d) { return esc(d.data.jenis || ""); } },
      { label: "Nomor", get: function (d) { return esc(d.data.nomor || "—"); } },
      { label: "Terbit", get: function (d) { return F.dateShort(d.data.terbit) || "—"; } },
      { label: "Berlaku s.d.", get: function (d) { return F.dateShort(d.data.berlaku) || "—"; } },
      { label: "Masa berlaku", get: function (d) { var s = lgpStatus(d); return badge(s.k, s.t); } }
    ],
    summary: function (d) { return (d.data.jenis || "") + " " + (d.data.nomor || ""); },
    meta: function (d) { return [["JENIS", d.data.jenis || ""], ["NOMOR", d.data.nomor || ""], ["BERLAKU S.D.", F.date(d.data.berlaku)]]; },
    fields: [
      { key: "jenis", label: "Jenis dokumen", type: "select", required: true, options: LGP_JENIS },
      { key: "nomor", label: "Nomor dokumen", type: "text" },
      { key: "atasNama", label: "Atas nama / tenaga ahli", type: "text", help: "Untuk SKK, isi nama tenaga ahli." },
      { key: "penerbit", label: "Penerbit", type: "text" },
      { key: "terbit", label: "Tanggal terbit", type: "date" },
      { key: "berlaku", label: "Berlaku sampai", type: "date", help: "Kosongkan bila tanpa batas waktu." },
      { key: "masa", label: "Masa berlaku", type: "computed", format: "text", print: false },
      { key: "file", label: "Berkas (PDF / foto)", type: "files", accept: "image/*,application/pdf" },
      { key: "catatan", label: "Catatan", type: "textarea" }
    ],
    compute: function (d) { d.data.masa = lgpStatus(d).t; },
    report: function (d) { var x = d.data; return kv([["Jenis", x.jenis], ["Nomor", x.nomor], ["Atas nama", x.atasNama], ["Penerbit", x.penerbit], ["Terbit", F.date(x.terbit)], ["Berlaku sampai", x.berlaku ? F.date(x.berlaku) : "Tanpa batas waktu"], ["Masa berlaku", lgpStatus(d).t], ["Catatan", x.catatan]]); }
  });

  /* ---------- ASET ---------- */
  var KAT_ASET = ["Peralatan kantor", "Komputer & IT", "Kendaraan", "Peralatan lapangan", "Perabot", "Renovasi kantor", "Lainnya"];
  /* Penyusutan garis lurus, konvensi buku besar (lapkeu.js): bulan m dibukukan di akhir bulan m, mulai bulan perolehan;
     bulan pelepasan dibukukan di tanggal pelepasan. Akumulasi = bulan yang tanggal bukunya ≤ onDate (bulan perolehan sebelum akhir bulan: 0). */
  function pad2(n) { return String(n).padStart(2, "0"); }
  function addMonthsYm(ym, n) { var y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1 + n; y += Math.floor(m / 12); m = ((m % 12) + 12) % 12; return y + "-" + pad2(m + 1); }
  function eomYm(ym) { return ym + "-" + pad2(new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).getUTCDate()); }
  function deprec(x, onDate) {
    var nilai = round(x.nilai), umur = Math.max(0, Math.round(num(x.umurBulan))), res = round(x.residu), t = /^\d{4}-\d{2}-\d{2}/.test(String(x.tglPerolehan || "")) ? String(x.tglPerolehan).slice(0, 10) : "";
    if (!t || !nilai || !umur) return { bulan: 0, perBulan: 0, akum: 0, buku: nilai, ok: false };
    var end = onDate || today();
    var lepas = (x.status || "Aktif") !== "Aktif" && /^\d{4}-\d{2}-\d{2}/.test(String(x.tglLepas || "")) ? String(x.tglLepas).slice(0, 10) : "";
    var base = Math.max(0, nilai - res), per = base / umur, ym0 = t.slice(0, 7), m = 0;
    for (var i = 0; i < umur; i++) {
      var ymi = addMonthsYm(ym0, i), dt = eomYm(ymi);
      if (lepas) { if (ymi > lepas.slice(0, 7)) break; if (dt > lepas) dt = lepas; }
      if (dt > end) break;
      m++;
    }
    var akum = m >= umur ? base : round(per * m);
    return { bulan: m, perBulan: round(per), akum: akum, buku: nilai - akum, ok: true };
  }
  DF.define({
    type: "ASET", title: "Aset & Inventaris", tabLabel: "Aset & inventaris", reportTitle: "KARTU ASET", scope: "global", page: "perusahaan/administrasi/aset/", no: "AST-{nnn}",
    workflow: false, create: "Staff", sign: [["Dicatat oleh", "Administrasi"], ["Diketahui oleh", "Finance"]],
    intro: "Aset tetap dan inventaris kantor. Nilai, umur manfaat, dan residu dibaca Finance untuk penyusutan garis lurus.", newLabel: "Tambah aset",
    list: [
      { label: "Kode", get: function (d) { return esc(d.data.kode || d.no); } },
      { label: "Aset", get: function (d) { return esc(d.data.nama || ""); } },
      { label: "Pemegang / lokasi", get: function (d) { return esc([d.data.pemegang, d.data.lokasi].filter(Boolean).join(" · ")); } },
      { label: "Kondisi", get: function (d) { var k = d.data.kondisi || ""; return k ? badge(k === "Baik" ? "ok" : k === "Rusak" ? "bad" : "warn", k) : ""; } },
      { label: "Nilai buku", num: true, get: function (d) { var p = deprec(d.data); return p.ok ? F.rp(p.buku) : "—"; } },
      { label: "Status", get: function (d) { var s = d.data.status || "Aktif"; return badge(s === "Aktif" ? "ok" : "neutral", s); } }
    ],
    summary: function (d) { return (d.data.kode || "") + " " + (d.data.nama || ""); },
    meta: function (d) { return [["KODE", d.data.kode || d.no], ["ASET", d.data.nama || ""], ["STATUS", d.data.status || "Aktif"]]; },
    fields: [
      { type: "section", label: "Identitas" },
      { key: "nama", label: "Nama aset", type: "text", required: true },
      { key: "kode", label: "Kode aset", type: "text", help: "Terisi otomatis dari nomor dokumen; boleh diubah (mis. label stiker)." },
      { key: "kategori", label: "Kategori", type: "select", required: true, options: KAT_ASET },
      { key: "noSeri", label: "No. seri / plat", type: "text" },
      { key: "lokasi", label: "Lokasi", type: "text" },
      { key: "pemegang", label: "Pemegang", type: "text", list: function () { return S.users().map(function (u) { return u.name; }); } },
      { key: "kondisi", label: "Kondisi", type: "select", options: ["Baik", "Cukup", "Rusak", "Dalam perbaikan"], default: "Baik" },
      { key: "status", label: "Status", type: "select", options: ["Aktif", "Dijual", "Dihapus"], default: "Aktif" },
      { key: "tglLepas", label: "Tanggal dijual / dihapus", type: "date", help: "Diisi bila status Dijual atau Dihapus. Penyusutan berhenti di tanggal ini." },
      { type: "section", label: "Perolehan & penyusutan", help: "Penyusutan garis lurus: (nilai − residu) ÷ umur bulan. Umur manfaat diisi menurut kebijakan perusahaan." },
      { key: "tglPerolehan", label: "Tanggal perolehan", type: "date" },
      { key: "nilai", label: "Nilai perolehan", type: "money" },
      { key: "umurBulan", label: "Umur manfaat (bulan)", type: "number" },
      { key: "residu", label: "Nilai residu", type: "money" },
      { key: "penyusutanBulan", label: "Penyusutan per bulan", type: "computed", format: "money", print: false },
      { key: "akumulasi", label: "Akumulasi penyusutan (s.d. hari ini)", type: "computed", format: "money", print: false },
      { key: "nilaiBuku", label: "Nilai buku (hari ini)", type: "computed", format: "money", print: false },
      { key: "foto", label: "Foto aset / nota", type: "files", accept: "image/*,application/pdf" },
      { key: "catatan", label: "Catatan", type: "textarea" }
    ],
    compute: function (d) {
      var x = d.data, p = deprec(x);
      if (!x.kode) x.kode = d.no || "";
      if (!x.kondisi) x.kondisi = "Baik"; if (!x.status) x.status = "Aktif";
      x.penyusutanBulan = p.perBulan; x.akumulasi = p.akum; x.nilaiBuku = p.buku;
    },
    report: function (d) {
      var x = d.data, p = deprec(x);
      return kv([["Kode", x.kode], ["Nama aset", x.nama], ["Kategori", x.kategori], ["No. seri / plat", x.noSeri], ["Lokasi", x.lokasi], ["Pemegang", x.pemegang], ["Kondisi", x.kondisi], ["Status", x.status],
        ["Tanggal perolehan", F.date(x.tglPerolehan)], ["Nilai perolehan", x.nilai ? F.rp(x.nilai) : ""], ["Umur manfaat", x.umurBulan ? x.umurBulan + " bulan" : ""], ["Nilai residu", x.residu ? F.rp(x.residu) : ""],
        ["Penyusutan / bulan", p.ok ? F.rp(p.perBulan) : ""], ["Akumulasi penyusutan", p.ok ? F.rp(p.akum) : ""], ["Nilai buku", p.ok ? F.rp(p.buku) : ""], ["Catatan", x.catatan]]);
    }
  });

  /* ---------- KNP: kontrak & langganan ---------- */
  var KNP_JENIS = ["Sewa kantor", "Langganan software", "Asuransi", "Vendor tetap", "Internet & utilitas", "Lainnya"];
  function knpStatus(d) {
    var x = d.data; if ((x.status || "Aktif") !== "Aktif") return { k: "neutral", t: x.status, days: null };
    return expiry(x.berakhir, num(x.pengingat) || 30);
  }
  DF.define({
    type: "KNP", title: "Kontrak & Langganan", tabLabel: "Kontrak & langganan", reportTitle: "REGISTER KONTRAK & LANGGANAN", scope: "global", page: "perusahaan/administrasi/kontrak/", no: "KNP-{nnn}",
    workflow: false, create: "Staff", sign: [["Dicatat oleh", "Administrasi"]],
    intro: "Kontrak dan langganan kantor: sewa, software, asuransi, vendor tetap. Pengingat muncul sebelum jatuh tempo.", newLabel: "Catat kontrak",
    list: [
      { label: "Jenis", get: function (d) { return esc(d.data.jenis || ""); } },
      { label: "Pihak", get: function (d) { return esc(d.data.pihak || ""); } },
      { label: "Nilai", num: true, get: function (d) { return d.data.nilai ? F.rp(d.data.nilai) + (d.data.siklus ? ' <span class="muted small">/ ' + esc(d.data.siklus.toLowerCase()) + "</span>" : "") : "—"; } },
      { label: "Berakhir", get: function (d) { return F.dateShort(d.data.berakhir) || "—"; } },
      { label: "Jatuh tempo", get: function (d) { var s = knpStatus(d); return badge(s.k, s.t) + (d.data.otomatis ? ' <span class="muted small">auto-perpanjang</span>' : ""); } }
    ],
    summary: function (d) { return (d.data.jenis || "") + " · " + (d.data.pihak || ""); },
    meta: function (d) { return [["JENIS", d.data.jenis || ""], ["PIHAK", d.data.pihak || ""], ["BERAKHIR", F.date(d.data.berakhir)]]; },
    fields: [
      { key: "jenis", label: "Jenis", type: "select", required: true, options: KNP_JENIS },
      { key: "pihak", label: "Pihak (pemberi sewa / vendor)", type: "text", required: true },
      { key: "nomor", label: "Nomor kontrak / langganan", type: "text" },
      { key: "ruang", label: "Objek / layanan", type: "text", placeholder: "mis. lantai 2 ruko, lisensi 5 pengguna" },
      { key: "nilai", label: "Nilai", type: "money" },
      { key: "siklus", label: "Siklus pembayaran", type: "select", empty: "— pilih —", options: ["Sekali", "Bulanan", "Triwulan", "Tahunan"] },
      { key: "mulai", label: "Mulai", type: "date" },
      { key: "berakhir", label: "Berakhir / jatuh tempo", type: "date" },
      { key: "otomatis", label: "Diperpanjang otomatis", type: "checkbox" },
      { key: "pengingat", label: "Ingatkan berapa hari sebelumnya", type: "number", default: 30 },
      { key: "status", label: "Status", type: "select", options: ["Aktif", "Berakhir", "Dihentikan"], default: "Aktif" },
      { key: "kontak", label: "Kontak pihak", type: "text" },
      { key: "file", label: "Berkas kontrak", type: "files", accept: "image/*,application/pdf,.doc,.docx" },
      { key: "catatan", label: "Catatan", type: "textarea" }
    ],
    compute: function (d) { if (!d.data.status) d.data.status = "Aktif"; if (d.data.pengingat == null || d.data.pengingat === "") d.data.pengingat = 30; },
    report: function (d) { var x = d.data; return kv([["Jenis", x.jenis], ["Pihak", x.pihak], ["Nomor", x.nomor], ["Objek / layanan", x.ruang], ["Nilai", x.nilai ? F.rp(x.nilai) + (x.siklus ? " / " + x.siklus.toLowerCase() : "") : ""],
      ["Mulai", F.date(x.mulai)], ["Berakhir", F.date(x.berakhir)], ["Perpanjang otomatis", x.otomatis ? "Ya" : "Tidak"], ["Status", x.status], ["Kontak", x.kontak], ["Catatan", x.catatan]]); }
  });

  /* ---------- ringkasan ---------- */
  function kpi(label, val, sub, cls) { return '<section class="panel kpi' + (cls ? " kpi--" + cls : "") + '"><span class="label">' + esc(label) + '</span><span class="value">' + val + '</span><span class="muted small">' + esc(sub || "") + "</span></section>"; }
  function lnk(type, d, t) { var u = S.href(type, d.id); return u ? '<a href="' + esc(u) + '">' + esc(t) + "</a>" : esc(t); }
  var PANELS = {};
  PANELS.ringkasan = function () {
    var lg = S.docs.list({ type: "LGP", scope: "global" }), kn = S.docs.list({ type: "KNP", scope: "global" }), as = S.docs.list({ type: "ASET", scope: "global" }), sr = S.docs.list({ type: "SRP", scope: "global" });
    var items = [];
    lg.forEach(function (d) { var s = lgpStatus(d); if (s.days !== null && s.days <= 60) items.push({ t: "Legalitas", d: d, type: "LGP", name: (d.data.jenis || "") + (d.data.nomor ? " " + d.data.nomor : ""), date: d.data.berlaku, s: s }); });
    kn.forEach(function (d) { var s = knpStatus(d); if (s.days !== null && s.days <= (num(d.data.pengingat) || 30)) items.push({ t: "Kontrak", d: d, type: "KNP", name: (d.data.jenis || "") + " · " + (d.data.pihak || ""), date: d.data.berakhir, s: s }); });
    items.sort(function (a, b) { return a.s.days - b.s.days; });
    var expired = items.filter(function (i) { return i.s.days < 0; }).length;
    var asetAktif = as.filter(function (d) { return (d.data.status || "Aktif") === "Aktif"; });
    var buku = sum(asetAktif, function (d) { return deprec(d.data).buku; });
    var masuk = sr.filter(function (d) { return d.data.arah === "Masuk" && d.data.statusSurat !== "Dibalas" && d.data.statusSurat !== "Arsip"; }).length;
    var h = '<div class="grid grid-4">' + kpi("Perlu perhatian", F.num(items.length), "legalitas & kontrak jatuh tempo", items.length ? "warn" : "ok") + kpi("Sudah lewat", F.num(expired), "", expired ? "bad" : "ok") +
      kpi("Aset aktif", F.num(asetAktif.length), as.length ? "nilai buku " + F.rp(buku) : "belum ada aset") + kpi("Surat masuk terbuka", F.num(masuk), F.num(sr.length) + " surat tercatat", masuk ? "warn" : "") + "</div>";
    h += '<section class="panel"><h2>Segera berakhir</h2>' + (items.length ? ptable(["Jenis", "Dokumen", "Tanggal", "Status"], items.map(function (i) {
      return [esc(i.t), lnk(i.type, i.d, i.name), F.dateShort(i.date), badge(i.s.k, i.s.t)];
    })) : '<p class="muted small">' + (lg.length + kn.length ? "Tidak ada legalitas atau kontrak yang jatuh tempo dalam waktu dekat." : "Belum ada legalitas atau kontrak tercatat.") + "</p>") + "</section>";
    h += '<section class="panel"><h2>Menu administrasi</h2><p class="co-note"><a class="btn btn--sm" href="' + esc(S.href("SRP") || "#") + '">Surat &amp; arsip (' + sr.length + ')</a> <a class="btn btn--sm" href="' + esc(S.href("LGP") || "#") + '">Legalitas (' + lg.length + ')</a> <a class="btn btn--sm" href="' + esc(S.href("ASET") || "#") + '">Aset (' + as.length + ')</a> <a class="btn btn--sm" href="' + esc(S.href("KNP") || "#") + '">Kontrak (' + kn.length + ")</a></p></section>";
    return h;
  };
  function renderPanels() {
    document.querySelectorAll("[data-coadm]").forEach(function (el) {
      var fn = PANELS[el.getAttribute("data-coadm")]; if (!fn) return;
      try { el.innerHTML = fn(); } catch (e) { el.innerHTML = '<p class="muted small">Panel gagal dimuat: ' + esc(e.message) + "</p>"; console.error(e); }
    });
    vis();
  }
  function vis() { var editing = /^[A-Z]+:/.test(decodeURIComponent(location.hash.slice(1))); document.querySelectorAll("[data-coadm]").forEach(function (el) { el.hidden = editing; }); }
  window.addEventListener("hashchange", vis);
  var tmr = null;
  function schedule() { clearTimeout(tmr); tmr = setTimeout(renderPanels, 150); }
  document.addEventListener("DOMContentLoaded", function () {
    S.ready().then(function () { setTimeout(renderPanels, 30); });
    S.on("docs", schedule);
  });
})();
