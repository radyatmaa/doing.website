/* =========================================================
   do/ing architecture — Spesifikasi Teknik Proyek & Master Spesifikasi Material (Kelas A–D)
   - Mode master (data-spek="master") : Master Data > Spesifikasi Material (spek:material)
   - Mode proyek (data-spek="proyek") : Perencanaan > Spesifikasi Teknik (sinkron RAB + material AHSP)
   ========================================================= */
(function () {
  "use strict";
  var S = window.DAStore, F = S.fmt, esc = F.esc, C = window.DACalc, FM = window.DAForms;
  if (S.registerPage) S.registerPage("SPK", "perencanaan/spesifikasi/");
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function IM() { return window.DAImport; }
  function toast(m, k) { if (window.DAUI && DAUI.toast) DAUI.toast(m, k || "info"); }
  function ask(m, o) { return window.DAUI && DAUI.confirm ? Promise.resolve(DAUI.confirm(m, o || {})) : Promise.resolve(false); }
  function tell(m, o) { if (window.DAUI && DAUI.alert) return Promise.resolve(DAUI.alert(m, o || {})); toast(m, "info"); return Promise.resolve(); }
  function nf(n, d) { return F.num(n || 0, d || 0); }
  function nm(it) { return String((it && it.name) || "").replace(/^-\s*/, ""); }
  function td(h, c, x) { return "<td" + (c ? ' class="' + c + '"' : "") + (x || "") + ">" + (h == null ? "" : h) + "</td>"; }
  function rtable(heads, colnos, body, foot, cls) {
    return '<div class="rtable-wrap"><table class="rtable' + (cls ? " " + cls : "") + '"><thead><tr>' +
      heads.map(function (x) { return "<th>" + x + "</th>"; }).join("") +
      '</tr><tr class="colno">' + colnos.map(function (x) { return "<th>" + x + "</th>"; }).join("") +
      "</tr></thead><tbody>" + body + "</tbody>" + (foot ? "<tfoot>" + foot + "</tfoot>" : "") + "</table></div>";
  }

  var CLASSES = [
    { k: "A", label: "Kelas A", sub: "Premium / Acuan" },
    { k: "B", label: "Kelas B", sub: "Menengah-Atas" },
    { k: "C", label: "Kelas C", sub: "Ekonomis (Standar)" },
    { k: "D", label: "Kelas D", sub: "Minimum / Red Flag" },
    { k: "K", label: "Kustom", sub: "Spesifikasi Khusus" }
  ];
  var CLS_LABEL = { A: "Kelas A (Premium)", B: "Kelas B (Menengah-Atas)", C: "Kelas C (Ekonomis)", D: "Kelas D (Minimum / Red Flag)", K: "Kustom" };

  function getMasterList() {
    var saved = S.lib ? S.lib("spek:material") : null;
    if (Array.isArray(saved) && saved.length) return S.clone(saved);
    return S.clone(window.DASpekSeed || []);
  }
  function saveMasterList(list) {
    if (!S.setLib) return false;
    return S.setLib("spek:material", list);
  }
  function isMasterEdited() {
    var saved = S.lib ? S.lib("spek:material") : null;
    return Array.isArray(saved) && saved.length > 0;
  }

  function brandsForClass(ref, cls) {
    if (!ref) return "";
    if (cls === "A") return ref.kelasA || "";
    if (cls === "B") return ref.kelasB || "";
    if (cls === "C") return ref.kelasC || "";
    if (cls === "D") return ref.kelasD || "";
    return "";
  }
  function buildSpecText(ref, cls) {
    if (!ref) return "";
    var brands = brandsForClass(ref, cls);
    var parts = [];
    if (ref.spesifikasi) parts.push(ref.spesifikasi);
    if (ref.standar) parts.push("Standar: " + ref.standar + ".");
    if (brands && cls !== "K") {
      parts.push("Kelas " + cls + (cls === "D" ? " (Minimum): " : " — Merek acuan: ") + brands);
    }
    return parts.join(" ");
  }

  /* Pencocokan cerdas nama material AHSP → referensi Master Spesifikasi Material */
  var STOPWORDS = { "dan": 1, "atau": 1, "untuk": 1, "yang": 1, "dari": 1, "dengan": 1, "type": 1, "tipe": 1, "ukuran": 1, "tebal": 1, "setara": 1, "bahan": 1, "material": 1, "standar": 1, "lokal": 1, "polos": 1 };
  function tokensOf(s) {
    return String(s || "").toLowerCase()
      .replace(/[^a-z0-9]+/g, " ").trim().split(/\s+/)
      .filter(function (w) { return w.length >= 3 && !STOPWORDS[w]; });
  }
  function suggestRef(matName, master) {
    var low = String(matName || "").toLowerCase();
    if (!low || !master.length) return null;
    var mToks = tokensOf(low);
    if (!mToks.length) return null;
    var best = null, bestScore = 0;
    master.forEach(function (ref) {
      var refName = String(ref.material || "").toLowerCase();
      var refAll = (refName + " " + (ref.spesifikasi || "")).toLowerCase();
      var rToks = tokensOf(refName);
      var score = 0;
      if (low.indexOf(refName.split("(")[0].trim()) >= 0 && refName.split("(")[0].trim().length >= 4) score += 6;
      mToks.forEach(function (t) {
        if (rToks.indexOf(t) >= 0) score += 3;
        else if (refName.indexOf(t) >= 0) score += 2;
        else if (refAll.indexOf(t) >= 0) score += 0.5;
      });
      if (score > bestScore) { bestScore = score; best = ref; }
    });
    return bestScore >= 3 ? best : null;
  }

  /* =========================================================
     SNAPSHOT & LAPORAN RESMI (selaras DAReport + DAForms)
     ========================================================= */
  function loadAhspSets(projCode) {
    var sets = ["PUPR", "DKI", "RABSENDIRI", "DOING", "PROYEK"];
    (S.PSETS || []).forEach(function (k) { if (sets.indexOf(k) < 0) sets.push(k); });
    var o = {};
    sets.forEach(function (k) { o[k] = S.ahsp(k, projCode) || {}; });
    return o;
  }
  function ahspOfItemWith(it, AS) {
    var rSet = it.ahspSet || "PUPR";
    if (it.ahsp && AS[rSet] && AS[rSet][it.ahsp]) return { set: rSet, code: it.ahsp, data: AS[rSet][it.ahsp] };
    if (it.ahsp && AS.PUPR && AS.PUPR[it.ahsp]) return { set: "PUPR", code: it.ahsp, data: AS.PUPR[it.ahsp] };
    var pSet = it.ahspRapSet || "DOING";
    var pCode = it.ahspRap || it.ahsp;
    if (pCode && AS[pSet] && AS[pSet][pCode]) return { set: pSet, code: pCode, data: AS[pSet][pCode] };
    return null;
  }
  function matsOfItemWith(it, AS, stateItems) {
    var out = [], seen = {};
    var ah = ahspOfItemWith(it, AS);
    if (ah && ah.data && Array.isArray(ah.data.groups)) {
      ah.data.groups.forEach(function (g) {
        if (C.dhspGroup(g.name) !== "bahan") return;
        (g.rows || []).forEach(function (r) {
          var k = (r.code || r.name || "").trim();
          if (!k || seen[k]) return;
          seen[k] = 1;
          out.push({ key: k, code: r.code || "", name: r.name || k, unit: r.unit || "", koef: +r.koef || 0, source: "ahsp", ahspCode: ah.code });
        });
      });
    }
    var rec = (stateItems || {})[it.wbs];
    if (rec && Array.isArray(rec.manualMats)) {
      rec.manualMats.forEach(function (m) {
        if (m && m.key && !seen[m.key]) {
          seen[m.key] = 1;
          out.push({ key: m.key, code: "Manual", name: m.name || "Material tambahan", unit: m.unit || "", koef: 0, source: "manual" });
        }
      });
    }
    return out;
  }
  function snapSpek(projCode) {
    projCode = projCode || S.current() || "";
    var rab = S.data("rab", projCode) || [];
    var AS = loadAhspSets(projCode);
    var master = getMasterList();
    var raw = S.data("spektek", projCode);
    var st = (raw && typeof raw === "object") ? raw : { defaultKelas: "B", items: {} };
    var stItems = (st.items && typeof st.items === "object") ? st.items : {};
    var refMap = {};
    master.forEach(function (x) { refMap[x.id] = x; });

    var totalWork = 0, totalMats = 0, filledMats = 0;
    var clsCount = { A: 0, B: 0, C: 0, D: 0, K: 0, none: 0 };
    var sections = rab.map(function (sec) {
      return {
        no: sec.no,
        name: sec.name,
        subs: (sec.subs || []).map(function (sub) {
          return {
            no: sub.no,
            name: sub.name || "",
            items: (sub.items || []).map(function (it) {
              totalWork++;
              var rec = stItems[it.wbs] || {};
              var note = (rec.note != null && rec.note !== "") ? rec.note : (it.spec || "");
              var ah = ahspOfItemWith(it, AS);
              var mats = matsOfItemWith(it, AS, stItems).map(function (mat) {
                totalMats++;
                var ms = (rec.materials || {})[mat.key];
                var sug = !ms ? suggestRef(mat.name, master) : null;
                var refId = ms ? (ms.refId || "") : (sug ? sug.id : "");
                var ref = refId ? refMap[refId] : null;
                var kelas = ms ? (ms.kelas || "") : "";
                var merek = ms ? (ms.merek || "") : "";
                var standar = ms ? (ms.standar || (ref ? ref.standar || "" : "")) : (ref ? ref.standar || "" : "");
                var spec = ms ? (ms.spec || "") : "";
                if (kelas && clsCount[kelas] != null) { clsCount[kelas]++; filledMats++; }
                else { clsCount.none++; if (spec) filledMats++; }
                return {
                  key: mat.key,
                  code: mat.code || "",
                  name: mat.name,
                  unit: mat.unit || "",
                  source: mat.source,
                  refName: ref ? ref.material : "",
                  kelas: kelas,
                  merek: merek,
                  standar: standar,
                  spec: spec,
                  parameter: ref ? (ref.parameter || "") : ""
                };
              });
              return { wbs: it.wbs, name: nm(it), group: it.group || "", ahsp: ah ? ah.code : (it.ahsp || ""), note: note, materials: mats };
            })
          };
        })
      };
    });
    return {
      at: S.now(),
      defaultKelas: st.defaultKelas || "B",
      totalWork: totalWork,
      totalMats: totalMats,
      filledMats: filledMats,
      clsCount: clsCount,
      sections: sections
    };
  }

  function clsSummaryStr(cc) {
    if (!cc) return "—";
    var parts = [];
    ["A", "B", "C", "D", "K"].forEach(function (k) { if (cc[k]) parts.push((k === "K" ? "Kustom" : "Kelas " + k) + ": " + cc[k]); });
    if (cc.none) parts.push("Belum dipilih: " + cc.none);
    return parts.length ? parts.join(" · ") : "Belum ada material";
  }

  function renderSpekReportBody(snap, mode, catatan) {
    if (!snap || !snap.sections || !snap.sections.length) {
      return '<p class="report__note">Belum ada pekerjaan di RAB pada snapshot spesifikasi teknik ini.</p>';
    }
    var cc = snap.clsCount || { A: 0, B: 0, C: 0, D: 0, K: 0, none: 0 };
    var totM = snap.totalMats || 0;
    var sumRows = [
      ["Kelas A", "Premium / Acuan Utama", cc.A || 0],
      ["Kelas B", "Menengah-Atas (Setara Pertama)", cc.B || 0],
      ["Kelas C", "Ekonomis (Masih Standar SNI)", cc.C || 0],
      ["Kelas D", "Spesifikasi Minimum / Wajib Cek Ketat (Red Flag)", cc.D || 0],
      ["Kustom", "Spesifikasi Khusus / Non-Katalog", cc.K || 0],
      ["Belum dipilih", "Belum ditetapkan kelas materialnya", cc.none || 0]
    ].map(function (r, idx) {
      var pct = totM ? nf(r[2] / totM * 100, 1) + "%" : "0%";
      return "<tr>" + td(idx + 1, "ctr") + td("<strong>" + esc(r[0]) + "</strong>") + td(esc(r[1])) + td(nf(r[2]), "num") + td(pct, "num") + "</tr>";
    }).join("");
    var sumFoot = "<tr>" + td("TOTAL MATERIAL TERDAFTAR", "", ' colspan="3"') + td(nf(totM), "num") + td(totM ? "100,0%" : "0%", "num") + "</tr>";
    var h = "<h3>A. Rekapitulasi Distribusi Kelas Material</h3>" +
      rtable(["No", "Kelas Material", "Keterangan Klasifikasi", "Jumlah Material", "Porsi %"], ["[1]", "[2]", "[3]", "[4]", "[5] = [4] ÷ Σ[4]"], sumRows, sumFoot);

    if (mode === "ringkas") {
      // Daftar rekap material unik lintas pekerjaan (cocok A4 Tegak / Pengadaan & RKS ringkas)
      var map = {}, order = [];
      snap.sections.forEach(function (sec) {
        (sec.subs || []).forEach(function (sub) {
          (sub.items || []).forEach(function (it) {
            (it.materials || []).forEach(function (m) {
              var uk = (m.name || "").trim().toLowerCase() + "|" + (m.kelas || "") + "|" + (m.merek || "").trim().toLowerCase();
              if (!map[uk]) {
                map[uk] = { name: m.name, code: m.code, kelas: m.kelas, merek: m.merek, standar: m.standar, spec: m.spec || it.note || "", wbsList: [] };
                order.push(uk);
              }
              if (map[uk].wbsList.indexOf(it.wbs) < 0) map[uk].wbsList.push(it.wbs);
            });
          });
        });
      });
      var mRows = order.map(function (uk, i) {
        var r = map[uk];
        var clsBadge = r.kelas ? '<span class="st-rcls st-rcls--' + esc(r.kelas) + '">' + (r.kelas === "K" ? "Kustom" : "Kelas " + esc(r.kelas)) + "</span>" : "—";
        return "<tr>" + td(i + 1, "ctr") +
          td("<strong>" + esc(r.name) + "</strong>" + (r.code ? '<span class="st-rmat-sub">' + esc(r.code) + "</span>" : "")) +
          td(clsBadge, "ctr") +
          td(esc(r.merek || "—")) +
          td(esc(r.standar || "—")) +
          td(esc(r.spec || "—")) +
          td(esc(r.wbsList.join(", ")), "ctr") + "</tr>";
      }).join("");
      h += '<h3 class="pb-before">B. Daftar Rekap Material &amp; Spesifikasi Teknis (Ringkas)</h3>';
      h += mRows
        ? rtable(["No", "Material (dari AHSP)", "Kelas", "Merek Acuan", "Standar Acuan", "Spesifikasi Teknik (RKS)", "Ref. WBS"], ["[1]", "[2]", "[3]", "[4]", "[5]", "[6]", "[7]"], mRows, "", "rtable--wide")
        : '<p class="report__note">Belum ada komponen material yang terdeteksi dari AHSP maupun input manual.</p>';
    } else {
      // Mode lengkap — rincian per seksi, sub, pekerjaan & material (A4 Mendatar / Landscape)
      var rows = "";
      snap.sections.forEach(function (sec) {
        rows += '<tr class="sec">' + td(esc(sec.no), "ctr") + td(esc(sec.name), "", ' colspan="6"') + "</tr>";
        (sec.subs || []).forEach(function (sub) {
          if (sub.no !== "-") {
            rows += '<tr class="sub">' + td(esc(sub.no), "ctr") + td(esc(sub.name), "", ' colspan="6"') + "</tr>";
          }
          var lastG = "";
          (sub.items || []).forEach(function (it) {
            var gName = String(it.group || "").trim();
            if (gName !== lastG) {
              lastG = gName;
              if (gName) rows += '<tr class="sub">' + td("") + td("▸ " + esc(gName), "ind1", ' colspan="6"') + "</tr>";
            }
            var mats = it.materials || [];
            if (!mats.length) {
              rows += "<tr>" + td(esc(it.wbs), "ctr") +
                td("<strong>" + esc(it.name) + "</strong>" + (it.ahsp ? '<span class="st-rmat-sub">AHSP: ' + esc(it.ahsp) + "</span>" : ""), gName ? "ind2" : "ind1") +
                td('<span class="muted">—</span>') + td("—", "ctr") + td("—") + td("—") +
                td(esc(it.note || "—")) + "</tr>";
              return;
            }
            mats.forEach(function (m, mi) {
              var isCont = mi > 0;
              var clsBadge = m.kelas ? '<span class="st-rcls st-rcls--' + esc(m.kelas) + '">' + (m.kelas === "K" ? "Kustom" : "Kelas " + esc(m.kelas)) + "</span>" : "—";
              var specCell = esc(m.spec || it.note || "—");
              if (m.parameter && (!m.spec || m.spec.indexOf(m.parameter.slice(0, 20)) < 0)) {
                specCell += '<span class="st-rmat-sub">Cek mutu: ' + esc(m.parameter) + "</span>";
              }
              rows += "<tr" + (isCont ? ' class="st-rcont"' : "") + ">" +
                td(isCont ? "" : esc(it.wbs), isCont ? "ctr st-rempty" : "ctr") +
                td(isCont ? "" : ("<strong>" + esc(it.name) + "</strong>" + (it.ahsp ? '<span class="st-rmat-sub">AHSP: ' + esc(it.ahsp) + "</span>" : "")), isCont ? "ind1 st-rempty" : "ind1") +
                td("<strong>" + esc(m.name) + "</strong>" + (m.code ? '<span class="st-rmat-sub">' + esc(m.code) + (m.unit ? " · " + esc(m.unit) : "") + "</span>" : "")) +
                td(clsBadge, "ctr") +
                td(esc(m.merek || "—")) +
                td(esc(m.standar || "—")) +
                td(specCell) + "</tr>";
            });
          });
        });
      });
      h += '<h3 class="pb-before">B. Rincian Spesifikasi Teknik per Pekerjaan &amp; Material</h3>' +
        rtable(
          ["Kode WBS", "Uraian Pekerjaan", "Material (dari AHSP)", "Kelas", "Merek Acuan", "Standar Acuan", "Spesifikasi Teknik (RKS)"],
          ["[1]", "[2]", "[3]", "[4]", "[5]", "[6]", "[7]"],
          rows, "", "rtable--wide"
        );
    }
    h += '<p class="report__note">Dokumen ini tersinkron dengan uraian pekerjaan RAB dan daftar komponen bahan pada AHSP proyek. Merek acuan mengacu pada Katalog Master Spesifikasi Material perusahaan (Kelas A–D) atau setara dengan persetujuan tertulis konsultan/pemberi tugas (MAR).</p>';
    if (catatan) h += '<p class="report__note"><strong>Catatan:</strong> ' + esc(catatan).replace(/\n/g, "<br>") + "</p>";
    return h;
  }

  function renderMasterReportBody(list) {
    if (!list || !list.length) return '<p class="report__note">Katalog master spesifikasi material kosong.</p>';
    var rows = "", curDiv = "";
    list.forEach(function (x, i) {
      var d = (x.divisi || "LAINNYA").trim();
      if (d !== curDiv) {
        curDiv = d;
        rows += '<tr class="sec">' + td("", "ctr") + td(esc(d), "", ' colspan="7"') + "</tr>";
      }
      rows += "<tr>" +
        td(i + 1, "ctr") +
        td("<strong>" + esc(x.material) + "</strong>" + (x.parameter ? '<span class="st-rmat-sub">Mutu: ' + esc(x.parameter) + "</span>" : "")) +
        td(esc(x.standar || "—")) +
        td(esc(x.kelasA || "—")) +
        td(esc(x.kelasB || "—")) +
        td(esc(x.kelasC || "—")) +
        td(esc(x.kelasD || "—")) +
        td(esc(x.spesifikasi || "—")) +
      "</tr>";
    });
    return rtable(
      ["No", "Material / Item", "Standar Acuan", "Kelas A (Premium)", "Kelas B (Menengah-Atas)", "Kelas C (Ekonomis)", "Kelas D (Min / Red Flag)", "Contoh Spesifikasi (RKS)"],
      ["[1]", "[2]", "[3]", "[4]", "[5]", "[6]", "[7]", "[8]"],
      rows, "", "rtable--wide"
    ) + '<p class="report__note">Katalog acuan perusahaan (Master Data › Spesifikasi Material). Digunakan sebagai referensi pemilihan kelas material pada setiap proyek.</p>';
  }

  function printArticleHtml(articleHtml) {
    var host = document.getElementById("st-print-host");
    if (!host) {
      host = document.createElement("div");
      host.id = "st-print-host";
      host.className = "report-host";
      document.body.appendChild(host);
    }
    host.innerHTML = articleHtml;
    if (window.DAReport && DAReport.decorate) DAReport.decorate(host);
    var art = host.querySelector(".report");
    if (art && window.DAReport && DAReport.print) DAReport.print(art);
    else window.print();
  }

  function openSpekPrintPreview(snap) {
    var mode = "lengkap";
    function buildArticle(m, idAttr) {
      var landscape = m !== "ringkas";
      var meta = [
        "JUMLAH PEKERJAAN|" + nf(snap.totalWork) + " item",
        "JUMLAH MATERIAL|" + nf(snap.totalMats) + " entri (" + nf(snap.filledMats) + " terspesifikasi)",
        "DISTRIBUSI KELAS|" + clsSummaryStr(snap.clsCount)
      ].join(";");
      return '<article class="report' + (landscape ? " report--landscape" : "") + '"' + (idAttr ? ' id="' + idAttr + '"' : "") +
        ' data-report-title="SPESIFIKASI TEKNIS &amp; DAFTAR MATERIAL (RKS)"' +
        ' data-report-no="SPK-' + esc((S.current() || "PRY")) + '-DRAFT"' +
        ' data-report-date="' + esc(S.today()) + '"' +
        ' data-report-status="Pratinjau Langsung"' +
        ' data-report-meta="' + esc(meta) + '"' +
        ' data-report-sign="Dibuat oleh|Team Leader;Diperiksa oleh|Team Leader / Head;Disetujui oleh|Head / CEO">' +
        renderSpekReportBody(snap, m, "") +
        "</article>";
    }
    DAUI.modal({
      title: "Pratinjau Laporan & Cetak PDF — Spesifikasi Teknik (RKS)",
      xl: true,
      body: '<div class="st-rpt-bar">' +
        '<div class="st-bar__group"><span class="small"><strong>Bentuk cetak:</strong></span>' +
          '<select class="dc-in" id="st-prev-mode" aria-label="Bentuk cetak">' +
            '<option value="lengkap" selected>Rincian per Pekerjaan &amp; Material (A4 Mendatar / Landscape)</option>' +
            '<option value="ringkas">Rekap Daftar Material Unik (A4 Tegak / Portrait)</option>' +
          "</select></div>" +
        '<span class="muted small">Format resmi portal (kop, logo, tabel bernomor &amp; blok tanda tangan).</span>' +
      '</div><div class="st-rpt-paper" id="st-prev-host"></div>',
      onOpen: function (w) {
        var host = $("#st-prev-host", w), selM = $("#st-prev-mode", w);
        function paintPrev() {
          host.innerHTML = buildArticle(mode, "st-live-report");
          if (window.DAReport && DAReport.decorate) DAReport.decorate(host);
        }
        selM.addEventListener("change", function () { mode = selM.value; paintPrev(); });
        paintPrev();
      },
      buttons: [
        { label: "Tutup", value: false },
        { label: "Unduh / Cetak PDF", primary: true, value: function () {
          printArticleHtml(buildArticle(mode, "st-print-report"));
          return undefined;
        } }
      ]
    });
  }

  function openMasterPrintPreview(list, divLabel) {
    var meta = "CAKUPAN|" + (divLabel || "Semua Divisi") + ";JUMLAH REFERENSI|" + nf(list.length) + " material (Kelas A–D)";
    function buildMasterArt(idAttr) {
      return '<article class="report report--landscape"' + (idAttr ? ' id="' + idAttr + '"' : "") +
        ' data-report-noproject="1"' +
        ' data-report-title="KATALOG MASTER SPESIFIKASI MATERIAL (KELAS A–D)"' +
        ' data-report-no="MASTER-SPK-' + esc(S.today().replace(/-/g, "")) + '"' +
        ' data-report-date="' + esc(S.today()) + '"' +
        ' data-report-meta="' + esc(meta) + '"' +
        ' data-report-sign="Disusun oleh|Head Teknik / Perencanaan;Disetujui oleh|CEO">' +
        renderMasterReportBody(list) +
        "</article>";
    }
    DAUI.modal({
      title: "Pratinjau Laporan & Cetak PDF — Master Spesifikasi Material",
      xl: true,
      body: '<div class="st-rpt-paper" id="st-mprev-host">' + buildMasterArt("st-master-report") + "</div>",
      onOpen: function (w) {
        var host = $("#st-mprev-host", w);
        if (window.DAReport && DAReport.decorate) DAReport.decorate(host);
      },
      buttons: [
        { label: "Tutup", value: false },
        { label: "Unduh / Cetak PDF", primary: true, value: function () {
          printArticleHtml(buildMasterArt("st-master-print-report"));
          return undefined;
        } }
      ]
    });
  }

  /* Registrasi skema dokumen resmi SPK pada DAForms (persetujuan, snapshot & cetak PDF resmi) */
  if (FM && FM.define) {
    var canRebuild = function (d) { return d.status === "draf" || d.status === "dikembalikan"; };
    var takeSpk = function (d) {
      d.data.snapshot = snapSpek();
      d.data.totalWork = d.data.snapshot.totalWork;
      d.data.totalMats = d.data.snapshot.totalMats;
      d.data.filledMats = d.data.snapshot.filledMats;
    };
    FM.define({
      type: "SPK",
      title: "Spesifikasi Teknik",
      reportTitle: "SPESIFIKASI TEKNIS & DAFTAR MATERIAL (RKS)",
      page: "perencanaan/spesifikasi/",
      no: "SPK-{S}-{nn}",
      scope: "project",
      workflow: true,
      create: "Team Leader",
      approve: { check: "Team Leader", approve: "Head" },
      titleField: false,
      newLabel: "Buat dokumen SPK",
      intro: "Dokumen Spesifikasi Teknik (RKS) menyimpan snapshot daftar pekerjaan RAB, material AHSP, kelas material (A–D), dan spesifikasi teknis saat dibuat untuk diperiksa, disetujui, dan diunduh sebagai PDF resmi.",
      orientation: function (d) { return d.data.mode === "ringkas" ? "portrait" : "landscape"; },
      sign: [["Dibuat oleh", "Team Leader"], ["Diperiksa oleh", "Team Leader / Head"], ["Disetujui oleh", "Head / CEO"]],
      list: [
        { label: "Tanggal", get: function (d) { return F.dateShort(d.data.date); } },
        { label: "Bentuk cetak", get: function (d) { return d.data.mode === "ringkas" ? "Rekap material (tegak)" : "Lengkap per pekerjaan (mendatar)"; } },
        { label: "Pekerjaan", num: true, get: function (d) { return nf(d.data.totalWork); } },
        { label: "Material", num: true, get: function (d) { return nf(d.data.filledMats) + " / " + nf(d.data.totalMats); } }
      ],
      summary: function (d) { return nf(d.data.totalWork) + " pekerjaan · " + nf(d.data.totalMats) + " material"; },
      meta: function (d) {
        var sn = d.data.snapshot || {};
        return [
          ["JUMLAH PEKERJAAN", nf(sn.totalWork || d.data.totalWork || 0) + " item"],
          ["JUMLAH MATERIAL", nf(sn.totalMats || d.data.totalMats || 0) + " entri (" + nf(sn.filledMats || d.data.filledMats || 0) + " terspesifikasi)"],
          ["DISTRIBUSI KELAS", clsSummaryStr(sn.clsCount)]
        ];
      },
      fields: [
        { key: "date", label: "Tanggal", type: "date", default: function () { return S.today(); } },
        { key: "mode", label: "Bentuk cetak", type: "select", default: "lengkap",
          options: [
            { value: "lengkap", label: "Lengkap per pekerjaan & material (A4 mendatar)" },
            { value: "ringkas", label: "Ringkas daftar material unik (A4 tegak)" }
          ],
          help: "Lengkap = rincian setiap pekerjaan RAB beserta material AHSP & kelas A–D. Ringkas = daftar unik seluruh material proyek." },
        { key: "nWork", label: "Jumlah pekerjaan pada snapshot", type: "computed", format: "number", calc: function (d) { return d.data.snapshot ? d.data.snapshot.totalWork : 0; } },
        { key: "nMat", label: "Jumlah material pada snapshot", type: "computed", format: "number", calc: function (d) { return d.data.snapshot ? d.data.snapshot.totalMats : 0; } },
        { key: "dist", label: "Distribusi kelas material", type: "computed", calc: function (d) { return d.data.snapshot ? clsSummaryStr(d.data.snapshot.clsCount) : "—"; } },
        { key: "diambil", label: "Snapshot diambil", type: "computed", calc: function (d) { return d.data.snapshot ? F.time(d.data.snapshot.at) : ""; } },
        { key: "catatan", label: "Catatan (tercetak)", type: "textarea", help: "Opsional; muncul di bawah tabel laporan RKS." }
      ],
      init: function (d) { d.data.date = d.data.date || S.today(); d.data.mode = d.data.mode || "lengkap"; takeSpk(d); },
      validate: function (d) {
        if (canRebuild(d)) { takeSpk(d); S.docs.save(d); }
        return d.data.snapshot && d.data.snapshot.sections && d.data.snapshot.sections.length ? [] : ["RAB masih kosong — isi dulu di halaman RAB"];
      },
      actions: [{ label: "Perbarui snapshot dari data terkini", show: function (d) { return canRebuild(d); }, run: function (d, c, mount) { takeSpk(d); S.docs.save(d); mount.edit(d); } }],
      report: function (doc) {
        return renderSpekReportBody(doc.data.snapshot, doc.data.mode || "lengkap", doc.data.catatan || "");
      }
    });
  }

  /* =========================================================
     1. MASTER DATA: SPESIFIKASI MATERIAL (KELAS A–D)
     ========================================================= */
  function startMaster(root) {
    var list = [], q = "", div = "";
    function canEdit() { return S.canMaster ? S.canMaster() : S.atLeast("Head"); }
    function load() { list = getMasterList(); }

    function divisions() {
      var m = {}, out = [];
      list.forEach(function (x) { var d = (x.divisi || "LAINNYA").trim(); if (!m[d]) { m[d] = 1; out.push(d); } });
      return out;
    }

    function filtered() {
      var s = q.trim().toLowerCase();
      return list.filter(function (x) {
        if (div && (x.divisi || "LAINNYA") !== div) return false;
        if (!s) return true;
        var hay = [x.divisi, x.material, x.spesifikasi, x.standar, x.parameter, x.kelasA, x.kelasB, x.kelasC, x.kelasD, x.catatan].join(" ").toLowerCase();
        return hay.indexOf(s) >= 0;
      });
    }

    function openEditModal(item) {
      var isNew = !item;
      var cur = item ? S.clone(item) : {
        id: "sm-" + Date.now().toString(36),
        no: list.length + 1,
        divisi: div || "STRUKTUR",
        material: "", spesifikasi: "", standar: "", parameter: "",
        kelasA: "", kelasB: "", kelasC: "", kelasD: "", catatan: "", sumber: ""
      };
      var divs = divisions();
      var body = '<div class="st-form-grid">' +
        '<label>Divisi *<input class="dc-in" data-f="divisi" list="dl-st-div" value="' + esc(cur.divisi) + '" placeholder="Contoh: STRUKTUR"></label>' +
        '<datalist id="dl-st-div">' + divs.map(function (d) { return '<option value="' + esc(d) + '">'; }).join("") + "</datalist>" +
        '<label>Nama Material / Item *<input class="dc-in" data-f="material" value="' + esc(cur.material) + '" placeholder="Contoh: Besi beton ulir D16"></label>' +
        '<label class="st-full">Contoh Spesifikasi Teknis (untuk RKS)<textarea class="dc-in" data-f="spesifikasi" rows="2">' + esc(cur.spesifikasi) + "</textarea></label>" +
        '<label>Standar Acuan (SNI / ASTM / JIS)<input class="dc-in" data-f="standar" value="' + esc(cur.standar) + '"></label>' +
        '<label>Parameter Mutu Kunci (cek lapangan)<input class="dc-in" data-f="parameter" value="' + esc(cur.parameter) + '"></label>' +
        '<label>KELAS A — Premium / Acuan<textarea class="dc-in" data-f="kelasA" rows="2">' + esc(cur.kelasA) + "</textarea></label>" +
        '<label>KELAS B — Menengah-Atas<textarea class="dc-in" data-f="kelasB" rows="2">' + esc(cur.kelasB) + "</textarea></label>" +
        '<label>KELAS C — Ekonomis (Masih Standar)<textarea class="dc-in" data-f="kelasC" rows="2">' + esc(cur.kelasC) + "</textarea></label>" +
        '<label>KELAS D — Minimum / RED FLAG (Tolak)<textarea class="dc-in" data-f="kelasD" rows="2">' + esc(cur.kelasD) + "</textarea></label>" +
        '<label class="st-full">Catatan &amp; Uji Penerimaan<textarea class="dc-in" data-f="catatan" rows="2">' + esc(cur.catatan) + "</textarea></label>" +
        "</div>";

      DAUI.modal({
        title: isNew ? "Tambah Master Spesifikasi Material" : "Sunting: " + cur.material,
        xl: true,
        dismiss: null,
        body: body,
        buttons: [
          { label: "Batal", value: null },
          { label: isNew ? "Simpan Material" : "Simpan Perubahan", primary: true, value: function (w) {
            var g = function (k) { var el = $('[data-f="' + k + '"]', w); return el ? el.value.trim() : ""; };
            if (!g("divisi") || !g("material")) {
              tell("Divisi dan Nama Material wajib diisi.");
              return undefined;
            }
            ["divisi", "material", "spesifikasi", "standar", "parameter", "kelasA", "kelasB", "kelasC", "kelasD", "catatan"].forEach(function (k) {
              cur[k] = g(k);
            });
            return cur;
          } }
        ]
      }).then(function (res) {
        if (!res) return;
        if (isNew) {
          list.push(res);
        } else {
          var idx = list.findIndex(function (x) { return x.id === res.id; });
          if (idx >= 0) list[idx] = res;
        }
        list.forEach(function (x, i) { x.no = i + 1; });
        if (saveMasterList(list)) {
          toast(isNew ? "Material ditambahkan ke Master Spesifikasi." : "Master Spesifikasi diperbarui.", "ok");
          render();
        } else {
          tell("Gagal menyimpan (hanya Head / CEO yang dapat mengubah Master Data).");
        }
      });
    }

    function exportXlsx(asCsv) {
      if (!IM()) return;
      var rows = [["No", "Divisi", "Material / Item", "Contoh Spesifikasi Teknis (RKS)", "Standar Acuan", "Parameter Mutu Kunci", "Kelas A (Premium)", "Kelas B (Menengah-Atas)", "Kelas C (Ekonomis)", "Kelas D (Minimum / Red Flag)", "Catatan & Uji Penerimaan"]];
      list.forEach(function (x, i) {
        rows.push([i + 1, x.divisi, x.material, x.spesifikasi, x.standar, x.parameter, x.kelasA, x.kelasB, x.kelasC, x.kelasD, x.catatan]);
      });
      var base = "master-spesifikasi-material-" + S.today();
      if (asCsv) IM().download(base + ".csv", IM().csv(rows));
      else IM().xlsx(base + ".xlsx", [{ name: "Matriks Merek A-D", rows: rows, widths: [6, 26, 32, 48, 28, 34, 30, 30, 30, 34, 36] }]);
    }

    function render() {
      var ed = canEdit(), divs = divisions(), rows = filtered();
      var h = '<div class="st-kpis">' +
        '<div class="st-kpi"><span>Total Referensi Material</span><strong>' + nf(list.length) + "</strong></div>" +
        '<div class="st-kpi"><span>Divisi Pekerjaan</span><strong>' + nf(divs.length) + "</strong></div>" +
        '<div class="st-kpi"><span>Klasifikasi Mutu</span><strong>Kelas A – D</strong></div>' +
        '<div class="st-kpi"><span>Status Pustaka</span><strong>' + (isMasterEdited() ? "Tersimpan di Server" : "Referensi Bawaan") + "</strong></div>" +
        "</div>";

      h += '<div class="st-bar">' +
        '<div class="st-bar__group">' +
          '<input type="search" class="dc-in dc-q" data-st="q" placeholder="Cari material, merek (KS, TOTO, Dulux…), standar SNI…" value="' + esc(q) + '" style="min-width:280px">' +
          '<span class="muted small">' + nf(rows.length) + " dari " + nf(list.length) + " material</span>" +
        "</div>" +
        '<div class="st-bar__group">' +
          (ed ? '<button type="button" class="btn btn--primary btn--sm" data-act="add">+ Tambah Material</button>' : '<span class="muted small">Hanya Head &amp; CEO yang dapat menyunting Master Data.</span>') +
          '<button type="button" class="btn btn--sm" data-act="print">Cetak / PDF Katalog</button>' +
          '<button type="button" class="btn btn--sm" data-act="xlsx">Ekspor Excel</button>' +
          '<button type="button" class="btn btn--sm" data-act="csv">Ekspor CSV</button>' +
          (ed && isMasterEdited() ? '<button type="button" class="btn btn--sm" data-act="reset">Reset ke Bawaan (70)</button>' : "") +
        "</div></div>";

      h += '<div class="st-pills">' +
        '<button type="button" class="st-pill' + (!div ? " is-on" : "") + '" data-act="div" data-v="">Semua Divisi (' + nf(list.length) + ")</button>" +
        divs.map(function (d) {
          var cnt = list.filter(function (x) { return (x.divisi || "LAINNYA") === d; }).length;
          return '<button type="button" class="st-pill' + (div === d ? " is-on" : "") + '" data-act="div" data-v="' + esc(d) + '">' + esc(d) + " (" + cnt + ")</button>";
        }).join("") +
        "</div>";

      h += '<div class="st-master-list">';
      if (!rows.length) {
        h += '<p class="fx-emptylist">Tidak ada referensi material yang cocok dengan pencarian.</p>';
      } else {
        rows.forEach(function (x) {
          h += '<article class="st-mcard" data-id="' + esc(x.id) + '">' +
            '<div class="st-mcard__head"><div class="st-mcard__title">' +
              '<span class="st-mcard__div">#' + esc(x.no) + " · " + esc(x.divisi) + "</span>" +
              "<h3>" + esc(x.material) + "</h3>" +
              (x.standar ? '<span class="st-mcard__std"><strong>Standar:</strong> ' + esc(x.standar) + "</span>" : "") +
            "</div>" +
            (ed ? '<div class="st-bar__group"><button type="button" class="btn btn--sm" data-act="edit" data-id="' + esc(x.id) + '">Sunting</button><button type="button" class="btn btn--sm btn--danger" data-act="del" data-id="' + esc(x.id) + '">Hapus</button></div>' : "") +
            "</div>" +
            (x.spesifikasi ? '<p class="st-mcard__rks"><strong>Contoh RKS:</strong> ' + esc(x.spesifikasi) + "</p>" : "") +
            '<div class="st-tiers">' +
              '<div class="st-tier"><div class="st-tier__lbl"><span class="st-cls st-cls--A">A</span> Premium / Acuan</div><div>' + esc(x.kelasA || "—") + "</div></div>" +
              '<div class="st-tier"><div class="st-tier__lbl"><span class="st-cls st-cls--B">B</span> Menengah-Atas</div><div>' + esc(x.kelasB || "—") + "</div></div>" +
              '<div class="st-tier"><div class="st-tier__lbl"><span class="st-cls st-cls--C">C</span> Ekonomis</div><div>' + esc(x.kelasC || "—") + "</div></div>" +
              '<div class="st-tier st-tier--D"><div class="st-tier__lbl"><span class="st-cls st-cls--D">D</span> Minimum / Red Flag</div><div>' + esc(x.kelasD || "—") + "</div></div>" +
            "</div>" +
            (x.parameter || x.catatan ? '<div class="st-mcard__foot">' +
              (x.parameter ? "<span><strong>Parameter Mutu:</strong> " + esc(x.parameter) + "</span>" : "") +
              (x.catatan ? "<span><strong>Uji Penerimaan:</strong> " + esc(x.catatan) + "</span>" : "") +
            "</div>" : "") +
            "</article>";
        });
      }
      h += "</div>";
      var keepFocus = document.activeElement && document.activeElement.getAttribute("data-st") === "q";
      root.innerHTML = h;
      if (keepFocus) { var qi = $('[data-st="q"]', root); if (qi) { qi.focus(); qi.setSelectionRange(q.length, q.length); } }
    }

    root.addEventListener("input", function (e) {
      if (e.target.getAttribute("data-st") === "q") { q = e.target.value; render(); }
    });
    root.addEventListener("click", function (e) {
      var b = e.target.closest("[data-act]"); if (!b) return;
      var act = b.getAttribute("data-act");
      if (act === "div") { div = b.getAttribute("data-v") || ""; render(); }
      else if (act === "add" && canEdit()) openEditModal(null);
      else if (act === "edit" && canEdit()) {
        var id = b.getAttribute("data-id");
        var hit = list.filter(function (x) { return x.id === id; })[0];
        if (hit) openEditModal(hit);
      } else if (act === "del" && canEdit()) {
        var id2 = b.getAttribute("data-id");
        var hit2 = list.filter(function (x) { return x.id === id2; })[0];
        if (!hit2) return;
        ask('Hapus "' + hit2.material + '" dari Master Spesifikasi Material?', { title: "Hapus Material", okLabel: "Hapus", danger: true }).then(function (ok) {
          if (!ok) return;
          list = list.filter(function (x) { return x.id !== id2; });
          list.forEach(function (x, i) { x.no = i + 1; });
          if (saveMasterList(list)) { toast("Material dihapus dari Master.", "ok"); render(); }
        });
      } else if (act === "reset" && canEdit()) {
        ask("Kembalikan Master Spesifikasi Material ke 70 item referensi bawaan (Kelas A–D)? Perubahan kustom akan terganti.", { title: "Reset Master Spesifikasi", okLabel: "Reset", danger: true }).then(function (ok) {
          if (!ok) return;
          S.resetLib("spek:material");
          load();
          toast("Master Spesifikasi dikembalikan ke referensi bawaan.", "ok");
          render();
        });
      } else if (act === "xlsx") exportXlsx(false);
      else if (act === "csv") exportXlsx(true);
      else if (act === "print") openMasterPrintPreview(filtered(), div || "Semua Divisi");
    });

    S.on("lib", function (e) { if (e && (e.name === "spek:material" || e.name === "*")) { load(); render(); } });
    load(); render();
  }

  /* =========================================================
     2. PERENCANAAN PROYEK: SPESIFIKASI TEKNIK
        Sinkron Uraian Pekerjaan RAB + Material dari AHSP + Kelas A–D
     ========================================================= */
  function startProject(root) {
    var proj = S.current() || "", rab = [], AS = {}, master = [], state = { defaultKelas: "B", items: {} }, q = "", secFlt = "all", statusFlt = "all", collapsedSecs = {}, showNav = true, navQ = "", dirty = false, saveTimer = null;
    function canEdit() { return S.atLeast("Team Leader"); }

    function ahspSetsForProj() {
      var sets = ["PUPR", "DKI", "RABSENDIRI", "DOING", "PROYEK"];
      (S.PSETS || []).forEach(function (k) { if (sets.indexOf(k) < 0) sets.push(k); });
      var o = {};
      sets.forEach(function (k) { o[k] = S.ahsp(k, proj) || {}; });
      return o;
    }

    function load() {
      proj = S.current() || "";
      rab = S.data("rab", proj) || [];
      AS = ahspSetsForProj();
      master = getMasterList();
      var raw = S.data("spektek", proj);
      state = (raw && typeof raw === "object") ? S.clone(raw) : { defaultKelas: "B", items: {} };
      if (!state.items || typeof state.items !== "object") state.items = {};
      if (!state.defaultKelas) state.defaultKelas = "B";
      dirty = false;
    }

    function saveNow(showToast) {
      clearTimeout(saveTimer);
      if (!canEdit()) return;
      if (S.setData("spektek", state, proj)) {
        dirty = false;
        updateSaveBar();
        if (showToast) toast("Spesifikasi Teknik disimpan.", "ok");
      }
    }
    function markDirty() {
      dirty = true;
      updateSaveBar();
      clearTimeout(saveTimer);
      saveTimer = setTimeout(function () { saveNow(false); }, 900);
    }
    function updateSaveBar() {
      var stEl = $("[data-st-status]", root);
      var btn = $('[data-act="save"]', root);
      if (stEl) stEl.textContent = dirty ? "Ada perubahan belum tersimpan…" : "Tersimpan otomatis";
      if (btn) btn.disabled = !dirty;
    }

    function ahspOfItem(it) {
      var rSet = it.ahspSet || "PUPR";
      if (it.ahsp && AS[rSet] && AS[rSet][it.ahsp]) return { set: rSet, code: it.ahsp, data: AS[rSet][it.ahsp] };
      if (it.ahsp && AS.PUPR && AS.PUPR[it.ahsp]) return { set: "PUPR", code: it.ahsp, data: AS.PUPR[it.ahsp] };
      var pSet = it.ahspRapSet || "DOING";
      var pCode = it.ahspRap || it.ahsp;
      if (pCode && AS[pSet] && AS[pSet][pCode]) return { set: pSet, code: pCode, data: AS[pSet][pCode] };
      return null;
    }

    function materialsOfItem(it) {
      var out = [], seen = {};
      var ah = ahspOfItem(it);
      if (ah && ah.data && Array.isArray(ah.data.groups)) {
        ah.data.groups.forEach(function (g) {
          if (C.dhspGroup(g.name) !== "bahan") return;
          (g.rows || []).forEach(function (r) {
            var k = (r.code || r.name || "").trim();
            if (!k || seen[k]) return;
            seen[k] = 1;
            out.push({ key: k, code: r.code || "", name: r.name || k, unit: r.unit || "", koef: +r.koef || 0, source: "ahsp", ahspCode: ah.code });
          });
        });
      }
      var rec = state.items[it.wbs];
      if (rec && Array.isArray(rec.manualMats)) {
        rec.manualMats.forEach(function (m) {
          if (m && m.key && !seen[m.key]) {
            seen[m.key] = 1;
            out.push({ key: m.key, code: "Manual", name: m.name || "Material tambahan", unit: m.unit || "", koef: 0, source: "manual" });
          }
        });
      }
      return out;
    }

    function ensureRec(wbs) {
      if (!state.items[wbs]) state.items[wbs] = { note: "", materials: {}, manualMats: [] };
      if (!state.items[wbs].materials) state.items[wbs].materials = {};
      if (!Array.isArray(state.items[wbs].manualMats)) state.items[wbs].manualMats = [];
      return state.items[wbs];
    }

    function getMatSpec(it, mat) {
      var rec = state.items[it.wbs] || {};
      var ms = (rec.materials || {})[mat.key];
      if (ms) return ms;
      var sug = suggestRef(mat.name, master);
      return {
        refId: sug ? sug.id : "",
        kelas: "",
        merek: "",
        spec: "",
        standar: sug ? (sug.standar || "") : "",
        suggested: !!sug
      };
    }

    function refById(id) {
      if (!id) return null;
      for (var i = 0; i < master.length; i++) if (master[i].id === id) return master[i];
      return null;
    }

    function refOptionsHtml(selectedId) {
      var byDiv = {}, divs = [];
      master.forEach(function (x) {
        var d = x.divisi || "LAINNYA";
        if (!byDiv[d]) { byDiv[d] = []; divs.push(d); }
        byDiv[d].push(x);
      });
      return '<option value="">— Pilih Referensi Master Material —</option>' +
        divs.map(function (d) {
          return '<optgroup label="' + esc(d) + '">' + byDiv[d].map(function (x) {
            return '<option value="' + esc(x.id) + '"' + (x.id === selectedId ? " selected" : "") + ">" + esc(x.material) + "</option>";
          }).join("") + "</optgroup>";
        }).join("");
    }

    function applyBulkClass(cls) {
      var count = 0;
      state.defaultKelas = cls;
      rab.forEach(function (sec) {
        (sec.subs || []).forEach(function (sub) {
          (sub.items || []).forEach(function (it) {
            var mats = materialsOfItem(it);
            if (!mats.length) return;
            var rec = ensureRec(it.wbs);
            mats.forEach(function (mat) {
              var cur = rec.materials[mat.key] || getMatSpec(it, mat);
              var ref = refById(cur.refId) || suggestRef(mat.name, master);
              cur.refId = ref ? ref.id : (cur.refId || "");
              cur.kelas = cls;
              if (ref) {
                cur.merek = brandsForClass(ref, cls);
                cur.standar = ref.standar || "";
                cur.spec = buildSpecText(ref, cls);
              }
              rec.materials[mat.key] = cur;
              count++;
            });
          });
        });
      });
      markDirty();
      render();
      toast("Kelas " + cls + " diterapkan ke " + nf(count) + " material.", "ok");
    }

    function exportXlsx(asCsv) {
      if (!IM()) return;
      var rows = [["Kategori Pekerjaan", "Sub Kategori", "Kelompok Pekerjaan", "Kode WBS", "Uraian Pekerjaan", "Kode AHSP", "Material (dari AHSP)", "Ref. Master", "Kelas Material", "Merek Acuan", "Standar SNI", "Spesifikasi Teknik"]];
      rab.forEach(function (sec) {
        (sec.subs || []).forEach(function (sub) {
          var subLbl = sub.no !== "-" ? (sub.no + ". " + sub.name) : "";
          (sub.items || []).forEach(function (it) {
            var mats = materialsOfItem(it);
            var rec = state.items[it.wbs] || {};
            var note = rec.note != null && rec.note !== "" ? rec.note : (it.spec || "");
            if (!mats.length) {
              rows.push([sec.no + ". " + sec.name, subLbl, it.group || "", it.wbs, nm(it), it.ahsp || "", "(Belum ada material AHSP)", "", "", "", "", note]);
              return;
            }
            mats.forEach(function (mat) {
              var ms = getMatSpec(it, mat);
              var ref = refById(ms.refId);
              rows.push([
                sec.no + ". " + sec.name, subLbl, it.group || "", it.wbs, nm(it), it.ahsp || "",
                mat.name, ref ? ref.material : "",
                ms.kelas ? "Kelas " + ms.kelas : "",
                ms.merek || "", ms.standar || "", ms.spec || note
              ]);
            });
          });
        });
      });
      var base = "spesifikasi-teknik-" + (proj || "proyek").toLowerCase() + "-" + S.today();
      if (asCsv) IM().download(base + ".csv", IM().csv(rows));
      else IM().xlsx(base + ".xlsx", [{ name: "Spesifikasi Teknik", rows: rows, widths: [26, 28, 28, 12, 36, 12, 28, 28, 12, 28, 24, 52] }]);
    }

    function render() {
      var ro = !canEdit(), s = q.trim().toLowerCase();
      var totalWork = 0, totalMats = 0, filledMats = 0, clsCount = { A: 0, B: 0, C: 0, D: 0, K: 0 };
      rab.forEach(function (sec) {
        (sec.subs || []).forEach(function (sub) {
          (sub.items || []).forEach(function (it) {
            totalWork++;
            var mats = materialsOfItem(it);
            mats.forEach(function (m) {
              totalMats++;
              var ms = getMatSpec(it, m);
              if (ms.kelas) { filledMats++; if (clsCount[ms.kelas] != null) clsCount[ms.kelas]++; }
              else if (ms.spec) filledMats++;
            });
          });
        });
      });

      var h = '<div class="st-bar">' +
        '<div class="st-bar__group">' +
          '<strong class="small" data-st-status>' + (dirty ? "Ada perubahan belum tersimpan…" : "Tersimpan otomatis") + "</strong>" +
          (!ro ? '<button type="button" class="btn btn--primary btn--sm" data-act="save"' + (dirty ? "" : " disabled") + ">Simpan sekarang</button>" : "") +
          '<a class="btn btn--sm" href="../../data/spesifikasi/">Kelola Master Spesifikasi (Kelas A–D) ↗</a>' +
        "</div>" +
        '<div class="st-bar__group">' +
          '<button type="button" class="btn btn--sm" data-act="print">Pratinjau &amp; Cetak PDF</button>' +
          (!ro ? '<a class="btn btn--primary btn--sm" href="#SPK:new" data-act="newdoc">Buat Dokumen SPK (Persetujuan &amp; PDF)</a>' : "") +
          '<button type="button" class="btn btn--sm" data-act="xlsx">Ekspor Excel</button>' +
          '<button type="button" class="btn btn--sm" data-act="csv">Ekspor CSV</button>' +
        "</div></div>";

      h += '<div class="st-kpis">' +
        '<div class="st-kpi"><span>Pekerjaan (Sinkron RAB)</span><strong>' + nf(totalWork) + "</strong></div>" +
        '<div class="st-kpi"><span>Material Terdeteksi (AHSP)</span><strong>' + nf(totalMats) + "</strong></div>" +
        '<div class="st-kpi"><span>Sudah Terspesifikasi</span><strong>' + nf(filledMats) + " / " + nf(totalMats) + "</strong></div>" +
        '<div class="st-kpi"><span>Distribusi Kelas</span><strong style="font-size:14px">' +
          '<span class="st-cls st-cls--A">A:' + clsCount.A + '</span> ' +
          '<span class="st-cls st-cls--B">B:' + clsCount.B + '</span> ' +
          '<span class="st-cls st-cls--C">C:' + clsCount.C + '</span> ' +
          '<span class="st-cls st-cls--D">D:' + clsCount.D + "</span>" +
        "</strong></div></div>";

      var allSecKeys = rab.map(function (sec) { return String(sec.no || ""); });
      var allCollapsed = allSecKeys.length > 0 && allSecKeys.every(function (k) { return !!collapsedSecs[k]; });
      var secFilterOpts = '<option value="all">Semua Kategori (' + rab.length + ')</option>' + rab.map(function (sec) {
        return '<option value="' + esc(sec.no) + '"' + (secFlt === String(sec.no) ? " selected" : "") + ">" + esc(sec.no + ". " + sec.name) + "</option>";
      }).join("");

      function buildSpekNavHtml() {
        var nq = navQ.trim().toLowerCase(), nh = "";
        rab.forEach(function (sec) {
          var sk = String(sec.no || ""), secCnt = 0, secBody = "";
          (sec.subs || []).forEach(function (sub) {
            var subCnt = 0, subBody = "", lastG = "";
            (sub.items || []).forEach(function (it) {
              var gName = String(it.group || "").trim();
              if (nq && (it.wbs + " " + nm(it) + " " + gName + " " + (sub.name || "") + " " + sec.name).toLowerCase().indexOf(nq) < 0) return;
              subCnt++; secCnt++;
              if (gName !== lastG) {
                lastG = gName;
                if (gName) subBody += '<button type="button" class="dc-np-grp" data-act="jump-wbs" data-sec="' + esc(sk) + '" data-wbs="' + esc(it.wbs) + '"><span>▸ ' + esc(gName) + '</span></button>';
              }
              subBody += '<button type="button" class="dc-np-item" data-act="jump-wbs" data-sec="' + esc(sk) + '" data-wbs="' + esc(it.wbs) + '" title="' + esc(it.wbs + " — " + nm(it)) + '">' +
                '<span class="dc-np-wbs">' + esc(it.wbs) + '</span><span class="dc-np-nm">' + esc(nm(it)) + '</span></button>';
            });
            if (subCnt) {
              if (sub.no && sub.no !== "-") secBody += '<button type="button" class="dc-np-sub" data-act="jump-sec" data-sec="' + esc(sk) + '"><span>' + esc(sub.no + ". " + (sub.name || "")) + '</span><span class="muted">' + subCnt + '</span></button>';
              secBody += subBody;
            }
          });
          if (nq && !secCnt) return;
          nh += '<button type="button" class="dc-np-sec" data-act="jump-sec" data-sec="' + esc(sk) + '"><span>' + esc(sec.no + ". " + sec.name) + '</span><span class="muted">' + secCnt + '</span></button>' + secBody;
        });
        return nh || '<p class="muted small" style="padding:10px;text-align:center">Tidak ada pekerjaan cocok.</p>';
      }

      h += '<div class="st-bar">' +
        '<div class="st-bar__group">' +
          '<input type="search" class="dc-in dc-q" data-st="q" placeholder="Cari WBS, kelompok, uraian pekerjaan, atau material…" value="' + esc(q) + '" style="min-width:210px">' +
          '<select class="dc-in" data-st="sec" aria-label="Filter kategori">' + secFilterOpts + "</select>" +
          '<select class="dc-in" data-st="status" aria-label="Filter status pengisian">' +
            '<option value="all"' + (statusFlt === "all" ? " selected" : "") + ">Semua Status</option>" +
            '<option value="todo"' + (statusFlt === "todo" ? " selected" : "") + ">Belum Diisi</option>" +
            '<option value="done"' + (statusFlt === "done" ? " selected" : "") + ">Sudah Diisi</option>" +
            '<option value="A"' + (statusFlt === "A" ? " selected" : "") + ">Kelas A</option>" +
            '<option value="B"' + (statusFlt === "B" ? " selected" : "") + ">Kelas B</option>" +
            '<option value="C"' + (statusFlt === "C" ? " selected" : "") + ">Kelas C</option>" +
            '<option value="D"' + (statusFlt === "D" ? " selected" : "") + ">Kelas D (Red Flag)</option>" +
          "</select>" +
          (rab.length ? '<button type="button" class="btn btn--sm" data-act="toggle-nav">' + (showNav ? "Sembunyikan Nav" : "☰ Tampilkan Nav") + "</button>" : "") +
          (rab.length ? '<button type="button" class="btn btn--sm" data-act="toggle-all-secs">' + (allCollapsed ? "▾ Buka Semua" : "▴ Tutup Semua") + "</button>" : "") +
        "</div>" +
        (!ro && totalMats ? '<div class="st-bar__group"><span class="muted small">Kelas massal:</span><div class="st-cls-pick">' +
          ["A", "B", "C", "D"].map(function (c) {
            return '<button type="button" class="st-cls-btn" data-act="bulk" data-cls="' + c + '" title="Terapkan Kelas ' + c + ' ke seluruh material">Kelas ' + c + "</button>";
          }).join("") +
        "</div></div>" : "") +
        "</div>";

      if (!rab.length) {
        h += '<p class="fx-emptylist">Belum ada uraian pekerjaan di RAB proyek ini. Tambahkan pekerjaan di <a href="../rab/">halaman RAB</a> terlebih dahulu — daftar pekerjaan di sini otomatis tersinkron.</p>';
      } else {
        h += '<div class="st-shell' + (showNav ? "" : " is-no-nav") + '">' +
          '<aside class="st-navpane" aria-label="Navigasi Spesifikasi Teknik">' +
            '<div class="st-navpane__head">' +
              '<strong><span>Navigasi Spektek</span><span class="muted">' + nf(totalWork) + ' item</span></strong>' +
              '<input type="search" class="dc-navpane__q" data-st="navq" placeholder="Lompat ke pekerjaan…" value="' + esc(navQ) + '">' +
            '</div>' +
            '<div class="st-navpane__list" data-st-navlist>' + buildSpekNavHtml() + '</div>' +
          '</aside>' +
          '<div class="st-main">';
        var shownSecs = 0;
        rab.forEach(function (sec) {
          var secKey = String(sec.no || "");
          if (secFlt !== "all" && secKey !== secFlt) return;
          var secInner = "", secWorkCnt = 0, secMatCnt = 0, secFilledCnt = 0;
          (sec.subs || []).forEach(function (sub) {
            var subInner = "", lastG = "";
            (sub.items || []).forEach(function (it) {
              var mats = materialsOfItem(it);
              var gName = String(it.group || "").trim();
              if (s) {
                var hay = (it.wbs + " " + gName + " " + nm(it) + " " + mats.map(function (m) { return m.name; }).join(" ")).toLowerCase();
                if (hay.indexOf(s) < 0) return;
              }
              if (statusFlt !== "all") {
                var matSpecs = mats.map(function (m) { return getMatSpec(it, m); });
                var anyFilled = matSpecs.some(function (ms) { return !!(ms.kelas || ms.spec); });
                var allFilled = mats.length > 0 && matSpecs.every(function (ms) { return !!(ms.kelas || ms.spec); });
                if (statusFlt === "todo" && allFilled) return;
                if (statusFlt === "done" && !anyFilled) return;
                if (["A", "B", "C", "D"].indexOf(statusFlt) >= 0 && !matSpecs.some(function (ms) { return ms.kelas === statusFlt; })) return;
              }
              secWorkCnt++;
              mats.forEach(function (m) {
                secMatCnt++;
                var ms0 = getMatSpec(it, m);
                if (ms0.kelas || ms0.spec) secFilledCnt++;
              });
              if (gName !== lastG) {
                lastG = gName;
                if (gName) subInner += '<div class="st-grphead"><span>▸ ' + esc(gName) + "</span></div>";
              }
              var rec = state.items[it.wbs] || {};
              var legacyNote = (rec.note != null && rec.note !== "") ? rec.note : (it.spec || "");
              var ah = ahspOfItem(it);

              subInner += '<div class="st-work" data-wbs="' + esc(it.wbs) + '">' +
                '<div class="st-work__head">' +
                  '<span class="dc-rab-wbs">' + esc(it.wbs) + "</span>" +
                  '<span class="st-work__name">' + esc(nm(it)) + "</span>" +
                  '<div class="st-work__meta">' +
                    (ah ? '<a class="badge badge--neutral" href="../ahsp/#' + esc(ah.set) + ":" + encodeURIComponent(ah.code) + '" title="Buka analisa AHSP">AHSP ' + esc(ah.code) + "</a>" : '<span class="badge badge--warn">Belum pilih AHSP</span>') +
                    (!ro ? '<button type="button" class="btn btn--sm" data-act="addmat" data-wbs="' + esc(it.wbs) + '">+ Material manual</button>' : "") +
                  "</div>" +
                "</div>";

              if (legacyNote && !mats.length) {
                subInner += '<label class="st-mat__field"><span>Spesifikasi Umum Pekerjaan</span>' +
                  (ro ? '<p class="small">' + esc(legacyNote) + "</p>" : '<textarea class="dc-in" rows="2" data-wnote="' + esc(it.wbs) + '" placeholder="Tulis spesifikasi teknis pekerjaan…">' + esc(legacyNote) + "</textarea>") +
                  "</label>";
              }

              if (!mats.length) {
                subInner += '<div class="st-work__empty"><span>Belum ada komponen <strong>Bahan / Material</strong> dari AHSP untuk pekerjaan ini.</span>' +
                  '<span class="small">' + (ah ? 'Tambahkan komponen Bahan di <a href="../ahsp/#' + esc(ah.set) + ":" + encodeURIComponent(ah.code) + '">AHSP ' + esc(ah.code) + "</a> atau klik <strong>+ Material manual</strong>." : 'Pilih kode AHSP di <a href="../rab/">RAB</a> atau klik <strong>+ Material manual</strong>.') + "</span></div>";
              } else {
                subInner += '<div class="st-mat-list">';
                mats.forEach(function (mat) {
                  var ms = getMatSpec(it, mat);
                  var ref = refById(ms.refId);
                  var activeCls = ms.kelas || "";
                  var isRedFlag = activeCls === "D";
                  var brandsPreview = ref && activeCls && activeCls !== "K" ? brandsForClass(ref, activeCls) : "";

                  subInner += '<div class="st-mat" data-wbs="' + esc(it.wbs) + '" data-mkey="' + esc(mat.key) + '">' +
                    '<div class="st-mat__row1">' +
                      '<div class="st-mat__name"><strong>' + esc(mat.name) + '</strong><span>' + (mat.source === "ahsp" ? "Dari AHSP " + esc(mat.ahspCode) + (mat.code ? " · " + esc(mat.code) : "") + (mat.unit ? " (" + esc(mat.unit) + ")" : "") : "Material manual") +
                      (mat.source === "manual" && !ro ? ' · <button type="button" class="dc-x" data-act="delmat" data-wbs="' + esc(it.wbs) + '" data-mkey="' + esc(mat.key) + '" title="Hapus material manual">×</button>' : "") + "</span></div>" +
                      '<label class="st-mat__field"><span>Referensi Master Material' + (ms.suggested && !((rec.materials || {})[mat.key]) ? ' <em style="font-weight:400">(disarankan)</em>' : "") + "</span>" +
                        (ro ? '<span class="small">' + esc(ref ? ref.material : "—") + "</span>" : '<select class="dc-in" data-mf="refId">' + refOptionsHtml(ms.refId) + "</select>") +
                      "</label>" +
                      '<div class="st-mat__field"><span>Kelas Material (A–D)</span>' +
                        (ro ? (activeCls ? '<span class="st-cls st-cls--' + esc(activeCls) + '">Kelas ' + esc(activeCls) + "</span>" : '<span class="muted small">Belum dipilih</span>')
                          : '<div class="st-cls-pick">' + CLASSES.map(function (c) {
                              return '<button type="button" class="st-cls-btn' + (activeCls === c.k ? " is-on" : "") + '" data-act="setcls" data-cls="' + c.k + '" title="' + esc(c.label + " — " + c.sub) + '">' + (c.k === "K" ? "Kustom" : c.k) + "</button>";
                            }).join("") + "</div>") +
                      "</div>" +
                    "</div>";

                  if (ref && (brandsPreview || ref.standar || ref.parameter)) {
                    subInner += '<div class="st-mat__hint' + (isRedFlag ? " st-mat__hint--warn" : "") + '">' +
                      (activeCls && activeCls !== "K" ? '<span class="st-cls st-cls--' + esc(activeCls) + '" style="margin-right:6px">' + (isRedFlag ? "RED FLAG / MIN" : "KELAS " + esc(activeCls)) + "</span>" : "") +
                      (brandsPreview ? "<strong>Acuan:</strong> " + esc(brandsPreview) + " " : "") +
                      (ref.standar ? " · <strong>Standar:</strong> " + esc(ref.standar) : "") +
                      (ref.parameter ? "<br><strong>Cek Lapangan:</strong> " + esc(ref.parameter) : "") +
                      "</div>";
                  }

                  subInner += '<div class="st-mat__row2">' +
                    '<label class="st-mat__field"><span>Merek / Produk Terpilih</span>' +
                      (ro ? '<span class="small">' + esc(ms.merek || "—") + "</span>" : '<input class="dc-in" data-mf="merek" value="' + esc(ms.merek || "") + '" placeholder="Merek terpilih / setara…">') +
                    "</label>" +
                    '<label class="st-mat__field"><span>Spesifikasi Teknik (RKS)</span>' +
                      (ro ? '<span class="small">' + esc(ms.spec || "—") + "</span>" : '<textarea class="dc-in" rows="2" data-mf="spec" placeholder="Isi spesifikasi teknis material (otomatis terisi saat memilih Kelas A–D)…">' + esc(ms.spec || "") + "</textarea>") +
                    "</label>" +
                  "</div></div>";
                });
                subInner += "</div>";
              }
              subInner += "</div>";
            });
            if (subInner) {
              if (sub.no !== "-") secInner += '<div class="st-subhead"><span>' + esc(sub.no) + ".</span><span>" + esc(sub.name) + "</span></div>";
              secInner += subInner;
            }
          });
          if (secInner) {
            shownSecs++;
            var isCol = !!collapsedSecs[secKey];
            h += '<section class="st-sec' + (isCol ? " is-collapsed" : "") + '" id="st-sec-' + esc(secKey) + '">' +
              '<button type="button" class="st-sechead" data-act="toggle-sec" data-sec="' + esc(secKey) + '">' +
                '<strong>' + (isCol ? "▸ " : "▾ ") + esc(sec.no) + ". " + esc(sec.name) + '</strong>' +
                '<span class="st-sechead__meta">' +
                  '<span>' + secWorkCnt + ' pekerjaan</span>' +
                  '<span class="badge ' + (secMatCnt > 0 && secFilledCnt === secMatCnt ? "badge--ok" : "badge--neutral") + '">' + secFilledCnt + '/' + secMatCnt + ' material terisi</span>' +
                '</span>' +
              '</button>' +
              '<div class="st-secbody">' + secInner + '</div>' +
            '</section>';
          }
        });
        if (!shownSecs) h += '<p class="fx-emptylist">Tidak ada pekerjaan atau material yang cocok dengan filter / pencarian.</p>';
        h += '</div></div>';
      }

      var actEl = document.activeElement;
      var keepFocus = actEl && (actEl.getAttribute("data-st") === "q" || actEl.getAttribute("data-st") === "navq") ? actEl.getAttribute("data-st") : "";
      root.innerHTML = h;
      if (keepFocus) {
        var qi = $('[data-st="' + keepFocus + '"]', root);
        if (qi) { qi.focus(); var val = qi.value || ""; try { qi.setSelectionRange(val.length, val.length); } catch (e) {} }
      }
    }

    root.addEventListener("input", function (e) {
      var t = e.target;
      if (t.getAttribute("data-st") === "q") { q = t.value; render(); return; }
      if (t.getAttribute("data-st") === "navq") { navQ = t.value; render(); return; }
      if (t.hasAttribute("data-wnote")) {
        var wbs = t.getAttribute("data-wnote");
        ensureRec(wbs).note = t.value;
        markDirty();
        return;
      }
      var mf = t.getAttribute("data-mf");
      if (mf === "merek" || mf === "spec") {
        var box = t.closest(".st-mat"); if (!box) return;
        var wbs2 = box.getAttribute("data-wbs"), mk = box.getAttribute("data-mkey");
        var rec = ensureRec(wbs2);
        var cur = rec.materials[mk] || { refId: "", kelas: "K", merek: "", spec: "", standar: "" };
        cur[mf] = t.value;
        rec.materials[mk] = cur;
        markDirty();
      }
    });

    root.addEventListener("change", function (e) {
      var t = e.target;
      var stF = t.getAttribute("data-st");
      if (stF === "sec") { secFlt = t.value; render(); return; }
      if (stF === "status") { statusFlt = t.value; render(); return; }
      if (t.getAttribute("data-mf") === "refId") {
        var box = t.closest(".st-mat"); if (!box) return;
        var wbs = box.getAttribute("data-wbs"), mk = box.getAttribute("data-mkey");
        var rec = ensureRec(wbs);
        var cur = rec.materials[mk] || { refId: "", kelas: "", merek: "", spec: "", standar: "" };
        cur.refId = t.value;
        var ref = refById(cur.refId);
        if (ref) {
          cur.standar = ref.standar || "";
          if (!cur.kelas) cur.kelas = state.defaultKelas || "B";
          if (cur.kelas !== "K") {
            cur.merek = brandsForClass(ref, cur.kelas);
            cur.spec = buildSpecText(ref, cur.kelas);
          }
        }
        rec.materials[mk] = cur;
        markDirty();
        render();
      }
    });

    root.addEventListener("click", function (e) {
      var b = e.target.closest("[data-act]"); if (!b) return;
      var act = b.getAttribute("data-act");
      if (act === "toggle-nav") { showNav = !showNav; render(); return; }
      if (act === "toggle-sec") {
        var sk = b.getAttribute("data-sec");
        collapsedSecs[sk] = !collapsedSecs[sk];
        render();
        return;
      }
      if (act === "toggle-all-secs") {
        var keys = rab.map(function (sec) { return String(sec.no || ""); });
        var anyOpen = keys.some(function (k) { return !collapsedSecs[k]; });
        keys.forEach(function (k) { collapsedSecs[k] = anyOpen; });
        render();
        return;
      }
      if (act === "jump-sec") {
        var jsk = b.getAttribute("data-sec");
        if (secFlt !== "all" && secFlt !== jsk) secFlt = "all";
        collapsedSecs[jsk] = false;
        render();
        var el = document.getElementById("st-sec-" + jsk);
        if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      if (act === "jump-wbs") {
        var jsk2 = b.getAttribute("data-sec"), jw = b.getAttribute("data-wbs");
        if (secFlt !== "all" && secFlt !== jsk2) secFlt = "all";
        if (statusFlt !== "all") statusFlt = "all";
        collapsedSecs[jsk2] = false;
        render();
        $$(".st-work.is-hl", root).forEach(function (x) { x.classList.remove("is-hl"); });
        var wEl = $('.st-work[data-wbs="' + (window.CSS && CSS.escape ? CSS.escape(jw) : jw) + '"]', root);
        if (wEl) { wEl.classList.add("is-hl"); wEl.scrollIntoView({ behavior: "smooth", block: "center" }); }
        return;
      }
      if (act === "save") { saveNow(true); return; }
      if (act === "newdoc") { saveNow(false); return; }
      if (act === "xlsx") { saveNow(false); exportXlsx(false); return; }
      if (act === "csv") { saveNow(false); exportXlsx(true); return; }
      if (act === "print") { saveNow(false); openSpekPrintPreview(snapSpek(proj)); return; }
      if (act === "bulk" && canEdit()) {
        var cls = b.getAttribute("data-cls");
        ask("Terapkan material Kelas " + cls + " ke seluruh material yang cocok dengan referensi Master? (Spesifikasi teknis material akan diperbarui mengikuti Kelas " + cls + ")", { title: "Terapkan Kelas " + cls + " Massal", okLabel: "Terapkan" }).then(function (ok) {
          if (ok) applyBulkClass(cls);
        });
        return;
      }
      if (act === "setcls" && canEdit()) {
        var box = b.closest(".st-mat"); if (!box) return;
        var wbs = box.getAttribute("data-wbs"), mk = box.getAttribute("data-mkey"), cls2 = b.getAttribute("data-cls");
        var rec = ensureRec(wbs);
        var cur = rec.materials[mk] || {};
        var refSel = $('[data-mf="refId"]', box);
        cur.refId = cur.refId || (refSel ? refSel.value : "");
        cur.kelas = cls2;
        var ref = refById(cur.refId);
        if (ref && cls2 !== "K") {
          cur.merek = brandsForClass(ref, cls2);
          cur.standar = ref.standar || "";
          cur.spec = buildSpecText(ref, cls2);
        }
        rec.materials[mk] = cur;
        markDirty();
        render();
        return;
      }
      if (act === "addmat" && canEdit()) {
        var wbs3 = b.getAttribute("data-wbs");
        DAUI.prompt("Nama material untuk pekerjaan " + wbs3 + " (mis. Beton Ready Mix K-300, Cat Tembok Eksterior):", { title: "Tambah Material Manual", okLabel: "Tambahkan", required: true }).then(function (val) {
          if (!val || !val.trim()) return;
          var rec = ensureRec(wbs3);
          var key = "man-" + Date.now().toString(36);
          rec.manualMats.push({ key: key, name: val.trim(), unit: "" });
          markDirty();
          render();
        });
        return;
      }
      if (act === "delmat" && canEdit()) {
        var wbs4 = b.getAttribute("data-wbs"), mk4 = b.getAttribute("data-mkey");
        var rec4 = ensureRec(wbs4);
        rec4.manualMats = rec4.manualMats.filter(function (m) { return m.key !== mk4; });
        delete rec4.materials[mk4];
        markDirty();
        render();
      }
    });

    window.addEventListener("beforeunload", function () { if (dirty) saveNow(false); });
    window.addEventListener("da:before-project-switch", function () { if (dirty) saveNow(false); });
    S.on("data", function (e) { if (e && (e.key === "rab" || e.key === "spektek" || e.undo)) { load(); render(); } });
    S.on("lib", function (e) { if (e && (e.name === "spek:material" || e.name === "*")) { load(); render(); } });
    load(); render();
    return { flush: function () { if (dirty) saveNow(false); } };
  }

  var started = false;
  function init() {
    var host = $("[data-spek]"); if (!host || started) return; started = true;
    var root = $("[data-spek-root]", host) || host;
    var mode = host.getAttribute("data-spek");
    if (mode === "master") {
      startMaster(root);
      return;
    }
    var mod = startProject(root);
    host.addEventListener("click", function (e) { if (e.target.closest(".dc-docs [data-act]") && mod && mod.flush) mod.flush(); }, true);
    function route() {
      var isDoc = /^#SPK:/.test(location.hash || "");
      host.classList.toggle("dc-editing", isDoc);
      if (isDoc && mod && mod.flush) mod.flush();
    }
    window.addEventListener("hashchange", route);
    route();
  }
  document.addEventListener("DOMContentLoaded", function () { S.ready().then(init); });
  if (document.readyState !== "loading") S.ready().then(init);
})();
