/* =========================================================
   do/ing architecture — deck inti: D0 Dashboard, D1 Master data (VND), D2 CRM (LEAD, PNW), D11 Identitas & data browser.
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
    SPK: "Spesifikasi teknik", GBR: "Register gambar", MAR: "Persetujuan material (MAR)", RFI: "Request for Information (RFI)", HP: "Hold Point", EOT: "Perpanjangan waktu (EOT)",
    DOK: "Dokumen", LH: "Laporan harian", ABS: "Absensi", LM: "Laporan mingguan", LB: "Laporan bulanan", OPN: "Opname", MR: "Permintaan material",
    LPI: "Inspeksi", NCR: "NCR", CCO: "Perubahan (CCO)", BA: "Berita acara", K3: "K3 / Keselamatan (SMKK)", RPL: "Realisasi manual (RPL)",
    RFQ: "Perbandingan harga (RFQ)", PO: "Purchase order", PNR: "Penerimaan material", STK: "Stok opname material",
    INV: "Tagihan", BIL: "Tagihan proyek (BIL)", CC: "Cost Control", BYR: "Pengeluaran", BYT: "Opname tukang (BYT)", PJK: "Pajak proyek",
    KAS: "Kas kecil (KAS)", MDR: "Opname mandor (MDR)", KSB: "Kasbon (KSB)", LBR: "Lembur (LBR)",
    JU: "Jurnal umum (JU)", COA: "Daftar akun (COA)", LKSET: "Pengaturan laporan keuangan",
    KRY: "Tenaga kerja", PKJ: "Pekerja proyek", KAR: "Karyawan", ABK: "Absensi karyawan", CUTI: "Cuti", GAJI: "Penggajian",
    SRP: "Surat perusahaan", LGP: "Legalitas", ASET: "Aset", KNP: "Kontrak perusahaan", UPH: "Upah mingguan", VND: "Vendor",
    LEAD: "Lead", PNW: "Penawaran", SRT: "Surat", LGL: "Legal", MOM: "Risalah rapat (MOM)", IZN: "Perizinan (IZN)",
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
        { label: "Nama", get: function (d) { return "<strong>" + esc(d.data.nama || "") + "</strong>" + (d.data.kota ? '<br><span class="muted small">' + esc(d.data.kota) + "</span>" : ""); } },
        { label: "Jenis", get: function (d) { return esc(d.data.jenis || ""); } },
        { label: "Kontak", get: function (d) { return esc([d.data.kontak, d.data.telp].filter(Boolean).join(" · ")); } }
      ],
      summary: function (d) { return [d.data.nama || "", d.data.kota || "", d.data.jenis || ""].filter(Boolean).join(" · "); },
      fields: [
        { key: "nama", label: "Nama vendor / subkon / mandor", type: "text", required: true },
        { key: "jenis", label: "Jenis", type: "select", options: ["Supplier", "Subkon", "Mandor"], default: "Supplier", required: true, meta: true, printLabel: "JENIS" },
        { key: "kontak", label: "Nama kontak (PIC)", type: "text" },
        { key: "telp", label: "Telepon / WhatsApp", type: "text" },
        { key: "kota", label: "Kota / kabupaten", type: "text", placeholder: "mis. Jakarta Selatan, Bandung" },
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
        { label: "Calon klien", get: function (d) {
          var stale = ["Menang", "Kalah"].indexOf(d.data.tahap) < 0 ? ageDays(d.updated || d.created) : null;
          return "<strong>" + esc(d.data.nama || "") + "</strong>" + (stale != null && stale > 3 ? " " + badge("warn", "Follow-up " + stale + " hr") : "") + '<br><span class="muted small">' + esc(d.data.kebutuhan || "") + "</span>";
        } },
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
        { key: "clientId", label: "ID klien di registri", type: "text", readonly: true, show: function (d) { return !!d.data.clientId; } },
        { key: "catatan", label: "Catatan", type: "textarea" }
      ],
      actions: [
        { label: "Buat penawaran", show: function (d) { return d.data.tahap !== "Kalah"; },
          run: function (d) {
            if (["Prospek", "Survei"].indexOf(d.data.tahap) >= 0) { d.data.tahap = "Penawaran"; d.history.push({ t: S.now(), by: S.session().username, action: "Tahap → Penawaran", note: "" }); S.docs.save(d); }
            return DF.createFrom("PNW", { data: { lead: d.id, nilai: d.data.anggaran || "", lingkup: d.data.kebutuhan || "" } }, "Dari " + d.no);
          } },
        { label: "Jadikan klien", show: function (d) { return S.atLeast("Team Leader") && !d.data.clientId && d.data.tahap !== "Kalah"; },
          run: function (d) { location.href = S.base() + "perusahaan/klien/#new?lead=" + encodeURIComponent(d.id); } },
        { label: "Buka di registri klien", show: function (d) { return S.atLeast("Team Leader") && !!d.data.clientId; },
          run: function (d) { location.href = S.base() + "perusahaan/klien/#" + encodeURIComponent(d.data.clientId); } },
        { label: "Jadikan proyek (+ Klien & Draf Kontrak)", show: function (d) { return S.atLeast("Head") && !d.data.proyek && d.data.tahap !== "Kalah"; },
          run: async function (d) {
            if (!S.atLeast("Head")) { sayInfo("Hanya CEO dan Head yang bisa menjadikan lead sebagai proyek."); return; }
            var D = d.data, short = String(D.nama || "").split(/\s+/)[0].toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8) || "BARU";
            var pnws = S.docs.list({ type: "PNW", scope: "global", where: function (x) { return x.data && x.data.lead === d.id && x.status !== "dikembalikan"; } });
            var bestPnw = pnws.filter(function (x) { return x.status === "disetujui"; })[0] || pnws[0] || null;
            var dealVal = (bestPnw && +bestPnw.data.nilai) ? +bestPnw.data.nilai : (+D.anggaran || 0);
            var ok = await askConf("Buat proyek baru untuk " + D.nama + " (nilai " + rp(dealVal) + ")? Sistem sekaligus mendaftarkan klien ke registri dan menyiapkan draf Kontrak (KTR).", { title: "Konversi Lead → Proyek", okLabel: "Buat proyek & draf kontrak" });
            if (!ok) return;
            var p = S.projects.create({ short: short, name: (D.kebutuhan ? D.kebutuhan + " " : "Proyek ") + D.nama, client: D.nama, location: D.lokasi || "",
              value: dealVal, start: S.today(), stage: "Desain" });
            // 1. Otomatis daftarkan / tautkan klien di registri server
            if (window.fetch) {
              try {
                var csrf = (window.DAPortal && DAPortal.csrf) ? DAPortal.csrf() : "";
                if (!csrf) { try { csrf = sessionStorage.getItem("da_csrf") || ""; } catch (e) {} }
                if (!D.clientId) {
                  var rawK = String(D.kontak || "");
                  var emM = rawK.match(/[^\s,;]+@[^\s,;]+\.[^\s,;]+/);
                  var em = emM ? emM[0] : "";
                  var hpDigits = rawK.replace(em, "").replace(/\D+/g, "");
                  if (hpDigits.indexOf("00") === 0) hpDigits = hpDigits.slice(2);
                  if (hpDigits.indexOf("0") === 0) hpDigits = "62" + hpDigits.slice(1);
                  else if (hpDigits.indexOf("8") === 0) hpDigits = "62" + hpDigits;
                  var hp = /^\d{8,15}$/.test(hpDigits) ? hpDigits : "";
                  var cr = await fetch(S.apiUrl("clients.php"), {
                    method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
                    body: JSON.stringify({
                      action: "save", csrf: csrf,
                      client: { jenis: "Orang pribadi", nama: D.nama, hp: hp, email: em, alamat: D.lokasi || "", alamatProyek: D.lokasi || "", projects: [p.code], leadId: d.id }
                    })
                  });
                  var cj = await cr.json().catch(function () { return null; });
                  if (cj && cj.ok && cj.item && cj.item.id) D.clientId = cj.item.id;
                } else {
                  await fetch(S.apiUrl("clients.php"), {
                    method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
                    body: JSON.stringify({ action: "link", csrf: csrf, clientId: D.clientId, project: p.code, linked: true })
                  });
                }
              } catch (e) {}
            }
            // 2. Otomatis siapkan draf Kontrak (KTR) sesuai skema d3-umum.js
            try {
              S.docs.create("KTR", {
                data: {
                  tanggal: S.today(),
                  pihak1: D.nama || "",
                  pihak2: "do/ing architecture",
                  domisili: "Jakarta Selatan",
                  asumsi: true,
                  nilai: dealVal,
                  mulai: S.today(),
                  durasiMinggu: p.weeks || 24,
                  pemeliharaanHari: 90,
                  retensiPct: 5,
                  dendaPct: 0.1,
                  dendaMaksPct: 5,
                  termin: [
                    { label: "Uang Muka (DP)", pct: 25, progress: 0, syarat: "Setelah penandatanganan kontrak" },
                    { label: "Termin 1", pct: 30, progress: 40, syarat: "Progres fisik mencapai 40%" },
                    { label: "Termin 2", pct: 25, progress: 75, syarat: "Progres fisik mencapai 75%" },
                    { label: "Termin 3 (BAST-1)", pct: 15, progress: 100, syarat: "Serah terima pertama (BAST-1)" },
                    { label: "Retensi (BAST-2)", pct: 5, progress: 100, syarat: "Akhir masa pemeliharaan (BAST-2)" }
                  ]
                }
              }, { project: p.code, pattern: "KTR-{S}-{nn}", note: bestPnw ? ("Draf otomatis dari " + d.no + " & " + bestPnw.no) : ("Draf otomatis dari " + d.no) });
            } catch (e) {}
            D.proyek = p.code; D.tahap = "Menang";
            d.history.push({ t: S.now(), by: S.session().username, action: "Dijadikan proyek + klien + draf KTR", note: p.code });
            S.docs.save(d); S.audit("Lead dijadikan proyek", d.no + " → " + p.code);
            S.setCurrent(p.code);
            if (window.DAUI && DAUI.toast) DAUI.toast("Proyek " + p.code + ", registri klien & draf Kontrak siap!", "ok", { ms: 3500 });
            var go = function () { location.href = S.base() + "proyek/#edit=" + encodeURIComponent(p.code); };
            if (S.flushPending) Promise.race([S.flushPending(), new Promise(function (r) { setTimeout(r, 2500); })]).then(go, go);
            else go();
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
     D0 Dashboard perusahaan (semua proyek; ringkasan dari api/summary.php?action=company)
     Dashboard proyek aktif ada di assets/proyek-dash.js
     ===================================================== */
  function ageDays(iso) {
    if (!iso) return null;
    var a = new Date(String(iso).slice(0, 10) + "T00:00:00"), b = new Date(S.today() + "T00:00:00");
    return Math.round((b - a) / 86400000);
  }
  function ageCell(iso) {
    var n = ageDays(iso);
    if (n == null) return badge("neutral", "Belum ada");
    var t = n <= 0 ? "Hari ini" : n + " hari lalu";
    return badge(n > 3 ? "warn" : "ok", t);
  }
  function openProject(code, href) { if (!S.projects.get(code)) { DAUI.toast("Proyek tidak ada di daftar Anda.", "warn"); return; } S.setCurrent(code); S.audit("Ganti proyek aktif", code); location.href = href || "../proyek/dashboard/"; }

  function renderCompanyFocus(ps, t) {
    var el = $("#dash-focus"); if (!el) return;
    var s = S.session() || {}, isCEO = S.atLeast("CEO"), roleTag = (s.tier || "") + (s.division ? " · " + s.division : "");
    var items = [];
    var pendProjs = (ps || []).filter(function (p) { return p.pending > 0; });
    if (t && t.pending > 0) {
      var firstP = pendProjs[0];
      items.push({ tone: "warn", title: t.pending + " dokumen menunggu persetujuan lintas proyek", sub: pendProjs.slice(0, 3).map(function (p) { return p.code + " (" + p.pending + ")"; }).join(" · "), proj: firstP ? firstP.code : "", href: "../proyek/dashboard/#pd-approval-list", cta: firstP ? "Buka " + firstP.code : "Tinjau" });
    }
    if (t && t.overdue > 0) {
      items.push({ tone: "bad", title: "Piutang termin jatuh tempo: " + rp(t.overdue), sub: "Total piutang berjalan " + rp(t.outstanding || t.overdue) + " — cek penagihan ke klien.", href: "../perusahaan/finance/", cta: "Cek finance" });
    }
    var stale = (ps || []).filter(function (p) { var d = ageDays(p.lastReport); return p.status !== "arsip" && d != null && d > 3; });
    if (stale.length) {
      items.push({ tone: "warn", title: stale.length + " proyek belum ada Laporan Harian > 3 hari", sub: stale.slice(0, 4).map(function (p) { return p.code + " (" + ageDays(p.lastReport) + " hr lalu)"; }).join(" · "), proj: stale[0].code, href: "../konstruksi/lapangan/", cta: "Buka " + stale[0].code });
    }
    var holdProjs = (ps || []).filter(function (p) { return p.holdActive > 0 || p.rfiOpen > 0; });
    if (holdProjs.length) {
      items.push({ tone: "bad", title: holdProjs.length + " proyek memiliki Hold Point aktif / RFI terbuka", sub: holdProjs.slice(0, 4).map(function (p) { return p.code + " (" + (p.holdActive ? p.holdActive + " hold" : "") + (p.holdActive && p.rfiOpen ? ", " : "") + (p.rfiOpen ? p.rfiOpen + " RFI" : "") + ")"; }).join(" · "), proj: holdProjs[0].code, href: "../proyek/dashboard/", cta: "Periksa " + holdProjs[0].code });
    }
    var pendingAcct = $("#approval-list") ? $("#approval-list").children.length : 0;
    if (isCEO && pendingAcct > 0) {
      items.push({ tone: "warn", title: pendingAcct + " akun baru menunggu persetujuan CEO", sub: "Tinjau dan aktifkan akun tim di bawah halaman ini.", href: "#dash-appr-panel", cta: "Tinjau akun" });
    }
    // Pintasan aksi sesuai peran
    var curCode = (S.current && !(S.companyMode && S.companyMode())) ? S.current() : "";
    var acts = [];
    if (curCode) acts.push('<a class="btn btn--sm btn--primary" href="../proyek/dashboard/">Proyek aktif (' + esc(curCode) + ")</a>");
    if (isCEO || s.division === "Konstruksi") acts.push('<a class="btn btn--sm" href="../konstruksi/lapangan/">Input lapangan</a>');
    if (isCEO || s.division === "Administrasi") acts.push('<a class="btn btn--sm" href="../crm/#LEAD:new">+ Lead baru</a>');
    if (isCEO || s.division === "Finance") acts.push('<a class="btn btn--sm" href="../perusahaan/finance/">Finance kantor</a>');
    if (!acts.length) acts.push('<a class="btn btn--sm btn--primary" href="../proyek/">Daftar proyek</a>');

    el.hidden = false;
    el.innerHTML =
      '<div class="panel__head"><div><p class="core-eyebrow">Fokus hari ini · ' + esc(roleTag) + '</p><h2>' + (items.length ? items.length + " prioritas lintas proyek" : "Semua proyek terkendali hari ini") + '</h2></div><span class="btn-row">' + acts.slice(0, 3).join("") + "</span></div>" +
      (items.length
        ? '<ul class="core-focus__list">' + items.slice(0, 5).map(function (it) {
            var btn = it.proj
              ? '<button type="button" class="btn btn--sm" data-open="' + esc(it.proj) + '"' + (it.href ? ' data-href="' + esc(it.href) + '"' : "") + ">" + esc(it.cta) + "</button>"
              : '<a class="btn btn--sm" href="' + esc(it.href) + '">' + esc(it.cta) + "</a>";
            return '<li class="core-focus__item"><span class="core-dot core-dot--' + it.tone + '" aria-hidden="true"></span><div class="core-focus__body"><strong>' + esc(it.title) + '</strong><span class="muted small">' + esc(it.sub) + "</span></div>" + btn + "</li>";
          }).join("") + "</ul>"
        : '<p class="muted small" style="margin:4px 0 0">Tidak ada persetujuan tertunda, laporan lapangan terlambat, atau piutang jatuh tempo.</p>');
  }

  function renderCompany(res) {
    var ps = res.projects || [], t = res.totals || {};
    var has = function (k) { return ps.some(function (p) { return p[k] != null; }); };
    var hasBill = has("billed"), hasCost = has("cost"), hasOver = has("outstanding") || has("overdue");
    var active = ps.filter(function (p) { return p.status !== "arsip"; }).length;
    var kpi = [["Proyek berjalan", String(active), "dari " + ps.length + " proyek yang bisa Anda akses"], ["Total nilai kontrak", rp(t.value), "gabungan semua proyek"]];
    if (hasOver) kpi.push(["Piutang berjalan", t.outstanding != null ? rp(t.outstanding) : "—", t.overdue != null ? "jatuh tempo: " + rp(t.overdue) : "tagihan belum dibayar"]);
    kpi.push(["Perlu persetujuan", String(t.pending || 0), "dokumen menunggu di semua proyek"]);
    $("#dash-kpi").innerHTML = kpi.map(function (k) { return '<div class="panel kpi"><span class="label">' + esc(k[0]) + '</span><span class="value">' + esc(k[1]) + '</span><span class="muted small">' + esc(k[2]) + "</span></div>"; }).join("");
    renderCompanyFocus(ps, t);

    var cur = S.current();
    var head = ["Proyek", "Tahap", "Progres"].concat(hasBill ? ["Ditagih / dibayar"] : [], hasCost ? ["Biaya"] : [], ["Tunggu", "Catatan", "Laporan harian"]);
    var rows = ps.map(function (p) {
      var prog = p.progress == null ? "—" : '<span class="bar__track" style="display:inline-block;width:70px;vertical-align:middle"><span class="bar__fill bar__fill--actual" style="width:' + Math.max(0, Math.min(100, +p.progress)) + '%;display:block"></span></span> ' + esc(F.pct(+p.progress, 1));
      var fl = [];
      if (p.rfiOpen) fl.push(badge("warn", p.rfiOpen + " RFI"));
      if (p.holdActive) fl.push(badge("bad", p.holdActive + " hold"));
      if (p.permits && p.permits.total) fl.push(badge(p.permits.done >= p.permits.total ? "ok" : "neutral", "Izin " + p.permits.done + "/" + p.permits.total));
      return '<tr><td class="dpf-cards__head"><button type="button" class="btn btn--sm" data-open="' + esc(p.code) + '"><strong>' + esc(p.code) + "</strong></button> " + (p.code === cur ? badge("ok", "aktif") : "") +
        "<br>" + esc(p.name) + '<br><span class="muted small">' + esc(p.location || "") + '</span></td><td data-label="Tahap" class="dpf-empty-label">' + badge("info", p.stage || "—") + '</td><td data-label="Progres">' + prog + "</td>" +
        (hasBill ? '<td class="num" data-label="Ditagih / dibayar">' + (p.billed == null ? "—" : esc(rp(p.billed)) + '<br><span class="muted small">' + esc(rp(p.paid)) + " dibayar</span>") + "</td>" : "") +
        (hasCost ? '<td class="num" data-label="Biaya">' + (p.cost == null ? "—" : esc(rp(p.cost))) + "</td>" : "") +
        '<td class="num' + (p.pending ? "" : " dpf-empty") + '" data-label="Tunggu">' + (p.pending ? badge("warn", String(p.pending)) : "0") + '</td><td data-label="Catatan"' + (fl.length ? "" : ' class="dpf-empty"') + ">" + (fl.join(" ") || '<span class="muted small">—</span>') + '</td><td data-label="Laporan harian">' + ageCell(p.lastReport) + "</td></tr>";
    }).join("");
    $("#dash-portfolio").innerHTML = ps.length ? '<div class="table-wrap dpf-wrap"><table class="table dpf-cards"><thead><tr>' + head.map(function (h) { return "<th>" + esc(h) + "</th>"; }).join("") + "</tr></thead><tbody>" + rows + "</tbody></table></div>" +
      '<p class="muted small">Pilih kode proyek untuk membuka dashboard proyek tersebut. Laporan harian lebih dari 3 hari ditandai kuning.</p>' : '<p class="muted">Belum ada proyek.</p>';
  }
  function renderFallback(why) {
    var s = S.session(), list = S.projects.list().filter(function (x) { return projAllowed(x, s); }), cur = S.current();
    renderCompanyFocus([], {});
    $("#dash-kpi").innerHTML = "";
    $("#dash-portfolio").innerHTML = '<p class="muted small">' + esc(why) + " Menampilkan data dasar dari browser ini.</p>" +
      '<div class="table-wrap"><table class="table"><thead><tr><th>Proyek</th><th>Tahap</th><th class="num">Nilai kontrak</th></tr></thead><tbody>' + list.map(function (x) {
        return '<tr><td><button type="button" class="btn btn--sm" data-open="' + esc(x.code) + '"><strong>' + esc(x.code) + "</strong></button> " + (x.code === cur ? badge("ok", "aktif") : "") + "<br>" + esc(x.name) + "</td><td>" + badge("info", x.stage || "—") + '</td><td class="num">' + esc(rp(nilaiOf(x).value)) + "</td></tr>";
      }).join("") + "</tbody></table></div>";
  }
  function projAllowed(p, s) {
    if (S.atLeast("CEO")) return true;
    var u = (S.load("da_users", []) || []).filter(function (x) { return x.username === s.username; })[0] || {};
    return !u.projects || !u.projects.length || u.projects.indexOf(p.code) >= 0 || p.createdBy === s.username || p.code === S.current();
  }
  function nilaiOf(p) {
    var arr = (S.load("da_docs:" + p.code, []) || []).filter(function (d) { return d.type === "KTR"; });
    var k = arr.filter(function (d) { return d.status === "disetujui"; })[0] || arr[0] || null;
    return { value: k && +k.data.nilai ? +k.data.nilai : (+p.value || 0), ktr: k };
  }
  function syncApprovalEmpty() {
    var ul = $("#approval-list"), e = $("#dash-appr-empty"), pn = $("#dash-appr-panel"); if (!ul) return;
    var s = S.session(); if (pn) pn.hidden = !(s && S.atLeast("CEO"));
    if (e) e.hidden = ul.children.length > 0;
    var c = $("#approval-count"); if (c) { var n = ul.children.length; c.textContent = n + " item"; c.className = "badge badge--" + (n ? "warn" : "ok"); }
  }
  function loadCompany() {
    $("#dash-portfolio").innerHTML = '<p class="muted">Memuat ringkasan proyek…</p>';
    fetch(S.apiUrl("summary.php?action=company&_=" + Date.now()), { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }).then(function (j) {
      if (!j || j.ok !== true) throw new Error("respons tidak valid");
      renderCompany(j);
    }).catch(function () { renderFallback("Ringkasan lintas proyek belum tersedia dari server."); });
  }
  function initDash() {
    $("#dash-app").addEventListener("click", function (e) {
      var b = e.target.closest("[data-open]"); if (b) openProject(b.getAttribute("data-open"), b.getAttribute("data-href"));
    });
    var ul = $("#approval-list");
    if (ul && window.MutationObserver) new MutationObserver(syncApprovalEmpty).observe(ul, { childList: true });
    S.ready().then(function () { syncApprovalEmpty(); loadCompany(); var lastSync = 0; S.on("sync", function (st) { var now = Date.now(); if ((st && st.state && st.state !== "synced") || now - lastSync < 60000) return; lastSync = now; loadCompany(); }); });
  }

  /* =====================================================
     D1 Master data
     ===================================================== */
  function renderData() {
    var v = S.docs.list({ type: "VND" }), by = {};
    v.forEach(function (d) { by[d.data.jenis] = (by[d.data.jenis] || 0) + 1; });
    $("#vnd-kpi").innerHTML = [["Total entri", v.length], ["Supplier", by.Supplier || 0], ["Subkon", by.Subkon || 0], ["Mandor", by.Mandor || 0]].map(function (k) {
      return '<div class="panel kpi"><span class="label">' + esc(k[0]) + '</span><span class="value">' + k[1] + "</span></div>"; }).join("");
    /* Master data = pool data terpusat; tidak bergantung pada proyek aktif. */
    var B = S.base(), num = function (n) { return S.fmt && S.fmt.num ? S.fmt.num(n) : String(n); };
    var ah = function (k) { var i = S.masterAhspInfo ? S.masterAhspInfo(k) : null; return i ? i.count || 0 : 0; };
    var nH = S.hargaCount ? S.hargaCount(S.masterHarga()) : 0, nK = (S.masterHargaIndex ? S.masterHargaIndex() : []).length;
    var nU = (S.proposals ? S.proposals() : []).filter(function (p) { return p.status === "pending"; }).length;
    var nSp = (S.lib && Array.isArray(S.lib("spek:material")) ? S.lib("spek:material").length : 70);
    var L = [
      [B + "data/ahsp/", "AHSP master", num(ah("PUPR")) + " PUPR Cipta Karya · " + num(ah("DKI")) + " Jakarta · " + num(ah("DOING")) + " RAP do/ing"],
      [B + "data/harga/", "Harga bahan, upah & sewa", num(nH) + " baris harga Jakarta (JKT, bawaan) · " + num(nK) + " kota lain" + (nU ? " · " + num(nU) + " usulan menunggu" : "")],
      [B + "data/dhsp/", "DHSP master", "Harga satuan pekerjaan dari AHSP master dan harga kota"],
      [B + "data/spesifikasi/", "Spesifikasi material (Kelas A–D)", num(nSp) + " referensi material, merek A–D, standar SNI & RKS"]
    ];
    $("#vnd-links").innerHTML = L.map(function (l) {
      return '<a class="tile" href="' + esc(l[0]) + '"><strong>' + esc(l[1]) + "</strong><span>" + esc(l[2]) + "</span></a>";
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
          var stale = ["Menang", "Kalah"].indexOf(t) < 0 ? ageDays(d.updated || d.created) : null;
          return '<div class="lead-card"><a href="#LEAD:' + esc(d.id) + '"><strong>' + esc(d.data.nama) + "</strong></a>" +
            (stale != null && stale > 3 ? " " + badge("warn", "Follow-up " + stale + " hr") : "") +
            '<span class="muted small">' + esc([d.data.kebutuhan, d.data.lokasi].filter(Boolean).join(" · ")) + "</span>" +
            (d.data.anggaran ? "<span>" + esc(rp(d.data.anggaran)) + "</span>" : "") +
            '<select class="crm-move" data-move="' + esc(d.id) + '" aria-label="Pindahkan tahap ' + esc(d.data.nama) + '">' + TAHAP.map(function (x) { return "<option" + (x === t ? " selected" : "") + ">" + x + "</option>"; }).join("") + "</select></div>";
        }).join("") || '<p class="muted small">Kosong</p>') + "</div>";
    }).join("");
    var info = $("#crm-filter-info");
    info.innerHTML = crmFilter ? 'Daftar disaring: <strong>' + esc(crmFilter) + '</strong> <button type="button" class="btn btn--sm" id="crm-clear">Tampilkan semua</button>' : leads.length + " lead";
    applyCrmFilter();
  }
  var WEB_LEAD_STATUS = ["Baru", "Prospek", "Dihubungi", "Survei", "Penawaran", "Negosiasi", "Menang", "Kalah", "Arsip"];
  function webLeadBadge(st, daysLeft) {
    var s = String(st || "Baru").toLowerCase();
    if (s === "dihapus") {
      var dl = Number(daysLeft) || 7;
      return badge("bad", "Dihapus · hilang dlm " + dl + " hr");
    }
    var tone = s === "menang" || s === "masuk_pipeline" || s === "selesai" ? "ok"
      : s === "prospek" || s === "dihubungi" || s === "survei" || s === "penawaran" || s === "negosiasi" ? "info"
      : s === "kalah" || s === "ditolak" || s === "arsip" || s === "spam" ? "bad"
      : "warn";
    return badge(tone, st || "Baru");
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
        var isDel = function (x) { return !!(x.deleted_at || String(x.status || "").toLowerCase() === "dihapus"); };
        var activeCount = webLeads.filter(function (x) { return !isDel(x); }).length;
        var delCount = webLeads.length - activeCount;
        var baru = webLeads.filter(function (x) { return !isDel(x) && (!x.status || String(x.status).toLowerCase() === "baru"); }).length;
        var h = '<div class="panel__head"><h2 id="h-webleads">Lead Website Masuk ' +
          badge(baru ? "warn" : "neutral", activeCount ? (baru + " baru / " + activeCount) : "0") +
          (delCount ? " " + badge("bad", delCount + " dihapus (retensi 7 hr)") : "") + '</h2>' +
          '<button type="button" class="btn btn--sm" data-wl-act="refresh">Muat ulang</button></div>';
        if (delCount && !stateMsg) {
          h += '<p class="muted small">Lead yang dihapus dari CRM tetap tercatat di daftar ini selama 7 hari sebelum terhapus permanen secara otomatis.</p>';
        }
        if (stateMsg) h += '<p class="muted small">' + esc(stateMsg) + "</p>";
        else if (!webLeads.length) h += '<p class="muted small">Belum ada kiriman formulir brief dari situs publik.</p>';
        else {
          h += '<div class="table-wrap"><table class="table"><thead><tr><th>Tanggal</th><th>Calon klien</th><th>Kontak</th><th>Lingkup / lokasi</th><th>Pesan</th><th>Status</th><th>Aksi</th></tr></thead><tbody>' +
            webLeads.map(function (it) {
              var deleted = isDel(it);
              var st = deleted ? "Dihapus" : String(it.status || "Baru");
              var opts = WEB_LEAD_STATUS.indexOf(st) >= 0 ? WEB_LEAD_STATUS : [st].concat(WEB_LEAD_STATUS);
              var kontakStr = [it.email, it.kontak || it.telepon || it.phone || it.whatsapp].filter(Boolean).join(" · ");
              var lingkupStr = [it.kebutuhan || it.layanan || it.service, it.kota || it.lokasi || it.location, it.anggaran ? (isNaN(+it.anggaran) ? it.anggaran : rp(it.anggaran)) : ""].filter(Boolean).join(" · ");
              var pesanStr = String(it.deskripsi || it.pesan || it.message || it.catatan || "—");
              var sumberStr = it.sumber || it.source || it.utm_source || "";
              var aksiHtml = deleted
                ? '<button type="button" class="btn btn--sm" data-wl-act="restore" data-id="' + esc(it.id) + '">Pulihkan</button>'
                : '<select class="btn btn--sm" data-wl-status="' + esc(it.id) + '" aria-label="Status lead website ' + esc(it.nama || it.name || "") + '">' +
                    opts.map(function (o) { return '<option value="' + esc(o) + '"' + (o === st ? " selected" : "") + ">" + esc(o) + "</option>"; }).join("") +
                  '</select> ' +
                  '<button type="button" class="btn btn--sm" data-wl-act="tolead" data-id="' + esc(it.id) + '">Salin ke LEAD</button> ' +
                  '<button type="button" class="btn btn--sm btn--danger" data-wl-act="delete" data-id="' + esc(it.id) + '">Hapus</button>';
              return '<tr data-wl-id="' + esc(it.id) + '"' + (deleted ? ' style="opacity:.68"' : "") + ">" +
                "<td>" + esc(F.dateShort(String(it.created_at || it.createdAt || it.date || "").slice(0, 10)) || "—") + "</td>" +
                "<td><strong>" + esc(it.nama || it.name || "—") + "</strong>" + (sumberStr ? '<br><span class="muted small">' + esc(sumberStr) + "</span>" : "") + "</td>" +
                "<td>" + esc(kontakStr || "—") + "</td>" +
                "<td>" + esc(lingkupStr || "—") + "</td>" +
                '<td class="small">' + esc(pesanStr.slice(0, 140)) + "</td>" +
                "<td>" + webLeadBadge(st, it.daysLeft) + "</td>" +
                '<td class="nowrap">' + aksiHtml + "</td></tr>";
            }).join("") + "</tbody></table></div>";
        }
        webBox.innerHTML = h;
      }
      async function loadWebLeads() {
        if (!webBox) return;
        renderWebLeads("Memuat lead website…");
        try {
          var lUrl = leadsUrl();
          var res = await fetch(lUrl + (lUrl.indexOf("?") >= 0 ? "&" : "?") + "_=" + Date.now(), { method: "GET", credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } });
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
      async function postWebLeadAction(payload, okMsg) {
        try {
          var tok = csrfToken();
          payload.csrf = tok;
          var res = await fetch(leadsUrl(), {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json", Accept: "application/json", "X-CSRF-Token": tok },
            body: JSON.stringify(payload)
          });
          var data = await res.json();
          if (!res.ok || (data && data.ok === false)) throw new Error((data && data.message) || ("HTTP " + res.status));
          if (data && data.lead) {
            for (var i = 0; i < webLeads.length; i++) {
              if (String(webLeads[i].id) === String(data.lead.id)) { webLeads[i] = data.lead; break; }
            }
          }
          renderWebLeads("");
          if (payload.action === "delete" && S.sync) {
            try { await S.sync(); } catch (e) {}
          }
          if (window.DAUI && DAUI.toast) DAUI.toast((data && data.message) || okMsg, "ok");
        } catch (err) {
          sayInfo("Gagal memperbarui lead: " + (err && err.message ? err.message : "kesalahan server"));
          renderWebLeads("");
        }
      }
      function markWebLeadStatus(id, status) {
        return postWebLeadAction({ action: "mark_status", id: id, status: status }, "Status lead website diperbarui: " + status);
      }
      if (webBox) {
        loadWebLeads();
        var wlSyncTimer = null;
        S.on("docs", function () {
          clearTimeout(wlSyncTimer);
          wlSyncTimer = setTimeout(loadWebLeads, 250);
        });
        webBox.addEventListener("click", async function (e) {
          var b = e.target.closest("[data-wl-act]"); if (!b) return;
          var act = b.getAttribute("data-wl-act");
          if (act === "refresh") { loadWebLeads(); return; }
          var id = b.getAttribute("data-id");
          if (act === "delete") {
            var okDel = await askConf("Hapus lead ini dari CRM? Lead akan tetap tampil di Lead Website Masuk selama 7 hari sebelum terhapus permanen.", { title: "Hapus Lead (Retensi 7 Hari)", okLabel: "Hapus", danger: true });
            if (!okDel) return;
            await postWebLeadAction({ action: "delete", id: id }, "Lead dihapus (retensi 7 hari).");
            return;
          }
          if (act === "restore") {
            await postWebLeadAction({ action: "restore", id: id }, "Lead dipulihkan.");
            return;
          }
          if (act === "tolead") {
            var it = webLeads.filter(function (x) { return String(x.id) === String(id); })[0];
            if (!it || !DF) return;
            var kontak = [it.email, it.kontak || it.telepon || it.phone || it.whatsapp].filter(Boolean).join(" / ");
            var href = DF.createFrom("LEAD", { data: {
              leadId: it.id || "",
              nama: it.nama || it.name || "",
              kontak: kontak,
              sumber: SUMBER[0],
              tahap: "Prospek",
              kebutuhan: it.kebutuhan || it.layanan || it.service || "",
              lokasi: it.kota || it.lokasi || it.location || "",
              anggaran: +it.anggaran || "",
              catatan: [it.deskripsi || it.pesan || it.message || it.catatan || "", it.id ? "Ref. Lead Website #" + it.id : ""].filter(Boolean).join("\n")
            } }, "Dari Lead Website");
            markWebLeadStatus(id, "Prospek");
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
      if (!$("#idb-val") || !$("#idb-sub")) return;   // halaman sudah dirender ulang
      $("#idb-val").textContent = st ? st.count + " file" : "—";
      $("#idb-sub").textContent = st ? F.bytes(st.size) : "IndexedDB tidak terbaca (mungkin terkunci tab lain)";
    });
  }
  function initStore() {
    var m = $("#bk-msg"), isCEO = S.atLeast("CEO");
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
