/* Panel "Cadangan & enkripsi" (hanya CEO). Dipasang di <section data-sec-backup> pada halaman Akses (D11).
   API: api/backup.php (status, unduh, cadangkan sekarang). Bila bukan CEO, server menolak (403) dan panel tetap tersembunyi. */
(function () {
  "use strict";
  var root = document.querySelector("[data-sec-backup]");
  if (!root) return;
  root.hidden = true;

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function apiUrl(ep) {
    if (window.DAStore && typeof window.DAStore.apiUrl === "function") return window.DAStore.apiUrl(ep);
    return "/portal/api/" + ep;
  }
  function csrf() {
    if (window.DAPortal && typeof window.DAPortal.csrf === "function") { var t = window.DAPortal.csrf(); if (t) return t; }
    try { return sessionStorage.getItem("da_csrf") || ""; } catch (e) { return ""; }
  }
  function call(ep, body) {
    var tok = csrf();
    var opt = body
      ? { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", "X-CSRF-Token": tok }, body: JSON.stringify(Object.assign({ csrf: tok }, body)) }
      : { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } };
    var target = body ? ep : (ep + (ep.indexOf("?") >= 0 ? "&" : "?") + "_=" + Date.now());
    return fetch(apiUrl(target), opt).then(function (r) {
      return r.json().catch(function () { return { ok: false, message: "Respons server tidak valid (" + r.status + ")." }; }).then(function (j) { j._status = r.status; return j; });
    });
  }
  function fmtTime(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "—";
    try {
      return new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).format(d).replace(/\./g, ".") + " WIB";
    } catch (e) { return d.toISOString().slice(0, 16).replace("T", " ") + " UTC"; }
  }
  function fmtSize(n) {
    n = Number(n) || 0;
    if (n >= 1048576) return (n / 1048576).toFixed(1).replace(".", ",") + " MB";
    return Math.max(1, Math.round(n / 1024)) + " KB";
  }
  function toast(msg, kind) {
    if (window.DAUI && typeof window.DAUI.toast === "function") window.DAUI.toast(msg, kind || "info");
  }
  var ICON_WARN = '<svg class="sb-ico" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M12 3 2 21h20L12 3z"/><path d="M12 10v5M12 18v.01"/></svg>';
  var ICON_KEY = '<svg class="sb-ico" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3M14 9l2 2"/></svg>';

  var ST = { s: null, busy: false, msg: "", err: "" };

  function warnings(s) {
    var w = [];
    if (s.lastError) w.push("Cadangan terakhir gagal: " + s.lastError);
    if (s.keyMismatch) w.push("KRITIS: Kunci enkripsi (da.key) saat ini TIDAK COCOK dengan basis data! Segera pulihkan file da.key cadangan ke .doing-secrets/da.key agar 2FA dan data terenkripsi kembali terbaca.");
    if (!s.keyOutsideWebroot) w.push("Kunci enkripsi (da.key) masih di dalam folder web. Pindahkan ke folder .doing-secrets di luar public_html, lalu muat ulang halaman ini.");
    if (s.dataPersistent === false) w.push("Data portal masih di dalam folder web (portal/api/data). Buat folder doing-data di samping public_html agar data tidak hilang saat deploy ulang.");
    if (s.hoursSince == null) w.push("Belum ada cadangan. Tekan “Cadangkan sekarang”.");
    else if (s.hoursSince > 26) w.push("Belum ada cadangan dalam 26 jam terakhir.");
    return w;
  }

  function render() {
    var s = ST.s;
    if (!s) return;
    var w = warnings(s);
    var h = '<div class="panel sb">' +
      '<div class="panel__head"><h2>Cadangan &amp; enkripsi</h2>' +
      '<button type="button" class="btn btn--primary" data-sb="run"' + (ST.busy ? " disabled" : "") + ">" + (ST.busy ? "Mencadangkan…" : "Cadangkan sekarang") + "</button></div>";
    h += '<p class="muted small sb-status" role="status" aria-live="polite">' + esc(ST.msg) + "</p>";
    h += '<p class="sb-key">' + ICON_KEY + '<span><strong>Simpan salinan kunci da.key di tempat aman</strong> — tanpa kunci, cadangan tidak bisa dibuka.</span></p>';
    w.forEach(function (t) { h += '<p class="sb-warn" role="alert">' + ICON_WARN + "<span>" + esc(t) + "</span></p>"; });
    h += '<dl class="sb-dl">' +
      "<div><dt>Cadangan terakhir</dt><dd>" + (s.last ? esc(fmtTime(s.last.time)) + ' <span class="muted small">· ' + esc(fmtSize(s.last.size)) + "</span>" : '<span class="muted">Belum ada</span>') + "</dd></div>" +
      "<div><dt>Jadwal berikutnya</dt><dd>" + esc(fmtTime(s.nextRun)) + ' <span class="muted small">· setiap hari 23.59 WIB</span></dd></div>' +
      "<div><dt>Penyimpanan</dt><dd>" + esc(s.locationName) + "</dd></div>" +
      "<div><dt>Penjadwal</dt><dd>" + (s.cronSeen
        ? '<span class="badge badge--ok">Cron aktif</span> <span class="muted small">terakhir ' + esc(fmtTime(s.lastCli)) + "</span>"
        : '<span class="badge badge--warn">Cron belum terdeteksi</span> <span class="muted small">cadangan berjalan otomatis saat portal dibuka setelah 23.59</span>') + "</dd></div>" +
      (s.dataPersistent == null ? "" : "<div><dt>Data portal</dt><dd>" + (s.dataPersistent ? '<span class="badge badge--ok">Di luar folder web</span> <span class="muted small">aman saat deploy ulang</span>' : '<span class="badge badge--bad">Di dalam folder web</span> <span class="muted small">bisa hilang saat deploy ulang</span>') + "</dd></div>") +
      "<div><dt>Kunci</dt><dd>" + (s.keyMismatch
        ? '<span class="badge badge--bad">Tidak cocok dengan DB</span>'
        : (s.keyOutsideWebroot ? '<span class="badge badge--ok">Di luar folder web</span>' : '<span class="badge badge--bad">Di dalam folder web</span>')) +
        (s.keyFingerprint ? ' <span class="muted small">· ID ' + esc(s.keyFingerprint) + '</span>' : '') + "</dd></div>" +
      "</dl>";
    h += '<p class="muted small">Cadangan disimpan ' + esc(s.keepDays) + " hari, lalu dihapus otomatis. Berkas .dab terenkripsi (basis data, unggahan, data situs).</p>";
    if (s.items && s.items.length) {
      h += '<h3 class="sb-h3">Cadangan terbaru (' + esc(s.count) + ")</h3><ul class=\"list sb-list\">";
      s.items.forEach(function (b) {
        h += "<li><span><strong>" + esc(fmtTime(b.time)) + '</strong> <span class="muted small">· ' + esc(fmtSize(b.size)) + "</span></span>" +
          '<a class="btn btn--sm" href="' + esc(apiUrl("backup.php?action=download&file=" + encodeURIComponent(b.file))) + '" download>Unduh</a></li>';
      });
      h += "</ul>";
    }
    h += "</div>";
    root.innerHTML = h;
    root.hidden = false;
  }

  function load() {
    return call("backup.php").then(function (j) {
      if (j.ok) { ST.s = j; render(); }
      else { root.hidden = true; }   // bukan CEO / belum masuk: panel tidak ditampilkan
    }).catch(function () { root.hidden = true; });
  }

  root.addEventListener("click", function (e) {
    var b = e.target.closest ? e.target.closest("[data-sb='run']") : null;
    if (!b || ST.busy) return;
    ST.busy = true; ST.msg = "Membuat cadangan…"; render();
    call("backup.php", { action: "run" }).then(function (j) {
      ST.busy = false;
      if (j.ok) {
        ST.s = j.status || ST.s; ST.msg = "Cadangan dibuat.";
        toast("Cadangan dibuat.", "ok");
      } else {
        ST.msg = j.message || "Cadangan gagal.";
        toast(ST.msg, "bad");
      }
      render();
    }).catch(function () { ST.busy = false; ST.msg = "Tidak bisa menghubungi server."; render(); });
  });

  load();
})();
