/* do/ing architecture — D10 › Company profile (PDF): unggah, ganti, hapus.
   Server: portal/api/site-files.php (cek %PDF-, maks. 20 MB, CSRF, audit). Hanya Head/CEO. */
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
  function render(info) {
    var box = $("sf-current");
    box.textContent = "";
    var rm = $("sf-del"), pick = $("sf-pick");
    if (!info) {
      box.textContent = "Belum ada berkas. Tombol unduh di situs publik memakai halaman profil HTML sampai PDF diunggah.";
      rm.hidden = true; pick.textContent = "Pilih PDF…";
      return;
    }
    var a = document.createElement("a");
    a.href = base() + "../" + info.url + "?v=" + encodeURIComponent(String(info.updated || "").replace(/\D/g, ""));
    a.target = "_blank"; a.rel = "noopener"; a.textContent = info.name || "company-profile.pdf";
    box.appendChild(a);
    box.appendChild(document.createTextNode(" · " + size(info.size || 0) + " · diunggah " + date(info.updated) + (info.by ? " oleh " + info.by : "")));
    rm.hidden = !isHead(); pick.textContent = "Ganti PDF…";
  }
  function call(fd) {
    fd.append("csrf", csrf());
    return fetch(base() + "api/site-files.php", { method: "POST", credentials: "same-origin", body: fd })
      .then(function (r) { return r.json().catch(function () { throw new Error("Server tidak menjawab (PHP belum aktif?)."); }); })
      .then(function (d) { if (!d || !d.ok) throw new Error((d && d.message) || "Gagal."); return d; });
  }
  function load() {
    fetch(base() + "api/site-files.php", { credentials: "same-origin", cache: "no-store" })
      .then(function (r) { return r.json(); })
      .then(function (d) { if (d && d.ok) render(d.companyProfile); else $("sf-current").textContent = (d && d.message) || "Tidak dapat memuat."; })
      .catch(function () { $("sf-current").textContent = "Server tidak tersedia. Unggah hanya bisa dilakukan di hosting dengan PHP."; });
  }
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
    call(fd).then(function (d) { render(d.companyProfile); msg("Company profile diperbarui. Tombol unduh di situs sudah memakai PDF ini.", true); })
      .catch(function (e) { msg(e.message, false); });
  });
  $("sf-del").addEventListener("click", function () {
    var go = function () {
      var fd = new FormData(); fd.append("action", "delete");
      call(fd).then(function () { render(null); msg("Company profile dihapus.", true); }).catch(function (e) { msg(e.message, false); });
    };
    if (window.DAUI && DAUI.confirm) {
      var p = DAUI.confirm("Berkas PDF dihapus dari situs. Tombol unduh kembali ke halaman profil HTML.", { title: "Hapus company profile?", okLabel: "Hapus", danger: true });
      if (p && p.then) p.then(function (ok) { if (ok) go(); }); else if (p) go();
    } else if (window.confirm("Hapus company profile PDF dari situs?")) go();
  });
  load();
})();
