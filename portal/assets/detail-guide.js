/* =========================================================
   do/ing architecture — Panduan Visual & Kalkulator Parametrik (DADetailGuide)
   Referensi: Detail_bangunan.html — diadaptasi ke gaya hitam-putih do/ing
   dengan aksen terbatas: Merah (#dc2626), Biru (#1d4ed8), Kuning (#ca8a04).
   Digunakan oleh:
     - Backup Volume (perencanaan/volume/) → visual kiri + insert baris ke tabel
     - AHSP (perencanaan/ahsp/) → modal/drawer pecah koefisien komponen (kusen, beton, dll.)
   ========================================================= */
(function () {
  "use strict";

  var INK = "#111111";
  var MUTE = "#666666";
  var FILL1 = "#f0f0ec";
  var FILL2 = "#dcdcd6";
  var FILL3 = "#c8c8c2";
  var RED = "#dc2626";
  var BLUE = "#1d4ed8";
  var YELLOW = "#ca8a04";
  var YELLOW_FILL = "#fef08a";
  var BLUE_FILL = "#dbeafe";
  var RED_FILL = "#fee2e2";

  function r2(x) { return Math.round((+x || 0) * 100) / 100; }
  function r3(x) { return Math.round((+x || 0) * 1000) / 1000; }
  function r4(x) { return Math.round((+x || 0) * 10000) / 10000; }
  function nf(x, d) {
    var v = Number(x);
    if (!isFinite(v)) v = 0;
    return v.toLocaleString("id-ID", { minimumFractionDigits: d == null ? 2 : d, maximumFractionDigits: d == null ? 2 : d });
  }
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  /* ---------- SVG Helpers (Monochrome + Red/Blue/Yellow) ---------- */
  function L(x1, y1, x2, y2, c, w, ex) {
    return '<line x1="' + r2(x1) + '" y1="' + r2(y1) + '" x2="' + r2(x2) + '" y2="' + r2(y2) + '" stroke="' + (c || INK) + '" stroke-width="' + (w || 1) + '"' + (ex ? " " + ex : "") + "/>";
  }
  function R(x, y, w, h, fill, stroke, sw, ex) {
    return '<rect x="' + r2(x) + '" y="' + r2(y) + '" width="' + r2(Math.max(0, w)) + '" height="' + r2(Math.max(0, h)) + '" fill="' + (fill || "none") + '" stroke="' + (stroke || INK) + '" stroke-width="' + (sw == null ? 1.2 : sw) + '"' + (ex ? " " + ex : "") + "/>";
  }
  function P(pts, fill, stroke, sw, ex) {
    var d = pts.map(function (p) { return r2(p[0]) + "," + r2(p[1]); }).join(" ");
    return '<polygon points="' + d + '" fill="' + (fill || FILL1) + '" stroke="' + (stroke || INK) + '" stroke-width="' + (sw == null ? 1.1 : sw) + '" stroke-linejoin="round"' + (ex ? " " + ex : "") + "/>";
  }
  function T(x, y, txt, anchor, col, size) {
    return '<text x="' + r2(x) + '" y="' + r2(y) + '" text-anchor="' + (anchor || "middle") + '" dominant-baseline="central"' +
      (col || size ? ' style="' + (col ? "fill:" + col + ";" : "") + (size ? "font-size:" + size + "px;" : "") + '"' : "") + ">" + esc(txt) + "</text>";
  }
  function dimH(x1, x2, y, label, col) {
    var c = col || BLUE;
    return L(x1, y - 5, x1, y + 5, c, 1) + L(x2, y - 5, x2, y + 5, c, 1) + L(x1, y, x2, y, c, 1.1) + T((x1 + x2) / 2, y - 9, label, "middle", c, 10.5);
  }
  function dimV(x, y1, y2, label, col, side) {
    var c = col || BLUE;
    var dx = side === "l" ? -7 : 7;
    var an = side === "l" ? "end" : "start";
    return L(x - 5, y1, x + 5, y1, c, 1) + L(x - 5, y2, x + 5, y2, c, 1) + L(x, y1, x, y2, c, 1.1) + T(x + dx, (y1 + y2) / 2, label, an, c, 10.5);
  }
  /* Isometric box helper: origin (ox, oy), scale k, dimensions dx (right-down), dy (left-down), dz (up) */
  function isoBox(ox, oy, dx, dy, dz, fTop, fLeft, fRight, stroke) {
    var C = 0.866, S = 0.5;
    function pt(x, y, z) { return [ox + (x - y) * C, oy + (x + y) * S - z]; }
    var p000 = pt(0, 0, 0), p100 = pt(dx, 0, 0), p110 = pt(dx, dy, 0), p010 = pt(0, dy, 0);
    var p001 = pt(0, 0, dz), p101 = pt(dx, 0, dz), p111 = pt(dx, dy, dz), p011 = pt(0, dy, dz);
    return P([p010, p110, p111, p011], fLeft || FILL2, stroke || INK, 1.1) +
      P([p110, p100, p101, p111], fRight || FILL3, stroke || INK, 1.1) +
      P([p001, p101, p111, p011], fTop || FILL1, stroke || INK, 1.1);
  }

  /* ---------- Steel Profile Reference (WF / H / CNP) ---------- */
  var STEEL_PROFILES = {
    "WF 150×75×5×7":   { H: 150, B: 75,  tw: 5,   tf: 7,  kgm: 14.0,  perim: 0.58 },
    "WF 200×100×5.5×8":{ H: 200, B: 100, tw: 5.5, tf: 8,  kgm: 21.3,  perim: 0.78 },
    "WF 250×125×6×9":  { H: 250, B: 125, tw: 6,   tf: 9,  kgm: 29.6,  perim: 0.98 },
    "WF 300×150×6.5×9":{ H: 300, B: 150, tw: 6.5, tf: 9,  kgm: 36.7,  perim: 1.18 },
    "WF 350×175×7×11": { H: 350, B: 175, tw: 7,   tf: 11, kgm: 49.6,  perim: 1.38 },
    "WF 400×200×8×13": { H: 400, B: 200, tw: 8,   tf: 13, kgm: 66.0,  perim: 1.58 },
    "H 150×150×7×10":  { H: 150, B: 150, tw: 7,   tf: 10, kgm: 31.5,  perim: 0.88 },
    "H 200×200×8×12":  { H: 200, B: 200, tw: 8,   tf: 12, kgm: 49.9,  perim: 1.18 },
    "H 250×250×9×14":  { H: 250, B: 250, tw: 9,   tf: 14, kgm: 72.4,  perim: 1.48 },
    "H 300×300×10×15": { H: 300, B: 300, tw: 10,  tf: 15, kgm: 94.0,  perim: 1.78 },
    "CNP 100×50×20×2.3":{ H: 100, B: 50, tw: 2.3, tf: 2.3, kgm: 4.06, perim: 0.44 },
    "CNP 125×50×20×2.3":{ H: 125, B: 50, tw: 2.3, tf: 2.3, kgm: 4.51, perim: 0.49 },
    "CNP 150×50×20×2.3":{ H: 150, B: 50, tw: 2.3, tf: 2.3, kgm: 4.96, perim: 0.54 },
    "CNP 150×65×20×3.2":{ H: 150, B: 65, tw: 3.2, tf: 3.2, kgm: 7.51, perim: 0.60 }
  };

  /* ---------- 12 Parametric Detail Templates ---------- */
  var TEMPLATES = {
    kusen: {
      id: "kusen",
      group: "Arsitektur",
      name: "Kusen Pintu & Jendela (Alum./Kayu)",
      basisUnit: "unit",
      legend: [["ink", "Daun / Rangka"], ["yellow", "Profil Kusen (m')"], ["blue", "Kaca (m²)"], ["red", "Bukaan / Dimensi"]],
      defaults: { tipe: "pintu1", L: 0.90, T: 2.10, jml: 1, daun: 1, kacaPct: 30, profilW: 4, tebalKaca: 5 },
      fields: [
        { k: "tipe", l: "Tipe Bukaan", type: "select", full: true, opts: [["pintu1", "Pintu 1 Daun (Kusen 3 sisi)"], ["pintu2", "Pintu 2 Daun (Kusen 3 sisi)"], ["jendela", "Jendela (Kusen 4 sisi + mullion)"], ["pj", "Pintu + Jendela Gandeng"]] },
        { k: "L", l: "Lebar Total (L)", u: "m", step: 0.05, min: 0.3 },
        { k: "T", l: "Tinggi Total (T)", u: "m", step: 0.05, min: 0.4 },
        { k: "daun", l: "Jml Daun / Petak", u: "bh", step: 1, min: 1 },
        { k: "jml", l: "Jumlah Unit", u: "unit", step: 1, min: 1 },
        { k: "kacaPct", l: "Porsi Kaca", u: "%", step: 5, min: 0, max: 100 },
        { k: "tebalKaca", l: "Tebal Kaca", u: "mm", step: 1, min: 3 }
      ],
      calc: function (p) {
        var L = +p.L || 0.9, T = +p.T || 2.1, jml = Math.max(1, +p.jml || 1), daun = Math.max(1, Math.round(+p.daun || 1));
        var tipe = p.tipe || "pintu1", kp = Math.max(0, Math.min(100, +p.kacaPct || 0)) / 100;
        var kusenPerUnit = 0, daunLuasPerUnit = 0, kacaPerUnit = 0, sealantPerUnit = 0, engselPerUnit = 0, kunciPerUnit = 1;
        var fw = 0.08; // asumsi tebal profil kusen 4" ~ 8cm efektif
        if (tipe === "pintu1") {
          kusenPerUnit = 2 * T + L;
          daunLuasPerUnit = Math.max(0, (L - fw) * (T - fw / 2));
          kacaPerUnit = daunLuasPerUnit * kp;
          sealantPerUnit = kusenPerUnit * 2;
          engselPerUnit = 3;
          kunciPerUnit = 1;
        } else if (tipe === "pintu2") {
          kusenPerUnit = 2 * T + L;
          daunLuasPerUnit = Math.max(0, (L - fw) * (T - fw / 2));
          kacaPerUnit = daunLuasPerUnit * kp;
          sealantPerUnit = kusenPerUnit * 2;
          engselPerUnit = 6;
          kunciPerUnit = 1;
        } else if (tipe === "jendela") {
          var mullion = Math.max(0, daun - 1) * T;
          kusenPerUnit = 2 * (L + T) + mullion;
          var rangkaDaun = daun * 2 * ((L / daun) + T);
          kusenPerUnit = kusenPerUnit + rangkaDaun * 0.45; // profil frame daun jendela
          kacaPerUnit = Math.max(0, (L - fw * daun) * (T - fw)) * (kp > 0 ? kp : 0.85);
          daunLuasPerUnit = Math.max(0, (L - fw) * (T - fw));
          sealantPerUnit = 2 * (L + T) * 2 + kacaPerUnit * 4;
          engselPerUnit = daun * 2;
          kunciPerUnit = daun;
        } else { // pintu + jendela gandeng
          kusenPerUnit = 3 * T + 2 * L;
          daunLuasPerUnit = Math.max(0, (L * 0.45) * (T - fw / 2));
          kacaPerUnit = Math.max(0, (L * 0.50) * (T * 0.72));
          sealantPerUnit = kusenPerUnit * 2;
          engselPerUnit = 3 + Math.max(1, daun) * 2;
          kunciPerUnit = 1 + Math.max(1, daun);
        }
        var luasBukaan = L * T;
        return {
          summary: "Bukaan " + nf(L, 2) + "×" + nf(T, 2) + " m (" + nf(luasBukaan, 2) + " m²)",
          rows: [
            { label: "Profil Kusen & Frame", unit: "m'", koef: r3(kusenPerUnit), total: r3(kusenPerUnit * jml), primary: true, ahspGroup: "bahan", note: "Koefisien per 1 unit" },
            { label: "Kaca " + (+p.tebalKaca || 5) + " mm", unit: "m²", koef: r3(kacaPerUnit), total: r3(kacaPerUnit * jml), ahspGroup: "bahan", note: "Luas kaca bersih" },
            { label: "Daun Pintu / Panel", unit: "m²", koef: r3(daunLuasPerUnit), total: r3(daunLuasPerUnit * jml), ahspGroup: "bahan", note: "Luas daun" },
            { label: "Sealant / Karet Kaca", unit: "m'", koef: r2(sealantPerUnit), total: r2(sealantPerUnit * jml), ahspGroup: "bahan", note: "2 sisi kusen" },
            { label: "Engsel / Casement", unit: "bh", koef: engselPerUnit, total: engselPerUnit * jml, ahspGroup: "bahan", note: "Aksesoris" },
            { label: "Handle & Kunci / Rambuncis", unit: "set", koef: kunciPerUnit, total: kunciPerUnit * jml, ahspGroup: "bahan", note: "Aksesoris" }
          ],
          bvRows: [
            { lokasi: "Kusen " + (tipe === "jendela" ? "Jendela" : "Pintu") + " (" + nf(L, 2) + "×" + nf(T, 2) + ")", bentuk: "manual", sign: 1, jml: jml, p: r3(kusenPerUnit), l: "", t: "", catatan: "Profil kusen m'/unit" },
            { lokasi: "Luas Bukaan / Kaca (" + nf(L, 2) + "×" + nf(T, 2) + ")", bentuk: "persegi", sign: 1, jml: jml, p: L, l: T, t: "", catatan: "Total luas bukaan" }
          ]
        };
      },
      svg: function (p, view) {
        var W = 320, H = 210;
        var Lv = +p.L || 0.9, Tv = +p.T || 2.1, tipe = p.tipe || "pintu1", daun = Math.max(1, Math.round(+p.daun || 1));
        var kp = Math.max(0, Math.min(100, +p.kacaPct || 0));
        var sc = Math.min(155 / Math.max(Lv, 0.5), 135 / Math.max(Tv, 0.5));
        var bw = Lv * sc, bh = Tv * sc;
        var x = (W - bw) / 2, y = (H - bh) / 2 + 4;
        var fw = 7;
        var s = "";
        if (view === "sec") {
          // Potongan horizontal kusen & kaca
          var sy = 105, sw = 210, sx = 55;
          s += R(sx - 28, sy - 18, 28, 36, FILL2, INK, 1.2) + R(sx + sw, sy - 18, 28, 36, FILL2, INK, 1.2);
          s += R(sx, sy - 14, 18, 28, YELLOW_FILL, YELLOW, 1.5) + R(sx + sw - 18, sy - 14, 18, 28, YELLOW_FILL, YELLOW, 1.5);
          s += R(sx + 18, sy - 4, sw - 36, 8, BLUE_FILL, BLUE, 1.4);
          s += dimH(sx, sx + sw, sy - 34, "L = " + nf(Lv, 2) + " m", BLUE);
          s += T(sx + 9, sy + 28, "Kusen", "middle", YELLOW, 10) + T(sx + sw / 2, sy + 28, "Kaca " + (+p.tebalKaca || 5) + "mm / Daun", "middle", BLUE, 10);
          s += T(sx - 14, sy + 28, "Dinding", "middle", MUTE, 10);
          return '<svg viewBox="0 0 ' + W + " " + H + '">' + s + "</svg>";
        }
        // Tampak Depan + Isometris halus
        // Kusen luar (Kuning)
        s += R(x, y, bw, bh, YELLOW_FILL, YELLOW, 1.6);
        var innerY = y + fw, innerH = tipe === "jendela" ? bh - 2 * fw : bh - fw;
        s += R(x + fw, innerY, bw - 2 * fw, innerH, "#fff", INK, 1.1);
        if (tipe === "pintu1" || tipe === "pintu2") {
          var nD = tipe === "pintu2" ? 2 : 1;
          var dw = (bw - 2 * fw) / nD;
          for (var i = 0; i < nD; i++) {
            var dx = x + fw + i * dw;
            s += R(dx + 2, innerY + 2, dw - 4, innerH - 3, FILL1, INK, 1.1);
            if (kp > 5) {
              var kh = (innerH - 20) * (kp / 100);
              s += R(dx + 9, innerY + 10, Math.max(8, dw - 18), Math.max(10, kh), BLUE_FILL, BLUE, 1.1);
              s += L(dx + 12, innerY + 14, dx + dw - 12, innerY + 10 + kh - 4, BLUE, 0.7, 'stroke-dasharray="3 3"');
            }
            // Garis arah bukaan (Merah putus-putus)
            var hx = i === 0 ? dx + dw - 8 : dx + 8;
            s += '<circle cx="' + r2(hx) + '" cy="' + r2(innerY + innerH * 0.52) + '" r="2.5" fill="' + RED + '"/>';
            s += L(i === 0 ? dx + 2 : dx + dw - 2, innerY + 2, hx, innerY + innerH * 0.52, RED, 0.9, 'stroke-dasharray="4 3"');
            s += L(i === 0 ? dx + 2 : dx + dw - 2, innerY + innerH - 2, hx, innerY + innerH * 0.52, RED, 0.9, 'stroke-dasharray="4 3"');
          }
        } else if (tipe === "jendela") {
          var jw = (bw - 2 * fw) / daun;
          for (var j = 0; j < daun; j++) {
            var jx = x + fw + j * jw;
            if (j > 0) s += R(jx - 2, innerY, 4, innerH, YELLOW_FILL, YELLOW, 1);
            s += R(jx + 4, innerY + 4, Math.max(8, jw - 8), Math.max(10, innerH - 8), BLUE_FILL, BLUE, 1.2);
            s += L(jx + 4, innerY + innerH - 4, jx + jw / 2, innerY + 4, RED, 0.85, 'stroke-dasharray="3 3"');
            s += L(jx + jw - 4, innerY + innerH - 4, jx + jw / 2, innerY + 4, RED, 0.85, 'stroke-dasharray="3 3"');
          }
        } else {
          // Pintu + Jendela gandeng
          var pw = (bw - 2 * fw) * 0.45;
          s += R(x + fw + 2, innerY + 2, pw - 4, innerH - 3, FILL1, INK, 1.1);
          s += R(x + fw + pw - 2, innerY, 5, innerH, YELLOW_FILL, YELLOW, 1.1);
          s += R(x + fw + pw + 6, innerY + 4, (bw - 2 * fw - pw) - 10, innerH * 0.65, BLUE_FILL, BLUE, 1.2);
          s += R(x + fw + pw + 3, innerY + innerH * 0.65 + 6, (bw - 2 * fw - pw) - 4, innerH * 0.35 - 7, FILL2, INK, 1);
        }
        s += dimH(x, x + bw, y - 12, "L = " + nf(Lv, 2) + " m", BLUE);
        s += dimV(x + bw + 14, y, y + bh, "T = " + nf(Tv, 2) + " m", BLUE, "r");
        return '<svg viewBox="0 0 ' + W + " " + H + '">' + s + "</svg>";
      }
    },

    kolom: {
      id: "kolom",
      group: "Struktur Beton",
      name: "Kolom Beton Bertulang",
      basisUnit: "m³",
      legend: [["ink", "Beton"], ["red", "Tulangan Utama"], ["blue", "Sengkang"], ["yellow", "Bekisting"]],
      defaults: { b: 0.30, h: 0.30, T: 3.50, jml: 1, n: 8, d: 13, t: 8, s: 150 },
      fields: [
        { k: "b", l: "Lebar (b)", u: "m", step: 0.05, min: 0.1 },
        { k: "h", l: "Tebal (h)", u: "m", step: 0.05, min: 0.1 },
        { k: "T", l: "Tinggi (T)", u: "m", step: 0.1, min: 0.5 },
        { k: "jml", l: "Jumlah Kolom", u: "bh", step: 1, min: 1 },
        { k: "n", l: "Tul. Utama", u: "btg", step: 2, min: 4 },
        { k: "d", l: "Dia. Utama (D)", u: "mm", step: 1, min: 8 },
        { k: "t", l: "Dia. Sengkang", u: "mm", step: 1, min: 6 },
        { k: "s", l: "Jarak Sengkang", u: "mm", step: 25, min: 50 }
      ],
      calc: function (p) {
        var b = +p.b || 0.3, h = +p.h || 0.3, T = +p.T || 3.5, jml = Math.max(1, +p.jml || 1);
        var n = Math.max(4, +p.n || 8), d = +p.d || 13, t = +p.t || 8, sp = Math.max(0.05, (+p.s || 150) / 1000);
        var vol1 = b * h * T;
        var bek1 = 2 * (b + h) * T;
        var wUtama = n * (T + 0.4) * (0.006165 * d * d);
        var nSeng = Math.ceil(T / sp) + 1;
        var kelSeng = 2 * (Math.max(0.05, b - 0.06) + Math.max(0.05, h - 0.06)) + 0.15;
        var wSeng = nSeng * kelSeng * (0.006165 * t * t);
        var besi1 = wUtama + wSeng;
        var koefBesi = vol1 > 0 ? besi1 / vol1 : 0;
        var koefBek = vol1 > 0 ? bek1 / vol1 : 0;
        return {
          summary: "Kolom " + Math.round(b * 100) + "×" + Math.round(h * 100) + " cm, T=" + nf(T, 2) + " m",
          rows: [
            { label: "Beton Kolom", unit: "m³", koef: 1.000, total: r3(vol1 * jml), primary: true, ahspGroup: "bahan", note: nf(vol1, 3) + " m³/unit" },
            { label: "Bekisting Kolom (4 sisi)", unit: "m²", koef: r3(koefBek), total: r2(bek1 * jml), ahspGroup: "bahan", note: nf(koefBek, 2) + " m² per 1 m³ beton" },
            { label: "Besi Tulangan Total", unit: "kg", koef: r2(koefBesi), total: r2(besi1 * jml), ahspGroup: "bahan", note: nf(koefBesi, 1) + " kg/m³ (" + n + "D" + d + " + Ø" + t + "-" + (+p.s || 150) + ")" }
          ],
          bvRows: [
            { lokasi: "Kolom " + Math.round(b * 100) + "×" + Math.round(h * 100) + " cm", bentuk: "persegi", sign: 1, jml: jml, p: b, l: h, t: T, catatan: "Beton m³" }
          ]
        };
      },
      svg: function (p, view) {
        var W = 320, H = 210;
        var b = +p.b || 0.3, h = +p.h || 0.3, Tv = +p.T || 3.5, n = Math.max(4, +p.n || 8);
        var s = "";
        if (view === "sec") {
          var sc = Math.min(125 / b, 125 / h);
          var bw = b * sc, bh = h * sc, x = (W - bw) / 2, y = (H - bh) / 2;
          s += R(x, y, bw, bh, FILL1, INK, 1.6);
          s += R(x + 10, y + 10, bw - 20, bh - 20, "none", BLUE, 2, 'rx="4"');
          var pts = [[x + 13, y + 13], [x + bw - 13, y + 13], [x + bw - 13, y + bh - 13], [x + 13, y + bh - 13]];
          if (n >= 6) pts.push([x + bw / 2, y + 13], [x + bw / 2, y + bh - 13]);
          if (n >= 8) pts.push([x + 13, y + bh / 2], [x + bw - 13, y + bh / 2]);
          pts.forEach(function (pt) { s += '<circle cx="' + r2(pt[0]) + '" cy="' + r2(pt[1]) + '" r="3.6" fill="' + RED + '" stroke="' + INK + '" stroke-width="0.7"/>'; });
          s += dimH(x, x + bw, y - 12, "b = " + Math.round(b * 100) + " cm", BLUE);
          s += dimV(x + bw + 12, y, y + bh, "h = " + Math.round(h * 100) + " cm", BLUE, "r");
          s += T(W / 2, y + bh + 18, n + " D" + (+p.d || 13) + " · Sengkang Ø" + (+p.t || 8) + "-" + (+p.s || 150), "middle", RED, 10.5);
          return '<svg viewBox="0 0 ' + W + " " + H + '">' + s + "</svg>";
        }
        // Isometric column with exposed rebar & stirrups
        var ox = 152, oy = 155, dx = 42, dy = 42, dz = 115;
        s += isoBox(ox, oy, dx, dy, 48, FILL1, FILL2, FILL3, INK);
        // Dashed concrete upper outline
        var C = 0.866, S = 0.5;
        function pt(x, y, z) { return [ox + (x - y) * C, oy + (x + y) * S - z]; }
        var corners = [[0, 0], [dx, 0], [dx, dy], [0, dy]];
        corners.forEach(function (c) {
          var a = pt(c[0], c[1], 48), b2 = pt(c[0], c[1], dz);
          s += L(a[0], a[1], b2[0], b2[1], INK, 0.9, 'stroke-dasharray="4 3" opacity="0.55"');
        });
        // Rebar vertical rods (Red)
        var rpts = [[7, 7], [dx - 7, 7], [dx - 7, dy - 7], [7, dy - 7]];
        if (n >= 8) rpts.push([dx / 2, 7], [dx / 2, dy - 7], [7, dy / 2], [dx - 7, dy / 2]);
        rpts.forEach(function (c) {
          var a = pt(c[0], c[1], 48), b2 = pt(c[0], c[1], dz + 14);
          s += L(a[0], a[1], b2[0], b2[1], RED, 2.2);
        });
        // Stirrups (Blue)
        [62, 82, 102].forEach(function (z) {
          var p1 = pt(6, 6, z), p2 = pt(dx - 6, 6, z), p3 = pt(dx - 6, dy - 6, z), p4 = pt(6, dy - 6, z);
          s += P([p1, p2, p3, p4], "none", BLUE, 1.5);
        });
        s += dimV(ox + dx * C + 20, oy - dz + 10, oy + dy * S, "T = " + nf(Tv, 2) + " m", BLUE, "r");
        s += T(ox - 54, oy + 22, "b×h = " + Math.round(b * 100) + "×" + Math.round(h * 100) + " cm", "middle", INK, 10.5);
        return '<svg viewBox="0 0 ' + W + " " + H + '">' + s + "</svg>";
      }
    },

    balok: {
      id: "balok",
      group: "Struktur Beton",
      name: "Balok / Sloof Beton Bertulang",
      basisUnit: "m³",
      legend: [["ink", "Beton"], ["red", "Tul. Atas/Bawah"], ["blue", "Sengkang"], ["yellow", "Bekisting (3 sisi)"]],
      defaults: { b: 0.25, h: 0.45, L: 4.50, jml: 1, na: 3, nb: 3, d: 13, t: 8, s: 150 },
      fields: [
        { k: "b", l: "Lebar (b)", u: "m", step: 0.05, min: 0.1 },
        { k: "h", l: "Tinggi (h)", u: "m", step: 0.05, min: 0.15 },
        { k: "L", l: "Panjang Bentang (L)", u: "m", step: 0.25, min: 0.5 },
        { k: "jml", l: "Jumlah Balok", u: "bh", step: 1, min: 1 },
        { k: "na", l: "Tul. Atas", u: "btg", step: 1, min: 2 },
        { k: "nb", l: "Tul. Bawah", u: "btg", step: 1, min: 2 },
        { k: "d", l: "Dia. Utama (D)", u: "mm", step: 1, min: 8 },
        { k: "s", l: "Jarak Sengkang", u: "mm", step: 25, min: 50 }
      ],
      calc: function (p) {
        var b = +p.b || 0.25, h = +p.h || 0.45, Lv = +p.L || 4.5, jml = Math.max(1, +p.jml || 1);
        var na = +p.na || 3, nb = +p.nb || 3, d = +p.d || 13, t = +p.t || 8, sp = Math.max(0.05, (+p.s || 150) / 1000);
        var vol1 = b * h * Lv;
        var bek1 = (b + 2 * h) * Lv;
        var wUtama = (na + nb) * (Lv + 0.5) * (0.006165 * d * d);
        var nSeng = Math.ceil(Lv / sp) + 1;
        var kelSeng = 2 * (Math.max(0.05, b - 0.06) + Math.max(0.05, h - 0.06)) + 0.15;
        var besi1 = wUtama + nSeng * kelSeng * (0.006165 * t * t);
        return {
          summary: "Balok " + Math.round(b * 100) + "×" + Math.round(h * 100) + " cm, L=" + nf(Lv, 2) + " m",
          rows: [
            { label: "Beton Balok / Sloof", unit: "m³", koef: 1.000, total: r3(vol1 * jml), primary: true, ahspGroup: "bahan", note: nf(vol1, 3) + " m³/unit" },
            { label: "Bekisting (Bawah + 2 Sisi)", unit: "m²", koef: r3(vol1 ? bek1 / vol1 : 0), total: r2(bek1 * jml), ahspGroup: "bahan", note: nf(vol1 ? bek1 / vol1 : 0, 2) + " m²/m³ beton" },
            { label: "Besi Tulangan Total", unit: "kg", koef: r2(vol1 ? besi1 / vol1 : 0), total: r2(besi1 * jml), ahspGroup: "bahan", note: nf(vol1 ? besi1 / vol1 : 0, 1) + " kg/m³ beton" }
          ],
          bvRows: [
            { lokasi: "Balok " + Math.round(b * 100) + "×" + Math.round(h * 100) + " cm", bentuk: "persegi", sign: 1, jml: jml, p: Lv, l: b, t: h, catatan: "Beton m³" }
          ]
        };
      },
      svg: function (p, view) {
        var W = 320, H = 210, b = +p.b || 0.25, h = +p.h || 0.45, Lv = +p.L || 4.5;
        var s = "";
        if (view === "sec") {
          var sc = Math.min(110 / b, 130 / h), bw = b * sc, bh = h * sc, x = (W - bw) / 2, y = (H - bh) / 2;
          s += R(x, y, bw, bh, FILL1, INK, 1.6) + R(x + 9, y + 9, bw - 18, bh - 18, "none", BLUE, 2, 'rx="3"');
          var na = Math.max(2, +p.na || 3), nb = Math.max(2, +p.nb || 3);
          for (var i = 0; i < na; i++) s += '<circle cx="' + r2(x + 12 + (bw - 24) * i / (na - 1)) + '" cy="' + r2(y + 12) + '" r="3.4" fill="' + RED + '"/>';
          for (var j = 0; j < nb; j++) s += '<circle cx="' + r2(x + 12 + (bw - 24) * j / (nb - 1)) + '" cy="' + r2(y + bh - 12) + '" r="3.4" fill="' + RED + '"/>';
          s += dimH(x, x + bw, y - 12, "b=" + Math.round(b * 100) + "cm", BLUE);
          s += dimV(x + bw + 12, y, y + bh, "h=" + Math.round(h * 100) + "cm", BLUE, "r");
          return '<svg viewBox="0 0 ' + W + " " + H + '">' + s + "</svg>";
        }
        s += isoBox(80, 128, 125, 34, 52, FILL1, FILL2, FILL3, INK);
        // Rebar lines along beam
        s += L(120, 118, 212, 164, RED, 2) + L(120, 88, 212, 134, RED, 2);
        [140, 160, 180, 200].forEach(function (xx) {
          var dy2 = (xx - 120) * 0.5;
          s += L(xx, 86 + dy2, xx, 120 + dy2, BLUE, 1.5);
        });
        s += dimH(80, 222, 192, "L = " + nf(Lv, 2) + " m", BLUE);
        s += T(242, 110, Math.round(b * 100) + "×" + Math.round(h * 100) + " cm", "start", INK, 10.5);
        return '<svg viewBox="0 0 ' + W + " " + H + '">' + s + "</svg>";
      }
    },

    pelat: {
      id: "pelat",
      group: "Struktur Beton",
      name: "Pelat Lantai / Dak Beton",
      basisUnit: "m³",
      legend: [["ink", "Pelat Beton"], ["red", "Wiremesh / Tulangan"], ["blue", "Dimensi"], ["yellow", "Bekisting Bawah"]],
      defaults: { P: 4.0, L: 3.0, t: 0.12, jml: 1, d: 8, sp: 150, lapis: 2 },
      fields: [
        { k: "P", l: "Panjang (P)", u: "m", step: 0.25, min: 0.5 },
        { k: "L", l: "Lebar (L)", u: "m", step: 0.25, min: 0.5 },
        { k: "t", l: "Tebal Pelat (t)", u: "m", step: 0.01, min: 0.07 },
        { k: "jml", l: "Jumlah Panel", u: "bh", step: 1, min: 1 },
        { k: "d", l: "Dia. Besi", u: "mm", step: 1, min: 6 },
        { k: "sp", l: "Jarak Tulangan", u: "mm", step: 25, min: 100 },
        { k: "lapis", l: "Jumlah Lapis", u: "lapis", step: 1, min: 1, max: 2 }
      ],
      calc: function (p) {
        var P = +p.P || 4, Lv = +p.L || 3, t = +p.t || 0.12, jml = Math.max(1, +p.jml || 1);
        var d = +p.d || 8, sp = Math.max(0.05, (+p.sp || 150) / 1000), lapis = Math.max(1, +p.lapis || 2);
        var area1 = P * Lv, vol1 = area1 * t;
        var lenPerM2 = (2 / sp) * lapis;
        var besiPerM2 = lenPerM2 * (0.006165 * d * d);
        var besi1 = besiPerM2 * area1;
        return {
          summary: "Pelat " + nf(P, 2) + "×" + nf(Lv, 2) + " m, t=" + Math.round(t * 100) + " cm",
          rows: [
            { label: "Beton Pelat Lantai", unit: "m³", koef: 1.000, total: r3(vol1 * jml), primary: true, ahspGroup: "bahan", note: nf(vol1, 3) + " m³/panel" },
            { label: "Bekisting Bawah Pelat", unit: "m²", koef: r3(t ? 1 / t : 0), total: r2(area1 * jml), ahspGroup: "bahan", note: nf(t ? 1 / t : 0, 2) + " m²/m³ beton" },
            { label: "Besi Tulangan / Wiremesh", unit: "kg", koef: r2(vol1 ? besi1 / vol1 : 0), total: r2(besi1 * jml), ahspGroup: "bahan", note: nf(besiPerM2, 2) + " kg/m² (" + nf(vol1 ? besi1 / vol1 : 0, 1) + " kg/m³)" }
          ],
          bvRows: [
            { lokasi: "Pelat Beton " + nf(P, 2) + "×" + nf(Lv, 2) + " t=" + Math.round(t * 100) + "cm", bentuk: "persegi", sign: 1, jml: jml, p: P, l: Lv, t: t, catatan: "Beton pelat m³" }
          ]
        };
      },
      svg: function (p, view) {
        var W = 320, H = 210, Pv = +p.P || 4, Lv = +p.L || 3, tv = +p.t || 0.12;
        var s = "";
        if (view === "sec") {
          s += R(50, 95, 220, 28, FILL1, INK, 1.5);
          s += L(56, 102, 264, 102, RED, 1.6) + L(56, 116, 264, 116, RED, 1.6);
          s += R(50, 123, 220, 6, YELLOW_FILL, YELLOW, 1.2);
          s += dimH(50, 270, 74, "P = " + nf(Pv, 2) + " m", BLUE);
          s += dimV(280, 95, 123, "t=" + Math.round(tv * 100) + "cm", BLUE, "r");
          s += T(160, 146, "Bekisting Bawah", "middle", YELLOW, 10.5);
          return '<svg viewBox="0 0 ' + W + " " + H + '">' + s + "</svg>";
        }
        s += isoBox(160, 120, 105, 78, 18, FILL1, FILL2, FILL3, INK);
        // Mesh grid lines on top (Red)
        var C = 0.866, S = 0.5;
        for (var i = 1; i <= 4; i++) {
          var f = i * 20;
          s += L(160 + f * C, 120 + f * S - 18, 160 + (f - 78) * C, 120 + (f + 78) * S - 18, RED, 0.9, 'opacity="0.7"');
        }
        for (var j = 1; j <= 3; j++) {
          var g = j * 20;
          s += L(160 - g * C, 120 + g * S - 18, 160 + (105 - g) * C, 120 + (105 + g) * S - 18, RED, 0.9, 'opacity="0.7"');
        }
        s += T(235, 152, "P=" + nf(Pv, 2) + "m", "start", BLUE, 10.5);
        s += T(86, 152, "L=" + nf(Lv, 2) + "m", "end", BLUE, 10.5);
        s += T(160, 192, "Tebal t = " + Math.round(tv * 100) + " cm", "middle", INK, 10.5);
        return '<svg viewBox="0 0 ' + W + " " + H + '">' + s + "</svg>";
      }
    },

    footplate: {
      id: "footplate",
      group: "Pondasi",
      name: "Pondasi Footplate + Galian",
      basisUnit: "m³",
      legend: [["ink", "Beton Footplate"], ["red", "Tulangan"], ["yellow", "Pasir & Lantai Kerja"], ["blue", "Galian Tanah"]],
      defaults: { B: 1.20, L: 1.20, t: 0.30, Df: 1.50, jml: 1, d: 13, sp: 150 },
      fields: [
        { k: "B", l: "Lebar Telapak (B)", u: "m", step: 0.1, min: 0.5 },
        { k: "L", l: "Panjang Telapak (L)", u: "m", step: 0.1, min: 0.5 },
        { k: "t", l: "Tebal Telapak (t)", u: "m", step: 0.05, min: 0.15 },
        { k: "Df", l: "Kedalaman Galian", u: "m", step: 0.1, min: 0.5 },
        { k: "jml", l: "Jumlah Titik", u: "bh", step: 1, min: 1 },
        { k: "d", l: "Dia. Tulangan", u: "mm", step: 1, min: 10 }
      ],
      calc: function (p) {
        var B = +p.B || 1.2, Lv = +p.L || 1.2, t = +p.t || 0.3, Df = +p.Df || 1.5, jml = Math.max(1, +p.jml || 1);
        var d = +p.d || 13, sp = 0.15;
        var beton1 = B * Lv * t;
        var galian1 = (B + 0.4) * (Lv + 0.4) * Df;
        var pasir1 = (B + 0.2) * (Lv + 0.2) * 0.10;
        var lc1 = (B + 0.1) * (Lv + 0.1) * 0.05;
        var bek1 = 2 * (B + Lv) * t;
        var besi1 = ((Math.ceil(B / sp) + 1) * Lv + (Math.ceil(Lv / sp) + 1) * B) * 2 * (0.006165 * d * d);
        return {
          summary: "Footplate " + nf(B, 2) + "×" + nf(Lv, 2) + "×" + nf(t, 2) + " m (Df=" + nf(Df, 2) + "m)",
          rows: [
            { label: "Beton Footplate", unit: "m³", koef: 1.000, total: r3(beton1 * jml), primary: true, ahspGroup: "bahan", note: nf(beton1, 3) + " m³/titik" },
            { label: "Galian Tanah (+20cm ruang kerja)", unit: "m³", koef: r3(beton1 ? galian1 / beton1 : 0), total: r3(galian1 * jml), ahspGroup: "upah", note: nf(galian1, 3) + " m³/titik" },
            { label: "Urugan Pasir (t=10cm)", unit: "m³", koef: r3(beton1 ? pasir1 / beton1 : 0), total: r3(pasir1 * jml), ahspGroup: "bahan", note: nf(pasir1, 3) + " m³/titik" },
            { label: "Lantai Kerja (t=5cm)", unit: "m³", koef: r3(beton1 ? lc1 / beton1 : 0), total: r3(lc1 * jml), ahspGroup: "bahan", note: nf(lc1, 3) + " m³/titik" },
            { label: "Bekisting Tepi", unit: "m²", koef: r3(beton1 ? bek1 / beton1 : 0), total: r2(bek1 * jml), ahspGroup: "bahan", note: nf(bek1, 2) + " m²/titik" },
            { label: "Besi Tulangan (2 arah)", unit: "kg", koef: r2(beton1 ? besi1 / beton1 : 0), total: r2(besi1 * jml), ahspGroup: "bahan", note: nf(besi1, 1) + " kg/titik" }
          ],
          bvRows: [
            { lokasi: "Footplate " + nf(B, 2) + "×" + nf(Lv, 2) + " t=" + nf(t, 2), bentuk: "persegi", sign: 1, jml: jml, p: B, l: Lv, t: t, catatan: "Beton telapak m³" }
          ]
        };
      },
      svg: function (p) {
        var W = 320, H = 210, B = +p.B || 1.2, t = +p.t || 0.3, Df = +p.Df || 1.5;
        var s = "";
        // Ground line & excavation box (Blue dashed)
        s += L(25, 42, 295, 42, INK, 1.2);
        s += R(72, 42, 176, 134, "none", BLUE, 1.3, 'stroke-dasharray="5 3"');
        // Sand & lean concrete (Yellow)
        s += R(86, 166, 148, 10, YELLOW_FILL, YELLOW, 1.1);
        s += R(92, 159, 136, 7, FILL3, INK, 0.9);
        // Footing slab + pedestal
        s += R(96, 132, 128, 27, FILL1, INK, 1.5);
        s += R(144, 42, 32, 90, FILL2, INK, 1.4);
        // Rebar (Red)
        s += L(102, 152, 218, 152, RED, 2) + L(150, 35, 150, 152, RED, 1.6) + L(170, 35, 170, 152, RED, 1.6);
        s += dimH(96, 224, 192, "B = " + nf(B, 2) + " m", BLUE);
        s += dimV(256, 42, 176, "Df=" + nf(Df, 2) + "m", BLUE, "r");
        s += dimV(64, 132, 159, "t=" + nf(t, 2), RED, "l");
        return '<svg viewBox="0 0 ' + W + " " + H + '">' + s + "</svg>";
      }
    },

    batukali: {
      id: "batukali",
      group: "Pondasi",
      name: "Pondasi Batu Kali (Trapesium)",
      basisUnit: "m³",
      legend: [["ink", "Batu Kali (Trapesium)"], ["yellow", "Aanstamping & Pasir"], ["blue", "Dimensi a, b, T"]],
      defaults: { a: 0.30, b: 0.70, T: 0.80, P: 12.0, jml: 1 },
      fields: [
        { k: "a", l: "Lebar Atas (a)", u: "m", step: 0.05, min: 0.2 },
        { k: "b", l: "Lebar Bawah (b)", u: "m", step: 0.05, min: 0.3 },
        { k: "T", l: "Tinggi Pondasi (T)", u: "m", step: 0.05, min: 0.3 },
        { k: "P", l: "Panjang Total (P)", u: "m", step: 0.5, min: 1 },
        { k: "jml", l: "Jumlah Ruas", u: "bh", step: 1, min: 1 }
      ],
      calc: function (p) {
        var a = +p.a || 0.3, b = +p.b || 0.7, Tv = +p.T || 0.8, Pv = +p.P || 12, jml = Math.max(1, +p.jml || 1);
        var areaTrap = 0.5 * (a + b) * Tv;
        var vol1 = areaTrap * Pv;
        var aanst1 = (b + 0.1) * 0.20 * Pv;
        var pasir1 = (b + 0.1) * 0.10 * Pv;
        var galian1 = (b + 0.3) * (Tv + 0.3) * Pv;
        return {
          summary: "Trapesium ½(" + nf(a, 2) + "+" + nf(b, 2) + ")×" + nf(Tv, 2) + " = " + nf(areaTrap, 3) + " m²/m'",
          rows: [
            { label: "Pasangan Batu Kali", unit: "m³", koef: r3(areaTrap), total: r3(vol1 * jml), primary: true, ahspGroup: "bahan", note: nf(areaTrap, 3) + " m³ per 1 m' panjang" },
            { label: "Aanstamping / Batu Kosong (t=20cm)", unit: "m³", koef: r3((b + 0.1) * 0.2), total: r3(aanst1 * jml), ahspGroup: "bahan", note: "Per 1 m' panjang" },
            { label: "Urugan Pasir Bawah (t=10cm)", unit: "m³", koef: r3((b + 0.1) * 0.1), total: r3(pasir1 * jml), ahspGroup: "bahan", note: "Per 1 m' panjang" },
            { label: "Galian Tanah Pondasi", unit: "m³", koef: r3((b + 0.3) * (Tv + 0.3)), total: r3(galian1 * jml), ahspGroup: "upah", note: "Per 1 m' panjang" }
          ],
          bvRows: [
            { lokasi: "Pondasi Batu Kali (P=" + nf(Pv, 2) + " m)", bentuk: "trapesium", sign: 1, jml: r3(Pv * jml), p: a, l: b, t: Tv, catatan: "Jml=Panjang, P=a, L=b, T=Tinggi" }
          ]
        };
      },
      svg: function (p) {
        var W = 320, H = 210, a = +p.a || 0.3, b = +p.b || 0.7, Tv = +p.T || 0.8;
        var sc = Math.min(140 / Math.max(b, 0.5), 95 / Math.max(Tv, 0.4));
        var wa = a * sc, wb = b * sc, ht = Tv * sc, cx = W / 2, yTop = 58, yBot = yTop + ht;
        var s = "";
        s += P([[cx - wa / 2, yTop], [cx + wa / 2, yTop], [cx + wb / 2, yBot], [cx - wb / 2, yBot]], FILL2, INK, 1.5);
        // Aanstamping & pasir (Yellow)
        s += R(cx - wb / 2 - 8, yBot, wb + 16, 16, FILL3, INK, 1.1);
        s += R(cx - wb / 2 - 8, yBot + 16, wb + 16, 8, YELLOW_FILL, YELLOW, 1.1);
        s += dimH(cx - wa / 2, cx + wa / 2, yTop - 12, "a = " + nf(a, 2) + " m", BLUE);
        s += dimH(cx - wb / 2, cx + wb / 2, yBot + 38, "b = " + nf(b, 2) + " m", BLUE);
        s += dimV(cx + wb / 2 + 18, yTop, yBot, "T = " + nf(Tv, 2) + " m", BLUE, "r");
        return '<svg viewBox="0 0 ' + W + " " + H + '">' + s + "</svg>";
      }
    },

    dinding: {
      id: "dinding",
      group: "Arsitektur",
      name: "Dinding Bata, Plester & Bukaan (−)",
      basisUnit: "m²",
      legend: [["ink", "Dinding Bersih (+)"], ["red", "Pengurang Bukaan (−)"], ["blue", "Dimensi P × T"]],
      defaults: { P: 5.0, T: 3.20, jml: 1, lb: 0.90, tb: 2.10, nb: 1 },
      fields: [
        { k: "P", l: "Panjang Dinding (P)", u: "m", step: 0.25, min: 0.5 },
        { k: "T", l: "Tinggi Dinding (T)", u: "m", step: 0.1, min: 0.5 },
        { k: "jml", l: "Jumlah Bidang", u: "bh", step: 1, min: 1 },
        { k: "nb", l: "Jml Bukaan (−)", u: "bh", step: 1, min: 0 },
        { k: "lb", l: "Lebar Bukaan", u: "m", step: 0.1, min: 0 },
        { k: "tb", l: "Tinggi Bukaan", u: "m", step: 0.1, min: 0 }
      ],
      calc: function (p) {
        var Pv = +p.P || 5, Tv = +p.T || 3.2, jml = Math.max(1, +p.jml || 1);
        var nb = Math.max(0, +p.nb || 0), lb = +p.lb || 0, tb = +p.tb || 0;
        var kotor = Pv * Tv * jml;
        var bukaan = nb * lb * tb;
        var bersih = Math.max(0, kotor - bukaan);
        return {
          summary: "Kotor " + nf(kotor, 2) + " − Bukaan " + nf(bukaan, 2) + " = " + nf(bersih, 2) + " m²",
          rows: [
            { label: "Pasangan Dinding Bersih", unit: "m²", koef: 1.000, total: r2(bersih), primary: true, ahspGroup: "bahan", note: "Netto setelah pengurang bukaan" },
            { label: "Plesteran (2 sisi)", unit: "m²", koef: 2.000, total: r2(bersih * 2), ahspGroup: "bahan", note: "2 × luas dinding bersih" },
            { label: "Acian & Pengecatan (2 sisi)", unit: "m²", koef: 2.000, total: r2(bersih * 2), ahspGroup: "bahan", note: "2 × luas dinding bersih" },
            { label: "Kebutuhan Bata Ringan (60×20)", unit: "bh", koef: 8.33, total: Math.ceil(bersih * 8.33), ahspGroup: "bahan", note: "Koef ~8,33 bh/m²" },
            { label: "Kebutuhan Bata Merah", unit: "bh", koef: 70.0, total: Math.ceil(bersih * 70), ahspGroup: "bahan", note: "Koef ~70 bh/m²" }
          ],
          bvRows: [
            { lokasi: "Dinding (" + nf(Pv, 2) + "×" + nf(Tv, 2) + ")", bentuk: "persegi", sign: 1, jml: jml, p: Pv, l: Tv, t: "", catatan: "Luas kotor m²" }
          ].concat(nb > 0 && lb > 0 && tb > 0 ? [
            { lokasi: "Pengurang Bukaan Pintu/Jendela", bentuk: "persegi", sign: -1, jml: nb, p: lb, l: tb, t: "", catatan: "Pengurang (−)" }
          ] : [])
        };
      },
      svg: function (p) {
        var W = 320, H = 210, Pv = +p.P || 5, Tv = +p.T || 3.2, nb = Math.max(0, +p.nb || 0), lb = +p.lb || 0, tb = +p.tb || 0;
        var sc = Math.min(220 / Math.max(Pv, 1), 125 / Math.max(Tv, 1));
        var bw = Pv * sc, bh = Tv * sc, x = (W - bw) / 2, y = (H - bh) / 2 + 6;
        var s = R(x, y, bw, bh, FILL1, INK, 1.5);
        // Subtle masonry lines
        for (var yy = y + 14; yy < y + bh - 4; yy += 14) s += L(x, yy, x + bw, yy, "#d4d4d0", 0.7);
        if (nb > 0 && lb > 0 && tb > 0) {
          var ow = Math.min(bw * 0.7, lb * sc), oh = Math.min(bh - 6, tb * sc);
          var ox = x + (bw - ow) / 2, oy = y + bh - oh;
          s += R(ox, oy, ow, oh, RED_FILL, RED, 1.5, 'stroke-dasharray="4 3"');
          s += L(ox, oy, ox + ow, oy + oh, RED, 0.9) + L(ox + ow, oy, ox, oy + oh, RED, 0.9);
          s += T(ox + ow / 2, oy + oh / 2, "−" + nb + "×(" + nf(lb, 1) + "×" + nf(tb, 1) + ")", "middle", RED, 10);
        }
        s += dimH(x, x + bw, y - 12, "P = " + nf(Pv, 2) + " m", BLUE);
        s += dimV(x + bw + 12, y, y + bh, "T = " + nf(Tv, 2) + " m", BLUE, "r");
        return '<svg viewBox="0 0 ' + W + " " + H + '">' + s + "</svg>";
      }
    },

    keramik: {
      id: "keramik",
      group: "Arsitektur",
      name: "Lantai Keramik / Granit + Plint",
      basisUnit: "m²",
      legend: [["ink", "Grid Ubin"], ["blue", "Dimensi Ruang"], ["yellow", "Plint Keliling"]],
      defaults: { P: 4.0, L: 3.5, ubin: 60, waste: 5, jml: 1 },
      fields: [
        { k: "P", l: "Panjang Ruang (P)", u: "m", step: 0.25, min: 0.5 },
        { k: "L", l: "Lebar Ruang (L)", u: "m", step: 0.25, min: 0.5 },
        { k: "ubin", l: "Ukuran Ubin", u: "cm", type: "select", opts: [[30, "30×30 cm"], [40, "40×40 cm"], [60, "60×60 cm"], [80, "80×80 cm"], [100, "100×100 cm"]] },
        { k: "waste", l: "Waste Potongan", u: "%", step: 1, min: 0, max: 25 },
        { k: "jml", l: "Jumlah Ruang", u: "bh", step: 1, min: 1 }
      ],
      calc: function (p) {
        var Pv = +p.P || 4, Lv = +p.L || 3.5, ub = (+p.ubin || 60) / 100, wst = 1 + (+p.waste || 5) / 100, jml = Math.max(1, +p.jml || 1);
        var area = Pv * Lv, areaW = area * wst, kpgPerM2 = (1 / (ub * ub)) * wst, plint = 2 * (Pv + Lv);
        return {
          summary: "Luas " + nf(area, 2) + " m² (+" + (+p.waste || 5) + "% waste = " + nf(areaW, 2) + " m²)",
          rows: [
            { label: "Lantai Keramik / Granit", unit: "m²", koef: r3(wst), total: r2(areaW * jml), primary: true, ahspGroup: "bahan", note: "Termasuk waste " + (+p.waste || 5) + "%" },
            { label: "Keping Ubin " + (+p.ubin || 60) + "×" + (+p.ubin || 60), unit: "bh", koef: r2(kpgPerM2), total: Math.ceil(kpgPerM2 * area * jml), ahspGroup: "bahan", note: nf(kpgPerM2, 2) + " bh/m²" },
            { label: "Plint Keliling Dinding", unit: "m'", koef: r2(area ? plint / area : 0), total: r2(plint * jml), ahspGroup: "bahan", note: "Keliling 2×(P+L)" },
            { label: "Perekat / Semen Mortar", unit: "kg", koef: 5.5, total: r2(5.5 * area * jml), ahspGroup: "bahan", note: "~5,5 kg/m²" }
          ],
          bvRows: [
            { lokasi: "Lantai Ruang (" + nf(Pv, 2) + "×" + nf(Lv, 2) + ")", bentuk: "persegi", sign: 1, jml: jml, p: Pv, l: Lv, t: "", catatan: "Ubin " + (+p.ubin || 60) + "×" + (+p.ubin || 60) }
          ]
        };
      },
      svg: function (p) {
        var W = 320, H = 210, Pv = +p.P || 4, Lv = +p.L || 3.5, ub = (+p.ubin || 60) / 100;
        var sc = Math.min(200 / Math.max(Pv, 1), 130 / Math.max(Lv, 1));
        var bw = Pv * sc, bh = Lv * sc, x = (W - bw) / 2, y = (H - bh) / 2 + 4;
        var s = R(x, y, bw, bh, FILL1, YELLOW, 3);
        var step = Math.max(12, ub * sc);
        for (var xx = x + step; xx < x + bw - 2; xx += step) s += L(xx, y, xx, y + bh, "#999", 0.7);
        for (var yy = y + step; yy < y + bh - 2; yy += step) s += L(x, yy, x + bw, yy, "#999", 0.7);
        s += dimH(x, x + bw, y - 12, "P = " + nf(Pv, 2) + " m", BLUE);
        s += dimV(x + bw + 12, y, y + bh, "L = " + nf(Lv, 2) + " m", BLUE, "r");
        return '<svg viewBox="0 0 ' + W + " " + H + '">' + s + "</svg>";
      }
    },

    plafon: {
      id: "plafon",
      group: "Arsitektur",
      name: "Plafon Gypsum / PVC & Rangka Hollow",
      basisUnit: "m²",
      legend: [["ink", "Papan Plafon"], ["red", "Rangka Utama (60cm)"], ["blue", "Rangka Pembagi"], ["yellow", "List Profil"]],
      defaults: { P: 4.0, L: 3.5, jml: 1 },
      fields: [
        { k: "P", l: "Panjang Ruang (P)", u: "m", step: 0.25, min: 0.5 },
        { k: "L", l: "Lebar Ruang (L)", u: "m", step: 0.25, min: 0.5 },
        { k: "jml", l: "Jumlah Ruang", u: "bh", step: 1, min: 1 }
      ],
      calc: function (p) {
        var Pv = +p.P || 4, Lv = +p.L || 3.5, jml = Math.max(1, +p.jml || 1);
        var area = Pv * Lv, list = 2 * (Pv + Lv);
        return {
          summary: "Plafon " + nf(Pv, 2) + "×" + nf(Lv, 2) + " m = " + nf(area, 2) + " m²",
          rows: [
            { label: "Luas Plafon", unit: "m²", koef: 1.000, total: r2(area * jml), primary: true, ahspGroup: "bahan", note: "Luas bersih" },
            { label: "Papan Gypsum (1,2×2,4m)", unit: "lbr", koef: 0.364, total: Math.ceil(area * 0.364 * jml), ahspGroup: "bahan", note: "Koef SNI 0,364 lbr/m²" },
            { label: "Rangka Hollow 4×4 & 2×4", unit: "m'", koef: 4.000, total: r2(area * 4 * jml), ahspGroup: "bahan", note: "~4,0 m'/m² (" + Math.ceil(area * jml) + " btg @4m)" },
            { label: "List Profil Keliling", unit: "m'", koef: r2(area ? list / area : 0), total: r2(list * jml), ahspGroup: "bahan", note: "2×(P+L)" }
          ],
          bvRows: [
            { lokasi: "Plafon Ruang (" + nf(Pv, 2) + "×" + nf(Lv, 2) + ")", bentuk: "persegi", sign: 1, jml: jml, p: Pv, l: Lv, t: "", catatan: "Luas plafon m²" }
          ]
        };
      },
      svg: function (p) {
        var W = 320, H = 210, Pv = +p.P || 4, Lv = +p.L || 3.5;
        var sc = Math.min(200 / Math.max(Pv, 1), 130 / Math.max(Lv, 1));
        var bw = Pv * sc, bh = Lv * sc, x = (W - bw) / 2, y = (H - bh) / 2 + 4;
        var s = R(x, y, bw, bh, FILL1, YELLOW, 2.8);
        for (var xx = x + 22; xx < x + bw - 4; xx += 22) s += L(xx, y, xx, y + bh, RED, 1.1);
        for (var yy = y + 36; yy < y + bh - 4; yy += 36) s += L(x, yy, x + bw, yy, BLUE, 0.9, 'stroke-dasharray="4 3"');
        s += dimH(x, x + bw, y - 12, "P = " + nf(Pv, 2) + " m", BLUE);
        s += dimV(x + bw + 12, y, y + bh, "L = " + nf(Lv, 2) + " m", BLUE, "r");
        return '<svg viewBox="0 0 ' + W + " " + H + '">' + s + "</svg>";
      }
    },

    atap: {
      id: "atap",
      group: "Atap & Baja",
      name: "Atap Pelana / Bidang Miring",
      basisUnit: "m²",
      legend: [["ink", "Bidang Atap Miring"], ["red", "Kemiringan (α°)"], ["yellow", "Bubungan / Nok"], ["blue", "Bentang & Overstek"]],
      defaults: { B: 8.0, P: 10.0, ov: 0.80, deg: 30, jml: 1 },
      fields: [
        { k: "B", l: "Bentang Bangunan (B)", u: "m", step: 0.5, min: 1 },
        { k: "P", l: "Panjang Atap (P)", u: "m", step: 0.5, min: 1 },
        { k: "ov", l: "Overstek / Tritisan", u: "m", step: 0.1, min: 0 },
        { k: "deg", l: "Sudut Kemiringan (α)", u: "°", step: 2, min: 5, max: 60 },
        { k: "jml", l: "Jumlah Bidang", u: "bh", step: 1, min: 1 }
      ],
      calc: function (p) {
        var B = +p.B || 8, Pv = +p.P || 10, ov = +p.ov || 0.8, deg = +p.deg || 30, jml = Math.max(1, +p.jml || 1);
        var rad = deg * Math.PI / 180, cosA = Math.cos(rad);
        var fMir = 1 / cosA;
        var bTot = B + 2 * ov, pTot = Pv + 2 * ov;
        var miring = bTot * fMir;
        var luas = miring * pTot;
        return {
          summary: "Faktor miring 1/cos(" + deg + "°) = " + nf(fMir, 3) + " · Luas " + nf(luas, 2) + " m²",
          rows: [
            { label: "Penutup & Rangka Atap Miring", unit: "m²", koef: r3(fMir), total: r2(luas * jml), primary: true, ahspGroup: "bahan", note: "Koefisien kemiringan 1/cos(" + deg + "°)" },
            { label: "Bubungan / Nok", unit: "m'", koef: r3(luas ? pTot / luas : 0), total: r2(pTot * jml), ahspGroup: "bahan", note: "Panjang puncak" },
            { label: "Lisplang Keliling", unit: "m'", koef: r3(luas ? (2 * pTot + 2 * miring) / luas : 0), total: r2((2 * pTot + 2 * miring) * jml), ahspGroup: "bahan", note: "Keliling tepi atap" }
          ],
          bvRows: [
            { lokasi: "Atap Miring α=" + deg + "° (L.miring=" + nf(miring, 2) + ")", bentuk: "persegi", sign: 1, jml: jml, p: r3(pTot), l: r3(miring), t: "", catatan: "1/cos(" + deg + "°)=" + nf(fMir, 3) }
          ]
        };
      },
      svg: function (p) {
        var W = 320, H = 210, B = +p.B || 8, deg = +p.deg || 30;
        var rad = deg * Math.PI / 180, half = 100, peak = Math.min(82, Math.max(20, half * Math.tan(rad)));
        var cy = 148, cx = W / 2;
        var s = P([[cx - half, cy], [cx, cy - peak], [cx + half, cy]], FILL1, INK, 1.6);
        s += L(cx - half - 14, cy + 8, cx, cy - peak, INK, 2.2) + L(cx + half + 14, cy + 8, cx, cy - peak, INK, 2.2);
        s += '<circle cx="' + cx + '" cy="' + r2(cy - peak) + '" r="4" fill="' + YELLOW + '"/>';
        s += L(cx - half + 20, cy, cx - half + 20, cy - 12, RED, 1.2);
        s += T(cx - half + 34, cy - 10, "α=" + deg + "°", "start", RED, 10.5);
        s += dimH(cx - half, cx + half, cy + 26, "Bentang B = " + nf(B, 2) + " m", BLUE);
        return '<svg viewBox="0 0 ' + W + " " + H + '">' + s + "</svg>";
      }
    },

    baja: {
      id: "baja",
      group: "Atap & Baja",
      name: "Profil Baja WF / H-Beam / CNP",
      basisUnit: "kg",
      legend: [["ink", "Profil Baja"], ["blue", "Dimensi H × B"], ["yellow", "Luas Cat Anti-Karat"]],
      defaults: { prof: "WF 200×100×5.5×8", L: 6.0, jml: 1 },
      fields: [
        { k: "prof", l: "Ukuran Profil", type: "select", full: true, opts: Object.keys(STEEL_PROFILES).map(function (k) { return [k, k + " (" + STEEL_PROFILES[k].kgm + " kg/m)"]; }) },
        { k: "L", l: "Panjang Batang (L)", u: "m", step: 0.5, min: 0.5 },
        { k: "jml", l: "Jumlah Batang", u: "btg", step: 1, min: 1 }
      ],
      calc: function (p) {
        var pk = STEEL_PROFILES[p.prof] ? p.prof : "WF 200×100×5.5×8";
        var pr = STEEL_PROFILES[pk], Lv = +p.L || 6, jml = Math.max(1, +p.jml || 1);
        var kg1 = pr.kgm * Lv, cat1 = pr.perim * Lv;
        return {
          summary: pk + " · Berat satuan " + nf(pr.kgm, 2) + " kg/m'",
          rows: [
            { label: "Berat Baja " + pk, unit: "kg", koef: pr.kgm, total: r2(kg1 * jml), primary: true, ahspGroup: "bahan", note: nf(pr.kgm, 2) + " kg per 1 m'" },
            { label: "Pengecatan Zinc Chromate", unit: "m²", koef: r3(pr.perim), total: r2(cat1 * jml), ahspGroup: "bahan", note: nf(pr.perim, 2) + " m² per 1 m'" }
          ],
          bvRows: [
            { lokasi: "Baja " + pk + " (L=" + nf(Lv, 2) + " m)", bentuk: "persegi", sign: 1, jml: jml, p: Lv, l: pr.kgm, t: "", catatan: "L × " + pr.kgm + " kg/m'" }
          ]
        };
      },
      svg: function (p) {
        var W = 320, H = 210, pk = STEEL_PROFILES[p.prof] ? p.prof : "WF 200×100×5.5×8", pr = STEEL_PROFILES[pk];
        var isC = pk.indexOf("CNP") === 0;
        var sc = Math.min(115 / pr.H, 100 / pr.B);
        var bh = pr.H * sc, bw = pr.B * sc, tf = Math.max(6, pr.tf * sc * 1.4), tw = Math.max(5, pr.tw * sc * 1.4);
        var cx = W / 2, cy = H / 2;
        var s = "";
        if (isC) {
          var x = cx - bw / 2, y = cy - bh / 2;
          s += R(x, y, tw, bh, FILL2, INK, 1.4) + R(x, y, bw, tf, FILL2, INK, 1.4) + R(x, y + bh - tf, bw, tf, FILL2, INK, 1.4);
          s += R(x + bw - tf, y, tf, Math.min(bh * 0.25, 18), FILL2, INK, 1.4) + R(x + bw - tf, y + bh - Math.min(bh * 0.25, 18), tf, Math.min(bh * 0.25, 18), FILL2, INK, 1.4);
        } else {
          s += R(cx - bw / 2, cy - bh / 2, bw, tf, FILL2, INK, 1.4);
          s += R(cx - bw / 2, cy + bh / 2 - tf, bw, tf, FILL2, INK, 1.4);
          s += R(cx - tw / 2, cy - bh / 2 + tf, tw, bh - 2 * tf, FILL3, INK, 1.4);
        }
        s += dimH(cx - bw / 2, cx + bw / 2, cy - bh / 2 - 12, "B=" + pr.B + " mm", BLUE);
        s += dimV(cx + bw / 2 + 14, cy - bh / 2, cy + bh / 2, "H=" + pr.H + " mm", BLUE, "r");
        s += T(cx, cy + bh / 2 + 22, pr.kgm + " kg/m' · L=" + nf(+p.L || 6, 2) + " m", "middle", YELLOW, 10.5);
        return '<svg viewBox="0 0 ' + W + " " + H + '">' + s + "</svg>";
      }
    },

    geometri: {
      id: "geometri",
      group: "Geometri Dasar (Live Baris)",
      name: "Geometri Dasar (P×L×T / Segitiga / Trapesium / Lingkaran)",
      basisUnit: "vol",
      legend: [["ink", "Bidang / Volume"], ["blue", "Dimensi P, L, T"], ["red", "Tanda Pengurang (−)"]],
      defaults: { bentuk: "persegi", p: 4.0, l: 3.0, t: 0.15, jml: 1, sign: 1 },
      fields: [
        { k: "bentuk", l: "Bentuk Geometri", type: "select", full: true, opts: [["persegi", "Standar / Balok (P × L × T)"], ["segitiga", "Segitiga (½ × P × L × T)"], ["trapesium", "Trapesium (½(a+b) × T)"], ["lingkaran", "Lingkaran / Silinder (πr² × T)"]] },
        { k: "p", l: "P / Atas (a) / Dia.", u: "m", step: 0.1, min: 0 },
        { k: "l", l: "L / Bawah (b)", u: "m", step: 0.1, min: 0 },
        { k: "t", l: "Tinggi / Tebal (T)", u: "m", step: 0.05, min: 0 },
        { k: "jml", l: "Jumlah", u: "bh", step: 1, min: 1 }
      ],
      calc: function (p) {
        var sh = p.bentuk || "persegi", pv = +p.p || 0, lv = +p.l || 0, tv = +p.t || 0, jml = Math.max(1, +p.jml || 1);
        var v1 = 0;
        if (sh === "segitiga") v1 = 0.5 * (pv || 1) * (lv || 1) * (tv || 1);
        else if (sh === "trapesium") v1 = 0.5 * (pv + lv) * (tv || 1);
        else if (sh === "lingkaran") v1 = Math.PI * (pv / 2) * (pv / 2) * (tv || 1);
        else v1 = (pv || 1) * (lv || 1) * (tv || 1);
        if (!pv && !lv && !tv) v1 = 0;
        return {
          summary: "Volume per unit: " + nf(v1, 3) + " · Total: " + nf(v1 * jml, 3),
          rows: [
            { label: "Volume Geometri (" + sh + ")", unit: "sat", koef: r4(v1), total: r4(v1 * jml), primary: true, ahspGroup: "bahan", note: "Jml × rumus bentuk" }
          ],
          bvRows: [
            { lokasi: "Perhitungan " + sh, bentuk: sh, sign: Number(p.sign) === -1 ? -1 : 1, jml: jml, p: pv || "", l: lv || "", t: tv || "", catatan: "" }
          ]
        };
      },
      svg: function (p) {
        var W = 320, H = 210, sh = p.bentuk || "persegi", pv = +p.p || 0, lv = +p.l || 0, tv = +p.t || 0;
        var isNeg = Number(p.sign) === -1;
        var f1 = isNeg ? RED_FILL : FILL1, st = isNeg ? RED : INK;
        var s = "";
        if (sh === "lingkaran") {
          s += '<circle cx="160" cy="105" r="56" fill="' + f1 + '" stroke="' + st + '" stroke-width="1.6"/>';
          s += L(104, 105, 216, 105, BLUE, 1.3) + T(160, 93, "D = " + nf(pv, 2), "middle", BLUE, 11);
          if (tv) s += T(160, 178, "T = " + nf(tv, 2), "middle", INK, 11);
        } else if (sh === "segitiga") {
          s += P([[85, 155], [235, 155], [160, 52]], f1, st, 1.6);
          s += dimH(85, 235, 174, "P = " + nf(pv, 2), BLUE);
          s += dimV(248, 52, 155, "L = " + nf(lv, 2), BLUE, "r");
        } else if (sh === "trapesium") {
          s += P([[120, 62], [200, 62], [235, 152], [85, 152]], f1, st, 1.6);
          s += dimH(120, 200, 46, "a = " + nf(pv, 2), BLUE);
          s += dimH(85, 235, 172, "b = " + nf(lv, 2), BLUE);
          s += dimV(248, 62, 152, "T = " + nf(tv, 2), BLUE, "r");
        } else {
          s += isoBox(152, 134, 82, 58, tv ? 42 : 10, f1, isNeg ? RED_FILL : FILL2, isNeg ? RED_FILL : FILL3, st);
          s += T(215, 162, "P=" + nf(pv, 2), "start", BLUE, 10.5);
          s += T(96, 162, "L=" + nf(lv, 2), "end", BLUE, 10.5);
          if (tv) s += T(242, 114, "T=" + nf(tv, 2), "start", BLUE, 10.5);
        }
        return '<svg viewBox="0 0 ' + W + " " + H + '">' + s + "</svg>";
      }
    }
  };

  var TEMPLATE_ORDER = ["kusen", "kolom", "balok", "pelat", "footplate", "batukali", "dinding", "keramik", "plafon", "atap", "baja", "geometri"];

  function detectTemplate(name, unit) {
    var s = String(name || "").toLowerCase();
    if (/kusen|pintu|jendela|boven|kaca|aluminium|daun/.test(s)) return "kusen";
    if (/kolom|pedestal|tiang beton/.test(s)) return "kolom";
    if (/balok|sloof|ring\s*balk|lintel/.test(s)) return "balok";
    if (/pelat|plat\s*lantai|dak\s*beton|slab/.test(s)) return "pelat";
    if (/foot\s*plate|footplate|telapak|pile\s*cap|bore\s*pile/.test(s)) return "footplate";
    if (/batu\s*kali|batu\s*belah|aanstamping|turap|talud/.test(s)) return "batukali";
    if (/dinding|bata|hebel|plester|acian|cat\s*tembok|partisi/.test(s)) return "dinding";
    if (/keramik|granit|homogeneous|marmer|ubin|lantai|plint/.test(s)) return "keramik";
    if (/plafon|gypsum|pvc|hollow|rangka\s*plafon/.test(s)) return "plafon";
    if (/atap|genteng|spandek|kuda|bubungan|nok|lisplang|rangka\s*atap/.test(s)) return "atap";
    if (/baja|wf\b|h-?beam|cnp|unp|gording|rafter/.test(s)) return "baja";
    return "geometri";
  }

  /* ---------- Mount Reusable Interactive Widget ---------- */
  function mount(container, opts) {
    opts = opts || {};
    var mode = opts.mode || "bv"; // "bv" | "ahsp"
    var tplId = opts.templateId && TEMPLATES[opts.templateId] ? opts.templateId : detectTemplate(opts.itemName, opts.itemUnit);
    var view = "iso"; // "iso" | "sec"
    var paramsByTpl = {};

    function getParams(id) {
      if (!paramsByTpl[id]) paramsByTpl[id] = Object.assign({}, TEMPLATES[id].defaults);
      return paramsByTpl[id];
    }

    function render() {
      var tpl = TEMPLATES[tplId] || TEMPLATES.geometri;
      var p = getParams(tplId);
      var res = tpl.calc(p);
      var hasSec = tplId === "kusen" || tplId === "kolom" || tplId === "balok" || tplId === "pelat";

      var optHtml = "";
      var groups = {};
      TEMPLATE_ORDER.forEach(function (id) {
        var t = TEMPLATES[id];
        if (!groups[t.group]) groups[t.group] = [];
        groups[t.group].push(t);
      });
      Object.keys(groups).forEach(function (g) {
        optHtml += '<optgroup label="' + esc(g) + '">' + groups[g].map(function (t) {
          return '<option value="' + esc(t.id) + '"' + (t.id === tplId ? " selected" : "") + ">" + esc(t.name) + "</option>";
        }).join("") + "</optgroup>";
      });

      var fieldsHtml = tpl.fields.map(function (f) {
        var val = p[f.k];
        var cls = "dg-field" + (f.full ? " dg-field--full" : "");
        if (f.type === "select") {
          return '<div class="' + cls + '"><label>' + esc(f.l) + (f.u ? "<span>" + esc(f.u) + "</span>" : "") + '</label><select data-dg-p="' + esc(f.k) + '">' +
            f.opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(val) ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join("") +
            "</select></div>";
        }
        return '<div class="' + cls + '"><label>' + esc(f.l) + (f.u ? "<span>" + esc(f.u) + "</span>" : "") + '</label><input type="number" step="' + (f.step || "any") + '"' +
          (f.min != null ? ' min="' + f.min + '"' : "") + (f.max != null ? ' max="' + f.max + '"' : "") +
          ' data-dg-p="' + esc(f.k) + '" value="' + esc(val == null ? "" : val) + '"></div>';
      }).join("");

      var legendHtml = (tpl.legend || []).map(function (lg) {
        return '<span class="dg-leg"><span class="dg-dot dg-dot--' + esc(lg[0]) + '"></span>' + esc(lg[1]) + "</span>";
      }).join("");

      var rowsHtml = res.rows.map(function (r) {
        return '<tr' + (r.primary ? ' class="is-primary"' : "") + ">" +
          "<td>" + esc(r.label) + (r.note ? "<small>" + esc(r.note) + "</small>" : "") + "</td>" +
          '<td class="num"><span class="dg-koef-pill">' + nf(r.koef, r.koef < 10 ? 3 : 2) + " " + esc(r.unit) + "</span></td>" +
          '<td class="num"><strong>' + nf(r.total, 2) + "</strong> " + esc(r.unit) + "</td>" +
        "</tr>";
      }).join("");

      var stageBlock =
        '<div class="dg-stage">' +
          '<div class="dg-stage__tabs">' +
            '<div class="dg-vtabs">' +
              '<button type="button" class="dg-vtab' + (view === "iso" ? " is-on" : "") + '" data-dg-view="iso">Visual / Tampak</button>' +
              (hasSec ? '<button type="button" class="dg-vtab' + (view === "sec" ? " is-on" : "") + '" data-dg-view="sec">Potongan</button>' : "") +
            "</div>" +
            '<span class="dg-stage__badge">' + esc(res.summary) + "</span>" +
          "</div>" +
          '<div class="dg-svg-wrap" data-dg-svg>' + tpl.svg(p, hasSec ? view : "iso") + "</div>" +
          '<div class="dg-legend">' + legendHtml + "</div>" +
        "</div>";

      var outBlock =
        '<div class="dg-out">' +
          '<div class="dg-out__head"><span>Koefisien &amp; Breakdown Volume</span><span class="muted">Acuan / 1 ' + esc(tpl.basisUnit) + "</span></div>" +
          '<table><thead><tr><th>Komponen</th><th class="num">Koef / Sat</th><th class="num">Total</th></tr></thead><tbody data-dg-out>' + rowsHtml + "</tbody></table>" +
        "</div>";

      var actHtml = "";
      if (mode === "bv" && opts.onInsertRows) {
        actHtml = '<div class="dg-actions">' +
          '<button type="button" class="btn btn--primary btn--sm" data-dg-act="insert-bv">+ Masukkan ke Tabel Backup →</button>' +
        "</div>";
      } else if (mode === "ahsp" && opts.onApplyAhsp) {
        actHtml = '<div class="dg-actions">' +
          '<button type="button" class="btn btn--primary btn--sm" data-dg-act="apply-ahsp">+ Masukkan Koefisien ke AHSP</button>' +
        "</div>";
      }

      if (opts.layout === "modal") {
        container.innerHTML =
          '<div class="dg-root">' +
            '<div class="dg-head"><span class="dg-head__title">Panduan Detail &amp; Koefisien Parametrik</span></div>' +
            '<select class="dg-tpl-sel" data-dg-tpl aria-label="Pilih template visual">' + optHtml + "</select>" +
            '<div class="dg-modal-grid">' +
              '<div style="display:flex;flex-direction:column;gap:10px">' + stageBlock + outBlock + actHtml + "</div>" +
              '<div style="display:flex;flex-direction:column;gap:10px"><div class="dg-params">' + fieldsHtml + "</div></div>" +
            "</div>" +
          "</div>";
      } else {
        container.innerHTML =
          '<div class="dg-root">' +
            '<div class="dg-head"><span class="dg-head__title">Panduan Visual &amp; Koefisien</span></div>' +
            '<select class="dg-tpl-sel" data-dg-tpl aria-label="Pilih template visual">' + optHtml + "</select>" +
            stageBlock +
            '<div class="dg-params">' + fieldsHtml + "</div>" +
            outBlock +
            actHtml +
          "</div>";
      }
    }

    function updateLive() {
      var tpl = TEMPLATES[tplId] || TEMPLATES.geometri;
      var p = getParams(tplId);
      var res = tpl.calc(p);
      var hasSec = tplId === "kusen" || tplId === "kolom" || tplId === "balok" || tplId === "pelat";
      var svgWrap = container.querySelector("[data-dg-svg]");
      if (svgWrap) svgWrap.innerHTML = tpl.svg(p, hasSec ? view : "iso");
      var badge = container.querySelector(".dg-stage__badge");
      if (badge) badge.textContent = res.summary;
      var tb = container.querySelector("[data-dg-out]");
      if (tb) {
        tb.innerHTML = res.rows.map(function (r) {
          return '<tr' + (r.primary ? ' class="is-primary"' : "") + ">" +
            "<td>" + esc(r.label) + (r.note ? "<small>" + esc(r.note) + "</small>" : "") + "</td>" +
            '<td class="num"><span class="dg-koef-pill">' + nf(r.koef, r.koef < 10 ? 3 : 2) + " " + esc(r.unit) + "</span></td>" +
            '<td class="num"><strong>' + nf(r.total, 2) + "</strong> " + esc(r.unit) + "</td>" +
          "</tr>";
        }).join("");
      }
    }

    container.addEventListener("change", function (e) {
      var t = e.target;
      if (t.hasAttribute("data-dg-tpl")) {
        tplId = t.value;
        view = "iso";
        render();
        return;
      }
      var pk = t.getAttribute("data-dg-p");
      if (pk) {
        var p = getParams(tplId);
        p[pk] = t.type === "number" ? (t.value === "" ? 0 : Number(t.value)) : t.value;
        updateLive();
      }
    });

    container.addEventListener("input", function (e) {
      var t = e.target;
      var pk = t.getAttribute("data-dg-p");
      if (!pk) return;
      var p = getParams(tplId);
      p[pk] = t.type === "number" ? (t.value === "" ? 0 : Number(t.value)) : t.value;
      updateLive();
    });

    container.addEventListener("click", function (e) {
      var vb = e.target.closest("[data-dg-view]");
      if (vb) {
        view = vb.getAttribute("data-dg-view");
        render();
        return;
      }
      var ab = e.target.closest("[data-dg-act]");
      if (!ab) return;
      var act = ab.getAttribute("data-dg-act");
      var tpl = TEMPLATES[tplId] || TEMPLATES.geometri;
      var res = tpl.calc(getParams(tplId));
      if (act === "insert-bv" && opts.onInsertRows) {
        opts.onInsertRows(res.bvRows || [], tpl);
      } else if (act === "apply-ahsp" && opts.onApplyAhsp) {
        opts.onApplyAhsp(res.rows || [], tpl);
      }
    });

    render();

    return {
      setItemContext: function (itemName, itemUnit) {
        var next = detectTemplate(itemName, itemUnit);
        if (next !== tplId) {
          tplId = next;
          view = "iso";
          render();
        }
      },
      previewGeometryRow: function (row) {
        if (!row) return;
        if (tplId !== "geometri") return;
        var p = getParams("geometri");
        p.bentuk = row.bentuk && row.bentuk !== "manual" ? row.bentuk : "persegi";
        p.p = Number(row.p) || 0;
        p.l = Number(row.l) || 0;
        p.t = Number(row.t) || 0;
        p.jml = Number(row.jml) || 1;
        p.sign = Number(row.sign) === -1 ? -1 : 1;
        // Update inputs & SVG without stealing focus from table
        Object.keys(p).forEach(function (k) {
          var el = container.querySelector('[data-dg-p="' + k + '"]');
          if (el && document.activeElement !== el) el.value = p[k];
        });
        updateLive();
      }
    };
  }

  window.DADetailGuide = {
    TEMPLATES: TEMPLATES,
    detectTemplate: detectTemplate,
    mount: mount
  };
})();
