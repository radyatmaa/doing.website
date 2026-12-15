/* =========================================================
   do/ing architecture — Scan Nota & Invoice (AI)
   - Upload batch / foto kamera HP (resize warna ~1500px JPEG q=0.85)
   - Pencegahan Nota Duplikat 3 Lapis:
       1) Sidik jari file eksak (SHA-256 file asli & hasil kompres) + visual pHash (dHash 64-bit)
          → otomatis mendeteksi file sama / foto kompres ulang WhatsApp sebelum memindai AI
       2) Deteksi isi nota (No. Nota + Toko, atau Toko + Tanggal + Nominal) lintas antrean & portal
       3) Penguncian permanen untuk file sama & nota tersimpan agar tidak bisa masuk berulang
   - Alur 4 langkah sederhana (Unggah → Pindai → Cek & Tandai Benar → Simpan),
     edit tabel tanpa kehilangan fokus (Tab lancar), dan simpan konfigurasi per nota
   - Zoom mulus (50%–400%, scroll wheel, klik 2×) + geser foto (mouse & sentuh)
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
  function askConfirm(msg, opts) {
    if (window.DAUI && DAUI.confirm) return DAUI.confirm(msg, opts || {});
    return Promise.resolve(true);
  }
  function getCsrf() {
    if (window.DAPortal && DAPortal.csrf) return DAPortal.csrf();
    try { return sessionStorage.getItem("da_csrf") || ""; } catch (e) { return ""; }
  }
  function uid() { return "sn-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7); }
  function norm(s) { return String(s || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(); }

  var KAS_KAT = ["Material kecil", "Transport & BBM", "Konsumsi lapangan", "Alat kerja kecil", "Upah harian lepas", "Administrasi & fotokopi", "Iuran lingkungan / parkir", "Lain-lain"];
  var BYR_KAT = ["Material", "Alat", "SMKK (K3)", "Subkon", "Umum"];

  /* =========================================================
     1. CRYPTOGRAPHIC & PERCEPTUAL RECEIPT FINGERPRINTING
     ========================================================= */
  var POP4 = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4];

  function fallbackHashBytes(bytes) {
    var h1 = 0x811c9dc5 >>> 0, h2 = 0x01000193 >>> 0;
    for (var i = 0; i < bytes.length; i++) {
      var b = bytes[i];
      h1 ^= b; h1 = Math.imul(h1, 0x01000193) >>> 0;
      h2 ^= (b + (i & 255)) & 255; h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
    }
    return "fb-" + h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0") + "-" + bytes.length.toString(16);
  }

  function sha256Hex(arrayBuffer) {
    var bytes = new Uint8Array(arrayBuffer || new ArrayBuffer(0));
    if (typeof window !== "undefined" && window.crypto && window.crypto.subtle && typeof window.crypto.subtle.digest === "function") {
      return window.crypto.subtle.digest("SHA-256", bytes).then(function (digest) {
        var out = new Uint8Array(digest), hex = "";
        for (var i = 0; i < out.length; i++) hex += out[i].toString(16).padStart(2, "0");
        return hex;
      }).catch(function () {
        return fallbackHashBytes(bytes);
      });
    }
    return Promise.resolve(fallbackHashBytes(bytes));
  }

  function blobToBuffer(blob) {
    if (!blob) return Promise.resolve(new ArrayBuffer(0));
    if (typeof blob.arrayBuffer === "function") return blob.arrayBuffer();
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(fr.result || new ArrayBuffer(0)); };
      fr.onerror = function () { reject(new Error("Gagal membaca berkas.")); };
      fr.readAsArrayBuffer(blob);
    });
  }

  /* 64-bit Difference Hash (dHash) pada kanvas 9×8 abu-abu:
     menangkap foto nota yang sama meski dikompres ulang WhatsApp / diubah resolusinya. */
  function computeDHash(img) {
    try {
      var cv = document.createElement("canvas");
      cv.width = 9; cv.height = 8;
      var ctx = cv.getContext("2d");
      if (!ctx) return "";
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, 9, 8);
      ctx.drawImage(img, 0, 0, 9, 8);
      var px = ctx.getImageData(0, 0, 9, 8).data;
      var hex = "";
      for (var y = 0; y < 8; y++) {
        var rowBits = 0;
        for (var x = 0; x < 8; x++) {
          var i1 = (y * 9 + x) * 4, i2 = (y * 9 + x + 1) * 4;
          var l1 = px[i1] * 0.299 + px[i1 + 1] * 0.587 + px[i1 + 2] * 0.114;
          var l2 = px[i2] * 0.299 + px[i2 + 1] * 0.587 + px[i2 + 2] * 0.114;
          rowBits = (rowBits << 1) | (l1 > l2 ? 1 : 0);
        }
        hex += rowBits.toString(16).padStart(2, "0");
      }
      return hex;
    } catch (e) {
      return "";
    }
  }

  function hammingHex(a, b) {
    if (!a || !b || a.length !== b.length || a.length !== 16) return 999;
    var dist = 0;
    for (var i = 0; i < 16; i++) {
      var x = parseInt(a.charAt(i), 16) ^ parseInt(b.charAt(i), 16);
      if (isNaN(x)) return 999;
      dist += POP4[x & 15];
    }
    return dist;
  }

  /* =========================================================
     2. CLIENT-SIDE COLOR IMAGE PREPROCESSOR (~1500px JPEG q=0.85)
     ========================================================= */
  function preprocessReceipt(file) {
    return new Promise(function (resolve, reject) {
      if (!file || !/^image\//i.test(file.type || "")) {
        return reject(new Error("Berkas harus berupa gambar foto nota (JPG, PNG, atau WebP)."));
      }
      var origBufPromise = blobToBuffer(file).then(sha256Hex).catch(function () { return ""; });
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
        var pHash = computeDHash(img);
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
          Promise.all([origBufPromise, blobToBuffer(blob).then(sha256Hex).catch(function () { return ""; })]).then(function (hashes) {
            resolve({
              blob: blob, base64: b64, mimeType: "image/jpeg", previewUrl: previewUrl,
              fileName: baseName, origName: file.name || baseName,
              origSize: file.size || 0, compSize: blob.size || 0, width: tw, height: th,
              origHash: hashes[0] || "", compHash: hashes[1] || "", pHash: pHash
            });
          });
        }, "image/jpeg", 0.85);
      };
      img.src = origUrl;
    });
  }

  /* =========================================================
     3. DUPLICATE DETECTION ENGINE (3 LAYERS: FILE / VISUAL / CONTENT)
     ========================================================= */
  function normVendor(s) {
    return norm(s)
      .replace(/^(tb|toko|ud|pt|cv|pd|fa|rm|warung|depot|bengkel|supplier|material|bangunan)\s+/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }
  function normInvNo(s) {
    var x = String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    if (x.length < 3) return "";
    if (/^(0+|none|null|na|tidakada|cash|tunai|lunas|nota|struk|bon|inv|invoice)$/.test(x)) return "";
    return x;
  }
  function normFileName(s) {
    return String(s || "").trim().toLowerCase().replace(/\.[^.]+$/, "").replace(/[^a-z0-9]+/g, "");
  }
  function vendorSimilar(a, b) {
    a = normVendor(a); b = normVendor(b);
    if (!a || !b) return false;
    if (a === b) return true;
    if (a.length >= 4 && b.length >= 4 && (a.indexOf(b) >= 0 || b.indexOf(a) >= 0)) return true;
    var ta = a.split(" ").filter(function (t) { return t.length >= 3; });
    var tb = b.split(" ").filter(function (t) { return t.length >= 3; });
    if (!ta.length || !tb.length) return false;
    var hit = 0;
    ta.forEach(function (t) { if (tb.indexOf(t) >= 0) hit++; });
    return (hit / Math.max(ta.length, tb.length)) >= 0.6;
  }
  function docHrefFor(type, id) {
    if (S.href) {
      var u = S.href(type, id);
      if (u) return u;
    }
    var p = type === "KAS" ? "finance/kas-kecil/" : type === "PNR" ? "pengadaan/" : "finance/pengeluaran/";
    return S.base() + p + "#" + type + ":" + encodeURIComponent(id);
  }
  function entryGrand(d) {
    if (!d) return 0;
    return Math.round((+d.computed_total > 0) ? +d.computed_total : (+d.extracted_total || 0));
  }
  function buildFingerprint(entry, d) {
    return {
      origHash: entry.origHash || "",
      compHash: entry.compHash || "",
      pHash: entry.pHash || "",
      origName: entry.origName || entry.fileName || "",
      origSize: entry.origSize || 0,
      compSize: entry.compSize || 0,
      vendor: (d && d.vendor_name) || "",
      date: (d && d.date) || "",
      total: entryGrand(d),
      invoiceNo: (d && d.invoice_no) || "",
      savedAt: S.now ? S.now() : new Date().toISOString()
    };
  }
  function collectSavedReceipts(targetProj) {
    var records = [];
    var seenProj = {};
    var projList = [];
    if (targetProj) { projList.push(targetProj); seenProj[targetProj] = 1; }
    (S.projects && S.projects.list ? S.projects.list() : []).forEach(function (p) {
      if (p && p.code && !seenProj[p.code]) { projList.push(p.code); seenProj[p.code] = 1; }
    });
    if (!projList.length && S.current && S.current()) projList.push(S.current());

    function isLive(doc) {
      return doc && doc.status !== "dikembalikan" && doc.status !== "ditolak";
    }

    projList.forEach(function (code) {
      var isTarget = !targetProj || code === targetProj;
      ["BYR", "BYT", "KAS", "PNR"].forEach(function (tp) {
        var docs = S.docs.list({ type: tp, project: code, where: isLive });
        docs.forEach(function (doc) {
          var x = doc.data || {};
          var files = [].concat(x.bukti || [], x.foto || []).filter(Boolean);
          var fps = [];
          if (x._receiptFp && typeof x._receiptFp === "object") fps.push(x._receiptFp);
          if (Array.isArray(x._receiptFps)) {
            x._receiptFps.forEach(function (fp) { if (fp && typeof fp === "object") fps.push(fp); });
          }

          if (tp === "KAS") {
            var rows = Array.isArray(x.rows) ? x.rows : [];
            if (rows.length) {
              rows.forEach(function (r, idx) {
                if (!r) return;
                var rowFps = r._receiptFp ? [r._receiptFp] : (idx === 0 ? fps : []);
                var rawU = String(r.uraian || "");
                var vendGuess = (r._receiptFp && r._receiptFp.vendor) || rawU.split(/\s+[—–-]\s+|\s*\(/)[0] || "";
                records.push({
                  isTarget: isTarget, project: code, type: tp, id: doc.id, no: doc.no,
                  status: doc.status, href: docHrefFor(tp, doc.id),
                  date: String(r.tgl || x.dari || "").slice(0, 10),
                  vendor: vendGuess,
                  invNo: (r._receiptFp && r._receiptFp.invoiceNo) || r.bukti || "",
                  total: Math.round(+r.nilai || 0),
                  fps: rowFps,
                  files: idx === 0 ? files : []
                });
              });
            }
            if (fps.length || files.length) {
              records.push({
                isTarget: isTarget, project: code, type: tp, id: doc.id, no: doc.no,
                status: doc.status, href: docHrefFor(tp, doc.id),
                date: String(x.dari || "").slice(0, 10),
                vendor: "", invNo: "", total: Math.round(+x.keluar || 0),
                fps: fps, files: files, fileOnly: true
              });
            }
            return;
          }

          var vendor = x.penerima || "";
          var invNo = x.noNota || "";
          if (tp === "PNR") {
            var mV = String(x.catatan || "").match(/AI\s+[—–-]\s+([^(\n]+)/i);
            if (mV) vendor = mV[1].trim();
            var mI = String(x.catatan || "").match(/\(No\.\s*([^)]+)\)/i);
            if (mI) invNo = mI[1].trim();
          }
          records.push({
            isTarget: isTarget, project: code, type: tp, id: doc.id, no: doc.no,
            status: doc.status, href: docHrefFor(tp, doc.id),
            date: String(x.date || "").slice(0, 10),
            vendor: vendor, invNo: invNo,
            total: Math.round(+x.nilai || 0),
            fps: fps, files: files
          });
        });
      });
    });
    return records;
  }

  function matchFileSig(entry, fpOrFile) {
    if (!entry || !fpOrFile) return null;
    if (entry.origHash && fpOrFile.origHash && entry.origHash === fpOrFile.origHash) {
      return { kind: "exact_file", detail: "File gambar 100% identik (SHA-256 sama persis)." };
    }
    if (entry.compHash && fpOrFile.compHash && entry.compHash === fpOrFile.compHash) {
      return { kind: "exact_file", detail: "Hasil kompresi gambar 100% identik." };
    }
    if (entry.pHash && fpOrFile.pHash) {
      var dist = hammingHex(entry.pHash, fpOrFile.pHash);
      if (dist <= 5) {
        var sim = Math.round((64 - dist) / 64 * 100);
        return { kind: "same_photo", detail: "Foto nota identik secara visual (kemiripan " + sim + "%, termasuk salinan kompres ulang/WhatsApp)." };
      }
    }
    // Fallback untuk dokumen lama sebelum fitur sidik jari: cocokkan nama file + ukuran byte asli
    var fnA = normFileName(entry.origName || entry.fileName);
    var fnB = normFileName(fpOrFile.origName || fpOrFile.name);
    if (fnA && fnB && fnA === fnB && fnA.length >= 4) {
      if (entry.origSize > 4096 && fpOrFile.origSize > 4096 && entry.origSize === fpOrFile.origSize) {
        return { kind: "exact_file", detail: "Nama berkas dan ukuran asli (" + Math.round(entry.origSize / 1024) + " KB) sama persis." };
      }
      if (entry.compSize > 4096 && fpOrFile.size > 4096 && entry.compSize === fpOrFile.size) {
        return { kind: "exact_file", detail: "Nama berkas dan ukuran file (" + Math.round(entry.compSize / 1024) + " KB) sama persis." };
      }
    }
    return null;
  }

  function matchContentSig(dataA, recB) {
    if (!dataA || !recB || recB.fileOnly) return null;
    var invA = normInvNo(dataA.invoice_no);
    var invB = normInvNo(recB.invNo);
    var vendA = dataA.vendor_name || "";
    var vendB = recB.vendor || "";
    var dateA = String(dataA.date || "").slice(0, 10);
    var dateB = String(recB.date || "").slice(0, 10);
    var totA = entryGrand(dataA);
    var totB = Math.round(+recB.total || 0);
    var sameVend = vendorSimilar(vendA, vendB);
    var sameTot = totA > 0 && totB > 0 && Math.abs(totA - totB) <= Math.max(100, Math.round(totA * 0.002));

    if (invA && invB && invA === invB && (sameVend || (invA.length >= 5 && sameTot))) {
      return {
        kind: "same_invoice",
        detail: "Nomor nota (" + (dataA.invoice_no || recB.invNo) + ") dan toko/nominal sudah tercatat."
      };
    }
    if (sameVend && dateA && dateB && dateA === dateB && sameTot) {
      return {
        kind: "same_content",
        detail: "Toko (" + (recB.vendor || vendA) + "), tanggal (" + dateA + "), dan nominal (" + rp(totB) + ") sama persis."
      };
    }
    return null;
  }

  function checkDuplicate(entry, queueEntries, targetProj) {
    if (!entry) return null;
    var saved = collectSavedReceipts(targetProj);
    var i, j, rec, hit;

    // 1. Cek sidik jari file & visual terhadap dokumen yang SUDAH TERSIMPAN di portal (Hard Block!)
    for (i = 0; i < saved.length; i++) {
      rec = saved[i];
      if (entry.savedDoc && rec.id === entry.savedDoc.id) continue;
      for (j = 0; j < (rec.fps || []).length; j++) {
        hit = matchFileSig(entry, rec.fps[j]);
        if (hit) {
          return {
            level: "hard", source: "portal", kind: hit.kind, detail: hit.detail,
            doc: {
              type: rec.type, no: rec.no, id: rec.id, href: rec.href, project: rec.project,
              date: rec.date, vendor: (rec.fps[j].vendor || rec.vendor), nilai: (rec.fps[j].total || rec.total),
              status: rec.status
            }
          };
        }
      }
      for (j = 0; j < (rec.files || []).length; j++) {
        hit = matchFileSig(entry, rec.files[j]);
        if (hit) {
          return {
            level: "hard", source: "portal", kind: hit.kind, detail: hit.detail,
            doc: {
              type: rec.type, no: rec.no, id: rec.id, href: rec.href, project: rec.project,
              date: rec.date, vendor: rec.vendor, nilai: rec.total, status: rec.status
            }
          };
        }
      }
    }

    // 2. Cek file/visual terhadap nota lain di antrean saat ini (Hard Block!)
    var q = Array.isArray(queueEntries) ? queueEntries : [];
    var myIdx = q.findIndex(function (x) { return x && x.id === entry.id; });
    for (i = 0; i < q.length; i++) {
      var other = q[i];
      if (!other || other.id === entry.id) continue;
      // Untuk pasangan dalam antrean, tandai nota yang masuk lebih belakangan (atau yang belum tersimpan)
      if (myIdx >= 0 && i > myIdx && !other.savedDoc) continue;
      hit = matchFileSig(entry, other);
      if (hit) {
        return {
          level: "hard", source: "queue", kind: hit.kind, detail: hit.detail,
          queueId: other.id, queueIdx: i + 1,
          queueName: (other.data && other.data.vendor_name) || other.fileName,
          doc: other.savedDoc || null
        };
      }
    }

    // 3. Cek kesamaan ISI NOTA terhadap dokumen di portal (proyek target)
    if (entry.data) {
      for (i = 0; i < saved.length; i++) {
        rec = saved[i];
        if (!rec.isTarget) continue;
        if (entry.savedDoc && rec.id === entry.savedDoc.id) continue;
        hit = matchContentSig(entry.data, rec);
        if (hit) {
          return {
            level: "content", source: "portal", kind: hit.kind, detail: hit.detail,
            doc: {
              type: rec.type, no: rec.no, id: rec.id, href: rec.href, project: rec.project,
              date: rec.date, vendor: rec.vendor, nilai: rec.total, status: rec.status
            }
          };
        }
      }

      // 4. Cek kesamaan ISI NOTA terhadap nota lain di antrean saat ini
      for (i = 0; i < q.length; i++) {
        var o2 = q[i];
        if (!o2 || o2.id === entry.id || !o2.data) continue;
        if (myIdx >= 0 && i > myIdx && !o2.savedDoc) continue;
        hit = matchContentSig(entry.data, {
          invNo: o2.data.invoice_no, vendor: o2.data.vendor_name,
          date: o2.data.date, total: entryGrand(o2.data)
        });
        if (hit) {
          return {
            level: "content", source: "queue", kind: hit.kind, detail: hit.detail,
            queueId: o2.id, queueIdx: i + 1,
            queueName: o2.data.vendor_name || o2.fileName,
            doc: o2.savedDoc || null
          };
        }
      }
    }

    return null;
  }

  function isBlockedByDup(entry) {
    if (!entry || !entry.dup) return false;
    if (entry.dup.level === "hard") return true;
    return !entry.dupOverride;
  }

  /* =========================================================
     4. DETERMINISTIC LIVE MATH VALIDATOR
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
      warnings.push("Total di nota (" + rp(extracted) + ") berbeda dengan jumlah rincian (" + rp(computed) + ") — selisih " + rp(Math.abs(totalDiff)) + ".");
    } else if (extracted <= 0 && computed > 0) {
      warnings.push("Total nota belum diisi/terbaca; nilai hitungan " + rp(computed) + " akan dipakai.");
    }
    if (!items.length) warnings.push("Belum ada baris barang.");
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
     5. MASTER VENDOR & PROJECT LOOKUPS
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
     6. EXPORT EXCEL (.XLSX) & CSV
     ========================================================= */
  function buildExportData(entries) {
    var sumRows = [["No", "Berkas", "Toko / Vendor", "Tanggal", "No. Nota / Invoice", "Pelanggan", "Status Bayar", "Metode Bayar", "Jml Item", "Total Tertera (Rp)", "Total Hitungan (Rp)", "Selisih (Rp)", "Verifikasi", "Status Duplikat", "Dokumen Portal"]];
    var itemRows = [["No Nota", "Berkas", "Toko / Vendor", "Tanggal", "No. Invoice", "No Baris", "Qty", "Satuan", "Nama Barang / Material", "Harga Satuan (Rp)", "Subtotal (Rp)", "Cek Matematika"]];

    entries.forEach(function (e, idx) {
      if (!e.data) return;
      var d = e.data;
      validateData(d);
      var docRef = e.savedDoc ? (e.savedDoc.type + " " + e.savedDoc.no) : "";
      var dupLbl = e.dup ? (e.dup.level === "hard" ? "DUPLIKAT FILE" : (e.dupOverride ? "DIKONFIRMASI BEDA" : "MIRIP DUPLIKAT")) : "AMAN";
      sumRows.push([
        idx + 1, e.fileName, d.vendor_name || "", d.date || "", d.invoice_no || "", d.customer || "",
        d.payment_status || "", d.payment_method || "", (d.items || []).length,
        +d.extracted_total || 0, +d.computed_total || 0, +d.total_diff || 0,
        e.approved ? "SUDAH BENAR" : "PERLU CEK", dupLbl, docRef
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
      { name: "Ringkasan_Nota", rows: ex.sumRows, widths: [5, 22, 28, 12, 16, 20, 12, 14, 9, 18, 18, 15, 14, 16, 18] },
      { name: "Rincian_Item", rows: ex.itemRows, widths: [8, 20, 26, 12, 16, 8, 9, 10, 38, 16, 16, 28] }
    ]);
    toast("Excel (.xlsx) " + ready.length + " nota berhasil diunduh.", "ok");
  }

  /* =========================================================
     7. PUSH TO PORTAL (BYR / KAS / PNR + FINGERPRINT PERSISTENCE)
     ========================================================= */
  function itemizedSummary(d, dupOverrideNote) {
    var head = [];
    if (d.invoice_no) head.push("No. Nota: " + d.invoice_no);
    if (d.payment_method) head.push("Bayar: " + d.payment_method);
    if (d.payment_status) head.push("Status: " + d.payment_status);
    var lines = (d.items || []).map(function (it, i) {
      return (i + 1) + ". " + (it.name || "Item") + " (" + nf(it.qty, it.qty % 1 ? 2 : 0) + (it.unit ? " " + it.unit : "") + " × " + rp(it.unit_price) + " = " + rp(it.subtotal) + ")";
    });
    return (head.length ? head.join(" · ") + "\n" : "") + lines.join("\n") +
      (d.notes ? "\nCatatan: " + d.notes : "") +
      (dupOverrideNote ? "\n" + dupOverrideNote : "");
  }

  async function uploadReceiptAttachment(entry, projCode) {
    if (!entry.blob || !window.DAFiles || !DAFiles.put) return null;
    try {
      var m = await DAFiles.put(entry.blob, {
        name: entry.fileName || "nota.jpg",
        type: entry.mimeType || "image/jpeg",
        project: projCode,
        w: entry.width,
        h: entry.height,
        origSize: entry.origSize,
        origName: entry.origName || entry.fileName,
        origHash: entry.origHash || "",
        compHash: entry.compHash || "",
        pHash: entry.pHash || "",
        caption: "Scan nota " + ((entry.data && entry.data.vendor_name) || "")
      });
      if (m) {
        m.origHash = entry.origHash || "";
        m.compHash = entry.compHash || "";
        m.pHash = entry.pHash || "";
        m.origName = entry.origName || entry.fileName || "";
        m.origSize = entry.origSize || m.origSize || 0;
      }
      return m;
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
    if (entry.savedDoc) throw new Error("Nota ini sudah tersimpan di dokumen " + entry.savedDoc.no + " dan tidak dapat diinput ulang.");
    var isDraft = !!cfg.unconfirmed;
    if (!isDraft && !entry.approved) throw new Error("Cek kecocokan data lalu klik 'Tandai Sudah Benar' terlebih dahulu.");
    validateData(d);
    var proj = cfg.project || (S.current && S.current()) || "";
    if (!proj || !S.projects.get(proj)) throw new Error("Pilih proyek tujuan terlebih dahulu.");

    // Pengecekan duplikat terakhir tepat sebelum menyimpan (mencegah nota masuk dua kali!)
    var freshDup = checkDuplicate(entry, [], proj);
    if (freshDup) {
      entry.dup = freshDup;
      if (freshDup.level === "hard") {
        var refNo = freshDup.doc ? freshDup.doc.no : "dokumen lain";
        throw new Error("Nota diblokir: file/foto nota yang sama sudah tercatat di " + refNo + ".");
      }
      if (freshDup.level === "content" && !entry.dupOverride) {
        var refNo2 = freshDup.doc ? freshDup.doc.no : "dokumen lain";
        throw new Error("Terdeteksi potensi nota duplikat dengan " + refNo2 + ". Konfirmasi dulu jika ini benar-benar nota fisik berbeda.");
      }
    }

    var grand = entryGrand(d);
    if (!isDraft && !(grand > 0) && cfg.mode !== "PNR") throw new Error("Nilai total nota harus lebih dari Rp 0.");

    // Daftarkan vendor baru ATAU lengkapi alamat, kota & no. telepon pada vendor lama jika masih kosong
    var vName = String(d.vendor_name || "").trim();
    var vAddr = String(d.vendor_address || "").trim();
    var vCity = String(d.vendor_city || "").trim();
    var vPhone = String(d.vendor_phone || "").trim();
    var vendorAction = "";
    if (vName) {
      var existingVnd = findMasterVendor(vName);
      if (!existingVnd) {
        if (cfg.registerVendor !== false) {
          S.docs.create("VND", {
            data: {
              nama: vName,
              jenis: "Supplier",
              telp: vPhone,
              kota: vCity,
              alamat: vAddr,
              catatan: "Didaftarkan otomatis dari Scan Nota AI (" + (d.date || S.today()) + ")"
            }
          }, { scope: "global", pattern: "VND-{nnn}", note: "Dari Scan Nota AI" });
          vendorAction = "created";
          await flushSafe();
        }
      } else {
        var vd = existingVnd.data || {};
        var vChanged = false;
        if (vAddr && !String(vd.alamat || "").trim()) { vd.alamat = vAddr; vChanged = true; }
        if (vCity && !String(vd.kota || "").trim()) { vd.kota = vCity; vChanged = true; }
        if (vPhone && !String(vd.telp || "").trim()) { vd.telp = vPhone; vChanged = true; }
        if (vChanged) {
          existingVnd.data = vd;
          existingVnd.history = existingVnd.history || [];
          existingVnd.history.push({ t: S.now(), by: (S.session() || {}).username || "", action: "Lengkapi data vendor (Scan Nota AI)", note: [vCity, vPhone].filter(Boolean).join(" · ") });
          S.docs.save(existingVnd);
          vendorAction = "enriched";
          await flushSafe();
        }
      }
    }
    entry._lastVendorAction = vendorAction;

    var fileMeta = cfg.attachPhoto ? await uploadReceiptAttachment(entry, proj) : null;
    var filesArr = fileMeta ? [fileMeta] : [];
    var notaDate = (d.date && /^\d{4}-\d{2}-\d{2}$/.test(d.date)) ? d.date : S.today();
    var fp = buildFingerprint(entry, d);
    var dupNote = (freshDup && freshDup.level === "content" && entry.dupOverride)
      ? "[Konfirmasi penginput: transaksi terpisah dengan nota fisik berbeda dari " + (freshDup.doc ? freshDup.doc.no : "catatan lain") + "]"
      : "";
    var draftNote = isDraft ? "[BELUM DIKONFIRMASI — Disimpan sementara dari Scan Nota AI, perlu dicek & diedit kembali]" : "";
    var extraNote = [draftNote, dupNote].filter(Boolean).join(" ");

    if (cfg.mode === "BYR" || (isDraft && cfg.mode === "PNR")) {
      var byrData = {
        date: notaDate,
        kategori: cfg.byrKategori || "Material",
        po: cfg.byrPo || "",
        uph: "",
        seksi: cfg.byrSeksi || "",
        wbs: cfg.byrWbs || "",
        penerima: d.vendor_name || "Toko / Vendor (Perlu Konfirmasi)",
        noNota: d.invoice_no || "",
        nilai: Math.max(0, Math.round(grand)),
        ket: itemizedSummary(d, extraNote),
        bukti: filesArr,
        unconfirmed: isDraft,
        _receiptFp: fp
      };
      var byrDoc = S.docs.create("BYR", { data: byrData }, {
        project: proj,
        pattern: "BYR-{S}-{nnn}",
        note: (isDraft ? "Simpan sementara (belum dikonfirmasi) dari Scan Nota AI" : "Diverifikasi penginput dari Scan Nota AI") + (dupNote ? " " + dupNote : "")
      });
      await flushSafe();
      S.audit(isDraft ? "Scan Nota → BYR (Belum Konfirmasi)" : "Scan Nota → BYR", byrDoc.no + " · " + byrData.penerima + " · " + rp(byrData.nilai) + (dupNote ? " · override duplikat konten" : ""));
      return { type: "BYR", no: byrDoc.no, id: byrDoc.id, unconfirmed: isDraft, href: S.base() + "finance/pengeluaran/#BYR:" + encodeURIComponent(byrDoc.id) };
    }

    if (cfg.mode === "KAS") {
      var kasKat = cfg.kasKategori || "Material kecil";
      var kasWbs = cfg.kasWbs || "";
      var splitRows = cfg.kasSplitItems && (d.items || []).length > 1;
      var newRows = splitRows
        ? d.items.map(function (it, idx) {
            return {
              tgl: notaDate,
              uraian: (d.vendor_name ? d.vendor_name + " — " : "") + (it.name || "Item") + (it.qty ? " (" + nf(it.qty, it.qty % 1 ? 2 : 0) + (it.unit ? " " + it.unit : "") + ")" : ""),
              kategori: kasKat,
              wbs: kasWbs,
              nilai: Math.round(+it.subtotal || 0),
              bukti: d.invoice_no || "",
              unconfirmed: isDraft,
              _receiptFp: idx === 0 ? fp : undefined
            };
          })
        : [{
            tgl: notaDate,
            uraian: (d.vendor_name || "Belanja toko") + " (" + (d.items || []).map(function (x) { return x.name; }).slice(0, 3).join(", ") + ((d.items || []).length > 3 ? ", dst." : "") + ")",
            kategori: kasKat,
            wbs: kasWbs,
            nilai: Math.max(0, Math.round(grand)),
            bukti: d.invoice_no || "",
            unconfirmed: isDraft,
            _receiptFp: fp
          }];

      var kasDoc = null;
      if (cfg.kasDocId && cfg.kasDocId !== "__new__") kasDoc = S.docs.get(cfg.kasDocId, proj);
      if (kasDoc) {
        kasDoc.data.rows = (kasDoc.data.rows || []).concat(newRows);
        kasDoc.data._receiptFps = (kasDoc.data._receiptFps || []).concat([fp]);
        if (fileMeta) kasDoc.data.foto = (kasDoc.data.foto || []).concat([fileMeta]);
        var totK = kasDoc.data.rows.reduce(function (a, r) { return a + (+r.nilai || 0); }, 0);
        kasDoc.data.keluar = totK;
        kasDoc.data.saldo = (+kasDoc.data.saldoAwal || 0) + (+kasDoc.data.isi || 0) - totK;
        kasDoc.data.minta = Math.max(0, (+kasDoc.data.plafon || 0) - kasDoc.data.saldo);
        kasDoc.history.push({ t: S.now(), by: (S.session() || {}).username || "", action: "Tambah nota AI", note: (d.vendor_name || "") + " · " + rp(grand) + (dupNote ? " " + dupNote : "") });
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
            rows: newRows, foto: filesArr, _receiptFps: [fp],
            keluar: totNew, saldo: saldoAwal - totNew, minta: Math.max(0, plafon - (saldoAwal - totNew)),
            catatan: "Dibuat dari Scan Nota AI (" + (d.vendor_name || "") + ")" + (dupNote ? " " + dupNote : "")
          }
        }, { project: proj, pattern: "KAS-{S}-{nn}", note: "Diverifikasi penginput dari Scan Nota AI" });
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
      if (!pnrItems.length) throw new Error("Minimal satu item barang diperlukan untuk Penerimaan Barang (PNR).");
      var pnrDoc = S.docs.create("PNR", {
        data: {
          po: po.id, date: notaDate, items: pnrItems, itemsInit: true, foto: filesArr, _receiptFp: fp,
          catatan: "Dari Scan Nota/Surat Jalan AI — " + (d.vendor_name || po.data.vendor || "") + (d.invoice_no ? " (No. " + d.invoice_no + ")" : "") + (dupNote ? "\n" + dupNote : "")
        }
      }, { project: proj, pattern: "PNR-{S}-{nnn}", note: "Diverifikasi penginput dari Scan Nota AI" });
      await flushSafe();
      S.audit("Scan Nota → PNR", pnrDoc.no + " · " + po.no + " · " + pnrItems.length + " item");
      return { type: "PNR", no: pnrDoc.no, id: pnrDoc.id, href: S.base() + "pengadaan/#PNR:" + encodeURIComponent(pnrDoc.id) };
    }

    throw new Error("Mode tujuan tidak dikenali.");
  }

  /* =========================================================
     8. MAIN APP UI & CONTROLLER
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
      filter: "all", // all | ready | wait_appr | approved | dup | saved
      activeId: "",
      batchBusy: false,
      batchCancel: false,
      batchDone: 0,
      batchTotal: 0,
      zoom: 1,
      panX: 0,
      panY: 0,
      rot: 0,
      lightbox: false,
      pushBusy: false,
      pushProj: "",
      defaults: {
        mode: "BYR", attachPhoto: true, registerVendor: true,
        byrKategori: "Material", byrSeksi: "", byrWbs: "", byrPo: "",
        kasKategori: "Material kecil", kasDocId: "", kasWbs: "", kasSplitItems: false,
        pnrPo: ""
      },
      queueScrollLeft: 0
    };

    var drag = { active: false, pointerId: null, startX: 0, startY: 0, origX: 0, origY: 0, el: null };

    function ensureCfg(entry) {
      if (!entry.cfg) {
        entry.cfg = Object.assign({}, st.defaults, { project: st.pushProj });
      }
      if (!entry.cfg.project || !S.projects.get(entry.cfg.project)) {
        entry.cfg.project = st.pushProj;
      }
      return entry.cfg;
    }

    function refreshAllDuplicates() {
      st.entries.forEach(function (e) {
        if (e.savedDoc) { e.dup = null; return; }
        var proj = (e.cfg && e.cfg.project) || st.pushProj;
        var prevKey = e.dup ? (e.dup.level + ":" + e.dup.kind + ":" + (e.dup.doc ? e.dup.doc.id : e.dup.queueId || "")) : "";
        e.dup = checkDuplicate(e, st.entries, proj);
        var nextKey = e.dup ? (e.dup.level + ":" + e.dup.kind + ":" + (e.dup.doc ? e.dup.doc.id : e.dup.queueId || "")) : "";
        if (prevKey !== nextKey) e.dupOverride = false;
        if (isBlockedByDup(e)) e.approved = false;
      });
    }

    function filteredEntries() {
      return st.entries.filter(function (e) {
        if (st.filter === "ready") return (e.status === "ready" || e.status === "error") && !(e.dup && e.dup.level === "hard");
        if (st.filter === "wait_appr") return !!e.data && !e.approved && !e.savedDoc && !isBlockedByDup(e);
        if (st.filter === "approved") return !!e.data && !!e.approved && !e.savedDoc && !isBlockedByDup(e);
        if (st.filter === "dup") return !!e.dup && !e.savedDoc;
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

      var added = [], skippedQueue = 0, blockedPortal = 0, existingQueueHit = null;
      for (var i = 0; i < files.length; i++) {
        try {
          var prep = await preprocessReceipt(files[i]);
          // Cek apakah file yang sama SUDAH ADA di antrean saat ini → langsung tolak sebelum masuk dua kali!
          var qDup = null;
          for (var qi = 0; qi < st.entries.length; qi++) {
            var qHit = matchFileSig(prep, st.entries[qi]);
            if (qHit) { qDup = { entry: st.entries[qi], idx: qi + 1, hit: qHit }; break; }
          }
          if (qDup) {
            URL.revokeObjectURL(prep.previewUrl);
            skippedQueue++;
            existingQueueHit = qDup;
            continue;
          }

          var ent = {
            id: uid(), fileName: prep.fileName, origName: prep.origName,
            blob: prep.blob, base64: prep.base64,
            mimeType: prep.mimeType, previewUrl: prep.previewUrl,
            origSize: prep.origSize, compSize: prep.compSize, width: prep.width, height: prep.height,
            origHash: prep.origHash, compHash: prep.compHash, pHash: prep.pHash,
            status: "ready", error: "", modelUsed: "", data: null, edited: false,
            approved: false, approvedAt: "", savedDoc: null,
            dup: null, dupOverride: false,
            cfg: Object.assign({}, st.defaults, { project: st.pushProj })
          };
          ent.dup = checkDuplicate(ent, st.entries, st.pushProj);
          if (ent.dup && ent.dup.level === "hard") blockedPortal++;
          st.entries.push(ent);
          added.push(ent);
          if (!st.activeId) st.activeId = ent.id;
        } catch (err) {
          toast((err && err.message) || "Gagal memuat gambar nota.", "bad");
        }
      }

      refreshAllDuplicates();

      if (skippedQueue && !added.length && existingQueueHit) {
        st.activeId = existingQueueHit.entry.id;
        resetView();
        render({ keepQueueScroll: true, revealActive: true });
        toast("File nota yang sama sudah ada di antrean (#" + existingQueueHit.idx + ") — tidak ditambahkan ulang.", "warn", { ms: 4500 });
        return;
      }

      render({ keepQueueScroll: true });

      if (blockedPortal) {
        var firstBlk = added.filter(function (x) { return x.dup && x.dup.level === "hard"; })[0];
        if (firstBlk) { st.activeId = firstBlk.id; resetView(); render({ keepQueueScroll: true, revealActive: true }); }
        toast(blockedPortal + " foto nota terdeteksi sudah pernah tersimpan di portal dan otomatis diblokir agar tidak dobel.", "bad", { ms: 5500 });
        return;
      }

      if (skippedQueue) {
        toast(added.length + " nota ditambahkan · " + skippedQueue + " file duplikat di antrean dilewati otomatis.", "warn", { ms: 4500 });
      }

      if (added.length === 1 && !st.batchBusy && st.aiReady !== false && !isBlockedByDup(added[0])) {
        st.activeId = added[0].id;
        resetView();
        scanOne(added[0]);
      } else if (added.length > 1) {
        toast(added.length + " foto nota masuk antrean. Klik 'Pindai Semua' untuk memulai.", "info");
      }
    }

    // --- Batas Kuota Pemindaian AI: Maksimal 10 foto dalam 1 menit ---
    var AI_RATE_MAX = 10;
    var AI_RATE_WIN_MS = 60000;
    var AI_RATE_KEY = "da_ai_scan_rate_v1";
    function rateLoad() {
      var now = Date.now(), arr = [];
      try {
        var raw = JSON.parse(sessionStorage.getItem(AI_RATE_KEY) || "[]");
        if (Array.isArray(raw)) arr = raw.filter(function (ts) { return typeof ts === "number" && (now - ts) < AI_RATE_WIN_MS && ts <= now + 5000; });
      } catch (e) {}
      arr.sort(function (a, b) { return a - b; });
      return arr;
    }
    function rateSave(arr) {
      try { sessionStorage.setItem(AI_RATE_KEY, JSON.stringify(arr)); } catch (e) {}
    }
    function rateStatus() {
      var arr = rateLoad(), now = Date.now();
      var used = arr.length, rem = Math.max(0, AI_RATE_MAX - used);
      var waitSec = used >= AI_RATE_MAX ? Math.max(1, Math.ceil((arr[0] + AI_RATE_WIN_MS - now) / 1000)) : 0;
      return { used: used, limit: AI_RATE_MAX, remaining: rem, waitSec: waitSec };
    }
    function rateHit() {
      var arr = rateLoad();
      arr.push(Date.now());
      rateSave(arr);
    }

    async function scanOne(entry) {
      if (!entry || entry.status === "scanning") return { ok: false };
      if (entry.dup && entry.dup.level === "hard") {
        toast("Nota ini diblokir karena file/fotonya sama dengan nota yang sudah tercatat.", "bad");
        return { ok: false };
      }
      var rs = rateStatus();
      if (rs.waitSec > 0) {
        var msgLim = "Batas pemindaian AI tercapai: maksimal 10 foto dalam 1 menit. Tunggu " + rs.waitSec + " detik.";
        entry.error = msgLim;
        if (!st.batchBusy) toast(msgLim, "warn", { ms: 4500 });
        render({ keepQueueScroll: true });
        return { ok: false, rateLimited: true, retryAfter: rs.waitSec };
      }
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
        if (res.status === 429 || (j && j.rateLimited)) {
          var waitS = (j && +j.retryAfter) || 15;
          entry.status = "ready";
          entry.error = (j && j.message) || ("Batas 10 foto/menit tercapai. Coba lagi dalam " + waitS + " detik.");
          if (!st.batchBusy) toast(entry.error, "warn", { ms: 4500 });
          render({ keepQueueScroll: true });
          return { ok: false, rateLimited: true, retryAfter: waitS };
        }
        if (!res.ok || !j || !j.ok) {
          throw new Error((j && j.message) || "Pemindai AI sedang sibuk atau koneksi terputus. Coba pindai ulang beberapa saat lagi.");
        }
        rateHit();
        entry.data = j.result;
        entry.edited = false;
        validateData(entry.data);
        entry.modelUsed = j.model || st.aiModel;
        entry.status = "done";
        entry.approved = false;
        refreshAllDuplicates();
        if (!st.batchBusy) {
          if (entry.dup) {
            toast("Perhatian: nota ini terdeteksi mirip/sama dengan " + (entry.dup.doc ? entry.dup.doc.no : "nota #" + entry.dup.queueIdx) + ". Klik 'Bandingkan Bersebelahan' untuk memeriksa.", "warn", { ms: 5500 });
          } else {
            toast("Nota " + (entry.data.vendor_name || entry.fileName) + " selesai dipindai — cek hasil lalu klik 'Tandai Sudah Benar'.", entry.data.needs_review ? "warn" : "info");
          }
        }
        render({ keepQueueScroll: true });
        return { ok: true };
      } catch (err) {
        entry.status = "error";
        entry.error = (err && err.message) || "Koneksi ke layanan pemindai AI terputus. Silakan coba lagi.";
        if (!st.batchBusy) toast(entry.error, "bad");
        render({ keepQueueScroll: true });
        return { ok: false };
      }
    }

    async function waitBatchCooldown(sec) {
      for (var sLeft = Math.max(1, Math.ceil(sec)); sLeft > 0; sLeft--) {
        if (st.batchCancel) break;
        st.batchWaitSec = sLeft;
        render({ keepQueueScroll: true });
        await new Promise(function (r) { setTimeout(r, 1000); });
      }
      st.batchWaitSec = 0;
    }

    async function scanBatch() {
      if (st.batchBusy) return;
      var todo = st.entries.filter(function (e) {
        return (e.status === "ready" || e.status === "error") && !(e.dup && e.dup.level === "hard");
      });
      if (!todo.length) { toast("Semua nota valid di antrean sudah dipindai.", "info"); return; }
      st.batchBusy = true;
      st.batchCancel = false;
      st.batchWaitSec = 0;
      st.batchDone = 0;
      st.batchTotal = todo.length;
      render({ keepQueueScroll: true });
      for (var i = 0; i < todo.length; i++) {
        if (st.batchCancel) break;
        var rs = rateStatus();
        if (rs.waitSec > 0) {
          await waitBatchCooldown(rs.waitSec);
          if (st.batchCancel) break;
        }
        var out = await scanOne(todo[i]);
        if (out && out.rateLimited && !st.batchCancel) {
          await waitBatchCooldown(out.retryAfter || 10);
          if (!st.batchCancel) await scanOne(todo[i]);
        }
        st.batchDone = i + 1;
        render({ keepQueueScroll: true });
      }
      var wasCanceled = st.batchCancel;
      var doneCount = st.batchDone;
      st.batchBusy = false;
      st.batchCancel = false;
      st.batchWaitSec = 0;
      refreshAllDuplicates();
      var firstWait = st.entries.filter(function (e) { return e.data && !e.approved && !e.savedDoc; })[0];
      if (firstWait && (!activeEntry() || !activeEntry().data)) st.activeId = firstWait.id;
      render({ keepQueueScroll: true });
      var dupCnt = st.entries.filter(function (e) { return !!e.dup && !e.savedDoc; }).length;
      toast(
        (wasCanceled ? "Pemindaian dihentikan (" + doneCount + "/" + todo.length + " selesai)." : "Pindai Semua selesai (" + doneCount + " nota).") +
        (dupCnt ? " " + dupCnt + " nota ditandai duplikat." : " Silakan cek tiap nota lalu klik 'Tandai Sudah Benar'."),
        dupCnt ? "warn" : "ok",
        { ms: 5000 }
      );
    }

    async function pushAllApproved() {
      refreshAllDuplicates();
      var list = st.entries.filter(function (e) { return e.data && e.approved && !e.savedDoc && !isBlockedByDup(e); });
      if (!list.length) { toast("Belum ada nota bertanda 'Sudah Benar' (non-duplikat) yang siap disimpan.", "warn"); return; }
      var nonPnr = list.filter(function (e) { return ensureCfg(e).mode !== "PNR"; });
      if (!nonPnr.length) { toast("Simpan massal mendukung Pengeluaran (BYR) dan Kas Kecil (KAS). Untuk Penerimaan Barang (PNR), simpan satu per satu sesuai PO.", "warn"); return; }

      var byrCnt = nonPnr.filter(function (e) { return ensureCfg(e).mode === "BYR"; }).length;
      var kasCnt = nonPnr.filter(function (e) { return ensureCfg(e).mode === "KAS"; }).length;
      var totalRp = nonPnr.reduce(function (a, e) { return a + entryGrand(e.data); }, 0);
      var ok = await askConfirm(
        "Simpan " + nonPnr.length + " nota yang sudah ditandai benar ke portal?" +
        "\n• Pengeluaran (BYR): " + byrCnt + " nota" +
        (kasCnt ? "\n• Kas Kecil (KAS): " + kasCnt + " nota" : "") +
        "\n• Total nilai: " + rp(totalRp),
        { title: "Simpan Massal Nota", okLabel: "Simpan " + nonPnr.length + " Nota" }
      );
      if (!ok) return;

      st.pushBusy = true;
      render({ keepQueueScroll: true });
      var okN = 0, failN = 0, sharedNewKasId = {};
      for (var i = 0; i < nonPnr.length; i++) {
        var item = nonPnr[i];
        var cfg = Object.assign({}, ensureCfg(item));
        if (cfg.mode === "KAS" && (!cfg.kasDocId || cfg.kasDocId === "__new__") && sharedNewKasId[cfg.project]) {
          cfg.kasDocId = sharedNewKasId[cfg.project];
        }
        try {
          var saved = await pushToPortal(item, cfg);
          item.savedDoc = saved;
          okN++;
          if (cfg.mode === "KAS" && (!cfg.kasDocId || cfg.kasDocId === "__new__") && saved.id) {
            sharedNewKasId[cfg.project] = saved.id;
          }
        } catch (err) {
          failN++;
        }
      }
      st.pushBusy = false;
      refreshAllDuplicates();
      render({ keepQueueScroll: true });
      toast("Simpan massal selesai: " + okN + " nota tersimpan" + (failN ? ", " + failN + " gagal/diblokir." : "."), failN ? "warn" : "ok", { ms: 4800 });
    }

    /* ---- Live DOM Patching on Edit (NO full innerHTML wipe → keeps Tab focus smooth!) ---- */
    function renderAuditBoxInner(v) {
      return '<div class="sn-audit__top">' +
        '<strong>' + (v.needsReview ? "⚠ Perlu Periksa Angka" : "✓ Hitungan Nota Cocok 100%") + "</strong>" +
        (v.totalMismatch || (v.extracted <= 0 && v.computed > 0)
          ? '<button type="button" class="btn btn--sm" data-sn-act="use-computed">Samakan Total ke ' + esc(rp(v.computed)) + "</button>"
          : "") +
      "</div>" +
      '<div class="sn-audit__nums">' +
        '<span>Total di Nota: <strong>' + esc(rp(v.extracted)) + "</strong></span>" +
        '<span>Jumlah Rincian: <strong>' + esc(rp(v.computed)) + "</strong></span>" +
        (v.totalDiff !== 0 ? '<span>Selisih: <strong>' + esc(rp(Math.abs(v.totalDiff))) + "</strong></span>" : "") +
      "</div>" +
      (v.warnings.length ? '<ul class="sn-audit__list">' + v.warnings.map(function (w) { return "<li>" + esc(w) + "</li>"; }).join("") + "</ul>" : "");
    }

    function renderDupBanner(cur) {
      if (!cur || !cur.dup || cur.savedDoc) return "";
      var dp = cur.dup;
      var isHard = dp.level === "hard";
      var doc = dp.doc;
      var cls = isHard ? "sn-dup sn-dup--hard" : (cur.dupOverride ? "sn-dup sn-dup--override" : "sn-dup sn-dup--warn");
      var title = isHard
        ? (dp.source === "portal" ? "⛔ Nota Diblokir — File / Foto Nota Sudah Pernah Tersimpan" : "⛔ Nota Diblokir — File Nota Sama dengan Antrean #" + dp.queueIdx)
        : (dp.source === "portal" ? "⚠ Terdeteksi Potensi Nota Duplikat di Portal" : "⚠ Isi Nota Sama dengan Nota #" + dp.queueIdx + " di Antrean");

      var meta = "";
      if (doc) {
        var stLbl = (S.STATUS && S.STATUS[doc.status] && S.STATUS[doc.status][1]) || doc.status || "";
        meta = '<div class="sn-dup__meta">' +
          '<span>Dokumen: <strong>' + esc(doc.no) + '</strong>' + (stLbl ? ' (' + esc(stLbl) + ')' : '') + '</span>' +
          (doc.project ? '<span>Proyek: <strong>' + esc(doc.project) + '</strong></span>' : '') +
          (doc.date ? '<span>Tanggal: <strong>' + esc(F.dateShort ? F.dateShort(doc.date) : doc.date) + '</strong></span>' : '') +
          (doc.vendor ? '<span>Toko: <strong>' + esc(doc.vendor) + '</strong></span>' : '') +
          (doc.nilai ? '<span>Nilai: <strong>' + esc(rp(doc.nilai)) + '</strong></span>' : '') +
        '</div>';
      } else if (dp.source === "queue") {
        meta = '<div class="sn-dup__meta"><span>Antrean: <strong>Nota #' + dp.queueIdx + ' — ' + esc(dp.queueName || "") + '</strong></span></div>';
      }

      var actions = '<div class="sn-dup__acts">';
      actions += '<button type="button" class="btn btn--sm btn--primary" data-sn-act="compare-dup">Bandingkan Bersebelahan</button>';
      if (doc && doc.href) actions += '<a class="btn btn--sm" href="' + esc(doc.href) + '" target="_blank" rel="noopener">Buka ' + esc(doc.no) + ' di Tab Baru ↗</a>';
      if (dp.source === "queue" && dp.queueId) actions += '<button type="button" class="btn btn--sm" data-sn-sel="' + esc(dp.queueId) + '">Pindah ke Nota #' + dp.queueIdx + '</button>';
      actions += '<button type="button" class="btn btn--sm btn--danger" data-sn-del="' + esc(cur.id) + '">Hapus dari Antrean</button></div>';

      var guard = "";
      if (isHard) {
        guard = '<p class="sn-dup__lock">File atau foto nota yang sama tidak dapat diinput berulang. Klik <strong>Bandingkan Bersebelahan</strong> untuk mengecek tanpa kehilangan antrean scan Anda.</p>';
      } else {
        guard = '<label class="sn-chk sn-dup__ovr"><input type="checkbox" id="sn-dup-ovr"' + (cur.dupOverride ? " checked" : "") + '> Saya pastikan ini <strong>transaksi terpisah dengan nota fisik berbeda</strong> (bukan duplikat)</label>';
      }

      return '<div class="' + cls + '" role="alert" data-sn-dupbox>' +
        '<div class="sn-dup__head"><strong>' + title + '</strong><p>' + esc(dp.detail || "") + '</p></div>' +
        meta + guard + actions +
      '</div>';
    }

    function openDupCompareModal(cur) {
      if (!cur || !cur.dup || !window.DAUI || !DAUI.modal) return;
      var dp = cur.dup;
      var dA = cur.data || {};
      var totA = entryGrand(dA);

      // Siapkan data pembanding (dari antrean atau dari dokumen portal)
      var rightTitle = "";
      var rightMeta = "";
      var rightPhotoUrl = "";
      var rightFileId = "";
      var rightVendor = "";
      var rightDate = "";
      var rightInv = "";
      var rightTot = 0;
      var rightDetailHtml = "";
      var rightHref = "";

      if (dp.source === "queue" && dp.queueId) {
        var other = st.entries.filter(function (x) { return x.id === dp.queueId; })[0];
        var dB = (other && other.data) || {};
        rightTitle = "Nota Pembanding di Antrean (#" + (dp.queueIdx || "?") + ")";
        rightPhotoUrl = (other && other.previewUrl) || "";
        rightVendor = dB.vendor_name || (other && other.fileName) || "—";
        rightDate = dB.date || "—";
        rightInv = dB.invoice_no || "—";
        rightTot = entryGrand(dB);
        rightMeta = other ? (other.fileName + " · " + Math.max(1, Math.round((other.compSize || 0) / 1024)) + " KB") : "";
        if (Array.isArray(dB.items) && dB.items.length) {
          rightDetailHtml = '<ul class="sn-cmp__items">' + dB.items.slice(0, 10).map(function (it) {
            return "<li><span>" + esc(it.name || "Item") + " (" + esc(nf(it.qty || 0, 2)) + " " + esc(it.unit || "") + ")</span><strong>" + esc(rp(it.subtotal || 0)) + "</strong></li>";
          }).join("") + "</ul>";
        }
      } else if (dp.doc) {
        var ref = dp.doc;
        var fullDoc = S.docs.get(ref.id, ref.project || undefined) || null;
        var xd = (fullDoc && fullDoc.data) || {};
        rightTitle = "Dokumen Tersimpan: " + (ref.no || ref.type);
        rightHref = ref.href || "";
        rightVendor = ref.vendor || xd.penerima || "—";
        rightDate = ref.date || xd.date || xd.dari || "—";
        rightInv = xd.noNota || (xd._receiptFp && xd._receiptFp.invoiceNo) || "—";
        rightTot = Math.round(+(ref.nilai || xd.nilai || xd.keluar || 0));
        var stLbl = (S.STATUS && S.STATUS[ref.status] && S.STATUS[ref.status][1]) || ref.status || "";
        rightMeta = [ref.project ? "Proyek " + ref.project : "", stLbl ? "Status: " + stLbl : ""].filter(Boolean).join(" · ");
        var files = [].concat(xd.bukti || [], xd.foto || []).filter(Boolean);
        if (files[0] && files[0].fileId) rightFileId = files[0].fileId;
        if (xd.ket) rightDetailHtml = '<pre class="sn-cmp__note">' + esc(String(xd.ket).slice(0, 600)) + "</pre>";
        else if (Array.isArray(xd.rows) && xd.rows.length) {
          rightDetailHtml = '<ul class="sn-cmp__items">' + xd.rows.slice(0, 10).map(function (r) {
            return "<li><span>" + esc(r.uraian || r.nama || "Baris") + "</span><strong>" + esc(rp(r.nilai || 0)) + "</strong></li>";
          }).join("") + "</ul>";
        }
      }

      function cmpRow(lbl, valA, valB, isSame) {
        var cls = isSame ? "is-same" : "is-diff";
        return '<tr class="' + cls + '"><th>' + esc(lbl) + '</th><td>' + esc(valA || "—") + '</td><td>' + esc(valB || "—") + '</td></tr>';
      }
      var sameVend = vendorSimilar(dA.vendor_name || "", rightVendor);
      var sameDate = !!(dA.date && rightDate && String(dA.date).slice(0, 10) === String(rightDate).slice(0, 10));
      var sameInv = !!(normInvNo(dA.invoice_no) && normInvNo(rightInv) && normInvNo(dA.invoice_no) === normInvNo(rightInv));
      var sameTot = totA > 0 && rightTot > 0 && Math.abs(totA - rightTot) <= Math.max(100, Math.round(totA * 0.002));

      var leftItemsHtml = Array.isArray(dA.items) && dA.items.length
        ? '<ul class="sn-cmp__items">' + dA.items.slice(0, 10).map(function (it) {
            return "<li><span>" + esc(it.name || "Item") + " (" + esc(nf(it.qty || 0, 2)) + " " + esc(it.unit || "") + ")</span><strong>" + esc(rp(it.subtotal || 0)) + "</strong></li>";
          }).join("") + "</ul>"
        : '<p class="muted small">Belum dipindai / tanpa rincian item.</p>';

      var body = '<div class="sn-cmp">' +
        '<p class="sn-cmp__reason"><strong>Alasan terdeteksi:</strong> ' + esc(dp.detail || "") + ' <span class="muted">(Antrean scan Anda tetap aman selama membandingkan)</span></p>' +
        '<div class="sn-cmp__grid">' +
          '<div class="sn-cmp__col">' +
            '<div class="sn-cmp__colhead"><strong>Nota Baru (Sedang Diperiksa)</strong><span class="muted small">' + esc(cur.fileName) + "</span></div>" +
            '<div class="sn-cmp__imgbox"><img src="' + esc(cur.previewUrl) + '" alt="Nota baru"></div>' +
            leftItemsHtml +
          '</div>' +
          '<div class="sn-cmp__col">' +
            '<div class="sn-cmp__colhead"><strong>' + esc(rightTitle) + '</strong><span class="muted small">' + esc(rightMeta) + "</span></div>" +
            '<div class="sn-cmp__imgbox" data-cmp-rimg>' +
              (rightPhotoUrl
                ? '<img src="' + esc(rightPhotoUrl) + '" alt="Nota pembanding">'
                : (rightFileId ? '<span class="muted small">Memuat foto bukti tersimpan…</span>' : '<span class="muted small">Dokumen pembanding tidak memiliki lampiran foto.</span>')) +
            '</div>' +
            (rightDetailHtml || '<p class="muted small">Tidak ada rincian tambahan.</p>') +
          '</div>' +
        '</div>' +
        '<div class="sn-twrap"><table class="sn-table sn-cmp__tbl"><thead><tr><th style="width:120px">Kolom</th><th>Nota Baru</th><th>Pembanding</th></tr></thead><tbody>' +
          cmpRow("Toko / Vendor", dA.vendor_name || "—", rightVendor, sameVend) +
          cmpRow("Tanggal", dA.date || "—", rightDate, sameDate) +
          cmpRow("No. Nota", dA.invoice_no || "—", rightInv, sameInv) +
          cmpRow("Total Nilai", totA ? rp(totA) : "—", rightTot ? rp(rightTot) : "—", sameTot) +
        '</tbody></table></div>' +
      '</div>';

      var btns = [
        { label: "Hapus Nota Baru (Duplikat)", value: "delete", cls: "btn--danger" },
        { label: "Tutup & Lanjut Periksa", value: "close", cls: "btn--primary" }
      ];
      if (rightHref) btns.unshift({ label: "Buka Dokumen di Tab Baru ↗", value: "open_tab" });

      DAUI.modal({
        title: "Perbandingan Nota Bersebelahan",
        body: body,
        xl: true,
        buttons: btns,
        onOpen: function (wrap) {
          if (rightFileId && window.DAFiles && DAFiles.url) {
            DAFiles.url(rightFileId).then(function (u) {
              var box = wrap.querySelector("[data-cmp-rimg]");
              if (!box) return;
              if (u) box.innerHTML = '<img src="' + esc(u) + '" alt="Foto bukti tersimpan">';
              else box.innerHTML = '<span class="muted small">Foto bukti tersimpan tidak ditemukan di perangkat/server.</span>';
            }).catch(function () {
              var box = wrap.querySelector("[data-cmp-rimg]");
              if (box) box.innerHTML = '<span class="muted small">Gagal memuat foto bukti tersimpan.</span>';
            });
          }
        }
      }).then(function (ans) {
        if (ans === "open_tab" && rightHref) {
          window.open(rightHref, "_blank", "noopener");
        } else if (ans === "delete") {
          var idxD = st.entries.findIndex(function (x) { return x.id === cur.id; });
          if (idxD >= 0) {
            var rm = st.entries.splice(idxD, 1)[0];
            if (rm && rm.previewUrl) { try { URL.revokeObjectURL(rm.previewUrl); } catch (e) {} }
            var nx = st.entries[idxD] || st.entries[idxD - 1] || null;
            st.activeId = nx ? nx.id : "";
            resetView();
            refreshAllDuplicates();
            render({ keepQueueScroll: true });
            toast("Nota duplikat dihapus dari antrean.", "info");
          }
        }
      });
    }

    function updateLivePanelsAfterEdit(cur) {
      if (!cur || !cur.data) return;
      var d = cur.data;
      var v = validateData(d);
      var hadDup = !!cur.dup;
      refreshAllDuplicates();
      var hasDup = !!cur.dup;

      // Jika status duplikat berubah (muncul / hilang), render penuh aman dilakukan setelah edit selesai,
      // namun tetap jaga scroll antrean.
      var dupHost = $("[data-sn-duphost]", root);
      if (dupHost) dupHost.innerHTML = renderDupBanner(cur);

      var audEl = $("[data-sn-audit]", root);
      if (audEl) {
        var audCls = v.totalMismatch || v.rowIssues > 0 ? "sn-audit--bad" : v.needsReview ? "sn-audit--warn" : "sn-audit--ok";
        audEl.className = "sn-audit " + audCls;
        audEl.innerHTML = renderAuditBoxInner(v);
      }
      var totCell = $("[data-sn-computed]", root);
      if (totCell) totCell.textContent = rp(v.computed);

      // Update indikator validasi baris
      (d.items || []).forEach(function (it, idx) {
        var tr = root.querySelector('tr[data-ri="' + idx + '"]');
        if (!tr) return;
        tr.classList.toggle("is-mismatch", !!it.row_mismatch);
        var fl = tr.querySelector("[data-sn-rflag]");
        if (fl) {
          fl.innerHTML = it.row_mismatch
            ? '<span class="sn-row-flag sn-row-flag--bad" title="' + esc(it.row_note) + '">⚠</span>'
            : '<span class="sn-row-flag sn-row-flag--ok">✓</span>';
        }
        var subIn = tr.querySelector('input[data-if="subtotal"]');
        if (subIn && document.activeElement !== subIn && String(subIn.value) !== String(it.subtotal)) {
          subIn.value = it.subtotal;
        }
      });

      // Update kartu antrean & box verifikasi
      var qCard = root.querySelector('.sn-qitem[data-sn-qid="' + cur.id + '"]');
      if (qCard) {
        var qNm = qCard.querySelector(".sn-qitem__name");
        if (qNm) qNm.textContent = d.vendor_name || cur.fileName;
        var qMt = qCard.querySelector(".sn-qitem__meta");
        if (qMt) qMt.textContent = rp(entryGrand(d));
      }
      var vBadge = $("[data-sn-vbadge]", root);
      if (vBadge) {
        var vm = d.vendor_name ? findMasterVendor(d.vendor_name) : null;
        vBadge.className = "badge " + (vm ? "badge--ok" : "badge--neutral");
        vBadge.textContent = vm ? ("Master: " + vm.data.nama) : "Vendor Baru";
      }
      if (hadDup !== hasDup || !cur.approved) {
        var apprBox = $("[data-sn-apprbox]", root);
        if (apprBox) {
          var blk = isBlockedByDup(cur);
          apprBox.className = "sn-appr" + (cur.approved ? " is-approved" : blk ? " is-blocked" : "");
          var btn = apprBox.querySelector('[data-sn-act="toggle-approve"]');
          if (btn) {
            btn.disabled = blk;
            btn.textContent = cur.approved ? "Ubah Lagi" : (blk ? "Diblokir (Duplikat)" : "✓ Tandai Sudah Benar");
            btn.className = "btn btn--sm" + (cur.approved || blk ? "" : " btn--primary");
          }
        }
        var pushBtn = root.querySelector('[data-sn-act="push"]');
        if (pushBtn) {
          var blk2 = isBlockedByDup(cur);
          pushBtn.disabled = st.pushBusy || !cur.approved || blk2;
          pushBtn.textContent = blk2 ? "Diblokir — Nota Duplikat" : (!cur.approved ? "Cek & Tandai Benar Dulu di Atas" : ("Simpan ke " + modeLabel(ensureCfg(cur).mode)));
        }
      }
    }

    function modeLabel(mode) {
      return mode === "BYR" ? "Pengeluaran (BYR)" : mode === "KAS" ? "Kas Kecil (KAS)" : "Penerimaan (PNR)";
    }

    function currentStepFor(cur, all) {
      if (!all.length) return 1;
      if (!cur || !cur.data) return 2;
      if (!cur.approved && !cur.savedDoc) return 3;
      return 4;
    }

    function render(opts) {
      opts = opts || {};
      var prevQueue = $(".sn-queue", root);
      if (prevQueue) st.queueScrollLeft = prevQueue.scrollLeft;

      var projs = S.projects.list();
      if (!st.pushProj || !S.projects.get(st.pushProj)) {
        st.pushProj = (S.current && S.current()) || (projs[0] && projs[0].code) || "";
      }

      refreshAllDuplicates();

      var all = st.entries;
      var readyN = all.filter(function (e) { return (e.status === "ready" || e.status === "error") && !(e.dup && e.dup.level === "hard"); }).length;
      var scannedN = all.filter(function (e) { return !!e.data; }).length;
      var waitApprN = all.filter(function (e) { return !!e.data && !e.approved && !e.savedDoc && !isBlockedByDup(e); }).length;
      var apprN = all.filter(function (e) { return !!e.data && !!e.approved && !e.savedDoc && !isBlockedByDup(e); }).length;
      var dupN = all.filter(function (e) { return !!e.dup && !e.savedDoc; }).length;
      var savedN = all.filter(function (e) { return !!e.savedDoc; }).length;

      var visList = filteredEntries();
      var cur = activeEntry();
      var curIdx = cur ? visList.findIndex(function (e) { return e.id === cur.id; }) : -1;
      var hasPrev = curIdx > 0;
      var hasNext = curIdx >= 0 && curIdx < visList.length - 1;
      var step = currentStepFor(cur, all);

      var h = "";

      // --- 4-STEP VISUAL GUIDE (Helps regular users immediately know the button flow!) ---
      h += '<ol class="sn-steps" aria-label="Langkah pindai nota">' +
        stepLi(1, "Unggah Foto", step, all.length > 0) +
        stepLi(2, "Pindai AI", step, !!(cur && cur.data)) +
        stepLi(3, "Cek & Tandai Benar", step, !!(cur && (cur.approved || cur.savedDoc))) +
        stepLi(4, "Simpan ke Portal", step, !!(cur && cur.savedDoc)) +
      "</ol>";

      // --- TOP STATUS & BATCH ACTION BAR (AI model/resolution tucked inside <details>) ---
      var batchScanPrimary = readyN > 0 && (!cur || !cur.data);
      var rStat = rateStatus();
      var quotaCls = rStat.waitSec > 0 ? "sn-status-pill--warn" : "sn-status-pill--ok";
      var quotaTxt = rStat.waitSec > 0
        ? ("Kuota AI penuh (10/10) · tunggu " + rStat.waitSec + " dtk")
        : ("Kuota AI: " + rStat.remaining + "/" + rStat.limit + " foto / mnt");
      h += '<div class="sn-bar">' +
        '<div class="sn-bar__grp">' +
          (st.aiReady === null
            ? '<span class="sn-status-pill">Memeriksa layanan pemindai…</span>'
            : st.aiReady
              ? '<span class="sn-status-pill sn-status-pill--ok">● Pemindai AI Siap</span>'
              : '<span class="sn-status-pill sn-status-pill--bad">● Pemindai AI belum aktif — hubungi Admin / CEO</span>') +
          '<span class="sn-status-pill ' + quotaCls + '" title="Batas pemindaian AI: maksimal 10 foto dalam 1 menit">' + esc(quotaTxt) + "</span>" +
          '<details class="sn-adv"><summary>Pengaturan AI</summary>' +
            '<div class="sn-adv__body">' +
              '<label>Kualitas Baca<select class="sn-sel" id="sn-res">' +
                '<option value="high"' + (st.mediaResolution === "high" ? " selected" : "") + '>Tinggi (Nota Tulisan Tangan)</option>' +
                '<option value="medium"' + (st.mediaResolution === "medium" ? " selected" : "") + '>Sedang (Struk Kasir — lebih cepat)</option>' +
              "</select></label>" +
              '<label>Model AI<select class="sn-sel" id="sn-model">' +
                '<option value="">Otomatis (' + esc(st.aiModel) + ")</option>" +
                st.aiModels.map(function (m) {
                  return '<option value="' + esc(m) + '"' + (st.selectedModel === m ? " selected" : "") + ">" + esc(m) + "</option>";
                }).join("") +
              "</select></label>" +
            "</div>" +
          "</details>" +
        "</div>" +
        '<div class="sn-bar__grp">' +
          (st.batchBusy
            ? '<span class="sn-status-pill sn-status-pill--warn">' +
                (st.batchWaitSec > 0 ? ("Jeda kuota 10 foto/mnt · lanjut dlm " + st.batchWaitSec + " dtk…") : ("Memindai " + st.batchDone + "/" + st.batchTotal + "…")) +
              '</span>' +
              '<button type="button" class="btn btn--sm btn--danger" data-sn-act="batch-cancel">Hentikan</button>'
            : (readyN ? '<button type="button" class="btn btn--sm' + (batchScanPrimary ? " btn--primary" : "") + '" data-sn-act="batch">Pindai Semua (' + readyN + ")</button>" : "")) +
          (apprN > 1 ? '<button type="button" class="btn btn--sm btn--primary" data-sn-act="push-batch"' + (st.pushBusy ? " disabled" : "") + '>Simpan Semua (' + apprN + ")</button>" : "") +
          (scannedN ? '<button type="button" class="btn btn--sm btn--ghost" data-sn-act="xlsx-all">Ekspor Excel (' + scannedN + ")</button>" : "") +
          (scannedN ? '<button type="button" class="btn btn--sm btn--ghost" data-sn-act="csv-all">CSV</button>' : "") +
        "</div>" +
      "</div>";

      // --- DROPZONE (primary button ONLY when queue is empty; secondary once receipts exist) ---
      h += '<div class="sn-drop' + (all.length ? " is-compact" : "") + '" id="sn-drop">' +
        '<div><p class="sn-drop__title">' + (all.length ? "Tambah Foto Nota Lain ke Antrean" : "Unggah Foto Nota Tulisan Tangan atau Struk Toko") + "</p>" +
        '<p class="sn-drop__sub">' + (all.length ? "File atau foto nota yang sudah pernah tersimpan akan otomatis terdeteksi &amp; diblokir agar tidak dobel." : "Bisa pilih banyak foto sekaligus. Sistem otomatis mendeteksi file nota duplikat agar tidak masuk berulang.") + "</p></div>" +
        '<div class="sn-drop__btns">' +
          '<label class="btn btn--sm' + (all.length ? "" : " btn--primary") + '" style="cursor:pointer">' + (all.length ? "+ Tambah Foto" : "Pilih Foto Nota / Batch") + '<input type="file" id="sn-pick" accept="image/*" multiple hidden></label>' +
          '<label class="btn btn--sm" style="cursor:pointer">Kamera HP<input type="file" id="sn-cam" accept="image/*" capture="environment" hidden></label>' +
        "</div>" +
      "</div>";

      // --- BATCH QUEUE PANEL ---
      if (all.length) {
        var progPct = Math.round(((scannedN + savedN) / Math.max(1, all.length * 2)) * 100);
        h += '<div class="sn-batch-panel">' +
          '<div class="sn-batch-top">' +
            '<div class="sn-pills" role="group" aria-label="Saring antrean nota">' +
              pill("all", "Semua (" + all.length + ")") +
              pill("ready", "Siap Pindai (" + readyN + ")") +
              pill("wait_appr", "Perlu Dicek (" + waitApprN + ")") +
              pill("approved", "Siap Simpan (" + apprN + ")") +
              (dupN ? pill("dup", "Duplikat (" + dupN + ")") : "") +
              pill("saved", "Tersimpan (" + savedN + ")") +
            "</div>" +
            '<span class="small muted">' + scannedN + "/" + all.length + " dipindai · " + savedN + " tersimpan" + (dupN ? " · " + dupN + " duplikat" : "") + "</span>" +
          "</div>" +
          '<div class="sn-bprog"><div class="sn-bprog__track"><div class="sn-bprog__fill" style="width:' + progPct + '%"></div></div></div>';

        if (!visList.length) {
          h += '<p class="muted small" style="margin:4px 0">Tidak ada nota pada saringan ini. Pilih <strong>Semua</strong> untuk melihat seluruh antrean.</p>';
        } else {
          h += '<div class="sn-queue">';
          visList.forEach(function (e, i) {
            var isAct = cur && cur.id === e.id;
            var isDupHard = e.dup && e.dup.level === "hard" && !e.savedDoc;
            var isDupWarn = e.dup && e.dup.level === "content" && !e.dupOverride && !e.savedDoc;
            var stTag = e.savedDoc ? '<span class="badge badge--ok">Tersimpan · ' + esc(e.savedDoc.no) + "</span>"
              : isDupHard ? '<span class="badge badge--bad">Duplikat File</span>'
              : isDupWarn ? '<span class="badge badge--warn">Mirip Duplikat</span>'
              : e.status === "scanning" ? '<span class="badge badge--info">Memindai…</span>'
              : e.status === "error" ? '<span class="badge badge--bad">Gagal Pindai</span>'
              : e.data
                ? (e.approved ? '<span class="badge badge--ok">Sudah Benar ✓</span>' : (e.data.needs_review ? '<span class="badge badge--warn">Cek Angka</span>' : '<span class="badge badge--info">Perlu Dicek</span>'))
                : '<span class="badge badge--neutral">Siap Pindai</span>';
            var label = (e.data && e.data.vendor_name) || e.fileName;
            var sub = e.data ? rp(entryGrand(e.data)) : (Math.max(1, Math.round(e.compSize / 1024)) + " KB");
            h += '<div class="sn-qitem' + (isAct ? " is-active" : "") + (isDupHard ? " is-dup" : "") + '" data-sn-qid="' + esc(e.id) + '">' +
              '<button type="button" class="sn-qitem__body" data-sn-sel="' + esc(e.id) + '" aria-pressed="' + (isAct ? "true" : "false") + '">' +
                '<span class="sn-qitem__idx">#' + (i + 1) + "</span>" +
                '<img class="sn-qitem__thumb" src="' + esc(e.previewUrl) + '" alt="">' +
                '<span class="sn-qitem__info">' +
                  '<span class="sn-qitem__name" title="' + esc(label) + '">' + esc(label) + "</span>" +
                  '<span class="sn-qitem__meta">' + esc(sub) + "</span>" +
                  '<span>' + stTag + "</span>" +
                "</span>" +
              "</button>" +
              '<button type="button" class="sn-qitem__del" data-sn-del="' + esc(e.id) + '" title="Hapus dari antrean" aria-label="Hapus nota ' + esc(label) + '">×</button>' +
            "</div>";
          });
          h += "</div>";
        }
        h += "</div>";
      }

      // --- COMPACT PREV / NEXT NAVIGATION STRIP (no duplicated Approve/Save buttons!) ---
      if (cur && visList.length > 1) {
        h += '<div class="sn-navstrip">' +
          '<div class="sn-navstrip__pager">' +
            '<button type="button" class="btn btn--sm" data-sn-act="prev"' + (hasPrev ? "" : " disabled") + ' title="Nota sebelumnya (Alt+←)">← Sebelumnya</button>' +
            '<span class="sn-navstrip__pos">Nota ' + (curIdx >= 0 ? curIdx + 1 : 1) + " / " + visList.length + "</span>" +
            '<button type="button" class="btn btn--sm" data-sn-act="next"' + (hasNext ? "" : " disabled") + ' title="Nota berikutnya (Alt+→)">Berikutnya →</button>' +
          "</div>" +
          '<select class="sn-sel sn-jump" id="sn-jump" aria-label="Pindah cepat ke nota">' +
            visList.map(function (e, i) {
              var nm = (e.data && e.data.vendor_name) || e.fileName;
              var mk = e.savedDoc ? " ✓✓" : (e.dup && e.dup.level === "hard") ? " ⛔" : e.approved ? " ✓" : e.data ? " •" : "";
              return '<option value="' + esc(e.id) + '"' + (e.id === cur.id ? " selected" : "") + ">" + esc("#" + (i + 1) + " " + nm.slice(0, 28) + mk) + "</option>";
            }).join("") +
          "</select>" +
        "</div>";
      }

      // --- SIDE-BY-SIDE REVIEW WORKSPACE ---
      if (cur) {
        var d = cur.data;
        var cfg = ensureCfg(cur);
        var vMatch = d && d.vendor_name ? findMasterVendor(d.vendor_name) : null;
        var imgTf = "translate(" + Math.round(st.panX) + "px, " + Math.round(st.panY) + "px) scale(" + st.zoom + ") rotate(" + st.rot + "deg)";
        var hardDup = !!(cur.dup && cur.dup.level === "hard" && !cur.savedDoc);
        var dupBlocked = isBlockedByDup(cur);

        h += '<div class="sn-work">';

        // LEFT PANE: RECEIPT VIEWER
        h += '<section class="sn-pane">' +
          '<div class="sn-pane__head">' +
            '<h3>Foto Nota Asli</h3>' +
            '<div class="sn-bar__grp">' +
              '<button type="button" class="btn btn--sm" data-sn-act="zout" title="Perkecil" aria-label="Perkecil foto">−</button>' +
              '<span class="small muted" data-sn-zlbl>' + Math.round(st.zoom * 100) + "%</span>" +
              '<button type="button" class="btn btn--sm" data-sn-act="zin" title="Perbesar" aria-label="Perbesar foto">+</button>' +
              '<button type="button" class="btn btn--sm" data-sn-act="rot" title="Putar 90°" aria-label="Putar 90 derajat">↻</button>' +
              '<button type="button" class="btn btn--sm btn--ghost" data-sn-act="zreset">Reset</button>' +
              '<button type="button" class="btn btn--sm" data-sn-act="lb" title="Perbesar layar penuh" aria-label="Buka foto layar penuh">⤢</button>' +
            "</div>" +
          "</div>" +
          '<div class="sn-viewer" data-sn-pan="1">' +
            '<img src="' + esc(cur.previewUrl) + '" alt="' + esc(cur.fileName) + '" style="transform:' + imgTf + '" draggable="false">' +
            '<span class="sn-viewer__hint">Geser foto untuk melihat detail · Gulir atau ketuk 2× untuk perbesar</span>' +
          "</div>" +
          '<div class="sn-viewer__bar">' +
            '<span>' + esc(cur.fileName) + " · " + Math.max(1, Math.round(cur.compSize / 1024)) + " KB</span>" +
            (!cur.savedDoc && !hardDup
              ? '<button type="button" class="btn btn--sm' + (cur.data ? " btn--ghost" : " btn--primary") + '" data-sn-act="scan-cur"' + (cur.status === "scanning" ? " disabled" : "") + '>' +
                (cur.status === "scanning" ? "Memindai AI…" : (cur.data ? "Pindai Ulang AI" : "Pindai Nota Ini")) + "</button>"
              : "") +
          "</div>" +
        "</section>";

        // RIGHT PANE: DUPLICATE CHECK + VERIFICATION + FORM + PUSH
        h += '<section class="sn-pane">' +
          '<div class="sn-pane__head">' +
            '<h3>Hasil Baca &amp; Simpan ke Portal</h3>' +
            '<div class="sn-bar__grp">' +
              '<button type="button" class="btn btn--sm sn-mob-photo" data-sn-act="lb">Lihat Foto</button>' +
              (d ? '<button type="button" class="btn btn--sm btn--ghost" data-sn-act="xlsx-one">Unduh Excel</button>' : "") +
            "</div>" +
          "</div>" +
          '<div class="sn-pane__body">' +
          '<div data-sn-duphost>' + renderDupBanner(cur) + "</div>";

        if (hardDup) {
          h += '<p class="muted small" style="margin:0">Pemindaian dan penyimpanan dinonaktifkan untuk file duplikat ini demi menjaga pembukuan proyek tetap akurat.</p>';
        } else if (cur.status === "scanning") {
          h += '<p class="muted" style="padding:28px 0;text-align:center">Sedang membaca foto nota &amp; mencocokkan angka dengan AI…</p>';
        } else if (cur.status === "error") {
          h += '<div class="sn-audit sn-audit--bad"><strong>Pemindaian gagal</strong><p class="small" style="margin:0">' + esc(cur.error) + '</p><div><button type="button" class="btn btn--sm btn--primary" data-sn-act="scan-cur">Coba Pindai Ulang</button></div></div>';
        } else if (!d) {
          h += '<p class="muted" style="padding:24px 0;text-align:center">Klik <strong>Pindai Nota Ini</strong> di kiri bawah foto (atau <strong>Pindai Semua</strong> di atas) untuk membaca isi nota otomatis.</p>';
        } else {
          var v = validateData(d);

          // VERIFICATION GATE (single primary button at Step 3!)
          if (!cur.savedDoc) {
            h += '<div class="sn-appr' + (cur.approved ? " is-approved" : dupBlocked ? " is-blocked" : "") + '" data-sn-apprbox>' +
              '<div class="sn-appr__text">' +
                '<strong>' + (cur.approved ? "✓ Data Nota Sudah Ditandai Benar" : dupBlocked ? "Perlu Konfirmasi Duplikat Dulu" : "Langkah 3: Cek Data & Tandai Sudah Benar") + "</strong>" +
                '<span>' + (cur.approved ? "Siap disimpan ke portal di bagian bawah." : dupBlocked ? "Selesaikan peringatan duplikat di atas sebelum melanjutkan." : "Cocokkan nama toko, tanggal, dan angka dengan foto di kiri. Jika sudah tepat, klik tombol di samping.") + "</span>" +
              "</div>" +
              '<button type="button" class="btn btn--sm' + (cur.approved || dupBlocked ? "" : " btn--primary") + '" data-sn-act="toggle-approve"' + (dupBlocked ? " disabled" : "") + '>' + (cur.approved ? "Ubah Lagi" : "✓ Tandai Sudah Benar") + "</button>" +
            "</div>";
          }

          var audCls = v.totalMismatch || v.rowIssues > 0 ? "sn-audit--bad" : v.needsReview ? "sn-audit--warn" : "sn-audit--ok";
          h += '<div class="sn-audit ' + audCls + '" data-sn-audit>' + renderAuditBoxInner(v) + "</div>";

          // HEADER FIELDS (termasuk alamat, kota & no. telepon toko/vendor)
          h += '<div class="sn-hgrid">' +
            '<label class="sn-field sn-field--2"><span>Nama Toko / Vendor <em data-sn-vbadge class="badge ' + (vMatch ? "badge--ok" : "badge--neutral") + '">' + (vMatch ? "Master: " + esc(vMatch.data.nama) : "Vendor Baru") + '</em></span><input class="sn-in" data-h="vendor_name" value="' + esc(d.vendor_name || "") + '" placeholder="mis. TB Berkah Mandiri"' + (cur.savedDoc ? " disabled" : "") + '></label>' +
            '<label class="sn-field"><span>Tanggal Nota</span><input class="sn-in" type="date" data-h="date" value="' + esc(d.date || "") + '"' + (cur.savedDoc ? " disabled" : "") + '></label>' +
            '<label class="sn-field"><span>No. Nota / Invoice</span><input class="sn-in" data-h="invoice_no" value="' + esc(d.invoice_no || "") + '" placeholder="mis. INV-008"' + (cur.savedDoc ? " disabled" : "") + '></label>' +
            '<label class="sn-field sn-field--2"><span>Alamat Toko / Vendor</span><input class="sn-in" data-h="vendor_address" value="' + esc(d.vendor_address || "") + '" placeholder="Otomatis masuk ke Master Vendor"' + (cur.savedDoc ? " disabled" : "") + '></label>' +
            '<label class="sn-field"><span>Kota Toko</span><input class="sn-in" data-h="vendor_city" value="' + esc(d.vendor_city || "") + '" placeholder="mis. Jakarta Selatan"' + (cur.savedDoc ? " disabled" : "") + '></label>' +
            '<label class="sn-field"><span>No. Telepon / WA Toko</span><input class="sn-in" data-h="vendor_phone" value="' + esc(d.vendor_phone || "") + '" placeholder="mis. 0812xxx / 021xxx"' + (cur.savedDoc ? " disabled" : "") + '></label>' +
            '<label class="sn-field"><span>Status Bayar</span><input class="sn-in" data-h="payment_status" value="' + esc(d.payment_status || "") + '" placeholder="LUNAS / TEMPO / DP"' + (cur.savedDoc ? " disabled" : "") + '></label>' +
            '<label class="sn-field"><span>Metode Bayar</span><input class="sn-in" data-h="payment_method" value="' + esc(d.payment_method || "") + '" placeholder="Tunai / Transfer / QRIS"' + (cur.savedDoc ? " disabled" : "") + '></label>' +
            '<label class="sn-field sn-field--2"><span>Catatan Nota</span><input class="sn-in" data-h="notes" value="' + esc(d.notes || d.customer || "") + '" placeholder="Opsional"' + (cur.savedDoc ? " disabled" : "") + '></label>' +
            '<label class="sn-field"><span>Total di Nota (Rp)</span><input class="sn-in sn-in--num" type="number" step="any" data-h="extracted_total" value="' + esc(d.extracted_total || 0) + '"' + (cur.savedDoc ? " disabled" : "") + '></label>' +
          "</div>";

          // EDITABLE LINE ITEMS TABLE
          h += '<div class="sn-twrap"><table class="sn-table"><thead><tr>' +
            '<th class="ctr" style="width:28px">#</th>' +
            '<th style="width:58px" class="num">Qty</th>' +
            '<th style="width:62px">Satuan</th>' +
            '<th>Nama Barang / Material</th>' +
            '<th style="width:98px" class="num">Harga</th>' +
            '<th style="width:104px" class="num">Subtotal</th>' +
            '<th class="ctr" style="width:34px">Cek</th>' +
            (cur.savedDoc ? "" : '<th class="ctr" style="width:30px"></th>') +
          "</tr></thead><tbody>";

          (d.items || []).forEach(function (it, idx) {
            h += '<tr class="' + (it.row_mismatch ? "is-mismatch" : "") + '" data-ri="' + idx + '">' +
              '<td class="ctr muted">' + (idx + 1) + "</td>" +
              '<td><input class="sn-in sn-in--num" type="number" step="any" data-if="qty" value="' + esc(it.qty) + '"' + (cur.savedDoc ? " disabled" : "") + '></td>' +
              '<td><input class="sn-in" data-if="unit" value="' + esc(it.unit || "") + '" placeholder="Pcs"' + (cur.savedDoc ? " disabled" : "") + '></td>' +
              '<td><input class="sn-in" data-if="name" value="' + esc(it.name || "") + '" placeholder="Nama barang"' + (cur.savedDoc ? " disabled" : "") + '></td>' +
              '<td><input class="sn-in sn-in--num" type="number" step="any" data-if="unit_price" value="' + esc(it.unit_price) + '"' + (cur.savedDoc ? " disabled" : "") + '></td>' +
              '<td><input class="sn-in sn-in--num" type="number" step="any" data-if="subtotal" value="' + esc(it.subtotal) + '"' + (cur.savedDoc ? " disabled" : "") + '></td>' +
              '<td class="ctr" data-sn-rflag>' + (it.row_mismatch ? '<span class="sn-row-flag sn-row-flag--bad" title="' + esc(it.row_note) + '">⚠</span>' : '<span class="sn-row-flag sn-row-flag--ok">✓</span>') + "</td>" +
              (cur.savedDoc ? "" : '<td class="ctr"><button type="button" class="dc-x" data-sn-delrow="' + idx + '" title="Hapus baris" aria-label="Hapus baris ' + (idx + 1) + '">×</button></td>') +
            "</tr>";
          });
          h += "</tbody><tfoot><tr>" +
            '<td colspan="5">TOTAL RINCIAN (' + (d.items || []).length + " item)" + (cur.savedDoc ? "" : ' · <button type="button" class="btn btn--sm btn--ghost" data-sn-act="add-row">+ Tambah Baris</button>') + "</td>" +
            '<td class="num" data-sn-computed>' + esc(rp(v.computed)) + '</td><td colspan="' + (cur.savedDoc ? "1" : "2") + '"></td>' +
          "</tr></tfoot></table></div>";

          // ALREADY SAVED STATE (replaces save form so double-saving is impossible!)
          if (cur.savedDoc) {
            var isUnconf = !!cur.savedDoc.unconfirmed;
            h += '<div class="sn-saved-box"' + (isUnconf ? ' style="border-color:#c62828;background:#fff5f5"' : "") + '>' +
              '<p>' + (isUnconf
                ? '<span class="badge badge--bad" style="margin-right:6px">Perlu Konfirmasi</span><strong>Tersimpan Sementara (Edit Nanti)</strong> — Dokumen <strong>' + esc(cur.savedDoc.no) + '</strong> sudah masuk ke Pengeluaran &amp; Jurnal Proyek dengan label merah untuk diperiksa dan dikonfirmasi kembali nanti.'
                : '<strong>✓ Sudah Tersimpan di Portal!</strong> Dokumen <strong>' + esc(cur.savedDoc.no) + '</strong> tercatat beserta sidik jari anti-duplikat &amp; lampiran foto notanya.') +
              '</p>' +
              '<div class="sn-bar__grp">' +
                '<a class="btn btn--sm btn--primary" href="' + esc(cur.savedDoc.href) + '" target="_blank" rel="noopener">' + (isUnconf ? "Edit &amp; Konfirmasi " + esc(cur.savedDoc.no) + " ↗" : "Buka " + esc(cur.savedDoc.no) + " di Tab Baru ↗") + '</a>' +
                (isUnconf ? '<a class="btn btn--sm" href="' + esc(S.base() + "finance/jurnal/") + '" target="_blank" rel="noopener">Lihat di Jurnal Proyek ↗</a>' : "") +
                (hasNext ? '<button type="button" class="btn btn--sm" data-sn-act="next">Lanjut Nota Berikutnya →</button>' : "") +
              "</div>" +
            "</div>";
          } else {
            // STEP 4: PUSH TO PORTAL PANEL (persisted per entry in cfg!)
            var secs = cfg.project ? rabSections(cfg.project) : [];
            var pos = cfg.project ? approvedPOs(cfg.project) : [];
            var kasDrafts = cfg.project ? draftKasDocs(cfg.project) : [];
            var wbsList = cfg.project ? rabItemsFlat(cfg.project) : [];
            var defaultKasVal = cfg.kasDocId || (kasDrafts[0] ? kasDrafts[0].id : "__new__");

            h += '<div class="sn-push">' +
              '<div class="sn-bar__grp" style="justify-content:space-between;width:100%">' +
                '<strong style="font-size:13.5px">Langkah 4: Simpan ke Portal Internal</strong>' +
                '<div class="sn-tabs" role="group" aria-label="Tujuan simpan">' +
                  '<button type="button" class="sn-tab' + (cfg.mode === "BYR" ? " is-on" : "") + '" data-sn-mode="BYR" aria-pressed="' + (cfg.mode === "BYR") + '">Pengeluaran (BYR)</button>' +
                  '<button type="button" class="sn-tab' + (cfg.mode === "KAS" ? " is-on" : "") + '" data-sn-mode="KAS" aria-pressed="' + (cfg.mode === "KAS") + '">Kas Kecil (KAS)</button>' +
                  '<button type="button" class="sn-tab' + (cfg.mode === "PNR" ? " is-on" : "") + '" data-sn-mode="PNR" aria-pressed="' + (cfg.mode === "PNR") + '">Penerimaan (PNR)</button>' +
                "</div>" +
              "</div>";

            h += '<div class="sn-push-grid">' +
              '<label class="sn-field"><span>Proyek Tujuan</span><select class="sn-in" data-cfg="project">' +
                (projs.length
                  ? projs.map(function (p) { return '<option value="' + esc(p.code) + '"' + (p.code === cfg.project ? " selected" : "") + ">" + esc(p.code + " — " + p.name) + "</option>"; }).join("")
                  : '<option value="">Belum ada proyek</option>') +
              "</select></label>";

            if (cfg.mode === "BYR") {
              h += '<label class="sn-field"><span>Kategori Pengeluaran</span><select class="sn-in" data-cfg="byrKategori">' +
                  BYR_KAT.map(function (k) { return '<option value="' + esc(k) + '"' + (cfg.byrKategori === k ? " selected" : "") + ">" + esc(k) + "</option>"; }).join("") +
                "</select></label>" +
                '<label class="sn-field"><span>Kategori RAB (Cost Control · opsional)</span><select class="sn-in" data-cfg="byrSeksi">' +
                  '<option value="">— Belum dialokasikan (tetap masuk total) —</option>' +
                  secs.map(function (s) { return '<option value="' + esc(s.value) + '"' + (cfg.byrSeksi === s.value ? " selected" : "") + ">" + esc(s.label) + "</option>"; }).join("") +
                "</select></label>" +
                '<label class="sn-field"><span>Ref. PO Disetujui (opsional)</span><select class="sn-in" data-cfg="byrPo">' +
                  '<option value="">— Tanpa PO / Belanja Langsung —</option>' +
                  pos.map(function (po) { return '<option value="' + esc(po.id) + '"' + (cfg.byrPo === po.id ? " selected" : "") + ">" + esc(po.no + " — " + (po.data.vendor || "") + " (" + rp(po.data.total) + ")") + "</option>"; }).join("") +
                "</select></label>";
            } else if (cfg.mode === "KAS") {
              h += '<label class="sn-field"><span>Kategori Kas Kecil</span><select class="sn-in" data-cfg="kasKategori">' +
                  KAS_KAT.map(function (k) { return '<option value="' + esc(k) + '"' + (cfg.kasKategori === k ? " selected" : "") + ">" + esc(k) + "</option>"; }).join("") +
                "</select></label>" +
                '<label class="sn-field"><span>Periode Kas Kecil</span><select class="sn-in" data-cfg="kasDocId">' +
                  kasDrafts.map(function (kd) { return '<option value="' + esc(kd.id) + '"' + (defaultKasVal === kd.id ? " selected" : "") + ">" + esc("Gabung ke " + kd.no + " (" + (kd.data.dari || "") + " s.d. " + (kd.data.sampai || "") + ")") + "</option>"; }).join("") +
                  '<option value="__new__"' + (defaultKasVal === "__new__" ? " selected" : "") + '>+ Buka Periode Kas Kecil Baru</option>' +
                "</select></label>" +
                '<label class="sn-field"><span>Item RAB / WBS (opsional)</span><select class="sn-in" data-cfg="kasWbs">' +
                  '<option value="">— Tanpa WBS khusus —</option>' +
                  wbsList.map(function (w) { return '<option value="' + esc(w.wbs) + '"' + (cfg.kasWbs === w.wbs ? " selected" : "") + ">" + esc(w.label.slice(0, 72)) + "</option>"; }).join("") +
                "</select></label>";
            } else if (cfg.mode === "PNR") {
              h += '<label class="sn-field"><span>Purchase Order (PO Disetujui) *</span><select class="sn-in" data-cfg="pnrPo">' +
                  (pos.length
                    ? pos.map(function (po) { return '<option value="' + esc(po.id) + '"' + (cfg.pnrPo === po.id ? " selected" : "") + ">" + esc(po.no + " — " + (po.data.vendor || "") + " (" + rp(po.data.total) + ")") + "</option>"; }).join("")
                    : '<option value="">Belum ada PO disetujui di proyek ini</option>') +
                "</select></label>";
            }
            h += "</div>";

            var pushDis = st.pushBusy || !projs.length || !cur.approved || dupBlocked;
            var draftDis = st.pushBusy || !projs.length || dupBlocked;
            var savePrimaryCls = cur.approved && !dupBlocked ? (hasNext ? "" : " btn--primary") : "";
            h += '<div class="sn-bar__grp" style="justify-content:space-between;width:100%">' +
              '<div style="display:flex;flex-direction:column;gap:6px">' +
                '<label class="sn-chk"><input type="checkbox" data-cfg="attachPhoto"' + (cfg.attachPhoto ? " checked" : "") + '> Lampirkan foto nota secara otomatis</label>' +
                (!vMatch && d.vendor_name ? '<label class="sn-chk"><input type="checkbox" data-cfg="registerVendor"' + (cfg.registerVendor ? " checked" : "") + '> Daftarkan <strong>' + esc(d.vendor_name) + '</strong> ke Master Vendor</label>' : "") +
                (cfg.mode === "KAS" && (d.items || []).length > 1 ? '<label class="sn-chk"><input type="checkbox" data-cfg="kasSplitItems"' + (cfg.kasSplitItems ? " checked" : "") + '> Pecah tiap barang jadi baris terpisah di Kas Kecil</label>' : "") +
              "</div>" +
              '<div class="sn-bar__grp" style="flex-wrap:wrap">' +
                '<button type="button" class="btn btn--danger" data-sn-act="push-draft"' + (draftDis ? " disabled" : "") + ' title="Simpan ke Pengeluaran &amp; Jurnal Proyek dengan label merah Perlu Konfirmasi agar bisa diedit nanti">' +
                  (st.pushBusy ? "Menyimpan…" : "Simpan Dulu (Edit Nanti)") +
                "</button>" +
                '<button type="button" class="btn' + savePrimaryCls + '" data-sn-act="push"' + (pushDis ? " disabled" : "") + '>' +
                  (st.pushBusy ? "Menyimpan…" : dupBlocked ? "Diblokir — Nota Duplikat" : (!cur.approved ? "Cek & Tandai Benar Dulu di Atas" : ("Simpan ke " + modeLabel(cfg.mode)))) +
                "</button>" +
                (hasNext && cur.approved && !dupBlocked ? '<button type="button" class="btn btn--primary" data-sn-act="push-next"' + (pushDis ? " disabled" : "") + ">Simpan &amp; Lanjut →</button>" : "") +
              "</div>" +
            "</div>";

            h += "</div>";
          }
        }

        h += "</div></section></div>";
      }

      if (st.lightbox && cur) {
        var lbTf = "translate(" + Math.round(st.panX) + "px, " + Math.round(st.panY) + "px) scale(" + st.zoom + ") rotate(" + st.rot + "deg)";
        h += '<div class="sn-lb" data-sn-pan="1" role="dialog" aria-modal="true" aria-label="Pratinjau foto nota layar penuh">' +
          '<div class="sn-lb__bar">' +
            '<button type="button" class="sn-lb__btn" data-sn-act="zout" title="Perkecil" aria-label="Perkecil">−</button>' +
            '<button type="button" class="sn-lb__btn" data-sn-act="zin" title="Perbesar" aria-label="Perbesar">+</button>' +
            '<button type="button" class="sn-lb__btn" data-sn-act="rot" title="Putar 90°" aria-label="Putar 90 derajat">↻</button>' +
            '<button type="button" class="sn-lb__btn" data-sn-act="zreset">100%</button>' +
            '<button type="button" class="sn-lb__btn" data-sn-act="lb-close" aria-label="Tutup pratinjau">×</button>' +
          "</div>" +
          '<img src="' + esc(cur.previewUrl) + '" alt="' + esc(cur.fileName) + '" style="transform:' + lbTf + '" draggable="false">' +
        "</div>";
      }

      root.innerHTML = h;

      if (st.lightbox) {
        var closeBtn = $('[data-sn-act="lb-close"]', root);
        if (closeBtn) try { closeBtn.focus(); } catch (e) {}
      }

      var nextQueue = $(".sn-queue", root);
      if (nextQueue) {
        nextQueue.scrollLeft = st.queueScrollLeft || 0;
        if (opts.revealActive && cur) {
          var actEl = nextQueue.querySelector('.sn-qitem[data-sn-qid="' + cur.id + '"]');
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

    function stepLi(num, label, curStep, isDone) {
      var cls = isDone ? "is-done" : (curStep === num ? "is-cur" : "");
      return '<li class="sn-step ' + cls + '"><span class="sn-step__no">' + (isDone ? "✓" : num) + '</span><span>' + esc(label) + "</span></li>";
    }

    function pill(key, label) {
      return '<button type="button" class="sn-pill' + (st.filter === key ? " is-on" : "") + '" data-sn-filter="' + key + '" aria-pressed="' + (st.filter === key) + '">' + esc(label) + "</button>";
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
    function endPan() {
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
      if (t.id === "sn-jump") { selectEntry(t.value, { reveal: true }); return; }

      var cur = activeEntry();
      if (!cur) return;

      if (t.id === "sn-dup-ovr") {
        cur.dupOverride = !!t.checked;
        if (!cur.dupOverride) cur.approved = false;
        render({ keepQueueScroll: true });
        return;
      }

      var cfgKey = t.getAttribute("data-cfg");
      if (cfgKey) {
        var cfg = ensureCfg(cur);
        var val = t.type === "checkbox" ? !!t.checked : t.value;
        cfg[cfgKey] = val;
        if (cfgKey === "project") {
          st.pushProj = val;
          cfg.byrSeksi = ""; cfg.byrPo = ""; cfg.kasDocId = ""; cfg.kasWbs = ""; cfg.pnrPo = "";
          if (val && S.loadProject) {
            S.loadProject(val).then(function () {
              refreshAllDuplicates();
              render({ keepQueueScroll: true });
            });
          } else {
            refreshAllDuplicates();
            render({ keepQueueScroll: true });
          }
        } else if (cfgKey !== "byrPo" && cfgKey !== "pnrPo") {
          st.defaults[cfgKey] = val;
        }
        return;
      }

      if (!cur.data || cur.savedDoc) return;
      var hf = t.getAttribute("data-h");
      if (hf) {
        cur.data[hf] = hf === "extracted_total" ? (+t.value || 0) : t.value;
        cur.edited = true;
        cur.approved = false;
        updateLivePanelsAfterEdit(cur);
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
        cur.edited = true;
        cur.approved = false;
        updateLivePanelsAfterEdit(cur);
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
        var idxDel = st.entries.findIndex(function (x) { return x.id === id; });
        if (idxDel < 0) return;
        var removed = st.entries[idxDel];
        st.entries.splice(idxDel, 1);
        if (st.activeId === id) {
          var nextSel = st.entries[idxDel] || st.entries[idxDel - 1] || null;
          st.activeId = nextSel ? nextSel.id : "";
          resetView();
        }
        refreshAllDuplicates();
        render({ keepQueueScroll: true });
        // Berikan Urungkan 6 detik untuk nota yang sudah dipindai agar tidak hilang tak sengaja!
        if (removed.data && !removed.savedDoc) {
          var restored = false;
          toast("Nota " + (removed.data.vendor_name || removed.fileName) + " dihapus dari antrean.", "info", {
            ms: 6000,
            action: {
              label: "Urungkan",
              run: function () {
                restored = true;
                st.entries.splice(Math.min(idxDel, st.entries.length), 0, removed);
                st.activeId = removed.id;
                refreshAllDuplicates();
                render({ keepQueueScroll: true, revealActive: true });
              }
            }
          });
          setTimeout(function () { if (!restored && removed.previewUrl) { try { URL.revokeObjectURL(removed.previewUrl); } catch (er) {} } }, 6500);
        } else if (removed.previewUrl) {
          try { URL.revokeObjectURL(removed.previewUrl); } catch (er) {}
        }
        return;
      }
      var selItem = e.target.closest("[data-sn-sel]");
      if (selItem) { selectEntry(selItem.getAttribute("data-sn-sel"), { reveal: true }); return; }
      var modeBtn = e.target.closest("[data-sn-mode]");
      if (modeBtn) {
        var curM = activeEntry();
        if (curM) {
          var mVal = modeBtn.getAttribute("data-sn-mode");
          ensureCfg(curM).mode = mVal;
          st.defaults.mode = mVal;
          render({ keepQueueScroll: true });
        }
        return;
      }
      var delRow = e.target.closest("[data-sn-delrow]");
      if (delRow) {
        var cur0 = activeEntry();
        if (cur0 && cur0.data && !cur0.savedDoc) {
          cur0.data.items.splice(+delRow.getAttribute("data-sn-delrow"), 1);
          cur0.edited = true;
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
      if (act === "compare-dup" && cur && cur.dup) { openDupCompareModal(cur); return; }
      if (act === "scan-cur" && cur) {
        if (cur.edited) {
          askConfirm("Anda sudah mengubah data nota ini secara manual. Pindai ulang AI akan menimpa perubahan Anda. Lanjutkan?", { title: "Pindai Ulang Nota", okLabel: "Ya, Pindai Ulang" }).then(function (ok) {
            if (ok) scanOne(cur);
          });
        } else scanOne(cur);
        return;
      }
      if (act === "batch") { scanBatch(); return; }
      if (act === "batch-cancel") { st.batchCancel = true; toast("Menghentikan pemindaian setelah nota ini selesai…", "info"); return; }
      if (act === "push-batch") { pushAllApproved(); return; }
      if (act === "xlsx-all") { exportEntries(st.entries, "xlsx"); return; }
      if (act === "csv-all") { exportEntries(st.entries, "csv"); return; }
      if (act === "xlsx-one" && cur) { exportEntries([cur], "xlsx"); return; }
      if (act === "toggle-approve" && cur && cur.data && !cur.savedDoc) {
        refreshAllDuplicates();
        if (isBlockedByDup(cur)) {
          toast("Nota ini diblokir karena terdeteksi duplikat.", "bad");
          render({ keepQueueScroll: true });
          return;
        }
        var val = validateData(cur.data);
        if (!cur.approved && (!cur.data.items.length || !(val.computed > 0 || val.extracted > 0))) {
          toast("Pastikan minimal ada 1 item barang dengan nominal lebih dari Rp 0.", "warn");
          return;
        }
        cur.approved = !cur.approved;
        cur.approvedAt = cur.approved ? S.now() : "";
        toast(cur.approved ? "Data ditandai benar — silakan klik tombol Simpan di bawah." : "Silakan perbaiki data lalu tandai benar kembali.", cur.approved ? "ok" : "info");
        render({ keepQueueScroll: true });
        return;
      }
      if (act === "use-computed" && cur && cur.data && !cur.savedDoc) {
        cur.data.extracted_total = cur.data.computed_total;
        cur.edited = true;
        cur.approved = false;
        validateData(cur.data);
        toast("Total nota disamakan ke jumlah rincian (" + rp(cur.data.computed_total) + ").", "ok");
        render({ keepQueueScroll: true });
        return;
      }
      if (act === "add-row" && cur && cur.data && !cur.savedDoc) {
        cur.data.items.push({ qty: 1, unit: "Pcs", name: "", unit_price: 0, subtotal: 0 });
        cur.edited = true;
        cur.approved = false;
        validateData(cur.data);
        render({ keepQueueScroll: true });
        var lastRowIn = root.querySelector('.sn-table tbody tr:last-child input[data-if="name"]');
        if (lastRowIn) try { lastRowIn.focus(); } catch (er) {}
        return;
      }
      if ((act === "push" || act === "push-next" || act === "push-draft") && cur && cur.data && !st.pushBusy && !cur.savedDoc) {
        var isDraftSave = act === "push-draft";
        if (isBlockedByDup(cur)) { toast("Nota ini diblokir karena duplikat.", "bad"); return; }
        if (!isDraftSave && !cur.approved) { toast("Klik 'Tandai Sudah Benar' terlebih dahulu sebelum menyimpan.", "warn"); return; }
        var cfg = Object.assign({}, ensureCfg(cur), { unconfirmed: isDraftSave });
        // Jika periode KAS belum dipilih secara eksplisit, gunakan draft terbaru bila ada
        if (cfg.mode === "KAS" && !cfg.kasDocId) {
          var kd0 = draftKasDocs(cfg.project)[0];
          cfg.kasDocId = kd0 ? kd0.id : "__new__";
        }
        if (cfg.mode === "PNR" && !isDraftSave && !cfg.pnrPo) {
          var po0 = approvedPOs(cfg.project)[0];
          cfg.pnrPo = po0 ? po0.id : "";
        }
        st.pushBusy = true;
        render({ keepQueueScroll: true });
        pushToPortal(cur, cfg).then(function (saved) {
          st.pushBusy = false;
          cur.savedDoc = saved;
          refreshAllDuplicates();
          var vNote = cur._lastVendorAction === "created" ? " · Vendor baru didaftarkan ke Master" : cur._lastVendorAction === "enriched" ? " · Data kontak vendor dilengkapi" : "";
          if (isDraftSave) {
            toast("Disimpan sementara ke " + saved.no + " (label merah Perlu Konfirmasi di Jurnal Proyek)" + vNote + ".", "warn", { ms: 4800 });
          } else {
            toast("Berhasil disimpan ke " + saved.no + vNote + "!", "ok", { ms: 4000 });
          }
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
          refreshAllDuplicates();
          toast((err && err.message) || "Gagal menyimpan ke portal.", "bad", { ms: 5000 });
          render({ keepQueueScroll: true });
        });
      }
    });

    // Lindungi antrean scan agar tidak hilang tak sengaja saat pindah halaman
    window.addEventListener("beforeunload", function (e) {
      var unsaved = st.entries.some(function (x) { return !x.savedDoc && (x.data || x.status === "scanning"); });
      if (unsaved) { e.preventDefault(); e.returnValue = ""; }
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
    if (S.on) {
      S.on("docs", function () {
        if (st.entries.length && !st.pushBusy) {
          refreshAllDuplicates();
          var cur = activeEntry();
          var host = $("[data-sn-duphost]", root);
          if (host && cur) host.innerHTML = renderDupBanner(cur);
        }
      });
    }
  }

  window.DAScanNota = {
    validateData: validateData,
    buildExportData: buildExportData,
    checkDuplicate: checkDuplicate,
    hammingHex: hammingHex,
    normVendor: normVendor,
    normInvNo: normInvNo,
    vendorSimilar: vendorSimilar,
    sha256Hex: sha256Hex,
    pushToPortal: pushToPortal
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initApp);
  else initApp();
})();
