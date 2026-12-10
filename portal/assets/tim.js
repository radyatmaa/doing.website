/* =========================================================
   do/ing architecture — Editor D10 › Tim Studio (CEO & Head)
   Kelola 12+ slot anggota tim (rasio 1:1) + Quick Resume pop-up.
   Foto dikompres & diunggah biner ke portal/api/upload.php.
   Sinkron inkremental & terbit ke /studio/ lewat portal/api/sync.php.
   ========================================================= */
(function () {
  "use strict";
  var KEY = "da_team";
  var remoteVersion = null;
  var serverHydrated = false;
  var previewObjUrl = null;
  function $(s, r) { return (r || document).querySelector(s); }
  function $all(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function base() { return document.body.getAttribute("data-base") || "./"; }
  function siteRoot() { return base() + "../"; }
  function load(k, fb) { try { var r = localStorage.getItem(k); return r ? JSON.parse(r) : fb; } catch (e) { return fb; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function isHead() { return window.DAStore ? DAStore.atLeast("Head") : false; }
  function csrfTok() { return window.DAPortal && DAPortal.csrf ? DAPortal.csrf() : ""; }
  function audit(a, d) { if (window.DAStore && DAStore.audit) try { DAStore.audit(a, d); } catch (e) {} }
  function cleanEsc(v) { return String(v == null ? "" : v).replace(/\\u2014/g, "—"); }
  function sizeText(b) { return b >= 1048576 ? (b / 1048576).toFixed(1).replace(".", ",") + " MB" : Math.max(1, Math.round(b / 1024)) + " KB"; }
  function download(name, text) {
    var blob = new Blob([text], { type: "application/javascript" });
    var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function revokePreview() {
    if (previewObjUrl) { try { URL.revokeObjectURL(previewObjUrl); } catch (e) {} previewObjUrl = null; }
  }

  function seedList() { return Array.isArray(window.DA_TEAM) ? window.DA_TEAM : []; }
  function localList() { var a = load(KEY, []); return Array.isArray(a) ? a : []; }
  function allEntries() {
    var local = localList(), ids = {};
    local.forEach(function (e) { if (e && e.id) ids[e.id] = 1; });
    var seeds = serverHydrated ? [] : seedList().filter(function (e) { return e && !ids[e.id]; }).map(function (e) { var c = clone(e); c._seed = true; return c; });
    return local.concat(seeds)
      .filter(function (e) { return e && e.status !== "dihapus"; })
      .sort(function (a, b) {
        var oa = parseInt(a.order, 10) || 9999, ob = parseInt(b.order, 10) || 9999;
        if (oa !== ob) return oa - ob;
        return cleanEsc(a.name || "").localeCompare(cleanEsc(b.name || ""));
      });
  }
  function exportList() {
    return allEntries()
      .filter(function (e) { return e && e.status === "tayang"; })
      .map(function (e) {
        var c = clone(e);
        delete c._seed;
        ["name", "role", "roleEn", "bio", "bioEn"].forEach(function (k) {
          if (typeof c[k] === "string") c[k] = cleanEsc(c[k]);
        });
        return c;
      });
  }
  function exportText(list) {
    return "/* do/ing architecture — data tim studio, diekspor dari portal " + new Date().toISOString().slice(0, 10) +
      ".\n   Unggah ke assets/data/team.js di hosting (Hostinger). */\nwindow.DA_TEAM = " + JSON.stringify(list, null, 1) + ";\n";
  }
  var serverPubCount = null;
  function hydrateFromServer() {
    if (!window.fetch || !isHead()) return Promise.resolve({ ok: false, offline: true });
    return fetch(base() + "api/sync.php?kind=tim&_=" + Date.now(), {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Accept": "application/json" }
    }).then(function (res) {
      var ct = res.headers.get("content-type") || "";
      if (ct.indexOf("application/json") < 0) return { ok: false, offline: res.status === 0, message: "Server sync mengembalikan HTTP " + res.status };
      return res.json().then(function (d) {
        if (!d || !d.ok) return d || { ok: false };
        if (typeof d.version !== "undefined") remoteVersion = d.version;
        if (Array.isArray(d.items)) {
          serverPubCount = d.items.filter(function (x) { return x && x.status === "tayang"; }).length;
          if (d.items.length > 0 || localList().length === 0) {
            serverHydrated = true;
            save(KEY, d.items);
          }
        }
        return d;
      });
    }).catch(function () { return { ok: false, offline: true }; });
  }
  function syncAction(action, extra, _retried) {
    if (!window.fetch || !isHead()) return Promise.resolve({ ok: false, offline: true });
    var tok = csrfTok();
    var payload = Object.assign({
      action: action,
      kind: "tim",
      csrf: tok
    }, extra || {});
    if (remoteVersion != null && typeof payload.version === "undefined") payload.version = remoteVersion;
    return fetch(base() + "api/sync.php", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", "Accept": "application/json", "X-CSRF-Token": tok },
      body: JSON.stringify(payload)
    }).then(function (res) {
      var ct = res.headers.get("content-type") || "";
      if (ct.indexOf("application/json") < 0) {
        if (location.protocol === "file:") return { ok: false, offline: true };
        return { ok: false, offline: false, message: "Server mengembalikan respons non-JSON (HTTP " + res.status + "). Muat ulang halaman lalu sinkron ulang." };
      }
      return res.json().then(function (d) {
        if (res.status === 409) {
          if (d && typeof d.version !== "undefined") remoteVersion = d.version;
          if (!_retried) {
            var nextExtra = Object.assign({}, extra || {});
            delete nextExtra.version;
            return syncAction(action, nextExtra, true);
          }
          hydrateFromServer().then(function (hr) { if (hr && hr.ok) renderList(); });
          return { ok: false, conflict: true, message: (d && d.message) || "Versi server lebih baru, daftar dimuat ulang." };
        }
        if (d && typeof d.version !== "undefined") remoteVersion = d.version;
        if (d && d.ok && typeof d.count === "number") serverPubCount = d.count;
        if (d && d.ok && Array.isArray(d.items)) {
          serverHydrated = true;
          save(KEY, d.items);
          serverPubCount = d.items.filter(function (x) { return x && x.status === "tayang"; }).length;
        }
        if (d && d.ok && action === "publish") {
          audit("Sinkron Tim Studio ke situs", exportList().length + " tayang");
        }
        return d || { ok: false };
      });
    }).catch(function () { return { ok: false, offline: true }; });
  }
  function syncToServer() {
    return syncAction("publish", { items: exportList() });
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
      if (!f || !window.DAImage || !cur) return;
      var targetCur = cur;
      var cropP = (window.DACropper && DACropper.open)
        ? DACropper.open(f, {
            title: "Potong Foto Tim Studio (1:1) & Watermark",
            defaultRatio: "1:1",
            defaultGrid: "thirds",
            watermark: true
          })
        : Promise.resolve({ file: f });
      cropP.then(function (cropped) {
        if (!cropped) return;
        var srcFile = cropped.file || f;
        showMsg("Mengompres & mengunggah foto 1:1…", true);
        return DAImage.compress(srcFile, { maxSide: 900, quality: 0.82, target: 240 * 1024 }).then(function (r) {
          var box = $("#tm-photo-prev");
          if (box && window.URL && URL.createObjectURL) {
            revokePreview();
            previewObjUrl = URL.createObjectURL(r.blob || srcFile);
            box.textContent = "";
            var im = document.createElement("img");
            im.src = previewObjUrl;
            im.alt = cleanEsc(targetCur.name || "Pratinjau foto");
            im.style.cssText = "width:140px;height:140px;object-fit:cover;border-radius:4px;border:1px solid var(--line);display:block;opacity:.8";
            box.appendChild(im);
          }
          var tok = csrfTok();
          var fd = new FormData();
          fd.append("scope", "public");
          fd.append("kind", "tim");
          fd.append("preset", "tim");
          fd.append("csrf", tok);
          fd.append("file", r.blob, r.name || "tim.webp");
          return fetch(base() + "api/upload.php", {
            method: "POST",
            credentials: "same-origin",
            headers: { "X-CSRF-Token": tok },
            body: fd
          }).then(function (res) {
            var ct = res.headers.get("content-type") || "";
            if (ct.indexOf("application/json") < 0) throw new Error("Server upload tidak tersedia (pratinjau lokal tidak menyimpan biner).");
            return res.json().then(function (d) {
              if (!res.ok || !d || !d.ok || !d.url) throw new Error((d && d.message) || "Gagal mengunggah foto ke server.");
              revokePreview();
              targetCur.photo = d.url;
              targetCur.photoSrcset = d.srcset || "";
              targetCur.ogImage = d.ogImage || d.url;
              targetCur.photoWidth = d.width || r.width || "";
              targetCur.photoHeight = d.height || r.height || "";
              targetCur.photoInfo = "asli " + sizeText(d.origSize || f.size) + " → " + sizeText(d.size || r.size || (r.blob && r.blob.size) || srcFile.size) +
                " (" + targetCur.photoWidth + "×" + targetCur.photoHeight + " px)" + (cropped.watermarked ? " · watermark" : "");
              if (cur === targetCur) {
                renderPhoto();
                showMsg("Foto diunggah: " + targetCur.photoInfo, true);
              }
            });
          });
        });
      }).catch(function (err) {
        revokePreview();
        if (cur === targetCur) renderPhoto();
        showMsg((err && err.message) || "Foto tidak bisa diunggah.", false);
      });
    };
    picker.click();
  }

  function renderPhoto() {
    var box = $("#tm-photo-prev"); if (!box) return;
    box.textContent = "";
    if (cur.photo) {
      var im = document.createElement("img"); im.src = cur.photo; im.alt = cleanEsc(cur.name || "Foto profil");
      im.style.cssText = "width:140px;height:140px;object-fit:cover;border-radius:4px;border:1px solid var(--line);display:block";
      box.appendChild(im);
    } else {
      var ph = el("div", "", "Belum ada foto (1:1)");
      ph.style.cssText = "width:140px;height:140px;display:grid;place-items:center;border:1px dashed var(--line);border-radius:4px;font-size:12px;color:var(--ink-muted);text-align:center;padding:8px";
      box.appendChild(ph);
    }
    var inf = $("#tm-photo-info"); if (inf) inf.textContent = cur.photoInfo || "Rasio 1:1 · otomatis dikompres & diunggah ke media situs.";
  }

  function openEditor(m) {
    revokePreview();
    cur = clone(m); delete cur._seed;
    $("#tm-list-view").hidden = true;
    $("#tm-editor-view").hidden = false;
    var aiOut = $("#tm-ai-out"); if (aiOut) { aiOut.hidden = true; aiOut.textContent = ""; }
    hideMsg();
    $all("[data-tm]").forEach(function (f) {
      var k = f.getAttribute("data-tm");
      var v = cur[k] == null ? "" : cur[k];
      f.value = typeof v === "string" ? cleanEsc(v) : v;
    });
    renderPhoto();
    window.scrollTo(0, 0);
  }

  function saveCurrent(sync) {
    $all("[data-tm]").forEach(function (f) {
      var k = f.getAttribute("data-tm");
      cur[k] = k === "order" ? (f.value ? parseInt(f.value, 10) : "") : cleanEsc(f.value.trim());
    });
    if (!cur.name) { showMsg("Nama anggota tim wajib diisi.", false); return; }
    cur.updated = new Date().toISOString();
    var itemToSave = clone(cur);
    delete itemToSave._seed;
    var list = localList(), idx = -1;
    list.forEach(function (x, i) { if (x.id === itemToSave.id) idx = i; });
    if (idx >= 0) list[idx] = itemToSave; else list.push(itemToSave);
    if (!save(KEY, list)) { showMsg("Gagal menyimpan: penyimpanan browser penuh.", false); return; }
    audit("Simpan profil tim", cur.name + " (" + cur.status + ")");
    showMsg(sync ? "Menyimpan & menyinkronkan ke situs publik…" : "Menyimpan profil ke server…", true);
    syncAction("upsert_item", { item: itemToSave }).then(function (r1) {
      if (sync && r1 && r1.ok) return syncAction("publish", { items: exportList() });
      return r1;
    }).then(function (r) {
      if (r && r.ok) {
        showMsg(sync
          ? "Profil tersimpan dan langsung tayang di halaman /studio/ (www.doing-architecture.com)"
          : "Profil tersimpan di database portal.", true);
      } else if (r && !r.offline && r.message) {
        showMsg("Tersimpan lokal, sinkron server gagal: " + r.message, false);
      } else {
        showMsg(sync
          ? "Tersimpan di browser ini (pratinjau lokal). Gunakan Unduh team.js jika tanpa PHP."
          : "Profil tersimpan di browser ini.", true);
      }
    });
  }

  async function deleteCurrent() {
    if (!cur) return false;
    var label = cleanEsc(cur.name || cur.id);
    var ok = window.DAUI && DAUI.confirm
      ? await DAUI.confirm("Hapus profil “" + label + "”?", { title: "Hapus Profil Tim", okLabel: "Hapus", cancelLabel: "Batal", danger: true })
      : false;
    if (!ok) return false;
    var targetId = cur.id;
    var wasPublished = cur.status === "tayang";
    var isSeed = !serverHydrated && seedList().some(function (x) { return x.id === targetId; });
    var list = localList().filter(function (x) { return x.id !== targetId; });
    if (isSeed) list.push({ id: targetId, status: "dihapus", updated: new Date().toISOString() });
    save(KEY, list);
    audit("Hapus profil tim", label);
    revokePreview();
    cur = null;
    renderList();
    syncAction("delete_item", { id: targetId }).then(function (r1) {
      if (r1 && r1.ok && wasPublished) return syncAction("publish", { items: exportList() });
      return r1;
    }).then(function (r) {
      if (r && r.ok && window.DAUI) DAUI.toast("Dihapus & disinkronkan ke situs publik.", "ok");
    });
    return true;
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
      var idLow = String((m && m.id) || "").toLowerCase();
      return m && (String(m.accountUsername || "").toLowerCase() === un || idLow === "emp-" + un || idLow === "tim-acc-" + un);
    })[0] || null;
  }
  function ensureProfileForAccount(u, status) {
    var existing = findProfileForAccount(u);
    if (existing) {
      var c = clone(existing);
      delete c._seed;
      c.accountUsername = u.username;
      if (!c.photo && u.studioPhoto) c.photo = u.studioPhoto;
      if (status) c.status = status;
      return c;
    }
    var un = String(u.username || "").toLowerCase();
    var roleText = cleanEsc(u.studioRole || (u.tier + (u.division ? " · " + u.division : "")));
    return {
      id: un === "bonaventura" ? "tim-1" : (un === "radyaadyatma" ? "tim-2" : "emp-" + un),
      accountUsername: u.username,
      order: allEntries().length + 1,
      status: status || "draf",
      name: u.name || u.username,
      role: roleText,
      roleEn: roleText,
      photo: u.studioPhoto || "",
      photoInfo: u.studioPhoto ? "Disinkronkan dari profil akun." : "",
      bio: cleanEsc(u.studioBio || ""),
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
  function syncAccountFlag(username, showPublic, extra) {
    var users = load("da_users", []);
    if (!Array.isArray(users)) return;
    var un = String(username || "").toLowerCase(), changed = false;
    users.forEach(function (u) {
      if (u && String(u.username || "").toLowerCase() === un) {
        u.showOnStudio = !!showPublic;
        if (extra && typeof extra === "object") {
          if (typeof extra.photo === "string") u.studioPhoto = extra.photo;
          if (typeof extra.role === "string") u.studioRole = extra.role;
          if (typeof extra.bio === "string") u.studioBio = extra.bio;
        }
        changed = true;
      }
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
      var td1 = el("td");
      var cell = el("div", "tm-acc-cell");
      var avaSrc = (prof && prof.photo) || u.studioPhoto || "";
      if (avaSrc) {
        var avImg = document.createElement("img");
        avImg.className = "tm-acc-ava";
        avImg.src = avaSrc;
        avImg.alt = cleanEsc(u.name || u.username);
        avImg.loading = "lazy";
        cell.appendChild(avImg);
      } else {
        var ini = (cleanEsc(u.name || u.username).trim().slice(0, 2) || "DA").toUpperCase();
        cell.appendChild(el("span", "tm-acc-ava", ini));
      }
      var nameWrap = el("div");
      nameWrap.appendChild(el("strong", "", cleanEsc(u.name || u.username)));
      nameWrap.appendChild(document.createElement("br"));
      nameWrap.appendChild(el("span", "muted small", u.username + (avaSrc ? " · Foto 1:1 terhubung" : " · Belum ada foto")));
      cell.appendChild(nameWrap);
      td1.appendChild(cell);
      var td2 = el("td", "", cleanEsc(u.tier + (u.division ? " · " + u.division : "")));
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
        syncAccountFlag(u.username, next, { photo: p.photo || "", role: p.role || "", bio: p.bio || "" });
        audit(next ? "Tampilkan karyawan di Studio" : "Sembunyikan karyawan dari Studio", u.username);
        renderList();
        syncAction("upsert_item", { item: p }).then(function (r1) {
          if (r1 && r1.ok) return syncAction("publish", { items: exportList() });
          return r1;
        }).then(function (r) {
          if (window.DAUI) DAUI.toast(cleanEsc(u.name) + (next ? " ditampilkan di /studio/." : " disembunyikan dari /studio/") + (r && r.ok ? " (Tersinkron)" : ""), "ok");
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
    var srvHint = "";
    if (serverPubCount !== null) {
      srvHint = serverPubCount === pubCnt
        ? " · Server publik sinkron (" + serverPubCount + " tayang)."
        : " · PERHATIAN: Server publik baru memiliki " + serverPubCount + " tayang (browser ini " + pubCnt + " tayang) — klik \"Sinkron langsung ke situs\"!";
    }
    $("#tm-info").textContent = pubCnt + " profil tayang di /studio/ · " + draftCnt + " slot draf siap diisi (total " + list.length + " slot)." + srvHint;

    list.forEach(function (m) {
      var c = el("article", "pf-card");
      var im = el("div", "pf-card__img");
      im.style.aspectRatio = "1 / 1";
      if (m.photo) { var i = document.createElement("img"); i.src = m.photo; i.alt = cleanEsc(m.name || ""); i.loading = "lazy"; im.appendChild(i); }
      else im.textContent = "Foto 1:1";
      c.appendChild(im);
      var b = el("div", "pf-card__body");
      var tags = el("div", "pf-card__tags");
      tags.appendChild(el("span", "badge badge--" + (m.status === "tayang" ? "ok" : "neutral"), m.status === "tayang" ? "Tayang" : "Slot siap diisi"));
      if (m.order) tags.appendChild(el("span", "badge badge--info", "#" + m.order));
      if (m.accountUsername) tags.appendChild(el("span", "badge badge--neutral", "Akun: " + m.accountUsername));
      b.appendChild(tags);
      b.appendChild(el("h3", "", cleanEsc(m.name || "(Tanpa nama)")));
      b.appendChild(el("p", "muted small", cleanEsc(m.role || "—")));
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
    $("#tm-denied").hidden = true;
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
    $("#tm-photo-rm").addEventListener("click", function () {
      if (!cur) return;
      cur.photo = ""; cur.photoSrcset = ""; cur.ogImage = ""; cur.photoWidth = ""; cur.photoHeight = ""; cur.photoInfo = "";
      renderPhoto();
    });
    function runTeamAi(task) {
      if (!cur) return;
      $all("[data-tm]").forEach(function (f) {
        var k = f.getAttribute("data-tm");
        cur[k] = k === "order" ? (f.value ? parseInt(f.value, 10) : "") : cleanEsc(f.value.trim());
      });
      if (!cur.name && !cur.bio && !cur.resume) {
        showMsg("Isi nama, jabatan, atau bio terlebih dahulu sebelum memakai AI.", false);
        return;
      }
      var b1 = $("#tm-ai-tr"), b2 = $("#tm-ai-polish"), out = $("#tm-ai-out");
      if (b1) b1.disabled = true;
      if (b2) b2.disabled = true;
      if (out) { out.hidden = false; out.textContent = "Memproses profil dengan Gemini AI…"; }
      var tok = csrfTok();
      fetch(base() + "api/ai.php", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", Accept: "application/json", "X-CSRF-Token": tok },
        body: JSON.stringify({
          action: "team_ai",
          csrf: tok,
          task: task,
          profile: {
            name: cur.name || "",
            role: cur.role || "",
            bio: cur.bio || "",
            resume: cur.resume || "",
            education: cur.education || "",
            experience: cur.experience || "",
            specialties: cur.specialties || ""
          }
        })
      }).then(function (r) {
        return r.json().catch(function () { return { ok: false, message: "Server AI tidak tersedia (HTTP " + r.status + ")." }; });
      }).then(function (d) {
        if (!d || !d.ok || !d.result) {
          showMsg((d && d.message) || "Gagal memproses AI profil tim.", false);
          if (out) { out.hidden = true; out.textContent = ""; }
          return;
        }
        var r = d.result;
        ["role", "bio", "resume", "roleEn", "bioEn", "resumeEn"].forEach(function (k) {
          if (typeof r[k] === "string" && r[k].trim()) cur[k] = cleanEsc(r[k].trim());
        });
        $all("[data-tm]").forEach(function (f) {
          var k = f.getAttribute("data-tm");
          var v = cur[k] == null ? "" : cur[k];
          f.value = typeof v === "string" ? cleanEsc(v) : v;
        });
        showMsg((task === "polish" ? "Bio, grammar (ID), dan terjemahan EN berhasil dipoles" : "Profil berhasil diterjemahkan ke English") + " (" + (d.model || "Gemini") + "). Klik Simpan & sinkron untuk menyimpan.", true);
        if (out) {
          out.hidden = false;
          out.textContent = r.notes ? "Catatan AI: " + r.notes : "Kolom profil telah diperbarui. Periksa hasilnya lalu klik Simpan & sinkron.";
        }
      }).catch(function () {
        showMsg("Tidak dapat menghubungi endpoint AI di server.", false);
        if (out) { out.hidden = true; out.textContent = ""; }
      }).finally(function () {
        if (b1) b1.disabled = false;
        if (b2) b2.disabled = false;
      });
    }
    var aiTr = $("#tm-ai-tr"); if (aiTr) aiTr.addEventListener("click", function () { runTeamAi("translate_en"); });
    var aiPol = $("#tm-ai-polish"); if (aiPol) aiPol.addEventListener("click", function () { runTeamAi("polish"); });
    $("#tm-save").addEventListener("click", function () {
      saveCurrent(true);
      if (cur && cur.accountUsername) {
        syncAccountFlag(cur.accountUsername, cur.status === "tayang", {
          photo: cur.photo || "",
          role: cur.role || "",
          bio: cur.bio || ""
        });
      }
    });
    $("#tm-delete").addEventListener("click", async function () {
      var acc = cur && cur.accountUsername;
      var ok = await deleteCurrent();
      if (ok && acc) syncAccountFlag(acc, false);
    });
    $("#tm-export").addEventListener("click", function () {
      var list = exportList();
      download("team.js", exportText(list));
      audit("Ekspor Tim Studio", list.length + " tayang");
      $("#tm-sync-info").textContent = "team.js diunduh (" + list.length + " profil tayang). Unggah ke assets/data/team.js.";
    });
    $("#tm-sync").addEventListener("click", function () {
      var b = $("#tm-sync"); b.disabled = true; b.textContent = "Menyinkronkan…";
      syncToServer().then(function (r) {
        b.disabled = false; b.textContent = "Sinkron langsung ke situs";
        if (r && r.ok) {
          renderList();
          $("#tm-sync-info").textContent = r.message || "Tersinkron ke /studio/.";
          if (window.DAUI) DAUI.toast($("#tm-sync-info").textContent, "ok");
        }
        else if (r && !r.offline) { $("#tm-sync-info").textContent = "Gagal sinkron: " + (r.message || "periksa sesi masuk."); if (window.DAUI) DAUI.toast($("#tm-sync-info").textContent, "bad"); }
        else { $("#tm-sync-info").textContent = "Pratinjau lokal (tanpa PHP): perubahan sudah tampil di /studio/ browser ini. Gunakan Unduh team.js atau terbitkan di www.doing-architecture.com."; }
      });
    });
    renderList();
    hydrateFromServer().then(function (r) {
      if (r && r.ok) renderList();
      // Buka langsung profil akun bila datang dari D11 Akses (#akun=username)
      var m = /^#akun=(.+)$/.exec(location.hash || "");
      if (m) {
        var uname = decodeURIComponent(m[1]).toLowerCase();
        var acc = activeAccounts().filter(function (u) { return u.username.toLowerCase() === uname; })[0];
        if (acc) openEditor(ensureProfileForAccount(acc));
      }
    });
  }
  function start() {
    var readyP = (window.DAStore && typeof DAStore.ready === "function") ? DAStore.ready().catch(function () {}) : Promise.resolve();
    readyP.then(init);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
