/* =========================================================
   do/ing architecture — Panduan Visual & Kalkulator Parametrik (DADetailGuide)
   Menanamkan mesin lengkap portal/assets/detail-bangunan.html (9 modul, 30+ sub-tipe,
   Isometris + Putar 90°, Potongan/Denah, Tampak, Cek Cepat, Volume Pekerjaan, Rekap Besi)
   dalam gaya hitam-putih do/ing dengan aksen terbatas Merah, Biru, Kuning.
   Digunakan oleh:
     - Backup Volume (perencanaan/volume/) & Pop-up Pecah Volume di RAB
     - AHSP (perencanaan/ahsp/, data/ahsp/) & Pop-up AHSP di RAB/RAP
   ========================================================= */
(function () {
  "use strict";

  var ENGINE_VER = "20261217b";

  var MOD_LABELS = {
    kolom: "Kolom Beton",
    balok: "Balok Beton",
    beton: "Beton Lain",
    baja: "Baja Profil",
    sambungan: "Sambungan Baja",
    pondasi: "Pondasi",
    atap: "Baja & Atap",
    arsitektur: "Arsitektur",
    site: "Site & Infrastruktur"
  };

  function r4(x) {
    var n = Number(x);
    if (!isFinite(n)) return 0;
    return Math.round(n * 10000) / 10000;
  }

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /* ---------- Smart Detection: RAB/AHSP Item Name -> { m, sub } ---------- */
  function detectTarget(itemName) {
    var s = String(itemName || "").toLowerCase();
    if (!s) return { m: "kolom", sub: null };

    // 1. Arsitektur spesifik (sebelum struktur/beton agar "kusen pintu" tidak salah deteksi)
    if (/(kusen|daun\s*pintu|pintu|jendela|boven|bouven|glass|kaca\b|folding\s*gate|sliding\s*door|alumunium|aluminium|upvc\s*(kusen|pintu|jendela))/.test(s)) {
      return { m: "arsitektur", sub: "ksn" };
    }
    if (/(plafon|plafond|gypsum|gipsum|kalsiboard|grc\s*board|shadow\s*line|list\s*plafon|rangka\s*hollow)/.test(s)) {
      return { m: "arsitektur", sub: "plf" };
    }
    if (/(genteng|spandek|spandex|alderon|bubungan|\bnok\b|jurai|talang\s*atap|penutup\s*atap|atap\s*(metal|bitumen|sirap|keramik|beton|upvc|zincalume|galvalum))/.test(s)) {
      return { m: "arsitektur", sub: "ptp" };
    }
    if (/(keramik|granit|granite|homogenous|\bht\b|marmer|teraso|ubin|plint\s*(lantai|keramik|granit)|parquet|parket|vinyl)/.test(s)) {
      return { m: "arsitektur", sub: "krm" };
    }

    // 2. Site & Infrastruktur
    if (/(septic|septik|biotank|sumur\s*resapan|resapan|bak\s*kontrol|grease\s*trap)/.test(s)) {
      return { m: "site", sub: "spt" };
    }
    if (/(saluran|drainase|u-?ditch|\bgot\b|selokan|parit|box\s*culvert|gorong)/.test(s)) {
      return { m: "site", sub: "drn" };
    }
    if (/(jalan|paving|aspal|hotmix|kanstin|kansteen|carport|perkerasan|rigid\s*pavement|base\s*course|sirtu)/.test(s)) {
      return { m: "site", sub: "jln" };
    }
    if (/(galian|menggali|gali\s*tanah|timbunan|urug|urugan|cut\s*and\s*fill|buang\s*tanah|stripping|pemadatan\s*tanah)/.test(s)) {
      return { m: "site", sub: "glt" };
    }

    // 3. Pondasi (sebelum bata/beton umum)
    if (/(foot\s*plat|footplat|footplate|pondasi\s*telapak|pondasi\s*tapak|pile\s*cap|pilecap|\bpoer\b)/.test(s)) {
      return { m: "pondasi", sub: "ftp" };
    }
    if (/(batu\s*kali|batu\s*belah|aanstamping|anstamping|pondasi\s*menerus|pondasi\s*batu)/.test(s)) {
      return { m: "pondasi", sub: "btk" };
    }
    if (/(cerucuk|bambu|dolken)/.test(s)) {
      return { m: "pondasi", sub: "bmb" };
    }
    if (/(bore\s*pile|borepile|bored\s*pile|strauss|straus)/.test(s)) {
      return { m: "pondasi", sub: "brp" };
    }
    if (/(mini\s*pile|minipile|pancang\s*kotak)/.test(s)) {
      return { m: "pondasi", sub: "mnp" };
    }
    if (/(spun\s*pile|spunpile|tiang\s*pancang|pancang)/.test(s)) {
      return { m: "pondasi", sub: "spn" };
    }

    // 4. Baja & Atap + Sambungan Baja (sebelum tangga/kolom/balok beton)
    if (/(tangga\s*baja|tangga\s*besi|railing|handrail|pagar\s*besi|balkon\s*besi|bordes\s*baja)/.test(s)) {
      return { m: "atap", sub: "tbj" };
    }
    if (/(detail\s*las|pengelasan|elektroda|\blas\s*(sudut|tumpul|fillet|baja))/.test(s)) {
      return { m: "atap", sub: "las" };
    }
    if (/(kuda-?kuda|truss|rangka\s*atap|baja\s*ringan|kaso|reng\s*baja)/.test(s)) {
      return { m: "atap", sub: "kud" };
    }
    if (/(portal\s*baja|gudang|rafter|hanggar|kanopi\s*baja)/.test(s)) {
      return { m: "atap", sub: "gdg" };
    }
    if (/(base\s*plate|baseplate|pelat\s*dasar|angkur\s*kolom)/.test(s)) {
      return { m: "sambungan", sub: "bp" };
    }
    if (/(splice|sambung(an)?\s*(kolom|balok)\s*baja)/.test(s)) {
      return { m: "sambungan", sub: "sp" };
    }
    if (/(konsol\s*baja|corbel|bracket\s*baja)/.test(s)) {
      return { m: "sambungan", sub: "ks" };
    }
    if (/(gording|sagrod|trekstang|ikatan\s*angin)/.test(s)) {
      return { m: "sambungan", sub: "go" };
    }
    if (/(sambungan\s*baja|end\s*plate|fin\s*plate|haunch|baut\s*htb)/.test(s)) {
      return { m: "sambungan", sub: "kb" };
    }
    if (/(\bwf\b|wide\s*flange|h-?beam|\bhb\b|\biwf\b|profil\s*baja|balok\s*baja|kolom\s*baja|baja\s*(struktural|berat|konvensional)|\bcnp\b|\bunp\b)/.test(s)) {
      return { m: "baja", sub: null };
    }

    // 5. Beton Lain (Tangga, Shear Wall, DPT, Tie Beam/Sloof, Joint, Bentuk Lain, Pelat)
    if (/(tangga|bordes|anak\s*tangga|optrede|antrede)/.test(s)) {
      return { m: "beton", sub: "tgg" };
    }
    if (/(shear\s*wall|dinding\s*geser|core\s*wall|pit\s*lift|lift\s*pit)/.test(s)) {
      return { m: "beton", sub: "dgs" };
    }
    if (/(retaining\s*wall|dinding\s*penahan|turap|talud|bronjong)/.test(s)) {
      return { m: "beton", sub: "dpt" };
    }
    if (/(tie\s*beam|tiebeam|sloof|sloop|slab\s*on\s*grade|rabat\s*beton|lantai\s*kerja)/.test(s)) {
      return { m: "beton", sub: "tbm" };
    }
    if (/(pertemuan\s*balok|beam-?column|joint\s*beton)/.test(s)) {
      return { m: "beton", sub: "jnt" };
    }
    if (/(kolom\s*(bulat|bundar|lingkaran|\bl\b|\bt\b)|balok\s*(\bl\b|\bt\b))/.test(s)) {
      return { m: "beton", sub: "btl" };
    }
    if (/(pelat|plat\s*(lantai|dak|atap|beton)|dak\s*beton|\bslab\b|bondek|floordeck|wiremesh)/.test(s)) {
      return { m: "beton", sub: "plt" };
    }

    // 6. Dinding Arsitektur (setelah dinding geser & dinding penahan tanah)
    if (/(dinding|bata\s*(merah|ringan)|hebel|batako|plester|acian|\baci\b|cat\s*(dinding|tembok|interior|eksterior)|pengecatan|partisi|rooster|roster)/.test(s)) {
      return { m: "arsitektur", sub: "ddg" };
    }

    // 7. Balok & Kolom Beton
    if (/(balok|ring\s*balk|ringbalk|lintel|latei|kantilever|\bbeam\b)/.test(s)) {
      return { m: "balok", sub: null };
    }
    if (/(kolom|pilaster|pedestal|tiang\s*beton|praktis)/.test(s)) {
      return { m: "kolom", sub: null };
    }

    return { m: "kolom", sub: null };
  }

  /* ---------- Row Converters (Engine -> Backup Volume / AHSP) ---------- */
  function classifyAhspGroup(g, n, u) {
    var txt = (String(g || "") + " " + String(n || "")).toLowerCase();
    var unit = String(u || "").toLowerCase().trim();
    if (unit === "oh" || unit === "hok" || /(pekerja|tukang|mandor|kepala\s*tukang|upah|tenaga\s*kerja)/.test(txt)) {
      return "upah";
    }
    if (/(sewa|excavator|crane|vibrator|molen|scaffolding|perancah|alat\s*berat|dump\s*truck|angkutan|bore\s*rig|hammer|pemancangan|pompa\s*beton|concrete\s*pump)/.test(txt)) {
      return "sewa";
    }
    return "bahan";
  }

  function toBvRows(payload) {
    var rows = Array.isArray(payload.rows) ? payload.rows : [];
    var jml = Math.max(1, Number(payload.jml) || 1);
    var code = String(payload.code || "").trim();
    return rows.map(function (r) {
      var total = Number(r.T);
      if (!isFinite(total)) total = (Number(r.v) || 0) * jml;
      var perUnit = jml > 0 ? r4(total / jml) : r4(Number(r.v) || 0);
      var lbl = (r.g && r.n && String(r.n).toLowerCase().indexOf(String(r.g).toLowerCase()) < 0)
        ? (r.g + " — " + r.n)
        : (r.n || r.g || "Item Panduan");
      var noteParts = [];
      if (code) noteParts.push(code);
      if (r.q) noteParts.push(r.q);
      if (r.u) noteParts.push("sat: " + r.u);
      return {
        lokasi: lbl,
        bentuk: "manual",
        sign: 1,
        jml: jml,
        p: perUnit,
        l: "",
        t: "",
        catatan: noteParts.join(" · ")
      };
    });
  }

  function toAhspRows(payload) {
    var rows = Array.isArray(payload.rows) ? payload.rows : [];
    var jml = Math.max(1, Number(payload.jml) || 1);
    return rows.map(function (r) {
      var total = Number(r.T);
      if (!isFinite(total)) total = (Number(r.v) || 0) * jml;
      // Koefisien per 1 unit acuan (sudah memperhitungkan faktor waste jika diatur)
      var koef = jml > 0 ? r4(total / jml) : r4(Number(r.v) || 0);
      var lbl = (r.g && r.n && String(r.n).toLowerCase().indexOf(String(r.g).toLowerCase()) < 0)
        ? (r.g + " — " + r.n)
        : (r.n || r.g || "Komponen");
      return {
        label: lbl,
        unit: r.u || "bh",
        koef: koef,
        total: r4(total),
        ahspGroup: classifyAhspGroup(r.g, r.n, r.u)
      };
    }).filter(function (x) { return x.koef > 0; });
  }

  function engineUrl(params) {
    var base = (document.body && document.body.getAttribute("data-base")) || "../../";
    if (base && base.charAt(base.length - 1) !== "/") base += "/";
    var qs = [];
    Object.keys(params || {}).forEach(function (k) {
      if (params[k] !== undefined && params[k] !== null && params[k] !== "") {
        qs.push(encodeURIComponent(k) + "=" + encodeURIComponent(String(params[k])));
      }
    });
    qs.push("v=" + ENGINE_VER);
    return base + "assets/detail-bangunan.html?" + qs.join("&");
  }

  function getLiveTarget(iframe, fallback) {
    try {
      var v = iframe && iframe.contentWindow && iframe.contentWindow.__DA_VOL;
      if (v && v.mod) {
        return { m: v.mod, sub: v.key && v.key !== v.mod ? v.key : null };
      }
    } catch (e) {}
    return fallback || { m: "kolom", sub: null };
  }

  /* ---------- Mount Embedded Full Detail Bangunan Engine ---------- */
  function mount(container, opts) {
    if (!container) return null;
    opts = opts || {};

    // Clean up any previous listener bound to this container
    if (typeof container.__daDgCleanup === "function") {
      try { container.__daDgCleanup(); } catch (e) {}
      container.__daDgCleanup = null;
    }

    var mode = opts.mode === "ahsp" ? "ahsp" : "bv";
    var layout = opts.layout || "panel"; // "panel" | "modal"
    var currentTarget = detectTarget(opts.itemName || "");

    var embedSrc = engineUrl({
      embed: "1",
      mode: mode,
      m: currentTarget.m,
      sub: currentTarget.sub || ""
    });
    var standaloneSrc = engineUrl({
      m: currentTarget.m,
      sub: currentTarget.sub || ""
    });

    var frameCls = "dg-iframe" + (layout === "modal" ? " dg-iframe--modal" : "");

    container.innerHTML =
      '<div class="dg-shell">' +
        '<div class="dg-embed-bar">' +
          '<div class="dg-embed-bar__info">' +
            '<span class="dg-embed-bar__title">Panduan Visual &amp; Kalkulator Detail</span>' +
            '<span class="dg-embed-bar__sub">Isometri &middot; Potongan &middot; Tampak &middot; 9 Modul</span>' +
          '</div>' +
          '<div class="dg-embed-bar__acts">' +
            (layout !== "modal"
              ? '<button type="button" class="dg-bar-btn dg-bar-btn--primary" data-dg-fs title="Buka layar penuh 3 tampilan sekaligus (Isometris, Potongan, Tampak)">&#x26F6; Layar Penuh (3 View)</button>'
              : '') +
            '<a class="dg-bar-btn" data-dg-tab href="' + esc(standaloneSrc) + '" target="_blank" rel="noopener" title="Buka kalkulator lengkap di tab baru">&#x2197; Tab Baru</a>' +
          '</div>' +
        '</div>' +
        '<div class="dg-frame-wrap">' +
          '<iframe class="' + frameCls + '" src="' + esc(embedSrc) + '" title="Panduan Visual &amp; Detail Bangunan Parametrik" loading="eager"></iframe>' +
        '</div>' +
      '</div>';

    var iframe = container.querySelector("iframe.dg-iframe");
    var tabLink = container.querySelector("[data-dg-tab]");
    var fsBtn = container.querySelector("[data-dg-fs]");

    function dispatchApply(data) {
      if (!data || !Array.isArray(data.rows) || !data.rows.length) return;
      var tplMeta = {
        id: String(data.key || data.mod || "detail"),
        name: String(data.code || MOD_LABELS[data.mod] || data.mod || "Detail Bangunan")
      };
      if (mode === "bv" && typeof opts.onInsertRows === "function") {
        var bvRows = toBvRows(data);
        if (bvRows.length) opts.onInsertRows(bvRows, tplMeta);
      } else if (mode === "ahsp" && typeof opts.onApplyAhsp === "function") {
        var ahspRows = toAhspRows(data);
        if (ahspRows.length) opts.onApplyAhsp(ahspRows, tplMeta);
      }
    }

    function onMsg(ev) {
      if (!iframe || !document.body.contains(iframe)) {
        window.removeEventListener("message", onMsg);
        return;
      }
      if (ev.source !== iframe.contentWindow) return;
      var d = ev && ev.data;
      if (!d || typeof d !== "object") return;
      if (d.type === "da-dg-apply") {
        dispatchApply(d);
      }
    }
    window.addEventListener("message", onMsg);

    container.__daDgCleanup = function () {
      window.removeEventListener("message", onMsg);
    };

    if (tabLink) {
      tabLink.addEventListener("click", function () {
        var live = getLiveTarget(iframe, currentTarget);
        tabLink.href = engineUrl({ m: live.m, sub: live.sub || "" });
      });
    }

    if (fsBtn) {
      fsBtn.addEventListener("click", function () {
        var live = getLiveTarget(iframe, currentTarget);
        var fsSrc = engineUrl({
          embed: "1",
          mode: mode,
          m: live.m,
          sub: live.sub || ""
        });
        if (!window.DAUI || typeof window.DAUI.modal !== "function") {
          window.open(engineUrl({ m: live.m, sub: live.sub || "" }), "_blank", "noopener");
          return;
        }
        window.DAUI.modal({
          title: "Panduan Visual Parametrik — 3 View (Isometris · Potongan · Tampak)",
          xl: true,
          body: '<div class="dg-fs-host"><iframe class="dg-iframe dg-iframe--fs" src="' + esc(fsSrc) + '" title="Panduan Visual Layar Penuh"></iframe></div>',
          onOpen: function (w) {
            var fsFrame = w.querySelector("iframe.dg-iframe--fs");
            if (!fsFrame) return;
            function onFsMsg(ev) {
              if (!document.body.contains(fsFrame)) {
                window.removeEventListener("message", onFsMsg);
                return;
              }
              if (ev.source !== fsFrame.contentWindow) return;
              var d = ev && ev.data;
              if (d && d.type === "da-dg-apply") {
                dispatchApply(d);
              }
            }
            window.addEventListener("message", onFsMsg);
          }
        });
      });
    }

    return {
      setItemContext: function (name) {
        var next = detectTarget(name);
        currentTarget = next;
        if (tabLink) tabLink.href = engineUrl({ m: next.m, sub: next.sub || "" });
        try {
          if (iframe && iframe.contentWindow) {
            iframe.contentWindow.postMessage({ type: "da-dg-select", m: next.m, sub: next.sub }, "*");
          }
        } catch (e) {}
      },
      previewGeometryRow: function () {
        // Kompatibilitas dengan backup-volume.js: kalkulator detail parametrik
        // dikontrol langsung melalui panel dimensi adaptif di dalam iframe.
      },
      destroy: function () {
        if (typeof container.__daDgCleanup === "function") {
          container.__daDgCleanup();
          container.__daDgCleanup = null;
        }
      }
    };
  }

  window.DADetailGuide = {
    mount: mount,
    detectTarget: detectTarget,
    toBvRows: toBvRows,
    toAhspRows: toAhspRows,
    MOD_LABELS: MOD_LABELS
  };
})();
