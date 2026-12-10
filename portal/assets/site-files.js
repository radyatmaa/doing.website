/* do/ing architecture — D10 › Company profile (PDF): unggah, ganti, hapus.
   Server: portal/api/site-files.php (cek %PDF-, maks. 20 MB, CSRF, audit). Hanya Head/CEO.
   Setelah PDF diunggah, browser ini mengubah tiap halaman PDF menjadi JPEG (pdf.js, disimpan lokal di
   assets/vendor/pdfjs, dimuat hanya saat dibutuhkan) lalu mengirimnya satu per satu. Flipbook di halaman
   Profil perusahaan memakai gambar-gambar ini, jadi pengunjung tidak perlu mengunduh PDF utuh. */
(function () {
  "use strict";
  var root = document.getElementById("sf-root");
  if (!root) return;
  var MAX = 20 * 1024 * 1024;
  var $ = function (id) { return document.getElementById(id); };
  function base() { return document.body.getAttribute("data-base") || "./"; }
  function csrf() { return window.DAPortal && DAPortal.csrf ? DAPortal.csrf() : ""; }
  function isHead() {
    try { if (window.DAStore && DAStore.atLeast) return !!DAStore.atLeast("Head"); } catch (e) {}
    return false;
  }
  function size(n) { return n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB"; }
  function date(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return "";
    try { return d.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" }); } catch (e) { return String(iso).slice(0, 10); }
  }
  function msg(text, ok) {
    var m = $("sf-msg"); if (!m) return;
    m.textContent = text || ""; m.hidden = !text;
    m.className = "form-msg" + (text ? (ok ? " form-msg--ok" : " form-msg--err") : "");
  }
  var PAGE_W = 1000, MAX_PAGES = 300, current = null, busy = false;
  function render(info) {
    current = info || null;
    var box = $("sf-current");
    box.textContent = "";
    var rm = $("sf-del"), pick = $("sf-pick"), rb = $("sf-rebuild"), pg = $("sf-pages");
    if (!info) {
      box.textContent = "Belum ada berkas unggahan. Situs memakai company profile bawaan (48 halaman, Desember 2026) sampai PDF baru diunggah.";
      rm.hidden = true; pick.textContent = "Pilih PDF…";
      if (rb) rb.hidden = true;
      if (pg) pg.textContent = "Flipbook memakai company profile bawaan.";
      return;
    }
    if (rb) rb.hidden = !isHead();
    if (pg) pg.textContent = info.pages && info.pages.count
      ? "Flipbook: " + info.pages.count + " halaman siap tampil di situs."
      : "Flipbook: gambar halaman belum dibuat. Tekan \u201cBuat ulang halaman flipbook\u201d.";
    var a = document.createElement("a");
    a.href = base() + "../" + info.url + "?v=" + encodeURIComponent(String(info.updated || "").replace(/\D/g, ""));
    a.target = "_blank"; a.rel = "noopener"; a.textContent = info.name || "company-profile.pdf";
    box.appendChild(a);
    box.appendChild(document.createTextNode(" · " + size(info.size || 0) + " · diunggah " + date(info.updated) + (info.by ? " oleh " + info.by : "")));
    rm.hidden = !isHead(); pick.textContent = "Ganti PDF…";
  }
  function call(fd) {
    var tok = csrf();
    fd.append("csrf", tok);
    return fetch(base() + "api/site-files.php", {
      method: "POST",
      credentials: "same-origin",
      headers: { "X-CSRF-Token": tok, "Accept": "application/json" },
      body: fd
    })
      .then(function (r) { return r.json().catch(function () { throw new Error("Server tidak menjawab (HTTP " + r.status + ")."); }); })
      .then(function (d) { if (!d || !d.ok) throw new Error((d && d.message) || "Gagal."); return d; });
  }
  /* ---- PDF → gambar halaman (JPEG) untuk flipbook publik ---- */
  var pdfjsP = null;
  function pdfjs() {
    if (!pdfjsP) {
      var url = new URL(base() + "assets/vendor/pdfjs/pdf.min.js", location.href).href;
      pdfjsP = import(url).then(function (lib) {
        lib.GlobalWorkerOptions.workerSrc = new URL(base() + "assets/vendor/pdfjs/pdf.worker.min.js", location.href).href;
        return lib;
      });
      pdfjsP.catch(function () { pdfjsP = null; });
    }
    return pdfjsP;
  }
  function toJpeg(canvas) {
    return new Promise(function (res, rej) {
      canvas.toBlob(function (b) { if (b) res(b); else rej(new Error("Browser gagal membuat gambar halaman.")); }, "image/jpeg", 0.82);
    });
  }
  function buildPages(buf) {
    if (busy) return Promise.reject(new Error("Pembuatan halaman sedang berjalan."));
    busy = true;
    var w = 0, h = 0, total = 0, doc = null;
    msg("Menyiapkan pembuat halaman flipbook…", true);
    return pdfjs().then(function (lib) {
      return lib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise;
    }).then(function (d) {
      doc = d; total = Math.min(d.numPages, MAX_PAGES);
      var chain = Promise.resolve();
      for (var i = 1; i <= total; i++) chain = chain.then(one.bind(null, i));
      return chain;
    }).then(function () {
      var fd = new FormData(); fd.append("action", "pages_done");
      fd.append("count", String(total)); fd.append("w", String(w)); fd.append("h", String(h));
      return call(fd);
    }).then(function (d) {
      busy = false; if (doc) doc.destroy();
      return d;
    }, function (e) {
      busy = false; if (doc) doc.destroy();
      throw e;
    });
    function one(n) {
      msg("Membuat halaman flipbook " + n + " dari " + total + "… Jangan tutup halaman ini.", true);
      return doc.getPage(n).then(function (p) {
        var vp0 = p.getViewport({ scale: 1 });
        var vp = p.getViewport({ scale: PAGE_W / vp0.width });
        var c = document.createElement("canvas");
        c.width = Math.round(vp.width); c.height = Math.round(vp.height);
        if (n === 1) { w = c.width; h = c.height; }
        var ctx = c.getContext("2d");
        ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
        return p.render({ canvasContext: ctx, viewport: vp }).promise
          .then(function () { p.cleanup(); return toJpeg(c); })
          .then(function (blob) {
            c.width = c.height = 0;
            var fd = new FormData(); fd.append("action", "page"); fd.append("n", String(n));
            fd.append("file", blob, "p-" + n + ".jpg");
            return call(fd);
          });
      });
    }
  }
  function pagesFromFile(f) {
    return f.arrayBuffer().then(buildPages).then(function (d) {
      render(d.companyProfile);
      msg("Selesai. Flipbook di halaman Profil perusahaan memakai " + ((d.companyProfile && d.companyProfile.pages && d.companyProfile.pages.count) || "") + " halaman PDF ini.", true);
    });
  }
  function pagesFromServer() {
    if (!current) return;
    msg("Mengambil PDF dari server…", true);
    fetch(base() + "../" + current.url + "?v=" + Date.now(), { credentials: "same-origin", cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("PDF tidak dapat diambil dari server."); return r.blob(); })
      .then(pagesFromFile)
      .catch(function (e) { msg("Halaman flipbook gagal dibuat: " + e.message, false); });
  }

  function load() {
    fetch(base() + "api/site-files.php?_=" + Date.now(), { credentials: "same-origin", cache: "no-store", headers: { "Accept": "application/json" } })
      .then(function (r) { return r.json(); })
      .then(function (d) { if (d && d.ok) render(d.companyProfile); else $("sf-current").textContent = (d && d.message) || "Tidak dapat memuat."; })
      .catch(function () { $("sf-current").textContent = "Server tidak tersedia. Unggah hanya bisa dilakukan di hosting dengan PHP."; });
  }

  var inited = false;
  function boot() {
    if (inited) return;
    inited = true;
    var head = isHead();
    $("sf-denied").hidden = head; $("sf-app").hidden = !head;
    if (!head) return;
    var input = $("sf-file");
    $("sf-pick").addEventListener("click", function () { input.value = ""; input.click(); });
    input.addEventListener("change", function () {
      var f = input.files && input.files[0];
      if (!f) return;
      if (!/\.pdf$/i.test(f.name)) { msg("Hanya berkas PDF.", false); return; }
      if (f.size > MAX) { msg("Ukuran berkas " + size(f.size) + " melebihi 20 MB.", false); return; }
      msg("Mengunggah…", true);
      var fd = new FormData(); fd.append("action", "upload"); fd.append("file", f);
      call(fd).then(function (d) {
        render(d.companyProfile);
        msg("PDF tersimpan. Tombol unduh di situs sudah memakai PDF ini.", true);
        return pagesFromFile(f).catch(function (e) {
          msg("PDF tersimpan, tetapi halaman flipbook gagal dibuat: " + e.message + " Coba \u201cBuat ulang halaman flipbook\u201d.", false);
        });
      }).catch(function (e) { msg(e.message, false); });
    });
    var rbtn = $("sf-rebuild");
    if (rbtn) rbtn.addEventListener("click", pagesFromServer);
    $("sf-del").addEventListener("click", function () {
      var go = function () {
        var fd = new FormData(); fd.append("action", "delete");
        call(fd).then(function () { render(null); msg("Company profile dihapus.", true); }).catch(function (e) { msg(e.message, false); });
      };
      if (window.DAUI && DAUI.confirm) {
        var p = DAUI.confirm("PDF unggahan dihapus. Situs kembali memakai company profile bawaan.", { title: "Hapus company profile?", okLabel: "Hapus", danger: true });
        if (p && p.then) p.then(function (ok) { if (ok) go(); }); else if (p) go();
      } else if (window.confirm("Hapus company profile PDF dari situs?")) go();
    });
    load();
  }

  if (window.DAStore && typeof DAStore.ready === "function") {
    DAStore.ready().then(boot, boot);
  } else {
    boot();
  }
})();
