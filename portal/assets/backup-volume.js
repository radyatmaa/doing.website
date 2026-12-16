/* =========================================================
   do/ing architecture — Backup Volume / Pemecahan Volume Pekerjaan (D3)
   Flow:
     1) Jenis & item pekerjaan ditentukan di RAB (S.data("rab")).
     2) Di halaman ini (perencanaan/volume/), tiap item WBS dipecah ke
        tabel perhitungan dimensi (Lokasi, Rumus/Bentuk, +/-, Jml, P, L, T).
     3) Total volume hasil pemecahan tersinkron otomatis ke kolom Volume RAB
        (dan otomatis memperbarui RAP, Kurva S, Breakdown Material, & Tenaga Kerja).
   Disimpan pada S.data("vol_backup") → tersinkron otomatis ke SQLite project_data.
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
      // persegi / standar: kosong dianggap 1 asalkan minimal 1 dimensi atau jml diisi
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
      return raw;
    }
    return { updated: "", byWbs: {} };
  }

  function saveStore(bv) {
    bv.updated = S.now ? S.now() : new Date().toISOString();
    S.setData("vol_backup", bv);
  }

  function ensureEntry(bv, wbs) {
    if (!bv.byWbs[wbs] || typeof bv.byWbs[wbs] !== "object") {
      bv.byWbs[wbs] = { sync: true, rows: [] };
    }
    if (!Array.isArray(bv.byWbs[wbs].rows)) bv.byWbs[wbs].rows = [];
    if (bv.byWbs[wbs].sync === undefined) bv.byWbs[wbs].sync = true;
    return bv.byWbs[wbs];
  }

  /* Recalculate RAB totals & bobot cleanly whenever volume changes */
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

  function syncWbsToRab(wbs, bv, silent) {
    var entry = bv.byWbs[wbs];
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
      if (!silent && window.DAUI && DAUI.toast) {
        DAUI.toast("Volume " + wbs + " disinkronkan ke RAB: " + nf(tot.net, 2), "ok");
      }
    }
    return changed;
  }

  function syncAllToRab(bv) {
    var rab = S.clone ? S.clone(rabSecs()) : JSON.parse(JSON.stringify(rabSecs()));
    var count = 0;
    rab.forEach(function (sec) {
      (sec.subs || []).forEach(function (sub) {
        (sub.items || []).forEach(function (it) {
          if (!it || !it.wbs) return;
          var en = bv.byWbs[it.wbs];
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
    return count;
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

  /* ---------- 4. Antarmuka Utama Backup Volume ---------- */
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
      mode: "all" // all | has | empty
    };
    var syncTimer = null;

    function scheduleSaveAndSync(bv, wbs, doSync) {
      clearTimeout(syncTimer);
      syncTimer = setTimeout(function () {
        saveStore(bv);
        if (doSync) syncWbsToRab(wbs, bv, true);
        updateLiveSummary(bv, wbs);
      }, 260);
    }

    function updateLiveSummary(bv, wbs) {
      var en = bv.byWbs[wbs];
      var tot = calcEntryTotals(en);
      var netEl = root.querySelector("[data-bv-net]");
      var plusEl = root.querySelector("[data-bv-plus]");
      var minusEl = root.querySelector("[data-bv-minus]");
      if (netEl) netEl.textContent = nf(tot.net, 3);
      if (plusEl) plusEl.textContent = nf(tot.plus, 3);
      if (minusEl) minusEl.textContent = nf(tot.minus, 3);
      var itemInList = root.querySelector('[data-bv-pick="' + (window.CSS && CSS.escape ? CSS.escape(wbs) : wbs) + '"] [data-bv-item-vol]');
      if (itemInList) itemInList.textContent = nf(tot.net, 2);
      var syncBadge = root.querySelector("[data-bv-sync-badge]");
      if (syncBadge && en && en.sync !== false) {
        syncBadge.className = "badge badge--ok";
        syncBadge.textContent = "✓ Tersinkron ke RAB";
      }
    }

    function render() {
      var items = flattenRabItems();
      var bv = loadStore();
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

      // Pilih item aktif
      var activeItem = items.filter(function (x) { return x.wbs === state.selectedWbs; })[0];
      if (!activeItem) {
        activeItem = items[0];
        state.selectedWbs = activeItem.wbs;
      }

      // Hitung KPI global
      var nBacked = 0, nTotalRows = 0, nDiff = 0;
      items.forEach(function (it) {
        var en = bv.byWbs[it.wbs];
        if (en && en.rows && en.rows.length) {
          nBacked++;
          nTotalRows += en.rows.length;
          var t = calcEntryTotals(en);
          if (Math.abs(t.net - it.vol) > 0.001) nDiff++;
        }
      });

      // Filter daftar kiri
      var filtered = items.filter(function (it) {
        if (state.sec !== "all" && it.secNo !== state.sec) return false;
        var en = bv.byWbs[it.wbs];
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

      // Render daftar kiri (dikelompokkan per Kategori & Sub-Kategori RAB)
      var listHtml = "";
      var lastSec = "", lastSub = "";
      filtered.forEach(function (it) {
        var secKey = it.secNo + "|" + it.secName;
        if (secKey !== lastSec) {
          lastSec = secKey;
          lastSub = "";
          listHtml += '<div class="bv-list__sec">' + esc(it.secNo + ". " + it.secName) + '</div>';
        }
        var subKey = it.subNo + "|" + it.subName;
        if (it.subNo !== "-" && subKey !== lastSub) {
          lastSub = subKey;
          listHtml += '<div class="bv-list__sub">' + esc(it.subNo + " · " + it.subName) + '</div>';
        }
        var en = bv.byWbs[it.wbs];
        var cnt = (en && en.rows) ? en.rows.length : 0;
        var tot = calcEntryTotals(en);
        var isDiff = cnt > 0 && Math.abs(tot.net - it.vol) > 0.001;
        var isSel = it.wbs === activeItem.wbs;
        listHtml +=
          '<button type="button" class="bv-item' + (isSel ? " is-active" : "") + '" data-bv-pick="' + esc(it.wbs) + '">' +
            '<div class="bv-item__top">' +
              '<span class="bv-item__wbs">' + esc(it.wbs) + '</span>' +
              (cnt
                ? '<span class="badge ' + (isDiff ? "badge--warn" : "badge--ok") + '" style="font-size:10px">' + cnt + ' baris</span>'
                : '<span class="bv-item__man">Manual</span>') +
            '</div>' +
            '<div class="bv-item__nm">' + esc(it.name) + '</div>' +
            '<div class="bv-item__meta">' +
              '<span>' + esc(it.group || it.secNo) + '</span>' +
              '<strong><span data-bv-item-vol>' + nf(it.vol, 2) + '</span> ' + esc(it.unit || "") + '</strong>' +
            '</div>' +
          '</button>';
      });
      if (!filtered.length) {
        listHtml = '<p class="muted small" style="padding:16px;text-align:center">Tidak ada pekerjaan RAB yang cocok dengan filter.</p>';
      }

      // Render panel kanan (tabel pemecahan volume item terpilih)
      var entry = ensureEntry(bv, activeItem.wbs);
      var tot = calcEntryTotals(entry);
      var isDiffNow = entry.rows.length > 0 && Math.abs(tot.net - activeItem.vol) > 0.001;
      var syncStatusHtml = !entry.rows.length
        ? '<span class="badge badge--neutral">Belum ada pemecahan (pakai input manual RAB)</span>'
        : isDiffNow
          ? '<span class="badge badge--warn" data-bv-sync-badge>Belum tersinkron ke RAB</span>'
          : '<span class="badge badge--ok" data-bv-sync-badge>✓ Tersinkron ke RAB</span>';

      var rowsHtml = entry.rows.length
        ? entry.rows.map(function (r, idx) {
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
          }).join("")
        : '<tr><td colspan="' + (ro ? 10 : 11) + '" class="muted" style="text-align:center;padding:28px 16px">' +
            'Belum ada tabel pemecahan volume untuk <strong>' + esc(activeItem.wbs + " — " + activeItem.name) + '</strong>.<br>' +
            '<span class="small">Volume saat ini di RAB: <strong>' + nf(activeItem.vol, 2) + ' ' + esc(activeItem.unit || "") + '</strong> (input manual). Klik <strong>+ Tambah Baris Perhitungan</strong> untuk mulai memecah volume.</span>' +
          '</td></tr>';

      var secOpts = '<option value="all">Semua Kategori RAB</option>' + secs.map(function (s) {
        return '<option value="' + esc(s.no) + '"' + (state.sec === s.no ? " selected" : "") + '>' + esc(s.no + ". " + s.name) + '</option>';
      }).join("");

      root.innerHTML =
        '<div class="bv-top">' +
          '<div class="bv-kpis">' +
            '<div class="bv-kpi"><span class="bv-kpi__lbl">Total Item RAB</span><strong class="bv-kpi__val">' + items.length + '</strong><span class="bv-kpi__sub">Sumber pekerjaan dari RAB</span></div>' +
            '<div class="bv-kpi"><span class="bv-kpi__lbl">Sudah Dipecah (Backup)</span><strong class="bv-kpi__val">' + nBacked + ' / ' + items.length + '</strong><span class="bv-kpi__sub">' + nTotalRows + ' baris perhitungan dimensi</span></div>' +
            '<div class="bv-kpi' + (nDiff ? " bv-kpi--warn" : "") + '"><span class="bv-kpi__lbl">Status Sinkron RAB</span><strong class="bv-kpi__val">' + (nDiff ? nDiff + " perlu sinkron" : "Tersinkron ✓") + '</strong><span class="bv-kpi__sub">Otomatis update RAB, RAP &amp; Kurva S</span></div>' +
          '</div>' +
          '<div class="bv-top__acts">' +
            '<a class="btn btn--sm btn--ghost" href="../rab/">← Kembali ke RAB</a>' +
            (!ro ? '<button type="button" class="btn btn--sm" data-bv-act="sync-all"' + (nBacked ? "" : " disabled") + '>Sinkron Semua ke RAB</button>' : "") +
            '<button type="button" class="btn btn--sm btn--ghost" data-bv-act="export-xlsx">Ekspor Excel</button>' +
            '<button type="button" class="btn btn--sm btn--primary" data-bv-act="print-all"' + (nBacked ? "" : " disabled") + '>Cetak / PDF Semua</button>' +
          '</div>' +
        '</div>' +

        '<div class="bv-layout">' +
          '<aside class="bv-side" aria-label="Daftar pekerjaan RAB">' +
            '<div class="bv-side__head">' +
              '<strong>1. Pilih Pekerjaan dari RAB</strong>' +
              '<input type="search" class="bv-in" data-bv-flt="q" placeholder="Cari WBS / uraian…" value="' + esc(state.q) + '">' +
              '<select class="bv-in" data-bv-flt="sec">' + secOpts + '</select>' +
              '<div class="bv-seg">' +
                '<button type="button" class="bv-seg__btn' + (state.mode === "all" ? " is-on" : "") + '" data-bv-mode="all">Semua</button>' +
                '<button type="button" class="bv-seg__btn' + (state.mode === "has" ? " is-on" : "") + '" data-bv-mode="has">Ada Backup (' + nBacked + ')</button>' +
                '<button type="button" class="bv-seg__btn' + (state.mode === "empty" ? " is-on" : "") + '" data-bv-mode="empty">Manual</button>' +
              '</div>' +
            '</div>' +
            '<div class="bv-list">' + listHtml + '</div>' +
          '</aside>' +

          '<section class="bv-main" aria-label="Tabel pemecahan volume">' +
            '<div class="bv-head">' +
              '<div>' +
                '<div class="bv-head__crumb">' + esc(activeItem.secNo + ". " + activeItem.secName) + (activeItem.subNo !== "-" ? " › " + esc(activeItem.subNo + " " + activeItem.subName) : "") + (activeItem.group ? " › " + esc(activeItem.group) : "") + '</div>' +
                '<h2 class="bv-head__title"><span class="bv-wbs-pill">' + esc(activeItem.wbs) + '</span> ' + esc(activeItem.name) + '</h2>' +
                '<div class="bv-head__meta">' +
                  '<span>Satuan: <strong>' + esc(activeItem.unit || "—") + '</strong></span>' +
                  '<span>Harga Satuan RAB: <strong>' + F.rp(activeItem.hs) + '</strong></span>' +
                  '<span>Volume RAB saat ini: <strong>' + nf(activeItem.vol, 3) + ' ' + esc(activeItem.unit || "") + '</strong></span>' +
                  syncStatusHtml +
                '</div>' +
              '</div>' +
              '<div class="bv-head__acts">' +
                '<button type="button" class="btn btn--sm btn--ghost" data-bv-act="print-one"' + (entry.rows.length ? "" : " disabled") + '>PDF Item Ini</button>' +
                (!ro && isDiffNow ? '<button type="button" class="btn btn--sm btn--primary" data-bv-act="sync-one">Terapkan ke RAB (' + nf(tot.net, 2) + ')</button>' : "") +
              '</div>' +
            '</div>' +

            '<div class="bv-toolbar">' +
              '<div class="btn-row">' +
                (!ro ? '<button type="button" class="btn btn--sm btn--primary" data-bv-act="add-row">+ Tambah Baris Perhitungan</button>' : "") +
                (!ro ? '<button type="button" class="btn btn--sm" data-bv-act="add-neg">+ Tambah Pengurang (−)</button>' : "") +
                (!ro && entry.rows.length ? '<button type="button" class="btn btn--sm btn--ghost" data-bv-act="clear-item">Kosongkan</button>' : "") +
              '</div>' +
              (!ro ? '<label class="bv-auto-chk"><input type="checkbox" data-bv-auto' + (entry.sync !== false ? " checked" : "") + '> Auto-sinkron angka ke Volume RAB</label>' : "") +
            '</div>' +

            '<div class="bv-tbl-wrap">' +
              '<table class="bv-table">' +
                '<thead><tr>' +
                  '<th style="width:36px" class="ctr">No</th>' +
                  '<th style="min-width:170px">Lokasi / Area / Keterangan</th>' +
                  '<th style="min-width:140px">Rumus / Bentuk</th>' +
                  '<th style="width:44px" class="ctr">+/−</th>' +
                  '<th style="width:68px" class="num">Jml</th>' +
                  '<th style="width:82px" class="num">P / a / D</th>' +
                  '<th style="width:82px" class="num">L / b</th>' +
                  '<th style="width:82px" class="num">T / Tebal</th>' +
                  '<th style="width:116px" class="num">Volume (' + esc(activeItem.unit || "") + ')</th>' +
                  '<th style="min-width:120px">Catatan / Gbr</th>' +
                  (ro ? "" : '<th style="width:62px" class="ctr">Aksi</th>') +
                '</tr></thead>' +
                '<tbody>' + rowsHtml + '</tbody>' +
                '<tfoot>' +
                  '<tr>' +
                    '<td colspan="8" class="num">' +
                      '<span class="muted small">Tambah (+): <strong data-bv-plus>' + nf(tot.plus, 3) + '</strong> · Pengurang (−): <strong data-bv-minus>' + nf(tot.minus, 3) + '</strong> &nbsp;|&nbsp;</span>' +
                      '<strong>TOTAL VOLUME BERSIH</strong>' +
                    '</td>' +
                    '<td class="num bv-net-cell"><strong data-bv-net>' + nf(tot.net, 3) + '</strong> ' + esc(activeItem.unit || "") + '</td>' +
                    '<td colspan="' + (ro ? 1 : 2) + '" class="small muted">Nilai RAB: <strong>' + F.rp(r2(tot.net * activeItem.hs)) + '</strong></td>' +
                  '</tr>' +
                '</tfoot>' +
              '</table>' +
            '</div>' +

            '<p class="muted small" style="margin:10px 0 0">Tip: Kolom dimensi (P, L, T) yang dikosongkan otomatis dihitung sebagai 1 (mis. untuk <code>m²</code> cukup isi P &amp; L; untuk <code>m¹</code> cukup isi P; untuk <code>bh</code>/<code>titik</code> cukup isi Jml). Gunakan tombol <strong>+/−</strong> untuk mengurangi bukaan pintu, jendela, atau void.</p>' +
          '</section>' +
        '</div>';
    }

    // Delegated Events
    root.addEventListener("click", function (e) {
      var pick = e.target.closest("[data-bv-pick]");
      if (pick) {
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
      var bv = loadStore();
      var wbs = state.selectedWbs;
      var entry = ensureEntry(bv, wbs);

      if (act === "add-row" || act === "add-neg") {
        entry.rows.push({
          id: uid(),
          lokasi: act === "add-neg" ? "Pengurang bukaan (Pintu / Jendela)" : "",
          bentuk: "persegi",
          sign: act === "add-neg" ? -1 : 1,
          jml: 1, p: "", l: "", t: "", catatan: ""
        });
        saveStore(bv);
        render();
        var lastIn = root.querySelector('.bv-table tbody tr:last-child input[data-bf="lokasi"]');
        if (lastIn) try { lastIn.focus(); } catch (err) {}
        return;
      }
      if (act === "toggle-sign") {
        var tr = actBtn.closest("tr[data-bv-row]");
        if (!tr) return;
        var idx = +tr.getAttribute("data-bv-row");
        if (!entry.rows[idx]) return;
        entry.rows[idx].sign = Number(entry.rows[idx].sign) === -1 ? 1 : -1;
        saveStore(bv);
        if (entry.sync !== false) syncWbsToRab(wbs, bv, true);
        render();
        return;
      }
      if (act === "dup-row") {
        var trD = actBtn.closest("tr[data-bv-row]");
        if (!trD) return;
        var idxD = +trD.getAttribute("data-bv-row");
        if (!entry.rows[idxD]) return;
        var copy = Object.assign({}, entry.rows[idxD], { id: uid() });
        entry.rows.splice(idxD + 1, 0, copy);
        saveStore(bv);
        if (entry.sync !== false) syncWbsToRab(wbs, bv, true);
        render();
        return;
      }
      if (act === "del-row") {
        var trR = actBtn.closest("tr[data-bv-row]");
        if (!trR) return;
        var idxR = +trR.getAttribute("data-bv-row");
        entry.rows.splice(idxR, 1);
        saveStore(bv);
        if (entry.sync !== false && entry.rows.length) syncWbsToRab(wbs, bv, true);
        render();
        return;
      }
      if (act === "clear-item") {
        entry.rows = [];
        saveStore(bv);
        render();
        if (window.DAUI && DAUI.toast) DAUI.toast("Baris perhitungan untuk " + wbs + " dikosongkan. Volume di RAB tidak dihapus.", "info");
        return;
      }
      if (act === "sync-one") {
        syncWbsToRab(wbs, bv, false);
        render();
        return;
      }
      if (act === "sync-all") {
        var n = syncAllToRab(bv);
        if (window.DAUI && DAUI.toast) DAUI.toast(n ? (n + " item RAB diperbarui dari Backup Volume.") : "Semua item RAB sudah tersinkron dengan Backup Volume.", "ok");
        render();
        return;
      }
      if (act === "export-xlsx") {
        exportExcel(flattenRabItems(), bv);
        return;
      }
      if (act === "print-all") {
        printBackupPdf(flattenRabItems(), bv, null);
        return;
      }
      if (act === "print-one") {
        printBackupPdf(flattenRabItems(), bv, wbs);
        return;
      }
    });

    root.addEventListener("input", function (e) {
      var t = e.target;
      var flt = t.getAttribute("data-bv-flt");
      if (flt === "q") {
        state.q = t.value;
        var pos = t.selectionStart;
        render();
        var qIn = root.querySelector('[data-bv-flt="q"]');
        if (qIn) { qIn.focus(); try { qIn.setSelectionRange(pos, pos); } catch (err) {} }
        return;
      }
      var bf = t.getAttribute("data-bf");
      if (!bf) return;
      var tr = t.closest("tr[data-bv-row]");
      if (!tr) return;
      var idx = +tr.getAttribute("data-bv-row");
      var bv = loadStore();
      var entry = ensureEntry(bv, state.selectedWbs);
      var row = entry.rows[idx];
      if (!row) return;
      row[bf] = t.value;

      // Update angka baris secara langsung tanpa re-render penuh agar kursor tidak lompat
      var v = calcRowVol(row);
      var rvEl = tr.querySelector("[data-bv-row-vol]");
      var fmEl = tr.querySelector("[data-bv-row-fm]");
      if (rvEl) rvEl.textContent = nf(v, 3);
      if (fmEl) fmEl.textContent = rowFormulaText(row);
      updateLiveSummary(bv, state.selectedWbs);
      scheduleSaveAndSync(bv, state.selectedWbs, entry.sync !== false);
    });

    root.addEventListener("change", function (e) {
      var t = e.target;
      var flt = t.getAttribute("data-bv-flt");
      if (flt === "sec") {
        state.sec = t.value;
        render();
        return;
      }
      if (t.hasAttribute("data-bv-auto")) {
        var bv = loadStore();
        var entry = ensureEntry(bv, state.selectedWbs);
        entry.sync = !!t.checked;
        saveStore(bv);
        if (entry.sync && entry.rows.length) syncWbsToRab(state.selectedWbs, bv, false);
        render();
        return;
      }
      if (t.getAttribute("data-bf") === "bentuk") {
        var tr = t.closest("tr[data-bv-row]");
        if (!tr) return;
        var idx = +tr.getAttribute("data-bv-row");
        var bv2 = loadStore();
        var en2 = ensureEntry(bv2, state.selectedWbs);
        if (en2.rows[idx]) {
          en2.rows[idx].bentuk = t.value;
          saveStore(bv2);
          if (en2.sync !== false) syncWbsToRab(state.selectedWbs, bv2, true);
          render();
        }
      }
    });

    window.addEventListener("hashchange", function () {
      var hw = readHashWbs();
      if (hw && hw !== state.selectedWbs) {
        state.selectedWbs = hw;
        render();
      }
    });

    S.on("project", render);
    S.on("sync", render);
    S.on("data", function (ev) {
      if (ev && (ev.key === "rab" || ev.key === "vol_backup")) {
        // Jangan re-render penuh saat pengguna sedang mengetik di dalam input baris
        if (root.contains(document.activeElement) && document.activeElement.hasAttribute("data-bf")) return;
        render();
      }
    });
    render();
  }

  /* Export helper agar halaman RAB (d3-biaya.js) bisa menampilkan badge jumlah baris Backup Volume */
  window.DABackupVol = {
    calcRowVol: calcRowVol,
    calcEntryTotals: calcEntryTotals,
    summaryForWbs: function (wbs) {
      var bv = loadStore();
      var en = bv.byWbs && bv.byWbs[wbs];
      if (!en || !en.rows || !en.rows.length) return null;
      return calcEntryTotals(en);
    }
  };

  function init() {
    var root = document.querySelector("[data-bv-root]");
    if (!root) return;
    S.ready().then(function () { mount(root); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
