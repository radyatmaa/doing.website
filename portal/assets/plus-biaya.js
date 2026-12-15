/* =========================================================
   do/ing architecture — Fase 2 "Design & Build engine" bagian biaya (D3 / D5 / D6 / D7)
   - DATax      : mesin pajak jasa konstruksi (PPh Final 4(2) PP 9/2022 + PPN 12% DPP nilai lain 11/12 PMK 131/2024 + e-Meterai)
   - Skema DAForms:
       BIL  Paket tagihan termin (uang muka pro-rata, retensi 5%, pajak, kuitansi + e-Meterai)   finance/billing/
       KAS  Kas kecil proyek (imprest + bukti)                                                    finance/kas-kecil/
       MDR  Kontrak & opname mandor borongan (potong kasbon, retensi mandor)                      hr/mandor/
       KSB  Kasbon tukang / mandor                                                                hr/mandor/
       LBR  Lembur (Kepmenaker 102/2004)                                                          hr/mandor/
       STK  Stok opname material + waste + MOS                                                    pengadaan/stok/
   - Panel live [data-plus="..."]: pajak, arus-kas (Earned RAP + Kurva S arus kas), stok, mandor
   - DAPlus.btlCalc: biaya tidak langsung bagian RAP (data proyek "btl"); DAPlus.rapl: RAPL = realisasi biaya dari dokumen lapangan
   - window.DAPlus: util bersama (dipakai plus-teknik.js) + DAWA (WhatsApp ops kit)
   Angka pajak/tarif adalah acuan umum; semua bisa diubah di profil pajak proyek.
   ========================================================= */
(function () {
  "use strict";
  var S = window.DAStore, DF = window.DAForms;
  if (!S || !DF) return;
  var F = S.fmt, esc = F.esc;
  var MOUNTS = {};

  /* ---------------- util ---------------- */
  function num(x) { return +x || 0; }
  function round(x) { return Math.round(+x || 0); }
  function today() { return S.today(); }
  function pad(n) { return String(n).padStart(2, "0"); }
  function isoOf(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function addDays(s, n) { var d = new Date(s + "T00:00:00"); d.setDate(d.getDate() + n); return isoOf(d); }
  function diffDays(a, b) { return Math.round((new Date(b + "T00:00:00") - new Date(a + "T00:00:00")) / 864e5); }
  function cap(s) { s = String(s || ""); return s.charAt(0).toUpperCase() + s.slice(1); }
  function sum(arr, f) { return (arr || []).reduce(function (a, r) { return a + num(f ? f(r) : r); }, 0); }
  function badge(kind, text) { return '<span class="badge badge--' + kind + '">' + esc(text) + "</span>"; }
  function norm(s) { return String(s || "").trim().toLowerCase(); }
  function live(d) { return d.status !== "dikembalikan"; }
  function later(type) { setTimeout(function () { var m = MOUNTS[type]; if (m && m.doc) { m.save(true); m.edit(m.doc); } }, 0); }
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
  function link(type, id, text) { var u = S.href(type, id); return u ? '<a href="' + esc(u) + '">' + esc(text) + "</a>" : esc(text); }
  function docLink(d) { return link(d.type, d.id, d.no); }
  function stBadge(d) { var st = S.STATUS[d.status] || [0, d.status]; return badge(d.status === "disetujui" || d.status === "aktif" ? "ok" : d.status === "dikembalikan" ? "bad" : "warn", st[1] || d.status); }
  function terbilangLine(n) { return '<p class="report__note"><strong>Terbilang:</strong> ' + esc(cap(F.terbilang(n))) + ".</p>"; }
  function textBlock(title, t) { return t ? '<div class="report__text"><strong>' + esc(title) + "</strong><p>" + esc(t).replace(/\n/g, "<br>") + "</p></div>" : ""; }
  function ktrDoc() { return S.docs.list({ type: "KTR", status: ["disetujui"] })[0] || S.docs.list({ type: "KTR" })[0] || null; }
  function kontrakNilai() { var k = ktrDoc(); return k ? num(k.data.nilai) : num((S.project() || {}).value); }
  function terminList() { return window.DACalc ? DACalc.termin() : []; }
  function lastOpn() {
    return S.docs.list({ type: "OPN", status: ["disetujui"] }).sort(function (a, b) { return String(b.data.date || "").localeCompare(String(a.data.date || "")); })[0] || null;
  }
  function weeks() { return S.data("weeks") || []; }

  /* =========================================================
     WhatsApp ops kit — tautan wa.me berisi pesan siap kirim (pengguna tetap menekan Kirim di WhatsApp)
     ========================================================= */
  var DAWA = {
    phone: function (raw) {
      var p = String(raw || "").replace(/[^\d+]/g, "");
      if (!p) return "";
      if (p.charAt(0) === "+") p = p.slice(1);
      if (p.charAt(0) === "0") p = "62" + p.slice(1);
      return /^\d{8,15}$/.test(p) ? p : "";
    },
    url: function (phone, text) { var p = DAWA.phone(phone); return "https://wa.me/" + p + "?text=" + encodeURIComponent(text || ""); },
    open: function (phone, text) { window.open(DAWA.url(phone, text), "_blank", "noopener"); return null; },
    sign: function () { var s = S.session() || {}; return "\n\n— " + (s.name || "Tim") + ", do/ing architecture"; },
    project: function () { var p = S.project() || {}; return (p.name || p.code || "proyek") + (p.location ? " (" + p.location + ")" : ""); }
  };

  /* =========================================================
     DATax — mesin pajak jasa konstruksi
     ========================================================= */
  var PPH_RATES = {   // PP 9/2022 (perubahan kedua PP 51/2008)
    pelaksanaan: { kecil: 1.75, menengah: 2.65, besar: 2.65, tanpa: 4 },
    terintegrasi: { kecil: 2.65, menengah: 2.65, besar: 2.65, tanpa: 4 },
    konsultansi: { kecil: 3.5, menengah: 3.5, besar: 3.5, tanpa: 6 }
  };
  var LAYANAN = [
    { value: "pelaksanaan", label: "Pekerjaan konstruksi (pelaksanaan)" },
    { value: "terintegrasi", label: "Pekerjaan konstruksi terintegrasi (design & build)" },
    { value: "konsultansi", label: "Konsultansi konstruksi (perencanaan / pengawasan)" }
  ];
  var KUALIFIKASI = [
    { value: "kecil", label: "Bersertifikat — kualifikasi kecil / perseorangan" },
    { value: "menengah", label: "Bersertifikat — kualifikasi menengah" },
    { value: "besar", label: "Bersertifikat — kualifikasi besar / spesialis" },
    { value: "tanpa", label: "Tidak memiliki SBU / SKK" }
  ];
  var TAX_DEFAULT = { layanan: "terintegrasi", kualifikasi: "kecil", pkp: true, pengguna: "op", ppnTarif: 12, dppNilaiLain: true, ppnRetensiSaatLepas: true, override: "" };
  var DATax = {
    LAYANAN: LAYANAN, KUALIFIKASI: KUALIFIKASI, RATES: PPH_RATES,
    profile: function () { return Object.assign({}, TAX_DEFAULT, S.data("taxprofile") || {}); },
    setProfile: function (p) { return S.setData("taxprofile", Object.assign({}, DATax.profile(), p || {})); },
    pphPct: function (p) {
      p = p || DATax.profile();
      if (p.override !== "" && p.override != null && !isNaN(+p.override)) return +p.override;
      return ((PPH_RATES[p.layanan] || PPH_RATES.pelaksanaan)[p.kualifikasi]) || 4;
    },
    /* dpp = nilai jasa tanpa PPN. Hasil: rincian PPN (DPP nilai lain 11/12 × 12%) & PPh Final 4(2) */
    calc: function (dpp, p) {
      p = p || DATax.profile(); dpp = round(dpp);
      var ppnBase = p.pkp ? (p.dppNilaiLain ? round(dpp * 11 / 12) : dpp) : 0;
      var ppn = p.pkp ? round(ppnBase * num(p.ppnTarif || 12) / 100) : 0;
      var pphPct = DATax.pphPct(p), pph = round(dpp * pphPct / 100);
      var withheld = p.pengguna === "badan";
      var tagihan = dpp + ppn;
      return {
        dpp: dpp, ppnBase: ppnBase, ppnTarif: p.pkp ? num(p.ppnTarif || 12) : 0, ppn: ppn, ppnEff: dpp ? ppn / dpp * 100 : 0,
        pphPct: pphPct, pph: pph, withheld: withheld, tagihan: tagihan,
        neto: tagihan - (withheld ? pph : 0),
        setorSendiri: withheld ? 0 : pph,
        meterai: tagihan > 5000000 ? 10000 : 0,
        kodeFaktur: p.pkp ? (p.dppNilaiLain ? "04" : "01") : "",
        kap: "411128-409"
      };
    },
    describe: function (p) {
      p = p || DATax.profile();
      var lay = (LAYANAN.filter(function (x) { return x.value === p.layanan; })[0] || {}).label || p.layanan;
      return lay + " · PPh Final 4(2) " + F.num(DATax.pphPct(p), 2) + "% · " +
        (p.pkp ? "PPN " + F.num(p.ppnTarif || 12, 0) + "%" + (p.dppNilaiLain ? " × DPP 11/12 (efektif " + F.num(num(p.ppnTarif || 12) * 11 / 12, 2) + "%)" : "") : "non-PKP (tanpa PPN)") +
        " · " + (p.pengguna === "badan" ? "PPh dipotong pemberi tugas (badan)" : "PPh disetor sendiri (pemberi tugas orang pribadi)");
    },
    /* jatuh tempo setor/lapor masa: tanggal 15 / 20 bulan berikutnya */
    dueDates: function (iso) {
      var d = new Date((iso || today()).slice(0, 7) + "-01T00:00:00"); d.setMonth(d.getMonth() + 1);
      var ym = d.getFullYear() + "-" + pad(d.getMonth() + 1);
      return { setor: ym + "-15", lapor: ym + "-20" };
    }
  };

  /* =========================================================
     BIL — Paket tagihan termin
     ========================================================= */
  var BIL_MODE = ["Uang muka", "Progres", "Pelepasan retensi"];
  function bilOthers(d) { return S.docs.list({ type: "BIL", where: function (x) { return x.id !== d.id && live(x); } }); }
  function bilPrevProg(d) {
    return bilOthers(d).filter(function (x) { return x.data.mode === "Progres" && (x.seq || 0) < (d.seq || 1e9); })
      .reduce(function (m, x) { return Math.max(m, num(x.data.progKum)); }, 0);
  }
  function bilPrevSum(d, key, mode) {
    return sum(bilOthers(d).filter(function (x) { return (!mode || x.data.mode === mode) && (x.seq || 0) < (d.seq || 1e9); }), function (x) { return x.data[key]; });
  }
  function bilPaid(x) { return x.statusBayar === "Lunas" ? num(x.neto) : x.statusBayar === "Sebagian" ? num(x.diterima) : 0; }
  DF.define({
    type: "BIL", title: "Paket Tagihan Termin", tabLabel: "Paket tagihan (BIL)", reportTitle: "SURAT TAGIHAN & KUITANSI", page: "finance/billing/", no: "BIL-{S}-{nn}",
    orientation: "portrait", create: "Staff", approve: { check: "Team Leader", approve: "Head" },
    sign: [["Dibuat oleh", "Finance"], ["Diperiksa oleh", "Project Manager"], ["Disetujui oleh", "Direktur"]],
    intro: "Tagihan termin lengkap: uang muka, progres dengan pengembalian uang muka pro-rata dan retensi, pelepasan retensi. Pajak dihitung otomatis dari profil pajak proyek (halaman Pajak).",
    newLabel: "Buat paket tagihan",
    list: [
      { label: "Jenis", get: function (d) { return esc(d.data.mode || "—"); } },
      { label: "Progres", num: true, get: function (d) { return d.data.mode === "Progres" ? F.pct(d.data.progKum) : "—"; } },
      { label: "Tagihan", num: true, get: function (d) { return F.rp(d.data.tagihan); } },
      { label: "Neto", num: true, get: function (d) { return F.rp(d.data.neto); } },
      { label: "Pembayaran", get: function (d) {
        var s = d.data.statusBayar || "Belum", late = s === "Belum" && d.data.jatuhTempo && d.data.jatuhTempo < today();
        return badge(s === "Lunas" ? "ok" : late ? "bad" : s === "Sebagian" ? "info" : "warn", late ? "Terlambat" : s); } }
    ],
    summary: function (d) { return (d.data.mode || "") + " · " + F.rp(d.data.tagihan); },
    meta: function (d) { return [["JENIS", d.data.mode || ""], ["JATUH TEMPO", F.date(d.data.jatuhTempo)]]; },
    fields: [
      { type: "section", label: "Dasar tagihan" },
      { key: "mode", label: "Jenis tagihan", type: "select", options: BIL_MODE, required: true },
      { key: "termin", label: "Termin kontrak (acuan)", type: "select", options: function () { return terminList().map(function (t, i) { return { value: i, label: "T" + t.no + " · " + t.label + " (" + t.pct + "%)" }; }); } },
      { key: "opn", label: "Ref. opname disetujui", type: "doc", docType: "OPN", where: function (d) { return d.status === "disetujui"; }, show: function (d) { return d.data.mode === "Progres"; }, help: "Progres kumulatif diambil dari opname ini." },
      { key: "date", label: "Tanggal tagihan", type: "date", required: true },
      { key: "jatuhTempo", label: "Jatuh tempo", type: "date", required: true },
      { key: "nilaiKontrak", label: "Nilai kontrak (tanpa PPN)", type: "money", required: true, help: "Terisi dari Kontrak; ubah bila nilai kontrak sudah termasuk PPN." },
      { key: "dpPct", label: "Uang muka (% kontrak)", type: "percent" },
      { key: "retPct", label: "Retensi (%)", type: "percent" },
      { key: "progKum", label: "Progres kumulatif s.d. periode ini (%)", type: "percent", show: function (d) { return d.data.mode === "Progres"; } },
      { key: "progLalu", label: "Progres s.d. tagihan lalu (%)", type: "computed", format: "percent", show: function (d) { return d.data.mode === "Progres"; } },
      { type: "section", label: "Perhitungan" },
      { key: "bruto", label: "Nilai pekerjaan periode ini", type: "computed", format: "money" },
      { key: "potDp", label: "Pengembalian uang muka (pro-rata)", type: "computed", format: "money", show: function (d) { return d.data.mode === "Progres"; } },
      { key: "potRet", label: "Retensi ditahan", type: "computed", format: "money", show: function (d) { return d.data.mode === "Progres"; } },
      { key: "dpp", label: "Dasar pengenaan (DPP jasa)", type: "computed", format: "money" },
      { key: "ppn", label: "PPN", type: "computed", format: "money" },
      { key: "tagihan", label: "Jumlah tagihan (DPP + PPN)", type: "computed", format: "money" },
      { key: "pph", label: "PPh Final 4(2)", type: "computed", format: "money" },
      { key: "neto", label: "Neto diterima", type: "computed", format: "money" },
      { key: "taxInfo", label: "Profil pajak", type: "computed", full: true },
      { type: "section", label: "Kelengkapan paket" },
      { key: "lampBA", label: "Berita acara progres / opname dilampirkan", type: "checkbox" },
      { key: "lampFoto", label: "Foto progres dilampirkan", type: "checkbox" },
      { key: "lampFaktur", label: "e-Faktur Coretax terbit", type: "checkbox", show: function (d) { return !!(d.data.tax && d.data.tax.pkp); } },
      { key: "noFaktur", label: "No. faktur pajak", type: "text", show: function (d) { return !!d.data.lampFaktur; } },
      { key: "lampMeterai", label: "e-Meterai Rp10.000 dibubuhkan pada kuitansi", type: "checkbox", show: function (d) { return num(d.data.meterai) > 0; } },
      { key: "rekening", label: "Rekening tujuan", type: "text", full: true, placeholder: "Bank … a.n. … no. …" },
      { type: "section", label: "Pembayaran dari klien" },
      { key: "statusBayar", label: "Status pembayaran", type: "select", options: ["Belum", "Sebagian", "Lunas"], default: "Belum" },
      { key: "diterima", label: "Jumlah diterima", type: "money", show: function (d) { return d.data.statusBayar === "Sebagian"; } },
      { key: "tglBayar", label: "Tanggal diterima", type: "date", show: function (d) { return d.data.statusBayar && d.data.statusBayar !== "Belum"; } },
      { key: "buktiPotong", label: "No. bukti potong PPh (Bupot Unifikasi)", type: "text", show: function (d) { return !!(d.data.tax && d.data.tax.pengguna === "badan"); } },
      { key: "ntpn", label: "NTPN setor sendiri PPh 4(2)", type: "text", show: function (d) { return !!(d.data.tax && d.data.tax.pengguna !== "badan"); } },
      { key: "catatan", label: "Catatan", type: "textarea" }
    ],
    init: function (d) {
      var k = ktrDoc(), x = d.data;
      x.mode = bilOthers(d).length ? "Progres" : "Uang muka"; x.statusBayar = "Belum";
      x.nilaiKontrak = kontrakNilai(); x.retPct = k && k.data.retensiPct != null && k.data.retensiPct !== "" ? num(k.data.retensiPct) : 5;
      var t0 = terminList()[0]; x.dpPct = t0 && /muka|dp/i.test(t0.label || "") ? num(t0.pct) : 0;
    },
    compute: function (d) {
      var x = d.data; if (!x.date) x.date = today();
      if (!x.jatuhTempo) x.jatuhTempo = addDays(x.date, 14);
      if (!x.mode) x.mode = "Progres";
      if (x.retPct === "" || x.retPct == null) x.retPct = 5;
      if (x.dpPct === "" || x.dpPct == null) x.dpPct = 0;
      if (!x.statusBayar) x.statusBayar = "Belum";
      if (!x.tax || d.status === "draf" || d.status === "dikembalikan") x.tax = DATax.profile();
      var K = num(x.nilaiKontrak), dpTot = round(K * num(x.dpPct) / 100);
      if (x.mode === "Progres" && x.opn && !x.progKum) { var o = S.docs.get(x.opn); if (o) x.progKum = num(o.data.progress); }
      x.progLalu = bilPrevProg(d);
      x.bruto = 0; x.potDp = 0; x.potRet = 0;
      if (x.mode === "Uang muka") x.bruto = dpTot;
      else if (x.mode === "Pelepasan retensi") x.bruto = round(bilPrevSum(d, "potRet", "Progres"));
      else {
        x.bruto = round(K * Math.max(0, num(x.progKum) - num(x.progLalu)) / 100);
        var dpSisa = Math.max(0, dpTot - bilPrevSum(d, "potDp", "Progres"));
        x.potDp = Math.min(dpSisa, round(x.bruto * num(x.dpPct) / 100));
        x.potRet = round(x.bruto * num(x.retPct) / 100);
      }
      x.dpp = x.bruto - x.potDp - x.potRet;
      var t = DATax.calc(x.dpp, x.tax);
      x.ppn = t.ppn; x.tagihan = t.tagihan; x.pph = t.pph; x.neto = t.neto; x.meterai = t.meterai;
      x.taxInfo = DATax.describe(x.tax) + (t.meterai ? " · kuitansi > Rp5 juta wajib e-Meterai Rp10.000" : "");
    },
    onChange: function (d, p) {
      var x = d.data;
      if (p === "opn") { var o = S.docs.get(x.opn); if (o) { x.progKum = num(o.data.progress); later("BIL"); } }
      if (p === "date") x.jatuhTempo = addDays(x.date, 14);
      if (p === "termin" && x.mode === "Progres") { var tt = terminList()[+x.termin]; if (tt && tt.progress && !x.progKum) x.progKum = tt.progress; }
    },
    afterRender: function (el, d, c, m) { MOUNTS.BIL = m; },
    validate: function (d) {
      var x = d.data, m = [];
      if (!(num(x.nilaiKontrak) > 0)) m.push("nilai kontrak");
      if (x.mode === "Progres" && !(num(x.progKum) > num(x.progLalu))) m.push("progres kumulatif harus lebih besar dari tagihan lalu (" + F.pct(x.progLalu) + ")");
      if (x.mode === "Uang muka" && !(num(x.dpPct) > 0)) m.push("persentase uang muka");
      if (x.mode === "Pelepasan retensi" && !(num(x.bruto) > 0)) m.push("belum ada retensi yang ditahan");
      return m;
    },
    actions: [
      { label: "Kirim pengingat via WhatsApp", show: function (d) { return d.status === "disetujui" && d.data.statusBayar !== "Lunas"; },
        run: function (d) {
          var x = d.data, p = S.project() || {};
          return DAWA.open(DAWA.clientPhone ? DAWA.clientPhone() : p.clientPhone, "Yth. Bapak/Ibu " + (p.client || "") + ",\n\nBerikut kami sampaikan tagihan " + x.mode.toLowerCase() + " " + d.no + " untuk " + DAWA.project() +
            ": " + F.rp(x.tagihan) + " (neto " + F.rp(x.neto) + "), jatuh tempo " + F.date(x.jatuhTempo) + "." + (x.rekening ? "\nPembayaran ke: " + x.rekening : "") + "\n\nDokumen lengkap (invoice, kuitansi, faktur pajak) kami kirim terpisah. Terima kasih." + DAWA.sign());
        } }
    ],
    report: function (d, c) {
      var x = d.data, p = c.project || {}, t = DATax.calc(x.dpp, x.tax), k = ktrDoc(), tax = x.tax || DATax.profile();
      var rows = [], i = 1;
      function r(label, v, neg) { rows.push([String(i++), esc(label), (neg ? "(" : "") + F.num(v) + (neg ? ")" : "")]); }
      if (x.mode === "Uang muka") r("Uang muka " + F.num(x.dpPct, 2) + "% × nilai kontrak " + F.rp(x.nilaiKontrak), x.bruto);
      else if (x.mode === "Pelepasan retensi") r("Pelepasan retensi " + F.num(x.retPct, 2) + "% yang ditahan pada tagihan progres", x.bruto);
      else {
        r("Nilai pekerjaan s.d. progres " + F.pct(x.progKum) + " × " + F.rp(x.nilaiKontrak), round(num(x.nilaiKontrak) * num(x.progKum) / 100));
        r("Dikurangi nilai pekerjaan s.d. tagihan lalu (" + F.pct(x.progLalu) + ")", round(num(x.nilaiKontrak) * num(x.progLalu) / 100), true);
        r("Nilai pekerjaan periode ini", x.bruto);
        r("Pengembalian uang muka " + F.num(x.dpPct, 2) + "% (pro-rata)", x.potDp, true);
        r("Retensi " + F.num(x.retPct, 2) + "% ditahan", x.potRet, true);
      }
      var foot = [[{ s: 2, h: "DASAR PENGENAAN (DPP JASA)", c: "num" }, { h: F.num(x.dpp), c: "num" }]];
      if (t.ppn) foot.push([{ s: 2, h: "PPN " + F.num(t.ppnTarif, 0) + "%" + (tax.dppNilaiLain ? " × DPP nilai lain 11/12 (" + F.num(t.ppnBase) + ")" : ""), c: "num" }, { h: F.num(t.ppn), c: "num" }]);
      foot.push([{ s: 2, h: "JUMLAH TAGIHAN", c: "num" }, { h: F.num(t.tagihan), c: "num" }]);
      if (t.withheld) foot.push([{ s: 2, h: "Dipotong PPh Final 4(2) " + F.num(t.pphPct, 2) + "% oleh pemberi tugas", c: "num" }, { h: "(" + F.num(t.pph) + ")", c: "num" }]);
      foot.push([{ s: 2, h: "NETO YANG DIBAYARKAN", c: "num" }, { h: F.num(t.neto), c: "num" }]);
      var taxNote = '<div class="report__text"><strong>Keterangan pajak</strong><p>' +
        esc(DATax.describe(tax)) + ".<br>" +
        (t.ppn ? "Faktur pajak diterbitkan melalui Coretax dengan kode transaksi " + t.kodeFaktur + (x.noFaktur ? " (No. " + esc(x.noFaktur) + ")" : "") + ".<br>" : "") +
        (t.withheld ? "PPh Final 4(2) " + F.rp(t.pph) + " dipotong pemberi tugas; mohon bukti potong (Bupot Unifikasi) dikirimkan kepada kami."
          : "PPh Final 4(2) " + F.rp(t.pph) + " disetor sendiri oleh penyedia jasa (KAP-KJS " + t.kap + ") paling lambat tanggal 15 bulan berikutnya.") + "</p></div>";
      var kw = '<section class="plus-kuitansi"><h3>KUITANSI</h3>' +
        kv([["Telah terima dari", p.client || "Pemberi tugas"], ["Uang sejumlah", cap(F.terbilang(t.neto))], ["Untuk pembayaran", x.mode + " " + (p.name || "") + " — " + d.no], ["Jumlah", F.rp(t.neto)]]) +
        (t.meterai ? '<div class="plus-meterai">Tempat e-Meterai<br>Rp10.000</div>' : "") + "</section>";
      return '<p>Kepada Yth.<br><strong>' + esc(p.client || "Pemberi tugas") + "</strong></p>" +
        kv([["No. kontrak", k ? k.no : ""], ["Proyek", p.name ? p.name + (p.location ? ", " + p.location : "") : ""], ["Jenis tagihan", x.mode], ["Tanggal tagihan", F.date(x.date)], ["Jatuh tempo", F.date(x.jatuhTempo)]]) +
        rtable([{ l: "No", w: "6%", c: "ctr" }, { l: "Uraian" }, { l: "Jumlah (Rp)", w: "22%", c: "num" }], rows, foot, "Rincian tagihan") +
        terbilangLine(t.neto) + taxNote +
        (x.rekening ? '<p class="report__note"><strong>Pembayaran ke:</strong> ' + esc(x.rekening) + "</p>" : "") +
        textBlock("Catatan", x.catatan) + kw;
    }
  });

  /* =========================================================
     Biaya tidak langsung (BTL) — bagian dari RAP (data proyek "btl", disunting di halaman RAP)
     RAP = RAP langsung (per item RAB) + BTL (overhead, BPJS Jakon, SMKK, kontinjensi).
     ========================================================= */
  var OH_PRESET = [
    ["Site manager / pelaksana", "bln"], ["Logistik & administrasi lapangan", "bln"], ["Direksi keet, gudang & sewa lahan", "ls"],
    ["Listrik & air kerja", "bln"], ["Transport, mobilisasi & demobilisasi", "ls"], ["Keamanan lingkungan / iuran pengelola", "bln"],
    ["Dokumentasi, ATK & cetak", "ls"], ["Pembersihan akhir & buang puing", "ls"]
  ];
  var SMKK_PRESET = [   // Permen PUPR 10/2021 — rincian biaya penerapan SMKK
    "Penyiapan RKK (Rencana Keselamatan Konstruksi)", "Sosialisasi, promosi & pelatihan", "Alat pelindung kerja & alat pelindung diri",
    "Asuransi & perizinan", "Personel keselamatan konstruksi", "Fasilitas sarana, prasarana & alat kesehatan",
    "Rambu-rambu yang diperlukan", "Konsultasi dengan ahli keselamatan konstruksi", "Kegiatan & peralatan pengendalian risiko keselamatan"
  ];
  var JAKON_TIERS = [[100e6, 0.21], [400e6, 0.17], [500e6, 0.13], [4e9, 0.11], [5e9, 0.09], [Infinity, 0.06]];
  function jakon(nilai) {   // iuran JKK + JKM pekerja jasa konstruksi, progresif per lapisan nilai kontrak
    var rest = num(nilai), tot = 0;
    JAKON_TIERS.forEach(function (t) { if (rest <= 0) return; var part = Math.min(rest, t[0]); tot += part * t[1] / 100; rest -= part; });
    return round(tot);
  }
  function rapDirect() {
    var it = window.DACalc ? DACalc.rabItems() : [];
    var rap = sum(it, function (i) { return i.jmlRAP; }), mat = sum(it, function (i) { return num(i.hsMaterial) * num(i.vol); }), jasa = sum(it, function (i) { return num(i.hsJasa) * num(i.vol); });
    return { rap: round(rap), mat: round(mat), jasa: round(jasa), rab: round(sum(it, function (i) { return i.jml; })) };
  }
  function btlData(code) {
    var b = S.data("btl", code); b = b && typeof b === "object" && !Array.isArray(b) ? b : {};
    if (!Array.isArray(b.oh)) b.oh = []; if (!Array.isArray(b.smkk)) b.smkk = [];
    return b;
  }
  /* ringkasan RAP lengkap: langsung + tidak langsung, margin setelah PPh Final (pratinjau) */
  function btlCalc(b, rapL) {
    b = b || btlData(); var d = rapDirect(); rapL = rapL == null ? d.rap : num(rapL);
    var K = num(b.nilaiKontrak) || kontrakNilai() || d.rab, oh = round(sum(b.oh, function (o) { return num(o.vol) * num(o.harga); }));
    var jh = jakon(K), jk = b.jakonManual !== "" && b.jakonManual != null && num(b.jakonManual) > 0 ? num(b.jakonManual) : (b.jakonOff ? 0 : jh);
    var sm = round(sum(b.smkk, function (o) { return o.jumlah; })), kp = num(b.kontinjensiPct), kt = round(rapL * kp / 100), btl = oh + jk + sm + kt;
    var pp = window.DATax ? DATax.pphPct() : 0, pph = round(K * pp / 100), tot = rapL + btl, laba = K - pph - tot;
    return { K: K, kontrakDariKtr: !num(b.nilaiKontrak) && !!kontrakNilai(), rapL: rapL, oh: oh, jakonHitung: jh, jakon: jk, smkk: sm, kontPct: kp, kont: kt, btl: btl, rapTotal: tot,
      pphPct: pp, pph: pph, laba: laba, labaPct: K ? laba / K * 100 : 0, margin: K - tot };
  }

  /* =========================================================
     RAPL — realisasi biaya lapangan dari dokumen sumber yang disetujui
     Basis biaya terjadi (bukan hanya kas keluar):
       Material  PO disetujui: maks(nilai diterima PNR × harga PO, dibayar BYR ber-ref PO), dialokasikan per item PO (WBS)
       Upah      UPH disetujui: maks(total UPH, BYR ber-ref UPH) → seksi; ABS disetujui tanpa UPH → belum dialokasikan
       Mandor    MDR disetujui: nilai periode ini per baris (WBS)
       Lembur    LBR disetujui (WBS)
       Kas kecil KAS disetujui: per baris (WBS, kategori)
       BYR lain  BYR disetujui tanpa ref PO/UPH: per kategori → seksi
       Manual    RPL (Realisasi manual) — biaya tanpa dokumen sumber
     Kasbon (KSB) adalah uang muka yang dipotong di MDR, jadi tidak dihitung. Waste (STK) sudah termasuk material diterima.
     ========================================================= */
  var RPL_KAT = { bahan: "Bahan", upah: "Upah", alat: "Alat", subkon: "Subkon", btl: "BTL", lain: "Lain-lain" };
  var KAS_MAP = { "Material kecil": "bahan", "Alat kerja kecil": "alat", "Upah harian lepas": "upah" };
  var BYR_MAP = { Material: "bahan", Upah: "upah", Alat: "alat", "SMKK (K3)": "btl", Subkon: "subkon", Umum: "btl" };
  function rapl(upTo) {
    var items = window.DACalc ? DACalc.rabItems() : [], byW = {}, secs = {};
    items.forEach(function (it) { byW[it.wbs] = it; secs[it.sec] = 1; });
    var rows = [], ok = function (d) { return d.status === "disetujui"; }, inT = function (dt) { return !upTo || !dt || String(dt).slice(0, 10) <= upTo; };
    function add(src, d, dt, wbs, sec, kat, ur, v) {
      v = num(v); if (!v || !inT(dt)) return;
      if (wbs && !byW[wbs]) wbs = "";
      if (wbs) sec = byW[wbs].sec; else if (sec && !secs[sec]) sec = "";
      rows.push({ src: src, id: d ? d.id : "", no: d ? d.no : "", type: d ? d.type : "", date: dt || "", wbs: wbs || "", sec: sec || "", kat: RPL_KAT[kat] ? kat : "lain", uraian: ur || "", nilai: v });
    }
    var byrs = S.docs.list({ type: "BYR", where: ok });
    var byts = S.docs.list({ type: "BYT", where: ok });
    /* material: PO */
    S.docs.list({ type: "PO", where: ok }).forEach(function (po) {
      var x = po.data || {}, its = x.items || [], sub = sum(its, function (r) { return r.jumlah; }), fac = sub ? num(x.total) / sub : 1, price = {};
      its.forEach(function (r) { price[norm(r.nama)] = r; });
      var rec = {}, recTot = 0, lastRec = "";
      S.docs.list({ type: "PNR", where: function (p) { return ok(p) && p.data.po === po.id && inT(p.data.date); } }).forEach(function (p) {
        if (String(p.data.date || "") > lastRec) lastRec = String(p.data.date || "");
        (p.data.items || []).forEach(function (r) { var k = norm(r.nama), pr = price[k]; if (!pr) return; var v = num(r.volTerima) * num(pr.harga) * fac; rec[k] = (rec[k] || 0) + v; recTot += v; });
      });
      var paid = 0, lastPaid = ""; byrs.forEach(function (b) { if (b.data.po === po.id && inT(b.data.date)) { paid += num(b.data.nilai); if (String(b.data.date || "") > lastPaid) lastPaid = String(b.data.date || ""); } });
      var v = Math.max(recTot, paid); if (!v) return;
      var useRec = recTot >= paid && recTot > 0, wsum = useRec ? recTot : sub, dt = useRec ? lastRec : lastPaid;
      if (!wsum) { add("PO", po, dt, "", "", "bahan", (x.vendor || "") + " (PO " + po.no + ")", v); return; }
      its.forEach(function (r) { var w = useRec ? (rec[norm(r.nama)] || 0) : num(r.jumlah); if (w) add("PO", po, dt, r.wbs, "", "bahan", r.nama + " — " + (x.vendor || ""), v * w / wsum); });
    });
    /* upah: UPH (+ BYR/BYT ber-ref UPH), ABS tanpa UPH/BYT */
    var uphs = S.docs.list({ type: "UPH", where: ok }), absUsed = {};
    uphs.forEach(function (u) {
      if (u.data.abs) absUsed[u.data.abs] = 1;
      var paid = 0;
      byrs.forEach(function (b) { if (b.data.uph === u.id && inT(b.data.date)) paid += num(b.data.nilai); });
      byts.forEach(function (b) { if (b.data.uph === u.id && inT(b.data.date)) paid += num(b.data.bruto || b.data.nilai); });
      add("UPH", u, u.data.date, "", u.data.seksi, "upah", "Upah minggu " + (u.data.week || ""), Math.max(num(u.data.total), paid));
    });
    S.docs.list({ type: "UPH", where: function (u) { return !ok(u) && live(u); } }).forEach(function (u) { if (u.data.abs) absUsed[u.data.abs] = 1; });
    S.docs.list({ type: "BYT", where: live }).forEach(function (b) { if (b.data && b.data.abs) absUsed[b.data.abs] = 1; });
    S.docs.list({ type: "ABS", where: ok }).forEach(function (a) { if (!absUsed[a.id]) add("ABS", a, a.data.date, "", "", "upah", "Absensi minggu " + (a.data.week || "") + " (belum dibuat UPH/BYT)", a.data.totalUpah); });
    /* BYR lain (material, alat, SMKK, subkon, umum) */
    byrs.forEach(function (b) {
      var x = b.data || {}; if (x.po || x.uph) return;
      add("BYR", b, x.date, x.wbs || "", x.seksi, BYR_MAP[x.kategori] || "lain", (x.penerima ? x.penerima + " — " : "") + (x.ket || x.kategori || ""), x.nilai);
    });
    /* BYT opname tukang (tanpa ref UPH) — pakai bruto agar kasbon & retensi tetap tercatat sebagai biaya tenaga kerja (konsisten dengan MDR & lapkeu.js) */
    byts.forEach(function (b) {
      var x = b.data || {}; if (x.uph) return;
      var gross = num(x.bruto || x.nilai);
      if (!gross) return;
      if (x.skema === "Borongan (Progres %)" && (x.boronganRows || []).length) {
        var bRows = x.boronganRows || [];
        var bSum = sum(bRows, function (r) { return round(num(r.vol) * num(r.harga) * Math.max(0, num(r.progKini)) / 100); });
        if (bSum > 0) {
          bRows.forEach(function (r) {
            var nk = round(num(r.vol) * num(r.harga) * Math.max(0, num(r.progKini)) / 100);
            if (nk > 0) add("BYT", b, x.date, r.wbs || "", x.seksi, "upah", (x.penerima || "Opname tukang") + ": " + (r.uraian || ""), gross * nk / bSum);
          });
          return;
        }
      }
      add("BYT", b, x.date, "", x.seksi, "upah", "Opname tukang (" + (x.skema || "Harian") + ") — " + (x.penerima || ""), gross);
    });
    /* kas kecil */
    S.docs.list({ type: "KAS", where: ok }).forEach(function (k) {
      (k.data.rows || []).forEach(function (r) { add("KAS", k, r.tgl || k.data.sampai, r.wbs, "", KAS_MAP[r.kategori] || "btl", (r.kategori ? r.kategori + ": " : "") + (r.uraian || ""), r.nilai); });
    });
    /* mandor borongan & lembur */
    S.docs.list({ type: "MDR", where: ok }).forEach(function (m) {
      (m.data.rows || []).forEach(function (r) { add("MDR", m, m.data.date, r.wbs, "", "upah", (m.data.mandor || "Mandor") + ": " + (r.uraian || ""), (num(r.volKum) - num(r.volLalu)) * num(r.harga)); });
    });
    S.docs.list({ type: "LBR", where: ok }).forEach(function (l) { add("LBR", l, l.data.date, l.data.wbs, "", "upah", "Lembur: " + (l.data.pekerjaan || ""), l.data.total); });
    /* realisasi manual */
    S.docs.list({ type: "RPL", where: live }).forEach(function (r) { add("RPL", r, r.data.tanggal, r.data.wbs, r.data.seksi, r.data.kategori, r.data.uraian, r.data.nilai); });

    var out = { rows: rows, byWbs: {}, bySec: {}, un: { total: 0, kat: {} }, total: 0, byKat: {}, bySrc: {} };
    rows.forEach(function (r) {
      var t = r.wbs ? (out.byWbs[r.wbs] = out.byWbs[r.wbs] || { total: 0, kat: {} }) : r.sec ? (out.bySec[r.sec] = out.bySec[r.sec] || { total: 0, kat: {} }) : out.un;
      t.total += r.nilai; t.kat[r.kat] = (t.kat[r.kat] || 0) + r.nilai;
      out.total += r.nilai; out.byKat[r.kat] = (out.byKat[r.kat] || 0) + r.nilai; out.bySrc[r.src] = (out.bySrc[r.src] || 0) + r.nilai;
    });
    var stk = S.docs.list({ type: "STK", where: live }).sort(function (a, b) { return (b.seq || 0) - (a.seq || 0); })[0];
    out.mos = stk ? num(stk.data.mos) : 0; out.stk = stk || null;
    return out;
  }

  /* =========================================================
     KAS — Kas kecil proyek (imprest)
     ========================================================= */
  var KAS_KAT = ["Material kecil", "Transport & BBM", "Konsumsi lapangan", "Alat kerja kecil", "Upah harian lepas", "Administrasi & fotokopi", "Iuran lingkungan / parkir", "Lain-lain"];
  DF.define({
    type: "KAS", title: "Kas Kecil Proyek", tabLabel: "Kas kecil (KAS)", reportTitle: "LAPORAN PERTANGGUNGJAWABAN KAS KECIL", page: "finance/kas-kecil/", no: "KAS-{S}-{nn}",
    orientation: "portrait", create: "Staff", approve: { check: "Team Leader", approve: "Head" },
    sign: [["Pemegang kas", "Site admin"], ["Diperiksa oleh", "Site Manager"], ["Disetujui oleh", "Finance"]],
    intro: "Satu dokumen per periode kas kecil: saldo awal, pengisian, pengeluaran berbukti, dan permintaan pengisian kembali (imprest).",
    newLabel: "Buka periode kas",
    list: [
      { label: "Periode", get: function (d) { return F.dateShort(d.data.dari) + " – " + F.dateShort(d.data.sampai); } },
      { label: "Pengeluaran", num: true, get: function (d) { return F.rp(d.data.keluar); } },
      { label: "Saldo akhir", num: true, get: function (d) { var s = num(d.data.saldo); return (s < 0 ? '<span class="neg">' : "") + F.rp(s) + (s < 0 ? "</span>" : ""); } }
    ],
    summary: function (d) { return "Pengeluaran " + F.rp(d.data.keluar) + " · saldo " + F.rp(d.data.saldo); },
    fields: [
      { key: "pemegang", label: "Pemegang kas", type: "text", required: true },
      { key: "dari", label: "Periode dari", type: "date", required: true }, { key: "sampai", label: "sampai", type: "date", required: true },
      { key: "plafon", label: "Plafon kas kecil", type: "money", help: "Batas imprest; pengisian kembali = plafon − saldo akhir." },
      { key: "saldoAwal", label: "Saldo awal", type: "money", help: "Terisi dari saldo akhir periode sebelumnya." },
      { key: "isi", label: "Pengisian kas (top-up) periode ini", type: "money" },
      { key: "rows", label: "Pengeluaran", type: "table", totals: ["nilai"], addLabel: "Tambah pengeluaran",
        columns: [
          { key: "tgl", label: "Tanggal", type: "date", width: "14%" }, { key: "uraian", label: "Uraian", type: "text", width: "30%" },
          { key: "kategori", label: "Kategori", type: "select", options: KAS_KAT }, { key: "wbs", label: "Item RAB", type: "wbs" },
          { key: "nilai", label: "Nilai", type: "money" }, { key: "bukti", label: "No. nota", type: "text", width: "10%" }
        ] },
      { key: "foto", label: "Foto nota / bukti", type: "photos" },
      { key: "keluar", label: "Total pengeluaran", type: "computed", format: "money" },
      { key: "saldo", label: "Saldo akhir", type: "computed", format: "money" },
      { key: "minta", label: "Permintaan pengisian kembali", type: "computed", format: "money" },
      { key: "catatan", label: "Catatan", type: "textarea" }
    ],
    init: function (d) {
      var prev = S.docs.list({ type: "KAS", where: function (x) { return x.id !== d.id && live(x); } }).sort(function (a, b) { return (b.seq || 0) - (a.seq || 0); })[0];
      var x = d.data; x.dari = prev ? addDays(prev.data.sampai || today(), 1) : today(); x.sampai = addDays(x.dari, 6);
      x.saldoAwal = prev ? num(prev.data.saldo) : 0; x.plafon = prev ? num(prev.data.plafon) : 5000000; x.pemegang = prev ? prev.data.pemegang : ((S.session() || {}).name || "");
    },
    compute: function (d) {
      var x = d.data;
      x.keluar = sum(x.rows, function (r) { return r.nilai; });
      x.saldo = num(x.saldoAwal) + num(x.isi) - x.keluar;
      x.minta = Math.max(0, num(x.plafon) - x.saldo);
    },
    validate: function (d) {
      var m = [], x = d.data;
      if (!(x.rows || []).length) m.push("minimal satu pengeluaran");
      if ((x.rows || []).some(function (r) { return !(num(r.nilai) > 0) || !r.uraian; })) m.push("uraian & nilai setiap pengeluaran");
      if (x.saldo < 0) m.push("saldo akhir negatif — tambahkan pengisian kas");
      return m;
    },
    report: function (d) {
      var x = d.data, kat = {};
      (x.rows || []).forEach(function (r) { kat[r.kategori || "Lain-lain"] = (kat[r.kategori || "Lain-lain"] || 0) + num(r.nilai); });
      var rows = (x.rows || []).map(function (r, i) { return [String(i + 1), F.dateShort(r.tgl), esc(r.uraian), esc(r.kategori || ""), esc(r.bukti || ""), F.num(r.nilai)]; });
      return kv([["Pemegang kas", x.pemegang], ["Periode", F.date(x.dari) + " s.d. " + F.date(x.sampai)], ["Plafon", F.rp(x.plafon)]]) +
        rtable([{ l: "No", w: "5%", c: "ctr" }, { l: "Tanggal", w: "12%" }, { l: "Uraian" }, { l: "Kategori", w: "18%" }, { l: "Nota", w: "10%" }, { l: "Nilai (Rp)", w: "16%", c: "num" }], rows,
          [[{ s: 5, h: "TOTAL PENGELUARAN", c: "num" }, { h: F.num(x.keluar), c: "num" }]], "Rincian pengeluaran") +
        rtable([{ l: "Kategori" }, { l: "Jumlah (Rp)", w: "22%", c: "num" }], Object.keys(kat).map(function (k) { return [esc(k), F.num(kat[k])]; }), null, "Rekap per kategori") +
        rtable([{ l: "Mutasi kas" }, { l: "Jumlah (Rp)", w: "22%", c: "num" }], [["Saldo awal", F.num(x.saldoAwal)], ["Pengisian", F.num(x.isi)], ["Pengeluaran", "(" + F.num(x.keluar) + ")"]],
          [[{ h: "SALDO AKHIR", c: "num" }, { h: F.num(x.saldo), c: "num" }], [{ h: "PERMINTAAN PENGISIAN KEMBALI", c: "num" }, { h: F.num(x.minta), c: "num" }]], "Mutasi") +
        textBlock("Catatan", x.catatan);
    }
  });

  /* =========================================================
     MDR — Mandor borongan, KSB — kasbon, LBR — lembur
     ========================================================= */
  function mandorNames() {
    var a = S.docs.list({ type: "MDR" }).map(function (d) { return d.data.mandor; });
    a = a.concat(S.docs.list({ type: "PKJ" }).filter(function (d) { return /mandor/i.test(d.data.jenis || ""); }).map(function (d) { return d.data.nama; }));   // PKJ = pekerja proyek; KRY global = dokumen lama
    try { a = a.concat(S.docs.list({ type: "KRY", scope: "global" }).filter(function (d) { return /mandor/i.test(d.data.jabatan || d.data.peran || ""); }).map(function (d) { return d.data.nama; })); } catch (e) {}
    return a.filter(function (v, i, s) { return v && s.indexOf(v) === i; });
  }
  function kasbonUser(k, exceptId) {   // MDR atau BYT (bukan dikembalikan) yang memotong kasbon ini
    return S.docs.list({ type: "MDR", where: function (m) { return m.id !== exceptId && live(m) && (m.data.kasbonIds || []).indexOf(k.id) >= 0; } })[0] ||
      S.docs.list({ type: "BYT", where: function (b) { return b.id !== exceptId && live(b) && (b.data.kasbonIds || []).indexOf(k.id) >= 0; } })[0] || null;
  }
  function kasbonOpen(nama, exceptId) {   // kasbon disetujui yang belum dipotong opname mandor / tukang lain
    return S.docs.list({ type: "KSB", status: ["disetujui"], where: function (k) { return norm(k.data.nama) === norm(nama) && !kasbonUser(k, exceptId); } });
  }
  function mdrPrev(d) {   // opname sebelumnya untuk kontrak borongan yang sama
    return S.docs.list({ type: "MDR", where: function (x) { return x.id !== d.id && live(x) && x.data.kontrakNo === d.data.kontrakNo && norm(x.data.mandor) === norm(d.data.mandor) && (x.seq || 0) < (d.seq || 1e9); } })
      .sort(function (a, b) { return (b.seq || 0) - (a.seq || 0); })[0] || null;
  }
  DF.define({
    type: "MDR", title: "Opname Mandor Borongan", tabLabel: "Mandor borongan (MDR)", reportTitle: "OPNAME & PEMBAYARAN MANDOR BORONGAN", page: "hr/mandor/", no: "MDR-{S}-{nnn}",
    orientation: "landscape", create: "Staff", approve: { check: "Team Leader", approve: "Head" },
    sign: [["Mandor", "Penerima"], ["Diperiksa oleh", "Site Manager"], ["Disetujui oleh", "Project Manager"]],
    intro: "Kontrak borongan per mandor: harga satuan borongan × volume terpasang kumulatif, dikurangi pembayaran lalu, retensi mandor, dan kasbon yang belum dipotong.",
    newLabel: "Opname mandor",
    list: [
      { label: "Mandor", get: function (d) { return esc(d.data.mandor || "—"); } },
      { label: "Paket", get: function (d) { return esc(d.data.kontrakNo || ""); } },
      { label: "Progres", num: true, get: function (d) { return F.pct(d.data.progres, 1); } },
      { label: "Dibayar", num: true, get: function (d) { return F.rp(d.data.bayar); } }
    ],
    summary: function (d) { return (d.data.mandor || "") + " · " + F.rp(d.data.bayar); },
    fields: [
      { key: "mandor", label: "Nama mandor", type: "text", required: true, list: mandorNames },
      { key: "telp", label: "No. WhatsApp mandor", type: "text" },
      { key: "kontrakNo", label: "Paket / no. SPK borongan", type: "text", required: true, help: "Opname berikutnya dengan paket yang sama otomatis menarik volume lalu." },
      { key: "date", label: "Tanggal opname", type: "date", required: true },
      { key: "rows", label: "Item borongan", type: "table", totals: ["nilaiKontrak", "nilaiKum", "nilaiIni"], addLabel: "Tambah item",
        seedLabel: "Tarik dari opname lalu",
        seed: function (d) { var p = mdrPrev(d); if (!p) { if (window.DAUI && DAUI.toast) DAUI.toast("Belum ada opname lalu untuk paket & mandor ini.", "warn"); return null; } return (p.data.rows || []).map(function (r) { return { wbs: r.wbs, uraian: r.uraian, sat: r.sat, volKontrak: r.volKontrak, harga: r.harga, volLalu: num(r.volKum), volKum: num(r.volKum) }; }); },
        columns: [
          { key: "wbs", label: "Item RAB", type: "wbs" }, { key: "uraian", label: "Uraian borongan", type: "text", width: "20%" }, { key: "sat", label: "Sat.", type: "text", width: "6%" },
          { key: "volKontrak", label: "Vol. kontrak", type: "number" }, { key: "harga", label: "Harga borongan", type: "money" },
          { key: "nilaiKontrak", label: "Nilai kontrak", type: "computed", format: "money", calc: function (r) { return round(num(r.volKontrak) * num(r.harga)); } },
          { key: "volLalu", label: "Vol. lalu", type: "number" }, { key: "volKum", label: "Vol. kumulatif", type: "number" },
          { key: "nilaiKum", label: "Nilai kumulatif", type: "computed", format: "money", calc: function (r) { return round(num(r.volKum) * num(r.harga)); } },
          { key: "nilaiIni", label: "Nilai periode ini", type: "computed", format: "money", calc: function (r) { return round((num(r.volKum) - num(r.volLalu)) * num(r.harga)); } }
        ] },
      { key: "retPct", label: "Retensi mandor (%)", type: "percent" },
      { key: "progres", label: "Progres paket", type: "computed", format: "percent" },
      { key: "bruto", label: "Nilai pekerjaan periode ini", type: "computed", format: "money" },
      { key: "ret", label: "Retensi ditahan", type: "computed", format: "money" },
      { key: "kasbon", label: "Potongan kasbon", type: "computed", format: "money" },
      { key: "kasbonInfo", label: "Kasbon dipotong", type: "computed", full: true },
      { key: "bayar", label: "Dibayarkan ke mandor", type: "computed", format: "money" },
      { key: "foto", label: "Foto hasil pekerjaan", type: "photos" },
      { key: "catatan", label: "Catatan", type: "textarea" }
    ],
    init: function (d) { d.data.retPct = 5; },
    compute: function (d) {
      var x = d.data; if (!x.date) x.date = today();
      if (x.retPct === "" || x.retPct == null) x.retPct = 5;
      var nk = sum(x.rows, function (r) { return num(r.volKontrak) * num(r.harga); }), nc = sum(x.rows, function (r) { return num(r.volKum) * num(r.harga); });
      x.progres = nk ? nc / nk * 100 : 0;
      x.bruto = round(sum(x.rows, function (r) { return (num(r.volKum) - num(r.volLalu)) * num(r.harga); }));
      x.ret = round(x.bruto * num(x.retPct) / 100);
      var ks = x.mandor ? kasbonOpen(x.mandor, d.id) : [];
      x.kasbonIds = ks.map(function (k) { return k.id; });
      x.kasbon = Math.min(Math.max(0, x.bruto - x.ret), round(sum(ks, function (k) { return k.data.nilai; })));
      x.kasbonInfo = ks.length ? ks.map(function (k) { return k.no + " " + F.rp(k.data.nilai); }).join(", ") : "Tidak ada kasbon terbuka.";
      x.bayar = x.bruto - x.ret - x.kasbon;
    },
    validate: function (d) {
      var r = d.data.rows || [];
      if (!r.length) return ["item borongan"];
      if (r.some(function (x) { return num(x.volKum) < num(x.volLalu); })) return ["volume kumulatif tidak boleh lebih kecil dari volume lalu"];
      if (r.some(function (x) { return num(x.volKum) > num(x.volKontrak) * 1.1; })) return ["volume kumulatif melebihi 110% volume kontrak — buat addendum borongan dulu"];
      return [];
    },
    actions: [
      { label: "Kirim rincian ke mandor (WhatsApp)", show: function (d) { return d.status === "disetujui"; },
        run: function (d) { var x = d.data; return DAWA.open(x.telp, "Pak " + x.mandor + ", opname " + d.no + " (" + x.kontrakNo + ") sudah disetujui.\nNilai periode ini: " + F.rp(x.bruto) + "\nRetensi: " + F.rp(x.ret) + "\nPotongan kasbon: " + F.rp(x.kasbon) + "\nDibayar: " + F.rp(x.bayar) + "\nProgres paket: " + F.pct(x.progres, 1) + DAWA.sign()); } }
    ],
    report: function (d) {
      var x = d.data;
      var rows = (x.rows || []).map(function (r, i) {
        return [String(i + 1), esc(r.uraian || r.wbs || ""), esc(r.sat || ""), F.num(r.volKontrak, 2), F.num(r.harga), F.num(num(r.volKontrak) * num(r.harga)), F.num(r.volLalu, 2), F.num(r.volKum, 2), F.num((num(r.volKum) - num(r.volLalu)) * num(r.harga))];
      });
      return kv([["Mandor", x.mandor], ["Paket / SPK", x.kontrakNo], ["Tanggal opname", F.date(x.date)], ["Progres paket", F.pct(x.progres, 1)]]) +
        rtable([{ l: "No", w: "4%", c: "ctr" }, { l: "Uraian" }, { l: "Sat.", w: "6%", c: "ctr" }, { l: "Vol. kontrak", w: "9%", c: "num" }, { l: "Harga", w: "11%", c: "num" }, { l: "Nilai kontrak", w: "12%", c: "num" },
          { l: "Vol. lalu", w: "8%", c: "num" }, { l: "Vol. kum.", w: "8%", c: "num" }, { l: "Nilai periode ini", w: "13%", c: "num" }], rows,
          [[{ s: 8, h: "NILAI PEKERJAAN PERIODE INI", c: "num" }, { h: F.num(x.bruto), c: "num" }],
           [{ s: 8, h: "Retensi " + F.num(x.retPct, 2) + "%", c: "num" }, { h: "(" + F.num(x.ret) + ")", c: "num" }],
           [{ s: 8, h: "Potongan kasbon" + (x.kasbonIds && x.kasbonIds.length ? " (" + x.kasbonInfo + ")" : ""), c: "num" }, { h: "(" + F.num(x.kasbon) + ")", c: "num" }],
           [{ s: 8, h: "DIBAYARKAN", c: "num" }, { h: F.num(x.bayar), c: "num" }]], "Opname borongan") +
        terbilangLine(x.bayar) + textBlock("Catatan", x.catatan);
    }
  });

  DF.define({
    type: "KSB", title: "Kasbon", tabLabel: "Kasbon (KSB)", reportTitle: "BUKTI KASBON", page: "hr/mandor/", no: "KSB-{S}-{nnn}",
    orientation: "portrait", create: "Staff", approve: { check: "Team Leader", approve: "Team Leader" },
    sign: [["Penerima", "Mandor / tukang"], ["Diserahkan oleh", "Site admin"], ["Disetujui oleh", "Site Manager"]],
    intro: "Uang muka upah mandor/tukang. Kasbon disetujui otomatis dipotong pada opname mandor berikutnya.",
    newLabel: "Catat kasbon",
    list: [
      { label: "Tanggal", get: function (d) { return F.dateShort(d.data.date); } },
      { label: "Nama", get: function (d) { return esc(d.data.nama || ""); } },
      { label: "Nilai", num: true, get: function (d) { return F.rp(d.data.nilai); } },
      { label: "Potongan", get: function (d) { var m = kasbonUser(d); return m ? badge("ok", "Dipotong " + m.no) : badge("warn", "Belum dipotong"); } }
    ],
    summary: function (d) { return (d.data.nama || "") + " · " + F.rp(d.data.nilai); },
    fields: [
      { key: "nama", label: "Nama penerima", type: "text", required: true, list: mandorNames },
      { key: "date", label: "Tanggal", type: "date", required: true },
      { key: "nilai", label: "Nilai kasbon", type: "money", required: true },
      { key: "alasan", label: "Keperluan", type: "text", full: true },
      { key: "foto", label: "Foto tanda terima", type: "photos" }
    ],
    compute: function (d) { if (!d.data.date) d.data.date = today(); },
    validate: function (d) {
      var m = []; if (!(num(d.data.nilai) > 0)) m.push("nilai kasbon");
      var open = sum(kasbonOpen(d.data.nama || "").filter(function (k) { return k.id !== d.id; }), function (k) { return k.data.nilai; });
      if (open + num(d.data.nilai) > 5000000 && !d.data.alasan) m.push("keperluan (total kasbon terbuka > Rp5 juta)");
      return m;
    },
    report: function (d) {
      var x = d.data;
      return kv([["Diterima oleh", x.nama], ["Tanggal", F.date(x.date)], ["Nilai", F.rp(x.nilai)], ["Keperluan", x.alasan], ["Status potongan", kasbonUser(d) ? "Dipotong pada " + kasbonUser(d).no : "Belum dipotong"]]) +
        terbilangLine(x.nilai) + '<p class="report__note">Kasbon ini akan dipotong dari pembayaran opname mandor / upah berikutnya.</p>';
    }
  });

  DF.define({
    type: "LBR", title: "Perintah & Rekap Lembur", tabLabel: "Lembur (LBR)", reportTitle: "SURAT PERINTAH & REKAP LEMBUR", page: "hr/mandor/", no: "LBR-{S}-{nnn}",
    orientation: "portrait", create: "Staff", approve: { check: "Team Leader", approve: "Head" },
    sign: [["Diajukan oleh", "Pelaksana"], ["Diperiksa oleh", "Site Manager"], ["Disetujui oleh", "Project Manager"]],
    intro: "Lembur harian tenaga kerja: jam pertama 1,5× dan jam berikutnya 2× upah sejam (hari kerja); hari libur 2× / 3× / 4× sesuai Kepmenaker 102/2004.",
    newLabel: "Catat lembur",
    list: [
      { label: "Tanggal", get: function (d) { return F.dateShort(d.data.date); } },
      { label: "Pekerjaan", get: function (d) { return esc(d.data.pekerjaan || ""); } },
      { label: "Orang", num: true, get: function (d) { return String((d.data.rows || []).length); } },
      { label: "Biaya", num: true, get: function (d) { return F.rp(d.data.total); } }
    ],
    summary: function (d) { return F.rp(d.data.total); },
    fields: [
      { key: "date", label: "Tanggal lembur", type: "date", required: true },
      { key: "hari", label: "Jenis hari", type: "select", options: ["Hari kerja", "Hari libur / istirahat mingguan"], default: "Hari kerja" },
      { key: "pekerjaan", label: "Pekerjaan / alasan lembur", type: "text", full: true, required: true },
      { key: "wbs", label: "Item RAB", type: "wbs" },
      { key: "jamKerja", label: "Jam kerja normal per hari", type: "number", help: "Untuk upah sejam = upah harian ÷ jam kerja normal (6 hari kerja: 7 jam)." },
      { key: "rows", label: "Tenaga kerja", type: "table", totals: ["biaya"], addLabel: "Tambah orang",
        columns: [
          { key: "nama", label: "Nama", type: "text", width: "26%" }, { key: "keahlian", label: "Keahlian", type: "select", options: ["Mandor", "Kepala tukang", "Tukang", "Pekerja"] },
          { key: "upah", label: "Upah harian", type: "money" }, { key: "jam", label: "Jam lembur", type: "number" },
          { key: "biaya", label: "Upah lembur", type: "computed", format: "money", calc: function (r, d) { return lemburUpah(r, d); } }
        ] },
      { key: "total", label: "Total upah lembur", type: "computed", format: "money" },
      { key: "catatan", label: "Catatan", type: "textarea" }
    ],
    init: function (d) { d.data.jamKerja = 7; d.data.hari = "Hari kerja"; },
    compute: function (d) { var x = d.data; if (!x.date) x.date = today(); if (!x.jamKerja) x.jamKerja = 7; x.total = round(sum(x.rows, function (r) { return lemburUpah(r, d); })); },
    validate: function (d) { var r = d.data.rows || []; if (!r.length) return ["tenaga kerja"]; if (r.some(function (x) { return num(x.jam) > (d.data.hari === "Hari kerja" ? 4 : 11); })) return ["jam lembur melebihi batas (4 jam hari kerja / 11 jam hari libur)"]; return []; },
    report: function (d) {
      var x = d.data, rows = (x.rows || []).map(function (r, i) { return [String(i + 1), esc(r.nama), esc(r.keahlian || ""), F.num(r.upah), F.num(r.jam, 1), F.num(lemburUpah(r, d))]; });
      return kv([["Tanggal", F.date(x.date) + " (" + (x.hari || "Hari kerja") + ")"], ["Pekerjaan", x.pekerjaan], ["Upah sejam", "upah harian ÷ " + F.num(x.jamKerja, 0) + " jam"]]) +
        rtable([{ l: "No", w: "5%", c: "ctr" }, { l: "Nama" }, { l: "Keahlian", w: "14%" }, { l: "Upah harian", w: "15%", c: "num" }, { l: "Jam", w: "8%", c: "num" }, { l: "Upah lembur", w: "16%", c: "num" }], rows,
          [[{ s: 5, h: "TOTAL", c: "num" }, { h: F.num(x.total), c: "num" }]], "Rekap lembur") + textBlock("Catatan", x.catatan);
    }
  });
  function lemburUpah(r, d) {
    var x = (d && d.data) || {}, perJam = num(r.upah) / (num(x.jamKerja) || 7), j = num(r.jam), f = 0;
    if (x.hari && x.hari !== "Hari kerja") {   // hari libur (6 hari kerja): 7 jam pertama 2×, jam ke-8 3×, jam ke-9 s.d. 11 4×
      f = Math.min(j, 7) * 2 + Math.min(Math.max(j - 7, 0), 1) * 3 + Math.max(j - 8, 0) * 4;
    } else f = Math.min(j, 1) * 1.5 + Math.max(j - 1, 0) * 2;
    return round(perJam * f);
  }

  /* =========================================================
     STK — Stok opname material, waste & MOS
     ========================================================= */
  function received() {   // {nama: {nama, sat, vol, harga}} dari PNR disetujui (harga dari PO)
    var out = {};
    S.docs.list({ type: "PNR", where: function (d) { return d.status === "disetujui"; } }).forEach(function (p) {
      var po = S.docs.get(p.data.po), price = {};
      ((po && po.data.items) || []).forEach(function (it) { price[norm(it.nama)] = num(it.harga); });
      (p.data.items || []).forEach(function (it) {
        var k = norm(it.nama); if (!k) return;
        var o = out[k] || (out[k] = { kode: it.kode || "", nama: it.nama, sat: it.sat || "", vol: 0, harga: 0 });
        if (!o.kode && it.kode) o.kode = it.kode;
        o.vol += num(it.volTerima); if (price[k]) o.harga = price[k];
      });
    });
    return out;
  }
  function stkRows(d) {
    var rec = received(), prev = S.docs.list({ type: "STK", where: function (x) { return x.id !== d.id && live(x); } }).sort(function (a, b) { return (b.seq || 0) - (a.seq || 0); })[0];
    var old = {}; ((prev && prev.data.rows) || []).forEach(function (r) { old[norm(r.nama)] = r; });
    return Object.keys(rec).map(function (k) {
      var r = rec[k], o = old[k] || {};
      return { kode: r.kode || o.kode || "", nama: r.nama, sat: r.sat, diterima: Math.round(r.vol * 100) / 100, terpakai: num(o.terpakai), terpasang: num(o.terpasang), fisik: "", harga: r.harga, batasWaste: o.batasWaste != null ? o.batasWaste : 5 };
    });
  }
  function stkCalc(r) {
    var teori = num(r.diterima) - num(r.terpakai), fisik = r.fisik === "" || r.fisik == null ? teori : num(r.fisik);
    var selisih = fisik - teori, waste = num(r.terpakai) - num(r.terpasang);
    return { teori: teori, fisik: fisik, selisih: selisih, wastePct: num(r.terpakai) ? waste / num(r.terpakai) * 100 : 0, mos: Math.max(0, fisik) * num(r.harga) };
  }
  DF.define({
    type: "STK", title: "Stok Opname Material", tabLabel: "Stok opname (STK)", reportTitle: "STOK OPNAME, WASTE & MATERIAL ON SITE", page: "pengadaan/stok/", no: "STK-{S}-{nn}",
    orientation: "landscape", create: "Staff", approve: { check: "Team Leader", approve: "Head" },
    sign: [["Dihitung oleh", "Gudang / logistik"], ["Diperiksa oleh", "Site Manager"], ["Disetujui oleh", "Project Manager"]],
    intro: "Rekonsiliasi material: diterima (PNR) − terpakai = stok teoretis, dibandingkan hitung fisik. Waste = terpakai − terpasang (volume opname). Nilai stok fisik = Material On Site (MOS).",
    newLabel: "Stok opname baru",
    list: [
      { label: "Tanggal", get: function (d) { return F.dateShort(d.data.date); } },
      { label: "Item", num: true, get: function (d) { return String((d.data.rows || []).length); } },
      { label: "MOS", num: true, get: function (d) { return F.rp(d.data.mos); } },
      { label: "Waste lewat batas", get: function (d) { var n = num(d.data.overWaste); return n ? badge("bad", n + " item") : badge("ok", "Aman"); } }
    ],
    summary: function (d) { return "MOS " + F.rp(d.data.mos); },
    fields: [
      { key: "date", label: "Tanggal hitung", type: "date", required: true },
      { key: "rows", label: "Material", type: "table", addLabel: "Tambah material", seedLabel: "Tarik dari penerimaan (PNR)", seed: function (d) { return stkRows(d); }, totals: ["mos"],
        columns: [
          { key: "nama", label: "Material", type: "text", width: "18%" }, { key: "sat", label: "Sat.", type: "text", width: "6%" },
          { key: "diterima", label: "Diterima", type: "number" }, { key: "terpakai", label: "Terpakai (keluar gudang)", type: "number" },
          { key: "terpasang", label: "Terpasang (volume opname)", type: "number" },
          { key: "teori", label: "Stok teoretis", type: "computed", format: "number", calc: function (r) { return Math.round(stkCalc(r).teori * 100) / 100; } },
          { key: "fisik", label: "Hitung fisik", type: "number" },
          { key: "selisih", label: "Selisih", type: "computed", format: "number", calc: function (r) { return Math.round(stkCalc(r).selisih * 100) / 100; } },
          { key: "waste", label: "Waste %", type: "computed", format: "percent", calc: function (r) { return stkCalc(r).wastePct; } },
          { key: "batasWaste", label: "Batas %", type: "percent" },
          { key: "harga", label: "Harga", type: "money" },
          { key: "mos", label: "Nilai MOS", type: "computed", format: "money", calc: function (r) { return round(stkCalc(r).mos); } }
        ] },
      { key: "mos", label: "Total material on site", type: "computed", format: "money" },
      { key: "overWaste", label: "Item waste melebihi batas", type: "computed", format: "number" },
      { key: "selisihNilai", label: "Nilai selisih stok (hilang/rusak)", type: "computed", format: "money" },
      { key: "foto", label: "Foto gudang / stok", type: "photos" },
      { key: "catatan", label: "Catatan & tindak lanjut", type: "textarea" }
    ],
    init: function (d) { d.data.rows = stkRows(d); },
    compute: function (d) {
      var x = d.data; if (!x.date) x.date = today();
      x.mos = round(sum(x.rows, function (r) { return stkCalc(r).mos; }));
      x.overWaste = (x.rows || []).filter(function (r) { return stkCalc(r).wastePct > num(r.batasWaste == null ? 5 : r.batasWaste); }).length;
      x.selisihNilai = round(sum(x.rows, function (r) { var c = stkCalc(r); return c.selisih < 0 ? -c.selisih * num(r.harga) : 0; }));
    },
    report: function (d) {
      var x = d.data, rows = (x.rows || []).map(function (r, i) {
        var c = stkCalc(r), bad = c.wastePct > num(r.batasWaste == null ? 5 : r.batasWaste);
        return [String(i + 1), esc(r.nama), esc(r.sat), F.num(r.diterima, 2), F.num(r.terpakai, 2), F.num(r.terpasang, 2), F.num(c.teori, 2), F.num(c.fisik, 2), F.num(c.selisih, 2),
          (bad ? "<strong>" : "") + F.num(c.wastePct, 1) + "%" + (bad ? "</strong>" : ""), F.num(c.mos)];
      });
      return kv([["Tanggal hitung", F.date(x.date)], ["Item waste lewat batas", String(x.overWaste || 0)], ["Nilai selisih stok", F.rp(x.selisihNilai)]]) +
        rtable([{ l: "No", w: "4%", c: "ctr" }, { l: "Material" }, { l: "Sat.", w: "5%", c: "ctr" }, { l: "Diterima", w: "8%", c: "num" }, { l: "Terpakai", w: "8%", c: "num" }, { l: "Terpasang", w: "8%", c: "num" },
          { l: "Teoretis", w: "8%", c: "num" }, { l: "Fisik", w: "8%", c: "num" }, { l: "Selisih", w: "8%", c: "num" }, { l: "Waste", w: "7%", c: "num" }, { l: "MOS (Rp)", w: "12%", c: "num" }], rows,
          [[{ s: 10, h: "TOTAL MATERIAL ON SITE", c: "num" }, { h: F.num(x.mos), c: "num" }]], "Rekonsiliasi material") +
        textBlock("Catatan & tindak lanjut", x.catatan);
    }
  });

  /* =========================================================
     Panel live
     ========================================================= */
  var PANELS = {};

  /* ---- Pajak: profil + kalkulator + rekap masa ---- */
  function opt(list, v) { return list.map(function (o) { return '<option value="' + esc(o.value) + '"' + (o.value === v ? " selected" : "") + ">" + esc(o.label) + "</option>"; }).join(""); }
  /* Jenis klien dari registri (clients.php, Team Leader+) → saran "Pemberi tugas" di profil pajak. Hanya jenis & nama, tanpa NIK/NPWP. */
  var TAXREG = { asked: "", code: "", jenis: "", nama: "" };
  function loadTaxReg() {
    var code = S.current();
    if (!S.atLeast("Team Leader") || TAXREG.asked === code) return; TAXREG.asked = code;
    fetch(S.apiUrl("clients.php?action=by_project&project=" + encodeURIComponent(code) + "&_=" + Date.now()), { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      var c = j && j.ok && (j.items || [])[0];
      if (c) { TAXREG.code = code; TAXREG.jenis = c.jenis || ""; TAXREG.nama = c.nama || ""; renderPanels(); }
    }).catch(function () {});
  }
  function taxHint(p) {
    if (!S.atLeast("Team Leader") || TAXREG.code !== S.current()) return "";
    var want = TAXREG.jenis === "Badan usaha" ? "badan" : TAXREG.jenis === "Orang pribadi" ? "op" : "";
    if (!want || want === p.pengguna) return "";
    return '<p class="plus-hint" role="status">Data klien (' + esc(TAXREG.nama) + ") tercatat <strong>" + esc(TAXREG.jenis) + "</strong>, sedangkan profil pajak memakai “" + (p.pengguna === "badan" ? "Badan / instansi" : "Orang pribadi") +
      '”. <button type="button" class="btn btn--sm" data-plus-tax-sync="' + want + '">Samakan dengan data klien</button></p>';
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-plus-tax-sync]"); if (!b) return;
    DATax.setProfile({ pengguna: b.getAttribute("data-plus-tax-sync") === "badan" ? "badan" : "op" });
    if (window.DAUI && DAUI.toast) DAUI.toast("Profil pajak disamakan dengan data klien.", "ok");
    renderPanels();
  });
  PANELS.pajak = function () {
    var p = DATax.profile(), can = S.atLeast("Team Leader");
    loadTaxReg();
    var h = '<div class="panel plus-tax"><div class="panel__head"><h2>Profil pajak proyek</h2><span class="muted small">' + esc(DATax.describe(p)) + "</span></div>" +
      taxHint(p) + '<form class="plus-form" data-plus-form="tax">' +
      '<label>Jenis layanan<select name="layanan"' + (can ? "" : " disabled") + ">" + opt(LAYANAN, p.layanan) + "</select></label>" +
      '<label>Sertifikasi / kualifikasi penyedia<select name="kualifikasi"' + (can ? "" : " disabled") + ">" + opt(KUALIFIKASI, p.kualifikasi) + "</select></label>" +
      '<label>Pemberi tugas<select name="pengguna"' + (can ? "" : " disabled") + ">" + opt([{ value: "op", label: "Orang pribadi — PPh disetor sendiri penyedia" }, { value: "badan", label: "Badan / instansi — PPh dipotong pemberi tugas" }], p.pengguna) + "</select></label>" +
      '<label>Status PPN penyedia<select name="pkp"' + (can ? "" : " disabled") + ">" + opt([{ value: "1", label: "PKP — pungut PPN" }, { value: "0", label: "Non-PKP — tanpa PPN" }], p.pkp ? "1" : "0") + "</select></label>" +
      '<label>Skema PPN<select name="dppNilaiLain"' + (can ? "" : " disabled") + ">" + opt([{ value: "1", label: "12% × DPP nilai lain 11/12 (PMK 131/2024, kode 04)" }, { value: "0", label: "Tarif penuh × harga (kode 01)" }], p.dppNilaiLain ? "1" : "0") + "</select></label>" +
      '<label>Tarif PPh manual (%)<input name="override" type="number" inputmode="decimal" step="0.01" min="0" max="10" placeholder="otomatis ' + F.num(DATax.pphPct(Object.assign({}, p, { override: "" })), 2) + '" value="' + esc(p.override) + '"' + (can ? "" : " disabled") + "></label>" +
      "</form>" + (can ? "" : '<p class="muted small">Hanya Team Leader ke atas yang dapat mengubah profil pajak.</p>') + "</div>";
    var nilai = num(sessionStorage.getItem("da_taxcalc") || 100000000), t = DATax.calc(nilai, p);
    h += '<div class="panel plus-calc"><div class="panel__head"><h2>Kalkulator cepat</h2></div>' +
      '<label class="plus-calc__in">Nilai jasa tanpa PPN (Rp)<input type="number" inputmode="decimal" min="0" step="1000" data-plus-calc value="' + nilai + '"></label>' +
      '<dl class="plus-dl">' +
      "<dt>DPP nilai lain PPN</dt><dd>" + F.rp(t.ppnBase) + "</dd><dt>PPN " + F.num(t.ppnTarif, 0) + "%</dt><dd>" + F.rp(t.ppn) + " <span class=\"muted small\">(efektif " + F.num(t.ppnEff, 2) + "%)</span></dd>" +
      "<dt>Jumlah tagihan</dt><dd><strong>" + F.rp(t.tagihan) + "</strong></dd>" +
      "<dt>PPh Final 4(2) " + F.num(t.pphPct, 2) + "%</dt><dd>" + F.rp(t.pph) + " <span class=\"muted small\">" + (t.withheld ? "dipotong klien" : "setor sendiri, KAP-KJS " + t.kap) + "</span></dd>" +
      "<dt>Neto diterima</dt><dd><strong>" + F.rp(t.neto) + "</strong></dd>" +
      "<dt>Uang bersih setelah setor pajak</dt><dd>" + F.rp(t.tagihan - t.ppn - t.pph) + ' <span class="muted small">(PPN disetor lewat SPT Masa PPN)</span></dd>' +
      "<dt>e-Meterai kuitansi</dt><dd>" + (t.meterai ? "Wajib Rp10.000" : "Tidak wajib (≤ Rp5 juta)") + "</dd></dl></div>";
    // rekap masa dari BIL
    var bills = S.docs.list({ type: "BIL", where: function (d) { return d.status === "disetujui"; } }), byM = {};
    bills.forEach(function (b) {
      var m = String(b.data.date || "").slice(0, 7), t2 = DATax.calc(b.data.dpp, b.data.tax), o = byM[m] || (byM[m] = { ppn: 0, pphPotong: 0, pphSetor: 0, dpp: 0, n: 0, ntpn: true });
      o.dpp += t2.dpp; o.ppn += t2.ppn; if (t2.withheld) o.pphPotong += t2.pph; else { o.pphSetor += t2.pph; if (!b.data.ntpn) o.ntpn = false; } o.n++;
    });
    var rows = Object.keys(byM).sort().map(function (m) {
      var o = byM[m], due = DATax.dueDates(m + "-01"), late = !o.ntpn && o.pphSetor && due.setor < today();
      return [esc(m), String(o.n), F.rp(o.dpp), F.rp(o.ppn), F.rp(o.pphPotong), F.rp(o.pphSetor), F.dateShort(due.setor) + " / " + F.dateShort(due.lapor),
        o.pphSetor ? (o.ntpn ? badge("ok", "NTPN lengkap") : badge(late ? "bad" : "warn", late ? "Terlambat setor" : "Belum setor")) : badge("neutral", "—")];
    });
    h += '<div class="panel"><div class="panel__head"><h2>Rekap pajak per masa (dari paket tagihan disetujui)</h2></div>' +
      ptable(["Masa", "Tagihan", "DPP jasa", "PPN keluaran", "PPh dipotong klien", "PPh setor sendiri", "Batas setor / lapor", "Status"], rows, null, [1, 2, 3, 4, 5]) +
      '<p class="muted small">Acuan: PP 9/2022 (PPh Final jasa konstruksi), PMK 131/2024 (PPN 12% DPP nilai lain 11/12), UU 10/2020 (Bea Meterai). Pelaporan melalui Coretax DJP. Konsultasikan kasus khusus dengan konsultan pajak.</p></div>';

    // Pelacak Bukti Potong PPh 4(2) (Bupot Unifikasi), Faktur Pajak & NTPN per tagihan
    var trackRows = [];
    var missBupot = 0, missFaktur = 0, missNtpn = 0;
    bills.forEach(function (b) {
      var x = b.data || {}, t2 = DATax.calc(x.dpp, x.tax);
      var needF = t2.ppn > 0, hasF = !!(x.noFaktur && String(x.noFaktur).trim());
      var needB = t2.withheld && t2.pph > 0, hasB = !!(x.buktiPotong && String(x.buktiPotong).trim());
      var needN = !t2.withheld && t2.pph > 0, hasN = !!(x.ntpn && String(x.ntpn).trim());
      if (needF && !hasF) missFaktur++;
      if (needB && !hasB) missBupot++;
      if (needN && !hasN) missNtpn++;
      var fCell = !needF ? '<span class="muted small">Non-PKP</span>' : (hasF ? badge("ok", "Lengkap") + '<br><span class="muted small">' + esc(x.noFaktur) + "</span>" : badge("warn", "Belum diisi"));
      var pCell = needB
        ? (hasB ? badge("ok", "Bupot ada") + '<br><span class="muted small">' + esc(x.buktiPotong) + "</span>" : badge("bad", "Bupot belum diterima"))
        : (needN ? (hasN ? badge("ok", "NTPN ada") + '<br><span class="muted small">' + esc(x.ntpn) + "</span>" : badge("warn", "Belum setor NTPN")) : "—");
      var act = (needB && !hasB) ? '<button type="button" class="btn btn--sm" data-plus-wa-bupot="' + esc(b.id) + '">Minta Bupot WA</button>' : "";
      trackRows.push([docLink(b), F.dateShort(x.date), F.rp(t2.dpp), F.rp(t2.pph), fCell, pCell, act]);
    });
    var missTot = missBupot + missFaktur + missNtpn;
    h += '<div class="panel"><div class="panel__head"><h2>Pelacak Faktur Pajak &amp; Bukti Potong PPh 4(2)</h2>' +
      (bills.length ? (missTot ? badge("warn", missTot + " dokumen belum lengkap") : badge("ok", "Semua lengkap")) : "") + "</div>" +
      (bills.length
        ? ptable(["Tagihan", "Tanggal", "DPP", "PPh 4(2)", "Faktur Pajak", "Bukti Potong / NTPN", ""], trackRows, null, [2, 3])
        : '<p class="muted small">Belum ada Paket Tagihan (BIL) yang disetujui. Setelah BIL disetujui, kelengkapan Faktur Pajak &amp; Bukti Potong PPh 4(2) otomatis dilacak di sini.</p>') +
      "</div>";
    return h;
  };
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-plus-wa-bupot]"); if (!b) return;
    var doc = S.docs.get(b.getAttribute("data-plus-wa-bupot")); if (!doc) return;
    var x = doc.data || {}, t = DATax.calc(x.dpp, x.tax), p = S.project() || {};
    var ph = "";
    try {
      var ld = S.docs.list({ type: "LEAD", scope: "global", where: function (d) { return d.data && d.data.proyek === p.code; } })[0];
      if (ld && ld.data && ld.data.kontak) ph = String(ld.data.kontak).replace(/[^\s,;]+@[^\s,;]+/g, "");
    } catch (err) {}
    var txt = "Yth. Bapak/Ibu " + (p.client || "Pemberi Tugas") + ",\n\n" +
      "Mohon kesediaannya mengirimkan *Bukti Potong PPh Final Pasal 4(2) (Bupot Unifikasi)* untuk tagihan proyek *" + (p.name || p.code || "") + "*:\n" +
      "• No. Tagihan: " + doc.no + " (" + F.date(x.date) + ")\n" +
      "• DPP Jasa: " + F.rp(t.dpp) + "\n" +
      "• PPh Final 4(2) (" + F.num(t.pphPct, 2) + "%): *" + F.rp(t.pph) + "*\n\n" +
      "Bukti potong tersebut kami perlukan untuk arsip perpajakan & pelaporan SPT Tahunan. Terima kasih." + DAWA.sign();
    DAWA.open(ph, txt);
  });

  /* ---- Arus kas & Earned RAP ---- */
  function actualCost(upTo) {
    var ok = function (d) { return d.status === "disetujui" && (!upTo || String(d.data.date || d.data.sampai || "") <= upTo); };
    var byr = sum(S.docs.list({ type: "BYR", where: ok }), function (d) { return d.data.nilai; });
    var byt = sum(S.docs.list({ type: "BYT", where: ok }), function (d) { return num(d.data.bruto || d.data.nilai); });
    var kas = sum(S.docs.list({ type: "KAS", where: ok }), function (d) { return d.data.keluar; });
    var mdr = sum(S.docs.list({ type: "MDR", where: ok }), function (d) { return num(d.data.bruto); });
    var lbr = sum(S.docs.list({ type: "LBR", where: ok }), function (d) { return d.data.total; });
    return { byr: byr, byt: byt, kas: kas, mdr: mdr, lbr: lbr, total: byr + byt + kas + mdr + lbr };
  }
  function actualCashOut(upTo) {
    var ok = function (d) { return d.status === "disetujui" && (!upTo || String(d.data.date || d.data.sampai || "") <= upTo); };
    var byr = sum(S.docs.list({ type: "BYR", where: ok }), function (d) { return d.data.nilai; });
    var byt = sum(S.docs.list({ type: "BYT", where: ok }), function (d) { return d.data.nilai; });
    var kas = sum(S.docs.list({ type: "KAS", where: ok }), function (d) { return d.data.keluar; });
    var mdr = sum(S.docs.list({ type: "MDR", where: ok }), function (d) { return d.data.bayar != null ? num(d.data.bayar) : num(d.data.bruto); });
    var lbr = sum(S.docs.list({ type: "LBR", where: ok }), function (d) { return d.data.total; });
    var ksb = sum(S.docs.list({ type: "KSB", where: ok }), function (d) { return d.data.nilai; });
    return { byr: byr, byt: byt, kas: kas, mdr: mdr, lbr: lbr, ksb: ksb, total: byr + byt + kas + mdr + lbr + ksb };
  }
  function cashPlan() {
    var ks = window.DACalc ? DACalc.kurvaS() : [], wk = weeks(), K = kontrakNilai() || rapDirect().rab, bc = btlCalc();
    var bac = bc.rapTotal, terms = terminList(), lagIn = 2, lagOut = 1, n = Math.max(ks.length, wk.length) + lagIn + 1;
    var inW = [], outW = [];
    for (var i = 0; i < n; i++) { inW.push(0); outW.push(0); }
    ks.forEach(function (k, i) { var j = Math.min(n - 1, i + lagOut); outW[j] += bac * num(k.plan) / 100; });
    terms.forEach(function (t) {
      var w = 0;
      if (t.progress) { var hit = ks.filter(function (k) { return k.cum >= t.progress - 1e-6; })[0]; w = hit ? hit.w : ks.length; }
      else if (/retensi|pemeliharaan/i.test(t.label || "")) w = ks.length;
      inW[Math.min(n - 1, w + (w ? lagIn - 1 : 0))] += num(t.value);
    });
    var ci = 0, co = 0, rows = [];
    for (var w2 = 0; w2 < n; w2++) { ci += inW[w2]; co += outW[w2]; rows.push({ w: w2 + 1, inn: inW[w2], out: outW[w2], cin: ci, cout: co, net: ci - co, plan: (ks[w2] || ks[ks.length - 1] || { cum: 0 }).cum }); }
    var peak = rows.reduce(function (m, r) { return Math.min(m, r.net); }, 0);
    return { rows: rows, bac: bac, btl: bc.btl, K: K, peak: peak, terms: terms };
  }
  function actualCash(wk) {   // kumulatif aktual per minggu: masuk (BIL/INV disetujui & dibayar) & keluar (kas keluar aktual)
    return wk.map(function (w) {
      var end = w.end;
      var inBil = sum(S.docs.list({ type: "BIL", where: function (d) { return d.status === "disetujui" && d.data.tglBayar && d.data.tglBayar <= end; } }), function (d) { return bilPaid(d.data); });
      var inInv = sum(S.docs.list({ type: "INV", where: function (d) { return d.status === "disetujui" && d.data.tglBayar && d.data.tglBayar <= end; } }), function (d) {
        var x = d.data, tag = num(x.nilai) + round(num(x.nilai) * num(x.ppnPct) / 100), net = tag - round(num(x.nilai) * num(x.pphPct) / 100);
        return x.statusBayar === "Lunas" ? net : x.statusBayar === "Sebagian" ? num(x.diterima) : 0; });
      return { w: w.w, cin: inBil + inInv, cout: actualCashOut(end).total };
    });
  }
  function svgCash(plan, act) {
    var ph = window.innerWidth <= 640, W = ph ? Math.max(270, Math.min(330, window.innerWidth - 56)) : 860, H = ph ? 260 : 300, L = ph ? 44 : 70, R = ph ? 8 : 16, T = 16, B = 34, rows = plan.rows, n = rows.length;   // ponsel: kanvas ~lebar layar → label tetap ≥ 11px
    var max = Math.max(1, plan.K * 1.05, rows.length ? rows[n - 1].cout : 0), min = Math.min(0, plan.peak * 1.1);
    function x(i) { return L + (W - L - R) * (i + 0.5) / n; }
    function y(v) { return T + (H - T - B) * (max - v) / (max - min || 1); }
    function path(arr, key) { return arr.map(function (r, i) { return (i ? "L" : "M") + x(i).toFixed(1) + "," + y(r[key]).toFixed(1); }).join(""); }
    var g = "", ticks = 5;
    for (var t = 0; t <= ticks; t++) { var v = min + (max - min) * t / ticks; g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v).toFixed(1) + '" y2="' + y(v).toFixed(1) + '" class="plus-grid"/><text x="' + (L - 6) + '" y="' + (y(v) + 4).toFixed(1) + '" text-anchor="end" class="plus-axis">' + F.num(v / 1e6, 0) + "</text>"; }
    rows.forEach(function (r, i) { if (i % Math.ceil(n / (ph ? 6 : 14)) === 0) g += '<text x="' + x(i).toFixed(1) + '" y="' + (H - 12) + '" text-anchor="middle" class="plus-axis">M' + r.w + "</text>"; });
    var bw = ph ? Math.max(3, Math.min(12, Math.round((W - L - R) / n * 0.6))) : 12;
    var bars = rows.map(function (r, i) { var y0 = y(0), y1 = y(r.net); return '<rect class="' + (r.net < 0 ? "plus-bar--neg" : "plus-bar--pos") + '" x="' + (x(i) - bw / 2).toFixed(1) + '" width="' + bw + '" y="' + Math.min(y0, y1).toFixed(1) + '" height="' + Math.abs(y1 - y0).toFixed(1) + '"/>'; }).join("");
    var a = act.filter(function (r) { return r.cin || r.cout; });
    return '<svg class="plus-chart" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Kurva S arus kas rencana dan aktual (juta rupiah)">' + g +
      '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(0).toFixed(1) + '" y2="' + y(0).toFixed(1) + '" class="plus-zero"/>' + bars +
      '<path d="' + path(rows, "cin") + '" class="plus-line plus-line--in"/><path d="' + path(rows, "cout") + '" class="plus-line plus-line--out"/>' +
      (a.length ? '<path d="' + path(act, "cin") + '" class="plus-line plus-line--in plus-line--act"/><path d="' + path(act, "cout") + '" class="plus-line plus-line--out plus-line--act"/>' : "") + "</svg>" +
      '<p class="plus-legend"><span class="plus-legend__i"><span class="k k--in"></span>Kas masuk rencana</span><span class="plus-legend__i"><span class="k k--out"></span>Kas keluar rencana</span><span class="plus-legend__i"><span class="k k--act"></span>garis putus = aktual</span><span class="plus-legend__i"><span class="k k--neg"></span>posisi kas bersih (juta Rp)</span></p>';
  }
  PANELS["arus-kas"] = function () {
    var plan = cashPlan(), wk = weeks(), act = actualCash(wk), t = today();
    var prog = window.DACalc ? num(DACalc.realisasi({}).total) : 0, planNow = window.DACalc ? num(DACalc.planCumAt(t)) : 0, ac = actualCashOut(t), rl = rapl(t);
    var ev = plan.bac * prog / 100, pv = plan.bac * planNow / 100;
    var cpi = rl.total ? ev / rl.total : 0, spi = pv ? ev / pv : 0, eac = cpi ? plan.bac / cpi : plan.bac, margin = plan.K - eac - plan.K * DATax.pphPct() / 100;
    function k(label, val, sub, kind) { return '<section class="panel kpi' + (kind ? " kpi--" + kind : "") + '"><span class="label">' + label + '</span><span class="value">' + val + '</span><span class="muted small">' + sub + "</span></section>"; }
    var h = '<div class="grid grid-4">' +
      k("CPI<sub>RAP</sub>", rl.total ? F.num(cpi, 2) : "—", "EV " + F.rp(ev) + " ÷ RAPL " + F.rp(rl.total), rl.total ? (cpi >= 1 ? "ok" : cpi >= 0.95 ? "warn" : "bad") : "") +
      k("SPI", pv ? F.num(spi, 2) : "—", "progres " + F.pct(prog) + " vs rencana " + F.pct(planNow), pv ? (spi >= 1 ? "ok" : spi >= 0.9 ? "warn" : "bad") : "") +
      k("Perkiraan biaya akhir (EAC)", F.rp(eac), "BAC = RAP " + F.rp(plan.bac) + (plan.btl ? " (termasuk BTL " + F.rp(plan.btl) + ")" : "")) +
      k("Proyeksi margin bersih", F.rp(margin), plan.K ? F.pct(margin / plan.K * 100, 1) + " dari kontrak, setelah PPh Final" : "", margin >= 0 ? "ok" : "bad") + "</div>";
    h += '<div class="panel"><div class="panel__head"><h2>Kurva S arus kas</h2><span class="muted small">Kebutuhan modal kerja puncak: <strong>' + F.rp(-plan.peak) + "</strong></span></div>" + svgCash(plan, act) +
      '<p class="muted small">Kas keluar rencana = BAC × bobot rencana Kurva S (bayar +1 minggu). Kas masuk rencana = termin kontrak saat progres rencana mencapai syarat (cair +2 minggu). Aktual: tagihan disetujui &amp; dibayar (BIL/INV) serta kas keluar disetujui (BYR, opname tukang BYT, kas kecil, mandor, kasbon, lembur).</p></div>';
    var rows = plan.rows.map(function (r, i) { var a = act[i] || {}; return ["M" + r.w, F.pct(r.plan, 1), F.rp(r.inn), F.rp(r.out), F.rp(r.net), a.cin != null ? F.rp(a.cin) : "", a.cout != null ? F.rp(a.cout) : ""]; });
    h += '<details class="panel"><summary><strong>Tabel arus kas mingguan</strong></summary>' + ptable(["Minggu", "Rencana kum.", "Masuk", "Keluar", "Kas bersih kum.", "Masuk aktual kum.", "Keluar aktual kum."], rows, null, [1, 2, 3, 4, 5, 6]) + "</details>";
    var SRC = { PO: "Material (PO/PNR)", UPH: "Upah mingguan (UPH)", ABS: "Absensi tanpa UPH/BYT", BYR: "Material, Alat & SMKK (BYR)", BYT: "Opname Tukang (BYT)", KAS: "Kas kecil (KAS)", MDR: "Opname mandor (MDR)", LBR: "Lembur (LBR)", RPL: "Realisasi manual (RPL)" };
    h += '<div class="panel"><div class="panel__head"><h2>RAPL — realisasi biaya per sumber</h2><a class="btn btn--sm" href="' + "../../konstruksi/rapl/" + '">Buka RAPL per item</a></div>' +
      ptable(["Sumber", "Nilai"], Object.keys(SRC).filter(function (k) { return rl.bySrc[k]; }).map(function (k) { return [SRC[k], F.rp(rl.bySrc[k])]; }), ["Total RAPL", F.rp(rl.total)], [1]) +
      '<p class="muted small">Kas keluar aktual (grafik) memakai kas dibayar: BYR ' + F.rp(ac.byr) + ", opname tukang (BYT) " + F.rp(ac.byt) + ", kas kecil " + F.rp(ac.kas) + ", mandor " + F.rp(ac.mdr) + ", kasbon " + F.rp(ac.ksb) + ", lembur " + F.rp(ac.lbr) + '. Jangan mencatat biaya yang sama dua kali (mis. pembayaran mandor juga sebagai BYR/BYT tanpa ref).</p></div>';
    return h;
  };

  /* ---- Stok ---- */
  PANELS.stok = function () {
    var rec = received(), last = S.docs.list({ type: "STK", where: live }).sort(function (a, b) { return (b.seq || 0) - (a.seq || 0); })[0];
    var keys = Object.keys(rec);
    var h = '<div class="grid grid-3"><section class="panel kpi"><span class="label">Material diterima</span><span class="value">' + keys.length + '</span><span class="muted small">jenis, dari PNR disetujui</span></section>' +
      '<section class="panel kpi"><span class="label">Material on site (terakhir)</span><span class="value">' + (last ? F.rp(last.data.mos) : "—") + '</span><span class="muted small">' + (last ? docLink(last) + " · " + F.dateShort(last.data.date) : "belum ada stok opname") + "</span></section>" +
      '<section class="panel kpi' + (last && num(last.data.overWaste) ? " kpi--bad" : "") + '"><span class="label">Waste melewati batas</span><span class="value">' + (last ? num(last.data.overWaste) : "—") + '</span><span class="muted small">' + (last ? "selisih hilang/rusak " + F.rp(last.data.selisihNilai) : "") + "</span></section></div>";
    h += '<div class="panel"><div class="panel__head"><h2>Penerimaan kumulatif</h2></div>' + ptable(["Material", "Sat.", "Diterima", "Harga PO", "Nilai"], keys.map(function (k) { var r = rec[k]; return [esc(r.nama), esc(r.sat), F.num(r.vol, 2), F.rp(r.harga), F.rp(r.vol * r.harga)]; }), null, [2, 3, 4]) + "</div>";
    return h;
  };

  /* ---- Mandor ringkas ---- */
  PANELS.mandor = function () {
    var by = {};
    S.docs.list({ type: "MDR", where: live }).forEach(function (d) { var k = d.data.mandor || "—", o = by[k] || (by[k] = { bruto: 0, bayar: 0, ret: 0, prog: 0, last: null }); o.bruto += num(d.data.bruto); o.bayar += num(d.data.bayar); o.ret += num(d.data.ret); if (!o.last || (d.seq || 0) > (o.last.seq || 0)) { o.last = d; o.prog = num(d.data.progres); } });
    var ks = S.docs.list({ type: "KSB", status: ["disetujui"], where: function (k) { return !kasbonUser(k); } });
    var kOpen = {}; ks.forEach(function (k) { kOpen[k.data.nama] = (kOpen[k.data.nama] || 0) + num(k.data.nilai); });
    var names = Object.keys(by).concat(Object.keys(kOpen)).filter(function (v, i, s) { return s.indexOf(v) === i; });
    return '<div class="panel"><div class="panel__head"><h2>Ringkasan mandor borongan</h2></div>' +
      ptable(["Mandor", "Progres paket", "Nilai opname", "Retensi ditahan", "Dibayar", "Kasbon terbuka", "Opname terakhir"], names.map(function (n) {
        var o = by[n] || { bruto: 0, bayar: 0, ret: 0, prog: 0 };
        return [esc(n), F.pct(o.prog, 1), F.rp(o.bruto), F.rp(o.ret), F.rp(o.bayar), kOpen[n] ? badge("warn", F.rp(kOpen[n])) : "—", o.last ? docLink(o.last) : "—"];
      }), null, [1, 2, 3, 4]) + "</div>";
  };

  /* ---------------- render ---------------- */
  function renderPanels() {
    document.querySelectorAll("[data-plus]").forEach(function (el) {
      var fn = PANELS[el.getAttribute("data-plus")] || (window.DAPlus.panels || {})[el.getAttribute("data-plus")];
      if (!fn) return;
      if (el.contains(document.activeElement) && document.activeElement.matches("input,select,textarea")) return;   // jangan hapus input yang sedang diketik
      try { el.innerHTML = fn(); } catch (e) { el.innerHTML = '<p class="muted small">Panel gagal dimuat: ' + esc(e.message) + "</p>"; console.error(e); }
    });
    vis();
  }
  function vis() {
    var h = ""; try { h = decodeURIComponent(location.hash.slice(1)); } catch (e) { h = ""; }
    var editing = /^[A-Z]+:/.test(h);
    document.querySelectorAll("[data-plus]").forEach(function (el) { el.hidden = editing && !el.hasAttribute("data-plus-keep"); });
  }
  document.addEventListener("change", function (e) {
    var f = e.target.closest("[data-plus-form=tax]"); if (!f) return;
    var v = {}; Array.prototype.forEach.call(f.elements, function (el) { if (el.name) v[el.name] = el.value; });
    v.pkp = v.pkp === "1"; v.dppNilaiLain = v.dppNilaiLain === "1";
    DATax.setProfile(v);
    if (window.DAUI && DAUI.toast) DAUI.toast("Profil pajak proyek disimpan.", "ok");
    setTimeout(renderPanels, 0);
  });
  document.addEventListener("input", function (e) {
    if (!e.target.matches("[data-plus-calc]")) return;
    try { sessionStorage.setItem("da_taxcalc", String(num(e.target.value))); } catch (er) {}
    clearTimeout(e.target._t); e.target._t = setTimeout(function () { var el = e.target.closest("[data-plus]"); if (el) { el.innerHTML = PANELS.pajak(); var i = el.querySelector("[data-plus-calc]"); if (i) { i.focus(); i.setSelectionRange && i.type === "text" && i.setSelectionRange(99, 99); } } }, 350);
  });
  window.addEventListener("hashchange", vis);
  var tmr = null;
  function schedule() { clearTimeout(tmr); tmr = setTimeout(renderPanels, 150); }
  try {   // grafik arus kas berukuran beda di ponsel: bangun ulang saat lebar melewati 640px (putar layar / ubah ukuran)
    var mqPh = window.matchMedia && window.matchMedia("(max-width:640px)");
    if (mqPh) { if (mqPh.addEventListener) mqPh.addEventListener("change", schedule); else if (mqPh.addListener) mqPh.addListener(schedule); }
  } catch (e) {}
  document.addEventListener("DOMContentLoaded", function () {
    S.ready().then(function () { setTimeout(renderPanels, 30); });
    S.on("docs", schedule); S.on("data", schedule);
  });

  window.DATax = DATax;
  window.DAWA = DAWA;
  window.DAPlus = {
    num: num, round: round, today: today, addDays: addDays, diffDays: diffDays, sum: sum, badge: badge, norm: norm, live: live,
    kv: kv, rtable: rtable, ptable: ptable, link: link, docLink: docLink, stBadge: stBadge, textBlock: textBlock, terbilangLine: terbilangLine,
    ktrDoc: ktrDoc, kontrakNilai: kontrakNilai, terminList: terminList, cashPlan: cashPlan, actualCost: actualCost, actualCashOut: actualCashOut, rapDirect: rapDirect, jakon: jakon,
    kasbonOpen: kasbonOpen, kasbonUser: kasbonUser,
    btlData: btlData, btlCalc: btlCalc, OH_PRESET: OH_PRESET, SMKK_PRESET: SMKK_PRESET, rapl: rapl, RPL_KAT: RPL_KAT,
    panels: {}, render: renderPanels, mounts: MOUNTS, later: later
  };
})();
