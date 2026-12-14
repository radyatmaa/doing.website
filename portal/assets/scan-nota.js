/* =========================================================
   do/ing architecture — Scan Nota & Invoice (AI)
   - Upload batch / foto kamera HP (resize warna ~1500px JPEG q=0.85)
   - Zoom mulus (50%–400%, scroll wheel, klik ganda) + Hand Pan (drag mouse & sentuh)
   - Navigasi Batch cepat: Prev / Next, lompat ke nota #, filter status,
     dan mempertahankan posisi scroll daftar antrean (.sn-queue) saat pindah nota
   - Pindai Semua (Batch) dengan gerbang Approval wajib dari penginput sebelum simpan ke portal
   - Ekspor Excel (.xlsx 2 lembar) & CSV + 1-Klik / Batch simpan ke BYR, KAS, atau PNR
   ========================================================= */
(function () {
  "use strict";

  var S = window.DAStore;
  if (!S) return;
  var F = S.fmt || {};
  var esc = F.esc || function (x) {
    return String(x == null ? "" : x).replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
    });
  };
  var rp = function (n) { return F.rp ? F.rp(n || 0) : "Rp " + Math.round(+n || 0).toLocaleString("id-ID"); };
  var nf = function (n, d) { return F.num ? F.num(n || 0, d) : String(n || 0); };
  var r2 = function (x) { return Math.round((+x || 0) * 100) / 100; };

  function $(s, r) { return (r || document).querySelector(s); }
  function toast(m, t, o) { if (window.DAUI && DAUI.toast) DAUI.toast(m, t || "info", o || {}); }
  function getCsrf() {
    if (window.DAPortal && DAPortal.csrf) return DAPortal.csrf();
    try { return sessionStorage.getItem("da_csrf") || ""; } catch (e) { return ""; }
  }
  function uid() { return "sn-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7); }
  function norm(s) { return String(s || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, " "); }

  var KAS_KAT = ["Material kecil", "Transport & BBM", "Konsumsi lapangan", "Alat kerja kecil", "Upah harian lepas", "Administrasi & fotokopi", "Iuran lingkungan / parkir", "Lain-lain"];
  var BYR_KAT = ["Material", "Alat", "SMKK (K3)", "Subkon", "Umum"];

  /* =========================================================
     1. CLIENT-SIDE COLOR IMAGE PREPROCESSOR (~1500px JPEG q=0.85)
     ========================================================= */
  function preprocessReceipt(file) {
    return new Promise(function (resolve, reject) {
      if (!file || !/^image\//i.test(file.type || "")) {
        return reject(new Error("Berkas harus berupa gambar foto nota (JPG, PNG, WebP)."));
      }
      var origUrl = URL.createObjectURL(file);
      var img = new Image();
      img.onerror = function () {
        URL.revokeObjectURL(origUrl);
        reject(new Error("Gagal memuat gambar: " + (file.name || "nota")));
      };
      img.onload = function () {
        URL.revokeObjectURL(origUrl);
        var w = img.naturalWidth || img.width || 1;
        var h = img.naturalHeight || img.height || 1;
        var MAX_EDGE = 1500;
        var scale = Math.min(1, MAX_EDGE / Math.max(w, h));
        var tw = Math.max(1, Math.round(w * scale));
        var th = Math.max(1, Math.round(h * scale));
        var cv = document.createElement("canvas");
        cv.width = tw; cv.height = th;
        var ctx = cv.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, tw, th);
        ctx.drawImage(img, 0, 0, tw, th);
        var dataUrl = cv.toDataURL("image/jpeg", 0.85);
        var b64 = dataUrl.split(",")[1] || "";
        cv.toBlob(function (blob) {
          if (!blob) return reject(new Error("Gagal mengompresi foto nota."));
          var baseName = (file.name || "nota.jpg").replace(/\.[^.]+$/, "") + ".jpg";
          var previewUrl = URL.createObjectURL(blob);
          resolve({
            blob: blob, base64: b64, mimeType: "image/jpeg", previewUrl: previewUrl,
            fileName: baseName, origSize: file.size || 0, compSize: blob.size || 0, width: tw, height: th
          });
        }, "image/jpeg", 0.85);
      };
      img.src = origUrl;
    });
  }

  /* =========================================================
     2. DETERMINISTIC LIVE MATH VALIDATOR
     ========================================================= */
  function validateData(d) {
    if (!d) return { computed: 0, extracted: 0, totalDiff: 0, totalMismatch: false, rowIssues: 0, needsReview: true, warnings: [] };
    var items = Array.isArray(d.items) ? d.items : [];
    var computed = 0, rowIssues = 0, warnings = [];
    items.forEach(function (it, idx) {
      var q = +it.qty || 0, up = +it.unit_price || 0, sub = +it.subtotal || 0;
      var exp = r2(q * up);
      var diff = r2(sub - exp);
      var mis = q > 0 && up > 0 && Math.abs(diff) > Math.max(100, 0.01 * exp);
      it.expected = exp;
      it.row_mismatch = mis;
      it.row_note = mis ? ("Qty × Harga = " + rp(exp) + " ≠ Subtotal " + rp(sub)) : "";
      if (mis) {
        rowIssues++;
        warnings.push("Baris #" + (idx + 1) + " (" + (it.name || "Item") + "): " + it.row_note);
      }
      computed += sub;
    });
    computed = r2(computed);
    var extracted = r2(+d.extracted_total || 0);
    var totalDiff = r2(extracted - computed);
    var totalMismatch = extracted > 0 && computed > 0 && Math.abs(totalDiff) > Math.max(100, 0.005 * computed);
    if (totalMismatch) {
      warnings.push("Total tertera (" + rp(extracted) + ") berbeda dengan jumlah rincian (" + rp(computed) + ") — selisih " + rp(Math.abs(totalDiff)) + ".");
    } else if (extracted <= 0 && computed > 0) {
      warnings.push("Total grand total belum diisi/terbaca; nilai terhitung " + rp(computed) + " akan dipakai.");
    }
    if (!items.length) warnings.push("Belum ada baris item.");
    if (!String(d.vendor_name || "").trim()) warnings.push("Nama toko/vendor belum diisi.");
    d.computed_total = computed;
    d.total_diff = totalDiff;
    d.total_mismatch = totalMismatch;
    d.row_issues = rowIssues;
    d.needs_review = totalMismatch || rowIssues > 0 || !items.length || !String(d.vendor_name || "").trim();
    d.warnings = warnings;
    return {
      computed: computed, extracted: extracted, totalDiff: totalDiff,
      totalMismatch: totalMismatch, rowIssues: rowIssues, needsReview: d.needs_review, warnings: warnings
    };
  }

  /* =========================================================
     3. MASTER VENDOR & PROJECT LOOKUPS
     ========================================================= */
  function findMasterVendor(name) {
    var q = norm(name);
    if (!q || q.length < 3) return null;
    var list = S.docs.list({ type: "VND", scope: "global" });
    var best = null, bestSc = 0;
    list.forEach(function (v) {
      var vn = norm(v.data && v.data.nama);
      if (!vn) return;
      if (vn === q) { best = v; bestSc = 100; return; }
      var sc = 0;
      if (vn.indexOf(q) >= 0 || q.indexOf(vn) >= 0) sc += 50;
      q.split(" ").forEach(function (t) { if (t.length >= 3 && vn.indexOf(t) >= 0) sc += 15; });
      if (sc > bestSc) { bestSc = sc; best = v; }
    });
    return bestSc >= 30 ? best : null;
  }

  function rabSections(code) {
    return (S.data("rab", code) || []).map(function (s) {
      return { value: s.no, label: s.no + ". " + s.name };
    });
  }

  function rabItemsFlat(code) {
    var out = [];
    (S.data("rab", code) || []).forEach(function (s) {
      (s.subs || []).forEach(function (b) {
        (b.items || []).forEach(function (it) {
          out.push({
            wbs: it.wbs,
            label: it.wbs + " — " + (b.no !== "-" && b.name ? b.name + " › " : "") + (it.group ? "[" + it.group + "] " : "") + String(it.name || "").replace(/^-\s*/, "")
          });
        });
      });
    });
    return out;
  }

  function approvedPOs(code) {
    return S.docs.list({ type: "PO", project: code, where: function (d) { return d.status === "disetujui"; } });
  }

  function draftKasDocs(code) {
    return S.docs.list({ type: "KAS", project: code, where: function (d) { return d.status === "draf" || d.status === "dikembalikan"; } })
      .sort(function (a, b) { return (b.seq || 0) - (a.seq || 0); });
  }

  /* =========================================================
     4. EXPORT EXCEL (.XLSX) & CSV
     ========================================================= */
  function buildExportData(entries) {
    var sumRows = [["No", "Berkas", "Toko / Vendor", "Tanggal", "No. Nota / Invoice", "Pelanggan", "Status Bayar", "Metode Bayar", "Jml Item", "Total Tertera (Rp)", "Total Hitungan (Rp)", "Selisih (Rp)", "Approval Penginput", "Dokumen Portal"]];
    var itemRows = [["No Nota", "Berkas", "Toko / Vendor", "Tanggal", "No. Invoice", "No Baris", "Qty", "Satuan", "Nama Barang / Material", "Harga Satuan (Rp)", "Subtotal (Rp)", "Cek Matematika"]];

    entries.forEach(function (e, idx) {
      if (!e.data) return;
      var d = e.data;
      validateData(d);
      var docRef = e.savedDoc ? (e.savedDoc.type + " " + e.savedDoc.no) : "";
      sumRows.push([
        idx + 1, e.fileName, d.vendor_name || "", d.date || "", d.invoice_no || "", d.customer || "",
        d.payment_status || "", d.payment_method || "", (d.items || []).length,
        +d.extracted_total || 0, +d.computed_total || 0, +d.total_diff || 0,
        e.approved ? "DISETUJUI" : "MENUNGGU", docRef
      ]);
      (d.items || []).forEach(function (it, ri) {
        itemRows.push([
          idx + 1, e.fileName, d.vendor_name || "", d.date || "", d.invoice_no || "", ri + 1,
          +it.qty || 0, it.unit || "", it.name || "", +it.unit_price || 0, +it.subtotal || 0,
          it.row_mismatch ? ("SELISIH: " + it.row_note) : "OK"
        ]);
      });
    });
    return { sumRows: sumRows, itemRows: itemRows };
  }

  function exportEntries(entries, format) {
    var ready = entries.filter(function (e) { return !!e.data; });
    if (!ready.length) { toast("Belum ada nota yang selesai dipindai untuk diekspor.", "warn"); return; }
    var ex = buildExportData(ready);
    var pCode = (S.current && S.current()) || "portal";
    var base = "ekstraksi-nota-" + String(pCode).toLowerCase() + "-" + (S.today ? S.today() : "export");
    if (format === "csv") {
      if (window.DAImport && DAImport.csv && DAImport.download) {
        DAImport.download(base + "-rincian.csv", DAImport.csv(ex.itemRows));
        toast("CSV rincian " + ready.length + " nota diunduh.", "ok");
      }
      return;
    }
    if (!window.DAXlsx) { toast("Modul Excel belum termuat. Muat ulang halaman.", "bad"); return; }
    DAXlsx.download(base + ".xlsx", [
      { name: "Ringkasan_Nota", rows: ex.sumRows, widths: [5, 22, 28, 12, 16, 20, 12, 14, 9, 18, 18, 15, 16, 18] },
      { name: "Rincian_Item", rows: ex.itemRows, widths: [8, 20, 26, 12, 16, 8, 9, 10, 38, 16, 16, 28] }
    ]);
    toast("Excel (.xlsx) " + ready.length + " nota berhasil diunduh.", "ok");
  }

  /* =========================================================
     5. PUSH TO PORTAL (BYR / KAS / PNR + ATTACH PHOTO)
     ========================================================= */
  function itemizedSummary(d) {
    var head = [];
    if (d.invoice_no) head.push("No. Nota: " + d.invoice_no);
    if (d.payment_method) head.push("Bayar: " + d.payment_method);
    if (d.payment_status) head.push("Status: " + d.payment_status);
    var lines = (d.items || []).map(function (it, i) {
      return (i + 1) + ". " + (it.name || "Item") + " (" + nf(it.qty, it.qty % 1 ? 2 : 0) + (it.unit ? " " + it.unit : "") + " × " + rp(it.unit_price) + " = " + rp(it.subtotal) + ")";
    });
    return (head.length ? head.join(" · ") + "\n" : "") + lines.join("\n") + (d.notes ? "\nCatatan: " + d.notes : "");
  }

  async function uploadReceiptAttachment(entry, projCode) {
    if (!entry.blob || !window.DAFiles || !DAFiles.put) return null;
    try {
      return await DAFiles.put(entry.blob, {
        name: entry.fileName || "nota.jpg",
        type: entry.mimeType || "image/jpeg",
        project: projCode,
        w: entry.width,
        h: entry.height,
        origSize: entry.origSize,
        caption: "Scan nota " + ((entry.data && entry.data.vendor_name) || "")
      });
    } catch (err) {
      return null;
    }
  }

  function flushSafe() {
    if (!S.flushPending) return Promise.resolve();
    return S.flushPending().catch(function () { return null; });
  }

  async function pushToPortal(entry, cfg) {
    var d = entry.data;
    if (!d) throw new Error("Nota belum dipindai.");
    if (!entry.approved) throw new Error("Setujui hasil scan (Approve) terlebih dahulu sebelum menyimpan ke portal.");
    validateData(d);
    var proj = cfg.project || (S.current && S.current()) || "";
    if (!proj || !S.projects.get(proj)) throw new Error("Pilih proyek tujuan terlebih dahulu.");

    var grand = (+d.computed_total > 0) ? +d.computed_total : (+d.extracted_total || 0);
    if (!(grand > 0) && cfg.mode !== "PNR") throw new Error("Nilai total nota harus lebih dari Rp 0.");

    if (cfg.registerVendor && d.vendor_name && !findMasterVendor(d.vendor_name)) {
      S.docs.create("VND", {
        data: {
          nama: d.vendor_name,
          jenis: "Supplier",
          catatan: "Didaftarkan otomatis dari Scan Nota AI (" + (d.date || S.today()) + ")"
        }
      }, { pattern: "VND-{nnn}", note: "Dari Scan Nota AI" });
      await flushSafe();
    }

    var fileMeta = cfg.attachPhoto ? await uploadReceiptAttachment(entry, proj) : null;
    var filesArr = fileMeta ? [fileMeta] : [];
    var notaDate = (d.date && /^\d{4}-\d{2}-\d{2}$/.test(d.date)) ? d.date : S.today();

    if (cfg.mode === "BYR") {
      var byrData = {
        date: notaDate,
        kategori: cfg.byrKategori || "Material",
        po: cfg.byrPo || "",
        uph: "",
        seksi: cfg.byrSeksi || "",
        wbs: cfg.byrWbs || "",
        penerima: d.vendor_name || "Toko Bangunan",
        noNota: d.invoice_no || "",
        nilai: Math.round(grand),
        ket: itemizedSummary(d),
        bukti: filesArr
      };
      var byrDoc = S.docs.create("BYR", { data: byrData }, { project: proj, pattern: "BYR-{S}-{nnn}", note: "Disetujui penginput dari Scan Nota AI" });
      await flushSafe();
      S.audit("Scan Nota → BYR", byrDoc.no + " · " + byrData.penerima + " · " + rp(byrData.nilai));
      return { type: "BYR", no: byrDoc.no, id: byrDoc.id, href: S.base() + "finance/pengeluaran/#BYR:" + encodeURIComponent(byrDoc.id) };
    }

    if (cfg.mode === "KAS") {
      var kasKat = cfg.kasKategori || "Material kecil";
      var kasWbs = cfg.kasWbs || "";
      var splitRows = cfg.kasSplitItems && (d.items || []).length > 1;
      var newRows = splitRows
        ? d.items.map(function (it) {
            return {
              tgl: notaDate,
              uraian: (d.vendor_name ? d.vendor_name + " — " : "") + (it.name || "Item") + (it.qty ? " (" + nf(it.qty, it.qty % 1 ? 2 : 0) + (it.unit ? " " + it.unit : "") + ")" : ""),
              kategori: kasKat,
              wbs: kasWbs,
              nilai: Math.round(+it.subtotal || 0),
              bukti: d.invoice_no || ""
            };
          })
        : [{
            tgl: notaDate,
            uraian: (d.vendor_name || "Belanja toko") + " (" + (d.items || []).map(function (x) { return x.name; }).slice(0, 3).join(", ") + ((d.items || []).length > 3 ? ", dst." : "") + ")",
            kategori: kasKat,
            wbs: kasWbs,
            nilai: Math.round(grand),
            bukti: d.invoice_no || ""
          }];

      var kasDoc = null;
      if (cfg.kasDocId && cfg.kasDocId !== "__new__") kasDoc = S.docs.get(cfg.kasDocId, proj);
      if (kasDoc) {
        kasDoc.data.rows = (kasDoc.data.rows || []).concat(newRows);
        if (fileMeta) kasDoc.data.foto = (kasDoc.data.foto || []).concat([fileMeta]);
        var totK = kasDoc.data.rows.reduce(function (a, r) { return a + (+r.nilai || 0); }, 0);
        kasDoc.data.keluar = totK;
        kasDoc.data.saldo = (+kasDoc.data.saldoAwal || 0) + (+kasDoc.data.isi || 0) - totK;
        kasDoc.data.minta = Math.max(0, (+kasDoc.data.plafon || 0) - kasDoc.data.saldo);
        kasDoc.history.push({ t: S.now(), by: (S.session() || {}).username || "", action: "Tambah nota AI (disetujui)", note: (d.vendor_name || "") + " · " + rp(grand) });
        S.docs.save(kasDoc);
      } else {
        var prev = S.docs.list({ type: "KAS", project: proj }).sort(function (a, b) { return (b.seq || 0) - (a.seq || 0); })[0];
        var saldoAwal = prev ? (+prev.data.saldo || 0) : 0;
        var plafon = prev ? (+prev.data.plafon || 5000000) : 5000000;
        var totNew = newRows.reduce(function (a, r) { return a + (+r.nilai || 0); }, 0);
        var endD = new Date(notaDate + "T00:00:00"); endD.setDate(endD.getDate() + 6);
        kasDoc = S.docs.create("KAS", {
          data: {
            pemegang: (S.session() || {}).name || "",
            dari: notaDate, sampai: endD.toISOString().slice(0, 10),
            plafon: plafon, saldoAwal: saldoAwal, isi: 0,
            rows: newRows, foto: filesArr,
            keluar: totNew, saldo: saldoAwal - totNew, minta: Math.max(0, plafon - (saldoAwal - totNew)),
            catatan: "Dibuat dari Scan Nota AI (" + (d.vendor_name || "") + ")"
          }
        }, { project: proj, pattern: "KAS-{S}-{nn}", note: "Disetujui penginput dari Scan Nota AI" });
      }
      await flushSafe();
      S.audit("Scan Nota → KAS", kasDoc.no + " · " + rp(grand));
      return { type: "KAS", no: kasDoc.no, id: kasDoc.id, href: S.base() + "finance/kas-kecil/#KAS:" + encodeURIComponent(kasDoc.id) };
    }

    if (cfg.mode === "PNR") {
      if (!cfg.pnrPo) throw new Error("Pilih Purchase Order (PO) yang sudah disetujui untuk membuat Penerimaan Barang (PNR).");
      var po = S.docs.get(cfg.pnrPo, proj);
      if (!po) throw new Error("PO tidak ditemukan pada proyek ini.");
      var pnrItems = (d.items || []).map(function (it) {
        var poMatch = (po.data.items || []).filter(function (pi) {
          var a = norm(pi.nama), b = norm(it.name);
          return a && b && (a.indexOf(b) >= 0 || b.indexOf(a) >= 0);
        })[0];
        return {
          kode: (poMatch && poMatch.kode) || "",
          nama: (poMatch && poMatch.nama) || it.name || "Material",
          sat: it.unit || (poMatch && poMatch.sat) || "Pcs",
          volPesan: poMatch ? (+poMatch.vol || 0) : (+it.qty || 0),
          sebelumnya: 0,
          volTerima: +it.qty || 0,
          sisa: 0,
          kondisi: "Baik"
        };
      });
      if (!pnrItems.length) throw new Error("Minimal satu item barang diperlukan untuk PNR.");
      var pnrDoc = S.docs.create("PNR", {
        data: {
          po: po.id, date: notaDate, items: pnrItems, itemsInit: true, foto: filesArr,
          catatan: "Dari Scan Nota/Surat Jalan AI — " + (d.vendor_name || po.data.vendor || "") + (d.invoice_no ? " (No. " + d.invoice_no + ")" : "")
        }
      }, { project: proj, pattern: "PNR-{S}-{nnn}", note: "Disetujui penginput dari Scan Nota AI" });
      await flushSafe();
      S.audit("Scan Nota → PNR", pnrDoc.no + " · " + po.no + " · " + pnrItems.length + " item");
      return { type: "PNR", no: pnrDoc.no, id: pnrDoc.id, href: S.base() + "pengadaan/#PNR:" + encodeURIComponent(pnrDoc.id) };
    }

    throw new Error("Mode tujuan tidak dikenali.");
  }

  /* =========================================================
     6. MAIN APP UI & CONTROLLER
     ========================================================= */
  function initApp() {
    var root = $("#scan-nota-app");
    if (!root) return;

    var st = {
      aiReady: null,
      aiModel: "gemini-3.5-flash-lite",
      aiModels: ["gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-4-hydrogen", "gemini-2.5-flash"],
      selectedModel: "",
      mediaResolution: "high",
      entries: [],
      filter: "all", // all | ready | wait_appr | approved | saved
      activeId: "",
      batchBusy: false,
      batchDone: 0,
      batchTotal: 0,
      zoom: 1,
      panX: 0,
      panY: 0,
      rot: 0,
      lightbox: false,
      pushMode: "BYR",
      pushBusy: false,
      pushProj: "",
      queueScrollLeft: 0
    };

    var drag = { active: false, pointerId: null, startX: 0, startY: 0, origX: 0, origY: 0, el: null };

    function filteredEntries() {
      return st.entries.filter(function (e) {
        if (st.filter === "ready") return e.status === "ready" || e.status === "error";
        if (st.filter === "wait_appr") return !!e.data && !e.approved && !e.savedDoc;
        if (st.filter === "approved") return !!e.data && !!e.approved && !e.savedDoc;
        if (st.filter === "saved") return !!e.savedDoc;
        return true;
      });
    }

    function activeEntry() {
      var list = filteredEntries();
      var hit = list.filter(function (e) { return e.id === st.activeId; })[0];
      if (hit) return hit;
      var any = st.entries.filter(function (e) { return e.id === st.activeId; })[0];
      return any || list[0] || st.entries[0] || null;
    }

    function resetView() {
      st.zoom = 1; st.panX = 0; st.panY = 0; st.rot = 0;
    }

    function applyTransformLive() {
      var tf = "translate(" + Math.round(st.panX) + "px, " + Math.round(st.panY) + "px) scale(" + st.zoom + ") rotate(" + st.rot + "deg)";
      var img = $(".sn-viewer img", root);
      if (img) img.style.transform = tf;
      var lbImg = $(".sn-lb img", root);
      if (lbImg) lbImg.style.transform = tf;
      var zLbl = $("[data-sn-zlbl]", root);
      if (zLbl) zLbl.textContent = Math.round(st.zoom * 100) + "%";
    }

    function selectEntry(id, opts) {
      opts = opts || {};
      if (!id || id === st.activeId) return;
      // Simpan scrollLeft daftar antrean sebelum pindah nota!
      var qEl = $(".sn-queue", root);
      if (qEl) st.queueScrollLeft = qEl.scrollLeft;
      st.activeId = id;
      resetView();
      render({ keepQueueScroll: true, revealActive: !!opts.reveal });
    }

    function stepEntry(delta) {
      var list = filteredEntries();
      if (list.length < 2) return;
      var cur = activeEntry();
      var idx = list.findIndex(function (e) { return cur && e.id === cur.id; });
      if (idx < 0) idx = 0;
      var next = idx + delta;
      if (next < 0 || next >= list.length) return;
      selectEntry(list[next].id, { reveal: true });
    }

    function checkAiConfig() {
      fetch(S.apiUrl("ai.php?_=" + Date.now()), { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (j && j.ok) {
            st.aiReady = !!j.configured;
            st.aiModel = j.model || st.aiModel;
            if (Array.isArray(j.models) && j.models.length) st.aiModels = j.models;
          } else st.aiReady = false;
          render({ keepQueueScroll: true });
        }).catch(function () { st.aiReady = false; render({ keepQueueScroll: true }); });
    }

    async function addFiles(fileList) {
      var files = Array.prototype.slice.call(fileList || []).filter(function (f) { return /^image\//i.test(f.type || ""); });
      if (!files.length) { toast("Pilih foto nota berformat JPG, PNG, atau WebP.", "warn"); return; }
      for (var i = 0; i < files.length; i++) {
        try {
          var prep = await preprocessReceipt(files[i]);
          var ent = {
            id: uid(), fileName: prep.fileName, blob: prep.blob, base64: prep.base64,
            mimeType: prep.mimeType, previewUrl: prep.previewUrl,
            origSize: prep.origSize, compSize: prep.compSize, width: prep.width, height: prep.height,
            status: "ready", error: "", modelUsed: "", data: null, approved: false, approvedAt: "", savedDoc: null
          };
          st.entries.push(ent);
          if (!st.activeId) st.activeId = ent.id;
        } catch (err) {
          toast((err && err.message) || "Gagal memuat gambar.", "bad");
        }
      }
      render({ keepQueueScroll: true });
      if (files.length === 1 && !st.batchBusy && st.aiReady !== false) {
        var last = st.entries[st.entries.length - 1];
        if (last) { st.activeId = last.id; resetView(); scanOne(last); }
      } else if (files.length > 1) {
        toast(files.length + " foto nota ditambahkan ke antrean. Klik 'Pindai Semua' untuk memulai ekstraksi batch.", "info");
      }
    }

    async function scanOne(entry) {
      if (!entry || entry.status === "scanning") return;
      entry.status = "scanning";
      entry.error = "";
      entry.approved = false;
      render({ keepQueueScroll: true });
      try {
        var csrf = getCsrf();
        var res = await fetch(S.apiUrl("ai.php"), {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, Accept: "application/json" },
          body: JSON.stringify({
            action: "extract_invoice",
            csrf: csrf,
            imageBase64: entry.base64,
            mimeType: entry.mimeType,
            mediaResolution: st.mediaResolution,
            model: st.selectedModel || ""
          })
        });
        var j = await res.json().catch(function () { return null; });
        if (!res.ok || !j || !j.ok) throw new Error((j && j.message) || ("Gagal memindai nota (HTTP " + res.status + ")."));
        entry.data = j.result;
        validateData(entry.data);
        entry.modelUsed = j.model || st.aiModel;
        entry.status = "done";
        entry.approved = false; // WAJIB menunggu approval penginput data!
        if (!st.batchBusy) {
          toast("Nota " + (entry.data.vendor_name || entry.fileName) + " selesai dipindai — silakan tinjau & klik Setujui (Approve).", entry.data.needs_review ? "warn" : "info");
        }
      } catch (err) {
        entry.status = "error";
        entry.error = (err && err.message) || "Gagal menghubungi layanan AI.";
        if (!st.batchBusy) toast(entry.error, "bad");
      }
      render({ keepQueueScroll: true });
    }

    async function scanBatch() {
      if (st.batchBusy) return;
      var todo = st.entries.filter(function (e) { return e.status === "ready" || e.status === "error"; });
      if (!todo.length) { toast("Semua nota di antrean sudah dipindai.", "info"); return; }
      st.batchBusy = true;
      st.batchDone = 0;
      st.batchTotal = todo.length;
      render({ keepQueueScroll: true });
      for (var i = 0; i < todo.length; i++) {
        await scanOne(todo[i]);
        st.batchDone = i + 1;
        render({ keepQueueScroll: true });
      }
      st.batchBusy = false;
      // Buka nota pertama yang menunggu approval tanpa mereset posisi scroll bila sudah melihat salah satunya
      var firstWait = st.entries.filter(function (e) { return e.data && !e.approved && !e.savedDoc; })[0];
      if (firstWait && !activeEntry().data) st.activeId = firstWait.id;
      render({ keepQueueScroll: true });
      toast("Pindai Semua selesai (" + todo.length + " nota). Tinjau tiap nota & klik Setujui (Approve) sebelum menyimpan ke portal.", "ok", { ms: 5000 });
    }

    function currentPushCfg() {
      return {
        mode: st.pushMode,
        project: ($("#sn-proj", root) || {}).value || st.pushProj,
        attachPhoto: !($("#sn-attach", root)) || !!$("#sn-attach", root).checked,
        registerVendor: !!($("#sn-reg-vnd", root) && $("#sn-reg-vnd", root).checked),
        byrKategori: ($("#sn-byr-kat", root) || {}).value || "Material",
        byrSeksi: ($("#sn-byr-sec", root) || {}).value || "",
        byrWbs: ($("#sn-byr-wbs", root) || {}).value || "",
        byrPo: ($("#sn-byr-po", root) || {}).value || "",
        kasKategori: ($("#sn-kas-kat", root) || {}).value || "Material kecil",
        kasDocId: ($("#sn-kas-doc", root) || {}).value || "__new__",
        kasWbs: ($("#sn-kas-wbs", root) || {}).value || "",
        kasSplitItems: !!($("#sn-kas-split", root) && $("#sn-kas-split", root).checked),
        pnrPo: ($("#sn-pnr-po", root) || {}).value || ""
      };
    }

    async function pushAllApproved() {
      var list = st.entries.filter(function (e) { return e.data && e.approved && !e.savedDoc; });
      if (!list.length) { toast("Belum ada nota yang disetujui (Approve) untuk disimpan massal.", "warn"); return; }
      var cfg = currentPushCfg();
      if (cfg.mode === "PNR") { toast("Simpan massal batch mendukung Pengeluaran (BYR) atau Kas Kecil (KAS). Untuk PNR, simpan per nota sesuai PO.", "warn"); return; }
      st.pushBusy = true;
      render({ keepQueueScroll: true });
      var okN = 0, failN = 0;
      for (var i = 0; i < list.length; i++) {
        try {
          var saved = await pushToPortal(list[i], cfg);
          list[i].savedDoc = saved;
          okN++;
          // Jika KAS dibuat baru pada nota pertama, nota berikutnya otomatis gabung ke KAS yang sama!
          if (cfg.mode === "KAS" && cfg.kasDocId === "__new__" && saved.id) cfg.kasDocId = saved.id;
        } catch (err) {
          failN++;
        }
      }
      st.pushBusy = false;
      render({ keepQueueScroll: true });
      toast("Simpan batch selesai: " + okN + " nota tersimpan ke " + cfg.mode + (failN ? ", " + failN + " gagal." : "."), failN ? "warn" : "ok", { ms: 4500 });
    }

    function render(opts) {
      opts = opts || {};
      // 1. Capture queue horizontal scroll BEFORE replacing innerHTML!
      var prevQueue = $(".sn-queue", root);
      if (prevQueue) st.queueScrollLeft = prevQueue.scrollLeft;

      var projs = S.projects.list();
      if (!st.pushProj || !S.projects.get(st.pushProj)) {
        st.pushProj = (S.current && S.current()) || (projs[0] && projs[0].code) || "";
      }

      var all = st.entries;
      var readyN = all.filter(function (e) { return e.status === "ready" || e.status === "error"; }).length;
      var scannedN = all.filter(function (e) { return !!e.data; }).length;
      var waitApprN = all.filter(function (e) { return !!e.data && !e.approved && !e.savedDoc; }).length;
      var apprN = all.filter(function (e) { return !!e.data && !!e.approved && !e.savedDoc; }).length;
      var savedN = all.filter(function (e) { return !!e.savedDoc; }).length;

      var visList = filteredEntries();
      var cur = activeEntry();
      var curIdx = cur ? visList.findIndex(function (e) { return e.id === cur.id; }) : -1;
      var hasPrev = curIdx > 0;
      var hasNext = curIdx >= 0 && curIdx < visList.length - 1;

      var h = "";

      // --- TOP SETTINGS & ACTION BAR ---
      h += '<div class="sn-bar">' +
        '<div class="sn-bar__grp">' +
          (st.aiReady === null
            ? '<span class="sn-status-pill">Memeriksa Gemini AI…</span>'
            : st.aiReady
              ? '<span class="sn-status-pill sn-status-pill--ok">● Gemini Vision Siap (' + esc(st.selectedModel || st.aiModel) + ")</span>"
              : '<span class="sn-status-pill sn-status-pill--bad">● Gemini API Key belum diatur CEO (D10 › Jurnal &amp; Situs)</span>') +
          '<select class="sn-sel" id="sn-res" aria-label="Mode resolusi gambar">' +
            '<option value="high"' + (st.mediaResolution === "high" ? " selected" : "") + '>Resolusi Tinggi (Nota Tulisan Tangan)</option>' +
            '<option value="medium"' + (st.mediaResolution === "medium" ? " selected" : "") + '>Resolusi Sedang (Struk Thermal — hemat)</option>' +
          "</select>" +
          '<select class="sn-sel" id="sn-model" aria-label="Model Gemini">' +
            '<option value="">Model Default (' + esc(st.aiModel) + ")</option>" +
            st.aiModels.map(function (m) {
              return '<option value="' + esc(m) + '"' + (st.selectedModel === m ? " selected" : "") + ">" + esc(m) + "</option>";
            }).join("") +
          "</select>" +
        "</div>" +
        '<div class="sn-bar__grp">' +
          (readyN ? '<button type="button" class="btn btn--sm btn--primary" data-sn-act="batch"' + (st.batchBusy ? " disabled" : "") + '>' + (st.batchBusy ? ("Memindai " + st.batchDone + "/" + st.batchTotal + "…") : ("Pindai Semua (" + readyN + ")")) + "</button>" : "") +
          (apprN > 1 ? '<button type="button" class="btn btn--sm btn--primary" data-sn-act="push-batch"' + (st.pushBusy ? " disabled" : "") + '>Simpan Semua Disetujui (' + apprN + ")</button>" : "") +
          (scannedN ? '<button type="button" class="btn btn--sm" data-sn-act="xlsx-all">Ekspor Excel (' + scannedN + ")</button>" : "") +
          (scannedN ? '<button type="button" class="btn btn--sm" data-sn-act="csv-all">CSV</button>' : "") +
        "</div>" +
      "</div>";

      // --- DROPZONE (compact once files exist so review stays immediately visible) ---
      h += '<div class="sn-drop' + (all.length ? " is-compact" : "") + '" id="sn-drop">' +
        '<div><p class="sn-drop__title">' + (all.length ? "Tambah Foto Nota Lagi ke Batch" : "Unggah Foto Nota Tulisan Tangan atau Struk Toko Bangunan") + "</p>" +
        '<p class="sn-drop__sub">' + (all.length ? "Semua hasil Pindai Semua wajib ditinjau &amp; disetujui penginput sebelum disimpan." : "Mendukung upload banyak nota sekaligus (batch). Gambar diperkecil ke ~1500px berwarna agar tinta pena &amp; cap LUNAS tetap tajam.") + "</p></div>" +
        '<div class="sn-drop__btns">' +
          '<label class="btn btn--sm btn--primary" style="cursor:pointer">' + (all.length ? "+ Tambah Foto / Batch" : "Pilih Foto Nota / Batch (.jpg, .png, .webp)") + '<input type="file" id="sn-pick" accept="image/*" multiple hidden></label>' +
          '<label class="btn btn--sm" style="cursor:pointer">Kamera HP<input type="file" id="sn-cam" accept="image/*" capture="environment" hidden></label>' +
        "</div>" +
      "</div>";

      // --- BATCH QUEUE PANEL (Filters + Progress + Scroll-Preserving Strip) ---
      if (all.length) {
        var progPct = Math.round(((scannedN + savedN) / Math.max(1, all.length * 2)) * 100);
        h += '<div class="sn-batch-panel">' +
          '<div class="sn-batch-top">' +
            '<div class="sn-pills" role="tablist" aria-label="Filter antrean nota">' +
              pill("all", "Semua (" + all.length + ")") +
              pill("ready", "Siap Pindai (" + readyN + ")") +
              pill("wait_appr", "Menunggu Approval (" + waitApprN + ")") +
              pill("approved", "Disetujui ✓ (" + apprN + ")") +
              pill("saved", "Tersimpan (" + savedN + ")") +
            "</div>" +
            '<span class="small muted">' + scannedN + "/" + all.length + " dipindai · " + (apprN + savedN) + " disetujui · " + savedN + " tersimpan</span>" +
          "</div>" +
          '<div class="sn-bprog"><div class="sn-bprog__track"><div class="sn-bprog__fill" style="width:' + progPct + '%"></div></div></div>';

        if (!visList.length) {
          h += '<p class="muted small" style="margin:4px 0">Tidak ada nota pada filter ini. Pilih filter <strong>Semua</strong>.</p>';
        } else {
          h += '<div class="sn-queue">';
          visList.forEach(function (e, i) {
            var isAct = cur && cur.id === e.id;
            var stTag = e.savedDoc ? '<span class="badge badge--ok">Tersimpan · ' + esc(e.savedDoc.no) + "</span>"
              : e.status === "scanning" ? '<span class="badge badge--info">Memindai…</span>'
              : e.status === "error" ? '<span class="badge badge--bad">Galat</span>'
              : e.data
                ? (e.approved ? '<span class="badge badge--ok">Disetujui ✓</span>' : (e.data.needs_review ? '<span class="badge badge--warn">Perlu Cek · Tunggu Approve</span>' : '<span class="badge badge--info">Tunggu Approve</span>'))
                : '<span class="badge badge--neutral">Siap Pindai</span>';
            var label = (e.data && e.data.vendor_name) || e.fileName;
            var sub = e.data ? rp(e.data.computed_total || e.data.extracted_total) : (Math.max(1, Math.round(e.compSize / 1024)) + " KB");
            h += '<div class="sn-qitem' + (isAct ? " is-active" : "") + '" data-sn-sel="' + esc(e.id) + '" role="button" tabindex="0">' +
              '<span class="sn-qitem__idx">#' + (i + 1) + "</span>" +
              '<img class="sn-qitem__thumb" src="' + esc(e.previewUrl) + '" alt="">' +
              '<div class="sn-qitem__info">' +
                '<div class="sn-qitem__name" title="' + esc(label) + '">' + esc(label) + "</div>" +
                '<div class="sn-qitem__meta">' + esc(sub) + "</div>" +
                "<div>" + stTag + "</div>" +
              "</div>" +
              '<button type="button" class="sn-qitem__del" data-sn-del="' + esc(e.id) + '" title="Hapus dari antrean" aria-label="Hapus nota">×</button>' +
            "</div>";
          });
          h += "</div>";
        }
        h += "</div>";
      }

      // --- STICKY PREV / NEXT NAVIGATION STRIP ---
      if (cur && visList.length) {
        h += '<div class="sn-navstrip">' +
          '<div class="sn-navstrip__pager">' +
            '<button type="button" class="btn btn--sm" data-sn-act="prev"' + (hasPrev ? "" : " disabled") + ' title="Nota sebelumnya (Alt+←)">← Sebelumnya</button>' +
            '<span class="sn-navstrip__pos">Nota ' + (curIdx >= 0 ? curIdx + 1 : 1) + " / " + visList.length + "</span>" +
            '<button type="button" class="btn btn--sm" data-sn-act="next"' + (hasNext ? "" : " disabled") + ' title="Nota berikutnya (Alt+→)">Berikutnya →</button>' +
            '<select class="sn-sel sn-jump" id="sn-jump" aria-label="Lompat ke nota">' +
              visList.map(function (e, i) {
                var nm = (e.data && e.data.vendor_name) || e.fileName;
                var mk = e.savedDoc ? " ✓✓" : e.approved ? " ✓" : e.data ? " •" : "";
                return '<option value="' + esc(e.id) + '"' + (e.id === cur.id ? " selected" : "") + ">" + esc("#" + (i + 1) + " " + nm.slice(0, 26) + mk) + "</option>";
              }).join("") +
            "</select>" +
          "</div>" +
          '<div class="sn-bar__grp">' +
            (cur.data && !cur.savedDoc
              ? '<button type="button" class="btn btn--sm' + (cur.approved ? "" : " btn--primary") + '" data-sn-act="toggle-approve">' + (cur.approved ? "✓ Sudah Disetujui (Batalkan)" : "✓ Setujui Hasil Scan (Approve)") + "</button>"
              : "") +
            (cur.data && cur.approved && !cur.savedDoc && hasNext
              ? '<button type="button" class="btn btn--sm btn--primary" data-sn-act="push-next"' + (st.pushBusy ? " disabled" : "") + ">Simpan &amp; Lanjut →</button>"
              : "") +
          "</div>" +
        "</div>";
      }

      // --- SIDE-BY-SIDE REVIEW WORKSPACE ---
      if (cur) {
        var d = cur.data;
        var vMatch = d && d.vendor_name ? findMasterVendor(d.vendor_name) : null;
        var imgTf = "translate(" + Math.round(st.panX) + "px, " + Math.round(st.panY) + "px) scale(" + st.zoom + ") rotate(" + st.rot + "deg)";

        h += '<div class="sn-work">';

        // LEFT PANE: RECEIPT VIEWER WITH SMOOTH ZOOM & HAND PAN
        h += '<section class="sn-pane">' +
          '<div class="sn-pane__head">' +
            '<h3>Foto Nota Asli</h3>' +
            '<div class="sn-bar__grp">' +
              '<button type="button" class="btn btn--sm" data-sn-act="zout" title="Perkecil">−</button>' +
              '<span class="small muted" data-sn-zlbl>' + Math.round(st.zoom * 100) + '%</span>' +
              '<button type="button" class="btn btn--sm" data-sn-act="zin" title="Perbesar">+</button>' +
              '<button type="button" class="btn btn--sm" data-sn-act="rot" title="Putar 90°">↻ 90°</button>' +
              '<button type="button" class="btn btn--sm" data-sn-act="zreset">Reset</button>' +
              '<button type="button" class="btn btn--sm" data-sn-act="lb" title="Layar penuh">⤢</button>' +
            "</div>" +
          "</div>" +
          '<div class="sn-viewer" data-sn-pan="1">' +
            '<img src="' + esc(cur.previewUrl) + '" alt="' + esc(cur.fileName) + '" style="transform:' + imgTf + '" draggable="false">' +
            '<span class="sn-viewer__hint">Seret (Hand Pan) · Scroll/Klik 2× untuk Zoom</span>' +
          "</div>" +
          '<div class="sn-viewer__bar">' +
            '<span>' + esc(cur.fileName) + " · " + cur.width + "×" + cur.height + "px · " + Math.max(1, Math.round(cur.compSize / 1024)) + " KB</span>" +
            '<button type="button" class="btn btn--sm btn--primary" data-sn-act="scan-cur"' + (cur.status === "scanning" ? " disabled" : "") + '>' + (cur.status === "scanning" ? "Memindai Gemini…" : (cur.data ? "Pindai Ulang AI" : "Pindai Nota Ini")) + "</button>" +
          "</div>" +
        "</section>";

        // RIGHT PANE: APPROVAL GATE + MATH AUDIT + FORM + PUSH
        h += '<section class="sn-pane">' +
          '<div class="sn-pane__head">' +
            '<h3>Hasil Ekstraksi &amp; Approval Penginput</h3>' +
            '<div class="sn-bar__grp">' +
              (cur.modelUsed ? '<span class="badge badge--neutral">' + esc(cur.modelUsed) + "</span>" : "") +
              (d ? '<button type="button" class="btn btn--sm" data-sn-act="xlsx-one">Excel</button>' : "") +
            "</div>" +
          "</div>" +
          '<div class="sn-pane__body">';

        if (cur.status === "scanning") {
          h += '<p class="muted" style="padding:28px 0;text-align:center">Sedang membaca foto nota &amp; mengaudit angka dengan Gemini Vision…</p>';
        } else if (cur.status === "error") {
          h += '<div class="sn-audit sn-audit--bad"><strong>Pemindaian gagal</strong><p class="small" style="margin:0">' + esc(cur.error) + '</p><div><button type="button" class="btn btn--sm btn--primary" data-sn-act="scan-cur">Coba Pindai Ulang</button></div></div>';
        } else if (!d) {
          h += '<p class="muted" style="padding:24px 0;text-align:center">Klik <strong>Pindai Nota Ini</strong> atau <strong>Pindai Semua</strong> di atas untuk mengekstrak data secara otomatis.</p>';
        } else {
          var v = validateData(d);

          // INPUTTER APPROVAL GATE
          if (!cur.savedDoc) {
            h += '<div class="sn-appr' + (cur.approved ? " is-approved" : "") + '">' +
              '<div class="sn-appr__text">' +
                '<strong>' + (cur.approved ? "✓ Hasil Scan Disetujui Penginput" : "Menunggu Approval Penginput Data") + "</strong>" +
                '<span>' + (cur.approved ? "Nota ini sudah diverifikasi dan siap disimpan ke Pengeluaran / Kas Kecil / PNR." : "Periksa kecocokan foto di kiri dengan tabel di bawah, koreksi bila perlu, lalu klik Setujui sebelum menyimpan ke portal.") + "</span>" +
              "</div>" +
              '<button type="button" class="btn btn--sm' + (cur.approved ? "" : " btn--primary") + '" data-sn-act="toggle-approve">' + (cur.approved ? "Batalkan Approval" : "✓ Setujui Hasil Scan") + "</button>" +
            "</div>";
          }

          var audCls = v.totalMismatch || v.rowIssues > 0 ? "sn-audit--bad" : v.needsReview ? "sn-audit--warn" : "sn-audit--ok";
          h += '<div class="sn-audit ' + audCls + '">' +
            '<div class="sn-audit__top">' +
              '<strong>' + (v.needsReview ? "⚠ Perlu Tinjau Angka" : "✓ Validasi Matematika Cocok 100%") + "</strong>" +
              (v.totalMismatch || (v.extracted <= 0 && v.computed > 0)
                ? '<button type="button" class="btn btn--sm btn--primary" data-sn-act="use-computed">Pakai Total Hitungan (' + esc(rp(v.computed)) + ")</button>"
                : "") +
            "</div>" +
            '<div class="sn-audit__nums">' +
              '<span>Total Tertera: <strong>' + esc(rp(v.extracted)) + "</strong></span>" +
              '<span>Total Rincian: <strong>' + esc(rp(v.computed)) + "</strong></span>" +
              (v.totalDiff !== 0 ? '<span>Selisih: <strong>' + esc(rp(Math.abs(v.totalDiff))) + "</strong></span>" : "") +
            "</div>" +
            (v.warnings.length ? '<ul class="sn-audit__list">' + v.warnings.map(function (w) { return "<li>" + esc(w) + "</li>"; }).join("") + "</ul>" : "") +
          "</div>";

          // HEADER FIELDS
          h += '<div class="sn-hgrid">' +
            '<label class="sn-field sn-field--2"><span>Nama Toko / Vendor ' + (vMatch ? '<em class="badge badge--ok">Master: ' + esc(vMatch.data.nama) + "</em>" : '<em class="badge badge--neutral">Vendor Baru</em>') + '</span><input class="sn-in" data-h="vendor_name" value="' + esc(d.vendor_name || "") + '" placeholder="mis. TB Berkah Mandiri"></label>' +
            '<label class="sn-field"><span>Tanggal Nota</span><input class="sn-in" type="date" data-h="date" value="' + esc(d.date || "") + '"></label>' +
            '<label class="sn-field"><span>No. Nota / Invoice</span><input class="sn-in" data-h="invoice_no" value="' + esc(d.invoice_no || "") + '" placeholder="mis. BCWO8"></label>' +
            '<label class="sn-field"><span>Status Bayar</span><input class="sn-in" data-h="payment_status" value="' + esc(d.payment_status || "") + '" placeholder="LUNAS / TEMPO / DP"></label>' +
            '<label class="sn-field"><span>Metode Bayar</span><input class="sn-in" data-h="payment_method" value="' + esc(d.payment_method || "") + '" placeholder="Tunai / Transfer / QRIS"></label>' +
            '<label class="sn-field sn-field--2"><span>Pelanggan / Catatan Nota</span><input class="sn-in" data-h="notes" value="' + esc(d.notes || d.customer || "") + '" placeholder="Opsional"></label>' +
            '<label class="sn-field"><span>Total Tertera (Rp)</span><input class="sn-in sn-in--num" type="number" step="any" data-h="extracted_total" value="' + esc(d.extracted_total || 0) + '"></label>' +
          "</div>";

          // EDITABLE LINE ITEMS TABLE
          h += '<div class="sn-twrap"><table class="sn-table"><thead><tr>' +
            '<th class="ctr" style="width:32px">#</th>' +
            '<th style="width:72px" class="num">Qty</th>' +
            '<th style="width:72px">Satuan</th>' +
            '<th>Nama Barang / Material</th>' +
            '<th style="width:112px" class="num">Harga Satuan</th>' +
            '<th style="width:118px" class="num">Subtotal</th>' +
            '<th class="ctr" style="width:40px">Cek</th>' +
            '<th class="ctr" style="width:30px"></th>' +
          "</tr></thead><tbody>";

          (d.items || []).forEach(function (it, idx) {
            h += '<tr class="' + (it.row_mismatch ? "is-mismatch" : "") + '" data-ri="' + idx + '">' +
              '<td class="ctr muted">' + (idx + 1) + "</td>" +
              '<td><input class="sn-in sn-in--num" type="number" step="any" data-if="qty" value="' + esc(it.qty) + '"></td>' +
              '<td><input class="sn-in" data-if="unit" value="' + esc(it.unit || "") + '" placeholder="Pcs"></td>' +
              '<td><input class="sn-in" data-if="name" value="' + esc(it.name || "") + '" placeholder="Nama barang"></td>' +
              '<td><input class="sn-in sn-in--num" type="number" step="any" data-if="unit_price" value="' + esc(it.unit_price) + '"></td>' +
              '<td><input class="sn-in sn-in--num" type="number" step="any" data-if="subtotal" value="' + esc(it.subtotal) + '"></td>' +
              '<td class="ctr">' + (it.row_mismatch ? '<span class="sn-row-flag sn-row-flag--bad" title="' + esc(it.row_note) + '">⚠</span>' : '<span class="sn-row-flag sn-row-flag--ok">✓</span>') + "</td>" +
              '<td class="ctr"><button type="button" class="dc-x" data-sn-delrow="' + idx + '" title="Hapus baris">×</button></td>' +
            "</tr>";
          });
          h += "</tbody><tfoot><tr>" +
            '<td colspan="5">TOTAL HITUNGAN RINCIAN (' + (d.items || []).length + ' item) · <button type="button" class="btn btn--sm" data-sn-act="add-row">+ Tambah Baris</button></td>' +
            '<td class="num">' + esc(rp(v.computed)) + '</td><td colspan="2"></td>' +
          "</tr></tfoot></table></div>";

          // PUSH TO PORTAL PANEL
          var secs = st.pushProj ? rabSections(st.pushProj) : [];
          var pos = st.pushProj ? approvedPOs(st.pushProj) : [];
          var kasDrafts = st.pushProj ? draftKasDocs(st.pushProj) : [];
          var wbsList = st.pushProj ? rabItemsFlat(st.pushProj) : [];

          if (cur.savedDoc) {
            h += '<div class="sn-saved-box">' +
              '<p><strong>Tersimpan ke Portal!</strong> Dokumen <strong>' + esc(cur.savedDoc.no) + "</strong> sudah dibuat beserta lampiran foto notanya.</p>" +
              '<div class="sn-bar__grp"><a class="btn btn--sm btn--primary" href="' + esc(cur.savedDoc.href) + '">Buka ' + esc(cur.savedDoc.no) + " ↗</a>" +
              (hasNext ? '<button type="button" class="btn btn--sm" data-sn-act="next">Lanjut Nota Berikutnya →</button>' : "") + "</div>" +
            "</div>";
          }

          h += '<div class="sn-push">' +
            '<div class="sn-bar__grp" style="justify-content:space-between;width:100%">' +
              '<strong style="font-size:13.5px">Simpan ke Portal Internal</strong>' +
              '<div class="sn-tabs">' +
                '<button type="button" class="sn-tab' + (st.pushMode === "BYR" ? " is-on" : "") + '" data-sn-mode="BYR">Pengeluaran Material/SMKK (BYR)</button>' +
                '<button type="button" class="sn-tab' + (st.pushMode === "KAS" ? " is-on" : "") + '" data-sn-mode="KAS">Kas Kecil (KAS)</button>' +
                '<button type="button" class="sn-tab' + (st.pushMode === "PNR" ? " is-on" : "") + '" data-sn-mode="PNR">Penerimaan Barang (PNR)</button>' +
              "</div>" +
            "</div>";

          h += '<div class="sn-push-grid">' +
            '<label class="sn-field"><span>Proyek Tujuan</span><select class="sn-in" id="sn-proj">' +
              (projs.length
                ? projs.map(function (p) { return '<option value="' + esc(p.code) + '"' + (p.code === st.pushProj ? " selected" : "") + ">" + esc(p.code + " — " + p.name) + "</option>"; }).join("")
                : '<option value="">Belum ada proyek</option>') +
            "</select></label>";

          if (st.pushMode === "BYR") {
            h += '<label class="sn-field"><span>Kategori Pengeluaran</span><select class="sn-in" id="sn-byr-kat">' +
                BYR_KAT.map(function (k) { return '<option value="' + esc(k) + '">' + esc(k) + "</option>"; }).join("") +
              "</select></label>" +
              '<label class="sn-field"><span>Kategori RAB (Cost Control · opsional)</span><select class="sn-in" id="sn-byr-sec">' +
                '<option value="">— Belum dialokasikan (tetap masuk total) —</option>' +
                secs.map(function (s) { return '<option value="' + esc(s.value) + '">' + esc(s.label) + "</option>"; }).join("") +
              "</select></label>" +
              '<label class="sn-field"><span>Ref. PO Disetujui (opsional)</span><select class="sn-in" id="sn-byr-po">' +
                '<option value="">— Tanpa PO / Belanja Langsung —</option>' +
                pos.map(function (po) { return '<option value="' + esc(po.id) + '">' + esc(po.no + " — " + (po.data.vendor || "") + " (" + rp(po.data.total) + ")") + "</option>"; }).join("") +
              "</select></label>";
          } else if (st.pushMode === "KAS") {
            h += '<label class="sn-field"><span>Kategori Kas Kecil</span><select class="sn-in" id="sn-kas-kat">' +
                KAS_KAT.map(function (k) { return '<option value="' + esc(k) + '">' + esc(k) + "</option>"; }).join("") +
              "</select></label>" +
              '<label class="sn-field"><span>Periode Kas Kecil</span><select class="sn-in" id="sn-kas-doc">' +
                kasDrafts.map(function (kd) { return '<option value="' + esc(kd.id) + '">' + esc("Gabung ke " + kd.no + " (" + (kd.data.dari || "") + " s.d. " + (kd.data.sampai || "") + ")") + "</option>"; }).join("") +
                '<option value="__new__">+ Buka Periode Kas Kecil Baru</option>' +
              "</select></label>" +
              '<label class="sn-field"><span>Item RAB / WBS (opsional)</span><select class="sn-in" id="sn-kas-wbs">' +
                '<option value="">— Tanpa WBS khusus —</option>' +
                wbsList.map(function (w) { return '<option value="' + esc(w.wbs) + '">' + esc(w.label.slice(0, 72)) + "</option>"; }).join("") +
              "</select></label>";
          } else if (st.pushMode === "PNR") {
            h += '<label class="sn-field"><span>Purchase Order (PO Disetujui) *</span><select class="sn-in" id="sn-pnr-po">' +
                (pos.length
                  ? pos.map(function (po) { return '<option value="' + esc(po.id) + '">' + esc(po.no + " — " + (po.data.vendor || "") + " (" + rp(po.data.total) + ")") + "</option>"; }).join("")
                  : '<option value="">Belum ada PO disetujui di proyek ini</option>') +
              "</select></label>";
          }
          h += "</div>";

          var pushDis = st.pushBusy || !projs.length || !cur.approved;
          h += '<div class="sn-bar__grp" style="justify-content:space-between;width:100%">' +
            '<div style="display:flex;flex-direction:column;gap:6px">' +
              '<label class="sn-chk"><input type="checkbox" id="sn-attach" checked> Lampirkan foto nota terkompresi secara otomatis</label>' +
              (!vMatch && d.vendor_name ? '<label class="sn-chk"><input type="checkbox" id="sn-reg-vnd" checked> Daftarkan <strong>' + esc(d.vendor_name) + '</strong> ke Master Vendor (VND)</label>' : "") +
              (st.pushMode === "KAS" && (d.items || []).length > 1 ? '<label class="sn-chk"><input type="checkbox" id="sn-kas-split"> Pecah setiap item menjadi baris terpisah di Kas Kecil</label>' : "") +
            "</div>" +
            '<div class="sn-bar__grp">' +
              '<button type="button" class="btn btn--primary" data-sn-act="push"' + (pushDis ? " disabled" : "") + ' title="' + (cur.approved ? "" : "Klik Setujui Hasil Scan di atas terlebih dahulu") + '">' +
                (st.pushBusy ? "Menyimpan…" : (!cur.approved ? "Tunggu Approval Penginput" : ("Simpan ke " + (st.pushMode === "BYR" ? "Pengeluaran (BYR)" : st.pushMode === "KAS" ? "Kas Kecil (KAS)" : "Penerimaan (PNR)")))) +
              "</button>" +
              (hasNext && cur.approved && !cur.savedDoc ? '<button type="button" class="btn" data-sn-act="push-next"' + (pushDis ? " disabled" : "") + ">Simpan &amp; Lanjut →</button>" : "") +
            "</div>" +
          "</div>";

          h += "</div>";
        }

        h += "</div></section></div>";
      }

      if (st.lightbox && cur) {
        var lbTf = "translate(" + Math.round(st.panX) + "px, " + Math.round(st.panY) + "px) scale(" + st.zoom + ") rotate(" + st.rot + "deg)";
        h += '<div class="sn-lb" data-sn-pan="1">' +
          '<div class="sn-lb__bar">' +
            '<button type="button" class="sn-lb__btn" data-sn-act="zout" title="Perkecil">−</button>' +
            '<button type="button" class="sn-lb__btn" data-sn-act="zin" title="Perbesar">+</button>' +
            '<button type="button" class="sn-lb__btn" data-sn-act="rot" title="Putar 90°">↻</button>' +
            '<button type="button" class="sn-lb__btn" data-sn-act="zreset">100%</button>' +
            '<button type="button" class="sn-lb__btn" data-sn-act="lb-close" aria-label="Tutup">×</button>' +
          "</div>" +
          '<img src="' + esc(cur.previewUrl) + '" alt="' + esc(cur.fileName) + '" style="transform:' + lbTf + '" draggable="false">' +
        "</div>";
      }

      root.innerHTML = h;

      // 2. RESTORE queue horizontal scroll EXACTLY where user left it!
      var nextQueue = $(".sn-queue", root);
      if (nextQueue) {
        nextQueue.scrollLeft = st.queueScrollLeft || 0;
        if (opts.revealActive && cur) {
          var actEl = nextQueue.querySelector('.sn-qitem[data-sn-sel="' + cur.id + '"]');
          if (actEl) {
            var qRect = nextQueue.getBoundingClientRect();
            var aRect = actEl.getBoundingClientRect();
            if (aRect.left < qRect.left) nextQueue.scrollLeft -= (qRect.left - aRect.left + 12);
            else if (aRect.right > qRect.right) nextQueue.scrollLeft += (aRect.right - qRect.right + 12);
            st.queueScrollLeft = nextQueue.scrollLeft;
          }
        }
      }
    }

    function pill(key, label) {
      return '<button type="button" class="sn-pill' + (st.filter === key ? " is-on" : "") + '" data-sn-filter="' + key + '">' + esc(label) + "</button>";
    }

    // --- HAND PAN + WHEEL ZOOM + DOUBLE-CLICK ZOOM ---
    root.addEventListener("pointerdown", function (e) {
      if (e.target.closest("button, a, input, select")) return;
      var pane = e.target.closest("[data-sn-pan]");
      if (!pane) return;
      e.preventDefault();
      drag.active = true;
      drag.pointerId = e.pointerId;
      drag.startX = e.clientX;
      drag.startY = e.clientY;
      drag.origX = st.panX;
      drag.origY = st.panY;
      drag.el = pane;
      pane.classList.add("is-panning");
      try { pane.setPointerCapture(e.pointerId); } catch (er) {}
    });
    root.addEventListener("pointermove", function (e) {
      if (!drag.active || e.pointerId !== drag.pointerId) return;
      st.panX = drag.origX + (e.clientX - drag.startX);
      st.panY = drag.origY + (e.clientY - drag.startY);
      applyTransformLive();
    });
    function endPan(e) {
      if (!drag.active) return;
      if (drag.el) {
        drag.el.classList.remove("is-panning");
        try { if (drag.pointerId != null) drag.el.releasePointerCapture(drag.pointerId); } catch (er) {}
      }
      drag.active = false;
      drag.el = null;
      drag.pointerId = null;
    }
    root.addEventListener("pointerup", endPan);
    root.addEventListener("pointercancel", endPan);

    root.addEventListener("wheel", function (e) {
      var pane = e.target.closest("[data-sn-pan]");
      if (!pane) return;
      e.preventDefault();
      var step = e.deltaY < 0 ? 0.2 : -0.2;
      st.zoom = Math.max(0.5, Math.min(4, r2(st.zoom + step)));
      applyTransformLive();
    }, { passive: false });

    root.addEventListener("dblclick", function (e) {
      var pane = e.target.closest("[data-sn-pan]");
      if (!pane || e.target.closest("button")) return;
      if (st.zoom > 1.2) { st.zoom = 1; st.panX = 0; st.panY = 0; }
      else { st.zoom = 2.2; }
      applyTransformLive();
    });

    // Keyboard shortcuts: Alt+ArrowLeft / Alt+ArrowRight for Prev / Next, Esc closes lightbox
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && st.lightbox) { st.lightbox = false; render({ keepQueueScroll: true }); return; }
      if (e.altKey && e.key === "ArrowLeft") { e.preventDefault(); stepEntry(-1); }
      else if (e.altKey && e.key === "ArrowRight") { e.preventDefault(); stepEntry(1); }
    });

    // --- EVENT DELEGATION ---
    root.addEventListener("change", function (e) {
      var t = e.target;
      if (t.id === "sn-pick" || t.id === "sn-cam") { addFiles(t.files); t.value = ""; return; }
      if (t.id === "sn-res") { st.mediaResolution = t.value; return; }
      if (t.id === "sn-model") { st.selectedModel = t.value; render({ keepQueueScroll: true }); return; }
      if (t.id === "sn-proj") { st.pushProj = t.value; render({ keepQueueScroll: true }); return; }
      if (t.id === "sn-jump") { selectEntry(t.value, { reveal: true }); return; }

      var cur = activeEntry();
      if (!cur || !cur.data) return;
      var hf = t.getAttribute("data-h");
      if (hf) {
        cur.data[hf] = hf === "extracted_total" ? (+t.value || 0) : t.value;
        cur.approved = false;
        validateData(cur.data);
        render({ keepQueueScroll: true });
        return;
      }
      var itf = t.getAttribute("data-if");
      if (itf) {
        var tr = t.closest("tr[data-ri]");
        if (!tr) return;
        var row = cur.data.items[+tr.getAttribute("data-ri")];
        if (!row) return;
        if (itf === "qty" || itf === "unit_price" || itf === "subtotal") {
          row[itf] = +t.value || 0;
          if (itf === "qty" || itf === "unit_price") row.subtotal = r2((+row.qty || 0) * (+row.unit_price || 0));
        } else {
          row[itf] = t.value;
        }
        cur.approved = false;
        validateData(cur.data);
        render({ keepQueueScroll: true });
      }
    });

    root.addEventListener("click", function (e) {
      var filBtn = e.target.closest("[data-sn-filter]");
      if (filBtn) {
        st.filter = filBtn.getAttribute("data-sn-filter");
        var list = filteredEntries();
        if (list.length && !list.some(function (x) { return x.id === st.activeId; })) {
          st.activeId = list[0].id;
          resetView();
        }
        render({ keepQueueScroll: true });
        return;
      }
      var delBtn = e.target.closest("[data-sn-del]");
      if (delBtn) {
        e.stopPropagation();
        var id = delBtn.getAttribute("data-sn-del");
        st.entries = st.entries.filter(function (x) {
          if (x.id === id && x.previewUrl) { try { URL.revokeObjectURL(x.previewUrl); } catch (er) {} }
          return x.id !== id;
        });
        if (st.activeId === id) { st.activeId = (st.entries[0] && st.entries[0].id) || ""; resetView(); }
        render({ keepQueueScroll: true });
        return;
      }
      var selItem = e.target.closest("[data-sn-sel]");
      if (selItem) { selectEntry(selItem.getAttribute("data-sn-sel")); return; }
      var modeBtn = e.target.closest("[data-sn-mode]");
      if (modeBtn) { st.pushMode = modeBtn.getAttribute("data-sn-mode"); render({ keepQueueScroll: true }); return; }
      var delRow = e.target.closest("[data-sn-delrow]");
      if (delRow) {
        var cur0 = activeEntry();
        if (cur0 && cur0.data) {
          cur0.data.items.splice(+delRow.getAttribute("data-sn-delrow"), 1);
          cur0.approved = false;
          validateData(cur0.data);
          render({ keepQueueScroll: true });
        }
        return;
      }
      var actBtn = e.target.closest("[data-sn-act]");
      if (!actBtn) return;
      var act = actBtn.getAttribute("data-sn-act");
      var cur = activeEntry();

      if (act === "prev") { stepEntry(-1); return; }
      if (act === "next") { stepEntry(1); return; }
      if (act === "zin") { st.zoom = Math.min(4, r2(st.zoom + 0.3)); applyTransformLive(); return; }
      if (act === "zout") { st.zoom = Math.max(0.5, r2(st.zoom - 0.3)); applyTransformLive(); return; }
      if (act === "zreset") { resetView(); applyTransformLive(); return; }
      if (act === "rot") { st.rot = (st.rot + 90) % 360; applyTransformLive(); return; }
      if (act === "lb") { st.lightbox = true; render({ keepQueueScroll: true }); return; }
      if (act === "lb-close") { st.lightbox = false; render({ keepQueueScroll: true }); return; }
      if (act === "scan-cur" && cur) { scanOne(cur); return; }
      if (act === "batch") { scanBatch(); return; }
      if (act === "push-batch") { pushAllApproved(); return; }
      if (act === "xlsx-all") { exportEntries(st.entries, "xlsx"); return; }
      if (act === "csv-all") { exportEntries(st.entries, "csv"); return; }
      if (act === "xlsx-one" && cur) { exportEntries([cur], "xlsx"); return; }
      if (act === "toggle-approve" && cur && cur.data) {
        var val = validateData(cur.data);
        if (!cur.approved && (!cur.data.items.length || !(val.computed > 0 || val.extracted > 0))) {
          toast("Pastikan minimal ada 1 item dengan nominal > Rp 0 sebelum menyetujui.", "warn");
          return;
        }
        cur.approved = !cur.approved;
        cur.approvedAt = cur.approved ? S.now() : "";
        toast(cur.approved ? "Hasil scan disetujui — siap disimpan ke portal." : "Approval dibatalkan untuk revisi.", cur.approved ? "ok" : "info");
        render({ keepQueueScroll: true });
        return;
      }
      if (act === "use-computed" && cur && cur.data) {
        cur.data.extracted_total = cur.data.computed_total;
        cur.approved = false;
        validateData(cur.data);
        toast("Total nota disesuaikan ke total hitungan rincian (" + rp(cur.data.computed_total) + ").", "ok");
        render({ keepQueueScroll: true });
        return;
      }
      if (act === "add-row" && cur && cur.data) {
        cur.data.items.push({ qty: 1, unit: "Pcs", name: "", unit_price: 0, subtotal: 0 });
        cur.approved = false;
        validateData(cur.data);
        render({ keepQueueScroll: true });
        return;
      }
      if ((act === "push" || act === "push-next") && cur && cur.data && !st.pushBusy) {
        if (!cur.approved) { toast("Setujui hasil scan (Approve) terlebih dahulu.", "warn"); return; }
        var cfg = currentPushCfg();
        st.pushBusy = true;
        render({ keepQueueScroll: true });
        pushToPortal(cur, cfg).then(function (saved) {
          st.pushBusy = false;
          cur.savedDoc = saved;
          toast("Berhasil disimpan ke " + saved.no + "!", "ok", { ms: 3500 });
          if (act === "push-next") {
            var list = filteredEntries();
            var idx = list.findIndex(function (x) { return x.id === cur.id; });
            if (idx >= 0 && idx + 1 < list.length) {
              st.activeId = list[idx + 1].id;
              resetView();
              render({ keepQueueScroll: true, revealActive: true });
              return;
            }
          }
          render({ keepQueueScroll: true });
        }, function (err) {
          st.pushBusy = false;
          toast((err && err.message) || "Gagal menyimpan ke portal.", "bad");
          render({ keepQueueScroll: true });
        });
      }
    });

    // Drag & Drop upload
    root.addEventListener("dragover", function (e) {
      var dz = e.target.closest("#sn-drop");
      if (!dz) return;
      e.preventDefault();
      dz.classList.add("is-over");
    });
    root.addEventListener("dragleave", function (e) {
      var dz = e.target.closest("#sn-drop");
      if (dz) dz.classList.remove("is-over");
    });
    root.addEventListener("drop", function (e) {
      var dz = e.target.closest("#sn-drop");
      if (!dz) return;
      e.preventDefault();
      dz.classList.remove("is-over");
      if (e.dataTransfer && e.dataTransfer.files) addFiles(e.dataTransfer.files);
    });

    S.ready().then(function () {
      st.pushProj = (S.current && S.current()) || "";
      render();
      checkAiConfig();
    });
  }

  window.DAScanNota = { validateData: validateData, buildExportData: buildExportData };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initApp);
  else initApp();
})();
