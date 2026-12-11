/* =========================================================
   do/ing architecture — Pop-up "Tanya Kami" (AI Consultant → Auto-Lead CRM D2)
   - Hanya muncul bila diaktifkan oleh CEO & Gemini API Key sudah terpasang di server.
   - AI menggali kebutuhan, merangkum & menginterpretasikan brief, lalu otomatis push ke CRM D2.
   ========================================================= */
(function () {
  "use strict";
  if (location.protocol === "file:" || !window.fetch) return;

  var LANG = (document.documentElement.getAttribute("lang") || "id").slice(0, 2).toLowerCase() === "en" ? "en" : "id";
  var T = LANG === "en"
    ? {
        fab: "Ask Us",
        title: "Ask Us — do/ing",
        sub: "Architecture & Design-Build",
        placeholder: "Ask about design, build, renovation, or process…",
        send: "Send",
        close: "Close",
        chips: ["New house Design & Build", "Renovation / add a floor", "Interior design & build"],
        briefBadge: "Project Brief Sent to Studio",
        thinking: "Thinking…"
      }
    : {
        fab: "Tanya Kami",
        title: "Tanya Kami — do/ing",
        sub: "Arsitektur & Design-Build",
        placeholder: "Tanya soal bangun rumah, renovasi, interior, atau proses…",
        send: "Kirim",
        close: "Tutup",
        chips: ["Bangun rumah baru", "Renovasi / tambah lantai", "Desain & build interior"],
        briefBadge: "Rangkuman Brief Terkirim ke Tim",
        thinking: "Mengetik…"
      };

  var SITE_ROOT = (function () {
    var sc = document.querySelector('script[src*="assets/js/chat.js"]');
    if (sc) {
      var s = sc.getAttribute("src") || "";
      var idx = s.indexOf("assets/js/chat.js");
      if (idx >= 0) return s.slice(0, idx);
    }
    return "/";
  })();
  var API = SITE_ROOT + "portal/api/chat.php";

  function h(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function mount(cfg) {
    var history = [];
    var busy = false;
    var leadSubmitted = false;

    var fab = h("button", "da-chat-fab");
    fab.type = "button";
    fab.setAttribute("aria-label", T.title);
    fab.setAttribute("aria-expanded", "false");
    fab.appendChild(h("span", "da-chat-fab__dot"));
    fab.appendChild(h("span", "", T.fab));

    var panel = h("section", "da-chat");
    panel.setAttribute("aria-label", T.title);
    panel.hidden = true;

    // Header (tanpa tombol form manual — AI sendiri yang merangkum & push brief)
    var head = h("div", "da-chat__head");
    var headInfo = h("div");
    headInfo.appendChild(h("p", "da-chat__eyebrow", T.sub));
    headInfo.appendChild(h("h2", "da-chat__title", T.title));
    var headBtns = h("div", "da-chat__head-btns");
    var closeBtn = h("button", "da-chat__close", "×");
    closeBtn.type = "button";
    closeBtn.setAttribute("aria-label", T.close);
    headBtns.appendChild(closeBtn);
    head.appendChild(headInfo);
    head.appendChild(headBtns);
    panel.appendChild(head);

    // Messages
    var msgs = h("div", "da-chat__msgs");
    msgs.setAttribute("role", "log");
    msgs.setAttribute("aria-live", "polite");
    panel.appendChild(msgs);

    // Starter chips
    var chipsRow = h("div", "da-chat__chips");
    T.chips.forEach(function (label) {
      var cb = h("button", "da-chat__chip", label);
      cb.type = "button";
      cb.addEventListener("click", function () {
        chipsRow.hidden = true;
        sendMsg(label);
      });
      chipsRow.appendChild(cb);
    });
    panel.appendChild(chipsRow);

    // Input bar (textarea auto-grow agar nyaman mengetik pesan panjang di HP)
    var form = h("form", "da-chat__bar");
    var input = h("textarea", "da-chat__in");
    input.rows = 1;
    input.maxLength = 1000;
    input.placeholder = T.placeholder;
    input.setAttribute("autocomplete", "off");
    input.setAttribute("enterkeyhint", "send");
    var sendBtn = h("button", "da-chat__send", T.send);
    sendBtn.type = "submit";
    form.appendChild(input);
    form.appendChild(sendBtn);
    panel.appendChild(form);

    document.body.appendChild(fab);
    document.body.appendChild(panel);

    function resizeInput() {
      input.style.height = "auto";
      input.style.height = Math.min(112, Math.max(40, input.scrollHeight)) + "px";
    }
    input.addEventListener("input", resizeInput);
    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        if (typeof form.requestSubmit === "function") form.requestSubmit();
        else form.dispatchEvent(new Event("submit", { cancelable: true }));
      }
    });

    function isMobile() { return window.innerWidth <= 640; }
    var baseViewportH = window.innerHeight;
    function syncMobileViewport() {
      if (panel.hidden || !isMobile()) {
        panel.style.height = "";
        panel.style.top = "";
        panel.style.bottom = "";
        panel.classList.remove("is-kbd");
        return;
      }
      var vv = window.visualViewport;
      if (vv) {
        var hPx = Math.max(220, Math.round(vv.height));
        var topPx = Math.max(0, Math.round(vv.offsetTop));
        panel.style.top = topPx + "px";
        panel.style.bottom = "auto";
        panel.style.height = hPx + "px";
        var kbdOpen = (baseViewportH - vv.height) > 120 || vv.height < window.innerHeight * 0.8;
        panel.classList.toggle("is-kbd", kbdOpen);
        if (kbdOpen) {
          requestAnimationFrame(function () { msgs.scrollTop = msgs.scrollHeight; });
        }
      }
    }
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", syncMobileViewport);
      window.visualViewport.addEventListener("scroll", syncMobileViewport);
    }
    window.addEventListener("resize", function () {
      if (panel.hidden) baseViewportH = window.innerHeight;
      syncMobileViewport();
    });
    input.addEventListener("focus", function () {
      setTimeout(function () {
        syncMobileViewport();
        msgs.scrollTop = msgs.scrollHeight;
      }, 120);
    });
    input.addEventListener("blur", function () {
      setTimeout(syncMobileViewport, 120);
    });

    function addBubble(role, text) {
      var b = h("div", "da-chat__msg da-chat__msg--" + role, text);
      msgs.appendChild(b);
      msgs.scrollTop = msgs.scrollHeight;
      return b;
    }

    function addBriefCard(leadNo, summary) {
      var card = h("div", "da-chat__brief-card");
      card.appendChild(h("p", "da-chat__brief-eyebrow", T.briefBadge + (leadNo ? " · " + leadNo : "")));
      if (summary) card.appendChild(h("p", "da-chat__brief-body", summary));
      msgs.appendChild(card);
      msgs.scrollTop = msgs.scrollHeight;
    }

    addBubble("model", (LANG === "en" ? cfg.greetingEn : cfg.greetingId) || "");

    function toggle(open) {
      var next = typeof open === "boolean" ? open : panel.hidden;
      panel.hidden = !next;
      fab.setAttribute("aria-expanded", next ? "true" : "false");
      document.body.classList.toggle("is-chat-open", next && isMobile());
      if (next) {
        baseViewportH = Math.max(baseViewportH, window.innerHeight);
        syncMobileViewport();
        msgs.scrollTop = msgs.scrollHeight;
        // Di desktop langsung fokus ke kolom ketik; di HP biarkan pengguna melihat sapaan & chips dulu
        if (!isMobile()) input.focus();
      } else {
        input.blur();
        syncMobileViewport();
      }
    }

    fab.addEventListener("click", function () { toggle(); });
    closeBtn.addEventListener("click", function () { toggle(false); });

    function sendMsg(text) {
      if (busy || !text) return;
      busy = true;
      chipsRow.hidden = true;
      addBubble("user", text);
      var typing = addBubble("model", T.thinking);
      typing.classList.add("is-typing");
      input.disabled = true;
      sendBtn.disabled = true;

      fetch(API, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          action: "message",
          lang: LANG,
          message: text,
          history: history.slice(-12),
          leadAlreadySubmitted: leadSubmitted,
          halaman: location.pathname
        })
      })
        .then(function (r) { return r.json().catch(function () { return { ok: false }; }); })
        .then(function (d) {
          typing.classList.remove("is-typing");
          if (!d || !d.ok) {
            typing.textContent = (d && d.message) || (LANG === "en" ? "Please try again or contact us on WhatsApp." : "Maaf, coba lagi atau hubungi kami via WhatsApp.");
            return;
          }
          typing.textContent = d.reply || "";
          history.push({ role: "user", text: text });
          history.push({ role: "model", text: d.reply || "" });
          if (d.leadSubmitted && !leadSubmitted) {
            leadSubmitted = true;
            addBriefCard(d.leadNo || "", d.briefSummary || "");
          }
          msgs.scrollTop = msgs.scrollHeight;
        })
        .catch(function () {
          typing.classList.remove("is-typing");
          typing.textContent = LANG === "en" ? "Connection error. Please reach us via WhatsApp." : "Gangguan koneksi. Silakan hubungi kami via WhatsApp.";
        })
        .finally(function () {
          busy = false;
          input.disabled = false;
          sendBtn.disabled = false;
          resizeInput();
          msgs.scrollTop = msgs.scrollHeight;
          if (!isMobile()) input.focus();
        });
    }

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var txt = input.value.trim();
      if (!txt) return;
      input.value = "";
      resizeInput();
      sendMsg(txt);
    });

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !panel.hidden) toggle(false);
    });

    document.addEventListener("da:lang-changed", function (ev) {
      var nl = ev && ev.detail && ev.detail.lang === "en" ? "en" : "id";
      LANG = nl;
      T = nl === "en"
        ? {
            fab: "Ask Us", title: "Ask Us — do/ing", sub: "Architecture & Design-Build",
            placeholder: "Ask about design, build, renovation, or process…", send: "Send", close: "Close",
            chips: ["New house Design & Build", "Renovation / add a floor", "Interior design & build"],
            briefBadge: "Project Brief Sent to Studio", thinking: "Thinking…"
          }
        : {
            fab: "Tanya Kami", title: "Tanya Kami — do/ing", sub: "Arsitektur & Design-Build",
            placeholder: "Tanya soal bangun rumah, renovasi, interior, atau proses…", send: "Kirim", close: "Tutup",
            chips: ["Bangun rumah baru", "Renovasi / tambah lantai", "Desain & build interior"],
            briefBadge: "Rangkuman Brief Terkirim ke Tim", thinking: "Mengetik…"
          };
      var fabTxt = fab.querySelector("span:last-child");
      if (fabTxt) fabTxt.textContent = T.fab;
      fab.setAttribute("aria-label", T.title);
      panel.setAttribute("aria-label", T.title);
      var subEl = panel.querySelector(".da-chat__eyebrow");
      var ttlEl = panel.querySelector(".da-chat__title");
      if (subEl) subEl.textContent = T.sub;
      if (ttlEl) ttlEl.textContent = T.title;
      closeBtn.setAttribute("aria-label", T.close);
      input.placeholder = T.placeholder;
      sendBtn.textContent = T.send;
      var chipBtns = chipsRow.querySelectorAll(".da-chat__chip");
      T.chips.forEach(function (lbl, idx) {
        if (chipBtns[idx]) chipBtns[idx].textContent = lbl;
      });
    });
  }

  function boot() {
    fetch(API + "?action=status&_=" + Date.now(), { cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (d && d.ok && d.enabled) mount(d);
      })
      .catch(function () {});
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
