/* Pembantu impor/ekspor master & proyek (harga bahan/upah/sewa, AHSP, RAB, DHSP): parser CSV/TSV, Excel .xlsx (lewat DAXlsx),
   angka format Indonesia, unduh berkas, templat, panel impor bersama (periksa → pratinjau → gabung/ganti).
   Tanpa pustaka luar. Dipakai master-data.js, ahsp-master.js, dan d3-biaya.js. */
(function () {
  "use strict";
  var I = window.DAImport = {}, MAX_FILE = 10 * 1048576, MAX_XLSX = 20 * 1048576;

  /* Pecah teks CSV/TSV (kutip ganda, CRLF, BOM) jadi larik baris. Pemisah dideteksi dari baris pertama: tab, titik koma, atau koma.
     Baris (selain judul) yang sel pertamanya diawali "#" dianggap catatan/contoh dan diabaikan. */
  I.parse = function (text) {
    text = String(text || "").replace(/^﻿/, "");
    var first = "", inq = false, i, c;
    for (i = 0; i < text.length; i++) {
      c = text.charAt(i);
      if (c === '"') inq = !inq;
      else if ((c === "\n" || c === "\r") && !inq) { if (first.trim()) break; first = ""; continue; }
      first += c;
    }
    var cnt = { "\t": 0, ";": 0, ",": 0 }; inq = false;
    for (i = 0; i < first.length; i++) { c = first.charAt(i); if (c === '"') inq = !inq; else if (!inq && cnt[c] !== undefined) cnt[c]++; }
    var delim = cnt["\t"] ? "\t" : cnt[";"] >= cnt[","] && cnt[";"] ? ";" : ",";
    var rows = [], row = [], cell = "", q = false, n = text.length;
    for (i = 0; i < n; i++) {
      c = text.charAt(i);
      if (q) {
        if (c === '"') { if (text.charAt(i + 1) === '"') { cell += '"'; i++; } else q = false; } else cell += c;
      } else if (c === '"' && !cell) q = true;
      else if (c === delim) { row.push(cell); cell = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && text.charAt(i + 1) === "\n") i++;
        row.push(cell); cell = ""; rows.push(row); row = [];
      } else cell += c;
    }
    if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
    /* lines[i] = nomor baris asli (seperti di Excel) untuk rows[i]; baris kosong & baris contoh "#" dibuang */
    var skipped = 0, kept = [], lines = [];
    rows.forEach(function (r, ix) {
      if (!r.some(function (x) { return String(x).trim() !== ""; })) return;
      if (kept.length && /^\s*#/.test(String(r[0] == null ? "" : r[0]))) { skipped++; return; }
      kept.push(r); lines.push(ix + 1);
    });
    return { rows: kept, lines: lines, delim: delim, skipped: skipped };
  };

  /* Angka Indonesia (1.234.567,89), Inggris (1,234,567.89), "Rp 1.000", (1.000) = negatif. NaN bila bukan angka. */
  /* o.dec = true: titik/koma selalu desimal (koefisien, persen), tanpa tebakan pemisah ribuan. */
  I.num = function (v, o) {
    if (typeof v === "number") return isFinite(v) ? v : NaN;
    var s = String(v == null ? "" : v).replace(/[\s ]/g, "").replace(/^rp\.?/i, ""), neg = false;
    if (!s) return NaN;
    if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
    if (/^[-−]/.test(s)) { neg = !neg; s = s.slice(1); }
    if (!/^[0-9.,]+$/.test(s) || !/[0-9]/.test(s)) return NaN;
    var lc = s.lastIndexOf(","), ld = s.lastIndexOf("."), dec = "", th = "";
    if (o && o.dec) { if (/^[0-9]*[.,]?[0-9]*$/.test(s)) s = s.replace(",", "."); else return NaN; }
    else if (lc >= 0 && ld >= 0) { dec = lc > ld ? "," : "."; th = dec === "," ? "." : ","; }
    else if (lc >= 0) { if (s.split(",").length > 2) th = ","; else dec = ","; }
    else if (ld >= 0) {
      if (s.split(".").length > 2) th = ".";
      else if (/^[1-9]\d{0,2}\.\d{3}$/.test(s)) th = ".";   // 1.234 = seribu dua ratus tiga puluh empat (format Indonesia)
      else dec = ".";
    }
    if (th) s = s.split(th).join("");
    if (dec) { if (s.split(dec).length > 2) return NaN; s = s.replace(dec, "."); }
    var x = Number(s);
    return isFinite(x) ? (neg ? -x : x) : NaN;
  };
  I.numStr = function (n) { n = +n; return isFinite(n) ? String(Math.round(n * 1e6) / 1e6).replace(".", ",") : ""; };
  /* angka dari sel Excel → teks berkoma desimal (tanpa pembulatan, tanpa notasi e) supaya I.num membacanya persis */
  function numCell(n) {
    if (!isFinite(n)) return "";
    var s = String(n);
    if (/e/i.test(s)) s = Math.abs(n) < 1 ? n.toFixed(12).replace(/0+$/, "").replace(/\.$/, "") : n.toFixed(0);
    return s.replace(".", ",");
  }
  I.numCell = numCell;

  /* Sel teks diawali = + - @ dapat dibaca Excel sebagai rumus: beri tanda petik di depan; impor membuangnya lagi. */
  I.cellOut = function (v) { var s = v == null ? "" : String(v); return /^[=+@\-\t\r]/.test(s) ? "'" + s : s; };
  I.cellIn = function (v) { var s = String(v == null ? "" : v).trim(); return /^'[=+@\-]/.test(s) ? s.slice(1) : s; };
  I.csv = function (rows, delim) {
    delim = delim || ";";
    return rows.map(function (r) {
      return r.map(function (v) {
        var s = v == null ? "" : typeof v === "number" ? numCell(v) : String(v);
        return s.indexOf(delim) >= 0 || /["\r\n]/.test(s) || /^\s|\s$/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(delim);
    }).join("\r\n") + "\r\n";
  };
  I.download = function (name, text) {
    var blob = new Blob(["﻿" + text], { type: "text/csv;charset=utf-8" }), url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = name; a.rel = "noopener"; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1000);
  };
  I.slug = function (s) { return String(s || "").replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "data"; };

  /* ---------------- Excel .xlsx ---------------- */
  I.isXlsx = function (file) { return /\.(xlsx|xlsm)$/i.test((file && file.name) || ""); };
  /* sel Excel → teks: angka berkoma desimal, ya/tidak → TRUE/FALSE. Rumus berawalan = tidak mungkin (nilai tersimpan dipakai). */
  I.rowsToText = function (rows) {
    return I.csv(rows.map(function (r) { return (r || []).map(function (v) { return typeof v === "number" ? numCell(v) : typeof v === "boolean" ? (v ? "TRUE" : "FALSE") : v == null ? "" : String(v); }); }), "\t");
  };
  var NOTE_SHEET = /^(petunjuk|keterangan|info|readme|catatan|panduan)/i;
  /* gabung lembar data (bukan "Petunjuk") yang judul kolomnya sama dengan lembar data pertama */
  I.bookRows = function (book) {
    var data = (book.sheets || []).filter(function (s) { return !s.hidden && !NOTE_SHEET.test(s.name) && s.rows.some(function (r) { return r && r.length; }); });
    if (!data.length) return { rows: [], sheets: [] };
    function strip(rows) { var i = 0; while (i < rows.length && !(rows[i] && rows[i].some(function (x) { return String(x).trim() !== ""; }))) i++; return rows.slice(i); }
    var first = strip(data[0].rows), hdr = (first[0] || []).map(I.norm).join("|"), out = first.slice(), names = [data[0].name];
    data.slice(1).forEach(function (s) { var r = strip(s.rows); if (r.length && (r[0] || []).map(I.norm).join("|") === hdr) { out = out.concat(r.slice(1)); names.push(s.name); } });
    return { rows: out, sheets: names };
  };
  I.xlsx = function (name, sheets) {
    if (!window.DAXlsx) { if (window.DAUI && DAUI.toast) DAUI.toast("Modul Excel belum termuat. Muat ulang halaman.", "bad"); return; }
    DAXlsx.download(name, sheets);
  };
  /* templat: lembar data (judul + 1 baris contoh bertanda "#", diabaikan saat impor) + lembar Petunjuk */
  I.template = function (name, o) {
    var data = [o.header.slice()];
    (o.examples || (o.example ? [o.example] : [])).forEach(function (ex) { var r = ex.slice(); r[0] = "# CONTOH (diabaikan) " + (r[0] == null ? "" : r[0]); data.push(r); });
    var notes = [["Kolom", "Wajib", "Keterangan"]].concat(o.notes || []);
    notes.push([], ["Baris yang sel pertamanya diawali tanda # diabaikan saat impor (dipakai untuk contoh). Hapus atau biarkan.", "", ""]);
    notes.push(["Angka boleh berformat Indonesia (1.250.000,50) atau angka Excel biasa. Jangan tulis Rp di sel angka bila bisa dihindari.", "", ""]);
    if (o.extra) o.extra.forEach(function (x) { notes.push([x, "", ""]); });
    I.xlsx(name, [{ name: o.sheet || "Data", rows: data, widths: o.widths }, { name: "Petunjuk", rows: notes, widths: [28, 8, 90] }]);
  };

  /* Baca berkas: CSV/TSV/teks (UTF-8, cadangan Windows-1252) atau Excel .xlsx (diubah ke teks bertab). */
  I.readFile = function (file) {
    return new Promise(function (resolve, reject) {
      if (!file) return reject(new Error("Berkas tidak dipilih."));
      var xl = I.isXlsx(file);
      if (/\.(xls|ods|numbers)$/i.test(file.name)) return reject(new Error("Format " + file.name.split(".").pop().toUpperCase() + " belum didukung. Simpan sebagai Excel .xlsx atau CSV."));
      if (file.size > (xl ? MAX_XLSX : MAX_FILE)) return reject(new Error("Berkas lebih dari " + (xl ? 20 : 10) + " MB. Pecah menjadi beberapa berkas."));
      var fr = new FileReader();
      fr.onerror = function () { reject(new Error("Gagal membaca berkas.")); };
      fr.onload = function () {
        var buf = fr.result, u = new Uint8Array(buf);
        if (u[0] === 0x50 && u[1] === 0x4b) {
          if (u.length > MAX_XLSX) return reject(new Error("Berkas Excel lebih dari 20 MB."));
          if (!window.DAXlsx) return reject(new Error("Modul Excel belum termuat. Muat ulang halaman."));
          return DAXlsx.read(buf).then(function (book) {
            var b = I.bookRows(book);
            if (!b.rows.length) return reject(new Error("Lembar data di berkas Excel kosong."));
            I.lastSheets = b.sheets;
            resolve(I.rowsToText(b.rows));
          }, function (e) { reject(new Error(e && e.message || "Berkas Excel tidak dapat dibaca.")); });
        }
        if (xl) return reject(new Error("Berkas bernama .xlsx tetapi isinya bukan Excel."));
        I.lastSheets = null;
        var t;
        try { t = new TextDecoder("utf-8", { fatal: true }).decode(buf); }
        catch (e) { try { t = new TextDecoder("windows-1252").decode(buf); } catch (e2) { return reject(new Error("Pengodean berkas tidak dikenali.")); } }
        resolve(t);
      };
      fr.readAsArrayBuffer(file);
    });
  };
  I.fileLabel = function (fl) { return fl.name + " (" + Math.max(1, Math.round(fl.size / 1024)) + " KB)" + (I.lastSheets && I.lastSheets.length ? " · lembar " + I.lastSheets.join(", ") : ""); };

  I.norm = function (s) { return String(s == null ? "" : s).toLowerCase().replace(/[^a-z0-9]/g, ""); };
  /* aliases: {field:[nama,...]} -> {field: indeksKolom}; kolom tak ada = -1 */
  I.headerMap = function (hdr, aliases) {
    var m = Object.create(null), h = hdr.map(I.norm);
    Object.keys(aliases).forEach(function (f) {
      m[f] = -1;
      for (var j = 0; j < aliases[f].length; j++) { var k = h.indexOf(aliases[f][j]); if (k >= 0) { m[f] = k; break; } }
    });
    return m;
  };
  I.cell = function (r, i) { return i >= 0 && i < r.length ? I.cellIn(r[i]) : ""; };

  /* HTML kotak sumber: pilih berkas + tempel. Teks tempel dibaca lewat [data-mi="paste"]. */
  I.sourceHtml = function (esc, text, fname) {
    return '<div class="mi-src"><div class="mi-filebox"><label class="btn mi-pick">Pilih berkas Excel / CSV<input type="file" class="mi-file" data-mi="file" accept=".xlsx,.xlsm,.csv,.tsv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv,text/tab-separated-values,text/plain"></label>' +
      '<span class="muted small mi-fname" data-mi="fname">' + esc(fname || "Belum ada berkas") + "</span></div>" +
      '<details class="mi-pastebox"' + (text && !fname ? " open" : "") + '><summary>Atau tempel dari Excel / CSV</summary><label class="mi-lbl"><span class="sr-only">Tempel isi tabel</span><textarea class="dc-in mi-ta" data-mi="paste" rows="5" spellcheck="false" placeholder="Salin sel dari Excel (termasuk baris judul kolom) lalu tempel di sini">' + esc(text || "") + "</textarea></label></details></div>";
  };
  /* tiga tombol standar: Ekspor Excel · Impor Excel/CSV · Unduh template (+ CSV sebagai alternatif) */
  I.ioButtons = function (o) {
    o = o || {};
    return '<div class="mi-io" role="group" aria-label="Ekspor dan impor">' +
      (o.exp === false ? "" : '<button type="button" class="btn btn--sm" data-io="xlsx"' + (o.expDisabled ? " disabled" : "") + ">Ekspor Excel</button>") +
      (o.imp ? '<button type="button" class="btn btn--sm" data-io="imp">Impor Excel/CSV</button>' : "") +
      (o.tpl === false ? "" : '<button type="button" class="btn btn--sm" data-io="tpl">Unduh template</button>') +
      (o.csv === false || o.exp === false ? "" : '<button type="button" class="btn btn--sm btn--ghost" data-io="csv"' + (o.expDisabled ? " disabled" : "") + ">Ekspor CSV</button>") + "</div>";
  };

  /* ---------------- panel impor bersama ----------------
     cfg: { title, help (html), modes: [[nilai, label]], mode, analyze(text, mode) → res {fatal, ok, html},
            apply(res, mode) → Promise<pesan|null> (null = batal), template(), canEdit() } */
  I.panel = function (mount, cfg) {
    var esc = window.DAStore.fmt.esc, st = { open: false, text: "", fname: "", mode: cfg.mode || (cfg.modes && cfg.modes[0][0]) || "merge", res: null, msg: "", busy: false };
    function render() {
      if (!st.open) { mount.innerHTML = ""; return; }
      var h = '<section class="panel mi-imp"><div class="panel__head"><h2>' + esc(cfg.title) + '</h2><button type="button" class="btn btn--sm" data-mp="close">Tutup</button></div>' + (cfg.help || "") + I.sourceHtml(esc, st.text, st.fname);
      if (cfg.modes && cfg.modes.length > 1) h += '<fieldset class="mi-mode"><legend>Cara memasukkan</legend>' + cfg.modes.map(function (m) { return '<label><input type="radio" name="mp-mode-' + cfg.id + '" data-mp="mode" value="' + m[0] + '"' + (st.mode === m[0] ? " checked" : "") + "> " + esc(m[1]) + "</label>"; }).join("") + "</fieldset>";
      h += '<div class="mi-btns"><button type="button" class="btn btn--primary" data-mp="check">Periksa</button>' + (cfg.template ? '<button type="button" class="btn" data-mp="tpl">Unduh template</button>' : "") + "</div>";
      if (st.msg) h += '<p class="dc-msg" role="status">' + esc(st.msg) + "</p>";
      var r = st.res;
      if (r) {
        if (r.fatal) h += '<p class="mi-err" role="alert">' + esc(r.fatal) + "</p>";
        else h += r.html + '<div class="mi-btns"><button type="button" class="btn btn--primary" data-mp="apply"' + (r.ok && !st.busy ? "" : " disabled") + ">Terapkan " + window.DAStore.fmt.num(r.ok) + " baris</button></div>";
      }
      mount.innerHTML = h + "</section>";
    }
    function check() {
      st.msg = ""; st.res = null;
      if (!st.text.trim()) { st.msg = "Pilih berkas atau tempel isi tabel dahulu."; return render(); }
      try { st.res = cfg.analyze(st.text, st.mode); } catch (e) { st.res = { fatal: "Gagal memeriksa: " + e.message }; }
      render();
    }
    mount.addEventListener("click", function (e) {
      var b = e.target.closest("[data-mp]"); if (!b) return; var a = b.getAttribute("data-mp");
      if (a === "close") { st.open = false; render(); }
      else if (a === "check") check();
      else if (a === "tpl") cfg.template();
      else if (a === "apply" && st.res && !st.res.fatal && st.res.ok) {
        st.busy = true;
        Promise.resolve(cfg.apply(st.res, st.mode)).then(function (m) {
          st.busy = false;
          if (m == null) { render(); return; }
          st = { open: false, text: "", fname: "", mode: st.mode, res: null, msg: "", busy: false }; render();
          if (window.DAUI && DAUI.toast) DAUI.toast(m, "ok");
          if (cfg.done) cfg.done(m);
        }, function (er) { st.busy = false; st.msg = er && er.message || "Gagal menerapkan."; render(); });
      }
    });
    mount.addEventListener("input", function (e) { if (e.target.getAttribute("data-mi") === "paste") { st.text = e.target.value; st.fname = ""; } });
    mount.addEventListener("change", function (e) {
      var t = e.target;
      if (t.getAttribute("data-mp") === "mode") { st.mode = t.value; if (st.res && !st.res.fatal) check(); }
      else if (t.getAttribute("data-mi") === "file" && t.files && t.files[0]) {
        var fl = t.files[0]; st.msg = "Membaca berkas…"; render();
        I.readFile(fl).then(function (tx) { st.text = tx; st.fname = I.fileLabel(fl); check(); }, function (er) { st.msg = er.message; st.res = null; render(); });
      }
    });
    return {
      open: function () { st.open = true; render(); mount.scrollIntoView({ behavior: "smooth", block: "start" }); },
      close: function () { st.open = false; render(); },
      isOpen: function () { return st.open; },
      render: render
    };
  };
  /* ringkasan status standar untuk pratinjau */
  I.sumHtml = function (c, extra) {
    var nf = function (n) { return window.DAStore.fmt.num(n || 0); };
    return '<div class="mi-sum"><span class="badge badge--ok">' + nf(c.ok) + " valid</span> <span class=\"badge badge--neutral\">" + nf(c.add) + " baru</span> <span class=\"badge badge--warn\">" + nf(c.upd) + " diperbarui</span>" +
      (c.same ? ' <span class="badge badge--neutral">' + nf(c.same) + " sama</span>" : "") + (c.err ? ' <span class="badge badge--bad">' + nf(c.err) + " galat</span>" : "") +
      (c.dup ? ' <span class="badge badge--bad">' + nf(c.dup) + " duplikat</span>" : "") + (c.del ? ' <span class="badge badge--bad">' + nf(c.del) + " akan dihapus</span>" : "") + (extra || "") + "</div>";
  };
  I.STL = { add: ["Baru", "badge--ok"], upd: ["Diperbarui", "badge--warn"], same: ["Sama", "badge--neutral"], err: ["Galat", "badge--bad"], dup: ["Duplikat", "badge--bad"] };

  /* =====================================================
     Format: harga dasar (bahan / upah / sewa)
     ===================================================== */
  var HG = I.harga = {
    GK: ["bahan", "jasa", "sewa"], GCSV: { bahan: "bahan", jasa: "upah", sewa: "sewa" }, GN: { bahan: "Bahan", jasa: "Upah (jasa)", sewa: "Sewa alat" },
    HDR: ["kelompok", "kode", "uraian", "satuan", "harga", "sumber", "catatan"],
    ALIAS: { kelompok: ["kelompok", "group", "jenis", "kategori"], kode: ["kode", "code", "kodeharga"], uraian: ["uraian", "nama", "name", "deskripsi", "uraianpekerjaan"],
      satuan: ["satuan", "unit", "sat"], harga: ["harga", "price", "hargasatuan", "hargadasar", "hargarp"], sumber: ["sumber", "source"], catatan: ["catatan", "note", "keterangan"] },
    group: function (v) { var g = I.norm(v); return /^(bahan|material)$/.test(g) ? "bahan" : /^(upah|jasa|tenaga|tenagakerja)$/.test(g) ? "jasa" : /^(sewa|alat|peralatan)$/.test(g) ? "sewa" : ""; },
    /* H = {bahan, jasa, sewa}; mode merge | replace (kelompok yang ada di berkas diganti) */
    analyze: function (text, defG, mode, H) {
      var P = I.parse(text), r = { fatal: "", items: [], cnt: { total: 0, ok: 0, err: 0, dup: 0, add: 0, upd: 0, same: 0, del: 0 }, groups: Object.create(null), delim: P.delim, skipped: P.skipped };
      if (!P.rows.length) { r.fatal = "Tidak ada data. Pilih berkas atau tempel isi tabel."; return r; }
      var m = I.headerMap(P.rows[0], HG.ALIAS);
      if (m.uraian < 0 || m.harga < 0) { r.fatal = "Baris pertama harus berisi judul kolom: kelompok, kode, uraian, satuan, harga, sumber, catatan (kolom uraian dan harga wajib ada)."; return r; }
      if (m.kelompok < 0 && !defG) { r.fatal = "Kolom kelompok tidak ada. Pilih kelompok bawaan atau tambahkan kolom kelompok (bahan | upah | sewa)."; return r; }
      var seen = Object.create(null), items = [];
      P.rows.slice(1).forEach(function (row, ix) {
        var it = { line: P.lines[ix + 1], errs: [], g: "", code: I.cell(row, m.kode), name: I.cell(row, m.uraian), unit: I.cell(row, m.satuan), raw: I.cell(row, m.harga), price: NaN, src: I.cell(row, m.sumber), note: I.cell(row, m.catatan), st: "" };
        var g = m.kelompok >= 0 ? I.cell(row, m.kelompok) : "";
        it.g = HG.group(g || defG || "");
        if (!it.g) it.errs.push("Kelompok harus bahan, upah, atau sewa");
        if (!it.code) it.errs.push("Kode kosong"); else if (it.code.length > 40) it.errs.push("Kode terlalu panjang (maks. 40)");
        if (!it.name) it.errs.push("Uraian kosong"); else if (it.name.length > 200) it.errs.push("Uraian terlalu panjang (maks. 200)");
        if (!it.unit) it.errs.push("Satuan kosong");
        it.price = I.num(it.raw);
        if (isNaN(it.price)) it.errs.push(it.raw ? "Harga bukan angka" : "Harga kosong"); else if (it.price < 0) it.errs.push("Harga negatif");
        items.push(it);
      });
      r.cnt.total = items.length;
      for (var i = items.length - 1; i >= 0; i--) {   // duplikat kode dalam kelompok yang sama: baris terakhir dipakai
        var it = items[i]; if (it.errs.length) continue;
        var key = it.g + "|" + it.code.toLowerCase();
        if (seen[key]) { it.st = "dup"; it.errs.push("Duplikat kode; dipakai baris " + seen[key]); } else seen[key] = it.line;
      }
      var have = Object.create(null); HG.GK.forEach(function (g) { have[g] = Object.create(null); (H[g] || []).forEach(function (x) { have[g][String(x.code).toLowerCase()] = x; }); });
      items.forEach(function (it) {
        if (it.st === "dup") { r.cnt.dup++; return; }
        if (it.errs.length) { it.st = "err"; r.cnt.err++; return; }
        r.cnt.ok++; r.groups[it.g] = (r.groups[it.g] || 0) + 1;
        var ex = have[it.g][it.code.toLowerCase()];
        if (!ex) { it.st = "add"; r.cnt.add++; }
        else if (+ex.price !== it.price || ex.name !== it.name || (ex.unit || "") !== it.unit) { it.st = "upd"; r.cnt.upd++; }
        else { it.st = "same"; r.cnt.same++; }
      });
      if (mode === "replace") Object.keys(r.groups).forEach(function (g) { r.cnt.del += (H[g] || []).filter(function (x) { return !items.some(function (it) { return !it.errs.length && it.g === g && it.code.toLowerCase() === String(x.code).toLowerCase(); }); }).length; });
      r.items = items; return r;
    },
    /* terapkan hasil analyze ke salinan H (dimutasi & dikembalikan) */
    merge: function (H, r, mode) {
      var todo = r.items.filter(function (it) { return it.st === "add" || it.st === "upd" || it.st === "same"; });
      function row(it, ex) { var o = ex || {}; o.code = it.code; o.name = it.name; o.unit = it.unit; o.price = it.price; if (it.src || !ex) o.src = it.src || undefined; o.note = it.note || (ex ? ex.note : null) || null; if (o.src === undefined) delete o.src; return o; }
      HG.GK.forEach(function (g) { H[g] = H[g] || []; });
      if (mode === "replace") Object.keys(r.groups).forEach(function (g) { H[g] = todo.filter(function (it) { return it.g === g; }).map(function (it) { return row(it); }); });
      else HG.GK.forEach(function (g) {
        var map = Object.create(null); H[g].forEach(function (x, i) { map[String(x.code).toLowerCase()] = i; });
        todo.filter(function (it) { return it.g === g; }).forEach(function (it) {
          var k = it.code.toLowerCase();
          if (map[k] != null) H[g][map[k]] = row(it, H[g][map[k]]); else { map[k] = H[g].length; H[g].push(row(it)); }
        });
      });
      return H;
    },
    /* satu lembar per kelompok (judul kolom sama; impor menggabungkan semua lembar data) */
    sheets: function (H, only) {
      return HG.GK.filter(function (g) { return !only || only === g; }).map(function (g) {
        var rows = [HG.HDR];
        (H[g] || (g === "jasa" ? H.upah : null) || []).forEach(function (r) { rows.push([HG.GCSV[g], r.code || "", r.name || "", r.unit || "", +r.price || 0, r.src || "", r.note || ""]); });
        return { name: { bahan: "Bahan", jasa: "Upah", sewa: "Sewa" }[g], rows: rows, widths: [10, 14, 48, 9, 16, 24, 30] };
      });
    },
    csvRows: function (H) {
      var rows = [HG.HDR];
      HG.GK.forEach(function (g) { (H[g] || (g === "jasa" ? H.upah : null) || []).forEach(function (r) { rows.push([HG.GCSV[g], I.cellOut(r.code), I.cellOut(r.name), I.cellOut(r.unit || ""), I.numStr(r.price), I.cellOut(r.src || ""), I.cellOut(r.note || "")]); }); });
      return rows;
    },
    template: function (name) {
      I.template(name || "template-harga-bahan-upah-sewa.xlsx", { sheet: "Harga", header: HG.HDR, widths: [10, 14, 48, 9, 16, 24, 30],
        examples: [["bahan", "B.CONTOH", "Contoh uraian bahan", "zak", 0, "", ""], ["upah", "L.CONTOH", "Contoh uraian tenaga", "OH", 0, "", ""], ["sewa", "E.CONTOH", "Contoh uraian alat", "jam", 0, "", ""]],
        notes: [["kelompok", "ya", "bahan, upah (jasa/tenaga), atau sewa (alat). Boleh dipisah per lembar Bahan / Upah / Sewa dengan judul kolom yang sama."],
          ["kode", "ya", "Kode harga, unik per kelompok (mis. kode dari SE/SSH kota). Dipakai AHSP untuk mencari harga."],
          ["uraian", "ya", "Nama bahan / tenaga / alat."], ["satuan", "ya", "mis. zak, m³, OH, jam."],
          ["harga", "ya", "Harga satuan dasar dalam rupiah, tanpa PPN kecuali dinyatakan di catatan."],
          ["sumber", "tidak", "Asal harga, mis. nomor SE/SSH dan tahun."], ["catatan", "tidak", "Keterangan bebas."]] });
    }
  };

  /* =====================================================
     Format: AHSP (satu baris per komponen analisa)
     ===================================================== */
  var AH = I.ahsp = {
    GL: { upah: "TENAGA KERJA", bahan: "BAHAN", alat: "PERALATAN" }, GORD: ["upah", "bahan", "alat"], GNAME: { upah: "Upah", bahan: "Bahan", alat: "Alat" },
    HDR: ["kode_analisa", "uraian_analisa", "satuan_analisa", "kelompok", "kode_komponen", "uraian_komponen", "satuan_komponen", "koefisien", "harga", "overhead_pct"],
    ALIAS: { ka: ["kodeanalisa", "kodeanalisis", "kodeahsp"], na: ["uraiananalisa", "namaanalisa", "uraiananalisis", "uraianpekerjaan"], ua: ["satuananalisa", "satuanpekerjaan"],
      g: ["kelompok", "group", "jenis", "kategori"], kk: ["kodekomponen", "kodeharga"], nk: ["uraiankomponen", "namakomponen"], uk: ["satuankomponen"],
      koef: ["koefisien", "koef", "koefisienkomponen"], harga: ["harga", "hargasatuan", "price"], oh: ["overheadpct", "ohpct", "overhead", "oh", "overheadpersen"] },
    REQ: { ka: "kode_analisa", na: "uraian_analisa", ua: "satuan_analisa", g: "kelompok", kk: "kode_komponen", nk: "uraian_komponen", uk: "satuan_komponen", koef: "koefisien" },
    grp: function (v) { var g = I.norm(v); return /^(upah|jasa|tenaga|tenagakerja)$/.test(g) ? "upah" : /^(bahan|material)$/.test(g) ? "bahan" : /^(alat|peralatan|sewa)$/.test(g) ? "alat" : ""; },
    gOfName: function (n) { var u = String(n || "").toUpperCase(); return /TENAGA|UPAH/.test(u) ? "upah" : /ALAT|SEWA/.test(u) ? "alat" : "bahan"; },
    analyze: function (text, existing, mode, skipBad) {
      var P = I.parse(text), r = { fatal: "", A: [], delim: P.delim, skipped: P.skipped, rowErr: [], cnt: { an: 0, ok: 0, bad: 0, add: 0, upd: 0, comp: 0, del: 0 } };
      if (!P.rows.length) { r.fatal = "Tidak ada data. Pilih berkas atau tempel isi tabel."; return r; }
      var m = I.headerMap(P.rows[0], AH.ALIAS), miss = Object.keys(AH.REQ).filter(function (k) { return m[k] < 0; });
      if (miss.length) { r.fatal = "Kolom wajib tidak ditemukan di baris pertama: " + miss.map(function (k) { return AH.REQ[k]; }).join(", ") + "."; return r; }
      var by = Object.create(null), order = [];
      P.rows.slice(1).forEach(function (row, ix) {
        var line = P.lines[ix + 1], c = function (k) { return I.cell(row, m[k]); }, code = c("ka");
        if (!code) { r.rowErr.push({ line: line, msg: "kode_analisa kosong" }); return; }
        var A = by[code];
        if (!A) { A = by[code] = { code: code, name: "", unit: "", oh: null, rows: [], comps: Object.create(null), errs: [], bad: 0, warns: [], st: "" }; order.push(A); }
        if (c("na")) { if (!A.name) A.name = c("na"); else if (A.name !== c("na") && A.warns.indexOf("uraian_analisa berbeda antarbaris") < 0) A.warns.push("uraian_analisa berbeda antarbaris"); }
        if (c("ua")) { if (!A.unit) A.unit = c("ua"); else if (A.unit !== c("ua") && A.warns.indexOf("satuan_analisa berbeda antarbaris") < 0) A.warns.push("satuan_analisa berbeda antarbaris"); }
        var ohv = m.oh >= 0 ? c("oh") : "";
        if (ohv) { var o = I.num(ohv, { dec: true }); if (isNaN(o) || o < 0 || o > 100) A.errs.push("overhead_pct harus 0–100 (baris " + line + ")"); else if (A.oh == null) A.oh = o; else if (A.oh !== o && A.warns.indexOf("overhead_pct berbeda; dipakai yang pertama") < 0) A.warns.push("overhead_pct berbeda; dipakai yang pertama"); }
        if (!c("g") && !c("kk") && !c("nk") && !c("uk") && !c("koef")) return;   // baris judul analisa saja
        var g = AH.grp(c("g")), koef = I.num(c("koef"), { dec: true }), hv = m.harga >= 0 ? c("harga") : "", price = hv ? I.num(hv) : 0, es = [];
        if (!g) es.push("kelompok harus upah, bahan, atau alat");
        if (!c("kk")) es.push("kode_komponen kosong");
        if (!c("nk")) es.push("uraian_komponen kosong");
        if (!c("uk")) es.push("satuan_komponen kosong");
        if (isNaN(koef)) es.push(c("koef") ? "koefisien bukan angka" : "koefisien kosong"); else if (koef < 0) es.push("koefisien negatif");
        if (hv && (isNaN(price) || price < 0)) es.push("harga bukan angka");
        if (es.length) { A.bad++; r.rowErr.push({ line: line, code: code, msg: es.join("; ") }); return; }
        var key = g + "|" + c("kk").toLowerCase(), ex = A.comps[key];
        if (ex) { ex.dup = true; A.warns.push("komponen " + c("kk") + " ganda; baris terakhir dipakai"); A.rows.splice(A.rows.indexOf(ex), 1); }
        var cr = { g: g, code: c("kk"), name: c("nk"), unit: c("uk"), koef: koef, price: price, line: line };
        A.rows.push(cr); A.comps[key] = cr;
      });
      r.cnt.an = order.length;
      order.forEach(function (A) {
        if (!A.name) A.errs.push("uraian_analisa kosong"); if (!A.unit) A.errs.push("satuan_analisa kosong");
        if (A.bad) A.errs.push(A.bad + " baris komponen galat");
        var blocked = A.errs.length && (skipBad || !A.name || !A.unit);
        if (blocked || (!A.rows.length && A.errs.length)) { A.st = "err"; r.cnt.bad++; return; }
        A.st = existing[A.code] ? "upd" : "add"; r.cnt[A.st]++; r.cnt.ok++; r.cnt.comp += A.rows.length;
        var sub = 0; A.rows.forEach(function (x) { sub += x.koef * x.price; }); A.sub = Math.round(sub * 100) / 100;
      });
      if (mode === "replace") r.cnt.del = Object.keys(existing).filter(function (k) { return !by[k] || by[k].st === "err"; }).length;
      r.A = order; return r;
    },
    build: function (A, existing) {
      var r2 = function (x) { return Math.round(x * 100) / 100; };
      var oh = A.oh != null ? A.oh : (existing && existing.ohPct != null ? +existing.ohPct : 0), out = { name: A.name, unit: A.unit, groups: [] }, sub = 0;
      AH.GORD.forEach(function (g) {
        var rows = A.rows.filter(function (x) { return x.g === g; }).map(function (x) { var am = r2(x.koef * x.price); sub += x.koef * x.price; return { code: x.code, name: x.name, unit: x.unit, koef: x.koef, price: x.price, amount: am }; });
        out.groups.push({ name: AH.GL[g], rows: rows });
      });
      out.subtotal = r2(sub); out.ohPct = oh; out.ohAmount = r2(sub * oh / 100); out.total = r2(sub + out.ohAmount);
      if (existing && existing.src) out.src = existing.src;
      return out;
    },
    codes: function (M) { return Object.keys(M).sort(function (a, b) { var k = function (c) { return String(c).split(".").map(function (x) { return ("0000" + x).slice(-4); }).join("."); }; return k(a) < k(b) ? -1 : 1; }); },
    /* rows: angka sebagai angka (Excel) atau teks berkoma (CSV) */
    rows: function (M, csv) {
      var rows = [AH.HDR];
      AH.codes(M).forEach(function (c) {
        var a = M[c], any = false, base = csv ? [I.cellOut(c), I.cellOut(a.name || ""), I.cellOut(a.unit || "")] : [c, a.name || "", a.unit || ""], oh = csv ? I.numStr(a.ohPct || 0) : +a.ohPct || 0;
        (a.groups || []).forEach(function (g) { var gk = AH.gOfName(g.name); (g.rows || []).forEach(function (x) { any = true; rows.push(base.concat(csv ? [gk, I.cellOut(x.code), I.cellOut(x.name), I.cellOut(x.unit || ""), I.numStr(x.koef), I.numStr(x.price), oh] : [gk, x.code || "", x.name || "", x.unit || "", +x.koef || 0, +x.price || 0, oh])); }); });
        if (!any) rows.push(base.concat(["", "", "", "", "", "", oh]));
      });
      return rows;
    },
    WIDTHS: [12, 44, 9, 9, 12, 36, 9, 11, 14, 11],
    template: function (name) {
      I.template(name || "template-ahsp.xlsx", { sheet: "AHSP", header: AH.HDR, widths: AH.WIDTHS,
        examples: [["A.CONTOH", "Contoh uraian pekerjaan", "m²", "upah", "L.CONTOH", "Contoh pekerja", "OH", 0, "", 0], ["A.CONTOH", "Contoh uraian pekerjaan", "m²", "bahan", "B.CONTOH", "Contoh bahan", "zak", 0, "", 0]],
        notes: [["kode_analisa", "ya", "Kode analisa (mis. sesuai lampiran Permen/Pergub). Satu analisa = beberapa baris komponen dengan kode yang sama."],
          ["uraian_analisa", "ya", "Uraian pekerjaan analisa."], ["satuan_analisa", "ya", "Satuan pekerjaan, mis. m², m³, Ls."],
          ["kelompok", "ya", "upah (tenaga), bahan, atau alat (peralatan/sewa)."], ["kode_komponen", "ya", "Kode harga di daftar Bahan / Upah / Sewa; harga proyek dicari lewat kode ini."],
          ["uraian_komponen", "ya", "Nama komponen."], ["satuan_komponen", "ya", "Satuan komponen, mis. OH, zak, jam."],
          ["koefisien", "ya", "Koefisien per satuan pekerjaan. Titik atau koma selalu dibaca sebagai desimal (0,0125 = 0.0125)."],
          ["harga", "tidak", "Harga komponen. Kosong = 0; harga proyek mengikuti daftar Bahan, Jasa & Sewa."],
          ["overhead_pct", "tidak", "Biaya umum & keuntungan (%) per analisa, 0–100. RAP: biasanya 0."]] });
    }
  };

  /* =====================================================
     Format: RAB (satu baris per item pekerjaan)
     ===================================================== */
  var RB = I.rab = {
    HDR: ["kode_wbs", "kategori_pekerjaan", "sub_kategori", "kelompok_pekerjaan", "uraian_pekerjaan", "spesifikasi", "satuan", "volume", "harga_satuan", "set_ahsp", "kode_ahsp", "jumlah", "bobot_pct"],
    ALIAS: {
      wbs: ["kodewbs", "wbs", "kode", "kodeitem"],
      sec: ["kategoripekerjaan", "kategori", "seksi", "section", "bagian", "divisi"],
      sub: ["subkategori", "subkategoripekerjaan", "sub", "subseksi", "subbagian"],
      grp: ["kelompokpekerjaan", "subkategoridetail", "kelompok", "group", "subkelompok"],
      name: ["uraianpekerjaan", "uraian", "item", "pekerjaan", "nama"],
      spec: ["spesifikasi", "spec", "spesifikasiteknis"],
      unit: ["satuan", "sat", "unit"],
      vol: ["volume", "vol", "kuantitas", "qty"],
      hs: ["hargasatuan", "hs", "hsrab", "harga"],
      set: ["setahsp", "setahsprab", "set"],
      ahsp: ["kodeahsp", "kodeahsprab", "ahsp"]
    },
    SETS: { pupr: "PUPR", dki: "DKI", rabsendiri: "RABSENDIRI", doing: "DOING", sendiri: "PROYEK", proyek: "PROYEK", analisissendiri: "PROYEK", "": "" },
    resolveSet: function (raw) {
      var k = I.norm(raw);
      if (RB.SETS[k] !== undefined) return RB.SETS[k];
      var S = window.DAStore;
      if (S && S.refreshAhspSets) S.refreshAhspSets();
      var psets = (S && S.PSETS) || [];
      for (var i = 0; i < psets.length; i++) {
        if (I.norm(psets[i]) === k) return psets[i];
      }
      return undefined;
    },
    WIDTHS: [13, 30, 32, 32, 42, 26, 8, 11, 16, 11, 12, 18, 10],
    rows: function (rab) {
      var out = [RB.HDR], tot = 0;
      (rab || []).forEach(function (s) { (s.subs || []).forEach(function (b) { (b.items || []).forEach(function (it) { tot += +it.jml || 0; }); }); });
      (rab || []).forEach(function (s) { (s.subs || []).forEach(function (b) { (b.items || []).forEach(function (it) {
        out.push([it.wbs || "", s.name || "", b.no === "-" ? "" : (b.name || ""), it.group || "", String(it.name || "").replace(/^-\s*/, ""), it.spec || "", it.unit || "", +it.vol || 0, +it.hs || 0,
          it.ahsp ? (it.ahspSet || "PUPR") : "", it.ahsp || "", Math.round((+it.jml || 0) * 100) / 100, tot ? Math.round((+it.jml || 0) / tot * 1e5) / 1e3 : 0]);
      }); }); });
      return out;
    },
    template: function (name) {
      I.template(name || "template-rab.xlsx", { sheet: "RAB", header: RB.HDR, widths: RB.WIDTHS,
        examples: [
          ["1.00.01.01", "PEKERJAAN PERSIAPAN", "", "PEK. BONGKARAN", "Pembersihan & bongkar dinding eksisting", "Manual, puing dibuang keluar lokasi", "m²", 20, 45000, "PUPR", "", "", ""],
          ["3.03.01.01", "PEKERJAAN STRUKTUR", "PEKERJAAN KOLOM & BALOK PRAKTIS", "PEK. KOLOM PRAKTIS 15 x 15 CM", "Pasang bekisting kolom praktis", "Plywood 9mm + kaso 5/7", "m²", 21.3, 90000, "PUPR", "", "", ""]
        ],
        notes: [
          ["kode_wbs", "disarankan", "Kode item berurutan (mis. 3.03.01.01). Kosong = dibuat otomatis."],
          ["kategori_pekerjaan", "ya", "Tingkat 1 (Romawi I, II, III...): mis. PEKERJAAN PERSIAPAN, PEKERJAAN STRUKTUR, PEKERJAAN ARSITEKTUR."],
          ["sub_kategori", "tidak", "Tingkat 2 (Huruf A, B, C...): mis. PEKERJAAN KOLOM & BALOK PRAKTIS, PEKERJAAN DINDING LANTAI 1. Kosong = langsung di bawah Kategori."],
          ["kelompok_pekerjaan", "tidak", "Tingkat 3 (Sub Kategori Detail / Kelompok): mis. PEK. KOLOM PRAKTIS 15 x 15 CM, PEK. STRUKTUR PLAT LANTAI FASAD. Membuat posisi pekerjaan seperti Bekisting/Besi/Beton selalu jelas."],
          ["uraian_pekerjaan", "ya", "Tingkat 4 (Item pekerjaan): mis. PEK. PASANG BEKISTING, PEK. BESI 4D10 POLOS, PEK. SITEMIX BETON K250."],
          ["spesifikasi", "tidak", "Spesifikasi teknis singkat (tersinkron ke menu Spesifikasi Teknik)."],
          ["satuan", "ya", "Satuan pekerjaan (m², m³, m¹, Kg, Bh, Ls, dll.)."],
          ["volume", "ya", "Volume pekerjaan."],
          ["harga_satuan", "tidak", "Harga satuan RAB (Rp). Kosong = 0."],
          ["set_ahsp", "tidak", "PUPR, DKI, RABSENDIRI, DOING, PROYEK, atau set kustom dari Master Data. Kosong = PUPR."],
          ["kode_ahsp", "tidak", "Kode analisa AHSP acuan item."],
          ["jumlah, bobot_pct", "—", "Keluaran ekspor; dihitung ulang otomatis saat impor."]
        ],
        extra: ["Format kolom lama (seksi, sub, kelompok, uraian) tetap didukung otomatis saat impor."] });
    },
    /* analisa berkas terhadap RAB sekarang */
    analyze: function (text, rab, mode) {
      var P = I.parse(text), r = { fatal: "", items: [], cnt: { ok: 0, err: 0, dup: 0, add: 0, upd: 0, same: 0, del: 0 }, skipped: P.skipped };
      if (!P.rows.length) { r.fatal = "Tidak ada data. Pilih berkas atau tempel isi tabel."; return r; }
      var m = I.headerMap(P.rows[0], RB.ALIAS);
      var miss = ["sec", "name", "unit", "vol"].filter(function (k) { return m[k] < 0; });
      if (miss.length) { r.fatal = "Kolom wajib tidak ditemukan di baris pertama: " + miss.map(function (k) { return { sec: "kategori_pekerjaan", name: "uraian_pekerjaan", unit: "satuan", vol: "volume" }[k]; }).join(", ") + "."; return r; }
      var have = Object.create(null); (rab || []).forEach(function (s) { (s.subs || []).forEach(function (b) { (b.items || []).forEach(function (it) { have[it.wbs] = { it: it, sec: s.name, sub: b.no === "-" ? "" : b.name }; }); }); });
      var seen = Object.create(null);
      P.rows.slice(1).forEach(function (row, ix) {
        var c = function (k) { return I.cell(row, m[k]); };
        var it = { line: P.lines[ix + 1], errs: [], wbs: c("wbs"), sec: c("sec").toUpperCase(), sub: c("sub").toUpperCase(), group: c("grp"), name: c("name"), spec: c("spec"), unit: c("unit"),
          rawVol: c("vol"), rawHs: c("hs"), set: RB.resolveSet(c("set")), ahsp: c("ahsp"), st: "" };
        if (it.set === undefined) { it.errs.push("set_ahsp tidak dikenal (gunakan PUPR, DKI, RABSENDIRI, DOING, PROYEK, atau set kustom)"); it.set = ""; }
        if (!it.sec) it.errs.push("seksi kosong");
        if (!it.name) it.errs.push("uraian kosong");
        if (!it.unit) it.errs.push("satuan kosong");
        it.vol = I.num(it.rawVol); it.hs = it.rawHs === "" ? 0 : I.num(it.rawHs);
        if (isNaN(it.vol) || it.vol < 0) it.errs.push(it.rawVol === "" ? "volume kosong" : "volume bukan angka");
        if (isNaN(it.hs) || it.hs < 0) it.errs.push("harga_satuan bukan angka");
        if (it.wbs && it.wbs.length > 30) it.errs.push("kode_wbs terlalu panjang");
        if (!it.errs.length && it.wbs) { if (seen[it.wbs]) { it.st = "dup"; it.errs.push("kode_wbs ganda (baris " + seen[it.wbs] + ")"); } else seen[it.wbs] = it.line; }
        r.items.push(it);
      });
      r.items.forEach(function (it) {
        if (it.st === "dup") { r.cnt.dup++; return; }
        if (it.errs.length) { it.st = "err"; r.cnt.err++; return; }
        r.cnt.ok++;
        var ex = it.wbs && have[it.wbs];
        if (!ex) { it.st = "add"; r.cnt.add++; return; }
        var o = ex.it, same = ex.sec === it.sec && ex.sub === it.sub && String(o.name || "").replace(/^-\s*/, "") === it.name && (o.unit || "") === it.unit && +o.vol === it.vol && +o.hs === it.hs &&
          (o.group || "") === it.group && (o.spec || "") === it.spec && (o.ahsp || "") === it.ahsp;
        it.st = same ? "same" : "upd"; r.cnt[it.st]++;
      });
      if (mode === "replace") r.cnt.del = Object.keys(have).filter(function (w) { return !r.items.some(function (it) { return it.wbs === w && it.st !== "err" && it.st !== "dup"; }); }).length;
      return r;
    },
    /* bangun RAB baru. Gabung: item lama tetap, item berkode sama diperbarui (dipindah ke seksi/sub berkas), item baru ditambah.
       Ganti: RAB = isi berkas, tetapi data RAP / jadwal item berkode sama dipertahankan. */
    apply: function (rab, r, mode, roman, letter) {
      rab = JSON.parse(JSON.stringify(rab || []));
      var old = Object.create(null);
      rab.forEach(function (s) { (s.subs || []).forEach(function (b) { (b.items || []).forEach(function (it) { old[it.wbs] = it; }); }); });
      var good = r.items.filter(function (it) { return it.st === "add" || it.st === "upd" || it.st === "same"; });
      if (mode === "replace") rab = [];
      else good.forEach(function (it) { if (it.wbs && old[it.wbs]) rab.forEach(function (s) { (s.subs || []).forEach(function (b) { b.items = b.items.filter(function (x) { return x.wbs !== it.wbs; }); }); }); });
      function secOf(name) { var s = rab.filter(function (x) { return String(x.name).toUpperCase() === name; })[0]; if (!s) { s = { no: "", name: name, total: 0, subs: [] }; rab.push(s); } return s; }
      function subOf(s, name) {
        if (!name) { var d = s.subs.filter(function (b) { return b.no === "-"; })[0]; if (!d) { d = { no: "-", name: "", total: 0, items: [] }; s.subs.unshift(d); } return d; }
        var b = s.subs.filter(function (x) { return x.no !== "-" && String(x.name).toUpperCase() === name; })[0]; if (!b) { b = { no: "?", name: name, total: 0, items: [] }; s.subs.push(b); } return b;
      }
      var used = Object.create(null); rab.forEach(function (s) { s.subs.forEach(function (b) { b.items.forEach(function (it) { used[it.wbs] = 1; }); }); });
      good.forEach(function (it) { if (it.wbs) used[it.wbs] = 1; });
      var subGrpMap = Object.create(null);
      function genWbs(si, bi, group) {
        var gNum = 0, gName = String(group || "").trim();
        if (gName) {
          var sbk = si + ":" + bi, gm = subGrpMap[sbk] || (subGrpMap[sbk] = { seq: 0, by: Object.create(null) });
          var gk = gName.toLowerCase();
          if (gm.by[gk] == null) { gm.seq++; gm.by[gk] = gm.seq; }
          gNum = gm.by[gk];
        }
        var n = 0, w;
        do { n++; w = (si + 1) + "." + ("0" + bi).slice(-2) + "." + ("0" + gNum).slice(-2) + "." + ("0" + n).slice(-2); } while (used[w]);
        used[w] = 1;
        return w;
      }
      good.forEach(function (it) {
        var s = secOf(it.sec), b = subOf(s, it.sub), o = it.wbs && old[it.wbs] ? old[it.wbs] : { hsMaterial: 0, hsJasa: 0, hsRAP: 0, jmlRAP: 0, margin: 0, jml: 0, bobot: 0, plan: [] };
        var unchangedHs = ((+o.hsMaterial || 0) + (+o.hsJasa || 0)) === 0 && (+o.hsRAP || 0) === (+o.hs || 0);
        o.wbs = it.wbs || genWbs(rab.indexOf(s), b.no === "-" ? 0 : s.subs.filter(function (x) { return x.no !== "-"; }).indexOf(b) + 1, it.group); o.name = it.name; o.group = it.group || ""; o.spec = it.spec || null; o.unit = it.unit; o.vol = it.vol;
        if (unchangedHs) o.hsRAP = it.hs;   // RAP ikut harga RAB selama belum disusun di RAP
        o.hs = it.hs; o.ahsp = it.ahsp || ""; o.ahspSet = it.set || o.ahspSet || "PUPR";
        b.items.push(o);
      });
      rab = rab.filter(function (s) { s.subs = s.subs.filter(function (b) { return b.items.length || b.no !== "-" || s.subs.length === 1; }); return s.subs.some(function (b) { return b.items.length; }) || mode !== "replace"; });
      rab.forEach(function (s, i) { s.no = roman(i + 1); if (!s.subs.length) s.subs.push({ no: "-", name: "", total: 0, items: [] }); var k = 0; s.subs.forEach(function (b) { if (b.no !== "-") b.no = letter(k++); }); });
      return rab;
    }
  };
})();
