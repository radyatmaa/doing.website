/* =========================================================
   do/ing architecture — Public AI Architectural Consultant Chatbox → Auto-Lead CRM (D2)
   - Hanya muncul bila diaktifkan oleh CEO & Gemini API Key sudah terpasang di server.
   - Desain monokrom arsitektural minimalis selaras website, ramah HP.
   - Menggali brief proyek dan mengirimnya langsung menjadi kartu LEAD-YYYY-NNN di CRM Portal.
   ========================================================= */
(function () {
  "use strict";
  if (location.protocol === "file:" || !window.fetch) return;

  var LANG = (document.documentElement.getAttribute("lang") || "id").slice(0, 2).toLowerCase() === "en" ? "en" : "id";
  var T = LANG === "en"
    ? {
        fab: "Ask AI",
        title: "do/ing AI Consultant",
        sub: "Architecture & Design-Build",
        placeholder: "Ask about design, build, renovation, or process…",
        send: "Send",
        close: "Close",
        chips: ["New house Design & Build", "Renovation / add a floor", "Interior design & build"],
        leadToggle: "Send Brief to Team",
        leadTitle: "Send Project Brief to Studio",
        name: "Full name *",
        wa: "WhatsApp number *",
        email: "Email address *",
        loc: "Project location *",
        summary: "Project summary *",
        submitLead: "Submit Brief to CRM",
        submitting: "Sending…",
        thinking: "Thinking…"
      }
    : {
        fab: "Tanya AI",
        title: "Konsultan AI do/ing",
        sub: "Arsitektur & Design-Build",
        placeholder: "Tanya soal bangun rumah, renovasi, interior, atau proses…",
        send: "Kirim",
        close: "Tutup",
        chips: ["Bangun rumah baru", "Renovasi / tambah lantai", "Desain & build interior"],
        leadToggle: "Kirim Brief ke Tim",
        leadTitle: "Kirim Brief Proyek ke Studio",
        name: "Nama lengkap *",
        wa: "Nomor WhatsApp *",
        email: "Alamat email *",
        loc: "Lokasi proyek *",
        summary: "Ringkasan rencana proyek *",
        submitLead: "Kirim Brief ke Tim",
        submitting: "Mengirim…",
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
    var draft = { nama: "", whatsapp: "", email: "", lokasi: "", tipe: "", luas: "", budget: "", mulai: "", pesan: "" };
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

    // Header
    var head = h("div", "da-chat__head");
    var headInfo = h("div");
    headInfo.appendChild(h("p", "da-chat__eyebrow", T.sub));
    headInfo.appendChild(h("h2", "da-chat__title", T.title));
    var headBtns = h("div", "da-chat__head-btns");
    var leadBtn = h("button", "da-chat__lead-btn", T.leadToggle);
    leadBtn.type = "button";
    var closeBtn = h("button", "da-chat__close", "×");
    closeBtn.type = "button";
    closeBtn.setAttribute("aria-label", T.close);
    headBtns.appendChild(leadBtn);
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

    // Inline Brief → CRM Drawer
    var leadForm = h("form", "da-chat__lead");
    leadForm.hidden = true;
    leadForm.appendChild(h("p", "da-chat__lead-h", T.leadTitle));
    var inNama = h("input"); inNama.type = "text"; inNama.placeholder = T.name; inNama.required = true; inNama.maxLength = 100;
    var inWa = h("input"); inWa.type = "tel"; inWa.inputMode = "tel"; inWa.placeholder = T.wa; inWa.required = true; inWa.maxLength = 30;
    var inEmail = h("input"); inEmail.type = "email"; inEmail.inputMode = "email"; inEmail.placeholder = T.email; inEmail.required = true; inEmail.maxLength = 160;
    var inLok = h("input"); inLok.type = "text"; inLok.placeholder = T.loc; inLok.required = true; inLok.maxLength = 150;
    var inPesan = h("textarea"); inPesan.rows = 2; inPesan.placeholder = T.summary; inPesan.required = true; inPesan.maxLength = 2000;
    var leadErr = h("p", "da-chat__lead-err"); leadErr.hidden = true;
    var leadAct = h("div", "da-chat__lead-act");
    var leadSubmit = h("button", "btn btn--primary btn--sm", T.submitLead); leadSubmit.type = "submit";
    var leadCancel = h("button", "btn btn--secondary btn--sm", T.close); leadCancel.type = "button";
    leadCancel.addEventListener("click", function () { leadForm.hidden = true; });
    leadAct.appendChild(leadSubmit);
    leadAct.appendChild(leadCancel);
    [inNama, inWa, inEmail, inLok, inPesan, leadErr, leadAct].forEach(function (el) { leadForm.appendChild(el); });
    panel.appendChild(leadForm);

    // Input bar
    var form = h("form", "da-chat__bar");
    var input = h("input", "da-chat__in");
    input.type = "text";
    input.maxLength = 1000;
    input.placeholder = T.placeholder;
    input.autocomplete = "off";
    var sendBtn = h("button", "da-chat__send", T.send);
    sendBtn.type = "submit";
    form.appendChild(input);
    form.appendChild(sendBtn);
    panel.appendChild(form);

    document.body.appendChild(fab);
    document.body.appendChild(panel);

    function addBubble(role, text) {
      var b = h("div", "da-chat__msg da-chat__msg--" + role, text);
      msgs.appendChild(b);
      msgs.scrollTop = msgs.scrollHeight;
      return b;
    }

    function syncLeadInputs() {
      if (draft.nama && !inNama.value) inNama.value = draft.nama;
      if (draft.whatsapp && !inWa.value) inWa.value = draft.whatsapp;
      if (draft.email && !inEmail.value) inEmail.value = draft.email;
      if (draft.lokasi && !inLok.value) inLok.value = draft.lokasi;
      if (draft.pesan && !inPesan.value) inPesan.value = draft.pesan;
      else if (!inPesan.value && history.length) {
        var userLines = history.filter(function (x) { return x.role === "user"; }).map(function (x) { return x.text; });
        if (userLines.length) inPesan.value = userLines.join(" | ").slice(0, 600);
      }
    }

    addBubble("model", (LANG === "en" ? cfg.greetingEn : cfg.greetingId) || "");

    function toggle(open) {
      var next = typeof open === "boolean" ? open : panel.hidden;
      panel.hidden = !next;
      fab.setAttribute("aria-expanded", next ? "true" : "false");
      if (next) input.focus();
    }

    fab.addEventListener("click", function () { toggle(); });
    closeBtn.addEventListener("click", function () { toggle(false); });
    leadBtn.addEventListener("click", function () {
      syncLeadInputs();
      leadForm.hidden = !leadForm.hidden;
      if (!leadForm.hidden) inNama.focus();
    });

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
        body: JSON.stringify({ action: "message", lang: LANG, message: text, history: history.slice(-8) })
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
          if (d.extracted && typeof d.extracted === "object") {
            Object.keys(draft).forEach(function (k) {
              if (d.extracted[k]) draft[k] = d.extracted[k];
            });
          }
          if (d.readyForBrief && !leadSubmitted) {
            syncLeadInputs();
            leadForm.hidden = false;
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
          input.focus();
        });
    }

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var txt = input.value.trim();
      if (!txt) return;
      input.value = "";
      sendMsg(txt);
    });

    leadForm.addEventListener("submit", function (e) {
      e.preventDefault();
      leadErr.hidden = true;
      var nama = inNama.value.trim();
      var wa = inWa.value.trim();
      var email = inEmail.value.trim();
      var lok = inLok.value.trim();
      var pesan = inPesan.value.trim();
      var digits = wa.replace(/\D/g, "");
      if (!nama || digits.length < 9 || digits.length > 16 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || !lok || !pesan) {
        leadErr.textContent = LANG === "en"
          ? "Please complete all fields (valid WhatsApp & email required)."
          : "Lengkapi semua kolom (termasuk WhatsApp 9–16 digit & email valid).";
        leadErr.hidden = false;
        return;
      }
      leadSubmit.disabled = true;
      leadSubmit.textContent = T.submitting;
      fetch(API, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          action: "submit_lead",
          lang: LANG,
          nama: nama,
          whatsapp: wa,
          email: email,
          lokasi: lok,
          tipe: draft.tipe,
          luas: draft.luas,
          budget: draft.budget,
          mulai: draft.mulai,
          pesan: pesan,
          halaman: location.pathname
        })
      })
        .then(function (r) { return r.json().catch(function () { return { ok: false }; }); })
        .then(function (d) {
          if (!d || !d.ok) {
            leadErr.textContent = (d && d.message) || "Gagal mengirim brief.";
            leadErr.hidden = false;
            return;
          }
          leadSubmitted = true;
          leadForm.hidden = true;
          addBubble("model", d.message || "Brief berhasil dikirim ke tim.");
        })
        .catch(function () {
          leadErr.textContent = LANG === "en" ? "Failed to send. Please use WhatsApp." : "Gagal terhubung. Silakan gunakan WhatsApp.";
          leadErr.hidden = false;
        })
        .finally(function () {
          leadSubmit.disabled = false;
          leadSubmit.textContent = T.submitLead;
        });
    });

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !panel.hidden) toggle(false);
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
