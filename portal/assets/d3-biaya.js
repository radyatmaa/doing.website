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
  var GNAME = { upah: "Jasa (tenaga)", bahan: "Bahan", sewa: "Sewa alat" };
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

  /* ---------------- dialog (DAUI) ---------------- */
  function ask(msg, o) { return window.DAUI && DAUI.confirm ? Promise.resolve(DAUI.confirm(msg, o || {})) : Promise.resolve(false); }
  function conf(msg, o, fn) { ask(msg, o).then(function (ok) { if (ok) fn(); }); }
  function tell(msg, o) { if (window.DAUI && DAUI.alert) return Promise.resolve(DAUI.alert(msg, o || {})); toast(msg, "info"); return Promise.resolve(); }
  function toast(msg, k) { if (window.DAUI && DAUI.toast) DAUI.toast(msg, k || "info"); }

  /* ---------------- set AHSP + utilitas bersama ---------------- */
  var SETS = ["PUPR", "DOING", "PROYEK"];
  /* tab halaman AHSP: lima slot, dikelompokkan Untuk RAB / Untuk RAP. SETS (tiga set lama) tetap dipakai DHSP & dokumen rekap. */
  var ASETS = ["PUPR", "DKI", "RABSENDIRI", "DOING", "PROYEK"];
  var AGROUP = [{ t: "Untuk RAB", k: ["PUPR", "DKI", "RABSENDIRI"] }, { t: "Untuk RAP (pelaksanaan)", k: ["DOING", "PROYEK"] }];
  var RABSET = { PUPR: 1, DKI: 1, RABSENDIRI: 1, PROYEK: 1 }, RAPSET = { DOING: 1, PROYEK: 1 };
  var SETTAB = { PUPR: "AHSP PUPR", DKI: "AHSP Pemprov DKI", RABSENDIRI: "AHSP sendiri (RAB)", DOING: "AHSP Pelaksanaan DA", PROYEK: "AHSP Pelaksanaan analisis sendiri" };
  var SETLONG = SETTAB;
  var AH = { set: "PUPR" };
  function ahspSets(proj) { return { PUPR: S.ahsp("PUPR", proj) || {}, DKI: S.ahsp("DKI", proj) || {}, RABSENDIRI: S.ahsp("RABSENDIRI", proj) || {}, DOING: S.ahsp("DOING", proj) || {}, PROYEK: S.ahsp("PROYEK", proj) || {} }; }
  function setRab(it) { return it.ahspSet === "PROYEK" ? "PROYEK" : "PUPR"; }
  function setRap(it) { return it.ahspRapSet === "PROYEK" ? "PROYEK" : "DOING"; }
  function rapCode(it) { return it.ahspRap || it.ahsp || ""; }
  function usageMap(set, rab) {
    var m = {};
    allItems(rab).forEach(function (it) {
      if (it.ahsp && setRab(it) === set) (m[it.ahsp] = m[it.ahsp] || { rab: 0, rap: 0 }).rab++;
      if (rapCode(it) && setRap(it) === set) (m[rapCode(it)] = m[rapCode(it)] || { rab: 0, rap: 0 }).rap++;
    });
    return m;
  }
  function groupSums(a, H) {
    var o = { upah: 0, bahan: 0, sewa: 0 };
    if (!a) return o;
    (a.groups || []).forEach(function (g) {
      var k = C.dhspGroup(g.name);
      (g.rows || []).forEach(function (r) {
        var hit = C.dhspFind(r.code, r.name, k, H);
        var p = hit ? +hit.price || 0 : +r.price || 0;
        var v = (+r.koef || 0) * p;
        if (isFinite(v)) o[k] += v;
      });
    });
    return o;
  }
  /* AHSP doing → HS RAPL: material = bahan; jasa = tenaga + peralatan; overhead (bila ada) dibagi sebanding */
  function rapSplit(a, H) {
    var g = groupSums(a, H), oh = +a.ohPct || 0, f = isFinite(oh) ? 1 + oh / 100 : 1;
    var mat = g.bahan * f, jasa = (g.upah + g.sewa) * f;
    return {
      hsMaterial: isFinite(mat) ? Math.round(mat) : NaN,
      hsJasa: isFinite(jasa) ? Math.round(jasa) : NaN
    };
  }

  /* ---------------- penyimpan otomatis + bilah status ---------------- */
  function Saver(key, get, opt) {
    this.key = key;
    this.get = get;
    this.o = opt || {};
    this.projectCode = (this.o && this.o.projectCode) || S.current() || "";
    this.t = null;
    this.dirty = false;
    this.msg = "";
    this.el = null;
  }
  Saver.prototype.edited = function () { return this.o.edited ? this.o.edited(this.projectCode) : S.isEdited(this.key, this.projectCode); };
  Saver.prototype.bind = function (el) { this.el = el; this.paint(); };
  Saver.prototype.paint = function () {
    if (!this.el) return;
    var ed = this.edited(), canReset = this.o.canReset ? this.o.canReset(this.projectCode) : S.hasBase(this.projectCode);
    this.el.innerHTML = '<div class="dc-bar"><span class="badge badge--' + (ed ? "info" : "neutral") + '">' + (ed ? "Disunting di web" : (this.o.baseLabel || (S.hasBase(this.projectCode) ? "Sesuai data Excel" : "Belum ada data tersimpan"))) + "</span>" +
      '<span class="dc-saved" aria-live="polite">' + esc(this.msg) + '</span><span class="dc-spacer"></span>' +
      (canEdit() ? '<button type="button" class="btn btn--sm" data-act="save">Simpan</button>' : '<span class="muted small">Hanya baca untuk peran Anda</span>') +
      (isHead() && canReset && ed ? '<button type="button" class="btn btn--sm btn--danger" data-act="reset">' + (this.o.resetLabel || "Kembalikan ke data Excel") + "</button>" : "") + "</div>";
  };
  Saver.prototype.mark = function () {
    var me = this; this.dirty = true; this.msg = "Menyimpan…"; this.paintMsg();
    clearTimeout(this.t); this.t = setTimeout(function () { me.save(); }, 700);
  };
  Saver.prototype.paintMsg = function () { var e = this.el && this.el.querySelector(".dc-saved"); if (e) e.textContent = this.msg; };
  Saver.prototype.save = function (manual) {
    clearTimeout(this.t);
    if (!this.dirty && !manual) return true;
    var v = this.get(), ok = this.o.set ? this.o.set(v, this.projectCode) : S.setData(this.key, v, this.projectCode);
    this.dirty = false;
    this.msg = ok ? "Tersimpan " + tm() : "Gagal menyimpan — penyimpanan browser penuh";
    if (!ok) tell("Gagal menyimpan: penyimpanan browser penuh.", { title: "Penyimpanan penuh" });
    this.paint(); return ok;
  };
  Saver.prototype.flush = function () { if (this.dirty) this.save(); };
  Saver.prototype.reset = function (after) {
    var me = this;
    if (!isHead()) return;
    conf("Kembalikan " + (this.o.noun || this.key.toUpperCase()) + " ke " + (this.o.resetTo || "data Excel") + "? Semua suntingan di web untuk bagian ini akan hilang.", { title: "Kembalikan ke bawaan", okLabel: "Kembalikan", danger: true }, function () {
      clearTimeout(me.t); me.dirty = false; if (me.o.reset) me.o.reset(me.projectCode); else S.resetData(me.key, me.projectCode); me.msg = "Dikembalikan " + tm(); after();
    });
  };
  var SAVERS = [];
  function flushAll() { SAVERS.forEach(function (s) { s.flush(); }); }
  window.addEventListener("beforeunload", flushAll);
  window.addEventListener("da:before-project-switch", flushAll);
  function mk(key, get, opt) { var s = new Saver(key, get, opt); SAVERS.push(s); return s; }
  function onUndo(fn) {
    function h(e) { if (e && e.undo) fn(); }
    S.on("data", h); S.on("lib", h);
  }

  /* =====================================================
     Bahan, Jasa & Sewa (halaman harga/) — satu pustaka harga untuk SEMUA set AHSP
     ===================================================== */
  var DH = { tab: "bahan" };
  var TABS = ["bahan", "upah", "sewa"];
  function startHarga(root, ed) {
    var dh, SA, q = "", pg = 0, PAGE = 50, hl = "", msg = "";
    var sv = mk("harga", function () { return dh; }, { edited: function () { return S.libEdited("harga"); }, baseLabel: "Sesuai pustaka bawaan", canReset: function () { return true; }, resetLabel: "Kembalikan ke bawaan", resetTo: "harga bawaan", noun: "harga Bahan, Jasa & Sewa", reset: function () { S.resetLib("harga"); } });
    function load() {
      dh = S.harga(); GK.forEach(function (k) { dh[k] = dh[k] || []; }); dh.upah = dh.jasa = dh.upah || dh.jasa || []; dh.basis = dh.basis || ""; SA = ahspSets();
    }
    function useMap() {
      var m = {};
      SETS.forEach(function (st) { Object.keys(SA[st]).forEach(function (c) { (SA[st][c].groups || []).forEach(function (g) { var k = C.dhspGroup(g.name) + "|"; (g.rows || []).forEach(function (r) { var e = m[k + r.code] = m[k + r.code] || { n: 0 }; e.n++; e[st] = (e[st] || 0) + 1; }); }); }); });
      return m;
    }
    function useTxt(e) { return e ? SETS.filter(function (s) { return e[s]; }).map(function (s) { return { PUPR: "PUPR", DOING: "Doing", PROYEK: "Sendiri" }[s] + " " + e[s]; }).join(" · ") : ""; }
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
        (ro ? '<p>' + esc(dh.basis || "—") + "</p>" : '<input id="dh-basis" class="dc-in" data-bf="basis" value="' + esc(dh.basis) + '" placeholder="mis. SE Bina Konstruksi … Kab. …">') +
        '<p class="muted small">Satu daftar harga ini dipakai oleh semua set AHSP (PUPR, RAP V1 doing, dan Analisa sendiri). Mengubah harga langsung mengubah HSP di ketiganya.</p></div>';
      h += '<div class="dc-tabs" role="tablist">' + TABS.map(function (k) {
        return '<button type="button" role="tab" data-act="tab" data-k="' + k + '" aria-selected="' + (DH.tab === k) + '">' + GNAME[k] + " (" + nf(dh[k].length) + ")</button>";
      }).join("") + "</div>";
      h += '<div class="dc-tools"><input type="search" class="dc-in dc-q" placeholder="Cari kode, uraian, satuan…" aria-label="Cari di ' + GNAME[DH.tab] + '" value="' + esc(q) + '">' +
        '<span class="muted small">' + nf(idx.length) + " dari " + nf(rows.length) + " baris</span><span class=\"dc-spacer\"></span>" +
        '<a class="btn btn--sm" href="../dhsp/">Lihat DHSP (rekap)</a></div>';
      if (msg) h += '<p class="dc-msg" role="status">' + esc(msg) + "</p>";
      if (!ro) {
        h += '<details class="dc-add"' + (rows.length ? "" : " open") + '><summary>+ Tambah baris ' + esc(GNAME[DH.tab].toLowerCase()) + '</summary><div class="dc-addgrid">' +
          '<label>Kode<input class="dc-in" data-a="code" placeholder="mis. L.01.50"></label><label class="dc-w2">Uraian<input class="dc-in" data-a="name"></label>' +
          '<label>Satuan<input class="dc-in" data-a="unit" placeholder="OH / m³ / Jam"></label><label>Harga (Rp)<input class="dc-in" type="number" step="any" data-a="price"></label>' +
          '<label class="dc-w2">Catatan<input class="dc-in" data-a="note"></label><button type="button" class="btn btn--primary" data-act="add">Tambah</button></div></details>';
      }
      h += '<div class="dc-twrap"><table class="dc-table"><thead><tr><th>Kode</th><th>Uraian</th><th>Sat</th><th class="num">Harga (Rp)</th><th>Catatan</th><th>Dipakai di AHSP</th>' + (ro ? "" : "<th></th>") + "</tr></thead><tbody>";
      if (!show.length) h += '<tr><td colspan="7" class="dc-empty">' + (rows.length ? "Tidak ada baris yang cocok." : "Belum ada baris " + esc(GNAME[DH.tab].toLowerCase()) + "." + (ro ? "" : " Gunakan “+ Tambah baris”.")) + "</td></tr>";
      show.forEach(function (i) {
        var r = rows[i], e = use[DH.tab + "|" + r.code];
        h += '<tr data-i="' + i + '"' + (hl && hl === r.code ? ' class="is-hl"' : "") + ">";
        if (ro) h += td(esc(r.code)) + td(esc(r.name)) + td(esc(r.unit || ""), "ctr") + td(nf(r.price, 2), "num") + td(esc(r.note || ""));
        else h += td('<input class="dc-in" data-f="code" value="' + esc(r.code) + '" aria-label="Kode">') + td('<input class="dc-in" data-f="name" value="' + esc(r.name) + '" aria-label="Uraian">') +
          td('<input class="dc-in dc-s" data-f="unit" value="' + esc(r.unit || "") + '" aria-label="Satuan">') + td('<input class="dc-in dc-n" type="number" step="any" data-f="price" value="' + esc(r.price == null ? "" : r.price) + '" aria-label="Harga">') +
          td('<input class="dc-in" data-f="note" value="' + esc(r.note || "") + '" aria-label="Catatan">');
        h += td(e ? '<a href="../ahsp/" title="Jumlah komponen AHSP yang memakai baris ini">' + esc(useTxt(e)) + "</a>" : '<span class="muted">—</span>', "ctr");
        if (!ro) h += td('<button type="button" class="btn btn--sm btn--danger" data-act="del" data-i="' + i + '" aria-label="Hapus baris">Hapus</button>', "ctr");
        h += "</tr>";
      });
      h += '</tbody></table></div><div class="dc-pager"><button type="button" class="btn btn--sm" data-act="prev"' + (pg ? "" : " disabled") + '>← Sebelumnya</button><span>Halaman ' + (pg + 1) + " dari " + pages +
        '</span><button type="button" class="btn btn--sm" data-act="next"' + (pg < pages - 1 ? "" : " disabled") + ">Berikutnya →</button></div>";
      h += '<p class="muted small">Kode sama boleh ada di kelompok berbeda. Ubah kode, uraian, atau satuan akan ikut memperbarui komponen di semua set AHSP. Lihat <a href="../ahsp/">AHSP</a>.</p>';
      var keep = document.activeElement && document.activeElement.classList.contains("dc-q");
      ed.innerHTML = h; sv.bind($("[data-bar]", ed));
      if (keep) { var qi = $(".dc-q", ed); qi.focus(); qi.setSelectionRange(q.length, q.length); }
    }
    function renameRefs(grp, oc, on, f, val) {
      var n = 0;
      SETS.forEach(function (st) {
        var d = SA[st], ch = 0;
        Object.keys(d).forEach(function (c) { (d[c].groups || []).forEach(function (g) {
          if (C.dhspGroup(g.name) !== grp) return;
          (g.rows || []).forEach(function (r) { if (r.code === oc && String(r.name).trim().toLowerCase() === String(on).trim().toLowerCase()) { r[f] = val; ch++; } });
        }); });
        if (ch) { S.setAhsp(st, d); n += ch; }
      });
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
      if ((f === "code" || f === "name") && !val) { tell("Kode dan uraian tidak boleh kosong."); t.value = r[f]; return; }
      var oc = r.code, on = r.name; r[f] = val;
      sv.save(true);
      if (f === "code" || f === "name" || f === "unit") { var n = renameRefs(DH.tab, oc, on, f, val); msg = n ? n + " komponen AHSP (di semua set) ikut diperbarui mengikuti perubahan ini." : ""; } else msg = "";
      if (msg) { toast(msg, "ok"); render(); }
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
        var i = +b.getAttribute("data-i"), r = dh[DH.tab][i], e2 = useMap()[DH.tab + "|" + r.code], n = e2 ? e2.n : 0;
        conf("Hapus " + r.code + " — " + r.name + " dari daftar " + GNAME[DH.tab] + "?" + (n ? "\n\nMasih dipakai " + n + " komponen AHSP; komponen itu akan memakai harga tersimpan terakhir." : ""), { title: "Hapus baris", okLabel: "Hapus", danger: true }, function () {
          dh[DH.tab].splice(i, 1); msg = "Baris dihapus."; sv.mark(); render();
        });
      } else if (act === "add") {
        var g = function (k) { return $('[data-a="' + k + '"]', ed).value.trim(); }, code = g("code"), name = g("name");
        if (!code || !name) { tell("Kode dan uraian wajib diisi."); return; }
        var doAdd = function () {
          dh[DH.tab].push({ code: code, name: name, unit: g("unit"), price: num(g("price")), note: g("note") || null });
          q = code; pg = 0; hl = code; msg = "Baris " + code + " ditambahkan."; sv.mark(); render();
        };
        if (dh[DH.tab].some(function (r) { return r.code === code; })) conf("Kode " + code + " sudah ada di kelompok " + GNAME[DH.tab] + ". Tetap tambahkan?", { okLabel: "Tambahkan" }, doAdd); else doAdd();
      }
    });
    root.addEventListener("click", function (e) { if (e.target.closest(".dc-docs [data-act]")) flushAll(); }, true);
    function route() {
      var h = decodeURIComponent(location.hash.slice(1)), p = h.split(":");
      if (TABS.indexOf(p[0]) >= 0 && (p[0] !== DH.tab || p[1])) { DH.tab = p[0]; q = p[1] || ""; hl = p[1] || ""; pg = 0; render(); }
    }
    onUndo(function () { load(); render(); });
    load(); var h0 = decodeURIComponent(location.hash.slice(1)).split(":");
    if (TABS.indexOf(h0[0]) >= 0) { DH.tab = h0[0]; if (h0[1]) { q = h0[1]; hl = h0[1]; } }
    render();
    return { route: route };
  }

  /* =====================================================
     DHSP — rekap Daftar Harga Satuan Pekerjaan (dihitung dari AHSP; hanya baca)
     ===================================================== */
  var DR = { mode: "item", st: "PUPR" };
  var SETSHORT = { PUPR: "PUPR", DOING: "Doing", PROYEK: "Sendiri" };
  function dhspData() {
    var rab = S.data("rab") || [], AS = ahspSets(), H = S.harga(), used = {};
    if (S.isEdited("rab")) C.recalcRab(rab);
    SETS.forEach(function (st) { used[st] = usageMap(st, rab); });
    function pr(st, code) { var a = (AS[st] || {})[code]; return a && !isEmptyA(a) ? C.ahspPrice(a, H).total : null; }
    var secs = rab.map(function (s) {
      var items = [];
      s.subs.forEach(function (b) { b.items.forEach(function (it) {
        var sr = setRab(it), sp = setRap(it), cr = rapCode(it), pa = it.ahsp ? pr(sr, it.ahsp) : null, pb = cr ? pr(sp, cr) : null;
        var hsRab = pa != null ? pa : (+it.hs || 0), hsRap = pb != null ? pb : (+it.hsRAP || +it.hs || 0);
        items.push({ wbs: it.wbs, name: nm(it), unit: it.unit || "", vol: +it.vol || 0, hsRab: r2(hsRab), hsRap: r2(hsRap), selisih: r2(hsRab - hsRap),
          kodeRab: it.ahsp || "", setRab: sr, kodeRap: cr, setRap: sp, manRab: pa == null, manRap: pb == null });
      }); });
      return { no: s.no, name: s.name, items: items };
    });
    var codes = {};
    SETS.forEach(function (st) { Object.keys(AS[st]).forEach(function (c) { codes[c] = 1; }); });
    var ana = Object.keys(codes).sort(function (a, b) { return codeKey(a) < codeKey(b) ? -1 : 1; }).map(function (c) {
      var o = { code: c, name: "", unit: "", p: {}, g: {}, used: {} };
      SETS.forEach(function (st) {
        var a = AS[st][c]; if (!a) return;
        o.name = o.name || a.name; o.unit = o.unit || a.unit || "";
        if (!isEmptyA(a)) { o.p[st] = r2(C.ahspPrice(a, H).total); var g = groupSums(a, H); o.g[st] = { bahan: r2(g.bahan), upah: r2(g.upah), sewa: r2(g.sewa) }; }
        var u = used[st][c]; if (u) o.used[st] = u.rab + u.rap;
      });
      return o;
    });
    return { secs: secs, ana: ana, basis: (H && H.basis) || "" };
  }
  function snapDhsp(isi, rinci) {
    var D = dhspData(), o = { at: S.now(), isi: isi, rinci: rinci || "PUPR", basis: D.basis };
    if (isi === "analisa") o.ana = D.ana.filter(function (a) { return Object.keys(a.p).length; });
    else o.secs = D.secs.filter(function (s) { return s.items.length; });
    return o;
  }
  function snapCount(s) {
    if (!s) return 0; if (s.ana) return s.ana.length;
    var n = 0; (s.secs || []).forEach(function (x) { n += x.items.length; }); return n;
  }

  function startDhsp(root, ed) {
    var q = "", fl = "", D;
    function load() { D = dhspData(); }
    function srcMark(man) { return man ? '<span class="muted" title="Tanpa AHSP: memakai nilai di RAB/RAP">*</span>' : ""; }
    function ahLink(st, code) { return code ? '<a href="../ahsp/#' + st + ":" + encodeURIComponent(code) + '" title="Buka analisa di set ' + esc(SETLONG[st]) + '">' + esc(SETSHORT[st] + " " + code) + "</a>" : '<span class="muted">—</span>'; }
    function itemTable() {
      var s = q.trim().toLowerCase(), h = "", n = 0, tot = 0;
      D.secs.forEach(function (sec) {
        var rows = sec.items.filter(function (it) {
          if (fl === "selisih" && Math.abs(it.selisih) < 0.005) return false;
          if (fl === "noahsp" && (!it.manRab || !it.manRap) ) return false;
          if (fl === "ahsp" && it.manRab && it.manRap) return false;
          if (s && (it.wbs + " " + it.name + " " + it.kodeRab + " " + it.kodeRap).toLowerCase().indexOf(s) < 0) return false;
          return true;
        });
        if (!rows.length) return;
        h += '<tr class="dc-ag dc-ag-sec"><td class="dc-w">' + esc(sec.no) + '</td><td colspan="8">' + esc(sec.name) + " (" + rows.length + " item)</td></tr>";
        rows.forEach(function (it) {
          n++; if (Math.abs(it.selisih) >= 0.005) tot++;
          h += "<tr>" + td(esc(it.wbs), "dc-w") + td(esc(it.name)) + td(esc(it.unit), "ctr") + td(nf(it.vol, 2), "num") + td(nf(it.hsRab, 2) + srcMark(it.manRab), "num") + td(nf(it.hsRap, 2) + srcMark(it.manRap), "num") +
            td('<span class="' + (it.selisih < 0 ? "dc-neg" : "") + '">' + nf(it.selisih, 2) + "</span>", "num") + td(ahLink(it.setRab, it.kodeRab), "dc-ahc") + td(ahLink(it.setRap, it.kodeRap), "dc-ahc") + "</tr>";
        });
      });
      if (!n) return '<p class="fx-emptylist">' + (D.secs.length ? "Tidak ada item yang cocok." : "RAB masih kosong; isi dulu di <a href=\"../rab/\">RAB</a>.") + "</p>";
      return '<p class="muted small">' + nf(n) + " item, " + nf(tot) + ' dengan selisih HS RAB dan HS RAP. Tanda * = item tanpa AHSP (memakai nilai di RAB/RAP). HS di sini dihitung dari AHSP, jadi bisa berbeda dari HS yang diketik di RAB.</p>' +
        '<div class="dc-twrap"><table class="dc-table dc-dh"><thead><tr><th>Kode WBS</th><th>Uraian</th><th>Sat</th><th class="num">Vol</th><th class="num">HS RAB (Rp)</th><th class="num">HS RAP (Rp)</th><th class="num">Selisih (Rp)</th><th>AHSP RAB</th><th>AHSP RAP</th></tr></thead><tbody>' + h + "</tbody></table></div>";
    }
    function anaTable() {
      var s = q.trim().toLowerCase(), st = DR.st, h = "", n = 0;
      D.ana.forEach(function (a) {
        var pass = (!s || (a.code + " " + a.name).toLowerCase().indexOf(s) >= 0);
        if (fl === "dipakai" && !Object.keys(a.used).length) return;
        if (fl === "terisi" && !Object.keys(a.p).length) return;
        if (!pass) return; n++;
        var g = a.g[st];
        h += "<tr>" + td('<a href="../ahsp/#' + (a.p.PUPR != null || !a.p.DOING ? "PUPR" : "DOING") + ":" + encodeURIComponent(a.code) + '">' + esc(a.code) + "</a>", "dc-w") + td(esc(a.name)) + td(esc(a.unit), "ctr") +
          SETS.map(function (k) { return td(a.p[k] != null ? nf(a.p[k], 2) : '<span class="muted">—</span>', "num"); }).join("") +
          td(g ? nf(g.bahan, 2) : "—", "num") + td(g ? nf(g.upah, 2) : "—", "num") + td(g ? nf(g.sewa, 2) : "—", "num") +
          td(Object.keys(a.used).length ? esc(SETS.filter(function (k) { return a.used[k]; }).map(function (k) { return SETSHORT[k] + " " + a.used[k]; }).join(" · ")) : '<span class="muted">—</span>', "ctr") + "</tr>";
      });
      if (!n) return '<p class="fx-emptylist">Tidak ada analisa yang cocok.</p>';
      return '<p class="muted small">' + nf(n) + " analisa. Subtotal Bahan / Jasa / Sewa dari set " + esc(SETLONG[st]) + ' (sebelum biaya umum &amp; keuntungan). "—" = analisa belum ada atau belum terisi di set itu.</p>' +
        '<div class="dc-twrap"><table class="dc-table dc-dh"><thead><tr><th>Kode</th><th>Uraian</th><th>Sat</th>' + SETS.map(function (k) { return '<th class="num">HSP ' + SETSHORT[k] + " (Rp)</th>"; }).join("") +
        '<th class="num">Bahan</th><th class="num">Jasa</th><th class="num">Sewa</th><th>Dipakai (item)</th></tr></thead><tbody>' + h + "</tbody></table></div>";
    }
    function render() {
      var h = '<div class="dc-tabs" role="tablist">' + [["item", "Per item RAB"], ["analisa", "Per analisa AHSP"]].map(function (t) { return '<button type="button" role="tab" data-act="mode" data-k="' + t[0] + '" aria-selected="' + (DR.mode === t[0]) + '">' + t[1] + "</button>"; }).join("") + "</div>";
      h += '<div class="dc-tools"><input type="search" class="dc-in dc-q" placeholder="Cari kode, uraian, kode AHSP…" aria-label="Cari" value="' + esc(q) + '">';
      if (DR.mode === "item") h += '<select class="dc-in dc-f" aria-label="Saring" data-fl><option value="">Semua item</option><option value="selisih"' + (fl === "selisih" ? " selected" : "") + '>Ada selisih RAB-RAP</option><option value="ahsp"' + (fl === "ahsp" ? " selected" : "") + '>Memakai AHSP</option><option value="noahsp"' + (fl === "noahsp" ? " selected" : "") + ">Tanpa AHSP</option></select>";
      else h += '<select class="dc-in dc-f" aria-label="Saring" data-fl><option value="">Semua analisa</option><option value="dipakai"' + (fl === "dipakai" ? " selected" : "") + '>Dipakai RAB/RAP</option><option value="terisi"' + (fl === "terisi" ? " selected" : "") + '>Terisi (ada HSP)</option></select>' +
        '<select class="dc-in dc-f" aria-label="Set untuk subtotal Bahan, Jasa, Sewa" data-st>' + SETS.map(function (k) { return '<option value="' + k + '"' + (DR.st === k ? " selected" : "") + ">Subtotal: " + esc(SETTAB[k]) + "</option>"; }).join("") + "</select>";
      h += '<span class="dc-spacer"></span>' + (canEdit() ? '<a class="btn btn--primary btn--sm" href="#DHSP:new" data-act="newdoc">Buat dokumen DHSP (persetujuan/PDF)</a>' : "") + "</div>";
      h += '<div data-body>' + (DR.mode === "item" ? itemTable() : anaTable()) + "</div>";
      h += '<p class="muted small">DHSP dihitung otomatis dari AHSP; tidak diedit di sini. Ubah analisa di <a href="../ahsp/">AHSP</a>, harga dasar di <a href="../harga/">Bahan, Jasa &amp; Sewa</a>, set per item di <a href="../rab/">RAB</a> dan <a href="../rap/">RAP</a>.</p>';
      var keep = document.activeElement && document.activeElement.classList.contains("dc-q");
      ed.innerHTML = h;
      if (keep) { var qi = $(".dc-q", ed); qi.focus(); qi.setSelectionRange(q.length, q.length); }
    }
    function body() { $("[data-body]", ed).innerHTML = DR.mode === "item" ? itemTable() : anaTable(); }
    ed.addEventListener("input", function (e) { if (e.target.classList.contains("dc-q")) { q = e.target.value; body(); } });
    ed.addEventListener("change", function (e) {
      var t = e.target;
      if (t.hasAttribute("data-fl")) { fl = t.value; body(); } else if (t.hasAttribute("data-st")) { DR.st = t.value; body(); }
    });
    ed.addEventListener("click", function (e) {
      var b = e.target.closest("[data-act]"); if (!b) return;
      if (b.getAttribute("data-act") === "mode") { DR.mode = b.getAttribute("data-k"); fl = ""; render(); }
    });
    onUndo(function () { load(); render(); });
    load(); render();
    return { route: function () { } };
  }

  /* =====================================================
     AHSP — tiga set: PUPR, RAP V1 (doing), Analisa sendiri (proyek)
     ===================================================== */
  function startAhsp(root, ed) {
    var proj = S.current() || "", H, AS, R, sel = {}, aq = "", af = "", cur = null, msg = "", set = "PUPR", savers = {};
    function A() { return AS[set]; }
    function saver(s) {
      if (!savers[s]) savers[s] = mk("ahsp:" + s, function () { Object.keys(AS[s]).forEach(function (c) { norm(AS[s][c]); }); return AS[s]; }, {
        projectCode: proj,
        edited: function (pc) { return s === "PROYEK" ? S.isEdited("ahspProyek", pc) : S.libEdited("ahsp:" + s); },
        baseLabel: s === "PROYEK" ? "Analisa sendiri — mulai dari kosong" : (s === "DKI" || s === "RABSENDIRI") ? "Kosong — menunggu impor" : "Sesuai pustaka bawaan", canReset: function () { return s !== "PROYEK"; },
        resetLabel: "Kembalikan ke bawaan", resetTo: "bawaan", noun: SETLONG[s], set: function (v, pc) { return S.setAhsp(s, v, pc); }, reset: function () { S.resetLib("ahsp:" + s); } });
      return savers[s];
    }
    function load() { H = S.harga(); AS = ahspSets(proj); R = S.data("rab", proj) || []; }
    function ensure(a) {
      a.groups = a.groups || [];
      var out = GK.map(function (k) { return a.groups.filter(function (g) { return C.dhspGroup(g.name) === k; })[0] || { name: GAHSP[k], rows: [] }; });
      a.groups = out; out.forEach(function (g) { g.rows = g.rows || []; });
      if (a.ohPct == null) a.ohPct = set === "DOING" ? 0 : 10;
    }
    function rowPrice(g, r) { var hit = C.dhspFind(r.code, r.name, C.dhspGroup(g.name), H); return { p: hit ? +hit.price || 0 : +r.price || 0, miss: !hit }; }
    function norm(a) {
      ensure(a);
      a.groups.forEach(function (g) { g.rows.forEach(function (r) { var x = rowPrice(g, r); r.price = x.p; r.amount = r2((+r.koef || 0) * x.p); }); });
      var p = C.ahspPrice(a, H); a.subtotal = p.subtotal; a.ohAmount = p.ohAmount; a.total = p.total;
    }
    function hsp(code) { return A()[code] ? C.ahspPrice(A()[code], H).total : 0; }
    function codes() { return Object.keys(A()).sort(function (a, b) { return codeKey(a) < codeKey(b) ? -1 : 1; }); }
    function usageTxt(u) { if (!u) return ""; var o = []; if (u.rab) o.push(u.rab + " item RAB"); if (u.rap) o.push(u.rap + " item RAP"); return o.join(" · "); }

    function tabsHtml() {
      return AGROUP.map(function (g) {
        return '<div class="dc-tabgrp"><span class="muted small">' + esc(g.t) + '</span><div class="dc-tabs" role="tablist" aria-label="' + esc(g.t) + '">' + g.k.map(function (s) {
          return '<button type="button" role="tab" data-act="settab" data-s="' + s + '" aria-selected="' + (set === s) + '">' + esc(SETTAB[s]) + " (" + Object.keys(AS[s] || {}).length + ")</button>";
        }).join("") + "</div></div>";
      }).join("");
    }
    function setNote() {
      return { PUPR: "Acuan umum untuk RAB (harga + biaya umum &amp; keuntungan).", DKI: "Acuan Pemprov DKI Jakarta untuk RAB. Slot ini disiapkan; datanya diimpor pada pengembangan berikutnya.", RABSENDIRI: "Analisa milik perusahaan untuk menyusun harga penawaran (RAB). Slot ini disiapkan; datanya diimpor pada pengembangan berikutnya.", DOING: "Analisa biaya pelaksanaan doing architecture untuk RAP (tanpa overhead bila belum disunting). Awalnya salinan PUPR.", PROYEK: "Daftar analisa khusus proyek ini; boleh dipilih di RAB (set Sendiri) dan RAP. Mulai kosong di proyek baru." }[set] || "";
    }

    function list() {
      var ro = !canEdit(), U = usageMap(set, R), s = aq.trim().toLowerCase(), D = A();
      var cs = codes().filter(function (c) {
        var a = D[c], u = U[c], e = isEmptyA(a);
        if (s && (c + " " + a.name).toLowerCase().indexOf(s) >= 0 === false) return false;
        if (af === "used" && !u) return false; if (af === "unused" && u) return false; if (af === "empty" && !e) return false; if (af === "filled" && e) return false;
        return true;
      });
      var nSel = Object.keys(sel).filter(function (c) { return sel[c] && D[c]; }).length;
      var h = tabsHtml() + '<p class="muted small">' + setNote() + '</p><div data-bar></div>';
      h += '<div class="dc-tools"><input type="search" class="dc-in dc-q" placeholder="Cari kode atau uraian…" aria-label="Cari analisa" value="' + esc(aq) + '">' +
        '<select class="dc-in dc-f" aria-label="Saring analisa"><option value="">Semua analisa</option><option value="used"' + (af === "used" ? " selected" : "") + '>Dipakai</option><option value="unused"' + (af === "unused" ? " selected" : "") + '>Belum dipakai</option><option value="empty"' + (af === "empty" ? " selected" : "") + '>Kosong (tanpa koefisien)</option><option value="filled"' + (af === "filled" ? " selected" : "") + ">Terisi</option></select>" +
        '<span class="muted small">' + nf(cs.length) + " dari " + nf(codes().length) + " analisa · " + codes().filter(function (c) { return isEmptyA(D[c]); }).length + " kosong</span></div>";
      if (msg) h += '<p class="dc-msg" role="status">' + esc(msg) + "</p>";
      if (!ro) {
        var others = ASETS.filter(function (x) { return x !== set; });
        h += '<details class="dc-add"' + (!codes().length ? " open" : "") + '><summary>+ Analisa baru / salin dari set lain</summary><div class="dc-addgrid"><label>Kode<input class="dc-in" data-a="code" placeholder="mis. 9.1.1"></label><label class="dc-w2">Uraian pekerjaan<input class="dc-in" data-a="name"></label>' +
          '<label>Satuan<input class="dc-in" data-a="unit" placeholder="m² / m³ / Ls"></label><button type="button" class="btn btn--primary" data-act="newa">Buat analisa</button></div>' +
          '<div class="dc-addgrid dc-copy"><label>Salin dari<select class="dc-in" data-a="srcset">' + others.map(function (x) { return '<option value="' + x + '">' + esc(SETTAB[x]) + "</option>"; }).join("") + '</select></label>' +
          '<label>Kode analisa asal<input class="dc-in" list="dl-src" data-a="srccode" placeholder="mis. 1.3.1"></label><datalist id="dl-src"></datalist>' +
          '<button type="button" class="btn" data-act="cpone">Salin analisa ini</button><button type="button" class="btn" data-act="cpall">Salin semua yang belum ada</button></div></details>';
        h += '<div class="dc-tools"><button type="button" class="btn btn--sm" data-act="selall">Pilih semua yang tampil</button><button type="button" class="btn btn--sm" data-act="selnone">Kosongkan pilihan</button>' +
          '<button type="button" class="btn btn--primary btn--sm" data-act="mkdoc"' + (nSel ? "" : " disabled") + '>Buat dokumen AHSP dari yang dicentang (' + nSel + ")</button>" +
          (set !== "PROYEK" ? '<button type="button" class="btn btn--sm" data-act="cpsel"' + (nSel ? "" : " disabled") + '>Salin yang dicentang ke Analisa sendiri</button>' : "") +
          '<a class="btn btn--sm" href="#AHSP:new" data-act="newdoc">Buat dokumen AHSP (semua yang dipakai)</a></div>';
      }
      h += '<div class="dc-twrap"><table class="dc-table"><thead><tr>' + (ro ? "" : '<th><span class="sr-only">Pilih</span></th>') + '<th>Kode</th><th>Uraian</th><th>Sat</th><th class="num">HSP (Rp)</th><th>Dipakai</th><th>Status</th><th></th></tr></thead><tbody>';
      if (!cs.length) h += '<tr><td colspan="8" class="dc-empty">' + (codes().length ? "Tidak ada analisa yang cocok." : (set === "DKI" || set === "RABSENDIRI" ? "Belum ada data — akan diimpor." : "Belum ada analisa di set ini.") + (ro ? "" : " Buat baru atau salin dari set lain di atas.")) + "</td></tr>";
      cs.forEach(function (c) {
        var a = D[c], e = isEmptyA(a), lk = "#" + set + ":" + encodeURIComponent(c);
        h += "<tr>" + (ro ? "" : td('<input type="checkbox" data-sel="' + esc(c) + '"' + (sel[c] ? " checked" : "") + ' aria-label="Pilih ' + esc(c) + '">', "ctr")) +
          td('<a href="' + lk + '"><strong>' + esc(c) + "</strong></a>") + td(esc(a.name)) + td(esc(a.unit || ""), "ctr") + td(e ? "—" : nf(hsp(c)), "num") +
          td(U[c] ? esc(usageTxt(U[c])) : '<span class="muted">—</span>', "ctr") + td(e ? badge("warn", "Kosong") : badge("ok", "Terisi"), "ctr") +
          td('<a class="btn btn--sm" href="' + lk + '">' + (ro ? "Buka" : "Sunting") + "</a>", "ctr") + "</tr>";
      });
      h += "</tbody></table></div>";
      msg = ""; ed.innerHTML = h; saver(set).bind($("[data-bar]", ed)); fillSrc();
      var qi = $(".dc-q", ed); if (document.activeElement === document.body && aq) { qi.focus(); qi.setSelectionRange(aq.length, aq.length); }
    }
    function fillSrc() {
      var sl = $('[data-a="srcset"]', ed), dl = $("#dl-src", ed); if (!sl || !dl) return;
      dl.innerHTML = Object.keys(AS[sl.value]).sort(function (a, b) { return codeKey(a) < codeKey(b) ? -1 : 1; }).map(function (c) { return '<option value="' + esc(c) + '">' + esc(AS[sl.value][c].name) + "</option>"; }).join("");
    }

    function detail(code) {
      var a = A()[code]; cur = code; ensure(a);
      var ro = !canEdit(), uu = usageMap(set, R)[code];
      var h = tabsHtml() + '<div data-bar></div><div class="dc-tools"><a class="btn btn--sm" href="#' + set + '">← Daftar analisa</a><strong class="dc-title">' + esc(code) + '</strong><span class="badge badge--neutral">' + esc(SETTAB[set]) + "</span>" + (isEmptyA(a) ? badge("warn", "Belum berisi koefisien") : "") +
        '<span class="muted small">Dipakai: ' + esc(usageTxt(uu) || "belum ada") + "</span></div>";
      if (msg) h += '<p class="dc-msg" role="status">' + esc(msg) + "</p>";
      h += '<div class="dc-grid2"><label class="dc-w2">Uraian pekerjaan' + (ro ? "<p>" + esc(a.name) + "</p>" : '<input class="dc-in" data-h="name" value="' + esc(a.name) + '">') + "</label>" +
        '<label>Satuan' + (ro ? "<p>" + esc(a.unit) + "</p>" : '<input class="dc-in" data-h="unit" value="' + esc(a.unit || "") + '">') + "</label>" +
        '<label>Biaya umum &amp; keuntungan (%)' + (ro ? "<p>" + esc(a.ohPct) + "%</p>" : '<input class="dc-in" type="number" step="any" min="0" data-h="ohPct" value="' + esc(a.ohPct) + '">') + "</label></div>";
      a.groups.forEach(function (g, gi) {
        var k = GK[gi];
        h += '<h3 class="dc-h3">' + letter(gi) + ". " + esc(g.name) + '</h3><div class="dc-twrap"><table class="dc-table"><thead><tr><th>No</th><th>Uraian komponen</th><th>Kode</th><th>Sat</th><th class="num">Koefisien</th><th class="num">Harga satuan (Rp)</th><th class="num">Jumlah (Rp)</th>' + (ro ? "" : "<th></th>") + "</tr></thead><tbody>";
        if (!g.rows.length) h += '<tr><td colspan="8" class="dc-empty">Belum ada komponen.</td></tr>';
        g.rows.forEach(function (r, ri) {
          var x = rowPrice(g, r);
          h += '<tr data-g="' + gi + '" data-r="' + ri + '">' + td(ri + 1, "ctr") + td(esc(r.name)) + td('<a href="../harga/#' + k + ":" + encodeURIComponent(r.code) + '" title="Buka di Bahan, Jasa &amp; Sewa">' + esc(r.code) + "</a>", "ctr") + td(esc(r.unit || ""), "ctr") +
            td(ro ? nf(r.koef, 4) : '<input class="dc-in dc-n" type="number" step="any" min="0" data-k="koef" value="' + esc(r.koef == null ? "" : r.koef) + '" aria-label="Koefisien ' + esc(r.name) + '">', "num") +
            td(nf(x.p, 2) + (x.miss ? ' <span class="badge badge--warn" title="Tidak ada di daftar harga; memakai harga tersimpan">tak ada di harga</span>' : ""), "num") + td('<span class="dc-amt">' + nf(r2((+r.koef || 0) * x.p), 2) + "</span>", "num") +
            (ro ? "" : td('<button type="button" class="dc-x" data-act="delrow" aria-label="Hapus komponen">×</button>', "ctr")) + "</tr>";
        });
        h += '<tr class="dc-subt"><td colspan="6">JUMLAH HARGA ' + esc(g.name) + '</td><td class="num" data-gs="' + gi + '"></td>' + (ro ? "" : "<td></td>") + "</tr></tbody></table></div>";
        if (!ro) h += '<div class="dc-pick"><input type="search" class="dc-in" data-pick="' + gi + '" placeholder="Cari ' + esc(GNAME[k].toLowerCase()) + ' (kode atau uraian) untuk ditambahkan…" aria-label="Tambah komponen ' + esc(g.name) + '"><ul class="dc-pickres" data-res="' + gi + '"></ul></div>';
      });
      h += '<div class="dc-card dc-sum"><table class="dc-table dc-table--kv"><tbody><tr><th>D. JUMLAH (A+B+C)</th><td class="num" data-D></td></tr><tr><th>E. Biaya umum &amp; keuntungan (<span data-ohp></span>%)</th><td class="num" data-E></td></tr><tr><th>F. HARGA SATUAN PEKERJAAN (D+E)</th><td class="num"><strong data-F></strong></td></tr></tbody></table></div>';
      h += '<div class="dc-card" data-use></div>';
      if (!ro) h += '<div class="dc-tools"><input class="dc-in" data-a="dupcode" placeholder="Kode baru untuk salinan" aria-label="Kode salinan"><button type="button" class="btn btn--sm" data-act="dup">Duplikat analisa</button>' +
        (set !== "PROYEK" ? '<button type="button" class="btn btn--sm" data-act="cpme" data-to="PROYEK">Salin ke Analisa sendiri</button>' : "") +
        (set === "DOING" ? '<button type="button" class="btn btn--sm" data-act="cpme" data-to="PUPR-REFRESH">Salin ulang dari PUPR</button>' : "") +
        '<span class="dc-spacer"></span><button type="button" class="btn btn--sm btn--danger" data-act="delA">Hapus analisa ini</button></div>';
      h += '<p class="muted small">Harga komponen mengikuti <a href="../harga/">Bahan, Jasa &amp; Sewa</a> terbaru. Item yang memakai kode ini: lihat <a href="../rab/">RAB</a> dan <a href="../rap/">RAP</a>.</p>';
      msg = ""; ed.innerHTML = h; saver(set).bind($("[data-bar]", ed)); paintA();
    }
    function itemsFor(kind) {
      var out = []; allItems(R).forEach(function (it) {
        if (kind === "rab" ? (it.ahsp === cur && setRab(it) === set) : (rapCode(it) === cur && setRap(it) === set)) out.push(it);
      }); return out;
    }
    function paintA() {
      var a = A()[cur]; if (!a) return; var sums = [0, 0, 0];
      a.groups.forEach(function (g, gi) {
        $$('tr[data-g="' + gi + '"]', ed).forEach(function (tr) {
          var r = g.rows[+tr.dataset.r], x = rowPrice(g, r), amt = r2((+r.koef || 0) * x.p); sums[gi] += amt; var e = $(".dc-amt", tr); if (e) e.textContent = nf(amt, 2);
        });
        var el = $('[data-gs="' + gi + '"]', ed); if (el) el.textContent = nf(sums[gi], 2);
      });
      var p = C.ahspPrice(a, H);
      $("[data-D]", ed).textContent = nf(p.subtotal, 2); $("[data-E]", ed).textContent = nf(p.ohAmount, 2); $("[data-F]", ed).textContent = nf(p.total, 2); $("[data-ohp]", ed).textContent = nf(a.ohPct, 2);
      var hs = Math.round(p.total), sp = rapSplit(a, H), u = "";
      var rabIt = RABSET[set] ? itemsFor("rab") : [], rapIt = RAPSET[set] ? itemsFor("rap") : [];
      if (RABSET[set]) {
        var diff = 0; rabIt.forEach(function (it) { diff += (+it.vol || 0) * (hs - (+it.hs || 0)); });
        u += '<h3 class="dc-h3">Dipakai di RAB (' + rabIt.length + " item)</h3>";
        if (!rabIt.length) u += '<p class="muted small">Belum ada item RAB yang memakai kode ' + esc(cur) + " dari set ini.</p>";
        else {
          u += itemTbl(rabIt, ["Kode WBS", "Uraian", "Vol", "HS di RAB", "HSP analisa"], function (it) { return td(esc(it.wbs), "ctr") + td(esc(nm(it))) + td(nf(it.vol, 2), "num") + td(nf(it.hs), "num") + td(nf(hs), "num"); });
          if (canEdit()) u += '<p><button type="button" class="btn btn--primary" data-act="apply"' + (p.total > 0 ? "" : " disabled") + '>Terapkan HSP ke ' + rabIt.length + ' item RAB berkode ini</button> <span class="muted small">Selisih nilai RAB bila diterapkan: ' + (diff >= 0 ? "+" : "−") + rp(Math.abs(diff)) + ". Tidak otomatis; dikonfirmasi dulu.</span></p>";
        }
      }
      if (RAPSET[set]) {
        u += '<h3 class="dc-h3">Dipakai di RAP (' + rapIt.length + " item)</h3>";
        if (!rapIt.length) u += '<p class="muted small">Belum ada item RAP yang memakai kode ' + esc(cur) + " dari set ini (atur di kolom AHSP RAP pada halaman RAP).</p>";
        else {
          u += itemTbl(rapIt, ["Kode WBS", "Uraian", "Vol", "HS material RAPL", "HS jasa RAPL", "Dari AHSP: material / jasa"], function (it) { return td(esc(it.wbs), "ctr") + td(esc(nm(it))) + td(nf(it.vol, 2), "num") + td(nf(it.hsMaterial), "num") + td(nf(it.hsJasa), "num") + td(nf(sp.hsMaterial) + " / " + nf(sp.hsJasa), "num"); });
          if (canEdit()) u += '<p><button type="button" class="btn btn--primary" data-act="applyrap"' + (sp.hsMaterial + sp.hsJasa > 0 ? "" : " disabled") + '>Terapkan AHSP ke RAP (' + rapIt.length + ' item berkode ini)</button> <span class="muted small">Material = bahan; jasa = tenaga + peralatan' + (+a.ohPct ? "; overhead dibagi sebanding" : "") + ".</span></p>";
        }
      }
      $("[data-use]", ed).innerHTML = u;
    }
    function itemTbl(its, heads, rowFn) {
      return '<div class="dc-twrap"><table class="dc-table"><thead><tr>' + heads.map(function (x, i) { return "<th" + (i > 1 ? ' class="num"' : "") + ">" + x + "</th>"; }).join("") + "</tr></thead><tbody>" +
        its.slice(0, 40).map(function (it) { return "<tr>" + rowFn(it) + "</tr>"; }).join("") + (its.length > 40 ? '<tr><td colspan="6" class="muted small">… dan ' + (its.length - 40) + " item lain.</td></tr>" : "") + "</tbody></table></div>";
    }
    function applyHsp() {
      var a = A()[cur], hs = Math.round(C.ahspPrice(a, H).total), rab = S.data("rab", proj) || [], n = 0, diff = 0;
      if (!isFinite(hs) || hs <= 0) { tell("HSP analisa tidak valid atau masih 0; isi koefisien dulu."); return; }
      allItems(rab).forEach(function (it) { if (it.ahsp === cur && setRab(it) === set) { n++; diff += (+it.vol || 0) * (hs - (+it.hs || 0)); } });
      if (!n) { tell("Tidak ada item RAB berkode " + cur + " pada set ini."); return; }
      conf("Terapkan HSP Rp " + nf(hs) + " ke " + n + " item RAB berkode " + cur + " (" + SETTAB[set] + ")?\n\nSelisih nilai RAB: " + (diff >= 0 ? "+" : "−") + "Rp " + nf(Math.abs(diff), 2) + ".\nHarga satuan lama diganti. RAPL tidak berubah bila sudah diisi.", { title: "Terapkan HSP ke RAB", okLabel: "Terapkan" }, function () {
        allItems(rab).forEach(function (it) { if (it.ahsp === cur && setRab(it) === set) setHs(it, hs); });
        C.recalcRab(rab); S.setData("rab", rab, proj); R = rab;
        msg = "HSP Rp " + nf(hs) + " diterapkan ke " + n + " item RAB. Total RAB sekarang " + rp(C.rabTotal(rab)) + "."; toast(msg, "ok"); detail(cur);
      });
    }
    function applyRap() {
      var a = A()[cur], sp = rapSplit(a, H), rab = S.data("rab", proj) || [], n = 0, diff = 0;
      if (!isFinite(sp.hsMaterial) || !isFinite(sp.hsJasa) || sp.hsMaterial + sp.hsJasa <= 0) { tell("AHSP ini masih 0 atau menghasilkan nilai tidak valid; periksa koefisien dan harga satuan."); return; }
      allItems(rab).forEach(function (it) { if (rapCode(it) === cur && setRap(it) === set) { n++; diff += (+it.vol || 0) * (sp.hsMaterial + sp.hsJasa - (+it.hsRAP || 0)); } });
      if (!n) { tell("Tidak ada item RAP berkode " + cur + " pada set ini."); return; }
      conf("Terapkan AHSP " + cur + " (" + SETTAB[set] + ") ke " + n + " item RAP?\n\nHS material Rp " + nf(sp.hsMaterial) + ", HS jasa Rp " + nf(sp.hsJasa) + ".\nPerubahan Jumlah RAPL: " + (diff >= 0 ? "+" : "−") + "Rp " + nf(Math.abs(diff), 2) + ".", { title: "Terapkan AHSP ke RAP", okLabel: "Terapkan" }, function () {
        allItems(rab).forEach(function (it) { if (rapCode(it) === cur && setRap(it) === set) { it.hsMaterial = sp.hsMaterial; it.hsJasa = sp.hsJasa; } });
        C.recalcRab(rab); S.setData("rab", rab, proj); R = rab; msg = "AHSP diterapkan ke " + n + " item RAP."; toast(msg, "ok"); detail(cur);
      });
    }
    function copyA(from, code, to) {
      var src = AS[from][code]; if (!src) return false;
      var c = S.clone(src); if (to === "DOING") { c.ohPct = 0; }
      AS[to][code] = c; ensureFor(c, to); return true;
    }
    function ensureFor(a, s) { var keep = set; set = s; norm(a); set = keep; }
    function saveSet(s) { Object.keys(AS[s]).forEach(function (c) { var k = set; set = s; norm(AS[s][c]); set = k; }); return S.setAhsp(s, AS[s], proj); }

    function route() {
      var h = decodeURIComponent(location.hash.slice(1)), i = h.indexOf(":"), code = "";
      if (i > 0 && ASETS.indexOf(h.slice(0, i)) >= 0) { set = h.slice(0, i); code = h.slice(i + 1); }
      else if (ASETS.indexOf(h) >= 0) set = h; else { set = "PUPR"; code = h; }
      AH.set = set;
      if (code && A()[code]) detail(code); else { cur = null; list(); }
    }
    ed.addEventListener("input", function (e) {
      var t = e.target;
      if (t.classList.contains("dc-q")) { aq = t.value; list(); return; }
      if (t.hasAttribute("data-h")) { var f = t.getAttribute("data-h"); A()[cur][f] = f === "ohPct" ? num(t.value) : t.value; paintA(); saver(set).mark(); return; }
      if (t.getAttribute("data-k") === "koef") { var tr = t.closest("tr"); A()[cur].groups[+tr.dataset.g].rows[+tr.dataset.r].koef = t.value === "" ? 0 : num(t.value); paintA(); saver(set).mark(); return; }
      if (t.hasAttribute("data-pick")) {
        var gi = +t.getAttribute("data-pick"), k = GK[gi], s = t.value.trim().toLowerCase(), ul = $('[data-res="' + gi + '"]', ed), rows = (H && H[k]) || [], out = [];
        if (s) rows.forEach(function (r, i) { if (out.length < 25 && (r.code + " " + r.name).toLowerCase().indexOf(s) >= 0) out.push(i); });
        ul.innerHTML = !s ? "" : out.length ? out.map(function (i) { var r = rows[i]; return '<li><button type="button" data-act="addcomp" data-g="' + gi + '" data-i="' + i + '"><strong>' + esc(r.code) + "</strong> " + esc(r.name) + ' <span class="muted">' + esc(r.unit || "") + " · Rp " + nf(r.price, 2) + "</span></button></li>"; }).join("") :
          '<li class="muted small">Tidak ada di ' + esc(GNAME[k].toLowerCase()) + (rows.length ? "." : " (daftar harga masih kosong — isi di halaman Bahan, Jasa &amp; Sewa).") + "</li>";
      }
    });
    ed.addEventListener("change", function (e) {
      var t = e.target;
      if (t.hasAttribute("data-sel")) { sel[t.getAttribute("data-sel")] = t.checked; list(); }
      else if (t.classList.contains("dc-f")) { af = t.value; list(); }
      else if (t.getAttribute("data-a") === "srcset") fillSrc();
    });
    ed.addEventListener("click", function (e) {
      var b = e.target.closest("[data-act]"); if (!b) return; var act = b.getAttribute("data-act"), sv = saver(set);
      if (act === "newdoc") { sv.flush(); return; }
      e.preventDefault();
      var g = function (k) { var x = $('[data-a="' + k + '"]', ed); return x ? x.value.trim() : ""; };
      if (act === "save") sv.save(true);
      else if (act === "reset") sv.reset(function () { load(); route(); });
      else if (act === "settab") { sv.flush(); location.hash = "#" + b.getAttribute("data-s"); }
      else if (act === "newa") {
        var c = g("code");
        if (!c || !g("name") || !g("unit")) { tell("Kode, uraian, dan satuan wajib diisi."); return; }
        if (A()[c]) { tell("Kode " + c + " sudah ada di " + SETTAB[set] + "."); return; }
        A()[c] = { name: g("name"), unit: g("unit"), total: 0, subtotal: 0, ohPct: set === "DOING" ? 0 : 10, ohAmount: 0, groups: GK.map(function (k) { return { name: GAHSP[k], rows: [] }; }) };
        sv.mark(); sv.save(true); msg = "Analisa " + c + " dibuat. Tambahkan komponen di bawah."; location.hash = "#" + set + ":" + encodeURIComponent(c);
      } else if (act === "cpone") {
        var from = g("srcset"), sc = g("srccode");
        if (!AS[from][sc]) { tell("Analisa " + sc + " tidak ada di " + SETTAB[from] + "."); return; }
        var doOne = function () { copyA(from, sc, set); saveSet(set); msg = "Analisa " + sc + " disalin dari " + SETTAB[from] + "."; toast(msg, "ok"); list(); };
        if (A()[sc]) conf("Analisa " + sc + " sudah ada di " + SETTAB[set] + ". Timpa dengan salinan?", { okLabel: "Timpa", danger: true }, doOne); else doOne();
      } else if (act === "cpall") {
        var f2 = g("srcset"), n2 = 0, sk = 0;
        Object.keys(AS[f2]).forEach(function (cc) { if (A()[cc]) sk++; else { copyA(f2, cc, set); n2++; } });
        if (!n2) { tell("Tidak ada analisa baru untuk disalin" + (sk ? " (" + sk + " sudah ada)." : ".")); return; }
        saveSet(set); msg = n2 + " analisa disalin dari " + SETTAB[f2] + (sk ? "; " + sk + " sudah ada dan dilewati." : "."); toast(msg, "ok"); list();
      } else if (act === "cpsel") {
        var ch = Object.keys(sel).filter(function (x) { return sel[x] && A()[x]; }), n3 = 0, sk3 = 0;
        ch.forEach(function (cc) { if (AS.PROYEK[cc]) sk3++; else { copyA(set, cc, "PROYEK"); n3++; } });
        if (n3) saveSet("PROYEK"); sel = {}; msg = n3 + " analisa disalin ke Analisa sendiri" + (sk3 ? "; " + sk3 + " sudah ada dan dilewati." : "."); toast(msg, n3 ? "ok" : "info"); list();
      } else if (act === "cpme") {
        var to = b.getAttribute("data-to"), cc2 = cur;
        if (to === "PUPR-REFRESH") { conf("Timpa analisa " + cc2 + " di AHSP RAP V1 dengan salinan terbaru dari PUPR (overhead 0)?", { okLabel: "Timpa", danger: true }, function () { if (!AS.PUPR[cc2]) { tell("Kode " + cc2 + " tidak ada di PUPR."); return; } copyA("PUPR", cc2, "DOING"); saveSet("DOING"); msg = "Disalin ulang dari PUPR."; detail(cc2); }); return; }
        var d2 = function () { copyA(set, cc2, "PROYEK"); saveSet("PROYEK"); msg = "Analisa " + cc2 + " disalin ke Analisa sendiri."; toast(msg, "ok"); detail(cc2); };
        if (AS.PROYEK[cc2]) conf("Analisa " + cc2 + " sudah ada di Analisa sendiri. Timpa?", { okLabel: "Timpa", danger: true }, d2); else d2();
      } else if (act === "selall") { $$("[data-sel]", ed).forEach(function (x) { sel[x.getAttribute("data-sel")] = true; }); list(); }
      else if (act === "selnone") { sel = {}; list(); }
      else if (act === "mkdoc") {
        var chosen = Object.keys(sel).filter(function (x) { return sel[x] && A()[x]; }).sort(function (a, b2) { return codeKey(a) < codeKey(b2) ? -1 : 1; });
        sv.flush(); var d = { set: set, cakupan: "terpilih", kode: chosen.join(", "), date: S.today() }; d.snapshot = snapAhsp(set, "terpilih", d.kode); d.total = d.snapshot.items.length;
        location.href = FM.createFrom("AHSP", { data: d }, "Dari " + chosen.length + " analisa terpilih (" + SETTAB[set] + ")");
      } else if (act === "addcomp") {
        var gi = +b.getAttribute("data-g"), r0 = H[GK[gi]][+b.getAttribute("data-i")];
        A()[cur].groups[gi].rows.push({ code: r0.code, name: r0.name, unit: r0.unit, koef: 0, price: +r0.price || 0, amount: 0 });
        sv.mark(); detail(cur); var rows = $$('tr[data-g="' + gi + '"] [data-k="koef"]', ed); if (rows.length) rows[rows.length - 1].focus();
      } else if (act === "delrow") { var tr = b.closest("tr"); A()[cur].groups[+tr.dataset.g].rows.splice(+tr.dataset.r, 1); sv.mark(); detail(cur); }
      else if (act === "apply") applyHsp();
      else if (act === "applyrap") applyRap();
      else if (act === "dup") {
        var nc = g("dupcode");
        if (!nc) { tell("Isi kode baru untuk salinan."); return; } if (A()[nc]) { tell("Kode " + nc + " sudah ada."); return; }
        A()[nc] = S.clone(A()[cur]); sv.mark(); sv.save(true); msg = "Salinan " + cur + " dibuat sebagai " + nc + "."; location.hash = "#" + set + ":" + encodeURIComponent(nc);
      } else if (act === "delA") {
        var uu = usageMap(set, R)[cur], un = uu ? uu.rab + uu.rap : 0;
        conf("Hapus analisa " + cur + " — " + A()[cur].name + " dari " + SETTAB[set] + "?" + (un ? "\n\n" + un + " item RAB/RAP masih memakai kode ini; kodenya akan menunjuk ke analisa yang tidak ada." : ""), { title: "Hapus analisa", okLabel: "Hapus", danger: true }, function () {
          delete A()[cur]; sv.mark(); sv.save(true); msg = "Analisa dihapus."; location.hash = "#" + set; route();
        });
      }
    });
    root.addEventListener("click", function (e) { if (e.target.closest(".dc-docs [data-act]")) flushAll(); }, true);
    onUndo(function () { load(); route(); });
    load(); route();
    return { route: route };
  }

  /* =====================================================
     RAB — editor bertingkat
     ===================================================== */
  function startRab(root, ed) {
    var rab, AS, H, open = [], q = "", msg = "", touched = false, chk = [];
    var sv = mk("rab", function () { C.recalcRab(rab); return rab; });
    function load() { rab = S.data("rab", sv.projectCode) || []; AS = { PUPR: S.ahsp("PUPR", sv.projectCode) || {}, PROYEK: S.ahsp("PROYEK", sv.projectCode) || {} }; H = S.harga(); touched = false; chk = C.rabCheck ? C.rabCheck(rab) : []; }
    function hspOf(code, st) { var a = (AS[st] || {})[code]; return a ? C.ahspPrice(a, H).total : 0; }
    function ahHref(st, code) { return "../ahsp/#" + st + ":" + encodeURIComponent(code); }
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
      var ro = !canEdit(), a = it.ahsp, st = setRab(it);
      var h = '<tr class="dc-item" data-i="' + ii + '">' + td(esc(it.wbs), "dc-w");
      if (ro) h += td(esc(it.group || "")) + td(esc(nm(it))) + td(esc(it.spec || "")) + td(esc(it.unit), "ctr") + td(nf(it.vol, 2), "num") + td(nf(it.hs), "num");
      else h += td(inp("group", it.group, "", 0, "Kelompok")) + td(inp("name", nm(it), "", 0, "Uraian")) + td(inp("spec", it.spec, "", 0, "Spesifikasi")) + td(inp("unit", it.unit, "dc-s", 0, "Satuan")) +
        td(inp("vol", it.vol, "dc-n", 1, "Volume")) + td(inp("hs", it.hs, "dc-n", 1, "Harga satuan"));
      h += td("", "num dc-j") + td("", "num dc-b");
      h += '<td class="dc-ahc">' + (ro ? esc((st === "PROYEK" ? "Sendiri " : "") + (a || "")) : '<select class="dc-in dc-ss" data-f="ahspSet" aria-label="Set AHSP"><option value="PUPR"' + (st === "PUPR" ? " selected" : "") + '>PUPR</option><option value="PROYEK"' + (st === "PROYEK" ? " selected" : "") + '>Sendiri</option></select><input class="dc-in dc-s" list="dl-ahsp-' + st + '" data-f="ahsp" value="' + esc(a || "") + '" aria-label="Kode AHSP">') + (a && AS[st][a] ? ' <a class="dc-lnk" href="' + ahHref(st, a) + '" title="Buka analisa ' + esc(a) + " di " + esc(SETTAB[st]) + '">↗</a>' : "") + "</td>";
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
        '<td><input class="dc-in dc-n" type="number" step="any" min="0" data-a="hs" placeholder="HS" aria-label="HS item baru"></td><td colspan="2"></td><td class="dc-ahc"><select class="dc-in dc-ss" data-a="ahspSet" aria-label="Set AHSP item baru"><option value="PUPR">PUPR</option><option value="PROYEK">Sendiri</option></select><input class="dc-in dc-s" list="dl-ahsp-PUPR" data-a="ahsp" placeholder="AHSP" aria-label="Kode AHSP item baru"></td>' +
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
      ["PUPR", "PROYEK"].forEach(function (st) { h += '<datalist id="dl-ahsp-' + st + '">' + Object.keys(AS[st]).sort(function (a, b) { return codeKey(a) < codeKey(b) ? -1 : 1; }).map(function (c) { return '<option value="' + esc(c) + '">' + esc(AS[st][c].name) + "</option>"; }).join("") + "</datalist>"; });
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
    function fillHs(it, code, st) {
      var p = Math.round(hspOf(code, st));
      if (!(p > 0 && p !== Math.round(+it.hs || 0))) return;
      conf("Isi harga satuan item ini dengan HSP analisa " + code + " (" + SETTAB[st] + ", Rp " + nf(p) + ")?" + (+it.hs ? "\nHS sekarang: Rp " + nf(it.hs) + "." : ""), { title: "Isi HS dari AHSP", okLabel: "Isi HS" }, function () { setHs(it, p); touched = true; sv.mark(); render(); });
    }

    ed.addEventListener("input", function (e) {
      var t = e.target;
      if (t.classList.contains("dc-q")) { q = t.value; filter(); return; }
      var f = t.getAttribute("data-f"), L;
      if (f || t.hasAttribute("data-sf") || t.hasAttribute("data-bf")) touched = true;
      if (f) {
        L = loc(t); if (!L.it) return;
        if (f === "vol") L.it.vol = num(t.value); else if (f === "hs") setHs(L.it, num(t.value));
        else if (f === "name") L.it.name = t.value; else if (f === "unit") L.it.unit = t.value; else if (f === "spec") L.it.spec = t.value || null; else if (f === "group") L.it.group = t.value; else if (f === "ahsp" || f === "ahspSet") return;
        paint(); sv.mark(); return;
      }
      if (t.hasAttribute("data-sf")) { L = loc(t); L.sec.name = t.value; sv.mark(); paintSum(); }
      else if (t.hasAttribute("data-bf")) { L = loc(t); L.sub.name = t.value; sv.mark(); }
    });
    ed.addEventListener("change", function (e) {
      var t = e.target;
      var f = t.getAttribute("data-f");
      if (f === "ahsp" || f === "ahspSet") {
        touched = true; var L = loc(t), tr = t.closest("tr"), inpA = $('[data-f="ahsp"]', tr);
        if (f === "ahspSet") L.it.ahspSet = t.value; else L.it.ahsp = t.value.trim();
        var st = setRab(L.it), code = L.it.ahsp; inpA.setAttribute("list", "dl-ahsp-" + st);
        var a = $(".dc-lnk", tr); if (a) a.remove();
        if (code && AS[st][code]) { inpA.insertAdjacentHTML("afterend", ' <a class="dc-lnk" href="' + ahHref(st, code) + '" title="Buka analisa">↗</a>'); fillHs(L.it, code, st); }
        else if (code) toast("Kode AHSP " + code + " belum ada di " + SETTAB[st] + " (buat dulu di halaman AHSP).", "info");
        paint(); sv.mark(); return;
      }
      if (t.getAttribute("data-a") === "ahspSet") { var rw = t.closest("tr"); $('[data-a="ahsp"]', rw).setAttribute("list", "dl-ahsp-" + t.value); }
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
          var nmv = $('[data-a="secname"]', ed).value.trim(); if (!nmv) { tell("Isi nama seksi."); return; }
          var ns = { no: roman(rab.length + 1), name: nmv.toUpperCase(), total: 0, subs: [{ no: "-", name: "", total: 0, items: [] }] }; rab.push(ns); open.push(ns); structural("Seksi " + ns.no + " ditambahkan."); break;
        }
        case "secdel": {
          var n = L.sec.subs.reduce(function (a, s) { return a + s.items.length; }, 0);
          conf("Hapus seksi " + L.sec.no + " — " + L.sec.name + " beserta " + n + " item (" + rp(L.sec.total) + ")?" + (n ? "\n\nKode WBS item itu tidak akan dipakai lagi; laporan lapangan yang merujuknya kehilangan acuan." : ""), { title: "Hapus seksi", okLabel: "Hapus", danger: true }, function () { rab.splice(L.si, 1); structural("Seksi dihapus."); }); break;
        }
        case "secup": if (swap(rab, L.si, -1)) structural(); break;
        case "secdn": if (swap(rab, L.si, 1)) structural(); break;
        case "subadd": {
          var sn = $('[data-a="subname"]', b.closest(".dc-addsub")).value.trim(); if (!sn) { tell("Isi nama sub."); return; }
          var first = L.sec.subs[0];
          if (L.sec.subs.length === 1 && first.no === "-") { first.no = "A"; if (!first.name) first.name = L.sec.name; }
          L.sec.subs.push({ no: "?", name: sn.toUpperCase(), total: 0, items: [] }); structural("Sub ditambahkan."); break;
        }
        case "subdel": {
          conf("Hapus sub " + L.sub.no + " — " + L.sub.name + " beserta " + L.sub.items.length + " item (" + rp(L.sub.total) + ")?", { title: "Hapus sub", okLabel: "Hapus", danger: true }, function () { L.sec.subs.splice(L.bi, 1); if (!L.sec.subs.length) L.sec.subs.push({ no: "-", name: "", total: 0, items: [] }); structural("Sub dihapus."); }); break;
        }
        case "subup": if (swap(L.sec.subs, L.bi, -1)) structural(); break;
        case "subdn": if (swap(L.sec.subs, L.bi, 1)) structural(); break;
        case "itup": if (swap(L.sub.items, L.ii, -1)) { sv.mark(); render(); } break;
        case "itdn": if (swap(L.sub.items, L.ii, 1)) { sv.mark(); render(); } break;
        case "itdel": {
          var u = usageOf(L.it.wbs);
          conf("Hapus item " + L.it.wbs + " — " + nm(L.it) + " (" + rp(L.it.jml) + ")?" + (u ? "\n\nKode ini dipakai di " + u + " dokumen lapangan; dokumen itu kehilangan acuan." : ""), { title: "Hapus item", okLabel: "Hapus", danger: true }, function () { L.sub.items.splice(L.ii, 1); msg = "Item " + L.it.wbs + " dihapus."; sv.mark(); render(); }); break;
        }
        case "itadd": {
          var row = b.closest("tr"), g = function (k) { return $('[data-a="' + k + '"]', row).value.trim(); };
          if (!g("name") || !g("unit")) { tell("Uraian dan satuan wajib diisi."); return; }
          var hs = g("hs") === "" ? 0 : num(g("hs")), code = g("ahsp"), ast = $('[data-a="ahspSet"]', row).value === "PROYEK" ? "PROYEK" : "PUPR";
          var it = { wbs: nextWbs(L.sec, L.sub, g("group")), name: g("name"), group: g("group") || "", spec: g("spec") || null, unit: g("unit"), vol: num(g("vol")), hsMaterial: 0, hsJasa: 0, hsRAP: hs, jmlRAP: 0, margin: 0, ahsp: code, ahspSet: ast, hs: hs, jml: 0, bobot: 0, plan: [] };
          var insert = function () {
            if (code && AS[ast][code] && !hs) fillHs(it, code, ast);
            var pos = L.sub.items.length; if (it.group) { for (var k = L.sub.items.length - 1; k >= 0; k--) if (L.sub.items[k].group === it.group) { pos = k + 1; break; } }
            L.sub.items.splice(pos, 0, it); if (open.indexOf(L.sec) < 0) open.push(L.sec);
            msg = "Item " + it.wbs + " ditambahkan."; sv.mark(); render();
          };
          if (code && !AS[ast][code]) conf("Kode AHSP " + code + " belum ada di " + SETTAB[ast] + ". Tetap dipakai?", { okLabel: "Tetap pakai" }, insert); else insert();
          break;
        }
      }
    });
    root.addEventListener("click", function (e) { if (e.target.closest(".dc-docs [data-act]")) flushAll(); }, true);
    onUndo(function () { load(); render(); });
    load(); if (rab.length === 1) open = [rab[0]]; render();
    return { route: function () {} };
  }

  /* =====================================================
     RAP — biaya pelaksanaan (RAPL) & margin
     ===================================================== */
  function rapStat(it) {
    var mar = (+it.jml || 0) - (+it.jmlRAP || 0), mp = it.jml ? mar / it.jml * 100 : 0;
    if (mar < 0) return ["bad", "Rugi"]; if (Math.abs(mar) < 0.5) return ["neutral", "Margin 0"]; if (mp < 10) return ["warn", "Tipis"]; return ["ok", "OK"];
  }
  function startRap(root, ed) {
    var rab, AS, H, q = "", fs = "", touched = false, chk = [], skippedNan = [];
    var sv = mk("rab", function () { C.recalcRab(rab); return rab; });
    function load() { rab = S.data("rab", sv.projectCode) || []; AS = ahspSets(sv.projectCode); H = S.harga(); touched = false; skippedNan = []; chk = C.rabCheck ? C.rabCheck(rab) : []; }
    function rapAcu(it) { var a = (AS[setRap(it)] || {})[rapCode(it)]; return a && !isEmptyA(a) ? C.ahspPrice(a, H).subtotal : 0; }
    function rapCell(it, ro) {
      var st = setRap(it), code = rapCode(it), ok = !!(AS[st] || {})[code];
      if (ro) return td(esc((st === "PROYEK" ? "Sendiri " : "Doing ") + (code || "—")), "ctr");
      return '<td class="dc-ahc"><select class="dc-in dc-ss" data-f="ahspRapSet" aria-label="Set AHSP RAP"><option value="DOING"' + (st === "DOING" ? " selected" : "") + '>Doing</option><option value="PROYEK"' + (st === "PROYEK" ? " selected" : "") + '>Sendiri</option></select><input class="dc-in dc-s" list="dl-rap-' + st + '" data-f="ahspRap" value="' + esc(code) + '" aria-label="Kode AHSP RAP">' +
        ' <button type="button" class="dc-x" data-act="rapone" title="Terapkan AHSP ini ke HS material/jasa RAPL item ini" aria-label="Terapkan AHSP ke RAP">↧</button>' + (ok ? ' <a class="dc-lnk" href="../ahsp/#' + st + ":" + encodeURIComponent(code) + '" title="Buka analisa">↗</a>' : "") + "</td>";
    }
    function applyOne(it) {
      var a = (AS[setRap(it)] || {})[rapCode(it)]; if (!a || isEmptyA(a)) return false;
      var sp = rapSplit(a, H);
      if (!isFinite(sp.hsMaterial) || !isFinite(sp.hsJasa) || sp.hsMaterial < 0 || sp.hsJasa < 0) return false;
      it.hsMaterial = sp.hsMaterial; it.hsJasa = sp.hsJasa;
      return true;
    }
    function rapAnomalies(its) {
      var out = [];
      (its || []).forEach(function (it) {
        var mat = +it.hsMaterial || 0, jasa = +it.hsJasa || 0, rap = +it.hsRAP || 0, rabHs = +it.hs || 0;
        if (!isFinite(mat) || !isFinite(jasa) || !isFinite(rap) || !isFinite(+it.jmlRAP || 0)) {
          out.push({ wbs: it.wbs, name: nm(it), reason: "Nilai NaN/tak hingga pada komponen HS RAP" });
        } else if (rabHs > 0 && rap > 50 * rabHs) {
          out.push({ wbs: it.wbs, name: nm(it), reason: "HS RAPL Rp " + nf(rap) + " melebihi 50× HS RAB (Rp " + nf(rabHs) + ", rasio " + nf(rap / rabHs, 1) + "×)" });
        }
      });
      return out;
    }
    function anomalyHtml(list, nanList) {
      if ((!list || !list.length) && (!nanList || !nanList.length)) return "";
      var h = '<div class="dc-warn notice" role="alert"><span class="badge badge--bad">Peringatan Anomali RAP</span> <strong>';
      if (list.length) h += list.length + " item memiliki HS RAPL tidak valid (NaN) atau melebihi 50× HS RAB. Periksa koefisien/satuan AHSP &amp; harga bahan.";
      else h += nanList.length + " item dilewati saat terapkan AHSP karena nilai NaN/tak hingga.";
      h += "</strong><ul>";
      list.slice(0, 12).forEach(function (c) { h += '<li><a href="#" data-go="' + esc(c.wbs) + '">' + esc(c.wbs) + "</a> " + esc(String(c.name).replace(/^-\s*/, "")) + " — " + esc(c.reason) + "</li>"; });
      if (list.length > 12) h += "<li>… dan " + (list.length - 12) + " item anomali lainnya.</li>";
      if (nanList && nanList.length) h += "<li>Dilewati (NaN/tak hingga): " + esc(nanList.slice(0, 8).map(function (x) { return x.wbs; }).join(", ")) + (nanList.length > 8 ? "…" : "") + "</li>";
      return h + "</ul></div>";
    }
    function agg(its) { var a = { rab: 0, rapl: 0 }; its.forEach(function (it) { var r = +it.jml || 0, p = +it.jmlRAP || 0; if (isFinite(r)) a.rab += r; if (isFinite(p)) a.rapl += p; }); a.mar = a.rab - a.rapl; a.mp = a.rab ? a.mar / a.rab * 100 : 0; return a; }
    function aggCells(a) { return td(nf(a.rab), "num") + td("", "") + td("", "") + td("", "") + td("", "") + td(nf(a.rapl), "num") + td(nf(a.mar), "num") + td(a.rab ? nf(a.mp, 1) + "%" : "", "num") + td("", "") + td("", "") + td("", ""); }
    function render() {
      var ro = !canEdit(), h = '<div data-bar></div><div data-sum></div>';
      h += '<div class="dc-tools"><input type="search" class="dc-q dc-in" placeholder="Cari kode WBS, uraian, kode AHSP…" aria-label="Cari item" value="' + esc(q) + '"><select class="dc-in dc-f" aria-label="Saring status"><option value="">Semua status</option><option value="Rugi">Rugi</option><option value="Tipis">Tipis</option><option value="Margin 0">Margin 0</option><option value="OK">OK</option></select></div>';
      h += '<p class="muted small"><strong>Rahasia internal — tidak untuk klien.</strong> Isi HS material dan HS jasa RAPL per item; HS RAPL = material + jasa, Jumlah RAPL = Vol × HS RAPL, Margin = Jumlah RAB − Jumlah RAPL. Kolom acuan AHSP hanya pembanding netral (biaya langsung analisa, tanpa overhead), bukan biaya proyek.</p>';
      if (!ro && rab.length) h += '<p><button type="button" class="btn btn--sm" data-act="rapall">Terapkan AHSP doing ke RAP (semua item)</button> <span class="muted small">Mengisi HS material (bahan) dan HS jasa (tenaga + peralatan) dari analisa yang dipilih per item; dikonfirmasi dulu. Kode bawaan = kode AHSP di RAB.</span></p>';
      if (!rab.length) h += '<p class="fx-emptylist">RAB masih kosong; isi dulu di <a href="../rab/">RAB</a>.</p>';
      else {
        h += '<div class="dc-twrap"><table class="dc-table dc-rap"><thead><tr><th>Kode WBS</th><th>Uraian</th><th>Sat</th><th class="num">Vol</th><th class="num">HS RAB</th><th class="num">Jumlah RAB</th><th>AHSP RAP (set · kode)</th><th class="num">HS material RAPL</th><th class="num">HS jasa RAPL</th><th class="num">HS RAPL</th><th class="num">Jumlah RAPL</th><th class="num">Margin (RAB−RAPL)</th><th class="num">Margin %</th><th class="num">Acuan AHSP (HS)</th><th class="num">RAPL vs acuan %</th><th>Status</th></tr></thead><tbody>';
        rab.forEach(function (s, si) {
          var its = []; s.subs.forEach(function (b) { b.items.forEach(function (it) { its.push(it); }); });
          h += '<tr class="dc-ag dc-ag-sec" data-as="' + si + '"><td class="ctr">' + esc(s.no) + "</td><td colspan=\"4\">" + esc(s.name) + "</td>" + aggCells(agg(its)) + "</tr>";
          s.subs.forEach(function (b, bi) {
            if (b.no !== "-") h += '<tr class="dc-ag" data-as="' + si + '" data-ab="' + bi + '"><td class="ctr">' + esc(b.no) + '</td><td colspan="4">' + esc(b.name) + "</td>" + aggCells(agg(b.items)) + "</tr>";
            b.items.forEach(function (it, ii) {
              h += '<tr class="dc-item" data-s="' + si + '" data-b="' + bi + '" data-i="' + ii + '" data-q="' + esc((it.wbs + " " + nm(it) + " " + (it.ahsp || "")).toLowerCase()) + '">' + td(esc(it.wbs), "dc-w") + td(esc(nm(it))) + td(esc(it.unit), "ctr") + td(nf(it.vol, 2), "num") + td(nf(it.hs), "num") + td(nf(it.jml), "num") +
                rapCell(it, ro) + td(ro ? nf(it.hsMaterial) : '<input class="dc-in dc-n" type="number" step="any" min="0" data-f="hsMaterial" value="' + esc(it.hsMaterial || "") + '" aria-label="HS material RAPL">', "num") +
                td(ro ? nf(it.hsJasa) : '<input class="dc-in dc-n" type="number" step="any" min="0" data-f="hsJasa" value="' + esc(it.hsJasa || "") + '" aria-label="HS jasa RAPL">', "num") + td("", "num dc-c1") + td("", "num dc-c2") + td("", "num dc-c3") + td("", "num dc-c4") +
                td("", "num dc-c5") + td("", "num dc-c6") + td("", "ctr dc-c7") + "</tr>";
            });
          });
        });
        h += "</tbody></table></div>";
      }
      ["DOING", "PROYEK"].forEach(function (st) { h += '<datalist id="dl-rap-' + st + '">' + Object.keys(AS[st]).sort(function (a, b) { return codeKey(a) < codeKey(b) ? -1 : 1; }).map(function (c) { return '<option value="' + esc(c) + '">' + esc(AS[st][c].name) + "</option>"; }).join("") + "</datalist>"; });
      ed.innerHTML = h; sv.bind($("[data-bar]", ed)); $(".dc-f", ed) && ($(".dc-f", ed).value = fs); paint(); filter();
    }
    function paint() {
      if (touched || sv.dirty || S.isEdited("rab", sv.projectCode)) C.recalcRab(rab);
      var all = [];
      $$("tr.dc-item", ed).forEach(function (tr) {
        var it = rab[+tr.dataset.s].subs[+tr.dataset.b].items[+tr.dataset.i]; all.push(it);
        var mar = (+it.jml || 0) - (+it.jmlRAP || 0), mp = it.jml ? mar / it.jml * 100 : 0, st = rapStat(it), ac = rapAcu(it);
        $(".dc-c1", tr).textContent = nf(it.hsRAP); $(".dc-c2", tr).textContent = nf(it.jmlRAP); $(".dc-c3", tr).textContent = nf(mar); $(".dc-c4", tr).textContent = it.jml ? nf(mp, 1) + "%" : "";
        $(".dc-c5", tr).textContent = ac ? nf(ac) : "—"; $(".dc-c6", tr).textContent = ac && it.hsRAP ? nf((it.hsRAP - ac) / ac * 100, 1) + "%" : "—";
        $(".dc-c7", tr).innerHTML = badge(st[0], st[1]); tr.setAttribute("data-st", st[1]);
      });
      $$("tr.dc-ag", ed).forEach(function (tr) {
        var s = rab[+tr.dataset.as], its = []; if (tr.dataset.ab != null) its = s.subs[+tr.dataset.ab].items; else s.subs.forEach(function (b) { its = its.concat(b.items); });
        var a = agg(its), cs = tr.children; cs[2].textContent = nf(a.rab); cs[7].textContent = nf(a.rapl); cs[8].textContent = nf(a.mar); cs[9].textContent = a.rab ? nf(a.mp, 1) + "%" : "";
      });
      var a = agg(all), el = $("[data-sum]", ed), neg = all.filter(function (i) { return rapStat(i)[0] === "bad"; }).length, anom = rapAnomalies(all);
      el.innerHTML = '<div class="dc-kpis"><div class="dc-kpi"><span>Σ Jumlah RAB</span><strong>' + rp(a.rab) + '</strong></div><div class="dc-kpi"><span>Σ Jumlah RAPL</span><strong>' + rp(a.rapl) + '</strong></div><div class="dc-kpi"><span>Margin kotor</span><strong>' + rp(a.mar) + '</strong></div><div class="dc-kpi"><span>Margin %</span><strong>' + (a.rab ? nf(a.mp, 2) + "%" : "—") + "</strong></div></div>" +
        (neg ? '<p>' + badge("bad", neg + " item rugi") + "</p>" : "") + anomalyHtml(anom, skippedNan) + (touched || sv.dirty || S.isEdited("rab", sv.projectCode) ? "" : warnHtml(chk)) + (canEdit() ? '<p><a class="btn btn--primary btn--sm" href="#RAP:new" data-act="newdoc">Buat dokumen RAP (persetujuan &amp; PDF)</a></p>' : "");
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
      if (f === "ahspRap" || f === "ahspRapSet") {
        if (f === "ahspRapSet") it.ahspRapSet = t.value; else it.ahspRap = t.value.trim();
        if (f === "ahspRapSet") { var ci = $('[data-f="ahspRap"]', tr); ci.setAttribute("list", "dl-rap-" + setRap(it)); }
        sv.mark(); paint(); return;
      }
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
      else if (act === "rapone") {
        var tr = b.closest("tr"), it = rab[+tr.dataset.s].subs[+tr.dataset.b].items[+tr.dataset.i];
        var a1 = (AS[setRap(it)] || {})[rapCode(it)], sp1 = a1 && !isEmptyA(a1) ? rapSplit(a1, H) : null;
        if (!sp1 || !isFinite(sp1.hsMaterial) || !isFinite(sp1.hsJasa)) { tell("AHSP " + (rapCode(it) || "(kode kosong)") + " belum ada, belum berisi koefisien, atau menghasilkan nilai NaN/tak hingga."); return; }
        var applySingle = function () {
          it.hsMaterial = sp1.hsMaterial; it.hsJasa = sp1.hsJasa;
          touched = true; if (!(+it.hsMaterial || 0) && !(+it.hsJasa || 0)) it.hsRAP = 0;
          $('[data-f="hsMaterial"]', tr).value = it.hsMaterial; $('[data-f="hsJasa"]', tr).value = it.hsJasa; paint(); sv.mark(); toast("HS material dan jasa item " + it.wbs + " diisi dari AHSP.", "ok");
        };
        if (+it.hs > 0 && (sp1.hsMaterial + sp1.hsJasa) > 50 * (+it.hs)) {
          conf("Peringatan anomali: HS RAPL hasil AHSP " + rapCode(it) + " (Rp " + nf(sp1.hsMaterial + sp1.hsJasa) + ") melebihi 50× HS RAB (Rp " + nf(+it.hs) + "). Tetap terapkan?", { title: "Peringatan anomali harga AHSP", okLabel: "Tetap terapkan", danger: true }, applySingle);
        } else applySingle();
      } else if (act === "rapall") {
        var ok = [], badNan = [], explosions = [], old = 0, nw = 0;
        allItems(rab).forEach(function (it) {
          var a = (AS[setRap(it)] || {})[rapCode(it)];
          if (!a || isEmptyA(a)) return;
          var sp = rapSplit(a, H), hsNew = sp.hsMaterial + sp.hsJasa, vol = +it.vol || 0;
          var extOld = vol * (+it.hsRAP || 0), extNew = vol * hsNew;
          if (!isFinite(sp.hsMaterial) || !isFinite(sp.hsJasa) || !isFinite(extNew) || sp.hsMaterial < 0 || sp.hsJasa < 0) {
            badNan.push(it);
            return;
          }
          ok.push(it);
          if (isFinite(extOld)) old += extOld;
          nw += extNew;
          if (+it.hs > 0 && hsNew > 50 * (+it.hs)) {
            explosions.push({ wbs: it.wbs, code: rapCode(it), hsNew: hsNew, hsRab: +it.hs });
          }
        });
        if (!ok.length) {
          tell(badNan.length ? "Semua item AHSP menghasilkan nilai NaN/tak hingga (" + badNan.length + " item). Periksa harga satuan & koefisien." : "Belum ada item dengan AHSP yang terisi koefisien. Periksa kolom AHSP RAP.");
          return;
        }
        var warnTxt = "";
        if (badNan.length) warnTxt += "\n\nCatatan: " + badNan.length + " item dengan nilai NaN/tak hingga akan dilewati.";
        if (explosions.length) warnTxt += "\n\nPERINGATAN ANOMALI: " + explosions.length + " item menghasilkan HS RAPL > 50× HS RAB (" + explosions.slice(0, 4).map(function (e2) { return e2.wbs + " (" + e2.code + ")"; }).join(", ") + (explosions.length > 4 ? "…" : "") + "). Periksa satuan/harga pada pustaka DHSP sebelum menyetujui.";
        conf("Terapkan AHSP ke " + ok.length + " dari " + allItems(rab).length + " item RAP?\n\nHS material dan jasa item itu diganti. Total RAPL: Rp " + nf(old) + " → Rp " + nf(nw) + " (" + (nw - old >= 0 ? "+" : "−") + "Rp " + nf(Math.abs(nw - old)) + ")." + warnTxt, { title: explosions.length ? "Peringatan anomali AHSP ke RAP" : "Terapkan AHSP doing ke RAP", okLabel: "Terapkan", danger: explosions.length > 0 }, function () {
          skippedNan = badNan.slice();
          ok.forEach(applyOne); touched = true; C.recalcRab(rab); sv.mark(); render();
          toast(ok.length + " item RAP diisi dari AHSP" + (explosions.length ? " (" + explosions.length + " item melebihi 50× RAB — lihat peringatan)." : "."), explosions.length ? "warn" : "ok");
        });
      }
    });
    root.addEventListener("click", function (e) { if (e.target.closest(".dc-docs [data-act]")) flushAll(); }, true);
    onUndo(function () { load(); render(); });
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
    var rab = S.data("rab") || []; if (S.isEdited("rab")) C.recalcRab(rab); var AS = ahspSets(), H = S.harga();
    function acu(it) { var a = (AS[setRap(it)] || {})[rapCode(it)]; return a && !isEmptyA(a) ? C.ahspPrice(a, H).subtotal : 0; }
    return { at: S.now(), total: C.rabTotal(rab), sections: rab.map(function (s) { return { no: s.no, name: s.name, subs: s.subs.map(function (b) { return { no: b.no, name: b.name,
      items: b.items.map(function (it) { return { wbs: it.wbs, name: nm(it), group: it.group || "", unit: it.unit, vol: it.vol, hs: it.hs, jml: it.jml, ahsp: it.ahsp || "", hsMaterial: it.hsMaterial || 0, hsJasa: it.hsJasa || 0, hsRAP: it.hsRAP || 0, jmlRAP: it.jmlRAP || 0, margin: it.margin || 0, acu: acu(it), rapSet: setRap(it), rapKode: rapCode(it) }; }) }; }) }; }) };
  }
  function snapAhsp(set, cak, kode) {
    set = ASETS.indexOf(set) >= 0 ? set : "PUPR";
    var A = S.ahsp(set) || {}, D = S.harga(), R = S.data("rab") || [], used = usageMap(set, R), cs = Object.keys(A);
    if (cak === "dipakai") cs = cs.filter(function (c) { return used[c]; });
    else if (cak === "terisi") cs = cs.filter(function (c) { return !isEmptyA(A[c]); });
    else if (cak === "terpilih") { var want = String(kode || "").split(/[\s,;]+/).filter(Boolean); cs = cs.filter(function (c) { return want.indexOf(c) >= 0; }); }
    cs.sort(function (a, b) { return codeKey(a) < codeKey(b) ? -1 : 1; });
    return { at: S.now(), set: set, setName: SETLONG[set], basis: (D && D.basis) || "", items: cs.map(function (c) {
      var a = A[c], p = C.ahspPrice(a, D);
      return { code: c, name: a.name, unit: a.unit, ohPct: a.ohPct, kosong: isEmptyA(a), subtotal: p.subtotal, ohAmount: p.ohAmount, total: p.total,
        groups: GK.map(function (k) {
          var g = (a.groups || []).filter(function (x) { return C.dhspGroup(x.name) === k; })[0] || { name: GAHSP[k], rows: [] }, sum = 0;
          var rows = (g.rows || []).map(function (r) { var hit = C.dhspFind(r.code, r.name, k, D), pr = hit ? +hit.price || 0 : +r.price || 0, am = r2((+r.koef || 0) * pr); sum += am; return { code: r.code, name: r.name, unit: r.unit, koef: +r.koef || 0, price: pr, amount: am }; });
          return { name: g.name, rows: rows, sum: r2(sum) };
        }) };
    }) };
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
          rows += "<tr>" + td(esc(it.wbs), "ctr") + td(esc(it.name), "ind1") + td(esc(it.unit), "ctr") + td(nf(it.vol, 2), "num") + td(nf(it.hs), "num") + td(nf(it.jml), "num") + td(esc((it.rapSet === "PROYEK" ? "Sendiri " : "Doing ") + (it.rapKode || "—")), "ctr") +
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
    var h = '<p class="report__note">Set analisa: <strong>' + esc(s.setName || "") + "</strong></p>" + (s.basis ? '<p class="report__note">Dasar harga: ' + esc(s.basis) + "</p>" : "");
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
  function dhspReportOld(doc) {
    var s = doc.data.snapshot, h = "", ks = s ? (doc.data.kelompok === "semua" ? GK : [doc.data.kelompok]) : [];
    if (!s) return '<p class="report__note">Snapshot kosong.</p>';
    if (s.basis) h += '<p class="report__note">Dasar harga: ' + esc(s.basis) + "</p>";
    ks.forEach(function (k, i) {
      var rows = (s[k] || []).map(function (r, j) { return "<tr>" + td(j + 1, "ctr") + td(esc(r.code), "ctr") + td(esc(r.name)) + td(esc(r.unit), "ctr") + td(nf(r.price, 2), "num") + td(esc(r.note)) + "</tr>"; }).join("");
      h += '<h3' + (i ? ' class="pb-before"' : "") + ">" + letter(i) + ". " + esc(GNAME[k].toUpperCase()) + "</h3>" + ((s[k] || []).length ? tbl(["No", "Kode", "Uraian", "Sat", "Harga satuan (Rp)", "Catatan"], nos(6), rows) : '<p class="report__note">Tidak ada baris.</p>');
    });
    return h + (doc.data.catatan ? '<p class="report__note"><strong>Catatan:</strong> ' + esc(doc.data.catatan).replace(/\n/g, "<br>") + "</p>" : "");
  }

  function dhspReport(doc) {
    var s = doc.data.snapshot; if (!s) return '<p class="report__note">Snapshot kosong.</p>';
    if (s.kel) return dhspReportOld(doc);
    var h = "", note = doc.data.catatan ? '<p class="report__note"><strong>Catatan:</strong> ' + esc(doc.data.catatan).replace(/\n/g, "<br>") + "</p>" : "";
    if (s.isi === "analisa") {
      var st = s.rinci || "PUPR", rows = (s.ana || []).map(function (a) {
        var g = (a.g || {})[st];
        return "<tr>" + td(esc(a.code), "ctr") + td(esc(a.name)) + td(esc(a.unit), "ctr") + SETS.map(function (k) { return td(a.p[k] != null ? nf(a.p[k], 2) : "—", "num"); }).join("") + td(g ? nf(g.bahan, 2) : "—", "num") + td(g ? nf(g.upah, 2) : "—", "num") + td(g ? nf(g.sewa, 2) : "—", "num") + "</tr>";
      }).join("");
      h += '<p class="report__note">Harga satuan pekerjaan (HSP) per analisa pada tiga set AHSP. Subtotal Bahan, Jasa, dan Sewa dari set ' + esc(SETLONG[st]) + ".</p>";
      h += (s.ana || []).length ? tbl(["Kode", "Uraian", "Sat", "HSP PUPR (Rp)", "HSP Doing (Rp)", "HSP Sendiri (Rp)", "Bahan (Rp)", "Jasa (Rp)", "Sewa (Rp)"], nos(9), rows) : '<p class="report__note">Tidak ada analisa terisi.</p>';
      return h + note;
    }
    if (s.basis) h += '<p class="report__note">Dasar harga: ' + esc(s.basis) + "</p>";
    var body = "";
    (s.secs || []).forEach(function (sec) {
      body += '<tr class="sec">' + td(esc(sec.no) + " — " + esc(sec.name), "", ' colspan="7"') + "</tr>";
      sec.items.forEach(function (it) {
        body += "<tr>" + td(esc(it.wbs), "ctr") + td(esc(it.name) + (it.kodeRab || it.kodeRap ? '<br><span class="report__note">AHSP RAB: ' + esc(it.kodeRab ? SETSHORT[it.setRab] + " " + it.kodeRab : "—") + " · RAP: " + esc(it.kodeRap ? SETSHORT[it.setRap] + " " + it.kodeRap : "—") + "</span>" : "")) + td(esc(it.unit), "ctr") + td(nf(it.vol, 2), "num") + td(nf(it.hsRab, 2) + (it.manRab ? "*" : ""), "num") + td(nf(it.hsRap, 2) + (it.manRap ? "*" : ""), "num") + td(nf(it.selisih, 2), "num") + "</tr>";
      });
    });
    h += (s.secs || []).length ? tbl(["Kode WBS", "Uraian pekerjaan", "Sat", "Volume", "HS RAB (Rp)", "HS RAP (Rp)", "Selisih (Rp)"], nos(7), body) + '<p class="report__note">HS RAB dari AHSP PUPR (atau set item); HS RAP dari AHSP doing (atau set item). * = item tanpa AHSP, memakai nilai di RAB/RAP. Selisih = HS RAB - HS RAP.</p>' : '<p class="report__note">RAB kosong pada snapshot ini.</p>';
    return h + note;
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

    sc = common("AHSP", "AHSP", snapAhsp, { take: function (d) { d.data.set = d.data.set || AH.set; d.data.snapshot = snapAhsp(d.data.set, d.data.cakupan || "dipakai", d.data.kode); d.data.total = d.data.snapshot.items.length; }, valid: function (d) { return d.data.snapshot && d.data.snapshot.items.length ? [] : ["Tidak ada analisa yang dipilih"]; } });
    sc.page = "perencanaan/ahsp/"; sc.reportTitle = "ANALISA HARGA SATUAN PEKERJAAN";  sc.orientation = "portrait"; sc.newLabel = "Buat dokumen AHSP";
    sc.intro = "Dokumen AHSP: snapshot analisa terpilih (atau semua yang dipakai RAB) dengan harga DHSP saat dibuat.";
    sc.list = [{ label: "Tanggal", get: function (d) { return F.dateShort(d.data.date); } }, { label: "Set", get: function (d) { return { PUPR: "PUPR", DOING: "RAP V1 (doing)", PROYEK: "Analisa sendiri" }[d.data.set] || "PUPR"; } }, { label: "Cakupan", get: function (d) { return { dipakai: "Dipakai", terisi: "Semua terisi", semua: "Semua analisa", terpilih: "Terpilih" }[d.data.cakupan] || ""; } }, { label: "Jumlah analisa", num: true, get: function (d) { return nf(d.data.total); } }];
    sc.summary = function (d) { return nf(d.data.total) + " analisa"; };
    sc.meta = function (d) { return [["SET AHSP", SETLONG[d.data.set] || "AHSP PUPR"], ["JUMLAH ANALISA", String(d.data.total || 0)]]; };
    sc.onChange = function (d, path) { if (path === "cakupan" || path === "kode" || path === "set") { d.data.snapshot = snapAhsp(d.data.set, d.data.cakupan, d.data.kode); d.data.total = d.data.snapshot.items.length; } };
    addFields(sc, [{ key: "set", label: "Set AHSP", type: "select", default: function () { return AH.set; }, options: ASETS.map(function (k) { return { value: k, label: SETLONG[k] }; }) },
      { key: "cakupan", label: "Analisa yang dicetak", type: "select", default: "dipakai", options: [{ value: "dipakai", label: "Semua yang dipakai (RAB/RAP)" }, { value: "terisi", label: "Semua analisa terisi" }, { value: "semua", label: "Semua analisa (termasuk kosong)" }, { value: "terpilih", label: "Kode terpilih saja" }] },
      { key: "kode", label: "Kode terpilih", type: "text", placeholder: "mis. 2.3.1, 2.1.1", help: "Pisahkan dengan koma; satu atau beberapa analisa. Dicentang juga bisa dari daftar di halaman AHSP.", show: function (d) { return d.data.cakupan === "terpilih"; } },
      { key: "jumlah", label: "Jumlah analisa pada snapshot", type: "computed", format: "number", calc: function (d) { return d.data.snapshot ? d.data.snapshot.items.length : 0; } },
      { key: "diambil", label: "Snapshot diambil", type: "computed", calc: function (d) { return d.data.snapshot ? F.time(d.data.snapshot.at) : ""; } }, noteField]);
    sc.report = ahspReport; FM.define(sc);

    sc = common("DHSP", "DHSP", snapDhsp, { take: function (d) { d.data.isi = d.data.isi || DR.mode; d.data.rinci = d.data.rinci || DR.st; d.data.snapshot = snapDhsp(d.data.isi, d.data.rinci); d.data.total = snapCount(d.data.snapshot); }, valid: function (d) { return d.data.total ? [] : ["Rekap DHSP kosong (RAB atau AHSP belum berisi)"]; } });
    sc.page = "perencanaan/dhsp/"; sc.reportTitle = "DAFTAR HARGA SATUAN PEKERJAAN (DHSP)"; sc.orientation = function (d) { return d.data.isi === "analisa" ? "landscape" : "portrait"; }; sc.newLabel = "Buat dokumen DHSP";
    sc.intro = "Dokumen DHSP: snapshot rekap harga satuan pekerjaan (per item RAB atau per analisa AHSP) yang dihitung dari AHSP saat dibuat.";
    var ISI = { item: "Per item RAB (A4 tegak)", analisa: "Per analisa AHSP (A4 mendatar)" };
    sc.list = [{ label: "Tanggal", get: function (d) { return F.dateShort(d.data.date); } }, { label: "Isi", get: function (d) { return ISI[d.data.isi] || "Daftar harga dasar (lama)"; } }, { label: "Jumlah baris", num: true, get: function (d) { return nf(d.data.total); } }];
    sc.summary = function (d) { return nf(d.data.total) + " baris"; };
    sc.meta = function (d) { return [["ISI", ISI[d.data.isi] || "Daftar harga dasar (lama)"], ["JUMLAH BARIS", String(d.data.total || 0)]]; };
    sc.onChange = function (d, path) { if (path === "isi" || path === "rinci") { d.data.snapshot = snapDhsp(d.data.isi, d.data.rinci); d.data.total = snapCount(d.data.snapshot); } };
    addFields(sc, [{ key: "isi", label: "Isi rekap", type: "select", default: function () { return DR.mode; }, options: [{ value: "item", label: ISI.item }, { value: "analisa", label: ISI.analisa }] },
      { key: "rinci", label: "Subtotal Bahan, Jasa, Sewa dari set", type: "select", default: function () { return DR.st; }, options: [{ value: "PUPR", label: SETLONG.PUPR }, { value: "DOING", label: SETLONG.DOING }, { value: "PROYEK", label: SETLONG.PROYEK }], show: function (d) { return d.data.isi === "analisa"; } },
      { key: "jumlah", label: "Jumlah baris pada snapshot", type: "computed", format: "number", calc: function (d) { return snapCount(d.data.snapshot); } },
      { key: "diambil", label: "Snapshot diambil", type: "computed", calc: function (d) { return d.data.snapshot ? F.time(d.data.snapshot.at) : ""; } }, noteField]);
    sc.report = dhspReport; FM.define(sc);
  })();

  /* ---------------- inisialisasi halaman ---------------- */
  var started = false;
  function init() {
    var root = $("[data-d3]"); if (!root || started) return; started = true;
    var key = root.getAttribute("data-d3"), ed = $('[data-dc="editor"]', root);
    var mod = { rab: startRab, rap: startRap, dhsp: startDhsp, harga: startHarga, ahsp: startAhsp }[key](root, ed);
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
