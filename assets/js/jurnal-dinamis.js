/* do/ing architecture — perender artikel jurnal dinamis (dibuat dari portal D10 › Jurnal) di situs publik.
   Sumber: window.DA_JURNAL (assets/data/jurnal.js) + localStorage "da_jurnal" (localStorage menang untuk id yang sama).
   Hanya status "tayang" tampil; ?preview=1 juga menampilkan draf/review yang ada di browser ini.
   Pengaturan judul/pengantar halaman daftar: window.DA_JURNAL_SETTINGS + localStorage "da_jurnal_settings".
   Semua isi dirender lewat DOM + textContent (tanpa innerHTML dari data). */
(function () {
  "use strict";
  var KEY = "da_jurnal", SETKEY = "da_jurnal_settings";
  var LANG = (document.documentElement.getAttribute("lang") || "id").slice(0, 2) === "en" ? "en" : "id";
  var TXT = {
    id: { back: "← Semua artikel", home: "Beranda", journal: "Jurnal", nf: "Artikel tidak ditemukan", nfText: "Artikel ini belum tayang atau sudah ditarik.",
      read: "mnt baca", by: "Oleh tim do/ing architecture", prev: "Pratinjau — hanya terlihat di browser ini, belum tayang.", noCover: "Gambar sampul artikel",
      title: " — do/ing architecture", locale: "id-ID", journalPath: "jurnal/", readPath: "jurnal/baca/", homePath: "", contact: "kontak/", cta: "Punya rencana membangun?",
      ctaText: "Ceritakan kebutuhan Anda, kami bantu mulai dari sketsa pertama.", ctaBtn: "Diskusikan proyek", newest: "Artikel terbaru", empty: "Belum ada artikel dinamis yang tayang." },
    en: { back: "← All articles", home: "Home", journal: "Journal", nf: "Article not found", nfText: "This article is not published or has been withdrawn.",
      read: "min read", by: "By the do/ing architecture team", prev: "Preview — only visible in this browser, not published.", noCover: "Article cover image",
      title: " — do/ing architecture", locale: "en-GB", journalPath: "en/journal/", readPath: "en/journal/read/", homePath: "en/", contact: "en/contact/", cta: "Planning to build?",
      ctaText: "Tell us what you need and we will help from the very first sketch.", ctaBtn: "Discuss your project", newest: "Latest articles", empty: "No dynamic articles have been published yet." }
  };
  var CATS = { id: { panduan: "Panduan", lapangan: "Catatan lapangan", riset: "Riset" }, en: { panduan: "Guide", lapangan: "Site notes", riset: "Research" } };
  var T = TXT[LANG];

  /* ---------- data ---------- */
  var SEEDED_STATIC = {};
  (Array.isArray(window.DA_JURNAL) ? window.DA_JURNAL : []).forEach(function (e) {
    if (e && e.id && e.status === "tayang" && typeof e.slug === "string" && e.slug) {
      SEEDED_STATIC[e.id] = e.slug;
    }
  });
  function readLocal() {
    try { var a = JSON.parse(window.localStorage.getItem(KEY) || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; }
  }
  function settings() {
    var s = null;
    try { s = JSON.parse(window.localStorage.getItem(SETKEY) || "null"); } catch (e) { s = null; }
    if (!s || typeof s !== "object") s = window.DA_JURNAL_SETTINGS;
    return s && typeof s === "object" ? s : {};
  }
  function valid(e) { return e && typeof e === "object" && typeof e.id === "string" && (e.status === "dihapus" || (e.t && typeof e.t === "object" && e.t.id && typeof e.t.id === "object")); }
  function entries(drafts) {
    var map = {}, order = [];
    (Array.isArray(window.DA_JURNAL) ? window.DA_JURNAL : []).concat(readLocal()).forEach(function (e) {
      if (!valid(e)) return;
      if (!(e.id in map)) order.push(e.id);
      map[e.id] = e;
    });
    return order.map(function (id) { return map[id]; })
      .filter(function (e) { return e.status !== "dihapus" && (drafts || e.status === "tayang"); })
      .sort(function (a, b) { return String(b.publishedAt || b.updated || "").localeCompare(String(a.publishedAt || a.updated || "")); });
  }
  function find(key, drafts) { return entries(drafts).filter(function (e) { return e.slug === key || e.id === key; })[0] || null; }
  function view(e) {
    var c = e.t[LANG];
    if (c && typeof c.title === "string" && c.title.trim()) return { c: c, fb: false };
    return { c: e.t.id, fb: LANG !== "id" };
  }
  function hasStaticPage(e) {
    if (!e || e.status !== "tayang" || !str(e.slug) || !/^[a-z0-9][a-z0-9-]*$/i.test(e.slug)) return false;
    return e.staticPage === true || e.static_page === true || SEEDED_STATIC[e.id] === e.slug;
  }
  function itemHref(e, root, hrefBase) {
    var key = encodeURIComponent(e.slug || e.id);
    if (hasStaticPage(e)) {
      return location.protocol === "file:"
        ? root + T.journalPath + encodeURIComponent(e.slug) + "/index.html"
        : "/" + T.journalPath + encodeURIComponent(e.slug) + "/";
    }
    if (location.protocol !== "file:") {
      return "/" + T.readPath + "?id=" + key;
    }
    return (hrefBase || "") + "?id=" + key;
  }

  /* ---------- util ---------- */
  function h(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function str(v) { return typeof v === "string" ? v : ""; }
  function safeLink(u) {
    u = str(u).trim();
    if (/^https?:\/\/[^\s"'<>]+$/i.test(u)) return u;
    if (/^\/(?!\/)[^\s"'<>]*$/.test(u)) return u;
    if (/^#[^\s"'<>]*$/.test(u)) return u;
    return "";
  }
  function safeImg(u) {
    u = str(u);
    return /^https?:\/\/[^\s"'<>]+$/i.test(u) || /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+\/=]+$/.test(u) || /^\/(?!\/)[^\s"'<>]*$/.test(u);
  }
  function safeSrcset(ss) {
    ss = str(ss).trim();
    if (!ss) return "";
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
  function applyResponsiveImg(im, obj, defaultSizes) {
    if (!obj || typeof obj !== "object") return;
    var ss = safeSrcset(obj.srcset || obj.coverSrcset);
    if (ss) {
      im.setAttribute("srcset", ss);
      var sz = str(obj.sizes || obj.coverSizes).trim();
      if (sz && !/["'<>]/.test(sz)) im.setAttribute("sizes", sz);
      else if (defaultSizes && /\d+w(?:\s*,|\s*$)/i.test(ss)) im.setAttribute("sizes", defaultSizes);
    }
    var w = parseInt(obj.width || obj.coverWidth, 10);
    var hgt = parseInt(obj.height || obj.coverHeight, 10);
    if (w > 0) im.width = w;
    if (hgt > 0) im.height = hgt;
  }
  function fmtDate(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return "";
    try { return d.toLocaleDateString(T.locale, { day: "numeric", month: "long", year: "numeric" }); } catch (e) { return d.getFullYear() + ""; }
  }
  function setMeta(sel, attr, val) { var m = document.querySelector(sel); if (m) m.setAttribute(attr, val); }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }

  /* ---------- kartu ---------- */
  function card(e, root, hrefBase) {
    var v = view(e), c = v.c;
    var a = h("article", "card card--article");
    if (v.fb) a.setAttribute("lang", "id");
    var href = itemHref(e, root, hrefBase);
    var lbHref = href;
    if (location.protocol !== "file:") {
      try {
        var u = new URL(href, location.href);
        if (u.origin === location.origin) lbHref = u.pathname + u.search + u.hash;
      } catch (err) {}
    }
    var media = h("div", "card__media");
    var im = document.createElement("img");
    var has = safeImg(e.cover);
    im.src = has ? e.cover : root + "assets/img/placeholder/3x2.svg"; im.width = 900; im.height = 600;
    im.alt = has ? str(c.title) : T.noCover; im.loading = "lazy"; im.decoding = "async";
    if (has) applyResponsiveImg(im, e, "(max-width: 860px) 100vw, 420px");
    media.appendChild(im);
    function cardIcon(kind) {
      var ns = "http://www.w3.org/2000/svg";
      var sv = document.createElementNS(ns, "svg");
      sv.setAttribute("viewBox", "0 0 24 24");
      sv.setAttribute("width", "15");
      sv.setAttribute("height", "15");
      sv.setAttribute("fill", "none");
      sv.setAttribute("stroke", "currentColor");
      sv.setAttribute("stroke-width", "1.9");
      sv.setAttribute("stroke-linecap", "round");
      sv.setAttribute("stroke-linejoin", "round");
      sv.setAttribute("aria-hidden", "true");
      sv.setAttribute("class", "card__act-ico");
      var paths = kind === "share"
        ? [
            ["path", { d: "M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7" }],
            ["polyline", { points: "16 6 12 2 8 6" }],
            ["line", { x1: "12", y1: "2", x2: "12", y2: "15" }]
          ]
        : [
            ["circle", { cx: "11", cy: "11", r: "7" }],
            ["line", { x1: "20", y1: "20", x2: "16.2", y2: "16.2" }],
            ["line", { x1: "11", y1: "8", x2: "11", y2: "14" }],
            ["line", { x1: "8", y1: "11", x2: "14", y2: "11" }]
          ];
      paths.forEach(function (spec) {
        var el = document.createElementNS(ns, spec[0]);
        Object.keys(spec[1]).forEach(function (k) { el.setAttribute(k, spec[1][k]); });
        sv.appendChild(el);
      });
      return sv;
    }
    var zbLbl = LANG === "en" ? "Quick info" : "Info foto";
    var zb = h("button", "card__zoom");
    zb.type = "button";
    zb.title = zbLbl;
    zb.appendChild(cardIcon("info"));
    zb.appendChild(h("span", "card__act-lbl", zbLbl));
    zb.setAttribute("aria-label", (LANG === "en" ? "Zoom photo: " : "Perbesar foto: ") + (str(c.title) || im.alt));
    zb.setAttribute("data-lightbox", "1");
    zb.setAttribute("data-lb-src", im.src);
    zb.setAttribute("data-lb-alt", im.alt);
    zb.setAttribute("data-lb-eyebrow", CATS[LANG][e.category] || T.journal);
    zb.setAttribute("data-lb-title", str(c.title));
    zb.setAttribute("data-lb-meta", fmtDate(e.publishedAt || e.updated));
    zb.setAttribute("data-lb-resume", str(e.coverResume).trim() || str(c.summary).trim() || str(c.sub).trim());
    zb.setAttribute("data-lb-href", lbHref);
    zb.setAttribute("data-lb-href-label", LANG === "en" ? "Read article →" : "Baca artikel →");
    media.appendChild(zb);
    var shLbl = LANG === "en" ? "Share" : "Bagikan";
    var sh = h("button", "card__share");
    sh.type = "button";
    sh.title = shLbl;
    sh.appendChild(cardIcon("share"));
    sh.appendChild(h("span", "card__act-lbl", shLbl));
    sh.setAttribute("data-share-open", "1");
    sh.setAttribute("data-share-kind", "journal");
    sh.setAttribute("data-share-id", str(e.slug || e.id));
    sh.setAttribute("data-share-title", str(c.title));
    sh.setAttribute("data-share-eyebrow", CATS[LANG][e.category] || T.journal);
    sh.setAttribute("data-share-sub", str(c.summary).trim() || str(c.sub).trim());
    sh.setAttribute("data-share-meta", [fmtDate(e.publishedAt || e.updated), CATS[LANG][e.category]].filter(Boolean).join(" · "));
    sh.setAttribute("data-share-url", lbHref);
    sh.setAttribute("data-share-image", im.src);
    sh.setAttribute("aria-label", (LANG === "en" ? "Share " : "Bagikan ") + str(c.title));
    media.appendChild(sh);
    a.appendChild(media);
    var meta = h("p", "card__meta"), when = e.publishedAt || e.updated, t = document.createElement("time");
    if (when) { t.setAttribute("datetime", String(when).slice(0, 10)); t.textContent = fmtDate(when); meta.appendChild(t); }
    var cat = CATS[LANG][e.category];
    if (cat) meta.appendChild(document.createTextNode((when ? " · " : "") + cat));
    a.appendChild(meta);
    var hh = h("h2", "card__jtitle");
    var l = h("a", "card__link", str(c.title)); l.href = href;
    hh.appendChild(l); a.appendChild(hh);
    var sm = str(c.summary).trim() || str(c.sub).trim();
    if (sm) a.appendChild(h("p", "", sm));
    return a;
  }

  /* ---------- isi ---------- */
  function runsToNode(parent, runs) {
    (Array.isArray(runs) ? runs : []).forEach(function (r) {
      if (!r || typeof r.x !== "string") return;
      r.x.split("\n").forEach(function (part, i) {
        if (i) parent.appendChild(document.createElement("br"));
        if (!part) return;
        var node = document.createTextNode(part);
        if (r.i) { var em = h("em"); em.appendChild(node); node = em; }
        if (r.b) { var st = h("strong"); st.appendChild(node); node = st; }
        var href = safeLink(r.a);
        if (href) { var an = h("a"); an.href = href; an.rel = "noopener noreferrer"; an.target = "_blank"; an.appendChild(node); node = an; }
        parent.appendChild(node);
      });
    });
  }
  function blockText(b) {
    if (b.k === "p") return (Array.isArray(b.runs) ? b.runs : []).map(function (r) { return str(r && r.x); }).join("");
    if (b.k === "ul") return (Array.isArray(b.items) ? b.items : []).join(" ");
    return str(b.text) + " " + str(b.cap);
  }
  function renderBlocks(box, blocks, ctx) {
    var words = 0;
    (Array.isArray(blocks) ? blocks : []).forEach(function (b) {
      if (!b || typeof b !== "object") return;
      var n = null;
      if (b.k === "p") { n = h("p"); runsToNode(n, b.runs); if (!n.textContent.trim()) n = null; }
      else if (b.k === "h") { if (str(b.text).trim()) n = h("h2", "", b.text); }
      else if (b.k === "q") { if (str(b.text).trim()) n = h("blockquote", "pullquote", b.text); }
      else if (b.k === "ul") {
        var items = (Array.isArray(b.items) ? b.items : []).filter(function (x) { return typeof x === "string" && x.trim(); });
        if (items.length) { n = h("ul"); items.forEach(function (x) { n.appendChild(h("li", "", x)); }); }
      } else if (b.k === "img") {
        if (safeImg(b.src)) {
          n = h("figure", "story__figure");
          var im = document.createElement("img");
          im.src = b.src; im.alt = str(b.alt) || str(b.cap); im.loading = "lazy"; im.decoding = "async";
          applyResponsiveImg(im, b, "(max-width: 860px) 100vw, 860px");
          im.setAttribute("data-lightbox", "1");
          im.setAttribute("data-lb-group", "article");
          im.setAttribute("data-lb-title", str(b.cap).trim() || (ctx && ctx.title) || "");
          im.setAttribute("data-lb-meta", (ctx && ctx.meta) || "");
          im.setAttribute("data-lb-resume", str(b.resume).trim() || str(b.cap).trim() || str(b.alt).trim());
          n.appendChild(im);
          if (str(b.cap).trim()) n.appendChild(h("figcaption", "", b.cap));
        }
      }
      if (n) { box.appendChild(n); words += blockText(b).split(/\s+/).filter(Boolean).length; }
    });
    return words;
  }

  /* ---------- halaman daftar: judul/pengantar dari pengaturan + sisipan artikel ---------- */
  function applySettings() {
    var s = settings(), L = LANG === "en" ? "En" : "Id";
    var t = str(s["title" + L]).trim(), l = str(s["lead" + L]).trim();
    var ht = document.querySelector("[data-jd-h1]"), hl = document.querySelector("[data-jd-lead]");
    if (t && ht) ht.textContent = t;
    if (l && hl) hl.textContent = l;
  }
  function initLatest(sec) {
    var root = sec.getAttribute("data-root") || "";
    var list = entries(false).slice(0, parseInt(sec.getAttribute("data-limit"), 10) || 12);
    if (!list.length) return;
    var box = sec.querySelector("[data-jd-cards]");
    clear(box);
    list.forEach(function (e) { box.appendChild(card(e, root, sec.getAttribute("data-jd-href") || "")); });
    sec.hidden = false;
    document.querySelectorAll("[data-jd-none]").forEach(function (n) { n.hidden = true; });
  }

  /* ---------- halaman baca ---------- */
  function initRead(main, key, preview) {
    var root = main.getAttribute("data-root") || "";
    var e = find(key, preview);
    var holder = main.querySelector("[data-jd-article]");
    clear(holder); holder.hidden = false;
    var listHref = root + T.journalPath;
    var crumb = function (current) {
      var nav = h("nav", "breadcrumb"); nav.setAttribute("aria-label", LANG === "en" ? "Breadcrumb" : "Remah roti");
      var ol = h("ol");
      [[T.home, root + T.homePath], [T.journal, listHref]].forEach(function (p) {
        var li = h("li"), a = h("a", "", p[0]); a.href = p[1]; li.appendChild(a); ol.appendChild(li);
      });
      var li = h("li", "", current); li.setAttribute("aria-current", "page"); ol.appendChild(li);
      nav.appendChild(ol); return nav;
    };
    var wrap = h("div", "container");
    holder.appendChild(wrap);
    if (!e) {
      document.title = T.nf + T.title;
      setMeta('meta[name="robots"]', "content", "noindex, follow");
      var nf = h("section", "story story--nf");
      nf.appendChild(crumb(T.nf));
      nf.appendChild(h("h1", "story__title", T.nf));
      nf.appendChild(h("p", "lead", T.nfText));
      var back = h("a", "link-arrow", T.back); back.href = listHref; nf.appendChild(back);
      wrap.appendChild(nf);
      return;
    }
    var v = view(e), c = v.c;
    var art = h("article", "story");
    if (v.fb) art.setAttribute("lang", "id");
    if (preview && e.status !== "tayang") art.appendChild(h("p", "story__preview", T.prev));
    art.appendChild(crumb(str(c.title)));
    art.appendChild(h("p", "eyebrow", CATS[LANG][e.category] || T.journal));
    art.appendChild(h("h1", "story__title", str(c.title)));
    if (str(c.sub).trim()) art.appendChild(h("p", "story__sub", c.sub));
    var meta = h("p", "story__meta"), bodyBox = h("div", "story__body");
    var dateStr = fmtDate(e.publishedAt || e.updated);
    var words = renderBlocks(bodyBox, c.blocks, { title: str(c.title), meta: dateStr });
    meta.textContent = [T.by, dateStr, Math.max(1, Math.round(words / 200)) + " " + T.read].filter(Boolean).join(" · ");
    art.appendChild(meta);
    if (safeImg(e.cover)) {
      var fig = h("figure", "story__cover"), im = document.createElement("img");
      im.src = e.cover; im.alt = str(c.title); im.decoding = "async";
      applyResponsiveImg(im, e, "(max-width: 860px) 100vw, 920px");
      im.setAttribute("data-lightbox", "1");
      im.setAttribute("data-lb-group", "article");
      im.setAttribute("data-lb-eyebrow", CATS[LANG][e.category] || T.journal);
      im.setAttribute("data-lb-title", str(c.title));
      im.setAttribute("data-lb-meta", dateStr);
      im.setAttribute("data-lb-resume", str(e.coverResume).trim() || str(c.sub).trim() || str(c.summary).trim());
      fig.appendChild(im); art.appendChild(fig);
    }
    art.appendChild(bodyBox);
    var shRow = h("div", "story__share-row");
    shRow.appendChild(h("p", "story__share-label", LANG === "en" ? "Share this article" : "Bagikan artikel ini"));
    var shBtn = h("button", "btn btn--secondary btn--sm", LANG === "en" ? "Share / IG Story" : "Bagikan / IG Story");
    shBtn.type = "button";
    shBtn.setAttribute("data-share-open", "1");
    shBtn.setAttribute("data-share-kind", "journal");
    shBtn.setAttribute("data-share-id", str(e.slug || e.id));
    shBtn.setAttribute("data-share-title", str(c.title));
    shBtn.setAttribute("data-share-eyebrow", CATS[LANG][e.category] || T.journal);
    shBtn.setAttribute("data-share-sub", str(c.sub).trim() || str(c.summary).trim());
    shBtn.setAttribute("data-share-meta", [dateStr, CATS[LANG][e.category]].filter(Boolean).join(" · "));
    shBtn.setAttribute("data-share-url", location.href);
    shBtn.setAttribute("data-share-image", safeImg(e.cover) ? e.cover : "");
    shRow.appendChild(shBtn);
    art.appendChild(shRow);
    var cta = h("aside", "story__cta");
    cta.appendChild(h("h2", "", T.cta)); cta.appendChild(h("p", "", T.ctaText));
    var ca = h("a", "btn btn--primary", T.ctaBtn); ca.href = root + T.contact; cta.appendChild(ca);
    art.appendChild(cta);
    var bk = h("a", "link-arrow", T.back); bk.href = listHref; art.appendChild(h("p", "story__back")).appendChild(bk);
    wrap.appendChild(art);

    document.title = str(c.seoTitle).trim() || (str(c.title) + T.title);
    var desc = str(c.seoDesc).trim() || str(c.summary).trim() || str(c.sub).trim();
    if (desc) { setMeta('meta[name="description"]', "content", desc); setMeta('meta[property="og:description"]', "content", desc); setMeta('meta[name="twitter:description"]', "content", desc); }
    var kw = str(c.seoKeywords).trim();
    if (kw) {
      var km = document.querySelector('meta[name="keywords"]');
      if (!km) { km = document.createElement("meta"); km.name = "keywords"; document.head.appendChild(km); }
      km.setAttribute("content", kw);
    }
    setMeta('meta[property="og:title"]', "content", document.title); setMeta('meta[name="twitter:title"]', "content", document.title);
    var canon = document.querySelector('link[rel="canonical"]');
    if (canon && !preview) {
      var base = str(canon.getAttribute("href")).split("?")[0];
      var cu = hasStaticPage(e)
        ? base.replace(/\/(jurnal\/baca|en\/journal\/read)\/?$/i, "/" + T.journalPath + encodeURIComponent(e.slug) + "/")
        : base + "?id=" + encodeURIComponent(e.slug || e.id);
      canon.setAttribute("href", cu);
      setMeta('meta[property="og:url"]', "content", cu);
    }
    if (preview) setMeta('meta[name="robots"]', "content", "noindex, nofollow");
    var prevLd = document.head.querySelector('script[data-jd-ld="1"]');
    if (prevLd) prevLd.remove();
    var ld = document.createElement("script"); ld.type = "application/ld+json"; ld.setAttribute("data-jd-ld", "1");
    var ldObj = { "@context": "https://schema.org", "@type": "Article", headline: str(c.title), description: desc,
      datePublished: String(e.publishedAt || e.updated || "").slice(0, 10), inLanguage: LANG,
      author: { "@type": "Organization", name: "do/ing architecture" }, publisher: { "@type": "Organization", name: "do/ing architecture" } };
    if (kw) ldObj.keywords = kw;
    ld.textContent = JSON.stringify(ldObj);
    document.head.appendChild(ld);
    document.querySelectorAll(".lang-switch a").forEach(function (a) { a.href = a.getAttribute("href").split("?")[0] + location.search; });
  }

  function init() {
    var read = document.querySelector("[data-jd-read]");
    if (read) {
      var q = new URLSearchParams(location.search), key = q.get("id");
      if (key) initRead(read, key, q.get("preview") === "1");
      else location.replace((read.getAttribute("data-root") || "") + T.journalPath);
      return;
    }
    applySettings();
    document.querySelectorAll("[data-jd-latest]").forEach(initLatest);
  }
  function jrSig(arr, st) {
    var a = Array.isArray(arr) ? arr.map(function (e) {
      return e && e.id ? (e.id + ":" + (e.updated || "") + ":" + (e.status || "") + ":" + (e.slug || "")) : "";
    }).join("|") : "";
    var s = "";
    try { s = JSON.stringify(st || {}); } catch (e) {}
    return a + "##" + s;
  }
  function boot() {
    init();
    if (location.protocol !== "file:" && window.fetch) {
      var prevSig = jrSig(window.DA_JURNAL, window.DA_JURNAL_SETTINGS);
      fetch("/portal/api/public-data.php?kind=jurnal&_=" + Date.now(), { cache: "no-store", headers: { "Accept": "application/json" } })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) {
          if (!j || !j.ok || !Array.isArray(j.items)) return;
          var nextSet = (j.settings && typeof j.settings === "object") ? j.settings : (window.DA_JURNAL_SETTINGS || {});
          if (jrSig(j.items, nextSet) !== prevSig) {
            window.DA_JURNAL = j.items;
            window.DA_JURNAL_SETTINGS = nextSet;
            SEEDED_STATIC = {};
            j.items.forEach(function (e) {
              if (e && e.id && e.status === "tayang" && typeof e.slug === "string" && e.slug) SEEDED_STATIC[e.id] = e.slug;
            });
            init();
          }
        })
        .catch(function () {});
    }
  }
  window.DAJurnal = {
    setLang: function (nextLang) {
      LANG = String(nextLang || "id").slice(0, 2).toLowerCase() === "en" ? "en" : "id";
      T = TXT[LANG];
      init();
    }
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
