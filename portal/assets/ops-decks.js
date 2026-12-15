/* =========================================================
   do/ing architecture — deck operasional D5–D9 (Pengadaan, Finance, HR, Administrasi, Serah terima)
   Mendefinisikan skema DAForms: PO PNR | INV BYR CC | PKJ UPH | SRT LGL | PL GRS
   (semua skema dimuat di setiap halaman deck ini supaya DAForms.createFrom bisa membuat jenis mana pun)
   + panel ringkasan live ([data-ops="..."]).
   Kontrak data: docs/panduan-pengembangan-portal.md §5.
   ========================================================= */
(function () {
  "use strict";
  var S = window.DAStore, F = S.fmt, esc = F.esc, DF = window.DAForms;
  if (!S || !DF) return;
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
  function userName(u) { var x = (S.load("da_users", []) || []).filter(function (a) { return a.username === u; })[0]; return x ? x.name : u; }
  function badge(kind, text) { return '<span class="badge badge--' + kind + '">' + esc(text) + "</span>"; }
  function city() { var p = S.project(); return ((p && p.location) || "").split(",")[0].trim(); }
  function sum(arr, f) { return (arr || []).reduce(function (a, r) { return a + num(f ? f(r) : r); }, 0); }
  function monthKey(d) { return String(d || "").slice(0, 7); }
  var BLN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  function monthLabel(k) { var p = k.split("-"); return BLN[+p[1] - 1] + " " + p[0]; }
  function later(type) {   // render ulang formulir setelah baris diisi otomatis
    setTimeout(function () { var m = MOUNTS[type]; if (m && m.doc) { m.save(true); m.edit(m.doc); } }, 0);
  }
  function go(url) { if (typeof url === "string" && url) location.href = url; }
  function toast(msg, kind) {
    if (window.DAUI && DAUI.toast) DAUI.toast(msg, kind || "info");
    else if (kind === "bad" || kind === "warn") console.warn(msg);
  }
  function canDeck(deck) {
    if (!deck) return true;
    var s = S.session();
    if (!s || !window.DAPortal || !DAPortal.allowedDecks) return true;
    try { return DAPortal.allowedDecks(s).indexOf(deck) >= 0; } catch (e) { return true; }
  }
  function createSafe(type, targetDeck, init, note, deckLabel) {
    var url = DF.createFrom(type, init, note);
    if (targetDeck && !canDeck(targetDeck)) {
      toast("Draf " + type + " berhasil dibuat dan siap ditinjau oleh tim " + (deckLabel || targetDeck) + ".", "ok");
      return "";
    }
    return url;
  }

  /* kerangka laporan */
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
  function terbilangLine(n) { return '<p class="report__note"><strong>Terbilang:</strong> ' + esc(cap(F.terbilang(n))) + ".</p>"; }

  /* tabel HTML untuk panel */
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

  /* ---------------- data bantu ---------------- */
  function vendorNames() { try { return S.docs.list({ type: "VND", scope: "global" }).map(function (d) { return d.data.nama; }).filter(Boolean); } catch (e) { return []; } }
  function vendorInfo(name) {
    try { return S.docs.list({ type: "VND", scope: "global" }).filter(function (d) { return d.data.nama === name; }).map(function (d) { return d.data; })[0] || {}; } catch (e) { return {}; }
  }
  function waPhone(raw) {
    var d = String(raw || "").replace(/\D/g, "");
    if (!d) return "";
    if (d.indexOf("0") === 0) d = "62" + d.slice(1);
    else if (d.indexOf("8") === 0) d = "62" + d;
    return d;
  }
  function waOpen(phone, text) {
    var p = waPhone(phone);
    var url = "https://wa.me/" + (p ? p : "") + "?text=" + encodeURIComponent(text);
    window.open(url, "_blank", "noopener,noreferrer");
  }
  function clientPhone() {
    try {
      var p = S.project() || {}; if (!p.code) return "";
      var ld = S.docs.list({ type: "LEAD", scope: "global", where: function (d) { return d.data && d.data.proyek === p.code; } })[0];
      if (!ld || !ld.data || !ld.data.kontak) return "";
      var d = waPhone(String(ld.data.kontak).replace(/[^\s,;]+@[^\s,;]+/g, ""));
      return /^\d{8,15}$/.test(d) ? d : "";
    } catch (e) { return ""; }
  }
  function poWaText(d) {
    var x = d.data || {}, p = S.project() || {};
    var lines = [
      "*PURCHASE ORDER — " + d.no + "*",
      "Proyek: " + (p.name || p.code || "-") + (p.location ? " (" + p.location + ")" : ""),
      "Kepada: " + (x.vendor || "-"),
      "Tgl Kirim: " + (x.kirim ? F.date(x.kirim) : "-") + (x.syarat ? " · " + x.syarat : ""),
      "",
      "*Daftar Pesanan:*"
    ];
    (x.items || []).forEach(function (r, i) {
      lines.push((i + 1) + ". " + (r.nama || "-") + " — " + num(r.vol) + " " + (r.sat || "") + " × " + F.rp(r.harga) + " = " + F.rp(r.jumlah));
    });
    lines.push("");
    if (x.pakaiPpn) {
      lines.push("Subtotal: " + F.rp(x.subtotal));
      lines.push("PPN " + num(x.ppnPct) + "%: " + F.rp(x.ppnNilai));
    }
    lines.push("*Total PO: " + F.rp(x.total) + "*");
    if (x.catatan) lines.push("Catatan: " + x.catatan);
    lines.push("", "Mohon konfirmasi ketersediaan & jadwal pengiriman. Sertakan nomor " + d.no + " pada surat jalan. Terima kasih — do/ing architecture.");
    return lines.join("\n");
  }
  function invWaText(d) {
    var x = d.data || {}, p = S.project() || {}, t = terminOf(x.termin);
    var tag = invTagihan(x), net = invNeto(x), paid = invDiterima(x), sisa = Math.max(0, net - paid);
    var lines = [
      "Yth. Bapak/Ibu *" + (p.client || "Klien") + "*,",
      "",
      "Kami menyampaikan ringkasan tagihan termin proyek *" + (p.name || p.code || "") + "*:",
      "• No. Tagihan: *" + d.no + "*",
      "• Termin: " + (t ? "T" + t.no + " — " + t.label : "-"),
      "• Tagihan (+PPN): " + F.rp(tag),
      "• Neto dibayarkan (setelah PPh): *" + F.rp(net) + "*",
      (paid > 0 ? "• Sudah diterima: " + F.rp(paid) + " (Sisa: *" + F.rp(sisa) + "*)" : ""),
      "• Jatuh tempo: " + (x.jatuhTempo ? F.date(x.jatuhTempo) : "-"),
      (x.rekening ? "• Rekening: " + x.rekening : ""),
      "",
      "Terima kasih atas kepercayaan dan kerja sama Bapak/Ibu — do/ing architecture."
    ].filter(function (v) { return v !== ""; });
    return lines.join("\n");
  }
  function norm(s) { return String(s || "").trim().toLowerCase(); }
  function hargaGuess(name) {   // harga acuan dari DHSP bahan (bila nama sama)
    var b = (S.data("dhsp") || {}).bahan || [], n = norm(name);
    var hit = b.filter(function (r) { return norm(r.name) === n; })[0];
    return hit ? num(hit.price) : 0;
  }
  function mrItems(mr) {
    return ((mr && mr.data.items) || []).map(function (it) {
      var h = num(it.hargaPasar) > 0 ? num(it.hargaPasar) : hargaGuess(it.nama), v = num(it.vol);
      return { kode: it.kode || "", nama: it.nama || "", sat: it.sat || "", vol: v, harga: h, jumlah: round(v * h), wbs: it.wbs || "" };
    });
  }
  function poRecv(po) {   // status penerimaan PO dari PNR (selain yang dikembalikan)
    var ordered = {}, got = {};
    (po.data.items || []).forEach(function (it) { var k = norm(it.nama); ordered[k] = (ordered[k] || 0) + num(it.vol); });
    S.docs.list({ type: "PNR", where: function (d) { return d.data.po === po.id && d.status !== "dikembalikan"; } }).forEach(function (p) {
      (p.data.items || []).forEach(function (it) { var k = norm(it.nama); got[k] = (got[k] || 0) + num(it.volTerima); });
    });
    var o = 0, g = 0;
    Object.keys(ordered).forEach(function (k) { o += ordered[k]; g += Math.min(ordered[k], got[k] || 0); });
    var pct = o ? g / o : 0;
    return { pct: pct, state: pct <= 0 ? "Dipesan" : pct >= 0.9999 ? "Diterima penuh" : "Diterima sebagian" };
  }
  function recvBadge(po) {
    var r = poRecv(po);
    return badge(r.state === "Diterima penuh" ? "ok" : r.state === "Dipesan" ? "neutral" : "warn", r.state) + ' <span class="muted small">' + Math.round(r.pct * 100) + "%</span>";
  }
  function priorReceived(doc, nama) {
    var k = norm(nama), t = 0;
    S.docs.list({ type: "PNR", where: function (d) { return d.id !== doc.id && d.data.po === doc.data.po && d.status !== "dikembalikan"; } }).forEach(function (p) {
      (p.data.items || []).forEach(function (it) { if (norm(it.nama) === k) t += num(it.volTerima); });
    });
    return t;
  }
  function pnrRows(po, self) {
    var tmp = { id: (self && self.id) || "-", data: { po: po.id } };
    return (po.data.items || []).map(function (it) {
      var prior = priorReceived(tmp, it.nama), sisa = Math.max(0, num(it.vol) - prior);
      return { kode: it.kode || "", nama: it.nama, sat: it.sat, volPesan: num(it.vol), sebelumnya: prior, volTerima: sisa, sisa: 0, kondisi: "Baik" };
    });
  }
  function terminList() { return window.DACalc ? DACalc.termin() : []; }
  function ktrDoc() { return S.docs.list({ type: "KTR", status: ["disetujui"] })[0] || S.docs.list({ type: "KTR" })[0] || null; }
  function invTagihan(x) { return num(x.nilai) + round(num(x.nilai) * num(x.ppnPct) / 100); }
  function invNeto(x) { return invTagihan(x) - round(num(x.nilai) * num(x.pphPct) / 100); }
  function invDiterima(x) { return x.statusBayar === "Lunas" ? invNeto(x) : x.statusBayar === "Sebagian" ? num(x.diterima) : 0; }
  function rabSections() { return (S.data("rab") || []).map(function (s) { return { value: s.no, label: s.no + ". " + s.name }; }); }
  function approved(type) { return S.docs.list({ type: type, status: "disetujui" }); }

  function poPaid(poId, excludeByrId) {
    return sum(S.docs.list({ type: "BYR", where: function (d) { return d.id !== excludeByrId && d.data && d.data.po === poId && d.status !== "dikembalikan" && d.status !== "ditolak"; } }), function (d) { return d.data.nilai; });
  }
  function poThreeWay(po) {
    var r = poRecv(po), tot = num(po.data.total), recvVal = round(tot * r.pct), paid = poPaid(po.id);
    if (tot > 0 && paid > tot * 1.005) return { k: "bad", t: "Bayar > PO!", text: "ALARM 3-Way: Pembayaran (" + F.rp(paid) + ") melebihi total PO (" + F.rp(tot) + ").", paid: paid, recvVal: recvVal, pct: r.pct };
    if (paid > recvVal * 1.01 + 1000 && r.pct < 0.999) return { k: "bad", t: "Bayar > Terima!", text: "ALARM 3-Way: Pembayaran (" + F.rp(paid) + ") melebihi nilai barang diterima PNR (" + F.rp(recvVal) + " · " + Math.round(r.pct * 100) + "%).", paid: paid, recvVal: recvVal, pct: r.pct };
    if (r.pct >= 0.999 && paid > 0 && paid <= tot * 1.005) return { k: "ok", t: paid >= tot * 0.995 ? "3-Way Lunas" : "3-Way OK", text: "3-Way Match OK · PO " + F.rp(tot) + " · PNR 100% · Dibayar " + F.rp(paid) + ".", paid: paid, recvVal: recvVal, pct: r.pct };
    if (r.pct > 0) return { k: "info", t: "Siap bayar", text: "PNR " + Math.round(r.pct * 100) + "% (" + F.rp(recvVal) + ") · Sudah dibayar " + F.rp(paid) + " · Sisa boleh dibayar " + F.rp(Math.max(0, recvVal - paid)) + ".", paid: paid, recvVal: recvVal, pct: r.pct };
    return { k: "neutral", t: "Belum terima", text: "Menunggu penerimaan barang (PNR) · Total PO " + F.rp(tot) + ".", paid: paid, recvVal: recvVal, pct: r.pct };
  }
  function poRapCheck(po) {
    var items = window.DACalc ? DACalc.rabItems() : [];
    var rapMat = sum(items, function (it) { return num(it.hsMaterial) * num(it.vol); });
    if (!(rapMat > 0) && window.DAPlus && DAPlus.rapDirect) {
      try { rapMat = num(DAPlus.rapDirect().rap); } catch (e) {}
    }
    var others = sum(S.docs.list({ type: "PO", where: function (d) { return d.id !== po.id && d.status !== "dikembalikan" && d.status !== "ditolak"; } }), function (d) { return d.data.total; });
    var cur = num(po.data.total), comm = others + cur;
    if (!(rapMat > 0)) return { over: false, text: "Pagu RAP material belum terisi — isi RAP di Perencanaan untuk mengaktifkan alarm budget." };
    var pct = comm / rapMat * 100, diff = rapMat - comm;
    if (diff < 0) return { over: true, pct: pct, text: "ALARM OVER-BUDGET RAP! Kumulatif PO (" + F.rp(comm) + ") melebihi pagu RAP material (" + F.rp(rapMat) + ") sebesar " + F.rp(-diff) + " (" + F.num(pct, 1) + "%). Perlu justifikasi/CCO sebelum disetujui!" };
    if (pct >= 90) return { over: false, warn: true, pct: pct, text: "Hati-hati mendekati pagu RAP: " + F.rp(comm) + " / " + F.rp(rapMat) + " (" + F.num(pct, 1) + "%, sisa " + F.rp(diff) + ")." };
    return { over: false, pct: pct, text: "Aman dalam pagu RAP material: " + F.rp(comm) + " / " + F.rp(rapMat) + " (" + F.num(pct, 1) + "%, sisa " + F.rp(diff) + ")." };
  }

  /* =========================================================
     D5 — RFQ (3-Vendor Matrix), PO & PNR
     ========================================================= */
  function rfqItemsFromMr(mr) {
    return ((mr && mr.data.items) || []).map(function (it) {
      var h = num(it.hargaPasar) > 0 ? num(it.hargaPasar) : hargaGuess(it.nama);
      return { kode: it.kode || "", nama: it.nama || "", sat: it.sat || "", vol: num(it.vol), h1: h || "", h2: "", h3: "", wbs: it.wbs || "" };
    });
  }
  function rfqRowBest(r, d) {
    var x = (d && d.data) || {}, cand = [];
    if (num(r.h1) > 0) cand.push({ k: "V1", v: x.v1 || "V1", h: num(r.h1) });
    if (num(r.h2) > 0) cand.push({ k: "V2", v: x.v2 || "V2", h: num(r.h2) });
    if (num(r.h3) > 0) cand.push({ k: "V3", v: x.v3 || "V3", h: num(r.h3) });
    if (!cand.length) return "—";
    cand.sort(function (a, b) { return a.h - b.h; });
    return cand[0].k + " (" + F.num(cand[0].h) + ")";
  }
  function rfqSummary(d) {
    var x = (d && d.data) || {}, items = x.items || [];
    var t1 = 0, t2 = 0, t3 = 0;
    items.forEach(function (r) {
      var v = num(r.vol);
      t1 += round(v * num(r.h1));
      t2 += round(v * num(r.h2));
      t3 += round(v * num(r.h3));
    });
    var bids = [];
    if (t1 > 0) bids.push({ idx: 1, key: "Vendor 1", name: x.v1 || "Vendor 1", syarat: x.syarat1 || "", tot: t1 });
    if (t2 > 0) bids.push({ idx: 2, key: "Vendor 2", name: x.v2 || "Vendor 2", syarat: x.syarat2 || "", tot: t2 });
    if (t3 > 0) bids.push({ idx: 3, key: "Vendor 3", name: x.v3 || "Vendor 3", syarat: x.syarat3 || "", tot: t3 });
    bids.sort(function (a, b) { return a.tot - b.tot; });
    var best = bids[0] || null, worst = bids.length > 1 ? bids[bids.length - 1] : null;
    var save = best && worst ? worst.tot - best.tot : 0;
    var savePct = worst && worst.tot > 0 ? (save / worst.tot * 100) : 0;
    return { t1: t1, t2: t2, t3: t3, best: best, worst: worst, save: save, savePct: savePct };
  }
  function rfqWinner(d) {
    var x = (d && d.data) || {}, w = x.pemenang || "Vendor 1";
    var idx = w === "Vendor 3" ? 3 : w === "Vendor 2" ? 2 : 1;
    var name = x["v" + idx] || "", syarat = x["syarat" + idx] || "", hk = "h" + idx;
    var items = (x.items || []).map(function (r) {
      var v = num(r.vol), h = num(r[hk]);
      return { kode: r.kode || "", nama: r.nama || "", sat: r.sat || "", vol: v, harga: h, jumlah: round(v * h), wbs: r.wbs || "" };
    }).filter(function (r) { return r.nama && r.vol > 0; });
    return { idx: idx, vendor: name, syarat: syarat, items: items, total: sum(items, function (r) { return r.jumlah; }) };
  }
  function rfqWaText(d, vName) {
    var x = d.data || {}, p = S.project() || {};
    var lines = [
      "*PERMINTAAN PENAWARAN HARGA (RFQ) — " + d.no + "*",
      "Kepada Yth. *" + (vName || "Bapak/Ibu Vendor") + "*,",
      "Proyek: " + (p.name || p.code || "-") + (p.location ? " (" + p.location + ")" : ""),
      "Target kirim: " + (x.perlu ? F.date(x.perlu) : "Segera"),
      "",
      "*Mohon penawaran harga satuan & estimasi pengiriman untuk daftar berikut:*"
    ];
    (x.items || []).forEach(function (r, i) {
      lines.push((i + 1) + ". " + (r.nama || "-") + " — " + num(r.vol) + " " + (r.sat || ""));
    });
    lines.push("", "Mohon cantumkan harga satuan, syarat pembayaran (tunai/tempo), dan ketersediaan stok. Terima kasih — do/ing architecture.");
    return lines.join("\n");
  }
  function autofillRFQ(d) {
    var x = d.data;
    if (x.mr && !(x.items || []).length && !x.itemsInit) {
      var mr = S.docs.get(x.mr);
      if (mr) {
        x.items = rfqItemsFromMr(mr); x.itemsInit = true;
        if (!x.perlu && mr.data.perlu) x.perlu = mr.data.perlu;
        if (!x.v1 && mr.data.vendor && !/^Kategori |^Belum ditentukan$/i.test(mr.data.vendor)) x.v1 = mr.data.vendor;
      }
    }
  }
  DF.define({
    type: "RFQ", title: "Perbandingan Harga (RFQ 3-Vendor)", tabLabel: "Perbandingan harga (RFQ)", reportTitle: "BERITA ACARA PERBANDINGAN PENAWARAN (RFQ)", page: "pengadaan/", no: "RFQ-{S}-{nn}",
    orientation: "landscape", create: "Staff", approve: { check: "Team Leader", approve: "Head" },
    sign: [["Disusun oleh", "Pengadaan"], ["Diperiksa oleh", "Site Manager"], ["Disetujui oleh", "Head"]],
    intro: "Bandingkan penawaran hingga 3 vendor dari permintaan material (MR), kirim permintaan harga via WhatsApp, lalu buat PO langsung ke pemenang.",
    newLabel: "Buat RFQ 3-Vendor",
    list: [
      { label: "Tanggal", get: function (d) { return F.dateShort(d.data.date); } },
      { label: "Kandidat vendor", get: function (d) { return esc([d.data.v1, d.data.v2, d.data.v3].filter(Boolean).join(" vs ") || "—"); } },
      { label: "Pemenang", get: function (d) { var w = rfqWinner(d); return w.vendor ? "<strong>" + esc(w.vendor) + "</strong>" : "—"; } },
      { label: "Nilai pemenang", num: true, get: function (d) { return F.rp(rfqWinner(d).total); } },
      { label: "Hemat", num: true, get: function (d) { var s = rfqSummary(d); return s.save > 0 ? badge("ok", F.rp(s.save)) : "—"; } }
    ],
    summary: function (d) { var w = rfqWinner(d); return (w.vendor || "RFQ") + " · " + F.rp(w.total); },
    meta: function (d) { var mr = d.data.mr && S.docs.get(d.data.mr); return [["REF. MR", mr ? mr.no : ""], ["TARGET KIRIM", F.date(d.data.perlu)], ["PEMENANG", rfqWinner(d).vendor || "—"]]; },
    fields: [
      { type: "section", label: "Acuan & kandidat vendor" },
      { key: "mr", label: "Ref. permintaan material (MR)", type: "doc", docType: "MR", where: function (d) { return d.status === "disetujui"; }, help: "Memilih MR otomatis mengisi daftar item bila masih kosong." },
      { key: "date", label: "Tanggal RFQ", type: "date", required: true },
      { key: "perlu", label: "Target kirim ke lokasi", type: "date" },
      { key: "v1", label: "Vendor 1 (kandidat utama)", type: "text", required: true, list: vendorNames },
      { key: "syarat1", label: "Syarat bayar & lead time V1", type: "text", list: ["Tunai saat barang diterima", "Tempo 7 hari", "Tempo 14 hari", "Tempo 30 hari"] },
      { key: "v2", label: "Vendor 2 (pembanding)", type: "text", list: vendorNames },
      { key: "syarat2", label: "Syarat bayar & lead time V2", type: "text", list: ["Tunai saat barang diterima", "Tempo 7 hari", "Tempo 14 hari", "Tempo 30 hari"] },
      { key: "v3", label: "Vendor 3 (pembanding)", type: "text", list: vendorNames },
      { key: "syarat3", label: "Syarat bayar & lead time V3", type: "text", list: ["Tunai saat barang diterima", "Tempo 7 hari", "Tempo 14 hari", "Tempo 30 hari"] },
      { type: "section", label: "Matriks harga satuan 3 vendor" },
      { key: "items", label: "Perbandingan harga per item", type: "table", addLabel: "Tambah item", seedLabel: "Isi item dari MR",
        seed: function (d) { var mr = d.data.mr && S.docs.get(d.data.mr); return mr ? rfqItemsFromMr(mr) : []; },
        columns: [
          { key: "nama", label: "Nama barang", type: "text", width: "22%" },
          { key: "sat", label: "Sat.", type: "text", width: "6%" },
          { key: "vol", label: "Vol", type: "number", width: "7%" },
          { key: "h1", label: "Harga V1", type: "money", width: "14%" },
          { key: "h2", label: "Harga V2", type: "money", width: "14%" },
          { key: "h3", label: "Harga V3", type: "money", width: "14%" },
          { key: "best", label: "Termurah", type: "computed", width: "13%", calc: function (r, d) { return rfqRowBest(r, d); } },
          { key: "wbs", label: "Item RAB", type: "wbs", width: "10%" }
        ] },
      { type: "section", label: "Ringkasan & penetapan pemenang" },
      { key: "tot1", label: "Total Vendor 1", type: "computed", format: "money" },
      { key: "tot2", label: "Total Vendor 2", type: "computed", format: "money" },
      { key: "tot3", label: "Total Vendor 3", type: "computed", format: "money" },
      { key: "hematInfo", label: "Analisis penghematan", type: "computed", full: true, print: false },
      { key: "pemenang", label: "Vendor pemenang", type: "select", required: true, options: ["Vendor 1", "Vendor 2", "Vendor 3"], default: "Vendor 1" },
      { key: "alasan", label: "Alasan pemilihan (harga, tempo, ketersediaan, mutu)", type: "textarea" }
    ],
    compute: function (d) {
      var x = d.data; if (!x.date) x.date = today();
      autofillRFQ(d);
      if (!x.pemenang) x.pemenang = "Vendor 1";
      var s = rfqSummary(d);
      x.tot1 = s.t1; x.tot2 = s.t2; x.tot3 = s.t3;
      x.hematInfo = s.best
        ? ("Termurah: " + s.best.name + " (" + F.rp(s.best.tot) + ")" + (s.save > 0 ? " · Hemat " + F.rp(s.save) + " (" + F.num(s.savePct, 1) + "%) vs penawaran tertinggi (" + s.worst.name + ")." : " · Masukkan harga Vendor 2/3 untuk melihat penghematan."))
        : "Isi harga satuan minimal 1 vendor untuk membandingkan total.";
    },
    onChange: function (d, p) {
      if (p === "mr") { var had = (d.data.items || []).length; d.data.itemsInit = false; autofillRFQ(d); if (!had && (d.data.items || []).length) later("RFQ"); }
    },
    afterRender: function (el, d, c, m) { MOUNTS.RFQ = m; },
    validate: function (d) {
      var m = [], it = d.data.items || [];
      if (!it.length) m.push("minimal satu item perbandingan");
      var w = rfqWinner(d);
      if (!w.vendor) m.push("nama vendor pemenang belum diisi");
      else if (!(w.total > 0)) m.push("harga satuan untuk " + w.vendor + " belum diisi");
      return m;
    },
    actions: [
      { label: "Buat PO Pemenang", show: function (d) { return d.status === "disetujui" && !!rfqWinner(d).vendor && rfqWinner(d).total > 0; },
        run: function (d) {
          var w = rfqWinner(d), links = [d.id];
          if (d.data.mr) links.push(d.data.mr);
          return DF.createFrom("PO", { data: { mr: d.data.mr || "", vendor: w.vendor, syarat: w.syarat, kirim: d.data.perlu || "", date: today(), items: w.items, itemsInit: true, total: w.total, catatan: "Pemenang perbandingan harga " + d.no + (d.data.alasan ? " — " + d.data.alasan : "") }, links: links }, "Dari " + d.no);
        } },
      { label: "Minta harga V1 (WA)", show: function (d) { return !!(d.data.v1 && (d.data.items || []).length); },
        run: function (d) { var v = vendorInfo(d.data.v1); waOpen(v.telp || v.kontak || "", rfqWaText(d, d.data.v1)); } },
      { label: "Minta harga V2 (WA)", show: function (d) { return !!(d.data.v2 && (d.data.items || []).length); },
        run: function (d) { var v = vendorInfo(d.data.v2); waOpen(v.telp || v.kontak || "", rfqWaText(d, d.data.v2)); } },
      { label: "Minta harga V3 (WA)", show: function (d) { return !!(d.data.v3 && (d.data.items || []).length); },
        run: function (d) { var v = vendorInfo(d.data.v3); waOpen(v.telp || v.kontak || "", rfqWaText(d, d.data.v3)); } }
    ],
    report: function (d) {
      var x = d.data, s = rfqSummary(d), w = rfqWinner(d), mr = x.mr && S.docs.get(x.mr);
      var rows = (x.items || []).map(function (r, i) {
        return [String(i + 1), esc(r.nama), esc(r.sat), F.num(r.vol, 2), num(r.h1) ? F.num(r.h1) : "—", num(r.h2) ? F.num(r.h2) : "—", num(r.h3) ? F.num(r.h3) : "—", esc(rfqRowBest(r, d))];
      });
      var cols = [
        { l: "No", w: "4%", c: "ctr" }, { l: "Nama barang" }, { l: "Sat.", w: "6%", c: "ctr" }, { l: "Vol", w: "7%", c: "num" },
        { l: x.v1 || "Vendor 1", w: "14%", c: "num" }, { l: x.v2 || "Vendor 2", w: "14%", c: "num" }, { l: x.v3 || "Vendor 3", w: "14%", c: "num" }, { l: "Termurah", w: "12%" }
      ];
      var foot = [[{ s: 4, h: "TOTAL PENAWARAN", c: "num" }, { h: s.t1 ? F.rp(s.t1) : "—", c: "num" }, { h: s.t2 ? F.rp(s.t2) : "—", c: "num" }, { h: s.t3 ? F.rp(s.t3) : "—", c: "num" }, { h: s.save > 0 ? "Hemat " + F.rp(s.save) : "—" }]];
      return kv([["Ref. MR", mr ? mr.no : ""], ["Tanggal RFQ", F.date(x.date)], ["Target kirim", F.date(x.perlu)],
        ["Syarat V1 / V2 / V3", [x.v1 && x.syarat1 ? x.v1 + ": " + x.syarat1 : "", x.v2 && x.syarat2 ? x.v2 + ": " + x.syarat2 : "", x.v3 && x.syarat3 ? x.v3 + ": " + x.syarat3 : ""].filter(Boolean).join(" · ")],
        ["Vendor pemenang", (w.vendor || "—") + (w.total ? " (" + F.rp(w.total) + ")" : "")]]) +
        rtable(cols, rows, foot, "Matriks perbandingan penawaran") +
        (x.alasan ? '<div class="report__text"><strong>Alasan penetapan pemenang</strong><p>' + esc(x.alasan).replace(/\n/g, "<br>") + "</p></div>" : "");
    }
  });

  function autofillPO(d) {
    var x = d.data;
    if (x.mr && !(x.items || []).length && !x.itemsInit) {
      var mr = S.docs.get(x.mr);
      if (mr) {
        x.items = mrItems(mr); x.itemsInit = true;
        if (!x.vendor && mr.data.vendor && !/^Kategori |^Belum ditentukan$/i.test(mr.data.vendor)) x.vendor = mr.data.vendor;
        if (!x.kirim && mr.data.perlu) x.kirim = mr.data.perlu;
      }
    }
  }
  DF.define({
    type: "PO", title: "Purchase Order", tabLabel: "Purchase Order (PO)", reportTitle: "PURCHASE ORDER", page: "pengadaan/", no: "PO-{S}-{nnn}",
    orientation: "portrait", create: "Staff", approve: { check: "Team Leader", approve: "Head" },
    sign: [["Dibuat oleh", "Pengadaan"], ["Diperiksa oleh", "Site Manager"], ["Disetujui oleh", "Head"]],
    intro: "Pesanan material ke vendor. Dilengkapi kontrol pagu RAP real-time dan 3-Way Matching (PO ↔ PNR ↔ BYR).",
    newLabel: "Buat PO",
    list: [
      { label: "Tanggal", get: function (d) { return F.dateShort(d.data.date); } },
      { label: "Vendor", get: function (d) { return esc(d.data.vendor || "—"); } },
      { label: "Total", num: true, get: function (d) { var rc = poRapCheck(d); return F.rp(d.data.total) + (rc.over ? " " + badge("bad", "Over RAP") : ""); } },
      { label: "Penerimaan", get: function (d) { return d.status === "disetujui" ? recvBadge(d) : '<span class="muted small">menunggu persetujuan</span>'; } },
      { label: "3-Way", get: function (d) { var m = poThreeWay(d); return badge(m.k, m.t); } }
    ],
    summary: function (d) { return (d.data.vendor || "") + " · " + F.rp(d.data.total); },
    meta: function (d) { var mr = d.data.mr && S.docs.get(d.data.mr); return [["VENDOR", d.data.vendor || ""], ["REF. MR", mr ? mr.no : ""], ["TANGGAL KIRIM", F.date(d.data.kirim)]]; },
    fields: [
      { type: "section", label: "Pesanan" },
      { key: "vendor", label: "Vendor", type: "text", required: true, list: vendorNames, help: "Pilih dari registri vendor (Master data) atau ketik nama baru." },
      { key: "mr", label: "Ref. permintaan material (MR)", type: "doc", docType: "MR", where: function (d) { return d.status === "disetujui"; }, help: "Memilih MR mengisi barang otomatis bila daftar masih kosong." },
      { key: "date", label: "Tanggal PO", type: "date", required: true },
      { key: "kirim", label: "Tanggal kirim", type: "date", required: true },
      { key: "syarat", label: "Syarat pembayaran", type: "text", list: ["Tunai saat barang diterima", "Tempo 7 hari", "Tempo 14 hari", "Tempo 30 hari"] },
      { type: "section", label: "Barang" },
      { key: "items", label: "Barang yang dipesan", type: "table", totals: ["jumlah"], seedLabel: "Isi dari MR", addLabel: "Tambah barang",
        seed: function (d) { var mr = d.data.mr && S.docs.get(d.data.mr); if (!mr) { toast("Pilih MR dulu di kolom Ref. permintaan material.", "warn"); return null; } return mrItems(mr); },
        columns: [
          { key: "nama", label: "Nama barang", type: "text", width: "26%" }, { key: "sat", label: "Sat.", type: "text", width: "8%" },
          { key: "vol", label: "Volume", type: "number" }, { key: "harga", label: "Harga satuan", type: "money" },
          { key: "jumlah", label: "Jumlah", type: "computed", format: "money", calc: function (r) { return round(num(r.vol) * num(r.harga)); } },
          { key: "wbs", label: "Item RAB (opsional)", type: "wbs" }
        ] },
      { key: "pakaiPpn", label: "Kenakan PPN", type: "checkbox" },
      { key: "ppnPct", label: "PPN (%)", type: "percent", show: function (d) { return !!d.data.pakaiPpn; } },
      { key: "subtotal", label: "Subtotal", type: "computed", format: "money", print: false },
      { key: "ppnNilai", label: "PPN", type: "computed", format: "money", print: false, show: function (d) { return !!d.data.pakaiPpn; } },
      { key: "total", label: "Total PO", type: "computed", format: "money", print: false },
      { key: "kontrolRap", label: "Kontrol pagu RAP material", type: "computed", full: true, print: false },
      { key: "match3Way", label: "Status 3-Way Match (PO ↔ PNR ↔ BYR)", type: "computed", full: true, print: false },
      { key: "catatan", label: "Catatan", type: "textarea" }
    ],
    compute: function (d) {
      var x = d.data; if (!x.date) x.date = today();
      autofillPO(d);
      if (x.ppnPct == null || x.ppnPct === "") x.ppnPct = 11;
      x.subtotal = sum(x.items, function (r) { return r.jumlah; });
      x.ppnNilai = x.pakaiPpn ? round(x.subtotal * num(x.ppnPct) / 100) : 0;
      x.total = x.subtotal + x.ppnNilai;
      x.kontrolRap = poRapCheck(d).text;
      x.match3Way = poThreeWay(d).text;
    },
    onChange: function (d, p) {
      if (p === "mr") { var had = (d.data.items || []).length; d.data.itemsInit = false; autofillPO(d); if (!had && (d.data.items || []).length) later("PO"); }
    },
    afterRender: function (el, d, c, m) { MOUNTS.PO = m; },
    validate: function (d) {
      var m = [], it = d.data.items || [];
      if (!it.length) m.push("daftar barang"); else if (it.some(function (r) { return !(num(r.vol) > 0) || !(num(r.harga) > 0); })) m.push("volume & harga setiap barang");
      return m;
    },
    actions: [
      { label: "Catat penerimaan barang (PNR)", show: function (d) { return d.status === "disetujui"; },
        run: function (d) { return DF.createFrom("PNR", { data: { po: d.id, date: today() }, links: [d.id] }, "Dari " + d.no); } },
      { label: "Kirim PO via WhatsApp", show: function (d) { return (d.data.items || []).length > 0; },
        run: function (d) { var v = vendorInfo(d.data.vendor); waOpen(v.telp || v.kontak || "", poWaText(d)); } }
    ],
    report: function (d, c) {
      var x = d.data, v = vendorInfo(x.vendor), p = c.project || {};
      var rows = (x.items || []).map(function (r, i) {
        return [String(i + 1), esc(r.nama), esc(r.sat), F.num(r.vol, Math.round(num(r.vol)) === num(r.vol) ? 0 : 2), F.num(r.harga), F.num(r.jumlah)];
      });
      var cols = [{ l: "No", w: "5%", c: "ctr" }, { l: "Nama barang / uraian" }, { l: "Sat.", w: "8%", c: "ctr" }, { l: "Volume", w: "10%", c: "num" }, { l: "Harga satuan (Rp)", w: "17%", c: "num" }, { l: "Jumlah (Rp)", w: "18%", c: "num" }];
      var foot = [[{ s: 5, h: "SUBTOTAL", c: "num" }, { h: F.num(x.subtotal), c: "num" }]];
      if (x.pakaiPpn) foot.push([{ s: 5, h: "PPN " + F.num(x.ppnPct, 2) + "%", c: "num" }, { h: F.num(x.ppnNilai), c: "num" }]);
      foot.push([{ s: 5, h: "TOTAL", c: "num" }, { h: F.num(x.total), c: "num" }]);
      return kv([["Kepada (vendor)", x.vendor], ["Alamat", v.alamat], ["Telepon", v.telp || v.kontak], ["Tanggal pesan", F.date(x.date)], ["Dikirim paling lambat", F.date(x.kirim)],
        ["Lokasi pengiriman", p.name ? p.name + (p.location ? ", " + p.location : "") : ""], ["Syarat pembayaran", x.syarat]]) +
        rtable(cols, rows, foot, "Barang yang dipesan") + terbilangLine(x.total) +
        (x.catatan ? '<div class="report__text"><strong>Catatan</strong><p>' + esc(x.catatan).replace(/\n/g, "<br>") + "</p></div>" : "") +
        '<p class="report__note">Mohon konfirmasi penerimaan PO ini dan sertakan nomor PO pada surat jalan serta faktur.</p>';
    }
  });

  DF.define({
    type: "PNR", title: "Penerimaan Barang", tabLabel: "Penerimaan barang (PNR)", reportTitle: "BERITA PENERIMAAN BARANG", page: "pengadaan/", no: "PNR-{S}-{nnn}",
    orientation: "portrait", create: "Staff", approve: { check: "Team Leader", approve: "Team Leader" },
    sign: [["Diterima oleh", "Pelaksana / Gudang"], ["Diperiksa oleh", "Site Manager"], ["Mengetahui", "Pengadaan"]],
    intro: "Catat barang yang tiba di lokasi, cocokkan dengan PO, dan lampirkan foto. Status PO di daftar PO ikut berubah.",
    newLabel: "Catat penerimaan",
    list: [
      { label: "Tanggal", get: function (d) { return F.dateShort(d.data.date); } },
      { label: "PO", get: function (d) { var po = S.docs.get(d.data.po); return po ? docLink(po) : "—"; } },
      { label: "Vendor", get: function (d) { var po = S.docs.get(d.data.po); return esc(po ? po.data.vendor : ""); } }
    ],
    meta: function (d) { var po = S.docs.get(d.data.po); return [["REF. PO", po ? po.no : ""], ["VENDOR", po ? po.data.vendor : ""], ["TGL TERIMA", F.date(d.data.date)]]; },
    fields: [
      { key: "po", label: "Purchase Order", type: "doc", docType: "PO", required: true, where: function (d) { return d.status === "disetujui"; }, help: "Hanya PO yang sudah disetujui." },
      { key: "date", label: "Tanggal diterima", type: "date", required: true },
      { key: "items", label: "Barang diterima", type: "table", fixedRows: false, addLabel: "Tambah barang", seedLabel: "Isi dari PO",
        seed: function (d) { var po = S.docs.get(d.data.po); if (!po) { toast("Pilih PO dulu di kolom Purchase Order.", "warn"); return null; } return pnrRows(po, d); },
        columns: [
          { key: "nama", label: "Nama barang", type: "text", width: "26%" }, { key: "sat", label: "Sat.", type: "text", width: "7%" },
          { key: "volPesan", label: "Dipesan", type: "number" },
          { key: "sebelumnya", label: "Sudah diterima", type: "computed", format: "number", calc: function (r, d) { return priorReceived(d, r.nama); } },
          { key: "volTerima", label: "Diterima kini", type: "number" },
          { key: "sisa", label: "Sisa", type: "computed", format: "number", calc: function (r, d) { return Math.round((num(r.volPesan) - priorReceived(d, r.nama) - num(r.volTerima)) * 100) / 100; } },
          { key: "kondisi", label: "Kondisi", type: "select", options: ["Baik", "Rusak sebagian", "Tidak sesuai spesifikasi"], default: "Baik" }
        ] },
      { key: "foto", label: "Foto barang / surat jalan", type: "photos" },
      { key: "catatan", label: "Catatan", type: "textarea" }
    ],
    compute: function (d) {
      var x = d.data; if (!x.date) x.date = today();
      if (x.po && !(x.items || []).length && !x.itemsInit) { var po = S.docs.get(x.po); if (po) { x.items = pnrRows(po, d); x.itemsInit = true; } }
    },
    onChange: function (d, p) {
      if (p === "po") { var had = (d.data.items || []).length; d.data.itemsInit = false; var po = S.docs.get(d.data.po); if (po && !had) { d.data.items = pnrRows(po, d); d.data.itemsInit = true; later("PNR"); } }
    },
    afterRender: function (el, d, c, m) { MOUNTS.PNR = m; },
    validate: function (d) { var it = d.data.items || []; return it.some(function (r) { return num(r.volTerima) > 0; }) ? [] : ["volume diterima (minimal satu barang)"]; }
  });

  /* =========================================================
     D6 — INV, BYR, CC + cost control
     ========================================================= */
  function terminOf(i) { var l = terminList(); return i === "" || i == null ? null : l[+i] || null; }
  function syaratText(x) {
    var t = terminOf(x.termin); if (!t) return "";
    var o = x.opn && S.docs.get(x.opn), pr = o ? num(o.data.progress) : null;
    var s = "Syarat: " + (t.syarat || "—");
    if (t.progress) s += pr == null ? " · pilih opname untuk cek progres (≥ " + t.progress + "%)" : " · progres opname " + F.num(pr, 2) + "% " + (pr >= t.progress ? "≥" : "<") + " " + t.progress + "% → " + (pr >= t.progress ? "terpenuhi" : "belum terpenuhi");
    return s;
  }
  DF.define({
    type: "INV", title: "Tagihan Termin", tabLabel: "Tagihan termin (INV)", reportTitle: "INVOICE / SURAT TAGIHAN", page: "finance/", no: "INV-{S}-{nnn}",
    orientation: "portrait", create: "Staff", approve: { check: "Team Leader", approve: "Head" },
    sign: [["Dibuat oleh", "Finance"], ["Disetujui oleh", "Head Finance"]],
    intro: "Tagihan ke pemberi tugas per termin kontrak. Hanya tagihan yang disetujui masuk ke panel cost control.",
    newLabel: "Buat tagihan",
    list: [
      { label: "Tanggal", get: function (d) { return F.dateShort(d.data.date); } },
      { label: "Termin", get: function (d) { var t = terminOf(d.data.termin); return esc(t ? "T" + t.no + " " + t.label : "—"); } },
      { label: "Tagihan", num: true, get: function (d) { return F.rp(invTagihan(d.data)); } },
      { label: "Jatuh tempo", get: function (d) { return F.dateShort(d.data.jatuhTempo); } },
      { label: "Pembayaran", get: function (d) {
        var s = d.data.statusBayar || "Belum", late = s === "Belum" && d.data.jatuhTempo && d.data.jatuhTempo < today();
        return badge(s === "Lunas" ? "ok" : late ? "bad" : s === "Sebagian" ? "info" : "warn", late ? "Terlambat" : s); } }
    ],
    summary: function (d) { return F.rp(invTagihan(d.data)); },
    meta: function (d) { var t = terminOf(d.data.termin); return [["TERMIN", t ? "T" + t.no + " " + t.label : ""], ["JATUH TEMPO", F.date(d.data.jatuhTempo)]]; },
    fields: [
      { type: "section", label: "Tagihan" },
      { key: "termin", label: "Termin kontrak", type: "select", required: true, options: function () { return terminList().map(function (t, i) { return { value: i, label: "T" + t.no + " · " + t.label + " (" + t.pct + "%) — " + F.rp(t.value) }; }); },
        help: "Daftar termin berasal dari dokumen Kontrak (Perencanaan). Belum ada kontrak? Isi nilai manual di bawah." },
      { key: "kontrak", label: "Kontrak", type: "doc", docType: "KTR", readonly: true },
      { key: "opn", label: "Ref. opname (OPN)", type: "doc", docType: "OPN" },
      { key: "syaratInfo", label: "Cek syarat termin", type: "computed", full: true },
      { key: "date", label: "Tanggal tagihan", type: "date", required: true },
      { key: "jatuhTempo", label: "Jatuh tempo", type: "date", required: true },
      { type: "section", label: "Nilai & pajak" },
      { key: "nilai", label: "Nilai termin", type: "money", required: true, help: "Terisi dari termin; boleh diubah." },
      { key: "dpp", label: "DPP", type: "computed", format: "money" },
      { key: "ppnPct", label: "PPN (%)", type: "percent" }, { key: "pphPct", label: "PPh 4(2) jasa konstruksi (%)", type: "percent" },
      { key: "ppnNilai", label: "PPN", type: "computed", format: "money" }, { key: "pphNilai", label: "PPh 4(2) dipotong klien", type: "computed", format: "money" },
      { key: "tagihan", label: "Jumlah tagihan (DPP + PPN)", type: "computed", format: "money" }, { key: "neto", label: "Neto diterima (tagihan − PPh)", type: "computed", format: "money" },
      { key: "rekening", label: "Rekening tujuan pembayaran", type: "text", full: true, placeholder: "mis. Bank … a.n. … no. …" },
      { type: "section", label: "Pembayaran dari klien" },
      { key: "statusBayar", label: "Status pembayaran", type: "select", options: ["Belum", "Sebagian", "Lunas"], default: "Belum" },
      { key: "diterima", label: "Jumlah diterima", type: "money", show: function (d) { return d.data.statusBayar === "Sebagian"; } },
      { key: "tglBayar", label: "Tanggal diterima", type: "date", show: function (d) { return d.data.statusBayar && d.data.statusBayar !== "Belum"; } },
      { key: "catatan", label: "Catatan", type: "textarea" }
    ],
    init: function (d) { d.data.statusBayar = "Belum"; d.data.ppnPct = 11; d.data.pphPct = 1.75; },
    compute: function (d) {
      var x = d.data; if (!x.date) x.date = today();
      if (!x.jatuhTempo) x.jatuhTempo = addDays(x.date, 14);
      if (x.termin !== "" && x.termin != null) x.termin = +x.termin;
      var t = terminOf(x.termin);
      if (t && (x.nilai === undefined || x.nilai === "" || x.nilai === null)) x.nilai = t.value;
      var k = ktrDoc(); if (k && !x.kontrak) x.kontrak = k.id;
      if (x.ppnPct == null || x.ppnPct === "") x.ppnPct = 11;
      if (x.pphPct == null || x.pphPct === "") x.pphPct = 1.75;
      if (!x.statusBayar) x.statusBayar = "Belum";
      x.dpp = num(x.nilai); x.ppnNilai = round(x.dpp * num(x.ppnPct) / 100); x.pphNilai = round(x.dpp * num(x.pphPct) / 100);
      x.tagihan = x.dpp + x.ppnNilai; x.neto = x.tagihan - x.pphNilai;
      x.syaratInfo = syaratText(x);
    },
    onChange: function (d, p) {
      var x = d.data;
      if (p === "termin") { var t = terminOf(x.termin); if (t) x.nilai = t.value; if (!x.opn) { var o = approved("OPN")[0]; if (o) { x.opn = o.id; later("INV"); } } }
      if (p === "date") x.jatuhTempo = addDays(x.date, 14);
    },
    actions: [
      { label: "Kirim tagihan via WhatsApp", show: function (d) { return num(d.data.nilai) > 0; },
        run: function (d) { waOpen(clientPhone(), invWaText(d)); } }
    ],
    afterRender: function (el, d, c, m) { MOUNTS.INV = m; },
    report: function (d, c) {
      var x = d.data, p = c.project || {}, t = terminOf(x.termin), k = x.kontrak && S.docs.get(x.kontrak), o = x.opn && S.docs.get(x.opn);
      var uraian = "Pembayaran " + (t ? "termin " + t.no + " (" + t.label + (t.pct ? ", " + F.num(t.pct, 2) + "%" : "") + ")" : "termin") + " pekerjaan " + (p.name || "");
      var rows = [["1", esc(uraian), F.num(x.dpp)], ["2", "PPN " + F.num(x.ppnPct, 2) + "%", F.num(x.ppnNilai)]];
      var foot = [[{ s: 2, h: "JUMLAH TAGIHAN", c: "num" }, { h: F.num(x.tagihan), c: "num" }],
        [{ s: 2, h: "Dipotong PPh 4(2) " + F.num(x.pphPct, 2) + "% (disetor pemberi tugas)", c: "num" }, { h: "(" + F.num(x.pphNilai) + ")", c: "num" }],
        [{ s: 2, h: "NETO YANG DIBAYARKAN", c: "num" }, { h: F.num(x.neto), c: "num" }]];
      return '<p>Kepada Yth.<br><strong>' + esc(p.client || "Pemberi tugas") + "</strong></p>" +
        kv([["No. kontrak", k ? k.no : ""], ["Ref. opname", o ? o.no : ""], ["Tanggal tagihan", F.date(x.date)], ["Jatuh tempo", F.date(x.jatuhTempo)], ["Syarat termin", x.syaratInfo ? x.syaratInfo.replace(/^Syarat: /, "") : ""]]) +
        rtable([{ l: "No", w: "6%", c: "ctr" }, { l: "Uraian" }, { l: "Jumlah (Rp)", w: "22%", c: "num" }], rows, foot, "Rincian tagihan") +
        terbilangLine(x.neto) +
        (x.rekening ? '<p class="report__note"><strong>Pembayaran ke:</strong> ' + esc(x.rekening) + "</p>" : "") +
        (x.catatan ? '<div class="report__text"><strong>Catatan</strong><p>' + esc(x.catatan).replace(/\n/g, "<br>") + "</p></div>" : "") +
        '<p class="report__note">Mohon pembayaran dilakukan paling lambat pada tanggal jatuh tempo. Terima kasih atas kepercayaan Anda.</p>';
    }
  });

  var BYR_KATEGORI = [
    { value: "Material", label: "Material" },
    { value: "Alat", label: "Alat & Sewa" },
    { value: "SMKK (K3)", label: "SMKK (K3 & Keselamatan Kerja)" },
    { value: "Subkon", label: "Subkon / Spesialis" },
    { value: "Umum", label: "Umum & Operasional" },
    { value: "Upah", label: "Upah (lama — gunakan Opname Tukang BYT)" }
  ];
  function secOfWbs(wbs) {
    if (!wbs || !window.DACalc) return "";
    var hit = DACalc.rabItems().filter(function (it) { return it.wbs === wbs; })[0];
    return hit ? hit.sec : "";
  }
  function wbsItemMap() {
    var m = {};
    if (window.DACalc) DACalc.rabItems().forEach(function (it) { m[it.wbs] = it; });
    return m;
  }

  DF.define({
    type: "BYR", title: "Pengeluaran Material, Alat & SMKK", tabLabel: "Material, Alat & SMKK (BYR)", reportTitle: "BUKTI PENGELUARAN PROYEK", page: "finance/pengeluaran/", no: "BYR-{S}-{nnn}",
    orientation: "portrait", create: "Staff", approve: { check: "Team Leader", approve: "Head" }, titleField: false, headFilters: true,
    sign: [["Dibuat oleh", "Finance"], ["Diperiksa oleh", "Team Leader"], ["Disetujui oleh", "Head"]],
    intro: "Catat pengeluaran material, alat, SMKK (K3), subkon, atau operasional proyek. Untuk upah/opname tukang gunakan tab Opname Tukang (BYT). Pengeluaran tanpa Kategori RAB tetap dihitung dalam total pengeluaran pekerjaan.",
    newLabel: "Catat pengeluaran (Material/SMKK)",
    list: [
      { label: "Tanggal", filter: "date", val: function (d) { return String(d.data.date || "").slice(0, 10) + " " + F.dateShort(d.data.date); }, sortVal: function (d) { return String(d.data.date || ""); }, get: function (d) { return F.dateShort(d.data.date); } },
      { label: "Kategori", filter: "select", val: function (d) { return d.data.kategori || "Umum"; }, get: function (d) {
        var k = d.data.kategori || "Umum";
        var tone = k === "SMKK (K3)" ? "info" : k === "Material" ? "ok" : k === "Alat" ? "warn" : "neutral";
        return badge(tone, k);
      } },
      { label: "Seksi RAB", filter: "select", val: function (d) { return d.data.seksi || "Belum alokasi"; }, get: function (d) {
        return d.data.seksi ? esc(d.data.seksi) : badge("warn", "Belum alokasi");
      } },
      { label: "Keterangan", filter: "text", val: function (d) { return (d.data.unconfirmed ? "Perlu Konfirmasi " : "") + (d.data.penerima || "") + " " + (d.data.noNota || "") + " " + (d.data.ket || ""); }, get: function (d) {
        var flag = d.data.unconfirmed ? badge("bad", "Perlu Konfirmasi") + " " : "";
        return flag + esc((d.data.penerima ? d.data.penerima + " — " : "") + (d.data.ket || ""));
      } },
      { label: "Bukti", filter: "select", val: function (d) { return (d.data.bukti || []).length ? "Ada bukti" : "Belum ada"; }, sortVal: function (d) { return (d.data.bukti || []).length; }, get: function (d) { var n = (d.data.bukti || []).length; return n ? badge("ok", n + " file") : '<span class="muted small">—</span>'; } },
      { label: "Nilai", num: true, filter: "num", sortVal: function (d) { return num(d.data.nilai); }, get: function (d) { return F.rp(d.data.nilai); } }
    ],
    summary: function (d) { return (d.data.unconfirmed ? "[Perlu Konfirmasi] " : "") + (d.data.kategori || "") + " · " + F.rp(d.data.nilai); },
    meta: function (d) { return [["TANGGAL", F.date(d.data.date)], ["KATEGORI", d.data.kategori || ""], ["NO. NOTA", d.data.noNota || ""]]; },
    fields: [
      { key: "unconfirmed", label: "Belum dikonfirmasi (simpan sementara dari Scan Nota AI — hilangkan centang setelah data diverifikasi)", type: "checkbox", full: true, print: false, show: function (d) { return !!d.data.unconfirmed; }, help: "Dokumen ini disimpan sementara dari Scan Nota AI dan berlabel merah di Jurnal Proyek. Periksa nominal/vendor/kategori lalu hilangkan centang ini dan simpan." },
      { key: "date", label: "Tanggal", type: "date", required: true },
      { key: "kategori", label: "Kategori pengeluaran", type: "select", required: true, options: BYR_KATEGORI, default: "Material" },
      { key: "noNota", label: "No. nota / invoice supplier", type: "text", placeholder: "mis. INV-2026-0042" },
      { key: "po", label: "Ref. PO", type: "doc", docType: "PO", where: function (d) { return d.status === "disetujui"; } },
      { key: "wbs", label: "Item pekerjaan RAB (opsional)", type: "wbs", help: "Otomatis mengisi Kategori/Seksi RAB." },
      { key: "seksi", label: "Kategori / Seksi RAB (Cost Control)", type: "select", options: function () { return rabSections(); }, empty: "— belum dialokasikan (tetap masuk total pengeluaran) —", help: "Boleh dikosongkan dulu jika belum jelas kategori RAB-nya; tetap dihitung pada total pengeluaran pekerjaan." },
      { key: "penerima", label: "Dibayarkan kepada (Toko / Vendor / Penerima)", type: "text", list: vendorNames },
      { key: "nilai", label: "Nilai pengeluaran", type: "money", required: true },
      { key: "cek3Way", label: "Verifikasi 3-Way Match (PO vs PNR vs Bayar)", type: "computed", full: true, print: false, show: function (d) { return !!d.data.po; } },
      { key: "ket", label: "Uraian / rincian barang", type: "textarea" },
      { key: "bukti", label: "Bukti invoice / nota (foto / PDF)", type: "files", accept: "image/*,application/pdf" }
    ],
    compute: function (d) {
      var x = d.data; if (!x.date) x.date = today();
      if (!x.kategori) x.kategori = "Material";
      if (x.wbs && !x.seksi) x.seksi = secOfWbs(x.wbs);
      if (x.uph) { var u = S.docs.get(x.uph); if (u && u.data.abs) x.abs = u.data.abs; }
      if (x.po) {
        var po = S.docs.get(x.po);
        if (po) {
          var r = poRecv(po), tot = num(po.data.total), recvVal = round(tot * r.pct), prevPaid = poPaid(po.id, d.id), afterPaid = prevPaid + num(x.nilai);
          if (afterPaid > tot * 1.005) x.cek3Way = "⚠ PERINGATAN: Total bayar (" + F.rp(afterPaid) + ") melebihi nilai PO (" + F.rp(tot) + ")!";
          else if (afterPaid > recvVal * 1.01 + 1000 && r.pct < 0.999) x.cek3Way = "⚠ PERINGATAN: Total bayar (" + F.rp(afterPaid) + ") melebihi nilai barang diterima PNR (" + F.rp(recvVal) + " · " + Math.round(r.pct * 100) + "%). Pastikan ini memang DP/tempo.";
          else x.cek3Way = "OK · PO " + F.rp(tot) + " · Diterima PNR " + Math.round(r.pct * 100) + "% (" + F.rp(recvVal) + ") · Bayar sebelum ini " + F.rp(prevPaid) + ".";
        }
      } else x.cek3Way = "";
    },
    onChange: function (d, p) {
      var x = d.data;
      if (p === "wbs" && x.wbs) { var sc = secOfWbs(x.wbs); if (sc) x.seksi = sc; }
      if (p === "po" && x.po) { var po = S.docs.get(x.po); if (po) { if (!num(x.nilai)) x.nilai = num(po.data.total); x.kategori = "Material"; if (!x.penerima) x.penerima = po.data.vendor; } }
      if (p === "uph" && x.uph) { var u = S.docs.get(x.uph); if (u) { if (!num(x.nilai)) x.nilai = num(u.data.total); x.kategori = "Upah"; if (!x.seksi) x.seksi = uphSeksi(u); } }
    },
    validate: function (d) { return (d.data.unconfirmed || num(d.data.nilai) > 0) ? [] : ["nilai harus lebih dari 0"]; }
  });

  /* ---- BYT: Pengeluaran Opname Tukang terpisah (Harian OH / Borongan Progres %) ---- */
  function bytHarianFromSource(d) {
    var x = d.data || {};
    if (x.uph) {
      var u = S.docs.get(x.uph);
      if (u && u.data && (u.data.rows || []).length) {
        return (u.data.rows || []).map(function (r) {
          var oh = num(r.oh), up = num(r.upah);
          return { nama: r.nama || "", keahlian: r.keahlian || "", oh: oh, upah: up, lembur: 0, jumlah: round(oh * up) };
        });
      }
    }
    if (x.abs) {
      var a = S.docs.get(x.abs);
      if (a && a.data && (a.data.rows || []).length) {
        return (a.data.rows || []).map(function (r) {
          var oh = num(r.oh), up = num(r.upah);
          return { nama: r.nama || "", keahlian: r.jenis || "", oh: oh, upah: up, lembur: 0, jumlah: round(oh * up) };
        });
      }
    }
    return [];
  }
  function bytPekerjaNames() {
    try { return pkjAll().map(function (k) { return k.data.nama; }).filter(Boolean); } catch (e) { return []; }
  }
  function bytBoronganCalc(r) {
    var nk = round(num(r.vol) * num(r.harga));
    var pk = Math.max(0, num(r.progKini));
    var pl = Math.max(0, num(r.progLalu));
    var kum = Math.round(Math.min(100, pl + pk) * 100) / 100;
    var kini = round(nk * pk / 100);
    return { nilaiKontrak: nk, progKum: kum, nilaiKini: kini };
  }
  function bytOpenKasbon(nama, selfId) {
    if (!nama) return [];
    if (window.DAPlus && DAPlus.kasbonOpen) return DAPlus.kasbonOpen(nama, selfId);
    var q = norm(nama);
    var used = {};
    ["MDR", "BYT"].forEach(function (tp) {
      S.docs.list({ type: tp, where: function (m) { return m.id !== selfId && m.status !== "dikembalikan" && m.status !== "ditolak"; } }).forEach(function (m) {
        ((m.data && m.data.kasbonIds) || []).forEach(function (id) { used[id] = 1; });
      });
    });
    return S.docs.list({ type: "KSB", status: ["disetujui"], where: function (k) { return norm(k.data && k.data.nama) === q && !used[k.id]; } });
  }
  function bytMdrOverlap(d) {
    var x = d.data || {};
    if (x.skema !== "Borongan (Progres %)") return "";
    var mandorQ = norm(x.penerima);
    var wbsSet = {};
    (x.boronganRows || []).forEach(function (r) { if (r && r.wbs) wbsSet[r.wbs] = 1; });
    var hits = S.docs.list({ type: "MDR", where: function (m) { return m.status !== "dikembalikan" && m.status !== "ditolak"; } }).filter(function (m) {
      var mx = m.data || {};
      if (mandorQ && norm(mx.mandor) === mandorQ) return true;
      return (mx.rows || []).some(function (r) { return r && r.wbs && wbsSet[r.wbs]; });
    });
    if (!hits.length) return "";
    return "⚠ Perhatian: Sudah ada Opname Mandor Borongan (MDR) aktif untuk mandor/item RAB yang sama (" + hits.slice(0, 3).map(function (m) { return m.no; }).join(", ") + "). Pastikan tidak terjadi pencatatan ganda antara BYT Borongan dan MDR.";
  }

  DF.define({
    type: "BYT", title: "Opname & Pengeluaran Tukang", tabLabel: "Opname Tukang (BYT)", reportTitle: "OPNAME & PEMBAYARAN TUKANG", page: "finance/pengeluaran/", no: "BYT-{S}-{nnn}",
    orientation: "landscape", create: "Staff", approve: { check: "Team Leader", approve: "Head" }, titleField: false, headFilters: true,
    sign: [["Dibuat oleh", "Site Manager / Pelaksana"], ["Diperiksa oleh", "Team Leader / Finance"], ["Disetujui oleh", "Head Finance"]],
    intro: "Pengeluaran khusus tenaga kerja / opname tukang terpisah dari material. Pilih skema Harian (OH) atau Borongan berdasarkan % progres pekerjaan, lengkap dengan potongan kasbon (tersambung otomatis ke KSB) & retensi.",
    newLabel: "Catat opname tukang",
    list: [
      { label: "Tanggal", filter: "date", val: function (d) { return String(d.data.date || "").slice(0, 10) + " " + F.dateShort(d.data.date); }, sortVal: function (d) { return String(d.data.date || ""); }, get: function (d) { return F.dateShort(d.data.date); } },
      { label: "Skema", filter: "select", val: function (d) { return d.data.skema === "Borongan (Progres %)" ? "Borongan (%)" : "Harian (OH)"; }, get: function (d) { return badge(d.data.skema === "Borongan (Progres %)" ? "info" : "ok", d.data.skema === "Borongan (Progres %)" ? "Borongan (%)" : "Harian (OH)"); } },
      { label: "Mandor / Penerima", filter: "text", val: function (d) { return (d.data.penerima || "") + " " + (d.data.periode || ""); }, get: function (d) { return esc(d.data.penerima || "—") + (d.data.periode ? '<br><span class="muted small">' + esc(d.data.periode) + "</span>" : ""); } },
      { label: "Seksi RAB", filter: "select", val: function (d) { return d.data.seksi || "Belum alokasi"; }, get: function (d) { return d.data.seksi ? esc(d.data.seksi) : badge("warn", "Belum alokasi"); } },
      { label: "Bukti", filter: "select", val: function (d) { return (d.data.bukti || []).length ? "Ada bukti" : "Belum ada"; }, sortVal: function (d) { return (d.data.bukti || []).length; }, get: function (d) { var n = (d.data.bukti || []).length; return n ? badge("ok", n + " file") : '<span class="muted small">—</span>'; } },
      { label: "Neto Bayar", num: true, filter: "num", sortVal: function (d) { return num(d.data.nilai); }, get: function (d) { return F.rp(d.data.nilai); } }
    ],
    summary: function (d) { return (d.data.skema || "Harian") + " · " + (d.data.penerima || "") + " · " + F.rp(d.data.nilai); },
    meta: function (d) { return [["TANGGAL", F.date(d.data.date)], ["SKEMA", d.data.skema || "Harian (OH)"], ["MANDOR / PENERIMA", d.data.penerima || ""], ["PERIODE", d.data.periode || ""]]; },
    fields: [
      { type: "section", label: "Identitas opname tukang" },
      { key: "date", label: "Tanggal opname / pembayaran", type: "date", required: true },
      { key: "skema", label: "Skema pembayaran tukang", type: "select", required: true, options: ["Harian (OH)", "Borongan (Progres %)"], default: "Harian (OH)" },
      { key: "penerima", label: "Mandor / Kepala tukang / Penerima", type: "text", required: true, list: bytPekerjaNames, placeholder: "Nama mandor / kepala regu" },
      { key: "periode", label: "Periode / minggu pekerjaan", type: "text", placeholder: "mis. Minggu 7 (12–18 Des 2026)" },
      { key: "seksi", label: "Kategori / Seksi RAB (Cost Control)", type: "select", options: function () { return rabSections(); }, empty: "— belum dialokasikan / ikut item WBS borongan —", help: "Untuk skema Borongan, item WBS pada tabel otomatis mengalokasikan biaya ke Kategori RAB terkait." },
      { key: "abs", label: "Ref. Absensi (ABS)", type: "doc", docType: "ABS", show: function (d) { return d.data.skema !== "Borongan (Progres %)"; } },
      { key: "uph", label: "Ref. Upah Mingguan (UPH)", type: "doc", docType: "UPH", show: function (d) { return d.data.skema !== "Borongan (Progres %)"; } },
      { key: "cekMdr", label: "Pengecekan duplikasi borongan (MDR)", type: "computed", full: true, print: false, show: function (d) { return !!(d.data.skema === "Borongan (Progres %)" && d.data.cekMdr); } },
      { type: "section", label: "Rincian pekerjaan & upah" },
      { key: "harianRows", label: "Daftar upah tukang harian (OH)", type: "table", addLabel: "Tambah tukang", seedLabel: "Isi dari ABS / UPH", totals: ["jumlah"],
        show: function (d) { return d.data.skema !== "Borongan (Progres %)"; },
        seed: function (d) { var rows = bytHarianFromSource(d); if (!rows.length) { toast("Pilih Ref. Absensi (ABS) atau Ref. Upah (UPH) terlebih dulu.", "warn"); return null; } return rows; },
        columns: [
          { key: "nama", label: "Nama tukang", type: "text", width: "26%", list: bytPekerjaNames },
          { key: "keahlian", label: "Posisi / keahlian", type: "text", width: "20%" },
          { key: "oh", label: "Hari Kerja (OH)", type: "number" },
          { key: "upah", label: "Upah / hari", type: "money" },
          { key: "lembur", label: "Lembur / bonus", type: "money" },
          { key: "jumlah", label: "Jumlah", type: "computed", format: "money", calc: function (r) { return round(num(r.oh) * num(r.upah) + num(r.lembur)); } }
        ] },
      { key: "boronganRows", label: "Opname borongan berdasarkan % progres", type: "table", addLabel: "Tambah item borongan", totals: ["nilaiKontrak", "nilaiKini"],
        show: function (d) { return d.data.skema === "Borongan (Progres %)"; },
        columns: [
          { key: "wbs", label: "Item RAB (opsional)", type: "wbs", width: "16%" },
          { key: "uraian", label: "Uraian pekerjaan borongan", type: "text", width: "22%" },
          { key: "sat", label: "Sat.", type: "text", width: "6%" },
          { key: "vol", label: "Vol. kontrak", type: "number" },
          { key: "harga", label: "Harga Satuan Borongan", type: "money" },
          { key: "nilaiKontrak", label: "Nilai kontrak", type: "computed", format: "money", calc: function (r) { return bytBoronganCalc(r).nilaiKontrak; } },
          { key: "progLalu", label: "Prog. lalu %", type: "percent" },
          { key: "progKini", label: "Prog. kini %", type: "percent" },
          { key: "progKum", label: "Kumulatif %", type: "computed", format: "percent", calc: function (r) { return bytBoronganCalc(r).progKum; } },
          { key: "nilaiKini", label: "Opname kini", type: "computed", format: "money", calc: function (r) { return bytBoronganCalc(r).nilaiKini; } }
        ] },
      { type: "section", label: "Ringkasan, potongan & bukti" },
      { key: "bruto", label: "Total opname bruto", type: "computed", format: "money" },
      { key: "potongKsbAuto", label: "Potong kasbon (KSB) terbuka otomatis untuk penerima ini", type: "checkbox", help: "Menautkan dokumen KSB disetujui milik mandor/penerima agar tidak terpotong dua kali di Opname Mandor (MDR)." },
      { key: "kasbonInfo", label: "Kasbon (KSB) tertaut", type: "computed", full: true, print: false, show: function (d) { return !!d.data.kasbonInfo; } },
      { key: "potKasbon", label: "Potongan kasbon", type: "money", readonlyIf: function (d) { return !!d.data.potongKsbAuto; } },
      { key: "retensiPct", label: "Retensi mandor (%)", type: "percent", show: function (d) { return d.data.skema === "Borongan (Progres %)"; } },
      { key: "potRetensi", label: "Potongan retensi", type: "computed", format: "money", show: function (d) { return d.data.skema === "Borongan (Progres %)"; } },
      { key: "nilai", label: "Neto dibayarkan", type: "computed", format: "money" },
      { key: "ket", label: "Catatan lapangan / serah terima", type: "textarea" },
      { key: "bukti", label: "Bukti tanda terima / foto progres opname (foto / PDF)", type: "files", accept: "image/*,application/pdf" }
    ],
    init: function (d) {
      d.data.skema = d.data.skema || "Harian (OH)";
      d.data.retensiPct = d.data.retensiPct != null ? d.data.retensiPct : 5;
    },
    compute: function (d) {
      var x = d.data;
      if (!x.date) x.date = today();
      if (!x.skema) x.skema = "Harian (OH)";
      var isBor = x.skema === "Borongan (Progres %)";
      if (!isBor) {
        if ((x.uph || x.abs) && !(x.harianRows || []).length && !x.rowsInit) {
          var seeded = bytHarianFromSource(d);
          if (seeded.length) { x.harianRows = seeded; x.rowsInit = true; }
        }
        if (x.uph) {
          var u = S.docs.get(x.uph);
          if (u) {
            if (!x.seksi) x.seksi = uphSeksi(u);
            if (!x.periode && u.data.week) x.periode = "Minggu " + u.data.week;
          }
        }
        x.bruto = round(sum(x.harianRows, function (r) { return round(num(r.oh) * num(r.upah) + num(r.lembur)); }));
        x.potRetensi = 0;
        x.cekMdr = "";
      } else {
        var wm = wbsItemMap();
        (x.boronganRows || []).forEach(function (r) {
          if (r && r.wbs && wm[r.wbs]) {
            if (!r.uraian) r.uraian = wm[r.wbs].name;
            if (!r.sat) r.sat = wm[r.wbs].unit;
            if (!(num(r.vol) > 0)) r.vol = num(wm[r.wbs].vol);
          }
        });
        x.bruto = round(sum(x.boronganRows, function (r) { return bytBoronganCalc(r).nilaiKini; }));
        x.potRetensi = round(x.bruto * num(x.retensiPct) / 100);
        x.cekMdr = bytMdrOverlap(d);
      }
      var openKsbs = bytOpenKasbon(x.penerima, d.id);
      if (x.potongKsbAuto) {
        x.kasbonIds = openKsbs.map(function (k) { return k.id; });
        x.potKasbon = round(sum(openKsbs, function (k) { return k.data.nilai; }));
        x.kasbonInfo = openKsbs.length
          ? "Otomatis melunasi " + openKsbs.length + " kasbon: " + openKsbs.map(function (k) { return k.no + " (" + F.rp(k.data.nilai) + ")"; }).join(", ")
          : "Tidak ada kasbon (KSB) terbuka atas nama " + (x.penerima || "penerima ini") + ".";
      } else {
        x.kasbonIds = [];
        x.kasbonInfo = openKsbs.length
          ? "Tersedia " + openKsbs.length + " kasbon (KSB) disetujui belum dipotong: " + openKsbs.map(function (k) { return k.no + " (" + F.rp(k.data.nilai) + ")"; }).join(", ") + " — centang potong otomatis di atas untuk menautkannya."
          : "";
      }
      x.nilai = Math.max(0, round(x.bruto - num(x.potKasbon) - num(x.potRetensi)));
    },
    onChange: function (d, p) {
      var x = d.data;
      if (p === "uph" || p === "abs") {
        var had = (x.harianRows || []).length;
        x.rowsInit = false;
        var seeded = bytHarianFromSource(d);
        if (!had && seeded.length) { x.harianRows = seeded; x.rowsInit = true; later("BYT"); }
      }
    },
    afterRender: function (el, d, c, m) { MOUNTS.BYT = m; },
    validate: function (d) {
      var x = d.data, m = [];
      if (x.skema === "Borongan (Progres %)") {
        if (!(x.boronganRows || []).length) m.push("minimal satu item pekerjaan borongan");
      } else {
        if (!(x.harianRows || []).length) m.push("minimal satu baris tukang harian");
      }
      if (!(num(x.bruto) > 0)) m.push("total opname bruto harus lebih dari 0");
      return m;
    },
    report: function (d, c) {
      var x = d.data, isBor = x.skema === "Borongan (Progres %)";
      var head = kv([
        ["Tanggal", F.date(x.date)],
        ["Skema pembayaran", x.skema || "Harian (OH)"],
        ["Mandor / Penerima", x.penerima],
        ["Periode", x.periode],
        ["Kategori / Seksi RAB", x.seksi || "Belum dialokasikan"]
      ]);
      var tbl = "";
      if (isBor) {
        var rowsB = (x.boronganRows || []).map(function (r, i) {
          var bc = bytBoronganCalc(r);
          return [String(i + 1), esc((r.wbs ? "[" + r.wbs + "] " : "") + (r.uraian || "")), esc(r.sat || ""), F.num(r.vol, 2), F.num(r.harga), F.num(bc.nilaiKontrak), F.num(r.progLalu, 1) + "%", F.num(r.progKini, 1) + "%", F.num(bc.progKum, 1) + "%", F.num(bc.nilaiKini)];
        });
        var colsB = [
          { l: "No", w: "4%", c: "ctr" }, { l: "Uraian Pekerjaan Borongan" }, { l: "Sat", w: "6%", c: "ctr" },
          { l: "Vol", w: "8%", c: "num" }, { l: "HS (Rp)", w: "11%", c: "num" }, { l: "Kontrak (Rp)", w: "12%", c: "num" },
          { l: "Lalu", w: "7%", c: "num" }, { l: "Kini", w: "7%", c: "num" }, { l: "Kum.", w: "7%", c: "num" }, { l: "Opname Kini (Rp)", w: "13%", c: "num" }
        ];
        var footB = [[{ s: 9, h: "TOTAL OPNAME BRUTO", c: "num" }, { h: F.num(x.bruto), c: "num" }]];
        if (num(x.potKasbon) > 0) footB.push([{ s: 9, h: "POTONGAN KASBON", c: "num" }, { h: "(" + F.num(x.potKasbon) + ")", c: "num" }]);
        if (num(x.potRetensi) > 0) footB.push([{ s: 9, h: "RETENSI MANDOR (" + F.num(x.retensiPct, 1) + "%)", c: "num" }, { h: "(" + F.num(x.potRetensi) + ")", c: "num" }]);
        footB.push([{ s: 9, h: "NETO DIBAYARKAN", c: "num" }, { h: "<strong>" + F.num(x.nilai) + "</strong>", c: "num" }]);
        tbl = rtable(colsB, rowsB, footB, "Rincian Opname Pekerjaan Borongan (Progres %)");
      } else {
        var rowsH = (x.harianRows || []).map(function (r, i) {
          var j = round(num(r.oh) * num(r.upah) + num(r.lembur));
          return [String(i + 1), esc(r.nama || ""), esc(r.keahlian || ""), F.num(r.oh, 2), F.num(r.upah), F.num(r.lembur), F.num(j), ""];
        });
        var colsH = [
          { l: "No", w: "5%", c: "ctr" }, { l: "Nama Tukang / Pekerja" }, { l: "Posisi / Keahlian", w: "18%" },
          { l: "OH", w: "8%", c: "num" }, { l: "Upah / Hari (Rp)", w: "13%", c: "num" }, { l: "Lembur (Rp)", w: "12%", c: "num" },
          { l: "Jumlah (Rp)", w: "14%", c: "num" }, { l: "Paraf", w: "12%" }
        ];
        var footH = [[{ s: 6, h: "TOTAL UPAH BRUTO", c: "num" }, { h: F.num(x.bruto), c: "num" }, { h: "" }]];
        if (num(x.potKasbon) > 0) footH.push([{ s: 6, h: "POTONGAN KASBON", c: "num" }, { h: "(" + F.num(x.potKasbon) + ")", c: "num" }, { h: "" }]);
        footH.push([{ s: 6, h: "NETO DIBAYARKAN", c: "num" }, { h: "<strong>" + F.num(x.nilai) + "</strong>", c: "num" }, { h: "" }]);
        tbl = rtable(colsH, rowsH, footH, "Daftar Upah Tukang Harian (OH)");
      }
      var filesHtml = (x.bukti || []).length
        ? '<p class="report__note"><strong>Lampiran bukti (' + x.bukti.length + ' berkas):</strong> ' + x.bukti.map(function (f) { return esc(f.name || "Lampiran"); }).join(", ") + ".</p>"
        : "";
      return head + tbl + terbilangLine(x.nilai) +
        (x.ket ? '<div class="report__text"><strong>Catatan lapangan</strong><p>' + esc(x.ket).replace(/\n/g, "<br>") + "</p></div>" : "") +
        filesHtml;
    }
  });

  /* ---- cost control ---- */
  function allocPO(po, amountTotal, secs, un, field) {
    var items = DACalc.rabItems(), sub = sum(po.data.items, function (r) { return r.jumlah; });
    var fac = sub ? amountTotal / sub : 0;
    function secOf(w) { var it = items.filter(function (i) { return i.wbs === w; })[0]; return it && secs[it.sec] ? secs[it.sec] : null; }
    if (!sub) { un[field] += amountTotal; return; }
    (po.data.items || []).forEach(function (r) { (secOf(r.wbs) || un)[field] += num(r.jumlah) * fac; });
  }
  function docPool(type, includePending) {
    if (!includePending) return approved(type);
    return S.docs.list({ type: type, where: function (d) { return d.status !== "dikembalikan" && d.status !== "ditolak"; } });
  }
  function costSummary(opts) {
    opts = opts || {};
    var inc = !!opts.includePending;
    var items = DACalc.rabItems(), secs = {}, order = [], byWbs = {};
    items.forEach(function (it) {
      byWbs[it.wbs] = it;
      var s = secs[it.sec] || (secs[it.sec] = { kode: it.sec, nama: it.secName, rab: 0, rap: 0, komitmen: 0, openKomitmen: 0, realisasi: 0, exposure: 0, sisa: 0 });
      if (order.indexOf(it.sec) < 0) order.push(it.sec);
      s.rab += num(it.jml); s.rap += num(it.jmlRAP);
    });
    var un = { kode: "—", nama: "Belum dialokasikan ke kategori RAB", rab: 0, rap: 0, komitmen: 0, openKomitmen: 0, realisasi: 0, exposure: 0, sisa: 0, isUnallocated: true };
    var breakdown = { materialAlat: 0, tukang: 0, smkk: 0, subkonUmum: 0, kasKecil: 0, unallocated: 0, allocated: 0, pendingTotal: 0, pendingCount: 0 };

    // Hitung pengeluaran yang masih draf / proses (untuk indikator selalu terlihat)
    ["BYR", "BYT"].forEach(function (tp) {
      S.docs.list({ type: tp, status: ["draf", "diajukan", "diperiksa"] }).forEach(function (d) {
        breakdown.pendingTotal += num(d.data && d.data.nilai);
        breakdown.pendingCount++;
      });
    });
    S.docs.list({ type: "KAS", status: ["draf", "diajukan", "diperiksa"] }).forEach(function (d) {
      var v = num(d.data && d.data.keluar);
      if (v > 0) { breakdown.pendingTotal += v; breakdown.pendingCount++; }
    });

    var byrs = docPool("BYR", inc), byts = docPool("BYT", inc), kass = docPool("KAS", inc), mdrs = docPool("MDR", inc), lbrs = docPool("LBR", inc), poPaidMap = {};
    ["MDR", "LBR"].forEach(function (tp) {
      S.docs.list({ type: tp, status: ["draf", "diajukan", "diperiksa"] }).forEach(function (d) {
        var v = tp === "MDR" ? num(d.data && d.data.bruto) : num(d.data && d.data.total);
        if (v > 0) { breakdown.pendingTotal += v; breakdown.pendingCount++; }
      });
    });
    byrs.forEach(function (b) {
      var x = b.data || {}, v = num(x.nilai);
      if (!v) return;
      if (x.po) poPaidMap[x.po] = (poPaidMap[x.po] || 0) + v;
      var kat = x.kategori || "Umum";
      if (kat === "Material" || kat === "Alat") breakdown.materialAlat += v;
      else if (kat === "SMKK (K3)") breakdown.smkk += v;
      else if (kat === "Upah") breakdown.tukang += v;
      else breakdown.subkonUmum += v;

      var secKey = (x.wbs && byWbs[x.wbs] && byWbs[x.wbs].sec) || x.seksi;
      if (secKey && secs[secKey]) { secs[secKey].realisasi += v; breakdown.allocated += v; }
      else if (x.po && S.docs.get(x.po)) {
        var beforeUn = un.realisasi;
        allocPO(S.docs.get(x.po), v, secs, un, "realisasi");
        var addedUn = un.realisasi - beforeUn;
        breakdown.unallocated += addedUn;
        breakdown.allocated += (v - addedUn);
      } else {
        un.realisasi += v;
        breakdown.unallocated += v;
      }
    });

    byts.forEach(function (b) {
      var x = b.data || {}, v = num(x.bruto || x.nilai);
      if (!v) return;
      breakdown.tukang += v;
      if (x.skema === "Borongan (Progres %)" && (x.boronganRows || []).length) {
        var bRows = x.boronganRows || [];
        var bSum = sum(bRows, function (r) { return bytBoronganCalc(r).nilaiKini; });
        var hasWbs = bRows.some(function (r) { return r.wbs && byWbs[r.wbs] && secs[byWbs[r.wbs].sec]; });
        if (hasWbs && bSum > 0) {
          bRows.forEach(function (r) {
            var share = v * (bytBoronganCalc(r).nilaiKini / bSum);
            var it = r.wbs && byWbs[r.wbs];
            if (it && secs[it.sec]) { secs[it.sec].realisasi += share; breakdown.allocated += share; }
            else if (x.seksi && secs[x.seksi]) { secs[x.seksi].realisasi += share; breakdown.allocated += share; }
            else { un.realisasi += share; breakdown.unallocated += share; }
          });
          return;
        }
      }
      if (x.seksi && secs[x.seksi]) { secs[x.seksi].realisasi += v; breakdown.allocated += v; }
      else { un.realisasi += v; breakdown.unallocated += v; }
    });

    mdrs.forEach(function (m) {
      var x = m.data || {}, mRows = x.rows || [];
      if (mRows.length) {
        mRows.forEach(function (r) {
          var v = round((num(r.volKum) - num(r.volLalu)) * num(r.harga));
          if (!(v > 0)) return;
          breakdown.tukang += v;
          var it = r.wbs && byWbs[r.wbs];
          if (it && secs[it.sec]) { secs[it.sec].realisasi += v; breakdown.allocated += v; }
          else { un.realisasi += v; breakdown.unallocated += v; }
        });
      } else {
        var vm = num(x.bruto);
        if (vm > 0) { breakdown.tukang += vm; un.realisasi += vm; breakdown.unallocated += vm; }
      }
    });

    lbrs.forEach(function (l) {
      var x = l.data || {}, v = num(x.total);
      if (!(v > 0)) return;
      breakdown.tukang += v;
      var it = x.wbs && byWbs[x.wbs];
      if (it && secs[it.sec]) { secs[it.sec].realisasi += v; breakdown.allocated += v; }
      else { un.realisasi += v; breakdown.unallocated += v; }
    });

    kass.forEach(function (k) {
      var x = k.data || {};
      (x.rows || []).forEach(function (r) {
        var v = num(r.nilai); if (!v) return;
        breakdown.kasKecil += v;
        var it = r.wbs && byWbs[r.wbs];
        if (it && secs[it.sec]) { secs[it.sec].realisasi += v; breakdown.allocated += v; }
        else { un.realisasi += v; breakdown.unallocated += v; }
      });
    });

    approved("PO").forEach(function (po) {
      var poTot = num(po.data.total), openPo = Math.max(0, poTot - (poPaidMap[po.id] || 0));
      allocPO(po, poTot, secs, un, "komitmen");
      if (openPo > 0) allocPO(po, openPo, secs, un, "openKomitmen");
    });

    var rows = order.map(function (k) { return secs[k]; });
    if (un.komitmen || un.openKomitmen || un.realisasi) rows.push(un);
    rows.forEach(function (r) {
      r.komitmen = round(r.komitmen);
      r.openKomitmen = round(r.openKomitmen);
      r.realisasi = round(r.realisasi);
      r.exposure = round(r.realisasi + r.openKomitmen);
      r.sisa = round(r.rap - r.exposure);
      ["rab", "rap"].forEach(function (k) { r[k] = round(r[k]); });
    });
    Object.keys(breakdown).forEach(function (k) { if (k !== "pendingCount") breakdown[k] = round(breakdown[k]); });
    return { rows: rows, breakdown: breakdown };
  }
  function costData(opts) { return costSummary(opts).rows; }
  function matchTerminIdx(val, idx) {
    return val !== "" && val != null && +val === idx;
  }
  function terminData() {
    var invs = approved("INV"), bils = approved("BIL");
    var bilUsedOpn = {};
    invs.forEach(function (d) { if (d.data && d.data.opn) bilUsedOpn[d.data.opn] = 1; });
    return terminList().map(function (t, i) {
      var li = invs.filter(function (d) { return matchTerminIdx(d.data.termin, i); });
      var lb = bils.filter(function (d) {
        var x = d.data || {};
        if (x.opn && bilUsedOpn[x.opn]) return false;
        return matchTerminIdx(x.termin, i);
      });
      var ditagih = sum(li, function (d) { return invTagihan(d.data); }) + sum(lb, function (d) { return num(d.data.tagihan); });
      var diterima = sum(li, function (d) { return invDiterima(d.data); }) + sum(lb, function (d) {
        var x = d.data || {}, net = num(x.neto) || num(x.tagihan);
        return x.statusBayar === "Lunas" ? net : x.statusBayar === "Sebagian" ? num(x.diterima) : 0;
      });
      return { label: "T" + t.no + " " + t.label + " (" + F.num(t.pct, 2) + "%)", nilai: t.value, ditagih: round(ditagih), diterima: round(diterima), idx: i };
    });
  }
  function kasData(opts) {
    var inc = !!(opts && opts.includePending);
    var m = {};
    function row(k) { return m[k] || (m[k] = { key: k, ditagih: 0, masuk: 0, keluar: 0 }); }
    approved("INV").forEach(function (d) {
      var x = d.data;
      if (x.date) row(monthKey(x.date)).ditagih += invTagihan(x);
      var got = invDiterima(x); if (got) row(monthKey(x.tglBayar || x.jatuhTempo || x.date)).masuk += got;
    });
    approved("BIL").forEach(function (d) {
      var x = d.data;
      if (x.date) row(monthKey(x.date)).ditagih += num(x.tagihan);
      var got = x.statusBayar === "Lunas" ? num(x.neto) : x.statusBayar === "Sebagian" ? num(x.diterima) : 0;
      if (got) row(monthKey(x.tglBayar || x.jatuhTempo || x.date)).masuk += got;
    });
    docPool("BYR", inc).forEach(function (d) { if (d.data.date) row(monthKey(d.data.date)).keluar += num(d.data.nilai); });
    docPool("BYT", inc).forEach(function (d) { if (d.data.date) row(monthKey(d.data.date)).keluar += num(d.data.nilai); });
    docPool("MDR", inc).forEach(function (d) {
      if (d.data.date) {
        var bayar = d.data.bayar != null ? num(d.data.bayar) : num(d.data.bruto);
        row(monthKey(d.data.date)).keluar += bayar;
      }
    });
    docPool("LBR", inc).forEach(function (d) { if (d.data.date) row(monthKey(d.data.date)).keluar += num(d.data.total); });
    docPool("KAS", inc).forEach(function (d) {
      (d.data.rows || []).forEach(function (r) { var dt = r.tgl || d.data.sampai || d.data.dari; if (dt) row(monthKey(dt)).keluar += num(r.nilai); });
    });
    var saldo = 0;
    return Object.keys(m).sort().map(function (k) { var r = m[k]; saldo += r.masuk - r.keluar; return { bulan: monthLabel(k), ditagih: round(r.ditagih), masuk: round(r.masuk), keluar: round(r.keluar), saldo: round(saldo) }; });
  }
  function snapshot() { return { date: today(), rows: costData(), termin: terminData(), kas: kasData() }; }

  DF.define({
    type: "CC", title: "Laporan Biaya (Cost Control)", tabLabel: "Laporan biaya (CC)", reportTitle: "LAPORAN BIAYA PROYEK", page: "finance/cost-control/", no: "CC-{S}-{YY}{MM}-{nn}",
    orientation: "landscape", create: "Staff", approve: { check: "Team Leader", approve: "Head" },
    sign: [["Dibuat oleh", "Finance"], ["Diperiksa oleh", "Site Manager"], ["Disetujui oleh", "Head Finance"]],
    intro: "Snapshot panel cost control pada satu tanggal, supaya bisa disetujui, diarsipkan, dan diunduh sebagai PDF.",
    newLabel: "Buat laporan biaya",
    list: [
      { label: "Tanggal", get: function (d) { return F.dateShort(d.data.date); } },
      { label: "RAP", num: true, get: function (d) { return F.rp(sum(d.data.rows, function (r) { return r.rap; })); } },
      { label: "Komitmen", num: true, get: function (d) { return F.rp(sum(d.data.rows, function (r) { return r.komitmen; })); } },
      { label: "Realisasi", num: true, get: function (d) { return F.rp(sum(d.data.rows, function (r) { return r.realisasi; })); } }
    ],
    meta: function (d) { return [["TANGGAL", F.date(d.data.date)]]; },
    fields: [
      { key: "date", label: "Tanggal laporan", type: "date", required: true },
      { key: "catatan", label: "Catatan / analisis", type: "textarea" },
      { key: "rows", label: "Biaya per kategori RAB (termasuk belum dialokasikan)", type: "table", fixedRows: true, totals: ["rab", "rap", "komitmen", "openKomitmen", "realisasi", "exposure", "sisa"], seedLabel: "Perbarui dari data terkini",
        seed: function (d) { var s = snapshot(); d.data.termin = s.termin; d.data.kas = s.kas; return s.rows; },
        columns: [
          { key: "kode", label: "Kategori", type: "text", width: "6%", readonlyIf: function () { return true; } }, { key: "nama", label: "Uraian", type: "text", width: "20%", readonlyIf: function () { return true; } },
          { key: "rab", label: "RAB", type: "money", readonlyIf: function () { return true; } }, { key: "rap", label: "RAP", type: "money", readonlyIf: function () { return true; } },
          { key: "komitmen", label: "Komitmen (PO)", type: "money", readonlyIf: function () { return true; } }, { key: "openKomitmen", label: "PO terbuka", type: "money", readonlyIf: function () { return true; } },
          { key: "realisasi", label: "Realisasi (BYR+BYT+KAS)", type: "money", readonlyIf: function () { return true; } }, { key: "exposure", label: "Eksposur", type: "money", readonlyIf: function () { return true; } },
          { key: "sisa", label: "Sisa anggaran", type: "money", readonlyIf: function () { return true; } }
        ] },
      { key: "termin", label: "Termin: ditagih vs diterima", type: "table", fixedRows: true, totals: ["nilai", "ditagih", "diterima"],
        columns: [{ key: "label", label: "Termin", type: "text", readonlyIf: function () { return true; } }, { key: "nilai", label: "Nilai termin", type: "money", readonlyIf: function () { return true; } },
          { key: "ditagih", label: "Ditagih", type: "money", readonlyIf: function () { return true; } }, { key: "diterima", label: "Diterima", type: "money", readonlyIf: function () { return true; } }] },
      { key: "kas", label: "Arus kas per bulan", type: "table", fixedRows: true, totals: ["ditagih", "masuk", "keluar"],
        columns: [{ key: "bulan", label: "Bulan", type: "text", readonlyIf: function () { return true; } }, { key: "ditagih", label: "Ditagih", type: "money", readonlyIf: function () { return true; } },
          { key: "masuk", label: "Kas masuk", type: "money", readonlyIf: function () { return true; } }, { key: "keluar", label: "Kas keluar", type: "money", readonlyIf: function () { return true; } },
          { key: "saldo", label: "Saldo kumulatif", type: "money", readonlyIf: function () { return true; } }] }
    ],
    init: function (d) { var s = snapshot(); d.data.rows = s.rows; d.data.termin = s.termin; d.data.kas = s.kas; },
    compute: function (d) { if (!d.data.date) d.data.date = today(); }
  });

  /* =========================================================
     D7 — KRY, UPH
     ========================================================= */
  var UPAH_FALLBACK = { "Mandor": 250000, "Kepala Tukang": 210000, "Tukang": 180000, "Pekerja": 160000 };
  function upahRows() { return ((S.data("dhsp") || {}).upah || []).filter(function (u) { return /^L\.01\./.test(u.code) && num(u.price) > 0; }); }
  function upahByName(nm) { var u = upahRows().filter(function (r) { return norm(r.name) === norm(nm); })[0]; return u ? { code: u.code, price: num(u.price) } : { code: "", price: UPAH_FALLBACK[nm] || 0 }; }
  var JENIS = ["Mandor", "Kepala tukang", "Tukang batu", "Tukang kayu", "Tukang besi", "Tukang listrik", "Tukang pipa", "Tukang cat", "Tukang keramik", "Laden / pekerja", "Helper", "Lainnya"];
  function upahKey(j) { return /^mandor/i.test(j) ? "Mandor" : /^kepala/i.test(j) ? "Kepala Tukang" : /^tukang/i.test(j) ? "Tukang" : /laden|helper|pekerja/i.test(j) ? "Pekerja" : ""; }
  /* Pekerja proyek (PKJ, lingkup proyek). Dokumen KRY lama (lingkup global) tetap terbaca lewat pkjAll(). */
  function pkjAll() {
    var a = S.docs.list({ type: "PKJ" }), old = [];
    try { old = S.docs.list({ type: "KRY", scope: "global" }); } catch (e) {}
    return a.concat(old);
  }
  DF.define({
    type: "PKJ", title: "Pekerja Proyek", tabLabel: "Pekerja proyek (PKJ)", reportTitle: "DATA PEKERJA PROYEK", page: "hr/", no: "PKJ-{S}-{nnn}",
    workflow: false, create: "Staff", sign: [["Dicatat oleh", "HR / Site Manager"]],
    intro: "Tukang, mandor, laden, dan helper di proyek ini, dengan skema upah harian atau borongan. Karyawan perusahaan ada di HR perusahaan.", newLabel: "Tambah pekerja",
    list: [
      { label: "Nama", get: function (d) { return esc(d.data.nama); } },
      { label: "Jenis", get: function (d) { return esc(d.data.jenis || ""); } },
      { label: "Skema", get: function (d) { return esc(d.data.skema || "Harian"); } },
      { label: "Upah / hari", num: true, get: function (d) { return d.data.upah && (d.data.skema || "Harian") === "Harian" ? F.rp(d.data.upah) : "—"; } },
      { label: "Mandor", get: function (d) { return esc(d.data.mandor || ""); } },
      { label: "Status", get: function (d) { var s = d.data.statusKerja || "Aktif"; return badge(s === "Aktif" ? "ok" : s === "Cuti" ? "warn" : "neutral", s); } }
    ],
    summary: function (d) { return d.data.nama + " · " + (d.data.jenis || ""); },
    meta: function (d) { return [["NAMA", d.data.nama || ""], ["JENIS", d.data.jenis || ""], ["SKEMA", d.data.skema || "Harian"]]; },
    fields: [
      { key: "nama", label: "Nama", type: "text", required: true },
      { key: "jenis", label: "Jenis pekerja", type: "select", required: true, options: JENIS },
      { key: "keahlian", label: "Keahlian / spesialisasi", type: "text", placeholder: "mis. plesteran, bekisting" },
      { key: "skema", label: "Skema upah", type: "select", options: ["Harian", "Borongan"], default: "Harian", help: "Borongan dibayar lewat opname mandor (menu Mandor, kasbon & lembur)." },
      { key: "kodeUpah", label: "Kode upah (DHSP)", type: "select", empty: "— tanpa kode / ketik upah manual —", show: function (d) { return (d.data.skema || "Harian") === "Harian"; },
        options: function () { return upahRows().map(function (u) { return { value: u.code, label: u.code + " · " + u.name + " · " + F.rp(u.price) + "/hari" }; }); } },
      { key: "upah", label: "Upah per hari", type: "money", show: function (d) { return (d.data.skema || "Harian") === "Harian"; }, help: "Terisi dari kode upah; boleh diubah." },
      { key: "mandor", label: "Mandor / pengawas kerja", type: "text", list: function () { return pkjAll().filter(function (k) { return /mandor/i.test(k.data.jenis || ""); }).map(function (k) { return k.data.nama; }); } },
      { key: "telp", label: "Telepon", type: "text" },
      { key: "nik", label: "NIK (opsional)", type: "text", help: "Isi bila perlu untuk BPJS atau SKK. Tidak ditampilkan di daftar." },
      { key: "bpjsJakon", label: "Terdaftar BPJS Jasa Konstruksi", type: "checkbox" },
      { key: "bpjsNo", label: "No. kepesertaan BPJS", type: "text", show: function (d) { return !!d.data.bpjsJakon; } },
      { key: "mulai", label: "Mulai bekerja", type: "date" },
      { key: "statusKerja", label: "Status", type: "select", options: ["Aktif", "Cuti", "Berhenti"], default: "Aktif" }
    ],
    compute: function (d) { if (!d.data.statusKerja) d.data.statusKerja = "Aktif"; if (!d.data.skema) d.data.skema = "Harian"; },
    onChange: function (d, p) {
      var x = d.data;
      if (p === "kodeUpah" && x.kodeUpah) { var u = upahRows().filter(function (r) { return r.code === x.kodeUpah; })[0]; if (u) x.upah = num(u.price); }
      if (p === "jenis" && x.jenis && !x.kodeUpah && upahKey(x.jenis) && (x.skema || "Harian") === "Harian") { var h = upahByName(upahKey(x.jenis)); x.kodeUpah = h.code; x.upah = h.price; }
    }
  });

  function weekSeksi(week) {
    var items = DACalc.rabItems(), byWbs = {}, scores = {};
    items.forEach(function (it) { byWbs[it.wbs] = it; });
    var wi = (week && (S.data("weeks") || [])[+week - 1]) || null;
    if (wi) {
      S.docs.list({ type: "LH", where: function (l) { var dt = (l.data && l.data.date) || ""; return l.status !== "dikembalikan" && dt >= wi.start && dt <= wi.end; } }).forEach(function (l) {
        ((l.data && l.data.pekerjaan) || []).forEach(function (r) {
          var it = r.wbs && byWbs[r.wbs];
          if (it && it.sec) scores[it.sec] = (scores[it.sec] || 0) + Math.max(1, num(r.vol) * (num(it.hs) || 1));
        });
      });
    }
    if (!Object.keys(scores).length && week) {
      items.forEach(function (it) {
        var pv = num((it.plan || [])[+week - 1]);
        if (pv > 0 && it.sec) scores[it.sec] = (scores[it.sec] || 0) + pv;
      });
    }
    var best = "", mx = 0;
    Object.keys(scores).forEach(function (sec) { if (scores[sec] > mx) { mx = scores[sec]; best = sec; } });
    if (best) return best;
    var secs = rabSections();
    return secs.length === 1 ? secs[0].value : "";
  }
  function uphSeksi(d) { return (d && d.data && d.data.seksi) || weekSeksi(d && d.data && d.data.week) || ""; }
  function uphRowsFromAbs(abs) { return ((abs && abs.data.rows) || []).map(function (r) { return { nama: r.nama, oh: num(r.oh), upah: num(r.upah), jumlah: round(num(r.oh) * num(r.upah)) }; }); }
  DF.define({
    type: "UPH", title: "Upah Mingguan", tabLabel: "Upah mingguan (UPH)", reportTitle: "DAFTAR UPAH MINGGUAN", page: "hr/", no: "UPH-{S}-{nnn}",
    orientation: "portrait", create: "Staff", approve: { check: "Team Leader", approve: "Head" },
    sign: [["Dibuat oleh", "HR / Administrasi"], ["Diperiksa oleh", "Site Manager"], ["Disetujui oleh", "Head Finance"]],
    intro: "Daftar upah per minggu dari absensi. Setelah disetujui, catat pembayarannya ke Finance.", newLabel: "Buat daftar upah",
    list: [
      { label: "Minggu", get: function (d) { return "M" + esc(d.data.week || "—"); } },
      { label: "Orang", num: true, get: function (d) { return String((d.data.rows || []).length); } },
      { label: "Total upah", num: true, get: function (d) { return F.rp(d.data.total); } },
      { label: "Dibayar", get: function (d) { var b = uphBayar(d); return b ? badge("ok", "Tercatat " + b.no) : badge("neutral", "Belum dicatat"); } }
    ],
    summary: function (d) { return "Minggu " + (d.data.week || "") + " · " + F.rp(d.data.total); },
    meta: function (d) { var a = d.data.abs && S.docs.get(d.data.abs); return [["MINGGU KE", String(d.data.week || "")], ["REF. ABSENSI", a ? a.no : ""], ["TANGGAL", F.date(d.data.date)]]; },
    fields: [
      { key: "week", label: "Minggu ke", type: "number", required: true },
      { key: "abs", label: "Ref. absensi (ABS)", type: "doc", docType: "ABS", help: "Memilih absensi mengisi daftar otomatis bila masih kosong." },
      { key: "seksi", label: "Seksi RAB", type: "select", options: rabSections, empty: "— otomatis dari LH/jadwal minggu ini —", help: "Diteruskan ke opname tukang (BYT) untuk alokasi Cost Control." },
      { key: "date", label: "Tanggal", type: "date", required: true },
      { key: "rows", label: "Daftar upah", type: "table", totals: ["jumlah"], seedLabel: "Isi dari ABS", addLabel: "Tambah orang",
        seed: function (d) { var a = d.data.abs && S.docs.get(d.data.abs); if (!a) { toast("Pilih absensi (ABS) dulu.", "warn"); return null; } return uphRowsFromAbs(a); },
        columns: [{ key: "nama", label: "Nama", type: "text", width: "34%" }, { key: "oh", label: "Hari Kerja (OH)", type: "number" }, { key: "upah", label: "Upah / hari", type: "money" },
          { key: "jumlah", label: "Jumlah", type: "computed", format: "money", calc: function (r) { return round(num(r.oh) * num(r.upah)); } }] },
      { key: "total", label: "Total upah", type: "computed", format: "money", print: false }
    ],
    compute: function (d) {
      var x = d.data; if (!x.date) x.date = today();
      if (x.abs && !(x.rows || []).length && !x.rowsInit) { var a = S.docs.get(x.abs); if (a) { x.rows = uphRowsFromAbs(a); x.rowsInit = true; if (!x.week) x.week = a.data.week; } }
      if (!x.seksi && x.week) x.seksi = weekSeksi(x.week);
      x.total = sum(x.rows, function (r) { return r.jumlah; });
    },
    onChange: function (d, p) {
      if (p === "abs") { var a = S.docs.get(d.data.abs), had = (d.data.rows || []).length; if (a) { if (a.data.week) { d.data.week = a.data.week; if (!d.data.seksi) d.data.seksi = weekSeksi(a.data.week); } if (!had) { d.data.rows = uphRowsFromAbs(a); d.data.rowsInit = true; later("UPH"); } } }
      if (p === "week" && !d.data.seksi) d.data.seksi = weekSeksi(d.data.week);
    },
    afterRender: function (el, d, c, m) { MOUNTS.UPH = m; },
    validate: function (d) { return (d.data.rows || []).length ? [] : ["daftar upah"]; },
    actions: [
      { label: "Catat opname tukang (BYT ke Finance)", show: function (d) { return d.status === "disetujui" && !uphBayar(d); },
        run: function (d) {
          var rows = (d.data.rows || []).map(function (r) { return { nama: r.nama || "", keahlian: "", oh: num(r.oh), upah: num(r.upah), lembur: 0, jumlah: round(num(r.oh) * num(r.upah)) }; });
          return createSafe("BYT", "D6", { data: { skema: "Harian (OH)", uph: d.id, abs: d.data.abs || "", seksi: uphSeksi(d), periode: "Minggu " + (d.data.week || ""), penerima: "Regu Tukang Proyek", harianRows: rows, rowsInit: true, date: today(), ket: "Pembayaran upah mingguan " + d.no }, links: [d.id] }, "Dari " + d.no, "Finance");
        } },
      { label: "Buka pembayaran tercatat", show: function (d) { return !!uphBayar(d) && canDeck("D6"); }, run: function (d) { var b = uphBayar(d); return S.href(b.type, b.id); } }
    ],
    report: function (d, c) {
      var x = d.data, p = c.project || {};
      var rows = (x.rows || []).map(function (r, i) { return [String(i + 1), esc(r.nama), F.num(r.oh, 2), F.num(r.upah), F.num(r.jumlah), ""]; });
      var cols = [{ l: "No", w: "5%", c: "ctr" }, { l: "Nama" }, { l: "OH", w: "9%", c: "num" }, { l: "Upah / hari (Rp)", w: "15%", c: "num" }, { l: "Jumlah (Rp)", w: "16%", c: "num" }, { l: "Tanda terima", w: "20%" }];
      var foot = [[{ s: 4, h: "TOTAL UPAH", c: "num" }, { h: F.num(x.total), c: "num" }, { h: "" }]];
      return kv([["Proyek", p.name], ["Minggu ke", x.week], ["Tanggal", F.date(x.date)]]) + rtable(cols, rows, foot, "Daftar penerima upah") + terbilangLine(x.total) +
        '<p class="report__note">Upah dibayarkan tunai/transfer kepada yang bersangkutan; tanda terima diisi saat pembayaran.</p>';
    }
  });
  function uphBayar(d) {
    return S.docs.list({ type: "BYT", where: function (x) { return x.data.uph === d.id && x.status !== "dikembalikan"; } })[0] ||
      S.docs.list({ type: "BYR", where: function (x) { return x.data.uph === d.id && x.status !== "dikembalikan"; } })[0] || null;
  }

  /* =========================================================
     D8 — SRT, LGL
     ========================================================= */
  DF.define({
    type: "SRT", title: "Surat", tabLabel: "Surat (SRT)", reportTitle: function (d) { return d.data.arah === "Masuk" ? "REGISTER SURAT MASUK" : "SURAT"; }, page: "administrasi/", no: "{nnn}/DA-{S}/{MM}/20{YY}",
    orientation: "portrait", create: "Staff", approve: { check: "Team Leader", approve: "Head" },
    sign: function (d) { return d.data.arah === "Masuk" ? "none" : [["Hormat kami", d.data.jabatan || "Direktur"]]; },
    intro: "Surat keluar bernomor otomatis dan siap cetak berkop; surat masuk dicatat sebagai register.", newLabel: "Buat surat",
    list: [
      { label: "Tanggal", get: function (d) { return F.dateShort(d.data.date); } },
      { label: "Arah", get: function (d) { return badge(d.data.arah === "Masuk" ? "info" : "neutral", d.data.arah || "Keluar"); } },
      { label: "Kepada / dari", get: function (d) { return esc(d.data.kepada || ""); } },
      { label: "Perihal", get: function (d) { return esc(d.data.perihal || ""); } }
    ],
    summary: function (d) { return (d.data.perihal || "") + " · " + (d.data.kepada || ""); },
    meta: function () { return []; },
    fields: [
      { key: "arah", label: "Arah surat", type: "select", required: true, options: ["Keluar", "Masuk"], default: "Keluar" },
      { key: "date", label: "Tanggal surat", type: "date", required: true },
      { key: "kepada", label: "Kepada / dari", type: "text", required: true, help: "Keluar: tujuan surat. Masuk: pengirim." },
      { key: "nomorAsal", label: "Nomor surat dari pengirim", type: "text", show: function (d) { return d.data.arah === "Masuk"; } },
      { key: "perihal", label: "Perihal", type: "text", required: true },
      { key: "isi", label: "Isi surat", type: "textarea", rows: 8, required: true, help: "Pisahkan alinea dengan baris kosong." },
      { key: "jabatan", label: "Jabatan penandatangan", type: "text", default: "Direktur", show: function (d) { return d.data.arah !== "Masuk"; } },
      { key: "tembusan", label: "Tembusan", type: "text", show: function (d) { return d.data.arah !== "Masuk"; } },
      { key: "lampiran", label: "Lampiran", type: "files", accept: "image/*,application/pdf,.doc,.docx,.xls,.xlsx" }
    ],
    compute: function (d) { var x = d.data; if (!x.date) x.date = today(); if (!x.arah) x.arah = "Keluar"; },
    afterRender: function (el, d, c, m) { MOUNTS.SRT = m; },
    onChange: function (d, p) { if (p === "arah") later("SRT"); },
    report: function (d, c) {
      var x = d.data;
      if (x.arah === "Masuk") {
        return kv([["Arah", "Surat masuk"], ["Tanggal surat", F.date(x.date)], ["Dari", x.kepada], ["Nomor dari pengirim", x.nomorAsal], ["Perihal", x.perihal], ["Lampiran", (x.lampiran || []).map(function (m) { return m.name; }).join(", ")]]) +
          '<div class="report__text"><strong>Ringkasan isi</strong><p>' + esc(x.isi || "").replace(/\n/g, "<br>") + "</p></div>";
      }
      var n = (x.lampiran || []).length;
      var paras = String(x.isi || "").split(/\n\s*\n/).map(function (t) { return '<p class="srt-p">' + esc(t).replace(/\n/g, "<br>") + "</p>"; }).join("");
      return '<p class="srt-date">' + esc((city() ? city() + ", " : "") + F.date(x.date)) + "</p>" +
        '<div class="srt-meta"><div><span>Nomor</span>: ' + esc(d.no) + "</div><div><span>Lampiran</span>: " + (n ? n + " berkas" : "—") + "</div><div><span>Perihal</span>: <strong>" + esc(x.perihal || "") + "</strong></div></div>" +
        '<p class="srt-to">Kepada Yth.<br><strong>' + esc(x.kepada || "") + "</strong><br>di tempat</p>" + paras +
        (x.tembusan ? '<p class="report__note">Tembusan: ' + esc(x.tembusan) + "</p>" : "");
    }
  });

  var LGL_JENIS = ["PBG / IMB", "SLF", "Kontrak", "Asuransi", "SKK", "BPJS Jasa Konstruksi", "NIB / SIUJK", "Jaminan bank", "Lainnya"];
  function lglStatus(d) {
    var b = d.data.berlaku; if (!b) return { k: "neutral", t: "Tanpa batas waktu", days: null };
    var n = diffDays(today(), b);
    return n < 0 ? { k: "bad", t: "Kedaluwarsa " + (-n) + " hari", days: n } : n <= 30 ? { k: "warn", t: n + " hari lagi", days: n } : { k: "ok", t: "Berlaku", days: n };
  }
  DF.define({
    type: "LGL", title: "Dokumen Legal & Perizinan", tabLabel: "Legal & perizinan (LGL)", reportTitle: "REGISTER DOKUMEN LEGAL", page: "administrasi/", no: "LGL-{S}-{nnn}",
    workflow: false, create: "Staff", sign: [["Dicatat oleh", "Administrasi"]],
    intro: "Izin, kontrak, asuransi, dan sertifikat proyek beserta masa berlakunya. Yang kurang dari 30 hari ditandai.", newLabel: "Catat dokumen legal",
    list: [
      { label: "Jenis", get: function (d) { return esc(d.data.jenis || ""); } },
      { label: "Nomor", get: function (d) { return esc(d.data.nomor || "—"); } },
      { label: "Terbit", get: function (d) { return F.dateShort(d.data.terbit); } },
      { label: "Berlaku s.d.", get: function (d) { return F.dateShort(d.data.berlaku) || "—"; } },
      { label: "Masa berlaku", get: function (d) { var s = lglStatus(d); return badge(s.k, s.t); } }
    ],
    summary: function (d) { return (d.data.jenis || "") + " " + (d.data.nomor || ""); },
    meta: function (d) { return [["JENIS", d.data.jenis || ""], ["NOMOR", d.data.nomor || ""], ["BERLAKU S.D.", F.date(d.data.berlaku)]]; },
    fields: [
      { key: "jenis", label: "Jenis dokumen", type: "select", required: true, options: LGL_JENIS },
      { key: "nomor", label: "Nomor dokumen", type: "text" },
      { key: "penerbit", label: "Penerbit", type: "text" },
      { key: "terbit", label: "Tanggal terbit", type: "date" },
      { key: "berlaku", label: "Berlaku sampai", type: "date", help: "Kosongkan bila tanpa batas waktu." },
      { key: "file", label: "Berkas (PDF / foto)", type: "files", accept: "image/*,application/pdf" },
      { key: "catatan", label: "Catatan", type: "textarea" }
    ]
  });

  var MOM_JENIS = ["Rapat Mingguan Proyek", "Koordinasi Klien / Owner", "Koordinasi Desain & MEP", "Koordinasi Subkon / Mandor", "Pre-Construction Meeting (PCM)", "Lainnya"];
  function momOpenCount(d) {
    var rows = (d && d.data && d.data.tindakLanjut) || [];
    var done = rows.filter(function (r) { return r.status === "Selesai"; }).length;
    return { total: rows.length, done: done, open: rows.length - done };
  }
  function momWaText(d) {
    var x = d.data || {}, p = S.project() || {};
    var lines = [
      "*NOTULEN RAPAT (MoM) — " + d.no + "*",
      "Proyek: " + (p.name || p.code || "-"),
      "Jenis: " + (x.jenis || "Rapat Proyek"),
      "Tanggal: " + (x.date ? F.date(x.date) : "-") + (x.waktu ? " · " + x.waktu : "") + (x.tempat ? " · " + x.tempat : ""),
      "Agenda: *" + (x.agenda || "-") + "*",
      ""
    ];
    if (x.ringkasan) lines.push("*Keputusan / Pembahasan:*", x.ringkasan, "");
    var rows = x.tindakLanjut || [];
    if (rows.length) {
      lines.push("*Tindak Lanjut (Action Items):*");
      rows.forEach(function (r, i) {
        lines.push((i + 1) + ". [" + (r.status || "Terbuka") + "] " + (r.uraian || "-") + (r.pic ? " — PIC: " + r.pic : "") + (r.target ? " (Target " + F.dateShort(r.target) + ")" : ""));
      });
      lines.push("");
    }
    lines.push("Dicatat di portal do/ing architecture.");
    return lines.join("\n");
  }
  DF.define({
    type: "MOM", title: "Notulen Rapat (MoM)", tabLabel: "Notulen rapat (MOM)", reportTitle: "NOTULEN RAPAT PROYEK (MINUTES OF MEETING)", page: "administrasi/", no: "MOM-{S}-{nn}",
    orientation: "portrait", workflow: false, create: "Staff", sharedEdit: "Staff",
    sign: [["Notulis", "Pencatat"], ["Pimpinan Rapat", "Project Manager"]],
    intro: "Catat keputusan rapat koordinasi dengan klien, arsitek, maupun subkon beserta daftar tindak lanjut (PIC & target selesai). Tindak lanjut terbuka otomatis dipantau di panel atas.",
    newLabel: "Buat notulen rapat",
    list: [
      { label: "Tanggal", get: function (d) { return F.dateShort(d.data.date); } },
      { label: "Jenis rapat", get: function (d) { return esc(d.data.jenis || "—"); } },
      { label: "Agenda", get: function (d) { return esc(String(d.data.agenda || "").slice(0, 60)); } },
      { label: "Tindak lanjut", get: function (d) { var c = momOpenCount(d); return !c.total ? badge("neutral", "Tanpa tugas") : c.open ? badge("warn", c.open + " terbuka / " + c.total) : badge("ok", "Semua selesai"); } }
    ],
    summary: function (d) { return (d.data.jenis || "Rapat") + " — " + String(d.data.agenda || "").slice(0, 60); },
    meta: function (d) { return [["TANGGAL", F.date(d.data.date)], ["JENIS RAPAT", d.data.jenis || ""], ["PIMPINAN", d.data.pimpinan || ""]]; },
    fields: [
      { type: "section", label: "Identitas rapat" },
      { key: "date", label: "Tanggal rapat", type: "date", required: true },
      { key: "waktu", label: "Waktu", type: "text", placeholder: "mis. 10:00 – 11:30 WIB" },
      { key: "tempat", label: "Tempat / media", type: "text", placeholder: "mis. Direksi keet / Zoom" },
      { key: "jenis", label: "Jenis rapat", type: "select", required: true, options: MOM_JENIS, default: MOM_JENIS[0] },
      { key: "pimpinan", label: "Pimpinan rapat", type: "text", list: userNames },
      { key: "agenda", label: "Agenda utama", type: "text", full: true, required: true },
      { key: "peserta", label: "Daftar hadir peserta (nama & peran/instansi)", type: "textarea" },
      { type: "section", label: "Keputusan & tindak lanjut" },
      { key: "ringkasan", label: "Pembahasan & keputusan rapat", type: "textarea", required: true },
      { key: "tindakLanjut", label: "Daftar tindak lanjut (Action Items)", type: "table", addLabel: "Tambah tindak lanjut",
        newRow: function () { return { uraian: "", pic: "", target: addDays(today(), 7), status: "Terbuka", catatan: "" }; },
        columns: [
          { key: "uraian", label: "Tugas / tindak lanjut", type: "text", width: "36%" },
          { key: "pic", label: "PIC", type: "text", list: userNames, width: "18%" },
          { key: "target", label: "Target", type: "date", width: "16%" },
          { key: "status", label: "Status", type: "select", options: ["Terbuka", "Proses", "Selesai"], width: "14%" },
          { key: "catatan", label: "Keterangan", type: "text", width: "16%" }
        ] },
      { key: "foto", label: "Foto rapat / sketsa papan tulis", type: "photos" }
    ],
    compute: function (d) { var x = d.data; if (!x.date) x.date = today(); if (!x.jenis) x.jenis = MOM_JENIS[0]; },
    actions: [
      { label: "Kirim Notulen via WhatsApp", show: function (d) { return !!d.data.agenda; },
        run: function (d) { waOpen("", momWaText(d)); } }
    ],
    report: function (d) {
      var x = d.data;
      var rows = (x.tindakLanjut || []).map(function (r, i) {
        return [String(i + 1), esc(r.uraian || ""), esc(r.pic || "—"), F.dateShort(r.target) || "—", esc(r.status || "Terbuka"), esc(r.catatan || "")];
      });
      return kv([["Jenis rapat", x.jenis], ["Tanggal / waktu", F.date(x.date) + (x.waktu ? " (" + x.waktu + ")" : "")], ["Tempat", x.tempat], ["Pimpinan rapat", x.pimpinan], ["Agenda", x.agenda]]) +
        (x.peserta ? '<div class="report__text"><strong>Peserta hadir</strong><p>' + esc(x.peserta).replace(/\n/g, "<br>") + "</p></div>" : "") +
        '<div class="report__text"><strong>Pembahasan &amp; keputusan rapat</strong><p>' + esc(x.ringkasan || "").replace(/\n/g, "<br>") + "</p></div>" +
        rtable([{ l: "No", w: "5%", c: "ctr" }, { l: "Tindak lanjut" }, { l: "PIC", w: "16%" }, { l: "Target", w: "13%" }, { l: "Status", w: "11%" }, { l: "Ket.", w: "16%" }], rows, null, "Daftar tindak lanjut (Action Items)");
    }
  });

  /* =========================================================
     D9 — PL, GRS
     ========================================================= */
  function plPct(d) { var r = d.data.rows || []; return r.length ? Math.round(r.filter(function (x) { return x.selesai; }).length / r.length * 1000) / 10 : 0; }
  function userNames() { return S.users().map(function (u) { return u.name; }); }
  DF.define({
    type: "PL", title: "Punch List", tabLabel: "Punch list (PL)", reportTitle: "PUNCH LIST", page: "serah-terima/", no: "PL-{S}-{nnn}",
    orientation: "portrait", create: "Staff", approve: { check: "Team Leader", approve: "Head" },
    sign: [["Dibuat oleh", "Pengawas"], ["Diperiksa oleh", "Site Manager"], ["Diketahui oleh", "Pemberi tugas"]],
    intro: "Daftar temuan yang harus dibereskan sebelum serah terima (BA ST1). Centang bila sudah selesai.", newLabel: "Buat punch list",
    list: [
      { label: "Tanggal", get: function (d) { return F.dateShort(d.data.date); } },
      { label: "Temuan", num: true, get: function (d) { return String((d.data.rows || []).length); } },
      { label: "Selesai", num: true, get: function (d) { return F.num(plPct(d), 1) + "%"; } }
    ],
    meta: function (d) { return [["TANGGAL", F.date(d.data.date)], ["PENYELESAIAN", F.num(plPct(d), 1) + "%"]]; },
    fields: [
      { key: "date", label: "Tanggal inspeksi", type: "date", required: true },
      { key: "pct", label: "Penyelesaian", type: "computed", format: "number", decimals: 1, print: false },
      { key: "rows", label: "Temuan", type: "table", addLabel: "Tambah temuan", seedLabel: "Isi dari NCR terbuka",
        seed: function () {
          return S.docs.list({ type: "NCR", where: function (d) { return !/tutup|selesai|closed/i.test(d.data.statusNcr || ""); } }).map(function (n) {
            return { lokasi: n.data.wbs || "", uraian: (n.no + ": " + (n.data.uraian || "")).trim(), pic: n.data.pic || "", target: n.data.target || "", selesai: false };
          });
        },
        columns: [{ key: "lokasi", label: "Lokasi", type: "text", width: "16%" }, { key: "uraian", label: "Uraian temuan", type: "text", width: "34%" },
          { key: "pic", label: "PIC", type: "text", list: userNames }, { key: "target", label: "Target", type: "date" }, { key: "selesai", label: "Selesai", type: "checkbox" }] },
      { key: "foto", label: "Foto temuan", type: "photos", help: "Tulis nomor baris temuan pada keterangan foto." },
      { key: "catatan", label: "Catatan", type: "textarea" }
    ],
    compute: function (d) { var x = d.data; if (!x.date) x.date = today(); x.pct = plPct(d); },
    validate: function (d) { return (d.data.rows || []).length ? [] : ["minimal satu temuan"]; }
  });

  DF.define({
    type: "GRS", title: "Garansi / Komplain", tabLabel: "Garansi & komplain (GRS)", reportTitle: "LAPORAN GARANSI / KOMPLAIN", page: "serah-terima/", no: "GRS-{S}-{nnn}",
    orientation: "portrait", create: "Staff", approve: { check: "Team Leader", approve: "Head" },
    sign: [["Dilaporkan oleh", "Pelapor"], ["Ditangani oleh", "Site Manager"], ["Disetujui oleh", "Head"]],
    intro: "Cacat atau keluhan pada masa pemeliharaan: catat, tangani, lalu tandai selesai.", newLabel: "Catat komplain",
    list: [
      { label: "Tanggal", get: function (d) { return F.dateShort(d.data.date); } },
      { label: "Kategori", get: function (d) { return esc(d.data.kategori || ""); } },
      { label: "Uraian", get: function (d) { return esc((d.data.uraian || "").slice(0, 70)); } },
      { label: "Penanganan", get: function (d) { return d.data.selesai ? badge("ok", "Selesai") : badge("warn", "Terbuka"); } }
    ],
    meta: function (d) { return [["TANGGAL", F.date(d.data.date)], ["PELAPOR", d.data.pelapor || ""], ["KATEGORI", d.data.kategori || ""], ["PENANGANAN", d.data.selesai ? "Selesai" : "Terbuka"]]; },
    fields: [
      { key: "date", label: "Tanggal lapor", type: "date", required: true },
      { key: "pelapor", label: "Pelapor", type: "text", required: true },
      { key: "kategori", label: "Kategori", type: "select", required: true, options: ["Struktur", "Arsitektur", "MEP", "Interior", "Landscape", "Lainnya"] },
      { key: "uraian", label: "Uraian keluhan", type: "textarea", required: true },
      { key: "foto", label: "Foto", type: "photos" },
      { key: "tindakan", label: "Tindakan perbaikan", type: "textarea" },
      { key: "selesai", label: "Sudah selesai ditangani", type: "checkbox" },
      { key: "tglSelesai", label: "Tanggal selesai", type: "date", show: function (d) { return !!d.data.selesai; } }
    ],
    compute: function (d) { var x = d.data; if (!x.date) x.date = today(); if (x.selesai && !x.tglSelesai) x.tglSelesai = today(); }
  });

  /* =========================================================
     Panel ringkasan live
     ========================================================= */
  var PANELS = {};

  PANELS["po-mr"] = function () {
    var mrs = approved("MR"), pos = S.docs.list({ type: "PO" });
    var noPo = mrs.filter(function (m) { return !pos.some(function (p) { return p.data.mr === m.id && p.status !== "dikembalikan"; }); });
    var mrNew = S.href("MR") ? S.href("MR") + ":new" : "../konstruksi/material/";
    var h = '<div class="panel__head"><h2>Permintaan material (MR) disetujui yang belum punya PO</h2><span class="btn-row"><a class="btn btn--sm" href="' + esc(S.base() + "perencanaan/kalender/#belanja") + '">Ringkasan belanja</a><a class="btn btn--sm" href="' + esc(mrNew) + '">+ Buat MR</a></span></div>';
    h += ptable(["MR", "Tanggal", "Barang", "Perlu", ""], noPo.map(function (m) {
      return [docLink(m), F.dateShort(m.data.date), (m.data.items || []).length + " item", F.dateShort(m.data.perlu) || "—",
        '<span class="btn-row"><button type="button" class="btn btn--sm" data-ops-act="rfq-from-mr" data-id="' + esc(m.id) + '">Bandingkan RFQ</button><button type="button" class="btn btn--sm btn--primary" data-ops-act="po-from-mr" data-id="' + esc(m.id) + '">Buat PO</button></span>'];
    }));
    if (!noPo.length) h += '<p class="muted small">' + (mrs.length ? "Semua MR disetujui sudah punya PO." : "Belum ada MR disetujui — buat MR lewat tombol di atas atau dari Ringkasan belanja material.") + "</p>";
    var open = pos.filter(function (p) { return p.status === "disetujui" && poRecv(p).pct < 0.9999; });
    h += '<h2 class="ops-h2">PO menunggu penerimaan</h2>' + ptable(["PO", "Vendor", "Kirim", "Total", "Penerimaan", ""], open.map(function (p) {
      return [docLink(p), esc(p.data.vendor), F.dateShort(p.data.kirim), F.rp(p.data.total), recvBadge(p), '<button type="button" class="btn btn--sm" data-ops-act="pnr-from-po" data-id="' + esc(p.id) + '">Catat penerimaan</button>'];
    }), null, [3]);
    return h;
  };

  var ccIncludePending = false;

  PANELS["fin-tagihan"] = function () {
    var tm = terminData();
    var totKontrak = sum(tm, function (t) { return t.nilai; });
    var totTagih = sum(tm, function (t) { return t.ditagih; });
    var totTerima = sum(tm, function (t) { return t.diterima; });
    var arRows = [];
    approved("INV").forEach(function (d) {
      var net = invNeto(d.data), paid = invDiterima(d.data), sisa = Math.max(0, net - paid);
      if (sisa <= 0) return;
      var jt = d.data.jatuhTempo || "", ov = jt ? diffDays(jt, today()) : 0;
      var t = terminOf(d.data.termin);
      arRows.push({ doc: d, label: t ? "T" + t.no + " " + t.label : "Termin", jt: jt, ov: ov, net: net, sisa: sisa, isInv: true });
    });
    approved("BIL").forEach(function (d) {
      var net = num(d.data.neto) || num(d.data.tagihan), paid = d.data.statusBayar === "Lunas" ? net : d.data.statusBayar === "Sebagian" ? num(d.data.diterima) : 0;
      var sisa = Math.max(0, net - paid);
      if (sisa <= 0) return;
      var jt = d.data.jatuhTempo || "", ov = jt ? diffDays(jt, today()) : 0;
      arRows.push({ doc: d, label: d.data.mode || d.data.terminLabel || "Paket termin", jt: jt, ov: ov, net: net, sisa: sisa, isInv: false });
    });
    arRows.sort(function (a, b) { return b.ov - a.ov; });
    var totPiutang = sum(arRows, function (r) { return r.sisa; });

    var h = '<div class="panel__head"><h2>Ringkasan tagihan termin &amp; piutang — ' + esc((S.project() || {}).name || "") + '</h2>' +
      '<span class="btn-row"><a class="btn btn--sm btn--ghost" href="' + esc(S.base() + "finance/billing/") + '">Paket Tagihan (BIL)</a>' +
      '<a class="btn btn--sm btn--ghost" href="' + esc(S.base() + "finance/cost-control/") + '">Buka Cost Control →</a></span></div>';
    h += '<div class="grid grid-4 ops-kpi">' +
      '<div class="panel kpi"><span class="label">Total termin kontrak</span><span class="value">' + F.rp(totKontrak) + "</span></div>" +
      '<div class="panel kpi"><span class="label">Sudah ditagih (+PPN)</span><span class="value">' + F.rp(totTagih) + "</span></div>" +
      '<div class="panel kpi"><span class="label">Sudah diterima (neto)</span><span class="value">' + F.rp(totTerima) + "</span></div>" +
      '<div class="panel kpi"><span class="label">Sisa piutang klien</span><span class="value">' + F.rp(totPiutang) + "</span></div></div>";

    h += '<h3 class="ops-h2">Termin: ditagih vs diterima</h3>';
    if (!tm.length) h += '<p class="muted small">Belum ada kontrak bertermin. ' + link("KTR", null, "Buka Kontrak di Perencanaan") + ".</p>";
    else h += ptable(["Termin", "Nilai", "Ditagih (+PPN)", "Diterima (neto)", "Status"], tm.map(function (t) {
      return [esc(t.label), F.rp(t.nilai), F.rp(t.ditagih), F.rp(t.diterima), t.diterima ? badge("ok", "Diterima") : t.ditagih ? badge("warn", "Ditagih") : badge("neutral", "Belum ditagih")];
    }), ["Total", F.rp(totKontrak), F.rp(totTagih), F.rp(totTerima), ""], [1, 2, 3]);

    h += '<h3 class="ops-h2">Piutang Klien Belum Lunas</h3>';
    if (!arRows.length) h += '<p class="muted small">Tidak ada piutang tagihan disetujui yang belum lunas.</p>';
    else h += ptable(["Dokumen", "Termin", "Jatuh tempo", "Umur piutang", "Sisa tagihan", ""], arRows.map(function (r) {
      var ag = !r.jt ? badge("neutral", "—") : r.ov <= 0 ? badge("ok", "Belum jatuh tempo") : r.ov <= 7 ? badge("warn", "Lewat " + r.ov + " hr (1–7)") : r.ov <= 30 ? badge("bad", "Lewat " + r.ov + " hr (8–30)") : badge("bad", "Lewat " + r.ov + " hr (>30)");
      return [docLink(r.doc), esc(r.label), F.dateShort(r.jt) || "—", ag, F.rp(r.sisa), r.isInv ? '<button type="button" class="btn btn--sm" data-ops-act="wa-inv" data-id="' + esc(r.doc.id) + '">Ingatkan WA</button>' : ""];
    }), ["Total piutang", "", "", "", F.rp(totPiutang), ""], [4]);
    return h;
  };

  PANELS["fin-cost"] = function () {
    var cs = costSummary({ includePending: ccIncludePending }), rows = cs.rows, br = cs.breakdown;
    var tot = { rab: 0, rap: 0, komitmen: 0, openKomitmen: 0, realisasi: 0, exposure: 0, sisa: 0 };
    rows.forEach(function (r) { Object.keys(tot).forEach(function (k) { tot[k] += r[k] || 0; }); });
    var kas = kasData({ includePending: ccIncludePending });

    var h = '<div class="panel__head"><div><h2>Cost Control — ' + esc((S.project() || {}).name || "") + '</h2>' +
      '<p class="muted small" style="margin:.2rem 0 0">Pengeluaran yang belum masuk kategori RAB tetap dihitung pada baris <strong>Belum dialokasikan</strong> dan masuk ke Total Pengeluaran Proyek.</p></div>' +
      '<span class="btn-row"><a class="btn btn--sm btn--ghost" href="' + esc(S.base() + "finance/pengeluaran/") + '">Pengeluaran &amp; Opname Tukang</a>' +
      '<a class="btn btn--sm btn--ghost" href="' + esc(S.base() + "finance/jurnal/") + '">Jurnal Proyek</a>' +
      '<button type="button" class="btn btn--sm btn--primary" data-ops-act="cc-snap">Buat Arsip Laporan Biaya (PDF)</button></span></div>';

    h += '<div class="fin-cc-bar">' +
      '<label class="fin-cc-bar__toggle">' +
      '<input type="checkbox" data-ops-cc-pending' + (ccIncludePending ? " checked" : "") + '> ' +
      '<span>Sertakan pengeluaran draf / menunggu persetujuan' + (br.pendingCount ? ' <strong>(' + br.pendingCount + ' dok · ' + F.rp(br.pendingTotal) + ')</strong>' : ' (0 dok)') + '</span></label>' +
      (br.unallocated > 0 ? '<span class="badge badge--warn">Belum dialokasi ke kategori RAB: ' + F.rp(br.unallocated) + ' (tetap dihitung di total)</span>' : '<span class="badge badge--ok">Semua pengeluaran sudah teralokasi ke kategori RAB</span>') +
      '</div>';

    h += '<div class="grid grid-4 ops-kpi">' +
      '<div class="panel kpi"><span class="label">Anggaran RAP</span><span class="value">' + F.rp(tot.rap) + '</span><span class="muted small">Nilai RAB: ' + F.rp(tot.rab) + '</span></div>' +
      '<div class="panel kpi"><span class="label">Total Pengeluaran ' + (ccIncludePending ? "(Semua)" : "(Disetujui)") + '</span><span class="value">' + F.rp(tot.realisasi) + '</span><span class="muted small">Teralokasi ' + F.rp(br.allocated) + ' · Belum alokasi ' + F.rp(br.unallocated) + '</span></div>' +
      '<div class="panel kpi"><span class="label">Total Terpakai + PO Berjalan</span><span class="value">' + F.rp(tot.exposure) + '</span><span class="muted small">PO berjalan: ' + F.rp(tot.openKomitmen) + '</span></div>' +
      '<div class="panel kpi"><span class="label">Sisa Anggaran RAP</span><span class="value">' + F.rp(tot.sisa) + '</span><span class="muted small">' + (tot.sisa < 0 ? badge("bad", "Melebihi RAP") : (tot.rap > 0 ? F.num(tot.exposure / tot.rap * 100, 1) + "% terserap" : "RAP belum diisi")) + '</span></div></div>';

    h += '<div class="grid grid-4 ops-kpi" style="margin-top:10px">' +
      '<div class="panel kpi"><span class="label">Material &amp; Alat (BYR)</span><span class="value">' + F.rp(br.materialAlat) + '</span></div>' +
      '<div class="panel kpi"><span class="label">Opname Tukang, Mandor &amp; Lembur</span><span class="value">' + F.rp(br.tukang) + '</span></div>' +
      '<div class="panel kpi"><span class="label">SMKK / K3 (BYR)</span><span class="value">' + F.rp(br.smkk) + '</span></div>' +
      '<div class="panel kpi"><span class="label">Subkon, Umum &amp; Kas Kecil</span><span class="value">' + F.rp(br.subkonUmum + br.kasKecil) + '</span><span class="muted small">Kas kecil: ' + F.rp(br.kasKecil) + '</span></div></div>';

    h += '<h3 class="ops-h2">Rincian Cost Control per Kategori RAB</h3>';
    h += ptable(["Kategori", "Uraian", "RAB", "RAP", "Komitmen (PO)", "PO berjalan", "Realisasi Biaya", "Terpakai + PO", "Sisa anggaran"], rows.map(function (r) {
      var nm = r.isUnallocated ? '<strong>' + esc(r.nama) + '</strong> ' + badge("warn", "Perlu alokasi") : esc(r.nama);
      return [esc(r.kode), nm, F.rp(r.rab), F.rp(r.rap), F.rp(r.komitmen), F.rp(r.openKomitmen), F.rp(r.realisasi), F.rp(r.exposure), (r.sisa < 0 ? badge("bad", "Melebihi") + " " : "") + F.rp(r.sisa)];
    }), ["", "Total Keseluruhan Proyek", F.rp(tot.rab), F.rp(tot.rap), F.rp(tot.komitmen), F.rp(tot.openKomitmen), F.rp(tot.realisasi), F.rp(tot.exposure), F.rp(tot.sisa)], [2, 3, 4, 5, 6, 7, 8]);
    if (!rows.length) h += '<p class="muted small">RAB proyek ini belum ada. Pengeluaran tanpa kategori tetap tampil pada baris “Belum dialokasikan ke kategori RAB”.</p>';
    h += '<p class="muted small">Total Terpakai + PO = Realisasi (BYR Material/SMKK + BYT Opname Tukang + MDR Mandor + LBR Lembur + KAS) + Komitmen PO berjalan; Sisa anggaran = RAP − Total Terpakai.</p>';

    h += '<h3 class="ops-h2">Arus kas per bulan</h3>' + ptable(["Bulan", "Ditagih", "Kas masuk", "Kas keluar", "Saldo kumulatif"], kas.map(function (k) {
      return [esc(k.bulan), F.rp(k.ditagih), F.rp(k.masuk), F.rp(k.keluar), (k.saldo < 0 ? badge("bad", "Defisit") + " " : "") + F.rp(k.saldo)];
    }), null, [1, 2, 3, 4]);

    /* ---- Tagihan Supplier Belum Dibayar (PO Diterima PNR Belum Lunas) ---- */
    var apRows = [];
    approved("PO").forEach(function (po) {
      var r = poRecv(po), totPo = num(po.data.total), recvVal = round(totPo * r.pct), paid = poPaid(po.id, null, !ccIncludePending);
      var dueVal = r.pct > 0 ? Math.max(0, recvVal - paid) : 0;
      if (!(dueVal > 100)) return;
      var v = vendorInfo(po.data.vendor), m3 = poThreeWay(po);
      var daysM = /(\d+)/.exec(String(po.data.syarat || "")), tempoDays = daysM ? +daysM[1] : 0;
      var baseDate = po.data.kirim || po.data.date || today(), jt = addDays(baseDate, tempoDays), ov = diffDays(jt, today());
      apRows.push({ po: po, vendor: po.data.vendor || "—", rek: v.rekening || "", syarat: po.data.syarat || "—", jt: jt, ov: ov, recvVal: recvVal, paid: paid, sisa: dueVal, m3: m3 });
    });
    apRows.sort(function (a, b) { return b.ov - a.ov; });
    h += '<h3 class="ops-h2">Tagihan Supplier Belum Dibayar (barang sudah diterima PNR)</h3>';
    if (!apRows.length) h += '<p class="muted small">Tidak ada tagihan PO belum dibayar (semua barang diterima sudah lunas atau belum ada PNR).</p>';
    else h += ptable(["PO", "Vendor & rekening", "Syarat / est. tempo", "3-Way", "Sisa bayar", ""], apRows.map(function (r) {
      var jtBadge = r.ov > 0 ? badge("bad", "Lewat " + r.ov + " hr") : badge("neutral", F.dateShort(r.jt));
      return [docLink(r.po), "<strong>" + esc(r.vendor) + "</strong>" + (r.rek ? '<br><span class="muted small">' + esc(r.rek) + "</span>" : ""), esc(r.syarat) + "<br>" + jtBadge, badge(r.m3.k, r.m3.t), F.rp(r.sisa), '<button type="button" class="btn btn--sm btn--primary" data-ops-act="byr-from-po" data-id="' + esc(r.po.id) + '">Catat bayar</button>'];
    }), ["Total siap dibayar", "", "", "", F.rp(sum(apRows, function (r) { return r.sisa; })), ""], [4]);

    return h;
  };

  PANELS["hr-sum"] = function () {
    var kry = pkjAll().filter(function (d) { return (d.data.statusKerja || "Aktif") === "Aktif"; });
    var by = {};
    kry.forEach(function (d) { var j = d.data.jenis || "Lainnya"; by[j] = by[j] || { n: 0, up: 0, b: 0 }; by[j].n++; by[j].b += d.data.skema === "Borongan" ? 1 : 0; by[j].up += (d.data.skema === "Borongan" ? 0 : num(d.data.upah)); });
    var jj = JENIS.filter(function (j) { return by[j]; }).concat(Object.keys(by).filter(function (j) { return JENIS.indexOf(j) < 0; }));
    var jak = kry.filter(function (d) { return d.data.bpjsJakon; }).length;
    var h = "<h2>Pekerja aktif</h2>" + ptable(["Jenis", "Orang", "Borongan", "Upah harian (jika masuk semua)"], jj.map(function (j) { return [esc(j), String(by[j].n), String(by[j].b), F.rp(by[j].up)]; }),
      ["Total", String(kry.length), String(kry.filter(function (d) { return d.data.skema === "Borongan"; }).length), F.rp(sum(kry, function (d) { return d.data.skema === "Borongan" ? 0 : d.data.upah; }))], [1, 2, 3]);
    h += '<p class="muted small">BPJS Jasa Konstruksi: ' + jak + " dari " + kry.length + " pekerja aktif terdaftar.</p>";
    var abs = approved("ABS"), uph = S.docs.list({ type: "UPH" }), byt = S.docs.list({ type: "BYT" });
    var open = abs.filter(function (a) {
      var hasUph = uph.some(function (u) { return u.data.abs === a.id && u.status !== "dikembalikan"; });
      var hasByt = byt.some(function (b) { return b.data.abs === a.id && b.status !== "dikembalikan" && b.status !== "ditolak"; });
      return !hasUph && !hasByt;
    });
    h += '<h2 class="ops-h2">Absensi disetujui yang belum dibuat daftar upah / opname tukangnya</h2>' + ptable(["Absensi", "Minggu", "Total upah", ""], open.map(function (a) {
      return [docLink(a), String(a.data.week || ""), F.rp(a.data.totalUpah), '<button type="button" class="btn btn--sm btn--primary" data-ops-act="uph-from-abs" data-id="' + esc(a.id) + '">Buat daftar upah</button>'];
    }), null, [2]);
    if (!open.length) h += '<p class="muted small">' + (abs.length ? "Semua absensi disetujui sudah masuk daftar upah (UPH) atau opname tukang (BYT)." : "Belum ada absensi disetujui — absensi dibuat di Konstruksi → Absensi.") + "</p>";
    return h;
  };

  PANELS["adm-exp"] = function () {
    var l = S.docs.list({ type: "LGL" }).map(function (d) { return { d: d, s: lglStatus(d) }; }).filter(function (r) { return r.s.days !== null && r.s.days <= 30; }).sort(function (a, b) { return a.s.days - b.s.days; });
    var h = "<h2>Dokumen legal yang perlu diperpanjang (&lt; 30 hari)</h2>";
    if (!l.length) h += '<p class="muted small">Tidak ada dokumen yang akan kedaluwarsa dalam 30 hari.</p>';
    else h += ptable(["Dokumen", "Jenis", "Berlaku s.d.", "Status"], l.map(function (r) {
      return ['<a href="#LGL:' + esc(r.d.id) + '">' + esc(r.d.no) + "</a>", esc(r.d.data.jenis || ""), F.dateShort(r.d.data.berlaku), badge(r.s.k, r.s.t)];
    }));
    var openMom = [];
    S.docs.list({ type: "MOM" }).forEach(function (d) {
      ((d.data && d.data.tindakLanjut) || []).forEach(function (r) {
        if (!r.uraian || r.status === "Selesai") return;
        var days = r.target ? diffDays(today(), r.target) : 999;
        openMom.push({ d: d, r: r, days: days });
      });
    });
    openMom.sort(function (a, b) { return a.days - b.days; });
    h += '<h2 class="ops-h2">Tindak lanjut rapat (MoM) yang masih terbuka</h2>';
    if (!openMom.length) h += '<p class="muted small">Tidak ada butir tindak lanjut rapat yang terbuka.</p>';
    else h += ptable(["Notulen", "Tindak lanjut", "PIC", "Target", "Status"], openMom.slice(0, 12).map(function (x) {
      var due = !x.r.target ? badge("neutral", "—") : x.days < 0 ? badge("bad", "Lewat " + (-x.days) + " hr") : x.days <= 3 ? badge("warn", x.days + " hr lagi") : badge("info", F.dateShort(x.r.target));
      return ['<a href="#MOM:' + esc(x.d.id) + '">' + esc(x.d.no) + "</a>", esc(x.r.uraian), esc(x.r.pic || "—"), due, badge(x.r.status === "Proses" ? "info" : "warn", x.r.status || "Terbuka")];
    }));
    return h;
  };

  PANELS["ser-status"] = function () {
    var p = S.project() || {};
    var ba = S.docs.list({ type: "BA" }), pick = function (j) { return ba.filter(function (d) { return d.data.jenis === j; })[0]; };
    var st1 = pick("ST1"), st2 = pick("ST2"), k = ktrDoc(), hari = k ? num(k.data.pemeliharaanHari) : 0;
    var pls = S.docs.list({ type: "PL" }).filter(function (d) { return d.status !== "dikembalikan"; });
    var rows = [].concat.apply([], pls.map(function (d) { return d.data.rows || []; })), done = rows.filter(function (r) { return r.selesai; }).length;
    var grs = S.docs.list({ type: "GRS" }), open = grs.filter(function (g) { return !g.data.selesai; });
    var baCell = function (d, j) {
      if (d) return docLink(d) + " " + badge(d.status === "disetujui" ? "ok" : "warn", (S.STATUS[d.status] || [0, d.status])[1]) + ' <span class="muted small">' + F.dateShort(d.data.date) + "</span>";
      var act = j === "ST2" ? "ba-st2" : "ba-st1";
      var btn = S.atLeast("Team Leader") ? '<button type="button" class="btn btn--sm btn--primary" data-ops-act="' + act + '">Buat BA ' + esc(j) + "</button>" : '<a class="btn btn--sm" href="' + esc((S.href("BA") || "#")) + '">Buka Berita acara</a>';
      return badge("neutral", "Belum ada") + ' <span style="margin-left:6px">' + btn + "</span>";
    };
    var h = "<h2>Status serah terima &amp; pemeliharaan</h2>";
    var cd;
    if (st1) {
      var tgl = st1.data.date || st1.created.slice(0, 10), end = hari ? addDays(tgl, hari) : null;
      if (st2) cd = '<span class="value">Selesai</span><span class="muted small">BA ST2 ' + F.date(st2.data.date) + "</span>";
      else if (end) { var left = diffDays(today(), end); cd = left >= 0 ? '<span class="countdown">' + left + '</span><span>hari lagi</span><span class="muted small">pemeliharaan ' + hari + " hari: " + F.date(tgl) + " → " + F.date(end) + "</span>" : '<span class="value">Berakhir</span><span class="muted small">lewat ' + (-left) + " hari — siapkan BA ST2 &amp; pencairan retensi</span>"; }
      else cd = '<span class="value">—</span><span class="muted small">Lama pemeliharaan belum diisi di Kontrak.</span>';
    } else cd = '<span class="value">Belum mulai</span><span class="muted small">Dihitung dari tanggal BA ST1 + masa pemeliharaan kontrak' + (hari ? " (" + hari + " hari)" : "") + ".</span>";
    var terms = terminList(), last = terms[terms.length - 1], ret = k ? round(num(k.data.nilai) * num(k.data.retensiPct) / 100) : 0;
    var lastInv = last ? (
      S.docs.list({ type: "INV", where: function (d) { return matchTerminIdx(d.data.termin, terms.length - 1) && d.status !== "dikembalikan"; } })[0] ||
      S.docs.list({ type: "BIL", where: function (d) { return matchTerminIdx(d.data.termin, terms.length - 1) && d.status !== "dikembalikan"; } })[0] || null
    ) : null;
    var rc = '<span class="value">' + (ret ? F.rp(ret) : "—") + '</span><span class="muted small">' + (k ? F.num(k.data.retensiPct, 2) + "% dari nilai kontrak" : "Kontrak belum ada.") + "</span>";
    if (last) rc += '<span class="muted small">Termin terakhir: ' + esc(last.label) + " — " + F.rp(last.value) + "</span>" + (lastInv ? "<span>" + docLink(lastInv) + " " + badge(lastInv.data.statusBayar === "Lunas" ? "ok" : "warn", lastInv.data.statusBayar || "Belum") + "</span>"
      : (st2 ? '<button type="button" class="btn btn--sm btn--primary" data-ops-act="inv-retensi">Buat tagihan retensi (INV)</button>' : '<span class="muted small">Tagihan dibuat setelah BA ST2.</span>'));
    h += '<div class="grid grid-3"><section class="panel kpi"><span class="label">Masa pemeliharaan</span>' + cd + '</section>' +
      '<section class="panel kpi"><span class="label">Retensi</span>' + rc + "</section>" +
      '<section class="panel kpi"><span class="label">Punch list</span><span class="value">' + (rows.length ? F.num(done / rows.length * 100, 1) + "%" : "—") + '</span><span class="muted small">' + done + " dari " + rows.length + " temuan selesai · komplain terbuka: " + open.length + "</span></section></div>";
    h += ptable(["Syarat serah terima", "Dokumen / status"], [
      ["Berita acara serah terima I (BA ST1)", baCell(st1, "ST1")], ["Berita acara serah terima II / FHO (BA ST2)", baCell(st2, "ST2")],
      ["Punch list selesai", rows.length ? (done === rows.length ? badge("ok", "Selesai") : badge("warn", (rows.length - done) + " temuan terbuka")) : badge("neutral", "Belum ada punch list")],
      ["Komplain garansi tertutup", grs.length ? (open.length ? badge("warn", open.length + " terbuka") : badge("ok", "Semua selesai")) : badge("neutral", "Belum ada komplain")]]);

    /* ---- Rapor Penutupan Proyek (Post-Mortem) & 1-Klik Portofolio Web ---- */
    var nilaiK = k ? num(k.data.nilai) : num(p.value);
    var costRows = costData(), totRap = sum(costRows, function (r) { return r.rap; }), totReal = sum(costRows, function (r) { return r.realisasi; });
    if (window.DAPlus && DAPlus.btlCalc) { try { var bc = DAPlus.btlCalc(); if (bc && bc.rapTotal > totRap) totRap = bc.rapTotal; } catch (e) {} }
    if (window.DAPlus && DAPlus.rapl) { try { var rl = DAPlus.rapl(); if (rl && rl.total > totReal) totReal = rl.total; } catch (e) {} }
    else if (window.DAPlus && DAPlus.actualCost) { try { var ac = DAPlus.actualCost().total; if (ac > totReal) totReal = ac; } catch (e) {} }
    var marginPlan = nilaiK > 0 && totRap > 0 ? nilaiK - totRap : null;
    var marginAct = nilaiK > 0 && totReal > 0 ? nilaiK - totReal : null;
    var marginPct = marginAct != null && nilaiK > 0 ? (marginAct / nilaiK * 100) : null;
    var prog = window.DACalc && DACalc.realisasi ? DACalc.realisasi({}).total : 0;
    h += '<div class="panel__head ops-h2"><h3>Rapor penutupan proyek (Post-Mortem)</h3>' +
      (S.atLeast("Head") ? '<button type="button" class="btn btn--sm btn--primary" data-ops-act="to-portfolio">Kirim ke draf Portofolio Web →</button>' : "") + "</div>" +
      '<div class="grid grid-4 ops-kpi">' +
      '<div class="panel kpi"><span class="label">Nilai kontrak</span><span class="value">' + (nilaiK ? F.rp(nilaiK) : "—") + '</span><span class="muted small">Progres fisik ' + F.pct(prog, 1) + "</span></div>" +
      '<div class="panel kpi"><span class="label">Target RAP</span><span class="value">' + (totRap ? F.rp(totRap) : "—") + '</span><span class="muted small">' + (marginPlan != null ? "Target margin " + F.rp(marginPlan) : "RAP belum diisi") + "</span></div>" +
      '<div class="panel kpi"><span class="label">Biaya aktual</span><span class="value">' + (totReal ? F.rp(totReal) : "—") + '</span><span class="muted small">' + (totRap > 0 && totReal > 0 ? (totReal <= totRap ? "Hemat " + F.rp(totRap - totReal) : "Melebihi RAP " + F.rp(totReal - totRap)) : "Realisasi biaya") + "</span></div>" +
      '<div class="panel kpi"><span class="label">Margin aktual</span><span class="value">' + (marginAct != null ? F.rp(marginAct) : "—") + '</span><span class="muted small">' + (marginPct != null ? F.num(marginPct, 1) + "% dari kontrak" : "Menunggu biaya") + "</span></div></div>";
    return h;
  };

  var ACTS = {
    "rfq-from-mr": function (id) {
      var mr = S.docs.get(id), mv = (mr && mr.data && mr.data.vendor && !/^Kategori |^Belum ditentukan$/i.test(mr.data.vendor)) ? mr.data.vendor : "";
      return DF.createFrom("RFQ", { data: { mr: id, v1: mv, perlu: (mr && mr.data && mr.data.perlu) || "", date: today(), items: rfqItemsFromMr(mr), itemsInit: true }, links: [id] }, "RFQ dari " + mr.no);
    },
    "po-from-mr": function (id) {
      var mr = S.docs.get(id), mv = (mr && mr.data && mr.data.vendor && !/^Kategori |^Belum ditentukan$/i.test(mr.data.vendor)) ? mr.data.vendor : "";
      return DF.createFrom("PO", { data: { mr: id, vendor: mv, kirim: (mr && mr.data && mr.data.perlu) || "", date: today(), items: mrItems(mr), itemsInit: true }, links: [id] }, "Dari " + mr.no);
    },
    "pnr-from-po": function (id) { var po = S.docs.get(id); return DF.createFrom("PNR", { data: { po: id, date: today(), items: pnrRows(po), itemsInit: true }, links: [id] }, "Dari " + po.no); },
    "byr-from-po": function (id) {
      var po = S.docs.get(id); if (!po) return "";
      var r = poRecv(po), tot = num(po.data.total), recvVal = round(tot * r.pct), paid = poPaid(po.id, null, !ccIncludePending), sisa = Math.max(0, recvVal - paid);
      return createSafe("BYR", "D6", { data: { kategori: "Material", po: po.id, penerima: po.data.vendor || "", nilai: sisa || tot, date: today(), ket: "Pembayaran " + po.no + " (" + Math.round(r.pct * 100) + "% diterima PNR)" }, links: [po.id] }, "Bayar " + po.no, "Finance");
    },
    "wa-inv": function (id) { var inv = S.docs.get(id); if (inv) waOpen(clientPhone(), invWaText(inv)); return ""; },
    "cc-snap": function () { return DF.createFrom("CC", { data: snapshot() }, "Snapshot cost control"); },
    "uph-from-abs": function (id) { var a = S.docs.get(id); return DF.createFrom("UPH", { data: { abs: id, week: a.data.week, seksi: weekSeksi(a.data.week), date: today(), rows: uphRowsFromAbs(a), rowsInit: true }, links: [id] }, "Dari " + a.no); },
    "inv-retensi": function () { var n = terminList().length - 1; return createSafe("INV", "D6", { data: { termin: n, date: today(), statusBayar: "Belum" } }, "Tagihan retensi", "Finance"); },
    "ba-st1": function () { var k = ktrDoc(); return createSafe("BA", "D4", { data: { jenis: "ST1", date: today(), masaPemeliharaan: k ? num(k.data.pemeliharaanHari) : 90 } }, "BAST-1 dari Serah terima", "Konstruksi"); },
    "ba-st2": function () { var st1 = S.docs.list({ type: "BA" }).filter(function (d) { return d.data.jenis === "ST1"; })[0]; return createSafe("BA", "D4", { data: { jenis: "ST2", date: today(), refST1: st1 ? st1.id : "" } }, "BAST-2 dari Serah terima", "Konstruksi"); },
    "to-portfolio": function () {
      var p = S.project() || {}; if (!p.code) return "";
      var payload = {
        code: p.code, name: p.name || p.code, location: p.location || "", area: p.area || "",
        type: p.type || "Rumah tinggal", scope: p.scope || "Design & Build",
        year: String(new Date().getFullYear()),
        summary: "Proyek " + (p.type || "arsitektur") + " " + (p.name || "") + (p.location ? " di " + p.location : "") + (p.area ? " seluas " + p.area + " m²" : "") + " (" + (p.scope || "Design & Build") + ")."
      };
      try { sessionStorage.setItem("da_pf_import:" + p.code, JSON.stringify(payload)); } catch (e) {}
      return S.base() + "jurnal/portofolio/#from-project=" + encodeURIComponent(p.code);
    }
  };

  function renderPanels() {
    document.querySelectorAll("[data-ops]").forEach(function (el) {
      var fn = PANELS[el.getAttribute("data-ops")];
      if (!fn) return;
      try { el.innerHTML = fn(); } catch (e) { el.innerHTML = '<p class="muted small">Panel gagal dimuat: ' + esc(e.message) + "</p>"; console.error(e); }
    });
    vis();
  }
  function vis() {
    var editing = /^[A-Z]+:/.test(decodeURIComponent(location.hash.slice(1)));
    document.querySelectorAll("[data-ops]").forEach(function (el) { el.hidden = editing; });
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-ops-act]"); if (!b) return;
    var fn = ACTS[b.getAttribute("data-ops-act")];
    try { go(fn(b.getAttribute("data-id"))); } catch (err) { toast(err.message || "Gagal menjalankan aksi.", "bad"); }
  });
  document.addEventListener("change", function (e) {
    var cb = e.target.closest("[data-ops-cc-pending]");
    if (!cb) return;
    ccIncludePending = !!cb.checked;
    renderPanels();
  });
  window.addEventListener("hashchange", vis);
  var tmr = null;
  function schedule() { clearTimeout(tmr); tmr = setTimeout(renderPanels, 150); }
  document.addEventListener("DOMContentLoaded", function () {
    S.ready().then(function () { setTimeout(renderPanels, 30); });
    S.on("docs", schedule); S.on("data", schedule);
  });

  window.DAOps = {
    costData: costData,
    costSummary: costSummary,
    kasData: kasData,
    terminData: terminData,
    rabSections: rabSections,
    bytBoronganCalc: bytBoronganCalc,
    invTagihan: invTagihan,
    invNeto: invNeto,
    invDiterima: invDiterima
  };
})();
