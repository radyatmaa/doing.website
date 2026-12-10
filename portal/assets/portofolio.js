/* =========================================================
   do/ing architecture — Editor D10 (Portofolio, Jurnal, Situs)
   Satu mesin, tiga halaman (atribut data-kind pada #pf-root):
     portofolio : cerita proyek  — localStorage "da_portfolio", menulis & menerbitkan: Head/CEO
     jurnal     : artikel jurnal — localStorage "da_jurnal", menulis: semua peran D10; menerbitkan: Head/CEO
                  (peran lain "Ajukan terbit" -> status review -> Head/CEO menerbitkan)
     site       : ringkasan + pengaturan halaman Jurnal ("da_jurnal_settings") + ekspor berkas data
   Bentuk entri: {id, slug, status:"draf"|"review"|"tayang", author, authorUser, created, updated, publishedAt,
     cover, coverInfo, [location,year,type,scope,area | category],
     t:{id:{title,sub,summary,blocks}, en:{...}}}
   Blok: {k:"p",runs:[{x,b,i,a}]} {k:"h",text} {k:"q",text} {k:"img",src,cap,alt,info} {k:"ul",items:[]}
   Gambar dikompres lewat DAImage.compress dan diunggah biner ke portal/api/upload.php.
   ========================================================= */
(function () {
  "use strict";
  var AUD = "da_audit", SETKEY = "da_jurnal_settings";
  var STORE_LIMIT = 5000000, SOFT = 0.7, HARD = 0.9;      // karakter localStorage (± 5 MB)

  var KINDS = {
    portofolio: { name: "portofolio", key: "da_portfolio", seed: "DA_PORTFOLIO", noun: "cerita", Noun: "Cerita", file: "portfolio.js", dataPath: "assets/data/portfolio.js",
      pathId: "proyek/kabar/", pathEn: "en/projects/stories/", ownerOnly: true },
    jurnal: { name: "jurnal", key: "da_jurnal", seed: "DA_JURNAL", noun: "artikel", Noun: "Artikel", file: "jurnal.js", dataPath: "assets/data/jurnal.js",
      pathId: "jurnal/baca/", pathEn: "en/journal/read/", ownerOnly: false }
  };
  var K = null;                                            // jenis halaman ini (null di mode "site")

  /* ---------- penyimpanan (selalu try/catch) ---------- */
  var storageOk = true;
  function load(key, fb) {
    try { var r = window.localStorage.getItem(key); return r ? JSON.parse(r) : fb; }
    catch (e) { storageOk = false; return fb; }
  }
  function save(key, val) {
    try { window.localStorage.setItem(key, JSON.stringify(val)); return true; }
    catch (e) { storageOk = false; return false; }
  }
  function usedChars() {
    var n = 0;
    try { for (var i = 0; i < window.localStorage.length; i++) { var k = window.localStorage.key(i); n += k.length + (window.localStorage.getItem(k) || "").length; } }
    catch (e) { /* abaikan */ }
    return n;
  }
  function keyChars(key) { try { return (window.localStorage.getItem(key) || "").length; } catch (e) { return 0; } }
  function mbText(chars) { return (chars / 1048576).toFixed(1).replace(".", ","); }
  function sizeText(bytes) { return bytes >= 1048576 ? (bytes / 1048576).toFixed(1).replace(".", ",") + " MB" : Math.max(1, Math.round(bytes / 1024)) + " KB"; }

  /* ---------- util ---------- */
  function $(s, r) { return (r || document).querySelector(s); }
  function $all(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function btn(label, cls, aria) { var b = el("button", cls, label); b.type = "button"; if (aria) b.setAttribute("aria-label", aria); return b; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function base() { return document.body.getAttribute("data-base") || "./"; }
  function siteRoot() { return base() + "../"; }
  function slugify(s) {
    return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/, "");
  }
  function fmtDate(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return "";
    try { return d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }); } catch (e) { return String(iso).slice(0, 10); }
  }
  function safeHref(u) { return /^https?:\/\/[^\s"'<>]+$/i.test(String(u || "")); }
  function safeImgUrl(u) { return /^https?:\/\/[^\s"'<>]+$/i.test(u) || /^\/(?!\/)[^\s"'<>]*$/.test(u); }
  function autoH(t) { t.style.height = "auto"; t.style.height = (t.scrollHeight + 2) + "px"; }
  function download(name, text) {
    var blob = new Blob([text], { type: "application/javascript" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  /* ---------- sesi & akses ---------- */
  function session() {
    if (window.DAStore && window.DAStore.session) return window.DAStore.session();
    return load("da_session", null) || { username: "", name: "", tier: "" };
  }
  function isHead() { return window.DAStore ? window.DAStore.atLeast("Head") : (session().tier === "CEO" || session().tier === "Head"); }
  function canPublish() { return isHead(); }
  function canEdit() { return K && K.ownerOnly ? isHead() : !!session().username; }
  function audit(action, detail) {
    if (window.DAStore && window.DAStore.audit) { try { window.DAStore.audit(action, detail); return; } catch (e) { /* lanjut */ } }
    var log = load(AUD, []); if (!Array.isArray(log)) log = [];
    log.unshift({ t: new Date().toISOString(), actor: session().username, action: action, detail: detail });
    save(AUD, log.slice(0, 200));
  }

  /* ---------- data ---------- */
  var cur = null, lang = "id", dirty = false, timer = null, lastFocus = null, fromSeed = false;
  var remoteVersion = { portofolio: null, jurnal: null };
  var serverHydrated = { portofolio: false, jurnal: false };
  var timServerHydrated = false;
  function csrfTok() { return window.DAPortal && DAPortal.csrf ? DAPortal.csrf() : ""; }
  function seedListOf(kd) { return Array.isArray(window[kd.seed]) ? window[kd.seed] : []; }
  function localListOf(kd) { var a = load(kd.key, []); return Array.isArray(a) ? a : []; }
  function entriesOf(kd) {
    var local = localListOf(kd), ids = {};
    local.forEach(function (e) { if (e && e.id) ids[e.id] = 1; });
    var seeds = serverHydrated[kd.name] ? [] : seedListOf(kd).filter(function (e) { return e && !ids[e.id]; }).map(function (e) { var c = clone(e); c._seed = true; return c; });
    return local.concat(seeds)
      .filter(function (e) { return e && e.status !== "dihapus"; })
      .sort(function (a, b) {
        if (kd.name === "portofolio") {
          var oa = parseInt(a.order, 10) || 9999, ob = parseInt(b.order, 10) || 9999;
          if (oa !== ob) return oa - ob;
          var fa = a.featured ? 0 : 1, fb = b.featured ? 0 : 1;
          if (fa !== fb) return fa - fb;
        }
        return String(b.updated || "").localeCompare(String(a.updated || ""));
      });
  }
  function seedList() { return seedListOf(K); }
  function localList() { return localListOf(K); }
  function allEntries() { return entriesOf(K); }
  function newEntry() {
    var now = new Date().toISOString(), s = session();
    var e = {
      id: "c" + Date.now().toString(36), slug: "", status: "draf", author: s.name, authorUser: s.username,
      created: now, updated: now, publishedAt: "", cover: "", coverInfo: "",
      t: { id: { title: "", sub: "", summary: "", blocks: [{ k: "p", runs: [] }] }, en: { title: "", sub: "", summary: "", blocks: [] } }
    };
    if (K.name === "jurnal") e.category = "panduan";
    else { e.location = ""; e.year = String(new Date().getFullYear()); e.type = "rumah"; e.scope = "db"; e.area = ""; e.featured = true; e.order = ""; }
    return e;
  }
  function blockHasText(b) {
    if (!b) return false;
    if (b.k === "p") return (b.runs || []).some(function (r) { return r.x && r.x.trim(); });
    if (b.k === "ul") return (b.items || []).length > 0;
    if (b.k === "img") return !!b.src;
    return !!(b.text && b.text.trim());
  }
  function hasBody(t) { return (t.blocks || []).some(blockHasText); }
  function hasContent(e) { return !!(e.t.id.title.trim() || hasBody(e.t.id) || e.cover || e.t.en.title.trim() || hasBody(e.t.en)); }

  function persist(manual) {
    if (!cur) return true;
    if (!manual && !hasContent(cur)) return true;
    var list = localList(), out = clone(cur);
    delete out._seed;
    var i = -1;
    list.forEach(function (e, n) { if (e.id === out.id) i = n; });
    if (i >= 0) list[i] = out; else list.unshift(out);
    var ok = save(K.key, list);
    if (ok) { dirty = false; setSaved("Tersimpan " + new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }) + (cur.status === "tayang" ? " · perubahan langsung tayang" : ""), false); }
    else { setSaved("Gagal menyimpan: penyimpanan browser penuh atau diblokir.", true); showMsg("Gagal menyimpan. Hapus gambar yang tidak perlu, atau ekspor dulu lalu hapus " + K.noun + " lama.", false); }
    updateStore();
    return ok;
  }
  function changed() {
    dirty = true; cur.updated = new Date().toISOString();
    setSaved("Menyimpan…", false);
    clearTimeout(timer); timer = setTimeout(function () { persist(false); }, 700);
  }
  function flush() { if (dirty && cur) { clearTimeout(timer); persist(false); } }

  /* ---------- UI umum ---------- */
  function setSaved(text, bad) { var n = $("#pf-saved"); if (n) { n.textContent = text; n.style.color = bad ? "var(--bad)" : ""; } }
  function showMsg(text, ok) {
    var m = $("#pf-msg"); if (!m) return;
    m.hidden = false; m.textContent = text; m.className = "form-msg " + (ok ? "form-msg--ok" : "form-msg--bad");
  }
  function hideMsg() { var m = $("#pf-msg"); if (m) m.hidden = true; }
  function updateStore() {
    var n = $("#pf-store"); if (!n) return;
    var used = usedChars(), r = used / STORE_LIMIT;
    var cls = "pf-store", extra = "";
    if (r > HARD) { cls += " pf-store--bad"; extra = " Hampir penuh: sinkron/ekspor lalu hapus konten lama atau gambar yang tidak dipakai. Gambar baru akan ditolak."; }
    else if (r > SOFT) { cls += " pf-store--warn"; extra = " Mendekati batas; hindari menambah banyak gambar."; }
    n.className = cls;
    n.textContent = "Penyimpanan browser (semua data portal): " + mbText(used) + " MB dari ± 5 MB terpakai" + (K ? "; " + K.noun + " di halaman ini " + mbText(keyChars(K.key)) + " MB." : ".") + extra;
  }

  /* ---------- daftar ---------- */
  var STATUS = { draf: ["neutral", "Draf"], review: ["warn", "Menunggu terbit"], tayang: ["ok", "Tayang"], arsip: ["neutral", "Arsip"] };
  var CATS = { panduan: "Panduan", lapangan: "Catatan lapangan", riset: "Riset" };
  function canEditEntry(e) { return canEdit() && (canPublish() || e.status !== "tayang"); }
  function canDeleteEntry(e) { return canPublish() || (!e._seed && e.status !== "tayang" && e.authorUser === session().username); }

  function toggleArchiveEntry(e, btnEl) {
    if (!canPublish() || !e) return;
    var nextStatus = e.status === "arsip" ? "tayang" : "arsip";
    var updated = clone(e);
    delete updated._seed;
    updated.status = nextStatus;
    updated.updated = new Date().toISOString();
    if (nextStatus === "tayang" && !updated.publishedAt) updated.publishedAt = updated.updated;
    var list = allEntries().map(function (x) {
      var c = clone(x); delete c._seed;
      return c.id === updated.id ? updated : c;
    });
    save(K.key, list);
    audit(nextStatus === "arsip" ? "Arsipkan " + K.noun : "Tayangkan " + K.noun, updated.t.id.title || updated.id);
    renderList();
    if (btnEl) btnEl.disabled = true;
    syncAction(K, "upsert_item", { item: updated }).then(function (r) {
      if (r && r.ok) {
        if (window.DAUI) DAUI.toast(nextStatus === "arsip" ? "Proyek diarsipkan (tidak tampil di situs publik)." : "Proyek ditayangkan kembali di situs publik.", "ok");
      } else if (r && r.conflict) {
        if (window.DAUI) DAUI.toast(r.message || "Versi server lebih baru, daftar dimuat ulang.", "warn");
      } else if (r && r.offline) {
        if (window.DAUI) DAUI.toast("Disimpan lokal (offline). Klik Sinkron saat terhubung.", "info");
      } else if (r && r.message) {
        if (window.DAUI) DAUI.toast(r.message, "bad");
      }
    });
  }

  function applyDragOrder(fromId, toId) {
    if (!fromId || !toId || fromId === toId || !canPublish()) return;
    var list = allEntries().map(function (x) { var c = clone(x); delete c._seed; return c; });
    var fromIdx = -1, toIdx = -1;
    list.forEach(function (x, i) { if (x.id === fromId) fromIdx = i; if (x.id === toId) toIdx = i; });
    if (fromIdx < 0 || toIdx < 0) return;
    var moved = list.splice(fromIdx, 1)[0];
    list.splice(toIdx, 0, moved);
    var nowIso = new Date().toISOString();
    var orderIds = [];
    list.forEach(function (x, i) {
      x.order = i + 1;
      x.updated = nowIso;
      orderIds.push(x.id);
    });
    save(K.key, list);
    audit("Urutkan " + K.noun, orderIds.length + " item");
    renderList();
    syncAction(K, "reorder", { orderIds: orderIds }).then(function (r) {
      if (r && r.ok) {
        if (window.DAUI) DAUI.toast("Urutan proyek diperbarui dan disinkronkan ke situs publik.", "ok");
      } else if (r && r.conflict) {
        if (window.DAUI) DAUI.toast(r.message || "Versi server lebih baru, daftar dimuat ulang.", "warn");
      } else if (r && r.offline) {
        if (window.DAUI) DAUI.toast("Urutan tersimpan lokal (offline).", "info");
      } else if (r && r.message) {
        if (window.DAUI) DAUI.toast(r.message, "bad");
      }
    });
  }

  var dragSrcId = null;
  function renderList() {
    flush();
    $("#pf-editor-view").hidden = true; $("#pf-list-view").hidden = false;
    var box = $("#pf-cards"); box.textContent = "";
    var list = allEntries();
    var canDrag = K.name === "portofolio" && canPublish() && list.length > 1;
    if (!list.length) box.appendChild(el("p", "pf-empty", "Belum ada " + K.noun + ". Klik “" + $("#pf-new").textContent + "” untuk memulai."));
    list.forEach(function (e, idxNum) {
      var c = el("article", "pf-card" + (e.status === "arsip" ? " pf-card--arsip" : "") + (canDrag ? " pf-card--draggable" : ""));
      c.setAttribute("data-id", e.id);
      if (canDrag) {
        c.draggable = true;
        c.addEventListener("dragstart", function (ev) {
          dragSrcId = e.id;
          c.classList.add("pf-card--dragging");
          if (ev.dataTransfer) {
            ev.dataTransfer.effectAllowed = "move";
            try { ev.dataTransfer.setData("text/plain", e.id); } catch (err) {}
          }
        });
        c.addEventListener("dragover", function (ev) {
          if (!dragSrcId || dragSrcId === e.id) return;
          ev.preventDefault();
          if (ev.dataTransfer) ev.dataTransfer.dropEffect = "move";
          c.classList.add("pf-card--over");
        });
        c.addEventListener("dragleave", function () { c.classList.remove("pf-card--over"); });
        c.addEventListener("drop", function (ev) {
          ev.preventDefault();
          c.classList.remove("pf-card--over");
          var src = dragSrcId || (ev.dataTransfer && ev.dataTransfer.getData("text/plain"));
          dragSrcId = null;
          applyDragOrder(src, e.id);
        });
        c.addEventListener("dragend", function () {
          dragSrcId = null;
          c.classList.remove("pf-card--dragging");
          $all(".pf-card--over", box).forEach(function (n) { n.classList.remove("pf-card--over"); });
        });
      }
      var im = el("div", "pf-card__img");
      if (canDrag) {
        var hdl = el("span", "pf-card__drag", "⋮⋮ #" + (idxNum + 1));
        hdl.title = "Seret untuk mengubah urutan tampil";
        im.appendChild(hdl);
      }
      if (e.cover) { var i = document.createElement("img"); i.src = e.cover; i.alt = ""; i.loading = "lazy"; i.draggable = false; im.appendChild(i); } else im.appendChild(el("span", "", "Tanpa sampul"));
      c.appendChild(im);
      var b = el("div", "pf-card__body");
      var tags = el("div", "pf-card__tags"), st = STATUS[e.status] || STATUS.draf;
      tags.appendChild(el("span", "badge badge--" + st[0], st[1]));
      if (K.name === "portofolio" && e.featured) tags.appendChild(el("span", "badge badge--info", "Beranda" + (e.order ? " #" + e.order : "")));
      if (e.category && CATS[e.category]) tags.appendChild(el("span", "badge badge--neutral", CATS[e.category]));
      if (e.t.en && e.t.en.title) tags.appendChild(el("span", "badge badge--neutral", "ID + EN"));
      b.appendChild(tags);
      b.appendChild(el("h3", "", e.t.id.title || "(Tanpa judul)"));
      b.appendChild(el("p", "muted small", [fmtDate(e.updated), e.author, [e.location, e.year].filter(Boolean).join(" ")].filter(Boolean).join(" · ")));
      var row = el("div", "btn-row");
      if (canEditEntry(e)) {
        var edit = btn("Sunting", "btn btn--sm btn--primary");
        edit.addEventListener("click", function () { openEditor(e); });
        row.appendChild(edit);
      } else row.appendChild(el("span", "muted small", "Sudah tayang — hanya Head/CEO yang bisa menyunting."));
      if (K.name === "portofolio" && canPublish()) {
        var isArc = e.status === "arsip";
        var arcBtn = btn(isArc ? "Tayangkan" : "Arsipkan", "btn btn--sm");
        arcBtn.title = isArc ? "Tampilkan kembali proyek ini di situs publik" : "Arsipkan proyek agar tidak tampil di situs publik";
        arcBtn.addEventListener("click", function () { toggleArchiveEntry(e, arcBtn); });
        row.appendChild(arcBtn);
      }
      if (e.status === "tayang") {
        var a = el("a", "btn btn--sm", "Lihat di situs"); a.href = siteRoot() + K.pathId + "?id=" + encodeURIComponent(e.slug || e.id); a.target = "_blank"; a.rel = "noopener"; row.appendChild(a);
      }
      b.appendChild(row); c.appendChild(b); box.appendChild(c);
    });
    updateStore();
    var pub = exportListOf(K);
    var homeCnt = K.name === "portofolio" ? pub.filter(function (e) { return e.featured; }).length : 0;
    var dragHint = canDrag ? " Seret & lepas kartu untuk mengubah urutan." : "";
    var srvCnt = serverPubCount[K.name];
    var srvHint = "";
    if (srvCnt !== null) {
      srvHint = srvCnt === pub.length
        ? " · Server publik sinkron (" + srvCnt + " tayang)."
        : " · PERHATIAN: Server publik baru memiliki " + srvCnt + " tayang (browser ini " + pub.length + " tayang) — klik \"Sinkron langsung ke situs\"!";
    }
    $("#pf-exp-info").textContent = pub.length + " " + K.noun + " tayang" + (K.name === "portofolio" ? " (" + homeCnt + " tampil di Beranda)" : "") +
      (pub.length ? " · ukuran ± " + Math.ceil(exportTextOf(K, pub).length / 1024) + " KB." : ".") + srvHint + dragHint;
  }

  /* ---------- pengaturan halaman Jurnal (disimpan lokal + ikut diekspor di jurnal.js) ---------- */
  function readSettings() {
    var s = load(SETKEY, null);
    if (s && typeof s === "object") return s;
    return window.DA_JURNAL_SETTINGS && typeof window.DA_JURNAL_SETTINGS === "object" ? window.DA_JURNAL_SETTINGS : {};
  }

  /* ---------- ekspor & sinkron langsung ke server Hostinger ---------- */
  function exportListOf(kd) {
    return entriesOf(kd).filter(function (e) { return e.status === "tayang"; }).map(function (e) { var c = clone(e); delete c._seed; return c; });
  }
  function exportTextOf(kd, list) {
    var head = "/* do/ing architecture — data " + kd.name + ", diekspor dari portal " + new Date().toISOString().slice(0, 10) + ".\n   Unggah ke " + kd.dataPath + " di hosting (Hostinger), menimpa file lama. */\n";
    var txt = head + "window." + kd.seed + " = " + JSON.stringify(list, null, 1) + ";\n";
    if (kd.name === "jurnal") txt += "window.DA_JURNAL_SETTINGS = " + JSON.stringify(readSettings(), null, 1) + ";\n";
    return txt;
  }
  function doExportOf(kd) {
    var list = exportListOf(kd);
    download(kd.file, exportTextOf(kd, list));
    audit("Ekspor " + kd.name, list.length + " tayang");
    return list.length;
  }
  var serverPubCount = { portofolio: null, jurnal: null };
  function hydrateKind(kd) {
    if (!window.fetch || !kd) return Promise.resolve({ ok: false, offline: true });
    return fetch(base() + "api/sync.php?kind=" + encodeURIComponent(kd.name) + "&_=" + Date.now(), {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Accept": "application/json" }
    }).then(function (res) {
      var ct = res.headers.get("content-type") || "";
      if (ct.indexOf("application/json") < 0) return { ok: false, offline: res.status === 0, message: "Server sync mengembalikan HTTP " + res.status };
      return res.json().then(function (d) {
        if (!d || !d.ok) return d || { ok: false };
        if (typeof d.version !== "undefined") remoteVersion[kd.name] = d.version;
        if (Array.isArray(d.items)) {
          serverPubCount[kd.name] = d.items.filter(function (x) { return x && x.status === "tayang"; }).length;
          // Jangan timpa draf/portofolio lokal dengan daftar kosong dari server!
          // Jika server punya item ATAU lokal memang kosong, baru sinkronkan ke lokal.
          if (d.items.length > 0 || localListOf(kd).length === 0) {
            serverHydrated[kd.name] = true;
            save(kd.key, d.items);
          }
        }
        if (kd.name === "jurnal" && d.settings && typeof d.settings === "object" && Object.keys(d.settings).length) {
          save(SETKEY, d.settings);
        }
        return d;
      });
    }).catch(function () { return { ok: false, offline: true }; });
  }
  function hydrateTimSummary() {
    if (!window.fetch || !isHead()) return Promise.resolve({ ok: false, offline: true });
    return fetch(base() + "api/sync.php?kind=tim&_=" + Date.now(), {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Accept": "application/json" }
    }).then(function (res) {
      var ct = res.headers.get("content-type") || "";
      if (ct.indexOf("application/json") < 0) return { ok: false, offline: true };
      return res.json().then(function (d) {
        if (!d || !d.ok) return d || { ok: false };
        if (Array.isArray(d.items) && (d.items.length > 0 || localListOf({ key: "da_team" }).length === 0)) {
          timServerHydrated = true;
          save("da_team", d.items);
        }
        return d;
      });
    }).catch(function () { return { ok: false, offline: true }; });
  }
  function syncAction(kd, action, extra, _retried) {
    if (!kd) return Promise.resolve({ ok: false, offline: true });
    var needHead = action === "publish" || action === "save_settings" || !!kd.ownerOnly;
    var allowed = needHead ? isHead() : !!session().username;
    if (!window.fetch || !allowed) return Promise.resolve({ ok: false, offline: true });
    var tok = csrfTok();
    var payload = Object.assign({
      action: action,
      kind: kd.name,
      csrf: tok
    }, extra || {});
    if (remoteVersion[kd.name] != null && typeof payload.version === "undefined") payload.version = remoteVersion[kd.name];
    return fetch(base() + "api/sync.php", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", "Accept": "application/json", "X-CSRF-Token": tok },
      body: JSON.stringify(payload)
    }).then(function (res) {
      var ct = res.headers.get("content-type") || "";
      if (ct.indexOf("application/json") < 0) {
        if (location.protocol === "file:") return { ok: false, offline: true };
        return { ok: false, offline: false, message: "Server mengembalikan respons non-JSON (HTTP " + res.status + "). Coba muat ulang halaman lalu sinkron ulang." };
      }
      return res.json().then(function (d) {
        if (res.status === 409) {
          if (d && typeof d.version !== "undefined") remoteVersion[kd.name] = d.version;
          if (!_retried) {
            var nextExtra = Object.assign({}, extra || {});
            delete nextExtra.version;
            return syncAction(kd, action, nextExtra, true);
          }
          hydrateKind(kd).then(function (hr) {
            if (hr && hr.ok && K && K.name === kd.name && !cur) renderList();
          });
          return { ok: false, conflict: true, message: (d && d.message) || "Versi server lebih baru, daftar dimuat ulang." };
        }
        if (d && typeof d.version !== "undefined") remoteVersion[kd.name] = d.version;
        if (d && d.ok && typeof d.count === "number") serverPubCount[kd.name] = d.count;
        if (d && d.ok && Array.isArray(d.items)) {
          serverHydrated[kd.name] = true;
          save(kd.key, d.items);
          serverPubCount[kd.name] = d.items.filter(function (x) { return x && x.status === "tayang"; }).length;
        }
        if (d && d.ok && action === "publish") {
          audit("Sinkron " + kd.name + " ke situs", exportListOf(kd).length + " tayang");
        }
        return d || { ok: false };
      });
    }).catch(function () { return { ok: false, offline: true }; });
  }
  function syncToServer(kd) {
    var list = exportListOf(kd);
    var extra = { items: list };
    if (kd.name === "jurnal") extra.settings = readSettings();
    return syncAction(kd, "publish", extra);
  }

  /* ---------- gambar (kompres lewat DAImage + unggah biner ke api/upload.php) ---------- */
  var picker = null;
  function pickImage(preset, cb, previewHooks) {
    if (!picker) { picker = document.createElement("input"); picker.type = "file"; picker.accept = "image/*"; picker.hidden = true; picker.id = "pf-picker"; document.body.appendChild(picker); }
    picker.value = "";
    picker.onchange = function () { var f = picker.files && picker.files[0]; if (f) readImage(f, preset, cb, previewHooks); };
    picker.click();
  }
  function readImage(file, preset, cb, previewHooks) {
    if (!/^image\//.test(file.type)) { showMsg("Berkas bukan gambar.", false); return; }
    if (!window.DAImage) { showMsg("Pengompres gambar (store.js) tidak termuat; muat ulang halaman.", false); return; }
    var defRatio = (preset === "cover" || preset === "portofolio") ? "3:2" : (preset === "hero" ? "16:9" : "free");
    var cropP = (window.DACropper && DACropper.open)
      ? DACropper.open(file, {
          title: preset === "cover" || preset === "portofolio" ? "Potong Foto Sampul & Watermark" : "Potong Foto & Watermark",
          defaultRatio: defRatio,
          defaultGrid: "thirds",
          watermark: true
        })
      : Promise.resolve({ file: file });
    cropP.then(function (cropped) {
      if (!cropped) return; // dibatalkan pengguna
      var srcFile = cropped.file || file;
      showMsg("Mengompres & mengunggah gambar…", true);
      var previewUrl = "";
      function clearPreview() {
        if (previewUrl) { try { URL.revokeObjectURL(previewUrl); } catch (e) {} previewUrl = ""; }
      }
      return window.DAImage.compress(srcFile, { preset: preset }).then(function (r) {
        if (previewHooks && previewHooks.onPreview && window.URL && URL.createObjectURL) {
          previewUrl = URL.createObjectURL(r.blob || srcFile);
          previewHooks.onPreview(previewUrl);
        }
        var uploadKind = K && K.name === "portofolio" ? "portfolio" : (K ? K.name : "portfolio");
        var tok = csrfTok();
        var fd = new FormData();
        fd.append("scope", "public");
        fd.append("kind", uploadKind);
        fd.append("preset", preset || "portofolio");
        fd.append("csrf", tok);
        fd.append("file", r.blob, r.name || "gambar.webp");
        return fetch(base() + "api/upload.php", {
          method: "POST",
          credentials: "same-origin",
          headers: { "X-CSRF-Token": tok },
          body: fd
        }).then(function (res) {
          var ct = res.headers.get("content-type") || "";
          if (ct.indexOf("application/json") < 0) throw new Error("Server upload tidak tersedia (hanya file biner yang didukung, tidak menyimpan base64).");
          return res.json().then(function (d) {
            if (!res.ok || !d || !d.ok || !d.url) throw new Error((d && d.message) || "Gagal mengunggah gambar ke server.");
            clearPreview();
            var w = d.width || r.width || "";
            var h = d.height || r.height || "";
            var info = "asli " + sizeText(d.origSize || r.origSize || file.size) + " → " +
              sizeText(d.size || r.size || (r.blob && r.blob.size) || srcFile.size) +
              (w && h ? " (" + w + "×" + h + " px)" : "") +
              (cropped.watermarked ? " · watermark" : "");
            showMsg("Gambar diunggah: " + info + ".", true);
            cb({
              url: d.url,
              srcset: d.srcset || "",
              ogImage: d.ogImage || d.url,
              width: w,
              height: h,
              info: info
            }, info);
          });
        });
      }).catch(function (err) {
        clearPreview();
        if (previewHooks && previewHooks.onRevert) previewHooks.onRevert();
        showMsg((err && err.message) || "Gambar tidak bisa diunggah. Gunakan JPG, PNG, atau WebP.", false);
      });
    }).catch(function (err) {
      showMsg((err && err.message) || "Gambar tidak bisa diproses.", false);
    });
  }
  async function askUrl(cb) {
    var u = window.DAUI && DAUI.prompt
      ? await DAUI.prompt("Tempel alamat gambar (https://…):", { title: "Tempel URL Gambar", value: "https://", okLabel: "Pakai URL" })
      : null;
    if (!u) return;
    u = u.trim();
    if (!safeImgUrl(u)) { showMsg("Alamat gambar harus diawali http://, https://, atau /.", false); return; }
    hideMsg(); cb(u);
  }

  /* ---------- paragraf: DOM <-> runs ---------- */
  function runsFrom(root) {
    var out = [];
    function push(text, st) {
      if (!text) return;
      var p = out[out.length - 1];
      if (p && !!p.b === !!st.b && !!p.i === !!st.i && (p.a || "") === (st.a || "")) { p.x += text; return; }
      var r = { x: text }; if (st.b) r.b = true; if (st.i) r.i = true; if (st.a) r.a = st.a; out.push(r);
    }
    (function walk(node, st) {
      Array.prototype.forEach.call(node.childNodes, function (c) {
        if (c.nodeType === 3) { push(c.nodeValue.replace(/​/g, ""), st); return; }
        if (c.nodeType !== 1) return;
        var tag = c.tagName, ns = { b: st.b, i: st.i, a: st.a };
        if (tag === "BR") { push("\n", st); return; }
        if (tag === "B" || tag === "STRONG") ns.b = true;
        if (tag === "I" || tag === "EM") ns.i = true;
        if (tag === "A") { var hh = c.getAttribute("href"); if (safeHref(hh)) ns.a = hh; }
        if ((tag === "DIV" || tag === "P") && out.length) push("\n", st);
        walk(c, ns);
      });
    })(root, {});
    var last = out[out.length - 1];
    if (last) { last.x = last.x.replace(/\n+$/, ""); if (!last.x) out.pop(); }
    return out;
  }
  function fillRuns(div, runs) {
    div.textContent = "";
    (runs || []).forEach(function (r) {
      r.x.split("\n").forEach(function (part, i) {
        if (i) div.appendChild(document.createElement("br"));
        if (!part) return;
        var n = document.createTextNode(part);
        if (r.i) { var em = el("em"); em.appendChild(n); n = em; }
        if (r.b) { var st = el("strong"); st.appendChild(n); n = st; }
        if (r.a && safeHref(r.a)) { var a = el("a"); a.href = r.a; a.appendChild(n); n = a; }
        div.appendChild(n);
      });
    });
  }
  function placeCaret(node, atEnd) {
    var r = document.createRange(), sel = window.getSelection();
    r.selectNodeContents(node); r.collapse(!atEnd);
    sel.removeAllRanges(); sel.addRange(r);
  }

  /* ---------- blok ---------- */
  function T() { return cur.t[lang]; }
  function blocks() { return T().blocks; }
  function idx(b) { return blocks().indexOf(b); }
  function insertAfter(b, nb) { var i = b ? idx(b) : blocks().length - 1; blocks().splice(i + 1, 0, nb); }
  function newBlock(k) {
    if (k === "p") return { k: "p", runs: [] };
    if (k === "ul") return { k: "ul", items: [] };
    if (k === "img") return { k: "img", src: "", cap: "", alt: "" };
    return { k: k, text: "" };
  }
  function focusBlock(b, atEnd) {
    var w = $all("#pf-blocks .pf-block").filter(function (x) { return x._b === b; })[0];
    if (!w) return;
    var f = w.querySelector(".pf-p") || w.querySelector("textarea") || w.querySelector(".pf-fig button");
    if (!f) return;
    f.focus();
    if (f.classList.contains("pf-p")) placeCaret(f, atEnd);
  }
  function textarea(cls, ph, label, val) {
    var t = el("textarea", cls); t.rows = 1; t.placeholder = ph; t.value = val || ""; t.setAttribute("aria-label", label);
    t.addEventListener("input", function () { autoH(t); });
    return t;
  }
  function buildBlock(b) {
    var w = el("div", "pf-block pf-block--" + b.k); w._b = b;
    var ctl = el("div", "pf-ctl");
    var up = btn("↑", "", "Naikkan blok"), dn = btn("↓", "", "Turunkan blok"), del = btn("✕", "", "Hapus blok");
    up.addEventListener("click", function () { move(b, -1); });
    dn.addEventListener("click", function () { move(b, 1); });
    del.addEventListener("click", function () { removeBlock(b); });
    ctl.appendChild(up); ctl.appendChild(dn); ctl.appendChild(del);
    w.appendChild(ctl);
    w.addEventListener("focusin", function () { lastFocus = b; });

    if (b.k === "p") {
      var p = el("div", "pf-p"); p.contentEditable = "true"; p.setAttribute("role", "textbox"); p.setAttribute("aria-multiline", "true");
      p.setAttribute("aria-label", "Paragraf"); p.setAttribute("data-ph", lang === "en" ? "Write here…" : "Tulis di sini…"); p._b = b;
      fillRuns(p, b.runs);
      p.addEventListener("input", function () { b.runs = runsFrom(p); changed(); });
      p.addEventListener("paste", function (e) {
        e.preventDefault();
        var txt = (e.clipboardData || window.clipboardData).getData("text/plain");
        document.execCommand("insertText", false, txt);
      });
      p.addEventListener("keydown", function (e) {
        if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); splitParagraph(p, b); }
        else if (e.key === "Enter" && e.shiftKey) { e.preventDefault(); document.execCommand("insertLineBreak"); }
        else if (e.key === "Backspace" && !p.textContent && blocks().length > 1) {
          e.preventDefault(); var i = idx(b); removeBlock(b); var pv = blocks()[Math.max(0, i - 1)]; if (pv) focusBlock(pv, true);
        }
      });
      w.appendChild(p);
    } else if (b.k === "h" || b.k === "q") {
      var t = textarea(b.k === "h" ? "pf-h" : "pf-q", b.k === "h" ? "Heading" : "Kutipan", b.k === "h" ? "Heading" : "Kutipan", b.text);
      t.addEventListener("input", function () { b.text = t.value; changed(); });
      if (b.k === "h") t.addEventListener("keydown", function (e) {
        if (e.key === "Enter") { e.preventDefault(); var nb = newBlock("p"); insertAfter(b, nb); renderBlocks(); focusBlock(nb); changed(); }
      });
      w.appendChild(t);
    } else if (b.k === "ul") {
      var u = textarea("pf-ul", "Satu butir per baris", "Daftar", (b.items || []).join("\n"));
      u.rows = 3;
      u.addEventListener("input", function () { b.items = u.value.split("\n").map(function (x) { return x.trim(); }).filter(Boolean); changed(); });
      w.appendChild(u); w.appendChild(el("p", "pf-hint", "Satu butir per baris."));
    } else if (b.k === "img") {
      var fig = el("figure", "pf-fig");
      var show = function () {
        fig.textContent = "";
        if (b.src) {
          var im = document.createElement("img"); im.src = b.src; im.alt = b.alt || b.cap || ""; fig.appendChild(im);
          var cap = textarea("pf-cap", "Keterangan gambar (opsional)", "Keterangan gambar", b.cap);
          cap.addEventListener("input", function () { b.cap = cap.value; changed(); });
          fig.appendChild(cap);
          var alt = el("input", "pf-alt"); alt.type = "text"; alt.placeholder = "Teks alternatif untuk pembaca layar (opsional)"; alt.value = b.alt || ""; alt.setAttribute("aria-label", "Teks alternatif gambar"); alt.maxLength = 200;
          alt.addEventListener("input", function () { b.alt = alt.value; changed(); });
          fig.appendChild(alt);
          var res = textarea("pf-cap", "Info singkat / quick resume foto (muncul di pop-up saat foto diklik)", "Quick resume foto", b.resume);
          res.addEventListener("input", function () { b.resume = res.value; changed(); });
          fig.appendChild(res);
          var setBlockImg = function (res, info) {
            if (res && typeof res === "object") {
              b.src = res.url || "";
              b.srcset = res.srcset || "";
              b.ogImage = res.ogImage || res.url || "";
              b.w = res.width || "";
              b.h = res.height || "";
              b.info = res.info || info || "";
            } else {
              b.src = res || "";
              b.srcset = "";
              b.ogImage = "";
              b.w = "";
              b.h = "";
              b.info = info || "";
            }
          };
          var blockPreview = {
            onPreview: function (objUrl) {
              fig.textContent = "";
              var imPrev = document.createElement("img");
              imPrev.src = objUrl;
              imPrev.alt = b.alt || b.cap || "Mengunggah gambar…";
              imPrev.style.opacity = "0.75";
              fig.appendChild(imPrev);
              fig.appendChild(el("p", "pf-hint", "Mengunggah ke server…"));
            },
            onRevert: show
          };
          var row = el("div", "btn-row"); row.style.marginTop = "6px";
          var ch = btn("Ganti gambar", "btn btn--sm"); ch.addEventListener("click", function () { pickImage("portofolio", function (res, info) { setBlockImg(res, info); show(); changed(); }, blockPreview); });
          var rm = btn("Hapus gambar", "btn btn--sm btn--danger"); rm.addEventListener("click", function () { removeBlock(b); });
          row.appendChild(ch); row.appendChild(rm); fig.appendChild(row);
          if (b.info) fig.appendChild(el("p", "pf-hint", "Diunggah & dikompres: " + b.info));
        } else {
          var em = el("div", "pf-fig__empty"); em.appendChild(el("span", "", "Tambahkan gambar (diperkecil, dikompres & diunggah ke media situs)"));
          var emptyPreview = {
            onPreview: function (objUrl) {
              fig.textContent = "";
              var imPrev = document.createElement("img");
              imPrev.src = objUrl;
              imPrev.alt = "Mengunggah gambar…";
              imPrev.style.opacity = "0.75";
              fig.appendChild(imPrev);
              fig.appendChild(el("p", "pf-hint", "Mengunggah ke server…"));
            },
            onRevert: show
          };
          var r2 = el("div", "btn-row");
          var up2 = btn("Unggah gambar", "btn btn--sm"); up2.addEventListener("click", function () { pickImage("portofolio", function (res, info) {
            b.src = (res && typeof res === "object" ? res.url : res) || "";
            b.srcset = (res && typeof res === "object" ? res.srcset : "") || "";
            b.ogImage = (res && typeof res === "object" ? res.ogImage : "") || b.src;
            b.w = (res && typeof res === "object" ? res.width : "") || "";
            b.h = (res && typeof res === "object" ? res.height : "") || "";
            b.info = (res && typeof res === "object" ? res.info : info) || "";
            show(); changed();
          }, emptyPreview); });
          var ur = btn("Tempel URL", "btn btn--sm"); ur.addEventListener("click", function () { askUrl(function (u) {
            b.src = u; b.srcset = ""; b.ogImage = ""; b.w = ""; b.h = ""; b.info = "";
            show(); changed();
          }); });
          r2.appendChild(up2); r2.appendChild(ur); em.appendChild(r2); fig.appendChild(em);
        }
        $all("textarea", fig).forEach(autoH);
      };
      show(); w.appendChild(fig);
    }
    return w;
  }
  function renderBlocks() {
    var box = $("#pf-blocks"); box.textContent = "";
    if (!blocks().length) blocks().push(newBlock("p"));
    blocks().forEach(function (b) { box.appendChild(buildBlock(b)); });
    $all("#pf-blocks textarea").forEach(autoH);
  }
  function move(b, d) {
    var a = blocks(), i = a.indexOf(b), j = i + d;
    if (j < 0 || j >= a.length) return;
    a.splice(i, 1); a.splice(j, 0, b); renderBlocks(); focusBlock(b); changed();
  }
  async function removeBlock(b) {
    var a = blocks(), i = a.indexOf(b);
    if (i < 0) return;
    if (blockHasText(b) && b.k === "img") {
      var ok = window.DAUI && DAUI.confirm
        ? await DAUI.confirm("Hapus gambar ini dari cerita?", { title: "Hapus Gambar", okLabel: "Hapus", cancelLabel: "Batal", danger: true })
        : false;
      if (!ok) return;
      i = a.indexOf(b);
      if (i < 0) return;
    }
    a.splice(i, 1); if (!a.length) a.push(newBlock("p"));
    renderBlocks(); changed();
  }
  function splitParagraph(p, b) {
    var sel = window.getSelection();
    if (!sel.rangeCount) return;
    var r = sel.getRangeAt(0); r.deleteContents();
    var tail = document.createRange(); tail.setStart(r.endContainer, r.endOffset); tail.setEnd(p, p.childNodes.length);
    var tmp = document.createElement("div"); tmp.appendChild(tail.extractContents());
    b.runs = runsFrom(p);
    var nb = { k: "p", runs: runsFrom(tmp) };
    insertAfter(b, nb); renderBlocks(); focusBlock(nb, false); changed();
  }
  function addBlock(k) {
    var nb = newBlock(k);
    insertAfter(lastFocus && idx(lastFocus) >= 0 ? lastFocus : null, nb);
    renderBlocks(); focusBlock(nb); changed();
    $("#pf-menu").hidden = true; $("#pf-plus").setAttribute("aria-expanded", "false");
  }

  /* ---------- toolbar format (B / I / tautan) ---------- */
  function initFormat() {
    var fmt = $("#pf-fmt"), saved = null;
    function inPara() {
      var sel = window.getSelection();
      if (!sel.rangeCount || sel.isCollapsed) return null;
      var n = sel.anchorNode; n = n && (n.nodeType === 1 ? n : n.parentElement);
      var p = n && n.closest ? n.closest(".pf-p") : null;
      if (!p) return null;
      var f = sel.focusNode; f = f && (f.nodeType === 1 ? f : f.parentElement);
      return f && p.contains(f) ? p : null;
    }
    document.addEventListener("selectionchange", function () {
      var p = inPara();
      if (!p) { if (!saved) fmt.hidden = true; return; }
      var rect = window.getSelection().getRangeAt(0).getBoundingClientRect();
      fmt.hidden = false;
      var w = fmt.offsetWidth || 180;
      fmt.style.top = Math.max(8, rect.top - 46) + "px";
      fmt.style.left = Math.min(Math.max(8, rect.left + rect.width / 2 - w / 2), window.innerWidth - w - 8) + "px";
    });
    fmt.addEventListener("mousedown", function (e) { e.preventDefault(); });
    fmt.addEventListener("click", async function (e) {
      var b = e.target.closest("button[data-cmd]"); if (!b) return;
      var p = inPara(); if (!p) return;
      var cmd = b.getAttribute("data-cmd");
      if (cmd === "link") {
        var sel = window.getSelection();
        if (!sel || !sel.rangeCount) return;
        saved = sel.getRangeAt(0).cloneRange();
        var u = window.DAUI && DAUI.prompt
          ? await DAUI.prompt("Alamat tautan (https://…):", { title: "Sisipkan Tautan", value: "https://", okLabel: "Sisipkan" })
          : null;
        fmt.hidden = true;
        p.focus();
        var sel2 = window.getSelection();
        sel2.removeAllRanges();
        if (saved) sel2.addRange(saved);
        saved = null;
        if (!u) return;
        u = u.trim();
        if (!safeHref(u)) { showMsg("Tautan harus diawali http:// atau https://.", false); return; }
        document.execCommand("createLink", false, u);
      } else document.execCommand(cmd, false, null);
      p._b.runs = runsFrom(p); changed();
    });
  }

  /* ---------- sampul ---------- */
  function setCover(x, info) {
    if (x && typeof x === "object") {
      cur.cover = x.url || "";
      cur.coverSrcset = x.srcset || "";
      cur.ogImage = x.ogImage || x.url || "";
      cur.coverWidth = x.width || "";
      cur.coverHeight = x.height || "";
      cur.coverInfo = x.info || info || "";
    } else {
      cur.cover = x || "";
      cur.coverSrcset = "";
      cur.ogImage = "";
      cur.coverWidth = "";
      cur.coverHeight = "";
      cur.coverInfo = info || "";
    }
    renderCover(); changed();
  }
  function coverPreviewHooks() {
    return {
      onPreview: function (objUrl) {
        var box = $("#pf-cover"); if (!box) return;
        box.textContent = "";
        var im = document.createElement("img");
        im.src = objUrl;
        im.alt = "Mengunggah sampul…";
        im.style.opacity = "0.75";
        box.appendChild(im);
        box.appendChild(el("p", "pf-hint", "Mengunggah gambar sampul ke server…"));
      },
      onRevert: renderCover
    };
  }
  function renderCover() {
    var box = $("#pf-cover"); box.textContent = "";
    if (cur.cover) {
      var im = document.createElement("img"); im.src = cur.cover; im.alt = "Gambar sampul"; box.appendChild(im);
      var cr = textarea("pf-cap", "Info singkat / quick resume foto sampul (muncul di pop-up saat foto diklik)", "Quick resume foto sampul", cur.coverResume);
      cr.addEventListener("input", function () { cur.coverResume = cr.value; changed(); });
      box.appendChild(cr); autoH(cr);
      if (cur.coverInfo) box.appendChild(el("p", "pf-hint", "Sampul diunggah & dikompres: " + cur.coverInfo));
      var r = el("div", "btn-row");
      var a = btn("Ganti sampul", "btn btn--sm"), u = btn("Pakai URL", "btn btn--sm"), d = btn("Hapus sampul", "btn btn--sm btn--danger");
      a.addEventListener("click", function () { pickImage("sampul", setCover, coverPreviewHooks()); });
      u.addEventListener("click", function () { askUrl(function (x) { setCover(x, ""); }); });
      d.addEventListener("click", function () { setCover("", ""); });
      r.appendChild(a); r.appendChild(u); r.appendChild(d); box.appendChild(r);
    } else {
      var e = el("div", "pf-cover__empty"); e.appendChild(el("span", "", "Gambar sampul (dipakai di daftar dan di atas " + K.noun + "); diperkecil, dikompres & diunggah otomatis"));
      var r2 = el("div", "btn-row");
      var up = btn("Unggah gambar", "btn btn--sm"), ur = btn("Tempel URL", "btn btn--sm");
      up.addEventListener("click", function () { pickImage("sampul", setCover, coverPreviewHooks()); });
      ur.addEventListener("click", function () { askUrl(function (x) { setCover(x, ""); }); });
      r2.appendChild(up); r2.appendChild(ur); e.appendChild(r2); box.appendChild(e);
    }
  }

  /* ---------- editor ---------- */
  function updateBar() {
    var s = $("#pf-status"), st = STATUS[cur.status] || STATUS.draf, live = cur.status === "tayang";
    s.className = "badge badge--" + st[0]; s.textContent = st[1];
    var pb = $("#pf-publish");
    if (canPublish()) { pb.textContent = live ? "Tarik dari situs" : "Terbitkan"; pb.classList.toggle("btn--primary", !live); }
    else { pb.textContent = cur.status === "review" ? "Tarik ajuan" : "Ajukan terbit"; pb.classList.toggle("btn--primary", cur.status !== "review"); }
    $("#pf-slug-url").textContent = "/" + K.pathId + "?id=" + (cur.slug || "…");
    var del = $("#pf-delete"); if (del) del.hidden = !canDeleteEntry(cur);
  }
  function fillMeta() {
    $all("[data-f]").forEach(function (f) {
      var k = f.getAttribute("data-f");
      if (f.type === "checkbox") f.checked = !!cur[k];
      else f.value = k === "summary" ? (T().summary || "") : (cur[k] == null ? "" : cur[k]);
    });
    $all("[data-seo]").forEach(function (f) {
      var k = f.getAttribute("data-seo");
      f.value = T()[k] || "";
    });
    var sl = $("#pf-sum-lang"); if (sl) sl.textContent = lang.toUpperCase();
    $all("[data-seo-lang]").forEach(function (s) { s.textContent = lang.toUpperCase(); });
    counts();
  }
  function counts() {
    var n = (T().summary || "").length, t = (T().title || "").length, s = (T().sub || "").length;
    var c = $("#pf-sumcount"); if (c) { c.textContent = n + " / 155"; c.style.color = n > 155 ? "var(--bad)" : ""; }
    var tc = $("#pf-tcount");
    if (tc) tc.textContent = "Judul " + t + " karakter (ideal ≤ 60 untuk judul SEO) · Subjudul " + s + " karakter · Ringkasan SEO " + n + " / 155";
  }
  function renderLang() {
    $all(".pf-lang [data-lang]").forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-lang") === lang ? "true" : "false"); });
    $("#pf-copy").hidden = !(lang === "en" && !hasBody(T()) && hasBody(cur.t.id));
    var t = $("#pf-title"), s = $("#pf-sub");
    t.value = T().title || ""; s.value = T().sub || "";
    t.placeholder = lang === "en" ? "Title (English)" : "Judul " + K.noun;
    s.placeholder = lang === "en" ? "Subtitle (optional)" : "Subjudul (opsional)";
    renderBlocks(); autoH(t); autoH(s); fillMeta();
  }
  function openEditor(entry) {
    flush();
    fromSeed = !!entry._seed;
    cur = clone(entry); delete cur._seed;
    if (!cur.t) cur.t = {};
    ["id", "en"].forEach(function (l) {
      cur.t[l] = cur.t[l] || { title: "", sub: "", summary: "", blocks: [] };
      cur.t[l].blocks = cur.t[l].blocks || [];
      if (cur.t[l].seoTitle == null) cur.t[l].seoTitle = "";
      if (cur.t[l].seoDesc == null) cur.t[l].seoDesc = "";
      if (cur.t[l].seoKeywords == null) cur.t[l].seoKeywords = "";
    });
    if (cur.coverInfo == null) cur.coverInfo = "";
    lang = "id"; dirty = false; lastFocus = null;
    $("#pf-list-view").hidden = true; $("#pf-editor-view").hidden = false;
    var aiOut = $("#pf-ai-out"); if (aiOut) { aiOut.hidden = true; aiOut.textContent = ""; }
    hideMsg(); setSaved(fromSeed ? "Dari berkas situs; ubah lalu simpan/terbitkan untuk memperbarui situs." : "", false);
    renderCover(); renderLang(); updateBar();
    window.scrollTo(0, 0);
  }
  function validate() {
    var errs = [], id = cur.t.id, en = cur.t.en;
    if (!id.title.trim()) errs.push("Judul (Bahasa Indonesia) belum diisi.");
    if (!hasBody(id)) errs.push("Isi " + K.noun + " masih kosong.");
    if (!cur.slug) cur.slug = slugify(id.title);
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(cur.slug)) errs.push("Slug hanya boleh huruf kecil, angka, dan tanda minus.");
    else if (allEntries().some(function (e) { return e.id !== cur.id && e.slug === cur.slug; })) errs.push("Slug “" + cur.slug + "” sudah dipakai " + K.noun + " lain.");
    if ((hasBody(en) || (en.sub || "").trim()) && !en.title.trim()) errs.push("Versi English punya isi tetapi belum ada judul.");
    return errs;
  }
  async function togglePublish() {
    if (!cur) return;
    var name = cur.t.id.title + " (" + cur.slug + ")";
    if (!canPublish()) {
      if (cur.status === "review") {
        cur.status = "draf"; changed(); persist(true); updateBar();
        audit("Tarik ajuan " + K.name, name);
        var cleanPull = clone(cur); delete cleanPull._seed;
        syncAction(K, "upsert_item", { item: cleanPull }).then(function (r) {
          showMsg(r && r.ok ? "Ajuan ditarik, kembali menjadi draf dan tersimpan di server." : "Ajuan ditarik; kembali menjadi draf.", true);
        });
        return;
      }
      var er = validate();
      if (er.length) { showMsg(er.join(" "), false); fillMeta(); return; }
      cur.status = "review"; cur.updated = new Date().toISOString();
      if (!persist(true)) { cur.status = "draf"; return; }
      updateBar(); fillMeta();
      audit("Ajukan terbit " + K.name, name);
      var cleanSub = clone(cur); delete cleanSub._seed;
      syncAction(K, "upsert_item", { item: cleanSub }).then(function (r) {
        if (r && r.ok) showMsg("Diajukan & tersimpan di server. Head atau CEO akan memeriksa lalu menerbitkan " + K.noun + " ini.", true);
        else showMsg("Diajukan. Head atau CEO akan memeriksa lalu menerbitkan " + K.noun + " ini.", true);
      });
      return;
    }
    if (cur.status === "tayang") {
      cur.status = "draf"; changed(); persist(true); updateBar();
      audit("Tarik " + K.name, name);
      var cleanUnpub = clone(cur); delete cleanUnpub._seed;
      syncAction(K, "upsert_item", { item: cleanUnpub }).then(function (r1) {
        if (r1 && r1.ok) return syncToServer(K);
        return r1;
      }).then(function (r) {
        if (r && r.ok) showMsg(K.Noun + " ditarik dari situs publik dan disinkronkan.", true);
        else showMsg(K.Noun + " ditarik ke draf di browser ini." + (r && !r.offline && r.message ? " (" + r.message + ")" : ""), true);
      });
      return;
    }
    var errs = validate();
    if (errs.length) { showMsg(errs.join(" "), false); fillMeta(); return; }
    if (!cur.cover) {
      var okCov = window.DAUI && DAUI.confirm
        ? await DAUI.confirm("Belum ada gambar sampul. Tetap terbitkan?", { title: "Terbitkan tanpa sampul?", okLabel: "Tetap terbitkan", cancelLabel: "Batal" })
        : false;
      if (!okCov) return;
    }
    cur.status = "tayang"; if (!cur.publishedAt) cur.publishedAt = new Date().toISOString();
    cur.updated = new Date().toISOString();
    if (!persist(true)) { cur.status = "draf"; return; }
    updateBar(); fillMeta();
    audit("Terbitkan " + K.name, name);
    showMsg(K.Noun + " tayang. Menyinkronkan ke situs publik…", true);
    var cleanPub = clone(cur); delete cleanPub._seed;
    syncAction(K, "upsert_item", { item: cleanPub }).then(function (r1) {
      if (r1 && r1.ok) return syncToServer(K);
      return r1;
    }).then(function (r) {
      if (r && r.ok) showMsg(K.Noun + " tayang dan langsung tersinkron ke situs publik (www.doing-architecture.com)", true);
      else if (r && !r.offline && r.message) showMsg(K.Noun + " tersimpan di browser ini, tetapi sinkron server gagal: " + r.message, false);
      else showMsg(K.Noun + " tayang di browser ini (pratinjau lokal). Untuk tayang ke semua pengunjung, gunakan portal di hosting atau unduh " + K.file + ".", true);
    });
  }
  function doPreview() {
    if (!cur) return;
    if (!persist(true)) return;
    var key = cur.slug || cur.id;
    var path = lang === "en" && cur.t.en.title ? K.pathEn : K.pathId;
    window.open(siteRoot() + path + "?id=" + encodeURIComponent(key) + "&preview=1", "_blank", "noopener");
  }
  async function doDelete() {
    if (!cur) return;
    if (!canDeleteEntry(cur)) { showMsg("Anda tidak berhak menghapus ini (hanya Head/CEO untuk yang sudah tayang atau milik orang lain).", false); return; }
    var name = cur.t.id.title || "(Tanpa judul)";
    var ok = window.DAUI && DAUI.confirm
      ? await DAUI.confirm("Hapus “" + name + "” dari portal dan situs publik? Tindakan ini tidak bisa dibatalkan.", { title: "Hapus " + K.Noun, okLabel: "Hapus", cancelLabel: "Batal", danger: true })
      : false;
    if (!ok) return;
    clearTimeout(timer); dirty = false;
    var delId = cur.id, delSlug = cur.slug, wasPub = cur.status === "tayang";
    var isSeed = !serverHydrated[K.name] && seedList().some(function (e) { return e.id === delId; });
    var list = localList().filter(function (e) { return e.id !== delId; });
    if (isSeed) list.push({ id: delId, status: "dihapus", updated: new Date().toISOString() });
    save(K.key, list);
    audit("Hapus " + K.name, name + " (" + delSlug + ")");
    cur = null;
    renderList();
    syncAction(K, "delete_item", { id: delId }).then(function (r1) {
      if (canPublish() && wasPub && r1 && r1.ok) return syncToServer(K);
      return r1;
    }).then(function (r) {
      if (r && r.ok && window.DAUI) DAUI.toast(wasPub && canPublish() ? "Dihapus dan langsung disinkronkan ke situs publik." : "Dihapus dari database portal.", "ok");
    });
  }

  /* ---------- pemasangan editor (portofolio / jurnal) ---------- */
  function initEditor(root) {
    var app = $("#pf-app"), denied = $("#pf-denied");
    if (!app) return;
    if (!canEdit()) { denied.hidden = false; return; }
    app.hidden = false;
    var who = $("#pf-who"); if (who) who.textContent = canPublish() ? "Anda Head/CEO: bisa menulis, menyunting, dan menerbitkan langsung ke situs." : "Anda bisa menulis dan mengajukan terbit; hanya Head/CEO yang menerbitkan.";

    $("#pf-new").addEventListener("click", function () { openEditor(newEntry()); });
    $("#pf-export").addEventListener("click", function () { var n = doExportOf(K); $("#pf-exp-info").textContent = "Berkas " + K.file + " diunduh (" + n + " tayang). Unggah ke " + K.dataPath + " di hosting bila diperlukan."; });
    var syncBtn = $("#pf-sync");
    if (syncBtn) {
      syncBtn.hidden = !canPublish();
      syncBtn.addEventListener("click", function () {
        syncBtn.disabled = true; syncBtn.textContent = "Menyinkronkan…";
        syncToServer(K).then(function (r) {
          syncBtn.disabled = false; syncBtn.textContent = "Sinkron langsung ke situs";
          if (r && r.ok) {
            $("#pf-exp-info").textContent = r.message || "Tersinkron langsung ke situs publik.";
            if (window.DAUI) DAUI.toast(r.message || "Tersinkron ke situs publik.", "ok");
          } else if (r && !r.offline) {
            $("#pf-exp-info").textContent = "Gagal sinkron: " + (r.message || "periksa koneksi / sesi masuk.");
            if (window.DAUI) DAUI.toast(r.message || "Gagal sinkron ke server.", "bad");
          } else {
            $("#pf-exp-info").textContent = "Pratinjau lokal (tanpa PHP): perubahan sudah tampil di browser ini. Gunakan tombol Unduh " + K.file + " atau terbitkan di www.doing-architecture.com.";
            if (window.DAUI) DAUI.toast("Pratinjau lokal: pakai Unduh " + K.file + " atau buka portal di hosting.", "info");
          }
        });
      });
    }
    $("#pf-back").addEventListener("click", function () { flush(); cur = null; renderList(); });
    $("#pf-save").addEventListener("click", function () {
      if (!persist(true) || !cur) return;
      var clean = clone(cur); delete clean._seed;
      var targetStatus = cur.status;
      showMsg("Menyimpan ke server…", true);
      syncAction(K, "upsert_item", { item: clean }).then(function (r1) {
        if (targetStatus === "tayang" && canPublish() && r1 && r1.ok) return syncToServer(K);
        return r1;
      }).then(function (r) {
        if (r && r.ok) {
          showMsg(targetStatus === "tayang" && canPublish()
            ? "Tersimpan dan langsung disinkronkan ke situs publik."
            : "Tersimpan di database portal.", true);
        } else if (r && !r.offline && r.message) {
          showMsg("Tersimpan lokal, sinkron server gagal: " + r.message, false);
        } else {
          showMsg(targetStatus === "tayang" ? "Tersimpan di browser ini (pratinjau lokal)." : "Draf tersimpan di browser ini.", true);
        }
      });
    });
    $("#pf-preview").addEventListener("click", doPreview);
    $("#pf-publish").addEventListener("click", togglePublish);
    $("#pf-delete").addEventListener("click", doDelete);
    $("#pf-copy").addEventListener("click", function () {
      cur.t.en.blocks = clone(cur.t.id.blocks); if (!cur.t.en.title) cur.t.en.title = cur.t.id.title; changed(); renderLang();
    });
    $all(".pf-lang [data-lang]").forEach(function (b) {
      b.addEventListener("click", function () { lang = b.getAttribute("data-lang"); lastFocus = null; renderLang(); });
    });

    var title = $("#pf-title"), sub = $("#pf-sub");
    title.addEventListener("input", function () {
      autoH(title); var prev = slugify(T().title);
      T().title = title.value.replace(/\n/g, " ");
      if (lang === "id" && cur.status !== "tayang" && (!cur.slug || cur.slug === prev)) { cur.slug = slugify(T().title); $("#pf-f-slug").value = cur.slug; updateBar(); }
      counts(); changed();
    });
    title.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); sub.focus(); } });
    sub.addEventListener("input", function () { autoH(sub); T().sub = sub.value.replace(/\n/g, " "); counts(); changed(); });
    sub.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); if (blocks()[0]) focusBlock(blocks()[0]); } });

    $all("[data-f]").forEach(function (f) {
      var k = f.getAttribute("data-f");
      var ev = f.type === "checkbox" || f.tagName === "SELECT" ? "change" : "input";
      f.addEventListener(ev, function () {
        if (k === "summary") { T().summary = f.value; counts(); }
        else if (f.type === "checkbox") cur[k] = f.checked;
        else if (k === "order") cur[k] = f.value ? parseInt(f.value, 10) : "";
        else cur[k] = f.value;
        if (k === "slug") updateBar();
        changed();
      });
      if (k === "slug") f.addEventListener("change", function () { cur.slug = slugify(f.value); f.value = cur.slug; updateBar(); changed(); });
    });

    $all("[data-seo]").forEach(function (f) {
      var k = f.getAttribute("data-seo");
      f.addEventListener("input", function () {
        if (!cur) return;
        T()[k] = f.value;
        changed();
      });
    });

    function mergeAiBlocks(srcBlocks, aiBlocks) {
      if (!Array.isArray(aiBlocks) || !aiBlocks.length) return srcBlocks || [];
      return aiBlocks.map(function (b, idx) {
        if (!b || typeof b !== "object") return null;
        var orig = (srcBlocks && srcBlocks[idx]) || null;
        if (b.k === "p") {
          var runs = Array.isArray(b.runs) ? b.runs : (typeof b.text === "string" ? [{ x: b.text }] : []);
          return { k: "p", runs: runs.filter(function (r) { return r && typeof r.x === "string"; }) };
        }
        if (b.k === "h" || b.k === "q") return { k: b.k, text: String(b.text || "") };
        if (b.k === "ul") return { k: "ul", items: Array.isArray(b.items) ? b.items.map(String) : [] };
        if (b.k === "img") {
          return Object.assign({}, orig && orig.k === "img" ? orig : {}, {
            k: "img",
            src: (orig && orig.k === "img" && orig.src) ? orig.src : String(b.src || ""),
            cap: String(b.cap || (orig && orig.cap) || ""),
            alt: String(b.alt || (orig && orig.alt) || ""),
            resume: String(b.resume || (orig && orig.resume) || "")
          });
        }
        return orig;
      }).filter(Boolean);
    }

    function runPortfolioAi(task) {
      if (!cur) return;
      var srcLang = task === "translate_en" ? "id" : lang;
      var src = cur.t[srcLang] || cur.t.id;
      if (!src || (!String(src.title || "").trim() && !hasBody(src))) {
        showMsg("Isi judul atau paragraf terlebih dahulu sebelum memakai Asisten AI.", false);
        return;
      }
      var btns = $all("#pf-ai-bar [data-ai-task]");
      var outBox = $("#pf-ai-out");
      btns.forEach(function (b) { b.disabled = true; });
      if (outBox) { outBox.hidden = false; outBox.textContent = "Memproses dengan Gemini AI…"; }
      var tok = csrfTok();
      var meta = K.name === "jurnal"
        ? { category: cur.category || "" }
        : { location: cur.location || "", year: cur.year || "", type: cur.type || "", scope: cur.scope || "", area: cur.area || "" };
      fetch(base() + "api/ai.php", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", Accept: "application/json", "X-CSRF-Token": tok },
        body: JSON.stringify({
          action: "portfolio_ai",
          csrf: tok,
          task: task,
          kind: K.name,
          lang: srcLang,
          meta: meta,
          content: {
            title: src.title || "",
            sub: src.sub || "",
            summary: src.summary || "",
            coverResume: cur.coverResume || "",
            blocks: src.blocks || []
          }
        })
      }).then(function (r) {
        return r.json().catch(function () { return { ok: false, message: "Server AI tidak tersedia (HTTP " + r.status + ")." }; });
      }).then(function (d) {
        if (!d || !d.ok || !d.result) {
          showMsg((d && d.message) || "Gagal memproses AI Gemini.", false);
          if (outBox) { outBox.hidden = true; outBox.textContent = ""; }
          return;
        }
        var r = d.result;
        if (task === "translate_en") {
          cur.t.en.title = String(r.title || cur.t.en.title || "");
          cur.t.en.sub = String(r.sub || cur.t.en.sub || "");
          cur.t.en.summary = String(r.summary || cur.t.en.summary || "");
          cur.t.en.blocks = mergeAiBlocks(cur.t.id.blocks, r.blocks);
          lang = "en";
          renderLang();
          changed();
          showMsg("Terjemahan Indonesia → English selesai (" + (d.model || "Gemini") + "). Periksa hasilnya lalu Simpan/Terbitkan.", true);
          if (outBox) { outBox.hidden = false; outBox.textContent = "Tab otomatis dipindah ke English agar Anda dapat meninjau terjemahan."; }
        } else if (task === "seo") {
          if (r.seoTitleId) cur.t.id.seoTitle = String(r.seoTitleId);
          if (r.seoDescId) cur.t.id.seoDesc = String(r.seoDescId);
          if (r.seoKeywordsId) cur.t.id.seoKeywords = String(r.seoKeywordsId);
          if (r.summaryId && !String(cur.t.id.summary || "").trim()) cur.t.id.summary = String(r.summaryId);
          else if (r.summaryId) cur.t.id.summary = String(r.summaryId);
          if (r.seoTitleEn) cur.t.en.seoTitle = String(r.seoTitleEn);
          if (r.seoDescEn) cur.t.en.seoDesc = String(r.seoDescEn);
          if (r.seoKeywordsEn) cur.t.en.seoKeywords = String(r.seoKeywordsEn);
          if (r.summaryEn) cur.t.en.summary = String(r.summaryEn);
          fillMeta();
          changed();
          showMsg("SEO Meta Title, Meta Description, Ringkasan, dan Keywords (ID + EN) berhasil dibuat otomatis oleh AI.", true);
          if (outBox) {
            outBox.hidden = false;
            outBox.textContent = "SEO terisi untuk ID & EN — Meta Title (" + lang.toUpperCase() + "): " + (T().seoTitle || "—") + " · Keywords: " + (T().seoKeywords || "—");
          }
        } else {
          var target = T();
          if (r.title) target.title = String(r.title);
          if (typeof r.sub === "string") target.sub = r.sub;
          if (typeof r.summary === "string") target.summary = r.summary;
          if (typeof r.coverResume === "string" && r.coverResume.trim()) { cur.coverResume = r.coverResume; renderCover(); }
          if (Array.isArray(r.blocks)) target.blocks = mergeAiBlocks(target.blocks, r.blocks);
          renderLang();
          changed();
          showMsg((task === "grammar" ? "Grammar & ejaan diperbaiki" : "Kalimat dipoles oleh AI") + " (" + (d.model || "Gemini") + ").", true);
          if (outBox) {
            outBox.hidden = false;
            outBox.textContent = "";
            if (r.notes) outBox.appendChild(el("p", "", "Catatan AI: " + r.notes));
            if (Array.isArray(r.altTitles) && r.altTitles.length) {
              outBox.appendChild(el("p", "muted small", "Alternatif judul (klik untuk pakai):"));
              var chips = el("div", "pf-ai-chips");
              r.altTitles.forEach(function (at) {
                var cb = el("button", "pf-ai-chip", String(at));
                cb.type = "button";
                cb.addEventListener("click", function () {
                  T().title = String(at);
                  renderLang();
                  changed();
                  if (window.DAUI) DAUI.toast("Judul diperbarui.", "ok");
                });
                chips.appendChild(cb);
              });
              outBox.appendChild(chips);
            }
            if (!outBox.firstChild) outBox.textContent = "Teks berhasil diperbarui.";
          }
        }
      }).catch(function () {
        showMsg("Tidak dapat menghubungi endpoint AI di server.", false);
        if (outBox) { outBox.hidden = true; outBox.textContent = ""; }
      }).finally(function () {
        btns.forEach(function (b) { b.disabled = false; });
      });
    }

    $all("#pf-ai-bar [data-ai-task]").forEach(function (b) {
      b.addEventListener("click", function () { runPortfolioAi(b.getAttribute("data-ai-task")); });
    });

    var plus = $("#pf-plus"), menu = $("#pf-menu");
    plus.addEventListener("click", function () { var o = menu.hidden; menu.hidden = !o; plus.setAttribute("aria-expanded", o ? "true" : "false"); });
    $all("[data-add]", menu).forEach(function (b) { b.addEventListener("click", function () { addBlock(b.getAttribute("data-add")); }); });

    initFormat();
    window.addEventListener("beforeunload", flush);
    document.addEventListener("visibilitychange", function () { if (document.hidden) flush(); });
    renderList();
    var m = /^#buka=([\w-]+)/.exec(location.hash || "");
    var fp = /^#from-project=([^&]+)/.exec(location.hash || "");
    var fpCode = fp ? decodeURIComponent(fp[1]) : "";
    function openFromProject(code) {
      if (K.name !== "portofolio" || !canEdit()) return;
      var payload = null;
      try { payload = JSON.parse(sessionStorage.getItem("da_pf_import:" + code) || "null"); } catch (e) {}
      if (!payload && window.DAStore && DAStore.projects && DAStore.projects.get) {
        var pr = DAStore.projects.get(code);
        if (pr) payload = { code: pr.code, name: pr.name, location: pr.location, area: pr.area, type: pr.type, scope: pr.scope, year: String(new Date().getFullYear()), summary: "" };
      }
      if (!payload) return;
      try { sessionStorage.removeItem("da_pf_import:" + code); } catch (e) {}
      try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {}
      var e = newEntry();
      e.t.id.title = payload.name || payload.code || "";
      e.slug = slugify(e.t.id.title);
      e.location = payload.location || "";
      e.year = payload.year || String(new Date().getFullYear());
      var areaNum = String(payload.area || "").replace(/[^0-9.,]/g, "").slice(0, 8);
      e.area = areaNum;
      var tp = String(payload.type || "").toLowerCase();
      e.type = /komersial|kafe|kantor|ruko/.test(tp) ? "komersial" : /renov/.test(tp) ? "renovasi" : /interior/.test(tp) ? "interior" : "rumah";
      var sc = String(payload.scope || "").toLowerCase();
      e.scope = /desain saja/.test(sc) ? "desain" : /bangun saja|build saja/.test(sc) ? "build" : "db";
      e.t.id.sub = [payload.location, areaNum ? areaNum + " m²" : "", payload.scope].filter(Boolean).join(" · ");
      e.t.id.summary = payload.summary || ("Proyek " + (payload.type || "arsitektur") + " di " + (payload.location || "Indonesia") + " dengan lingkup " + (payload.scope || "Design & Build") + ".");
      e.t.id.blocks = [
        { k: "h", text: "Ringkasan proyek" },
        { k: "p", runs: [{ x: e.t.id.summary }] },
        { k: "h", text: "Pendekatan desain & konstruksi" },
        { k: "p", runs: [{ x: "Lengkapi narasi konsep arsitektur, pemilihan material utama, dan unggah foto hasil akhir di sini sebelum menerbitkan ke website publik." }] }
      ];
      openEditor(e);
      persist(false);
      if (window.DAUI && DAUI.toast) DAUI.toast("Draf portofolio dibuat dari proyek " + (payload.code || "") + ". Tinggal lengkapi foto & terbitkan.", "ok", { ms: 4200 });
    }
    if (m) {
      var hit = allEntries().filter(function (e) { return e.id === m[1]; })[0];
      if (hit && canEditEntry(hit)) openEditor(hit);
    }
    var readyP = (window.DAStore && typeof DAStore.ready === "function") ? DAStore.ready().catch(function () {}) : Promise.resolve();
    readyP.then(function () { return hydrateKind(K); }).then(function (r) {
      if (r && r.ok) {
        if (!cur) renderList();
        if (m && !cur) {
          var hit2 = allEntries().filter(function (e) { return e.id === m[1]; })[0];
          if (hit2 && canEditEntry(hit2)) openEditor(hit2);
        }
      }
      if (fpCode && !cur) openFromProject(fpCode);
    });
  }

  /* ---------- ringkasan & pengaturan situs (D10 › Jurnal & situs) ---------- */
  function initSite() {
    var head = isHead(), msg = $("#st-msg");
    function say(t, ok) { msg.hidden = false; msg.textContent = t; msg.className = "form-msg " + (ok ? "form-msg--ok" : "form-msg--bad"); }
    var inputs = $all("[data-s]");
    function fill(s) {
      inputs.forEach(function (i) { i.value = s[i.getAttribute("data-s")] || ""; i.disabled = !head; });
      $all("[data-sc]").forEach(function (c) { var f = $("[data-s='" + c.getAttribute("data-sc") + "']"); c.textContent = f.value.length + " / " + f.maxLength; });
    }
    var info = $("#st-exp-info");
    function expInfo() { info.textContent = exportListOf(KINDS.jurnal).length + " artikel tayang dan " + exportListOf(KINDS.portofolio).length + " portofolio tayang saat ini."; }

    function renderSiteSummary() {
      var jr = entriesOf(KINDS.jurnal), pf = entriesOf(KINDS.portofolio);
      var tmLocal = load("da_team", []), tmMap = {};
      var tmBase = timServerHydrated ? [] : (Array.isArray(window.DA_TEAM) ? window.DA_TEAM : []);
      tmBase.concat(Array.isArray(tmLocal) ? tmLocal : []).forEach(function (x) { if (x && x.id) tmMap[x.id] = x; });
      var tmLive = Object.keys(tmMap).filter(function (k) { return tmMap[k].status === "tayang"; }).length;
      function n(list, st) { return list.filter(function (e) { return e.status === st; }).length; }
      var stats = $("#st-stats");
      stats.textContent = "";
      [["Portofolio tayang", n(pf, "tayang")], ["Tampil di Beranda", pf.filter(function (e) { return e.status === "tayang" && e.featured; }).length],
       ["Artikel jurnal tayang", n(jr, "tayang")], ["Jurnal menunggu terbit", n(jr, "review")],
       ["Tim Studio tayang", tmLive]].forEach(function (p) {
        var d = el("div", "stat"); d.appendChild(el("span", "stat__label", p[0])); d.appendChild(el("strong", "stat__value", String(p[1]))); stats.appendChild(d);
      });
      var rv = $("#st-review"), waiting = jr.filter(function (e) { return e.status === "review"; });
      rv.textContent = "";
      if (!waiting.length) rv.appendChild(el("p", "muted", "Tidak ada artikel yang menunggu terbit."));
      waiting.forEach(function (e) {
        var li = el("li"); li.appendChild(el("strong", "", e.t.id.title || "(Tanpa judul)"));
        li.appendChild(document.createTextNode(" — " + (e.author || "") + ", " + fmtDate(e.updated) + " "));
        if (isHead()) { var a = el("a", "btn btn--sm btn--primary", "Periksa & terbitkan"); a.href = "artikel/#buka=" + encodeURIComponent(e.id); li.appendChild(a); }
        rv.appendChild(li);
      });
      updateStore();
      expInfo();
    }

    renderSiteSummary();
    fill(readSettings());
    inputs.forEach(function (i) { i.addEventListener("input", function () { var c = $("[data-sc='" + i.getAttribute("data-s") + "']"); if (c) c.textContent = i.value.length + " / " + i.maxLength; }); });
    $("#st-save").hidden = $("#st-reset").hidden = !head;
    $("#st-note").hidden = head;
    $("#st-save").addEventListener("click", function () {
      var s = {};
      inputs.forEach(function (i) { var v = i.value.trim(); if (v) s[i.getAttribute("data-s")] = v; });
      s.updated = new Date().toISOString(); s.by = session().username;
      if (!save(SETKEY, s)) { say("Gagal menyimpan: penyimpanan browser penuh.", false); return; }
      audit("Simpan pengaturan halaman Jurnal", Object.keys(s).join(", "));
      say("Menyimpan pengaturan ke server…", true);
      syncAction(KINDS.jurnal, "save_settings", { settings: s }).then(function (r) {
        if (r && r.ok) say("Tersimpan ke server portal; klik Sinkron Jurnal untuk menerbitkan ke situs publik.", true);
        else if (r && !r.offline && r.message) say("Tersimpan lokal, gagal sinkron server: " + r.message, false);
        else say("Tersimpan di browser ini; ikut terbawa saat sinkron/ekspor jurnal.js.", true);
      });
    });
    $("#st-reset").addEventListener("click", async function () {
      var ok = window.DAUI && DAUI.confirm
        ? await DAUI.confirm("Kembalikan judul dan pengantar halaman Jurnal ke teks bawaan?", { title: "Reset Pengaturan Jurnal", okLabel: "Kembalikan", cancelLabel: "Batal" })
        : false;
      if (!ok) return;
      try { window.localStorage.removeItem(SETKEY); } catch (e) { /* abaikan */ }
      fill({}); audit("Reset pengaturan halaman Jurnal", "");
      syncAction(KINDS.jurnal, "save_settings", { settings: {} }).then(function (r) {
        say(r && r.ok ? "Dikembalikan ke teks bawaan dan disinkronkan." : "Dikembalikan ke teks bawaan.", true);
      });
    });
    function bindSync(btnId, kd) {
      var b = $(btnId); if (!b) return;
      b.hidden = !head;
      b.addEventListener("click", function () {
        var orig = b.textContent; b.disabled = true; b.textContent = "Menyinkronkan…";
        syncToServer(kd).then(function (r) {
          b.disabled = false; b.textContent = orig;
          if (r && r.ok) { info.textContent = r.message || "Berhasil disinkronkan."; if (window.DAUI) DAUI.toast(info.textContent, "ok"); }
          else if (r && !r.offline) { info.textContent = "Gagal sinkron: " + (r.message || "periksa sesi masuk."); if (window.DAUI) DAUI.toast(info.textContent, "bad"); }
          else { info.textContent = "Pratinjau lokal (tanpa PHP): unduh " + kd.file + " atau lakukan sinkron langsung di www.doing-architecture.com."; if (window.DAUI) DAUI.toast(info.textContent, "info"); }
        });
      });
    }
    bindSync("#st-sync-pf", KINDS.portofolio);
    bindSync("#st-sync-jurnal", KINDS.jurnal);
    $("#st-exp-jurnal").addEventListener("click", function () { var c = doExportOf(KINDS.jurnal); info.textContent = "jurnal.js diunduh (" + c + " artikel + pengaturan). Unggah ke assets/data/jurnal.js."; });
    $("#st-exp-pf").addEventListener("click", function () { var c = doExportOf(KINDS.portofolio); info.textContent = "portfolio.js diunduh (" + c + " portofolio). Unggah ke assets/data/portfolio.js."; });

    Promise.all([
      hydrateKind(KINDS.portofolio),
      hydrateKind(KINDS.jurnal),
      hydrateTimSummary()
    ]).then(function (res) {
      if (res && res.some(function (x) { return x && x.ok; })) {
        renderSiteSummary();
        fill(readSettings());
      }
    });
  }

  function init() {
    var root = $("#pf-root");
    if (!root) return;
    var kind = root.getAttribute("data-kind");
    if (kind === "site") { initSite(); return; }
    K = KINDS[kind];
    if (K) initEditor(root);
  }
  document.addEventListener("DOMContentLoaded", init);
})();
