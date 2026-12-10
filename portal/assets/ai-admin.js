/* =========================================================
   do/ing architecture — Panel Pengaturan AI Gemini (CEO) & Nomor WhatsApp Pop-up
   Dipakai di D10 › Jurnal & situs (portal/jurnal/index.html).
   ========================================================= */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  function base() { return document.body.getAttribute("data-base") || "../"; }
  function csrf() {
    if (window.DAPortal && typeof DAPortal.csrf === "function") { var t = DAPortal.csrf(); if (t) return t; }
    try { return sessionStorage.getItem("da_csrf") || ""; } catch (e) { return ""; }
  }
  function isCeo() { return window.DAStore && DAStore.atLeast ? !!DAStore.atLeast("CEO") : false; }
  function isHead() { return window.DAStore && DAStore.atLeast ? !!DAStore.atLeast("Head") : false; }

  function show(el, text, ok) {
    if (!el) return;
    el.textContent = text || "";
    el.hidden = !text;
    el.className = "form-msg" + (text ? (ok ? " form-msg--ok" : " form-msg--bad") : "");
  }

  function initAiConfig() {
    var root = $("ai-cfg-root");
    if (!root) return;
    var ceo = isCeo();
    var denied = $("ai-cfg-denied"), app = $("ai-cfg-app");
    if (denied) denied.hidden = ceo;
    if (app) app.hidden = !ceo;
    if (!ceo) return;

    var keyIn = $("ai-api-key");
    var modelSel = $("ai-model");
    var chatChk = $("ai-chat-on");
    var gId = $("ai-greet-id");
    var gEn = $("ai-greet-en");
    var statusEl = $("ai-cfg-status");
    var msgEl = $("ai-cfg-msg");
    var saveBtn = $("ai-cfg-save");
    var testBtn = $("ai-cfg-test");
    var clearBtn = $("ai-cfg-clear");

    function loadCfg() {
      fetch(base() + "api/ai.php?_=" + Date.now(), { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } })
        .then(function (r) { return r.json(); })
        .then(function (d) {
          if (!d || !d.ok) return;
          if (statusEl) {
            statusEl.textContent = d.configured
              ? "Status: Aktif · Key tersimpan terenkripsi (" + (d.maskedKey || "terpasang") + ")" + (d.fromEnv ? " · dari ENV" : "") + " · Model: " + (d.model || "gemini-2.5-flash")
              : "Status: Belum diatur. Masukkan Gemini API Key dari Google AI Studio (aistudio.google.com/apikey).";
          }
          if (modelSel && d.model) modelSel.value = d.model;
          if (chatChk) chatChk.checked = !!d.chatEnabled;
          if (gId && d.greetingId) gId.value = d.greetingId;
          if (gEn && d.greetingEn) gEn.value = d.greetingEn;
          if (clearBtn) clearBtn.hidden = !d.configured || !!d.fromEnv;
        })
        .catch(function () {
          if (statusEl) statusEl.textContent = "Server PHP AI belum tersedia di pratinjau lokal.";
        });
    }

    function postAi(payload) {
      var tok = csrf();
      return fetch(base() + "api/ai.php", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", Accept: "application/json", "X-CSRF-Token": tok },
        body: JSON.stringify(Object.assign({ csrf: tok }, payload))
      }).then(function (r) {
        return r.json().catch(function () { return { ok: false, message: "Respons server tidak valid (HTTP " + r.status + ")." }; });
      });
    }

    if (saveBtn) {
      saveBtn.addEventListener("click", function () {
        saveBtn.disabled = true;
        show(msgEl, "Menyimpan pengaturan AI…", true);
        postAi({
          action: "save_config",
          apiKey: keyIn ? keyIn.value.trim() : "",
          model: modelSel ? modelSel.value : "gemini-2.5-flash",
          chatEnabled: chatChk ? !!chatChk.checked : false,
          greetingId: gId ? gId.value.trim() : "",
          greetingEn: gEn ? gEn.value.trim() : ""
        }).then(function (d) {
          if (d && d.ok) {
            if (keyIn) keyIn.value = "";
            show(msgEl, d.message || "Tersimpan.", true);
            if (window.DAUI) DAUI.toast("Pengaturan AI Gemini tersimpan.", "ok");
            loadCfg();
          } else {
            show(msgEl, (d && d.message) || "Gagal menyimpan.", false);
          }
        }).catch(function () {
          show(msgEl, "Gagal terhubung ke server.", false);
        }).finally(function () {
          saveBtn.disabled = false;
        });
      });
    }

    if (testBtn) {
      testBtn.addEventListener("click", function () {
        testBtn.disabled = true;
        show(msgEl, "Menguji koneksi ke Gemini…", true);
        postAi({
          action: "test_key",
          apiKey: keyIn ? keyIn.value.trim() : "",
          model: modelSel ? modelSel.value : "gemini-2.5-flash"
        }).then(function (d) {
          if (d && d.ok) {
            show(msgEl, (d.message || "Berhasil.") + (d.reply ? " — \"" + d.reply + "\"" : ""), true);
          } else {
            show(msgEl, (d && d.message) || "Tes koneksi gagal.", false);
          }
        }).catch(function () {
          show(msgEl, "Tidak dapat menghubungi server.", false);
        }).finally(function () {
          testBtn.disabled = false;
        });
      });
    }

    if (clearBtn) {
      clearBtn.addEventListener("click", function () {
        if (!window.confirm("Hapus Gemini API Key yang tersimpan di server?")) return;
        clearBtn.disabled = true;
        postAi({ action: "save_config", clearKey: true, chatEnabled: false }).then(function (d) {
          if (d && d.ok) {
            show(msgEl, "API Key dihapus dan AI Chatbox dinonaktifkan.", true);
            loadCfg();
          } else {
            show(msgEl, (d && d.message) || "Gagal menghapus key.", false);
          }
        }).finally(function () {
          clearBtn.disabled = false;
        });
      });
    }

    loadCfg();
  }

  function initWaFloatConfig() {
    var root = $("wa-float-root");
    if (!root) return;
    var head = isHead();
    var denied = $("wa-float-denied"), app = $("wa-float-app");
    if (denied) denied.hidden = head;
    if (app) app.hidden = !head;
    if (!head) return;

    var mainNum = $("waf-main-num");
    var floatNum = $("waf-float-num");
    var dispIn = $("waf-display");
    var msgId = $("waf-msg-id");
    var msgEn = $("waf-msg-en");
    var saveBtn = $("waf-save");
    var msgEl = $("waf-msg");

    fetch(base() + "api/site-content.php?_=" + Date.now(), { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        var g = (d && d.ok && d.data && d.data.global) ? d.data.global : {};
        if (mainNum && g.wa_num) mainNum.value = g.wa_num;
        if (floatNum && g.wa_float_num) floatNum.value = g.wa_float_num;
        if (dispIn && g.wa_display) dispIn.value = g.wa_display;
        if (msgId && (g.wa_float_msg_id || g.wa_msg_id)) msgId.value = g.wa_float_msg_id || g.wa_msg_id;
        if (msgEn && (g.wa_float_msg_en || g.wa_msg_en)) msgEn.value = g.wa_float_msg_en || g.wa_msg_en;
      })
      .catch(function () {});

    if (saveBtn) {
      saveBtn.addEventListener("click", function () {
        var normNum = function (v) {
          var d = String(v || "").replace(/\D/g, "");
          if (d.indexOf("0") === 0) d = "62" + d.slice(1);
          return d;
        };
        var mn = normNum(mainNum ? mainNum.value : "");
        var fn = normNum(floatNum ? floatNum.value : "");
        if (!mn && !fn) {
          show(msgEl, "Isi minimal satu nomor WhatsApp (contoh: 6281234567890).", false);
          return;
        }
        saveBtn.disabled = true;
        show(msgEl, "Menyimpan & menyinkronkan ke situs publik…", true);
        var tok = csrf();
        fetch(base() + "api/site-content.php", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", Accept: "application/json", "X-CSRF-Token": tok },
          body: JSON.stringify({
            action: "patch_global",
            csrf: tok,
            global: {
              wa_num: mn || fn,
              wa_float_num: fn,
              wa_display: dispIn ? dispIn.value.trim() : "",
              wa_float_msg_id: msgId ? msgId.value.trim() : "",
              wa_float_msg_en: msgEn ? msgEn.value.trim() : ""
            }
          })
        })
          .then(function (r) { return r.json(); })
          .then(function (d) {
            if (d && d.ok) {
              if (mainNum && mn) mainNum.value = mn;
              if (floatNum && fn) floatNum.value = fn;
              show(msgEl, "Nomor WhatsApp Pop-up & tombol situs publik berhasil diperbarui.", true);
              if (window.DAUI) DAUI.toast("Nomor WhatsApp diperbarui di seluruh situs publik.", "ok");
            } else {
              show(msgEl, (d && d.message) || "Gagal menyimpan nomor WhatsApp.", false);
            }
          })
          .catch(function () {
            show(msgEl, "Gagal terhubung ke server.", false);
          })
          .finally(function () {
            saveBtn.disabled = false;
          });
      });
    }
  }

  function start() {
    var readyP = (window.DAStore && typeof DAStore.ready === "function") ? DAStore.ready().catch(function () {}) : Promise.resolve();
    readyP.then(function () {
      initAiConfig();
      initWaFloatConfig();
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
