/* =========================================================
   do/ing architecture — halaman perusahaan (roll-up lintas proyek)
   Memuat portal/api/summary.php?action=finance|hr|pengadaan|administrasi ke <section data-co="...">.
   Klik kode proyek → DAStore.setCurrent(kode) lalu buka halaman proyek terkait.
   ========================================================= */
(function () {
  "use strict";
  var S = window.DAStore;
  if (!S) return;
  var F = S.fmt, esc = F.esc;
  var host = document.querySelector("[data-co]");
  if (!host) return;
  var kind = host.getAttribute("data-co");
  var TARGET = { finance: "../../finance/", hr: "../../hr/", pengadaan: "../../pengadaan/", administrasi: "../../administrasi/" };

  function num(x) { return +x || 0; }
  function rp(x) { return F.rp(num(x)); }
  function kpi(label, val, sub, kindCls) {
    return '<section class="panel kpi' + (kindCls ? " kpi--" + kindCls : "") + '"><span class="label">' + esc(label) + '</span><span class="value">' + val + '</span><span class="muted small">' + esc(sub || "") + "</span></section>";
  }
  function badge(k, t) { return '<span class="badge badge--' + k + '">' + esc(t) + "</span>"; }
  function table(headers, rows, foot, numCols) {
    numCols = numCols || [];
    var h = '<div class="table-wrap"><table class="table"><thead><tr>' + headers.map(function (t, i) { return "<th" + (numCols.indexOf(i) >= 0 ? ' class="num"' : "") + ">" + esc(t) + "</th>"; }).join("") + "</tr></thead><tbody>";
    rows.forEach(function (r) { h += "<tr>" + r.map(function (v, i) { return "<td" + (numCols.indexOf(i) >= 0 ? ' class="num"' : "") + ">" + v + "</td>"; }).join("") + "</tr>"; });
    if (!rows.length) h += '<tr><td colspan="' + headers.length + '" class="muted">Belum ada data.</td></tr>';
    h += "</tbody>";
    if (foot) h += "<tfoot><tr>" + foot.map(function (v, i) { return "<td" + (numCols.indexOf(i) >= 0 ? ' class="num"' : "") + ">" + v + "</td>"; }).join("") + "</tr></tfoot>";
    return h + "</table></div>";
  }
  function projLink(code, name) {
    return '<button type="button" class="co-link" data-co-proj="' + esc(code) + '" title="Buka proyek ' + esc(name || code) + '">' + esc(code) + "</button>" +
      (name ? '<br><span class="muted small">' + esc(name) + "</span>" : "");
  }
  function date(d) { return d ? F.dateShort(d) : "—"; }
  function panel(title, inner) { return '<section class="panel"><h2>' + esc(title) + "</h2>" + inner + "</section>"; }
  function empty(msg) { return '<p class="muted small">' + esc(msg) + "</p>"; }
  function sumOf(arr, k) { return arr.reduce(function (a, r) { return a + num(r[k]); }, 0); }

  /* ---------- grafik batang arus kas (SVG) ---------- */
  var MON = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  function short(n) {
    var a = Math.abs(n);
    return a >= 1e9 ? (n / 1e9).toFixed(1).replace(".0", "") + " M" : a >= 1e6 ? Math.round(n / 1e6) + " jt" : a >= 1e3 ? Math.round(n / 1e3) + " rb" : String(Math.round(n));
  }
  function cashChart(months) {
    var W = 720, H = 260, L = 52, R = 8, T = 10, B = 30;
    var max = Math.max.apply(null, months.map(function (m) { return Math.max(num(m.in), num(m.out)); }).concat([1]));
    var iw = W - L - R, ih = H - T - B, gw = iw / months.length, bw = Math.max(4, gw / 2 - 4);
    function y(v) { return T + ih - (v / max) * ih; }
    var s = '<svg class="co-chart" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Arus kas masuk dan keluar 12 bulan terakhir">';
    for (var g = 0; g <= 4; g++) {
      var v = max * g / 4, yy = y(v);
      s += '<line class="co-grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + yy + '" y2="' + yy + '"/><text class="co-axis" x="' + (L - 6) + '" y="' + (yy + 4) + '" text-anchor="end">' + esc(short(v)) + "</text>";
    }
    months.forEach(function (m, i) {
      var x0 = L + i * gw + gw / 2, mi = +String(m.month).slice(5, 7) - 1;
      var hi = ih - (y(num(m.in)) - T), ho = ih - (y(num(m.out)) - T);
      s += '<rect class="co-bar--in" x="' + (x0 - bw - 1) + '" y="' + y(num(m.in)) + '" width="' + bw + '" height="' + hi + '"><title>' + esc(MON[mi] + " " + String(m.month).slice(0, 4) + " · masuk " + rp(m.in)) + "</title></rect>";
      s += '<rect class="co-bar--out" x="' + (x0 + 1) + '" y="' + y(num(m.out)) + '" width="' + bw + '" height="' + ho + '"><title>' + esc(MON[mi] + " " + String(m.month).slice(0, 4) + " · keluar " + rp(m.out)) + "</title></rect>";
      s += '<text class="co-axis" x="' + x0 + '" y="' + (H - 10) + '" text-anchor="middle">' + esc(MON[mi]) + "</text>";
    });
    return s + '</svg><p class="co-legend"><span><i class="co-in"></i>Kas masuk (penerimaan tagihan)</span><span><i class="co-out"></i>Kas keluar (pembayaran)</span></p>';
  }

  /* ---------- penyaji per halaman ---------- */
  var RENDER = {
    finance: function (r) {
      var t = r.totals || {}, ov = num(t.overdue);
      var h = '<div class="grid grid-4">' + kpi("Ditagih (neto)", rp(t.billed), "tagihan & paket tagihan disetujui") + kpi("Diterima", rp(t.paid), "penerimaan tercatat", "ok") +
        kpi("Belum diterima", rp(t.outstanding), "piutang berjalan", num(t.outstanding) ? "warn" : "") + kpi("Jatuh tempo lewat", rp(ov), "dari piutang", ov ? "bad" : "ok") + "</div>";
      var recv = r.receivables || [];
      h += panel("Piutang tagihan", table(["Proyek", "No. tagihan", "Neto", "Belum diterima", "Jatuh tempo", "Status"], recv.map(function (x) {
        return [projLink(x.project, x.projectName), esc(x.no), rp(x.net), rp(x.outstanding), date(x.due), x.overdue ? badge("bad", "Lewat " + x.daysLate + " hari") : badge("warn", "Belum jatuh tempo")];
      }), null, [2, 3]));
      h += panel("Arus kas 12 bulan terakhir", cashChart(r.monthly || []));
      var pr = r.projects || [];
      h += panel("Per proyek", table(["Proyek", "Ditagih", "Diterima", "Belum diterima", "Jatuh tempo lewat", "Biaya"], pr.map(function (p) {
        return [projLink(p.code, p.name) + (p.archived ? " " + badge("neutral", "Arsip") : ""), rp(p.billed), rp(p.paid), rp(p.outstanding), rp(p.overdue), rp(p.cost)];
      }), ["Total", rp(t.billed), rp(t.paid), rp(t.outstanding), rp(t.overdue), rp(t.cost)], [1, 2, 3, 4, 5]));
      return h;
    },
    hr: function (r) {
      var e = r.employees || {}, t = r.totals || {}, jenis = e.byJenis || {};
      var h = '<div class="grid grid-4">' + kpi("Pekerja terdaftar", F.num(e.total || 0), F.num(e.active || 0) + " aktif") + kpi("Upah (UPH)", rp(t.uph), "daftar upah disetujui") +
        kpi("Mandor dibayar", rp(t.mandorBayar), "opname mandor disetujui") + kpi("Kasbon belum dipotong", rp(t.kasbonOpen), F.num(t.kasbonOpenCount || 0) + " kasbon", num(t.kasbonOpen) ? "warn" : "") + "</div>";
      var jk = Object.keys(jenis);
      if (jk.length) h += panel("Pekerja aktif per jenis", table(["Jenis", "Orang"], jk.map(function (k) { return [esc(k), F.num(jenis[k])]; }), null, [1]));
      var pr = r.projects || [];
      h += panel("Biaya tenaga kerja per proyek", table(["Proyek", "Upah (UPH)", "Mandor dibayar", "Lembur", "Kasbon terbuka", "Total biaya"], pr.map(function (p) {
        return [projLink(p.code, p.name), rp(p.uph), rp(p.mandorBayar), rp(p.lembur), rp(p.kasbonOpen) + ' <span class="muted small">(' + F.num(p.kasbonOpenCount) + ")</span>", rp(num(p.uph) + num(p.mandorBayar) + num(p.lembur))];
      }), ["Total", rp(t.uph), rp(t.mandorBayar), rp(t.lembur), rp(t.kasbonOpen), rp(num(t.uph) + num(t.mandorBayar) + num(t.lembur))], [1, 2, 3, 4, 5]));
      return h;
    },
    pengadaan: function (r) {
      var t = r.totals || {};
      var h = '<div class="grid grid-4">' + kpi("PO disetujui", F.num(t.count || 0), "seluruh proyek") + kpi("Nilai PO", rp(t.total), "") +
        kpi("Vendor", F.num((r.vendors || []).length), "dengan PO disetujui") + kpi("PO terlambat", F.num(t.late || 0), "lewat tanggal kirim, belum diterima penuh", num(t.late) ? "bad" : "ok") + "</div>";
      h += panel("PO terlambat", (r.late || []).length ? table(["Proyek", "No. PO", "Vendor", "Tanggal kirim", "Diterima", "Terlambat"], r.late.map(function (x) {
        return [projLink(x.project, x.projectName), esc(x.no), esc(x.vendor), date(x.kirim), F.num(x.pct) + "%", badge("bad", x.daysLate + " hari")];
      }), null, [4]) : empty("Tidak ada PO yang melewati tanggal kirim tanpa penerimaan penuh."));
      h += panel("PO per proyek", table(["Proyek", "Jumlah PO", "Nilai"], (r.projects || []).map(function (p) { return [projLink(p.code, p.name), F.num(p.count), rp(p.total)]; }),
        ["Total", F.num(t.count || 0), rp(t.total)], [1, 2]));
      h += panel("PO per vendor", table(["Vendor", "Jumlah PO", "Nilai"], (r.vendors || []).map(function (v) { return [esc(v.vendor), F.num(v.count), rp(v.total)]; }), null, [1, 2]));
      h += panel("Status penerimaan PO", table(["Proyek", "No. PO", "Vendor", "Tanggal kirim", "Penerimaan"], (r.receiving || []).map(function (x) {
        var p = Math.min(100, num(x.pct));
        return [projLink(x.project, x.projectName), esc(x.no), esc(x.vendor), date(x.kirim), '<span class="co-bar"><span style="width:' + p + '%"></span></span>' + F.num(p) + "%" + (x.full ? " " + badge("ok", "Lengkap") : x.late ? " " + badge("bad", "Terlambat") : "")];
      })));
      return h;
    },
    administrasi: function (r) {
      var t = r.totals || {};
      var h = '<div class="grid grid-4">' + kpi("Legal perlu perhatian", F.num(t.legalAlert || 0), "kedaluwarsa atau < 60 hari", num(t.legalAlert) ? "warn" : "ok") + kpi("Sudah kedaluwarsa", F.num(t.legalExpired || 0), "", num(t.legalExpired) ? "bad" : "ok") +
        kpi("Perizinan selesai", F.num(t.permitDone || 0) + " / " + F.num(t.permitTotal || 0), "seluruh proyek") + kpi("Surat tercatat", F.num(t.srt || 0), "masuk & keluar") + "</div>";
      h += panel("Dokumen legal kedaluwarsa / berakhir dalam 60 hari", (r.legal || []).length ? table(["Proyek", "Dokumen", "Jenis", "Berlaku s.d.", "Status"], r.legal.map(function (x) {
        return [projLink(x.project, x.projectName), esc(x.no), esc(x.jenis) + (x.nomor ? ' <span class="muted small">' + esc(x.nomor) + "</span>" : ""), date(x.berlaku),
          x.expired ? badge("bad", "Kedaluwarsa " + (-x.days) + " hari") : badge(x.days <= 30 ? "warn" : "neutral", x.days + " hari lagi")];
      })) : empty("Tidak ada dokumen legal yang kedaluwarsa atau berakhir dalam 60 hari."));
      var rows = [];
      (r.projects || []).forEach(function (p) {
        (p.permits || []).forEach(function (z) {
          rows.push([projLink(p.code, p.name), esc(z.no), esc(z.jenis), esc(z.tahap || "—") + ' <span class="muted small">' + z.stageIndex + "/" + z.stageTotal + "</span>",
            date(z.target) + (z.overdue ? " " + badge("bad", "Lewat target") : ""), z.done ? badge("ok", "Selesai") : badge("warn", "Berjalan")]);
        });
      });
      h += panel("Perizinan per proyek", table(["Proyek", "No.", "Jenis", "Tahap", "Target", "Status"], rows));
      h += panel("Surat per proyek", table(["Proyek", "Surat", "Perizinan selesai"], (r.projects || []).map(function (p) {
        return [projLink(p.code, p.name), F.num(p.srt), F.num(p.permitDone) + " / " + F.num(p.permitTotal)];
      }), ["Total", F.num(t.srt || 0), F.num(t.permitDone || 0) + " / " + F.num(t.permitTotal || 0)], [1, 2]));
      return h;
    }
  };

  /* ---------- muat ---------- */
  function load() {
    host.innerHTML = '<section class="panel"><p class="muted">Memuat ringkasan…</p></section>';
    return fetch(S.apiUrl("summary.php?action=" + encodeURIComponent(kind) + "&_=" + Date.now()), { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (res) { return res.json().catch(function () { return {}; }).then(function (j) { return { status: res.status, body: j }; }); })
      .then(function (o) {
        if (!o.body || !o.body.ok) {
          var msg = (o.body && o.body.message) || (o.status === 403 ? "Anda tidak memiliki akses ke ringkasan ini." : "Gagal memuat ringkasan (kode " + o.status + ").");
          host.innerHTML = '<section class="panel"><p><strong>' + esc(msg) + '</strong></p><p><button type="button" class="btn btn--sm" data-co-retry>Coba lagi</button></p></section>';
          return;
        }
        var proj = o.body.projects || [];
        host.innerHTML = proj.length ? RENDER[kind](o.body) : '<section class="panel"><p class="muted">Belum ada proyek yang dapat Anda akses.</p></section>';
        var stamp = document.createElement("p");
        stamp.className = "muted small";
        stamp.textContent = "Diperbarui " + new Date(o.body.generated).toLocaleString("id-ID") + " · hanya dokumen yang sudah disetujui dihitung.";
        host.appendChild(stamp);
      })
      .catch(function () {
        host.innerHTML = '<section class="panel"><p><strong>Tidak dapat terhubung ke server.</strong></p><p><button type="button" class="btn btn--sm" data-co-retry>Coba lagi</button></p></section>';
      });
  }

  host.addEventListener("click", function (e) {
    var b = e.target.closest("[data-co-proj]");
    if (b) { if (!S.projects.get(b.getAttribute("data-co-proj"))) { DAUI.toast("Proyek tidak ada di daftar Anda.", "warn"); return; } S.setCurrent(b.getAttribute("data-co-proj")); window.location.href = TARGET[kind]; return; }
    if (e.target.closest("[data-co-retry]")) load();
  });

  S.ready().then(load);
})();
