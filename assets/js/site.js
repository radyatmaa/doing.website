/* do/ing architecture — JS situs publik (seminimal mungkin)
   1. Menu mobile  2. Filter proyek  3. Tahun berjalan  4. Form demo */
(function () {
  "use strict";
  var LANG = (document.documentElement.getAttribute("lang") || "id").slice(0, 2) === "en" ? "en" : "id";

  /* 1. Menu mobile: buka/tutup, Esc, fokus terjebak di header saat terbuka, kunci gulir (dipulihkan saat tutup) */
  var toggle = document.querySelector(".menu-toggle");
  var nav = document.getElementById("site-nav");
  var header = document.querySelector(".site-header");
  if (toggle && nav) {
    var wide = window.matchMedia ? window.matchMedia("(min-width: 861px)") : null;
    var setOpen = function (open, restoreFocus) {
      nav.classList.toggle("is-open", open);
      document.body.classList.toggle("is-nav-open", open);
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      if (!open && restoreFocus && toggle.focus) try { toggle.focus(); } catch (e) {}
    };
    var isOpen = function () { return nav.classList.contains("is-open"); };
    toggle.addEventListener("click", function (e) {
      var open = !isOpen();
      setOpen(open, false);
      if (open && e.detail === 0) { var first = nav.querySelector("a"); if (first) first.focus(); }   // papan ketik: fokus masuk ke menu
    });
    document.addEventListener("keydown", function (e) {
      if (!isOpen()) return;
      if (e.key === "Escape") { e.preventDefault(); setOpen(false, true); return; }
      if (e.key === "Tab" && header) {
        var f = Array.prototype.filter.call(header.querySelectorAll("a[href], button:not([disabled])"), function (el) { return el.offsetParent !== null; });
        if (!f.length) return;
        var first = f[0], last = f[f.length - 1];
        if (e.shiftKey && (document.activeElement === first || !header.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && (document.activeElement === last || !header.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
      }
    });
    document.addEventListener("click", function (e) {
      if (isOpen() && !nav.contains(e.target) && !toggle.contains(e.target)) setOpen(false, false);
    });
    nav.querySelectorAll("a").forEach(function (a) {
      a.addEventListener("click", function () { setOpen(false, false); });
    });
    // putar layar / lebarkan jendela / tombol Kembali (bfcache): jangan tinggalkan gulir terkunci
    if (wide) { var onWide = function () { if (wide.matches) setOpen(false, false); }; if (wide.addEventListener) wide.addEventListener("change", onWide); else if (wide.addListener) wide.addListener(onWide); }
    window.addEventListener("pageshow", function () { setOpen(false, false); });
  }

  /* 1b. Ringkas di ponsel: <details data-m-collapse> tertutup di ≤640 px, terbuka di layar lebar (tanpa JS tetap terbuka) */
  (function () {
    var items = document.querySelectorAll("details[data-m-collapse]");
    if (!items.length || !window.matchMedia) return;
    var mq = window.matchMedia("(max-width: 640px)");
    var sync = function () { items.forEach(function (d) { d.open = !mq.matches; }); };
    sync();
    if (mq.addEventListener) mq.addEventListener("change", sync); else if (mq.addListener) mq.addListener(sync);
  })();

  /* 2. Filter proyek: tombol [data-filter-group][data-value], kartu [data-tipe][data-lingkup] */
  var grid = document.querySelector("[data-filter-grid]");
  if (grid) {
    var state = { tipe: "semua", lingkup: "semua" };
    var chips = document.querySelectorAll(".chip[data-filter-group]");
    var count = document.querySelector("[data-filter-count]");
    var empty = document.querySelector("[data-filter-empty]");
    var apply = function () {
      var shown = 0;
      grid.querySelectorAll(".card").forEach(function (card) {
        var ok = (state.tipe === "semua" || card.dataset.tipe === state.tipe) &&
                 (state.lingkup === "semua" || card.dataset.lingkup === state.lingkup);
        card.hidden = !ok;
        if (ok) shown++;
      });
      if (count) count.textContent = count.dataset.template.replace("{n}", shown);
      if (empty) empty.hidden = shown !== 0 || !grid.querySelector(".card");
    };
    chips.forEach(function (chip) {
      chip.addEventListener("click", function () {
        var group = chip.dataset.filterGroup;
        state[group] = chip.dataset.value;
        chips.forEach(function (c) {
          if (c.dataset.filterGroup === group) c.setAttribute("aria-pressed", c === chip ? "true" : "false");
        });
        apply();
      });
    });
    document.addEventListener("da:portfolio-rendered", apply);
    apply();
  }

  /* 2b. Tombol "Unduh company profile (PDF)" (hanya di halaman Profil perusahaan). Tombol "Company profile" di halaman lain
         cukup menautkan ke halaman itu, tidak mengunduh.
         Sumber PDF: yang diunggah dari portal (assets/data/site-files.json); bila belum ada,
         company profile bawaan di repo (assets/company-profile/profile.json). */
  var profileDlPromise = null;
  function applyProfileDownload() {
    var dl = document.querySelectorAll("[data-profile-dl]");
    if (!dl.length || !window.fetch) return;
    var cssLink = document.querySelector('link[rel="stylesheet"][href*="assets/css/site.css"]');
    var rootPath = (location.protocol === "file:")
      ? (cssLink ? cssLink.getAttribute("href").split("assets/css/")[0] : "")
      : "/";
    if (!profileDlPromise) {
      var getJson = function (u, noStore) {
        return fetch(rootPath + u, { credentials: "same-origin", cache: noStore ? "no-store" : "no-cache" })
          .then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
      };
      var sfP = location.protocol === "file:"
        ? getJson("assets/data/site-files.json", true)
        : getJson("portal/api/public-data.php?kind=site_files&_=" + Date.now(), true)
            .then(function (j) { return (j && j.ok) ? j : getJson("assets/data/site-files.json", true); });
      profileDlPromise = sfP
        .then(function (j) { return (j && j.companyProfile) ? j : getJson("assets/company-profile/profile.json", false); })
        .catch(function () { return null; });
    }
    profileDlPromise.then(function (j) {
      var f = j && j.companyProfile;
      var url = f && typeof f.url === "string" && /^assets\/(files|company-profile)\/[A-Za-z0-9._-]+\.pdf$/.test(f.url) ? f.url : "";
      if (!url) return;
      document.querySelectorAll("[data-profile-dl]").forEach(function (a) {
        a.href = rootPath + url + (f.updated ? "?v=" + encodeURIComponent(String(f.updated).replace(/\D/g, "")) : "");
        a.setAttribute("download", "doing-architecture-company-profile.pdf");
        a.removeAttribute("target");
        if (a.hasAttribute("data-profile-dl-only")) a.hidden = false;
      });
    });
  }
  applyProfileDownload();

  /* 3. Tahun berjalan di footer */
  document.querySelectorAll(".js-year").forEach(function (el) {
    el.textContent = new Date().getFullYear();
  });

  /* 4. Form brief: kirim ke form/brief.php (PHP di Hostinger).
        Tanpa JS, form tetap terkirim biasa lalu diarahkan ke halaman terima kasih. */
  var UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"];
  var attribution = (function () {
    var data = {};
    try { data = JSON.parse(window.sessionStorage.getItem("da_utm") || "{}") || {}; } catch (e) { data = {}; }
    var q = new URLSearchParams(location.search || "");
    UTM_KEYS.forEach(function (k) {
      var v = q.get(k);
      if (v) data[k] = v.slice(0, 120);
    });
    if (!data.referrer && document.referrer) {
      try {
        var refUrl = new URL(document.referrer);
        if (refUrl.origin !== location.origin) data.referrer = document.referrer.slice(0, 300);
      } catch (e) {
        data.referrer = String(document.referrer).slice(0, 300);
      }
    }
    try { window.sessionStorage.setItem("da_utm", JSON.stringify(data)); } catch (e) {}
    return data;
  })();

  function setHidden(form, name, value) {
    var inp = form.querySelector('input[name="' + name + '"]');
    if (!inp) {
      inp = document.createElement("input");
      inp.type = "hidden";
      inp.name = name;
      form.appendChild(inp);
    }
    inp.value = value;
  }

  function seedBriefMeta(form) {
    setHidden(form, "ts", String(Date.now()));
    setHidden(form, "halaman", location.pathname);
    UTM_KEYS.forEach(function (k) { setHidden(form, k, attribution[k] || ""); });
    setHidden(form, "referrer", attribution.referrer || document.referrer || "");
  }

  document.querySelectorAll("form[data-brief]").forEach(function (form) {
    seedBriefMeta(form);
    var status = form.querySelector(".form-status");
    var btn = form.querySelector('button[type="submit"]');
    var say = function (text, isError) {
      if (!status) return;
      status.textContent = text;
      status.classList.toggle("form-status--error", !!isError);
      status.setAttribute("role", isError ? "alert" : "status");
      status.hidden = false;
      if (status.focus) status.focus();
      if (status.scrollIntoView) status.scrollIntoView({ block: "center" });
    };
    // papan ketik layar sentuh menutupi kolom yang sedang diisi: gulirkan ke area yang masih terlihat
    if (window.visualViewport && window.matchMedia && window.matchMedia("(pointer: coarse)").matches) {
      form.addEventListener("focusin", function (e) {
        var t = e.target;
        if (!t.matches || !t.matches("input, select, textarea")) return;
        setTimeout(function () {
          var vv = window.visualViewport, r = t.getBoundingClientRect();
          if (r.bottom > vv.height - 16 || r.top < 72) t.scrollIntoView({ block: "center", behavior: "smooth" });
        }, 300);
      });
    }
    form.addEventListener("submit", function (e) {
      seedBriefMeta(form);
      // Validasi ketat: seluruh kolom yang tampil wajib diisi + format WhatsApp & Email valid
      var fields = Array.prototype.slice.call(form.querySelectorAll("input, select, textarea")).filter(function (el) {
        if (el.type === "hidden" || el.disabled) return false;
        if (el.closest(".hp")) return false;
        return true;
      });
      var firstInvalid = null, errMsg = "";
      for (var fi = 0; fi < fields.length; fi++) {
        var f = fields[fi];
        var val = String(f.value || "").trim();
        if (!val) {
          firstInvalid = f;
          errMsg = LANG === "en"
            ? "Please fill in all required fields before sending your brief."
            : "Mohon lengkapi seluruh kolom wajib sebelum mengirim brief.";
          break;
        }
        if (f.name === "whatsapp") {
          var digits = val.replace(/\D/g, "");
          if (digits.length < 9 || digits.length > 16) {
            firstInvalid = f;
            errMsg = LANG === "en"
              ? "Please enter a valid WhatsApp number (9–16 digits)."
              : "Mohon isi nomor WhatsApp yang valid (9–16 digit angka).";
            break;
          }
        }
        if (f.name === "email") {
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val)) {
            firstInvalid = f;
            errMsg = LANG === "en"
              ? "Please enter a valid email address."
              : "Mohon isi alamat email yang valid (contoh: nama@email.com).";
            break;
          }
        }
        if (f.name === "luas" && !(Number(val) > 0)) {
          firstInvalid = f;
          errMsg = LANG === "en"
            ? "Please enter an estimated area greater than 0 m²."
            : "Mohon isi perkiraan luas lebih dari 0 m².";
          break;
        }
      }
      if (firstInvalid) {
        e.preventDefault();
        say(errMsg, true);
        if (firstInvalid.focus) try { firstInvalid.focus(); } catch (err) {}
        return;
      }
      if (!window.fetch || !window.FormData) return;   // browser lama: kirim biasa
      e.preventDefault();
      var origLabel = btn ? (btn.dataset.origLabel || btn.textContent) : "";
      if (btn) {
        btn.dataset.origLabel = origLabel;
        btn.disabled = true;
        btn.setAttribute("aria-busy", "true");
        btn.textContent = LANG === "en" ? "Sending..." : "Mengirim...";
      }
      fetch(form.action, { method: "POST", body: new FormData(form), headers: { Accept: "application/json" } })
        .then(function (res) {
          return res.json().catch(function () { return { ok: false, offline: true }; });
        })
        .then(function (data) {
          if (data.ok) {
            say(data.message || form.dataset.ok);
            form.reset();
            seedBriefMeta(form);
          } else if (data.offline) {
            say(form.dataset.local, true);
          } else {
            say(data.message || form.dataset.fail, true);
          }
        })
        .catch(function () { say(form.dataset.fail, true); })
        .then(function () {
          if (btn) {
            btn.disabled = false;
            btn.removeAttribute("aria-busy");
            btn.textContent = origLabel;
          }
        });
    });
  });

  /* 5. Pop-up foto + informasi singkat / quick resume (window.DALightbox) */
  var lbEl = null, lbItems = [], lbIdx = 0, lbPrevFocus = null;

  function safeLink(u) {
    u = typeof u === "string" ? u.trim() : "";
    if (!u) return "";
    if (/^https?:\/\/[^\s"'<>]+$/i.test(u)) return u;
    if (/^\/(?!\/)[^\s"'<>]*$/.test(u)) return u;
    if (/^#[^\s"'<>]*$/.test(u)) return u;
    return "";
  }

  function lbCreate() {
    if (lbEl) return lbEl;
    var wrap = document.createElement("div");
    wrap.className = "da-lb";
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-modal", "true");
    wrap.setAttribute("aria-labelledby", "da-lb-title");
    wrap.hidden = true;
    wrap.style.display = "none";
    wrap.innerHTML =
      '<div class="da-lb__back" data-lb-close></div>' +
      '<div class="da-lb__box">' +
        '<button type="button" class="da-lb__close" data-lb-close aria-label="' + (LANG === "en" ? "Close" : "Tutup") + '">×</button>' +
        '<div class="da-lb__media">' +
          '<div class="da-lb__tools" role="toolbar" aria-label="' + (LANG === "en" ? "Photo zoom & fullscreen" : "Perbesar & layar penuh") + '">' +
            '<button type="button" class="da-lb__tool" data-lb-zout aria-label="' + (LANG === "en" ? "Zoom out" : "Perkecil") + '">−</button>' +
            '<button type="button" class="da-lb__tool da-lb__tool--pct" data-lb-zreset aria-label="' + (LANG === "en" ? "Reset zoom" : "Reset ukuran") + '">100%</button>' +
            '<button type="button" class="da-lb__tool" data-lb-zin aria-label="' + (LANG === "en" ? "Zoom in" : "Perbesar") + '">+</button>' +
            '<button type="button" class="da-lb__tool da-lb__tool--fs" data-lb-fs aria-pressed="false" aria-label="' + (LANG === "en" ? "Toggle fullscreen" : "Layar penuh") + '">⤢</button>' +
          '</div>' +
          '<button type="button" class="da-lb__nav da-lb__nav--prev" data-lb-prev aria-label="' + (LANG === "en" ? "Previous" : "Sebelumnya") + '" hidden>‹</button>' +
          '<div class="da-lb__stage"><img class="da-lb__img" alt=""></div>' +
          '<button type="button" class="da-lb__nav da-lb__nav--next" data-lb-next aria-label="' + (LANG === "en" ? "Next" : "Berikutnya") + '" hidden>›</button>' +
        '</div>' +
        '<aside class="da-lb__info">' +
          '<p class="da-lb__eyebrow" hidden></p>' +
          '<h2 class="da-lb__title" id="da-lb-title"></h2>' +
          '<p class="da-lb__meta" hidden></p>' +
          '<dl class="da-lb__facts" hidden></dl>' +
          '<div class="da-lb__resume"></div>' +
          '<div class="da-lb__actions">' +
            '<a class="btn btn--primary btn--sm da-lb__link" href="#" hidden></a>' +
            '<button type="button" class="btn btn--secondary btn--sm da-lb__share" data-lb-share>' + (LANG === "en" ? "Share" : "Bagikan") + '</button>' +
          '</div>' +
        '</aside>' +
      '</div>';
    document.body.appendChild(wrap);

    var media = wrap.querySelector(".da-lb__media");
    var im = wrap.querySelector(".da-lb__img");
    var pctBtn = wrap.querySelector("[data-lb-zreset]");
    var fsBtn = wrap.querySelector("[data-lb-fs]");
    var zoomState = { scale: 1, tx: 0, ty: 0, fs: false };

    function clampPan() {
      if (zoomState.scale <= 1) { zoomState.tx = 0; zoomState.ty = 0; return; }
      var mw = media.clientWidth || 600, mh = media.clientHeight || 400;
      var maxX = (mw * (zoomState.scale - 1)) * 0.55;
      var maxY = (mh * (zoomState.scale - 1)) * 0.55;
      zoomState.tx = Math.max(-maxX, Math.min(maxX, zoomState.tx));
      zoomState.ty = Math.max(-maxY, Math.min(maxY, zoomState.ty));
    }
    function applyZoom() {
      clampPan();
      im.style.transform = "translate3d(" + zoomState.tx.toFixed(1) + "px," + zoomState.ty.toFixed(1) + "px,0) scale(" + zoomState.scale.toFixed(3) + ")";
      media.classList.toggle("is-zoomed", zoomState.scale > 1.01);
      if (pctBtn) pctBtn.textContent = Math.round(zoomState.scale * 100) + "%";
    }
    function setZoom(nextScale) {
      zoomState.scale = Math.max(1, Math.min(4, nextScale));
      if (zoomState.scale <= 1.01) { zoomState.scale = 1; zoomState.tx = 0; zoomState.ty = 0; }
      applyZoom();
    }
    function setFs(on) {
      zoomState.fs = !!on;
      wrap.classList.toggle("is-fullscreen", zoomState.fs);
      if (fsBtn) {
        fsBtn.setAttribute("aria-pressed", zoomState.fs ? "true" : "false");
        fsBtn.textContent = zoomState.fs ? "⤡" : "⤢";
      }
      if (zoomState.fs) {
        if (wrap.requestFullscreen && !document.fullscreenElement) {
          try { wrap.requestFullscreen().catch(function () {}); } catch (e) {}
        }
      } else if (document.fullscreenElement === wrap && document.exitFullscreen) {
        try { document.exitFullscreen().catch(function () {}); } catch (e) {}
      }
      clampPan();
      applyZoom();
    }
    document.addEventListener("fullscreenchange", function () {
      if (!document.fullscreenElement && zoomState.fs) {
        zoomState.fs = false;
        wrap.classList.remove("is-fullscreen");
        if (fsBtn) { fsBtn.setAttribute("aria-pressed", "false"); fsBtn.textContent = "⤢"; }
        applyZoom();
      }
    });
    wrap._lbResetZoom = function () { setZoom(1); };
    wrap._lbExitFs = function () { if (zoomState.fs) setFs(false); };
    wrap._lbIsFs = function () { return zoomState.fs; };

    wrap.addEventListener("click", function (e) {
      if (e.target.closest("[data-lb-close]")) { e.preventDefault(); e.stopPropagation(); lbClose(); }
      else if (e.target.closest("[data-lb-prev]")) { e.preventDefault(); e.stopPropagation(); lbStep(-1); }
      else if (e.target.closest("[data-lb-next]")) { e.preventDefault(); e.stopPropagation(); lbStep(1); }
      else if (e.target.closest("[data-lb-zin]")) { e.preventDefault(); e.stopPropagation(); setZoom(zoomState.scale + 0.5); }
      else if (e.target.closest("[data-lb-zout]")) { e.preventDefault(); e.stopPropagation(); setZoom(zoomState.scale - 0.5); }
      else if (e.target.closest("[data-lb-zreset]")) { e.preventDefault(); e.stopPropagation(); setZoom(1); }
      else if (e.target.closest("[data-lb-fs]")) { e.preventDefault(); e.stopPropagation(); setFs(!zoomState.fs); }
      else if (e.target.closest("[data-lb-share]")) {
        e.preventDefault(); e.stopPropagation();
        var curIt = lbItems[lbIdx] || {};
        if (window.DAShare && DAShare.open) {
          DAShare.open({
            kind: curIt.kind || "photo",
            title: curIt.title || document.title,
            eyebrow: curIt.eyebrow || "",
            subtitle: curIt.resume || "",
            meta: curIt.meta || "",
            url: curIt.href || location.href,
            image: curIt.src || ""
          });
        }
      }
    });

    // Double-click zoom on desktop
    media.addEventListener("dblclick", function (e) {
      if (e.target.closest("button")) return;
      e.preventDefault();
      setZoom(zoomState.scale > 1.05 ? 1 : 2.2);
    });

    // Mouse wheel zoom
    media.addEventListener("wheel", function (e) {
      if (!lbEl || lbEl.hidden) return;
      e.preventDefault();
      var delta = e.deltaY < 0 ? 0.28 : -0.28;
      setZoom(zoomState.scale + delta);
    }, { passive: false });

    // Mouse drag to pan when zoomed
    var mDrag = null;
    media.addEventListener("mousedown", function (e) {
      if (zoomState.scale <= 1.01 || e.target.closest("button") || e.button !== 0) return;
      e.preventDefault();
      mDrag = { sx: e.clientX, sy: e.clientY, tx: zoomState.tx, ty: zoomState.ty };
      media.classList.add("is-panning");
    });
    window.addEventListener("mousemove", function (e) {
      if (!mDrag) return;
      zoomState.tx = mDrag.tx + (e.clientX - mDrag.sx);
      zoomState.ty = mDrag.ty + (e.clientY - mDrag.sy);
      applyZoom();
    });
    window.addEventListener("mouseup", function () {
      if (!mDrag) return;
      mDrag = null;
      media.classList.remove("is-panning");
    });

    // Touch: pinch-to-zoom, 1-finger pan when zoomed, double-tap zoom, horizontal swipe nav when 1x
    var tSwipe = null, tPan = null, tPinch = null, lastTap = 0;
    media.addEventListener("touchstart", function (e) {
      if (e.target.closest("button")) return;
      if (e.touches.length === 2) {
        tSwipe = null; tPan = null;
        var dx = e.touches[0].clientX - e.touches[1].clientX;
        var dy = e.touches[0].clientY - e.touches[1].clientY;
        tPinch = { dist: Math.hypot(dx, dy) || 1, startScale: zoomState.scale };
        return;
      }
      if (e.touches.length === 1) {
        var now = Date.now();
        if (now - lastTap < 300) {
          lastTap = 0;
          setZoom(zoomState.scale > 1.05 ? 1 : 2.2);
          return;
        }
        lastTap = now;
        if (zoomState.scale > 1.01) {
          tPan = { sx: e.touches[0].clientX, sy: e.touches[0].clientY, tx: zoomState.tx, ty: zoomState.ty };
          tSwipe = null;
        } else {
          tSwipe = { x: e.touches[0].clientX, y: e.touches[0].clientY };
          tPan = null;
        }
      }
    }, { passive: true });
    media.addEventListener("touchmove", function (e) {
      if (tPinch && e.touches.length === 2) {
        e.preventDefault();
        var dx = e.touches[0].clientX - e.touches[1].clientX;
        var dy = e.touches[0].clientY - e.touches[1].clientY;
        var dist = Math.hypot(dx, dy) || 1;
        setZoom(tPinch.startScale * (dist / tPinch.dist));
        return;
      }
      if (tPan && e.touches.length === 1 && zoomState.scale > 1.01) {
        e.preventDefault();
        zoomState.tx = tPan.tx + (e.touches[0].clientX - tPan.sx);
        zoomState.ty = tPan.ty + (e.touches[0].clientY - tPan.sy);
        applyZoom();
      }
    }, { passive: false });
    media.addEventListener("touchend", function (e) {
      if (tPinch && e.touches.length < 2) { tPinch = null; return; }
      if (tPan) { tPan = null; return; }
      if (!tSwipe || lbItems.length < 2 || zoomState.scale > 1.01) { tSwipe = null; return; }
      var dx = e.changedTouches[0].clientX - tSwipe.x, dy = e.changedTouches[0].clientY - tSwipe.y;
      tSwipe = null;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) lbStep(dx < 0 ? 1 : -1);
    }, { passive: true });

    document.addEventListener("keydown", function (e) {
      if (!lbEl || lbEl.hidden) return;
      if (e.key === "Escape") {
        e.preventDefault();
        if (wrap._lbIsFs && wrap._lbIsFs()) { wrap._lbExitFs(); return; }
        lbClose();
      }
      else if (e.key === "+" || e.key === "=") { e.preventDefault(); setZoom(zoomState.scale + 0.5); }
      else if (e.key === "-") { e.preventDefault(); setZoom(zoomState.scale - 0.5); }
      else if (e.key === "0") { e.preventDefault(); setZoom(1); }
      else if (e.key === "f" || e.key === "F") { e.preventDefault(); setFs(!zoomState.fs); }
      else if (e.key === "ArrowLeft" && lbItems.length > 1) { e.preventDefault(); lbStep(-1); }
      else if (e.key === "ArrowRight" && lbItems.length > 1) { e.preventDefault(); lbStep(1); }
      else if (e.key === "Tab") {
        var box = lbEl.querySelector(".da-lb__box");
        if (!box) return;
        var focusables = Array.prototype.slice.call(box.querySelectorAll('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])')).filter(function (el) {
          return !el.hidden && !el.closest("[hidden]") && el.offsetParent !== null;
        });
        if (!focusables.length) { e.preventDefault(); return; }
        var first = focusables[0], last = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !box.contains(document.activeElement)) { e.preventDefault(); last.focus(); }
        } else {
          if (document.activeElement === last || !box.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
        }
      }
    });
    lbEl = wrap;
    return wrap;
  }

  function lbPaint() {
    var it = lbItems[lbIdx] || {};
    var box = lbCreate();
    if (box._lbResetZoom) box._lbResetZoom();
    var im = box.querySelector(".da-lb__img");
    im.src = it.src || "";
    im.alt = it.alt || it.title || "";
    im.classList.toggle("is-square", !!it.square);
    var ey = box.querySelector(".da-lb__eyebrow");
    ey.textContent = it.eyebrow || ""; ey.hidden = !it.eyebrow;
    var ti = box.querySelector(".da-lb__title");
    ti.textContent = it.title || (LANG === "en" ? "Photo information" : "Informasi foto");
    var mt = box.querySelector(".da-lb__meta");
    mt.textContent = it.meta || ""; mt.hidden = !it.meta;
    var dl = box.querySelector(".da-lb__facts");
    while (dl.firstChild) dl.removeChild(dl.firstChild);
    var facts = Array.isArray(it.facts) ? it.facts.filter(function (f) { return f && f[1]; }) : [];
    facts.forEach(function (f) {
      var div = document.createElement("div");
      var dt = document.createElement("dt"); dt.textContent = f[0];
      var dd = document.createElement("dd"); dd.textContent = f[1];
      div.appendChild(dt); div.appendChild(dd); dl.appendChild(div);
    });
    dl.hidden = !facts.length;
    var rs = box.querySelector(".da-lb__resume");
    while (rs.firstChild) rs.removeChild(rs.firstChild);
    var text = (it.resume || "").trim();
    if (text) {
      text.split(/\n+/).forEach(function (line) {
        if (!line.trim()) return;
        var p = document.createElement("p"); p.textContent = line.trim(); rs.appendChild(p);
      });
    } else {
      var emp = document.createElement("p");
      emp.className = "da-lb__empty";
      emp.textContent = it.alt || (LANG === "en" ? "No additional notes for this photo yet." : "Belum ada keterangan tambahan untuk foto ini.");
      rs.appendChild(emp);
    }
    var la = box.querySelector(".da-lb__link");
    var safeHref = safeLink(it.href);
    if (safeHref) { la.href = safeHref; la.textContent = it.hrefLabel || (LANG === "en" ? "View full page →" : "Lihat selengkapnya →"); la.hidden = false; }
    else { la.removeAttribute("href"); la.hidden = true; }
    var shBtn = box.querySelector("[data-lb-share]");
    if (shBtn) shBtn.hidden = !(window.DAShare && DAShare.open);
    var multi = lbItems.length > 1;
    box.querySelector("[data-lb-prev]").hidden = !multi;
    box.querySelector("[data-lb-next]").hidden = !multi;
  }

  function lbOpen(itemOrList, index) {
    lbItems = Array.isArray(itemOrList) ? itemOrList : [itemOrList];
    lbIdx = Math.max(0, Math.min(lbItems.length - 1, index || 0));
    lbPrevFocus = document.activeElement;
    var box = lbCreate();
    lbPaint();
    box.hidden = false;
    box.style.display = "grid";
    document.body.classList.add("is-lb-open");
    var cl = box.querySelector(".da-lb__close");
    if (cl) cl.focus();
  }
  function lbStep(d) {
    if (lbItems.length < 2) return;
    lbIdx = (lbIdx + d + lbItems.length) % lbItems.length;
    lbPaint();
  }
  function lbClose() {
    if (!lbEl) return;
    if (lbEl._lbExitFs) lbEl._lbExitFs();
    if (lbEl._lbResetZoom) lbEl._lbResetZoom();
    lbEl.hidden = true;
    lbEl.style.display = "none";
    document.body.classList.remove("is-lb-open");
    var prev = lbPrevFocus;
    lbPrevFocus = null;
    if (prev && prev.focus) try { prev.focus(); } catch (e) {}
  }

  function itemFromEl(el) {
    var im = el.tagName === "IMG" ? el : el.querySelector("img");
    var fig = el.closest("figure");
    var cap = fig && fig.querySelector("figcaption") ? fig.querySelector("figcaption").textContent.trim() : "";
    return {
      src: el.getAttribute("data-lb-src") || (im ? im.currentSrc || im.src : ""),
      alt: el.getAttribute("data-lb-alt") || (im ? im.alt : ""),
      eyebrow: el.getAttribute("data-lb-eyebrow") || "",
      title: el.getAttribute("data-lb-title") || el.getAttribute("data-lb-caption") || cap || (im ? im.alt : ""),
      meta: el.getAttribute("data-lb-meta") || "",
      resume: el.getAttribute("data-lb-resume") || cap || "",
      href: el.getAttribute("data-lb-href") || "",
      hrefLabel: el.getAttribute("data-lb-href-label") || "",
      square: el.hasAttribute("data-lb-square")
    };
  }

  // Delegasi klik untuk semua elemen [data-lightbox] serta foto galeri / cerita
  document.addEventListener("click", function (e) {
    var trig = e.target.closest("[data-lightbox], .story__cover img, .story__figure img, .gallery img, .ba img");
    if (!trig) return;
    if (trig.tagName === "IMG" && trig.closest("a")) return;
    e.preventDefault();
    e.stopPropagation();
    var group = trig.getAttribute("data-lb-group");
    if (group) {
      var els = Array.prototype.slice.call(document.querySelectorAll('[data-lb-group="' + group + '"]'));
      var idx = Math.max(0, els.indexOf(trig));
      lbOpen(els.map(itemFromEl), idx);
    } else {
      lbOpen(itemFromEl(trig), 0);
    }
  });

  window.DALightbox = { open: lbOpen, close: lbClose };

  /* 5. Pemilih lingkup (beranda): 3 pertanyaan → rekomendasi layanan + isi brief / WhatsApp */
  var REC = {
    id: {
      db: ["Design & Build", "Satu kontrak dari desain, RAB, izin PBG, sampai konstruksi — paling sedikit koordinasi untuk Anda."],
      arsitek: ["Jasa arsitek", "Kami mulai dari desain dan gambar kerja; konstruksi bisa menyusul dengan kami atau kontraktor pilihan Anda."],
      kontraktor: ["Kontraktor rumah", "Gambar sudah ada — kami hitung RAB terbuka per item lalu bangun sesuai gambar."],
      renovasi: ["Renovasi rumah", "Survei kondisi, desain perubahan, RAB per item, dan izin PBG perubahan bila diperlukan."],
      interior: ["Desain & build interior", "Desain interior sampai produksi furnitur dan pemasangan oleh satu tim."],
      steps: { ide: "Langkah berikut: konsultasi & survei lokasi, lalu konsep desain.", lahan: "Langkah berikut: survei lahan/bangunan, ukur, dan konsep desain.", gambar: "Langkah berikut: kirim gambar Anda untuk kami hitung RAB.", izin: "Langkah berikut: kirim gambar & PBG untuk penawaran harga konstruksi." },
      prio: { satu: "Anda cukup berurusan dengan satu tim.", biaya: "RAB terbuka per item sejak awal, termin mengikuti progres.", desain: "Desain dikembangkan bersama arsitek kami.", cepat: "Jadwal Kurva S disepakati di kontrak; progres bisa Anda pantau di portal klien." },
      title: "Rekomendasi untuk Anda", more: "Lihat layanan", brief: "Kirim brief", waBtn: "Tanya via WhatsApp", waMsg: "Halo do/ing architecture, saya tertarik layanan "
    },
    en: {
      db: ["Design & Build", "One contract from design, cost plan and permit to construction — the least coordination for you."],
      arsitek: ["Architectural design", "We start with design and construction drawings; building can follow with us or your own contractor."],
      kontraktor: ["House construction", "Your drawings are ready — we price an open, itemised cost plan and build to the drawings."],
      renovasi: ["House renovation", "Condition survey, alteration design, itemised cost plan and permit amendment where needed."],
      interior: ["Interior design & build", "Interior design through joinery production and installation by one team."],
      steps: { ide: "Next: consultation and site visit, then a design concept.", lahan: "Next: site/building survey, measurements and a design concept.", gambar: "Next: send your drawings so we can price them.", izin: "Next: send drawings and permit for a construction quote." },
      prio: { satu: "You deal with a single team.", biaya: "An itemised cost plan from day one; payments follow progress.", desain: "Design developed with our architects.", cepat: "The S-curve schedule is set in the contract and visible in the client portal." },
      title: "Our recommendation", more: "See the service", brief: "Send a brief", waBtn: "Ask on WhatsApp", waMsg: "Hello do/ing architecture, I'm interested in "
    }
  };
  var SVC_KEY = { db: "db", arsitek: "arsitek", kontraktor: "kontraktor", renovasi: "renovasi", interior: "interior" };
  function scopePick(v) {
    if (v.tipe === "interior") return "interior";
    if (v.tipe === "renovasi") return "renovasi";
    if (v.tahap === "gambar" || v.tahap === "izin") return "kontraktor";
    if (v.prioritas === "desain" && v.tahap === "ide") return "arsitek";
    return "db";
  }
  document.querySelectorAll("[data-scope]").forEach(function (form) {
    var lang = form.getAttribute("data-lang") === "en" ? "en" : "id", R = REC[lang], out = form.querySelector(".scope__result");
    var svc = {}; try { svc = JSON.parse(form.getAttribute("data-svc") || "{}"); } catch (e) {}
    function esc(t) { var d = document.createElement("div"); d.textContent = t; return d.innerHTML; }
    function update() {
      var v = {};
      ["tipe", "tahap", "prioritas"].forEach(function (k) { var c = form.querySelector('input[name="sc-' + k + '"]:checked'); v[k] = c ? c.value : ""; });
      if (!v.tipe || !v.tahap || !v.prioritas) { out.hidden = true; return; }
      var key = scopePick(v), rec = R[key], s = svc[SVC_KEY[key]] || svc[Object.keys(svc)[0]] || {};
      var labels = Array.prototype.map.call(form.querySelectorAll("input:checked"), function (c) { return c.nextElementSibling.textContent; });
      var msg = R.waMsg + rec[0] + ". " + labels.join(" · ") + ".";
      var wa = "https://wa.me/" + (form.getAttribute("data-wa") || "") + "?text=" + encodeURIComponent(msg);
      var brief = (form.getAttribute("data-brief-url") || "#") + "?lingkup=" + encodeURIComponent(rec[0]) + "&pesan=" + encodeURIComponent(labels.join(" · ")) + "#brief";
      out.innerHTML = "<p class=\"eyebrow\">" + esc(R.title) + "</p><h3>" + esc(rec[0]) + "</h3><p>" + esc(rec[1]) + "</p><ul><li>" + esc(R.steps[v.tahap] || "") + "</li><li>" + esc(R.prio[v.prioritas] || "") + "</li></ul>" +
        '<div class="btn-row"><a class="btn btn--primary" href="' + esc(brief) + '">' + esc(R.brief) + '</a><a class="btn btn--secondary" href="' + esc(wa) + '">' + esc(R.waBtn) + "</a>" +
        (s.href ? '<a class="link-arrow" href="' + esc(s.href) + '">' + esc(R.more) + " →</a>" : "") + "</div>";
      out.hidden = false;
    }
    form.addEventListener("change", update);
    form.addEventListener("submit", function (e) { e.preventDefault(); });
  });
  // isi form brief dari pemilih lingkup (?lingkup=…&pesan=…)
  (function () {
    var q = new URLSearchParams(location.search), l = q.get("lingkup"), m = q.get("pesan");
    if (!l && !m) return;
    var ta = document.querySelector("form[data-brief] textarea[name=pesan]");
    if (ta && !ta.value) ta.value = (l ? l + ". " : "") + (m || "");
  })();

  /* 6. Slider sebelum/sesudah: .ba (2 figure) → geser untuk membandingkan */
  document.querySelectorAll(".ba").forEach(function (ba, n) {
    var figs = ba.querySelectorAll("figure");
    if (figs.length !== 2 || !figs[0].querySelector("img") || !figs[1].querySelector("img")) return;
    ba.classList.add("ba--slider");
    var range = document.createElement("input");
    range.type = "range"; range.min = "0"; range.max = "100"; range.value = "50"; range.className = "ba__range";
    range.setAttribute("aria-label", LANG === "en" ? "Drag to compare before and after" : "Geser untuk membandingkan sebelum dan sesudah");
    range.step = "1";
    var handle = document.createElement("span"); handle.className = "ba__handle"; handle.setAttribute("aria-hidden", "true");
    ba.appendChild(handle); ba.appendChild(range);
    function set(v) {
      ba.style.setProperty("--ba", v + "%");
      range.setAttribute("aria-valuetext", LANG === "en" ? v + "% before, " + (100 - v) + "% after" : v + "% sebelum, " + (100 - v) + "% sesudah");
    }
    range.addEventListener("input", function () { set(range.value); });
    set(50);
  });

  /* 8. WhatsApp melayang: menyingkir selama tombol WhatsApp lain, form brief, atau pemilih lingkup terlihat (tidak menutupi CTA / kolom isian) */
  (function () {
    var fab = document.querySelector(".wa-float");
    if (!fab || !("IntersectionObserver" in window)) return;
    var seen = new Set();
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) seen.add(en.target); else seen.delete(en.target); });
      fab.classList.toggle("is-away", seen.size > 0);
    });
    document.querySelectorAll('a[href*="wa.me"]:not(.wa-float), form[data-brief], .scope__result').forEach(function (n) { io.observe(n); });
  })();

  /* 7. Tombol cetak / unduh PDF (profil perusahaan) */
  document.addEventListener("click", function (e) { if (e.target.closest("[data-print]")) { e.preventDefault(); window.print(); } });

  /* 9. Gerak arsitektural, progres gulir, ticker angka, & 5 langkah interaktif */
  (function () {
    var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!reduced) document.documentElement.classList.add("has-motion");

    // 9a. Garis progres gulir + header.is-scrolled + paralaks hero halus
    var bar = document.querySelector("[data-scroll-bar]");
    var header = document.querySelector(".site-header");
    var parallax = reduced ? null : document.querySelector("[data-parallax] img");
    var raf = 0;
    var paintScroll = function () {
      raf = 0;
      var y = window.scrollY || window.pageYOffset || 0;
      var doc = document.documentElement;
      var max = Math.max(1, doc.scrollHeight - window.innerHeight);
      if (bar) bar.style.transform = "scaleX(" + Math.min(1, Math.max(0, y / max)).toFixed(4) + ")";
      if (header) header.classList.toggle("is-scrolled", y > 12);
      if (parallax && y < window.innerHeight * 1.2) {
        parallax.style.transform = "translate3d(0," + (y * 0.14).toFixed(1) + "px,0) scale(1.04)";
      }
    };
    var onScroll = function () { if (!raf) raf = window.requestAnimationFrame(paintScroll); };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    paintScroll();

    // 9b. Reveal satu kali + gambar garis rambut (IntersectionObserver)
    var revealNodes = Array.prototype.slice.call(document.querySelectorAll("[data-reveal], [data-draw-line], .reveal-line"));
    if (revealNodes.length) {
      if (reduced || !("IntersectionObserver" in window)) {
        revealNodes.forEach(function (el) { el.classList.add("is-visible"); });
      } else {
        var io = new IntersectionObserver(function (entries) {
          entries.forEach(function (en) {
            if (en.isIntersecting) {
              en.target.classList.add("is-visible");
              io.unobserve(en.target);
            }
          });
        }, { threshold: 0.12, rootMargin: "0px 0px -6% 0px" });
        revealNodes.forEach(function (el) { io.observe(el); });
      }
    }

    // 9c. Ticker angka studio (halus, sekali jalan)
    var tickers = Array.prototype.slice.call(document.querySelectorAll("[data-ticker]"));
    if (tickers.length && !reduced && "IntersectionObserver" in window) {
      var tio = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (!en.isIntersecting) return;
          var el = en.target;
          tio.unobserve(el);
          var target = parseInt(el.getAttribute("data-ticker"), 10);
          var suffix = el.getAttribute("data-suffix") || "";
          if (isNaN(target) || target <= 1) { el.textContent = (isNaN(target) ? "" : target) + suffix; return; }
          var start = performance.now(), dur = target >= 50 ? 900 : 550;
          var step = function (now) {
            var t = Math.min(1, (now - start) / dur);
            var eased = 1 - Math.pow(1 - t, 3);
            el.textContent = Math.round(eased * target) + suffix;
            if (t < 1) window.requestAnimationFrame(step);
            else el.textContent = target + suffix;
          };
          window.requestAnimationFrame(step);
        });
      }, { threshold: 0.4 });
      tickers.forEach(function (el) { tio.observe(el); });
    }

    // 9d. 5 langkah Design & Build interaktif (klik / hover menampilkan deliverable & durasi)
    document.querySelectorAll("[data-arch-steps]").forEach(function (wrap) {
      var items = Array.prototype.slice.call(wrap.querySelectorAll("[data-step-item]"));
      var fill = wrap.querySelector("[data-step-fill]");
      var dNo = wrap.querySelector("[data-step-dno]");
      var dOut = wrap.querySelector("[data-step-dout]");
      var dDur = wrap.querySelector("[data-step-ddur]");
      if (!items.length) return;
      var activate = function (idx) {
        items.forEach(function (li, i) {
          var on = i === idx;
          li.classList.toggle("is-active", on);
          li.classList.toggle("is-passed", i <= idx);
          var btn = li.querySelector(".arch-step__btn");
          if (btn) btn.setAttribute("aria-pressed", on ? "true" : "false");
        });
        var cur = items[idx];
        if (fill) fill.style.transform = "scaleX(" + ((idx + 1) / items.length).toFixed(4) + ")";
        if (dNo) dNo.textContent = (cur.getAttribute("data-step-no") || "") + " · " + (cur.getAttribute("data-step-title") || "");
        if (dOut) dOut.textContent = cur.getAttribute("data-step-out") || "";
        if (dDur) dDur.textContent = cur.getAttribute("data-step-dur") || "";
      };
      items.forEach(function (li, idx) {
        var btn = li.querySelector(".arch-step__btn");
        if (!btn) return;
        btn.addEventListener("click", function () { activate(idx); });
        btn.addEventListener("mouseenter", function () { if (window.matchMedia("(hover: hover)").matches) activate(idx); });
      });
      activate(0);
    });
  })();

  /* 9. Transisi Character Morph saat pindah bahasa ID <-> EN (tetap di halaman & titik scroll yang sama, termasuk Portofolio & Jurnal) */
  (function () {
    var SKEY = "da_lang_scroll";
    var GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/·—";
    var morphBusy = false;

    function resolveTargetUrl(anchor, nextLang) {
      var curPath = location.pathname || "/";
      var curSearch = location.search || "";
      var curHash = location.hash || "";

      // 1. Dynamic reader: /proyek/kabar/?id=... <-> /en/projects/stories/?id=...
      if (/^\/proyek\/kabar\/?$/i.test(curPath) && nextLang === "en") return "/en/projects/stories/" + curSearch + curHash;
      if (/^\/en\/projects\/stories\/?$/i.test(curPath) && nextLang === "id") return "/proyek/kabar/" + curSearch + curHash;
      if (/^\/jurnal\/baca\/?$/i.test(curPath) && nextLang === "en") return "/en/journal/read/" + curSearch + curHash;
      if (/^\/en\/journal\/read\/?$/i.test(curPath) && nextLang === "id") return "/jurnal/baca/" + curSearch + curHash;

      // 2. SSG static portfolio/journal pages: /proyek/<slug>/ <-> /en/projects/<slug>/ & /jurnal/<slug>/ <-> /en/journal/<slug>/
      var mPfId = curPath.match(/^\/proyek\/([^/]+)\/?$/i);
      if (mPfId && mPfId[1].toLowerCase() !== "kabar" && nextLang === "en") {
        return "/en/projects/" + mPfId[1] + "/" + curSearch + curHash;
      }
      var mPfEn = curPath.match(/^\/en\/projects\/([^/]+)\/?$/i);
      if (mPfEn && mPfEn[1].toLowerCase() !== "stories" && nextLang === "id") {
        return "/proyek/" + mPfEn[1] + "/" + curSearch + curHash;
      }
      var mJrId = curPath.match(/^\/jurnal\/([^/]+)\/?$/i);
      if (mJrId && mJrId[1].toLowerCase() !== "baca" && nextLang === "en") {
        return "/en/journal/" + mJrId[1] + "/" + curSearch + curHash;
      }
      var mJrEn = curPath.match(/^\/en\/journal\/([^/]+)\/?$/i);
      if (mJrEn && mJrEn[1].toLowerCase() !== "read" && nextLang === "id") {
        return "/jurnal/" + mJrEn[1] + "/" + curSearch + curHash;
      }

      // 3. Cek <link rel="alternate" hreflang="..."> bila halaman SSG lama punya href salah ke Hero
      var alt = document.head.querySelector('link[rel="alternate"][hreflang="' + nextLang + '"]');
      if (alt && alt.href) {
        try {
          var au = new URL(alt.href, location.href);
          if (au.origin === location.origin) {
            var aHref = anchor ? new URL(anchor.getAttribute("href") || "", location.href) : null;
            var isAnchorHome = aHref && (aHref.pathname === "/" || aHref.pathname === "/en/" || aHref.pathname === "/en");
            var isCurHome = curPath === "/" || curPath === "/en/" || curPath === "/en" || curPath === "/index.html" || curPath === "/en/index.html";
            if (!isCurHome && isAnchorHome && au.pathname !== "/" && au.pathname !== "/en/") {
              return au.pathname + curSearch + curHash;
            }
          }
        } catch (e) {}
      }

      if (anchor) {
        try {
          var u = new URL(anchor.getAttribute("href") || "", location.href);
          return u.pathname + (u.search || curSearch) + (u.hash || curHash);
        } catch (e) {}
      }
      return nextLang === "en" ? "/en/" : "/";
    }

    function collectVisibleTextNodes(root) {
      var list = [];
      if (!root) return list;
      var vh = window.innerHeight || 800;
      var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
      var node;
      while ((node = walker.nextNode())) {
        var val = node.nodeValue || "";
        if (!val.trim()) continue;
        var p = node.parentElement;
        if (!p || p.closest("script, style, svg, noscript, .da-chat, .da-lb, .da-td, .da-sh")) continue;
        var rect = p.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) continue;
        if (rect.bottom < -120 || rect.top > vh + 180) continue;
        list.push({ node: node, target: val });
      }
      return list;
    }

    function runCharMorph(targets, done) {
      var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reduce || !targets.length) {
        if (done) done();
        return;
      }
      var dur = 660;
      var t0 = performance.now();
      document.documentElement.classList.add("is-lang-morphing");

      function frame(now) {
        var p = Math.min(1, (now - t0) / dur);
        // easeOutCubic
        var ease = 1 - Math.pow(1 - p, 3);
        for (var i = 0; i < targets.length; i++) {
          var item = targets[i];
          var txt = item.target;
          var len = txt.length;
          if (p >= 1) {
            item.node.nodeValue = txt;
            continue;
          }
          var reveal = Math.floor(ease * len);
          var out = txt.slice(0, reveal);
          var tailEnd = Math.min(len, reveal + 10);
          for (var j = reveal; j < tailEnd; j++) {
            var ch = txt.charAt(j);
            if (/\s/.test(ch)) {
              out += ch;
            } else {
              var idx = (j * 7 + Math.floor(now / 42) + i * 3) % GLYPHS.length;
              out += GLYPHS.charAt(idx);
            }
          }
          if (tailEnd < len) {
            out += txt.slice(tailEnd).replace(/\S/g, "·");
          }
          item.node.nodeValue = out;
        }
        if (p < 1) {
          requestAnimationFrame(frame);
        } else {
          document.documentElement.classList.remove("is-lang-morphing");
          if (done) done();
        }
      }
      requestAnimationFrame(frame);
    }

    function swapHeadMeta(nextDoc, nextLang) {
      document.documentElement.setAttribute("lang", nextLang);
      if (nextDoc.title) document.title = nextDoc.title;
      var desc = nextDoc.head.querySelector('meta[name="description"]');
      var curDesc = document.head.querySelector('meta[name="description"]');
      if (desc && curDesc) curDesc.setAttribute("content", desc.getAttribute("content") || "");
      var canon = nextDoc.head.querySelector('link[rel="canonical"]');
      var curCanon = document.head.querySelector('link[rel="canonical"]');
      if (canon && curCanon) curCanon.setAttribute("href", canon.getAttribute("href") || "");
      ["id", "en", "x-default"].forEach(function (hl) {
        var na = nextDoc.head.querySelector('link[rel="alternate"][hreflang="' + hl + '"]');
        var ca = document.head.querySelector('link[rel="alternate"][hreflang="' + hl + '"]');
        if (na && ca) ca.setAttribute("href", na.getAttribute("href") || "");
      });
    }

    function absUrl(raw, baseHref) {
      if (!raw || /^(https?:|data:|blob:|\/)/i.test(raw)) return raw;
      try {
        var u = new URL(raw, baseHref);
        return u.origin === location.origin ? (u.pathname + u.search + u.hash) : u.href;
      } catch (e) { return raw; }
    }

    function morphTo(targetUrl, nextLang, pushHist) {
      if (morphBusy) return;
      if (location.protocol === "file:" || !window.fetch || !window.DOMParser) {
        try {
          var maxH = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
          sessionStorage.setItem(SKEY, JSON.stringify({
            y: Math.round(window.scrollY || 0),
            ratio: Math.min(1, Math.max(0, (window.scrollY || 0) / maxH)),
            ts: Date.now()
          }));
        } catch (e) {}
        location.href = targetUrl;
        return;
      }

      morphBusy = true;
      var savedY = window.scrollY || window.pageYOffset || 0;
      var isDynamicReader = /^\/(proyek\/kabar|en\/projects\/stories|jurnal\/baca|en\/journal\/read)\/?$/i.test(location.pathname);

      // Snapshot gambar CMS yang sudah termuat dengan path absolut agar tidak pernah 404 saat depth URL berubah (/ <-> /en/)
      var loadedCmsImgs = {};
      document.querySelectorAll("[data-cms-img]").forEach(function (w) {
        var k = w.getAttribute("data-cms-img");
        var im = w.tagName === "IMG" ? w : w.querySelector("img");
        if (k && im && im.classList.contains("cms-photo") && im.src) {
          var resolvedSrc = absUrl(im.getAttribute("src") || im.src, location.href);
          var rawSs = im.getAttribute("srcset") || "";
          var resolvedSs = rawSs ? rawSs.split(",").map(function (part) {
            var t = part.trim().split(/\s+/);
            return t[0] ? (absUrl(t[0], location.href) + (t[1] ? " " + t[1] : "")) : "";
          }).filter(Boolean).join(", ") : "";
          loadedCmsImgs[k] = { src: resolvedSrc, srcset: resolvedSs };
        }
      });

      var absTargetHref = new URL(targetUrl, location.href).href;

      fetch(targetUrl, { credentials: "same-origin" })
        .then(function (r) {
          if (!r.ok) throw new Error("http " + r.status);
          return r.text();
        })
        .then(function (html) {
          var nextDoc = new DOMParser().parseFromString(html, "text/html");
          var nextMain = nextDoc.querySelector("main");
          var curMain = document.querySelector("main");
          if (!nextMain || !curMain) throw new Error("no main");

          // Update URL & head metadata
          if (pushHist) {
            try { history.pushState({ lang: nextLang, url: targetUrl }, "", targetUrl); } catch (e) {}
          }
          swapHeadMeta(nextDoc, nextLang);

          // Update header logo, nav & lang-switch
          var nextLogo = nextDoc.querySelector("header.site-header .logo");
          var curLogo = document.querySelector("header.site-header .logo");
          if (nextLogo && curLogo) {
            curLogo.setAttribute("href", absUrl(nextLogo.getAttribute("href") || "", absTargetHref));
          }
          var nextNav = nextDoc.querySelector("#site-nav ul");
          var curNav = document.querySelector("#site-nav ul");
          if (nextNav && curNav) curNav.innerHTML = nextNav.innerHTML;

          var nextSw = nextDoc.querySelector(".lang-switch");
          var curSw = document.querySelector(".lang-switch");
          if (nextSw && curSw) {
            curSw.innerHTML = nextSw.innerHTML;
            curSw.setAttribute("aria-label", nextSw.getAttribute("aria-label") || "");
          }
          // Pastikan aria-current dan href pada .lang-switch sinkron dengan bahasa baru
          document.querySelectorAll(".lang-switch a").forEach(function (a) {
            var al = (a.getAttribute("lang") || a.getAttribute("hreflang") || "").slice(0, 2).toLowerCase();
            if (al === nextLang) a.setAttribute("aria-current", "true");
            else a.removeAttribute("aria-current");
            if (isDynamicReader) {
              a.setAttribute("href", a.getAttribute("href").split("?")[0] + location.search);
            }
          });

          // Update footer & WA float
          var nextFoot = nextDoc.querySelector("footer.site-footer");
          var curFoot = document.querySelector("footer.site-footer");
          if (nextFoot && curFoot) curFoot.innerHTML = nextFoot.innerHTML;

          var nextWa = nextDoc.querySelector("a.wa-float");
          var curWa = document.querySelector("a.wa-float");
          if (nextWa && curWa) {
            curWa.setAttribute("href", nextWa.getAttribute("href") || curWa.getAttribute("href"));
            curWa.setAttribute("aria-label", nextWa.getAttribute("aria-label") || "WhatsApp");
          }

          // Update <main>
          if (!isDynamicReader) {
            // Pertahankan flipbook PDF yang sudah dimuat agar tidak reset ke HTML bawaan saat pindah bahasa
            var liveFb = curMain.querySelector("[data-flipbook]");
            var hasNextFb = !!nextMain.querySelector("[data-flipbook]");
            if (liveFb && hasNextFb && liveFb.parentNode) {
              liveFb.parentNode.removeChild(liveFb);
            } else {
              liveFb = null;
            }
            if (nextMain.hasAttribute("data-root")) {
              curMain.setAttribute("data-root", nextMain.getAttribute("data-root") || "");
            }
            // Normalisasi src gambar relatif di nextMain agar cocok dengan URL baru
            nextMain.querySelectorAll("img[src]").forEach(function (im) {
              var s = im.getAttribute("src") || "";
              if (s && !/^(https?:|data:|blob:|\/)/i.test(s)) {
                im.setAttribute("src", absUrl(s, absTargetHref));
              }
            });
            curMain.innerHTML = nextMain.innerHTML;
            if (liveFb) {
              var nextFbPlaceholder = curMain.querySelector("[data-flipbook]");
              if (nextFbPlaceholder && nextFbPlaceholder.parentNode) {
                nextFbPlaceholder.parentNode.replaceChild(liveFb, nextFbPlaceholder);
              }
            }
            // Pertahankan foto CMS yang sudah tampil agar 0 kedip & 0 broken image
            curMain.querySelectorAll("[data-cms-img]").forEach(function (w) {
              var k = w.getAttribute("data-cms-img");
              var prev = k && loadedCmsImgs[k];
              if (!prev) return;
              var im = w.tagName === "IMG" ? w : w.querySelector("img");
              if (im) {
                im.setAttribute("src", prev.src);
                if (prev.srcset) im.setAttribute("srcset", prev.srcset);
                im.classList.add("cms-photo");
                w.classList.add("has-cms-photo");
              }
            });
          }

          // Re-apply semua modul dinamis dengan bahasa baru
          if (window.DASiteContent && window.DASiteContent.setLang) window.DASiteContent.setLang(nextLang);
          if (window.DAPortfolio && window.DAPortfolio.setLang) window.DAPortfolio.setLang(nextLang);
          if (window.DAJurnal && window.DAJurnal.setLang) window.DAJurnal.setLang(nextLang);
          if (window.DATeam && window.DATeam.setLang) window.DATeam.setLang(nextLang);
          if (window.DAFlipbook && window.DAFlipbook.setLang) window.DAFlipbook.setLang(nextLang);
          applyProfileDownload();

          // Pastikan semua elemen reveal langsung terlihat (site.css memakai .is-visible)
          curMain.querySelectorAll("[data-reveal], .reveal-line, [data-draw-line]").forEach(function (el) {
            el.classList.add("is-visible");
          });
          curMain.querySelectorAll("[data-ticker]").forEach(function (el) {
            var tv = parseInt(el.getAttribute("data-ticker"), 10);
            var sf = el.getAttribute("data-suffix") || "";
            if (!isNaN(tv)) el.textContent = tv + sf;
          });
          curMain.querySelectorAll("[data-arch-steps]").forEach(function (wrap) {
            var items = Array.prototype.slice.call(wrap.querySelectorAll("[data-step-item]"));
            var fill = wrap.querySelector("[data-step-fill]");
            var dNo = wrap.querySelector("[data-step-dno]");
            var dOut = wrap.querySelector("[data-step-dout]");
            var dDur = wrap.querySelector("[data-step-ddur]");
            if (!items.length) return;
            var activate = function (idx) {
              items.forEach(function (li, i) {
                var on = i === idx;
                li.classList.toggle("is-active", on);
                li.classList.toggle("is-passed", i <= idx);
                var btn = li.querySelector(".arch-step__btn");
                if (btn) btn.setAttribute("aria-pressed", on ? "true" : "false");
              });
              var cur = items[idx];
              if (fill) fill.style.transform = "scaleX(" + ((idx + 1) / items.length).toFixed(4) + ")";
              if (dNo) dNo.textContent = (cur.getAttribute("data-step-no") || "") + " · " + (cur.getAttribute("data-step-title") || "");
              if (dOut) dOut.textContent = cur.getAttribute("data-step-out") || "";
              if (dDur) dDur.textContent = cur.getAttribute("data-step-dur") || "";
            };
            items.forEach(function (li, idx) {
              var btn = li.querySelector(".arch-step__btn");
              if (!btn) return;
              btn.addEventListener("click", function () { activate(idx); });
              btn.addEventListener("mouseenter", function () { if (window.matchMedia("(hover: hover)").matches) activate(idx); });
            });
            activate(0);
          });

          // Kunci posisi scroll di titik yang sama persis
          try { window.scrollTo({ top: savedY, behavior: "instant" }); }
          catch (e) { window.scrollTo(0, savedY); }

          // Informasikan komponen lain (seperti pop-up Tanya Kami)
          try { document.dispatchEvent(new CustomEvent("da:lang-changed", { detail: { lang: nextLang } })); } catch (e) {}

          // Jalankan Character Morph pada semua teks terlihat di viewport
          var targets = []
            .concat(collectVisibleTextNodes(document.querySelector("header.site-header")))
            .concat(collectVisibleTextNodes(curMain))
            .concat(collectVisibleTextNodes(curFoot));

          runCharMorph(targets, function () {
            morphBusy = false;
            try { window.scrollTo({ top: savedY, behavior: "instant" }); }
            catch (e) { window.scrollTo(0, savedY); }
          });
        })
        .catch(function () {
          morphBusy = false;
          try {
            var maxH = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
            sessionStorage.setItem(SKEY, JSON.stringify({
              y: Math.round(savedY),
              ratio: Math.min(1, Math.max(0, savedY / maxH)),
              ts: Date.now()
            }));
          } catch (e) {}
          location.href = targetUrl;
        });
    }

    // Delegasi klik pada .lang-switch a agar tetap bekerja setelah swap DOM
    document.addEventListener("click", function (e) {
      var a = e.target && e.target.closest ? e.target.closest(".lang-switch a") : null;
      if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (a.getAttribute("aria-current") === "true") {
        e.preventDefault();
        return;
      }
      var nextLang = (a.getAttribute("lang") || a.getAttribute("hreflang") || "").slice(0, 2).toLowerCase();
      if (nextLang !== "id" && nextLang !== "en") return;
      e.preventDefault();
      var targetUrl = resolveTargetUrl(a, nextLang);
      morphTo(targetUrl, nextLang, true);
    });

    window.addEventListener("popstate", function () {
      var l = /^\/en(\/|$)/i.test(location.pathname) ? "en" : "id";
      morphTo(location.pathname + location.search + location.hash, l, false);
    });

    // Fallback pemulihan scroll bila terjadi navigasi penuh (mis. file:// atau offline)
    try {
      var raw = sessionStorage.getItem(SKEY);
      if (!raw) return;
      var saved = JSON.parse(raw);
      sessionStorage.removeItem(SKEY);
      if (!saved || (Date.now() - (saved.ts || 0)) > 15000) return;
      if ("scrollRestoration" in history) {
        try { history.scrollRestoration = "manual"; } catch (e) {}
      }
      var restore = function () {
        var maxH = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
        var target = (typeof saved.y === "number" && saved.y <= maxH + 40)
          ? Math.min(maxH, saved.y)
          : Math.round((saved.ratio || 0) * maxH);
        if (target > 0) {
          try { window.scrollTo({ top: target, behavior: "instant" }); }
          catch (e) { window.scrollTo(0, target); }
        }
      };
      requestAnimationFrame(restore);
      setTimeout(restore, 180);
      setTimeout(restore, 480);
      document.addEventListener("da:portfolio-rendered", restore, { once: true });
      window.addEventListener("load", function () { setTimeout(restore, 60); }, { once: true });
    } catch (e) {}
  })();

  /* ---------- 12. Animasi slide kanan / kiri saat berpindah menu bar publik ---------- */
  (function () {
    var SLIDE_KEY = "da_nav_slide";
    var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    function navOrderIndex(pathname) {
      var p = String(pathname || "/").toLowerCase().replace(/\/index\.html$/, "/");
      if (!p.endsWith("/")) p += "/";
      p = p.replace(/^\/en\//, "/");
      if (p === "/" || p === "") return 0;
      if (p.indexOf("/proyek/") === 0 || p.indexOf("/projects/") === 0) return 1;
      if (p.indexOf("/layanan/") === 0 || p.indexOf("/services/") === 0) return 2;
      if (p.indexOf("/proses/") === 0 || p.indexOf("/process/") === 0) return 3;
      if (p.indexOf("/studio/") === 0) return 4;
      if (p.indexOf("/jurnal/") === 0 || p.indexOf("/journal/") === 0) return 5;
      if (p.indexOf("/kontak/") === 0 || p.indexOf("/contact/") === 0) return 6;
      return -1;
    }

    // 1) Animasikan masuk halaman baru sesuai arah geser sebelumnya
    if (!reduced) {
      try {
        var rawSlide = sessionStorage.getItem(SLIDE_KEY);
        if (rawSlide) {
          sessionStorage.removeItem(SLIDE_KEY);
          var info = JSON.parse(rawSlide);
          if (info && info.dir && (Date.now() - (info.ts || 0)) < 5000) {
            var inCls = info.dir === "left" ? "da-slide-in-right" : "da-slide-in-left";
            document.documentElement.classList.add(inCls);
            var cleanIn = function () {
              document.documentElement.classList.remove("da-slide-in-right", "da-slide-in-left");
            };
            var mainEl = document.querySelector("main");
            if (mainEl) mainEl.addEventListener("animationend", cleanIn, { once: true });
            setTimeout(cleanIn, 480);
          }
        }
      } catch (e) {}
    }

    // 2) Intercept klik menu bar atas (#site-nav a & .logo) untuk animasi geser keluar
    var navigating = false;
    document.addEventListener("click", function (e) {
      if (navigating || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      var a = e.target && e.target.closest ? e.target.closest("#site-nav a, .site-header .logo") : null;
      if (!a || a.closest(".lang-switch")) return;
      if (a.target && a.target !== "_self") return;
      if (a.hasAttribute("download")) return;
      var href = a.getAttribute("href");
      if (!href || href.charAt(0) === "#" || href.indexOf("mailto:") === 0 || href.indexOf("tel:") === 0) return;

      var url;
      try { url = new URL(a.href, location.href); } catch (err) { return; }
      if (url.origin !== location.origin) return;
      if (url.pathname === location.pathname && url.search === location.search) return;

      var curIdx = navOrderIndex(location.pathname);
      var nextIdx = navOrderIndex(url.pathname);
      if (curIdx < 0 || nextIdx < 0 || curIdx === nextIdx) return;

      var dir = nextIdx > curIdx ? "left" : "right";
      if (reduced) return;

      e.preventDefault();
      navigating = true;
      try { sessionStorage.setItem(SLIDE_KEY, JSON.stringify({ dir: dir, ts: Date.now() })); } catch (err2) {}
      document.documentElement.classList.remove("da-slide-in-right", "da-slide-in-left");
      document.documentElement.classList.add(dir === "left" ? "da-slide-out-left" : "da-slide-out-right");
      setTimeout(function () {
        location.href = url.href;
      }, 190);
    });

    // Pastikan kelas slide-out bersih bila pengguna kembali lewat bfcache (tombol Back browser)
    window.addEventListener("pageshow", function () {
      navigating = false;
      document.documentElement.classList.remove("da-slide-out-left", "da-slide-out-right");
    });
  })();
})();
