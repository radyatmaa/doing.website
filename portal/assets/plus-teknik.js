/* =========================================================
   do/ing architecture — Fase 2 Engineering suite + perizinan, Fase 3 portal klien & WhatsApp ops kit
   Skema DAForms:
     GBR  Register gambar (tahap desain, revisi, status SUPERSEDED otomatis)   perencanaan/teknik/
     MAR  Material approval request + mock-up (persetujuan internal + klien)  perencanaan/teknik/
     RFI  Request for information (batas jawab, dampak biaya/waktu)           perencanaan/teknik/
     HP   Hold-point inspeksi (mengunci item RAB sampai dilepas)              perencanaan/teknik/
     EOT  Perpanjangan waktu (tanggal selesai baru kumulatif)                 perencanaan/teknik/
     IZN  Perizinan SIMBG / PBG / SLF / cluster                               administrasi/perizinan/
   Panel [data-plus]: teknik, izin, klien (tautan portal klien + WA ops kit)
   Butuh plus-biaya.js (window.DAPlus, DAWA) dimuat lebih dulu.
   ========================================================= */
(function () {
  "use strict";
  var S = window.DAStore, DF = window.DAForms, P = window.DAPlus, WA = window.DAWA;
  if (!S || !DF || !P) return;
  var F = S.fmt, esc = F.esc, num = P.num, today = P.today, addDays = P.addDays, diffDays = P.diffDays, badge = P.badge, live = P.live;
  var kv = P.kv, ptable = P.ptable, docLink = P.docLink, stBadge = P.stBadge, textBlock = P.textBlock;

  function cut(s, n) { s = String(s || ""); return s.length > n ? s.slice(0, n - 1) + "…" : s; }
  function wbsName(w) { var it = window.DACalc && w ? DACalc.findItem(w) : null; return it ? w + " " + it.name : (w || ""); }
  function dueBadge(due, done) {
    if (done) return badge("ok", "Selesai");
    if (!due) return badge("neutral", "—");
    var left = diffDays(today(), due);
    return left < 0 ? badge("bad", "Lewat " + (-left) + " hr") : left <= 2 ? badge("warn", left + " hr lagi") : badge("info", left + " hr lagi");
  }

  /* =========================================================
     GBR — Register gambar
     ========================================================= */
  var TAHAP_GBR = ["Konsep", "Skematik (SD)", "Pengembangan desain (DD)", "Gambar kerja / IFC", "Shop drawing", "As-built"];
  var DISIPLIN = ["Arsitektur", "Struktur", "Mekanikal", "Elektrikal", "Plumbing", "Interior", "Lansekap"];
  function gbrSame(d) { return S.docs.list({ type: "GBR", where: function (x) { return x.id !== d.id && live(x) && P.norm(x.data.noGambar) === P.norm(d.data.noGambar); } }); }
  function gbrSupersededBy(d) {
    if (d.status !== "disetujui") return null;
    return gbrSame(d).filter(function (x) { return x.status === "disetujui" && (num(x.data.revNo) > num(d.data.revNo) || (num(x.data.revNo) === num(d.data.revNo) && TAHAP_GBR.indexOf(x.data.tahap) > TAHAP_GBR.indexOf(d.data.tahap))); })
      .sort(function (a, b) { return num(b.data.revNo) - num(a.data.revNo); })[0] || null;
  }
  function gbrState(d) {
    var s = gbrSupersededBy(d);
    if (s) return { k: "bad", t: "SUPERSEDED", by: s };
    if (d.status === "disetujui") return { k: "ok", t: d.data.tahap === "Gambar kerja / IFC" ? "BERLAKU — IFC" : "BERLAKU" };
    return { k: "neutral", t: (S.STATUS[d.status] || [0, d.status])[1] };
  }
  DF.define({
    type: "GBR", title: "Register Gambar", tabLabel: "Gambar (GBR)", reportTitle: "LEMBAR PENGESAHAN GAMBAR", page: "perencanaan/teknik/", no: "GBR-{S}-{nnn}",
    orientation: "portrait", create: "Staff", approve: { check: "Team Leader", approve: "Head" },
    sign: [["Digambar oleh", "Drafter"], ["Diperiksa oleh", "Arsitek / engineer"], ["Disahkan oleh", "Head Desain"]],
    intro: "Satu entri per terbitan gambar. Revisi baru yang disahkan otomatis membuat terbitan lama berstatus SUPERSEDED — lapangan hanya memakai gambar BERLAKU.",
    newLabel: "Terbitkan gambar",
    list: [
      { label: "No. gambar", get: function (d) { return esc(d.data.noGambar || "—"); } },
      { label: "Judul", get: function (d) { return esc(cut(d.data.judul, 40)); } },
      { label: "Tahap", get: function (d) { return esc(d.data.tahap || ""); } },
      { label: "Rev", get: function (d) { return esc(d.data.rev || ""); } },
      { label: "Status gambar", get: function (d) { var s = gbrState(d); return badge(s.k, s.t) + (s.by ? ' <span class="muted small">→ ' + esc(s.by.data.rev) + "</span>" : ""); } }
    ],
    summary: function (d) { return (d.data.noGambar || "") + " " + (d.data.rev || "") + " · " + (d.data.judul || ""); },
    meta: function (d) { return [["NO. GAMBAR", d.data.noGambar || ""], ["REVISI", d.data.rev || ""], ["TAHAP", d.data.tahap || ""]]; },
    fields: [
      { key: "noGambar", label: "Nomor gambar", type: "text", required: true, placeholder: "mis. A-101", help: "Nomor tetap antar revisi." },
      { key: "judul", label: "Judul gambar", type: "text", required: true, full: true },
      { key: "disiplin", label: "Disiplin", type: "select", options: DISIPLIN, default: "Arsitektur" },
      { key: "tahap", label: "Tahap", type: "select", options: TAHAP_GBR, default: "Gambar kerja / IFC" },
      { key: "revNo", label: "Nomor revisi", type: "number", help: "Otomatis = revisi terakhir + 1." },
      { key: "rev", label: "Kode revisi", type: "computed" },
      { key: "skala", label: "Skala", type: "text", placeholder: "1:100" },
      { key: "date", label: "Tanggal terbit", type: "date", required: true },
      { key: "perubahan", label: "Uraian perubahan / alasan revisi", type: "textarea" },
      { key: "file", label: "Berkas gambar (PDF/DWG)", type: "files" },
      { key: "statusInfo", label: "Status register", type: "computed", full: true }
    ],
    init: function (d) { d.data.tahap = "Gambar kerja / IFC"; d.data.disiplin = "Arsitektur"; },
    compute: function (d) {
      var x = d.data; if (!x.date) x.date = today();
      if ((x.revNo === "" || x.revNo == null) && x.noGambar) x.revNo = gbrSame(d).reduce(function (m, g) { return Math.max(m, num(g.data.revNo) + 1); }, 0);
      x.rev = "R" + String(num(x.revNo)).padStart(2, "0");
      var s = gbrState(d), others = gbrSame(d);
      x.statusInfo = s.t + (s.by ? " oleh " + s.by.no + " (" + s.by.data.rev + ")" : "") + (others.length ? " · " + others.length + " terbitan lain dengan nomor ini" : "");
    },
    onChange: function (d, p) { if (p === "noGambar") { d.data.revNo = ""; } },
    validate: function (d) { var dup = gbrSame(d).filter(function (x) { return num(x.data.revNo) === num(d.data.revNo) && x.data.tahap === d.data.tahap; })[0]; return dup ? ["revisi " + d.data.rev + " tahap ini sudah ada (" + dup.no + ")"] : []; },
    report: function (d) {
      var x = d.data, s = gbrState(d), hist = [d].concat(gbrSame(d)).sort(function (a, b) { return num(a.data.revNo) - num(b.data.revNo); });
      return (s.t === "SUPERSEDED" ? '<div class="plus-stamp">SUPERSEDED — gunakan ' + esc(s.by.no) + " (" + esc(s.by.data.rev) + ")</div>" : "") +
        kv([["Nomor gambar", x.noGambar], ["Judul", x.judul], ["Disiplin", x.disiplin], ["Tahap", x.tahap], ["Revisi", x.rev], ["Skala", x.skala], ["Tanggal terbit", F.date(x.date)], ["Status", s.t]]) +
        textBlock("Uraian perubahan", x.perubahan) +
        P.rtable([{ l: "Rev", w: "10%", c: "ctr" }, { l: "Tahap" }, { l: "Tanggal", w: "18%" }, { l: "Dokumen", w: "18%" }, { l: "Status", w: "20%" }],
          hist.map(function (g) { return [esc(g.data.rev || ""), esc(g.data.tahap || ""), F.dateShort(g.data.date), esc(g.no), esc(gbrState(g).t)]; }), null, "Riwayat revisi");
    }
  });

  /* =========================================================
     MAR — Material approval request + mock-up
     ========================================================= */
  function clientDecision(d) { return (d.data && d.data.klien) || null; }
  DF.define({
    type: "MAR", title: "Persetujuan Material (MAR)", tabLabel: "Material approval (MAR)", reportTitle: "MATERIAL APPROVAL REQUEST", page: "perencanaan/teknik/", no: "MAR-{S}-{nn}",
    orientation: "portrait", create: "Staff", approve: { check: "Team Leader", approve: "Head" },
    sign: [["Diajukan oleh", "Pelaksana / pengadaan"], ["Diperiksa oleh", "Arsitek"], ["Disetujui oleh", "Head Desain"]],
    intro: "Ajukan merek/tipe material terhadap spesifikasi kontrak, lengkap dengan sampel dan mock-up. Setelah disetujui internal, klien dapat menyetujui lewat portal klien.",
    newLabel: "Ajukan material",
    list: [
      { label: "Material", get: function (d) { return esc(cut(d.data.material, 34)); } },
      { label: "Diajukan", get: function (d) { return esc(cut((d.data.merek || "") + " " + (d.data.tipe || ""), 30)); } },
      { label: "Mock-up", get: function (d) { return d.data.mockup ? badge(d.data.hasilMockup === "Diterima" ? "ok" : d.data.hasilMockup === "Ditolak" ? "bad" : "warn", d.data.hasilMockup || "Perlu") : "—"; } },
      { label: "Klien", get: function (d) { var k = clientDecision(d); return k ? badge(k.status === "setuju" ? "ok" : "bad", (k.status === "setuju" ? "Setuju" : "Tolak") + " · " + (k.nama || "")) : badge("neutral", "Menunggu"); } }
    ],
    summary: function (d) { return (d.data.material || "") + " — " + (d.data.merek || ""); },
    fields: [
      { key: "material", label: "Material / item", type: "text", required: true, full: true },
      { key: "wbs", label: "Item RAB", type: "wbs" },
      { key: "spesifikasi", label: "Spesifikasi kontrak", type: "textarea", required: true },
      { key: "merek", label: "Merek diajukan", type: "text", required: true }, { key: "tipe", label: "Tipe / seri / warna", type: "text" },
      { key: "pemasok", label: "Pemasok", type: "text" }, { key: "hargaSatuan", label: "Harga satuan", type: "money" },
      { key: "setara", label: "Kesetaraan", type: "select", options: ["Sesuai spesifikasi", "Setara (alternatif)", "Di bawah spesifikasi — perlu CCO"], default: "Sesuai spesifikasi" },
      { key: "foto", label: "Foto sampel / brosur", type: "photos" },
      { key: "lampiran", label: "Lampiran (datasheet, sertifikat)", type: "files" },
      { type: "section", label: "Mock-up" },
      { key: "mockup", label: "Butuh mock-up di lokasi", type: "checkbox" },
      { key: "lokasiMockup", label: "Lokasi mock-up", type: "text", show: function (d) { return !!d.data.mockup; } },
      { key: "tglMockup", label: "Tanggal mock-up", type: "date", show: function (d) { return !!d.data.mockup; } },
      { key: "hasilMockup", label: "Hasil mock-up", type: "select", options: ["Belum", "Diterima", "Diterima dengan catatan", "Ditolak"], show: function (d) { return !!d.data.mockup; } },
      { key: "fotoMockup", label: "Foto mock-up", type: "photos", show: function (d) { return !!d.data.mockup; } },
      { key: "klienInfo", label: "Keputusan klien", type: "computed", full: true },
      { key: "catatan", label: "Catatan", type: "textarea" }
    ],
    compute: function (d) {
      var k = clientDecision(d);
      d.data.klienInfo = k ? (k.status === "setuju" ? "Disetujui" : "Ditolak") + " oleh " + (k.nama || "klien") + " pada " + F.time(k.at) + (k.catatan ? " — " + k.catatan : "") : "Belum ada keputusan klien (kirim lewat halaman Portal klien).";
    },
    validate: function (d) { return d.data.mockup && d.data.hasilMockup === "Ditolak" ? ["mock-up ditolak — ajukan material lain"] : []; },
    actions: [
      { label: "Minta persetujuan klien (WhatsApp)", show: function (d) { return d.status === "disetujui" && !clientDecision(d); },
        run: function (d) { return WA.open(WA.clientPhone(), "Yth. Bapak/Ibu,\n\nMohon persetujuan material untuk " + WA.project() + ":\n• " + d.data.material + ": " + (d.data.merek || "") + " " + (d.data.tipe || "") + "\n\nDetail & tombol setujui ada di portal klien Anda:\n" + (WA.clientLink() || "(buat tautan di Portal klien)") + WA.sign()); } }
    ],
    report: function (d) {
      var x = d.data;
      return kv([["Material", x.material], ["Item RAB", wbsName(x.wbs)], ["Merek diajukan", (x.merek || "") + " " + (x.tipe || "")], ["Pemasok", x.pemasok], ["Harga satuan", x.hargaSatuan ? F.rp(x.hargaSatuan) : ""], ["Kesetaraan", x.setara]]) +
        textBlock("Spesifikasi kontrak", x.spesifikasi) +
        (x.mockup ? kv([["Mock-up", (x.lokasiMockup || "") + (x.tglMockup ? " · " + F.date(x.tglMockup) : "")], ["Hasil mock-up", x.hasilMockup || "Belum"]]) : "") +
        kv([["Keputusan klien", x.klienInfo]]) + textBlock("Catatan", x.catatan);
    }
  });

  /* =========================================================
     RFI
     ========================================================= */
  DF.define({
    type: "RFI", title: "Request for Information", tabLabel: "RFI", reportTitle: "REQUEST FOR INFORMATION (RFI)", page: "perencanaan/teknik/", no: "RFI-{S}-{nnn}",
    orientation: "portrait", create: "Staff", approve: { check: "Team Leader", approve: "Team Leader" },
    sign: [["Diajukan oleh", "Pelaksana"], ["Dijawab oleh", "Arsitek / engineer"], ["Mengetahui", "Project Manager"]],
    intro: "Pertanyaan teknis dari lapangan ke desainer/klien dengan batas jawab. RFI yang berdampak biaya diteruskan ke CCO, yang berdampak waktu ke EOT.",
    newLabel: "Ajukan RFI",
    list: [
      { label: "Perihal", get: function (d) { return esc(cut(d.data.perihal, 40)); } },
      { label: "Kepada", get: function (d) { return esc(d.data.kepada || ""); } },
      { label: "Batas jawab", get: function (d) { return F.dateShort(d.data.batas) + " " + dueBadge(d.data.batas, !!d.data.jawaban); } },
      { label: "Dampak", get: function (d) { return (d.data.dampakBiaya === "Ya" ? badge("warn", "Biaya") + " " : "") + (num(d.data.dampakHari) ? badge("warn", d.data.dampakHari + " hr") : "") || "—"; } }
    ],
    summary: function (d) { return d.data.perihal || ""; },
    fields: [
      { key: "perihal", label: "Perihal", type: "text", required: true, full: true },
      { key: "kepada", label: "Ditujukan ke", type: "select", options: ["Arsitek", "Struktur", "MEP", "Interior", "Klien / pemilik", "Manajemen konstruksi"], default: "Arsitek" },
      { key: "gbr", label: "Ref. gambar", type: "doc", docType: "GBR" }, { key: "wbs", label: "Item RAB", type: "wbs" },
      { key: "date", label: "Tanggal diajukan", type: "date", required: true }, { key: "batas", label: "Batas jawab", type: "date", required: true },
      { key: "pertanyaan", label: "Pertanyaan / kondisi lapangan", type: "textarea", required: true },
      { key: "usulan", label: "Usulan solusi dari lapangan", type: "textarea" },
      { key: "foto", label: "Foto kondisi", type: "photos" },
      { type: "section", label: "Jawaban" },
      { key: "jawaban", label: "Jawaban", type: "textarea" }, { key: "penjawab", label: "Dijawab oleh", type: "text" }, { key: "tglJawab", label: "Tanggal jawab", type: "date" },
      { key: "dampakBiaya", label: "Berdampak biaya", type: "select", options: ["Tidak", "Ya"], default: "Tidak" },
      { key: "dampakHari", label: "Dampak waktu (hari)", type: "number" }
    ],
    compute: function (d) { var x = d.data; if (!x.date) x.date = today(); if (!x.batas) x.batas = addDays(x.date, 3); if (x.jawaban && !x.tglJawab) x.tglJawab = today(); },
    validate: function (d) { return d.status === "diajukan" && !d.data.jawaban ? ["jawaban RFI sebelum diperiksa"] : []; },
    actions: [
      { label: "Buat EOT dari RFI ini", show: function (d) { return num(d.data.dampakHari) > 0; },
        run: function (d) { return DF.createFrom("EOT", { data: { penyebab: "RFI terlambat dijawab / perubahan desain", ref: d.id, refNo: d.no, tglKejadian: d.data.date, hariAju: num(d.data.dampakHari) }, links: [d.id] }, "Dari " + d.no); } },
      { label: "Tanyakan via WhatsApp", show: function (d) { return !d.data.jawaban; },
        run: function (d) { return WA.open("", "RFI " + d.no + " — " + d.data.perihal + "\n" + WA.project() + "\n\n" + d.data.pertanyaan + (d.data.usulan ? "\n\nUsulan lapangan: " + d.data.usulan : "") + "\n\nMohon jawaban paling lambat " + F.date(d.data.batas) + "." + WA.sign()); } }
    ],
    report: function (d) {
      var x = d.data, g = x.gbr && S.docs.get(x.gbr);
      return kv([["Perihal", x.perihal], ["Ditujukan ke", x.kepada], ["Ref. gambar", g ? g.no + " " + (g.data.noGambar || "") + " " + (g.data.rev || "") : ""], ["Item RAB", wbsName(x.wbs)], ["Diajukan", F.date(x.date)], ["Batas jawab", F.date(x.batas)]]) +
        textBlock("Pertanyaan", x.pertanyaan) + textBlock("Usulan lapangan", x.usulan) + textBlock("Jawaban", x.jawaban) +
        kv([["Dijawab oleh", x.penjawab], ["Tanggal jawab", F.date(x.tglJawab)], ["Dampak biaya", x.dampakBiaya], ["Dampak waktu", num(x.dampakHari) ? x.dampakHari + " hari" : ""]]);
    }
  });

  /* =========================================================
     HP — Hold point inspeksi (mengunci item RAB)
     ========================================================= */
  var HP_TAHAP = ["Pembesian & bekisting sebelum cor", "Galian & lantai kerja sebelum pondasi", "Instalasi tertanam sebelum ditutup", "Waterproofing sebelum screed / urug",
    "Rangka plafon & instalasi sebelum ditutup", "Uji tekanan pipa air bersih", "Uji isolasi / megger kabel", "Mock-up finishing sebelum produksi massal", "Lainnya"];
  function hpReleased(d) { return d.status === "disetujui" && d.data.hasil === "Lolos"; }
  function hpActive() { return S.docs.list({ type: "HP", where: function (d) { return live(d) && !hpReleased(d); } }); }
  DF.define({
    type: "HP", title: "Hold Point Inspeksi", tabLabel: "Hold point (HP)", reportTitle: "BERITA ACARA HOLD POINT INSPEKSI", page: "perencanaan/teknik/", no: "HP-{S}-{nnn}",
    orientation: "portrait", create: "Staff", approve: { check: "Team Leader", approve: "Head" },
    sign: [["Diajukan oleh", "Pelaksana"], ["Diperiksa oleh", "Pengawas / QC"], ["Dilepas oleh", "Head Konstruksi"]],
    intro: "Titik tahan wajib: item RAB terkait TERKUNCI (laporan harian & opname mandor tidak bisa diajukan) sampai inspeksi lolos dan hold point dilepas.",
    newLabel: "Pasang hold point",
    list: [
      { label: "Item", get: function (d) { return esc(cut((d.data.wbsList || []).join(", "), 30)); } },
      { label: "Tahap", get: function (d) { return esc(cut(d.data.tahap, 34)); } },
      { label: "Rencana", get: function (d) { return F.dateShort(d.data.rencana); } },
      { label: "Kunci", get: function (d) { return hpReleased(d) ? badge("ok", "Dilepas") : badge("bad", "TERKUNCI"); } }
    ],
    summary: function (d) { return d.data.tahap || ""; },
    fields: [
      { key: "tahap", label: "Tahap inspeksi", type: "select", options: HP_TAHAP, required: true },
      { key: "rows", label: "Item RAB yang dikunci", type: "table", addLabel: "Tambah item", columns: [{ key: "wbs", label: "Item RAB", type: "wbs", width: "40%" }, { key: "lokasi", label: "Lokasi / as / lantai", type: "text" }] },
      { key: "rencana", label: "Rencana inspeksi", type: "date", required: true },
      { key: "pemeriksa", label: "Pemeriksa (pengawas / MK / klien)", type: "text" },
      { key: "kriteria", label: "Kriteria penerimaan", type: "textarea", help: "mis. diameter & jarak besi sesuai gambar S-201, selimut beton 25 mm, bekisting kokoh & bersih." },
      { type: "section", label: "Hasil" },
      { key: "tglPeriksa", label: "Tanggal diperiksa", type: "date" },
      { key: "hasil", label: "Hasil", type: "select", options: ["Belum diperiksa", "Lolos", "Lolos bersyarat", "Gagal — perbaiki"], default: "Belum diperiksa" },
      { key: "temuan", label: "Temuan / syarat", type: "textarea" },
      { key: "foto", label: "Foto inspeksi", type: "photos" }
    ],
    compute: function (d) { var x = d.data; if (!x.rencana) x.rencana = today(); x.wbsList = (x.rows || []).map(function (r) { return String(r.wbs || "").trim(); }).filter(Boolean); },
    validate: function (d) {
      var m = []; if (!(d.data.wbsList || []).length) m.push("minimal satu item RAB yang dikunci");
      if (d.status === "diperiksa" && d.data.hasil !== "Lolos") m.push("hold point hanya dapat dilepas bila hasil = Lolos");
      return m;
    },
    actions: [
      { label: "Undang pemeriksa (WhatsApp)", show: function (d) { return !hpReleased(d); },
        run: function (d) { return WA.open("", "Undangan inspeksi hold point " + d.no + "\n" + WA.project() + "\nTahap: " + d.data.tahap + "\nItem: " + (d.data.wbsList || []).map(wbsName).join("; ") + "\nRencana: " + F.date(d.data.rencana) + (d.data.kriteria ? "\nKriteria: " + d.data.kriteria : "") + "\n\nPekerjaan lanjutan ditahan sampai inspeksi lolos." + WA.sign()); } }
    ],
    report: function (d) {
      var x = d.data;
      return kv([["Tahap", x.tahap], ["Rencana inspeksi", F.date(x.rencana)], ["Pemeriksa", x.pemeriksa], ["Tanggal diperiksa", F.date(x.tglPeriksa)], ["Hasil", x.hasil], ["Status kunci", hpReleased(d) ? "Dilepas" : "TERKUNCI"]]) +
        P.rtable([{ l: "No", w: "6%", c: "ctr" }, { l: "Item RAB" }, { l: "Lokasi", w: "30%" }], (x.rows || []).map(function (r, i) { return [String(i + 1), esc(wbsName(r.wbs)), esc(r.lokasi || "")]; }), null, "Item yang ditahan") +
        textBlock("Kriteria penerimaan", x.kriteria) + textBlock("Temuan / syarat", x.temuan);
    }
  });
  function wbsHit(a, b) { a = String(a || "").trim(); b = String(b || "").trim(); return !!a && !!b && (a === b || a.indexOf(b + ".") === 0 || b.indexOf(a + ".") === 0); }
  window.DAHold = {
    active: hpActive,
    blocks: function (wbsList) { return hpActive().filter(function (h) { return (h.data.wbsList || []).some(function (w) { return (wbsList || []).some(function (x) { return wbsHit(w, x); }); }); }); }
  };
  // kunci opname mandor juga
  var mdr = DF.schema("MDR");
  if (mdr) {
    var v0 = mdr.validate;
    mdr.validate = function (d, c) {
      var m = v0 ? v0(d, c) || [] : [];
      var w = (d.data.rows || []).filter(function (r) { return num(r.volKum) > num(r.volLalu); }).map(function (r) { return r.wbs; });
      window.DAHold.blocks(w).forEach(function (h) { m.push("Hold point " + h.no + " (" + h.data.tahap + ") masih TERKUNCI"); });
      return m;
    };
  }

  /* =========================================================
     EOT — Perpanjangan waktu
     ========================================================= */
  function ktrSelesai() { var k = P.ktrDoc(); return k ? k.data.selesai || "" : ""; }
  function eotPrevDays(d) { return P.sum(S.docs.list({ type: "EOT", where: function (x) { return x.id !== d.id && x.status === "disetujui" && (x.seq || 0) < (d.seq || 1e9); } }), function (x) { return x.data.hariSetuju; }); }
  async function applyEotToSchedule(d, c, mount) {
    if (!S.atLeast("Head") || d.status !== "disetujui" || d.data.diterapkan) return;
    var hari = Math.round(num(d.data.hariSetuju) || num(d.data.hariAju));
    if (!(hari > 0)) return;
    var addW = Math.max(1, Math.ceil(hari / 7));
    var wks = S.data("weeks") || [], curW = wks.length || ((S.project() || {}).weeks || 24), newW = Math.min(260, curW + addW);
    var ok = window.DAUI && DAUI.confirm
      ? await DAUI.confirm("Terapkan EOT " + d.no + " (+" + hari + " hari → +" + addW + " minggu)? Durasi jadwal proyek akan diperpanjang dari " + curW + " menjadi " + newW + " minggu, array rencana mingguan RAB disesuaikan, dan durasi Kontrak (KTR) ikut diperbarui.", { title: "Terapkan EOT ke Jadwal & Kontrak", okLabel: "Terapkan +" + addW + " minggu" })
      : true;
    if (!ok) return;
    var start = (wks[0] && wks[0].start) || (S.project() || {}).start || today();
    if (S.weeksFrom) S.setData("weeks", S.weeksFrom(start, newW));
    var rab = S.data("rab") || [];
    if (rab.length) {
      rab.forEach(function (sec) {
        (sec.subs || []).forEach(function (sub) {
          (sub.items || []).forEach(function (it) {
            var pl = it.plan || [];
            while (pl.length < newW) pl.push(0);
            it.plan = pl;
          });
        });
      });
      S.setData("rab", rab);
    }
    if (S.projects && S.projects.update) {
      try { S.projects.update(S.current(), { weeks: newW }); } catch (e) {}
    }
    var ktr = P.ktrDoc();
    if (ktr && ktr.data) {
      ktr.data.durasiMinggu = newW;
      ktr.data.eotHari = num(ktr.data.eotHari) + hari;
      S.docs.save(ktr);
    }
    d.data.diterapkan = { tgl: today(), oleh: S.session().username, hari: hari, addWeeks: addW, newWeeks: newW };
    S.docs.save(d);
    S.audit("Terapkan EOT ke jadwal", d.no + " (+" + hari + " hr / +" + addW + " mg → W" + newW + ")");
    if (window.DAUI && DAUI.toast) DAUI.toast("EOT " + d.no + " diterapkan: jadwal & kontrak diperpanjang ke " + newW + " minggu.", "ok", { ms: 4000 });
    if (mount) mount.edit(S.docs.get(d.id));
  }
  DF.define({
    type: "EOT", title: "Perpanjangan Waktu (EOT)", tabLabel: "EOT", reportTitle: "PERMOHONAN PERPANJANGAN WAKTU PELAKSANAAN", page: "perencanaan/teknik/", no: "EOT-{S}-{nn}",
    orientation: "portrait", create: "Team Leader", approve: { check: "Head", approve: "CEO" },
    sign: [["Diajukan oleh", "Project Manager"], ["Diperiksa oleh", "Head Konstruksi"], ["Disetujui oleh", "Pemberi tugas / Direktur"]],
    intro: "Klaim tambahan waktu karena keterlambatan di luar kendali kontraktor. Setelah disetujui, CEO/Head dapat langsung menerapkannya ke Jadwal & Kontrak.",
    newLabel: "Ajukan EOT",
    list: [
      { label: "Penyebab", get: function (d) { return esc(cut(d.data.penyebab, 36)); } },
      { label: "Diajukan", num: true, get: function (d) { return num(d.data.hariAju) + " hr"; } },
      { label: "Disetujui", num: true, get: function (d) { return d.status === "disetujui" ? num(d.data.hariSetuju) + " hr" : "—"; } },
      { label: "Selesai baru", get: function (d) { return F.dateShort(d.data.selesaiBaru); } },
      { label: "Jadwal", get: function (d) { return d.data.diterapkan ? badge("ok", "Diterapkan (+" + d.data.diterapkan.addWeeks + " mg)") : badge("neutral", "Belum"); } }
    ],
    summary: function (d) { return (d.data.penyebab || "") + " · " + num(d.data.hariAju) + " hari"; },
    actions: [
      { label: "Terapkan ke Jadwal & Kontrak", show: function (d) { return d.status === "disetujui" && !d.data.diterapkan && S.atLeast("Head") && num(d.data.hariSetuju) > 0; },
        run: applyEotToSchedule }
    ],
    fields: [
      { key: "penyebab", label: "Penyebab", type: "select", required: true, options: ["RFI terlambat dijawab / perubahan desain", "Pekerjaan tambah (CCO)", "Cuaca ekstrem", "Keterlambatan pembayaran", "Keterlambatan izin / akses lokasi", "Keadaan kahar (force majeure)", "Lainnya"] },
      { key: "refNo", label: "Dokumen acuan (RFI / CCO / LH)", type: "text" },
      { key: "tglKejadian", label: "Tanggal kejadian", type: "date", required: true },
      { key: "uraian", label: "Uraian & bukti keterlambatan", type: "textarea", required: true },
      { key: "hariAju", label: "Tambahan waktu diajukan (hari kalender)", type: "number", required: true },
      { key: "hariSetuju", label: "Tambahan waktu disetujui (hari)", type: "number", help: "Diisi pemeriksa; kosong = sama dengan diajukan." },
      { key: "selesaiAwal", label: "Tanggal selesai kontrak awal", type: "date" },
      { key: "eotLalu", label: "EOT disetujui sebelumnya (hari)", type: "computed", format: "number" },
      { key: "selesaiBaru", label: "Tanggal selesai baru", type: "computed", format: "date" },
      { key: "lampiran", label: "Lampiran bukti", type: "files" }
    ],
    compute: function (d) {
      var x = d.data; if (!x.tglKejadian) x.tglKejadian = today();
      if (!x.selesaiAwal) x.selesaiAwal = ktrSelesai();
      if (x.hariSetuju === "" || x.hariSetuju == null) x.hariSetuju = num(x.hariAju);
      x.eotLalu = eotPrevDays(d);
      x.selesaiBaru = x.selesaiAwal ? addDays(x.selesaiAwal, x.eotLalu + num(x.hariSetuju)) : "";
    },
    validate: function (d) { return num(d.data.hariAju) > 0 ? [] : ["jumlah hari diajukan"]; },
    report: function (d) {
      var x = d.data;
      return kv([["Penyebab", x.penyebab], ["Dokumen acuan", x.refNo], ["Tanggal kejadian", F.date(x.tglKejadian)], ["Diajukan", num(x.hariAju) + " hari kalender"], ["Disetujui", num(x.hariSetuju) + " hari kalender"],
        ["Selesai kontrak awal", F.date(x.selesaiAwal)], ["EOT sebelumnya", num(x.eotLalu) + " hari"], ["Tanggal selesai baru", F.date(x.selesaiBaru)],
        ["Status penerapan", x.diterapkan ? ("Diterapkan " + F.date(x.diterapkan.tgl) + " (+" + x.diterapkan.addWeeks + " minggu → " + x.diterapkan.newWeeks + " minggu)") : "Belum diterapkan"]]) +
        textBlock("Uraian & bukti", x.uraian) +
        '<p class="report__note">Perpanjangan waktu yang disetujui menjadi bagian tidak terpisahkan dari kontrak; denda keterlambatan dihitung dari tanggal selesai baru.</p>';
    }
  });

  /* =========================================================
     IZN — Perizinan SIMBG / PBG / cluster
     ========================================================= */
  var IZN_JENIS = {
    "PBG baru (SIMBG)": ["Persiapan dokumen (KRK/KKPR, gambar, perhitungan struktur)", "Permohonan di SIMBG", "Verifikasi kelengkapan", "Konsultasi TPA / TPT", "Pernyataan pemenuhan standar teknis", "Penetapan retribusi", "Pembayaran retribusi", "PBG terbit"],
    "PBG perubahan / renovasi (SIMBG)": ["Persiapan dokumen (PBG/IMB lama, gambar perubahan)", "Permohonan di SIMBG", "Verifikasi kelengkapan", "Konsultasi TPA / TPT", "Pernyataan pemenuhan standar teknis", "Penetapan retribusi", "Pembayaran retribusi", "PBG terbit"],
    "SLF (Sertifikat Laik Fungsi)": ["Pemeriksaan kelaikan oleh pengkaji teknis", "Surat pernyataan kelaikan", "Permohonan SLF di SIMBG", "Verifikasi dinas", "SLF terbit"],
    "Izin renovasi pengelola cluster / estate": ["Pengajuan gambar ke pengelola", "Review & revisi gambar", "Deposit & jaminan kebersihan", "Izin kerja / ID pekerja terbit", "Pengembalian deposit"],
    "Izin lingkungan RT/RW & tetangga": ["Surat pemberitahuan tetangga", "Tanda tangan persetujuan", "Izin RT/RW", "Selesai"],
    "Izin pemakaian jalan / bongkar muat": ["Permohonan", "Survei", "Izin terbit"]
  };
  var CUR_IZN = null;
  function iznStages(d) { return IZN_JENIS[(d && d.data || {}).jenis] || ["Proses", "Selesai"]; }
  function iznDone(d) { var st = iznStages(d); return d.data.tahap === st[st.length - 1]; }
  DF.define({
    type: "IZN", title: "Perizinan", tabLabel: "Perizinan (IZN)", reportTitle: "STATUS PERIZINAN", page: "administrasi/perizinan/", no: "IZN-{S}-{nn}",
    orientation: "portrait", create: "Staff", workflow: false, sharedEdit: "Staff", sign: "none",
    intro: "Lacak PBG/SLF di SIMBG, izin pengelola cluster, dan izin lingkungan per tahapan, dengan target, retribusi, dan log kegiatan.",
    newLabel: "Tambah izin",
    list: [
      { label: "Jenis", get: function (d) { return esc(d.data.jenis || ""); } },
      { label: "Tahap", get: function (d) { var st = iznStages(d), i = st.indexOf(d.data.tahap); return esc(d.data.tahap || "—") + ' <span class="muted small">' + (i + 1) + "/" + st.length + "</span>"; } },
      { label: "Target", get: function (d) { return F.dateShort(d.data.target) + " " + dueBadge(d.data.target, iznDone(d)); } },
      { label: "No. registrasi", get: function (d) { return esc(d.data.noReg || "—"); } }
    ],
    summary: function (d) { return (d.data.jenis || "") + " · " + (d.data.tahap || ""); },
    fields: [
      { key: "jenis", label: "Jenis izin", type: "select", options: Object.keys(IZN_JENIS), required: true },
      { key: "tahap", label: "Tahap saat ini", type: "select", options: function () { return iznStages(CUR_IZN); } },
      { key: "noReg", label: "No. registrasi SIMBG / permohonan", type: "text" },
      { key: "instansi", label: "Instansi / pengelola", type: "text", placeholder: "DPMPTSP / Dinas Cipta Karya / pengelola cluster" },
      { key: "kontak", label: "Kontak petugas", type: "text" },
      { key: "mulai", label: "Mulai", type: "date", required: true }, { key: "target", label: "Target terbit", type: "date" },
      { key: "retribusi", label: "Retribusi / biaya resmi", type: "money" }, { key: "deposit", label: "Deposit / jaminan", type: "money" },
      { key: "noIzin", label: "Nomor izin terbit", type: "text", show: iznDone }, { key: "tglTerbit", label: "Tanggal terbit", type: "date", show: iznDone },
      { key: "berlaku", label: "Berlaku sampai", type: "date", show: iznDone },
      { key: "log", label: "Log kegiatan", type: "table", addLabel: "Tambah log", columns: [{ key: "tgl", label: "Tanggal", type: "date", width: "16%" }, { key: "kegiatan", label: "Kegiatan", type: "text", width: "44%" }, { key: "oleh", label: "Oleh", type: "text" }] },
      { key: "file", label: "Dokumen (gambar, bukti bayar, izin)", type: "files" }
    ],
    init: function (d) { d.data.jenis = "PBG perubahan / renovasi (SIMBG)"; d.data.mulai = today(); },
    compute: function (d) { CUR_IZN = d; var x = d.data, st = iznStages(d); if (st.indexOf(x.tahap) < 0) x.tahap = st[0]; if (!x.mulai) x.mulai = today(); if (!x.target) x.target = addDays(x.mulai, 45); },
    onChange: function (d, p) {
      if (p === "tahap") { d.data.log = (d.data.log || []).concat([{ tgl: today(), kegiatan: "Masuk tahap: " + d.data.tahap, oleh: (S.session() || {}).name || "" }]); P.later("IZN"); }
    },
    afterRender: function (el, d, c, m) { P.mounts.IZN = m; },
    report: function (d) {
      var x = d.data, st = iznStages(d), i = st.indexOf(x.tahap);
      return kv([["Jenis izin", x.jenis], ["Instansi", x.instansi], ["No. registrasi", x.noReg], ["Mulai", F.date(x.mulai)], ["Target", F.date(x.target)], ["Retribusi", x.retribusi ? F.rp(x.retribusi) : ""], ["Deposit", x.deposit ? F.rp(x.deposit) : ""],
        ["Nomor izin", x.noIzin], ["Terbit", F.date(x.tglTerbit)], ["Berlaku sampai", F.date(x.berlaku)]]) +
        P.rtable([{ l: "No", w: "6%", c: "ctr" }, { l: "Tahap" }, { l: "Status", w: "18%" }], st.map(function (s, j) { return [String(j + 1), esc(s), j < i ? "Selesai" : j === i ? "<strong>Berjalan</strong>" : "—"]; }), null, "Tahapan") +
        P.rtable([{ l: "Tanggal", w: "16%" }, { l: "Kegiatan" }, { l: "Oleh", w: "22%" }], (x.log || []).map(function (r) { return [F.dateShort(r.tgl), esc(r.kegiatan), esc(r.oleh || "")]; }), null, "Log kegiatan");
    }
  });

  /* =========================================================
     Panel
     ========================================================= */
  var PN = P.panels;
  PN.teknik = function () {
    var g = S.docs.list({ type: "GBR", where: live }), sup = g.filter(function (d) { return gbrState(d).t === "SUPERSEDED"; }).length, ifc = g.filter(function (d) { return gbrState(d).t === "BERLAKU — IFC"; }).length;
    var rfi = S.docs.list({ type: "RFI", where: live }), rfiOpen = rfi.filter(function (d) { return !d.data.jawaban; }), rfiLate = rfiOpen.filter(function (d) { return d.data.batas && d.data.batas < today(); });
    var mar = S.docs.list({ type: "MAR", where: live }), marWait = mar.filter(function (d) { return !clientDecision(d); });
    var hp = hpActive(), eot = S.docs.list({ type: "EOT", status: ["disetujui"] }), eotDays = P.sum(eot, function (d) { return d.data.hariSetuju; }), sel = ktrSelesai();
    function k(l, v, s, kind) { return '<section class="panel kpi' + (kind ? " kpi--" + kind : "") + '"><span class="label">' + l + '</span><span class="value">' + v + '</span><span class="muted small">' + s + "</span></section>"; }
    var h = '<div class="grid grid-4">' +
      k("Gambar berlaku (IFC)", ifc, g.length + " terbitan · " + sup + " superseded") +
      k("RFI terbuka", rfiOpen.length, rfiLate.length ? rfiLate.length + " lewat batas jawab" : "tidak ada yang terlambat", rfiLate.length ? "bad" : "") +
      k("Hold point terkunci", hp.length, hp.length ? hp.map(function (d) { return d.no; }).join(", ") : "semua item bebas", hp.length ? "warn" : "ok") +
      k("Perpanjangan waktu", eotDays + " hr", sel ? "selesai " + F.date(sel) + " → " + F.date(addDays(sel, eotDays)) : "tanggal selesai kontrak belum ada") + "</div>";
    if (hp.length) h += '<div class="panel"><div class="panel__head"><h2>Item RAB terkunci hold point</h2></div>' + ptable(["Hold point", "Tahap", "Item", "Rencana", "Hasil"], hp.map(function (d) { return [docLink(d), esc(d.data.tahap), esc((d.data.wbsList || []).map(wbsName).join("; ")), F.dateShort(d.data.rencana), esc(d.data.hasil || "")]; })) + "</div>";
    if (rfiOpen.length) h += '<div class="panel"><div class="panel__head"><h2>RFI menunggu jawaban</h2></div>' + ptable(["RFI", "Perihal", "Kepada", "Batas"], rfiOpen.map(function (d) { return [docLink(d), esc(cut(d.data.perihal, 60)), esc(d.data.kepada || ""), F.dateShort(d.data.batas) + " " + dueBadge(d.data.batas, false)]; })) + "</div>";
    if (marWait.length) h += '<div class="panel"><div class="panel__head"><h2>Material menunggu keputusan klien</h2></div>' + ptable(["MAR", "Material", "Diajukan", "Status internal"], marWait.map(function (d) { return [docLink(d), esc(d.data.material), esc((d.data.merek || "") + " " + (d.data.tipe || "")), stBadge(d)]; })) + "</div>";
    return h;
  };

  PN.izin = function () {
    var list = S.docs.list({ type: "IZN" });
    if (!list.length) return '<div class="panel"><p class="muted">Belum ada izin yang dilacak. Tambahkan PBG/SLF/izin pengelola di bawah.</p></div>';
    return '<div class="plus-kanban">' + list.map(function (d) {
      var st = iznStages(d), i = Math.max(0, st.indexOf(d.data.tahap)), pct = Math.round((i + (iznDone(d) ? 1 : 0)) / st.length * 100);
      return '<section class="panel plus-izn"><div class="panel__head"><h3>' + docLink(d) + " · " + esc(d.data.jenis) + "</h3>" + dueBadge(d.data.target, iznDone(d)) + "</div>" +
        '<div class="plus-progress" role="progressbar" aria-valuenow="' + pct + '" aria-valuemin="0" aria-valuemax="100"><span style="width:' + pct + '%"></span></div>' +
        '<ol class="plus-steps">' + st.map(function (s, j) { return '<li class="' + (j < i || iznDone(d) ? "is-done" : j === i ? "is-now" : "") + '">' + esc(s) + "</li>"; }).join("") + "</ol>" +
        (d.data.noReg ? '<p class="muted small">No. registrasi: ' + esc(d.data.noReg) + "</p>" : "") + "</section>";
    }).join("") + "</div>";
  };

  /* ---------------- Portal klien (Fase 3) ---------------- */
  var LINKS = { list: null, err: "" };
  var KREG = { code: "", phone: "", asked: "", done: "", items: [] };   // prefill dari registri Klien (clients.php), bila nomor WA belum disimpan
  WA.clientPhone = function () {
    var own = (S.data("klienwa") || {}).phone || "";
    return own || (KREG.code === S.current() ? KREG.phone : "") || (S.project() || {}).clientPhone || "";
  };
  WA.fromRegistry = function () { return !((S.data("klienwa") || {}).phone) && KREG.code === S.current() && !!KREG.phone; };
  var KREG_P = null;
  function loadKlienReg(force) {
    var code = S.current();
    if (!S.atLeast("Team Leader")) return Promise.resolve();
    if (force) { KREG.asked = ""; KREG.done = ""; KREG_P = null; }
    if (KREG.asked === code) return KREG_P || Promise.resolve();
    KREG.asked = code;
    var cr = { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } };
    var pr = fetch(S.apiUrl("clients.php?action=by_project&project=" + encodeURIComponent(code) + "&_=" + Date.now()), cr).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (KREG.asked !== code) return;   // sudah dibatalkan (proyek berganti / tautan berubah)
      if (!j || !j.ok) { KREG.items = []; KREG.phone = ""; KREG.code = ""; KREG.done = code; P.render(); return; }
      var hit = (j.items || []).filter(function (x) { return x.hp; })[0];
      KREG.code = code; KREG.items = j.items || []; KREG.phone = hit ? hit.hp : ""; KREG.done = code;
      P.render();
    }).catch(function () { if (KREG.asked === code) { KREG.done = code; P.render(); } });
    KREG_P = pr;
    return pr;
  }
  function invalidateKreg() { KREG.code = ""; KREG.items = []; KREG.phone = ""; KREG.asked = ""; KREG.done = ""; KREG_P = null; }
  if (S.on) { S.on("project", invalidateKreg); S.on("projects", invalidateKreg); }
  WA.clientLink = function () { var l = (LINKS.list || []).filter(function (x) { return !x.revoked && x.url; })[0]; return l ? l.url : ""; };
  function api(action, body) {
    var csrf = ""; try { csrf = sessionStorage.getItem("da_csrf") || ""; } catch (e) {}
    var opt = body
      ? { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf }, body: JSON.stringify(Object.assign({ action: action, csrf: csrf }, body)) }
      : { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } };
    return fetch(S.apiUrl("client.php" + (body ? "" : "?action=" + action + "&project=" + encodeURIComponent(S.current()) + "&_=" + Date.now())), opt).then(function (r) {
      return r.json().catch(function () { return { ok: false, message: "Respons server tidak valid (" + r.status + ")" }; }).then(function (j) { if (!r.ok || j.ok === false) throw new Error(j.message || "Gagal (" + r.status + ")"); return j; });
    });
  }
  function loadLinks() {
    return api("list").then(function (j) { LINKS.list = (j.items || []).map(function (x) { return Object.assign(x, { url: x.token ? absUrl(x.token) : "" }); }); LINKS.err = ""; })
      .catch(function (e) { LINKS.list = []; LINKS.err = e.message; }).then(function () { P.render(); });
  }
  function absUrl(token) { return new URL(S.base() + "../klien/#" + token, location.href).href; }
  function photosOf(docs, max) {
    var out = [];
    docs.forEach(function (d) { ((d.data && d.data.foto) || []).forEach(function (f) { if (out.length < max && f && f.fileId && !/^local/.test(f.fileId)) out.push({ id: f.fileId, cap: f.caption || f.ket || f.name || "", date: d.data.date || "", doc: d.no }); }); });
    return out;
  }
  function snapshot() {
    var p = S.project() || {}, wk = S.data("weeks") || [], ks = window.DACalc ? DACalc.kurvaS() : [], t = today();
    var actual = wk.filter(function (w) { return w.start <= t; }).map(function (w) { return { w: w.w, cum: num(DACalc.realisasi({ upTo: w.end < t ? w.end : t }).total) }; });
    var lh = S.docs.list({ type: "LH", status: ["disetujui"] }).sort(function (a, b) { return String(b.data.date || "").localeCompare(String(a.data.date || "")); });
    var bills = S.docs.list({ type: "BIL", where: function (d) { return d.status === "disetujui"; } }).concat(S.docs.list({ type: "INV", where: function (d) { return d.status === "disetujui"; } }));
    var termin = P.terminList().map(function (tm, i) {
      var b = bills.filter(function (x) { return x.data && x.data.termin !== "" && x.data.termin != null && +x.data.termin === i; })[0];
      return { no: tm.no, label: tm.label, pct: tm.pct, value: tm.value, syarat: tm.syarat || "", status: b ? (b.data.statusBayar === "Lunas" ? "Lunas" : "Ditagihkan") : "Belum", jatuhTempo: b ? b.data.jatuhTempo || "" : "" };
    });
    var gbrAppr = S.docs.list({ type: "GBR", status: ["disetujui"] }).filter(function (d) { return !gbrSupersededBy(d); });
    var baAppr = S.docs.list({ type: "BA", status: ["disetujui"] }).filter(function (d) { return ["ST1", "ST2", "STS"].indexOf(d.data && d.data.jenis) >= 0; });
    var appr = S.docs.list({ type: "MAR", status: ["disetujui"] })
      .concat(S.docs.list({ type: "CCO", status: ["disetujui"] }))
      .concat(gbrAppr)
      .concat(baAppr)
      .map(function (d) {
        var x = d.data || {};
        if (d.type === "MAR") {
          return { id: d.id, type: "MAR", no: d.no, title: (x.material || "") + " — " + (x.merek || "") + " " + (x.tipe || ""), detail: x.spesifikasi || "", photos: photosOf([d], 4), decision: clientDecision(d) };
        }
        if (d.type === "CCO") {
          return { id: d.id, type: "CCO", no: d.no, title: x.alasan || x.uraian || d.title || "Perubahan pekerjaan", detail: "Nilai bersih " + F.rp(x.total || 0) + (num(x.hari) ? " · tambahan waktu " + x.hari + " hari" : ""), photos: photosOf([d], 4), decision: clientDecision(d) };
        }
        if (d.type === "GBR") {
          return { id: d.id, type: "GBR", no: d.no, title: (x.noGambar ? x.noGambar + " — " : "") + (x.judul || "Gambar kerja"), detail: [x.tahap || "", x.disiplin || "", "Rev. " + (x.revNo || 0)].filter(Boolean).join(" · "), photos: photosOf([d], 4), decision: clientDecision(d) };
        }
        var baLbl = x.jenis === "ST2" ? "Serah Terima Kedua (BAST-2 / FHO)" : x.jenis === "STS" ? "Serah Terima Sebagian" : "Serah Terima Pertama (BAST-1 / PHO)";
        return { id: d.id, type: "BA", no: d.no, title: baLbl + (x.date ? " — " + F.date(x.date) : ""), detail: x.ringkasan || x.catatan || ("Konfirmasi berita acara proyek " + (p.name || p.code || "")), photos: photosOf([d], 4), decision: clientDecision(d) };
      });
    return {
      project: { code: p.code, name: p.name, location: p.location, start: p.start, weeks: wk.length, client: p.client || "" },
      generated: S.now(), progress: num(DACalc.realisasi({}).total), planNow: num(DACalc.planCumAt(t)),
      curve: { plan: ks.map(function (k) { return { w: k.w, cum: k.cum }; }), actual: actual },
      updates: lh.slice(0, 6).map(function (d) { return { date: d.data.date, text: cut(d.data.catatan || d.data.kendala || (d.data.pekerjaan || []).map(function (r) { return r.uraian; }).filter(Boolean).slice(0, 4).join(", "), 240) }; }),
      photos: photosOf(lh, 12), termin: termin, approvals: appr,
      clientName: KREG.code === S.current() && KREG.items[0] ? KREG.items[0].nama : "",   // sapaan di portal publik: nama saja
      contact: { pm: (S.session() || {}).name || "" }
    };
  }
  /* Kartu "Klien proyek": dari registri (nama, jenis, HP, email — tanpa NIK/NPWP) */
  function klienCard(can) {
    if (!can) return "";
    var reg = S.base() + "perusahaan/klien/";
    var h = '<div class="panel"><div class="panel__head"><h2>Klien proyek</h2></div>';
    if (KREG.done !== S.current()) return h + '<p class="muted small">Memuat data klien…</p></div>';
    if (KREG.code !== S.current() || !KREG.items.length) return h + '<p class="muted small">Belum ada klien terdaftar untuk proyek ini. <a href="' + esc(reg) + '">Tautkan klien</a> di registri.</p></div>';
    h += KREG.items.map(function (c) {
      return '<p><strong>' + esc(c.nama) + "</strong> " + badge("neutral", c.jenis || "Orang pribadi") + '<br><span class="muted small">' + esc([c.hp ? "+" + c.hp : "", c.email].filter(Boolean).join(" · ") || "Kontak belum diisi") +
        '</span> · <a href="' + esc(reg + "#" + encodeURIComponent(c.id)) + '">Buka di registri</a></p>';
    }).join("");
    return h + "</div>";
  }
  PN.klien = function () {
    if (LINKS.list === null) { loadLinks(); return '<div class="panel"><p class="muted">Memuat tautan klien…</p></div>'; }
    var can = S.atLeast("Team Leader"), ph = WA.clientPhone();
    loadKlienReg();
    var h = '<div class="panel"><div class="panel__head"><h2>Tautan portal klien</h2>' + (can ? '<button type="button" class="btn btn--primary btn--sm" data-plus-act="link-new">Buat tautan baru</button>' : "") + "</div>" +
      '<p class="muted small">Klien membuka halaman baca-saja berisi Kurva S rencana vs realisasi, foto progres, status termin, serta persetujuan digital untuk MAR, CCO, Gambar Kerja (GBR), dan Berita Acara (BAST). Isi halaman = snapshot saat Anda menekan “Perbarui isi”. Tautan bisa dicabut kapan saja.</p>' +
      (LINKS.err ? '<p class="form-error">' + esc(LINKS.err) + "</p>" : "") +
      ptable(["Label", "Dibuat", "Berlaku s.d.", "Isi diperbarui", "Dibuka", "Status", ""], LINKS.list.map(function (l) {
        return [esc(l.label || "—"), F.dateShort((l.created_at || "").slice(0, 10)), F.dateShort((l.expires_at || "").slice(0, 10)), l.snapshot_at ? F.time(l.snapshot_at) : badge("warn", "Belum"), String(l.views || 0),
          l.revoked ? badge("bad", "Dicabut") : badge("ok", "Aktif"),
          l.revoked || !can ? "" : '<span class="btn-row"><button type="button" class="btn btn--sm btn--primary" data-plus-act="link-pub" data-id="' + esc(l.id) + '">Perbarui isi</button>' +
            (l.url ? '<button type="button" class="btn btn--sm" data-plus-act="link-copy" data-id="' + esc(l.id) + '">Salin</button><button type="button" class="btn btn--sm" data-plus-act="link-wa" data-id="' + esc(l.id) + '">WhatsApp</button>' : "") +
            '<button type="button" class="btn btn--sm btn--danger" data-plus-act="link-revoke" data-id="' + esc(l.id) + '">Cabut</button></span>'];
      })) + "</div>";
    h = klienCard(can) + h;
    // WA ops kit
    var lastLh = S.docs.list({ type: "LH", where: live }).sort(function (a, b) { return String(b.data.date || "").localeCompare(String(a.data.date || "")); })[0];
    var tpl = [
      ["Laporan harian ke klien", lastLh ? "Laporan harian " + F.date(lastLh.data.date) + " — " + WA.project() + "\nCuaca: " + (lastLh.data.cuacaSiang || "-") + "\nTenaga: " + P.sum(lastLh.data.tenaga, function (r) { return r.jumlah; }) + " orang\nPekerjaan: " + (lastLh.data.pekerjaan || []).map(function (r) { return r.uraian; }).filter(Boolean).slice(0, 6).join(", ") : "Belum ada laporan harian."],
      ["Progres mingguan", "Update progres " + WA.project() + "\nRealisasi: " + F.pct(DACalc.realisasi({}).total) + " (rencana " + F.pct(DACalc.planCumAt(today())) + ")" + (WA.clientLink() ? "\nDetail & foto: " + WA.clientLink() : "")],
      ["Pengingat termin", (function () { var b = S.docs.list({ type: "BIL", where: function (d) { return d.status === "disetujui" && d.data.statusBayar !== "Lunas"; } })[0]; return b ? "Pengingat tagihan " + b.no + " " + WA.project() + ": " + F.rp(b.data.tagihan) + ", jatuh tempo " + F.date(b.data.jatuhTempo) + "." : "Tidak ada tagihan terbuka."; })()],
      ["Minta persetujuan material/CCO", "Mohon keputusan Bapak/Ibu atas material & perubahan pekerjaan " + WA.project() + " di portal klien:\n" + (WA.clientLink() || "(buat tautan dulu)")],
      ["Undangan inspeksi", "Undangan inspeksi " + WA.project() + " pada … pukul … untuk tahap …. Mohon konfirmasi kehadiran."]
    ];
    h += '<div class="panel"><div class="panel__head"><h2>WhatsApp ops kit</h2></div>' +
      '<label class="plus-calc__in">No. WhatsApp klien proyek ini<input type="tel" data-plus-wa value="' + esc(ph) + '" placeholder="08… atau +62…"' + (can ? "" : " disabled") + ">" + (WA.fromRegistry() ? '<span class="muted small">dari data Klien</span>' : "") + "</label>" +
      '<div class="plus-wa">' + tpl.map(function (t, i) { return '<div class="plus-wa__item"><strong>' + esc(t[0]) + '</strong><details class="plus-wa__more"' + (window.innerWidth > 640 ? " open" : "") + '><summary>Lihat / ubah pesan</summary><textarea rows="4" data-plus-tpl="' + i + '" aria-label="Isi pesan ' + esc(t[0]) + '" inputmode="text">' + esc(t[1] + WA.sign()) + '</textarea></details><button type="button" class="btn btn--sm btn--primary" data-plus-act="wa-send" data-id="' + i + '">Buka di WhatsApp</button></div>'; }).join("") + "</div>" +
      '<p class="muted small">Tombol membuka WhatsApp dengan pesan terisi — pesan baru terkirim setelah Anda menekan Kirim di WhatsApp.</p></div>';
    return h;
  };
  var ACTS = {
    "link-new": function () {
      var kc = KREG.code === S.current() ? KREG.items[0] : null;
      return DAUI.prompt("Label tautan (mis. nama klien). Tautan berlaku 90 hari.", { title: "Tautan portal klien", value: (kc && kc.nama) || (S.project() || {}).client || "", required: true }).then(function (label) {
        if (label == null) return;
        var tok = "";
        return api("create", { project: S.current(), label: String(label).slice(0, 80), days: 90 }).then(function (j) { tok = j.item.token; return loadKlienReg(true).then(function () { return api("publish", { id: j.item.id, snapshot: snapshot() }); }); })
          .then(function () { DAUI.toast("Tautan klien dibuat & diisi.", "ok"); return loadLinks(); })
          .then(function () {
            if (!kc || !kc.hp || !tok) return;
            return DAUI.confirm("Kirim tautan ini via WhatsApp ke " + kc.nama + "?", { title: "Kirim ke klien", okLabel: "Buka WhatsApp" }).then(function (ok) {
              if (ok) WA.open(kc.hp, "Yth. Bapak/Ibu " + kc.nama + ",\n\nBerikut tautan pemantauan proyek " + WA.project() + " (Kurva S, foto progres, termin, dan persetujuan material):\n" + absUrl(tok) + WA.sign());
            });
          });
      });
    },
    "link-pub": function (id) { return loadKlienReg(true).then(function () { return api("publish", { id: id, snapshot: snapshot() }); }).then(function () { DAUI.toast("Isi portal klien diperbarui.", "ok"); return loadLinks(); }); },
    "link-revoke": function (id) { return DAUI.confirm("Klien tidak bisa lagi membuka tautan ini.", { title: "Cabut tautan?", danger: true, okLabel: "Cabut" }).then(function (ok) { if (ok) return api("revoke", { id: id }).then(loadLinks); }); },
    "link-copy": function (id) { var l = LINKS.list.filter(function (x) { return x.id === id; })[0]; if (l && navigator.clipboard) navigator.clipboard.writeText(l.url).then(function () { DAUI.toast("Tautan disalin.", "ok"); }); },
    "link-wa": function (id) { var l = LINKS.list.filter(function (x) { return x.id === id; })[0]; if (l) WA.open(WA.clientPhone(), "Yth. Bapak/Ibu,\n\nBerikut tautan pemantauan proyek " + WA.project() + " (Kurva S, foto progres, termin, dan persetujuan material):\n" + l.url + WA.sign()); },
    "wa-send": function (i) { var ta = document.querySelector('[data-plus-tpl="' + i + '"]'); WA.open(WA.clientPhone(), ta ? ta.value : ""); }
  };
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-plus-act]"); if (!b) return;
    var fn = ACTS[b.getAttribute("data-plus-act")]; if (!fn) return;
    b.disabled = true;
    Promise.resolve().then(function () { return fn(b.getAttribute("data-id")); }).catch(function (err) { (window.DAUI ? DAUI.alert(err.message) : alert(err.message)); }).then(function () { b.disabled = false; });
  });
  document.addEventListener("change", function (e) {
    if (!e.target.matches("[data-plus-wa]")) return;
    var v = e.target.value.trim();
    if (v && !WA.phone(v)) { DAUI.toast("Nomor WhatsApp tidak valid.", "bad"); return; }
    S.setData("klienwa", { phone: v }); DAUI.toast("Nomor WhatsApp klien disimpan.", "ok");
  });
})();
