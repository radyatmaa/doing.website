/* =========================================================
   do/ing architecture — JS portal internal
   Autentikasi server-side (api/auth.php + api/captcha.php),
   CSRF token, idle timeout 30 menit, sesi maks. 8 jam,
   toggle sandi terlihat, dan kontrol akses berbasis peran (D0–D11).
   ========================================================= */
(function () {
  "use strict";

  /* ---------- 1. Data dasar & konfigurasi keamanan ---------- */
  var TIERS = ["CEO", "Head", "Team Leader", "Staff"];
  var DEFAULT_DIVISIONS = [
    "Desain", "Konstruksi", "Finance", "HR", "Administrasi",
    "Arsitektur", "Interior", "Struktur & MEP", "QS / Estimator",
    "Procurement / Logistik", "Project Management", "Marketing & BD",
    "Legal & Perizinan", "IT & Sistem"
  ];
  var DEFAULT_DIV_DECKS = {
    "Desain": ["D3", "D10"],
    "Konstruksi": ["D3", "D4", "D5", "D7", "D9"],
    "Finance": ["D5", "D6"],
    "HR": ["D7"],
    "Administrasi": ["D1", "D2", "D8"],
    "Arsitektur": ["D3", "D10"],
    "Interior": ["D3", "D10"],
    "Struktur & MEP": ["D3", "D4"],
    "QS / Estimator": ["D3", "D5", "D6"],
    "Procurement / Logistik": ["D4", "D5"],
    "Project Management": ["D1", "D2", "D3", "D4", "D5", "D8", "D9"],
    "Marketing & BD": ["D2", "D10"],
    "Legal & Perizinan": ["D1", "D3", "D8"],
    "IT & Sistem": ["D10"]
  };
  var DEFAULT_JOB_ROLES = [
    "Principal Architect", "Director / CEO", "Head of Division",
    "Project Manager", "Site Manager", "Senior Architect", "Architect",
    "Junior Architect", "Interior Designer", "3D Visualizer", "BIM Modeler",
    "CAD Drafter", "Structural Engineer", "MEP Engineer", "QS / Estimator",
    "Site Engineer", "Pelaksana Lapangan", "Quality Control (QC)",
    "HSE / K3 Officer", "Procurement / Purchasing", "Logistik Proyek",
    "Finance & Accounting", "HR & GA", "Admin Proyek",
    "Marketing & Business Development", "Legal & Perizinan"
  ];
  var DIVISIONS = DEFAULT_DIVISIONS.slice();
  function PROJ() { return window.DAStore ? DAStore.projects.list() : []; }
  var DECKS = ["D0", "D1", "D2", "D3", "D4", "D5", "D6", "D7", "D8", "D9", "D10", "D11"];
  var DIV_DECKS = Object.assign({}, DEFAULT_DIV_DECKS);

  var IDLE_MS = 30 * 60 * 1000;          // 30 menit tidak aktif → keluar otomatis
  var MAX_SESSION_MS = 8 * 60 * 60 * 1000; // 8 jam masa berlaku maksimal sesi

  var EYE_SHOW = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z"/><circle cx="12" cy="12" r="3"/></svg>';
  var EYE_HIDE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';

  /* ---------- 2. Penyimpanan lokal mirror & CSRF ---------- */
  var K = { users: "da_users", session: "da_session", project: "da_project", audit: "da_audit", org: "da_org_options" };
  var storageOk = true;
  function load(key, fallback) {
    try {
      var raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { storageOk = false; return fallback; }
  }
  function save(key, value) {
    try { window.localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch (e) { storageOk = false; return false; }
  }
  function remove(key) { try { window.localStorage.removeItem(key); } catch (e) { storageOk = false; } }
  function getCsrf() { try { return sessionStorage.getItem("da_csrf") || ""; } catch (e) { return ""; } }
  function setCsrf(t) { try { if (t) sessionStorage.setItem("da_csrf", t); else sessionStorage.removeItem("da_csrf"); } catch (e) {} }
  function sameUser(a, b) {
    return !!a && !!b && String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
  }
  function base() {
    if (window.DAStore && DAStore.base) return DAStore.base();
    return (document.body && document.body.getAttribute("data-base")) || "./";
  }
  function apiUrl(ep) {
    if (window.DAStore && DAStore.apiUrl) return DAStore.apiUrl(ep);
    return base() + "api/" + String(ep || "").replace(/^\/+/, "");
  }

  /* ---------- 2b. Opsi Organisasi Dinamis (Divisi, Pemetaan Dek, Role Pekerjaan) ---------- */
  var orgState = (function () {
    var cached = load(K.org, null);
    return {
      divisions: (cached && Array.isArray(cached.divisions) && cached.divisions.length) ? cached.divisions.slice() : DEFAULT_DIVISIONS.slice(),
      divisionDecks: (cached && cached.divisionDecks && typeof cached.divisionDecks === "object") ? Object.assign({}, DEFAULT_DIV_DECKS, cached.divisionDecks) : Object.assign({}, DEFAULT_DIV_DECKS),
      jobRoles: (cached && Array.isArray(cached.jobRoles) && cached.jobRoles.length) ? cached.jobRoles.slice() : DEFAULT_JOB_ROLES.slice()
    };
  })();
  function applyOrgOptions(opt) {
    if (!opt || typeof opt !== "object") return;
    if (Array.isArray(opt.divisions) && opt.divisions.length) {
      orgState.divisions = opt.divisions.slice();
      DIVISIONS.length = 0;
      Array.prototype.push.apply(DIVISIONS, orgState.divisions);
    }
    if (opt.divisionDecks && typeof opt.divisionDecks === "object") {
      orgState.divisionDecks = Object.assign({}, DEFAULT_DIV_DECKS, opt.divisionDecks);
      Object.keys(orgState.divisionDecks).forEach(function (k) { DIV_DECKS[k] = orgState.divisionDecks[k]; });
    }
    if (Array.isArray(opt.jobRoles) && opt.jobRoles.length) {
      orgState.jobRoles = opt.jobRoles.slice();
    }
    save(K.org, orgState);
    try { document.dispatchEvent(new CustomEvent("da:org-options-updated", { detail: orgState })); } catch (e) {}
  }
  function getDivisions() { return orgState.divisions.slice(); }
  function getDivisionDecks() { return Object.assign({}, orgState.divisionDecks); }
  function getJobRoles() { return orgState.jobRoles.slice(); }
  function userDivisions(u) {
    if (!u) return [];
    var out = [], seen = {};
    var add = function (d) {
      var s = String(d || "").trim();
      if (s && !seen[s.toLowerCase()]) { seen[s.toLowerCase()] = true; out.push(s); }
    };
    if (Array.isArray(u.divisions)) u.divisions.forEach(add);
    if (u.division) add(u.division);
    return out;
  }

  function cropSquareDataUrl(file, maxDim) {
    maxDim = maxDim || 480;
    return new Promise(function (resolve, reject) {
      if (!file || !/^image\/(jpeg|png|webp)$/i.test(file.type || "")) {
        reject(new Error("Pilih file gambar JPG, PNG, atau WebP."));
        return;
      }
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error("Gagal membaca file foto.")); };
      reader.onload = function () {
        var img = new Image();
        img.onerror = function () { reject(new Error("File foto tidak dapat dibuka.")); };
        img.onload = function () {
          var side = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
          var sx = Math.floor(((img.naturalWidth || img.width) - side) / 2);
          var sy = Math.floor(((img.naturalHeight || img.height) - side) / 2);
          var out = Math.min(maxDim, side);
          var cv = document.createElement("canvas");
          cv.width = out; cv.height = out;
          var ctx = cv.getContext("2d");
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, out, out);
          ctx.drawImage(img, sx, sy, side, side, 0, 0, out, out);
          try {
            var dataUrl = cv.toDataURL("image/jpeg", 0.84);
            resolve(dataUrl);
          } catch (err) {
            reject(err);
          }
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function sanitizeUser(u) {
    if (!u || typeof u !== "object") return null;
    var divs = userDivisions(u);
    var c = {
      username: String(u.username || ""),
      name: String(u.name || u.username || ""),
      tier: String(u.tier || "Staff"),
      division: divs[0] || String(u.division || ""),
      divisions: divs,
      projects: Array.isArray(u.projects) ? u.projects.slice() : [],
      mustChangePass: !!u.mustChangePass,
      totpEnabled: !!u.totpEnabled,
      divisionMissing: !!u.divisionMissing,
      active: u.active !== undefined ? !!u.active : (u.status || "active") === "active",
      status: u.status || (u.active === false ? "inactive" : "active"),
      showOnStudio: typeof u.showOnStudio === "boolean" ? u.showOnStudio : undefined,
      studioRole: String(u.studioRole || ""),
      studioBio: String(u.studioBio || ""),
      studioPhoto: String(u.studioPhoto || ""),
      phone: String(u.phone || ""),
      email: String(u.email || ""),
      address: String(u.address || ""),
      joinDate: String(u.joinDate || ""),
      empStatus: String(u.empStatus || ""),
      needsProfilePhoto: typeof u.needsProfilePhoto === "boolean" ? u.needsProfilePhoto : !String(u.studioPhoto || "").trim(),
      createdBy: String(u.createdBy || ""),
      createdAt: String(u.createdAt || "")
    };
    return c;
  }

  function getUsers() {
    var list = load(K.users, []);
    if (!Array.isArray(list)) return [];
    return list.map(sanitizeUser).filter(Boolean);
  }
  function setUsers(users) {
    var clean = (Array.isArray(users) ? users : []).map(sanitizeUser).filter(Boolean);
    save(K.users, clean);
    var curSess = getSession();
    if (curSess && curSess.username) {
      var me = clean.filter(function (u) { return sameUser(u.username, curSess.username); })[0];
      if (me && (me.studioPhoto !== curSess.studioPhoto || me.name !== curSess.name)) {
        curSess.studioPhoto = me.studioPhoto || "";
        curSess.name = me.name || curSess.name;
        curSess.needsProfilePhoto = !curSess.studioPhoto;
        save(K.session, curSess);
        if (window.DAStore && DAStore.emit) DAStore.emit("session", curSess);
      }
    }
    if (window.DAStore && DAStore.emit) DAStore.emit("users", clean);
  }

  function isSessionValid(s) {
    if (!s || typeof s !== "object" || s.demo || !s.username) return false;
    var now = Date.now();
    if (s.exp && now > s.exp) return false;
    if (s.lastActive && (now - s.lastActive) > IDLE_MS) return false;
    return true;
  }
  function getSession() {
    var s = load(K.session, null);
    if (!storageOk || !isSessionValid(s)) return null;
    return s;
  }
  function setSession(user, csrfToken) {
    if (!user || !user.username) { clearSession(); return null; }
    var now = Date.now();
    var prev = load(K.session, null) || {};
    var samePrev = sameUser(prev.username, user.username);
    var projects = Array.isArray(user.projects) ? user.projects.slice() : (samePrev && Array.isArray(prev.projects) ? prev.projects.slice() : []);
    var divs = userDivisions(user);
    if (!divs.length && samePrev && Array.isArray(prev.divisions)) divs = prev.divisions.slice();
    var photo = String(user.studioPhoto !== undefined ? user.studioPhoto : (samePrev ? (prev.studioPhoto || "") : ""));
    var rec = {
      username: String(user.username),
      name: String(user.name || user.username),
      tier: String(user.tier || "Staff"),
      roleLevel: typeof user.roleLevel === "number" ? user.roleLevel : (samePrev && typeof prev.roleLevel === "number" ? prev.roleLevel : undefined),
      roleIsSystem: typeof user.roleIsSystem === "boolean" ? user.roleIsSystem : (samePrev && typeof prev.roleIsSystem === "boolean" ? prev.roleIsSystem : true),
      roleAuthorities: Array.isArray(user.roleAuthorities) ? user.roleAuthorities.slice() : (samePrev && Array.isArray(prev.roleAuthorities) ? prev.roleAuthorities.slice() : []),
      division: divs[0] || String(user.division || ""),
      divisions: divs,
      projects: projects,
      mustChangePass: !!user.mustChangePass,
      need2faSetup: !!user.need2faSetup,
      totpEnabled: !!user.totpEnabled,
      twofaRequired: !!user.twofaRequired,
      showOnStudio: typeof user.showOnStudio === "boolean" ? user.showOnStudio : undefined,
      studioRole: String(user.studioRole !== undefined ? user.studioRole : (samePrev ? (prev.studioRole || "") : "")),
      studioBio: String(user.studioBio !== undefined ? user.studioBio : (samePrev ? (prev.studioBio || "") : "")),
      studioPhoto: photo,
      phone: String(user.phone !== undefined ? user.phone : (samePrev ? (prev.phone || "") : "")),
      email: String(user.email !== undefined ? user.email : (samePrev ? (prev.email || "") : "")),
      address: String(user.address !== undefined ? user.address : (samePrev ? (prev.address || "") : "")),
      joinDate: String(user.joinDate !== undefined ? user.joinDate : (samePrev ? (prev.joinDate || "") : "")),
      empStatus: String(user.empStatus !== undefined ? user.empStatus : (samePrev ? (prev.empStatus || "") : "")),
      needsProfilePhoto: typeof user.needsProfilePhoto === "boolean" ? user.needsProfilePhoto : !photo.trim(),
      navOrder: (user.navOrder && typeof user.navOrder === "object") ? user.navOrder : (samePrev && prev.navOrder ? prev.navOrder : {}),
      issuedAt: user.issuedAt || (samePrev && prev.issuedAt ? prev.issuedAt : now),
      lastActive: user.lastActive || now,
      exp: user.exp || (samePrev && prev.exp ? prev.exp : (now + MAX_SESSION_MS))
    };
    save(K.session, rec);
    var tok = csrfToken || user.csrf;
    if (tok) setCsrf(tok);
    if (window.DAStore && DAStore.emit) DAStore.emit("session", rec);
    return rec;
  }
  function clearSession() {
    remove(K.session);
    setCsrf("");
  }

  function audit(actor, action, detail) {
    var log = load(K.audit, []);
    if (!Array.isArray(log)) log = [];
    log.unshift({ t: new Date().toISOString(), actor: actor, action: action, detail: detail || "" });
    save(K.audit, log.slice(0, 300));
  }

  /* ---------- 3. Aturan peran ---------- */
  var DECK_AUTH_MAP = {
    D1: ["proj_view"],
    D2: ["crm_leads"],
    D3: ["design_rab"],
    D4: ["field_ops"],
    D5: ["procurement"],
    D6: ["finance_cash", "finance_ledger"],
    D7: ["payroll_view", "field_ops"],
    D8: ["handover_docs"],
    D9: ["handover_docs", "field_ops"],
    D10: ["cms_portfolio", "cms_web", "ai_config"],
    D11: ["user_manage", "brand_config", "security_backup"]
  };
  function rank(tier, u) {
    var i = TIERS.indexOf(tier);
    if (i >= 0) return i;
    if (u && typeof u.roleLevel === "number" && u.roleLevel > 0) return Math.max(0, 5 - u.roleLevel);
    return 99;
  }
  function isCeoUser(u) { return !!u && (u.tier === "CEO" || (typeof u.roleLevel === "number" && u.roleLevel >= 5)); }
  function isHeadUser(u) { return !!u && (u.tier === "Head" || (typeof u.roleLevel === "number" && u.roleLevel === 4)); }
  function allowedDecks(s) {
    if (!s) return [];
    if (isCeoUser(s)) return DECKS.slice();
    if (s.roleIsSystem === false && Array.isArray(s.roleAuthorities)) {
      var auths = s.roleAuthorities;
      return DECKS.filter(function (d) {
        if (d === "D0") return true;
        var need = DECK_AUTH_MAP[d] || [];
        return need.some(function (k) { return auths.indexOf(k) >= 0; });
      });
    }
    var divs = userDivisions(s);
    if (!divs.length) return ["D0"];
    var map = orgState.divisionDecks || DIV_DECKS;
    var list = ["D0", "D10"];
    divs.forEach(function (dv) {
      var own = map[dv];
      if (!own) {
        Object.keys(map).forEach(function (k) { if (k.toLowerCase() === dv.toLowerCase()) own = map[k]; });
      }
      (own || []).forEach(function (dk) { if (list.indexOf(dk) < 0) list.push(dk); });
    });
    if (isHeadUser(s) && list.indexOf("D11") < 0) list.push("D11");
    return DECKS.filter(function (d) { return list.indexOf(d) >= 0; });
  }
  function creatableTiers(s) {
    if (!s) return [];
    if (isCeoUser(s)) return ["CEO", "Head", "Team Leader", "Staff"];
    if (isHeadUser(s)) return ["Team Leader", "Staff"];
    return [];
  }
  function canManage(s, target) {
    if (!s || !target || sameUser(target.username, s.username)) return false;
    if (isCeoUser(s)) return true;
    if (isHeadUser(s)) {
      if (rank(target.tier, target) <= rank(s.tier, s)) return false;
      var sDivs = userDivisions(s), tDivs = userDivisions(target);
      if (!sDivs.length || !tDivs.length) return false;
      return sDivs.some(function (sd) {
        return tDivs.some(function (td) { return sd.toLowerCase() === td.toLowerCase(); });
      });
    }
    return false;
  }
  function statusOf(u) { return u.status || (u.active ? "active" : "inactive"); }
  function activeCEOs(users) { return users.filter(function (u) { return isCeoUser(u) && statusOf(u) === "active"; }).length; }
  function roleLabel(s) {
    var divs = userDivisions(s);
    if (!divs.length) return s.tier || "";
    return s.tier + " · " + (divs.length > 2 ? divs.slice(0, 2).join(", ") + " +" + (divs.length - 2) : divs.join(", "));
  }

  /* ---------- 4. Util & Toggle Sandi Terlihat ---------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(str) { return String(str == null ? "" : str).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function today() { return new Date().toISOString().slice(0, 10); }

  function bindPasswordToggles(root) {
    $all("[data-pw-toggle]", root).forEach(function (btn) {
      if (btn._pwBound) return;
      btn._pwBound = true;
      btn.addEventListener("click", function () {
        var id = btn.getAttribute("data-pw-toggle");
        var escId = window.CSS && CSS.escape ? CSS.escape(id) : id.replace(/([^\w-])/g, "\\$1");
        var input = (root && root.querySelector("#" + escId)) || document.getElementById(id);
        if (!input) return;
        var showing = input.type === "text";
        input.type = showing ? "password" : "text";
        btn.setAttribute("aria-pressed", showing ? "false" : "true");
        btn.setAttribute("aria-label", showing ? "Tampilkan kata sandi" : "Sembunyikan kata sandi");
        btn.innerHTML = showing ? EYE_SHOW : EYE_HIDE;
        input.focus();
      });
    });
  }

  /* ---------- 5. Komunikasi Server Auth (api/auth.php) ---------- */
  function callServerAuth(payload) {
    if (!window.fetch) return Promise.resolve({ serverAvailable: false, status: 0, data: null });
    var hdrs = { "Content-Type": "application/json", "Accept": "application/json" };
    if (payload && payload.csrf) hdrs["X-CSRF-Token"] = payload.csrf;
    return fetch(apiUrl("auth.php"), {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: hdrs,
      body: JSON.stringify(payload)
    }).then(function (res) {
      var ct = res.headers.get("content-type") || "";
      if (ct.indexOf("application/json") < 0) return { serverAvailable: false, status: res.status, data: null };
      return res.json().then(function (data) {
        if (data && data.orgOptions) applyOrgOptions(data.orgOptions);
        return { serverAvailable: true, status: res.status, data: data };
      });
    }).catch(function () { return { serverAvailable: false, status: 0, data: null }; });
  }

  function verifyServerSession() {
    var p = (window.DAStore && DAStore.checkAuth) ? DAStore.checkAuth() : (
      !window.fetch ? Promise.resolve({ serverAvailable: false, status: 0, data: null }) :
      fetch(apiUrl("auth.php?_=" + Date.now()), {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        headers: { Accept: "application/json" }
      }).then(function (res) {
        var ct = res.headers.get("content-type") || "";
        if (ct.indexOf("application/json") < 0) return { serverAvailable: false, status: res.status, data: null };
        return res.json().then(function (data) { return { serverAvailable: true, status: res.status, data: data }; });
      }).catch(function () { return { serverAvailable: false, status: 0, data: null }; })
    );
    return p.then(function (srv) {
      if (srv && srv.data && srv.data.orgOptions) applyOrgOptions(srv.data.orgOptions);
      return srv;
    });
  }

  async function addOrgOption(kind, name, decks) {
    var r = await callServerAuth({ action: "save_org_options", csrf: getCsrf(), kind: kind, name: name, decks: decks || undefined });
    if (!r || !r.serverAvailable || !r.data) return { ok: false, message: "Server tidak terjangkau." };
    return r.data;
  }

  async function updateSelfProfile(payload) {
    var r = await callServerAuth(Object.assign({ action: "update_self_profile", csrf: getCsrf() }, payload || {}));
    if (!r || !r.serverAvailable || !r.data) return { ok: false, message: "Server tidak terjangkau." };
    if (r.data.ok && r.data.user) {
      setSession(r.data.user);
    }
    return r.data;
  }

  function show(el, text, ok) {
    if (!el) return;
    el.hidden = false; el.textContent = text;
    el.className = "form-msg " + (ok ? "form-msg--ok" : "form-msg--bad");
  }
  function hideMsg(el) { if (el) { el.hidden = true; el.textContent = ""; } }

  /* ---------- 6. Halaman masuk (Server-Only + GD PNG CAPTCHA) ---------- */
  function initLogin() {
    bindPasswordToggles(document);
    var form = $("#login-form");
    var msg = $("#login-msg");
    var submitBtn = $("#login-submit");
    var capBox = $("#captcha-img");
    var capImg = $("#da-captcha-img");
    var capIn = $("#captcha-input");
    var capBtn = $("#captcha-refresh");

    if (!capImg && capBox) {
      if (capBox.tagName === "IMG") {
        capImg = capBox;
        capImg.id = "da-captcha-img";
      } else {
        capBox.textContent = "";
        capImg = document.createElement("img");
        capImg.id = "da-captcha-img";
        capImg.alt = "Kode verifikasi keamanan";
        capImg.width = 180;
        capImg.height = 48;
        capImg.hidden = true;
        var capPlaceholder = document.createElement("span");
        capPlaceholder.className = "muted small";
        capPlaceholder.id = "da-captcha-loading";
        capPlaceholder.textContent = "Memuat…";
        capBox.appendChild(capPlaceholder);
        capBox.appendChild(capImg);
      }
    }

    var capState = { token: "", exp: 0, loading: false };

    function setCapLoading(isLoading) {
      capState.loading = isLoading;
      if (capBtn) {
        capBtn.disabled = isLoading;
        capBtn.setAttribute("aria-busy", isLoading ? "true" : "false");
      }
      var ph = document.getElementById("da-captcha-loading");
      if (ph) ph.hidden = !isLoading;
      if (capImg && isLoading) capImg.hidden = true;
    }

    async function loadCaptcha() {
      if (capState.loading) return;
      if (capIn) capIn.value = "";
      capState.token = "";
      if (!window.fetch) {
        show(msg, "Browser tidak mendukung komunikasi server (fetch).", false);
        return;
      }
      setCapLoading(true);
      try {
        var res = await fetch(apiUrl("captcha.php") + "?t=" + Date.now(), {
          credentials: "same-origin",
          headers: { Accept: "application/json" }
        });
        var ct = res.headers.get("content-type") || "";
        if (!res.ok || ct.indexOf("application/json") < 0) {
          throw new Error("Server CAPTCHA tidak tersedia (HTTP " + res.status + ").");
        }
        var d = await res.json();
        var validImg = d && typeof d.image === "string" && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i.test(d.image);
        if (!d || !d.ok || !d.token || !validImg) {
          throw new Error((d && d.message) || "Format CAPTCHA server tidak valid.");
        }
        capState.token = String(d.token);
        capState.exp = Date.now() + 300000;
        if (capImg) {
          capImg.src = d.image;
          capImg.hidden = false;
        }
      } catch (err) {
        if (capImg) { capImg.removeAttribute("src"); capImg.hidden = true; }
        var ph = document.getElementById("da-captcha-loading");
        if (ph) { ph.textContent = "Gagal memuat CAPTCHA"; ph.hidden = false; }
        show(msg, "Server verifikasi tidak terjangkau. Pastikan layanan PHP aktif lalu tekan tombol muat ulang (↻).", false);
      } finally {
        setCapLoading(false);
        var ph2 = document.getElementById("da-captcha-loading");
        if (ph2 && capState.token) ph2.hidden = true;
      }
    }

    if (capBtn) capBtn.addEventListener("click", function () { hideMsg(msg); loadCaptcha(); });
    loadCaptcha();

    var q = new URLSearchParams(window.location.search);
    var reason = q.get("reason");
    if (reason === "timeout") show(msg, "Sesi Anda berakhir otomatis karena 30 menit tidak aktif. Silakan masuk kembali.", false);
    else if (reason === "expired") show(msg, "Sesi Anda telah berakhir. Silakan masuk kembali.", false);
    else if (reason === "revoked") show(msg, "Sesi Anda diakhiri karena perubahan keamanan akun (kata sandi, 2FA, atau peran). Silakan masuk kembali.", false);

    if (form) form.addEventListener("submit", async function (e) {
      e.preventDefault();
      if (form.website && form.website.value.trim()) { show(msg, "Permintaan ditolak.", false); return; }
      var uRaw = form.username.value.trim();
      var p = form.password.value;
      var capAns = capIn ? capIn.value.trim() : "";
      if (!uRaw || !p) { show(msg, "Nama pengguna dan kata sandi wajib diisi.", false); return; }
      if (!capState.token || Date.now() > capState.exp) {
        show(msg, "Kode verifikasi belum dimuat atau kedaluwarsa. Memuat ulang CAPTCHA…", false);
        loadCaptcha();
        return;
      }
      if (!capAns) { show(msg, "Isi jawaban verifikasi keamanan (CAPTCHA) terlebih dahulu.", false); if (capIn) capIn.focus(); return; }

      if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = "Memeriksa…"; }
      hideMsg(msg);
      try {
        var srv = await callServerAuth({
          action: "login",
          username: uRaw,
          password: p,
          captcha: capAns,
          captchaToken: capState.token,
          website: form.website ? form.website.value : ""
        });
        if (!srv || !srv.serverAvailable || !srv.data || typeof srv.data.ok !== "boolean") {
          show(msg, "Server autentikasi tidak terjangkau atau bermasalah. Tidak dapat masuk dalam mode offline.", false);
          return;
        }
        if (srv.status === 429) {
          show(msg, srv.data.message || "Terlalu banyak percobaan gagal. Coba lagi beberapa menit lagi.", false);
          loadCaptcha();
          return;
        }
        if (srv.data.need2fa) {
          form.password.value = "";
          start2fa(uRaw);
          return;
        }
        if (srv.status === 400 && srv.data.captchaError) {
          show(msg, srv.data.message || "Jawaban verifikasi (CAPTCHA) salah. Silakan coba lagi.", false);
          loadCaptcha();
          if (capIn) capIn.focus();
          return;
        }
        if (!srv.data.ok || !srv.data.user) {
          var errTxt = srv.data.message || "Nama pengguna atau kata sandi salah.";
          if (/menunggu|pending/i.test(errTxt)) {
            show(msg, "Akun Anda masih menunggu persetujuan CEO atau Head divisi sebelum dapat masuk.", false);
          } else if (srv.status === 403) {
            show(msg, errTxt, false);
          } else {
            show(msg, errTxt, false);
          }
          loadCaptcha();
          return;
        }
        var u = srv.data.user;
        var st = statusOf(u);
        if (st === "pending") { show(msg, "Akun ini masih menunggu persetujuan CEO atau Head divisi.", false); loadCaptcha(); return; }
        if (st === "rejected") { show(msg, "Pendaftaran akun ini ditolak oleh CEO atau Head divisi.", false); loadCaptcha(); return; }
        if (st !== "active") { show(msg, "Akun ini dinonaktifkan. Hubungi CEO atau Head divisi.", false); loadCaptcha(); return; }

        if (Array.isArray(srv.data.projects) && !Array.isArray(u.projects)) u.projects = srv.data.projects;
        setSession(u, srv.data.csrf || "");
        audit(u.username, "Masuk", "Login berhasil (server + CAPTCHA)");
        window.location.href = "dashboard/";
      } finally {
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = "Masuk"; }
      }
    });

    /* Tab Masuk ↔ Daftar Akun + Form Pendaftaran Mandiri */
    var regForm = $("#register-form");
    var regMsg = $("#reg-msg");
    var regSubmit = $("#reg-submit");
    var capField = $("#captcha-field");
    var regCapSlot = $("#reg-captcha-slot");
    var tabLogin = $("#tab-login");
    var tabReg = $("#tab-register");
    var authFootNote = $("#auth-foot-note");
    var hLogin = $("#h-login");
    var regChk = null;

    if (regForm && regForm.password && typeof attachPwChecklist === "function") {
      regChk = attachPwChecklist(regForm.password, {
        username: function () { return regForm.username ? regForm.username.value : ""; },
        usernameInput: regForm.username,
        confirm: regForm.password2
      });
    }

    function setAuthTab(mode) {
      var isReg = mode === "register";
      if (tabLogin) { tabLogin.classList.toggle("is-active", !isReg); tabLogin.setAttribute("aria-selected", !isReg ? "true" : "false"); }
      if (tabReg) { tabReg.classList.toggle("is-active", isReg); tabReg.setAttribute("aria-selected", isReg ? "true" : "false"); }
      if (form) form.hidden = isReg;
      if (regForm) regForm.hidden = !isReg;
      if ($("#login-2fa-form")) $("#login-2fa-form").hidden = true;
      if (hLogin) hLogin.textContent = isReg ? "Daftar akun baru" : "Masuk dengan akun";
      if (authFootNote) {
        authFootNote.innerHTML = isReg
          ? "Sudah punya akun aktif? Pilih tab <strong>Masuk</strong> di atas. Akun baru akan aktif setelah disetujui oleh CEO atau Head divisi."
          : "Belum punya akun? Pilih tab <strong>Daftar Akun</strong> di atas. Akun aktif setelah disetujui oleh CEO atau Head divisi.";
      }
      if (capField) {
        if (isReg && regCapSlot) {
          regCapSlot.appendChild(capField);
        } else if (!isReg && form && msg) {
          form.insertBefore(capField, msg);
        }
      }
      hideMsg(msg);
      hideMsg(regMsg);
      if (!capState.token || Date.now() > capState.exp) loadCaptcha();
    }

    if (tabLogin) tabLogin.addEventListener("click", function () { setAuthTab("login"); });
    if (tabReg) tabReg.addEventListener("click", function () { setAuthTab("register"); });

    var regPhotoData = "";
    function populateRegOptions() {
      if (!regForm) return;
      var divSel = regForm.querySelector("#reg-div");
      if (divSel) {
        var prevD = divSel.value;
        divSel.innerHTML = '<option value="">— Pilih divisi —</option>' + getDivisions().map(function (d) {
          return '<option value="' + esc(d) + '">' + esc(d) + "</option>";
        }).join("");
        if (prevD) divSel.value = prevD;
      }
      var roleSel = regForm.querySelector("#reg-role");
      if (roleSel && roleSel.tagName === "SELECT") {
        var prevR = roleSel.value;
        roleSel.innerHTML = '<option value="">— Pilih role pekerjaan —</option>' + getJobRoles().map(function (r) {
          return '<option value="' + esc(r) + '">' + esc(r) + "</option>";
        }).join("") + '<option value="__other__">Lainnya (tulis manual)…</option>';
        if (prevR) roleSel.value = prevR;
      }
    }
    populateRegOptions();
    document.addEventListener("da:org-options-updated", populateRegOptions);

    if (regForm) {
      var roleSelEl = regForm.querySelector("#reg-role");
      var roleOtherWrap = regForm.querySelector("#reg-role-other-wrap");
      var roleOtherIn = regForm.querySelector("#reg-role-other");
      if (roleSelEl && roleOtherWrap) {
        roleSelEl.addEventListener("change", function () {
          roleOtherWrap.hidden = roleSelEl.value !== "__other__";
          if (!roleOtherWrap.hidden && roleOtherIn) roleOtherIn.focus();
        });
      }
      var regPhotoBtn = regForm.querySelector("#reg-photo-btn");
      var regPhotoClr = regForm.querySelector("#reg-photo-clear");
      var regPhotoFile = regForm.querySelector("#reg-photo-file");
      var regPhotoPrev = regForm.querySelector("#reg-photo-prev");
      var paintRegPhoto = function () {
        if (regPhotoPrev) regPhotoPrev.innerHTML = regPhotoData ? '<img src="' + esc(regPhotoData) + '" alt="Pratinjau foto profil 1:1">' : '<span class="muted small">1:1</span>';
        if (regPhotoClr) regPhotoClr.hidden = !regPhotoData;
        if (regPhotoBtn) regPhotoBtn.textContent = regPhotoData ? "Ganti foto 1:1" : "Unggah foto 1:1";
      };
      if (regPhotoBtn && regPhotoFile) {
        regPhotoBtn.addEventListener("click", function () { regPhotoFile.value = ""; regPhotoFile.click(); });
      }
      if (regPhotoClr) {
        regPhotoClr.addEventListener("click", function () { regPhotoData = ""; paintRegPhoto(); });
      }
      if (regPhotoFile) {
        regPhotoFile.addEventListener("change", async function () {
          var f = this.files && this.files[0];
          if (!f) return;
          if (regPhotoBtn) { regPhotoBtn.disabled = true; regPhotoBtn.textContent = "Memproses…"; }
          try {
            regPhotoData = await cropSquareDataUrl(f, 480);
            paintRegPhoto();
            hideMsg(regMsg);
          } catch (err) {
            show(regMsg, (err && err.message) || "Gagal memproses foto profil.", false);
          } finally {
            if (regPhotoBtn) { regPhotoBtn.disabled = false; paintRegPhoto(); }
          }
        });
      }
    }

    if (regForm) regForm.addEventListener("submit", async function (e) {
      e.preventDefault();
      if (regForm.website && regForm.website.value.trim()) { show(regMsg, "Permintaan ditolak.", false); return; }
      var fullname = regForm.fullname.value.trim();
      var uname = regForm.username.value.trim();
      var div = regForm.division.value;
      var roleNote = regForm.studioRole ? regForm.studioRole.value.trim() : "";
      if (roleNote === "__other__") {
        var rOth = regForm.querySelector("#reg-role-other");
        roleNote = rOth ? rOth.value.trim() : "";
      }
      var pw = regForm.password.value;
      var pw2 = regForm.password2.value;
      var capAns = capIn ? capIn.value.trim() : "";

      if (fullname.length < 2) { show(regMsg, "Nama lengkap wajib diisi (minimal 2 karakter).", false); regForm.fullname.focus(); return; }
      if (!/^[A-Za-z0-9_.-]{3,32}$/.test(uname)) { show(regMsg, "Nama pengguna harus 3–32 karakter (huruf, angka, titik, minus, atau garis bawah).", false); regForm.username.focus(); return; }
      if (!div) { show(regMsg, "Pilih divisi Anda terlebih dahulu.", false); regForm.division.focus(); return; }
      if (!regPhotoData) { show(regMsg, "Foto profil 1:1 wajib diunggah saat mendaftar akun.", false); var pb = regForm.querySelector("#reg-photo-btn"); if (pb) pb.focus(); return; }
      if (pw !== pw2) { show(regMsg, "Konfirmasi kata sandi tidak cocok.", false); regForm.password2.focus(); return; }
      if (!capState.token || Date.now() > capState.exp) {
        show(regMsg, "Kode verifikasi kedaluwarsa. Memuat ulang CAPTCHA…", false);
        loadCaptcha();
        return;
      }
      if (!capAns) { show(regMsg, "Isi jawaban verifikasi keamanan (CAPTCHA) terlebih dahulu.", false); if (capIn) capIn.focus(); return; }

      if (regSubmit) { regSubmit.disabled = true; regSubmit.textContent = "Mengirim pendaftaran…"; }
      hideMsg(regMsg);
      try {
        var srv = await callServerAuth({
          action: "register",
          name: fullname,
          username: uname,
          division: div,
          studioRole: roleNote,
          studioPhoto: regPhotoData,
          password: pw,
          captcha: capAns,
          captchaToken: capState.token,
          website: regForm.website ? regForm.website.value : ""
        });
        if (!srv || !srv.serverAvailable || !srv.data || typeof srv.data.ok !== "boolean") {
          show(regMsg, "Server pendaftaran tidak terjangkau. Pastikan koneksi stabil lalu coba lagi.", false);
          return;
        }
        if (srv.status === 400 && srv.data.captchaError) {
          show(regMsg, srv.data.message || "Jawaban CAPTCHA salah. Silakan coba lagi.", false);
          loadCaptcha();
          if (capIn) capIn.focus();
          return;
        }
        if (!srv.data.ok) {
          show(regMsg, srv.data.message || "Pendaftaran gagal. Periksa kembali isian Anda.", false);
          loadCaptcha();
          return;
        }
        regForm.reset();
        regPhotoData = "";
        var rPrev = regForm.querySelector("#reg-photo-prev");
        var rClr = regForm.querySelector("#reg-photo-clear");
        var rBtn = regForm.querySelector("#reg-photo-btn");
        if (rPrev) rPrev.innerHTML = '<span class="muted small">1:1</span>';
        if (rClr) rClr.hidden = true;
        if (rBtn) rBtn.textContent = "Unggah foto 1:1";
        var rOthWrap = regForm.querySelector("#reg-role-other-wrap");
        if (rOthWrap) rOthWrap.hidden = true;
        if (regChk && regChk.render) regChk.render();
        loadCaptcha();
        show(regMsg, srv.data.message || "Pendaftaran berhasil dikirim! Tunggu persetujuan CEO atau Head divisi.", true);
      } finally {
        if (regSubmit) { regSubmit.disabled = false; regSubmit.textContent = "Daftar Akun"; }
      }
    });

    /* Langkah 2: kode 2FA (TOTP atau kode cadangan). Sesi baru dibuat setelah kode benar. */
    var f2 = $("#login-2fa-form"), h2 = $("#h-login"), c2 = $("#l2-code"), m2 = $("#l2-msg"), b2 = $("#l2-submit"),
      t2 = $("#l2-toggle"), k2 = $("#l2-back"), lab2 = $("#l2-label"), hint2 = $("#l2-hint"), useRecovery = false;
    function set2faMode(rec) {
      useRecovery = rec;
      if (!c2) return;
      c2.value = "";
      c2.setAttribute("inputmode", rec ? "text" : "numeric");
      c2.setAttribute("autocomplete", rec ? "off" : "one-time-code");
      c2.setAttribute("maxlength", rec ? "11" : "6");
      c2.setAttribute("placeholder", rec ? "XXXXX-XXXXX" : "000000");
      if (rec) c2.removeAttribute("pattern"); else c2.setAttribute("pattern", "[0-9]*");
      c2.setAttribute("autocapitalize", rec ? "characters" : "off");
      if (lab2) lab2.textContent = rec ? "Kode cadangan" : "Kode 6 digit";
      if (hint2) hint2.textContent = rec ? "Masukkan salah satu kode cadangan yang Anda simpan saat memasang 2FA. Setiap kode hanya berlaku sekali." : "Perangkat ini belum dikenal. Buka aplikasi autentikator di ponsel, lalu masukkan kode 6 digit. Setelah itu perangkat ini diingat 30 hari.";
      if (t2) t2.textContent = rec ? "Pakai kode dari aplikasi" : "Pakai kode cadangan";
      sync2();
      try { c2.focus(); } catch (e) {}
    }
    function sync2() {
      if (!c2 || !b2) return;
      var v = c2.value;
      if (!useRecovery) { var d = v.replace(/\D/g, "").slice(0, 6); if (d !== v) c2.value = d; }
      b2.disabled = useRecovery ? v.replace(/[^A-Za-z0-9]/g, "").length !== 10 : c2.value.length !== 6;
    }
    function back2fa(text) {
      if (f2) f2.hidden = true;
      if (form) form.hidden = false;
      if (h2) h2.textContent = "Masuk dengan akun";
      hideMsg(m2);
      if (text) show(msg, text, false);
      callServerAuth({ action: "login_2fa_cancel" });
      loadCaptcha();
      try { form.password.focus(); } catch (e) {}
    }
    function start2fa(uname) {
      if (!f2) { show(msg, "Akun ini memakai 2FA, tetapi halaman masuk belum diperbarui. Muat ulang halaman.", false); return; }
      if (form) form.hidden = true;
      f2.hidden = false;
      if (h2) h2.textContent = "Verifikasi dua langkah";
      hideMsg(msg); hideMsg(m2);
      var who = $("#l2-user"); if (who) who.textContent = uname;
      set2faMode(false);
    }
    if (c2) c2.addEventListener("input", sync2);
    if (t2) t2.addEventListener("click", function () { hideMsg(m2); set2faMode(!useRecovery); });
    if (k2) k2.addEventListener("click", function () { back2fa(""); });
    if (f2) f2.addEventListener("submit", async function (e) {
      e.preventDefault();
      sync2();
      if (b2.disabled) return;
      var old = b2.textContent;
      b2.disabled = true; b2.textContent = "Memeriksa…";
      hideMsg(m2);
      var srv = await callServerAuth({ action: "login_2fa", code: c2.value.trim() });
      b2.textContent = old;
      if (!srv || !srv.serverAvailable || !srv.data) { show(m2, "Server tidak terjangkau. Coba lagi.", false); sync2(); return; }
      if (srv.data.ok && srv.data.user) {
        setSession(srv.data.user, srv.data.csrf || "");
        audit(srv.data.user.username, "Masuk", "Login berhasil (server + CAPTCHA + 2FA)");
        window.location.href = "dashboard/";
        return;
      }
      if (srv.data.restart || srv.status === 429) { back2fa(srv.data.message || "Silakan masuk ulang."); return; }
      show(m2, srv.data.message || "Kode salah.", false);
      c2.value = ""; sync2();
      try { c2.focus(); } catch (e2) {}
    });

    verifyServerSession().then(function (srv) {
      var cur = $("#current-session");
      if (srv && srv.serverAvailable && srv.data && srv.data.ok === true && srv.data.user) {
        var u = srv.data.user;
        if (Array.isArray(srv.data.projects) && !Array.isArray(u.projects)) u.projects = srv.data.projects;
        var sess = setSession(u, srv.data.csrf || "");
        if (cur && sess) { cur.hidden = false; cur.querySelector("span").textContent = sess.name + " (" + roleLabel(sess) + ")"; }
      } else {
        clearSession();
        if (cur) cur.hidden = true;
      }
    });
  }

  /* ---------- 7. Keamanan akun: kebijakan sandi, ganti sandi, 2FA, sesi ---------- */
  var ICO_YES = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8.5l3 3 7-7"/></svg>';
  var ICO_NO = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>';
  var ICO_SHIELD = '<svg class="login-ico" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2l8 4v6c0 5-3.4 9.4-8 10-4.6-.6-8-5-8-10V6l8-4z"/><path d="M9 12l2 2 4-4"/></svg>';
  var BRAND_MARK = '<svg class="topbar__mark" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><rect x="1" y="1" width="22" height="22" rx="3" fill="#ffffff"/><path d="M14.5 6L9.5 18" stroke="#0e0e0e" stroke-width="2.6" stroke-linecap="round"/></svg>';
  var uidSeq = 0;
  function uid(p) { uidSeq += 1; return (p || "sec") + "-" + uidSeq; }

  /* Syarat kata sandi — sama dengan da_password_problems() di server. */
  function pwRules(pw, ctx) {
    var has = pw.length > 0, rules = [
      { k: "len", t: "Minimal 8 karakter", ok: pw.length >= 8 },
      { k: "lower", t: "Huruf kecil (a–z)", ok: /[a-z]/.test(pw) },
      { k: "upper", t: "Huruf besar (A–Z)", ok: /[A-Z]/.test(pw) },
      { k: "digit", t: "Angka (0–9)", ok: /[0-9]/.test(pw) },
      { k: "sym", t: "Simbol, mis. ! @ # ?", ok: /[^A-Za-z0-9]/.test(pw) }
    ];
    var un = ctx.username ? String(ctx.username()).trim() : "";
    rules.push({ k: "user", t: "Tidak memuat nama pengguna", ok: has && (!un || pw.toLowerCase().indexOf(un.toLowerCase()) < 0) });
    if (ctx.current) rules.push({ k: "cur", t: "Berbeda dari kata sandi saat ini", ok: has && pw !== ctx.current.value });
    if (ctx.confirm) rules.push({ k: "rep", t: "Konfirmasi sama persis", ok: has && pw === ctx.confirm.value });
    return rules;
  }

  /* Daftar periksa langsung (✓/✗ + teks, aria-live) untuk setiap kolom kata sandi baru.
     opts: username() → string, current: <input> sandi lama, confirm: <input> ulangi, submit: tombol yang dikunci. */
  function attachPwChecklist(input, opts) {
    opts = opts || {};
    var wrap = document.createElement("div");
    wrap.className = "pwc-wrap";
    var head = document.createElement("div");
    head.className = "pwc-head";
    var stEl = document.createElement("span");
    stEl.className = "pwc-status";
    head.appendChild(stEl);
    var meter = document.createElement("div");
    meter.className = "pwc-meter";
    meter.setAttribute("aria-hidden", "true");
    var fill = document.createElement("div");
    fill.className = "pwc-meter__fill";
    meter.appendChild(fill);
    var list = document.createElement("ul");
    list.className = "pwc";
    list.id = uid("pwc");
    list.setAttribute("aria-live", "polite");
    list.setAttribute("aria-label", "Syarat kata sandi");
    wrap.appendChild(head);
    wrap.appendChild(meter);
    wrap.appendChild(list);
    var anchor = input.closest(".pw-wrap") || input;
    anchor.insertAdjacentElement("afterend", wrap);
    var prevDesc = input.getAttribute("aria-describedby");
    input.setAttribute("aria-describedby", (prevDesc ? prevDesc + " " : "") + list.id);
    var items = {};
    function render() {
      var rules = pwRules(input.value, opts), okCount = 0;
      rules.forEach(function (r) {
        var li = items[r.k];
        if (!li) {
          li = document.createElement("li");
          li.className = "pwc__item";
          li.innerHTML = '<span class="pwc__mark"></span><span class="pwc__txt"></span><span class="visually-hidden pwc__sr"></span>';
          li.querySelector(".pwc__txt").textContent = r.t;
          list.appendChild(li);
          items[r.k] = li;
          li._ok = null;
        }
        if (li._ok !== r.ok) {
          li._ok = r.ok;
          li.classList.toggle("is-ok", r.ok);
          li.querySelector(".pwc__mark").innerHTML = r.ok ? ICO_YES : ICO_NO;
          li.querySelector(".pwc__sr").textContent = r.ok ? " — terpenuhi" : " — belum";
        }
        if (r.ok) okCount++;
      });
      var total = rules.length || 1;
      var allOk = okCount === total;
      var pct = Math.round((okCount / total) * 100);
      fill.style.width = pct + "%";
      wrap.classList.toggle("is-all-ok", allOk);
      wrap.classList.toggle("is-mid", !allOk && okCount >= Math.ceil(total / 2));
      stEl.textContent = allOk
        ? "Semua kriteria kata sandi terpenuhi ✓"
        : ("Syarat kata sandi: " + okCount + "/" + total + " terpenuhi");
      input.classList.toggle("is-pw-ok", allOk);
      if (opts.confirm) opts.confirm.classList.toggle("is-pw-ok", allOk && opts.confirm.value.length > 0);
      var extra = opts.extraValid ? opts.extraValid() : true;
      if (opts.submit) opts.submit.disabled = !(allOk && extra);
      return allOk;
    }
    [input, opts.confirm, opts.current, opts.usernameInput].forEach(function (el) {
      if (el) el.addEventListener("input", render);
    });
    render();
    return { valid: function () { return pwRules(input.value, opts).every(function (r) { return r.ok; }); }, render: render };
  }

  function pwFieldHtml(id, label, ac, extra) {
    return '<div class="field"><label for="' + id + '">' + label + '</label>' +
      '<div class="pw-wrap"><input id="' + id + '" type="password" autocomplete="' + ac + '" required' + (extra || "") + '>' +
      '<button class="pw-toggle" type="button" data-pw-toggle="' + id + '" aria-label="Tampilkan kata sandi" aria-pressed="false">' + EYE_SHOW + '</button></div></div>';
  }
  function codeFieldHtml(id, label) {
    return '<div class="field"><label for="' + id + '">' + label + '</label>' +
      '<input id="' + id + '" class="sec-otp" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]*" maxlength="6" spellcheck="false" placeholder="000000" required></div>';
  }
  /* Kolom kode 2FA untuk aksi sensitif: kode 6 digit atau kode cadangan (XXXXX-XXXXX). */
  function code2faFieldHtml(id, label, hidden) {
    return '<div class="field" data-2fa-field' + (hidden ? " hidden" : "") + '><label for="' + id + '">' + label + '</label>' +
      '<input id="' + id + '" class="sec-otp" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="11" spellcheck="false" placeholder="000000">' +
      '<p class="muted small">Kode dari aplikasi autentikator, atau salah satu kode cadangan.</p></div>';
  }
  function code2faOk(v) {
    v = String(v || "").trim();
    return /^\d{6}$/.test(v) || v.replace(/[^A-Za-z0-9]/g, "").length === 10;
  }
  function setMsg(el, text, ok) {
    if (!el) return;
    if (!text) { el.hidden = true; el.textContent = ""; return; }
    el.hidden = false; el.textContent = text;
    el.className = "form-msg " + (ok ? "form-msg--ok" : "form-msg--bad");
  }
  function busyBtn(btn, label) {
    if (!btn) return function () {};
    var old = btn.innerHTML, wasDisabled = btn.disabled;
    btn.disabled = true;
    btn.classList.add("is-busy");
    btn.innerHTML = '<span class="ui-spin" aria-hidden="true"></span> ' + esc(label || "Memproses…");
    return function () { btn.classList.remove("is-busy"); btn.innerHTML = old; btn.disabled = wasDisabled; };
  }
  function srvMsg(srv, fallback) {
    if (!srv || !srv.serverAvailable || !srv.data) return "Server tidak terjangkau. Coba lagi.";
    return srv.data.message || fallback;
  }
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return false; });
    try {
      var ta = document.createElement("textarea");
      ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      var ok = document.execCommand("copy"); ta.remove();
      return Promise.resolve(ok);
    } catch (e) { return Promise.resolve(false); }
  }
  function downloadText(name, text) {
    var blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function toast(msg, kind) { if (window.DAUI && DAUI.toast) DAUI.toast(msg, kind || "ok"); }

  /* qr.js dimuat hanya saat memasang 2FA (versi cache sama dengan portal.js). */
  var qrPromise = null;
  function loadQr() {
    if (window.DAQR) return Promise.resolve(window.DAQR);
    if (qrPromise) return qrPromise;
    qrPromise = new Promise(function (resolve, reject) {
      var me = document.querySelector('script[src*="assets/portal.js"]');
      var q = me ? (me.getAttribute("src").split("?")[1] || "") : "";
      var sc = document.createElement("script");
      sc.src = base() + "assets/qr.js" + (q ? "?" + q : "");
      sc.onload = function () { window.DAQR ? resolve(window.DAQR) : reject(new Error("qr")); };
      sc.onerror = function () { qrPromise = null; reject(new Error("qr")); };
      document.head.appendChild(sc);
    });
    return qrPromise;
  }

  /* Langkah pasang 2FA (dipakai layar wajib & panel Keamanan akun).
     host: elemen kosong. opts.onDone(user) dipanggil setelah kode cadangan disimpan. */
  function renderTotpSetup(host, opts) {
    opts = opts || {};
    host.innerHTML = '<p class="muted" aria-live="polite"><span class="ui-spin" aria-hidden="true"></span> Menyiapkan kode QR…</p>';
    Promise.all([callServerAuth({ action: "totp_begin", csrf: getCsrf() }), loadQr().catch(function () { return null; })]).then(function (arr) {
      var srv = arr[0], QR = arr[1];
      if (!srv || !srv.serverAvailable || !srv.data || !srv.data.ok) {
        host.innerHTML = '<p class="form-msg form-msg--bad" role="alert"></p><div class="btn-row"><button type="button" class="btn" data-retry>Coba lagi</button></div>';
        host.querySelector(".form-msg").textContent = srvMsg(srv, "Gagal menyiapkan 2FA.");
        host.querySelector("[data-retry]").addEventListener("click", function () { renderTotpSetup(host, opts); });
        return;
      }
      var d = srv.data, codeId = uid("totp-code");
      var grouped = String(d.secret).replace(/(.{4})/g, "$1 ").trim();
      host.innerHTML =
        '<ol class="sec-steps">' +
        '<li><span class="sec-steps__n" aria-hidden="true">1</span><div><strong>Pasang aplikasi autentikator</strong><p class="muted small">Mis. Google Authenticator, Microsoft Authenticator, atau 2FAS di ponsel Anda.</p></div></li>' +
        '<li><span class="sec-steps__n" aria-hidden="true">2</span><div><strong>Pindai kode QR</strong>' +
        '<figure class="sec-qr" data-qr></figure>' +
        '<details class="sec-manual"><summary>Tidak bisa memindai? Ketik kode manual</summary>' +
        '<p class="muted small">Akun: <strong>' + esc(d.account) + '</strong> · Jenis: berbasis waktu</p>' +
        '<div class="sec-secret"><code data-secret>' + esc(grouped) + '</code><button type="button" class="btn btn--sm" data-copy-secret>Salin</button></div></details></div></li>' +
        '<li><span class="sec-steps__n" aria-hidden="true">3</span><div><strong>Masukkan kode 6 digit</strong>' +
        '<form class="sec-form" data-verify novalidate>' + codeFieldHtml(codeId, "Kode dari aplikasi") +
        '<p class="form-msg" role="alert" hidden></p>' +
        '<button type="submit" class="btn btn--primary btn--block" disabled>Verifikasi &amp; aktifkan</button></form></div></li>' +
        '</ol>';
      var fig = host.querySelector("[data-qr]");
      if (QR) {
        try { fig.appendChild(QR.svg(d.uri, { scale: 4, label: "Kode QR untuk aplikasi autentikator" })); }
        catch (e) { fig.innerHTML = '<p class="muted small">Kode QR gagal dibuat. Pakai kode manual di bawah.</p>'; }
      } else {
        fig.innerHTML = '<p class="muted small">Kode QR gagal dimuat. Pakai kode manual di bawah.</p>';
      }
      host.querySelector("[data-copy-secret]").addEventListener("click", function () {
        copyText(d.secret).then(function (ok) { toast(ok ? "Kode disalin." : "Salin manual kode di atas.", ok ? "ok" : "warn"); });
      });
      var form = host.querySelector("[data-verify]"), inp = form.querySelector("input"), btn = form.querySelector("button[type=submit]"), msg = form.querySelector(".form-msg");
      inp.addEventListener("input", function () {
        var v = inp.value.replace(/\D/g, "").slice(0, 6);
        if (v !== inp.value) inp.value = v;
        btn.disabled = v.length !== 6;
      });
      form.addEventListener("submit", async function (e) {
        e.preventDefault();
        if (inp.value.length !== 6) return;
        setMsg(msg, "");
        var done = busyBtn(btn, "Memeriksa…");
        var r = await callServerAuth({ action: "totp_enable", csrf: getCsrf(), code: inp.value });
        done();
        if (!r || !r.data || !r.data.ok) {
          if (r && r.data && r.data.restart) { renderTotpSetup(host, opts); toast(r.data.message, "warn"); return; }
          setMsg(msg, srvMsg(r, "Kode salah."), false);
          inp.select();
          return;
        }
        if (r.data.user) setSession(r.data.user);
        audit(r.data.user ? r.data.user.username : "", "Aktifkan 2FA", "");
        renderRecoveryCodes(host, r.data.recoveryCodes || [], r.data.user, opts.onDone, true);
      });
    });
  }

  /* Tampilkan 10 kode cadangan sekali, dengan salin/unduh. Tombol lanjut aktif setelah dicentang. */
  function renderRecoveryCodes(host, codes, user, onDone, fresh) {
    var chkId = uid("rc-ok");
    host.innerHTML =
      '<div class="sec-codes-wrap">' +
      '<p class="form-msg form-msg--ok" role="status">' + (fresh ? "2FA aktif." : "Kode cadangan baru dibuat; kode lama tidak berlaku.") + '</p>' +
      '<h3 class="sec-h3">Simpan kode cadangan</h3>' +
      '<p class="muted small">Pakai satu kode bila ponsel tidak ada. Setiap kode hanya berlaku sekali dan hanya ditampilkan sekarang.</p>' +
      '<ol class="sec-codes">' + codes.map(function (c) { return "<li><code>" + esc(c) + "</code></li>"; }).join("") + '</ol>' +
      '<div class="btn-row"><button type="button" class="btn btn--sm" data-rc-copy>Salin semua</button><button type="button" class="btn btn--sm" data-rc-dl>Unduh .txt</button></div>' +
      '<label class="check sec-confirm" for="' + chkId + '"><input type="checkbox" id="' + chkId + '"> Saya sudah menyimpan kode cadangan</label>' +
      '<button type="button" class="btn btn--primary btn--block" data-rc-done disabled>Lanjut</button></div>';
    var text = "Kode cadangan 2FA — do/ing architecture\nAkun: " + (user ? user.username : "") + "\nDibuat: " + new Date().toLocaleString("id-ID") + "\n\n" + codes.join("\n") + "\n\nSetiap kode hanya berlaku sekali.\n";
    host.querySelector("[data-rc-copy]").addEventListener("click", function () {
      copyText(codes.join("\n")).then(function (ok) { toast(ok ? "Kode cadangan disalin." : "Salin manual kode di atas.", ok ? "ok" : "warn"); });
    });
    host.querySelector("[data-rc-dl]").addEventListener("click", function () {
      downloadText("kode-cadangan-2fa-" + (user ? user.username : "akun") + ".txt", text);
    });
    var cb = host.querySelector("#" + chkId), go = host.querySelector("[data-rc-done]");
    cb.addEventListener("change", function () { go.disabled = !cb.checked; });
    go.addEventListener("click", function () { if (cb.checked && onDone) onDone(user); });
    // Di dalam modal: sembunyikan tombol bawaan agar kode tidak tertutup sebelum disimpan.
    var mb = host.closest(".ui-modal") && host.closest(".ui-modal").querySelector(".ui-modal__btns");
    if (mb) mb.hidden = true;
    var h = host.querySelector(".sec-h3"); if (h) { h.setAttribute("tabindex", "-1"); try { h.focus(); } catch (e) {} }
  }

  /* Form ganti kata sandi (layar wajib & modal). onOk(user) setelah server menerima. */
  function renderPasswordForm(host, s, opts) {
    opts = opts || {};
    var ids = { cur: uid("pw-cur"), nw: uid("pw-new"), rep: uid("pw-rep"), code: uid("pw-2fa") };
    var need2fa = !!s.totpEnabled;
    host.innerHTML = '<form class="sec-form" novalidate>' +
      pwFieldHtml(ids.cur, "Kata sandi saat ini", "current-password") +
      pwFieldHtml(ids.nw, "Kata sandi baru", "new-password") +
      pwFieldHtml(ids.rep, "Ulangi kata sandi baru", "new-password") +
      code2faFieldHtml(ids.code, "Kode 2FA", !need2fa) +
      '<p class="form-msg" role="alert" hidden></p>' +
      '<button type="submit" class="btn btn--primary btn--block"' + (opts.submitBtn ? " hidden" : "") + ' disabled>' + esc(opts.submitLabel || "Simpan kata sandi") + '</button></form>';
    var form = host.querySelector("form"), cur = form.querySelector("#" + ids.cur), nw = form.querySelector("#" + ids.nw),
      rep = form.querySelector("#" + ids.rep), msg = form.querySelector(".form-msg"),
      code = form.querySelector("#" + ids.code), codeWrap = form.querySelector("[data-2fa-field]");
    // Di dalam modal DAUI, tombol utama modal menjadi tombol kirim (Enter di modal memicu tombol utama).
    var btn = opts.submitBtn || form.querySelector("button[type=submit]");
    bindPasswordToggles(form);
    var chk = attachPwChecklist(nw, { username: function () { return s.username; }, current: cur, confirm: rep, submit: btn,
      extraValid: function () { return cur.value.length > 0 && (!need2fa || code2faOk(code.value)); } });
    code.addEventListener("input", function () { chk.render(); });
    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      if (!chk.valid() || !cur.value) return;
      setMsg(msg, "");
      var done = busyBtn(btn, "Menyimpan…");
      var srv = await callServerAuth({ action: "change_password", csrf: getCsrf(), currentPassword: cur.value, newPassword: nw.value, code: need2fa ? code.value.trim() : "" });
      done();
      if (srv && srv.data && srv.data.need2fa && !need2fa) {
        need2fa = true; codeWrap.hidden = false;
        try { code.focus(); } catch (e2) {}
      } else if (need2fa && srv && srv.data && !srv.data.ok) {
        code.value = "";
      }
      chk.render();
      if (!srv || !srv.data || !srv.data.ok) { setMsg(msg, srvMsg(srv, "Gagal memperbarui kata sandi."), false); return; }
      if (srv.data.user) setSession(srv.data.user);
      audit(s.username, "Ganti kata sandi", "Pembaruan kata sandi server");
      if (opts.onOk) opts.onOk(srv.data.user || {}, srv.data.message);
    });
    setTimeout(function () { try { cur.focus(); } catch (e) {} }, 30);
  }

  /* ---- Layar wajib (tidak bisa ditutup): ganti kata sandi → pasang 2FA → portal ---- */
  function showGate(s, flags) {
    var steps = [];
    if (flags.mustChangePass) steps.push("pw");
    if (flags.need2faSetup) steps.push("2fa");
    if (!steps.length) return;
    var old = document.getElementById("sec-gate");
    if (old) old.remove();
    Array.prototype.forEach.call(document.body.children, function (el) {
      if (el.tagName !== "SCRIPT") { el.setAttribute("inert", ""); el.setAttribute("aria-hidden", "true"); }
    });
    document.body.classList.add("sec-gate-open");
    document.body.setAttribute("data-access-denied", "1");
    var gate = document.createElement("div");
    gate.id = "sec-gate";
    gate.className = "sec-gate login-page";
    gate.setAttribute("role", "dialog");
    gate.setAttribute("aria-modal", "true");
    gate.setAttribute("aria-labelledby", "sec-gate-h");
    document.body.appendChild(gate);
    var idx = 0;
    function finish() {
      gate.classList.add("is-done");
      window.location.href = base() + "dashboard/";
    }
    function render() {
      var step = steps[idx];
      var total = steps.length;
      var title = step === "pw" ? "Ganti kata sandi sekarang" : "Pasang verifikasi dua langkah";
      var why = step === "pw"
        ? "Akun Anda masih memakai kata sandi awal atau baru direset, jadi portal terkunci sampai kata sandi diganti."
        : "Peran Anda wajib memakai 2FA. Portal terbuka setelah kode dari ponsel terverifikasi.";
      gate.innerHTML =
        '<div class="login-shell sec-gate__shell">' +
        '<div class="login-sheetbar" aria-hidden="true"><span>' + ICO_SHIELD + ' KEAMANAN AKUN' + (total > 1 ? " · LANGKAH " + (idx + 1) + " DARI " + total : "") + '</span><span>do/ing</span></div>' +
        '<header class="login-head">' +
        '<span class="login-brand">' + BRAND_MARK + '<span>do/ing architecture</span></span>' +
        '<h1 id="sec-gate-h" tabindex="-1">' + title + '</h1>' +
        '<p class="muted small">' + why + '</p>' +
        (total > 1 ? '<ol class="sec-progress" aria-label="Langkah">' + steps.map(function (st, i) {
          return '<li class="' + (i < idx ? "is-done" : i === idx ? "is-cur" : "") + '"' + (i === idx ? ' aria-current="step"' : "") + '>' + (st === "pw" ? "Kata sandi" : "2FA") + '</li>';
        }).join("") + '</ol>' : "") +
        '</header>' +
        '<div class="login-box login-box--single"><section class="panel sec-gate__panel" data-gate-body></section></div>' +
        '<p class="sec-gate__foot muted small">Masuk sebagai <strong>' + esc(s.name || s.username) + '</strong> · <button type="button" class="sec-linkbtn" data-gate-logout>Keluar</button></p>' +
        '</div>';
      gate.querySelector("[data-gate-logout]").addEventListener("click", doLogout);
      var body = gate.querySelector("[data-gate-body]");
      if (step === "pw") {
        renderPasswordForm(body, s, {
          submitLabel: steps.length > 1 ? "Simpan dan lanjutkan" : "Simpan dan masuk ke portal",
          onOk: function (user) {
            toast("Kata sandi diperbarui.");
            if (user && user.need2faSetup && steps.indexOf("2fa") < 0) steps.push("2fa");
            if (user && !user.need2faSetup) steps = steps.filter(function (x) { return x !== "2fa"; });
            idx += 1;
            if (idx >= steps.length) finish(); else render();
          }
        });
      } else {
        renderTotpSetup(body, { onDone: finish });
      }
      var h = gate.querySelector("#sec-gate-h");
      if (h && idx > 0) { try { h.focus({ preventScroll: true }); } catch (e) {} }
      gate.scrollTop = 0;
    }
    render();
  }

  /* Modal ganti kata sandi (menu Akun) */
  function openChangePassword() {
    var s = getSession();
    if (!s || !window.DAUI) return;
    DAUI.modal({
      title: "Ganti kata sandi",
      body: '<p class="muted small">Setelah diganti, sesi di perangkat lain otomatis keluar.</p><div data-cp-host></div>',
      dismiss: false,
      onOpen: function (wrap, close) {
        renderPasswordForm(wrap.querySelector("[data-cp-host]"), s, {
          submitBtn: wrap.querySelector(".ui-modal__btns .btn--primary"),
          onOk: function () { toast("Kata sandi diperbarui. Sesi lain sudah dikeluarkan."); if (close) close(true); }
        });
      },
      buttons: [
        { label: "Batal", value: false },
        { label: "Simpan kata sandi", primary: true, value: function (w) {
          var f = w.querySelector("form.sec-form");
          if (f) { if (f.requestSubmit) f.requestSubmit(); else f.dispatchEvent(new Event("submit", { cancelable: true })); }
          return undefined;
        } }
      ]
    });
  }

  /* Modal sandi + kode untuk aksi 2FA sensitif (matikan / buat ulang kode cadangan). */
  function askPasswordAndCode(title, intro, okLabel, danger) {
    var pid = uid("sp"), cid = uid("sc");
    return new Promise(function (resolve) {
      DAUI.modal({
        title: title,
        body: '<p class="muted small">' + esc(intro) + '</p>' + pwFieldHtml(pid, "Kata sandi saat ini", "current-password") +
          '<div style="height:12px"></div>' +
          '<div class="field"><label for="' + cid + '">Kode 2FA atau kode cadangan</label><input id="' + cid + '" class="sec-otp" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="11" spellcheck="false" required></div>' +
          '<p class="form-msg form-msg--bad" role="alert" hidden data-err></p>',
        dismiss: false,
        onOpen: function (w) { bindPasswordToggles(w); setTimeout(function () { var i = w.querySelector("#" + pid); if (i) i.focus(); }, 30); },
        buttons: [
          { label: "Batal", value: false },
          { label: okLabel, primary: !danger, danger: !!danger, value: function (w) {
            var pw = w.querySelector("#" + pid).value, code = w.querySelector("#" + cid).value.trim(), err = w.querySelector("[data-err]");
            if (!pw || !code) { err.textContent = "Isi kata sandi dan kode."; err.hidden = false; return undefined; }
            return Promise.resolve({ password: pw, code: code, wrap: w });
          } }
        ]
      }).then(resolve);
    });
  }

  /* Daftar perangkat tepercaya (2FA hanya diminta di perangkat baru). */
  function devicesHtml(list) {
    function when(iso) { try { return new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }); } catch (e) { return ""; } }
    var rows = list.map(function (d) {
      return '<li class="sec-dev"><span class="sec-dev__name">' + esc(d.label || "Perangkat") + (d.current ? ' <span class="badge badge--ok">Perangkat ini</span>' : "") +
        '</span><span class="muted small">Terakhir dipakai ' + esc(when(d.lastUsed)) + ' · diingat sampai ' + esc(when(d.expires)) + '</span>' +
        '<button type="button" class="btn btn--sm" data-sec="forget" data-id="' + esc(d.id) + '">Lupakan</button></li>';
    }).join("");
    return '<section class="sec-row sec-row--stack" data-dev-list><div><h3 class="sec-h3">Perangkat tepercaya</h3>' +
      '<p class="muted small">Kode 2FA hanya diminta saat masuk dari perangkat baru. Perangkat diingat 30 hari sejak terakhir dipakai, dan dilupakan otomatis saat kata sandi atau 2FA berubah.</p></div>' +
      (list.length ? '<ul class="sec-devs">' + rows + '</ul><div class="btn-row"><button type="button" class="btn btn--sm" data-sec="forget" data-id="all">Lupakan semua perangkat</button></div>'
        : '<p class="muted small">Belum ada perangkat tepercaya.</p>') + '</section>';
  }

  /* Panel "Keamanan akun": kata sandi, 2FA, sesi lain. */
  async function openSecurity() {
    var s = getSession();
    if (!s || !window.DAUI) return;
    var srv = await callServerAuth({ action: "security_status", csrf: getCsrf() });
    if (!srv || !srv.data || !srv.data.ok) { toast(srvMsg(srv, "Gagal memuat status keamanan."), "bad"); return; }
    var u = srv.data.user;
    setSession(u);
    var tf = u.totpEnabled
      ? '<span class="badge badge--ok">2FA aktif</span>'
      : (u.twofaRequired ? '<span class="badge badge--bad">Belum aktif · wajib</span>' : '<span class="badge badge--warn">Belum aktif</span>');
    var body =
      '<div class="sec-panel">' +
      '<section class="sec-row"><div><h3 class="sec-h3">Kata sandi</h3><p class="muted small">Ganti berkala. Sesi di perangkat lain ikut keluar.</p></div>' +
      '<div class="btn-row"><button type="button" class="btn btn--sm" data-sec="pw">Ganti kata sandi</button></div></section>' +
      '<section class="sec-row"><div><h3 class="sec-h3">Verifikasi dua langkah (2FA) ' + tf + '</h3><p class="muted small">' +
      (u.totpEnabled ? "Masuk butuh kode dari aplikasi autentikator. Kode cadangan tersisa: <strong>" + esc(u.recoveryLeft) + "</strong>." : "Tambahkan kode dari ponsel saat masuk, agar kata sandi saja tidak cukup.") +
      '</p></div><div class="btn-row">' +
      (u.totpEnabled
        ? '<button type="button" class="btn btn--sm" data-sec="regen">Buat ulang kode cadangan</button><button type="button" class="btn btn--sm btn--danger" data-sec="off">Matikan 2FA</button>'
        : '<button type="button" class="btn btn--sm btn--primary" data-sec="on">Aktifkan 2FA</button>') +
      '</div></section>' +
      (u.totpEnabled ? devicesHtml(srv.data.devices || []) : "") +
      '<section class="sec-row"><div><h3 class="sec-h3">Sesi</h3><p class="muted small">Keluarkan akun ini dari semua browser dan perangkat lain. Sesi ini tetap masuk.</p></div>' +
      '<div class="btn-row"><button type="button" class="btn btn--sm" data-sec="others">Keluarkan semua sesi lain</button></div></section>' +
      '</div>';
    DAUI.modal({
      title: "Keamanan akun",
      wide: true,
      body: body,
      dismiss: false,
      onOpen: function (wrap, close) {
        wrap.addEventListener("click", async function (e) {
          var b = e.target.closest("[data-sec]");
          if (!b) return;
          var act = b.getAttribute("data-sec");
          if (act === "pw") { if (close) close(false); openChangePassword(); return; }
          if (act === "forget") {
            var did = b.getAttribute("data-id");
            var okF = await DAUI.confirm(did === "all" ? "Semua perangkat akan dilupakan, termasuk perangkat ini. Masuk berikutnya wajib kode 2FA di setiap perangkat." : "Masuk berikutnya dari perangkat ini wajib kode 2FA.", { title: did === "all" ? "Lupakan semua perangkat" : "Lupakan perangkat", okLabel: "Lupakan" });
            if (!okF) return;
            var rf = await callServerAuth({ action: "trusted_forget", csrf: getCsrf(), id: did });
            if (!rf || !rf.data || !rf.data.ok) { toast(srvMsg(rf, "Gagal."), "bad"); return; }
            toast(rf.data.message || "Perangkat dilupakan.");
            var list = wrap.querySelector("[data-dev-list]");
            if (list) list.outerHTML = devicesHtml(rf.data.devices || []);
            return;
          }
          if (act === "others") {
            var ok = await DAUI.confirm("Semua sesi lain akun ini akan keluar. Lanjutkan?", { title: "Keluarkan sesi lain", okLabel: "Keluarkan" });
            if (!ok) return;
            var r = await callServerAuth({ action: "logout_others", csrf: getCsrf() });
            toast(srvMsg(r, "Gagal."), r && r.data && r.data.ok ? "ok" : "bad");
            return;
          }
          if (act === "on") {
            if (close) close(false);
            DAUI.modal({
              title: "Aktifkan 2FA", wide: true, dismiss: "__keep", body: '<div data-totp-host></div>',
              onOpen: function (w2, close2) {
                renderTotpSetup(w2.querySelector("[data-totp-host]"), { onDone: function () { if (close2) close2(true); toast("2FA aktif."); openSecurity(); } });
              },
              buttons: [{ label: "Batal", value: false }]
            });
            return;
          }
          if (act === "off" || act === "regen") {
            var isOff = act === "off";
            var ans = await askPasswordAndCode(isOff ? "Matikan 2FA" : "Buat ulang kode cadangan",
              isOff ? "Masukkan kata sandi dan kode dari aplikasi untuk mematikan 2FA." : "Kode cadangan lama langsung tidak berlaku.",
              isOff ? "Matikan 2FA" : "Buat kode baru", isOff);
            if (!ans) return;
            var r2 = await callServerAuth({ action: isOff ? "totp_disable" : "totp_regen_codes", csrf: getCsrf(), password: ans.password, code: ans.code });
            if (!r2 || !r2.data || !r2.data.ok) { toast(srvMsg(r2, "Gagal."), "bad"); return; }
            if (r2.data.user) setSession(r2.data.user);
            if (close) close(false);
            if (isOff) {
              toast(r2.data.message || "2FA dimatikan.", "ok");
              if (r2.data.user && r2.data.user.need2faSetup) { window.location.reload(); return; }
              openSecurity();
            } else {
              DAUI.modal({
                title: "Kode cadangan baru", dismiss: "__keep", body: '<div data-rc-host></div>',
                onOpen: function (w3, close3) {
                  renderRecoveryCodes(w3.querySelector("[data-rc-host]"), r2.data.recoveryCodes || [], r2.data.user, function () { if (close3) close3(true); }, false);
                },
                buttons: []
              });
            }
          }
        });
      },
      buttons: [{ label: "Tutup", value: false }]
    });
  }

  /* ---------- 8. Keluar bersih ---------- */
  async function doLogout() {
    var s = getSession();
    if (s) audit(s.username, "Keluar", "");
    try {
      if (window.DAStore && DAStore.flushPending) {
        await Promise.race([DAStore.flushPending(), new Promise(function (r) { setTimeout(r, 600); })]);
      }
    } catch (e) {}
    try { await callServerAuth({ action: "logout", csrf: getCsrf() }); } catch (e) {}
    clearSession();
    if (window.DAStore && DAStore.clearLocalCache) DAStore.clearLocalCache();
    window.location.href = base();
  }

  /* ---------- 9. Kerangka halaman deck + pemantau sesi ---------- */
  function showServerErrorBanner(mainEl, msgText) {
    if (!mainEl) return;
    document.body.setAttribute("data-access-denied", "1");
    mainEl.innerHTML =
      '<section class="panel" role="alert" style="max-width:600px;margin:24px auto">' +
      '<h1>Server tidak terjangkau</h1>' +
      '<p class="form-msg form-msg--bad">' + esc(msgText || "Tidak dapat memverifikasi sesi dengan server autentikasi (api/auth.php). Pastikan koneksi dan layanan PHP aktif.") + '</p>' +
      '<div class="btn-row" style="margin-top:16px">' +
      '<button type="button" class="btn btn--primary" id="da-retry-auth">Coba lagi</button>' +
      '<a class="btn" href="' + esc(base()) + '">Ke halaman masuk</a>' +
      '</div></section>';
    var retryBtn = $("#da-retry-auth", mainEl);
    if (retryBtn) retryBtn.addEventListener("click", function () { window.location.reload(); });
  }

  function renderDashPendingUsers(s) {
    var apprList = $("#approval-list");
    if (!apprList || !s || s.tier !== "CEO") return;
    $all("li[data-portal-pending]", apprList).forEach(function (n) { n.remove(); });
    var pend = getUsers().filter(function (u) { return statusOf(u) === "pending"; });
    pend.forEach(function (u) {
      var li = document.createElement("li");
      li.setAttribute("data-portal-pending", u.username);
      li.innerHTML = "<span><strong>Akun baru: " + esc(u.username) + " (" + esc(u.tier) + (u.division ? " · " + esc(u.division) : "") + ")</strong><br><span class=\"muted small\">Akses · diajukan " + esc(u.createdBy || "Head") + "</span></span>" +
        '<span class="btn-row"><a class="btn btn--sm" href="' + esc(base()) + 'akses/#persetujuan">Tinjau</a></span>';
      apprList.insertBefore(li, apprList.firstChild);
    });
    var cnt = $("#approval-count");
    if (cnt) cnt.textContent = apprList.querySelectorAll("li:not([data-empty])").length + " item";
  }

  async function initShell() {
    var srv = await verifyServerSession();
    var serverAvailable = !!(srv && srv.serverAvailable);
    if (!serverAvailable) {
      showServerErrorBanner($("#isi"), "Server autentikasi tidak terjangkau. Verifikasi sesi membutuhkan koneksi ke server (tidak ada bypass lokal).");
      return false;
    }
    if (!srv.data || srv.data.ok !== true || !srv.data.user) {
      var raw = load(K.session, null);
      clearSession();
      if (window.DAStore && DAStore.clearLocalCache) DAStore.clearLocalCache();
      var srvReason = srv.data && srv.data.reason;
      var reason = srvReason === "revoked" ? "?reason=revoked" : srvReason === "idle" ? "?reason=timeout"
        : (raw && raw.lastActive && (Date.now() - raw.lastActive) > IDLE_MS) ? "?reason=timeout" : (raw || srvReason ? "?reason=expired" : "");
      window.location.href = base() + reason;
      return false;
    }

    var srvUser = Object.assign({}, srv.data.user);
    if (Array.isArray(srv.data.projects)) srvUser.projects = srv.data.projects.slice();
    var s = setSession(srvUser, srv.data.csrf || "");
    if (!s) {
      clearSession();
      window.location.href = base();
      return false;
    }

    // Wajib ganti kata sandi / pasang 2FA: layar penuh yang tidak bisa ditutup. Server juga menolak semua API lain.
    if (srv.data.restricted || srvUser.mustChangePass || srvUser.need2faSetup) {
      showGate(s, { mustChangePass: !!srvUser.mustChangePass, need2faSetup: !!srvUser.need2faSetup });
      return false;
    }
    // Kebijakan berubah di tengah sesi (mis. CEO mewajibkan 2FA): muat ulang agar layar wajib tampil.
    if (window.DAStore && DAStore.on) {
      var reloading = false;
      DAStore.on("restricted", function () { if (!reloading) { reloading = true; window.location.reload(); } });
    }

    // Pemantau aktivitas & auto-logout idle 30 menit
    var lastTouch = Date.now();
    function touch() {
      var now = Date.now();
      if (now - lastTouch < 30000) return;
      lastTouch = now;
      var cur = load(K.session, null);
      if (cur && sameUser(cur.username, s.username)) { cur.lastActive = now; save(K.session, cur); }
    }
    ["click", "keydown", "pointerdown", "scroll"].forEach(function (ev) {
      document.addEventListener(ev, touch, { passive: true });
    });
    setInterval(function () {
      var cur = load(K.session, null);
      if (!cur || !isSessionValid(cur)) {
        var idle = cur && cur.lastActive && (Date.now() - cur.lastActive) > IDLE_MS;
        clearSession();
        if (window.DAStore && DAStore.clearLocalCache) DAStore.clearLocalCache();
        callServerAuth({ action: "logout", csrf: getCsrf() });
        window.location.href = base() + (idle ? "?reason=timeout" : "?reason=expired");
      }
    }, 30000);
    window.addEventListener("storage", function (e) {
      if (e.key === K.session && !e.newValue) window.location.href = base();
    });

    $all("[data-role-label]").forEach(function (el) { el.textContent = roleLabel(s); });
    $all("[data-user-name]").forEach(function (el) { el.textContent = s.name; });
    window.dispatchEvent(new CustomEvent("da:session-ready", { detail: s }));

    // Ikat tombol #da-btn-chpass jika ada di halaman
    $all("#da-btn-chpass").forEach(function (b) {
      if (b._cpBound) return;
      b._cpBound = true;
      b.addEventListener("click", openChangePassword);
    });

    // Akun non-CEO tanpa divisi: hanya Dashboard sampai CEO mengisi divisinya.
    if (s.tier !== "CEO" && !s.division) {
      var mainEl = $("#isi");
      if (mainEl && !$("#sec-div-tip")) {
        var tip = document.createElement("div");
        tip.id = "sec-div-tip";
        tip.className = "sec-tip";
        tip.setAttribute("role", "status");
        tip.innerHTML = '<span><strong>Divisi belum diisi.</strong> Akses Anda sementara hanya Dashboard. Minta CEO mengisi divisi akun Anda.</span>';
        mainEl.insertBefore(tip, mainEl.firstChild);
      }
    }

    // Tautan "buka di tab baru" dari sidebar: ?proyek=KODE -> jadikan proyek aktif SEBELUM render, lalu bersihkan param
    try {
      var qp = new URLSearchParams(window.location.search), want = qp.get("proyek");
      if (want !== null) {
        if (want && window.DAStore && DAStore.setCurrent && DAStore.current() !== want &&
            PROJ().some(function (x) { return x.code === want; }) &&
            (s.tier === "CEO" || !s.projects || !s.projects.length || s.projects.indexOf(want) >= 0)) {
          DAStore.setCurrent(want);
        }
        qp.delete("proyek");
        var qs = qp.toString();
        history.replaceState(history.state, "", window.location.pathname + (qs ? "?" + qs : "") + window.location.hash);
      }
    } catch (e) {}

    var allowed = allowedDecks(s);
    function tierOk(min) { return !min || rank(s.tier) <= rank(min); }
    $all(".sidenav [data-deck], .subnav a[data-deck]").forEach(function (a) {
      a.parentElement.hidden = allowed.indexOf(a.getAttribute("data-deck")) < 0 || !tierOk(a.getAttribute("data-min-tier"));
    });
    var deck = document.body.getAttribute("data-deck");
    var minTier = document.body.getAttribute("data-min-tier");
    if (!((deck && allowed.indexOf(deck) < 0) || !tierOk(minTier))) {
      try { initSidenav(s); } catch (e) { if (window.console) console.warn("sidenav", e); }
      try { initMobileNav(); } catch (e) { if (window.console) console.warn("mobilenav", e); }
    }
    if ((deck && allowed.indexOf(deck) < 0) || !tierOk(minTier)) {
      document.body.setAttribute("data-access-denied", "1");
      var main = $("#isi");
      if (main) {
        main.innerHTML = '<section class="panel" style="max-width:560px"><header><h1>Akses ditolak</h1><p>Peran <strong>' + esc(roleLabel(s)) +
          '</strong> tidak memiliki akses ke ' + (tierOk(minTier) ? "deck ini" : "halaman ini (minimal " + esc(minTier) + ")") + '.</p></header><p><a class="btn btn--primary" href="' + esc(base()) + 'dashboard/">Kembali ke Dashboard</a></p></section>';
      }
      return false;
    }

    // Proyek aktif
    var sel = $("#project-select");
    function renderProjectSelect() {
      if (!sel) return;
      var curP = window.DAStore ? DAStore.current() : load(K.project, null);
      var coMode = !!(window.DAStore && DAStore.companyMode && DAStore.companyMode());
      if (!coMode && s.tier !== "CEO" && s.projects && s.projects.length && s.projects.indexOf(curP) < 0) {
        var firstAllowed = PROJ().filter(function (p) { return s.projects.indexOf(p.code) >= 0; })[0];
        if (firstAllowed) {
          curP = firstAllowed.code;
          if (window.DAStore) DAStore.setCurrent(curP); else save(K.project, curP);
        }
      }
      var mine = PROJ().filter(function (p) { return p.status !== "arsip" || p.code === curP; })
        .filter(function (p) { return s.tier === "CEO" || !s.projects || !s.projects.length || s.projects.indexOf(p.code) >= 0 || sameUser(p.createdBy, s.username) || p.code === curP; });
      sel.innerHTML = '<option value="">Mode perusahaan · tanpa proyek</option>' +
        mine.map(function (p) { return '<option value="' + esc(p.code) + '">' + esc(p.code + " · " + p.name) + "</option>"; }).join("");
      sel.value = coMode ? "" : (curP || "");
      document.body.classList.toggle("is-comode", coMode || !curP);
      setActiveProject(coMode ? "" : curP);
      if (sel._pickLabel) sel._pickLabel();
    }
    // Ponsel: tombol + lembar bawah menggantikan <select> yang memotong nama proyek
    function initProjectPicker() {
      if (!sel || $(".projpick") || !window.DAUI) return;
      var btn = document.createElement("button");
      btn.type = "button"; btn.className = "projpick"; btn.setAttribute("aria-haspopup", "dialog");
      btn.innerHTML = '<span class="projpick__t"></span><span class="projpick__chev" aria-hidden="true"></span>';
      sel.parentNode.insertBefore(btn, sel.nextSibling);
      sel._pickLabel = function () {
        var o = sel.options[sel.selectedIndex], t = o ? o.textContent : "Pilih proyek";
        btn.firstChild.textContent = o && !o.value ? "Pilih proyek" : t.split(" · ")[0];   // mode perusahaan: tombol untuk memilih proyek
        btn.setAttribute("aria-label", "Proyek aktif: " + t + ". Ganti proyek");
      };
      sel._pickLabel();
      btn.addEventListener("click", function () {
        var opts = Array.prototype.slice.call(sel.options);
        var body = (opts.length > 8 ? '<input type="search" class="pp-filter" placeholder="Cari proyek" aria-label="Cari proyek">' : "") +
          '<ul class="pp-list">' + opts.map(function (o) {
            var parts = o.textContent.split(" · "), code = parts.shift(), name = parts.join(" · ");
            var on = o.value === sel.value;
            return '<li><button type="button" class="pp-item" data-v="' + esc(o.value) + '"' + (on ? ' aria-current="true"' : "") + '><span class="pp-item__code">' + esc(code) +
              '</span><span class="pp-item__name">' + esc(name || code) + "</span>" + (on ? '<span class="pp-item__on">Aktif</span>' : "") + "</button></li>";
          }).join("") + "</ul>";
        DAUI.modal({
          title: "Pilih proyek aktif", body: body, dismiss: null, buttons: [{ label: "Tutup", value: null }],
          onOpen: function (wrap, close) {
            wrap.addEventListener("click", function (e) {
              var b = e.target.closest && e.target.closest(".pp-item");
              if (!b) return;
              var v = b.getAttribute("data-v");
              close(v);
              if (v !== sel.value) { sel.value = v; sel.dispatchEvent(new Event("change")); }
            });
            var f = wrap.querySelector(".pp-filter");
            if (f) f.addEventListener("input", function () {
              var q = f.value.trim().toLowerCase();
              Array.prototype.forEach.call(wrap.querySelectorAll(".pp-list li"), function (li) { li.hidden = q && li.textContent.toLowerCase().indexOf(q) < 0; });
            });
            var cur = wrap.querySelector(".pp-item[aria-current]");
            if (cur) setTimeout(function () { cur.focus(); }, 0);
          }
        });
      });
    }
    if (sel) {
      renderProjectSelect();
      initProjectPicker();
      if (window.DAStore && DAStore.on) DAStore.on("projects", renderProjectSelect);
      sel.addEventListener("change", async function () {
        var from = window.DAStore ? DAStore.current() : load(K.project, "");
        var to = sel.value;
        window.dispatchEvent(new CustomEvent("da:before-project-switch", { detail: { from: from, to: to } }));
        if (window.DAStore) DAStore.setCurrent(to); else save(K.project, to);
        audit(s.username, to ? "Ganti proyek aktif" : "Masuk mode perusahaan", to || "-");
        if (window.DAStore && DAStore.flushPending) {
          try { await Promise.race([DAStore.flushPending(), new Promise(function (r) { setTimeout(r, 400); })]); } catch (e) {}
        }
        /* Mode perusahaan dari halaman proyek → Dashboard perusahaan. Memilih proyek dari halaman perusahaan → Dashboard proyek.
           Selain itu tetap di halaman yang sama. */
        var scope = document.body.getAttribute("data-scope");
        if (!to && scope === "proyek") window.location.href = base() + "dashboard/";
        else if (to && scope === "perusahaan" && !from) window.location.href = base() + "proyek/dashboard/";
        else window.location.href = window.location.pathname + window.location.search;
      });
    }
    $all("[data-add-project]").forEach(function (el) { el.hidden = rank(s.tier) > rank("Head"); });

    // Dashboard: akun menunggu persetujuan CEO
    renderDashPendingUsers(s);
    if (window.DAStore && DAStore.on) {
      DAStore.on("users", function () { renderDashPendingUsers(s); });
      DAStore.on("sync", function () { renderDashPendingUsers(s); });
    }

    var out = $("#logout");
    if (out) out.addEventListener("click", doLogout);
    return s;
  }
  /* ---------- Sidebar: grup, daftar proyek, & atur urutan drag-and-move per user ---------- */
  var NAV_PREFIX = "da_nav:", NAV_ORDER_PREFIX = "portal_nav_order:", NAV_MAX_PROJ = 5, NAV_FILTER_MIN = 8;
  var DRAG_GRIP_SVG = '<svg viewBox="0 0 16 16" width="12" height="12" fill="currentColor" aria-hidden="true"><circle cx="5.5" cy="3.5" r="1.2"/><circle cx="10.5" cy="3.5" r="1.2"/><circle cx="5.5" cy="8" r="1.2"/><circle cx="10.5" cy="8" r="1.2"/><circle cx="5.5" cy="12.5" r="1.2"/><circle cx="10.5" cy="12.5" r="1.2"/></svg>';
  function navGet(k, def) { try { var v = localStorage.getItem(NAV_PREFIX + k); return v === null ? def : v === "1"; } catch (e) { return def; } }
  function navSet(k, v) { try { localStorage.setItem(NAV_PREFIX + k, v ? "1" : "0"); } catch (e) {} }
  function navKeyFromHref(href) {
    return String(href || "").split(/[?#]/)[0].replace(/^(?:\.\.?\/)+/, "").replace(/^\/+/, "");
  }
  function navBtn(cls, expanded, controls) {
    var b = document.createElement("button");
    b.type = "button"; b.className = cls;
    b.setAttribute("aria-expanded", expanded ? "true" : "false");
    if (controls) b.setAttribute("aria-controls", controls);
    return b;
  }
  function makeGrip() {
    var g = document.createElement("span");
    g.className = "navdrag";
    g.setAttribute("aria-hidden", "true");
    g.title = "Seret untuk mengatur urutan (Alt+↑/↓)";
    g.innerHTML = DRAG_GRIP_SVG;
    return g;
  }
  function initSidenav(s) {
    var nav = $(".sidenav ul");
    if (!nav) return;
    /* Halaman proyek: grup Proyek + proyek aktif dipaksa terbuka pada render ini (preferensi tersimpan tidak ditimpa) */
    var forceProj = document.body.getAttribute("data-scope") === "proyek";
    var heads = $all(".sidenav__group", nav);
    var coHead = heads.filter(function (h) { return h.getAttribute("data-navgroup") === "Perusahaan"; })[0];
    var prHead = heads.filter(function (h) { return h.getAttribute("data-navgroup") === "Proyek"; })[0];
    var seq = 0;
    function uid(p) { seq += 1; return "nav-" + p + "-" + seq; }

    /* ----- Preferensi urutan menu per pengguna (lokal + sinkron SQLite server) ----- */
    var userKey = String((s && s.username) || "anon").trim().toLowerCase();
    var lsOrderKey = NAV_ORDER_PREFIX + userKey;
    function normalizePref(o) {
      o = o && typeof o === "object" ? o : {};
      return {
        co: Array.isArray(o.co) ? o.co.filter(function (x) { return typeof x === "string" && x; }) : [],
        proj: Array.isArray(o.proj) ? o.proj.filter(function (x) { return typeof x === "string" && x; }) : [],
        projects: Array.isArray(o.projects) ? o.projects.filter(function (x) { return typeof x === "string" && x; }) : [],
        updatedAt: +o.updatedAt || 0
      };
    }
    var localPref = (function () {
      try { return normalizePref(JSON.parse(localStorage.getItem(lsOrderKey) || "{}")); } catch (e) { return normalizePref({}); }
    })();
    var srvPref = normalizePref(s && s.navOrder);
    var navPref = (srvPref.updatedAt > localPref.updatedAt) ? srvPref : localPref;
    if (srvPref.updatedAt > localPref.updatedAt) {
      try { localStorage.setItem(lsOrderKey, JSON.stringify(navPref)); } catch (e) {}
    }
    var syncTimer = null, resetBtn = null;
    function hasCustomOrder() {
      return !!(navPref.co.length || navPref.proj.length || navPref.projects.length);
    }
    function updateResetVis() {
      if (resetBtn) resetBtn.hidden = !hasCustomOrder();
    }
    function persistNavPref(patch, opts) {
      opts = opts || {};
      if (opts.reset) {
        navPref = { co: [], proj: [], projects: [], updatedAt: Date.now() };
      } else {
        navPref = normalizePref(Object.assign({}, navPref, patch || {}, { updatedAt: Date.now() }));
      }
      try { localStorage.setItem(lsOrderKey, JSON.stringify(navPref)); } catch (e) {}
      try {
        var curSess = JSON.parse(localStorage.getItem("da_session") || "null");
        if (curSess && sameUser(curSess.username, s.username)) {
          curSess.navOrder = opts.reset ? {} : navPref;
          localStorage.setItem("da_session", JSON.stringify(curSess));
        }
      } catch (e) {}
      updateResetVis();
      if (syncTimer) clearTimeout(syncTimer);
      syncTimer = setTimeout(function () {
        if (!getCsrf()) return;
        callServerAuth({ action: "save_nav_order", navOrder: opts.reset ? {} : navPref, csrf: getCsrf() }).catch(function () {});
      }, 250);
    }
    if (localPref.updatedAt > srvPref.updatedAt && hasCustomOrder() && getCsrf()) {
      setTimeout(function () {
        callServerAuth({ action: "save_nav_order", navOrder: navPref, csrf: getCsrf() }).catch(function () {});
      }, 600);
    }

    function sortByOrder(items, getKey, orderArr) {
      if (!orderArr || !orderArr.length) return items.slice();
      var rankMap = {};
      orderArr.forEach(function (k, i) { rankMap[k] = i; });
      return items.map(function (it, idx) {
        var k = getKey(it);
        return { it: it, r: Object.prototype.hasOwnProperty.call(rankMap, k) ? rankMap[k] : (10000 + idx) };
      }).sort(function (a, b) { return a.r - b.r; }).map(function (x) { return x.it; });
    }

    /* ----- Helper drag-and-move serbaguna (Desktop HTML5 DnD + Sentuh + Alt+↑/↓) ----- */
    function flashDropped(el) {
      if (!el) return;
      el.classList.remove("is-dropped");
      void el.offsetWidth;
      el.classList.add("is-dropped");
      setTimeout(function () { el.classList.remove("is-dropped"); }, 480);
    }
    function bindSortable(container, itemSelector, onReorder) {
      var dragEl = null, dropTarget = null, dropAfter = false;
      function getItems() {
        return Array.prototype.slice.call(container.querySelectorAll(itemSelector)).filter(function (el) {
          return !el.hidden && !el.hasAttribute("data-navtpl");
        });
      }
      function clearMarks() {
        container.querySelectorAll(".is-drop-before, .is-drop-after").forEach(function (n) {
          n.classList.remove("is-drop-before", "is-drop-after");
        });
      }
      function commitMove(src, target, after) {
        if (!src || !target || src === target) return;
        if (src.parentNode !== target.parentNode) return;
        if (after) target.parentNode.insertBefore(src, target.nextSibling);
        else target.parentNode.insertBefore(src, target);
        flashDropped(src);
        var keys = getItems().map(function (el) { return el.getAttribute("data-navkey"); }).filter(Boolean);
        onReorder(keys, src);
      }

      container.addEventListener("click", function (e) {
        if (e.target.closest && e.target.closest(".navdrag")) {
          e.preventDefault();
          e.stopPropagation();
        }
      });
      container.addEventListener("dragstart", function (e) {
        var item = e.target.closest ? e.target.closest(itemSelector) : null;
        if (!item || !container.contains(item) || item.parentNode !== container) return;
        e.stopPropagation();
        dragEl = item;
        item.classList.add("is-dragging");
        try { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", item.getAttribute("data-navkey") || "nav"); } catch (err) {}
      });
      container.addEventListener("dragover", function (e) {
        if (!dragEl) return;
        var target = e.target.closest ? e.target.closest(itemSelector) : null;
        if (!target || target === dragEl || target.parentNode !== dragEl.parentNode) return;
        e.preventDefault();
        e.stopPropagation();
        try { e.dataTransfer.dropEffect = "move"; } catch (err) {}
        var r = target.getBoundingClientRect();
        var after = e.clientY > r.top + r.height / 2;
        if (dropTarget !== target || dropAfter !== after) {
          clearMarks();
          dropTarget = target;
          dropAfter = after;
          target.classList.add(after ? "is-drop-after" : "is-drop-before");
        }
      });
      container.addEventListener("dragleave", function (e) {
        if (!dragEl) return;
        if (!container.contains(e.relatedTarget)) { clearMarks(); dropTarget = null; }
      });
      container.addEventListener("drop", function (e) {
        if (!dragEl) return;
        var target = dropTarget || (e.target.closest ? e.target.closest(itemSelector) : null);
        e.preventDefault();
        e.stopPropagation();
        clearMarks();
        if (target && target !== dragEl && target.parentNode === dragEl.parentNode) {
          commitMove(dragEl, target, dropAfter);
        }
        dragEl.classList.remove("is-dragging");
        dragEl = null; dropTarget = null;
      });
      container.addEventListener("dragend", function (e) {
        if (!dragEl) return;
        e.stopPropagation();
        clearMarks();
        dragEl.classList.remove("is-dragging");
        dragEl = null; dropTarget = null;
      });

      // Touch drag langsung dari gagang .navdrag (nyaman di ponsel / tablet tanpa ganggu scroll)
      var tSrc = null, tTarget = null, tAfter = false;
      container.addEventListener("touchstart", function (e) {
        var grip = e.target.closest ? e.target.closest(".navdrag") : null;
        if (!grip || e.touches.length !== 1) return;
        var item = grip.closest(itemSelector);
        if (!item || item.parentNode !== container) return;
        e.stopPropagation();
        tSrc = item; tTarget = null; tAfter = false;
        item.classList.add("is-dragging");
      }, { passive: true });
      container.addEventListener("touchmove", function (e) {
        if (!tSrc || e.touches.length !== 1) return;
        e.preventDefault();
        e.stopPropagation();
        var y = e.touches[0].clientY;
        var items = getItems();
        var hit = null, after = false;
        for (var i = 0; i < items.length; i++) {
          var r = items[i].getBoundingClientRect();
          if (y >= r.top && y <= r.bottom) { hit = items[i]; after = y > r.top + r.height / 2; break; }
        }
        if (hit && hit !== tSrc && hit.parentNode === tSrc.parentNode) {
          if (tTarget !== hit || tAfter !== after) {
            clearMarks();
            tTarget = hit; tAfter = after;
            hit.classList.add(after ? "is-drop-after" : "is-drop-before");
          }
        }
      }, { passive: false });
      var finishTouch = function (e) {
        if (!tSrc) return;
        if (e && e.stopPropagation) e.stopPropagation();
        clearMarks();
        if (tTarget && tTarget !== tSrc) commitMove(tSrc, tTarget, tAfter);
        tSrc.classList.remove("is-dragging");
        tSrc = null; tTarget = null;
      };
      container.addEventListener("touchend", finishTouch, { passive: true });
      container.addEventListener("touchcancel", finishTouch, { passive: true });

      // Keyboard Alt+↑ / Alt+↓ saat fokus di item menu
      container.addEventListener("keydown", function (e) {
        if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
        var item = e.target.closest ? e.target.closest(itemSelector) : null;
        if (!item || item.parentNode !== container) return;
        var items = getItems(), idx = items.indexOf(item);
        if (idx < 0) return;
        var nextIdx = e.key === "ArrowUp" ? idx - 1 : idx + 1;
        if (nextIdx < 0 || nextIdx >= items.length) return;
        e.preventDefault();
        e.stopPropagation();
        var focusEl = document.activeElement;
        commitMove(item, items[nextIdx], e.key === "ArrowDown");
        if (focusEl && focusEl.focus) try { focusEl.focus(); } catch (err) {}
      });
    }

    /* Judul grup menjadi tombol lipat */
    function makeGroupBtn(head, key) {
      var kids = Array.prototype.slice.call(head.childNodes);
      var b = navBtn("navgrp__btn", !navGet("grp:" + key, false));
      kids.forEach(function (n) { b.appendChild(n); });
      var ch = document.createElement("span"); ch.className = "navchev"; ch.setAttribute("aria-hidden", "true");
      b.appendChild(ch);
      head.appendChild(b);
      return b;
    }

    /* ----- Sakelar Konteks [ Kantor | Proyek ] + Mode Ringkas / Lengkap ----- */
    var sideEl = $(".sidenav");
    var pageScope = document.body.getAttribute("data-scope") === "proyek" ? "proyek" : "perusahaan";
    var compactKey = "da_nav_compact:" + String(s.username || "_").toLowerCase();
    var isCompact = false;
    try { isCompact = localStorage.getItem(compactKey) === "1"; } catch (e) {}
    var coMoreOpen = false, projMoreOpen = false, subMoreOpen = false;
    function normNavKey(k) { return String(k || "").replace(/\/+$/, ""); }
    var CO_CORE = ["dashboard", "proyek", "perusahaan/klien", "crm", "perusahaan/finance", "perusahaan/pengadaan"];
    var PR_CORE = ["proyek/dashboard", "perencanaan", "konstruksi", "pengadaan", "finance", "serah-terima"];
    var SUB_ADV = [
      "perencanaan/ahsp", "perencanaan/dhsp", "perencanaan/harga", "perencanaan/teknik", "perencanaan/pengawasan", "perencanaan/dokumen",
      "konstruksi/bulanan", "konstruksi/rapl", "konstruksi/inspeksi", "konstruksi/ncr", "konstruksi/perubahan", "konstruksi/berita-acara",
      "finance/billing", "finance/pajak", "finance/kas-kecil", "finance/laporan"
    ];

    /* ----- Perusahaan (semua menu tampil + drag & move + mode ringkas) ----- */
    var coBtn = null, coItems = [], coDefaultOrder = [], coMoreLi = null;
    if (coHead) {
      coBtn = makeGroupBtn(coHead, "Perusahaan");
      for (var n = coHead.nextElementSibling; n && !n.classList.contains("sidenav__group"); n = n.nextElementSibling) {
        var coLink = n.querySelector && n.querySelector("a[data-deck]");
        if (coLink && !n.hidden) {
          var k = navKeyFromHref(coLink.getAttribute("href"));
          n.classList.add("navitem--co");
          n.setAttribute("data-navkey", k);
          n.setAttribute("draggable", "true");
          coLink.setAttribute("draggable", "false");
          if (!coLink.querySelector(".navdrag")) coLink.appendChild(makeGrip());
          coItems.push(n);
          coDefaultOrder.push(k);
        }
      }
      coItems.forEach(function (li) { if (!li.id) li.id = uid("co"); });
      // Terapkan urutan tersimpan pengguna untuk menu Perusahaan
      if (navPref.co.length && coItems.length > 1) {
        coItems = sortByOrder(coItems, function (li) { return li.getAttribute("data-navkey"); }, navPref.co);
        var anchor = coHead;
        coItems.forEach(function (li) { anchor.insertAdjacentElement("afterend", li); anchor = li; });
      }
      bindSortable(nav, "li.navitem--co", function (keys) {
        coItems = keys.map(function (k) { return nav.querySelector('li.navitem--co[data-navkey="' + k + '"]'); }).filter(Boolean);
        persistNavPref({ co: keys });
      });
      coMoreLi = document.createElement("li");
      coMoreLi.className = "navcompact-more";
      coMoreLi.hidden = true;
      var coMoreBtn = navBtn("navmore__btn", false);
      coMoreBtn.addEventListener("click", function () { coMoreOpen = !coMoreOpen; renderCo(); });
      coMoreLi.appendChild(coMoreBtn);
      var lastCo = coItems.length ? coItems[coItems.length - 1] : coHead;
      lastCo.insertAdjacentElement("afterend", coMoreLi);
    }

    var activeScope = pageScope;
    var hasCo = coItems.length > 0;

    function renderCo() {
      if (!coHead) return;
      var inScope = !hasBothScopes || activeScope === "perusahaan";
      coHead.hidden = !inScope || hasBothScopes;
      var gOpen = hasBothScopes ? inScope : !navGet("grp:Perusahaan", false);
      if (coBtn) coBtn.setAttribute("aria-expanded", gOpen ? "true" : "false");
      var hiddenExtra = 0;
      coItems.forEach(function (li) {
        var key = normNavKey(li.getAttribute("data-navkey"));
        var cur = !!li.querySelector('a[aria-current="page"]');
        var adv = isCompact && !coMoreOpen && !cur && CO_CORE.indexOf(key) < 0;
        var hide = !gOpen || adv;
        if (gOpen && adv) hiddenExtra++;
        li.hidden = hide;
        if (hide) li.setAttribute("data-navfold", ""); else li.removeAttribute("data-navfold");
      });
      if (coMoreLi) {
        var b = coMoreLi.querySelector("button");
        var showMore = gOpen && isCompact && (hiddenExtra > 0 || coMoreOpen);
        coMoreLi.hidden = !showMore;
        if (b && showMore) {
          b.setAttribute("aria-expanded", coMoreOpen ? "true" : "false");
          b.textContent = coMoreOpen ? "Sembunyikan menu lanjutan" : "Lainnya (" + hiddenExtra + " menu)";
        }
      }
    }
    if (coBtn) coBtn.addEventListener("click", function () { navSet("grp:Perusahaan", navGet("grp:Perusahaan", false) ? false : true); renderCo(); });

    /* ----- Proyek (proyek & sub-menu proyek dapat di-drag & move per pengguna + mode ringkas) ----- */
    var tplDefault = [], tpl = [], renderProjects = null, wrap = null;
    if (prHead) {
      var prBtn = makeGroupBtn(prHead, "Proyek");
      for (var m = prHead.nextElementSibling; m; m = m.nextElementSibling) {
        var a = m.querySelector && m.querySelector("a[data-deck]");
        if (a) {
          var ic = a.querySelector("svg.navico");
          var tk = navKeyFromHref(a.getAttribute("href"));
          tplDefault.push({ key: tk, label: a.textContent.trim(), ico: ic ? ic.outerHTML : "", href: a.getAttribute("href"), current: a.getAttribute("aria-current") === "page", visible: !m.hidden });
          m.hidden = true; m.setAttribute("data-navtpl", "");
        }
      }
      tplDefault = tplDefault.filter(function (t) { return t.visible; });
      tpl = sortByOrder(tplDefault, function (t) { return t.key; }, navPref.proj);
      if (tpl.length) {
        wrap = document.createElement("li"); wrap.className = "navprojects"; wrap.id = uid("pr");
        var list = document.createElement("ul"); list.className = "navprojects__list";
        var ctl = document.createElement("div"); ctl.className = "navprojects__ctl";
        wrap.appendChild(list); wrap.appendChild(ctl);
        nav.appendChild(wrap);
        prBtn.setAttribute("aria-controls", wrap.id);
        var query = "", showAll = false, filterEl = null;

        function visibleProjects() {
          var curP = window.DAStore ? DAStore.current() : "";
          var all = PROJ().filter(function (p) {
            return s.tier === "CEO" || !s.projects || !s.projects.length || s.projects.indexOf(p.code) >= 0 || sameUser(p.createdBy, s.username) || p.code === curP;
          });
          var ordered;
          if (navPref.projects.length) {
            ordered = sortByOrder(all, function (p) { return p.code; }, navPref.projects);
          } else {
            var act = all.filter(function (p) { return p.code === curP; });
            var rest = all.filter(function (p) { return p.code !== curP; });
            var live = rest.filter(function (p) { return p.status !== "arsip"; });
            var arch = rest.filter(function (p) { return p.status === "arsip"; });
            ordered = act.concat(live, arch);
          }
          return { cur: curP, list: ordered };
        }
        function shortName(p) { var n = String(p.name || ""); return n.length > 28 ? n.slice(0, 27) + "…" : n; }

        bindSortable(list, "li.navproj", function (keys) {
          var allCodes = visibleProjects().list.map(function (p) { return p.code; });
          var rest = allCodes.filter(function (c) { return keys.indexOf(c) < 0; });
          persistNavPref({ projects: keys.concat(rest) });
        });

        renderProjects = function () {
          var inScope = !hasBothScopes || activeScope === "proyek";
          prHead.hidden = !inScope || hasBothScopes;
          var v = visibleProjects(), curP = v.cur, arr = v.list;
          var q = query.trim().toLowerCase();
          var matched = q ? arr.filter(function (p) { return (p.code + " " + p.name).toLowerCase().indexOf(q) >= 0; }) : arr;
          var open = hasBothScopes ? inScope : (forceProj || !navGet("grp:Proyek", false));
          prBtn.setAttribute("aria-expanded", open ? "true" : "false");
          wrap.hidden = !open; wrap.setAttribute("data-navfold", "");
          if (!open) return;
          var shown = matched, hiddenN = 0;
          if (!q && !showAll && arr.length > NAV_MAX_PROJ) {
            shown = arr.slice(0, NAV_MAX_PROJ); hiddenN = arr.length - NAV_MAX_PROJ;
          }
          list.textContent = "";
          shown.forEach(function (p) {
            var isCur = p.code === curP, arch = p.status === "arsip";
            var exp = (forceProj && isCur) || navGet("proj:" + p.code, isCur) || (!!q && matched.length === 1);
            var li = document.createElement("li"); li.className = "navproj" + (isCur ? " is-active" : "") + (arch ? " is-arsip" : "");
            li.setAttribute("data-navkey", p.code);
            li.setAttribute("draggable", "true");
            var id = uid("ps");
            var b = navBtn("navproj__head", exp, id);
            b.setAttribute("draggable", "false");
            var dot = document.createElement("span"); dot.className = "navproj__dot"; dot.setAttribute("aria-hidden", "true");
            var code = document.createElement("span"); code.className = "navproj__code"; code.textContent = p.code;
            var nm = document.createElement("span"); nm.className = "navproj__name"; nm.textContent = shortName(p);
            b.appendChild(dot); b.appendChild(code); b.appendChild(nm);
            if (isCur || arch) {
              var tag = document.createElement("span"); tag.className = "navproj__tag"; tag.textContent = isCur ? "aktif" : "arsip"; b.appendChild(tag);
            }
            b.appendChild(makeGrip());
            var ch = document.createElement("span"); ch.className = "navchev"; ch.setAttribute("aria-hidden", "true"); b.appendChild(ch);
            var ul = document.createElement("ul"); ul.className = "navproj__secs"; ul.id = id; ul.hidden = !exp;
            if (!isCur) ul.setAttribute("data-navfold", "");
            var hiddenSecs = 0;
            tpl.forEach(function (t) {
              var l = document.createElement("li"), a = document.createElement("a");
              l.className = "navitem--proj";
              l.setAttribute("data-navkey", t.key);
              l.setAttribute("draggable", "true");
              a.href = t.href;
              a.setAttribute("draggable", "false");
              if (t.ico) a.innerHTML = t.ico;
              var sp = document.createElement("span"); sp.textContent = t.label; a.appendChild(sp);
              a.appendChild(makeGrip());
              if (isCur && t.current) a.setAttribute("aria-current", "page");
              if (!isCur) {
                a.setAttribute("data-proj", p.code);
                /* ?proyek= sejak render agar klik tengah / buka di tab baru juga memilih proyek ini */
                try { var u0 = new URL(a.href, window.location.href); u0.searchParams.set("proyek", p.code); a.href = u0.pathname + u0.search + u0.hash; } catch (e) {}
              }
              if (isCompact && !projMoreOpen && !(isCur && t.current) && PR_CORE.indexOf(normNavKey(t.key)) < 0) {
                l.hidden = true;
                hiddenSecs++;
              }
              l.appendChild(a); ul.appendChild(l);
            });
            if (isCompact && (hiddenSecs > 0 || projMoreOpen)) {
              var ml = document.createElement("li"), mb2 = navBtn("navmore__btn", projMoreOpen);
              ml.className = "navcompact-more";
              mb2.textContent = projMoreOpen ? "Sembunyikan menu lanjutan" : "Lainnya (" + hiddenSecs + " menu)";
              mb2.addEventListener("click", function () { projMoreOpen = !projMoreOpen; renderProjects(); });
              ml.appendChild(mb2); ul.appendChild(ml);
            }
            bindSortable(ul, "li.navitem--proj", function (keys) {
              tpl = sortByOrder(tplDefault, function (t) { return t.key; }, keys);
              persistNavPref({ proj: keys });
              // Sinkronkan urutan sub-menu ke seluruh proyek lain di sidebar
              $all(".navproj__secs", list).forEach(function (otherUl) {
                if (otherUl === ul) return;
                keys.forEach(function (k) {
                  var match = otherUl.querySelector('li.navitem--proj[data-navkey="' + k + '"]');
                  if (match) otherUl.appendChild(match);
                });
              });
            });
            b.addEventListener("click", function () {
              var now = b.getAttribute("aria-expanded") !== "true";
              b.setAttribute("aria-expanded", now ? "true" : "false"); ul.hidden = !now; navSet("proj:" + p.code, now);
              if (isCur) forceProj = false;
            });
            li.appendChild(b); li.appendChild(ul); list.appendChild(li);
          });
          if (!matched.length) {
            var e = document.createElement("li"); e.className = "navprojects__empty"; e.textContent = "Tidak ada proyek yang cocok."; list.appendChild(e);
          }
          /* filter + tombol tampilkan lebih banyak (khusus proyek jika > 5) */
          if (arr.length > NAV_FILTER_MIN && !filterEl) {
            filterEl = document.createElement("input"); filterEl.type = "search"; filterEl.className = "navprojects__filter";
            filterEl.placeholder = "Cari proyek…"; filterEl.setAttribute("aria-label", "Cari proyek");
            filterEl.addEventListener("input", function () { query = filterEl.value; renderProjects(); filterEl.focus(); });
            ctl.insertBefore(filterEl, ctl.firstChild);
          }
          var mb = ctl.querySelector(".navmore__btn");
          if (!mb && arr.length > NAV_MAX_PROJ) {
            mb = navBtn("navmore__btn", false, wrap.id);
            mb.addEventListener("click", function () { showAll = !showAll; navSet("proj:more", showAll); renderProjects(); });
            ctl.appendChild(mb);
          }
          if (mb) {
            mb.hidden = !!q || arr.length <= NAV_MAX_PROJ;
            mb.setAttribute("aria-expanded", showAll ? "true" : "false");
            mb.textContent = showAll ? "Tampilkan lebih sedikit" : "Tampilkan " + (hiddenN || (arr.length - NAV_MAX_PROJ)) + " proyek lainnya";
          }
        };
        showAll = navGet("proj:more", false);
        prBtn.addEventListener("click", function () { forceProj = false; navSet("grp:Proyek", navGet("grp:Proyek", false) ? false : true); renderProjects(); });
        /* klik bagian proyek lain: jadikan proyek aktif lalu pindah */
        wrap.addEventListener("click", function (ev) {
          var a = ev.target.closest && ev.target.closest("a[data-proj]");
          if (!a || !window.DAStore) return;
          var to = a.getAttribute("data-proj"), from = DAStore.current();
          if (to === from) return;
          var plain = ev.button === 0 && !ev.metaKey && !ev.ctrlKey && !ev.shiftKey && !ev.altKey;
          if (!plain) {
            try {
              var u = new URL(a.href, window.location.href);
              u.searchParams.set("proyek", to);
              a.href = u.pathname + u.search + u.hash;
            } catch (e) {}
            return;
          }
          ev.preventDefault();
          window.dispatchEvent(new CustomEvent("da:before-project-switch", { detail: { from: from, to: to } }));
          DAStore.setCurrent(to);
          audit(s.username, "Ganti proyek aktif", to);
          var href = a.href, go = function () { window.location.href = href; };
          if (DAStore.flushPending) {
            try { Promise.race([DAStore.flushPending(), new Promise(function (r) { setTimeout(r, 400); })]).then(go, go); } catch (e) { go(); }
          } else go();
        });
        if (window.DAStore && DAStore.on) {
          DAStore.on("projects", renderProjects);
          DAStore.on("project", function () { renderProjects(); });
        }
      }
    }

    var hasProj = tpl.length > 0;
    var hasBothScopes = hasCo && hasProj;
    if (!hasCo && hasProj) activeScope = "proyek";
    if (hasCo && !hasProj) activeScope = "perusahaan";

    /* Sakelar [ Kantor | Proyek ] di puncak sidebar bila user punya akses kedua ruang kerja */
    var scopeTabs = [];
    if (sideEl && hasBothScopes && !sideEl.querySelector(".navscope")) {
      var sw = document.createElement("div");
      sw.className = "navscope";
      sw.setAttribute("role", "tablist");
      sw.setAttribute("aria-label", "Ruang kerja portal");
      [["perusahaan", "Kantor"], ["proyek", "Proyek"]].forEach(function (pair) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "navscope__btn";
        b.setAttribute("role", "tab");
        b.setAttribute("data-navscope", pair[0]);
        b.textContent = pair[1];
        b.addEventListener("click", function () {
          if (activeScope === pair[0]) return;
          activeScope = pair[0];
          syncScopeUI();
        });
        sw.appendChild(b);
        scopeTabs.push(b);
      });
      sideEl.insertBefore(sw, nav);
    }

    /* Ringkas sub-tab (.subnav) yang terlalu panjang (12-13 tab) saat Mode Ringkas aktif */
    function renderSubnavCompact() {
      var sn = document.querySelector(".subnav ul");
      if (!sn) return;
      var items = Array.prototype.slice.call(sn.querySelectorAll("li:not(.subnav__moreli)"));
      var moreLi = sn.querySelector(".subnav__moreli");
      var hiddenCnt = 0;
      items.forEach(function (li) {
        var a = li.querySelector("a[href]");
        if (!a) return;
        var k = normNavKey(navKeyFromHref(a.getAttribute("href")));
        var isCur = a.getAttribute("aria-current") === "page";
        var adv = isCompact && !subMoreOpen && !isCur && SUB_ADV.indexOf(k) >= 0;
        li.hidden = adv;
        if (adv) hiddenCnt++;
      });
      if (isCompact && (hiddenCnt > 0 || subMoreOpen)) {
        if (!moreLi) {
          moreLi = document.createElement("li");
          moreLi.className = "subnav__moreli";
          var mb = document.createElement("button");
          mb.type = "button";
          mb.className = "subnav__more";
          mb.addEventListener("click", function () { subMoreOpen = !subMoreOpen; renderSubnavCompact(); });
          moreLi.appendChild(mb);
          sn.appendChild(moreLi);
        }
        var btn = moreLi.querySelector("button");
        moreLi.hidden = false;
        btn.setAttribute("aria-expanded", subMoreOpen ? "true" : "false");
        btn.textContent = subMoreOpen ? "Ringkas" : "+" + hiddenCnt + " lanjutan";
      } else if (moreLi) {
        moreLi.hidden = true;
      }
    }

    function syncScopeUI() {
      scopeTabs.forEach(function (b) {
        var on = b.getAttribute("data-navscope") === activeScope;
        b.setAttribute("aria-selected", on ? "true" : "false");
        b.classList.toggle("is-active", on);
      });
      renderCo();
      if (renderProjects) renderProjects();
      renderSubnavCompact();
    }
    syncScopeUI();

    /* Tombol Mode Ringkas / Lengkap di kaki sidebar (persisted per pengguna) */
    if (sideEl && !sideEl.querySelector(".navmode")) {
      var modeBtn = document.createElement("button");
      modeBtn.type = "button";
      modeBtn.className = "navmode";
      modeBtn.setAttribute("aria-pressed", isCompact ? "true" : "false");
      function paintModeBtn() {
        modeBtn.setAttribute("aria-pressed", isCompact ? "true" : "false");
        modeBtn.classList.toggle("is-on", isCompact);
        modeBtn.innerHTML = '<span class="navmode__txt">Mode ringkas</span><span class="navmode__pill" aria-hidden="true">' + (isCompact ? "Aktif" : "Nonaktif") + "</span>";
        modeBtn.title = isCompact ? "Menampilkan menu & tab inti harian saja (klik untuk Mode Lengkap)" : "Sembunyikan menu & sub-tab lanjutan agar lebih fokus harian";
      }
      paintModeBtn();
      modeBtn.addEventListener("click", function () {
        isCompact = !isCompact;
        coMoreOpen = false; projMoreOpen = false; subMoreOpen = false;
        try { localStorage.setItem(compactKey, isCompact ? "1" : "0"); } catch (e) {}
        paintModeBtn();
        syncScopeUI();
        if (window.DAUI && DAUI.toast) DAUI.toast(isCompact ? "Mode ringkas aktif — menu lanjutan dirapikan." : "Mode lengkap aktif — semua menu ditampilkan.", "info", { ms: 2200 });
      });
      var verEl = sideEl.querySelector(".sidenav__ver");
      sideEl.insertBefore(modeBtn, verEl || null);
    }

    /* Tombol kembalikan urutan bawaan (hanya tampil bila user sudah menggeser menu) */
    if (sideEl && !sideEl.querySelector(".navreset")) {
      resetBtn = document.createElement("button");
      resetBtn.type = "button";
      resetBtn.className = "navreset";
      resetBtn.textContent = "Kembalikan urutan bawaan";
      resetBtn.hidden = !hasCustomOrder();
      resetBtn.addEventListener("click", function () {
        persistNavPref({}, { reset: true });
        if (coHead && coDefaultOrder.length) {
          coItems = sortByOrder(coItems, function (li) { return li.getAttribute("data-navkey"); }, coDefaultOrder);
          var anc = coHead;
          coItems.forEach(function (li) { anc.insertAdjacentElement("afterend", li); anc = li; });
        }
        tpl = tplDefault.slice();
        syncScopeUI();
        if (window.DAUI && DAUI.toast) DAUI.toast("Urutan menu dikembalikan ke bawaan.", "ok", { ms: 2200 });
      });
      var verEl2 = sideEl.querySelector(".sidenav__ver");
      sideEl.insertBefore(resetBtn, verEl2 || null);
    }

    try {   // initShell berjalan async setelah ui.js: gulir ke tautan aktif yang terlihat setelah render
      var act = document.querySelector(".sidenav li:not([hidden]):not([data-navtpl]) a[aria-current='page']");
      if (act && act.scrollIntoView) act.scrollIntoView({ block: "nearest", inline: "nearest" });
    } catch (e) {}
  }
  /* ---------- Ponsel: laci menu + bilah tab bawah (gaya di assets/css/nav.css) ---------- */
  function initMobileNav() {
    var side = $(".sidenav"), bar = $(".topbar");
    if (!side || !bar || $(".navtoggle")) return;
    if (!side.id) side.id = "menu-utama";
    var dash = $('.sidenav a[data-deck][href$="dashboard/"]:not([href*="proyek/"])');
    var root = dash ? dash.getAttribute("href").replace(/dashboard\/$/, "") : base();
    var path = location.pathname;
    function svg(d) { return '<svg class="mtabs__ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + d + "</svg>"; }
    var ICO = {
      home: svg('<path d="M4 11l8-6 8 6"/><path d="M6 10v9h12v-9"/>'),
      proj: svg('<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 10h16M10 10v10"/>'),
      field: svg('<path d="M12 3v3M5 12H3M21 12h-2M6.3 6.3L5 5M17.7 6.3L19 5"/><circle cx="12" cy="13" r="5"/>'),
      menu: svg('<path d="M4 7h16M4 12h16M4 17h16"/>')
    };
    function visible(sel) { var a = $(sel); return !!(a && !(a.parentElement && a.parentElement.hidden && !a.parentElement.hasAttribute("data-navtpl"))); }
    var tabs = [{ label: "Perusahaan", href: root + "dashboard/", ico: ICO.home, match: /\/portal\/dashboard\/$/ },
      { label: "Proyek", href: root + "proyek/dashboard/", ico: ICO.proj, match: /\/portal\/proyek\/dashboard\/$/ }];
    if (visible('.sidenav a[data-deck="D4"]')) tabs.push({ label: "Lapangan", href: root + "konstruksi/lapangan/", ico: ICO.field, match: /\/portal\/konstruksi\/lapangan\/$/ });

    var tb = document.createElement("nav"); tb.className = "mtabs"; tb.setAttribute("aria-label", "Navigasi cepat");
    tabs.forEach(function (t) {
      var a = document.createElement("a"); a.href = t.href; a.innerHTML = t.ico;
      var sp = document.createElement("span"); sp.textContent = t.label; a.appendChild(sp);
      if (t.match.test(path)) a.setAttribute("aria-current", "page");
      tb.appendChild(a);
    });
    var mb = document.createElement("button"); mb.type = "button"; mb.innerHTML = ICO.menu;
    var ml = document.createElement("span"); ml.textContent = "Menu"; mb.appendChild(ml);
    mb.setAttribute("aria-controls", side.id); mb.setAttribute("aria-expanded", "false");
    tb.appendChild(mb);
    document.body.appendChild(tb);

    var tg = document.createElement("button"); tg.type = "button"; tg.className = "navtoggle";
    tg.setAttribute("aria-controls", side.id); tg.setAttribute("aria-expanded", "false"); tg.setAttribute("aria-label", "Buka menu");
    tg.innerHTML = '<span class="navtoggle__bars" aria-hidden="true"></span>';
    bar.insertBefore(tg, bar.firstChild);

    var head = document.createElement("div"); head.className = "sidenav__drawerhead";
    var ht = document.createElement("span"); ht.textContent = "Menu";
    var cl = document.createElement("button"); cl.type = "button"; cl.className = "sidenav__close"; cl.setAttribute("aria-label", "Tutup menu"); cl.textContent = "×";
    head.appendChild(ht); head.appendChild(cl); side.insertBefore(head, side.firstChild);
    var scrim = document.createElement("div"); scrim.className = "navscrim"; scrim.setAttribute("aria-hidden", "true");
    document.body.appendChild(scrim);

    var opener = null;
    function setOpen(open, from) {
      document.body.classList.toggle("nav-open", open);
      $all("main, .content").forEach(function (m) { if (open) m.setAttribute("inert", ""); else m.removeAttribute("inert"); });
      [tg, mb].forEach(function (b) { b.setAttribute("aria-expanded", open ? "true" : "false"); });
      if (open) {
        opener = from || tg;
        var cur = side.querySelector("li:not([hidden]):not([data-navtpl]) a[aria-current='page']") || cl;
        setTimeout(function () { try { cur.focus({ preventScroll: true }); cur.scrollIntoView({ block: "center" }); } catch (e) {} }, 60);
      } else if (opener) { try { opener.focus(); } catch (e) {} opener = null; }
    }
    tg.addEventListener("click", function () { setOpen(!document.body.classList.contains("nav-open"), tg); });
    mb.addEventListener("click", function () { setOpen(!document.body.classList.contains("nav-open"), mb); });
    cl.addEventListener("click", function () { setOpen(false); });
    scrim.addEventListener("click", function () { setOpen(false); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && document.body.classList.contains("nav-open")) setOpen(false); });
    side.addEventListener("click", function (e) { if (e.target.closest && e.target.closest("a[href]")) setOpen(false); });
    var mq = window.matchMedia ? window.matchMedia("(min-width: 861px)") : null;
    if (mq && mq.addEventListener) mq.addEventListener("change", function (e) { if (e.matches) setOpen(false); });
  }
  function setActiveProject(code) {
    var p = code ? PROJ().filter(function (x) { return x.code === code; })[0] : null;
    $all("[data-active-project]").forEach(function (el) { el.textContent = p ? p.code + " · " + p.name : "belum dipilih"; });
  }

  /* ---------- 10. Tab generik ---------- */
  function initTabs() {
    $all(".tabs").forEach(function (box) {
      var tabs = $all('[role="tab"]', box);
      tabs.forEach(function (tab, i) {
        tab.addEventListener("click", function () { select(i); });
        tab.addEventListener("keydown", function (e) {
          if (e.key === "ArrowRight") { select((i + 1) % tabs.length); tabs[(i + 1) % tabs.length].focus(); }
          if (e.key === "ArrowLeft") { select((i - 1 + tabs.length) % tabs.length); tabs[(i - 1 + tabs.length) % tabs.length].focus(); }
        });
      });
      function select(n) {
        tabs.forEach(function (t, j) {
          t.setAttribute("aria-selected", j === n ? "true" : "false");
          t.tabIndex = j === n ? 0 : -1;
          var panel = document.getElementById(t.getAttribute("aria-controls"));
          if (panel) panel.hidden = j !== n;
        });
      }
    });
  }

  /* ---------- 11. Form generik ---------- */
  function initDemoForms() {
    $all("form[data-demo]").forEach(function (f) {
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        show(f.querySelector(".form-msg"), f.getAttribute("data-demo") || "Tersimpan.", true);
      });
    });
  }

  /* ---------- 12. D11 Akses: akun & kasta (server-only via api/auth.php) ---------- */
  function initAccess(s) {
    var root = $("#akses-app");
    if (!root || !s) return;
    bindPasswordToggles(root);
    var isCEO = isCeoUser(s);
    $all("[data-ceo-only]").forEach(function (el) { el.hidden = !isCEO; });

    var serverUsers = getUsers();
    var tiers = creatableTiers(s);
    var form = $("#user-form");
    var msg = $("#user-msg");
    var pf = form && form.querySelector('input[name="projects"]');
    function renderProjectCheckboxes() {
      if (!form) return;
      var fs = form.querySelector("#user-projects") || (pf ? pf.closest("fieldset") : null);
      if (!fs) return;
      var checked = $all('input[name="projects"]:checked', fs).map(function (c) { return c.value; });
      var pl = PROJ();
      fs.innerHTML = "<legend>Akses proyek</legend>" + (pl.length ? pl.map(function (p) {
        return '<label class="check"><input type="checkbox" name="projects" value="' + esc(p.code) + '"' + (checked.indexOf(p.code) >= 0 ? " checked" : "") + '> ' + esc(p.code + " · " + p.name) + "</label>";
      }).join("") : '<p class="muted small">Belum ada proyek.</p>');
    }
    renderProjectCheckboxes();
    if (window.DAStore && DAStore.on) DAStore.on("projects", renderProjectCheckboxes);

    var twofaPolicy = "leaders";
    async function refreshServerUsers() {
      var srv = await callServerAuth({ action: "list_users", csrf: getCsrf() });
      if (srv && srv.serverAvailable && srv.data && srv.data.ok && Array.isArray(srv.data.users)) {
        serverUsers = srv.data.users.map(sanitizeUser).filter(Boolean);
        setUsers(serverUsers);
        if (srv.data.policy) { twofaPolicy = srv.data.policy; paintPolicy(); }
      }
      renderUsers();
      renderPending();
      renderAudit();
      return srv;
    }

    var headNoDiv = isHeadUser(s) && s.roleIsSystem !== false && !s.division;
    if (!tiers.length || headNoDiv) {
      $("#user-form-panel").hidden = true;
      if (headNoDiv && root && !$("#sec-headdiv-tip")) {
        var hd = document.createElement("p");
        hd.id = "sec-headdiv-tip";
        hd.className = "sec-tip";
        hd.textContent = "Divisi akun Anda belum diisi. Anda belum bisa mengajukan atau mengelola akun sampai CEO mengisi divisi Anda.";
        root.insertBefore(hd, root.firstChild);
      }
    } else {
      function dynamicRoleNames(includeAll) {
        var list = (window.DARoles && window.DARoles.list) ? window.DARoles.list() : [];
        if (list.length) {
          var filtered = list.filter(function (r) { return includeAll || Number(r.baseLevel) < 4; });
          if (filtered.length) return filtered.map(function (r) { return r.name; });
        }
        return tiers;
      }
      function isCeoTierName(name) {
        var list = (window.DARoles && window.DARoles.list) ? window.DARoles.list() : [];
        var hit = list.filter(function (r) { return String(r.name).toLowerCase() === String(name || "").toLowerCase(); })[0];
        if (hit) return Number(hit.baseLevel) >= 5;
        return String(name || "").toLowerCase() === "ceo";
      }
      function populateTierSelect() {
        var prev = form.tier.value;
        var names = dynamicRoleNames(isCEO);
        form.tier.innerHTML = names.map(function (t) { return '<option value="' + esc(t) + '">' + esc(t) + "</option>"; }).join("");
        if (prev && names.indexOf(prev) >= 0) form.tier.value = prev;
        syncDiv();
      }
      var myDivs = userDivisions(s);
      var openAddDivisionModal = function () {
        if (!window.DAUI) return;
        var deckOpts = [
          ["D1", "D1 · Data & Proyek"], ["D2", "D2 · CRM & Penawaran"], ["D3", "D3 · Perencanaan & RAB"],
          ["D4", "D4 · Konstruksi & Lapangan"], ["D5", "D5 · Pengadaan & PO"], ["D6", "D6 · Finance & Kas"],
          ["D7", "D7 · HR & Penggajian"], ["D8", "D8 · Administrasi"], ["D9", "D9 · Serah Terima"],
          ["D10", "D10 · Jurnal & CMS Web"]
        ];
        var body = '<div class="form" style="grid-template-columns:1fr">' +
          '<div class="field"><label for="add-div-name">Nama Divisi Baru</label><input id="add-div-name" type="text" maxlength="60" placeholder="Mis. Studio Lanskap, Riset & Inovasi"></div>' +
          '<fieldset class="field"><legend>Hak Akses Deck Default untuk Divisi Ini</legend>' +
          '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:6px">' +
          deckOpts.map(function (dk) {
            return '<label class="check"><input type="checkbox" data-add-deck="' + dk[0] + '"' + (dk[0] === "D10" ? " checked" : "") + '> ' + esc(dk[1]) + "</label>";
          }).join("") +
          '</div></fieldset><p id="add-div-err" class="form-msg form-msg--bad" hidden></p></div>';
        DAUI.modal({
          title: "Tambah Divisi Baru",
          wide: true,
          body: body,
          buttons: [
            { label: "Batal", value: false },
            { label: "Simpan Divisi", primary: true, value: async function (w, mbtn) {
              var nm = w.querySelector("#add-div-name").value.trim();
              var er = w.querySelector("#add-div-err");
              er.hidden = true;
              if (nm.length < 2) { er.textContent = "Nama divisi minimal 2 karakter."; er.hidden = false; return undefined; }
              var dks = Array.prototype.map.call(w.querySelectorAll("[data-add-deck]:checked"), function (c) { return c.getAttribute("data-add-deck"); });
              var done = busyBtn(mbtn, "Menyimpan…");
              var res = await addOrgOption("division", nm, dks);
              done();
              if (!res || !res.ok) { er.textContent = (res && res.message) || "Gagal menambahkan divisi."; er.hidden = false; return undefined; }
              if (window.DAUI) DAUI.toast(res.message || ("Divisi " + nm + " ditambahkan."), "ok");
              return true;
            } }
          ]
        });
      };

      var openAddJobRoleModal = function () {
        if (!window.DAUI) return;
        var body = '<div class="form" style="grid-template-columns:1fr">' +
          '<div class="field"><label for="add-role-name">Nama Role Pekerjaan Baru</label><input id="add-role-name" type="text" maxlength="60" placeholder="Mis. BIM Coordinator, Landscape Architect, Quantity Surveyor"></div>' +
          '<p id="add-role-err" class="form-msg form-msg--bad" hidden></p></div>';
        DAUI.modal({
          title: "Tambah Role Pekerjaan",
          body: body,
          buttons: [
            { label: "Batal", value: false },
            { label: "Simpan Role", primary: true, value: async function (w, mbtn) {
              var nm = w.querySelector("#add-role-name").value.trim();
              var er = w.querySelector("#add-role-err");
              er.hidden = true;
              if (nm.length < 2) { er.textContent = "Nama role pekerjaan minimal 2 karakter."; er.hidden = false; return undefined; }
              var done = busyBtn(mbtn, "Menyimpan…");
              var res = await addOrgOption("job_role", nm);
              done();
              if (!res || !res.ok) { er.textContent = (res && res.message) || "Gagal menambahkan role pekerjaan."; er.hidden = false; return undefined; }
              if (window.DAUI) DAUI.toast(res.message || ("Role " + nm + " ditambahkan."), "ok");
              return true;
            } }
          ]
        });
      };

      // Panel aksi cepat + Tambah Divisi & + Tambah Role Pekerjaan (CEO & Head)
      if (!$("#org-opt-bar") && $("#user-form-panel")) {
        var optBar = document.createElement("div");
        optBar.id = "org-opt-bar";
        optBar.className = "btn-row";
        optBar.style.marginBottom = "12px";
        optBar.innerHTML = '<button type="button" class="btn btn--sm" id="btn-add-div">+ Tambah Divisi</button>' +
          '<button type="button" class="btn btn--sm" id="btn-add-jobrole">+ Tambah Role Pekerjaan</button>';
        var pHead = $("#user-form-panel").querySelector("h2");
        if (pHead && pHead.nextSibling) $("#user-form-panel").insertBefore(optBar, pHead.nextSibling);
        else $("#user-form-panel").insertBefore(optBar, form);
        $("#btn-add-div").addEventListener("click", openAddDivisionModal);
        $("#btn-add-jobrole").addEventListener("click", openAddJobRoleModal);
      }

      // Fieldset Multi-Divisi (akses lintas divisi) + Dropdown Role Pekerjaan
      var multiDivFs = document.createElement("fieldset");
      multiDivFs.className = "field field--full";
      multiDivFs.id = "u-multi-divs-wrap";
      var jobRoleBox = document.createElement("div");
      jobRoleBox.className = "field field--full";
      jobRoleBox.innerHTML = '<label for="u-job-role">Role pekerjaan / jabatan</label>' +
        '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">' +
        '<select id="u-job-role" name="studioRole" style="flex:1;min-width:220px"></select>' +
        '<button type="button" class="btn btn--sm" id="u-job-role-add">+ Role baru</button>' +
        '</div>' +
        '<span class="hint">Dipakai untuk profil karyawan, daftar Tim Studio, dan struktur proyek.</span>';
      form.insertBefore(multiDivFs, msg);
      form.insertBefore(jobRoleBox, msg);
      $("#u-job-role-add").addEventListener("click", openAddJobRoleModal);

      function populateDivAndRoleFields() {
        var allDivs = getDivisions();
        var prevPrimary = form.division.value;
        var primaryPool = isCEO ? allDivs : allDivs.filter(function (d) { return myDivs.indexOf(d) >= 0; });
        if (!primaryPool.length) primaryPool = allDivs;
        form.division.innerHTML = primaryPool.map(function (d) { return '<option value="' + esc(d) + '">' + esc(d) + "</option>"; }).join("");
        if (prevPrimary && primaryPool.indexOf(prevPrimary) >= 0) form.division.value = prevPrimary;
        else if (!isCEO && myDivs[0]) form.division.value = myDivs[0];

        var checkedExtra = $all('input[name="divisions"]:checked', multiDivFs).map(function (c) { return c.value; });
        multiDivFs.innerHTML = '<legend>Akses lintas divisi / multi-divisi (opsional — selain divisi utama)</legend>' +
          '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(185px,1fr));gap:6px;margin-top:4px">' +
          allDivs.map(function (d) {
            return '<label class="check"><input type="checkbox" name="divisions" value="' + esc(d) + '"' + (checkedExtra.indexOf(d) >= 0 ? " checked" : "") + '> ' + esc(d) + "</label>";
          }).join("") + '</div>' +
          '<span class="hint">Centang divisi tambahan jika akun ini perlu mengakses lebih dari satu divisi sekaligus.</span>';

        var rSel = $("#u-job-role");
        if (rSel) {
          var prevR = rSel.value;
          rSel.innerHTML = '<option value="">— Pilih role pekerjaan —</option>' + getJobRoles().map(function (r) {
            return '<option value="' + esc(r) + '">' + esc(r) + "</option>";
          }).join("");
          if (prevR) rSel.value = prevR;
        }
      }

      var syncDiv = function () {
        var isCeoSel = isCeoTierName(form.tier.value);
        form.division.disabled = isCeoSel;
        multiDivFs.hidden = isCeoSel;
      };
      form.tier.addEventListener("change", syncDiv);
      populateTierSelect();
      populateDivAndRoleFields();
      syncDiv();
      document.addEventListener("da:roles-updated", function () {
        populateTierSelect();
        refreshServerUsers();
      });
      document.addEventListener("da:org-options-updated", function () {
        populateDivAndRoleFields();
      });
      var createBtn = form.querySelector('button[type="submit"]');
      var createChk = attachPwChecklist(form.password, {
        username: function () { return form.username.value; },
        usernameInput: form.username,
        submit: createBtn
      });
      $("#creator-rule").textContent = isCEO
        ? "Sebagai CEO, Anda boleh membuat akun CEO, Head, Team Leader, dan Staff di semua divisi (termasuk akses lintas divisi). Foto profil 1:1 wajib diisi untuk setiap jenjang."
        : "Sebagai Head " + myDivs.join(", ") + ", Anda boleh mengajukan akun Team Leader dan Staff serta mengatur akses lintas divisi. Foto profil 1:1 wajib diisi untuk setiap jenjang.";

      async function uploadStudioPhoto(file) {
        if (!file || !/^image\/(jpeg|png|webp)$/i.test(file.type || "")) {
          throw new Error("Pilih file gambar JPG, PNG, atau WebP.");
        }
        var srcFile = file;
        if (window.DACropper && DACropper.open) {
          var cropped = await DACropper.open(file, {
            title: "Potong Foto Profil (1:1)",
            defaultRatio: "1:1",
            defaultGrid: "thirds",
            watermark: false
          });
          if (!cropped) return null;
          srcFile = cropped.file || file;
        }
        var blob = srcFile, fname = srcFile.name || "foto-tim.webp";
        if (window.DAImage && DAImage.compress) {
          var cmp = await DAImage.compress(srcFile, { preset: "tim" });
          if (cmp && cmp.blob) { blob = cmp.blob; fname = cmp.name || fname; }
        }
        var tok = getCsrf();
        var fd = new FormData();
        fd.append("scope", "public");
        fd.append("kind", "tim");
        fd.append("preset", "tim");
        fd.append("csrf", tok);
        fd.append("file", blob, fname);
        var res = await fetch(apiUrl("upload.php"), {
          method: "POST",
          credentials: "same-origin",
          headers: { "X-CSRF-Token": tok },
          body: fd
        });
        var ct = res.headers.get("content-type") || "";
        if (ct.indexOf("application/json") < 0) throw new Error("Server upload tidak tersedia.");
        var d = await res.json();
        if (!res.ok || !d || !d.ok || !d.url) throw new Error((d && d.message) || "Gagal mengunggah foto 1:1.");
        return d.url;
      }

      var newPhoto = "", photoBox = document.createElement("div");
      photoBox.className = "field field--full";
      photoBox.innerHTML = '<span class="label-like"><strong>Foto profil 1:1</strong> <span class="badge badge--bad" style="font-size:.68rem;vertical-align:middle">Wajib semua jenjang</span></span>' +
        '<div class="sig-field">' +
        '<div class="u-photo-prev" id="u-photo-prev"><span class="muted small">1:1</span></div>' +
        '<div class="btn-row">' +
        '<button type="button" class="btn btn--sm" id="u-photo-btn">Unggah foto 1:1</button>' +
        '<button type="button" class="btn btn--sm btn--danger" id="u-photo-clear" hidden>Hapus foto</button>' +
        '</div>' +
        '<input type="file" id="u-photo-file" class="sr-only" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp">' +
        '</div>' +
        '<span class="hint">Wajib diisi untuk setiap jenjang (CEO, Head, Team Leader, Staff, &amp; role kustom). Otomatis dipotong 1:1 (800×800 WebP/JPG).</span>';
      form.insertBefore(photoBox, msg);
      var paintPhoto = function () {
        var prev = $("#u-photo-prev");
        var clr = $("#u-photo-clear");
        var btnP = $("#u-photo-btn");
        if (prev) prev.innerHTML = newPhoto ? '<img src="' + esc(newPhoto) + '" alt="Pratinjau foto profil 1:1">' : '<span class="muted small">1:1</span>';
        if (clr) clr.hidden = !newPhoto;
        if (btnP) btnP.textContent = newPhoto ? "Ganti foto 1:1" : "Unggah foto 1:1";
      };
      $("#u-photo-btn").addEventListener("click", function () {
        var inp = $("#u-photo-file");
        if (inp) { inp.value = ""; inp.click(); }
      });
      $("#u-photo-clear").addEventListener("click", function () {
        newPhoto = ""; paintPhoto();
      });
      $("#u-photo-file").addEventListener("change", async function () {
        var f = this.files && this.files[0];
        if (!f) return;
        var btnP = $("#u-photo-btn");
        if (btnP) { btnP.disabled = true; btnP.textContent = "Mengunggah…"; }
        try {
          var uploadedUrl = await uploadStudioPhoto(f);
          if (uploadedUrl) {
            newPhoto = uploadedUrl;
            paintPhoto();
            if (window.DAUI) DAUI.toast("Foto 1:1 siap disimpan bersama akun.", "ok");
          }
        } catch (err) {
          show(msg, (err && err.message) || "Gagal mengunggah foto 1:1.", false);
        } finally {
          if (btnP) { btnP.disabled = false; paintPhoto(); }
        }
      });

      var newSig = null, sigBox = document.createElement("div");
      sigBox.className = "field field--full";
      sigBox.innerHTML = '<span class="label-like"><strong>Tanda tangan</strong> (wajib)</span><div class="sig-field"><div class="esign__img" id="u-sig-prev"><span class="muted small">Belum ada</span></div><button type="button" class="btn btn--sm" id="u-sig-btn">Gambar / unggah tanda tangan</button></div><span class="hint">Dipakai untuk E-Sign dokumen. Pemilik akun bisa menggantinya lewat Profil atau Daftar pengguna.</span>';
      form.insertBefore(sigBox, msg);
      var paintSig = function () {
        $("#u-sig-prev").innerHTML = newSig ? '<img src="' + esc(newSig) + '" alt="Pratinjau tanda tangan anggota baru">' : '<span class="muted small">Belum ada</span>';
        $("#u-sig-btn").textContent = newSig ? "Ganti tanda tangan" : "Gambar / unggah tanda tangan";
      };
      $("#u-sig-btn").addEventListener("click", function () {
        if (!window.DASign) return;
        DASign.pad({ title: "Tanda tangan " + (form.fullname.value.trim() || "anggota baru") }).then(function (img) { if (img) { newSig = img; paintSig(); } });
      });

      form.addEventListener("submit", async function (e) {
        e.preventDefault();
        var uname = form.username.value.trim();
        var tier = form.tier.value, ceoRole = isCeoTierName(tier), div = ceoRole ? "" : form.division.value;
        var extraDivs = ceoRole ? [] : $all('input[name="divisions"]:checked', multiDivFs).map(function (c) { return c.value; });
        var allSelectedDivs = ceoRole ? [] : [div].concat(extraDivs).filter(function (v, idx, arr) { return v && arr.indexOf(v) === idx; });
        var studioRole = $("#u-job-role") ? $("#u-job-role").value.trim() : "";
        var allowedRoleNames = dynamicRoleNames(isCEO);
        if (!/^[A-Za-z0-9._-]{4,32}$/.test(uname)) { show(msg, "Nama pengguna 4–32 karakter: huruf, angka, titik, minus, garis bawah.", false); return; }
        if (serverUsers.some(function (u) { return sameUser(u.username, uname); })) { show(msg, "Nama pengguna sudah dipakai.", false); return; }
        if (!createChk.valid()) { show(msg, "Kata sandi awal belum memenuhi semua syarat.", false); form.password.focus(); return; }
        if (allowedRoleNames.indexOf(tier) < 0) { show(msg, "Anda tidak boleh membuat akun dengan tingkat " + tier + ".", false); return; }
        if (!isCEO && !allSelectedDivs.some(function (d) { return myDivs.indexOf(d) >= 0; })) { show(msg, "Head wajib mencantumkan minimal satu divisinya sendiri.", false); return; }
        if (!newPhoto) { show(msg, "Foto profil 1:1 wajib diunggah untuk setiap jenjang akun.", false); $("#u-photo-btn").focus(); return; }
        if (window.DASign && !newSig) { show(msg, "Tambahkan tanda tangan anggota baru dulu.", false); $("#u-sig-btn").focus(); return; }
        if (ceoRole) {
          var okCeo = await (window.DAUI ? DAUI.confirm("Akun " + uname + " akan mendapat wewenang CEO yang sama dengan Anda (semua deck, semua akun). Lanjutkan?", { title: "Konfirmasi akun CEO" }) : Promise.resolve(false));
          if (!okCeo) return;
        }

        var projects = ceoRole ? PROJ().map(function (p) { return p.code; }) : $all('input[name="projects"]:checked', form).map(function (c) { return c.value; });
        var fullName = form.fullname.value.trim() || uname;
        var rawPw = form.password.value;
        var showOnStudio = !!(form.showOnStudio && form.showOnStudio.checked);
        var btnSub = form.querySelector('button[type="submit"]');
        if (btnSub) { btnSub.disabled = true; btnSub.textContent = "Menyimpan…"; }
        try {
          var srv = await callServerAuth({
            action: "create_user",
            csrf: getCsrf(),
            username: uname,
            name: fullName,
            password: rawPw,
            tier: tier,
            division: div,
            divisions: allSelectedDivs,
            studioRole: studioRole,
            projects: projects,
            showOnStudio: showOnStudio,
            studioPhoto: newPhoto
          });
          if (!srv || !srv.serverAvailable || !srv.data) {
            show(msg, "Server tidak terjangkau. Gagal membuat akun.", false);
            return;
          }
          if (!srv.data.ok) {
            show(msg, srv.data.message || "Gagal membuat akun di server.", false);
            return;
          }
          if (window.DASign && newSig) {
            try { DASign.set(uname, newSig); } catch (err) { show(msg, err.message, false); }
          }
          newSig = null; paintSig();
          newPhoto = ""; paintPhoto();
          var label = tier + (allSelectedDivs.length ? " · " + allSelectedDivs.join(", ") : "");
          if (isCEO) {
            audit(s.username, tier === "CEO" ? "Serahkan wewenang CEO" : "Buat akun", uname + " sebagai " + label + (showOnStudio ? " · tampil di Studio" : ""));
            show(msg, srv.data.message || ("Akun " + uname + " (" + label + ") berhasil dibuat dan bisa langsung dipakai masuk."), true);
          } else {
            audit(s.username, "Ajukan akun", uname + " sebagai " + label + " — menunggu persetujuan CEO");
            show(msg, srv.data.message || ("Pengajuan akun " + uname + " (" + label + ") terkirim. Akun aktif setelah disetujui CEO."), true);
          }
          form.reset(); populateDivAndRoleFields(); syncDiv();
          await refreshServerUsers();
        } finally {
          if (btnSub) { btnSub.textContent = "Buat akun"; }
          createChk.render();
        }
      });
    }

    function isShownOnStudio(u) {
      if (typeof u.showOnStudio === "boolean") return u.showOnStudio;
      var un = String(u.username || "").toLowerCase();
      return un === "bonaventura" || un === "radyaadyatma";
    }

    function canToggleStudio(u) {
      if (statusOf(u) !== "active") return false;
      if (isCEO) return true;
      var sDivs = userDivisions(s), uDivs = userDivisions(u);
      var shareDiv = sDivs.some(function (sd) { return uDivs.some(function (ud) { return sd.toLowerCase() === ud.toLowerCase(); }); });
      return s.tier === "Head" && (shareDiv || sameUser(u.username, s.username));
    }

    function canEditSign(u) {
      if (sameUser(u.username, s.username)) return true;
      return isCEO || canManage(s, u);
    }

    function renderUsers() {
      var sDivs = userDivisions(s);
      var list = serverUsers.filter(function (u) {
        if (isCEO || sameUser(u.username, s.username)) return true;
        var uDivs = userDivisions(u);
        return sDivs.some(function (sd) { return uDivs.some(function (ud) { return sd.toLowerCase() === ud.toLowerCase(); }); });
      });
      var missing = list.filter(function (u) { return u.tier !== "CEO" && !userDivisions(u).length; }).length;
      $("#user-count").textContent = list.length + " akun" + (missing ? " · " + missing + " tanpa divisi" : "");
      $("#user-rows").innerHTML = list.map(function (u) {
        var st = statusOf(u);
        var status = { active: '<span class="badge badge--ok">Aktif</span>', inactive: '<span class="badge badge--bad">Nonaktif</span>',
          pending: '<span class="badge badge--warn">Menunggu CEO</span>', rejected: '<span class="badge badge--neutral">Ditolak</span>' }[st] || '<span class="badge badge--neutral">' + esc(st) + "</span>";
        var hasRealSig = !!(window.DASign && DASign.has(u.username) && !DASign.isPlaceholder(u.username));
        var sigImg = hasRealSig ? DASign.img(u.username) : "";
        var sigCell = (hasRealSig && sigImg
            ? '<div class="u-sig-cell"><img class="u-sig-thumb" src="' + esc(sigImg) + '" alt="Tanda tangan ' + esc(u.name) + '"></div>'
            : '<span class="muted small">Belum ada</span>') +
          (canEditSign(u)
            ? '<div style="margin-top:6px"><button type="button" class="btn btn--sm" data-act="sign" data-u="' + esc(u.username) + '">' + (hasRealSig ? "Ganti TTD" : "Tambah TTD") + '</button></div>'
            : "");
        var shown = st === "active" && isShownOnStudio(u);
        var studioCell = (st === "active")
          ? (shown ? '<span class="badge badge--ok">Tayang</span>' : '<span class="badge badge--neutral">Tersembunyi</span>') +
            (u.studioRole ? '<div class="muted small" style="margin-top:4px">' + esc(u.studioRole) + "</div>" : "") +
            (canToggleStudio(u)
              ? '<div class="btn-row" style="margin-top:6px"><button type="button" class="btn btn--sm" data-act="studio" data-u="' + esc(u.username) + '">' + (shown ? "Sembunyikan" : "Tampilkan") + '</button>' +
                '<button type="button" class="btn btn--sm" data-act="studio-edit" data-u="' + esc(u.username) + '">Foto, Peran &amp; Bio</button>' +
                '<a class="btn btn--sm" href="../jurnal/tim/#akun=' + encodeURIComponent(u.username) + '">Profil</a></div>'
              : "")
          : '<span class="muted small">—</span>';
        var canToggle = st === "active" || st === "inactive";
        var actions = canManage(s, u)
          ? '<div class="btn-row">' + (canToggle ? '<button type="button" class="btn btn--sm" data-act="toggle" data-u="' + esc(u.username) + '">' + (st === "active" ? "Nonaktifkan" : "Aktifkan") + '</button>' : "") +
            '<button type="button" class="btn btn--sm" data-act="reset" data-u="' + esc(u.username) + '">Reset sandi</button>' +
            (isCEO ? '<button type="button" class="btn btn--sm btn--danger" data-act="delete" data-u="' + esc(u.username) + '">Hapus</button>' : "") + "</div>"
          : '<span class="muted small">—</span>';
        var avatar = u.studioPhoto
          ? '<img class="u-avatar" src="' + esc(u.studioPhoto) + '" alt="" width="36" height="36">'
          : '';
        var uDivs = userDivisions(u);
        var noDiv = u.tier !== "CEO" && !uDivs.length;
        var divCell = u.tier === "CEO" ? '<span class="muted">Semua</span>'
          : noDiv ? '<span class="badge badge--warn">Divisi belum diisi</span>'
          : esc(uDivs.join(", ")) + (uDivs.length > 1 ? ' <span class="badge badge--neutral" style="font-size:.66rem">Lintas</span>' : "");
        var needs2fa = twofaPolicy === "all" || (twofaPolicy === "leaders" && (u.tier === "CEO" || u.tier === "Head"));
        var tfCell = u.totpEnabled ? '<span class="badge badge--ok">Aktif</span>'
          : needs2fa ? '<span class="badge badge--bad">Belum · wajib</span>' : '<span class="badge badge--neutral">Belum</span>';
        if ((isCEO || canManage(s, u)) && !sameUser(u.username, s.username)) {
          actions = actions.replace(/<span class="muted small">—<\/span>$/, "");
          var extra = '<button type="button" class="btn btn--sm" data-act="edit" data-u="' + esc(u.username) + '">Ubah</button>' +
            (isCEO && u.totpEnabled ? '<button type="button" class="btn btn--sm" data-act="reset2fa" data-u="' + esc(u.username) + '">Reset 2FA</button>' : "");
          actions = actions.indexOf('<div class="btn-row">') === 0 ? actions.replace('<div class="btn-row">', '<div class="btn-row">' + extra) : '<div class="btn-row">' + extra + "</div>";
        }
        return "<tr" + (noDiv ? ' class="is-nodiv"' : "") + "><td><div class=\"u-name-cell\">" + avatar + "<div><strong>" + esc(u.name) + "</strong><br><span class=\"muted small\">" + esc(u.username) + "</span></div></div></td>" +
          "<td>" + esc(u.tier) + "</td><td>" + divCell + "</td><td>" + esc((u.projects || []).join(", ") || "—") + "</td>" +
          "<td>" + status + "</td><td>" + tfCell + "</td><td>" + sigCell + "</td><td>" + studioCell + "</td><td class=\"small\">" + esc(u.createdBy) + "<br>" + esc(u.createdAt) + "</td><td>" + actions + "</td></tr>";
      }).join("");
    }

    $("#user-rows").addEventListener("click", async function (e) {
      var btn = e.target.closest("button[data-act]");
      if (!btn) return;
      var uname = btn.getAttribute("data-u");
      var u = serverUsers.filter(function (x) { return sameUser(x.username, uname); })[0];
      if (!u) return;
      var act = btn.getAttribute("data-act");

      if (act === "sign") {
        if (!canEditSign(u) || !window.DASign) return;
        DASign.pad({ title: "Tanda tangan — " + u.name }).then(function (img) {
          if (!img) return;
          try {
            DASign.set(u.username, img);
            audit(s.username, "Perbarui tanda tangan", u.username);
            if (window.DAUI) DAUI.toast("Tanda tangan " + u.name + " tersimpan.", "ok");
            renderUsers();
          } catch (err) {
            if (window.DAUI) DAUI.toast((err && err.message) || "Gagal menyimpan tanda tangan.", "bad");
          }
        });
        return;
      }

      if (act === "studio") {
        if (!canToggleStudio(u)) return;
        var next = !isShownOnStudio(u);
        btn.disabled = true;
        try {
          var srvSt = await callServerAuth({
            action: "toggle_studio",
            csrf: getCsrf(),
            username: u.username,
            showOnStudio: next,
            studioRole: u.studioRole || "",
            studioBio: u.studioBio || "",
            studioPhoto: u.studioPhoto || ""
          });
          if (!srvSt || !srvSt.serverAvailable || !srvSt.data || !srvSt.data.ok) {
            if (window.DAUI) DAUI.toast((srvSt && srvSt.data && srvSt.data.message) || "Gagal memperbarui visibilitas Studio.", "bad");
            return;
          }
          audit(s.username, next ? "Tampilkan di Studio" : "Sembunyikan dari Studio", u.username);
          if (window.DAUI) DAUI.toast(u.name + (next ? " ditampilkan di halaman /studio/." : " disembunyikan dari halaman /studio/."), "ok");
          await refreshServerUsers();
        } finally {
          btn.disabled = false;
        }
        return;
      }

      if (act === "studio-edit") {
        if (!canToggleStudio(u) || !window.DAUI) return;
        var shownNow = isShownOnStudio(u);
        var modalPhoto = u.studioPhoto || "";
        var mBody = '<div class="field" style="margin-bottom:12px"><label class="check"><input id="st-show" type="checkbox"' + (shownNow ? " checked" : "") + '> Tampilkan di halaman publik /studio/</label></div>' +
          '<div class="field" style="margin-bottom:12px"><span class="label-like">Foto profil 1:1</span>' +
          '<div class="sig-field"><div class="u-photo-prev" id="st-photo-prev">' + (modalPhoto ? '<img src="' + esc(modalPhoto) + '" alt="Foto profil 1:1">' : '<span class="muted small">1:1</span>') + '</div>' +
          '<div class="btn-row"><button type="button" class="btn btn--sm" id="st-photo-btn">' + (modalPhoto ? "Ganti foto 1:1" : "Unggah foto 1:1") + '</button>' +
          '<button type="button" class="btn btn--sm btn--danger" id="st-photo-clear"' + (modalPhoto ? "" : " hidden") + '>Hapus foto</button></div>' +
          '<input type="file" id="st-photo-file" class="sr-only" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"></div></div>' +
          '<div class="field" style="margin-bottom:12px"><label for="st-role">Peran di Studio</label><input id="st-role" type="text" value="' + esc(u.studioRole || roleLabel(u)) + '" placeholder="mis. Principal Architect / Site Manager"></div>' +
          '<div class="field"><label for="st-bio">Bio singkat</label><textarea id="st-bio" rows="3" placeholder="Ringkasan pengalaman &amp; keahlian">' + esc(u.studioBio || "") + '</textarea></div>' +
          '<p id="st-err" class="form-msg form-msg--bad" role="alert" hidden></p>';
        DAUI.modal({
          title: "Profil Studio — " + u.name,
          body: mBody,
          dismiss: false,
          onOpen: function (w) {
            var pPrev = w.querySelector("#st-photo-prev");
            var pBtn = w.querySelector("#st-photo-btn");
            var pClr = w.querySelector("#st-photo-clear");
            var pFile = w.querySelector("#st-photo-file");
            var pErr = w.querySelector("#st-err");
            var drawP = function () {
              pPrev.innerHTML = modalPhoto ? '<img src="' + esc(modalPhoto) + '" alt="Foto profil 1:1">' : '<span class="muted small">1:1</span>';
              pClr.hidden = !modalPhoto;
              pBtn.textContent = modalPhoto ? "Ganti foto 1:1" : "Unggah foto 1:1";
            };
            pBtn.addEventListener("click", function () { pFile.value = ""; pFile.click(); });
            pClr.addEventListener("click", function () { modalPhoto = ""; drawP(); });
            pFile.addEventListener("change", async function () {
              var f = this.files && this.files[0];
              if (!f) return;
              pErr.hidden = true;
              try {
                var srcF = f;
                if (window.DACropper && DACropper.open) {
                  var cr = await DACropper.open(f, {
                    title: "Potong Foto Profil (1:1)",
                    defaultRatio: "1:1",
                    defaultGrid: "thirds",
                    watermark: false
                  });
                  if (!cr) return;
                  srcF = cr.file || f;
                }
                pBtn.disabled = true; pBtn.textContent = "Mengunggah…";
                var fd = new FormData();
                var blob = srcF, fn = srcF.name || "foto-tim.webp";
                if (window.DAImage && DAImage.compress) {
                  var cmp = await DAImage.compress(srcF, { preset: "tim" });
                  if (cmp && cmp.blob) { blob = cmp.blob; fn = cmp.name || fn; }
                }
                var tok = getCsrf();
                fd.append("scope", "public"); fd.append("kind", "tim"); fd.append("preset", "tim");
                fd.append("csrf", tok); fd.append("file", blob, fn);
                var up = await fetch(apiUrl("upload.php"), { method: "POST", credentials: "same-origin", headers: { "X-CSRF-Token": tok }, body: fd });
                var ud = await up.json();
                if (!up.ok || !ud || !ud.ok || !ud.url) throw new Error((ud && ud.message) || "Gagal mengunggah foto.");
                modalPhoto = ud.url;
                drawP();
              } catch (err) {
                pErr.textContent = (err && err.message) || "Gagal mengunggah foto 1:1.";
                pErr.hidden = false;
              } finally {
                pBtn.disabled = false; drawP();
              }
            });
          },
          buttons: [
            { label: "Batal", value: false },
            {
              label: "Simpan",
              primary: true,
              value: async function (w, mbtn) {
                var errEl = w.querySelector("#st-err");
                errEl.hidden = true;
                var showVal = !!w.querySelector("#st-show").checked;
                var roleVal = w.querySelector("#st-role").value.trim();
                var bioVal = w.querySelector("#st-bio").value.trim();
                var oldTxt = mbtn ? mbtn.textContent : "";
                if (mbtn) { mbtn.classList.add("is-busy"); mbtn.innerHTML = '<span class="ui-spin" aria-hidden="true"></span> Menyimpan…'; }
                try {
                  var resSt = await callServerAuth({
                    action: "toggle_studio",
                    csrf: getCsrf(),
                    username: u.username,
                    showOnStudio: showVal,
                    studioRole: roleVal,
                    studioBio: bioVal,
                    studioPhoto: modalPhoto
                  });
                  if (!resSt || !resSt.serverAvailable || !resSt.data || !resSt.data.ok) {
                    errEl.textContent = (resSt && resSt.data && resSt.data.message) || "Gagal menyimpan profil Studio.";
                    errEl.hidden = false;
                    return undefined;
                  }
                  audit(s.username, "Ubah profil Studio", u.username);
                  DAUI.toast("Profil Studio " + u.name + " disimpan.", "ok");
                  await refreshServerUsers();
                  return true;
                } finally {
                  if (mbtn) { mbtn.classList.remove("is-busy"); mbtn.textContent = oldTxt || "Simpan"; }
                }
              }
            }
          ]
        });
        return;
      }

      if (!canManage(s, u)) return;

      if (act === "reset2fa" && isCEO) {
        var ok2 = await DAUI.confirm("2FA " + u.username + " akan dihapus dan semua sesinya keluar. Bila peran itu wajib 2FA, ia harus memasang ulang saat masuk.", { title: "Reset 2FA", okLabel: "Reset 2FA", danger: true });
        if (!ok2) return;
        btn.disabled = true;
        try {
          var r2 = await callServerAuth({ action: "reset_2fa", csrf: getCsrf(), username: u.username });
          if (!r2 || !r2.data || !r2.data.ok) { toast(srvMsg(r2, "Gagal mereset 2FA."), "bad"); return; }
          audit(s.username, "Reset 2FA", u.username);
          toast(r2.data.message || "2FA direset.");
          await refreshServerUsers();
        } finally { btn.disabled = false; }
        return;
      }

      if (act === "edit" && (isCEO || canManage(s, u))) {
        var dynRoles = (window.DARoles && window.DARoles.list) ? window.DARoles.list() : [];
        var roleNames = dynRoles.length ? dynRoles.map(function (r) { return r.name; }) : TIERS.slice();
        if (u.tier && roleNames.indexOf(u.tier) < 0) roleNames.push(u.tier);
        var isCeoName = function (nm) {
          var hit = dynRoles.filter(function (r) { return String(r.name).toLowerCase() === String(nm || "").toLowerCase(); })[0];
          if (hit) return Number(hit.baseLevel) >= 5;
          return String(nm || "").toLowerCase() === "ceo";
        };
        var tierOpts = roleNames.map(function (t) { return '<option value="' + esc(t) + '"' + (t === u.tier ? " selected" : "") + ">" + esc(t) + "</option>"; }).join("");
        var curDivs = userDivisions(u);
        var allDivs = getDivisions();
        curDivs.forEach(function (cd) { if (allDivs.indexOf(cd) < 0) allDivs.push(cd); });
        var divChecksHtml = '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(175px,1fr));gap:6px">' +
          allDivs.map(function (d) {
            var chk = curDivs.some(function (cd) { return cd.toLowerCase() === d.toLowerCase(); });
            return '<label class="check"><input type="checkbox" data-div="' + esc(d) + '"' + (chk ? " checked" : "") + '> ' + esc(d) + "</label>";
          }).join("") + "</div>";
        var jRoles = getJobRoles();
        if (u.studioRole && jRoles.indexOf(u.studioRole) < 0) jRoles.unshift(u.studioRole);
        var roleOpts = '<option value="">— Pilih role pekerjaan —</option>' + jRoles.map(function (r) {
          return '<option value="' + esc(r) + '"' + (r === u.studioRole ? " selected" : "") + ">" + esc(r) + "</option>";
        }).join("");
        var projAll = (u.projects || []).indexOf("*") >= 0;
        var projHtml = '<label class="check"><input type="checkbox" data-proj="*"' + (projAll ? " checked" : "") + '> Semua proyek</label>' +
          PROJ().map(function (p) { return '<label class="check"><input type="checkbox" data-proj="' + esc(p.code) + '"' + ((u.projects || []).indexOf(p.code) >= 0 ? " checked" : "") + "> " + esc(p.code + " · " + p.name) + "</label>"; }).join("");
        DAUI.modal({
          title: "Ubah akun " + u.username,
          wide: true,
          dismiss: false,
          body: '<div class="form sec-edit">' +
            '<div class="field field--full"><label for="ue-name">Nama lengkap</label><input id="ue-name" type="text" value="' + esc(u.name) + '"></div>' +
            '<div class="field"><label for="ue-tier">Jenjang / Peran (Role)</label><select id="ue-tier"' + (isCEO ? "" : " disabled") + '>' + tierOpts + '</select></div>' +
            '<div class="field"><label for="ue-role">Role pekerjaan / jabatan</label><select id="ue-role">' + roleOpts + '</select></div>' +
            '<fieldset class="field field--full" id="ue-divs-fs"><legend>Divisi &amp; akses lintas divisi (bisa pilih lebih dari satu)</legend>' + divChecksHtml +
            '<span class="hint">Pilih satu atau lebih divisi. Akun akan otomatis mendapat gabungan akses deck dari seluruh divisi yang dicentang.</span></fieldset>' +
            '<fieldset class="field field--full"><legend>Akses proyek</legend>' + projHtml + '</fieldset>' +
            '<p class="muted small field--full">Mengubah peran atau divisi mengeluarkan semua sesi akun ini agar hak akses baru langsung berlaku.</p>' +
            '<p id="ue-err" class="form-msg form-msg--bad" role="alert" hidden></p></div>',
          onOpen: function (w) {
            var t = w.querySelector("#ue-tier"), fs = w.querySelector("#ue-divs-fs");
            var sync = function () { if (fs) fs.hidden = isCeoName(t.value); };
            t.addEventListener("change", sync); sync();
          },
          buttons: [
            { label: "Batal", value: false },
            { label: "Simpan", primary: true, value: async function (w, mbtn) {
              var er = w.querySelector("#ue-err"), tier = w.querySelector("#ue-tier").value;
              var ceoSel = isCeoName(tier);
              var pickedDivs = ceoSel ? [] : Array.prototype.map.call(w.querySelectorAll("[data-div]:checked"), function (c) { return c.getAttribute("data-div"); });
              var studioRole = w.querySelector("#ue-role").value.trim();
              er.hidden = true;
              if (!ceoSel && !pickedDivs.length) { er.textContent = "Pilih minimal satu divisi akun."; er.hidden = false; return undefined; }
              var projs = Array.prototype.map.call(w.querySelectorAll("[data-proj]:checked"), function (c) { return c.getAttribute("data-proj"); });
              if (projs.indexOf("*") >= 0) projs = ["*"];
              var done = busyBtn(mbtn, "Menyimpan…");
              var r3 = await callServerAuth({
                action: "update_user",
                csrf: getCsrf(),
                username: u.username,
                name: w.querySelector("#ue-name").value.trim(),
                tier: tier,
                division: ceoSel ? "" : pickedDivs[0],
                divisions: pickedDivs,
                studioRole: studioRole,
                projects: projs
              });
              done();
              if (!r3 || !r3.data || !r3.data.ok) { er.textContent = srvMsg(r3, "Gagal menyimpan."); er.hidden = false; return undefined; }
              audit(s.username, "Ubah akun", u.username + " → " + tier + (pickedDivs.length ? " · " + pickedDivs.join(", ") : ""));
              toast(r3.data.message || "Akun diperbarui.");
              await refreshServerUsers();
              if (window.DARoles && window.DARoles.reload) window.DARoles.reload();
              return true;
            } }
          ]
        });
        return;
      }

      if (act === "toggle") {
        if (statusOf(u) === "active" && u.tier === "CEO" && activeCEOs(serverUsers) <= 1) {
          if (window.DAUI) DAUI.alert("Harus ada minimal satu CEO aktif.", { title: "Tidak dapat dinonaktifkan" });
          return;
        }
        var targetActive = statusOf(u) !== "active";
        btn.disabled = true;
        try {
          var srvTg = await callServerAuth({
            action: "toggle_user",
            csrf: getCsrf(),
            username: u.username,
            active: targetActive
          });
          if (!srvTg || !srvTg.serverAvailable || !srvTg.data || !srvTg.data.ok) {
            if (window.DAUI) DAUI.toast((srvTg && srvTg.data && srvTg.data.message) || "Gagal mengubah status akun.", "bad");
            return;
          }
          audit(s.username, targetActive ? "Aktifkan akun" : "Nonaktifkan akun", u.username);
          if (window.DAUI) DAUI.toast("Akun " + u.username + (targetActive ? " diaktifkan." : " dinonaktifkan."), "ok");
          await refreshServerUsers();
        } finally {
          btn.disabled = false;
        }
      }

      if (act === "reset") {
        if (!window.DAUI) return;
        var body = '<p class="muted small">' + esc(u.username) + ' wajib mengganti kata sandi ini saat masuk. Semua sesinya langsung keluar.</p>' +
          pwFieldHtml("rp-pw", "Kata sandi baru untuk " + esc(u.username), "new-password") +
          code2faFieldHtml("rp-2fa", "Kode 2FA Anda", !s.totpEnabled) +
          '<p id="rp-err" class="form-msg form-msg--bad" role="alert" hidden></p>';
        var rpChk = null;
        DAUI.modal({
          title: "Reset kata sandi",
          body: body,
          dismiss: false,
          onOpen: function (w) {
            bindPasswordToggles(w);
            rpChk = attachPwChecklist(w.querySelector("#rp-pw"), { username: function () { return u.username; }, submit: w.querySelector(".ui-modal__btns .btn--primary") });
          },
          buttons: [
            { label: "Batal", value: false },
            {
              label: "Simpan sandi baru",
              primary: true,
              value: async function (w, mbtn) {
                var v = w.querySelector("#rp-pw").value;
                var er = w.querySelector("#rp-err");
                er.hidden = true;
                if (!rpChk || !rpChk.valid()) { er.textContent = "Kata sandi belum memenuhi semua syarat."; er.hidden = false; return undefined; }
                var rpCodeWrap = w.querySelector("[data-2fa-field]"), rpCode = w.querySelector("#rp-2fa");
                if (!rpCodeWrap.hidden && !code2faOk(rpCode.value)) { er.textContent = "Masukkan kode 2FA Anda."; er.hidden = false; try { rpCode.focus(); } catch (e3) {} return undefined; }
                var oldTxt = mbtn ? mbtn.textContent : "";
                if (mbtn) { mbtn.classList.add("is-busy"); mbtn.innerHTML = '<span class="ui-spin" aria-hidden="true"></span> Menyimpan…'; }
                try {
                  var srvRp = await callServerAuth({
                    action: "reset_password",
                    csrf: getCsrf(),
                    username: u.username,
                    newPassword: v,
                    code: rpCodeWrap.hidden ? "" : rpCode.value.trim()
                  });
                  if (srvRp && srvRp.data && srvRp.data.need2fa) { rpCodeWrap.hidden = false; try { rpCode.focus(); } catch (e4) {} }
                  else if (srvRp && srvRp.data && !srvRp.data.ok && !rpCodeWrap.hidden) { rpCode.value = ""; }
                  if (!srvRp || !srvRp.serverAvailable || !srvRp.data || !srvRp.data.ok) {
                    er.textContent = (srvRp && srvRp.data && srvRp.data.message) || "Gagal mereset kata sandi di server.";
                    er.hidden = false;
                    return undefined;
                  }
                  audit(s.username, "Reset kata sandi", u.username);
                  DAUI.toast("Kata sandi " + u.username + " diperbarui. Beri tahu pemilik akun.", "ok");
                  await refreshServerUsers();
                  return true;
                } finally {
                  if (mbtn) { mbtn.classList.remove("is-busy"); mbtn.textContent = oldTxt || "Simpan sandi baru"; }
                  setTimeout(function () { if (rpChk) rpChk.render(); }, 0);   // modal mengaktifkan ulang tombol setelah selesai
                }
              }
            }
          ]
        });
      }

      if (act === "delete") {
        if (u.tier === "CEO" && statusOf(u) === "active" && activeCEOs(serverUsers) <= 1) {
          if (window.DAUI) DAUI.alert("Harus ada minimal satu CEO aktif.", { title: "Tidak dapat dihapus" });
          return;
        }
        var okDel = await (window.DAUI ? DAUI.confirm("Hapus akun " + u.username + "?", { title: "Hapus akun", okLabel: "Hapus", danger: true }) : Promise.resolve(false));
        if (!okDel) return;
        btn.disabled = true;
        try {
          var srvDel = await callServerAuth({
            action: "delete_user",
            csrf: getCsrf(),
            username: u.username
          });
          if (!srvDel || !srvDel.serverAvailable || !srvDel.data || !srvDel.data.ok) {
            if (window.DAUI) DAUI.toast((srvDel && srvDel.data && srvDel.data.message) || "Gagal menghapus akun.", "bad");
            return;
          }
          audit(s.username, "Hapus akun", u.username);
          if (window.DAUI) DAUI.toast("Akun " + u.username + " dihapus.", "ok");
          await refreshServerUsers();
        } finally {
          btn.disabled = false;
        }
      }
    });

    function canApprovePending(u) {
      if (isCEO) return true;
      var isHead = s.tier === "Head" || rank(s.tier) === 1;
      if (isHead && s.division && u.division && String(u.division).toLowerCase() === String(s.division).toLowerCase()) {
        return rank(u.tier) > rank(s.tier);
      }
      return false;
    }
    function renderPending() {
      var box = $("#pending-rows");
      if (!box) return;
      var pend = serverUsers.filter(function (u) {
        return statusOf(u) === "pending" && (canApprovePending(u) || sameUser(u.createdBy, s.username));
      });
      $("#pending-count").textContent = pend.length ? pend.length + " menunggu" : "Tidak ada";
      box.innerHTML = pend.length ? pend.map(function (u) {
        var canDecide = canApprovePending(u);
        var btns = canDecide
          ? '<div class="btn-row"><button type="button" class="btn btn--sm btn--primary" data-approve="1" data-u="' + esc(u.username) + '">Setujui</button><button type="button" class="btn btn--sm btn--danger" data-approve="0" data-u="' + esc(u.username) + '">Tolak</button></div>'
          : '<span class="badge badge--warn">Menunggu CEO / Head</span>';
        var av = u.studioPhoto ? '<img class="u-avatar" src="' + esc(u.studioPhoto) + '" alt="" width="36" height="36">' : '';
        var roleTag = u.studioRole ? '<div class="muted small" style="margin-top:2px">' + esc(u.studioRole) + '</div>' : '';
        var studioTag = u.showOnStudio ? '<div style="margin-top:4px"><span class="badge badge--info">Tampil di /studio/ setelah disetujui</span></div>' : '';
        var srcLabel = u.createdBy === "daftar_mandiri"
          ? '<span class="badge badge--info">Daftar mandiri</span>'
          : esc(u.createdBy || "—");
        return "<tr><td><div class=\"u-name-cell\">" + av + "<div><strong>" + esc(u.name) + "</strong><br><span class=\"muted small\">" + esc(u.username) + "</span>" + roleTag + studioTag + "</div></div></td><td>" + esc(u.tier) + " · " + (u.division ? esc(u.division) : (u.tier === "CEO" ? "Semua" : '<span class="badge badge--warn">Divisi belum diisi</span>')) +
          "</td><td>" + srcLabel + "<br><span class=\"muted small\">" + esc(u.createdAt) + "</span></td><td>" + btns + "</td></tr>";
      }).join("") : '<tr><td colspan="4" class="muted">Tidak ada pengajuan atau pendaftaran akun.</td></tr>';
    }
    var pendBox = $("#pending-rows");
    if (pendBox) pendBox.addEventListener("click", async function (e) {
      var b = e.target.closest("button[data-approve]");
      if (!b) return;
      var uname = b.getAttribute("data-u");
      var u = serverUsers.filter(function (x) { return sameUser(x.username, uname); })[0];
      if (!u || !canApprovePending(u)) return;
      var ok = b.getAttribute("data-approve") === "1";
      if (!ok && window.DAUI) {
        var confRej = await DAUI.confirm("Tolak pendaftaran akun " + u.name + " (" + u.username + ")?", { title: "Tolak Akun", okLabel: "Tolak", danger: true });
        if (!confRej) return;
      }
      b.disabled = true;
      try {
        var srvAp = await callServerAuth({
          action: "approve_user",
          csrf: getCsrf(),
          username: u.username,
          approve: ok
        });
        if (!srvAp || !srvAp.serverAvailable || !srvAp.data || !srvAp.data.ok) {
          if (window.DAUI) DAUI.toast((srvAp && srvAp.data && srvAp.data.message) || "Gagal memproses persetujuan akun.", "bad");
          return;
        }
        audit(s.username, ok ? "Setujui akun" : "Tolak akun", u.username + " (" + (u.createdBy === "daftar_mandiri" ? "daftar mandiri" : "diajukan " + u.createdBy) + ")");
        if (window.DAUI) DAUI.toast("Akun " + u.username + (ok ? " disetujui dan langsung aktif." : " ditolak."), ok ? "ok" : "info");
        await refreshServerUsers();
      } finally {
        b.disabled = false;
      }
    });

    function renderAudit() {
      var log = load(K.audit, []);
      if (!Array.isArray(log)) log = [];
      var rows = log.slice(0, 40).map(function (r) {
        return "<tr><td class=\"small\">" + esc(String(r.t || "").replace("T", " ").slice(0, 16)) + "</td><td>" + esc(r.actor) + "</td><td>" + esc(r.action) + "</td><td>" + esc(r.detail) + "</td></tr>";
      }).join("");
      var el = $("#audit-live");
      if (el) el.innerHTML = rows || '<tr><td colspan="4" class="muted">Belum ada aktivitas tercatat.</td></tr>';
    }

    /* Kebijakan wajib 2FA (CEO) */
    function paintPolicy() {
      var box = $("#twofa-policy");
      if (!box) return;
      $all('input[name="twofa-policy"]', box).forEach(function (r) { r.checked = r.value === twofaPolicy; });
      var b = $("#twofa-policy-save"); if (b) b.disabled = true;
    }
    var polBox = $("#twofa-policy");
    if (polBox && isCEO) {
      polBox.addEventListener("change", function () {
        var sel = $('input[name="twofa-policy"]:checked', polBox), b = $("#twofa-policy-save");
        if (b) b.disabled = !sel || sel.value === twofaPolicy;
      });
      var pSave = $("#twofa-policy-save");
      if (pSave) pSave.addEventListener("click", async function () {
        var sel = $('input[name="twofa-policy"]:checked', polBox);
        if (!sel) return;
        var done = busyBtn(pSave, "Menyimpan…");
        var r = await callServerAuth({ action: "set_twofa_policy", csrf: getCsrf(), policy: sel.value });
        done();
        var pm = $("#twofa-policy-msg");
        if (!r || !r.data || !r.data.ok) { setMsg(pm, srvMsg(r, "Gagal menyimpan kebijakan."), false); return; }
        twofaPolicy = r.data.policy;
        setMsg(pm, r.data.message || "Kebijakan disimpan.", true);
        audit(s.username, "Ubah kebijakan 2FA", twofaPolicy);
        paintPolicy();
        renderUsers();
        // Kebijakan baru bisa langsung mewajibkan CEO ini memasang 2FA.
        callServerAuth({ action: "security_status", csrf: getCsrf() }).then(function (st) {
          if (st && st.data && st.data.user && st.data.user.need2faSetup) window.location.reload();
        });
      });
    }

    if (window.DAStore && DAStore.on) {
      DAStore.on("sync", function () { serverUsers = getUsers(); renderUsers(); renderPending(); renderAudit(); });
      DAStore.on("data", function () { renderAudit(); });
    }
    refreshServerUsers();
  }

  // API untuk skrip lain
  window.DAPortal = {
    session: getSession,
    setSession: setSession,
    users: getUsers,
    rank: rank,
    TIERS: TIERS,
    DIVISIONS: DIVISIONS,
    divisions: getDivisions,
    divisionDecks: getDivisionDecks,
    jobRoles: getJobRoles,
    userDivisions: userDivisions,
    addOrgOption: addOrgOption,
    updateSelfProfile: updateSelfProfile,
    cropSquareDataUrl: cropSquareDataUrl,
    audit: audit,
    roleLabel: roleLabel,
    allowedDecks: allowedDecks,
    csrf: getCsrf,
    logout: doLogout,
    bindPasswordToggles: bindPasswordToggles,
    openChangePassword: openChangePassword,
    openSecurity: openSecurity,
    attachPwChecklist: attachPwChecklist
  };

  /* ---------- 13. Mulai ---------- */
  document.addEventListener("DOMContentLoaded", function () {
    if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
      var swBase = document.body.getAttribute("data-base") || "./";
      navigator.serviceWorker.register(swBase + "sw.js", { scope: swBase }).catch(function () {});
    }
    if (document.body.getAttribute("data-page") === "login") { initLogin(); return; }
    initShell().then(function (s) {
      if (!s) return;
      initTabs();
      initDemoForms();
      if (document.body.getAttribute("data-deck") === "D11") initAccess(s);
    });
  });
})();
