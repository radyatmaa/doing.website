/* =========================================================
   do/ing architecture — Pembuat kode QR lokal (tanpa CDN)
   Dipakai untuk pemasangan 2FA (URI otpauth://). Mode byte (UTF-8),
   koreksi galat tingkat M, versi 1–40 dipilih otomatis, 8 masker
   dinilai dengan aturan penalti ISO/IEC 18004. Keluaran: matriks
   boolean atau elemen <svg>.
   Pakai: DAQR.svg("teks", { scale: 4, label: "Kode QR ..." })
          DAQR.matrix("teks")  → array baris boolean (true = gelap)
   ========================================================= */
(function () {
  "use strict";

  // Tingkat M: jumlah codeword koreksi per blok & jumlah blok, indeks = versi (0 tidak dipakai).
  var ECC_PER_BLOCK = [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26,
    26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28];
  var NUM_BLOCKS = [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16,
    17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49];
  var FORMAT_ECL_M = 0;   // bit format untuk tingkat M

  /* ---------- Aritmetika GF(2^8), polinom 0x11D ---------- */
  function gfMul(x, y) {
    var z = 0;
    for (var i = 7; i >= 0; i--) {
      z = (z << 1) ^ ((z >>> 7) * 0x11D);
      z ^= ((y >>> i) & 1) * x;
    }
    return z & 0xFF;
  }
  function rsDivisor(degree) {
    var result = [];
    for (var i = 0; i < degree - 1; i++) result.push(0);
    result.push(1);
    var root = 1;
    for (var k = 0; k < degree; k++) {
      for (var j = 0; j < result.length; j++) {
        result[j] = gfMul(result[j], root);
        if (j + 1 < result.length) result[j] ^= result[j + 1];
      }
      root = gfMul(root, 0x02);
    }
    return result;
  }
  function rsRemainder(data, divisor) {
    var result = divisor.map(function () { return 0; });
    data.forEach(function (b) {
      var factor = b ^ result.shift();
      result.push(0);
      divisor.forEach(function (coef, i) { result[i] ^= gfMul(coef, factor); });
    });
    return result;
  }

  /* ---------- Ukuran & kapasitas ---------- */
  function rawDataModules(ver) {
    var r = (16 * ver + 128) * ver + 64;
    if (ver >= 2) {
      var na = Math.floor(ver / 7) + 2;
      r -= (25 * na - 10) * na - 55;
      if (ver >= 7) r -= 36;
    }
    return r;
  }
  function dataCodewords(ver) {
    return Math.floor(rawDataModules(ver) / 8) - ECC_PER_BLOCK[ver] * NUM_BLOCKS[ver];
  }
  function alignPositions(ver) {
    if (ver === 1) return [];
    var size = ver * 4 + 17;
    var na = Math.floor(ver / 7) + 2;
    var step = ver === 32 ? 26 : Math.ceil((ver * 4 + 4) / (na * 2 - 2)) * 2;
    var res = [6];
    for (var pos = size - 7; res.length < na; pos -= step) res.splice(1, 0, pos);
    return res;
  }

  function utf8Bytes(str) {
    var out = [];
    var s = unescape(encodeURIComponent(String(str)));
    for (var i = 0; i < s.length; i++) out.push(s.charCodeAt(i));
    return out;
  }

  /* ---------- Penyusunan bit data (mode byte) ---------- */
  function encodeData(bytes) {
    var ver, ccBits;
    for (ver = 1; ver <= 40; ver++) {
      ccBits = ver <= 9 ? 8 : 16;
      if (4 + ccBits + bytes.length * 8 <= dataCodewords(ver) * 8) break;
    }
    if (ver > 40) throw new Error("Teks terlalu panjang untuk kode QR.");
    var bits = [];
    function put(val, len) { for (var i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); }
    put(0x4, 4);                       // mode byte
    put(bytes.length, ccBits);
    bytes.forEach(function (b) { put(b, 8); });
    var cap = dataCodewords(ver) * 8;
    put(0, Math.min(4, cap - bits.length));   // terminator
    put(0, (8 - bits.length % 8) % 8);
    var words = [];
    for (var i = 0; i < bits.length; i += 8) {
      var w = 0;
      for (var j = 0; j < 8; j++) w = (w << 1) | bits[i + j];
      words.push(w);
    }
    for (var pad = 0xEC; words.length < cap / 8; pad ^= 0xEC ^ 0x11) words.push(pad);
    return { ver: ver, words: words };
  }

  function addEccAndInterleave(ver, data) {
    var numBlocks = NUM_BLOCKS[ver], eccLen = ECC_PER_BLOCK[ver];
    var raw = Math.floor(rawDataModules(ver) / 8);
    var numShort = numBlocks - raw % numBlocks;
    var shortLen = Math.floor(raw / numBlocks);
    var div = rsDivisor(eccLen);
    var blocks = [], k = 0;
    for (var i = 0; i < numBlocks; i++) {
      var dat = data.slice(k, k + shortLen - eccLen + (i < numShort ? 0 : 1));
      k += dat.length;
      var ecc = rsRemainder(dat, div);
      if (i < numShort) dat.push(0);
      blocks.push(dat.concat(ecc));
    }
    var out = [];
    for (var c = 0; c < blocks[0].length; c++) {
      for (var b = 0; b < blocks.length; b++) {
        if (c !== shortLen - eccLen || b >= numShort) out.push(blocks[b][c]);
      }
    }
    return out;
  }

  /* ---------- Matriks ---------- */
  function Grid(ver) {
    this.size = ver * 4 + 17;
    this.mod = [];
    this.fn = [];
    for (var y = 0; y < this.size; y++) {
      this.mod.push(new Array(this.size).fill(false));
      this.fn.push(new Array(this.size).fill(false));
    }
  }
  Grid.prototype.setFn = function (x, y, dark) { this.mod[y][x] = dark; this.fn[y][x] = true; };

  function drawFunctionPatterns(g, ver) {
    var n = g.size, i, dx, dy;
    for (i = 0; i < n; i++) { g.setFn(6, i, i % 2 === 0); g.setFn(i, 6, i % 2 === 0); }
    [[3, 3], [n - 4, 3], [3, n - 4]].forEach(function (c) {
      for (dy = -4; dy <= 4; dy++) for (dx = -4; dx <= 4; dx++) {
        var d = Math.max(Math.abs(dx), Math.abs(dy)), xx = c[0] + dx, yy = c[1] + dy;
        if (xx >= 0 && xx < n && yy >= 0 && yy < n) g.setFn(xx, yy, d !== 2 && d !== 4);
      }
    });
    var pos = alignPositions(ver), last = pos.length - 1;
    pos.forEach(function (px, a) {
      pos.forEach(function (py, b) {
        if ((a === 0 && b === 0) || (a === 0 && b === last) || (a === last && b === 0)) return;
        for (dy = -2; dy <= 2; dy++) for (dx = -2; dx <= 2; dx++) g.setFn(px + dx, py + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      });
    });
    drawFormat(g, 0);
    if (ver >= 7) {
      var rem = ver;
      for (i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
      var bits = (ver << 12) | rem;
      for (i = 0; i < 18; i++) {
        var bit = ((bits >>> i) & 1) === 1, a2 = n - 11 + i % 3, b2 = Math.floor(i / 3);
        g.setFn(a2, b2, bit);
        g.setFn(b2, a2, bit);
      }
    }
  }

  function drawFormat(g, mask) {
    var data = (FORMAT_ECL_M << 3) | mask, rem = data, i, n = g.size;
    for (i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    var bits = ((data << 10) | rem) ^ 0x5412;
    function bit(k) { return ((bits >>> k) & 1) === 1; }
    for (i = 0; i <= 5; i++) g.setFn(8, i, bit(i));
    g.setFn(8, 7, bit(6));
    g.setFn(8, 8, bit(7));
    g.setFn(7, 8, bit(8));
    for (i = 9; i < 15; i++) g.setFn(14 - i, 8, bit(i));
    for (i = 0; i < 8; i++) g.setFn(n - 1 - i, 8, bit(i));
    for (i = 8; i < 15; i++) g.setFn(8, n - 15 + i, bit(i));
    g.setFn(8, n - 8, true);   // modul gelap tetap
  }

  function drawCodewords(g, words) {
    var n = g.size, i = 0, total = words.length * 8;
    for (var right = n - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < n; vert++) {
        for (var j = 0; j < 2; j++) {
          var x = right - j;
          var upward = ((right + 1) & 2) === 0;
          var y = upward ? n - 1 - vert : vert;
          if (!g.fn[y][x] && i < total) {
            g.mod[y][x] = ((words[i >>> 3] >>> (7 - (i & 7))) & 1) === 1;
            i++;
          }
        }
      }
    }
  }

  function maskHit(m, x, y) {
    switch (m) {
      case 0: return (x + y) % 2 === 0;
      case 1: return y % 2 === 0;
      case 2: return x % 3 === 0;
      case 3: return (x + y) % 3 === 0;
      case 4: return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
      case 5: return (x * y) % 2 + (x * y) % 3 === 0;
      case 6: return ((x * y) % 2 + (x * y) % 3) % 2 === 0;
      default: return ((x + y) % 2 + (x * y) % 3) % 2 === 0;
    }
  }
  function applyMask(g, m) {
    for (var y = 0; y < g.size; y++) for (var x = 0; x < g.size; x++) {
      if (!g.fn[y][x] && maskHit(m, x, y)) g.mod[y][x] = !g.mod[y][x];
    }
  }

  /* Penalti ISO/IEC 18004 §7.8.3: N1 deret, N2 blok 2x2, N3 pola mirip finder, N4 keseimbangan. */
  function penalty(g) {
    var n = g.size, m = g.mod, score = 0, x, y;
    function lineScore(get) {
      var s = 0, run = 1, line = [];
      for (var i = 0; i < n; i++) line.push(get(i));
      for (i = 1; i <= n; i++) {
        if (i < n && line[i] === line[i - 1]) { run++; continue; }
        if (run >= 5) s += 3 + (run - 5);
        run = 1;
      }
      // N3: 1:1:3:1:1 dengan 4 modul terang di salah satu sisi (di luar matriks dihitung terang)
      var pat = [true, false, true, true, true, false, true];
      for (i = -4; i + 7 <= n + 4; i++) {
        var okPat = true;
        for (var k = 0; k < 7; k++) {
          var v = (i + k >= 0 && i + k < n) ? line[i + k] : false;
          if (v !== pat[k]) { okPat = false; break; }
        }
        if (!okPat) continue;
        var lightBefore = true, lightAfter = true;
        for (k = 1; k <= 4; k++) {
          if (i - k >= 0 && i - k < n && line[i - k]) lightBefore = false;
          if (i + 6 + k >= 0 && i + 6 + k < n && line[i + 6 + k]) lightAfter = false;
        }
        if (lightBefore || lightAfter) s += 40;
      }
      return s;
    }
    for (y = 0; y < n; y++) score += lineScore(function (i) { return m[y][i]; });
    for (x = 0; x < n; x++) score += lineScore(function (i) { return m[i][x]; });
    for (y = 0; y < n - 1; y++) for (x = 0; x < n - 1; x++) {
      var c = m[y][x];
      if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) score += 3;
    }
    var dark = 0;
    for (y = 0; y < n; y++) for (x = 0; x < n; x++) if (m[y][x]) dark++;
    var total = n * n;
    var k2 = Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1;
    score += Math.max(0, k2) * 10;
    return score;
  }

  function build(text, forceMask) {
    var enc = encodeData(utf8Bytes(text));
    var words = addEccAndInterleave(enc.ver, enc.words);
    var g = new Grid(enc.ver);
    drawFunctionPatterns(g, enc.ver);
    drawCodewords(g, words);
    var best = forceMask, bestScore = Infinity;
    if (best === undefined || best === null) {
      for (var m = 0; m < 8; m++) {
        applyMask(g, m);
        drawFormat(g, m);
        var p = penalty(g);
        if (p < bestScore) { bestScore = p; best = m; }
        applyMask(g, m);   // kembalikan (XOR)
      }
    }
    applyMask(g, best);
    drawFormat(g, best);
    return { version: enc.ver, mask: best, size: g.size, modules: g.mod };
  }

  /** Elemen <svg> hitam-putih dengan zona sunyi 4 modul. */
  function svg(text, opts) {
    opts = opts || {};
    var q = build(text, opts.mask);
    var border = 4, dim = q.size + border * 2, scale = opts.scale || 4;
    var NS = "http://www.w3.org/2000/svg";
    var el = document.createElementNS(NS, "svg");
    el.setAttribute("viewBox", "0 0 " + dim + " " + dim);
    el.setAttribute("width", String(dim * scale));
    el.setAttribute("height", String(dim * scale));
    el.setAttribute("shape-rendering", "crispEdges");
    el.setAttribute("role", "img");
    el.setAttribute("aria-label", opts.label || "Kode QR");
    var bg = document.createElementNS(NS, "rect");
    bg.setAttribute("width", "100%"); bg.setAttribute("height", "100%"); bg.setAttribute("fill", "#ffffff");
    el.appendChild(bg);
    var d = "";
    for (var y = 0; y < q.size; y++) for (var x = 0; x < q.size; x++) {
      if (q.modules[y][x]) d += "M" + (x + border) + " " + (y + border) + "h1v1h-1z";
    }
    var path = document.createElementNS(NS, "path");
    path.setAttribute("d", d);
    path.setAttribute("fill", "#000000");
    el.appendChild(path);
    return el;
  }

  var api = {
    build: build,
    matrix: function (text) { return build(text).modules; },
    svg: svg
  };
  if (typeof window !== "undefined") window.DAQR = api;
  if (typeof globalThis !== "undefined") globalThis.DAQR = api;
})();
