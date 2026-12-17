/* =========================================================
   D3 Perencanaan — biaya: DHSP, AHSP, RAB (kontrak/tender), RAP (acuan pelaksanaan + biaya tidak langsung), RAPL (realisasi lapangan)
   Editor web (data proyek `dhsp`, `ahsp`, `rab` lewat DAStore.data/setData) + dokumen persetujuan
   (DAForms: RAB, RAP, AHSP, DHSP = snapshot {snapshot, total}) + laporan PDF seragam.
   Halaman: perencanaan/{dhsp,ahsp,harga,rab,rap,rapl}/ — kerangka dibuat _build/build_d3_biaya.py
   Ekspor/impor Excel: DAImport (master-import.js) + DAXlsx (xlsx.js). BTL & RAPL dihitung di plus-biaya.js (DAPlus).
   Data AHSP/harga di halaman proyek = SALINAN PROYEK (DAStore.ahsp / harga); master perusahaan dipanggil lewat tombol "Panggil dari master".
   Mode master (halaman data/ahsp/#SET): editor AHSP yang sama terikat ke DAStore.masterAhsp / setMasterAhsp (flag MM).
   ========================================================= */
(function () {
  "use strict";
  var S = window.DAStore, F = S.fmt, esc = F.esc, C = window.DACalc, FM = window.DAForms;
  var DOCS = /^#(RAB|RAP|AHSP|DHSP|RPL):/;
  var GK = ["upah", "bahan", "sewa"];
  var GNAME = { upah: "Jasa (tenaga)", bahan: "Bahan", sewa: "Sewa alat" };
  var GAHSP = { upah: "TENAGA KERJA", bahan: "BAHAN", sewa: "PERALATAN" };
  var CHK = ["LH", "OPN", "MR", "PO", "LPI", "NCR", "CCO", "BYR", "BYT", "KAS", "MDR", "RPL", "HP", "MAR", "RFI"];
  if (S.registerPage) { S.registerPage("RPL", "konstruksi/rapl/"); S.registerPage("RAPL", "konstruksi/rapl/"); }

  /* ---------------- ekspor / impor Excel ---------------- */
  function IM() { return window.DAImport; }
  function P() { return window.DAPlus; }
  function pslug() { return IM() ? IM().slug(S.current() || "proyek") : "proyek"; }
  /* wadah panel impor di atas editor (tidak ikut terhapus saat editor dirender ulang) */
  function impMount(ed) { var m = ed.parentNode.querySelector('[data-dc="imp"]'); if (!m) { m = document.createElement("div"); m.setAttribute("data-dc", "imp"); ed.parentNode.insertBefore(m, ed); } return m; }
  function ioBar(imp, empty, o) { o = o || {}; return IM() ? IM().ioButtons({ imp: imp && canEdit(), expDisabled: empty, tpl: o.tpl, csv: o.csv }) : ""; }
  function csvSafe(rows) { return rows.map(function (r, i) { return i ? r.map(function (v) { return typeof v === "string" ? IM().cellOut(v) : v; }) : r; }); }
  function askP(msg, o) { return msg ? ask(msg, o) : Promise.resolve(true); }
  function skipNote(r) { return r.skipped ? '<p class="muted small">' + r.skipped + " baris contoh/catatan (diawali #) diabaikan.</p>" : ""; }
  /* tabel pratinjau: rows = [{st, cells:[html...]}] */
  function prevTable(heads, rows, onlyBad) {
    var STL = IM().STL, list = onlyBad ? rows.filter(function (r) { return r.st === "err" || r.st === "dup"; }) : rows, LIM = 300;
    return '<div class="dc-twrap mi-prev"><table class="dc-table"><thead><tr><th>Baris</th><th>Status</th>' + heads.map(function (x) { return "<th>" + x + "</th>"; }).join("") + "</tr></thead><tbody>" +
      (list.length ? list.slice(0, LIM).map(function (r) { var b = STL[r.st] || ["", ""]; return "<tr><td>" + r.line + '</td><td><span class="badge ' + b[1] + '">' + b[0] + "</span></td>" + r.cells.map(function (c) { return "<td>" + c + "</td>"; }).join("") + "</tr>"; }).join("") : '<tr><td colspan="' + (heads.length + 2) + '" class="dc-empty">Tidak ada baris.</td></tr>') +
      "</tbody></table></div>" + (list.length > LIM ? '<p class="muted small">Menampilkan ' + LIM + " dari " + nf(list.length) + " baris.</p>" : "");
  }

  /* ---------------- util ---------------- */
  function nf(n, d) { return F.num(n, d || 0); }
  function rp(n) { return "Rp " + F.num(Math.round(+n || 0), 0); }
  function num(v) { var x = parseFloat(String(v).replace(",", ".")); return isNaN(x) ? 0 : x; }
  function r2(x) { return Math.round((+x || 0) * 100) / 100; }
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function canEdit() { return MM ? S.canMaster() : S.atLeast("Team Leader"); }   // master: Head & CEO; proyek: Team Leader ke atas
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
  /* mengubah HS RAB; RAP ikut harga RAB selama belum diisi di RAP */
  function setHs(it, v) {
    v = +v || 0;
    if (((+it.hsMaterial || 0) + (+it.hsJasa || 0)) === 0 && (+it.hsRAP || 0) === (+it.hs || 0)) it.hsRAP = v;
    it.hs = v;
  }
  function warnHtml(chk) {
    if (!chk || !chk.length) return "";
    return '<div class="dc-warn notice" role="alert"><span class="badge badge--warn">Periksa data</span> <strong>' + chk.length + " item: HS RAP di Excel ≠ HS material + HS jasa;</strong> web memakai material + jasa saat disimpan." +
      '<ul>' + chk.map(function (c) { return '<li><a href="#" data-go="' + esc(c.wbs) + '">' + esc(c.wbs) + "</a> " + esc(String(c.name).replace(/^-\s*/, "")) + " — HS RAP Excel Rp " + nf(c.hsRAP) + " vs material + jasa Rp " + nf((+c.hsMaterial || 0) + (+c.hsJasa || 0)) + " (selisih Rp " + nf(Math.abs(c.selisih)) + ")</li>"; }).join("") + "</ul></div>";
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
  var MM = false;   // mode master (halaman data/ahsp/)
  var SETTAB = { PUPR: "AHSP PUPR CK", DKI: "AHSP Jakarta", RABSENDIRI: "AHSP sendiri (RAB)", DOING: "AHSP RAP do/ing", PROYEK: "AHSP Pelaksanaan analisis sendiri" };
  var SETLONG = SETTAB;
  var AH = { set: "PUPR" };
  var SETSHORT = { PUPR: "PUPR CK", DKI: "Jakarta", RABSENDIRI: "RAB sendiri", DOING: "RAP do/ing", PROYEK: "Sendiri" };
  var RABLIST = ["PUPR", "DKI", "RABSENDIRI", "PROYEK"], RAPLIST = ["DOING", "PROYEK"], RABDEFLIST = ["PUPR", "DKI", "RABSENDIRI"];
  /* kategori AHSP tambahan dari Master data (S.AHSP_META custom): ikut tab AHSP, pilihan set RAB/RAP, datalist, DHSP */
  function syncSets() {
    if (S.refreshAhspSets) S.refreshAhspSets();
    var base = { PUPR: 1, DKI: 1, RABSENDIRI: 1, DOING: 1, PROYEK: 1 };
    [ASETS, AGROUP[0].k, AGROUP[1].k, RABLIST, RAPLIST, RABDEFLIST].forEach(function (L) { for (var i = L.length - 1; i >= 0; i--) if (!base[L[i]]) L.splice(i, 1); });
    Object.keys(RABSET).forEach(function (k) { if (!base[k]) delete RABSET[k]; }); Object.keys(RAPSET).forEach(function (k) { if (!base[k]) delete RAPSET[k]; });
    (S.PSETS || []).forEach(function (k) {
      var m = (S.AHSP_META || {})[k]; if (!m || !m.custom) return;
      SETTAB[k] = m.label; SETSHORT[k] = m.short || k; ASETS.push(k);
      if (m.purpose === "RAP") { AGROUP[1].k.push(k); RAPLIST.push(k); RAPSET[k] = 1; }
      else { AGROUP[0].k.push(k); RABLIST.push(k); RABDEFLIST.push(k); RABSET[k] = 1; }
    });
  }
  syncSets();
  if (S.on) S.on("lib", function (e) { if (e && (e.name === "ahsp:index" || e.name === "*")) syncSets(); });
  function ahspSets(proj) { var o = {}; ASETS.forEach(function (k) { o[k] = (MM ? S.masterAhsp(k) : S.ahsp(k, proj)) || {}; }); return o; }
  function hashDec(keepHash) { try { return decodeURIComponent(keepHash ? location.hash : location.hash.slice(1)); } catch (e) { return ""; } }
  function HG() { return MM ? S.masterHarga() : S.harga(); }
  function setRab(it) { return RABSET[it.ahspSet] ? it.ahspSet : "PUPR"; }
  function totalAhsp(AS) { var n = 0; ASETS.forEach(function (k) { n += Object.keys(AS[k] || {}).length; }); return n; }
  function fromDate(iso) { return iso ? F.dateShort(String(iso).slice(0, 10)) : ""; }
  /* lencana asal analisa di proyek + penanda beda dengan master */
  function srcBadge(a, set) {
    var sr = a && a.src; if (MM || !sr) return "";
    return '<span class="badge badge--neutral" title="Disalin dari pustaka master">dari master ' + esc(SETSHORT[sr.set === "ANALISIS" ? "PROYEK" : sr.set] || sr.set || "") + (sr.at ? " · " + esc(fromDate(sr.at)) : "") + "</span>";
  }
  var MDC = {};   // cache set master per render (direset di awal list()/detail())
  function masterDiff(a, set, code) {   // "same" | "diff" | "gone" | "" (bukan salinan master)
    if (MM || !a || !a.src) return "";
    var M = MDC[set] || (MDC[set] = S.masterAhsp(set) || {}), m = M[code]; if (!m) return "gone";
    return S.ahspSame(m, a) ? "same" : "diff";
  }
  function diffBadge(d) { return d === "diff" ? ' <span class="badge badge--warn" title="Versi master berbeda dari salinan di proyek">master berubah</span>' : d === "gone" ? ' <span class="badge badge--neutral" title="Analisa ini sudah tidak ada di master">tidak di master</span>' : ""; }
  function emptyAhspHint(extra) { return '<p class="fx-emptylist">Belum ada AHSP di proyek ini — panggil dari master.' + (extra || "") + "</p>"; }
  function RABOPT(st) { return RABLIST.map(function (k) { return '<option value="' + k + '"' + (st === k ? " selected" : "") + ">" + esc(SETSHORT[k]) + "</option>"; }).join(""); }
  function setRap(it) { return RAPSET[it.ahspRapSet] ? it.ahspRapSet : "DOING"; }
  function RAPOPT(st) { return RAPLIST.map(function (k) { return '<option value="' + k + '"' + (st === k ? " selected" : "") + ">" + esc(k === "DOING" ? "Doing" : k === "PROYEK" ? "Sendiri" : SETSHORT[k]) + "</option>"; }).join(""); }
  function rapCode(it) { return it.ahspRap || it.ahsp || ""; }
  /* kode AHSP diketik di RAB/RAP tetapi belum ada di proyek: salin otomatis dari master (plus analisa penunjangnya)
     agar RAB, RAP, Kalender, dan Permintaan Material memakai analisa yang sama. cb(true) bila tersalin. */
  function autoPull(st, code, proj, cb) {
    if (!code || !S.pullAhsp || !S.atLeast("Team Leader")) { cb(false); return; }
    S.loadLibs([st === "PROYEK" ? "ahsp:ANALISIS" : "ahsp:" + st]).then(function () {
      var M = S.masterAhsp(st) || {};
      if (!M[code]) { cb(false); return; }
      var r = S.pullAhsp(st, [code], {}, proj);
      cb(!!(r.added || r.linked));
    }, function () { cb(false); });
  }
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
  /* AHSP doing → HS RAP: material = bahan; jasa = tenaga + peralatan; overhead (bila ada) dibagi sebanding */
  function rapSplit(a, H) {
    var g = groupSums(a, H), oh = +a.ohPct || 0, f = isFinite(oh) ? 1 + oh / 100 : 1;
    var mat = g.bahan * f, jasa = (g.upah + g.sewa) * f;
    return {
      hsMaterial: isFinite(mat) ? Math.round(mat) : NaN,
      hsJasa: isFinite(jasa) ? Math.round(jasa) : NaN
    };
  }

  /* ---------------- modal: panggil AHSP dari master ke proyek ---------------- */
  function pullAhspModal(startSet, done) {
    var cur = startSet || "PUPR", sel = {}, q = "";
    function body() {
      return '<div class="dc-pull"><label class="dc-lab" for="pl-set">Set master</label><select id="pl-set" class="dc-in" data-pl="set">' +
        ASETS.map(function (k) { return '<option value="' + k + '"' + (cur === k ? " selected" : "") + ">" + esc(SETTAB[k]) + " (" + nf(Object.keys(S.masterAhsp(k)).length) + ")</option>"; }).join("") + "</select>" +
        '<input type="search" class="dc-in dc-q" data-pl="q" placeholder="Cari kode atau uraian…" aria-label="Cari analisa master">' +
        '<label class="dc-chk"><input type="checkbox" data-pl="all"> Pilih semua yang tampil</label>' +
        '<div class="dc-pulllist" data-pl="list"></div>' +
        '<label class="dc-chk"><input type="checkbox" data-pl="ow"> Timpa yang sudah ada di proyek</label>' +
        '<p class="muted small" data-pl="info"></p></div>';
    }
    function list(w) {
      var M = S.masterAhsp(cur), P = S.ahsp(cur), s = q.trim().toLowerCase(), h = "", n = 0;
      Object.keys(M).sort(function (a, b) { return codeKey(a) < codeKey(b) ? -1 : 1; }).forEach(function (c) {
        if (s && (c + " " + M[c].name).toLowerCase().indexOf(s) < 0) return; n++;
        h += '<label class="dc-pullrow"><input type="checkbox" data-pl="c" data-c="' + esc(c) + '"' + (sel[c] ? " checked" : "") + '><strong>' + esc(c) + "</strong><span>" + esc(M[c].name) + ' <span class="muted">' + esc(M[c].unit || "") + "</span></span>" + (P[c] ? '<span class="badge badge--neutral">sudah ada</span>' : "") + "</label>";
      });
      $('[data-pl="list"]', w).innerHTML = h || '<p class="muted small">' + (Object.keys(M).length ? "Tidak ada yang cocok." : "Set master ini masih kosong.") + "</p>";
      info(w);
    }
    function info(w) { var n = Object.keys(sel).filter(function (c) { return sel[c]; }).length; $('[data-pl="info"]', w).textContent = n + " analisa dipilih."; }
    var p = DAUI.modal({ title: "Panggil AHSP dari master", body: body(), wide: true, dismiss: null, buttons: [{ label: "Batal", value: null }, { label: "Panggil ke proyek", primary: true, value: function (w) {
      var codes = Object.keys(sel).filter(function (c) { return sel[c]; });
      if (!codes.length) { info(w); $('[data-pl="info"]', w).textContent = "Pilih minimal satu analisa."; return undefined; }
      var r = S.pullAhsp(cur, codes, { overwrite: $('[data-pl="ow"]', w).checked });
      if (r.denied) { $('[data-pl="info"]', w).textContent = "Hanya Team Leader ke atas yang dapat memanggil dari master."; return undefined; }
      return { set: cur, r: r };
    } }] });
    var w = $$(".ui-modal").pop();
    if (w) {
      list(w);
      w.addEventListener("change", function (e) {
        var t = e.target, k = t.getAttribute("data-pl");
        if (k === "set") { cur = t.value; sel = {}; q = ""; $('[data-pl="q"]', w).value = ""; $('[data-pl="all"]', w).checked = false; list(w); }
        else if (k === "c") { sel[t.getAttribute("data-c")] = t.checked; info(w); }
        else if (k === "all") { $$('[data-pl="c"]', w).forEach(function (x) { x.checked = t.checked; sel[x.getAttribute("data-c")] = t.checked; }); info(w); }
      });
      w.addEventListener("input", function (e) { if (e.target.getAttribute("data-pl") === "q") { q = e.target.value; list(w); } });
    }
    p.then(function (res) {
      if (!res) return;
      var r = res.r, t = r.added + " ditambahkan" + (r.overwritten ? ", " + r.overwritten + " ditimpa" : "") + (r.skipped ? ", " + r.skipped + " dilewati (sudah ada)" : "") + ".";
      toast(t, r.added + r.overwritten ? "ok" : "info"); if (done) done(res.set, t);
    });
  }
  /* modal: panggil harga dasar kota ke proyek */
  function pullHargaModal(done) {
    var cities = S.masterHargaIndex();
    var opts = '<option value="DEFAULT">' + esc(S.kotaLabel("DEFAULT")) + " · bawaan — " + nf(S.hargaCount(S.masterHarga())) + " baris</option>" +
      cities.map(function (c) { return '<option value="' + esc(c.kode) + '"' + (c.n ? "" : " disabled") + ">" + esc(c.nama) + (c.provinsi ? ", " + esc(c.provinsi) : "") + (c.n ? " — " + nf(c.n) + " baris" : " — kosong, data menyusul") + "</option>"; }).join("");
    var p = DAUI.modal({ title: "Panggil harga dasar kota", wide: false, dismiss: null,
      body: '<div class="dc-pull"><label class="dc-lab" for="ph-kota">Kota</label><select id="ph-kota" class="dc-in" data-ph="kota">' + opts + "</select>" +
        '<fieldset class="dc-fs"><legend class="dc-lab">Tambahan harga lokasi (%)</legend><p class="muted small">Untuk lokasi yang lebih mahal (ongkos angkut, daerah terpencil). Harga kota dikali (1 + %) saat dipanggil. Kosongkan bila tidak ada.</p>' +
        '<div class="dc-addgrid"><label>Bahan<input class="dc-in" data-ph="tb-bahan" inputmode="decimal" placeholder="0"></label><label>Upah<input class="dc-in" data-ph="tb-jasa" inputmode="decimal" placeholder="0"></label><label>Sewa alat<input class="dc-in" data-ph="tb-sewa" inputmode="decimal" placeholder="0"></label></div></fieldset>' +
        '<fieldset class="dc-fs"><legend class="dc-lab">Cara</legend><label class="dc-chk"><input type="radio" name="ph-mode" value="merge" checked> Gabung: tambah yang belum ada, perbarui harga kode yang sama</label>' +
        '<label class="dc-chk"><input type="radio" name="ph-mode" value="replace"> Ganti seluruh harga proyek</label></fieldset>' +
        '<p class="muted small">Harga di proyek ini menjadi salinan sendiri; perubahan master tidak ikut otomatis.</p><p class="dc-msg" data-ph="err" hidden role="alert"></p></div>',
      buttons: [{ label: "Batal", value: null }, { label: "Panggil harga", primary: true, value: function (w) {
        var kota = $('[data-ph="kota"]', w).value, mode = ($('input[name="ph-mode"]:checked', w) || {}).value || "merge", err = $('[data-ph="err"]', w);
        var tb = {}; ["bahan", "jasa", "sewa"].forEach(function (g) { tb[g] = num($('[data-ph="tb-' + g + '"]', w).value || "0"); });
        function run() {
          return S.pullHarga(kota, { mode: mode, tambahan: tb }).then(function (r) {
            if (!r.ok) { err.textContent = r.reason || "Gagal menyimpan."; err.hidden = false; return undefined; }
            return { kota: kota, mode: mode, r: r };
          });
        }
        if (mode === "replace" && S.hargaCount(S.harga())) {
          return Promise.resolve(DAUI.confirm("Ganti seluruh harga proyek (" + nf(S.hargaCount(S.harga())) + " baris) dengan harga kota ini? Harga yang sudah disunting di proyek akan hilang.", { title: "Ganti harga proyek", okLabel: "Ganti", danger: true }))
            .then(function (ok) { return ok ? run() : undefined; });
        }
        return run();
      } }] });
    var pw = $$(".ui-modal").pop();
    if (pw) {   // kota dengan "tambahan kota" di master: isi otomatis tambahan bahan/upah/sewa
      var fillTb = function () { var k = $('[data-ph="kota"]', pw).value, c = cities.filter(function (x) { return x.kode === k; })[0], v = c && +c.tambahan ? String(c.tambahan).replace(".", ",") : "";
        ["bahan", "jasa", "sewa"].forEach(function (g) { $('[data-ph="tb-' + g + '"]', pw).value = v; }); };
      pw.addEventListener("change", function (e) { if (e.target.getAttribute("data-ph") === "kota") fillTb(); });
    }
    p.then(function (res) {
      if (!res) return; var r = res.r;
      var t = "Harga " + S.kotaLabel(res.kota) + " dipanggil: " + nf(r.count) + " baris" + (res.mode === "merge" ? " (" + r.added + " ditambah, " + r.updated + " diperbarui)" : "") + (r.tambahan ? " dengan tambahan lokasi" : "") + ".";
      toast(t, "ok"); if (done) done(t);
    });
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
    var hasDanger = (isHead() && canReset && ed) || this.canDel();
    this.el.innerHTML = '<div class="dc-bar"><span class="badge badge--' + (ed ? "info" : "neutral") + '">' + (ed ? "Disunting di web" : (this.o.baseLabel || (S.hasBase(this.projectCode) ? "Sesuai data Excel" : "Belum ada data tersimpan"))) + "</span>" +
      '<span class="dc-saved" aria-live="polite">' + esc(this.msg) + '</span><span class="dc-spacer"></span>' +
      (canEdit() ? '<button type="button" class="btn btn--sm" data-act="save">Simpan</button>' : '<span class="muted small">Hanya baca untuk peran Anda</span>') +
      (hasDanger ? '<span class="fx-act-sep" aria-hidden="true"></span>' : "") +
      (isHead() && canReset && ed ? '<button type="button" class="btn btn--sm btn--danger" data-act="reset">' + (this.o.resetLabel || "Kembalikan ke data Excel") + "</button>" : "") +
      (this.canDel() ? '<button type="button" class="btn btn--sm btn--danger" data-act="del">' + esc(this.o.del.label) + "</button>" : "") + "</div>";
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
  /* Hapus seluruh data bagian ini (mis. RAB) — hanya CEO; server juga menolak peran lain. */
  Saver.prototype.canDel = function () { return !!(this.o.del && S.atLeast("CEO") && this.o.del.has()); };
  Saver.prototype.remove = function (after) {
    var me = this;
    if (!this.canDel()) return;
    conf(this.o.del.confirm, { title: this.o.del.label, okLabel: "Hapus", danger: true }, function () {
      clearTimeout(me.t); me.dirty = false; S.resetData(me.key, me.projectCode); me.msg = "Dihapus " + tm(); after();
      toast(me.o.del.done, "ok");
    });
  };
  Saver.prototype.reset = function (after) {
    var me = this;
    if (!isHead()) return;
    conf("Kembalikan " + (this.o.noun || this.key.toUpperCase()) + " ke " + (this.o.resetTo || "data Excel") + "? Semua suntingan di web untuk bagian ini akan hilang.", { title: "Kembalikan ke bawaan", okLabel: "Kembalikan", danger: true }, function () {
      clearTimeout(me.t); me.dirty = false; if (me.o.reset) me.o.reset(me.projectCode); else S.resetData(me.key, me.projectCode); me.msg = "Dikembalikan " + tm(); after();
    });
  };
  /* laptop: Enter / Shift+Enter pindah ke sel sama di baris bawah / atas (seperti spreadsheet); Ctrl+↑/↓ sama */
  document.addEventListener("keydown", function (e) {
    var t = e.target, down;
    if (!t || !t.matches || !t.matches(".dc-table td input:not([type=checkbox])") || e.isComposing) return;
    if (e.key === "Enter" && !e.altKey) down = !e.shiftKey; else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && (e.ctrlKey || e.metaKey)) down = e.key === "ArrowDown"; else return;
    var td = t.closest("td"), tr = td.parentNode, idx = td.cellIndex, f = t.getAttribute("data-f"), nx = tr;
    while ((nx = down ? nx.nextElementSibling : nx.previousElementSibling)) {
      var c = nx.cells[idx], inp = c && (f ? c.querySelector('input[data-f="' + f + '"]') : c.querySelector("input:not([type=checkbox])"));
      if (inp && !inp.disabled) { e.preventDefault(); inp.focus(); if (inp.select) inp.select(); return; }
    }
  });
  var SAVERS = [];
  function flushAll() { SAVERS.forEach(function (s) { s.flush(); }); }
  window.addEventListener("beforeunload", flushAll);
  window.addEventListener("da:before-project-switch", flushAll);
  function mk(key, get, opt) { var s = new Saver(key, get, opt); SAVERS.push(s); return s; }
  function onUndo(fn) {
    function h(e) { if (e && e.undo) fn(); }
    S.on("data", h); S.on("lib", h);
    // Pustaka besar (AHSP master, harga kota, material riil) bisa tiba SETELAH editor digambar:
    // muat ulang tampilan saat pustaka selesai dimuat, kecuali ada suntingan yang belum tersimpan.
    var tm = null;
    S.on("lib", function (e) {
      if (!e || !e.loaded) return;
      if (SAVERS.some(function (s) { return s.dirty; })) return;
      clearTimeout(tm); tm = setTimeout(fn, 30);   // beberapa pustaka tiba berdekatan: gambar ulang sekali
    });
  }

  /* ---------------- satuan seragam & perkiraan tenaga kerja ---------------- */
  var STD_UNITS = ["m²", "m³", "m¹", "m", "kg", "ton", "bh", "unit", "titik", "set", "Ls", "OH", "jam", "hari", "bln", "btg", "lbr", "sak", "ltr", "pcs", "paket"];
  function unitSelect(val, attr, label, cls) {
    var v = String(val == null ? "" : val).trim();
    var list = STD_UNITS.slice();
    if (v && list.indexOf(v) < 0) list.unshift(v);
    return '<select class="dc-in ' + (cls || "") + '" ' + attr + ' aria-label="' + esc(label || "Satuan") + '">' +
      '<option value="">— Sat —</option>' +
      list.map(function (u) { return '<option value="' + esc(u) + '"' + (u === v ? " selected" : "") + ">" + esc(u) + "</option>"; }).join("") +
      "</select>";
  }
  function calcLaborEstimate(rab, AS, H) {
    var byRole = {}, order = [], totalOh = 0, totalCost = 0, matchedItems = 0, totalItems = 0;
    var weeks = (S.data("weeks") || []).length || (S.project() || {}).weeks || 12;
    var dpw = 6;
    try { var sd = +localStorage.getItem("da_labor_dpw"); if (sd >= 5 && sd <= 7) dpw = sd; } catch (e) {}
    var weeklyOh = [];
    for (var wi = 0; wi < weeks; wi++) weeklyOh.push(0);
    (rab || []).forEach(function (sec) {
      (sec.subs || []).forEach(function (sub) {
        (sub.items || []).forEach(function (it) {
          totalItems++;
          var vol = +it.vol || 0;
          if (!(vol > 0) || !it.ahsp) return;
          var st = setRab(it);
          var a = (AS[st] || {})[it.ahsp] || (AS.PUPR || {})[it.ahsp] || (AS.PROYEK || {})[it.ahsp];
          if (!a || !Array.isArray(a.groups)) return;
          var upahGrp = a.groups.filter(function (g) { return C.dhspGroup(g.name) === "upah"; })[0];
          if (!upahGrp || !Array.isArray(upahGrp.rows) || !upahGrp.rows.length) return;
          var itemOh = 0, pArr = Array.isArray(it.plan) ? it.plan : [];
          var pSum = pArr.reduce(function (acc, v) { return acc + (+v || 0); }, 0);
          upahGrp.rows.forEach(function (r) {
            var k = +r.koef || 0;
            if (!(k > 0)) return;
            var oh = vol * k;
            var hit = C.dhspFind(r.code, r.name, "upah", H);
            var pr = hit ? (+hit.price || 0) : (+r.price || 0);
            var cost = oh * pr;
            var rk = (r.code || r.name || "Tenaga").trim();
            if (!byRole[rk]) { byRole[rk] = { code: r.code || "", name: r.name || rk, oh: 0, cost: 0 }; order.push(rk); }
            byRole[rk].oh += oh;
            byRole[rk].cost += cost;
            if (pSum > 0) {
              pArr.forEach(function (pv, idx) { if (idx < weeks && +pv > 0) weeklyOh[idx] += oh * ((+pv) / pSum); });
            }
            itemOh += oh; totalOh += oh; totalCost += cost;
          });
          if (itemOh > 0) matchedItems++;
        });
      });
    });
    var workDays = Math.max(1, weeks * dpw);
    var avgWorkers = totalOh / workDays;
    var peakOh = 0, peakW = 0;
    weeklyOh.forEach(function (v, idx) { if (v > peakOh) { peakOh = v; peakW = idx + 1; } });
    var peakWorkers = peakOh > 0 ? (peakOh / dpw) : avgWorkers;
    var rows = order.map(function (k) {
      var r = byRole[k]; r.avgDay = r.oh / workDays; return r;
    }).sort(function (a, b) { return b.oh - a.oh; });
    return { rows: rows, totalOh: totalOh, totalCost: totalCost, avgWorkers: avgWorkers, peakWorkers: peakWorkers, peakW: peakW, weeks: weeks, dpw: dpw, matchedItems: matchedItems, totalItems: totalItems };
  }

  /* =====================================================
     Bahan, Jasa & Sewa (halaman harga/) — satu pustaka harga untuk SEMUA set AHSP
     ===================================================== */
  var DH = { tab: "bahan" };
  var TABS = ["bahan", "upah", "sewa"];
  function startHarga(root, ed) {
    var dh, SA, q = "", uf = "all", pg = 0, PAGE = 50, hl = "", msg = "";
    var sv = mk("harga", function () { return dh; }, { edited: function (pc) { return S.isEdited("harga", pc); }, baseLabel: "Belum ada harga proyek", canReset: function () { return false; },
      set: function (v, pc) { return S.setData("dhsp", v, pc); } });
    function load() {
      dh = S.harga(); GK.forEach(function (k) { dh[k] = dh[k] || []; }); dh.upah = dh.jasa = dh.upah || dh.jasa || []; dh.basis = dh.basis || ""; SA = ahspSets();
    }
    function useMap() {
      var m = {};
      ASETS.forEach(function (st) { Object.keys(SA[st]).forEach(function (c) { (SA[st][c].groups || []).forEach(function (g) { var k = C.dhspGroup(g.name) + "|"; (g.rows || []).forEach(function (r) { var e = m[k + r.code] = m[k + r.code] || { n: 0 }; e.n++; e[st] = (e[st] || 0) + 1; }); }); }); });
      return m;
    }
    function useTxt(e) { return e ? ASETS.filter(function (s) { return e[s]; }).map(function (s) { return SETSHORT[s] + " " + e[s]; }).join(" · ") : ""; }
    function hargaTotal() { return GK.reduce(function (a, k) { return a + dh[k].length; }, 0); }
    function filtered(use) {
      var rows = dh[DH.tab], s = q.trim().toLowerCase(), out = [];
      rows.forEach(function (r, i) {
        if (s && (r.code + " " + r.name + " " + (r.unit || "") + " " + (r.note || "")).toLowerCase().indexOf(s) < 0) return;
        var isUsed = !!(use && use[DH.tab + "|" + r.code]);
        if (uf === "used" && !isUsed) return;
        if (uf === "unused" && isUsed) return;
        out.push(i);
      });
      return out;
    }
    function applyCityQuick(kota, tbObj, mode) {
      sv.flush();
      S.pullHarga(kota, { mode: mode || "merge", tambahan: tbObj || {} }).then(function (r) {
        if (!r || !r.ok) { tell((r && r.reason) || "Gagal memuat harga kota " + S.kotaLabel(kota) + "."); return; }
        load();
        msg = "Harga proyek diperbarui ke kota " + S.kotaLabel(kota) + ": " + nf(r.count) + " baris (" + r.added + " ditambah, " + r.updated + " diperbarui). Semua AHSP & DHSP otomatis mengikuti.";
        toast("Harga kota " + S.kotaLabel(kota) + " diterapkan.", "ok");
        render();
      });
    }
    function render() {
      var ro = !canEdit(), use = useMap(), idx = filtered(use), pages = Math.max(1, Math.ceil(idx.length / PAGE));
      if (pg >= pages) pg = pages - 1; if (pg < 0) pg = 0;
      var rows = dh[DH.tab], show = idx.slice(pg * PAGE, pg * PAGE + PAGE);
      var cities = S.masterHargaIndex ? S.masterHargaIndex() : [];
      var curKota = (dh.src && dh.src.kota) ? dh.src.kota : "DEFAULT";
      var curTb = (dh.src && dh.src.tambahan) ? dh.src.tambahan : { bahan: 0, jasa: 0, sewa: 0 };
      var usedTotal = 0;
      GK.forEach(function (k) { (dh[k] || []).forEach(function (r) { if (use[k + "|" + r.code]) usedTotal++; }); });

      var h = '<div data-bar></div>';
      h += '<div class="dc-kpis">' +
        '<div class="dc-kpi"><span>Kota harga aktif</span><strong>' + esc(S.kotaLabel(curKota)) + '</strong></div>' +
        '<div class="dc-kpi"><span>Total komponen</span><strong>' + nf(hargaTotal()) + ' baris</strong></div>' +
        '<div class="dc-kpi"><span>Dipakai di AHSP proyek</span><strong>' + nf(usedTotal) + ' baris</strong></div>' +
        '<div class="dc-kpi"><span>Rincian</span><strong>' + nf(dh.bahan.length) + ' B · ' + nf(dh.upah.length) + ' T · ' + nf(dh.sewa.length) + ' S</strong></div>' +
      '</div>';

      var cityOpts = '<option value="DEFAULT"' + (curKota === "DEFAULT" ? " selected" : "") + '>' + esc(S.kotaLabel("DEFAULT")) + ' (Bawaan · ' + nf(S.hargaCount(S.masterHarga())) + ' item)</option>' +
        cities.map(function (c) {
          return '<option value="' + esc(c.kode) + '"' + (curKota === c.kode ? " selected" : "") + (c.n ? "" : " disabled") + '>' +
            esc(c.nama) + (c.provinsi ? ", " + esc(c.provinsi) : "") + (c.n ? " (" + nf(c.n) + " item)" : " (kosong)") + '</option>';
        }).join("");
      h += '<div class="dc-city-card">' +
        '<div class="dc-city-grid">' +
          '<label>Pilih Kota Harga Dasar (ganti kota untuk memperbarui harga proyek)<select class="dc-in" data-city="kota"' + (ro ? " disabled" : "") + '>' + cityOpts + '</select></label>' +
          '<label>Tambahan Bahan (%)<input class="dc-in" type="number" step="any" data-city="tb-bahan" value="' + esc(curTb.bahan || 0) + '"' + (ro ? " disabled" : "") + '></label>' +
          '<label>Tambahan Upah (%)<input class="dc-in" type="number" step="any" data-city="tb-jasa" value="' + esc(curTb.jasa || 0) + '"' + (ro ? " disabled" : "") + '></label>' +
          '<label>Tambahan Sewa (%)<input class="dc-in" type="number" step="any" data-city="tb-sewa" value="' + esc(curTb.sewa || 0) + '"' + (ro ? " disabled" : "") + '></label>' +
          (ro ? "" : '<button type="button" class="btn btn--primary" data-act="applycity">Terapkan Kota</button>') +
        '</div>' +
        '<div class="dc-tools" style="margin:0">' +
          '<label class="dc-lab" for="dh-basis" style="margin:0">Dasar / catatan sumber:</label>' +
          (ro ? '<span class="small">' + esc(dh.basis || "—") + '</span>' : '<input id="dh-basis" class="dc-in" style="flex:1 1 240px" data-bf="basis" value="' + esc(dh.basis) + '" placeholder="mis. SE Bina Konstruksi / Survei toko material proyek">') +
          (ro ? "" : '<button type="button" class="btn btn--sm" data-act="pullh">Opsi lanjutan…</button>') +
          ioBar(true, !hargaTotal()) +
        '</div>' +
      '</div>';

      if (!hargaTotal()) h += '<p class="fx-emptylist">Belum ada harga di proyek ini — pilih kota di atas untuk menarik harga dasar dari master' + (ro ? "." : ", atau tambah baris manual.") + "</p>";
      h += '<div class="dc-tabs" role="tablist">' + TABS.map(function (k) {
        return '<button type="button" role="tab" data-act="tab" data-k="' + k + '" aria-selected="' + (DH.tab === k) + '">' + GNAME[k] + " (" + nf(dh[k].length) + ")</button>";
      }).join("") + "</div>";
      h += '<div class="dc-tools">' +
        '<input type="search" class="dc-in dc-q" placeholder="Cari kode, uraian, satuan…" aria-label="Cari di ' + GNAME[DH.tab] + '" value="' + esc(q) + '">' +
        '<div class="dc-pills" role="group" aria-label="Saring pemakaian">' +
          '<button type="button" class="dc-pill' + (uf === "all" ? " is-on" : "") + '" data-act="uf" data-uf="all">Semua</button>' +
          '<button type="button" class="dc-pill' + (uf === "used" ? " is-on" : "") + '" data-act="uf" data-uf="used">Dipakai AHSP</button>' +
          '<button type="button" class="dc-pill' + (uf === "unused" ? " is-on" : "") + '" data-act="uf" data-uf="unused">Belum dipakai</button>' +
        '</div>' +
        '<span class="muted small">' + nf(idx.length) + " dari " + nf(rows.length) + " baris</span><span class=\"dc-spacer\"></span>" +
        '<a class="btn btn--sm" href="../dhsp/">Lihat DHSP (rekap)</a></div>';
      if (msg) h += '<p class="dc-msg" role="status">' + esc(msg) + "</p>";
      if (!ro) {
        h += '<details class="dc-add"' + (rows.length ? "" : " open") + '><summary>+ Tambah baris ' + esc(GNAME[DH.tab].toLowerCase()) + '</summary><div class="dc-addgrid">' +
          '<label>Kode<input class="dc-in" data-a="code" placeholder="mis. L.01.50"></label><label class="dc-w2">Uraian<input class="dc-in" data-a="name"></label>' +
          '<label>Satuan' + unitSelect("", 'data-a="unit"', "Satuan baru") + '</label><label>Harga (Rp)<input class="dc-in" type="number" inputmode="decimal" step="any" data-a="price"></label>' +
          '<label class="dc-w2">Catatan<input class="dc-in" data-a="note"></label><button type="button" class="btn btn--primary" data-act="add">Tambah</button></div></details>';
      }
      h += '<div class="dc-twrap"><table class="dc-table"><thead><tr><th>Kode</th><th>Uraian</th><th>Sat</th><th class="num">Harga (Rp)</th><th>Catatan</th><th>Dipakai di AHSP</th>' + (ro ? "" : "<th></th>") + "</tr></thead><tbody>";
      if (!show.length) h += '<tr><td colspan="7" class="dc-empty">' + (rows.length ? "Tidak ada baris yang cocok." : "Belum ada baris " + esc(GNAME[DH.tab].toLowerCase()) + "." + (ro ? "" : " Gunakan “+ Tambah baris”.")) + "</td></tr>";
      show.forEach(function (i) {
        var r = rows[i], e = use[DH.tab + "|" + r.code];
        h += '<tr data-i="' + i + '"' + (hl && hl === r.code ? ' class="is-hl"' : "") + ">";
        if (ro) h += td(esc(r.code)) + td(esc(r.name)) + td(esc(r.unit || ""), "ctr") + td(nf(r.price, 2), "num") + td(esc(r.note || ""));
        else h += td('<input class="dc-in" data-f="code" value="' + esc(r.code) + '" aria-label="Kode">') + td('<input class="dc-in" data-f="name" value="' + esc(r.name) + '" aria-label="Uraian">') +
          td(unitSelect(r.unit || "", 'data-f="unit"', "Satuan", "dc-s")) + td('<input class="dc-in dc-n" type="number" inputmode="decimal" step="any" data-f="price" value="' + esc(r.price == null ? "" : r.price) + '" aria-label="Harga">') +
          td('<input class="dc-in" data-f="note" value="' + esc(r.note || "") + '" aria-label="Catatan">');
        h += td(e ? '<a href="../ahsp/" title="Jumlah komponen AHSP yang memakai baris ini">' + esc(useTxt(e)) + "</a>" : '<span class="muted">—</span>', "ctr");
        if (!ro) h += td('<button type="button" class="btn btn--sm btn--danger" data-act="del" data-i="' + i + '" aria-label="Hapus baris">Hapus</button>', "ctr");
        h += "</tr>";
      });
      h += '</tbody></table></div><div class="dc-pager"><button type="button" class="btn btn--sm" data-act="prev"' + (pg ? "" : " disabled") + '>← Sebelumnya</button><span>Halaman ' + (pg + 1) + " dari " + pages +
        '</span><button type="button" class="btn btn--sm" data-act="next"' + (pg < pages - 1 ? "" : " disabled") + ">Berikutnya →</button></div>";
      h += '<p class="muted small">Mengubah kota atau harga di sini langsung memperbarui perhitungan seluruh analisa <a href="../ahsp/">AHSP</a> dan rekap <a href="../dhsp/">DHSP</a> proyek tanpa mengubah master perusahaan.</p>';
      var keep = document.activeElement && document.activeElement.classList.contains("dc-q");
      ed.innerHTML = h; sv.bind($("[data-bar]", ed));
      if (keep) { var qi = $(".dc-q", ed); qi.focus(); qi.setSelectionRange(q.length, q.length); }
    }
    function renameRefs(grp, oc, on, f, val) {
      var n = 0;
      ASETS.forEach(function (st) {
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
      var t = e.target;
      if (t.getAttribute("data-city") === "kota") {
        var k = t.value;
        var cities = S.masterHargaIndex ? S.masterHargaIndex() : [];
        var cObj = cities.filter(function (x) { return x.kode === k; })[0];
        var defTb = (cObj && +cObj.tambahan) ? +cObj.tambahan : 0;
        ["bahan", "jasa", "sewa"].forEach(function (g) {
          var inp = $('[data-city="tb-' + g + '"]', ed);
          if (inp) inp.value = defTb;
        });
        conf("Ganti harga dasar proyek ke kota " + S.kotaLabel(k) + "?\n\nHarga komponen yang cocok akan otomatis diperbarui mengikuti standar kota ini, dan AHSP/DHSP ikut menghitung ulang.", { title: "Ganti Kota Harga Dasar", okLabel: "Terapkan Kota" }, function () {
          applyCityQuick(k, { bahan: defTb, jasa: defTb, sewa: defTb }, "merge");
        });
        return;
      }
      var f = t.getAttribute("data-f"); if (!f || f === "price") return;
      var tr = t.closest("tr"), r = dh[DH.tab][+tr.dataset.i], val = t.value.trim();
      if ((f === "code" || f === "name") && !val) { tell("Kode dan uraian tidak boleh kosong."); t.value = r[f]; return; }
      var oc = r.code, on = r.name; r[f] = val;
      sv.save(true);
      if (f === "code" || f === "name" || f === "unit") { var n = renameRefs(DH.tab, oc, on, f, val); msg = n ? n + " komponen AHSP di proyek ikut diperbarui mengikuti perubahan ini." : ""; } else msg = "";
      if (msg) { toast(msg, "ok"); render(); }
    });
    ed.addEventListener("click", function (e) {
      var b = e.target.closest("[data-act]"); if (!b) return; var act = b.getAttribute("data-act");
      if (act === "newdoc") { sv.flush(); return; }
      e.preventDefault();
      if (act === "save") sv.save(true);
      else if (act === "reset") sv.reset(function () { load(); render(); });
      else if (act === "pullh") { sv.flush(); pullHargaModal(function (t) { load(); msg = t; render(); }); }
      else if (act === "applycity") {
        var kSel = $('[data-city="kota"]', ed), kota = kSel ? kSel.value : "DEFAULT";
        var tb = {
          bahan: num(($('[data-city="tb-bahan"]', ed) || {}).value || 0),
          jasa: num(($('[data-city="tb-jasa"]', ed) || {}).value || 0),
          sewa: num(($('[data-city="tb-sewa"]', ed) || {}).value || 0)
        };
        applyCityQuick(kota, tb, "merge");
      }
      else if (act === "uf") { uf = b.getAttribute("data-uf") || "all"; pg = 0; render(); }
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
      var h = hashDec(), p = h.split(":");
      if (TABS.indexOf(p[0]) >= 0 && (p[0] !== DH.tab || p[1])) { DH.tab = p[0]; q = p[1] || ""; hl = p[1] || ""; pg = 0; render(); }
    }
    var pnl = IM() && IM().panel(impMount(ed), { id: "harga", title: "Impor harga proyek: bahan, upah, sewa",
      help: '<p class="muted small">Kolom: <code>kelompok</code> (bahan | upah | sewa), <code>kode</code>, <code>uraian</code>, <code>satuan</code>, <code>harga</code>, opsional <code>sumber</code>, <code>catatan</code>. Excel .xlsx (lembar Bahan / Upah / Sewa boleh terpisah) atau CSV. Hanya harga proyek ini yang berubah; master tidak.</p>',
      modes: [["merge", "Gabung: tambah kode baru, perbarui kode yang sama, sisanya tetap"], ["replace", "Ganti: kelompok yang ada di berkas diganti seluruhnya"]],
      template: function () { IM().harga.template("template-harga-proyek.xlsx"); },
      analyze: function (text, mode) {
        var r = IM().harga.analyze(text, "", mode, { bahan: dh.bahan, jasa: dh.jasa, sewa: dh.sewa }); if (r.fatal) return r;
        r.ok = r.cnt.ok; r.html = IM().sumHtml(r.cnt) + skipNote(r) + prevTable(["Kelompok", "Kode", "Uraian", "Sat", "Harga", "Masalah"], r.items.map(function (it) {
          return { line: it.line, st: it.st, cells: [esc(it.g ? IM().harga.GN[it.g] : ""), esc(it.code), esc(it.name), esc(it.unit), isNaN(it.price) ? esc(it.raw) : nf(it.price, 2), esc(it.errs.join("; "))] }; }));
        return r;
      },
      apply: function (r, mode) {
        return askP(mode === "replace" ? "Ganti seluruh baris kelompok " + Object.keys(r.groups).map(function (g) { return IM().harga.GN[g]; }).join(", ") + " di proyek ini dengan isi berkas? " + r.cnt.del + " baris yang tidak ada di berkas akan dihapus." : null, { title: "Ganti harga proyek", okLabel: "Ganti", danger: true }).then(function (ok) {
          if (!ok) return null;
          var H = IM().harga.merge({ bahan: S.clone(dh.bahan), jasa: S.clone(dh.jasa), sewa: S.clone(dh.sewa) }, r, mode);
          dh.bahan = H.bahan; dh.jasa = dh.upah = H.jasa; dh.sewa = H.sewa; sv.dirty = true;
          if (!sv.save(true)) throw new Error("Gagal menyimpan (penyimpanan penuh).");
          load(); render();
          return "Harga diimpor: " + r.cnt.add + " baru, " + r.cnt.upd + " diperbarui" + (r.cnt.del ? ", " + r.cnt.del + " dihapus" : "") + ".";
        });
      } });
    function io(k) {
      var I2 = IM(), base = "harga-proyek-" + pslug() + "-" + S.today();
      if (k === "xlsx") I2.xlsx(base + ".xlsx", I2.harga.sheets(dh));
      else if (k === "csv") I2.download(base + ".csv", I2.csv(I2.harga.csvRows(dh)));
      else if (k === "tpl") I2.harga.template("template-harga-proyek.xlsx");
      else if (k === "imp" && pnl) { sv.flush(); pnl.open(); }
    }
    onUndo(function () { load(); render(); });
    load(); var h0 = hashDec().split(":");
    if (TABS.indexOf(h0[0]) >= 0) { DH.tab = h0[0]; if (h0[1]) { q = h0[1]; hl = h0[1]; } }
    render();
    return { route: route, io: io };
  }

  /* =====================================================
     DHSP — rekap Daftar Harga Satuan Pekerjaan (dihitung dari AHSP; hanya baca)
     ===================================================== */
  var DR = { mode: "item", st: "PUPR" };
  /* set yang punya analisa di proyek (kolom DHSP); tiga set lama selalu tampil */
  function activeSets(AS) { return ASETS.filter(function (k) { return SETS.indexOf(k) >= 0 || Object.keys(AS[k] || {}).length; }); }
  function dhspData() {
    var rab = S.data("rab") || [], AS = ahspSets(), H = S.harga(), used = {}, SS = activeSets(AS);
    if (S.isEdited("rab")) C.recalcRab(rab);
    SS.forEach(function (st) { used[st] = usageMap(st, rab); });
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
    SS.forEach(function (st) { Object.keys(AS[st]).forEach(function (c) { codes[c] = 1; }); });
    var ana = Object.keys(codes).sort(function (a, b) { return codeKey(a) < codeKey(b) ? -1 : 1; }).map(function (c) {
      var o = { code: c, name: "", unit: "", p: {}, g: {}, used: {} };
      SS.forEach(function (st) {
        var a = AS[st][c]; if (!a) return;
        o.name = o.name || a.name; o.unit = o.unit || a.unit || "";
        if (!isEmptyA(a)) { o.p[st] = r2(C.ahspPrice(a, H).total); var g = groupSums(a, H); o.g[st] = { bahan: r2(g.bahan), upah: r2(g.upah), sewa: r2(g.sewa) }; }
        var u = used[st][c]; if (u) o.used[st] = u.rab + u.rap;
      });
      return o;
    });
    return { secs: secs, ana: ana, basis: (H && H.basis) || "", sets: SS, empty: !totalAhsp(AS) };
  }
  function snapDhsp(isi, rinci) {
    var D = dhspData(), o = { at: S.now(), isi: isi, rinci: rinci || "PUPR", basis: D.basis, sets: D.sets };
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
    function load() { D = dhspData(); if (D.sets.indexOf(DR.st) < 0) DR.st = D.sets[0]; }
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
            td('<span class="' + (it.selisih < 0 ? "dc-over" : "") + '">' + nf(it.selisih, 2) + "</span>", "num") + td(ahLink(it.setRab, it.kodeRab), "dc-ahc") + td(ahLink(it.setRap, it.kodeRap), "dc-ahc") + "</tr>";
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
          D.sets.map(function (k) { return td(a.p[k] != null ? nf(a.p[k], 2) : '<span class="muted">—</span>', "num"); }).join("") +
          td(g ? nf(g.bahan, 2) : "—", "num") + td(g ? nf(g.upah, 2) : "—", "num") + td(g ? nf(g.sewa, 2) : "—", "num") +
          td(Object.keys(a.used).length ? esc(D.sets.filter(function (k) { return a.used[k]; }).map(function (k) { return SETSHORT[k] + " " + a.used[k]; }).join(" · ")) : '<span class="muted">—</span>', "ctr") + "</tr>";
      });
      if (!n) return '<p class="fx-emptylist">Tidak ada analisa yang cocok.</p>';
      return '<p class="muted small">' + nf(n) + " analisa. Subtotal Bahan / Jasa / Sewa dari set " + esc(SETLONG[st]) + ' (sebelum biaya umum &amp; keuntungan). "—" = analisa belum ada atau belum terisi di set itu.</p>' +
        '<div class="dc-twrap"><table class="dc-table dc-dh"><thead><tr><th>Kode</th><th>Uraian</th><th>Sat</th>' + D.sets.map(function (k) { return '<th class="num">HSP ' + SETSHORT[k] + " (Rp)</th>"; }).join("") +
        '<th class="num">Bahan</th><th class="num">Jasa</th><th class="num">Sewa</th><th>Dipakai (item)</th></tr></thead><tbody>' + h + "</tbody></table></div>";
    }
    function render() {
      var h = '<div class="dc-tabs" role="tablist">' + [["item", "Per item RAB"], ["analisa", "Per analisa AHSP"]].map(function (t) { return '<button type="button" role="tab" data-act="mode" data-k="' + t[0] + '" aria-selected="' + (DR.mode === t[0]) + '">' + t[1] + "</button>"; }).join("") + "</div>";
      h += '<div class="dc-tools"><input type="search" class="dc-in dc-q" placeholder="Cari kode, uraian, kode AHSP…" aria-label="Cari" value="' + esc(q) + '">';
      if (DR.mode === "item") h += '<select class="dc-in dc-f" aria-label="Saring" data-fl><option value="">Semua item</option><option value="selisih"' + (fl === "selisih" ? " selected" : "") + '>Ada selisih RAB-RAP</option><option value="ahsp"' + (fl === "ahsp" ? " selected" : "") + '>Memakai AHSP</option><option value="noahsp"' + (fl === "noahsp" ? " selected" : "") + ">Tanpa AHSP</option></select>";
      else h += '<select class="dc-in dc-f" aria-label="Saring" data-fl><option value="">Semua analisa</option><option value="dipakai"' + (fl === "dipakai" ? " selected" : "") + '>Dipakai RAB/RAP</option><option value="terisi"' + (fl === "terisi" ? " selected" : "") + '>Terisi (ada HSP)</option></select>' +
        '<select class="dc-in dc-f" aria-label="Set untuk subtotal Bahan, Jasa, Sewa" data-st>' + D.sets.map(function (k) { return '<option value="' + k + '"' + (DR.st === k ? " selected" : "") + ">Subtotal: " + esc(SETTAB[k]) + "</option>"; }).join("") + "</select>";
      h += '<span class="dc-spacer"></span>' + (canEdit() ? '<a class="btn btn--primary btn--sm" href="#DHSP:new" data-act="newdoc">Buat dokumen DHSP (persetujuan/PDF)</a>' : "") + "</div>";
      h += '<div class="dc-tools">' + ioBar(true, !D.secs.length && !D.ana.length) + "</div>";
      if (D.empty) h += emptyAhspHint(' <a href="../ahsp/">Buka AHSP proyek</a>');
      h += '<div data-body>' + (DR.mode === "item" ? itemTable() : anaTable()) + "</div>";
      h += '<p class="muted small">DHSP proyek dihitung otomatis hanya dari AHSP dan harga yang ada di proyek ini; tidak diedit di sini. Daftar pekerjaan master ada di Master data &rsaquo; DHSP master. Ubah analisa di <a href="../ahsp/">AHSP</a>, harga dasar di <a href="../harga/">Bahan, Jasa &amp; Sewa</a>, set per item di <a href="../rab/">RAB</a> dan <a href="../rap/">RAP</a>.</p>';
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
    /* ekspor: lembar per item RAB + lembar per analisa. Impor: kode_wbs + hs_rab / hs_rap memperbarui HS item RAB/RAP. */
    var DH_HDR = ["kode_wbs", "uraian", "satuan", "volume", "hs_rab", "hs_rap", "selisih", "set_ahsp_rab", "kode_ahsp_rab", "set_ahsp_rap", "kode_ahsp_rap"];
    function dhSheets() {
      var a = [DH_HDR], b = [["kode_analisa", "uraian", "satuan"].concat(D.sets.map(function (k) { return "hsp_" + k.toLowerCase(); }), ["bahan", "upah", "sewa", "set_subtotal"])];
      D.secs.forEach(function (sec) { sec.items.forEach(function (it) { a.push([it.wbs, it.name, it.unit, it.vol, it.hsRab, it.hsRap, it.selisih, it.kodeRab ? it.setRab : "", it.kodeRab, it.kodeRap ? it.setRap : "", it.kodeRap]); }); });
      D.ana.forEach(function (x) { var g = x.g[DR.st]; b.push([x.code, x.name, x.unit].concat(D.sets.map(function (k) { return x.p[k] != null ? x.p[k] : ""; }), g ? [g.bahan, g.upah, g.sewa, DR.st] : ["", "", "", ""])); });
      return [{ name: "DHSP per item", rows: a, widths: [12, 44, 8, 10, 15, 15, 14, 12, 12, 12, 12] }, { name: "DHSP per analisa", rows: b }];
    }
    var DH_ALIAS = { wbs: ["kodewbs", "wbs", "kode"], hsRab: ["hsrab", "hargasatuanrab"], hsRap: ["hsrap", "hargasatuanrap"] };
    var pnl = IM() && IM().panel(impMount(ed), { id: "dhsp", title: "Impor DHSP: harga satuan per item",
      help: '<p class="muted small">Kolom: <code>kode_wbs</code> dan <code>hs_rab</code> dan/atau <code>hs_rap</code>. HS RAB mengisi harga satuan item di RAB; HS RAP mengisi HS RAP item (dibagi sebanding material/jasa bila sudah ada rincian, selain itu masuk material). Item yang memakai AHSP tetap ditampilkan dari AHSP di rekap ini. Item baru dibuat di halaman RAB.</p>',
      modes: [["merge", "Perbarui item yang kodenya cocok"]],
      template: function () { pnlTpl(); },
      analyze: function (text) {
        var I2 = IM(), Pz = I2.parse(text), r = { fatal: "", items: [], cnt: { ok: 0, err: 0, upd: 0, same: 0, add: 0 }, skipped: Pz.skipped };
        if (!Pz.rows.length) { r.fatal = "Tidak ada data."; return r; }
        var m = I2.headerMap(Pz.rows[0], DH_ALIAS);
        if (m.wbs < 0 || (m.hsRab < 0 && m.hsRap < 0)) { r.fatal = "Baris pertama harus memuat kode_wbs dan hs_rab dan/atau hs_rap."; return r; }
        var rab = S.data("rab") || [], seen = {};
        Pz.rows.slice(1).forEach(function (row, ix) {
          var w = I2.cell(row, m.wbs), a = m.hsRab >= 0 ? I2.cell(row, m.hsRab) : "", b = m.hsRap >= 0 ? I2.cell(row, m.hsRap) : "", it = { line: Pz.lines[ix + 1], wbs: w, errs: [], st: "" };
          it.hsRab = a === "" ? null : I2.num(a); it.hsRap = b === "" ? null : I2.num(b);
          var pos = w ? findWbs(rab, w) : null, x = pos ? rab[pos[0]].subs[pos[1]].items[pos[2]] : null;
          if (!w) it.errs.push("kode_wbs kosong"); else if (!x) it.errs.push("kode_wbs tidak ada di RAB"); else if (seen[w]) it.errs.push("kode_wbs ganda");
          if (it.hsRab != null && (isNaN(it.hsRab) || it.hsRab < 0)) it.errs.push("hs_rab bukan angka");
          if (it.hsRap != null && (isNaN(it.hsRap) || it.hsRap < 0)) it.errs.push("hs_rap bukan angka");
          if (it.hsRab == null && it.hsRap == null) it.errs.push("hs_rab dan hs_rap kosong");
          seen[w] = 1; it.name = x ? nm(x) : "";
          if (it.errs.length) { it.st = "err"; r.cnt.err++; }
          else { var same = (it.hsRab == null || Math.abs(it.hsRab - (+x.hs || 0)) < 0.005) && (it.hsRap == null || Math.abs(it.hsRap - (+x.hsRAP || 0)) < 0.005); it.st = same ? "same" : "upd"; r.cnt[it.st]++; r.cnt.ok++; if (x.ahsp) it.note = "memakai AHSP"; }
          r.items.push(it);
        });
        r.ok = r.cnt.upd; r.html = I2.sumHtml(r.cnt) + skipNote(r) + prevTable(["Kode WBS", "Uraian", "HS RAB", "HS RAP", "Catatan"], r.items.map(function (it) {
          return { line: it.line, st: it.st, cells: [esc(it.wbs), esc(it.name), it.hsRab == null ? "—" : nf(it.hsRab, 2), it.hsRap == null ? "—" : nf(it.hsRap, 2), esc(it.errs.concat(it.note ? [it.note] : []).join("; "))] }; }));
        return r;
      },
      apply: function (r) {
        var rab = S.data("rab") || [], n = 0;
        r.items.forEach(function (it) {
          if (it.st !== "upd") return; var pos = findWbs(rab, it.wbs); if (!pos) return; var x = rab[pos[0]].subs[pos[1]].items[pos[2]]; n++;
          if (it.hsRab != null) setHs(x, it.hsRab);
          if (it.hsRap != null) { var m0 = +x.hsMaterial || 0, j0 = +x.hsJasa || 0, t0 = m0 + j0; if (t0 > 0) { x.hsMaterial = Math.round(it.hsRap * m0 / t0); x.hsJasa = Math.round(it.hsRap - x.hsMaterial); } else { x.hsMaterial = it.hsRap; x.hsJasa = 0; } }
        });
        C.recalcRab(rab); if (!S.setData("rab", rab)) throw new Error("Gagal menyimpan RAB.");
        load(); render(); return n + " item diperbarui dari berkas DHSP.";
      } });
    function io(k) {
      var base = "dhsp-" + pslug() + "-" + S.today();
      if (k === "xlsx") IM().xlsx(base + ".xlsx", dhSheets());
      else if (k === "csv") IM().download(base + ".csv", IM().csv(csvSafe(dhSheets()[0].rows)));
      else if (k === "tpl") pnlTpl();
      else if (k === "imp" && pnl) pnl.open();
    }
    function pnlTpl() { IM().template("template-dhsp.xlsx", { sheet: "DHSP", header: ["kode_wbs", "uraian", "satuan", "hs_rab", "hs_rap"], examples: [["1.01.00.01", "Contoh uraian (hanya keterangan)", "m²", 0, 0]], widths: [12, 44, 8, 15, 15],
      notes: [["kode_wbs", "ya", "Kode item yang sudah ada di RAB."], ["uraian, satuan", "tidak", "Hanya keterangan; tidak diimpor."], ["hs_rab", "salah satu", "Harga satuan RAB (Rp)."], ["hs_rap", "salah satu", "Harga satuan pelaksanaan RAP (Rp)."]] }); }
    onUndo(function () { load(); render(); });
    load(); render();
    return { route: function () { }, io: io };
  }

  /* =====================================================
     AHSP — tiga set: PUPR, RAP V1 (doing), Analisa sendiri (proyek)
     ===================================================== */
  function startAhsp(root, ed) {
    var proj = S.current() || "", H, AS, R, sel = {}, aq = "", af = "", cur = null, msg = "", set = "PUPR", savers = {};
    if (MM) { var h0 = hashDec().split(":")[0]; if (ASETS.indexOf(h0) >= 0) set = h0; }
    function A() { return AS[set]; }
    function saver(s) {
      if (!savers[s]) savers[s] = mk("ahsp:" + s, function () { Object.keys(AS[s]).forEach(function (c) { norm(AS[s][c]); }); return AS[s]; }, {
        projectCode: proj,
        edited: function (pc) { return MM ? S.libEdited(S.masterKey(s)) : S.isEdited(S.ahspKey(s), pc); },
        baseLabel: MM ? (s === "PROYEK" || s === "DKI" || s === "RABSENDIRI" ? "Master — kosong, menunggu isi/impor" : "Master — sesuai pustaka bawaan") : "Belum ada salinan di proyek", canReset: function () { return MM; },
        resetLabel: "Kembalikan master ke bawaan", resetTo: "bawaan", noun: SETLONG[s] + " (master)", set: function (v, pc) { return MM ? S.setMasterAhsp(s, v) : S.setAhsp(s, v, pc); }, reset: function () { S.resetLib(S.masterKey(s)); } });
      return savers[s];
    }
    function load() { H = HG(); AS = ahspSets(proj); R = MM ? [] : (S.data("rab", proj) || []); }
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

    function isRapSet(s) { return AGROUP[1].k.indexOf(s) >= 0; }
    function modeOf(s) { return isRapSet(s) ? "RAP" : "RAB"; }
    function modeSets(m) { return m === "RAP" ? AGROUP[1].k : AGROUP[0].k; }
    function countMode(m) {
      var seen = {};
      modeSets(m).forEach(function (k) { Object.keys(AS[k] || {}).forEach(function (c) { seen[c] = 1; }); });
      return Object.keys(seen).length;
    }
    var lastRabSet = "PUPR", lastRapSet = "DOING";
    function rememberSet(s) { if (isRapSet(s)) lastRapSet = s; else lastRabSet = s; }
    function findPair(code, fromSet) {
      var targetSets = isRapSet(fromSet) ? AGROUP[0].k : AGROUP[1].k;
      for (var i = 0; i < targetSets.length; i++) {
        var k = targetSets[i];
        if (AS[k] && AS[k][code]) return { set: k, data: AS[k][code] };
      }
      return null;
    }
    function targetPairSet(fromSet) {
      return isRapSet(fromSet) ? (AGROUP[0].k.indexOf(lastRabSet) >= 0 ? lastRabSet : "PUPR") : (AGROUP[1].k.indexOf(lastRapSet) >= 0 ? lastRapSet : "DOING");
    }
    function ensurePair(code, fromSet) {
      var existing = findPair(code, fromSet);
      if (existing) return existing;
      var toSet = targetPairSet(fromSet);
      var src = AS[fromSet] && AS[fromSet][code];
      if (!src) return null;
      var mMaster = !MM && S.masterAhsp ? (S.masterAhsp(toSet) || {})[code] : null;
      var cloned = S.clone(mMaster || src);
      delete cloned.src;
      if (isRapSet(toSet) && !mMaster) cloned.ohPct = 0;
      if (!isRapSet(toSet) && !mMaster && (cloned.ohPct == null || +cloned.ohPct === 0)) cloned.ohPct = 10;
      AS[toSet] = AS[toSet] || {};
      AS[toSet][code] = cloned;
      ensureFor(cloned, toSet);
      saveSet(toSet);
      return { set: toSet, data: cloned, created: true };
    }
    function missingRapPairs() {
      var miss = [];
      AGROUP[0].k.forEach(function (rs) {
        Object.keys(AS[rs] || {}).forEach(function (c) {
          if (!findPair(c, rs)) miss.push({ fromSet: rs, code: c });
        });
      });
      return miss;
    }
    function countAllUnused() {
      var n = 0;
      ASETS.forEach(function (stK) {
        var uMap = usageMap(stK, R);
        Object.keys(AS[stK] || {}).forEach(function (c) { if (!uMap[c]) n++; });
      });
      return n;
    }

    function modeBarHtml(inDetail) {
      rememberSet(set);
      var curMode = modeOf(set), setsInMode = modeSets(curMode);
      var h = '<div class="dc-modebar"><div class="dc-modebar__left">';
      if (inDetail && cur) {
        var pair = findPair(cur, set);
        h += '<div class="dc-seg" role="group" aria-label="Beralih mode RAB atau RAP">' +
          '<button type="button" class="dc-seg__btn' + (curMode === "RAB" ? " is-on" : "") + '" data-act="flipmode" data-m="RAB">Mode RAB (Kontrak)' + (curMode === "RAP" && !pair ? ' <span class="dc-seg__cnt">+buat</span>' : "") + "</button>" +
          '<button type="button" class="dc-seg__btn' + (curMode === "RAP" ? " is-on" : "") + '" data-act="flipmode" data-m="RAP">Mode RAP (Pelaksanaan)' + (curMode === "RAB" && !pair ? ' <span class="dc-seg__cnt">+buat</span>' : "") + "</button>" +
          "</div>";
      } else {
        h += '<div class="dc-seg" role="tablist" aria-label="Mode AHSP">' +
          '<button type="button" role="tab" class="dc-seg__btn' + (curMode === "RAB" ? " is-on" : "") + '" data-act="switchmode" data-m="RAB" aria-selected="' + (curMode === "RAB") + '">Mode RAB <span class="dc-seg__cnt">' + nf(countMode("RAB")) + "</span></button>" +
          '<button type="button" role="tab" class="dc-seg__btn' + (curMode === "RAP" ? " is-on" : "") + '" data-act="switchmode" data-m="RAP" aria-selected="' + (curMode === "RAP") + '">Mode RAP <span class="dc-seg__cnt">' + nf(countMode("RAP")) + "</span></button>" +
          "</div>";
      }
      if (!inDetail) {
        h += '<label class="dc-setpick"><span>Sumber:</span><select class="dc-in" data-act-set aria-label="Pilih katalog AHSP">' +
          setsInMode.map(function (s) {
            return '<option value="' + s + '"' + (set === s ? " selected" : "") + ">" + esc(SETTAB[s]) + " (" + Object.keys(AS[s] || {}).length + ")</option>";
          }).join("") + "</select></label>";
      } else {
        h += '<span class="badge badge--neutral">' + esc(SETTAB[set]) + "</span>";
      }
      h += "</div><div class=\"dc-modebar__right\">";
      if (!MM) {
        if (!inDetail && canEdit()) h += '<button type="button" class="btn btn--primary btn--sm" data-act="pull">+ Panggil dari Master</button>';
        h += '<button type="button" class="btn btn--sm" data-act="compare">Komparasi RAB vs RAP</button>';
        if (!inDetail && canEdit()) {
          var missN = missingRapPairs().length;
          if (missN > 0) h += '<button type="button" class="btn btn--sm" data-act="syncpairs" title="Buat otomatis AHSP RAP untuk semua AHSP RAB yang belum punya pasangan RAP">Sinkronkan RAP (' + nf(missN) + ")</button>";
          var unAll = countAllUnused();
          h += '<button type="button" class="btn btn--sm" data-act="cleanup"' + (unAll ? "" : " disabled") + ">Bersihkan Tak Terpakai (" + nf(unAll) + ")</button>";
        }
      } else if (!inDetail) {
        h += '<a class="btn btn--sm" href="./">&larr; Kartu AHSP master</a>';
      }
      h += "</div></div>";
      return h;
    }
    function setNote() {
      var pre = MM ? "MASTER perusahaan (acuan). " : "Salinan proyek (aman disunting tanpa mengubah master). ";
      return pre + ({ PUPR: "Acuan standar PUPR Cipta Karya untuk RAB.", DKI: "Acuan Pemprov DKI Jakarta untuk RAB.", RABSENDIRI: "Analisa penawaran RAB milik perusahaan.", DOING: "Analisa biaya pelaksanaan internal untuk RAP (overhead bawaan 0%).", PROYEK: "Analisa khusus buatan sendiri untuk proyek ini." }[set] || "");
    }

    var ahspShowNav = true, ahspNavQ = "";
    function buildAhspNavHtml() {
      var nq = ahspNavQ.trim().toLowerCase(), curMode = modeOf(set), nh = "";
      (R || []).forEach(function (sec) {
        var secCnt = 0, secBody = "";
        (sec.subs || []).forEach(function (sub) {
          var subCnt = 0, subBody = "", lastG = "";
          (sub.items || []).forEach(function (it) {
            var gName = String(it.group || "").trim();
            var cCode = curMode === "RAP" ? rapCode(it) : (it.ahsp || "");
            var cSet = curMode === "RAP" ? setRap(it) : setRab(it);
            if (nq && (it.wbs + " " + nm(it) + " " + gName + " " + (sub.name || "") + " " + sec.name + " " + cCode).toLowerCase().indexOf(nq) < 0) return;
            subCnt++; secCnt++;
            if (gName !== lastG) {
              lastG = gName;
              if (gName) subBody += '<div class="dc-np-grp"><span>▸ ' + esc(gName) + '</span></div>';
            }
            var hasA = !!(cCode && (AS[cSet] || {})[cCode]);
            subBody += '<button type="button" class="dc-np-item' + (cur && cur === cCode && set === cSet ? " is-active" : "") + '" data-act="ahsp-nav-go" data-set="' + esc(cSet) + '" data-code="' + esc(cCode) + '" data-wbs="' + esc(it.wbs) + '" title="' + esc(it.wbs + " — " + nm(it) + (cCode ? " (AHSP " + cCode + ")" : " (Belum pilih AHSP)")) + '">' +
              '<span class="dc-np-wbs">' + esc(it.wbs) + '</span>' +
              '<span class="dc-np-nm">' + esc(nm(it)) + '</span>' +
              '<span class="dc-np-tag">' + esc(hasA ? cCode : (cCode ? cCode + "?" : "—")) + '</span>' +
            '</button>';
          });
          if (subCnt) {
            if (sub.no && sub.no !== "-") secBody += '<div class="dc-np-sub"><span>' + esc(sub.no + ". " + (sub.name || "")) + '</span><span class="muted">' + subCnt + '</span></div>';
            secBody += subBody;
          }
        });
        if (nq && !secCnt) return;
        nh += '<div class="dc-np-sec"><span>' + esc(sec.no + ". " + sec.name) + '</span><span class="muted">' + secCnt + '</span></div>' + secBody;
      });
      return nh || '<p class="muted small" style="padding:12px;text-align:center">Belum ada item RAB atau tidak ada yang cocok.</p>';
    }

    function list() {
      MDC = {};
      var ro = !canEdit(), U = usageMap(set, R), s = aq.trim().toLowerCase(), D = A(), curMode = modeOf(set);
      var allCodes = codes();
      var cs = allCodes.filter(function (c) {
        var a = D[c], u = U[c], e = isEmptyA(a);
        if (s && (c + " " + a.name).toLowerCase().indexOf(s) >= 0 === false) return false;
        if (af === "used" && !u) return false; if (af === "unused" && u) return false; if (af === "empty" && !e) return false; if (af === "filled" && e) return false;
        return true;
      });
      var nSel = Object.keys(sel).filter(function (c) { return sel[c] && D[c]; }).length;
      var cntUsed = allCodes.filter(function (c) { return !!U[c]; }).length;
      var cntEmpty = allCodes.filter(function (c) { return isEmptyA(D[c]); }).length;
      var otherLbl = curMode === "RAB" ? "RAP" : "RAB";

      var h = modeBarHtml(false) + '<div data-bar></div>';
      h += '<p class="muted small" style="margin:-4px 0 10px">' + setNote() + (!MM ? " · Master: " + nf(Object.keys(S.masterAhsp(set)).length) + " analisa." : "") + "</p>";
      if (!MM && !totalAhsp(AS)) h += emptyAhspHint("");
      if (msg) h += '<p class="dc-msg" role="status">' + esc(msg) + "</p>";

      h += '<div class="dc-tools" style="margin-bottom:10px">' +
        '<input type="search" class="dc-in dc-q" placeholder="Cari kode atau uraian analisa…" aria-label="Cari analisa" value="' + esc(aq) + '" style="min-width:220px">' +
        (!MM && (R || []).length ? '<button type="button" class="btn btn--sm" data-act="toggle-ahsp-nav">' + (ahspShowNav ? "Sembunyikan Nav" : "☰ Navigasi RAB") + "</button>" : "") +
        '<div class="dc-pills">' +
          '<button type="button" class="dc-pill' + (!af ? " is-on" : "") + '" data-act="af" data-v="">Semua (' + nf(allCodes.length) + ")</button>" +
          (!MM ? '<button type="button" class="dc-pill' + (af === "used" ? " is-on" : "") + '" data-act="af" data-v="used">Dipakai (' + nf(cntUsed) + ")</button>" : "") +
          (!MM ? '<button type="button" class="dc-pill' + (af === "unused" ? " is-on" : "") + '" data-act="af" data-v="unused">Belum dipakai (' + nf(allCodes.length - cntUsed) + ")</button>" : "") +
          '<button type="button" class="dc-pill' + (af === "empty" ? " is-on" : "") + '" data-act="af" data-v="empty">Kosong (' + nf(cntEmpty) + ")</button>" +
        "</div></div>";

      if (!ro) {
        var others = ASETS.filter(function (x) { return x !== set; });
        h += '<details class="dc-ah-more"' + (!allCodes.length ? " open" : "") + '><summary>Tambah analisa baru, salin, ekspor/impor Excel &amp; buat dokumen AHSP' + (nSel ? " (" + nSel + " dicentang)" : "") + '</summary><div class="dc-ah-more__body">' +
          '<div class="dc-addgrid"><label>Kode *<input class="dc-in" data-a="code" placeholder="mis. 9.1.1"></label><label class="dc-w2">Uraian pekerjaan *<input class="dc-in" data-a="name"></label>' +
          '<label>Satuan *' + unitSelect("", 'data-a="unit"', "Satuan analisa baru") + '</label><button type="button" class="btn btn--primary" data-act="newa">+ Buat analisa</button></div>' +
          '<div class="dc-addgrid dc-copy"><label>Salin dari set lain<select class="dc-in" data-a="srcset">' + others.map(function (x) { return '<option value="' + x + '">' + esc(SETTAB[x]) + "</option>"; }).join("") + '</select></label>' +
          '<label>Kode analisa asal<input class="dc-in" list="dl-src" data-a="srccode" placeholder="mis. 1.3.1"></label><datalist id="dl-src"></datalist>' +
          '<button type="button" class="btn btn--sm" data-act="cpone">Salin 1 kode</button><button type="button" class="btn btn--sm" data-act="cpall">Salin semua</button></div>' +
          '<div class="dc-tools">' + ioBar(true, !allCodes.length) + "</div>" +
          '<div class="dc-tools"><button type="button" class="btn btn--sm" data-act="selall">Pilih semua</button><button type="button" class="btn btn--sm" data-act="selnone">Kosongkan pilihan</button>' +
          (MM ? "" : '<button type="button" class="btn btn--primary btn--sm" data-act="mkdoc"' + (nSel ? "" : " disabled") + '>Buat dokumen AHSP terpilih (' + nSel + ")</button>") +
          (set !== "PROYEK" ? '<button type="button" class="btn btn--sm" data-act="cpsel"' + (nSel ? "" : " disabled") + '>Salin terpilih ke Sendiri</button>' : "") +
          (MM ? "" : '<a class="btn btn--sm" href="#AHSP:new" data-act="newdoc">Buat dokumen (semua dipakai)</a>') +
          (!MM && Object.keys(sel).some(function (c) { return sel[c] && D[c] && D[c].src; }) ? '<button type="button" class="btn btn--sm" data-act="updsel">Perbarui terpilih dari master</button>' : "") + "</div>" +
          "</div></details>";
      } else {
        h += '<div class="dc-tools">' + ioBar(false, !allCodes.length) + "</div>";
      }

      var useNav = !MM && (R || []).length > 0;
      if (useNav) {
        h += '<div class="dc-rab-shell' + (ahspShowNav ? "" : " is-no-nav") + '">' +
          '<aside class="dc-navpane" aria-label="Navigasi pekerjaan RAB untuk AHSP">' +
            '<div class="dc-navpane__head">' +
              '<strong><span>Daftar Pekerjaan (RAB)</span><span class="muted">' + allItems(R).length + '</span></strong>' +
              '<input type="search" class="dc-navpane__q" data-ahsp-navq placeholder="Cari Kategori / Sub / WBS…" value="' + esc(ahspNavQ) + '">' +
            '</div>' +
            '<div class="dc-navpane__list" data-ahsp-navlist>' + buildAhspNavHtml() + '</div>' +
          '</aside><div class="dc-rab-main">';
      }

      h += '<div class="dc-twrap"><table class="dc-table"><thead><tr>' + (ro ? "" : '<th style="width:34px"><span class="sr-only">Pilih</span></th>') +
        '<th>Kode</th><th>Uraian Pekerjaan</th><th>Sat</th><th class="num">HSP ' + curMode + ' (Rp)</th><th>Pasangan ' + otherLbl + "</th><th>Dipakai</th><th>Aksi</th></tr></thead><tbody>";
      if (!cs.length) h += '<tr><td colspan="8" class="dc-empty">' + (allCodes.length ? "Tidak ada analisa yang cocok." : (MM ? "Belum ada analisa di set ini." : "Belum ada analisa di set ini — klik + Panggil dari Master atau buat baru.")) + "</td></tr>";
      cs.forEach(function (c) {
        var a = D[c], e = isEmptyA(a), lk = "#" + set + ":" + encodeURIComponent(c);
        var pair = findPair(c, set);
        var pairCell = pair
          ? '<a class="badge badge--ok" href="#' + esc(pair.set) + ":" + encodeURIComponent(c) + '" title="Buka versi ' + otherLbl + ' (' + esc(SETTAB[pair.set]) + ')">' + otherLbl + ": Rp " + nf(C.ahspPrice(pair.data, H).total) + " ↗</a>"
          : (ro ? '<span class="muted small">Belum ada</span>' : '<button type="button" class="btn btn--sm" data-act="mkpair" data-c="' + esc(c) + '" title="Buat otomatis pasangan ' + otherLbl + ' dari analisa ini">+ Buat ' + otherLbl + "</button>");
        h += "<tr>" + (ro ? "" : td('<input type="checkbox" data-sel="' + esc(c) + '"' + (sel[c] ? " checked" : "") + ' aria-label="Pilih ' + esc(c) + '">', "ctr")) +
          td('<a href="' + lk + '"><strong>' + esc(c) + "</strong></a>") +
          td(esc(a.name) + (e ? ' <span class="badge badge--warn">Kosong</span>' : "") + (a.src ? "<br>" + srcBadge(a, set) + diffBadge(masterDiff(a, set, c)) : "")) +
          td(esc(a.unit || ""), "ctr") +
          td(e ? "—" : "<strong>" + nf(hsp(c)) + "</strong>", "num") +
          td(pairCell, "ctr") +
          td(U[c] ? esc(usageTxt(U[c])) : '<span class="muted">—</span>', "ctr") +
          td('<a class="btn btn--sm" href="' + lk + '">' + (ro ? "Buka" : "Sunting") + "</a>" + (!ro && masterDiff(a, set, c) === "diff" ? ' <button type="button" class="btn btn--sm" data-act="upd" data-c="' + esc(c) + '">Update master</button>' : ""), "ctr") + "</tr>";
      });
      h += "</tbody></table></div>";
      if (useNav) h += '</div></div>';
      msg = ""; ed.innerHTML = h; saver(set).bind($("[data-bar]", ed)); fillSrc();
      var qi = $(".dc-q", ed); if (document.activeElement === document.body && aq) { qi.focus(); qi.setSelectionRange(aq.length, aq.length); }
    }
    function fillSrc() {
      var sl = $('[data-a="srcset"]', ed), dl = $("#dl-src", ed); if (!sl || !dl) return;
      dl.innerHTML = Object.keys(AS[sl.value] || {}).sort(function (a, b) { return codeKey(a) < codeKey(b) ? -1 : 1; }).map(function (c) { return '<option value="' + esc(c) + '">' + esc(AS[sl.value][c].name) + "</option>"; }).join("");
    }

    var ahspShowViz = true;
    function applyGuideRowsToAhsp(aTarget, rows, tpl, svObj) {
      var added = 0;
      ensure(aTarget);
      (rows || []).forEach(function (r) {
        if (!r || !(r.koef > 0)) return;
        var gi = r.ahspGroup === "upah" ? 0 : r.ahspGroup === "sewa" ? 2 : 1;
        var grp = aTarget.groups[gi];
        if (!grp) return;
        var gk = GK[gi];
        var pool = (H && H[gk]) || [];
        var low = String(r.label || "").toLowerCase();
        var matched = pool.filter(function (x) {
          var xn = String(x.name || "").toLowerCase();
          return xn && (xn.indexOf(low.split(" ")[0]) >= 0 && low.split(" ").slice(0, 2).every(function (tk) { return tk.length < 3 || xn.indexOf(tk) >= 0; }));
        })[0];
        var rCode = matched ? matched.code : ("G-" + tpl.id.toUpperCase().slice(0, 3) + "-" + (grp.rows.length + 1));
        var rName = matched ? matched.name : r.label;
        var rUnit = matched ? (matched.unit || r.unit) : r.unit;
        var rPrice = matched ? (+matched.price || 0) : 0;
        var existing = grp.rows.filter(function (x) { return String(x.name || "").toLowerCase() === String(rName).toLowerCase(); })[0];
        if (existing) existing.koef = r.koef;
        else grp.rows.push({ code: rCode, name: rName, unit: rUnit, koef: r.koef, price: rPrice });
        added++;
      });
      if (added && svObj) svObj.mark();
      return added;
    }
    function detail(code) {
      MDC = {};
      var a = A()[code]; cur = code; ensure(a);
      var ro = !canEdit(), uu = usageMap(set, R)[code], curMode = modeOf(set);
      var pair = findPair(code, set);
      var pCur = C.ahspPrice(a, H).total;
      var pOther = pair ? C.ahspPrice(pair.data, H).total : null;
      var hspRab = curMode === "RAB" ? pCur : pOther;
      var hspRap = curMode === "RAP" ? pCur : pOther;

      var h = modeBarHtml(true) + '<div data-bar></div>';
      h += '<div class="dc-tools"><a class="btn btn--sm" href="#' + set + '">← Kembali ke Daftar</a><strong class="dc-title">' + esc(code) + "</strong>" +
        (isEmptyA(a) ? badge("warn", "Belum berisi koefisien") : "") +
        (MM ? "" : '<span class="muted small">Dipakai: ' + esc(usageTxt(uu) || "belum ada") + "</span>") +
        (a.src ? srcBadge(a, set) + diffBadge(masterDiff(a, set, code)) : "") +
        '<button type="button" class="btn btn--sm" data-act="toggle-ahsp-viz">' + (ahspShowViz ? "Sembunyikan Visual" : "📐 Tampilkan Visual") + "</button>" +
        (!ro && masterDiff(a, set, code) === "diff" ? '<button type="button" class="btn btn--sm" data-act="upd" data-c="' + esc(code) + '">Perbarui dari master</button>' : "") + "</div>";

      if (!MM) {
        var diffP = (hspRab != null && hspRap != null) ? (hspRab - hspRap) : null;
        var effP = (diffP != null && hspRab > 0) ? (diffP / hspRab * 100) : null;
        h += '<div class="dc-pair-strip">' +
          '<div class="dc-pair-strip__item"><span>HSP Mode RAB</span><strong>' + (hspRab != null ? rp(hspRab) : "Belum ada") + "</strong></div>" +
          '<div class="dc-pair-strip__item"><span>HSP Mode RAP</span><strong>' + (hspRap != null ? rp(hspRap) : "Belum ada") + "</strong></div>" +
          '<div class="dc-pair-strip__item"><span>Selisih / Efisiensi</span><strong class="' + (diffP == null ? "" : diffP >= 0 ? "dc-diff-save" : "dc-diff-over") + '">' +
            (diffP != null ? ((diffP >= 0 ? "+" : "−") + rp(Math.abs(diffP)) + (effP != null ? " (" + (diffP >= 0 ? "+" : "−") + nf(Math.abs(effP), 1) + "%)" : "")) : "Klik mode lawan di atas untuk membuat pasangan") + "</strong></div>" +
          "</div>";
      }

      if (msg) h += '<p class="dc-msg" role="status">' + esc(msg) + "</p>";
      h += '<div class="dc-ahsp-split' + (ahspShowViz ? "" : " is-no-viz") + '">' +
        '<aside class="dc-ahsp-viz" aria-label="Visualisasi &amp; koefisien parametrik"><div data-ahsp-viz></div></aside>' +
        '<div class="dc-ahsp-form">';
      h += '<div class="dc-grid2"><label class="dc-w2">Uraian pekerjaan' + (ro ? "<p>" + esc(a.name) + "</p>" : '<input class="dc-in" data-h="name" value="' + esc(a.name) + '">') + "</label>" +
        '<label>Satuan' + (ro ? "<p>" + esc(a.unit) + "</p>" : unitSelect(a.unit, 'data-h="unit"', "Satuan")) + "</label>" +
        '<label>Biaya umum &amp; keuntungan (%)' + (ro ? "<p>" + esc(a.ohPct) + "%</p>" : '<input class="dc-in" type="number" inputmode="decimal" step="any" min="0" data-h="ohPct" value="' + esc(a.ohPct) + '">') + "</label></div>";
      a.groups.forEach(function (g, gi) {
        var k = GK[gi];
        h += '<h3 class="dc-h3">' + letter(gi) + ". " + esc(g.name) + '</h3><div class="dc-twrap"><table class="dc-table"><thead><tr><th>No</th><th>Uraian komponen</th><th>Kode</th><th>Sat</th><th class="num">Koefisien</th><th class="num">Harga satuan (Rp)</th><th class="num">Jumlah (Rp)</th>' + (ro ? "" : "<th></th>") + "</tr></thead><tbody>";
        if (!g.rows.length) h += '<tr><td colspan="8" class="dc-empty">Belum ada komponen.</td></tr>';
        g.rows.forEach(function (r, ri) {
          var x = rowPrice(g, r);
          h += '<tr data-g="' + gi + '" data-r="' + ri + '">' + td(ri + 1, "ctr") + td(esc(r.name)) + td('<a href="../harga/#' + k + ":" + encodeURIComponent(r.code) + '" title="Buka di Bahan, Jasa &amp; Sewa">' + esc(r.code) + "</a>", "ctr") + td(esc(r.unit || ""), "ctr") +
            td(ro ? nf(r.koef, 4) : '<input class="dc-in dc-n" type="number" inputmode="decimal" step="any" min="0" data-k="koef" value="' + esc(r.koef == null ? "" : r.koef) + '" aria-label="Koefisien ' + esc(r.name) + '">', "num") +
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
        (set === "DOING" ? '<button type="button" class="btn btn--sm" data-act="cpme" data-to="PUPR-REFRESH">Salin ulang dari AHSP PUPR ' + (MM ? "(master)" : "(proyek)") + "</button>" : "") +
        '<span class="dc-spacer"></span><button type="button" class="btn btn--sm btn--danger" data-act="delA">Hapus analisa ini</button></div>';
      h += MM ? '<p class="muted small">Harga komponen mengikuti harga dasar master (Jakarta, kota bawaan). Proyek memakai harga proyeknya sendiri setelah memanggil analisa ini.</p>' :
        '<p class="muted small">Harga komponen mengikuti <a href="../harga/">Bahan, Jasa &amp; Sewa</a> proyek. Item yang memakai kode ini: lihat <a href="../rab/">RAB</a> dan <a href="../rap/">RAP</a>.</p>';
      h += '</div></div>';
      msg = ""; ed.innerHTML = h; saver(set).bind($("[data-bar]", ed)); paintA();
      var vizHost = $("[data-ahsp-viz]", ed);
      if (vizHost && window.DADetailGuide) {
        window.DADetailGuide.mount(vizHost, {
          mode: "ahsp",
          itemName: a.name || "",
          itemUnit: a.unit || "",
          onApplyAhsp: canEdit() ? function (rows, tpl) {
            var nAdd = applyGuideRowsToAhsp(A()[cur], rows, tpl, saver(set));
            if (nAdd) {
              detail(cur);
              toast(nAdd + " komponen koefisien dari panduan " + tpl.name + " dimasukkan ke AHSP " + cur + ".", "ok");
            }
          } : null
        });
      }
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
      var rabIt = RABSET[set] && !MM ? itemsFor("rab") : [], rapIt = RAPSET[set] && !MM ? itemsFor("rap") : [];
      if (RABSET[set] && !MM) {
        var diff = 0; rabIt.forEach(function (it) { diff += (+it.vol || 0) * (hs - (+it.hs || 0)); });
        u += '<h3 class="dc-h3">Dipakai di RAB (' + rabIt.length + " item)</h3>";
        if (!rabIt.length) u += '<p class="muted small">Belum ada item RAB yang memakai kode ' + esc(cur) + " dari set ini.</p>";
        else {
          u += itemTbl(rabIt, ["Kode WBS", "Uraian", "Vol", "HS di RAB", "HSP analisa"], function (it) { return td(esc(it.wbs), "ctr") + td(esc(nm(it))) + td(nf(it.vol, 2), "num") + td(nf(it.hs), "num") + td(nf(hs), "num"); });
          if (canEdit()) u += '<p><button type="button" class="btn btn--primary" data-act="apply"' + (p.total > 0 ? "" : " disabled") + '>Terapkan HSP ke ' + rabIt.length + ' item RAB berkode ini</button> <span class="muted small">Selisih nilai RAB bila diterapkan: ' + (diff >= 0 ? "+" : "−") + rp(Math.abs(diff)) + ". Tidak otomatis; dikonfirmasi dulu.</span></p>";
        }
      }
      if (RAPSET[set] && !MM) {
        u += '<h3 class="dc-h3">Dipakai di RAP (' + rapIt.length + " item)</h3>";
        if (!rapIt.length) u += '<p class="muted small">Belum ada item RAP yang memakai kode ' + esc(cur) + " dari set ini (atur di kolom AHSP RAP pada halaman RAP).</p>";
        else {
          u += itemTbl(rapIt, ["Kode WBS", "Uraian", "Vol", "HS material RAP", "HS jasa RAP", "Dari AHSP: material / jasa"], function (it) { return td(esc(it.wbs), "ctr") + td(esc(nm(it))) + td(nf(it.vol, 2), "num") + td(nf(it.hsMaterial), "num") + td(nf(it.hsJasa), "num") + td(nf(sp.hsMaterial) + " / " + nf(sp.hsJasa), "num"); });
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
      conf("Terapkan HSP Rp " + nf(hs) + " ke " + n + " item RAB berkode " + cur + " (" + SETTAB[set] + ")?\n\nSelisih nilai RAB: " + (diff >= 0 ? "+" : "−") + "Rp " + nf(Math.abs(diff), 2) + ".\nHarga satuan lama diganti. RAP tidak berubah bila sudah diisi.", { title: "Terapkan HSP ke RAB", okLabel: "Terapkan" }, function () {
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
      conf("Terapkan AHSP " + cur + " (" + SETTAB[set] + ") ke " + n + " item RAP?\n\nHS material Rp " + nf(sp.hsMaterial) + ", HS jasa Rp " + nf(sp.hsJasa) + ".\nPerubahan Jumlah RAP: " + (diff >= 0 ? "+" : "−") + "Rp " + nf(Math.abs(diff), 2) + ".", { title: "Terapkan AHSP ke RAP", okLabel: "Terapkan" }, function () {
        allItems(rab).forEach(function (it) { if (rapCode(it) === cur && setRap(it) === set) { it.hsMaterial = sp.hsMaterial; it.hsJasa = sp.hsJasa; } });
        C.recalcRab(rab); S.setData("rab", rab, proj); R = rab; msg = "AHSP diterapkan ke " + n + " item RAP."; toast(msg, "ok"); detail(cur);
      });
    }
    function copyA(from, code, to) {
      var src = AS[from][code]; if (!src) return false;
      var c = S.clone(src); delete c.src; if (to === "DOING") { c.ohPct = 0; }
      AS[to][code] = c; ensureFor(c, to); return true;
    }
    function ensureFor(a, s) { var keep = set; set = s; norm(a); set = keep; }
    function saveSet(s) { Object.keys(AS[s]).forEach(function (c) { var k = set; set = s; norm(AS[s][c]); set = k; }); return MM ? S.setMasterAhsp(s, AS[s]) : S.setAhsp(s, AS[s], proj); }
    function updFromMaster(codes, set0) {
      var M = S.masterAhsp(set0), n = 0;
      codes.forEach(function (c) { if (M[c] && AS[set0][c]) { var a = S.clone(M[c]); a.src = { set: S.masterKey(set0).slice(5), at: S.now(), by: (S.session() || {}).username || "" }; AS[set0][c] = a; n++; } });
      if (n) saveSet(set0); return n;
    }

    function openCleanupModal() {
      var scope = "all";
      function unusedList(sc) {
        var sets = sc === "all" ? ASETS : [set];
        var out = [];
        sets.forEach(function (stK) {
          var uMap = usageMap(stK, R);
          Object.keys(AS[stK] || {}).sort(function (a, b) { return codeKey(a) < codeKey(b) ? -1 : 1; }).forEach(function (c) {
            if (!uMap[c]) out.push({ set: stK, code: c, name: (AS[stK][c] || {}).name || "", unit: (AS[stK][c] || {}).unit || "" });
          });
        });
        return out;
      }
      var allUnused = unusedList("all");
      if (!allUnused.length) { tell("Semua analisa AHSP proyek sudah dipakai di RAB/RAP — tidak ada yang perlu dibersihkan."); return; }

      function renderRows(sc) {
        var rows = unusedList(sc);
        if (!rows.length) return '<p class="muted small" style="padding:12px">Tidak ada analisa tak terpakai pada cakupan ini.</p>';
        return rows.map(function (r) {
          return '<label class="dc-pullrow"><input type="checkbox" data-cl-s="' + esc(r.set) + '" data-cl-c="' + esc(r.code) + '" checked>' +
            '<span class="badge badge--neutral">' + esc(SETSHORT[r.set]) + "</span><strong>" + esc(r.code) + "</strong><span>" + esc(r.name) + '</span><span class="muted small">' + esc(r.unit) + "</span></label>";
        }).join("");
      }

      DAUI.modal({
        title: "Bersihkan AHSP Tak Terpakai",
        wide: true,
        dismiss: null,
        body: '<div class="dc-pull">' +
          '<p class="small">Analisa di bawah ini <strong>tidak dipakai di RAB maupun RAP</strong> proyek ini. Hapus yang tidak dibutuhkan agar daftar AHSP &amp; DHSP tetap ramping.</p>' +
          '<div class="dc-tools" style="margin:6px 0"><label class="dc-inl small">Cakupan <select class="dc-in" id="cl-scope"><option value="all">Semua set proyek (RAB &amp; RAP · ' + nf(allUnused.length) + ')</option><option value="cur">Set aktif saja (' + esc(SETTAB[set]) + " · " + nf(unusedList("cur").length) + ')</option></select></label>' +
          '<button type="button" class="btn btn--sm" id="cl-all">Pilih semua</button><button type="button" class="btn btn--sm" id="cl-none">Kosongkan</button></div>' +
          '<div class="dc-pulllist" id="cl-list">' + renderRows(scope) + "</div>" +
          '<label class="dc-chk"><input type="checkbox" id="cl-dhsp" checked> <strong>Otomatis bersihkan juga item Bahan, Jasa &amp; Sewa (DHSP)</strong> yang tidak lagi dirujuk oleh AHSP proyek mana pun</label>' +
          '<p class="muted small">Master perusahaan tidak ikut berubah; analisa yang dihapus dapat dipanggil ulang kapan saja dari master.</p></div>',
        onOpen: function (w) {
          var scEl = $("#cl-scope", w), lst = $("#cl-list", w);
          scEl.addEventListener("change", function () { scope = scEl.value; lst.innerHTML = renderRows(scope); });
          $("#cl-all", w).addEventListener("click", function () { $$("[data-cl-c]", w).forEach(function (x) { x.checked = true; }); });
          $("#cl-none", w).addEventListener("click", function () { $$("[data-cl-c]", w).forEach(function (x) { x.checked = false; }); });
        },
        buttons: [
          { label: "Batal", value: false },
          { label: "Bersihkan sekarang", primary: true, danger: true, value: function (w) {
            var picked = $$("[data-cl-c]:checked", w).map(function (x) { return { set: x.getAttribute("data-cl-s"), code: x.getAttribute("data-cl-c") }; });
            if (!picked.length) { tell("Centang minimal satu analisa untuk dibersihkan."); return undefined; }
            var cleanDhsp = !!$("#cl-dhsp", w).checked;
            var touchedSets = {};
            picked.forEach(function (p) {
              if (AS[p.set] && AS[p.set][p.code]) {
                delete AS[p.set][p.code];
                if (p.set === set) delete sel[p.code];
                touchedSets[p.set] = 1;
              }
            });
            Object.keys(touchedSets).forEach(function (stK) { saveSet(stK); });
            var dhspRemoved = 0;
            if (cleanDhsp) {
              var dhCur = S.harga(proj);
              var usedCodes = {}, usedNames = {};
              ASETS.forEach(function (stK) {
                Object.keys(AS[stK] || {}).forEach(function (cK) {
                  (AS[stK][cK].groups || []).forEach(function (g) {
                    var gk = C.dhspGroup(g.name);
                    (g.rows || []).forEach(function (r) {
                      if (r.code) usedCodes[gk + "|" + String(r.code).trim().toLowerCase()] = true;
                      if (r.name) usedNames[gk + "|" + String(r.name).trim().toLowerCase()] = true;
                    });
                  });
                });
              });
              GK.forEach(function (gk) {
                var arr = dhCur[gk] || [];
                var next = arr.filter(function (r) {
                  var cKey = gk + "|" + String(r.code || "").trim().toLowerCase();
                  var nKey = gk + "|" + String(r.name || "").trim().toLowerCase();
                  return !!(usedCodes[cKey] || usedNames[nKey]);
                });
                dhspRemoved += (arr.length - next.length);
                dhCur[gk] = next;
              });
              dhCur.jasa = dhCur.upah;
              if (dhspRemoved > 0) S.setData("dhsp", dhCur, proj);
            }
            S.audit("Bersihkan AHSP tak terpakai", picked.length + " AHSP" + (dhspRemoved ? " + " + dhspRemoved + " DHSP" : ""));
            load();
            msg = "Clean up selesai: " + picked.length + " analisa AHSP tak terpakai dihapus" + (dhspRemoved ? ", dan " + dhspRemoved + " item Bahan/Jasa/Sewa (DHSP) yatim ikut dibersihkan." : ".");
            toast(msg, "ok");
            route();
            return true;
          } }
        ]
      });
    }

    function openCompareModal(initRabSet, initRabCode, initRapSet, initRapCode) {
      var rabIts = allItems(R).filter(function (it) { return it.ahsp || it.ahspRap; });
      var rabSetOpts = function (selSet) { return RABLIST.map(function (k) { return '<option value="' + k + '"' + (k === selSet ? " selected" : "") + ">" + esc(SETTAB[k]) + "</option>"; }).join(""); };
      var rapSetOpts = function (selSet) { return RAPLIST.map(function (k) { return '<option value="' + k + '"' + (k === selSet ? " selected" : "") + ">" + esc(SETTAB[k]) + "</option>"; }).join(""); };
      var codeOpts = function (stK, selCode) {
        var cs = Object.keys(AS[stK] || {}).sort(function (a, b) { return codeKey(a) < codeKey(b) ? -1 : 1; });
        return '<option value="">— Pilih kode —</option>' + cs.map(function (c) {
          return '<option value="' + esc(c) + '"' + (c === selCode ? " selected" : "") + ">" + esc(c + " — " + (AS[stK][c].name || "")) + "</option>";
        }).join("");
      };
      var defRabSet = initRabSet || (!isRapSet(set) ? set : "PUPR");
      var defRabCode = initRabCode || (cur && !isRapSet(set) ? cur : (cur && findPair(cur, set) ? cur : (Object.keys(AS[defRabSet] || {})[0] || "")));
      var defRapSet = initRapSet || (isRapSet(set) ? set : "DOING");
      var defRapCode = initRapCode || (cur && isRapSet(set) ? cur : ((AS[defRapSet] && AS[defRapSet][defRabCode]) ? defRabCode : (Object.keys(AS[defRapSet] || {})[0] || "")));

      var navHtml = rabIts.length
        ? '<div class="dc-cmp-nav">' +
            '<input type="search" class="dc-in" id="cmp-q" placeholder="Filter item pekerjaan RAB…">' +
            '<select class="dc-in" id="cmp-item" aria-label="Pilih item RAB">' +
              '<option value="">— Pilih item pekerjaan RAB (' + nf(rabIts.length) + " item) —</option>" +
              rabIts.map(function (it, idx) { return '<option value="' + idx + '">' + esc(it.wbs + " · " + nm(it) + " [RAB: " + (it.ahsp || "—") + " | RAP: " + (rapCode(it) || "—") + "]") + "</option>"; }).join("") +
            "</select>" +
            '<div class="dc-cmp-nav__btns"><button type="button" class="btn btn--sm" id="cmp-prev" title="Item sebelumnya">← Sebelumnya</button><button type="button" class="btn btn--sm" id="cmp-next" title="Item berikutnya">Berikutnya →</button></div>' +
          "</div>"
        : "";

      DAUI.modal({
        title: "Komparasi Koefisien AHSP: RAB vs RAP",
        xl: true,
        body: '<div class="dc-pull">' + navHtml +
          '<div class="dc-cmp-pick">' +
            '<div class="dc-cmp-box"><h4>AHSP RAB (Kontrak / Klien)</h4>' +
              '<select class="dc-in" id="cmp-rab-set">' + rabSetOpts(defRabSet) + "</select>" +
              '<select class="dc-in" id="cmp-rab-code">' + codeOpts(defRabSet, defRabCode) + "</select></div>" +
            '<div class="dc-cmp-box"><h4>AHSP RAP (Pelaksanaan Internal)</h4>' +
              '<select class="dc-in" id="cmp-rap-set">' + rapSetOpts(defRapSet) + "</select>" +
              '<select class="dc-in" id="cmp-rap-code">' + codeOpts(defRapSet, defRapCode) + "</select></div>" +
          '</div><div id="cmp-out"></div></div>',
        onOpen: function (w, closeModal) {
          var sRab = $("#cmp-rab-set", w), cRab = $("#cmp-rab-code", w), sRap = $("#cmp-rap-set", w), cRap = $("#cmp-rap-code", w), selIt = $("#cmp-item", w), qIt = $("#cmp-q", w), btnPrev = $("#cmp-prev", w), btnNext = $("#cmp-next", w), out = $("#cmp-out", w);
          var filteredIdx = rabIts.map(function (_, i) { return i; });

          function rebuildItemOpts(keepVal) {
            if (!selIt) return;
            var s = qIt ? qIt.value.trim().toLowerCase() : "";
            filteredIdx = [];
            var oh = '<option value="">— Pilih item pekerjaan RAB —</option>';
            rabIts.forEach(function (it, idx) {
              var lbl = it.wbs + " · " + nm(it) + " [RAB: " + (it.ahsp || "—") + " | RAP: " + (rapCode(it) || "—") + "]";
              if (s && lbl.toLowerCase().indexOf(s) < 0) return;
              filteredIdx.push(idx);
              oh += '<option value="' + idx + '"' + (String(idx) === String(keepVal) ? " selected" : "") + ">" + esc(lbl) + "</option>";
            });
            selIt.innerHTML = oh;
          }
          function selectItemIdx(idx) {
            var it = rabIts[idx]; if (!it) return;
            if (selIt) selIt.value = String(idx);
            sRab.value = setRab(it); cRab.innerHTML = codeOpts(sRab.value, it.ahsp || "");
            sRap.value = setRap(it); cRap.innerHTML = codeOpts(sRap.value, rapCode(it) || "");
            drawCmp();
          }
          function drawCmp() {
            var a1 = (AS[sRab.value] || {})[cRab.value], a2 = (AS[sRap.value] || {})[cRap.value];
            if (!a1 && !a2) { out.innerHTML = '<p class="muted small">Pilih kode AHSP RAB dan AHSP RAP di atas untuk membandingkan koefisien.</p>'; return; }
            var p1 = a1 ? C.ahspPrice(a1, H) : { subtotal: 0, ohAmount: 0, total: 0 };
            var p2 = a2 ? C.ahspPrice(a2, H) : { subtotal: 0, ohAmount: 0, total: 0 };
            var diffTot = p1.total - p2.total;
            var effPct = p1.total > 0 ? (diffTot / p1.total * 100) : 0;
            var sh = '<div class="dc-cmp-actions">' +
              '<span class="small muted">Overhead: RAB <strong>' + (a1 ? nf(a1.ohPct, 1) + "%" : "—") + "</strong> · RAP <strong>" + (a2 ? nf(a2.ohPct, 1) + "%" : "—") + "</strong></span>" +
              '<div class="dc-cmp-nav__btns">' +
                (canEdit() && a1 && cRab.value ? '<button type="button" class="btn btn--sm" data-cmp-act="copy2rap">' + (a2 ? "Timpa RAP dari RAB (OH 0%)" : "+ Buat Pasangan RAP dari RAB") + "</button>" : "") +
                (a1 && cRab.value ? '<button type="button" class="btn btn--sm" data-cmp-act="openrab">Buka di Mode RAB ↗</button>' : "") +
                (a2 && cRap.value ? '<button type="button" class="btn btn--sm" data-cmp-act="openrap">Buka di Mode RAP ↗</button>' : "") +
              "</div></div>";
            sh += '<div class="dc-cmp-summary">' +
              '<div class="dc-cmp-stat"><span>HSP RAB (' + esc(cRab.value || "—") + ")</span><strong>" + rp(p1.total) + "</strong></div>" +
              '<div class="dc-cmp-stat"><span>HSP RAP (' + esc(cRap.value || "—") + ")</span><strong>" + rp(p2.total) + "</strong></div>" +
              '<div class="dc-cmp-stat"><span>Selisih / Efisiensi (RAB − RAP)</span><strong class="' + (diffTot >= 0 ? "dc-diff-save" : "dc-diff-over") + '">' + (diffTot >= 0 ? "+" : "−") + rp(Math.abs(diffTot)) + " (" + (diffTot >= 0 ? "+" : "−") + nf(Math.abs(effPct), 1) + "%)</strong></div>" +
            "</div>";
            GK.forEach(function (gk, gi) {
              var g1 = a1 && (a1.groups || []).filter(function (g) { return C.dhspGroup(g.name) === gk; })[0];
              var g2 = a2 && (a2.groups || []).filter(function (g) { return C.dhspGroup(g.name) === gk; })[0];
              var map = {}, ord = [];
              var addR = function (rows, side) {
                (rows || []).forEach(function (r) {
                  var k = (r.code || r.name || "").trim();
                  if (!k) return;
                  if (!map[k]) {
                    var hit = C.dhspFind(r.code, r.name, gk, H);
                    map[k] = { code: r.code || "", name: r.name || k, unit: r.unit || "", price: hit ? (+hit.price || 0) : (+r.price || 0), k1: 0, k2: 0 };
                    ord.push(k);
                  }
                  if (side === 1) map[k].k1 += (+r.koef || 0); else map[k].k2 += (+r.koef || 0);
                });
              };
              if (g1) addR(g1.rows, 1);
              if (g2) addR(g2.rows, 2);
              if (!ord.length) return;
              sh += '<h4 class="dc-h3">' + letter(gi) + ". " + esc(GAHSP[gk]) + '</h4><div class="dc-twrap"><table class="dc-table"><thead><tr><th>Komponen</th><th>Sat</th><th class="num">Koef RAB</th><th class="num">Koef RAP</th><th class="num">Δ Koef</th><th class="num">Biaya RAB</th><th class="num">Biaya RAP</th><th class="num">Selisih (Rp)</th></tr></thead><tbody>' +
                ord.map(function (k) {
                  var r = map[k], dk = r.k1 - r.k2, b1 = r.k1 * r.price, b2 = r.k2 * r.price, db = b1 - b2;
                  var cls = Math.abs(dk) < 0.0001 ? "" : (dk > 0 ? "dc-diff-save" : "dc-diff-over");
                  return "<tr><td><strong>" + esc(r.name) + '</strong> <span class="muted small">' + esc(r.code) + '</span></td><td class="ctr">' + esc(r.unit) + "</td>" +
                    '<td class="num">' + nf(r.k1, 4) + '</td><td class="num">' + nf(r.k2, 4) + "</td>" +
                    '<td class="num ' + cls + '">' + (dk > 0 ? "+" : dk < 0 ? "−" : "") + nf(Math.abs(dk), 4) + "</td>" +
                    '<td class="num">' + nf(b1, 0) + '</td><td class="num">' + nf(b2, 0) + "</td>" +
                    '<td class="num ' + (db >= 0 ? "dc-diff-save" : "dc-diff-over") + '">' + (db > 0 ? "+" : db < 0 ? "−" : "") + nf(Math.abs(db), 0) + "</td></tr>";
                }).join("") + "</tbody></table></div>";
            });
            out.innerHTML = sh;
          }
          sRab.addEventListener("change", function () { cRab.innerHTML = codeOpts(sRab.value, ""); drawCmp(); });
          sRap.addEventListener("change", function () { cRap.innerHTML = codeOpts(sRap.value, ""); drawCmp(); });
          cRab.addEventListener("change", drawCmp);
          cRap.addEventListener("change", drawCmp);
          if (qIt) qIt.addEventListener("input", function () { rebuildItemOpts(selIt ? selIt.value : ""); });
          if (selIt) selIt.addEventListener("change", function () { if (selIt.value !== "") selectItemIdx(+selIt.value); });
          if (btnPrev) btnPrev.addEventListener("click", function () {
            if (!filteredIdx.length) return;
            var curPos = selIt && selIt.value !== "" ? filteredIdx.indexOf(+selIt.value) : 0;
            var nextPos = curPos > 0 ? curPos - 1 : filteredIdx.length - 1;
            selectItemIdx(filteredIdx[nextPos]);
          });
          if (btnNext) btnNext.addEventListener("click", function () {
            if (!filteredIdx.length) return;
            var curPos = selIt && selIt.value !== "" ? filteredIdx.indexOf(+selIt.value) : -1;
            var nextPos = (curPos + 1) % filteredIdx.length;
            selectItemIdx(filteredIdx[nextPos]);
          });
          out.addEventListener("click", function (ev) {
            var btn = ev.target.closest("[data-cmp-act]"); if (!btn) return;
            var ca = btn.getAttribute("data-cmp-act");
            if (ca === "openrab" && cRab.value) { closeModal(true); location.hash = "#" + sRab.value + ":" + encodeURIComponent(cRab.value); }
            else if (ca === "openrap" && cRap.value) { closeModal(true); location.hash = "#" + sRap.value + ":" + encodeURIComponent(cRap.value); }
            else if (ca === "copy2rap" && cRab.value && canEdit()) {
              copyA(sRab.value, cRab.value, sRap.value);
              saveSet(sRap.value);
              cRap.innerHTML = codeOpts(sRap.value, cRab.value);
              toast("Analisa " + cRab.value + " disalin ke " + SETTAB[sRap.value] + " (OH 0%).", "ok");
              drawCmp();
              route();
            }
          });
          drawCmp();
        },
        buttons: [{ label: "Tutup", primary: true, value: true }]
      });
    }

    function route() {
      var h = hashDec(), i = h.indexOf(":"), code = "";
      h = h.replace(/^ANALISIS/, "PROYEK");
      if (i > 0 && ASETS.indexOf(h.slice(0, i)) >= 0) { set = h.slice(0, i); code = h.slice(i + 1); }
      else if (ASETS.indexOf(h) >= 0) set = h; else { set = "PUPR"; code = h; }
      AH.set = set;
      rememberSet(set);
      if (MM && !h) return;
      if (code && A()[code]) detail(code); else { cur = null; list(); }
    }
    ed.addEventListener("input", function (e) {
      var t = e.target;
      if (t.hasAttribute("data-ahsp-navq")) {
        ahspNavQ = t.value;
        var nl = $("[data-ahsp-navlist]", ed);
        if (nl) nl.innerHTML = buildAhspNavHtml();
        return;
      }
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
      if (t.hasAttribute("data-h") && t.getAttribute("data-h") === "unit") { A()[cur].unit = t.value; paintA(); saver(set).mark(); }
      else if (t.hasAttribute("data-act-set")) { saver(set).flush(); location.hash = "#" + t.value; }
      else if (t.hasAttribute("data-sel")) { sel[t.getAttribute("data-sel")] = t.checked; list(); }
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
      else if (act === "toggle-ahsp-nav") { ahspShowNav = !ahspShowNav; list(); }
      else if (act === "ahsp-nav-go") {
        var gs = b.getAttribute("data-set"), gc = b.getAttribute("data-code"), gw = b.getAttribute("data-wbs");
        if (gc && (AS[gs] || {})[gc]) {
          sv.flush();
          location.hash = "#" + gs + ":" + encodeURIComponent(gc);
        } else {
          toast("Pekerjaan " + gw + (gc ? " merujuk kode " + gc + " yang belum ada di set " + gs : " belum memiliki kode AHSP di RAB") + ". Pilih atau buat AHSP di RAB atau di sini.", "info");
        }
      }
      else if (act === "toggle-ahsp-viz" && cur) { ahspShowViz = !ahspShowViz; detail(cur); }
      else if (act === "guide" && cur) {
        if (!window.DADetailGuide) { tell("Modul panduan visual belum termuat. Muat ulang halaman."); return; }
        var aCur = A()[cur];
        if (!aCur) return;
        DAUI.modal({
          title: "Panduan Visual & Pecah Koefisien — " + cur,
          wide: true,
          body: '<div id="ahsp-dg-host"></div>',
          onOpen: function (w, closeModal) {
            var host = $("#ahsp-dg-host", w);
            if (!host) return;
            window.DADetailGuide.mount(host, {
              mode: "ahsp",
              layout: "modal",
              itemName: aCur.name || "",
              itemUnit: aCur.unit || "",
              onApplyAhsp: canEdit() ? function (rows, tpl) {
                var added = 0;
                ensure(aCur);
                (rows || []).forEach(function (r) {
                  if (!r || !(r.koef > 0)) return;
                  var gi = r.ahspGroup === "upah" ? 0 : r.ahspGroup === "sewa" ? 2 : 1;
                  var grp = aCur.groups[gi];
                  if (!grp) return;
                  var gk = GK[gi];
                  var pool = (H && H[gk]) || [];
                  var low = String(r.label || "").toLowerCase();
                  var matched = pool.filter(function (x) {
                    var xn = String(x.name || "").toLowerCase();
                    return xn && (xn.indexOf(low.split(" ")[0]) >= 0 && low.split(" ").slice(0, 2).every(function (tk) { return tk.length < 3 || xn.indexOf(tk) >= 0; }));
                  })[0];
                  var code = matched ? matched.code : ("G-" + tpl.id.toUpperCase().slice(0, 3) + "-" + (grp.rows.length + 1));
                  var name = matched ? matched.name : r.label;
                  var unit = matched ? (matched.unit || r.unit) : r.unit;
                  var price = matched ? (+matched.price || 0) : 0;
                  var existing = grp.rows.filter(function (x) { return String(x.name || "").toLowerCase() === String(name).toLowerCase(); })[0];
                  if (existing) {
                    existing.koef = r.koef;
                  } else {
                    grp.rows.push({ code: code, name: name, unit: unit, koef: r.koef, price: price });
                  }
                  added++;
                });
                if (added) {
                  sv.mark();
                  detail(cur);
                  toast(added + " komponen koefisien dari panduan " + tpl.name + " dimasukkan ke AHSP " + cur + ". Klik Simpan untuk menyimpan.", "ok");
                  if (typeof closeModal === "function") closeModal(true);
                }
              } : null
            });
          },
          buttons: [{ label: "Tutup", primary: true, value: true }]
        });
      }
      else if (act === "af") { af = b.getAttribute("data-v") || ""; list(); }
      else if (act === "switchmode") {
        sv.flush();
        var m = b.getAttribute("data-m");
        var dest = m === "RAP" ? (AGROUP[1].k.indexOf(lastRapSet) >= 0 ? lastRapSet : "DOING") : (AGROUP[0].k.indexOf(lastRabSet) >= 0 ? lastRabSet : "PUPR");
        location.hash = "#" + dest;
      }
      else if (act === "flipmode" && cur) {
        var m2 = b.getAttribute("data-m");
        if (m2 === modeOf(set)) return;
        sv.flush();
        var existing = findPair(cur, set);
        if (existing) {
          location.hash = "#" + existing.set + ":" + encodeURIComponent(cur);
        } else if (canEdit()) {
          var created = ensurePair(cur, set);
          if (created) {
            toast("Pasangan " + m2 + " untuk " + cur + " dibuat otomatis (" + SETTAB[created.set] + ").", "ok");
            location.hash = "#" + created.set + ":" + encodeURIComponent(cur);
          }
        } else {
          tell("Analisa " + cur + " belum memiliki versi " + m2 + ".");
        }
      }
      else if (act === "mkpair" && canEdit()) {
        sv.flush();
        var pc = b.getAttribute("data-c");
        var resP = ensurePair(pc, set);
        if (resP) {
          toast("Pasangan " + modeOf(resP.set) + " untuk " + pc + " dibuat otomatis.", "ok");
          list();
        }
      }
      else if (act === "syncpairs" && !MM && canEdit()) {
        sv.flush();
        var miss = missingRapPairs();
        if (!miss.length) { tell("Semua AHSP RAB sudah memiliki pasangan AHSP RAP."); return; }
        conf("Buat otomatis " + miss.length + " pasangan AHSP RAP (di " + SETTAB.DOING + ", overhead 0%) untuk semua AHSP RAB yang belum punya versi RAP?", { title: "Sinkronkan Pasangan RAB → RAP", okLabel: "Sinkronkan sekarang" }, function () {
          var createdN = 0;
          miss.forEach(function (m) {
            var mM = S.masterAhsp ? (S.masterAhsp("DOING") || {})[m.code] : null;
            var c = S.clone(mM || AS[m.fromSet][m.code]);
            delete c.src;
            if (!mM) c.ohPct = 0;
            AS.DOING = AS.DOING || {};
            AS.DOING[m.code] = c;
            ensureFor(c, "DOING");
            createdN++;
          });
          if (createdN) { saveSet("DOING"); load(); msg = createdN + " pasangan AHSP RAP berhasil dibuat otomatis."; toast(msg, "ok"); list(); }
        });
      }
      else if (act === "pull") {
        sv.flush();
        pullAhspModal(set, function (st, t) {
          load();
          // Otomatis pastikan setiap AHSP RAB yang dipanggil dari master juga punya pasangan RAP (DOING)
          if (!MM && !isRapSet(st)) {
            var autoN = 0;
            Object.keys(AS[st] || {}).forEach(function (c) {
              if (!findPair(c, st)) {
                var mM = S.masterAhsp ? (S.masterAhsp("DOING") || {})[c] : null;
                var cl = S.clone(mM || AS[st][c]);
                delete cl.src;
                if (!mM) cl.ohPct = 0;
                AS.DOING = AS.DOING || {};
                AS.DOING[c] = cl;
                ensureFor(cl, "DOING");
                autoN++;
              }
            });
            if (autoN) { saveSet("DOING"); t += " (" + autoN + " pasangan RAP ikut disinkronkan)"; }
          }
          msg = t;
          if (st !== set) location.hash = "#" + st; else route();
        });
      }
      else if (act === "cleanup" && !MM && canEdit()) {
        sv.flush();
        openCleanupModal();
      }
      else if (act === "compare" && !MM) {
        sv.flush();
        openCompareModal();
      }
      else if (act === "upd") { var uc = b.getAttribute("data-c"); conf("Perbarui analisa " + uc + " dengan versi master? Suntingan di proyek untuk analisa ini akan ditimpa.", { title: "Perbarui dari master", okLabel: "Perbarui", danger: true }, function () { sv.flush(); updFromMaster([uc], set); msg = "Analisa " + uc + " diperbarui dari master."; toast(msg, "ok"); route(); }); }
      else if (act === "updsel") {
        var uch = Object.keys(sel).filter(function (x) { return sel[x] && A()[x] && A()[x].src; });
        conf("Perbarui " + uch.length + " analisa yang dicentang dengan versi master? Suntingan di proyek akan ditimpa.", { title: "Perbarui dari master", okLabel: "Perbarui", danger: true }, function () { sv.flush(); var n = updFromMaster(uch, set); sel = {}; msg = n + " analisa diperbarui dari master."; toast(msg, "ok"); route(); });
      }
      else if (act === "settab") { sv.flush(); location.hash = "#" + b.getAttribute("data-s"); }
      else if (act === "newa") {
        var c = g("code");
        if (!c || !g("name") || !g("unit")) { tell("Kode, uraian, dan satuan wajib diisi."); return; }
        if (A()[c]) { tell("Kode " + c + " sudah ada di " + SETTAB[set] + "."); return; }
        A()[c] = { name: g("name"), unit: g("unit"), total: 0, subtotal: 0, ohPct: isRapSet(set) ? 0 : 10, ohAmount: 0, groups: GK.map(function (k) { return { name: GAHSP[k], rows: [] }; }) };
        sv.mark(); sv.save(true);
        if (!MM && !isRapSet(set) && !findPair(c, set)) {
          ensurePair(c, set);
          msg = "Analisa " + c + " dibuat di RAB & pasangan RAP disiapkan otomatis.";
        } else {
          msg = "Analisa " + c + " dibuat. Tambahkan komponen di bawah.";
        }
        location.hash = "#" + set + ":" + encodeURIComponent(c);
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
        if (n3) { AS.PROYEK = AS.PROYEK; saveSet("PROYEK"); } sel = {}; msg = n3 + " analisa disalin ke Analisa sendiri" + (sk3 ? "; " + sk3 + " sudah ada dan dilewati." : "."); toast(msg, n3 ? "ok" : "info"); list();
      } else if (act === "cpme") {
        var to = b.getAttribute("data-to"), cc2 = cur;
        if (to === "PUPR-REFRESH") { conf("Timpa analisa " + cc2 + " di AHSP RAP do/ing dengan salinan terbaru dari PUPR (overhead 0)?", { okLabel: "Timpa", danger: true }, function () { if (!AS.PUPR[cc2]) { tell("Kode " + cc2 + " tidak ada di PUPR."); return; } copyA("PUPR", cc2, "DOING"); saveSet("DOING"); msg = "Disalin ulang dari PUPR."; detail(cc2); }); return; }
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
        A()[nc] = S.clone(A()[cur]); delete A()[nc].src; sv.mark(); sv.save(true); msg = "Salinan " + cur + " dibuat sebagai " + nc + "."; location.hash = "#" + set + ":" + encodeURIComponent(nc);
      } else if (act === "delA") {
        var uu = usageMap(set, R)[cur], un = uu ? uu.rab + uu.rap : 0;
        conf("Hapus analisa " + cur + " — " + A()[cur].name + " dari " + SETTAB[set] + "?" + (un ? "\n\n" + un + " item RAB/RAP masih memakai kode ini; kodenya akan menunjuk ke analisa yang tidak ada." : ""), { title: "Hapus analisa", okLabel: "Hapus", danger: true }, function () {
          delete A()[cur]; sv.mark(); sv.save(true); msg = "Analisa dihapus."; location.hash = "#" + set; route();
        });
      }
    });
    root.addEventListener("click", function (e) { if (e.target.closest(".dc-docs [data-act]")) flushAll(); }, true);
    var AF = IM() && IM().ahsp, pnl = AF && IM().panel(impMount(ed), { id: "ahsp", title: "Impor AHSP",
      help: '<p class="muted small">Satu baris per komponen. Kolom wajib: <code>kode_analisa</code>, <code>uraian_analisa</code>, <code>satuan_analisa</code>, <code>kelompok</code> (upah | bahan | alat), <code>kode_komponen</code>, <code>uraian_komponen</code>, <code>satuan_komponen</code>, <code>koefisien</code>. Opsional <code>harga</code>, <code>overhead_pct</code>. Koefisien: titik atau koma dibaca desimal. Masuk ke set yang sedang dibuka' + (MM ? " (master)." : " di proyek ini; master tidak berubah.") + "</p>",
      modes: [["merge", "Gabung: tambah kode baru, timpa kode yang sama, sisanya tetap"], ["replace", "Ganti: isi set diganti seluruhnya dengan berkas"]],
      template: function () { AF.template("template-ahsp.xlsx"); },
      analyze: function (text, mode) {
        var r = AF.analyze(text, A(), mode, true); if (r.fatal) return r;
        var c = r.cnt; r.ok = c.ok;
        r.html = IM().sumHtml({ ok: c.ok, add: c.add, upd: c.upd, err: c.bad, del: c.del }, r.rowErr.length ? ' <span class="badge badge--bad">' + nf(r.rowErr.length) + " baris galat</span>" : "") +
          '<p class="muted small">Set tujuan: <strong>' + esc(SETTAB[set]) + "</strong> · " + nf(c.an) + " analisa, " + nf(c.comp) + " komponen.</p>" + skipNote(r) +
          prevTable(["Kode", "Uraian", "Sat", "Komponen", "Masalah"], r.A.map(function (x) { return { line: x.rows.length ? x.rows[0].line : "", st: x.st, cells: [esc(x.code), esc(x.name), esc(x.unit), nf(x.rows.length), esc(x.errs.concat(x.warns).join("; "))] }; })) +
          (r.rowErr.length ? prevTable(["Analisa", "Masalah"], r.rowErr.map(function (x) { return { line: x.line, st: "err", cells: [esc(x.code || ""), esc(x.msg)] }; })) : "");
        return r;
      },
      apply: function (r, mode) {
        return askP(mode === "replace" ? "Ganti seluruh isi " + SETTAB[set] + (MM ? " (master)" : " di proyek ini") + " dengan berkas? " + r.cnt.del + " analisa yang tidak ada di berkas akan dihapus." : null, { title: "Ganti AHSP", okLabel: "Ganti", danger: true }).then(function (ok) {
          if (!ok) return null;
          saver(set).flush();
          var old = AS[set], M = mode === "replace" ? {} : Object.assign({}, old);
          r.A.forEach(function (x) { if (x.st === "add" || x.st === "upd") M[x.code] = AF.build(x, old[x.code]); });
          AS[set] = M;
          if (!saveSet(set)) throw new Error("Gagal menyimpan (hanya Team Leader ke atas, atau penyimpanan penuh).");
          load(); list();
          return "AHSP diimpor ke " + SETTAB[set] + ": " + r.cnt.add + " baru, " + r.cnt.upd + " diperbarui" + (r.cnt.del ? ", " + r.cnt.del + " dihapus" : "") + ".";
        });
      } });
    function io(k) {
      var base = "ahsp-" + I2slug(SETSHORT[set]) + (MM ? "-master" : "-" + pslug()) + "-" + S.today();
      if (k === "xlsx") IM().xlsx(base + ".xlsx", [{ name: "AHSP " + SETSHORT[set], rows: AF.rows(A(), false), widths: AF.WIDTHS }]);
      else if (k === "csv") IM().download(base + ".csv", IM().csv(AF.rows(A(), true)));
      else if (k === "tpl") AF.template("template-ahsp.xlsx");
      else if (k === "imp" && pnl) { if (cur) { location.hash = "#" + set; } pnl.open(); }
    }
    function I2slug(x) { return IM().slug(String(x).toLowerCase()); }
    onUndo(function () { load(); route(); });
    load(); route();
    return { route: route, io: io };
  }

  /* =====================================================
     POP-UP HUB AHSP (dipakai langsung dari RAB & RAP):
       - Kiri: Visualisasi Parametrik & Koefisien (DADetailGuide)
       - Kanan: 3 Tab (Pilih Kode AHSP | Buat/Sunting AHSP | Terapkan HSP)
     ===================================================== */
  function openAhspHubModal(opts) {
    var mode = opts.mode || "RAB"; // "RAB" | "RAP"
    var item = opts.item || {};
    var AS = opts.AS || {};
    var H = opts.H || {};
    var projCode = opts.projCode || S.current();
    var sets = opts.sets || (mode === "RAP" ? RAPLIST : RABLIST);
    var curSet = opts.initSet && sets.indexOf(opts.initSet) >= 0 ? opts.initSet : sets[0];
    var curCode = opts.initCode || "";
    var tab = opts.initTab || (curCode && (AS[curSet] || {})[curCode] ? "edit" : "pick");
    var qPick = "";
    var ro = !canEdit();

    function ensureObj(a) {
      if (!a.groups || !a.groups.length) {
        a.groups = [
          { name: "TENAGA KERJA", rows: [] },
          { name: "BAHAN", rows: [] },
          { name: "PERALATAN", rows: [] }
        ];
      }
      while (a.groups.length < 3) a.groups.push({ name: ["TENAGA KERJA", "BAHAN", "PERALATAN"][a.groups.length], rows: [] });
      a.groups.forEach(function (g) { if (!Array.isArray(g.rows)) g.rows = []; });
      if (a.ohPct == null) a.ohPct = mode === "RAP" ? 0 : 10;
      return a;
    }

    // Draft AHSP object untuk tab Buat/Sunting
    var existing = curCode && AS[curSet] && AS[curSet][curCode] ? AS[curSet][curCode] : null;
    var draft = existing
      ? ensureObj(S.clone(existing))
      : ensureObj({ name: nm(item) || "", unit: item.unit || "m²", ohPct: mode === "RAP" ? 0 : 10, groups: [] });
    var draftCode = existing ? curCode : (curCode || ((mode === "RAP" ? "RAP." : "A.") + String(item.wbs || "NEW").replace(/[^A-Za-z0-9.]/g, "")));
    var draftSet = curSet;

    DAUI.modal({
      title: "AHSP " + mode + " — " + esc(item.wbs || "") + " " + esc(nm(item) || ""),
      xl: true,
      dismiss: null,
      body:
        '<div class="dc-ahpop-bar">' +
          '<div class="dc-ahpop-tabs" style="border:0">' +
            '<button type="button" class="dc-ahpop-tab" data-ahp-tab="pick">1. Pilih Kode AHSP</button>' +
            '<button type="button" class="dc-ahpop-tab" data-ahp-tab="edit">2. Buat / Sunting AHSP</button>' +
            '<button type="button" class="dc-ahpop-tab" data-ahp-tab="apply">3. Terapkan HSP</button>' +
          '</div>' +
          '<button type="button" class="btn btn--sm btn--ghost" data-ahp-act="toggle-viz">Sembunyikan Visual</button>' +
        '</div>' +
        '<div class="dc-ahpop-grid" data-ahp-grid>' +
          '<div class="dc-ahpop-viz" data-ahp-viz></div>' +
          '<div class="dc-ahpop-main">' +
            '<div data-ahp-body></div>' +
          '</div>' +
        '</div>',
      onOpen: function (w, closeModal) {
        var vizHost = $("[data-ahp-viz]", w);
        var bodyHost = $("[data-ahp-body]", w);

        function paintTabs() {
          $$("[data-ahp-tab]", w).forEach(function (b) {
            b.classList.toggle("is-on", b.getAttribute("data-ahp-tab") === tab);
          });
        }

        function rowPriceLocal(gi, r) {
          var k = GK[gi], arr = (H && H[k]) || [];
          for (var i = 0; i < arr.length; i++) {
            if (r.code && arr[i].code === r.code) return +arr[i].price || 0;
          }
          return +r.price || 0;
        }

        function renderTab() {
          paintTabs();
          if (tab === "pick") {
            var setOpts = sets.map(function (st) {
              return '<option value="' + esc(st) + '"' + (st === curSet ? " selected" : "") + ">" + esc(SETTAB[st] || st) + " (" + Object.keys(AS[st] || {}).length + ")</option>";
            }).join("");
            var pool = AS[curSet] || {};
            var s = qPick.trim().toLowerCase();
            var codes = Object.keys(pool).sort(function (a, b) { return codeKey(a) < codeKey(b) ? -1 : 1; }).filter(function (c) {
              if (!s) return true;
              return (c + " " + (pool[c].name || "") + " " + (pool[c].unit || "")).toLowerCase().indexOf(s) >= 0;
            });
            var rows = codes.slice(0, 80).map(function (c) {
              var a = pool[c], p = C.ahspPrice(a, H).total;
              return '<div class="dc-ahpop-row">' +
                '<strong>' + esc(c) + '</strong>' +
                '<span>' + esc(a.name || "") + '</span>' +
                '<span class="muted ctr">' + esc(a.unit || "") + '</span>' +
                '<strong class="num">' + rp(p) + '</strong>' +
                '<div class="btn-row">' +
                  '<button type="button" class="dc-mini-btn" data-ahp-act="edit-this" data-c="' + esc(c) + '">Sunting</button>' +
                  '<button type="button" class="dc-mini-btn dc-mini-btn--pri" data-ahp-act="pick-apply" data-c="' + esc(c) + '">Pilih &amp; Terapkan</button>' +
                '</div>' +
              '</div>';
            }).join("") || '<p class="muted small" style="padding:16px;text-align:center">Tidak ada AHSP yang cocok di set ini. Klik tab <strong>Buat / Sunting AHSP</strong> untuk membuat baru.</p>';
            bodyHost.innerHTML =
              '<div class="dc-tools" style="margin-bottom:8px">' +
                '<select class="dc-in" data-ahp-f="pickset" style="width:auto">' + setOpts + '</select>' +
                '<input type="search" class="dc-in" data-ahp-f="pickq" placeholder="Cari kode atau uraian AHSP…" value="' + esc(qPick) + '" style="flex:1">' +
              '</div>' +
              '<div class="dc-ahpop-list">' + rows + '</div>' +
              (codes.length > 80 ? '<p class="muted small">Menampilkan 80 dari ' + codes.length + ' AHSP. Persempit pencarian.</p>' : '');
          } else if (tab === "edit") {
            var setOpts2 = sets.map(function (st) {
              return '<option value="' + esc(st) + '"' + (st === draftSet ? " selected" : "") + ">" + esc(SETTAB[st] || st) + "</option>";
            }).join("");
            var pr = C.ahspPrice(draft, H);
            var gHtml = draft.groups.map(function (g, gi) {
              var k = GK[gi];
              var trs = g.rows.length ? g.rows.map(function (r, ri) {
                var px = rowPriceLocal(gi, r);
                return '<tr data-eg="' + gi + '" data-er="' + ri + '">' +
                  '<td>' + esc(r.name || "") + ' <span class="muted small">' + esc(r.code || "") + '</span></td>' +
                  '<td class="ctr">' + esc(r.unit || "") + '</td>' +
                  '<td class="num"><input type="number" step="any" min="0" class="dc-in dc-n" style="min-width:74px;width:78px;padding:3px 6px;min-height:28px" data-ek="koef" value="' + esc(r.koef == null ? "" : r.koef) + '"' + (ro ? " disabled" : "") + '></td>' +
                  '<td class="num"><input type="number" step="any" min="0" class="dc-in dc-n" style="min-width:86px;width:90px;padding:3px 6px;min-height:28px" data-ek="price" value="' + esc(px) + '"' + (ro ? " disabled" : "") + '></td>' +
                  '<td class="num"><strong>' + nf(r2((+r.koef || 0) * px), 0) + '</strong></td>' +
                  (ro ? '' : '<td class="ctr"><button type="button" class="dc-x" style="width:24px;height:24px" data-ahp-act="delr">×</button></td>') +
                '</tr>';
              }).join("") : '<tr><td colspan="6" class="muted small" style="text-align:center;padding:8px">Belum ada komponen.</td></tr>';
              return '<div style="margin-bottom:8px"><strong style="font-size:11.5px;text-transform:uppercase">' + letter(gi) + ". " + esc(g.name) + '</strong>' +
                '<div class="dc-twrap" style="margin:4px 0"><table class="dc-table" data-no-tnav="1"><thead><tr><th>Komponen</th><th>Sat</th><th class="num">Koef</th><th class="num">Harga</th><th class="num">Jumlah</th>' + (ro ? '' : '<th></th>') + '</tr></thead><tbody>' + trs + '</tbody></table></div>' +
                (!ro ? '<div class="dc-pick" style="margin:0"><input type="search" class="dc-in" style="min-height:30px;font-size:12px" data-epick="' + gi + '" placeholder="+ Cari ' + esc(GNAME[k].toLowerCase()) + ' dari Bahan/Jasa/Sewa…"><ul class="dc-pickres" data-eres="' + gi + '"></ul></div>' : '') +
              '</div>';
            }).join("");
            bodyHost.innerHTML =
              '<div class="dc-ahpop-meta">' +
                '<label class="small">Set AHSP<select class="dc-in" style="min-height:32px;font-size:12px" data-ef="set"' + (ro ? " disabled" : "") + '>' + setOpts2 + '</select></label>' +
                '<label class="small">Kode AHSP<input class="dc-in" style="min-height:32px;font-size:12px" data-ef="code" value="' + esc(draftCode) + '" placeholder="Mis. A.4.1.1"' + (ro ? " disabled" : "") + '></label>' +
                '<label class="small">Satuan' + (ro ? '<p>' + esc(draft.unit) + '</p>' : unitSelect(draft.unit, 'data-ef="unit" style="min-height:32px;font-size:12px"', "Satuan")) + '</label>' +
                '<label class="small">OH (%)<input type="number" step="any" min="0" class="dc-in" style="min-height:32px;font-size:12px" data-ef="ohPct" value="' + esc(draft.ohPct) + '"' + (ro ? " disabled" : "") + '></label>' +
              '</div>' +
              '<label class="small" style="display:block;margin-bottom:8px">Uraian Analisa AHSP<input class="dc-in" style="min-height:32px;font-size:12.5px;width:100%" data-ef="name" value="' + esc(draft.name) + '"' + (ro ? " disabled" : "") + '></label>' +
              '<div style="max-height:36vh;overflow-y:auto;padding-right:2px">' + gHtml + '</div>' +
              '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 10px;background:#f5f5f3;border-radius:6px;margin-top:6px">' +
                '<div><span class="small muted">Harga Satuan Pekerjaan (F):</span> <strong style="font-size:15px" data-ahp-total>' + rp(pr.total) + '</strong></div>' +
                (!ro ? '<button type="button" class="btn btn--sm btn--primary" data-ahp-act="save-apply">Simpan AHSP &amp; Terapkan ke Item</button>' : '') +
              '</div>';
          } else {
            // Tab 3: Apply HSP
            var aObj = (AS[draftSet] || {})[draftCode] || draft;
            var pNew = C.ahspPrice(aObj, H);
            var spNew = rapSplit(aObj, H);
            var curHs = mode === "RAP" ? (+item.hsRAP || 0) : (+item.hs || 0);
            var newHs = Math.round(mode === "RAP" ? (spNew.hsMaterial + spNew.hsJasa) : pNew.total);
            var delta = (newHs - curHs) * (+item.vol || 0);
            bodyHost.innerHTML =
              '<div class="dc-card" style="margin:0">' +
                '<p class="small" style="margin:0 0 8px">Terapkan analisa <strong>' + esc(draftCode) + '</strong> (' + esc(SETTAB[draftSet] || draftSet) + ') ke item <strong>' + esc(item.wbs || "") + ' — ' + esc(nm(item) || "") + '</strong>.</p>' +
                '<table class="dc-table dc-table--kv" data-no-tnav="1"><tbody>' +
                  '<tr><th>HS ' + mode + ' Saat Ini</th><td class="num">' + rp(curHs) + '</td></tr>' +
                  '<tr><th>HSP Hasil Analisa AHSP</th><td class="num"><strong>' + rp(newHs) + '</strong>' + (mode === "RAP" ? ' <span class="muted small">(Mat ' + nf(spNew.hsMaterial) + ' + Jasa ' + nf(spNew.hsJasa) + ')</span>' : '') + '</td></tr>' +
                  '<tr><th>Selisih Nilai (Vol ' + nf(item.vol, 2) + ' ' + esc(item.unit || "") + ')</th><td class="num"><strong>' + (delta >= 0 ? "+" : "−") + rp(Math.abs(delta)) + '</strong></td></tr>' +
                '</tbody></table>' +
                '<div class="btn-row" style="margin-top:12px">' +
                  (!ro ? '<button type="button" class="btn btn--sm btn--primary" data-ahp-act="apply-one">Terapkan ke Item Ini</button>' : '') +
                  (!ro && opts.onApplyAll ? '<button type="button" class="btn btn--sm" data-ahp-act="apply-all">Terapkan ke Semua Item Berkode ' + esc(draftCode) + '</button>' : '') +
                  '<a class="btn btn--sm btn--ghost" href="../ahsp/#' + esc(draftSet) + ":" + encodeURIComponent(draftCode) + '">Buka di Halaman AHSP ↗</a>' +
                '</div>' +
              '</div>';
          }
        }

        function saveDraftToSet() {
          var c = String(draftCode || "").trim();
          if (!c) { tell("Isi kode AHSP terlebih dahulu."); return false; }
          AS[draftSet] = AS[draftSet] || {};
          AS[draftSet][c] = S.clone(draft);
          S.setAhsp(draftSet, AS[draftSet], projCode);
          return c;
        }

        if (vizHost && window.DADetailGuide) {
          window.DADetailGuide.mount(vizHost, {
            mode: "ahsp",
            itemName: draft.name || nm(item) || "",
            itemUnit: draft.unit || item.unit || "",
            onApplyAhsp: !ro ? function (rows, tpl) {
              ensureObj(draft);
              var nAdd = 0;
              (rows || []).forEach(function (r) {
                if (!r || !(r.koef > 0)) return;
                var gi = r.ahspGroup === "upah" ? 0 : r.ahspGroup === "sewa" ? 2 : 1;
                var grp = draft.groups[gi], gk = GK[gi], pool = (H && H[gk]) || [];
                var low = String(r.label || "").toLowerCase();
                var matched = pool.filter(function (x) {
                  var xn = String(x.name || "").toLowerCase();
                  return xn && xn.indexOf(low.split(" ")[0]) >= 0;
                })[0];
                var nmR = matched ? matched.name : r.label;
                var ex = grp.rows.filter(function (x) { return String(x.name || "").toLowerCase() === String(nmR).toLowerCase(); })[0];
                if (ex) ex.koef = r.koef;
                else grp.rows.push({ code: matched ? matched.code : ("G-" + tpl.id.toUpperCase().slice(0, 3) + "-" + (grp.rows.length + 1)), name: nmR, unit: matched ? (matched.unit || r.unit) : r.unit, koef: r.koef, price: matched ? (+matched.price || 0) : 0 });
                nAdd++;
              });
              if (nAdd) {
                tab = "edit";
                renderTab();
                toast(nAdd + " koefisien dari visualisasi " + tpl.name + " dimasukkan ke AHSP.", "ok");
              }
            } : null
          });
        }

        w.addEventListener("click", function (ev) {
          var tbBtn = ev.target.closest("[data-ahp-tab]");
          if (tbBtn) { tab = tbBtn.getAttribute("data-ahp-tab"); renderTab(); return; }
          var ab = ev.target.closest("[data-ahp-act]");
          if (!ab) return;
          var a = ab.getAttribute("data-ahp-act");
          if (a === "toggle-viz") {
            var gr = $("[data-ahp-grid]", w);
            if (gr) {
              var hidden = gr.classList.toggle("is-no-viz");
              ab.textContent = hidden ? "📐 Tampilkan Visual" : "Sembunyikan Visual";
            }
          } else if (a === "pick-apply") {
            var cc = ab.getAttribute("data-c");
            if (opts.onApplied) opts.onApplied(curSet, cc, AS[curSet][cc]);
            closeModal(true);
          } else if (a === "edit-this") {
            var cc2 = ab.getAttribute("data-c");
            draftSet = curSet; draftCode = cc2; draft = ensureObj(S.clone(AS[curSet][cc2]));
            tab = "edit"; renderTab();
          } else if (a === "delr") {
            var tr = ab.closest("tr");
            draft.groups[+tr.dataset.eg].rows.splice(+tr.dataset.er, 1);
            renderTab();
          } else if (a === "addc") {
            var gi = +ab.getAttribute("data-g"), idx = +ab.getAttribute("data-i");
            var r0 = ((H && H[GK[gi]]) || [])[idx];
            if (r0) { draft.groups[gi].rows.push({ code: r0.code, name: r0.name, unit: r0.unit || "", koef: 1, price: +r0.price || 0 }); renderTab(); }
          } else if (a === "save-apply") {
            var savedCode = saveDraftToSet();
            if (!savedCode) return;
            if (opts.onApplied) opts.onApplied(draftSet, savedCode, AS[draftSet][savedCode]);
            toast("AHSP " + savedCode + " disimpan & diterapkan.", "ok");
            closeModal(true);
          } else if (a === "apply-one") {
            var savedC = (AS[draftSet] && AS[draftSet][draftCode]) ? draftCode : saveDraftToSet();
            if (!savedC) return;
            if (opts.onApplied) opts.onApplied(draftSet, savedC, AS[draftSet][savedC]);
            toast("HSP dari AHSP " + savedC + " diterapkan.", "ok");
            closeModal(true);
          } else if (a === "apply-all" && opts.onApplyAll) {
            var savedC2 = (AS[draftSet] && AS[draftSet][draftCode]) ? draftCode : saveDraftToSet();
            if (!savedC2) return;
            opts.onApplyAll(draftSet, savedC2, AS[draftSet][savedC2]);
            closeModal(true);
          }
        });

        w.addEventListener("input", function (ev) {
          var t = ev.target;
          if (t.getAttribute("data-ahp-f") === "pickq") {
            qPick = t.value;
            var pos = t.selectionStart;
            renderTab();
            var qi = $('[data-ahp-f="pickq"]', w);
            if (qi) { qi.focus(); try { qi.setSelectionRange(pos, pos); } catch (e) {} }
            return;
          }
          var ef = t.getAttribute("data-ef");
          if (ef) {
            if (ef === "code") draftCode = t.value;
            else if (ef === "ohPct") draft.ohPct = num(t.value);
            else draft[ef] = t.value;
            var totEl = $("[data-ahp-total]", w);
            if (totEl) totEl.textContent = rp(C.ahspPrice(draft, H).total);
            return;
          }
          var ek = t.getAttribute("data-ek");
          if (ek) {
            var tr = t.closest("tr");
            var row = draft.groups[+tr.dataset.eg].rows[+tr.dataset.er];
            if (row) {
              row[ek] = num(t.value);
              var totEl2 = $("[data-ahp-total]", w);
              if (totEl2) totEl2.textContent = rp(C.ahspPrice(draft, H).total);
              var cells = tr.cells;
              if (cells && cells[4]) cells[4].innerHTML = "<strong>" + nf(r2((+row.koef || 0) * (+row.price || rowPriceLocal(+tr.dataset.eg, row))), 0) + "</strong>";
            }
            return;
          }
          if (t.hasAttribute("data-epick")) {
            var gi = +t.getAttribute("data-epick"), k = GK[gi], s = t.value.trim().toLowerCase(), ul = $('[data-eres="' + gi + '"]', w), rows = (H && H[k]) || [], out = [];
            if (s) rows.forEach(function (r, i) { if (out.length < 18 && (r.code + " " + r.name).toLowerCase().indexOf(s) >= 0) out.push(i); });
            ul.innerHTML = !s ? "" : out.length ? out.map(function (i) { var r = rows[i]; return '<li><button type="button" data-ahp-act="addc" data-g="' + gi + '" data-i="' + i + '"><strong>' + esc(r.code) + "</strong> " + esc(r.name) + ' <span class="muted">' + esc(r.unit || "") + " · Rp " + nf(r.price, 0) + "</span></button></li>"; }).join("") :
              '<li class="muted small">Tidak ditemukan di Bahan/Jasa/Sewa.</li>';
          }
        });

        w.addEventListener("change", function (ev) {
          var t = ev.target;
          if (t.getAttribute("data-ahp-f") === "pickset") { curSet = t.value; renderTab(); }
          else if (t.getAttribute("data-ef") === "set") { draftSet = t.value; }
          else if (t.getAttribute("data-ef") === "unit") { draft.unit = t.value; }
        });

        renderTab();
      },
      buttons: [{ label: "Tutup", value: false }]
    });
  }

  /* =====================================================
     RAB — editor bertingkat
     ===================================================== */
  function startRab(root, ed) {
    var rab, AS, H, open = [], q = "", msg = "", touched = false, chk = [], RABDEF = "PUPR", showNav = true, navQ = "";
    try { var rd0 = localStorage.getItem("da_rabset"); if (RABSET[rd0] && rd0 !== "PROYEK") RABDEF = rd0; } catch (e) { }
    var sv = mk("rab", function () { C.recalcRab(rab); return rab; }, { del: {
      label: "Hapus RAB", done: "RAB proyek dihapus.",
      has: function () { return !!(S.data("rab", sv.projectCode) || []).length; },
      confirm: "Hapus seluruh RAB proyek ini (semua seksi, item, volume, dan rencana mingguan)? RAP, jadwal, kurva S, dan kalender yang mengikuti RAB ikut kosong. Dokumen RAB yang sudah dibuat tetap ada. Tindakan ini tercatat di log audit dan hanya bisa dikembalikan dari cadangan harian." } });
    function load() { rab = S.data("rab", sv.projectCode) || []; AS = ahspSets(sv.projectCode); H = S.harga(sv.projectCode); touched = false; chk = C.rabCheck ? C.rabCheck(rab) : []; }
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
    function downstreamWbsCount() {
      var wbsSet = {};
      allItems(rab).forEach(function (it) { if (it.wbs) wbsSet[it.wbs] = 1; });
      var keys = Object.keys(wbsSet);
      if (!keys.length) return 0;
      var cnt = 0;
      var bl = S.data("baseline", sv.projectCode);
      if (bl && typeof bl === "object" && Object.keys(bl).length) cnt++;
      CHK.forEach(function (t) {
        S.docs.list({ type: t }).forEach(function (d) {
          var js = JSON.stringify(d.data || {});
          for (var k = 0; k < keys.length; k++) {
            if (js.indexOf('"' + keys[k] + '"') >= 0) { cnt++; break; }
          }
        });
      });
      return cnt;
    }
    function renumber(force) {
      var wbsMap = {}, changed = 0;
      var locked = !force && downstreamWbsCount() > 0;
      rab.forEach(function (s, si) {
        var c = si + 1;
        s.no = roman(c);
        s.c = c;
        var k = 0;
        (s.subs || []).forEach(function (b) {
          var ss = 0;
          if (b.no !== "-") {
            k++;
            ss = k;
            b.no = letter(k - 1);
          }
          b.ss = ss;
          if (locked) {
            (b.items || []).forEach(function (it) {
              if (!it.wbs) { it.wbs = nextWbs(s, b, it.group || ""); changed++; }
            });
            return;
          }
          var grpIdx = {}, grpSeq = 0, grpCount = {};
          (b.items || []).forEach(function (it) {
            var gName = String(it.group || "").trim();
            var g = 0;
            if (gName) {
              var gk = gName.toLowerCase();
              if (grpIdx[gk] == null) { grpSeq++; grpIdx[gk] = grpSeq; }
              g = grpIdx[gk];
            }
            grpCount[g] = (grpCount[g] || 0) + 1;
            var oldW = String(it.wbs || "");
            var newW = c + "." + pad2(ss) + "." + pad2(g) + "." + pad2(grpCount[g]);
            if (oldW !== newW) {
              if (oldW) wbsMap[oldW] = newW;
              it.wbs = newW;
              changed++;
            }
          });
        });
      });
      if (changed && Object.keys(wbsMap).length) {
        // Sinkronkan referensi prasyarat jadwal (it.pred)
        allItems(rab).forEach(function (it) {
          if (!it.pred) return;
          it.pred = String(it.pred).split(",").map(function (tok) {
            var tr = tok.trim();
            return wbsMap[tr] || tr;
          }).join(", ");
        });
        // Sinkronkan kunci WBS di Spesifikasi Teknik proyek
        var sp = S.data("spektek", sv.projectCode);
        if (sp && sp.items && typeof sp.items === "object") {
          var nextItems = {}, spChanged = false;
          Object.keys(sp.items).forEach(function (oldK) {
            var nk = wbsMap[oldK] || oldK;
            if (nk !== oldK) spChanged = true;
            nextItems[nk] = sp.items[oldK];
          });
          if (spChanged) {
            sp.items = nextItems;
            S.setData("spektek", sp, sv.projectCode);
          }
        }
        // Sinkronkan kunci WBS di baseline jadwal bila ada
        var bl = S.data("baseline", sv.projectCode);
        if (bl && typeof bl === "object") {
          var blChanged = false;
          if (Array.isArray(bl.items)) {
            bl.items.forEach(function (bi) {
              if (bi && bi.wbs && wbsMap[bi.wbs]) { bi.wbs = wbsMap[bi.wbs]; blChanged = true; }
            });
          } else if (bl.byWbs && typeof bl.byWbs === "object") {
            var nextBl = {};
            Object.keys(bl.byWbs).forEach(function (ok) {
              var nk = wbsMap[ok] || ok;
              if (nk !== ok) blChanged = true;
              nextBl[nk] = bl.byWbs[ok];
            });
            bl.byWbs = nextBl;
          }
          if (blChanged) S.setData("baseline", bl, sv.projectCode);
        }
      }
      return changed;
    }
    function ensureRapAhsp(code, st) {
      if (!code || !AS[st] || !AS[st][code]) return;
      if ((AS.DOING && AS.DOING[code]) || (AS.PROYEK && AS.PROYEK[code])) return;
      var mM = S.masterAhsp ? (S.masterAhsp("DOING") || {})[code] : null;
      var cl = S.clone(mM || AS[st][code]);
      delete cl.src;
      if (!mM) cl.ohPct = 0;
      AS.DOING = AS.DOING || {};
      AS.DOING[code] = cl;
      S.setAhsp("DOING", AS.DOING, sv.projectCode);
    }
    function itemQ(it) { return (it.wbs + " " + nm(it) + " " + (it.group || "") + " " + (it.ahsp || "")).toLowerCase(); }

    function inp(f, v, cls, type, label, ph) {
      return '<input class="dc-in ' + (cls || "") + '"' + (type ? ' type="number" inputmode="decimal" step="any" min="0"' : "") + (ph ? ' placeholder="' + esc(ph) + '"' : "") + ' data-f="' + f + '" value="' + esc(v == null ? "" : v) + '" aria-label="' + esc(label) + '">';
    }
    function syncUnitUi(container, attrName, unitVal) {
      var u = String(unitVal || "").trim();
      if (!u || !container) return;
      var sel = $('[' + attrName + ']', container);
      if (!sel) return;
      if (sel.tagName === "SELECT") {
        var found = false;
        for (var k = 0; k < sel.options.length; k++) if (sel.options[k].value === u) { found = true; break; }
        if (!found) { var opt = document.createElement("option"); opt.value = u; opt.textContent = u; sel.appendChild(opt); }
        sel.value = u;
      } else {
        sel.value = u;
      }
    }
    function itemCard(it, ii, bi, si) {
      var ro = !canEdit(), a = it.ahsp, st = setRab(it), dlId = "dl-g-" + si + "-" + bi;
      var h = '<article class="dc-rab-card dc-item" data-i="' + ii + '"' + (ro ? "" : ' draggable="true"') + ">";
      h += '<div class="dc-rab-card__top">';
      if (!ro) h += '<span class="dc-drag-handle" title="Tarik untuk memindahkan pekerjaan (kode WBS otomatis urut dari atas ke bawah)" aria-hidden="true">⋮⋮</span>';
      h += '<span class="dc-rab-wbs">' + esc(it.wbs) + "</span>";
      h += ro ? '<span class="dc-rab-name">' + esc(nm(it)) + "</span>" : '<input class="dc-in dc-rab-name" data-f="name" value="' + esc(nm(it)) + '" placeholder="Uraian pekerjaan *" aria-label="Uraian pekerjaan">';
      h += '<div class="dc-rab-totals"><span class="dc-rab-jml">Rp <span class="dc-j"></span></span><span class="dc-rab-bob"><span class="dc-b"></span>%</span></div>';
      if (!ro) h += '<div class="dc-rab-ops"><button type="button" class="dc-x" data-act="itup" title="Naikkan urutan" aria-label="Naikkan">↑</button><button type="button" class="dc-x" data-act="itdn" title="Turunkan urutan" aria-label="Turunkan">↓</button><button type="button" class="dc-x" data-act="itmove" title="Pindah ke seksi / sub lain (atau keluar dari sub)" aria-label="Pindah pekerjaan">⇄</button><button type="button" class="dc-x" data-act="itdel" title="Hapus item" aria-label="Hapus item">×</button></div>';
      h += "</div>";
      h += '<div class="dc-rab-grid">';
      h += '<label class="dc-rab-field"><span>Kelompok (Sub Detail)</span>' + (ro ? '<span class="small">' + esc(it.group || "—") + "</span>" : '<input class="dc-in" list="' + dlId + '" data-f="group" value="' + esc(it.group || "") + '" placeholder="mis. PEK. KOLOM 15x15" aria-label="Kelompok pekerjaan">') + "</label>";
      h += '<label class="dc-rab-field"><span>Satuan</span>' + (ro ? '<span class="small">' + esc(it.unit || "—") + "</span>" : unitSelect(it.unit, 'data-f="unit"', "Satuan")) + "</label>";
      var bvAll = S.data("vol_backup");
      var bvEntry = bvAll && bvAll.byWbs && bvAll.byWbs[it.wbs];
      var bvCount = (bvEntry && Array.isArray(bvEntry.rows)) ? bvEntry.rows.length : 0;
      var bvBtn = '<button type="button" class="dc-mini-btn' + (bvCount ? " dc-mini-btn--pri" : "") + '" data-act="bv-pop" title="Pecah perhitungan volume via Pop-Up (atau buka panel Backup Volume)">' + (bvCount ? "📐 " + bvCount + " brs" : "+ Pecah") + '</button>';
      h += '<label class="dc-rab-field"><span>Volume ' + bvBtn + '</span>' + (ro ? '<span class="small num">' + nf(it.vol, 2) + "</span>" : inp("vol", it.vol, "dc-n", 1, "Volume", "0")) + "</label>";
      h += '<label class="dc-rab-field"><span>Harga Satuan (Rp)</span>' + (ro ? '<span class="small num">' + nf(it.hs) + "</span>" : inp("hs", it.hs, "dc-n", 1, "Harga satuan", "0")) + "</label>";
      h += '<div class="dc-rab-field dc-rab-field--wide"><span>Analisa AHSP ' +
        (!ro ? '<span style="display:inline-flex;gap:3px"><button type="button" class="dc-mini-btn" data-act="ahsp-pop" title="Pilih atau sunting kode AHSP via Pop-Up dengan visualisasi">Pilih/Edit</button><button type="button" class="dc-mini-btn" data-act="ahsp-new" title="Buat AHSP baru langsung dari item RAB ini">+ Buat</button>' + (a && AS[st][a] ? '<button type="button" class="dc-mini-btn dc-mini-btn--pri" data-act="ahsp-apply" title="Terapkan HSP AHSP ke item RAB ini">↧ Apply</button>' : '') + '</span>' : '') +
        '</span><div class="dc-rab-ahsp-row">' +
        (ro ? '<span class="small">' + esc((st === "PUPR" ? "" : SETSHORT[st] + " ") + (a || "—")) + "</span>"
          : '<select class="dc-in dc-ss" data-f="ahspSet" aria-label="Set AHSP">' + RABOPT(st) + '</select><input class="dc-in" list="dl-ahsp-' + st + '" data-f="ahsp" value="' + esc(a || "") + '" placeholder="Kode AHSP" aria-label="Kode AHSP">') +
        (a && AS[st][a] ? ' <a class="dc-lnk" href="' + ahHref(st, a) + '" title="Buka analisa ' + esc(a) + " di " + esc(SETTAB[st]) + '">↗</a>' : "") +
        "</div></div>";
      h += "</div></article>";
      return h;
    }
    function subHtml(sec, si, sub, bi) {
      var ro = !canEdit(), named = sub.no !== "-", id = "dl-g-" + si + "-" + bi, groups = [];
      sub.items.forEach(function (it) { if (it.group && groups.indexOf(it.group) < 0) groups.push(it.group); });
      var h = '<div class="dc-sub" data-b="' + bi + '">';
      if (named) h += '<div class="dc-subhead"><strong class="dc-no">' + esc(sub.no) + "</strong>" + (ro ? '<span class="dc-nm">' + esc(sub.name) + "</span>" : '<input class="dc-in dc-nm" data-bf="name" value="' + esc(sub.name) + '" aria-label="Nama sub kategori">') +
        '<span class="dc-tot num dc-btot"></span>' + (ro ? "" : '<button type="button" class="dc-x" data-act="subup" aria-label="Naikkan sub kategori">↑</button><button type="button" class="dc-x" data-act="subdn" aria-label="Turunkan sub kategori">↓</button><button type="button" class="dc-x" data-act="subdel" aria-label="Hapus sub kategori">×</button>') + "</div>";
      else if (sec.subs.length > 1) h += '<div class="dc-subhead"><span class="badge badge--neutral">Langsung di bawah kategori</span><span class="dc-tot num dc-btot"></span></div>';
      h += '<datalist id="' + id + '">' + groups.map(function (g) { return '<option value="' + esc(g) + '">'; }).join("") + "</datalist>";
      h += '<div class="dc-rab-list" data-drop-list="1">';
      if (!sub.items.length) h += '<div class="dc-rab-empty">Belum ada item di sini.' + (ro ? "" : " Tarik item ke area ini atau tambah di bawah.") + "</div>";
      var lastG = "", grpNum = 0;
      sub.items.forEach(function (it, ii) {
        var gName = String(it.group || "").trim();
        if (gName !== lastG) {
          lastG = gName;
          if (gName) {
            grpNum++;
            var gCnt = 0;
            for (var k = ii; k < sub.items.length && String(sub.items[k].group || "").trim() === gName; k++) gCnt++;
            h += '<div class="dc-grphead" data-grp="' + esc(gName) + '"><span class="dc-grphead__no">' + grpNum + '.</span><strong class="dc-grphead__nm">' + esc(gName) + '</strong><span class="badge badge--neutral">' + gCnt + ' item</span><span class="dc-tot num dc-gtot"></span></div>';
          }
        }
        h += itemCard(it, ii, bi, si);
      });
      h += "</div>";
      if (!ro) {
        h += '<div class="dc-rab-addcard"><h4 class="dc-rab-addcard__title">+ Tambah Pekerjaan Baru</h4><div class="dc-rab-addgrid">' +
          '<label class="dc-w2">Uraian pekerjaan *<input class="dc-in" data-a="name" placeholder="Contoh: Pasang bekisting / Pasangan dinding hebel" aria-label="Uraian item baru"></label>' +
          '<label>Kelompok (Sub Kategori Detail)<input class="dc-in" list="' + id + '" data-a="group" placeholder="mis. PEK. KOLOM PRAKTIS 15x15" aria-label="Kelompok item baru"></label>' +
          '<label>Satuan *' + unitSelect("", 'data-a="unit"', "Satuan item baru") + "</label>" +
          '<label>Volume<input class="dc-in dc-n" type="number" inputmode="decimal" step="any" min="0" data-a="vol" placeholder="0" aria-label="Volume item baru"></label>' +
          '<label>Harga Satuan (Rp)<input class="dc-in dc-n" type="number" inputmode="decimal" step="any" min="0" data-a="hs" placeholder="0 atau otomatis AHSP" aria-label="HS item baru"></label>' +
          '<label class="dc-w2">Analisa AHSP (opsional — otomatis isi satuan, HS &amp; RAP)<div class="dc-rab-ahsp-row"><select class="dc-in dc-ss" data-a="ahspSet" aria-label="Set AHSP item baru">' + RABOPT(RABDEF) + '</select><input class="dc-in" list="dl-ahsp-' + RABDEF + '" data-a="ahsp" placeholder="Pilih kode AHSP…" aria-label="Kode AHSP item baru"></div></label>' +
          '<div><button type="button" class="btn btn--primary" data-act="itadd" style="width:100%">+ Tambah Item</button></div>' +
          "</div></div>";
      }
      return h + "</div>";
    }
    function secHtml(sec, si) {
      var ro = !canEdit(), op = open.indexOf(sec) >= 0;
      var h = '<section class="dc-sec" data-s="' + si + '"><header class="dc-sechead"><button type="button" class="dc-tgl" data-act="tgl" aria-expanded="' + op + '" aria-label="Buka atau tutup kategori">' + (op ? "▾" : "▸") + "</button><strong class=\"dc-no\">" + esc(sec.no) + "</strong>" +
        (ro ? '<span class="dc-nm">' + esc(sec.name) + "</span>" : '<input class="dc-in dc-nm" data-sf="name" value="' + esc(sec.name) + '" aria-label="Nama kategori pekerjaan">') + '<span class="dc-tot num dc-stot"></span>' +
        (ro ? "" : '<button type="button" class="dc-x" data-act="secup" aria-label="Naikkan kategori">↑</button><button type="button" class="dc-x" data-act="secdn" aria-label="Turunkan kategori">↓</button><button type="button" class="dc-x" data-act="secdel" aria-label="Hapus kategori">×</button>') +
        '</header><div class="dc-secbody"' + (op ? "" : " hidden") + ">";
      sec.subs.forEach(function (sub, bi) { h += subHtml(sec, si, sub, bi); });
      if (!ro) h += '<div class="dc-addsub"><input class="dc-in" data-a="subname" placeholder="Nama sub kategori baru (mis. PEKERJAAN KOLOM & BALOK PRAKTIS)" aria-label="Nama sub kategori baru"><button type="button" class="btn btn--sm" data-act="subadd">+ Sub Kategori</button></div>';
      return h + "</div></section>";
    }
    function buildRabNavHtml() {
      var nq = navQ.trim().toLowerCase(), nh = "";
      rab.forEach(function (sec, si) {
        var secCnt = 0, secBody = "";
        (sec.subs || []).forEach(function (sub, bi) {
          var subCnt = 0, subBody = "", lastG = "";
          (sub.items || []).forEach(function (it, ii) {
            var gName = String(it.group || "").trim();
            if (nq && (itemQ(it) + " " + (sub.name || "") + " " + sec.no + " " + sec.name).toLowerCase().indexOf(nq) < 0) return;
            subCnt++; secCnt++;
            if (gName !== lastG) {
              lastG = gName;
              if (gName) subBody += '<button type="button" class="dc-np-grp" data-act="nav-item" data-si="' + si + '" data-bi="' + bi + '" data-ii="' + ii + '"><span>▸ ' + esc(gName) + '</span></button>';
            }
            subBody += '<button type="button" class="dc-np-item" data-act="nav-item" data-si="' + si + '" data-bi="' + bi + '" data-ii="' + ii + '" title="' + esc(it.wbs + " — " + nm(it)) + '">' +
              '<span class="dc-np-wbs">' + esc(it.wbs) + '</span><span class="dc-np-nm">' + esc(nm(it)) + '</span></button>';
          });
          if (subCnt) {
            if (sub.no && sub.no !== "-") secBody += '<button type="button" class="dc-np-sub" data-act="nav-sec" data-si="' + si + '"><span>' + esc(sub.no + ". " + (sub.name || "")) + '</span><span class="muted">' + subCnt + '</span></button>';
            secBody += subBody;
          }
        });
        if (nq && !secCnt) return;
        nh += '<button type="button" class="dc-np-sec" data-act="nav-sec" data-si="' + si + '"><span>' + esc(sec.no + ". " + sec.name) + '</span><span class="muted">' + secCnt + '</span></button>' + secBody;
      });
      return nh || '<p class="muted small" style="padding:12px;text-align:center">Tidak ada pekerjaan cocok.</p>';
    }
    function render() {
      var ro = !canEdit(), h = '<div data-bar></div>';
      h += '<div class="dc-card dc-role" style="padding:11px 14px"><p class="small"><strong>RAB = harga kontrak/tender untuk klien.</strong> Struktur 4 tingkat: Kategori → Sub Kategori → Kelompok → Pekerjaan. Klik <strong>+ Pecah</strong> untuk Backup Volume Pop-Up, atau <strong>Pilih/Edit / + Buat</strong> untuk AHSP Pop-Up dengan visualisasi.</p>' +
        (ro ? "" : '<label class="dc-inl" style="margin:4px 0 0">Set AHSP bawaan item baru <select class="dc-in" data-rabdef aria-label="Set AHSP bawaan item baru">' + RABDEFLIST.map(function (k) { return '<option value="' + k + '"' + (RABDEF === k ? " selected" : "") + ">" + esc(SETTAB[k]) + "</option>"; }).join("") + "</select></label>") +
        '</div><div data-sum></div>';
      if (msg) h += '<p class="dc-msg" role="status">' + esc(msg) + "</p>";
      h += '<div class="dc-tools">' + ioBar(true, !rab.length) + "</div>";
      h += '<div class="dc-tools"><input type="search" class="dc-in dc-q" placeholder="Cari kode WBS, kelompok, uraian, kode AHSP…" aria-label="Cari item RAB" value="' + esc(q) + '">' +
        '<button type="button" class="btn btn--sm" data-act="toggle-nav">' + (showNav ? "Sembunyikan Nav" : "☰ Tampilkan Nav") + "</button>" +
        '<button type="button" class="btn btn--sm" data-act="openall">Buka semua</button><button type="button" class="btn btn--sm" data-act="closeall">Tutup semua</button>' +
        (!ro && rab.length ? '<button type="button" class="btn btn--sm" data-act="renumwbs" title="Urutkan ulang seluruh kode WBS dari kecil ke besar">Urutkan WBS</button>' : "") +
        '<a class="btn btn--sm" href="../volume/">Backup Volume ↗</a>' +
        '<a class="btn btn--sm" href="../spesifikasi/">Spesifikasi Teknik ↗</a></div>';
      h += '<div class="dc-rab-shell' + (showNav && rab.length ? "" : " is-no-nav") + '">' +
        '<aside class="dc-navpane" aria-label="Navigasi pekerjaan RAB">' +
          '<div class="dc-navpane__head">' +
            '<strong><span>Navigasi RAB</span><span class="muted">' + allItems(rab).length + ' item</span></strong>' +
            '<input type="search" class="dc-navpane__q" data-rab-navq placeholder="Lompat ke pekerjaan…" value="' + esc(navQ) + '">' +
          '</div>' +
          '<div class="dc-navpane__list" data-rab-navlist>' + buildRabNavHtml() + '</div>' +
        '</aside>' +
        '<div class="dc-rab-main">';
      if (!rab.length) h += '<p class="fx-emptylist">RAB masih kosong.' + (ro ? "" : " Mulai dengan menambah kategori pekerjaan pertama di bawah.") + "</p>";
      rab.forEach(function (sec, si) { h += secHtml(sec, si); });
      if (!ro) h += '<div class="dc-addsec"><input class="dc-in" data-a="secname" placeholder="Nama kategori pekerjaan baru (mis. PEKERJAAN PERSIAPAN)" aria-label="Nama kategori pekerjaan baru"><button type="button" class="btn btn--primary" data-act="secadd">+ Kategori Pekerjaan</button></div>';
      if (!totalAhsp(AS)) h += emptyAhspHint(' <a href="../ahsp/">Buka AHSP proyek</a>');
      h += '</div></div>';
      RABLIST.forEach(function (st) { h += '<datalist id="dl-ahsp-' + st + '">' + Object.keys(AS[st]).sort(function (a, b) { return codeKey(a) < codeKey(b) ? -1 : 1; }).map(function (c) { return '<option value="' + esc(c) + '">' + esc(AS[st][c].name) + (AS[st][c].unit ? " (" + esc(AS[st][c].unit) + ")" : "") + "</option>"; }).join("") + "</datalist>"; });
      ed.innerHTML = h; sv.bind($("[data-bar]", ed)); paint(); filter();
    }
    function paint() {
      if (touched || sv.dirty || S.isEdited("rab")) C.recalcRab(rab);
      $$(".dc-sec", ed).forEach(function (se) {
        var sec = rab[+se.dataset.s]; if (!sec) return; $(".dc-stot", se).textContent = nf(sec.total);
        $$(".dc-sub", se).forEach(function (sb) {
          var sub = sec.subs[+sb.dataset.b]; var bt = $(".dc-btot", sb); if (bt) bt.textContent = nf(sub.total);
          var gSums = {};
          sub.items.forEach(function (it) { var g = String(it.group || "").trim(); if (g) gSums[g] = (gSums[g] || 0) + (+it.jml || 0); });
          $$(".dc-grphead", sb).forEach(function (gh) { var gt = $(".dc-gtot", gh); if (gt) gt.textContent = "Rp " + nf(gSums[gh.getAttribute("data-grp")] || 0); });
          $$(".dc-item", sb).forEach(function (card) { var it = sub.items[+card.dataset.i]; if (!it) return; $(".dc-j", card).textContent = nf(it.jml); $(".dc-b", card).textContent = nf(it.bobot, 3); });
        });
      });
      paintSum();
    }
    function paintSum() {
      var el = $("[data-sum]", ed), tot = C.rabTotal(rab), n = allItems(rab).length, rd = round10k(tot);
      var h = '<div class="dc-kpis"><div class="dc-kpi"><span>Total RAB</span><strong>' + "Rp " + nf(tot, 2) + '</strong></div><div class="dc-kpi"><span>Pembulatan (Rp 10.000)</span><strong>' + rp(rd) + '</strong></div><div class="dc-kpi"><span>Jumlah item</span><strong>' + nf(n) + "</strong></div>" +
        '<div class="dc-kpi"><span>Luas</span><strong>' + esc((S.project() || {}).area ? nf(S.project().area, 2) + " m²" : "—") + "</strong></div></div>";
      h += '<p class="small"><em>' + esc(cap(F.terbilang(rd))) + "</em></p>";
      var bl = S.data("baseline", sv.projectCode);
      if (bl && bl.lockedAt) {
        var bTot = +bl.rabTotal || 0, bDiff = tot - bTot, bPct = bTot > 0 ? (bDiff / bTot * 100) : 0;
        h += '<p class="small" style="padding:8px 10px;border:1px solid var(--line);border-radius:var(--radius);background:var(--surface)">' +
          badge("info", "Baseline terkunci") + " RAB awal: <strong>" + rp(bTot) + "</strong> (dikunci " + esc(F.dateShort(String(bl.lockedAt).slice(0, 10))) +
          (bl.lockedBy ? " oleh " + esc(bl.lockedBy) : "") + ") · Selisih CCO/revisi: <strong>" + (bDiff >= 0 ? "+" : "−") + rp(Math.abs(bDiff)) +
          " (" + (bDiff >= 0 ? "+" : "−") + nf(Math.abs(bPct), 1) + "%)</strong> · <a href=\"../jadwal/\">Lihat Kurva S Baseline</a></p>";
      }
      h += '<p class="muted small">Lihat ringkasan kategori di tab <a href="../rekapitulasi/">Rekapitulasi</a>, estimasi pekerja di tab <a href="../tenaga-kerja/">Perkiraan Tenaga Kerja</a>, dan kelas mutu di <a href="../spesifikasi/">Spesifikasi Teknik</a>.</p>';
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
          $$(".dc-item", sb).forEach(function (card) { var ok = !s || itemQ(sub.items[+card.dataset.i]).indexOf(s) >= 0; card.hidden = !ok; if (ok) any = true; });
        });
        if (s) { se.hidden = !any; body.hidden = !any; } else { se.hidden = false; body.hidden = open.indexOf(sec) < 0; }
      });
    }
    function loc(el) {
      var se = el.closest(".dc-sec"), sb = el.closest(".dc-sub"), card = el.closest(".dc-item");
      var sec = se && rab[+se.dataset.s], sub = sb && sec && sec.subs[+sb.dataset.b];
      return { sec: sec, sub: sub, si: se ? +se.dataset.s : -1, bi: sb ? +sb.dataset.b : -1, it: card && sub ? sub.items[+card.dataset.i] : null, ii: card ? +card.dataset.i : -1 };
    }
    function swap(arr, i, d) { var j = i + d; if (j < 0 || j >= arr.length) return false; var t = arr[i]; arr[i] = arr[j]; arr[j] = t; return true; }
    function structural(m) { msg = m || ""; renumber(); sv.mark(); render(); }
    function moveItemTo(fromSi, fromBi, fromIi, toSi, toBi, toIi) {
      var fSec = rab[fromSi], tSec = rab[toSi];
      if (!fSec || !tSec) return false;
      var fSub = fSec.subs[fromBi];
      if (!fSub || !fSub.items[fromIi]) return false;
      if (toBi === -1) {
        if (tSec.subs[0] && tSec.subs[0].no === "-") {
          toBi = 0;
        } else {
          tSec.subs.unshift({ no: "-", name: "", total: 0, items: [] });
          if (fromSi === toSi) fromBi += 1;
          toBi = 0;
        }
      }
      var tSub = tSec.subs[toBi];
      if (!tSub) return false;
      if (toIi == null || toIi < 0 || toIi > tSub.items.length) toIi = tSub.items.length;
      if (fromSi === toSi && fromBi === toBi) {
        if (fromIi === toIi || fromIi + 1 === toIi) return false;
        if (fromIi < toIi) toIi--;
      }
      var moved = fSub.items.splice(fromIi, 1)[0];
      tSub.items.splice(toIi, 0, moved);
      if (open.indexOf(tSec) < 0) open.push(tSec);
      touched = true;
      renumber();
      sv.mark();
      render();
      return moved;
    }
    function openMoveModal(L) {
      if (!L.it) return;
      function subOpts(si) {
        var sc = rab[si];
        var opts = '<option value="-1">— Langsung di bawah kategori (keluar dari sub) —</option>';
        if (sc) sc.subs.forEach(function (sb, bi) {
          var lbl = sb.no === "-" ? "Langsung di bawah kategori (tanpa sub)" : ("Sub " + sb.no + " — " + (sb.name || "(tanpa nama)"));
          opts += '<option value="' + bi + '"' + (si === L.si && bi === L.bi ? " selected" : "") + ">" + esc(lbl) + "</option>";
        });
        return opts;
      }
      function grpDatalist(si, bi) {
        var sc = rab[si], sb = sc && bi >= 0 ? sc.subs[bi] : null, seen = [];
        if (sb) sb.items.forEach(function (x) { if (x.group && seen.indexOf(x.group) < 0) seen.push(x.group); });
        return seen.map(function (g) { return '<option value="' + esc(g) + '">'; }).join("");
      }
      var secOpts = rab.map(function (sc, si) {
        return '<option value="' + si + '"' + (si === L.si ? " selected" : "") + ">" + esc(sc.no + ". " + sc.name) + "</option>";
      }).join("");
      var p = DAUI.modal({
        title: "Pindahkan Pekerjaan",
        dismiss: null,
        body: '<div class="dc-pull">' +
          '<p class="small"><strong>' + esc(L.it.wbs) + "</strong> — " + esc(nm(L.it)) + "</p>" +
          '<p class="muted small">Kode WBS otomatis diurutkan ulang dari kecil ke besar dan disinkronkan ke Spesifikasi Teknik &amp; prasyarat jadwal.</p>' +
          '<label class="dc-lab" for="mv-sec">Kategori Pekerjaan tujuan</label><select id="mv-sec" class="dc-in" data-mv="sec">' + secOpts + "</select>" +
          '<label class="dc-lab" for="mv-sub" style="margin-top:8px">Sub Kategori tujuan</label><select id="mv-sub" class="dc-in" data-mv="sub">' + subOpts(L.si) + "</select>" +
          '<label class="dc-lab" for="mv-grp" style="margin-top:8px">Kelompok / Sub Detail (opsional — kosongkan untuk item langsung)</label><input id="mv-grp" class="dc-in" list="dl-mv-grp" data-mv="grp" value="' + esc(L.it.group || "") + '" placeholder="mis. PEK. KOLOM PRAKTIS 15 x 15 CM"><datalist id="dl-mv-grp">' + grpDatalist(L.si, L.bi) + "</datalist>" +
          "</div>",
        buttons: [{ label: "Batal", value: null }, { label: "Pindahkan", primary: true, value: function (w) {
          return { si: +$('[data-mv="sec"]', w).value, bi: +$('[data-mv="sub"]', w).value, grp: ($('[data-mv="grp"]', w).value || "").trim() };
        } }]
      });
      var w = $$(".ui-modal").pop();
      if (w) {
        w.addEventListener("change", function (e) {
          var mv = e.target.getAttribute("data-mv");
          if (mv === "sec") {
            var subSel = $('[data-mv="sub"]', w);
            subSel.innerHTML = subOpts(+e.target.value);
            var dl = $("#dl-mv-grp", w);
            if (dl) dl.innerHTML = grpDatalist(+e.target.value, +subSel.value);
          } else if (mv === "sub") {
            var dl2 = $("#dl-mv-grp", w);
            if (dl2) dl2.innerHTML = grpDatalist(+$('[data-mv="sec"]', w).value, +e.target.value);
          }
        });
      }
      p.then(function (res) {
        if (!res) return;
        L.it.group = res.grp;
        if (res.si === L.si && res.bi === L.bi) {
          touched = true; sv.mark(); render();
          toast("Kelompok pekerjaan diperbarui.", "ok");
          return;
        }
        var mv = moveItemTo(L.si, L.bi, L.ii, res.si, res.bi, null);
        if (mv) toast("Pekerjaan dipindahkan — kode WBS sekarang " + mv.wbs + ".", "ok");
      });
    }
    function fillHs(it, code, st) {
      var p = Math.round(hspOf(code, st));
      if (!(p > 0 && p !== Math.round(+it.hs || 0))) return;
      conf("Isi harga satuan item ini dengan HSP analisa " + code + " (" + SETTAB[st] + ", Rp " + nf(p) + ")?" + (+it.hs ? "\nHS sekarang: Rp " + nf(it.hs) + "." : ""), { title: "Isi HS dari AHSP", okLabel: "Isi HS" }, function () { setHs(it, p); touched = true; sv.mark(); render(); });
    }

    var dragSrc = null, dragAllow = false;
    function clearDragUi() {
      $$(".is-dragging, .is-drop-before, .is-drop-after, .is-drop-over", ed).forEach(function (el) {
        el.classList.remove("is-dragging", "is-drop-before", "is-drop-after", "is-drop-over");
      });
    }
    ed.addEventListener("mousedown", function (e) {
      dragAllow = !e.target.closest("input, select, textarea, button, a");
    });
    ed.addEventListener("dragstart", function (e) {
      var card = e.target.closest(".dc-rab-card");
      if (!card || !canEdit() || !dragAllow) { e.preventDefault(); return; }
      var L = loc(card);
      if (!L.it) { e.preventDefault(); return; }
      dragSrc = { si: L.si, bi: L.bi, ii: L.ii };
      card.classList.add("is-dragging");
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = "move";
        try { e.dataTransfer.setData("text/plain", L.it.wbs || "rab-item"); } catch (er) {}
      }
    });
    ed.addEventListener("dragover", function (e) {
      if (!dragSrc) return;
      var card = e.target.closest(".dc-rab-card");
      var list = e.target.closest(".dc-rab-list");
      var sh = e.target.closest(".dc-sechead");
      var subh = e.target.closest(".dc-subhead");
      if (!card && !list && !sh && !subh) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
      $$(".is-drop-before, .is-drop-after, .is-drop-over", ed).forEach(function (el) {
        el.classList.remove("is-drop-before", "is-drop-after", "is-drop-over");
      });
      if (card) {
        var r = card.getBoundingClientRect();
        card.classList.add(e.clientY < r.top + r.height / 2 ? "is-drop-before" : "is-drop-after");
      } else if (list) {
        list.classList.add("is-drop-over");
      } else if (subh) {
        subh.classList.add("is-drop-over");
      } else if (sh) {
        sh.classList.add("is-drop-over");
      }
    });
    ed.addEventListener("drop", function (e) {
      if (!dragSrc) return;
      var card = e.target.closest(".dc-rab-card");
      var list = e.target.closest(".dc-rab-list");
      var sh = e.target.closest(".dc-sechead");
      var subh = e.target.closest(".dc-subhead");
      if (!card && !list && !sh && !subh) return;
      e.preventDefault();
      var src = dragSrc; dragSrc = null; clearDragUi();
      var mv = null;
      if (card) {
        var L = loc(card), r = card.getBoundingClientRect();
        var after = e.clientY >= r.top + r.height / 2;
        mv = moveItemTo(src.si, src.bi, src.ii, L.si, L.bi, L.ii + (after ? 1 : 0));
      } else if (list) {
        var L2 = loc(list);
        mv = moveItemTo(src.si, src.bi, src.ii, L2.si, L2.bi, null);
      } else if (subh) {
        var L3 = loc(subh);
        mv = moveItemTo(src.si, src.bi, src.ii, L3.si, L3.bi, null);
      } else if (sh) {
        var se = sh.closest(".dc-sec");
        if (se) mv = moveItemTo(src.si, src.bi, src.ii, +se.dataset.s, -1, null);
      }
      if (mv) toast("Urutan & kode WBS diperbarui (" + mv.wbs + ").", "ok");
    });
    ed.addEventListener("dragend", function () { dragSrc = null; clearDragUi(); });

    ed.addEventListener("input", function (e) {
      var t = e.target;
      if (t.hasAttribute("data-rab-navq")) {
        navQ = t.value;
        var nl = $("[data-rab-navlist]", ed);
        if (nl) nl.innerHTML = buildRabNavHtml();
        return;
      }
      if (t.classList.contains("dc-q")) { q = t.value; filter(); return; }
      var f = t.getAttribute("data-f"), L;
      if (f || t.hasAttribute("data-sf") || t.hasAttribute("data-bf")) touched = true;
      if (f) {
        L = loc(t); if (!L.it) return;
        if (f === "vol") L.it.vol = num(t.value); else if (f === "hs") setHs(L.it, num(t.value));
        else if (f === "name") L.it.name = t.value; else if (f === "unit") L.it.unit = t.value; else if (f === "group") L.it.group = t.value; else if (f === "ahsp" || f === "ahspSet") return;
        paint(); sv.mark(); return;
      }
      if (t.hasAttribute("data-sf")) { L = loc(t); L.sec.name = t.value; sv.mark(); paintSum(); }
      else if (t.hasAttribute("data-bf")) { L = loc(t); L.sub.name = t.value; sv.mark(); }
    });
    ed.addEventListener("change", function (e) {
      var t = e.target;
      var f = t.getAttribute("data-f");
      if (f === "group") {
        var Lg = loc(t); if (!Lg.it) return;
        touched = true; Lg.it.group = t.value.trim(); sv.mark(); render(); return;
      }
      if (f === "unit") {
        var Lu = loc(t); if (!Lu.it) return;
        touched = true; Lu.it.unit = t.value; paint(); sv.mark(); return;
      }
      if (f === "ahsp" || f === "ahspSet") {
        touched = true; var L = loc(t), card = t.closest(".dc-item"), inpA = $('[data-f="ahsp"]', card);
        if (f === "ahspSet") L.it.ahspSet = t.value; else L.it.ahsp = t.value.trim();
        var st = setRab(L.it), code = L.it.ahsp; inpA.setAttribute("list", "dl-ahsp-" + st);
        var a = $(".dc-lnk", card); if (a) a.remove();
        if (code && AS[st][code]) {
          inpA.insertAdjacentHTML("afterend", ' <a class="dc-lnk" href="' + ahHref(st, code) + '" title="Buka analisa">↗</a>');
          if (AS[st][code].unit) { L.it.unit = AS[st][code].unit; syncUnitUi(card, 'data-f="unit"', L.it.unit); }
          ensureRapAhsp(code, st);
          fillHs(L.it, code, st);
        } else if (code) autoPull(st, code, sv.projectCode, function (ok) {
          if (!ok) { toast("Kode AHSP " + code + " belum ada di " + SETTAB[st] + " proyek maupun master (buat dulu di halaman AHSP).", "info"); return; }
          AS[st] = S.ahsp(st, sv.projectCode) || {};
          ensureRapAhsp(code, st);
          if (L.it.ahsp === code) {
            if (AS[st][code] && AS[st][code].unit) { L.it.unit = AS[st][code].unit; syncUnitUi(card, 'data-f="unit"', L.it.unit); }
            fillHs(L.it, code, st);
            inpA.insertAdjacentHTML("afterend", ' <a class="dc-lnk" href="' + ahHref(st, code) + '" title="Buka analisa">↗</a>');
          }
          paint(); sv.mark(); toast("Analisa " + code + " disalin dari master " + SETTAB[st] + " ke proyek (+ pasangan RAP).", "ok");
        });
        paint(); sv.mark(); return;
      }
      if (t.getAttribute("data-a") === "ahspSet") {
        var rw = t.closest(".dc-rab-addcard");
        if (rw) $('[data-a="ahsp"]', rw).setAttribute("list", "dl-ahsp-" + t.value);
      }
      if (t.getAttribute("data-a") === "ahsp") {
        var rw2 = t.closest(".dc-rab-addcard");
        if (rw2) {
          var st2 = ($('[data-a="ahspSet"]', rw2) || {}).value || RABDEF;
          var cd2 = t.value.trim();
          var hitA = cd2 && (AS[st2] || {})[cd2];
          if (hitA) {
            if (hitA.unit) syncUnitUi(rw2, 'data-a="unit"', hitA.unit);
            var hsEl = $('[data-a="hs"]', rw2);
            if (hsEl && !hsEl.value.trim()) {
              var p2 = Math.round(hspOf(cd2, st2));
              if (p2 > 0) hsEl.value = p2;
            }
          }
        }
      }
      if (t.hasAttribute("data-rabdef") && RABSET[t.value]) {
        RABDEF = t.value; try { localStorage.setItem("da_rabset", RABDEF); } catch (er) { }
        $$('.dc-rab-addcard [data-a="ahspSet"]', ed).forEach(function (x) { x.value = RABDEF; $('[data-a="ahsp"]', x.closest(".dc-rab-addcard")).setAttribute("list", "dl-ahsp-" + RABDEF); });
      }
    });
    ed.addEventListener("click", function (e) {
      var go = e.target.closest("[data-go]");
      if (go) {
        e.preventDefault(); var pos = findWbs(rab, go.getAttribute("data-go")); if (!pos) return;
        q = ""; var sc = rab[pos[0]]; if (open.indexOf(sc) < 0) open.push(sc); render();
        var card = $$(".dc-sec", ed)[pos[0]].querySelectorAll(".dc-sub")[pos[1]].querySelectorAll(".dc-item")[pos[2]]; if (card) { card.classList.add("is-hl"); card.scrollIntoView({ block: "center" }); } return;
      }
      var b = e.target.closest("[data-act]"); if (!b) return; var act = b.getAttribute("data-act");
      if (act === "newdoc") { sv.flush(); return; }
      e.preventDefault();
      var L = loc(b);
      switch (act) {
        case "save": sv.save(true); break;
        case "reset": sv.reset(function () { load(); open = []; msg = ""; render(); }); break;
        case "del": sv.remove(function () { load(); open = []; msg = ""; render(); }); break;
        case "tgl": var i = open.indexOf(L.sec); if (i >= 0) open.splice(i, 1); else open.push(L.sec); b.textContent = i >= 0 ? "▸" : "▾"; b.setAttribute("aria-expanded", i < 0); $(".dc-secbody", b.closest(".dc-sec")).hidden = i >= 0; break;
        case "openall": open = rab.slice(); render(); break;
        case "closeall": open = []; render(); break;
        case "toggle-nav": showNav = !showNav; render(); break;
        case "nav-sec": {
          var nsi = +b.getAttribute("data-si"), nsc = rab[nsi];
          if (nsc) {
            if (open.indexOf(nsc) < 0) { open.push(nsc); render(); }
            var seEl = $$(".dc-sec", ed)[nsi];
            if (seEl) seEl.scrollIntoView({ behavior: "smooth", block: "start" });
          }
          break;
        }
        case "nav-item": {
          var isi = +b.getAttribute("data-si"), ibi = +b.getAttribute("data-bi"), iii = +b.getAttribute("data-ii");
          var isc = rab[isi];
          if (isc) {
            if (open.indexOf(isc) < 0) { open.push(isc); render(); }
            $$(".dc-item.is-hl", ed).forEach(function (x) { x.classList.remove("is-hl"); });
            var seEl2 = $$(".dc-sec", ed)[isi];
            var card2 = seEl2 && seEl2.querySelectorAll(".dc-sub")[ibi] && seEl2.querySelectorAll(".dc-sub")[ibi].querySelectorAll(".dc-item")[iii];
            if (card2) { card2.classList.add("is-hl"); card2.scrollIntoView({ behavior: "smooth", block: "center" }); }
          }
          break;
        }
        case "bv-pop": {
          if (!L.it) break;
          if (window.DABackupVol && window.DABackupVol.openPopup) {
            window.DABackupVol.openPopup(L.it, function (newVol, rowCount) {
              if (rowCount > 0) {
                L.it.vol = newVol;
                touched = true;
                C.recalcRab(rab);
                sv.mark();
                sv.save(false);
                render();
                toast("Volume " + L.it.wbs + " diperbarui dari Backup Volume: " + nf(newVol, 3), "ok");
              } else {
                render();
              }
            });
          } else {
            location.href = "../volume/#wbs=" + encodeURIComponent(L.it.wbs);
          }
          break;
        }
        case "ahsp-pop":
        case "ahsp-new":
        case "ahsp-apply": {
          if (!L.it) break;
          var initT = act === "ahsp-new" ? "edit" : (act === "ahsp-apply" ? "apply" : (L.it.ahsp && (AS[setRab(L.it)] || {})[L.it.ahsp] ? "edit" : "pick"));
          openAhspHubModal({
            mode: "RAB",
            item: L.it,
            AS: AS,
            H: H,
            projCode: sv.projectCode,
            sets: RABLIST,
            initSet: setRab(L.it),
            initCode: act === "ahsp-new" ? "" : (L.it.ahsp || ""),
            initTab: initT,
            onApplied: function (newSet, newCode, aObj) {
              L.it.ahspSet = newSet;
              L.it.ahsp = newCode;
              if (aObj && aObj.unit) L.it.unit = aObj.unit;
              ensureRapAhsp(newCode, newSet);
              var pNew = Math.round(hspOf(newCode, newSet));
              if (pNew > 0) setHs(L.it, pNew);
              touched = true;
              C.recalcRab(rab);
              sv.mark();
              render();
            },
            onApplyAll: function (newSet, newCode, aObj) {
              var pAll = Math.round(hspOf(newCode, newSet)), cnt = 0;
              allItems(rab).forEach(function (it2) {
                if (it2 === L.it || (it2.ahsp === newCode && setRab(it2) === newSet)) {
                  it2.ahspSet = newSet; it2.ahsp = newCode;
                  if (aObj && aObj.unit) it2.unit = aObj.unit;
                  if (pAll > 0) setHs(it2, pAll);
                  cnt++;
                }
              });
              ensureRapAhsp(newCode, newSet);
              touched = true; C.recalcRab(rab); sv.mark(); render();
              toast("HSP " + newCode + " diterapkan ke " + cnt + " item RAB.", "ok");
            }
          });
          break;
        }
        case "renumwbs": {
          var runRenum = function () {
            var chN = renumber(true);
            if (chN) { touched = true; sv.mark(); render(); toast(chN + " kode WBS diurutkan dari atas ke bawah (4 tingkat kelompok dipertahankan).", "ok"); }
            else toast("Semua kode WBS sudah urut dari atas ke bawah.", "info");
          };
          var refs = downstreamWbsCount();
          if (refs) {
            conf("Kode WBS sudah dirujuk di " + refs + " dokumen lapangan/baseline. Pengurutan ulang memperbarui prasyarat jadwal, spesifikasi teknik, dan baseline (dokumen transaksi lama tetap memakai kode lama). Lanjutkan?", { title: "Urutkan kode WBS", okLabel: "Tetap urutkan", danger: true }, runRenum);
          } else runRenum();
          break;
        }
        case "secadd": {
          var nmv = $('[data-a="secname"]', ed).value.trim(); if (!nmv) { tell("Isi nama seksi."); return; }
          var ns = { no: roman(rab.length + 1), name: nmv.toUpperCase(), total: 0, subs: [{ no: "-", name: "", total: 0, items: [] }] }; rab.push(ns); open.push(ns); structural("Seksi " + ns.no + " ditambahkan."); break;
        }
        case "secdel": {
          var n = L.sec.subs.reduce(function (a, s) { return a + s.items.length; }, 0);
          conf("Hapus seksi " + L.sec.no + " — " + L.sec.name + " beserta " + n + " item (" + rp(L.sec.total) + ")?" + (n ? "\n\nKode WBS akan diurutkan ulang setelah penghapusan." : ""), { title: "Hapus seksi", okLabel: "Hapus", danger: true }, function () { rab.splice(L.si, 1); structural("Seksi dihapus."); }); break;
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
        case "itup": if (swap(L.sub.items, L.ii, -1)) { renumber(); sv.mark(); render(); } break;
        case "itdn": if (swap(L.sub.items, L.ii, 1)) { renumber(); sv.mark(); render(); } break;
        case "itmove": openMoveModal(L); break;
        case "itdel": {
          var u = usageOf(L.it.wbs);
          conf("Hapus item " + L.it.wbs + " — " + nm(L.it) + " (" + rp(L.it.jml) + ")?" + (u ? "\n\nKode ini dipakai di " + u + " dokumen lapangan; dokumen itu kehilangan acuan." : ""), { title: "Hapus item", okLabel: "Hapus", danger: true }, function () { L.sub.items.splice(L.ii, 1); msg = "Item " + L.it.wbs + " dihapus."; renumber(); sv.mark(); render(); }); break;
        }
        case "itadd": {
          var row = b.closest(".dc-rab-addcard"), g = function (k) { var el = $('[data-a="' + k + '"]', row); return el ? el.value.trim() : ""; };
          var code = g("ahsp"), ast = RABSET[$('[data-a="ahspSet"]', row).value] ? $('[data-a="ahspSet"]', row).value : "PUPR";
          var unitVal = g("unit") || (code && AS[ast][code] && AS[ast][code].unit ? AS[ast][code].unit : "");
          if (!g("name") || !unitVal) { tell("Uraian dan satuan wajib diisi."); return; }
          var hs = g("hs") === "" ? 0 : num(g("hs"));
          var it = { wbs: nextWbs(L.sec, L.sub, g("group")), name: g("name"), group: g("group") || "", spec: null, unit: unitVal, vol: num(g("vol")), hsMaterial: 0, hsJasa: 0, hsRAP: hs, jmlRAP: 0, margin: 0, ahsp: code, ahspSet: ast, hs: hs, jml: 0, bobot: 0, plan: [] };
          var insert = function () {
            if (code && AS[ast][code]) {
              ensureRapAhsp(code, ast);
              if (!hs) fillHs(it, code, ast);
            }
            var pos = L.sub.items.length; if (it.group) { for (var k = L.sub.items.length - 1; k >= 0; k--) if (L.sub.items[k].group === it.group) { pos = k + 1; break; } }
            L.sub.items.splice(pos, 0, it); if (open.indexOf(L.sec) < 0) open.push(L.sec);
            renumber();
            msg = "Item " + it.wbs + " ditambahkan."; sv.mark(); render(); toast("Item " + it.wbs + " ditambahkan.", "ok");
          };
          if (code && !AS[ast][code]) conf("Kode AHSP " + code + " belum ada di " + SETTAB[ast] + ". Tetap dipakai?", { okLabel: "Tetap pakai" }, insert); else insert();
          break;
        }
      }
    });
    root.addEventListener("click", function (e) { if (e.target.closest(".dc-docs [data-act]")) flushAll(); }, true);
    var RB = IM() && IM().rab, pnl = RB && IM().panel(impMount(ed), { id: "rab", title: "Impor RAB",
      help: '<p class="muted small">Satu baris per item. Kolom wajib: <code>seksi</code>, <code>uraian</code>, <code>satuan</code>, <code>volume</code>. Disarankan <code>kode_wbs</code> agar item yang sama diperbarui, bukan ditambah. Opsional <code>sub</code>, <code>kelompok</code>, <code>spesifikasi</code>, <code>harga_satuan</code>, <code>set_ahsp</code>, <code>kode_ahsp</code>. Harga RAP dan jadwal item berkode sama tetap tersimpan.</p>',
      modes: [["merge", "Gabung: tambah item baru, perbarui item berkode sama, sisanya tetap"], ["replace", "Ganti: RAB diganti seluruhnya dengan isi berkas"]],
      template: function () { RB.template("template-rab.xlsx"); },
      analyze: function (text, mode) {
        var r = RB.analyze(text, rab, mode); if (r.fatal) return r;
        r.ok = r.cnt.ok;
        r.html = IM().sumHtml(r.cnt) + skipNote(r) + prevTable(["Kode WBS", "Seksi", "Sub", "Uraian", "Sat", "Volume", "HS", "AHSP", "Masalah"], r.items.map(function (it) {
          return { line: it.line, st: it.st, cells: [esc(it.wbs || "(otomatis)"), esc(it.sec), esc(it.sub), esc(it.name), esc(it.unit), isNaN(it.vol) ? esc(it.rawVol) : nf(it.vol, 2), isNaN(it.hs) ? esc(it.rawHs) : nf(it.hs), esc((it.set ? SETSHORT[it.set] + " " : "") + it.ahsp), esc(it.errs.join("; "))] };
        }));
        if (mode === "replace" && r.cnt.del) r.html += '<p class="mi-err small">' + nf(r.cnt.del) + " item RAB lama tidak ada di berkas dan akan dihapus. Laporan lapangan yang merujuk kodenya kehilangan acuan.</p>";
        return r;
      },
      apply: function (r, mode) {
        return askP(mode === "replace" ? "Ganti seluruh RAB proyek ini dengan isi berkas? " + r.cnt.del + " item lama yang tidak ada di berkas akan dihapus." : null, { title: "Ganti RAB", okLabel: "Ganti", danger: true }).then(function (ok) {
          if (!ok) return null;
          sv.flush();
          var nr = RB.apply(rab, r, mode, roman, letter); C.recalcRab(nr);
          if (!S.setData("rab", nr, sv.projectCode)) throw new Error("Gagal menyimpan (penyimpanan penuh).");
          load(); open = rab.length === 1 ? [rab[0]] : []; msg = ""; render();
          return "RAB diimpor: " + r.cnt.add + " item baru, " + r.cnt.upd + " diperbarui" + (r.cnt.del ? ", " + r.cnt.del + " dihapus" : "") + ".";
        });
      } });
    function io(k) {
      var base = "rab-" + pslug() + "-" + S.today();
      if (k === "xlsx") { sv.flush(); IM().xlsx(base + ".xlsx", [{ name: "RAB", rows: RB.rows(rab), widths: RB.WIDTHS }]); }
      else if (k === "csv") { sv.flush(); IM().download(base + ".csv", IM().csv(csvSafe(RB.rows(rab)))); }
      else if (k === "tpl") RB.template("template-rab.xlsx");
      else if (k === "imp" && pnl) pnl.open();
    }
    onUndo(function () { load(); render(); });
    load(); if (rab.length === 1) open = [rab[0]]; render();
    return { route: function () {}, io: io };
  }

  /* =====================================================
     RAP — biaya pelaksanaan (RAP) & margin
     ===================================================== */
  function rapStat(it) {
    var mar = (+it.jml || 0) - (+it.jmlRAP || 0), mp = it.jml ? mar / it.jml * 100 : 0;
    if (mar < 0) return ["bad", "Rugi"]; if (Math.abs(mar) < 0.5) return ["neutral", "Margin 0"]; if (mp < 10) return ["warn", "Tipis"]; return ["ok", "OK"];
  }
  function startRap(root, ed) {
    var rab, AS, H, q = "", fs = "", touched = false, chk = [], skippedNan = [], bt = null;
    var sv = mk("rab", function () { C.recalcRab(rab); return rab; });
    var bsv = mk("btl", function () { return bt; });
    function load() { rab = S.data("rab", sv.projectCode) || []; AS = ahspSets(sv.projectCode); H = S.harga(sv.projectCode); touched = false; skippedNan = []; chk = C.rabCheck ? C.rabCheck(rab) : []; bt = P() ? P().btlData(sv.projectCode) : null; }
    /* ---- biaya tidak langsung (BTL): overhead proyek, BPJS Jakon, SMKK, kontinjensi ---- */
    function bIn(k, v, lab, ro, ph) { return ro ? "<p>" + esc(v === "" || v == null ? "—" : v) + "</p>" : '<input class="dc-in" type="number" inputmode="decimal" step="any" min="0" data-bt="' + k + '" value="' + esc(v == null ? "" : v) + '" aria-label="' + lab + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : "") + ">"; }
    function btlHtml() {
      if (!bt) return '<p class="muted small">Modul biaya tidak langsung belum dimuat di halaman ini.</p>';
      var ro = !canEdit(), c = P().btlCalc(bt, agg(allItems(rab)).rapl);
      var h = '<h2 class="dc-h3">Biaya tidak langsung (BTL)</h2><p class="muted small">Biaya proyek yang tidak melekat pada item pekerjaan. Masuk ke RAP total, kurva biaya dan pembanding RAPL. Isi sesuai proyek; tidak ada angka bawaan.</p>';
      h += '<div class="dc-grid2"><label>Nilai kontrak (Rp)' + bIn("nilaiKontrak", bt.nilaiKontrak, "Nilai kontrak", ro, c.kontrakDariKtr ? "dari kontrak: " + nf(c.K) : "kosong = total RAB") + '</label>' +
        '<label>Kontinjensi (% dari RAP langsung)' + bIn("kontinjensiPct", bt.kontinjensiPct, "Kontinjensi persen", ro, "0") + "</label>" +
        '<label>BPJS Jakon (Rp, isi bila berbeda)' + bIn("jakonManual", bt.jakonManual, "BPJS Jakon manual", ro, "otomatis: " + nf(c.jakonHitung)) + "</label></div>";
      h += '<h3 class="dc-h3">Overhead proyek</h3><div class="dc-twrap"><table class="dc-table dc-btlt"><thead><tr><th>Uraian</th><th>Sat</th><th class="num">Vol</th><th class="num">Harga (Rp)</th><th class="num">Jumlah (Rp)</th>' + (ro ? "" : "<th></th>") + "</tr></thead><tbody>";
      if (!bt.oh.length) h += '<tr><td colspan="6" class="dc-empty">Belum ada baris overhead.</td></tr>';
      bt.oh.forEach(function (o, i) {
        h += '<tr data-oh="' + i + '">' + (ro ? td(esc(o.uraian)) + td(esc(o.sat || ""), "ctr") + td(nf(o.vol, 2), "num") + td(nf(o.harga), "num") :
          td('<input class="dc-in" data-ok="uraian" value="' + esc(o.uraian || "") + '" aria-label="Uraian overhead">') + td('<input class="dc-in dc-s" data-ok="sat" value="' + esc(o.sat || "") + '" aria-label="Satuan">', "ctr") +
          td('<input class="dc-in dc-n" type="number" inputmode="decimal" step="any" min="0" data-ok="vol" value="' + esc(o.vol == null ? "" : o.vol) + '" aria-label="Volume">', "num") +
          td('<input class="dc-in dc-n" type="number" inputmode="decimal" step="any" min="0" data-ok="harga" value="' + esc(o.harga == null ? "" : o.harga) + '" aria-label="Harga">', "num")) +
          td(nf(num(o.vol) * num(o.harga)), "num dc-ohj") + (ro ? "" : td('<button type="button" class="dc-x" data-act="ohdel" aria-label="Hapus baris">×</button>', "ctr")) + "</tr>";
      });
      h += "</tbody></table></div>";
      if (!ro) h += '<div class="dc-tools"><button type="button" class="btn btn--sm" data-act="ohadd">+ Baris overhead</button><button type="button" class="btn btn--sm" data-act="ohseed">Isi daftar uraian umum</button></div>';
      h += '<h3 class="dc-h3">SMKK (keselamatan konstruksi)</h3><div class="dc-twrap"><table class="dc-table dc-btlt"><thead><tr><th>Uraian</th><th class="num">Jumlah (Rp)</th>' + (ro ? "" : "<th></th>") + "</tr></thead><tbody>";
      if (!bt.smkk.length) h += '<tr><td colspan="3" class="dc-empty">Belum ada baris SMKK.</td></tr>';
      bt.smkk.forEach(function (o, i) {
        h += '<tr data-sm="' + i + '">' + (ro ? td(esc(o.uraian)) + td(nf(o.jumlah), "num") : td('<input class="dc-in" data-sk="uraian" value="' + esc(o.uraian || "") + '" aria-label="Uraian SMKK">') +
          td('<input class="dc-in dc-n" type="number" inputmode="decimal" step="any" min="0" data-sk="jumlah" value="' + esc(o.jumlah == null ? "" : o.jumlah) + '" aria-label="Jumlah SMKK">', "num") + td('<button type="button" class="dc-x" data-act="smdel" aria-label="Hapus baris">×</button>', "ctr")) + "</tr>";
      });
      h += "</tbody></table></div>";
      if (!ro) h += '<div class="dc-tools"><button type="button" class="btn btn--sm" data-act="smadd">+ Baris SMKK</button><button type="button" class="btn btn--sm" data-act="smseed">Isi 9 rincian SMKK</button></div>';
      return h + '<div data-btlsum></div>';
    }
    function btlSum(rapL) {
      var el = $("[data-btlsum]", ed); if (!el || !bt) return null;
      var c = P().btlCalc(bt, rapL), row = function (a, b, cls) { return "<tr" + (cls ? ' class="' + cls + '"' : "") + "><th>" + a + '</th><td class="num">' + b + "</td></tr>"; };
      $$("tr[data-oh]", ed).forEach(function (tr) { var o = bt.oh[+tr.dataset.oh]; if (o) $(".dc-ohj", tr).textContent = nf(num(o.vol) * num(o.harga)); });
      el.innerHTML = '<div class="dc-card dc-sum"><table class="dc-table dc-table--kv"><tbody>' + row("RAP langsung (item pekerjaan)", rp(c.rapL)) + row("Overhead proyek", rp(c.oh)) +
        row("BPJS Jakon" + (num(bt.jakonManual) > 0 ? " (manual)" : " (otomatis)"), rp(c.jakon)) + row("SMKK", rp(c.smkk)) + row("Kontinjensi (" + nf(c.kontPct, 2) + "%)", rp(c.kont)) +
        row("Total BTL", rp(c.btl), "dc-subt") + row("<strong>RAP total (langsung + BTL)</strong>", "<strong>" + rp(c.rapTotal) + "</strong>") +
        row("Nilai kontrak" + (num(bt.nilaiKontrak) ? "" : c.kontrakDariKtr ? " (dari kontrak)" : " (= total RAB)"), rp(c.K)) + row("Margin kotor (kontrak − RAP total)", rp(c.margin)) +
        row("PPh Final (" + (c.pphPct ? nf(c.pphPct, 2) + "%" : "belum diatur") + ")", rp(c.pph)) + row("<strong>Margin bersih (pratinjau)</strong>", "<strong>" + rp(c.laba) + "</strong>" + (c.K ? " · " + nf(c.labaPct, 1) + "%" : "")) +
        "</tbody></table></div>" + (c.pphPct ? "" : '<p class="muted small">Tarif PPh Final belum diatur di pengaturan pajak; margin bersih belum dipotong PPh.</p>');
      return c;
    }
    function btlInput(t) {
      if (!bt) return false;
      var k = t.getAttribute("data-bt"), ok = t.getAttribute("data-ok"), sk = t.getAttribute("data-sk"), v = t.value;
      if (k) bt[k] = v === "" ? "" : num(v);
      else if (ok) { var o = bt.oh[+t.closest("tr").dataset.oh]; o[ok] = ok === "vol" || ok === "harga" ? (v === "" ? "" : num(v)) : v; }
      else if (sk) { var m = bt.smkk[+t.closest("tr").dataset.sm]; m[sk] = sk === "jumlah" ? (v === "" ? "" : num(v)) : v; }
      else return false;
      bsv.mark(); paint(); return true;
    }
    function btlAct(act, b) {
      var has = function (list, u) { return list.some(function (o) { return String(o.uraian || "").toLowerCase() === u.toLowerCase(); }); };
      if (act === "ohadd") bt.oh.push({ uraian: "", sat: "ls", vol: "", harga: "" });
      else if (act === "ohdel") bt.oh.splice(+b.closest("tr").dataset.oh, 1);
      else if (act === "ohseed") P().OH_PRESET.forEach(function (x) { if (!has(bt.oh, x[0])) bt.oh.push({ uraian: x[0], sat: x[1], vol: "", harga: "" }); });
      else if (act === "smadd") bt.smkk.push({ uraian: "", jumlah: "" });
      else if (act === "smdel") bt.smkk.splice(+b.closest("tr").dataset.sm, 1);
      else if (act === "smseed") P().SMKK_PRESET.forEach(function (x) { if (!has(bt.smkk, x)) bt.smkk.push({ uraian: x, jumlah: "" }); });
      else return false;
      bsv.mark(); var bx = $("[data-btl]", ed); if (bx) bx.innerHTML = btlHtml(); paint(); return true;
    }
    function rapAcu(it) { var a = (AS[setRap(it)] || {})[rapCode(it)]; return a && !isEmptyA(a) ? C.ahspPrice(a, H).subtotal : 0; }
    function rapCell(it, ro) {
      var st = setRap(it), code = rapCode(it), ok = !!(AS[st] || {})[code];
      if (ro) return td(esc((st === "PROYEK" ? "Sendiri " : "Doing ") + (code || "—")), "ctr");
      return '<td class="dc-ahc"><select class="dc-in dc-ss" data-f="ahspRapSet" aria-label="Set AHSP RAP">' + RAPOPT(st) + '</select><input class="dc-in dc-s" list="dl-rap-' + st + '" data-f="ahspRap" value="' + esc(code) + '" aria-label="Kode AHSP RAP">' +
        ' <button type="button" class="dc-x" data-act="rap-ahsp-pop" title="Pilih / Buat / Sunting AHSP RAP via Pop-Up dengan visualisasi" aria-label="Buka Pop-Up AHSP RAP">📐</button>' +
        ' <button type="button" class="dc-x" data-act="rapone" title="Terapkan AHSP ini ke HS material/jasa RAP item ini" aria-label="Terapkan AHSP ke RAP">↧</button>' + (ok ? ' <a class="dc-lnk" href="../ahsp/#' + st + ":" + encodeURIComponent(code) + '" title="Buka analisa">↗</a>' : "") + "</td>";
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
          out.push({ wbs: it.wbs, name: nm(it), reason: "HS RAP Rp " + nf(rap) + " melebihi 50× HS RAB (Rp " + nf(rabHs) + ", rasio " + nf(rap / rabHs, 1) + "×)" });
        }
      });
      return out;
    }
    function anomalyHtml(list, nanList) {
      if ((!list || !list.length) && (!nanList || !nanList.length)) return "";
      var h = '<div class="dc-warn notice" role="alert"><span class="badge badge--bad">Peringatan Anomali RAP</span> <strong>';
      if (list.length) h += list.length + " item memiliki HS RAP tidak valid (NaN) atau melebihi 50× HS RAB. Periksa koefisien/satuan AHSP &amp; harga bahan.";
      else h += nanList.length + " item dilewati saat terapkan AHSP karena nilai NaN/tak hingga.";
      h += "</strong><ul>";
      list.slice(0, 12).forEach(function (c) { h += '<li><a href="#" data-go="' + esc(c.wbs) + '">' + esc(c.wbs) + "</a> " + esc(String(c.name).replace(/^-\s*/, "")) + " — " + esc(c.reason) + "</li>"; });
      if (list.length > 12) h += "<li>… dan " + (list.length - 12) + " item anomali lainnya.</li>";
      if (nanList && nanList.length) h += "<li>Dilewati (NaN/tak hingga): " + esc(nanList.slice(0, 8).map(function (x) { return x.wbs; }).join(", ")) + (nanList.length > 8 ? "…" : "") + "</li>";
      return h + "</ul></div>";
    }
    function agg(its) { var a = { rab: 0, rapl: 0 }; its.forEach(function (it) { var r = +it.jml || 0, p = +it.jmlRAP || 0; if (isFinite(r)) a.rab += r; if (isFinite(p)) a.rapl += p; }); a.mar = a.rab - a.rapl; a.mp = a.rab ? a.mar / a.rab * 100 : 0; return a; }
    function aggCells(a) { return td(nf(a.rab), "num") + td("", "") + td("", "") + td("", "") + td("", "") + td(nf(a.rapl), "num") + td(nf(a.mar), "num") + td(a.rab ? nf(a.mp, 1) + "%" : "", "num") + td("", "") + td("", "") + td("", ""); }
    var rapShowNav = true, rapNavQ = "";
    function buildRapNavHtml() {
      var nq = rapNavQ.trim().toLowerCase(), nh = "";
      rab.forEach(function (sec, si) {
        var secCnt = 0, secBody = "";
        (sec.subs || []).forEach(function (sub, bi) {
          var subCnt = 0, subBody = "", lastG = "";
          (sub.items || []).forEach(function (it, ii) {
            var gName = String(it.group || "").trim();
            if (nq && (it.wbs + " " + nm(it) + " " + gName + " " + (sub.name || "") + " " + sec.name + " " + rapCode(it)).toLowerCase().indexOf(nq) < 0) return;
            subCnt++; secCnt++;
            if (gName !== lastG) {
              lastG = gName;
              if (gName) subBody += '<button type="button" class="dc-np-grp" data-go="' + esc(it.wbs) + '"><span>▸ ' + esc(gName) + '</span></button>';
            }
            subBody += '<button type="button" class="dc-np-item" data-go="' + esc(it.wbs) + '" title="' + esc(it.wbs + " — " + nm(it)) + '">' +
              '<span class="dc-np-wbs">' + esc(it.wbs) + '</span><span class="dc-np-nm">' + esc(nm(it)) + '</span></button>';
          });
          if (subCnt) {
            if (sub.no && sub.no !== "-") secBody += '<div class="dc-np-sub"><span>' + esc(sub.no + ". " + (sub.name || "")) + '</span><span class="muted">' + subCnt + '</span></div>';
            secBody += subBody;
          }
        });
        if (nq && !secCnt) return;
        nh += '<div class="dc-np-sec"><span>' + esc(sec.no + ". " + sec.name) + '</span><span class="muted">' + secCnt + '</span></div>' + secBody;
      });
      return nh || '<p class="muted small" style="padding:12px;text-align:center">Tidak ada pekerjaan cocok.</p>';
    }
    function render() {
      var ro = !canEdit(), h = '<div data-bar></div><div data-sum></div>';
      h += '<div class="dc-tools"><input type="search" class="dc-q dc-in" placeholder="Cari kode WBS, uraian, kode AHSP…" aria-label="Cari item" value="' + esc(q) + '"><select class="dc-in dc-f" aria-label="Saring status"><option value="">Semua status</option><option value="Rugi">Rugi</option><option value="Tipis">Tipis</option><option value="Margin 0">Margin 0</option><option value="OK">OK</option></select>' +
        (rab.length ? '<button type="button" class="btn btn--sm" data-act="toggle-rap-nav">' + (rapShowNav ? "Sembunyikan Nav" : "☰ Navigasi RAP") + "</button>" : "") + '</div>';
      h += '<div class="dc-card dc-role" style="padding:11px 14px"><p class="small"><strong>RAP = anggaran pelaksanaan internal (rahasia, tidak untuk klien).</strong> Klik ikon <strong>📐</strong> pada kolom AHSP RAP untuk membuka Pop-Up AHSP RAP dengan visualisasi. Biaya nyata di lapangan dibandingkan di <a href="../../konstruksi/rapl/">RAPL</a>.</p></div>';
      if (!ro && rab.length) h += '<p><button type="button" class="btn btn--sm" data-act="rapall">Terapkan AHSP doing ke RAP (semua item)</button> <span class="muted small">Mengisi HS material (bahan) dan HS jasa (tenaga + peralatan) dari analisa yang dipilih per item.</span></p>';
      if (!rab.length) h += '<p class="fx-emptylist">RAB masih kosong; isi dulu di <a href="../rab/">RAB</a>.</p>';
      else {
        h += '<div class="dc-rab-shell' + (rapShowNav ? "" : " is-no-nav") + '">' +
          '<aside class="dc-navpane" aria-label="Navigasi pekerjaan RAP">' +
            '<div class="dc-navpane__head">' +
              '<strong><span>Navigasi RAP</span><span class="muted">' + allItems(rab).length + ' item</span></strong>' +
              '<input type="search" class="dc-navpane__q" data-rap-navq placeholder="Lompat ke pekerjaan…" value="' + esc(rapNavQ) + '">' +
            '</div>' +
            '<div class="dc-navpane__list" data-rap-navlist>' + buildRapNavHtml() + '</div>' +
          '</aside><div class="dc-rab-main">';
        h += '<div class="dc-twrap"><table class="dc-table dc-rap"><thead><tr><th>Kode WBS</th><th>Uraian</th><th>Sat</th><th class="num">Vol</th><th class="num">HS RAB</th><th class="num">Jumlah RAB</th><th>AHSP RAP (set · kode)</th><th class="num">HS material RAP</th><th class="num">HS jasa RAP</th><th class="num">HS RAP</th><th class="num">Jumlah RAP</th><th class="num">Margin (RAB−RAP)</th><th class="num">Margin %</th><th class="num">Acuan AHSP (HS)</th><th class="num">RAP vs acuan %</th><th>Status</th></tr></thead><tbody>';
        rab.forEach(function (s, si) {
          var its = []; s.subs.forEach(function (b) { b.items.forEach(function (it) { its.push(it); }); });
          h += '<tr class="dc-ag dc-ag-sec" data-as="' + si + '"><td class="ctr">' + esc(s.no) + "</td><td colspan=\"4\">" + esc(s.name) + "</td>" + aggCells(agg(its)) + "</tr>";
          s.subs.forEach(function (b, bi) {
            if (b.no !== "-") h += '<tr class="dc-ag" data-as="' + si + '" data-ab="' + bi + '"><td class="ctr">' + esc(b.no) + '</td><td colspan="4">' + esc(b.name) + "</td>" + aggCells(agg(b.items)) + "</tr>";
            var lastG = "";
            b.items.forEach(function (it, ii) {
              var gName = String(it.group || "").trim();
              if (gName !== lastG) {
                lastG = gName;
                if (gName) {
                  var gIts = b.items.filter(function (x) { return String(x.group || "").trim() === gName; });
                  h += '<tr class="dc-ag dc-ag-grp" data-as="' + si + '" data-ab="' + bi + '" data-ag="' + esc(gName) + '"><td></td><td colspan="4">▸ ' + esc(gName) + "</td>" + aggCells(agg(gIts)) + "</tr>";
                }
              }
              h += '<tr class="dc-item" data-s="' + si + '" data-b="' + bi + '" data-i="' + ii + '" data-q="' + esc((it.wbs + " " + gName + " " + nm(it) + " " + (it.ahsp || "")).toLowerCase()) + '">' + td(esc(it.wbs), "dc-w") + td(esc(nm(it))) + td(esc(it.unit), "ctr") + td(nf(it.vol, 2), "num") + td(nf(it.hs), "num") + td(nf(it.jml), "num") +
                rapCell(it, ro) + td(ro ? nf(it.hsMaterial) : '<input class="dc-in dc-n" type="number" inputmode="decimal" step="any" min="0" data-f="hsMaterial" value="' + esc(it.hsMaterial || "") + '" aria-label="HS material RAP">', "num") +
                td(ro ? nf(it.hsJasa) : '<input class="dc-in dc-n" type="number" inputmode="decimal" step="any" min="0" data-f="hsJasa" value="' + esc(it.hsJasa || "") + '" aria-label="HS jasa RAP">', "num") + td("", "num dc-c1") + td("", "num dc-c2") + td("", "num dc-c3") + td("", "num dc-c4") +
                td("", "num dc-c5") + td("", "num dc-c6") + td("", "ctr dc-c7") + "</tr>";
            });
          });
        });
        h += "</tbody></table></div></div></div>";
      }
      if (!Object.keys(AS.DOING).length && !Object.keys(AS.PROYEK).length) h += emptyAhspHint(' <a href="../ahsp/">Buka AHSP proyek</a>');
      h += '<section class="dc-card dc-btl" data-btl>' + btlHtml() + "</section>";
      RAPLIST.forEach(function (st) { h += '<datalist id="dl-rap-' + st + '">' + Object.keys(AS[st]).sort(function (a, b) { return codeKey(a) < codeKey(b) ? -1 : 1; }).map(function (c) { return '<option value="' + esc(c) + '">' + esc(AS[st][c].name) + "</option>"; }).join("") + "</datalist>"; });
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
        var s = rab[+tr.dataset.as], its = [];
        if (tr.dataset.ag != null) {
          var ag = tr.dataset.ag;
          its = (s.subs[+tr.dataset.ab].items || []).filter(function (x) { return String(x.group || "").trim() === ag; });
        } else if (tr.dataset.ab != null) its = s.subs[+tr.dataset.ab].items;
        else s.subs.forEach(function (b) { its = its.concat(b.items); });
        var a = agg(its), cs = tr.children; cs[2].textContent = nf(a.rab); cs[7].textContent = nf(a.rapl); cs[8].textContent = nf(a.mar); cs[9].textContent = a.rab ? nf(a.mp, 1) + "%" : "";
      });
      var a = agg(all), el = $("[data-sum]", ed), neg = all.filter(function (i) { return rapStat(i)[0] === "bad"; }).length, anom = rapAnomalies(all);
      var bc = btlSum(a.rapl);
      el.innerHTML = '<div class="dc-kpis"><div class="dc-kpi"><span>Total RAB</span><strong>' + rp(a.rab) + '</strong></div><div class="dc-kpi"><span>RAP langsung</span><strong>' + rp(a.rapl) + '</strong></div>' +
        (bc ? '<div class="dc-kpi"><span>BTL</span><strong>' + rp(bc.btl) + '</strong></div><div class="dc-kpi"><span>RAP total</span><strong>' + rp(bc.rapTotal) + "</strong></div>" : "") +
        '<div class="dc-kpi"><span>Margin kotor item (RAB − RAP langsung)</span><strong>' + rp(a.mar) + '</strong></div><div class="dc-kpi"><span>Margin %</span><strong>' + (a.rab ? nf(a.mp, 2) + "%" : "—") + "</strong></div></div>" +
        (neg ? '<p>' + badge("bad", neg + " item rugi") + "</p>" : "") + anomalyHtml(anom, skippedNan) + (touched || sv.dirty || S.isEdited("rab", sv.projectCode) ? "" : warnHtml(chk)) + (canEdit() ? '<p><a class="btn btn--primary btn--sm" href="#RAP:new" data-act="newdoc">Buat dokumen RAP (persetujuan &amp; PDF)</a></p>' : "");
    }
    function filter() {
      var s = q.trim().toLowerCase();
      $$("tr.dc-item", ed).forEach(function (tr) { tr.hidden = !!((s && tr.getAttribute("data-q").indexOf(s) < 0) || (fs && tr.getAttribute("data-st") !== fs)); });
      $$("tr.dc-ag", ed).forEach(function (tr) { tr.hidden = !!(s || fs); });
    }
    ed.addEventListener("change", function (e) {   // kode AHSP RAP selesai diketik: salin dari master bila belum ada di proyek
      var t = e.target, f = t.getAttribute("data-f"); if (f !== "ahspRap" && f !== "ahspRapSet") return;
      var tr = t.closest("tr"); if (!tr || tr.dataset.s == null) return;
      var it = rab[+tr.dataset.s].subs[+tr.dataset.b].items[+tr.dataset.i], st = setRap(it), code = rapCode(it);
      if (!code || AS[st][code]) return;
      autoPull(st, code, sv.projectCode, function (ok) { if (ok) { AS[st] = S.ahsp(st, sv.projectCode) || {}; paint(); sv.mark(); toast("Analisa RAP " + code + " disalin dari master " + SETTAB[st] + " ke proyek.", "ok"); } });
    });
    ed.addEventListener("input", function (e) {
      var t = e.target;
      if (t.hasAttribute("data-rap-navq")) {
        rapNavQ = t.value;
        var nl = $("[data-rap-navlist]", ed);
        if (nl) nl.innerHTML = buildRapNavHtml();
        return;
      }
      if (t.classList.contains("dc-q")) { q = t.value; filter(); return; }
      if (btlInput(t)) return;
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
        $$("tr.dc-item.is-hl", ed).forEach(function (x) { x.classList.remove("is-hl"); });
        var tr = $('tr.dc-item[data-s="' + pos[0] + '"][data-b="' + pos[1] + '"][data-i="' + pos[2] + '"]', ed);
        if (tr) { tr.classList.add("is-hl"); tr.scrollIntoView({ behavior: "smooth", block: "center" }); }
        return;
      }
      var b = e.target.closest("[data-act]"); if (!b) return; var act = b.getAttribute("data-act");
      if (act === "newdoc") { sv.flush(); return; }
      e.preventDefault();
      if (act === "toggle-rap-nav") { rapShowNav = !rapShowNav; render(); return; }
      if (/^(oh|sm)(add|del|seed)$/.test(act) && bt && canEdit()) { btlAct(act, b); return; }
      if (act === "save") { sv.save(true); bsv.flush(); } else if (act === "reset") sv.reset(function () { load(); render(); });
      else if (act === "rap-ahsp-pop") {
        var trP = b.closest("tr"), itP = rab[+trP.dataset.s].subs[+trP.dataset.b].items[+trP.dataset.i];
        openAhspHubModal({
          mode: "RAP",
          item: itP,
          AS: AS,
          H: H,
          projCode: sv.projectCode,
          sets: RAPLIST,
          initSet: setRap(itP),
          initCode: rapCode(itP),
          initTab: rapCode(itP) && (AS[setRap(itP)] || {})[rapCode(itP)] ? "edit" : "pick",
          onApplied: function (newSet, newCode, aObj) {
            itP.ahspRapSet = newSet;
            itP.ahspRap = newCode;
            var spP = aObj && !isEmptyA(aObj) ? rapSplit(aObj, H) : null;
            if (spP && isFinite(spP.hsMaterial) && isFinite(spP.hsJasa)) {
              itP.hsMaterial = spP.hsMaterial;
              itP.hsJasa = spP.hsJasa;
            }
            touched = true;
            C.recalcRab(rab);
            sv.mark();
            render();
          },
          onApplyAll: function (newSet, newCode, aObj) {
            var spA = aObj && !isEmptyA(aObj) ? rapSplit(aObj, H) : null, cnt = 0;
            if (!spA) return;
            allItems(rab).forEach(function (it2) {
              if (it2 === itP || (rapCode(it2) === newCode && setRap(it2) === newSet)) {
                it2.ahspRapSet = newSet; it2.ahspRap = newCode;
                it2.hsMaterial = spA.hsMaterial; it2.hsJasa = spA.hsJasa;
                cnt++;
              }
            });
            touched = true; C.recalcRab(rab); sv.mark(); render();
            toast("AHSP RAP " + newCode + " diterapkan ke " + cnt + " item RAP.", "ok");
          }
        });
      }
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
          conf("Peringatan anomali: HS RAP hasil AHSP " + rapCode(it) + " (Rp " + nf(sp1.hsMaterial + sp1.hsJasa) + ") melebihi 50× HS RAB (Rp " + nf(+it.hs) + "). Tetap terapkan?", { title: "Peringatan anomali harga AHSP", okLabel: "Tetap terapkan", danger: true }, applySingle);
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
        if (explosions.length) warnTxt += "\n\nPERINGATAN ANOMALI: " + explosions.length + " item menghasilkan HS RAP > 50× HS RAB (" + explosions.slice(0, 4).map(function (e2) { return e2.wbs + " (" + e2.code + ")"; }).join(", ") + (explosions.length > 4 ? "…" : "") + "). Periksa satuan/harga pada pustaka DHSP sebelum menyetujui.";
        conf("Terapkan AHSP ke " + ok.length + " dari " + allItems(rab).length + " item RAP?\n\nHS material dan jasa item itu diganti. Total RAP: Rp " + nf(old) + " → Rp " + nf(nw) + " (" + (nw - old >= 0 ? "+" : "−") + "Rp " + nf(Math.abs(nw - old)) + ")." + warnTxt, { title: explosions.length ? "Peringatan anomali AHSP ke RAP" : "Terapkan AHSP doing ke RAP", okLabel: "Terapkan", danger: explosions.length > 0 }, function () {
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
     RAPL — realisasi biaya lapangan per item / seksi WBS (hanya baca; dihitung DAPlus.rapl)
     ===================================================== */
  var SRCNAME = { PO: "Pembelian (PO/PNR)", UPH: "Upah (UPH)", ABS: "Absensi tanpa UPH/BYT", BYT: "Opname tukang (BYT)", BYR: "Pembayaran lain (BYR)", KAS: "Kas kecil (KAS)", MDR: "Mandor borongan (MDR)", LBR: "Lembur (LBR)", RPL: "Realisasi manual (RPL)" };
  function startRapl(root, ed) {
    var q = "", only = false;
    function pct(a, b) { return b ? a / b * 100 : 0; }
    function pctCell(a, b) {
      if (!b) return a ? badge("bad", "tanpa RAP") : '<span class="muted">—</span>';
      var v = pct(a, b), t = nf(v, 1) + "%";
      return v > 100 ? badge("bad", t + " lewat") : v >= 90 ? badge("warn", t) : esc(t);
    }
    function line(cls, first, rabV, rapV, raplV, attrs) {
      return "<tr" + (cls ? ' class="' + cls + '"' : "") + (attrs || "") + ">" + '<th scope="row" class="dc-rl1">' + first + "</th>" + td(rabV == null ? "" : nf(rabV), "num") + td(rapV == null ? "" : nf(rapV), "num") +
        td(nf(raplV), "num") + td(rapV == null ? "" : '<span class="' + (rapV - raplV < 0 ? "dc-over" : "") + '">' + nf(rapV - raplV) + "</span>", "num") + td(rapV == null ? "" : pctCell(raplV, rapV), "num") + "</tr>";
    }
    function render() {
      var Pl = P();
      if (!Pl || !Pl.rapl) { ed.innerHTML = '<p class="fx-emptylist">Modul RAPL belum dimuat.</p>'; return; }
      var rab = S.data("rab") || [], R = Pl.rapl(), bc = Pl.btlCalc(), rabT = 0, rapL = 0;
      allItems(rab).forEach(function (it) { rabT += +it.jml || 0; rapL += +it.jmlRAP || 0; });
      var unBtl = R.un.kat.btl || 0, unOther = R.un.total - unBtl, s0 = q.trim().toLowerCase();
      var h = '<div class="dc-card dc-role"><p class="small"><strong>RAPL = biaya nyata di lapangan.</strong> Dihitung otomatis dari dokumen yang sudah disetujui: pembelian (PO/PNR), upah (UPH/ABS), opname tukang (BYT), mandor (MDR), lembur (LBR), kas kecil (KAS), pembayaran lain (BYR), ditambah realisasi manual (RPL). Dibandingkan dengan <a href="../../perencanaan/rab/">RAB</a> (kontrak) dan <a href="../../perencanaan/rap/">RAP</a> (anggaran pelaksanaan).</p></div>';
      h += '<div class="dc-kpis">' + [["Nilai kontrak", rp(bc.K)], ["RAB", rp(rabT)], ["RAP total", rp(bc.rapTotal)], ["RAPL (realisasi)", rp(R.total)], ["Sisa RAP (RAP − RAPL)", rp(bc.rapTotal - R.total)],
        ["% RAP terserap", bc.rapTotal ? nf(pct(R.total, bc.rapTotal), 1) + "%" : "—"], ["Margin saat ini (kontrak − RAPL)", rp(bc.K - R.total)]].map(function (k) { return '<div class="dc-kpi"><span>' + k[0] + "</span><strong>" + k[1] + "</strong></div>"; }).join("") + "</div>";
      h += '<div class="dc-tools"><input type="search" class="dc-in dc-q" placeholder="Cari kode WBS atau uraian…" aria-label="Cari item" value="' + esc(q) + '"><label class="mi-chk"><input type="checkbox" data-only' + (only ? " checked" : "") + "> Hanya yang ada realisasi</label>" +
        '<span class="dc-spacer"></span>' + (IM() ? '<button type="button" class="btn btn--sm" data-io="xlsx"' + (rab.length ? "" : " disabled") + ">Ekspor Excel</button>" : "") +
        (canEdit() ? '<a class="btn btn--primary btn--sm" href="#RPL:new">+ Realisasi manual</a>' : "") + "</div>";
      if (!rab.length) h += '<p class="fx-emptylist">RAB masih kosong; RAPL dikelompokkan per seksi dan item RAB. Isi dulu di <a href="../../perencanaan/rab/">RAB</a>.</p>';
      h += '<div class="dc-twrap dc-rlwrap"><table class="dc-table dc-rapl"><thead><tr><th scope="col" class="dc-rl1">Kode WBS · uraian</th><th class="num">RAB</th><th class="num">RAP</th><th class="num">RAPL</th><th class="num">Selisih RAP − RAPL</th><th class="num">% terserap</th></tr></thead><tbody>';
      var shown = 0;
      rab.forEach(function (sec) {
        var its = [], sRab = 0, sRap = 0, sReal = 0, secX = R.bySec[sec.no] || { total: 0 };
        sec.subs.forEach(function (b) { b.items.forEach(function (it) { its.push(it); }); });
        its.forEach(function (it) { sRab += +it.jml || 0; sRap += +it.jmlRAP || 0; sReal += (R.byWbs[it.wbs] || { total: 0 }).total; });
        sReal += secX.total;
        var body = "";
        its.forEach(function (it) {
          var rv = (R.byWbs[it.wbs] || { total: 0 }).total;
          if (only && !rv) return;
          if (s0 && (it.wbs + " " + nm(it)).toLowerCase().indexOf(s0) < 0) return;
          shown++;
          body += line("dc-item", '<span class="dc-w">' + esc(it.wbs) + '</span> <span class="dc-rlnm">' + esc(nm(it)) + "</span>", +it.jml || 0, +it.jmlRAP || 0, rv);
        });
        if (secX.total && !s0) body += line("dc-rlx", '<span class="muted">Dialokasikan ke seksi (tanpa kode item)</span>', null, null, secX.total);
        if (!body && (s0 || only)) return;
        h += line("dc-ag dc-ag-sec", "<strong>" + esc(sec.no) + " " + esc(sec.name) + "</strong>", sRab, sRap, sReal) + body;
      });
      if (!s0) {
        h += line("dc-ag dc-ag-sec", "<strong>Biaya tidak langsung (BTL)</strong>", null, bc.btl, unBtl);
        if (unOther || !only) h += line("dc-rlx", "<strong>Belum dialokasikan</strong> <span class=\"muted small\">(tanpa kode WBS/seksi)</span>", null, null, unOther);
      } else if (!shown) h += '<tr><td colspan="6" class="dc-empty">Tidak ada item yang cocok.</td></tr>';
      h += "</tbody><tfoot>" + line("dc-tot", "<strong>TOTAL</strong>", rabT, bc.rapTotal, R.total) +
        "<tr>" + '<th scope="row" class="dc-rl1">Margin rencana (kontrak − RAP total)</th>' + td("", "", ' colspan="2"') + td(nf(bc.K - bc.rapTotal), "num") + td("", "", ' colspan="2"') + "</tr>" +
        "<tr>" + '<th scope="row" class="dc-rl1"><strong>Margin saat ini (kontrak − RAPL)</strong></th>' + td("", "", ' colspan="2"') + td("<strong>" + nf(bc.K - R.total) + "</strong>", "num") + td("", "", ' colspan="2"') + "</tr></tfoot></table></div>";
      h += '<p class="muted small">Nilai kontrak: ' + (num(Pl.btlData().nilaiKontrak) ? "diisi di RAP (biaya tidak langsung)" : bc.kontrakDariKtr ? "dari dokumen kontrak" : "belum diisi — memakai total RAB") + ". Margin saat ini belum memperhitungkan sisa pekerjaan yang belum dikerjakan.</p>";
      /* per kategori */
      var kats = Object.keys(Pl.RPL_KAT).filter(function (k) { return R.byKat[k]; });
      h += '<h2 class="dc-h3">Per kategori biaya</h2><div class="dc-twrap"><table class="dc-table"><thead><tr><th>Kategori</th><th class="num">RAPL (Rp)</th><th class="num">Porsi</th></tr></thead><tbody>' +
        (kats.length ? kats.map(function (k) { return "<tr>" + td(esc(Pl.RPL_KAT[k])) + td(nf(R.byKat[k]), "num") + td(nf(pct(R.byKat[k], R.total), 1) + "%", "num") + "</tr>"; }).join("") : '<tr><td colspan="3" class="dc-empty">Belum ada realisasi biaya.</td></tr>') + "</tbody></table></div>";
      /* buku sumber */
      var rows = R.rows.slice().sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); }), LIM = 300;
      h += '<details class="dc-rekap"><summary>Rincian sumber (' + nf(rows.length) + " baris)</summary>" + '<p class="muted small">' + Object.keys(R.bySrc).map(function (k) { return esc(SRCNAME[k] || k) + ": " + rp(R.bySrc[k]); }).join(" · ") + "</p>" +
        '<div class="dc-twrap"><table class="dc-table"><thead><tr><th>Tanggal</th><th>Dokumen</th><th>WBS / seksi</th><th>Kategori</th><th>Uraian</th><th class="num">Nilai (Rp)</th></tr></thead><tbody>' +
        (rows.length ? rows.slice(0, LIM).map(function (r) {
          var u = r.id ? S.href(r.type, r.id) : null;
          return "<tr>" + td(esc(r.date ? F.dateShort(String(r.date).slice(0, 10)) : "—")) + td(u ? '<a href="' + esc(u) + '">' + esc(r.no || r.type) + "</a>" : esc(r.no || r.src)) + td(esc(r.wbs || (r.sec ? "Seksi " + r.sec : "—"))) + td(esc(Pl.RPL_KAT[r.kat] || r.kat)) + td(esc(r.uraian)) + td(nf(r.nilai), "num") + "</tr>";
        }).join("") : '<tr><td colspan="6" class="dc-empty">Belum ada dokumen sumber yang disetujui.</td></tr>') + "</tbody></table></div>" +
        (rows.length > LIM ? '<p class="muted small">Menampilkan ' + LIM + " dari " + nf(rows.length) + " baris terbaru. Ekspor Excel untuk semua baris.</p>" : "") + "</details>";
      if (R.mos) h += '<p class="muted small">Material di lokasi (stok opname terakhir ' + esc(R.stk ? R.stk.no : "") + "): " + rp(R.mos) + ". Sudah termasuk dalam RAPL pembelian; belum terpasang.</p>";
      ed.innerHTML = h;
      var qi = $(".dc-q", ed); if (q && qi && document.activeElement === document.body) { qi.focus(); qi.setSelectionRange(q.length, q.length); }
    }
    function sheets() {
      var Pl = P(), rab = S.data("rab") || [], R = Pl.rapl(), bc = Pl.btlCalc(), out = [["kode_wbs", "seksi", "uraian", "rab", "rap", "rapl", "selisih_rap_rapl", "pct_terserap"]];
      var pr = function (a, b) { return b ? Math.round(a / b * 1000) / 10 : ""; };
      rab.forEach(function (sec) {
        sec.subs.forEach(function (b) { b.items.forEach(function (it) { var v = (R.byWbs[it.wbs] || { total: 0 }).total; out.push([it.wbs, sec.no + " " + sec.name, nm(it), +it.jml || 0, +it.jmlRAP || 0, v, (+it.jmlRAP || 0) - v, pr(v, +it.jmlRAP || 0)]); }); });
        if (R.bySec[sec.no]) out.push(["", sec.no + " " + sec.name, "Dialokasikan ke seksi", "", "", R.bySec[sec.no].total, "", ""]);
      });
      out.push(["", "", "Biaya tidak langsung (BTL)", "", bc.btl, R.un.kat.btl || 0, bc.btl - (R.un.kat.btl || 0), pr(R.un.kat.btl || 0, bc.btl)]);
      out.push(["", "", "Belum dialokasikan", "", "", R.un.total - (R.un.kat.btl || 0), "", ""]);
      out.push(["", "", "TOTAL", C.rabTotal(rab), bc.rapTotal, R.total, bc.rapTotal - R.total, pr(R.total, bc.rapTotal)]);
      out.push(["", "", "Margin saat ini (kontrak − RAPL)", "", "", bc.K - R.total, "", ""]);
      var src = [["tanggal", "sumber", "dokumen", "kode_wbs", "seksi", "kategori", "uraian", "nilai"]].concat(R.rows.map(function (r) { return [String(r.date || "").slice(0, 10), r.src, r.no || "", r.wbs, r.sec, Pl.RPL_KAT[r.kat] || r.kat, r.uraian, r.nilai]; }));
      return [{ name: "RAPL", rows: out, widths: [12, 30, 44, 16, 16, 16, 16, 10] }, { name: "Sumber", rows: src, widths: [11, 8, 18, 12, 8, 12, 50, 16] }];
    }
    function io(k) { if (k === "xlsx" && IM() && P()) IM().xlsx("rapl-" + pslug() + "-" + S.today() + ".xlsx", sheets()); }
    ed.addEventListener("input", function (e) { if (e.target.classList.contains("dc-q")) { q = e.target.value; render(); } });
    ed.addEventListener("change", function (e) { if (e.target.hasAttribute("data-only")) { only = e.target.checked; render(); } });
    var tmr = null; function later() { clearTimeout(tmr); tmr = setTimeout(function () { if (!root.classList.contains("dc-editing")) render(); }, 150); }
    S.on("docs", later); S.on("data", later);
    render();
    return { route: render, io: io };
  }

  /* RPL — realisasi manual (biaya tanpa dokumen sumber) */
  FM.define({
    type: "RPL", title: "Realisasi manual", tabLabel: "Realisasi manual (RPL)", reportTitle: "BUKTI REALISASI BIAYA LAPANGAN", page: "konstruksi/rapl/", no: "RPL-{S}-{nnn}",
    scope: "project", workflow: false, sign: "none", titleField: false, create: "Team Leader", newLabel: "Tambah realisasi manual",
    intro: "Biaya lapangan yang tidak tercatat di PO, UPH, BYT, MDR, LBR, KAS, atau BYR. Langsung masuk RAPL; lampirkan bukti.",
    list: [{ label: "Tanggal", get: function (d) { return F.dateShort(d.data.tanggal); } }, { label: "WBS / seksi", get: function (d) { return d.data.wbs || (d.data.seksi ? "Seksi " + d.data.seksi : "—"); } },
      { label: "Kategori", get: function (d) { return (P() && P().RPL_KAT[d.data.kategori]) || d.data.kategori || ""; } }, { label: "Uraian", get: function (d) { return d.data.uraian || ""; } },
      { label: "Nilai (Rp)", num: true, get: function (d) { return nf(d.data.nilai); } }],
    summary: function (d) { return (d.data.uraian || "") + " · Rp " + nf(d.data.nilai); },
    fields: [
      { key: "tanggal", label: "Tanggal", type: "date", required: true, default: function () { return S.today(); } },
      { key: "wbs", label: "Item RAB (kode WBS)", type: "wbs", help: "Kosongkan bila biaya untuk satu seksi atau biaya tidak langsung." },
      { key: "seksi", label: "Seksi RAB", type: "select", empty: "— tidak ada / ikut item —", options: function () { return (S.data("rab") || []).map(function (s) { return { value: s.no, label: s.no + " " + s.name }; }); }, show: function (d) { return !d.data.wbs; } },
      { key: "kategori", label: "Kategori", type: "select", required: true, default: "bahan", options: function () { var K = P() ? P().RPL_KAT : { bahan: "Bahan", upah: "Upah", alat: "Alat", subkon: "Subkon", btl: "BTL", lain: "Lain-lain" }; return Object.keys(K).map(function (k) { return { value: k, label: K[k] }; }); } },
      { key: "uraian", label: "Uraian", type: "text", required: true },
      { key: "nilai", label: "Nilai", type: "money", required: true },
      { key: "noBukti", label: "No. bukti / nota", type: "text" },
      { key: "bukti", label: "Bukti (foto / PDF)", type: "files", accept: "image/*,application/pdf" }
    ],
    validate: function (d) { var e = []; if (!(num(d.data.nilai) > 0)) e.push("Nilai harus lebih dari 0"); if (!d.data.uraian) e.push("Uraian wajib diisi"); return e; }
  });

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
      items: b.items.map(function (it) { return { wbs: it.wbs, name: nm(it), group: it.group || "", unit: it.unit, vol: it.vol, hs: it.hs, jml: it.jml, ahsp: it.ahsp || "", hsMaterial: it.hsMaterial || 0, hsJasa: it.hsJasa || 0, hsRAP: it.hsRAP || 0, jmlRAP: it.jmlRAP || 0, margin: it.margin || 0, acu: acu(it), rapSet: setRap(it), rapKode: rapCode(it) }; }) }; }) }; }), btl: snapBtl(rab) };
  }
  function snapBtl(rab) {
    if (!P()) return null;
    var rapL = 0; allItems(rab).forEach(function (it) { rapL += +it.jmlRAP || 0; });
    var b = P().btlData(), c = P().btlCalc(b, rapL);
    return { oh: b.oh.filter(function (o) { return num(o.vol) * num(o.harga); }).map(function (o) { return { uraian: o.uraian || "", sat: o.sat || "", vol: num(o.vol), harga: num(o.harga) }; }),
      smkk: b.smkk.filter(function (o) { return num(o.jumlah); }).map(function (o) { return { uraian: o.uraian || "", jumlah: num(o.jumlah) }; }), calc: c };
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
      h += '<p class="report__note">Harga satuan = HS RAB. Rincian biaya pelaksanaan (RAP) dan margin tidak ditampilkan (dokumen internal RAP).</p>';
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
        var lastG = "";
        sub.items.forEach(function (it) {
          var gName = String(it.group || "").trim();
          if (gName !== lastG) {
            lastG = gName;
            if (gName) {
              var gIts = sub.items.filter(function (x) { return String(x.group || "").trim() === gName; });
              rows += ac(ag(gIts), td("") + td("▸ " + esc(gName), "ind1", ' colspan="4"'), "sub");
            }
          }
          var mar = it.jml - it.jmlRAP, mp = it.jml ? mar / it.jml * 100 : 0, st = rapStat({ jml: it.jml, jmlRAP: it.jmlRAP });
          rows += "<tr>" + td(esc(it.wbs), "ctr") + td(esc(it.name), gName ? "ind2" : "ind1") + td(esc(it.unit), "ctr") + td(nf(it.vol, 2), "num") + td(nf(it.hs), "num") + td(nf(it.jml), "num") + td(esc((it.rapSet === "PROYEK" ? "Sendiri " : "Doing ") + (it.rapKode || "—")), "ctr") +
            td(nf(it.hsMaterial), "num") + td(nf(it.hsJasa), "num") + td(nf(it.hsRAP), "num") + td(nf(it.jmlRAP), "num") + td(nf(mar), "num") + td(it.jml ? nf(mp, 1) + "%" : "", "num") + td(it.acu ? nf(it.acu) : "—", "num") + td(it.acu && it.hsRAP ? nf((it.hsRAP - it.acu) / it.acu * 100, 1) + "%" : "—", "num") + td(esc(st[1]), "ctr") + "</tr>";
        });
      });
    });
    var t = ag(all);
    var foot = "<tr>" + td("TOTAL", "", ' colspan="5"') + td(nf(t.rab, 2), "num") + td("", "", ' colspan="4"') + td(nf(t.rapl, 2), "num") + td(nf(t.mar, 2), "num") + td(t.rab ? nf(t.mar / t.rab * 100, 2) + "%" : "", "num") + td("", "", ' colspan="3"') + "</tr>";
    var no = ["[1]", "[2]", "[3]", "[4]", "[5]", "[6]", "[7]", "[8]", "[9]", "[10] = [8]+[9]", "[11] = [4]×[10]", "[12] = [6]−[11]", "[13] = [12]÷[6]", "[14]", "[15] = ([10]−[14])÷[14]", "[16]"];
    return '<p class="report__note"><strong>RAHASIA INTERNAL — tidak untuk klien.</strong></p>' + tbl(["Kode WBS", "Uraian", "Sat", "Vol", "HS RAB (Rp)", "Jumlah RAB (Rp)", "Kode AHSP", "HS material RAP", "HS jasa RAP", "HS RAP", "Jumlah RAP (Rp)", "Margin (RAB−RAP)", "Margin %", "Acuan AHSP (HS biaya langsung)", "RAP vs acuan %", "Status"], no, rows, foot, "rtable--w15") +
      '<p class="report__note">Acuan AHSP = biaya langsung analisa (tenaga + bahan + peralatan, tanpa biaya umum &amp; keuntungan) dengan harga DHSP saat snapshot; hanya pembanding netral. Status: Rugi bila margin &lt; 0; Margin 0 bila RAP sama dengan RAB; Tipis bila margin &lt; 10%.</p>' +
      btlReport(s.btl) + (doc.data.catatan ? '<p class="report__note"><strong>Catatan:</strong> ' + esc(doc.data.catatan).replace(/\n/g, "<br>") + "</p>" : "");
  }
  function btlReport(b) {
    if (!b || !b.calc) return "";
    var c = b.calc, rows = "", i = 0, kv = function (a, v, cls) { return "<tr" + (cls ? ' class="' + cls + '"' : "") + ">" + td(a, "", ' colspan="4"') + td(v, "num") + "</tr>"; };
    b.oh.forEach(function (o) { i++; rows += "<tr>" + td(i, "ctr") + td(esc(o.uraian)) + td(esc(o.sat), "ctr") + td(nf(o.vol, 2) + " × " + nf(o.harga), "num") + td(nf(o.vol * o.harga), "num") + "</tr>"; });
    b.smkk.forEach(function (o) { i++; rows += "<tr>" + td(i, "ctr") + td("SMKK — " + esc(o.uraian)) + td("ls", "ctr") + td("", "num") + td(nf(o.jumlah), "num") + "</tr>"; });
    rows += kv("Overhead proyek", nf(c.oh), "sub") + kv("BPJS Jakon", nf(c.jakon), "sub") + kv("SMKK", nf(c.smkk), "sub") + kv("Kontinjensi " + nf(c.kontPct, 2) + "% × RAP langsung", nf(c.kont), "sub");
    var foot = kv("TOTAL BTL", nf(c.btl)) + kv("RAP langsung", nf(c.rapL)) + kv("RAP TOTAL (langsung + BTL)", nf(c.rapTotal)) + kv("Nilai kontrak", nf(c.K)) + kv("Margin kotor (kontrak − RAP total)", nf(c.margin)) +
      kv("PPh Final " + (c.pphPct ? nf(c.pphPct, 2) + "%" : "(belum diatur)"), nf(c.pph)) + kv("Margin bersih (pratinjau)", nf(c.laba));
    return '<p class="report__note"><strong>BIAYA TIDAK LANGSUNG (BTL)</strong></p>' + tbl(["No", "Uraian", "Sat", "Vol × harga", "Jumlah (Rp)"], nos(5), rows, foot);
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
      var st = s.rinci || "PUPR", RS = s.sets || SETS, rows = (s.ana || []).map(function (a) {
        var g = (a.g || {})[st];
        return "<tr>" + td(esc(a.code), "ctr") + td(esc(a.name)) + td(esc(a.unit), "ctr") + RS.map(function (k) { return td(a.p[k] != null ? nf(a.p[k], 2) : "—", "num"); }).join("") + td(g ? nf(g.bahan, 2) : "—", "num") + td(g ? nf(g.upah, 2) : "—", "num") + td(g ? nf(g.sewa, 2) : "—", "num") + "</tr>";
      }).join("");
      h += '<p class="report__note">Harga satuan pekerjaan (HSP) per analisa pada set AHSP proyek. Subtotal Bahan, Jasa, dan Sewa dari set ' + esc(SETLONG[st]) + ".</p>";
      h += (s.ana || []).length ? tbl(["Kode", "Uraian", "Sat"].concat(RS.map(function (k) { return "HSP " + SETSHORT[k] + " (Rp)"; }), ["Bahan (Rp)", "Jasa (Rp)", "Sewa (Rp)"]), nos(6 + RS.length), rows) : '<p class="report__note">Tidak ada analisa terisi.</p>';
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

    sc = common("RAP", "RAP", snapRap, { take: function (d) { d.data.snapshot = snapRap(); var a = 0; d.data.snapshot.sections.forEach(function (s) { s.subs.forEach(function (b) { b.items.forEach(function (i) { a += i.jml - i.jmlRAP; }); }); }); d.data.margin = r2(a); d.data.total = d.data.snapshot.total; d.data.rapTotal = d.data.snapshot.btl ? d.data.snapshot.btl.calc.rapTotal : r2(d.data.snapshot.total - a); }, valid: function (d) { return d.data.snapshot && d.data.snapshot.sections.length ? [] : ["RAB masih kosong"]; } });
    sc.page = "perencanaan/rap/"; sc.reportTitle = "RENCANA ANGGARAN PELAKSANAAN (INTERNAL)";  sc.orientation = "landscape"; sc.newLabel = "Buat dokumen RAP";
    sc.intro = "Dokumen RAP internal (rahasia, tidak untuk klien): snapshot RAB, RAP langsung, biaya tidak langsung, dan margin.";
    sc.list = [{ label: "Tanggal", get: function (d) { return F.dateShort(d.data.date); } }, { label: "Total RAB (Rp)", num: true, get: function (d) { return nf(d.data.total, 2); } }, { label: "RAP total (Rp)", num: true, get: function (d) { return d.data.rapTotal ? nf(d.data.rapTotal, 2) : "—"; } }, { label: "Margin (Rp)", num: true, get: function (d) { return nf(d.data.margin, 2); } }];
    sc.summary = function (d) { return "Margin Rp " + nf(d.data.margin, 2); };
    sc.meta = function (d) { return [["NILAI RAB", "Rp " + nf(d.data.total || 0, 2)], ["RAP TOTAL (LANGSUNG + BTL)", "Rp " + nf(d.data.rapTotal || 0, 2)], ["MARGIN KOTOR ITEM", "Rp " + nf(d.data.margin || 0, 2)], ["SIFAT", "Rahasia internal"]]; };
    sc.sign = [["Dibuat oleh", "Team Leader"], ["Diperiksa oleh", "Head Finance"], ["Disetujui oleh", "Head / CEO"]];
    addFields(sc, [{ key: "total", label: "Total RAB", type: "computed", format: "money", calc: function (d) { return d.data.snapshot ? d.data.snapshot.total : 0; } },
      { key: "rapTotal", label: "RAP total (langsung + BTL)", type: "computed", format: "money", calc: function (d) { var b = (d.data.snapshot || {}).btl; return b && b.calc ? b.calc.rapTotal : 0; } },
      { key: "margin", label: "Margin kotor item (RAB − RAP langsung)", type: "computed", format: "money", calc: function (d) { var a = 0; ((d.data.snapshot || {}).sections || []).forEach(function (s) { s.subs.forEach(function (b) { b.items.forEach(function (i) { a += i.jml - i.jmlRAP; }); }); }); return r2(a); } },
      { key: "diambil", label: "Snapshot diambil", type: "computed", calc: function (d) { return d.data.snapshot ? F.time(d.data.snapshot.at) : ""; } }, noteField]);
    sc.report = rapReport; FM.define(sc);

    sc = common("AHSP", "AHSP", snapAhsp, { take: function (d) { d.data.set = d.data.set || AH.set; d.data.snapshot = snapAhsp(d.data.set, d.data.cakupan || "dipakai", d.data.kode); d.data.total = d.data.snapshot.items.length; }, valid: function (d) { return d.data.snapshot && d.data.snapshot.items.length ? [] : ["Tidak ada analisa yang dipilih"]; } });
    sc.page = "perencanaan/ahsp/"; sc.reportTitle = "ANALISA HARGA SATUAN PEKERJAAN";  sc.orientation = "portrait"; sc.newLabel = "Buat dokumen AHSP";
    sc.intro = "Dokumen AHSP: snapshot analisa terpilih (atau semua yang dipakai RAB) dengan harga DHSP saat dibuat.";
    sc.list = [{ label: "Tanggal", get: function (d) { return F.dateShort(d.data.date); } }, { label: "Set", get: function (d) { return SETTAB[d.data.set] || "AHSP PUPR"; } }, { label: "Cakupan", get: function (d) { return { dipakai: "Dipakai", terisi: "Semua terisi", semua: "Semua analisa", terpilih: "Terpilih" }[d.data.cakupan] || ""; } }, { label: "Jumlah analisa", num: true, get: function (d) { return nf(d.data.total); } }];
    sc.summary = function (d) { return nf(d.data.total) + " analisa"; };
    sc.meta = function (d) { return [["SET AHSP", SETLONG[d.data.set] || "AHSP PUPR"], ["JUMLAH ANALISA", String(d.data.total || 0)]]; };
    sc.onChange = function (d, path) { if (path === "cakupan" || path === "kode" || path === "set") { d.data.snapshot = snapAhsp(d.data.set, d.data.cakupan, d.data.kode); d.data.total = d.data.snapshot.items.length; } };
    addFields(sc, [{ key: "set", label: "Set AHSP", type: "select", default: function () { return AH.set; }, options: function () { syncSets(); return ASETS.map(function (k) { return { value: k, label: SETLONG[k] || k }; }); } },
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
      { key: "rinci", label: "Subtotal Bahan, Jasa, Sewa dari set", type: "select", default: function () { return DR.st; }, options: function () { syncSets(); return ASETS.map(function (k) { return { value: k, label: SETLONG[k] || k }; }); }, show: function (d) { return d.data.isi === "analisa"; } },
      { key: "jumlah", label: "Jumlah baris pada snapshot", type: "computed", format: "number", calc: function (d) { return snapCount(d.data.snapshot); } },
      { key: "diambil", label: "Snapshot diambil", type: "computed", calc: function (d) { return d.data.snapshot ? F.time(d.data.snapshot.at) : ""; } }, noteField]);
    sc.report = dhspReport; FM.define(sc);
  })();

  /* =====================================================
     REKAPITULASI RAB (Tab tersendiri: perencanaan/rekapitulasi/)
     ===================================================== */
  function startRekap(root, ed) {
    var detailMode = "sub"; // "sec" | "sub"
    function render() {
      var proj = S.current(), rab = S.data("rab", proj) || [], p = S.project() || {};
      C.recalcRab(rab);
      var tot = C.rabTotal(rab), rd = round10k(tot), nItems = allItems(rab).length;
      var totRap = 0;
      allItems(rab).forEach(function (it) { totRap += (+it.jmlRAP || 0); });
      var margin = tot - totRap, mp = tot > 0 ? (margin / tot * 100) : 0;
      var area = +p.area || 0;

      var h = '<div class="dc-kpis">' +
        '<div class="dc-kpi"><span>Total RAB</span><strong>Rp ' + nf(tot, 2) + '</strong></div>' +
        '<div class="dc-kpi"><span>Pembulatan (Rp 10.000)</span><strong>' + rp(rd) + '</strong></div>' +
        '<div class="dc-kpi"><span>Total RAP Langsung</span><strong>' + rp(totRap) + '</strong></div>' +
        '<div class="dc-kpi"><span>Margin Kotor (RAB−RAP)</span><strong>' + rp(margin) + (tot ? ' (' + nf(mp, 1) + '%)' : '') + '</strong></div>' +
        '<div class="dc-kpi"><span>Harga / m²' + (area ? ' (' + nf(area, 1) + ' m²)' : '') + '</span><strong>' + (area ? rp(tot / area) : "—") + '</strong></div>' +
      '</div>';
      h += '<p class="small"><em>Terbilang: ' + esc(cap(F.terbilang(rd))) + '</em></p>';
      h += '<div class="dc-tools">' +
        '<div class="dc-pills">' +
          '<button type="button" class="dc-pill' + (detailMode === "sec" ? " is-on" : "") + '" data-rk="sec">Ringkas per Kategori (' + rab.length + ')</button>' +
          '<button type="button" class="dc-pill' + (detailMode === "sub" ? " is-on" : "") + '" data-rk="sub">Rinci per Sub Kategori</button>' +
        '</div>' +
        '<span class="dc-spacer"></span>' +
        '<a class="btn btn--sm" href="../rab/">← Sunting di RAB</a>' +
        '<button type="button" class="btn btn--sm" data-rk="xlsx"' + (rab.length ? "" : " disabled") + '>Ekspor Excel</button>' +
        '<button type="button" class="btn btn--sm btn--primary" data-rk="pdf"' + (rab.length ? "" : " disabled") + '>Cetak / PDF</button>' +
      '</div>';

      if (!rab.length) {
        h += '<p class="fx-emptylist">RAB masih kosong. Tambahkan kategori &amp; pekerjaan di <a href="../rab/">halaman RAB</a>.</p>';
      } else {
        h += '<div class="dc-twrap"><table class="dc-table"><thead><tr><th style="width:60px" class="ctr">No</th><th>Kategori / Sub Kategori Pekerjaan</th><th class="num">Jml Item</th><th class="num">Jumlah RAB (Rp)</th><th class="num">Bobot %</th><th class="num">RAP Langsung (Rp)</th><th class="num">Selisih (Rp)</th></tr></thead><tbody>';
        rab.forEach(function (sec) {
          var sIts = []; (sec.subs || []).forEach(function (b) { sIts = sIts.concat(b.items || []); });
          var sRap = sIts.reduce(function (a, it) { return a + (+it.jmlRAP || 0); }, 0);
          var sBob = tot ? (sec.total / tot * 100) : 0;
          h += '<tr class="dc-ag dc-ag-sec">' + td(esc(sec.no), "ctr") + td("<strong>" + esc(sec.name) + "</strong>") + td(nf(sIts.length), "num") +
            td("<strong>" + nf(sec.total, 2) + "</strong>", "num") + td("<strong>" + nf(sBob, 3) + "%</strong>", "num") +
            td(nf(sRap, 2), "num") + td(nf(sec.total - sRap, 2), "num") + "</tr>";
          if (detailMode === "sub") {
            (sec.subs || []).forEach(function (sub) {
              if (sub.no === "-" && sec.subs.length === 1) return;
              var bRap = (sub.items || []).reduce(function (a, it) { return a + (+it.jmlRAP || 0); }, 0);
              var bBob = tot ? (sub.total / tot * 100) : 0;
              h += '<tr>' + td(esc(sub.no === "-" ? "—" : sub.no), "ctr") +
                td('<span style="padding-left:14px">' + esc(sub.no === "-" ? "(Langsung di bawah kategori)" : sub.name) + '</span>') +
                td(nf((sub.items || []).length), "num") + td(nf(sub.total, 2), "num") + td(nf(bBob, 3) + "%", "num") +
                td(nf(bRap, 2), "num") + td(nf(sub.total - bRap, 2), "num") + "</tr>";
            });
          }
        });
        h += '</tbody><tfoot>' +
          '<tr class="dc-subt"><td colspan="2"><strong>TOTAL REKAPITULASI (' + nItems + ' item)</strong></td><td class="num"><strong>' + nf(nItems) + '</strong></td><td class="num"><strong>' + nf(tot, 2) + '</strong></td><td class="num"><strong>100,000%</strong></td><td class="num"><strong>' + nf(totRap, 2) + '</strong></td><td class="num"><strong>' + nf(margin, 2) + '</strong></td></tr>' +
          '<tr class="dc-subt"><td colspan="3"><strong>PEMBULATAN (Rp 10.000)</strong></td><td class="num"><strong>' + rp(rd) + '</strong></td><td colspan="3" class="small"><em>' + esc(cap(F.terbilang(rd))) + '</em></td></tr>' +
        '</tfoot></table></div>';
      }
      ed.innerHTML = h;
    }

    ed.addEventListener("click", function (e) {
      var b = e.target.closest("[data-rk]"); if (!b) return;
      var a = b.getAttribute("data-rk");
      if (a === "sec" || a === "sub") { detailMode = a; render(); return; }
      var proj = S.current(), rab = S.data("rab", proj) || [], p = S.project() || {};
      C.recalcRab(rab);
      var tot = C.rabTotal(rab), rd = round10k(tot);
      if (a === "xlsx") {
        var rows = [["No", "Kategori / Sub Kategori", "Jml Item", "Jumlah RAB (Rp)", "Bobot %", "RAP Langsung (Rp)", "Selisih (Rp)"]];
        rab.forEach(function (sec) {
          var sIts = []; (sec.subs || []).forEach(function (sb) { sIts = sIts.concat(sb.items || []); });
          var sRap = sIts.reduce(function (ac, it) { return ac + (+it.jmlRAP || 0); }, 0);
          rows.push([sec.no, sec.name, sIts.length, sec.total, tot ? r4(sec.total / tot * 100) : 0, sRap, sec.total - sRap]);
          if (detailMode === "sub") {
            (sec.subs || []).forEach(function (sb) {
              if (sb.no === "-" && sec.subs.length === 1) return;
              var bRap = (sb.items || []).reduce(function (ac, it) { return ac + (+it.jmlRAP || 0); }, 0);
              rows.push(["  " + sb.no, "  " + (sb.name || "(Langsung)"), (sb.items || []).length, sb.total, tot ? r4(sb.total / tot * 100) : 0, bRap, sb.total - bRap]);
            });
          }
        });
        rows.push(["", "TOTAL RAB", allItems(rab).length, tot, 100, "", ""]);
        rows.push(["", "PEMBULATAN (Rp 10.000)", "", rd, "", "", ""]);
        if (window.DAXlsx && DAXlsx.download) DAXlsx.download("Rekapitulasi-RAB-" + (p.code || "PROYEK") + "-" + S.today() + ".xlsx", [{ name: "Rekapitulasi", rows: rows }]);
        return;
      }
      if (a === "pdf") {
        var old = document.getElementById("rk-print-host"); if (old) old.remove();
        var host = document.createElement("div"); host.id = "rk-print-host"; host.className = "bv-print-host";
        var art = document.createElement("article"); art.className = "report";
        art.setAttribute("data-report-title", "REKAPITULASI RENCANA ANGGARAN BIAYA (RAB)");
        art.setAttribute("data-report-no", "REKAP-" + (p.code || "PRJ") + "-" + S.today().replace(/-/g, "").slice(2));
        art.setAttribute("data-report-date", S.today());
        art.setAttribute("data-report-meta", "PROYEK|" + (p.name || p.code || "") + ";TOTAL RAB|" + rp(rd));
        art.setAttribute("data-report-sign", "Disusun oleh|QS / Estimator;Diperiksa oleh|Team Leader / PM;Disetujui oleh|Head / Klien");
        var trs = rab.map(function (sec) {
          var sBob = tot ? (sec.total / tot * 100) : 0;
          var sh = '<tr><td class="ctr"><strong>' + esc(sec.no) + '</strong></td><td><strong>' + esc(sec.name) + '</strong></td><td class="num"><strong>' + nf(sec.total, 2) + '</strong></td><td class="num"><strong>' + nf(sBob, 3) + '%</strong></td></tr>';
          if (detailMode === "sub") {
            (sec.subs || []).forEach(function (sb) {
              if (sb.no === "-" && sec.subs.length === 1) return;
              sh += '<tr><td class="ctr">' + esc(sb.no) + '</td><td style="padding-left:16px">' + esc(sb.name || "") + '</td><td class="num">' + nf(sb.total, 2) + '</td><td class="num">' + nf(tot ? sb.total / tot * 100 : 0, 3) + '%</td></tr>';
            });
          }
          return sh;
        }).join("");
        art.innerHTML = '<div class="rtable-wrap"><table class="rtable"><thead><tr><th style="width:10%">No</th><th>Uraian Kategori Pekerjaan</th><th style="width:24%" class="num">Jumlah (Rp)</th><th style="width:14%" class="num">Bobot %</th></tr></thead><tbody>' + trs + '</tbody><tfoot><tr><td colspan="2" class="num"><strong>TOTAL</strong></td><td class="num"><strong>' + nf(tot, 2) + '</strong></td><td class="num"><strong>100,000%</strong></td></tr><tr><td colspan="2" class="num"><strong>PEMBULATAN (Rp 10.000)</strong></td><td class="num"><strong>' + rp(rd) + '</strong></td><td></td></tr></tfoot></table></div><p class="report__note"><em>Terbilang: ' + esc(cap(F.terbilang(rd))) + '</em></p>';
        host.appendChild(art); document.body.appendChild(host);
        if (window.DAReport) { DAReport.decorate(host); DAReport.print(art); } else window.print();
      }
    });
    S.on("data", function (e) { if (e && e.key === "rab") render(); });
    S.on("project", render);
    render();
    return {};
  }

  /* =====================================================
     PERKIRAAN TENAGA KERJA (Tab tersendiri: perencanaan/tenaga-kerja/)
     ===================================================== */
  function startTenagaKerja(root, ed) {
    function render() {
      var proj = S.current(), rab = S.data("rab", proj) || [], AS = ahspSets(proj), H = S.harga(proj), p = S.project() || {};
      var lb = calcLaborEstimate(rab, AS, H);

      var h = '<div class="dc-kpis">' +
        '<div class="dc-kpi"><span>Total Kebutuhan Tenaga</span><strong>' + nf(lb.totalOh, 1) + ' OH</strong></div>' +
        '<div class="dc-kpi"><span>Rata-rata (' + lb.weeks + ' mgg · ' + lb.dpw + ' hr/mgg)</span><strong>' + nf(lb.avgWorkers, 1) + ' org/hari</strong></div>' +
        '<div class="dc-kpi"><span>Perkiraan Puncak' + (lb.peakW ? ' (W' + lb.peakW + ')' : '') + '</span><strong>' + nf(lb.peakWorkers, 1) + ' org/hari</strong></div>' +
        '<div class="dc-kpi"><span>Estimasi Biaya Upah</span><strong>' + rp(lb.totalCost) + '</strong></div>' +
      '</div>';

      h += '<div class="dc-tools">' +
        '<span class="muted small">Terhitung otomatis dari <strong>' + nf(lb.matchedItems) + ' / ' + nf(lb.totalItems) + '</strong> item RAB yang memiliki koefisien Tenaga Kerja di AHSP.</span>' +
        '<span class="dc-spacer"></span>' +
        '<a class="btn btn--sm" href="../">Atur Hari Kerja (5/6/7) ↗</a>' +
        '<button type="button" class="btn btn--sm" data-tk="xlsx"' + (lb.rows.length ? "" : " disabled") + '>Ekspor Excel</button>' +
      '</div>';

      if (!lb.rows.length) {
        h += '<p class="fx-emptylist">Belum ada pekerjaan di RAB dengan kode AHSP yang memuat komponen Tenaga Kerja. Pilih kode AHSP di <a href="../rab/">RAB</a> agar perkiraan tenaga kerja terhitung otomatis.</p>';
      } else {
        h += '<h3 class="dc-h3">A. Rekapitulasi per Jenis Tenaga Kerja</h3>' +
          '<div class="dc-twrap"><table class="dc-table"><thead><tr><th>No</th><th>Jenis Tenaga Kerja</th><th>Kode</th><th class="num">Total OH</th><th class="num">Rata-rata / Hari</th><th class="num">Estimasi Upah (Rp)</th></tr></thead><tbody>' +
          lb.rows.map(function (r, idx) {
            return '<tr>' + td(idx + 1, "ctr") + td("<strong>" + esc(r.name) + "</strong>") + td(esc(r.code || "—"), "ctr") +
              td(nf(r.oh, 2), "num") + td(nf(r.avgDay, 1) + " org", "num") + td(rp(r.cost), "num") + '</tr>';
          }).join("") +
          '</tbody><tfoot><tr class="dc-subt"><td colspan="3"><strong>TOTAL TENAGA KERJA</strong></td><td class="num"><strong>' + nf(lb.totalOh, 2) + ' OH</strong></td><td class="num"><strong>' + nf(lb.avgWorkers, 1) + ' org/hari</strong></td><td class="num"><strong>' + rp(lb.totalCost) + '</strong></td></tr></tfoot></table></div>';

        // Breakdown per 4 tingkat RAB (Kategori -> Sub -> Kelompok -> Pekerjaan)
        var bRows = "";
        rab.forEach(function (sec) {
          var sOh = 0, sCost = 0, secBody = "";
          (sec.subs || []).forEach(function (sub) {
            var subBody = "", lastG = "";
            (sub.items || []).forEach(function (it) {
              var vol = +it.vol || 0;
              var st = setRab(it), a = it.ahsp && ((AS[st] || {})[it.ahsp] || (AS.PUPR || {})[it.ahsp] || (AS.PROYEK || {})[it.ahsp]);
              if (!a || !(vol > 0)) return;
              var iOh = 0, iCost = 0;
              (a.groups || []).forEach(function (g) {
                if (C.dhspGroup(g.name) !== "upah") return;
                (g.rows || []).forEach(function (r) {
                  var k = +r.koef || 0; if (!(k > 0)) return;
                  var pr = 0; ((H && H.upah) || []).forEach(function (x) { if (r.code && x.code === r.code) pr = +x.price || 0; });
                  if (!pr) pr = +r.price || 0;
                  iOh += vol * k; iCost += vol * k * pr;
                });
              });
              if (!(iOh > 0)) return;
              sOh += iOh; sCost += iCost;
              var gName = String(it.group || "").trim();
              if (gName !== lastG) { lastG = gName; if (gName) subBody += '<tr class="dc-ag dc-ag-grp"><td></td><td colspan="5">▸ ' + esc(gName) + '</td></tr>'; }
              subBody += '<tr>' + td(esc(it.wbs), "dc-w") + td(esc(nm(it))) + td(esc(it.ahsp || ""), "ctr") + td(nf(vol, 2) + " " + esc(it.unit || ""), "num") + td(nf(iOh, 2) + " OH", "num") + td(rp(iCost), "num") + '</tr>';
            });
            if (subBody) {
              if (sub.no && sub.no !== "-") secBody += '<tr class="dc-ag"><td class="ctr">' + esc(sub.no) + '</td><td colspan="5">' + esc(sub.name || "") + '</td></tr>';
              secBody += subBody;
            }
          });
          if (secBody) {
            bRows += '<tr class="dc-ag dc-ag-sec"><td class="ctr">' + esc(sec.no) + '</td><td colspan="3"><strong>' + esc(sec.name) + '</strong></td><td class="num"><strong>' + nf(sOh, 2) + ' OH</strong></td><td class="num"><strong>' + rp(sCost) + '</strong></td></tr>' + secBody;
          }
        });
        if (bRows) {
          h += '<h3 class="dc-h3">B. Rincian Kebutuhan Tenaga Kerja per Pekerjaan RAB (4 Tingkat)</h3>' +
            '<div class="dc-twrap"><table class="dc-table"><thead><tr><th>WBS</th><th>Uraian Pekerjaan</th><th class="ctr">AHSP</th><th class="num">Volume</th><th class="num">Total OH</th><th class="num">Estimasi Upah</th></tr></thead><tbody>' + bRows + '</tbody></table></div>';
        }
      }
      ed.innerHTML = h;
    }

    ed.addEventListener("click", function (e) {
      var b = e.target.closest("[data-tk]"); if (!b) return;
      if (b.getAttribute("data-tk") === "xlsx") {
        var proj = S.current(), rab = S.data("rab", proj) || [], AS = ahspSets(proj), H = S.harga(proj), p = S.project() || {};
        var lb = calcLaborEstimate(rab, AS, H);
        var rows = [["No", "Jenis Tenaga Kerja", "Kode", "Total OH", "Rata-rata / Hari (org)", "Estimasi Upah (Rp)"]];
        lb.rows.forEach(function (r, idx) { rows.push([idx + 1, r.name, r.code || "", r2(r.oh), r2(r.avgDay), r2(r.cost)]); });
        rows.push(["", "TOTAL", "", r2(lb.totalOh), r2(lb.avgWorkers), r2(lb.totalCost)]);
        if (window.DAXlsx && DAXlsx.download) DAXlsx.download("Perkiraan-Tenaga-Kerja-" + (p.code || "PROYEK") + "-" + S.today() + ".xlsx", [{ name: "Tenaga_Kerja", rows: rows }]);
      }
    });
    S.on("data", function (e) { if (e && (e.key === "rab" || e.key === "weeks")) render(); });
    S.on("project", render);
    render();
    return {};
  }

  /* ---------------- inisialisasi halaman ---------------- */
  var started = false;
  function init() {
    syncSets();
    var root = $("[data-d3]"); if (!root || started) return; started = true;
    var key = root.getAttribute("data-d3"), ed = $('[data-dc="editor"]', root);
    if (key === "ahsp-master") { MM = true; key = "ahsp"; }
    var mod = { rab: startRab, rap: startRap, rapl: startRapl, dhsp: startDhsp, harga: startHarga, ahsp: startAhsp, rekap: startRekap, tenagakerja: startTenagaKerja }[key](root, ed);
    root.addEventListener("click", function (e) {
      var b = e.target.closest("[data-io]"); if (!b || b.disabled || !mod || !mod.io || b.closest(".dc-docs")) return;
      e.preventDefault();
      try { mod.io(b.getAttribute("data-io")); } catch (er) { tell("Gagal: " + (er && er.message || er), { title: "Ekspor / impor" }); }
    });
    function route() {
      var isDoc = DOCS.test(hashDec(true)); root.classList.toggle("dc-editing", isDoc);
      if (!isDoc && mod && mod.route) mod.route();
      if (isDoc) flushAll();
    }
    window.addEventListener("hashchange", route); route();
  }
  document.addEventListener("DOMContentLoaded", function () { S.ready().then(init); });
  if (document.readyState !== "loading") S.ready().then(init);
})();
