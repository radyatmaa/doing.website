/* do/ing architecture — perender Tim Studio (rasio 1:1) + pop-up interaktif Studio Dossier.
   Sumber data: window.DA_TEAM (assets/data/team.js) + localStorage "da_team" (localStorage menang),
   atau fallback ke kartu statis di halaman Studio bila DA_TEAM kosong.
   Dikelola oleh CEO & Head dari Portal D10 › Tim Studio. */
(function () {
  "use strict";
  var KEY = "da_team";
  var LANG = (document.documentElement.getAttribute("lang") || "id").slice(0, 2) === "en" ? "en" : "id";
  var T = LANG === "en"
    ? {
        more: "Open dossier →", edu: "Education", exp: "Experience", spec: "Specialties",
        ph: "Team member portrait", dossier: "STUDIO DOSSIER", close: "Close",
        prev: "Previous", next: "Next", tabOverview: "Overview", tabSpecs: "Credentials & focus",
        colorOn: "Original color", colorOff: "Monochrome", copy: "Copy profile link",
        copied: "Link copied", discuss: "Discuss a project", emptyResume: "Profile summary will be updated shortly.",
        waPrefix: "Hello do/ing architecture, I'd like to discuss a project with "
      }
    : {
        more: "Buka profil →", edu: "Pendidikan", exp: "Pengalaman", spec: "Keahlian",
        ph: "Potret anggota tim", dossier: "PROFIL TIM STUDIO", close: "Tutup",
        prev: "Sebelumnya", next: "Berikutnya", tabOverview: "Ringkasan", tabSpecs: "Latar & keahlian",
        colorOn: "Warna asli", colorOff: "Monokrom", copy: "Salin tautan",
        copied: "Tautan disalin", discuss: "Diskusikan proyek", emptyResume: "Ringkasan profil akan segera diperbarui.",
        waPrefix: "Halo do/ing architecture, saya ingin berdiskusi tentang proyek bersama "
      };

  function readLocal() {
    try { var a = JSON.parse(window.localStorage.getItem(KEY) || "[]"); return Array.isArray(a) ? a : []; }
    catch (e) { return []; }
  }
  function safeImg(u) {
    u = typeof u === "string" ? u : "";
    return /^https?:\/\/[^\s"'<>]+$/i.test(u) || /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+\/=]+$/.test(u) || /^\/(?!\/)[^\s"'<>]*$/.test(u) || /^\.\.?\/[^\s"'<>]*$/.test(u);
  }
  function safeSrcset(ss) {
    if (typeof ss !== "string" || !ss.trim()) return "";
    var out = [], parts = ss.split(",");
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i].trim();
      if (!p) continue;
      var m = p.match(/^(\S+)(?:\s+(\d+(?:\.\d+)?[wx]))?$/i);
      if (!m || !safeImg(m[1])) return "";
      out.push(m[2] ? m[1] + " " + m[2] : m[1]);
    }
    return out.join(", ");
  }
  function entries() {
    var map = {}, order = [];
    (Array.isArray(window.DA_TEAM) ? window.DA_TEAM : []).concat(readLocal()).forEach(function (e) {
      if (!e || typeof e !== "object" || typeof e.id !== "string") return;
      if (!(e.id in map)) order.push(e.id);
      map[e.id] = e;
    });
    return order.map(function (id) { return map[id]; })
      .filter(function (e) { return e.status === "tayang"; })
      .sort(function (a, b) {
        var oa = parseInt(a.order, 10) || 9999, ob = parseInt(b.order, 10) || 9999;
        if (oa !== ob) return oa - ob;
        return String(a.name || "").localeCompare(String(b.name || ""));
      });
  }
  function h(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function slugify(s) {
    return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "member";
  }
  function detectWaBase() {
    var a = document.querySelector('a[href*="wa.me/"]');
    if (!a) return "";
    var m = String(a.getAttribute("href") || "").match(/^(https?:\/\/wa\.me\/[0-9X]+)/i);
    return m ? m[1] : "";
  }

  function buildItem(m, root, idx) {
    var has = safeImg(m.photo);
    var src = has ? m.photo : (root + "assets/img/placeholder/1x1.svg");
    var role = LANG === "en" && m.roleEn ? m.roleEn : (m.role || "");
    var bio = LANG === "en" && m.bioEn ? m.bioEn : (m.bio || "");
    var resume = LANG === "en" && m.resumeEn ? m.resumeEn : (m.resume || bio || "");
    var fe = LANG === "en" && m.factsEn && typeof m.factsEn === "object" ? m.factsEn : {};
    var edu = (LANG === "en" ? (fe.education || m.educationEn) : "") || m.education || "";
    var exp = (LANG === "en" ? (fe.experience || m.experienceEn) : "") || m.experience || "";
    var spec = (LANG === "en" ? (fe.specialties || m.specialtiesEn) : "") || m.specialties || "";
    var tags = spec ? spec.split(/[,;·•\n]+/).map(function (x) { return x.trim(); }).filter(Boolean) : [];
    return {
      id: m.id || slugify(m.name || ("tim-" + (idx + 1))),
      src: src,
      alt: m.name || T.ph,
      name: m.name || "",
      role: role,
      bio: bio,
      resume: resume,
      edu: edu,
      exp: exp,
      spec: spec,
      tags: tags
    };
  }

  function fallbackItemsFromDom(box) {
    var out = [];
    box.querySelectorAll(".team-card").forEach(function (card, idx) {
      var im = card.querySelector("img");
      var nm = card.querySelector("h3");
      var rl = card.querySelector(".role");
      var bi = card.querySelector(".team-card__bio");
      var name = nm ? nm.textContent.trim() : "";
      var role = rl ? rl.textContent.trim() : "";
      var bio = bi ? bi.textContent.trim() : "";
      out.push({
        id: slugify(name || ("tim-" + (idx + 1))),
        src: im ? (im.currentSrc || im.getAttribute("src") || "") : "",
        alt: im ? (im.alt || name || T.ph) : (name || T.ph),
        name: name,
        role: role,
        bio: bio,
        resume: bio,
        edu: "",
        exp: "",
        spec: "",
        tags: []
      });
    });
    return out;
  }

  /* ---------- Interactive Studio Dossier Pop-up ---------- */
  var modalEl = null, allItems = [], curIdx = 0, curTab = "overview", colorMode = false, prevFocus = null, waBase = "";

  function pad2(n) { return String(n).padStart(2, "0"); }

  function updateHash(id) {
    if (!window.history || !window.history.replaceState) return;
    try {
      var base = location.pathname + location.search;
      history.replaceState(null, "", id ? (base + "#tim=" + encodeURIComponent(id)) : base);
    } catch (e) {}
  }

  function createModal() {
    if (modalEl) return modalEl;
    waBase = detectWaBase();
    var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var wrap = h("div", "da-td");
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-modal", "true");
    wrap.setAttribute("aria-labelledby", "da-td-name");
    wrap.hidden = true;

    var back = h("div", "da-td__back");
    back.setAttribute("data-td-close", "1");
    wrap.appendChild(back);

    var box = h("div", "da-td__box");

    // Top Architectural Bar
    var topbar = h("div", "da-td__bar");
    var barLeft = h("div", "da-td__bar-meta");
    barLeft.appendChild(h("span", "da-td__stamp", T.dossier));
    barLeft.appendChild(h("span", "da-td__counter", "01 / 01"));
    topbar.appendChild(barLeft);
    var closeBtn = h("button", "da-td__close");
    closeBtn.type = "button";
    closeBtn.setAttribute("data-td-close", "1");
    closeBtn.setAttribute("aria-label", T.close);
    closeBtn.appendChild(h("span", "da-td__close-lbl", T.close));
    closeBtn.appendChild(h("span", "da-td__close-x", "×"));
    topbar.appendChild(closeBtn);
    box.appendChild(topbar);

    // Main Split Grid
    var grid = h("div", "da-td__grid");

    // Left: Portrait Stage + Color Toggle + Member Rail
    var stage = h("div", "da-td__stage");
    var frame = h("div", "da-td__frame");
    var prevBtn = h("button", "da-td__arrow da-td__arrow--prev", "‹");
    prevBtn.type = "button";
    prevBtn.setAttribute("data-td-prev", "1");
    prevBtn.setAttribute("aria-label", T.prev);
    var nextBtn = h("button", "da-td__arrow da-td__arrow--next", "›");
    nextBtn.type = "button";
    nextBtn.setAttribute("data-td-next", "1");
    nextBtn.setAttribute("aria-label", T.next);
    var imgEl = document.createElement("img");
    imgEl.className = "da-td__img";
    imgEl.alt = "";
    var toneBtn = h("button", "da-td__tone", T.colorOn);
    toneBtn.type = "button";
    toneBtn.setAttribute("aria-pressed", "false");
    toneBtn.addEventListener("click", function () {
      colorMode = !colorMode;
      imgEl.classList.toggle("is-color", colorMode);
      toneBtn.setAttribute("aria-pressed", colorMode ? "true" : "false");
      toneBtn.textContent = colorMode ? T.colorOff : T.colorOn;
    });
    frame.appendChild(prevBtn);
    frame.appendChild(imgEl);
    frame.appendChild(nextBtn);
    frame.appendChild(toneBtn);
    stage.appendChild(frame);

    // Subtle pointer tilt on portrait frame (desktop, no reduced motion)
    if (!reduced) {
      frame.addEventListener("pointermove", function (e) {
        if (e.pointerType !== "mouse") return;
        var r = frame.getBoundingClientRect();
        var dx = ((e.clientX - r.left) / r.width - 0.5) * 8;
        var dy = ((e.clientY - r.top) / r.height - 0.5) * 8;
        imgEl.style.transform = "scale(1.04) translate3d(" + (-dx).toFixed(1) + "px," + (-dy).toFixed(1) + "px,0)";
      });
      frame.addEventListener("pointerleave", function () {
        imgEl.style.transform = "";
      });
    }

    // Touch swipe on portrait stage
    var sx = null, sy = null;
    frame.addEventListener("touchstart", function (e) {
      if (e.touches.length !== 1) { sx = null; return; }
      sx = e.touches[0].clientX; sy = e.touches[0].clientY;
    }, { passive: true });
    frame.addEventListener("touchend", function (e) {
      if (sx === null || allItems.length < 2) { sx = null; return; }
      var dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
      sx = null;
      if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy) * 1.4) step(dx < 0 ? 1 : -1);
    }, { passive: true });

    var rail = h("div", "da-td__rail");
    rail.setAttribute("role", "tablist");
    rail.setAttribute("aria-label", LANG === "en" ? "Switch team member" : "Pilih anggota tim");
    stage.appendChild(rail);
    grid.appendChild(stage);

    // Right: Interactive Dossier Sheet
    var sheet = h("div", "da-td__sheet");
    var head = h("div", "da-td__head");
    var roleEl = h("p", "da-td__role");
    var nameEl = h("h2", "da-td__name");
    nameEl.id = "da-td-name";
    head.appendChild(roleEl);
    head.appendChild(nameEl);
    sheet.appendChild(head);

    var tabs = h("div", "da-td__tabs");
    tabs.setAttribute("role", "tablist");
    var tabOv = h("button", "da-td__tab is-active", T.tabOverview);
    tabOv.type = "button"; tabOv.setAttribute("role", "tab"); tabOv.setAttribute("data-td-tab", "overview"); tabOv.setAttribute("aria-selected", "true");
    var tabSp = h("button", "da-td__tab", T.tabSpecs);
    tabSp.type = "button"; tabSp.setAttribute("role", "tab"); tabSp.setAttribute("data-td-tab", "specs"); tabSp.setAttribute("aria-selected", "false");
    tabs.appendChild(tabOv);
    tabs.appendChild(tabSp);
    sheet.appendChild(tabs);

    var body = h("div", "da-td__body");
    var panelOv = h("div", "da-td__panel");
    panelOv.setAttribute("data-td-panel", "overview");
    var panelSp = h("div", "da-td__panel");
    panelSp.setAttribute("data-td-panel", "specs");
    panelSp.hidden = true;
    body.appendChild(panelOv);
    body.appendChild(panelSp);
    sheet.appendChild(body);

    var foot = h("div", "da-td__foot");
    var actions = h("div", "da-td__actions");
    var waLink = h("a", "btn btn--primary btn--sm da-td__wa", T.discuss);
    waLink.target = "_blank"; waLink.rel = "noopener noreferrer";
    var copyBtn = h("button", "btn btn--sm da-td__copy", T.copy);
    copyBtn.type = "button";
    copyBtn.addEventListener("click", function () {
      var it = allItems[curIdx];
      if (!it) return;
      var shareUrl = location.origin + location.pathname + location.search + "#tim=" + encodeURIComponent(it.id);
      var done = function () {
        copyBtn.textContent = T.copied;
        setTimeout(function () { copyBtn.textContent = T.copy; }, 1800);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(shareUrl).then(done).catch(done);
      } else {
        done();
      }
    });
    var shareBtn = h("button", "btn btn--secondary btn--sm da-td__share", LANG === "en" ? "Share" : "Bagikan");
    shareBtn.type = "button";
    shareBtn.addEventListener("click", function () {
      var it = allItems[curIdx];
      if (!it || !(window.DAShare && DAShare.open)) return;
      var shareUrl = location.origin + location.pathname + "?tim=" + encodeURIComponent(it.id) + "#tim=" + encodeURIComponent(it.id);
      var metaParts = [it.edu, it.exp].filter(Boolean);
      DAShare.open({
        kind: "studio",
        id: it.id,
        title: it.name || "do/ing architecture",
        eyebrow: it.role || T.dossier,
        subtitle: it.bio || it.resume || "",
        meta: metaParts.join(" · ") || it.spec || "",
        url: shareUrl,
        image: it.src || ""
      });
    });
    actions.appendChild(waLink);
    actions.appendChild(shareBtn);
    actions.appendChild(copyBtn);
    foot.appendChild(actions);

    var pager = h("div", "da-td__pager");
    var pPrev = h("button", "da-td__pbtn", "← " + T.prev);
    pPrev.type = "button"; pPrev.setAttribute("data-td-prev", "1");
    var pNext = h("button", "da-td__pbtn", T.next + " →");
    pNext.type = "button"; pNext.setAttribute("data-td-next", "1");
    pager.appendChild(pPrev);
    pager.appendChild(pNext);
    foot.appendChild(pager);

    sheet.appendChild(foot);
    grid.appendChild(sheet);
    box.appendChild(grid);
    wrap.appendChild(box);
    document.body.appendChild(wrap);

    wrap.addEventListener("click", function (e) {
      if (e.target.closest("[data-td-close]")) { e.preventDefault(); closeModal(); }
      else if (e.target.closest("[data-td-prev]")) { e.preventDefault(); step(-1); }
      else if (e.target.closest("[data-td-next]")) { e.preventDefault(); step(1); }
      else {
        var tb = e.target.closest("[data-td-tab]");
        if (tb) { setTab(tb.getAttribute("data-td-tab")); }
      }
    });

    document.addEventListener("keydown", function (e) {
      if (!modalEl || modalEl.hidden) return;
      if (e.key === "Escape") { e.preventDefault(); closeModal(); }
      else if (e.key === "ArrowLeft" && allItems.length > 1) { e.preventDefault(); step(-1); }
      else if (e.key === "ArrowRight" && allItems.length > 1) { e.preventDefault(); step(1); }
      else if (e.key === "Tab") {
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

    modalEl = wrap;
    return wrap;
  }

  function setTab(name) {
    if (!modalEl) return;
    curTab = name;
    modalEl.querySelectorAll("[data-td-tab]").forEach(function (b) {
      var on = b.getAttribute("data-td-tab") === name;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
    modalEl.querySelectorAll("[data-td-panel]").forEach(function (p) {
      p.hidden = p.getAttribute("data-td-panel") !== name;
    });
  }

  function paintModal() {
    var it = allItems[curIdx];
    if (!it || !modalEl) return;

    var counter = modalEl.querySelector(".da-td__counter");
    if (counter) counter.textContent = pad2(curIdx + 1) + " / " + pad2(allItems.length);

    var imgEl = modalEl.querySelector(".da-td__img");
    imgEl.src = it.src || "";
    imgEl.alt = it.alt || it.name || T.ph;
    imgEl.classList.toggle("is-color", colorMode);
    imgEl.style.transform = "";

    modalEl.querySelector(".da-td__role").textContent = it.role || "do/ing architecture";
    modalEl.querySelector(".da-td__name").textContent = it.name || "";

    // Build Overview panel
    var panelOv = modalEl.querySelector('[data-td-panel="overview"]');
    while (panelOv.firstChild) panelOv.removeChild(panelOv.firstChild);
    var resWrap = h("div", "da-td__resume");
    var text = (it.resume || "").trim();
    if (text) {
      text.split(/\n+/).forEach(function (line) {
        if (line.trim()) resWrap.appendChild(h("p", "", line.trim()));
      });
    } else {
      resWrap.appendChild(h("p", "da-td__empty", T.emptyResume));
    }
    panelOv.appendChild(resWrap);

    if (it.edu || it.exp) {
      var mini = h("dl", "da-td__facts");
      if (it.edu) {
        var d1 = h("div"); d1.appendChild(h("dt", "", T.edu)); d1.appendChild(h("dd", "", it.edu)); mini.appendChild(d1);
      }
      if (it.exp) {
        var d2 = h("div"); d2.appendChild(h("dt", "", T.exp)); d2.appendChild(h("dd", "", it.exp)); mini.appendChild(d2);
      }
      panelOv.appendChild(mini);
    }

    // Build Credentials & Specialties panel
    var panelSp = modalEl.querySelector('[data-td-panel="specs"]');
    while (panelSp.firstChild) panelSp.removeChild(panelSp.firstChild);
    var hasSpecs = !!(it.edu || it.exp || it.tags.length);
    var tabsBar = modalEl.querySelector(".da-td__tabs");
    if (tabsBar) tabsBar.hidden = !hasSpecs;
    if (!hasSpecs && curTab !== "overview") curTab = "overview";

    if (it.tags.length) {
      panelSp.appendChild(h("p", "da-td__subhead", T.spec));
      var tagBox = h("div", "da-td__tags");
      it.tags.forEach(function (tg) {
        var chip = h("button", "da-td__tag", tg);
        chip.type = "button";
        chip.setAttribute("aria-pressed", "false");
        chip.addEventListener("click", function () {
          var on = chip.classList.toggle("is-picked");
          chip.setAttribute("aria-pressed", on ? "true" : "false");
          updateWaLink(it);
        });
        tagBox.appendChild(chip);
      });
      panelSp.appendChild(tagBox);
    }
    if (it.edu || it.exp) {
      var dl = h("dl", "da-td__facts");
      if (it.edu) {
        var e1 = h("div"); e1.appendChild(h("dt", "", T.edu)); e1.appendChild(h("dd", "", it.edu)); dl.appendChild(e1);
      }
      if (it.exp) {
        var e2 = h("div"); e2.appendChild(h("dt", "", T.exp)); e2.appendChild(h("dd", "", it.exp)); dl.appendChild(e2);
      }
      panelSp.appendChild(dl);
    }

    setTab(curTab);
    updateWaLink(it);

    // Quick-switcher rail
    var rail = modalEl.querySelector(".da-td__rail");
    while (rail.firstChild) rail.removeChild(rail.firstChild);
    var multi = allItems.length > 1;
    rail.hidden = !multi;
    modalEl.querySelectorAll("[data-td-prev], [data-td-next]").forEach(function (b) { b.hidden = !multi; });
    if (multi) {
      allItems.forEach(function (m, i) {
        var rb = h("button", "da-td__rbtn" + (i === curIdx ? " is-active" : ""));
        rb.type = "button";
        rb.setAttribute("role", "tab");
        rb.setAttribute("aria-selected", i === curIdx ? "true" : "false");
        rb.setAttribute("title", m.name || "");
        var rImg = document.createElement("img");
        rImg.src = m.src || "";
        rImg.alt = "";
        rImg.width = 48; rImg.height = 48;
        rb.appendChild(rImg);
        rb.appendChild(h("span", "da-td__rno", pad2(i + 1)));
        rb.addEventListener("click", function () {
          curIdx = i;
          paintModal();
          updateHash(allItems[curIdx].id);
        });
        rail.appendChild(rb);
      });
    }

    // Subtle content transition trigger
    var sheet = modalEl.querySelector(".da-td__sheet");
    sheet.classList.remove("is-swapping");
    void sheet.offsetWidth;
    sheet.classList.add("is-swapping");
  }

  function updateWaLink(it) {
    var waLink = modalEl && modalEl.querySelector(".da-td__wa");
    if (!waLink) return;
    if (!waBase) { waLink.hidden = true; return; }
    var picked = Array.prototype.map.call(modalEl.querySelectorAll(".da-td__tag.is-picked"), function (el) { return el.textContent.trim(); });
    var msg = T.waPrefix + (it.name || "tim studio") + (it.role ? " (" + it.role + ")" : "") + (picked.length ? " — " + picked.join(", ") : "") + ".";
    waLink.href = waBase + "?text=" + encodeURIComponent(msg);
    waLink.hidden = false;
  }

  function openModal(idx) {
    if (!allItems.length) return;
    curIdx = Math.max(0, Math.min(allItems.length - 1, idx || 0));
    curTab = "overview";
    prevFocus = document.activeElement;
    createModal();
    paintModal();
    modalEl.hidden = false;
    document.body.classList.add("is-lb-open");
    updateHash(allItems[curIdx].id);
    window.requestAnimationFrame(function () {
      modalEl.classList.add("is-open");
      var cl = modalEl.querySelector(".da-td__close");
      if (cl) cl.focus();
    });
  }

  function step(delta) {
    if (allItems.length < 2) return;
    curIdx = (curIdx + delta + allItems.length) % allItems.length;
    paintModal();
    updateHash(allItems[curIdx].id);
  }

  function closeModal() {
    if (!modalEl || modalEl.hidden) return;
    modalEl.classList.remove("is-open");
    modalEl.hidden = true;
    document.body.classList.remove("is-lb-open");
    updateHash("");
    var p = prevFocus;
    prevFocus = null;
    if (p && p.focus) try { p.focus(); } catch (e) {}
  }

  function init() {
    var box = document.querySelector("[data-team-grid]");
    if (!box) return;
    var root = box.getAttribute("data-root") || "";
    var list = entries();

    if (list.length) {
      while (box.firstChild) box.removeChild(box.firstChild);
      allItems = list.map(function (m, idx) { return buildItem(m, root, idx); });

      list.forEach(function (m, idx) {
        var it = allItems[idx];
        var card = h("article", "team-card");
        card.setAttribute("data-idx", pad2(idx + 1));
        var im = document.createElement("img");
        im.src = it.src;
        im.width = parseInt(m.width, 10) > 0 ? parseInt(m.width, 10) : 600;
        im.height = parseInt(m.height, 10) > 0 ? parseInt(m.height, 10) : 600;
        var ss = safeImg(m.photo) ? safeSrcset(m.srcset) : "";
        if (ss) {
          im.setAttribute("srcset", ss);
          if (typeof m.sizes === "string" && m.sizes.trim() && !/["'<>]/.test(m.sizes)) im.setAttribute("sizes", m.sizes.trim());
          else if (/\d+w(?:\s*,|\s*$)/i.test(ss)) im.setAttribute("sizes", "(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 280px");
        }
        im.alt = it.alt;
        im.loading = "lazy"; im.decoding = "async";
        card.appendChild(im);
        var heading = h("h3", "team-card__name");
        var btn = h("button", "team-card__trigger", it.name);
        btn.type = "button";
        btn.addEventListener("click", function () { openModal(idx); });
        heading.appendChild(btn);
        card.appendChild(heading);
        if (it.role) card.appendChild(h("p", "role", it.role));
        if (it.bio) card.appendChild(h("p", "team-card__bio", it.bio));
        card.appendChild(h("span", "team-card__more", T.more));
        box.appendChild(card);
      });
    } else {
      // Fallback: make static team cards in /studio/ interactive too
      allItems = fallbackItemsFromDom(box);
      box.querySelectorAll(".team-card").forEach(function (card, idx) {
        var nm = card.querySelector("h3");
        if (!nm || card.querySelector(".team-card__trigger")) return;
        var text = nm.textContent.trim();
        nm.textContent = "";
        var btn = h("button", "team-card__trigger", text);
        btn.type = "button";
        btn.addEventListener("click", function () { openModal(idx); });
        nm.appendChild(btn);
        if (!card.querySelector(".team-card__more")) card.appendChild(h("span", "team-card__more", T.more));
      });
    }

    // Deep-link: /studio/?tim=<id> atau /studio/#tim=<id>
    var qTim = "";
    try { qTim = new URLSearchParams(location.search || "").get("tim") || ""; } catch (e) {}
    var hm = String(location.hash || "").match(/^#tim=([^&]+)/);
    var target = qTim || (hm ? decodeURIComponent(hm[1]) : "");
    if (target && allItems.length) {
      for (var i = 0; i < allItems.length; i++) {
        if (allItems[i].id === target) { openModal(i); break; }
      }
    }
  }

  function teamSig(arr) {
    if (!Array.isArray(arr)) return "";
    return arr.map(function (e) {
      return e && e.id ? (e.id + ":" + (e.updated || "") + ":" + (e.order || "") + ":" + (e.status || "") + ":" + (e.photo || "")) : "";
    }).join("|");
  }
  function boot() {
    init();
    if (location.protocol !== "file:" && window.fetch) {
      var prevSig = teamSig(window.DA_TEAM);
      fetch("/portal/api/public-data.php?kind=tim&_=" + Date.now(), { cache: "no-store", headers: { "Accept": "application/json" } })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) {
          if (!j || !j.ok || !Array.isArray(j.items)) return;
          if (teamSig(j.items) !== prevSig) {
            window.DA_TEAM = j.items;
            init();
          }
        })
        .catch(function () {});
    }
  }

  window.DATeam = {
    setLang: function (nextLang) {
      LANG = String(nextLang || "id").slice(0, 2).toLowerCase() === "en" ? "en" : "id";
      T = LANG === "en"
        ? {
            more: "Open dossier →", edu: "Education", exp: "Experience", spec: "Specialties",
            ph: "Team member portrait", dossier: "STUDIO DOSSIER", close: "Close",
            prev: "Previous", next: "Next", tabOverview: "Overview", tabSpecs: "Credentials & focus",
            colorOn: "Original color", colorOff: "Monochrome", copy: "Copy profile link",
            copied: "Link copied", discuss: "Discuss a project", emptyResume: "Profile summary will be updated shortly.",
            waPrefix: "Hello do/ing architecture, I'd like to discuss a project with "
          }
        : {
            more: "Buka profil →", edu: "Pendidikan", exp: "Pengalaman", spec: "Keahlian",
            ph: "Potret anggota tim", dossier: "PROFIL TIM STUDIO", close: "Tutup",
            prev: "Sebelumnya", next: "Berikutnya", tabOverview: "Ringkasan", tabSpecs: "Latar & keahlian",
            colorOn: "Warna asli", colorOff: "Monokrom", copy: "Salin tautan",
            copied: "Tautan disalin", discuss: "Diskusikan proyek", emptyResume: "Ringkasan profil akan segera diperbarui.",
            waPrefix: "Halo do/ing architecture, saya ingin berdiskusi tentang proyek bersama "
          };
      init();
    }
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
