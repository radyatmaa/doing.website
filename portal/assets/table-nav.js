/* =========================================================
   do/ing architecture — Universal Table & Category Navigator (DATableNav)
   Otomatis meningkatkan navigasi semua tabel & daftar berkategori di
   seluruh lini Portal (Perencanaan, Konstruksi, Finance, Pengadaan, dll.):
     1) Search bar + penghitung baris di atas tabel (≥ 6 baris)
     2) Hide / Collapse per baris kategori tabel + Tutup/Buka Semua
     3) Floating Nav Panel (Daftar Isi Kategori) + tombol Ke Atas ↑
   ========================================================= */
(function () {
  "use strict";

  var MIN_ROWS = 6;
  var scanTimer = null;
  var fabWrap = null;
  var drawerEl = null;

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function isCategoryRow(tr, colCount) {
    if (!tr || tr.tagName !== "TR") return false;
    var cl = tr.className || "";
    if (/(?:secrow|subrow|d3-sec|d3-sub|d3-grp|cat-row|grp-row|sec-row|group-row|fh-grp)/i.test(cl)) return true;
    if (tr.hasAttribute("data-sec") || tr.hasAttribute("data-cat") || tr.hasAttribute("data-batch-scope")) return true;
    var cells = tr.children;
    if (cells.length === 1 && (+cells[0].getAttribute("colspan") || 1) >= Math.max(3, colCount - 1)) {
      var txt = (cells[0].textContent || "").trim();
      if (txt && txt.length < 140 && !/belum ada|tidak ada|kosong/i.test(txt)) return true;
    }
    return false;
  }

  function rowText(tr) {
    var txt = (tr.textContent || "");
    var inputs = tr.querySelectorAll("input, select, textarea");
    for (var i = 0; i < inputs.length; i++) {
      if (inputs[i].value) txt += " " + inputs[i].value;
    }
    return txt.toLowerCase();
  }

  function enhanceTable(tbl) {
    if (!tbl || tbl.dataset.tnavDone === "1") return;
    if (tbl.hasAttribute("data-no-tnav") || tbl.closest("[data-no-tnav]") || tbl.closest(".report") || tbl.closest(".bv-print-host") || tbl.closest(".modal")) return;
    if (tbl.classList.contains("dc-table--kv") || tbl.classList.contains("report__kv")) return;

    var tbody = tbl.tBodies && tbl.tBodies[0];
    if (!tbody) return;
    var rows = Array.prototype.slice.call(tbody.rows || []);
    if (rows.length < MIN_ROWS) return;

    var wrap = tbl.closest(".table-wrap, .dc-twrap, .rtable-wrap, .bv-tbl-wrap, .fh-tbl-wrap") || tbl.parentElement;
    if (!wrap || !wrap.parentElement) return;
    if (wrap.previousElementSibling && wrap.previousElementSibling.classList && wrap.previousElementSibling.classList.contains("tnav-bar")) {
      tbl.dataset.tnavDone = "1";
      return;
    }

    tbl.dataset.tnavDone = "1";
    var colCount = (tbl.tHead && tbl.tHead.rows[0]) ? tbl.tHead.rows[0].cells.length : 5;

    // Identifikasi baris kategori & kelompokkan baris anak di bawahnya
    var catGroups = [];
    var currentGrp = null;
    rows.forEach(function (tr) {
      if (isCategoryRow(tr, colCount)) {
        currentGrp = { header: tr, children: [], collapsed: false };
        catGroups.push(currentGrp);
        tr.classList.add("tnav-cat-row");
        var firstCell = tr.cells[0];
        if (firstCell && !firstCell.querySelector(".tnav-chev")) {
          var chev = document.createElement("span");
          chev.className = "tnav-chev";
          chev.textContent = "▾";
          firstCell.insertBefore(chev, firstCell.firstChild);
        }
      } else if (currentGrp) {
        currentGrp.children.push(tr);
      }
    });

    function toggleGroup(grp, forceState) {
      grp.collapsed = forceState != null ? !!forceState : !grp.collapsed;
      var chev = grp.header.querySelector(".tnav-chev");
      if (chev) chev.textContent = grp.collapsed ? "▸" : "▾";
      grp.children.forEach(function (r) {
        r.classList.toggle("tnav-hidden-cat", grp.collapsed);
      });
    }

    catGroups.forEach(function (grp) {
      grp.header.addEventListener("click", function (e) {
        if (e.target.closest("a, button, input, select, textarea, label")) return;
        toggleGroup(grp);
      });
    });

    // Buat bar navigasi ringan di atas tabel
    var bar = document.createElement("div");
    bar.className = "tnav-bar";
    bar.innerHTML =
      '<div class="tnav-bar__left">' +
        '<input type="search" class="tnav-q" placeholder="Cari cepat di tabel ini…" aria-label="Cari di tabel">' +
        '<span class="tnav-cnt" data-tnav-cnt>' + rows.length + ' baris</span>' +
      '</div>' +
      '<div class="tnav-bar__right">' +
        (catGroups.length ? '<button type="button" class="tnav-btn" data-tnav-toggle-all>▴ Tutup Kategori (' + catGroups.length + ')</button>' : '') +
        '<button type="button" class="tnav-btn" data-tnav-open-nav>☰ Nav Panel</button>' +
      '</div>';

    wrap.parentElement.insertBefore(bar, wrap);

    var qInput = bar.querySelector(".tnav-q");
    var cntEl = bar.querySelector("[data-tnav-cnt]");
    var toggleAllBtn = bar.querySelector("[data-tnav-toggle-all]");
    var openNavBtn = bar.querySelector("[data-tnav-open-nav]");

    qInput.addEventListener("input", function () {
      var q = qInput.value.trim().toLowerCase();
      var shown = 0;
      if (!q) {
        rows.forEach(function (r) { r.classList.remove("tnav-hidden-q"); });
        cntEl.textContent = rows.length + " baris";
        return;
      }
      if (catGroups.length) {
        catGroups.forEach(function (grp) {
          var hdrMatch = rowText(grp.header).indexOf(q) >= 0;
          var anyChild = false;
          grp.children.forEach(function (r) {
            var m = hdrMatch || rowText(r).indexOf(q) >= 0;
            r.classList.toggle("tnav-hidden-q", !m);
            if (m) { anyChild = true; shown++; }
          });
          grp.header.classList.toggle("tnav-hidden-q", !(hdrMatch || anyChild));
          if (anyChild && grp.collapsed) toggleGroup(grp, false);
        });
      } else {
        rows.forEach(function (r) {
          var m = rowText(r).indexOf(q) >= 0;
          r.classList.toggle("tnav-hidden-q", !m);
          if (m) shown++;
        });
      }
      cntEl.textContent = "Menampilkan " + shown + " dari " + rows.length + " baris";
    });

    if (toggleAllBtn) {
      toggleAllBtn.addEventListener("click", function () {
        var anyOpen = catGroups.some(function (g) { return !g.collapsed; });
        catGroups.forEach(function (g) { toggleGroup(g, anyOpen); });
        toggleAllBtn.textContent = anyOpen ? "▾ Buka Kategori (" + catGroups.length + ")" : "▴ Tutup Kategori (" + catGroups.length + ")";
      });
    }

    if (openNavBtn) {
      openNavBtn.addEventListener("click", function () {
        openDrawer(true);
      });
    }
  }

  /* ---------- Floating Nav Panel (Daftar Isi Kategori Halaman) ---------- */
  function collectNavTargets() {
    var main = document.querySelector("main#isi, main.content") || document.body;
    var targets = [];
    var seen = new Set();

    function addTarget(el, label, sub) {
      if (!el || seen.has(el)) return;
      var txt = String(label || "").replace(/\s+/g, " ").trim();
      if (!txt || txt.length < 2) return;
      seen.add(el);
      targets.push({ el: el, label: txt.slice(0, 72), sub: sub || "" });
    }

    // 1) Kategori RAB/RAP/AHSP (.dc-sec), Spesifikasi (.st-sec), Jadwal (details.d3-sec)
    main.querySelectorAll(".dc-sec, .st-sec, details.d3-sec").forEach(function (sec) {
      var h = sec.querySelector(".dc-sechead, .st-sechead strong, summary, h2, h3");
      if (h) addTarget(sec, h.textContent.replace(/^[▾▸]\s*/, ""), "Kategori");
    });

    // 2) Baris kategori di dalam tabel (.tnav-cat-row)
    if (targets.length < 2) {
      main.querySelectorAll("tr.tnav-cat-row").forEach(function (tr) {
        if (tr.closest(".report")) return;
        addTarget(tr, (tr.textContent || "").replace(/^[▾▸]\s*/, ""), "Tabel");
      });
    }

    // 3) Panel heading halaman (section.panel > .panel__head h2 / h2)
    if (targets.length < 2) {
      main.querySelectorAll("section.panel > .panel__head h2, section.panel > h2").forEach(function (h2) {
        if (h2.closest(".report")) return;
        addTarget(h2.closest("section.panel") || h2, h2.textContent, "Bagian");
      });
    }

    return targets;
  }

  function ensureFloatingUI() {
    if (fabWrap) return;
    fabWrap = document.createElement("div");
    fabWrap.className = "tnav-fab-wrap";
    fabWrap.innerHTML =
      '<button type="button" class="tnav-fab tnav-fab--light" data-tnav-top title="Kembali ke atas halaman">↑ Atas</button>' +
      '<button type="button" class="tnav-fab" data-tnav-fab title="Buka panel navigasi kategori &amp; tabel">☰ Navigasi</button>';

    drawerEl = document.createElement("aside");
    drawerEl.className = "tnav-drawer";
    drawerEl.setAttribute("aria-label", "Panel navigasi kategori halaman");
    drawerEl.innerHTML =
      '<div class="tnav-drawer__head"><span>Navigasi Kategori &amp; Tabel</span><button type="button" class="tnav-drawer__close" data-tnav-close aria-label="Tutup">×</button></div>' +
      '<div class="tnav-drawer__tools">' +
        '<input type="search" class="tnav-q" style="width:100%" data-tnav-dq placeholder="Cari kategori / bagian…">' +
      '</div>' +
      '<div class="tnav-drawer__list" data-tnav-dlist></div>';

    document.body.appendChild(fabWrap);
    document.body.appendChild(drawerEl);

    fabWrap.querySelector("[data-tnav-top]").addEventListener("click", function () {
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
    fabWrap.querySelector("[data-tnav-fab]").addEventListener("click", function () {
      openDrawer(!drawerEl.classList.contains("is-open"));
    });
    drawerEl.querySelector("[data-tnav-close]").addEventListener("click", function () {
      openDrawer(false);
    });
    drawerEl.querySelector("[data-tnav-dq]").addEventListener("input", renderDrawerList);
  }

  function renderDrawerList() {
    if (!drawerEl) return;
    var listEl = drawerEl.querySelector("[data-tnav-dlist]");
    var q = (drawerEl.querySelector("[data-tnav-dq]").value || "").trim().toLowerCase();
    var targets = collectNavTargets();
    var filtered = q ? targets.filter(function (t) { return t.label.toLowerCase().indexOf(q) >= 0; }) : targets;

    if (!filtered.length) {
      listEl.innerHTML = '<p class="muted small" style="padding:12px;text-align:center">Tidak ada kategori yang cocok.</p>';
      return;
    }
    listEl.innerHTML = "";
    filtered.forEach(function (t) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tnav-navitem";
      btn.innerHTML = '<span>' + esc(t.label) + '</span><span class="tnav-navitem__sub">' + esc(t.sub) + '</span>';
      btn.addEventListener("click", function () {
        // Buka jika collapsed
        if (t.el.tagName === "DETAILS") t.el.open = true;
        if (t.el.classList && t.el.classList.contains("is-collapsed")) {
          var hdr = t.el.querySelector("[data-act='toggle-sec'], .st-sechead");
          if (hdr) hdr.click();
        }
        t.el.scrollIntoView({ behavior: "smooth", block: "start" });
        openDrawer(false);
      });
      listEl.appendChild(btn);
    });
  }

  function openDrawer(show) {
    ensureFloatingUI();
    drawerEl.classList.toggle("is-open", !!show);
    if (show) {
      renderDrawerList();
      var inp = drawerEl.querySelector("[data-tnav-dq]");
      if (inp) try { inp.focus(); } catch (err) {}
    }
  }

  function scanPage() {
    var main = document.querySelector("main#isi, main.content");
    if (!main) return;
    main.querySelectorAll("table").forEach(enhanceTable);
    var targets = collectNavTargets();
    if (targets.length >= 2) {
      ensureFloatingUI();
      if (fabWrap) fabWrap.style.display = "flex";
    } else if (fabWrap) {
      fabWrap.style.display = "none";
    }
  }

  function scheduleScan() {
    clearTimeout(scanTimer);
    scanTimer = setTimeout(scanPage, 220);
  }

  function init() {
    scanPage();
    var main = document.querySelector("main#isi, main.content");
    if (main && window.MutationObserver) {
      var mo = new MutationObserver(function (muts) {
        // Abaikan mutasi yang berasal dari .tnav-bar sendiri
        for (var i = 0; i < muts.length; i++) {
          var t = muts[i].target;
          if (t && t.closest && (t.closest(".tnav-bar") || t.closest(".tnav-drawer"))) continue;
          scheduleScan();
          break;
        }
      });
      mo.observe(main, { childList: true, subtree: true });
    }
  }

  window.DATableNav = { scan: scanPage, openNav: function () { openDrawer(true); } };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
