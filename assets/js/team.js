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

  function buildItem(m, root) {
    var src = safeImg(m.photo) ? m.photo : (root + "assets/img/placeholder/1x1.svg");
    var role = LANG === "en" && m.roleEn ? m.roleEn : (m.role || "");
    var bio = LANG === "en" && m.bioEn ? m.bioEn : (m.bio || "");
    var resume = LANG === "en" && m.resumeEn ? m.resumeEn : (m.resume || bio || "");
    var facts = [];
    if (m.education) facts.push([T.edu, m.education]);
    if (m.experience) facts.push([T.exp, m.experience]);
    if (m.specialties) facts.push([T.spec, m.specialties]);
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
      var art = h("article", "team-card");
      var btn = h("button", "team-card__btn");
      btn.type = "button";
      var im = document.createElement("img");
      im.src = lbList[idx].src;
      im.width = 600; im.height = 600;
      im.alt = m.name || T.ph;
      im.loading = "lazy"; im.decoding = "async";
      btn.appendChild(im);
      btn.appendChild(h("h3", "", m.name || ""));
      if (lbList[idx].meta) btn.appendChild(h("p", "role", lbList[idx].meta));
      var bio = LANG === "en" && m.bioEn ? m.bioEn : (m.bio || "");
      if (bio) btn.appendChild(h("p", "team-card__bio", bio));
      btn.appendChild(h("span", "team-card__more", T.more));
      btn.addEventListener("click", function () {
        if (window.DALightbox) window.DALightbox.open(lbList, idx);
      });
      art.appendChild(btn);
      box.appendChild(art);
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
