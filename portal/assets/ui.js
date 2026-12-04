/* =========================================================
   doing architecture — UI bersama portal
   - DAUI   : dialog bergaya (alert/confirm/prompt), toast, modal umum
              + pengganti window.alert/confirm/prompt bawaan browser untuk kode lama
   - DAUndo : riwayat urungkan/ulangi (Cmd/Ctrl+Z, Cmd+Shift+Z / Ctrl+Y) + tombol di bilah atas
   - DASign : tanda tangan per pengguna (pad gambar/unggah), E-Sign
   - Lonceng notifikasi di bilah atas (data: DAStore.notif)
   Dimuat setelah store.js, sebelum portal.js/forms.js.
   ========================================================= */
(function () {
  "use strict";
  var nativeAlert = window.alert.bind(window), nativeConfirm = window.confirm.bind(window), nativePrompt = window.prompt.bind(window);
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function $(q, r) { return (r || document).querySelector(q); }
  function ready(fn) { if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fn); else fn(); }
  var BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  var HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
  function p2(n) { return (n < 10 ? "0" : "") + n; }
  function stamp(d) { d = d ? new Date(d) : new Date(); return HARI[d.getDay()] + ", " + d.getDate() + " " + BULAN[d.getMonth()] + " " + d.getFullYear() + " · " + p2(d.getHours()) + ":" + p2(d.getMinutes()) + ":" + p2(d.getSeconds()); }

  /* ---------------- modal umum ---------------- */
  var stack = [];
  function modal(opts) {
    // opts: {title, body (html), buttons:[{label, value, primary, danger}], onOpen(box, close), dismiss (nilai saat Esc)}
    return new Promise(function (resolve) {
      var lastFocus = document.activeElement;
      var wrap = document.createElement("div");
      wrap.className = "ui-modal";
      wrap.innerHTML = '<div class="ui-modal__back"></div><div class="ui-modal__box' + (opts.wide ? " ui-modal__box--wide" : "") + '" role="dialog" aria-modal="true" aria-labelledby="ui-mt-' + stack.length + '">' +
        '<h2 class="ui-modal__title" id="ui-mt-' + stack.length + '">' + esc(opts.title || "Pemberitahuan") + "</h2>" +
        '<div class="ui-modal__body">' + (opts.body || "") + "</div>" +
        '<div class="ui-modal__btns">' + (opts.buttons || [{ label: "OK", value: true, primary: true }]).map(function (b, i) {
          return '<button type="button" class="btn' + (b.primary ? " btn--primary" : "") + (b.danger ? " btn--danger" : "") + '" data-ui-btn="' + i + '">' + esc(b.label) + "</button>";
        }).join("") + "</div></div>";
      document.body.appendChild(wrap);
      stack.push(wrap);
      var done = false;
      function close(v) {
        if (done) return; done = true;
        wrap.remove(); stack.splice(stack.indexOf(wrap), 1);
        document.removeEventListener("keydown", onKey, true);
        if (lastFocus && lastFocus.focus && document.contains(lastFocus)) try { lastFocus.focus(); } catch (e) {}
        resolve(v);
      }
      function onKey(e) {
        if (stack[stack.length - 1] !== wrap) return;
        if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(opts.dismiss); }
        else if (e.key === "Enter" && e.target.tagName !== "TEXTAREA" && e.target.tagName !== "BUTTON") {
          e.preventDefault(); e.stopPropagation();
          var pb = (opts.buttons || []).findIndex(function (b) { return b.primary; });
          if (pb >= 0) wrap.querySelector('[data-ui-btn="' + pb + '"]').click();
        } else if (e.key === "Tab") {   // jebak fokus di dalam dialog
          var f = Array.prototype.slice.call(wrap.querySelectorAll("button,input,textarea,select,a[href],canvas[tabindex]")).filter(function (x) { return !x.disabled; });
          if (!f.length) return;
          if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
          else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
        }
        e.stopPropagation();
      }
      document.addEventListener("keydown", onKey, true);
      wrap.addEventListener("click", function (e) {
        var b = e.target.closest("[data-ui-btn]");
        if (b) {
          var def = opts.buttons[+b.getAttribute("data-ui-btn")];
          var v = typeof def.value === "function" ? def.value(wrap) : def.value;
          if (v === undefined && typeof def.value === "function") return;   // validasi gagal → tetap terbuka
          close(v);
        } else if (e.target.classList.contains("ui-modal__back") && opts.dismiss !== "__keep") close(opts.dismiss);
      });
      if (opts.onOpen) opts.onOpen(wrap, close);
      var first = wrap.querySelector("[autofocus]") || wrap.querySelector(".btn--primary") || wrap.querySelector("button");
      if (first) first.focus();
    });
  }
  function textBody(msg) { return '<p class="ui-modal__msg">' + esc(msg).replace(/\n/g, "<br>") + "</p>"; }
  function uiAlert(msg, o) {
    o = o || {};
    if (o.flash) try { sessionStorage.setItem("da_flash", JSON.stringify({ msg: String(msg), title: o.title || "", t: Date.now() })); } catch (e) {}
    return modal({ title: o.title || "Pemberitahuan", body: textBody(msg), buttons: [{ label: o.okLabel || "OK", value: true, primary: true }], dismiss: true })
      .then(function (v) { try { sessionStorage.removeItem("da_flash"); } catch (e) {} return v; });
  }
  function uiConfirm(msg, o) {
    o = o || {};
    return modal({ title: o.title || "Konfirmasi", body: textBody(msg), dismiss: false,
      buttons: [{ label: o.cancelLabel || "Batal", value: false }, { label: o.okLabel || "Ya, lanjutkan", value: true, primary: !o.danger, danger: !!o.danger }] });
  }
  function uiPrompt(msg, o) {
    o = o || {};
    var multi = o.multiline;
    var body = '<label class="ui-modal__label" for="ui-prompt-in">' + esc(msg) + "</label>" +
      (multi ? '<textarea id="ui-prompt-in" rows="3" autofocus>' + esc(o.value || "") + "</textarea>" : '<input id="ui-prompt-in" autofocus value="' + esc(o.value || "") + '">') +
      (o.required ? '<p class="ui-modal__err" hidden>Wajib diisi.</p>' : "");
    return modal({ title: o.title || "Isian", body: body, dismiss: null,
      buttons: [{ label: "Batal", value: null }, { label: o.okLabel || "OK", primary: true, value: function (w) {
        var v = w.querySelector("#ui-prompt-in").value;
        if (o.required && !v.trim()) { w.querySelector(".ui-modal__err").hidden = false; w.querySelector("#ui-prompt-in").focus(); return undefined; }
        return v;
      } }] });
  }

  /* ---------------- toast ---------------- */
  function toast(msg, kind, o) {
    o = o || {};
    var host = $("#ui-toasts");
    if (!host) { host = document.createElement("div"); host.id = "ui-toasts"; host.className = "ui-toasts"; host.setAttribute("role", "status"); host.setAttribute("aria-live", "polite"); document.body.appendChild(host); }
    var t = document.createElement("div");
    t.className = "ui-toast ui-toast--" + (kind || "info");
    t.innerHTML = '<span class="ui-toast__msg">' + esc(msg) + "</span>" + (o.action ? '<button type="button" class="ui-toast__act">' + esc(o.action.label) + "</button>" : "") + '<button type="button" class="ui-toast__x" aria-label="Tutup">×</button>';
    host.appendChild(t);
    var timer = setTimeout(rm, o.ms || 4500);
    function rm() { clearTimeout(timer); t.classList.add("is-out"); setTimeout(function () { t.remove(); }, 200); }
    t.querySelector(".ui-toast__x").addEventListener("click", rm);
    if (o.action) t.querySelector(".ui-toast__act").addEventListener("click", function () { rm(); o.action.run(); });
    if (o.href) { t.classList.add("is-link"); t.querySelector(".ui-toast__msg").addEventListener("click", function () { location.href = o.href; }); }
    return rm;
  }

  /* ---------------- pengganti alert/confirm/prompt bawaan ----------------
     Kode lama memanggil confirm()/prompt() secara sinkron di dalam handler event. Pengganti ini
     menampilkan dialog bergaya, mengembalikan "batal" dulu, lalu bila pengguna menjawab, event yang
     sama dijalankan ulang dan pemanggilan berikutnya langsung mendapat jawaban itu. */
  var answers = {}, lastEvt = null;
  ["click", "submit", "change", "keydown"].forEach(function (t) {
    document.addEventListener(t, function (e) { if (e.isTrusted) { lastEvt = { e: e, at: Date.now() }; if (t !== "keydown" || e.key === "Enter") answers = {}; } }, true);
  });
  function replayable() {
    var e = window.event;
    if (!e || !e.isTrusted) e = lastEvt && Date.now() - lastEvt.at < 1500 ? lastEvt.e : null;
    if (!e || !e.target || !e.target.isConnected) return null;
    if (["click", "submit", "change"].indexOf(e.type) < 0 && !(e.type === "keydown" && e.key === "Enter")) return null;
    return e;
  }
  function replay(e) {
    var t = e.target;
    if (!t.isConnected) return;
    if (e.type === "submit") { var f = t.closest("form") || t; if (f.requestSubmit) f.requestSubmit(); else f.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); }
    else if (e.type === "click") t.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window }));
    else if (e.type === "change") t.dispatchEvent(new Event("change", { bubbles: true }));
    else t.dispatchEvent(new KeyboardEvent("keydown", { key: e.key, bubbles: true, cancelable: true }));
  }
  function shim(kind) {
    return function (msg, def) {
      var key = kind + ":" + msg;
      if (Object.prototype.hasOwnProperty.call(answers, key)) { var v = answers[key]; delete answers[key]; return v; }
      if (kind === "alert") { uiAlert(msg, { flash: true }); return undefined; }
      var e = replayable();
      if (!e) return kind === "confirm" ? nativeConfirm(msg) : nativePrompt(msg, def);
      var p = kind === "confirm" ? uiConfirm(msg, { danger: /hapus|tidak bisa dibatalkan|reset/i.test(msg) }) : uiPrompt(msg, { value: def || "", required: /wajib/i.test(msg) });
      p.then(function (v) {
        if (kind === "confirm" ? v === true : v !== null) { answers[key] = v; replay(e); setTimeout(function () { delete answers[key]; }, 50); }
      });
      return kind === "confirm" ? false : null;
    };
  }
  window.alert = shim("alert"); window.confirm = shim("confirm"); window.prompt = shim("prompt");
  ready(function () {   // pesan alert yang terputus pindah halaman → tampilkan lagi
    try {
      var f = JSON.parse(sessionStorage.getItem("da_flash") || "null");
      if (f && Date.now() - f.t < 15000) { sessionStorage.removeItem("da_flash"); setTimeout(function () { uiAlert(f.msg, { title: f.title || undefined }); }, 100); }
      else sessionStorage.removeItem("da_flash");
    } catch (e) {}
  });

  /* ---------------- urungkan / ulangi ---------------- */
  var U = { list: [], pos: 0, max: 60, listeners: [] };
  var DAUndo = {
    // entry: {label, undo(), redo()}
    push: function (entry) {
      if (U.busy) return;
      U.list.length = U.pos; U.list.push(entry);
      if (U.list.length > U.max) U.list.shift();
      U.pos = U.list.length; notifyU();
    },
    undo: function () {
      if (!U.pos) { toast("Tidak ada yang bisa diurungkan.", "info", { ms: 1800 }); return false; }
      var e = U.list[--U.pos]; U.busy = true;
      try { e.undo(); } catch (err) { console.error(err); } finally { U.busy = false; }
      notifyU(); toast("Diurungkan: " + e.label, "info", { ms: 2600, action: { label: "Ulangi", run: DAUndo.redo } });
      return true;
    },
    redo: function () {
      if (U.pos >= U.list.length) { toast("Tidak ada yang bisa diulangi.", "info", { ms: 1800 }); return false; }
      var e = U.list[U.pos++]; U.busy = true;
      try { e.redo(); } catch (err) { console.error(err); } finally { U.busy = false; }
      notifyU(); toast("Diulangi: " + e.label, "info", { ms: 2200 });
      return true;
    },
    canUndo: function () { return U.pos > 0; },
    canRedo: function () { return U.pos < U.list.length; },
    peek: function () { return U.list[U.pos - 1]; },
    busy: function () { return !!U.busy; },
    clear: function () { U.list = []; U.pos = 0; notifyU(); },
    onChange: function (fn) { U.listeners.push(fn); }
  };
  function notifyU() {
    var u = $("#ui-undo"), r = $("#ui-redo");
    if (u) { u.disabled = !U.pos; u.title = U.pos ? "Urungkan: " + U.list[U.pos - 1].label + " (⌘/Ctrl+Z)" : "Tidak ada yang bisa diurungkan"; }
    if (r) { r.disabled = U.pos >= U.list.length; r.title = U.pos < U.list.length ? "Ulangi: " + U.list[U.pos].label + " (⌘/Ctrl+Shift+Z)" : "Tidak ada yang bisa diulangi"; }
    U.listeners.forEach(function (fn) { try { fn(); } catch (e) {} });
  }
  document.addEventListener("keydown", function (e) {
    if (!(e.metaKey || e.ctrlKey) || e.altKey || stack.length) return;
    var k = e.key.toLowerCase();
    var isUndo = k === "z" && !e.shiftKey, isRedo = (k === "z" && e.shiftKey) || (k === "y" && e.ctrlKey && !e.metaKey);
    if (!isUndo && !isRedo) return;
    // di kotak teks yang sedang diketik dan belum masuk riwayat portal → biarkan urungkan bawaan browser
    var a = document.activeElement;
    if (a && (a.tagName === "TEXTAREA" || (a.tagName === "INPUT" && /^(text|search|email|password|url|tel|)$/.test(a.type))) && !a.hasAttribute("data-path") && !a.closest("[data-undo-field]")) return;
    e.preventDefault();
    if (isUndo) DAUndo.undo(); else DAUndo.redo();
  });

  /* ---------------- tanda tangan ---------------- */
  function S() { return window.DAStore; }
  function signs() { return (S() && S().load("da_sign", {})) || {}; }
  function saveSigns(v) { return S() && S().save("da_sign", v); }
  function userOf(username) { return ((S() && S().load("da_users", [])) || []).filter(function (u) { return u.username === username; })[0]; }
  function placeholderSig(name) {   // tanda tangan contoh untuk akun bawaan (bukan tanda tangan asli)
    name = String(name || "?").trim();
    var h = 0; for (var i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) | 0;
    var r = function () { h = (h * 1103515245 + 12345) | 0; return ((h >>> 8) % 1000) / 1000; };
    var w = 300, y = 70, d = "M 20 " + y;
    for (var x = 40; x <= 260; x += 22) d += " Q " + (x - 11) + " " + (y - 30 + r() * 60) + " " + x + " " + (y - 10 + r() * 20);
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' 110"><path d="' + d + '" fill="none" stroke="#111" stroke-width="2.4" stroke-linecap="round"/>' +
      '<text x="150" y="102" text-anchor="middle" font-family="Georgia,serif" font-style="italic" font-size="15" fill="#111">' + esc(name) + "</text></svg>";
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }
  var DASign = {
    has: function (u) { var r = signs()[u]; return !!(r && r.cur && r.v && r.v[r.cur]); },
    img: function (u, ver) {
      var r = signs()[u]; if (!r || !r.v) return null;
      return r.v[ver || r.cur] || r.v[r.cur] || null;
    },
    current: function (u) { var r = signs()[u]; return r ? r.cur : null; },
    isPlaceholder: function (u) { var r = signs()[u]; return !!(r && r.placeholder); },
    set: function (u, dataUrl) {
      var all = signs(), r = all[u] || { v: {} };
      var ver = "s" + Date.now().toString(36);
      r.v[ver] = dataUrl; r.cur = ver; r.placeholder = false; r.at = new Date().toISOString();
      // simpan maksimal 5 versi terakhir (dokumen lama tetap menunjuk versinya)
      var keys = Object.keys(r.v); if (keys.length > 5) keys.slice(0, keys.length - 5).forEach(function (k) { if (k !== r.cur) delete r.v[k]; });
      all[u] = r;
      if (!saveSigns(all)) throw new Error("Penyimpanan browser penuh; tanda tangan gagal disimpan.");
      if (S()) S().audit("Perbarui tanda tangan", u);
      return ver;
    },
    seed: function () {   // akun tanpa tanda tangan → contoh tanda tangan (ditandai placeholder)
      var all = signs(), changed = false;
      ((S() && S().load("da_users", [])) || []).forEach(function (u) {
        if (!all[u.username]) { all[u.username] = { v: { s0: placeholderSig(u.name || u.username) }, cur: "s0", placeholder: true }; changed = true; }
      });
      if (changed) saveSigns(all);
    },
    placeholder: placeholderSig,
    /* pad tanda tangan → Promise<dataUrl|null> */
    pad: function (o) {
      o = o || {};
      var body = '<p class="muted small">' + esc(o.intro || "Gambar tanda tangan dengan mouse, jari, atau stylus. Bisa juga unggah gambar tanda tangan (PNG/JPG, latar putih).") + "</p>" +
        '<div class="sig-pad"><canvas width="600" height="220" tabindex="0" aria-label="Area gambar tanda tangan"></canvas><span class="sig-pad__line" aria-hidden="true"></span></div>' +
        '<div class="sig-pad__tools"><button type="button" class="btn btn--sm" data-sig="clear">Bersihkan</button><button type="button" class="btn btn--sm" data-sig="undo">Hapus goresan terakhir</button>' +
        '<label class="btn btn--sm">Unggah gambar<input type="file" accept="image/*" hidden data-sig="file"></label></div><p class="ui-modal__err" hidden>Tanda tangan masih kosong.</p>';
      var strokes = [], upImg = null;
      return modal({ title: o.title || "Tanda tangan", body: body, wide: true, dismiss: null,
        buttons: [{ label: "Batal", value: null }, { label: o.okLabel || "Simpan tanda tangan", primary: true, value: function (w) {
          if (!strokes.length && !upImg) { w.querySelector(".ui-modal__err").hidden = false; return undefined; }
          if (upImg) return upImg;
          var minX = 1e9, minY = 1e9, maxX = 0, maxY = 0;
          strokes.forEach(function (s) { s.forEach(function (p) { minX = Math.min(minX, p[0]); minY = Math.min(minY, p[1]); maxX = Math.max(maxX, p[0]); maxY = Math.max(maxY, p[1]); }); });
          var pad = 8; minX -= pad; minY -= pad; maxX += pad; maxY += pad;
          var path = strokes.map(function (s) { return "M" + s.map(function (p) { return (p[0] - minX).toFixed(1) + " " + (p[1] - minY).toFixed(1); }).join(" L"); }).join(" ");
          var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + Math.round(maxX - minX) + " " + Math.round(maxY - minY) + '"><path d="' + path + '" fill="none" stroke="#111" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
          return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
        } }],
        onOpen: function (w) {
          var cv = w.querySelector("canvas"), cx = cv.getContext("2d"), cur = null;
          function redraw() {
            cx.clearRect(0, 0, cv.width, cv.height);
            if (upImg) { var im = new Image(); im.onload = function () { var s = Math.min(cv.width / im.width, cv.height / im.height); cx.drawImage(im, (cv.width - im.width * s) / 2, (cv.height - im.height * s) / 2, im.width * s, im.height * s); }; im.src = upImg; return; }
            cx.lineWidth = 2.6; cx.lineCap = "round"; cx.lineJoin = "round"; cx.strokeStyle = "#111";
            strokes.forEach(function (s) { cx.beginPath(); s.forEach(function (p, i) { if (i) cx.lineTo(p[0], p[1]); else cx.moveTo(p[0], p[1]); }); if (s.length === 1) cx.lineTo(s[0][0] + .1, s[0][1]); cx.stroke(); });
          }
          function pt(e) { var r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; }
          cv.addEventListener("pointerdown", function (e) { e.preventDefault(); cv.setPointerCapture(e.pointerId); upImg = null; cur = [pt(e)]; strokes.push(cur); redraw(); w.querySelector(".ui-modal__err").hidden = true; });
          cv.addEventListener("pointermove", function (e) { if (!cur) return; cur.push(pt(e)); redraw(); });
          ["pointerup", "pointercancel"].forEach(function (t) { cv.addEventListener(t, function () { cur = null; }); });
          w.addEventListener("click", function (e) {
            var b = e.target.closest("[data-sig]"); if (!b) return;
            if (b.getAttribute("data-sig") === "clear") { strokes = []; upImg = null; redraw(); }
            if (b.getAttribute("data-sig") === "undo") { strokes.pop(); redraw(); }
          });
          w.querySelector('[data-sig="file"]').addEventListener("change", function (e) {
            var f = e.target.files[0]; if (!f) return;
            var go = window.DAImage ? DAImage.compress(f, { preset: "logo" }).then(function (r) { return r.blob; }) : Promise.resolve(f);
            go.then(function (blob) { var fr = new FileReader(); fr.onload = function () { upImg = fr.result; strokes = []; redraw(); w.querySelector(".ui-modal__err").hidden = true; }; fr.readAsDataURL(blob); })
              .catch(function (err) { toast(err.message, "bad"); });
          });
        } });
    },
    /* E-Sign: tampilkan tanda tangan + tanggal/jam berjalan → Promise<{note}|null> */
    esign: function (o) {
      var s = S().session(), u = s.username;
      var need = !DASign.has(u);
      var first = need ? DASign.pad({ title: "Buat tanda tangan dulu", intro: "Anda belum punya tanda tangan. Gambar tanda tangan untuk dipakai di dokumen (E-Sign)." })
        .then(function (img) { if (!img) return false; DASign.set(u, img); return true; }) : Promise.resolve(true);
      return first.then(function (ok) {
        if (!ok) return null;
        var ph = DASign.isPlaceholder(u);
        var body = '<p class="ui-modal__msg">' + esc(o.text || "") + "</p>" +
          '<div class="esign"><div class="esign__img"><img src="' + esc(DASign.img(u)) + '" alt="Tanda tangan ' + esc(s.name) + '"></div>' +
          '<div class="esign__meta"><strong>' + esc(s.name) + "</strong><span>" + esc(s.tier + (s.division ? " · " + s.division : "")) + '</span><span class="esign__clock" data-esign-clock>' + esc(stamp()) + "</span></div></div>" +
          (ph ? '<p class="muted small">Ini tanda tangan contoh bawaan. <button type="button" class="btn btn--sm" data-esign-redo>Ganti dengan tanda tangan saya</button></p>' : '<p class="muted small"><button type="button" class="btn btn--sm" data-esign-redo>Ganti tanda tangan</button></p>') +
          (o.note ? '<label class="ui-modal__label" for="esign-note">' + esc(o.noteLabel || "Catatan (opsional)") + '</label><textarea id="esign-note" rows="2"></textarea>' : "") +
          '<p class="muted small">Tanda tangan, nama, tanggal, dan jam (sampai detik) dicatat di dokumen dan PDF.</p>';
        var tick;
        return modal({ title: o.title || "Tanda tangan elektronik", body: body, dismiss: null,
          buttons: [{ label: "Batal", value: null }, { label: o.okLabel || "Tanda tangani", primary: true, value: function (w) { var n = w.querySelector("#esign-note"); return { note: n ? n.value.trim() : "" }; } }],
          onOpen: function (w, close) {
            tick = setInterval(function () { var c = w.querySelector("[data-esign-clock]"); if (c) c.textContent = stamp(); else clearInterval(tick); }, 1000);
            w.querySelector("[data-esign-redo]").addEventListener("click", function () {
              DASign.pad({}).then(function (img) { if (!img) return; DASign.set(u, img); w.querySelector(".esign__img img").src = img; var p = w.querySelector("[data-esign-redo]").parentNode; p.innerHTML = '<span class="muted small">Tanda tangan diperbarui.</span>'; });
            });
          } }).then(function (v) { clearInterval(tick); return v; });
      });
    },
    stamp: stamp
  };

  /* profil & tanda tangan (klik nama pengguna di bilah atas) */
  function profile() {
    var s = S().session(), u = s.username;
    DASign.seed();
    var body = '<dl class="ui-dl"><dt>Nama</dt><dd>' + esc(s.name) + "</dd><dt>Pengguna</dt><dd>" + esc(u) + "</dd><dt>Peran</dt><dd>" + esc(s.tier + (s.division ? " · " + s.division : "")) + "</dd></dl>" +
      '<h3 class="ui-modal__h3">Tanda tangan</h3><div class="esign__img esign__img--lg">' + (DASign.has(u) ? '<img src="' + esc(DASign.img(u)) + '" alt="Tanda tangan saat ini">' : '<span class="muted">Belum ada</span>') + "</div>" +
      (DASign.isPlaceholder(u) ? '<p class="muted small">Ini tanda tangan contoh bawaan. Ganti dengan tanda tangan Anda sebelum menandatangani dokumen sungguhan.</p>' : "");
    modal({ title: "Profil & tanda tangan", body: body, dismiss: false,
      buttons: [
        { label: "Tutup", value: false },
        { label: "Ganti kata sandi", value: "pw" },
        { label: DASign.has(u) && !DASign.isPlaceholder(u) ? "Ganti tanda tangan" : "Buat tanda tangan", value: "sig", primary: true }
      ] })
      .then(function (v) {
        if (v === "pw" && window.DAPortal && DAPortal.openChangePassword) { DAPortal.openChangePassword(); return; }
        if (v === "sig") return DASign.pad({}).then(function (img) { if (img) { DASign.set(u, img); toast("Tanda tangan tersimpan.", "ok"); profile(); } });
      });
  }

  /* ---------------- notifikasi (lonceng) ---------------- */
  var seenKey = "da_notif_seen";
  function notifList() { return S() && S().notif ? S().notif.mine() : []; }
  function ago(iso) {
    var s = (Date.now() - new Date(iso).getTime()) / 1000;
    if (s < 60) return "baru saja"; if (s < 3600) return Math.floor(s / 60) + " mnt lalu"; if (s < 86400) return Math.floor(s / 3600) + " jam lalu";
    var d = new Date(iso); return d.getDate() + " " + BULAN[d.getMonth()] + " " + p2(d.getHours()) + ":" + p2(d.getMinutes());
  }
  function renderBell() {
    var b = $("#ui-bell"); if (!b) return;
    var list = notifList(), unread = list.filter(function (n) { return !n.read; }).length;
    var badge = b.querySelector(".ui-bell__n");
    badge.textContent = unread > 99 ? "99+" : unread; badge.hidden = !unread;
    b.setAttribute("aria-label", "Notifikasi" + (unread ? ", " + unread + " belum dibaca" : ""));
    var panel = $("#ui-notif");
    if (panel && !panel.hidden) fillPanel(panel, list);
  }
  function fillPanel(panel, list) {
    var base = S().base();
    panel.innerHTML = '<div class="ui-notif__head"><strong>Notifikasi</strong><span class="btn-row">' + (list.some(function (n) { return !n.read; }) ? '<button type="button" class="btn btn--sm" data-notif="all">Tandai semua dibaca</button>' : "") + '<button type="button" class="btn btn--sm" data-notif="profile">Profil & tanda tangan</button></span></div>' +
      (list.length ? '<ul class="ui-notif__list">' + list.slice(0, 40).map(function (n) {
        return '<li class="' + (n.read ? "" : "is-unread") + '"><a href="' + esc(n.href ? base + n.href : "#") + '" data-notif-id="' + esc(n.id) + '"><span class="ui-notif__text">' + esc(n.text) + '</span><span class="ui-notif__meta">' + esc((n.fromName || n.from || "") + " · " + ago(n.time) + (n.project && n.project !== "_global" ? " · " + n.project : "")) + "</span></a></li>";
      }).join("") + "</ul>" : '<p class="ui-notif__empty">Belum ada notifikasi.</p>');
  }
  function mountBar() {
    var bar = $(".topbar"); if (!bar || $("#ui-bell") || !S()) return;
    var box = document.createElement("div");
    box.className = "ui-tools";
    box.innerHTML = '<button type="button" class="ui-tbtn" id="ui-undo" disabled aria-label="Urungkan"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7H4V2M4.5 7A8 8 0 1 1 4 13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>' +
      '<button type="button" class="ui-tbtn" id="ui-redo" disabled aria-label="Ulangi"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 7h5V2M19.5 7A8 8 0 1 0 20 13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>' +
      '<span class="ui-bellwrap"><button type="button" class="ui-tbtn ui-bell" id="ui-bell" aria-haspopup="true" aria-expanded="false" aria-controls="ui-notif"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg><span class="ui-bell__n" hidden>0</span></button>' +
      '<div class="ui-notif" id="ui-notif" hidden></div></span>';
    var user = bar.querySelector(".topbar__user");
    bar.insertBefore(box, user || bar.querySelector(".btn-logout"));
    $("#ui-undo").addEventListener("click", DAUndo.undo);
    $("#ui-redo").addEventListener("click", DAUndo.redo);
    var bell = $("#ui-bell"), panel = $("#ui-notif");
    function closePanel() { panel.hidden = true; bell.setAttribute("aria-expanded", "false"); }
    bell.addEventListener("click", function (e) {
      e.stopPropagation();
      if (panel.hidden) { fillPanel(panel, notifList()); panel.hidden = false; bell.setAttribute("aria-expanded", "true"); } else closePanel();
    });
    panel.addEventListener("click", function (e) {
      e.stopPropagation();
      if (e.target.closest('[data-notif="all"]')) { S().notif.readAll(); renderBell(); return; }
      if (e.target.closest('[data-notif="profile"]')) { closePanel(); profile(); return; }
      var a = e.target.closest("[data-notif-id]");
      if (a) { S().notif.read(a.getAttribute("data-notif-id")); if (a.getAttribute("href") === "#") { e.preventDefault(); renderBell(); } }
    });
    document.addEventListener("click", function () { if (!panel.hidden) closePanel(); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !panel.hidden) { closePanel(); bell.focus(); } });
    // nama pengguna → profil & tanda tangan
    if (user) {
      user.setAttribute("role", "button"); user.setAttribute("tabindex", "0"); user.classList.add("is-btn");
      user.title = "Profil & tanda tangan";
      user.addEventListener("click", profile);
      user.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); profile(); } });
    }
    notifyU(); renderBell();
    // notifikasi baru sejak kunjungan terakhir → toast
    try {
      var seen = sessionStorage.getItem(seenKey) || "";
      var fresh = notifList().filter(function (n) { return !n.read && n.time > seen; });
      if (fresh.length) toast(fresh.length === 1 ? fresh[0].text : fresh.length + " notifikasi baru", "info", { href: fresh.length === 1 && fresh[0].href ? S().base() + fresh[0].href : null, ms: 6000 });
      sessionStorage.setItem(seenKey, new Date().toISOString());
    } catch (e) {}
    window.addEventListener("storage", function (e) { if (e.key === "da_notif") { var before = notifList().filter(function (n) { return !n.read; }).length; renderBell(); } });
    if (S().on) S().on("notif", renderBell);
  }
  ready(function () {
    if (!S() || !$(".topbar")) return;
    if (!S().load("da_session", null) && !document.body.hasAttribute("data-deck")) return;
    DASign.seed();
    mountBar();
  });

  /* pratinjau A4 (.fx-paper): diperkecil agar satu halaman utuh muat di layar sempit (seperti penampil PDF) */
  var fitQueued = false;
  function fitPapers() {
    fitQueued = false;
    Array.prototype.forEach.call(document.querySelectorAll(".fx-paper"), function (w) {
      var r = w.querySelector(":scope > .report"); if (!r) return;
      r.style.zoom = "";
      var cs = getComputedStyle(w), avail = w.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      var z = Math.min(1, avail / r.offsetWidth);
      if (z < 0.999) r.style.zoom = z.toFixed(3);
    });
  }
  function queueFit() { if (!fitQueued) { fitQueued = true; requestAnimationFrame(fitPapers); } }
  window.addEventListener("resize", queueFit);
  ready(function () { if (window.MutationObserver) new MutationObserver(function (m) { if (m.some(function (x) { return x.addedNodes.length; })) queueFit(); }).observe(document.body, { childList: true, subtree: true }); queueFit(); });

  window.DAUI = { alert: uiAlert, confirm: uiConfirm, prompt: uiPrompt, toast: toast, modal: modal, esc: esc, stamp: stamp, profile: profile,
    native: { alert: nativeAlert, confirm: nativeConfirm, prompt: nativePrompt } };
  window.DAUndo = DAUndo;
  window.DASign = DASign;
})();
