/* Daftar & tambah proyek (portal/proyek/). Tambah/ubah: CEO & Head. Hapus: CEO. */
(function () {
  "use strict";
  var S = window.DAStore, F = S.fmt, esc = F.esc;
  function $(q, r) { return (r || document).querySelector(q); }

  /* Registri klien (clients.php, Team Leader+): sumber kebenaran tautan klien-proyek = projects_json di registri.
     Dipakai kolom "Klien (registri)" dan pemilih klien di form proyek. Galat/403 diabaikan. */
  var KL = { ok: false, items: [], byProj: {}, asked: false };
  function klCell(code) {
    var n = KL.byProj[code] || [];
    return n.length ? n.map(function (c) { return '<a href="' + esc(S.base() + "perusahaan/klien/#" + encodeURIComponent(c.id)) + '">' + esc(c.nama) + "</a>"; }).join(", ") : '<span class="muted">—</span>';
  }
  function csrf() { try { return sessionStorage.getItem("da_csrf") || ""; } catch (e) { return ""; } }
  function klLink(clientId, code, linked) {
    var tok = csrf();
    return fetch(S.apiUrl("clients.php"), { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", "X-CSRF-Token": tok },
      body: JSON.stringify({ action: "link", csrf: tok, clientId: clientId, project: code, linked: !!linked }) })
      .then(function (r) { return r.json().catch(function () { return { ok: false, message: "Respons server tidak valid." }; }).then(function (j) { if (!r.ok || j.ok === false) throw new Error(j.message || "Gagal menautkan klien."); return j; }); });
  }
  function fillKreg() {
    var sel = $("#pj-kreg"); if (!sel) return;
    var code = sel.getAttribute("data-code"), q = ($("#pj-kq") || {}).value || "", keep = sel.value || sel.getAttribute("data-pre") || "";
    q = q.trim().toLowerCase();
    var linked = code ? (KL.byProj[code] || []).map(function (c) { return c.id; }) : [];
    if (!keep && linked.length) { keep = linked[0]; if (!sel.hasAttribute("data-init")) sel.setAttribute("data-init", keep); }
    var opts = KL.items.filter(function (c) { return c.id === keep || !q || (c.nama + " " + c.perusahaan + " " + c.hp).toLowerCase().indexOf(q) >= 0; });
    sel.innerHTML = '<option value="">' + (KL.ok ? "— pilih klien terdaftar —" : "Memuat registri…") + "</option>" +
      opts.map(function (c) { return '<option value="' + esc(c.id) + '"' + (c.id === keep ? " selected" : "") + ">" + esc(c.nama + (c.perusahaan ? " · " + c.perusahaan : "")) + "</option>"; }).join("");
  }
  function loadKl() {
    if (KL.asked || !S.atLeast("Team Leader")) return; KL.asked = true;
    fetch(S.apiUrl("clients.php?action=list&_=" + Date.now()), { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (!j || !j.ok) return;
      KL.items = j.items || [];
      KL.items.forEach(function (c) { (c.projects || []).forEach(function (code) { (KL.byProj[code] = KL.byProj[code] || []).push({ id: c.id, nama: c.nama }); }); });
      KL.ok = true;
      if ($("#pj-form")) fillKreg(); else render();
    }).catch(function () {});
  }
  function reloadKl() { KL.asked = false; KL.ok = false; KL.items = []; KL.byProj = {}; loadKl(); }

  function render() {
    loadKl();
    var root = $("#proyek-app"); if (!root) return;
    var s = S.session(), canEdit = S.atLeast("Head"), cur = S.current();
    var list = S.projects.list();
    var h = '<div class="fx-listhead"><div><h2>Daftar proyek</h2><p class="muted small">Proyek aktif menentukan data dan laporan di semua deck.</p></div>' +
      (canEdit ? '<div class="fx-tools"><button class="btn btn--primary" type="button" data-pj="new">+ Tambah proyek</button></div>' : "") + "</div>";
    h += '<div class="table-wrap"><table class="table"><thead><tr><th>Kode</th><th>Nama · klien</th>' + (KL.ok ? "<th>Klien (registri)</th>" : "") + '<th>Lokasi</th><th>Tipe · lingkup</th><th>Tahap</th><th>Mulai · durasi</th><th class="num">Nilai kontrak</th><th>Data</th><th><span class="sr-only">Aksi</span></th></tr></thead><tbody>';
    list.forEach(function (p) {
      h += "<tr" + (p.status === "arsip" ? ' class="muted"' : "") + "><td><strong>" + esc(p.code) + "</strong>" + (p.code === cur ? ' <span class="badge badge--ok">Aktif</span>' : "") + (p.status === "arsip" ? ' <span class="badge badge--neutral">Arsip</span>' : "") + "</td>" +
        "<td>" + esc(p.name) + '<br><span class="muted small">' + esc(p.client || "—") + "</span></td>" + (KL.ok ? "<td>" + klCell(p.code) + "</td>" : "") + "<td>" + esc(p.location || "—") + "</td>" +
        "<td>" + esc(p.type || "") + '<br><span class="muted small">' + esc(p.scope || "") + "</span></td><td>" + esc(p.stage || "") + "</td>" +
        "<td>" + esc(F.date(p.start)) + '<br><span class="muted small">' + esc(p.weeks || "") + ' minggu</span></td><td class="num">' + esc(F.rp(p.value)) + "</td>" +
        "<td>" + (p.dataFile ? '<span class="badge badge--info">BoQ Excel</span>' : '<span class="badge badge--neutral">Isi di web</span>') + "</td>" +
        '<td class="fx-rowbtns">' + (p.code !== cur ? '<button class="btn btn--sm" type="button" data-pj="use" data-code="' + esc(p.code) + '">Jadikan aktif</button>' : "") +
        (canEdit ? '<button class="btn btn--sm" type="button" data-pj="edit" data-code="' + esc(p.code) + '">Sunting</button>' : "") +
        (s.tier === "CEO" ? '<button class="btn btn--sm btn--danger" type="button" data-pj="del" data-code="' + esc(p.code) + '">Hapus</button>' : "") + "</td></tr>";
    });
    if (!list.length) {
      h += '<tr><td colspan="' + (KL.ok ? 10 : 9) + '" class="muted">Belum ada proyek. ' + (canEdit ? 'Klik “+ Tambah proyek” untuk membuat proyek baru.' : "") + "</td></tr>";
    }
    h += "</tbody></table></div>";
    if (!canEdit) h += '<p class="muted small">Hanya CEO dan Head yang bisa menambah atau mengubah proyek.</p>';
    h += '<div id="pj-form-host"></div>';
    root.innerHTML = h;
    var m = location.hash.match(/^#(new|edit=(.+))$/);
    if (m && canEdit) form(m[1] === "new" ? null : S.projects.get(decodeURIComponent(m[2])));
  }

  function opt(list, v) { return list.map(function (x) { return "<option" + (x === v ? " selected" : "") + ">" + esc(x) + "</option>"; }).join(""); }
  function form(p) {
    var host = $("#pj-form-host"), isNew = !p;
    p = p || { start: S.today(), weeks: 12, stage: "Prospek", type: S.TYPES[0], scope: S.SCOPES[0], status: "aktif" };
    host.innerHTML = '<form class="fx fx-form" id="pj-form" novalidate><h2>' + (isNew ? "Tambah proyek baru" : "Sunting " + esc(p.code)) + '</h2><div class="fx-grid">' +
      fld("name", "Nama proyek", '<input id="pj-name" name="name" required value="' + esc(p.name || "") + '" placeholder="mis. Rumah Tinggal Cipete">', true) +
      fld("short", "Kode singkat (maks 8 huruf)", '<input id="pj-short" name="short" required maxlength="8" value="' + esc(p.short || "") + '" placeholder="mis. CIPETE"' + (isNew ? "" : " disabled") + ">") +
      fld("code", "Kode proyek", '<input id="pj-code" name="code" value="' + esc(p.code || "") + '"' + (isNew ? "" : " disabled") + ' placeholder="otomatis: DA-KODE-TTNN">', false, "Format DA-{kode}-{tahun 2 digit}{urutan}. Kosongkan untuk otomatis.") +
      fld("client", "Klien / pemberi tugas", '<input id="pj-client" name="client" value="' + esc(p.client || "") + '">') +
      (S.atLeast("Team Leader") ? '<div class="fx-field fx-full"><label for="pj-kq">Klien terdaftar (registri)</label><div class="btn-row"><input id="pj-kq" type="search" placeholder="Cari nama klien…" aria-label="Cari klien terdaftar" autocomplete="off" style="flex:1 1 160px"><select id="pj-kreg" name="kreg" data-code="' + esc(isNew ? "" : p.code) + '" style="flex:2 1 220px"><option value="">Memuat registri…</option></select></div><p class="fx-help">Menautkan klien ke proyek ini dan mengisi kolom klien di atas. <a href="' + esc(S.base() + "perusahaan/klien/#new") + '">Tambah klien baru</a> lewat registri, lalu kembali ke sini.</p></div>' : "") +
      fld("location", "Lokasi", '<input id="pj-location" name="location" value="' + esc(p.location || "") + '" placeholder="Kota, Provinsi">') +
      fld("lat", "Latitude", '<input id="pj-lat" name="lat" type="number" step="any" min="-90" max="90" value="' + esc(p.lat == null ? "" : p.lat) + '" placeholder="mis. -6.9277">', false, "Untuk jam dan cuaca di bilah atas.") +
      fld("lon", "Longitude", '<input id="pj-lon" name="lon" type="number" step="any" min="-180" max="180" value="' + esc(p.lon == null ? "" : p.lon) + '" placeholder="mis. 106.93">') +
      '<div class="fx-field fx-full"><button class="btn btn--sm" type="button" id="pj-geo">Cari dari nama lokasi</button> <span class="muted small" id="pj-geo-msg" role="status"></span><ul class="pj-geo-list" id="pj-geo-list" style="list-style:none;margin:6px 0 0;padding:0"></ul></div>' +
      fld("type", "Tipe", '<select id="pj-type" name="type">' + opt(S.TYPES, p.type) + "</select>") +
      fld("scope", "Lingkup layanan", '<select id="pj-scope" name="scope">' + opt(S.SCOPES, p.scope) + "</select>") +
      fld("work", "Lingkup pekerjaan", '<input id="pj-work" name="work" value="' + esc(p.work || "") + '" placeholder="mis. Struktur, Arsitektur, MEP, Interior">') +
      fld("area", "Luas bangunan (m²)", '<input id="pj-area" name="area" type="number" step="any" min="0" value="' + esc(p.area || "") + '">') +
      fld("start", "Tanggal mulai", '<input id="pj-start" name="start" type="date" required value="' + esc(p.start || "") + '">') +
      fld("weeks", "Durasi (minggu)", '<input id="pj-weeks" name="weeks" type="number" min="1" max="260" required value="' + esc(p.weeks || "") + '">') +
      fld("value", "Nilai kontrak (Rp)", '<input id="pj-value" name="value" type="number" min="0" step="1000" value="' + esc(p.value || "") + '">', false, "Boleh kosong; nanti diisi dari RAB/Kontrak.") +
      fld("stage", "Tahap", '<select id="pj-stage" name="stage">' + opt(S.STAGES, p.stage) + "</select>") +
      (isNew ? "" : fld("status", "Status", '<select id="pj-status" name="status">' + opt(["aktif", "arsip"], p.status || "aktif") + "</select>")) +
      '</div><p class="form-msg" id="pj-msg" hidden></p><div class="fx-actions"><button class="btn btn--primary" type="submit">' + (isNew ? "Simpan & jadikan aktif" : "Simpan perubahan") + '</button><button class="btn" type="button" data-pj="cancel">Batal</button></div></form>';
    var f = $("#pj-form");
    if ($("#pj-kreg")) {
      fillKreg();
      $("#pj-kq").addEventListener("input", fillKreg);
      $("#pj-kreg").addEventListener("change", function () {
        var c = KL.items.filter(function (x) { return x.id === this.value; }, this)[0], ci = $("#pj-client");
        if (c && ci) ci.value = c.nama;
      });
    }
    var sh = $("#pj-short"), cd = $("#pj-code"), st = $("#pj-start");
    function sug() { if (isNew && !cd.dataset.touched) cd.placeholder = S.projects.suggestCode(sh.value || "KODE", st.value); }
    if (isNew) { sh.addEventListener("input", sug); st.addEventListener("input", sug); cd.addEventListener("input", function () { cd.dataset.touched = "1"; }); sug(); }
    $("#pj-geo").addEventListener("click", function () {
      var gm = $("#pj-geo-msg"), gl = $("#pj-geo-list"), nm = $("#pj-location").value.trim();
      gl.innerHTML = "";
      if (!nm) { gm.textContent = "Isi kolom Lokasi dulu."; return; }
      gm.textContent = "Mencari…";
      var q = nm.split(",")[0].trim();
      fetch("https://geocoding-api.open-meteo.com/v1/search?name=" + encodeURIComponent(q) + "&count=5&language=id&countryCode=ID")
        .then(function (r) { if (!r.ok) throw new Error("x"); return r.json(); })
        .then(function (j) {
          var rs = j.results || [];
          if (!rs.length) { gm.textContent = "Lokasi tidak ditemukan. Isi koordinat manual."; return; }
          gm.textContent = "Pilih salah satu hasil:";
          rs.forEach(function (r) {
            var li = document.createElement("li"), b = document.createElement("button");
            b.type = "button"; b.className = "btn btn--sm"; b.style.margin = "0 0 4px";
            b.textContent = [r.name, r.admin2, r.admin1].filter(Boolean).join(", ") + " (" + (+r.latitude).toFixed(4) + ", " + (+r.longitude).toFixed(4) + ")";
            b.addEventListener("click", function () {
              $("#pj-lat").value = r.latitude; $("#pj-lon").value = r.longitude;
              gl.innerHTML = ""; gm.textContent = "Koordinat terisi: " + r.name + ".";
            });
            li.appendChild(b); gl.appendChild(li);
          });
        })
        .catch(function () { gm.textContent = "Pencarian gagal (offline?). Isi koordinat manual."; });
    });
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var d = {}; Array.prototype.forEach.call(f.elements, function (el) { if (el.name && !el.disabled) d[el.name] = el.type === "number" ? (el.value === "" ? "" : +el.value) : el.value.trim(); });
      ["lat", "lon"].forEach(function (k) { if (d[k] === "" || d[k] == null || !isFinite(d[k])) delete d[k]; });
      var msg = $("#pj-msg"), kreg = $("#pj-kreg"), kid = (kreg || {}).value || "", kc = KL.items.filter(function (x) { return x.id === kid; })[0];
      var kinit = kreg ? (kreg.getAttribute("data-init") || "") : "", kchanged = !!kreg && kid !== kinit;
      if (!kchanged) kc = null;   // registri tidak diubah: biarkan kolom klien (teks bebas) & tautan apa adanya
      var prevLinked = (!isNew && kc && kinit) ? KL.items.filter(function (x) { return x.id === kinit; })[0] : null;
      delete d.kreg;
      function bad(err) { msg.hidden = false; msg.className = "form-msg form-msg--bad"; msg.textContent = err.message; }
      try {
        if (!d.name || (isNew && !d.short) || !d.start || !d.weeks) throw new Error("Lengkapi nama, kode singkat, tanggal mulai, dan durasi.");
        if (kc) d.client = kc.nama;   // nama tampil di daftar & dokumen; relasi aslinya di registri
        var code2;
        if (isNew) {
          if (!d.code) delete d.code; else d.code = d.code.toUpperCase();
          var np = S.projects.create(d);
          S.setCurrent(np.code); code2 = np.code;
        } else {
          S.projects.update(p.code, d); code2 = p.code;
        }
        var after = kc ? klLink(kc.id, code2, true).catch(function (err) { DAUI.alert("Proyek tersimpan, tetapi klien belum tertaut: " + err.message); }) : Promise.resolve();
        if (kc && prevLinked) {
          after = after.then(function () {
            return DAUI.confirm("Lepas tautan klien sebelumnya (" + prevLinked.nama + ") dari proyek ini?", { title: "Klien diganti", okLabel: "Lepas tautan" }).then(function (ok) {
              if (ok) return klLink(prevLinked.id, code2, false).catch(function (err) { DAUI.alert("Tautan klien lama belum terlepas: " + err.message); });
            });
          });
        }
        after.then(function () {
          if (isNew) {
            var canD3 = true;
            try { if (window.DAPortal && DAPortal.allowedDecks) canD3 = DAPortal.allowedDecks(S.session()).indexOf("D3") >= 0; } catch (e) {}
            location.href = S.base() + (canD3 ? "perencanaan/?baru=1" : "proyek/dashboard/");
            return;
          }
          msg.hidden = false; msg.className = "form-msg form-msg--ok"; msg.textContent = "Tersimpan.";
          location.hash = ""; if (kc) reloadKl(); render();
        });
      } catch (err) { bad(err); }
    });
    host.scrollIntoView({ block: "start" });
    $("#pj-name").focus();
  }
  function fld(k, label, input, full, help) {
    return '<div class="fx-field' + (full ? " fx-full" : "") + '"><label for="pj-' + k + '">' + label + "</label>" + input + (help ? '<p class="fx-help">' + help + "</p>" : "") + "</div>";
  }

  document.addEventListener("click", async function (e) {
    var b = e.target.closest("[data-pj]"); if (!b) return;
    var a = b.getAttribute("data-pj"), code = b.getAttribute("data-code");
    try {
      if (a === "new") { location.hash = "new"; render(); }
      else if (a === "edit") { location.hash = "edit=" + encodeURIComponent(code); render(); }
      else if (a === "cancel") { location.hash = ""; render(); }
      else if (a === "use") { S.setCurrent(code); S.audit("Ganti proyek aktif", code); location.reload(); }
      else if (a === "del") {
        var isLast = S.projects.list().length <= 1;
        var msgDel = "Hapus proyek " + code + " beserta seluruh data RAB, jadwal, dan dokumennya? Tindakan ini tidak dapat dibatalkan." +
          (isLast ? " Ini adalah satu-satunya proyek yang tersisa — setelah dihapus, daftar proyek akan kosong hingga Anda menambahkan proyek baru." : "");
        var ok = window.DAUI && DAUI.confirm ? await DAUI.confirm(msgDel, { title: "Hapus proyek", okLabel: "Hapus permanen", danger: true }) : false;
        if (!ok) return;
        S.projects.remove(code);
        var done = function () { location.reload(); };
        if (S.flushPending) Promise.race([S.flushPending(), new Promise(function (r) { setTimeout(r, 2500); })]).then(done, done);
        else done();
      }
    } catch (err) {
      if (window.DAUI && DAUI.alert) DAUI.alert(err.message);
    }
  });
  document.addEventListener("DOMContentLoaded", render);
})();
