/* =========================================================
   doing architecture — deck inti: D0 Dashboard, D1 Master data (VND), D2 CRM (LEAD, PNW), D11 Identitas & data browser.
   Skema VND/LEAD/PNW didefinisikan di setiap halaman yang memuat berkas ini (agar daftar global terbaca benar).
   Bagian tampilan dipilih lewat <body data-deck="...">. Akun & kasta tetap ditangani portal.js (initAccess).
   ========================================================= */
(function () {
  "use strict";
  var S = window.DAStore, F = S.fmt, esc = F.esc, DF = window.DAForms;
  function $(s, r) { return (r || document).querySelector(s); }
  function $all(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function badge(kind, text) { return '<span class="badge badge--' + kind + '">' + esc(text) + "</span>"; }
  function statusBadge(st) { var s = S.STATUS[st] || ["neutral", st]; return badge(s[0], s[1]); }
  function rp(n) { return F.rp(n || 0); }

  var TYPE_NAME = {
    KTR: "Kontrak", RAB: "RAB", RAP: "RAP", DHSP: "DHSP", AHSP: "AHSP", JDW: "Jadwal", RPB: "Rencana pengawasan", LPB: "Laporan pengawasan",
    DOK: "Dokumen", LH: "Laporan harian", ABS: "Absensi", LM: "Laporan mingguan", LB: "Laporan bulanan", OPN: "Opname", MR: "Permintaan material",
    LPI: "Inspeksi", NCR: "NCR", CCO: "Perubahan (CCO)", BA: "Berita acara", PO: "Purchase order", PNR: "Penerimaan material", INV: "Tagihan",
    BYR: "Pengeluaran", KRY: "Tenaga kerja", UPH: "Upah mingguan", VND: "Vendor", LEAD: "Lead", PNW: "Penawaran", SRT: "Surat", LGL: "Legal",
    PL: "Punch list", GRS: "Garansi/cacat", ART: "Artikel"
  };
  function typeName(t) { return (DF && DF.schema(t) && DF.schema(t).title) || TYPE_NAME[t] || t; }
  function dl(name, text, type) {   // unduh teks sebagai berkas
    var a = document.createElement("a"), u = URL.createObjectURL(new Blob([text], { type: type || "application/json" }));
    a.href = u; a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(u); a.remove(); }, 500);
  }
  function msg(el, text, ok) { if (!el) return; el.hidden = false; el.textContent = text; el.className = "form-msg " + (ok ? "form-msg--ok" : "form-msg--bad"); }
  function askConf(m, o) { return window.DAUI && DAUI.confirm ? Promise.resolve(DAUI.confirm(m, o || {})) : Promise.resolve(false); }
  function sayInfo(m, t) { if (window.DAUI && DAUI.alert) return Promise.resolve(DAUI.alert(m, t ? { title: t } : {})); if (window.DAUI && DAUI.toast) DAUI.toast(m, "info"); return Promise.resolve(); }

  /* =====================================================
     Skema global: VND, LEAD, PNW
     ===================================================== */
  var SUMBER = ["Situs web (form brief)", "WhatsApp", "Instagram", "Referensi klien", "Rekanan", "Lainnya"];
  var TAHAP = ["Prospek", "Survei", "Penawaran", "Negosiasi", "Menang", "Kalah"];
  var TAHAP_TONE = { Prospek: "neutral", Survei: "info", Penawaran: "info", Negosiasi: "warn", Menang: "ok", Kalah: "bad" };

  if (DF) {
    DF.define({
      type: "VND", title: "Vendor", tabLabel: "Vendor", listTitle: "Daftar vendor, subkon & mandor", newLabel: "Tambah vendor",
      no: "VND-{nnn}", scope: "global", workflow: false, page: "data/", create: "Staff", sharedEdit: "Staff", titleField: false, sign: "none",
      reportTitle: "DATA VENDOR",
      intro: "Registri vendor, subkon & mandor bersama semua proyek.",
      list: [
        { label: "Nama", get: function (d) { return "<strong>" + esc(d.data.nama || "") + "</strong>"; } },
        { label: "Jenis", get: function (d) { return esc(d.data.jenis || ""); } },
        { label: "Kontak", get: function (d) { return esc([d.data.kontak, d.data.telp].filter(Boolean).join(" · ")); } }
      ],
      summary: function (d) { return (d.data.nama || "") + " · " + (d.data.jenis || ""); },
      fields: [
        { key: "nama", label: "Nama vendor / subkon / mandor", type: "text", required: true },
        { key: "jenis", label: "Jenis", type: "select", options: ["Supplier", "Subkon", "Mandor"], default: "Supplier", required: true, meta: true, printLabel: "JENIS" },
        { key: "kontak", label: "Nama kontak (PIC)", type: "text" },
        { key: "telp", label: "Telepon / WhatsApp", type: "text" },
        { key: "alamat", label: "Alamat", type: "textarea" },
        { key: "npwp", label: "NPWP", type: "text" },
        { key: "rekening", label: "Rekening bank", type: "text", help: "Contoh: BCA 1234567890 a.n. Nama Usaha" },
        { key: "catatan", label: "Catatan (bahan/jasa utama, kualitas, termin)", type: "textarea" }
      ]
    });

    DF.define({
      type: "LEAD", title: "Lead", tabLabel: "Lead", listTitle: "Daftar lead", newLabel: "Tambah lead",
      no: "LEAD-{YY}-{nnn}", scope: "global", workflow: false, page: "crm/", create: "Staff", sharedEdit: "Staff", titleField: false, sign: "none",
      reportTitle: "DATA LEAD",
      intro: "Calon klien dari formulir situs web, WhatsApp, atau referensi.",
      list: [
        { label: "Calon klien", get: function (d) { return "<strong>" + esc(d.data.nama || "") + "</strong><br><span class=\"muted small\">" + esc(d.data.kebutuhan || "") + "</span>"; } },
        { label: "Tahap", get: function (d) { return '<span data-tahap="' + esc(d.data.tahap || "") + '">' + badge(TAHAP_TONE[d.data.tahap] || "neutral", d.data.tahap || "—") + "</span>"; } },
        { label: "Anggaran", num: true, get: function (d) { return d.data.anggaran ? rp(d.data.anggaran) : ""; } },
        { label: "Lokasi", get: function (d) { return esc(d.data.lokasi || ""); } }
      ],
      summary: function (d) { return (d.data.nama || "") + " · " + (d.data.tahap || ""); },
      fields: [
        { key: "nama", label: "Nama calon klien", type: "text", required: true },
        { key: "kontak", label: "Kontak (telepon / email)", type: "text" },
        { key: "sumber", label: "Sumber", type: "select", options: SUMBER, default: SUMBER[0] },
        { key: "tahap", label: "Tahap", type: "select", options: TAHAP, default: "Prospek", required: true, meta: true, printLabel: "TAHAP" },
        { key: "kebutuhan", label: "Kebutuhan", type: "text", placeholder: "mis. Renovasi rumah 2 lantai" },
        { key: "lokasi", label: "Lokasi proyek", type: "text" },
        { key: "anggaran", label: "Perkiraan anggaran", type: "money" },
        { key: "proyek", label: "Sudah dijadikan proyek", type: "text", readonly: true, show: function (d) { return !!d.data.proyek; } },
        { key: "catatan", label: "Catatan", type: "textarea" }
      ],
      actions: [
        { label: "Buat penawaran", show: function (d) { return d.data.tahap !== "Kalah"; },
          run: function (d) {
            if (["Prospek", "Survei"].indexOf(d.data.tahap) >= 0) { d.data.tahap = "Penawaran"; d.history.push({ t: S.now(), by: S.session().username, action: "Tahap → Penawaran", note: "" }); S.docs.save(d); }
            return DF.createFrom("PNW", { data: { lead: d.id, nilai: d.data.anggaran || "", lingkup: d.data.kebutuhan || "" } }, "Dari " + d.no);
          } },
        { label: "Jadikan proyek", show: function (d) { return S.atLeast("Head") && !d.data.proyek && d.data.tahap !== "Kalah"; },
          run: async function (d) {
            if (!S.atLeast("Head")) { sayInfo("Hanya CEO dan Head yang bisa menjadikan lead sebagai proyek."); return; }
            var D = d.data, short = String(D.nama || "").split(/\s+/)[0].toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8) || "BARU";
            var ok = await askConf("Buat proyek baru untuk " + D.nama + "? Anda lalu diarahkan ke halaman proyek untuk melengkapi datanya.", { title: "Jadikan proyek", okLabel: "Buat proyek" });
            if (!ok) return;
            var p = S.projects.create({ short: short, name: (D.kebutuhan ? D.kebutuhan + " " : "Proyek ") + D.nama, client: D.nama, location: D.lokasi || "",
              value: +D.anggaran || 0, start: S.today(), stage: "Desain" });
            D.proyek = p.code; D.tahap = "Menang";
            d.history.push({ t: S.now(), by: S.session().username, action: "Dijadikan proyek", note: p.code });
            S.docs.save(d); S.audit("Lead dijadikan proyek", d.no + " → " + p.code);
            location.href = S.base() + "proyek/#edit=" + encodeURIComponent(p.code);
          } }
      ]
    });

    DF.define({
      type: "PNW", title: "Penawaran", tabLabel: "Penawaran", listTitle: "Daftar penawaran", newLabel: "Buat penawaran",
      reportTitle: "SURAT PENAWARAN", no: "PNW-{YY}{MM}-{nnn}", scope: "global", workflow: true, page: "crm/", create: "Team Leader",
      approve: { check: "Team Leader", approve: "Head" }, orientation: "portrait",
      sign: [["Dibuat oleh", "Pembuat"], ["Diperiksa oleh", "Team Leader"], ["Hormat kami", "Head"]],
      intro: "Surat penawaran harga untuk lead. Setelah disetujui, unduh PDF untuk dikirim ke calon klien.",
      list: [
        { label: "Untuk lead", get: function (d) { var l = d.data.lead && S.docs.get(d.data.lead, "global"); return l ? esc(l.data.nama) : "—"; } },
        { label: "Nilai", num: true, get: function (d) { return d.data.nilai ? rp(d.data.nilai) : ""; } },
        { label: "Berlaku s.d.", get: function (d) { return F.dateShort(d.data.berlaku || ""); } }
      ],
      summary: function (d) { var l = d.data.lead && S.docs.get(d.data.lead, "global"); return (l ? l.data.nama : "") + " · " + rp(d.data.nilai); },
      fields: [
        { key: "lead", label: "Lead", type: "doc", docType: "LEAD", required: true, help: "Pilih lead yang akan dikirimi penawaran." },
        { key: "nilai", label: "Nilai penawaran", type: "money", required: true },
        { key: "berlaku", label: "Masa berlaku s.d.", type: "date", required: true,
          default: function () { var d = new Date(Date.now() + 30 * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); } },
        { key: "lingkup", label: "Lingkup pekerjaan", type: "textarea", required: true, rows: 6, help: "Satu butir per baris." },
        { key: "file", label: "File penawaran (rincian/lampiran)", type: "files", accept: ".pdf,.doc,.docx,.xls,.xlsx,image/*", print: false }
      ],
      onChange: function (doc, path, v) {
        if (path === "lead" && v) { var l = S.docs.get(v, "global"); if (l) { if (!doc.data.nilai && l.data.anggaran) doc.data.nilai = l.data.anggaran; if (!doc.data.lingkup && l.data.kebutuhan) doc.data.lingkup = l.data.kebutuhan; } }
      },
      meta: function (doc, c) {
        var l = doc.data.lead && S.docs.get(doc.data.lead, "global");
        return [["KEPADA", l ? l.data.nama : ""], ["LOKASI PROYEK", l ? l.data.lokasi || "" : ""], ["BERLAKU S.D.", doc.data.berlaku ? c.fmt.date(doc.data.berlaku) : ""]];
      },
      report: function (doc, c) {
        var D = doc.data, l = D.lead && S.docs.get(D.lead, "global"), nm = l ? l.data.nama : "Calon klien";
        var items = String(D.lingkup || "").split(/\n+/).filter(Boolean).map(function (x) { return "<li>" + esc(x.replace(/^[-•\d.\s]+/, "")) + "</li>"; }).join("");
        return '<table class="report__kv"><tr><th>Nomor</th><td>:</td><td>' + esc(doc.no) + "</td></tr>" +
          "<tr><th>Perihal</th><td>:</td><td>Penawaran pekerjaan" + (l && l.data.kebutuhan ? " " + esc(l.data.kebutuhan) : "") + "</td></tr>" +
          "<tr><th>Lampiran</th><td>:</td><td>" + ((D.file || []).length ? D.file.length + " berkas" : "—") + "</td></tr></table>" +
          '<div class="report__text"><p>Kepada Yth.<br><strong>' + esc(nm) + "</strong>" + (l && l.data.lokasi ? "<br>" + esc(l.data.lokasi) : "") + "</p>" +
          "<p>Dengan hormat,</p><p>Bersama surat ini kami menyampaikan penawaran pekerjaan sebagai berikut.</p></div>" +
          "<h3>Lingkup pekerjaan</h3><ol>" + (items || "<li>—</li>") + "</ol>" +
          '<table class="report__kv"><tr><th>Nilai penawaran</th><td>:</td><td><strong>' + esc(rp(D.nilai)) + "</strong></td></tr>" +
          "<tr><th>Terbilang</th><td>:</td><td><em>" + esc(F.terbilang(D.nilai)) + "</em></td></tr>" +
          "<tr><th>Masa berlaku</th><td>:</td><td>sampai dengan " + esc(c.fmt.date(D.berlaku)) + "</td></tr></table>" +
          '<div class="report__text"><p>Demikian penawaran ini kami sampaikan. Atas perhatian dan kepercayaan Bapak/Ibu, kami ucapkan terima kasih.</p></div>';
      }
    });

    // kop dokumen global (VND/LEAD/PNW) tanpa blok PROYEK: diatur inti lewat data-report-noproject (forms.js + report.js)
  }

  /* =====================================================
     D0 Dashboard
     ===================================================== */
  function projAllowed(p, s) {
    if (s.tier === "CEO") return true;
    var u = (S.load("da_users", []) || []).filter(function (x) { return x.username === s.username; })[0] || {};
    return !u.projects || !u.projects.length || u.projects.indexOf(p.code) >= 0 || p.createdBy === s.username || p.code === S.current();
  }
  function kontrakDoc(code) {
    var arr = (S.load("da_docs:" + code, []) || []).filter(function (d) { return d.type === "KTR"; });
    return arr.filter(function (d) { return d.status === "disetujui"; })[0] || arr[0] || null;
  }
  function nilaiOf(p) { var k = kontrakDoc(p.code); return { value: k && +k.data.nilai ? +k.data.nilai : (+p.value || 0), ktr: k }; }
  function addDays(iso, n) { var d = new Date(iso + "T00:00:00"); d.setDate(d.getDate() + n); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  function signed(x) { return (x > 0 ? "+" : x < 0 ? "−" : "") + F.pct(Math.abs(x), 2); }

  function renderDash() {
    var s = S.session(), p = S.project(), today = S.today();
    if (!p) { $("#dash-card").innerHTML = '<p class="muted">Belum ada proyek. <a href="../proyek/">Tambah proyek</a>.</p>'; return; }
    var nv = nilaiOf(p), weeks = p.weeks || (S.data("weeks") || []).length || 0;
    var w = DACalc.weekOf(today), end = p.start ? addDays(p.start, weeks * 7 - 1) : "";
    var hasRab = DACalc.rabTotal() > 0, plan = 0, real = 0;
    if (hasRab) { plan = DACalc.planCumAt(today); real = DACalc.realisasi().total; }
    var dev = real - plan, spi = plan > 0 ? real / plan : null;
    var devBadge = !hasRab ? badge("neutral", "Belum ada RAB") : dev >= 0 ? badge("ok", signed(dev) + " · " + (dev > 0.005 ? "Lebih cepat" : "Sesuai rencana")) : dev > -5 ? badge("warn", signed(dev) + " · Terlambat") : badge("bad", signed(dev) + " · Terlambat berat");
    var spiBadge = spi == null ? badge("neutral", "—") : badge(spi >= 1 ? "ok" : spi >= 0.9 ? "warn" : "bad", F.num(spi, 2));
    var wk = !p.start ? "—" : w === 0 ? "Belum mulai" : w > weeks ? "Lewat jadwal (" + weeks + " mgg)" : "Minggu ke-" + w + " / " + weeks;
    var pending = S.docs.pending();
    var lh = S.docs.list({ type: "LH" }).length;

    $("#dash-kpi").innerHTML = [
      ["Nilai kontrak", rp(nv.value), nv.ktr ? "dari kontrak " + nv.ktr.no : "nilai proyek (kontrak belum dibuat)"],
      ["Jadwal", wk, p.start ? F.date(p.start) + " – " + F.date(end) : "tanggal mulai belum diisi"],
      ["Rencana / realisasi", hasRab ? F.pct(plan, 2) + " / " + F.pct(real, 2) : "—", hasRab ? "dari Kurva S dan " + lh + " laporan harian" : "isi RAB & jadwal dulu"],
      ["Perlu tindakan saya", String(pending.length), pending.length ? "dokumen menunggu Anda" : "tidak ada"]
    ].map(function (k) { return '<div class="panel kpi"><span class="label">' + esc(k[0]) + '</span><span class="value">' + esc(k[1]) + '</span><span class="muted small">' + esc(k[2]) + "</span></div>"; }).join("");

    var termin = DACalc.termin();
    var tr = termin.length ? '<details class="core-termin"><summary>Termin pembayaran (' + termin.length + ")</summary><ul class=\"list\">" + termin.map(function (t) {
      return "<li><span>" + esc(t.no + ". " + (t.label || "")) + '</span><span class="num">' + esc(F.pct(t.pct, 0) + " · " + rp(t.value)) + "</span></li>"; }).join("") + "</ul></details>" : "";
    $("#dash-card").innerHTML = '<article class="panel project-card">' +
      '<p class="code">' + esc(p.code + " · " + (p.scope || "") + " · " + (p.type || "")) + "</p><h2>" + esc(p.name) + "</h2>" +
      '<p class="muted small">' + esc([p.location, p.area ? F.num(p.area, 2) + " m²" : "", p.work].filter(Boolean).join(" · ")) + "</p>" +
      '<div class="meta-row"><span>Tahap</span>' + badge("info", p.stage || "—") + '<span class="muted small">Klien: ' + esc(p.client || "—") + "</span></div>" +
      '<div class="meta-row"><span>Nilai kontrak</span><strong>' + esc(rp(nv.value)) + '</strong><span class="muted small">' + (nv.ktr ? "kontrak " + esc(nv.ktr.no) : "belum ada dokumen kontrak") + "</span></div>" +
      '<div class="meta-row"><span>Jadwal</span><strong>' + esc(wk) + "</strong></div>" +
      (hasRab ? '<div class="bars" aria-label="Progres ' + esc(p.name) + '">' +
        '<div class="bar"><span>Rencana</span><span class="bar__track"><span class="bar__fill" style="width:' + Math.min(100, plan) + '%;display:block"></span></span><span class="num">' + esc(F.pct(plan, 2)) + "</span></div>" +
        '<div class="bar"><span>Realisasi</span><span class="bar__track"><span class="bar__fill bar__fill--actual" style="width:' + Math.min(100, real) + '%;display:block"></span></span><span class="num">' + esc(F.pct(real, 2)) + "</span></div></div>" +
        '<div class="meta-row"><span>Deviasi Kurva S</span>' + devBadge + "<span>SPI</span>" + spiBadge + "</div>"
        : '<p class="muted small">Rencana dan realisasi muncul setelah RAB dan jadwal proyek ini diisi di <a href="' + (S.href("RAB") || "#") + '">Perencanaan</a>.</p>') +
      tr +
      '<p class="btn-row" style="margin-top:12px"><a class="btn btn--sm" href="../perencanaan/">Perencanaan</a><a class="btn btn--sm btn--primary" href="../konstruksi/">Konstruksi</a><a class="btn btn--sm" href="../proyek/">Data proyek</a></p></article>';

    // pintasan
    $("#dash-quick").innerHTML = [["LH", "Buat laporan harian"], ["MR", "Buat permintaan material"], ["LPI", "Buat inspeksi"], ["NCR", "Buat NCR"], ["OPN", "Buat opname"], ["ABS", "Buat absensi"]]
      .filter(function (q) { return S.href(q[0]); })
      .map(function (q) { return '<a class="btn btn--sm" href="' + esc(S.href(q[0]) + ":new") + '">' + esc(q[1]) + "</a>"; }).join("");

    // perlu tindakan (tambahkan setelah item akun dari portal.js)
    var ul = $("#approval-list");
    $all("li[data-dash]", ul).forEach(function (n) { n.remove(); });
    pending.forEach(function (d) {
      var hr = S.href(d.type, d.id) || "#";
      var li = document.createElement("li"); li.setAttribute("data-dash", "1");
      li.innerHTML = '<span><strong><a href="' + esc(hr) + '">' + esc(d.no) + "</a></strong> · " + esc(typeName(d.type)) + "<br>" + statusBadge(d.status) +
        ' <span class="muted small">' + esc((d.title || "") + " · oleh " + (d.authorName || d.author)) + '</span></span><span class="btn-row"><a class="btn btn--sm" href="' + esc(hr) + '">Tinjau</a></span>';
      ul.appendChild(li);
    });
    $all("li[data-empty]", ul).forEach(function (n) { n.remove(); });
    if (!ul.children.length) { var e = document.createElement("li"); e.setAttribute("data-empty", "1"); e.innerHTML = '<span class="muted">Tidak ada dokumen yang menunggu tindakan Anda.</span>'; ul.appendChild(e); }
    var n = ul.querySelectorAll("li:not([data-empty])").length;
    $("#approval-count").textContent = n + " item"; $("#approval-count").className = "badge badge--" + (n ? "warn" : "ok");

    // dokumen terbaru
    var rec = S.docs.list({ scope: "project" }).slice(0, 10);
    $("#dash-recent").innerHTML = rec.length ? '<div class="table-wrap"><table class="table"><thead><tr><th>No.</th><th>Jenis</th><th>Status</th><th>Diperbarui</th></tr></thead><tbody>' + rec.map(function (d) {
      var hr = S.href(d.type, d.id);
      return "<tr><td>" + (hr ? '<a href="' + esc(hr) + '"><strong>' + esc(d.no) + "</strong></a>" : "<strong>" + esc(d.no) + "</strong>") + "</td><td>" + esc(typeName(d.type)) + "</td><td>" + statusBadge(d.status) + '</td><td class="small">' + esc(F.time(d.updated)) + "</td></tr>";
    }).join("") + "</tbody></table></div>" : '<p class="muted">Belum ada dokumen di proyek ini. Gunakan pintasan di atas untuk membuat yang pertama.</p>';

    // semua proyek
    var cur = S.current();
    var list = S.projects.list().filter(function (x) { return projAllowed(x, s); });
    $("#dash-projects").innerHTML = '<div class="table-wrap"><table class="table"><thead><tr><th>Kode</th><th>Proyek</th><th>Tahap</th><th>Minggu</th><th class="num">Nilai kontrak</th><th>Aksi</th></tr></thead><tbody>' + list.map(function (x) {
      var wx = x.start ? DACalc.weekOf(today, x.code) : 0, nvx = nilaiOf(x), arsip = x.status === "arsip";
      var act = x.code === cur ? badge("ok", "Proyek aktif") : arsip ? badge("neutral", "Arsip") : '<button type="button" class="btn btn--sm" data-activate="' + esc(x.code) + '">Jadikan aktif</button>';
      return "<tr><td><strong>" + esc(x.code) + "</strong></td><td>" + esc(x.name) + '<br><span class="muted small">' + esc(x.client || "") + "</span></td><td>" + badge("info", x.stage || "—") + "</td><td>" +
        (wx ? esc(wx + " / " + (x.weeks || "—")) : (x.start && x.start > today ? "Belum mulai" : "—")) + '</td><td class="num">' + esc(rp(nvx.value)) + '</td><td><div class="btn-row">' + act + '<a class="btn btn--sm" href="../proyek/">Detail</a></div></td></tr>';
    }).join("") + "</tbody></table></div>";
  }
  function initDash() {
    $("#dash-projects").addEventListener("click", function (e) {
      var b = e.target.closest("[data-activate]"); if (!b) return;
      S.setCurrent(b.getAttribute("data-activate")); S.audit("Ganti proyek aktif", b.getAttribute("data-activate")); location.reload();
    });
    S.ready().then(function () { setTimeout(renderDash, 0); });   // setelah portal.js menyuntik akun menunggu persetujuan
  }

  /* =====================================================
     D1 Master data
     ===================================================== */
  function renderData() {
    var v = S.docs.list({ type: "VND" }), by = {};
    v.forEach(function (d) { by[d.data.jenis] = (by[d.data.jenis] || 0) + 1; });
    $("#vnd-kpi").innerHTML = [["Total entri", v.length], ["Supplier", by.Supplier || 0], ["Subkon", by.Subkon || 0], ["Mandor", by.Mandor || 0]].map(function (k) {
      return '<div class="panel kpi"><span class="label">' + esc(k[0]) + '</span><span class="value">' + k[1] + "</span></div>"; }).join("");
    var dh = S.data("dhsp") || {}, nd = ["upah", "bahan", "sewa"].reduce(function (a, k) { return a + ((dh[k] || []).length); }, 0);
    var na = Object.keys(S.data("ahsp") || {}).length, nk = S.docs.list({ type: "KRY", scope: "global" }).length;
    var L = [["DHSP", "Daftar harga satuan (DHSP)", nd + " baris harga upah/bahan/sewa di proyek aktif"], ["AHSP", "Analisa harga satuan (AHSP)", na + " analisa di proyek aktif"], ["KRY", "Tenaga kerja", nk + " orang terdaftar (HR)"]];
    $("#vnd-links").innerHTML = L.map(function (l) {
      var hr = S.href(l[0]); return hr ? '<a class="tile" href="' + esc(hr) + '"><strong>' + esc(l[1]) + "</strong><span>" + esc(l[2]) + "</span></a>" : "";
    }).join("");
  }
  function initData() { S.ready().then(function () { renderData(); S.on("docs", renderData); }); }

  /* =====================================================
     D2 CRM
     ===================================================== */
  var crmFilter = "";
  function applyCrmFilter() {
    var host = $('[data-forms="LEAD PNW"]'); if (!host) return;
    $all(".fx-listtable tbody tr", host).forEach(function (tr) {
      var t = tr.querySelector("[data-tahap]"); if (!t) return;
      var hide = crmFilter && t.getAttribute("data-tahap") !== crmFilter;
      if (tr.hidden !== !!hide) tr.hidden = !!hide;
    });
  }
  function renderBoard() {
    var leads = S.docs.list({ type: "LEAD" }), can = S.docs.perms;
    $("#crm-board").innerHTML = TAHAP.map(function (t) {
      var cs = leads.filter(function (d) { return d.data.tahap === t; });
      return '<div class="kanban__col' + (crmFilter === t ? " is-on" : "") + '"><h2><button type="button" class="crm-stage" data-stage="' + t + '" aria-pressed="' + (crmFilter === t) + '">' + t + "</button>" + badge(TAHAP_TONE[t], String(cs.length)) + "</h2>" +
        (cs.map(function (d) {
          return '<div class="lead-card"><a href="#LEAD:' + esc(d.id) + '"><strong>' + esc(d.data.nama) + '</strong></a><span class="muted small">' + esc([d.data.kebutuhan, d.data.lokasi].filter(Boolean).join(" · ")) + "</span>" +
            (d.data.anggaran ? "<span>" + esc(rp(d.data.anggaran)) + "</span>" : "") +
            '<select class="crm-move" data-move="' + esc(d.id) + '" aria-label="Pindahkan tahap ' + esc(d.data.nama) + '">' + TAHAP.map(function (x) { return "<option" + (x === t ? " selected" : "") + ">" + x + "</option>"; }).join("") + "</select></div>";
        }).join("") || '<p class="muted small">Kosong</p>') + "</div>";
    }).join("");
    var info = $("#crm-filter-info");
    info.innerHTML = crmFilter ? 'Daftar disaring: <strong>' + esc(crmFilter) + '</strong> <button type="button" class="btn btn--sm" id="crm-clear">Tampilkan semua</button>' : leads.length + " lead";
    applyCrmFilter();
  }
  var WEB_LEAD_STATUS = ["baru", "dihubungi", "masuk_pipeline", "ditolak"];
  function webLeadBadge(st) {
    var s = String(st || "baru").toLowerCase();
    var tone = s === "masuk_pipeline" || s === "selesai" ? "ok" : s === "dihubungi" ? "info" : s === "ditolak" || s === "spam" ? "bad" : "warn";
    return badge(tone, st || "baru");
  }
  function initCrm() {
    S.ready().then(function () {
      renderBoard(); S.on("docs", renderBoard);
      var host = $('[data-forms="LEAD PNW"]');
      if (host) new MutationObserver(applyCrmFilter).observe(host, { childList: true, subtree: true });

      /* Panel Lead Website Masuk (api/leads.php) */
      var app = $("#crm-app"), webLeads = [];
      var webBox = $("#crm-web-leads");
      if (!webBox && app) {
        webBox = document.createElement("section");
        webBox.className = "panel";
        webBox.id = "crm-web-leads";
        webBox.setAttribute("aria-labelledby", "h-webleads");
        var formSec = host ? host.closest("section") : null;
        app.insertBefore(webBox, formSec || null);
      }
      function csrfToken() {
        if (window.DAPortal && DAPortal.csrf) return DAPortal.csrf();
        try { return sessionStorage.getItem("da_csrf") || ""; } catch (e) { return ""; }
      }
      function leadsUrl() { return S.apiUrl ? S.apiUrl("leads.php") : (S.base() + "api/leads.php"); }
      function renderWebLeads(stateMsg) {
        if (!webBox) return;
        var baru = webLeads.filter(function (x) { return !x.status || String(x.status).toLowerCase() === "baru"; }).length;
        var h = '<div class="panel__head"><h2 id="h-webleads">Lead Website Masuk ' + badge(baru ? "warn" : "neutral", webLeads.length ? (baru + " baru / " + webLeads.length) : "0") + '</h2>' +
          '<button type="button" class="btn btn--sm" data-wl-act="refresh">Muat ulang</button></div>';
        if (stateMsg) h += '<p class="muted small">' + esc(stateMsg) + "</p>";
        else if (!webLeads.length) h += '<p class="muted small">Belum ada kiriman formulir brief dari situs publik.</p>';
        else {
          h += '<div class="table-wrap"><table class="table"><thead><tr><th>Tanggal</th><th>Calon klien</th><th>Kontak</th><th>Lingkup / lokasi</th><th>Pesan</th><th>Status</th><th>Aksi</th></tr></thead><tbody>' +
            webLeads.map(function (it) {
              var st = String(it.status || "baru");
              var opts = WEB_LEAD_STATUS.indexOf(st) >= 0 ? WEB_LEAD_STATUS : [st].concat(WEB_LEAD_STATUS);
              return '<tr data-wl-id="' + esc(it.id) + '">' +
                "<td>" + esc(F.dateShort(String(it.created_at || it.createdAt || it.date || "").slice(0, 10)) || "—") + "</td>" +
                "<td><strong>" + esc(it.nama || it.name || "—") + "</strong>" + (it.sumber || it.source ? '<br><span class="muted small">' + esc(it.sumber || it.source) + "</span>" : "") + "</td>" +
                "<td>" + esc([it.email, it.telepon || it.phone || it.whatsapp].filter(Boolean).join(" · ") || "—") + "</td>" +
                "<td>" + esc([it.kebutuhan || it.layanan || it.service, it.lokasi || it.location, it.anggaran ? rp(it.anggaran) : ""].filter(Boolean).join(" · ") || "—") + "</td>" +
                '<td class="small">' + esc((it.pesan || it.message || it.catatan || "—").slice(0, 140)) + "</td>" +
                "<td>" + webLeadBadge(st) + "</td>" +
                '<td class="nowrap"><select class="btn btn--sm" data-wl-status="' + esc(it.id) + '" aria-label="Status lead website ' + esc(it.nama || it.name || "") + '">' +
                opts.map(function (o) { return '<option value="' + esc(o) + '"' + (o === st ? " selected" : "") + ">" + esc(o) + "</option>"; }).join("") + "</select> " +
                '<button type="button" class="btn btn--sm" data-wl-act="tolead" data-id="' + esc(it.id) + '">Salin ke LEAD</button></td></tr>';
            }).join("") + "</tbody></table></div>";
        }
        webBox.innerHTML = h;
      }
      async function loadWebLeads() {
        if (!webBox) return;
        renderWebLeads("Memuat lead website…");
        try {
          var res = await fetch(leadsUrl(), { method: "GET", credentials: "same-origin", headers: { Accept: "application/json" } });
          var ct = res.headers.get("content-type") || "";
          if (ct.indexOf("application/json") < 0) { renderWebLeads("Endpoint lead website (api/leads.php) belum aktif pada pratinjau ini."); return; }
          var data = await res.json();
          if (!res.ok || (data && data.ok === false)) { renderWebLeads((data && data.message) || "Gagal memuat lead website."); return; }
          webLeads = Array.isArray(data.items) ? data.items : Array.isArray(data.leads) ? data.leads : Array.isArray(data) ? data : [];
          renderWebLeads("");
        } catch (err) {
          renderWebLeads("Endpoint lead website tidak terjangkau (" + esc(err && err.message ? err.message : "offline") + ").");
        }
      }
      async function markWebLeadStatus(id, status) {
        try {
          var res = await fetch(leadsUrl(), {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify({ action: "mark_status", id: id, status: status, csrf: csrfToken() })
          });
          var data = await res.json();
          if (!res.ok || (data && data.ok === false)) throw new Error((data && data.message) || ("HTTP " + res.status));
          var hit = webLeads.filter(function (x) { return String(x.id) === String(id); })[0];
          if (hit) hit.status = status;
          renderWebLeads("");
          if (window.DAUI && DAUI.toast) DAUI.toast("Status lead website diperbarui: " + status, "ok");
        } catch (err) {
          sayInfo("Gagal memperbarui status lead: " + (err && err.message ? err.message : "kesalahan server"));
          renderWebLeads("");
        }
      }
      if (webBox) {
        loadWebLeads();
        webBox.addEventListener("click", function (e) {
          var b = e.target.closest("[data-wl-act]"); if (!b) return;
          var act = b.getAttribute("data-wl-act");
          if (act === "refresh") { loadWebLeads(); return; }
          if (act === "tolead") {
            var id = b.getAttribute("data-id");
            var it = webLeads.filter(function (x) { return String(x.id) === String(id); })[0];
            if (!it || !DF) return;
            var kontak = [it.email, it.telepon || it.phone || it.whatsapp].filter(Boolean).join(" / ");
            var href = DF.createFrom("LEAD", { data: {
              nama: it.nama || it.name || "",
              kontak: kontak,
              sumber: SUMBER[0],
              tahap: "Prospek",
              kebutuhan: it.kebutuhan || it.layanan || it.service || "",
              lokasi: it.lokasi || it.location || "",
              anggaran: +it.anggaran || "",
              catatan: [it.pesan || it.message || it.catatan || "", it.id ? "Ref. Lead Website #" + it.id : ""].filter(Boolean).join("\n")
            } }, "Dari Lead Website");
            markWebLeadStatus(id, "masuk_pipeline");
            if (href) location.href = href;
          }
        });
        webBox.addEventListener("change", function (e) {
          var s = e.target.closest("[data-wl-status]"); if (!s) return;
          markWebLeadStatus(s.getAttribute("data-wl-status"), s.value);
        });
      }

      $("#crm-app").addEventListener("click", function (e) {
        var b = e.target.closest(".crm-stage");
        if (b) { crmFilter = crmFilter === b.getAttribute("data-stage") ? "" : b.getAttribute("data-stage"); renderBoard(); return; }
        if (e.target.id === "crm-clear") { crmFilter = ""; renderBoard(); }
      });
      $("#crm-app").addEventListener("change", async function (e) {
        var sel = e.target.closest(".crm-move"); if (!sel) return;
        var d = S.docs.get(sel.getAttribute("data-move"), "global");
        if (!d) return;
        if (!S.docs.perms(d).edit) { sayInfo("Anda tidak berwenang mengubah lead ini."); renderBoard(); return; }
        if (sel.value === "Kalah") {
          var ok = await askConf("Tandai " + d.data.nama + " sebagai Kalah?", { title: "Tandai Kalah", okLabel: "Tandai Kalah", danger: true });
          if (!ok) { renderBoard(); return; }
        }
        d.data.tahap = sel.value;
        d.history.push({ t: S.now(), by: S.session().username, action: "Tahap → " + sel.value, note: "" });
        S.docs.save(d); S.audit("Pindah tahap lead", d.no + " → " + sel.value);
        if (!/^#(LEAD|PNW):[^:]+/.test(location.hash)) window.dispatchEvent(new HashChangeEvent("hashchange"));   // segarkan daftar
      });
    });
  }

  /* =====================================================
     D11 Identitas & data browser (akun & kasta: portal.js initAccess)
     ===================================================== */
  function renderKop() {
    var host = $("#kop-host"); if (!host) return;
    host.innerHTML = '<article class="report" id="kop-contoh" data-report-title="CONTOH KOP LAPORAN" data-report-no="CONTOH-001" data-report-date="' + esc(S.today()) +
      '" data-report-sign="Dibuat oleh|Pembuat;Disetujui oleh|Head"><div class="report__text"><p>Pratinjau kop, tanda tangan, dan kaki laporan dengan logo serta nama brand saat ini. Tampilan yang sama dipakai di semua laporan dan PDF portal.</p></div></article>';
    DAReport.decorate(host);
  }
  function renderBrand() {
    $("#brand-logo").src = DABrand.logo();
    var nm = $("#brand-name"); if (document.activeElement !== nm) nm.value = DABrand.name();
    renderKop();
  }
  function initBrand() {
    var can = S.atLeast("Head");
    $("#brand-denied").hidden = can;
    $all("#brand-box input, #brand-box button").forEach(function (el) { el.disabled = !can; });
    var m = $("#brand-msg");
    renderBrand();
    $("#brand-save").addEventListener("click", function () {
      var v = $("#brand-name").value.trim();
      if (!v) { msg(m, "Nama brand tidak boleh kosong.", false); return; }
      try { DABrand.set({ name: v }); msg(m, "Nama brand disimpan: " + v, true); renderBrand(); } catch (e) { msg(m, e.message, false); }
    });
    $("#brand-file").addEventListener("change", function (e) {
      var f = e.target.files[0]; if (!f) return;
      if (!/^image\/(svg\+xml|png|jpeg|webp)$/.test(f.type) && !/\.(svg|png|jpe?g|webp)$/i.test(f.name)) { msg(m, "Format harus SVG, PNG, JPG, atau WebP.", false); e.target.value = ""; return; }
      msg(m, "Memproses logo…", true);
      DABrand.setLogoFile(f).then(function () { msg(m, "Logo diganti: " + f.name, true); renderBrand(); })
        .catch(function (err) { msg(m, err.message, false); }).then(function () { e.target.value = ""; });
    });
    $("#brand-reset").addEventListener("click", async function () {
      var ok = await askConf("Kembalikan logo dan nama brand ke bawaan?", { title: "Kembalikan brand", okLabel: "Kembalikan", danger: true });
      if (!ok) return;
      try { DABrand.reset(); msg(m, "Logo dan nama brand dikembalikan ke bawaan.", true); renderBrand(); } catch (e) { msg(m, e.message, false); }
    });
    S.on("brand", renderBrand);
  }

  function lsKeys() { var k = []; try { for (var i = 0; i < localStorage.length; i++) { var n = localStorage.key(i); if (n && n.indexOf("da_") === 0) k.push(n); } } catch (e) { /* abaikan */ } return k; }
  var EXCLUDED_BACKUP_KEYS = { da_users: 1, da_audit: 1, da_session: 1, da_csrf: 1 };
  function isSafeBackupKey(k) {
    if (!k || EXCLUDED_BACKUP_KEYS[k]) return false;
    return /^da_(project|projects|brand|sign|notif)$/.test(k) || /^da_(docs:|pd:|lib:|seeded:)/.test(k);
  }
  function kb(n) { return F.num(n / 1024, 1) + " KB"; }
  function idbStats() {
    return new Promise(function (res) {
      if (!window.indexedDB) { res(null); return; }
      var r = indexedDB.open("da_files"), t = setTimeout(function () { res(null); }, 4000);   // jangan menggantung bila DB terkunci tab lain
      r.onupgradeneeded = function () { if (!r.result.objectStoreNames.contains("files")) r.result.createObjectStore("files", { keyPath: "id" }); };
      r.onerror = function () { clearTimeout(t); res(null); };
      r.onsuccess = function () {
        clearTimeout(t); var db = r.result, count = 0, size = 0;
        if (!db.objectStoreNames.contains("files")) { db.close(); res({ count: 0, size: 0 }); return; }
        var c = db.transaction("files", "readonly").objectStore("files").openCursor();
        c.onsuccess = function () { var cur = c.result; if (cur) { count++; size += (cur.value.blob && cur.value.blob.size) || 0; cur.continue(); } else { db.close(); res({ count: count, size: size }); } };
        c.onerror = function () { db.close(); res(null); };
      };
    });
  }
  function renderStore() {
    var keys = lsKeys(), total = 0, groups = {};
    keys.forEach(function (k) {
      var len = (k.length + (localStorage.getItem(k) || "").length) * 2; total += len;
      var g = k.indexOf("da_docs:") === 0 ? "Dokumen & laporan" : k.indexOf("da_pd:") === 0 ? "Data proyek hasil suntingan" : k.indexOf("da_seeded:") === 0 ? "Penanda contoh awal" :
        k === "da_users" ? "Akun" : k === "da_audit" ? "Log audit" : k === "da_projects" || k === "da_project" ? "Daftar proyek" : k === "da_brand" ? "Logo & identitas" : "Lainnya";
      groups[g] = groups[g] || { n: 0, size: 0 }; groups[g].n++; groups[g].size += len;
    });
    $("#store-kpi").innerHTML = '<div class="panel kpi"><span class="label">localStorage (da_*)</span><span class="value">' + esc(kb(total)) + '</span><span class="muted small">' + keys.length + " kunci · batas browser ±5 MB</span></div>" +
      '<div class="panel kpi"><span class="label">IndexedDB (foto &amp; file)</span><span class="value" id="idb-val">…</span><span class="muted small" id="idb-sub">menghitung</span></div>';
    $("#store-groups").innerHTML = '<div class="table-wrap"><table class="table"><thead><tr><th>Jenis data</th><th class="num">Kunci</th><th class="num">Ukuran</th></tr></thead><tbody>' +
      Object.keys(groups).sort().map(function (g) { return "<tr><td>" + esc(g) + '</td><td class="num">' + groups[g].n + '</td><td class="num">' + esc(kb(groups[g].size)) + "</td></tr>"; }).join("") + "</tbody></table></div>";
    idbStats().then(function (st) {
      $("#idb-val").textContent = st ? st.count + " file" : "—";
      $("#idb-sub").textContent = st ? F.bytes(st.size) : "IndexedDB tidak terbaca (mungkin terkunci tab lain)";
    });
  }
  function initStore() {
    var m = $("#bk-msg"), isCEO = S.session().tier === "CEO";
    renderStore();
    $("#bk-download").addEventListener("click", function () {
      var data = {}; lsKeys().forEach(function (k) { if (isSafeBackupKey(k)) data[k] = localStorage.getItem(k); });
      var pack = { app: "doing-portal", versi: 1, dibuat: S.now(), oleh: S.session().username, data: data };
      dl("cadangan-portal-" + S.today() + ".json", JSON.stringify(pack));
      S.audit("Unduh cadangan data", Object.keys(data).length + " kunci");
      msg(m, "Cadangan diunduh (" + Object.keys(data).length + " kunci; akun, audit, sesi, dan CSRF dikecualikan). Foto dan file unggahan tidak ikut.", true);
    });
    if (!isCEO) return;
    $("#bk-file").addEventListener("change", function (e) {
      var f = e.target.files[0]; if (!f) return;
      var fr = new FileReader();
      fr.onload = async function () {
        var pack; try { pack = JSON.parse(fr.result); } catch (x) { msg(m, "Berkas bukan JSON yang valid.", false); e.target.value = ""; return; }
        var keys = pack && pack.app === "doing-portal" && pack.data ? Object.keys(pack.data).filter(function (k) { return isSafeBackupKey(k) && typeof pack.data[k] === "string"; }) : [];
        if (!keys.length) { msg(m, "Berkas ini bukan cadangan portal yang valid.", false); e.target.value = ""; return; }
        var ok = await askConf("Pulihkan " + keys.length + " kunci data dari cadangan (" + (pack.dibuat || "").slice(0, 10) + ")? Data proyek & dokumen saat ini di browser ini akan DITIMPA (akun, audit, sesi, dan CSRF tetap dilindungi).", { title: "Pulihkan cadangan", okLabel: "Pulihkan", danger: true });
        if (!ok) { e.target.value = ""; return; }
        lsKeys().forEach(function (k) { if (isSafeBackupKey(k)) localStorage.removeItem(k); });
        keys.forEach(function (k) { localStorage.setItem(k, pack.data[k]); });
        S.audit("Pulihkan dari cadangan", keys.length + " kunci");
        msg(m, "Dipulihkan: " + keys.length + " kunci. Memuat ulang…", true);
        setTimeout(function () { location.reload(); }, 700);
      };
      fr.readAsText(f);
    });
    $("#bk-clear").addEventListener("click", async function () {
      var del = lsKeys().filter(function (k) { return /^da_(docs:|seeded:|pd:)/.test(k); });
      var ok = await askConf("Hapus " + del.length + " kunci data proyek (dokumen, isian proyek, penanda)? Tidak bisa dibatalkan; akun dan daftar proyek tetap. Disarankan unduh cadangan dulu.", { title: "Kosongkan data proyek", okLabel: "Hapus", danger: true });
      if (!ok) return;
      del.forEach(function (k) { localStorage.removeItem(k); });
      S.audit("Kosongkan data proyek", del.length + " kunci");
      msg(m, "Dihapus: " + del.length + " kunci. Memuat ulang…", true);
      setTimeout(function () { location.reload(); }, 700);
    });
  }
  function initMatrix() {
    var P = window.DAPortal; if (!P) return;
    var decks = ["D0", "D1", "D2", "D3", "D4", "D5", "D6", "D7", "D8", "D9", "D10", "D11"], rows = [["CEO", "Semua", P.allowedDecks({ tier: "CEO", division: "" })]];
    P.DIVISIONS.forEach(function (dv) {
      rows.push(["Head", dv, P.allowedDecks({ tier: "Head", division: dv })]);
      rows.push(["Team Leader / Staff", dv, P.allowedDecks({ tier: "Staff", division: dv })]);
    });
    $("#role-matrix").innerHTML = '<div class="table-wrap"><table class="table"><thead><tr><th>Tingkat</th><th>Divisi</th>' + decks.map(function (d) { return "<th>" + d + "</th>"; }).join("") + "</tr></thead><tbody>" +
      rows.map(function (r) { return "<tr><td>" + esc(r[0]) + "</td><td>" + esc(r[1]) + "</td>" + decks.map(function (d) { return r[2].indexOf(d) >= 0 ? '<td aria-label="ya">✓</td>' : '<td aria-label="tidak">·</td>'; }).join("") + "</tr>"; }).join("") + "</tbody></table></div>";
    var ps = S.projects.list();
    $("#proj-matrix").innerHTML = '<div class="table-wrap"><table class="table"><thead><tr><th>Pengguna</th>' + ps.map(function (p) { return "<th>" + esc(p.code) + "</th>"; }).join("") + "</tr></thead><tbody>" +
      P.users().map(function (u) { return "<tr><td>" + esc(u.username + " (" + u.tier + ")") + "</td>" + ps.map(function (p) { return "<td>" + (u.tier === "CEO" || (u.projects || []).indexOf(p.code) >= 0 ? "✓" : "·") + "</td>"; }).join("") + "</tr>"; }).join("") + "</tbody></table></div>";
  }
  function initAkses() { initBrand(); initStore(); initMatrix(); }

  /* ---------------- mulai ---------------- */
  document.addEventListener("DOMContentLoaded", function () {
    var deck = document.body.getAttribute("data-deck");
    if (deck === "D0" && $("#dash-app")) initDash();
    else if (deck === "D1" && $("#data-app")) initData();
    else if (deck === "D2" && $("#crm-app")) initCrm();
    else if (deck === "D11" && $("#akses-app")) initAkses();
  });
})();
