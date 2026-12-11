/* do/ing architecture — Flipbook company profile (A5 tegak), tanpa pustaka luar.
   Sumber halaman:
   1. Gambar JPEG per halaman yang dibuat portal dari PDF (assets/data/site-files.json → companyProfile.pages).
   2. Bila belum ada: company profile bawaan di repo (assets/company-profile/profile.json).
   3. Bila keduanya tidak ada: halaman HTML cadangan di dalam [data-fb-src] (dibuat oleh _build/build_public.py).
   Gambar dimuat malas: hanya halaman di sekitar halaman yang sedang terbuka.
   Interaksi: klik/ketuk halaman kanan = maju, kiri = mundur; seret untuk membalik; tombol panah; keyboard ←/→. */
(function () {
  "use strict";
  var root = document.querySelector("[data-flipbook]");
  if (!root || !("classList" in root)) return;

  var book = root.querySelector("[data-fb-book]");
  var src = root.querySelector("[data-fb-src]");
  var nav = root.querySelector("[data-fb-nav]");
  var btnPrev = root.querySelector("[data-fb-prev]");
  var btnNext = root.querySelector("[data-fb-next]");
  var status = root.querySelector("[data-fb-status]");
  var countEl = document.querySelector("[data-fb-count]");
  var base = (location.protocol === "file:") ? (root.getAttribute("data-root") || "") : "/";
  function txFor(isEn) {
    return isEn
      ? {
          cover: "Front cover", back: "Back cover", page: "Page", pages: "Pages", of: "of",
          img: "Company profile page", loading: "Loading…",
          prev: "Previous page", next: "Next page",
          roleDesc: "book", ariaLabel: "do/ing architecture company profile, page-turning book"
        }
      : {
          cover: "Sampul depan", back: "Sampul belakang", page: "Halaman", pages: "Halaman", of: "dari",
          img: "Halaman company profile", loading: "Memuat…",
          prev: "Halaman sebelumnya", next: "Halaman berikutnya",
          roleDesc: "buku", ariaLabel: "Company profile do/ing architecture, bisa dibalik"
        };
  }
  var EN = root.getAttribute("data-lang") === "en";
  var TX = txFor(EN);
  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var pages = [];   // { html: Element } | { img: url } | { blank: true }
  var rawCount = 0; // jumlah halaman asli (sebelum blank pad)
  var leaves = [];  // { el, front, back }
  var cur = 0;      // jumlah lembar yang sudah dibalik ke kiri
  var animating = 0;

  /* ---------- Data ---------- */
  function htmlPages() {
    return Array.prototype.map.call(src.querySelectorAll(".fb-page"), function (el) { return { html: el }; });
  }
  function validPages(p) {
    if (!p || typeof p !== "object") return null;
    var n = parseInt(p.count, 10), w = parseInt(p.w, 10), h = parseInt(p.h, 10);
    if (typeof p.dir !== "string" || !/^assets\/(files\/[A-Za-z0-9_-]+|company-profile)$/.test(p.dir)) return null;
    if (!(n >= 1 && n <= 300 && w > 0 && h > 0)) return null;
    return { dir: p.dir, count: n, w: w, h: h, v: String(p.v || "").replace(/\D/g, "") };
  }
  function imagePages(p) {
    var out = [];
    for (var i = 1; i <= p.count; i++) {
      var num = ("00" + i).slice(-3);
      out.push({ img: base + p.dir + "/p-" + num + ".jpg" + (p.v ? "?v=" + p.v : "") });
    }
    return out;
  }

  /* ---------- Bangun DOM ---------- */
  function face(side, pg, index) {
    var f = document.createElement("div");
    f.className = "fb__face fb__face--" + side;
    if (!pg || pg.blank) { f.className += " fb__face--blank"; return f; }
    if (pg.html) { f.appendChild(pg.html.cloneNode(true)); return f; }
    var im = document.createElement("img");
    im.alt = TX.img + " " + (index + 1);
    im.decoding = "async";
    im.draggable = false;
    im.setAttribute("data-src", pg.img);
    f.appendChild(im);
    return f;
  }
  function build(list) {
    rawCount = list.length;
    pages = list.slice();
    if (pages.length % 2) pages.push({ blank: true });
    book.textContent = "";
    leaves = [];
    for (var k = 0; k < pages.length / 2; k++) {
      var el = document.createElement("div");
      el.className = "fb__leaf";
      var fr = face("front", pages[2 * k], 2 * k), bk = face("back", pages[2 * k + 1], 2 * k + 1);
      el.appendChild(fr); el.appendChild(bk);
      book.appendChild(el);
      leaves.push({ el: el, front: fr, back: bk });
    }
    countEl = document.querySelector("[data-fb-count]");
    if (countEl) countEl.textContent = String(rawCount);
    cur = 0;
    layout();
    root.classList.add("is-ready");
    if (nav) nav.hidden = false;
  }

  /* ---------- Tata letak & keadaan ---------- */
  function L() { return leaves.length; }
  function loadImgs(k) {
    var lf = leaves[k];
    if (!lf) return;
    [lf.front, lf.back].forEach(function (f) {
      var im = f.querySelector("img[data-src]");
      if (im) { im.src = im.getAttribute("data-src"); im.removeAttribute("data-src"); }
    });
  }
  function setShade(lf, p) { // p: 0 (belum dibalik) … 1 (sudah dibalik)
    var s = Math.sin(Math.PI * p);
    lf.el.style.setProperty("--fb-sf", (0.15 + 0.85 * s).toFixed(3));
    lf.el.style.setProperty("--fb-sb", (0.15 + 0.85 * s).toFixed(3));
    if (p === 0 || p === 1) { lf.el.style.removeProperty("--fb-sf"); lf.el.style.removeProperty("--fb-sb"); }
  }
  function layout() {
    var n = L();
    for (var k = 0; k < n; k++) {
      var lf = leaves[k], flipped = k < cur;
      lf.el.classList.toggle("is-flipped", flipped);
      lf.el.style.transform = "";
      lf.el.style.zIndex = flipped ? String(k + 1) : String(n - k);
      // Hanya lembar di sekitar halaman terbuka yang dirender (ringan untuk PDF tebal).
      lf.el.hidden = k < cur - 2 || k > cur + 1;
    }
    for (var j = cur - 2; j <= cur + 2; j++) loadImgs(j);
    book.classList.toggle("is-closed-front", cur === 0);
    book.classList.toggle("is-closed-back", cur === n && n > 0);
    updateStatus();
  }
  function updateStatus() {
    var n = L(), total = pages.length, txt;
    if (cur === 0) txt = TX.cover;
    else if (cur === n) txt = TX.back;
    else txt = TX.pages + " " + (2 * cur) + "–" + (2 * cur + 1) + " " + TX.of + " " + total;
    if (status) status.textContent = txt;
    if (btnPrev) btnPrev.disabled = cur === 0;
    if (btnNext) btnNext.disabled = cur === n;
  }
  function shiftFor(target) {
    book.classList.toggle("is-closed-front", target === 0);
    book.classList.toggle("is-closed-back", target === L());
  }

  /* ---------- Animasi balik ---------- */
  // Balik lembar k dari sudut p0 ke p1 (0 = kanan, 1 = kiri). done(dibalik?) dipanggil setelah selesai.
  function animate(k, p1, done) {
    var lf = leaves[k];
    if (!lf) return;
    animating++;
    lf.el.hidden = false;
    loadImgs(k - 1); loadImgs(k); loadImgs(k + 1);
    lf.el.style.zIndex = String(L() + 5);
    lf.el.classList.remove("is-live");
    var finished = false;
    function end() {
      if (finished) return;
      finished = true;
      lf.el.removeEventListener("transitionend", onEnd);
      setShade(lf, p1);
      animating = Math.max(0, animating - 1);
      done();
    }
    function onEnd(e) { if (e.target === lf.el && e.propertyName === "transform") end(); }
    lf.el.addEventListener("transitionend", onEnd);
    // paksa reflow agar transisi berjalan dari posisi sekarang
    void lf.el.offsetWidth;
    lf.el.style.transform = "rotateY(" + (-180 * p1) + "deg)";
    setShade(lf, p1 === 1 ? 1 : 0);
    if (reduced) end(); else setTimeout(end, 900);
  }
  function go(dir) {
    if (animating) return;
    if (dir > 0 && cur < L()) {
      var k = cur; shiftFor(cur + 1);
      animate(k, 1, function () { cur = k + 1; layout(); });
    } else if (dir < 0 && cur > 0) {
      var k2 = cur - 1; shiftFor(cur - 1);
      animate(k2, 0, function () { cur = k2; layout(); });
    }
  }
  function goTo(target) { // lompat tanpa animasi (mis. tombol Home/End)
    cur = Math.max(0, Math.min(L(), target)); layout();
  }

  /* ---------- Klik & seret ---------- */
  var drag = null;
  function pageWidth() { return book.getBoundingClientRect().width / 2; }
  function spineX() {
    var r = book.getBoundingClientRect();
    // Saat buku tertutup, buku digeser seperempat; titik engsel tetap di tengah elemen buku.
    return r.left + r.width / 2;
  }
  book.addEventListener("pointerdown", function (e) {
    if (animating || (e.pointerType === "mouse" && e.button !== 0)) return;
    var x = e.clientX, sx = spineX(), k, dir;
    if (x >= sx && cur < L()) { dir = 1; k = cur; }
    else if (x < sx && cur > 0) { dir = -1; k = cur - 1; }
    else return;
    drag = { id: e.pointerId, x0: x, y0: e.clientY, t0: Date.now(), dir: dir, k: k, p: dir > 0 ? 0 : 1, live: false, lastX: x, lastT: Date.now(), vx: 0 };
    try { book.setPointerCapture(e.pointerId); } catch (err) {}
  });
  book.addEventListener("pointermove", function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    var dx = e.clientX - drag.x0;
    if (!drag.live) {
      if (Math.abs(dx) < 8) return;
      if (Math.abs(e.clientY - drag.y0) > Math.abs(dx)) { drag = null; return; } // gulir vertikal
      drag.live = true;
      var lf0 = leaves[drag.k];
      lf0.el.hidden = false;
      loadImgs(drag.k - 1); loadImgs(drag.k); loadImgs(drag.k + 1);
      if (drag.k + 1 < L()) leaves[drag.k + 1].el.hidden = false;
      if (drag.k - 1 >= 0) leaves[drag.k - 1].el.hidden = false;
      lf0.el.classList.add("is-live");
      lf0.el.style.zIndex = String(L() + 5);
      book.classList.add("is-dragging");
      if (drag.dir > 0) shiftFor(cur + 1); else shiftFor(cur - 1);
    }
    var w = pageWidth() * 1.3;
    var p = drag.dir > 0 ? -dx / w : 1 - dx / w;
    p = Math.max(0, Math.min(1, p));
    var now = Date.now();
    drag.vx = (e.clientX - drag.lastX) / Math.max(1, now - drag.lastT);
    drag.lastX = e.clientX; drag.lastT = now;
    drag.p = p;
    var lf = leaves[drag.k];
    lf.el.style.transform = "rotateY(" + (-180 * p) + "deg)";
    setShade(lf, Math.max(0.001, Math.min(0.999, p)));
    e.preventDefault();
  });
  function release(e) {
    if (!drag || e.pointerId !== drag.id) return;
    var d = drag; drag = null;
    book.classList.remove("is-dragging");
    if (!d.live) {
      if (e.type === "pointerup" && Date.now() - d.t0 < 600) go(d.dir);
      return;
    }
    var fast = Math.abs(d.vx) > 0.5;
    var toLeft = fast ? d.vx < 0 : d.p > 0.5;
    var k = d.k;
    shiftFor(toLeft ? k + 1 : k);
    animate(k, toLeft ? 1 : 0, function () { cur = toLeft ? k + 1 : k; layout(); });
  }
  book.addEventListener("pointerup", release);
  book.addEventListener("pointercancel", release);
  book.addEventListener("dragstart", function (e) { e.preventDefault(); });

  if (btnPrev) btnPrev.addEventListener("click", function () { go(-1); });
  if (btnNext) btnNext.addEventListener("click", function () { go(1); });
  root.addEventListener("keydown", function (e) {
    if (e.target.closest && e.target.closest("button") && (e.key === "Enter" || e.key === " ")) return;
    if (e.key === "ArrowRight" || e.key === "PageDown") { e.preventDefault(); go(1); }
    else if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); go(-1); }
    else if (e.key === "Home") { e.preventDefault(); goTo(0); }
    else if (e.key === "End") { e.preventDefault(); goTo(L()); }
  });

  /* ---------- Mulai ---------- */
  var started = false;
  function start(list, ar) {
    if (started) return;
    started = true;
    if (ar) root.style.setProperty("--fb-ar", String(ar));
    build(list);
  }
  var fallback = htmlPages();
  if (!window.fetch) { start(fallback); return; }
  var timer = setTimeout(function () { start(fallback); }, 4000);
  function getJson(u, noStore) {
    return fetch(base + u, { credentials: "same-origin", cache: noStore ? "no-store" : "no-cache" })
      .then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  }
  function pagesOf(j) { return validPages(j && j.companyProfile && j.companyProfile.pages); }
  var manifestP = location.protocol === "file:"
    ? getJson("assets/data/site-files.json", true)
    : getJson("portal/api/public-data.php?kind=site_files&_=" + Date.now(), true)
        .then(function (j) { return (j && j.ok) ? j : getJson("assets/data/site-files.json", true); });
  manifestP
    .then(function (j) {
      // PDF dari portal tanpa gambar halaman (belum dibuat) → jangan pakai bawaan yang isinya bisa berbeda.
      if (j && j.companyProfile) return pagesOf(j);
      return getJson("assets/company-profile/profile.json", false).then(pagesOf);
    })
    .then(function (p) {
      clearTimeout(timer);
      if (p && !started) start(imagePages(p), Math.max(0.4, Math.min(1.2, p.w / p.h)));
      else start(fallback);
    })
    .catch(function () { clearTimeout(timer); start(fallback); });

  function setLang(lang) {
    EN = String(lang || "").slice(0, 2).toLowerCase() === "en";
    TX = txFor(EN);
    root.setAttribute("data-lang", EN ? "en" : "id");
    root.setAttribute("aria-roledescription", TX.roleDesc);
    root.setAttribute("aria-label", TX.ariaLabel);
    if (btnPrev) btnPrev.setAttribute("aria-label", TX.prev);
    if (btnNext) btnNext.setAttribute("aria-label", TX.next);
    countEl = document.querySelector("[data-fb-count]");
    if (countEl && rawCount > 0) countEl.textContent = String(rawCount);
    if (started) updateStatus();
  }
  window.DAFlipbook = { setLang: setLang };
})();
