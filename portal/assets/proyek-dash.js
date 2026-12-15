/* Dashboard proyek (D0, proyek/dashboard/) — ringkasan proyek aktif dari data di browser.
   Memuat plus-biaya.js & plus-teknik.js agar DAPlus / DAHold tersedia (biaya vs RAP, hold point). */
(function () {
  "use strict";
  var S = window.DAStore; if (!S || !document.getElementById("pd-app")) return;
  var F = S.fmt, esc = F.esc, DF = window.DAForms;
  function $(s, r) { return (r || document).querySelector(s); }
  function badge(kind, text) { return '<span class="badge badge--' + kind + '">' + esc(text) + "</span>"; }
  function statusBadge(st) { var s = S.STATUS[st] || ["neutral", st]; return badge(s[0], s[1]); }
  function rp(n) { return F.rp(n || 0); }
  function num(x) { x = +x; return isNaN(x) ? 0 : x; }
  function typeName(t) { return (DF && DF.schema && DF.schema(t) && DF.schema(t).title) || t; }
  function addDays(iso, n) { var d = new Date(iso + "T00:00:00"); d.setDate(d.getDate() + n); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  function signed(x) { return (x > 0 ? "+" : x < 0 ? "−" : "") + F.pct(Math.abs(x), 2); }
  function live(d) { return d.status !== "dikembalikan" && d.status !== "ditolak"; }

  function kontrak() {
    var arr = S.docs.list({ type: "KTR" });
    var k = arr.filter(function (d) { return d.status === "disetujui"; })[0] || arr[0] || null;
    return { doc: k, value: k && +k.data.nilai ? +k.data.nilai : 0 };
  }
  function termin() {   // tagihan disetujui (INV + BIL): ditagih vs dibayar
    var billed = 0, paid = 0, n = 0;
    S.docs.list({ type: "INV", where: function (d) { return d.status === "disetujui"; } }).forEach(function (d) {
      var x = d.data, nil = num(x.nilai), tag = num(x.tagihan) || nil + Math.round(nil * num(x.ppnPct) / 100), net = tag - Math.round(nil * num(x.pphPct) / 100);
      billed += net; n++;   // neto (setelah PPh), sama dengan rollup summary.php
      paid += x.statusBayar === "Lunas" ? net : x.statusBayar === "Sebagian" ? Math.min(net, num(x.diterima)) : 0;
    });
    S.docs.list({ type: "BIL", where: function (d) { return d.status === "disetujui"; } }).forEach(function (d) {
      var x = d.data, net = num(x.neto) || num(x.tagihan); billed += net; n++;
      paid += x.statusBayar === "Lunas" ? net : x.statusBayar === "Sebagian" ? Math.min(net, num(x.diterima)) : 0;
    });
    return { billed: billed, paid: paid, n: n };
  }

  function render() {
    var s = S.session(), p = S.project(), today = S.today();
    if (!p) { $("#pd-card").innerHTML = '<p class="muted">Belum ada proyek. <a href="../">Tambah proyek</a>.</p>'; return; }
    var kt = kontrak(), value = kt.value || +p.value || 0, weeks = p.weeks || (S.data("weeks") || []).length || 0;
    var w = DACalc.weekOf(today), end = p.start ? addDays(p.start, weeks * 7 - 1) : "";
    var hasRab = DACalc.rabTotal() > 0, plan = 0, real = 0;
    if (hasRab) { plan = DACalc.planCumAt(today); real = DACalc.realisasi({}).total; }
    var dev = real - plan, spi = plan > 0 ? real / plan : null;
    var devBadge = !hasRab ? badge("neutral", "Belum ada RAB") : dev >= 0 ? badge("ok", signed(dev) + " · " + (dev > 0.005 ? "Lebih cepat" : "Sesuai rencana")) : dev > -5 ? badge("warn", signed(dev) + " · Terlambat") : badge("bad", signed(dev) + " · Terlambat berat");
    var spiBadge = spi == null ? badge("neutral", "—") : badge(spi >= 1 ? "ok" : spi >= 0.9 ? "warn" : "bad", F.num(spi, 2));
    var wk = !p.start ? "—" : w === 0 ? "Belum mulai" : w > weeks ? "Lewat jadwal (" + weeks + " mgg)" : "Minggu ke-" + w + " / " + weeks;
    var pending = S.docs.pending();
    var tm = termin();
    var rfiOpen = S.docs.list({ type: "RFI", where: function (d) { return live(d) && !d.data.jawaban; } }).length;
    var holds = window.DAHold && DAHold.active ? DAHold.active().length : 0;
    var izn = S.docs.list({ type: "IZN", where: live }), iznDone = izn.filter(function (d) { return d.status === "disetujui" || /terbit|selesai|disetujui/i.test(String(d.data.status || "")); }).length;
    var cost = null, rap = null, btlVal = 0;
    if (window.DAPlus) {
      try {
        var rl = DAPlus.rapl ? DAPlus.rapl(today) : null;
        cost = rl ? rl.total : DAPlus.actualCost(today).total;
        var bc = DAPlus.btlCalc ? DAPlus.btlCalc() : null;
        rap = bc && bc.rapTotal > 0 ? bc.rapTotal : DAPlus.rapDirect().rap;
        btlVal = bc ? num(bc.btl) : 0;
      } catch (e) { cost = null; }
    }
    var canDeck = function (dk) {
      if (!dk || !window.DAPortal || !DAPortal.allowedDecks) return true;
      try { return DAPortal.allowedDecks(s).indexOf(dk) >= 0; } catch (e) { return true; }
    };
    /* Earned Value Management (EVM): BAC = RAP Total (+BTL, cadangan Nilai Kontrak), EV = BAC × Realisasi %, CPI = EV / RAPL, EAC = BAC / CPI */
    var bac = (rap && rap > 0) ? rap : value;
    var ev = hasRab && bac > 0 ? bac * (real / 100) : 0;
    var cpi = (cost != null && cost > 0 && ev > 0) ? (ev / cost) : null;
    var eac = (cpi != null && cpi > 0 && bac > 0) ? Math.round(bac / cpi) : null;
    var vac = (eac != null && bac > 0) ? (bac - eac) : null;
    var cpiBadge = cpi == null ? badge("neutral", "—") : badge(cpi >= 1 ? "ok" : cpi >= 0.9 ? "warn" : "bad", F.num(cpi, 2));

    var termTotal = DACalc.termin();
    var tr = termTotal.length ? '<details class="pd-termin"><summary>Termin pembayaran kontrak (' + termTotal.length + ")</summary><ul class=\"list\">" + termTotal.map(function (t) {
      return "<li><span>" + esc(t.no + ". " + (t.label || "")) + '</span><span class="num">' + esc(F.pct(t.pct, 0) + " · " + rp(t.value)) + "</span></li>"; }).join("") + "</ul></details>" : "";
    $("#pd-card").innerHTML = '<article class="panel project-card">' +
      '<p class="code">' + esc([p.code, p.scope, p.type].filter(Boolean).join(" · ")) + "</p><h2>" + esc(p.name) + "</h2>" +
      '<p class="muted small">' + esc([p.location, p.area ? F.num(p.area, 2) + " m²" : "", p.work].filter(Boolean).join(" · ")) + "</p>" +
      '<div class="meta-row"><span>Tahap</span>' + badge("info", p.stage || "—") + '<span class="muted small">Klien: ' + esc(p.client || "—") + "</span></div>" +
      '<div class="meta-row"><span>Nilai kontrak</span><strong>' + esc(rp(value)) + '</strong><span class="muted small">' + (kt.doc ? "kontrak " + esc(kt.doc.no) : "belum ada dokumen kontrak") + "</span></div>" +
      '<div class="meta-row"><span>Jadwal</span><strong>' + esc(wk) + '</strong><span class="muted small">' + (p.start ? esc(F.date(p.start) + " – " + F.date(end)) : "tanggal mulai belum diisi") + "</span></div>" +
      (hasRab ? '<div class="bars" aria-label="Progres ' + esc(p.name) + '">' +
        '<div class="bar"><span>Rencana</span><span class="bar__track"><span class="bar__fill" style="width:' + Math.min(100, plan) + '%;display:block"></span></span><span class="num">' + esc(F.pct(plan, 2)) + "</span></div>" +
        '<div class="bar"><span>Realisasi</span><span class="bar__track"><span class="bar__fill bar__fill--actual" style="width:' + Math.min(100, real) + '%;display:block"></span></span><span class="num">' + esc(F.pct(real, 2)) + "</span></div></div>" +
        '<div class="meta-row"><span>Deviasi Kurva S</span>' + devBadge + "<span>Ketepatan Jadwal (SPI)</span>" + spiBadge + "<span>Efisiensi Biaya (CPI)</span>" + cpiBadge + "</div>"
        : '<p class="muted small">Rencana dan realisasi muncul setelah RAB dan jadwal diisi di <a href="' + esc(S.href("RAB") || "#") + '">Perencanaan</a>.</p>') +
      tr + '<p class="btn-row" style="margin-top:12px"><a class="btn btn--sm" href="../">Data proyek</a><a class="btn btn--sm btn--ghost" href="../klien/">Portal klien</a></p></article>';

    var costPct = cost != null && rap > 0 ? cost / rap * 100 : null;
    var lhCnt = S.docs.list({ type: "LH" }).length;
    var kpi = [
      ["Ketepatan Jadwal (SPI)", hasRab ? F.pct(real, 1) + " / " + F.pct(plan, 1) : "—", hasRab ? "SPI " + (spi != null ? F.num(spi, 2) : "—") + " · realisasi dibanding rencana" : "Isi RAB & jadwal dulu"],
      ["Termin Ditagih / Dibayar", tm.n ? rp(tm.billed) : "—", tm.n ? rp(tm.paid) + " sudah dibayar · " + tm.n + " tagihan disetujui" : "Belum ada tagihan disetujui"],
      ["Realisasi Biaya (RAPL)", cost != null ? rp(cost) : "—", cost == null ? "Modul biaya tidak termuat" : rap > 0 ? F.pct(costPct, 1) + " dari RAP " + rp(rap) + (btlVal ? " (+BTL)" : "") : "RAP belum diisi"],
      ["Efisiensi Biaya (CPI) & Perkiraan Akhir", cpi != null ? "CPI " + F.num(cpi, 2) : "—", eac != null ? "Perkiraan biaya akhir " + rp(eac) + " (" + (vac >= 0 ? "hemat " + rp(vac) : "melebihi " + rp(-vac)) + ")" : "Butuh realisasi LH & biaya aktual"],
      ["Perlu Tindakan Saya", String(pending.length), pending.length ? "Dokumen menunggu persetujuan Anda" : "Tidak ada antrean"],
      ["Pertanyaan Teknis (RFI)", String(rfiOpen), rfiOpen ? "Menunggu jawaban teknis" : "Semua terjawab"],
      ["Penahan Mutu (Hold Point)", String(holds), holds ? "Item pekerjaan masih ditahan" : "Tidak ada penahan"],
      ["Laporan Harian & Perizinan", lhCnt + " LH", izn.length ? "Perizinan selesai: " + iznDone + "/" + izn.length + " izin" : "Belum ada catatan perizinan"]
    ];
    $("#pd-kpi").innerHTML = kpi.map(function (k) { return '<div class="panel kpi"><span class="label">' + esc(k[0]) + '</span><span class="value">' + esc(k[1]) + '</span><span class="muted small">' + esc(k[2]) + "</span></div>"; }).join("");

    var L = [
      ["Perencanaan", "../../perencanaan/", "RAB, RAP, jadwal, spesifikasi", "D3"],
      ["Konstruksi", "../../konstruksi/", "Laporan harian, opname, mutu", "D4"],
      ["Pengadaan", "../../pengadaan/", "PO, penerimaan barang, stok", "D5"],
      ["Finance", "../../finance/", "Tagihan, Scan Nota, Pengeluaran, Jurnal & Cost Control", "D6"],
      ["HR Proyek", "../../hr/", "Pekerja, mandor borongan, upah", "D7"],
      ["Administrasi", "../../administrasi/", "Surat, legal, rapat, perizinan", "D8"],
      ["Serah terima", "../../serah-terima/", "BAST, punch list, garansi", "D9"],
      ["Portal klien", "../klien/", "Tautan pantau & WhatsApp klien", "D0"]
    ].filter(function (l) { return canDeck(l[3]); });
    $("#pd-links").innerHTML = L.map(function (l) { return '<a class="tile" href="' + esc(l[1]) + '"><strong>' + esc(l[0]) + "</strong><span>" + esc(l[2]) + "</span></a>"; }).join("");

    var quickAll = [
      ["LH", "Buat laporan harian", "D4"],
      ["MR", "Buat permintaan material", "D4"],
      ["LPI", "Buat inspeksi", "D4", "Team Leader"],
      ["NCR", "Buat temuan mutu (NCR)", "D4"],
      ["OPN", "Buat opname", "D4", "Team Leader"],
      ["ABS", "Buat absensi", "D4"],
      ["BYR", "Catat pengeluaran", "D6"],
      ["INV", "Buat tagihan termin", "D6"]
    ];
    $("#pd-quick").innerHTML = quickAll
      .filter(function (q) { return canDeck(q[2]) && (!q[3] || S.atLeast(q[3])) && S.href(q[0]); })
      .slice(0, 6)
      .map(function (q) { return '<a class="btn btn--sm" href="' + esc(S.href(q[0]) + ":new") + '">' + esc(q[1]) + "</a>"; }).join("");

    var ul = $("#pd-approval-list");
    ul.innerHTML = pending.length ? pending.map(function (d) {
      var hr = S.href(d.type, d.id) || "#";
      return '<li><span><strong><a href="' + esc(hr) + '">' + esc(d.no) + "</a></strong> · " + esc(typeName(d.type)) + "<br>" + statusBadge(d.status) +
        ' <span class="muted small">' + esc((d.title || "") + " · oleh " + (d.authorName || d.author)) + '</span></span><span class="btn-row"><a class="btn btn--sm" href="' + esc(hr) + '">Tinjau</a></span></li>';
    }).join("") : '<li><span class="muted">Tidak ada dokumen yang menunggu tindakan Anda.</span></li>';
    var c = $("#pd-approval-count"); c.textContent = pending.length + " item"; c.className = "badge badge--" + (pending.length ? "warn" : "ok");

    var rec = S.docs.list({ scope: "project" }).slice(0, 10);
    $("#pd-recent").innerHTML = rec.length ? '<div class="table-wrap"><table class="table"><thead><tr><th>No.</th><th>Jenis</th><th>Status</th><th>Diperbarui</th></tr></thead><tbody>' + rec.map(function (d) {
      var hr = S.href(d.type, d.id);
      return "<tr><td>" + (hr ? '<a href="' + esc(hr) + '"><strong>' + esc(d.no) + "</strong></a>" : "<strong>" + esc(d.no) + "</strong>") + "</td><td>" + esc(typeName(d.type)) + "</td><td>" + statusBadge(d.status) + '</td><td class="small">' + esc(F.time(d.updated)) + "</td></tr>";
    }).join("") + "</tbody></table></div>" : '<p class="muted">Belum ada dokumen di proyek ini. Gunakan pintasan di atas untuk membuat yang pertama.</p>';

    renderFocusAndJourney({ s: s, p: p, today: today, kt: kt, value: value, hasRab: hasRab, plan: plan, real: real, spi: spi, cpi: cpi, pending: pending, tm: tm, rfiOpen: rfiOpen, holds: holds, izn: izn, iznDone: iznDone, rap: rap, cost: cost, canDeck: canDeck });
    photos();
  }

  /* =========================================================
     Fokus Hari Ini (berbasis peran) & Peta Tahapan Proyek (6 fase)
     ========================================================= */
  var activeStep = -1, lastCtx = null;
  function renderFocusAndJourney(ctx) {
    lastCtx = ctx;
    var base = S.base ? S.base() : "../../";
    var s = ctx.s || {}, p = ctx.p || {}, today = ctx.today, canDeck = ctx.canDeck || function () { return true; };
    var rabItems = DACalc.rabItems ? DACalc.rabItems() : [];
    var hasSchedule = rabItems.some(function (it) { return (it.plan || []).some(function (v) { return +v > 0; }); });
    var lhDocs = S.docs.list({ type: "LH", where: live });
    var lhToday = lhDocs.some(function (d) { return d.data && d.data.date === today; });
    var gbrN = S.docs.list({ type: "GBR", where: live }).length;
    var dokN = S.docs.list({ type: "DOK", where: live }).length;
    var marDocs = S.docs.list({ type: "MAR", where: live }), marOk = marDocs.filter(function (d) { return d.status === "disetujui"; }).length;
    var rpbN = S.docs.list({ type: "RPB", where: live }).length;
    var lpiN = S.docs.list({ type: "LPI", where: live }).length;
    var ncrOpen = S.docs.list({ type: "NCR", where: function (d) { return live(d) && !/tutup|selesai/i.test(String((d.data || {}).statusNcr || "")); } }).length;
    var mrApp = S.docs.list({ type: "MR", status: "disetujui" });
    var pos = S.docs.list({ type: "PO", where: live });
    var mrNoPo = mrApp.filter(function (m) { return !pos.some(function (po) { return po.data && po.data.mr === m.id; }); }).length;
    var pnrs = S.docs.list({ type: "PNR", where: live });
    var poOpenRecv = pos.filter(function (po) {
      if (po.status !== "disetujui") return false;
      var ord = 0, got = 0;
      (po.data.items || []).forEach(function (it) { ord += num(it.vol); });
      pnrs.filter(function (r) { return r.data && r.data.po === po.id; }).forEach(function (r) { (r.data.items || []).forEach(function (it) { got += num(it.volTerima); }); });
      return ord > 0 && got < ord * 0.999;
    }).length;
    var poTotalAll = pos.reduce(function (acc, po) { return acc + num(po.data && po.data.total); }, 0);
    var rapMat = rabItems.reduce(function (acc, it) { return acc + num(it.hsMaterial) * num(it.vol); }, 0);
    var overRap = rapMat > 0 && poTotalAll > rapMat;
    var weeks = S.data("weeks") || [];
    var lhByWbs = {};
    lhDocs.forEach(function (d) { ((d.data || {}).pekerjaan || []).forEach(function (r) { if (r.wbs && +r.vol > 0) lhByWbs[r.wbs] = (lhByWbs[r.wbs] || 0) + (+r.vol); }); });
    var delayedN = 0;
    rabItems.forEach(function (it) {
      var vol = num(it.vol); if (!(vol > 0)) return;
      var lastW = -1; (it.plan || []).forEach(function (v, idx) { if (+v > 0) lastW = idx; });
      if (lastW >= 0 && weeks[lastW] && weeks[lastW].end < today && (lhByWbs[it.wbs] || 0) < vol * 0.999) delayedN++;
    });
    var ba = S.docs.list({ type: "BA", where: live });
    var st1 = ba.filter(function (d) { return d.data && d.data.jenis === "ST1"; })[0];
    var st2 = ba.filter(function (d) { return d.data && d.data.jenis === "ST2"; })[0];
    var pls = S.docs.list({ type: "PL", where: live });
    var plRows = [].concat.apply([], pls.map(function (d) { return (d.data && d.data.rows) || []; }));
    var plOpen = plRows.filter(function (r) { return !r.selesai; }).length;
    var grsOpen = S.docs.list({ type: "GRS", where: function (d) { return live(d) && !(d.data && d.data.selesai); } }).length;

    /* ---- 1. Panel Fokus Hari Ini berbasis peran ---- */
    var focusEl = $("#pd-focus");
    if (focusEl) {
      var alerts = [];
      if (ctx.pending.length) alerts.push({ pri: 1, tone: "warn", deck: "D0", title: ctx.pending.length + " dokumen menunggu tindakan Anda", sub: "Segera periksa atau tanda tangani agar alur kerja tim tidak tertahan.", href: S.href(ctx.pending[0].type, ctx.pending[0].id) || "#pd-approval-list", cta: "Tinjau sekarang" });
      if (overRap && canDeck("D5")) alerts.push({ pri: 1, tone: "bad", deck: "D5", title: "Total PO material melebihi pagu RAP", sub: "Kumulatif PO " + rp(poTotalAll) + " melewati pagu bahan RAP " + rp(rapMat) + ".", href: base + "pengadaan/", cta: "Cek PO" });
      if (ctx.cpi != null && ctx.cpi < 0.9 && (canDeck("D3") || canDeck("D6"))) alerts.push({ pri: 2, tone: "bad", deck: "D3", title: "Efisiensi biaya (CPI " + F.num(ctx.cpi, 2) + ") di bawah target", sub: "Biaya aktual tumbuh lebih cepat dari progres fisik — tinjau realisasi biaya & belanja.", href: canDeck("D3") ? base + "konstruksi/rapl/" : base + "finance/cost-control/", cta: canDeck("D3") ? "Lihat Realisasi Biaya (RAPL)" : "Buka Cost Control" });
      if (delayedN > 0 && canDeck("D3")) alerts.push({ pri: 2, tone: "warn", deck: "D3", title: delayedN + " item pekerjaan melewati jadwal rencana", sub: "Belum 100% di Laporan Harian — sesuaikan jadwal otomatis agar jadwal belanja material ikut akurat.", href: base + "perencanaan/jadwal/", cta: "Sesuaikan jadwal otomatis" });
      if (hasSchedule && !st1 && !lhToday && canDeck("D4") && (!p.stage || /konstruksi|pelaksanaan/i.test(p.stage) || lhDocs.length > 0)) {
        alerts.push({ pri: s.division === "Konstruksi" ? 1 : 3, tone: "info", deck: "D4", title: "Laporan Harian (LH) hari ini belum diisi", sub: "Catat progres terpasang, cuaca, dan foto lapangan hari ini.", href: base + "konstruksi/lapangan/", cta: "Isi lapangan" });
      }
      if (mrNoPo > 0 && canDeck("D5")) alerts.push({ pri: s.division === "Finance" || s.division === "Konstruksi" ? 2 : 3, tone: "warn", deck: "D5", title: mrNoPo + " MR disetujui belum dibuat PO", sub: "Material sudah diminta lapangan — segera terbitkan PO ke vendor.", href: base + "pengadaan/", cta: "Buat PO" });
      if (poOpenRecv > 0 && canDeck("D5")) alerts.push({ pri: 3, tone: "info", deck: "D5", title: poOpenRecv + " PO menunggu penerimaan barang (PNR)", sub: "Catat surat jalan saat material tiba agar stok & 3-Way Match akurat.", href: base + "pengadaan/", cta: "Catat PNR" });
      if ((ncrOpen > 0 || ctx.holds > 0) && (canDeck("D4") || canDeck("D3"))) alerts.push({ pri: 2, tone: "bad", deck: "D4", title: (ncrOpen ? ncrOpen + " NCR terbuka" : "") + (ncrOpen && ctx.holds ? " · " : "") + (ctx.holds ? ctx.holds + " Hold Point aktif" : ""), sub: "Selesaikan temuan mutu / inspeksi sebelum melanjutkan pekerjaan berikutnya.", href: ncrOpen && canDeck("D4") ? base + "konstruksi/ncr/" : base + "perencanaan/teknik/", cta: "Tindak lanjuti" });
      if (ctx.rfiOpen > 0 && canDeck("D3")) alerts.push({ pri: 3, tone: "warn", deck: "D3", title: ctx.rfiOpen + " RFI teknis belum dijawab", sub: "Klarifikasi gambar/spesifikasi agar pekerjaan lapangan tidak berhenti.", href: base + "perencanaan/teknik/", cta: "Jawab RFI" });
      if (!ctx.hasRab && canDeck("D3")) alerts.push({ pri: 2, tone: "info", deck: "D3", title: "Mulai perencanaan: susun RAB & Kontrak proyek", sub: "RAB menjadi sumber otomatis untuk RAP, Kurva S, breakdown material, dan opname.", href: base + "perencanaan/rab/", cta: "Susun RAB" });
      else if (!hasSchedule && canDeck("D3")) alerts.push({ pri: 2, tone: "info", deck: "D3", title: "Jadwal & Kurva S proyek belum diisi", sub: "Isi bobot mingguan per WBS agar kalender harian & jadwal belanja material aktif.", href: base + "perencanaan/jadwal/", cta: "Isi jadwal" });
      if ((plOpen > 0 || grsOpen > 0) && canDeck("D9")) alerts.push({ pri: 3, tone: "warn", deck: "D9", title: (plOpen ? plOpen + " punch list" : "") + (plOpen && grsOpen ? " & " : "") + (grsOpen ? grsOpen + " komplain garansi" : "") + " masih terbuka", sub: "Tuntaskan sebelum penerbitan BAST / pencairan retensi.", href: base + "serah-terima/", cta: "Buka serah terima" });

      alerts.sort(function (a, b) { return a.pri - b.pri; });
      var roleTag = (s.tier || "") + (s.division ? " · " + s.division : "");
      var focusBtns = [];
      if (canDeck("D4")) focusBtns.push('<a class="btn btn--sm btn--primary" href="' + esc(base + "konstruksi/lapangan/") + '">Input lapangan</a>');
      if (canDeck("D3")) focusBtns.push('<a class="btn btn--sm" href="' + esc(base + "perencanaan/kalender/#belanja") + '">Belanja material</a>');
      if (!canDeck("D4") && canDeck("D6")) focusBtns.push('<a class="btn btn--sm btn--primary" href="' + esc(base + "finance/pengeluaran/") + '">Pengeluaran</a>');
      focusEl.hidden = false;
      focusEl.innerHTML =
        '<div class="panel__head"><div><p class="pd-eyebrow">Fokus hari ini · ' + esc(roleTag) + '</p><h2>' + (alerts.length ? alerts.length + " hal perlu perhatian di proyek ini" : "Operasional proyek hari ini terkendali") + '</h2></div>' +
        (focusBtns.length ? '<span class="btn-row">' + focusBtns.join("") + "</span>" : "") + '</div>' +
        (alerts.length
          ? '<ul class="pd-focus__list">' + alerts.slice(0, 5).map(function (a) {
              return '<li class="pd-focus__item"><span class="pd-dot pd-dot--' + a.tone + '" aria-hidden="true"></span><div class="pd-focus__body"><strong>' + esc(a.title) + '</strong><span class="muted small">' + esc(a.sub) + '</span></div><a class="btn btn--sm" href="' + esc(a.href) + '">' + esc(a.cta) + "</a></li>";
            }).join("") + "</ul>"
          : '<p class="muted small" style="margin:4px 0 0">Tidak ada persetujuan tertunda, jadwal molor, atau alarm biaya saat ini.</p>');
    }

    /* ---- 2. Peta Tahapan Proyek (6 Fase Interaktif) ---- */
    var jEl = $("#pd-journey");
    if (!jEl) return;
    var steps = [
      {
        no: "01", title: "Desain & Gambar", sub: "Gambar, dokumen, MAR",
        checks: [
          { ok: gbrN > 0 || dokN > 0, label: "Register gambar & dokumen unggah", detail: gbrN + " gambar · " + dokN + " dokumen", href: base + "perencanaan/dokumen/", cta: "Buka dokumen" },
          { ok: marOk > 0, label: "Persetujuan material (MAR)", detail: marOk + "/" + marDocs.length + " disetujui", href: base + "perencanaan/teknik/", cta: "Kelola MAR" }
        ]
      },
      {
        no: "02", title: "RAB, RAP & Kontrak", sub: "Anggaran & SPK",
        checks: [
          { ok: !!ctx.kt.doc, label: "Dokumen Kontrak & termin (KTR)", detail: ctx.kt.doc ? ctx.kt.doc.no + " · " + rp(ctx.value) : "Belum dibuat", href: base + "perencanaan/kontrak/", cta: "Buka Kontrak" },
          { ok: ctx.hasRab, label: "RAB kontrak (WBS & volume)", detail: rabItems.length ? rabItems.length + " item WBS" : "Belum diisi", href: base + "perencanaan/rab/", cta: "Buka RAB" },
          { ok: !!(ctx.rap && ctx.rap > 0), label: "RAP pelaksanaan (target biaya)", detail: ctx.rap > 0 ? rp(ctx.rap) : "Belum diisi", href: base + "perencanaan/rap/", cta: "Buka RAP" }
        ]
      },
      {
        no: "03", title: "Jadwal & Persiapan", sub: "Kurva S, Izin, RPB",
        checks: [
          { ok: hasSchedule, label: "Jadwal mingguan, Kurva S & prasyarat FS", detail: hasSchedule ? "Aktif (" + weeks.length + " minggu)" : "Belum dijadwalkan", href: base + "perencanaan/jadwal/", cta: "Buka Jadwal" },
          { ok: ctx.izn.length > 0 && ctx.iznDone >= ctx.izn.length, label: "Perizinan PBG / SIMBG", detail: ctx.izn.length ? ctx.iznDone + "/" + ctx.izn.length + " selesai" : "Belum dicatat", href: base + "administrasi/perizinan/", cta: "Perizinan" },
          { ok: rpbN > 0, label: "Rencana pengawasan berkala (RPB)", detail: rpbN ? rpbN + " rencana" : "Opsional / belum dibuat", href: base + "perencanaan/pengawasan/", cta: "Pengawasan" }
        ]
      },
      {
        no: "04", title: "Konstruksi", sub: "LH, Opname, Mutu",
        checks: [
          { ok: lhDocs.length > 0 && delayedN === 0, label: "Laporan Harian & realisasi progres", detail: lhDocs.length + " LH · progres " + F.pct(ctx.real, 1) + (delayedN ? " · " + delayedN + " molor" : ""), href: base + "konstruksi/lapangan/", cta: "Input lapangan" },
          { ok: lpiN > 0 && ncrOpen === 0 && ctx.holds === 0, label: "Inspeksi mutu, NCR & Hold Point", detail: lpiN + " inspeksi · " + ncrOpen + " NCR terbuka · " + ctx.holds + " hold", href: base + "konstruksi/inspeksi/", cta: "Inspeksi" }
        ]
      },
      {
        no: "05", title: "Pengadaan & Biaya", sub: "MR, PO, PNR, Finance",
        checks: [
          { ok: pos.length > 0 && mrNoPo === 0 && !overRap, label: "Belanja material (Kalender → MR → PO)", detail: pos.length + " PO" + (mrNoPo ? " · " + mrNoPo + " MR belum PO" : "") + (overRap ? " · Over RAP" : ""), href: base + "perencanaan/kalender/#belanja", cta: "Ringkasan belanja" },
          { ok: pnrs.length > 0 && poOpenRecv === 0, label: "Penerimaan barang (PNR) & 3-Way Match", detail: pnrs.length + " PNR" + (poOpenRecv ? " · " + poOpenRecv + " PO belum penuh" : ""), href: base + "pengadaan/", cta: "Pengadaan" },
          { ok: ctx.tm.n > 0, label: "Tagihan termin & Scan Nota AI", detail: ctx.tm.n + " tagihan disetujui · dibayar " + rp(ctx.tm.paid), href: base + "finance/", cta: "Tagihan & Scan Nota" },
          { ok: ctx.cpi == null || ctx.cpi >= 0.95, label: "Pengeluaran & kontrol biaya (Cost Control)", detail: (ctx.cost != null ? rp(ctx.cost) : "—") + " · " + (ctx.cpi != null ? "CPI " + F.num(ctx.cpi, 2) : "CPI —"), href: base + "finance/cost-control/", cta: "Cost Control" }
        ]
      },
      {
        no: "06", title: "Serah Terima", sub: "PL, BAST-1/2, Retensi",
        checks: [
          { ok: plRows.length > 0 && plOpen === 0, label: "Punch list (daftar cacat akhir)", detail: plRows.length ? (plRows.length - plOpen) + "/" + plRows.length + " selesai" : "Belum dibuat", href: base + "serah-terima/", cta: "Serah terima" },
          { ok: !!st1 && st1.status === "disetujui", label: "Berita Acara Serah Terima I (BA ST1)", detail: st1 ? st1.no + " (" + st1.status + ")" : "Belum ada", href: base + "serah-terima/", cta: "Buka ST1" },
          { ok: !!st2 && st2.status === "disetujui" && grsOpen === 0, label: "BA ST2 (FHO) & pencairan retensi", detail: st2 ? st2.no + " (" + st2.status + ")" : (grsOpen ? grsOpen + " komplain terbuka" : "Setelah masa pemeliharaan"), href: base + "serah-terima/", cta: "Buka ST2" }
        ]
      }
    ];

    if (activeStep < 0) {
      var stg = String(p.stage || "").toLowerCase();
      if (/serah|pemeliharaan|selesai/.test(stg) || st1) activeStep = 5;
      else if (/konstruksi/.test(stg) || lhDocs.length > 0) activeStep = 3;
      else if (ctx.hasRab && !hasSchedule) activeStep = 2;
      else if (!ctx.hasRab && (gbrN > 0 || dokN > 0)) activeStep = 1;
      else activeStep = 0;
    }

    function stepStatus(st) {
      var done = st.checks.filter(function (c) { return c.ok; }).length, tot = st.checks.length;
      if (done === tot) return { cls: "is-done", lbl: done + "/" + tot + " ✓" };
      if (done > 0) return { cls: "is-prog", lbl: done + "/" + tot };
      return { cls: "is-todo", lbl: "0/" + tot };
    }

    var cur = steps[activeStep] || steps[0];
    jEl.hidden = false;
    jEl.innerHTML =
      '<div class="panel__head"><div><p class="pd-eyebrow">Peta alur kerja proyek</p><h2>Tahapan dari desain hingga serah terima</h2></div><span class="muted small">Pilih tahap untuk melihat checklist &amp; pintasan langsung</span></div>' +
      '<div class="pd-steps" role="tablist" aria-label="Tahapan proyek">' +
      steps.map(function (st, idx) {
        var meta = stepStatus(st), on = idx === activeStep;
        return '<button type="button" role="tab" class="pd-step ' + meta.cls + (on ? " is-sel" : "") + '" aria-selected="' + (on ? "true" : "false") + '" data-pd-step="' + idx + '">' +
          '<span class="pd-step__top"><span class="pd-step__no">' + st.no + '</span><span class="pd-step__cnt">' + esc(meta.lbl) + '</span></span>' +
          '<strong class="pd-step__title">' + esc(st.title) + '</strong>' +
          '<span class="pd-step__sub">' + esc(st.sub) + "</span></button>";
      }).join("") +
      '</div><div class="pd-stepdetail">' +
      '<ul class="pd-chklist">' +
      cur.checks.map(function (c) {
        return '<li class="pd-chk' + (c.ok ? " is-ok" : "") + '"><span class="pd-chk__mark" aria-hidden="true">' + (c.ok ? "✓" : "○") + '</span><div class="pd-chk__body"><strong>' + esc(c.label) + '</strong><span class="muted small">' + esc(c.detail) + '</span></div><a class="btn btn--sm" href="' + esc(c.href) + '">' + esc(c.cta) + "</a></li>";
      }).join("") + "</ul></div>";

    if (!jEl._pdBound) {
      jEl._pdBound = true;
      jEl.addEventListener("click", function (e) {
        var b = e.target.closest("[data-pd-step]");
        if (!b) return;
        activeStep = parseInt(b.getAttribute("data-pd-step"), 10) || 0;
        if (lastCtx) renderFocusAndJourney(lastCtx);
      });
    }
  }

  function photos() {
    var host = $("#pd-photos"), items = [];
    S.docs.list({ type: "LH", where: function (d) { return d.status === "disetujui"; } }).forEach(function (d) {
      (d.data.foto || []).forEach(function (f) { if (f && f.fileId) items.push({ id: f.fileId, cap: f.caption || "", no: d.no, date: d.data.date || "" }); });
    });
    items.sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
    items = items.slice(0, 8);
    if (!items.length || !window.DAFiles || !DAFiles.url) { host.innerHTML = '<p class="muted">Belum ada foto dari laporan harian yang disetujui.</p>'; return; }
    Promise.all(items.map(function (it) { return DAFiles.url(it.id).catch(function () { return null; }); })).then(function (urls) {
      var html = items.map(function (it, i) {
        return urls[i] ? '<figure><img src="' + esc(urls[i]) + '" alt="' + esc(it.cap || "Foto " + it.no) + '" loading="lazy"><figcaption>' + esc(it.no + (it.cap ? " · " + it.cap : "")) + "</figcaption></figure>" : "";
      }).join("");
      host.innerHTML = html || '<p class="muted">Foto belum dapat dimuat di perangkat ini.</p>';
    });
  }

  S.ready().then(function () { render(); S.on("docs", render); S.on("project", function () { location.reload(); }); });
})();
