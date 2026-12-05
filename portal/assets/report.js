/* =========================================================
   doing architecture — template dokumen/laporan seragam + unduh PDF
   Dipakai oleh semua format laporan & dokumen perencanaan.

   CARA PAKAI (HTML):
     <article class="report" id="lap-harian"
              data-report-title="LAPORAN HARIAN"
              data-report-no="LH-LEIS-012"
              data-report-date="2026-12-03"
              data-report-sign="Dibuat oleh|Site Manager;Diperiksa oleh|Head Konstruksi;Disetujui oleh|CEO">
       ... isi laporan (tabel memakai class="rtable") ...
     </article>
     <button class="btn" type="button" data-print-report="lap-harian">Unduh PDF</button>

   DAReport.decorate() menambahkan kop (logo + judul + blok PROYEK/LOKASI/...), blok tanda tangan,
   dan kaki halaman pada setiap .report yang belum dihias. Tombol [data-print-report] membuka dialog
   cetak browser hanya untuk laporan itu → pilih "Simpan sebagai PDF". Tanpa library/CDN.

   CARA PAKAI (JS): DAReport.decorate(rootEl); DAReport.print("id-laporan");
   ========================================================= */
(function () {
  "use strict";

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  var BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
  function tgl(iso) {
    if (!iso) return "";
    var m = /^(\d{4})-(\d{2})-(\d{2})(?:$|T|\s)/.exec(String(iso).trim());
    if (!m) return String(iso);
    var mo = parseInt(m[2], 10), d = parseInt(m[3], 10);
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return String(iso);
    return d + " " + BULAN[mo - 1] + " " + m[1];
  }
  function defaultLogo() {
    var b = (window.DAStore && DAStore.base) ? DAStore.base() : ((document.body && document.body.getAttribute("data-base")) || "./");
    return b + "assets/logo.svg";
  }
  function isSafeImgUrl(u) {
    if (!u || typeof u !== "string") return false;
    var s = u.trim();
    if (/^\s*(javascript|vbscript|data:text|data:image\/svg)/i.test(s)) return false;
    if (/\.svg(\?|#|$)/i.test(s)) return false;
    if (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i.test(s)) return true;
    if (/^https?:\/\/[^\s"'<>]+$/i.test(s)) return true;
    if (/^(\.\.?\/|\/(?!\/)|api\/upload\.php\?id=)[^\s"'<>]+$/i.test(s)) return true;
    return false;
  }
  function logoSrc() {   // logo bisa diganti di D11 → Identitas & logo (DABrand); bawaan assets/logo.svg
    var def = defaultLogo();
    if (window.DABrand) {
      var custom = window.DABrand.logo();
      if (custom === def) return def;
      return isSafeImgUrl(custom) ? custom : def;
    }
    return def;
  }
  function project() {
    var p = window.DAStore && window.DAStore.project && window.DAStore.project();
    if (p) return { code: p.code, name: p.name, location: p.location, scope: p.work || p.scope, client: p.client };
    var d = window.DA_DATA && window.DA_DATA.project;
    return d || { code: "DA-LEIS-2608", name: "Renovasi LEIS", location: "Sukabumi, Jawa Barat", scope: "Struktur, Arsitektur, MEP, Interior" };
  }

  function decorate(root) {
    (root || document).querySelectorAll(".report:not([data-decorated])").forEach(function (el) {
      var p = project();
      var title = el.getAttribute("data-report-title") || "LAPORAN";
      var no = el.getAttribute("data-report-no") || "—";
      var date = el.getAttribute("data-report-date") || "";
      var extra = el.getAttribute("data-report-meta") || "";   // "LABEL|nilai;LABEL|nilai"
      var status = el.getAttribute("data-report-status") || "";
      var rows = el.hasAttribute("data-report-noproject") ? [] : [["PROYEK", p.name], ["KODE PROYEK", p.code], ["PEKERJAAN", p.scope], ["LOKASI", p.location]];
      if (p.client && rows.length) rows.splice(1, 0, ["PEMBERI TUGAS", p.client]);
      extra.split(";").forEach(function (kv) { if (kv) { var a = kv.split("|"); rows.push([a[0], a[1] || ""]); } });
      var head = document.createElement("header");
      head.className = "report__head";
      head.innerHTML =
        '<div class="report__brand"><img src="' + esc(logoSrc()) + '" alt="' + esc(window.DABrand ? window.DABrand.name() : "do/ing architecture") + '"></div>' +
        '<div class="report__docno"><span>No. dokumen</span><strong>' + esc(no) + '</strong>' + (date ? '<span>' + esc(tgl(date)) + '</span>' : "") + (status ? '<span class="report__status">Status: ' + esc(status) + "</span>" : "") + '</div>' +
        '<h2 class="report__title">' + esc(title) + '</h2>' +
        '<table class="report__meta">' + rows.map(function (r) {
          return "<tr><th>" + esc(r[0]) + "</th><td>:</td><td>" + esc(r[1]) + "</td></tr>";
        }).join("") + "</table>";
      el.insertBefore(head, el.firstChild);

      var sign = el.getAttribute("data-report-sign");
      if (sign !== "none") {
        var parts = (sign || "Dibuat oleh|Site Manager;Diperiksa oleh|Head Konstruksi;Disetujui oleh|CEO").split(";");
        var s = document.createElement("section");
        s.className = "report__sign";
        s.innerHTML = parts.map(function (x) {
          var a = x.split("|");   // "Label|Jabatan|Nama|cap persetujuan|pengguna:versi tanda tangan|waktu ISO"
          var img = "", when = "";
          if (a[4] && window.DASign) {
            var uv = a[4].split(":"), src = DASign.img(uv[0], uv[1]);
            if (src && isSafeImgUrl(src)) img = '<img class="report__sign-img" src="' + esc(src) + '" alt="Tanda tangan ' + esc(a[2] || uv[0]) + '">';
            if (a[5]) when = '<span class="report__esign">Ditandatangani elektronik<br>' + esc(DASign.stamp(a[5])) + "</span>";
          }
          return '<div><span>' + esc(a[0]) + '</span><span class="report__sign-line' + (img ? " has-img" : "") + '">' + img + (a[3] ? '<em class="report__stamp">' + esc(a[3]) + "</em>" : "") + "</span>" +
            (a[2] ? '<span class="report__sign-name">' + esc(a[2]) + "</span>" : "") + "<strong>" + esc(a[1] || "") + "</strong>" + when + "</div>";
        }).join("");
        el.appendChild(s);
      }
      var foot = document.createElement("footer");
      foot.className = "report__foot";
      var nowD = new Date(), stamp = nowD.getDate() + " " + BULAN[nowD.getMonth()] + " " + nowD.getFullYear();
      var noProj = el.hasAttribute("data-report-noproject");
      foot.innerHTML = "<span>" + esc(window.DABrand ? window.DABrand.name() : "do/ing architecture") + (noProj ? "" : " · " + esc(p.code)) + " · " + esc(no) + "</span><span>Dicetak " + esc(stamp) + " dari portal internal</span>";
      el.appendChild(foot);
      el.setAttribute("data-decorated", "1");
    });
  }

  function print(id) {
    var el = typeof id === "string" ? document.getElementById(id) : id;
    if (!el) return;
    decorate(el.parentNode);
    document.querySelectorAll(".report.is-printing").forEach(function (r) { r.classList.remove("is-printing"); });
    el.classList.add("is-printing");
    document.body.classList.add("printing-report");
    var hidden = [];
    for (var n = el; n && n !== document.body; n = n.parentElement) {
      Array.prototype.forEach.call(n.parentElement ? n.parentElement.children : [], function (sib) {
        if (sib !== n && sib.tagName !== "SCRIPT") { sib.classList.add("print-hide"); hidden.push(sib); }
      });
    }
    var oldTitle = document.title;
    document.title = (el.getAttribute("data-report-no") || "laporan") + " — " + project().code;
    var pg = document.getElementById("da-page-style");
    if (!pg) { pg = document.createElement("style"); pg.id = "da-page-style"; document.head.appendChild(pg); }
    pg.textContent = el.classList.contains("report--landscape") ? "@page{size:A4 landscape;margin:10mm}" : "@page{size:A4 portrait;margin:12mm 12mm 14mm}";

    var cleaned = false;
    var mql = window.matchMedia ? window.matchMedia("print") : null;
    var prevAfterPrint = window.onafterprint;
    var onMedia = function (ev) { if (!ev.matches) done(); };
    var onFocus = function () { if (!mql || !mql.matches) done(); };
    var done = function () {
      if (cleaned) return;
      cleaned = true;
      document.body.classList.remove("printing-report");
      el.classList.remove("is-printing");
      hidden.forEach(function (h) { h.classList.remove("print-hide"); });
      hidden = [];
      document.title = oldTitle;
      window.removeEventListener("afterprint", done);
      window.removeEventListener("focus", onFocus);
      if (window.onafterprint === done) window.onafterprint = prevAfterPrint || null;
      if (mql) {
        if (mql.removeEventListener) mql.removeEventListener("change", onMedia);
        else if (mql.removeListener) mql.removeListener(onMedia);
      }
    };
    window.onafterprint = done;
    window.addEventListener("afterprint", done);
    if (mql) {
      if (mql.addEventListener) mql.addEventListener("change", onMedia);
      else if (mql.addListener) mql.addListener(onMedia);
    }

    var imgs = Array.prototype.slice.call(el.querySelectorAll("img")).filter(function (i) { return !i.complete; });
    Promise.all(imgs.map(function (i) { return new Promise(function (r) { i.onload = i.onerror = r; setTimeout(r, 4000); }); })).then(function () {
      window.print();
      // Fallback aman saat pengguna kembali ke halaman setelah menutup pratinjau cetak di webview tanpa event afterprint
      setTimeout(function () {
        if (!cleaned) window.addEventListener("focus", onFocus, { once: true });
      }, 300);
    });
  }

  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-print-report]");
    if (b) { e.preventDefault(); print(b.getAttribute("data-print-report")); }
  });
  document.addEventListener("DOMContentLoaded", function () { decorate(document); });

  window.DAReport = { decorate: decorate, print: print, tgl: tgl, project: project };
})();
