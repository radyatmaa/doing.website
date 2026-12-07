/* =========================================================
   DAXlsx — baca/tulis Excel .xlsx tanpa pustaka luar.
   - write(sheets) → Uint8Array (.xlsx minimal: ZIP STORE + CRC32, inline string, angka, judul tebal, lebar kolom, baris judul dibekukan)
       sheets = [{ name, rows: [[...]], widths: [n,...], header: true }]
   - read(arrayBuffer) → Promise<{ sheets: [{ name, rows: [[...]] }] }>
       ZIP lewat central directory; entri deflate dibuka dengan DecompressionStream("deflate-raw").
       Sel: t="s" (shared string), "inlineStr", "str", "b", "e", angka. Rumus: nilai tersimpan <v>. Gaya diabaikan.
   - Batas: berkas maks. 20 MB, total isi terurai maks. 100 MB (anti zip bomb).
   ========================================================= */
(function () {
  "use strict";
  var X = window.DAXlsx = {};
  var MAX_FILE = 20 * 1048576, MAX_UNZIP = 100 * 1048576, MAX_CELLS = 3000000;
  X.MAX_FILE = MAX_FILE;

  /* ---------------- util ---------------- */
  var CRC = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  function crc32(u) { var c = 0xFFFFFFFF; for (var i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  X.crc32 = crc32;
  function utf8(s) { return new TextEncoder().encode(s); }
  /* karakter kontrol yang tidak sah di XML 1.0 dibuang */
  function xesc(s) {
    return String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "")
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function colName(i) { var s = ""; i++; while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
  function colIndex(ref) {   // "BC12" → 54
    var m = /^([A-Z]+)/.exec(String(ref || "").toUpperCase()); if (!m) return -1;
    var n = 0; for (var i = 0; i < m[1].length; i++) n = n * 26 + (m[1].charCodeAt(i) - 64);
    return n - 1;
  }
  X.colName = colName; X.colIndex = colIndex;
  function sheetName(n, used) {
    var s = String(n || "Sheet").replace(/[\[\]:*?\/\\]/g, " ").replace(/^'+|'+$/g, "").trim().slice(0, 31) || "Sheet", b = s, k = 2;
    while (used[s.toLowerCase()]) { var suf = " (" + k++ + ")"; s = b.slice(0, 31 - suf.length) + suf; }
    used[s.toLowerCase()] = 1; return s;
  }

  /* ---------------- ZIP (STORE) ---------------- */
  function zip(files) {   // files: [{name, data: Uint8Array}]
    var d = new Date(), dt = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(), tm = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    var parts = [], central = [], off = 0;
    files.forEach(function (f) {
      var nm = utf8(f.name), data = f.data, crc = crc32(data);
      var lh = new Uint8Array(30 + nm.length), v = new DataView(lh.buffer);
      v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint16(6, 0x0800, true); v.setUint16(8, 0, true);
      v.setUint16(10, tm, true); v.setUint16(12, dt, true); v.setUint32(14, crc, true); v.setUint32(18, data.length, true); v.setUint32(22, data.length, true);
      v.setUint16(26, nm.length, true); v.setUint16(28, 0, true); lh.set(nm, 30);
      var ch = new Uint8Array(46 + nm.length), w = new DataView(ch.buffer);
      w.setUint32(0, 0x02014b50, true); w.setUint16(4, 20, true); w.setUint16(6, 20, true); w.setUint16(8, 0x0800, true); w.setUint16(10, 0, true);
      w.setUint16(12, tm, true); w.setUint16(14, dt, true); w.setUint32(16, crc, true); w.setUint32(20, data.length, true); w.setUint32(24, data.length, true);
      w.setUint16(28, nm.length, true); w.setUint16(30, 0, true); w.setUint16(32, 0, true); w.setUint16(34, 0, true); w.setUint16(36, 0, true);
      w.setUint32(38, 0, true); w.setUint32(42, off, true); ch.set(nm, 46);
      parts.push(lh, data); central.push(ch); off += lh.length + data.length;
    });
    var cdSize = central.reduce(function (a, c) { return a + c.length; }, 0), end = new Uint8Array(22), e = new DataView(end.buffer);
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cdSize, true); e.setUint32(16, off, true);
    var all = parts.concat(central, [end]), tot = all.reduce(function (a, c) { return a + c.length; }, 0), out = new Uint8Array(tot), p = 0;
    all.forEach(function (c) { out.set(c, p); p += c.length; });
    return out;
  }

  /* ---------------- tulis XLSX ---------------- */
  var NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"', NSR = 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  function sheetXml(sh) {
    var rows = sh.rows || [], hdr = sh.header !== false && rows.length > 0, ncol = 0;
    rows.forEach(function (r) { if (r && r.length > ncol) ncol = r.length; });
    var x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet ' + NS + " " + NSR + ">";
    if (ncol) x += '<dimension ref="A1:' + colName(ncol - 1) + Math.max(1, rows.length) + '"/>';
    x += '<sheetViews><sheetView workbookViewId="0"' + (sh.tabSelected ? ' tabSelected="1"' : "") + ">" + (hdr && rows.length > 1 ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' : "") + "</sheetView></sheetViews>";
    x += '<sheetFormatPr defaultRowHeight="15"/>';
    if (ncol) {
      x += "<cols>";
      for (var c = 0; c < ncol; c++) {
        var w = sh.widths && sh.widths[c];
        if (!w) { w = 8; rows.slice(0, 200).forEach(function (r) { var v = r && r[c]; var l = v == null ? 0 : String(typeof v === "number" ? Math.round(v * 100) / 100 : v).length; if (l + 2 > w) w = l + 2; }); }
        w = Math.max(4, Math.min(80, w));
        x += '<col min="' + (c + 1) + '" max="' + (c + 1) + '" width="' + w + '" customWidth="1"/>';
      }
      x += "</cols>";
    }
    x += "<sheetData>";
    rows.forEach(function (r, ri) {
      if (!r) r = [];
      var rn = ri + 1, s = ri === 0 && hdr ? ' s="1"' : "";
      x += '<row r="' + rn + '">';
      r.forEach(function (v, ci) {
        if (v == null || v === "") return;
        var ref = colName(ci) + rn;
        if (typeof v === "number" && isFinite(v)) x += '<c r="' + ref + '"' + s + "><v>" + String(v) + "</v></c>";
        else if (typeof v === "boolean") x += '<c r="' + ref + '"' + s + ' t="b"><v>' + (v ? 1 : 0) + "</v></c>";
        else x += '<c r="' + ref + '"' + s + ' t="inlineStr"><is><t xml:space="preserve">' + xesc(String(v).slice(0, 32767)) + "</t></is></c>";
      });
      x += "</row>";
    });
    return x + "</sheetData></worksheet>";
  }
  X.write = function (sheets) {
    sheets = (sheets && sheets.length ? sheets : [{ name: "Sheet1", rows: [] }]);
    var used = Object.create(null), names = sheets.map(function (s) { return sheetName(s.name, used); }), files = [];
    files.push({ name: "[Content_Types].xml", data: utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      sheets.map(function (s, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join("") +
      '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
      '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>') });
    files.push({ name: "_rels/.rels", data: utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
      '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>') });
    var now = new Date().toISOString().replace(/\.\d+Z$/, "Z");
    files.push({ name: "docProps/core.xml", data: utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
      '<dc:creator>do/ing architecture portal</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">' + now + '</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">' + now + "</dcterms:modified></cp:coreProperties>") });
    files.push({ name: "docProps/app.xml", data: utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>do/ing architecture portal</Application></Properties>') });
    files.push({ name: "xl/workbook.xml", data: utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook ' + NS + " " + NSR + '><bookViews><workbookView activeTab="0"/></bookViews><sheets>' +
      names.map(function (n, i) { return '<sheet name="' + xesc(n) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join("") + "</sheets></workbook>") });
    files.push({ name: "xl/_rels/workbook.xml.rels", data: utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      sheets.map(function (s, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join("") +
      '<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>') });
    files.push({ name: "xl/styles.xml", data: utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet ' + NS + ">" +
      '<fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts>' +
      '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>' +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>') });
    sheets.forEach(function (s, i) { files.push({ name: "xl/worksheets/sheet" + (i + 1) + ".xml", data: utf8(sheetXml(Object.assign({ tabSelected: i === 0 }, s))) }); });
    return zip(files);
  };
  X.blob = function (sheets) { return new Blob([X.write(sheets)], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }); };
  X.download = function (name, sheets) {
    var url = URL.createObjectURL(X.blob(sheets)), a = document.createElement("a");
    a.href = url; a.download = /\.xlsx$/i.test(name) ? name : name + ".xlsx"; a.rel = "noopener"; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1500);
  };

  /* ---------------- baca ZIP ---------------- */
  function fail(m) { var e = new Error(m); e.daXlsx = true; return e; }
  function unzipIndex(u) {
    var v = new DataView(u.buffer, u.byteOffset, u.byteLength), eocd = -1, min = Math.max(0, u.length - 65557);
    for (var i = u.length - 22; i >= min; i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw fail("Berkas bukan Excel .xlsx yang sah (struktur ZIP tidak ditemukan).");
    var n = v.getUint16(eocd + 10, true), cdOff = v.getUint32(eocd + 16, true), cdSize = v.getUint32(eocd + 12, true);
    if (cdOff === 0xFFFFFFFF || n === 0xFFFF) throw fail("Format ZIP64 tidak didukung. Simpan ulang berkas di Excel.");
    if (cdOff + cdSize > u.length) throw fail("Berkas Excel terpotong atau rusak.");
    var out = Object.create(null), p = cdOff, dec = new TextDecoder("utf-8");
    for (var k = 0; k < n; k++) {
      if (p + 46 > u.length || v.getUint32(p, true) !== 0x02014b50) throw fail("Direktori ZIP rusak.");
      var flags = v.getUint16(p + 8, true), meth = v.getUint16(p + 10, true), csz = v.getUint32(p + 20, true), usz = v.getUint32(p + 24, true);
      var nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), lo = v.getUint32(p + 42, true);
      var name = dec.decode(u.subarray(p + 46, p + 46 + nl));
      out[name.replace(/^\/+/, "")] = { name: name, method: meth, csize: csz, usize: usz, off: lo, enc: !!(flags & 1) };
      p += 46 + nl + xl + cl;
    }
    return out;
  }
  function entryData(u, e) {
    var v = new DataView(u.buffer, u.byteOffset, u.byteLength);
    if (e.off + 30 > u.length || v.getUint32(e.off, true) !== 0x04034b50) throw fail("Entri ZIP rusak: " + e.name);
    var start = e.off + 30 + v.getUint16(e.off + 26, true) + v.getUint16(e.off + 28, true);
    if (start + e.csize > u.length) throw fail("Entri ZIP terpotong: " + e.name);
    return u.subarray(start, start + e.csize);
  }
  /* inflate dengan batas ukuran keluaran nyata (bukan hanya ukuran yang diklaim header) */
  function inflate(data, limit) {
    if (typeof DecompressionStream !== "function") return Promise.reject(fail("Peramban ini belum bisa membuka .xlsx terkompresi. Perbarui peramban, atau simpan berkas sebagai CSV."));
    var ds = new DecompressionStream("deflate-raw"), rd = new Blob([data]).stream().pipeThrough(ds).getReader(), chunks = [], tot = 0;
    function pump() {
      return rd.read().then(function (r) {
        if (r.done) { var o = new Uint8Array(tot), p = 0; chunks.forEach(function (c) { o.set(c, p); p += c.length; }); return o; }
        tot += r.value.length;
        if (tot > limit) { try { rd.cancel(); } catch (e) {} throw fail("Isi berkas Excel terlalu besar setelah diurai (maks. " + Math.round(MAX_UNZIP / 1048576) + " MB)."); }
        chunks.push(r.value); return pump();
      });
    }
    return pump().catch(function (e) { if (e && e.daXlsx) throw e; throw fail("Gagal mengurai isi berkas Excel (rusak atau format tidak didukung)."); });
  }

  /* ---------------- baca XLSX ---------------- */
  function xml(text) {
    var d = new DOMParser().parseFromString(text, "application/xml");
    if (d.getElementsByTagName("parsererror").length) throw fail("XML di dalam berkas Excel rusak.");
    return d;
  }
  function kids(el, ln) { var o = []; for (var c = el.firstElementChild; c; c = c.nextElementSibling) if (c.localName === ln) o.push(c); return o; }
  function all(el, ln) { return Array.prototype.slice.call(el.getElementsByTagNameNS("*", ln)); }
  function textOf(el) {   // teks <t> di si/is, tanpa rPh (fonetik)
    var s = "";
    all(el, "t").forEach(function (t) { var p = t.parentNode; while (p && p !== el) { if (p.localName === "rPh") return; p = p.parentNode; } s += t.textContent; });
    return s;
  }
  function resolve(base, target) {
    if (target.charAt(0) === "/") return target.slice(1);
    var parts = base.split("/"); parts.pop();
    target.split("/").forEach(function (seg) { if (seg === "..") parts.pop(); else if (seg && seg !== ".") parts.push(seg); });
    return parts.join("/");
  }
  X.read = function (buf, opt) {
    opt = opt || {};
    return Promise.resolve().then(function () {
      var u = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
      if (u.length > MAX_FILE) throw fail("Berkas Excel lebih dari " + Math.round(MAX_FILE / 1048576) + " MB.");
      if (u.length < 22 || u[0] !== 0x50 || u[1] !== 0x4b) throw fail("Berkas bukan Excel .xlsx (bukan ZIP). Berkas .xls lama: simpan ulang sebagai .xlsx atau CSV.");
      var idx = unzipIndex(u), used = 0, cache = Object.create(null);
      if (!idx["xl/workbook.xml"]) throw fail("Berkas ini bukan buku kerja Excel (.xlsx). Berkas .ods atau .xls: simpan ulang sebagai .xlsx.");
      var declared = Object.keys(idx).reduce(function (a, k) { return a + idx[k].usize; }, 0);
      if (declared > MAX_UNZIP) throw fail("Isi berkas Excel terlalu besar setelah diurai (maks. " + Math.round(MAX_UNZIP / 1048576) + " MB).");
      function get(name) {
        if (cache[name]) return cache[name];
        var e = idx[name]; if (!e) return (cache[name] = Promise.resolve(null));
        if (e.enc) return Promise.reject(fail("Berkas Excel terkunci kata sandi. Buka kuncinya dulu."));
        var data = entryData(u, e), p;
        if (e.method === 0) { used += data.length; p = used > MAX_UNZIP ? Promise.reject(fail("Isi berkas Excel terlalu besar.")) : Promise.resolve(data); }
        else if (e.method === 8) p = inflate(data, MAX_UNZIP - used).then(function (o) { used += o.length; if (used > MAX_UNZIP) throw fail("Isi berkas Excel terlalu besar."); return o; });
        else p = Promise.reject(fail("Metode kompresi ZIP tidak didukung (" + e.method + ")."));
        return (cache[name] = p.then(function (b) { return new TextDecoder("utf-8").decode(b); }));
      }
      return Promise.all([get("xl/workbook.xml"), get("xl/_rels/workbook.xml.rels")]).then(function (r) {
        var wb = xml(r[0]), rels = Object.create(null), ssPath = "";
        if (r[1]) all(xml(r[1]), "Relationship").forEach(function (x) {
          var t = resolve("xl/workbook.xml", x.getAttribute("Target") || ""); rels[x.getAttribute("Id")] = t;
          if (/sharedStrings$/.test(x.getAttribute("Type") || "")) ssPath = t;
        });
        if (!ssPath && idx["xl/sharedStrings.xml"]) ssPath = "xl/sharedStrings.xml";
        var list = all(wb, "sheet").map(function (s, i) {
          var rid = s.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id") || s.getAttribute("r:id");
          return { name: s.getAttribute("name") || "Sheet" + (i + 1), path: rels[rid] || "xl/worksheets/sheet" + (i + 1) + ".xml", hidden: /hidden/i.test(s.getAttribute("state") || "") };
        });
        if (opt.only) list = list.filter(function (s, i) { return opt.only(s.name, i); });
        return (ssPath ? get(ssPath) : Promise.resolve(null)).then(function (sst) {
          var SS = sst ? kids(xml(sst).documentElement, "si").map(textOf) : [], cells = 0;
          return list.reduce(function (pr, s) {
            return pr.then(function (acc) {
              return get(s.path).then(function (tx) {
                var rows = [];
                if (tx) {
                  var doc = xml(tx), rn = 0;
                  all(doc, "row").forEach(function (row) {
                    var ra = parseInt(row.getAttribute("r"), 10); rn = ra > 0 ? ra : rn + 1;
                    if (rn > 1048576) return;
                    var arr = [], cn = -1;
                    kids(row, "c").forEach(function (c) {
                      var ref = c.getAttribute("r"), ci = ref ? colIndex(ref) : cn + 1; cn = ci < 0 ? cn + 1 : ci; if (cn > 16383) return;
                      if (++cells > MAX_CELLS) throw fail("Berkas Excel memuat terlalu banyak sel.");
                      var t = c.getAttribute("t") || "n", vEl = kids(c, "v")[0], v = vEl ? vEl.textContent : "", val;
                      if (t === "s") val = SS[parseInt(v, 10)] != null ? SS[parseInt(v, 10)] : "";
                      else if (t === "inlineStr") { var is = kids(c, "is")[0]; val = is ? textOf(is) : v; }
                      else if (t === "str" || t === "e") val = v;
                      else if (t === "b") val = v === "1" || v === "true";
                      else if (v === "") val = "";
                      else { var nmb = Number(v); val = isFinite(nmb) ? nmb : v; }
                      if (val === "") return;
                      while (arr.length < cn) arr.push("");
                      arr[cn] = val;
                    });
                    if (arr.length) { while (rows.length < rn - 1) rows.push([]); rows[rn - 1] = arr; }
                  });
                }
                acc.push({ name: s.name, hidden: s.hidden, rows: rows });
                return acc;
              });
            });
          }, Promise.resolve([])).then(function (sheets) { return { sheets: sheets }; });
        });
      });
    });
  };
  X.isZip = function (u) { u = u instanceof Uint8Array ? u : new Uint8Array(u); return u.length > 3 && u[0] === 0x50 && u[1] === 0x4b && u[2] === 3 && u[3] === 4; };
})();
