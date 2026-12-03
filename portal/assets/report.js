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

  function project() {
    var d = window.DA_DATA && window.DA_DATA.project;
    return d || { code: "DA-LEIS-2608", name: "Renovasi LEIS", location: "Sukabumi, Jawa Barat",
                  scope: "Struktur, Arsitektur, MEP, Interior", area: 398.15 };
  }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  var BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
  function tgl(iso) {
    if (!iso) return "";
    var p = String(iso).split("-");
    return p.length === 3 ? (+p[2]) + " " + BULAN[+p[1] - 1] + " " + p[0] : iso;
  }
  function logoSrc() {
    var base = document.body.getAttribute("data-base") || "./";
    return base + "assets/logo.svg";
  }

  function decorate(root) {
    (root || document).querySelectorAll(".report:not([data-decorated])").forEach(function (el) {
      var p = project();
      var title = el.getAttribute("data-report-title") || "LAPORAN";
      var no = el.getAttribute("data-report-no") || "—";
      var date = el.getAttribute("data-report-date") || "";
      var extra = el.getAttribute("data-report-meta") || "";   // "LABEL|nilai;LABEL|nilai"
      var rows = [["PROYEK", p.name], ["KODE PROYEK", p.code], ["PEKERJAAN", p.scope], ["LOKASI", p.location]];
      extra.split(";").forEach(function (kv) { if (kv) { var a = kv.split("|"); rows.push([a[0], a[1] || ""]); } });
      var head = document.createElement("header");
      head.className = "report__head";
      head.innerHTML =
        '<div class="report__brand"><img src="' + logoSrc() + '" alt="doing/architecture" width="216" height="29"></div>' +
        '<div class="report__docno"><span>No. dokumen</span><strong>' + esc(no) + '</strong>' + (date ? '<span>' + esc(tgl(date)) + '</span>' : "") + '</div>' +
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
          var a = x.split("|");
          return '<div><span>' + esc(a[0]) + '</span><span class="report__sign-line"></span><strong>' + esc(a[1] || "") + "</strong></div>";
        }).join("");
        el.appendChild(s);
      }
      var foot = document.createElement("footer");
      foot.className = "report__foot";
      foot.innerHTML = "<span>doing/architecture · " + esc(p.code) + " · " + esc(no) + "</span><span>Dicetak dari portal internal</span>";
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
    // sembunyikan semua yang bukan jalur menuju laporan ini
    var hidden = [];
    for (var n = el; n && n !== document.body; n = n.parentElement) {
      Array.prototype.forEach.call(n.parentElement ? n.parentElement.children : [], function (sib) {
        if (sib !== n && sib.tagName !== "SCRIPT") { sib.classList.add("print-hide"); hidden.push(sib); }
      });
    }
    var oldTitle = document.title;
    document.title = (el.getAttribute("data-report-no") || "laporan") + " — " + project().code;   // nama file PDF bawaan
    var done = function () {
      document.body.classList.remove("printing-report");
      el.classList.remove("is-printing");
      hidden.forEach(function (h) { h.classList.remove("print-hide"); });
      hidden = [];
      document.title = oldTitle;
      window.removeEventListener("afterprint", done);
    };
    window.addEventListener("afterprint", done);
    window.print();
    setTimeout(done, 1000);
  }

  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-print-report]");
    if (b) { e.preventDefault(); print(b.getAttribute("data-print-report")); }
  });
  document.addEventListener("DOMContentLoaded", function () { decorate(document); });

  window.DAReport = { decorate: decorate, print: print, tgl: tgl, project: project };
})();
