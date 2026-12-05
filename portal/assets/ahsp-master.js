/* Master data — Template AHSP: kartu slot AHSP (RAB / RAP). Tanpa handler inline (CSP script-src 'self'). */
(function () {
  "use strict";
  var root = document.querySelector("[data-ahsp-master]");
  if (!root || !window.DAStore) return;
  var S = DAStore, esc = S.fmt.esc;
  var ORDER = [{ t: "Untuk RAB", sub: "Menyusun harga penawaran (umum, berlaku untuk seluruh perusahaan).", k: ["PUPR", "DKI", "RABSENDIRI"] },
               { t: "Untuk RAP (pelaksanaan)", sub: "Biaya pelaksanaan / execution cost.", k: ["DOING", "PROYEK"] }];

  function when(iso) {
    if (!iso) return "Tidak tercatat";
    var d = new Date(iso); if (isNaN(d)) return "Tidak tercatat";
    return S.fmt.time(iso);   // sudah di-escape oleh fmt.time
  }
  function card(k) {
    var m = (S.AHSP_META || {})[k]; if (!m) return "";
    var inf = S.ahspInfo(k), filled = inf.count > 0;
    var href = "../../perencanaan/ahsp/#" + k;
    var proj = m.scope === "proyek";
    return '<article class="panel am-card" data-set="' + esc(k) + '"><div class="am-head"><h3>' + esc(m.label) + "</h3>" +
      '<span class="badge ' + (filled ? "badge--ok" : "badge--neutral") + '">' + (filled ? "Terisi" : "Kosong — import menyusul") + "</span></div>" +
      '<p class="muted small">' + esc(m.desc) + "</p>" +
      '<dl class="am-meta"><dt>Jumlah analisa</dt><dd>' + S.fmt.num(inf.count) + (inf.count && inf.filled < inf.count ? " (" + S.fmt.num(inf.filled) + " berkoefisien)" : "") + "</dd>" +
      "<dt>Cakupan</dt><dd>" + (proj ? "Per proyek (proyek aktif)" : "Pustaka umum perusahaan") + "</dd>" +
      "<dt>Diubah</dt><dd>" + (proj ? "Mengikuti data proyek" : when(inf.updated)) + "</dd>" +
      "<dt>Sumber</dt><dd>" + esc(m.source) + "</dd></dl>" +
      '<div class="am-actions"><a class="btn btn--sm" href="' + href + '">' + (filled ? "Lihat / sunting" : "Buka slot") + "</a>" +
      '<button type="button" class="btn btn--sm" disabled aria-disabled="true" title="Import dari CSV/Excel akan tersedia pada pengembangan berikutnya.">Import (segera)</button></div></article>';
  }
  function render() {
    var h = "";
    ORDER.forEach(function (g) {
      h += '<section class="am-group" aria-label="' + esc(g.t) + '"><h2>' + esc(g.t) + '</h2><p class="muted small">' + esc(g.sub) + '</p><div class="am-grid">' +
        g.k.map(card).join("") + "</div></section>";
    });
    h += '<section class="panel am-note"><h3>Format import yang disiapkan</h3>' +
      "<p>Import berikutnya menerima satu berkas CSV atau Excel per set, satu baris per komponen analisa, dengan kolom:</p><ul>" +
      "<li><code>kode</code> dan <code>uraian</code> analisa, serta <code>satuan</code> pekerjaan</li>" +
      "<li><code>kelompok</code> komponen: upah, bahan, atau alat</li>" +
      "<li><code>kode komponen</code>, <code>uraian komponen</code>, <code>satuan komponen</code>, <code>koefisien</code>, dan <code>harga</code></li></ul>" +
      '<p class="muted small">Data lama tidak berubah: slot AHSP PUPR dan AHSP Pelaksanaan DA memakai data yang sudah ada. Analisa dapat juga dibuat manual di halaman AHSP.</p></section>';
    root.innerHTML = h;
  }
  function start() { render(); }
  if (S.ready) S.ready().then(start, start); else start();
  S.on && S.on("lib", render);
})();
