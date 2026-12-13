/* =========================================================
   do/ing architecture — Spesifikasi Teknik Proyek & Master Spesifikasi Material (Kelas A–D)
   - Mode master (data-spek="master") : Master Data > Spesifikasi Material (spek:material)
   - Mode proyek (data-spek="proyek") : Perencanaan > Spesifikasi Teknik (sinkron RAB + material AHSP)
   ========================================================= */
(function () {
  "use strict";
  var S = window.DAStore, F = S.fmt, esc = F.esc, C = window.DACalc;
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function IM() { return window.DAImport; }
  function toast(m, k) { if (window.DAUI && DAUI.toast) DAUI.toast(m, k || "info"); }
  function ask(m, o) { return window.DAUI && DAUI.confirm ? Promise.resolve(DAUI.confirm(m, o || {})) : Promise.resolve(false); }
  function tell(m, o) { if (window.DAUI && DAUI.alert) return Promise.resolve(DAUI.alert(m, o || {})); toast(m, "info"); return Promise.resolve(); }
  function nf(n) { return F.num(n || 0, 0); }
  function nm(it) { return String((it && it.name) || "").replace(/^-\s*/, ""); }

  var CLASSES = [
    { k: "A", label: "Kelas A", sub: "Premium / Acuan" },
    { k: "B", label: "Kelas B", sub: "Menengah-Atas" },
    { k: "C", label: "Kelas C", sub: "Ekonomis (Standar)" },
    { k: "D", label: "Kelas D", sub: "Minimum / Red Flag" },
    { k: "K", label: "Kustom", sub: "Spesifikasi Khusus" }
  ];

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
    });

    S.on("lib", function (e) { if (e && (e.name === "spek:material" || e.name === "*")) { load(); render(); } });
    load(); render();
  }

  /* =========================================================
     2. PERENCANAAN PROYEK: SPESIFIKASI TEKNIK
        Sinkron Uraian Pekerjaan RAB + Material dari AHSP + Kelas A–D
     ========================================================= */
  function startProject(root) {
    var proj = S.current() || "", rab = [], AS = {}, master = [], state = { defaultKelas: "B", items: {} }, q = "", dirty = false, saveTimer = null;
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
      var rows = [["Seksi", "Kode WBS", "Uraian Pekerjaan", "Kode AHSP", "Material (dari AHSP)", "Ref. Master", "Kelas Material", "Merek Acuan", "Standar SNI", "Spesifikasi Teknik"]];
      rab.forEach(function (sec) {
        (sec.subs || []).forEach(function (sub) {
          (sub.items || []).forEach(function (it) {
            var mats = materialsOfItem(it);
            var rec = state.items[it.wbs] || {};
            var note = rec.note != null && rec.note !== "" ? rec.note : (it.spec || "");
            if (!mats.length) {
              rows.push([sec.no + ". " + sec.name, it.wbs, nm(it), it.ahsp || "", "(Belum ada material AHSP)", "", "", "", "", note]);
              return;
            }
            mats.forEach(function (mat) {
              var ms = getMatSpec(it, mat);
              var ref = refById(ms.refId);
              rows.push([
                sec.no + ". " + sec.name, it.wbs, nm(it), it.ahsp || "",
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
      else IM().xlsx(base + ".xlsx", [{ name: "Spesifikasi Teknik", rows: rows, widths: [24, 12, 36, 12, 28, 28, 12, 28, 24, 52] }]);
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
          '<button type="button" class="btn btn--sm" data-act="xlsx">Ekspor Excel</button>' +
          '<button type="button" class="btn btn--sm" data-act="csv">Ekspor CSV</button>' +
          '<button type="button" class="btn btn--sm" data-act="print">Cetak / PDF RKS</button>' +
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

      h += '<div class="st-bar">' +
        '<div class="st-bar__group">' +
          '<input type="search" class="dc-in dc-q" data-st="q" placeholder="Cari WBS, uraian pekerjaan, atau material…" value="' + esc(q) + '" style="min-width:260px">' +
        "</div>" +
        (!ro && totalMats ? '<div class="st-bar__group"><span class="muted small">Terapkan kelas massal ke semua material:</span><div class="st-cls-pick">' +
          ["A", "B", "C", "D"].map(function (c) {
            return '<button type="button" class="st-cls-btn" data-act="bulk" data-cls="' + c + '" title="Terapkan Kelas ' + c + ' ke seluruh material">Kelas ' + c + "</button>";
          }).join("") +
        "</div></div>" : "") +
        "</div>";

      if (!rab.length) {
        h += '<p class="fx-emptylist">Belum ada uraian pekerjaan di RAB proyek ini. Tambahkan pekerjaan di <a href="../rab/">halaman RAB</a> terlebih dahulu — daftar pekerjaan di sini otomatis tersinkron.</p>';
      } else {
        var shownSecs = 0;
        rab.forEach(function (sec) {
          var secInner = "";
          (sec.subs || []).forEach(function (sub) {
            var subInner = "";
            (sub.items || []).forEach(function (it) {
              var mats = materialsOfItem(it);
              if (s) {
                var hay = (it.wbs + " " + nm(it) + " " + mats.map(function (m) { return m.name; }).join(" ")).toLowerCase();
                if (hay.indexOf(s) < 0) return;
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
            h += '<section class="st-sec"><header class="st-sechead"><strong>' + esc(sec.no) + ". " + esc(sec.name) + "</strong></header>" + secInner + "</section>";
          }
        });
        if (!shownSecs) h += '<p class="fx-emptylist">Tidak ada pekerjaan atau material yang cocok dengan pencarian.</p>';
      }

      var keepFocus = document.activeElement && document.activeElement.getAttribute("data-st") === "q";
      root.innerHTML = h;
      if (keepFocus) { var qi = $('[data-st="q"]', root); if (qi) { qi.focus(); qi.setSelectionRange(q.length, q.length); } }
    }

    root.addEventListener("input", function (e) {
      var t = e.target;
      if (t.getAttribute("data-st") === "q") { q = t.value; render(); return; }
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
      if (act === "save") { saveNow(true); return; }
      if (act === "xlsx") { saveNow(false); exportXlsx(false); return; }
      if (act === "csv") { saveNow(false); exportXlsx(true); return; }
      if (act === "print") { saveNow(false); window.print(); return; }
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
  }

  function init() {
    var host = $("[data-spek]"); if (!host) return;
    var root = $("[data-spek-root]", host) || host;
    var mode = host.getAttribute("data-spek");
    if (mode === "master") startMaster(root);
    else startProject(root);
  }
  document.addEventListener("DOMContentLoaded", function () { S.ready().then(init); });
  if (document.readyState !== "loading") S.ready().then(init);
})();
