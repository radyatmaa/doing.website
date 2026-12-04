/* =========================================================
   doing architecture — Editor D10 › Tim Studio (CEO & Head)
   Kelola 12+ slot anggota tim (rasio 1:1) + Quick Resume pop-up.
   Foto dikompres otomatis lewat DAImage.compressToDataUrl (maks. 900 px).
   Sinkron langsung ke assets/data/team.js lewat portal/api/sync.php.
   ========================================================= */
(function () {
  "use strict";
  var KEY = "da_team";
  function $(s, r) { return (r || document).querySelector(s); }
  function $all(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function base() { return document.body.getAttribute("data-base") || "./"; }
  function siteRoot() { return base() + "../"; }
  function load(k, fb) { try { var r = localStorage.getItem(k); return r ? JSON.parse(r) : fb; } catch (e) { return fb; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function isHead() { return window.DAStore ? DAStore.atLeast("Head") : false; }
  function audit(a, d) { if (window.DAStore && DAStore.audit) try { DAStore.audit(a, d); } catch (e) {} }
  function sizeText(b) { return b >= 1048576 ? (b / 1048576).toFixed(1).replace(".", ",") + " MB" : Math.max(1, Math.round(b / 1024)) + " KB"; }
  function download(name, text) {
    var blob = new Blob([text], { type: "application/javascript" });
    var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  function seedList() { return Array.isArray(window.DA_TEAM) ? window.DA_TEAM : []; }
  function localList() { var a = load(KEY, []); return Array.isArray(a) ? a : []; }
  function allEntries() {
    var local = localList(), ids = {};
    local.forEach(function (e) { ids[e.id] = 1; });
    var seeds = seedList().filter(function (e) { return e && !ids[e.id]; }).map(function (e) { var c = clone(e); c._seed = true; return c; });
    return local.concat(seeds)
      .filter(function (e) { return e && e.status !== "dihapus"; })
      .sort(function (a, b) {
        var oa = parseInt(a.order, 10) || 9999, ob = parseInt(b.order, 10) || 9999;
        if (oa !== ob) return oa - ob;
        return String(a.name || "").localeCompare(String(b.name || ""));
      });
  }
  function exportList() {
    return allEntries().map(function (e) { var c = clone(e); delete c._seed; return c; });
  }
  function exportText(list) {
    return "/* doing architecture — data tim studio, diekspor dari portal " + new Date().toISOString().slice(0, 10) +
      ".\n   Unggah ke assets/data/team.js di hosting (Hostinger). */\nwindow.DA_TEAM = " + JSON.stringify(list, null, 1) + ";\n";
  }
  function syncToServer() {
    if (!window.fetch || !isHead()) return Promise.resolve({ ok: false, offline: true });
    var list = exportList();
    return fetch(base() + "api/sync.php", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({ kind: "tim", items: list, csrf: window.DAPortal && DAPortal.csrf ? DAPortal.csrf() : "" })
    }).then(function (res) {
      var ct = res.headers.get("content-type") || "";
      if (ct.indexOf("application/json") < 0) return { ok: false, offline: true };
      return res.json().then(function (d) {
        if (d && d.ok) audit("Sinkron Tim Studio ke situs", list.filter(function (x) { return x.status === "tayang"; }).length + " tayang");
        return d || { ok: false };
      });
    }).catch(function () { return { ok: false, offline: true }; });
  }

  var cur = null, picker = null;
  function showMsg(text, ok) {
    var m = $("#tm-msg"); if (!m) return;
    m.hidden = false; m.textContent = text; m.className = "form-msg " + (ok ? "form-msg--ok" : "form-msg--bad");
  }
  function hideMsg() { var m = $("#tm-msg"); if (m) m.hidden = true; }

  function pickPhoto() {
    if (!picker) {
      picker = document.createElement("input"); picker.type = "file"; picker.accept = "image/*"; picker.hidden = true;
      document.body.appendChild(picker);
    }
    picker.value = "";
    picker.onchange = function () {
      var f = picker.files && picker.files[0];
      if (!f || !window.DAImage) return;
      showMsg("Mengompres foto 1:1…", true);
      DAImage.compressToDataUrl(f, { maxSide: 900, quality: 0.82, target: 240 * 1024 }).then(function (r) {
        cur.photo = r.dataUrl;
        cur.photoInfo = "asli " + sizeText(r.origSize) + " → " + sizeText(r.size) + " (" + r.width + "×" + r.height + " px)";
        renderPhoto();
        showMsg("Foto dikompres: " + cur.photoInfo, true);
      }).catch(function (err) { showMsg((err && err.message) || "Foto tidak bisa diproses.", false); });
    };
    picker.click();
  }

  function renderPhoto() {
    var box = $("#tm-photo-prev"); if (!box) return;
    box.textContent = "";
    if (cur.photo) {
      var im = document.createElement("img"); im.src = cur.photo; im.alt = cur.name || "Foto profil";
      im.style.cssText = "width:140px;height:140px;object-fit:cover;border-radius:4px;border:1px solid var(--line);display:block";
      box.appendChild(im);
    } else {
      var ph = el("div", "", "Belum ada foto (1:1)");
      ph.style.cssText = "width:140px;height:140px;display:grid;place-items:center;border:1px dashed var(--line);border-radius:4px;font-size:12px;color:var(--ink-muted);text-align:center;padding:8px";
      box.appendChild(ph);
    }
    var inf = $("#tm-photo-info"); if (inf) inf.textContent = cur.photoInfo || "Rasio 1:1 · otomatis dikompres (maks. 900 px WebP/JPEG).";
  }

  function openEditor(m) {
    cur = clone(m); delete cur._seed;
    $("#tm-list-view").hidden = true;
    $("#tm-editor-view").hidden = false;
    hideMsg();
    $all("[data-tm]").forEach(function (f) {
      var k = f.getAttribute("data-tm");
      f.value = cur[k] == null ? "" : cur[k];
    });
    renderPhoto();
    window.scrollTo(0, 0);
  }

  function saveCurrent(sync) {
    $all("[data-tm]").forEach(function (f) {
      var k = f.getAttribute("data-tm");
      cur[k] = k === "order" ? (f.value ? parseInt(f.value, 10) : "") : f.value.trim();
    });
    if (!cur.name) { showMsg("Nama anggota tim wajib diisi.", false); return; }
    cur.updated = new Date().toISOString();
    var list = localList(), idx = -1;
    list.forEach(function (x, i) { if (x.id === cur.id) idx = i; });
    if (idx >= 0) list[idx] = clone(cur); else list.push(clone(cur));
    if (!save(KEY, list)) { showMsg("Gagal menyimpan: penyimpanan browser penuh.", false); return; }
    audit("Simpan profil tim", cur.name + " (" + cur.status + ")");
    if (sync) {
      showMsg("Menyimpan & menyinkronkan ke situs publik…", true);
      syncToServer().then(function (r) {
        if (r && r.ok) showMsg("Profil tersimpan dan langsung tayang di halaman /studio/ (www.doing-architecture.com)!", true);
        else if (r && !r.offline && r.message) showMsg("Tersimpan di browser ini, tetapi sinkron server gagal: " + r.message, false);
        else showMsg("Tersimpan di browser ini (pratinjau lokal). Buka /studio/ di browser ini untuk melihat hasilnya, atau unggah team.js.", true);
      });
    } else {
      showMsg("Profil tersimpan.", true);
    }
  }

  function deleteCurrent() {
    if (!cur) return;
    if (!window.confirm("Hapus profil “" + (cur.name || cur.id) + "”?")) return;
    var isSeed = seedList().some(function (x) { return x.id === cur.id; });
    var list = localList().filter(function (x) { return x.id !== cur.id; });
    if (isSeed) list.push({ id: cur.id, status: "dihapus", updated: new Date().toISOString() });
    save(KEY, list);
    audit("Hapus profil tim", cur.name || cur.id);
    cur = null;
    renderList();
    syncToServer().then(function (r) { if (r && r.ok && window.DAUI) DAUI.toast("Dihapus & disinkronkan ke situs publik.", "ok"); });
  }

  function activeAccounts() {
    var list = window.DAPortal && DAPortal.users ? DAPortal.users() : load("da_users", []);
    return (Array.isArray(list) ? list : []).filter(function (u) {
      return u && u.username && (u.status || (u.active ? "active" : "inactive")) === "active";
    });
  }
  function findProfileForAccount(u) {
    var un = String(u.username || "").toLowerCase();
    return allEntries().filter(function (m) {
      return m && (String(m.accountUsername || "").toLowerCase() === un || m.id === "tim-acc-" + un);
    })[0] || null;
  }
  function ensureProfileForAccount(u, status) {
    var existing = findProfileForAccount(u);
    if (existing) {
      var c = clone(existing);
      delete c._seed;
      c.accountUsername = u.username;
      if (status) c.status = status;
      return c;
    }
    var un = String(u.username || "").toLowerCase();
    var roleText = u.tier + (u.division ? " · " + u.division : "");
    return {
      id: un === "bonaventura" ? "tim-1" : (un === "radyaadyatma" ? "tim-2" : "tim-acc-" + un),
      accountUsername: u.username,
      order: allEntries().length + 1,
      status: status || "draf",
      name: u.name || u.username,
      role: roleText,
      roleEn: roleText,
      photo: "",
      photoInfo: "",
      bio: "",
      bioEn: "",
      education: "",
      experience: "",
      specialties: "",
      resume: "",
      resumeEn: "",
      updated: new Date().toISOString()
    };
  }
  function upsertTeam(item) {
    var list = localList(), idx = -1;
    list.forEach(function (x, i) { if (x.id === item.id) idx = i; });
    if (idx >= 0) list[idx] = clone(item); else list.push(clone(item));
    return save(KEY, list);
  }
  function syncAccountFlag(username, showPublic) {
    var users = load("da_users", []);
    if (!Array.isArray(users)) return;
    var un = String(username || "").toLowerCase(), changed = false;
    users.forEach(function (u) {
      if (u && String(u.username || "").toLowerCase() === un) { u.showOnStudio = !!showPublic; changed = true; }
    });
    if (changed) save("da_users", users);
  }

  function renderAccounts() {
    var tbody = $("#tm-acc-rows");
    if (!tbody) return;
    tbody.textContent = "";
    var accs = activeAccounts();
    if (!accs.length) {
      var tr0 = el("tr"); var td0 = el("td", "muted", "Belum ada akun karyawan aktif."); td0.colSpan = 4; tr0.appendChild(td0); tbody.appendChild(tr0); return;
    }
    accs.forEach(function (u) {
      var prof = findProfileForAccount(u);
      var shown = prof ? prof.status === "tayang" : false;
      var tr = el("tr");
      var td1 = el("td"); td1.appendChild(el("strong", "", u.name || u.username)); td1.appendChild(document.createElement("br")); td1.appendChild(el("span", "muted small", u.username));
      var td2 = el("td", "", u.tier + (u.division ? " · " + u.division : ""));
      var td3 = el("td"); td3.appendChild(el("span", "badge badge--" + (shown ? "ok" : "neutral"), shown ? "Tayang di /studio/" : "Disembunyikan"));
      var td4 = el("td");
      var row = el("div", "btn-row");
      var tog = el("button", "btn btn--sm" + (shown ? "" : " btn--primary"), shown ? "Sembunyikan" : "Tampilkan di Studio");
      tog.type = "button";
      tog.addEventListener("click", function () {
        var next = !shown;
        var p = ensureProfileForAccount(u, next ? "tayang" : "draf");
        p.updated = new Date().toISOString();
        upsertTeam(p);
        syncAccountFlag(u.username, next);
        audit(next ? "Tampilkan karyawan di Studio" : "Sembunyikan karyawan dari Studio", u.username);
        renderList();
        syncToServer().then(function (r) {
          if (window.DAUI) DAUI.toast(u.name + (next ? " ditampilkan di /studio/." : " disembunyikan dari /studio/") + (r && r.ok ? " (Tersinkron)" : ""), "ok");
        });
      });
      var ed = el("button", "btn btn--sm", "Sunting profil");
      ed.type = "button";
      ed.addEventListener("click", function () { openEditor(ensureProfileForAccount(u)); });
      row.appendChild(tog); row.appendChild(ed); td4.appendChild(row);
      tr.appendChild(td1); tr.appendChild(td2); tr.appendChild(td3); tr.appendChild(td4);
      tbody.appendChild(tr);
    });
  }

  function renderList() {
    $("#tm-editor-view").hidden = true;
    $("#tm-list-view").hidden = false;
    renderAccounts();
    var box = $("#tm-cards"); box.textContent = "";
    var list = allEntries();
    var pubCnt = list.filter(function (x) { return x.status === "tayang"; }).length;
    var draftCnt = list.length - pubCnt;
    $("#tm-info").textContent = pubCnt + " profil tayang di /studio/ · " + draftCnt + " slot draf siap diisi (total " + list.length + " slot).";

    list.forEach(function (m) {
      var c = el("article", "pf-card");
      var im = el("div", "pf-card__img");
      im.style.aspectRatio = "1 / 1";
      if (m.photo) { var i = document.createElement("img"); i.src = m.photo; i.alt = m.name || ""; i.loading = "lazy"; im.appendChild(i); }
      else im.textContent = "Foto 1:1";
      c.appendChild(im);
      var b = el("div", "pf-card__body");
      var tags = el("div", "pf-card__tags");
      tags.appendChild(el("span", "badge badge--" + (m.status === "tayang" ? "ok" : "neutral"), m.status === "tayang" ? "Tayang" : "Slot siap diisi"));
      if (m.order) tags.appendChild(el("span", "badge badge--info", "#" + m.order));
      if (m.accountUsername) tags.appendChild(el("span", "badge badge--neutral", "Akun: " + m.accountUsername));
      b.appendChild(tags);
      b.appendChild(el("h3", "", m.name || "(Tanpa nama)"));
      b.appendChild(el("p", "muted small", m.role || "—"));
      var row = el("div", "btn-row");
      var edit = el("button", "btn btn--sm btn--primary", m.status === "tayang" ? "Sunting" : "Isi slot");
      edit.type = "button";
      edit.addEventListener("click", function () { openEditor(m); });
      row.appendChild(edit);
      b.appendChild(row);
      c.appendChild(b); box.appendChild(c);
    });
  }

  function init() {
    var root = $("#tm-root"); if (!root) return;
    if (!isHead()) { $("#tm-denied").hidden = false; return; }
    $("#tm-app").hidden = false;

    $("#tm-new").addEventListener("click", function () {
      var list = allEntries();
      openEditor({
        id: "tim-" + Date.now().toString(36),
        order: list.length + 1,
        status: "tayang",
        name: "", role: "", roleEn: "", photo: "", photoInfo: "",
        bio: "", bioEn: "", education: "", experience: "", specialties: "",
        resume: "", resumeEn: ""
      });
    });
    $("#tm-back").addEventListener("click", function () { cur = null; renderList(); });
    $("#tm-photo-btn").addEventListener("click", pickPhoto);
    $("#tm-photo-rm").addEventListener("click", function () { if (!cur) return; cur.photo = ""; cur.photoInfo = ""; renderPhoto(); });
    $("#tm-save").addEventListener("click", function () {
      saveCurrent(true);
      if (cur && cur.accountUsername) syncAccountFlag(cur.accountUsername, cur.status === "tayang");
    });
    $("#tm-delete").addEventListener("click", function () {
      var acc = cur && cur.accountUsername;
      deleteCurrent();
      if (acc) syncAccountFlag(acc, false);
    });
    $("#tm-export").addEventListener("click", function () {
      var list = exportList();
      download("team.js", exportText(list));
      audit("Ekspor Tim Studio", list.length + " slot");
      $("#tm-sync-info").textContent = "team.js diunduh (" + list.filter(function (x) { return x.status === "tayang"; }).length + " profil tayang). Unggah ke assets/data/team.js.";
    });
    $("#tm-sync").addEventListener("click", function () {
      var b = $("#tm-sync"); b.disabled = true; b.textContent = "Menyinkronkan…";
      syncToServer().then(function (r) {
        b.disabled = false; b.textContent = "Sinkron langsung ke situs";
        if (r && r.ok) { $("#tm-sync-info").textContent = r.message || "Tersinkron ke /studio/."; if (window.DAUI) DAUI.toast($("#tm-sync-info").textContent, "ok"); }
        else if (r && !r.offline) { $("#tm-sync-info").textContent = "Gagal sinkron: " + (r.message || "periksa sesi masuk."); if (window.DAUI) DAUI.toast($("#tm-sync-info").textContent, "bad"); }
        else { $("#tm-sync-info").textContent = "Pratinjau lokal (tanpa PHP): perubahan sudah tampil di /studio/ browser ini. Gunakan Unduh team.js atau terbitkan di www.doing-architecture.com."; }
      });
    });
    renderList();
    // Buka langsung profil akun bila datang dari D11 Akses (#akun=username)
    var m = /^#akun=(.+)$/.exec(location.hash || "");
    if (m) {
      var uname = decodeURIComponent(m[1]).toLowerCase();
      var acc = activeAccounts().filter(function (u) { return u.username.toLowerCase() === uname; })[0];
      if (acc) openEditor(ensureProfileForAccount(acc));
    }
  }
  document.addEventListener("DOMContentLoaded", init);
})();
