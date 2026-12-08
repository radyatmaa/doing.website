/* Master data — usulan material baru & harga baru. Tampil di <div data-usulan>: Master data › Harga dasar per kota dan
   Perencanaan › Bahan, Jasa & Sewa (agar tim Konstruksi/Desain juga bisa mengusulkan dan menyetujui).
   Semua peran Staff ke atas boleh mengusulkan; Team Leader, Head, atau CEO menyetujui (Team Leader tidak menyetujui usulannya sendiri).
   Persetujuan diterapkan di server ke harga master tiap kota yang diisi. Tanpa handler inline (CSP). */
(function () {
  "use strict";
  var S = window.DAStore;
  if (!S) return;
  var esc = S.fmt.esc, nf = function (n, d) { return S.fmt.num(n, d || 0); };
  var GN = { bahan: "Bahan", jasa: "Upah (jasa)", sewa: "Sewa alat" };
  var st = { open: false, kind: "baru", group: "bahan", row: null, kota: "DEFAULT", msg: "", err: "", busy: false, hist: false };
  function el() { return document.querySelector("[data-usulan]"); }
  function cities() { return [{ kode: "DEFAULT", nama: S.defaultKota().split(" — ")[0] || "Bawaan" }].concat(S.masterHargaIndex()); }
  function cityName(k) { var c = cities().filter(function (x) { return x.kode === k; })[0]; return c ? c.nama : k; }
  function cats(g) { var H = S.masterHarga() || {}; return ((H.cats || {})[g]) || {}; }
  function num(v) { var x = parseFloat(String(v || "").replace(/\./g, "").replace(",", ".")); return isNaN(x) ? NaN : x; }
  function toast(m, k) { if (window.DAUI && DAUI.toast) DAUI.toast(m, k || "info"); }

  function form() {
    var r = st.row || {}, ubah = st.kind === "ubah", fixed = ubah && !!st.row, cs = cats(st.group), h = '<div class="mu-form">';
    h += '<fieldset class="mi-mode"><legend>Jenis usulan</legend><label><input type="radio" name="mu-kind" data-u="kind" value="baru"' + (!ubah ? " checked" : "") + "> Material / item baru</label>" +
      '<label><input type="radio" name="mu-kind" data-u="kind" value="ubah"' + (ubah ? " checked" : "") + "> Harga baru untuk item yang sudah ada</label></fieldset>";
    h += '<div class="mi-form"><label>Kelompok<select class="dc-in" data-u="group"' + (fixed ? " disabled" : "") + ">" + Object.keys(GN).map(function (g) { return '<option value="' + g + '"' + (st.group === g ? " selected" : "") + ">" + GN[g] + "</option>"; }).join("") + "</select></label>";
    if (!ubah && Object.keys(cs).length) h += '<label class="mi-wide">Kategori<select class="dc-in" data-u="cat">' + Object.keys(cs).map(function (k) { return '<option value="' + esc(k) + '"' + (r.cat === k ? " selected" : "") + ">" + esc(k + " — " + cs[k]) + "</option>"; }).join("") + "</select></label>";
    h += (ubah ? '<label>Kode di master<input class="dc-in" data-u="code"' + (fixed ? " readonly" : ' placeholder="mis. A.58"') + ' value="' + esc(r.code || "") + '"></label>' : "") +
      (ubah && !fixed ? '<p class="muted small mi-wide">Ketik kode item dari Master data › Harga dasar; nama dan satuan diisi otomatis.</p>' :
      '<label class="mi-wide">Nama material / item<input class="dc-in" data-u="name" maxlength="200" value="' + esc(r.name || "") + '"' + (ubah ? " readonly" : "") + "></label>" +
      '<label>Satuan<input class="dc-in" data-u="unit" maxlength="20" value="' + esc(r.unit || "") + '"' + (ubah ? " readonly" : ' placeholder="mis. kg, m³, btg, bh"') + "></label>") + "</div>";
    h += '<p class="mi-lbl">Harga per kota (Rp). Kosongkan kota yang belum diketahui harganya.</p><div class="mi-form mu-prices">' + cities().map(function (c) {
      var cur = ubah && c.kode === st.kota && r.price != null ? r.price : "";
      return "<label>" + esc(c.nama) + (ubah && cur !== "" ? ' <span class="muted small">(sekarang ' + nf(cur, 2) + ")</span>" : "") + '<input class="dc-in" data-p="' + esc(c.kode) + '" inputmode="decimal" placeholder="—"></label>';
    }).join("") + "</div>";
    h += '<div class="mi-form"><label class="mi-wide">Sumber harga (toko, tautan, nomor penawaran)<input class="dc-in" data-u="src" maxlength="200"></label>' +
      '<label class="mi-wide">Alasan / catatan<input class="dc-in" data-u="reason" maxlength="500"></label></div>' +
      '<div class="mi-btns"><button type="button" class="btn btn--primary" data-u-act="send"' + (st.busy ? " disabled" : "") + '>Kirim usulan</button><button type="button" class="btn" data-u-act="close">Batal</button></div>' +
      (st.err ? '<p class="mi-err" role="alert">' + esc(st.err) + "</p>" : "") + "</div>";
    return h;
  }
  function priceList(p) {
    return Object.keys(p.prices || {}).map(function (k) { return esc(cityName(k)) + " Rp " + nf(p.prices[k], 2); }).join("<br>");
  }
  function render() {
    var m = el(); if (!m) return;
    var all = S.proposals(), pend = all.filter(function (p) { return p.status === "pending"; }), done = all.filter(function (p) { return p.status !== "pending"; });
    var h = '<section class="panel mu"><h2>Usulan material &amp; harga baru ' + (pend.length ? '<span class="badge badge--warn">' + pend.length + " menunggu</span>" : "") + "</h2>" +
      '<p class="muted small">Material baru dan harga baru masuk master setelah disetujui Team Leader, Head, atau CEO. Head dan CEO juga bisa menyunting harga langsung di tabel di bawah.</p>';
    if (S.atLeast("Staff") && !st.open) h += '<div class="mi-btns"><button type="button" class="btn btn--sm btn--primary" data-u-act="new">+ Usulkan material atau harga baru</button></div>';
    if (st.open) h += form();
    if (st.msg) h += '<p class="dc-msg" role="status">' + esc(st.msg) + "</p>";
    h += '<div class="dc-twrap"><table class="dc-table"><thead><tr><th>No</th><th>Tanggal</th><th>Oleh</th><th>Jenis</th><th>Item</th><th>Harga usulan</th><th>Alasan / sumber</th><th></th></tr></thead><tbody>';
    if (!pend.length) h += '<tr><td colspan="8" class="dc-empty">Tidak ada usulan yang menunggu.</td></tr>';
    pend.forEach(function (p) {
      var r = p.row || {}, can = S.canApprove(p);
      h += "<tr><td>" + esc(p.id) + "</td><td>" + esc(S.fmt.dateShort ? S.fmt.dateShort(String(p.at).slice(0, 10)) : String(p.at).slice(0, 10)) + "</td><td>" + esc(p.byName || p.by) + "</td><td>" + (p.kind === "baru" ? "Item baru" : "Harga baru") + " · " + esc(GN[p.group] || p.group) + "</td><td>" +
        (r.code ? esc(r.code) + " " : "") + esc(r.name || "") + ' <span class="muted small">(' + esc(r.unit || "") + ")</span></td><td>" + priceList(p) + "</td><td>" + esc([p.reason, r.src].filter(Boolean).join(" · ")) + '</td><td class="mi-ops">' +
        (can ? '<button type="button" class="btn btn--sm btn--primary" data-u-act="ok" data-id="' + esc(p.id) + '">Setujui</button> <button type="button" class="btn btn--sm" data-u-act="no" data-id="' + esc(p.id) + '">Tolak</button>'
             : '<span class="badge badge--warn">Menunggu persetujuan</span>') + "</td></tr>";
    });
    h += "</tbody></table></div>";
    if (done.length) {
      h += '<details class="dc-add"' + (st.hist ? " open" : "") + ' data-u="hist"><summary>Riwayat keputusan (' + done.length + ')</summary><div class="dc-twrap"><table class="dc-table"><thead><tr><th>No</th><th>Item</th><th>Harga</th><th>Status</th><th>Oleh</th><th>Catatan</th></tr></thead><tbody>' +
        done.map(function (p) {
          var r = p.row || {}, ok = p.status === "approved";
          return "<tr><td>" + esc(p.id) + "</td><td>" + esc(p.code || r.code || "") + " " + esc(r.name || "") + "</td><td>" + priceList(p) + '</td><td><span class="badge ' + (ok ? "badge--ok" : "badge--bad") + '">' + (ok ? "Disetujui" : "Ditolak") + "</span></td><td>" + esc(p.reviewedBy) + "</td><td>" + esc(p.note || "") + "</td></tr>";
        }).join("") + "</tbody></table></div></details>";
    }
    m.innerHTML = h + "</section>";
  }
  function val(n) { var x = el().querySelector('[data-u="' + n + '"]'); return x ? String(x.value || "").trim() : ""; }
  function send() {
    var prices = {}, bad = "";
    el().querySelectorAll("[data-p]").forEach(function (i) { var v = i.value.trim(); if (!v) return; var x = num(v); if (isNaN(x) || x <= 0) bad = "Harga " + cityName(i.getAttribute("data-p")) + " harus angka lebih dari 0."; else prices[i.getAttribute("data-p")] = x; });
    var base = st.row;
    if (st.kind === "ubah" && !base) {
      var code = val("code"); base = ((S.masterHarga() || {})[st.group] || []).filter(function (x) { return String(x.code).toLowerCase() === code.toLowerCase(); })[0];
      if (!base) { st.err = code ? "Kode " + code + " tidak ada di " + GN[st.group] + " master." : "Isi kode item."; return render(); }
    }
    var row = st.kind === "ubah" ? { code: base.code, name: base.name, unit: base.unit } : { name: val("name"), unit: val("unit"), cat: val("cat") };
    row.src = val("src");
    if (!row.name || !row.unit) bad = "Nama dan satuan wajib diisi.";
    else if (!Object.keys(prices).length && !bad) bad = "Isi harga minimal untuk satu kota.";
    if (bad) { st.err = bad; return render(); }
    st.busy = true; st.err = ""; render();
    S.proposeHarga({ kind: st.kind, group: st.group, row: row, prices: prices, reason: val("reason") }).then(function (r) {
      st = { open: false, kind: "baru", group: "bahan", row: null, kota: "DEFAULT", msg: "Usulan " + r.id + " terkirim. Menunggu persetujuan Team Leader, Head, atau CEO.", err: "", busy: false, hist: st.hist };
      toast("Usulan terkirim.", "ok"); render();
    }, function (er) { st.busy = false; st.err = (er && er.message) || "Gagal mengirim usulan."; render(); });
  }
  function review(id, ok) {
    var ask = window.DAUI && DAUI.prompt ? Promise.resolve(DAUI.prompt(ok ? "Catatan persetujuan (opsional)" : "Alasan penolakan", { title: ok ? "Setujui usulan " + id : "Tolak usulan " + id, okLabel: ok ? "Setujui" : "Tolak", required: !ok }))
      : window.DAUI && DAUI.confirm ? Promise.resolve(DAUI.confirm((ok ? "Setujui" : "Tolak") + " usulan " + id + "?", { title: "Usulan harga", okLabel: ok ? "Setujui" : "Tolak" })).then(function (y) { return y ? "" : null; }) : Promise.resolve("");
    ask.then(function (note) {
      if (note === null || note === false || note === undefined) return;
      st.msg = "Memproses…"; render();
      S.reviewProposal(id, ok, typeof note === "string" ? note : "").then(function (r) {
        st.msg = ok ? "Usulan " + id + " disetujui" + (r.code ? "; kode " + r.code + " masuk master." : ".") : "Usulan " + id + " ditolak.";
        toast(st.msg, "ok"); render();
      }, function (er) { st.msg = (er && er.message) || "Gagal memproses usulan."; render(); });
    });
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-u-act]"); if (!b || !el() || !el().contains(b)) return; var a = b.getAttribute("data-u-act");
    if (a === "new") { st.open = true; st.kind = "baru"; st.row = null; st.err = ""; st.msg = ""; render(); }
    else if (a === "close") { st.open = false; st.err = ""; render(); }
    else if (a === "send") send();
    else if (a === "ok" || a === "no") review(b.getAttribute("data-id"), a === "ok");
  });
  document.addEventListener("change", function (e) {
    var t = e.target, u = t.getAttribute("data-u");
    if (!el() || !el().contains(t)) return;
    if (u === "kind") { st.kind = t.value; st.row = null; st.err = ""; render(); }
    else if (u === "group") { st.group = t.value; render(); }
  });
  document.addEventListener("toggle", function (e) { if (e.target.getAttribute && e.target.getAttribute("data-u") === "hist") st.hist = e.target.open; }, true);
  document.addEventListener("da:propose", function (e) {
    var d = e.detail || {}; st.open = true; st.kind = d.kind || "ubah"; st.group = d.group || "bahan"; st.row = d.row || null; st.kota = d.kota || "DEFAULT"; st.err = ""; st.msg = "";
    render(); var m = el(); if (m) m.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  S.on && S.on("proposals", render);
  function start() { setTimeout(function () { render(); if (location.hash === "#usulan") { var m = el(); if (m) m.scrollIntoView({ block: "start" }); } }, 0); }
  if (S.ready) S.ready().then(start, start); else start();
})();
