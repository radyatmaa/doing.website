/* =========================================================
   D3 Perencanaan (umum) — Ringkasan, Kontrak (KTR), Jadwal & Kurva S (JDW),
   Pengawasan (RPB, LPB), Dokumen unggah (DOK).
   Memakai DAStore / DACalc / DAForms (berkas inti). RAB/RAP/DHSP/AHSP ada di berkas agen lain.
   ========================================================= */
(function () {
  "use strict";
  var S = window.DAStore, DF = window.DAForms, C = window.DACalc;
  if (!S || !DF || !C) return;
  var F = S.fmt, esc = F.esc;

  /* ---------------- util ---------------- */
  function pad(n) { return String(n).padStart(2, "0"); }
  function n4(x) { return Math.round((+x || 0) * 10000) / 10000; }
  function sum(a) { return (a || []).reduce(function (s, v) { return s + (+v || 0); }, 0); }
  function zeros(n) { var a = []; for (var i = 0; i < n; i++) a.push(0); return a; }
  function proj() { return S.project() || {}; }
  function weeksArr() { return S.data("weeks") || []; }
  function nW() { return weeksArr().length || proj().weeks || 12; }
  function weekNow() { return C.weekOf(S.today()); }
  function link(path) { return S.base() + path; }
  function badge(kind, text) { return '<span class="badge badge--' + kind + '">' + esc(text) + "</span>"; }
  function addDays(iso, d) {
    var t = new Date(iso + "T00:00:00"); t.setDate(t.getDate() + d);
    return t.getFullYear() + "-" + pad(t.getMonth() + 1) + "-" + pad(t.getDate());
  }
  function numFmt(x, d) { return F.num(x, d == null ? 2 : d); }
  function debounce(fn, ms) { var t; return function () { var a = arguments, self = this; clearTimeout(t); t = setTimeout(function () { fn.apply(self, a); }, ms); }; }
  function statusBadge(st) { return DF.statusBadge(st); }
  function roundThousand(x) { return Math.round((+x || 0) / 1000) * 1000; }

  /* ---------------- jadwal: bobot mingguan, snapshot, Kurva S ---------------- */
  function itemWeekly(it, n) {   // bobot item per minggu, diskalakan agar Σ = bobot item terkini (sama dengan DACalc.kurvaS)
    var p = it.plan || [], s = sum(p), out = zeros(n);
    if (!s) return out;
    var k = (it.bobotCalc || 0) / s;
    p.forEach(function (v, w) { if (w < n) out[w] = (+v || 0) * k; });
    return out;
  }
  function realSeries() {   // kumulatif realisasi (dari LH) per minggu yang sudah berjalan; minggu depan = null
    var today = S.today();
    return weeksArr().map(function (w) {
      if (w.start > today) return null;
      return n4(C.realisasi({ upTo: w.end < today ? w.end : today }).total);
    });
  }
  function snapshot(rab, real) {
    rab = rab || S.data("rab") || [];
    var n = nW(), items = C.rabItems(rab), secs = {}, order = [];
    items.forEach(function (it) {
      var s = secs[it.sec];
      if (!s) {
        s = secs[it.sec] = { no: it.sec, name: it.secName, bobot: 0, weekly: zeros(n), first: 0, last: 0, items: 0, scheduled: 0, _subMap: {}, _subOrder: [] };
        order.push(it.sec);
      }
      var subKey = (it.sub || "") + "||" + (it.subName || "");
      var sb = s._subMap[subKey];
      if (!sb) {
        sb = s._subMap[subKey] = { no: it.sub || "", name: it.subName || "", bobot: 0, weekly: zeros(n), first: 0, last: 0, items: 0, scheduled: 0, _grpMap: {}, _grpOrder: [] };
        s._subOrder.push(subKey);
      }
      var grpName = String(it.group || "").trim();
      var gp = null;
      if (grpName) {
        gp = sb._grpMap[grpName];
        if (!gp) {
          gp = sb._grpMap[grpName] = { name: grpName, bobot: 0, weekly: zeros(n), first: 0, last: 0, items: 0, scheduled: 0 };
          sb._grpOrder.push(grpName);
        }
      }
      s.bobot += it.bobotCalc; s.items++;
      sb.bobot += it.bobotCalc; sb.items++;
      if (gp) { gp.bobot += it.bobotCalc; gp.items++; }

      var wk = itemWeekly(it, n), any = false;
      wk.forEach(function (v, i) {
        if (v > 0) {
          any = true;
          s.weekly[i] += v; if (!s.first || i + 1 < s.first) s.first = i + 1; if (i + 1 > s.last) s.last = i + 1;
          sb.weekly[i] += v; if (!sb.first || i + 1 < sb.first) sb.first = i + 1; if (i + 1 > sb.last) sb.last = i + 1;
          if (gp) { gp.weekly[i] += v; if (!gp.first || i + 1 < gp.first) gp.first = i + 1; if (i + 1 > gp.last) gp.last = i + 1; }
        }
      });
      if (any) { s.scheduled++; sb.scheduled++; if (gp) gp.scheduled++; }
    });
    var rows = order.map(function (k) {
      var s = secs[k];
      var subs = s._subOrder.map(function (sk) {
        var sb = s._subMap[sk];
        var groups = sb._grpOrder.map(function (gk) {
          var g = sb._grpMap[gk];
          return { name: g.name, bobot: n4(g.bobot), weekly: g.weekly.map(n4), first: g.first, last: g.last, items: g.items, scheduled: g.scheduled };
        });
        return { no: sb.no, name: sb.name, bobot: n4(sb.bobot), weekly: sb.weekly.map(n4), first: sb.first, last: sb.last, items: sb.items, scheduled: sb.scheduled, groups: groups };
      });
      return { no: s.no, name: s.name, bobot: n4(s.bobot), weekly: s.weekly.map(n4), first: s.first, last: s.last, items: s.items, scheduled: s.scheduled, subs: subs };
    });
    return { kurvaS: C.kurvaS(rab, n), rows: rows, real: real || realSeries(), weeks: n, total: C.rabTotal(rab), snapDate: S.today() };
  }

  /* grafik Kurva S (SVG buatan sendiri): batang = bobot rencana per minggu (sumbu kanan), garis tebal = kumulatif rencana,
     garis tipis titik-titik = baseline awal terkunci, garis putus-putus = realisasi (LH), garis tegak putus-putus = hari ini */
  function chartSvg(ks, real, todayF, screen, baseKs) {
    var n = ks.length; if (!n) return "";
    /* layar ponsel: kanvas sempit (360) agar huruf sumbu tetap terbaca; laporan/cetak selalu 760 */
    var nar = !!(screen && window.matchMedia && window.matchMedia("(max-width: 640px)").matches), FS = nar ? 12 : 11;
    var W = nar ? 360 : 760, H = 300, L = nar ? 38 : 46, R = nar ? 34 : 46, T = 20, B = 34, pw = W - L - R, ph = H - T - B, i;
    var maxP = 5; ks.forEach(function (k) { if (k.plan > maxP) maxP = k.plan; }); maxP = Math.ceil(maxP / 5) * 5;
    function X(f) { return (L + f / n * pw).toFixed(1); }
    function Y(v) { return (T + ph - v / 100 * ph).toFixed(1); }
    function YB(v) { return (T + ph - v / maxP * ph).toFixed(1); }
    var s = '<svg class="d3-svg" viewBox="0 0 ' + W + " " + H + '" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Kurva S: bobot rencana per minggu, kumulatif rencana' + (baseKs && baseKs.length ? ", baseline awal" : "") + (real ? " dan realisasi" : "") + '">';
    for (i = 0; i <= 5; i++) {
      var yy = Y(i * 20);
      s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + yy + '" y2="' + yy + '" stroke="#ddd" stroke-width="1"/>' +
        '<text x="' + (L - 6) + '" y="' + (+yy + 4) + '" text-anchor="end" font-size="' + FS + '" fill="#111">' + i * 20 + '%</text>' +
        '<text x="' + (W - R + 6) + '" y="' + (+yy + 4) + '" font-size="' + (FS - 1) + '" fill="#555">' + F.num(maxP * i / 5, maxP < 10 ? 1 : 0) + "%</text>";
    }
    s += '<line x1="' + L + '" x2="' + L + '" y1="' + T + '" y2="' + (T + ph) + '" stroke="#111"/><line x1="' + L + '" x2="' + (W - R) + '" y1="' + (T + ph) + '" y2="' + (T + ph) + '" stroke="#111"/>';
    var bw = pw / n * 0.56;
    ks.forEach(function (k, j) {
      if (k.plan > 0) s += '<rect x="' + (+X(j + 0.5) - bw / 2).toFixed(1) + '" y="' + YB(k.plan) + '" width="' + bw.toFixed(1) + '" height="' + (T + ph - YB(k.plan)).toFixed(1) + '" fill="#c9c9c9"><title>W' + k.w + ": bobot " + numFmt(k.plan, 2) + "%</title></rect>";
      if (pw / n >= (nar ? 24 : 22) || j % 2 === 0) s += '<text x="' + X(j + 0.5) + '" y="' + (H - 16) + '" text-anchor="middle" font-size="' + FS + '" fill="#111">W' + k.w + "</text>";
    });
    s += '<text x="' + X(0) + '" y="' + (H - 16) + '" text-anchor="middle" font-size="' + (FS - 1) + '" fill="#111">MC0</text>';
    if (baseKs && baseKs.length) {
      var bp = [X(0) + "," + Y(0)];
      baseKs.forEach(function (k, j) {
        if (j + 1 <= n) bp.push(X(j + 1) + "," + Y(Math.min(100, Math.max(0, +k.cum || 0))));
      });
      if (bp.length > 1) s += '<polyline points="' + bp.join(" ") + '" fill="none" stroke="#767676" stroke-width="1.6" stroke-dasharray="3 3" stroke-linejoin="round"><title>Baseline awal terkunci (' + baseKs.length + ' minggu)</title></polyline>';
    }
    var pts = [X(0) + "," + Y(0)];
    ks.forEach(function (k, j) { pts.push(X(j + 1) + "," + Y(k.cum)); });
    s += '<polyline points="' + pts.join(" ") + '" fill="none" stroke="#111" stroke-width="2.4" stroke-linejoin="round"/>';
    ks.forEach(function (k, j) { s += '<circle cx="' + X(j + 1) + '" cy="' + Y(k.cum) + '" r="2.4" fill="#111"><title>W' + k.w + ": kumulatif rencana " + numFmt(k.cum, 2) + "%</title></circle>"; });
    if (real) {
      var rp = [X(0) + "," + Y(0)], dots = "";
      real.forEach(function (v, j) {
        if (v == null) return;
        var w = j + 1, xf = (todayF && todayF > j && todayF < w) ? todayF : w;
        rp.push(X(xf) + "," + Y(v));
        dots += '<circle cx="' + X(xf) + '" cy="' + Y(v) + '" r="3.4" fill="#fff" stroke="#111" stroke-width="1.6"><title>W' + w + ": realisasi kumulatif " + numFmt(v, 2) + "%</title></circle>";
      });
      if (rp.length > 1) s += '<polyline points="' + rp.join(" ") + '" fill="none" stroke="#111" stroke-width="1.8" stroke-dasharray="6 4"/>' + dots;
    }
    if (todayF && todayF > 0 && todayF <= n) {
      s += '<line x1="' + X(todayF) + '" x2="' + X(todayF) + '" y1="' + T + '" y2="' + (T + ph) + '" stroke="#111" stroke-width="1" stroke-dasharray="2 3"/>' +
        '<text x="' + X(todayF) + '" y="' + (T - 4) + '" text-anchor="middle" font-size="' + (FS - 1) + '" fill="#111">Hari ini</text>';
    }
    return s + "</svg>";
  }
  function legendHtml(withReal, withBase) {
    return '<p class="d3-legend report__note"><span class="d3-li"><span class="d3-lg d3-lg--bar"></span> Bobot rencana per minggu (skala kanan)</span> <span class="d3-li"><span class="d3-lg d3-lg--line"></span> Kumulatif rencana aktif</span>' +
      (withBase ? ' <span class="d3-li"><span class="d3-lg d3-lg--base"></span> Baseline kontrak awal</span>' : "") +
      (withReal ? ' <span class="d3-li"><span class="d3-lg d3-lg--dash"></span> Realisasi kumulatif (dari laporan harian)</span> <span class="d3-li"><span class="d3-lg d3-lg--today"></span> Hari ini</span>' : "") + "</p>";
  }
  function todayFrac() { var d = C.dayOf(S.today()); return d >= 1 ? d / 7 : 0; }
  function realCum(snap, i) { return snap.real && snap.real[i] != null ? snap.real[i] : null; }

  /* tabel kategori (dan opsional Sub Kategori + Kelompok) × minggu */
  function secTable(snap, report, detailed) {
    var n = snap.weeks, cls = report ? "rtable rtable--gantt" : "table d3-sectable", h = "";
    var wk = weeksArr();
    h += '<div class="' + (report ? "rtable-wrap" : "table-wrap") + '"><table class="' + cls + '"><thead><tr><th>No</th><th>' + (detailed ? "Kategori › Sub Kategori › Kelompok Pekerjaan" : "Kategori pekerjaan") + '</th><th>Bobot %</th><th title="Tanggal mulai, progres 0%">MC0' + (wk[0] ? '<br><span class="d3-wd">' + esc(F.dateShort(wk[0].start)) + "</span>" : "") + "</th>";
    for (var w = 1; w <= n; w++) h += "<th>W" + w + (wk[w - 1] ? '<br><span class="d3-wd">' + esc(F.dateShort(wk[w - 1].end)) + "</span>" : "") + "</th>";
    h += "<th>Σ</th></tr>";
    if (report) { h += '<tr class="colno"><th>[1]</th><th>[2]</th><th>[3]</th><th>[4]</th>'; for (w = 1; w <= n; w++) h += "<th>[" + (4 + w) + "]</th>"; h += "<th>[" + (5 + n) + "]</th></tr>"; }
    h += "</thead><tbody>";
    function weekCells(arr) {
      return (arr || []).map(function (v) { return '<td class="num' + (v > 0 ? " d3-on" : "") + '">' + (v > 0 ? numFmt(v, 2) : "") + "</td>"; }).join("");
    }
    snap.rows.forEach(function (r) {
      h += '<tr class="' + (detailed ? "d3-catrow" : "") + '"><td class="ctr">' + esc(r.no) + "</td><td>" + esc(r.name) + '</td><td class="num">' + numFmt(r.bobot, 3) + "</td><td></td>" + weekCells(r.weekly) + '<td class="num">' + numFmt(sum(r.weekly), 3) + "</td></tr>";
      if (detailed && r.subs && r.subs.length) {
        r.subs.forEach(function (sb) {
          if (sb.name) {
            h += '<tr class="d3-subrow"><td class="ctr">' + esc(sb.no || "") + '</td><td>' + esc(sb.name) + '</td><td class="num">' + numFmt(sb.bobot, 3) + "</td><td></td>" + weekCells(sb.weekly) + '<td class="num">' + numFmt(sum(sb.weekly), 3) + "</td></tr>";
          }
          (sb.groups || []).forEach(function (g) {
            h += '<tr class="d3-grprow"><td class="ctr">▸</td><td>' + esc(g.name) + '</td><td class="num">' + numFmt(g.bobot, 3) + "</td><td></td>" + weekCells(g.weekly) + '<td class="num">' + numFmt(sum(g.weekly), 3) + "</td></tr>";
          });
        });
      }
    });
    h += "</tbody><tfoot>";
    h += '<tr><td colspan="2">RENCANA per minggu</td><td class="num">' + numFmt(sum(snap.rows.map(function (r) { return r.bobot; })), 3) + '</td><td class="num">0</td>' + snap.kurvaS.map(function (k) { return '<td class="num">' + numFmt(k.plan, 2) + "</td>"; }).join("") + '<td class="num">' + numFmt(sum(snap.kurvaS.map(function (k) { return k.plan; })), 2) + "</td></tr>";
    var r0 = snap.real && snap.real.some(function (v) { return v != null; });
    h += '<tr><td colspan="3">KUMULATIF RENCANA</td><td class="num">' + numFmt(0, 2) + "</td>" + snap.kurvaS.map(function (k) { return '<td class="num">' + numFmt(k.cum, 2) + "</td>"; }).join("") + "<td></td></tr>";
    h += '<tr><td colspan="3">KUMULATIF REALISASI</td><td class="num">' + (r0 ? numFmt(0, 2) : "") + "</td>" + snap.kurvaS.map(function (k, i) { var v = realCum(snap, i); return '<td class="num">' + (v == null ? "" : numFmt(v, 2)) + "</td>"; }).join("") + "<td></td></tr>";
    h += '<tr><td colspan="3">DEVIASI (realisasi − rencana)</td><td class="num">' + (r0 ? numFmt(0, 2) : "") + "</td>" + snap.kurvaS.map(function (k, i) { var v = realCum(snap, i); return '<td class="num">' + (v == null ? "" : numFmt(v - k.cum, 2)) + "</td>"; }).join("") + "<td></td></tr>";
    return h + "</tfoot></table></div>";
  }

  /* ---------------- kontrak (KTR) ---------------- */
  var ksMemo = { t: 0, v: null };
  function ksCached() { var t = Date.now(); if (!ksMemo.v || t - ksMemo.t > 800) { ksMemo = { t: t, v: C.kurvaS() }; } return ksMemo.v; }
  function terminStd() {
    return [
      { label: "Termin I — Uang muka", pct: 30, syarat: "Penandatanganan kontrak", progress: 0 },
      { label: "Termin II", pct: 20, syarat: "Progres fisik minimum 35%", progress: 35 },
      { label: "Termin III", pct: 20, syarat: "Progres fisik minimum 70%", progress: 70 },
      { label: "Termin IV", pct: 25, syarat: "Progres fisik 100% dan BAST-1", progress: 100 },
      { label: "Termin V — Retensi", pct: 5, syarat: "Akhir masa pemeliharaan dan BAST-2", progress: 0 }
    ];
  }
  /* Kerangka pasal pokok format surat perjanjian (baku Indonesia).
     Isi per pasal: satu baris = satu ayat; baris "a. …" = huruf di bawah ayat sebelumnya.
     Penanda {…} diganti otomatis dengan isian kontrak saat dicetak (lihat PASAL_VARS). */
  function pasalStd() {
    var P = function (pokok, isi) { return { pokok: pokok, isi: isi.join("\n") }; };
    return [
      P("Lingkup Pekerjaan", [
        "PIHAK PERTAMA memberikan tugas kepada PIHAK KEDUA, dan PIHAK KEDUA menerima tugas tersebut, untuk melaksanakan pekerjaan {proyek} yang berlokasi di {lokasi}.",
        "Lingkup pekerjaan meliputi {lingkup} sesuai dengan gambar kerja, Rencana Anggaran Biaya (RAB), Rencana Kerja dan Syarat-syarat (RKS), serta jadwal pelaksanaan yang merupakan bagian tidak terpisahkan dari Perjanjian ini."]),
      P("Dokumen Kontrak", [
        "Dokumen-dokumen berikut merupakan satu kesatuan dan bagian yang tidak terpisahkan dari Perjanjian ini:",
        "a. Surat Perjanjian ini beserta adendumnya;", "b. Rencana Kerja dan Syarat-syarat (RKS);", "c. gambar kerja;", "d. Rencana Anggaran Biaya (RAB); dan", "e. jadwal pelaksanaan (Kurva S).",
        "Apabila terdapat pertentangan di antara dokumen-dokumen tersebut, yang berlaku adalah dokumen dengan urutan lebih tinggi sebagaimana dimaksud pada ayat (1)."]),
      P("Nilai Kontrak", [
        "Nilai kontrak adalah sebesar {nilai} ({terbilang}), sudah termasuk biaya umum dan keuntungan PIHAK KEDUA.",
        "Nilai kontrak bersifat harga tetap (lump sum) dan tidak dapat diubah, kecuali terdapat perubahan pekerjaan yang disetujui secara tertulis oleh PARA PIHAK sebagaimana diatur dalam Pasal 7."]),
      P("Cara Pembayaran", [
        "Pembayaran dilakukan secara bertahap sesuai tabel termin pembayaran yang tercantum dalam Perjanjian ini.",
        "Setiap termin ditagihkan oleh PIHAK KEDUA setelah syarat progres dan dokumen pendukung terpenuhi, dan dibayar oleh PIHAK PERTAMA paling lambat 14 (empat belas) hari kalender sejak tagihan diterima secara lengkap.",
        "Retensi sebesar {retensi} dari nilai kontrak ditahan oleh PIHAK PERTAMA dan dibayarkan setelah masa pemeliharaan berakhir."]),
      P("Jangka Waktu Pelaksanaan", [
        "Jangka waktu pelaksanaan pekerjaan adalah {durasi}, terhitung sejak tanggal {mulai} sampai dengan tanggal {selesai}.",
        "Perpanjangan jangka waktu hanya dapat diberikan atas persetujuan tertulis PIHAK PERTAMA dan dituangkan dalam adendum."]),
      P("Denda Keterlambatan", [
        "Apabila PIHAK KEDUA terlambat menyelesaikan pekerjaan karena kelalaiannya, PIHAK KEDUA dikenakan denda sebesar {denda} dari nilai kontrak untuk setiap hari keterlambatan.",
        "Jumlah denda keterlambatan paling banyak {dendaMaks} dari nilai kontrak."]),
      P("Perubahan Pekerjaan", [
        "Penambahan dan/atau pengurangan pekerjaan dicatat dalam Perintah Perubahan Pekerjaan (Contract Change Order/CCO) dan berlaku setelah disetujui secara tertulis oleh PARA PIHAK.",
        "Perubahan yang memengaruhi nilai kontrak dan/atau jangka waktu pelaksanaan dituangkan dalam adendum Perjanjian ini."]),
      P("Serah Terima dan Masa Pemeliharaan", [
        "Setelah pekerjaan selesai 100% (seratus persen), PARA PIHAK menandatangani Berita Acara Serah Terima Pertama (BAST-1).",
        "Masa pemeliharaan berlaku selama {pemeliharaan} sejak BAST-1; selama masa tersebut PIHAK KEDUA wajib memperbaiki cacat pekerjaan atas biayanya sendiri.",
        "Setelah masa pemeliharaan berakhir dan seluruh perbaikan selesai, PARA PIHAK menandatangani Berita Acara Serah Terima Kedua (BAST-2)."]),
      P("Keadaan Kahar", [
        "Keadaan kahar adalah keadaan di luar kehendak PARA PIHAK yang tidak dapat diperkirakan sebelumnya, antara lain bencana alam, kebakaran, perang, huru-hara, dan kebijakan pemerintah yang secara langsung memengaruhi pelaksanaan pekerjaan.",
        "Pihak yang mengalami keadaan kahar wajib memberitahukannya secara tertulis kepada pihak lainnya paling lambat 7 (tujuh) hari kalender sejak keadaan kahar terjadi."]),
      P("Penyelesaian Perselisihan", [
        "Perselisihan yang timbul dari Perjanjian ini diselesaikan secara musyawarah untuk mencapai mufakat.",
        "Apabila musyawarah tidak mencapai mufakat dalam waktu 30 (tiga puluh) hari kalender, PARA PIHAK sepakat menyelesaikannya melalui Kepaniteraan Pengadilan Negeri {domisili}."]),
      P("Penutup", [
        "Perjanjian ini dibuat dalam rangkap 2 (dua), masing-masing bermeterai cukup dan mempunyai kekuatan hukum yang sama, serta berlaku sejak ditandatangani oleh PARA PIHAK."])
    ].map(function (r, i) { r.pasal = "Pasal " + (i + 1); return r; });
  }
  var PASAL_VARS = "{proyek} {lokasi} {lingkup} {nilai} {terbilang} {retensi} {durasi} {mulai} {selesai} {denda} {dendaMaks} {pemeliharaan} {pihak1} {pihak2} {domisili}";
  function pasalVars(x, p) {
    var DIG = ["nol", "satu", "dua", "tiga", "empat", "lima", "enam", "tujuh", "delapan", "sembilan"];
    var kata = function (v) {   // 0,1 → "nol koma satu"; 14 → "empat belas"
      var str = String(+v), parts = str.split(".");
      var w = F.terbilang(+parts[0]).replace(/ rupiah$/i, "").trim().toLowerCase();
      if (parts[1]) w += " koma " + parts[1].split("").map(function (d) { return DIG[+d]; }).join(" ");
      return w;
    };
    var e = endDate(x), pct = function (v) { return v != null && v !== "" ? String(+v).replace(".", ",") + "% (" + kata(v) + " persen)" : "…"; };
    return { proyek: p.name || "…", lokasi: p.location || "…", lingkup: (p.work || p.scope || "…").toLowerCase(), nilai: x.nilai ? F.rp(x.nilai) : "…",
      terbilang: x.nilai ? F.terbilang(x.nilai).toLowerCase() : "…", retensi: pct(x.retensiPct), denda: pct(x.dendaPct), dendaMaks: pct(x.dendaMaksPct),
      durasi: x.durasiMinggu ? x.durasiMinggu + " (" + kata(x.durasiMinggu) + ") minggu" : "…",
      mulai: x.mulai ? F.date(x.mulai) : "…", selesai: e ? F.date(e) : "…",
      pemeliharaan: x.pemeliharaanHari ? x.pemeliharaanHari + " (" + kata(x.pemeliharaanHari) + ") hari kalender" : "…",
      pihak1: x.pihak1 || "PIHAK PERTAMA", pihak2: x.pihak2 || "PIHAK KEDUA", domisili: x.domisili || "…" };
  }
  /* isi pasal → HTML format perjanjian: ayat (1), (2) … dengan huruf a., b. bertakuk gantung */
  function pasalHtml(rows, x, p) {
    var V = pasalVars(x, p);
    var fill = function (t) { return esc(String(t || "").replace(/\{(\w+)\}/g, function (m, k) { return V[k] != null ? V[k] : m; })).replace(/\b(PIHAK PERTAMA|PIHAK KEDUA|PARA PIHAK)\b/g, "<strong>$1</strong>"); };
    var h = '<div class="legal">';
    rows.forEach(function (r, i) {
      var ayat = [];
      String(r.isi || "").split(/\n+/).map(function (l) { return l.trim(); }).filter(Boolean).forEach(function (l) {
        var hm = l.match(/^([a-z])[.)]\s+(.*)$/);
        if (hm && ayat.length) { ayat[ayat.length - 1].huruf.push(hm[2]); return; }
        ayat.push({ t: l.replace(/^\(?\d+\)?[.)]?\s+/, ""), huruf: [] });
      });
      var no = /^pasal\s+\d+/i.test(r.pasal || "") ? r.pasal.replace(/^pasal/i, "Pasal") : "Pasal " + (i + 1);
      h += '<section class="legal__pasal"><h4 class="legal__no">' + esc(no) + '</h4><h5 class="legal__judul">' + esc(r.pokok || "") + "</h5>";
      var huruf = function (list) { return list.length ? '<ol class="legal__huruf">' + list.map(function (t, k) { return '<li><span class="legal__n">' + String.fromCharCode(97 + k) + '.</span><span>' + fill(t) + "</span></li>"; }).join("") + "</ol>" : ""; };
      if (ayat.length === 1) h += '<div class="legal__tunggal"><p>' + fill(ayat[0].t) + "</p>" + huruf(ayat[0].huruf) + "</div>";
      else h += '<ol class="legal__ayat">' + ayat.map(function (a, k) { return '<li><span class="legal__n">(' + (k + 1) + ')</span><div><p>' + fill(a.t) + "</p>" + huruf(a.huruf) + "</div></li>"; }).join("") + "</ol>";
      h += "</section>";
    });
    return h + "</div>";
  }
  function endDate(d) { return d.mulai && d.durasiMinggu ? addDays(d.mulai, d.durasiMinggu * 7 - 1) : ""; }

  DF.define({
    type: "KTR", title: "Kontrak", reportTitle: "RINGKASAN KONTRAK & TERMIN PEMBAYARAN", no: "KTR-{S}-{nn}",
    single: true, create: "Head", approve: { check: "Head", approve: "CEO" }, orientation: "portrait",
    sign: [["Dibuat oleh", "Head Finance"], ["Diperiksa oleh", "Head Konstruksi"], ["Disetujui oleh", "CEO"]],
    intro: "Satu kontrak per proyek: nilai, para pihak, waktu, termin pembayaran, dan pasal pokok. Persentase termin harus berjumlah 100%.",
    list: [
      { label: "Nomor kontrak", get: function (d) { return esc(d.data.nomor || "—") + (d.data.asumsi ? " " + badge("warn", "Asumsi") : ""); } },
      { label: "Nilai", num: true, get: function (d) { return esc(F.rp(d.data.nilai)); } },
      { label: "Mulai", get: function (d) { return esc(F.dateShort(d.data.mulai)); } }
    ],
    summary: function (d) { return (d.data.nomor || "") + " " + F.rp(d.data.nilai); },
    fields: [
      { type: "section", label: "Nomor & para pihak" },
      { key: "nomor", label: "Nomor kontrak", type: "text", placeholder: "mis. 001/DA/XI/2026" },
      { key: "tanggal", label: "Tanggal kontrak", type: "date", default: function () { return S.today(); } },
      { key: "pihak1", label: "Pihak pertama (pemberi tugas)", type: "text", required: true, default: function (c) { return c.project.client || ""; } },
      { key: "pihak2", label: "Pihak kedua (penyedia)", type: "text", required: true, default: function () { return "do/ing architecture"; } },
      { key: "domisili", label: "Domisili hukum (Pengadilan Negeri)", type: "text", default: function () { return "Jakarta Selatan"; }, help: "Dipakai di pasal penyelesaian perselisihan." },
      { key: "asumsi", label: "Isian masih asumsi (belum dikonfirmasi Finance)", type: "checkbox", help: "Bila dicentang, laporan memuat catatan bahwa angka/termin masih asumsi." },
      { type: "section", label: "Nilai & waktu" },
      { key: "nilai", label: "Nilai kontrak", type: "money", required: true, default: function (c) { var t = roundThousand(C.rabTotal()); return t || c.project.value || ""; }, help: "Bawaan: total RAB dibulatkan ke ribuan. Boleh diubah sesuai kesepakatan." },
      { key: "terbilang", label: "Terbilang", type: "computed", calc: function (d) { return d.data.nilai ? F.terbilang(d.data.nilai) : ""; } },
      { key: "mulai", label: "Tanggal mulai pekerjaan", type: "date", required: true, default: function (c) { return c.project.start || ""; } },
      { key: "durasiMinggu", label: "Durasi pelaksanaan (minggu)", type: "number", required: true, min: 1, default: function (c) { return c.project.weeks || ""; } },
      { key: "selesai", label: "Perkiraan selesai", type: "computed", calc: function (d) { return endDate(d.data) ? F.date(endDate(d.data)) : ""; } },
      { key: "pemeliharaanHari", label: "Masa pemeliharaan (hari)", type: "number", min: 0, default: 90 },
      { key: "retensiPct", label: "Retensi (%)", type: "percent", min: 0, max: 100, default: 5 },
      { key: "dendaPct", label: "Denda keterlambatan (% nilai kontrak per hari)", type: "percent", min: 0, default: 0.1 },
      { key: "dendaMaksPct", label: "Batas maksimum denda (% nilai kontrak)", type: "percent", min: 0, default: 5 },
      { type: "section", label: "Termin pembayaran" },
      { key: "termin", label: "Termin", type: "table", addLabel: "Tambah termin", totals: ["pct", "nilai"], seedLabel: "Isi termin standar (asumsi)", required: true,
        seed: terminStd,
        newRow: function (d, c, rows) { return { label: "Termin " + (rows.length + 1), pct: 0, syarat: "", progress: 0 }; },
        columns: [
          { key: "label", label: "Termin", type: "text", width: "17%" },
          { key: "pct", label: "Persen", type: "percent", width: "10%" },
          { key: "syarat", label: "Syarat tagih", type: "text" },
          { key: "progress", label: "Progres min.", type: "percent", width: "11%" },
          { key: "nilai", label: "Nilai (Rp)", type: "computed", format: "money", calc: function (r, d) { return Math.round((+d.data.nilai || 0) * (+r.pct || 0) / 100); } },
          { key: "minggu", label: "Rencana minggu", type: "computed", calc: function (r) {
            var p = +r.progress || 0; if (p <= 0) return "—";
            var hit = ksCached().filter(function (k) { return k.cum + 0.01 >= p; })[0];
            return hit ? "W" + hit.w : "belum tercapai";
          } }
        ] },
      { type: "section", label: "Pasal pokok" },
      { key: "pasal", label: "Pasal", type: "table", addLabel: "Tambah pasal", seedLabel: "Isi kerangka pasal baku", seed: pasalStd,
        help: "Format surat perjanjian: satu baris = satu ayat (dinomori otomatis (1), (2), …); baris diawali \"a.\", \"b.\" = rincian huruf di bawah ayat sebelumnya. Penanda diisi otomatis saat dicetak: " + PASAL_VARS + ". Lihat hasilnya di Pratinjau.",
        newRow: function (d, c, rows) { return { pasal: "Pasal " + (rows.length + 1), pokok: "", isi: "" }; },
        columns: [
          { key: "pasal", label: "Pasal", type: "text", width: "11%" },
          { key: "pokok", label: "Judul pasal", type: "text", width: "22%" },
          { key: "isi", label: "Isi (satu baris = satu ayat)", type: "textarea" }
        ] },
      { type: "section", label: "Berkas" },
      { key: "file", label: "File kontrak bertanda tangan", type: "files", accept: ".pdf,image/*", help: "Unggah pindaian kontrak yang sudah ditandatangani (PDF/gambar)." }
    ],
    validate: function (d) {
      var e = [], t = d.data.termin || [], tot = C.sum(t, "pct");
      if (!t.length) e.push("tabel termin belum diisi");
      else if (Math.abs(tot - 100) > 0.01) e.push("total persentase termin harus 100% (sekarang " + F.num(tot, 2) + "%)");
      if (!(+d.data.nilai > 0)) e.push("nilai kontrak harus lebih dari 0");
      return e;
    },
    meta: function (d) {
      var x = d.data, e = endDate(x);
      return [["NILAI KONTRAK", F.rp(x.nilai)], ["MASA PELAKSANAAN", x.mulai ? F.date(x.mulai) + " – " + (e ? F.date(e) : "…") + " (" + (x.durasiMinggu || "?") + " minggu)" : ""],
        ["NO. KONTRAK", (x.nomor || "") + (x.asumsi ? " (asumsi)" : "")]];
    },
    report: function (d, c) {
      var x = d.data, p = c.project, e = endDate(x), nilai = +x.nilai || 0;
      var h = "";
      if (x.asumsi) h += '<p class="report__note"><strong>Catatan:</strong> sebagian isian (nomor, termin, pasal) masih berstatus <strong>asumsi</strong> dan perlu dikonfirmasi Finance sebelum menjadi acuan penagihan.</p>';
      h += "<h3>A. Ringkasan</h3><div class=\"rtable-wrap\"><table class=\"rtable rtable--kv\"><tbody>";
      [["Pemberi tugas", x.pihak1], ["Penyedia", x.pihak2], ["Lingkup", p.work || p.scope], ["Lokasi", p.location], ["Luas", p.area ? F.num(p.area, 2) + " m²" : ""],
        ["Tanggal kontrak", x.tanggal ? F.date(x.tanggal) : ""], ["Nilai kontrak", F.rp(nilai)], ["Terbilang", nilai ? F.terbilang(nilai) : ""],
        ["Tanggal mulai", x.mulai ? F.date(x.mulai) : ""], ["Durasi", x.durasiMinggu ? x.durasiMinggu + " minggu" + (e ? " (s.d. " + F.date(e) + ")" : "") : ""],
        ["Masa pemeliharaan", x.pemeliharaanHari != null && x.pemeliharaanHari !== "" ? x.pemeliharaanHari + " hari" : ""],
        ["Retensi", x.retensiPct != null && x.retensiPct !== "" ? F.num(x.retensiPct, 2) + "% (" + F.rp(Math.round(nilai * (+x.retensiPct || 0) / 100)) + ")" : ""],
        ["Denda keterlambatan", x.dendaPct ? F.num(x.dendaPct, 2) + "% per hari, maksimum " + F.num(x.dendaMaksPct || 0, 2) + "% (" + F.rp(Math.round(nilai * (+x.dendaMaksPct || 0) / 100)) + ")" : ""]
      ].forEach(function (r) { if (r[1] !== "" && r[1] != null) h += "<tr><th>" + esc(r[0]) + "</th><td>" + esc(r[1]) + "</td></tr>"; });
      h += "</tbody></table></div>";
      var t = x.termin || [];
      h += '<h3>B. Termin pembayaran</h3><div class="rtable-wrap"><table class="rtable"><thead><tr><th>No</th><th>Termin</th><th>Syarat tagih</th><th>Persen</th><th>Nilai (Rp)</th><th>Progres min.</th><th>Rencana minggu</th></tr>' +
        '<tr class="colno"><th>[1]</th><th>[2]</th><th>[3]</th><th>[4]</th><th>[5] = [4] × nilai</th><th>[6]</th><th>[7]</th></tr></thead><tbody>';
      t.forEach(function (r, i) {
        h += '<tr><td class="ctr">' + (i + 1) + "</td><td>" + esc(r.label) + "</td><td>" + esc(r.syarat) + '</td><td class="num">' + F.num(r.pct, 2) + '%</td><td class="num">' + F.num(r.nilai, 0) + '</td><td class="ctr">' + (+r.progress ? F.num(r.progress, 0) + "%" : "—") + '</td><td class="ctr">' + esc(r.minggu || "—") + "</td></tr>";
      });
      if (!t.length) h += '<tr><td colspan="7" class="ctr">—</td></tr>';
      h += '</tbody><tfoot><tr><td colspan="3">JUMLAH</td><td class="num">' + F.num(C.sum(t, "pct"), 2) + '%</td><td class="num">' + F.num(C.sum(t, "nilai"), 0) + "</td><td></td><td></td></tr></tfoot></table></div>";
      var ps = x.pasal || [];
      if (ps.length) {
        h += "<h3>C. Pasal-pasal pokok perjanjian</h3>" +
          '<p class="legal__pembuka">Yang bertanda tangan di bawah ini, <strong>' + esc(x.pihak1 || "…") + '</strong>, selanjutnya disebut <strong>PIHAK PERTAMA</strong>, dan <strong>' + esc(x.pihak2 || "…") +
          '</strong>, selanjutnya disebut <strong>PIHAK KEDUA</strong>, secara bersama-sama disebut <strong>PARA PIHAK</strong>, sepakat mengikatkan diri dalam Perjanjian ini dengan ketentuan sebagai berikut:</p>' +
          pasalHtml(ps, x, p);
      }
      if ((x.file || []).length) h += '<p class="report__note"><strong>Berkas kontrak bertanda tangan:</strong> ' + x.file.map(function (m) { return esc(m.name); }).join(", ") + "</p>";
      return h;
    }
  });

  /* ---------------- jadwal (JDW) — snapshot untuk persetujuan & PDF ---------------- */
  DF.define({
    type: "JDW", title: "Jadwal (versi untuk persetujuan)", tabLabel: "Jadwal", reportTitle: "JADWAL PELAKSANAAN & KURVA S", no: "JDW-{S}-{nn}",
    create: "Team Leader", approve: { check: "Head", approve: "CEO" }, titleField: true,
    newLabel: "Ambil snapshot jadwal",
    intro: "Rencana mingguan disunting di editor di atas. Di sini jadwal terkini dibekukan sebagai dokumen untuk diajukan dan disetujui, lalu diunduh sebagai PDF.",
    orientation: function (d) { return d.data.format === "tegak" ? "portrait" : "landscape"; },
    sign: [["Dibuat oleh", "Team Leader"], ["Diperiksa oleh", "Head Konstruksi"], ["Disetujui oleh", "CEO"]],
    list: [
      { label: "Tanggal", get: function (d) { return esc(F.dateShort(d.data.date)); } },
      { label: "Kum. rencana akhir", num: true, get: function (d) { var k = d.data.kurvaS || []; return k.length ? esc(F.num(k[k.length - 1].cum, 2) + "%") : "—"; } },
      { label: "Format PDF", get: function (d) { return d.data.format === "tegak" ? "Ringkasan (tegak)" : d.data.format === "rinci" ? "Kurva S + rinci Sub/Kelompok" : "Kurva S + tabel (mendatar)"; } }
    ],
    fields: [
      { key: "date", label: "Tanggal snapshot", type: "date", default: function () { return S.today(); } },
      { key: "format", label: "Format PDF", type: "select", default: "mendatar", options: [
        { value: "mendatar", label: "Kurva S + tabel kategori (mendatar)" },
        { value: "rinci", label: "Kurva S + tabel rinci Kategori › Sub › Kelompok (mendatar)" },
        { value: "tegak", label: "Ringkasan per kategori (tegak)" }
      ] },
      { key: "catatan", label: "Catatan", type: "textarea", print: false },
      { key: "pratinjau", label: "Isi snapshot", type: "html", render: function (d) {
        var k = d.data.kurvaS || [];
        if (!k.length || !k[k.length - 1].cum) return '<p class="muted">Snapshot kosong — susun rencana mingguan di editor, lalu tekan “Perbarui snapshot”.</p>';
        return '<div class="d3-chart">' + chartSvg(k, d.data.real, 0, true) + "</div>" + legendHtml(true) + '<p class="muted small">Snapshot ' + esc(F.date(d.data.snapDate || d.data.date)) + " · " + (d.data.rows || []).length + " kategori · " + k.length + " minggu.</p>";
      } }
    ],
    init: function (d) { Object.assign(d.data, snapshot()); },
    actions: [{ label: "Perbarui snapshot dari rencana terkini", show: function (d) { return d.status === "draf" || d.status === "dikembalikan"; },
      run: function (d, c, m) { Object.assign(d.data, snapshot()); d.data.date = S.today(); if (m) { m.save(true); m.edit(d); } } }],
    validate: function (d) { var k = d.data.kurvaS || []; return k.length && k[k.length - 1].cum > 0 ? [] : ["rencana jadwal belum diisi (isi rencana mingguan di editor, lalu perbarui snapshot)"]; },
    meta: function (d) {
      var k = d.data.kurvaS || [], n = d.data.weeks || k.length;
      return [["DURASI", n + " minggu"], ["NILAI RAB", F.rp(d.data.total)], ["SNAPSHOT", F.date(d.data.snapDate || d.data.date)]];
    },
    report: function (d, c) {
      var snap = { kurvaS: d.data.kurvaS || [], rows: d.data.rows || [], real: d.data.real || [], weeks: d.data.weeks || (d.data.kurvaS || []).length };
      var wk = weeksArr(), h = "";
      if (!snap.kurvaS.length) return '<p class="report__note">Rencana jadwal belum diisi.</p>';
      var tf = 0; (snap.real || []).forEach(function (v, i) { if (v != null) tf = i + 1; });
      var sd = d.data.snapDate || d.data.date, frac = sd === S.today() ? todayFrac() : 0;
      if (d.data.format === "tegak") {
        h += '<h3>A. Kurva S</h3><div class="d3-rchart">' + chartSvg(snap.kurvaS, snap.real, frac) + "</div>" + legendHtml(true);
        h += '<h3>B. Ringkasan per kategori</h3><div class="rtable-wrap"><table class="rtable"><thead><tr><th>No</th><th>Kategori pekerjaan</th><th>Bobot %</th><th>Mulai</th><th>Selesai</th><th>Item terjadwal</th></tr><tr class="colno"><th>[1]</th><th>[2]</th><th>[3]</th><th>[4]</th><th>[5]</th><th>[6]</th></tr></thead><tbody>';
        snap.rows.forEach(function (r) {
          h += '<tr><td class="ctr">' + esc(r.no) + "</td><td>" + esc(r.name) + '</td><td class="num">' + F.num(r.bobot, 3) + '</td><td class="ctr">' + (r.first ? "W" + r.first : "—") + '</td><td class="ctr">' + (r.last ? "W" + r.last : "—") + '</td><td class="ctr">' + r.scheduled + " / " + r.items + "</td></tr>";
        });
        h += '</tbody><tfoot><tr><td colspan="2">JUMLAH</td><td class="num">' + F.num(sum(snap.rows.map(function (r) { return r.bobot; })), 3) + "</td><td></td><td></td><td></td></tr></tfoot></table></div>";
        h += '<h3>C. Rencana per minggu</h3><div class="rtable-wrap"><table class="rtable"><thead><tr><th>Minggu</th><th>Periode</th><th>Rencana %</th><th>Kum. rencana %</th><th>Kum. realisasi %</th><th>Deviasi</th></tr><tr class="colno"><th>[1]</th><th>[2]</th><th>[3]</th><th>[4]</th><th>[5]</th><th>[6] = [5] − [4]</th></tr></thead><tbody>';
        snap.kurvaS.forEach(function (k, i) {
          var w = wk[i], v = realCum(snap, i);
          h += '<tr><td class="ctr">W' + k.w + '</td><td class="ctr">' + (w ? esc(F.dateShort(w.start) + " – " + F.dateShort(w.end)) : "") + '</td><td class="num">' + F.num(k.plan, 2) + '</td><td class="num">' + F.num(k.cum, 2) + '</td><td class="num">' + (v == null ? "" : F.num(v, 2)) + '</td><td class="num">' + (v == null ? "" : F.num(v - k.cum, 2)) + "</td></tr>";
        });
        h += "</tbody></table></div>";
      } else {
        var isDet = d.data.format === "rinci";
        h += '<h3>A. Kurva S</h3><div class="d3-rchart">' + chartSvg(snap.kurvaS, snap.real, frac) + "</div>" + legendHtml(true);
        h += "<h3>B. Bobot rencana per minggu " + (isDet ? "(Kategori › Sub Kategori › Kelompok)" : "per kategori") + "</h3>" + secTable(snap, true, isDet);
      }
      h += '<p class="report__note">Bobot dalam % dari total nilai RAB. Kurva S memakai rencana mingguan per item RAB; realisasi dihitung dari laporan harian' + (tf ? " sampai minggu ke-" + tf : "") + ". Snapshot per " + esc(F.date(sd)) + ".</p>";
      if (d.data.catatan) h += '<div class="report__text"><strong>Catatan</strong><p>' + esc(d.data.catatan).replace(/\n/g, "<br>") + "</p></div>";
      return h;
    }
  });

  /* ---------------- pengawasan: RPB & LPB ---------------- */
  var JENIS = [{ value: "H", label: "H — hold point" }, { value: "W", label: "W — witness" }, { value: "R", label: "R — review dokumen" }];
  var PEMERIKSA = ["Team Leader", "Site Manager", "Head Konstruksi", "Head Desain", "Head Konstruksi & Head Desain", "Pelaksana"];
  function rpbGeneric() {
    function r(tahap, titik, kriteria, jenis) { return { tahap: tahap, wbs: "", titik: titik, kriteria: kriteria, acuan: "", jenis: jenis, minggu: "", pemeriksa: "Team Leader", cek: "" }; }
    return [
      r("Persiapan & bongkaran", "Batas pekerjaan, K3, pembuangan puing", "Sesuai gambar & rencana K3", "W"),
      r("Struktur", "Bekisting, tulangan, beton — sebelum cor", "Sesuai gambar struktur", "H"),
      r("Arsitektur", "Dinding, plafond, lantai, kusen", "Sesuai spektek & gambar", "W"),
      r("MEP", "Uji tekan pipa, uji isolasi listrik", "Sesuai standar uji", "H"),
      r("Serah terima", "Punch list sebelum BAST-1", "Semua butir ditutup", "H")
    ];
  }
  function parseWeeks(s) {
    var out = [];
    String(s || "").replace(/W?\s*(\d+)\s*(?:[–—-]\s*W?\s*(\d+))?/gi, function (m, a, b) {
      a = +a; b = b ? +b : a; for (var i = a; i <= b && i < 200; i++) if (out.indexOf(i) < 0) out.push(i); return m;
    });
    return out.sort(function (a, b) { return a - b; });
  }
  function wbsMatch(pat, wbs) {
    pat = String(pat || "").trim(); if (!pat || !wbs) return false;
    if (/^semua/i.test(pat)) return true;
    return pat.split(/\s*(?:,|;|&|\bdan\b)\s*/).some(function (tok) {
      tok = tok.trim(); if (!tok) return false;
      var rg = tok.split(/\s*[–—]\s*|\s+-\s+/);
      if (rg.length === 2) {
        var lo = rg[0].replace(/\.?\*$/, ""), hi = rg[1].replace(/\.?\*$/, "");
        return wbs.slice(0, lo.length) >= lo && wbs.slice(0, hi.length) <= hi;
      }
      return wbs.indexOf(tok.replace(/\.?\*$/, "")) === 0;
    });
  }
  function rowWeeks(row) {   // minggu eksplisit; bila kosong, turunkan dari rencana mingguan item RAB yang cocok dengan rentang WBS
    var ex = parseWeeks(row.minggu); if (ex.length) return ex;
    var out = [];
    C.rabItems().forEach(function (it) {
      if (!wbsMatch(row.wbs, it.wbs)) return;
      (it.plan || []).forEach(function (v, i) { if (+v > 0 && out.indexOf(i + 1) < 0) out.push(i + 1); });
    });
    return out.sort(function (a, b) { return a - b; });
  }
  function weeksLabel(ws) {
    if (!ws.length) return "";
    var parts = [], a = ws[0], b = a;
    for (var i = 1; i <= ws.length; i++) { if (ws[i] === b + 1) { b = ws[i]; continue; } parts.push(a === b ? "W" + a : "W" + a + "–W" + b); a = b = ws[i]; }
    return parts.join(", ");
  }

  DF.define({
    type: "RPB", title: "Rencana Pengawasan Berkala", tabLabel: "Rencana (RPB)", reportTitle: "RENCANA PENGAWASAN BERKALA", no: "RPB-{S}-{nn}",
    single: true, create: "Team Leader", approve: { check: "Head", approve: "CEO" }, orientation: "landscape",
    sign: [["Dibuat oleh", "Team Leader"], ["Diperiksa oleh", "Head Konstruksi & Head Desain"], ["Disetujui oleh", "CEO"]],
    intro: "Daftar titik periksa per tahap (H = hold, W = witness, R = review dokumen). Menjadi sumber butir Laporan Pengawasan Berkala.",
    list: [
      { label: "Tanggal", get: function (d) { return esc(F.dateShort(d.data.date)); } },
      { label: "Titik periksa", num: true, get: function (d) { return (d.data.rows || []).length; } },
      { label: "Hold point", num: true, get: function (d) { return (d.data.rows || []).filter(function (r) { return r.jenis === "H"; }).length; } }
    ],
    fields: [
      { key: "date", label: "Tanggal", type: "date", default: function () { return S.today(); } },
      { key: "rows", label: "Titik periksa", type: "table", printLabel: "A. Titik periksa per tahap", addLabel: "Tambah titik periksa", required: true,
        seedLabel: "Isi dari konsep standar",
        seed: function (d, c) { return rpbGeneric(); },
        newRow: function () { return { tahap: "", wbs: "", titik: "", kriteria: "", acuan: "", jenis: "W", minggu: "", pemeriksa: "Team Leader", cek: "" }; },
        columns: [
          { key: "tahap", label: "Tahap", type: "text", width: "11%" },
          { key: "wbs", label: "Kode WBS", type: "text", width: "9%", placeholder: "3.03.*" },
          { key: "titik", label: "Titik periksa", type: "textarea", width: "20%" },
          { key: "kriteria", label: "Kriteria penerimaan", type: "textarea", width: "18%" },
          { key: "acuan", label: "Acuan", type: "text", width: "12%" },
          { key: "jenis", label: "Jenis", type: "select", options: JENIS, width: "7%" },
          { key: "minggu", label: "Minggu rencana", type: "text", width: "9%", placeholder: "W1–W3" },
          { key: "pemeriksa", label: "Pemeriksa", type: "text", list: PEMERIKSA, width: "10%" },
          { key: "cek", label: "CEK terkait", type: "text", width: "6%" }
        ] },
      { key: "catatan", label: "Catatan", type: "textarea" }
    ],
    actions: [{ label: "Tambah butir dari Cek kesesuaian", show: function (d, c) { return (d.status === "draf" || d.status === "dikembalikan") && (c.data("cek") || []).length > 0; },
      run: function (d, c, m) {
        var rows = d.data.rows || [], have = rows.map(function (r) { return r.cek; }).join(" "), add = 0;
        (c.data("cek") || []).forEach(function (k) {
          if (k.status !== "Perlu tindak lanjut" && k.status !== "Perlu konfirmasi") return;
          if (new RegExp("(^|\\D)" + k.no + "(\\D|$)").test(have)) return;
          rows.push({ tahap: "Cek kesesuaian (QA estimasi)", wbs: "", titik: String(k.uraian || "").slice(0, 160) + " — " + String(k.temuan || "").slice(0, 200), kriteria: String(k.rekomendasi || "").slice(0, 240),
            acuan: "CEK No. " + k.no + " (" + (k.sheet || "") + ")", jenis: "R", minggu: "", pemeriksa: "Head Desain", cek: "No. " + k.no });
          add++;
        });
        d.data.rows = rows;
        if (!add) { if (window.DAUI && DAUI.toast) DAUI.toast("Semua butir Cek kesesuaian yang perlu tindak lanjut/konfirmasi sudah ada di tabel.", "info"); return; }
        if (m) { m.save(true); m.edit(d); }
      } }],
    validate: function (d) { return (d.data.rows || []).some(function (r) { return !r.titik; }) ? ["kolom Titik periksa pada tabel tidak boleh kosong"] : []; }
  });

  function currentRpb() { return S.docs.list({ type: "RPB" })[0] || null; }
  function lpbFromRpb(minggu) {
    var rpb = currentRpb(); if (!rpb) return [];
    return (rpb.data.rows || []).filter(function (r) { return rowWeeks(r).indexOf(+minggu) >= 0; }).map(function (r) {
      return { wbs: r.wbs || "", butir: (r.titik || "") + (r.kriteria ? " — " + r.kriteria : ""), acuan: r.acuan || "", hasil: "", status: "", ncr: "", ncrId: "" };
    });
  }
  DF.define({
    type: "LPB", title: "Laporan Pengawasan Berkala", tabLabel: "Laporan (LPB)", reportTitle: "LAPORAN PENGAWASAN BERKALA", no: "LPB-{S}-{nnn}",
    create: "Team Leader", approve: { check: "Head", approve: "Head" }, orientation: "portrait",
    sign: [["Dibuat oleh", "Team Leader"], ["Diperiksa oleh", "Head Konstruksi"], ["Diketahui oleh", "Head Desain"]],
    intro: "Hasil pemeriksaan per periode berdasarkan RPB. Butir yang tidak sesuai bisa langsung dijadikan NCR.",
    list: [
      { label: "Tanggal", get: function (d) { return esc(F.dateShort(d.data.date)); } },
      { label: "Periode", get: function (d) { return esc(d.data.periode || ""); } },
      { label: "Butir", num: true, get: function (d) { return (d.data.rows || []).length; } },
      { label: "Tidak sesuai", num: true, get: function (d) { return (d.data.rows || []).filter(function (r) { return r.status === "Tidak sesuai"; }).length; } }
    ],
    fields: [
      { key: "date", label: "Tanggal pemeriksaan", type: "date", required: true, default: function () { return S.today(); } },
      { key: "minggu", label: "Minggu ke-", type: "number", required: true, min: 1, default: function () { return Math.max(1, weekNow()); }, help: "Dipakai oleh “Isi otomatis” untuk memilih butir RPB pada minggu tersebut." },
      { key: "periode", label: "Periode", type: "computed", meta: true, printLabel: "PERIODE", calc: function (d, c) {
        var w = (c.weeks || [])[(+d.data.minggu || 0) - 1];
        return w ? "Minggu ke-" + d.data.minggu + " (" + F.date(w.start) + " – " + F.date(w.end) + ")" : (d.data.minggu ? "Minggu ke-" + d.data.minggu : "");
      } },
      { key: "rows", label: "Butir pemeriksaan", type: "table", printLabel: "A. Hasil pemeriksaan", addLabel: "Tambah butir", required: true, seedLabel: "Isi otomatis dari RPB (minggu ini)",
        seed: function (d) { return lpbFromRpb(d.data.minggu); },
        newRow: function () { return { wbs: "", butir: "", acuan: "", hasil: "", status: "", ncr: "", ncrId: "" }; },
        columns: [
          { key: "wbs", label: "Kode WBS", type: "text", width: "11%" },
          { key: "butir", label: "Butir periksa", type: "textarea", width: "30%" },
          { key: "acuan", label: "Acuan", type: "text", width: "12%", print: false },
          { key: "hasil", label: "Hasil / temuan", type: "textarea", width: "22%" },
          { key: "status", label: "Status", type: "select", options: ["Sesuai", "Perlu konfirmasi", "Tidak sesuai"], width: "12%" },
          { key: "ncr", label: "No. NCR", type: "text", readonly: true, width: "11%" }
        ] },
      { key: "kesimpulan", label: "Kesimpulan", type: "textarea", required: true },
      { key: "foto", label: "Foto pemeriksaan", type: "photos" }
    ],
    meta: function (d) {
      var rpb = currentRpb();
      return [["TANGGAL", F.date(d.data.date)], ["PERIODE", d.data.periode || ""], ["REF RPB", rpb ? rpb.no : ""]];
    },
    validate: function (d) {
      var e = [], rows = d.data.rows || [];
      if (rows.some(function (r) { return !r.status; })) e.push("setiap butir harus punya status");
      if (rows.some(function (r) { return !r.butir; })) e.push("butir periksa tidak boleh kosong");
      return e;
    },
    actions: [{ label: "Buat NCR dari baris Tidak sesuai", show: function (d) { return d.status === "draf" || d.status === "dikembalikan"; },
      run: function (d, c, m) {
        var canD4 = !(window.DAPortal && DAPortal.allowedDecks) || DAPortal.allowedDecks(S.session()).indexOf("D4") >= 0;
        var rows = d.data.rows || [], todo = rows.filter(function (r) { return r.status === "Tidak sesuai" && !r.ncrId; });
        if (!todo.length) {
          var ex = rows.filter(function (r) { return r.ncrId && S.docs.get(r.ncrId); })[0];
          if (ex) {
            if (canD4) return S.href("NCR", ex.ncrId);
            if (window.DAUI && DAUI.toast) DAUI.toast("NCR " + (ex.ncr || "") + " sudah dibuat di dek Konstruksi (D4).", "info");
            return;
          }
          if (window.DAUI && DAUI.toast) DAUI.toast("Tidak ada baris berstatus “Tidak sesuai” yang belum punya NCR.", "warn");
          return;
        }
        var first = null;
        todo.forEach(function (r) {
          var url = DF.createFrom("NCR", { data: { date: d.data.date || S.today(), wbs: r.wbs || "", uraian: r.butir + (r.hasil ? " — Temuan: " + r.hasil : ""), acuan: r.acuan || "", statusNcr: "Terbuka" }, links: [d.id] }, "Dari " + d.no);
          var id = (url.split("#NCR:")[1] || "").split(":")[0], nd = id ? S.docs.get(id) : null;
          r.ncrId = id; r.ncr = nd ? nd.no : "";
          if (!first) first = url;
        });
        if (m) { m.save(true); if (!canD4) m.edit(d); }
        if (window.DAUI && DAUI.toast) DAUI.toast(todo.length + " NCR dibuat (status Terbuka)" + (canD4 ? "." : " di dek Konstruksi (D4); nomor NCR tercatat pada baris laporan."), "ok");
        return canD4 ? first : null;
      } }]
  });

  /* ---------------- dokumen unggah (DOK) ---------------- */
  var KATEGORI = ["Gambar", "RKS", "RKK", "Justek", "RMPK", "Laporan awal", "Laporan menengah", "Laporan akhir", "Lainnya"];
  function verNum(v) { var m = /\d+/.exec(String(v || "")); return m ? +m[0] : 0; }
  function dokKey(d) { return String(d.data.kode || d.data.judul || "").trim().toLowerCase(); }
  function dokFiles(d) { return (d.data.file || []).filter(function (m) { return m && m.fileId; }); }
  function latestFor(kode, kategori) {
    var l = S.docs.list({ type: "DOK", where: function (d) { return d.data.kategori === (kategori || "Gambar") && d.data.kode === kode && dokFiles(d).length; } });
    l.sort(function (a, b) { return verNum(b.data.versi) - verNum(a.data.versi) || (b.updated || "").localeCompare(a.updated || ""); });
    return l[0] || null;
  }
  DF.define({
    type: "DOK", title: "Dokumen unggah", reportTitle: "TRANSMITTAL DOKUMEN PERENCANAAN", no: "DOK-{S}-{nnn}",
    create: "Staff", approve: { check: "Team Leader", approve: "Head" }, orientation: "portrait", titleField: false, newLabel: "Unggah dokumen",
    sign: [["Diunggah oleh", "Pemilik dokumen"], ["Diperiksa oleh", "Team Leader"], ["Disetujui oleh", "Head"]],
    intro: "Berkas hanya disimpan dan diunduh (tidak dirender). Versi naik otomatis bila kode dan kategori sama sudah ada.",
    list: [
      { label: "Kategori", get: function (d) { return esc(d.data.kategori || ""); } },
      { label: "Kode", get: function (d) { return esc(d.data.kode || "—"); } },
      { label: "Judul", get: function (d) { return esc(d.data.judul || ""); } },
      { label: "Versi", get: function (d) { return esc(d.data.versi || ""); } },
      { label: "Berkas", num: true, get: function (d) { return dokFiles(d).length; } }
    ],
    fields: [
      { key: "kategori", label: "Kategori", type: "select", required: true, options: KATEGORI, default: "Gambar", meta: true, printLabel: "KATEGORI" },
      { key: "kode", label: "Kode dokumen", type: "text", meta: true, printLabel: "KODE", placeholder: "Gambar: pilih kode DRAWING LIST atau ketik",
        list: function (c) { return (c.data("drawings") || []).map(function (x) { return x.code; }); },
        help: "Untuk kategori Gambar, pilih dari DRAWING LIST proyek atau ketik kode baru." },
      { key: "judul", label: "Judul dokumen", type: "text", required: true },
      { key: "versi", label: "Versi", type: "computed", meta: true, printLabel: "VERSI", help: "Otomatis: R0 untuk dokumen pertama, naik satu bila kode + kategori sama sudah pernah diunggah.",
        calc: function (d) {
          var key = dokKey(d), best = -1;
          if (key) S.docs.list({ type: "DOK", where: function (o) { return o.id !== d.id && o.data.kategori === d.data.kategori && dokKey(o) === key && (o.seq || 0) < (d.seq || 1e9); } })
            .forEach(function (o) { best = Math.max(best, verNum(o.data.versi)); });
          return "R" + (best + 1);
        } },
      { key: "file", label: "Berkas", type: "files", required: true, accept: ".pdf,.dwg,.dxf,.doc,.docx,.xls,.xlsx,.zip,image/*", help: "Gambar/foto dikompres otomatis; PDF, DWG, dan dokumen lain disimpan apa adanya (maks 25 MB)." },
      { key: "catatan", label: "Catatan", type: "textarea" }
    ],
    compute: function (d) { d.title = d.data.judul || ""; },
    onChange: function (d, path, v, c) {
      if (path === "kode" && d.data.kategori === "Gambar" && !d.data.judul) {
        var hit = (c.data("drawings") || []).filter(function (x) { return x.code === v; })[0];
        if (hit) d.data.judul = hit.name;
      }
    },
    validate: function (d) {
      var e = [];
      if (d.data.kategori === "Gambar" && !d.data.kode) e.push("Kode dokumen (wajib untuk gambar)");
      return e;
    },
    report: function (d) {
      var x = d.data, fs = dokFiles(d), h = '<h3>A. Dokumen yang ditransmisikan</h3><div class="rtable-wrap"><table class="rtable"><thead><tr><th>No</th><th>Kategori</th><th>Kode</th><th>Judul</th><th>Versi</th><th>Nama berkas</th><th>Ukuran</th></tr><tr class="colno"><th>[1]</th><th>[2]</th><th>[3]</th><th>[4]</th><th>[5]</th><th>[6]</th><th>[7]</th></tr></thead><tbody>';
      if (!fs.length) h += '<tr><td class="ctr">1</td><td>' + esc(x.kategori) + '</td><td class="ctr">' + esc(x.kode) + "</td><td>" + esc(x.judul) + '</td><td class="ctr">' + esc(x.versi) + '</td><td colspan="2" class="ctr">(belum ada berkas)</td></tr>';
      fs.forEach(function (m, i) {
        h += '<tr><td class="ctr">' + (i + 1) + "</td><td>" + esc(x.kategori) + '</td><td class="ctr">' + esc(x.kode) + "</td><td>" + esc(x.judul) + '</td><td class="ctr">' + esc(x.versi) + "</td><td>" + esc(m.name) + '</td><td class="num">' + esc(F.bytes(m.size || 0)) + "</td></tr>";
      });
      h += "</tbody></table></div>";
      if (x.catatan) h += '<div class="report__text"><strong>Catatan</strong><p>' + esc(x.catatan).replace(/\n/g, "<br>") + "</p></div>";
      return h;
    }
  });

  /* =========================================================
     Tampilan halaman (data-d3="…")
     ========================================================= */

  /* ---------- Ringkasan ---------- */
  var FORMAT = [
    ["KTR", "Kontrak & termin", "perencanaan/kontrak/"], ["RAB", "Rencana Anggaran Biaya", "perencanaan/rab/"], ["RAP", "Rencana Anggaran Pelaksanaan", "perencanaan/rap/"], ["SPK", "Spesifikasi Teknik & Kelas Material", "perencanaan/spesifikasi/"], ["RAPL", "Realisasi lapangan (RAPL)", "konstruksi/rapl/"],
    ["DHSP", "Daftar Harga Satuan Pekerjaan", "perencanaan/dhsp/"], ["HARGA", "Bahan, Jasa & Sewa (harga dasar)", "perencanaan/harga/"], ["AHSP", "Analisa Harga Satuan", "perencanaan/ahsp/"], ["JDW", "Jadwal & Kurva S", "perencanaan/jadwal/"],
    ["RPB", "Rencana Pengawasan Berkala", "perencanaan/pengawasan/"], ["LPB", "Laporan Pengawasan Berkala", "perencanaan/pengawasan/"]
  ];
  function infoFor(t) {
    var items = C.rabItems();
    if (t === "KTR") { var k = S.docs.list({ type: "KTR" })[0]; return k ? F.rp(k.data.nilai) + (k.data.asumsi ? " · asumsi" : "") : ""; }
    if (t === "RAB") return items.length ? items.length + " item · " + F.rp(C.rabTotal()) : "";
    if (t === "SPK") { var sp = S.data("spektek") || {}; var cnt = Object.keys(sp.items || {}).length; return cnt ? cnt + " pekerjaan terspesifikasi" : (items.length ? items.length + " item siap diisi" : ""); }
    if (t === "AHSP") {
      if (S.refreshAhspSets) S.refreshAhspSets();
      var sets = (S.PSETS && S.PSETS.length) ? S.PSETS : ["PUPR", "DKI", "RABSENDIRI", "DOING", "PROYEK"];
      var codes = {};
      sets.forEach(function (k) { Object.keys((S.ahsp && S.ahsp(k)) || {}).forEach(function (cd) { codes[cd] = 1; }); });
      var ac = Object.keys(codes).length || Object.keys(S.data("ahsp") || {}).length;
      return ac ? ac + " kode analisa" : "";
    }
    if (t === "DHSP") {
      var hd = S.data("dhsp") || S.harga() || {};
      var cd = (hd.jasa || hd.upah || []).length + (hd.bahan || []).length + (hd.sewa || []).length;
      return items.length ? items.length + " item rekap" : (cd ? cd + " harga satuan dasar" : "");
    }
    if (t === "HARGA") {
      var hg = (S.harga && S.harga()) || S.data("dhsp") || {};
      var ch = (hg.jasa || hg.upah || []).length + (hg.bahan || []).length + (hg.sewa || []).length;
      return ch ? ch + " item harga dasar" : "";
    }
    if (t === "RAP") return items.length ? items.length + " item · biaya langsung + BTL" : "";
    if (t === "RAPL") { var rl = window.DAPlus && DAPlus.rapl ? (function () { try { return DAPlus.rapl(); } catch (e) { return null; } })() : null; return rl && rl.total ? F.rp(rl.total) + " terealisasi" : ""; }
    if (t === "JDW") { var sc = items.filter(function (i) { return sum(i.plan) > 0; }).length; return items.length ? sc + " / " + items.length + " item terjadwal" : ""; }
    if (t === "RPB") { var r = S.docs.list({ type: "RPB" })[0]; return r ? (r.data.rows || []).length + " titik periksa" : ""; }
    if (t === "LPB") { var n = S.docs.list({ type: "LPB" }).length; return n ? n + " laporan" : ""; }
    return "";
  }
  function renderRingkasan(root) {
    var p = proj(), n = nW(), items = C.rabItems(), total = C.rabTotal(), wk = weekNow();
    var ktr = S.docs.list({ type: "KTR" })[0], ks = C.kurvaS(), real = C.realisasi({ upTo: S.today() }).total;
    var nilai = ktr ? +ktr.data.nilai : +p.value || 0;
    var cumNow = wk >= 1 ? (ks[Math.min(wk, n) - 1] || { cum: 100 }).cum : 0;
    var q = new URLSearchParams(location.search), baru = q.get("baru") === "1";
    var end = p.start ? addDays(p.start, n * 7 - 1) : "";
    var h = "";
    if (baru) {
      var steps = [
        ["Isi kontrak (nilai, termin, pasal)", !!ktr, "perencanaan/kontrak/", "Buka Kontrak"],
        ["Susun RAB (seksi, item, volume, harga)", items.length > 0, "perencanaan/rab/", "Buka RAB"],
        ["Susun AHSP / harga satuan", Object.keys(S.data("ahsp") || {}).length > 0, "perencanaan/ahsp/", "Buka AHSP"],
        ["Atur jadwal & Kurva S (rencana mingguan per item)", items.some(function (i) { return sum(i.plan) > 0; }), "perencanaan/jadwal/", "Buka Jadwal"],
        ["Susun rencana pengawasan", !!S.docs.list({ type: "RPB" })[0], "perencanaan/pengawasan/", "Buka Pengawasan"]
      ], done = steps.filter(function (s) { return s[1]; }).length;
      h += '<section class="panel d3-start"><div class="panel__head"><h2>Langkah awal proyek baru</h2><span class="muted small">' + done + " dari " + steps.length + " selesai</span></div><ol class=\"d3-steps\">";
      steps.forEach(function (s) {
        h += '<li class="' + (s[1] ? "is-done" : "") + '"><span class="d3-check" aria-hidden="true">' + (s[1] ? "✓" : "") + "</span><span>" + esc(s[0]) + " " + (s[1] ? badge("ok", "Selesai") : badge("neutral", "Belum")) + '</span><a class="btn btn--sm" href="' + link(s[2]) + '">' + esc(s[3]) + "</a></li>";
      });
      h += "</ol></section>";
    }
    h += '<section class="panel"><div class="panel__head"><h2>Angka kunci</h2><span class="muted small">' + esc(p.code || "") + " · " + esc(p.name || "") + '</span></div><div class="grid grid-4 d3-kpis">';
    h += '<div class="kpi"><span class="label">Nilai kontrak</span><span class="value">' + (nilai ? esc(F.rp(nilai)) : "—") + '</span><span class="muted small">' + (ktr ? "dari dokumen kontrak" : "dari data proyek (kontrak belum dibuat)") + "</span></div>";
    h += '<div class="kpi"><span class="label">Total RAB</span><span class="value">' + (total ? esc(F.rp(total)) : "—") + '</span><span class="muted small">' + (items.length ? items.length + " item" : "RAB belum disusun") + "</span></div>";
    h += '<div class="kpi"><span class="label">Durasi</span><span class="value">' + n + ' minggu</span><span class="muted small">' + (p.start ? esc(F.dateShort(p.start) + " – " + F.dateShort(end)) : "tanggal mulai belum diisi") + "</span></div>";
    h += '<div class="kpi"><span class="label">Kurva S minggu ini</span><span class="value">' + (items.length ? (wk >= 1 && wk <= n ? "W" + wk + " · " + F.num(cumNow, 1) + "%" : wk > n ? "Selesai" : "Belum mulai") : "—") + '</span><span class="muted small">' + (items.length ? "rencana kum.; realisasi " + F.num(real, 1) + "%" : "jadwal belum disusun") + "</span></div>";
    h += "</div></section>";
    // Panel Perkiraan Tenaga Kerja dari Koefisien AHSP RAB
    var daysPerWeek = 6;
    try { var savedDpw = +localStorage.getItem("da_labor_dpw"); if (savedDpw >= 5 && savedDpw <= 7) daysPerWeek = savedDpw; } catch (e) {}
    var labor = (function () {
      var rab = S.data("rab") || [];
      var H = S.harga() || {};
      if (S.refreshAhspSets) S.refreshAhspSets();
      var psets = (S.PSETS && S.PSETS.length) ? S.PSETS : ["PUPR", "DKI", "RABSENDIRI", "PROYEK", "DOING"];
      var AS = {};
      psets.forEach(function (k) { AS[k] = (S.ahsp && S.ahsp(k)) || {}; });
      var byRole = {}, order = [], totalOh = 0, totalCost = 0, matchedItems = 0;
      var weeklyOh = zeros(n);
      (rab || []).forEach(function (sec) {
        (sec.subs || []).forEach(function (sub) {
          (sub.items || []).forEach(function (it) {
            var vol = +it.vol || 0;
            if (!(vol > 0) || !it.ahsp) return;
            var st = (it.ahspSet && AS[it.ahspSet]) ? it.ahspSet : "PUPR";
            var a = (AS[st] || {})[it.ahsp] || (AS.PUPR || {})[it.ahsp] || (AS.PROYEK || {})[it.ahsp];
            if (!a || !Array.isArray(a.groups)) return;
            var upahGrp = a.groups.filter(function (g) { return C.dhspGroup(g.name) === "upah"; })[0];
            if (!upahGrp || !Array.isArray(upahGrp.rows) || !upahGrp.rows.length) return;
            var itemOh = 0;
            var pArr = Array.isArray(it.plan) ? it.plan : [];
            var pSum = sum(pArr);
            upahGrp.rows.forEach(function (r) {
              var k = +r.koef || 0;
              if (!(k > 0)) return;
              var oh = vol * k;
              var hit = C.dhspFind(r.code, r.name, "upah", H);
              var pr = hit ? (+hit.price || 0) : (+r.price || 0);
              var cost = oh * pr;
              var rk = (r.code || r.name || "Tenaga").trim();
              if (!byRole[rk]) {
                byRole[rk] = { code: r.code || "", name: r.name || rk, unit: r.unit || "OH", oh: 0, cost: 0, weekly: zeros(n) };
                order.push(rk);
              }
              byRole[rk].oh += oh;
              byRole[rk].cost += cost;
              if (pSum > 0) {
                pArr.forEach(function (pv, wi) {
                  if (wi < n && +pv > 0) {
                    var wOh = oh * ((+pv) / pSum);
                    byRole[rk].weekly[wi] += wOh;
                    weeklyOh[wi] += wOh;
                  }
                });
              }
              itemOh += oh;
              totalOh += oh;
              totalCost += cost;
            });
            if (itemOh > 0) matchedItems++;
          });
        });
      });
      var totalWorkDays = Math.max(1, n * daysPerWeek);
      var avgWorkers = totalOh / totalWorkDays;
      var peakW = 0, peakOh = 0;
      weeklyOh.forEach(function (v, wi) { if (v > peakOh) { peakOh = v; peakW = wi + 1; } });
      var peakWorkers = peakOh > 0 ? (peakOh / daysPerWeek) : avgWorkers;
      var rows = order.map(function (k) {
        var r = byRole[k];
        var rPeak = 0;
        r.weekly.forEach(function (v) { if (v > rPeak) rPeak = v; });
        r.avgDay = r.oh / totalWorkDays;
        r.peakDay = rPeak > 0 ? (rPeak / daysPerWeek) : r.avgDay;
        return r;
      }).sort(function (a, b) { return b.oh - a.oh; });
      return { rows: rows, totalOh: totalOh, totalCost: totalCost, avgWorkers: avgWorkers, peakWorkers: peakWorkers, peakW: peakW, matchedItems: matchedItems, totalItems: items.length };
    })();
    h += '<section class="panel" id="d3-labor-panel"><div class="panel__head"><h2>Perkiraan Tenaga Kerja (Koefisien AHSP RAB)</h2>' +
      '<div class="d3-labor-days" role="group" aria-label="Hari kerja per minggu"><span>Hari kerja/minggu:</span>' +
      [5, 6, 7].map(function (d) { return '<button type="button" class="' + (daysPerWeek === d ? "is-on" : "") + '" data-d3-dpw="' + d + '">' + d + ' hr</button>'; }).join("") +
      '</div></div>';
    if (!labor.rows.length) {
      h += '<p class="muted small">Belum ada kebutuhan tenaga kerja yang dapat dihitung. Pastikan item di <a href="' + link("perencanaan/rab/") + '">RAB</a> sudah memiliki volume dan terhubung ke kode <a href="' + link("perencanaan/ahsp/") + '">AHSP</a> yang berisi koefisien tenaga.</p>';
    } else {
      h += '<div class="grid grid-4 d3-kpis" style="margin-bottom:14px">' +
        '<div class="kpi"><span class="label">Total kebutuhan tenaga</span><span class="value">' + F.num(labor.totalOh, 1) + ' OH</span><span class="muted small">dari ' + labor.matchedItems + ' dari ' + labor.totalItems + ' item RAB</span></div>' +
        '<div class="kpi"><span class="label">Rata-rata pekerja / hari</span><span class="value">' + Math.ceil(labor.avgWorkers) + ' org</span><span class="muted small">' + F.num(labor.avgWorkers, 1) + ' org/hr (' + n + ' mgg × ' + daysPerWeek + ' hr)</span></div>' +
        '<div class="kpi"><span class="label">Perkiraan puncak / hari</span><span class="value">' + Math.ceil(labor.peakWorkers) + ' org</span><span class="muted small">' + (labor.peakW ? ('Puncak di W' + labor.peakW + ' · ' + F.num(labor.peakWorkers, 1) + ' org/hr') : 'Isi jadwal mingguan untuk deteksi puncak') + '</span></div>' +
        '<div class="kpi"><span class="label">Estimasi biaya upah</span><span class="value">' + esc(F.rp(labor.totalCost)) + '</span><span class="muted small">mengikuti harga upah proyek</span></div>' +
        '</div>';
      h += '<div class="table-wrap"><table class="table"><thead><tr><th>Jenis Tenaga Kerja</th><th>Kode</th><th class="num">Total OH</th><th class="num">Rata-rata (org/hr)</th><th class="num">Puncak (org/hr)</th><th class="num">Estimasi Upah (Rp)</th></tr></thead><tbody>' +
        labor.rows.map(function (r) {
          return '<tr><td><strong>' + esc(r.name) + '</strong></td><td class="ctr muted small">' + esc(r.code || "—") + '</td><td class="num">' + F.num(r.oh, 2) + '</td><td class="num">' + F.num(r.avgDay, 1) + ' (' + Math.ceil(r.avgDay) + ')</td><td class="num">' + F.num(r.peakDay, 1) + ' (' + Math.ceil(r.peakDay) + ')</td><td class="num">' + esc(F.rp(r.cost)) + '</td></tr>';
        }).join("") +
        '</tbody><tfoot><tr><td colspan="2"><strong>TOTAL</strong></td><td class="num"><strong>' + F.num(labor.totalOh, 2) + ' OH</strong></td><td class="num"><strong>' + Math.ceil(labor.avgWorkers) + ' org</strong></td><td class="num"><strong>' + Math.ceil(labor.peakWorkers) + ' org</strong></td><td class="num"><strong>' + esc(F.rp(labor.totalCost)) + '</strong></td></tr></tfoot></table></div>';
    }
    h += "</section>";
    h += '<section class="panel"><h2>Status per format</h2><div class="table-wrap"><table class="table"><thead><tr><th>Format</th><th>Isi</th><th>Status terakhir</th><th>Dokumen</th><th></th></tr></thead><tbody>';
    FORMAT.forEach(function (f) {
      var docs = S.docs.list({ type: f[0] }), last = docs[0];
      h += "<tr><td><strong>" + f[0] + "</strong> <span class=\"muted small\">" + esc(f[1]) + "</span></td><td class=\"small\">" + (esc(infoFor(f[0])) || '<span class="muted">—</span>') + "</td><td>" +
        (last ? statusBadge(last.status) + ' <span class="muted small">' + esc(last.no) + "</span>" : badge("neutral", "Belum dibuat")) + '</td><td class="num">' + docs.length + '</td><td class="fx-rowbtns"><a class="btn btn--sm" href="' + link(f[2]) + '">Buka</a></td></tr>';
    });
    h += "</tbody></table></div></section>";
    var dok = S.docs.list({ type: "DOK" });
    var phone = window.matchMedia && window.matchMedia("(max-width: 640px)").matches;
    h += '<details class="panel d3-dsc"' + (phone ? "" : " open") + '><summary><h2>Dokumen unggah</h2><span class="muted small">' + dok.length + ' dokumen</span></summary><p class="d3-dsc__go"><a class="btn btn--sm" href="' + link("perencanaan/dokumen/") + '">Buka dokumen</a></p><div class="table-wrap"><table class="table"><thead><tr><th>Kategori</th><th>Dokumen</th><th>Berkas</th><th>Terbaru</th></tr></thead><tbody>';
    KATEGORI.forEach(function (k) {
      var l = dok.filter(function (d) { return d.data.kategori === k; }), files = l.reduce(function (s, d) { return s + dokFiles(d).length; }, 0);
      h += "<tr><td>" + esc(k) + '</td><td class="num">' + l.length + '</td><td class="num">' + files + "</td><td class=\"small\">" + (l[0] ? esc(l[0].no + " · " + (l[0].data.judul || "")) : '<span class="muted">—</span>') + "</td></tr>";
    });
    h += "</tbody></table></div></details>";
    if (!baru) h += '<p class="muted small no-print">Proyek baru? <a href="?baru=1">Tampilkan langkah awal</a>.</p>';
    root.innerHTML = h;
    if (!root._dpwBound) {
      root._dpwBound = true;
      root.addEventListener("click", function (e) {
        var b = e.target.closest("[data-d3-dpw]");
        if (!b) return;
        try { localStorage.setItem("da_labor_dpw", b.getAttribute("data-d3-dpw")); } catch (err) {}
        renderRingkasan(root);
      });
    }
  }

  /* ---------- Editor jadwal & Kurva S ---------- */
  var J = { root: null, projectCode: "", rab: null, real: null, open: null, timer: null, self: false, secDetailed: false, fltSec: "", fltSub: "", fltQ: "", fltUnsched: false };
  function inferRange(plan) {
    var a = -1, b = -1; (plan || []).forEach(function (v, i) { if (+v > 0) { if (a < 0) a = i; b = i; } });
    return a < 0 ? [1, 1] : [a + 1, b - a + 1];
  }
  function groupRange(list) {
    var a = 9999, b = 0;
    (list || []).forEach(function (it) {
      (it.plan || []).forEach(function (v, i) { if (+v > 0) { if (i + 1 < a) a = i + 1; if (i + 1 > b) b = i + 1; } });
    });
    return b > 0 ? [a, b - a + 1] : [1, 1];
  }
  function sumCell(plan, bobot) {
    var s = sum(plan);
    if (!s) return badge("warn", "Belum terjadwal");
    if (Math.abs(s - bobot) > 0.001) return F.num(s, 3) + " " + badge("warn", "≠ bobot " + F.num(bobot, 3));
    return F.num(s, 3) + " ✓";
  }
  function msg(t, bad) { var m = document.getElementById("d3-msg"); if (m) { m.textContent = t || ""; m.className = "d3-msg" + (bad ? " is-bad" : ""); } }
  function getBaseline(code) {
    return S.data("baseline", code || J.projectCode || S.current()) || null;
  }
  async function lockBaseline(clearIt) {
    if (!S.atLeast("Head")) return;
    var code = J.projectCode || S.current();
    if (!code) return;
    if (clearIt) {
      var okC = window.DAUI && DAUI.confirm ? await DAUI.confirm("Buka kunci & hapus snapshot Baseline Kontrak awal proyek ini?", { title: "Hapus Baseline", okLabel: "Hapus Baseline" }) : true;
      if (!okC) return;
      S.setData("baseline", null, code);
      S.audit("Hapus baseline proyek", code);
      refreshViz();
      if (window.DAUI && DAUI.toast) DAUI.toast("Baseline proyek dihapus.", "info");
      return;
    }
    var cur = getBaseline(code), n = nW(), tot = Math.round(C.rabTotal(J.rab)), ks = C.kurvaS(J.rab, n);
    var okL = window.DAUI && DAUI.confirm
      ? await DAUI.confirm((cur ? "Perbarui" : "Kunci") + " Baseline Kontrak proyek ini (RAB " + F.rp(tot) + " · " + n + " minggu)? Setelah terkunci, Kurva S & RAB akan menampilkan pembanding terhadap Baseline awal ini saat ada CCO atau EOT.", { title: cur ? "Perbarui Baseline Kontrak" : "Kunci Baseline Kontrak", okLabel: cur ? "Perbarui Baseline" : "Kunci Baseline" })
      : true;
    if (!okL) return;
    if (J.timer) flush();
    var snapBl = {
      lockedAt: S.now(),
      lockedBy: (S.session() || {}).name || (S.session() || {}).username || "",
      rabTotal: tot,
      weeks: n,
      start: (weeksArr()[0] || {}).start || "",
      itemsCount: C.rabItems(J.rab).length,
      kurvaS: ks.map(function (k) { return { w: k.w, plan: k.plan, cum: k.cum }; })
    };
    S.setData("baseline", snapBl, code);
    S.audit("Kunci baseline proyek", code + " · " + F.rp(tot) + " · " + n + " mg");
    refreshViz();
    if (window.DAUI && DAUI.toast) DAUI.toast("Baseline Kontrak berhasil dikunci (" + F.rp(tot) + " · " + n + " minggu).", "ok");
  }
  function refreshViz() {
    var n = nW(), snap = snapshot(J.rab, J.real), viz = document.getElementById("d3-viz"), secs = document.getElementById("d3-secs");
    if (!viz) return;
    var bl = getBaseline(), hasBl = !!(bl && bl.kurvaS && bl.kurvaS.length), canLock = S.atLeast("Head");
    var wk = weekNow(), cum = wk >= 1 ? (snap.kurvaS[Math.min(wk, n) - 1] || {}).cum : 0, real = C.realisasi({ upTo: S.today() }).total;
    var blBar = "";
    if (hasBl) {
      var dRab = Math.round(snap.total - (+bl.rabTotal || 0)), dWk = n - (+bl.weeks || n);
      var blCumNow = wk >= 1 && bl.kurvaS[Math.min(wk, bl.kurvaS.length) - 1] ? (+bl.kurvaS[Math.min(wk, bl.kurvaS.length) - 1].cum || 0) : null;
      blBar = '<div class="d3-basebar"><div>' + badge("info", "Baseline terkunci") + " <span>RAB awal <strong>" + F.rp(bl.rabTotal) + "</strong>" +
        (dRab ? " (CCO/revisi " + (dRab > 0 ? "+" : "−") + F.rp(Math.abs(dRab)) + ")" : " (sesuai awal)") +
        " · Durasi awal <strong>" + bl.weeks + " mg</strong>" + (dWk ? " (EOT " + (dWk > 0 ? "+" : "") + dWk + " mg)" : "") +
        (blCumNow != null && wk <= n ? " · Target baseline W" + wk + ": " + F.num(blCumNow, 1) + "%" : "") +
        '</span></div>' +
        (canLock ? '<div class="btn-row"><button type="button" class="btn btn--sm" data-d3act="baseline-lock">Perbarui baseline</button><button type="button" class="btn btn--sm" data-d3act="baseline-clear">Buka kunci</button></div>' : "") + "</div>";
    } else if (canLock) {
      blBar = '<div class="d3-basebar"><span class="muted">Baseline kontrak belum dikunci — kunci setelah RAB &amp; jadwal disepakati agar dampak CCO/EOT selalu terlihat di Kurva S.</span>' +
        '<button type="button" class="btn btn--sm btn--primary" data-d3act="baseline-lock">Kunci Baseline Kontrak</button></div>';
    }
    viz.innerHTML = blBar + '<div class="d3-chart">' + chartSvg(snap.kurvaS, J.real, todayFrac(), true, hasBl ? bl.kurvaS : null) + "</div>" + legendHtml(true, hasBl) +
      '<p class="small">' + (wk >= 1 && wk <= n ? "Minggu ke-" + wk + ": rencana kumulatif <strong>" + F.num(cum, 2) + "%</strong>, realisasi <strong>" + F.num(real, 2) + "%</strong>, deviasi <strong>" + F.num(real - cum, 2) + " poin</strong>." : wk > n ? "Masa pelaksanaan telah lewat." : "Pekerjaan belum dimulai.") + "</p>";
    if (secs) {
      secs.innerHTML = '<div class="d3-sechead"><h3>Bobot rencana × minggu</h3>' +
        '<div class="btn-row" role="group" aria-label="Tingkat rincian tabel Kurva S">' +
        '<button type="button" class="btn btn--sm' + (!J.secDetailed ? " btn--primary" : "") + '" data-d3act="sec-mode" data-mode="ringkas">Ringkas (Kategori)</button>' +
        '<button type="button" class="btn btn--sm' + (J.secDetailed ? " btn--primary" : "") + '" data-d3act="sec-mode" data-mode="rinci">Rinci (Kategori › Sub › Kelompok)</button>' +
        '</div></div>' + secTable(snap, false, J.secDetailed);
    }
  }
  function parsePreds(s) {
    return String(s || "").split(/[,;]+/).map(function (x) { return x.trim(); }).filter(Boolean);
  }
  function planEndWeek(plan) {
    var e = 0; (plan || []).forEach(function (v, i) { if (+v > 0) e = i + 1; }); return e;
  }
  function planStartWeek(plan) {
    for (var i = 0; i < (plan || []).length; i++) if (+plan[i] > 0) return i + 1;
    return 0;
  }
  /* Hitung jalur kritis (Critical Path) berbasis rantai dependensi FS + akhir proyek */
  function criticalMap(items) {
    var byW = {}, endMax = 0, crit = {}, conflicts = {};
    items.forEach(function (it) {
      var s = planStartWeek(it.plan), e = planEndWeek(it.plan);
      byW[it.wbs] = { it: it, s: s, e: e, preds: parsePreds(it.ref.pred) };
      if (e > endMax) endMax = e;
    });
    Object.keys(byW).forEach(function (w) {
      var o = byW[w];
      o.preds.forEach(function (p) {
        if (byW[p] && byW[p].e > 0 && o.s > 0 && o.s <= byW[p].e) conflicts[w] = p;
      });
    });
    // Telusuri mundur dari item yang berakhir di minggu terakhir proyek (slack = 0)
    var q = Object.keys(byW).filter(function (w) { return endMax > 0 && byW[w].e === endMax; });
    var seen = {};
    while (q.length) {
      var cur = q.shift(); if (seen[cur]) continue; seen[cur] = 1; crit[cur] = 1;
      var o = byW[cur];
      (o.preds || []).forEach(function (p) {
        if (byW[p] && byW[p].e > 0 && (o.s - byW[p].e) <= 1) q.push(p);
      });
    }
    return { crit: crit, conflicts: conflicts, endMax: endMax };
  }
  function renderJadwal(root) {
    if (J.timer && J.rab && J.projectCode) flush();
    J.root = root; J.projectCode = S.current() || ""; var n = nW(); J.rab = S.data("rab", J.projectCode) || [];
    var items = C.rabItems(J.rab);
    if (!items.length) {
      root.innerHTML = '<section class="panel"><h2>Rencana mingguan &amp; Kurva S</h2><p>Belum ada item RAB pada proyek ini, jadi jadwal belum bisa disusun. Susun RAB lebih dulu; setiap item RAB nanti dijadwalkan per minggu di sini.</p><p><a class="btn btn--primary" href="' + link("perencanaan/rab/") + '">Buka halaman RAB</a></p></section>';
      return;
    }
    J.real = realSeries();
    if (!J.open) { J.open = {}; if (J.rab[0]) J.open[J.rab[0].no] = true; }
    var bmap = new Map(); items.forEach(function (it) { bmap.set(it.ref, it.bobotCalc); });
    var cm = criticalMap(items), nConf = Object.keys(cm.conflicts).length, nCrit = Object.keys(cm.crit).length;
    var edit = S.atLeast("Team Leader"), dis = edit ? "" : " disabled", wks = weeksArr();
    var w0 = wks[0] ? wks[0].start : "", wl = wks[wks.length - 1], used = lastUsedWeek(items);

    // Pilihan Sub Kategori dinamis berdasarkan filter Kategori
    var activeSecObj = J.fltSec ? J.rab.filter(function (s) { return s.no === J.fltSec; })[0] : null;
    var subChoices = [];
    if (activeSecObj) {
      (activeSecObj.subs || []).forEach(function (sb) { if (sb.name) subChoices.push({ key: sb.no + "||" + sb.name, label: (sb.no ? sb.no + ". " : "") + sb.name }); });
    }
    if (J.fltSub && !subChoices.some(function (x) { return x.key === J.fltSub; })) J.fltSub = "";
    var qLow = String(J.fltQ || "").trim().toLowerCase();
    var filtering = !!(J.fltSec || J.fltSub || qLow || J.fltUnsched);

    var h = '<section class="panel d3-waktu"><div class="panel__head"><h2>Waktu pelaksanaan</h2><span class="badge badge--ok" title="Tanggal mulai, tanggal selesai, dan durasi minggu tersinkron 2 arah dengan Data Proyek di Dashboard">⇄ Sinkron 2 arah dengan Data Proyek</span></div>' +
      '<div class="d3-wform"><label>Tanggal mulai (MC0 / W0)<input type="date" class="input" data-d3f="start" value="' + esc(w0) + '"' + dis + "></label>" +
      '<label>Tanggal selesai (Akhir W' + n + ')<input type="date" class="input" data-d3f="end" value="' + esc(wl ? wl.end : "") + '"' + dis + "></label>" +
      '<label>Jumlah minggu<input type="number" inputmode="numeric" class="input" data-d3f="weeks" min="' + Math.max(1, used) + '" max="260" value="' + n + '"' + dis + "></label>" +
      '<div class="btn-row"><button type="button" class="btn btn--sm" data-d3act="wkadd" data-n="1"' + dis + '>+ 1 minggu</button><button type="button" class="btn btn--sm" data-d3act="wkadd" data-n="4"' + dis + '>+ 4 minggu</button><button type="button" class="btn btn--sm" data-d3act="wkadd" data-n="-1"' + (edit && n > Math.max(1, used) ? "" : " disabled") + ">− 1 minggu</button></div></div>" +
      (w0 ? '<p class="small">MC0 (progres 0%) = <strong>' + esc(F.date(w0)) + "</strong>. W1 = " + esc(F.dateShort(wks[0].start)) + " – " + esc(F.dateShort(wks[0].end)) + " (7 hari pertama sejak mulai), W2 = " + (wks[1] ? esc(F.dateShort(wks[1].start)) + " – " + esc(F.dateShort(wks[1].end)) : "—") + ", dan seterusnya. Selesai W" + n + ": <strong>" + esc(F.date(wl.end)) + "</strong>.</p>" : "") +
      '<p class="muted small">Ubah tanggal mulai, tanggal selesai, atau jumlah minggu di sini — perubahan otomatis menyinkronkan tanggal proyek di Dashboard/Daftar Proyek, begitu pula sebaliknya. Minggu yang sudah berisi rencana (sampai W' + used + ") tidak bisa dihapus.</p></section>";
    h += '<section class="panel"><div class="panel__head"><h2>Kurva S</h2></div><div id="d3-viz"></div><div id="d3-secs"></div></section>';
    h += '<section class="panel"><div class="panel__head"><h2>Editor rencana mingguan (Kategori › Sub Kategori › Kelompok)</h2><div class="btn-row"><button type="button" class="btn btn--sm btn--primary" data-d3act="autoshift"' + dis + '>Auto-shift dependensi</button><button type="button" class="btn btn--sm" data-d3act="openall">Buka semua</button><button type="button" class="btn btn--sm" data-d3act="closeall">Tutup semua</button></div></div>' +
      '<p class="muted small">Atur jadwal per item, atau gunakan kontrol <strong>Jadwal Massal</strong> pada baris <strong>Sub Kategori</strong> / <strong>Kelompok Pekerjaan</strong> (mis. <em>PEK. KOLOM 15x15</em>) untuk menyebar bobot banyak item sekaligus. Jalur kritis ditandai <strong>Kritis</strong> (' + nCrit + ' item).' + (nConf ? ' ' + badge("bad", nConf + " bentrok urutan prasyarat") : "") + (edit ? "" : " Peran Anda hanya dapat melihat.") + '</p>' +
      '<div class="d3-jflt">' +
        '<label>Kategori Pekerjaan<select data-d3flt="sec"><option value="">Semua kategori (' + J.rab.length + ')</option>' +
          J.rab.map(function (s) { return '<option value="' + esc(s.no) + '"' + (J.fltSec === s.no ? " selected" : "") + '>' + esc(s.no + ". " + s.name) + '</option>'; }).join("") +
        '</select></label>' +
        '<label>Sub Kategori<select data-d3flt="sub"' + (subChoices.length ? "" : " disabled") + '><option value="">' + (subChoices.length ? "Semua sub kategori (" + subChoices.length + ")" : "Pilih kategori dulu") + '</option>' +
          subChoices.map(function (sb) { return '<option value="' + esc(sb.key) + '"' + (J.fltSub === sb.key ? " selected" : "") + '>' + esc(sb.label) + '</option>'; }).join("") +
        '</select></label>' +
        '<label>Cari Pekerjaan / Kelompok / WBS<input type="search" data-d3flt="q" placeholder="mis. kolom, bekisting, 2.1…" value="' + esc(J.fltQ) + '"></label>' +
        '<label class="d3-jflt__chk"><input type="checkbox" data-d3flt="unsched"' + (J.fltUnsched ? " checked" : "") + '> Hanya belum terjadwal</label>' +
      '</div>' +
      '<p id="d3-msg" class="d3-msg" aria-live="polite"></p>' +
      '<datalist id="d3-wbs-list">' + items.map(function (it) { return '<option value="' + esc(it.wbs) + '">' + esc((it.group ? "[" + it.group + "] " : "") + String(it.name || "").replace(/^-\s*/, "")) + "</option>"; }).join("") + "</datalist>";

    var shownSections = 0;
    J.rab.forEach(function (sec, si) {
      if (J.fltSec && sec.no !== J.fltSec) return;
      var cnt = 0, sch = 0, bad = 0, bob = 0, visCount = 0;
      var bodyRows = "";
      (sec.subs || []).forEach(function (sub, bi) {
        var subKey = (sub.no || "") + "||" + (sub.name || "");
        if (J.fltSub && subKey !== J.fltSub) return;
        var subAll = sub.items || [];
        var subVisible = [];
        subAll.forEach(function (it, ii) {
          var b = bmap.get(it) || 0, s = sum(it.plan);
          cnt++; bob += b; if (s) { sch++; if (Math.abs(s - b) > 0.001) bad++; }
          if (J.fltUnsched && s > 0) return;
          if (qLow) {
            var hay = (it.wbs + " " + (it.name || "") + " " + (it.group || "") + " " + (sub.name || "") + " " + (sec.name || "")).toLowerCase();
            if (hay.indexOf(qLow) < 0) return;
          }
          subVisible.push({ it: it, ii: ii });
        });
        if (!subVisible.length) return;
        visCount += subVisible.length;

        if (sub.name) {
          var sRg = groupRange(subAll);
          var sBob = subAll.reduce(function (a, it) { return a + (bmap.get(it) || 0); }, 0);
          bodyRows += '<tr class="d3-subrow" data-batch-scope="sub" data-si="' + si + '" data-bi="' + bi + '"><td colspan="' + (n + 8) + '">' +
            '<div class="d3-batch">' +
              '<span class="d3-batch__title"><strong>' + esc(sub.no) + ". " + esc(sub.name) + '</strong> <span class="muted small">(' + subAll.length + ' item · bobot ' + F.num(sBob, 2) + '%)</span></span>' +
              (edit ? '<span class="d3-batch__ctrl"><span>Jadwal massal Sub:</span> Mulai W<input type="number" class="d3-bms" min="1" max="' + n + '" value="' + sRg[0] + '"> Durasi<input type="number" class="d3-bdur" min="1" max="' + n + '" value="' + sRg[1] + '"> <button type="button" class="btn btn--sm" data-d3act="batch-spread">Terapkan (' + subAll.length + ')</button> <button type="button" class="btn btn--sm" data-d3act="batch-clear">Kosongkan</button></span>' : "") +
            '</div></td></tr>';
        }

        // Hitung item per kelompok untuk batch header
        var grpItemsMap = {};
        subAll.forEach(function (it) {
          var gn = String(it.group || "").trim();
          if (gn) (grpItemsMap[gn] = grpItemsMap[gn] || []).push(it);
        });
        var lastG = "";
        subVisible.forEach(function (entry) {
          var it = entry.it, ii = entry.ii;
          var gName = String(it.group || "").trim();
          if (gName !== lastG) {
            lastG = gName;
            if (gName) {
              var gList = grpItemsMap[gName] || [it];
              var gRg = groupRange(gList);
              var gBob = gList.reduce(function (a, x) { return a + (bmap.get(x) || 0); }, 0);
              bodyRows += '<tr class="d3-grprow" data-batch-scope="grp" data-si="' + si + '" data-bi="' + bi + '" data-grp="' + esc(gName) + '"><td colspan="' + (n + 8) + '">' +
                '<div class="d3-batch">' +
                  '<span class="d3-batch__title">▸ ' + esc(gName) + ' <span class="muted small">(' + gList.length + ' item · bobot ' + F.num(gBob, 2) + '%)</span></span>' +
                  (edit ? '<span class="d3-batch__ctrl">Mulai W<input type="number" class="d3-bms" min="1" max="' + n + '" value="' + gRg[0] + '"> Durasi<input type="number" class="d3-bdur" min="1" max="' + n + '" value="' + gRg[1] + '"> <button type="button" class="btn btn--sm" data-d3act="batch-spread">Terapkan (' + gList.length + ')</button> <button type="button" class="btn btn--sm" data-d3act="batch-clear">Kosongkan</button></span>' : "") +
                '</div></td></tr>';
            }
          }
          var b = bmap.get(it) || 0, plan = it.plan || [], rg = inferRange(plan);
          var isCrit = !!cm.crit[it.wbs], conf = cm.conflicts[it.wbs];
          var flags = (isCrit ? ' ' + badge("bad", "Kritis") : "") + (conf ? ' ' + badge("warn", "Bentrok " + conf) : "");
          bodyRows += '<tr data-si="' + si + '" data-bi="' + bi + '" data-ii="' + ii + '" data-bobot="' + b.toFixed(6) + '"><td class="ctr nowrap">' + esc(it.wbs) + "</td><td>" + esc(String(it.name || "").replace(/^-\s*/, "")) + flags + '</td><td class="num">' + F.num(b, 3) + "</td>" +
            '<td><input type="text" class="d3-pred" list="d3-wbs-list" value="' + esc(it.pred || "") + '" placeholder="WBS" aria-label="Prasyarat ' + esc(it.wbs) + '"' + dis + "></td>" +
            '<td><input type="number" inputmode="decimal" class="d3-ms" min="1" max="' + n + '" value="' + rg[0] + '" aria-label="Minggu mulai ' + esc(it.wbs) + '"' + dis + '></td><td><input type="number" inputmode="decimal" class="d3-dur" min="1" max="' + n + '" value="' + rg[1] + '" aria-label="Durasi minggu ' + esc(it.wbs) + '"' + dis + "></td>" +
            '<td class="nowrap"><button type="button" class="btn btn--sm" data-d3act="spread"' + dis + '>Sebar rata</button> <button type="button" class="btn btn--sm" data-d3act="clear" title="Kosongkan rencana item ini"' + dis + ">Kosongkan</button></td>";
          for (var k = 0; k < n; k++) bodyRows += '<td class="d3-wc"><input type="number" inputmode="decimal" class="d3-wk" data-w="' + k + '" min="0" step="0.0001" value="' + (+plan[k] ? n4(plan[k]) : "") + '" aria-label="' + esc(it.wbs) + " minggu " + (k + 1) + '"' + dis + "></td>";
          bodyRows += '<td class="num d3-sumc">' + sumCell(plan, b) + "</td></tr>";
        });
      });
      if (!visCount) return;
      shownSections++;
      var isOpen = filtering || !!J.open[sec.no];
      h += '<details class="d3-sec" data-sec="' + esc(sec.no) + '"' + (isOpen ? " open" : "") + '><summary><strong>' + esc(sec.no) + ". " + esc(sec.name) + '</strong> <span class="muted small">bobot ' + F.num(bob, 2) + "% · " + sch + "/" + cnt + " item terjadwal</span>" + (cnt - sch ? " " + badge("warn", cnt - sch + " belum") : "") + (bad ? " " + badge("warn", bad + " ≠ bobot") : "") + "</summary>";
      h += '<div class="table-wrap"><table class="table d3-plan"><thead><tr><th>Kode</th><th>Uraian</th><th>Bobot %</th><th>Prasyarat (FS)</th><th>Mulai</th><th>Durasi</th><th>Aksi</th>';
      for (var w = 1; w <= n; w++) h += '<th class="d3-wh" title="' + (wks[w - 1] ? esc(F.dateShort(wks[w - 1].start) + " – " + F.dateShort(wks[w - 1].end)) : "") + '">W' + w + (wks[w - 1] ? '<br><span class="d3-wd">' + esc(F.dateShort(wks[w - 1].start)) + "</span>" : "") + "</th>";
      h += "<th>Σ</th></tr></thead><tbody>" + bodyRows + "</tbody></table></div></details>";
    });
    if (!shownSections) h += '<p class="muted" style="padding:12px 0">Tidak ada item RAB yang cocok dengan filter ini.</p>';
    h += "</section>";
    root.innerHTML = h;
    refreshViz();
  }
  function autoShiftDeps() {
    if (!S.atLeast("Team Leader") || !J.rab) return;
    var items = C.rabItems(J.rab), n = nW(), wkNow = Math.max(1, weekNow()), byW = {};
    // Cek realisasi LH per WBS agar pendahulu yang molor (belum 100%) mendorong turunannya ke >= minggu sekarang
    var lhTot = {};
    try {
      S.docs.list({ type: "LH" }).forEach(function (d) {
        if (["diajukan", "diperiksa", "disetujui"].indexOf(d.status) < 0) return;
        ((d.data || {}).pekerjaan || []).forEach(function (r) { if (r.wbs && +r.vol > 0) lhTot[r.wbs] = (lhTot[r.wbs] || 0) + (+r.vol); });
      });
    } catch (e) {}
    items.forEach(function (it) { byW[it.wbs] = it; });
    var moved = 0, maxNeed = n;
    for (var pass = 0; pass < 20; pass++) {
      var changed = false;
      items.forEach(function (it) {
        var preds = parsePreds(it.ref.pred); if (!preds.length) return;
        var reqStart = 1;
        preds.forEach(function (pw) {
          var p = byW[pw]; if (!p) return;
          var pe = planEndWeek(p.ref.plan);
          if (pe > 0) {
            // Jika pendahulu belum selesai 99.9% di LH dan sudah melewati minggu selesai rencananya, anggap baru selesai minggu sekarang
            var pVol = +p.vol || 0, pDone = lhTot[pw] || 0;
            var effEnd = (pVol > 0 && pDone < pVol * 0.999 && pe < wkNow) ? wkNow : pe;
            if (effEnd + 1 > reqStart) reqStart = effEnd + 1;
          }
        });
        var curStart = planStartWeek(it.ref.plan), curEnd = planEndWeek(it.ref.plan);
        if (!curStart || curStart >= reqStart) return;
        var dur = Math.max(1, curEnd - curStart + 1), needEnd = Math.min(260, reqStart + dur - 1);
        if (reqStart > 260) return;
        if (needEnd > maxNeed) maxNeed = needEnd;
        var newPlan = zeros(maxNeed), bob = it.bobotCalc || sum(it.ref.plan);
        var oldSlice = [];
        for (var k = curStart - 1; k < curEnd; k++) oldSlice.push(+(it.ref.plan[k] || 0));
        if (sum(oldSlice) > 0) {
          for (var j = 0; j < oldSlice.length && (reqStart - 1 + j) < maxNeed; j++) newPlan[reqStart - 1 + j] = n4(oldSlice[j]);
        } else {
          var effDur = Math.max(1, needEnd - reqStart + 1), each = n4(bob / effDur);
          for (var j2 = 0; j2 < effDur; j2++) newPlan[reqStart - 1 + j2] = j2 === effDur - 1 ? n4(bob - each * (effDur - 1)) : each;
        }
        it.ref.plan = newPlan;
        changed = true; moved++;
      });
      if (!changed) break;
    }
    if (!moved) {
      msg("Semua urutan dependensi (FS) sudah sesuai — tidak ada item yang perlu digeser.");
      if (window.DAUI && DAUI.toast) DAUI.toast("Semua dependensi jadwal sudah sesuai.", "ok");
      return;
    }
    if (maxNeed > n) {
      var w0 = (weeksArr()[0] || {}).start || S.today();
      S.setData("weeks", S.weeksFrom(w0, maxNeed), J.projectCode || S.current());
    }
    flush();
    renderJadwal(J.root);
    var txt = moved + " pergeseran jadwal diterapkan mengikuti prasyarat (FS)" + (maxNeed > n ? " · durasi diperpanjang ke W" + maxNeed : "") + ".";
    msg(txt);
    if (window.DAUI && DAUI.toast) DAUI.toast(txt, "ok");
  }
  function applyBatchSchedule(tr, clearOnly) {
    if (!S.atLeast("Team Leader") || !J.rab) return;
    var scope = tr.getAttribute("data-batch-scope");
    var si = +tr.getAttribute("data-si"), bi = +tr.getAttribute("data-bi"), grp = tr.getAttribute("data-grp") || "";
    var sub = J.rab[si] && J.rab[si].subs && J.rab[si].subs[bi];
    if (!sub) return;
    var n = nW(), ms = 1, du = 1;
    if (!clearOnly) {
      ms = Math.floor(+tr.querySelector(".d3-bms").value);
      du = Math.floor(+tr.querySelector(".d3-bdur").value);
      if (!(ms >= 1) || !(du >= 1) || ms + du - 1 > n) {
        msg("Minggu mulai + durasi massal harus berada dalam W1–W" + n + ".", true);
        return;
      }
    }
    var bmap = new Map();
    C.rabItems(J.rab).forEach(function (it) { bmap.set(it.ref, it.bobotCalc); });
    var count = 0;
    (sub.items || []).forEach(function (it) {
      if (scope === "grp" && String(it.group || "").trim() !== grp) return;
      var bob = bmap.get(it) || 0, plan = zeros(n);
      if (!clearOnly && bob > 0) {
        var each = n4(bob / du);
        for (var i = 0; i < du; i++) plan[ms - 1 + i] = i === du - 1 ? n4(bob - each * (du - 1)) : each;
      }
      it.plan = plan;
      count++;
    });
    if (!count) return;
    flush();
    renderJadwal(J.root);
    var label = scope === "grp" ? "Kelompok “" + grp + "”" : "Sub Kategori “" + (sub.name || sub.no) + "”";
    var info = clearOnly ? "Jadwal dikosongkan untuk " + count + " item di " + label + "." : "Jadwal W" + ms + (du > 1 ? "–W" + (ms + du - 1) : "") + " diterapkan ke " + count + " item di " + label + ".";
    msg(info);
    if (window.DAUI && DAUI.toast) DAUI.toast(info, "ok");
  }
  function lastUsedWeek(items) { var u = 0; items.forEach(function (it) { (it.plan || []).forEach(function (v, i) { if (+v) u = Math.max(u, i + 1); }); }); return u; }
  function setWeeks(start, n) {
    if (!S.atLeast("Team Leader")) return;
    var used = lastUsedWeek(C.rabItems(J.rab || []));
    function say(t, bad) { msg(t, bad); if (window.DAUI && DAUI.toast) DAUI.toast(t, bad ? "warn" : "ok"); }
    if (n < used) { say("Minggu W" + (n + 1) + "–W" + used + " masih berisi rencana. Kosongkan dulu rencana di minggu itu.", true); renderJadwal(J.root); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start || "")) { say("Isi tanggal mulai.", true); return; }
    if (J.timer) flush();
    var ok = S.setData("weeks", S.weeksFrom(start, n), J.projectCode || S.current());
    renderJadwal(J.root);
    say(ok ? "Waktu pelaksanaan disimpan: " + n + " minggu, mulai " + F.date(start) + "." : "Gagal menyimpan.", !ok);
  }
  function itemOf(tr) { return J.rab[+tr.getAttribute("data-si")].subs[+tr.getAttribute("data-bi")].items[+tr.getAttribute("data-ii")]; }
  function flush() {
    clearTimeout(J.timer); J.timer = null;
    if (!J.rab) return;
    var target = J.projectCode || S.current();
    J.self = true; var ok = S.setData("rab", J.rab, target); J.self = false;
    msg(ok ? "Tersimpan " + F.time(S.now()) : "Gagal menyimpan — penyimpanan browser penuh.", !ok);
  }
  function scheduleSave() { msg("Menyimpan…"); clearTimeout(J.timer); J.timer = setTimeout(flush, 500); }
  function afterEdit(tr) {
    var it = itemOf(tr), b = +tr.getAttribute("data-bobot"), c = tr.querySelector(".d3-sumc");
    if (c) c.innerHTML = sumCell(it.plan, b);
    refreshViz(); scheduleSave();
  }
  function bindJadwal(root) {
    var qTmr = null;
    root.addEventListener("input", function (e) {
      var t = e.target;
      if (t.getAttribute && t.getAttribute("data-d3flt") === "q") {
        J.fltQ = t.value;
        var pos = t.selectionStart;
        clearTimeout(qTmr);
        qTmr = setTimeout(function () {
          renderJadwal(root);
          var inp = root.querySelector('[data-d3flt="q"]');
          if (inp) { inp.focus(); try { inp.setSelectionRange(pos, pos); } catch (err) {} }
        }, 180);
        return;
      }
      if (t.classList && t.classList.contains("d3-pred")) {
        var trP = t.closest("tr"); if (!trP) return;
        itemOf(trP).pred = t.value.trim();
        scheduleSave();
        return;
      }
      if (!t.classList || !t.classList.contains("d3-wk")) return;
      var tr = t.closest("tr"), it = itemOf(tr), n = nW(), plan = it.plan || zeros(n);
      while (plan.length < n) plan.push(0);
      var v = t.value === "" ? 0 : +t.value; plan[+t.getAttribute("data-w")] = v < 0 || isNaN(v) ? 0 : v; it.plan = plan;
      afterEdit(tr);
    });
    root.addEventListener("change", function (e) {
      var flt = e.target.getAttribute && e.target.getAttribute("data-d3flt");
      if (flt) {
        if (flt === "sec") { J.fltSec = e.target.value; J.fltSub = ""; renderJadwal(root); }
        else if (flt === "sub") { J.fltSub = e.target.value; renderJadwal(root); }
        else if (flt === "unsched") { J.fltUnsched = !!e.target.checked; renderJadwal(root); }
        return;
      }
      var f = e.target.getAttribute && e.target.getAttribute("data-d3f"); if (!f) return;
      var sIn = root.querySelector('[data-d3f="start"]'), eIn = root.querySelector('[data-d3f="end"]'), nIn = root.querySelector('[data-d3f="weeks"]');
      if (f === "end" && sIn && sIn.value && eIn && eIn.value) {
        var d0 = new Date(sIn.value + "T00:00:00"), d1 = new Date(eIn.value + "T00:00:00");
        var diffDays = Math.round((d1 - d0) / 86400000) + 1;
        if (diffDays < 1) { msg("Tanggal selesai harus setelah tanggal mulai.", true); renderJadwal(root); return; }
        var calcW = Math.max(1, Math.min(260, Math.ceil(diffDays / 7)));
        setWeeks(sIn.value, calcW);
        return;
      }
      setWeeks(sIn.value, Math.max(1, Math.min(260, Math.round(+nIn.value || nW()))));
    });
    root.addEventListener("toggle", function (e) { var d = e.target; if (d.classList && d.classList.contains("d3-sec")) J.open[d.getAttribute("data-sec")] = d.open; }, true);
    root.addEventListener("click", function (e) {
      var b = e.target.closest("[data-d3act]"); if (!b || !root.contains(b)) return;
      var act = b.getAttribute("data-d3act"), n = nW();
      if (act === "wkadd") { var w0 = (weeksArr()[0] || {}).start || S.today(); setWeeks(w0, n + (+b.getAttribute("data-n") || 0)); return; }
      if (act === "autoshift") { autoShiftDeps(); return; }
      if (act === "baseline-lock") { lockBaseline(false); return; }
      if (act === "baseline-clear") { lockBaseline(true); return; }
      if (act === "sec-mode") { J.secDetailed = b.getAttribute("data-mode") === "rinci"; refreshViz(); return; }
      if (act === "openall" || act === "closeall") { root.querySelectorAll("details.d3-sec").forEach(function (d) { d.open = act === "openall"; J.open[d.getAttribute("data-sec")] = d.open; }); return; }
      if (act === "batch-spread" || act === "batch-clear") {
        var btr = b.closest("tr[data-batch-scope]");
        if (btr) applyBatchSchedule(btr, act === "batch-clear");
        return;
      }
      var tr = b.closest("tr"); if (!tr) return;
      var it = itemOf(tr), bob = +tr.getAttribute("data-bobot"), plan = zeros(n);
      if (act === "spread") {
        var ms = Math.floor(+tr.querySelector(".d3-ms").value), du = Math.floor(+tr.querySelector(".d3-dur").value);
        if (!(ms >= 1) || !(du >= 1) || ms + du - 1 > n) { msg("Minggu mulai + durasi harus berada dalam W1–W" + n + " (mulai " + (ms || "?") + ", durasi " + (du || "?") + ").", true); return; }
        var each = n4(bob / du);
        for (var i = 0; i < du; i++) plan[ms - 1 + i] = i === du - 1 ? n4(bob - each * (du - 1)) : each;
      }
      it.plan = plan;
      tr.querySelectorAll(".d3-wk").forEach(function (inp) { var v = plan[+inp.getAttribute("data-w")]; inp.value = v ? n4(v) : ""; });
      if (act === "clear") { tr.querySelector(".d3-ms").value = 1; tr.querySelector(".d3-dur").value = 1; }
      afterEdit(tr);
    });
    var flushPending = function () { if (J.timer) flush(); };
    window.addEventListener("beforeunload", flushPending);
    window.addEventListener("da:before-project-switch", flushPending);
  }

  /* ---------- Dokumen unggah: filter, daftar gambar, unduh ---------- */
  var D = { cat: "", root: null };
  function fileButtons(d) {
    var fs = dokFiles(d);
    return fs.length ? fs.map(function (m) { return '<button type="button" class="btn btn--sm" data-d3act="dl" data-id="' + esc(m.fileId) + '" data-name="' + esc(m.name) + '" title="' + esc(m.name) + '">Unduh ' + esc((m.name.split(".").pop() || "file").toUpperCase().slice(0, 4)) + "</button>"; }).join(" ") : '<span class="muted small">tanpa berkas</span>';
  }
  function drawingsHtml() {
    var dr = S.data("drawings") || [];
    if (!dr.length) return '<p class="muted small">Proyek ini belum punya daftar gambar (DRAWING LIST). Untuk kategori Gambar, ketik kode lembar sendiri saat mengunggah.</p>';
    var groups = [], map = {};
    dr.forEach(function (x) { if (!map[x.group]) { map[x.group] = []; groups.push(x.group); } map[x.group].push(x); });
    var up = 0, h = "";
    var body = "";
    groups.forEach(function (g) {
      body += '<tr class="d3-subrow"><td colspan="6"><strong>' + esc(g) + "</strong></td></tr>";
      map[g].forEach(function (x) {
        var d = latestFor(x.code, "Gambar"); if (d) up++;
        body += '<tr><td class="ctr nowrap d3-dl__code">' + esc(x.code) + '</td><td class="d3-dl__name">' + esc(x.name) + '</td><td class="ctr" data-label="Status gambar">' + (x.status ? esc(x.status) : '<span class="muted">—</span>') + '</td><td data-label="Unggahan">' +
          (d ? badge("ok", "Terunggah") + ' <span class="small">' + esc(d.data.versi || "") + " · " + esc((S.STATUS[d.status] || [0, d.status])[1]) + "</span>" : badge("neutral", "Belum diunggah")) + "</td><td>" + (d ? fileButtons(d) : "") +
          '</td><td class="d3-dl__act"><button type="button" class="btn btn--sm" data-d3act="newdok" data-cat="Gambar" data-kode="' + esc(x.code) + '" data-judul="' + esc(x.name) + '">' + (d ? "Unggah versi baru" : "Unggah") + "</button></td></tr>";
      });
    });
    h += '<p class="small"><strong>' + up + " dari " + dr.length + "</strong> lembar gambar sudah diunggah.</p>";
    h += '<div class="table-wrap"><table class="table d3-dl"><thead><tr><th>Kode</th><th>Judul gambar</th><th>Status gambar</th><th>Unggahan</th><th>Berkas</th><th></th></tr></thead><tbody>' + body + "</tbody></table></div>";
    return h;
  }
  function renderDok(root) {
    D.root = root;
    var docs = S.docs.list({ type: "DOK" }), shown = D.cat ? docs.filter(function (d) { return d.data.kategori === D.cat; }) : docs;
    var h = '<section class="panel"><div class="panel__head"><h2>Dokumen per kategori</h2><div class="btn-row"><button type="button" class="btn btn--sm" data-d3act="pdf">Unduh PDF daftar dokumen</button></div></div><div class="d3-chips" role="group" aria-label="Saring kategori">';
    h += '<button type="button" class="d3-chip' + (D.cat ? "" : " is-on") + '" data-d3act="cat" data-cat="">Semua (' + docs.length + ")</button>";
    KATEGORI.forEach(function (k) {
      var c = docs.filter(function (d) { return d.data.kategori === k; }).length;
      h += '<button type="button" class="d3-chip' + (D.cat === k ? " is-on" : "") + '" data-d3act="cat" data-cat="' + esc(k) + '">' + esc(k) + " (" + c + ")</button>";
    });
    h += "</div>";
    if (D.cat) h += '<p><button type="button" class="btn btn--sm btn--primary" data-d3act="newdok" data-cat="' + esc(D.cat) + '">+ Unggah ' + esc(D.cat) + "</button></p>";
    if (!shown.length) h += '<p class="fx-emptylist">Belum ada dokumen' + (D.cat ? " kategori " + esc(D.cat) : "") + ". Gunakan tombol unggah di bawah.</p>";
    else {
      h += '<div class="table-wrap"><table class="table"><thead><tr><th>No. dokumen</th><th>Kategori</th><th>Kode</th><th>Judul</th><th>Versi</th><th>Status</th><th>Berkas</th><th></th></tr></thead><tbody>';
      shown.forEach(function (d) {
        h += '<tr><td class="nowrap"><strong>' + esc(d.no) + '</strong></td><td>' + esc(d.data.kategori || "") + '</td><td class="ctr">' + esc(d.data.kode || "—") + "</td><td>" + esc(d.data.judul || "") + '</td><td class="ctr">' + esc(d.data.versi || "") + "</td><td>" + statusBadge(d.status) + "</td><td>" + fileButtons(d) + '</td><td class="fx-rowbtns"><a class="btn btn--sm" href="#DOK:' + esc(d.id) + '">' + (S.docs.perms(d).edit ? "Sunting" : "Buka") + "</a></td></tr>";
      });
      h += "</tbody></table></div>";
    }
    h += "</section>";
    if (!D.cat || D.cat === "Gambar") h += '<section class="panel"><h2>Daftar gambar (DRAWING LIST)</h2>' + drawingsHtml() + "</section>";
    root.innerHTML = h;
  }
  function printDokList() {
    var docs = S.docs.list({ type: "DOK" }), shown = D.cat ? docs.filter(function (d) { return d.data.kategori === D.cat; }) : docs, p = proj();
    var host = document.getElementById("d3-print-host");
    if (!host) { host = document.createElement("div"); host.id = "d3-print-host"; host.className = "report-host"; (document.querySelector("main") || document.body).appendChild(host); }
    var h = '<article class="report" id="rp-dok-daftar" data-report-title="DAFTAR DOKUMEN PERENCANAAN' + (D.cat ? " — " + esc(D.cat.toUpperCase()) : "") + '" data-report-no="DOK-' + esc(p.short || "X") + '-DAFTAR" data-report-date="' + S.today() + '" data-report-sign="Dibuat oleh|Team Leader;Diperiksa oleh|Head Konstruksi;Disetujui oleh|CEO">';
    h += '<h3>A. Daftar dokumen</h3><div class="rtable-wrap"><table class="rtable"><thead><tr><th>No</th><th>No. dokumen</th><th>Kategori</th><th>Kode</th><th>Judul</th><th>Versi</th><th>Status</th><th>Berkas</th><th>Tanggal</th></tr><tr class="colno">' + "<th>[1]</th><th>[2]</th><th>[3]</th><th>[4]</th><th>[5]</th><th>[6]</th><th>[7]</th><th>[8]</th><th>[9]</th></tr></thead><tbody>";
    shown.forEach(function (d, i) {
      h += '<tr><td class="ctr">' + (i + 1) + '</td><td>' + esc(d.no) + "</td><td>" + esc(d.data.kategori || "") + '</td><td class="ctr">' + esc(d.data.kode || "") + "</td><td>" + esc(d.data.judul || "") + '</td><td class="ctr">' + esc(d.data.versi || "") + '</td><td class="ctr">' + esc((S.STATUS[d.status] || [0, d.status])[1]) + "</td><td>" + dokFiles(d).map(function (m) { return esc(m.name); }).join(", ") + '</td><td class="ctr">' + esc(F.dateShort((d.updated || "").slice(0, 10))) + "</td></tr>";
    });
    if (!shown.length) h += '<tr><td colspan="9" class="ctr">—</td></tr>';
    h += "</tbody></table></div>";
    var dr = S.data("drawings") || [];
    if (dr.length && (!D.cat || D.cat === "Gambar")) {
      h += '<h3>B. Status unggah daftar gambar</h3><div class="rtable-wrap"><table class="rtable"><thead><tr><th>No</th><th>Kode</th><th>Judul gambar</th><th>Status gambar</th><th>Unggahan terakhir</th></tr><tr class="colno"><th>[1]</th><th>[2]</th><th>[3]</th><th>[4]</th><th>[5]</th></tr></thead><tbody>';
      dr.forEach(function (x, i) { var d = latestFor(x.code, "Gambar"); h += '<tr><td class="ctr">' + (i + 1) + '</td><td class="ctr">' + esc(x.code) + "</td><td>" + esc(x.name) + '</td><td class="ctr">' + esc(x.status || "") + '</td><td class="ctr">' + (d ? esc(d.data.versi + " · " + d.no) : "belum diunggah") + "</td></tr>"; });
      h += "</tbody></table></div>";
    }
    host.innerHTML = h + "</article>";
    DAReport.decorate(host); DAReport.print(host.firstElementChild);
  }
  function bindDok(root) {
    root.addEventListener("click", function (e) {
      var b = e.target.closest("[data-d3act]"); if (!b) return;
      var act = b.getAttribute("data-d3act");
      if (act === "cat") { D.cat = b.getAttribute("data-cat") || ""; renderDok(root); }
      else if (act === "dl") DAFiles.download(b.getAttribute("data-id"), b.getAttribute("data-name")).catch(function (err) { if (window.DAUI && DAUI.toast) DAUI.toast((err && err.message) || "Gagal mengunduh berkas.", "err"); });
      else if (act === "pdf") printDokList();
      else if (act === "newdok") {
        if (!S.atLeast("Staff")) return;
        var data = { kategori: b.getAttribute("data-cat") || "Lainnya" };
        if (b.getAttribute("data-kode")) { data.kode = b.getAttribute("data-kode"); data.judul = b.getAttribute("data-judul") || ""; }
        var nd = S.docs.create("DOK", { data: data }, { note: "Unggah " + data.kategori });
        DF.compute(nd); S.docs.save(nd);   // versi otomatis (R0/R1…) langsung terhitung
        location.href = S.href("DOK", nd.id) || "#DOK:" + nd.id;
      }
    });
  }

  /* ---------- mount ---------- */
  function mount() {
    var rs = document.querySelector('[data-d3="ringkasan"]'), jd = document.querySelector('[data-d3="jadwal"]'), dk = document.querySelector('[data-d3="dok"]');
    var rr = debounce(function () { if (rs) renderRingkasan(rs); }, 250);
    if (rs) { renderRingkasan(rs); S.on("docs", rr); S.on("data", rr); }
    if (jd) {
      bindJadwal(jd); renderJadwal(jd);
      var rj = debounce(function () {
        if (J.timer || (jd.contains(document.activeElement) && /INPUT|BUTTON/.test(document.activeElement.tagName))) return;
        renderJadwal(jd);
      }, 400);
      S.on("data", function (e) { if (!J.self && e && (e.key === "rab" || e.key === "weeks")) rj(); });
      S.on("projects", function () { if (!J.self) rj(); });
      S.on("docs", function (d) { if (d && d.type === "LH" || d && d.removed) rj(); });
    }
    if (dk) {
      bindDok(dk); renderDok(dk);
      S.on("docs", debounce(function (d) { if (d && d.type && d.type !== "DOK") return; if (dk.contains(document.activeElement)) return; renderDok(dk); }, 300));
    }
  }
  document.addEventListener("DOMContentLoaded", function () { S.ready().then(mount); });
})();
