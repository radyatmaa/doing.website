/* =========================================================
   doing architecture — JS portal internal
   Autentikasi server-side (api/auth.php + api/captcha.php),
   CSRF token, idle timeout 30 menit, sesi maks. 8 jam,
   toggle sandi terlihat, dan kontrol akses berbasis peran (D0–D11).
   ========================================================= */
(function () {
  "use strict";

  /* ---------- 1. Data dasar & konfigurasi keamanan ---------- */
  var TIERS = ["CEO", "Head", "Team Leader", "Staff"];
  var DIVISIONS = ["Desain", "Konstruksi", "Finance", "HR", "Administrasi"];
  function PROJ() { return window.DAStore ? DAStore.projects.list() : [{ code: "DA-LEIS-2608", name: "Renovasi LEIS" }]; }
  var DECKS = ["D0", "D1", "D2", "D3", "D4", "D5", "D6", "D7", "D8", "D9", "D10", "D11"];
  var DIV_DECKS = {
    "Desain": ["D3", "D10"],
    "Konstruksi": ["D3", "D4", "D5", "D7", "D9"],   // D7: mandor borongan, kasbon & lembur dikelola tim lapangan
    "Finance": ["D5", "D6"],
    "HR": ["D7"],
    "Administrasi": ["D1", "D2", "D8"]
  };

  var IDLE_MS = 30 * 60 * 1000;          // 30 menit tidak aktif → keluar otomatis
  var MAX_SESSION_MS = 8 * 60 * 60 * 1000; // 8 jam masa berlaku maksimal sesi

  var EYE_SHOW = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z"/><circle cx="12" cy="12" r="3"/></svg>';
  var EYE_HIDE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';

  /* ---------- 2. Penyimpanan lokal mirror & CSRF ---------- */
  var K = { users: "da_users", session: "da_session", project: "da_project", audit: "da_audit" };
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

  function sanitizeUser(u) {
    if (!u || typeof u !== "object") return null;
    var c = {
      username: String(u.username || ""),
      name: String(u.name || u.username || ""),
      tier: String(u.tier || "Staff"),
      division: String(u.division || ""),
      projects: Array.isArray(u.projects) ? u.projects.slice() : [],
      mustChangePass: !!u.mustChangePass,
      active: u.active !== undefined ? !!u.active : (u.status || "active") === "active",
      status: u.status || (u.active === false ? "inactive" : "active"),
      showOnStudio: typeof u.showOnStudio === "boolean" ? u.showOnStudio : undefined,
      studioRole: String(u.studioRole || ""),
      studioBio: String(u.studioBio || ""),
      studioPhoto: String(u.studioPhoto || ""),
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
    var projects = Array.isArray(user.projects) ? user.projects.slice() : (Array.isArray(prev.projects) ? prev.projects.slice() : []);
    var rec = {
      username: String(user.username),
      name: String(user.name || user.username),
      tier: String(user.tier || "Staff"),
      division: String(user.division || ""),
      projects: projects,
      mustChangePass: !!user.mustChangePass,
      showOnStudio: typeof user.showOnStudio === "boolean" ? user.showOnStudio : undefined,
      studioRole: String(user.studioRole || ""),
      studioBio: String(user.studioBio || ""),
      studioPhoto: String(user.studioPhoto || ""),
      issuedAt: user.issuedAt || (sameUser(prev.username, user.username) && prev.issuedAt ? prev.issuedAt : now),
      lastActive: user.lastActive || now,
      exp: user.exp || (sameUser(prev.username, user.username) && prev.exp ? prev.exp : (now + MAX_SESSION_MS))
    };
    save(K.session, rec);
    var tok = csrfToken || user.csrf;
    if (tok) setCsrf(tok);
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
  function rank(tier) { var i = TIERS.indexOf(tier); return i < 0 ? 99 : i; }
  function allowedDecks(s) {
    if (!s) return [];
    if (s.tier === "CEO") return DECKS.slice();
    var own = DIV_DECKS[s.division] || [];
    var list = ["D0"].concat(own, ["D10"]);
    if (s.tier === "Head") list.push("D11");
    return DECKS.filter(function (d) { return list.indexOf(d) >= 0; });
  }
  function creatableTiers(s) {
    if (!s) return [];
    if (s.tier === "CEO") return ["CEO", "Head", "Team Leader", "Staff"];
    if (s.tier === "Head") return ["Team Leader", "Staff"];
    return [];
  }
  function canManage(s, target) {
    if (!s || !target || sameUser(target.username, s.username)) return false;
    if (s.tier === "CEO") return true;
    if (s.tier === "Head") return target.division === s.division && rank(target.tier) > rank(s.tier);
    return false;
  }
  function statusOf(u) { return u.status || (u.active ? "active" : "inactive"); }
  function activeCEOs(users) { return users.filter(function (u) { return u.tier === "CEO" && statusOf(u) === "active"; }).length; }
  function roleLabel(s) { return s.tier + (s.division ? " · " + s.division : ""); }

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
    return fetch(apiUrl("auth.php"), {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify(payload)
    }).then(function (res) {
      var ct = res.headers.get("content-type") || "";
      if (ct.indexOf("application/json") < 0) return { serverAvailable: false, status: res.status, data: null };
      return res.json().then(function (data) { return { serverAvailable: true, status: res.status, data: data }; });
    }).catch(function () { return { serverAvailable: false, status: 0, data: null }; });
  }

  function verifyServerSession() {
    if (window.DAStore && DAStore.checkAuth) return DAStore.checkAuth();
    if (!window.fetch) return Promise.resolve({ serverAvailable: false, status: 0, data: null });
    return fetch(apiUrl("auth.php"), {
      method: "GET",
      credentials: "same-origin",
      headers: { Accept: "application/json" }
    }).then(function (res) {
      var ct = res.headers.get("content-type") || "";
      if (ct.indexOf("application/json") < 0) return { serverAvailable: false, status: res.status, data: null };
      return res.json().then(function (data) { return { serverAvailable: true, status: res.status, data: data }; });
    }).catch(function () { return { serverAvailable: false, status: 0, data: null }; });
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
        if (srv.status === 400 && srv.data.captchaError) {
          show(msg, srv.data.message || "Jawaban verifikasi (CAPTCHA) salah. Silakan coba lagi.", false);
          loadCaptcha();
          if (capIn) capIn.focus();
          return;
        }
        if (!srv.data.ok || !srv.data.user) {
          var errTxt = srv.data.message || "Nama pengguna atau kata sandi salah.";
          if (/menunggu|pending/i.test(errTxt)) {
            show(msg, "Akun Anda masih menunggu persetujuan CEO sebelum dapat masuk.", false);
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
        if (st === "pending") { show(msg, "Akun ini masih menunggu persetujuan CEO.", false); loadCaptcha(); return; }
        if (st === "rejected") { show(msg, "Pembuatan akun ini ditolak CEO.", false); loadCaptcha(); return; }
        if (st !== "active") { show(msg, "Akun ini dinonaktifkan. Hubungi CEO atau Head divisi.", false); loadCaptcha(); return; }

        if (Array.isArray(srv.data.projects) && !Array.isArray(u.projects)) u.projects = srv.data.projects;
        setSession(u, srv.data.csrf || "");
        audit(u.username, "Masuk", "Login berhasil (server + CAPTCHA)");
        window.location.href = "dashboard/";
      } finally {
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = "Masuk"; }
      }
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

  /* ---------- 7. Ganti kata sandi (async server-only) ---------- */
  function openChangePassword() {
    var s = getSession();
    if (!s || !window.DAUI) return;
    var pwField = function (id, label, ac) {
      return '<div class="field" style="margin-bottom:12px"><label for="' + id + '">' + label + '</label>' +
        '<div class="pw-wrap"><input id="' + id + '" type="password" autocomplete="' + ac + '" required>' +
        '<button class="pw-toggle" type="button" data-pw-toggle="' + id + '" aria-label="Tampilkan kata sandi" aria-pressed="false">' + EYE_SHOW + '</button></div></div>';
    };
    var body = pwField("cp-old", "Kata sandi saat ini", "current-password") +
      pwField("cp-new", "Kata sandi baru (min. 8 karakter)", "new-password") +
      pwField("cp-rep", "Ulangi kata sandi baru", "new-password") +
      '<p id="cp-status" class="form-msg" role="status" hidden></p>' +
      '<p id="cp-err" class="form-msg form-msg--bad" role="alert" hidden></p>';

    DAUI.modal({
      title: "Ganti kata sandi",
      body: body,
      dismiss: false,
      onOpen: function (wrap) { bindPasswordToggles(wrap); },
      buttons: [
        { label: "Batal", value: false },
        {
          label: "Simpan kata sandi",
          primary: true,
          value: async function (wrap, btn) {
            var oldPw = wrap.querySelector("#cp-old").value;
            var newPw = wrap.querySelector("#cp-new").value;
            var repPw = wrap.querySelector("#cp-rep").value;
            var errEl = wrap.querySelector("#cp-err");
            var okEl = wrap.querySelector("#cp-status");
            var fail = function (t) { errEl.textContent = t; errEl.hidden = false; okEl.hidden = true; };
            errEl.hidden = true;
            if (!oldPw || !newPw) { fail("Semua kolom wajib diisi."); return undefined; }
            if (newPw.length < 8) { fail("Kata sandi baru minimal 8 karakter."); return undefined; }
            if (newPw.toLowerCase() === s.username.toLowerCase()) { fail("Kata sandi baru tidak boleh sama dengan nama pengguna."); return undefined; }
            if (newPw !== repPw) { fail("Konfirmasi kata sandi baru tidak cocok."); return undefined; }

            var origLabel = btn ? btn.textContent : "";
            if (btn) { btn.classList.add("is-busy"); btn.innerHTML = '<span class="ui-spin" aria-hidden="true"></span> Menyimpan…'; }
            try {
              var srv = await callServerAuth({
                action: "change_password",
                csrf: getCsrf(),
                currentPassword: oldPw,
                newPassword: newPw
              });
              if (!srv || !srv.serverAvailable || !srv.data) {
                fail("Server tidak terjangkau. Gagal memperbarui kata sandi.");
                return undefined;
              }
              if (!srv.data.ok) {
                fail(srv.data.message || "Gagal memperbarui kata sandi.");
                return undefined;
              }
              var curSess = load(K.session, null);
              if (curSess) { curSess.mustChangePass = false; save(K.session, curSess); }
              var tip = $("#sec-pass-tip"); if (tip) tip.remove();
              audit(s.username, "Ganti kata sandi", "Pembaruan kata sandi server");
              okEl.className = "form-msg form-msg--ok";
              okEl.textContent = srv.data.message || "Kata sandi berhasil diperbarui.";
              okEl.hidden = false;
              DAUI.toast("Kata sandi berhasil diperbarui.", "ok");
              return true;
            } finally {
              if (btn) { btn.classList.remove("is-busy"); btn.textContent = origLabel || "Simpan kata sandi"; }
            }
          }
        }
      ]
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
      var reason = (raw && raw.lastActive && (Date.now() - raw.lastActive) > IDLE_MS) ? "?reason=timeout" : (raw ? "?reason=expired" : "");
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

    // Saran keamanan lembut bila masih memakai kata sandi awal
    if (s.mustChangePass && !sessionStorage.getItem("da_tip_dismissed")) {
      var mainEl = $("#isi");
      if (mainEl) {
        var tip = document.createElement("div");
        tip.id = "sec-pass-tip";
        tip.className = "sec-tip";
        tip.innerHTML = '<span><strong>Saran keamanan:</strong> Anda masih memakai kata sandi awal. Ganti kata sandi Anda agar akun lebih aman.</span>' +
          '<span class="btn-row"><button type="button" class="btn btn--sm btn--primary" id="tip-chpw">Ganti kata sandi</button>' +
          '<button type="button" class="btn btn--sm" id="tip-close">Nanti</button></span>';
        mainEl.insertBefore(tip, mainEl.firstChild);
        $("#tip-chpw", tip).addEventListener("click", openChangePassword);
        $("#tip-close", tip).addEventListener("click", function () {
          try { sessionStorage.setItem("da_tip_dismissed", "1"); } catch (e) {}
          tip.remove();
        });
      }
    }

    var allowed = allowedDecks(s);
    function tierOk(min) { return !min || rank(s.tier) <= rank(min); }
    $all(".sidenav [data-deck]").forEach(function (a) {
      a.parentElement.hidden = allowed.indexOf(a.getAttribute("data-deck")) < 0 || !tierOk(a.getAttribute("data-min-tier"));
    });
    var deck = document.body.getAttribute("data-deck");
    var minTier = document.body.getAttribute("data-min-tier");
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
      var curP = window.DAStore ? DAStore.current() : load(K.project, "DA-LEIS-2608");
      if (s.tier !== "CEO" && s.projects && s.projects.length && s.projects.indexOf(curP) < 0) {
        var firstAllowed = PROJ().filter(function (p) { return s.projects.indexOf(p.code) >= 0; })[0];
        if (firstAllowed) {
          curP = firstAllowed.code;
          if (window.DAStore) DAStore.setCurrent(curP); else save(K.project, curP);
        }
      }
      var mine = PROJ().filter(function (p) { return p.status !== "arsip" || p.code === curP; })
        .filter(function (p) { return s.tier === "CEO" || !s.projects || !s.projects.length || s.projects.indexOf(p.code) >= 0 || sameUser(p.createdBy, s.username) || p.code === curP; });
      sel.innerHTML = mine.map(function (p) { return '<option value="' + esc(p.code) + '">' + esc(p.code + " · " + p.name) + "</option>"; }).join("");
      sel.value = curP;
      setActiveProject(curP);
    }
    if (sel) {
      renderProjectSelect();
      if (window.DAStore && DAStore.on) DAStore.on("projects", renderProjectSelect);
      sel.addEventListener("change", async function () {
        var from = window.DAStore ? DAStore.current() : load(K.project, "");
        var to = sel.value;
        window.dispatchEvent(new CustomEvent("da:before-project-switch", { detail: { from: from, to: to } }));
        if (window.DAStore) DAStore.setCurrent(to); else save(K.project, to);
        audit(s.username, "Ganti proyek aktif", to);
        if (window.DAStore && DAStore.flushPending) {
          try { await Promise.race([DAStore.flushPending(), new Promise(function (r) { setTimeout(r, 400); })]); } catch (e) {}
        }
        window.location.href = window.location.pathname + window.location.search;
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
  function setActiveProject(code) {
    var p = PROJ().filter(function (x) { return x.code === code; })[0] || PROJ()[0];
    if (p) $all("[data-active-project]").forEach(function (el) { el.textContent = p.code + " · " + p.name; });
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
    var isCEO = s.tier === "CEO";
    $all("[data-ceo-only]").forEach(function (el) { el.hidden = !isCEO; });

    var serverUsers = getUsers();
    var tiers = creatableTiers(s);
    var form = $("#user-form");
    var msg = $("#user-msg");
    var pf = form && form.querySelector('input[name="projects"]');
    function renderProjectCheckboxes() {
      if (!form) return;
      var fs = pf ? pf.closest("fieldset") : form.querySelector("fieldset");
      if (!fs) return;
      var checked = $all('input[name="projects"]:checked', fs).map(function (c) { return c.value; });
      fs.innerHTML = "<legend>Akses proyek</legend>" + PROJ().map(function (p) {
        return '<label class="check"><input type="checkbox" name="projects" value="' + esc(p.code) + '"' + (checked.indexOf(p.code) >= 0 ? " checked" : "") + '> ' + esc(p.code + " · " + p.name) + "</label>";
      }).join("");
    }
    renderProjectCheckboxes();
    if (window.DAStore && DAStore.on) DAStore.on("projects", renderProjectCheckboxes);

    async function refreshServerUsers() {
      var srv = await callServerAuth({ action: "list_users", csrf: getCsrf() });
      if (srv && srv.serverAvailable && srv.data && srv.data.ok && Array.isArray(srv.data.users)) {
        serverUsers = srv.data.users.map(sanitizeUser).filter(Boolean);
        setUsers(serverUsers);
      }
      renderUsers();
      renderPending();
      renderAudit();
      return srv;
    }

    if (!tiers.length) {
      $("#user-form-panel").hidden = true;
    } else {
      form.tier.innerHTML = tiers.map(function (t) { return "<option>" + esc(t) + "</option>"; }).join("");
      var syncDiv = function () { form.division.disabled = form.tier.value === "CEO"; };
      form.tier.addEventListener("change", syncDiv);
      form.division.innerHTML = DIVISIONS.filter(function (d) { return isCEO || d === s.division; })
        .map(function (d) { return "<option>" + esc(d) + "</option>"; }).join("");
      if (!isCEO) form.division.value = s.division;
      syncDiv();
      $("#creator-rule").textContent = isCEO
        ? "Sebagai CEO, Anda boleh membuat akun CEO (menyerahkan/membagi wewenang setara), Head, Team Leader, dan Staff di semua divisi. Akun langsung aktif."
        : "Sebagai Head " + s.division + ", Anda boleh mengajukan akun Team Leader dan Staff di divisi " + s.division + ". Akun baru aktif setelah disetujui CEO.";

      async function uploadStudioPhoto(file) {
        if (!file || !/^image\/(jpeg|png|webp)$/i.test(file.type || "")) {
          throw new Error("Pilih file gambar JPG, PNG, atau WebP.");
        }
        var blob = file, fname = file.name || "foto-tim.webp";
        if (window.DAImage && DAImage.compress) {
          var cmp = await DAImage.compress(file, { preset: "tim" });
          if (cmp && cmp.blob) { blob = cmp.blob; fname = cmp.name || fname; }
        }
        var fd = new FormData();
        fd.append("scope", "public");
        fd.append("kind", "tim");
        fd.append("preset", "tim");
        fd.append("csrf", getCsrf());
        fd.append("file", blob, fname);
        var res = await fetch(apiUrl("upload.php"), {
          method: "POST",
          credentials: "same-origin",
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
      photoBox.innerHTML = '<span class="label-like"><strong>Foto profil 1:1</strong> (untuk Tim Studio di situs publik)</span>' +
        '<div class="sig-field">' +
        '<div class="u-photo-prev" id="u-photo-prev"><span class="muted small">1:1</span></div>' +
        '<div class="btn-row">' +
        '<button type="button" class="btn btn--sm" id="u-photo-btn">Unggah foto 1:1</button>' +
        '<button type="button" class="btn btn--sm btn--danger" id="u-photo-clear" hidden>Hapus foto</button>' +
        '</div>' +
        '<input type="file" id="u-photo-file" class="sr-only" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp">' +
        '</div>' +
        '<span class="hint">Otomatis dipotong 1:1 (800×800 WebP/JPG). Jika disetujui CEO/Head dan opsi Tim Studio dicentang, foto otomatis tampil di halaman /studio/.</span>';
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
          newPhoto = await uploadStudioPhoto(f);
          paintPhoto();
          if (window.DAUI) DAUI.toast("Foto 1:1 siap disimpan bersama akun.", "ok");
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
        var tier = form.tier.value, div = tier === "CEO" ? "" : form.division.value;
        if (!/^[A-Za-z0-9._-]{4,32}$/.test(uname)) { show(msg, "Nama pengguna 4–32 karakter: huruf, angka, titik, minus, garis bawah.", false); return; }
        if (serverUsers.some(function (u) { return sameUser(u.username, uname); })) { show(msg, "Nama pengguna sudah dipakai.", false); return; }
        if (form.password.value.length < 8) { show(msg, "Kata sandi minimal 8 karakter.", false); return; }
        if (tiers.indexOf(tier) < 0) { show(msg, "Anda tidak boleh membuat akun dengan tingkat " + tier + ".", false); return; }
        if (!isCEO && div !== s.division) { show(msg, "Head hanya boleh membuat akun di divisinya sendiri.", false); return; }
        if (window.DASign && !newSig) { show(msg, "Tambahkan tanda tangan anggota baru dulu.", false); $("#u-sig-btn").focus(); return; }
        if (tier === "CEO") {
          var okCeo = await (window.DAUI ? DAUI.confirm("Akun " + uname + " akan mendapat wewenang CEO yang sama dengan Anda (semua deck, semua akun). Lanjutkan?", { title: "Konfirmasi akun CEO" }) : Promise.resolve(false));
          if (!okCeo) return;
        }

        var projects = tier === "CEO" ? PROJ().map(function (p) { return p.code; }) : $all('input[name="projects"]:checked', form).map(function (c) { return c.value; });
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
          var label = tier + (div ? " · " + div : "");
          if (isCEO) {
            audit(s.username, tier === "CEO" ? "Serahkan wewenang CEO" : "Buat akun", uname + " sebagai " + label + (showOnStudio ? " · tampil di Studio" : ""));
            show(msg, srv.data.message || ("Akun " + uname + " (" + label + ") berhasil dibuat dan bisa langsung dipakai masuk."), true);
          } else {
            audit(s.username, "Ajukan akun", uname + " sebagai " + label + " — menunggu persetujuan CEO");
            show(msg, srv.data.message || ("Pengajuan akun " + uname + " (" + label + ") terkirim. Akun aktif setelah disetujui CEO."), true);
          }
          form.reset(); if (!isCEO) form.division.value = s.division; syncDiv();
          await refreshServerUsers();
        } finally {
          if (btnSub) { btnSub.disabled = false; btnSub.textContent = "Buat akun"; }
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
      return s.tier === "Head" && (u.division === s.division || sameUser(u.username, s.username));
    }

    function canEditSign(u) {
      if (sameUser(u.username, s.username)) return true;
      return isCEO || canManage(s, u);
    }

    function renderUsers() {
      var list = serverUsers.filter(function (u) { return isCEO || u.division === s.division || sameUser(u.username, s.username); });
      $("#user-count").textContent = list.length + " akun";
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
        return "<tr><td><div class=\"u-name-cell\">" + avatar + "<div><strong>" + esc(u.name) + "</strong><br><span class=\"muted small\">" + esc(u.username) + "</span></div></div></td>" +
          "<td>" + esc(u.tier) + "</td><td>" + esc(u.division || "Semua") + "</td><td>" + esc((u.projects || []).join(", ") || "—") + "</td>" +
          "<td>" + status + "</td><td>" + sigCell + "</td><td>" + studioCell + "</td><td class=\"small\">" + esc(u.createdBy) + "<br>" + esc(u.createdAt) + "</td><td>" + actions + "</td></tr>";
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
              pBtn.disabled = true; pBtn.textContent = "Mengunggah…";
              try {
                var fd = new FormData();
                var blob = f, fn = f.name || "foto-tim.webp";
                if (window.DAImage && DAImage.compress) {
                  var cmp = await DAImage.compress(f, { preset: "tim" });
                  if (cmp && cmp.blob) { blob = cmp.blob; fn = cmp.name || fn; }
                }
                fd.append("scope", "public"); fd.append("kind", "tim"); fd.append("preset", "tim");
                fd.append("csrf", getCsrf()); fd.append("file", blob, fn);
                var up = await fetch(apiUrl("upload.php"), { method: "POST", credentials: "same-origin", body: fd });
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
        var body = '<div class="field"><label for="rp-pw">Kata sandi baru untuk ' + esc(u.username) + ' (min. 8 karakter)</label>' +
          '<div class="pw-wrap"><input id="rp-pw" type="password" autocomplete="new-password" required>' +
          '<button class="pw-toggle" type="button" data-pw-toggle="rp-pw" aria-label="Tampilkan kata sandi" aria-pressed="false">' + EYE_SHOW + '</button></div></div>' +
          '<p id="rp-err" class="form-msg form-msg--bad" role="alert" hidden></p>';
        DAUI.modal({
          title: "Reset kata sandi",
          body: body,
          dismiss: false,
          onOpen: function (w) { bindPasswordToggles(w); },
          buttons: [
            { label: "Batal", value: false },
            {
              label: "Simpan sandi baru",
              primary: true,
              value: async function (w, mbtn) {
                var v = w.querySelector("#rp-pw").value;
                var er = w.querySelector("#rp-err");
                er.hidden = true;
                if (v.length < 8) { er.textContent = "Kata sandi minimal 8 karakter."; er.hidden = false; return undefined; }
                var oldTxt = mbtn ? mbtn.textContent : "";
                if (mbtn) { mbtn.classList.add("is-busy"); mbtn.innerHTML = '<span class="ui-spin" aria-hidden="true"></span> Menyimpan…'; }
                try {
                  var srvRp = await callServerAuth({
                    action: "reset_password",
                    csrf: getCsrf(),
                    username: u.username,
                    newPassword: v
                  });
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

    function renderPending() {
      var box = $("#pending-rows");
      if (!box) return;
      var pend = serverUsers.filter(function (u) { return statusOf(u) === "pending" && (isCEO || sameUser(u.createdBy, s.username)); });
      $("#pending-count").textContent = pend.length ? pend.length + " menunggu" : "Tidak ada";
      box.innerHTML = pend.length ? pend.map(function (u) {
        var btns = isCEO
          ? '<div class="btn-row"><button type="button" class="btn btn--sm btn--primary" data-approve="1" data-u="' + esc(u.username) + '">Setujui</button><button type="button" class="btn btn--sm btn--danger" data-approve="0" data-u="' + esc(u.username) + '">Tolak</button></div>'
          : '<span class="badge badge--warn">Menunggu CEO</span>';
        var av = u.studioPhoto ? '<img class="u-avatar" src="' + esc(u.studioPhoto) + '" alt="" width="36" height="36">' : '';
        var studioTag = u.showOnStudio ? '<div style="margin-top:4px"><span class="badge badge--info">Tampil di /studio/ setelah disetujui</span></div>' : '';
        return "<tr><td><div class=\"u-name-cell\">" + av + "<div><strong>" + esc(u.name) + "</strong><br><span class=\"muted small\">" + esc(u.username) + "</span>" + studioTag + "</div></div></td><td>" + esc(u.tier) + " · " + esc(u.division) +
          "</td><td>" + esc(u.createdBy) + "<br><span class=\"muted small\">" + esc(u.createdAt) + "</span></td><td>" + btns + "</td></tr>";
      }).join("") : '<tr><td colspan="4" class="muted">Tidak ada pengajuan akun.</td></tr>';
    }
    var pendBox = $("#pending-rows");
    if (pendBox) pendBox.addEventListener("click", async function (e) {
      var b = e.target.closest("button[data-approve]");
      if (!b || !isCEO) return;
      var uname = b.getAttribute("data-u");
      var u = serverUsers.filter(function (x) { return sameUser(x.username, uname); })[0];
      if (!u) return;
      var ok = b.getAttribute("data-approve") === "1";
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
        audit(s.username, ok ? "Setujui akun" : "Tolak akun", u.username + " (diajukan " + u.createdBy + ")");
        if (window.DAUI) DAUI.toast("Akun " + u.username + (ok ? " disetujui." : " ditolak."), ok ? "ok" : "info");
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
    audit: audit,
    roleLabel: roleLabel,
    allowedDecks: allowedDecks,
    csrf: getCsrf,
    logout: doLogout,
    bindPasswordToggles: bindPasswordToggles,
    openChangePassword: openChangePassword
  };

  /* ---------- 13. Mulai ---------- */
  document.addEventListener("DOMContentLoaded", function () {
    if (document.body.getAttribute("data-page") === "login") { initLogin(); return; }
    initShell().then(function (s) {
      if (!s) return;
      initTabs();
      initDemoForms();
      if (document.body.getAttribute("data-deck") === "D11") initAccess(s);
    });
  });
})();
