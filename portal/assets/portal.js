/* =========================================================
   doing architecture — JS portal internal
   Autentikasi PBKDF2-SHA256 (Web Crypto API + Hostinger PHP),
   rate-limiting brute-force, idle timeout 30 menit, sesi maks. 8 jam,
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
    "Konstruksi": ["D3", "D4", "D5", "D9"],
    "Finance": ["D5", "D6"],
    "HR": ["D7"],
    "Administrasi": ["D1", "D2", "D8"]
  };

  var IDLE_MS = 30 * 60 * 1000;          // 30 menit tidak aktif → keluar otomatis
  var MAX_SESSION_MS = 8 * 60 * 60 * 1000; // 8 jam masa berlaku maksimal sesi
  var LEGACY_DEMO_USERS = ["admin157", "head.konstruksi", "head.desain", "sm.leis", "staf.finance", "tl.lapangan2"];

  // Akun CEO resmi — kata sandi disimpan sebagai hash PBKDF2-SHA256 (100.000 iterasi, salted).
  // Tidak ada kata sandi teks polos di kode maupun localStorage.
  var SEED_USERS = [
    {
      username: "Bonaventura",
      name: "Bonaventura",
      tier: "CEO",
      division: "",
      projects: ["DA-LEIS-2608"],
      active: true,
      status: "active",
      passSalt: "c70ee7340dc9ee011f5faf4bc8ed681c",
      passHash: "63c63eb606d727618ccab651e32a3777bd8312b5fade7801566aadb8c87edd3f",
      passIter: 100000,
      mustChangePass: true,
      createdBy: "sistem",
      createdAt: "2026-12-04"
    },
    {
      username: "RadyaAdyatma",
      name: "Radya Adyatma",
      tier: "CEO",
      division: "",
      projects: ["DA-LEIS-2608"],
      active: true,
      status: "active",
      passSalt: "4d263c6d17c5c2c896f0685dc9eb2b99",
      passHash: "3acc46a794a1e37e5f8a70fddc464f6d90fd022c3bc3b0dd2d29759cbecdddb1",
      passIter: 100000,
      mustChangePass: true,
      createdBy: "sistem",
      createdAt: "2026-12-04"
    }
  ];

  var EYE_SHOW = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z"/><circle cx="12" cy="12" r="3"/></svg>';
  var EYE_HIDE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';

  /* ---------- 2. Kriptografi (PBKDF2-SHA256) ---------- */
  function hexToBytes(hex) {
    var out = new Uint8Array(hex.length / 2);
    for (var i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
    return out;
  }
  function bytesToHex(buf) {
    var a = new Uint8Array(buf), s = "";
    for (var i = 0; i < a.length; i++) s += (a[i] < 16 ? "0" : "") + a[i].toString(16);
    return s;
  }
  function randomHex(nBytes) {
    var b = new Uint8Array(nBytes);
    if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(b);
    else for (var i = 0; i < nBytes; i++) b[i] = Math.floor(Math.random() * 256);
    return bytesToHex(b);
  }
  function safeEq(a, b) {
    a = String(a || ""); b = String(b || "");
    if (a.length !== b.length) return false;
    var diff = 0;
    for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
  }

  // Fallback SHA-256 + HMAC + PBKDF2 hanya bila crypto.subtle tak tersedia (mis. akses IP non-HTTPS)
  function sha256Bytes(msgBytes) {
    var K256 = [
      0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
      0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
      0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
      0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
      0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
      0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
      0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
      0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
    ];
    var H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
    var l = msgBytes.length, bitLen = l * 8;
    var padLen = ((l + 9 + 63) >> 6) << 6;
    var buf = new Uint8Array(padLen);
    buf.set(msgBytes); buf[l] = 0x80;
    var dv = new DataView(buf.buffer);
    dv.setUint32(padLen - 8, Math.floor(bitLen / 4294967296), false);
    dv.setUint32(padLen - 4, bitLen >>> 0, false);
    var W = new Uint32Array(64);
    for (var o = 0; o < padLen; o += 64) {
      for (var i = 0; i < 16; i++) W[i] = dv.getUint32(o + i * 4, false);
      for (i = 16; i < 64; i++) {
        var s0 = ((W[i-15] >>> 7) | (W[i-15] << 25)) ^ ((W[i-15] >>> 18) | (W[i-15] << 14)) ^ (W[i-15] >>> 3);
        var s1 = ((W[i-2] >>> 17) | (W[i-2] << 15)) ^ ((W[i-2] >>> 19) | (W[i-2] << 13)) ^ (W[i-2] >>> 10);
        W[i] = (W[i-16] + s0 + W[i-7] + s1) >>> 0;
      }
      var a=H[0],b=H[1],c=H[2],d=H[3],e=H[4],f=H[5],g=H[6],h=H[7];
      for (i = 0; i < 64; i++) {
        var S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        var ch = (e & f) ^ ((~e) & g);
        var t1 = (h + S1 + ch + K256[i] + W[i]) >>> 0;
        var S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var t2 = (S0 + maj) >>> 0;
        h=g; g=f; f=e; e=(d+t1)>>>0; d=c; c=b; b=a; a=(t1+t2)>>>0;
      }
      H[0]=(H[0]+a)>>>0; H[1]=(H[1]+b)>>>0; H[2]=(H[2]+c)>>>0; H[3]=(H[3]+d)>>>0;
      H[4]=(H[4]+e)>>>0; H[5]=(H[5]+f)>>>0; H[6]=(H[6]+g)>>>0; H[7]=(H[7]+h)>>>0;
    }
    var out = new Uint8Array(32), od = new DataView(out.buffer);
    for (i = 0; i < 8; i++) od.setUint32(i * 4, H[i], false);
    return out;
  }
  function hmacSha256(key, msg) {
    if (key.length > 64) key = sha256Bytes(key);
    var ik = new Uint8Array(64), ok = new Uint8Array(64);
    ik.fill(0x36); ok.fill(0x5c);
    for (var i = 0; i < key.length; i++) { ik[i] ^= key[i]; ok[i] ^= key[i]; }
    var inner = new Uint8Array(64 + msg.length); inner.set(ik); inner.set(msg, 64);
    var ih = sha256Bytes(inner);
    var outer = new Uint8Array(96); outer.set(ok); outer.set(ih, 64);
    return sha256Bytes(outer);
  }
  function pbkdf2Fallback(pwBytes, saltBytes, iter) {
    var sb = new Uint8Array(saltBytes.length + 4);
    sb.set(saltBytes); sb[saltBytes.length + 3] = 1;
    var u = hmacSha256(pwBytes, sb), out = new Uint8Array(u);
    for (var i = 1; i < iter; i++) {
      u = hmacSha256(pwBytes, u);
      for (var j = 0; j < 32; j++) out[j] ^= u[j];
    }
    return bytesToHex(out);
  }
  function utf8(str) {
    if (window.TextEncoder) return new TextEncoder().encode(str);
    var s = unescape(encodeURIComponent(str)), a = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
    return a;
  }
  function pbkdf2Hex(password, saltHex, iter) {
    iter = iter || 100000;
    var pwBytes = utf8(password), saltBytes = hexToBytes(saltHex);
    if (window.crypto && window.crypto.subtle) {
      return window.crypto.subtle.importKey("raw", pwBytes, { name: "PBKDF2" }, false, ["deriveBits"])
        .then(function (key) {
          return window.crypto.subtle.deriveBits({ name: "PBKDF2", salt: saltBytes, iterations: iter, hash: "SHA-256" }, key, 256);
        })
        .then(bytesToHex)
        .catch(function () { return pbkdf2Fallback(pwBytes, saltBytes, iter); });
    }
    return Promise.resolve(pbkdf2Fallback(pwBytes, saltBytes, iter));
  }
  function hashPassword(password) {
    var salt = randomHex(16), iter = 100000;
    return pbkdf2Hex(password, salt, iter).then(function (hash) {
      return { passSalt: salt, passHash: hash, passIter: iter };
    });
  }
  function verifyPassword(user, password) {
    if (!user || !user.passHash || !user.passSalt) return Promise.resolve(false);
    return pbkdf2Hex(password, user.passSalt, user.passIter || 100000).then(function (calc) {
      return safeEq(calc, user.passHash);
    });
  }

  /* ---------- 3. Penyimpanan (selalu dibungkus try/catch) ---------- */
  var K = { users: "da_users", session: "da_session", project: "da_project", audit: "da_audit", guard: "da_login_guard", ver: "da_auth_ver" };
  var AUTH_SCHEMA_VER = 2;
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

  function normProjects(list) {
    var out = [];
    var valid = PROJ().map(function (p) { return p.code; });
    (list || []).forEach(function (c) { var n = valid.indexOf(c) >= 0 ? c : valid[0]; if (out.indexOf(n) < 0) out.push(n); });
    return out.length ? out : ["DA-LEIS-2608"];
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function getUsers() {
    var users = load(K.users, null);
    var ver = load(K.ver, 0);
    var dirty = false;

    if (!Array.isArray(users) || !users.length || ver < AUTH_SCHEMA_VER) {
      // Migrasi dari prototipe lama: hapus akun demo bawaan & pastikan 2 akun CEO resmi ada
      var kept = Array.isArray(users) ? users.filter(function (u) {
        if (!u || !u.username) return false;
        if (LEGACY_DEMO_USERS.indexOf(String(u.username).toLowerCase()) >= 0) return false;
        return !!u.passHash; // hanya pertahankan akun yang sudah ter-hash
      }) : [];
      SEED_USERS.forEach(function (su) {
        if (!kept.some(function (u) { return u.username.toLowerCase() === su.username.toLowerCase(); })) {
          kept.push(clone(su));
        }
      });
      users = kept;
      save(K.ver, AUTH_SCHEMA_VER);
      dirty = true;
      // Hapus sesi demo lama jika ada
      var oldS = load(K.session, null);
      if (oldS && (oldS.demo || !oldS.token || LEGACY_DEMO_USERS.indexOf(String(oldS.username || "").toLowerCase()) >= 0)) {
        remove(K.session);
      }
    }

    users.forEach(function (u) {
      if ("password" in u) { delete u.password; dirty = true; }
      u.projects = normProjects(u.projects);
    });
    // Pastikan minimal satu CEO aktif selalu ada
    if (!activeCEOs(users)) {
      SEED_USERS.forEach(function (su) {
        if (!users.some(function (u) { return u.username.toLowerCase() === su.username.toLowerCase(); })) {
          users.unshift(clone(su)); dirty = true;
        }
      });
    }
    if (dirty) save(K.users, users);
    return users;
  }
  function setUsers(users) { save(K.users, users); }

  function isSessionValid(s) {
    if (!s || typeof s !== "object" || s.demo || !s.username || !s.token) return false;
    var now = Date.now();
    if (s.exp && now > s.exp) return false;
    if (s.lastActive && (now - s.lastActive) > IDLE_MS) return false;
    var u = getUsers().filter(function (x) { return x.username.toLowerCase() === String(s.username).toLowerCase(); })[0];
    if (!u || statusOf(u) !== "active") return false;
    return true;
  }
  function getSession() {
    var s = load(K.session, null);
    if (!storageOk || !isSessionValid(s)) return null;
    return s;
  }
  function setSession(s) { save(K.session, s); }
  function clearSession() { remove(K.session); setCsrf(""); }

  function audit(actor, action, detail) {
    var log = load(K.audit, []);
    log.unshift({ t: new Date().toISOString(), actor: actor, action: action, detail: detail });
    save(K.audit, log.slice(0, 300));
  }

  /* ---------- 4. Rate limiting brute-force ---------- */
  function getGuard() {
    var g = load(K.guard, null);
    return (g && typeof g === "object") ? g : { fails: 0, until: 0 };
  }
  function lockRemainingMs() {
    var g = getGuard();
    return g.until > Date.now() ? (g.until - Date.now()) : 0;
  }
  function recordFail(username) {
    var g = getGuard();
    g.fails = (g.fails || 0) + 1;
    var lockMs = 0;
    if (g.fails >= 10) lockMs = 15 * 60 * 1000;      // 15 menit
    else if (g.fails >= 5) lockMs = 5 * 60 * 1000;   // 5 menit
    if (lockMs) {
      g.until = Date.now() + lockMs;
      audit(username || "tamu", "Login terkunci", g.fails + " kali gagal · kunci " + Math.round(lockMs / 60000) + " mnt");
    } else {
      audit(username || "tamu", "Login gagal", "Percobaan ke-" + g.fails);
    }
    save(K.guard, g);
    return lockMs;
  }
  function resetGuard() { remove(K.guard); }

  /* ---------- 5. Aturan peran ---------- */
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
    if (!s || !target || target.username.toLowerCase() === s.username.toLowerCase()) return false;
    if (s.tier === "CEO") return true;
    if (s.tier === "Head") return target.division === s.division && rank(target.tier) > rank(s.tier);
    return false;
  }
  function statusOf(u) { return u.status || (u.active ? "active" : "inactive"); }
  function activeCEOs(users) { return users.filter(function (u) { return u.tier === "CEO" && statusOf(u) === "active"; }).length; }
  function roleLabel(s) { return s.tier + (s.division ? " · " + s.division : ""); }

  /* ---------- 6. Util & Toggle Sandi Terlihat ---------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(str) { return String(str == null ? "" : str).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function today() { return new Date().toISOString().slice(0, 10); }
  function base() { return document.body.getAttribute("data-base") || "./"; }

  function bindPasswordToggles(root) {
    $all("[data-pw-toggle]", root).forEach(function (btn) {
      if (btn._pwBound) return;
      btn._pwBound = true;
      btn.addEventListener("click", function () {
        var id = btn.getAttribute("data-pw-toggle");
        var input = (root && root.querySelector("#" + id)) || document.getElementById(id);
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

  /* ---------- 7. Integrasi opsional Hostinger PHP Auth ---------- */
  function callServerAuth(payload) {
    if (!window.fetch) return Promise.resolve(null);
    return fetch(base() + "api/auth.php", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify(payload)
    }).then(function (res) {
      var ct = res.headers.get("content-type") || "";
      if (ct.indexOf("application/json") < 0) return null; // pratinjau lokal tanpa PHP
      return res.json().then(function (data) { return { status: res.status, data: data }; });
    }).catch(function () { return null; });
  }

  /* ---------- 8. Halaman masuk ---------- */
  function initLogin() {
    getUsers();
    bindPasswordToggles(document);
    var form = $("#login-form");
    var msg = $("#login-msg");
    var submitBtn = $("#login-submit");
    var capBox = $("#captcha-img");
    var capIn = $("#captcha-input");
    var capBtn = $("#captcha-refresh");

    // CAPTCHA: pakai PHP server-side (api/captcha.php) di Hostinger, fallback SVG lokal untuk pratinjau
    var capState = { mode: "local", token: "", expected: "", exp: 0 };
    function makeLocalCaptcha() {
      var plus = Math.random() < 0.5;
      var a = plus ? (4 + Math.floor(Math.random() * 16)) : (12 + Math.floor(Math.random() * 17));
      var b = plus ? (2 + Math.floor(Math.random() * 14)) : (2 + Math.floor(Math.random() * (a - 3)));
      var ans = plus ? (a + b) : (a - b);
      var expr = a + (plus ? " + " : " - ") + b + " = ?";
      var lines = "";
      for (var i = 0; i < 5; i++) {
        lines += '<line x1="' + Math.floor(Math.random() * 180) + '" y1="' + Math.floor(Math.random() * 48) +
          '" x2="' + Math.floor(Math.random() * 180) + '" y2="' + Math.floor(Math.random() * 48) + '" stroke="#c8c8c8" stroke-width="1.2"/>';
      }
      var text = "", x = 14;
      for (i = 0; i < expr.length; i++) {
        var ch = expr.charAt(i), y = 28 + Math.floor(Math.random() * 8), rot = -8 + Math.floor(Math.random() * 17);
        text += '<text x="' + x + '" y="' + y + '" transform="rotate(' + rot + ' ' + x + ' ' + y + ')" font-family="monospace" font-size="22" font-weight="700" fill="#1a1a1a">' + esc(ch) + '</text>';
        x += ch === " " ? 9 : 14;
      }
      var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 48" width="180" height="48" role="img" aria-label="Kode verifikasi hitungan"><rect width="180" height="48" fill="#f4f4f4" rx="4"/>' + lines + text + '</svg>';
      capState = { mode: "local", token: "", expected: String(ans), exp: Date.now() + 300000 };
      if (capBox) capBox.innerHTML = svg;
    }
    function loadCaptcha() {
      if (capIn) capIn.value = "";
      if (!window.fetch) { makeLocalCaptcha(); return; }
      fetch(base() + "api/captcha.php?t=" + Date.now(), { credentials: "same-origin", headers: { Accept: "application/json" } })
        .then(function (res) {
          var ct = res.headers.get("content-type") || "";
          if (!res.ok || ct.indexOf("application/json") < 0) return null;
          return res.json();
        })
        .then(function (d) {
          if (d && d.ok && d.svg && d.token) {
            capState = { mode: "server", token: d.token, expected: "", exp: Date.now() + 300000 };
            if (capBox) capBox.innerHTML = d.svg;
          } else {
            makeLocalCaptcha();
          }
        })
        .catch(makeLocalCaptcha);
    }
    if (capBtn) capBtn.addEventListener("click", loadCaptcha);
    loadCaptcha();

    // Tampilkan alasan pengalihan (timeout / expired / logout)
    var q = new URLSearchParams(window.location.search);
    var reason = q.get("reason");
    if (reason === "timeout") show(msg, "Sesi Anda berakhir otomatis karena 30 menit tidak aktif. Silakan masuk kembali.", false);
    else if (reason === "expired") show(msg, "Sesi Anda telah berakhir. Silakan masuk kembali.", false);

    // Cek apakah sedang terkunci brute-force
    var lockTimer = null;
    function updateLockUI() {
      var rem = lockRemainingMs();
      if (rem > 0) {
        var sec = Math.ceil(rem / 1000);
        var m = Math.floor(sec / 60), s = sec % 60;
        show(msg, "Terlalu banyak percobaan gagal. Coba lagi dalam " + (m ? m + " mnt " : "") + s + " dtk.", false);
        if (submitBtn) submitBtn.disabled = true;
        if (!lockTimer) lockTimer = setInterval(updateLockUI, 1000);
      } else {
        if (lockTimer) { clearInterval(lockTimer); lockTimer = null; }
        if (submitBtn) submitBtn.disabled = false;
      }
    }
    updateLockUI();

    if (form) form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (lockRemainingMs() > 0) { updateLockUI(); return; }
      if (form.website && form.website.value.trim()) { show(msg, "Permintaan ditolak.", false); return; }
      var uRaw = form.username.value.trim();
      var uLower = uRaw.toLowerCase();
      var p = form.password.value;
      var capAns = capIn ? capIn.value.trim() : "";
      if (!uRaw || !p) { show(msg, "Nama pengguna dan kata sandi wajib diisi.", false); return; }
      if (!capAns) { show(msg, "Isi jawaban verifikasi keamanan (CAPTCHA) terlebih dahulu.", false); if (capIn) capIn.focus(); return; }
      if (capState.mode === "local") {
        if (Date.now() > capState.exp) { show(msg, "Kode verifikasi kedaluwarsa. Silakan isi soal baru.", false); loadCaptcha(); return; }
        if (capAns !== capState.expected) { show(msg, "Jawaban verifikasi (CAPTCHA) salah. Silakan coba lagi.", false); loadCaptcha(); if (capIn) capIn.focus(); return; }
      }

      if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = "Memeriksa…"; }

      var user = getUsers().filter(function (x) { return x.username.toLowerCase() === uLower; })[0];
      var verifyLocal = user ? verifyPassword(user, p) : Promise.resolve(false);

      Promise.all([verifyLocal, callServerAuth({
        action: "login",
        username: uRaw,
        password: p,
        captcha: capAns,
        captchaToken: capState.token,
        website: form.website ? form.website.value : ""
      })]).then(function (res) {
        var localOk = res[0], srv = res[1];
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = "Masuk"; }

        if (srv && srv.status === 429) {
          show(msg, (srv.data && srv.data.message) || "Terlalu banyak percobaan gagal.", false);
          loadCaptcha();
          return;
        }
        if (srv && srv.data && srv.data.captchaError) {
          show(msg, srv.data.message || "Jawaban verifikasi (CAPTCHA) salah.", false);
          loadCaptcha();
          if (capIn) capIn.focus();
          return;
        }
        var serverAvailable = !!(srv && srv.data && typeof srv.data.ok === "boolean");
        var ok = serverAvailable ? (srv.data.ok || localOk) : localOk;

        if (!user || !ok) {
          loadCaptcha();
          var locked = recordFail(uRaw);
          if (locked) { updateLockUI(); return; }
          var left = Math.max(0, 5 - (getGuard().fails % 5));
          show(msg, "Nama pengguna atau kata sandi salah." + (left <= 2 && left > 0 ? " (" + left + " percobaan lagi sebelum kunci sementara)" : ""), false);
          return;
        }
        var st = statusOf(user);
        if (st === "pending") { show(msg, "Akun ini masih menunggu persetujuan CEO.", false); loadCaptcha(); return; }
        if (st === "rejected") { show(msg, "Pembuatan akun ini ditolak CEO.", false); loadCaptcha(); return; }
        if (st !== "active") { show(msg, "Akun ini dinonaktifkan. Hubungi CEO atau Head divisi.", false); loadCaptcha(); return; }

        resetGuard();
        if (srv && srv.data && srv.data.csrf) setCsrf(srv.data.csrf);
        var now = Date.now();
        setSession({
          username: user.username,
          name: user.name,
          tier: user.tier,
          division: user.division || "",
          token: randomHex(24),
          issuedAt: now,
          lastActive: now,
          exp: now + MAX_SESSION_MS
        });
        audit(user.username, "Masuk", serverAvailable && srv.data.ok ? "Login berhasil (PHP + CAPTCHA)" : "Login berhasil (CAPTCHA)");
        window.location.href = "dashboard/";
      });
    });

    var s = getSession();
    var cur = $("#current-session");
    if (s && cur) { cur.hidden = false; cur.querySelector("span").textContent = s.name + " (" + roleLabel(s) + ")"; }
  }

  function show(el, text, ok) {
    if (!el) return;
    el.hidden = false; el.textContent = text;
    el.className = "form-msg " + (ok ? "form-msg--ok" : "form-msg--bad");
  }

  /* ---------- 9. Ganti kata sandi (mandiri dari Profil) ---------- */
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
      '<p id="cp-err" class="form-msg form-msg--bad" hidden></p>';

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
          value: function (wrap) {
            var oldPw = wrap.querySelector("#cp-old").value;
            var newPw = wrap.querySelector("#cp-new").value;
            var repPw = wrap.querySelector("#cp-rep").value;
            var errEl = wrap.querySelector("#cp-err");
            var fail = function (t) { errEl.textContent = t; errEl.hidden = false; };
            if (!oldPw || !newPw) { fail("Semua kolom wajib diisi."); return undefined; }
            if (newPw.length < 8) { fail("Kata sandi baru minimal 8 karakter."); return undefined; }
            if (newPw.toLowerCase() === s.username.toLowerCase()) { fail("Kata sandi baru tidak boleh sama dengan nama pengguna."); return undefined; }
            if (newPw !== repPw) { fail("Konfirmasi kata sandi baru tidak cocok."); return undefined; }
            return { oldPw: oldPw, newPw: newPw };
          }
        }
      ]
    }).then(function (res) {
      if (!res) return;
      var users = getUsers();
      var u = users.filter(function (x) { return x.username.toLowerCase() === s.username.toLowerCase(); })[0];
      if (!u) return;
      verifyPassword(u, res.oldPw).then(function (ok) {
        if (!ok) { DAUI.toast("Kata sandi saat ini salah.", "bad"); return; }
        return hashPassword(res.newPw).then(function (h) {
          u.passSalt = h.passSalt; u.passHash = h.passHash; u.passIter = h.passIter;
          u.mustChangePass = false;
          setUsers(users);
          audit(s.username, "Ganti kata sandi", "Pembaruan kata sandi mandiri");
          callServerAuth({ action: "change_password", currentPassword: res.oldPw, newPassword: res.newPw, csrf: getCsrf() });
          var tip = $("#sec-pass-tip"); if (tip) tip.remove();
          DAUI.toast("Kata sandi berhasil diperbarui.", "ok");
        });
      });
    });
  }

  /* ---------- 10. Kerangka halaman deck + pemantau sesi ---------- */
  function initShell() {
    var s = getSession();
    if (!s) {
      var raw = load(K.session, null);
      clearSession();
      var reason = (raw && raw.lastActive && (Date.now() - raw.lastActive) > IDLE_MS) ? "?reason=timeout" : (raw ? "?reason=expired" : "");
      window.location.href = base() + reason;
      return null;
    }

    // Pemantau aktivitas & auto-logout idle 30 menit
    var lastTouch = Date.now();
    function touch() {
      var now = Date.now();
      if (now - lastTouch < 30000) return;
      lastTouch = now;
      var cur = load(K.session, null);
      if (cur && cur.token === s.token) { cur.lastActive = now; setSession(cur); }
    }
    ["click", "keydown", "pointerdown", "scroll"].forEach(function (ev) {
      document.addEventListener(ev, touch, { passive: true });
    });
    setInterval(function () {
      var cur = load(K.session, null);
      if (!cur || !isSessionValid(cur)) {
        var idle = cur && cur.lastActive && (Date.now() - cur.lastActive) > IDLE_MS;
        clearSession();
        callServerAuth({ action: "logout" });
        window.location.href = base() + (idle ? "?reason=timeout" : "?reason=expired");
      }
    }, 30000);
    // Sinkron keluar lintas tab
    window.addEventListener("storage", function (e) {
      if (e.key === K.session && !e.newValue) window.location.href = base();
    });

    $all("[data-role-label]").forEach(function (el) { el.textContent = roleLabel(s); });
    $all("[data-user-name]").forEach(function (el) { el.textContent = s.name; });

    // Saran keamanan lembut bila masih memakai kata sandi awal
    var curUser = getUsers().filter(function (x) { return x.username.toLowerCase() === s.username.toLowerCase(); })[0];
    if (curUser && curUser.mustChangePass && !sessionStorage.getItem("da_tip_dismissed")) {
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
    $all(".sidenav [data-deck]").forEach(function (a) {
      a.parentElement.hidden = allowed.indexOf(a.getAttribute("data-deck")) < 0;
    });
    var deck = document.body.getAttribute("data-deck");
    if (deck && allowed.indexOf(deck) < 0) {
      var main = $("#isi");
      main.innerHTML = '<header><h1>Akses ditolak</h1><p>Peran <strong>' + esc(roleLabel(s)) +
        '</strong> tidak memiliki akses ke deck ini.</p></header><p><a class="btn btn--primary" href="' + base() + 'dashboard/">Kembali ke Dashboard</a></p>';
    }

    // Proyek aktif
    var sel = $("#project-select");
    if (sel) {
      var curP = window.DAStore ? DAStore.current() : load(K.project, "DA-LEIS-2608");
      var mine = PROJ().filter(function (p) { return p.status !== "arsip" || p.code === curP; })
        .filter(function (p) { return s.tier === "CEO" || !s.projects || !s.projects.length || s.projects.indexOf(p.code) >= 0 || p.createdBy === s.username || p.code === curP; });
      sel.innerHTML = mine.map(function (p) { return '<option value="' + esc(p.code) + '">' + esc(p.code + " · " + p.name) + "</option>"; }).join("");
      sel.value = curP;
      sel.addEventListener("change", function () {
        if (window.DAStore) DAStore.setCurrent(sel.value); else save(K.project, sel.value);
        audit(s.username, "Ganti proyek aktif", sel.value);
        window.location.reload();
      });
      setActiveProject(curP);
    }
    $all("[data-add-project]").forEach(function (el) { el.hidden = rank(s.tier) > rank("Head"); });

    // Dashboard: akun menunggu persetujuan CEO
    var apprList = $("#approval-list");
    if (apprList && s.tier === "CEO") {
      var pend = getUsers().filter(function (u) { return statusOf(u) === "pending"; });
      pend.forEach(function (u) {
        var li = document.createElement("li");
        li.innerHTML = "<span><strong>Akun baru: " + esc(u.username) + " (" + esc(u.tier) + " · " + esc(u.division) + ")</strong><br><span class=\"muted small\">Akses · diajukan " + esc(u.createdBy) + "</span></span>" +
          '<span class="btn-row"><a class="btn btn--sm" href="' + base() + 'akses/#persetujuan">Tinjau</a></span>';
        apprList.insertBefore(li, apprList.firstChild);
      });
      var cnt = $("#approval-count");
      if (cnt) cnt.textContent = (apprList.children.length) + " item";
    }

    var out = $("#logout");
    if (out) out.addEventListener("click", function () {
      audit(s.username, "Keluar", "");
      clearSession();
      callServerAuth({ action: "logout" }).then(function () { window.location.href = base(); });
    });
    return s;
  }
  function setActiveProject(code) {
    var p = PROJ().filter(function (x) { return x.code === code; })[0] || PROJ()[0];
    $all("[data-active-project]").forEach(function (el) { el.textContent = p.code + " · " + p.name; });
  }

  /* ---------- 11. Tab generik ---------- */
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
          document.getElementById(t.getAttribute("aria-controls")).hidden = j !== n;
        });
      }
    });
  }

  /* ---------- 12. Form generik ---------- */
  function initDemoForms() {
    $all("form[data-demo]").forEach(function (f) {
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        show(f.querySelector(".form-msg"), f.getAttribute("data-demo") || "Tersimpan.", true);
      });
    });
    var sync = $("[data-sync-toggle]");
    if (sync) sync.addEventListener("click", function () {
      var box = $(".sync");
      var off = box.classList.toggle("sync--offline");
      box.querySelector("span").textContent = off ? "● Offline — menunggu sinkron" : "● Tersinkron";
    });
  }

  /* ---------- 13. D11 Akses: akun & kasta ---------- */
  function initAccess(s) {
    var root = $("#akses-app");
    if (!root || !s) return;
    bindPasswordToggles(root);
    var isCEO = s.tier === "CEO";
    $all("[data-ceo-only]").forEach(function (el) { el.hidden = !isCEO; });

    var tiers = creatableTiers(s);
    var form = $("#user-form");
    var msg = $("#user-msg");
    var pf = form && form.querySelector('input[name="projects"]');
    if (pf) pf.closest("fieldset").innerHTML = "<legend>Akses proyek</legend>" + PROJ().map(function (p) {
      return '<label class="check"><input type="checkbox" name="projects" value="' + esc(p.code) + '"> ' + esc(p.code + " · " + p.name) + "</label>";
    }).join("");
    if (!tiers.length) { $("#user-form-panel").hidden = true; }
    else {
      form.tier.innerHTML = tiers.map(function (t) { return "<option>" + t + "</option>"; }).join("");
      var syncDiv = function () { form.division.disabled = form.tier.value === "CEO"; };
      form.tier.addEventListener("change", syncDiv);
      form.division.innerHTML = DIVISIONS.filter(function (d) { return isCEO || d === s.division; })
        .map(function (d) { return "<option>" + d + "</option>"; }).join("");
      if (!isCEO) form.division.value = s.division;
      syncDiv();
      $("#creator-rule").textContent = isCEO
        ? "Sebagai CEO, Anda boleh membuat akun CEO (menyerahkan/membagi wewenang setara), Head, Team Leader, dan Staff di semua divisi. Akun langsung aktif."
        : "Sebagai Head " + s.division + ", Anda boleh mengajukan akun Team Leader dan Staff di divisi " + s.division + ". Akun baru aktif setelah disetujui CEO.";

      var newSig = null, sigBox = document.createElement("div");
      sigBox.className = "field field--full";
      sigBox.innerHTML = '<span class="label-like"><strong>Tanda tangan</strong> (wajib)</span><div class="sig-field"><div class="esign__img" id="u-sig-prev"><span class="muted small">Belum ada</span></div><button type="button" class="btn btn--sm" id="u-sig-btn">Gambar / unggah tanda tangan</button></div><span class="hint">Dipakai untuk E-Sign dokumen. Pemilik akun bisa menggantinya lewat Profil (klik nama di bilah atas).</span>';
      form.insertBefore(sigBox, msg);
      var paintSig = function () { $("#u-sig-prev").innerHTML = newSig ? '<img src="' + esc(newSig) + '" alt="Pratinjau tanda tangan anggota baru">' : '<span class="muted small">Belum ada</span>'; $("#u-sig-btn").textContent = newSig ? "Ganti tanda tangan" : "Gambar / unggah tanda tangan"; };
      $("#u-sig-btn").addEventListener("click", function () {
        if (!window.DASign) return;
        DASign.pad({ title: "Tanda tangan " + (form.fullname.value.trim() || "anggota baru") }).then(function (img) { if (img) { newSig = img; paintSig(); } });
      });

      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var users = getUsers();
        var uname = form.username.value.trim();
        var tier = form.tier.value, div = tier === "CEO" ? "" : form.division.value;
        if (!/^[A-Za-z0-9._-]{4,32}$/.test(uname)) { show(msg, "Nama pengguna 4–32 karakter: huruf, angka, titik, minus, garis bawah.", false); return; }
        if (users.some(function (u) { return u.username.toLowerCase() === uname.toLowerCase(); })) { show(msg, "Nama pengguna sudah dipakai.", false); return; }
        if (form.password.value.length < 8) { show(msg, "Kata sandi minimal 8 karakter.", false); return; }
        if (tiers.indexOf(tier) < 0) { show(msg, "Anda tidak boleh membuat akun dengan tingkat " + tier + ".", false); return; }
        if (!isCEO && div !== s.division) { show(msg, "Head hanya boleh membuat akun di divisinya sendiri.", false); return; }
        if (window.DASign && !newSig) { show(msg, "Tambahkan tanda tangan anggota baru dulu.", false); $("#u-sig-btn").focus(); return; }
        if (tier === "CEO" && !window.confirm("Akun " + uname + " akan mendapat wewenang CEO yang sama dengan Anda (semua deck, semua akun). Lanjutkan?")) return;

        var projects = tier === "CEO" ? PROJ().map(function (p) { return p.code; }) : $all('input[name="projects"]:checked', form).map(function (c) { return c.value; });
        var status = isCEO ? "active" : "pending";
        var fullName = form.fullname.value.trim() || uname;
        var rawPw = form.password.value;
        var showOnStudio = !!(form.showOnStudio && form.showOnStudio.checked);

        hashPassword(rawPw).then(function (h) {
          var newUser = {
            username: uname,
            passSalt: h.passSalt,
            passHash: h.passHash,
            passIter: h.passIter,
            mustChangePass: true,
            name: fullName,
            tier: tier,
            division: div,
            projects: projects,
            active: status === "active",
            status: status,
            showOnStudio: showOnStudio,
            createdBy: s.username,
            createdAt: today()
          };
          users.push(newUser);
          setUsers(users);
          if (status === "active" && showOnStudio) syncUserToTeam(newUser, true);
          if (window.DASign && newSig) try { DASign.set(uname, newSig); } catch (err) { show(msg, err.message, false); }
          newSig = null; paintSig();
          var label = tier + (div ? " · " + div : "");
          if (!isCEO && window.DAStore && DAStore.notif) DAStore.notif.add(users.filter(function (u) { return u.tier === "CEO" && statusOf(u) === "active"; }).map(function (u) {
            return { to: u.username, type: "akun", text: s.name + " mengajukan akun " + uname + " (" + label + "), menunggu persetujuan Anda", href: "akses/#persetujuan", project: "_global" };
          }));
          if (isCEO) {
            audit(s.username, tier === "CEO" ? "Serahkan wewenang CEO" : "Buat akun", uname + " sebagai " + label + (showOnStudio ? " · tampil di Studio" : ""));
            show(msg, "Akun " + uname + " (" + label + ") berhasil dibuat dan bisa langsung dipakai masuk.", true);
          } else {
            audit(s.username, "Ajukan akun", uname + " sebagai " + label + " — menunggu persetujuan CEO");
            show(msg, "Pengajuan akun " + uname + " (" + label + ") terkirim. Akun aktif setelah disetujui CEO.", true);
          }
          form.reset(); if (!isCEO) form.division.value = s.division; syncDiv();
          renderUsers(); renderPending(); renderAudit();
        });
      });
    }

    // Keterhubungan Akun Karyawan ↔ Tim Studio (da_team + sync Hostinger)
    function loadTeamLocal() {
      var a = load("da_team", []);
      return Array.isArray(a) ? a : [];
    }
    function findTeamForUser(u, list) {
      var un = String(u.username || "").toLowerCase();
      return list.filter(function (m) {
        return m && (String(m.accountUsername || "").toLowerCase() === un || m.id === "tim-acc-" + un);
      })[0] || null;
    }
    function isShownOnStudio(u) {
      var m = findTeamForUser(u, loadTeamLocal());
      if (m) return m.status === "tayang";
      if (typeof u.showOnStudio === "boolean") return u.showOnStudio;
      // 2 akun CEO bawaan (Bonaventura & RadyaAdyatma) tampil bawaan di assets/data/team.js
      var un = String(u.username || "").toLowerCase();
      return un === "bonaventura" || un === "radyaadyatma";
    }
    function syncUserToTeam(u, showPublic) {
      var list = loadTeamLocal();
      var m = findTeamForUser(u, list);
      var un = String(u.username || "").toLowerCase();
      if (!m) {
        // Cocokkan ID bawaan tim-1 / tim-2 untuk CEO awal agar tidak duplikat dengan assets/data/team.js
        var defId = un === "bonaventura" ? "tim-1" : (un === "radyaadyatma" ? "tim-2" : "tim-acc-" + un);
        m = {
          id: defId,
          accountUsername: u.username,
          order: un === "bonaventura" ? 1 : (un === "radyaadyatma" ? 2 : (list.length + 3)),
          status: showPublic ? "tayang" : "draf",
          name: u.name || u.username,
          role: roleLabel(u),
          roleEn: roleLabel(u),
          photo: "",
          bio: "",
          bioEn: "",
          education: "",
          experience: "",
          specialties: "",
          resume: "",
          resumeEn: "",
          updated: new Date().toISOString()
        };
        list.push(m);
      } else {
        m.status = showPublic ? "tayang" : "draf";
        m.accountUsername = u.username;
        if (!m.name) m.name = u.name || u.username;
        if (!m.role) m.role = roleLabel(u);
        m.updated = new Date().toISOString();
      }
      save("da_team", list);
      // Coba sinkron langsung ke Hostinger bila PHP aktif
      if (window.fetch) {
        var csrf = getCsrf();
        if (csrf) {
          fetch(base() + "api/sync.php", {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json", "Accept": "application/json" },
            body: JSON.stringify({ kind: "tim", items: list, csrf: csrf })
          }).catch(function () {});
        }
      }
    }

    function canToggleStudio(u) {
      if (statusOf(u) !== "active") return false;
      if (isCEO) return true;
      return s.tier === "Head" && (u.division === s.division || u.username.toLowerCase() === s.username.toLowerCase());
    }

    function renderUsers() {
      var users = getUsers().filter(function (u) { return isCEO || u.division === s.division || u.username.toLowerCase() === s.username.toLowerCase(); });
      $("#user-count").textContent = users.length + " akun";
      $("#user-rows").innerHTML = users.map(function (u) {
        var st = statusOf(u);
        var status = { active: '<span class="badge badge--ok">Aktif</span>', inactive: '<span class="badge badge--bad">Nonaktif</span>',
          pending: '<span class="badge badge--warn">Menunggu CEO</span>', rejected: '<span class="badge badge--neutral">Ditolak</span>' }[st];
        var shown = st === "active" && isShownOnStudio(u);
        var studioCell = (st === "active")
          ? (shown ? '<span class="badge badge--ok">Tayang</span>' : '<span class="badge badge--neutral">Tersembunyi</span>') +
            (canToggleStudio(u)
              ? '<div class="btn-row" style="margin-top:6px"><button class="btn btn--sm" data-act="studio" data-u="' + esc(u.username) + '">' + (shown ? "Sembunyikan" : "Tampilkan") + '</button>' +
                '<a class="btn btn--sm" href="../jurnal/tim/#akun=' + encodeURIComponent(u.username) + '">Profil</a></div>'
              : "")
          : '<span class="muted small">—</span>';
        var canToggle = st === "active" || st === "inactive";
        var actions = canManage(s, u)
          ? '<div class="btn-row">' + (canToggle ? '<button class="btn btn--sm" data-act="toggle" data-u="' + esc(u.username) + '">' + (st === "active" ? "Nonaktifkan" : "Aktifkan") + '</button>' : "") +
            '<button class="btn btn--sm" data-act="reset" data-u="' + esc(u.username) + '">Reset sandi</button>' +
            (isCEO ? '<button class="btn btn--sm btn--danger" data-act="delete" data-u="' + esc(u.username) + '">Hapus</button>' : "") + "</div>"
          : '<span class="muted small">—</span>';
        return "<tr><td><strong>" + esc(u.name) + "</strong><br><span class=\"muted small\">" + esc(u.username) + "</span></td>" +
          "<td>" + esc(u.tier) + "</td><td>" + esc(u.division || "Semua") + "</td><td>" + esc((u.projects || []).join(", ") || "—") + "</td>" +
          "<td>" + status + "</td><td>" + studioCell + "</td><td class=\"small\">" + esc(u.createdBy) + "<br>" + esc(u.createdAt) + "</td><td>" + actions + "</td></tr>";
      }).join("");
    }

    $("#user-rows").addEventListener("click", function (e) {
      var btn = e.target.closest("button[data-act]");
      if (!btn) return;
      var users = getUsers();
      var u = users.filter(function (x) { return x.username === btn.getAttribute("data-u"); })[0];
      if (!u) return;
      var act = btn.getAttribute("data-act");
      if (act === "studio") {
        if (!canToggleStudio(u)) return;
        var next = !isShownOnStudio(u);
        u.showOnStudio = next;
        setUsers(users);
        syncUserToTeam(u, next);
        audit(s.username, next ? "Tampilkan di Studio" : "Sembunyikan dari Studio", u.username);
        if (window.DAUI) DAUI.toast(u.name + (next ? " ditampilkan di halaman /studio/." : " disembunyikan dari halaman /studio/."), "ok");
        renderUsers(); renderAudit();
        return;
      }
      if (!canManage(s, u)) return;
      if (act === "toggle") {
        if (statusOf(u) === "active" && u.tier === "CEO" && activeCEOs(users) <= 1) { window.alert("Harus ada minimal satu CEO aktif."); return; }
        u.active = statusOf(u) !== "active"; u.status = u.active ? "active" : "inactive";
        if (!u.active) { u.showOnStudio = false; syncUserToTeam(u, false); }
        audit(s.username, u.active ? "Aktifkan akun" : "Nonaktifkan akun", u.username);
        setUsers(users); renderUsers(); renderPending(); renderAudit();
      }
      if (act === "reset") {
        if (!window.DAUI) return;
        var body = '<div class="field"><label for="rp-pw">Kata sandi baru untuk ' + esc(u.username) + ' (min. 8 karakter)</label>' +
          '<div class="pw-wrap"><input id="rp-pw" type="password" autocomplete="new-password" required>' +
          '<button class="pw-toggle" type="button" data-pw-toggle="rp-pw" aria-label="Tampilkan kata sandi" aria-pressed="false">' + EYE_SHOW + '</button></div></div>' +
          '<p id="rp-err" class="form-msg form-msg--bad" hidden></p>';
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
              value: function (w) {
                var v = w.querySelector("#rp-pw").value;
                if (v.length < 8) { var er = w.querySelector("#rp-err"); er.textContent = "Kata sandi minimal 8 karakter."; er.hidden = false; return undefined; }
                return v;
              }
            }
          ]
        }).then(function (np) {
          if (!np) return;
          hashPassword(np).then(function (h) {
            u.passSalt = h.passSalt; u.passHash = h.passHash; u.passIter = h.passIter;
            u.mustChangePass = true;
            setUsers(users);
            audit(s.username, "Reset kata sandi", u.username);
            DAUI.toast("Kata sandi " + u.username + " diperbarui. Beri tahu pemilik akun.", "ok");
            renderAudit();
          });
        });
      }
      if (act === "delete") {
        if (u.tier === "CEO" && statusOf(u) === "active" && activeCEOs(users) <= 1) { window.alert("Harus ada minimal satu CEO aktif."); return; }
        if (!window.confirm("Hapus akun " + u.username + "?")) return;
        syncUserToTeam(u, false);
        users = users.filter(function (x) { return x !== u; });
        audit(s.username, "Hapus akun", u.username);
        setUsers(users); renderUsers(); renderPending(); renderAudit();
      }
    });

    function renderPending() {
      var box = $("#pending-rows");
      if (!box) return;
      var pend = getUsers().filter(function (u) { return statusOf(u) === "pending" && (isCEO || u.createdBy === s.username); });
      $("#pending-count").textContent = pend.length ? pend.length + " menunggu" : "Tidak ada";
      box.innerHTML = pend.length ? pend.map(function (u) {
        var btns = isCEO
          ? '<div class="btn-row"><button class="btn btn--sm btn--primary" data-approve="1" data-u="' + esc(u.username) + '">Setujui</button><button class="btn btn--sm btn--danger" data-approve="0" data-u="' + esc(u.username) + '">Tolak</button></div>'
          : '<span class="badge badge--warn">Menunggu CEO</span>';
        return "<tr><td><strong>" + esc(u.name) + "</strong><br><span class=\"muted small\">" + esc(u.username) + "</span></td><td>" + esc(u.tier) + " · " + esc(u.division) +
          "</td><td>" + esc(u.createdBy) + "<br><span class=\"muted small\">" + esc(u.createdAt) + "</span></td><td>" + btns + "</td></tr>";
      }).join("") : '<tr><td colspan="4" class="muted">Tidak ada pengajuan akun.</td></tr>';
    }
    var pendBox = $("#pending-rows");
    if (pendBox) pendBox.addEventListener("click", function (e) {
      var b = e.target.closest("button[data-approve]");
      if (!b || !isCEO) return;
      var users = getUsers();
      var u = users.filter(function (x) { return x.username === b.getAttribute("data-u"); })[0];
      if (!u) return;
      var ok = b.getAttribute("data-approve") === "1";
      u.status = ok ? "active" : "rejected"; u.active = ok; u.approvedBy = s.username;
      if (ok && u.showOnStudio) syncUserToTeam(u, true);
      audit(s.username, ok ? "Setujui akun" : "Tolak akun", u.username + " (diajukan " + u.createdBy + ")");
      setUsers(users); renderPending(); renderUsers(); renderAudit();
      if (window.DAStore && DAStore.notif && u.createdBy) DAStore.notif.add({ to: u.createdBy, type: "akun", project: "_global", href: "akses/",
        text: "Pengajuan akun " + u.username + (ok ? " disetujui " : " ditolak ") + s.name });
      if (window.DAUI) DAUI.toast("Akun " + u.username + (ok ? " disetujui." : " ditolak."), ok ? "ok" : "info");
    });

    function renderAudit() {
      var log = load(K.audit, []);
      var rows = log.slice(0, 40).map(function (r) {
        return "<tr><td class=\"small\">" + esc(r.t.replace("T", " ").slice(0, 16)) + "</td><td>" + esc(r.actor) + "</td><td>" + esc(r.action) + "</td><td>" + esc(r.detail) + "</td></tr>";
      }).join("");
      $("#audit-live").innerHTML = rows || '<tr><td colspan="4" class="muted">Belum ada aktivitas di browser ini.</td></tr>';
    }

    renderUsers(); renderPending(); renderAudit();
  }

  // API untuk skrip lain
  window.DAPortal = {
    session: getSession,
    users: getUsers,
    rank: rank,
    TIERS: TIERS,
    DIVISIONS: DIVISIONS,
    audit: audit,
    roleLabel: roleLabel,
    allowedDecks: allowedDecks,
    csrf: getCsrf,
    bindPasswordToggles: bindPasswordToggles,
    openChangePassword: openChangePassword
  };

  /* ---------- 14. Mulai ---------- */
  try { getUsers(); } catch (e) {}

  document.addEventListener("DOMContentLoaded", function () {
    if (document.body.getAttribute("data-page") === "login") { initLogin(); return; }
    var s = initShell();
    if (!s) return;
    initTabs();
    initDemoForms();
    if (document.body.getAttribute("data-deck") === "D11") initAccess(s);
  });
})();
