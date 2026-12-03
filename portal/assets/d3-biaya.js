/* =========================================================
   D3 Perencanaan — biaya: DHSP, AHSP, RAB, RAP
   Editor web (data proyek `dhsp`, `ahsp`, `rab` lewat DAStore.data/setData) + dokumen persetujuan
   (DAForms: RAB, RAP, AHSP, DHSP = snapshot {snapshot, total}) + laporan PDF seragam.
   Halaman: perencanaan/{dhsp,ahsp,rab,rap}/ — kerangka dibuat _build/build_d3_biaya.py
   ========================================================= */
(function () {
  "use strict";
  var S = window.DAStore, F = S.fmt, esc = F.esc, C = window.DACalc, FM = window.DAForms;
  var DOCS = /^#(RAB|RAP|AHSP|DHSP):/;
  var GK = ["upah", "bahan", "sewa"];
  var GNAME = { upah: "Upah", bahan: "Bahan", sewa: "Sewa alat" };
  var GAHSP = { upah: "TENAGA KERJA", bahan: "BAHAN", sewa: "PERALATAN" };
  var CHK = ["LH", "OPN", "MR", "LPI", "NCR", "CCO"];

  /* ---------------- util ---------------- */
  function nf(n, d) { return F.num(n, d || 0); }
  function rp(n) { return "Rp " + F.num(Math.round(+n || 0), 0); }
  function num(v) { var x = parseFloat(String(v).replace(",", ".")); return isNaN(x) ? 0 : x; }
  function r2(x) { return Math.round((+x || 0) * 100) / 100; }
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function canEdit() { return S.atLeast("Team Leader"); }
  function isHead() { return S.atLeast("Head"); }
  function nm(it) { return String(it.name || "").replace(/^-\s*/, ""); }
  function cap(s) { s = String(s || ""); return s.charAt(0).toUpperCase() + s.slice(1); }
  function codeKey(c) { return String(c).split(".").map(function (x) { return ("0000" + x).slice(-4); }).join("."); }
  function roman(n) {
    var m = [[10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]], o = "";
    m.forEach(function (p) { while (n >= p[0]) { o += p[1]; n -= p[0]; } }); return o;
  }
  function letter(i) { return i < 26 ? String.fromCharCode(65 + i) : "A" + String.fromCharCode(65 + (i % 26)); }
  function round10k(t) { return Math.round(t / 10000) * 10000; }
  function badge(k, t) { return '<span class="badge badge--' + k + '">' + esc(t) + "</span>"; }
  function pad2(n) { return ("0" + n).slice(-2); }
  function td(h, c, x) { return "<td" + (c ? ' class="' + c + '"' : "") + (x || "") + ">" + (h == null ? "" : h) + "</td>"; }
  function tm() { var d = new Date(); return pad2(d.getHours()) + "." + pad2(d.getMinutes()); }
  function allItems(rab) { var o = []; (rab || []).forEach(function (s) { (s.subs || []).forEach(function (b) { (b.items || []).forEach(function (it) { o.push(it); }); }); }); return o; }
  function usedCount(rab) { var u = {}; allItems(rab).forEach(function (it) { if (it.ahsp) u[it.ahsp] = (u[it.ahsp] || 0) + 1; }); return u; }
  function isEmptyA(a) { return !(a && (a.groups || []).some(function (g) { return (g.rows || []).some(function (r) { return +r.koef; }); })); }
  /* mengubah HS RAB; RAPL ikut harga RAB selama belum diisi di RAP */
  function setHs(it, v) {
    v = +v || 0;
    if (((+it.hsMaterial || 0) + (+it.hsJasa || 0)) === 0 && (+it.hsRAP || 0) === (+it.hs || 0)) it.hsRAP = v;
    it.hs = v;
  }
  function warnHtml(chk) {
    if (!chk || !chk.length) return "";
    return '<div class="dc-warn notice" role="alert"><span class="badge badge--warn">Periksa data</span> <strong>' + chk.length + " item: HS RAPL di Excel ≠ HS material + HS jasa;</strong> web memakai material + jasa saat disimpan." +
      '<ul>' + chk.map(function (c) { return '<li><a href="#" data-go="' + esc(c.wbs) + '">' + esc(c.wbs) + "</a> " + esc(String(c.name).replace(/^-\s*/, "")) + " — HS RAPL Excel Rp " + nf(c.hsRAP) + " vs material + jasa Rp " + nf((+c.hsMaterial || 0) + (+c.hsJasa || 0)) + " (selisih Rp " + nf(Math.abs(c.selisih)) + ")</li>"; }).join("") + "</ul></div>";
  }
  function findWbs(rab, w) { for (var a = 0; a < rab.length; a++) for (var b = 0; b < rab[a].subs.length; b++) for (var i = 0; i < rab[a].subs[b].items.length; i++) if (rab[a].subs[b].items[i].wbs === w) return [a, b, i]; return null; }
  function usageOf(wbs) {
    var n = 0;
    CHK.forEach(function (t) { S.docs.list({ type: t }).forEach(function (d) { if (JSON.stringify(d.data).indexOf('"' + wbs + '"') >= 0) n++; }); });
    return n;
  }

  /* ---------------- penyimpan otomatis + bilah status ---------------- */
  function Saver(key, get, noteFn) { this.key = key; this.get = get; this.note = noteFn; this.t = null; this.dirty = false; this.msg = ""; this.el = null; }
  Saver.prototype.bind = function (el) { this.el = el; this.paint(); };
  Saver.prototype.paint = function () {
    if (!this.el) return;
    var ed = S.isEdited(this.key);
    this.el.innerHTML = '<div class="dc-bar"><span class="badge badge--' + (ed ? "info" : "neutral") + '">' + (ed ? "Disunting di web" : (S.hasBase() ? "Sesuai data Excel" : "Belum ada data tersimpan")) + "</span>" +
      '<span class="dc-saved" aria-live="polite">' + esc(this.msg) + '</span><span class="dc-spacer"></span>' +
      (canEdit() ? '<button type="button" class="btn btn--sm" data-act="save">Simpan</button>' : '<span class="muted small">Hanya baca untuk peran Anda</span>') +
      (isHead() && S.hasBase() && ed ? '<button type="button" class="btn btn--sm btn--danger" data-act="reset">Kembalikan ke data Excel</button>' : "") + "</div>";
  };
  Saver.prototype.mark = function () {
    var me = this; this.dirty = true; this.msg = "Menyimpan…"; this.paintMsg();
    clearTimeout(this.t); this.t = setTimeout(function () { me.save(); }, 700);
  };
  Saver.prototype.paintMsg = function () { var e = this.el && this.el.querySelector(".dc-saved"); if (e) e.textContent = this.msg; };
  Saver.prototype.save = function (manual) {
    clearTimeout(this.t);
    if (!this.dirty && !manual) return true;
    var ok = S.setData(this.key, this.get());
    this.dirty = false;
    this.msg = ok ? "Tersimpan " + tm() : "Gagal menyimpan — penyimpanan browser penuh";
    if (!ok) alert("Gagal menyimpan: penyimpanan browser penuh.");
    this.paint(); return ok;
  };
  Saver.prototype.flush = function () { if (this.dirty) this.save(); };
  Saver.prototype.reset = function (after) {
    if (!isHead() || !S.hasBase()) return;
    if (!confirm("Kembalikan " + this.key.toUpperCase() + " ke data Excel? Semua suntingan di web untuk bagian ini akan hilang.")) return;
    clearTimeout(this.t); this.dirty = false; S.resetData(this.key); this.msg = "Dikembalikan ke data Excel " + tm(); after();
  };
  var SAVERS = [];
  window.addEventListener("beforeunload", function () { SAVERS.forEach(function (s) { s.flush(); }); });
  function mk(key, get) { var s = new Saver(key, get); SAVERS.push(s); return s; }
  function flushAll() { SAVERS.forEach(function (s) { s.flush(); }); }

  /* =====================================================
     DHSP
     ===================================================== */
  var DH = { tab: "upah" };
  function startDhsp(root, ed) {
    var dh, A, q = "", pg = 0, PAGE = 50, hl = "", msg = "";
    var sv = mk("dhsp", function () { return dh; });
    function load() {
      dh = S.data("dhsp") || {}; GK.forEach(function (k) { dh[k] = dh[k] || []; }); dh.basis = dh.basis || ""; A = S.data("ahsp") || {};
    }
    function useMap() {
      var m = {};
      Object.keys(A).forEach(function (c) { (A[c].groups || []).forEach(function (g) { var gk = C.dhspGroup(g.name); (g.rows || []).forEach(function (r) { var k = gk + "|" + r.code; m[k] = (m[k] || 0) + 1; }); }); });
      return m;
    }
    function filtered() {
      var rows = dh[DH.tab], s = q.trim().toLowerCase(), out = [];
      rows.forEach(function (r, i) { if (!s || (r.code + " " + r.name + " " + (r.unit || "") + " " + (r.note || "")).toLowerCase().indexOf(s) >= 0) out.push(i); });
      return out;
    }
    function render() {
      var ro = !canEdit(), idx = filtered(), pages = Math.max(1, Math.ceil(idx.length / PAGE));
      if (pg >= pages) pg = pages - 1; if (pg < 0) pg = 0;
      var use = useMap(), rows = dh[DH.tab], show = idx.slice(pg * PAGE, pg * PAGE + PAGE);
      var h = '<div data-bar></div>';
      h += '<div class="dc-card"><label class="dc-lab" for="dh-basis">Dasar harga (sumber/SE/wilayah)</label>' +
        (ro ? '<p>' + esc(dh.basis || "—") + "</p>" : '<input id="dh-basis" class="dc-in" data-bf="basis" value="' + esc(dh.basis) + '" placeholder="mis. SE Bina Konstruksi … Kab. …">') + "</div>";
      h += '<div class="dc-tabs" role="tablist">' + GK.map(function (k) {
        return '<button type="button" role="tab" data-act="tab" data-k="' + k + '" aria-selected="' + (DH.tab === k) + '">' + GNAME[k] + " (" + nf(dh[k].length) + ")</button>";
      }).join("") + "</div>";
      h += '<div class="dc-tools"><input type="search" class="dc-in dc-q" placeholder="Cari kode, uraian, satuan…" aria-label="Cari di ' + GNAME[DH.tab] + '" value="' + esc(q) + '">' +
        '<span class="muted small">' + nf(idx.length) + " dari " + nf(rows.length) + " baris</span><span class=\"dc-spacer\"></span>" +
        (canEdit() ? '<a class="btn btn--primary btn--sm" href="#DHSP:new" data-act="newdoc">Buat dokumen DHSP (persetujuan/PDF)</a>' : "") + "</div>";
      if (msg) h += '<p class="dc-msg" role="status">' + esc(msg) + "</p>";
      if (!ro) {
        h += '<details class="dc-add"' + (rows.length ? "" : " open") + '><summary>+ Tambah baris ' + esc(GNAME[DH.tab].toLowerCase()) + '</summary><div class="dc-addgrid">' +
          '<label>Kode<input class="dc-in" data-a="code" placeholder="mis. L.01.50"></label><label class="dc-w2">Uraian<input class="dc-in" data-a="name"></label>' +
          '<label>Satuan<input class="dc-in" data-a="unit" placeholder="OH / m³ / Jam"></label><label>Harga (Rp)<input class="dc-in" type="number" step="any" data-a="price"></label>' +
          '<label class="dc-w2">Catatan<input class="dc-in" data-a="note"></label><button type="button" class="btn btn--primary" data-act="add">Tambah</button></div></details>';
      }
      h += '<div class="dc-twrap"><table class="dc-table"><thead><tr><th>Kode</th><th>Uraian</th><th>Sat</th><th class="num">Harga (Rp)</th><th>Catatan</th><th>Dipakai AHSP</th>' + (ro ? "" : "<th></th>") + "</tr></thead><tbody>";
      if (!show.length) h += '<tr><td colspan="7" class="dc-empty">' + (rows.length ? "Tidak ada baris yang cocok." : "Belum ada baris " + esc(GNAME[DH.tab].toLowerCase()) + "." + (ro ? "" : " Gunakan “+ Tambah baris”.")) + "</td></tr>";
      show.forEach(function (i) {
        var r = rows[i], n = use[DH.tab + "|" + r.code] || 0;
        h += '<tr data-i="' + i + '"' + (hl && hl === r.code ? ' class="is-hl"' : "") + ">";
        if (ro) h += td(esc(r.code)) + td(esc(r.name)) + td(esc(r.unit || ""), "ctr") + td(nf(r.price, 2), "num") + td(esc(r.note || ""));
        else h += td('<input class="dc-in" data-f="code" value="' + esc(r.code) + '" aria-label="Kode">') + td('<input class="dc-in" data-f="name" value="' + esc(r.name) + '" aria-label="Uraian">') +
          td('<input class="dc-in dc-s" data-f="unit" value="' + esc(r.unit || "") + '" aria-label="Satuan">') + td('<input class="dc-in dc-n" type="number" step="any" data-f="price" value="' + esc(r.price == null ? "" : r.price) + '" aria-label="Harga">') +
          td('<input class="dc-in" data-f="note" value="' + esc(r.note || "") + '" aria-label="Catatan">');
        h += td(n ? '<a href="../ahsp/">' + n + " komponen</a>" : '<span class="muted">—</span>', "ctr");
        if (!ro) h += td('<button type="button" class="btn btn--sm btn--danger" data-act="del" data-i="' + i + '" aria-label="Hapus baris">Hapus</button>', "ctr");
        h += "</tr>";
      });
      h += '</tbody></table></div><div class="dc-pager"><button type="button" class="btn btn--sm" data-act="prev"' + (pg ? "" : " disabled") + '>← Sebelumnya</button><span>Halaman ' + (pg + 1) + " dari " + pages +
        '</span><button type="button" class="btn btn--sm" data-act="next"' + (pg < pages - 1 ? "" : " disabled") + ">Berikutnya →</button></div>";
      h += '<p class="muted small">Harga di sini langsung dipakai analisa AHSP (<a href="../ahsp/">AHSP</a>) yang memuat kode dan kelompok yang sama. Kode sama boleh ada di kelompok berbeda.</p>';
      var keep = document.activeElement && document.activeElement.classList.contains("dc-q");
      ed.innerHTML = h; sv.bind($("[data-bar]", ed));
      if (keep) { var qi = $(".dc-q", ed); qi.focus(); qi.setSelectionRange(q.length, q.length); }
    }
    function renameRefs(grp, oc, on, f, val) {
      var n = 0;
      Object.keys(A).forEach(function (c) { (A[c].groups || []).forEach(function (g) {
        if (C.dhspGroup(g.name) !== grp) return;
        (g.rows || []).forEach(function (r) { if (r.code === oc && String(r.name).trim().toLowerCase() === String(on).trim().toLowerCase()) { r[f === "code" ? "code" : f === "name" ? "name" : "unit"] = val; n++; } });
      }); });
      if (n) S.setData("ahsp", A);
      return n;
    }
    ed.addEventListener("input", function (e) {
      var t = e.target;
      if (t.classList.contains("dc-q")) { q = t.value; pg = 0; hl = ""; render(); return; }
      if (t.getAttribute("data-bf") === "basis") { dh.basis = t.value; sv.mark(); return; }
      if (t.getAttribute("data-f") === "price") { var tr = t.closest("tr"); dh[DH.tab][+tr.dataset.i].price = t.value === "" ? 0 : num(t.value); sv.mark(); }
    });
    ed.addEventListener("change", function (e) {
      var t = e.target, f = t.getAttribute("data-f"); if (!f || f === "price") return;
      var tr = t.closest("tr"), r = dh[DH.tab][+tr.dataset.i], val = t.value.trim();
      if ((f === "code" || f === "name") && !val) { alert("Kode dan uraian tidak boleh kosong."); t.value = r[f]; return; }
      var oc = r.code, on = r.name; r[f] = val;
      if (f === "code" || f === "name" || f === "unit") { var n = renameRefs(DH.tab, oc, on, f, val); if (n) { msg = n + " komponen AHSP ikut diperbarui mengikuti perubahan ini."; } else msg = ""; }
      sv.mark(); if (msg) render();
    });
    ed.addEventListener("click", function (e) {
      var b = e.target.closest("[data-act]"); if (!b) return; var act = b.getAttribute("data-act");
      if (act === "newdoc") { sv.flush(); return; }
      e.preventDefault();
      if (act === "save") sv.save(true);
      else if (act === "reset") sv.reset(function () { load(); render(); });
      else if (act === "tab") { DH.tab = b.getAttribute("data-k"); q = ""; pg = 0; hl = ""; msg = ""; history.replaceState(null, "", "#" + DH.tab); render(); }
      else if (act === "prev") { pg--; render(); } else if (act === "next") { pg++; render(); }
      else if (act === "del") {
        var i = +b.getAttribute("data-i"), r = dh[DH.tab][i], n = useMap()[DH.tab + "|" + r.code] || 0;
        if (!confirm("Hapus " + r.code + " — " + r.name + " dari DHSP " + GNAME[DH.tab] + "?" + (n ? "\n\nMasih dipakai " + n + " komponen AHSP; komponen itu akan memakai harga tersimpan terakhir." : ""))) return;
        dh[DH.tab].splice(i, 1); msg = "Baris dihapus."; sv.mark(); render();
      } else if (act === "add") {
        var g = function (k) { return $('[data-a="' + k + '"]', ed).value.trim(); }, code = g("code"), name = g("name");
        if (!code || !name) { alert("Kode dan uraian wajib diisi."); return; }
        var dup = dh[DH.tab].some(function (r) { return r.code === code; });
        if (dup && !confirm("Kode " + code + " sudah ada di kelompok " + GNAME[DH.tab] + ". Tetap tambahkan?")) return;
        dh[DH.tab].push({ code: code, name: name, unit: g("unit"), price: num(g("price")), note: g("note") || null });
        q = code; pg = 0; hl = code; msg = "Baris " + code + " ditambahkan."; sv.mark(); render();
      }
    });
    root.addEventListener("click", function (e) { if (e.target.closest(".dc-docs [data-act]")) flushAll(); }, true);
    function route() {
      var h = decodeURIComponent(location.hash.slice(1)), p = h.split(":");
      if (GK.indexOf(p[0]) >= 0 && (p[0] !== DH.tab || p[1])) { DH.tab = p[0]; q = p[1] || ""; hl = p[1] || ""; pg = 0; render(); }
    }
    load(); var h0 = decodeURIComponent(location.hash.slice(1)).split(":");
    if (GK.indexOf(h0[0]) >= 0) { DH.tab = h0[0]; if (h0[1]) { q = h0[1]; hl = h0[1]; } }
    render();
    return { route: route };
  }

  /* =====================================================
     AHSP
     ===================================================== */
  function startAhsp(root, ed) {
    var A, D, R, sel = {}, aq = "", af = "", cur = null, msg = "", picks = {};
    var sv = mk("ahsp", function () { Object.keys(A).forEach(function (c) { norm(A[c]); }); return A; });
    function load() { A = S.data("ahsp") || {}; D = S.data("dhsp"); R = S.data("rab") || []; }
    function ensure(a) {
      a.groups = a.groups || [];
      var out = GK.map(function (k) { return a.groups.filter(function (g) { return C.dhspGroup(g.name) === k; })[0] || { name: GAHSP[k], rows: [] }; });
      a.groups = out; out.forEach(function (g) { g.rows = g.rows || []; });
      if (a.ohPct == null) a.ohPct = 10;
    }
    function rowPrice(g, r) { var hit = C.dhspFind(r.code, r.name, C.dhspGroup(g.name), D); return { p: hit ? +hit.price || 0 : +r.price || 0, miss: !hit }; }
    function norm(a) {
      ensure(a);
      a.groups.forEach(function (g) { g.rows.forEach(function (r) { var x = rowPrice(g, r); r.price = x.p; r.amount = r2((+r.koef || 0) * x.p); }); });
      var p = C.ahspPrice(a, D); a.subtotal = p.subtotal; a.ohAmount = p.ohAmount; a.total = p.total;
    }
    function hsp(code) { return A[code] ? C.ahspPrice(A[code], D).total : 0; }
    function codes() { return Object.keys(A).sort(function (a, b) { return codeKey(a) < codeKey(b) ? -1 : 1; }); }

    function list() {
      var ro = !canEdit(), used = usedCount(R), s = aq.trim().toLowerCase();
      var cs = codes().filter(function (c) {
        var a = A[c], u = used[c] || 0, e = isEmptyA(a);
        if (s && (c + " " + a.name).toLowerCase().indexOf(s) < 0) return false;
        if (af === "used" && !u) return false; if (af === "unused" && u) return false; if (af === "empty" && !e) return false; if (af === "filled" && e) return false;
        return true;
      });
      var nSel = Object.keys(sel).filter(function (c) { return sel[c] && A[c]; }).length;
      var h = '<div data-bar></div>';
      h += '<div class="dc-tools"><input type="search" class="dc-in dc-q" placeholder="Cari kode atau uraian…" aria-label="Cari analisa" value="' + esc(aq) + '">' +
        '<select class="dc-in dc-f" aria-label="Saring analisa"><option value="">Semua analisa</option><option value="used"' + (af === "used" ? " selected" : "") + '>Dipakai RAB</option><option value="unused"' + (af === "unused" ? " selected" : "") + '>Belum dipakai RAB</option><option value="empty"' + (af === "empty" ? " selected" : "") + '>Kosong (tanpa koefisien)</option><option value="filled"' + (af === "filled" ? " selected" : "") + ">Terisi</option></select>" +
        '<span class="muted small">' + nf(cs.length) + " dari " + nf(codes().length) + " analisa · " + codes().filter(function (c) { return isEmptyA(A[c]); }).length + " kosong</span></div>";
      if (msg) h += '<p class="dc-msg" role="status">' + esc(msg) + "</p>";
      if (!ro) {
        h += '<details class="dc-add"><summary>+ Analisa baru</summary><div class="dc-addgrid"><label>Kode<input class="dc-in" data-a="code" placeholder="mis. 9.1.1"></label><label class="dc-w2">Uraian pekerjaan<input class="dc-in" data-a="name"></label>' +
          '<label>Satuan<input class="dc-in" data-a="unit" placeholder="m² / m³ / Ls"></label><button type="button" class="btn btn--primary" data-act="newa">Buat analisa</button></div></details>';
        h += '<div class="dc-tools"><button type="button" class="btn btn--sm" data-act="selall">Pilih semua yang tampil</button><button type="button" class="btn btn--sm" data-act="selnone">Kosongkan pilihan</button>' +
          '<button type="button" class="btn btn--primary btn--sm" data-act="mkdoc"' + (nSel ? "" : " disabled") + '>Buat dokumen AHSP dari yang dicentang (' + nSel + ")</button>" +
          '<a class="btn btn--sm" href="#AHSP:new" data-act="newdoc">Buat dokumen AHSP (semua yang dipakai RAB)</a></div>';
      }
      h += '<div class="dc-twrap"><table class="dc-table"><thead><tr>' + (ro ? "" : '<th><span class="sr-only">Pilih</span></th>') + '<th>Kode</th><th>Uraian</th><th>Sat</th><th class="num">HSP (Rp)</th><th>Dipakai RAB</th><th>Status</th><th></th></tr></thead><tbody>';
      if (!cs.length) h += '<tr><td colspan="8" class="dc-empty">Tidak ada analisa yang cocok.</td></tr>';
      cs.forEach(function (c) {
        var a = A[c], u = used[c] || 0, e = isEmptyA(a);
        h += "<tr>" + (ro ? "" : td('<input type="checkbox" data-sel="' + esc(c) + '"' + (sel[c] ? " checked" : "") + ' aria-label="Pilih ' + esc(c) + '">', "ctr")) +
          td('<a href="#' + esc(c) + '"><strong>' + esc(c) + "</strong></a>") + td(esc(a.name)) + td(esc(a.unit || ""), "ctr") + td(e ? "—" : nf(hsp(c)), "num") +
          td(u ? u + " item" : '<span class="muted">—</span>', "ctr") + td(e ? badge("warn", "Kosong") : badge("ok", "Terisi"), "ctr") +
          td('<a class="btn btn--sm" href="#' + esc(c) + '">' + (ro ? "Buka" : "Sunting") + "</a>", "ctr") + "</tr>";
      });
      h += "</tbody></table></div>";
      msg = ""; ed.innerHTML = h; sv.bind($("[data-bar]", ed));
      var qi = $(".dc-q", ed); if (document.activeElement === document.body && aq) { qi.focus(); qi.setSelectionRange(aq.length, aq.length); }
    }

    function detail(code) {
      var a = A[code]; cur = code; ensure(a);
      var ro = !canEdit(), used = usedCount(R)[code] || 0;
      var h = '<div data-bar></div><div class="dc-tools"><a class="btn btn--sm" href="#">← Daftar analisa</a><strong class="dc-title">' + esc(code) + "</strong>" + (isEmptyA(a) ? badge("warn", "Belum berisi koefisien") : "") +
        '<span class="muted small">Dipakai ' + used + " item RAB</span></div>";
      if (msg) h += '<p class="dc-msg" role="status">' + esc(msg) + "</p>";
      h += '<div class="dc-grid2"><label class="dc-w2">Uraian pekerjaan' + (ro ? "<p>" + esc(a.name) + "</p>" : '<input class="dc-in" data-h="name" value="' + esc(a.name) + '">') + "</label>" +
        '<label>Satuan' + (ro ? "<p>" + esc(a.unit) + "</p>" : '<input class="dc-in" data-h="unit" value="' + esc(a.unit || "") + '">') + "</label>" +
        '<label>Biaya umum &amp; keuntungan (%)' + (ro ? "<p>" + esc(a.ohPct) + "%</p>" : '<input class="dc-in" type="number" step="any" min="0" data-h="ohPct" value="' + esc(a.ohPct) + '">') + "</label></div>";
      a.groups.forEach(function (g, gi) {
        var k = GK[gi];
        h += '<h3 class="dc-h3">' + letter(gi) + ". " + esc(g.name) + '</h3><div class="dc-twrap"><table class="dc-table"><thead><tr><th>No</th><th>Uraian komponen</th><th>Kode DHSP</th><th>Sat</th><th class="num">Koefisien</th><th class="num">Harga satuan (Rp)</th><th class="num">Jumlah (Rp)</th>' + (ro ? "" : "<th></th>") + "</tr></thead><tbody>";
        if (!g.rows.length) h += '<tr><td colspan="8" class="dc-empty">Belum ada komponen.</td></tr>';
        g.rows.forEach(function (r, ri) {
          var x = rowPrice(g, r);
          h += '<tr data-g="' + gi + '" data-r="' + ri + '">' + td(ri + 1, "ctr") + td(esc(r.name)) + td('<a href="../dhsp/#' + k + ":" + encodeURIComponent(r.code) + '">' + esc(r.code) + "</a>", "ctr") + td(esc(r.unit || ""), "ctr") +
            td(ro ? nf(r.koef, 4) : '<input class="dc-in dc-n" type="number" step="any" min="0" data-k="koef" value="' + esc(r.koef == null ? "" : r.koef) + '" aria-label="Koefisien ' + esc(r.name) + '">', "num") +
            td(nf(x.p, 2) + (x.miss ? ' <span class="badge badge--warn" title="Tidak ada di DHSP; memakai harga tersimpan">tak ada di DHSP</span>' : ""), "num") + td('<span class="dc-amt">' + nf(r2((+r.koef || 0) * x.p), 2) + "</span>", "num") +
            (ro ? "" : td('<button type="button" class="dc-x" data-act="delrow" aria-label="Hapus komponen">×</button>', "ctr")) + "</tr>";
        });
        h += '<tr class="dc-subt"><td colspan="6">JUMLAH HARGA ' + esc(g.name) + '</td><td class="num" data-gs="' + gi + '"></td>' + (ro ? "" : "<td></td>") + "</tr></tbody></table></div>";
        if (!ro) h += '<div class="dc-pick"><input type="search" class="dc-in" data-pick="' + gi + '" placeholder="Cari ' + esc(GNAME[k].toLowerCase()) + ' di DHSP untuk ditambahkan (kode atau uraian)…" aria-label="Tambah komponen ' + esc(g.name) + '"><ul class="dc-pickres" data-res="' + gi + '"></ul></div>';
      });
      h += '<div class="dc-card dc-sum"><table class="dc-table dc-table--kv"><tbody><tr><th>D. JUMLAH (A+B+C)</th><td class="num" data-D></td></tr><tr><th>E. Biaya umum &amp; keuntungan (<span data-ohp></span>%)</th><td class="num" data-E></td></tr><tr><th>F. HARGA SATUAN PEKERJAAN (D+E)</th><td class="num"><strong data-F></strong></td></tr></tbody></table></div>';
      h += '<div class="dc-card" data-use></div>';
      if (!ro) h += '<div class="dc-tools"><input class="dc-in" data-a="dupcode" placeholder="Kode baru untuk salinan" aria-label="Kode salinan"><button type="button" class="btn btn--sm" data-act="dup">Duplikat analisa</button><span class="dc-spacer"></span><button type="button" class="btn btn--sm btn--danger" data-act="delA">Hapus analisa ini</button></div>';
      h += '<p class="muted small">Harga komponen mengikuti <a href="../dhsp/">DHSP</a> terbaru. Item RAB berkode ini: lihat <a href="../rab/">RAB</a>.</p>';
      msg = ""; ed.innerHTML = h; sv.bind($("[data-bar]", ed)); paintA();
    }
    function paintA() {
      var a = A[cur]; if (!a) return; var sums = [0, 0, 0];
      a.groups.forEach(function (g, gi) {
        $$('tr[data-g="' + gi + '"]', ed).forEach(function (tr) {
          var r = g.rows[+tr.dataset.r], x = rowPrice(g, r), amt = r2((+r.koef || 0) * x.p); sums[gi] += amt; var e = $(".dc-amt", tr); if (e) e.textContent = nf(amt, 2);
        });
        var el = $('[data-gs="' + gi + '"]', ed); if (el) el.textContent = nf(sums[gi], 2);
      });
      var p = C.ahspPrice(a, D);
      $("[data-D]", ed).textContent = nf(p.subtotal, 2); $("[data-E]", ed).textContent = nf(p.ohAmount, 2); $("[data-F]", ed).textContent = nf(p.total, 2); $("[data-ohp]", ed).textContent = nf(a.ohPct, 2);
      var items = []; R.forEach(function (s) { (s.subs || []).forEach(function (b) { (b.items || []).forEach(function (it) { if (it.ahsp === cur) items.push(it); }); }); });
      var diff = 0, hs = Math.round(p.total); items.forEach(function (it) { diff += (+it.vol || 0) * (hs - (+it.hs || 0)); });
      var u = '<h3 class="dc-h3">Dipakai di RAB (' + items.length + " item)</h3>";
      if (!items.length) u += '<p class="muted small">Belum ada item RAB yang memakai kode ' + esc(cur) + ".</p>";
      else {
        u += '<div class="dc-twrap"><table class="dc-table"><thead><tr><th>Kode WBS</th><th>Uraian</th><th class="num">Vol</th><th class="num">HS di RAB</th><th class="num">HSP analisa</th></tr></thead><tbody>' +
          items.slice(0, 40).map(function (it) { return "<tr>" + td(esc(it.wbs), "ctr") + td(esc(nm(it))) + td(nf(it.vol, 2), "num") + td(nf(it.hs), "num") + td(nf(hs), "num") + "</tr>"; }).join("") +
          (items.length > 40 ? '<tr><td colspan="5" class="muted small">… dan ' + (items.length - 40) + " item lain.</td></tr>" : "") + "</tbody></table></div>";
        if (canEdit()) u += '<p><button type="button" class="btn btn--primary" data-act="apply"' + (p.total > 0 ? "" : " disabled") + '>Terapkan HSP ke ' + items.length + " item RAB berkode ini</button> <span class=\"muted small\">Selisih nilai RAB bila diterapkan: " + (diff >= 0 ? "+" : "−") + rp(Math.abs(diff)) + ". Tidak otomatis; dikonfirmasi dulu.</span></p>";
      }
      $("[data-use]", ed).innerHTML = u;
    }
    function applyHsp() {
      var a = A[cur], hs = Math.round(C.ahspPrice(a, D).total), rab = S.data("rab") || [], n = 0, diff = 0;
      if (hs <= 0) { alert("HSP analisa masih 0; isi koefisien dulu."); return; }
      allItems(rab).forEach(function (it) { if (it.ahsp === cur) { n++; diff += (+it.vol || 0) * (hs - (+it.hs || 0)); } });
      if (!n) { alert("Tidak ada item RAB berkode " + cur + "."); return; }
      if (!confirm("Terapkan HSP Rp " + nf(hs) + " ke " + n + " item RAB berkode " + cur + "?\n\nSelisih nilai RAB: " + (diff >= 0 ? "+" : "−") + "Rp " + nf(Math.abs(diff), 2) + ".\nHarga satuan lama diganti. RAPL tidak berubah bila sudah diisi.")) return;
      allItems(rab).forEach(function (it) { if (it.ahsp === cur) setHs(it, hs); });
      C.recalcRab(rab); S.setData("rab", rab); R = rab;
      msg = "HSP Rp " + nf(hs) + " diterapkan ke " + n + " item RAB. Total RAB sekarang " + rp(C.rabTotal(rab)) + "."; detail(cur);
    }
    function route() {
      var h = decodeURIComponent(location.hash.slice(1));
      if (h && A[h]) detail(h); else { cur = null; list(); }
    }
    ed.addEventListener("input", function (e) {
      var t = e.target;
      if (t.classList.contains("dc-q")) { aq = t.value; list(); return; }
      if (t.hasAttribute("data-h")) { var f = t.getAttribute("data-h"); A[cur][f] = f === "ohPct" ? num(t.value) : t.value; paintA(); sv.mark(); return; }
      if (t.getAttribute("data-k") === "koef") { var tr = t.closest("tr"); A[cur].groups[+tr.dataset.g].rows[+tr.dataset.r].koef = t.value === "" ? 0 : num(t.value); paintA(); sv.mark(); return; }
      if (t.hasAttribute("data-pick")) {
        var gi = +t.getAttribute("data-pick"), k = GK[gi], s = t.value.trim().toLowerCase(), ul = $('[data-res="' + gi + '"]', ed), rows = (D && D[k]) || [], out = [];
        if (s) rows.forEach(function (r, i) { if (out.length < 25 && (r.code + " " + r.name).toLowerCase().indexOf(s) >= 0) out.push(i); });
        ul.innerHTML = !s ? "" : out.length ? out.map(function (i) { var r = rows[i]; return '<li><button type="button" data-act="addcomp" data-g="' + gi + '" data-i="' + i + '"><strong>' + esc(r.code) + "</strong> " + esc(r.name) + ' <span class="muted">' + esc(r.unit || "") + " · Rp " + nf(r.price, 2) + "</span></button></li>"; }).join("") :
          '<li class="muted small">Tidak ada di DHSP ' + esc(GNAME[k].toLowerCase()) + (rows.length ? "." : " (DHSP masih kosong — isi di halaman DHSP).") + "</li>";
      }
    });
    ed.addEventListener("change", function (e) {
      var t = e.target;
      if (t.hasAttribute("data-sel")) { sel[t.getAttribute("data-sel")] = t.checked; list(); }
      else if (t.classList.contains("dc-f")) { af = t.value; list(); }
    });
    ed.addEventListener("click", function (e) {
      var b = e.target.closest("[data-act]"); if (!b) return; var act = b.getAttribute("data-act");
      if (act === "newdoc") { sv.flush(); return; }
      e.preventDefault();
      if (act === "save") sv.save(true);
      else if (act === "reset") sv.reset(function () { load(); route(); });
      else if (act === "newa") {
        var g = function (k) { return $('[data-a="' + k + '"]', ed).value.trim(); }, c = g("code");
        if (!c || !g("name") || !g("unit")) { alert("Kode, uraian, dan satuan wajib diisi."); return; }
        if (A[c]) { alert("Kode " + c + " sudah ada."); return; }
        A[c] = { name: g("name"), unit: g("unit"), total: 0, subtotal: 0, ohPct: 10, ohAmount: 0, groups: GK.map(function (k) { return { name: GAHSP[k], rows: [] }; }) };
        sv.mark(); sv.save(true); location.hash = "#" + c; msg = "Analisa " + c + " dibuat. Tambahkan komponen di bawah.";
      } else if (act === "selall") { cs_visible().forEach(function (c) { sel[c] = true; }); list(); }
      else if (act === "selnone") { sel = {}; list(); }
      else if (act === "mkdoc") {
        var chosen = Object.keys(sel).filter(function (c) { return sel[c] && A[c]; }).sort(function (a, b2) { return codeKey(a) < codeKey(b2) ? -1 : 1; });
        sv.flush(); var d = { cakupan: "terpilih", kode: chosen.join(", "), date: S.today() }; d.snapshot = snapAhsp("terpilih", d.kode); d.total = d.snapshot.items.length;
        location.href = FM.createFrom("AHSP", { data: d }, "Dari " + chosen.length + " analisa terpilih");
      } else if (act === "addcomp") {
        var gi = +b.getAttribute("data-g"), r0 = D[GK[gi]][+b.getAttribute("data-i")];
        A[cur].groups[gi].rows.push({ code: r0.code, name: r0.name, unit: r0.unit, koef: 0, price: +r0.price || 0, amount: 0 });
        sv.mark(); detail(cur); var rows = $$('tr[data-g="' + gi + '"] [data-k="koef"]', ed); if (rows.length) rows[rows.length - 1].focus();
      } else if (act === "delrow") { var tr = b.closest("tr"); A[cur].groups[+tr.dataset.g].rows.splice(+tr.dataset.r, 1); sv.mark(); detail(cur); }
      else if (act === "apply") applyHsp();
      else if (act === "dup") {
        var nc = $('[data-a="dupcode"]', ed).value.trim();
        if (!nc) { alert("Isi kode baru untuk salinan."); return; } if (A[nc]) { alert("Kode " + nc + " sudah ada."); return; }
        A[nc] = S.clone(A[cur]); sv.mark(); sv.save(true); location.hash = "#" + nc; msg = "Salinan " + cur + " dibuat sebagai " + nc + ".";
      } else if (act === "delA") {
        var u = usedCount(R)[cur] || 0;
        if (!confirm("Hapus analisa " + cur + " — " + A[cur].name + "?" + (u ? "\n\n" + u + " item RAB masih memakai kode ini; kodenya akan menunjuk ke analisa yang tidak ada." : ""))) return;
        delete A[cur]; sv.mark(); sv.save(true); msg = "Analisa dihapus."; location.hash = "#"; route();
      }
    });
    function cs_visible() { return $$("[data-sel]", ed).map(function (x) { return x.getAttribute("data-sel"); }); }
    root.addEventListener("click", function (e) { if (e.target.closest(".dc-docs [data-act]")) flushAll(); }, true);
    load(); route();
    return { route: route };
  }

  /* =====================================================
     RAB — editor bertingkat
     ===================================================== */
  function startRab(root, ed) {
    var rab, ahsp, dhsp, open = [], q = "", msg = "", touched = false, chk = [];
    var sv = mk("rab", function () { C.recalcRab(rab); return rab; });
    function load() { rab = S.data("rab") || []; ahsp = S.data("ahsp") || {}; dhsp = S.data("dhsp"); touched = false; chk = C.rabCheck ? C.rabCheck(rab) : []; }
    function hspOf(code) { return ahsp[code] ? C.ahspPrice(ahsp[code], dhsp).total : 0; }
    /* kode WBS C.SS.GG.NN — kode lama tidak berubah; item baru mendapat nomor berikutnya yang belum terpakai */
    function pw(w) { var p = String(w || "").split("."); return p.length === 4 && p.every(function (x) { return /^\d+$/.test(x); }) ? p.map(function (x) { return parseInt(x, 10); }) : null; }
    function secRaw(sec) { var c = null; (sec.subs || []).forEach(function (b) { (b.items || []).forEach(function (it) { var p = pw(it.wbs); if (p && c == null) c = p[0]; }); }); return c != null ? c : (sec.c != null ? sec.c : null); }
    function secC(sec) { var c = secRaw(sec); if (c == null) { var mx = 0; rab.forEach(function (s) { var v = secRaw(s); if (v != null && v > mx) mx = v; }); c = mx + 1; sec.c = c; } return c; }
    function subRaw(sub) { var c = null; (sub.items || []).forEach(function (it) { var p = pw(it.wbs); if (p && c == null) c = p[1]; }); return c != null ? c : (sub.ss != null ? sub.ss : null); }
    function subSS(sec, sub) {
      var c = subRaw(sub);
      if (c == null) { if (sub.no === "-") c = 0; else { var mx = 0; sec.subs.forEach(function (b) { var v = subRaw(b); if (v != null && v > mx) mx = v; }); c = mx + 1; } sub.ss = c; }
      return c;
    }
    function nextWbs(sec, sub, group) {
      var c = secC(sec), s = subSS(sec, sub), g = 0;
      if (group) {
        var hit = sub.items.filter(function (it) { return it.group === group && pw(it.wbs); })[0];
        if (hit) g = pw(hit.wbs)[2]; else { var mx = 0; sub.items.forEach(function (it) { var p = pw(it.wbs); if (p && p[2] > mx) mx = p[2]; }); g = mx + 1; }
      }
      var n = 0; allItems(rab).forEach(function (it) { var p = pw(it.wbs); if (p && p[0] === c && p[1] === s && p[2] === g && p[3] > n) n = p[3]; });
      var w; do { n++; w = c + "." + pad2(s) + "." + pad2(g) + "." + pad2(n); } while (allItems(rab).some(function (it) { return it.wbs === w; }));
      return w;
    }
    function renumber() {
      rab.forEach(function (s, i) { s.no = roman(i + 1); var k = 0; (s.subs || []).forEach(function (b) { if (b.no !== "-") b.no = letter(k++); }); });
    }
    function itemQ(it) { return (it.wbs + " " + nm(it) + " " + (it.group || "") + " " + (it.ahsp || "") + " " + (it.spec || "")).toLowerCase(); }

    function inp(f, v, cls, type, label) {
      return '<input class="dc-in ' + (cls || "") + '"' + (type ? ' type="number" step="any" min="0"' : "") + ' data-f="' + f + '" value="' + esc(v == null ? "" : v) + '" aria-label="' + label + '">';
    }
    function itemRow(it, ii, bi, si) {
      var ro = !canEdit(), a = it.ahsp;
      var h = '<tr class="dc-item" data-i="' + ii + '">' + td(esc(it.wbs), "dc-w");
      if (ro) h += td(esc(it.group || "")) + td(esc(nm(it))) + td(esc(it.spec || "")) + td(esc(it.unit), "ctr") + td(nf(it.vol, 2), "num") + td(nf(it.hs), "num");
      else h += td(inp("group", it.group, "", 0, "Kelompok")) + td(inp("name", nm(it), "", 0, "Uraian")) + td(inp("spec", it.spec, "", 0, "Spesifikasi")) + td(inp("unit", it.unit, "dc-s", 0, "Satuan")) +
        td(inp("vol", it.vol, "dc-n", 1, "Volume")) + td(inp("hs", it.hs, "dc-n", 1, "Harga satuan"));
      h += td("", "num dc-j") + td("", "num dc-b");
      h += "<td>" + (ro ? esc(a || "") : '<input class="dc-in dc-s" list="dl-ahsp" data-f="ahsp" value="' + esc(a || "") + '" aria-label="Kode AHSP">') + (a && ahsp[a] ? ' <a class="dc-lnk" href="../ahsp/#' + esc(a) + '" title="Buka analisa AHSP ' + esc(a) + '">↗</a>' : "") + "</td>";
      if (!ro) h += td('<button type="button" class="dc-x" data-act="itup" aria-label="Naikkan">↑</button><button type="button" class="dc-x" data-act="itdn" aria-label="Turunkan">↓</button><button type="button" class="dc-x" data-act="itdel" aria-label="Hapus item">×</button>', "dc-ops");
      return h + "</tr>";
    }
    function subHtml(sec, si, sub, bi) {
      var ro = !canEdit(), named = sub.no !== "-", id = "dl-g-" + si + "-" + bi, groups = [];
      sub.items.forEach(function (it) { if (it.group && groups.indexOf(it.group) < 0) groups.push(it.group); });
      var h = '<div class="dc-sub" data-b="' + bi + '">';
      if (named) h += '<div class="dc-subhead"><strong class="dc-no">' + esc(sub.no) + "</strong>" + (ro ? '<span class="dc-nm">' + esc(sub.name) + "</span>" : '<input class="dc-in dc-nm" data-bf="name" value="' + esc(sub.name) + '" aria-label="Nama sub">') +
        '<span class="dc-tot num dc-btot"></span>' + (ro ? "" : '<button type="button" class="dc-x" data-act="subup" aria-label="Naikkan sub">↑</button><button type="button" class="dc-x" data-act="subdn" aria-label="Turunkan sub">↓</button><button type="button" class="dc-x" data-act="subdel" aria-label="Hapus sub">×</button>') + "</div>";
      h += '<div class="dc-twrap"><table class="dc-table dc-rab"><thead><tr><th>Kode WBS</th><th>Kelompok</th><th>Uraian pekerjaan</th><th>Spesifikasi</th><th>Sat</th><th class="num">Volume</th><th class="num">HS (Rp)</th><th class="num">Jumlah (Rp)</th><th class="num">Bobot %</th><th>Kode AHSP</th>' + (ro ? "" : "<th></th>") + "</tr></thead><tbody>";
      if (!sub.items.length) h += '<tr class="dc-noitem"><td colspan="11" class="dc-empty">Belum ada item.</td></tr>';
      sub.items.forEach(function (it, ii) { h += itemRow(it, ii, bi, si); });
      h += "</tbody>";
      if (!ro) h += '<tfoot><tr class="dc-add"><td class="muted small">item baru</td><td><input class="dc-in" list="' + id + '" data-a="group" placeholder="Kelompok" aria-label="Kelompok item baru"><datalist id="' + id + '">' + groups.map(function (g) { return '<option value="' + esc(g) + '">'; }).join("") + "</datalist></td>" +
        '<td><input class="dc-in" data-a="name" placeholder="Uraian pekerjaan *" aria-label="Uraian item baru"></td><td><input class="dc-in" data-a="spec" placeholder="Spesifikasi" aria-label="Spesifikasi item baru"></td>' +
        '<td><input class="dc-in dc-s" data-a="unit" placeholder="Sat *" aria-label="Satuan item baru"></td><td><input class="dc-in dc-n" type="number" step="any" min="0" data-a="vol" placeholder="Vol" aria-label="Volume item baru"></td>' +
        '<td><input class="dc-in dc-n" type="number" step="any" min="0" data-a="hs" placeholder="HS" aria-label="HS item baru"></td><td colspan="2"></td><td><input class="dc-in dc-s" list="dl-ahsp" data-a="ahsp" placeholder="AHSP" aria-label="Kode AHSP item baru"></td>' +
        '<td><button type="button" class="btn btn--sm btn--primary" data-act="itadd">+ Item</button></td></tr></tfoot>';
      return h + "</table></div></div>";
    }
    function secHtml(sec, si) {
      var ro = !canEdit(), op = open.indexOf(sec) >= 0;
      var h = '<section class="dc-sec" data-s="' + si + '"><header class="dc-sechead"><button type="button" class="dc-tgl" data-act="tgl" aria-expanded="' + op + '" aria-label="Buka atau tutup seksi">' + (op ? "▾" : "▸") + "</button><strong class=\"dc-no\">" + esc(sec.no) + "</strong>" +
        (ro ? '<span class="dc-nm">' + esc(sec.name) + "</span>" : '<input class="dc-in dc-nm" data-sf="name" value="' + esc(sec.name) + '" aria-label="Nama seksi">') + '<span class="dc-tot num dc-stot"></span>' +
        (ro ? "" : '<button type="button" class="dc-x" data-act="secup" aria-label="Naikkan seksi">↑</button><button type="button" class="dc-x" data-act="secdn" aria-label="Turunkan seksi">↓</button><button type="button" class="dc-x" data-act="secdel" aria-label="Hapus seksi">×</button>') +
        '</header><div class="dc-secbody"' + (op ? "" : " hidden") + ">";
      sec.subs.forEach(function (sub, bi) { h += subHtml(sec, si, sub, bi); });
      if (!ro) h += '<div class="dc-addsub"><input class="dc-in" data-a="subname" placeholder="Nama sub baru (mis. PEKERJAAN DINDING)" aria-label="Nama sub baru"><button type="button" class="btn btn--sm" data-act="subadd">+ Sub</button></div>';
      return h + "</div></section>";
    }
    function render() {
      var ro = !canEdit(), h = '<div data-bar></div><div data-sum></div>';
      if (msg) h += '<p class="dc-msg" role="status">' + esc(msg) + "</p>";
      h += '<div class="dc-tools"><input type="search" class="dc-in dc-q" placeholder="Cari kode WBS, uraian, kode AHSP…" aria-label="Cari item RAB" value="' + esc(q) + '"><button type="button" class="btn btn--sm" data-act="openall">Buka semua</button><button type="button" class="btn btn--sm" data-act="closeall">Tutup semua</button></div>';
      if (!rab.length) h += '<p class="fx-emptylist">RAB masih kosong.' + (ro ? "" : " Mulai dengan menambah seksi pertama di bawah.") + "</p>";
      rab.forEach(function (sec, si) { h += secHtml(sec, si); });
      if (!ro) h += '<div class="dc-addsec"><input class="dc-in" data-a="secname" placeholder="Nama seksi baru (mis. PEKERJAAN PERSIAPAN)" aria-label="Nama seksi baru"><button type="button" class="btn btn--primary" data-act="secadd">+ Seksi</button></div>';
      h += '<datalist id="dl-ahsp">' + Object.keys(ahsp).sort(function (a, b) { return codeKey(a) < codeKey(b) ? -1 : 1; }).map(function (c) { return '<option value="' + esc(c) + '">' + esc(ahsp[c].name) + "</option>"; }).join("") + "</datalist>";
      ed.innerHTML = h; sv.bind($("[data-bar]", ed)); paint(); filter();
    }
    function paint() {
      if (touched || sv.dirty || S.isEdited("rab")) C.recalcRab(rab);
      $$(".dc-sec", ed).forEach(function (se) {
        var sec = rab[+se.dataset.s]; if (!sec) return; $(".dc-stot", se).textContent = nf(sec.total);
        $$(".dc-sub", se).forEach(function (sb) {
          var sub = sec.subs[+sb.dataset.b]; var bt = $(".dc-btot", sb); if (bt) bt.textContent = nf(sub.total);
          $$("tr.dc-item", sb).forEach(function (tr) { var it = sub.items[+tr.dataset.i]; $(".dc-j", tr).textContent = nf(it.jml); $(".dc-b", tr).textContent = nf(it.bobot, 3); });
        });
      });
      paintSum();
    }
    function paintSum() {
      var el = $("[data-sum]", ed), tot = C.rabTotal(rab), n = allItems(rab).length, rd = round10k(tot);
      var h = '<div class="dc-kpis"><div class="dc-kpi"><span>Total RAB</span><strong>' + "Rp " + nf(tot, 2) + '</strong></div><div class="dc-kpi"><span>Pembulatan (Rp 10.000)</span><strong>' + rp(rd) + '</strong></div><div class="dc-kpi"><span>Jumlah item</span><strong>' + nf(n) + "</strong></div>" +
        '<div class="dc-kpi"><span>Luas</span><strong>' + esc((S.project() || {}).area ? nf(S.project().area, 2) + " m²" : "—") + "</strong></div></div>";
      h += '<p class="small"><em>' + esc(cap(F.terbilang(rd))) + "</em></p>";
      if (rab.length) h += '<details class="dc-rekap"><summary>Rekapitulasi per seksi</summary><table class="dc-table"><thead><tr><th>No</th><th>Uraian</th><th class="num">Jumlah (Rp)</th><th class="num">Bobot %</th></tr></thead><tbody>' +
        rab.map(function (s) { return "<tr>" + td(esc(s.no), "ctr") + td(esc(s.name)) + td(nf(s.total, 2), "num") + td(tot ? nf(s.total / tot * 100, 3) : "0", "num") + "</tr>"; }).join("") + "</tbody></table></details>";
      h += '<p class="muted small">Kurva S dan laporan harian memakai RAB ini: perubahan volume atau harga ikut mengubah bobot item di <a href="../jadwal/">Jadwal &amp; Kurva S</a> dan <a href="../../konstruksi/harian/">laporan harian</a>. Kode WBS item lama tidak berubah. RAPL/margin diisi di <a href="../rap/">RAP</a>; harga dari analisa di <a href="../ahsp/">AHSP</a>.</p>';
      if (!(touched || sv.dirty || S.isEdited("rab"))) h += warnHtml(chk);
      if (canEdit()) h += '<p><a class="btn btn--primary btn--sm" href="#RAB:new" data-act="newdoc">Buat dokumen RAB (persetujuan &amp; PDF)</a></p>';
      el.innerHTML = h;
    }
    function filter() {
      var s = q.trim().toLowerCase();
      $$(".dc-sec", ed).forEach(function (se) {
        var sec = rab[+se.dataset.s], any = false, body = $(".dc-secbody", se);
        $$(".dc-sub", se).forEach(function (sb) {
          var sub = sec.subs[+sb.dataset.b];
          $$("tr.dc-item", sb).forEach(function (tr) { var ok = !s || itemQ(sub.items[+tr.dataset.i]).indexOf(s) >= 0; tr.hidden = !ok; if (ok) any = true; });
        });
        if (s) { se.hidden = !any; body.hidden = !any; } else { se.hidden = false; body.hidden = open.indexOf(sec) < 0; }
      });
    }
    function loc(el) {
      var se = el.closest(".dc-sec"), sb = el.closest(".dc-sub"), tr = el.closest("tr.dc-item");
      var sec = se && rab[+se.dataset.s], sub = sb && sec && sec.subs[+sb.dataset.b];
      return { sec: sec, sub: sub, si: se ? +se.dataset.s : -1, bi: sb ? +sb.dataset.b : -1, it: tr && sub ? sub.items[+tr.dataset.i] : null, ii: tr ? +tr.dataset.i : -1 };
    }
    function swap(arr, i, d) { var j = i + d; if (j < 0 || j >= arr.length) return false; var t = arr[i]; arr[i] = arr[j]; arr[j] = t; return true; }
    function structural(m) { msg = m || ""; renumber(); sv.mark(); render(); }
    function fillHs(it, code, inputEl) {
      var p = Math.round(hspOf(code));
      if (p > 0 && p !== Math.round(+it.hs || 0) && confirm("Isi harga satuan item ini dengan HSP analisa " + code + " (Rp " + nf(p) + ")?" + (+it.hs ? "\nHS sekarang: Rp " + nf(it.hs) + "." : ""))) { setHs(it, p); if (inputEl) { var hi = $('[data-f="hs"]', inputEl.closest("tr")); if (hi) hi.value = p; } }
    }

    ed.addEventListener("input", function (e) {
      var t = e.target;
      if (t.classList.contains("dc-q")) { q = t.value; filter(); return; }
      var f = t.getAttribute("data-f"), L;
      if (f || t.hasAttribute("data-sf") || t.hasAttribute("data-bf")) touched = true;
      if (f) {
        L = loc(t); if (!L.it) return;
        if (f === "vol") L.it.vol = num(t.value); else if (f === "hs") setHs(L.it, num(t.value));
        else if (f === "name") L.it.name = t.value; else if (f === "unit") L.it.unit = t.value; else if (f === "spec") L.it.spec = t.value || null; else if (f === "group") L.it.group = t.value; else if (f === "ahsp") return;
        paint(); sv.mark(); return;
      }
      if (t.hasAttribute("data-sf")) { L = loc(t); L.sec.name = t.value; sv.mark(); paintSum(); }
      else if (t.hasAttribute("data-bf")) { L = loc(t); L.sub.name = t.value; sv.mark(); }
    });
    ed.addEventListener("change", function (e) {
      var t = e.target;
      if (t.getAttribute("data-f") === "ahsp") {
        touched = true; var L = loc(t); L.it.ahsp = t.value.trim(); var tr = t.closest("tr"), a = $(".dc-lnk", tr);
        if (L.it.ahsp && !ahsp[L.it.ahsp]) msg = "Kode AHSP " + L.it.ahsp + " belum ada di AHSP (buat dulu di halaman AHSP).";
        if (L.it.ahsp && ahsp[L.it.ahsp]) fillHs(L.it, L.it.ahsp, t);
        if (a) a.remove(); if (L.it.ahsp && ahsp[L.it.ahsp]) t.insertAdjacentHTML("afterend", ' <a class="dc-lnk" href="../ahsp/#' + esc(L.it.ahsp) + '" title="Buka analisa AHSP">↗</a>');
        paint(); sv.mark();
      }
    });
    ed.addEventListener("click", function (e) {
      var go = e.target.closest("[data-go]");
      if (go) {
        e.preventDefault(); var pos = findWbs(rab, go.getAttribute("data-go")); if (!pos) return;
        q = ""; var sc = rab[pos[0]]; if (open.indexOf(sc) < 0) open.push(sc); render();
        var tr = $$(".dc-sec", ed)[pos[0]].querySelectorAll(".dc-sub")[pos[1]].querySelectorAll("tr.dc-item")[pos[2]]; tr.classList.add("is-hl"); tr.scrollIntoView({ block: "center" }); return;
      }
      var b = e.target.closest("[data-act]"); if (!b) return; var act = b.getAttribute("data-act");
      if (act === "newdoc") { sv.flush(); return; }
      e.preventDefault();
      var L = loc(b);
      switch (act) {
        case "save": sv.save(true); break;
        case "reset": sv.reset(function () { load(); open = []; msg = ""; render(); }); break;
        case "tgl": var i = open.indexOf(L.sec); if (i >= 0) open.splice(i, 1); else open.push(L.sec); b.textContent = i >= 0 ? "▸" : "▾"; b.setAttribute("aria-expanded", i < 0); $(".dc-secbody", b.closest(".dc-sec")).hidden = i >= 0; break;
        case "openall": open = rab.slice(); render(); break;
        case "closeall": open = []; render(); break;
        case "secadd": {
          var nmv = $('[data-a="secname"]', ed).value.trim(); if (!nmv) { alert("Isi nama seksi."); return; }
          var ns = { no: roman(rab.length + 1), name: nmv.toUpperCase(), total: 0, subs: [{ no: "-", name: "", total: 0, items: [] }] }; rab.push(ns); open.push(ns); structural("Seksi " + ns.no + " ditambahkan."); break;
        }
        case "secdel": {
          var n = L.sec.subs.reduce(function (a, s) { return a + s.items.length; }, 0);
          if (!confirm("Hapus seksi " + L.sec.no + " — " + L.sec.name + " beserta " + n + " item (" + rp(L.sec.total) + ")?" + (n ? "\n\nKode WBS item itu tidak akan dipakai lagi; laporan lapangan yang merujuknya kehilangan acuan." : ""))) return;
          rab.splice(L.si, 1); structural("Seksi dihapus."); break;
        }
        case "secup": if (swap(rab, L.si, -1)) structural(); break;
        case "secdn": if (swap(rab, L.si, 1)) structural(); break;
        case "subadd": {
          var sn = $('[data-a="subname"]', b.closest(".dc-addsub")).value.trim(); if (!sn) { alert("Isi nama sub."); return; }
          var first = L.sec.subs[0];
          if (L.sec.subs.length === 1 && first.no === "-") { first.no = "A"; if (!first.name) first.name = L.sec.name; }
          L.sec.subs.push({ no: "?", name: sn.toUpperCase(), total: 0, items: [] }); structural("Sub ditambahkan."); break;
        }
        case "subdel": {
          if (!confirm("Hapus sub " + L.sub.no + " — " + L.sub.name + " beserta " + L.sub.items.length + " item (" + rp(L.sub.total) + ")?")) return;
          L.sec.subs.splice(L.bi, 1); if (!L.sec.subs.length) L.sec.subs.push({ no: "-", name: "", total: 0, items: [] }); structural("Sub dihapus."); break;
        }
        case "subup": if (swap(L.sec.subs, L.bi, -1)) structural(); break;
        case "subdn": if (swap(L.sec.subs, L.bi, 1)) structural(); break;
        case "itup": if (swap(L.sub.items, L.ii, -1)) { sv.mark(); render(); } break;
        case "itdn": if (swap(L.sub.items, L.ii, 1)) { sv.mark(); render(); } break;
        case "itdel": {
          var u = usageOf(L.it.wbs);
          if (!confirm("Hapus item " + L.it.wbs + " — " + nm(L.it) + " (" + rp(L.it.jml) + ")?" + (u ? "\n\nKode ini dipakai di " + u + " dokumen lapangan; dokumen itu kehilangan acuan." : ""))) return;
          L.sub.items.splice(L.ii, 1); msg = "Item " + L.it.wbs + " dihapus."; sv.mark(); render(); break;
        }
        case "itadd": {
          var row = b.closest("tr"), g = function (k) { return $('[data-a="' + k + '"]', row).value.trim(); };
          if (!g("name") || !g("unit")) { alert("Uraian dan satuan wajib diisi."); return; }
          var hs = g("hs") === "" ? 0 : num(g("hs")), code = g("ahsp");
          var it = { wbs: nextWbs(L.sec, L.sub, g("group")), name: g("name"), group: g("group") || "", spec: g("spec") || null, unit: g("unit"), vol: num(g("vol")), hsMaterial: 0, hsJasa: 0, hsRAP: hs, jmlRAP: 0, margin: 0, ahsp: code, hs: hs, jml: 0, bobot: 0, plan: [] };
          if (code && !ahsp[code]) { if (!confirm("Kode AHSP " + code + " belum ada di AHSP. Tetap dipakai?")) return; }
          if (code && ahsp[code] && !hs) fillHs(it, code);
          var pos = L.sub.items.length; if (it.group) { for (var k = L.sub.items.length - 1; k >= 0; k--) if (L.sub.items[k].group === it.group) { pos = k + 1; break; } }
          L.sub.items.splice(pos, 0, it); if (open.indexOf(L.sec) < 0) open.push(L.sec);
          msg = "Item " + it.wbs + " ditambahkan."; sv.mark(); render(); break;
        }
      }
    });
    root.addEventListener("click", function (e) { if (e.target.closest(".dc-docs [data-act]")) flushAll(); }, true);
    load(); if (rab.length === 1) open = [rab[0]]; render();
    return { route: function () {} };
  }

  /* =====================================================
     RAP — biaya pelaksanaan (RAPL) & margin
     ===================================================== */
  var ACU = {};
  function acuMap(ahsp, dhsp) { var m = {}; Object.keys(ahsp || {}).forEach(function (c) { if (!isEmptyA(ahsp[c])) m[c] = C.ahspPrice(ahsp[c], dhsp).subtotal; }); return m; }
  function rapStat(it) {
    var mar = (+it.jml || 0) - (+it.jmlRAP || 0), mp = it.jml ? mar / it.jml * 100 : 0;
    if (mar < 0) return ["bad", "Rugi"]; if (Math.abs(mar) < 0.5) return ["neutral", "Margin 0"]; if (mp < 10) return ["warn", "Tipis"]; return ["ok", "OK"];
  }
  function startRap(root, ed) {
    var rab, acu, q = "", fs = "", touched = false, chk = [];
    var sv = mk("rab", function () { C.recalcRab(rab); return rab; });
    function load() { rab = S.data("rab") || []; acu = acuMap(S.data("ahsp"), S.data("dhsp")); touched = false; chk = C.rabCheck ? C.rabCheck(rab) : []; }
    function agg(its) { var a = { rab: 0, rapl: 0 }; its.forEach(function (it) { a.rab += +it.jml || 0; a.rapl += +it.jmlRAP || 0; }); a.mar = a.rab - a.rapl; a.mp = a.rab ? a.mar / a.rab * 100 : 0; return a; }
    function aggCells(a) { return td(nf(a.rab), "num") + td("", "") + td("", "") + td("", "") + td("", "") + td(nf(a.rapl), "num") + td(nf(a.mar), "num") + td(a.rab ? nf(a.mp, 1) + "%" : "", "num") + td("", "") + td("", "") + td("", ""); }
    function render() {
      var ro = !canEdit(), h = '<div data-bar></div><div data-sum></div>';
      h += '<div class="dc-tools"><input type="search" class="dc-q dc-in" placeholder="Cari kode WBS, uraian, kode AHSP…" aria-label="Cari item" value="' + esc(q) + '"><select class="dc-in dc-f" aria-label="Saring status"><option value="">Semua status</option><option value="Rugi">Rugi</option><option value="Tipis">Tipis</option><option value="Margin 0">Margin 0</option><option value="OK">OK</option></select></div>';
      h += '<p class="muted small"><strong>Rahasia internal — tidak untuk klien.</strong> Isi HS material dan HS jasa RAPL per item; HS RAPL = material + jasa, Jumlah RAPL = Vol × HS RAPL, Margin = Jumlah RAB − Jumlah RAPL. Kolom acuan AHSP hanya pembanding netral (biaya langsung analisa, tanpa overhead), bukan biaya proyek.</p>';
      if (!rab.length) h += '<p class="fx-emptylist">RAB masih kosong; isi dulu di <a href="../rab/">RAB</a>.</p>';
      else {
        h += '<div class="dc-twrap"><table class="dc-table dc-rap"><thead><tr><th>Kode WBS</th><th>Uraian</th><th>Sat</th><th class="num">Vol</th><th class="num">HS RAB</th><th class="num">Jumlah RAB</th><th>AHSP</th><th class="num">HS material RAPL</th><th class="num">HS jasa RAPL</th><th class="num">HS RAPL</th><th class="num">Jumlah RAPL</th><th class="num">Margin (RAB−RAPL)</th><th class="num">Margin %</th><th class="num">Acuan AHSP (HS)</th><th class="num">RAPL vs acuan %</th><th>Status</th></tr></thead><tbody>';
        rab.forEach(function (s, si) {
          var its = []; s.subs.forEach(function (b) { b.items.forEach(function (it) { its.push(it); }); });
          h += '<tr class="dc-ag dc-ag-sec" data-as="' + si + '"><td class="ctr">' + esc(s.no) + "</td><td colspan=\"4\">" + esc(s.name) + "</td>" + aggCells(agg(its)) + "</tr>";
          s.subs.forEach(function (b, bi) {
            if (b.no !== "-") h += '<tr class="dc-ag" data-as="' + si + '" data-ab="' + bi + '"><td class="ctr">' + esc(b.no) + '</td><td colspan="4">' + esc(b.name) + "</td>" + aggCells(agg(b.items)) + "</tr>";
            b.items.forEach(function (it, ii) {
              h += '<tr class="dc-item" data-s="' + si + '" data-b="' + bi + '" data-i="' + ii + '" data-q="' + esc((it.wbs + " " + nm(it) + " " + (it.ahsp || "")).toLowerCase()) + '">' + td(esc(it.wbs), "dc-w") + td(esc(nm(it))) + td(esc(it.unit), "ctr") + td(nf(it.vol, 2), "num") + td(nf(it.hs), "num") + td(nf(it.jml), "num") +
                td(esc(it.ahsp || "—"), "ctr") + td(ro ? nf(it.hsMaterial) : '<input class="dc-in dc-n" type="number" step="any" min="0" data-f="hsMaterial" value="' + esc(it.hsMaterial || "") + '" aria-label="HS material RAPL">', "num") +
                td(ro ? nf(it.hsJasa) : '<input class="dc-in dc-n" type="number" step="any" min="0" data-f="hsJasa" value="' + esc(it.hsJasa || "") + '" aria-label="HS jasa RAPL">', "num") + td("", "num dc-c1") + td("", "num dc-c2") + td("", "num dc-c3") + td("", "num dc-c4") +
                td("", "num dc-c5") + td("", "num dc-c6") + td("", "ctr dc-c7") + "</tr>";
            });
          });
        });
        h += "</tbody></table></div>";
      }
      ed.innerHTML = h; sv.bind($("[data-bar]", ed)); $(".dc-f", ed) && ($(".dc-f", ed).value = fs); paint(); filter();
    }
    function paint() {
      if (touched || sv.dirty || S.isEdited("rab")) C.recalcRab(rab);
      var all = [];
      $$("tr.dc-item", ed).forEach(function (tr) {
        var it = rab[+tr.dataset.s].subs[+tr.dataset.b].items[+tr.dataset.i]; all.push(it);
        var mar = (+it.jml || 0) - (+it.jmlRAP || 0), mp = it.jml ? mar / it.jml * 100 : 0, st = rapStat(it), ac = acu[it.ahsp];
        $(".dc-c1", tr).textContent = nf(it.hsRAP); $(".dc-c2", tr).textContent = nf(it.jmlRAP); $(".dc-c3", tr).textContent = nf(mar); $(".dc-c4", tr).textContent = it.jml ? nf(mp, 1) + "%" : "";
        $(".dc-c5", tr).textContent = ac ? nf(ac) : "—"; $(".dc-c6", tr).textContent = ac && it.hsRAP ? nf((it.hsRAP - ac) / ac * 100, 1) + "%" : "—";
        $(".dc-c7", tr).innerHTML = badge(st[0], st[1]); tr.setAttribute("data-st", st[1]);
      });
      $$("tr.dc-ag", ed).forEach(function (tr) {
        var s = rab[+tr.dataset.as], its = []; if (tr.dataset.ab != null) its = s.subs[+tr.dataset.ab].items; else s.subs.forEach(function (b) { its = its.concat(b.items); });
        var a = agg(its), cs = tr.children; cs[2].textContent = nf(a.rab); cs[7].textContent = nf(a.rapl); cs[8].textContent = nf(a.mar); cs[9].textContent = a.rab ? nf(a.mp, 1) + "%" : "";
      });
      var a = agg(all), el = $("[data-sum]", ed), neg = all.filter(function (i) { return rapStat(i)[0] === "bad"; }).length;
      el.innerHTML = '<div class="dc-kpis"><div class="dc-kpi"><span>Σ Jumlah RAB</span><strong>' + rp(a.rab) + '</strong></div><div class="dc-kpi"><span>Σ Jumlah RAPL</span><strong>' + rp(a.rapl) + '</strong></div><div class="dc-kpi"><span>Margin kotor</span><strong>' + rp(a.mar) + '</strong></div><div class="dc-kpi"><span>Margin %</span><strong>' + (a.rab ? nf(a.mp, 2) + "%" : "—") + "</strong></div></div>" +
        (neg ? '<p>' + badge("bad", neg + " item rugi") + "</p>" : "") + (touched || sv.dirty || S.isEdited("rab") ? "" : warnHtml(chk)) + (canEdit() ? '<p><a class="btn btn--primary btn--sm" href="#RAP:new" data-act="newdoc">Buat dokumen RAP (persetujuan &amp; PDF)</a></p>' : "");
    }
    function filter() {
      var s = q.trim().toLowerCase();
      $$("tr.dc-item", ed).forEach(function (tr) { tr.hidden = !!((s && tr.getAttribute("data-q").indexOf(s) < 0) || (fs && tr.getAttribute("data-st") !== fs)); });
      $$("tr.dc-ag", ed).forEach(function (tr) { tr.hidden = !!(s || fs); });
    }
    ed.addEventListener("input", function (e) {
      var t = e.target;
      if (t.classList.contains("dc-q")) { q = t.value; filter(); return; }
      var f = t.getAttribute("data-f"); if (!f) return;
      var tr = t.closest("tr"), it = rab[+tr.dataset.s].subs[+tr.dataset.b].items[+tr.dataset.i];
      touched = true; it[f] = t.value === "" ? 0 : num(t.value);
      if (!(+it.hsMaterial || 0) && !(+it.hsJasa || 0)) it.hsRAP = 0;
      paint(); sv.mark();
    });
    ed.addEventListener("change", function (e) { if (e.target.classList.contains("dc-f")) { fs = e.target.value; filter(); } });
    ed.addEventListener("click", function (e) {
      var go = e.target.closest("[data-go]");
      if (go) {
        e.preventDefault(); var pos = findWbs(rab, go.getAttribute("data-go")); if (!pos) return;
        q = ""; fs = ""; var qi = $(".dc-q", ed), fi = $(".dc-f", ed); if (qi) qi.value = ""; if (fi) fi.value = ""; filter();
        var tr = $('tr.dc-item[data-s="' + pos[0] + '"][data-b="' + pos[1] + '"][data-i="' + pos[2] + '"]', ed); tr.classList.add("is-hl"); tr.scrollIntoView({ block: "center" }); return;
      }
      var b = e.target.closest("[data-act]"); if (!b) return; var act = b.getAttribute("data-act");
      if (act === "newdoc") { sv.flush(); return; }
      e.preventDefault();
      if (act === "save") sv.save(true); else if (act === "reset") sv.reset(function () { load(); render(); });
    });
    root.addEventListener("click", function (e) { if (e.target.closest(".dc-docs [data-act]")) flushAll(); }, true);
    load(); render();
    return { route: function () {} };
  }

  /* =====================================================
     SNAPSHOT + LAPORAN
     ===================================================== */
  function projArea() { var p = S.project() || {}; return p.area ? nf(p.area, 2) + " m²" : ""; }
  function snapRab() {
    var rab = S.data("rab") || []; if (S.isEdited("rab")) C.recalcRab(rab);
    return { at: S.now(), sections: rab.map(function (s) { return { no: s.no, name: s.name, total: s.total, subs: s.subs.map(function (b) { return { no: b.no, name: b.name, total: b.total,
      items: b.items.map(function (it) { return { wbs: it.wbs, name: nm(it), group: it.group || "", spec: it.spec || "", unit: it.unit, vol: it.vol, hs: it.hs, jml: it.jml, bobot: it.bobot, ahsp: it.ahsp || "" }; }) }; }) }; }), total: C.rabTotal(rab) };
  }
  function snapRap() {
    var rab = S.data("rab") || []; if (S.isEdited("rab")) C.recalcRab(rab); var acu = acuMap(S.data("ahsp"), S.data("dhsp"));
    return { at: S.now(), total: C.rabTotal(rab), sections: rab.map(function (s) { return { no: s.no, name: s.name, subs: s.subs.map(function (b) { return { no: b.no, name: b.name,
      items: b.items.map(function (it) { return { wbs: it.wbs, name: nm(it), group: it.group || "", unit: it.unit, vol: it.vol, hs: it.hs, jml: it.jml, ahsp: it.ahsp || "", hsMaterial: it.hsMaterial || 0, hsJasa: it.hsJasa || 0, hsRAP: it.hsRAP || 0, jmlRAP: it.jmlRAP || 0, margin: it.margin || 0, acu: acu[it.ahsp] || 0 }; }) }; }) }; }) };
  }
  function snapAhsp(cak, kode) {
    var A = S.data("ahsp") || {}, D = S.data("dhsp"), R = S.data("rab") || [], used = usedCount(R), cs = Object.keys(A);
    if (cak === "dipakai") cs = cs.filter(function (c) { return used[c]; });
    else if (cak === "terisi") cs = cs.filter(function (c) { return !isEmptyA(A[c]); });
    else if (cak === "terpilih") { var want = String(kode || "").split(/[\s,;]+/).filter(Boolean); cs = cs.filter(function (c) { return want.indexOf(c) >= 0; }); }
    cs.sort(function (a, b) { return codeKey(a) < codeKey(b) ? -1 : 1; });
    return { at: S.now(), basis: (D && D.basis) || "", items: cs.map(function (c) {
      var a = A[c], p = C.ahspPrice(a, D);
      return { code: c, name: a.name, unit: a.unit, ohPct: a.ohPct, kosong: isEmptyA(a), subtotal: p.subtotal, ohAmount: p.ohAmount, total: p.total,
        groups: GK.map(function (k) {
          var g = (a.groups || []).filter(function (x) { return C.dhspGroup(x.name) === k; })[0] || { name: GAHSP[k], rows: [] }, sum = 0;
          var rows = (g.rows || []).map(function (r) { var hit = C.dhspFind(r.code, r.name, k, D), pr = hit ? +hit.price || 0 : +r.price || 0, am = r2((+r.koef || 0) * pr); sum += am; return { code: r.code, name: r.name, unit: r.unit, koef: +r.koef || 0, price: pr, amount: am }; });
          return { name: g.name, rows: rows, sum: r2(sum) };
        }) };
    }) };
  }
  function snapDhsp(kel) {
    var D = S.data("dhsp") || {}, out = { at: S.now(), basis: D.basis || "", kel: kel };
    (kel === "semua" ? GK : [kel]).forEach(function (k) { out[k] = (D[k] || []).map(function (r) { return { code: r.code, name: r.name, unit: r.unit || "", price: +r.price || 0, note: r.note || "" }; }); });
    return out;
  }

  function tbl(heads, colnos, body, foot, cls) {
    return '<div class="rtable-wrap"><table class="rtable' + (cls ? " " + cls : "") + '"><thead><tr>' + heads.map(function (x) { return "<th>" + x + "</th>"; }).join("") + '</tr><tr class="colno">' + colnos.map(function (x) { return "<th>" + x + "</th>"; }).join("") + "</tr></thead><tbody>" + body + "</tbody>" + (foot ? "<tfoot>" + foot + "</tfoot>" : "") + "</table></div>";
  }
  function nos(n) { var a = []; for (var i = 1; i <= n; i++) a.push("[" + i + "]"); return a; }

  function rabReport(doc) {
    var s = doc.data.snapshot; if (!s || !s.sections || !s.sections.length) return '<p class="report__note">RAB kosong pada snapshot ini.</p>';
    var tot = s.total, rd = round10k(tot);
    var rek = s.sections.map(function (x) { return "<tr>" + td(esc(x.no), "ctr") + td(esc(x.name)) + td(nf(x.total), "num") + td(tot ? nf(x.total / tot * 100, 3) : "0", "num") + "</tr>"; }).join("");
    var h = "<h3>A. Rekapitulasi</h3>" + tbl(["No", "Uraian pekerjaan", "Jumlah (Rp)", "Bobot %"], ["[1]", "[2]", "[3]", "[4] = [3] ÷ Σ[3]"], rek,
      "<tr>" + td("TOTAL JUMLAH", "", ' colspan="2"') + td(nf(tot, 2), "num") + td("100,000", "num") + "</tr><tr>" + td("PEMBULATAN", "", ' colspan="2"') + td(nf(rd), "num") + td("") + "</tr><tr>" + td("Terbilang: <em>" + esc(cap(F.terbilang(rd))) + "</em>", "", ' colspan="4"') + "</tr>");
    if (doc.data.mode === "lengkap") {
      var rows = "", bl = function (n) { var o = ""; for (var k = 0; k < n; k++) o += td(""); return o; };
      s.sections.forEach(function (sec) {
        var single = sec.subs.length === 1 && sec.subs[0].no === "-";
        rows += '<tr class="sec">' + td(esc(sec.no), "ctr") + td(esc(sec.name)) + bl(4) + td(nf(sec.total), "num") + td(tot ? nf(sec.total / tot * 100, 3) : "", "num") + td("") + "</tr>";
        sec.subs.forEach(function (sub) {
          var named = sub.no !== "-", g = null;
          if (named) rows += '<tr class="sub">' + td(esc(sub.no), "ctr") + td(esc(sub.name)) + bl(7) + "</tr>";
          sub.items.forEach(function (it) {
            if ((it.group || "") !== g) { g = it.group || ""; if (g) rows += '<tr class="sub">' + td("") + td(esc(g), "ind1") + bl(7) + "</tr>"; }
            rows += "<tr>" + td(esc(it.wbs), "ctr") + td(esc(it.name), g ? "ind2" : "ind1") + td(esc(it.spec)) + td(esc(it.unit), "ctr") + td(nf(it.vol, 2), "num") + td(nf(it.hs), "num") + td(nf(it.jml), "num") + td(nf(it.bobot, 3), "num") + td(esc(it.ahsp), "ctr") + "</tr>";
          });
          if (named) rows += '<tr class="subtot">' + td("Sub Jumlah " + esc(sec.no) + "." + esc(sub.no), "", ' colspan="6"') + td(nf(sub.total), "num") + td(tot ? nf(sub.total / tot * 100, 3) : "", "num") + td("") + "</tr>";
        });
        rows += '<tr class="subtot">' + td((single ? "Sub Jumlah " : "Jumlah ") + esc(sec.no) + ".", "", ' colspan="6"') + td(nf(sec.total), "num") + td(tot ? nf(sec.total / tot * 100, 3) : "", "num") + td("") + "</tr>";
      });
      h += '<h3 class="pb-before">B. Rincian bill of quantity</h3>' + tbl(["Kode WBS", "Uraian pekerjaan", "Spesifikasi teknis", "Sat", "Vol", "Harga satuan (Rp)", "Jumlah harga (Rp)", "Bobot %", "Kode AHSP"], ["[1]", "[2]", "[3]", "[4]", "[5]", "[6]", "[7] = [5]×[6]", "[8] = [7]÷Σ[7]", "[9]"], rows,
        "<tr>" + td("TOTAL JUMLAH", "", ' colspan="6"') + td(nf(tot, 2), "num") + td("100,000", "num") + td("") + "</tr><tr>" + td("PEMBULATAN", "", ' colspan="6"') + td(nf(rd), "num") + td("", "", ' colspan="2"') + "</tr><tr>" + td("Terbilang: <em>" + esc(cap(F.terbilang(rd))) + "</em>", "", ' colspan="9"') + "</tr>", "rtable--wide");
      h += '<p class="report__note">Harga satuan = HS RAB. Rincian biaya pelaksanaan (RAPL) dan margin tidak ditampilkan (dokumen internal RAP).</p>';
    }
    if (doc.data.catatan) h += '<p class="report__note"><strong>Catatan:</strong> ' + esc(doc.data.catatan).replace(/\n/g, "<br>") + "</p>";
    return h;
  }
  function rapReport(doc) {
    var s = doc.data.snapshot; if (!s || !s.sections || !s.sections.length) return '<p class="report__note">RAB kosong pada snapshot ini.</p>';
    var rows = "", all = [];
    function ag(its) { var a = { rab: 0, rapl: 0 }; its.forEach(function (i) { a.rab += i.jml; a.rapl += i.jmlRAP; }); a.mar = a.rab - a.rapl; return a; }
    function ac(a, lab, cls, cs) { return "<tr" + (cls ? ' class="' + cls + '"' : "") + ">" + lab + td(nf(a.rab), "num") + td("") + td("") + td("") + td("") + td(nf(a.rapl), "num") + td(nf(a.mar), "num") + td(a.rab ? nf(a.mar / a.rab * 100, 1) + "%" : "", "num") + td("") + td("") + td("") + "</tr>"; }
    s.sections.forEach(function (sec) {
      var its = []; sec.subs.forEach(function (b) { its = its.concat(b.items); }); all = all.concat(its);
      rows += ac(ag(its), td(esc(sec.no), "ctr") + td(esc(sec.name), "", ' colspan="4"'), "sec");
      sec.subs.forEach(function (sub) {
        if (sub.no !== "-") rows += ac(ag(sub.items), td(esc(sub.no), "ctr") + td(esc(sub.name), "", ' colspan="4"'), "sub");
        sub.items.forEach(function (it) {
          var mar = it.jml - it.jmlRAP, mp = it.jml ? mar / it.jml * 100 : 0, st = rapStat({ jml: it.jml, jmlRAP: it.jmlRAP });
          rows += "<tr>" + td(esc(it.wbs), "ctr") + td(esc(it.name), "ind1") + td(esc(it.unit), "ctr") + td(nf(it.vol, 2), "num") + td(nf(it.hs), "num") + td(nf(it.jml), "num") + td(esc(it.ahsp || "—"), "ctr") +
            td(nf(it.hsMaterial), "num") + td(nf(it.hsJasa), "num") + td(nf(it.hsRAP), "num") + td(nf(it.jmlRAP), "num") + td(nf(mar), "num") + td(it.jml ? nf(mp, 1) + "%" : "", "num") + td(it.acu ? nf(it.acu) : "—", "num") + td(it.acu && it.hsRAP ? nf((it.hsRAP - it.acu) / it.acu * 100, 1) + "%" : "—", "num") + td(esc(st[1]), "ctr") + "</tr>";
        });
      });
    });
    var t = ag(all);
    var foot = "<tr>" + td("TOTAL", "", ' colspan="5"') + td(nf(t.rab, 2), "num") + td("", "", ' colspan="4"') + td(nf(t.rapl, 2), "num") + td(nf(t.mar, 2), "num") + td(t.rab ? nf(t.mar / t.rab * 100, 2) + "%" : "", "num") + td("", "", ' colspan="3"') + "</tr>";
    var no = ["[1]", "[2]", "[3]", "[4]", "[5]", "[6]", "[7]", "[8]", "[9]", "[10] = [8]+[9]", "[11] = [4]×[10]", "[12] = [6]−[11]", "[13] = [12]÷[6]", "[14]", "[15] = ([10]−[14])÷[14]", "[16]"];
    return '<p class="report__note"><strong>RAHASIA INTERNAL — tidak untuk klien.</strong></p>' + tbl(["Kode WBS", "Uraian", "Sat", "Vol", "HS RAB (Rp)", "Jumlah RAB (Rp)", "Kode AHSP", "HS material RAPL", "HS jasa RAPL", "HS RAPL", "Jumlah RAPL (Rp)", "Margin (RAB−RAPL)", "Margin %", "Acuan AHSP (HS biaya langsung)", "RAPL vs acuan %", "Status"], no, rows, foot, "rtable--w15") +
      '<p class="report__note">Acuan AHSP = biaya langsung analisa (tenaga + bahan + peralatan, tanpa biaya umum &amp; keuntungan) dengan harga DHSP saat snapshot; hanya pembanding netral. Status: Rugi bila margin &lt; 0; Margin 0 bila RAPL sama dengan RAB; Tipis bila margin &lt; 10%.</p>' +
      (doc.data.catatan ? '<p class="report__note"><strong>Catatan:</strong> ' + esc(doc.data.catatan).replace(/\n/g, "<br>") + "</p>" : "");
  }
  function ahspReport(doc) {
    var s = doc.data.snapshot; if (!s || !s.items || !s.items.length) return '<p class="report__note">Tidak ada analisa pada snapshot ini.</p>';
    var h = s.basis ? '<p class="report__note">Dasar harga: ' + esc(s.basis) + "</p>" : "";
    s.items.forEach(function (a) {
      h += '<div class="dc-blk"><h3>' + esc(a.code) + " — " + esc(a.name) + '</h3><p class="report__note">Satuan: <strong>' + esc(a.unit || "") + "</strong>" + (a.kosong ? ' <span class="badge badge--warn">Belum berisi koefisien</span>' : "") + "</p>";
      var rows = "";
      a.groups.forEach(function (g, gi) {
        rows += '<tr class="sec">' + td(letter(gi), "ctr") + td(esc(g.name), "", ' colspan="6"') + "</tr>";
        g.rows.forEach(function (r, ri) { rows += "<tr>" + td(ri + 1, "ctr") + td(esc(r.name)) + td(esc(r.code), "ctr") + td(esc(r.unit), "ctr") + td(nf(r.koef, 4), "num") + td(nf(r.price, 2), "num") + td(nf(r.amount, 2), "num") + "</tr>"; });
        rows += '<tr class="subtot">' + td("JUMLAH HARGA " + esc(g.name), "", ' colspan="6"') + td(nf(g.sum, 2), "num") + "</tr>";
      });
      h += tbl(["No", "Uraian", "Kode", "Sat", "Koefisien", "Harga satuan (Rp)", "Jumlah (Rp)"], ["[1]", "[2]", "[3]", "[4]", "[5]", "[6]", "[7] = [5]×[6]"], rows,
        "<tr>" + td("D. JUMLAH (A+B+C)", "", ' colspan="6"') + td(nf(a.subtotal, 2), "num") + "</tr><tr>" + td("E. BIAYA UMUM &amp; KEUNTUNGAN (" + nf(a.ohPct, 2) + "%)", "", ' colspan="6"') + td(nf(a.ohAmount, 2), "num") + "</tr><tr>" + td("F. HARGA SATUAN PEKERJAAN (D+E)", "", ' colspan="6"') + td(nf(a.total, 2), "num") + "</tr>") + "</div>";
    });
    return h + '<p class="report__note">Kolom [3] mengacu ke DHSP (upah, bahan, sewa alat). Harga satuan komponen = DHSP saat snapshot.</p>' + (doc.data.catatan ? '<p class="report__note"><strong>Catatan:</strong> ' + esc(doc.data.catatan).replace(/\n/g, "<br>") + "</p>" : "");
  }
  function dhspReport(doc) {
    var s = doc.data.snapshot, h = "", ks = s ? (doc.data.kelompok === "semua" ? GK : [doc.data.kelompok]) : [];
    if (!s) return '<p class="report__note">Snapshot kosong.</p>';
    if (s.basis) h += '<p class="report__note">Dasar harga: ' + esc(s.basis) + "</p>";
    ks.forEach(function (k, i) {
      var rows = (s[k] || []).map(function (r, j) { return "<tr>" + td(j + 1, "ctr") + td(esc(r.code), "ctr") + td(esc(r.name)) + td(esc(r.unit), "ctr") + td(nf(r.price, 2), "num") + td(esc(r.note)) + "</tr>"; }).join("");
      h += '<h3' + (i ? ' class="pb-before"' : "") + ">" + letter(i) + ". " + esc(GNAME[k].toUpperCase()) + "</h3>" + ((s[k] || []).length ? tbl(["No", "Kode", "Uraian", "Sat", "Harga satuan (Rp)", "Catatan"], nos(6), rows) : '<p class="report__note">Tidak ada baris.</p>');
    });
    return h + (doc.data.catatan ? '<p class="report__note"><strong>Catatan:</strong> ' + esc(doc.data.catatan).replace(/\n/g, "<br>") + "</p>" : "");
  }

  /* =====================================================
     Skema dokumen (DAForms)
     ===================================================== */
  var SIGN = [["Dibuat oleh", "Team Leader"], ["Diperiksa oleh", "Team Leader / Head"], ["Disetujui oleh", "Head / CEO"]];
  function canRebuild(d) { return d.status === "draf" || d.status === "dikembalikan"; }
  function same(a, b) { return Math.abs((+a || 0) - (+b || 0)) < 0.005; }
  function common(type, title, snapFn, extra) {
    var sc = {
      type: type, title: title, no: type + "-{S}-{nn}", scope: "project", workflow: true, create: "Team Leader", approve: { check: "Team Leader", approve: "Head" }, titleField: false, sign: SIGN,
      fields: [{ key: "date", label: "Tanggal", type: "date", default: function () { return S.today(); } }],
      init: function (d) { d.data.date = d.data.date || S.today(); extra.take(d); },
      validate: function (d) { if (canRebuild(d)) { extra.take(d); S.docs.save(d); } return extra.valid(d); },
      actions: [{ label: "Perbarui snapshot dari data terkini", show: function (d) { return canRebuild(d); }, run: function (d, c, mount) { extra.take(d); S.docs.save(d); mount.edit(d); } }]
    };
    return sc;
  }
  function addFields(sc, list) { sc.fields = sc.fields.concat(list); return sc; }
  var noteField = { key: "catatan", label: "Catatan (tercetak)", type: "textarea", help: "Opsional; muncul di bawah tabel laporan." };

  (function define() {
    var sc;
    sc = common("RAB", "RAB", snapRab, { take: function (d) { d.data.snapshot = snapRab(); d.data.total = d.data.snapshot.total; }, valid: function (d) { return d.data.snapshot && d.data.snapshot.sections.length ? [] : ["RAB masih kosong — isi dulu di halaman RAB"]; } });
    sc.page = "perencanaan/rab/"; sc.reportTitle = "RENCANA ANGGARAN BIAYA (BILL OF QUANTITY)"; sc.newLabel = "Buat dokumen RAB"; 
    sc.intro = "Dokumen RAB menyimpan snapshot data RAB saat dibuat/diajukan, untuk diperiksa, disetujui, dan diunduh sebagai PDF.";
    sc.orientation = function (d) { return d.data.mode === "lengkap" ? "landscape" : "portrait"; };
    sc.list = [{ label: "Tanggal", get: function (d) { return F.dateShort(d.data.date); } }, { label: "Cetak", get: function (d) { return d.data.mode === "lengkap" ? "RAB lengkap (mendatar)" : "Rekap (tegak)"; } }, { label: "Total (Rp)", num: true, get: function (d) { return nf(d.data.total, 2); } }];
    sc.summary = function (d) { return "Total Rp " + nf(d.data.total, 2); };
    sc.meta = function (d) { var t = d.data.total || 0; return [["NILAI RAB", "Rp " + nf(round10k(t)) + " (dibulatkan)"], ["LUAS", projArea()]]; };
    addFields(sc, [{ key: "mode", label: "Bentuk cetak", type: "select", default: "rekap", options: [{ value: "rekap", label: "Rekap (A4 tegak)" }, { value: "lengkap", label: "RAB lengkap (A4 mendatar)" }], help: "Rekap = ringkasan per seksi. Lengkap = rincian seluruh item (mendatar)." },
      { key: "total", label: "Total RAB pada snapshot", type: "computed", format: "money", calc: function (d) { return d.data.snapshot ? d.data.snapshot.total : 0; } },
      { key: "nItem", label: "Jumlah item", type: "computed", format: "number", calc: function (d) { var n = 0; ((d.data.snapshot || {}).sections || []).forEach(function (s) { s.subs.forEach(function (b) { n += b.items.length; }); }); return n; } },
      { key: "diambil", label: "Snapshot diambil", type: "computed", calc: function (d) { return d.data.snapshot ? F.time(d.data.snapshot.at) : ""; } },
      { key: "sinkron", label: "Dibanding RAB saat ini", type: "computed", calc: function (d) { return d.data.snapshot ? (same(d.data.snapshot.total, C.rabTotal()) ? "Sama dengan data RAB sekarang" : "Data RAB sekarang berbeda (Rp " + nf(C.rabTotal(), 2) + ")") : ""; } }, noteField]);
    sc.report = rabReport; FM.define(sc);

    sc = common("RAP", "RAP", snapRap, { take: function (d) { d.data.snapshot = snapRap(); var a = 0; d.data.snapshot.sections.forEach(function (s) { s.subs.forEach(function (b) { b.items.forEach(function (i) { a += i.jml - i.jmlRAP; }); }); }); d.data.margin = r2(a); d.data.total = d.data.snapshot.total; }, valid: function (d) { return d.data.snapshot && d.data.snapshot.sections.length ? [] : ["RAB masih kosong"]; } });
    sc.page = "perencanaan/rap/"; sc.reportTitle = "RENCANA ANGGARAN PELAKSANAAN (INTERNAL)";  sc.orientation = "landscape"; sc.newLabel = "Buat dokumen RAP";
    sc.intro = "Dokumen RAP internal (rahasia, tidak untuk klien): snapshot RAB, RAPL, dan margin.";
    sc.list = [{ label: "Tanggal", get: function (d) { return F.dateShort(d.data.date); } }, { label: "Total RAB (Rp)", num: true, get: function (d) { return nf(d.data.total, 2); } }, { label: "Margin (Rp)", num: true, get: function (d) { return nf(d.data.margin, 2); } }];
    sc.summary = function (d) { return "Margin Rp " + nf(d.data.margin, 2); };
    sc.meta = function (d) { return [["NILAI RAB", "Rp " + nf(d.data.total || 0, 2)], ["MARGIN KOTOR", "Rp " + nf(d.data.margin || 0, 2)], ["SIFAT", "Rahasia internal"]]; };
    sc.sign = [["Dibuat oleh", "Team Leader"], ["Diperiksa oleh", "Head Finance"], ["Disetujui oleh", "Head / CEO"]];
    addFields(sc, [{ key: "total", label: "Total RAB", type: "computed", format: "money", calc: function (d) { return d.data.snapshot ? d.data.snapshot.total : 0; } },
      { key: "margin", label: "Margin kotor (RAB − RAPL)", type: "computed", format: "money", calc: function (d) { var a = 0; ((d.data.snapshot || {}).sections || []).forEach(function (s) { s.subs.forEach(function (b) { b.items.forEach(function (i) { a += i.jml - i.jmlRAP; }); }); }); return r2(a); } },
      { key: "diambil", label: "Snapshot diambil", type: "computed", calc: function (d) { return d.data.snapshot ? F.time(d.data.snapshot.at) : ""; } }, noteField]);
    sc.report = rapReport; FM.define(sc);

    sc = common("AHSP", "AHSP", snapAhsp, { take: function (d) { d.data.snapshot = snapAhsp(d.data.cakupan || "dipakai", d.data.kode); d.data.total = d.data.snapshot.items.length; }, valid: function (d) { return d.data.snapshot && d.data.snapshot.items.length ? [] : ["Tidak ada analisa yang dipilih"]; } });
    sc.page = "perencanaan/ahsp/"; sc.reportTitle = "ANALISA HARGA SATUAN PEKERJAAN";  sc.orientation = "portrait"; sc.newLabel = "Buat dokumen AHSP";
    sc.intro = "Dokumen AHSP: snapshot analisa terpilih (atau semua yang dipakai RAB) dengan harga DHSP saat dibuat.";
    sc.list = [{ label: "Tanggal", get: function (d) { return F.dateShort(d.data.date); } }, { label: "Cakupan", get: function (d) { return { dipakai: "Dipakai RAB", terisi: "Semua terisi", semua: "Semua analisa", terpilih: "Terpilih" }[d.data.cakupan] || ""; } }, { label: "Jumlah analisa", num: true, get: function (d) { return nf(d.data.total); } }];
    sc.summary = function (d) { return nf(d.data.total) + " analisa"; };
    sc.meta = function (d) { return [["JUMLAH ANALISA", String(d.data.total || 0)]]; };
    sc.onChange = function (d, path) { if (path === "cakupan" || path === "kode") { d.data.snapshot = snapAhsp(d.data.cakupan, d.data.kode); d.data.total = d.data.snapshot.items.length; } };
    addFields(sc, [{ key: "cakupan", label: "Analisa yang dicetak", type: "select", default: "dipakai", options: [{ value: "dipakai", label: "Semua yang dipakai RAB" }, { value: "terisi", label: "Semua analisa terisi" }, { value: "semua", label: "Semua analisa (termasuk kosong)" }, { value: "terpilih", label: "Kode terpilih saja" }] },
      { key: "kode", label: "Kode terpilih", type: "text", placeholder: "mis. 2.3.1, 2.1.1", help: "Pisahkan dengan koma; satu atau beberapa analisa. Dicentang juga bisa dari daftar di halaman AHSP.", show: function (d) { return d.data.cakupan === "terpilih"; } },
      { key: "jumlah", label: "Jumlah analisa pada snapshot", type: "computed", format: "number", calc: function (d) { return d.data.snapshot ? d.data.snapshot.items.length : 0; } },
      { key: "diambil", label: "Snapshot diambil", type: "computed", calc: function (d) { return d.data.snapshot ? F.time(d.data.snapshot.at) : ""; } }, noteField]);
    sc.report = ahspReport; FM.define(sc);

    sc = common("DHSP", "DHSP", snapDhsp, { take: function (d) { d.data.kelompok = d.data.kelompok || DH.tab; d.data.snapshot = snapDhsp(d.data.kelompok); var n = 0; GK.forEach(function (k) { n += (d.data.snapshot[k] || []).length; }); d.data.total = n; }, valid: function (d) { return d.data.total ? [] : ["Kelompok yang dipilih belum berisi baris DHSP"]; } });
    sc.page = "perencanaan/dhsp/"; sc.reportTitle = "DAFTAR HARGA SATUAN DASAR";  sc.orientation = "portrait"; sc.newLabel = "Buat dokumen DHSP";
    sc.intro = "Dokumen DHSP: snapshot harga dasar per kelompok (upah, bahan, sewa alat) saat dibuat.";
    sc.list = [{ label: "Tanggal", get: function (d) { return F.dateShort(d.data.date); } }, { label: "Kelompok", get: function (d) { return d.data.kelompok === "semua" ? "Semua kelompok" : GNAME[d.data.kelompok] || ""; } }, { label: "Jumlah baris", num: true, get: function (d) { return nf(d.data.total); } }];
    sc.summary = function (d) { return nf(d.data.total) + " baris"; };
    sc.meta = function (d) { return [["KELOMPOK", d.data.kelompok === "semua" ? "Upah, Bahan, Sewa alat" : GNAME[d.data.kelompok] || ""], ["JUMLAH BARIS", String(d.data.total || 0)]]; };
    sc.onChange = function (d, path) { if (path === "kelompok") { d.data.snapshot = snapDhsp(d.data.kelompok); var n = 0; GK.forEach(function (k) { n += (d.data.snapshot[k] || []).length; }); d.data.total = n; } };
    addFields(sc, [{ key: "kelompok", label: "Kelompok yang dicetak", type: "select", default: function () { return DH.tab; }, options: [{ value: "upah", label: "Upah" }, { value: "bahan", label: "Bahan" }, { value: "sewa", label: "Sewa alat" }, { value: "semua", label: "Semua kelompok" }] },
      { key: "jumlah", label: "Jumlah baris pada snapshot", type: "computed", format: "number", calc: function (d) { var n = 0; GK.forEach(function (k) { n += ((d.data.snapshot || {})[k] || []).length; }); return n; } },
      { key: "diambil", label: "Snapshot diambil", type: "computed", calc: function (d) { return d.data.snapshot ? F.time(d.data.snapshot.at) : ""; } }, noteField]);
    sc.report = dhspReport; FM.define(sc);
  })();

  /* ---------------- inisialisasi halaman ---------------- */
  var started = false;
  function init() {
    var root = $("[data-d3]"); if (!root || started) return; started = true;
    var key = root.getAttribute("data-d3"), ed = $('[data-dc="editor"]', root);
    var mod = { rab: startRab, rap: startRap, dhsp: startDhsp, ahsp: startAhsp }[key](root, ed);
    function route() {
      var isDoc = DOCS.test(decodeURIComponent(location.hash)); root.classList.toggle("dc-editing", isDoc);
      if (!isDoc && mod && mod.route) mod.route();
      if (isDoc) flushAll();
    }
    window.addEventListener("hashchange", route); route();
  }
  document.addEventListener("DOMContentLoaded", function () { S.ready().then(init); });
  if (document.readyState !== "loading") S.ready().then(init);
})();
