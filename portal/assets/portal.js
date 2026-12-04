/* =========================================================
   doing architecture — JS portal internal (MOCK)
   PERINGATAN: ini hanya prototipe tampilan. Akun & password
   disimpan di localStorage browser, TIDAK aman. Login sungguhan
   nanti dibuat di server (portal.doing-architecture.com).
   ========================================================= */
(function () {
  "use strict";

  /* ---------- 1. Data dasar ---------- */
  var TIERS = ["CEO", "Head", "Team Leader", "Staff"];          // urutan = kasta (0 tertinggi)
  var DIVISIONS = ["Desain", "Konstruksi", "Finance", "HR", "Administrasi"];
  // Daftar proyek kini dikelola DAStore (store.js): tambah proyek oleh CEO/Head di portal/proyek/
  function PROJ() { return window.DAStore ? DAStore.projects.list() : [{ code: "DA-LEIS-2608", name: "Renovasi LEIS" }]; }
  var DECKS = ["D0", "D1", "D2", "D3", "D4", "D5", "D6", "D7", "D8", "D9", "D10", "D11"];
  // Deck milik tiap divisi (aturan mock sederhana)
  var DIV_DECKS = {
    "Desain": ["D3", "D10"],
    "Konstruksi": ["D3", "D4", "D5", "D9"],
    "Finance": ["D5", "D6"],
    "HR": ["D7"],
    "Administrasi": ["D1", "D2", "D8"]
  };
  // Akun bawaan prototipe. admin157 = CEO.
  var SEED_USERS = [
    { username: "admin157", password: "admin157", name: "Admin 157", tier: "CEO", division: "", projects: ["DA-LEIS-2608"], active: true, createdBy: "sistem", createdAt: "2026-12-01" },
    { username: "head.konstruksi", password: "demo1234", name: "Head Kontraktor (contoh)", tier: "Head", division: "Konstruksi", projects: ["DA-LEIS-2608"], active: true, createdBy: "admin157", createdAt: "2026-12-01" },
    { username: "head.desain", password: "demo1234", name: "Head Desain (contoh)", tier: "Head", division: "Desain", projects: ["DA-LEIS-2608"], active: true, createdBy: "admin157", createdAt: "2026-12-01" },
    { username: "sm.leis", password: "demo1234", name: "Site Manager LEIS (contoh)", tier: "Team Leader", division: "Konstruksi", projects: ["DA-LEIS-2608"], active: true, createdBy: "head.konstruksi", createdAt: "2026-12-02" },
    { username: "staf.finance", password: "demo1234", name: "Staf Keuangan (contoh)", tier: "Staff", division: "Finance", projects: ["DA-LEIS-2608"], active: true, createdBy: "admin157", createdAt: "2026-12-02" },
    { username: "tl.lapangan2", password: "demo1234", name: "Pelaksana Lapangan (contoh)", tier: "Team Leader", division: "Konstruksi", projects: ["DA-LEIS-2608"], active: false, status: "pending", createdBy: "head.konstruksi", createdAt: "2026-12-03" }
  ];
  var DEFAULT_SESSION = { username: "admin157", name: "Admin 157", tier: "CEO", division: "", demo: true };

  /* ---------- 2. Penyimpanan (selalu dibungkus try/catch) ---------- */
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

  function normProjects(list) {
    var out = [];
    var valid = PROJ().map(function (p) { return p.code; });
    (list || []).forEach(function (c) { var n = valid.indexOf(c) >= 0 ? c : valid[0]; if (out.indexOf(n) < 0) out.push(n); });
    return out.length ? out : ["DA-LEIS-2608"];
  }
  function getUsers() {
    var users = load(K.users, null);
    if (users && users.length) users.forEach(function (u) { u.projects = normProjects(u.projects); });
    if (!users || !users.length) { users = SEED_USERS.slice(); save(K.users, users); }
    // admin157 selalu ada
    if (!users.some(function (u) { return u.username === "admin157"; })) { users.unshift(SEED_USERS[0]); save(K.users, users); }
    return users;
  }
  function setUsers(users) { save(K.users, users); }

  function getSession() {
    var s = load(K.session, null);
    if (!storageOk) return DEFAULT_SESSION;     // storage diblok → bawaan CEO
    return s;
  }
  function setSession(s) { save(K.session, s); }

  function audit(actor, action, detail) {
    var log = load(K.audit, []);
    log.unshift({ t: new Date().toISOString(), actor: actor, action: action, detail: detail });
    save(K.audit, log.slice(0, 200));
  }

  /* ---------- 3. Aturan peran ---------- */
  function rank(tier) { var i = TIERS.indexOf(tier); return i < 0 ? 99 : i; }

  function allowedDecks(s) {
    if (!s) return [];
    if (s.tier === "CEO") return DECKS.slice();
    var own = DIV_DECKS[s.division] || [];
    var list = ["D0"].concat(own, ["D10"]);
    if (s.tier === "Head") list.push("D11");   // Head: kelola akun tim divisinya
    return DECKS.filter(function (d) { return list.indexOf(d) >= 0; });
  }

  /* Kasta penambahan akun:
     CEO  → boleh membuat CEO (serah/bagi wewenang setara), Head, Team Leader, Staff (semua divisi). Langsung aktif.
     Head → boleh membuat Team Leader, Staff (divisinya sendiri). WAJIB disetujui CEO dulu.
     Team Leader & Staff → tidak boleh membuat akun */
  function creatableTiers(s) {
    if (!s) return [];
    if (s.tier === "CEO") return ["CEO", "Head", "Team Leader", "Staff"];
    if (s.tier === "Head") return ["Team Leader", "Staff"];
    return [];
  }
  function canManage(s, target) {
    if (!s || !target || target.username === s.username) return false;
    if (s.tier === "CEO") return true;
    if (s.tier === "Head") return target.division === s.division && rank(target.tier) > rank(s.tier);
    return false;
  }
  function statusOf(u) { return u.status || (u.active ? "active" : "inactive"); }
  function activeCEOs(users) { return users.filter(function (u) { return u.tier === "CEO" && statusOf(u) === "active"; }).length; }
  function roleLabel(s) { return s.tier + (s.division ? " · " + s.division : ""); }

  /* ---------- 4. Util ---------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(str) { return String(str == null ? "" : str).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function today() { return new Date().toISOString().slice(0, 10); }
  function base() { return document.body.getAttribute("data-base") || "./"; }   // path ke /portal/

  /* ---------- 5. Halaman masuk ---------- */
  function initLogin() {
    getUsers();
    var form = $("#login-form");
    var msg = $("#login-msg");
    if (form) form.addEventListener("submit", function (e) {
      e.preventDefault();
      var u = form.username.value.trim().toLowerCase();
      var p = form.password.value;
      var user = getUsers().filter(function (x) { return x.username.toLowerCase() === u; })[0];
      if (!user || user.password !== p) { show(msg, "Nama pengguna atau kata sandi salah.", false); return; }
      var st = statusOf(user);
      if (st === "pending") { show(msg, "Akun ini masih menunggu persetujuan CEO.", false); return; }
      if (st === "rejected") { show(msg, "Pembuatan akun ini ditolak CEO.", false); return; }
      if (st !== "active") { show(msg, "Akun ini dinonaktifkan. Hubungi CEO atau Head divisi.", false); return; }
      setSession({ username: user.username, name: user.name, tier: user.tier, division: user.division || "" });
      audit(user.username, "Masuk", "Login berhasil");
      window.location.href = "dashboard/";            // selalu ke Dashboard
    });

    // Pemilih peran (mode demo, tanpa akun)
    var demo = $("#demo-form");
    if (demo) {
      var tier = demo.tier, div = demo.division;
      var syncDiv = function () { div.disabled = tier.value === "CEO"; };
      tier.addEventListener("change", syncDiv); syncDiv();
      demo.addEventListener("submit", function (e) {
        e.preventDefault();
        var t = tier.value || "CEO";
        var d = t === "CEO" ? "" : div.value;
        setSession({ username: "demo", name: "Pengguna demo", tier: t, division: d, demo: true });
        window.location.href = "dashboard/";
      });
    }
    var s = load(K.session, null);
    var cur = $("#current-session");
    if (s && cur) { cur.hidden = false; cur.querySelector("span").textContent = s.name + " (" + roleLabel(s) + ")"; }
  }

  function show(el, text, ok) {
    if (!el) return;
    el.hidden = false; el.textContent = text;
    el.className = "form-msg " + (ok ? "form-msg--ok" : "form-msg--bad");
  }

  /* ---------- 6. Kerangka halaman deck ---------- */
  function initShell() {
    var s = getSession();
    if (!s) { window.location.href = base(); return null; }

    $all("[data-role-label]").forEach(function (el) { el.textContent = roleLabel(s); });
    $all("[data-user-name]").forEach(function (el) { el.textContent = s.name + (s.demo ? " (demo)" : ""); });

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
        window.location.reload();          // muat ulang supaya semua data & laporan mengikuti proyek baru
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
      remove(K.session);
      window.location.href = base();
    });
    return s;
  }
  function setActiveProject(code) {
    var p = PROJ().filter(function (x) { return x.code === code; })[0] || PROJ()[0];
    $all("[data-active-project]").forEach(function (el) { el.textContent = p.code + " · " + p.name; });
  }

  /* ---------- 7. Tab generik ---------- */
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

  /* ---------- 8. Form demo (tidak mengirim) ---------- */
  function initDemoForms() {
    $all("form[data-demo]").forEach(function (f) {
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        show(f.querySelector(".form-msg"), f.getAttribute("data-demo") || "Tersimpan (prototipe — data tidak dikirim).", true);
      });
    });
    var sync = $("[data-sync-toggle]");
    if (sync) sync.addEventListener("click", function () {
      var box = $(".sync");
      var off = box.classList.toggle("sync--offline");
      box.querySelector("span").textContent = off ? "● Offline — 2 laporan menunggu sinkron" : "● Tersinkron · 08.42";
    });
  }

  /* ---------- 9. D11 Akses: akun & kasta ---------- */
  function initAccess(s) {
    var root = $("#akses-app");
    if (!root || !s) return;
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

      // tanda tangan wajib untuk anggota baru (digambar/diunggah sekarang, bisa diganti pemiliknya nanti)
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
        var uname = form.username.value.trim().toLowerCase();
        var tier = form.tier.value, div = tier === "CEO" ? "" : form.division.value;
        if (!/^[a-z0-9._-]{4,32}$/.test(uname)) { show(msg, "Nama pengguna 4–32 karakter: huruf kecil, angka, titik, minus, garis bawah.", false); return; }
        if (users.some(function (u) { return u.username === uname; })) { show(msg, "Nama pengguna sudah dipakai.", false); return; }
        if (form.password.value.length < 6) { show(msg, "Kata sandi minimal 6 karakter.", false); return; }
        if (tiers.indexOf(tier) < 0) { show(msg, "Anda tidak boleh membuat akun dengan tingkat " + tier + ".", false); return; }
        if (!isCEO && div !== s.division) { show(msg, "Head hanya boleh membuat akun di divisinya sendiri.", false); return; }
        if (window.DASign && !newSig) { show(msg, "Tambahkan tanda tangan anggota baru dulu.", false); $("#u-sig-btn").focus(); return; }
        if (tier === "CEO" && !window.confirm("Akun " + uname + " akan mendapat wewenang CEO yang sama dengan Anda (semua deck, semua akun). Lanjutkan?")) return;
        var projects = tier === "CEO" ? PROJ().map(function (p) { return p.code; }) : $all('input[name="projects"]:checked', form).map(function (c) { return c.value; });
        var status = isCEO ? "active" : "pending";
        users.push({ username: uname, password: form.password.value, name: form.fullname.value.trim() || uname,
          tier: tier, division: div, projects: projects, active: status === "active", status: status, createdBy: s.username, createdAt: today() });
        setUsers(users);
        if (window.DASign && newSig) try { DASign.set(uname, newSig); } catch (err) { show(msg, err.message, false); }
        newSig = null; paintSig();
        var label = tier + (div ? " · " + div : "");
        if (!isCEO && window.DAStore && DAStore.notif) DAStore.notif.add(users.filter(function (u) { return u.tier === "CEO" && statusOf(u) === "active"; }).map(function (u) {
          return { to: u.username, type: "akun", text: s.name + " mengajukan akun " + uname + " (" + label + "), menunggu persetujuan Anda", href: "akses/#persetujuan", project: "_global" };
        }));
        if (isCEO) {
          audit(s.username, tier === "CEO" ? "Serahkan wewenang CEO" : "Buat akun", uname + " sebagai " + label);
          show(msg, "Akun " + uname + " (" + label + ") berhasil dibuat dan bisa langsung dipakai masuk.", true);
        } else {
          audit(s.username, "Ajukan akun", uname + " sebagai " + label + " — menunggu persetujuan CEO");
          show(msg, "Pengajuan akun " + uname + " (" + label + ") terkirim. Akun aktif setelah disetujui CEO.", true);
        }
        form.reset(); if (!isCEO) form.division.value = s.division; syncDiv();
        renderUsers(); renderPending(); renderAudit();
      });
    }

    function renderUsers() {
      var users = getUsers().filter(function (u) { return isCEO || u.division === s.division || u.username === s.username; });
      $("#user-count").textContent = users.length + " akun";
      $("#user-rows").innerHTML = users.map(function (u) {
        var st = statusOf(u);
        var status = { active: '<span class="badge badge--ok">Aktif</span>', inactive: '<span class="badge badge--bad">Nonaktif</span>',
          pending: '<span class="badge badge--warn">Menunggu CEO</span>', rejected: '<span class="badge badge--neutral">Ditolak</span>' }[st];
        var canToggle = st === "active" || st === "inactive";
        var actions = canManage(s, u)
          ? '<div class="btn-row">' + (canToggle ? '<button class="btn btn--sm" data-act="toggle" data-u="' + esc(u.username) + '">' + (st === "active" ? "Nonaktifkan" : "Aktifkan") + '</button>' : "") +
            '<button class="btn btn--sm" data-act="reset" data-u="' + esc(u.username) + '">Reset sandi</button>' +
            (isCEO ? '<button class="btn btn--sm btn--danger" data-act="delete" data-u="' + esc(u.username) + '">Hapus</button>' : "") + "</div>"
          : '<span class="muted small">—</span>';
        return "<tr><td><strong>" + esc(u.name) + "</strong><br><span class=\"muted small\">" + esc(u.username) + "</span></td>" +
          "<td>" + esc(u.tier) + "</td><td>" + esc(u.division || "Semua") + "</td><td>" + esc((u.projects || []).join(", ") || "—") + "</td>" +
          "<td>" + status + "</td><td class=\"small\">" + esc(u.createdBy) + "<br>" + esc(u.createdAt) + "</td><td>" + actions + "</td></tr>";
      }).join("");
    }

    $("#user-rows").addEventListener("click", function (e) {
      var btn = e.target.closest("button[data-act]");
      if (!btn) return;
      var users = getUsers();
      var u = users.filter(function (x) { return x.username === btn.getAttribute("data-u"); })[0];
      if (!u || !canManage(s, u)) return;
      var act = btn.getAttribute("data-act");
      if (act === "toggle") {
        if (statusOf(u) === "active" && u.tier === "CEO" && activeCEOs(users) <= 1) { window.alert("Harus ada minimal satu CEO aktif."); return; }
        u.active = statusOf(u) !== "active"; u.status = u.active ? "active" : "inactive";
        audit(s.username, u.active ? "Aktifkan akun" : "Nonaktifkan akun", u.username);
      }
      if (act === "reset") {
        var np = window.prompt("Kata sandi baru untuk " + u.username + " (min. 6 karakter):", "");
        if (np === null) return;
        if (np.length < 6) { window.alert("Kata sandi minimal 6 karakter. Tidak ada yang diubah."); return; }
        u.password = np; audit(s.username, "Reset kata sandi", u.username);
        window.alert("Kata sandi " + u.username + " sudah diganti. Beri tahu pemilik akun.");
      }
      if (act === "delete") {
        if (u.tier === "CEO" && statusOf(u) === "active" && activeCEOs(users) <= 1) { window.alert("Harus ada minimal satu CEO aktif."); return; }
        if (!window.confirm("Hapus akun " + u.username + "? (Hanya di browser ini.)")) return;
        users = users.filter(function (x) { return x !== u; }); audit(s.username, "Hapus akun", u.username);
      }
      setUsers(users); renderUsers(); renderPending(); renderAudit();
    });

    // Persetujuan CEO untuk akun yang diajukan Head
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
      audit(s.username, ok ? "Setujui akun" : "Tolak akun", u.username + " (diajukan " + u.createdBy + ")");
      setUsers(users); renderPending(); renderUsers(); renderAudit();
      if (window.DAStore && DAStore.notif && u.createdBy) DAStore.notif.add({ to: u.createdBy, type: "akun", project: "_global", href: "akses/",
        text: "Pengajuan akun " + u.username + (ok ? " disetujui " : " ditolak ") + s.name });
      if (window.DAUI) DAUI.toast("Akun " + u.username + (ok ? " disetujui." : " ditolak."), ok ? "ok" : "info");
    });

    function renderAudit() {
      var log = load(K.audit, []);
      var rows = log.slice(0, 30).map(function (r) {
        return "<tr><td class=\"small\">" + esc(r.t.replace("T", " ").slice(0, 16)) + "</td><td>" + esc(r.actor) + "</td><td>" + esc(r.action) + "</td><td>" + esc(r.detail) + "</td></tr>";
      }).join("");
      $("#audit-live").innerHTML = rows || '<tr><td colspan="4" class="muted">Belum ada aktivitas di browser ini.</td></tr>';
    }

    var resetBtn = $("#reset-demo");
    if (resetBtn) resetBtn.addEventListener("click", function () {
      if (!window.confirm("Kembalikan daftar akun ke bawaan prototipe? Akun buatan Anda di browser ini akan hilang.")) return;
      save(K.users, SEED_USERS.slice()); save(K.audit, []); audit(s.username, "Reset data demo", "Akun dikembalikan ke bawaan");
      renderUsers(); renderAudit();
    });

    renderUsers(); renderPending(); renderAudit();
  }

  // API kecil untuk skrip lain
  window.DAPortal = { session: getSession, users: getUsers, rank: rank, TIERS: TIERS, DIVISIONS: DIVISIONS, audit: audit, roleLabel: roleLabel, allowedDecks: allowedDecks };

  /* ---------- 10. Mulai ---------- */
  // akun bawaan selalu tersedia di setiap halaman portal (nama pembuat/penyetuju laporan dibaca dari sini)
  try { getUsers(); } catch (e) { /* storage tidak tersedia: tetap jalan dengan sesi bawaan */ }

  document.addEventListener("DOMContentLoaded", function () {
    if (document.body.getAttribute("data-page") === "login") { initLogin(); return; }
    var s = initShell();
    initTabs();
    initDemoForms();
    if (document.body.getAttribute("data-deck") === "D11") initAccess(s);
  });
})();
