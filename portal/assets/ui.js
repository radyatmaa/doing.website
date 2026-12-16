/* =========================================================
   do/ing architecture — UI bersama portal
   - DAUI   : dialog bergaya (alert/confirm/prompt), toast, modal umum
   - DAUndo : riwayat urungkan/ulangi (Cmd/Ctrl+Z, Cmd+Shift+Z / Ctrl+Y) + tombol di bilah atas
   - DASign : tanda tangan per pengguna (pad gambar/unggah PNG), E-Sign
   - Bilah atas persisten: status sinkronisasi, lonceng notifikasi, menu avatar akun
   Dimuat setelah store.js, sebelum portal.js/forms.js.
   ========================================================= */
(function () {
  "use strict";
  var nativeAlert = window.alert.bind(window), nativeConfirm = window.confirm.bind(window), nativePrompt = window.prompt.bind(window);
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function $(q, r) { return (r || document).querySelector(q); }
  function ready(fn) { if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fn); else fn(); }
  function S() { return window.DAStore; }
  function sameUser(a, b) { return !!a && !!b && String(a).trim().toLowerCase() === String(b).trim().toLowerCase(); }
  var BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  var HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
  function p2(n) { return (n < 10 ? "0" : "") + n; }
  function stamp(d) { d = d ? new Date(d) : new Date(); return HARI[d.getDay()] + ", " + d.getDate() + " " + BULAN[d.getMonth()] + " " + d.getFullYear() + " · " + p2(d.getHours()) + ":" + p2(d.getMinutes()) + ":" + p2(d.getSeconds()); }

  function safeHref(href) {
    if (!href) return "#";
    var s = String(href).trim();
    if (!s || s === "#") return "#";
    if (/^\s*(javascript|data|vbscript):/i.test(s)) return "#";
    if (/^\/\//.test(s)) return "#";
    if (/^https?:\/\//i.test(s)) return s;
    var b = (S() && S().base) ? S().base() : "./";
    if (/^[./]/.test(s)) return s;
    return b + s;
  }
  function safeImgSrc(src) {
    if (!src || typeof src !== "string") return "";
    var s = src.trim();
    if (/^\s*(javascript|vbscript|data:text|data:image\/svg)/i.test(s)) return "";
    if (/\.svg(\?|#|$)/i.test(s)) return "";
    if (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i.test(s)) return s;
    if (/^https?:\/\/[^\s"'<>]+$/i.test(s)) return s;
    return "";
  }

  /* ---------------- modal umum ---------------- */
  var stack = [];
  var prevBodyOverflow = "";
  function getFocusable(wrap) {
    var sel = 'button:not([disabled]), input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), a[href], canvas[tabindex], [tabindex]:not([tabindex="-1"])';
    return Array.prototype.slice.call(wrap.querySelectorAll(sel)).filter(function (el) {
      if (el.disabled || el.hidden || el.getAttribute("type") === "hidden") return false;
      if (el.closest("[hidden]")) return false;
      var cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden") return false;
      if (el.offsetParent === null && cs.position !== "fixed") return false;
      return el.offsetWidth > 0 || el.offsetHeight > 0 || el.getClientRects().length > 0;
    });
  }
  function lockScroll() {
    if (stack.length === 1) {
      prevBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      document.body.classList.add("ui-modal-open");
    }
  }
  function unlockScroll() {
    if (stack.length === 0) {
      document.body.style.overflow = prevBodyOverflow || "";
      document.body.classList.remove("ui-modal-open");
    }
  }

  function modal(opts) {
    opts = opts || {};
    var buttons = Array.isArray(opts.buttons) ? opts.buttons : [{ label: "OK", value: true, primary: true }];
    opts.buttons = buttons;
    return new Promise(function (resolve) {
      var lastFocus = document.activeElement;
      var wrap = document.createElement("div");
      wrap.className = "ui-modal";
      var titleId = "ui-mt-" + stack.length + "-" + Date.now().toString(36);
      wrap.innerHTML = '<div class="ui-modal__back"></div><div class="ui-modal__box' + (opts.xl ? " ui-modal__box--xl" : opts.wide ? " ui-modal__box--wide" : "") + '" role="dialog" aria-modal="true" aria-labelledby="' + titleId + '">' +
        '<h2 class="ui-modal__title" id="' + titleId + '">' + esc(opts.title || "Pemberitahuan") + "</h2>" +
        '<div class="ui-modal__body">' + (opts.body || "") + "</div>" +
        '<div class="ui-modal__btns">' + buttons.map(function (b, i) {
          return '<button type="button" class="btn' + (b.primary ? " btn--primary" : "") + (b.danger ? " btn--danger" : "") + '" data-ui-btn="' + i + '">' + esc(b.label) + "</button>";
        }).join("") + "</div></div>";
      document.body.appendChild(wrap);
      stack.push(wrap);
      lockScroll();
      var done = false, busy = false;
      function close(v) {
        if (done) return; done = true;
        wrap.remove();
        var idx = stack.indexOf(wrap);
        if (idx >= 0) stack.splice(idx, 1);
        unlockScroll();
        document.removeEventListener("keydown", onKey, true);
        if (lastFocus && lastFocus.focus && document.contains(lastFocus)) {
          try { lastFocus.focus(); } catch (e) {}
        }
        resolve(v);
      }
      function setBusy(state) {
        busy = state;
        Array.prototype.forEach.call(wrap.querySelectorAll(".ui-modal__btns button"), function (btn) {
          btn.disabled = state;
        });
      }
      function handleBtn(b) {
        if (busy) return;
        var def = buttons[+b.getAttribute("data-ui-btn")];
        if (!def) return;
        var v = typeof def.value === "function" ? def.value(wrap, b) : def.value;
        if (v && typeof v.then === "function") {
          setBusy(true);
          v.then(function (resolved) {
            setBusy(false);
            if (resolved === undefined) return;
            close(resolved);
          }, function () {
            setBusy(false);
          });
          return;
        }
        if (v === undefined && typeof def.value === "function") return;
        close(v);
      }
      function onKey(e) {
        if (stack[stack.length - 1] !== wrap) return;
        if (e.key === "Escape") {
          if (busy || opts.dismiss === "__keep") return;
          e.preventDefault(); e.stopPropagation(); close(opts.dismiss);
        } else if (e.key === "Enter" && e.target.tagName !== "TEXTAREA" && e.target.tagName !== "BUTTON") {
          e.preventDefault(); e.stopPropagation();
          var pb = buttons.findIndex(function (b) { return b.primary; });
          if (pb >= 0) {
            var pBtn = wrap.querySelector('[data-ui-btn="' + pb + '"]');
            if (pBtn) handleBtn(pBtn);
          }
        } else if (e.key === "Tab") {
          var f = getFocusable(wrap);
          if (!f.length) return;
          var curIdx = f.indexOf(document.activeElement);
          if (e.shiftKey) {
            if (curIdx <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
          } else {
            if (curIdx < 0 || curIdx === f.length - 1) { e.preventDefault(); f[0].focus(); }
          }
        }
        e.stopPropagation();
      }
      document.addEventListener("keydown", onKey, true);
      wrap.addEventListener("click", function (e) {
        var b = e.target.closest("[data-ui-btn]");
        if (b) { handleBtn(b); }
        else if (!busy && e.target.classList.contains("ui-modal__back") && opts.dismiss !== "__keep") close(opts.dismiss);
      });
      if (opts.onOpen) opts.onOpen(wrap, close);
      var focusable = getFocusable(wrap);
      var first = wrap.querySelector("[autofocus]") || wrap.querySelector(".btn--primary") || focusable[0] || wrap.querySelector("button");
      if (first && first.focus) first.focus();
    });
  }
  function textBody(msg) { return '<p class="ui-modal__msg">' + esc(msg).replace(/\n/g, "<br>") + "</p>"; }
  function uiAlert(msg, o) {
    o = o || {};
    return modal({ title: o.title || "Pemberitahuan", body: textBody(msg), buttons: [{ label: o.okLabel || "Mengerti", value: true, primary: true }], dismiss: true });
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
      buttons: [{ label: "Batal", value: null }, { label: o.okLabel || "Simpan", primary: true, value: function (w) {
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
    var safeTarget = o.href ? safeHref(o.href) : "";
    var msgHtml = (safeTarget && safeTarget !== "#")
      ? '<a class="ui-toast__msg" href="' + esc(safeTarget) + '">' + esc(msg) + "</a>"
      : '<span class="ui-toast__msg">' + esc(msg) + "</span>";
    t.innerHTML = msgHtml + (o.action ? '<button type="button" class="ui-toast__act">' + esc(o.action.label) + "</button>" : "") + '<button type="button" class="ui-toast__x" aria-label="Tutup">×</button>';
    host.appendChild(t);
    var timer = setTimeout(rm, o.ms || 4500);
    function rm() { clearTimeout(timer); t.classList.add("is-out"); setTimeout(function () { t.remove(); }, 200); }
    t.querySelector(".ui-toast__x").addEventListener("click", rm);
    if (o.action) t.querySelector(".ui-toast__act").addEventListener("click", function () { rm(); o.action.run(); });
    if (safeTarget && safeTarget !== "#") t.classList.add("is-link");
    return rm;
  }

  /* ---------------- urungkan / ulangi ---------------- */
  var U = { list: [], pos: 0, max: 60, listeners: [] };
  var DAUndo = {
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
    var a = document.activeElement;
    if (a && (a.tagName === "TEXTAREA" || (a.tagName === "INPUT" && /^(text|search|email|password|url|tel|)$/.test(a.type))) && !a.hasAttribute("data-path") && !a.closest("[data-undo-field]")) return;
    e.preventDefault();
    if (isUndo) DAUndo.undo(); else DAUndo.redo();
  });

  /* ---------------- tanda tangan (PNG raster aman + case-insensitive) ---------------- */
  function signs() { return (S() && S().sign && S().sign.getAll) ? S().sign.getAll() : ((S() && S().load("da_sign", {})) || {}); }
  function findSignRec(u) {
    if (!u) return null;
    if (S() && S().sign && S().sign.get) return S().sign.get(u);
    var all = signs();
    if (all[u]) return all[u];
    var low = String(u).trim().toLowerCase();
    var ks = Object.keys(all);
    for (var i = 0; i < ks.length; i++) if (ks[i].toLowerCase() === low) return all[ks[i]];
    return null;
  }
  function saveSigns(v) { return S() && S().save("da_sign", v); }

  function placeholderSig(name) {   // tanda tangan contoh PNG (bukan SVG)
    name = String(name || "?").trim();
    var h = 0; for (var i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) | 0;
    var r = function () { h = (h * 1103515245 + 12345) | 0; return ((h >>> 8) % 1000) / 1000; };
    var w = 300, ht = 110, y = 58;
    var cv = document.createElement("canvas");
    cv.width = w; cv.height = ht;
    var cx = cv.getContext("2d");
    if (!cx) return "";
    cx.strokeStyle = "#111";
    cx.lineWidth = 2.4;
    cx.lineCap = "round";
    cx.lineJoin = "round";
    cx.beginPath();
    cx.moveTo(20, y);
    for (var x = 40; x <= 260; x += 22) {
      cx.quadraticCurveTo(x - 11, y - 30 + r() * 60, x, y - 10 + r() * 20);
    }
    cx.stroke();
    cx.fillStyle = "#111";
    cx.font = "italic 15px Georgia, serif";
    cx.textAlign = "center";
    cx.fillText(name, 150, 98, 280);
    return cv.toDataURL("image/png");
  }

  var DASign = {
    has: function (u) { var r = findSignRec(u); return !!(r && r.cur && r.v && safeImgSrc(r.v[r.cur])); },
    img: function (u, ver) {
      var r = findSignRec(u); if (!r || !r.v) return null;
      var raw = r.v[ver || r.cur] || r.v[r.cur] || null;
      return safeImgSrc(raw) || null;
    },
    current: function (u) { var r = findSignRec(u); return r ? r.cur : null; },
    isPlaceholder: function (u) { var r = findSignRec(u); return !!(r && r.placeholder); },
    set: function (u, dataUrl) {
      var cleanUrl = safeImgSrc(dataUrl);
      if (!cleanUrl) throw new Error("Format gambar tanda tangan tidak valid (gunakan PNG/JPG/WebP).");
      var existing = findSignRec(u);
      var r = existing ? Object.assign({}, existing, { v: Object.assign({}, existing.v || {}) }) : { v: {} };
      var ver = "s" + Date.now().toString(36);
      r.v[ver] = cleanUrl; r.cur = ver; r.placeholder = false; r.at = new Date().toISOString();
      var keys = Object.keys(r.v);
      if (keys.length > 5) keys.slice(0, keys.length - 5).forEach(function (k) { if (k !== r.cur) delete r.v[k]; });
      if (S() && S().sign && S().sign.save) {
        S().sign.save(u, r);
      } else {
        var all = signs();
        all[u] = r;
        if (!saveSigns(all)) throw new Error("Penyimpanan browser penuh; tanda tangan gagal disimpan.");
      }
      if (S()) S().audit("Perbarui tanda tangan", u);
      return ver;
    },
    seed: function () {
      var usersList = (S() && S().load("da_users", [])) || [];
      if (!usersList.length) return;
      var all = signs(), changed = false;
      usersList.forEach(function (u) {
        if (!u || !u.username) return;
        if (!findSignRec(u.username)) {
          all[u.username] = { v: { s0: placeholderSig(u.name || u.username) }, cur: "s0", placeholder: true };
          changed = true;
        }
      });
      if (changed) saveSigns(all);
    },
    placeholder: placeholderSig,
    /* pad tanda tangan → Promise<dataUrl(PNG)|null> */
    pad: function (o) {
      o = o || {};
      var body = '<p class="muted small">' + esc(o.intro || "Gambar tanda tangan dengan mouse, jari, atau stylus. Bisa juga unggah gambar tanda tangan (PNG/JPG/WebP, latar putih).") + "</p>" +
        '<div class="sig-pad"><canvas width="600" height="220" tabindex="0" aria-label="Area gambar tanda tangan"></canvas><span class="sig-pad__line" aria-hidden="true"></span></div>' +
        '<div class="sig-pad__tools"><button type="button" class="btn btn--sm" data-sig="clear">Bersihkan</button><button type="button" class="btn btn--sm" data-sig="undo">Hapus goresan terakhir</button>' +
        '<label class="btn btn--sm">Unggah gambar<input type="file" accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp" hidden data-sig="file"></label></div><p class="ui-modal__err" hidden>Tanda tangan masih kosong.</p>';
      var strokes = [], upImg = null;
      return modal({ title: o.title || "Tanda tangan", body: body, wide: true, dismiss: null,
        buttons: [{ label: "Batal", value: null }, { label: o.okLabel || "Simpan tanda tangan", primary: true, value: function (w) {
          if (!strokes.length && !upImg) { w.querySelector(".ui-modal__err").hidden = false; return undefined; }
          if (upImg) return upImg;
          // Render goresan ke kanvas terpotong sebagai PNG
          var minX = 1e9, minY = 1e9, maxX = 0, maxY = 0;
          strokes.forEach(function (s) { s.forEach(function (p) { minX = Math.min(minX, p[0]); minY = Math.min(minY, p[1]); maxX = Math.max(maxX, p[0]); maxY = Math.max(maxY, p[1]); }); });
          var pad = 10;
          minX = Math.max(0, Math.floor(minX - pad));
          minY = Math.max(0, Math.floor(minY - pad));
          maxX = Math.min(600, Math.ceil(maxX + pad));
          maxY = Math.min(220, Math.ceil(maxY + pad));
          var cw = Math.max(40, maxX - minX), ch = Math.max(30, maxY - minY);
          var out = document.createElement("canvas");
          out.width = cw; out.height = ch;
          var oc = out.getContext("2d");
          oc.lineWidth = 2.6; oc.lineCap = "round"; oc.lineJoin = "round"; oc.strokeStyle = "#111";
          strokes.forEach(function (s) {
            oc.beginPath();
            s.forEach(function (p, i) { if (i) oc.lineTo(p[0] - minX, p[1] - minY); else oc.moveTo(p[0] - minX, p[1] - minY); });
            if (s.length === 1) oc.lineTo(s[0][0] - minX + 0.1, s[0][1] - minY);
            oc.stroke();
          });
          return out.toDataURL("image/png");
        } }],
        onOpen: function (w) {
          var cv = w.querySelector("canvas"), cx = cv.getContext("2d"), cur = null;
          function redraw() {
            cx.clearRect(0, 0, cv.width, cv.height);
            if (upImg) { var im = new Image(); im.onload = function () { var s = Math.min(cv.width / im.width, cv.height / im.height); cx.drawImage(im, (cv.width - im.width * s) / 2, (cv.height - im.height * s) / 2, im.width * s, im.height * s); }; im.src = upImg; return; }
            cx.lineWidth = 2.6; cx.lineCap = "round"; cx.lineJoin = "round"; cx.strokeStyle = "#111";
            strokes.forEach(function (s) { cx.beginPath(); s.forEach(function (p, i) { if (i) cx.lineTo(p[0], p[1]); else cx.moveTo(p[0], p[1]); }); if (s.length === 1) cx.lineTo(s[0][0] + 0.1, s[0][1]); cx.stroke(); });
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
            if (/svg|html|javascript|php|xml/i.test(f.type || "") || /\.(svg|svgz|html?|php|js)$/i.test(f.name || "")) {
              toast("Format SVG/HTML tidak diizinkan. Gunakan PNG, JPG, atau WebP.", "bad");
              e.target.value = "";
              return;
            }
            if (!/^image\/(png|jpeg|webp)$/i.test(f.type || "") && !/\.(png|jpe?g|webp)$/i.test(f.name || "")) {
              toast("Gunakan gambar PNG, JPG, atau WebP.", "bad");
              e.target.value = "";
              return;
            }
            var go = window.DAImage ? DAImage.compressToDataUrl(f, { preset: "logo", maxSide: 512, target: 150 * 1024, keepAlpha: true }).then(function (r) { return r.dataUrl; }) : Promise.reject(new Error("Kompresor tidak tersedia."));
            go.then(function (dataUrl) {
              upImg = safeImgSrc(dataUrl);
              if (!upImg) throw new Error("Format gambar tidak diizinkan.");
              strokes = []; redraw(); w.querySelector(".ui-modal__err").hidden = true;
            }).catch(function (err) { toast(err.message, "bad"); });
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
        var imgSrc = DASign.img(u) || "";
        var body = '<p class="ui-modal__msg">' + esc(o.text || "") + "</p>" +
          '<div class="esign"><div class="esign__img">' + (imgSrc ? '<img src="' + esc(imgSrc) + '" alt="Tanda tangan ' + esc(s.name) + '">' : "") + '</div>' +
          '<div class="esign__meta"><strong>' + esc(s.name) + "</strong><span>" + esc(s.tier + (s.division ? " · " + s.division : "")) + '</span><span class="esign__clock" data-esign-clock>' + esc(stamp()) + "</span></div></div>" +
          (ph ? '<p class="muted small">Ini tanda tangan contoh bawaan. <button type="button" class="btn btn--sm" data-esign-redo>Ganti dengan tanda tangan saya</button></p>' : '<p class="muted small"><button type="button" class="btn btn--sm" data-esign-redo>Ganti tanda tangan</button></p>') +
          (o.note ? '<label class="ui-modal__label" for="esign-note">' + esc(o.noteLabel || "Catatan (opsional)") + '</label><textarea id="esign-note" rows="2"></textarea>' : "") +
          '<p class="muted small">Tanda tangan, nama, tanggal, dan jam (sampai detik) dicatat di dokumen dan PDF.</p>';
        var tick;
        return modal({ title: o.title || "Tanda tangan elektronik", body: body, dismiss: null,
          buttons: [{ label: "Batal", value: null }, { label: o.okLabel || "Tanda tangani", primary: true, value: function (w) { var n = w.querySelector("#esign-note"); return { note: n ? n.value.trim() : "" }; } }],
          onOpen: function (w) {
            tick = setInterval(function () { var c = w.querySelector("[data-esign-clock]"); if (c) c.textContent = stamp(); else clearInterval(tick); }, 1000);
            w.querySelector("[data-esign-redo]").addEventListener("click", function () {
              DASign.pad({}).then(function (img) { if (!img) return; DASign.set(u, img); var box = w.querySelector(".esign__img"); if (box) box.innerHTML = '<img src="' + esc(img) + '" alt="Tanda tangan ' + esc(s.name) + '">'; var p = w.querySelector("[data-esign-redo]").parentNode; p.innerHTML = '<span class="muted small">Tanda tangan diperbarui.</span>'; });
            });
          } }).then(function (v) { clearInterval(tick); return v; });
      });
    },
    stamp: stamp
  };

  /* sunting profil, foto 1:1, data karyawan & tanda tangan */
  var mandatoryProfileOpen = false;
  function profile(opts) {
    opts = opts || {};
    var mandatory = !!opts.mandatory;
    var s = (window.DAPortal && DAPortal.session) ? (DAPortal.session() || S().session()) : S().session();
    if (!s || !s.username) return;
    if (mandatory && mandatoryProfileOpen) return;
    if (mandatory) mandatoryProfileOpen = true;
    var u = s.username;
    DASign.seed();
    var sigImg = DASign.has(u) ? DASign.img(u) : null;
    var curPhoto = resolveUserPhoto(s);
    var roleList = (window.DAPortal && DAPortal.jobRoles) ? DAPortal.jobRoles() : [
      "Principal Architect", "Director / CEO", "Head of Division", "Project Manager", "Site Manager",
      "Architect", "Interior Designer", "QS / Estimator", "Site Engineer", "Finance & Accounting", "HR & GA", "Admin Proyek"
    ];
    if (s.studioRole && roleList.indexOf(s.studioRole) < 0) roleList.unshift(s.studioRole);
    var roleOpts = '<option value="">— Pilih role pekerjaan —</option>' + roleList.map(function (r) {
      return '<option value="' + esc(r) + '"' + (r === s.studioRole ? " selected" : "") + ">" + esc(r) + "</option>";
    }).join("") + '<option value="__other__">Lainnya (tulis manual)…</option>';
    var empStatuses = ["Tetap", "PKWT", "Freelance", "Magang"];
    var statusOpts = empStatuses.map(function (st) {
      return '<option value="' + esc(st) + '"' + (st === (s.empStatus || "Tetap") ? " selected" : "") + ">" + esc(st) + "</option>";
    }).join("");
    var roleText = (window.DAPortal && DAPortal.roleLabel) ? DAPortal.roleLabel(s) : (s.tier + (s.division ? " · " + s.division : ""));

    var alertBanner = mandatory
      ? '<div class="form-msg form-msg--bad" role="alert" style="margin-bottom:14px"><strong>Wajib melengkapi foto profil &amp; data karyawan.</strong> Setiap jenjang akun (termasuk CEO, Head, Team Leader, dan Staff) wajib memiliki foto profil 1:1 dan data karyawan yang terhubung dengan akun.</div>'
      : "";

    var body = alertBanner +
      '<div class="form" id="prof-form" style="gap:12px">' +
        '<div class="field field--full" style="display:flex;gap:14px;align-items:center;flex-wrap:wrap;padding:12px;border:1px solid var(--line,#e2e4e8);border-radius:10px;background:var(--bg-soft,#f8f9fa)">' +
          '<div id="prof-photo-prev" style="width:76px;height:76px;border-radius:10px;overflow:hidden;border:1px solid var(--line,#d5d8de);background:#fff;display:flex;align-items:center;justify-content:center;flex-shrink:0">' +
            (curPhoto ? '<img src="' + esc(curPhoto) + '" alt="Foto profil 1:1" style="width:100%;height:100%;object-fit:cover">' : '<span class="muted small">1:1</span>') +
          '</div>' +
          '<div style="flex:1;min-width:190px">' +
            '<div><strong>Foto Profil 1:1</strong> <span class="badge badge--bad" style="font-size:.66rem">Wajib</span></div>' +
            '<div class="muted small" style="margin:2px 0 8px">' + esc(u) + " · " + esc(roleText) + "</div>" +
            '<div class="btn-row">' +
              '<button type="button" class="btn btn--sm" id="prof-photo-btn">' + (curPhoto ? "Ganti Foto 1:1" : "Unggah Foto 1:1") + "</button>" +
              '<input type="file" id="prof-photo-file" class="sr-only" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp">' +
            "</div>" +
          "</div>" +
        "</div>" +
        '<div class="field"><label for="prof-name">Nama lengkap *</label><input id="prof-name" type="text" maxlength="80" value="' + esc(s.name || "") + '" required></div>' +
        '<div class="field"><label for="prof-role">Role pekerjaan / jabatan *</label><select id="prof-role">' + roleOpts + "</select></div>" +
        '<div class="field field--full" id="prof-role-other-wrap" hidden><label for="prof-role-other">Tulis role pekerjaan</label><input id="prof-role-other" type="text" maxlength="80" placeholder="Mis. BIM Coordinator"></div>' +
        '<div class="field"><label for="prof-phone">No. HP / WhatsApp *</label><input id="prof-phone" type="tel" maxlength="40" value="' + esc(s.phone || "") + '" placeholder="0812-xxxx-xxxx"></div>' +
        '<div class="field"><label for="prof-email">Email aktif *</label><input id="prof-email" type="email" maxlength="120" value="' + esc(s.email || "") + '" placeholder="nama@doing-architecture.com"></div>' +
        '<div class="field"><label for="prof-empstatus">Status kepegawaian</label><select id="prof-empstatus">' + statusOpts + "</select></div>" +
        '<div class="field"><label for="prof-joindate">Tanggal bergabung</label><input id="prof-joindate" type="date" value="' + esc(s.joinDate || "") + '"></div>' +
        '<div class="field field--full"><label for="prof-addr">Alamat domisili</label><input id="prof-addr" type="text" maxlength="250" value="' + esc(s.address || "") + '" placeholder="Alamat tempat tinggal saat ini"></div>' +
        '<div class="field field--full"><label for="prof-bio">Bio singkat (opsional — tampil di halaman /studio/ bila aktif)</label><textarea id="prof-bio" rows="2" maxlength="600" placeholder="Pengalaman &amp; keahlian singkat">' + esc(s.studioBio || "") + "</textarea></div>" +
        '<div class="field field--full" style="border-top:1px solid var(--line,#e2e4e8);padding-top:10px">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">' +
            '<span class="label-like" style="margin:0"><strong>Tanda tangan E-Sign</strong></span>' +
            '<button type="button" class="btn btn--sm" id="prof-sig-btn">' + (DASign.has(u) && !DASign.isPlaceholder(u) ? "Ganti Tanda Tangan" : "Buat Tanda Tangan") + "</button>" +
          "</div>" +
          '<div class="esign__img" id="prof-sig-prev" style="margin-top:6px;max-height:72px">' + (sigImg ? '<img src="' + esc(sigImg) + '" alt="Tanda tangan saat ini">' : '<span class="muted small">Belum ada</span>') + "</div>" +
          (DASign.isPlaceholder(u) ? '<p class="muted small" style="margin-top:4px">Tanda tangan contoh bawaan. Ganti sebelum menandatangani dokumen sungguhan.</p>' : "") +
        "</div>" +
        '<p id="prof-err" class="form-msg form-msg--bad field--full" role="alert" hidden></p>' +
      "</div>";

    var draftPhoto = curPhoto;
    var btns = [];
    if (!mandatory) btns.push({ label: "Tutup", value: false });
    if (!mandatory) btns.push({ label: "Ganti Kata Sandi", value: "pw" });
    btns.push({
      label: mandatory ? "Simpan & Lanjutkan" : "Simpan Perubahan",
      primary: true,
      value: async function (w, mbtn) {
        var er = w.querySelector("#prof-err");
        er.hidden = true;
        var nm = w.querySelector("#prof-name").value.trim();
        var rl = w.querySelector("#prof-role").value.trim();
        if (rl === "__other__") rl = w.querySelector("#prof-role-other").value.trim();
        var ph = w.querySelector("#prof-phone").value.trim();
        var em = w.querySelector("#prof-email").value.trim();
        var ad = w.querySelector("#prof-addr").value.trim();
        var jd = w.querySelector("#prof-joindate").value.trim();
        var es = w.querySelector("#prof-empstatus").value.trim();
        var bio = w.querySelector("#prof-bio").value.trim();

        if (!draftPhoto) { er.textContent = "Foto profil 1:1 wajib diunggah terlebih dahulu."; er.hidden = false; return undefined; }
        if (nm.length < 2) { er.textContent = "Nama lengkap wajib diisi (minimal 2 karakter)."; er.hidden = false; return undefined; }
        if (mandatory && !rl) { er.textContent = "Pilih role pekerjaan / jabatan Anda."; er.hidden = false; return undefined; }
        if (mandatory && !ph) { er.textContent = "Nomor HP / WhatsApp wajib diisi untuk data karyawan."; er.hidden = false; return undefined; }

        var oldLbl = mbtn.textContent;
        mbtn.disabled = true; mbtn.textContent = "Menyimpan…";
        try {
          var res = (window.DAPortal && DAPortal.updateSelfProfile)
            ? await DAPortal.updateSelfProfile({
                name: nm,
                studioPhoto: draftPhoto,
                studioRole: rl,
                studioBio: bio,
                phone: ph,
                email: em,
                address: ad,
                joinDate: jd,
                empStatus: es
              })
            : { ok: false, message: "Modul profil belum siap." };
          if (!res || !res.ok) {
            er.textContent = (res && res.message) || "Gagal menyimpan profil.";
            er.hidden = false;
            return undefined;
          }
          mandatoryProfileOpen = false;
          updateAcctDisplay();
          toast(res.message || "Profil & data karyawan berhasil diperbarui.", "ok");
          return true;
        } finally {
          mbtn.disabled = false; mbtn.textContent = oldLbl;
        }
      }
    });

    modal({
      title: mandatory ? "Lengkapi Foto Profil & Data Karyawan (Wajib)" : "Sunting Profil & Tanda Tangan",
      body: body,
      wide: true,
      dismiss: false,
      buttons: btns,
      onOpen: function (w) {
        var rSel = w.querySelector("#prof-role");
        var rOthWrap = w.querySelector("#prof-role-other-wrap");
        var rOthIn = w.querySelector("#prof-role-other");
        if (rSel && rOthWrap) {
          rSel.addEventListener("change", function () {
            rOthWrap.hidden = rSel.value !== "__other__";
            if (!rOthWrap.hidden && rOthIn) rOthIn.focus();
          });
        }
        var pBtn = w.querySelector("#prof-photo-btn");
        var pFile = w.querySelector("#prof-photo-file");
        var pPrev = w.querySelector("#prof-photo-prev");
        var pErr = w.querySelector("#prof-err");
        if (pBtn && pFile) {
          pBtn.addEventListener("click", function () { pFile.value = ""; pFile.click(); });
          pFile.addEventListener("change", async function () {
            var f = this.files && this.files[0];
            if (!f) return;
            pErr.hidden = true;
            pBtn.disabled = true; pBtn.textContent = "Memproses…";
            try {
              var srcFile = f;
              if (window.DACropper && DACropper.open) {
                var cr = await DACropper.open(f, {
                  title: "Potong Foto Profil (1:1)",
                  defaultRatio: "1:1",
                  defaultGrid: "thirds",
                  watermark: false
                });
                if (!cr) return;
                srcFile = cr.file || f;
              }
              var uploadedUrl = "";
              if (window.DAStore && DAStore.apiUrl && window.DAPortal && DAPortal.csrf) {
                try {
                  var blob = srcFile, fn = srcFile.name || "foto-profil.webp";
                  if (window.DAImage && DAImage.compress) {
                    var cmp = await DAImage.compress(srcFile, { preset: "tim" });
                    if (cmp && cmp.blob) { blob = cmp.blob; fn = cmp.name || fn; }
                  }
                  var tok = DAPortal.csrf();
                  var fd = new FormData();
                  fd.append("scope", "public"); fd.append("kind", "tim"); fd.append("preset", "tim");
                  fd.append("csrf", tok); fd.append("file", blob, fn);
                  var upRes = await fetch(DAStore.apiUrl("upload.php"), {
                    method: "POST", credentials: "same-origin",
                    headers: { "X-CSRF-Token": tok }, body: fd
                  });
                  var upData = await upRes.json().catch(function () { return null; });
                  if (upRes.ok && upData && upData.ok && upData.url) uploadedUrl = upData.url;
                } catch (eUp) {}
              }
              if (!uploadedUrl && window.DAPortal && DAPortal.cropSquareDataUrl) {
                uploadedUrl = await DAPortal.cropSquareDataUrl(srcFile, 480);
              }
              if (!uploadedUrl) throw new Error("Gagal memproses foto profil 1:1.");
              draftPhoto = uploadedUrl;
              pPrev.innerHTML = '<img src="' + esc(draftPhoto) + '" alt="Foto profil 1:1" style="width:100%;height:100%;object-fit:cover">';
              pBtn.textContent = "Ganti Foto 1:1";
              toast("Foto 1:1 siap disimpan.", "ok");
            } catch (err) {
              pErr.textContent = (err && err.message) || "Gagal memproses foto 1:1.";
              pErr.hidden = false;
            } finally {
              pBtn.disabled = false;
              if (!draftPhoto) pBtn.textContent = "Unggah Foto 1:1";
            }
          });
        }
        var sigBtn = w.querySelector("#prof-sig-btn");
        var sigPrev = w.querySelector("#prof-sig-prev");
        if (sigBtn) {
          sigBtn.addEventListener("click", function () {
            DASign.pad({}).then(function (img) {
              if (img) {
                DASign.set(u, img);
                if (sigPrev) sigPrev.innerHTML = '<img src="' + esc(img) + '" alt="Tanda tangan saat ini">';
                sigBtn.textContent = "Ganti Tanda Tangan";
                toast("Tanda tangan tersimpan.", "ok");
              }
            });
          });
        }
      }
    }).then(function (v) {
      if (mandatory && v !== true) {
        mandatoryProfileOpen = false;
      }
      if (v === "pw" && window.DAPortal && DAPortal.openChangePassword) {
        DAPortal.openChangePassword();
      }
    });
  }

  function enforceMandatoryProfilePhoto() {
    if (mandatoryProfileOpen) return;
    if (document.body && document.body.getAttribute("data-page") === "login") return;
    var s = (window.DAPortal && DAPortal.session) ? (DAPortal.session() || S().session()) : S().session();
    if (!s || !s.username || s.mustChangePass || s.need2faSetup) return;
    if (!resolveUserPhoto(s)) {
      setTimeout(function () {
        var cur = (window.DAPortal && DAPortal.session) ? (DAPortal.session() || S().session()) : S().session();
        if (cur && cur.username && !resolveUserPhoto(cur)) {
          profile({ mandatory: true });
        }
      }, 350);
    }
  }

  /* ---------------- notifikasi, status sinkron, & menu akun bilah atas ---------------- */
  var seenKey = "da_notif_seen";
  function notifList() { return S() && S().notif ? S().notif.mine() : []; }
  function ago(iso) {
    var s = (Date.now() - new Date(iso).getTime()) / 1000;
    if (isNaN(s)) return "";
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
    panel.innerHTML = '<div class="ui-notif__head"><strong>Notifikasi</strong><span class="btn-row">' + (list.some(function (n) { return !n.read; }) ? '<button type="button" class="btn btn--sm" data-notif="all">Tandai semua dibaca</button>' : "") + '<button type="button" class="btn btn--sm" data-notif="profile">Profil & tanda tangan</button></span></div>' +
      (list.length ? '<ul class="ui-notif__list">' + list.slice(0, 40).map(function (n) {
        var href = safeHref(n.href || "#");
        return '<li class="' + (n.read ? "" : "is-unread") + '"><a href="' + esc(href) + '" data-notif-id="' + esc(n.id) + '"><span class="ui-notif__text">' + esc(n.text) + '</span><span class="ui-notif__meta">' + esc((n.fromName || n.from || "") + " · " + ago(n.time) + (n.project && n.project !== "_global" ? " · " + n.project : "")) + "</span></a></li>";
      }).join("") + "</ul>" : '<p class="ui-notif__empty">Belum ada notifikasi.</p>');
  }

  function initialsOf(name, username) {
    var src = String(name || username || "?").trim();
    var parts = src.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return src.slice(0, 2).toUpperCase();
  }

  function renderSyncPill() {
    var pill = $("#ui-sync");
    if (!pill || !S() || !S().syncStatus) return;
    var st = S().syncStatus();
    var n = st.pending || 0;
    var label = "Tersinkron";
    var cls = "ui-sync ui-sync--synced";
    var icon = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7"/></svg>';
    if (st.state === "syncing") {
      cls = "ui-sync ui-sync--syncing";
      label = "Menyinkronkan…";
      icon = '<svg class="ui-spin-svg" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9"/><path d="M13.5 2.5v3h-3"/></svg>';
    } else if (st.state === "offline") {
      cls = "ui-sync ui-sync--offline";
      label = "Offline" + (n ? " · " + n + " antrean" : "");
      icon = '<span class="ui-sync__dot" aria-hidden="true"></span>';
    } else if (st.state === "error") {
      cls = "ui-sync ui-sync--error";
      label = "Gagal sinkron · Coba lagi";
      icon = '<span class="ui-sync__dot" aria-hidden="true"></span>';
    }
    pill.className = cls;
    pill.innerHTML = icon + '<span class="ui-sync__txt">' + esc(label) + "</span>" + (n && st.state !== "synced" ? '<span class="ui-sync__cnt">' + n + "</span>" : "");
    pill.setAttribute("aria-label", "Status sinkronisasi: " + label + (st.lastSync ? ". Terakhir: " + stamp(st.lastSync) : ""));
    pill.title = label + (st.lastSync ? " · Terakhir " + stamp(st.lastSync) : "") + " (klik untuk sinkron)";

    var acctPend = $("[data-acct-pending]");
    if (acctPend) {
      acctPend.textContent = String(n);
      acctPend.hidden = !n;
    }
  }

  function resolveUserPhoto(s) {
    if (s && typeof s.studioPhoto === "string" && s.studioPhoto.trim()) return s.studioPhoto.trim();
    if (s && s.username) {
      try {
        var users = (window.DAPortal && DAPortal.users) ? DAPortal.users() : JSON.parse(localStorage.getItem("da_users") || "[]");
        if (Array.isArray(users)) {
          var un = String(s.username).toLowerCase();
          for (var i = 0; i < users.length; i++) {
            var u = users[i];
            if (u && String(u.username || "").toLowerCase() === un && u.studioPhoto) {
              return String(u.studioPhoto).trim();
            }
          }
        }
      } catch (e) {}
    }
    return "";
  }

  function paintAvatar(el, photo, name, username) {
    if (!el) return;
    var ini = initialsOf(name, username);
    if (photo && (/^https?:\/\//i.test(photo) || /^\/(?!\/)/.test(photo) || /^data:image\//i.test(photo))) {
      var curImg = el.querySelector("img.ui-acct__img");
      if (curImg && curImg.getAttribute("data-src") === photo) return;
      el.textContent = "";
      var im = document.createElement("img");
      im.className = "ui-acct__img";
      im.src = photo;
      im.setAttribute("data-src", photo);
      im.alt = "";
      im.addEventListener("error", function () {
        el.textContent = ini;
      });
      el.appendChild(im);
    } else {
      el.textContent = ini;
    }
  }

  function updateAcctDisplay() {
    var s = S() && S().session ? S().session() : {};
    var acct = $("#ui-acct");
    if (!acct) return;
    var ava = acct.querySelector(".ui-acct__ava");
    var headAva = acct.querySelector(".ui-acct__head-ava");
    var nm = acct.querySelector("[data-user-name]");
    var rl = acct.querySelector("[data-role-label]");
    var full = acct.querySelector("[data-acct-fullname]");
    var role = acct.querySelector("[data-acct-role]");
    var roleStr = (window.DAPortal && DAPortal.roleLabel) ? (DAPortal.roleLabel(s) || "—") : (s.tier ? (s.tier + (s.division ? " · " + s.division : "")) : "—");
    var photo = resolveUserPhoto(s);
    paintAvatar(ava, photo, s.name, s.username);
    paintAvatar(headAva, photo, s.name, s.username);
    if (nm) nm.textContent = s.name || s.username || "—";
    if (rl) rl.textContent = roleStr;
    if (full) full.textContent = s.name || s.username || "—";
    if (role) role.textContent = roleStr;
  }

  function mountBar() {
    var bar = $(".topbar"); if (!bar || !S()) return;
    if ($("#ui-bell")) {
      updateAcctDisplay();
      renderSyncPill();
      renderBell();
      return;
    }
    var s = S().session();
    var box = document.createElement("div");
    box.className = "ui-tools";
    box.innerHTML =
      '<button type="button" class="ui-cmdbtn" id="ui-cmd" aria-label="Cari cepat menu, proyek, atau dokumen (Ctrl+K)" title="Cari cepat &amp; buat dokumen (Ctrl+K)">' +
        '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/></svg>' +
        '<span class="ui-cmdbtn__lbl">Cari…</span><kbd class="ui-cmdbtn__kbd">Ctrl K</kbd></button>' +
      '<button type="button" class="ui-addbtn" id="ui-quicknew" aria-label="Buat dokumen baru" title="Buat dokumen cepat (+)">' +
        '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>' +
        '<span class="ui-addbtn__lbl">Buat</span></button>' +
      '<button type="button" class="ui-tbtn" id="ui-undo" disabled aria-label="Urungkan" title="Urungkan (Ctrl+Z)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7H4V2M4.5 7A8 8 0 1 1 4 13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>' +
      '<button type="button" class="ui-tbtn" id="ui-redo" disabled aria-label="Ulangi" title="Ulangi (Ctrl+Y)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 7h5V2M19.5 7A8 8 0 1 0 20 13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>' +
      '<button type="button" class="ui-sync ui-sync--synced" id="ui-sync" aria-live="polite"><span class="ui-sync__txt">Tersinkron</span></button>' +
      '<span class="ui-bellwrap"><button type="button" class="ui-tbtn ui-bell" id="ui-bell" aria-haspopup="true" aria-expanded="false" aria-controls="ui-notif" aria-label="Notifikasi" title="Notifikasi"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg><span class="ui-bell__n" hidden>0</span></button>' +
      '<div class="ui-notif" id="ui-notif" hidden></div></span>';

    // Menu Avatar Akun persisten (desktop + mobile) dengan foto profil 1:1 terhubung ke akun
    var acct = document.createElement("div");
    acct.className = "ui-acct";
    acct.id = "ui-acct";
    var roleText = (window.DAPortal && DAPortal.roleLabel) ? (DAPortal.roleLabel(s) || "—") : (s.tier ? (s.tier + (s.division ? " · " + s.division : "")) : "—");
    var ico = function (p) { return '<svg class="ui-mico" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + "</svg>"; };
    acct.innerHTML =
      '<button type="button" class="ui-acct__btn" id="ui-acct-btn" aria-haspopup="menu" aria-expanded="false" aria-controls="ui-acct-menu" aria-label="Menu akun">' +
      '<span class="ui-acct__ava" aria-hidden="true">' + esc(initialsOf(s.name, s.username)) + "</span>" +
      '<span class="ui-acct__meta"><span class="ui-acct__name" data-user-name>' + esc(s.name || s.username || "—") + '</span><span class="ui-acct__tier" data-role-label>' + esc(roleText) + "</span></span>" +
      '<svg class="ui-acct__chev" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 6l4 4 4-4"/></svg>' +
      "</button>" +
      '<div class="ui-acct__menu" id="ui-acct-menu" role="menu" hidden>' +
      '<div class="ui-acct__head"><div class="ui-acct__head-row"><span class="ui-acct__ava ui-acct__head-ava" aria-hidden="true">' + esc(initialsOf(s.name, s.username)) + '</span><div class="ui-acct__head-txt"><strong data-acct-fullname>' + esc(s.name || s.username || "—") + '</strong><span class="muted small" data-acct-role>' + esc(roleText) + "</span></div></div></div>" +
      '<button type="button" class="ui-acct__item" role="menuitem" data-acct="profile"><span class="ui-acct__lbl">' + ico('<circle cx="12" cy="8" r="4"/><path d="M4 20a8 8 0 0 1 16 0"/>') + 'Sunting Profil &amp; Tanda Tangan</span></button>' +
      '<button type="button" class="ui-acct__item" role="menuitem" id="da-btn-chpass" data-acct="chpass"><span class="ui-acct__lbl">' + ico('<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>') + 'Ganti Kata Sandi</span></button>' +
      '<button type="button" class="ui-acct__item" role="menuitem" data-acct="security"><span class="ui-acct__lbl">' + ico('<path d="M12 2l8 4v6c0 5-3.4 9.4-8 10-4.6-.6-8-5-8-10V6l8-4z"/><path d="M9 12l2 2 4-4"/>') + 'Keamanan Akun (2FA)</span></button>' +
      '<button type="button" class="ui-acct__item" role="menuitem" data-acct="sync"><span class="ui-acct__lbl">' + ico('<path d="M21 12a9 9 0 0 1-15.5 6.3L3 16M3 12a9 9 0 0 1 15.5-6.3L21 8"/><path d="M21 3v5h-5M3 21v-5h5"/>') + 'Sinkronkan Sekarang</span><span class="ui-acct__badge" data-acct-pending hidden>0</span></button>' +
      '<hr class="ui-acct__sep">' +
      '<button type="button" class="ui-acct__item ui-acct__item--danger" role="menuitem" data-acct="logout"><span class="ui-acct__lbl">' + ico('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/>') + 'Keluar</span></button>' +
      "</div>";

    var legacyUser = bar.querySelector(".topbar__user");
    var legacyChip = bar.querySelector(".role-chip");
    var legacyLogout = bar.querySelector("#logout");
    bar.insertBefore(box, legacyUser || legacyChip || legacyLogout || null);
    bar.appendChild(acct);
    if (legacyUser) legacyUser.classList.add("ui-legacy-hidden");
    if (legacyChip) legacyChip.classList.add("ui-legacy-hidden");
    if (legacyLogout) legacyLogout.classList.add("ui-legacy-hidden");

    /* Universal Command Palette & Quick-Create (Ctrl+K / Cmd+K / '/') */
    var cmdOpen = (function () {
      var el = null, inp = null, listEl = null, chipsEl = null, curItems = [], curIdx = 0, curFilter = "all", prevFocus = null;
      // Katalog lengkap seluruh portal (bahasa kerja sehari-hari + kode dokumen + sinonim)
      // [title, sub, path, deck, cat("create"|"proyek"|"kantor"), minTier, keywords]
      var CATALOG = [
        // ---- Aksi Buat Cepat (+ Buat) ----
        ["+ Input Lapangan Cepat (HP)", "Isi progres harian & foto lapangan dalam 1 layar", "konstruksi/lapangan/", "D4", "create", "Staff", "lh harian progres foto cepat lapangan"],
        ["+ Buat Laporan Harian (LH)", "Catat volume terpasang, cuaca & pekerja hari ini", "konstruksi/harian/#LH:new", "D4", "create", "Staff", "lh laporan harian progres volume"],
        ["+ Buat Absensi Mingguan (ABS)", "Rekap kehadiran tukang & upah mingguan", "konstruksi/absensi/#ABS:new", "D4", "create", "Staff", "abs absensi tukang pekerja hadir"],
        ["+ Buat Permintaan Material (MR)", "Minta belanja material ke bagian pengadaan", "konstruksi/material/#MR:new", "D4", "create", "Staff", "mr minta material bahan belanja"],
        ["+ Buat Perbandingan Harga (RFQ 3-Vendor)", "Bandingkan penawaran 3 supplier sebelum terbitkan PO", "pengadaan/#RFQ:new", "D5", "create", "Staff", "rfq bandingkan harga 3 vendor supplier penawaran tender"],
        ["+ Buat Purchase Order (PO)", "Terbitkan pesanan pembelian ke vendor/toko", "pengadaan/#PO:new", "D5", "create", "Staff", "po purchase order beli vendor supplier"],
        ["+ Catat Penerimaan Barang (PNR)", "Terima material datang & foto surat jalan", "pengadaan/#PNR:new", "D5", "create", "Staff", "pnr terima barang surat jalan bongkar"],
        ["+ Buat Tagihan Termin (INV)", "Buat invoice termin pembayaran klien", "finance/#INV:new", "D6", "create", "Staff", "inv invoice tagihan termin klien piutang"],
        ["+ Catat Pengeluaran Material / SMKK (BYR)", "Catat belanja material, sewa alat, SMKK (K3) atau bayar PO", "finance/pengeluaran/#BYR:new", "D6", "create", "Staff", "byr bayar pengeluaran material smkk k3 transfer bukti"],
        ["+ Catat Opname Tukang (BYT)", "Opname & pembayaran tukang harian (OH) atau borongan (% progres)", "finance/pengeluaran/#BYT:new", "D6", "create", "Staff", "byt opname tukang harian borongan progres mandor upah"],
        ["+ Scan Nota & Invoice AI", "Pindai nota / struk belanja satuan atau batch dengan AI", "finance/#scan", "D6", "create", "Staff", "scan nota invoice ocr ai foto struk batch"],
        ["+ Catat Kas Kecil Proyek (KAS)", "Belanja operasional kecil / petty cash lapangan", "finance/kas-kecil/#KAS:new", "D6", "create", "Staff", "kas kecil petty cash bon nota"],
        ["+ Ajukan Persetujuan Material (MAR)", "Approval sampel & merek material ke klien", "perencanaan/teknik/#MAR:new", "D3", "create", "Staff", "mar material approval merek sampel"],
        ["+ Ajukan Perpanjangan Waktu (EOT)", "Klaim tambah durasi kontrak & terapkan ke jadwal", "perencanaan/teknik/#EOT:new", "D3", "create", "Team Leader", "eot perpanjangan waktu tambah durasi keterlambatan"],
        ["+ Buat Inspeksi Lapangan (LPI)", "Cek mutu pekerjaan & buka hold point", "konstruksi/inspeksi/#LPI:new", "D4", "create", "Team Leader", "lpi inspeksi mutu qc checklist"],
        ["+ Catat K3 / SMKK & Toolbox Meeting (K3)", "Checklist APD, briefing keselamatan & Zero Accident", "konstruksi/inspeksi/#K3:new", "D4", "create", "Staff", "k3 hse smkk apd helm toolbox meeting safety kecelakaan"],
        ["+ Buat Laporan Cacat / NCR", "Catat pekerjaan tidak sesuai spesifikasi", "konstruksi/ncr/#NCR:new", "D4", "create", "Staff", "ncr cacat rusak ketidaksesuaian temuan"],
        ["+ Buat Perubahan Pekerjaan (CCO)", "Usulan kerja tambah / kurang adendum", "konstruksi/perubahan/#CCO:new", "D4", "create", "Team Leader", "cco vo variation order tambah kurang adendum"],
        ["+ Buat Opname / BAKP (OPN)", "Berita acara kemajuan pekerjaan untuk termin", "konstruksi/opname/#OPN:new", "D4", "create", "Team Leader", "opn opname bakp kemajuan termin"],
        ["+ Buat Berita Acara (BA / BAST)", "Mulai kerja, BAST-1, BAST-2, atau pemeriksaan", "konstruksi/berita-acara/#BA:new", "D4", "create", "Team Leader", "ba bast st1 st2 serah terima mulai kerja"],
        ["+ Buat Notulen Rapat Proyek (MOM)", "Catat keputusan rapat & daftar tindak lanjut (PIC/target)", "administrasi/#MOM:new", "D8", "create", "Staff", "mom notulen rapat meeting koordinasi action item"],
        ["+ Buat Punch List Serah Terima (PL)", "Daftar temuan perbaikan jelang serah terima", "serah-terima/#PL:new", "D9", "create", "Staff", "pl punch list defect serah terima"],
        ["+ Catat Komplain Garansi (GRS)", "Keluhan klien selama masa pemeliharaan", "serah-terima/#GRS:new", "D9", "create", "Staff", "grs garansi komplain pemeliharaan retensi"],
        ["+ Tambah Lead Calon Klien", "Catat prospek baru di CRM", "crm/#LEAD:new", "D2", "create", "Staff", "lead prospek calon klien crm sales"],
        ["+ Buat Surat Penawaran (PNW)", "Buat penawaran harga untuk lead", "crm/#PNW:new", "D2", "create", "Team Leader", "pnw penawaran proposal harga"],
        ["+ Tambah Vendor / Subkon / Mandor", "Daftarkan toko bahan, subkon, atau mandor", "data/#VND:new", "D1", "create", "Staff", "vnd vendor toko supplier subkon mandor"],

        // ---- Halaman Ruang Proyek ----
        ["Dashboard Proyek", "Ringkasan Kurva S, SPI, CPI/EAC, peta tahapan & fokus hari ini", "proyek/dashboard/", "D0", "proyek", "", "dashboard proyek evm spi cpi eac ringkasan"],
        ["Perencanaan — Ringkasan & Perkiraan Tenaga Kerja", "Ikhtisar kontrak, RAB, jadwal, kelengkapan & estimasi tukang", "perencanaan/", "D3", "proyek", "", "perencanaan ringkasan tenaga kerja estimasi tukang"],
        ["Kontrak & Termin (KTR)", "Nilai kontrak, pasal, retensi & jadwal termin", "perencanaan/kontrak/", "D3", "proyek", "", "ktr kontrak spk termin retensi pemeliharaan"],
        ["RAB (Rencana Anggaran Biaya)", "WBS pekerjaan, volume, AHSP, harga kontrak & pembanding baseline", "perencanaan/rab/", "D3", "proyek", "", "rab boq anggaran biaya kontrak wbs baseline"],
        ["Backup Volume & Pemecahan Volume (QTO)", "Pecah volume pekerjaan RAB (P×L×T, pengurang bukaan) tersinkron otomatis ke RAB", "perencanaan/volume/", "D3", "proyek", "", "backup volume pemecahan qto dimensi panjang lebar tinggi bukaan rab"],
        ["RAP (Rencana Anggaran Pelaksanaan)", "Target biaya pelaksanaan, BTL & margin", "perencanaan/rap/", "D3", "proyek", "", "rap margin biaya pelaksanaan btl overhead"],
        ["Spesifikasi Teknik & Kelas Material (RKS)", "Sinkron uraian RAB, material AHSP & pilih kelas material A–D", "perencanaan/spesifikasi/", "D3", "proyek", "", "spesifikasi teknik rks kelas material merek a b c d sni"],
        ["Jadwal & Kurva S (JDW + Baseline)", "Bobot mingguan, jadwal massal Sub/Kelompok, dependensi FS & baseline", "perencanaan/jadwal/", "D3", "proyek", "", "jdw jadwal kurva s gantt kritis prasyarat autoshift baseline kunci"],
        ["Kalender & Jadwal Harian", "Kalender kerja, profil pemakaian material & biaya mingguan", "perencanaan/kalender/", "D3", "proyek", "", "kalender harian mingguan jadwal"],
        ["Breakdown Material & Kemasan Pasar", "Konversi AHSP ke item pasar, waste %, lead time & vendor", "perencanaan/kalender/#material", "D3", "proyek", "", "breakdown material kemasan pasar waste lead time"],
        ["Ringkasan Belanja Material (Per Vendor & MOQ)", "Jadwal beli material dikurangi stok & PO + 1-klik MR", "perencanaan/kalender/#belanja", "D3", "proyek", "", "belanja material toko vendor moq beli order"],
        ["AHSP Proyek", "Analisa harga satuan pekerjaan proyek aktif", "perencanaan/ahsp/", "D3", "proyek", "", "ahsp analisa koefisien pupr dki"],
        ["DHSP Proyek (Rekap Harga Satuan Pekerjaan)", "Rekap HSP per item RAB dan per analisa AHSP proyek", "perencanaan/dhsp/", "D3", "proyek", "", "dhsp rekap harga satuan pekerjaan hsp"],
        ["Harga Dasar — Bahan, Jasa & Sewa Proyek", "Daftar harga satuan dasar proyek & pemilihan kota", "perencanaan/harga/", "D3", "proyek", "", "harga dasar bahan upah sewa kota proyek"],
        ["Teknik: Gambar, MAR, RFI, Hold Point, EOT", "Register gambar, approval material, RFI & perpanjangan waktu", "perencanaan/teknik/", "D3", "proyek", "", "gbr gambar mar rfi hp hold point eot teknik"],
        ["Pengawasan Berkala (RPB & LPB)", "Rencana dan laporan pengawasan berkala", "perencanaan/pengawasan/", "D3", "proyek", "", "rpb lpb pengawasan berkala"],
        ["Dokumen Unggah Proyek (DOK)", "Arsip PDF, DWG, RKS, RKK & transmittal", "perencanaan/dokumen/", "D3", "proyek", "", "dok unggah file pdf dwg rks rkk"],
        ["Konstruksi — Ringkasan", "Ikhtisar progres, opname, material & mutu lapangan", "konstruksi/", "D4", "proyek", "", "konstruksi lapangan ringkasan"],
        ["Inspeksi Mutu (LPI) & K3 / SMKK", "Inspeksi mutu lapangan, checklist APD & Toolbox Meeting", "konstruksi/inspeksi/", "D4", "proyek", "", "lpi inspeksi mutu k3 smkk hse toolbox safety"],
        ["Laporan Mingguan (LM)", "Rekap progres & kendala per minggu", "konstruksi/mingguan/", "D4", "proyek", "", "lm mingguan laporan"],
        ["Laporan Bulanan (LB)", "Laporan progres bulanan untuk klien", "konstruksi/bulanan/", "D4", "proyek", "", "lb bulanan laporan"],
        ["RAPL (Realisasi Biaya Lapangan)", "Biaya aktual lapangan per sumber & per item", "konstruksi/rapl/", "D3", "proyek", "", "rapl realisasi biaya aktual"],
        ["Pengadaan — RFQ 3-Vendor, PO & Penerimaan (PNR)", "Matriks 3 vendor, PO, 3-Way Match, alarm RAP & terima barang", "pengadaan/", "D5", "proyek", "", "pengadaan rfq po pnr 3way terima barang vendor"],
        ["Stok Opname, Waste & MOS (STK)", "Stok fisik gudang proyek & evaluasi waste", "pengadaan/stok/", "D5", "proyek", "", "stk stok gudang opname waste mos"],
        ["Finance — Tagihan Termin & Scan Nota AI", "INV termin, piutang klien (AR Aging) & Scan Nota/Invoice AI", "finance/", "D6", "proyek", "", "finance proyek tagihan inv ar aging piutang scan nota ai"],
        ["Finance — Pengeluaran & Opname Tukang", "Material/SMKK (BYR), Opname Tukang (BYT) & Pratinjau PDF + Foto Bukti", "finance/pengeluaran/", "D6", "proyek", "", "pengeluaran byr byt opname tukang material smkk k3 pdf bukti"],
        ["Finance — Jurnal Proyek", "Tabel kronologis transaksi per tanggal (Debit, Kredit, Saldo, Bukti)", "finance/jurnal/", "D6", "proyek", "", "jurnal proyek arus kas debit kredit saldo bukti invoice"],
        ["Finance — Cost Control Proyek", "Kontrol biaya per Kategori RAB vs RAP, belum alokasi & AP Aging", "finance/cost-control/", "D6", "proyek", "", "cost control cc rap eksposur ap aging hutang supplier"],
        ["Paket Tagihan Termin (BIL)", "Bundel dokumen penagihan termin lengkap", "finance/billing/", "D6", "proyek", "", "bil billing paket tagihan termin"],
        ["Pajak Proyek (PP 9/2022, Faktur & Bupot)", "Rekap PPN, PPh Final & pelacak bukti potong belum diterima", "finance/pajak/", "D6", "proyek", "", "pajak ppn pph final faktur bupot bukti potong"],
        ["Arus Kas & Earned RAP", "Cashflow proyek & earned value", "finance/arus-kas/", "D6", "proyek", "", "arus kas cashflow earned rap"],
        ["Laporan Keuangan Proyek", "Laba rugi & ringkasan keuangan proyek", "finance/laporan/", "D6", "proyek", "", "laporan keuangan proyek laba rugi"],
        ["HR Proyek — Pekerja & Upah Mingguan (UPH)", "Daftar tukang, BPJS Jakon & daftar upah", "hr/", "D7", "proyek", "", "hr pekerja tukang uph upah bpjs"],
        ["Mandor Borongan, Kasbon & Lembur", "Opname mandor (MDR), kasbon (KSB) & lembur (LBR)", "hr/mandor/", "D7", "proyek", "", "mdr mandor borongan ksb kasbon lbr lembur"],
        ["Administrasi — Surat, Legal & Notulen Rapat (MoM)", "Surat resmi (SRT), legal (LGL) & tindak lanjut rapat (MOM)", "administrasi/", "D8", "proyek", "", "srt surat lgl legal mom notulen rapat administrasi"],
        ["Perizinan PBG / SIMBG (IZN)", "Pelacakan izin mendirikan bangunan & SLF", "administrasi/perizinan/", "D8", "proyek", "", "izn izin pbg imb simbg slf"],
        ["Serah Terima, Post-Mortem & Retensi", "BAST-1/2, retensi, punch list, garansi & kirim ke portofolio web", "serah-terima/", "D9", "proyek", "", "serah terima bast pho fho retensi pemeliharaan pl grs postmortem portofolio"],
        ["Portal Klien (Tautan & WhatsApp)", "Kelola link laporan & persetujuan klien", "proyek/klien/", "D0", "proyek", "", "portal klien tautan link whatsapp"],

        // ---- Halaman Ruang Kantor (Perusahaan) ----
        ["Dashboard Perusahaan", "Ringkasan lintas proyek, kontrak, piutang & approval", "dashboard/", "D0", "kantor", "", "dashboard perusahaan kantor home beranda"],
        ["Daftar Proyek", "Kelola seluruh proyek, tahap & proyek aktif", "proyek/", "D0", "kantor", "", "daftar proyek tambah proyek baru"],
        ["Registri Klien Perusahaan", "Database klien & relasi proyek", "perusahaan/klien/", "D0", "kantor", "Team Leader", "klien customer database"],
        ["CRM & Penawaran (Pipeline)", "Kanban lead, survei, penawaran & konversi proyek", "crm/", "D2", "kantor", "", "crm pipeline lead penawaran sales"],
        ["Finance Perusahaan", "Ringkasan konsolidasi keuangan, piutang & arus kas kantor", "perusahaan/finance/", "D6", "kantor", "", "finance perusahaan kantor konsolidasi"],
        ["Laporan Keuangan Perusahaan (Neraca, Laba Rugi, Arus Kas)", "Neraca, Laba Rugi, Arus Kas & CALK perusahaan", "perusahaan/finance/laporan/", "D6", "kantor", "", "laporan keuangan neraca laba rugi arus kas calk perusahaan"],
        ["Jurnal Umum & Bagan Akun (COA)", "Pembukuan akuntansi perusahaan", "perusahaan/finance/jurnal/", "D6", "kantor", "", "ju jurnal umum coa akun akuntansi"],
        ["HR Perusahaan — Ringkasan", "Ringkasan SDM studio, status karyawan & pengingat HR", "perusahaan/hr/", "D7", "kantor", "", "hr perusahaan sdm ringkasan"],
        ["HR Perusahaan — Data Karyawan (KAR)", "Direktori karyawan studio, kontrak kerja & status aktif", "perusahaan/hr/karyawan/", "D7", "kantor", "", "kar karyawan studio pegawai kontrak"],
        ["HR Perusahaan — Absensi & Cuti (ABK / CUTI)", "Rekap absensi studio & persetujuan pengajuan cuti", "perusahaan/hr/absensi/", "D7", "kantor", "", "abk cuti absensi izin karyawan"],
        ["HR Perusahaan — Penggajian (GAJI)", "Slip gaji bulanan, tunjangan & rekap payroll studio", "perusahaan/hr/gaji/", "D7", "kantor", "", "gaji payroll slip penggajian"],
        ["Pengadaan Perusahaan (Lintas Proyek)", "Pantau PO & vendor seluruh proyek", "perusahaan/pengadaan/", "D5", "kantor", "", "pengadaan perusahaan lintas proyek"],
        ["Administrasi Perusahaan — Ringkasan", "Ikhtisar surat, legalitas, aset & kontrak perusahaan", "perusahaan/administrasi/", "D8", "kantor", "", "administrasi perusahaan ringkasan"],
        ["Administrasi Perusahaan — Surat (SRP)", "Arsip surat masuk & keluar kantor", "perusahaan/administrasi/surat/", "D8", "kantor", "", "srp surat masuk keluar perusahaan"],
        ["Administrasi Perusahaan — Legalitas (LGP)", "Akta, NIB, SBU, IUJK & izin usaha perusahaan", "perusahaan/administrasi/legal/", "D8", "kantor", "", "lgp legalitas akta nib sbu izin usaha"],
        ["Administrasi Perusahaan — Aset & Inventaris (ASET)", "Daftar inventaris komputer, alat ukur & kendaraan studio", "perusahaan/administrasi/aset/", "D8", "kantor", "", "aset inventaris alat komputer kendaraan"],
        ["Administrasi Perusahaan — Kontrak & Langganan (KNP)", "Sewa kantor, software berlangganan & kontrak vendor tetap", "perusahaan/administrasi/kontrak/", "D8", "kantor", "", "knp kontrak langganan sewa software"],
        ["Master Data — Vendor & Pool", "Registri vendor, subkon, mandor & pustaka master", "data/", "D1", "kantor", "", "master data pool vendor subkon mandor"],
        ["Master Data — Pustaka AHSP Perusahaan", "Kelola set AHSP PUPR, DKI, do/ing & set kustom perusahaan", "data/ahsp/", "D1", "kantor", "", "master ahsp pustaka analisa set kustom"],
        ["Master Data — DHSP Perusahaan", "Daftar Harga Satuan Pekerjaan master lintas proyek", "data/dhsp/", "D1", "kantor", "", "master dhsp harga satuan pekerjaan"],
        ["Master Data — Harga Bahan, Jasa & Sewa per Kota", "Referensi harga dasar material/upah/sewa per kota & usulan harga", "data/harga/", "D1", "kantor", "", "master harga kota bahan upah sewa usulan"],
        ["Master Spesifikasi Material (Kelas A–D)", "Kelola referensi merek, kelas mutu A–D & standar SNI perusahaan", "data/spesifikasi/", "D1", "kantor", "", "master spesifikasi material kelas a b c d merek sni rks"],
        ["Situs Publik — Ringkasan", "Ikhtisar konten website publik, portofolio, tim & jurnal", "jurnal/", "D10", "kantor", "", "situs publik website ringkasan"],
        ["Konten Web Publik (CMS)", "Sunting teks & foto seluruh 34 halaman website publik", "jurnal/konten/", "D10", "kantor", "", "cms konten web publik teks foto landing page"],
        ["Portofolio Proyek Publik", "Atur urutan drag-drop, arsip & foto portofolio website", "jurnal/portofolio/", "D10", "kantor", "", "portofolio proyek website publik galeri"],
        ["Tim Studio Publik", "Kelola profil 1:1 tim yang tampil di halaman Studio", "jurnal/tim/", "D10", "kantor", "", "tim studio publik anggota profil"],
        ["Jurnal & Artikel Website", "Tulis dan terbitkan artikel jurnal publik", "jurnal/artikel/", "D10", "kantor", "", "jurnal artikel blog publik"],
        ["Akses, Akun & Keamanan (2FA / Backup)", "Kelola akun tim, peran kustom, persetujuan CEO, audit & backup DB", "akses/", "D11", "kantor", "", "akses akun pengguna user role peran 2fa backup keamanan"]
      ];

      function canItem(deck, minTier) {
        var sess = S() && S().session ? S().session() : {};
        if (minTier && S().atLeast && !S().atLeast(minTier)) return false;
        if (!deck || (S().atLeast && S().atLeast("CEO")) || sess.tier === "CEO") return true;
        if (window.DAPortal && DAPortal.allowedDecks) {
          try { return DAPortal.allowedDecks(sess).indexOf(deck) >= 0; } catch (e) {}
        }
        return true;
      }

      function gather(q) {
        var out = [], seen = {}, qLow = String(q || "").trim().toLowerCase();
        var tokens = qLow ? qLow.split(/\s+/).filter(Boolean) : [];
        var hasProj = !!(S() && S().current && S().current() && !(S().companyMode && S().companyMode()));
        var baseUrl = S() && S().base ? S().base() : "./";

        function matches(hay) {
          if (!tokens.length) return true;
          var h = hay.toLowerCase();
          for (var i = 0; i < tokens.length; i++) if (h.indexOf(tokens[i]) < 0) return false;
          return true;
        }
        function push(grp, cat, title, sub, meta, kw, act) {
          if (curFilter !== "all" && curFilter !== cat) return;
          var key = grp + "|" + title + "|" + sub;
          if (seen[key]) return;
          if (!matches(title + " " + sub + " " + meta + " " + grp + " " + (kw || ""))) return;
          seen[key] = 1;
          out.push({ grp: grp, title: title, sub: sub, meta: meta, act: act });
        }

        // 1. Katalog cepat (+ Buat Baru, Proyek, Kantor) — patuh RBAC
        CATALOG.forEach(function (c) {
          var title = c[0], sub = c[1], path = c[2], deck = c[3], cat = c[4], minTier = c[5], kw = c[6];
          if (!canItem(deck, minTier)) return;
          var isProjPath = cat === "proyek" || (cat === "create" && ["crm/", "data/"].every(function (x) { return path.indexOf(x) !== 0; }));
          if (isProjPath && !hasProj && cat === "create") return;
          var grp = cat === "create" ? "Buat cepat" : cat === "proyek" ? "Ruang proyek" : "Ruang kantor";
          var meta = cat === "create" ? "Buat" : deck;
          push(grp, cat, title, sub, meta, kw, function () { location.href = baseUrl + path; });
        });

        // 2. Ganti proyek aktif
        if (S() && S().projects && S().projects.list && (curFilter === "all" || curFilter === "proyek")) {
          var curCode = S().current ? S().current() : "";
          S().projects.list().forEach(function (p) {
            push("Ganti proyek", "proyek", p.name || p.code, p.code + (p.location ? " · " + p.location : ""), p.code === curCode ? "Aktif" : (p.stage || ""), p.client || "", function () {
              if (p.code !== curCode) { S().setCurrent(p.code); location.reload(); }
            });
          });
        }

        // 3. Dokumen proyek aktif + dokumen global (LEAD/PNW/VND)
        if (S() && S().docs && S().docs.list && (curFilter === "docs" || qLow.length >= 2)) {
          try {
            var docs = S().docs.list({}).slice(0, 120);
            try { docs = docs.concat(S().docs.list({ scope: "global" }).slice(0, 60)); } catch (e2) {}
            docs.forEach(function (d) {
              var href = S().href ? S().href(d.type, d.id) : null;
              if (!href) return;
              var extra = (d.data && (d.data.vendor || d.data.nama || d.data.pelapor || d.data.material || d.data.judul)) || "";
              push("Dokumen", "docs", (d.no || d.type) + (d.title ? " — " + d.title : (extra ? " — " + extra : "")), d.type + (extra && d.title ? " · " + extra : ""), d.status || "", extra, function () { location.href = href; });
            });
          } catch (e) {}
        }

        return out.slice(0, curFilter === "all" && !qLow ? 16 : 32);
      }
      function paintChips() {
        if (!chipsEl) return;
        chipsEl.querySelectorAll("[data-cmd-f]").forEach(function (b) {
          var on = b.getAttribute("data-cmd-f") === curFilter;
          b.classList.toggle("is-on", on);
          b.setAttribute("aria-pressed", on ? "true" : "false");
        });
      }
      function paint() {
        paintChips();
        curItems = gather(inp ? inp.value : "");
        if (curIdx >= curItems.length) curIdx = 0;
        if (!curItems.length) {
          listEl.innerHTML = '<div class="ui-cmd__empty">Tidak ada menu, aksi, proyek, atau dokumen yang cocok. Coba kata kunci lain (mis. <em>terima barang</em>, <em>belanja</em>, <em>PO</em>, <em>BAST</em>).</div>';
          return;
        }
        var html = "", lastGrp = "";
        curItems.forEach(function (it, i) {
          if (it.grp !== lastGrp) {
            html += '<div class="ui-cmd__grp">' + esc(it.grp) + "</div>";
            lastGrp = it.grp;
          }
          html += '<button type="button" class="ui-cmd__item' + (i === curIdx ? " is-on" : "") + '" role="option" aria-selected="' + (i === curIdx ? "true" : "false") + '" data-cmd-idx="' + i + '">' +
            '<span class="ui-cmd__main"><strong>' + esc(it.title) + "</strong>" + (it.sub ? '<span class="ui-cmd__sub">' + esc(it.sub) + "</span>" : "") + "</span>" +
            (it.meta ? '<span class="ui-cmd__meta">' + esc(it.meta) + "</span>" : "") +
            "</button>";
        });
        listEl.innerHTML = html;
      }
      function close() {
        if (!el || el.hidden) return;
        el.hidden = true;
        document.body.classList.remove("ui-modal-open");
        if (prevFocus && prevFocus.focus) try { prevFocus.focus(); } catch (e) {}
      }
      function open(initialFilter) {
        prevFocus = document.activeElement;
        curFilter = initialFilter || "all";
        if (!el) {
          el = document.createElement("div");
          el.className = "ui-cmd";
          el.setAttribute("role", "dialog");
          el.setAttribute("aria-modal", "true");
          el.setAttribute("aria-label", "Pencarian cepat & buat dokumen");
          el.innerHTML =
            '<div class="ui-cmd__back" data-cmd-close></div>' +
            '<div class="ui-cmd__box">' +
              '<div class="ui-cmd__head">' +
                '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/></svg>' +
                '<input type="search" class="ui-cmd__in" placeholder="Cari halaman, buat dokumen, atau ketik: terima barang, belanja, BAST, PO-…" aria-label="Cari cepat">' +
                '<button type="button" class="ui-cmd__esc" data-cmd-close>Esc</button>' +
              '</div>' +
              '<div class="ui-cmd__chips" role="group" aria-label="Saring kategori">' +
                '<button type="button" class="ui-cmd__chip" data-cmd-f="all">Semua</button>' +
                '<button type="button" class="ui-cmd__chip" data-cmd-f="create">+ Buat baru</button>' +
                '<button type="button" class="ui-cmd__chip" data-cmd-f="proyek">Proyek</button>' +
                '<button type="button" class="ui-cmd__chip" data-cmd-f="kantor">Kantor</button>' +
                '<button type="button" class="ui-cmd__chip" data-cmd-f="docs">Dokumen</button>' +
              '</div>' +
              '<div class="ui-cmd__list" role="listbox"></div>' +
              '<div class="ui-cmd__foot"><span>↑↓ pilih · Enter buka · Esc tutup</span><span>do/ing portal</span></div>' +
            '</div>';
          document.body.appendChild(el);
          inp = el.querySelector(".ui-cmd__in");
          listEl = el.querySelector(".ui-cmd__list");
          chipsEl = el.querySelector(".ui-cmd__chips");
          el.addEventListener("click", function (ev) {
            if (ev.target.closest("[data-cmd-close]")) { close(); return; }
            var cf = ev.target.closest("[data-cmd-f]");
            if (cf) { curFilter = cf.getAttribute("data-cmd-f"); curIdx = 0; paint(); inp.focus(); return; }
            var b = ev.target.closest("[data-cmd-idx]");
            if (b) {
              var it = curItems[parseInt(b.getAttribute("data-cmd-idx"), 10)];
              close();
              if (it && it.act) it.act();
            }
          });
          inp.addEventListener("input", function () { curIdx = 0; paint(); });
          inp.addEventListener("keydown", function (ev) {
            if (ev.key === "Escape") { ev.preventDefault(); close(); }
            else if (ev.key === "ArrowDown" && curItems.length) { ev.preventDefault(); curIdx = (curIdx + 1) % curItems.length; paint(); var on = listEl.querySelector(".is-on"); if (on) on.scrollIntoView({ block: "nearest" }); }
            else if (ev.key === "ArrowUp" && curItems.length) { ev.preventDefault(); curIdx = (curIdx - 1 + curItems.length) % curItems.length; paint(); var on2 = listEl.querySelector(".is-on"); if (on2) on2.scrollIntoView({ block: "nearest" }); }
            else if (ev.key === "Enter" && curItems[curIdx]) { ev.preventDefault(); var act = curItems[curIdx].act; close(); if (act) act(); }
          });
        }
        el.hidden = false;
        document.body.classList.add("ui-modal-open");
        inp.value = "";
        curIdx = 0;
        paint();
        inp.focus();
      }
      document.addEventListener("keydown", function (ev) {
        if ((ev.ctrlKey || ev.metaKey) && String(ev.key || "").toLowerCase() === "k") {
          ev.preventDefault();
          if (el && !el.hidden) close(); else open("all");
        } else if (ev.key === "/" && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
          var t = ev.target;
          if (!t || (!/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && !t.isContentEditable)) {
            if (!el || el.hidden) { ev.preventDefault(); open("all"); }
          }
        }
      });
      return open;
    })();
    var cmdBtn = $("#ui-cmd");
    if (cmdBtn) cmdBtn.addEventListener("click", function () { cmdOpen("all"); });
    var quickNewBtn = $("#ui-quicknew");
    if (quickNewBtn) quickNewBtn.addEventListener("click", function () { cmdOpen("create"); });

    $("#ui-undo").addEventListener("click", DAUndo.undo);
    $("#ui-redo").addEventListener("click", DAUndo.redo);

    function triggerManualSync() {
      if (!S() || !S().sync) return;
      S().sync({ manual: true }).then(function (r) {
        renderSyncPill();
        if (r && r.ok) toast("Sinkronisasi selesai.", "ok", { ms: 2400 });
        else if (r && r.offline) toast("Sedang offline. Perubahan disimpan di antrean.", "warn", { ms: 3200 });
        else if (r && !r.unauthenticated) toast((r && r.error) || "Sinkronisasi gagal.", "bad", { ms: 3500 });
      });
    }
    $("#ui-sync").addEventListener("click", triggerManualSync);

    var bell = $("#ui-bell"), panel = $("#ui-notif");
    var acctBtn = $("#ui-acct-btn"), acctMenu = $("#ui-acct-menu");
    var scrim = document.getElementById("ui-pop-scrim");
    if (!scrim) {
      scrim = document.createElement("div");
      scrim.id = "ui-pop-scrim";
      scrim.className = "ui-pop-scrim";
      scrim.hidden = true;
      document.body.appendChild(scrim);
    }
    // Tambahkan tombol tutup (×) di kepala menu akun untuk ponsel
    var acctHead = acctMenu.querySelector(".ui-acct__head");
    if (acctHead && !acctHead.querySelector(".ui-acct__close")) {
      var xBtn = document.createElement("button");
      xBtn.type = "button";
      xBtn.className = "ui-acct__close";
      xBtn.setAttribute("aria-label", "Tutup menu akun");
      xBtn.textContent = "×";
      xBtn.addEventListener("click", function (ev) { ev.stopPropagation(); closeAcct(); acctBtn.focus(); });
      acctHead.appendChild(xBtn);
    }
    var acctOrigin = acctMenu.parentNode, panelOrigin = panel.parentNode;
    function syncScrim() {
      var anyOpen = !panel.hidden || !acctMenu.hidden;
      scrim.hidden = !anyOpen;
      document.body.classList.toggle("ui-pop-open", anyOpen);
    }
    function mountPop(el, open) {
      if (open && window.innerWidth <= 700) {
        if (el.parentNode !== document.body) document.body.appendChild(el);
      } else {
        var orig = el === acctMenu ? acctOrigin : panelOrigin;
        if (orig && el.parentNode !== orig) orig.appendChild(el);
      }
    }
    function closePanel() { panel.hidden = true; mountPop(panel, false); bell.setAttribute("aria-expanded", "false"); syncScrim(); }
    function closeAcct() { acctMenu.hidden = true; mountPop(acctMenu, false); acctBtn.setAttribute("aria-expanded", "false"); syncScrim(); }
    scrim.addEventListener("click", function () { closePanel(); closeAcct(); });

    bell.addEventListener("click", function (e) {
      e.stopPropagation();
      closeAcct();
      if (panel.hidden) { fillPanel(panel, notifList()); mountPop(panel, true); panel.hidden = false; bell.setAttribute("aria-expanded", "true"); syncScrim(); } else closePanel();
    });
    panel.addEventListener("click", function (e) {
      e.stopPropagation();
      if (e.target.closest('[data-notif="all"]')) { S().notif.readAll(); renderBell(); return; }
      if (e.target.closest('[data-notif="profile"]')) { closePanel(); profile(); return; }
      var a = e.target.closest("[data-notif-id]");
      if (a) { S().notif.read(a.getAttribute("data-notif-id")); if (a.getAttribute("href") === "#") { e.preventDefault(); renderBell(); } }
    });

    acctBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      closePanel();
      if (acctMenu.hidden) {
        updateAcctDisplay();
        renderSyncPill();
        mountPop(acctMenu, true);
        acctMenu.hidden = false;
        acctBtn.setAttribute("aria-expanded", "true");
        syncScrim();
        var firstItem = acctMenu.querySelector('[role="menuitem"]');
        if (firstItem && window.innerWidth > 700) firstItem.focus();
      } else closeAcct();
    });
    acctMenu.addEventListener("keydown", function (e) {
      var items = Array.prototype.slice.call(acctMenu.querySelectorAll('[role="menuitem"]'));
      var idx = items.indexOf(document.activeElement);
      if (e.key === "ArrowDown") { e.preventDefault(); items[(idx + 1) % items.length].focus(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); items[(idx - 1 + items.length) % items.length].focus(); }
      else if (e.key === "Escape") { e.preventDefault(); closeAcct(); acctBtn.focus(); }
    });
    acctMenu.addEventListener("click", function (e) {
      e.stopPropagation();
      var item = e.target.closest("[data-acct]");
      if (!item) return;
      var act = item.getAttribute("data-acct");
      closeAcct();
      if (act === "profile") profile();
      else if (act === "chpass" && window.DAPortal && DAPortal.openChangePassword) DAPortal.openChangePassword();
      else if (act === "security" && window.DAPortal && DAPortal.openSecurity) DAPortal.openSecurity();
      else if (act === "sync") triggerManualSync();
      else if (act === "logout") {
        if (window.DAPortal && DAPortal.logout) DAPortal.logout();
        else if (legacyLogout) legacyLogout.click();
      }
    });

    document.addEventListener("click", function () {
      if (!panel.hidden) closePanel();
      if (!acctMenu.hidden) closeAcct();
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        if (!panel.hidden) { closePanel(); bell.focus(); }
        if (!acctMenu.hidden) { closeAcct(); acctBtn.focus(); }
      }
    });

    notifyU(); renderBell(); renderSyncPill(); updateAcctDisplay();

    // notifikasi baru sejak kunjungan terakhir → toast
    try {
      var seen = sessionStorage.getItem(seenKey) || "";
      var fresh = notifList().filter(function (n) { return !n.read && n.time > seen; });
      if (fresh.length) toast(fresh.length === 1 ? fresh[0].text : fresh.length + " notifikasi baru", "info", { href: fresh.length === 1 && fresh[0].href ? safeHref(fresh[0].href) : null, ms: 6000 });
      sessionStorage.setItem(seenKey, new Date().toISOString());
    } catch (e) {}
    window.addEventListener("storage", function (e) {
      if (e.key === "da_notif") renderBell();
      if (e.key === "da_session" || e.key === "da_users") updateAcctDisplay();
    });
    if (S().on) {
      S().on("notif", renderBell);
      S().on("sync", renderSyncPill);
      S().on("session", updateAcctDisplay);
      S().on("users", updateAcctDisplay);
    }
  }

  /* Tab bagian (mengelompokkan panel panjang di D11 Akses & D10 Jurnal/Situs agar tidak perlu scroll panjang) */
  function initSectionTabs() {
    var navs = document.querySelectorAll("[data-sec-tabs]");
    if (!navs.length) return;
    navs.forEach(function (nav) {
      var scope = nav.parentElement || document;
      var btns = Array.prototype.slice.call(nav.querySelectorAll("[data-sec-tab]"));
      var panels = Array.prototype.slice.call(scope.querySelectorAll("[data-sec-panel]"));
      if (!btns.length || !panels.length) return;

      var isVisibleBtn = function (b) { return b && !b.hidden && b.style.display !== "none"; };
      var activate = function (tabId, updateHash) {
        var targetBtn = btns.filter(function (b) { return b.getAttribute("data-sec-tab") === tabId && isVisibleBtn(b); })[0];
        if (!targetBtn) {
          targetBtn = btns.filter(isVisibleBtn)[0] || btns[0];
          tabId = targetBtn ? targetBtn.getAttribute("data-sec-tab") : "";
        }
        btns.forEach(function (b) {
          var on = b.getAttribute("data-sec-tab") === tabId;
          b.setAttribute("aria-selected", on ? "true" : "false");
          b.classList.toggle("is-active", on);
        });
        panels.forEach(function (p) {
          var tags = String(p.getAttribute("data-sec-panel") || "").split(/\s+/);
          var on = tags.indexOf(tabId) >= 0;
          p.classList.toggle("is-tab-hidden", !on);
        });
        if (updateHash && tabId) {
          try { history.replaceState(null, "", "#tab-" + encodeURIComponent(tabId)); } catch (e) {}
        }
      };

      var pickFromHash = function () {
        var h = (location.hash || "").replace(/^#/, "");
        if (!h) return "";
        if (h.indexOf("tab-") === 0) return decodeURIComponent(h.slice(4));
        // Deep-link ID (mis. #persetujuan, #keamanan, #identitas, #data-browser) → cari panel yang memuat ID tersebut
        var targetEl = document.getElementById(h);
        if (targetEl) {
          var holder = targetEl.hasAttribute("data-sec-panel") ? targetEl : (targetEl.closest ? targetEl.closest("[data-sec-panel]") : null);
          if (holder) {
            var firstTag = String(holder.getAttribute("data-sec-panel") || "").trim().split(/\s+/)[0];
            if (firstTag) {
              setTimeout(function () { try { targetEl.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (e) {} }, 60);
              return firstTag;
            }
          }
        }
        return "";
      };

      if (!nav._daSecBound) {
        nav._daSecBound = true;
        btns.forEach(function (b) {
          b.addEventListener("click", function () {
            activate(b.getAttribute("data-sec-tab"), true);
          });
        });
        window.addEventListener("hashchange", function () {
          var t = pickFromHash();
          if (t) activate(t, false);
        });
      }
      var initTab = pickFromHash() || nav.getAttribute("data-sec-default") || (btns[0] && btns[0].getAttribute("data-sec-tab")) || "";
      activate(initTab, false);
    });
  }

  window.addEventListener("da:session-ready", function () {
    if (!S() || !$(".topbar")) return;
    DASign.seed();
    mountBar();
    updateAcctDisplay();
    initSectionTabs();
    enforceMandatoryProfilePhoto();
  });
  ready(initSectionTabs);

  ready(function () {
    // Auto-scroll item aktif di sidenav dan subnav agar terlihat pada rute dalam
    [".sidenav li:not([hidden]):not([data-navtpl]) a[aria-current='page']", ".subnav a[aria-current='page']"].forEach(function (sel) {
      var active = document.querySelector(sel);
      if (active && typeof active.scrollIntoView === "function") {
        try { active.scrollIntoView({ block: "nearest", inline: "nearest" }); } catch (e) {}
      }
    });
    if (!S() || !$(".topbar")) return;
    if (!S().load("da_session", null) && !document.body.hasAttribute("data-deck")) return;
    DASign.seed();
    mountBar();
  });

  /* pratinjau A4 (.fx-paper) & container .deck-fit: ResizeObserver + CSS transform: scale() tanpa MutationObserver DOM 1-Hz */
  var paperRO = null;
  function fitPaper(w) {
    if (!w || !w.isConnected) return;
    var r = w.querySelector(":scope > .report") || w.querySelector(":scope > .deck-fit__inner");
    if (!r) return;
    r.style.transformOrigin = "";
    r.style.transform = "";
    r.style.marginBottom = "";
    var cs = getComputedStyle(w);
    var avail = w.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    var naturalW = r.offsetWidth;
    if (!naturalW || avail <= 0) return;
    var z = Math.min(1, avail / naturalW);
    if (z < 0.999) {
      r.style.transformOrigin = "top left";
      r.style.transform = "scale(" + z.toFixed(4) + ")";
      r.style.marginBottom = (-Math.round(r.offsetHeight * (1 - z))) + "px";
    }
  }
  function fitPapers() {
    var list = document.querySelectorAll(".fx-paper, .deck-fit");
    Array.prototype.forEach.call(list, function (w) {
      if (paperRO && !w._daRo) { w._daRo = true; paperRO.observe(w); }
      fitPaper(w);
    });
  }
  ready(function () {
    if (window.ResizeObserver) {
      paperRO = new ResizeObserver(function (entries) {
        entries.forEach(function (ent) { fitPaper(ent.target); });
      });
    }
    window.addEventListener("resize", fitPapers);
    fitPapers();
  });

  /* Petunjuk geser: pudar di tepi strip/tabel yang masih bisa digulir (sh-l / sh-r) */
  var HINT_SEL = ".subnav, .tabs [role='tablist'], .fx-tabs, .table-wrap, .rtable-wrap, .fx-twrap, .tb-scroll";
  function hintOne(el) {
    var max = el.scrollWidth - el.clientWidth;
    var l = max > 4 && el.scrollLeft > 4, r = max > 4 && el.scrollLeft < max - 4;
    el.classList.toggle("sh-l", l); el.classList.toggle("sh-r", r);
  }
  function hintAll() {
    Array.prototype.forEach.call(document.querySelectorAll(HINT_SEL), function (el) {
      if (!el._daSh) { el._daSh = true; el.addEventListener("scroll", function () { hintOne(el); }, { passive: true }); }
      hintOne(el);
    });
  }
  /* [COMPACT] ponsel (<= 640px): panel sekunder dilipat (tabel panjang & teks pengantar ditangani forms.js). Semua isi tetap ada. */
  var mqC = window.matchMedia ? window.matchMedia("(max-width: 640px)") : null;
  var FOLD_SEL = "#dash-appr-panel, .panel.am-note, [data-fold]";
  function compact() { return !!(mqC && mqC.matches); }
  function qsa(q) { return Array.prototype.slice.call(document.querySelectorAll(q)); }
  function foldPanels() {
    var on = compact();
    qsa(FOLD_SEL).forEach(function (p) {
      var h = p.querySelector("h2, h3"); if (!h) return;
      if (!on) {
        if (p._daFold) { p.classList.remove("fold", "is-folded"); h.removeAttribute("role"); h.removeAttribute("tabindex"); h.removeAttribute("aria-expanded"); p._daFold = 0; }
        return;
      }
      p._daFold = 1; p.classList.add("fold");
      if (!p._daUser) p.classList.toggle("is-folded", !(p.id === "dash-appr-panel" && p.querySelector("#approval-list li")));
      h.setAttribute("role", "button"); h.setAttribute("tabindex", "0");
      h.setAttribute("aria-expanded", p.classList.contains("is-folded") ? "false" : "true");
    });
  }
  function toggleFold(h) {
    var p = h.parentElement; if (!p || !p.classList.contains("fold")) return;
    p._daUser = 1; p.classList.toggle("is-folded");
    h.setAttribute("aria-expanded", p.classList.contains("is-folded") ? "false" : "true");
  }
  function kpiTitles() {
    qsa(".kpi > :nth-child(n+3)").forEach(function (e) { var t = e.textContent.trim(); if (e.title !== t) e.title = t; });
  }
  function passAll() { hintAll(); foldPanels(); kpiTitles(); }
  var hintQ = 0;
  function hintSoon() { if (hintQ) return; hintQ = setTimeout(function () { hintQ = 0; passAll(); }, 60); }
  ready(function () {
    passAll();
    window.addEventListener("resize", hintSoon);
    window.addEventListener("load", hintSoon);
    if (mqC && mqC.addEventListener) mqC.addEventListener("change", hintSoon);
    if (window.MutationObserver) new MutationObserver(hintSoon).observe(document.body, { childList: true, subtree: true });
    document.addEventListener("click", function (e) {
      var h = compact() && e.target.closest && e.target.closest(".fold > h2, .fold > h3");
      if (h && !e.target.closest("a, button, input, select")) toggleFold(h);
    });
    document.addEventListener("keydown", function (e) {
      if ((e.key === "Enter" || e.key === " ") && e.target.matches && e.target.matches(".fold > h2, .fold > h3")) { e.preventDefault(); toggleFold(e.target); }
    });
    /* papan ketik layar sentuh: bidang yang fokus tidak boleh tertutup */
    document.addEventListener("focusin", function (e) {
      var t = e.target;
      if (!t || !/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || !window.matchMedia || !matchMedia("(pointer: coarse)").matches) return;
      setTimeout(function () { try { if (document.activeElement === t) t.scrollIntoView({ block: "center", behavior: "smooth" }); } catch (x) {} }, 320);
    });
  });

  window.DAUI = {
    alert: uiAlert, confirm: uiConfirm, prompt: uiPrompt, toast: toast, modal: modal,
    esc: esc, stamp: stamp, profile: profile, fitPapers: fitPapers, safeHref: safeHref,
    native: { alert: nativeAlert, confirm: nativeConfirm, prompt: nativePrompt }
  };
  window.DAUndo = DAUndo;
  window.DASign = DASign;
})();
