/* =========================================================
   D3 Perencanaan — render tabel dari window.DA_DATA (data/leis.js) di sisi klien.
   Halaman HTML hanya berisi kerangka; wadah: <div data-render="nama"></div>.
   Tanpa library/CDN. Angka berformat Indonesia.
   ========================================================= */
(function () {
  "use strict";
  var D = window.DA_DATA;
  if (!D) { return; }
  var P = D.project, TODAY = "2026-12-03";

  /* ---------- util ---------- */
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function nf(n, d) {
    if (n == null || n === "" || isNaN(n)) return "";
    d = d || 0;
    var neg = n < 0, s = Math.abs(n).toFixed(d), p = s.split(".");
    p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    if (neg && +s === 0) neg = false;
    return (neg ? "−" : "") + p.join(",");
  }
  function rp(n, d) { return "Rp " + nf(n, d); }
  function badge(k, t) { return '<span class="badge badge--' + k + '">' + esc(t) + "</span>"; }
  function $(s, r) { return (r || document).querySelector(s); }
  function $all(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function td(h, c, extra) { return "<td" + (c ? ' class="' + c + '"' : "") + (extra || "") + ">" + (h == null ? "" : h) + "</td>"; }
  var BLN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  function dShort(iso) { var p = iso.split("-"); return (+p[2]) + " " + BLN[+p[1] - 1]; }
  function dFull(iso) { var p = iso.split("-"); return (+p[2]) + " " + BLN[+p[1] - 1] + " " + p[0]; }
  function wkOf(iso) { return Math.floor((Date.parse(iso) - Date.parse(P.start)) / (7 * 864e5)) + 1; }
  function nm(it) { return String(it.name).replace(/^-\s*/, ""); }
  function client() { return P.client || "Klien LEIS"; }

  function terbilang(n) {
    var s = ["", "satu", "dua", "tiga", "empat", "lima", "enam", "tujuh", "delapan", "sembilan", "sepuluh", "sebelas"];
    function t(n) {
      n = Math.floor(n);
      if (n < 12) return s[n];
      if (n < 20) return t(n - 10) + " belas";
      if (n < 100) return t(Math.floor(n / 10)) + " puluh" + (n % 10 ? " " + t(n % 10) : "");
      if (n < 200) return "seratus" + (n > 100 ? " " + t(n - 100) : "");
      if (n < 1000) return t(Math.floor(n / 100)) + " ratus" + (n % 100 ? " " + t(n % 100) : "");
      if (n < 2000) return "seribu" + (n > 1000 ? " " + t(n - 1000) : "");
      if (n < 1e6) return t(Math.floor(n / 1000)) + " ribu" + (n % 1000 ? " " + t(n % 1000) : "");
      if (n < 1e9) return t(Math.floor(n / 1e6)) + " juta" + (n % 1e6 ? " " + t(n % 1e6) : "");
      return t(Math.floor(n / 1e9)) + " miliar" + (n % 1e9 ? " " + t(n % 1e9) : "");
    }
    return t(n);
  }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  /* tabel .rtable: headers[], colnos[] (opsional), body html, foot html, cls */
  function tbl(headers, colnos, body, foot, cls) {
    var th = "<tr>" + headers.map(function (h) { return "<th>" + h + "</th>"; }).join("") + "</tr>";
    var cn = colnos ? '<tr class="colno">' + colnos.map(function (h) { return "<th>" + h + "</th>"; }).join("") + "</tr>" : "";
    return '<div class="rtable-wrap"><table class="rtable ' + (cls || "") + '"><thead>' + th + cn + "</thead><tbody>" + body + "</tbody>" + (foot ? "<tfoot>" + foot + "</tfoot>" : "") + "</table></div>";
  }
  function nos(n) { var a = []; for (var i = 1; i <= n; i++) a.push("[" + i + "]"); return a; }
  function kv(rows) {
    return '<div class="rtable-wrap"><table class="rtable rtable--kv"><tbody>' + rows.map(function (r) { return "<tr><th>" + r[0] + "</th><td>" + r[1] + "</td></tr>"; }).join("") + "</tbody></table></div>";
  }
  function setHTML(name, html) { $all('[data-render="' + name + '"]').forEach(function (el) { el.innerHTML = html; }); }
  function has(name) { return !!$('[data-render="' + name + '"]'); }
  function store(key, val) {
    try { if (arguments.length > 1) { window.localStorage.setItem(key, JSON.stringify(val)); return true; } var r = window.localStorage.getItem(key); return r ? JSON.parse(r) : null; }
    catch (e) { return null; }
  }

  /* ---------- data turunan ---------- */
  var ITEMS = [];
  D.rab.forEach(function (s) { s.subs.forEach(function (sb) { sb.items.forEach(function (it) { ITEMS.push({ it: it, s: s, sb: sb }); }); }); });
  var TOTAL = P.total;

  function ahspInfo(code) {
    var a = code && D.ahsp[code];
    if (!a) return null;
    var g = a.groups || [], sum = function (i) { return ((g[i] && g[i].rows) || []).reduce(function (x, r) { return x + (r.amount || 0); }, 0); };
    return { a: a, u: sum(0), b: sum(1), e: sum(2), sub: a.subtotal || 0 };
  }

  function walk(h) {
    D.rab.forEach(function (s) {
      var ents = ITEMS.filter(function (e) { return e.s === s; });
      h.sec(s, ents);
      s.subs.forEach(function (sb) {
        var es = ents.filter(function (e) { return e.sb === sb; }), named = sb.no !== "-", g = null;
        if (named) h.sub(s, sb, es);
        es.forEach(function (e) {
          var gr = e.it.group || "";
          if (gr !== g) { g = gr; if (gr) h.group(gr); }
          h.item(e, !!gr);
        });
        if (named) h.subtot("Sub Jumlah " + s.no + "." + sb.no, es);
      });
      if (s.subs.length === 1 && s.subs[0].no === "-") h.subtot("Sub Jumlah " + s.no + ".", ents);
      else h.subtot("Jumlah " + s.no + ".", ents);
    });
  }
  function sumJml(es) { return es.reduce(function (x, e) { return x + e.it.jml; }, 0); }

  function filterBar(id, withSel, selHtml, ph) {
    return '<div class="filter-bar no-print"><label for="' + id + '-q" class="sr-only">Cari</label><input type="search" id="' + id + '-q" placeholder="' + ph + '">' +
      (withSel ? '<label for="' + id + '-s" class="sr-only">Saring</label><select id="' + id + '-s">' + selHtml + "</select>" : "") +
      '<span class="muted small" id="' + id + '-n"></span></div>';
  }
  function bindFilter(id, rowSel, test) {
    var q = $("#" + id + "-q"), s = $("#" + id + "-s"), n = $("#" + id + "-n");
    var rows = $all(rowSel);
    function run() {
      var qq = q.value.trim().toLowerCase(), sv = s ? s.value : "", on = qq || sv, c = 0, tot = 0;
      rows.forEach(function (tr) {
        var k = tr.getAttribute("data-k");
        if (k === "item") { tot++; }
        if (!on) { tr.hidden = false; return; }
        if (k !== "item") { tr.hidden = true; return; }
        var ok = test(tr, qq, sv); tr.hidden = !ok; if (ok) c++;
      });
      n.textContent = on ? c + " dari " + tot + " item cocok. Saringan ikut tercetak." : "";
    }
    q.addEventListener("input", run);
    if (s) s.addEventListener("change", run);
  }

  /* =====================================================
     KONTRAK (KTR)
     ===================================================== */
  function renderKontrak() {
    var BAC = P.totalRounded, cum = D.kurvaS;
    function firstWk(th) { for (var i = 0; i < cum.length; i++) if (cum[i].cum >= th) return cum[i]; return null; }
    var w6 = firstWk(35), w8 = firstWk(70);
    var last = D.weeks[D.weeks.length - 1];
    var bast = new Date(Date.parse(last.end) + 90 * 864e5), bi = bast.toISOString().slice(0, 10);
    var A = kv([
      ["Pemberi tugas", esc(client()) + " " + badge("warn", "Asumsi — konfirmasi Head Finance")],
      ["Penyedia", "doing architecture (Design &amp; Build)"],
      ["Pekerjaan", esc(P.name) + " — lingkup " + esc(P.scope)],
      ["Lokasi", esc(P.location)],
      ["Luas", nf(P.area, 2) + " m²"],
      ["Nilai sebelum pembulatan", rp(TOTAL, 2)],
      ["Nilai kontrak", "<strong>" + rp(BAC) + "</strong> (dibulatkan)"],
      ["Terbilang", "<em>" + cap(terbilang(BAC)) + " rupiah</em>"],
      ["PPN", "Tidak tercantum di BoQ — konfirmasi " + badge("warn", "Asumsi — konfirmasi Head Finance")],
      ["Tanggal mulai", dFull(P.start) + " (Senin, minggu ke-1)"],
      ["Selesai fisik rencana", dFull(D.weeks[10].end) + " (W11, Kurva S 100%)"],
      ["Serah terima / BAST-1", "W" + last.w + ", s.d. " + dFull(last.end)],
      ["Masa pemeliharaan", "90 hari " + badge("warn", "Asumsi — konfirmasi Head Finance")],
      ["Dasar harga", esc(P.ahspBasis) + ' <span class="muted">(UPAH merujuk SE Kab. Bogor padahal lokasi Sukabumi — mohon konfirmasi)</span>']
    ]);
    var terms = [
      ["I Uang muka", "Tanda tangan kontrak", 30, "W0 (sebelum " + dShort(P.start) + ")", "KTR-LEIS-01"],
      ["II", "Progres fisik ≥ 35%", 20, "W" + w6.w + " (kum. " + nf(w6.cum, 2) + "%)", "BAKP di OPN"],
      ["III", "Progres fisik ≥ 70%", 20, "W" + w8.w + " (kum. " + nf(w8.cum, 2) + "%)", "BAKP di OPN"],
      ["IV", "Progres 100% + BAST-1", 25, "W" + last.w, "BA-LEIS-ST1-01"],
      ["V Retensi", "Akhir masa pemeliharaan + BAST-2", 5, "±" + dFull(bi), "BA-LEIS-ST2-01"]
    ];
    var sp = 0, sn = 0;
    var body = terms.map(function (t) {
      var v = Math.round(BAC * t[2] / 100); sp += t[2]; sn += v;
      return "<tr>" + td(esc(t[0]), "") + td(esc(t[1])) + td(t[2], "num") + td(nf(v), "num") + td(esc(t[3]), "ctr") + td(esc(t[4]), "ctr") + td(badge("warn", "Asumsi"), "ctr") + "</tr>";
    }).join("");
    var B = '<p class="report__note no-print-hide">' + badge("warn", "Asumsi — konfirmasi Head Finance") + " Skema termin 30/20/20/25/5 % mengikuti tampilan D6 Finance; Excel BoQ tidak memuat data kontrak.</p>" +
      tbl(["Termin", "Syarat", "%", "Nilai (Rp)", "Rencana minggu", "Dokumen dasar", "Status"],
        ["[1]", "[2]", "[3]", "[4] = [3] × nilai kontrak", "[5]", "[6]", "[7]"], body,
        "<tr>" + td("TOTAL", "", ' colspan="2"') + td(sp, "num") + td(nf(sn), "num") + td("", "", ' colspan="3"') + "</tr>");
    var pasal = [
      ["Para pihak", "Identitas pemberi tugas &amp; penyedia, wakil yang berwenang", "KTR — A"],
      ["Lingkup pekerjaan", "Struktur, Arsitektur, MEP, Interior sesuai RAB-LEIS &amp; gambar kerja", "RAB, GBR"],
      ["Nilai kontrak &amp; cara pembayaran", "Nilai bulat " + rp(BAC) + ", lima termin", "KTR — B"],
      ["Jangka waktu", "14 minggu kalender, " + dShort(P.start) + " 2026 – " + dFull(last.end) + " (fisik selesai W11 menurut Kurva S; W12–W14 cadangan &amp; serah terima)", "JDW-LEIS"],
      ["Perubahan pekerjaan (CCO)", "Tambah/kurang disetujui tertulis sebelum dikerjakan; RAB direvisi (-R1)", "CCO"],
      ["Keterlambatan &amp; denda", "Besaran denda per hari keterlambatan", "—"],
      ["Jaminan &amp; retensi", "Retensi 5% sampai akhir masa pemeliharaan", "KTR — B"],
      ["K3 &amp; mutu", "Wajib mengikuti RKK dan RMPK", "RKK, RMPK, RPB"],
      ["Serah terima &amp; pemeliharaan", "BAST-1 setelah punch list; pemeliharaan 90 hari; BAST-2", "BA"],
      ["Keadaan kahar", "Definisi &amp; prosedur pemberitahuan", "—"],
      ["Penyelesaian perselisihan", "Musyawarah, lalu mekanisme yang disepakati", "—"]
    ];
    var pb = pasal.map(function (r, i) {
      return "<tr>" + td(i + 1, "ctr") + td(r[0]) + td(r[1]) + td(esc(r[2]), "ctr") + td(badge("neutral", "Kerangka — isi menunggu draf legal"), "ctr") + "</tr>";
    }).join("");
    var C = tbl(["No", "Pasal", "Pokok yang diatur", "Acuan", "Status"], nos(5), pb);
    setHTML("ktr", "<h3>A. Ringkasan</h3>" + A + "<h3>B. Termin pembayaran</h3>" + B + "<h3>C. Pasal-pasal kunci (kerangka)</h3>" + C);
  }

  /* =====================================================
     RAB
     ===================================================== */
  function renderRab() {
    var recap = D.rab.map(function (s) {
      return "<tr>" + td(s.no, "ctr") + td(esc(s.name)) + td(nf(s.total), "num") + td(nf(s.total / TOTAL * 100, 3) + "%", "num") + "</tr>";
    }).join("");
    var tb = nf(TOTAL, 2);
    var rekap = tbl(["No", "Uraian pekerjaan", "Jumlah (Rp)", "Bobot %"], ["[1]", "[2]", "[3]", "[4] = [3] ÷ Σ[3]"], recap,
      "<tr>" + td("TOTAL JUMLAH", "", ' colspan="2"') + td(tb, "num") + td("100,000%", "num") + "</tr>" +
      "<tr>" + td("PEMBULATAN", "", ' colspan="2"') + td(nf(P.totalRounded), "num") + td("", "") + "</tr>" +
      "<tr>" + td("Terbilang: <em>" + cap(terbilang(P.totalRounded)) + " rupiah</em>", "", ' colspan="4"') + "</tr>");

    var rows = [];
    function R(cls, cells, k, extra) { rows.push("<tr" + (cls ? ' class="' + cls + '"' : "") + ' data-k="' + k + '"' + (extra || "") + ">" + cells.join("") + "</tr>"); }
    var blank = function (n) { var a = []; for (var i = 0; i < n; i++) a.push(td("")); return a; };
    walk({
      sec: function (s) { R("sec", [td(s.no, "ctr"), td(""), td(esc(s.name)), td(""), td(""), td(""), td(""), td(""), td(nf(s.total), "num"), td(nf(s.total / TOTAL * 100, 3), "num"), td("")], "sec"); },
      sub: function (s, sb) { R("sub", [td(sb.no, "ctr"), td(""), td(esc(sb.name)), td(""), td(""), td(""), td(""), td(""), td(""), td(""), td("")], "sub"); },
      group: function (g) { R("sub", [td(""), td(""), td(esc(g), "ind1"), td(""), td(""), td(""), td(""), td(""), td(""), td(""), td("")], "grp"); },
      item: function (e, g) {
        var it = e.it, q = (it.wbs + " " + nm(it) + " " + (it.group || "") + " " + (it.ahsp || "")).toLowerCase();
        R("", [td(it.wbs, "ctr"), td(esc(nm(it)), g ? "ind2" : "ind1"), td(esc(it.spec || "")), td(esc(it.unit), "ctr"), td(nf(it.vol, 2), "num"),
          td(it.hsMaterial ? nf(it.hsMaterial) : "", "num"), td(it.hsJasa ? nf(it.hsJasa) : "", "num"), td(nf(it.hs), "num"), td(nf(it.jml), "num"),
          td(nf(it.jml / TOTAL * 100, 3), "num"), td(esc(it.ahsp || ""), "ctr")], "item", ' data-q="' + esc(q) + '" data-sec="' + e.s.no + '"');
      },
      subtot: function (label, es) { R("subtot", [td(esc(label), "", ' colspan="8"'), td(nf(sumJml(es)), "num"), td(nf(sumJml(es) / TOTAL * 100, 3), "num"), td("")], "tot"); }
    });
    var hs = ["Kode WBS", "Uraian pekerjaan", "Spesifikasi teknis", "Sat", "Vol", "HS material (Rp)", "HS jasa (Rp)", "Harga satuan (Rp)", "Jumlah harga (Rp)", "Bobot %", "Kode AHSP"];
    var detail = tbl(hs, ["[1]", "[2]", "[3]", "[4]", "[5]", "[6]", "[7]", "[8] = [6]+[7]", "[9] = [5]×[8]", "[10] = [9]÷Σ[9]", "[11]"], rows.join(""),
      "<tr>" + td("TOTAL JUMLAH", "", ' colspan="8"') + td(tb, "num") + td("100,000", "num") + td("") + "</tr>" +
      "<tr>" + td("PEMBULATAN", "", ' colspan="8"') + td(nf(P.totalRounded), "num") + td("", "", ' colspan="2"') + "</tr>" +
      "<tr>" + td("Terbilang: <em>" + cap(terbilang(P.totalRounded)) + " rupiah</em>", "", ' colspan="11"') + "</tr>", "rtable--wide");
    var opts = '<option value="">Semua seksi</option>' + D.rab.map(function (s) { return '<option value="' + s.no + '">' + s.no + ". " + esc(s.name) + "</option>"; }).join("");
    setHTML("rab", "<h3>A. Rekapitulasi</h3>" + rekap + '<h3 class="pb-before">B. Rincian bill of quantity</h3>' + filterBar("rab", true, opts, "Cari kode WBS, uraian, atau kode AHSP…") + detail +
      '<p class="report__note">Kolom HS RAPL, Jumlah RAPL, dan Margin sengaja tidak ditampilkan (milik RAP, dokumen internal). Kolom spesifikasi teknis belum terisi di BoQ sumber.</p>');
    bindFilter("rab", '[data-render="rab"] tbody tr', function (tr, q, sv) { return (!q || tr.getAttribute("data-q").indexOf(q) >= 0) && (!sv || tr.getAttribute("data-sec") === sv); });
  }

  /* =====================================================
     RAP
     ===================================================== */
  function rapOf(e) {
    var it = e.it, ai = ahspInfo(it.ahsp), ok = !!(ai && ai.sub > 0);
    var rapl = it.jmlRAP != null ? it.jmlRAP : it.vol * (it.hsRAP || 0);
    var o = { ok: ok, ai: ai, rab: it.jml, rapl: rapl, mar: it.jml - rapl, acu: ok ? it.vol * ai.sub : 0 };
    o.mp = it.jml ? o.mar / it.jml : 0;
    o.dv = ok ? ((it.hsRAP || 0) - ai.sub) / ai.sub * 100 : null;
    o.st = !ok ? "none" : o.mar < 0 ? "bad" : Math.abs(o.dv) <= 10 ? "ok" : "diff";
    return o;
  }
  function renderRap() {
    var rows = [];
    function R(cls, cells, k, extra) { rows.push("<tr" + (cls ? ' class="' + cls + '"' : "") + ' data-k="' + k + '"' + (extra || "") + ">" + cells.join("") + "</tr>"); }
    function agg(es) {
      var a = { rab: 0, rapl: 0, okRapl: 0, acu: 0, n: 0 };
      es.forEach(function (e) { var r = rapOf(e); a.rab += r.rab; a.rapl += r.rapl; if (r.ok) { a.okRapl += r.rapl; a.acu += r.acu; } else a.n++; });
      return a;
    }
    function aggCells(a) {
      var mar = a.rab - a.rapl;
      return [td(nf(a.rab), "num"), td(""), td(""), td(""), td(""), td(""), td(nf(a.rapl), "num"), td(nf(mar), "num"), td(a.rab ? nf(mar / a.rab * 100, 1) + "%" : "", "num"),
        td(a.acu ? "Σ " + nf(a.acu) : "", "num"), td(a.acu ? nf((a.okRapl - a.acu) / a.acu * 100, 1) + "%" : "", "num"), td(a.n ? badge("warn", a.n + " AHSP belum lengkap") : "", "ctr")];
    }
    function b(n) { var r = []; for (var i = 0; i < n; i++) r.push(td("")); return r; }
    var STN = { bad: ["bad", "Rugi"], diff: ["warn", "Beda dari acuan"], ok: ["info", "Dekat acuan"], none: ["warn", "AHSP belum lengkap"] };
    walk({
      sec: function (s, es) { R("sec", [td(s.no, "ctr"), td(esc(s.name)), td(""), td(""), td("")].concat(aggCells(agg(es))), "sec"); },
      sub: function (s, sb, es) { R("sub", [td(sb.no, "ctr"), td(esc(sb.name)), td(""), td(""), td("")].concat(aggCells(agg(es))), "sub"); },
      group: function (g) { R("sub", [td(""), td(esc(g), "ind1")].concat(b(14)), "grp"); },
      item: function (e, g) {
        var it = e.it, r = rapOf(e), s = STN[r.st], ai = r.ai;
        var q = (it.wbs + " " + nm(it) + " " + (it.ahsp || "")).toLowerCase();
        R("", [td(it.wbs, "ctr"), td(esc(nm(it)), g ? "ind2" : "ind1"), td(esc(it.unit), "ctr"), td(nf(it.vol, 2), "num"), td(nf(it.hs), "num"), td(nf(it.jml), "num"), td(esc(it.ahsp || "—"), "ctr"),
          td(it.hsMaterial ? nf(it.hsMaterial) : "", "num"), td(it.hsJasa ? nf(it.hsJasa) : "", "num"), td(nf(it.hsRAP), "num"), td(nf(r.rapl), "num"),
          td(nf(r.mar), "num"), td(nf(r.mp * 100, 1) + "%", "num"), td(r.ok ? nf(ai.sub) : "—", "num"), td(r.ok ? nf(r.dv, 1) + "%" : "—", "num"), td(badge(s[0], s[1]), "ctr")],
          "item", ' data-q="' + esc(q) + '" data-st="' + r.st + '"');
      },
      subtot: function (label, es) { R("subtot", [td(esc(label), "", ' colspan="5"')].concat(aggCells(agg(es))), "tot"); }
    });
    var all = agg(ITEMS), mar = all.rab - all.rapl;
    var hdr = ["Kode WBS", "Uraian", "Sat", "Vol", "HS RAB (Rp)", "Jumlah RAB (Rp)", "Kode AHSP", "HS material RAPL", "HS jasa RAPL", "HS RAPL", "Jumlah RAPL (Rp)", "Margin (RAB − RAPL)", "Margin %", "Acuan AHSP (SE), HS", "Selisih vs acuan %", "Status"];
    var no = ["[1]", "[2]", "[3]", "[4]", "[5]", "[6]", "[7]", "[8]", "[9]", "[10] = [8]+[9]", "[11] = [4]×[10]", "[12] = [6]−[11]", "[13] = [12]÷[6]", "[14]", "[15] = ([10]−[14])÷[14]", "[16]"];
    var main = tbl(hdr, no, rows.join(""), "", "rtable--w15");
    var opts = '<option value="">Semua status</option><option value="none">AHSP belum lengkap</option><option value="diff">Beda dari acuan</option><option value="ok">Dekat acuan</option><option value="bad">Rugi</option>';
    var devAll = all.acu ? (all.okRapl - all.acu) / all.acu * 100 : 0;
    var sumTbl = kv([
      ["Σ Jumlah RAB", rp(all.rab)],
      ["Σ Jumlah RAPL (biaya pelaksanaan: HS material + HS jasa)", rp(all.rapl)],
      ["Margin kotor (RAB − RAPL)", "<strong>" + rp(mar) + "</strong> (" + nf(all.rab ? mar / all.rab * 100 : 0, 1) + "%) " + badge("info", "Margin belum diisi di BoQ (kolom U = 0)")],
      ["Acuan AHSP (SE) untuk item AHSP lengkap", rp(all.acu) + " vs RAPL item yang sama " + rp(all.okRapl) + " (selisih " + nf(devAll, 1) + "%) " + badge("info", "Acuan, bukan biaya proyek")],
      ["Item AHSP belum lengkap", all.n + " item " + badge("warn", "Tanpa acuan AHSP")],
      ["Overhead proyek (input Head Finance)", '<span class="no-print"><input type="number" id="rap-oh" min="0" step="1000" value="0" aria-label="Overhead proyek (Rp)"> </span><span id="rap-oh-v">Rp 0</span>'],
      ["Margin bersih (perkiraan)", '<strong id="rap-net">' + rp(mar) + "</strong>"]
    ]);
    setHTML("rap", '<p class="report__note"><strong>RAHASIA INTERNAL — tidak untuk klien.</strong> Biaya pelaksanaan = kolom RAPL BoQ (HS material + HS jasa = HS RAPL; Jumlah RAPL = Vol × HS RAPL). Margin belum diisi di BoQ (kolom U = 0), sehingga RAPL sama dengan RAB. Kolom “Acuan AHSP (SE)” hanyalah pembanding netral dari analisa harga satuan (' + esc(P.ahspBasis) + '), bukan biaya proyek.</p>' +
      filterBar("rap", true, opts, "Cari kode WBS, uraian, atau kode AHSP…") + main +
      '<h3>Ringkasan</h3>' + sumTbl +
      '<p class="report__note">Status: “Dekat acuan” bila HS RAPL dalam ±10% acuan AHSP; “Beda dari acuan” bila lebih jauh (perlu ditinjau, bukan kerugian); “AHSP belum lengkap” bila analisa belum berisi koefisien; “Rugi” hanya bila margin RAB − RAPL &lt; 0. Margin & selisih di baris seksi/sub: acuan hanya menghitung item dengan AHSP lengkap.</p>');
    bindFilter("rap", '[data-render="rap"] tbody tr', function (tr, q, sv) { return (!q || tr.getAttribute("data-q").indexOf(q) >= 0) && (!sv || tr.getAttribute("data-st") === sv); });
    var oh = $("#rap-oh");
    if (oh) oh.addEventListener("input", function () { var v = Math.max(0, +oh.value || 0); $("#rap-oh-v").textContent = rp(v); $("#rap-net").textContent = rp(mar - v); });
  }

  /* =====================================================
     AHSP
     ===================================================== */
  function codeKey(c) { return c.split(".").map(function (x) { return ("000" + x).slice(-3); }).join("."); }
  function renderAhsp() {
    var used = {};
    ITEMS.forEach(function (e) { var c = e.it.ahsp; if (c) (used[c] = used[c] || []).push(e.it); });
    var codes = Object.keys(used).sort(function (a, b) { return codeKey(a) < codeKey(b) ? -1 : 1; });
    var body = codes.map(function (c) {
      var a = D.ahsp[c], empty = !a || !a.subtotal;
      return '<tr data-k="item" data-code="' + c + '" data-q="' + esc((c + " " + (a ? a.name : "")).toLowerCase()) + '">' + td(esc(c), "ctr") + td(a ? esc(a.name) : "(tidak ada di DHSP)") + td(a ? esc(a.unit) : "", "ctr") +
        td(a ? nf(a.subtotal) : "", "num") + td(a ? nf(a.ohPct) + "%" : "", "num") + td(a ? nf(a.total) : "", "num") + td(used[c].length, "ctr") +
        td(empty ? badge("warn", "Belum berisi koefisien") : badge("ok", "Lengkap"), "ctr") + '<td class="no-print"><button type="button" class="btn btn--sm" data-pick="' + c + '">Lihat</button></td></tr>';
    }).join("");
    var nEmpty = codes.filter(function (c) { return !D.ahsp[c] || !D.ahsp[c].subtotal; }).length;
    var list = tbl(["Kode", "Uraian pekerjaan", "Sat", "Biaya langsung (Rp)", "Overhead", "HSP (Rp)", "Dipakai (item)", "Status", ""],
      ["[1]", "[2]", "[3]", "[4]", "[5]", "[6] = [4]+overhead", "[7]", "[8]", ""], body, "", "rtable--wide");
    setHTML("ahsp-list", '<p class="report__note">Dasar harga satuan: ' + esc(P.ahspBasis) + ". " + codes.length + " kode dipakai di RAB; " + nEmpty + ' belum berisi koefisien. Catatan: UPAH merujuk SE Kab. Bogor padahal lokasi Sukabumi — konfirmasi.</p>' +
      filterBar("ahsp", false, "", "Cari kode atau uraian AHSP…") + list);
    bindFilter("ahsp", '[data-render="ahsp-list"] tbody tr', function (tr, q) { return tr.getAttribute("data-q").indexOf(q) >= 0; });
    function show(c) {
      var a = D.ahsp[c], el = $('[data-render="ahsp-detail"]');
      if (!a) { el.innerHTML = "<p>Kode tidak ditemukan.</p>"; return; }
      $all("[data-code]").forEach(function (tr) { tr.classList.toggle("is-sel", tr.getAttribute("data-code") === c); });
      var rows = [], L = ["A", "B", "C"], T = ["TENAGA KERJA", "BAHAN", "PERALATAN"], tot = 0;
      (a.groups || []).forEach(function (g, gi) {
        var sub = 0;
        rows.push('<tr class="sec">' + td(L[gi], "ctr") + td("<strong>" + (T[gi] || esc(g.name)) + "</strong>", "", ' colspan="6"') + "</tr>");
        if (!g.rows.length) rows.push("<tr>" + td("") + td('<span class="muted">(belum ada komponen)</span>', "", ' colspan="6"') + "</tr>");
        g.rows.forEach(function (r, i) { sub += r.amount || 0; rows.push("<tr>" + td(i + 1, "ctr") + td(esc(r.name)) + td(esc(r.code), "ctr") + td(esc(r.unit), "ctr") + td(nf(r.koef, 4), "num") + td(nf(r.price), "num") + td(nf(r.amount), "num") + "</tr>"); });
        rows.push('<tr class="subtot">' + td("JUMLAH HARGA " + (T[gi] || esc(g.name)), "", ' colspan="6"') + td(nf(sub), "num") + "</tr>");
        tot += sub;
      });
      var foot = "<tr>" + td("D &nbsp; JUMLAH (A+B+C)", "", ' colspan="6"') + td(nf(a.subtotal), "num") + "</tr>" +
        "<tr>" + td("E &nbsp; BIAYA UMUM &amp; KEUNTUNGAN (" + nf(a.ohPct) + "%)", "", ' colspan="6"') + td(nf(a.ohAmount), "num") + "</tr>" +
        "<tr>" + td("F &nbsp; HARGA SATUAN PEKERJAAN (D+E) per " + esc(a.unit), "", ' colspan="6"') + td(nf(a.total), "num") + "</tr>";
      var users = used[c] || [];
      el.innerHTML = "<h3>B. Analisa " + esc(c) + "</h3>" +
        kv([["Kode AHSP", "<strong>" + esc(c) + "</strong>"], ["Uraian", esc(a.name)], ["Satuan", esc(a.unit)], ["Sumber", esc(P.ahspBasis)],
          ["Dipakai oleh", users.length ? users.slice(0, 12).map(function (x) { return esc(x.wbs); }).join(", ") + (users.length > 12 ? ", … (+" + (users.length - 12) + ")" : "") : "—"]]) +
        (a.subtotal ? "" : '<p>' + badge("warn", "Belum berisi koefisien") + " Analisa ini belum terisi di Excel; item pemakainya tampil “AHSP belum lengkap” di RAP.</p>") +
        tbl(["No", "Uraian", "Kode komponen", "Sat", "Koefisien", "Harga satuan (Rp)", "Jumlah (Rp)"], ["[1]", "[2]", "[3]", "[4]", "[5]", "[6]", "[7] = [5]×[6]"], rows.join(""), foot) +
        '<p class="report__note">Kolom [3] mengacu ke sheet UPAH / BAHAN / SEWA.</p>';
      try { history.replaceState(null, "", "#" + c); } catch (e) { /* abaikan */ }
    }
    $all("[data-pick]").forEach(function (b) { b.addEventListener("click", function () { show(b.getAttribute("data-pick")); $('[data-render="ahsp-detail"]').scrollIntoView({ behavior: "smooth", block: "start" }); }); });
    var h = decodeURIComponent((location.hash || "").slice(1));
    show(h && D.ahsp[h] ? h : (codes.indexOf("1.3.1") >= 0 ? "1.3.1" : codes[0]));
  }

  /* =====================================================
     JADWAL
     ===================================================== */
  function secWeekly() {
    var res = {};
    D.rab.forEach(function (s) { res[s.no] = new Array(14).fill(0); });
    ITEMS.forEach(function (e) {
      var sp = e.it.plan.reduce(function (a, b) { return a + b; }, 0);
      if (!sp) return;
      for (var w = 0; w < 14; w++) res[e.s.no][w] += e.it.plan[w] / sp * e.it.jml / TOTAL * 100;
    });
    return res;
  }
  function sCurve() {
    var K = {}; D.kurvaS.forEach(function (k) { K[k.w] = k; });
    var plan = [], cum = [], c = 0;
    for (var w = 1; w <= 14; w++) { var k = K[w]; plan.push(k ? k.plan : 0); c = k ? k.cum : c; cum.push(c); }
    var W = 900, H = 340, L = 48, R = 16, T = 22, B = 46, iw = W - L - R, ih = H - T - B, bw = iw / 14;
    var X = function (i) { return L + bw * i + bw / 2; }, Y = function (v) { return T + ih * (1 - v / 100); };
    var s = '<svg class="sc-svg" viewBox="0 0 ' + W + " " + H + '" role="img" aria-labelledby="sc-t sc-d" xmlns="http://www.w3.org/2000/svg"><title id="sc-t">Kurva S rencana</title><desc id="sc-d">Batang: bobot rencana per minggu. Garis: kumulatif rencana mencapai 100 persen di minggu ke-11. Titik realisasi contoh s.d. hari ke-4 sebesar 3,11 persen.</desc>';
    [0, 25, 50, 75, 100].forEach(function (v) { s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v) + '" y2="' + Y(v) + '" stroke="#bbb" stroke-width="1"/><text x="' + (L - 6) + '" y="' + (Y(v) + 4) + '" font-size="11" text-anchor="end">' + v + "%</text>"; });
    plan.forEach(function (v, i) {
      var h = ih * v / 100;
      if (v > 0) s += '<rect x="' + (X(i) - bw * 0.3) + '" y="' + (Y(0) - h) + '" width="' + bw * 0.6 + '" height="' + h + '" fill="#bdbdbd" stroke="#555"/><text x="' + X(i) + '" y="' + (Y(0) - h - 3) + '" font-size="10" text-anchor="middle">' + nf(v, 1) + "</text>";
      s += '<text x="' + X(i) + '" y="' + (H - 26) + '" font-size="11" text-anchor="middle">W' + (i + 1) + '</text><text x="' + X(i) + '" y="' + (H - 12) + '" font-size="9" text-anchor="middle" fill="#555">' + dShort(D.weeks[i].start) + "</text>";
    });
    s += '<polyline fill="none" stroke="#111" stroke-width="2.5" points="' + cum.map(function (v, i) { return X(i) + "," + Y(v); }).join(" ") + '"/>';
    cum.forEach(function (v, i) { s += '<circle cx="' + X(i) + '" cy="' + Y(v) + '" r="3.5" fill="#111"/>'; if (i < 11 && (i % 2 === 0 || i === 10)) s += '<text x="' + (X(i) - 4) + '" y="' + (Y(v) - 8) + '" font-size="10" text-anchor="end">' + nf(v, 1) + "</text>"; });
    s += '<rect x="' + (X(0) - 7) + '" y="' + (Y(3.11) - 7) + '" width="14" height="14" fill="#fff" stroke="#111" stroke-width="2" transform="rotate(45 ' + X(0) + " " + Y(3.11) + ')"/><text x="' + (X(0) + 14) + '" y="' + (Y(3.11) + 16) + '" font-size="11" font-weight="700">Realisasi (contoh) s.d. hari ke-4: 3,11%</text>';
    s += '<line x1="' + X(0) + '" x2="' + X(0) + '" y1="' + T + '" y2="' + Y(0) + '" stroke="#111" stroke-dasharray="3 3"/><text x="' + (X(0) + 4) + '" y="' + (T + 10) + '" font-size="10">Hari ini (hari ke-4)</text>';
    s += "</svg>";
    return { svg: s, plan: plan, cum: cum };
  }
  function renderJadwal() {
    var sc = sCurve(), sw = secWeekly();
    var legend = '<p class="report__note"><span class="lg lg-bar"></span> Bobot rencana per minggu &nbsp; <span class="lg lg-line"></span> Kumulatif rencana &nbsp; <span class="lg lg-dia"></span> Realisasi <strong>(contoh)</strong> — bukan data lapangan. Kurva S Excel berakhir di W11; W12–W14 adalah cadangan, penyelesaian &amp; serah terima.</p>';
    var heads = ["No", "Uraian pekerjaan", "Bobot %"], cols = ["[1]", "[2]", "[3]"];
    for (var w = 1; w <= 14; w++) { heads.push("W" + w); cols.push("[" + (w + 3) + "]"); }
    heads.push("Total"); cols.push("[18]");
    var body = D.rab.map(function (s) {
      var tot = sw[s.no].reduce(function (a, b) { return a + b; }, 0);
      return "<tr>" + td(s.no, "ctr") + td(esc(s.name)) + td(nf(s.total / TOTAL * 100, 3), "num") + sw[s.no].map(function (v) { return td(v > 0.0005 ? nf(v, 3) : "", "num"); }).join("") + td(nf(tot, 3), "num") + "</tr>";
    }).join("");
    function row(label, arr, dec, bold) { return "<tr>" + td(label, "", ' colspan="3"') + arr.map(function (v) { return td(v == null ? "" : nf(v, dec), "num"); }).join("") + td("", "") + "</tr>"; }
    var real = [3.11], dev = [];
    for (var i = 0; i < 14; i++) dev.push(i === 0 ? 3.11 - sc.cum[0] : null);
    var realArr = [3.11].concat(new Array(13).fill(null));
    var foot = row("RENCANA per minggu (%)", sc.plan, 2) + row("KUMULATIF RENCANA (%)", sc.cum, 2) + row("REALISASI per minggu (%) — contoh", realArr, 2) + row("KUMULATIF REALISASI (%) — contoh", realArr, 2) + row("DEVIASI = kum. realisasi − kum. rencana (poin %)", dev, 2);
    var tabel = tbl(heads, cols, body, foot, "rtable--wide");
    setHTML("kurvas", "<h3>A. Kurva S</h3>" + '<div class="sc-wrap">' + sc.svg + "</div>" + legend + "<h3>Bobot per minggu per seksi</h3>" + tabel +
      '<p class="report__note">Baris seksi dihitung dari bobot per item (3 desimal) sehingga dapat berbeda ≤ 0,02 poin dari baris rencana Excel (2 desimal). Lima item senilai Rp96.212 belum memiliki bobot mingguan di BoQ.</p>');

    // Gantt
    var gh = ["Uraian pekerjaan", "Bobot %", "Mulai", "Selesai", "Dur. (mgg)"], gc = ["[1]", "[2]", "[3]", "[4]", "[5]"];
    for (w = 1; w <= 14; w++) { gh.push('<span title="' + dShort(D.weeks[w - 1].start) + '–' + dShort(D.weeks[w - 1].end) + '">W' + w + "</span>"); gc.push("[" + (w + 5) + "]"); }
    var rows = D.schedule.map(function (r) {
      var a = wkOf(r.start), b = wkOf(r.end), cls = r.level === "sec" ? "sec" : "";
      var ind = r.level === "item" ? "ind2" : r.level === "group" ? "ind1" : "";
      var cells = td(esc(nm(r)), ind) + td(nf(r.bobot, 2), "num") + td(dShort(r.start), "ctr") + td(dShort(r.end), "ctr") + td(r.durWeeks, "ctr");
      for (var k = 1; k <= 14; k++) cells += (k >= a && k <= b) ? '<td class="gx gx-' + r.level + '" title="W' + k + '"></td>' : '<td class="gx"></td>';
      return '<tr class="' + cls + '" data-k="' + r.level + '">' + cells + "</tr>";
    }).join("");
    var gt = tbl(gh, gc, rows, "", "rtable--gantt");
    var f = '<div class="filter-bar no-print"><label for="gt-s" class="sr-only">Tingkat</label><select id="gt-s"><option value="all">Semua baris</option><option value="grp">Seksi + grup</option><option value="sec">Seksi saja</option></select></div>';
    setHTML("gantt", "<h3>B. Jadwal pelaksanaan mingguan</h3>" + f + gt + '<p class="report__note">Blok gelap = seksi, abu tua = grup, abu muda = item. Minggu berjalan: W1 (hari ke-4). Bobot dari BoQ (item) dalam persen.</p>');
    var gs = $("#gt-s");
    if (gs) {
      gs.addEventListener("change", function () {
        $all('[data-render="gantt"] tbody tr').forEach(function (tr) {
          var k = tr.getAttribute("data-k");
          tr.hidden = (gs.value === "sec" && k !== "sec") || (gs.value === "grp" && k === "item");
        });
      });
      $all('[data-render="gantt"] thead tr:first-child th').forEach(function (th) { if (th.textContent === "W1") th.classList.add("now"); });
    }
  }

  /* =====================================================
     PENGAWASAN (RPB + lampiran CEK)
     ===================================================== */
  function cekBadge(st) { return badge(st === "Sesuai" || st === "Diperbaiki" ? "ok" : st === "Perlu konfirmasi" ? "warn" : "bad", st); }
  function expand(p) {
    var m = /^(\d)\.(\d\d)-(\d)\.(\d\d)$/.exec(p);
    if (!m) return [p];
    var out = [], a = +m[2], b = +m[4];
    for (var i = a; i <= b; i++) out.push(m[1] + "." + ("0" + i).slice(-2) + ".");
    return out;
  }
  function drawCodes(g) {
    var c = D.drawings.filter(function (d) { return d.group === g; }).map(function (d) { return d.code; });
    return c.slice(0, 5).join(", ") + (c.length > 5 ? ", …" : "");
  }
  function renderRpb() {
    var cekMap = {}; D.cek.forEach(function (c) { cekMap[c.no] = c; });
    var R = [
      ["Bongkaran", "1.00.01.*", ["1.00.01."], "Batas bongkar sesuai gambar, puing keluar lokasi, K3 area bongkar", "Tidak ada kerusakan struktur di luar batas bongkar; puing dibuang di hari yang sama", "RAB 1.00.01; " + "gambar arsitektur", "W", "Team Leader", []],
      ["Struktur praktis", "3.03.*", ["3.03."], "Bekisting tegak, tulangan 4D10 &amp; sengkang D6, beton K250 (slump, sampel) — HOLD sebelum cor", "Dimensi, jarak sengkang &amp; selimut beton sesuai gambar; slump sesuai rencana; sampel diambil", "RAB 3.03; " + "gambar struktur " + drawCodes("GAMBAR STRUKTUR"), "H", "Team Leader, Head Konstruksi", []],
      ["Struktur atap fasad", "3.04.*, 4.14.*", ["3.04.", "4.14."], "Dimensi kolom 20×40, base plate &amp; angkur", "Dimensi &amp; mutu sesuai gambar; plat baja sesuai ketebalan", "RAB 3.04, 4.14; gambar struktur", "H", "Head Konstruksi", [2, 10]],
      ["Dinding", "4.01.*, 4.03.*", ["4.01.", "4.03."], "Kelurusan hebel, tebal plester, acian", "Toleransi kelurusan, tebal plester sesuai spektek", "RAB 4.01, 4.03", "W", "Team Leader", []],
      ["Plafond", "4.05.*, 4.06.*", ["4.05.", "4.06."], "Jenis rangka — HOLD sebelum pembelian", "Jenis rangka disepakati (baja ringan vs hollow) sebelum material dibeli", "RAB 4.05–4.06; gambar plafond", "H", "Head Konstruksi, Head Desain", [6]],
      ["Lantai", "4.07.*, 4.08.*", ["4.07.", "4.08."], "Ukuran &amp; jenis keramik, kerataan, nat", "Ukuran/jenis sesuai gambar; kerataan ±3 mm / 2 m", "RAB 4.07–4.08", "W", "Team Leader", [7, 8, 9]],
      ["Kusen &amp; pintu", "4.09.*, 4.10.*", ["4.09.", "4.10."], "Satuan/jumlah unit D03, D06; dimensi vs A8-03", "Jumlah &amp; dimensi sesuai gambar kusen", "RAB 4.09–4.10; gambar arsitektur " + drawCodes("GAMBAR ARSITEKTUR"), "R", "Head Desain", [4, 13]],
      ["Atap", "4.12.*–4.14.*", ["4.12.", "4.13.", "4.14."], "Panjang nok, kemiringan, uji siram talang", "Nok dalam m¹; talang tidak bocor saat uji siram", "RAB 4.12–4.14", "W", "Team Leader", [3, 15]],
      ["MEP plumbing", "5.01.*–5.06.*", ["5.01.", "5.02.", "5.03.", "5.04.", "5.05.", "5.06."], "Uji tekan pipa air bersih, kemiringan pipa kotor", "Tekanan tertahan sesuai prosedur; kemiringan pipa kotor sesuai gambar", "RAB 5.01–5.06; gambar MEP " + drawCodes("GAMBAR MEP"), "H", "Team Leader, Head Konstruksi", [11]],
      ["MEP listrik", "5.07.*", ["5.07."], "Titik lampu/stop kontak vs gambar, MCB, uji isolasi", "Jumlah titik &amp; kapasitas MCB sesuai gambar; isolasi memenuhi syarat", "RAB 5.07; gambar MEP", "W", "Team Leader", [5]],
      ["Interior &amp; landscape", "6.*–8.*", ["6.", "7.", "8."], "Dimensi built-in, finishing, tanaman", "Dimensi sesuai gambar; finishing rapi; tanaman sesuai daftar", "RAB 6–8; gambar landscape " + drawCodes("GAMBAR LANDSCAPE"), "W", "Team Leader, Head Desain", [13]],
      ["Serah terima", "semua", null, "Punch list sebelum BAST-1", "Seluruh butir punch list tertutup atau disepakati", "BA-LEIS-ST1-01", "H", "Head Konstruksi", []]
    ];
    var JN = { H: "H — Hold", W: "W — Witness", R: "R — Review dokumen" };
    var body = R.map(function (r, i) {
      var wk = "W12–W14", n = "";
      if (r[2]) {
        var mn = 99, mx = 0, c = 0;
        ITEMS.forEach(function (e) {
          if (!r[2].some(function (p) { return e.it.wbs.indexOf(p) === 0; })) return;
          c++;
          e.it.plan.forEach(function (v, w) { if (v > 0) { mn = Math.min(mn, w + 1); mx = Math.max(mx, w + 1); } });
        });
        wk = c ? (mn === mx ? "W" + mn : "W" + mn + "–W" + mx) : "—"; n = '<br><span class="muted">' + c + " item</span>";
      }
      var cek = r[8].length ? r[8].map(function (k) { return "No. " + k + " " + (cekMap[k] ? cekBadge(cekMap[k].status) : ""); }).join("<br>") : "—";
      return "<tr>" + td(i + 1, "ctr") + td(r[0]) + td(r[1] + n, "ctr") + td(r[3]) + td(r[4]) + td(r[5]) + td(JN[r[6]] ? esc(r[6]) : r[6], "ctr") + td(wk, "ctr") + td(r[7]) + td(cek) + "</tr>";
    }).join("");
    setHTML("rpb", tbl(["No", "Tahap", "Kode WBS", "Titik periksa", "Kriteria penerimaan", "Acuan", "Jenis", "Minggu rencana", "Pemeriksa", "Temuan desain terkait"],
      nos(10), body, "", "rtable--wide") + '<p class="report__note">Jenis: H = hold point, W = witness point, R = review dokumen. Minggu rencana dihitung dari jadwal item pada rentang WBS; kode WBS mengikuti data/leis.js. Hasil pemeriksaan dicatat di LPI (deck Konstruksi).</p>');
    var cb = D.cek.map(function (c) {
      return "<tr>" + td(c.no, "ctr") + td(esc(c.sheet)) + td(esc(c.lokasi)) + td(esc(c.uraian)) + td(esc(c.temuan)) + td(esc(c.rekomendasi)) + td(cekBadge(c.status), "ctr") + "</tr>";
    }).join("");
    var cnt = {}; D.cek.forEach(function (c) { cnt[c.status] = (cnt[c.status] || 0) + 1; });
    setHTML("cek", tbl(["No", "Sheet", "Lokasi", "Uraian", "Temuan", "Rekomendasi", "Status"], nos(7), cb, "", "rtable--wide") +
      '<p class="report__note">' + D.cek.length + " temuan: " + Object.keys(cnt).map(function (k) { return cnt[k] + " " + k.toLowerCase(); }).join(", ") + ". Butir “Perlu tindak lanjut” dapat diangkat menjadi NCR kategori Desain.</p>");
  }

  /* =====================================================
     DOKUMEN (slot unggah, prototipe: hanya metadata di localStorage)
     ===================================================== */
  var DK = "da_perencanaan_docs";
  var SLOTS = [
    ["RKS-LEIS", "Rencana Kerja &amp; Syarat (RKS)", "Head Desain"],
    ["RKK-LEIS", "Rencana Keselamatan Konstruksi (RKK)", "Team Leader"],
    ["RMPK-LEIS", "Rencana Mutu Pekerjaan Konstruksi (RMPK)", "Team Leader"],
    ["LAP-AWL-LEIS", "Laporan Awal (W1)", "Team Leader"],
    ["LAP-MNG-LEIS", "Laporan Menengah (±W7)", "Team Leader"],
    ["LAP-AKH-LEIS", "Laporan Akhir (W14)", "Team Leader"]
  ];
  var docs = null;
  function loadDocs() {
    docs = store(DK);
    if (!docs) {
      docs = ["RKS-LEIS", "RKK-LEIS", "RMPK-LEIS", "LAP-AWL-LEIS"].map(function (k, i) {
        return { id: "seed" + i, kode: k, versi: "R0", tgl: "2026-11-27", oleh: "Contoh (dummy)", status: "Published", file: k.toLowerCase() + "-r0.pdf (dummy)" };
      });
      store(DK, docs);
    }
  }
  function who() {
    var s = store("da_session"); return s ? s.name + " (" + s.tier + (s.division ? " " + s.division : "") + ")" : "Pengguna demo";
  }
  var ST = { WIP: "neutral", Review: "warn", Published: "ok", Digantikan: "neutral" };
  function addDoc(kode, file) {
    var n = docs.filter(function (d) { return d.kode === kode; }).length;
    docs.push({ id: "u" + Date.now() + n, kode: kode, versi: "R" + n, tgl: TODAY, oleh: who(), status: "WIP", file: file.name + " (" + Math.max(1, Math.round(file.size / 1024)) + " KB)" });
    store(DK, docs);
  }
  function act(id, to) {
    var d = docs.filter(function (x) { return x.id === id; })[0]; if (!d) return;
    if (to === "Published") docs.forEach(function (x) { if (x.kode === d.kode && x.status === "Published") x.status = "Digantikan"; });
    d.status = to; store(DK, docs);
  }
  function actBtns(d) {
    if (d.status === "WIP") return '<button type="button" class="btn btn--sm" data-act="Review" data-id="' + d.id + '">Ajukan</button>';
    if (d.status === "Review") return '<button type="button" class="btn btn--sm" data-act="Published" data-id="' + d.id + '">Setujui</button> <button type="button" class="btn btn--sm" data-act="WIP" data-id="' + d.id + '">Kembalikan</button>';
    return "";
  }
  var GROUPS = [["GAMBAR ARSITEKTUR", "I", "Arsitektur"], ["GAMBAR STRUKTUR", "II", "Struktur"], ["GAMBAR MEP", "III", "MEP"], ["GAMBAR LANDSCAPE", "IV", "Landscape"]];
  function renderDokumen() {
    loadDocs();
    var host = $('[data-render="slots"]');
    if (host) {
      host.innerHTML = SLOTS.map(function (s, i) {
        var list = docs.filter(function (d) { return d.kode === s[0]; });
        var rows = list.length ? list.slice().reverse().map(function (d, j) {
          return "<tr>" + td(j + 1, "ctr") + td(esc(d.kode), "ctr") + td(s[1]) + td(esc(d.versi), "ctr") + td(dFull(d.tgl), "ctr") + td(esc(d.oleh)) + td(badge(ST[d.status], d.status), "ctr") + td(esc(d.file)) + '<td class="no-print">' + actBtns(d) + "</td></tr>";
        }).join("") : '<tr><td colspan="9" class="ctr">' + badge("neutral", "Belum ada") + " Belum ada berkas yang diunggah.</td></tr>";
        return '<section class="panel" aria-labelledby="sl' + i + '"><div class="panel__head"><h2 id="sl' + i + '">' + esc(s[0]) + " — " + s[1] + '</h2></div>' +
          '<div class="upload-slot"><label for="up' + i + '">Unggah versi baru <span class="muted small">(pemilik: ' + s[2] + ")</span></label><input type=\"file\" id=\"up" + i + '" data-kode="' + s[0] + '"><span class="muted small">Prototipe: hanya nama, ukuran, versi, tanggal, dan pengunggah yang dicatat di browser ini; isi berkas tidak disimpan.</span></div>' +
          tbl(["No", "Kode dok", "Judul", "Versi", "Tanggal unggah", "Oleh", "Status", "Berkas", ""], ["[1]", "[2]", "[3]", "[4]", "[5]", "[6]", "[7]", "[8]", ""], rows, "", "rtable--wide") + "</section>";
      }).join("");
    }
    var gh = $('[data-render="gbr"]');
    if (gh) {
      var body = "", gi = 0;
      GROUPS.forEach(function (g) {
        var ds = D.drawings.filter(function (d) { return d.group === g[0]; });
        if (!ds.length) return;
        body += '<tr class="sec">' + td(g[1], "ctr") + td("<strong>" + g[2] + " (" + ds.length + " lembar)</strong>", "", ' colspan="6"') + "</tr>";
        ds.forEach(function (d) {
          var kode = "GBR-LEIS-" + d.code, last = docs.filter(function (x) { return x.kode === kode; }).slice(-1)[0];
          gi++;
          body += "<tr>" + td(gi, "ctr") + td(esc(d.code), "ctr") + td(esc(d.name)) + td(d.status === "Done" ? badge("ok", "Done") : badge("neutral", "Belum"), "ctr") +
            td(last ? esc(last.versi) + " " + badge(ST[last.status], last.status) : "—", "ctr") + td(last ? esc(last.file) : "—") +
            '<td class="no-print"><label class="btn btn--sm">Unggah<input type="file" class="sr-only" data-kode="' + esc(kode) + '"></label> ' + (last ? actBtns(last) : "") + "</td></tr>";
        });
      });
      gh.innerHTML = tbl(["No", "Kode lembar", "Judul gambar", "Status", "Versi", "Berkas", ""], ["[1]", "[2]", "[3]", "[4]", "[5]", "[6]", ""], body);
    }
    $all('input[type="file"][data-kode]').forEach(function (inp) {
      inp.addEventListener("change", function () { if (inp.files && inp.files[0]) { addDoc(inp.getAttribute("data-kode"), inp.files[0]); renderDokumen(); } });
    });
    $all("[data-act]").forEach(function (b) { b.addEventListener("click", function () { act(b.getAttribute("data-id"), b.getAttribute("data-act")); renderDokumen(); }); });
  }

  /* =====================================================
     RINGKASAN (index)
     ===================================================== */
  var STS = { Draf: "neutral", Diajukan: "info", Diperiksa: "warn", Disetujui: "ok", Dikembalikan: "bad", Digantikan: "neutral" };
  function renderIndex() {
    var all = ITEMS.reduce(function (a, e) { var r = rapOf(e); if (!r.ok) a++; return a; }, 0);
    var openCek = D.cek.filter(function (c) { return c.status === "Perlu tindak lanjut" || c.status === "Perlu konfirmasi"; }).length;
    var s1 = kv([
      ["Proyek", esc(P.name) + " — " + esc(P.code)],
      ["Pemberi tugas", esc(client())],
      ["Lokasi / luas", esc(P.location) + " · " + nf(P.area, 2) + " m²"],
      ["Lingkup", esc(P.scope)],
      ["Nilai RAB", rp(TOTAL, 2) + " → dibulatkan <strong>" + rp(P.totalRounded) + "</strong>"],
      ["Masa pelaksanaan", dFull(P.start) + " – " + dFull(D.weeks[D.weeks.length - 1].end) + " (" + P.weeks + " minggu)"],
      ["Posisi hari ini", "Kamis, 3 Desember 2026 — hari ke-4, minggu ke-1"],
      ["Item pekerjaan / kode AHSP dipakai", ITEMS.length + " item"],
      ["Catatan data", badge("warn", all + " item AHSP belum lengkap") + " " + badge("warn", openCek + " temuan CEK perlu tindak lanjut/konfirmasi")]
    ]);
    var L = [
      ["KTR", "Ringkasan kontrak &amp; termin", "kontrak/", "KTR-LEIS-01", "Head Finance", "Head Konstruksi", "CEO", "Diajukan"],
      ["RAB", "Rencana Anggaran Biaya", "rab/", "RAB-LEIS", "Head Desain", "Head Konstruksi", "CEO", "Disetujui"],
      ["AHSP", "Analisa Harga Satuan", "ahsp/", "AHSP-LEIS", "Head Desain", "Head Konstruksi", "CEO", "Diperiksa"],
      ["RAP", "Rencana Anggaran Pelaksanaan", "rap/", "RAP-LEIS", "Head Konstruksi", "Head Finance", "CEO", "Diperiksa"],
      ["JDW", "Jadwal + Kurva S", "jadwal/", "JDW-LEIS", "Team Leader", "Head Konstruksi", "CEO", "Disetujui"],
      ["RPB", "Rencana Pengawasan Berkala", "pengawasan/", "RPB-LEIS", "Team Leader", "Head Konstruksi + Head Desain", "CEO", "Draf"],
      ["GBR", "Gambar kerja (daftar)", "dokumen/", "GBR-LEIS", "Head Desain", "Head Konstruksi", "CEO", "Diperiksa"],
      ["RKS", "Rencana Kerja &amp; Syarat", "dokumen/", "RKS-LEIS", "Head Desain", "Head Konstruksi", "CEO", "Disetujui"],
      ["RKK", "Rencana Keselamatan Konstruksi", "dokumen/", "RKK-LEIS", "Team Leader", "Head Konstruksi", "CEO", "Disetujui"],
      ["RMPK", "Rencana Mutu Pekerjaan", "dokumen/", "RMPK-LEIS", "Team Leader", "Head Konstruksi", "CEO", "Disetujui"],
      ["LAP-AWL", "Laporan Awal (W1)", "dokumen/", "LAP-AWL-LEIS", "Team Leader", "Head Konstruksi", "CEO", "Disetujui"],
      ["LAP-MNG", "Laporan Menengah (±W7)", "dokumen/", "LAP-MNG-LEIS", "Team Leader", "Head Konstruksi", "CEO", "Draf"],
      ["LAP-AKH", "Laporan Akhir (W14)", "dokumen/", "LAP-AKH-LEIS", "Team Leader", "Head Konstruksi", "CEO", "Draf"]
    ];
    var lb = L.map(function (r, i) {
      return "<tr>" + td(i + 1, "ctr") + td(r[0], "ctr") + td('<a href="' + r[2] + '">' + r[1] + "</a>") + td(r[3], "ctr") + td(r[4]) + td(r[5]) + td(r[6]) + td(badge(STS[r[7]], r[7]), "ctr") + "</tr>";
    }).join("");
    var s2 = tbl(["No", "Kode", "Dokumen", "No. dokumen", "Membuat", "Memeriksa", "Menyetujui", "Status"], nos(8), lb) +
      '<p class="report__note">Status contoh (dummy) untuk prototipe. Status sungguhan mengikuti alur: Draf → Diajukan → Diperiksa → Disetujui; cabang Dikembalikan dan Digantikan.</p>';
    var flow = [["KTR", "HF", "HK", "CEO", "HD", "sebelum W1"], ["RAB · AHSP", "HD", "HK", "CEO", "HF", "sebelum kontrak"], ["RAP", "HK", "HF", "CEO", "—", "sebelum W1"], ["JDW", "TL", "HK", "CEO", "HF", "sebelum W1"], ["RPB", "TL", "HK + HD", "CEO", "—", "sebelum W1"], ["GBR · RKS", "HD", "HK", "CEO", "TL", "sebelum item terkait"], ["RKK · RMPK · LAP", "TL", "HK", "CEO", "—", "W1 / ±W7 / W14"]];
    var fb = flow.map(function (r) { return "<tr>" + r.map(function (c, i) { return td(c, i ? "ctr" : ""); }).join("") + "</tr>"; }).join("");
    var s3 = tbl(["Dokumen", "Membuat (→ Diajukan)", "Memeriksa (→ Diperiksa)", "Menyetujui (→ Disetujui)", "Diketahui", "Batas waktu"], nos(6), fb) +
      '<p class="report__note">HD Head Desain · HK Head Konstruksi · HF Head Finance · TL Team Leader. Penyetuju selalu setingkat atau lebih tinggi dari pembuat; dokumen yang disetujui terkunci, perubahan berupa revisi (-R1) yang menggantikan versi lama. Legenda: ' +
      Object.keys(STS).map(function (k) { return badge(STS[k], k); }).join(" ") + "</p>";
    setHTML("idx-ringkas", s1); setHTML("idx-status", s2); setHTML("idx-alur", s3);
  }

  /* ---------- jalankan ---------- */
  if (has("ktr")) renderKontrak();
  if (has("rab")) renderRab();
  if (has("rap")) renderRap();
  if (has("ahsp-list")) renderAhsp();
  if (has("kurvas")) renderJadwal();
  if (has("rpb")) renderRpb();
  if (has("slots") || has("gbr")) renderDokumen();
  if (has("idx-status")) renderIndex();
})();
