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
    var modelCustom = $("ai-model-custom");
    var refreshModelsBtn = $("ai-models-refresh");
    var chatChk = $("ai-chat-on");
    var gId = $("ai-greet-id");
    var gEn = $("ai-greet-en");
    var statusEl = $("ai-cfg-status");
    var msgEl = $("ai-cfg-msg");
    var saveBtn = $("ai-cfg-save");
    var testBtn = $("ai-cfg-test");
    var clearBtn = $("ai-cfg-clear");

    var memTitle = $("ai-mem-title");
    var memScope = $("ai-mem-scope");
    var memContent = $("ai-mem-content");
    var memMsg = $("ai-mem-msg");
    var memSaveBtn = $("ai-mem-save");
    var memCancelBtn = $("ai-mem-cancel");
    var memUpBtn = $("ai-mem-upload-btn");
    var memFile = $("ai-mem-file");
    var memSummary = $("ai-mem-summary");
    var memListEl = $("ai-mem-list");
    var editingMemId = "";

    var SCOPE_LABELS = { all: "Semua (Chatbox + Editorial)", chat: "Chatbox Publik", editorial: "Editorial" };

    function pickedModel() {
      var c = modelCustom ? modelCustom.value.trim().replace(/^models\//i, "") : "";
      if (c) return c;
      return modelSel ? modelSel.value : "gemini-2.5-flash";
    }

    function ensureModelOption(id, label) {
      if (!modelSel || !id) return;
      var exists = false;
      for (var i = 0; i < modelSel.options.length; i++) {
        if (modelSel.options[i].value === id) { exists = true; break; }
      }
      if (!exists) {
        var opt = document.createElement("option");
        opt.value = id;
        opt.textContent = label || id;
        modelSel.appendChild(opt);
      }
    }

    function resetMemForm() {
      editingMemId = "";
      if (memTitle) memTitle.value = "";
      if (memScope) memScope.value = "all";
      if (memContent) memContent.value = "";
      if (memSaveBtn) memSaveBtn.textContent = "Simpan aturan teks";
      if (memCancelBtn) memCancelBtn.hidden = true;
    }

    function renderMemories(list) {
      if (!memListEl) return;
      memListEl.textContent = "";
      var items = Array.isArray(list) ? list : [];
      var activeCount = items.filter(function (x) { return x && x.active; }).length;
      var activeChars = items.reduce(function (s, x) { return s + (x && x.active ? (x.chars || 0) : 0); }, 0);
      if (memSummary) {
        memSummary.textContent = items.length
          ? activeCount + " dari " + items.length + " memori aktif (" + activeChars.toLocaleString("id-ID") + " karakter · batas otomatis 24.000 karakter per permintaan)."
          : "Belum ada memori khusus. Unggah file atau tulis aturan di atas agar AI mengikuti SOP studio Anda.";
      }
      items.forEach(function (m) {
        var card = document.createElement("article");
        card.className = "ai-mem-item" + (m.active ? "" : " is-off");
        var head = document.createElement("div");
        head.className = "ai-mem-head";
        var left = document.createElement("div");
        var h4 = document.createElement("strong");
        h4.textContent = m.title || "(Tanpa judul)";
        left.appendChild(h4);
        var meta = document.createElement("div");
        meta.className = "pf-card__tags";
        meta.style.marginTop = "4px";
        var bSt = document.createElement("span");
        bSt.className = "badge badge--" + (m.active ? "ok" : "neutral");
        bSt.textContent = m.active ? "Aktif" : "Nonaktif";
        var bSc = document.createElement("span");
        bSc.className = "badge badge--info";
        bSc.textContent = SCOPE_LABELS[m.scope] || m.scope;
        var bSrc = document.createElement("span");
        bSrc.className = "badge badge--neutral";
        bSrc.textContent = (m.sourceType === "file" && m.filename ? "File: " + m.filename : "Teks") + " · " + (m.chars || 0).toLocaleString("id-ID") + " kar";
        meta.appendChild(bSt); meta.appendChild(bSc); meta.appendChild(bSrc);
        left.appendChild(meta);
        head.appendChild(left);

        var acts = document.createElement("div");
        acts.className = "btn-row";
        var bTog = document.createElement("button");
        bTog.type = "button";
        bTog.className = "btn btn--sm";
        bTog.textContent = m.active ? "Nonaktifkan" : "Aktifkan";
        bTog.addEventListener("click", function () {
          bTog.disabled = true;
          postAi({ action: "toggle_memory", id: m.id, active: !m.active }).then(function (d) {
            if (d && d.ok) {
              renderMemories(d.memories);
              show(memMsg, d.message || "Status memori diperbarui.", true);
            } else {
              show(memMsg, (d && d.message) || "Gagal mengubah status.", false);
            }
          }).finally(function () { bTog.disabled = false; });
        });
        var bEd = document.createElement("button");
        bEd.type = "button";
        bEd.className = "btn btn--sm";
        bEd.textContent = "Sunting";
        bEd.addEventListener("click", function () {
          editingMemId = m.id;
          if (memTitle) memTitle.value = m.title || "";
          if (memScope) memScope.value = m.scope || "all";
          if (memContent) memContent.value = m.content || "";
          if (memSaveBtn) memSaveBtn.textContent = "Perbarui memori";
          if (memCancelBtn) memCancelBtn.hidden = false;
          if (memTitle) memTitle.focus();
        });
        var bDel = document.createElement("button");
        bDel.type = "button";
        bDel.className = "btn btn--sm btn--danger";
        bDel.textContent = "Hapus";
        bDel.addEventListener("click", function () {
          if (!window.confirm("Hapus memori “" + (m.title || "") + "”?")) return;
          bDel.disabled = true;
          postAi({ action: "delete_memory", id: m.id }).then(function (d) {
            if (d && d.ok) {
              if (editingMemId === m.id) resetMemForm();
              renderMemories(d.memories);
              show(memMsg, d.message || "Memori dihapus.", true);
            } else {
              show(memMsg, (d && d.message) || "Gagal menghapus.", false);
            }
          }).finally(function () { bDel.disabled = false; });
        });
        acts.appendChild(bTog); acts.appendChild(bEd); acts.appendChild(bDel);
        head.appendChild(acts);
        card.appendChild(head);

        var prev = document.createElement("p");
        prev.className = "ai-mem-preview";
        var raw = String(m.content || "");
        prev.textContent = raw.length > 260 ? raw.slice(0, 260) + "…" : raw;
        card.appendChild(prev);
        memListEl.appendChild(card);
      });
    }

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
          if (modelSel && d.model) {
            ensureModelOption(d.model, d.model);
            modelSel.value = d.model;
          }
          if (chatChk) chatChk.checked = !!d.chatEnabled;
          if (gId && d.greetingId) gId.value = d.greetingId;
          if (gEn && d.greetingEn) gEn.value = d.greetingEn;
          if (clearBtn) clearBtn.hidden = !d.configured || !!d.fromEnv;
          renderMemories(d.memories || []);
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

    if (refreshModelsBtn) {
      refreshModelsBtn.addEventListener("click", function () {
        refreshModelsBtn.disabled = true;
        show(msgEl, "Memuat daftar model Gemini aktif dari Google…", true);
        postAi({ action: "list_models", apiKey: keyIn ? keyIn.value.trim() : "" }).then(function (d) {
          if (d && d.ok && Array.isArray(d.models) && d.models.length) {
            var prev = pickedModel();
            if (modelSel) {
              modelSel.textContent = "";
              d.models.forEach(function (m) {
                var opt = document.createElement("option");
                opt.value = m.id;
                opt.textContent = m.id + (m.displayName && m.displayName !== m.id ? " — " + m.displayName : "");
                modelSel.appendChild(opt);
              });
              ensureModelOption(prev, prev);
              modelSel.value = prev;
            }
            show(msgEl, d.message || (d.models.length + " model aktif dimuat."), true);
          } else {
            show(msgEl, (d && d.message) || "Gagal memuat daftar model dari Google.", false);
          }
        }).catch(function () {
          show(msgEl, "Gagal terhubung ke server.", false);
        }).finally(function () {
          refreshModelsBtn.disabled = false;
        });
      });
    }

    if (saveBtn) {
      saveBtn.addEventListener("click", function () {
        saveBtn.disabled = true;
        show(msgEl, "Menyimpan pengaturan AI…", true);
        var mVal = pickedModel();
        postAi({
          action: "save_config",
          apiKey: keyIn ? keyIn.value.trim() : "",
          model: mVal,
          chatEnabled: chatChk ? !!chatChk.checked : false,
          greetingId: gId ? gId.value.trim() : "",
          greetingEn: gEn ? gEn.value.trim() : ""
        }).then(function (d) {
          if (d && d.ok) {
            if (keyIn) keyIn.value = "";
            if (modelCustom) modelCustom.value = "";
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
          model: pickedModel()
        }).then(function (d) {
          if (d && d.ok) {
            if (d.model && modelSel) {
              ensureModelOption(d.model, d.model);
              modelSel.value = d.model;
            }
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

    if (memSaveBtn) {
      memSaveBtn.addEventListener("click", function () {
        var t = memTitle ? memTitle.value.trim() : "";
        var c = memContent ? memContent.value.trim() : "";
        var sc = memScope ? memScope.value : "all";
        if (!t || !c) {
          show(memMsg, "Isi judul dan konten aturan/memori terlebih dahulu.", false);
          return;
        }
        memSaveBtn.disabled = true;
        show(memMsg, "Menyimpan memori AI…", true);
        postAi({ action: "save_memory", id: editingMemId, title: t, scope: sc, content: c }).then(function (d) {
          if (d && d.ok) {
            resetMemForm();
            renderMemories(d.memories);
            show(memMsg, d.message || "Memori tersimpan.", true);
            if (window.DAUI) DAUI.toast("Memori AI tersimpan.", "ok");
          } else {
            show(memMsg, (d && d.message) || "Gagal menyimpan memori.", false);
          }
        }).catch(function () {
          show(memMsg, "Gagal terhubung ke server.", false);
        }).finally(function () {
          memSaveBtn.disabled = false;
        });
      });
    }

    if (memCancelBtn) {
      memCancelBtn.addEventListener("click", function () {
        resetMemForm();
        show(memMsg, "", true);
      });
    }

    if (memUpBtn && memFile) {
      memUpBtn.addEventListener("click", function () {
        memFile.value = "";
        memFile.click();
      });
      memFile.addEventListener("change", function () {
        var f = memFile.files && memFile.files[0];
        if (!f) return;
        if (f.size > 2 * 1024 * 1024) {
          show(memMsg, "Ukuran file maksimal 2 MB.", false);
          return;
        }
        memUpBtn.disabled = true;
        show(memMsg, "Mengunggah & mengekstrak memori dari " + f.name + "…", true);
        var tok = csrf();
        var fd = new FormData();
        fd.append("csrf", tok);
        fd.append("title", memTitle ? memTitle.value.trim() : "");
        fd.append("scope", memScope ? memScope.value : "all");
        fd.append("file", f, f.name);
        fetch(base() + "api/ai.php", {
          method: "POST",
          credentials: "same-origin",
          headers: { Accept: "application/json", "X-CSRF-Token": tok },
          body: fd
        })
          .then(function (r) { return r.json().catch(function () { return { ok: false, message: "Respons server tidak valid (HTTP " + r.status + ")." }; }); })
          .then(function (d) {
            if (d && d.ok) {
              if (memTitle) memTitle.value = "";
              renderMemories(d.memories);
              show(memMsg, d.message || "File memori tersimpan.", true);
              if (window.DAUI) DAUI.toast("File memori AI berhasil diunggah.", "ok");
            } else {
              show(memMsg, (d && d.message) || "Gagal mengunggah file memori.", false);
            }
          })
          .catch(function () {
            show(memMsg, "Gagal terhubung ke server.", false);
          })
          .finally(function () {
            memUpBtn.disabled = false;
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
