/* =========================================================
   do/ing architecture — Laporan keuangan (SAK EMKM) + jurnal umum + bagan akun
   Halaman:
     perusahaan/finance/jurnal/   <div data-forms="JU"> + <section data-lk="coa">     (jurnal umum, saldo awal, bagan akun)
     perusahaan/finance/laporan/  <section data-lk="perusahaan">                       (neraca, laba rugi, arus kas, ekuitas, CALK)
     finance/laporan/             <section data-lk="proyek">                           (laporan keuangan proyek aktif)
   Dokumen global (project "_global"):
     JU    jurnal umum   data.tanggal, data.jenis, data.ref, data.ket, data.lines[{akun, ket, debit, kredit}]
     COA   bagan akun    data.rows[{kode, nama, kel, arus, peran}]   (satu dokumen; kosong = bagan bawaan)
     LKSET pengaturan    entitas, bentuk, alamat, npwp, pengakuan, biayaMaterial, akunKas, asetPerolehan, calk{}
   Jurnal otomatis TIDAK disimpan: dihitung saat laporan dibuka dari dokumen sumber yang disetujui
   (proyek: lewat api/summary.php?action=lapkeu; perusahaan: GAJI, ASET, JU dari DAStore).
   ========================================================= */
(function () {
  "use strict";
  var S = window.DAStore, DF = window.DAForms;
  if (!S || !DF) return;
  var F = S.fmt, esc = F.esc;

  /* ---------------- util ---------------- */
  function num(x) { return +x || 0; }
  function round(x) { return Math.round(+x || 0); }
  function pad(n) { return String(n).padStart(2, "0"); }
  function today() { return S.today(); }
  function isoDate(s) { s = String(s || ""); return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : ""; }
  function addDays(iso, n) { var d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function lastDay(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
  function eom(ym) { return ym + "-" + pad(lastDay(+ym.slice(0, 4), +ym.slice(5, 7))); }
  function addMonths(ym, n) { var y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1 + n; y += Math.floor(m / 12); m = ((m % 12) + 12) % 12; return y + "-" + pad(m + 1); }
  function daysBetween(a, b) { return Math.round((new Date(b + "T00:00:00Z") - new Date(a + "T00:00:00Z")) / 864e5); }
  function norm(s) { return String(s || "").trim().toLowerCase(); }
  function sum(arr, f) { return (arr || []).reduce(function (a, r) { return a + num(f ? f(r) : r); }, 0); }
  function badge(kind, text) { return '<span class="badge badge--' + kind + '">' + esc(text) + "</span>"; }
  function approvedSt(d) { return d && (d.status === "disetujui" || d.status === "aktif"); }
  var BLN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
  var BLS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  function tgl(iso) { return iso ? (+iso.slice(8, 10)) + " " + BLN[+iso.slice(5, 7) - 1] + " " + iso.slice(0, 4) : ""; }
  function monthLabel(ym) { return BLS[+ym.slice(5, 7) - 1] + " " + ym.slice(0, 4); }
  function n0(v) { v = round(v); return v === 0 ? "-" : v < 0 ? "(" + F.num(-v) + ")" : F.num(v); }
  function denied() { return document.body.getAttribute("data-access-denied") === "1"; }
  function canD6() {
    var s = S.session();
    if (window.DAPortal && DAPortal.allowedDecks) return DAPortal.allowedDecks(s).indexOf("D6") >= 0;
    return s.tier === "CEO" || s.division === "Finance";
  }
  function canEditBooks() { var s = S.session(); return s.tier === "CEO" || (s.tier === "Head" && s.division === "Finance"); }
  function toast(m, k) { if (window.DAUI && DAUI.toast) DAUI.toast(m, k || "info"); }
  /* Akses proyek terbatas? Server (da_user_has_project) memberi CEO dan Head semua proyek; lainnya dibatasi daftar proyek akun. */
  var SCOPE_MSG = "Laporan perusahaan ini hanya mencakup proyek yang boleh Anda akses — bukan laporan lengkap perusahaan.";
  function limitedScope() {
    var s = S.session() || {}, pr = s.projects;
    if (s.tier === "CEO" || s.tier === "Head") return false;
    return Array.isArray(pr) && pr.length > 0 && pr.indexOf("*") < 0;
  }

  /* =========================================================
     Bagan akun bawaan (SME konstruksi). [kode, nama, kelompok, arus kas, peran sistem]
     peran = kunci yang dipakai jurnal otomatis; kode & nama boleh diubah, peran tidak.
     ========================================================= */
  var KEL = [
    ["AL", "Aset lancar"], ["ATL", "Aset tidak lancar"], ["LPD", "Liabilitas jangka pendek"], ["LPJ", "Liabilitas jangka panjang"], ["EK", "Ekuitas"],
    ["PD", "Pendapatan usaha"], ["BP", "Beban pokok proyek"], ["BU", "Beban usaha"], ["PL", "Pendapatan lain-lain"], ["BL", "Beban lain-lain"],
    ["PF", "Beban pajak final"], ["PJ", "Beban pajak penghasilan"]
  ];
  var KEL_LABEL = {}; KEL.forEach(function (k) { KEL_LABEL[k[0]] = k[1]; });
  var ARUS = [["kas", "Kas & setara kas"], ["op", "Operasi"], ["inv", "Investasi"], ["fin", "Pendanaan"], ["", "—"]];
  var BS = { AL: 1, ATL: 1, LPD: 1, LPJ: 1, EK: 1 };
  var DEFAULT_COA = [
    ["1-1100", "Kas", "AL", "kas", "kas"],
    ["1-1110", "Kas kecil proyek", "AL", "kas", "kaskecil"],
    ["1-1200", "Bank", "AL", "kas", "bank"],
    ["1-1300", "Piutang usaha", "AL", "op", "piutang"],
    ["1-1310", "Piutang retensi", "AL", "op", "retensi"],
    ["1-1320", "Tagihan bruto kepada pemberi kerja", "AL", "op", "asetkontrak"],
    ["1-1400", "Uang muka & kasbon", "AL", "op", "uangmuka"],
    ["1-1500", "Persediaan material", "AL", "op", "persediaan"],
    ["1-1510", "Pekerjaan dalam pelaksanaan", "AL", "op", "wip"],
    ["1-1600", "PPh dibayar dimuka", "AL", "op", "pphdimuka"],
    ["1-2100", "Aset tetap", "ATL", "inv", "asettetap"],
    ["1-2900", "Akumulasi penyusutan aset tetap", "ATL", "op", "akumpeny"],
    ["2-1100", "Utang usaha", "LPD", "op", "utangusaha"],
    ["2-1200", "Utang subkon & mandor", "LPD", "op", "utangsubkon"],
    ["2-1300", "Uang muka pelanggan", "LPD", "op", "umpelanggan"],
    ["2-1310", "Kelebihan tagihan atas pendapatan", "LPD", "op", "liabkontrak"],
    ["2-1400", "Utang PPh 21", "LPD", "op", "pph21"],
    ["2-1410", "Utang PPh 23", "LPD", "op", "pph23"],
    ["2-1420", "Utang PPh 4(2)", "LPD", "op", "pph42"],
    ["2-1430", "Utang PPN", "LPD", "op", "ppn"],
    ["2-1440", "Utang BPJS", "LPD", "op", "bpjs"],
    ["2-1500", "Utang gaji & upah", "LPD", "op", "utanggaji"],
    ["2-2100", "Utang bank", "LPJ", "fin", "utangbank"],
    ["3-1000", "Modal", "EK", "fin", "modal"],
    ["3-2000", "Prive / dividen", "EK", "fin", "prive"],
    ["3-3000", "Laba ditahan", "EK", "fin", "labaditahan"],
    ["3-4000", "Laba tahun berjalan", "EK", "fin", "lababerjalan"],
    ["4-1000", "Pendapatan jasa konstruksi", "PD", "", "pdkonstruksi"],
    ["4-2000", "Pendapatan jasa desain", "PD", "", "pddesain"],
    ["4-9000", "Pendapatan lain", "PD", "", "pdlain"],
    ["5-1100", "Beban material proyek", "BP", "", "bmaterial"],
    ["5-1200", "Beban upah proyek", "BP", "", "bupah"],
    ["5-1300", "Beban subkon & mandor borongan", "BP", "", "bsubkon"],
    ["5-1400", "Beban sewa alat proyek", "BP", "", "balat"],
    ["5-1500", "Biaya tidak langsung proyek (BTL)", "BP", "", "bbtl"],
    ["6-1100", "Beban gaji & tunjangan", "BU", "", "bgaji"],
    ["6-1200", "Beban sewa kantor", "BU", "", ""],
    ["6-1300", "Beban listrik, air & internet", "BU", "", ""],
    ["6-1400", "Beban transportasi", "BU", "", ""],
    ["6-1500", "Beban pemasaran", "BU", "", ""],
    ["6-1600", "Beban penyusutan", "BU", "", "bpeny"],
    ["6-1900", "Beban administrasi & umum", "BU", "", ""],
    ["7-1100", "Pendapatan bunga & lain-lain", "PL", "", ""],
    ["7-2100", "Beban bunga", "BL", "", ""],
    ["7-2200", "Beban administrasi bank", "BL", "", ""],
    ["7-2900", "Rugi pelepasan aset", "BL", "", "rugiaset"],
    ["7-2990", "Selisih belum terpetakan", "BL", "", "selisih"],
    ["8-1000", "Beban pajak final PPh 4(2) jasa konstruksi", "PF", "", "pphfinal"],
    ["8-2000", "Beban pajak penghasilan lain", "PJ", "", ""]
  ];
  function coaRow(a) { return { kode: a[0], nama: a[1], kel: a[2], arus: a[3], peran: a[4] }; }
  var ROLE_DEFAULT = {}; DEFAULT_COA.forEach(function (a) { if (a[4]) ROLE_DEFAULT[a[4]] = coaRow(a); });
  function kelByCode(code) {
    var c = String(code || "").charAt(0);
    return { "1": "AL", "2": "LPD", "3": "EK", "4": "PD", "5": "BP", "6": "BU", "7": "BL", "8": "PJ" }[c] || "BL";
  }

  /* ---------------- skema dokumen global ---------------- */
  DF.define({ type: "COA", scope: "global", workflow: false, title: "Bagan akun", no: "COA-{nn}", fields: [] });
  DF.define({ type: "LKSET", scope: "global", workflow: false, title: "Pengaturan laporan keuangan", no: "LKSET-{nn}", fields: [] });

  function coaDoc() { return S.docs.list({ type: "COA", scope: "global" })[0] || null; }
  function coaRows() {
    var d = coaDoc(), rows = d && d.data && Array.isArray(d.data.rows) && d.data.rows.length ? d.data.rows : null;
    return rows ? rows.map(function (r) { return { kode: String(r.kode || "").trim(), nama: String(r.nama || ""), kel: r.kel || kelByCode(r.kode), arus: r.arus || "", peran: r.peran || "" }; }).filter(function (r) { return r.kode; })
      : DEFAULT_COA.map(coaRow);
  }
  function coaIndex() {
    var rows = coaRows(), byKode = {}, byPeran = {};
    rows.forEach(function (r) { byKode[r.kode] = r; if (r.peran) byPeran[r.peran] = r; });
    return { rows: rows, byKode: byKode, byPeran: byPeran };
  }
  function acctOptions() { return coaRows().map(function (r) { return { value: r.kode, label: r.kode + " · " + r.nama }; }); }

  var SET_DEFAULT = {
    entitas: "", bentuk: "Usaha perseorangan (belum berbadan hukum)", alamat: "", npwp: "",
    pengakuan: "termin", biayaMaterial: "penerimaan", akunKas: "bank", asetPerolehan: true, calk: {}
  };
  var BENTUK = ["Usaha perseorangan (belum berbadan hukum)", "Persekutuan komanditer (CV)", "Perseroan terbatas (PT)", "Perseroan perorangan (PT perorangan)"];
  var PENGAKUAN = [
    { value: "termin", label: "Per tagihan progres disetujui (termin / BAP progres)" },
    { value: "progres", label: "Persentase penyelesaian (progres opname disetujui)" },
    { value: "selesai", label: "Kontrak selesai (saat BAST-1 disetujui)" }
  ];
  function setDoc() { return S.docs.list({ type: "LKSET", scope: "global" })[0] || null; }
  function settings() {
    var d = setDoc(), o = Object.assign({}, SET_DEFAULT, (d && d.data) || {});
    o.calk = Object.assign({}, (d && d.data && d.data.calk) || {});
    if (!o.entitas) o.entitas = window.DABrand ? DABrand.name() : "do/ing architecture";
    return o;
  }
  function saveSettings(patch) {
    var d = setDoc();
    if (!d) d = S.docs.create("LKSET", { title: "Pengaturan laporan keuangan", data: {} }, { persist: false });
    Object.assign(d.data, patch);
    return S.docs.save(d, !setDoc());
  }

  /* =========================================================
     JU — jurnal umum (dokumen global, alur persetujuan)
     ========================================================= */
  function juLines(x) { return (x.lines || []).filter(function (l) { return l && (num(l.debit) || num(l.kredit)); }); }
  DF.define({
    type: "JU", scope: "global", title: "Jurnal Umum", tabLabel: "Jurnal umum (JU)", reportTitle: "BUKTI JURNAL UMUM", page: "perusahaan/finance/jurnal/", no: "JU-{YY}{MM}-{nnn}",
    orientation: "portrait", create: "Staff", approve: { check: "Team Leader", approve: "Head" },
    sign: [["Dibuat oleh", "Finance"], ["Diperiksa oleh", "Team Leader"], ["Disetujui oleh", "Head Finance"]],
    intro: "Transaksi yang tidak tercatat lewat dokumen proyek atau penggajian: setoran modal, pinjaman, beban kantor, penyetoran pajak, saldo awal, dan penyesuaian. Hanya jurnal yang disetujui masuk ke laporan keuangan.",
    newLabel: "Buat jurnal",
    list: [
      { label: "Tanggal", get: function (d) { return F.dateShort(d.data.tanggal); } },
      { label: "Jenis", get: function (d) { return esc(d.data.jenis || "Umum"); } },
      { label: "Keterangan", get: function (d) { return esc(String(d.data.ket || d.data.ref || "").slice(0, 60)); } },
      { label: "Jumlah", num: true, get: function (d) { return F.rp(sum(juLines(d.data), function (l) { return l.debit; })); } }
    ],
    summary: function (d) { return (d.data.jenis || "Umum") + " · " + F.rp(sum(juLines(d.data), function (l) { return l.debit; })); },
    meta: function (d) { return [["TANGGAL", F.date(d.data.tanggal)], ["JENIS", d.data.jenis || "Umum"], ["REF.", d.data.ref || ""]]; },
    fields: [
      { key: "tanggal", label: "Tanggal", type: "date", required: true },
      { key: "jenis", label: "Jenis jurnal", type: "select", options: ["Umum", "Saldo awal", "Penyesuaian", "Koreksi"], default: "Umum",
        help: "Saldo awal: tanggalkan sehari sebelum periode laporan pertama, mis. 31 Desember." },
      { key: "ref", label: "No. bukti / referensi", type: "text" },
      { key: "ket", label: "Keterangan", type: "textarea" },
      { key: "lines", label: "Baris jurnal", type: "table", required: true, totals: ["debit", "kredit"], addLabel: "Tambah baris",
        columns: [
          { key: "akun", label: "Akun", type: "select", options: acctOptions, empty: "— pilih akun —", width: "36%" },
          { key: "ket", label: "Keterangan", type: "text", width: "24%" },
          { key: "debit", label: "Debit", type: "money" },
          { key: "kredit", label: "Kredit", type: "money" }
        ] },
      { key: "totalDebit", label: "Total debit", type: "computed", format: "money", print: false },
      { key: "totalKredit", label: "Total kredit", type: "computed", format: "money", print: false },
      { key: "selisih", label: "Selisih debit − kredit (harus 0)", type: "computed", format: "money", print: false }
    ],
    init: function (d) { d.data.jenis = d.data.jenis || "Umum"; if (!(d.data.lines || []).length) d.data.lines = [{}, {}]; },
    compute: function (d) {
      var x = d.data; if (!x.tanggal) x.tanggal = today(); if (!x.jenis) x.jenis = "Umum";
      x.totalDebit = round(sum(x.lines, function (l) { return l.debit; }));
      x.totalKredit = round(sum(x.lines, function (l) { return l.kredit; }));
      x.selisih = x.totalDebit - x.totalKredit;
    },
    validate: function (d) {
      var x = d.data, m = [], ls = juLines(x), idx = coaIndex();
      if (ls.length < 2) m.push("minimal dua baris berisi nilai");
      if (ls.some(function (l) { return num(l.debit) && num(l.kredit); })) m.push("setiap baris hanya debit ATAU kredit");
      if (ls.some(function (l) { return num(l.debit) < 0 || num(l.kredit) < 0; })) m.push("nilai tidak boleh negatif");
      if (ls.some(function (l) { return !l.akun; })) m.push("akun pada setiap baris");
      else if (ls.some(function (l) { return !idx.byKode[l.akun]; })) m.push("akun yang ada di bagan akun");
      var dsum = round(sum(ls, function (l) { return l.debit; })), ksum = round(sum(ls, function (l) { return l.kredit; }));
      if (dsum !== ksum) m.push("jurnal seimbang: debit " + F.rp(dsum) + " ≠ kredit " + F.rp(ksum));
      else if (!dsum) m.push("nilai jurnal");
      return m;
    },
    report: function (d) {
      var x = d.data, idx = coaIndex(), ls = juLines(x);
      var rows = ls.map(function (l, i) {
        var a = idx.byKode[l.akun];
        return "<tr><td class=\"ctr\">" + (i + 1) + "</td><td>" + esc(l.akun || "") + "</td><td>" + esc(a ? a.nama : "(akun tidak ada di bagan)") + "</td><td>" + esc(l.ket || "") +
          '</td><td class="num">' + (num(l.debit) ? F.num(l.debit) : "") + '</td><td class="num">' + (num(l.kredit) ? F.num(l.kredit) : "") + "</td></tr>";
      }).join("");
      return '<table class="report__kv"><tr><th>Tanggal</th><td>:</td><td>' + esc(F.date(x.tanggal)) + "</td></tr><tr><th>Jenis</th><td>:</td><td>" + esc(x.jenis || "Umum") + "</td></tr>" +
        (x.ref ? "<tr><th>Referensi</th><td>:</td><td>" + esc(x.ref) + "</td></tr>" : "") + "</table>" +
        (x.ket ? '<div class="report__text"><p>' + esc(x.ket).replace(/\n/g, "<br>") + "</p></div>" : "") +
        '<div class="rtable-wrap"><table class="rtable"><thead><tr><th style="width:5%">No</th><th style="width:11%">Kode</th><th>Akun</th><th>Keterangan</th><th style="width:16%">Debit (Rp)</th><th style="width:16%">Kredit (Rp)</th></tr></thead><tbody>' +
        (rows || '<tr><td colspan="6" class="ctr">—</td></tr>') + '</tbody><tfoot><tr><td colspan="4" class="num">JUMLAH</td><td class="num">' + F.num(x.totalDebit) + '</td><td class="num">' + F.num(x.totalKredit) + "</td></tr></tfoot></table></div>";
    }
  });

  /* =========================================================
     Mesin jurnal otomatis
     ========================================================= */
  function Book() { this.entries = []; this.warn = []; this.src = {}; this.idx = coaIndex(); this.missingRoles = {}; }
  Book.prototype.code = function (a) {
    if (a.charAt(0) !== "@") return a;
    var r = a.slice(1), hit = this.idx.byPeran[r];
    if (hit) return hit.kode;
    this.missingRoles[r] = 1;
    return (ROLE_DEFAULT[r] || { kode: "7-2990" }).kode;
  };
  Book.prototype.entry = function (date, src, ref, proj, ket) {
    var self = this, e = { date: isoDate(date), src: src, ref: ref || "", proj: proj || "", ket: ket || "", lines: [] };
    var api = {
      dr: function (a, v) { v = round(v); if (v) e.lines.push({ a: self.code(a), v: v }); return api; },
      cr: function (a, v) { v = round(v); if (v) e.lines.push({ a: self.code(a), v: -v }); return api; },
      done: function () {
        if (!e.lines.length) return;
        if (!e.date) { self.warn.push(src + " " + ref + ": tanggal kosong, tidak dibukukan."); return; }
        var diff = e.lines.reduce(function (s, l) { return s + l.v; }, 0);
        if (diff) { e.lines.push({ a: self.code("@selisih"), v: -diff }); self.warn.push(src + " " + ref + ": selisih Rp" + F.num(diff) + " dibukukan ke akun selisih."); }
        self.entries.push(e);
        self.src[src] = (self.src[src] || 0) + 1;
      }
    };
    return api;
  };

  var BYR_KAT = { Material: "@bmaterial", Upah: "@bupah", Alat: "@balat", "SMKK (K3)": "@bbtl", Subkon: "@bsubkon", Umum: "@bbtl" };
  function kasKat(k) {
    k = norm(k);
    if (/material/.test(k)) return "@bmaterial";
    if (/upah/.test(k)) return "@bupah";
    if (/alat/.test(k)) return "@balat";
    return "@bbtl";
  }
  function revAcct(b) { return /desain saja/i.test(b.scope || "") ? "@pddesain" : "@pdkonstruksi"; }

  /* b: {code, name, scope, value, docs:{TYPE:[{id,no,status,data}]}} — hanya dokumen disetujui */
  function postProject(book, b, st) {
    var D = b.docs || {}, P = b.code, kas = st.akunKas === "kas" ? "@kas" : "@bank", rev = revAcct(b);
    function L(t) { return (D[t] || []).filter(approvedSt); }
    var byId = {};
    ["PO", "UPH"].forEach(function (t) { L(t).forEach(function (d) { byId[d.id] = d; }); });

    L("INV").forEach(function (d) {
      var x = d.data, nilai = round(x.nilai), ppn = round(nilai * num(x.ppnPct) / 100), pph = round(nilai * num(x.pphPct) / 100), tag = nilai + ppn, net = tag - pph;
      book.entry(x.date, "INV", d.no, P, "Tagihan termin").dr("@piutang", tag).cr(rev, nilai).cr("@ppn", ppn).dr("@pphfinal", pph).cr("@piutang", pph).done();
      var paid = x.statusBayar === "Lunas" ? net : x.statusBayar === "Sebagian" ? Math.min(net, round(x.diterima)) : 0;
      if (paid) book.entry(x.tglBayar || x.date, "INV", d.no, P, "Penerimaan tagihan").dr(kas, paid).cr("@piutang", paid).done();
    });
    L("BIL").forEach(function (d) {
      var x = d.data, mode = x.mode || "Progres", dpp = round(x.dpp), ppn = round(x.ppn), tag = round(x.tagihan) || dpp + ppn, pph = round(x.pph);
      var withheld = !!(x.tax && x.tax.pengguna === "badan");
      var e = book.entry(x.date, "BIL", d.no, P, "Paket tagihan · " + mode).dr("@piutang", tag).cr("@ppn", ppn);
      if (mode === "Uang muka") e.cr("@umpelanggan", dpp);
      else if (mode === "Pelepasan retensi") e.cr("@retensi", dpp);
      else e.dr("@umpelanggan", x.potDp).dr("@retensi", x.potRet).cr(rev, x.bruto);
      e.dr("@pphfinal", pph).cr(withheld ? "@piutang" : "@pph42", pph).done();
      var paid = x.statusBayar === "Lunas" ? round(x.neto) : x.statusBayar === "Sebagian" ? round(x.diterima) : 0;
      if (paid) book.entry(x.tglBayar || x.date, "BIL", d.no, P, "Penerimaan tagihan").dr(kas, paid).cr("@piutang", paid).done();
    });

    var accrue = st.biayaMaterial !== "pembayaran", poPaid = {}, poRecv = {};
    if (accrue) {
      L("PNR").forEach(function (d) {
        var po = byId[d.data.po];
        if (!po) { book.warn.push("PNR " + d.no + " (" + P + "): PO acuan tidak ditemukan / belum disetujui, tidak dibukukan."); return; }
        var px = po.data, fac = num(px.subtotal) ? num(px.total) / num(px.subtotal) : 1, price = {};
        (px.items || []).forEach(function (it) { price[norm(it.nama)] = num(it.harga); });
        var v = round(sum(d.data.items, function (it) { return num(it.volTerima) * (price[norm(it.nama)] || 0); }) * fac);
        poRecv[po.id] = (poRecv[po.id] || 0) + v;
        book.entry(d.data.date, "PNR", d.no, P, "Penerimaan material " + po.no).dr("@bmaterial", v).cr("@utangusaha", v).done();
      });
    }
    L("UPH").forEach(function (d) { book.entry(d.data.date, "UPH", d.no, P, "Upah minggu " + (d.data.week || "")).dr("@bupah", d.data.total).cr("@utanggaji", d.data.total).done(); });
    L("BYR").forEach(function (d) {
      var x = d.data, v = round(x.nilai), e = book.entry(x.date, "BYR", d.no, P, "Pengeluaran " + (x.kategori || ""));
      if (accrue && x.po && byId[x.po]) { e.dr("@utangusaha", v); poPaid[x.po] = (poPaid[x.po] || 0) + v; }
      else if (x.uph && byId[x.uph]) e.dr("@utanggaji", v);
      else e.dr(BYR_KAT[x.kategori] || "@bbtl", v);
      e.cr(kas, v).done();
    });
    L("BYT").forEach(function (d) {
      var x = d.data, bruto = round(x.bruto) || round(x.nilai), ksb = round(x.potKasbon), ret = round(x.potRetensi), net = round(x.nilai);
      var e = book.entry(x.date, "BYT", d.no, P, "Opname tukang (" + (x.skema || "Harian") + ")");
      if (x.uph && byId[x.uph]) e.dr("@utanggaji", bruto);
      else e.dr("@bupah", bruto);
      if (ksb) e.cr("@uangmuka", ksb);
      if (ret) e.cr("@utangsubkon", ret);
      e.cr(kas, net).done();
    });
    Object.keys(poPaid).forEach(function (id) {
      var diff = poPaid[id] - (poRecv[id] || 0);
      if (diff > 1) book.warn.push("PO " + byId[id].no + " (" + P + ") dibayar " + F.rp(poPaid[id]) + ", diterima (PNR) " + F.rp(poRecv[id] || 0) + ": selisih " + F.rp(diff) + " tampil sebagai saldo debit utang usaha (uang muka ke vendor) sampai PNR dicatat.");
    });
    L("KAS").forEach(function (d) {
      var x = d.data;
      if (num(x.isi)) book.entry(x.dari, "KAS", d.no, P, "Pengisian kas kecil").dr("@kaskecil", x.isi).cr(kas, x.isi).done();
      (x.rows || []).forEach(function (r) {
        if (num(r.nilai)) book.entry(r.tgl || x.sampai || x.dari, "KAS", d.no, P, "Kas kecil · " + (r.kategori || "")).dr(kasKat(r.kategori), r.nilai).cr("@kaskecil", r.nilai).done();
      });
    });
    L("KSB").forEach(function (d) { book.entry(d.data.date, "KSB", d.no, P, "Kasbon").dr("@uangmuka", d.data.nilai).cr(kas, d.data.nilai).done(); });
    L("MDR").forEach(function (d) {
      var x = d.data;
      book.entry(x.date, "MDR", d.no, P, "Opname mandor borongan").dr("@bsubkon", x.bruto).cr("@uangmuka", x.kasbon).cr("@utangsubkon", x.ret).cr(kas, x.bayar).done();
    });
    L("LBR").forEach(function (d) { book.entry(d.data.date, "LBR", d.no, P, "Upah lembur").dr("@bupah", d.data.total).cr(kas, d.data.total).done(); });
  }

  /* kontrak untuk penyesuaian pengakuan pendapatan */
  function contractInfo(b) {
    var D = b.docs || {}, ktr = (D.KTR || []).filter(approvedSt)[0];
    return {
      base: ktr ? num(ktr.data.nilai) : num(b.value), fromKtr: !!ktr, ktrNo: ktr ? ktr.no : "",
      cco: (D.CCO || []).filter(approvedSt).map(function (d) { return { date: isoDate(d.data.date), v: num(d.data.total), no: d.no }; }),
      opn: (D.OPN || []).filter(approvedSt).map(function (d) { return { date: isoDate(d.data.date), p: num(d.data.progress) }; }).sort(function (a, b2) { return a.date.localeCompare(b2.date); }),
      bast: (D.BA || []).filter(function (d) { return approvedSt(d) && d.data.jenis === "ST1"; }).map(function (d) { return isoDate(d.data.date); }).sort()[0] || ""
    };
  }
  function contractValue(ci, asOf) { return ci.base + sum(ci.cco.filter(function (c) { return c.date && c.date <= asOf; }), function (c) { return c.v; }); }
  function progressAt(ci, asOf) { var p = null; ci.opn.forEach(function (o) { if (o.date && o.date <= asOf) p = o.p; }); return p; }

  function buildLedger(bundles, st, opt) {
    opt = opt || {};
    var book = new Book(), auto = opt.auto !== false, horizon = opt.horizon || today();
    if (auto) bundles.forEach(function (b) { postProject(book, b, st); });
    if (opt.company) {
      var kas = st.akunKas === "kas" ? "@kas" : "@bank";
      S.docs.list({ type: "JU", scope: "global" }).forEach(function (d) {
        if (d.status !== "disetujui") { book.juPending = (book.juPending || 0) + 1; return; }
        var e = book.entry(d.data.tanggal, "JU", d.no, "", d.data.ket || d.data.jenis || "Jurnal umum");
        juLines(d.data).forEach(function (l) {
          if (!book.idx.byKode[l.akun]) book.warn.push("JU " + d.no + ": akun " + (l.akun || "(kosong)") + " tidak ada di bagan akun.");
          e.dr(String(l.akun || "7-2990"), l.debit).cr(String(l.akun || "7-2990"), l.kredit);
        });
        e.done();
      });
      if (auto) {
        S.docs.list({ type: "GAJI", scope: "global" }).forEach(function (d) {
          if (d.status !== "disetujui" && d.status !== "dibayar") return;
          var x = d.data, per = /^\d{4}-\d{2}$/.test(String(x.periode || "")) ? x.periode : "";
          if (!per) { book.warn.push("GAJI " + d.no + ": periode kosong, tidak dibukukan."); return; }
          var rows = x.rows || [];
          // total = Σ(gaji + tunjangan + BPJS perusahaan); totalBpjs = BPJS karyawan + perusahaan (kontrak data HR)
          var total = round(x.total) || round(sum(rows, function (r) { return num(r.gaji) + num(r.tunjangan) + num(r.bpjsPerusahaan); }));
          var pph = round(x.totalPph21) || round(sum(rows, function (r) { return r.pph21; }));
          var bpjs = round(x.totalBpjs) || round(sum(rows, function (r) { return num(r.bpjs) + num(r.bpjsPerusahaan); }));
          var bersih = x.totalBersih != null && x.totalBersih !== "" ? round(x.totalBersih) : total - pph - bpjs;
          var pot = total - pph - bpjs - bersih, dt = eom(per);
          book.entry(dt, "GAJI", d.no, "", "Gaji " + monthLabel(per)).dr("@bgaji", total).cr("@pph21", pph).cr("@bpjs", bpjs).cr("@uangmuka", pot).cr("@utanggaji", bersih).done();
          if (d.status === "dibayar") book.entry(isoDate(x.tglBayar) || dt, "GAJI", d.no, "", "Pembayaran gaji " + monthLabel(per)).dr("@utanggaji", bersih).cr(kas, bersih).done();
        });
        S.docs.list({ type: "ASET", scope: "global" }).forEach(function (d) {
          var x = d.data, cost = round(x.nilai), res = round(x.residu), life = Math.max(0, Math.round(num(x.umurBulan))), t0 = isoDate(x.tglPerolehan);
          if (!cost || !t0 || d.status === "draf" || d.status === "dikembalikan") return;
          var st0 = x.status || "Aktif", end = st0 !== "Aktif" ? isoDate(x.tglLepas) : "";
          if (st0 !== "Aktif" && !end) { book.warn.push("ASET " + (x.nama || d.no) + " berstatus " + st0 + " tanpa tanggal pelepasan: tidak dibukukan. Catat pelepasannya lewat jurnal umum."); return; }
          if (st.asetPerolehan !== false) book.entry(t0, "ASET", d.no, "", "Perolehan " + (x.nama || "aset")).dr("@asettetap", cost).cr(kas, cost).done();
          var acc = 0;
          if (life > 0 && cost > res) {
            var base = cost - res, mon = base / life, ym = t0.slice(0, 7);
            // Penyusutan bulan m dibukukan di akhir bulan m, mulai bulan perolehan. Bulan pelepasan: dibukukan di tanggal
            // pelepasan (sebelum jurnal pelepasan) agar akumulasi penyusutan tidak pernah bersaldo debit. Sama dengan deprec() di co-adm.js.
            for (var i = 0; i < life; i++) {
              var ymi = addMonths(ym, i), dt = eom(ymi);
              if (end) { if (ymi > end.slice(0, 7)) break; if (dt > end) dt = end; }
              if (dt > horizon) break;
              var v = i === life - 1 ? base - acc : round(mon * (i + 1)) - acc;
              acc += v;
              book.entry(dt, "ASET", d.no, "", "Penyusutan " + (x.nama || "aset")).dr("@bpeny", v).cr("@akumpeny", v).done();
            }
          } else if (!life) book.warn.push("ASET " + (x.nama || d.no) + ": umur manfaat kosong, tidak disusutkan.");
          if (end) book.entry(end, "ASET", d.no, "", "Pelepasan " + (x.nama || "aset")).dr("@akumpeny", acc).dr("@rugiaset", cost - acc).cr("@asettetap", cost).done();
        });
      }
    }
    book.entries.sort(function (a, b2) { return a.date.localeCompare(b2.date); });

    // penyesuaian pengakuan pendapatan per tanggal (bukan disimpan; dihitung untuk tiap tanggal saldo)
    var projInfo = {};
    bundles.forEach(function (b) { projInfo[b.code] = { b: b, ci: contractInfo(b), rev: book.code(revAcct(b)) }; });
    var bpCodes = {}; book.idx.rows.forEach(function (r) { if (r.kel === "BP") bpCodes[r.kode] = 1; });
    var cAset = book.code("@asetkontrak"), cLiab = book.code("@liabkontrak"), cWip = book.code("@wip");
    function adjust(asOf) {
      if (!auto || st.pengakuan === "termin") return [];
      var out = [];
      Object.keys(projInfo).forEach(function (code) {
        var pi = projInfo[code], billed = 0, cost = {};
        book.entries.forEach(function (e) {
          if (e.proj !== code || e.date > asOf) return;
          e.lines.forEach(function (l) { if (l.a === pi.rev) billed -= l.v; else if (bpCodes[l.a]) cost[l.a] = (cost[l.a] || 0) + l.v; });
        });
        var K = contractValue(pi.ci, asOf), target;
        if (st.pengakuan === "progres") { var p = progressAt(pi.ci, asOf); target = p == null ? billed : round(K * p / 100); }
        else {
          var done = pi.ci.bast && pi.ci.bast <= asOf;
          target = done ? Math.max(round(K), billed) : 0;
          if (!done) Object.keys(cost).forEach(function (a) { if (cost[a]) out.push({ a: a, v: -cost[a] }, { a: cWip, v: cost[a] }); });
        }
        var adj = round(target - billed);
        if (adj > 0) out.push({ a: cAset, v: adj }, { a: pi.rev, v: -adj });
        else if (adj < 0) out.push({ a: pi.rev, v: -adj }, { a: cLiab, v: adj });
      });
      return out;
    }
    var cache = {};
    function bal(asOf) {
      if (cache[asOf]) return cache[asOf];
      var b = {};
      book.entries.forEach(function (e) { if (e.date <= asOf) e.lines.forEach(function (l) { b[l.a] = (b[l.a] || 0) + l.v; }); });
      adjust(asOf).forEach(function (l) { b[l.a] = (b[l.a] || 0) + l.v; });
      return (cache[asOf] = b);
    }
    Object.keys(book.missingRoles).forEach(function (r) { book.warn.push("Bagan akun tidak memiliki akun berperan \"" + r + "\": dipakai kode bawaan " + (ROLE_DEFAULT[r] || { kode: "7-2990" }).kode + "."); });
    return { book: book, bal: bal, info: info, projInfo: projInfo };
    function info(code) {
      var r = book.idx.byKode[code];
      return r || { kode: code, nama: "Akun " + code + " (tidak ada di bagan)", kel: kelByCode(code), arus: "", peran: "", unknown: true };
    }
  }

  /* ---------------- periode ---------------- */
  var ROMAN = ["I", "II", "III", "IV"];
  function period(ps) {
    var t = today(), y = +ps.tahun || +t.slice(0, 4), r;
    if (ps.jenis === "bulan") {
      var ym = /^\d{4}-\d{2}$/.test(ps.bulan || "") ? ps.bulan : t.slice(0, 7), pm = addMonths(ym, -1);
      r = { from: ym + "-01", to: eom(ym), label: "Bulan " + BLN[+ym.slice(5, 7) - 1] + " " + ym.slice(0, 4), prev: { from: pm + "-01", to: eom(pm), label: monthLabel(pm) }, short: monthLabel(ym) };
    } else if (ps.jenis === "kuartal") {
      var q = Math.min(4, Math.max(1, +ps.q || 1)), m0 = y + "-" + pad((q - 1) * 3 + 1), pq = q === 1 ? 4 : q - 1, py = q === 1 ? y - 1 : y, pm0 = py + "-" + pad((pq - 1) * 3 + 1);
      r = { from: m0 + "-01", to: eom(addMonths(m0, 2)), label: "Kuartal " + ROMAN[q - 1] + " " + y, prev: { from: pm0 + "-01", to: eom(addMonths(pm0, 2)), label: "Kuartal " + ROMAN[pq - 1] + " " + py }, short: "Q" + q + " " + y };
    } else if (ps.jenis === "custom") {
      var f = isoDate(ps.from) || t.slice(0, 8) + "01", to = isoDate(ps.to) || t;
      if (to < f) { var tmp = f; f = to; to = tmp; }
      var len = daysBetween(f, to), pt = addDays(f, -1);
      r = { from: f, to: to, label: tgl(f) + " – " + tgl(to), prev: { from: addDays(pt, -len), to: pt, label: F.dateShort(addDays(pt, -len)) + " – " + F.dateShort(pt) }, short: F.dateShort(f) + " – " + F.dateShort(to) };
    } else if (ps.jenis === "proyek") {
      var tt = isoDate(ps.to) || t;
      r = { from: "1900-01-01", to: tt, label: "Sejak awal proyek s.d. " + tgl(tt), prev: null, short: "s.d. " + F.dateShort(tt) };
    } else {
      r = { from: y + "-01-01", to: y + "-12-31", label: "Tahun " + y, prev: { from: (y - 1) + "-01-01", to: (y - 1) + "-12-31", label: "Tahun " + (y - 1) }, short: String(y) };
    }
    if (!ps.banding) r.prev = null;
    if (r.prev) r.prev.short = ps.jenis === "tahun" ? String(y - 1) : ps.jenis === "kuartal" ? r.prev.label.replace(/^Kuartal /, "Q").replace(/^Q(IV|III|II|I) /, function (m, g) { return "Q" + (ROMAN.indexOf(g) + 1) + " "; }) : r.prev.label;
    return r;
  }
  function periodForm(ps, withProyek) {
    var y = +ps.tahun || +today().slice(0, 4);
    var jen = (withProyek ? [["proyek", "Sejak awal proyek"]] : []).concat([["bulan", "Bulan"], ["kuartal", "Kuartal"], ["tahun", "Tahun"], ["custom", "Rentang tanggal"]]);
    var h = '<form class="lk-period" data-lk-period><div class="field"><label for="lk-jenis">Periode</label><select id="lk-jenis" name="jenis">' +
      jen.map(function (j) { return '<option value="' + j[0] + '"' + (ps.jenis === j[0] ? " selected" : "") + ">" + j[1] + "</option>"; }).join("") + "</select></div>";
    if (ps.jenis === "bulan") h += '<div class="field"><label for="lk-bulan">Bulan</label><input id="lk-bulan" type="month" name="bulan" value="' + esc(ps.bulan || today().slice(0, 7)) + '"></div>';
    if (ps.jenis === "kuartal") h += '<div class="field"><label for="lk-q">Kuartal</label><select id="lk-q" name="q">' + [1, 2, 3, 4].map(function (q) { return '<option value="' + q + '"' + (+ps.q === q ? " selected" : "") + ">Kuartal " + ROMAN[q - 1] + "</option>"; }).join("") + "</select></div>";
    if (ps.jenis === "kuartal" || ps.jenis === "tahun") h += '<div class="field"><label for="lk-tahun">Tahun</label><input id="lk-tahun" type="number" inputmode="numeric" min="2000" max="2100" name="tahun" value="' + y + '"></div>';
    if (ps.jenis === "custom") h += '<div class="field"><label for="lk-from">Dari</label><input id="lk-from" type="date" name="from" value="' + esc(ps.from || "") + '"></div><div class="field"><label for="lk-to">Sampai</label><input id="lk-to" type="date" name="to" value="' + esc(ps.to || "") + '"></div>';
    if (ps.jenis === "proyek") h += '<div class="field"><label for="lk-to">Sampai tanggal</label><input id="lk-to" type="date" name="to" value="' + esc(ps.to || today()) + '"></div>';
    if (ps.jenis !== "proyek") h += '<label class="lk-check"><input type="checkbox" name="banding"' + (ps.banding ? " checked" : "") + "> Bandingkan periode sebelumnya</label>";
    if (!withProyek) h += '<label class="lk-check"><input type="checkbox" name="auto"' + (ps.auto !== false ? " checked" : "") + "> Termasuk transaksi otomatis</label>";
    return h + "</form>";
  }
  function readPeriodForm(form, ps) {
    var g = function (n) { var el = form.elements[n]; return el ? (el.type === "checkbox" ? el.checked : el.value) : undefined; };
    ["jenis", "bulan", "q", "tahun", "from", "to"].forEach(function (k) { var v = g(k); if (v !== undefined) ps[k] = v; });
    if (form.elements.banding) ps.banding = g("banding");
    if (form.elements.auto) ps.auto = g("auto");
    return ps;
  }

  /* ---------------- tabel laporan ---------------- */
  /* rows: {t:"h"|"a"|"s"|"g"|"x", label, note, v:[cur, prev], ind} — h judul, a akun, s subtotal, g total besar, x catatan */
  function stmtTable(rows, cols) {
    var h = '<div class="lk-wrap"><table class="lk-table"><thead><tr><th scope="col">Uraian</th>' + (cols.note ? '<th scope="col" class="lk-note">Cat.</th>' : "") +
      cols.vals.map(function (c) { return '<th scope="col" class="num">' + esc(c) + "</th>"; }).join("") + "</tr></thead><tbody>";
    rows.forEach(function (r) {
      var cls = { h: "lk-h", a: "lk-a", s: "lk-s", g: "lk-g", x: "lk-x" }[r.t] || "lk-a";
      h += '<tr class="' + cls + (r.ind ? " lk-ind" + r.ind : "") + '"><th scope="row">' + esc(r.label) + "</th>" + (cols.note ? '<td class="lk-note">' + esc(r.note || "") + "</td>" : "");
      cols.vals.forEach(function (_, i) { h += '<td class="num">' + (r.t === "h" || r.t === "x" ? "" : r.raw ? esc(r.v[i] == null ? "" : r.v[i]) : n0(r.v[i])) + "</td>"; });
      h += "</tr>";
    });
    return h + "</tbody></table></div>";
  }
  function csvOf(rows, cols) {
    var out = [["Uraian"].concat(cols.note ? ["Catatan"] : [], cols.vals)];
    rows.forEach(function (r) { out.push([r.label].concat(cols.note ? [r.note || ""] : [], cols.vals.map(function (_, i) { return r.t === "h" || r.t === "x" ? "" : r.raw ? (r.v[i] == null ? "" : r.v[i]) : round(r.v[i]); }))); });
    return out;
  }
  function downloadCsv(name, rows) {
    var txt = "﻿" + rows.map(function (r) { return r.map(function (c) { var s = String(c == null ? "" : c); return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(";"); }).join("\r\n");
    var url = URL.createObjectURL(new Blob([txt], { type: "text/csv;charset=utf-8" }));
    var a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 500);
  }
  function downloadXlsx(name, sheets) {
    if (!window.DAXlsx) return;
    var u = DAXlsx.write(sheets.map(function (x) { return { name: x[0], rows: x[1], header: true, widths: [52].concat(x[1][0].slice(1).map(function () { return 18; })) }; }));
    var url = URL.createObjectURL(new Blob([u], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    var a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 500);
  }
  function metaSafe(s) { return String(s == null ? "" : s).replace(/[|;]/g, ","); }
  function reportBox(id, title, no, date, meta, inner, opts) {
    opts = opts || {};
    var m = meta.map(function (kv) { return metaSafe(kv[0]) + "|" + metaSafe(kv[1]); }).join(";");
    return '<div class="report-actions lk-actions"><button class="btn btn--sm" type="button" data-print-report="' + id + '">Cetak / PDF</button>' +
      (opts.csv ? '<button class="btn btn--sm" type="button" data-lk-csv="' + esc(opts.csv) + '">Unduh CSV</button>' : "") +
      (opts.xlsx && window.DAXlsx ? '<button class="btn btn--sm" type="button" data-lk-xlsx="' + esc(opts.xlsx) + '">Unduh Excel</button>' : "") + "</div>" +
      '<article class="report lk-report" id="' + id + '"' + (opts.project ? "" : " data-report-noproject") + ' data-report-title="' + esc(title) + '" data-report-no="' + esc(no) +
      '" data-report-date="' + esc(date) + '" data-report-meta="' + esc(m) + '" data-report-sign="' + esc(opts.sign || "Disusun oleh|Finance;Disetujui oleh|Pimpinan") + '">' + inner + "</article>";
  }

  /* =========================================================
     Laporan perusahaan
     ========================================================= */
  function companyReports(L, P, st) {
    var info = L.info, cur = P.to, prv = P.prev;
    var b1 = L.bal(cur), b0 = L.bal(addDays(P.from, -1)), pb1 = prv ? L.bal(prv.to) : null, pb0 = prv ? L.bal(addDays(prv.from, -1)) : null;
    var codes = {};
    [b1, b0, pb1 || {}, pb0 || {}].forEach(function (b) { Object.keys(b).forEach(function (k) { codes[k] = 1; }); });
    L.book.idx.rows.forEach(function (r) { codes[r.kode] = 1; });
    var list = Object.keys(codes).sort().map(info);
    function v(b, c) { return b ? b[c] || 0 : 0; }
    function nat(r, x) { return (BS[r.kel] && r.kel !== "AL" && r.kel !== "ATL") || r.kel === "PD" || r.kel === "PL" ? -x : x; }   // tampil positif sesuai saldo normal

    // laba ditahan & laba berjalan dihitung dari saldo akun laba rugi
    function plSum(b) { var s = 0; list.forEach(function (r) { if (!BS[r.kel]) s += v(b, r.kode); }); return -s; }   // laba (positif)
    function equityParts(asOf) {
      var ys = asOf.slice(0, 4) + "-01-01", bAll = L.bal(asOf), bPrev = L.bal(addDays(ys, -1));
      return { ld: plSum(bPrev), ltb: plSum(bAll) - plSum(bPrev) };
    }
    var eq1 = equityParts(cur), eqP = prv ? equityParts(prv.to) : null;

    // nomor catatan per kelompok
    var noteNo = {}, nn = 4;
    KEL.forEach(function (k) { if (list.some(function (r) { return r.kel === k[0] && (v(b1, r.kode) || (pb1 && v(pb1, r.kode)) || (!BS[k[0]] && (v(b1, r.kode) - v(b0, r.kode)))); })) noteNo[k[0]] = String(nn++); });

    /* ---- neraca ---- */
    var NR = [], tot = {};
    function bsGroup(kel, label, ind) {
      var rows = list.filter(function (r) { return r.kel === kel && r.peran !== "labaditahan" && r.peran !== "lababerjalan" && (round(v(b1, r.kode)) || round(v(pb1, r.kode))); });
      var t = [0, 0];
      rows.forEach(function (r) { var a = nat(r, v(b1, r.kode)), c = nat(r, v(pb1, r.kode)); t[0] += a; t[1] += c; NR.push({ t: "a", label: r.nama, note: noteNo[kel], v: [a, c], ind: ind }); });
      tot[kel] = t;
      if (label) NR.push({ t: "s", label: label, v: t });
      return t;
    }
    NR.push({ t: "h", label: "ASET" });
    NR.push({ t: "h", label: "Aset lancar", ind: 1 }); var al = bsGroup("AL", "Jumlah aset lancar", 2);
    NR.push({ t: "h", label: "Aset tidak lancar", ind: 1 }); var atl = bsGroup("ATL", "Jumlah aset tidak lancar", 2);
    var asetT = [al[0] + atl[0], al[1] + atl[1]];
    NR.push({ t: "g", label: "JUMLAH ASET", v: asetT });
    NR.push({ t: "h", label: "LIABILITAS DAN EKUITAS" });
    NR.push({ t: "h", label: "Liabilitas jangka pendek", ind: 1 }); var lpd = bsGroup("LPD", "Jumlah liabilitas jangka pendek", 2);
    NR.push({ t: "h", label: "Liabilitas jangka panjang", ind: 1 }); var lpj = bsGroup("LPJ", "Jumlah liabilitas jangka panjang", 2);
    var liabT = [lpd[0] + lpj[0], lpd[1] + lpj[1]];
    NR.push({ t: "s", label: "Jumlah liabilitas", v: liabT });
    NR.push({ t: "h", label: "Ekuitas", ind: 1 }); var ek = bsGroup("EK", "", 2);
    var ldAcc = L.book.idx.byPeran.labaditahan, lbAcc = L.book.idx.byPeran.lababerjalan;
    var ld = [eq1.ld + (ldAcc ? -v(b1, ldAcc.kode) : 0), eqP ? eqP.ld + (ldAcc ? -v(pb1, ldAcc.kode) : 0) : 0];
    var lb = [eq1.ltb + (lbAcc ? -v(b1, lbAcc.kode) : 0), eqP ? eqP.ltb + (lbAcc ? -v(pb1, lbAcc.kode) : 0) : 0];
    NR.push({ t: "a", label: ldAcc ? ldAcc.nama : "Laba ditahan", note: noteNo.EK, v: ld, ind: 2 });
    NR.push({ t: "a", label: lbAcc ? lbAcc.nama : "Laba tahun berjalan", note: noteNo.EK, v: lb, ind: 2 });
    var ekT = [ek[0] + ld[0] + lb[0], ek[1] + ld[1] + lb[1]];
    NR.push({ t: "s", label: "Jumlah ekuitas", v: ekT });
    var leT = [liabT[0] + ekT[0], liabT[1] + ekT[1]];
    NR.push({ t: "g", label: "JUMLAH LIABILITAS DAN EKUITAS", v: leT });
    var diff = round(asetT[0] - leT[0]), diffP = prv ? round(asetT[1] - leT[1]) : 0;

    /* ---- laba rugi ---- */
    function plRows(kel, a0, a1) { return list.filter(function (r) { return r.kel === kel; }).map(function (r) { return { r: r, c: nat(r, v(b1, r.kode) - v(b0, r.kode)), p: prv ? nat(r, v(pb1, r.kode) - v(pb0, r.kode)) : 0 }; }).filter(function (x) { return round(x.c) || round(x.p); }); }
    var LR = [];
    function plGroup(kel, head, totLabel) {
      var rs = plRows(kel), t = [0, 0];
      if (head) LR.push({ t: "h", label: head });
      rs.forEach(function (x) { t[0] += x.c; t[1] += x.p; LR.push({ t: "a", label: x.r.nama, note: noteNo[kel], v: [x.c, x.p], ind: 1 }); });
      if (totLabel) LR.push({ t: "s", label: totLabel, v: t });
      return t;
    }
    var pd = plGroup("PD", "Pendapatan usaha", "Jumlah pendapatan usaha");
    var bp = plGroup("BP", "Beban pokok proyek", "Jumlah beban pokok proyek");
    var lk = [pd[0] - bp[0], pd[1] - bp[1]]; LR.push({ t: "g", label: "LABA KOTOR", v: lk });
    var bu = plGroup("BU", "Beban usaha", "Jumlah beban usaha");
    var lu = [lk[0] - bu[0], lk[1] - bu[1]]; LR.push({ t: "g", label: "LABA USAHA", v: lu });
    var plp = plRows("PL"), bl = plRows("BL"), ll = [0, 0];
    if (plp.length || bl.length) {
      LR.push({ t: "h", label: "Pendapatan (beban) lain-lain" });
      plp.forEach(function (x) { ll[0] += x.c; ll[1] += x.p; LR.push({ t: "a", label: x.r.nama, note: noteNo.PL, v: [x.c, x.p], ind: 1 }); });
      bl.forEach(function (x) { ll[0] -= x.c; ll[1] -= x.p; LR.push({ t: "a", label: x.r.nama, note: noteNo.BL, v: [-x.c, -x.p], ind: 1 }); });
      LR.push({ t: "s", label: "Jumlah pendapatan (beban) lain-lain", v: ll });
    }
    var pf = plRows("PF"), pft = [sum(pf, function (x) { return x.c; }), sum(pf, function (x) { return x.p; })];
    pf.forEach(function (x) { LR.push({ t: "a", label: x.r.nama, note: noteNo.PF, v: [-x.c, -x.p] }); });
    var lsp = [lu[0] + ll[0] - pft[0], lu[1] + ll[1] - pft[1]]; LR.push({ t: "g", label: "LABA SEBELUM PAJAK PENGHASILAN", v: lsp });
    var pj = plRows("PJ"), pjt = [sum(pj, function (x) { return x.c; }), sum(pj, function (x) { return x.p; })];
    pj.forEach(function (x) { LR.push({ t: "a", label: x.r.nama, note: noteNo.PJ, v: [-x.c, -x.p] }); });
    var lb2 = [lsp[0] - pjt[0], lsp[1] - pjt[1]]; LR.push({ t: "g", label: "LABA (RUGI) BERSIH", v: lb2 });
    var ni = plSum(b1) - plSum(b0), niP = prv ? plSum(pb1) - plSum(pb0) : 0;

    /* ---- arus kas ---- */
    function cashOf(b) { var s = 0; list.forEach(function (r) { if (r.arus === "kas") s += v(b, r.kode); }); return s; }
    function cfIndirect(bA, bB, niX) {
      var g = { op: [], inv: [], fin: [] };
      list.forEach(function (r) {
        if (!BS[r.kel] || r.arus === "kas") return;
        var d = round(v(bB, r.kode) - v(bA, r.kode)); if (!d) return;
        var cat = r.arus || (r.kel === "ATL" ? "inv" : r.kel === "LPJ" || r.kel === "EK" ? "fin" : "op");
        var eff = -d, asset = r.kel === "AL" || r.kel === "ATL", lbl;
        if (r.peran === "akumpeny") lbl = "Penyusutan aset tetap";
        else if (cat === "op") lbl = (asset ? (eff > 0 ? "Penurunan " : "Kenaikan ") : (eff > 0 ? "Kenaikan " : "Penurunan ")) + r.nama.toLowerCase();
        else if (r.peran === "asettetap") lbl = eff < 0 ? "Perolehan aset tetap" : "Pelepasan aset tetap";
        else lbl = (eff > 0 ? (asset ? "Penurunan " : "Penerimaan ") : (asset ? "Kenaikan " : r.peran === "prive" ? "" : "Pembayaran ")) + (r.peran === "prive" ? "Prive / dividen" : r.nama.toLowerCase());
        g[cat].push({ label: lbl, v: eff, code: r.kode });
      });
      return g;
    }
    var gi = cfIndirect(b0, b1, ni), giP = prv ? cfIndirect(pb0, pb1, niP) : { op: [], inv: [], fin: [] };
    var AK = [];
    function cfMerge(a, bb) {
      var m = {}, order = [];
      a.forEach(function (x) { var k = x.code + x.label; if (!m[k]) { m[k] = { label: x.label, v: [0, 0] }; order.push(k); } m[k].v[0] += x.v; });
      bb.forEach(function (x) { var k = x.code + x.label; if (!m[k]) { m[k] = { label: x.label, v: [0, 0] }; order.push(k); } m[k].v[1] += x.v; });
      return order.map(function (k) { return m[k]; });
    }
    AK.push({ t: "h", label: "Arus kas dari aktivitas operasi" });
    AK.push({ t: "a", label: "Laba (rugi) bersih", v: [ni, niP], ind: 1 });
    AK.push({ t: "x", label: "Penyesuaian dan perubahan modal kerja:", ind: 1 });
    var opRows = cfMerge(gi.op, giP.op); opRows.forEach(function (x) { AK.push({ t: "a", label: x.label, v: x.v, ind: 2 }); });
    var opT = [ni + sum(gi.op, function (x) { return x.v; }), niP + sum(giP.op, function (x) { return x.v; })];
    AK.push({ t: "s", label: "Kas bersih dari aktivitas operasi", v: opT });
    AK.push({ t: "h", label: "Arus kas dari aktivitas investasi" });
    cfMerge(gi.inv, giP.inv).forEach(function (x) { AK.push({ t: "a", label: x.label, v: x.v, ind: 1 }); });
    var invT = [sum(gi.inv, function (x) { return x.v; }), sum(giP.inv, function (x) { return x.v; })];
    AK.push({ t: "s", label: "Kas bersih dari aktivitas investasi", v: invT });
    AK.push({ t: "h", label: "Arus kas dari aktivitas pendanaan" });
    cfMerge(gi.fin, giP.fin).forEach(function (x) { AK.push({ t: "a", label: x.label, v: x.v, ind: 1 }); });
    var finT = [sum(gi.fin, function (x) { return x.v; }), sum(giP.fin, function (x) { return x.v; })];
    AK.push({ t: "s", label: "Kas bersih dari aktivitas pendanaan", v: finT });
    var net = [opT[0] + invT[0] + finT[0], opT[1] + invT[1] + finT[1]];
    AK.push({ t: "g", label: "KENAIKAN (PENURUNAN) BERSIH KAS", v: net });
    var kasAwal = [cashOf(b0), prv ? cashOf(pb0) : 0], kasAkhir = [cashOf(b1), prv ? cashOf(pb1) : 0];
    AK.push({ t: "a", label: "Kas dan setara kas awal periode", v: kasAwal });
    AK.push({ t: "g", label: "KAS DAN SETARA KAS AKHIR PERIODE", v: kasAkhir });
    var cfDiff = round(kasAwal[0] + net[0] - kasAkhir[0]);

    // metode langsung (opsional)
    var cashCodes = {}; list.forEach(function (r) { if (r.arus === "kas") cashCodes[r.kode] = 1; });
    function dgroup(r) {
      var p = r.peran;
      if (r.arus === "inv" || r.kel === "ATL" && p !== "akumpeny") return "inv";
      if (r.arus === "fin" || r.kel === "LPJ" || r.kel === "EK") return "fin";
      if (/^(piutang|retensi|asetkontrak|umpelanggan|liabkontrak)$/.test(p) || r.kel === "PD") return "pelanggan";
      if (/^(utanggaji|bgaji|bupah)$/.test(p)) return "karyawan";
      if (/^(pph21|pph23|pph42|ppn|bpjs|pphdimuka)$/.test(p) || r.kel === "PF" || r.kel === "PJ") return "pajak";
      if (/^(utangusaha|utangsubkon|persediaan|uangmuka|wip)$/.test(p) || r.kel === "BP") return "pemasok";
      return "lain";
    }
    function direct(from, to) {
      var g = {};
      L.book.entries.forEach(function (e) {
        if (e.date < from || e.date > to) return;
        var c = 0, dom = null;
        e.lines.forEach(function (l) { if (cashCodes[l.a]) c += l.v; else if (!dom || Math.abs(l.v) > Math.abs(dom.v)) dom = l; });
        if (!c || !dom) return;
        var k = dgroup(info(dom.a)) + (c > 0 ? "+" : "-");
        g[k] = (g[k] || 0) + c;
      });
      return g;
    }
    var dg = direct(P.from, P.to), dgP = prv ? direct(prv.from, prv.to) : {};
    var DL = [["pelanggan+", "Penerimaan dari pelanggan"], ["pelanggan-", "Pengembalian kepada pelanggan"], ["pemasok-", "Pembayaran kepada pemasok, subkon & mandor"], ["pemasok+", "Penerimaan kembali dari pemasok"],
      ["karyawan-", "Pembayaran gaji & upah"], ["pajak-", "Pembayaran pajak & BPJS"], ["pajak+", "Restitusi pajak"], ["lain-", "Pembayaran beban usaha lain"], ["lain+", "Penerimaan operasi lain"]];
    var AL2 = [{ t: "h", label: "Arus kas dari aktivitas operasi" }], dop = [0, 0];
    DL.forEach(function (x) { var a = dg[x[0]] || 0, c = dgP[x[0]] || 0; if (round(a) || round(c)) { dop[0] += a; dop[1] += c; AL2.push({ t: "a", label: x[1], v: [a, c], ind: 1 }); } });
    AL2.push({ t: "s", label: "Kas bersih dari aktivitas operasi", v: dop });
    var dinv = [(dg["inv+"] || 0) + (dg["inv-"] || 0), (dgP["inv+"] || 0) + (dgP["inv-"] || 0)], dfin = [(dg["fin+"] || 0) + (dg["fin-"] || 0), (dgP["fin+"] || 0) + (dgP["fin-"] || 0)];
    AL2.push({ t: "s", label: "Kas bersih dari aktivitas investasi", v: dinv });
    AL2.push({ t: "s", label: "Kas bersih dari aktivitas pendanaan", v: dfin });
    AL2.push({ t: "g", label: "KENAIKAN (PENURUNAN) BERSIH KAS", v: [dop[0] + dinv[0] + dfin[0], dop[1] + dinv[1] + dfin[1]] });

    /* ---- perubahan ekuitas ---- */
    var ekAcc = list.filter(function (r) { return r.kel === "EK" && r.peran !== "labaditahan" && r.peran !== "lababerjalan" && (round(v(b1, r.kode)) || round(v(b0, r.kode))); });
    function retained(asOf) { var e2 = equityParts(asOf), b = L.bal(asOf); return e2.ld + e2.ltb - (ldAcc ? v(b, ldAcc.kode) : 0) - (lbAcc ? v(b, lbAcc.kode) : 0); }
    var cols = ekAcc.map(function (r) { return r.nama; }).concat(["Saldo laba", "Jumlah"]);
    var open = ekAcc.map(function (r) { return -v(b0, r.kode); }), close = ekAcc.map(function (r) { return -v(b1, r.kode); });
    var reO = retained(addDays(P.from, -1)), reC = retained(cur);
    function rowOf(label, arr, re, t) { var x = arr.concat([re]); x.push(sum(x)); return { t: t || "a", label: label, v: x }; }
    var PE = [rowOf("Saldo per " + tgl(addDays(P.from, -1)), open, reO, "s")];
    ekAcc.forEach(function (r, i) {
      var d = close[i] - open[i]; if (!round(d)) return;
      var z = ekAcc.map(function () { return 0; }); z[i] = d;
      PE.push(rowOf(r.peran === "prive" ? "Prive / dividen periode berjalan" : r.peran === "modal" ? (d >= 0 ? "Setoran modal" : "Penarikan modal") : "Perubahan " + r.nama.toLowerCase(), z, 0));
    });
    PE.push(rowOf("Laba (rugi) bersih periode berjalan", ekAcc.map(function () { return 0; }), ni));
    if (round(reC - reO - ni)) PE.push(rowOf("Koreksi saldo laba", ekAcc.map(function () { return 0; }), reC - reO - ni));
    PE.push(rowOf("Saldo per " + tgl(cur), close, reC, "g"));

    /* ---- neraca saldo ---- */
    var TB = [], tbd = 0, tbk = 0;
    list.forEach(function (r) { var x = round(v(b1, r.kode)); if (!x) return; if (x > 0) tbd += x; else tbk -= x; TB.push({ t: "a", label: r.kode + " · " + r.nama, v: [x > 0 ? x : 0, x < 0 ? -x : 0] }); });
    TB.push({ t: "g", label: "JUMLAH", v: [tbd, tbk] });

    return { NR: NR, LR: LR, AK: AK, AL2: AL2, PE: PE, peCols: cols, TB: TB, diff: diff, diffP: diffP, cfDiff: cfDiff, ni: ni, noteNo: noteNo, list: list, b1: b1, pb1: pb1, b0: b0, pb0: pb0, v: v, nat: nat, asetT: asetT, leT: leT };
  }

  function calkDefault(st, key) {
    var pol = {
      termin: "Pendapatan kontrak konstruksi diakui sebesar nilai pekerjaan pada tagihan progres yang disetujui (berdasarkan opname / berita acara kemajuan pekerjaan). Uang muka dari pemberi kerja dicatat sebagai liabilitas dan dipotong secara proporsional pada tiap tagihan progres. Retensi yang ditahan pemberi kerja dicatat sebagai piutang retensi.",
      progres: "Pendapatan kontrak konstruksi diakui dengan metode persentase penyelesaian: progres fisik opname terakhir yang disetujui dikali nilai kontrak (termasuk perubahan pekerjaan yang disetujui). Selisih dengan jumlah yang ditagih disajikan sebagai tagihan bruto kepada pemberi kerja (aset) atau kelebihan tagihan atas pendapatan (liabilitas).",
      selesai: "Pendapatan kontrak konstruksi diakui saat pekerjaan selesai, yaitu pada tanggal berita acara serah terima pertama (BAST-1) yang disetujui. Sebelum itu biaya proyek ditangguhkan sebagai pekerjaan dalam pelaksanaan, dan tagihan kepada pemberi kerja disajikan sebagai kelebihan tagihan atas pendapatan."
    };
    var T = {
      umum: st.entitas + " adalah " + (st.bentuk || "usaha").toLowerCase() + " yang bergerak di bidang jasa desain dan pembangunan (design & build)" + (st.alamat ? ", berkedudukan di " + st.alamat : "") + "." + (st.npwp ? " NPWP: " + st.npwp + "." : ""),
      dasar: "Laporan keuangan disusun berdasarkan Standar Akuntansi Keuangan Entitas Mikro, Kecil, dan Menengah (SAK EMKM) yang diterbitkan Dewan Standar Akuntansi Keuangan Ikatan Akuntan Indonesia. Dasar penyusunan adalah akrual dengan konsep biaya historis. Mata uang penyajian adalah Rupiah. Bila entitas tidak lagi memenuhi kriteria EMKM atau memilih standar yang lebih lengkap, entitas dapat beralih ke SAK Entitas Privat (SAK EP).",
      kebijakan: [
        "Pengakuan pendapatan. " + pol[st.pengakuan || "termin"],
        "Piutang usaha disajikan sebesar jumlah tagihan (termasuk PPN) dikurangi PPh final yang dipotong pemberi kerja dan pembayaran yang diterima.",
        st.biayaMaterial === "pembayaran" ? "Biaya material dibebankan saat dibayar." : "Biaya material dibebankan ke proyek saat diterima di lokasi (berita penerimaan barang), dengan liabilitas kepada pemasok sampai dibayar. Persediaan material di gudang dicatat lewat jurnal penyesuaian berdasarkan stok opname.",
        "Aset tetap dicatat sebesar biaya perolehan dan disusutkan dengan metode garis lurus selama umur manfaat yang tercatat di register aset, mulai bulan perolehan.",
        "Penghasilan dari jasa konstruksi dikenai PPh final Pasal 4 ayat (2). Beban pajak final diakui saat tagihan diterbitkan dan disajikan terpisah dari beban pajak penghasilan. SAK EMKM tidak mengatur pajak tangguhan.",
        "Imbalan kerja jangka pendek (gaji, upah, BPJS) diakui sebagai beban pada periode jasa diberikan."
      ].join("\n\n"),
      lain: ""
    };
    return T[key] || "";
  }

  /* =========================================================
     Halaman laporan perusahaan
     ========================================================= */
  function mountCompany(host) {
    var ps = { jenis: "tahun", tahun: today().slice(0, 4), bulan: today().slice(0, 7), q: Math.floor((+today().slice(5, 7) - 1) / 3) + 1, banding: true, auto: true, tab: "neraca", direct: false };
    var srv = { to: null, data: null, err: "", loading: false };
    var csvStore = {}, xlsxSheets = [];
    function rbox(id, title, no, date, meta, inner, opts) {   // + catatan cakupan di kepala cetak bila akses proyek terbatas
      return reportBox(id, title, no, date, limitedScope() ? meta.concat([["CATATAN", SCOPE_MSG]]) : meta, inner, opts);
    }

    function fetchProjects(to) {
      if (srv.to && srv.to >= to && (srv.data || srv.err)) return Promise.resolve();
      srv.loading = true; render();
      return fetch(S.apiUrl("summary.php?action=lapkeu&to=" + encodeURIComponent(to) + "&_=" + Date.now()), { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { s: r.status, j: j }; }); })
        .then(function (o) {
          srv.loading = false; srv.to = to;
          if (o.j && o.j.ok) { srv.data = o.j; srv.err = ""; }
          else { srv.data = null; srv.err = (o.j && o.j.message) || "Gagal memuat data proyek (kode " + o.s + ")."; }
        })
        .catch(function () { srv.loading = false; srv.to = to; srv.data = null; srv.err = "Tidak dapat terhubung ke server: data proyek tidak termuat."; });
    }

    function render() {
      if (srv.loading) { host.innerHTML = '<section class="panel"><p class="muted">Memuat data…</p></section>'; return; }
      var st = settings(), P = period(ps);
      var bundles = srv.data ? srv.data.projects || [] : [];
      var L = buildLedger(bundles, st, { company: true, auto: ps.auto !== false, horizon: P.to > today() ? P.to : today() });
      var R = companyReports(L, P, st);
      var cols = { note: true, vals: [P.short].concat(P.prev ? [P.prev.short] : []) };
      var colsNoNote = { note: false, vals: cols.vals };
      var cut = function (rows) { return P.prev ? rows : rows.map(function (r) { return Object.assign({}, r, { v: r.v ? [r.v[0]] : r.v }); }); };
      var ent = st.entitas, dateNo = P.to.replace(/-/g, "").slice(0, 6);
      var metaBase = [["ENTITAS", ent], ["SATUAN", "dalam Rupiah"]];
      var empty = !L.book.entries.length;
      var h = '<section class="panel lk-bar">' + periodForm(ps, false) + '<p class="muted small lk-state">' + esc(P.label) + (P.prev ? " · pembanding " + esc(P.prev.label) : "") +
        " · " + F.num(L.book.entries.length) + " jurnal (" + Object.keys(L.book.src).map(function (k) { return k + " " + L.book.src[k]; }).join(", ") + ")" + "</p>" +
        (window.DAXlsx ? '<p class="btn-row lk-xl"><button type="button" class="btn btn--sm" data-lk-xlsx>Unduh Excel (semua laporan)</button></p>' : "") +
        (srv.err ? '<p class="lk-warn">' + badge("warn", "Perhatian") + " " + esc(srv.err) + " Laporan hanya memuat jurnal umum serta data penggajian & aset.</p>" : "") + "</section>";
      if (R.diff || R.diffP) h += '<section class="panel lk-alert" role="alert">' + badge("bad", "Tidak seimbang") + " Aset ≠ Liabilitas + Ekuitas. Selisih " + F.rp(R.diff) + (R.diffP ? " (pembanding " + F.rp(R.diffP) + ")" : "") + ". Periksa jurnal umum dan bagan akun.</section>";
      else h += '<p class="lk-ok">' + badge("ok", "Seimbang") + " Aset " + F.rp(R.asetT[0]) + " = Liabilitas + Ekuitas " + F.rp(R.leT[0]) + (R.cfDiff ? " · " + badge("bad", "Arus kas selisih " + F.rp(R.cfDiff)) : "") + "</p>";
      if (limitedScope()) h += '<section class="panel lk-alert" role="note">' + badge("warn", "Sebagian") + " " + esc(SCOPE_MSG) + "</section>";
      if (empty) h += '<section class="panel lk-empty"><h2>Belum ada transaksi</h2><p>Laporan masih kosong. Mulai dari <a href="../jurnal/">Jurnal umum</a> (saldo awal dan setoran modal), atau setujui dokumen proyek (tagihan, pengeluaran, kas kecil) dan penggajian. Angka muncul otomatis.</p></section>';

      var TABS = [["neraca", "Posisi keuangan"], ["lr", "Laba rugi"], ["ak", "Arus kas"], ["pe", "Perubahan ekuitas"], ["calk", "CALK"], ["sumber", "Sumber data & asumsi"], ["atur", "Pengaturan"]];
      h += '<div class="lk-tabs" role="tablist">' + TABS.map(function (t) { return '<button type="button" role="tab" data-lk-tab="' + t[0] + '" aria-selected="' + (ps.tab === t[0]) + '">' + t[1] + "</button>"; }).join("") + "</div>";

      csvStore = { neraca: csvOf(cut(R.NR), cols), lr: csvOf(cut(R.LR), cols), ak: csvOf(cut(R.AK), colsNoNote), pe: csvOf(R.PE, { note: false, vals: R.peCols }), ns: csvOf(R.TB, { note: false, vals: ["Debit", "Kredit"] }) };
      xlsxSheets = [["Posisi keuangan", csvStore.neraca], ["Laba rugi", csvStore.lr], ["Arus kas", csvStore.ak], ["Perubahan ekuitas", csvStore.pe], ["Neraca saldo", csvStore.ns]];
      var noteLine = '<p class="report__note">Catatan atas laporan keuangan merupakan bagian yang tidak terpisahkan dari laporan ini.</p>';
      if (ps.tab === "neraca") {
        csvStore.neraca = csvOf(cut(R.NR), cols);
        h += rbox("lk-neraca", "LAPORAN POSISI KEUANGAN", "LK-NRC-" + dateNo, P.to, [["ENTITAS", ent], ["PER TANGGAL", tgl(P.to) + (P.prev ? " dan " + tgl(P.prev.to) : "")], ["SATUAN", "dalam Rupiah"]],
          stmtTable(cut(R.NR), cols) + ((R.diff || R.diffP) ? '<p class="report__note lk-bad">Laporan tidak seimbang: selisih ' + esc(F.rp(R.diff)) + ".</p>" : "") + noteLine, { csv: "neraca" });
      } else if (ps.tab === "lr") {
        csvStore.lr = csvOf(cut(R.LR), cols);
        h += rbox("lk-lr", "LAPORAN LABA RUGI", "LK-LR-" + dateNo, P.to, [["ENTITAS", ent], ["PERIODE", P.label + " (" + tgl(P.from) + " – " + tgl(P.to) + ")"], ["SATUAN", "dalam Rupiah"]], stmtTable(cut(R.LR), cols) + noteLine, { csv: "lr" });
      } else if (ps.tab === "ak") {
        var useD = ps.direct;
        csvStore.ak = csvOf(cut(useD ? R.AL2 : R.AK), colsNoNote);
        h += '<p class="lk-switch"><label class="lk-check"><input type="checkbox" data-lk-direct' + (useD ? " checked" : "") + "> Metode langsung (bawaan: tidak langsung)</label></p>";
        h += rbox("lk-ak", "LAPORAN ARUS KAS", "LK-AK-" + dateNo, P.to, [["ENTITAS", ent], ["PERIODE", P.label], ["METODE", useD ? "Langsung" : "Tidak langsung"], ["SATUAN", "dalam Rupiah"]],
          stmtTable(cut(useD ? R.AL2 : R.AK), colsNoNote) + (useD ? '<p class="report__note">Metode langsung: arus kas tiap jurnal dikelompokkan menurut akun lawan terbesar. Rekonsiliasi dengan laba bersih ada di metode tidak langsung.</p>' : "") +
          (R.cfDiff ? '<p class="report__note lk-bad">Kas awal + kenaikan bersih ≠ kas akhir (selisih ' + esc(F.rp(R.cfDiff)) + ").</p>" : ""), { csv: "ak" });
      } else if (ps.tab === "pe") {
        var pc = { note: false, vals: R.peCols };
        csvStore.pe = csvOf(R.PE, pc);
        h += rbox("lk-pe", "LAPORAN PERUBAHAN EKUITAS", "LK-PE-" + dateNo, P.to, [["ENTITAS", ent], ["PERIODE", P.label], ["SATUAN", "dalam Rupiah"]], stmtTable(R.PE, pc) +
          '<p class="report__note">Saldo laba = laba ditahan + laba tahun berjalan. SAK EMKM tidak mewajibkan laporan ini; disajikan atas permintaan pemilik.</p>', { csv: "pe" });
      } else if (ps.tab === "calk") {
        h += calkHtml(R, P, st, cols, cut, dateNo);
      } else if (ps.tab === "sumber") {
        csvStore.ns = csvOf(R.TB, { note: false, vals: ["Debit", "Kredit"] });
        h += sourcesHtml(L, st, srv, bundles, true) + '<section class="panel"><h2>Neraca saldo per ' + esc(tgl(P.to)) + '</h2><p class="btn-row"><button type="button" class="btn btn--sm" data-lk-csv="ns">Unduh CSV</button></p>' + stmtTable(R.TB, { note: false, vals: ["Debit", "Kredit"] }) + "</section>";
      } else if (ps.tab === "atur") {
        h += settingsHtml(st);
      }
      host.innerHTML = h;
      if (window.DAReport) DAReport.decorate(host);
    }

    function calkHtml(R, P, st, cols, cut, dateNo) {
      var ed = canEditBooks(), parts = [["umum", "1. Informasi umum"], ["dasar", "2. Dasar penyusunan"], ["kebijakan", "3. Ikhtisar kebijakan akuntansi"]];
      var inner = parts.map(function (p) {
        var txt = st.calk[p[0]] || calkDefault(st, p[0]);
        return "<h3>" + esc(p[1]) + "</h3>" + txt.split(/\n{2,}/).map(function (para) { return "<p>" + esc(para).replace(/\n/g, "<br>") + "</p>"; }).join("");
      }).join("");
      var csv = [["Catatan", "Akun", P.short].concat(P.prev ? [P.prev.short] : [])];
      KEL.forEach(function (k) {
        var no = R.noteNo[k[0]]; if (!no) return;
        var bs = !!BS[k[0]], rows = R.list.filter(function (r) { return r.kel === k[0]; }).map(function (r) {
          var c = bs ? R.nat(r, R.v(R.b1, r.kode)) : R.nat(r, R.v(R.b1, r.kode) - R.v(R.b0, r.kode));
          var pv = P.prev ? (bs ? R.nat(r, R.v(R.pb1, r.kode)) : R.nat(r, R.v(R.pb1, r.kode) - R.v(R.pb0, r.kode))) : 0;
          return { t: "a", label: r.kode + " " + r.nama, v: [c, pv] };
        }).filter(function (x) { return round(x.v[0]) || round(x.v[1]); });
        if (k[0] === "EK") rows.push({ t: "a", label: "Saldo laba (laba ditahan + laba tahun berjalan)", v: [0, 0], skip: true });
        rows = rows.filter(function (x) { return !x.skip; });
        if (!rows.length) return;
        var t = [sum(rows, function (x) { return x.v[0]; }), sum(rows, function (x) { return x.v[1]; })];
        rows.push({ t: "s", label: "Jumlah", v: t });
        rows.forEach(function (x) { csv.push([no, x.label, round(x.v[0])].concat(P.prev ? [round(x.v[1])] : [])); });
        inner += "<h3>" + esc(no + ". " + k[1]) + "</h3>" + stmtTable(cut(rows), { note: false, vals: cols.vals });
      });
      var lain = st.calk.lain || "";
      if (lain) inner += "<h3>" + esc(String(Object.keys(R.noteNo).length + 4) + ". Informasi lain") + "</h3>" + lain.split(/\n{2,}/).map(function (para) { return "<p>" + esc(para).replace(/\n/g, "<br>") + "</p>"; }).join("");
      csvStore.calk = csv;
      var h = rbox("lk-calk", "CATATAN ATAS LAPORAN KEUANGAN", "LK-CALK-" + dateNo, P.to, [["ENTITAS", st.entitas], ["PERIODE", P.label], ["SATUAN", "dalam Rupiah"]], inner, { csv: "calk" });
      if (ed) {
        h += '<section class="panel"><h2>Sunting teks CALK</h2><p class="muted small">Kosongkan kolom untuk kembali ke teks bawaan yang mengikuti pengaturan. Catatan angka (4 dst.) dibuat otomatis dari saldo akun.</p><form class="lk-form" data-lk-calk>' +
          parts.concat([["lain", "Informasi lain (opsional)"]]).map(function (p) {
            return '<div class="field field--full"><label for="lk-c-' + p[0] + '">' + esc(p[1]) + '</label><textarea id="lk-c-' + p[0] + '" name="' + p[0] + '" rows="5" placeholder="' + esc(calkDefault(st, p[0]).slice(0, 140)) + '">' + esc(st.calk[p[0]] || "") + "</textarea></div>";
          }).join("") + '<p class="btn-row"><button type="submit" class="btn btn--primary">Simpan teks CALK</button></p></form></section>';
      }
      return h;
    }

    function settingsHtml(st) {
      var ed = canEditBooks(), dis = ed ? "" : " disabled";
      function opt(list, val) { return list.map(function (o) { o = typeof o === "object" ? o : { value: o, label: o }; return '<option value="' + esc(o.value) + '"' + (String(val) === String(o.value) ? " selected" : "") + ">" + esc(o.label) + "</option>"; }).join(""); }
      return '<section class="panel"><h2>Entitas & kebijakan akuntansi</h2>' + (ed ? "" : '<p class="muted small">Hanya CEO atau Head Finance yang dapat mengubah pengaturan.</p>') +
        '<form class="lk-form grid grid-2" data-lk-settings>' +
        '<div class="field"><label for="lk-s-ent">Nama entitas</label><input id="lk-s-ent" name="entitas" value="' + esc(st.entitas) + '"' + dis + "></div>" +
        '<div class="field"><label for="lk-s-bentuk">Bentuk usaha</label><select id="lk-s-bentuk" name="bentuk"' + dis + ">" + opt(BENTUK, st.bentuk) + "</select></div>" +
        '<div class="field"><label for="lk-s-alamat">Alamat</label><input id="lk-s-alamat" name="alamat" value="' + esc(st.alamat) + '"' + dis + "></div>" +
        '<div class="field"><label for="lk-s-npwp">NPWP</label><input id="lk-s-npwp" name="npwp" inputmode="numeric" value="' + esc(st.npwp) + '"' + dis + "></div>" +
        '<div class="field field--full"><label for="lk-s-pg">Pengakuan pendapatan kontrak</label><select id="lk-s-pg" name="pengakuan"' + dis + ">" + opt(PENGAKUAN, st.pengakuan) + '</select><span class="hint">Bawaan: per tagihan progres disetujui. Persentase penyelesaian memakai progres opname disetujui × nilai kontrak (termasuk CCO disetujui).</span></div>' +
        '<div class="field"><label for="lk-s-bm">Biaya material</label><select id="lk-s-bm" name="biayaMaterial"' + dis + ">" + opt([{ value: "penerimaan", label: "Saat diterima (PNR) → utang usaha" }, { value: "pembayaran", label: "Saat dibayar (BYR)" }], st.biayaMaterial) + "</select></div>" +
        '<div class="field"><label for="lk-s-kas">Akun kas transaksi otomatis</label><select id="lk-s-kas" name="akunKas"' + dis + ">" + opt([{ value: "bank", label: "Bank" }, { value: "kas", label: "Kas" }], st.akunKas) + "</select></div>" +
        '<label class="lk-check field--full"><input type="checkbox" name="asetPerolehan"' + (st.asetPerolehan !== false ? " checked" : "") + dis + "> Bukukan perolehan aset dari register aset (kredit kas). Matikan bila pembelian aset sudah dicatat lewat jurnal umum.</label>" +
        (ed ? '<p class="btn-row field--full"><button type="submit" class="btn btn--primary">Simpan pengaturan</button></p>' : "") + "</form></section>";
    }

    host.addEventListener("change", function (e) {
      var f = e.target.closest("[data-lk-period]");
      if (f) { readPeriodForm(f, ps); go(); return; }
      if (e.target.matches("[data-lk-direct]")) { ps.direct = e.target.checked; render(); }
    });
    host.addEventListener("click", function (e) {
      var t = e.target.closest("[data-lk-tab]");
      if (t) { ps.tab = t.getAttribute("data-lk-tab"); render(); return; }
      var c = e.target.closest("[data-lk-csv]");
      if (c) { var k = c.getAttribute("data-lk-csv"); if (csvStore[k]) downloadCsv("laporan-keuangan-" + k + "-" + period(ps).to + ".csv", csvStore[k]); }
      if (e.target.closest("[data-lk-xlsx]")) downloadXlsx("laporan-keuangan-" + period(ps).to + ".xlsx", xlsxSheets.concat(csvStore.calk ? [["CALK", csvStore.calk]] : []));
    });
    host.addEventListener("submit", function (e) {
      var f = e.target;
      if (f.matches("[data-lk-settings]")) {
        e.preventDefault(); if (!canEditBooks()) return;
        var el = f.elements;
        saveSettings({ entitas: el.entitas.value.trim(), bentuk: el.bentuk.value, alamat: el.alamat.value.trim(), npwp: el.npwp.value.trim(), pengakuan: el.pengakuan.value, biayaMaterial: el.biayaMaterial.value, akunKas: el.akunKas.value, asetPerolehan: el.asetPerolehan.checked });
        toast("Pengaturan disimpan.", "ok"); render();
      } else if (f.matches("[data-lk-calk]")) {
        e.preventDefault(); if (!canEditBooks()) return;
        var c = {}; ["umum", "dasar", "kebijakan", "lain"].forEach(function (k) { c[k] = f.elements[k].value.trim(); });
        saveSettings({ calk: c }); toast("Teks CALK disimpan.", "ok"); render();
      } else if (f.matches("[data-lk-period]")) e.preventDefault();
    });
    function go() { var P = period(ps); fetchProjects(P.to).then(render); }
    S.on("docs", function (d) { if (!d || d.project === "_global" || d.sync) render(); });
    go();
  }

  /* ---------------- panel sumber data & asumsi ---------------- */
  function sourcesHtml(L, st, srv, bundles, company) {
    var pg = (PENGAKUAN.filter(function (p) { return p.value === st.pengakuan; })[0] || PENGAKUAN[0]).label;
    var map = [
      ["INV tagihan termin (disetujui)", "Dr Piutang usaha (DPP + PPN) · Cr Pendapatan (DPP) · Cr Utang PPN. PPh 4(2) yang dipotong klien: Dr Beban pajak final · Cr Piutang. Pembayaran: Dr Bank · Cr Piutang pada tanggal diterima."],
      ["BIL paket tagihan (disetujui)", "Uang muka: Cr Uang muka pelanggan. Progres: Cr Pendapatan (nilai pekerjaan bruto), Dr Uang muka pelanggan (potongan pro-rata), Dr Piutang retensi (retensi ditahan). Pelepasan retensi: Cr Piutang retensi. PPh final: Dr Beban pajak final · Cr Piutang (klien badan memotong) atau Cr Utang PPh 4(2) (disetor sendiri)."],
      ["PNR penerimaan barang", st.biayaMaterial === "pembayaran" ? "Tidak dibukukan (pengaturan: biaya material saat dibayar)." : "Dr Beban material · Cr Utang usaha, nilai = volume diterima × harga PO (termasuk PPN PO secara proporsional)."],
      ["BYR pengeluaran", "Ber-ref. PO: Dr Utang usaha. Ber-ref. UPH disetujui: Dr Utang gaji & upah. Lainnya per kategori: Material, Alat, SMKK (K3), Subkon, Umum → beban pokok proyek. Cr " + (st.akunKas === "kas" ? "Kas" : "Bank") + "."],
      ["BYT opname tukang", "Harian/Borongan: Dr Beban upah proyek (bruto) · Cr Uang muka & kasbon (potongan kasbon) · Cr Utang retensi mandor (retensi) · Cr " + (st.akunKas === "kas" ? "Kas" : "Bank") + " (neto dibayarkan)."],
      ["UPH upah mingguan", "Dr Beban upah proyek · Cr Utang gaji & upah (lunas saat BYR/BYT ber-ref. UPH)."],
      ["KAS kas kecil", "Pengisian: Dr Kas kecil · Cr Bank. Tiap baris pengeluaran: Dr beban proyek sesuai kategori · Cr Kas kecil. Saldo awal kas kecil di dokumen pertama tidak dibukukan (catat lewat jurnal saldo awal)."],
      ["MDR opname mandor", "Dr Beban subkon & mandor (bruto) · Cr Uang muka & kasbon (potongan kasbon) · Cr Utang subkon & mandor (retensi mandor) · Cr Bank (dibayar)."],
      ["KSB kasbon / LBR lembur", "Kasbon: Dr Uang muka & kasbon · Cr Bank. Lembur: Dr Beban upah · Cr Bank (dianggap dibayar pada tanggal lembur)."],
      ["Pengakuan pendapatan", pg + (st.pengakuan === "termin" ? "." : ". Penyesuaian dihitung per tanggal laporan: selisih target dengan pendapatan yang sudah ditagih → Tagihan bruto kepada pemberi kerja / Kelebihan tagihan.") + " Nilai kontrak dari KTR disetujui (bila tidak ada: nilai proyek) + CCO disetujui."]
    ];
    if (company) map = map.concat([
      ["GAJI penggajian (disetujui / dibayar)", "Akhir bulan periode: Dr Beban gaji (total biaya perusahaan termasuk BPJS perusahaan) · Cr Utang PPh 21 · Cr Utang BPJS (karyawan + perusahaan) · Cr Utang gaji (gaji bersih) · potongan lain → Cr Uang muka & kasbon. Status dibayar: Dr Utang gaji · Cr Bank pada tanggal bayar."],
      ["ASET register aset", (st.asetPerolehan !== false ? "Perolehan: Dr Aset tetap · Cr Bank. " : "Perolehan tidak dibukukan (dicatat lewat jurnal umum). ") + "Penyusutan garis lurus (nilai − residu) ÷ umur bulan, mulai bulan perolehan, dibukukan tiap akhir bulan. Status Dijual/Dihapus dengan tanggal pelepasan: aset dan akumulasi dihapus, sisa nilai buku ke rugi pelepasan."],
      ["JU jurnal umum", "Hanya yang disetujui. Saldo awal, setoran modal, pinjaman, beban kantor, setoran pajak, dan persediaan akhir dicatat di sini."]
    ]);
    var assume = [
      "Hanya dokumen berstatus disetujui yang dihitung; draf dan yang dikembalikan diabaikan.",
      "PPh final 4(2) dibebankan saat tagihan terbit, termasuk tagihan uang muka.",
      "PPN keluaran dicatat sebagai utang PPN; PPN masukan atas PO tidak dikreditkan (masuk ke biaya material).",
      "Setoran pajak (PPN, PPh 21, PPh 4(2) disetor sendiri), BPJS, dan pembayaran retensi mandor belum punya dokumen sumber: catat lewat jurnal umum.",
      "Pendapatan proyek 'Desain saja' masuk Pendapatan jasa desain; proyek lain ke Pendapatan jasa konstruksi.",
      "Laba ditahan = akumulasi laba sebelum 1 Januari tahun laporan; tidak ada jurnal penutup yang disimpan."
    ];
    var h = '<section class="panel"><h2>Sumber data & asumsi</h2>';
    if (company) h += '<p class="small">' + (srv.data ? "Data proyek: " + F.num((srv.data.projects || []).length) + " proyek yang boleh Anda akses, " + F.num(srv.data.docCount || 0) + " dokumen disetujui s.d. " + esc(F.date(srv.data.to)) + "." : esc(srv.err || "Data proyek belum termuat.")) +
      (L.book.juPending ? " " + F.num(L.book.juPending) + " jurnal umum belum disetujui (tidak dihitung)." : "") + "</p>";
    h += '<div class="table-wrap"><table class="table lk-src"><thead><tr><th>Sumber</th><th>Pemetaan ke akun</th></tr></thead><tbody>' +
      map.map(function (m) { return "<tr><td>" + esc(m[0]) + "</td><td>" + esc(m[1]) + "</td></tr>"; }).join("") + "</tbody></table></div>";
    h += "<h3>Asumsi</h3><ul class=\"lk-list\">" + assume.map(function (a) { return "<li>" + esc(a) + "</li>"; }).join("") + "</ul>";
    var projNoKtr = bundles.filter(function (b) { return !contractInfo(b).fromKtr; }).map(function (b) { return b.code; });
    var warn = L.book.warn.slice();
    if (st.pengakuan !== "termin" && projNoKtr.length) warn.push("Tanpa kontrak (KTR) disetujui, nilai kontrak memakai nilai proyek: " + projNoKtr.join(", ") + ".");
    h += "<h3>Peringatan data</h3>" + (warn.length ? '<ul class="lk-list">' + warn.slice(0, 60).map(function (w) { return "<li>" + esc(w) + "</li>"; }).join("") + (warn.length > 60 ? "<li>… dan " + (warn.length - 60) + " lainnya</li>" : "") + "</ul>" : '<p class="muted small">Tidak ada.</p>');
    return h + "</section>";
  }

  /* =========================================================
     Laporan keuangan proyek (proyek aktif, data lokal DAStore)
     ========================================================= */
  var PTYPES = ["INV", "BIL", "BYR", "BYT", "KAS", "MDR", "LBR", "KSB", "UPH", "PO", "PNR", "KTR", "CCO", "OPN", "BA"];
  function localBundle() {
    var p = S.project() || {}, docs = {};
    PTYPES.forEach(function (t) { docs[t] = S.docs.list({ type: t, scope: "project", status: ["disetujui", "aktif"] }); });
    return { code: p.code || "", name: p.name || "", scope: p.scope || "", value: num(p.value), docs: docs };
  }
  function mountProject(host) {
    var ps = { jenis: "proyek", to: today(), tahun: today().slice(0, 4), bulan: today().slice(0, 7), q: 1, banding: false };
    var csvStore = {}, xlsxSheets = [];
    function render() {
      if (!S.project()) { host.innerHTML = '<section class="panel"><p class="muted">Pilih proyek aktif di bilah atas.</p></section>'; return; }
      var st = settings(), P = period(ps), b = localBundle(), L = buildLedger([b], st, { company: false });
      var to = P.to, b1 = L.bal(to), b0 = L.bal(addDays(P.from, -1)), idx = L.book.idx;
      function bal(role, bb) { var r = idx.byPeran[role]; return r ? (bb || b1)[r.kode] || 0 : 0; }
      function per(code) { return (b1[code] || 0) - (b0[code] || 0); }
      var ci = contractInfo(b), K = contractValue(ci, to), cco = K - ci.base;
      var revCode = L.book.code(revAcct(b)), revCum = -(b1[revCode] || 0), revPer = -per(revCode);
      var inv = (b.docs.INV || []), bil = (b.docs.BIL || []);
      function upto(d, k) { var x = isoDate(d.data[k || "date"]); return x && x <= to; }
      var billed = sum(inv.filter(function (d) { return upto(d); }), function (d) { return d.data.nilai; }) + sum(bil.filter(function (d) { return upto(d); }), function (d) { return d.data.dpp; });
      var cashCodes = {}; idx.rows.forEach(function (r) { if (r.arus === "kas") cashCodes[r.kode] = 1; });
      var months = {}, cin = 0, cout = 0;
      L.book.entries.forEach(function (e) {
        if (e.date > to) return;
        var c = 0; e.lines.forEach(function (l) { if (cashCodes[l.a]) c += l.v; });
        if (!c) return;
        // transfer internal bank → kas kecil tidak dihitung
        if (e.lines.every(function (l) { return cashCodes[l.a]; })) return;
        var m = months[e.date.slice(0, 7)] || (months[e.date.slice(0, 7)] = { in: 0, out: 0 });
        if (c > 0) { m.in += c; cin += c; } else { m.out -= c; cout -= c; }
      });
      var piutang = bal("piutang"), retensi = bal("retensi"), um = -bal("umpelanggan"), asetK = bal("asetkontrak"), liabK = -bal("liabkontrak"), wip = bal("wip");
      var bpRows = idx.rows.filter(function (r) { return r.kel === "BP"; }).map(function (r) { return { r: r, cum: b1[r.kode] || 0, per: per(r.kode) }; });
      var costCum = sum(bpRows, function (x) { return x.cum; }), costPer = sum(bpRows, function (x) { return x.per; });
      var pphCode = L.book.code("@pphfinal"), pphCum = b1[pphCode] || 0, pphPer = per(pphCode);
      var rab = window.DACalc ? DACalc.rabTotal() : 0;
      var rapDirectVal = window.DACalc ? sum(DACalc.rabItems(), function (it) { return it.jmlRAP; }) : 0;
      var rap = (window.DAPlus && DAPlus.btlCalc) ? (DAPlus.btlCalc().rapTotal || rapDirectVal) : rapDirectVal;
      var rate = window.DATax ? DATax.pphPct() : null;
      var est = rate == null ? null : round(revCum * rate / 100);
      var isAll = ps.jenis === "proyek";
      var lbl = isAll ? "s.d. " + F.dateShort(to) : P.short;

      var h = '<section class="panel lk-bar">' + periodForm(ps, true) + '<p class="muted small lk-state">' + esc(b.code + " · " + b.name) + " · " + esc(P.label) + " · " + F.num(L.book.entries.length) + " jurnal otomatis dari dokumen disetujui.</p>" +
        (window.DAXlsx ? '<p class="btn-row lk-xl"><button type="button" class="btn btn--sm" data-lk-xlsx>Unduh Excel</button></p>' : "") + "</section>";
      if (!L.book.entries.length && !K) h += '<section class="panel lk-empty"><h2>Belum ada data keuangan proyek</h2><p>Angka muncul setelah kontrak, tagihan (BIL/INV), pengeluaran (BYR), opname tukang (BYT), kas kecil, upah, dan opname mandor disetujui.</p></section>';

      // ringkasan kontrak & tagihan
      var KR = [
        { t: "a", label: "Nilai kontrak awal" + (ci.fromKtr ? " (" + ci.ktrNo + ")" : " (nilai proyek, belum ada KTR disetujui)"), v: [ci.base] },
        { t: "a", label: "Adendum / CCO disetujui", v: [cco] },
        { t: "s", label: "Nilai kontrak revisi", v: [K] },
        { t: "a", label: "Pendapatan diakui kumulatif", v: [revCum] },
        { t: "a", label: "Persentase pendapatan diakui terhadap kontrak (%)", v: [K ? F.num(revCum / K * 100, 2) : "-"], raw: true },
        { t: "a", label: "Ditagih kumulatif (DPP, tanpa PPN)", v: [billed] },
        { t: "a", label: "Kas diterima dari pemberi kerja", v: [sum(L.book.entries.filter(function (e) { return e.date <= to && (e.src === "BIL" || e.src === "INV"); }), function (e) { return sum(e.lines.filter(function (l) { return cashCodes[l.a]; }), function (l) { return l.v; }); })] },
        { t: "a", label: "Piutang usaha", v: [piutang] },
        { t: "a", label: "Piutang retensi", v: [retensi] },
        { t: "a", label: "Uang muka pelanggan belum dipotong", v: [um] }
      ];
      if (asetK) KR.push({ t: "a", label: "Tagihan bruto kepada pemberi kerja", v: [asetK] });
      if (liabK) KR.push({ t: "a", label: "Kelebihan tagihan atas pendapatan", v: [liabK] });
      if (wip) KR.push({ t: "a", label: "Pekerjaan dalam pelaksanaan (biaya ditangguhkan)", v: [wip] });
      var c1 = { note: false, vals: ["s.d. " + F.dateShort(to)] };

      // biaya per kategori vs anggaran
      var costTbl = '<div class="lk-wrap"><table class="lk-table"><thead><tr><th scope="col">Kategori</th><th scope="col" class="num">Realisasi</th><th scope="col" class="num">% biaya</th></tr></thead><tbody>' +
        bpRows.map(function (x) { return '<tr class="lk-a"><th scope="row">' + esc(x.r.nama) + '</th><td class="num">' + n0(x.cum) + '</td><td class="num">' + (costCum ? F.num(x.cum / costCum * 100, 1) : "-") + "</td></tr>"; }).join("") +
        '<tr class="lk-s"><th scope="row">Jumlah biaya proyek</th><td class="num">' + n0(costCum) + '</td><td class="num">' + (costCum ? "100" : "-") + "</td></tr>" +
        '<tr class="lk-a"><th scope="row">Anggaran RAP (acuan pelaksanaan)</th><td class="num">' + (rap ? n0(rap) : "—") + '</td><td class="num">' + (rap ? F.num(costCum / rap * 100, 1) : "-") + "</td></tr>" +
        '<tr class="lk-a"><th scope="row">Sisa anggaran RAP</th><td class="num">' + (rap ? n0(rap - costCum) : "—") + '</td><td class="num"></td></tr>' +
        '<tr class="lk-a"><th scope="row">Nilai RAB</th><td class="num">' + (rab ? n0(rab) : "—") + '</td><td class="num">' + (rab ? F.num(costCum / rab * 100, 1) : "-") + "</td></tr></tbody></table></div>" +
        '<p class="report__note">Anggaran per kategori tidak tersedia di RAP; perbandingan dilakukan pada total. Biaya kantor (overhead) tidak dialokasikan ke proyek.</p>';
      var csvCost = [["Kategori", "Realisasi", "% biaya"]].concat(bpRows.map(function (x) { return [x.r.nama, round(x.cum), costCum ? +(x.cum / costCum * 100).toFixed(1) : ""]; }), [["Jumlah biaya proyek", round(costCum), ""], ["Anggaran RAP", round(rap), ""], ["Nilai RAB", round(rab), ""]]);

      // laba rugi proyek
      var PL = [{ t: "a", label: "Pendapatan diakui", v: [revPer] }, { t: "h", label: "Beban pokok proyek" }];
      bpRows.forEach(function (x) { if (round(x.per)) PL.push({ t: "a", label: x.r.nama, v: [x.per], ind: 1 }); });
      PL.push({ t: "s", label: "Jumlah beban pokok", v: [costPer] });
      var gp = revPer - costPer;
      PL.push({ t: "g", label: "LABA KOTOR PROYEK", v: [gp] });
      PL.push({ t: "a", label: "Margin kotor (%)", v: [revPer ? F.num(gp / revPer * 100, 2) : "-"], raw: true });
      PL.push({ t: "a", label: "Beban pajak final PPh 4(2) tercatat", v: [-pphPer] });
      PL.push({ t: "g", label: "LABA PROYEK SETELAH PAJAK FINAL", v: [gp - pphPer] });
      var plc = { note: false, vals: [lbl] };

      // arus kas per bulan
      var mk = Object.keys(months).sort(), cum = 0;
      var CF = mk.map(function (k) { var m = months[k]; cum += m.in - m.out; return { t: "a", label: monthLabel(k), v: [m.in, m.out, m.in - m.out, cum] }; });
      CF.push({ t: "g", label: "Jumlah", v: [cin, cout, cin - cout, cin - cout] });
      var cfc = { note: false, vals: ["Kas masuk", "Kas keluar", "Bersih", "Kumulatif"] };

      // PPh final
      var TX = [
        { t: "a", label: "Pendapatan diakui kumulatif", v: [revCum] },
        { t: "a", label: "Tarif PPh final 4(2) dari profil pajak proyek (%)", v: [rate == null ? "profil pajak tidak termuat" : F.num(rate, 2)], raw: true },
        { t: "a", label: "Estimasi PPh final atas pendapatan diakui", v: [est == null ? "-" : est], raw: est == null },
        { t: "a", label: "PPh final sudah dibebankan (dari tagihan)", v: [pphCum] },
        { t: "s", label: "Selisih estimasi (belum dibebankan)", v: [est == null ? "-" : est - pphCum], raw: est == null }
      ];

      csvStore = { kontrak: csvOf(KR, c1), biaya: csvCost, lr: csvOf(PL, plc), kas: csvOf(CF, cfc), pajak: csvOf(TX, c1) };
      xlsxSheets = [["Kontrak & tagihan", csvStore.kontrak], ["Biaya vs anggaran", csvStore.biaya], ["Laba rugi proyek", csvStore.lr], ["Arus kas per bulan", csvStore.kas], ["PPh final", csvStore.pajak]];
      var meta = [["PERIODE", P.label], ["SATUAN", "dalam Rupiah"]];
      var dn = to.replace(/-/g, "").slice(0, 6);
      var inner = "<h3>1. Kontrak, tagihan & piutang</h3>" + stmtTable(KR, c1) + '<p class="btn-row no-print"><button type="button" class="btn btn--sm" data-lk-csv="kontrak">CSV</button></p>' +
        "<h3>2. Biaya per kategori vs anggaran</h3>" + costTbl + '<p class="btn-row no-print"><button type="button" class="btn btn--sm" data-lk-csv="biaya">CSV</button></p>' +
        "<h3>3. Laba rugi proyek</h3>" + stmtTable(PL, plc) + '<p class="btn-row no-print"><button type="button" class="btn btn--sm" data-lk-csv="lr">CSV</button></p>' +
        "<h3>4. Arus kas proyek per bulan</h3>" + (mk.length ? stmtTable(CF, cfc) : '<p class="muted small">Belum ada kas masuk/keluar.</p>') + '<p class="btn-row no-print"><button type="button" class="btn btn--sm" data-lk-csv="kas">CSV</button></p>' +
        "<h3>5. PPh final 4(2)</h3>" + stmtTable(TX, c1) + '<p class="btn-row no-print"><button type="button" class="btn btn--sm" data-lk-csv="pajak">CSV</button></p>' +
        '<p class="report__note">Pengakuan pendapatan: ' + esc((PENGAKUAN.filter(function (p) { return p.value === st.pengakuan; })[0] || PENGAKUAN[0]).label) + ". Hanya dokumen disetujui. Estimasi PPh final adalah acuan; angka resmi mengikuti bukti potong / setoran.</p>";
      h += reportBox("lk-proyek", "LAPORAN KEUANGAN PROYEK", "LK-" + (b.code || "PRY") + "-" + dn, to, meta, inner, { project: true, sign: "Disusun oleh|Finance;Diperiksa oleh|Project Manager;Disetujui oleh|Pimpinan" });
      h += sourcesHtml(L, st, null, [b], false);
      host.innerHTML = h;
      if (window.DAReport) DAReport.decorate(host);
    }
    host.addEventListener("change", function (e) { var f = e.target.closest("[data-lk-period]"); if (f) { readPeriodForm(f, ps); render(); } });
    host.addEventListener("click", function (e) {
      var c = e.target.closest("[data-lk-csv]");
      if (c) { var k = c.getAttribute("data-lk-csv"); if (csvStore[k]) downloadCsv("lapkeu-proyek-" + ((S.project() || {}).code || "") + "-" + k + ".csv", csvStore[k]); }
      if (e.target.closest("[data-lk-xlsx]")) downloadXlsx("lapkeu-proyek-" + ((S.project() || {}).code || "") + ".xlsx", xlsxSheets);
    });
    host.addEventListener("submit", function (e) { if (e.target.matches("[data-lk-period]")) e.preventDefault(); });
    S.on("docs", function () { render(); });
    S.on("data", function () { render(); });
    render();
  }

  /* =========================================================
     Editor bagan akun + jurnal saldo awal (halaman jurnal)
     ========================================================= */
  function mountCoa(host) {
    var draft = null;
    function usedCodes() {
      var u = {};
      S.docs.list({ type: "JU", scope: "global" }).forEach(function (d) { (d.data.lines || []).forEach(function (l) { if (l.akun) u[l.akun] = 1; }); });
      return u;
    }
    function render() {
      var ed = canEditBooks(), rows = draft || coaRows(), used = usedCodes(), stored = !!coaDoc();
      function sel(name, list, val, i, dis) { return '<select name="' + name + '" data-i="' + i + '" aria-label="' + name + '"' + dis + ">" + list.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === val ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join("") + "</select>"; }
      var h = '<section class="panel"><h2>Saldo awal</h2><p class="small">Catat saldo awal sebagai jurnal umum jenis <strong>Saldo awal</strong>, bertanggal sehari sebelum periode laporan pertama. Total debit harus sama dengan kredit; selisih biasanya masuk Modal.</p>' +
        '<form class="lk-inline" data-lk-sa><div class="field"><label for="lk-sa-date">Tanggal saldo awal</label><input id="lk-sa-date" type="date" name="tanggal" value="' + esc((+today().slice(0, 4) - 1) + "-12-31") + '"></div>' +
        '<button type="submit" class="btn btn--primary">Buat jurnal saldo awal</button></form></section>';
      h += '<section class="panel"><h2>Bagan akun</h2><p class="small">' + (stored ? "Bagan akun tersimpan." : "Memakai bagan akun bawaan untuk kontraktor kecil.") +
        " Kolom <em>peran</em> dipakai jurnal otomatis dan tidak bisa diubah. Kode akun yang sudah dipakai jurnal umum tidak bisa diubah.</p>" +
        (ed ? "" : '<p class="muted small">Hanya CEO atau Head Finance yang dapat menyunting bagan akun.</p>');
      h += '<form data-lk-coa><div class="lk-wrap"><table class="lk-table lk-coa"><thead><tr><th scope="col">Kode</th><th scope="col">Nama akun</th><th scope="col">Kelompok</th><th scope="col">Arus kas</th><th scope="col">Peran</th>' + (ed ? '<th scope="col"><span class="sr-only">Aksi</span></th>' : "") + "</tr></thead><tbody>";
      rows.forEach(function (r, i) {
        var lockCode = !ed || !!used[r.kode] && !r._new, dis = ed ? "" : " disabled";
        h += '<tr><th scope="row"><input name="kode" data-i="' + i + '" value="' + esc(r.kode) + '" aria-label="Kode akun"' + (lockCode ? " readonly" : "") + dis + "></th>" +
          '<td><input name="nama" data-i="' + i + '" value="' + esc(r.nama) + '" aria-label="Nama akun"' + dis + "></td>" +
          "<td>" + sel("kel", KEL, r.kel, i, dis) + "</td><td>" + sel("arus", ARUS, r.arus || "", i, dis) + "</td>" +
          '<td class="muted small">' + esc(r.peran || "—") + "</td>" +
          (ed ? "<td>" + (!r.peran && !used[r.kode] ? '<button type="button" class="fx-x" data-lk-del="' + i + '" aria-label="Hapus akun ' + esc(r.kode) + '">×</button>' : "") + "</td>" : "") + "</tr>";
      });
      h += "</tbody></table></div>";
      if (ed) h += '<p class="btn-row"><button type="button" class="btn btn--sm" data-lk-add>+ Tambah akun</button><button type="submit" class="btn btn--primary">Simpan bagan akun</button>' +
        (draft ? '<button type="button" class="btn" data-lk-cancel>Batal</button>' : "") + (stored ? '<button type="button" class="btn" data-lk-reset>Kembalikan ke bawaan</button>' : "") + "</p>";
      h += "</form></section>";
      host.innerHTML = h;
    }
    function ensureDraft() { if (!draft) draft = coaRows().map(function (r) { return Object.assign({}, r); }); }
    host.addEventListener("input", function (e) {
      var i = e.target.getAttribute("data-i"); if (i == null || !e.target.name) return;
      ensureDraft(); draft[+i][e.target.name] = e.target.value;
    });
    host.addEventListener("change", function (e) {
      var i = e.target.getAttribute("data-i"); if (i == null || e.target.tagName !== "SELECT") return;
      ensureDraft(); draft[+i][e.target.name] = e.target.value;
    });
    host.addEventListener("click", function (e) {
      if (!canEditBooks()) return;
      if (e.target.closest("[data-lk-add]")) { ensureDraft(); draft.push({ kode: "", nama: "", kel: "BU", arus: "", peran: "", _new: true }); render(); return; }
      var del = e.target.closest("[data-lk-del]");
      if (del) { ensureDraft(); draft.splice(+del.getAttribute("data-lk-del"), 1); render(); return; }
      if (e.target.closest("[data-lk-cancel]")) { draft = null; render(); return; }
      if (e.target.closest("[data-lk-reset]")) {
        var go = function () { var d = coaDoc(); if (d) { d.data.rows = []; S.docs.save(d); } draft = null; render(); toast("Bagan akun kembali ke bawaan.", "ok"); };
        if (window.DAUI && DAUI.confirm) DAUI.confirm("Kembalikan bagan akun ke bawaan? Akun tambahan akan hilang.").then(function (ok) { if (ok) go(); }); else go();
      }
    });
    host.addEventListener("submit", function (e) {
      e.preventDefault();
      if (e.target.matches("[data-lk-sa]")) {
        var dt = e.target.elements.tanggal.value || today();
        var lines = coaRows().filter(function (r) { return BS[r.kel] && r.peran !== "lababerjalan"; }).map(function (r) { return { akun: r.kode, ket: "", debit: "", kredit: "" }; });
        var url = DF.createFrom("JU", { title: "Saldo awal", data: { tanggal: dt, jenis: "Saldo awal", ket: "Saldo awal per " + tgl(dt), lines: lines } }, "Saldo awal");
        if (typeof url === "string") location.href = url;
        return;
      }
      if (!e.target.matches("[data-lk-coa]") || !canEditBooks()) return;
      var rows = (draft || coaRows()).map(function (r) { return { kode: String(r.kode || "").trim(), nama: String(r.nama || "").trim(), kel: r.kel, arus: r.arus || "", peran: r.peran || "" }; });
      var seen = {}, bad = [];
      rows.forEach(function (r) { if (!r.kode || !r.nama) bad.push("kode dan nama wajib diisi"); else if (seen[r.kode]) bad.push("kode " + r.kode + " ganda"); seen[r.kode] = 1; });
      if (bad.length) { toast("Belum bisa disimpan: " + bad.filter(function (x, i) { return bad.indexOf(x) === i; }).join(", ") + ".", "bad"); return; }
      rows.sort(function (a, b) { return a.kode.localeCompare(b.kode); });
      var d = coaDoc();
      if (!d) { S.docs.create("COA", { title: "Bagan akun", data: { rows: rows } }); }
      else { d.data.rows = rows; S.docs.save(d); }
      draft = null; render(); toast("Bagan akun disimpan.", "ok");
    });
    S.on("docs", function (d) { if (!draft && (!d || d.project === "_global" || d.sync)) render(); });
    render();
  }

  /* ---------------- mount ---------------- */
  function boot() {
    var hosts = document.querySelectorAll("[data-lk]");
    if (!hosts.length || denied()) return;
    if (!canD6()) { hosts.forEach(function (h) { h.innerHTML = '<section class="panel"><p><strong>Anda tidak memiliki akses ke data keuangan.</strong></p></section>'; }); return; }
    hosts.forEach(function (h) {
      var k = h.getAttribute("data-lk");
      try {
        if (k === "perusahaan") mountCompany(h);
        else if (k === "proyek") mountProject(h);
        else if (k === "coa") mountCoa(h);
      } catch (err) {
        if (window.console) console.error(err);
        h.innerHTML = '<section class="panel"><p><strong>Laporan gagal disusun.</strong> ' + esc(err && err.message || "") + "</p></section>";
      }
    });
  }
  window.DALapkeu = { coa: coaRows, settings: settings, buildLedger: buildLedger, period: period, DEFAULT_COA: DEFAULT_COA };
  document.addEventListener("DOMContentLoaded", function () { S.ready().then(function () { setTimeout(boot, 0); }); });
})();
