/* do/ing architecture — Public Site Content CMS Applier
 * Membaca window.DA_SITE_CONTENT (dari assets/data/site-content.js) dan menerapkan
 * perubahan teks, daftar, FAQ, foto, serta info kontak global secara aman (tanpa innerHTML tak tersanitasi).
 */
(function () {
  "use strict";

  var SC_CACHE = "da_pub_sc_cache";
  function readScCache() {
    try { var c = JSON.parse(window.localStorage.getItem(SC_CACHE) || "null"); return (c && typeof c === "object") ? c : null; }
    catch (e) { return null; }
  }
  function writeScCache(d) {
    try { if (d && typeof d === "object") window.localStorage.setItem(SC_CACHE, JSON.stringify(d)); }
    catch (e) {}
  }
  var initialData = (window.DA_SITE_CONTENT && typeof window.DA_SITE_CONTENT === "object" && Object.keys(window.DA_SITE_CONTENT).length)
    ? window.DA_SITE_CONTENT
    : (readScCache() || {});
  var data = initialData;
  var LANG = (document.documentElement.getAttribute("lang") || "id").slice(0, 2).toLowerCase() === "en" ? "en" : "id";
  var L = {}, G = {}, IMGS = {};
  function setData(d) {
    data = (d && typeof d === "object") ? d : {};
    L = data[LANG] && typeof data[LANG] === "object" ? data[LANG] : {};
    G = data.global && typeof data.global === "object" ? data.global : {};
    IMGS = data.images && typeof data.images === "object" ? data.images : {};
  }
  setData(data);

  // Deteksi prefiks relatif situs (untuk halaman di /en/, /layanan/..., dll.)
  var SITE_ROOT = (function () {
    var sc = document.querySelector('script[src*="assets/js/site-content.js"]');
    if (sc) {
      var s = sc.getAttribute("src") || "";
      var idx = s.indexOf("assets/js/site-content.js");
      if (idx >= 0) return s.slice(0, idx);
    }
    return "/";
  })();

  function resolveImgUrl(u) {
    if (!u || typeof u !== "string") return "";
    u = u.trim();
    if (/^https?:\/\//i.test(u) || u.indexOf("data:image/") === 0) return u;
    if (u.charAt(0) === "/") {
      return location.protocol === "file:" ? (SITE_ROOT + u.slice(1)) : u;
    }
    return u;
  }

  function resolveSrcset(srcset) {
    if (!srcset || typeof srcset !== "string") return "";
    return srcset.split(",").map(function (part) {
      var t = part.trim().split(/\s+/);
      if (!t[0]) return "";
      var url = resolveImgUrl(t[0]);
      return t[1] ? (url + " " + t[1]) : url;
    }).filter(Boolean).join(", ");
  }

  function safeHref(u) {
    if (!u || typeof u !== "string") return "";
    u = u.trim();
    if (/^(https?:|mailto:|tel:|\/|#)/i.test(u)) return u;
    return "";
  }

  function setEmText(el, str) {
    // Mendukung penekanan *teks* atau <em>teks</em> secara aman lewat DOM node (tanpa innerHTML)
    el.textContent = "";
    var normalized = str.replace(/<em>([\s\S]*?)<\/em>/gi, "*$1*");
    var parts = normalized.split(/(\*[^*]+\*)/g);
    parts.forEach(function (part) {
      if (!part) return;
      if (part.length > 2 && part.charAt(0) === "*" && part.charAt(part.length - 1) === "*") {
        var em = document.createElement("em");
        em.textContent = part.slice(1, -1);
        el.appendChild(em);
      } else {
        el.appendChild(document.createTextNode(part));
      }
    });
  }

  function getStr(key) {
    if (typeof L[key] === "string" && L[key].trim()) return L[key].trim();
    if (typeof G[key] === "string" && G[key].trim()) return G[key].trim();
    return "";
  }

  function applyAll() {
    // 1. Teks umum [data-cms="..."]
    document.querySelectorAll("[data-cms]").forEach(function (el) {
      var key = el.getAttribute("data-cms");
      if (!key) return;
      var val = getStr(key);
      if (!val) return;
      if (el.hasAttribute("data-cms-em")) {
        setEmText(el, val);
      } else {
        el.textContent = val;
      }
    });

    // 2. Info Global (email, telepon, WhatsApp, alamat, jam kerja, sosial media, tagline)
    if (G.email) {
      document.querySelectorAll('[data-cms-global="email"]').forEach(function (el) {
        el.textContent = G.email;
        if (el.tagName === "A") el.setAttribute("href", "mailto:" + G.email);
      });
    }
    if (G.phone) {
      var telClean = G.phone.replace(/[^+\d]/g, "");
      document.querySelectorAll('[data-cms-global="phone"]').forEach(function (el) {
        el.textContent = G.phone;
        if (el.tagName === "A" && telClean) el.setAttribute("href", "tel:" + telClean);
      });
    }
    if (G.wa_display) {
      document.querySelectorAll('[data-cms-global="wa_display"]').forEach(function (el) {
        el.textContent = G.wa_display;
      });
    }
    var waNum = (G.wa_num || "").replace(/\D/g, "");
    var waFloatNum = (G.wa_float_num || "").replace(/\D/g, "") || waNum;
    var waMsg = (LANG === "en" ? G.wa_msg_en : G.wa_msg_id) || "";
    var waFloatMsg = (LANG === "en" ? (G.wa_float_msg_en || waMsg) : (G.wa_float_msg_id || waMsg)) || "";
    if (waNum || waFloatNum || waMsg || waFloatMsg) {
      document.querySelectorAll('a[href^="https://wa.me/"]').forEach(function (a) {
        var href = a.getAttribute("href") || "";
        var m = href.match(/^https:\/\/wa\.me\/([0-9X]+)(?:\?text=(.*))?$/i);
        if (!m) return;
        var isFloat = a.classList.contains("wa-float");
        var num = (isFloat ? waFloatNum : waNum) || m[1];
        var msgUse = isFloat ? waFloatMsg : waMsg;
        var txt = msgUse ? encodeURIComponent(msgUse) : (m[2] || "");
        a.setAttribute("href", "https://wa.me/" + num + (txt ? ("?text=" + txt) : ""));
      });
      if (waNum || waFloatNum) {
        document.querySelectorAll("[data-scope][data-wa]").forEach(function (f) {
          f.setAttribute("data-wa", waNum || waFloatNum);
        });
      }
    }
    // 2b. SEO Global & AI Search Discovery (meta keywords, site verification, title/desc beranda, JSON-LD)
    function upsertMeta(attrName, attrVal, content) {
      if (!content) return;
      var m = document.head.querySelector('meta[' + attrName + '="' + attrVal + '"]');
      if (!m) {
        m = document.createElement("meta");
        m.setAttribute(attrName, attrVal);
        document.head.appendChild(m);
      }
      m.setAttribute("content", content);
    }
    var kw = LANG === "en" ? (G.seo_keywords_en || G.seo_keywords_id) : (G.seo_keywords_id || G.seo_keywords_en);
    if (kw) upsertMeta("name", "keywords", kw);
    if (G.seo_google_verify) upsertMeta("name", "google-site-verification", G.seo_google_verify);
    if (G.seo_bing_verify) upsertMeta("name", "msvalidate.01", G.seo_bing_verify);
    var pNorm = (location.pathname || "/").replace(/index\.html$/i, "");
    var isHomePage = pNorm === "/" || pNorm === "/en/" || pNorm === "/en";
    if (isHomePage) {
      var sTitle = LANG === "en" ? G.seo_site_title_en : G.seo_site_title_id;
      var sDesc = LANG === "en" ? G.seo_site_desc_en : G.seo_site_desc_id;
      if (sTitle) {
        document.title = sTitle;
        upsertMeta("property", "og:title", sTitle);
        upsertMeta("name", "twitter:title", sTitle);
      }
      if (sDesc) {
        upsertMeta("name", "description", sDesc);
        upsertMeta("property", "og:description", sDesc);
        upsertMeta("name", "twitter:description", sDesc);
      }
    }
    // Sinkronkan JSON-LD Organization/ArchitectureFirm dengan data kontak, sosmed, dan SEO CMS
    try {
      var ldScripts = document.querySelectorAll('script[type="application/ld+json"]');
      ldScripts.forEach(function (sc) {
        var obj = JSON.parse(sc.textContent || "null");
        if (!obj || typeof obj !== "object") return;
        var types = Array.isArray(obj["@type"]) ? obj["@type"] : [obj["@type"]];
        if (types.indexOf("ArchitectureFirm") < 0 && types.indexOf("GeneralContractor") < 0 && types.indexOf("Organization") < 0) return;
        if (G.email) obj.email = G.email;
        if (G.phone) obj.telephone = G.phone;
        var aiDesc = LANG === "en" ? (G.seo_ai_summary_en || G.seo_site_desc_en) : (G.seo_ai_summary_id || G.seo_site_desc_id);
        if (aiDesc) obj.description = aiDesc;
        if (G.seo_service_area) {
          var areas = G.seo_service_area.split(/[,;]+/).map(function (x) { return x.trim(); }).filter(Boolean);
          if (areas.length) obj.areaServed = areas.map(function (n) { return { "@type": "City", name: n }; });
        }
        var same = [G.social_instagram, G.social_linkedin, G.social_maps].map(safeHref).filter(function (u) { return /^https?:/i.test(u); });
        if (same.length) obj.sameAs = same;
        sc.textContent = JSON.stringify(obj);
      });
    } catch (e) {}
    var addr = LANG === "en" ? (G.address_en || G.address_id) : G.address_id;
    if (addr) {
      document.querySelectorAll('[data-cms-global="address"]').forEach(function (el) {
        el.textContent = addr;
      });
    }
    var hours = LANG === "en" ? (G.hours_en || G.hours_id) : G.hours_id;
    if (hours) {
      document.querySelectorAll('[data-cms-global="hours"]').forEach(function (el) {
        el.textContent = hours;
      });
    }
    var tagline = LANG === "en" ? (G.tagline_en || G.tagline_id) : G.tagline_id;
    if (tagline) {
      document.querySelectorAll('[data-cms-global="tagline"]').forEach(function (el) {
        el.textContent = tagline;
      });
    }
    var rights = LANG === "en" ? (G.rights_en || G.rights_id) : G.rights_id;
    if (rights) {
      document.querySelectorAll('[data-cms-global="rights"]').forEach(function (el) {
        el.textContent = rights;
      });
    }
    ["instagram", "linkedin", "maps"].forEach(function (soc) {
      var url = safeHref(G["social_" + soc]);
      if (!url) return;
      document.querySelectorAll('[data-cms-global="social_' + soc + '"]').forEach(function (a) {
        a.setAttribute("href", url);
        if (/^https?:/i.test(url)) {
          a.setAttribute("target", "_blank");
          a.setAttribute("rel", "noopener noreferrer");
        }
      });
    });

    // 3. Gambar [data-cms-img="..."]
    document.querySelectorAll("[data-cms-img]").forEach(function (wrap) {
      var key = wrap.getAttribute("data-cms-img");
      var entry = IMGS[key];
      if (!entry || !entry.url) return;
      var imgEl = wrap.tagName === "IMG" ? wrap : wrap.querySelector("img");
      if (!imgEl) return;
      var resolved = resolveImgUrl(entry.url);
      if (!resolved) return;
      imgEl.setAttribute("src", resolved);
      if (entry.srcset) {
        imgEl.setAttribute("srcset", resolveSrcset(entry.srcset));
      } else {
        imgEl.removeAttribute("srcset");
      }
      var alt = LANG === "en" ? (entry.altEn || entry.altId) : (entry.altId || entry.altEn);
      if (alt) imgEl.setAttribute("alt", alt);
      imgEl.classList.add("cms-photo");
      wrap.classList.add("has-cms-photo");
    });

    // 4. Daftar bullet [data-cms-list="..."]
    document.querySelectorAll("[data-cms-list]").forEach(function (listEl) {
      var key = listEl.getAttribute("data-cms-list");
      var arr = L[key];
      if (!Array.isArray(arr) || !arr.length) return;
      listEl.textContent = "";
      arr.forEach(function (item) {
        if (typeof item !== "string" || !item.trim()) return;
        var li = document.createElement("li");
        li.textContent = item.trim();
        listEl.appendChild(li);
      });
    });

    // 5. FAQ [data-cms-faq="..."]
    document.querySelectorAll("[data-cms-faq]").forEach(function (faqEl) {
      var key = faqEl.getAttribute("data-cms-faq");
      var arr = L[key];
      if (!Array.isArray(arr) || !arr.length) return;
      faqEl.textContent = "";
      arr.forEach(function (item) {
        if (!item || !item.q || !item.a) return;
        var det = document.createElement("details");
        var sum = document.createElement("summary");
        sum.textContent = item.q;
        var p = document.createElement("p");
        p.textContent = item.a;
        det.appendChild(sum);
        det.appendChild(p);
        faqEl.appendChild(det);
      });
    });

    // 6. Ledger 4-kolom [data-cms-ledger="..."]
    document.querySelectorAll("[data-cms-ledger]").forEach(function (gridEl) {
      var key = gridEl.getAttribute("data-cms-ledger");
      var arr = L[key];
      if (!Array.isArray(arr) || !arr.length) return;
      var items = gridEl.querySelectorAll(".ledger__item");
      arr.forEach(function (entry, idx) {
        var item = items[idx];
        if (!item || !entry) return;
        var ticker = item.querySelector("[data-ticker]");
        if (ticker && entry.val) {
          var suf = typeof entry.suf === "string" ? entry.suf : (ticker.getAttribute("data-suffix") || "");
          ticker.setAttribute("data-ticker", entry.val);
          ticker.setAttribute("data-suffix", suf);
          ticker.textContent = entry.val + suf;
        }
        var lbl = item.querySelector(".ledger__label");
        if (lbl && entry.label) lbl.textContent = entry.label;
        var desc = item.querySelector(".ledger__desc");
        if (desc && entry.desc) desc.textContent = entry.desc;
      });
    });

    // 7. 5 Langkah Interaktif di Beranda [data-cms-steps="home.steps"]
    document.querySelectorAll("[data-cms-steps]").forEach(function (stepsWrap) {
      var key = stepsWrap.getAttribute("data-cms-steps");
      var arr = L[key];
      if (!Array.isArray(arr) || !arr.length) return;
      var items = stepsWrap.querySelectorAll("[data-step-item]");
      arr.forEach(function (entry, idx) {
        var li = items[idx];
        if (!li || !entry) return;
        if (entry.title) {
          li.setAttribute("data-step-title", entry.title);
          var h3 = li.querySelector("h3");
          if (h3) h3.textContent = entry.title;
        }
        if (entry.desc) {
          var p = li.querySelector("p");
          if (p) p.textContent = entry.desc;
        }
        if (entry.dur) {
          li.setAttribute("data-step-dur", entry.dur);
          var durEl = li.querySelector(".arch-step__dur");
          if (durEl) durEl.textContent = entry.dur;
        }
        if (entry.out) {
          li.setAttribute("data-step-out", entry.out);
        }
      });
      // Sinkronkan kotak detail untuk langkah aktif pertama
      var active = stepsWrap.querySelector("[data-step-item].is-active") || items[0];
      if (active) {
        var dno = stepsWrap.querySelector("[data-step-dno]");
        var dout = stepsWrap.querySelector("[data-step-dout]");
        var ddur = stepsWrap.querySelector("[data-step-ddur]");
        if (dno) dno.textContent = (active.getAttribute("data-step-no") || "01") + " · " + (active.getAttribute("data-step-title") || "");
        if (dout) dout.textContent = active.getAttribute("data-step-out") || "";
        if (ddur) ddur.textContent = active.getAttribute("data-step-dur") || "";
      }
    });

    // 8. Roadmap 7 Tahap di Halaman Proses [data-cms-roadmap="process.roadmap"]
    document.querySelectorAll("[data-cms-roadmap]").forEach(function (olEl) {
      var key = olEl.getAttribute("data-cms-roadmap");
      var arr = L[key];
      if (!Array.isArray(arr) || !arr.length) return;
      var lis = olEl.querySelectorAll(":scope > li");
      arr.forEach(function (entry, idx) {
        var li = lis[idx];
        if (!li || !entry) return;
        var h3 = li.querySelector("h3");
        if (h3 && entry.title) h3.textContent = entry.title;
        var ps = li.querySelectorAll("details p");
        if (ps[0] && entry.out) {
          var lbl0 = ps[0].querySelector(".label");
          ps[0].textContent = "";
          if (lbl0) ps[0].appendChild(lbl0);
          ps[0].appendChild(document.createTextNode(entry.out));
        }
        if (ps[1] && entry.dur) {
          var lbl1 = ps[1].querySelector(".label");
          ps[1].textContent = "";
          if (lbl1) ps[1].appendChild(lbl1);
          ps[1].appendChild(document.createTextNode(entry.dur));
        }
      });
    });
  }

  function markReady() {
    document.documentElement.classList.add("cms-ready");
  }

  function refreshFromServer() {
    if (location.protocol === "file:" || !window.fetch) { markReady(); return; }
    var delays = [0, 500, 1500];
    var attempt = function (idx) {
      var apiUrl = SITE_ROOT + "portal/api/public-data.php?kind=site_content&_=" + Date.now();
      fetch(apiUrl, { cache: "no-store", headers: { "Accept": "application/json" } })
        .then(function (r) {
          if (!r.ok) throw new Error("http " + r.status);
          return r.json();
        })
        .then(function (j) {
          if (!j || !j.ok || !j.data || typeof j.data !== "object") throw new Error("bad");
          writeScCache(j.data);
          var prevSig = "", nextSig = "";
          try {
            prevSig = JSON.stringify(data || {});
            nextSig = JSON.stringify(j.data || {});
          } catch (e) {}
          if (nextSig !== prevSig) {
            window.DA_SITE_CONTENT = j.data;
            setData(j.data);
            applyAll();
          }
          markReady();
        })
        .catch(function () {
          if (idx + 1 < delays.length) {
            setTimeout(function () { attempt(idx + 1); }, delays[idx + 1]);
          } else {
            markReady();
          }
        });
    };
    attempt(0);
  }

  function boot() {
    applyAll();
    refreshFromServer();
  }

  window.DASiteContent = {
    setLang: function (nextLang) {
      LANG = String(nextLang || "id").slice(0, 2).toLowerCase() === "en" ? "en" : "id";
      setData(data);
      applyAll();
    }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
