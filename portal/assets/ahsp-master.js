/* Master data — AHSP master: kartu set (RAB / RAP) + penyunting master (editor AHSP d3-biaya.js mode master, #SET atau #SET:kode).
   Master = acuan perusahaan; proyek hanya memakai master bila memanggilnya. Tanpa handler inline (CSP script-src 'self'). */
(function () {
  "use strict";
  var root = document.querySelector("[data-ahsp-master]");
  if (!root || !window.DAStore) return;
  var S = DAStore, esc = S.fmt.esc, edRoot = document.querySelector("[data-d3]");
  var ORDER = [{ t: "Untuk RAB", sub: "Menyusun harga penawaran (umum, berlaku untuk seluruh perusahaan).", k: ["PUPR", "DKI", "RABSENDIRI"] },
               { t: "Untuk RAP (pelaksanaan)", sub: "Biaya pelaksanaan / execution cost.", k: ["DOING", "PROYEK"] }];
  var canEdit = function () { return S.canMaster(); };   // Head & CEO

  function when(iso) {
    if (!iso) return "Tidak tercatat";
    var d = new Date(iso); if (isNaN(d)) return "Tidak tercatat";
    return S.fmt.time(iso);   // sudah di-escape oleh fmt.time
  }
  function card(k) {
    var m = (S.AHSP_META || {})[k]; if (!m) return "";
    var inf = S.masterAhspInfo(k), pj = S.ahspInfo(k), filled = inf.count > 0;
    return '<article class="panel am-card" data-set="' + esc(k) + '"><div class="am-head"><h3>' + esc(m.label) + "</h3>" +
      '<span class="badge ' + (filled ? "badge--ok" : "badge--neutral") + '">' + (filled ? "Terisi" : "Kosong — belum diimpor") + "</span></div>" +
      '<p class="muted small">' + esc(m.desc) + "</p>" +
      '<dl class="am-meta"><dt>Analisa di master</dt><dd>' + S.fmt.num(inf.count) + (inf.count && inf.filled < inf.count ? " (" + S.fmt.num(inf.filled) + " berkoefisien)" : "") + "</dd>" +
      "<dt>Dipakai di proyek aktif</dt><dd>" + S.fmt.num(pj.count) + " analisa</dd>" +
      "<dt>Diubah</dt><dd>" + when(inf.updated) + "</dd>" +
      "<dt>Sumber</dt><dd>" + esc(m.source) + "</dd></dl>" +
      '<div class="am-actions"><a class="btn btn--sm btn--primary" href="#' + esc(k) + '">' + (canEdit() ? "Lihat / sunting master" : "Lihat master") + "</a>" +
      '<a class="btn btn--sm" href="../../perencanaan/ahsp/#' + esc(k) + '">Salinan di proyek aktif</a>' +
      '</div><div class="am-actions mi-io"><button type="button" class="btn btn--sm" data-act="expx" data-k="' + esc(k) + '"' + (inf.count ? "" : " disabled") + '>Ekspor Excel</button>' +
      (canEdit() ? '<button type="button" class="btn btn--sm" data-act="imp" data-k="' + esc(k) + '">Impor Excel/CSV</button>' : "") +
      '<button type="button" class="btn btn--sm" data-act="tpl">Unduh template</button>' +
      '<button type="button" class="btn btn--sm btn--ghost" data-act="exp" data-k="' + esc(k) + '"' + (inf.count ? "" : " disabled") + '>Ekspor CSV</button>' +
      (m.custom && canEdit() ? '<button type="button" class="btn btn--sm btn--danger" data-act="catdel" data-k="' + esc(k) + '">Hapus kategori</button>' : "") + "</div></article>";
  }
  /* panel database biaya do/ing 2026: muat data awal dari server (Head & CEO) */
  var seedMsg = "", seedBusy = false;
  function seedPanel() {
    var any = ["PUPR", "DKI", "DOING"].some(function (k) { return S.masterAhspInfo(k).count > 0; }), cities = S.masterHargaIndex().length, hb = S.hargaCount(S.masterHarga());
    var h = '<section class="panel am-seed"><h2>Database biaya do/ing 2026</h2>' +
      '<p class="muted small">Data dari berkas Excel DA_01–DA_05 (v4): AHSP PUPR Cipta Karya 2.818 analisa, AHSP Jakarta 2.227, AHSP RAP do/ing 3.436, harga Bahan/Upah/Sewa 4.779 baris untuk Jabodetabek (bawaan), Semarang, Surabaya, dan Sukabumi, serta 442 material riil lapangan (satuan beli zak/batang/rit) untuk daftar belanja.</p>' +
      '<dl class="am-meta"><dt>Status</dt><dd>' + (any ? '<span class="badge badge--ok">Sudah dimuat</span>' : '<span class="badge badge--neutral">Belum dimuat</span>') + "</dd>" +
      "<dt>Harga kota bawaan</dt><dd>" + S.fmt.num(hb) + " baris · " + esc(S.kotaLabel("DEFAULT")) + "</dd><dt>Kota lain</dt><dd>" + S.fmt.num(cities) + "</dd></dl>";
    if (canEdit()) {
      h += '<div class="am-actions"><button type="button" class="btn btn--sm btn--primary" data-act="seed"' + (seedBusy ? " disabled" : "") + ">" + (any ? "Lengkapi yang masih kosong" : "Muat database biaya do/ing 2026") + "</button>" +
        (any ? '<button type="button" class="btn btn--sm btn--danger" data-act="reseed"' + (seedBusy ? " disabled" : "") + ">Muat ulang &amp; timpa master</button>" : "") + "</div>" +
        '<p class="muted small">Proyek yang sudah memanggil analisa atau harga tidak ikut berubah; proyek memakai salinannya sendiri.</p>';
    } else if (!any) h += '<p class="muted small">Minta Head atau CEO memuat database ini.</p>';
    if (seedMsg) h += '<p class="dc-msg" role="status">' + esc(seedMsg) + "</p>";
    return h + "</section>";
  }
  function runSeed(mode) {
    seedBusy = true; seedMsg = "Memuat database… (±10 MB, bisa 10–30 detik)"; render();
    S.seedMaster(mode).then(function (r) {
      seedBusy = false;
      seedMsg = (r.loaded && r.loaded.length ? "Dimuat: " + r.loaded.length + " pustaka (" + r.versi + ")." : "Tidak ada yang dimuat.") + (r.skipped && r.skipped.length ? " Sudah terisi, dilewati: " + r.skipped.join(", ") + "." : "");
      return S.loadLibs(["ahsp:PUPR", "ahsp:DKI", "ahsp:DOING"].concat(S.PSETS.filter(function (k) { return (S.AHSP_META[k] || {}).custom; }).map(function (k) { return "ahsp:" + k; })));
    }).then(function () { render(); }, function (er) { seedBusy = false; seedMsg = "Gagal: " + ((er && er.message) || "server tidak terjangkau"); render(); });
  }
  /* kategori AHSP tambahan: Head & CEO membuat set baru (mis. AHSP Bali, AHSP hemat). Muncul di AHSP master, AHSP proyek,
     pilihan set RAB/RAP, dan cadangan material Kalender. */
  var catMsg = "";
  function catPanel() {
    var cs = S.PSETS.filter(function (k) { return (S.AHSP_META[k] || {}).custom; });
    var h = '<section class="panel am-cat" id="am-cat"><h2>Kategori AHSP tambahan</h2>' +
      '<p class="muted small">Tambahkan set AHSP milik perusahaan selain lima set bawaan. Setiap kategori baru langsung tersedia di AHSP master, AHSP proyek (Panggil dari master), pilihan set di RAB atau RAP, dan perhitungan material Kalender.</p>';
    h += cs.length ? '<p class="small">' + S.fmt.num(cs.length) + " kategori tambahan: " + cs.map(function (k) { return "<strong>" + esc(S.AHSP_META[k].label) + "</strong> (" + esc(k) + ", " + esc(S.AHSP_META[k].purpose) + ")"; }).join(" · ") + "</p>" : '<p class="muted small">Belum ada kategori tambahan.</p>';
    if (canEdit()) {
      h += '<form class="am-catform" data-catform novalidate><div class="am-catgrid">' +
        '<label>Nama kategori<input class="input" name="label" maxlength="80" required placeholder="mis. AHSP Bali 2026"></label>' +
        '<label>Kode<input class="input" name="key" maxlength="16" required pattern="[A-Za-z][A-Za-z0-9]{1,15}" autocapitalize="characters" placeholder="mis. BALI"></label>' +
        '<label>Nama singkat<input class="input" name="short" maxlength="24" placeholder="mis. Bali"></label>' +
        '<label>Dipakai untuk<select class="input" name="purpose"><option value="RAB">RAB (harga penawaran)</option><option value="RAP">RAP (biaya pelaksanaan)</option></select></label>' +
        '<label class="am-catwide">Keterangan<input class="input" name="desc" maxlength="400" placeholder="Untuk apa set ini dipakai"></label>' +
        '<label class="am-catwide">Sumber<input class="input" name="source" maxlength="200" placeholder="mis. SK Gubernur Bali No. …, atau Disusun sendiri"></label></div>' +
        '<div class="am-actions"><button type="submit" class="btn btn--sm btn--primary">Tambah kategori</button></div></form>' +
        '<p class="muted small">Kode 2–16 huruf/angka tanpa spasi, tidak bisa diubah setelah dibuat. Isi analisa lewat Impor Excel/CSV atau sunting langsung.</p>';
    } else h += '<p class="muted small">Kategori baru dibuat oleh Head atau CEO.</p>';
    if (catMsg) h += '<p class="dc-msg" role="status">' + esc(catMsg) + "</p>";
    return h + "</section>";
  }
  function groups() {
    var o = ORDER.map(function (g) { return { t: g.t, sub: g.sub, k: g.k.slice() }; });
    S.PSETS.forEach(function (k) { var m = S.AHSP_META[k]; if (m && m.custom) o[m.purpose === "RAP" ? 1 : 0].k.push(k); });
    return o;
  }
  function render() {
    var h = seedPanel();
    groups().forEach(function (g) {
      h += '<section class="am-group" aria-label="' + esc(g.t) + '"><h2>' + esc(g.t) + '</h2><p class="muted small">' + esc(g.sub) + '</p><div class="am-grid">' +
        g.k.map(card).join("") + "</div></section>";
    });
    h += catPanel();
    h += '<section class="panel am-note"><h3>Cara kerja master AHSP</h3><ul>' +
      "<li>Master adalah <strong>acuan</strong> perusahaan. Analisa di sini tidak mengubah proyek mana pun.</li>" +
      "<li>Di proyek, buka Perencanaan &rsaquo; AHSP lalu <strong>Panggil dari master</strong> untuk menyalin analisa ke proyek; salinan itu disunting di proyek.</li>" +
      "<li>Koefisien dan harga master disunting langsung oleh <strong>Head dan CEO</strong>. Peran lain mengusulkan material/harga baru di <a href=\"../harga/#usulan\">Harga dasar per kota</a>; usulan disetujui Team Leader, Head, atau CEO.</li>" +
      "<li>RAP do/ing menyimpan pasangan RAB-nya (PUPR CK atau Jakarta) sehingga margin RAB − RAP terlihat per analisa.</li></ul>" +
      '<h3>Format impor</h3><p>Satu berkas Excel .xlsx atau CSV (koma, titik koma, atau tab), atau tempelan dari Excel, per set, satu baris per komponen analisa. Baris pertama berisi judul kolom:</p><ul>' +
      "<li><code>kode_analisa</code>, <code>uraian_analisa</code>, <code>satuan_analisa</code></li>" +
      "<li><code>kelompok</code> komponen: upah, bahan, atau alat</li>" +
      "<li><code>kode_komponen</code>, <code>uraian_komponen</code>, <code>satuan_komponen</code>, <code>koefisien</code></li>" +
      "<li>opsional: <code>harga</code> (per komponen) dan <code>overhead_pct</code> (per analisa)</li></ul>" +
      '<p class="muted small">Harga dasar per kota ada di <a href="../harga/">Harga dasar per kota</a>; daftar pekerjaan di <a href="../dhsp/">DHSP master</a>.</p></section>';
    cardsMount.innerHTML = h;
  }
  /* ---------------- Import / ekspor CSV ---------------- */
  var I = window.DAImport, AF = I.ahsp, GNAME = AF.GNAME;   // format bersama di master-import.js
  var imp = null, impMount = null, cardsMount = null;
  function toast(m) { if (window.DAUI && DAUI.toast) DAUI.toast(m); }
  function ask(m, o) { return window.DAUI && DAUI.confirm ? Promise.resolve(DAUI.confirm(m, o || {})) : Promise.resolve(false); }
  function analyze(text, existing, mode, skipBad) { return AF.analyze(text, existing, mode, skipBad); }
  function build(A, existing) { return AF.build(A, existing); }
  function exportSet(k, xl) {
    var M = S.masterAhsp(k), base = "ahsp-master-" + I.slug(k) + "-" + S.today();
    if (xl) I.xlsx(base + ".xlsx", [{ name: "AHSP " + (S.AHSP_META[k] || {}).short, rows: AF.rows(M, false), widths: AF.WIDTHS }]);
    else I.download(base + ".csv", I.csv(AF.rows(M, true)));
  }

  var STL = { add: ["Baru", "badge--ok"], upd: ["Diperbarui", "badge--warn"], err: ["Dilewati", "badge--bad"] };
  function renderImp() {
    if (!imp || !canEdit()) { impMount.innerHTML = ""; return; }
    var r = imp.res, m = S.AHSP_META[imp.set], h = '<section class="panel mi-imp" id="am-imp"><h2>Impor ke ' + esc(m.label) + "</h2>" +
      '<p class="muted small">Satu baris per komponen analisa. Kolom wajib: <code>kode_analisa</code>, <code>uraian_analisa</code>, <code>satuan_analisa</code>, <code>kelompok</code> (upah | bahan | alat), <code>kode_komponen</code>, <code>uraian_komponen</code>, <code>satuan_komponen</code>, <code>koefisien</code>. ' +
      "Opsional: <code>harga</code> (kosong = 0; harga proyek mengikuti harga dasar kota) dan <code>overhead_pct</code> (per analisa). Koefisien: titik atau koma = desimal. Baris berawalan # diabaikan.</p>" +
      I.sourceHtml(esc, imp.text, imp.fname) +
      '<fieldset class="mi-mode"><legend>Mode</legend><label><input type="radio" name="mi-mode" data-i="mode" value="merge"' + (imp.mode === "merge" ? " checked" : "") + "> Gabung: tambah analisa baru, analisa dengan kode sama diganti, sisanya tetap</label>" +
      '<label><input type="radio" name="mi-mode" data-i="mode" value="replace"' + (imp.mode === "replace" ? " checked" : "") + "> Ganti: seluruh isi set diganti isi berkas</label></fieldset>" +
      '<label class="mi-chk"><input type="checkbox" data-i="skip"' + (imp.skip ? " checked" : "") + "> Lewati analisa yang memiliki baris galat (bila tidak, hanya baris galat yang dilewati)</label>" +
      '<div class="mi-btns"><button type="button" class="btn btn--primary" data-act="check">Periksa</button><button type="button" class="btn" data-act="tpl">Unduh template</button><button type="button" class="btn" data-act="impclose">Tutup</button></div>';
    if (imp.msg) h += '<p class="dc-msg" role="status">' + esc(imp.msg) + "</p>";
    if (r) {
      if (r.fatal) h += '<p class="mi-err" role="alert">' + esc(r.fatal) + "</p>";
      else {
        var c = r.cnt;
        h += '<div class="mi-sum"><span class="badge badge--neutral">' + S.fmt.num(c.an) + " analisa di berkas</span> <span class=\"badge badge--ok\">" + S.fmt.num(c.add) + " baru</span> <span class=\"badge badge--warn\">" + S.fmt.num(c.upd) + " diperbarui</span>" +
          (c.bad ? ' <span class="badge badge--bad">' + S.fmt.num(c.bad) + " dilewati</span>" : "") + (r.rowErr.length ? ' <span class="badge badge--bad">' + S.fmt.num(r.rowErr.length) + " baris galat</span>" : "") +
          (imp.mode === "replace" ? ' <span class="badge badge--bad">' + S.fmt.num(c.del) + " analisa lama dihapus</span>" : "") + "</div>" +
          '<p class="muted small">' + S.fmt.num(c.comp) + " komponen akan diimpor. Pemisah terdeteksi: " + (r.delim === "\t" ? "tab" : r.delim === ";" ? "titik koma" : "koma") + ".</p>" +
          '<label class="mi-chk"><input type="checkbox" data-i="all"' + (imp.all ? " checked" : "") + "> Tampilkan hanya yang bermasalah</label>";
        if (r.rowErr.length) {
          h += '<div class="dc-twrap mi-prev"><table class="dc-table"><thead><tr><th>Baris</th><th>Analisa</th><th>Masalah</th></tr></thead><tbody>' +
            r.rowErr.slice(0, 200).map(function (e) { return "<tr><td>" + e.line + "</td><td>" + esc(e.code || "") + "</td><td>" + esc(e.msg) + "</td></tr>"; }).join("") + "</tbody></table></div>" +
            (r.rowErr.length > 200 ? '<p class="muted small">Menampilkan 200 dari ' + S.fmt.num(r.rowErr.length) + " baris galat.</p>" : "");
        }
        var list = r.A.filter(function (A) { return !imp.all || A.st === "err" || A.errs.length || A.warns.length; }), LIM = 100;
        h += '<div class="mi-an">' + list.slice(0, LIM).map(function (A) {
          var s = STL[A.st] || ["", ""], cn = { upah: 0, bahan: 0, alat: 0 }; A.rows.forEach(function (x) { cn[x.g]++; });
          return '<details class="mi-a"><summary><span class="badge ' + s[1] + '">' + s[0] + "</span> <strong>" + esc(A.code) + "</strong> " + esc(A.name) + " <span class=\"muted small\">(" + esc(A.unit) + ") · U" + cn.upah + " B" + cn.bahan + " A" + cn.alat + (A.oh != null ? " · OH " + S.fmt.num(A.oh, 2) + "%" : "") + "</span></summary>" +
            (A.errs.length || A.warns.length ? '<p class="mi-err small">' + esc(A.errs.concat(A.warns).join("; ")) + "</p>" : "") +
            '<div class="dc-twrap"><table class="dc-table"><thead><tr><th>Kelompok</th><th>Kode</th><th>Uraian</th><th>Sat</th><th class="num">Koef</th><th class="num">Harga</th></tr></thead><tbody>' +
            (A.rows.length ? A.rows.map(function (x) { return "<tr><td>" + GNAME[x.g] + "</td><td>" + esc(x.code) + "</td><td>" + esc(x.name) + '</td><td class="ctr">' + esc(x.unit) + '</td><td class="num">' + S.fmt.num(x.koef, 4).replace(/,?0+$/, "") + '</td><td class="num">' + (x.price ? S.fmt.num(x.price, 2) : "—") + "</td></tr>"; }).join("") : '<tr><td colspan="6" class="dc-empty">Tanpa komponen.</td></tr>') + "</tbody></table></div></details>";
        }).join("") + "</div>" + (list.length > LIM ? '<p class="muted small">Menampilkan ' + LIM + " dari " + S.fmt.num(list.length) + " analisa.</p>" : "") +
          '<div class="mi-btns"><button type="button" class="btn btn--primary" data-act="apply"' + (c.ok ? "" : " disabled") + ">Terapkan " + S.fmt.num(c.ok) + " analisa</button></div>";
      }
    }
    impMount.innerHTML = h + "</section>";
  }
  function check() {
    imp.msg = ""; imp.res = null;
    if (!imp.text.trim()) { imp.msg = "Pilih berkas atau tempel isi tabel dahulu."; return renderImp(); }
    imp.res = analyze(imp.text, S.masterAhsp(imp.set), imp.mode, imp.skip); renderImp();
  }
  function applyImp() {
    var r = imp.res; if (!r || r.fatal || !r.cnt.ok) return;
    var set = imp.set, M = imp.mode === "replace" ? {} : Object.assign({}, S.masterAhsp(set)), old = S.masterAhsp(set);
    var go = function () {
      r.A.forEach(function (A) { if (A.st === "add" || A.st === "upd") M[A.code] = build(A, old[A.code]); });
      if (S.setMasterAhsp(set, M)) {
        toast("AHSP " + S.AHSP_META[set].label + " diimpor."); imp = null;
      } else imp.msg = "Tidak dapat menyimpan (hanya Head dan CEO).";
      render(); renderImp();
    };
    if (imp.mode === "replace") ask("Ganti seluruh isi " + S.AHSP_META[set].label + " dengan berkas ini? " + S.fmt.num(r.cnt.del) + " analisa lama yang tidak ada di berkas akan dihapus.", { title: "Ganti AHSP master", okLabel: "Ganti" }).then(function (ok) { if (ok) go(); });
    else go();
  }
  function bindImport() {
    root.addEventListener("click", function (e) {
      var b = e.target.closest("[data-act]"); if (!b) return; var a = b.getAttribute("data-act");
      if (a === "seed" && canEdit()) runSeed("fill");
      else if (a === "reseed" && canEdit()) ask("Timpa AHSP PUPR CK, AHSP Jakarta, AHSP RAP do/ing, harga 4 kota, dan material riil di master dengan database biaya do/ing 2026? Suntingan master sesudah pemuatan pertama akan hilang (proyek tidak terpengaruh).", { title: "Muat ulang master", okLabel: "Timpa", danger: true }).then(function (ok) { if (ok) runSeed("replace"); });
      else if (a === "exp") exportSet(b.getAttribute("data-k"), false);
      else if (a === "expx") exportSet(b.getAttribute("data-k"), true);
      else if (a === "tpl") AF.template("template-ahsp.xlsx");
      else if (a === "catdel" && canEdit()) {
        var dk = b.getAttribute("data-k"), dm = S.AHSP_META[dk] || {};
        ask("Hapus kategori " + (dm.label || dk) + " beserta " + S.fmt.num(S.masterAhspInfo(dk).count) + " analisa di master? Salinan yang sudah dipanggil proyek tetap ada di proyek masing-masing.", { title: "Hapus kategori AHSP", okLabel: "Hapus", danger: true })
          .then(function (ok) { if (!ok) return; catMsg = S.removeAhspSet(dk) ? "Kategori " + dk + " dihapus." : "Gagal menghapus kategori."; render(); });
      }
      else if (a === "imp" && canEdit()) { imp = { set: b.getAttribute("data-k"), text: "", fname: "", mode: "merge", skip: true, res: null, all: false, msg: "" }; renderImp(); var p = document.getElementById("am-imp"); if (p) p.scrollIntoView({ behavior: "smooth", block: "start" }); }
      else if (!imp) return;
      else if (a === "impclose") { imp = null; renderImp(); }
      else if (a === "check") check();
      else if (a === "apply") applyImp();
    });
    root.addEventListener("submit", function (e) {
      var f = e.target.closest("[data-catform]"); if (!f) return; e.preventDefault();
      var v = function (n) { return (f.elements[n] && f.elements[n].value) || ""; };
      var r = S.addAhspSet({ label: v("label"), key: v("key"), short: v("short"), purpose: v("purpose"), desc: v("desc"), source: v("source") });
      catMsg = r.ok ? "Kategori " + r.key + " ditambahkan. Isi analisanya lewat Impor Excel/CSV atau tombol Lihat / sunting master." : r.error;
      render(); if (r.ok) toast("Kategori AHSP " + r.key + " ditambahkan.");
      var p = document.getElementById("am-cat"); if (p && !r.ok) p.scrollIntoView({ block: "nearest" });
    });
    root.addEventListener("input", function (e) { if (imp && e.target.getAttribute("data-mi") === "paste") imp.text = e.target.value; });
    root.addEventListener("change", function (e) {
      if (!imp) return; var t = e.target, i = t.getAttribute("data-i");
      if (i === "mode") { imp.mode = t.value; if (imp.res && !imp.res.fatal) check(); }
      else if (i === "skip") { imp.skip = t.checked; if (imp.res && !imp.res.fatal) check(); }
      else if (i === "all") { imp.all = t.checked; renderImp(); }
      else if (t.getAttribute("data-mi") === "file" && t.files && t.files[0]) {
        var fl = t.files[0];
        I.readFile(fl).then(function (tx) { imp.text = tx; imp.fname = I.fileLabel(fl); imp.msg = ""; renderImp(); check(); }, function (er) { imp.msg = er.message; renderImp(); });
      }
    });
  }
  function view() {
    var editing = false; try { editing = !!decodeURIComponent(location.hash.slice(1)); } catch (e) { editing = false; }
    root.hidden = editing; if (edRoot) edRoot.hidden = !editing;
  }
  function start() {
    root.innerHTML = '<div data-am="imp"></div><div data-am="cards"></div>';
    impMount = root.querySelector('[data-am="imp"]'); cardsMount = root.querySelector('[data-am="cards"]');
    bindImport(); render(); view();
  }
  window.addEventListener("hashchange", view);
  if (S.ready) S.ready().then(start, start); else start();
  S.on && S.on("lib", function () { if (!root.hidden && cardsMount) render(); });
})();
