/* =========================================================
   do/ing architecture — Backup Volume / Pemecahan Volume Pekerjaan (D3)
   v2:
     - Daftar RAB di ATAS (collapsible + hide kategori + filter & prev/next)
     - Ruang kerja Backup Volume di BAWAH (full-width):
       * Kiri: Panduan Visual Parametrik & Koefisien (DADetailGuide)
       * Kanan: Tabel Pemecahan Volume yang lega
     - Perbaikan sinkronisasi: edit disimpan di memori lokal tanpa
       re-render paksa saat mengetik; debounce simpan & sinkron ke RAB
       secara senyap agar kursor tidak pernah melompat / terputus.
   ========================================================= */
(function () {
  "use strict";
  var S = window.DAStore;
  if (!S) return;
  var F = S.fmt, esc = F.esc;

  var SHAPES = [
    { v: "persegi",   l: "Standar (P×L×T)",       hint: "Jml × P × L × T (kosong = 1)" },
    { v: "segitiga",  l: "Segitiga (½×P×L×T)",    hint: "Jml × 0,5 × P × L × T" },
    { v: "trapesium", l: "Trapesium (½(a+b)×T)",  hint: "Jml × ½(P + L) × T (P=atas, L=bawah)" },
    { v: "lingkaran", l: "Lingkaran (πr²×T)",     hint: "Jml × π × (P/2)² × T (P=Diameter)" },
    { v: "manual",    l: "Langsung (Jml×Nilai)",  hint: "Jml × P (nilai langsung)" }
  ];
  var SHAPE_MAP = {};
  SHAPES.forEach(function (s) { SHAPE_MAP[s.v] = s; });

  function num(x) {
    if (x === "" || x == null) return 0;
    var v = Number(String(x).replace(",", "."));
    return isNaN(v) ? 0 : v;
  }
  function hasVal(x) {
    return x !== "" && x != null && !isNaN(Number(String(x).replace(",", ".")));
  }
  function r4(x) { return Math.round((+x || 0) * 10000) / 10000; }
  function r2(x) { return Math.round((+x || 0) * 100) / 100; }
  function nf(x, d) {
    if (x === "" || x == null || isNaN(+x)) return "0";
    return F.num(+x, d == null ? 2 : d);
  }
  function uid() { return "bv-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 6); }
  function canEdit() { return !S.atLeast || S.atLeast("Staff"); }

  /* ---------- 1. Kalkulasi Rumus per Baris ---------- */
  function calcRowVol(row) {
    if (!row) return 0;
    var sign = Number(row.sign) === -1 ? -1 : 1;
    var jml = hasVal(row.jml) ? num(row.jml) : 1;
    var shape = row.bentuk || "persegi";
    var hasP = hasVal(row.p), hasL = hasVal(row.l), hasT = hasVal(row.t);
    var p = num(row.p), l = num(row.l), t = num(row.t);
    var vol = 0;

    if (shape === "manual") {
      if (!hasP && !hasVal(row.jml)) return 0;
      vol = jml * (hasP ? p : 1);
    } else if (shape === "segitiga") {
      if (!hasP && !hasL && !hasT) return 0;
      vol = jml * 0.5 * (hasP ? p : 1) * (hasL ? l : 1) * (hasT ? t : 1);
    } else if (shape === "trapesium") {
      if (!hasP && !hasL) return 0;
      vol = jml * 0.5 * (p + l) * (hasT ? t : 1);
    } else if (shape === "lingkaran") {
      if (!hasP) return 0;
      var rad = p / 2;
      vol = jml * Math.PI * rad * rad * (hasT ? t : 1);
    } else {
      if (!hasP && !hasL && !hasT) {
        vol = hasVal(row.jml) ? jml : 0;
      } else {
        vol = jml * (hasP ? p : 1) * (hasL ? l : 1) * (hasT ? t : 1);
      }
    }
    return r4(vol * sign);
  }

  function calcEntryTotals(entry) {
    var rows = (entry && Array.isArray(entry.rows)) ? entry.rows : [];
    var plus = 0, minus = 0;
    rows.forEach(function (r) {
      var v = calcRowVol(r);
      if (v >= 0) plus += v;
      else minus += Math.abs(v);
    });
    var net = r4(Math.max(0, plus - minus));
    return { count: rows.length, plus: r4(plus), minus: r4(minus), net: net };
  }

  function rowFormulaText(row) {
    var sh = row.bentuk || "persegi";
    var j = hasVal(row.jml) ? nf(num(row.jml), num(row.jml) % 1 ? 2 : 0) : "1";
    var p = hasVal(row.p) ? nf(num(row.p), 2) : "";
    var l = hasVal(row.l) ? nf(num(row.l), 2) : "";
    var t = hasVal(row.t) ? nf(num(row.t), 2) : "";
    var sgn = Number(row.sign) === -1 ? "− " : "";
    if (sh === "manual") return sgn + j + " × " + (p || "0");
    if (sh === "segitiga") return sgn + j + " × ½ × " + [p || "1", l || "1", t].filter(Boolean).join(" × ");
    if (sh === "trapesium") return sgn + j + " × ½(" + (p || "0") + "+" + (l || "0") + ")" + (t ? " × " + t : "");
    if (sh === "lingkaran") return sgn + j + " × π×(" + (p || "0") + "/2)²" + (t ? " × " + t : "");
    var dims = [p, l, t].filter(Boolean);
    return sgn + j + (dims.length ? " × " + dims.join(" × ") : "");
  }

  /* ---------- 2. Data RAB & Store Backup Volume ---------- */
  function rabSecs() {
    var r = S.data("rab");
    return Array.isArray(r) ? r : [];
  }

  function flattenRabItems() {
    var out = [];
    rabSecs().forEach(function (sec, si) {
      var subs = Array.isArray(sec.subs) ? sec.subs : [];
      subs.forEach(function (sub, bi) {
        var items = Array.isArray(sub.items) ? sub.items : [];
        items.forEach(function (it, ii) {
          if (!it || !it.wbs) return;
          out.push({
            wbs: String(it.wbs),
            name: String(it.name || it.uraian || ""),
            unit: String(it.unit || it.sat || ""),
            vol: num(it.vol),
            hs: num(it.hs),
            group: String(it.group || ""),
            secNo: String(sec.no || ""),
            secName: String(sec.name || ""),
            subNo: String(sub.no || "-"),
            subName: String(sub.name || ""),
            si: si, bi: bi, ii: ii
          });
        });
      });
    });
    return out;
  }

  function loadStore() {
    var raw = S.data("vol_backup");
    if (raw && typeof raw === "object" && raw.byWbs && typeof raw.byWbs === "object") {
      return S.clone ? S.clone(raw) : JSON.parse(JSON.stringify(raw));
    }
    return { updated: "", byWbs: {} };
  }

  function ensureEntry(bv, wbs) {
    if (!bv.byWbs[wbs] || typeof bv.byWbs[wbs] !== "object") {
      bv.byWbs[wbs] = { sync: true, rows: [] };
    }
    if (!Array.isArray(bv.byWbs[wbs].rows)) bv.byWbs[wbs].rows = [];
    if (bv.byWbs[wbs].sync === undefined) bv.byWbs[wbs].sync = true;
    return bv.byWbs[wbs];
  }

  function recalcRabTree(rab) {
    var grand = 0;
    rab.forEach(function (sec) {
      (sec.subs || []).forEach(function (sub) {
        (sub.items || []).forEach(function (it) {
          it.vol = r4(num(it.vol));
          it.jml = r2(it.vol * num(it.hs));
          if (it.hsRAP != null) it.jmlRAP = r2(it.vol * num(it.hsRAP));
          grand += it.jml;
        });
      });
    });
    rab.forEach(function (sec) {
      (sec.subs || []).forEach(function (sub) {
        (sub.items || []).forEach(function (it) {
          it.bobot = grand > 0 ? r4((it.jml / grand) * 100) : 0;
        });
      });
    });
    return grand;
  }

  /* ---------- 3. Ekspor Excel & Cetak PDF Resmi ---------- */
  function exportExcel(items, bv) {
    var p = S.project() || {};
    var rekap = [["Kode WBS", "Kategori RAB", "Sub Kategori", "Kelompok", "Uraian Pekerjaan", "Satuan", "Jml Baris Backup", "Vol. Tambah (+)", "Vol. Pengurang (-)", "Vol. Bersih Backup", "Vol. di RAB", "Status Sinkron"]];
    var detail = [["Kode WBS", "Uraian Pekerjaan", "Satuan", "No", "Lokasi / Area / Keterangan", "Bentuk / Rumus", "Tanda", "Jumlah", "P / a / D", "L / b", "T / Tebal", "Subtotal Volume", "Catatan / Ref. Gbr"]];

    items.forEach(function (it) {
      var en = bv.byWbs[it.wbs];
      var t = calcEntryTotals(en);
      var synced = t.count > 0 ? (Math.abs(t.net - it.vol) <= 0.001 ? "Tersinkron" : "Berbeda") : "Manual di RAB";
      rekap.push([it.wbs, it.secNo + ". " + it.secName, it.subNo !== "-" ? it.subNo + " " + it.subName : "", it.group, it.name, it.unit, t.count, t.plus, t.minus, t.count ? t.net : it.vol, it.vol, synced]);
      if (en && en.rows && en.rows.length) {
        en.rows.forEach(function (r, idx) {
          detail.push([
            it.wbs, it.name, it.unit, idx + 1, r.lokasi || "",
            (SHAPE_MAP[r.bentuk || "persegi"] || SHAPES[0]).l,
            Number(r.sign) === -1 ? "Pengurang (-)" : "Tambah (+)",
            hasVal(r.jml) ? num(r.jml) : 1,
            hasVal(r.p) ? num(r.p) : "",
            hasVal(r.l) ? num(r.l) : "",
            hasVal(r.t) ? num(r.t) : "",
            calcRowVol(r),
            r.catatan || ""
          ]);
        });
      }
    });

    var fname = "Backup-Volume-" + (p.code || "PROYEK") + "-" + S.today() + ".xlsx";
    if (window.DAXlsx && DAXlsx.download) {
      DAXlsx.download(fname, [
        { name: "Rincian_Backup_Volume", rows: detail },
        { name: "Rekap_Per_WBS", rows: rekap }
      ]);
    } else {
      var csv = "\uFEFF" + detail.map(function (r) {
        return r.map(function (c) { return '"' + String(c == null ? "" : c).replace(/"/g, '""') + '"'; }).join(",");
      }).join("\r\n");
      var a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      a.download = fname.replace(/\.xlsx$/, ".csv");
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    }
  }

  function printBackupPdf(items, bv, onlyWbs) {
    var p = S.project() || {};
    var targetItems = onlyWbs
      ? items.filter(function (it) { return it.wbs === onlyWbs; })
      : items.filter(function (it) { var en = bv.byWbs[it.wbs]; return en && en.rows && en.rows.length; });

    if (!targetItems.length) {
      if (window.DAUI && DAUI.toast) DAUI.toast("Belum ada baris perhitungan Backup Volume untuk dicetak.", "warn");
      return;
    }

    var blocks = targetItems.map(function (it) {
      var en = bv.byWbs[it.wbs] || { rows: [] };
      var tot = calcEntryTotals(en);
      var trs = en.rows.map(function (r, idx) {
        var v = calcRowVol(r);
        return '<tr>' +
          '<td class="ctr">' + (idx + 1) + '</td>' +
          '<td>' + esc(r.lokasi || "—") + '</td>' +
          '<td class="small">' + esc((SHAPE_MAP[r.bentuk || "persegi"] || SHAPES[0]).l) + '</td>' +
          '<td class="ctr">' + (Number(r.sign) === -1 ? "−" : "+") + '</td>' +
          '<td class="num">' + (hasVal(r.jml) ? nf(num(r.jml), num(r.jml) % 1 ? 2 : 0) : "1") + '</td>' +
          '<td class="num">' + (hasVal(r.p) ? nf(num(r.p), 2) : "—") + '</td>' +
          '<td class="num">' + (hasVal(r.l) ? nf(num(r.l), 2) : "—") + '</td>' +
          '<td class="num">' + (hasVal(r.t) ? nf(num(r.t), 2) : "—") + '</td>' +
          '<td class="num"><strong>' + nf(v, 3) + '</strong></td>' +
          '<td class="small">' + esc(r.catatan || "") + '</td>' +
        '</tr>';
      }).join("");
      return '<div class="bv-pdf-blk">' +
        '<h3>' + esc(it.wbs) + ' — ' + esc(it.name) + ' <span style="font-weight:400">(' + esc(it.unit || "ls") + ' · ' + esc(it.secNo + ". " + it.secName) + ')</span></h3>' +
        '<div class="rtable-wrap"><table class="rtable"><thead><tr>' +
          '<th style="width:4%">No</th><th>Lokasi / Area / Uraian</th><th style="width:14%">Rumus</th><th style="width:4%">+/-</th>' +
          '<th style="width:6%" class="num">Jml</th><th style="width:8%" class="num">P / a / D</th><th style="width:8%" class="num">L / b</th><th style="width:8%" class="num">T / Tbl</th>' +
          '<th style="width:11%" class="num">Volume (' + esc(it.unit || "") + ')</th><th style="width:13%">Catatan / Gbr</th>' +
        '</tr></thead><tbody>' + trs + '</tbody>' +
        '<tfoot><tr>' +
          '<td colspan="8" class="num"><strong>TOTAL VOLUME ' + esc(it.wbs) + '</strong>' + (tot.minus > 0 ? ' (Tambah ' + nf(tot.plus, 3) + ' − Pengurang ' + nf(tot.minus, 3) + ')' : '') + '</td>' +
          '<td class="num"><strong>' + nf(tot.net, 3) + '</strong></td><td>' + esc(it.unit || "") + '</td>' +
        '</tr></tfoot></table></div></div>';
    }).join("");

    var oldHost = document.getElementById("bv-print-host");
    if (oldHost) oldHost.remove();
    var host = document.createElement("div");
    host.id = "bv-print-host";
    host.className = "bv-print-host";
    var art = document.createElement("article");
    art.className = "report report--landscape";
    art.setAttribute("data-report-title", onlyWbs ? "BACKUP DATA VOLUME PEKERJAAN — " + onlyWbs : "BACKUP DATA & PEMECAHAN VOLUME PEKERJAAN (QTO)");
    art.setAttribute("data-report-no", "BVOL-" + (p.code || "PRJ") + "-" + S.today().replace(/-/g, "").slice(2));
    art.setAttribute("data-report-date", S.today());
    art.setAttribute("data-report-meta", "ITEM DIPECAH|" + targetItems.length + " pekerjaan;PROYEK|" + (p.name || p.code || ""));
    art.setAttribute("data-report-sign", "Disusun oleh|QS / Estimator;Diperiksa oleh|Team Leader / PM;Disetujui oleh|Head / Klien");
    art.innerHTML =
      '<table class="report__kv"><tr><th>Proyek</th><td>:</td><td>' + esc((p.code ? p.code + " — " : "") + (p.name || "")) + '</td></tr>' +
      '<tr><th>Cakupan</th><td>:</td><td>' + (onlyWbs ? "1 item pekerjaan (" + esc(onlyWbs) + ")" : targetItems.length + " item pekerjaan RAB yang memiliki tabel pemecahan volume") + '</td></tr></table>' +
      blocks;
    host.appendChild(art);
    document.body.appendChild(host);
    if (window.DAReport) {
      DAReport.decorate(host);
      DAReport.print(art);
    } else {
      window.print();
    }
  }

  /* ---------- 4. Antarmuka Utama Backup Volume v2 ---------- */
  function readHashWbs() {
    var h = decodeURIComponent(location.hash || "").replace(/^#/, "");
    if (!h) return "";
    var m = /(?:^|&)wbs=([^&]+)/i.exec(h);
    return m ? m[1] : (h.indexOf("=") < 0 ? h : "");
  }

  function mount(root) {
    var state = {
      selectedWbs: readHashWbs(),
      q: "",
      sec: "all",
      mode: "all",
      rabCollapsed: false,
      showViz: true,
      collapsedSecs: {}
    };

    var localBv = loadStore();
    var dirty = false;
    var saveTimer = null;
    var isLocalMutation = false;
    var guideApi = null;
    var activeHs = 0;

    function setSaveStatus(text, cls) {
      var el = root.querySelector("[data-bv-save-pill]");
      if (!el) return;
      el.textContent = text;
      el.className = "bv-save-pill" + (cls ? " " + cls : "");
    }

    function persistLocal(doSyncRab, showToast) {
      clearTimeout(saveTimer);
      saveTimer = null;
      isLocalMutation = true;
      try {
        localBv.updated = S.now ? S.now() : new Date().toISOString();
        S.setData("vol_backup", S.clone ? S.clone(localBv) : JSON.parse(JSON.stringify(localBv)));
        dirty = false;
        var wbs = state.selectedWbs;
        var en = localBv.byWbs[wbs];
        var didSync = false;
        if (doSyncRab && en && en.rows && en.rows.length) {
          didSync = syncWbsToRabLocal(wbs, showToast);
        }
        setSaveStatus(didSync || (en && en.sync !== false && en.rows && en.rows.length) ? "Tersimpan & tersinkron ke RAB ✓" : "Tersimpan ✓", "is-ok");
      } finally {
        setTimeout(function () { isLocalMutation = false; }, 120);
      }
    }

    function syncWbsToRabLocal(wbs, showToast) {
      var entry = localBv.byWbs[wbs];
      if (!entry || !entry.rows || !entry.rows.length) return false;
      var tot = calcEntryTotals(entry);
      var rab = S.clone ? S.clone(rabSecs()) : JSON.parse(JSON.stringify(rabSecs()));
      var changed = false;
      rab.forEach(function (sec) {
        (sec.subs || []).forEach(function (sub) {
          (sub.items || []).forEach(function (it) {
            if (it && String(it.wbs) === String(wbs)) {
              if (Math.abs(num(it.vol) - tot.net) > 0.00005) {
                it.vol = tot.net;
                changed = true;
              }
            }
          });
        });
      });
      if (changed) {
        recalcRabTree(rab);
        S.setData("rab", rab);
        var rabVolEl = root.querySelector("[data-bv-rab-vol]");
        if (rabVolEl) rabVolEl.textContent = nf(tot.net, 3);
        if (showToast && window.DAUI && DAUI.toast) {
          DAUI.toast("Volume " + wbs + " disinkronkan ke RAB: " + nf(tot.net, 2), "ok");
        }
      }
      return changed;
    }

    function syncAllToRabLocal() {
      isLocalMutation = true;
      var count = 0;
      try {
        var rab = S.clone ? S.clone(rabSecs()) : JSON.parse(JSON.stringify(rabSecs()));
        rab.forEach(function (sec) {
          (sec.subs || []).forEach(function (sub) {
            (sub.items || []).forEach(function (it) {
              if (!it || !it.wbs) return;
              var en = localBv.byWbs[it.wbs];
              if (!en || !en.rows || !en.rows.length || en.sync === false) return;
              var tot = calcEntryTotals(en);
              if (Math.abs(num(it.vol) - tot.net) > 0.00005) {
                it.vol = tot.net;
                count++;
              }
            });
          });
        });
        if (count > 0) {
          recalcRabTree(rab);
          S.setData("rab", rab);
        }
      } finally {
        setTimeout(function () { isLocalMutation = false; }, 120);
      }
      return count;
    }

    function scheduleDebouncedSave(wbs) {
      dirty = true;
      setSaveStatus("Menyimpan otomatis…", "is-dirty");
      clearTimeout(saveTimer);
      saveTimer = setTimeout(function () {
        var en = localBv.byWbs[wbs];
        persistLocal(!!(en && en.sync !== false), false);
      }, 1100);
    }

    function updateLiveSummary(wbs) {
      var en = localBv.byWbs[wbs];
      var tot = calcEntryTotals(en);
      var netEl = root.querySelector("[data-bv-net]");
      var plusEl = root.querySelector("[data-bv-plus]");
      var minusEl = root.querySelector("[data-bv-minus]");
      var valEl = root.querySelector("[data-bv-rab-rp]");
      if (netEl) netEl.textContent = nf(tot.net, 3);
      if (plusEl) plusEl.textContent = nf(tot.plus, 3);
      if (minusEl) minusEl.textContent = nf(tot.minus, 3);
      if (valEl) valEl.textContent = F.rp(r2(tot.net * activeHs));
      var itemInList = root.querySelector('[data-bv-pick="' + (window.CSS && CSS.escape ? CSS.escape(wbs) : wbs) + '"] [data-bv-item-vol]');
      if (itemInList) itemInList.textContent = nf(tot.net, 2);
      var syncBadge = root.querySelector("[data-bv-sync-badge]");
      if (syncBadge && en && en.sync !== false) {
        syncBadge.className = "badge badge--ok";
        syncBadge.textContent = "✓ Auto-sinkron RAB";
      }
    }

    function mountGuide(activeItem) {
      var host = root.querySelector("[data-bv-viz-host]");
      if (!host || !window.DADetailGuide) return;
      guideApi = window.DADetailGuide.mount(host, {
        mode: "bv",
        itemName: activeItem.name,
        itemUnit: activeItem.unit,
        onInsertRows: function (rows, tpl) {
          if (!canEdit()) return;
          var en = ensureEntry(localBv, state.selectedWbs);
          (rows || []).forEach(function (r) {
            en.rows.push(Object.assign({ id: uid(), lokasi: "", bentuk: "persegi", sign: 1, jml: 1, p: "", l: "", t: "", catatan: "" }, r));
          });
          persistLocal(en.sync !== false, false);
          renderWorkspaceOnly();
          if (window.DAUI && DAUI.toast) DAUI.toast((rows || []).length + " baris dari panduan " + tpl.name + " ditambahkan.", "ok");
        }
      });
    }

    function buildTableRowsHtml(entry, activeItem, ro) {
      if (!entry.rows.length) {
        return '<tr><td colspan="' + (ro ? 10 : 11) + '" class="muted" style="text-align:center;padding:30px 16px">' +
          'Belum ada tabel pemecahan volume untuk <strong>' + esc(activeItem.wbs + " — " + activeItem.name) + '</strong>.<br>' +
          '<span class="small">Volume RAB saat ini: <strong>' + nf(activeItem.vol, 2) + ' ' + esc(activeItem.unit || "") + '</strong>. Gunakan <strong>Panduan Visual di kiri</strong> atau klik <strong>+ Tambah Baris</strong> di atas.</span>' +
        '</td></tr>';
      }
      return entry.rows.map(function (r, idx) {
        var rv = calcRowVol(r);
        var isNeg = Number(r.sign) === -1;
        var sh = r.bentuk || "persegi";
        var shapeOpts = SHAPES.map(function (s) {
          return '<option value="' + s.v + '"' + (s.v === sh ? " selected" : "") + '>' + esc(s.l) + '</option>';
        }).join("");
        return '<tr data-bv-row="' + idx + '"' + (isNeg ? ' class="bv-row--neg"' : "") + '>' +
          '<td class="ctr muted small">' + (idx + 1) + '</td>' +
          '<td><input type="text" class="bv-in" data-bf="lokasi" value="' + esc(r.lokasi || "") + '" placeholder="Mis. Lt.1 R.Tamu / As A-B"' + (ro ? " disabled" : "") + '></td>' +
          '<td><select class="bv-in" data-bf="bentuk"' + (ro ? " disabled" : "") + '>' + shapeOpts + '</select></td>' +
          '<td class="ctr"><button type="button" class="bv-sign' + (isNeg ? " is-neg" : "") + '" data-bv-act="toggle-sign" title="Klik untuk ganti Tambah (+) / Pengurang (−)"' + (ro ? " disabled" : "") + '>' + (isNeg ? "−" : "+") + '</button></td>' +
          '<td><input type="number" step="any" min="0" class="bv-in bv-num" data-bf="jml" value="' + esc(r.jml != null ? r.jml : 1) + '" placeholder="1"' + (ro ? " disabled" : "") + '></td>' +
          '<td><input type="number" step="any" min="0" class="bv-in bv-num" data-bf="p" value="' + esc(r.p != null ? r.p : "") + '" placeholder="' + (sh === "lingkaran" ? "Dia." : sh === "trapesium" ? "Atas a" : sh === "manual" ? "Nilai" : "P") + '"' + (ro ? " disabled" : "") + '></td>' +
          '<td><input type="number" step="any" min="0" class="bv-in bv-num" data-bf="l" value="' + esc(r.l != null ? r.l : "") + '" placeholder="' + (sh === "trapesium" ? "Bawah b" : "L") + '"' + (ro || sh === "lingkaran" || sh === "manual" ? " disabled" : "") + '></td>' +
          '<td><input type="number" step="any" min="0" class="bv-in bv-num" data-bf="t" value="' + esc(r.t != null ? r.t : "") + '" placeholder="T / Tbl"' + (ro || sh === "manual" ? " disabled" : "") + '></td>' +
          '<td class="num bv-sub"><strong data-bv-row-vol>' + nf(rv, 3) + '</strong><div class="bv-sub__fm" data-bv-row-fm>' + esc(rowFormulaText(r)) + '</div></td>' +
          '<td><input type="text" class="bv-in" data-bf="catatan" value="' + esc(r.catatan || "") + '" placeholder="Ref. Gbr / Ket."' + (ro ? " disabled" : "") + '></td>' +
          (ro ? "" : '<td class="ctr bv-row-ops"><button type="button" class="dc-x" data-bv-act="dup-row" title="Duplikat baris">❐</button><button type="button" class="dc-x" data-bv-act="del-row" title="Hapus baris">×</button></td>') +
        '</tr>';
      }).join("");
    }

    function renderWorkspaceOnly() {
      var items = flattenRabItems();
      var activeItem = items.filter(function (x) { return x.wbs === state.selectedWbs; })[0];
      if (!activeItem) { render(); return; }
      activeHs = activeItem.hs;
      var ro = !canEdit();
      var entry = ensureEntry(localBv, activeItem.wbs);
      var tbody = root.querySelector("[data-bv-tbody]");
      if (tbody) tbody.innerHTML = buildTableRowsHtml(entry, activeItem, ro);
      updateLiveSummary(activeItem.wbs);
    }

    function render() {
      var items = flattenRabItems();
      var secs = rabSecs();
      var ro = !canEdit();

      if (!items.length) {
        root.innerHTML =
          '<div class="panel" style="text-align:center;padding:36px 20px">' +
            '<h2 style="margin:0 0 8px">Belum Ada Item Pekerjaan di RAB</h2>' +
            '<p class="muted" style="max-width:520px;margin:0 auto 16px">Alur Backup Volume dimulai dari daftar pekerjaan di RAB. Tambahkan jenis pekerjaan di RAB terlebih dahulu, lalu pecah perhitungan volumenya di sini.</p>' +
            '<a class="btn btn--primary" href="../rab/">Buka Halaman RAB →</a>' +
          '</div>';
        return;
      }

      var activeIdx = -1;
      for (var i = 0; i < items.length; i++) {
        if (items[i].wbs === state.selectedWbs) { activeIdx = i; break; }
      }
      if (activeIdx < 0) { activeIdx = 0; state.selectedWbs = items[0].wbs; }
      var activeItem = items[activeIdx];
      activeHs = activeItem.hs;

      var nBacked = 0, nTotalRows = 0, nDiff = 0;
      items.forEach(function (it) {
        var en = localBv.byWbs[it.wbs];
        if (en && en.rows && en.rows.length) {
          nBacked++;
          nTotalRows += en.rows.length;
          var t = calcEntryTotals(en);
          if (Math.abs(t.net - it.vol) > 0.001) nDiff++;
        }
      });

      var filtered = items.filter(function (it) {
        if (state.sec !== "all" && it.secNo !== state.sec) return false;
        var en = localBv.byWbs[it.wbs];
        var hasRows = !!(en && en.rows && en.rows.length);
        if (state.mode === "has" && !hasRows) return false;
        if (state.mode === "empty" && hasRows) return false;
        if (state.q) {
          var q = state.q.toLowerCase();
          var hay = (it.wbs + " " + it.name + " " + it.group + " " + it.secName + " " + it.subName).toLowerCase();
          if (hay.indexOf(q) < 0) return false;
        }
        return true;
      });

      // Kelompokkan daftar RAB per Kategori (bisa di-hide/collapse)
      var grouped = [], gMap = {};
      filtered.forEach(function (it) {
        var k = it.secNo + "|" + it.secName;
        if (!gMap[k]) {
          gMap[k] = { key: k, no: it.secNo, name: it.secName, items: [] };
          grouped.push(gMap[k]);
        }
        gMap[k].items.push(it);
      });

      var allCollapsed = grouped.length > 0 && grouped.every(function (g) { return !!state.collapsedSecs[g.key]; });

      var rabListHtml = grouped.length ? grouped.map(function (g) {
        var isCol = !!state.collapsedSecs[g.key];
        // Kelompokkan 4 tingkat: Kategori -> Sub Kategori -> Kelompok -> Pekerjaan
        var subOrder = [], subMap = {};
        g.items.forEach(function (it) {
          var sk = (it.subNo || "-") + "|" + (it.subName || "");
          if (!subMap[sk]) { subMap[sk] = { no: it.subNo, name: it.subName, grps: [], gMap: {} }; subOrder.push(subMap[sk]); }
          var gk = String(it.group || "").trim();
          if (!subMap[sk].gMap[gk]) { subMap[sk].gMap[gk] = { name: gk, items: [] }; subMap[sk].grps.push(subMap[sk].gMap[gk]); }
          subMap[sk].gMap[gk].items.push(it);
        });
        var bodyInner = subOrder.map(function (sb) {
          var sh = (sb.no && sb.no !== "-") ? '<div class="bv-sub-hdr">' + esc(sb.no + ". " + (sb.name || "")) + '</div>' : '';
          var gh = sb.grps.map(function (gr) {
            var gTitle = gr.name ? '<div class="bv-grp-hdr">▸ ' + esc(gr.name) + '</div>' : '';
            var cards = gr.items.map(function (it) {
              var en = localBv.byWbs[it.wbs];
              var cnt = (en && en.rows) ? en.rows.length : 0;
              var tot = calcEntryTotals(en);
              var isDiff = cnt > 0 && Math.abs(tot.net - it.vol) > 0.001;
              var isSel = it.wbs === activeItem.wbs;
              return '<button type="button" class="bv-item' + (isSel ? " is-active" : "") + '" data-bv-pick="' + esc(it.wbs) + '">' +
                '<div class="bv-item__top">' +
                  '<span class="bv-item__wbs">' + esc(it.wbs) + '</span>' +
                  (cnt
                    ? '<span class="badge ' + (isDiff ? "badge--warn" : "badge--ok") + '" style="font-size:10px">' + cnt + ' baris</span>'
                    : '<span class="bv-item__man">Manual</span>') +
                '</div>' +
                '<div class="bv-item__nm">' + esc(it.name) + '</div>' +
                '<div class="bv-item__meta">' +
                  '<span>' + esc(it.group || (it.subNo !== "-" ? it.subNo + " " + it.subName : it.secNo)) + '</span>' +
                  '<strong><span data-bv-item-vol>' + nf(it.vol, 2) + '</span> ' + esc(it.unit || "") + '</strong>' +
                '</div>' +
              '</button>';
            }).join("");
            return gTitle + '<div class="bv-rab-grid">' + cards + '</div>';
          }).join("");
          return sh + gh;
        }).join("");
        return '<div class="bv-cat-blk">' +
          '<button type="button" class="bv-cat-hdr" data-bv-cat="' + esc(g.key) + '">' +
            '<span>' + (isCol ? "▸ " : "▾ ") + esc(g.no + ". " + g.name) + '</span>' +
            '<span class="bv-cat-hdr__cnt">' + g.items.length + ' pekerjaan</span>' +
          '</button>' +
          '<div class="bv-cat-body' + (isCol ? " is-collapsed" : "") + '">' + bodyInner + '</div>' +
        '</div>';
      }).join("") : '<p class="muted small" style="padding:18px;text-align:center">Tidak ada pekerjaan RAB yang cocok dengan filter.</p>';

      var entry = ensureEntry(localBv, activeItem.wbs);
      var tot = calcEntryTotals(entry);
      var isDiffNow = entry.rows.length > 0 && Math.abs(tot.net - activeItem.vol) > 0.001;
      var syncStatusHtml = !entry.rows.length
        ? '<span class="badge badge--neutral">Belum dipecah (manual RAB)</span>'
        : isDiffNow
          ? '<span class="badge badge--warn" data-bv-sync-badge>Belum tersinkron ke RAB</span>'
          : '<span class="badge badge--ok" data-bv-sync-badge>✓ Auto-sinkron RAB</span>';

      var secOpts = '<option value="all">Semua Kategori RAB</option>' + secs.map(function (s) {
        return '<option value="' + esc(s.no) + '"' + (state.sec === s.no ? " selected" : "") + '>' + esc(s.no + ". " + s.name) + '</option>';
      }).join("");

      root.innerHTML =
        '<div class="bv-top">' +
          '<div class="bv-kpis">' +
            '<div class="bv-kpi"><span class="bv-kpi__lbl">Total Item RAB</span><strong class="bv-kpi__val">' + items.length + '</strong><span class="bv-kpi__sub">Sumber pekerjaan dari RAB</span></div>' +
            '<div class="bv-kpi"><span class="bv-kpi__lbl">Sudah Dipecah (Backup)</span><strong class="bv-kpi__val">' + nBacked + ' / ' + items.length + '</strong><span class="bv-kpi__sub">' + nTotalRows + ' baris perhitungan dimensi</span></div>' +
            '<div class="bv-kpi' + (nDiff ? " bv-kpi--warn" : "") + '"><span class="bv-kpi__lbl">Status Sinkron RAB</span><strong class="bv-kpi__val">' + (nDiff ? nDiff + " perlu sinkron" : "Tersinkron ✓") + '</strong><span class="bv-kpi__sub">Update RAB, RAP, Kurva S &amp; Material</span></div>' +
          '</div>' +
          '<div class="bv-top__acts">' +
            '<a class="btn btn--sm btn--ghost" href="../rab/">← Kembali ke RAB</a>' +
            (!ro ? '<button type="button" class="btn btn--sm" data-bv-act="sync-all"' + (nBacked ? "" : " disabled") + '>Sinkron Semua ke RAB</button>' : "") +
            '<button type="button" class="btn btn--sm btn--ghost" data-bv-act="export-xlsx">Ekspor Excel</button>' +
            '<button type="button" class="btn btn--sm btn--primary" data-bv-act="print-all"' + (nBacked ? "" : " disabled") + '>Cetak / PDF Semua</button>' +
          '</div>' +
        '</div>' +

        /* ===== TOP: DAFTAR PEKERJAAN RAB ===== */
        '<section class="bv-picker" aria-label="Daftar pekerjaan RAB">' +
          '<div class="bv-picker__bar">' +
            '<div class="bv-picker__title">' +
              '<strong>1. Daftar Pekerjaan RAB</strong>' +
              '<span class="badge badge--neutral">Aktif: ' + esc(activeItem.wbs) + ' (' + (activeIdx + 1) + '/' + items.length + ')</span>' +
            '</div>' +
            '<div class="btn-row">' +
              '<button type="button" class="btn btn--sm btn--ghost" data-bv-act="prev-item"' + (activeIdx <= 0 ? " disabled" : "") + '>‹ Sebelumnya</button>' +
              '<button type="button" class="btn btn--sm btn--ghost" data-bv-act="next-item"' + (activeIdx >= items.length - 1 ? " disabled" : "") + '>Berikutnya ›</button>' +
              (!state.rabCollapsed ? '<button type="button" class="btn btn--sm btn--ghost" data-bv-act="toggle-all-cats">' + (allCollapsed ? "Buka Semua Kategori" : "Tutup Semua Kategori") + '</button>' : "") +
              '<button type="button" class="btn btn--sm" data-bv-act="toggle-rab">' + (state.rabCollapsed ? "▾ Tampilkan Daftar RAB" : "▴ Ciutkan Daftar RAB") + '</button>' +
            '</div>' +
          '</div>' +
          (state.rabCollapsed ? "" :
            '<div class="bv-picker__filters">' +
              '<input type="search" class="bv-in bv-in-q" data-bv-flt="q" placeholder="Cari WBS, kategori, atau uraian pekerjaan…" value="' + esc(state.q) + '">' +
              '<select class="bv-in" data-bv-flt="sec">' + secOpts + '</select>' +
              '<div class="bv-seg">' +
                '<button type="button" class="bv-seg__btn' + (state.mode === "all" ? " is-on" : "") + '" data-bv-mode="all">Semua (' + items.length + ')</button>' +
                '<button type="button" class="bv-seg__btn' + (state.mode === "has" ? " is-on" : "") + '" data-bv-mode="has">Ada Backup (' + nBacked + ')</button>' +
                '<button type="button" class="bv-seg__btn' + (state.mode === "empty" ? " is-on" : "") + '" data-bv-mode="empty">Manual</button>' +
              '</div>' +
            '</div>' +
            '<div class="bv-rab-scroll">' + rabListHtml + '</div>'
          ) +
        '</section>' +

        /* ===== BOTTOM: WORKSPACE FULL-WIDTH (KIRI VISUAL + KANAN TABEL LEGA) ===== */
        '<div class="bv-workspace' + (state.showViz ? "" : " is-no-viz") + '">' +
          '<aside class="bv-viz" aria-label="Visualisasi item dan koefisien volume">' +
            '<div data-bv-viz-host></div>' +
          '</aside>' +

          '<section class="bv-main" aria-label="Tabel pemecahan volume">' +
            '<div class="bv-head">' +
              '<div>' +
                '<div class="bv-head__crumb">' + esc(activeItem.secNo + ". " + activeItem.secName) + (activeItem.subNo !== "-" ? " › " + esc(activeItem.subNo + " " + activeItem.subName) : "") + (activeItem.group ? " › " + esc(activeItem.group) : "") + '</div>' +
                '<h2 class="bv-head__title"><span class="bv-wbs-pill">' + esc(activeItem.wbs) + '</span> ' + esc(activeItem.name) + '</h2>' +
                '<div class="bv-head__meta">' +
                  '<span>Satuan: <strong>' + esc(activeItem.unit || "—") + '</strong></span>' +
                  '<span>HS RAB: <strong>' + F.rp(activeItem.hs) + '</strong></span>' +
                  '<span>Volume RAB: <strong data-bv-rab-vol>' + nf(activeItem.vol, 3) + '</strong> ' + esc(activeItem.unit || "") + '</span>' +
                  syncStatusHtml +
                '</div>' +
              '</div>' +
              '<div class="bv-head__acts">' +
                '<button type="button" class="btn btn--sm btn--ghost" data-bv-act="toggle-viz">' + (state.showViz ? "Sembunyikan Visual" : "📐 Tampilkan Visual") + '</button>' +
                '<button type="button" class="btn btn--sm btn--ghost" data-bv-act="print-one"' + (entry.rows.length ? "" : " disabled") + '>PDF Item Ini</button>' +
                (!ro ? '<button type="button" class="btn btn--sm btn--primary" data-bv-act="save-now">Simpan &amp; Sinkron RAB</button>' : "") +
              '</div>' +
            '</div>' +

            '<div class="bv-toolbar">' +
              '<div class="btn-row">' +
                (!ro ? '<button type="button" class="btn btn--sm btn--primary" data-bv-act="add-row">+ Tambah Baris</button>' : "") +
                (!ro ? '<button type="button" class="btn btn--sm" data-bv-act="add-neg">+ Pengurang (−)</button>' : "") +
                (!ro && entry.rows.length ? '<button type="button" class="btn btn--sm btn--ghost" data-bv-act="clear-item">Kosongkan</button>' : "") +
                '<span class="bv-save-pill' + (dirty ? " is-dirty" : " is-ok") + '" data-bv-save-pill>' + (dirty ? "Belum tersimpan…" : "Tersimpan ✓") + '</span>' +
              '</div>' +
              (!ro ? '<label class="bv-auto-chk"><input type="checkbox" data-bv-auto' + (entry.sync !== false ? " checked" : "") + '> Auto-sinkron saat selesai ketik</label>' : "") +
            '</div>' +

            '<div class="bv-tbl-wrap">' +
              '<table class="bv-table" data-no-tnav="1">' +
                '<thead><tr>' +
                  '<th style="width:36px" class="ctr">No</th>' +
                  '<th style="min-width:210px">Lokasi / Area / Keterangan</th>' +
                  '<th style="min-width:155px">Rumus / Bentuk</th>' +
                  '<th style="width:46px" class="ctr">+/−</th>' +
                  '<th style="width:76px" class="num">Jml</th>' +
                  '<th style="width:92px" class="num">P / a / D</th>' +
                  '<th style="width:92px" class="num">L / b</th>' +
                  '<th style="width:92px" class="num">T / Tebal</th>' +
                  '<th style="width:124px" class="num">Volume (' + esc(activeItem.unit || "") + ')</th>' +
                  '<th style="min-width:140px">Catatan / Gbr</th>' +
                  (ro ? "" : '<th style="width:66px" class="ctr">Aksi</th>') +
                '</tr></thead>' +
                '<tbody data-bv-tbody>' + buildTableRowsHtml(entry, activeItem, ro) + '</tbody>' +
                '<tfoot>' +
                  '<tr>' +
                    '<td colspan="8" class="num">' +
                      '<span class="muted small">Tambah (+): <strong data-bv-plus>' + nf(tot.plus, 3) + '</strong> · Pengurang (−): <strong data-bv-minus>' + nf(tot.minus, 3) + '</strong> &nbsp;|&nbsp;</span>' +
                      '<strong>TOTAL VOLUME BERSIH</strong>' +
                    '</td>' +
                    '<td class="num bv-net-cell"><strong data-bv-net>' + nf(tot.net, 3) + '</strong> ' + esc(activeItem.unit || "") + '</td>' +
                    '<td colspan="' + (ro ? 1 : 2) + '" class="small muted">Nilai RAB: <strong data-bv-rab-rp>' + F.rp(r2(tot.net * activeItem.hs)) + '</strong></td>' +
                  '</tr>' +
                '</tfoot>' +
              '</table>' +
            '</div>' +

            '<p class="muted small" style="margin:10px 0 0">Tip: Ketik langsung tanpa khawatir kursor terpotong — penyimpanan berjalan otomatis setelah selesai mengetik atau saat menekan <strong>Simpan &amp; Sinkron RAB</strong>. Gunakan <strong>Panduan Visual di kiri</strong> untuk mengecek bentuk &amp; koefisien lalu masukkan langsung ke tabel.</p>' +
          '</section>' +
        '</div>';

      mountGuide(activeItem);
    }

    // Delegated Click Events
    root.addEventListener("click", function (e) {
      var catBtn = e.target.closest("[data-bv-cat]");
      if (catBtn) {
        var ck = catBtn.getAttribute("data-bv-cat");
        state.collapsedSecs[ck] = !state.collapsedSecs[ck];
        render();
        return;
      }
      var pick = e.target.closest("[data-bv-pick]");
      if (pick) {
        if (dirty) persistLocal(true, false);
        state.selectedWbs = pick.getAttribute("data-bv-pick");
        try { history.replaceState(null, "", "#wbs=" + encodeURIComponent(state.selectedWbs)); } catch (err) {}
        render();
        return;
      }
      var modeBtn = e.target.closest("[data-bv-mode]");
      if (modeBtn) {
        state.mode = modeBtn.getAttribute("data-bv-mode");
        render();
        return;
      }
      var actBtn = e.target.closest("[data-bv-act]");
      if (!actBtn) return;
      var act = actBtn.getAttribute("data-bv-act");
      var wbs = state.selectedWbs;
      var entry = ensureEntry(localBv, wbs);

      if (act === "toggle-rab") { state.rabCollapsed = !state.rabCollapsed; render(); return; }
      if (act === "toggle-viz") { state.showViz = !state.showViz; render(); return; }
      if (act === "toggle-all-cats") {
        var secsAll = rabSecs();
        var keys = secsAll.map(function (s) { return s.no + "|" + s.name; });
        var anyOpen = keys.some(function (k) { return !state.collapsedSecs[k]; });
        keys.forEach(function (k) { state.collapsedSecs[k] = anyOpen; });
        render();
        return;
      }
      if (act === "prev-item" || act === "next-item") {
        if (dirty) persistLocal(true, false);
        var items = flattenRabItems();
        var idx = -1;
        for (var i = 0; i < items.length; i++) if (items[i].wbs === wbs) { idx = i; break; }
        var next = act === "prev-item" ? idx - 1 : idx + 1;
        if (items[next]) {
          state.selectedWbs = items[next].wbs;
          try { history.replaceState(null, "", "#wbs=" + encodeURIComponent(state.selectedWbs)); } catch (err) {}
          render();
        }
        return;
      }
      if (act === "add-row" || act === "add-neg") {
        entry.rows.push({
          id: uid(),
          lokasi: act === "add-neg" ? "Pengurang bukaan (Pintu / Jendela)" : "",
          bentuk: "persegi",
          sign: act === "add-neg" ? -1 : 1,
          jml: 1, p: "", l: "", t: "", catatan: ""
        });
        persistLocal(false, false);
        renderWorkspaceOnly();
        var lastIn = root.querySelector('.bv-table tbody tr:last-child input[data-bf="lokasi"]');
        if (lastIn) try { lastIn.focus(); } catch (err) {}
        return;
      }
      if (act === "toggle-sign") {
        var tr = actBtn.closest("tr[data-bv-row]");
        if (!tr) return;
        var idxS = +tr.getAttribute("data-bv-row");
        if (!entry.rows[idxS]) return;
        entry.rows[idxS].sign = Number(entry.rows[idxS].sign) === -1 ? 1 : -1;
        persistLocal(entry.sync !== false, false);
        renderWorkspaceOnly();
        return;
      }
      if (act === "dup-row") {
        var trD = actBtn.closest("tr[data-bv-row]");
        if (!trD) return;
        var idxD = +trD.getAttribute("data-bv-row");
        if (!entry.rows[idxD]) return;
        var copy = Object.assign({}, entry.rows[idxD], { id: uid() });
        entry.rows.splice(idxD + 1, 0, copy);
        persistLocal(entry.sync !== false, false);
        renderWorkspaceOnly();
        return;
      }
      if (act === "del-row") {
        var trR = actBtn.closest("tr[data-bv-row]");
        if (!trR) return;
        var idxR = +trR.getAttribute("data-bv-row");
        entry.rows.splice(idxR, 1);
        persistLocal(entry.sync !== false && entry.rows.length > 0, false);
        renderWorkspaceOnly();
        return;
      }
      if (act === "clear-item") {
        entry.rows = [];
        persistLocal(false, false);
        renderWorkspaceOnly();
        if (window.DAUI && DAUI.toast) DAUI.toast("Baris perhitungan untuk " + wbs + " dikosongkan. Volume di RAB tidak dihapus.", "info");
        return;
      }
      if (act === "save-now") {
        persistLocal(true, true);
        render();
        return;
      }
      if (act === "sync-all") {
        if (dirty) persistLocal(false, false);
        var n = syncAllToRabLocal();
        if (window.DAUI && DAUI.toast) DAUI.toast(n ? (n + " item RAB diperbarui dari Backup Volume.") : "Semua item RAB sudah tersinkron dengan Backup Volume.", "ok");
        render();
        return;
      }
      if (act === "export-xlsx") {
        if (dirty) persistLocal(false, false);
        exportExcel(flattenRabItems(), localBv);
        return;
      }
      if (act === "print-all") {
        if (dirty) persistLocal(false, false);
        printBackupPdf(flattenRabItems(), localBv, null);
        return;
      }
      if (act === "print-one") {
        if (dirty) persistLocal(false, false);
        printBackupPdf(flattenRabItems(), localBv, wbs);
        return;
      }
    });

    // Live input — ZERO re-render, instant math, smooth typing
    var qTimer = null;
    root.addEventListener("input", function (e) {
      var t = e.target;
      if (t.getAttribute("data-bv-flt") === "q") {
        state.q = t.value;
        var pos = t.selectionStart;
        clearTimeout(qTimer);
        qTimer = setTimeout(function () {
          render();
          var qIn = root.querySelector('[data-bv-flt="q"]');
          if (qIn) { qIn.focus(); try { qIn.setSelectionRange(pos, pos); } catch (err) {} }
        }, 180);
        return;
      }
      var bf = t.getAttribute("data-bf");
      if (!bf) return;
      var tr = t.closest("tr[data-bv-row]");
      if (!tr) return;
      var idx = +tr.getAttribute("data-bv-row");
      var entry = ensureEntry(localBv, state.selectedWbs);
      var row = entry.rows[idx];
      if (!row) return;
      row[bf] = t.value;

      var v = calcRowVol(row);
      var rvEl = tr.querySelector("[data-bv-row-vol]");
      var fmEl = tr.querySelector("[data-bv-row-fm]");
      if (rvEl) rvEl.textContent = nf(v, 3);
      if (fmEl) fmEl.textContent = rowFormulaText(row);
      updateLiveSummary(state.selectedWbs);
      if (guideApi && guideApi.previewGeometryRow) guideApi.previewGeometryRow(row);
      scheduleDebouncedSave(state.selectedWbs);
    });

    root.addEventListener("focusin", function (e) {
      var tr = e.target.closest && e.target.closest("tr[data-bv-row]");
      if (!tr || !guideApi || !guideApi.previewGeometryRow) return;
      var idx = +tr.getAttribute("data-bv-row");
      var en = localBv.byWbs[state.selectedWbs];
      if (en && en.rows && en.rows[idx]) guideApi.previewGeometryRow(en.rows[idx]);
    });

    root.addEventListener("change", function (e) {
      var t = e.target;
      if (t.getAttribute("data-bv-flt") === "sec") {
        state.sec = t.value;
        render();
        return;
      }
      if (t.hasAttribute("data-bv-auto")) {
        var entry = ensureEntry(localBv, state.selectedWbs);
        entry.sync = !!t.checked;
        persistLocal(entry.sync && entry.rows.length > 0, false);
        return;
      }
      if (t.getAttribute("data-bf") === "bentuk") {
        var tr = t.closest("tr[data-bv-row]");
        if (!tr) return;
        var idx = +tr.getAttribute("data-bv-row");
        var en2 = ensureEntry(localBv, state.selectedWbs);
        if (en2.rows[idx]) {
          en2.rows[idx].bentuk = t.value;
          persistLocal(en2.sync !== false, false);
          renderWorkspaceOnly();
        }
      }
    });

    window.addEventListener("beforeunload", function () { if (dirty) persistLocal(true, false); });
    window.addEventListener("da:before-project-switch", function () { if (dirty) persistLocal(true, false); });

    window.addEventListener("hashchange", function () {
      var hw = readHashWbs();
      if (hw && hw !== state.selectedWbs) {
        if (dirty) persistLocal(true, false);
        state.selectedWbs = hw;
        render();
      }
    });

    S.on("project", function () {
      localBv = loadStore();
      dirty = false;
      render();
    });
    // PENTING: Jangan re-render paksa saat S.on("sync") atau S.on("data") jika pengguna sedang mengetik!
    S.on("data", function (ev) {
      if (isLocalMutation || dirty) return;
      if (root.contains(document.activeElement) && (document.activeElement.tagName === "INPUT" || document.activeElement.tagName === "SELECT" || document.activeElement.tagName === "TEXTAREA")) return;
      if (ev && (ev.key === "rab" || ev.key === "vol_backup")) {
        localBv = loadStore();
        render();
      }
    });

    render();
  }

  /* ---------- 5. Pop-up Pecah Volume langsung dari halaman RAB ---------- */
  function openPopup(item, onApplied) {
    if (!item || !item.wbs || !window.DAUI || !DAUI.modal) return;
    var bv = loadStore();
    var entry = ensureEntry(bv, item.wbs);
    var ro = !canEdit();
    var wbs = String(item.wbs);
    var fullHref = "../volume/#wbs=" + encodeURIComponent(wbs);

    DAUI.modal({
      title: "Pecah Volume (Backup) — " + wbs,
      xl: true,
      dismiss: null,
      body:
        '<div class="bv-pop-head">' +
          '<div><strong>' + esc(item.name || "") + '</strong> <span class="muted small">(' + esc(item.unit || "—") + ' · Vol RAB saat ini: ' + nf(item.vol, 3) + ')</span></div>' +
          '<div class="btn-row">' +
            '<button type="button" class="btn btn--sm btn--ghost" data-bvp-act="toggle-viz">Sembunyikan Visual</button>' +
            '<a class="btn btn--sm btn--ghost" href="' + fullHref + '">Buka Panel Pecah Volume Penuh ↗</a>' +
          '</div>' +
        '</div>' +
        '<div class="bv-pop-grid" data-bvp-grid>' +
          '<div class="bv-pop-viz" data-bvp-viz></div>' +
          '<div class="bv-pop-main">' +
            '<div class="btn-row" style="margin-bottom:8px">' +
              (!ro ? '<button type="button" class="btn btn--sm btn--primary" data-bvp-act="add">+ Tambah Baris</button>' : '') +
              (!ro ? '<button type="button" class="btn btn--sm" data-bvp-act="neg">+ Pengurang (−)</button>' : '') +
              '<span class="muted small" style="margin-left:auto">Total Bersih: <strong data-bvp-net style="font-size:14px;color:#111">' + nf(calcEntryTotals(entry).net, 3) + '</strong> ' + esc(item.unit || "") + '</span>' +
            '</div>' +
            '<div class="bv-tbl-wrap" style="max-height:52vh;overflow:auto">' +
              '<table class="bv-table" data-no-tnav="1"><thead><tr>' +
                '<th style="width:28px" class="ctr">#</th>' +
                '<th style="min-width:140px">Lokasi / Ket.</th>' +
                '<th style="min-width:120px">Rumus</th>' +
                '<th style="width:38px" class="ctr">+/−</th>' +
                '<th style="width:60px" class="num">Jml</th>' +
                '<th style="width:72px" class="num">P/a/D</th>' +
                '<th style="width:72px" class="num">L/b</th>' +
                '<th style="width:72px" class="num">T</th>' +
                '<th style="width:94px" class="num">Vol</th>' +
                (ro ? '' : '<th style="width:46px" class="ctr"></th>') +
              '</tr></thead><tbody data-bvp-tb></tbody></table>' +
            '</div>' +
          '</div>' +
        '</div>',
      onOpen: function (w) {
        var tb = w.querySelector("[data-bvp-tb]");
        var netEl = w.querySelector("[data-bvp-net]");
        var vizHost = w.querySelector("[data-bvp-viz]");
        var guide = null;

        function refreshNet() {
          var t = calcEntryTotals(entry);
          if (netEl) netEl.textContent = nf(t.net, 3);
        }
        function drawRows() {
          if (!entry.rows.length) {
            tb.innerHTML = '<tr><td colspan="' + (ro ? 9 : 10) + '" class="muted small" style="text-align:center;padding:20px">Belum ada baris pemecahan. Gunakan <strong>Panduan Visual di kiri</strong> atau klik <strong>+ Tambah Baris</strong>.</td></tr>';
            refreshNet();
            return;
          }
          tb.innerHTML = entry.rows.map(function (r, idx) {
            var isNeg = Number(r.sign) === -1, sh = r.bentuk || "persegi";
            var opts = SHAPES.map(function (s) { return '<option value="' + s.v + '"' + (s.v === sh ? " selected" : "") + '>' + esc(s.l) + '</option>'; }).join("");
            return '<tr data-bvp-r="' + idx + '"' + (isNeg ? ' class="bv-row--neg"' : "") + '>' +
              '<td class="ctr muted small">' + (idx + 1) + '</td>' +
              '<td><input type="text" class="bv-in" data-pf="lokasi" value="' + esc(r.lokasi || "") + '" placeholder="Lokasi…"' + (ro ? " disabled" : "") + '></td>' +
              '<td><select class="bv-in" data-pf="bentuk"' + (ro ? " disabled" : "") + '>' + opts + '</select></td>' +
              '<td class="ctr"><button type="button" class="bv-sign' + (isNeg ? " is-neg" : "") + '" data-bvp-act="sign"' + (ro ? " disabled" : "") + '>' + (isNeg ? "−" : "+") + '</button></td>' +
              '<td><input type="number" step="any" min="0" class="bv-in bv-num" data-pf="jml" value="' + esc(r.jml != null ? r.jml : 1) + '"' + (ro ? " disabled" : "") + '></td>' +
              '<td><input type="number" step="any" min="0" class="bv-in bv-num" data-pf="p" value="' + esc(r.p != null ? r.p : "") + '"' + (ro ? " disabled" : "") + '></td>' +
              '<td><input type="number" step="any" min="0" class="bv-in bv-num" data-pf="l" value="' + esc(r.l != null ? r.l : "") + '"' + (ro || sh === "lingkaran" || sh === "manual" ? " disabled" : "") + '></td>' +
              '<td><input type="number" step="any" min="0" class="bv-in bv-num" data-pf="t" value="' + esc(r.t != null ? r.t : "") + '"' + (ro || sh === "manual" ? " disabled" : "") + '></td>' +
              '<td class="num"><strong data-bvp-rv>' + nf(calcRowVol(r), 3) + '</strong></td>' +
              (ro ? "" : '<td class="ctr"><button type="button" class="dc-x" data-bvp-act="del" title="Hapus">×</button></td>') +
            '</tr>';
          }).join("");
          refreshNet();
        }

        if (vizHost && window.DADetailGuide) {
          guide = window.DADetailGuide.mount(vizHost, {
            mode: "bv",
            itemName: item.name || "",
            itemUnit: item.unit || "",
            onInsertRows: !ro ? function (rows) {
              (rows || []).forEach(function (r) {
                entry.rows.push(Object.assign({ id: uid(), lokasi: "", bentuk: "persegi", sign: 1, jml: 1, p: "", l: "", t: "", catatan: "" }, r));
              });
              drawRows();
            } : null
          });
        }

        w.addEventListener("click", function (ev) {
          var b = ev.target.closest("[data-bvp-act]"); if (!b) return;
          var a = b.getAttribute("data-bvp-act");
          if (a === "toggle-viz") {
            var gr = w.querySelector("[data-bvp-grid]");
            if (gr) {
              var hidden = gr.classList.toggle("is-no-viz");
              b.textContent = hidden ? "📐 Tampilkan Visual" : "Sembunyikan Visual";
            }
          } else if (a === "add" || a === "neg") {
            entry.rows.push({ id: uid(), lokasi: a === "neg" ? "Pengurang bukaan" : "", bentuk: "persegi", sign: a === "neg" ? -1 : 1, jml: 1, p: "", l: "", t: "", catatan: "" });
            drawRows();
          } else if (a === "sign") {
            var idx = +b.closest("tr").getAttribute("data-bvp-r");
            if (entry.rows[idx]) { entry.rows[idx].sign = Number(entry.rows[idx].sign) === -1 ? 1 : -1; drawRows(); }
          } else if (a === "del") {
            var idx2 = +b.closest("tr").getAttribute("data-bvp-r");
            entry.rows.splice(idx2, 1); drawRows();
          }
        });
        w.addEventListener("input", function (ev) {
          var t = ev.target, pf = t.getAttribute && t.getAttribute("data-pf"); if (!pf) return;
          var tr = t.closest("tr"); if (!tr) return;
          var row = entry.rows[+tr.getAttribute("data-bvp-r")]; if (!row) return;
          row[pf] = t.value;
          var rv = tr.querySelector("[data-bvp-rv]");
          if (rv) rv.textContent = nf(calcRowVol(row), 3);
          refreshNet();
          if (guide && guide.previewGeometryRow) guide.previewGeometryRow(row);
        });
        w.addEventListener("change", function (ev) {
          var t = ev.target;
          if (t.getAttribute && t.getAttribute("data-pf") === "bentuk") {
            var tr = t.closest("tr"); if (!tr) return;
            var row = entry.rows[+tr.getAttribute("data-bvp-r")];
            if (row) { row.bentuk = t.value; drawRows(); }
          }
        });
        drawRows();
      },
      buttons: [
        { label: "Batal", value: false },
        {
          label: "Simpan & Terapkan ke RAB",
          primary: true,
          value: function () {
            bv.updated = S.now ? S.now() : new Date().toISOString();
            S.setData("vol_backup", bv);
            var tot = calcEntryTotals(entry);
            if (typeof onApplied === "function") onApplied(tot.net, entry.rows.length);
            return true;
          }
        }
      ]
    });
  }

  /* Export helper agar halaman RAB (d3-biaya.js) bisa menampilkan badge & pop-up Backup Volume */
  window.DABackupVol = {
    calcRowVol: calcRowVol,
    calcEntryTotals: calcEntryTotals,
    openPopup: openPopup,
    countForWbs: function (wbs) {
      var raw = S.data("vol_backup");
      var en = raw && raw.byWbs && raw.byWbs[wbs];
      return (en && Array.isArray(en.rows)) ? en.rows.length : 0;
    },
    summaryForWbs: function (wbs) {
      var raw = S.data("vol_backup");
      var en = raw && raw.byWbs && raw.byWbs[wbs];
      if (!en || !Array.isArray(en.rows) || !en.rows.length) return null;
      return calcEntryTotals(en);
    }
  };

  function boot() {
    var root = document.querySelector("[data-bv-root]");
    if (!root) return;
    if (S.ready) S.ready().then(function () { mount(root); });
    else mount(root);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
