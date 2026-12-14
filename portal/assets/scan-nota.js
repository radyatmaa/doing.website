/* =========================================================
   do/ing architecture — Scan Nota & Invoice (AI)
   - Upload batch / foto kamera HP (resize warna ~1500px JPEG q=0.85, tanpa 1-bit B&W)
   - Ekstraksi Vision LLM terstruktur via portal/api/ai.php (action=extract_invoice)
   - Validasi matematika deterministik real-time (qty × harga == subtotal, Σ subtotal == total)
   - Review berdampingan (foto zoom/rotate + tabel edit langsung)
   - Ekspor Excel (.xlsx 2 lembar: Ringkasan_Nota + Rincian_Item) & CSV
   - 1-Klik dorong ke Pengeluaran (BYR), Kas Kecil (KAS), atau Penerimaan Barang (PNR) + lampirkan foto
   Tanpa pustaka luar; patuh CSP ketat.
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
  var r4 = function (x) { return Math.round((+x || 0) * 10000) / 10000; };

  function $(s, r) { return (r || document).querySelector(s); }
  function toast(m, t, o) { if (window.DAUI && DAUI.toast) DAUI.toast(m, t || "info", o || {}); }
  function getCsrf() {
    if (window.DAPortal && DAPortal.csrf) return DAPortal.csrf();
    try { return sessionStorage.getItem("da_csrf") || ""; } catch (e) { return ""; }
  }
  function uid() { return "sn-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7); }
  function norm(s) { return String(s || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, " "); }

  var KAS_KAT = ["Material kecil", "Transport & BBM", "Konsumsi lapangan", "Alat kerja kecil", "Upah harian lepas", "Administrasi & fotokopi", "Iuran lingkungan / parkir", "Lain-lain"];
  var BYR_KAT = ["Material", "Upah", "Alat", "Subkon", "Umum"];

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
            blob: blob,
            base64: b64,
            mimeType: "image/jpeg",
            previewUrl: previewUrl,
            fileName: baseName,
            origSize: file.size || 0,
            compSize: blob.size || 0,
            width: tw,
            height: th
          });
        }, "image/jpeg", 0.85);
      };
      img.src = origUrl;
    });
  }

  /* =========================================================
     2. DETERMINISTIC LIVE MATH VALIDATOR (CLIENT MIRROR)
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
      computed: computed,
      extracted: extracted,
      totalDiff: totalDiff,
      totalMismatch: totalMismatch,
      rowIssues: rowIssues,
      needsReview: d.needs_review,
      warnings: warnings
    };
  }

  /* =========================================================
     3. MASTER VENDOR MATCHER & ACTIVE PROJECT HELPERS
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
          out.push({ wbs: it.wbs, label: it.wbs + " — " + (it.group ? "[" + it.group + "] " : "") + String(it.name || "").replace(/^-\s*/, "") });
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
     4. EXPORT EXCEL (.XLSX) & CSV (SINGLE OR FULL BATCH)
     ========================================================= */
  function buildExportData(entries) {
    var sumRows = [["No", "Berkas", "Toko / Vendor", "Tanggal", "No. Nota / Invoice", "Pelanggan", "Status Bayar", "Metode Bayar", "Jml Item", "Total Tertera (Rp)", "Total Hitungan (Rp)", "Selisih (Rp)", "Status Audit", "Dokumen Portal"]];
    var itemRows = [["No Nota", "Berkas", "Toko / Vendor", "Tanggal", "No. Invoice", "No Baris", "Qty", "Satuan", "Nama Barang / Material", "Harga Satuan (Rp)", "Subtotal (Rp)", "Cek Matematika"]];

    entries.forEach(function (e, idx) {
      if (!e.data) return;
      var d = e.data;
      validateData(d);
      var docRef = e.savedDoc ? (e.savedDoc.type + " " + e.savedDoc.no) : "";
      sumRows.push([
        idx + 1,
        e.fileName,
        d.vendor_name || "",
        d.date || "",
        d.invoice_no || "",
        d.customer || "",
        d.payment_status || "",
        d.payment_method || "",
        (d.items || []).length,
        +d.extracted_total || 0,
        +d.computed_total || 0,
        +d.total_diff || 0,
        d.needs_review ? "PERLU CEK" : "COCOK",
        docRef
      ]);
      (d.items || []).forEach(function (it, ri) {
        itemRows.push([
          idx + 1,
          e.fileName,
          d.vendor_name || "",
          d.date || "",
          d.invoice_no || "",
          ri + 1,
          +it.qty || 0,
          it.unit || "",
          it.name || "",
          +it.unit_price || 0,
          +it.subtotal || 0,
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
      { name: "Ringkasan_Nota", rows: ex.sumRows, widths: [5, 22, 28, 12, 16, 20, 12, 14, 9, 18, 18, 15, 13, 18] },
      { name: "Rincian_Item", rows: ex.itemRows, widths: [8, 20, 26, 12, 16, 8, 9, 10, 38, 16, 16, 28] }
    ]);
    toast("Excel (.xlsx) " + ready.length + " nota berhasil diunduh.", "ok");
  }

  /* =========================================================
     5. PUSH TO PORTAL (BYR / KAS / PNR + ATTACH RECEIPT PHOTO)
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
    validateData(d);
    var proj = cfg.project || (S.current && S.current()) || "";
    if (!proj || !S.projects.get(proj)) throw new Error("Pilih proyek tujuan terlebih dahulu.");

    var grand = (+d.computed_total > 0) ? +d.computed_total : (+d.extracted_total || 0);
    if (!(grand > 0) && cfg.mode !== "PNR") throw new Error("Nilai total nota harus lebih dari Rp 0.");

    // Opsional: daftarkan vendor baru ke Master Vendor (VND)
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
        penerima: d.vendor_name || "Toko Bangunan",
        nilai: Math.round(grand),
        ket: itemizedSummary(d),
        bukti: filesArr
      };
      var byrDoc = S.docs.create("BYR", { data: byrData }, { project: proj, pattern: "BYR-{S}-{nnn}", note: "Dibuat dari Scan Nota AI" });
      await flushSafe();
      S.audit("Scan Nota → BYR", byrDoc.no + " · " + byrData.penerima + " · " + rp(byrData.nilai));
      return { type: "BYR", no: byrDoc.no, id: byrDoc.id, href: S.base() + "finance/#BYR:" + encodeURIComponent(byrDoc.id) };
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
      if (cfg.kasDocId && cfg.kasDocId !== "__new__") {
        kasDoc = S.docs.get(cfg.kasDocId, proj);
      }
      if (kasDoc) {
        kasDoc.data.rows = (kasDoc.data.rows || []).concat(newRows);
        if (fileMeta) kasDoc.data.foto = (kasDoc.data.foto || []).concat([fileMeta]);
        var totK = kasDoc.data.rows.reduce(function (a, r) { return a + (+r.nilai || 0); }, 0);
        kasDoc.data.keluar = totK;
        kasDoc.data.saldo = (+kasDoc.data.saldoAwal || 0) + (+kasDoc.data.isi || 0) - totK;
        kasDoc.data.minta = Math.max(0, (+kasDoc.data.plafon || 0) - kasDoc.data.saldo);
        kasDoc.history.push({ t: S.now(), by: (S.session() || {}).username || "", action: "Tambah nota AI", note: (d.vendor_name || "") + " · " + rp(grand) });
        S.docs.save(kasDoc);
      } else {
        var prev = S.docs.list({ type: "KAS", project: proj }).sort(function (a, b) { return (b.seq || 0) - (a.seq || 0); })[0];
        var saldoAwal = prev ? (+prev.data.saldo || 0) : 0;
        var plafon = prev ? (+prev.data.plafon || 5000000) : 5000000;
        var totNew = newRows.reduce(function (a, r) { return a + (+r.nilai || 0); }, 0);
        var endD = new Date(notaDate + "T00:00:00"); endD.setDate(endD.getDate() + 6);
        var sampai = endD.toISOString().slice(0, 10);
        kasDoc = S.docs.create("KAS", {
          data: {
            pemegang: (S.session() || {}).name || "",
            dari: notaDate,
            sampai: sampai,
            plafon: plafon,
            saldoAwal: saldoAwal,
            isi: 0,
            rows: newRows,
            foto: filesArr,
            keluar: totNew,
            saldo: saldoAwal - totNew,
            minta: Math.max(0, plafon - (saldoAwal - totNew)),
            catatan: "Dibuat dari Scan Nota AI (" + (d.vendor_name || "") + ")"
          }
        }, { project: proj, pattern: "KAS-{S}-{nn}", note: "Dibuat dari Scan Nota AI" });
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
          po: po.id,
          date: notaDate,
          items: pnrItems,
          itemsInit: true,
          foto: filesArr,
          catatan: "Dari Scan Nota/Surat Jalan AI — " + (d.vendor_name || po.data.vendor || "") + (d.invoice_no ? " (No. " + d.invoice_no + ")" : "")
        }
      }, { project: proj, pattern: "PNR-{S}-{nnn}", note: "Dibuat dari Scan Nota AI" });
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
      activeId: "",
      batchBusy: false,
      zoom: 1,
      rot: 0,
      lightbox: false,
      pushMode: "BYR",
      pushBusy: false,
      pushProj: ""
    };

    function activeEntry() {
      return st.entries.filter(function (e) { return e.id === st.activeId; })[0] || st.entries[0] || null;
    }

    function checkAiConfig() {
      fetch(S.apiUrl("ai.php?_=" + Date.now()), { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (j && j.ok) {
            st.aiReady = !!j.configured;
            st.aiModel = j.model || st.aiModel;
            if (Array.isArray(j.models) && j.models.length) st.aiModels = j.models;
          } else {
            st.aiReady = false;
          }
          render();
        }).catch(function () {
          st.aiReady = false;
          render();
        });
    }

    async function addFiles(fileList) {
      var files = Array.prototype.slice.call(fileList || []).filter(function (f) { return /^image\//i.test(f.type || ""); });
      if (!files.length) { toast("Pilih foto nota berformat JPG, PNG, atau WebP.", "warn"); return; }
      for (var i = 0; i < files.length; i++) {
        try {
          var prep = await preprocessReceipt(files[i]);
          var ent = {
            id: uid(),
            fileName: prep.fileName,
            blob: prep.blob,
            base64: prep.base64,
            mimeType: prep.mimeType,
            previewUrl: prep.previewUrl,
            origSize: prep.origSize,
            compSize: prep.compSize,
            width: prep.width,
            height: prep.height,
            status: "ready", // ready | scanning | done | error
            error: "",
            modelUsed: "",
            data: null,
            savedDoc: null
          };
          st.entries.push(ent);
          if (!st.activeId) st.activeId = ent.id;
        } catch (err) {
          toast((err && err.message) || "Gagal memuat gambar.", "bad");
        }
      }
      render();
      // Jika hanya 1 berkas baru ditambahkan dan belum ada yang berjalan, langsung pindai otomatis!
      if (files.length === 1 && !st.batchBusy && st.aiReady !== false) {
        var last = st.entries[st.entries.length - 1];
        if (last) {
          st.activeId = last.id;
          st.zoom = 1; st.rot = 0;
          scanOne(last);
        }
      }
    }

    async function scanOne(entry) {
      if (!entry || entry.status === "scanning") return;
      entry.status = "scanning";
      entry.error = "";
      render();
      try {
        var csrf = getCsrf();
        var body = {
          action: "extract_invoice",
          csrf: csrf,
          imageBase64: entry.base64,
          mimeType: entry.mimeType,
          mediaResolution: st.mediaResolution,
          model: st.selectedModel || ""
        };
        var res = await fetch(S.apiUrl("ai.php"), {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, Accept: "application/json" },
          body: JSON.stringify(body)
        });
        var j = await res.json().catch(function () { return null; });
        if (!res.ok || !j || !j.ok) {
          throw new Error((j && j.message) || ("Gagal memindai nota (HTTP " + res.status + ")."));
        }
        entry.data = j.result;
        validateData(entry.data);
        entry.modelUsed = j.model || st.aiModel;
        entry.status = "done";
        toast("Nota " + (entry.data.vendor_name || entry.fileName) + " selesai diekstrak (" + (entry.data.items || []).length + " item).", entry.data.needs_review ? "warn" : "ok");
      } catch (err) {
        entry.status = "error";
        entry.error = (err && err.message) || "Gagal menghubungi layanan AI.";
        toast(entry.error, "bad");
      }
      render();
    }

    async function scanBatch() {
      if (st.batchBusy) return;
      var todo = st.entries.filter(function (e) { return e.status === "ready" || e.status === "error"; });
      if (!todo.length) { toast("Semua nota di antrean sudah dipindai.", "info"); return; }
      st.batchBusy = true;
      render();
      for (var i = 0; i < todo.length; i++) {
        st.activeId = todo[i].id;
        await scanOne(todo[i]);
      }
      st.batchBusy = false;
      render();
      toast("Pemindaian batch selesai (" + todo.length + " nota).", "ok");
    }

    function render() {
      var projs = S.projects.list();
      if (!st.pushProj || !S.projects.get(st.pushProj)) {
        st.pushProj = (S.current && S.current()) || (projs[0] && projs[0].code) || "";
      }
      var cur = activeEntry();
      var readyToScan = st.entries.filter(function (e) { return e.status === "ready" || e.status === "error"; }).length;
      var doneCount = st.entries.filter(function (e) { return !!e.data; }).length;

      var h = "";

      // --- TOP SETTINGS & ACTION BAR ---
      h += '<div class="sn-bar">' +
        '<div class="sn-bar__grp">' +
          (st.aiReady === null
            ? '<span class="sn-status-pill">Memeriksa koneksi Gemini AI…</span>'
            : st.aiReady
              ? '<span class="sn-status-pill sn-status-pill--ok">● Gemini Vision Siap (' + esc(st.selectedModel || st.aiModel) + ")</span>"
              : '<span class="sn-status-pill sn-status-pill--bad">● Gemini API Key belum diatur CEO (D10 › Jurnal &amp; Situs)</span>') +
          '<select class="sn-sel" id="sn-res" aria-label="Mode resolusi gambar">' +
            '<option value="high"' + (st.mediaResolution === "high" ? " selected" : "") + '>Resolusi Tinggi (Nota Tulisan Tangan)</option>' +
            '<option value="medium"' + (st.mediaResolution === "medium" ? " selected" : "") + '>Resolusi Sedang (Struk Kasir Thermal — hemat)</option>' +
          "</select>" +
          '<select class="sn-sel" id="sn-model" aria-label="Model Gemini">' +
            '<option value="">Model Default (' + esc(st.aiModel) + ")</option>" +
            st.aiModels.map(function (m) {
              return '<option value="' + esc(m) + '"' + (st.selectedModel === m ? " selected" : "") + ">" + esc(m) + "</option>";
            }).join("") +
          "</select>" +
        "</div>" +
        '<div class="sn-bar__grp">' +
          (readyToScan ? '<button type="button" class="btn btn--sm btn--primary" data-sn-act="batch"' + (st.batchBusy ? " disabled" : "") + '>' + (st.batchBusy ? "Memindai batch…" : "Pindai Semua (" + readyToScan + ")") + "</button>" : "") +
          (doneCount ? '<button type="button" class="btn btn--sm" data-sn-act="xlsx-all">Ekspor Excel Semua (' + doneCount + ")</button>" : "") +
          (doneCount ? '<button type="button" class="btn btn--sm" data-sn-act="csv-all">Ekspor CSV</button>' : "") +
        "</div>" +
      "</div>";

      // --- DROPZONE ---
      h += '<div class="sn-drop" id="sn-drop">' +
        '<p class="sn-drop__title">Unggah Foto Nota Tulisan Tangan atau Struk Toko Bangunan</p>' +
        '<p class="sn-drop__sub">Mendukung upload banyak nota sekaligus (batch). Gambar otomatis diperkecil ke ~1500px berwarna (bukan hitam-putih) agar tulisan pena &amp; cap LUNAS tetap terbaca tajam.</p>' +
        '<div class="sn-drop__btns">' +
          '<label class="btn btn--primary" style="cursor:pointer">Pilih Foto Nota / Batch (.jpg, .png, .webp)<input type="file" id="sn-pick" accept="image/*" multiple hidden></label>' +
          '<label class="btn" style="cursor:pointer">Ambil Foto Kamera HP<input type="file" id="sn-cam" accept="image/*" capture="environment" hidden></label>' +
        "</div>" +
      "</div>";

      // --- QUEUE STRIP ---
      if (st.entries.length) {
        h += '<div class="sn-queue">';
        st.entries.forEach(function (e) {
          var isAct = cur && cur.id === e.id;
          var stTag = e.savedDoc ? '<span class="badge badge--ok">Tersimpan · ' + esc(e.savedDoc.no) + "</span>"
            : e.status === "scanning" ? '<span class="badge badge--info">Memindai…</span>'
            : e.status === "error" ? '<span class="badge badge--bad">Galat</span>'
            : e.data ? (e.data.needs_review ? '<span class="badge badge--warn">Perlu Cek</span>' : '<span class="badge badge--ok">Cocok ✓</span>')
            : '<span class="badge badge--neutral">Siap Pindai</span>';
          var label = (e.data && e.data.vendor_name) || e.fileName;
          var sub = e.data ? rp(e.data.computed_total || e.data.extracted_total) : (Math.max(1, Math.round(e.compSize / 1024)) + " KB");
          h += '<div class="sn-qitem' + (isAct ? " is-active" : "") + '" data-sn-sel="' + esc(e.id) + '" role="button" tabindex="0">' +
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

      // --- SIDE-BY-SIDE REVIEW WORKSPACE ---
      if (cur) {
        var d = cur.data;
        var vMatch = d && d.vendor_name ? findMasterVendor(d.vendor_name) : null;
        h += '<div class="sn-work">';

        // LEFT PANE: RECEIPT IMAGE VIEWER
        h += '<section class="sn-pane">' +
          '<div class="sn-pane__head">' +
            '<h3>Foto Nota Asli</h3>' +
            '<div class="sn-bar__grp">' +
              '<button type="button" class="btn btn--sm" data-sn-act="zout" title="Perkecil">−</button>' +
              '<span class="small muted">' + Math.round(st.zoom * 100) + '%</span>' +
              '<button type="button" class="btn btn--sm" data-sn-act="zin" title="Perbesar">+</button>' +
              '<button type="button" class="btn btn--sm" data-sn-act="rot" title="Putar 90°">↻ 90°</button>' +
              '<button type="button" class="btn btn--sm" data-sn-act="zreset">Reset</button>' +
              '<button type="button" class="btn btn--sm" data-sn-act="lb" title="Layar penuh">⤢</button>' +
            "</div>" +
          "</div>" +
          '<div class="sn-viewer">' +
            '<img src="' + esc(cur.previewUrl) + '" alt="' + esc(cur.fileName) + '" style="transform:scale(' + st.zoom + ") rotate(" + st.rot + 'deg)">' +
          "</div>" +
          '<div class="sn-viewer__bar">' +
            '<span>' + esc(cur.fileName) + " · " + cur.width + "×" + cur.height + "px · " + Math.max(1, Math.round(cur.origSize / 1024)) + " KB → " + Math.max(1, Math.round(cur.compSize / 1024)) + " KB</span>" +
            '<button type="button" class="btn btn--sm btn--primary" data-sn-act="scan-cur"' + (cur.status === "scanning" ? " disabled" : "") + '>' + (cur.status === "scanning" ? "Memindai dengan Gemini…" : (cur.data ? "Pindai Ulang AI" : "Pindai Nota Ini")) + "</button>" +
          "</div>" +
        "</section>";

        // RIGHT PANE: STRUCTURED REVIEW + MATH AUDIT + PUSH TO PORTAL
        h += '<section class="sn-pane">' +
          '<div class="sn-pane__head">' +
            '<h3>Hasil Ekstraksi &amp; Audit Matematika</h3>' +
            '<div class="sn-bar__grp">' +
              (cur.modelUsed ? '<span class="badge badge--neutral">' + esc(cur.modelUsed) + "</span>" : "") +
              (d ? '<button type="button" class="btn btn--sm" data-sn-act="xlsx-one">Unduh Excel</button>' : "") +
            "</div>" +
          "</div>" +
          '<div class="sn-pane__body">';

        if (cur.status === "scanning") {
          h += '<p class="muted" style="padding:24px 0;text-align:center">Sedang membaca foto nota &amp; mengaudit angka dengan Gemini Vision…</p>';
        } else if (cur.status === "error") {
          h += '<div class="sn-audit sn-audit--bad"><strong>Pemindaian gagal</strong><p class="small" style="margin:0">' + esc(cur.error) + '</p><div><button type="button" class="btn btn--sm btn--primary" data-sn-act="scan-cur">Coba Pindai Ulang</button></div></div>';
        } else if (!d) {
          h += '<p class="muted" style="padding:20px 0;text-align:center">Klik <strong>Pindai Nota Ini</strong> untuk mengekstrak data toko, tanggal, dan rincian item secara otomatis.</p>';
        } else {
          var v = validateData(d);
          var audCls = v.totalMismatch || v.rowIssues > 0 ? "sn-audit--bad" : v.needsReview ? "sn-audit--warn" : "sn-audit--ok";
          h += '<div class="sn-audit ' + audCls + '">' +
            '<div class="sn-audit__top">' +
              '<strong>' + (v.needsReview ? "⚠ Perlu Tinjau Sebelum Simpan" : "✓ Validasi Matematika Cocok 100%") + "</strong>" +
              (v.totalMismatch || (v.extracted <= 0 && v.computed > 0)
                ? '<button type="button" class="btn btn--sm btn--primary" data-sn-act="use-computed">Pakai Total Hitungan (' + esc(rp(v.computed)) + ")</button>"
                : "") +
            "</div>" +
            '<div class="sn-audit__nums">' +
              '<span>Total Tertera di Nota: <strong>' + esc(rp(v.extracted)) + "</strong></span>" +
              '<span>Total Hitungan Rincian: <strong>' + esc(rp(v.computed)) + "</strong></span>" +
              (v.totalDiff !== 0 ? '<span>Selisih: <strong>' + esc(rp(Math.abs(v.totalDiff))) + "</strong></span>" : "") +
            "</div>" +
            (v.warnings.length ? '<ul class="sn-audit__list">' + v.warnings.map(function (w) { return "<li>" + esc(w) + "</li>"; }).join("") + "</ul>" : "") +
          "</div>";

          // HEADER FIELDS
          h += '<div class="sn-hgrid">' +
            '<label class="sn-field sn-field--2"><span>Nama Toko / Vendor ' + (vMatch ? '<em class="badge badge--ok">Cocok Master: ' + esc(vMatch.data.nama) + "</em>" : '<em class="badge badge--neutral">Vendor Baru</em>') + '</span><input class="sn-in" data-h="vendor_name" value="' + esc(d.vendor_name || "") + '" placeholder="mis. TB Berkah Mandiri"></label>' +
            '<label class="sn-field"><span>Tanggal Nota</span><input class="sn-in" type="date" data-h="date" value="' + esc(d.date || "") + '"></label>' +
            '<label class="sn-field"><span>No. Nota / Invoice</span><input class="sn-in" data-h="invoice_no" value="' + esc(d.invoice_no || "") + '" placeholder="mis. BCWO8"></label>' +
            '<label class="sn-field"><span>Status Bayar</span><input class="sn-in" data-h="payment_status" value="' + esc(d.payment_status || "") + '" placeholder="LUNAS / TEMPO / DP"></label>' +
            '<label class="sn-field"><span>Metode Bayar</span><input class="sn-in" data-h="payment_method" value="' + esc(d.payment_method || "") + '" placeholder="Tunai / Transfer / QRIS"></label>' +
            '<label class="sn-field sn-field--2"><span>Pelanggan / Catatan Nota</span><input class="sn-in" data-h="notes" value="' + esc(d.notes || d.customer || "") + '" placeholder="Opsional"></label>' +
            '<label class="sn-field"><span>Total Tertera (Rp)</span><input class="sn-in sn-in--num" type="number" step="any" data-h="extracted_total" value="' + esc(d.extracted_total || 0) + '"></label>' +
          "</div>";

          // EDITABLE LINE ITEMS TABLE
          h += '<div class="sn-twrap"><table class="sn-table"><thead><tr>' +
            '<th class="ctr" style="width:34px">#</th>' +
            '<th style="width:74px" class="num">Qty</th>' +
            '<th style="width:74px">Satuan</th>' +
            '<th>Nama Barang / Material</th>' +
            '<th style="width:118px" class="num">Harga Satuan</th>' +
            '<th style="width:124px" class="num">Subtotal</th>' +
            '<th class="ctr" style="width:44px">Cek</th>' +
            '<th class="ctr" style="width:32px"></th>' +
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

          // 1-CLICK PUSH TO PORTAL PANEL
          var secs = st.pushProj ? rabSections(st.pushProj) : [];
          var pos = st.pushProj ? approvedPOs(st.pushProj) : [];
          var kasDrafts = st.pushProj ? draftKasDocs(st.pushProj) : [];
          var wbsList = st.pushProj ? rabItemsFlat(st.pushProj) : [];

          if (cur.savedDoc) {
            h += '<div class="sn-saved-box">' +
              '<p><strong>Tersimpan ke Portal!</strong> Dokumen <strong>' + esc(cur.savedDoc.no) + "</strong> sudah dibuat beserta lampiran foto notanya.</p>" +
              '<a class="btn btn--sm btn--primary" href="' + esc(cur.savedDoc.href) + '">Buka ' + esc(cur.savedDoc.no) + " ↗</a>" +
            "</div>";
          }

          h += '<div class="sn-push">' +
            '<div class="sn-bar__grp" style="justify-content:space-between;width:100%">' +
              '<strong style="font-size:13.5px">Dorong 1-Klik ke Portal Internal</strong>' +
              '<div class="sn-tabs">' +
                '<button type="button" class="sn-tab' + (st.pushMode === "BYR" ? " is-on" : "") + '" data-sn-mode="BYR">Pengeluaran (BYR)</button>' +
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
              '<label class="sn-field"><span>Kategori / Seksi RAB (Cost Control)</span><select class="sn-in" id="sn-byr-sec">' +
                '<option value="">— Opsional / belum dialokasikan —</option>' +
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

          h += '<div class="sn-bar__grp" style="justify-content:space-between;width:100%">' +
            '<div style="display:flex;flex-direction:column;gap:6px">' +
              '<label class="sn-chk"><input type="checkbox" id="sn-attach" checked> Lampirkan foto nota terkompresi secara otomatis</label>' +
              (!vMatch && d.vendor_name ? '<label class="sn-chk"><input type="checkbox" id="sn-reg-vnd" checked> Daftarkan <strong>' + esc(d.vendor_name) + '</strong> ke Master Vendor (VND)</label>' : "") +
              (st.pushMode === "KAS" && (d.items || []).length > 1 ? '<label class="sn-chk"><input type="checkbox" id="sn-kas-split"> Pecah setiap baris item menjadi baris pengeluaran terpisah di Kas Kecil</label>' : "") +
            "</div>" +
            '<button type="button" class="btn btn--primary" data-sn-act="push"' + (st.pushBusy || !projs.length ? " disabled" : "") + '>' +
              (st.pushBusy ? "Menyimpan &amp; mengunggah foto…" : ("Simpan ke " + (st.pushMode === "BYR" ? "Pengeluaran (BYR)" : st.pushMode === "KAS" ? "Kas Kecil (KAS)" : "Penerimaan Barang (PNR)"))) +
            "</button>" +
          "</div>";

          h += "</div>"; // end .sn-push
        }

        h += "</div></section></div>"; // end right pane & .sn-work
      }

      if (st.lightbox && cur) {
        h += '<div class="sn-lb" data-sn-act="lb-close">' +
          '<button type="button" class="sn-lb__close" data-sn-act="lb-close" aria-label="Tutup">×</button>' +
          '<img src="' + esc(cur.previewUrl) + '" alt="' + esc(cur.fileName) + '" style="transform:rotate(' + st.rot + 'deg)">' +
        "</div>";
      }

      root.innerHTML = h;
    }

    // --- EVENT DELEGATION (STRICT CSP) ---
    root.addEventListener("change", function (e) {
      var t = e.target;
      if (t.id === "sn-pick" || t.id === "sn-cam") {
        addFiles(t.files);
        t.value = "";
        return;
      }
      if (t.id === "sn-res") { st.mediaResolution = t.value; return; }
      if (t.id === "sn-model") { st.selectedModel = t.value; render(); return; }
      if (t.id === "sn-proj") { st.pushProj = t.value; render(); return; }

      var cur = activeEntry();
      if (!cur || !cur.data) return;
      var hf = t.getAttribute("data-h");
      if (hf) {
        cur.data[hf] = hf === "extracted_total" ? (+t.value || 0) : t.value;
        validateData(cur.data);
        render();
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
          if (itf === "qty" || itf === "unit_price") {
            row.subtotal = r2((+row.qty || 0) * (+row.unit_price || 0));
          }
        } else {
          row[itf] = t.value;
        }
        validateData(cur.data);
        render();
      }
    });

    root.addEventListener("click", function (e) {
      var delBtn = e.target.closest("[data-sn-del]");
      if (delBtn) {
        e.stopPropagation();
        var id = delBtn.getAttribute("data-sn-del");
        st.entries = st.entries.filter(function (x) {
          if (x.id === id && x.previewUrl) { try { URL.revokeObjectURL(x.previewUrl); } catch (er) {} }
          return x.id !== id;
        });
        if (st.activeId === id) st.activeId = (st.entries[0] && st.entries[0].id) || "";
        st.zoom = 1; st.rot = 0;
        render();
        return;
      }
      var selItem = e.target.closest("[data-sn-sel]");
      if (selItem) {
        st.activeId = selItem.getAttribute("data-sn-sel");
        st.zoom = 1; st.rot = 0;
        render();
        return;
      }
      var modeBtn = e.target.closest("[data-sn-mode]");
      if (modeBtn) {
        st.pushMode = modeBtn.getAttribute("data-sn-mode");
        render();
        return;
      }
      var delRow = e.target.closest("[data-sn-delrow]");
      if (delRow) {
        var cur0 = activeEntry();
        if (cur0 && cur0.data) {
          cur0.data.items.splice(+delRow.getAttribute("data-sn-delrow"), 1);
          validateData(cur0.data);
          render();
        }
        return;
      }
      var actBtn = e.target.closest("[data-sn-act]");
      if (!actBtn) return;
      var act = actBtn.getAttribute("data-sn-act");
      var cur = activeEntry();

      if (act === "zin") { st.zoom = Math.min(3, r2(st.zoom + 0.25)); render(); return; }
      if (act === "zout") { st.zoom = Math.max(0.5, r2(st.zoom - 0.25)); render(); return; }
      if (act === "zreset") { st.zoom = 1; st.rot = 0; render(); return; }
      if (act === "rot") { st.rot = (st.rot + 90) % 360; render(); return; }
      if (act === "lb") { st.lightbox = true; render(); return; }
      if (act === "lb-close") { if (e.target.tagName !== "IMG") { st.lightbox = false; render(); } return; }
      if (act === "scan-cur" && cur) { scanOne(cur); return; }
      if (act === "batch") { scanBatch(); return; }
      if (act === "xlsx-all") { exportEntries(st.entries, "xlsx"); return; }
      if (act === "csv-all") { exportEntries(st.entries, "csv"); return; }
      if (act === "xlsx-one" && cur) { exportEntries([cur], "xlsx"); return; }
      if (act === "use-computed" && cur && cur.data) {
        cur.data.extracted_total = cur.data.computed_total;
        validateData(cur.data);
        toast("Total nota disesuaikan ke total hitungan rincian (" + rp(cur.data.computed_total) + ").", "ok");
        render();
        return;
      }
      if (act === "add-row" && cur && cur.data) {
        cur.data.items.push({ qty: 1, unit: "Pcs", name: "", unit_price: 0, subtotal: 0 });
        validateData(cur.data);
        render();
        return;
      }
      if (act === "push" && cur && cur.data && !st.pushBusy) {
        var cfg = {
          mode: st.pushMode,
          project: ($("#sn-proj", root) || {}).value || st.pushProj,
          attachPhoto: !!($("#sn-attach", root) && $("#sn-attach", root).checked),
          registerVendor: !!($("#sn-reg-vnd", root) && $("#sn-reg-vnd", root).checked),
          byrKategori: ($("#sn-byr-kat", root) || {}).value || "Material",
          byrSeksi: ($("#sn-byr-sec", root) || {}).value || "",
          byrPo: ($("#sn-byr-po", root) || {}).value || "",
          kasKategori: ($("#sn-kas-kat", root) || {}).value || "Material kecil",
          kasDocId: ($("#sn-kas-doc", root) || {}).value || "__new__",
          kasWbs: ($("#sn-kas-wbs", root) || {}).value || "",
          kasSplitItems: !!($("#sn-kas-split", root) && $("#sn-kas-split", root).checked),
          pnrPo: ($("#sn-pnr-po", root) || {}).value || ""
        };
        st.pushBusy = true;
        render();
        pushToPortal(cur, cfg).then(function (saved) {
          st.pushBusy = false;
          cur.savedDoc = saved;
          toast("Berhasil disimpan ke " + saved.no + "!", "ok", { ms: 4000 });
          render();
        }, function (err) {
          st.pushBusy = false;
          toast((err && err.message) || "Gagal menyimpan ke portal.", "bad");
          render();
        });
      }
    });

    // Drag & Drop handlers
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
