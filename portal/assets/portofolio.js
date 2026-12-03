/* =========================================================
   doing architecture — Editor portofolio (D10 › Portofolio) — MOCK
   Data tersimpan di localStorage "da_portfolio" (hanya browser ini).
   Hanya tingkat Head dan CEO yang boleh menyunting.
   Bentuk entri: {id, slug, status:"draf"|"tayang", author, created, updated, publishedAt,
     location, year, type, scope, area, cover,
     t:{id:{title,sub,summary,blocks}, en:{...}}}
   Blok: {k:"p",runs:[{x,b,i,a}]} {k:"h",text} {k:"q",text} {k:"img",src,cap,alt} {k:"ul",items:[]}
   ========================================================= */
(function () {
  "use strict";
  var KEY = "da_portfolio", AUD = "da_audit", SES = "da_session";
  var MAXW = 1600, QUALITY = 0.8, SOFT_LIMIT = 3.5 * 1048576, HARD_LIMIT = 4.6 * 1048576;

  /* ---------- penyimpanan (selalu try/catch, seperti portal.js) ---------- */
  var storageOk = true;
  function load(key, fb) {
    try { var r = window.localStorage.getItem(key); return r ? JSON.parse(r) : fb; }
    catch (e) { storageOk = false; return fb; }
  }
  function save(key, val) {
    try { window.localStorage.setItem(key, JSON.stringify(val)); return true; }
    catch (e) { storageOk = false; return false; }
  }
  function audit(actor, action, detail) {
    var log = load(AUD, []);
    if (!Array.isArray(log)) log = [];
    log.unshift({ t: new Date().toISOString(), actor: actor, action: action, detail: detail });
    save(AUD, log.slice(0, 200));
  }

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
    try { return d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }); } catch (e) { return iso.slice(0, 10); }
  }
  function safeHref(u) { return /^https?:\/\/[^\s"'<>]+$/i.test(String(u || "")); }
  function safeImgUrl(u) { return /^https?:\/\/[^\s"'<>]+$/i.test(u) || /^\/(?!\/)[^\s"'<>]*$/.test(u); }
  function autoH(t) { t.style.height = "auto"; t.style.height = (t.scrollHeight + 2) + "px"; }

  /* ---------- sesi & akses ---------- */
  var session = (function () {
    var s = load(SES, null);
    if (!storageOk) return { username: "admin157", name: "Admin 157", tier: "CEO" };
    return s;
  })();
  function canEdit() { return !!session && (session.tier === "CEO" || session.tier === "Head"); }

  /* ---------- data ---------- */
  var cur = null, lang = "id", dirty = false, timer = null, lastFocus = null, fromSeed = false;
  function seedList() { return Array.isArray(window.DA_PORTFOLIO) ? window.DA_PORTFOLIO : []; }
  function localList() { var a = load(KEY, []); return Array.isArray(a) ? a : []; }
  function allEntries() {
    var local = localList(), ids = {};
    local.forEach(function (e) { ids[e.id] = 1; });
    var seeds = seedList().filter(function (e) { return e && !ids[e.id]; }).map(function (e) { var c = clone(e); c._seed = true; return c; });
    return local.concat(seeds).sort(function (a, b) { return String(b.updated || "").localeCompare(String(a.updated || "")); });
  }
  function newEntry() {
    var now = new Date().toISOString();
    return {
      id: "c" + Date.now().toString(36), slug: "", status: "draf", author: session.name, authorUser: session.username,
      created: now, updated: now, publishedAt: "", location: "", year: String(new Date().getFullYear()), type: "rumah", scope: "db", area: "", cover: "",
      t: { id: { title: "", sub: "", summary: "", blocks: [{ k: "p", runs: [] }] }, en: { title: "", sub: "", summary: "", blocks: [] } }
    };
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
    var ok = save(KEY, list);
    if (ok) { dirty = false; setSaved("Tersimpan " + new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }) + (cur.status === "tayang" ? " · perubahan langsung tayang" : ""), false); }
    else { setSaved("Gagal menyimpan: penyimpanan browser penuh atau diblokir.", true); showMsg("Gagal menyimpan. Perkecil atau hapus gambar, atau ekspor dulu lalu hapus cerita lama.", false); }
    updateStore();
    return ok;
  }
  function changed() {
    dirty = true; cur.updated = new Date().toISOString();
    setSaved("Menyimpan…", false);
    clearTimeout(timer); timer = setTimeout(function () { persist(false); }, 700);
  }
  function flush() { if (dirty) { clearTimeout(timer); persist(false); } }

  /* ---------- UI umum ---------- */
  function setSaved(text, bad) { var n = $("#pf-saved"); if (n) { n.textContent = text; n.style.color = bad ? "var(--bad)" : ""; } }
  function showMsg(text, ok) {
    var m = $("#pf-msg"); if (!m) return;
    m.hidden = false; m.textContent = text; m.className = "form-msg " + (ok ? "form-msg--ok" : "form-msg--bad");
  }
  function hideMsg() { var m = $("#pf-msg"); if (m) m.hidden = true; }
  function storeSize() { try { return (window.localStorage.getItem(KEY) || "").length; } catch (e) { return 0; } }
  function updateStore() {
    var n = $("#pf-store"); if (!n) return;
    var sz = storeSize(), mb = (sz / 1048576).toFixed(1).replace(".", ",");
    var cls = "pf-store", extra = "";
    if (sz > HARD_LIMIT) { cls += " pf-store--bad"; extra = " Hampir penuh: simpan/ekspor dan hapus cerita lama atau perkecil gambar."; }
    else if (sz > SOFT_LIMIT) { cls += " pf-store--warn"; extra = " Mendekati batas; hindari menambah banyak gambar."; }
    n.className = cls;
    n.textContent = "Penyimpanan browser: " + mb + " MB dari sekitar 5 MB dipakai portofolio." + extra;
  }

  /* ---------- daftar ---------- */
  function renderList() {
    flush();
    $("#pf-editor-view").hidden = true; $("#pf-list-view").hidden = false;
    var box = $("#pf-cards"); box.textContent = "";
    var list = allEntries();
    if (!list.length) box.appendChild(el("p", "pf-empty", "Belum ada cerita. Klik “Tulis cerita baru” untuk memulai."));
    list.forEach(function (e) {
      var c = el("article", "pf-card");
      var im = el("div", "pf-card__img");
      if (e.cover) { var i = document.createElement("img"); i.src = e.cover; i.alt = ""; i.loading = "lazy"; im.appendChild(i); } else im.textContent = "Tanpa sampul";
      c.appendChild(im);
      var b = el("div", "pf-card__body");
      var tags = el("div", "pf-card__tags");
      tags.appendChild(el("span", "badge badge--" + (e.status === "tayang" ? "ok" : "neutral"), e.status === "tayang" ? "Tayang" : "Draf"));
      if (e._seed) tags.appendChild(el("span", "badge badge--info", "Dari berkas situs"));
      if (e.t.en && e.t.en.title) tags.appendChild(el("span", "badge badge--neutral", "ID + EN"));
      b.appendChild(tags);
      b.appendChild(el("h3", "", e.t.id.title || "(Tanpa judul)"));
      b.appendChild(el("p", "muted small", [fmtDate(e.updated), e.author, [e.location, e.year].filter(Boolean).join(" ")].filter(Boolean).join(" · ")));
      var row = el("div", "btn-row");
      var edit = btn(e._seed ? "Salin & sunting" : "Sunting", "btn btn--sm btn--primary");
      edit.addEventListener("click", function () { openEditor(e); });
      row.appendChild(edit);
      if (e.status === "tayang") {
        var a = el("a", "btn btn--sm", "Lihat di situs"); a.href = siteRoot() + "proyek/kabar/?id=" + encodeURIComponent(e.slug || e.id); a.target = "_blank"; a.rel = "noopener"; row.appendChild(a);
      }
      b.appendChild(row); c.appendChild(b); box.appendChild(c);
    });
    updateStore();
    var pub = exportList();
    $("#pf-exp-info").textContent = pub.length + " cerita tayang akan masuk ke file ekspor" + (pub.length ? " (± " + Math.ceil(exportText(pub).length / 1024) + " KB)." : ".");
  }

  /* ---------- ekspor ---------- */
  function exportList() {
    return allEntries().filter(function (e) { return e.status === "tayang"; }).map(function (e) { var c = clone(e); delete c._seed; return c; });
  }
  function exportText(list) {
    return "/* doing architecture — data portofolio, diekspor dari portal " + new Date().toISOString().slice(0, 10) + ".\n   Unggah ke assets/data/portfolio.js di hosting. */\nwindow.DA_PORTFOLIO = " + JSON.stringify(list, null, 1) + ";\n";
  }
  function doExport() {
    var list = exportList();
    var blob = new Blob([exportText(list)], { type: "application/javascript" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = "portfolio.js";
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    audit(session.username, "Ekspor portofolio", list.length + " cerita tayang");
  }

  /* ---------- gambar ---------- */
  var picker = null;
  function pickImage(cb) {
    if (!picker) { picker = document.createElement("input"); picker.type = "file"; picker.accept = "image/*"; picker.hidden = true; document.body.appendChild(picker); }
    picker.value = "";
    picker.onchange = function () { var f = picker.files && picker.files[0]; if (f) readImage(f, cb); };
    picker.click();
  }
  function readImage(file, cb) {
    if (!/^image\//.test(file.type)) { showMsg("Berkas bukan gambar.", false); return; }
    var fr = new FileReader();
    fr.onerror = function () { showMsg("Gambar tidak bisa dibaca.", false); };
    fr.onload = function () {
      var im = new Image();
      im.onerror = function () { showMsg("Format gambar tidak didukung. Gunakan JPG, PNG, atau WebP.", false); };
      im.onload = function () {
        var w = im.naturalWidth, h = im.naturalHeight;
        if (!w || !h) { showMsg("Format gambar tidak didukung.", false); return; }
        var s = Math.min(1, MAXW / w), cw = Math.round(w * s), ch = Math.round(h * s);
        var cv = document.createElement("canvas"); cv.width = cw; cv.height = ch;
        var ctx = cv.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, cw, ch); ctx.drawImage(im, 0, 0, cw, ch);
        var url = cv.toDataURL("image/jpeg", QUALITY);
        var kb = Math.round(url.length / 1024);
        hideMsg();
        if (storeSize() + url.length > SOFT_LIMIT) showMsg("Gambar ini ± " + kb + " KB dan penyimpanan browser mendekati batas 5 MB. Pertimbangkan ekspor lalu hapus cerita lama.", false);
        cb(url);
      };
      im.src = fr.result;
    };
    fr.readAsDataURL(file);
  }
  function askUrl(cb) {
    var u = window.prompt("Tempel alamat gambar (https://…):", "");
    if (!u) return;
    u = u.trim();
    if (!safeImgUrl(u)) { showMsg("Alamat gambar harus diawali http:// atau https://.", false); return; }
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
      p.setAttribute("aria-label", "Paragraf"); p.setAttribute("data-ph", lang === "en" ? "Tell the story…" : "Ceritakan proyek ini…"); p._b = b;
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
          var row = el("div", "btn-row"); row.style.marginTop = "6px";
          var ch = btn("Ganti gambar", "btn btn--sm"); ch.addEventListener("click", function () { pickImage(function (u) { b.src = u; show(); changed(); }); });
          row.appendChild(ch); fig.appendChild(row);
        } else {
          var em = el("div", "pf-fig__empty"); em.appendChild(el("span", "", "Tambahkan gambar"));
          var r2 = el("div", "btn-row");
          var up2 = btn("Unggah gambar", "btn btn--sm"); up2.addEventListener("click", function () { pickImage(function (u) { b.src = u; show(); changed(); }); });
          var ur = btn("Tempel URL", "btn btn--sm"); ur.addEventListener("click", function () { askUrl(function (u) { b.src = u; show(); changed(); }); });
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
  function removeBlock(b) {
    var a = blocks(), i = a.indexOf(b);
    if (i < 0) return;
    if (blockHasText(b) && b.k === "img" && !window.confirm("Hapus gambar ini dari cerita?")) return;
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
    fmt.addEventListener("click", function (e) {
      var b = e.target.closest("button[data-cmd]"); if (!b) return;
      var p = inPara(); if (!p) return;
      var cmd = b.getAttribute("data-cmd");
      if (cmd === "link") {
        var sel = window.getSelection(); saved = sel.getRangeAt(0).cloneRange();
        var u = window.prompt("Alamat tautan (https://…):", "https://");
        sel.removeAllRanges(); sel.addRange(saved); saved = null;
        if (!u) return;
        u = u.trim();
        if (!safeHref(u)) { showMsg("Tautan harus diawali http:// atau https://.", false); return; }
        document.execCommand("createLink", false, u);
      } else document.execCommand(cmd, false, null);
      p._b.runs = runsFrom(p); changed();
    });
  }

  /* ---------- sampul ---------- */
  function renderCover() {
    var box = $("#pf-cover"); box.textContent = "";
    if (cur.cover) {
      var im = document.createElement("img"); im.src = cur.cover; im.alt = "Gambar sampul"; box.appendChild(im);
      var r = el("div", "btn-row");
      var a = btn("Ganti sampul", "btn btn--sm"), u = btn("Pakai URL", "btn btn--sm"), d = btn("Hapus sampul", "btn btn--sm btn--danger");
      a.addEventListener("click", function () { pickImage(function (x) { cur.cover = x; renderCover(); changed(); }); });
      u.addEventListener("click", function () { askUrl(function (x) { cur.cover = x; renderCover(); changed(); }); });
      d.addEventListener("click", function () { cur.cover = ""; renderCover(); changed(); });
      r.appendChild(a); r.appendChild(u); r.appendChild(d); box.appendChild(r);
    } else {
      var e = el("div", "pf-cover__empty"); e.appendChild(el("span", "", "Gambar sampul (dipakai di daftar dan di atas cerita)"));
      var r2 = el("div", "btn-row");
      var up = btn("Unggah gambar", "btn btn--sm"), ur = btn("Tempel URL", "btn btn--sm");
      up.addEventListener("click", function () { pickImage(function (x) { cur.cover = x; renderCover(); changed(); }); });
      ur.addEventListener("click", function () { askUrl(function (x) { cur.cover = x; renderCover(); changed(); }); });
      r2.appendChild(up); r2.appendChild(ur); e.appendChild(r2); box.appendChild(e);
    }
  }

  /* ---------- editor ---------- */
  function updateBar() {
    var s = $("#pf-status"), live = cur.status === "tayang";
    s.className = "badge badge--" + (live ? "ok" : "neutral"); s.textContent = live ? "Tayang" : "Draf";
    $("#pf-publish").textContent = live ? "Tarik dari situs" : "Terbitkan";
    $("#pf-publish").classList.toggle("btn--primary", !live);
    $("#pf-slug-url").textContent = (cur.slug ? "/proyek/kabar/?id=" + cur.slug : "/proyek/kabar/?id=…");
  }
  function fillMeta() {
    $all("[data-f]").forEach(function (f) {
      var k = f.getAttribute("data-f");
      f.value = k === "summary" ? (T().summary || "") : (cur[k] || "");
    });
    $("#pf-sum-lang").textContent = lang.toUpperCase();
    sumCount();
  }
  function sumCount() { var n = (T().summary || "").length; $("#pf-sumcount").textContent = n + " / 155"; }
  function renderLang() {
    $all(".pf-lang [data-lang]").forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-lang") === lang ? "true" : "false"); });
    $("#pf-copy").hidden = !(lang === "en" && !hasBody(T()) && hasBody(cur.t.id));
    var t = $("#pf-title"), s = $("#pf-sub");
    t.value = T().title || ""; s.value = T().sub || "";
    t.placeholder = lang === "en" ? "Story title (English)" : "Judul cerita";
    s.placeholder = lang === "en" ? "Subtitle (optional)" : "Subjudul (opsional)";
    renderBlocks(); autoH(t); autoH(s); fillMeta();
  }
  function openEditor(entry) {
    flush();
    fromSeed = !!entry._seed;
    cur = clone(entry); delete cur._seed;
    if (!cur.t) cur.t = {};
    ["id", "en"].forEach(function (l) { cur.t[l] = cur.t[l] || { title: "", sub: "", summary: "", blocks: [] }; cur.t[l].blocks = cur.t[l].blocks || []; });
    lang = "id"; dirty = false; lastFocus = null;
    $("#pf-list-view").hidden = true; $("#pf-editor-view").hidden = false;
    hideMsg(); setSaved(fromSeed ? "Dari berkas situs; simpan untuk membuat salinan di browser ini." : "", false);
    renderCover(); renderLang(); updateBar();
    window.scrollTo(0, 0);
  }
  function validate() {
    var errs = [], id = cur.t.id, en = cur.t.en;
    if (!id.title.trim()) errs.push("Judul (Bahasa Indonesia) belum diisi.");
    if (!hasBody(id)) errs.push("Isi cerita masih kosong.");
    if (!cur.slug) cur.slug = slugify(id.title);
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(cur.slug)) errs.push("Slug hanya boleh huruf kecil, angka, dan tanda minus.");
    else if (allEntries().some(function (e) { return e.id !== cur.id && e.slug === cur.slug; })) errs.push("Slug “" + cur.slug + "” sudah dipakai cerita lain.");
    if ((hasBody(en) || (en.sub || "").trim()) && !en.title.trim()) errs.push("Versi English punya isi tetapi belum ada judul.");
    return errs;
  }
  function togglePublish() {
    if (cur.status === "tayang") {
      cur.status = "draf"; changed(); persist(true); updateBar();
      audit(session.username, "Tarik portofolio", cur.t.id.title + " (" + cur.slug + ")");
      showMsg("Cerita ditarik dari situs dan kembali menjadi draf.", true);
      return;
    }
    var errs = validate();
    if (errs.length) { showMsg(errs.join(" "), false); fillMeta(); return; }
    if (!cur.cover && !window.confirm("Belum ada gambar sampul. Tetap terbitkan?")) return;
    cur.status = "tayang"; if (!cur.publishedAt) cur.publishedAt = new Date().toISOString();
    cur.updated = new Date().toISOString();
    if (!persist(true)) { cur.status = "draf"; return; }
    updateBar(); fillMeta();
    audit(session.username, "Terbitkan portofolio", cur.t.id.title + " (" + cur.slug + ")");
    showMsg("Cerita tayang. Situs di browser ini langsung menampilkannya; untuk pengunjung lain, ekspor file dari halaman daftar lalu unggah ke hosting.", true);
  }
  function doPreview() {
    if (!persist(true)) return;
    var key = cur.slug || cur.id;
    var path = lang === "en" && cur.t.en.title ? "en/projects/stories/" : "proyek/kabar/";
    window.open(siteRoot() + path + "?id=" + encodeURIComponent(key) + "&preview=1", "_blank", "noopener");
  }
  function doDelete() {
    var name = cur.t.id.title || "(Tanpa judul)";
    var extra = seedList().some(function (e) { return e.id === cur.id; }) ? "\n\nCatatan: cerita ini juga ada di berkas situs; hanya salinan di browser ini yang terhapus." : "";
    if (!window.confirm("Hapus cerita “" + name + "”? Tindakan ini tidak bisa dibatalkan." + extra)) return;
    clearTimeout(timer); dirty = false;
    save(KEY, localList().filter(function (e) { return e.id !== cur.id; }));
    audit(session.username, "Hapus portofolio", name + " (" + cur.slug + ")");
    cur = null; renderList();
  }

  /* ---------- pemasangan ---------- */
  function init() {
    var app = $("#pf-app"), denied = $("#pf-denied");
    if (!app) return;
    if (!canEdit()) { denied.hidden = false; return; }
    app.hidden = false;

    $("#pf-new").addEventListener("click", function () { openEditor(newEntry()); });
    $("#pf-export").addEventListener("click", doExport);
    $("#pf-back").addEventListener("click", function () { flush(); cur = null; renderList(); });
    $("#pf-save").addEventListener("click", function () { if (persist(true)) showMsg("Draf tersimpan di browser ini.", true); });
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
      changed();
    });
    title.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); sub.focus(); } });
    sub.addEventListener("input", function () { autoH(sub); T().sub = sub.value.replace(/\n/g, " "); changed(); });
    sub.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); if (blocks()[0]) focusBlock(blocks()[0]); } });

    $all("[data-f]").forEach(function (f) {
      var k = f.getAttribute("data-f");
      f.addEventListener("input", function () {
        if (k === "summary") { T().summary = f.value; sumCount(); } else cur[k] = f.value;
        if (k === "slug") updateBar();
        changed();
      });
      if (k === "slug") f.addEventListener("change", function () { cur.slug = slugify(f.value); f.value = cur.slug; updateBar(); changed(); });
    });

    var plus = $("#pf-plus"), menu = $("#pf-menu");
    plus.addEventListener("click", function () { var o = menu.hidden; menu.hidden = !o; plus.setAttribute("aria-expanded", o ? "true" : "false"); });
    $all("[data-add]", menu).forEach(function (b) { b.addEventListener("click", function () { addBlock(b.getAttribute("data-add")); }); });

    initFormat();
    window.addEventListener("beforeunload", flush);
    document.addEventListener("visibilitychange", function () { if (document.hidden) flush(); });
    renderList();
  }
  document.addEventListener("DOMContentLoaded", init);
})();
