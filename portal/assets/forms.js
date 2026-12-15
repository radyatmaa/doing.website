/* =========================================================
   do/ing architecture — mesin formulir & laporan (DAForms)
   Satu skema per jenis dokumen → (1) daftar + alur status, (2) formulir web sederhana (simpan draf otomatis),
   (3) laporan A4 seragam berlogo (pratinjau + Unduh PDF lewat report.js).

   Pakai di halaman:  <div data-forms="LH"></div>   (beberapa jenis: data-forms="RPB LPB" → tab)
   Definisikan skema di JS halaman (dimuat SETELAH forms.js):  DAForms.define({ type: "LH", ... })
   Spesifikasi skema lengkap: docs/panduan-pengembangan-portal.md
   ========================================================= */
(function () {
  "use strict";
  var S = window.DAStore, F = S.fmt, esc = F.esc;
  var REG = {};
  var LEGACY_GHOSTS = { admin157: 1, "head.konstruksi": 1, "head.desain": 1, "sm.leis": 1, "staf.finance": 1, "tl.lapangan2": 1 };

  function cssEsc(v) {
    var s = String(v == null ? "" : v);
    return (window.CSS && CSS.escape) ? CSS.escape(s) : s.replace(/([^\w-])/g, "\\$1");
  }
  function sameUser(a, b) {
    return !!a && !!b && String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
  }
  function notifyErr(msg) {
    if (window.DAUI && DAUI.alert) DAUI.alert(msg);
    else if (window.DAUI && DAUI.toast) DAUI.toast(msg, "bad");
  }

  /* ---------------- registri ---------------- */
  function define(sc) {
    if (!sc || !sc.type) throw new Error("Skema butuh type");
    sc.title = sc.title || sc.type;
    sc.fields = sc.fields || [];
    if (sc.page) S.registerPage(sc.type, sc.page);
    REG[sc.type] = sc;
    return sc;
  }
  function schema(type) { return REG[type] || null; }

  /* ---------------- konteks untuk fungsi skema ---------------- */
  function ctx() {
    var c = {
      project: S.project(), user: S.session(), today: S.today(), hasBase: S.hasBase(),
      data: S.data, setData: S.setData, calc: window.DACalc, fmt: F, docs: S.docs, store: S
    };
    var items = null;
    Object.defineProperty(c, "items", { get: function () { return items || (items = DACalc.rabItems()); } });
    Object.defineProperty(c, "weeks", { get: function () { return S.data("weeks"); } });
    return c;
  }

  /* ---------------- akses nilai lewat path "a.3.b" ---------------- */
  function getP(obj, path) { return String(path).split(".").reduce(function (o, k) { return o == null ? undefined : o[k]; }, obj); }
  function setP(obj, path, val) {
    var ks = String(path).split("."), o = obj;
    for (var i = 0; i < ks.length - 1; i++) { if (o[ks[i]] == null) o[ks[i]] = /^\d+$/.test(ks[i + 1]) ? [] : {}; o = o[ks[i]]; }
    o[ks[ks.length - 1]] = val;
  }

  /* ---------------- format tampilan nilai ---------------- */
  function show(f, v, c) {
    if (v == null || v === "") return "";
    switch (f.type) {
      case "money": return F.rp(v);
      case "number": return F.num(v, f.decimals == null ? (Math.round(v) === +v ? 0 : 2) : f.decimals);
      case "percent": return F.pct(v, f.decimals == null ? 2 : f.decimals);
      case "date": return F.date(v);
      case "checkbox": return v ? "Ya" : "Tidak";
      case "user": var u = (S.load("da_users", []) || []).filter(function (x) { return sameUser(x.username, v); })[0]; return u ? u.name : v;
      case "doc": var d = S.docs.get(v); return d ? d.no + (d.title ? " — " + d.title : "") : v;
      case "computed":
        return f.format ? show({ type: f.format, decimals: f.decimals }, v, c) : String(v);
      default: return String(v);
    }
  }
  function isNumType(t) { return t === "money" || t === "number" || t === "percent"; }
  function resolveOptions(f, c) {
    var o = typeof f.options === "function" ? f.options(c) : (f.options || []);
    return o.map(function (x) { return typeof x === "object" ? x : { value: x, label: x }; });
  }
  function dflt(f, c, doc) { return typeof f.default === "function" ? f.default(c, doc) : f.default; }

  /* ---------------- input tunggal (formulir) ---------------- */
  var wbsCache = null;
  if (S.on) {
    S.on("data", function (e) { if (!e || e.key === "rab" || e.sync) wbsCache = null; });
    S.on("project", function () { wbsCache = null; });
  }
  function wbsOptions(c) {
    if (wbsCache) return wbsCache;
    var out = '<option value="">— pilih item RAB —</option>', cur = null;
    c.items.forEach(function (it) {
      var grpKey = it.sec + "||" + (it.sub || "") + "||" + (it.subName || "");
      if (grpKey !== cur) {
        if (cur) out += "</optgroup>";
        var lbl = it.sec + ". " + (it.secName || "") + (it.subName ? " › " + (it.sub ? it.sub + ". " : "") + it.subName : "");
        out += '<optgroup label="' + esc(lbl) + '">';
        cur = grpKey;
      }
      var gPrefix = it.group ? "[" + String(it.group).trim() + "] " : "";
      out += '<option value="' + esc(it.wbs) + '">' + esc(it.wbs + " · " + gPrefix + it.name.replace(/^-\s*/, "")) + "</option>";
    });
    return (wbsCache = out + (cur ? "</optgroup>" : ""));
  }
  function inputHtml(f, v, path, c, ro) {
    var id = "fx-" + String(path).replace(/\./g, "-"), req = f.required ? " required" : "", dis = ro || f.readonly ? " disabled" : "";
    var common = ' id="' + esc(id) + '" data-path="' + esc(path) + '" data-type="' + esc(f.type) + '"' + req + dis + (f.placeholder ? ' placeholder="' + esc(f.placeholder) + '"' : "");
    v = v == null ? "" : v;
    switch (f.type) {
      case "textarea": return "<textarea" + common + ' rows="' + esc(f.rows || 3) + '">' + esc(v) + "</textarea>";
      case "number": case "money": case "percent":
        return '<input type="number" inputmode="decimal" step="' + esc(f.step || "any") + '"' + (f.min != null ? ' min="' + esc(f.min) + '"' : "") + (f.max != null ? ' max="' + esc(f.max) + '"' : "") + common + ' value="' + esc(v) + '">' +
          (f.type === "money" ? '<span class="fx-unit">Rp</span>' : f.type === "percent" ? '<span class="fx-unit">%</span>' : "");
      case "date": return '<input type="date"' + common + ' value="' + esc(v) + '">';
      case "time": return '<input type="time"' + common + ' value="' + esc(v) + '">';
      case "checkbox": return '<input type="checkbox"' + common + (v ? " checked" : "") + ">";
      case "select": case "user": case "doc": case "wbs":
        var opts = "";
        if (f.type === "wbs") {
          var targetVal = 'value="' + esc(v) + '"';
          opts = wbsOptions(c).replace(targetVal, function () { return targetVal + " selected"; });
        } else {
          var list = f.type === "user" ? S.users().map(function (u) { return { value: u.username, label: u.name + " · " + u.tier }; })
            : f.type === "doc" ? S.docs.list({ type: f.docType, where: f.where }).map(function (d) { return { value: d.id, label: d.no + (d.title ? " — " + d.title : "") + " (" + (S.STATUS[d.status] || [0, d.status])[1] + ")" }; })
            : resolveOptions(f, c);
          opts = '<option value="">' + esc(f.empty || "— pilih —") + "</option>" + list.map(function (o) {
            return '<option value="' + esc(o.value) + '"' + (String(o.value) === String(v) ? " selected" : "") + ">" + esc(o.label) + "</option>";
          }).join("");
          if (v !== "" && !list.some(function (o) { return String(o.value) === String(v); })) opts += '<option value="' + esc(v) + '" selected>' + esc(v) + "</option>";
        }
        return "<select" + common + ">" + opts + "</select>";
      case "computed": return '<output class="fx-calc" data-calc="' + esc(path) + '">' + esc(show(f, v, c)) + "</output>";
      default: return '<input type="text"' + common + ' value="' + esc(v) + '"' + (f.list ? ' list="' + esc(id) + '-dl"' : "") + ">" +
        (f.list ? '<datalist id="' + esc(id) + '-dl">' + resolveOptions({ options: f.list }, c).map(function (o) { return '<option value="' + esc(o.value) + '">'; }).join("") + "</datalist>" : "");
    }
  }

  /* ---------------- formulir lengkap ---------------- */
  function formHtml(sc, doc, c, ro) {
    var h = '<div class="fx-grid">';
    sc.fields.forEach(function (f) {
      if (f.show && !f.show(doc, c)) return;
      if (f.editor === false) return;
      if (f.type === "section") { h += '<h3 class="fx-section">' + esc(f.label) + "</h3>" + (f.help ? '<p class="fx-help fx-full">' + esc(f.help) + "</p>" : ""); return; }
      var v = getP(doc.data, f.key);
      var full = f.full || ["textarea", "table", "photos", "files", "html"].indexOf(f.type) >= 0;
      h += '<div class="fx-field' + (full ? " fx-full" : "") + (f.half === false ? " fx-full" : "") + '" data-field="' + esc(f.key) + '">';
      if (f.type === "table") h += tableHtml(f, v || [], f.key, c, ro, doc);
      else if (f.type === "photos" || f.type === "files") h += filesHtml(f, v || [], f.key, ro);
      else if (f.type === "html") h += '<div class="fx-html" data-html="' + esc(f.key) + '">' + (f.render ? f.render(doc, c, ro) : "") + "</div>";
      else {
        h += '<label for="fx-' + esc(String(f.key).replace(/\./g, "-")) + '">' + esc(f.label) + (f.required ? ' <span class="fx-req" aria-hidden="true">*</span>' : "") + "</label>";
        h += '<div class="fx-input' + (f.type === "money" || f.type === "percent" ? " fx-input--unit" : "") + '">' + inputHtml(f, v, f.key, c, ro) + "</div>";
      }
      if (f.help && f.type !== "section") h += '<p class="fx-help">' + esc(f.help) + "</p>";
      h += "</div>";
    });
    return h + "</div>";
  }

  function tableHtml(f, rows, path, c, ro, doc) {
    var cols = f.columns.filter(function (col) { return col.editor !== false; });
    var h = '<div class="fx-tablehead"><span class="fx-label">' + esc(f.label) + (f.required ? ' <span class="fx-req">*</span>' : "") + "</span>";
    if (!ro && f.seed) h += '<button type="button" class="btn btn--sm" data-act="seed" data-path="' + esc(path) + '">' + esc(f.seedLabel || "Isi otomatis") + "</button>";
    h += "</div>";
    h += '<div class="fx-twrap"><table class="fx-table" data-table="' + esc(path) + '"><thead><tr><th class="fx-rowno">No</th>';
    cols.forEach(function (col) { h += '<th' + (col.width ? ' style="width:' + esc(col.width) + '"' : "") + (isNumType(col.type) || col.format && isNumType(col.format) ? ' class="num"' : "") + ">" + esc(col.label) + "</th>"; });
    h += (ro || f.fixedRows ? "" : '<th class="fx-rowact"><span class="sr-only">Aksi</span></th>') + "</tr></thead><tbody>";
    rows.forEach(function (r, i) {
      h += "<tr>" + '<td class="fx-rowno">' + (i + 1) + "</td>";
      cols.forEach(function (col) {
        var p = path + "." + i + "." + col.key;
        h += '<td data-label="' + esc(col.label) + '"' + (col.type === "computed" ? ' class="num"' : "") + ">" + inputHtml(col, r[col.key], p, c, ro || (col.readonlyIf && col.readonlyIf(r, doc, c))) + "</td>";
      });
      if (!ro && !f.fixedRows) h += '<td class="fx-rowact"><button type="button" class="fx-x" data-act="delrow" data-path="' + esc(path) + '" data-i="' + esc(i) + '" aria-label="Hapus baris ' + (i + 1) + '">×</button></td>';
      h += "</tr>";
    });
    if (!rows.length) h += '<tr class="fx-empty"><td colspan="' + (cols.length + 2) + '">Belum ada baris.' + (!ro && f.seed ? " Tekan “" + esc(f.seedLabel || "Isi otomatis") + "” atau tambah baris." : "") + "</td></tr>";
    h += "</tbody>";
    if (f.totals && f.totals.length) {
      h += '<tfoot><tr><td class="fx-rowno"></td>';
      cols.forEach(function (col, j) {
        h += f.totals.indexOf(col.key) >= 0 ? '<td class="num" data-total="' + esc(path + "." + col.key) + '"></td>' : "<td>" + (j === 0 ? "Jumlah" : "") + "</td>";
      });
      h += (ro || f.fixedRows ? "" : "<td></td>") + "</tr></tfoot>";
    }
    h += "</table></div>";
    if (!ro && !f.fixedRows) h += '<button type="button" class="btn btn--sm fx-addrow" data-act="addrow" data-path="' + esc(path) + '">+ ' + esc(f.addLabel || "Tambah baris") + "</button>";
    return h;
  }

  function filesHtml(f, list, path, ro) {
    var photo = f.type === "photos";
    var h = '<span class="fx-label">' + esc(f.label) + (f.required ? ' <span class="fx-req">*</span>' : "") + "</span>";
    h += '<div class="fx-files' + (photo ? " fx-files--photo" : "") + '" data-files="' + esc(path) + '">';
    list.forEach(function (m, i) {
      var fname = String(m.name || "file");
      h += '<figure class="fx-file" data-i="' + esc(i) + '">';
      if (photo) h += '<img alt="' + esc(m.caption || fname) + '" data-file-id="' + esc(m.fileId) + '" loading="lazy">';
      else h += '<span class="fx-fileicon" aria-hidden="true">' + esc((fname.split(".").pop() || "").toUpperCase().slice(0, 4)) + "</span>";
      h += "<figcaption>";
      if (photo) h += ro ? esc(m.caption || "") : '<input type="text" data-path="' + esc(path + "." + i + ".caption") + '" data-type="text" value="' + esc(m.caption || "") + '" placeholder="Keterangan foto" aria-label="Keterangan foto ' + (i + 1) + '">';
      else h += "<strong>" + esc(fname) + "</strong>";
      h += '<span class="fx-meta">' + esc(F.bytes(m.size || 0)) + (m.origSize && m.origSize > m.size ? " (asli " + esc(F.bytes(m.origSize)) + ")" : "") + (m.w ? " · " + esc(m.w) + "×" + esc(m.h) : "") + "</span>";
      h += '<span class="btn-row"><button type="button" class="btn btn--sm" data-act="dlfile" data-id="' + esc(m.fileId) + '" data-name="' + esc(fname) + '">Unduh</button>' +
        (ro ? "" : '<button type="button" class="btn btn--sm" data-act="delfile" data-path="' + esc(path) + '" data-i="' + esc(i) + '">Hapus</button>') + "</span>";
      h += "</figcaption></figure>";
    });
    if (!list.length) h += '<p class="muted small">Belum ada ' + (photo ? "foto" : "file") + ".</p>";
    h += "</div>";
    if (!ro) {
      var acc = f.accept || (photo ? "image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" : ".pdf,.txt,.csv,.doc,.docx,.xls,.xlsx,image/jpeg,image/png,image/webp");
      h += '<div class="fx-uprow"><label class="btn btn--sm fx-upload">' + (photo ? "+ Tambah foto" : "+ Unggah file") +
        '<input type="file" class="sr-only" data-upload="' + esc(path) + '"' + (acc ? ' accept="' + esc(acc) + '"' : "") + (f.multiple === false ? "" : " multiple") + "></label>" +
        (photo ? '<label class="small muted" style="display:inline-flex;align-items:center;gap:6px;margin-left:10px;cursor:pointer"><input type="checkbox" data-wm-opt="' + esc(path) + '" checked> Stempel tanggal &amp; GPS</label>' : "") + "</div>";
      h += '<span class="fx-meta" data-upmsg="' + esc(path) + '">' + (photo ? "Foto dikompres otomatis (maks 1920 px) &amp; diberi stempel tanggal, proyek, dan GPS." : "Gambar dikompres otomatis; PDF/CSV/TXT/Office disimpan aman (maks 25 MB).") + "</span>";
    }
    return h;
  }

  /* ---------------- hitungan (kolom computed, total) ---------------- */
  function compute(sc, doc, c) {
    sc.fields.forEach(function (f) {
      if (f.type === "table") {
        var rows = getP(doc.data, f.key) || [];
        rows.forEach(function (r, i) { f.columns.forEach(function (col) { if (col.calc) r[col.key] = col.calc(r, doc, c, i); }); });
      } else if (f.calc) setP(doc.data, f.key, f.calc(doc, c));
    });
    if (sc.compute) sc.compute(doc, c);
  }
  function refreshCalc(root, sc, doc, c) {
    root.querySelectorAll("[data-calc]").forEach(function (el) {
      var p = el.getAttribute("data-calc"), f = fieldAt(sc, p);
      if (f) el.textContent = show(f, getP(doc.data, p), c);
    });
    root.querySelectorAll("[data-total]").forEach(function (el) {
      var p = el.getAttribute("data-total"), k = p.split("."), col = k.pop(), rows = getP(doc.data, k.join(".")) || [];
      var f = fieldAt(sc, k.join(".") + ".0." + col) || { type: "number" };
      el.textContent = show(f.type === "computed" ? { type: f.format || "number", decimals: f.decimals } : f, DACalc.sum(rows, col), c);
    });
    root.querySelectorAll("[data-path]").forEach(function (el) {
      if (el === document.activeElement || el.tagName === "BUTTON") return;
      var v = getP(doc.data, el.getAttribute("data-path"));
      if (el.type === "checkbox") el.checked = !!v; else if (el.tagName !== "OUTPUT" && el.type !== "file" && v != null && String(el.value) !== String(v)) el.value = v;
    });
  }
  function fieldAt(sc, path) {
    var ks = path.split("."), f = sc.fields.filter(function (x) { return x.key === ks[0]; })[0];
    if (!f) { f = sc.fields.filter(function (x) { return x.key === path; })[0]; return f || null; }
    if (f.type === "table" && ks.length >= 3) return f.columns.filter(function (col) { return col.key === ks[2]; })[0] || null;
    return f;
  }

  /* ---------------- laporan (format seragam) ---------------- */
  function reportHtml(sc, doc, c) {
    var title = typeof sc.reportTitle === "function" ? sc.reportTitle(doc, c) : (sc.reportTitle || sc.title);
    var orient = typeof sc.orientation === "function" ? sc.orientation(doc, c) : (sc.orientation || "portrait");
    var meta = (sc.meta ? sc.meta(doc, c) : sc.fields.filter(function (f) { return f.meta; }).map(function (f) { return [f.printLabel || f.label.toUpperCase(), show(f, getP(doc.data, f.key), c)]; }));
    var sign = typeof sc.sign === "function" ? sc.sign(doc, c) : sc.sign;
    var signAttr = sign === "none" ? "none" : (sign || [["Dibuat oleh", "Pembuat"], ["Diperiksa oleh", "Pemeriksa"], ["Disetujui oleh", "Penyetuju"]]).map(function (s, i, arr) {
      var who = i === 0 ? doc.authorName || doc.author : i === 1 ? doc.checkedBy : doc.approvedBy;
      var when = i === 0 ? doc.submittedAt : i === 1 ? doc.checkedAt : doc.approvedAt;
      var nm = who ? (((S.load("da_users", []) || []).filter(function (u) { return sameUser(u.username, who); })[0] || {}).name || who) : "";
      var bySlot = function (k) { return (doc.signs || []).filter(function (x) { return x.slot === k; })[0]; };
      var sg = arr.length === 2 && i === 1 ? bySlot(2) || bySlot(1) : bySlot(i);
      if (sg) { nm = sg.name; return [s[0], s[1], nm, "", sg.user + ":" + (sg.ver || ""), sg.at].map(function (x) { return String(x || "").replace(/[|;]/g, " "); }).join("|"); }
      return [s[0], s[1], nm, when && doc.status !== "draf" ? "✓ " + F.dateShort(when.slice(0, 10)) : ""].join("|");
    }).join(";");
    var h = '<article class="report' + (orient === "landscape" ? " report--landscape" : "") + '" id="rp-' + esc(doc.id) + '" data-report-title="' + esc(title) +
      '" data-report-no="' + esc(doc.no + (doc.rev ? " rev." + doc.rev : "")) + '" data-report-date="' + esc((doc.data.date || doc.created || "").slice(0, 10)) +
      '" data-report-status="' + esc((S.STATUS[doc.status] || [0, doc.status])[1]) + '" data-report-meta="' + esc(meta.filter(function (m) { return m[1] !== "" && m[1] != null; }).map(function (m) { return String(m[0]).replace(/[|;]/g, " ") + "|" + String(m[1]).replace(/[|;]/g, ","); }).join(";")) +
      '" data-report-sign="' + esc(signAttr) + '"' + (sc.scope === "global" || sc.noProject ? " data-report-noproject" : "") + ">";
    h += sc.report ? sc.report(doc, c) : autoBody(sc, doc, c);
    return h + "</article>";
  }
  function autoBody(sc, doc, c) {
    var h = "", kv = [];
    function flush() { if (kv.length) { h += '<table class="report__kv">' + kv.join("") + "</table>"; kv = []; } }
    sc.fields.forEach(function (f) {
      if (f.meta || f.print === false || (f.show && !f.show(doc, c))) return;
      var v = getP(doc.data, f.key);
      if (f.type === "section") { flush(); h += "<h3>" + esc(f.printLabel || f.label) + "</h3>"; return; }
      if (f.type === "table") { flush(); h += tableReport(f, v || [], c, doc); return; }
      if (f.type === "photos") { flush(); h += photosReport(f, v || []); return; }
      if (f.type === "files") { flush(); if ((v || []).length) h += '<p class="report__note"><strong>' + esc(f.printLabel || f.label) + ":</strong> " + v.map(function (m) { return esc(m.name); }).join(", ") + "</p>"; return; }
      if (f.type === "html") { flush(); h += f.print ? f.print(doc, c) : (f.render ? f.render(doc, c, true) : ""); return; }
      if (f.type === "textarea") { flush(); if (v) h += '<div class="report__text"><strong>' + esc(f.printLabel || f.label) + "</strong><p>" + esc(v).replace(/\n/g, "<br>") + "</p></div>"; return; }
      if (v === "" || v == null) return;
      kv.push("<tr><th>" + esc(f.printLabel || f.label) + "</th><td>:</td><td>" + esc(show(f, v, c)) + "</td></tr>");
    });
    flush();
    return h;
  }
  function tableReport(f, rows, c, doc) {
    var cols = f.columns.filter(function (col) { return col.print !== false; });
    var h = (f.printLabel !== "" ? "<h3>" + esc(f.printLabel || f.label) + "</h3>" : "") + '<div class="rtable-wrap"><table class="rtable"><thead><tr><th class="ctr" style="width:28px">No</th>';
    cols.forEach(function (col) { h += "<th" + (col.width ? ' style="width:' + esc(col.width) + '"' : "") + ">" + esc(col.printLabel || col.label) + "</th>"; });
    h += '</tr><tr class="colno"><th>[1]</th>' + cols.map(function (_, i) { return "<th>[" + (i + 2) + "]</th>"; }).join("") + "</tr></thead><tbody>";
    rows.forEach(function (r, i) {
      h += '<tr><td class="ctr">' + (i + 1) + "</td>" + cols.map(function (col) {
        var t = col.type === "computed" ? col.format : col.type;
        var cls = isNumType(t) ? "num" : col.align === "center" || t === "date" || t === "wbs" || t === "checkbox" ? "ctr" : "";
        return "<td" + (cls ? ' class="' + esc(cls) + '"' : "") + ">" + esc(show(col.type === "computed" ? { type: "computed", format: col.format, decimals: col.decimals } : col, r[col.key], c)) + "</td>";
      }).join("") + "</tr>";
    });
    if (!rows.length) h += '<tr><td colspan="' + (cols.length + 1) + '" class="ctr">—</td></tr>';
    h += "</tbody>";
    if (f.totals && f.totals.length) {
      h += "<tfoot><tr><td></td>" + cols.map(function (col, j) {
        if (f.totals.indexOf(col.key) < 0) return "<td>" + (j === 0 ? "JUMLAH" : "") + "</td>";
        var t = col.type === "computed" ? { type: col.format || "number", decimals: col.decimals } : col;
        return '<td class="num">' + esc(show(t, DACalc.sum(rows, col.key), c)) + "</td>";
      }).join("") + "</tr></tfoot>";
    }
    return h + "</table></div>";
  }
  function photosReport(f, list) {
    if (!list.length) return "";
    return "<h3>" + esc(f.printLabel || f.label) + '</h3><div class="report__photos">' + list.map(function (m, i) {
      return '<figure><img alt="' + esc(m.caption || m.name) + '" data-file-id="' + esc(m.fileId) + '"><figcaption>' + (i + 1) + ". " + esc(m.caption || m.name) + "</figcaption></figure>";
    }).join("") + "</div>";
  }
  function loadImages(root) {
    var ps = [];
    root.querySelectorAll("img[data-file-id]").forEach(function (img) {
      if (img.getAttribute("src")) return;
      ps.push(DAFiles.url(img.getAttribute("data-file-id")).then(function (u) {
        if (!u) { img.alt = "(foto tidak ditemukan)"; return; }
        return new Promise(function (res) { img.onload = img.onerror = res; img.src = u; });
      }).catch(function () {}));
    });
    return Promise.all(ps);
  }
  function printDoc(doc) {
    var sc = schema(doc.type), c = ctx();
    if (!sc) { notifyErr("Skema " + doc.type + " belum dimuat di halaman ini."); return; }
    compute(sc, doc, c);
    var host = document.getElementById("fx-print-host");
    if (!host) { host = document.createElement("div"); host.id = "fx-print-host"; host.className = "report-host"; document.querySelector("main") ? document.querySelector("main").appendChild(host) : document.body.appendChild(host); }
    host.innerHTML = reportHtml(sc, doc, c);
    var el = host.firstElementChild;
    DAReport.decorate(host);
    loadImages(host).then(function () { DAReport.print(el); });
  }

  /* ---------------- daftar + editor (mount) ---------------- */
  function statusBadge(st) { var s = S.STATUS[st] || ["neutral", st]; return '<span class="badge badge--' + esc(s[0]) + '">' + esc(s[1]) + "</span>"; }
  function summaryOf(sc, d, c) {
    if (sc.summary) return sc.summary(d, c);
    if (d.title) return d.title;
    var f = sc.fields.filter(function (x) { return (x.type === "text" || x.type === "textarea") && getP(d.data, x.key); })[0];
    return f ? String(getP(d.data, f.key)).slice(0, 80) : "";
  }

  function Mount(el, type, opts) {
    this.el = el; this.type = type; this.sc = schema(type); this.opts = opts || {};
    this.doc = null; this.dirty = false; this.timer = null;
    if (!this.sc) { el.innerHTML = '<p class="badge badge--bad">Skema ' + esc(type) + " belum didefinisikan.</p>"; return; }
    var self = this;
    window.addEventListener("hashchange", function () { self.route(); });
    el.addEventListener("click", function (e) { self.onClick(e); });
    el.addEventListener("input", function (e) { self.onInput(e); });
    el.addEventListener("change", function (e) { self.onInput(e, true); });
    el.addEventListener("submit", function (e) {
      if (e.target && e.target.classList && e.target.classList.contains("fx-form")) e.preventDefault();
    });
    window.addEventListener("beforeunload", function () { if (self.dirty) self.save(true); });
    window.addEventListener("da:before-project-switch", function () { if (self.dirty) self.save(true); });
    if (S.on) {
      S.on("docs", function (d) {
        if (!self.doc && !self.dirty && (!d || !d.type || d.type === self.type || d.sync)) self.list();
      });
    }
    seedOnce(this.sc);
    this.route();
  }
  function hydrate(sc, d) {
    var c = ctx();
    sc.fields.forEach(function (f) { if (getP(d.data, f.key) === undefined) { var v = dflt(f, c, d); if (v !== undefined) setP(d.data, f.key, v); } });
    if (!d.data.date && sc.fields.some(function (f) { return f.key === "date"; })) d.data.date = S.today();
    if (sc.init) {
      var t = { id: d.id, type: d.type, project: d.project, no: d.no, data: {} };
      try { sc.init(t, c); } catch (e) {}
      Object.keys(t.data).forEach(function (k) { if (d.data[k] === undefined) d.data[k] = t.data[k]; });
    }
    compute(sc, d, c);
    delete d.hydrate;
    return d;
  }

  Mount.prototype.route = function () {
    var h = decodeURIComponent(location.hash.slice(1)), m = h.split(":");
    if (m[0] === this.type && m[1] === "new") return this.openNew();
    if (m[0] === this.type && m[1]) {
      var d = S.docs.get(m[1]);
      if (d) {
        if (d.hydrate) { hydrate(this.sc, d); S.docs.save(d); }
        this.isNew = false; return m[2] === "view" ? this.preview(d) : this.edit(d);
      }
    }
    if (this.dirty) this.save(true);
    this.list();
  };
  Mount.prototype.go = function (hash) { if (location.hash === "#" + hash) this.route(); else location.hash = hash; };
  Mount.prototype.list = function () {
    var sc = this.sc, c = ctx(), self = this;
    this.doc = null;
    var docs = S.docs.list({ type: this.type });
    var f = this.filter || "";
    var hf = this.hflt || (this.hflt = {});
    var sortState = this.sortState || { col: "", dir: "desc" };
    var cols = sc.list || [
      { label: "Tanggal", get: function (d) { return F.dateShort((d.data.date || d.created).slice(0, 10)); } },
      { label: "Ringkasan", get: function (d) { return esc(summaryOf(sc, d, c)); } }
    ];
    function stripHtml(s) { return String(s == null ? "" : s).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim(); }
    function colTextVal(col, d) {
      if (col.val) return String(col.val(d, c) == null ? "" : col.val(d, c));
      return stripHtml(col.get(d, c));
    }
    function colSortVal(col, d) {
      if (col.sortVal) return col.sortVal(d, c);
      if (col.num) return Number(String(colTextVal(col, d)).replace(/[^\d,-]/g, "").replace(",", ".")) || 0;
      return colTextVal(col, d).toLowerCase();
    }

    var shown = docs.filter(function (d) {
      if (f && d.status !== f) return false;
      if (sc.headFilters) {
        if (hf.__no && String(d.no || "").toLowerCase().indexOf(hf.__no.toLowerCase()) < 0) return false;
        if (hf.__status) {
          if (hf.__status === "__unconfirmed__") { if (!(d.data && d.data.unconfirmed)) return false; }
          else if (d.status !== hf.__status) return false;
        }
        if (hf.__author && String(d.authorName || d.author || "") !== hf.__author) return false;
        for (var ci = 0; ci < cols.length; ci++) {
          var fv = hf["c" + ci];
          if (!fv) continue;
          var col = cols[ci];
          if (col.filter === "select") {
            if (colTextVal(col, d) !== fv) return false;
          } else if (col.filter === "num") {
            var minV = Number(String(fv).replace(/[^\d.-]/g, ""));
            if (!isNaN(minV) && Number(colSortVal(col, d)) < minV) return false;
          } else {
            if (colTextVal(col, d).toLowerCase().indexOf(fv.toLowerCase()) < 0) return false;
          }
        }
      }
      return true;
    });
    var q = (this.q || "").toLowerCase();
    if (q) shown = shown.filter(function (d) { return (d.no + " " + d.title + " " + summaryOf(sc, d, c)).toLowerCase().indexOf(q) >= 0; });

    if (sc.headFilters && sortState.col) {
      var mul = sortState.dir === "asc" ? 1 : -1;
      shown = shown.slice().sort(function (a, b) {
        var va, vb;
        if (sortState.col === "__no") { va = String(a.no || "").toLowerCase(); vb = String(b.no || "").toLowerCase(); }
        else if (sortState.col === "__status") { va = String(a.status || ""); vb = String(b.status || ""); }
        else if (sortState.col === "__author") { va = String(a.authorName || a.author || "").toLowerCase(); vb = String(b.authorName || b.author || "").toLowerCase(); }
        else if (sortState.col.indexOf("c") === 0) {
          var colObj = cols[+sortState.col.slice(1)];
          va = colObj ? colSortVal(colObj, a) : "";
          vb = colObj ? colSortVal(colObj, b) : "";
        }
        if (typeof va === "number" && typeof vb === "number") return (va - vb) * mul;
        return String(va || "").localeCompare(String(vb || "")) * mul;
      });
    }

    var hasActiveHflt = !!(sc.headFilters && Object.keys(hf).some(function (k) { return !!hf[k]; }));
    var canNew = !sc.create || S.atLeast(sc.create);
    if (sc.single && docs.length) canNew = false;

    var h = '<div class="fx-listhead"><div><h2>' + esc(sc.listTitle || sc.title) + '</h2>' + (sc.intro ? '<p class="muted small">' + esc(sc.intro) + "</p>" : "") + "</div>";
    h += '<div class="fx-tools">';
    if (docs.length > 4) h += '<input type="search" class="fx-search" placeholder="Cari nomor/isi" aria-label="Cari ' + esc(sc.title) + '" value="' + esc(this.q || "") + '">';
    if (sc.workflow !== false && docs.length) h += '<select class="fx-filter" aria-label="Saring status"><option value="">Semua status</option>' + ["draf", "diajukan", "diperiksa", "disetujui", "dikembalikan"].map(function (k) { return '<option value="' + esc(k) + '"' + (f === k ? " selected" : "") + ">" + esc(S.STATUS[k][1]) + "</option>"; }).join("") + "</select>";
    if (canNew) h += '<button type="button" class="btn btn--primary" data-act="new">+ ' + esc(sc.newLabel || "Buat " + sc.title) + "</button>";
    h += "</div></div>";

    if (sc.headFilters && docs.length) {
      var numCol = cols.filter(function (co) { return co.num; })[0];
      var totShown = numCol ? shown.reduce(function (a, d) { return a + (Number(colSortVal(numCol, d)) || 0); }, 0) : 0;
      h += '<div class="fx-hflt-bar">' +
        '<span>Menampilkan <strong>' + shown.length + '</strong> dari <strong>' + docs.length + '</strong> dokumen' + (numCol ? ' · Total: <strong>' + F.rp(totShown) + '</strong>' : '') + '</span>' +
        (hasActiveHflt || sortState.col ? '<button type="button" class="btn btn--sm btn--ghost" data-act="reset-hflt">Reset Filter &amp; Urutan</button>' : '') +
      '</div>';
    }

    if (!docs.length || (!shown.length && !sc.headFilters)) {
      h += '<div class="fx-emptylist"><p>' + (docs.length ? "Tidak ada dokumen yang cocok dengan saringan ini." : "Belum ada " + esc(sc.title) + (sc.scope === "global" ? "." : " di proyek ini.")) + "</p>" +
        (canNew && !docs.length ? '<button type="button" class="btn btn--sm btn--primary" data-act="new">+ ' + esc(sc.newLabel || "Buat " + sc.title) + "</button>" : "") + "</div>";
    } else {
      var thSort = function (key, label, isNum) {
        if (!sc.headFilters) return "<th" + (isNum ? ' class="num"' : "") + ">" + esc(label) + "</th>";
        var active = sortState.col === key;
        var arrow = active ? (sortState.dir === "asc" ? " ▲" : " ▼") : " ⇅";
        return "<th" + (isNum ? ' class="num"' : "") + '><button type="button" class="fx-sortbtn' + (active ? " is-on" : "") + '" data-act="sort-col" data-sort="' + esc(key) + '">' + esc(label) + '<span class="fx-sortico">' + arrow + "</span></button></th>";
      };
      var filterRow = "";
      if (sc.headFilters) {
        var uniqVals = function (fn) {
          var seen = {}, out = [];
          docs.forEach(function (d) { var v = fn(d); if (v && !seen[v]) { seen[v] = 1; out.push(v); } });
          return out.sort();
        };
        var authors = uniqVals(function (d) { return String(d.authorName || d.author || ""); });
        var hasUnconf = docs.some(function (d) { return d.data && d.data.unconfirmed; });
        filterRow = '<tr class="fx-hflt-row">' +
          '<th><input type="search" class="fx-hflt" data-hflt="__no" placeholder="Filter no…" value="' + esc(hf.__no || "") + '"></th>' +
          cols.map(function (col, ci) {
            var k = "c" + ci, curV = hf[k] || "";
            if (col.filter === "select") {
              var opts = uniqVals(function (d) { return colTextVal(col, d); });
              return '<th><select class="fx-hflt" data-hflt="' + k + '"><option value="">Semua</option>' + opts.map(function (ov) {
                return '<option value="' + esc(ov) + '"' + (curV === ov ? " selected" : "") + ">" + esc(ov) + "</option>";
              }).join("") + "</select></th>";
            }
            var ph = col.filter === "date" ? "tgl / bln…" : col.filter === "num" ? "min Rp…" : "Filter…";
            return '<th><input type="search" class="fx-hflt" data-hflt="' + k + '" placeholder="' + ph + '" value="' + esc(curV) + '"></th>';
          }).join("") +
          (sc.workflow !== false
            ? '<th><select class="fx-hflt" data-hflt="__status"><option value="">Semua</option>' +
                (hasUnconf ? '<option value="__unconfirmed__"' + (hf.__status === "__unconfirmed__" ? " selected" : "") + '>Perlu Konfirmasi</option>' : '') +
                ["draf", "diajukan", "diperiksa", "disetujui", "dikembalikan"].map(function (k) {
                  return '<option value="' + esc(k) + '"' + (hf.__status === k ? " selected" : "") + ">" + esc(S.STATUS[k][1]) + "</option>";
                }).join("") + "</select></th>"
            : "") +
          '<th><select class="fx-hflt" data-hflt="__author"><option value="">Semua</option>' + authors.map(function (au) {
            return '<option value="' + esc(au) + '"' + (hf.__author === au ? " selected" : "") + ">" + esc(au) + "</option>";
          }).join("") + "</select></th>" +
          '<th>' + (hasActiveHflt ? '<button type="button" class="btn btn--sm btn--ghost" data-act="reset-hflt" style="padding:3px 7px;font-size:11px">Reset</button>' : '') + '</th>' +
        "</tr>";
      }

      var colSpan = cols.length + (sc.workflow !== false ? 4 : 3);
      h += '<div class="table-wrap fx-tbl" data-nocompact><table class="table fx-listtable"><thead><tr>' +
        thSort("__no", "No. dokumen", false) +
        cols.map(function (col, ci) { return thSort("c" + ci, col.label, col.num); }).join("") +
        (sc.workflow !== false ? thSort("__status", "Status", false) : "") +
        thSort("__author", "Pembuat", false) +
        '<th><span class="sr-only">Aksi</span></th></tr>' + filterRow + "</thead><tbody>";
      if (!shown.length) {
        h += '<tr><td colspan="' + colSpan + '" class="muted" style="text-align:center;padding:22px">Tidak ada dokumen yang cocok dengan filter tabel di atas.</td></tr>';
      } else {
        shown.forEach(function (d) {
          h += '<tr><td><a href="#' + esc(self.type + ":" + d.id) + '"><strong>' + esc(d.no) + "</strong></a>" + (d.rev ? ' <span class="muted small">rev.' + esc(d.rev) + "</span>" : "") + "</td>" +
            cols.map(function (col) { return "<td" + (col.num ? ' class="num"' : "") + ">" + col.get(d, c) + "</td>"; }).join("") +
            (sc.workflow !== false ? "<td>" + statusBadge(d.status) + "</td>" : "") + '<td class="small">' + esc(d.authorName || d.author) + "</td>" +
            '<td class="fx-rowbtns"><a class="btn btn--sm" href="#' + esc(self.type + ":" + d.id) + '">' + (S.docs.perms(d).edit ? "Ubah" : "Lihat") + '</a><button type="button" class="btn btn--sm btn--ghost" data-act="pdf" data-id="' + esc(d.id) + '">PDF</button></td></tr>';
        });
      }
      h += "</tbody></table></div>";
      /* ponsel: daftar jadi kartu (judul = nomor + status, satu baris meta, seluruh kartu bisa diketuk); laptop tetap tabel */
      h += '<ul class="fx-cards">';
      shown.forEach(function (d) {
        var meta = cols.slice(0, 3).map(function (col) { var v = col.get(d, c); return (v == null || v === "") ? "" : '<span class="fx-card__m"><span class="fx-card__l">' + esc(col.label) + "</span> " + v + "</span>"; }).filter(Boolean).join("");
        h += '<li class="fx-card"><a class="fx-card__main" href="#' + esc(self.type + ":" + d.id) + '"><span class="fx-card__t"><strong>' + esc(d.no) + "</strong>" + (d.rev ? ' <span class="muted small">rev.' + esc(d.rev) + "</span>" : "") + (sc.workflow !== false ? " " + statusBadge(d.status) : "") + '</span><span class="fx-card__meta">' + meta + '</span><span class="fx-card__by small muted">' + esc(d.authorName || d.author) + "</span></a>" +
          '<button type="button" class="btn btn--sm btn--ghost" data-act="pdf" data-id="' + esc(d.id) + '" aria-label="Unduh PDF ' + esc(d.no) + '">PDF</button></li>';
      });
      h += "</ul>";
    }
    this.el.innerHTML = h;
    if (this.opts.onList) this.opts.onList(this);
  };
  Mount.prototype.openNew = function () {
    var sc = this.sc, c = ctx();
    if (sc.create && !S.atLeast(sc.create)) { notifyErr("Peran Anda tidak bisa membuat " + sc.title + "."); this.go(this.type); return; }
    var d = S.docs.create(this.type, { data: {} }, { persist: false });
    sc.fields.forEach(function (f) { var v = dflt(f, c, d); if (v !== undefined) setP(d.data, f.key, v); });
    if (sc.fields.some(function (f) { return f.key === "date"; }) && !d.data.date) d.data.date = S.today();
    if (sc.init) sc.init(d, c);
    compute(sc, d, c);
    this.isNew = true;
    this.edit(d);
  };
  Mount.prototype.captureOpenSecs = function (docId) {
    if (!this.doc || this.doc.id !== docId) return null;
    var tgls = this.el.querySelectorAll(".fx-sec-tgl");
    if (!tgls.length) return null;
    var map = {};
    [].forEach.call(tgls, function (h, i) { map[i] = h.getAttribute("aria-expanded") === "true"; });
    return map;
  };
  Mount.prototype.edit = function (d, opts) {
    opts = opts || {};
    var sc = this.sc, c = ctx(), P = S.docs.perms(d), ro = !P.edit;
    var openMap = opts.keepScroll ? this.captureOpenSecs(d.id) : null;
    this.doc = d; this.dirty = false;
    compute(sc, d, c);
    var savedLabel = this.isNew
      ? "Draf baru · belum disimpan"
      : (d.status === "draf" && sc.workflow !== false ? "Draf tersimpan " + esc(F.time(d.updated)) + " · belum diajukan" : "Tersimpan " + esc(F.time(d.updated)));
    var h = '<div class="fx-bar"><a class="btn btn--sm btn--ghost" href="#' + esc(this.type) + '">← Daftar</a><div class="fx-title"><strong>' + esc(d.no) + "</strong>" + (d.rev ? " rev." + esc(d.rev) : "") + " " + statusBadge(d.status) +
      '<span class="fx-saved" aria-live="polite">' + savedLabel + "</span></div></div>";
    if (opts.postAction) h += opts.postAction;
    if (ro) h += '<p class="fx-lock">Dokumen berstatus <strong>' + esc((S.STATUS[d.status] || [0, d.status])[1]) + "</strong> — terkunci (hanya baca)." + (P.revise ? " Gunakan tombol “Buat Revisi” di bawah bila perlu mengubah." : "") + "</p>";
    var bodyHtml = formHtml(sc, d, c, ro);
    if (sc.titleField !== false) {
      var titleField = '<div class="fx-field fx-full fx-doctitle"><label for="fx-title">Judul / perihal</label><input id="fx-title" type="text" data-path="__title" value="' + esc(d.title) + '"' + (ro ? " disabled" : "") + ' placeholder="' + esc(sc.titlePlaceholder || "mis. " + sc.title + " " + F.date(S.today())) + '"></div>';
      bodyHtml = bodyHtml.replace('<div class="fx-grid">', '<div class="fx-grid">' + titleField);
    }
    h += '<form class="fx-form" novalidate>' + bodyHtml + "</form>";

    // Hirarki tombol jelas: TEPAT SATU btn--primary per status, aksi sekunder & destruktif terpisah
    var priBtns = "", extraBtns = "";
    var primarySet = false;
    if (!ro) priBtns += '<button type="button" class="btn' + (P.submit ? "" : " btn--primary") + '" data-act="save">' + (sc.workflow === false ? "Simpan" : "Simpan Draf") + "</button>";
    if (P.submit) { priBtns += '<button type="button" class="btn btn--primary" data-act="ajukan" title="Kirim untuk diperiksa/disetujui atasan (meminta tanda tangan Anda)">Ajukan untuk Disetujui</button>'; primarySet = true; }
    if (P.approve) {
      if (P.check) extraBtns += '<button type="button" class="btn" data-act="periksa" title="Tandai sudah diperiksa tanpa langsung menyetujui">Tandai Diperiksa</button>';
      priBtns += '<button type="button" class="btn btn--primary" data-act="setujui" title="Setujui & bubuhkan tanda tangan elektronik Anda">Setujui Dokumen</button>';
      primarySet = true;
    } else if (P.check) {
      priBtns += '<button type="button" class="btn btn--primary" data-act="periksa" title="Tandai diperiksa & bubuhkan tanda tangan elektronik Anda">Periksa &amp; Tanda Tangani</button>';
      primarySet = true;
    }
    if (P.ret) extraBtns += '<button type="button" class="btn btn--warn" data-act="kembalikan">Kembalikan untuk Revisi</button>';
    if (P.revise) extraBtns += '<button type="button" class="btn' + (primarySet ? "" : " btn--primary") + '" data-act="revisi">Buat Revisi</button>';
    (sc.actions || []).forEach(function (a, i) { if (!a.show || a.show(d, c)) extraBtns += '<button type="button" class="btn" data-act="custom" data-i="' + esc(i) + '">' + esc(a.label) + "</button>"; });

    var utilBtns = '<a class="btn btn--ghost" href="#' + esc(this.type + ":" + d.id + ":view") + '" data-act="previewlink">Pratinjau</a><button type="button" class="btn btn--ghost" data-act="pdf">Unduh PDF</button>';
    if (!this.isNew && (!sc.create || S.atLeast(sc.create)) && !sc.single) utilBtns += '<button type="button" class="btn btn--ghost" data-act="dup">Duplikat</button>';
    var delBtn = (P.remove && !this.isNew) ? '<span class="fx-act-sep" aria-hidden="true"></span><button type="button" class="btn btn--danger" data-act="del">Hapus</button>' : "";

    /* laptop: satu bilah lengket bersih. Ponsel: bilah lengket hanya berisi Simpan/Ajukan/Setujui (max 2 tombol lega); aksi sekunder & Hapus terisolasi di bawah */
    h += '<div class="fx-actions">' + priBtns + '<span class="fx-extra-desk">' + extraBtns + '</span><span class="fx-spacer"></span><span class="fx-sec">' + utilBtns + delBtn + "</span></div>";
    h += '<div class="fx-actions2">' + (extraBtns ? '<div class="fx-actions2__grp">' + extraBtns + "</div>" : "") + '<div class="fx-actions2__grp">' + utilBtns + "</div>" + (P.remove && !this.isNew ? '<div class="fx-actions2__danger"><button type="button" class="btn btn--danger btn--block" data-act="del">Hapus Dokumen</button></div>' : "") + "</div>";
    if (d.history && d.history.length && !this.isNew) {
      h += '<details class="fx-history"><summary>Riwayat perubahan (' + d.history.length + ")</summary><ol>" + d.history.slice().reverse().map(function (x) {
        return "<li><span>" + esc(F.time(x.t)) + "</span> <strong>" + esc(x.action) + "</strong> · " + esc(x.by) + (x.note ? " — " + esc(x.note) : "") + "</li>";
      }).join("") + "</ol></details>";
    }
    this.el.innerHTML = h;
    collapseSections(this.el, openMap);
    this.showSig = showSig(sc, d, c);
    refreshCalc(this.el, sc, d, c);
    loadImages(this.el);
    if (sc.afterRender) sc.afterRender(this.el, d, c, this);
    if (!opts.keepScroll) this.el.scrollIntoView({ block: "start" });
  };
  Mount.prototype.preview = function (d) {
    var sc = this.sc, c = ctx();
    compute(sc, d, c);
    var h = '<div class="fx-bar"><a class="btn btn--sm btn--ghost" href="#' + esc(this.type + ":" + d.id) + '">← Kembali ke formulir</a><div class="fx-title"><strong>Pratinjau ' + esc(d.no) + "</strong> " + statusBadge(d.status) + '</div><span class="fx-spacer"></span><button type="button" class="btn btn--primary" data-act="pdf">Unduh PDF</button></div>';
    h += '<p class="muted small no-print">Tampilan ini sama dengan PDF: A4 ' + ((typeof sc.orientation === "function" ? sc.orientation(d, c) : sc.orientation) === "landscape" ? "mendatar" : "tegak") + ', kop logo, tanda tangan. Di dialog cetak pilih “Simpan sebagai PDF”.</p>';
    h += '<div class="fx-paper">' + reportHtml(sc, d, c) + "</div>";
    this.doc = d;
    this.el.innerHTML = h;
    DAReport.decorate(this.el);
    loadImages(this.el);
    if (window.DAUI && DAUI.fitPapers) DAUI.fitPapers();
    this.el.scrollIntoView({ block: "start" });
  };

  Mount.prototype.onInput = function (e, isChange) {
    var t = e.target;
    if (t.matches(".fx-search")) { this.q = t.value; var pos = t.selectionStart; this.list(); var n = this.el.querySelector(".fx-search"); if (n) { n.focus(); n.setSelectionRange(pos, pos); } return; }
    if (t.matches(".fx-filter")) { this.filter = t.value; this.list(); return; }
    if (t.matches(".fx-hflt")) {
      var hk = t.getAttribute("data-hflt");
      if (!hk) return;
      this.hflt = this.hflt || {};
      this.hflt[hk] = t.value;
      var posH = t.tagName === "INPUT" ? t.selectionStart : null;
      this.list();
      var nextH = this.el.querySelector('.fx-hflt[data-hflt="' + cssEsc(hk) + '"]');
      if (nextH) {
        nextH.focus();
        if (posH != null && nextH.setSelectionRange) {
          try { nextH.setSelectionRange(posH, posH); } catch (err) {}
        }
      }
      return;
    }
    if (t.matches("[data-upload]") && isChange) { this.upload(t); return; }
    var p = t.getAttribute("data-path"); if (!p || !this.doc) return;
    var bad = t.closest && t.closest(".fx-field--bad");
    if (bad && String(t.value || "") !== "") { bad.classList.remove("fx-field--bad"); t.removeAttribute("aria-invalid"); t.removeAttribute("aria-describedby"); var er = bad.querySelector(".fx-err"); if (er) er.remove(); }
    var ty = t.getAttribute("data-type");
    var v = t.type === "checkbox" ? t.checked : t.value;
    if (isNumType(ty) && v !== "") v = +String(v).replace(",", ".");
    var lab = (t.id && (this.el.querySelector('label[for="' + cssEsc(t.id) + '"]') || {}).textContent) || t.getAttribute("aria-label") || "isian";
    this.snap("ubah " + lab.trim().toLowerCase(), false, p);
    if (p === "__title") this.doc.title = v; else setP(this.doc.data, p, v);
    var c = ctx();
    if (ty === "wbs") {
      var ks = p.split("."), f = fieldAt(this.sc, p), it = DACalc.findItem(v);
      if (f && f.fill && it && ks.length >= 3) {
        var row = getP(this.doc.data, ks[0] + "." + ks[1]);
        Object.keys(f.fill).forEach(function (k) { var src = f.fill[k]; row[k] = typeof src === "function" ? src(it, c) : (src === "name" ? it.name.replace(/^-\s*/, "") : it[src]); });
      }
    }
    if (this.sc.onChange) this.sc.onChange(this.doc, p, v, c);
    compute(this.sc, this.doc, c);
    var sig = showSig(this.sc, this.doc, c);
    if (sig !== this.showSig) {
      var focusPath = t.getAttribute("data-path");
      this.save(true); this.edit(this.doc, { keepScroll: true });
      var again = this.el.querySelector('[data-path="' + cssEsc(focusPath) + '"]'); if (again) again.focus();
      return;
    }
    refreshCalc(this.el, this.sc, this.doc, c);
    this.markDirty();
  };
  Mount.prototype.snap = function (label, force, path) {
    if (!this.doc || !window.DAUndo || DAUndo.busy() || !S.docs.perms(this.doc).edit) return;
    var now = Date.now(), last = this.lastSnap;
    if (!force && last && last.path === path && last.docId === this.doc.id && now - last.t < 1500 && DAUndo.peek() === last.entry) { last.t = now; return; }
    var self = this, id = this.doc.id, before = { data: S.clone(this.doc.data), title: this.doc.title };
    var apply = function (st) {
      var d = S.docs.get(id) || (self.doc && self.doc.id === id ? self.doc : null); if (!d) return;
      d.data = S.clone(st.data); d.title = st.title;
      S.docs.save(d);
      if (self.doc && self.doc.id === id) {
        self.doc = d; self.dirty = false;
        var fp = document.activeElement && document.activeElement.getAttribute("data-path");
        self.edit(d, { keepScroll: true });
        if (fp) { var n = self.el.querySelector('[data-path="' + cssEsc(fp) + '"]'); if (n) n.focus(); }
      }
    };
    var entry = { label: label + " · " + (this.doc.no || ""),
      undo: function () { entry.after = { data: S.clone((S.docs.get(id) || self.doc).data), title: (S.docs.get(id) || self.doc).title }; if (self.dirty && self.doc && self.doc.id === id) entry.after = { data: S.clone(self.doc.data), title: self.doc.title }; apply(before); },
      redo: function () { if (entry.after) apply(entry.after); } };
    DAUndo.push(entry);
    this.lastSnap = { path: path, t: now, docId: id, entry: entry };
  };
  Mount.prototype.markDirty = function () {
    var self = this; this.dirty = true;
    var s = this.el.querySelector(".fx-saved"); if (s) s.textContent = "Menyimpan…";
    clearTimeout(this.timer);
    this.timer = setTimeout(function () { self.save(true); }, 900);
  };
  Mount.prototype.save = function (auto) {
    if (!this.doc || !S.docs.perms(this.doc).edit) return false;
    clearTimeout(this.timer);
    compute(this.sc, this.doc, ctx());
    var wasNew = this.isNew;
    var ok = S.docs.save(this.doc, wasNew);
    var s = this.el.querySelector(".fx-saved");
    if (!ok) { if (s) s.textContent = "Gagal menyimpan — penyimpanan browser penuh"; DAUI.alert("Gagal menyimpan: penyimpanan browser penuh. Hapus foto/dokumen lama atau gunakan browser lain.", { title: "Penyimpanan penuh" }); return false; }
    this.dirty = false; this.isNew = false;
    if (s) s.textContent = (auto ? "Draf tersimpan otomatis " : "Tersimpan ") + F.time(this.doc.updated);
    if (wasNew) { history.replaceState(null, "", "#" + this.type + ":" + this.doc.id); if (!auto) this.edit(this.doc, { keepScroll: true }); }
    return true;
  };
  Mount.prototype.validate = function () {
    var sc = this.sc, d = this.doc, miss = [], keys = [];
    sc.fields.forEach(function (f) {
      if (!f.required || (f.show && !f.show(d, ctx()))) return;
      var v = getP(d.data, f.key);
      if (v == null || v === "" || (Array.isArray(v) && !v.length)) { miss.push(f.label); keys.push(f.key); }
    });
    if (sc.validate) { var extra = sc.validate(d, ctx()); if (extra) miss = miss.concat(extra); }
    this._missKeys = keys;
    return miss;
  };
  /* tampilkan galat di tempat: ringkasan + pesan per kolom (aria-invalid, aria-describedby), buka seksi, gulir & fokus ke kolom pertama */
  function clearInvalid(root) {
    [].forEach.call(root.querySelectorAll(".fx-field--bad"), function (fd) {
      fd.classList.remove("fx-field--bad");
      [].forEach.call(fd.querySelectorAll("[aria-invalid]"), function (i) { i.removeAttribute("aria-invalid"); i.removeAttribute("aria-describedby"); });
      var e = fd.querySelector(".fx-err"); if (e) e.remove();
    });
    var sm = root.querySelector(".fx-errsum"); if (sm) sm.remove();
  }
  Mount.prototype.showInvalid = function (miss) {
    var el = this.el, keys = this._missKeys || [], first = null;
    clearInvalid(el); openSections(el);
    keys.forEach(function (k) {
      var fd = el.querySelector('.fx-field[data-field="' + cssEsc(k) + '"]'); if (!fd) return;
      var ctl = fd.querySelector("input:not([type=file]):not([type=hidden]), select, textarea, button"), id = "fx-err-" + String(k).replace(/[^\w-]/g, "-");
      fd.classList.add("fx-field--bad");
      var m = document.createElement("p"); m.className = "fx-err"; m.id = id; m.textContent = "Wajib diisi."; fd.appendChild(m);
      if (ctl) { ctl.setAttribute("aria-invalid", "true"); ctl.setAttribute("aria-describedby", id); }
      if (!first && ctl) first = ctl;
    });
    var sm = document.createElement("div"); sm.className = "fx-errsum"; sm.setAttribute("role", "alert"); sm.tabIndex = -1;
    sm.textContent = "Belum lengkap — lengkapi dulu: " + miss.join(", ");
    var grid = el.querySelector(".fx-grid"); (grid || el).insertAdjacentElement("beforebegin", sm);
    var target = first || sm;
    try { target.scrollIntoView({ block: "center", behavior: "smooth" }); } catch (e) { target.scrollIntoView(); }
    try { target.focus({ preventScroll: true }); } catch (e) { target.focus(); }
  };
  Mount.prototype.upload = function (input) {
    var self = this, path = input.getAttribute("data-upload"), f = fieldAt(this.sc, path) || {}, files = Array.prototype.slice.call(input.files || []);
    if (!files.length) return;
    var msg = this.el.querySelector('[data-upmsg="' + cssEsc(path) + '"]');
    if (msg) msg.textContent = "Mengompres & mengunggah " + files.length + " file…";
    var list = getP(this.doc.data, path) || [];
    var before = 0, after = 0;
    var wmBox = this.el.querySelector('[data-wm-opt="' + cssEsc(path) + '"]');
    var useWm = f.type === "photos" && (!wmBox || wmBox.checked);
    files.reduce(function (p, file) {
      return p.then(function () {
        return DAFiles.upload(file, { preset: f.preset || "laporan", compress: f.compress, project: self.doc.project,
          watermark: useWm ? { docType: self.doc.type, docNo: self.doc.no } : false,
          docType: self.doc.project === "_global" ? self.doc.type : undefined, docId: self.doc.project === "_global" ? self.doc.id : undefined }).then(function (m) {
          before += file.size; after += m.size;
          list.push({ fileId: m.fileId, url: m.url || "", name: m.name, size: m.size, origSize: m.origSize, w: m.w, h: m.h, type: m.type, caption: "" });
        });
      });
    }, Promise.resolve()).then(function () {
      setP(self.doc.data, path, list);
      self.save(true);
      self.edit(self.doc, { keepScroll: true });
      var m2 = self.el.querySelector('[data-upmsg="' + cssEsc(path) + '"]');
      if (m2) m2.textContent = files.length + " file tersimpan · " + F.bytes(before) + " → " + F.bytes(after) + (before > after ? " (hemat " + Math.round((1 - after / before) * 100) + "%)" : "");
    }).catch(function (err) {
      input.value = "";
      if (msg) msg.textContent = "Gagal: " + err.message;
      notifyErr(err.message);
    });
  };
  Mount.prototype.onClick = function (e) {
    var b = e.target.closest("[data-act]"); if (!b || !this.el.contains(b)) return;
    var act = b.getAttribute("data-act"), self = this, d = this.doc, c = ctx();
    var p = b.getAttribute("data-path");
    switch (act) {
      case "new": this.go(this.type + ":new"); break;
      case "sort-col": {
        var sk = b.getAttribute("data-sort") || "";
        if (!sk) break;
        var prevS = this.sortState || { col: "", dir: "desc" };
        if (prevS.col === sk) prevS.dir = prevS.dir === "asc" ? "desc" : "asc";
        else { prevS.col = sk; prevS.dir = sk === "c0" ? "desc" : "asc"; }
        this.sortState = prevS;
        this.list();
        break;
      }
      case "reset-hflt": {
        this.hflt = {};
        this.sortState = { col: "", dir: "desc" };
        this.q = "";
        this.filter = "";
        this.list();
        break;
      }
      case "save": if (this.save(false)) flash(b, "Tersimpan ✓"); break;
      case "addrow": {
        this.snap("tambah baris", true);
        var f = fieldAt(this.sc, p), rows = getP(d.data, p) || [], r = {};
        f.columns.forEach(function (col) { var v = dflt(col, c, d); if (v !== undefined) r[col.key] = v; });
        if (f.newRow) r = Object.assign(r, f.newRow(d, c, rows));
        rows.push(r); setP(d.data, p, rows); compute(this.sc, d, c); this.save(true); this.edit(d, { keepScroll: true });
        var last = this.el.querySelector('[data-table="' + cssEsc(p) + '"] tbody tr:last-child [data-path]'); if (last) last.focus();
        break;
      }
      case "delrow": {
        this.snap("hapus baris", true);
        var rs = getP(d.data, p) || []; rs.splice(+b.getAttribute("data-i"), 1); compute(this.sc, d, c); this.save(true); this.edit(d, { keepScroll: true }); break;
      }
      case "seed": {
        var fs = fieldAt(this.sc, p), cur = getP(d.data, p) || [];
        var doSeed = function () {
          var seeded = fs.seed(d, c);
          if (seeded === null || seeded === false) return; // sudah ditangani pesan khusus di skema
          seeded = seeded || [];
          if (!seeded.length) { DAUI.toast("Tidak ada data untuk diisi otomatis (cek data sumber / RAB proyek ini).", "warn"); return; }
          self.snap("isi otomatis " + (fs.label || ""), true);
          setP(d.data, p, seeded); compute(self.sc, d, c); self.save(true); self.edit(d, { keepScroll: true });
        };
        if (cur.length) DAUI.confirm("Ganti " + cur.length + " baris yang ada dengan isi otomatis?").then(function (ok) { if (ok) doSeed(); }); else doSeed();
        break;
      }
      case "delfile": {
        var fl = getP(d.data, p) || [], i = +b.getAttribute("data-i"), m = fl[i];
        DAUI.confirm("Hapus " + ((m && m.name) || "file") + "?", { danger: true, okLabel: "Hapus" }).then(function (ok) {
          if (!ok) return; if (m && m.fileId) DAFiles.remove(m.fileId); fl.splice(i, 1); self.save(true); self.edit(d, { keepScroll: true });
        });
        break;
      }
      case "dlfile": DAFiles.download(b.getAttribute("data-id"), b.getAttribute("data-name")).catch(function (err) { notifyErr(err.message); }); break;
      case "pdf": {
        var docId = b.getAttribute("data-id");
        var doc = docId ? S.docs.get(docId) : d;
        if (d && this.dirty) this.save(true);
        if (doc) printDoc(doc);
        break;
      }
      case "previewlink": if (this.dirty || this.isNew) { e.preventDefault(); if (this.save(true)) this.go(this.type + ":" + d.id + ":view"); } break;
      case "ajukan": case "periksa": case "setujui": case "kembalikan": case "revisi": {
        if (act === "ajukan") {
          var miss = this.validate();
          if (miss.length) { this.showInvalid(miss); break; }
          clearInvalid(this.el);
          if (this.isNew || this.dirty) this.save(true);
        }
        var run = function (r) {
          if (!r) return;
          try {
            S.docs.transition(d.id, act, r.note || "", { sign: !!r.sign });
            var fresh = S.docs.get(d.id);
            if (self.sc.onTransition) self.sc.onTransition(fresh, act, c);
            var postHtml = "";
            if (act === "ajukan" && !self.sc.single && (!self.sc.create || S.atLeast(self.sc.create))) {
              postHtml = '<div class="fx-next-bar" role="status"><span>✓ <strong>' + esc(fresh.no) + '</strong> sudah diajukan ke atasan.</span><span class="btn-row"><button type="button" class="btn btn--sm btn--primary" data-act="new">+ ' + esc(self.sc.newLabel || "Buat Baru") + '</button><a class="btn btn--sm btn--ghost" href="#' + esc(self.type) + '">← Kembali ke Daftar</a></span></div>';
            } else if (act === "periksa" || act === "setujui" || act === "kembalikan") {
              var rest = (S.docs.pending ? S.docs.pending() : []).filter(function (x) { return x.id !== d.id; });
              if (rest.length) {
                var nxt = rest[0], nh = S.href ? (S.href(nxt.type, nxt.id) || "#") : "#";
                postHtml = '<div class="fx-next-bar" role="status"><span>Masih ada <strong>' + rest.length + ' dokumen</strong> menunggu tindakan Anda.</span><a class="btn btn--sm btn--primary" href="' + esc(nh) + '">Tinjau Berikutnya (' + esc(nxt.no) + ') →</a></div>';
              }
            }
            self.edit(fresh, { postAction: postHtml });
            var MSG = { ajukan: "Diajukan & ditandatangani. Atasan yang berwenang mendapat notifikasi.", periksa: "Diperiksa & ditandatangani.", setujui: "Disetujui & ditandatangani.", kembalikan: "Dikembalikan ke pembuat.", revisi: "Revisi dibuka." };
            DAUI.toast(MSG[act], "ok");
          } catch (err) { DAUI.alert(err.message, { title: "Tidak bisa diproses" }); }
        };
        if (act === "kembalikan") DAUI.prompt("Alasan dikembalikan (wajib):", { title: "Kembalikan " + d.no, multiline: true, required: true, okLabel: "Kembalikan" }).then(function (n) { run(n === null ? null : { note: n }); });
        else if (act === "revisi") DAUI.confirm("Buka revisi " + (d.rev + 1) + "? Status kembali ke Draf, tanda tangan lama dilepas, dan perlu persetujuan ulang.", { title: "Buat revisi", okLabel: "Buka Revisi" }).then(function (ok) { run(ok ? {} : null); });
        else {
          var T = { ajukan: ["Ajukan & tanda tangani", "Anda mengajukan " + d.no + " untuk diperiksa/disetujui. Tanda tangan elektronik Anda dibubuhkan sebagai pembuat.", "Ajukan & Tanda Tangani"],
            periksa: ["Periksa & tanda tangani", "Anda menandai " + d.no + " sudah diperiksa dan membubuhkan tanda tangan elektronik sebagai pemeriksa.", "Periksa & Tanda Tangani"],
            setujui: ["Setujui & tanda tangani", "Anda menyetujui " + d.no + " dan membubuhkan tanda tangan elektronik sebagai penyetuju.", "Setujui & Tanda Tangani"] }[act];
          DASign.esign({ title: T[0], text: T[1], okLabel: T[2], note: act !== "ajukan" }).then(function (r) { if (r) { r.sign = true; run(r); } });
        }
        break;
      }
      case "dup": {
        var n = S.docs.create(this.type, { data: S.clone(d.data), title: d.title ? d.title + " (salinan)" : "" }, { note: "Duplikat dari " + d.no });
        (function strip(v) { if (Array.isArray(v)) v.forEach(strip); else if (v && typeof v === "object") { if (v.fileId) v.dup = true; Object.keys(v).forEach(function (k) { strip(v[k]); }); } })(n.data);
        S.docs.save(n); this.go(this.type + ":" + n.id); break;
      }
      case "del":
        DAUI.confirm("Hapus " + d.no + " beserta foto/file-nya? Bisa diurungkan dengan ⌘/Ctrl+Z selama halaman ini terbuka.", { title: "Hapus dokumen", okLabel: "Hapus", danger: true }).then(function (ok) {
          if (!ok) return; S.docs.remove(d.id); self.dirty = false; self.go(self.type); DAUI.toast(d.no + " dihapus.", "ok", { action: { label: "Urungkan", run: DAUndo.undo } });
        });
        break;
      case "custom": {
        var a = this.sc.actions[+b.getAttribute("data-i")];
        if (this.dirty || this.isNew) this.save(true);
        try { var r2 = a.run(d, c, this); if (typeof r2 === "string") location.href = r2; } catch (err2) { notifyErr(err2.message); }
        break;
      }
    }
  };
  function showSig(sc, d, c) {
    function bit(fn) { try { return fn(d, c) ? 1 : 0; } catch (e) { return 0; } }
    return sc.fields.filter(function (f) { return f.show; }).map(function (f) { return bit(f.show); }).join("") + "|" +
      (sc.actions || []).filter(function (a) { return a.show; }).map(function (a) { return bit(a.show); }).join("");
  }
  function flash(btn, text) { var t = btn.textContent; btn.textContent = text; setTimeout(function () { btn.textContent = t; }, 1400); }

  function resolveSeedActor(username) {
    var s = S.session(), allUsers = S.load("da_users", []) || [];
    if (username && !LEGACY_GHOSTS[String(username).toLowerCase()]) {
      var hit = allUsers.filter(function (u) { return sameUser(u.username, username); })[0];
      if (hit) return { username: hit.username, name: hit.name };
    }
    if (s && s.username) return { username: s.username, name: s.name };
    var first = allUsers[0];
    return first ? { username: first.username, name: first.name } : { username: "sistem", name: "Sistem" };
  }

  function seedOnce(sc) {
    if (!sc.seed) return;
    var key = "da_seeded:" + (sc.scope === "global" ? "_global" : S.current()) + ":" + sc.type;
    if (S.load(key, false)) return;
    S.save(key, true);
    // Jangan timpa bila dokumen jenis ini sudah ada (mis. hasil sinkronisasi server)
    if (S.docs.list({ type: sc.type, scope: sc.scope }).length) return;
    var c = ctx();
    var items = sc.seed(c) || [];
    var fallbackActor = resolveSeedActor();
    items.forEach(function (it) {
      var d = S.docs.create(sc.type, { data: it.data || {}, title: it.title || "" }, { persist: false, note: "Contoh awal" });
      var authUser = resolveSeedActor(it.author);
      d.author = authUser.username; d.authorName = authUser.name;
      if (it.status) {
        d.status = it.status;
        if (["diajukan", "diperiksa", "disetujui"].indexOf(it.status) >= 0) d.submittedAt = (it.data && it.data.date ? it.data.date + "T17:00:00.000Z" : S.now());
        if (["diperiksa", "disetujui"].indexOf(it.status) >= 0) {
          var chk = resolveSeedActor(it.checkedBy);
          d.checkedBy = chk.username || fallbackActor.username;
          d.checkedAt = d.submittedAt;
        }
        if (it.status === "disetujui") {
          var apv = resolveSeedActor(it.approvedBy);
          d.approvedBy = apv.username || fallbackActor.username;
          d.approvedAt = d.submittedAt;
        }
        d.history.push({ t: S.now(), by: "sistem", action: (S.STATUS[it.status] || [0, it.status])[1], note: "contoh" });
      }
      compute(sc, d, c);
      S.docs.save(d);
    });
  }

  /* tab untuk beberapa jenis dalam satu halaman: <div data-forms="RPB LPB"> */
  function mountAll(root) {
    (root || document).querySelectorAll("[data-forms]:not([data-mounted])").forEach(function (el) {
      el.setAttribute("data-mounted", "1");
      var types = el.getAttribute("data-forms").split(/\s+/).filter(Boolean);
      if (types.length === 1) { el.classList.add("fx"); new Mount(el, types[0]); return; }
      var tabs = '<div class="fx-tabs" role="tablist">' + types.map(function (t, i) {
        var sc = schema(t) || { title: t };
        return '<button type="button" role="tab" data-fx-tab="' + esc(t) + '" aria-selected="' + (i === 0) + '">' + esc(sc.tabLabel || sc.title) + "</button>";
      }).join("") + "</div>" + types.map(function (t, i) { return '<div class="fx" data-fx-panel="' + esc(t) + '"' + (i ? " hidden" : "") + "></div>"; }).join("");
      el.innerHTML = tabs;
      types.forEach(function (t) { new Mount(el.querySelector('[data-fx-panel="' + cssEsc(t) + '"]'), t); });
      function pick(t) {
        el.querySelectorAll("[data-fx-tab]").forEach(function (b) { b.setAttribute("aria-selected", b.getAttribute("data-fx-tab") === t); });
        el.querySelectorAll("[data-fx-panel]").forEach(function (p) { p.hidden = p.getAttribute("data-fx-panel") !== t; });
      }
      el.addEventListener("click", function (e) { var b = e.target.closest("[data-fx-tab]"); if (b) { pick(b.getAttribute("data-fx-tab")); if (location.hash.split(":")[0] !== "#" + b.getAttribute("data-fx-tab")) history.replaceState(null, "", "#" + b.getAttribute("data-fx-tab")); } });
      var h = location.hash.slice(1).split(":")[0]; if (types.indexOf(h) >= 0) pick(h);
      window.addEventListener("hashchange", function () { var t = location.hash.slice(1).split(":")[0]; if (types.indexOf(t) >= 0) pick(t); });
    });
  }

  /* ---------------- ponsel (≤ 640px): bagian formulir dilipat, bilah aksi ringkas, tabel panjang dipotong ---------------- */
  var MQ = window.matchMedia ? window.matchMedia("(max-width: 640px)") : { matches: false };
  function secToggle(h, open) {
    h.setAttribute("aria-expanded", open ? "true" : "false");
    (h._kids || []).forEach(function (k) { k.classList.toggle("fx-sec-closed", !open); });
  }
  function collapseSections(el, openMap) {
    if (!MQ.matches) return;
    var grid = el.querySelector(".fx-grid"); if (!grid) return;
    var secs = [].filter.call(grid.children, function (n) { return n.classList.contains("fx-section"); });
    if (secs.length < 2) return;
    secs.forEach(function (h, i) {
      var kids = []; for (var n = h.nextElementSibling; n && !n.classList.contains("fx-section"); n = n.nextElementSibling) kids.push(n);
      h._kids = kids; h.classList.add("fx-sec-tgl"); h.setAttribute("role", "button"); h.tabIndex = 0;
      var shouldOpen = openMap && Object.prototype.hasOwnProperty.call(openMap, i) ? !!openMap[i] : (i === 0);
      secToggle(h, shouldOpen);
    });
    if (!el._secBound) {
      el._secBound = true;
      el.addEventListener("click", function (e) { var h = e.target.closest(".fx-sec-tgl"); if (h && el.contains(h)) secToggle(h, h.getAttribute("aria-expanded") !== "true"); });
      el.addEventListener("keydown", function (e) { var h = e.target.closest && e.target.closest(".fx-sec-tgl"); if (h && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); secToggle(h, h.getAttribute("aria-expanded") !== "true"); } });
    }
  }
  function openSections(el) { [].forEach.call(el.querySelectorAll(".fx-sec-tgl"), function (h) { secToggle(h, true); }); }

  var CP_KEEP = 6, CP_MIN = 9;
  function setTxt(b, t) { if (b.textContent !== t) b.textContent = t; }
  function compactTables(root) {
    [].forEach.call(root.querySelectorAll(".content .table-wrap"), function (w) {
      if (w.closest(".report, .fx-paper, .rtable-wrap, .dc-twrap, .d3-plan, [data-nocompact]")) return;
      var tb = w.querySelector("table"), body = tb && tb.tBodies[0];
      if (!body || tb.querySelector("tbody input, tbody select, tbody textarea")) return;
      var rows = [].slice.call(body.rows), btn = w._cpBtn;
      if (rows.length < CP_MIN) { rows.forEach(function (r) { r.classList.remove("da-cp-x"); }); if (btn) { btn.remove(); w._cpBtn = null; } return; }
      rows.forEach(function (r, i) { r.classList.toggle("da-cp-x", !w._cpAll && i >= CP_KEEP); });
      if (!btn) {
        btn = document.createElement("button"); btn.type = "button"; btn.className = "btn btn--sm da-cp-btn";
        btn.addEventListener("click", function () { w._cpAll = !w._cpAll; compactTables(w.parentNode); });
        w.insertAdjacentElement("afterend", btn); w._cpBtn = btn;
      }
      setTxt(btn, w._cpAll ? "Ringkas tabel" : "Tampilkan semua (" + rows.length + ")");
    });
  }
  function clampText(root) {
    [].forEach.call(root.querySelectorAll(".content > header > p, .content p.muted.small"), function (p) {
      if (p._cl || p.closest(".report, .fx-paper") || (p.textContent || "").length < (p.matches(".muted.small") ? 220 : 130)) return;
      p._cl = 1; p.classList.add("da-clamp");
      var b = document.createElement("button"); b.type = "button"; b.className = "da-more"; b.textContent = "Selengkapnya"; b.setAttribute("aria-expanded", "false");
      b.addEventListener("click", function () { var o = p.classList.toggle("da-clamp") === false; b.textContent = o ? "Ringkas" : "Selengkapnya"; b.setAttribute("aria-expanded", o ? "true" : "false"); });
      p.insertAdjacentElement("afterend", b);
    });
  }
  function compactCss() {
    if (document.getElementById("da-compact")) return;
    var st = document.createElement("style"); st.id = "da-compact";
    st.textContent = ".fx-table .fx-unit { display: none; }" +
      ".fx-err { margin: 0; font-size: 14px; font-weight: 600; color: var(--bad); } .fx-field--bad input, .fx-field--bad select, .fx-field--bad textarea { border-color: var(--bad); outline: 1px solid var(--bad); }" +
      ".fx-errsum { margin: 0 0 12px; padding: 12px; border: 1px solid var(--bad); border-left-width: 4px; border-radius: var(--radius); background: #fff; font-weight: 600; }" +
      ".fx-extra-desk { display: inline-flex; gap: var(--s1); flex-wrap: wrap; align-items: center; }" +
      ".fx-hflt-bar { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; margin: 0 0 8px; padding: 6px 10px; background: #fafafa; border: 1px solid var(--line, #e2e4e8); border-radius: var(--radius, 6px); font-size: 12.5px; color: var(--muted, #555); }" +
      ".fx-sortbtn { appearance: none; background: transparent; border: 0; padding: 0; font: inherit; font-weight: inherit; color: inherit; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; text-align: left; }" +
      ".fx-sortbtn:hover { text-decoration: underline; } .fx-sortbtn.is-on { color: var(--ink, #111); } .fx-sortico { font-size: 10px; opacity: .55; } .fx-sortbtn.is-on .fx-sortico { opacity: 1; }" +
      ".fx-hflt-row th { padding: 4px 6px !important; background: #f8f9fa; border-bottom: 1px solid var(--line, #d5d8de); vertical-align: middle; }" +
      ".fx-hflt { width: 100%; min-width: 72px; padding: 4px 6px !important; font-size: 11.5px !important; min-height: 28px !important; border: 1px solid var(--line, #d5d8de); border-radius: 4px; background: #fff; color: var(--ink, #111); font-weight: 400; }" +
      ".fx-hflt:focus { outline: none; border-color: var(--ink, #111); }" +
      ".fx-actions2, .da-cp-btn, .da-more, .fx-cards { display: none; } .fx-sec { display: inline-flex; gap: 6px; align-items: center; flex-wrap: wrap; }" +
      "@media print { .da-cp-x { display: table-row !important; } .da-cp-btn, .da-more, .fx-actions2, .fx-next-bar { display: none !important; } .da-clamp { display: block !important; -webkit-line-clamp: unset !important; overflow: visible !important; } }" +
      "@media (max-width: 640px) {" +
      ".content > header { margin-bottom: 8px; } .content > header h1 { margin-bottom: 4px; }" +
      ".content .panel { padding: 12px; margin-bottom: 12px; } .content .panel__head { margin-bottom: 8px; } .content .panel h2 { font-size: 16px; }" +
      ".content .grid:has(> .kpi) { gap: 8px; } .content .grid > .kpi { padding: 8px 12px; gap: 2px; } .content .kpi .value { font-size: 18px; } .content .kpi .label { font-size: 12px; }" +
      ".content .table th, .content .table td { padding: 8px 10px; } .content .table { font-size: 14px; }" +
      ".content .fx-listhead { gap: 8px; margin-bottom: 8px; } .fx-emptylist { padding: 16px; }" +
      ".da-clamp { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }" +
      ".da-more, .da-cp-btn { display: inline-flex; align-items: center; min-height: 44px; }" +
      ".da-more { font: inherit; font-size: 14px; background: none; border: 0; padding: 0; margin: -4px 0 4px; color: var(--ink); text-decoration: underline; cursor: pointer; }" +
      ".da-cp-btn { width: 100%; justify-content: center; margin: 0 0 12px; } .da-cp-x { display: none; }" +
      ".portal-footer { font-size: 12px; margin-top: 8px; }" +
      ".content .btn, .content .btn--sm, .content summary, .content .da-cp-btn, .content a.btn { min-height: 44px; }" +
      ".content summary { display: flex; align-items: center; }" +
      ".content .fx-search, .content select, .content input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=range]) { min-height: 44px; font-size: 16px; }" +
      ".content a:only-child:not(.btn):not(.fx-card__main) { display: inline-flex; align-items: center; min-height: 44px; }" +
      ".content td > a:only-child, .content th > a:only-child { min-height: 0; display: inline; }" +
      ".content .grid > a.btn, .content p > a.btn { display: inline-flex; align-items: center; }" +
      ".fx { scroll-margin-top: 64px; } .fx-bar { position: static; flex-wrap: nowrap; gap: 8px; padding: 0 0 8px; margin-bottom: 8px; } .fx-title { gap: 4px 8px; min-width: 0; } .fx-title strong { overflow-wrap: anywhere; }" +
      ".fx-grid { padding: 12px; gap: 12px; } .fx-doctitle { margin-bottom: 4px; }" +
      ".fx-actions { flex-wrap: wrap; gap: 8px; margin: 10px 0 0; padding: 10px 12px; bottom: calc(var(--da-tab-h, 57px) + env(safe-area-inset-bottom, 0px)); } .fx-actions .btn { flex: 1 1 130px; min-width: 0; padding-left: 10px; padding-right: 10px; font-size: 14px; justify-content: center; text-align: center; }" +
      ".fx-actions .fx-spacer, .fx-sec, .fx-extra-desk { display: none; }" +
      ".fx-actions2 { display: flex; flex-direction: column; gap: 10px; margin: 10px 0 14px; } .fx-actions2__grp { display: flex; flex-wrap: wrap; gap: 8px; } .fx-actions2__grp .btn { flex: 1 1 calc(50% - 8px); justify-content: center; }" +
      ".fx-actions2__danger { padding-top: 10px; border-top: 1px solid var(--line); }" +
      ".fx-sec-tgl { display: flex; justify-content: space-between; align-items: center; min-height: 44px; cursor: pointer; margin-top: 0; padding-top: 12px; }" +
      ".fx-sec-tgl::after { content: \"+\"; font-size: 20px; font-weight: 400; } .fx-sec-tgl[aria-expanded=\"true\"]::after { content: \"\\2212\"; }" +
      "@media not print { .fx-sec-closed { display: none !important; } }" +
      ".fx-tbl { display: none; } .da-dup { display: none; }" +
      ".fx-cards { display: grid; gap: 8px; list-style: none; margin: 0 0 12px; padding: 0; }" +
      ".fx-card { display: flex; align-items: stretch; background: #fff; border: 1px solid var(--line); border-radius: var(--radius); }" +
      ".fx-card__main { flex: 1 1 auto; min-width: 0; display: grid; gap: 4px; padding: 8px 12px; min-height: 44px; color: inherit; text-decoration: none; }" +
      ".fx-card__t { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; } .fx-card__meta { display: flex; flex-wrap: wrap; gap: 0 12px; font-size: 14px; }" +
      ".fx-card__l { color: var(--ink-muted); font-size: 12px; } .fx-card__by { font-size: 12px; }" +
      ".fx-card > .btn { flex: none; align-self: center; margin: 0 8px; min-width: 44px; }" +
      "}";
    document.head.appendChild(st);
  }
  function compactCards(root) {
    [].forEach.call(root.querySelectorAll(".fx-cards"), function (ul) {
      var items = [].slice.call(ul.children), btn = ul._cpBtn;
      if (items.length <= 10) { items.forEach(function (r) { r.classList.remove("da-cp-x"); }); if (btn) { btn.remove(); ul._cpBtn = null; } return; }
      items.forEach(function (r, i) { r.classList.toggle("da-cp-x", !ul._cpAll && i >= 10); });
      if (!btn) {
        btn = document.createElement("button"); btn.type = "button"; btn.className = "btn btn--sm da-cp-btn";
        btn.addEventListener("click", function () { ul._cpAll = !ul._cpAll; compactCards(ul.parentNode); });
        ul.insertAdjacentElement("afterend", btn); ul._cpBtn = btn;
      }
      setTxt(btn, ul._cpAll ? "Ringkas daftar" : "Tampilkan semua (" + items.length + ")");
    });
  }
  function dedupeIntro() {
    var hp = document.querySelector(".content > header > p"); if (!hp) return;
    var ht = (hp.textContent || "").replace(/\s+/g, " ").trim().toLowerCase();
    [].forEach.call(document.querySelectorAll(".fx-listhead p.muted"), function (p) {
      var t = (p.textContent || "").replace(/\s+/g, " ").trim().toLowerCase();
      p.classList.toggle("da-dup", t.length > 20 && (ht.indexOf(t.slice(0, 40)) >= 0 || t.indexOf(ht.slice(0, 40)) >= 0));
    });
  }
  function compactAll() {
    if (!MQ.matches) return;
    var nav = document.querySelector(".mtabs"); if (nav) document.documentElement.style.setProperty("--da-tab-h", nav.getBoundingClientRect().height + "px");
    dedupeIntro(); compactTables(document); compactCards(document); clampText(document);
  }
  (function () {
    var t;
    function schedule() { clearTimeout(t); t = setTimeout(compactAll, 150); }
    compactCss();
    document.addEventListener("DOMContentLoaded", function () {
      var host = document.querySelector(".content") || document.body;
      if (window.MutationObserver) new MutationObserver(schedule).observe(host, { childList: true, subtree: true });
      schedule();
    });
    if (MQ.addEventListener) MQ.addEventListener("change", compactAll);
  })();

  document.addEventListener("DOMContentLoaded", function () {
    S.ready().then(function () { setTimeout(function () { mountAll(document); }, 0); });
  });

  window.DAForms = {
    define: define, schema: schema, ctx: ctx, mountAll: mountAll, Mount: Mount,
    reportHtml: function (doc) { var sc = schema(doc.type); var c = ctx(); compute(sc, doc, c); return reportHtml(sc, doc, c); },
    print: printDoc, loadImages: loadImages, show: show, getP: getP, setP: setP, statusBadge: statusBadge,
    tableReport: tableReport, compute: function (doc) { compute(schema(doc.type), doc, ctx()); return doc; },
    createFrom: function (type, init, note) {
      var src = init && init.links && init.links[0] ? S.docs.get(init.links[0]) : null;
      var proj = src && src.project !== "_global" ? src.project : undefined;
      var d = S.docs.create(type, init, { note: note || "", project: proj });
      var sc = schema(type);
      if (sc) hydrate(sc, d); else d.hydrate = 1;
      S.docs.save(d);
      return S.href(type, d.id) || ("#" + type + ":" + d.id);
    }
  };
})();
