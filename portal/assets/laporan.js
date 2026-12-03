/* =========================================================
   doing architecture — D4 Konstruksi: isi laporan dari window.DA_DATA (klien)
   Tanpa library. Dimuat setelah data/leis.js dan assets/report.js.

   Setiap <div data-lap="…"> di dalam <article class="report"> diisi di sini;
   kop, tanda tangan dan kaki laporan ditambahkan oleh report.js.
   Draf Laporan Harian dari form lapangan disimpan di localStorage kunci "da_lh".
   Semua angka realisasi adalah CONTOH (prototipe).
   ========================================================= */
(function () {
  "use strict";
  var D = window.DA_DATA;
  if (!D) { return; }

  /* ---------- umum ---------- */
  var TODAY = "2026-12-03", TODAY_N = 4;
  var HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
  var HARI3 = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
  var BLN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
  var BLN3 = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function fmt(n, dec) {
    if (n == null || isNaN(n)) { return "—"; }
    dec = dec == null ? 0 : dec;
    var neg = n < 0 && Math.round(Math.abs(n) * Math.pow(10, dec)) > 0;
    var s = Math.abs(n).toFixed(dec).split(".");
    s[0] = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    return (neg ? "−" : "") + s.join(",");
  }
  function pct(n, dec) { return fmt(n, dec == null ? 2 : dec) + "%"; }
  function rp(n) { return fmt(n, 0); }
  function r2(x) { return Math.round(x * 100) / 100; }
  function num(s) { var v = parseFloat(String(s == null ? "" : s).replace(",", ".")); return isNaN(v) ? 0 : v; }
  function pad(n, l) { var s = String(n); while (s.length < l) { s = "0" + s; } return s; }
  function badge(kind, text) { return '<span class="badge badge--' + kind + '">' + esc(text) + "</span>"; }
  var STATUS = { "Draf": "neutral", "Diajukan": "info", "Diperiksa": "warn", "Disetujui": "ok", "Dikembalikan": "bad", "Belum ada": "neutral", "Belum dibuat": "neutral", "Terbuka": "bad" };
  function sbadge(t) { return badge(STATUS[t] || "neutral", t); }

  var T0 = Date.UTC(2026, 10, 30);
  function isoToUTC(iso) { var p = iso.split("-"); return Date.UTC(+p[0], +p[1] - 1, +p[2]); }
  function dayNum(iso) { return Math.round((isoToUTC(iso) - T0) / 864e5) + 1; }
  function weekOf(n) { return Math.ceil(n / 7); }
  function dateOfDay(n) { return new Date(T0 + (n - 1) * 864e5); }
  function isoOfDay(n) { var d = dateOfDay(n); return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1, 2) + "-" + pad(d.getUTCDate(), 2); }
  function tglPanjang(iso) { var d = new Date(isoToUTC(iso)); return HARI[d.getUTCDay()] + ", " + d.getUTCDate() + " " + BLN[d.getUTCMonth()] + " " + d.getUTCFullYear(); }
  function tglPendek(d) { return d.getUTCDate() + " " + BLN3[d.getUTCMonth()]; }
  function rentang(w) { var s = dateOfDay(7 * (w - 1) + 1), e = dateOfDay(7 * w); return tglPendek(s) + " – " + tglPendek(e) + " " + e.getUTCFullYear(); }

  /* ---------- tabel ---------- */
  function td(v, cls, extra) { return "<td" + (cls ? ' class="' + cls + '"' : "") + (extra || "") + ">" + (v == null ? "" : v) + "</td>"; }
  function N(v, dec) { return td(v == null || v === "" ? "" : fmt(v, dec), "num"); }
  function C(v) { return td(v, "ctr"); }
  function row(cells, cls) { return "<tr" + (cls ? ' class="' + cls + '"' : "") + ">" + cells.join("") + "</tr>"; }
  function table(heads, body, foot, formulas) {
    formulas = formulas || {};
    var h = "<tr>" + heads.map(function (x) { return "<th>" + x + "</th>"; }).join("") + "</tr>";
    var c = '<tr class="colno">' + heads.map(function (x, i) { return "<th>[" + (i + 1) + (formulas[i + 1] ? " = " + formulas[i + 1] : "") + "]</th>"; }).join("") + "</tr>";
    return '<div class="rtable-wrap"><table class="rtable"><thead>' + h + c + "</thead><tbody>" + body + "</tbody>" + (foot ? "<tfoot>" + foot + "</tfoot>" : "") + "</table></div>";
  }
  function kv(pairs) {
    return '<div class="rtable-wrap"><table class="rtable rtable--kv"><tbody>' + pairs.map(function (p) { return "<tr><th scope=\"row\">" + p[0] + "</th><td>" + p[1] + "</td></tr>"; }).join("") + "</tbody></table></div>";
  }
  function note(t) { return '<p class="report__note">' + t + "</p>"; }
  function h3(t) { return "<h3>" + t + "</h3>"; }
  var CONTOH = "Angka realisasi pada laporan ini adalah <strong>contoh</strong> (prototipe), bukan data lapangan.";

  /* ---------- data RAB ---------- */
  var ITEMS = [], BYWBS = {};
  D.rab.forEach(function (s) {
    s.subs.forEach(function (sb) {
      sb.items.forEach(function (it) {
        var o = {
          wbs: it.wbs, raw: it.name, name: String(it.name || "").replace(/^[-\s]+/, "").trim(), group: (it.group || "").trim(),
          unit: it.unit, vol: it.vol || 0, hs: it.hs || 0, jml: it.jml || 0, bobot: it.bobot || 0, plan: it.plan,
          secNo: s.no, secName: s.name, subNo: sb.no, subName: sb.name
        };
        ITEMS.push(o); BYWBS[o.wbs] = o;
      });
    });
  });
  function F(sec, sub, groupRe, nameRe) {
    for (var i = 0; i < ITEMS.length; i++) {
      var it = ITEMS[i];
      if (sec && it.secNo !== sec) { continue; }
      if (sub && it.subNo !== sub) { continue; }
      if (groupRe && !groupRe.test(it.group)) { continue; }
      if (nameRe && !nameRe.test(it.name)) { continue; }
      return it;
    }
    return null;
  }
  function uraian(it) {
    var n = it.name;
    if (it.group) { return esc(it.group.replace(/^PEK\.\s*/, "")) + " — " + esc(n.replace(/^PEK\.\s*/, "")); }
    return esc(n);
  }
  function frac(it, w) { return it.bobot > 0 ? Math.min(1, (it.plan[w - 1] || 0) / it.bobot) : 0; }

  var K = D.kurvaS || [];
  function cumW(w) { if (w <= 0) { return 0; } return K[w - 1] ? K[w - 1].cum : 100; }
  function planW(w) { return K[w - 1] ? K[w - 1].plan : 0; }
  function planCumAt(n) {
    if (n <= 0) { return 0; }
    var w = weekOf(n); if (w > 14) { return 100; }
    var within = n - 7 * (w - 1);
    return cumW(w - 1) + (cumW(w) - cumW(w - 1)) * within / 7;
  }

  /* ---------- realisasi CONTOH ---------- */
  var SHARE = 0.75, DAYS_W1 = 4;
  function pv(it) { return it.vol * frac(it, 1); }
  function cumSeed(it) { return it.plan[0] > 0 ? r2(pv(it) * SHARE) : 0; }
  function rencanaHari(it, n) {
    var w = weekOf(n);
    return r2(it.vol * frac(it, w) / (w === 1 ? DAYS_W1 : 7));
  }
  var LH4 = [];
  [[F("I", null, /BONGKARAN/, /DAK FASAD LANTAI 2/), 1, "Fasad Lt.2", "F-04-01"],
   [F("III", "C", /KOLOM PRAKTIS/, /SITEMIX/), 1, "Kolom praktis as A–C", "F-04-02"],
   [F("III", "C", /BALOK PRAKTIS/, /PASANG BEKISTING/), 0.8, "Balok praktis Lt.1", "F-04-03"],
   [F("III", "C", /BALOK PRAKTIS/, /BESI 4D10/), 1, "Balok praktis Lt.1", "F-04-03"],
   [F("III", "C", /BALOK PRAKTIS/, /BESI D6/), 1, "Balok praktis Lt.1", "F-04-04"],
   [F("III", "C", /BALOK PRAKTIS/, /SITEMIX/), 0.9, "Balok praktis Lt.1", "F-04-04"],
   [F("IV", "A", null, /PASANGAN HEBEL/), 0.9, "Dinding Lt.1 as 1–3", "F-04-05"],
   [F("IV", "A", null, /PLESTER DINDING TRASRAM/), 1, "Dinding Lt.1 as 1", "F-04-05"],
   [F("IV", "A", null, /PLESTER DINDING$/), 0.85, "Dinding Lt.1 as 2", "F-04-06"]
  ].forEach(function (x) { if (x[0]) { LH4.push({ it: x[0], f: x[1], lok: x[2], foto: x[3] }); } });
  function todaySeed(it) {
    for (var i = 0; i < LH4.length; i++) { if (LH4[i].it === it) { return Math.min(cumSeed(it), r2(rencanaHari(it, 4) * LH4[i].f)); } }
    return 0;
  }
  function kumLalu(it, n) {
    if (n < TODAY_N) { return 0; }
    return Math.max(0, r2(cumSeed(it) - (n === TODAY_N ? todaySeed(it) : 0)));
  }
  function bobotReal(it, vol) { return it.vol > 0 ? Math.min(1, vol / it.vol) * it.bobot : 0; }
  function projCumLalu(n) { var s = 0; ITEMS.forEach(function (it) { s += bobotReal(it, kumLalu(it, n)); }); return s; }
  function projCumSeed() { var s = 0; ITEMS.forEach(function (it) { s += bobotReal(it, cumSeed(it)); }); return s; }
  function statusDev(dev) {
    if (dev >= 0) { return badge("ok", "Sesuai / lebih cepat"); }
    if (dev >= -5) { return badge("warn", "Terlambat ringan"); }
    return badge("bad", "Kritis");
  }

  /* ---------- tenaga kerja & absensi (contoh) ---------- */
  var JENIS = [
    { n: "Mandor", c: "L.01.20", plan: 1, tot: "Mandor" },
    { n: "Kepala Tukang", c: "L.01.19", plan: 1, tot: "Kepala Tukang" },
    { n: "Tukang Batu", c: "L.01.04", plan: 3, tot: "Tukang Batu" },
    { n: "Tukang Kayu", c: "L.01.05", plan: 4, tot: "Tukang Kayu" },
    { n: "Tukang Besi", c: "L.01.06", plan: 2, tot: "Tukang Besi" },
    { n: "Pekerja", c: "L.01.01", plan: 7, tot: "Pekerja" }
  ];
  var UPAH = {}; (D.upah || []).forEach(function (u) { UPAH[u.code] = u; });
  function harga(code) { return UPAH[code] ? UPAH[code].price : 0; }
  var ORANG = [];   // {no,nama,jenis,code,hari:[4 nilai],lembur}
  JENIS.forEach(function (j) {
    for (var k = 1; k <= j.plan; k++) {
      var h = [1, 1, 1, 1];
      if (j.n === "Tukang Kayu" && k === 4) { h[3] = 0; }
      if (j.n === "Pekerja" && k === 7) { h[1] = 0.5; }
      ORANG.push({ nama: j.plan === 1 ? j.n + " (nama contoh)" : j.n + " " + k + " (nama contoh)", jenis: j.n, code: j.c, hari: h, lembur: (j.n === "Tukang Besi" && k === 1) ? 2 : 0 });
    }
  });
  function hadirHari(jenis, d) {   // d = 0..3
    var s = 0; ORANG.forEach(function (o) { if (o.jenis === jenis && o.hari[d] > 0) { s++; } }); return s;
  }
  function ohJenis(jenis) { var s = 0; ORANG.forEach(function (o) { if (o.jenis === jenis) { o.hari.forEach(function (v) { s += v; }); } }); return s; }
  function lemburRp(o) { return Math.round(o.lembur * (harga(o.code) / 7) * 1.5); }
  function upahJenis(jenis) {
    var s = 0; ORANG.forEach(function (o) { if (o.jenis === jenis) { var oh = 0; o.hari.forEach(function (v) { oh += v; }); s += oh * harga(o.code) + lemburRp(o); } }); return s;
  }
  function totalOHRab(nm) { var r = (D.tukang || []).filter(function (t) { return t.name === nm; })[0]; return r ? r.totalOH : null; }

  /* ---------- kurva S (SVG) ---------- */
  function scurve(actualPts) {
    var W = 640, H = 260, pl = 40, pr = 12, pt = 12, pb = 30, iw = W - pl - pr, ih = H - pt - pb;
    function X(w) { return pl + iw * w / 14; }
    function Y(v) { return pt + ih * (100 - v) / 100; }
    var s = '<svg class="chart" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Kurva S: rencana kumulatif dan realisasi">';
    for (var g = 0; g <= 100; g += 20) {
      s += '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + Y(g) + '" y2="' + Y(g) + '" stroke="#ccc" stroke-width="1"/><text x="' + (pl - 6) + '" y="' + (Y(g) + 4) + '" font-size="10" text-anchor="end" fill="#333">' + g + "%</text>";
    }
    for (var w = 1; w <= 14; w++) { s += '<text x="' + X(w) + '" y="' + (H - 12) + '" font-size="10" text-anchor="middle" fill="#333">W' + w + "</text>"; }
    var pts = ["" + X(0) + "," + Y(0)];
    for (var i = 1; i <= 14; i++) { pts.push(X(i) + "," + Y(cumW(i))); }
    s += '<polyline points="' + pts.join(" ") + '" fill="none" stroke="#111" stroke-width="2"/>';
    if (actualPts && actualPts.length) {
      var ap = ["" + X(0) + "," + Y(0)];
      actualPts.forEach(function (p) { ap.push(X(p[0]) + "," + Y(p[1])); });
      s += '<polyline points="' + ap.join(" ") + '" fill="none" stroke="#111" stroke-width="2" stroke-dasharray="6 4"/>';
      actualPts.forEach(function (p) { s += '<circle cx="' + X(p[0]) + '" cy="' + Y(p[1]) + '" r="4" fill="#fff" stroke="#111" stroke-width="2"/>'; });
    }
    s += "</svg>";
    return s + '<p class="chart-legend"><span>Rencana kumulatif</span><span class="actual">Realisasi (contoh, s.d. hari ke-4)</span></p>';
  }

  /* =========================================================
     LH — Laporan Harian
     ========================================================= */
  function lhSampleModel() {
    var rows = LH4.map(function (x) {
      return { it: x.it, rencana: rencanaHari(x.it, 4), terpasang: todaySeed(x.it), kumLalu: kumLalu(x.it, 4), lokasi: x.lok, foto: x.foto };
    });
    var hadir = {}; JENIS.forEach(function (j) { hadir[j.n] = hadirHari(j.n, 3); });
    var hadirBy = F("IV", "A", null, /PASANGAN HEBEL/);
    return {
      n: 4, hadir: hadir, ketTenaga: { "Tukang Kayu": "1 orang tidak hadir (izin)", "Pekerja": "Pekerja 7 setengah hari kemarin" },
      rows: rows,
      material: [{ mr: "MR-LEIS-001", nama: "Semen Portland (kg)", sat: "Sak (50 kg)", jml: 40, kondisi: "Baik", oleh: "Pelaksana lapangan" }],
      alat: [{ nama: "Concrete mixer", jml: 1, kondisi: "Baik", jam: 5 }, { nama: "Scaffolding", jml: 1, kondisi: "Baik", jam: 7 }],
      kendala: [{ wbs: hadirBy ? hadirBy.wbs : "", uraian: "Hujan sore mulai ±14.30; pemasangan hebel &amp; plester terhenti, jam efektif berkurang.", tindakan: "Area ditutup terpal; dilanjutkan esok hari.", ref: "—", putus: "—" }],
      k3: { toolbox: "Ya", apdH: 17, apdT: 17, insiden: 0, uraian: "Nihil" },
      status: "Diajukan"
    };
  }
  function renderLH(m) {
    var n = m.n, h = "";
    /* A */
    var sp = 0, sh = 0, body = "";
    JENIS.forEach(function (j, i) {
      var hd = m.hadir[j.n] == null ? 0 : m.hadir[j.n]; sp += j.plan; sh += hd;
      var d = hd - j.plan;
      body += row([C(i + 1), td(j.n), N(j.plan), N(hd), N(d), td(esc((m.ketTenaga || {})[j.n] || (d === 0 ? "Sesuai rencana" : "")))]);
    });
    h += h3("A. Tenaga kerja") + table(["No", "Jenis tenaga", "Rencana (org)", "Hadir (org)", "Selisih", "Keterangan"], body,
      row([td("Jumlah", null, ' colspan="2"'), N(sp), N(sh), N(sh - sp), td("")]), { 5: "[4]−[3]" }) +
      note("Sumber rencana: KEBUTUHAN TUKANG (hari ke-" + n + "). Jumlah hadir dari absensi (ABS).");
    /* B */
    var sumB = 0; body = "";
    m.rows.forEach(function (r, i) {
      var it = r.it, cum = r.terpasang + r.kumLalu, prog = it.vol > 0 ? cum / it.vol : 0, bi = bobotReal(it, r.terpasang);
      sumB += bi;
      body += row([C(i + 1), C(it.wbs), td(uraian(it)), C(esc(it.unit)), N(it.vol, 2), N(r.rencana, 2), N(r.terpasang, 2), N(r.kumLalu, 2), N(cum, 2),
        td(fmt(Math.min(prog, 1) * 100, 1) + "%", "num"), td(fmt(it.bobot, 2) + "%", "num"), td(fmt(prog >= 1 ? it.bobot : bobotReal(it, cum), 2) + "%", "num"), td(esc(r.lokasi || "")), C(esc(r.foto || ""))]);
    });
    if (!m.rows.length) { body = row([td("Belum ada pekerjaan diisi.", null, ' colspan="14"')]); }
    var base = projCumLalu(n), cumP = base + sumB, rc = planCumAt(n), dev = cumP - rc;
    h += h3("B. Pekerjaan dilaksanakan") + table(["No", "Kode WBS", "Uraian", "Sat", "Vol kontrak", "Rencana hari ini", "Terpasang hari ini", "Kum. s.d. kemarin", "Kum. s.d. hari ini", "Progres item %", "Bobot item %", "Bobot terealisasi %", "Lokasi / as", "Foto"], body,
      row([td("Jumlah bobot terealisasi hari ini", null, ' colspan="11"'), td(fmt(sumB, 2) + "%", "num"), td("", null, ' colspan="2"')]),
      { 5: "P×fraksi÷hari", 8: "[6]+[7]", 9: "[8]÷[4]", 12: "[9]×[10]" }) +
      note("Rencana hari ini = volume kontrak × fraksi rencana minggu ÷ hari terjadwal (minggu 1 diasumsikan " + DAYS_W1 + " hari; JADWAL HARIAN belum dimuat di data portal). Kolom [12] memakai bobot kumulatif item.");
    h += kv([
      ["Progres bobot hari ini", pct(sumB)],
      ["Progres bobot kumulatif proyek s.d. hari ini", pct(cumP)],
      ["Rencana kumulatif s.d. hari ini (proporsional Kurva S)", pct(rc)],
      ["Deviasi", pct(dev) + " " + statusDev(dev)]
    ]);
    /* C */
    body = ""; m.material.forEach(function (x, i) { body += row([C(i + 1), C(esc(x.mr)), td(esc(x.nama)), C(esc(x.sat)), N(x.jml, 0), C(esc(x.kondisi)), td(esc(x.oleh))]); });
    if (!m.material.length) { body = row([td("Tidak ada material masuk.", null, ' colspan="7"')]); }
    h += h3("C. Material masuk") + table(["No", "No. MR / PO", "Material", "Sat beli", "Jumlah diterima", "Kondisi", "Diterima oleh"], body);
    /* D */
    body = ""; m.alat.forEach(function (x, i) { body += row([C(i + 1), td(esc(x.nama)), N(x.jml, 0), C(esc(x.kondisi)), N(x.jam, 1)]); });
    if (!m.alat.length) { body = row([td("Tidak ada alat dicatat.", null, ' colspan="5"')]); }
    h += h3("D. Alat") + table(["No", "Alat", "Jumlah", "Kondisi", "Jam pakai"], body);
    /* E */
    body = ""; m.kendala.forEach(function (x, i) { body += row([C(i + 1), C(esc(x.wbs)), td(x.uraian), td(x.tindakan), C(esc(x.ref)), td(esc(x.putus))]); });
    if (!m.kendala.length) { body = row([td("Tidak ada kendala.", null, ' colspan="6"')]); }
    h += h3("E. Kendala, RFI &amp; tindakan") + table(["No", "Kode WBS", "Uraian kendala", "Tindakan / usulan", "Ref (NCR / CCO)", "Perlu keputusan dari"], body);
    /* F */
    h += h3("F. K3") + kv([
      ["Toolbox meeting", esc(m.k3.toolbox)],
      ["Pekerja ber-APD lengkap", fmt(m.k3.apdH, 0) + " dari " + fmt(m.k3.apdT, 0) + " orang"],
      ["Insiden / nyaris celaka", fmt(m.k3.insiden, 0) + (m.k3.uraian ? " — " + esc(m.k3.uraian) : "")],
      ["Acuan", "RKK-LEIS"]
    ]);
    /* G */
    var fotos = ""; m.rows.slice(0, 4).forEach(function (r) {
      fotos += '<figure class="lap-foto"><div class="lap-foto__box" role="img" aria-label="Tempat foto progres">Foto ' + esc(r.foto || "—") + '</div><figcaption>' + esc(r.it.wbs) + " · " + esc(r.lokasi || "") + "</figcaption></figure>";
    });
    h += h3("G. Foto progres") + '<div class="lap-fotos">' + (fotos || "<p>Belum ada foto.</p>") + "</div>" + note(CONTOH + " Kumulatif s.d. kemarin memakai contoh LH-LEIS-001…003.");
    return h;
  }

  var LH_META = function (n, cuaca, jam) {
    var w = weekOf(n);
    return "HARI / TANGGAL|" + tglPanjang(isoOfDay(n)) + ";HARI KE-|" + n + " dari 98;MINGGU KE-|" + w + " (" + rentang(w) + ");CUACA|" + cuaca + ";JAM KERJA|" + jam;
  };

  function renderLhRiwayat() {
    var t4 = lhSampleModel(), s4 = 0; t4.rows.forEach(function (r) { s4 += bobotReal(r.it, r.terpasang); });
    var before = projCumSeed() - s4;
    var d1 = r2(before * 0.15), d2 = r2(before * 0.35), d3 = r2(before - d1 - d2);
    var data = [
      [1, "Senin, 30 Nov 2026", 16, d1, d1, "Disetujui"],
      [2, "Selasa, 1 Des 2026", 17, d2, d1 + d2, "Disetujui"],
      [3, "Rabu, 2 Des 2026", 18, d3, d1 + d2 + d3, "Diperiksa"],
      [4, "Kamis, 3 Des 2026", 17, s4, d1 + d2 + d3 + s4, "Diajukan"]
    ];
    var body = "";
    data.forEach(function (r) {
      body += row([C("LH-LEIS-" + pad(r[0], 3)), td(r[1]), N(r[2]), td(fmt(r[3], 2) + "%", "num"), td(fmt(r[4], 2) + "%", "num"), C(sbadge(r[5])), C(r[0] === 4 ? '<a href="#lh-leis-004">Lihat</a>' : "—")]);
    });
    return table(["No. dokumen", "Tanggal", "Hadir (org)", "Bobot hari itu", "Kumulatif", "Status", "Dokumen"], body) +
      note("Riwayat contoh. LH berstatus Draf tidak dihitung ke LM (§5 aturan 3). LH-004 dihitung sementara pada LM draf.");
  }

  /* =========================================================
     ABS — Absensi & upah mingguan
     ========================================================= */
  function renderAbs() {
    var heads = ["No", "Nama (contoh)", "Jenis tenaga", "Kode upah"], i, d;
    for (d = 0; d < 7; d++) { var dt = dateOfDay(d + 1); heads.push(HARI3[dt.getUTCDay()] + " " + dt.getUTCDate()); }
    heads = heads.concat(["Total OH", "Upah / OH (Rp)", "Lembur (jam)", "Jumlah upah (Rp)", "Paraf"]);
    var body = "", sOH = 0, sUp = 0;
    ORANG.forEach(function (o, k) {
      var oh = 0, cells = [C(k + 1), td(esc(o.nama)), td(esc(o.jenis)), C(o.code)];
      for (d = 0; d < 7; d++) {
        var v = d < 4 ? o.hari[d] : null; if (v != null) { oh += v; }
        cells.push(C(v == null ? "" : (v === 0.5 ? "½" : v)));
      }
      var up = oh * harga(o.code) + lemburRp(o); sOH += oh; sUp += up;
      cells.push(N(oh, 1), N(harga(o.code), 0), N(o.lembur, 0), N(up, 0), td(""));
      body += row(cells);
    });
    var h = h3("A. Absensi per orang") + table(heads, body,
      row([td("Jumlah", null, ' colspan="11"'), N(sOH, 1), td(""), td(""), N(sUp, 0), td("")]), { 12: "Σ[5..11]", 15: "[12]×[13]+lembur" }) +
      note("Kolom hari: 1 = hadir, ½ = setengah hari, 0 = tidak hadir; kolom Jum–Min belum diisi (hari ini Kamis, hari ke-4). Tarif dari UPAH (kode L.01.xx). Lembur dihitung jam × (tarif ÷ 7) × 1,5 — <em>asumsi</em>. " + CONTOH);
    body = ""; var tp = 0, tr = 0, tb = 0;
    JENIS.forEach(function (j, k) {
      var rencana = j.plan * 4, real = ohJenis(j.n), biaya = upahJenis(j.n), tot = totalOHRab(j.tot);
      tp += rencana; tr += real; tb += biaya;
      body += row([C(k + 1), td(esc(j.n)), N(rencana, 1), N(real, 1), N(real - rencana, 1), N(biaya, 0), N(tot, 2)]);
    });
    h += h3("B. Rekap per jenis tenaga") + table(["No", "Jenis", "OH rencana s.d. hari ke-4", "OH realisasi", "Selisih", "Biaya upah realisasi (Rp)", "OH total RAB"], body,
      row([td("Jumlah", null, ' colspan="2"'), N(tp, 1), N(tr, 1), N(tr - tp, 1), N(tb, 0), td("")]), { 5: "[4]−[3]" }) +
      note("OH rencana = rencana hari ke-4 × 4 hari (asumsi rencana harian tetap). OH total RAB dari KEBUTUHAN TUKANG. OH yang belum terjadwal ditampilkan di Perencanaan, bukan di sini.");
    return h;
  }

  /* =========================================================
     LM — Laporan Mingguan
     ========================================================= */
  function renderLm() {
    var secs = {}, order = [], sPlan = 0, sReal = 0;
    ITEMS.forEach(function (it) {
      var c = cumSeed(it);
      if (it.plan[0] > 0 || c > 0) { if (!secs[it.secNo]) { secs[it.secNo] = []; order.push(it.secNo); } secs[it.secNo].push(it); }
    });
    var body = "", tcols = [0, 0, 0, 0, 0], k = 0;
    order.forEach(function (sn) {
      var sec = D.rab.filter(function (s) { return s.no === sn; })[0];
      body += row([C(sn), td(""), td(esc(sec.name), null, ' colspan="11"'), td("")], "sec");
      secs[sn].forEach(function (it) {
        var cum = cumSeed(it), pr = it.vol > 0 ? Math.min(1, cum / it.vol) : 0, rw = pr * it.bobot, dev = rw - it.plan[0];
        sPlan += it.plan[0]; sReal += rw; k++;
        body += row([C(it.wbs), td(uraian(it)), C(esc(it.unit)), N(it.vol, 2), td(fmt(it.bobot, 2), "num"), td(fmt(it.plan[0], 2), "num"), td(fmt(it.plan[0], 2), "num"),
          N(cum, 2), N(cum, 2), td(fmt(pr * 100, 1) + "%", "num"), td(fmt(rw, 2), "num"), td(fmt(rw, 2), "num"), td(fmt(dev, 2), "num")]);
      });
    });
    var dev = sReal - sPlan, rc = planCumAt(TODAY_N), devProp = sReal - rc;
    var ring = kv([
      ["Rencana minggu ini (W1)", pct(sPlan)],
      ["Rencana kumulatif", pct(sPlan)],
      ["Realisasi minggu ini (s.d. hari ke-4)", pct(sReal)],
      ["Realisasi kumulatif", pct(sReal)],
      ["Deviasi terhadap rencana penuh W1", pct(dev) + " " + statusDev(dev)],
      ["Deviasi terhadap rencana proporsional s.d. hari ke-4 (" + pct(rc) + ")", pct(devProp) + " " + statusDev(devProp)]
    ]);
    var h = h3("Ringkasan") + ring + note("Minggu berjalan (hari ke-4 dari 7): status resmi membandingkan dengan rencana penuh minggu; pembanding proporsional hanya informasi. Data LH-004 berstatus Diajukan dihitung sementara karena LM masih Draf berjalan.");
    h += h3("A. Progres per item") + table(["Kode WBS", "Uraian", "Sat", "Vol kontrak", "Bobot %", "Rencana bobot minggu ini", "Rencana bobot kumulatif", "Vol realisasi minggu ini", "Vol realisasi kumulatif", "Progres item %", "Realisasi bobot minggu ini", "Realisasi bobot kumulatif", "Deviasi"], body,
      row([td("Jumlah", null, ' colspan="5"'), td(fmt(sPlan, 2), "num"), td(fmt(sPlan, 2), "num"), td("", null, ' colspan="3"'), td(fmt(sReal, 2), "num"), td(fmt(sReal, 2), "num"), td(fmt(dev, 2), "num")]),
      { 10: "[9]÷[4]", 11: "[8]÷[4]×[5]", 12: "[10]×[5]", 13: "[12]−[7]" });
    /* B */
    var b2 = "", tp = 0, tr = 0;
    JENIS.forEach(function (j, i) { var r = ohJenis(j.n), p = j.plan * 4; tp += p; tr += r; b2 += row([C(i + 1), td(esc(j.n)), N(p, 1), N(r, 1), N(r - p, 1), N(upahJenis(j.n), 0)]); });
    h += h3("B. Rekap tenaga kerja") + table(["No", "Jenis", "OH rencana s.d. hari ke-4", "OH realisasi", "Selisih", "Biaya upah (Rp)"], b2, row([td("Jumlah", null, ' colspan="2"'), N(tp, 1), N(tr, 1), N(tr - tp, 1), td("")]));
    /* C */
    h += h3("C. Material masuk minggu ini") + table(["No", "No. MR / PO", "Material", "Sat beli", "Jumlah diterima", "Tanggal"],
      row([C(1), C("MR-LEIS-001"), td("Semen Portland (kg)"), C("Sak (50 kg)"), N(40, 0), td("3 Des 2026")]));
    /* D */
    h += h3("D. Kendala &amp; NCR terbuka") + table(["No", "Ref", "Uraian", "Status"], [
      row([C(1), C("—"), td("Hujan sore hari ke-4; jam efektif berkurang."), C(badge("info", "Dicatat"))]),
      row([C(2), C('<a href="../ncr/">NCR-LEIS-001</a>'), td("Rangka plafond: baja ringan (RAB) vs hollow galvanis (AHSP) — CEK KESESUAIAN No. 6."), C(sbadge("Terbuka"))])
    ].join(""));
    /* E */
    var e = "", ne = 0, sb = 0;
    ITEMS.forEach(function (it) {
      var f = frac(it, 2);
      if (f > 0) { ne++; sb += it.plan[1]; e += row([C(it.wbs), td(uraian(it)), C(esc(it.unit)), N(it.vol * f, 2), td(fmt(it.plan[1], 2), "num")]); }
    });
    h += h3("E. Rencana minggu depan (W2: " + rentang(2) + ")") + table(["Kode WBS", "Uraian", "Sat", "Vol rencana", "Bobot rencana %"], e,
      row([td("Jumlah (" + ne + " item)", null, ' colspan="4"'), td(fmt(sb, 2), "num")]), { 3: "Vol×fraksi" });
    /* F */
    h += h3("F. Kurva S mini") + scurve([[4 / 7, sReal]]) + note(CONTOH + " Titik realisasi diletakkan pada hari ke-4 dari minggu 1.");
    return h;
  }

  /* =========================================================
     LB — kerangka kosong
     ========================================================= */
  function renderLb() {
    var tot = 0; D.rekap.forEach(function (r) { tot += r.total; });
    var secPlan = {}; ITEMS.forEach(function (it) { secPlan[it.secNo] = (secPlan[it.secNo] || 0) + it.plan[0] + it.plan[1] + it.plan[2] + it.plan[3]; });
    var body = "", sp = 0;
    D.rekap.forEach(function (r) {
      var p = secPlan[r.no] || 0; sp += p;
      body += row([C(r.no), td(esc(r.name)), N(r.total, 0), td(fmt(r.total / tot * 100, 2) + "%", "num"), td("0,00", "num"), td(fmt(p, 2), "num"), td(fmt(p, 2), "num"), td("—", "num"), td("—", "num"), td("—", "num"), td("—", "num"), td("—", "num")]);
    });
    var h = '<p><span class="badge badge--neutral">Belum ada</span> Kerangka laporan bulanan periode W1–W4. Kolom realisasi terisi setelah LM W1–W4 disetujui.</p>';
    h += h3("A. Progres per seksi") + table(["No", "Uraian seksi", "Nilai RAB (Rp)", "Bobot %", "Rencana kum. s.d. lalu", "Rencana periode ini", "Rencana kum.", "Realisasi kum. lalu", "Realisasi periode ini", "Realisasi kum.", "Deviasi", "Nilai prestasi (Rp)"], body,
      row([td("Jumlah", null, ' colspan="2"'), N(tot, 0), td("100,00%", "num"), td("0,00", "num"), td(fmt(sp, 2), "num"), td(fmt(sp, 2), "num"), td("—", "num"), td("—", "num"), td("—", "num"), td("—", "num"), td("—", "num")]),
      { 7: "[5]+[6]", 10: "[8]+[9]", 11: "[10]−[7]", 12: "[10]×RAB" });
    h += h3("B. Keuangan (dari Finance)") + kv([["Termin tertagih / terbayar", "—"], ["Biaya realisasi (PO + upah)", "—"], ["SPI", "—"], ["CPI", "—"], ["CCO disetujui / pending", "—"]]);
    h += h3("C. Kendala utama &amp; keputusan dibutuhkan") + note("Belum ada.");
    h += h3("D. Foto pilihan (maks. 6)") + note("Belum ada.");
    h += h3("E. Rencana periode berikut (W5–W8)") + note("Belum ada.");
    return h;
  }

  /* =========================================================
     OPN — Opname & BAKP
     ========================================================= */
  function renderOpn() {
    var order = [], secs = {};
    ITEMS.forEach(function (it) { if (it.plan[0] > 0 || it.plan[1] > 0) { if (!secs[it.secNo]) { secs[it.secNo] = []; order.push(it.secNo); } secs[it.secNo].push(it); } });
    var body = "", tn = 0, tj = 0, tb = 0;
    order.forEach(function (sn) {
      var sec = D.rab.filter(function (s) { return s.no === sn; })[0], sn1 = 0, sb1 = 0, inner = "";
      secs[sn].forEach(function (it) {
        var vp = cumSeed(it), pr = it.vol > 0 ? Math.min(1, vp / it.vol) : 0, nil = vp * it.hs, bp = pr * it.bobot;
        sn1 += nil; sb1 += bp;
        inner += row([C(it.wbs), td(uraian(it)), C(esc(it.unit)), N(it.vol, 2), N(it.hs, 0), N(it.jml, 0), td(fmt(it.bobot, 2), "num"), N(0, 2), N(vp, 2), N(vp, 2),
          td(fmt(pr * 100, 1) + "%", "num"), N(nil, 0), td(fmt(bp, 2), "num"), td("Usulan dari LH")]);
      });
      body += row([C(sn), td(esc(sec.name), null, ' colspan="10"'), N(sn1, 0), td(fmt(sb1, 2), "num"), td("")], "sec") + inner;
      tn += sn1; tb += sb1;
    });
    var kum = tb;
    var h = '<p><span class="badge badge--neutral">Belum dibuat</span> Kerangka opname periode W1–W2. Kolom [9] berisi <em>usulan</em> dari LH s.d. hari ke-4; koreksi hasil ukur bersama diisi saat opname.</p>';
    h += h3("A. Daftar volume &amp; prestasi") + table(["Kode WBS", "Uraian", "Sat", "Vol kontrak", "Harga satuan (Rp)", "Jumlah harga (Rp)", "Bobot %", "Vol s.d. opname lalu", "Vol periode ini", "Vol s.d. opname ini", "Progres item %", "Nilai prestasi s.d. ini (Rp)", "Bobot prestasi s.d. ini %", "Keterangan"], body,
      row([td("Jumlah prestasi usulan", null, ' colspan="11"'), N(tn, 0), td(fmt(tb, 2), "num"), td("")]),
      { 10: "[8]+[9]", 11: "[10]÷[4]", 12: "[10]×[5]", 13: "[11]×[7]" });
    h += kv([["Prestasi kumulatif (usulan)", pct(kum) + " · Rp " + rp(tn)], ["Prestasi opname lalu", "0,00% · Rp 0"], ["Prestasi periode ini (usulan)", pct(kum) + " · Rp " + rp(tn)], ["Termin terkait", "— (syarat Termin II: progres fisik ≥ 35%, rencana W6)"]]);
    h += h3("B. Berita Acara Kemajuan Pekerjaan (BAKP)") +
      "<p>Pada hari ini …… tanggal …… bulan …… tahun ……, telah dilakukan pemeriksaan bersama atas kemajuan pekerjaan RENOVASI - LEIS dengan hasil progres fisik kumulatif sebesar ……% senilai Rp ……, sehingga memenuhi / belum memenuhi syarat Termin …… Selisih terhadap LH lebih dari 5% wajib diberi alasan pada kolom Keterangan.</p>" + note(CONTOH);
    return h;
  }

  /* =========================================================
     MR — Permintaan Material
     ========================================================= */
  function renderMr() {
    function mat(re) { return (D.material || []).filter(function (m) { return re.test(m.name); })[0]; }
    var list = [
      [/^Semen Portland/, "3.03.* · 4.01.*"], [/^Pasir Pasang/, "4.01.*"], [/^Pasir Beton/, "3.03.*"], [/^Kerikil/, "3.03.*"],
      [/^Baja Tulangan Polos BjTP 280 D10/, "3.03.*"], [/^Baja Tulangan Polos BjTP 280 D6/, "3.03.*"],
      [/^Bata Ringan Tebal 10/, "4.01.*"], [/^Mortar Perekat/, "4.01.*"]
    ];
    var body = "", k = 0;
    list.forEach(function (x) {
      var m = mat(x[0]); if (!m) { return; }
      k++;
      var keb = m.periods[0], minta = Math.ceil(keb), lebih = (0 + minta) > keb * 1.10;
      body += row([C(k), C(x[1]), td(esc(m.name)), C(esc(m.unit)), N(keb, 2), N(0, 2), N(0, 2), N(minta, 0), N(keb - 0 - minta, 2),
        td(lebih ? badge("warn", "Melebihi rencana") + " pembulatan satuan beli — disetujui HK" : badge("ok", "Sesuai"))]);
    });
    var h = h3("Daftar permintaan — periode P1 (W1–W2)") + table(["No", "Kode WBS pemakai", "Material", "Sat beli", "Kebutuhan periode", "Sudah diminta s.d. lalu", "Stok di lokasi", "Diminta sekarang", "Sisa kebutuhan", "Keterangan"], body, "", { 8: "[5]−[6]−[8]" });
    h += note("Kebutuhan dari KEBUTUHAN MATERIAL (kolom P1). Sisa negatif = pembulatan ke satuan beli utuh. Aturan: (diminta s.d. lalu + sekarang) &gt; kebutuhan × 1,10 diberi badge &quot;Melebihi rencana&quot; dan perlu persetujuan HK. Spesifikasi, harga satuan estimasi, dan tanggal on-site mengikuti SCHEDULE (belum dimuat di data portal); setelah Disetujui diteruskan ke Pengadaan menjadi PO. Kode WBS pemakai berupa rentang. " + CONTOH);
    return h;
  }

  /* =========================================================
     LPI, NCR, CCO, BA
     ========================================================= */
  function renderLpi() {
    var rows = [
      [F("III", "C", /KOLOM PRAKTIS/, /PASANG BEKISTING/), "Bekisting tegak, kokoh, bersih sebelum cor", "RPB · gambar struktur", "Visual / waterpass", "Tegak, tumpuan kokoh; bagian bawah kolom as C masih ada sisa puing", "Perlu konfirmasi", "—"],
      [F("III", "C", /KOLOM PRAKTIS/, /BESI 4D10/), "Tulangan 4D10 dan sengkang D6 sesuai gambar", "RPB · RKS", "Hitung &amp; ukur", "4D10 lengkap; jarak sengkang sesuai", "Sesuai", "—"],
      [F("III", "C", /KOLOM PRAKTIS/, /SITEMIX/), "Beton K250: slump dan benda uji", "RPB · RKS", "Uji slump &amp; sampel", "Menunggu pengecoran (titik hold)", "Perlu konfirmasi", "—"],
      [F("III", "C", /BALOK PRAKTIS/, /PASANG BEKISTING/), "Dimensi balok praktis sesuai gambar", "RPB · gambar struktur", "Ukur", "Dimensi sesuai", "Sesuai", "—"]
    ];
    var body = "", k = 0;
    rows.forEach(function (r) {
      if (!r[0]) { return; } k++;
      var kind = r[5] === "Sesuai" ? "ok" : (r[5] === "Tidak sesuai" ? "bad" : "warn");
      body += row([C(k), C(r[0].wbs), td(esc(r[1])), td(esc(r[2])), td(r[3]), td(esc(r[4])), C(badge(kind, r[5])), C(r[6]), C("—")]);
    });
    return h3("Butir pemeriksaan") + table(["No", "Kode WBS", "Butir periksa", "Kriteria / acuan", "Metode", "Hasil ukur / temuan", "Status", "No. NCR", "Foto"], body) +
      h3("Kesimpulan") + "<p>" + badge("warn", "Lanjut dengan catatan") + " Titik hold pengecoran belum dilepas sampai bekisting dibersihkan dan slump diuji. Titik H berstatus &quot;Tahan&quot; akan memblokir item terkait di LH.</p>" +
      note("Butir diturunkan dari RPB-LEIS tahap Struktur praktis (3.03.*). Hasil pemeriksaan adalah contoh.");
  }
  function renderNcr() {
    var it = F(null, null, null, /RANGKA BAJA RINGAN PLAFOND/);
    var cek = (D.cek || []).filter(function (c) { return c.no === 6; })[0];
    var body = row([C(1), C(it ? it.wbs : "—"), td("Uraian RAB &quot;baja ringan&quot; sedangkan AHSP &amp; material memakai rangka hollow galvanis 40.40 — jenis rangka plafond tidak konsisten."),
      td("CEK KESESUAIAN No. 6 · RAB, AHSP 3.3.x"), td("Uraian RAB dan AHSP disusun terpisah tanpa penyamaan."), td("Pilih satu jenis rangka lalu samakan uraian RAB, AHSP, dan material."),
      C("Head Desain"), C("Sebelum MR plafond"), C(sbadge("Terbuka")), C("—"), td("Mungkin (selisih harga) → CCO")]);
    return h3("Rincian ketidaksesuaian") + table(["No", "Kode WBS", "Uraian ketidaksesuaian", "Acuan yang dilanggar", "Akar penyebab", "Tindakan koreksi", "PIC", "Target selesai", "Status", "Tgl verifikasi", "Dampak biaya / waktu"], body) +
      (cek ? note("Temuan asal: " + esc(cek.temuan) + " Rekomendasi: " + esc(cek.rekomendasi)) : "") + note("Status NCR: Terbuka → Proses → Menunggu verifikasi → Tutup.");
  }
  function renderCco() {
    var wanted = [3, 4, 15], body = "";
    (D.cek || []).filter(function (c) { return wanted.indexOf(c.no) >= 0; }).forEach(function (c) {
      body += row([C(c.no), td(esc(c.sheet)), td(esc(c.uraian)), td(esc(c.temuan)), C(badge(c.status === "Perlu tindak lanjut" ? "bad" : (c.status === "Perlu konfirmasi" ? "warn" : "ok"), c.status))]);
    });
    var h = '<p><span class="badge badge--neutral">Belum ada</span> Belum ada usulan perubahan pekerjaan pada proyek ini.</p>';
    h += h3("Tabel usulan") + table(["Kode WBS", "Uraian", "Sat", "Vol kontrak", "Vol revisi", "Δ vol", "Harga satuan (Rp)", "Δ jumlah (Rp)", "Alasan (ref NCR / RFI / klien)"],
      row([td("Belum ada usulan.", null, ' colspan="9"')]),
      row([td("Σ tambah", null, ' colspan="7"'), N(0, 0), td("")]) + row([td("Σ kurang", null, ' colspan="7"'), N(0, 0), td("")]) + row([td("Netto", null, ' colspan="7"'), N(0, 0), td("")]) + row([td("Nilai kontrak baru", null, ' colspan="7"'), N(D.project.totalRounded, 0), td("")]),
      { 6: "[5]−[4]", 8: "[6]×[7]" });
    h += h3("Kandidat dari CEK KESESUAIAN") + table(["No CEK", "Sheet", "Uraian", "Temuan", "Status"], body) + note("Kandidat perubahan volume/satuan (nok atap, kusen D03/D06, baja hollow). Belum menjadi usulan resmi.");
    return h;
  }
  function renderBaMk() {
    var h = "<p>Pada hari ini, Senin, tanggal 30 November 2026, bertempat di lokasi proyek " + esc(D.project.name) + ", " + esc(D.project.location) + ", telah dilakukan serah terima lapangan dan penyataan dimulainya pekerjaan antara Pihak Pertama (Pemberi Tugas) dan Pihak Kedua (doing architecture), dengan kondisi area sebagai berikut.</p>";
    var areas = [["1.00.01.*", "Lantai 1 — area bongkaran dinding &amp; plafond", "Baik", "Kondisi existing sebelum bongkaran", "—"], ["1.00.01.*", "Lantai 2 — dak fasad &amp; lantai", "Dengan catatan", "Retak rambut pada plesteran dinding", "Dibongkar/diperbaiki pada W1"], ["1.00.01.11", "Taman belakang", "Baik", "Lantai taman eksisting dibongkar", "—"], ["—", "Area parkir &amp; akses material", "Baik", "Akses kendaraan material terbuka", "—"]];
    var body = ""; areas.forEach(function (a, i) { body += row([C(i + 1), C(a[0]), td(a[1]), C(a[2]), td(a[3]), td(a[4])]); });
    h += table(["No", "Kode WBS / area", "Uraian pekerjaan / area", "Kondisi", "Catatan (punch list)", "Batas perbaikan"], body);
    h += "<p>Dengan ditandatanganinya berita acara ini, masa pelaksanaan dihitung mulai 30 November 2026 selama 14 minggu. Demikian berita acara ini dibuat untuk dipergunakan sebagaimana mestinya.</p>" + note("Isian area adalah contoh.");
    return h;
  }
  function renderBaKosong(kind) {
    var txt = { sts: "Serah terima sebagian (per area)", st1: "BAST-1 — selesai fisik (rencana W14)", st2: "BAST-2 — akhir masa pemeliharaan" }[kind];
    return '<p><span class="badge badge--neutral">Belum ada</span> ' + txt + ". Belum ada peristiwa.</p>" + h3("Daftar area &amp; punch list") +
      table(["No", "Kode WBS / area", "Uraian pekerjaan / area", "Kondisi", "Catatan cacat (punch list)", "Batas perbaikan"], row([td("Belum ada data.", null, ' colspan="6"')])) +
      "<p>Paragraf penutup (masa pemeliharaan dan retensi Termin V) diisi saat berita acara dibuat.</p>";
  }

  var RENDER = {
    lh: function () { return renderLH(lhSampleModel()); }, lhriwayat: renderLhRiwayat, abs: renderAbs, lm: renderLm, lb: renderLb, opn: renderOpn, mr: renderMr,
    lpi: renderLpi, ncr: renderNcr, cco: renderCco, bamk: renderBaMk,
    basts: function () { return renderBaKosong("sts"); }, bast1: function () { return renderBaKosong("st1"); }, bast2: function () { return renderBaKosong("st2"); }
  };

  function renderAll(root) {
    (root || document).querySelectorAll("[data-lap]").forEach(function (el) {
      var f = RENDER[el.getAttribute("data-lap")];
      if (f && !el.getAttribute("data-lap-done")) { el.innerHTML = f(); el.setAttribute("data-lap-done", "1"); }
    });
    var s = { cum: pct(projCumSeed()), plan: pct(planCumAt(TODAY_N)), dev: pct(projCumSeed() - planCumAt(TODAY_N)), hari: "4 dari 98" };
    document.querySelectorAll("[data-lap-stat]").forEach(function (el) { el.textContent = s[el.getAttribute("data-lap-stat")] || ""; });
  }

  /* =========================================================
     FORM LAPANGAN (LH) — draf di localStorage "da_lh"
     ========================================================= */
  var LS = "da_lh";
  function loadAll() { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; } }
  function saveAll(o) { try { localStorage.setItem(LS, JSON.stringify(o)); return true; } catch (e) { return false; } }
  function $(id) { return document.getElementById(id); }

  function initForm() {
    var f = $("lh-form"); if (!f) { return; }
    var rowsBox = $("lh-rows"), tenagaBox = $("lh-tenaga"), addSel = $("lh-add-sel"), msg = $("lh-msg");
    var optHtml = '<option value="">— pilih kode WBS —</option>' + ITEMS.map(function (it) { return '<option value="' + esc(it.wbs) + '">' + esc(it.wbs) + " · " + esc((it.group ? it.group.replace(/^PEK\.\s*/, "") + " — " : "") + it.name.replace(/^PEK\.\s*/, "")).slice(0, 90) + "</option>"; }).join("");
    addSel.innerHTML = optHtml;

    function curN() { var v = f.elements.tgl.value; return v ? dayNum(v) : TODAY_N; }
    function say(t, kind) { msg.hidden = false; msg.className = "form-msg" + (kind ? " form-msg--" + kind : ""); msg.textContent = t; }

    function buildTenaga(hadir) {
      tenagaBox.innerHTML = JENIS.map(function (j, i) {
        var v = hadir && hadir[j.n] != null ? hadir[j.n] : j.plan;
        return '<div class="lap-step"><span class="lap-step__lbl">' + esc(j.n) + '<small>rencana ' + j.plan + "</small></span>" +
          '<button type="button" class="btn lap-step__b" data-step="-1" data-j="' + i + '" aria-label="Kurangi ' + esc(j.n) + '">−</button>' +
          '<input type="text" inputmode="numeric" id="hd' + i + '" data-hadir="' + esc(j.n) + '" value="' + v + '" aria-label="Hadir ' + esc(j.n) + '">' +
          '<button type="button" class="btn lap-step__b" data-step="1" data-j="' + i + '" aria-label="Tambah ' + esc(j.n) + '">+</button></div>';
      }).join("");
    }
    function rowHtml(r, idx) {
      var it = BYWBS[r.wbs]; if (!it) { return ""; }
      var n = curN();
      return '<div class="lap-row" data-wbs="' + esc(it.wbs) + '">' +
        '<div class="lap-row__h"><strong>' + esc(it.wbs) + "</strong> " + uraian(it) + '<button type="button" class="btn btn--sm" data-del="' + idx + '" aria-label="Hapus baris ' + esc(it.wbs) + '">Hapus</button></div>' +
        '<p class="lap-row__i">Vol kontrak ' + fmt(it.vol, 2) + " " + esc(it.unit) + " · rencana hari ini " + fmt(rencanaHari(it, n), 2) + " · kum. kemarin " + fmt(kumLalu(it, n), 2) + "</p>" +
        '<div class="lap-row__g"><label>Terpasang (' + esc(it.unit) + ')<input type="text" inputmode="decimal" data-f="terpasang" value="' + esc(r.terpasang == null ? "" : r.terpasang) + '" placeholder="0"></label>' +
        '<label>Lokasi / as<input type="text" data-f="lokasi" value="' + esc(r.lokasi || "") + '"></label>' +
        '<label>No. foto<input type="text" data-f="foto" value="' + esc(r.foto || "") + '"></label></div>' +
        '<p class="lap-row__b" data-bobot>Bobot terealisasi: 0,00%</p></div>';
    }
    function buildRows(rows) { rowsBox.innerHTML = rows.map(rowHtml).join(""); live(); }
    function readRows() {
      var out = [];
      rowsBox.querySelectorAll(".lap-row").forEach(function (el) {
        out.push({ wbs: el.getAttribute("data-wbs"), terpasang: el.querySelector('[data-f="terpasang"]').value, lokasi: el.querySelector('[data-f="lokasi"]').value, foto: el.querySelector('[data-f="foto"]').value });
      });
      return out;
    }
    function defaultState(date) {
      return { date: date, cuaca: ["Cerah", "Berawan", "Hujan"], jam: ["08:00", "16:00", "7"], hadir: null,
        rows: LH4.map(function (x) { return { wbs: x.it.wbs, terpasang: "", lokasi: x.lok, foto: x.foto }; }),
        mat: { mr: "", nama: "", jml: "", kondisi: "Baik" }, alat: ["Concrete mixer", "Scaffolding"], kendala: "", tindakan: "", k3: { toolbox: "Ya", apdH: "", apdT: "", insiden: "0", uraian: "" } };
    }
    function readState() {
      var e = f.elements, hadir = {};
      tenagaBox.querySelectorAll("[data-hadir]").forEach(function (x) { hadir[x.getAttribute("data-hadir")] = num(x.value); });
      var alat = []; f.querySelectorAll('input[name="alat"]:checked').forEach(function (x) { alat.push(x.value); });
      return { date: e.tgl.value, cuaca: [e.cp.value, e.cs.value, e.cso.value], jam: [e.jm.value, e.js.value, e.je.value], hadir: hadir, rows: readRows(),
        mat: { mr: e.matmr.value, nama: e.matnama.value, jml: e.matjml.value, kondisi: e.matkond.value }, alat: alat, kendala: e.kendala.value, tindakan: e.tindakan.value,
        k3: { toolbox: e.toolbox.value, apdH: e.apdh.value, apdT: e.apdt.value, insiden: e.insiden.value, uraian: e.insidenu.value } };
    }
    function writeState(s) {
      var e = f.elements; e.tgl.value = s.date;
      e.cp.value = s.cuaca[0]; e.cs.value = s.cuaca[1]; e.cso.value = s.cuaca[2];
      e.jm.value = s.jam[0]; e.js.value = s.jam[1]; e.je.value = s.jam[2];
      buildTenaga(s.hadir); buildRows(s.rows);
      e.matmr.value = s.mat.mr; e.matnama.value = s.mat.nama; e.matjml.value = s.mat.jml; e.matkond.value = s.mat.kondisi;
      f.querySelectorAll('input[name="alat"]').forEach(function (x) { x.checked = s.alat.indexOf(x.value) >= 0; });
      e.kendala.value = s.kendala; e.tindakan.value = s.tindakan;
      e.toolbox.value = s.k3.toolbox; e.apdh.value = s.k3.apdH; e.apdt.value = s.k3.apdT; e.insiden.value = s.k3.insiden; e.insidenu.value = s.k3.uraian;
      head(); live();
    }
    function head() {
      var n = curN(), w = weekOf(n), el = $("lh-info"), iso = f.elements.tgl.value;
      if (!iso || n < 1 || n > 98) { el.innerHTML = badge("warn", "Tanggal di luar masa proyek") + " (30 Nov 2026 – 7 Mar 2027)"; return; }
      el.textContent = tglPanjang(iso) + " · hari ke-" + n + " dari 98 · minggu ke-" + w + " · No. LH-LEIS-" + pad(n, 3);
    }
    function modelFrom(s) {
      var n = dayNum(s.date || TODAY), rows = [];
      s.rows.forEach(function (r) {
        var it = BYWBS[r.wbs]; if (!it) { return; }
        rows.push({ it: it, rencana: rencanaHari(it, n), terpasang: num(r.terpasang), kumLalu: kumLalu(it, n), lokasi: r.lokasi, foto: r.foto });
      });
      var m = s.mat, k3 = s.k3;
      var hadir = {}; JENIS.forEach(function (j) { hadir[j.n] = s.hadir && s.hadir[j.n] != null ? s.hadir[j.n] : j.plan; });
      return { n: n, hadir: hadir, ketTenaga: {}, rows: rows,
        material: (m.nama || num(m.jml) > 0) ? [{ mr: m.mr || "—", nama: m.nama || "—", sat: "—", jml: num(m.jml), kondisi: m.kondisi, oleh: "Pelaksana lapangan" }] : [],
        alat: s.alat.map(function (a) { return { nama: a, jml: 1, kondisi: "Baik", jam: num(s.jam[2]) }; }),
        kendala: s.kendala ? [{ wbs: "—", uraian: esc(s.kendala), tindakan: esc(s.tindakan || "—"), ref: "—", putus: "—" }] : [],
        k3: { toolbox: k3.toolbox, apdH: num(k3.apdH), apdT: num(k3.apdT), insiden: num(k3.insiden), uraian: k3.uraian || (num(k3.insiden) ? "" : "Nihil") }, status: "Draf" };
    }
    function live() {
      var s = readState(), n = dayNum(s.date || TODAY), sum = 0;
      rowsBox.querySelectorAll(".lap-row").forEach(function (el, i) {
        var it = BYWBS[el.getAttribute("data-wbs")], v = num(el.querySelector('[data-f="terpasang"]').value), b = bobotReal(it, v);
        sum += b; el.querySelector("[data-bobot]").textContent = "Bobot terealisasi: " + pct(b);
      });
      var cum = projCumLalu(n) + sum, rc = planCumAt(n), dev = cum - rc;
      $("lh-live").innerHTML = "<strong>Hari ini</strong> " + pct(sum) + " · <strong>Kumulatif</strong> " + pct(cum) + " · <strong>Rencana kum.</strong> " + pct(rc) + " · <strong>Deviasi</strong> " + pct(dev) + " " + statusDev(dev);
    }
    function showPreview() {
      var s = readState(), m = modelFrom(s), n = m.n, box = $("lh-pratinjau");
      if (n < 1 || n > 98) { say("Tanggal di luar masa proyek.", "bad"); return; }
      var cuaca = "Pagi " + s.cuaca[0].toLowerCase() + " · Siang " + s.cuaca[1].toLowerCase() + " · Sore " + s.cuaca[2].toLowerCase();
      var jam = s.jam[0].replace(":", ".") + "–" + s.jam[1].replace(":", ".") + " (efektif " + (s.jam[2] || "—") + " jam)";
      box.innerHTML = '<div class="report-actions no-print"><button class="btn btn--primary" type="button" data-print-report="lh-draf">Unduh PDF</button> ' + badge("neutral", "Draf") + ' <span class="muted small">Pratinjau dari draf di perangkat ini</span></div>' +
        '<article class="report" id="lh-draf" data-report-title="LAPORAN HARIAN" data-report-no="LH-LEIS-' + pad(n, 3) + '" data-report-date="' + esc(s.date) + '" data-report-meta="' + esc(LH_META(n, cuaca, jam)) + '" data-report-sign="Dibuat oleh|Pelaksana Lapangan;Diperiksa oleh|Site Manager;Diketahui oleh|Head Konstruksi"><div>' + renderLH(m) + "</div></article>";
      if (window.DAReport) { window.DAReport.decorate(box); }
      box.hidden = false;
      var a = box.querySelector("article"); if (a && a.scrollIntoView) { a.scrollIntoView({ behavior: "smooth", block: "start" }); }
    }
    function save(show) {
      var s = readState(); s.saved = new Date().toISOString();
      if (!s.date) { say("Isi tanggal terlebih dahulu.", "bad"); return false; }
      var all = loadAll(); all[s.date] = s;
      if (!saveAll(all)) { say("Penyimpanan perangkat tidak tersedia; draf tidak tersimpan.", "bad"); return false; }
      say("Draf tersimpan di perangkat ini (" + tglPanjang(s.date) + "). Belum diajukan; status Draf.", "ok");
      if (show) { showPreview(); }
      return true;
    }

    f.addEventListener("submit", function (e) { e.preventDefault(); save(false); });
    $("lh-show").addEventListener("click", function () { save(true); });
    $("lh-clear").addEventListener("click", function () {
      var d = f.elements.tgl.value, all = loadAll(); delete all[d]; saveAll(all);
      writeState(defaultState(d || TODAY)); $("lh-pratinjau").hidden = true; $("lh-pratinjau").innerHTML = "";
      say("Draf tanggal ini dihapus dari perangkat.", "ok");
    });
    f.elements.tgl.addEventListener("change", function () {
      var d = f.elements.tgl.value, all = loadAll(); writeState(all[d] || defaultState(d));
    });
    f.addEventListener("input", function (e) { if (e.target.closest(".lap-row") || e.target.closest("#lh-tenaga")) { live(); } });
    f.addEventListener("click", function (e) {
      var b = e.target.closest("[data-step]");
      if (b) { var inp = $("hd" + b.getAttribute("data-j")); inp.value = Math.max(0, num(inp.value) + Number(b.getAttribute("data-step"))); live(); return; }
      var d = e.target.closest("[data-del]");
      if (d) { var rows = readRows(); rows.splice(Number(d.getAttribute("data-del")), 1); buildRows(rows); }
    });
    $("lh-add").addEventListener("click", function () {
      var v = addSel.value; if (!v) { say("Pilih kode WBS dahulu.", "bad"); return; }
      var rows = readRows();
      if (rows.some(function (r) { return r.wbs === v; })) { say("Kode " + v + " sudah ada di daftar.", "bad"); return; }
      rows.push({ wbs: v, terpasang: "", lokasi: "", foto: "" }); buildRows(rows); addSel.value = ""; msg.hidden = true;
    });

    var all = loadAll(), init = all[TODAY] || defaultState(TODAY);
    writeState(init);
    if (all[TODAY]) { say("Draf hari ini dimuat dari perangkat ini.", "ok"); }
    var online = $("lh-sync"); if (online) { online.textContent = all[TODAY] ? "Draf tersimpan di perangkat" : "Belum ada draf"; }
  }

  /* draf pada halaman Laporan Harian */
  function initDraftNote() {
    var el = $("lh-draf-note"); if (!el) { return; }
    var all = loadAll(), keys = Object.keys(all).sort();
    if (!keys.length) { el.innerHTML = "Belum ada draf LH di perangkat ini. Isi lewat <a href=\"../lapangan/\">form lapangan</a>."; return; }
    el.innerHTML = "Draf di perangkat ini: " + keys.map(function (k) { return esc(tglPanjang(k)) + " (LH-LEIS-" + pad(dayNum(k), 3) + ")"; }).join(", ") + ". Buka <a href=\"../lapangan/\">form lapangan</a> untuk melihatnya sebagai laporan berformat.";
  }

  function init() { renderAll(document); initForm(); initDraftNote(); if (window.DAReport) { window.DAReport.decorate(document); } }
  if (document.readyState === "loading") { document.addEventListener("DOMContentLoaded", init); } else { init(); }
  window.DALaporan = { renderAll: renderAll, dayNum: dayNum, planCumAt: planCumAt, items: ITEMS };
})();
