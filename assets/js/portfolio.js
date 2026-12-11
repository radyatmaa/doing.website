/* do/ing architecture — perender cerita proyek (portofolio) di situs publik.
   Sumber data: window.DA_PORTFOLIO (assets/data/portfolio.js) + localStorage "da_portfolio"
   (dibuat dari portal; localStorage menang untuk id yang sama). Hanya entri "tayang" ditampilkan;
   ?preview=1 juga menampilkan draf yang ada di browser ini.
   Semua isi dirender lewat DOM + textContent (tanpa innerHTML dari data). */
(function () {
  "use strict";
  var KEY = "da_portfolio";
  var LANG = (document.documentElement.getAttribute("lang") || "id").slice(0, 2) === "en" ? "en" : "id";

  var TXT = {
    id: { more: "Semua cerita", back: "← Semua cerita proyek", home: "Beranda", projects: "Proyek", stories: "Cerita proyek",
      empty: "Belum ada cerita proyek yang tayang.", nf: "Cerita tidak ditemukan", nfText: "Cerita ini belum tayang atau sudah ditarik.",
      read: "mnt baca", by: "do/ing architecture", loc: "Lokasi", year: "Tahun", area: "Luas", type: "Tipe", scope: "Lingkup",
      cta: "Punya rencana serupa?", ctaText: "Ceritakan kebutuhan Anda, kami bantu mulai dari sketsa pertama.", ctaBtn: "Diskusikan proyek",
      prev: "Pratinjau draf — hanya terlihat di browser ini, belum tayang.", noCover: "Gambar sampul cerita proyek", fb: "Terjemahan belum tersedia; ditampilkan dalam Bahasa Indonesia.",
      title: " — do/ing architecture", locale: "id-ID", contact: "kontak/", home_: "", projects_: "proyek/", stories_: "proyek/kabar/" },
    en: { more: "All stories", back: "← All project stories", home: "Home", projects: "Projects", stories: "Project stories",
      empty: "No project stories have been published yet.", nf: "Story not found", nfText: "This story is not published or has been withdrawn.",
      read: "min read", by: "do/ing architecture", loc: "Location", year: "Year", area: "Area", type: "Type", scope: "Scope",
      cta: "Planning something similar?", ctaText: "Tell us what you need and we will help from the very first sketch.", ctaBtn: "Discuss your project",
      prev: "Draft preview — only visible in this browser, not published.", noCover: "Project story cover image", fb: "No translation yet; shown in Indonesian.",
      title: " — do/ing architecture", locale: "en-GB", contact: "en/contact/", home_: "en/", projects_: "en/projects/", stories_: "en/projects/stories/" }
  };
  var TYPES = { id: { rumah: "Rumah", komersial: "Komersial", renovasi: "Renovasi", interior: "Interior" },
                en: { rumah: "House", komersial: "Commercial", renovasi: "Renovation", interior: "Interior" } };
  var SCOPES = { id: { db: "Design & Build", desain: "Desain", build: "Build" },
                 en: { db: "Design & Build", desain: "Design", build: "Build" } };
  var T = TXT[LANG];

  /* ---------- data ---------- */
  var PUB_CACHE = "da_pub_pf_cache";
  var SEEDED_STATIC = {};
  (Array.isArray(window.DA_PORTFOLIO) ? window.DA_PORTFOLIO : []).forEach(function (e) {
    if (e && e.id && e.status === "tayang" && typeof e.slug === "string" && e.slug) {
      SEEDED_STATIC[e.id] = e.slug;
    }
  });
  function readPubCache() {
    try { var a = JSON.parse(window.localStorage.getItem(PUB_CACHE) || "[]"); return Array.isArray(a) ? a : []; }
    catch (e) { return []; }
  }
  function writePubCache(items) {
    try { window.localStorage.setItem(PUB_CACHE, JSON.stringify(Array.isArray(items) ? items : [])); }
    catch (e) {}
  }
  function readLocal() {
    try { var a = JSON.parse(window.localStorage.getItem(KEY) || "[]"); return Array.isArray(a) ? a : []; }
    catch (e) { return []; }
  }
  function valid(e) { return e && typeof e === "object" && typeof e.id === "string" && (e.status === "dihapus" || (e.t && typeof e.t === "object" && e.t.id && typeof e.t.id === "object")); }
  function orderNum(e) { var n = parseInt(e.order, 10); return isNaN(n) || n <= 0 ? 9999 : n; }
  function entries(includeDrafts) {
    var map = {}, order = [];
    var base = (Array.isArray(window.DA_PORTFOLIO) && window.DA_PORTFOLIO.length) ? window.DA_PORTFOLIO : readPubCache();
    base.concat(readLocal()).forEach(function (e) {
      if (!valid(e)) return;
      if (!(e.id in map)) order.push(e.id);
      map[e.id] = e;                       // yang belakangan (localStorage) menang
    });
    return order.map(function (id) { return map[id]; })
      .filter(function (e) { return e.status !== "dihapus" && (includeDrafts || e.status === "tayang"); })
      .sort(function (a, b) {
        var oa = orderNum(a), ob = orderNum(b);
        if (oa !== ob) return oa - ob;
        var fa = a.featured ? 0 : 1, fb = b.featured ? 0 : 1;
        if (fa !== fb) return fa - fb;
        return String(b.publishedAt || b.updated || "").localeCompare(String(a.publishedAt || a.updated || ""));
      });
  }
  function find(key, includeDrafts) {
    return entries(includeDrafts).filter(function (e) { return e.slug === key || e.id === key; })[0] || null;
  }
  function view(e) {                       // isi sesuai bahasa halaman; EN kosong -> pakai ID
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
        ? root + T.projects_ + encodeURIComponent(e.slug) + "/index.html"
        : "/" + T.projects_ + encodeURIComponent(e.slug) + "/";
    }
    if (location.protocol !== "file:") {
      return "/" + T.stories_ + "?id=" + key;
    }
    return (hrefBase || "") + "?id=" + key;
  }

  /* ---------- util DOM & keamanan ---------- */
  function h(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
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
  function img(root, e, c, w, hgt, lazy) {
    var has = safeImg(e.cover);
    var src = has ? e.cover : root + "assets/img/placeholder/" + (w === 1600 ? "16x9" : "4x3") + ".svg";
    var im = document.createElement("img");
    im.src = src; im.width = w; im.height = hgt;
    im.alt = has ? str(c.title) : T.noCover;
    if (has) applyResponsiveImg(im, e, "(max-width: 860px) 100vw, 420px");
    if (lazy) { im.loading = "lazy"; im.decoding = "async"; }
    return im;
  }
  function metaLine(e) {
    return [str(e.location), str(e.year), TYPES[LANG][e.type] || ""].filter(Boolean).join(" · ");
  }

  /* ---------- kartu ---------- */
  function card(e, root, hrefBase, headingTag) {
    var v = view(e);
    var a = h("article", "card");
    if (e.type) a.setAttribute("data-tipe", e.type);
    if (e.scope) a.setAttribute("data-lingkup", e.scope);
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
    var im = img(root, e, v.c, 800, 600, true);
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
    zb.setAttribute("data-lightbox", "1");
    zb.setAttribute("data-lb-src", im.src);
    zb.setAttribute("data-lb-alt", im.alt);
    zb.setAttribute("data-lb-eyebrow", SCOPES[LANG][e.scope] || (LANG === "en" ? "Portfolio" : "Portofolio"));
    zb.setAttribute("data-lb-title", str(v.c.title));
    zb.setAttribute("data-lb-meta", metaLine(e));
    zb.setAttribute("data-lb-resume", str(e.coverResume).trim() || str(v.c.sub).trim() || str(v.c.summary).trim());
    zb.setAttribute("data-lb-href", lbHref);
    zb.setAttribute("data-lb-href-label", LANG === "en" ? "Open project story →" : "Baca cerita proyek →");
    zb.setAttribute("aria-label", (LANG === "en" ? "Quick info for " : "Info cepat ") + str(v.c.title));
    media.appendChild(zb);
    var shLbl = LANG === "en" ? "Share" : "Bagikan";
    var sh = h("button", "card__share");
    sh.type = "button";
    sh.title = shLbl;
    sh.appendChild(cardIcon("share"));
    sh.appendChild(h("span", "card__act-lbl", shLbl));
    sh.setAttribute("data-share-open", "1");
    sh.setAttribute("data-share-kind", "portfolio");
    sh.setAttribute("data-share-id", str(e.slug || e.id));
    sh.setAttribute("data-share-title", str(v.c.title));
    sh.setAttribute("data-share-eyebrow", SCOPES[LANG][e.scope] || (LANG === "en" ? "Portfolio" : "Portofolio"));
    sh.setAttribute("data-share-sub", str(v.c.sub).trim() || str(v.c.summary).trim());
    sh.setAttribute("data-share-meta", metaLine(e));
    sh.setAttribute("data-share-url", lbHref);
    sh.setAttribute("data-share-image", im.src);
    sh.setAttribute("aria-label", (LANG === "en" ? "Share " : "Bagikan ") + str(v.c.title));
    media.appendChild(sh);
    a.appendChild(media);
    var t = h(headingTag || "h3");
    var l = h("a", "card__link", str(v.c.title));
    l.href = href;
    t.appendChild(l); a.appendChild(t);
    a.appendChild(h("p", "card__meta", metaLine(e)));
    var sc = SCOPES[LANG][e.scope];
    if (sc) a.appendChild(h("span", e.scope === "db" ? "tag tag--db" : "tag", sc));
    return a;
  }
  function fillCards(box, list, root, hrefBase, headingTag) {
    while (box.firstChild) box.removeChild(box.firstChild);
    list.forEach(function (e) { box.appendChild(card(e, root, hrefBase, headingTag)); });
  }

  /* ---------- isi artikel ---------- */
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
          im.setAttribute("data-lb-group", "story");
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

  /* ---------- halaman ---------- */
  function setMeta(sel, attr, val) { var m = document.querySelector(sel); if (m) m.setAttribute(attr, val); }
  function initList(main) {
    var root = main.getAttribute("data-root") || "";
    var box = main.querySelector("[data-pf-cards]");
    var empty = main.querySelector("[data-pf-empty]");
    var list = entries(false);
    fillCards(box, list, root, "");
    if (empty) empty.hidden = list.length > 0;
  }
  function initArticle(main, key, preview) {
    var root = main.getAttribute("data-root") || "";
    var e = find(key, preview);
    var holder = main.querySelector("[data-pf-article]");
    var list = main.querySelector("[data-pf-listhead]"), body = main.querySelector("[data-pf-listbody]");
    if (list) list.hidden = true;
    if (body) body.hidden = true;
    holder.hidden = false;
    while (holder.firstChild) holder.removeChild(holder.firstChild);
    var listHref = location.pathname;
    var crumb = function (current) {
      var nav = h("nav", "breadcrumb"); nav.setAttribute("aria-label", LANG === "en" ? "Breadcrumb" : "Remah roti");
      var ol = h("ol");
      [[T.home, root + T.home_], [T.projects, root + T.projects_], [T.stories, listHref]].forEach(function (p) {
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
    art.appendChild(h("p", "eyebrow", [TYPES[LANG][e.type] || "", str(e.location)].filter(Boolean).join(" · ")));
    art.appendChild(h("h1", "story__title", str(c.title)));
    if (str(c.sub).trim()) art.appendChild(h("p", "story__sub", c.sub));
    var meta = h("p", "story__meta");
    var date = fmtDate(e.publishedAt || e.updated);
    var bodyBox = h("div", "story__body");
    var words = renderBlocks(bodyBox, c.blocks, { title: str(c.title), meta: metaLine(e) });
    meta.textContent = [T.by, date, Math.max(1, Math.round(words / 200)) + " " + T.read].filter(Boolean).join(" · ");
    art.appendChild(meta);
    if (safeImg(e.cover)) {
      var fig = h("figure", "story__cover");
      var im = document.createElement("img");
      im.src = e.cover; im.alt = str(c.title); im.decoding = "async";
      applyResponsiveImg(im, e, "(max-width: 860px) 100vw, 920px");
      im.setAttribute("data-lightbox", "1");
      im.setAttribute("data-lb-group", "story");
      im.setAttribute("data-lb-eyebrow", SCOPES[LANG][e.scope] || "");
      im.setAttribute("data-lb-title", str(c.title));
      im.setAttribute("data-lb-meta", metaLine(e));
      im.setAttribute("data-lb-resume", str(e.coverResume).trim() || str(c.sub).trim() || str(c.summary).trim());
      fig.appendChild(im); art.appendChild(fig);
    }
    art.appendChild(bodyBox);
    var facts = h("dl", "story__facts");
    [[T.loc, str(e.location)], [T.year, str(e.year)], [T.area, str(e.area).replace(/\s*m(2|²)?\s*$/i, "").trim() ? str(e.area).replace(/\s*m(2|²)?\s*$/i, "").trim() + " m²" : ""],
     [T.type, TYPES[LANG][e.type] || ""], [T.scope, SCOPES[LANG][e.scope] || ""]].forEach(function (p) {
      if (!p[1]) return;
      var d = h("div"); d.appendChild(h("dt", "", p[0])); d.appendChild(h("dd", "", p[1])); facts.appendChild(d);
    });
    if (facts.firstChild) art.appendChild(facts);
    var shRow = h("div", "story__share-row");
    shRow.appendChild(h("p", "story__share-label", LANG === "en" ? "Share this project" : "Bagikan proyek ini"));
    var shBtn = h("button", "btn btn--secondary btn--sm", LANG === "en" ? "Share / IG Story" : "Bagikan / IG Story");
    shBtn.type = "button";
    shBtn.setAttribute("data-share-open", "1");
    shBtn.setAttribute("data-share-kind", "portfolio");
    shBtn.setAttribute("data-share-id", str(e.slug || e.id));
    shBtn.setAttribute("data-share-title", str(c.title));
    shBtn.setAttribute("data-share-eyebrow", SCOPES[LANG][e.scope] || (LANG === "en" ? "Portfolio" : "Portofolio"));
    shBtn.setAttribute("data-share-sub", str(c.sub).trim() || str(c.summary).trim());
    shBtn.setAttribute("data-share-meta", metaLine(e));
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

    // judul dokumen, meta, canonical, pengalih bahasa membawa ?id=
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
      var cu = base;
      if (hasStaticPage(e)) {
        cu = base.replace(/\/(proyek\/kabar|en\/projects\/stories)\/?$/i, "/" + T.projects_ + encodeURIComponent(e.slug) + "/");
      } else {
        cu = base + "?id=" + encodeURIComponent(e.slug || e.id);
      }
      canon.setAttribute("href", cu);
      setMeta('meta[property="og:url"]', "content", cu);
    }
    if (preview) setMeta('meta[name="robots"]', "content", "noindex, nofollow");
    document.querySelectorAll(".lang-switch a").forEach(function (a) { a.href = a.getAttribute("href").split("?")[0] + location.search; });
  }

  /* sembunyikan keadaan kosong ("Proyek segera hadir") bila sudah ada proyek tayang */
  function hideNone(box) {
    var sec = box.closest("section") || document;
    sec.querySelectorAll("[data-pf-none]").forEach(function (n) { n.hidden = true; });
  }
  function renderHomeIndex(sec, list, root, hrefBase) {
    var box = sec ? sec.querySelector("[data-pf-index]") : null;
    if (!box || !list.length) return;
    var ul = box.querySelector("[data-pf-index-list]");
    var cnt = box.querySelector("[data-pf-index-count]");
    var pvImg = box.querySelector("[data-pf-index-img]");
    var pvCap = box.querySelector("[data-pf-index-cap]");
    if (!ul) return;
    while (ul.firstChild) ul.removeChild(ul.firstChild);
    if (cnt) cnt.textContent = String(list.length).padStart(2, "0") + " " + (LANG === "en" ? "works" : "karya");
    var setPreview = function (e, v) {
      if (!pvImg) return;
      var has = safeImg(e.cover);
      pvImg.src = has ? e.cover : root + "assets/img/placeholder/4x3.svg";
      pvImg.alt = has ? str(v.c.title) : T.noCover;
      if (pvCap) pvCap.textContent = str(v.c.title) + (e.location ? " — " + str(e.location) : "");
    };
    list.forEach(function (e, idx) {
      var v = view(e);
      var li = h("li", "pf-index__row");
      var a = h("a", "pf-index__link");
      a.href = itemHref(e, root, hrefBase);
      a.appendChild(h("span", "pf-index__no", String(idx + 1).padStart(2, "0")));
      a.appendChild(h("span", "pf-index__title", str(v.c.title)));
      a.appendChild(h("span", "pf-index__loc", str(e.location) || "—"));
      a.appendChild(h("span", "pf-index__scope", SCOPES[LANG][e.scope] || TYPES[LANG][e.type] || "—"));
      a.appendChild(h("span", "pf-index__year", str(e.year) || "—"));
      a.appendChild(h("span", "pf-index__arr", "→"));
      var onAct = function () {
        ul.querySelectorAll(".pf-index__row.is-active").forEach(function (r) { r.classList.remove("is-active"); });
        li.classList.add("is-active");
        setPreview(e, v);
      };
      a.addEventListener("mouseenter", onAct);
      a.addEventListener("focus", onAct);
      if (idx === 0) { li.classList.add("is-active"); setPreview(e, v); }
      li.appendChild(a);
      ul.appendChild(li);
    });
    box.hidden = false;
  }

  function init() {
    var main = document.querySelector("[data-portfolio]");
    if (main) {
      var q = new URLSearchParams(location.search);
      var key = q.get("id");
      if (key) initArticle(main, key, q.get("preview") === "1"); else initList(main);
    }
    // Beranda: tampilkan proyek pilihan (yang ditandai "featured" dulu, lalu terbaru)
    document.querySelectorAll("[data-pf-home]").forEach(function (box) {
      var root = box.getAttribute("data-root") || "";
      var hrefBase = box.getAttribute("data-pf-href") || "";
      var limit = parseInt(box.getAttribute("data-limit"), 10) || 6;
      var all = entries(false);
      var list = all.slice(0, limit);
      if (!list.length) return;
      fillCards(box, list, root, hrefBase, "h3");
      box.querySelectorAll(".card").forEach(function (c, idx) {
        c.setAttribute("data-idx", String(idx + 1).padStart(2, "0"));
        if (idx === 0) c.classList.add("card--lead");
      });
      renderHomeIndex(box.closest("section"), all.slice(0, 10), root, hrefBase);
      hideNone(box);
    });
    // Halaman /proyek/ & /en/projects/: sinkron seluruh daftar + filter Tipe & Lingkup
    document.querySelectorAll("[data-pf-grid]").forEach(function (box) {
      var root = box.getAttribute("data-root") || "";
      var list = entries(false);
      if (!list.length) return;
      fillCards(box, list, root, box.getAttribute("data-pf-href") || "", "h2");
      hideNone(box);
      document.querySelectorAll("[data-pf-filters]").forEach(function (f) { f.hidden = false; });
      try { document.dispatchEvent(new CustomEvent("da:portfolio-rendered")); } catch (e) {}
    });
    // Bagian cerita terbaru (bila masih dipakai di halaman lain)
    document.querySelectorAll("[data-pf-latest]").forEach(function (sec) {
      var root = sec.getAttribute("data-root") || "";
      var list = entries(false).slice(0, parseInt(sec.getAttribute("data-limit"), 10) || 3);
      if (!list.length) return;
      fillCards(sec.querySelector("[data-pf-cards]"), list, root, sec.getAttribute("data-pf-href") || "");
      sec.hidden = false;
    });
  }
  function pfSig(arr) {
    if (!Array.isArray(arr)) return "";
    return arr.map(function (e) {
      if (!e || typeof e !== "object") return "";
      return [e.id || "", e.status || "", e.slug || "", e.order || "", e.featured ? 1 : 0, e.updated || e.publishedAt || ""].join(":");
    }).join("|");
  }
  function markPfReady() {
    document.documentElement.classList.add("pf-ready");
  }
  function boot() {
    init();
    // Selalu cek data tayang terbaru dari server (no-store) dengan retry otomatis agar Hero tidak pernah kembali ke default kosong saat refresh
    if (location.protocol !== "file:" && window.fetch) {
      var curSig = pfSig(window.DA_PORTFOLIO);
      var delays = [0, 500, 1500];
      var attempt = function (idx) {
        fetch("/portal/api/public-data.php?kind=portofolio&_=" + Date.now(), { cache: "no-store" })
          .then(function (r) {
            if (!r.ok) throw new Error("http " + r.status);
            return r.json();
          })
          .then(function (j) {
            if (!j || !j.ok || !Array.isArray(j.items)) throw new Error("bad payload");
            if (j.items.length > 0) writePubCache(j.items);
            var homeEmpty = false;
            document.querySelectorAll("[data-pf-home], [data-pf-grid]").forEach(function (box) {
              if (!box.querySelector(".card")) homeEmpty = true;
            });
            if (pfSig(j.items) === curSig && !homeEmpty) { markPfReady(); return; }
            curSig = pfSig(j.items);
            window.DA_PORTFOLIO = j.items;
            SEEDED_STATIC = {};
            j.items.forEach(function (e) {
              if (e && e.id && e.status === "tayang" && typeof e.slug === "string" && e.slug) SEEDED_STATIC[e.id] = e.slug;
            });
            init();
            markPfReady();
          })
          .catch(function () {
            if (idx + 1 < delays.length) {
              setTimeout(function () { attempt(idx + 1); }, delays[idx + 1]);
            } else {
              markPfReady();
            }
          });
      };
      attempt(0);
    } else {
      markPfReady();
    }
  }
  window.DAPortfolio = {
    setLang: function (nextLang) {
      LANG = String(nextLang || "id").slice(0, 2).toLowerCase() === "en" ? "en" : "id";
      T = TXT[LANG];
      init();
    }
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
