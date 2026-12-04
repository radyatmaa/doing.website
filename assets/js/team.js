/* doing architecture — perender Tim Studio (rasio 1:1) + pop-up quick resume.
   Sumber data: window.DA_TEAM (assets/data/team.js) + localStorage "da_team" (localStorage menang).
   Dikelola oleh CEO & Head dari Portal D10 › Tim Studio. */
(function () {
  "use strict";
  var KEY = "da_team";
  var LANG = (document.documentElement.getAttribute("lang") || "id").slice(0, 2) === "en" ? "en" : "id";
  var T = LANG === "en"
    ? { more: "Quick resume →", edu: "Education", exp: "Experience", spec: "Specialties", empty: "Team profiles will appear here.", ph: "Team member portrait" }
    : { more: "Ringkasan profil →", edu: "Pendidikan", exp: "Pengalaman", spec: "Keahlian", empty: "Profil tim akan tampil di sini.", ph: "Potret anggota tim" };

  function readLocal() {
    try { var a = JSON.parse(window.localStorage.getItem(KEY) || "[]"); return Array.isArray(a) ? a : []; }
    catch (e) { return []; }
  }
  function safeImg(u) {
    u = typeof u === "string" ? u : "";
    return /^https?:\/\/[^\s"'<>]+$/i.test(u) || /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+\/=]+$/.test(u) || /^\/(?!\/)[^\s"'<>]*$/.test(u);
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

  function buildItem(m, root) {
    var has = safeImg(m.photo);
    var src = has ? m.photo : (root + "assets/img/placeholder/1x1.svg");
    var role = LANG === "en" && m.roleEn ? m.roleEn : (m.role || "");
    var bio = LANG === "en" && m.bioEn ? m.bioEn : (m.bio || "");
    var resume = LANG === "en" && m.resumeEn ? m.resumeEn : (m.resume || bio || "");
    var fe = LANG === "en" && m.factsEn && typeof m.factsEn === "object" ? m.factsEn : {};
    var edu = (LANG === "en" ? (fe.education || m.educationEn) : "") || m.education || "";
    var exp = (LANG === "en" ? (fe.experience || m.experienceEn) : "") || m.experience || "";
    var spec = (LANG === "en" ? (fe.specialties || m.specialtiesEn) : "") || m.specialties || "";
    var facts = [];
    if (edu) facts.push([T.edu, edu]);
    if (exp) facts.push([T.exp, exp]);
    if (spec) facts.push([T.spec, spec]);
    return {
      src: src,
      alt: m.name || T.ph,
      eyebrow: "doing architecture · Studio",
      title: m.name || "",
      meta: role,
      facts: facts,
      resume: resume,
      square: true
    };
  }

  function init() {
    var box = document.querySelector("[data-team-grid]");
    if (!box) return;
    var root = box.getAttribute("data-root") || "";
    var list = entries();
    if (!list.length) return;
    while (box.firstChild) box.removeChild(box.firstChild);

    var lbList = list.map(function (m) { return buildItem(m, root); });

    list.forEach(function (m, idx) {
      var card = h("div", "team-card");
      var im = document.createElement("img");
      im.src = lbList[idx].src;
      im.width = parseInt(m.width, 10) > 0 ? parseInt(m.width, 10) : 600;
      im.height = parseInt(m.height, 10) > 0 ? parseInt(m.height, 10) : 600;
      var ss = safeImg(m.photo) ? safeSrcset(m.srcset) : "";
      if (ss) {
        im.setAttribute("srcset", ss);
        if (typeof m.sizes === "string" && m.sizes.trim() && !/["'<>]/.test(m.sizes)) im.setAttribute("sizes", m.sizes.trim());
        else if (/\d+w(?:\s*,|\s*$)/i.test(ss)) im.setAttribute("sizes", "(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 280px");
      }
      im.alt = m.name || T.ph;
      im.loading = "lazy"; im.decoding = "async";
      card.appendChild(im);
      var heading = h("h3", "team-card__name");
      var btn = h("button", "team-card__trigger", m.name || "");
      btn.type = "button";
      btn.addEventListener("click", function () {
        if (window.DALightbox) window.DALightbox.open(lbList, idx);
      });
      heading.appendChild(btn);
      card.appendChild(heading);
      if (lbList[idx].meta) card.appendChild(h("p", "role", lbList[idx].meta));
      var bio = LANG === "en" && m.bioEn ? m.bioEn : (m.bio || "");
      if (bio) card.appendChild(h("p", "team-card__bio", bio));
      card.appendChild(h("span", "team-card__more", T.more));
      box.appendChild(card);
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
