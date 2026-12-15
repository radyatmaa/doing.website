/* =========================================================
   do/ing architecture — Finance Proyek Hub
   1) [data-fin="tagihan-tabs"] : Tab switcher Tagihan Termin (INV) <-> Scan Nota & Invoice AI
   2) [data-fin="pengeluaran"]  : KPI Pengeluaran (termasuk belum alokasi RAB) + Pratinjau PDF
                                  keseluruhan pengeluaran beserta foto bukti invoice + Ekspor Excel
   3) [data-fin="jurnal"]       : Menu Jurnal Proyek kronologis (No. Transaksi, Jenis, Uraian,
                                  Debit, Kredit, Saldo, Bukti Invoice) + PDF & Excel
   ========================================================= */
(function () {
  "use strict";
  var S = window.DAStore;
  if (!S) return;
  var F = S.fmt, esc = F.esc;

  function num(x) { return +x || 0; }
  function round(x) { return Math.round(+x || 0); }
  function cap(s) { s = String(s || ""); return s.charAt(0).toUpperCase() + s.slice(1); }
  function badge(kind, text) { return '<span class="badge badge--' + kind + '">' + esc(text) + "</span>"; }
  function statusBadge(st) {
    var m = (S.STATUS && S.STATUS[st]) || [0, st];
    var tone = st === "disetujui" || st === "aktif" ? "ok" : st === "dikembalikan" || st === "ditolak" ? "bad" : st === "draf" ? "neutral" : "warn";
    return badge(tone, m[1] || st);
  }
  function statusLabel(st) {
    var m = (S.STATUS && S.STATUS[st]) || [0, st];
    return m[1] || st || "—";
  }
  function rabSecMap() {
    var m = {};
    (S.data("rab") || []).forEach(function (s) { m[s.no] = s.no + ". " + (s.name || ""); });
    return m;
  }
  function wbsSecMap() {
    var m = {};
    if (window.DACalc) DACalc.rabItems().forEach(function (it) { m[it.wbs] = it.sec; });
    return m;
  }
  function isImageMeta(f) {
    if (!f) return false;
    var tp = String(f.type || "").toLowerCase(), nm = String(f.name || "").toLowerCase();
    return tp.indexOf("image/") === 0 || /\.(jpe?g|png|webp|gif|bmp)$/i.test(nm);
  }
  function collectFiles(d) {
    var x = (d && d.data) || {}, out = [];
    ["bukti", "foto", "lampiran", "file"].forEach(function (k) {
      var v = x[k];
      if (Array.isArray(v)) {
        v.forEach(function (f) {
          if (f && (f.fileId || f.url)) out.push(f);
        });
      }
    });
    return out;
  }
  function normalizeFileUrl(u) {
    u = String(u || "").trim();
    if (!u) return "";
    if (/^(https?:|blob:|data:|\/)/i.test(u)) return u;
    return (S.base ? S.base() : "") + u.replace(/^\.?\//, "");
  }
  function resolveFileUrl(f) {
    if (!f) return Promise.resolve("");
    // Fast-path sinkron: jika berkas sudah punya URL server (api/upload.php?id=... atau /assets/...), langsung pakai tanpa menunggu IndexedDB!
    if (f.url && typeof f.url === "string" && !/^blob:/i.test(f.url)) {
      return Promise.resolve(normalizeFileUrl(f.url));
    }
    if (window.DAFiles && DAFiles.url && f.fileId) {
      return DAFiles.url(f.fileId, f.url).then(function (u) {
        return u || (f.fileId && S.apiUrl ? S.apiUrl("upload.php?id=" + encodeURIComponent(f.fileId)) : "");
      }).catch(function () {
        return f.fileId && S.apiUrl ? S.apiUrl("upload.php?id=" + encodeURIComponent(f.fileId)) : "";
      });
    }
    if (f.fileId && S.apiUrl) {
      return Promise.resolve(S.apiUrl("upload.php?id=" + encodeURIComponent(f.fileId)));
    }
    return Promise.resolve(normalizeFileUrl(f.url));
  }
  function docHref(type, id) {
    return S.href ? (S.href(type, id) || "#") : "#";
  }

  /* =========================================================
     Data Collectors (Single Source of Truth)
     ========================================================= */
  function collectExpenses(opts) {
    opts = opts || {};
    var secMap = rabSecMap(), wbsSec = wbsSecMap();
    var out = [];
    function liveDoc(d) { return d.status !== "dikembalikan" && d.status !== "ditolak"; }

    S.docs.list({ type: "BYR", where: liveDoc }).forEach(function (d) {
      var x = d.data || {}, v = round(x.nilai);
      var unconf = !!x.unconfirmed;
      if (!v && !unconf) return;
      var sec = (x.wbs && wbsSec[x.wbs]) || x.seksi || "";
      var kat = x.kategori || "Umum";
      var jenis = kat === "SMKK (K3)" ? "SMKK (K3)" : kat === "Upah" ? "Opname Tukang" : kat;
      out.push({
        id: d.id, type: "BYR", no: d.no, date: String(x.date || "").slice(0, 10),
        sumber: "Material, Alat & SMKK (BYR)",
        jenis: jenis, kategori: kat,
        seksi: sec, seksiLabel: sec ? (secMap[sec] || sec) : "Belum dialokasikan",
        unallocated: !sec,
        unconfirmed: unconf,
        penerima: x.penerima || "—",
        noNota: x.noNota || "",
        uraian: x.ket || kat,
        nilai: v, status: d.status, files: collectFiles(d)
      });
    });

    S.docs.list({ type: "BYT", where: liveDoc }).forEach(function (d) {
      var x = d.data || {}, v = round(x.nilai);
      if (!v) return;
      var sec = x.seksi || "";
      if (!sec && x.skema === "Borongan (Progres %)" && (x.boronganRows || []).length) {
        var firstWbs = (x.boronganRows || []).filter(function (r) { return r && r.wbs && wbsSec[r.wbs]; })[0];
        if (firstWbs) sec = wbsSec[firstWbs.wbs];
      }
      var sk = x.skema === "Borongan (Progres %)" ? "Borongan (%)" : "Harian (OH)";
      var detail = x.periode ? x.periode + (x.ket ? " · " + x.ket : "") : (x.ket || ("Opname tukang " + sk));
      out.push({
        id: d.id, type: "BYT", no: d.no, date: String(x.date || "").slice(0, 10),
        sumber: "Opname Tukang (BYT)",
        jenis: "Opname Tukang", kategori: "Opname Tukang (" + sk + ")",
        skema: sk,
        seksi: sec, seksiLabel: sec ? (secMap[sec] || sec) : "Belum dialokasikan",
        unallocated: !sec,
        penerima: x.penerima || "Regu Tukang",
        noNota: x.periode || "",
        uraian: detail,
        nilai: v, bruto: round(x.bruto || v), potKasbon: round(x.potKasbon), potRetensi: round(x.potRetensi),
        status: d.status, files: collectFiles(d)
      });
    });

    S.docs.list({ type: "KAS", where: liveDoc }).forEach(function (d) {
      var x = d.data || {}, files = collectFiles(d);
      (x.rows || []).forEach(function (r, idx) {
        var v = round(r.nilai);
        var unconf = !!r.unconfirmed;
        if (!v && !unconf) return;
        var sec = (r.wbs && wbsSec[r.wbs]) || "";
        out.push({
          id: d.id, type: "KAS", no: d.no + "#" + (idx + 1), rowIdx: idx, date: String(r.tgl || x.sampai || x.dari || "").slice(0, 10),
          sumber: "Kas Kecil (KAS)",
          jenis: "Kas Kecil", kategori: r.kategori || "Kas Kecil",
          seksi: sec, seksiLabel: sec ? (secMap[sec] || sec) : "Belum dialokasikan",
          unallocated: !sec,
          unconfirmed: unconf,
          penerima: "Kas Kecil Lapangan",
          noNota: "",
          uraian: (r.kategori ? r.kategori + ": " : "") + (r.uraian || "Pengeluaran kas kecil"),
          nilai: v, status: d.status, files: files
        });
      });
    });

    S.docs.list({ type: "MDR", where: liveDoc }).forEach(function (d) {
      var x = d.data || {};
      var v = x.bayar != null ? round(x.bayar) : round(x.bruto);
      if (!v) return;
      var firstW = (x.rows || []).filter(function (r) { return r && r.wbs && wbsSec[r.wbs]; })[0];
      var sec = firstW ? wbsSec[firstW.wbs] : "";
      out.push({
        id: d.id, type: "MDR", no: d.no, date: String(x.date || "").slice(0, 10),
        sumber: "Mandor Borongan (MDR)",
        jenis: "Opname Tukang", kategori: "Mandor Borongan (MDR)",
        skema: "Borongan (%)",
        seksi: sec, seksiLabel: sec ? (secMap[sec] || sec) : "Belum dialokasikan",
        unallocated: !sec,
        penerima: x.mandor || "Mandor",
        noNota: x.kontrakNo || "",
        uraian: "Opname mandor borongan" + (x.kontrakNo ? " (" + x.kontrakNo + ")" : ""),
        nilai: v, bruto: round(x.bruto || v),
        status: d.status, files: collectFiles(d)
      });
    });

    S.docs.list({ type: "LBR", where: liveDoc }).forEach(function (d) {
      var x = d.data || {}, v = round(x.total);
      if (!v) return;
      var sec = (x.wbs && wbsSec[x.wbs]) || "";
      out.push({
        id: d.id, type: "LBR", no: d.no, date: String(x.date || "").slice(0, 10),
        sumber: "Lembur (LBR)",
        jenis: "Opname Tukang", kategori: "Lembur (LBR)",
        skema: "Harian (OH)",
        seksi: sec, seksiLabel: sec ? (secMap[sec] || sec) : "Belum dialokasikan",
        unallocated: !sec,
        penerima: "Tenaga Proyek",
        noNota: "",
        uraian: x.pekerjaan || "Upah lembur lapangan",
        nilai: v, status: d.status, files: collectFiles(d)
      });
    });

    out.sort(function (a, b) { return (a.date || "").localeCompare(b.date || "") || a.no.localeCompare(b.no); });
    return out;
  }

  function collectJournalRows() {
    var rows = [];
    function liveDoc(d) { return d.status !== "dikembalikan" && d.status !== "ditolak"; }

    // 1. Pemasukan (Debit) dari INV & BIL yang sudah diterima
    S.docs.list({ type: "INV", where: liveDoc }).forEach(function (d) {
      var x = d.data || {};
      var net = window.DAOps && DAOps.invNeto ? DAOps.invNeto(x) : (num(x.nilai) + round(num(x.nilai) * num(x.ppnPct) / 100) - round(num(x.nilai) * num(x.pphPct) / 100));
      var paid = x.statusBayar === "Lunas" ? net : x.statusBayar === "Sebagian" ? num(x.diterima) : 0;
      if (!(paid > 0)) return;
      rows.push({
        id: d.id, type: "INV", no: d.no,
        date: String(x.tglBayar || x.date || "").slice(0, 10),
        jenis: "Pemasukan Termin",
        katGroup: "masuk",
        kategori: "Tagihan Termin (INV)",
        seksi: "", seksiLabel: "Pendapatan Proyek",
        pihak: (S.project() || {}).client || "Pemberi Tugas",
        uraian: "Penerimaan termin (" + (x.statusBayar || "Lunas") + ")" + (x.catatan ? " — " + x.catatan : ""),
        debit: round(paid), kredit: 0,
        status: d.status, files: collectFiles(d)
      });
    });

    S.docs.list({ type: "BIL", where: liveDoc }).forEach(function (d) {
      var x = d.data || {};
      var net = num(x.neto) || num(x.tagihan);
      var paid = x.statusBayar === "Lunas" ? net : x.statusBayar === "Sebagian" ? num(x.diterima) : 0;
      if (!(paid > 0)) return;
      rows.push({
        id: d.id, type: "BIL", no: d.no,
        date: String(x.tglBayar || x.date || "").slice(0, 10),
        jenis: "Pemasukan Termin",
        katGroup: "masuk",
        kategori: "Paket Tagihan (" + (x.mode || "Progres") + ")",
        seksi: "", seksiLabel: "Pendapatan Proyek",
        pihak: (S.project() || {}).client || "Pemberi Tugas",
        uraian: "Penerimaan " + (x.mode || "termin") + (x.catatan ? " — " + x.catatan : ""),
        debit: round(paid), kredit: 0,
        status: d.status, files: collectFiles(d)
      });
    });

    // 2. Pengeluaran (Kredit): BYR, BYT, KAS, MDR, LBR (sumber tunggal dari collectExpenses agar selaras)
    collectExpenses().forEach(function (ex) {
      var isLabor = ex.type === "BYT" || ex.type === "MDR" || ex.type === "LBR";
      var jenisLbl = ex.type === "BYT" ? "Opname Tukang"
        : ex.type === "MDR" ? "Opname Mandor"
        : ex.type === "LBR" ? "Upah Lembur"
        : ex.type === "KAS" ? "Kas Kecil"
        : (ex.kategori === "SMKK (K3)" ? "SMKK (K3)" : "Pengeluaran");
      rows.push({
        id: ex.id, type: ex.type, no: ex.no, rowIdx: ex.rowIdx, date: ex.date,
        jenis: jenisLbl,
        katGroup: isLabor ? "tukang" : ex.type === "KAS" ? "kas" : (ex.kategori === "SMKK (K3)" ? "smkk" : "byr"),
        kategori: ex.kategori,
        seksi: ex.seksi, seksiLabel: ex.seksiLabel, unallocated: ex.unallocated,
        unconfirmed: !!ex.unconfirmed,
        pihak: ex.penerima,
        noNota: ex.noNota || "",
        uraian: (ex.noNota && ex.type === "BYR" ? "[" + ex.noNota + "] " : "") + ex.uraian,
        debit: 0, kredit: ex.nilai,
        status: ex.status, files: ex.files
      });
    });

    // 3. Kasbon (KSB — uang muka kas keluar)
    S.docs.list({ type: "KSB", where: liveDoc }).forEach(function (d) {
      var x = d.data || {}, v = round(x.nilai);
      if (!v) return;
      rows.push({
        id: d.id, type: "KSB", no: d.no, date: String(x.date || "").slice(0, 10),
        jenis: "Kasbon", katGroup: "tukang", kategori: "Kasbon Tukang (KSB)",
        seksi: "", seksiLabel: "Uang Muka / Kasbon",
        pihak: x.penerima || x.nama || "Pekerja", uraian: x.alasan || x.ket || "Kasbon pekerja",
        debit: 0, kredit: v, status: d.status, files: collectFiles(d)
      });
    });

    // Urutkan kronologis untuk hitung saldo berjalan yang akurat
    rows.sort(function (a, b) {
      return (a.date || "").localeCompare(b.date || "") || a.no.localeCompare(b.no);
    });
    var saldo = 0;
    rows.forEach(function (r, idx) {
      saldo += num(r.debit) - num(r.kredit);
      r.saldo = round(saldo);
      r._idx = idx;
    });
    return rows;
  }

  /* =========================================================
     Modal Helper & Proof Viewer (memakai DAUI.modal bila tersedia)
     ========================================================= */
  var activeFinModal = null;
  function closeModal() {
    if (activeFinModal && activeFinModal.close) {
      var ref = activeFinModal;
      activeFinModal = null;
      try { ref.close(); } catch (e) {}
    }
    var m = document.getElementById("fin-hub-modal");
    if (m) m.remove();
    document.body.style.overflow = "";
  }
  function openModal(title, bodyHtml, footHtml, opts) {
    closeModal();
    opts = opts || {};
    if (window.DAUI && DAUI.modal) {
      var modalEl = null;
      var fullBody = '<div class="fin-ui-body">' + bodyHtml + '</div>' +
        (footHtml ? '<div class="fin-ui-foot">' + footHtml + '</div>' : "");
      DAUI.modal({
        title: title,
        xl: !opts.sm,
        wide: !!opts.sm,
        body: fullBody,
        buttons: [],
        dismiss: true,
        onOpen: function (wrap, closeFn) {
          modalEl = wrap;
          activeFinModal = {
            el: wrap,
            close: function () {
              activeFinModal = null;
              closeFn(false);
            }
          };
        }
      });
      if (modalEl) return modalEl;
    }
    var wrap = document.createElement("div");
    wrap.id = "fin-hub-modal";
    wrap.className = "fin-modal";
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-modal", "true");
    wrap.innerHTML =
      '<div class="fin-modal__card' + (opts.sm ? " fin-modal__card--sm" : "") + '">' +
        '<div class="fin-modal__head">' +
          '<h3>' + esc(title) + '</h3>' +
          '<button type="button" class="btn btn--sm" data-fin-close>Tutup ✕</button>' +
        '</div>' +
        '<div class="fin-modal__body">' + bodyHtml + '</div>' +
        (footHtml ? '<div class="fin-modal__foot">' + footHtml + '</div>' : "") +
      '</div>';
    document.body.appendChild(wrap);
    document.body.style.overflow = "hidden";
    return wrap;
  }

  function openProofLightbox(url, caption) {
    if (!url) return;
    var old = document.getElementById("fin-proof-lb");
    if (old) old.remove();
    var lb = document.createElement("div");
    lb.id = "fin-proof-lb";
    lb.className = "fin-lb no-print";
    lb.setAttribute("role", "dialog");
    lb.setAttribute("aria-modal", "true");
    lb.setAttribute("aria-label", caption || "Pratinjau foto bukti invoice");
    lb.innerHTML =
      '<div class="fin-lb__bar">' +
        '<span class="fin-lb__cap">' + esc(caption || "Foto Bukti Invoice") + '</span>' +
        '<div class="fin-lb__tools">' +
          '<button type="button" class="fin-lb__btn" data-lb="zout" title="Perkecil (-)">−</button>' +
          '<span class="fin-lb__pct" data-lb-pct>100%</span>' +
          '<button type="button" class="fin-lb__btn" data-lb="zin" title="Perbesar (+)">+</button>' +
          '<button type="button" class="fin-lb__btn" data-lb="rot" title="Putar 90°">↻ 90°</button>' +
          '<button type="button" class="fin-lb__btn" data-lb="reset" title="Reset posisi &amp; zoom">Reset</button>' +
          '<a class="fin-lb__btn" href="' + esc(url) + '" target="_blank" rel="noopener" title="Buka di tab baru">Tab Baru ↗</a>' +
          '<button type="button" class="fin-lb__btn fin-lb__btn--close" data-lb="close" title="Tutup (Esc)">Tutup ✕</button>' +
        '</div>' +
      '</div>' +
      '<div class="fin-lb__stage" data-lb-stage>' +
        '<img class="fin-lb__img" src="' + esc(url) + '" alt="' + esc(caption || "Bukti invoice") + '" draggable="false">' +
      '</div>' +
      '<div class="fin-lb__hint">Scroll / tombol + − untuk zoom · Klik &amp; tahan lalu geser (pan) · Klik ganda untuk zoom cepat</div>';
    document.body.appendChild(lb);

    var stage = lb.querySelector("[data-lb-stage]");
    var img = lb.querySelector(".fin-lb__img");
    var pctEl = lb.querySelector("[data-lb-pct]");
    var zoom = 1, rot = 0, panX = 0, panY = 0;
    var dragging = false, sx = 0, sy = 0, ox = 0, oy = 0;

    function applyTf() {
      zoom = Math.max(0.5, Math.min(6, zoom));
      img.style.transform = "translate3d(" + Math.round(panX) + "px," + Math.round(panY) + "px,0) scale(" + zoom.toFixed(3) + ") rotate(" + rot + "deg)";
      if (pctEl) pctEl.textContent = Math.round(zoom * 100) + "%";
      stage.classList.toggle("is-zoomed", zoom > 1.02);
    }
    function closeLb() {
      document.removeEventListener("keydown", onKey);
      if (lb.parentNode) lb.parentNode.removeChild(lb);
    }
    function onKey(e) {
      if (e.key === "Escape") { e.stopPropagation(); closeLb(); }
      else if (e.key === "+" || e.key === "=") { zoom *= 1.25; applyTf(); }
      else if (e.key === "-" || e.key === "_") { zoom /= 1.25; applyTf(); }
      else if (e.key === "0") { zoom = 1; rot = 0; panX = 0; panY = 0; applyTf(); }
    }
    document.addEventListener("keydown", onKey, true);

    lb.addEventListener("click", function (e) {
      var b = e.target.closest("[data-lb]");
      if (!b) return;
      var act = b.getAttribute("data-lb");
      if (act === "close") closeLb();
      else if (act === "zin") { zoom *= 1.3; applyTf(); }
      else if (act === "zout") { zoom /= 1.3; if (zoom <= 1.02) { panX = 0; panY = 0; } applyTf(); }
      else if (act === "rot") { rot = (rot + 90) % 360; applyTf(); }
      else if (act === "reset") { zoom = 1; rot = 0; panX = 0; panY = 0; applyTf(); }
    });

    stage.addEventListener("wheel", function (e) {
      e.preventDefault();
      var factor = e.deltaY < 0 ? 1.18 : (1 / 1.18);
      zoom *= factor;
      if (zoom <= 1.02) { panX = 0; panY = 0; }
      applyTf();
    }, { passive: false });

    stage.addEventListener("dblclick", function () {
      if (zoom > 1.15) { zoom = 1; panX = 0; panY = 0; }
      else { zoom = 2.4; }
      applyTf();
    });

    stage.addEventListener("pointerdown", function (e) {
      if (e.button !== 0) return;
      dragging = true;
      sx = e.clientX; sy = e.clientY;
      ox = panX; oy = panY;
      stage.classList.add("is-panning");
      try { stage.setPointerCapture(e.pointerId); } catch (err) {}
    });
    stage.addEventListener("pointermove", function (e) {
      if (!dragging) return;
      panX = ox + (e.clientX - sx);
      panY = oy + (e.clientY - sy);
      applyTf();
    });
    var endDrag = function () {
      dragging = false;
      stage.classList.remove("is-panning");
    };
    stage.addEventListener("pointerup", endDrag);
    stage.addEventListener("pointercancel", endDrag);
    applyTf();
  }

  function openProofModal(row) {
    if (!row) return;
    var files = row.files || [];
    var metaHtml =
      '<div class="fin-cc-bar" style="margin-bottom:14px">' +
        '<div><strong>' + esc(row.no) + '</strong> · ' + esc(F.date(row.date) || "—") + ' · ' + esc(row.pihak || row.penerima || "—") +
        '<div class="muted small">' + esc(row.uraian || "") + '</div></div>' +
        '<div><strong>' + F.rp(row.kredit || row.debit || row.nilai || 0) + '</strong> ' + (row.unconfirmed ? badge("bad", "Perlu Konfirmasi") : statusBadge(row.status)) + '</div>' +
      '</div>';
    var bodyHtml = metaHtml + (files.length
      ? '<p class="muted small" style="margin:0 0 10px">Klik foto di bawah untuk membuka mode <strong>Zoom &amp; Pan</strong> layar penuh.</p>' +
        '<div class="fin-proof-grid" id="fin-proof-grid">' + files.map(function (f, i) {
          return '<div class="fin-proof-item" data-proof-idx="' + i + '">' +
            '<div class="fin-proof-item__media"><span class="muted small">Memuat bukti…</span></div>' +
            '<div class="fin-proof-item__cap"><strong>' + esc(f.name || ("Lampiran " + (i + 1))) + '</strong><span class="muted small">' + esc(f.type || "") + '</span></div>' +
          '</div>';
        }).join("") + '</div>'
      : '<p class="muted">Dokumen ini belum memiliki lampiran foto atau PDF bukti invoice.</p>');
    var footHtml =
      '<a class="btn btn--sm btn--ghost" href="' + esc(docHref(row.type, row.id)) + '">Buka Dokumen Sumber (' + esc(row.no) + ') →</a>' +
      '<button type="button" class="btn btn--sm btn--primary" data-fin-close>Selesai</button>';
    var modal = openModal("Bukti Invoice — " + row.no, bodyHtml, footHtml, { sm: files.length <= 1 });

    files.forEach(function (f, i) {
      resolveFileUrl(f).then(function (url) {
        var box = modal.querySelector('[data-proof-idx="' + i + '"] .fin-proof-item__media');
        if (!box) return;
        if (!url) { box.innerHTML = '<div class="fin-proof-item__pdf">Berkas tidak ditemukan di server / penyimpanan lokal.</div>'; return; }
        if (isImageMeta(f)) {
          var capTxt = row.no + " · " + (f.name || "Bukti Invoice");
          box.innerHTML = '<button type="button" class="fin-proof-zoombtn" title="Klik untuk Zoom &amp; Pan layar penuh">' +
            '<img src="' + esc(url) + '" alt="' + esc(capTxt) + '" decoding="async">' +
            '<span class="fin-proof-zoomtag">🔍 Zoom &amp; Pan</span>' +
          '</button>';
          var zbtn = box.querySelector(".fin-proof-zoombtn");
          if (zbtn) zbtn.addEventListener("click", function () { openProofLightbox(url, capTxt); });
        } else {
          box.innerHTML = '<div class="fin-proof-item__pdf"><strong>Dokumen PDF / Berkas</strong><p class="small" style="margin:6px 0 12px">' + esc(f.name || "Lampiran") + '</p><a class="btn btn--sm btn--primary" href="' + esc(url) + '" target="_blank" rel="noopener">Buka Berkas ↗</a></div>';
        }
      });
    });
  }

  /* =========================================================
     Progress Loader (%) & Print Helper via body-level DAReport host
     ========================================================= */
  function renderProgressBox(pct, title, detail) {
    var p = Math.max(0, Math.min(100, Math.round(num(pct))));
    return '<div class="fin-prog" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + p + '">' +
      '<div class="fin-prog__head">' +
        '<span class="fin-prog__title">' + esc(title || "Menyiapkan laporan…") + '</span>' +
        '<strong class="fin-prog__pct">' + p + '%</strong>' +
      '</div>' +
      '<div class="fin-prog__track"><div class="fin-prog__fill" style="width:' + p + '%"></div></div>' +
      (detail ? '<div class="fin-prog__detail">' + esc(detail) + '</div>' : "") +
    '</div>';
  }

  function showPrintProgressOverlay(title) {
    var old = document.getElementById("fin-print-prog-ov");
    if (old) old.remove();
    var ov = document.createElement("div");
    ov.id = "fin-print-prog-ov";
    ov.className = "fin-print-prog-ov no-print";
    ov.setAttribute("role", "status");
    ov.setAttribute("aria-live", "polite");
    ov.innerHTML = '<div class="fin-print-prog-card">' + renderProgressBox(5, title || "Menyiapkan PDF…", "Mengumpulkan data & foto bukti…") + '</div>';
    document.body.appendChild(ov);
    return {
      update: function (pct, subTitle, detail) {
        var card = ov.querySelector(".fin-print-prog-card");
        if (card) card.innerHTML = renderProgressBox(pct, subTitle || title || "Menyiapkan PDF…", detail || "");
      },
      close: function () {
        if (ov && ov.parentNode) ov.parentNode.removeChild(ov);
      }
    };
  }

  function preloadImage(url) {
    return new Promise(function (resolve) {
      if (!url) { resolve(false); return; }
      var im = new Image();
      var done = false;
      var finish = function (ok) { if (!done) { done = true; resolve(ok); } };
      im.onload = function () { finish(true); };
      im.onerror = function () { finish(false); };
      setTimeout(function () { finish(false); }, 12000);
      im.src = url;
    });
  }

  async function resolveProofsWithProgress(specs, onProgress, rangeStart, rangeEnd) {
    specs = specs || [];
    var r0 = rangeStart != null ? rangeStart : 5;
    var r1 = rangeEnd != null ? rangeEnd : 95;
    var total = specs.length;
    if (!total) {
      if (onProgress) onProgress(r1, "Tidak ada lampiran foto untuk dimuat (100%)");
      return [];
    }
    var out = new Array(total);
    var resolved = 0;
    var decoded = 0;
    var CONCURRENCY = 6;
    var cursor = 0;
    var mid = r0 + Math.round((r1 - r0) * 0.4);

    function report() {
      if (!onProgress) return;
      var frac1 = total ? (resolved / total) : 1;
      var frac2 = total ? (decoded / total) : 1;
      var pct = Math.round(r0 + (mid - r0) * frac1 + (r1 - mid) * frac2);
      var msg = resolved < total
        ? ("Menyiapkan tautan bukti " + resolved + " / " + total + " (" + pct + "%)")
        : ("Memuat foto bukti " + decoded + " / " + total + " (" + pct + "%)");
      onProgress(pct, msg);
    }

    report();
    await new Promise(function (r) { setTimeout(r, 16); });
    async function worker() {
      while (cursor < total) {
        var idx = cursor++;
        var sp = specs[idx];
        var url = "";
        try { url = await resolveFileUrl(sp.file); } catch (e) { url = ""; }
        var isImg = isImageMeta(sp.file);
        out[idx] = {
          url: url,
          isImg: isImg,
          name: (sp.file && sp.file.name) || "",
          no: sp.no,
          rowId: sp.rowId || "",
          date: sp.date,
          penerima: sp.penerima,
          kategori: sp.kategori,
          nilai: sp.nilai
        };
        resolved++;
        report();
        if (url && isImg) {
          await preloadImage(url);
        }
        decoded++;
        report();
      }
    }
    var workers = [];
    for (var w = 0; w < Math.min(CONCURRENCY, total); w++) workers.push(worker());
    await Promise.all(workers);
    return out;
  }

  function waitArticleImages(art, onProgress) {
    var imgs = Array.prototype.slice.call(art.querySelectorAll("img"));
    if (!imgs.length) {
      if (onProgress) onProgress(100, "Siap membuka dialog cetak PDF");
      return Promise.resolve();
    }
    var total = imgs.length, done = 0;
    return new Promise(function (resolve) {
      var tick = function () {
        done++;
        var pct = Math.min(99, Math.round(80 + (done / total) * 19));
        if (onProgress) onProgress(pct, "Memastikan gambar siap cetak (" + done + " / " + total + ")");
        if (done >= total) {
          if (onProgress) onProgress(100, "Membuka dialog cetak PDF…");
          resolve();
        }
      };
      imgs.forEach(function (im) {
        if (im.complete) { tick(); return; }
        var settled = false;
        var fin = function () { if (!settled) { settled = true; tick(); } };
        im.addEventListener("load", fin, { once: true });
        im.addEventListener("error", fin, { once: true });
        setTimeout(fin, 8000);
      });
    });
  }

  async function printReportArticle(articleHtml, docNo, title, metaStr, signStr, onProgress) {
    var oldHost = document.getElementById("fin-print-host");
    if (oldHost) oldHost.remove();
    var host = document.createElement("div");
    host.id = "fin-print-host";
    host.className = "fin-print-host";
    var art = document.createElement("article");
    art.id = "fin-print-article";
    art.className = "report report--landscape";
    art.setAttribute("data-report-title", title);
    art.setAttribute("data-report-no", docNo);
    art.setAttribute("data-report-date", S.today());
    if (metaStr) art.setAttribute("data-report-meta", metaStr);
    art.setAttribute("data-report-sign", signStr || "Dibuat oleh|Finance;Diperiksa oleh|Site Manager / Team Leader;Disetujui oleh|Head Finance");
    art.innerHTML = articleHtml;
    host.appendChild(art);
    document.body.appendChild(host);
    if (window.DAReport) DAReport.decorate(host);
    await waitArticleImages(art, onProgress);
    if (window.DAReport) {
      DAReport.print(art);
    } else {
      window.print();
    }
  }

  /* =========================================================
     1. TAGIHAN & SCAN NOTA TABS (portal/finance/index.html)
     ========================================================= */
  function initTagihanTabs() {
    var root = document.querySelector('[data-fin="tagihan-tabs"]');
    if (!root) return;
    var panes = document.querySelectorAll("[data-fin-pane]");
    var tabBtns = Array.prototype.slice.call(root.querySelectorAll("[data-fin-tab]"));
    function setTab(name, updateHash) {
      var active = name === "scan" ? "scan" : "tagihan";
      tabBtns.forEach(function (b) {
        var on = b.getAttribute("data-fin-tab") === active;
        b.classList.toggle("is-active", on);
        b.setAttribute("aria-selected", on ? "true" : "false");
        b.setAttribute("tabindex", on ? "0" : "-1");
      });
      panes.forEach(function (p) {
        p.hidden = p.getAttribute("data-fin-pane") !== active;
      });
      if (updateHash) {
        var want = active === "scan" ? "#scan" : "#INV";
        var keepInvEdit = active === "tagihan" && /^#INV:/.test(location.hash);
        if (location.hash !== want && !keepInvEdit) {
          try { history.replaceState(null, "", want); } catch (e) { location.hash = want; }
        }
      }
    }
    root.addEventListener("click", function (e) {
      var b = e.target.closest("[data-fin-tab]");
      if (!b) return;
      setTab(b.getAttribute("data-fin-tab"), true);
    });
    root.addEventListener("keydown", function (e) {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "Home" && e.key !== "End") return;
      var cur = e.target.closest("[data-fin-tab]");
      if (!cur || tabBtns.length < 2) return;
      e.preventDefault();
      var idx = tabBtns.indexOf(cur);
      var next = e.key === "Home" ? 0 : e.key === "End" ? tabBtns.length - 1 : (idx + (e.key === "ArrowRight" ? 1 : -1) + tabBtns.length) % tabBtns.length;
      tabBtns[next].focus();
      setTab(tabBtns[next].getAttribute("data-fin-tab"), true);
    });
    function syncFromHash() {
      var h = decodeURIComponent(location.hash || "").toLowerCase();
      if (h === "#scan" || h.indexOf("#scan") === 0) setTab("scan", false);
      else setTab("tagihan", false);
    }
    window.addEventListener("hashchange", syncFromHash);
    syncFromHash();
  }

  /* =========================================================
     2. PENGELUARAN HUB + PRATINJAU PDF KESELURUHAN PENGELUARAN
     ========================================================= */
  var expPreviewFilter = { from: "", to: "", src: "all", kat: "all", status: "active", photos: true };

  function renderPengeluaranHub() {
    var el = document.querySelector('[data-fin="pengeluaran"]');
    if (!el) return;
    var all = collectExpenses();
    var totAll = 0, totApproved = 0, totPending = 0, cntPending = 0, cntUnconf = 0;
    var totMatAlat = 0, totTukang = 0, totTukangH = 0, totTukangB = 0, totSmkk = 0, totOther = 0, totUnalloc = 0, cntUnalloc = 0;
    all.forEach(function (r) {
      totAll += r.nilai;
      if (r.unconfirmed) cntUnconf++;
      if (r.status === "disetujui") totApproved += r.nilai;
      else { totPending += r.nilai; cntPending++; }
      if (r.unallocated) { totUnalloc += r.nilai; cntUnalloc++; }
      if (r.type === "BYT" || r.type === "MDR" || r.type === "LBR" || r.kategori === "Upah") {
        totTukang += r.nilai;
        if (r.skema === "Borongan (%)" || r.type === "MDR") totTukangB += r.nilai; else totTukangH += r.nilai;
      } else if (r.kategori === "SMKK (K3)") totSmkk += r.nilai;
      else if (r.kategori === "Material" || r.kategori === "Alat") totMatAlat += r.nilai;
      else totOther += r.nilai;
    });

    el.innerHTML =
      '<div class="fin-hub">' +
        '<div class="fin-hub__head">' +
          '<div>' +
            '<h2>Ringkasan Pengeluaran Proyek — ' + esc((S.project() || {}).name || "") + '</h2>' +
            '<p>Mencakup Material &amp; SMKK (BYR), Opname Tukang (BYT), Mandor (MDR), Lembur (LBR), dan Kas Kecil (KAS). Pengeluaran tanpa Kategori RAB tetap masuk ke Total Pengeluaran Pekerjaan.</p>' +
          '</div>' +
          '<div class="fin-hub__actions">' +
            '<a class="btn btn--sm btn--primary" href="#BYR:new">+ Catat Pengeluaran</a>' +
            '<button type="button" class="btn btn--sm" data-fin-exp-pdf>Pratinjau &amp; Cetak PDF</button>' +
            '<button type="button" class="btn btn--sm btn--ghost" data-fin-exp-xlsx>Ekspor Excel</button>' +
            '<a class="btn btn--sm btn--ghost" href="' + esc(S.base() + "finance/#scan") + '">Scan Nota AI →</a>' +
            '<a class="btn btn--sm btn--ghost" href="' + esc(S.base() + "finance/jurnal/") + '">Jurnal Proyek' + (cntUnconf ? ' <span class="badge badge--bad" style="margin-left:4px">' + cntUnconf + ' perlu cek</span>' : '') + '</a>' +
          '</div>' +
        '</div>' +
        '<div class="fin-kpis">' +
          '<div class="fin-kpi fin-kpi--dark"><span class="fin-kpi__label">Total Pengeluaran Pekerjaan</span><span class="fin-kpi__val">' + F.rp(totAll) + '</span><span class="fin-kpi__sub">Disetujui ' + F.rp(totApproved) + (cntPending ? ' · Proses ' + cntPending + ' dok (' + F.rp(totPending) + ')' : '') + '</span></div>' +
          '<div class="fin-kpi"><span class="fin-kpi__label">Material &amp; Alat (BYR)</span><span class="fin-kpi__val">' + F.rp(totMatAlat) + '</span><span class="fin-kpi__sub">Pembelian material &amp; sewa alat</span></div>' +
          '<div class="fin-kpi"><span class="fin-kpi__label">Opname Tukang, Mandor &amp; Lembur</span><span class="fin-kpi__val">' + F.rp(totTukang) + '</span><span class="fin-kpi__sub">Harian &amp; lembur ' + F.rp(totTukangH) + ' · Borongan ' + F.rp(totTukangB) + '</span></div>' +
          '<div class="fin-kpi"><span class="fin-kpi__label">SMKK (K3) &amp; Lainnya</span><span class="fin-kpi__val">' + F.rp(totSmkk + totOther) + '</span><span class="fin-kpi__sub">SMKK: ' + F.rp(totSmkk) + ' · Subkon/Umum/Kas: ' + F.rp(totOther) + '</span></div>' +
          '<div class="fin-kpi' + (cntUnalloc ? ' fin-kpi--warn' : '') + '"><span class="fin-kpi__label">Belum Masuk Kategori RAB</span><span class="fin-kpi__val">' + F.rp(totUnalloc) + '</span><span class="fin-kpi__sub">' + (cntUnalloc ? cntUnalloc + ' transaksi · tetap dihitung di total' : 'Semua sudah teralokasi ke RAB') + '</span></div>' +
        '</div>' +
      '</div>';
  }

  function filterExpenses(list, flt) {
    return list.filter(function (r) {
      if (flt.from && r.date && r.date < flt.from) return false;
      if (flt.to && r.date && r.date > flt.to) return false;
      if (flt.src !== "all" && r.type !== flt.src) return false;
      if (flt.kat !== "all" && r.jenis !== flt.kat) return false;
      if (flt.status === "approved" && r.status !== "disetujui") return false;
      if (flt.status === "unallocated" && !r.unallocated) return false;
      if (flt.status === "unconfirmed" && !r.unconfirmed) return false;
      return true;
    });
  }

  function buildExpenseReportBody(rows, flt, resolvedProofs) {
    var tot = 0, byKat = {}, unallocSum = 0;
    rows.forEach(function (r) {
      tot += r.nilai;
      byKat[r.jenis] = (byKat[r.jenis] || 0) + r.nilai;
      if (r.unallocated) unallocSum += r.nilai;
    });

    var periodeText = (flt.from || flt.to)
      ? ((flt.from ? F.date(flt.from) : "Awal") + " s.d. " + (flt.to ? F.date(flt.to) : "Sekarang"))
      : "Seluruh Periode Proyek";
    var statusText = flt.status === "approved" ? "Hanya Disetujui"
      : flt.status === "unallocated" ? "Belum Dialokasikan ke RAB"
      : flt.status === "unconfirmed" ? "Perlu Konfirmasi (Simpan Sementara)"
      : "Semua Transaksi Aktif";

    var rekapRows = Object.keys(byKat).map(function (k, i) {
      var pct = tot > 0 ? (byKat[k] / tot * 100) : 0;
      return '<tr><td class="ctr">' + (i + 1) + '</td><td>' + esc(k) + '</td><td class="num">' + F.num(byKat[k]) + '</td><td class="num">' + F.num(pct, 1) + '%</td></tr>';
    }).join("");

    var detailRows = rows.map(function (r, i) {
      var buktiTxt = r.files.length ? r.files.length + " lampiran" : "—";
      var stTxt = r.unconfirmed ? "PERLU KONFIRMASI" : statusLabel(r.status);
      return '<tr>' +
        '<td class="ctr">' + (i + 1) + '</td>' +
        '<td style="white-space:nowrap">' + esc(F.dateShort(r.date) || "—") + '</td>' +
        '<td style="white-space:nowrap"><strong>' + esc(r.no) + '</strong>' + (r.noNota ? '<br><span class="small">' + esc(r.noNota) + '</span>' : '') + '</td>' +
        '<td>' + esc(r.kategori) + '</td>' +
        '<td>' + esc(r.seksiLabel) + '</td>' +
        '<td><strong>' + esc(r.penerima) + '</strong><br>' + esc(r.uraian) + '</td>' +
        '<td class="ctr">' + esc(stTxt) + '</td>' +
        '<td class="ctr">' + esc(buktiTxt) + '</td>' +
        '<td class="num">' + F.num(r.nilai) + '</td>' +
      '</tr>';
    }).join("");

    var proofHtml = "";
    if (flt.photos) {
      var imgCards = (resolvedProofs || []).filter(function (p) { return p.url && p.isImg; });
      var pdfNotes = (resolvedProofs || []).filter(function (p) { return p.url && !p.isImg; });
      if (imgCards.length || pdfNotes.length) {
        proofHtml += '<section class="report__proof-section"><h3>Lampiran Foto Bukti Invoice &amp; Opname (' + (imgCards.length + pdfNotes.length) + ' berkas)</h3>';
        if (imgCards.length) {
          proofHtml += '<div class="report__proof-grid">' + imgCards.map(function (p) {
            return '<figure class="report__proof-card">' +
              '<img src="' + esc(p.url) + '" alt="' + esc(p.no) + '">' +
              '<figcaption class="report__proof-meta"><strong>' + esc(p.no) + ' · ' + esc(F.dateShort(p.date)) + ' · ' + F.rp(p.nilai) + '</strong>' +
              esc(p.penerima) + ' — ' + esc(p.kategori) + (p.name ? ' (' + esc(p.name) + ')' : '') + '</figcaption>' +
            '</figure>';
          }).join("") + '</div>';
        }
        if (pdfNotes.length) {
          proofHtml += '<p class="report__note"><strong>Lampiran Non-Gambar (PDF/Dokumen):</strong> ' + pdfNotes.map(function (p) {
            return esc(p.no + " (" + (p.name || "PDF") + ")");
          }).join("; ") + '.</p>';
        }
        proofHtml += '</section>';
      } else {
        proofHtml += '<p class="report__note">Belum ada lampiran foto bukti invoice pada transaksi terpilih.</p>';
      }
    }

    return '<table class="report__kv">' +
        '<tr><th>Periode</th><td>:</td><td>' + esc(periodeText) + '</td></tr>' +
        '<tr><th>Cakupan Status</th><td>:</td><td>' + esc(statusText) + ' (' + rows.length + ' transaksi)</td></tr>' +
        '<tr><th>Total Keseluruhan</th><td>:</td><td><strong>' + F.rp(tot) + '</strong> (termasuk belum alokasi RAB: ' + F.rp(unallocSum) + ')</td></tr>' +
      '</table>' +
      '<h3>1. Rekapitulasi per Jenis Pengeluaran</h3>' +
      '<div class="rtable-wrap"><table class="rtable"><thead><tr><th style="width:6%">No</th><th>Jenis / Kategori</th><th style="width:24%" class="num">Total (Rp)</th><th style="width:14%" class="num">Porsi</th></tr></thead><tbody>' +
        (rekapRows || '<tr><td colspan="4" class="ctr">Belum ada data pengeluaran pada filter ini.</td></tr>') +
      '</tbody><tfoot><tr><td colspan="2" class="num"><strong>TOTAL KESELURUHAN PENGELUARAN</strong></td><td class="num"><strong>' + F.num(tot) + '</strong></td><td class="num"><strong>100,0%</strong></td></tr></tfoot></table></div>' +
      '<h3>2. Rincian Transaksi Pengeluaran Proyek</h3>' +
      '<div class="rtable-wrap"><table class="rtable"><thead><tr>' +
        '<th style="width:4%">No</th><th style="width:9%">Tanggal</th><th style="width:13%">No. Dokumen</th><th style="width:12%">Kategori</th><th style="width:12%">Kategori RAB</th><th>Penerima &amp; Uraian</th><th style="width:8%">Status</th><th style="width:8%">Bukti</th><th style="width:13%" class="num">Nilai (Rp)</th>' +
      '</tr></thead><tbody>' +
        (detailRows || '<tr><td colspan="9" class="ctr">Tidak ada transaksi pengeluaran.</td></tr>') +
      '</tbody><tfoot><tr><td colspan="8" class="num"><strong>TOTAL KESELURUHAN</strong></td><td class="num"><strong>' + F.num(tot) + '</strong></td></tr></tfoot></table></div>' +
      '<p class="report__note"><strong>Terbilang:</strong> ' + esc(cap(F.terbilang(tot))) + '.</p>' +
      proofHtml;
  }

  function openExpensePreviewModal() {
    var filterHtml =
      '<div class="fin-filters" id="fin-exp-flt">' +
        '<label>Dari Tanggal<input type="date" name="from" value="' + esc(expPreviewFilter.from) + '"></label>' +
        '<label>Sampai Tanggal<input type="date" name="to" value="' + esc(expPreviewFilter.to) + '"></label>' +
        '<label>Sumber Dokumen<select name="src">' +
          '<option value="all"' + (expPreviewFilter.src === "all" ? " selected" : "") + '>Semua (BYR + BYT + KAS + MDR + LBR)</option>' +
          '<option value="BYR"' + (expPreviewFilter.src === "BYR" ? " selected" : "") + '>Material, Alat &amp; SMKK (BYR)</option>' +
          '<option value="BYT"' + (expPreviewFilter.src === "BYT" ? " selected" : "") + '>Opname Tukang (BYT)</option>' +
          '<option value="MDR"' + (expPreviewFilter.src === "MDR" ? " selected" : "") + '>Mandor Borongan (MDR)</option>' +
          '<option value="LBR"' + (expPreviewFilter.src === "LBR" ? " selected" : "") + '>Lembur (LBR)</option>' +
          '<option value="KAS"' + (expPreviewFilter.src === "KAS" ? " selected" : "") + '>Kas Kecil (KAS)</option>' +
        '</select></label>' +
        '<label>Jenis / Kategori<select name="kat">' +
          ["all", "Material", "Alat", "Opname Tukang", "SMKK (K3)", "Subkon", "Umum", "Kas Kecil"].map(function (k) {
            return '<option value="' + esc(k) + '"' + (expPreviewFilter.kat === k ? " selected" : "") + '>' + (k === "all" ? "Semua kategori" : esc(k)) + '</option>';
          }).join("") +
        '</select></label>' +
        '<label>Cakupan Status<select name="status">' +
          '<option value="active"' + (expPreviewFilter.status === "active" ? " selected" : "") + '>Semua Aktif (Draf s.d. Disetujui)</option>' +
          '<option value="approved"' + (expPreviewFilter.status === "approved" ? " selected" : "") + '>Hanya Disetujui</option>' +
          '<option value="unallocated"' + (expPreviewFilter.status === "unallocated" ? " selected" : "") + '>Belum Masuk Kategori RAB</option>' +
          '<option value="unconfirmed"' + (expPreviewFilter.status === "unconfirmed" ? " selected" : "") + '>Perlu Konfirmasi (Simpan Sementara)</option>' +
        '</select></label>' +
        '<label class="fin-filters__check"><input type="checkbox" name="photos"' + (expPreviewFilter.photos ? " checked" : "") + '> Sertakan foto bukti invoice di PDF</label>' +
        '<div class="fin-filters__act">' +
          '<button type="button" class="btn btn--sm btn--primary" id="fin-exp-do-search">Cari &amp; Muat Pratinjau</button>' +
        '</div>' +
      '</div>' +
      '<div class="fin-preview-sheet" id="fin-exp-sheet"></div>';

    var footHtml =
      '<span class="muted small" id="fin-exp-preview-meta">Atur filter lalu klik <strong>Cari &amp; Muat Pratinjau</strong>. Di dialog cetak pilih Simpan sebagai PDF (A4 Landscape).</span>' +
      '<span class="btn-row">' +
        '<button type="button" class="btn btn--sm" data-fin-close>Tutup</button>' +
        '<button type="button" class="btn btn--sm btn--primary" id="fin-exp-do-print" disabled>Cetak / Simpan PDF</button>' +
      '</span>';

    var modal = openModal("Pratinjau Keseluruhan Pengeluaran & Opname Tukang (PDF + Foto Bukti)", filterHtml, footHtml);
    var lastPrepared = { html: "", count: 0, ready: false };
    var renderSeq = 0;

    function readFilters() {
      var fltEl = modal.querySelector("#fin-exp-flt");
      if (!fltEl) return;
      expPreviewFilter.from = fltEl.querySelector('[name="from"]').value;
      expPreviewFilter.to = fltEl.querySelector('[name="to"]').value;
      expPreviewFilter.src = fltEl.querySelector('[name="src"]').value;
      expPreviewFilter.kat = fltEl.querySelector('[name="kat"]').value;
      expPreviewFilter.status = fltEl.querySelector('[name="status"]').value;
      expPreviewFilter.photos = !!fltEl.querySelector('[name="photos"]').checked;
    }

    function countUniqueFiles(rows) {
      var seen = {}, n = 0;
      rows.forEach(function (r) {
        (r.files || []).forEach(function (f) {
          var fk = r.id + "::" + (f.fileId || f.url || f.name);
          if (!seen[fk]) { seen[fk] = 1; n++; }
        });
      });
      return n;
    }

    function paintReadyPrompt() {
      readFilters();
      var rows = filterExpenses(collectExpenses(), expPreviewFilter);
      var nFiles = expPreviewFilter.photos ? countUniqueFiles(rows) : 0;
      var tot = rows.reduce(function (a, r) { return a + r.nilai; }, 0);
      var sheet = modal.querySelector("#fin-exp-sheet");
      var printBtn = modal.querySelector("#fin-exp-do-print");
      lastPrepared.ready = false;
      if (printBtn) { printBtn.disabled = true; printBtn.textContent = "Cetak / Simpan PDF"; }
      if (!sheet) return;
      sheet.innerHTML =
        '<div class="fin-exp-prompt">' +
          '<p><strong>' + rows.length + ' transaksi</strong> ditemukan (Total <strong>' + F.rp(tot) + '</strong>)' +
          (expPreviewFilter.photos ? ' · <strong>' + nFiles + ' berkas foto bukti</strong> akan dimuat.' : ' · Tanpa lampiran foto (lebih cepat).') + '</p>' +
          '<p class="muted small" style="margin:6px 0 14px">Atur rentang tanggal, sumber dokumen, atau kategori di atas, lalu klik tombol di bawah untuk mulai memuat pratinjau &amp; PDF.</p>' +
          '<button type="button" class="btn btn--primary" data-exp-start-load>Cari &amp; Muat Pratinjau Sekarang</button>' +
        '</div>';
      var startBtn = sheet.querySelector("[data-exp-start-load]");
      if (startBtn) startBtn.addEventListener("click", refreshPreview);
    }

    function refreshPreview() {
      var seq = ++renderSeq;
      readFilters();
      var rows = filterExpenses(collectExpenses(), expPreviewFilter);
      var sheet = modal.querySelector("#fin-exp-sheet");
      var printBtn = modal.querySelector("#fin-exp-do-print");
      var searchBtn = modal.querySelector("#fin-exp-do-search");
      if (!sheet) return;
      lastPrepared.ready = false;
      if (printBtn) { printBtn.disabled = true; printBtn.textContent = "Memuat… 5%"; }
      if (searchBtn) { searchBtn.disabled = true; searchBtn.textContent = "Memuat… 5%"; }
      sheet.innerHTML = renderProgressBox(5, "Menyiapkan pratinjau (" + rows.length + " transaksi)…", "Mengumpulkan daftar berkas bukti…");

      var specs = [];
      if (expPreviewFilter.photos) {
        var seenDocFile = {};
        rows.forEach(function (r) {
          (r.files || []).forEach(function (f) {
            var fk = r.id + "::" + (f.fileId || f.url || f.name);
            if (seenDocFile[fk]) return;
            seenDocFile[fk] = 1;
            specs.push({ file: f, no: r.no, rowId: r.id, date: r.date, penerima: r.penerima, kategori: r.kategori, nilai: r.nilai });
          });
        });
      }

      // Beri 1 tick agar browser langsung menggambar progress bar 5% sebelum mulai fetch paralel
      setTimeout(function () {
        if (seq !== renderSeq || !sheet.isConnected) return;
        resolveProofsWithProgress(specs, function (pct, detail) {
          if (seq !== renderSeq || !sheet.isConnected) return;
          sheet.innerHTML = renderProgressBox(pct, "Memuat pratinjau laporan & foto bukti…", detail);
          if (printBtn) printBtn.textContent = "Memuat… " + pct + "%";
          if (searchBtn) searchBtn.textContent = "Memuat… " + pct + "%";
        }, 10, 95).then(function (proofs) {
          if (seq !== renderSeq || !sheet.isConnected) return;
          sheet.innerHTML = renderProgressBox(98, "Menyusun tabel & layout A4…", "Hampir selesai…");
          var bodyHtml = buildExpenseReportBody(rows, expPreviewFilter, proofs);
          lastPrepared.html = bodyHtml;
          lastPrepared.count = rows.length;
          lastPrepared.ready = true;
          var pCode = (S.project() || {}).code || "PRJ";
          var docNo = "REKAP-BYR-" + pCode + "-" + S.today().replace(/-/g, "").slice(2);
          sheet.innerHTML =
            '<article class="report report--landscape" data-report-title="LAPORAN KESELURUHAN PENGELUARAN PROYEK" data-report-no="' + esc(docNo) + '" data-report-date="' + esc(S.today()) + '" data-report-sign="Dibuat oleh|Finance;Diperiksa oleh|Site Manager;Disetujui oleh|Head Finance">' +
              bodyHtml +
            '</article>';
          if (window.DAReport) DAReport.decorate(sheet);
          if (printBtn) {
            printBtn.disabled = false;
            printBtn.textContent = "Cetak / Simpan PDF";
          }
          if (searchBtn) {
            searchBtn.disabled = false;
            searchBtn.textContent = "Cari & Muat Pratinjau";
          }
        });
      }, 24);
    }

    modal.querySelector("#fin-exp-flt").addEventListener("change", paintReadyPrompt);
    modal.querySelector("#fin-exp-do-search").addEventListener("click", refreshPreview);
    modal.querySelector("#fin-exp-do-print").addEventListener("click", async function () {
      if (!lastPrepared.ready) return;
      var pCode = (S.project() || {}).code || "PRJ";
      var docNo = "REKAP-BYR-" + pCode + "-" + S.today().replace(/-/g, "").slice(2);
      var ov = showPrintProgressOverlay("Menyiapkan Cetak / Simpan PDF…");
      ov.update(75, "Menyiapkan Cetak / Simpan PDF…", "Menyusun dokumen & foto bukti…");
      try {
        await printReportArticle(lastPrepared.html, docNo, "LAPORAN KESELURUHAN PENGELUARAN PROYEK", "JUMLAH TRANSAKSI|" + lastPrepared.count + " baris", null, function (pct, detail) {
          ov.update(pct, "Menyiapkan Cetak / Simpan PDF…", detail);
        });
      } finally {
        ov.close();
      }
    });
    paintReadyPrompt();
  }

  function exportExpensesExcel() {
    var rows = collectExpenses();
    var pCode = (S.project() || {}).code || "PROYEK";
    var data = [["No", "Tanggal", "No. Dokumen", "Sumber", "Kategori", "Kategori RAB", "Penerima / Vendor", "No. Nota", "Uraian", "Status", "Jumlah Bukti", "Nilai (Rp)"]];
    rows.forEach(function (r, i) {
      data.push([i + 1, r.date, r.no, r.sumber, r.kategori, r.seksiLabel, r.penerima, r.noNota, r.uraian, statusLabel(r.status), r.files.length, r.nilai]);
    });
    if (window.DAXlsx && DAXlsx.download) {
      DAXlsx.download("Pengeluaran-" + pCode + "-" + S.today() + ".xlsx", [{ name: "Pengeluaran_Proyek", rows: data }]);
    } else {
      downloadCsv("Pengeluaran-" + pCode + "-" + S.today() + ".csv", data);
    }
  }

  /* =========================================================
     3. JURNAL PROYEK (portal/finance/jurnal/index.html)
     ========================================================= */
  var jrnState = { from: "", to: "", group: "all", seksi: "all", status: "active", sort: "asc", q: "" };
  var jrnRenderedRows = [];

  function renderJurnalPage() {
    var el = document.querySelector('[data-fin="jurnal"]');
    if (!el) return;
    var all = collectJournalRows();
    var secs = (S.data("rab") || []);

    var filtered = all.filter(function (r) {
      if (jrnState.from && r.date && r.date < jrnState.from) return false;
      if (jrnState.to && r.date && r.date > jrnState.to) return false;
      if (jrnState.group !== "all" && r.katGroup !== jrnState.group) return false;
      if (jrnState.seksi === "_unalloc" && !r.unallocated) return false;
      if (jrnState.seksi !== "all" && jrnState.seksi !== "_unalloc" && r.seksi !== jrnState.seksi) return false;
      if (jrnState.status === "approved" && r.status !== "disetujui") return false;
      if (jrnState.status === "pending" && r.status === "disetujui") return false;
      if (jrnState.status === "unconfirmed" && !r.unconfirmed) return false;
      if (jrnState.q) {
        var q = jrnState.q.toLowerCase();
        var hay = (r.no + " " + r.jenis + " " + r.kategori + " " + r.seksiLabel + " " + r.pihak + " " + r.uraian + " " + (r.noNota || "")).toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });

    // Hitung saldo berjalan sesuai filter agar arus transaksi jelas
    var runSaldo = 0, totDebit = 0, totKredit = 0, withProof = 0, cntUnconf = 0;
    all.forEach(function (r) { if (r.unconfirmed) cntUnconf++; });
    filtered.forEach(function (r) {
      runSaldo += num(r.debit) - num(r.kredit);
      r._runSaldo = round(runSaldo);
      totDebit += num(r.debit);
      totKredit += num(r.kredit);
      if (r.files && r.files.length) withProof++;
    });

    var displayRows = jrnState.sort === "desc" ? filtered.slice().reverse() : filtered.slice();
    jrnRenderedRows = displayRows;

    var secOpts = '<option value="all">Semua kategori RAB</option>' +
      '<option value="_unalloc"' + (jrnState.seksi === "_unalloc" ? " selected" : "") + '>Belum dialokasikan ke RAB</option>' +
      secs.map(function (s) {
        return '<option value="' + esc(s.no) + '"' + (jrnState.seksi === s.no ? " selected" : "") + '>' + esc(s.no + ". " + s.name) + '</option>';
      }).join("");

    var tbody = displayRows.length
      ? displayRows.map(function (r, idx) {
          var jenisTone = r.katGroup === "masuk" ? "ok" : r.katGroup === "smkk" ? "info" : r.katGroup === "tukang" ? "warn" : "neutral";
          var proofCell = r.files && r.files.length
            ? '<button type="button" class="fin-proof-btn" data-fin-jrn-proof="' + idx + '">Lihat (' + r.files.length + ')</button>'
            : '<span class="muted small">Belum ada</span>';
          var secBadge = r.unallocated
            ? '<span class="badge badge--warn">Belum alokasi</span>'
            : '<span class="small">' + esc(r.seksiLabel || "—") + '</span>';
          var statusCell = r.unconfirmed
            ? '<div class="fin-unconf-cell">' +
                '<span class="badge badge--bad">Perlu Konfirmasi</span>' +
                '<div class="fin-unconf-acts">' +
                  '<a class="fin-unconf-link" href="' + esc(docHref(r.type, r.id)) + '">Edit →</a>' +
                  '<button type="button" class="fin-unconf-ok" data-fin-jrn-confirm="' + idx + '" title="Tandai data ini sudah dicek dan terkonfirmasi">✓ Konfirmasi</button>' +
                '</div>' +
              '</div>'
            : statusBadge(r.status);
          return '<tr' + (r.unconfirmed ? ' class="fin-row--unconfirmed"' : '') + '>' +
            '<td style="white-space:nowrap">' + esc(F.dateShort(r.date) || "—") + '</td>' +
            '<td class="fin-table__no"><a href="' + esc(docHref(r.type, r.id)) + '">' + esc(r.no) + '</a></td>' +
            '<td>' + badge(jenisTone, r.jenis) + '<div class="muted small" style="margin-top:3px">' + esc(r.kategori) + '</div></td>' +
            '<td>' + secBadge + '</td>' +
            '<td class="fin-table__desc"><strong>' + esc(r.pihak || "—") + '</strong><span>' + esc(r.uraian || "—") + '</span></td>' +
            '<td class="num' + (r.debit ? ' fin-table__debit' : ' muted') + '">' + (r.debit ? F.rp(r.debit) : "—") + '</td>' +
            '<td class="num' + (r.kredit ? ' fin-table__kredit' : ' muted') + '">' + (r.kredit ? F.rp(r.kredit) : "—") + '</td>' +
            '<td class="num' + (r._runSaldo < 0 ? ' fin-table__neg' : '') + '">' + F.rp(r._runSaldo) + '</td>' +
            '<td>' + statusCell + '</td>' +
            '<td>' + proofCell + '</td>' +
          '</tr>';
        }).join("")
      : '<tr><td colspan="10" class="muted" style="text-align:center;padding:28px">Belum ada transaksi keuangan pada filter ini. Catat pemasukan di Tagihan atau pengeluaran di Pengeluaran &amp; Opname Tukang.</td></tr>';

    var unconfBanner = cntUnconf
      ? '<div class="fin-unconf-banner">' +
          '<span class="badge badge--bad">' + cntUnconf + ' Transaksi Perlu Konfirmasi</span>' +
          '<span>Nota hasil Scan AI yang disimpan sementara berlabel merah di bawah. Klik <strong>Edit →</strong> untuk melengkapi atau <strong>✓ Konfirmasi</strong> bila data sudah benar.</span>' +
          (jrnState.status !== "unconfirmed"
            ? '<button type="button" class="btn btn--sm btn--danger" data-fin-jrn-only-unconf>Tampilkan Hanya Perlu Konfirmasi</button>'
            : '<button type="button" class="btn btn--sm" data-fin-jrn-show-all>Tampilkan Semua</button>') +
        '</div>'
      : "";

    el.innerHTML =
      '<div class="fin-hub">' +
        '<div class="fin-hub__head">' +
          '<div>' +
            '<h2>Jurnal Transaksi &amp; Arus Kas Proyek — ' + esc((S.project() || {}).name || "") + '</h2>' +
            '<p>Buku harian transaksi proyek kronologis per tanggal: pemasukan termin (Debit), pengeluaran material/SMKK/opname tukang/kas kecil (Kredit), saldo berjalan, dan bukti invoice.</p>' +
          '</div>' +
          '<div class="fin-hub__actions">' +
            '<button type="button" class="btn btn--sm btn--primary" data-fin-jrn-pdf>Cetak / Simpan PDF (+ Foto)</button>' +
            '<a class="btn btn--sm" href="' + esc(S.base() + "finance/pengeluaran/") + '">+ Catat Pengeluaran</a>' +
            '<button type="button" class="btn btn--sm btn--ghost" data-fin-jrn-xlsx>Ekspor Excel</button>' +
            '<a class="btn btn--sm btn--ghost" href="' + esc(S.base() + "finance/#scan") + '">Scan Nota AI</a>' +
          '</div>' +
        '</div>' +
        unconfBanner +
        '<div class="fin-kpis fin-kpis--4">' +
          '<div class="fin-kpi"><span class="fin-kpi__label">Total Debit (Masuk)</span><span class="fin-kpi__val" style="color:var(--ok)">' + F.rp(totDebit) + '</span><span class="fin-kpi__sub">Pembayaran termin diterima</span></div>' +
          '<div class="fin-kpi"><span class="fin-kpi__label">Total Kredit (Keluar)</span><span class="fin-kpi__val">' + F.rp(totKredit) + '</span><span class="fin-kpi__sub">Material, SMKK, Tukang, Kas kecil</span></div>' +
          '<div class="fin-kpi fin-kpi--dark"><span class="fin-kpi__label">Saldo Arus Kas Proyek</span><span class="fin-kpi__val">' + F.rp(totDebit - totKredit) + '</span><span class="fin-kpi__sub">' + filtered.length + ' transaksi terfilter</span></div>' +
          '<div class="fin-kpi"><span class="fin-kpi__label">Kelengkapan Bukti Invoice</span><span class="fin-kpi__val">' + withProof + ' / ' + filtered.length + '</span><span class="fin-kpi__sub">' + (filtered.length ? F.num(withProof / filtered.length * 100, 0) + '% memiliki lampiran' : 'Belum ada transaksi') + '</span></div>' +
        '</div>' +
        '<div class="fin-filters" data-fin-jrn-flt>' +
          '<label>Dari Tanggal<input type="date" name="from" value="' + esc(jrnState.from) + '"></label>' +
          '<label>Sampai Tanggal<input type="date" name="to" value="' + esc(jrnState.to) + '"></label>' +
          '<label>Jenis Arus<select name="group">' +
            '<option value="all"' + (jrnState.group === "all" ? " selected" : "") + '>Semua Transaksi</option>' +
            '<option value="masuk"' + (jrnState.group === "masuk" ? " selected" : "") + '>Debit · Pemasukan Termin</option>' +
            '<option value="byr"' + (jrnState.group === "byr" ? " selected" : "") + '>Kredit · Material, Alat &amp; Umum (BYR)</option>' +
            '<option value="tukang"' + (jrnState.group === "tukang" ? " selected" : "") + '>Kredit · Opname Tukang, Mandor &amp; Lembur</option>' +
            '<option value="smkk"' + (jrnState.group === "smkk" ? " selected" : "") + '>Kredit · SMKK (K3)</option>' +
            '<option value="kas"' + (jrnState.group === "kas" ? " selected" : "") + '>Kredit · Kas Kecil (KAS)</option>' +
          '</select></label>' +
          '<label>Kategori RAB<select name="seksi">' + secOpts + '</select></label>' +
          '<label>Status Dokumen<select name="status">' +
            '<option value="active"' + (jrnState.status === "active" ? " selected" : "") + '>Semua Aktif</option>' +
            '<option value="unconfirmed"' + (jrnState.status === "unconfirmed" ? " selected" : "") + '>Perlu Konfirmasi (Merah)</option>' +
            '<option value="approved"' + (jrnState.status === "approved" ? " selected" : "") + '>Hanya Disetujui</option>' +
            '<option value="pending"' + (jrnState.status === "pending" ? " selected" : "") + '>Draf / Proses Persetujuan</option>' +
          '</select></label>' +
          '<label>Urutan Tanggal<select name="sort">' +
            '<option value="asc"' + (jrnState.sort === "asc" ? " selected" : "") + '>Kronologis (Lama → Baru)</option>' +
            '<option value="desc"' + (jrnState.sort === "desc" ? " selected" : "") + '>Terbaru di Atas</option>' +
          '</select></label>' +
          '<label class="fin-filters__search">Cari (No. Transaksi / Vendor / Uraian / Nota)<input type="search" name="q" placeholder="Ketik kata kunci…" value="' + esc(jrnState.q) + '"></label>' +
        '</div>' +
        '<div class="fin-table-wrap">' +
          '<table class="fin-table">' +
            '<thead><tr>' +
              '<th>Tanggal</th><th>No. Transaksi</th><th>Jenis &amp; Kategori</th><th>Kategori RAB</th><th>Uraian &amp; Pihak</th>' +
              '<th class="num">Debit (Masuk)</th><th class="num">Kredit (Keluar)</th><th class="num">Saldo Berjalan</th><th>Status</th><th>Bukti Invoice</th>' +
            '</tr></thead>' +
            '<tbody>' + tbody + '</tbody>' +
            '<tfoot><tr>' +
              '<td colspan="5" class="num">TOTAL (' + filtered.length + ' TRANSAKSI)</td>' +
              '<td class="num">' + F.rp(totDebit) + '</td>' +
              '<td class="num">' + F.rp(totKredit) + '</td>' +
              '<td class="num' + (totDebit - totKredit < 0 ? ' fin-table__neg' : '') + '">' + F.rp(totDebit - totKredit) + '</td>' +
              '<td colspan="2"></td>' +
            '</tr></tfoot>' +
          '</table>' +
        '</div>' +
      '</div>';
  }

  function confirmJournalRow(row) {
    if (!row || !row.id) return;
    var doc = S.docs.get(row.id);
    if (!doc || !doc.data) return;
    if (row.type === "BYR") {
      doc.data.unconfirmed = false;
      doc.history = doc.history || [];
      doc.history.push({ t: S.now(), by: (S.session() || {}).username || "", action: "Dikonfirmasi dari Jurnal Proyek" });
      S.docs.save(doc);
    } else if (row.type === "KAS" && Array.isArray(doc.data.rows) && row.rowIdx != null && doc.data.rows[row.rowIdx]) {
      doc.data.rows[row.rowIdx].unconfirmed = false;
      doc.history = doc.history || [];
      doc.history.push({ t: S.now(), by: (S.session() || {}).username || "", action: "Baris Kas Kecil dikonfirmasi dari Jurnal Proyek" });
      S.docs.save(doc);
    }
    if (S.flush) S.flush().catch(function () {});
    if (window.DAUI && DAUI.toast) DAUI.toast("Transaksi " + row.no + " ditandai sudah terkonfirmasi.", "ok");
    renderJurnalPage();
    renderPengeluaranHub();
  }

  function exportJurnalExcel() {
    var pCode = (S.project() || {}).code || "PROYEK";
    var data = [["Tanggal", "No. Transaksi", "Jenis", "Kategori", "Kategori RAB", "Pihak / Penerima", "Uraian", "Debit (Rp)", "Kredit (Rp)", "Saldo Berjalan (Rp)", "Status", "Jumlah Bukti"]];
    jrnRenderedRows.forEach(function (r) {
      data.push([r.date, r.no, r.jenis, r.kategori, r.seksiLabel, r.pihak, r.uraian, r.debit, r.kredit, r._runSaldo, r.unconfirmed ? "PERLU KONFIRMASI" : statusLabel(r.status), (r.files || []).length]);
    });
    if (window.DAXlsx && DAXlsx.download) {
      DAXlsx.download("Jurnal-Proyek-" + pCode + "-" + S.today() + ".xlsx", [{ name: "Jurnal_Proyek", rows: data }]);
    } else {
      downloadCsv("Jurnal-Proyek-" + pCode + "-" + S.today() + ".csv", data);
    }
  }

  async function printJurnalPdf() {
    var pCode = (S.project() || {}).code || "PRJ";
    var docNo = "JRN-" + pCode + "-" + S.today().replace(/-/g, "").slice(2);
    var ov = showPrintProgressOverlay("Menyiapkan PDF Jurnal Proyek & Foto Bukti…");

    try {
      // Kumpulkan seluruh lampiran unik dari transaksi jurnal terfilter
      var specs = [];
      var seen = {};
      jrnRenderedRows.forEach(function (r) {
        (r.files || []).forEach(function (f) {
          var fk = r.id + "::" + (f.fileId || f.url || f.name);
          if (seen[fk]) return;
          seen[fk] = 1;
          specs.push({
            file: f,
            no: r.no,
            rowId: r.id,
            date: r.date,
            penerima: r.pihak || "—",
            kategori: r.jenis + " · " + r.kategori,
            nilai: r.kredit || r.debit || 0
          });
        });
      });

      var proofs = await resolveProofsWithProgress(specs, function (pct, detail) {
        ov.update(pct, "Menyiapkan PDF Jurnal Proyek & Foto Bukti…", detail);
      }, 5, 80);

      // Peta bukti per dokumen untuk thumbnail langsung di kolom Bukti
      var proofByDoc = {};
      proofs.forEach(function (p) {
        if (!p.rowId) return;
        proofByDoc[p.rowId] = proofByDoc[p.rowId] || [];
        proofByDoc[p.rowId].push(p);
      });

      var totD = 0, totK = 0;
      var rowsHtml = jrnRenderedRows.map(function (r, i) {
        totD += num(r.debit); totK += num(r.kredit);
        var docProofs = proofByDoc[r.id] || [];
        var imgs = docProofs.filter(function (p) { return p.url && p.isImg; });
        var nonImgs = docProofs.filter(function (p) { return p.url && !p.isImg; });
        var buktiCell = "—";
        if (imgs.length) {
          buktiCell = '<div class="jrn-pdf-thumb-wrap">' +
            '<img class="jrn-pdf-thumb" src="' + esc(imgs[0].url) + '" alt="Bukti ' + esc(r.no) + '">' +
            (imgs.length > 1 ? '<span class="jrn-pdf-thumb__more">+' + (imgs.length - 1) + ' foto</span>' : '') +
          '</div>';
        } else if (nonImgs.length) {
          buktiCell = '<span class="small">PDF (' + nonImgs.length + ')</span>';
        }
        var unconfTag = r.unconfirmed ? '<br><strong style="color:#b71c1c">[PERLU KONFIRMASI]</strong>' : '';
        return '<tr>' +
          '<td class="ctr">' + (i + 1) + '</td>' +
          '<td style="white-space:nowrap">' + esc(F.dateShort(r.date) || "—") + '</td>' +
          '<td style="white-space:nowrap">' + esc(r.no) + unconfTag + '</td>' +
          '<td>' + esc(r.jenis + " · " + r.kategori) + '</td>' +
          '<td>' + esc(r.seksiLabel || "—") + '</td>' +
          '<td><strong>' + esc(r.pihak || "—") + '</strong> — ' + esc(r.uraian || "") + '</td>' +
          '<td class="num">' + (r.debit ? F.num(r.debit) : "—") + '</td>' +
          '<td class="num">' + (r.kredit ? F.num(r.kredit) : "—") + '</td>' +
          '<td class="num">' + F.num(r._runSaldo) + '</td>' +
          '<td class="ctr">' + buktiCell + '</td>' +
        '</tr>';
      }).join("");

      // Galeri foto bukti invoice ukuran jelas di bawah tabel jurnal
      var imgCards = proofs.filter(function (p) { return p.url && p.isImg; });
      var pdfNotes = proofs.filter(function (p) { return p.url && !p.isImg; });
      var proofGallery = "";
      if (imgCards.length || pdfNotes.length) {
        proofGallery += '<section class="report__proof-section"><h3>Lampiran Foto Bukti Invoice Jurnal Proyek (' + (imgCards.length + pdfNotes.length) + ' berkas)</h3>';
        if (imgCards.length) {
          proofGallery += '<div class="report__proof-grid">' + imgCards.map(function (p) {
            return '<figure class="report__proof-card">' +
              '<img src="' + esc(p.url) + '" alt="' + esc(p.no) + '">' +
              '<figcaption class="report__proof-meta"><strong>' + esc(p.no) + ' · ' + esc(F.dateShort(p.date)) + ' · ' + F.rp(p.nilai) + '</strong>' +
              esc(p.penerima) + ' — ' + esc(p.kategori) + (p.name ? ' (' + esc(p.name) + ')' : '') + '</figcaption>' +
            '</figure>';
          }).join("") + '</div>';
        }
        if (pdfNotes.length) {
          proofGallery += '<p class="report__note"><strong>Lampiran Non-Gambar (PDF/Dokumen):</strong> ' + pdfNotes.map(function (p) {
            return esc(p.no + " (" + (p.name || "PDF") + ")");
          }).join("; ") + '.</p>';
        }
        proofGallery += '</section>';
      }

      var periode = (jrnState.from || jrnState.to) ? ((jrnState.from ? F.date(jrnState.from) : "Awal") + " s.d. " + (jrnState.to ? F.date(jrnState.to) : "Sekarang")) : "Seluruh Periode";
      var html =
        '<table class="report__kv"><tr><th>Periode Jurnal</th><td>:</td><td>' + esc(periode) + '</td></tr>' +
        '<tr><th>Total Debit / Kredit</th><td>:</td><td>Masuk ' + F.rp(totD) + ' · Keluar ' + F.rp(totK) + ' · <strong>Saldo ' + F.rp(totD - totK) + '</strong></td></tr></table>' +
        '<div class="rtable-wrap"><table class="rtable"><thead><tr>' +
          '<th style="width:4%">No</th><th style="width:8%">Tanggal</th><th style="width:12%">No. Transaksi</th><th style="width:12%">Jenis &amp; Kategori</th><th style="width:10%">Kategori RAB</th><th>Uraian &amp; Pihak</th><th style="width:10%" class="num">Debit (Rp)</th><th style="width:10%" class="num">Kredit (Rp)</th><th style="width:10%" class="num">Saldo (Rp)</th><th style="width:9%">Foto Bukti</th>' +
        '</tr></thead><tbody>' + (rowsHtml || '<tr><td colspan="10" class="ctr">Tidak ada transaksi.</td></tr>') + '</tbody>' +
        '<tfoot><tr><td colspan="6" class="num"><strong>TOTAL JURNAL</strong></td><td class="num"><strong>' + F.num(totD) + '</strong></td><td class="num"><strong>' + F.num(totK) + '</strong></td><td class="num"><strong>' + F.num(totD - totK) + '</strong></td><td></td></tr></tfoot></table></div>' +
        proofGallery;

      await printReportArticle(html, docNo, "JURNAL TRANSAKSI & ARUS KAS PROYEK", "PERIODE|" + periode + ";TRANSAKSI|" + jrnRenderedRows.length + " baris", null, function (pct, detail) {
        ov.update(pct, "Menyiapkan PDF Jurnal Proyek & Foto Bukti…", detail);
      });
    } finally {
      ov.close();
    }
  }

  function downloadCsv(filename, rows) {
    var csv = "\uFEFF" + rows.map(function (r) {
      return r.map(function (c) { return '"' + String(c == null ? "" : c).replace(/"/g, '""') + '"'; }).join(",");
    }).join("\r\n");
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  /* =========================================================
     Event Wiring & Reactive Refresh
     ========================================================= */
  document.addEventListener("click", function (e) {
    if (e.target.closest("[data-fin-close]") || (e.target.id === "fin-hub-modal")) { closeModal(); return; }
    if (e.target.closest("[data-fin-exp-pdf]")) { openExpensePreviewModal(); return; }
    if (e.target.closest("[data-fin-exp-xlsx]")) { exportExpensesExcel(); return; }
    if (e.target.closest("[data-fin-jrn-xlsx]")) { exportJurnalExcel(); return; }
    if (e.target.closest("[data-fin-jrn-pdf]")) { printJurnalPdf(); return; }
    if (e.target.closest("[data-fin-jrn-only-unconf]")) { jrnState.status = "unconfirmed"; renderJurnalPage(); return; }
    if (e.target.closest("[data-fin-jrn-show-all]")) { jrnState.status = "active"; renderJurnalPage(); return; }
    var cb = e.target.closest("[data-fin-jrn-confirm]");
    if (cb) {
      var cIdx = +cb.getAttribute("data-fin-jrn-confirm");
      if (jrnRenderedRows[cIdx]) confirmJournalRow(jrnRenderedRows[cIdx]);
      return;
    }
    var pb = e.target.closest("[data-fin-jrn-proof]");
    if (pb) {
      var idx = +pb.getAttribute("data-fin-jrn-proof");
      if (jrnRenderedRows[idx]) openProofModal(jrnRenderedRows[idx]);
    }
  });

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && document.getElementById("fin-hub-modal")) closeModal();
  });

  var qTmr = null;
  function handleJrnFilterChange(e) {
    var flt = e.target.closest("[data-fin-jrn-flt]");
    if (!flt) return;
    var nm = e.target.getAttribute("name");
    if (!nm) return;
    jrnState[nm] = e.target.value;
    if (nm === "q") {
      clearTimeout(qTmr);
      var caret = e.target.selectionStart;
      qTmr = setTimeout(function () {
        renderJurnalPage();
        var inp = document.querySelector('[data-fin-jrn-flt] [name="q"]');
        if (inp) { inp.focus(); try { inp.setSelectionRange(caret, caret); } catch (err) {} }
      }, 180);
    } else {
      renderJurnalPage();
    }
  }
  document.addEventListener("change", handleJrnFilterChange);
  document.addEventListener("input", function (e) {
    if (e.target.closest("[data-fin-jrn-flt]") && e.target.getAttribute("name") === "q") handleJrnFilterChange(e);
  });

  function renderAll() {
    var editing = /^[A-Z]+:/.test(decodeURIComponent(location.hash.slice(1)));
    var pEl = document.querySelector('[data-fin="pengeluaran"]');
    if (pEl) { pEl.hidden = editing; if (!editing) renderPengeluaranHub(); }
    var jEl = document.querySelector('[data-fin="jurnal"]');
    if (jEl) renderJurnalPage();
  }

  var tmr = null;
  function schedule() { clearTimeout(tmr); tmr = setTimeout(renderAll, 140); }

  window.addEventListener("hashchange", renderAll);
  document.addEventListener("DOMContentLoaded", function () {
    initTagihanTabs();
    S.ready().then(function () { setTimeout(renderAll, 40); });
    S.on("docs", schedule);
    S.on("data", schedule);
  });

  window.DAFinanceHub = {
    collectExpenses: collectExpenses,
    collectJournalRows: collectJournalRows,
    filterExpenses: filterExpenses
  };
})();
