/* Master data — DHSP master (daftar pekerjaan dari AHSP master, hanya baca) dan Harga dasar per kota.
   Master tidak masuk proyek kecuali dipanggil dari halaman proyek. Tanpa handler inline (CSP). */
(function () {
  "use strict";
  var S = window.DAStore, C = window.DACalc, root = document.querySelector("[data-master]");
  if (!S || !root) return;
  var esc = S.fmt.esc, kind = root.getAttribute("data-master"), nf = function (n, d) { return S.fmt.num(n, d || 0); };
  var PAGE = 50, SETS = S.PSETS;   // termasuk kategori AHSP tambahan (diperbarui di tempat oleh DAStore)
  var SETN = new Proxy({}, { get: function (o, k) { return (S.AHSP_META[k] || {}).label || k; } });
  var GN = { bahan: "Bahan", jasa: "Upah (jasa)", sewa: "Sewa alat" };
  function codeKey(c) { return String(c).split(".").map(function (x) { return ("0000" + x).slice(-4); }).join("."); }
  function nComp(a) { var n = 0; ((a && a.groups) || []).forEach(function (g) { n += (g.rows || []).length; }); return n; }
  function filled(a) { return ((a && a.groups) || []).some(function (g) { return (g.rows || []).some(function (r) { return +r.koef; }); }); }
  function pager(pg, pages) {
    return '<div class="dc-pager"><button type="button" class="btn btn--sm" data-act="prev"' + (pg ? "" : " disabled") + '>← Sebelumnya</button><span>Halaman ' + (pg + 1) + " dari " + pages +
      '</span><button type="button" class="btn btn--sm" data-act="next"' + (pg < pages - 1 ? "" : " disabled") + ">Berikutnya →</button></div>";
  }
  function citySelect(sel) {
    return '<select class="dc-in dc-f" data-f="kota" aria-label="Kota harga dasar"><option value="DEFAULT">' + esc(S.kotaLabel("DEFAULT")) + " · bawaan</option>" +
      S.masterHargaIndex().filter(function (c) { return c.n; }).map(function (c) { return '<option value="' + esc(c.kode) + '"' + (sel === c.kode ? " selected" : "") + ">" + esc(c.nama) + "</option>"; }).join("") + "</select>";
  }

  /* ---------------- DHSP master ---------------- */
  function dhsp() {
    var st = { set: "", q: "", pg: 0, kota: "DEFAULT" };
    function rows() {
      var out = [], s = st.q.trim().toLowerCase();
      SETS.forEach(function (k) {
        if (st.set && st.set !== k) return;
        var M = S.masterAhsp(k);
        Object.keys(M).forEach(function (c) { var a = M[c]; if (!s || (c + " " + (a.name || "")).toLowerCase().indexOf(s) >= 0) out.push({ set: k, code: c, a: a }); });
      });
      out.sort(function (x, y) { return x.set === y.set ? (codeKey(x.code) < codeKey(y.code) ? -1 : 1) : SETS.indexOf(x.set) - SETS.indexOf(y.set); });
      return out;
    }
    function render() {
      var H = S.masterHarga(st.kota) || S.masterHarga(), all = rows(), pages = Math.max(1, Math.ceil(all.length / PAGE));
      if (st.pg >= pages) st.pg = pages - 1;
      var tot = 0; SETS.forEach(function (k) { tot += Object.keys(S.masterAhsp(k)).length; });
      var h = '<div class="dc-tabs" role="tablist" aria-label="Set AHSP"><button type="button" role="tab" data-act="set" data-k="" aria-selected="' + (!st.set) + '">Semua (' + nf(tot) + ")</button>" +
        SETS.map(function (k) { return '<button type="button" role="tab" data-act="set" data-k="' + k + '" aria-selected="' + (st.set === k) + '">' + esc(SETN[k]) + " (" + nf(Object.keys(S.masterAhsp(k)).length) + ")</button>"; }).join("") + "</div>";
      h += '<div class="dc-tools"><input type="search" class="dc-in dc-q" placeholder="Cari kode atau uraian pekerjaan…" aria-label="Cari pekerjaan" value="' + esc(st.q) + '">' + citySelect(st.kota) +
        '<span class="muted small">' + nf(all.length) + " pekerjaan</span>" + (window.DAImport ? '<span class="dc-spacer"></span><button type="button" class="btn btn--sm" data-act="dhx"' + (all.length ? "" : " disabled") + ">Ekspor Excel</button>" : "") + "</div>";
      h += '<p class="muted small">Daftar pekerjaan diturunkan dari AHSP master. Harga satuan dihitung dengan harga ' + "kota " + esc(S.kotaLabel(st.kota)) + "; kota yang datanya belum ada memakai harga bawaan. Hanya baca.</p>";
      h += '<div class="dc-twrap"><table class="dc-table"><thead><tr><th>Kode</th><th>Uraian pekerjaan</th><th>Sat</th><th>Set</th><th class="num">Jumlah komponen</th><th class="num">Harga satuan (Rp)</th></tr></thead><tbody>';
      if (!all.length) h += '<tr><td colspan="6" class="dc-empty">' + (tot ? "Tidak ada pekerjaan yang cocok." : "AHSP master masih kosong.") + "</td></tr>";
      all.slice(st.pg * PAGE, st.pg * PAGE + PAGE).forEach(function (r) {
        var a = r.a, ok = filled(a);
        h += "<tr><td><strong>" + esc(r.code) + "</strong></td><td>" + esc(a.name || "") + '</td><td class="ctr">' + esc(a.unit || "") + "</td><td>" + esc(SETN[r.set]) + '</td><td class="num">' + nf(nComp(a)) + '</td><td class="num">' +
          (ok ? nf(C.ahspPrice(a, H).total, 2) : '<span class="muted">—</span>') + "</td></tr>";
      });
      h += "</tbody></table></div>" + pager(st.pg, pages);
      var keep = document.activeElement && document.activeElement.classList.contains("dc-q");
      root.innerHTML = h;
      if (keep) { var qi = root.querySelector(".dc-q"); qi.focus(); qi.setSelectionRange(st.q.length, st.q.length); }
    }
    function exportDhsp() {   // daftar yang sedang tersaring (set, pencarian, kota)
      var H = S.masterHarga(st.kota) || S.masterHarga(), out = [["kode", "uraian", "satuan", "set_ahsp", "jumlah_komponen", "harga_satuan"]];
      rows().forEach(function (r) { var a = r.a; out.push([r.code, a.name || "", a.unit || "", SETN[r.set], nComp(a), filled(a) ? Math.round(C.ahspPrice(a, H).total * 100) / 100 : ""]); });
      window.DAImport.xlsx("dhsp-master-" + window.DAImport.slug(st.kota.toLowerCase()) + "-" + S.today() + ".xlsx", [{ name: "DHSP", rows: out, widths: [12, 50, 9, 22, 10, 16] }]);
    }
    root.addEventListener("input", function (e) { if (e.target.classList.contains("dc-q")) { st.q = e.target.value; st.pg = 0; render(); } });
    root.addEventListener("change", function (e) {
      if (e.target.getAttribute("data-f") !== "kota") return;
      st.kota = e.target.value; S.loadMasterHarga(st.kota).then(render); render();
    });
    root.addEventListener("click", function (e) {
      var b = e.target.closest("[data-act]"); if (!b) return; var a = b.getAttribute("data-act");
      if (a === "dhx") { exportDhsp(); return; }
      if (a === "set") { st.set = b.getAttribute("data-k"); st.pg = 0; } else if (a === "prev") st.pg--; else if (a === "next") st.pg++; else return;
      render();
    });
    // AHSP master besar bisa tiba setelah halaman digambar: gambar ulang saat pustaka selesai dimuat.
    var tm = null;
    if (S.on) S.on("lib", function (e) { if (e && e.loaded) { clearTimeout(tm); tm = setTimeout(render, 30); } });
    render();
  }

  /* ---------------- Harga dasar per kota ---------------- */
  function harga() {
    var I = window.DAImport, PAGEH = 100, GK = ["bahan", "jasa", "sewa"], GCSV = { bahan: "bahan", jasa: "upah", sewa: "sewa" };
    var COLL = window.Intl && Intl.Collator ? new Intl.Collator("id", { numeric: true, sensitivity: "base" }) : null;
    var HF = I.harga;   // format bersama (master-import.js): kolom, analisa, gabung, ekspor
    var st = { kota: "DEFAULT", tab: "bahan", q: "", pg: 0, sk: "code", sd: 1, edit: null, msg: "", err: "", cityEdit: null,
      imp: { open: false, text: "", fname: "", kota: "", mode: "merge", defG: "", res: null, all: false, msg: "" } };
    var cMount, eMount, iMount;
    var NOLOAD = "Data kota belum termuat — periksa koneksi lalu muat ulang.", lst = {}, cerr = "";   // lst[kode]: "loading" | "ok" | "err"
    function isLoaded(k) { return !k || k === "DEFAULT" || lst[k] === "ok"; }
    function loadKota(k, cb) {
      if (isLoaded(k)) { if (cb) cb(); return; }
      lst[k] = "loading";
      S.loadMasterHarga(k).then(function (r) { lst[k] = r && r.ok ? "ok" : "err"; if (cb) cb(); }, function () { lst[k] = "err"; if (cb) cb(); });
    }
    function reloadKota(k, cb) { if (k && k !== "DEFAULT" && lst[k] !== "ok") lst[k] = "err"; loadKota(k, cb); }
    function canE() { return S.canMaster(); }
    function pct(v) { var x = I.num(String(v || "").replace("%", "")); return isNaN(x) ? 0 : Math.max(-50, Math.min(200, Math.round(x * 100) / 100)); }
    function strip(H) { return { basis: H.basis || "", bahan: H.bahan || [], jasa: H.jasa || H.upah || [], sewa: H.sewa || [] }; }
    function cur() { return S.masterHarga(st.kota) || { bahan: [], jasa: [], sewa: [], basis: "" }; }
    function cityOf(k) { return S.masterHargaIndex().filter(function (c) { return c.kode === k; })[0]; }
    function kName(k) { return S.kotaLabel(k); }
    function fmtCode(a, b) { return COLL ? COLL.compare(a, b) : (a < b ? -1 : a > b ? 1 : 0); }
    function toast(m) { if (window.DAUI && DAUI.toast) DAUI.toast(m); }
    function ask(m, o) { return window.DAUI && DAUI.confirm ? Promise.resolve(DAUI.confirm(m, o || {})) : Promise.resolve(false); }
    function opts(sel, withEmpty) {
      var h = '<option value="DEFAULT"' + (sel === "DEFAULT" ? " selected" : "") + ">" + esc(S.kotaLabel("DEFAULT")) + " · bawaan</option>";
      S.masterHargaIndex().forEach(function (c) { h += '<option value="' + esc(c.kode) + '"' + (sel === c.kode ? " selected" : "") + ">" + esc(c.nama) + " (" + esc(c.kode) + ")" + (c.n || withEmpty ? "" : " — kosong") + "</option>"; });
      return h;
    }
    /* simpan satu kota + sinkronkan jumlah baris di indeks */
    function commit(kode, H) {
      cerr = "";
      if (!isLoaded(kode)) { cerr = NOLOAD; toast(NOLOAD); return false; }
      var out = strip(H);
      if (!S.setMasterHarga(kode, out)) return false;
      if (kode !== "DEFAULT") {
        var n = S.hargaCount(out), today = S.today(), ch = false;
        var cs = S.masterHargaIndex().map(function (c) { if (c.kode === kode && (c.n !== n || c.updated !== today)) { ch = true; return Object.assign({}, c, { n: n, updated: today }); } return c; });
        if (ch) S.setMasterHargaIndex(cs);
      }
      return true;
    }
    function keepFocus(root2, fn) {
      var a = document.activeElement, q = a && a.classList && a.classList.contains("dc-q") && root2.contains(a), pos = q ? a.selectionStart : 0;
      fn();
      if (q) { var qi = root2.querySelector(".dc-q"); if (qi) { qi.focus(); try { qi.setSelectionRange(pos, pos); } catch (e) {} } }
    }

    /* ---- daftar kota ---- */
    function renderCities() {
      var DK = S.defaultKotaInfo(), cs = S.masterHargaIndex(), e = canE(), ce = st.cityEdit && cityOf(st.cityEdit), h = '<section class="panel"><h2>Daftar kota</h2>' +
        '<p class="muted small">Harga bahan, upah, dan sewa berbeda per kota. Kota bawaan sudah terisi; tambahkan kota lain lalu isi lewat import CSV atau penyuntingan. ' +
        '<strong>Tambahan kota</strong> adalah persen yang otomatis ditawarkan saat proyek memanggil harga kota itu (mis. lokasi terpencil, ongkos angkut).</p>' +
        '<div class="dc-twrap"><table class="dc-table"><thead><tr><th>Kode</th><th>Kota</th><th>Provinsi</th><th>Tahun</th><th class="num">Baris</th><th class="num">Tambahan kota</th><th></th></tr></thead><tbody>' +
        '<tr' + (st.kota === "DEFAULT" ? ' class="is-hl"' : "") + "><td>" + esc(DK.kode) + "</td><td>" + esc(DK.nama) + ' <span class="muted small">· bawaan</span></td><td>' + esc(DK.provinsi) + "</td><td>" + esc(DK.tahun) + "</td><td class=\"num\">" + nf(S.hargaCount(S.masterHarga())) + '</td><td class="num">—</td><td class="mi-ops"><button type="button" class="btn btn--sm" data-act="view" data-k="DEFAULT">Buka</button></td></tr>';
      cs.forEach(function (c) {
        h += "<tr" + (st.kota === c.kode ? ' class="is-hl"' : "") + "><td>" + esc(c.kode) + "</td><td>" + esc(c.nama) + "</td><td>" + esc(c.provinsi || "") + "</td><td>" + esc(c.tahun || "") + '</td><td class="num">' +
          (c.n ? nf(c.n) : '<span class="muted">kosong</span>') + '</td><td class="num">' + (+c.tambahan ? nf(c.tambahan, 2) + "%" : "0%") + '</td><td class="mi-ops"><button type="button" class="btn btn--sm" data-act="view" data-k="' + esc(c.kode) + '">Buka</button>' +
          (e ? ' <button type="button" class="btn btn--sm" data-act="cedit" data-k="' + esc(c.kode) + '">Info</button> <button type="button" class="btn btn--sm" data-act="cdel" data-k="' + esc(c.kode) + '">Hapus</button>' : "") + "</td></tr>";
      });
      if (!cs.length) h += '<tr><td colspan="7" class="dc-empty">Belum ada kota tambahan.' + (e ? " Tambahkan di bawah." : "") + "</td></tr>";
      h += "</tbody></table></div>";
      if (e) {
        var v = ce || { kode: "", nama: "", provinsi: "", tahun: "", tambahan: 0 };
        h += '<details class="dc-add" ' + (ce ? "open" : "") + "><summary>" + (ce ? "Ubah info kota " + esc(ce.kode) : "+ Tambah kota") + '</summary><div class="dc-addgrid">' +
          '<label>Kode<input class="dc-in" data-a="kode" maxlength="32" autocapitalize="characters" value="' + esc(v.kode) + '"' + (ce ? " readonly" : ' placeholder="mis. BDG"') + '></label>' +
          '<label>Kota<input class="dc-in" data-a="nama" value="' + esc(v.nama) + '"></label><label>Provinsi<input class="dc-in" data-a="prov" value="' + esc(v.provinsi || "") + '"></label>' +
          '<label>Tahun<input class="dc-in" data-a="tahun" inputmode="numeric" maxlength="4" value="' + esc(v.tahun || "") + '"></label>' +
          '<label>Tambahan kota (%)<input class="dc-in" data-a="tambahan" inputmode="decimal" value="' + esc(+v.tambahan ? I.numStr(v.tambahan) : "") + '" placeholder="0"></label>' +
          '<button type="button" class="btn btn--primary" data-act="' + (ce ? "csave" : "addcity") + '">' + (ce ? "Simpan info" : "Tambah") + "</button>" +
          (ce ? '<button type="button" class="btn" data-act="ccancel">Batal</button>' : "") + "</div></details>";
      }
      if (st.msg) h += '<p class="dc-msg" role="status">' + esc(st.msg) + "</p>";
      cMount.innerHTML = h + "</section>";
    }

    /* ---- editor harga per kota ---- */
    function renderEditor() {
      var ld = isLoaded(st.kota), H = cur(), e = canE() && ld, pr = !canE() && ld && S.atLeast("Staff"), rows = H[st.tab] || [], s = st.q.trim().toLowerCase(), idx = [], sc = st.kota !== "DEFAULT" && !S.hargaCount(H);
      rows.forEach(function (r, i) { if (!s || ((r.code || "") + " " + (r.name || "") + " " + (r.unit || "") + " " + (r.src || "") + " " + (r.note || "")).toLowerCase().indexOf(s) >= 0) idx.push(i); });
      var k = st.sk, d = st.sd;
      idx.sort(function (a, b) {
        var x = rows[a], y = rows[b], c;
        if (k === "price") c = (+x.price || 0) - (+y.price || 0);
        else { var fa = k === "name" ? x.name : k === "unit" ? x.unit : x.code, fb = k === "name" ? y.name : k === "unit" ? y.unit : y.code; c = fmtCode(String(fa || ""), String(fb || "")); }
        return (c || a - b) * d;
      });
      var pages = Math.max(1, Math.ceil(idx.length / PAGEH)); if (st.pg >= pages) st.pg = pages - 1;
      var h = '<section class="panel"><h2>Harga: ' + esc(kName(st.kota)) + "</h2>" +
        '<div class="dc-tools"><label class="mi-inl">Kota <select class="dc-in dc-f" data-f="kota" aria-label="Pilih kota">' + opts(st.kota, true) + "</select></label>" +
        '<button type="button" class="btn btn--sm" data-act="exportx">Ekspor Excel</button>' +
        (e ? '<button type="button" class="btn btn--sm" data-act="impopen">Impor Excel/CSV</button>' : "") +
        '<button type="button" class="btn btn--sm" data-act="tpl">Unduh template</button><button type="button" class="btn btn--sm btn--ghost" data-act="export">Ekspor CSV</button></div>';
      var b = H.basis || "";
      if (e) h += '<label class="mi-lbl">Dasar harga / periode (mis. sumber SE, kota, tahun)<input class="dc-in mi-basis" data-f="basis" maxlength="200" value="' + esc(b) + '"></label>';
      else if (b) h += '<p class="muted small">Dasar harga: ' + esc(b) + "</p>";
      if (e && st.kota !== "DEFAULT") {
        var others = ["DEFAULT"].concat(S.masterHargaIndex().filter(function (c) { return c.n && c.kode !== st.kota; }).map(function (c) { return c.kode; }));
        h += '<details class="dc-add"><summary>Salin dari kota lain</summary><div class="dc-addgrid"><label>Sumber salinan<select class="dc-in" data-a="copyfrom">' +
          others.map(function (kk) { return '<option value="' + esc(kk) + '">' + esc(kName(kk)) + "</option>"; }).join("") + '</select></label><button type="button" class="btn" data-act="copy">Salin sebagai awal</button></div>' +
          '<p class="muted small">Seluruh harga kota ini diganti salinan. Sesuaikan harganya sesudahnya.</p></details>';
      }
      if (!ld) h += lst[st.kota] === "loading" ? '<p class="muted small" role="status">Memuat data kota…</p>' : '<p class="mi-err" role="alert">' + esc(NOLOAD) + ' <button type="button" class="btn btn--sm" data-act="reload">Coba lagi</button></p>';
      else if (sc && !e) h += '<p class="muted small">Data kota ini belum diisi.</p>';
      h += '<div class="dc-tabs" role="tablist">' + GK.map(function (g) { return '<button type="button" role="tab" data-act="tab" data-k="' + g + '" aria-selected="' + (st.tab === g) + '">' + GN[g] + " (" + nf((H[g] || []).length) + ")</button>"; }).join("") + "</div>";
      var ed = st.edit && st.edit.g === st.tab ? rows[st.edit.i] : null, adding = st.edit && st.edit.i < 0 && st.edit.g === st.tab;
      if (e) {
        var v = ed || { code: "", name: "", unit: "", price: "", src: "", note: "" };
        h += '<details class="dc-add" ' + (ed || adding ? "open" : "") + "><summary>" + (ed ? "Sunting baris " + esc(ed.code) : "+ Tambah baris " + esc(GN[st.tab])) + '</summary><div class="mi-form">' +
          '<label>Kode<input class="dc-in" data-r="code" maxlength="40" value="' + esc(v.code) + '"></label><label class="mi-wide">Uraian<input class="dc-in" data-r="name" maxlength="200" value="' + esc(v.name) + '"></label>' +
          '<label>Satuan<input class="dc-in" data-r="unit" maxlength="20" value="' + esc(v.unit || "") + '"></label><label>Harga (Rp)<input class="dc-in" data-r="price" inputmode="decimal" value="' + esc(v.price === "" ? "" : I.numStr(v.price)) + '"></label>' +
          '<label>Sumber<input class="dc-in" data-r="src" maxlength="120" value="' + esc(v.src || "") + '"></label><label>Catatan<input class="dc-in" data-r="note" maxlength="200" value="' + esc(v.note || "") + '"></label>' +
          '<div class="mi-btns"><button type="button" class="btn btn--primary" data-act="rowsave">' + (ed ? "Simpan baris" : "Tambah baris") + "</button>" + (ed || adding ? '<button type="button" class="btn" data-act="rowcancel">Batal</button>' : "") + "</div></div>" +
          (st.err ? '<p class="mi-err" role="alert">' + esc(st.err) + "</p>" : "") + "</details>";
      }
      function th(key, label, cls) {
        return '<th' + (cls ? ' class="' + cls + '"' : "") + ' aria-sort="' + (st.sk === key ? (st.sd > 0 ? "ascending" : "descending") : "none") + '"><button type="button" class="mi-sort" data-act="sort" data-k="' + key + '">' + label + (st.sk === key ? (st.sd > 0 ? " ▲" : " ▼") : "") + "</button></th>";
      }
      h += '<div class="dc-tools"><input type="search" class="dc-in dc-q" placeholder="Cari kode, uraian, satuan, sumber…" aria-label="Cari harga" value="' + esc(st.q) + '"><span class="muted small">' + nf(idx.length) + " dari " + nf(rows.length) + " baris</span></div>" +
        '<div class="dc-twrap"><table class="dc-table mi-table"><thead><tr>' + th("code", "Kode") + th("name", "Uraian") + th("unit", "Sat") + th("price", "Harga (Rp)", "num") + "<th>Sumber / catatan</th>" + (e || pr ? "<th></th>" : "") + "</tr></thead><tbody>";
      if (!idx.length) h += '<tr><td colspan="' + (e || pr ? 6 : 5) + '" class="dc-empty">' + (rows.length ? "Tidak ada baris yang cocok." : "Belum ada data.") + "</td></tr>";
      idx.slice(st.pg * PAGEH, st.pg * PAGEH + PAGEH).forEach(function (i) {
        var r = rows[i], sn = [r.src, r.note].filter(Boolean).join(" · ");
        h += "<tr" + (ed === r ? ' class="is-hl"' : "") + "><td>" + esc(r.code) + "</td><td>" + esc(r.name) + '</td><td class="ctr">' + esc(r.unit || "") + '</td><td class="num">' + nf(r.price, 2) + "</td><td>" + esc(sn) + "</td>" +
          (e ? '<td class="mi-ops"><button type="button" class="btn btn--sm" data-act="rowedit" data-i="' + i + '">Sunting</button> <button type="button" class="btn btn--sm" data-act="rowdel" data-i="' + i + '">Hapus</button></td>'
             : pr ? '<td class="mi-ops"><button type="button" class="btn btn--sm" data-act="propose" data-i="' + i + '">Usulkan harga</button></td>' : "") + "</tr>";
      });
      h += "</tbody></table></div>" + pager(st.pg, pages) +
        (e ? "" : '<p class="muted small">Harga dasar master disunting langsung oleh Head dan CEO. Peran lain mengajukan <a href="#usulan">usulan material atau harga baru</a> yang disetujui Team Leader, Head, atau CEO. Harga di proyek disunting di halaman proyek (Perencanaan › Bahan, Jasa &amp; Sewa).</p>') + "</section>";
      keepFocus(eMount, function () { eMount.innerHTML = h; });
    }

    /* ---- impor ---- */
    function analyze(text, defG, mode, H) { return HF.analyze(text, defG, mode, H); }
    var STL = { add: ["Baru", "badge--ok"], upd: ["Diperbarui", "badge--warn"], same: ["Sama", "badge--neutral"], err: ["Galat", "badge--bad"], dup: ["Duplikat", "badge--bad"] };
    function renderImport() {
      var im = st.imp, e = canE();
      if (!e || !im.open) { iMount.innerHTML = ""; return; }
      var tk = im.kota || st.kota, r = im.res, ldi = isLoaded(tk);
      var h = '<section class="panel mi-imp"><h2>Impor harga</h2><p class="muted small">Kolom: <code>kelompok</code> (bahan | upah | sewa), <code>kode</code>, <code>uraian</code>, <code>satuan</code>, <code>harga</code>, <code>sumber</code>, <code>catatan</code>. ' +
        "Excel .xlsx (lembar Bahan / Upah / Sewa boleh terpisah, judul kolom sama) atau CSV dengan pemisah koma, titik koma, atau tab. Angka boleh 1.234.567,89. Baris berawalan # diabaikan.</p>" +
        '<div class="dc-tools"><label class="mi-inl">Import ke kota <select class="dc-in dc-f" data-i="kota">' + opts(tk, true) + '</select></label>' +
        '<label class="mi-inl">Kelompok bila kolom tak ada <select class="dc-in dc-f" data-i="defG"><option value="">— wajib ada kolom —</option>' + GK.map(function (g) { return '<option value="' + g + '"' + (im.defG === g ? " selected" : "") + ">" + GN[g] + "</option>"; }).join("") + "</select></label></div>" +
        I.sourceHtml(esc, im.text, im.fname) +
        '<fieldset class="mi-mode"><legend>Mode</legend><label><input type="radio" name="mi-mode" data-i="mode" value="merge"' + (im.mode === "merge" ? " checked" : "") + "> Gabung: tambah baru, perbarui kode yang sama, sisanya tetap</label>" +
        '<label><input type="radio" name="mi-mode" data-i="mode" value="replace"' + (im.mode === "replace" ? " checked" : "") + "> Ganti: kelompok yang ada di berkas diganti seluruhnya</label></fieldset>" +
        (ldi ? "" : lst[tk] === "loading" ? '<p class="muted small" role="status">Memuat data kota…</p>' : '<p class="mi-err" role="alert">' + esc(NOLOAD) + ' <button type="button" class="btn btn--sm" data-act="reload">Coba lagi</button></p>') + '<div class="mi-btns"><button type="button" class="btn btn--primary" data-act="check"' + (ldi ? "" : " disabled") + '>Periksa</button><button type="button" class="btn" data-act="tpl">Unduh template</button><button type="button" class="btn" data-act="impclose">Tutup</button></div>';
      if (im.msg) h += '<p class="dc-msg" role="status">' + esc(im.msg) + "</p>";
      if (r) {
        if (r.fatal) h += '<p class="mi-err" role="alert">' + esc(r.fatal) + "</p>";
        else {
          var c = r.cnt;
          h += '<div class="mi-sum"><span class="badge badge--ok">' + nf(c.ok) + " valid</span> <span class=\"badge badge--neutral\">" + nf(c.add) + " baru</span> <span class=\"badge badge--warn\">" + nf(c.upd) + " diperbarui</span> <span class=\"badge badge--neutral\">" + nf(c.same) + " sama</span>" +
            (c.err ? ' <span class="badge badge--bad">' + nf(c.err) + " galat</span>" : "") + (c.dup ? ' <span class="badge badge--bad">' + nf(c.dup) + " duplikat</span>" : "") + (im.mode === "replace" ? ' <span class="badge badge--bad">' + nf(c.del) + " akan dihapus</span>" : "") + "</div>" +
            '<p class="muted small">Baris galat dan duplikat dilewati. Pemisah terdeteksi: ' + (r.delim === "\t" ? "tab" : r.delim === ";" ? "titik koma" : "koma") + ". Tujuan: " + esc(kName(tk)) + ".</p>" +
            '<label class="mi-chk"><input type="checkbox" data-i="all"' + (im.all ? " checked" : "") + "> Tampilkan hanya yang bermasalah</label>";
          var list = r.items.filter(function (it) { return !im.all || it.st === "err" || it.st === "dup"; }), LIM = 300;
          h += '<div class="dc-twrap mi-prev"><table class="dc-table"><thead><tr><th>Baris</th><th>Status</th><th>Kelompok</th><th>Kode</th><th>Uraian</th><th>Sat</th><th class="num">Harga</th><th>Catatan galat</th></tr></thead><tbody>';
          if (!list.length) h += '<tr><td colspan="8" class="dc-empty">Tidak ada baris.</td></tr>';
          list.slice(0, LIM).forEach(function (it) {
            var s = STL[it.st] || ["", ""];
            h += "<tr><td>" + it.line + '</td><td><span class="badge ' + s[1] + '">' + s[0] + "</span></td><td>" + esc(it.g ? GN[it.g] : "") + "</td><td>" + esc(it.code) + "</td><td>" + esc(it.name) + '</td><td class="ctr">' + esc(it.unit) + '</td><td class="num">' + (isNaN(it.price) ? esc(it.raw) : nf(it.price, 2)) + "</td><td>" + esc(it.errs.join("; ")) + "</td></tr>";
          });
          h += "</tbody></table></div>" + (list.length > LIM ? '<p class="muted small">Menampilkan ' + LIM + " dari " + nf(list.length) + " baris.</p>" : "") +
            '<div class="mi-btns"><button type="button" class="btn btn--primary" data-act="apply"' + (c.ok && ldi ? "" : " disabled") + ">Terapkan " + nf(c.ok) + " baris</button></div>";
        }
      }
      iMount.innerHTML = h + "</section>";
    }
    function runCheck() {
      var im = st.imp, tk = im.kota || st.kota;
      im.msg = ""; im.res = null;
      if (!im.text.trim()) { im.msg = "Pilih berkas atau tempel isi tabel dahulu."; renderImport(); return Promise.resolve(); }
      if (!isLoaded(tk)) { im.msg = NOLOAD; renderImport(); return Promise.resolve(); }
      return Promise.resolve().then(function () {
        var H = S.masterHarga(tk) || { bahan: [], jasa: [], sewa: [] };
        im.res = analyze(im.text, im.defG, im.mode, H); renderImport();
      });
    }
    function apply() {
      var im = st.imp, tk = im.kota || st.kota, r = im.res;
      if (!r || r.fatal || !r.cnt.ok) return;
      if (!isLoaded(tk)) { im.msg = NOLOAD; toast(NOLOAD); return renderImport(); }
      var H = strip(S.clone(S.masterHarga(tk) || { bahan: [], jasa: [], sewa: [], basis: "" }));
      var go = function () {
        HF.merge(H, r, im.mode);
        if (commit(tk, H)) {
          st.msg = "Import selesai ke " + kName(tk) + ": " + nf(r.cnt.add) + " baru, " + nf(r.cnt.upd) + " diperbarui" + (im.mode === "replace" ? ", " + nf(r.cnt.del) + " dihapus" : "") + ".";
          toast("Harga " + kName(tk) + " diimpor."); st.kota = tk; st.pg = 0;
          st.imp = { open: false, text: "", fname: "", kota: "", mode: im.mode, defG: im.defG, res: null, all: false, msg: "" };
        } else im.msg = cerr || "Tidak dapat menyimpan (hanya Head dan CEO, atau penyimpanan peramban penuh).";
        renderAll();
      };
      if (im.mode === "replace") ask("Ganti kelompok " + Object.keys(r.groups).map(function (g) { return GN[g]; }).join(", ") + " di " + kName(tk) + " dengan isi berkas? " + nf(r.cnt.del) + " baris yang tidak ada di berkas akan dihapus.", { title: "Ganti harga kota", okLabel: "Ganti" }).then(function (ok) { if (ok) go(); });
      else go();
    }
    function exportCsv(xl) {
      if (!isLoaded(st.kota)) { toast("Data kota belum termuat — periksa koneksi lalu muat ulang."); return; }
      var H = cur(), base = "harga-" + I.slug(st.kota === "DEFAULT" ? S.DEF_KODE : st.kota) + "-" + S.today();
      if (xl) I.xlsx(base + ".xlsx", HF.sheets(H)); else I.download(base + ".csv", I.csv(HF.csvRows(H)));
    }

    function renderAll() { renderCities(); renderEditor(); renderImport(); }
    function inputVal(sel) { var el = root.querySelector(sel); return el ? el.value : ""; }
    root.innerHTML = '<div data-m="cities"></div><div data-usulan id="usulan"></div><div data-m="editor"></div><div data-m="import"></div>';
    cMount = root.querySelector('[data-m="cities"]'); eMount = root.querySelector('[data-m="editor"]'); iMount = root.querySelector('[data-m="import"]');

    root.addEventListener("input", function (e) {
      var t = e.target;
      if (t.classList.contains("dc-q")) { st.q = t.value; st.pg = 0; renderEditor(); }
      else if (t.getAttribute("data-mi") === "paste") st.imp.text = t.value;
    });
    root.addEventListener("change", function (e) {
      var t = e.target, f = t.getAttribute("data-f"), i = t.getAttribute("data-i"), mi = t.getAttribute("data-mi");
      if (f === "kota") { st.kota = t.value; st.pg = 0; st.q = ""; st.edit = null; st.err = ""; loadKota(st.kota, renderAll); renderAll(); }
      else if (f === "basis" && canE()) { var H = strip(S.clone(cur())); H.basis = t.value.trim(); if (!commit(st.kota, H)) st.msg = cerr || "Tidak dapat menyimpan."; renderAll(); }
      else if (i === "kota") { st.imp.kota = t.value; st.imp.res = null; loadKota(t.value, renderImport); renderImport(); }
      else if (i === "defG") { st.imp.defG = t.value; st.imp.res = null; }
      else if (i === "mode") { st.imp.mode = t.value; if (st.imp.res && !st.imp.res.fatal) runCheck(); }
      else if (i === "all") { st.imp.all = t.checked; renderImport(); }
      else if (mi === "file" && t.files && t.files[0]) {
        var fl = t.files[0];
        I.readFile(fl).then(function (tx) { st.imp.text = tx; st.imp.fname = I.fileLabel(fl); st.imp.res = null; st.imp.msg = ""; renderImport(); runCheck(); },
          function (er) { st.imp.msg = er.message; renderImport(); });
      }
    });
    root.addEventListener("click", function (e) {
      var b = e.target.closest("[data-act]"); if (!b) return; var a = b.getAttribute("data-act"), k = b.getAttribute("data-k"), ri = +b.getAttribute("data-i");
      var H, g = st.tab;
      if (a === "prev") { st.pg--; renderEditor(); }
      else if (a === "next") { st.pg++; renderEditor(); }
      else if (a === "tab") { st.tab = k; st.q = ""; st.pg = 0; st.edit = null; st.err = ""; renderEditor(); }
      else if (a === "sort") { if (st.sk === k) st.sd = -st.sd; else { st.sk = k; st.sd = 1; } st.pg = 0; renderEditor(); }
      else if (a === "view") { st.kota = k; st.pg = 0; st.q = ""; st.edit = null; st.err = ""; loadKota(k, renderAll); renderAll(); eMount.scrollIntoView({ behavior: "smooth", block: "start" }); }
      else if (a === "reload") { var rk = st.imp.open && st.imp.kota ? st.imp.kota : st.kota; reloadKota(rk, renderAll); renderAll(); }
      else if (a === "export") exportCsv(false);
      else if (a === "exportx") exportCsv(true);
      else if (a === "tpl") HF.template("template-harga-bahan-upah-sewa.xlsx");
      else if (a === "impopen") { st.imp.open = true; st.imp.kota = st.kota; renderImport(); iMount.scrollIntoView({ behavior: "smooth", block: "start" }); }
      else if (a === "impclose") { st.imp.open = false; renderImport(); }
      else if (a === "check") runCheck();
      else if (a === "apply") apply();
      else if (a === "propose") { var pr0 = (cur()[g] || [])[ri]; if (pr0) document.dispatchEvent(new CustomEvent("da:propose", { detail: { kind: "ubah", kota: st.kota, group: g, row: pr0 } })); }
      else if (!canE()) return;
      else if (a === "addcity") {
        var gv = function (n) { return (cMount.querySelector('[data-a="' + n + '"]') || {}).value || ""; }, kode = gv("kode").trim().toUpperCase();
        if (!/^[A-Z0-9_]{2,32}$/.test(kode) || !gv("nama").trim()) st.msg = "Kode (2–32 huruf/angka/garis bawah) dan nama kota wajib diisi.";
        else if (cityOf(kode) || kode === "DEFAULT" || kode === S.DEF_KODE) st.msg = "Kode " + kode + " sudah ada" + (kode === S.DEF_KODE ? " (Jakarta, kota bawaan)." : ".");
        else if (S.masterHargaIndex().length >= 500) st.msg = "Maksimum 500 kota.";
        else st.msg = S.setMasterHargaIndex(S.masterHargaIndex().concat([{ kode: kode, nama: gv("nama").trim(), provinsi: gv("prov").trim(), tahun: gv("tahun").trim(), updated: "", n: 0, tambahan: pct(gv("tambahan")) }])) ? (lst[kode] = "ok", "Kota " + kode + " ditambahkan. Buka lalu isi harganya.") : "Tidak dapat menyimpan (hanya Head dan CEO).";
        renderAll();
      }
      else if (a === "cedit") { st.cityEdit = k; st.msg = ""; renderCities(); }
      else if (a === "ccancel") { st.cityEdit = null; renderCities(); }
      else if (a === "csave") {
        var gv2 = function (n) { return (cMount.querySelector('[data-a="' + n + '"]') || {}).value || ""; };
        if (!gv2("nama").trim()) st.msg = "Nama kota wajib diisi.";
        else { st.msg = S.setMasterHargaIndex(S.masterHargaIndex().map(function (c) { return c.kode === st.cityEdit ? Object.assign({}, c, { nama: gv2("nama").trim(), provinsi: gv2("prov").trim(), tahun: gv2("tahun").trim(), tambahan: pct(gv2("tambahan")) }) : c; })) ? "Info kota disimpan." : "Tidak dapat menyimpan."; st.cityEdit = null; }
        renderAll();
      }
      else if (a === "cdel") {
        ask("Hapus kota " + kName(k) + " beserta seluruh harganya dari master? Proyek yang sudah memanggil harga ini tidak terpengaruh.", { title: "Hapus kota", okLabel: "Hapus" }).then(function (ok) {
          if (!ok) return;
          S.resetMasterHarga(k); S.setMasterHargaIndex(S.masterHargaIndex().filter(function (c) { return c.kode !== k; }));
          if (st.kota === k) st.kota = "DEFAULT"; st.cityEdit = null; st.msg = "Kota " + k + " dihapus."; renderAll();
        });
      }
      else if (a === "copy") {
        var from = (eMount.querySelector('[data-a="copyfrom"]') || {}).value || "DEFAULT", tk = st.kota;
        if (!isLoaded(tk)) { st.msg = NOLOAD; toast(NOLOAD); return renderAll(); }
        S.loadMasterHarga(from).then(function (lr) {
          if (!lr || !lr.ok) { st.msg = NOLOAD; toast(NOLOAD); return renderAll(); }
          var src = S.masterHarga(from); if (!src || !S.hargaCount(src)) { st.msg = "Kota sumber belum berisi data."; return renderAll(); }
          var go = function () { var c = strip(S.clone(src)); c.basis = ""; st.msg = commit(tk, c) ? "Harga disalin dari " + kName(from) + ". Sesuaikan harganya." : (cerr || "Tidak dapat menyimpan."); renderAll(); };
          if (S.hargaCount(cur())) ask("Ganti seluruh harga " + kName(tk) + " dengan salinan dari " + kName(from) + "?", { title: "Salin harga", okLabel: "Ganti" }).then(function (ok) { if (ok) go(); }); else go();
        });
      }
      else if (a === "rowedit") { st.edit = { g: g, i: ri }; st.err = ""; renderEditor(); }
      else if (a === "rowcancel") { st.edit = null; st.err = ""; renderEditor(); }
      else if (a === "rowdel") {
        H = strip(S.clone(cur())); var rr = H[g][ri]; if (!rr) return;
        ask("Hapus baris " + rr.code + " — " + rr.name + "?", { title: "Hapus baris", okLabel: "Hapus" }).then(function (ok) { if (!ok) return; H = strip(S.clone(cur())); H[g].splice(ri, 1); commit(st.kota, H); st.edit = null; renderAll(); });
      }
      else if (a === "rowsave") {
        var v = function (n) { return ((eMount.querySelector('[data-r="' + n + '"]') || {}).value || "").trim(); }, price = I.num(v("price"));
        H = strip(S.clone(cur()));
        var code = v("code"), dupe = H[g].some(function (x, i) { return String(x.code).toLowerCase() === code.toLowerCase() && !(st.edit && st.edit.g === g && st.edit.i === i); });
        if (!code || !v("name") || !v("unit")) st.err = "Kode, uraian, dan satuan wajib diisi.";
        else if (isNaN(price) || price < 0) st.err = "Harga harus angka (mis. 1.250.000 atau 1250000,50).";
        else if (dupe) st.err = "Kode " + code + " sudah ada di kelompok ini.";
        else {
          var o = st.edit && st.edit.g === g && st.edit.i >= 0 ? H[g][st.edit.i] : {};
          o.code = code; o.name = v("name"); o.unit = v("unit"); o.price = price; o.note = v("note") || null; if (v("src")) o.src = v("src"); else delete o.src;
          if (st.edit && st.edit.i >= 0) H[g][st.edit.i] = o; else H[g].push(o);
          if (commit(st.kota, H)) { st.err = ""; st.edit = { g: g, i: -1 }; } else st.err = cerr || "Tidak dapat menyimpan (hanya Head dan CEO, atau penyimpanan peramban penuh).";
        }
        renderAll();
      }
      else return;
    });
    renderAll();
  }
  function start() { if (kind === "dhsp") dhsp(); else if (kind === "harga") harga(); }
  if (S.ready) S.ready().then(start, start); else start();
})();
