/* =========================================================
   do/ing architecture — lapisan data portal (online-first + offline sync)
   Dimuat PERTAMA di setiap halaman portal (sebelum ui.js / portal.js).

   window.DAStore   proyek, data proyek (RAB, AHSP, DHSP, jadwal…), dokumen/laporan + alur status, sync outbox, audit
   window.DAFiles   file & foto unggahan (server api/upload.php + IndexedDB cache/offline queue)
   window.DAImage   kompres foto sebelum disimpan/diunggah (optimal untuk internet)
   window.DABrand   logo laporan yang bisa diganti (D11 → Identitas & logo)
   window.DACalc    rumus bersama yang menghubungkan format (bobot, Kurva S, progres, termin)
   ========================================================= */
(function () {
  "use strict";

  /* ---------------- util ---------------- */
  function load(key, fb) {
    try { var raw = localStorage.getItem(key); return raw == null ? fb : JSON.parse(raw); } catch (e) { return fb; }
  }
  function save(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); return true; }
    catch (e) {
      if (typeof console !== "undefined") console.warn("Penyimpanan penuh/terblokir:", key, e);
      emit("storage-error", { key: key, error: String(e) });
      return false;
    }
  }
  function del(key) { try { localStorage.removeItem(key); } catch (e) { /* abaikan */ } }
  function clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
  function uid(prefix) { return (prefix || "x") + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7); }
  function nowIso() { return new Date().toISOString(); }
  function todayIso() {
    var d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function base() {
    var b = document.body && document.body.getAttribute("data-base");
    if (b) return /\/$/.test(b) ? b : b + "/";
    var m = location.pathname.match(/\/portal\/(.*)$/);
    if (!m) return "./";
    var rest = m[1].replace(/[^/]*$/, "");
    var depth = rest.split("/").filter(Boolean).length;
    return depth ? new Array(depth + 1).join("../") : "./";
  }
  function apiUrl(ep) {
    return base() + "api/" + String(ep || "").replace(/^\/+/, "");
  }
  function getCsrf() { try { return sessionStorage.getItem("da_csrf") || ""; } catch (e) { return ""; } }
  function setCsrf(t) { try { if (t) sessionStorage.setItem("da_csrf", t); else sessionStorage.removeItem("da_csrf"); } catch (e) {} }
  function sameUser(a, b) {
    return !!a && !!b && String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
  }
  function normUserKey(u) { return String(u || "").trim().toLowerCase(); }
  function storageKeys(st) {
    var keys = [];
    if (!st) return keys;
    if (typeof st.key === "function" && typeof st.length === "number") {
      for (var i = 0; i < st.length; i++) {
        var k = st.key(i);
        if (k != null) keys.push(k);
      }
      return keys;
    }
    try { return Object.keys(st); } catch (e) { return keys; }
  }

  var listeners = {};
  function on(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); }
  function emit(ev, detail) { (listeners[ev] || []).forEach(function (fn) { try { fn(detail); } catch (e) { console.error(e); } }); }

  /* ---------------- sesi & peran ---------------- */
  var TIERS = ["CEO", "Head", "Team Leader", "Staff"];
  function session() {
    var s = load("da_session", null);
    if (!s || s.demo || !s.username) return { username: "", name: "", tier: "", division: "", projects: [] };
    return s;
  }
  function rank(tier, s) {
    var i = TIERS.indexOf(tier);
    if (i >= 0) return i;
    var u = s || session();
    if (u && u.tier === tier && typeof u.roleLevel === "number" && u.roleLevel > 0) {
      return Math.max(0, 5 - u.roleLevel);
    }
    return 99;
  }
  function atLeast(tier, s) { var u = s || session(); return rank(u.tier, u) <= rank(tier); }   // atLeast("Head") → Head atau CEO
  function users() { return (load("da_users", []) || []).filter(function (u) { return (u.status || (u.active ? "active" : "inactive")) === "active"; }); }

  function audit(action, detail) {
    var log = load("da_audit", []);
    log.unshift({ t: nowIso(), actor: session().username, action: action, detail: detail || "" });
    save("da_audit", log.slice(0, 300));
  }

  /* ---------------- IndexedDB v2 (files + outbox) ---------------- */
  var DB_NAME = "da_files";
  var DB_VER = 2;
  var dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise(function (res, rej) {
      if (!window.indexedDB) { rej(new Error("IndexedDB tidak tersedia di browser ini.")); return; }
      var r = indexedDB.open(DB_NAME, DB_VER);
      r.onupgradeneeded = function () {
        var d = r.result;
        if (!d.objectStoreNames.contains("files")) d.createObjectStore("files", { keyPath: "id" });
        if (!d.objectStoreNames.contains("outbox")) d.createObjectStore("outbox", { keyPath: "id", autoIncrement: true });
      };
      r.onsuccess = function () {
        var d = r.result;
        d.onversionchange = function () { d.close(); dbp = null; };   // jangan menahan hapus/upgrade dari tab lain
        res(d);
      };
      r.onerror = function () { dbp = null; rej(r.error); };
      r.onblocked = function () { console.warn("IndexedDB da_files tertahan tab lain; tutup tab portal lain lalu muat ulang."); };
    });
    return dbp;
  }
  function storeTx(storeName, mode, fn) {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var t = d.transaction(storeName, mode), st = t.objectStore(storeName), out = fn(st);
        t.oncomplete = function () { res(out && out.result !== undefined ? out.result : out); };
        t.onerror = function () { rej(t.error); };
      });
    });
  }
  function tx(mode, fn) { return storeTx("files", mode, fn); }

  /* ---------------- outbox offline + sinkronisasi server ---------------- */
  var OUTBOX_FB_KEY = "da_outbox_fb";
  var syncState = {
    state: (typeof navigator !== "undefined" && navigator.onLine === false) ? "offline" : "synced",
    pending: 0,
    lastSync: null,
    error: null
  };
  function syncStatus() { return Object.assign({}, syncState); }
  function setSyncState(patch) {
    syncState = Object.assign({}, syncState, patch);
    emit("sync", syncStatus());
  }

  function outboxKeyOf(action, payload) {
    if (action === "save_project_data") return "pd:" + (payload.project || "") + ":" + (payload.key || "");
    if (action === "reset_project_data") return "pd:" + (payload.project || "") + ":" + (payload.key || "");
    if (action === "save_lib" || action === "reset_lib") return "lib:" + (payload.name || "");
    if (action === "save_doc") return "doc:" + (payload.doc && payload.doc.id ? payload.doc.id : "");
    if (action === "save_brand") return "brand";
    if (action === "save_sign") return "sign:" + normUserKey(payload.username);
    if (action === "save_project") return "proj:" + (payload.code || (payload.project && payload.project.code) || "");
    if (action === "read_all_notif") return "notif_all";
    return null;
  }

  function outboxGetAll() {
    return storeTx("outbox", "readonly", function (st) { return st.getAll(); }).catch(function () {
      var fb = load(OUTBOX_FB_KEY, []);
      return Array.isArray(fb) ? fb : [];
    });
  }
  function outboxPut(action, payload) {
    var rec = { action: action, payload: clone(payload), ts: nowIso() };
    var ck = outboxKeyOf(action, rec.payload);
    return storeTx("outbox", "readwrite", function (st) {
      var req = st.getAll();
      req.onsuccess = function () {
        var rows = req.result || [];
        if (ck) {
          var dup = rows.filter(function (x) { return x && x.action === action && outboxKeyOf(x.action, x.payload) === ck; })[0];
          if (dup) {
            st.put(Object.assign({ id: dup.id }, rec));
            return;
          }
        }
        st.add(rec);
      };
      return req;
    }).catch(function () {
      var fb = load(OUTBOX_FB_KEY, []);
      if (!Array.isArray(fb)) fb = [];
      if (ck) fb = fb.filter(function (x) { return !(x && x.action === action && outboxKeyOf(x.action, x.payload) === ck); });
      rec.id = Date.now() + Math.floor(Math.random() * 1000);
      fb.push(rec);
      save(OUTBOX_FB_KEY, fb);
      return rec.id;
    }).then(function () {
      return refreshPendingCount();
    });
  }
  function outboxDeleteIds(ids) {
    if (!ids || !ids.length) return Promise.resolve();
    return storeTx("outbox", "readwrite", function (st) {
      ids.forEach(function (id) { st.delete(id); });
    }).catch(function () {
      var fb = load(OUTBOX_FB_KEY, []);
      if (Array.isArray(fb)) save(OUTBOX_FB_KEY, fb.filter(function (x) { return ids.indexOf(x.id) < 0; }));
    });
  }
  function outboxClear() {
    return storeTx("outbox", "readwrite", function (st) { st.clear(); }).catch(function () {
      del(OUTBOX_FB_KEY);
    });
  }
  function refreshPendingCount() {
    return Promise.all([outboxGetAll(), pendingFilesList()]).then(function (r) {
      var n = (r[0] || []).length + (r[1] || []).length;
      setSyncState({ pending: n });
      return n;
    });
  }

  function pendingFilesList() {
    return tx("readonly", function (st) { return st.getAll(); }).then(function (rows) {
      return (rows || []).filter(function (r) { return r && r.meta && r.meta.pendingUpload && r.blob; });
    }).catch(function () { return []; });
  }

  function isNetworkErr(err) {
    if (!err) return false;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
    return err.name === "TypeError" || /network|fetch|timeout|abort/i.test(String(err.message || err));
  }

  function postDataApi(body, opts) {
    opts = opts || {};
    if (!window.fetch) return Promise.reject(Object.assign(new Error("fetch tidak tersedia"), { network: true }));
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      return Promise.reject(Object.assign(new Error("Offline"), { network: true }));
    }
    var tok = getCsrf();
    var payload = Object.assign({}, body, { csrf: tok });
    var raw = JSON.stringify(payload);
    return fetch(apiUrl("data.php"), {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      keepalive: !!opts.keepalive && raw.length < 60000,
      headers: { "Content-Type": "application/json", "Accept": "application/json", "X-CSRF-Token": tok },
      body: raw
    }).then(function (res) {
      var ct = res.headers.get("content-type") || "";
      if (res.status >= 502 && res.status <= 504) {
        throw Object.assign(new Error("Server sibuk (" + res.status + ")"), { network: true, status: res.status });
      }
      if (ct.indexOf("application/json") < 0) {
        throw Object.assign(new Error("Respons server bukan JSON (" + res.status + ")"), { status: res.status, serverUnavailable: true });
      }
      return res.json().then(function (data) {
        if (!res.ok || !data || data.ok === false) {
          throw Object.assign(new Error((data && data.message) || ("HTTP " + res.status)), { status: res.status, data: data });
        }
        return data;
      });
    });
  }

  /* Penolakan server untuk satu op (409 terkunci, 403 tanpa hak, 400 data salah): op dibuang (tidak diulang),
     pengguna diberi toast, lalu data dimuat ulang dari server agar salinan lokal kembali benar. */
  function isRejected(err) {
    var st = err && err.status;
    if (!st || err.network || err.serverUnavailable) return false;
    if (st === 401 || (err.data && err.data.authError)) return false;               // sesi habis: simpan dulu, kirim setelah masuk lagi
    if (st === 403 && err.data && err.data.restricted) {                              // wajib ganti sandi / pasang 2FA: op disimpan
      try { emit("restricted", err.data); } catch (e) {}
      return false;
    }
    if (st === 403 && /CSRF/i.test(String(err.message || ""))) return false;          // token basi: muat ulang halaman, op tetap disimpan
    return st === 400 || st === 403 || st === 404 || st === 409 || st === 413 || st === 422;
  }
  var resyncTimer = null;
  function reportRejected(list) {
    if (!list || !list.length) return;
    var msg = list.length === 1 ? list[0].message : list.length + " perubahan ditolak server. " + list[0].message;
    emit("rejected", list);
    try { if (window.DAUI && DAUI.toast) DAUI.toast(msg, "bad", { ms: 8000 }); } catch (e) {}
    clearTimeout(resyncTimer);
    resyncTimer = setTimeout(function () { sync({ background: true }); }, 600);
  }

  var flushPromise = null;
  var pendingWrites = [];
  function trackWrite(p) {
    pendingWrites.push(p);
    var rm = function () { var i = pendingWrites.indexOf(p); if (i >= 0) pendingWrites.splice(i, 1); };
    p.then(rm, rm);
    return p;
  }

  function remapFileIdInValue(val, oldId, newId, newUrl) {
    var changed = false;
    (function walk(v) {
      if (!v) return;
      if (Array.isArray(v)) { v.forEach(walk); return; }
      if (typeof v === "object") {
        if (v.fileId === oldId) {
          v.fileId = newId;
          if (newUrl) v.url = newUrl;
          changed = true;
        }
        Object.keys(v).forEach(function (k) { walk(v[k]); });
      }
    })(val);
    return changed;
  }

  function flushPendingUploads() {
    return pendingFilesList().then(function (items) {
      if (!items.length) return [];
      var remaps = [];
      return items.reduce(function (pr, rec) {
        return pr.then(function () {
          return uploadBinaryToServer(rec.blob, rec.meta).then(function (res) {
            var oldId = rec.id, newId = res.fileId || oldId, newUrl = res.url || ("api/upload.php?id=" + encodeURIComponent(newId));
            var updatedMeta = Object.assign({}, rec.meta, {
              fileId: newId,
              url: newUrl,
              name: res.name || rec.meta.name,
              type: res.type || rec.meta.type,
              size: res.size != null ? res.size : rec.meta.size,
              w: res.w != null ? res.w : rec.meta.w,
              h: res.h != null ? res.h : rec.meta.h,
              origSize: res.origSize != null ? res.origSize : rec.meta.origSize,
              pendingUpload: false,
              synced: true
            });
            remaps.push({ oldId: oldId, newId: newId, newUrl: newUrl });
            return tx("readwrite", function (st) {
              if (newId !== oldId) {
                st.put({ id: oldId, aliasOf: newId, blob: rec.blob, meta: updatedMeta });
              }
              st.put({ id: newId, blob: rec.blob, meta: updatedMeta });
            });
          });
        });
      }, Promise.resolve()).then(function () {
        if (!remaps.length) return remaps;
        // Perbarui fileId sementara di localStorage docs & outbox
        try {
          storageKeys(localStorage).forEach(function (k) {
            if (k.indexOf("da_docs:") !== 0) return;
            var arr = load(k, null);
            if (!Array.isArray(arr)) return;
            var ch = false;
            arr.forEach(function (d) {
              remaps.forEach(function (rm) {
                if (d && d.data && remapFileIdInValue(d.data, rm.oldId, rm.newId, rm.newUrl)) ch = true;
              });
            });
            if (ch) save(k, arr);
          });
        } catch (e) {}
        return outboxGetAll().then(function (ops) {
          var dirtyOps = [];
          ops.forEach(function (op) {
            var ch = false;
            remaps.forEach(function (rm) {
              if (remapFileIdInValue(op.payload, rm.oldId, rm.newId, rm.newUrl)) ch = true;
            });
            if (ch) dirtyOps.push(op);
          });
          if (!dirtyOps.length) return remaps;
          return storeTx("outbox", "readwrite", function (st) {
            dirtyOps.forEach(function (op) { st.put(op); });
          }).catch(function () {}).then(function () { return remaps; });
        });
      });
    });
  }

  function flushOutbox() {
    if (flushPromise) return flushPromise;
    if (!session().username || !getCsrf()) return Promise.resolve({ ok: false, skipped: true });
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      return refreshPendingCount().then(function (n) {
        setSyncState({ state: "offline", pending: n });
        return { ok: false, offline: true, pending: n };
      });
    }
    setSyncState({ state: "syncing", error: null });
    flushPromise = flushPendingUploads()
      .then(function () { return outboxGetAll(); })
      .then(function (ops) {
        if (!ops.length) {
          return refreshPendingCount().then(function (n) {
            setSyncState({ state: n ? "offline" : "synced", pending: n, lastSync: nowIso(), error: null });
            return { ok: true, flushed: 0 };
          });
        }
        /* pecah antrean jadi beberapa batch (<= ~3 MB / 100 op) agar pustaka besar (harga kota, AHSP) tidak melewati batas server */
        var chunks = [], cur = [], size = 0;
        ops.forEach(function (o) {
          var sz = 0; try { sz = JSON.stringify(o.payload || {}).length; } catch (e) {}
          if (cur.length && (size + sz > 3000000 || cur.length >= 100)) { chunks.push(cur); cur = []; size = 0; }
          cur.push(o); size += sz;
        });
        if (cur.length) chunks.push(cur);
        var flushed = 0, lastRes = null;
        return chunks.reduce(function (pr, part) {
          return pr.then(function () {
            return postDataApi({
              action: "batch_sync",
              ops: part.map(function (o) { return { id: o.id, action: o.action, payload: o.payload, ts: o.ts }; })
            }, { keepalive: true }).then(function (res) {
              lastRes = res; flushed += part.length;
              // Galat per op sudah dicatat server (rollback per savepoint); op dibuang agar antrean tidak macet, lalu dilaporkan.
              var bad = (res && Array.isArray(res.results) ? res.results : []).filter(function (r) { return r && r.ok === false; })
                .map(function (r) { return { message: r.error || "Perubahan ditolak server.", id: r.id }; });
              if (bad.length) reportRejected(bad);
              return outboxDeleteIds(part.map(function (o) { return o.id; }));
            });
          });
        }, Promise.resolve()).then(function () {
          outboxRetryAttempt = 0;
          clearTimeout(outboxRetryTimer);
          return refreshPendingCount().then(function (n) {
            setSyncState({ state: "synced", pending: n, lastSync: nowIso(), error: null });
            return { ok: true, flushed: flushed, res: lastRes };
          });
        });
      })
      .catch(function (err) {
        return refreshPendingCount().then(function (n) {
          var offline = isNetworkErr(err) || (err && err.serverUnavailable);
          setSyncState({
            state: offline ? "offline" : "error",
            pending: n,
            error: offline ? null : (err && err.message) || "Gagal sinkronisasi"
          });
          if (n > 0 && (offline || (err && (err.status === 503 || err.status === 500 || err.status === 429)))) {
            scheduleOutboxRetry();
          }
          return { ok: false, offline: offline, error: err && err.message };
        });
      })
      .then(function (r) { flushPromise = null; return r; }, function (e) { flushPromise = null; throw e; });
    return flushPromise;
  }

  var outboxRetryTimer = null;
  var outboxRetryAttempt = 0;
  function scheduleOutboxRetry() {
    if (outboxRetryAttempt >= 4) return;
    clearTimeout(outboxRetryTimer);
    outboxRetryAttempt++;
    var baseMs = Math.min(16000, 1200 * Math.pow(2, outboxRetryAttempt - 1));
    var jitterMs = Math.floor(Math.random() * 1200);
    outboxRetryTimer = setTimeout(function () {
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      flushOutbox();
    }, baseMs + jitterMs);
  }

  function queueMutation(action, payload) {
    if (!session().username || !getCsrf()) return Promise.resolve(false);
    var p = outboxGetAll().then(function (existing) {
      var online = typeof navigator === "undefined" || navigator.onLine !== false;
      if (!existing.length && online && !flushPromise) {
        setSyncState({ state: "syncing", error: null });
        var directBody = Object.assign({ action: action }, payload);
        return postDataApi(directBody, { keepalive: true }).then(function () {
          return refreshPendingCount().then(function (n) {
            setSyncState({ state: n ? "offline" : "synced", pending: n, lastSync: nowIso(), error: null });
            return true;
          });
        }).catch(function (err) {
          if (isRejected(err)) {
            reportRejected([{ message: err.message || "Perubahan ditolak server.", action: action, status: err.status }]);
            return refreshPendingCount().then(function (n) {
              setSyncState({ state: n ? "offline" : "synced", pending: n, error: null });
              return false;
            });
          }
          return outboxPut(action, payload).then(function (n) {
            var offline = isNetworkErr(err) || (err && err.serverUnavailable);
            setSyncState({
              state: offline ? "offline" : "error",
              pending: n,
              error: offline ? null : (err && err.message) || "Gagal sinkronisasi"
            });
            return false;
          });
        });
      }
      return outboxPut(action, payload).then(function () {
        if (online) return flushOutbox().then(function (r) { return !!(r && r.ok); });
        setSyncState({ state: "offline" });
        return false;
      });
    });
    return trackWrite(p);
  }

  function flushPending() {
    return Promise.all(pendingWrites.slice()).then(function () {
      return flushOutbox();
    });
  }

  if (typeof window !== "undefined") {
    window.addEventListener("online", function () {
      if (session().username && getCsrf()) sync({ background: true });
      else setSyncState({ state: "synced", error: null });
    });
    window.addEventListener("offline", function () {
      refreshPendingCount().then(function () { setSyncState({ state: "offline" }); });
    });
  }

  /* ---------------- peta jenis dokumen → halaman (untuk tautan antar-format) ----------------
     Path relatif ke folder portal/. Jenis baru boleh ditambahkan lewat DAStore.registerPage(). */
  var PAGES = {
    // D3 Perencanaan
    KTR: "perencanaan/kontrak/", RAB: "perencanaan/rab/", RAP: "perencanaan/rap/", SPK: "perencanaan/spesifikasi/", DHSP: "perencanaan/dhsp/",
    AHSP: "perencanaan/ahsp/", JDW: "perencanaan/jadwal/", RPB: "perencanaan/pengawasan/", LPB: "perencanaan/pengawasan/",
    DOK: "perencanaan/dokumen/", GBR: "perencanaan/teknik/", MAR: "perencanaan/teknik/", RFI: "perencanaan/teknik/",
    HP: "perencanaan/teknik/", EOT: "perencanaan/teknik/",
    // D4 Konstruksi
    LH: "konstruksi/harian/", ABS: "konstruksi/absensi/", LM: "konstruksi/mingguan/", LB: "konstruksi/bulanan/",
    OPN: "konstruksi/opname/", MR: "konstruksi/material/", LPI: "konstruksi/inspeksi/", K3: "konstruksi/inspeksi/", NCR: "konstruksi/ncr/",
    CCO: "konstruksi/perubahan/", BA: "konstruksi/berita-acara/", RPL: "konstruksi/rapl/",
    // D5–D9 proyek & perusahaan
    LEAD: "crm/", PNW: "crm/", VND: "data/", KRY: "hr/", PKJ: "hr/", UPH: "hr/",
    MDR: "hr/mandor/", KSB: "hr/mandor/", LBR: "hr/mandor/",
    KAR: "perusahaan/hr/karyawan/", ABK: "perusahaan/hr/absensi/", CUTI: "perusahaan/hr/absensi/", GAJI: "perusahaan/hr/gaji/",
    SRP: "perusahaan/administrasi/surat/", LGP: "perusahaan/administrasi/legal/", ASET: "perusahaan/administrasi/aset/", KNP: "perusahaan/administrasi/kontrak/",
    JU: "perusahaan/finance/jurnal/", COA: "perusahaan/finance/jurnal/", LKSET: "perusahaan/finance/laporan/",
    RFQ: "pengadaan/", PO: "pengadaan/", PNR: "pengadaan/", STK: "pengadaan/stok/",
    INV: "finance/", BIL: "finance/billing/", BYR: "finance/pengeluaran/", BYT: "finance/pengeluaran/", CC: "finance/cost-control/", KAS: "finance/kas-kecil/", JRN: "finance/jurnal/",
    SRT: "administrasi/", LGL: "administrasi/", MOM: "administrasi/", IZN: "administrasi/perizinan/",
    PL: "serah-terima/", GRS: "serah-terima/",
    ART: "jurnal/"
  };

  /* ---------------- proyek ---------------- */
  var SEED_PROJECTS = [];   // v1.0: tidak ada proyek bawaan
  var STAGES = ["Prospek", "Desain", "Konstruksi", "Serah terima", "Pemeliharaan", "Selesai"];
  var TYPES = ["Rumah tinggal", "Komersial", "Renovasi", "Interior"];
  var SCOPES = ["Design & Build", "Desain saja", "Bangun saja"];

  function projList() {
    var l = load("da_projects", null);
    return Array.isArray(l) ? l : [];
  }
  function projGet(code) { return projList().filter(function (p) { return p.code === code; })[0] || null; }
  /* Mode perusahaan: tidak ada proyek aktif (da_project = CO_MODE). Halaman perusahaan tidak pernah memakai proyek aktif;
     halaman proyek meminta memilih proyek dulu. */
  var CO_MODE = "_perusahaan";
  function companyMode() { return load("da_project", null) === CO_MODE; }
  function currentCode() {
    var c = load("da_project", null), l = projList();
    if (c === CO_MODE || !l.length) return null;
    if (!c || !l.some(function (p) { return p.code === c; })) { c = (l.filter(function (p) { return p.status !== "arsip"; })[0] || l[0]).code; save("da_project", c); }
    return c;
  }
  function setCurrent(code) {
    if (!code || code === CO_MODE) { save("da_project", CO_MODE); emit("project", null); return; }
    if (projGet(code)) { save("da_project", code); emit("project", code); }
  }
  function suggestCode(short, start) {
    var yy = String((start || todayIso()).slice(2, 4));
    var n = projList().filter(function (p) { return p.code.slice(-4, -2) === yy; })
      .map(function (p) { return parseInt(p.code.slice(-2), 10) || 0; });
    var nn = String((n.length ? Math.max.apply(null, n) : 0) + 1).padStart(2, "0");
    return "DA-" + String(short || "BARU").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8) + "-" + yy + nn;
  }
  function projCreate(p) {
    if (!atLeast("Head")) throw new Error("Hanya CEO dan Head yang bisa menambah proyek.");
    var l = projList();
    p = Object.assign({ status: "aktif", stage: "Prospek", weeks: 12, type: TYPES[0], scope: SCOPES[0] }, p);
    p.short = String(p.short || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
    if (!p.short || !p.name) throw new Error("Nama proyek dan kode singkat wajib diisi.");
    p.code = p.code || suggestCode(p.short, p.start);
    if (l.some(function (x) { return x.code === p.code; })) throw new Error("Kode proyek " + p.code + " sudah dipakai.");
    p.createdBy = session().username; p.createdAt = todayIso();
    l.push(p); save("da_projects", l); audit("Tambah proyek", p.code + " · " + p.name);
    emit("projects", l);
    queueMutation("save_project", { code: p.code, project: p });
    return p;
  }
  function projUpdate(code, patch) {
    if (!atLeast("Head")) throw new Error("Hanya CEO dan Head yang bisa mengubah proyek.");
    var l = projList(), i = l.findIndex(function (p) { return p.code === code; });
    if (i < 0) throw new Error("Proyek tidak ditemukan.");
    var prevStart = l[i].start, prevWeeks = +l[i].weeks || 0;
    delete patch.code; l[i] = Object.assign(l[i], patch); save("da_projects", l);
    audit("Ubah proyek", code); emit("projects", l);
    queueMutation("save_project", { code: code, project: l[i] });
    // Sinkron 2 arah: jika tanggal mulai / durasi proyek berubah di Dashboard/Data Proyek, perbarui jadwal & Kurva S
    if ((l[i].start && l[i].start !== prevStart) || (+l[i].weeks > 0 && +l[i].weeks !== prevWeeks)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(l[i].start || "")) {
        var newWks = weeksFrom(l[i].start, l[i].weeks || 12);
        var wkKey = "da_pd:" + code + ":weeks";
        if (save(wkKey, newWks)) {
          delete memSeed[code + "|weeks"];
          queueMutation("save_project_data", { project: code, key: "weeks", data: newWks });
          emit("data", { key: "weeks", code: code });
        }
      }
    }
    return l[i];
  }
  function projRemove(code) {
    if (session().tier !== "CEO") throw new Error("Hanya CEO yang bisa menghapus proyek.");
    var l = projList().filter(function (p) { return p.code !== code; });
    save("da_projects", l);
    storageKeys(localStorage).forEach(function (k) { if (k.indexOf("da_pd:" + code + ":") === 0 || k === "da_docs:" + code) del(k); });
    if (load("da_project") === code) {
      if (l.length) { save("da_project", l[0].code); emit("project", l[0].code); }
      else { del("da_project"); emit("project", null); }
    }
    audit("Hapus proyek", code); emit("projects", l);
    queueMutation("delete_project", { code: code });
  }

  /* ---------------- data proyek (RAB, AHSP, DHSP, jadwal, …) ---------------- */
  var EMPTY = { rab: [], ahsp: {}, dhsp: { basis: "", upah: [], bahan: [], sewa: [] }, schedule: [], kurvaS: [],
    drawings: [], tukang: [], material: [], cek: [], rekap: [] };
  var loaded = {};
  var authPromise = null;
  var readyPromise = null;

  function loadScript(src) {
    return new Promise(function (res) {
      var s = document.createElement("script"); s.src = src; s.onload = function () { res(true); }; s.onerror = function () { res(false); };
      document.head.appendChild(s);
    });
  }
  function loadSeedAsset(kind, globalVar, staticPath) {
    if (window[globalVar]) return Promise.resolve(true);
    return loadScript(base() + staticPath).then(function (ok) {
      if (ok && window[globalVar]) return true;
      if (!window.fetch) return false;
      return fetch(apiUrl("data.php?action=seed_asset&file=" + encodeURIComponent(kind)), {
        credentials: "same-origin",
        headers: { Accept: "application/json, text/javascript" }
      }).then(function (res) {
        if (!res.ok) return false;
        var ct = res.headers.get("content-type") || "";
        if (ct.indexOf("application/json") >= 0) {
          return res.json().then(function (j) {
            var val = j && j.data !== undefined ? j.data : j;
            if (val && typeof val === "object") { window[globalVar] = val; return true; }
            return false;
          });
        }
        return loadScript(apiUrl("data.php?action=seed_asset&file=" + encodeURIComponent(kind)));
      }).catch(function () { return false; });
    });
  }

  function checkAuth() {
    if (authPromise) return authPromise;
    if (!window.fetch) {
      authPromise = Promise.resolve({ serverAvailable: false, status: 0, data: null });
      return authPromise;
    }
    authPromise = fetch(apiUrl("auth.php?_=" + Date.now()), {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      headers: { Accept: "application/json" }
    }).then(function (res) {
      var ct = res.headers.get("content-type") || "";
      if (ct.indexOf("application/json") < 0) return { serverAvailable: false, status: res.status, data: null };
      return res.json().then(function (data) {
        if (data && data.ok === true && data.user) {
          var prev = load("da_session", null) || {};
          var projs = Array.isArray(data.projects) ? data.projects : (Array.isArray(data.user.projects) ? data.user.projects : (Array.isArray(prev.projects) ? prev.projects : []));
          var now = Date.now();
          var merged = {
            username: data.user.username,
            name: data.user.name || data.user.username,
            tier: data.user.tier || "Staff",
            division: data.user.division || "",
            projects: projs,
            mustChangePass: !!data.user.mustChangePass,
            need2faSetup: !!data.user.need2faSetup,
            totpEnabled: !!data.user.totpEnabled,
            twofaRequired: !!data.user.twofaRequired,
            showOnStudio: data.user.showOnStudio,
            studioRole: data.user.studioRole || "",
            studioBio: data.user.studioBio || "",
            navOrder: (data.user.navOrder && typeof data.user.navOrder === "object") ? data.user.navOrder : (prev.username && sameUser(prev.username, data.user.username) && prev.navOrder ? prev.navOrder : {}),
            issuedAt: prev.username && sameUser(prev.username, data.user.username) && prev.issuedAt ? prev.issuedAt : now,
            lastActive: now,
            exp: prev.username && sameUser(prev.username, data.user.username) && prev.exp ? prev.exp : (now + 8 * 60 * 60 * 1000)
          };
          save("da_session", merged);
          if (data.csrf) setCsrf(data.csrf);
        }
        return { serverAvailable: true, status: res.status, data: data };
      });
    }).catch(function () {
      return { serverAvailable: false, status: 0, data: null };
    });
    return authPromise;
  }

  function hydrateFromBootstrap(res, requestedCode) {
    if (!res || !res.ok) return;
    if (Array.isArray(res.projects)) save("da_projects", res.projects);   // daftar kosong dari server = hapus proyek basi
    var targetCode = requestedCode === CO_MODE ? null : (res.activeProject || requestedCode || currentCode());
    if (targetCode && projGet(targetCode)) save("da_project", targetCode);
    var activeCode = currentCode();
    seeded = {}; memSeed = {}; seededMem = {};
    if (res.projectData && typeof res.projectData === "object" && activeCode) hydrated[activeCode] = true;

    if (res.library && typeof res.library === "object") {
      LIBNAMES.concat(Object.keys(res.library).filter(function (n) { return isAhspLib(n) && LIBNAMES.indexOf(n) < 0; })).forEach(function (name) {
        if (Object.prototype.hasOwnProperty.call(res.library, name)) {
          var v = res.library[name];
          if (v && v.__lazy) {   // pustaka besar: tidak disimpan di localStorage (batas ±5 MB); dimuat lewat loadLib()
            del("da_lib:" + name);
            var was = lazyMeta[name]; lazyMeta[name] = v;
            if (!was || was.at !== v.at) setMem(name, undefined);
            save("da_libmeta:" + name, { at: v.at, by: v.by, n: v.n, lazy: true });
          } else {
            delete lazyMeta[name]; setMem(name, undefined);
            if (v != null) save("da_lib:" + name, v); else del("da_lib:" + name);
          }
        }
      });
    }
    if (res.libMeta && typeof res.libMeta === "object") save("da_libmeta_all", res.libMeta);
    refreshAhspSets();
    if (Array.isArray(res.masterProposals)) save("da_mprop", res.masterProposals);

    if (res.projectData && typeof res.projectData === "object" && activeCode) {
      var prefix = "da_pd:" + activeCode + ":";
      var serverPd = res.projectData;
      try {
        storageKeys(localStorage).forEach(function (k) {
          if (k.indexOf(prefix) === 0) {
            var subKey = k.slice(prefix.length);
            if (!Object.prototype.hasOwnProperty.call(serverPd, subKey)) del(k);
          }
        });
      } catch (e) {}
      Object.keys(serverPd).forEach(function (k) {
        if (serverPd[k] != null) save(prefix + k, serverPd[k]);
        else del(prefix + k);
      });
    }

    if (Array.isArray(res.docsGlobal)) save("da_docs:_global", res.docsGlobal);
    if (Array.isArray(res.docsProject) && activeCode) save("da_docs:" + activeCode, res.docsProject);
    if (Array.isArray(res.notifications)) save("da_notif", res.notifications);
    if (Array.isArray(res.audit)) save("da_audit", res.audit);
    if (res.brand && typeof res.brand === "object") save("da_brand", res.brand);
    if (res.signatures && typeof res.signatures === "object") save("da_sign", res.signatures);
    if (Array.isArray(res.users)) {
      var cleanUsers = res.users.map(function (u) {
        var c = Object.assign({}, u);
        delete c.passHash; delete c.passSalt; delete c.passIter; delete c.password;
        return c;
      });
      save("da_users", cleanUsers);
    }
  }

  /* Buang salinan lokal da_pd:* proyek NON-aktif yang tidak punya mutasi tertunda di outbox (akan diambil ulang dari server saat diaktifkan). */
  function evictStaleProjects() {
    var active = currentCode();
    outboxGetAll().then(function (ops) {
      if (!Array.isArray(ops)) return;
      var busy = {};
      ops.forEach(function (o) {
        var p = o && o.payload || {};
        var c = o && o.action === "save_project_data" ? p.project : (p.code || (p.project && p.project.code) || p.project);
        if (typeof c === "string") busy[c] = 1;
      });
      storageKeys(localStorage).forEach(function (k) {
        var m = /^da_pd:([^:]+):/.exec(k);
        if (!m || m[1] === active || busy[m[1]]) return;
        if (!/^[A-Za-z0-9_.-]+$/.test(m[1])) return;
        del(k);
      });
      Object.keys(hydrated).forEach(function (c) { if (c !== active && !busy[c]) delete hydrated[c]; });
    }).catch(function () {});
  }

  function fetchBootstrap(code) {
    if (!window.fetch || !session().username) return Promise.resolve(null);
    var c = code || currentCode() || (companyMode() ? CO_MODE : "_none");
    return fetch(apiUrl("data.php?action=bootstrap&project=" + encodeURIComponent(c || "") + "&_=" + Date.now()), {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      headers: { Accept: "application/json" }
    }).then(function (res) {
      var ct = res.headers.get("content-type") || "";
      if (ct.indexOf("application/json") < 0) {
        throw Object.assign(new Error("Bootstrap bukan JSON (" + res.status + ")"), { status: res.status, serverUnavailable: true });
      }
      return res.json().then(function (data) {
        if (!res.ok || !data || data.ok === false) {
          throw Object.assign(new Error((data && data.message) || ("HTTP " + res.status)), { status: res.status, data: data });
        }
        hydrateFromBootstrap(data, c);
        evictStaleProjects();
        return data;
      });
    });
  }

  /* Muat data & dokumen proyek tertentu ke cache lokal tanpa mengganti proyek aktif / tanpa menggusur proyek aktif. */
  function loadProject(code) {
    if (!code || code === CO_MODE || !window.fetch || !session().username) return Promise.resolve(null);
    return fetch(apiUrl("data.php?action=bootstrap&project=" + encodeURIComponent(code) + "&_=" + Date.now()), {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      headers: { Accept: "application/json" }
    }).then(function (res) {
      var ct = res.headers.get("content-type") || "";
      if (ct.indexOf("application/json") < 0) return null;
      return res.json().then(function (data) {
        if (!res.ok || !data || data.ok === false) return null;
        if (data.projectData && typeof data.projectData === "object") {
          var prefix = "da_pd:" + code + ":";
          Object.keys(data.projectData).forEach(function (k) {
            if (data.projectData[k] != null) save(prefix + k, data.projectData[k]);
          });
        }
        if (Array.isArray(data.docsProject)) save("da_docs:" + code, data.docsProject);
        hydrated[code] = true;
        return data;
      });
    }).catch(function () { return null; });
  }

  function sync(opts) {
    opts = opts || {};
    if (!session().username || !getCsrf()) return Promise.resolve({ ok: false, unauthenticated: true });
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      return refreshPendingCount().then(function (n) {
        setSyncState({ state: "offline", pending: n });
        return { ok: false, offline: true, pending: n };
      });
    }
    setSyncState({ state: "syncing", error: null });
    return flushOutbox().then(function (fl) {
      if (fl && fl.offline) return fl;
      if (fl && !fl.ok && !fl.skipped) return fl;
      return fetchBootstrap(currentCode()).then(function (data) {
        return refreshPendingCount().then(function (n) {
          setSyncState({ state: n ? "offline" : "synced", pending: n, lastSync: nowIso(), error: null });
          emit("projects", projList());
          emit("lib", { sync: true });
          emit("data", { sync: true, code: currentCode() });
          emit("docs", { sync: true, project: currentCode() });
          emit("notif", { sync: true });
          emit("brand", DABrand.get());
          emit("users", users());
          return { ok: true, data: data, flushed: fl ? fl.flushed || 0 : 0 };
        });
      }).catch(function (err) {
        return refreshPendingCount().then(function (n) {
          var offline = isNetworkErr(err) || (err && err.serverUnavailable);
          setSyncState({
            state: offline ? "offline" : "error",
            pending: n,
            error: offline ? null : (err && err.message) || "Gagal sinkronisasi"
          });
          return { ok: false, offline: offline, error: err && err.message };
        });
      });
    });
  }

  function ready() {
    if (readyPromise) return readyPromise;
    var p = projGet(currentCode());
    if (!loaded.lib) loaded.lib = loadSeedAsset("lib", "DA_LIB", "data/lib.js");
    var seedChain = loaded.lib.then(function () {
      p = projGet(currentCode());
      if (!p || !p.dataFile) return true;
      return readyProj(p);
    });
    readyPromise = Promise.all([seedChain, checkAuth()]).then(function (arr) {
      var auth = arr[1];
      if (document.body && document.body.hasAttribute("data-access-denied")) return new Promise(function () {});
      if (!auth || !auth.serverAvailable || !auth.data || !auth.data.ok) {
        // Login page or unauthenticated/denied shell: jangan jalankan bootstrap data
        if (document.body && document.body.getAttribute("data-page") !== "login" && document.body.hasAttribute("data-deck")) {
          return new Promise(function () {});
        }
        return true;
      }
      // Wajib ganti kata sandi / pasang 2FA: portal.js menampilkan layar wajib, data tidak dimuat
      if (auth.data.restricted) return new Promise(function () {});
      // Cek izin deck sebelum muat data deck sensitif
      var deck = document.body && document.body.getAttribute("data-deck");
      if (deck && window.DAPortal && DAPortal.allowedDecks) {
        try {
          if (DAPortal.allowedDecks(auth.data.user).indexOf(deck) < 0) return new Promise(function () {});
        } catch (e) {}
      }
      return sync({ initial: true }).then(function () {
        var need = ((document.body && document.body.getAttribute("data-libs")) || "").split(/\s+/).filter(Boolean);
        // halaman yang memuat AHSP master juga memuat kategori AHSP tambahan (pustaka ahsp:<KODE>)
        if (need.some(function (n) { return n.indexOf("ahsp:") === 0; })) PSETS.forEach(function (k) { if (AHSP_META[k] && AHSP_META[k].custom) need.push("ahsp:" + k); });
        var np = projGet(currentCode());
        return Promise.all([loadLibs(need), np && np.dataFile ? readyProj(np) : true]).then(function () { return true; });
      }).catch(function () { return true; });
    });
    return readyPromise;
  }
  function readyProj(p) {
    if (window.DA_DATA && window.DA_DATA.project && window.DA_DATA.project.code === p.code) return Promise.resolve(true);
    if (!loaded[p.dataFile]) {
      var assetName = p.dataFile.replace(/^data\/|\.js$/g, "");
      loaded[p.dataFile] = loadSeedAsset(assetName, "DA_DATA", p.dataFile);
    }
    return loaded[p.dataFile];
  }
  function baseData(code) {
    var D = window.DA_DATA;
    if (D && D.project && D.project.code === code) return D;
    return null;
  }
  /* minggu pelaksanaan: tanggal mulai = MC0 / W0 (progres 0%); W1 = 7 hari pertama sejak tanggal mulai, W2 menyusul, dst. */
  function weeksFrom(start, n) { return weeksOf({ start: start, weeks: Math.max(1, Math.min(260, Math.round(+n || 12))) }); }
  function startOf(code) { var w = data("weeks", code) || []; if (w.length && w[0].start) return w[0].start; return (projGet(code || currentCode() || "_none") || {}).start || ""; }
  function weeksOf(p) {
    var out = [], st = new Date((p.start || todayIso()) + "T00:00:00");
    for (var i = 0; i < (p.weeks || 12); i++) {
      var a = new Date(st.getTime() + i * 7 * 864e5), b = new Date(a.getTime() + 6 * 864e5);
      out.push({ w: i + 1, start: iso(a), end: iso(b) });
    }
    return out;
  }
  function iso(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }

  /* ---------------- pustaka MASTER (perusahaan) + salinan per proyek: harga dasar & AHSP ----------------
     MASTER (tabel library_data, dibaca semua, disunting Team Leader ke atas):
       ahsp:PUPR · ahsp:DKI · ahsp:RABSENDIRI (untuk RAB) · ahsp:DOING · ahsp:ANALISIS (untuk RAP, templat analisis sendiri)
       harga (kota bawaan) · harga:<KODE> (kota lain, dimuat malas) · harga:index ({cities:[{kode,nama,provinsi,tahun,updated,n}]})
     PROYEK (data proyek, independen dari master setelah dipanggil):
       ahsp:PUPR · ahsp:DKI · ahsp:RABSENDIRI · ahsp:DOING · ahspProyek (= salinan ANALISIS; kunci set "PROYEK") · harga
     Kunci set lama tetap (PUPR, DOING, PROYEK) agar referensi RAB/RAP tidak putus. Master hanya dipakai ketika proyek memanggilnya. */
  var AHSP_SETS = { PUPR: "AHSP PUPR Cipta Karya (resmi)", DKI: "AHSP Jakarta (Bangun Jakarta)", RABSENDIRI: "AHSP sendiri (RAB)",
                    DOING: "AHSP RAP do/ing", PROYEK: "AHSP Pelaksanaan analisis sendiri" };
  var AHSP_META = {
    PUPR: { key: "PUPR", label: AHSP_SETS.PUPR, short: "PUPR", purpose: "RAB", scope: "global", lib: "ahsp:PUPR", pkey: "ahsp:PUPR",
      desc: "AHSP resmi Bidang Cipta Karya untuk RAB/tender: koefisien resmi, biaya umum dan keuntungan 10%. Harga komponen mengikuti harga kota proyek.", source: "SE Dirjen Bina Konstruksi 47/SE/Dk/2026 (database biaya do/ing 2026)" },
    DKI: { key: "DKI", label: AHSP_SETS.DKI, short: "DKI", purpose: "RAB", scope: "global", lib: "ahsp:DKI", pkey: "ahsp:DKI",
      desc: "AHSP Bangun Jakarta untuk RAB proyek di Jakarta: koefisien DCKTRP DKI, biaya umum dan keuntungan 15%.", source: "Bangun Jakarta 2026, DCKTRP DKI (database biaya do/ing 2026)" },
    RABSENDIRI: { key: "RABSENDIRI", label: AHSP_SETS.RABSENDIRI, short: "RAB sendiri", purpose: "RAB", scope: "global", lib: "ahsp:RABSENDIRI", pkey: "ahsp:RABSENDIRI",
      desc: "Analisa harga satuan milik perusahaan untuk menyusun harga penawaran (RAB).", source: "Disusun sendiri oleh do/ing architecture (impor CSV di Master data)" },
    DOING: { key: "DOING", label: AHSP_SETS.DOING, short: "Pelaksanaan DA", purpose: "RAP", scope: "global", lib: "ahsp:DOING", pkey: "ahsp:DOING",
      desc: "Biaya pelaksanaan do/ing untuk RAP: koefisien tenaga lebih rendah dari resmi (produktivitas pasar), bahan & alat sama, overhead 4%. Selisih RAB − RAP = margin.", source: "AHSP PUPR CK + tambahan Jakarta, faktor tenaga dari BoQ LEIS (database biaya do/ing 2026)" },
    PROYEK: { key: "PROYEK", label: AHSP_SETS.PROYEK, short: "Analisis sendiri", purpose: "RAP", scope: "global", lib: "ahsp:ANALISIS", pkey: "ahspProyek",
      desc: "Templat analisa biaya pelaksanaan hasil analisis sendiri untuk RAP. Setiap proyek memanggil dan menyunting salinannya sendiri.", source: "Disusun tim perusahaan (templat kosong sampai diisi)" }
  };
  var PSETS = ["PUPR", "DKI", "RABSENDIRI", "DOING", "PROYEK"], BASE_SETS = PSETS.slice();
  /* kategori AHSP tambahan (dibuat Head/CEO di Master data). Registri di pustaka "ahsp:index" = {sets:[{key,label,short,purpose,desc,source,at,by}]}.
     Isi tiap kategori = pustaka master "ahsp:<KEY>"; salinan proyek = data proyek "ahsp:<KEY>". PSETS/AHSP_SETS/AHSP_META diperbarui di tempat. */
  var AHSP_KEY_RE = /^[A-Z][A-Z0-9]{1,15}$/;
  function ahspCustom() { var x = lib("ahsp:index"); return (x && Array.isArray(x.sets) ? x.sets : []).filter(function (s) { return s && AHSP_KEY_RE.test(s.key) && BASE_SETS.indexOf(s.key) < 0 && s.key !== "ANALISIS" && s.key !== "INDEX"; }); }
  function refreshAhspSets() {
    PSETS.length = 0; BASE_SETS.forEach(function (k) { PSETS.push(k); });
    Object.keys(AHSP_META).forEach(function (k) { if (AHSP_META[k].custom) { delete AHSP_META[k]; delete AHSP_SETS[k]; } });
    ahspCustom().forEach(function (c) {
      var purpose = c.purpose === "RAP" ? "RAP" : "RAB";
      AHSP_SETS[c.key] = String(c.label || c.key);
      AHSP_META[c.key] = { key: c.key, label: AHSP_SETS[c.key], short: String(c.short || c.key), purpose: purpose, scope: "global", lib: "ahsp:" + c.key, pkey: "ahsp:" + c.key,
        desc: String(c.desc || "Kategori AHSP tambahan perusahaan."), source: String(c.source || "Disusun sendiri (kategori tambahan Master data)"), custom: true, at: c.at || "", by: c.by || "" };
      PSETS.push(c.key);
    });
  }
  function ahspSetsFor(purpose) { return PSETS.filter(function (k) { return !purpose || (AHSP_META[k] || {}).purpose === purpose; }); }
  function addAhspSet(o) {
    if (!canMaster()) return { ok: false, error: "Hanya Head atau CEO yang dapat menambah kategori AHSP." };
    var key = String(o.key || "").trim().toUpperCase(), label = String(o.label || "").trim();
    if (!AHSP_KEY_RE.test(key)) return { ok: false, error: "Kode 2–16 huruf/angka kapital, diawali huruf (mis. BALI, HEMAT2)." };
    if (BASE_SETS.indexOf(key) >= 0 || key === "ANALISIS" || key === "INDEX" || AHSP_META[key]) return { ok: false, error: "Kode " + key + " sudah dipakai." };
    if (!label || label.length > 80) return { ok: false, error: "Nama kategori wajib diisi (maks. 80 karakter)." };
    var sets = ahspCustom().slice();
    if (sets.length >= 40) return { ok: false, error: "Maksimum 40 kategori tambahan." };
    sets.push({ key: key, label: label, short: String(o.short || key).trim().slice(0, 24) || key, purpose: o.purpose === "RAP" ? "RAP" : "RAB",
      desc: String(o.desc || "").trim().slice(0, 400), source: String(o.source || "").trim().slice(0, 200), at: nowIso(), by: session().username || "" });
    if (!setLib("ahsp:index", { sets: sets })) return { ok: false, error: "Gagal menyimpan." };
    refreshAhspSets(); return { ok: true, key: key };
  }
  function updateAhspSet(key, o) {
    if (!canMaster()) return false;
    var sets = ahspCustom().map(function (s) { return s.key === key ? Object.assign({}, s, { label: String(o.label || s.label).trim().slice(0, 80), short: String(o.short || s.short || key).trim().slice(0, 24), desc: String(o.desc != null ? o.desc : s.desc || "").trim().slice(0, 400), source: String(o.source != null ? o.source : s.source || "").trim().slice(0, 200) }) : s; });
    var ok = setLib("ahsp:index", { sets: sets }); refreshAhspSets(); return ok;
  }
  function removeAhspSet(key) {   // hapus dari daftar + kosongkan pustaka master-nya. Salinan di proyek tetap (data proyek independen).
    if (!canMaster() || !AHSP_META[key] || !AHSP_META[key].custom) return false;
    var ok = setLib("ahsp:index", { sets: ahspCustom().filter(function (s) { return s.key !== key; }) });
    if (ok) { resetLib("ahsp:" + key); audit("Hapus kategori AHSP " + key, ""); }
    refreshAhspSets(); return ok;
  }
  function mkey(set) { return "ahsp:" + (set === "PROYEK" || set === "ANALISIS" ? "ANALISIS" : set); }          // kunci pustaka master
  function pkey(set) { return set === "PROYEK" || set === "ANALISIS" ? "ahspProyek" : "ahsp:" + set; }         // kunci data proyek
  function emptyHarga() { return { basis: "", bahan: [], jasa: [], sewa: [] }; }
  function libBase(name) {
    var L = window.DA_LIB || {};
    if (name === "harga") return clone(L.harga) || emptyHarga();
    if (name === "ahsp:PUPR") return clone((L.ahspPupr || {}).items) || {};
    if (name === "ahsp:DOING") {   // V1 = salinan PUPR tanpa overhead/keuntungan (biaya pelaksanaan) sampai disunting
      var a = lib("ahsp:PUPR");
      Object.keys(a).forEach(function (k) { var x = a[k]; x.ohPct = 0; x.ohAmount = 0; x.total = x.subtotal; });
      return a;
    }
    if (name === "ahsp:DKI" || name === "ahsp:RABSENDIRI" || name === "ahsp:ANALISIS") return {};   // slot templat: kosong sampai diimpor/diisi
    if (name === "harga:index") return { cities: [] };
    if (name === "ahsp:index") return { sets: [] };
    if (isAhspLib(name)) return {};   // kategori tambahan: kosong sampai diisi/diimpor   // daftar kota diisi pemilik lewat halaman Harga dasar per kota
    if (/^harga:[A-Z0-9_]{2,32}$/.test(name) && name.indexOf("\n") < 0) return null;   // kota belum terisi
    return null;
  }
  /* pustaka besar (AHSP master, material riil): hanya di memori halaman, dimuat dari server dengan loadLib(name) */
  var LIBNAMES = ["harga", "harga:index", "ahsp:index", "ahsp:PUPR", "ahsp:DOING", "ahsp:DKI", "ahsp:RABSENDIRI", "ahsp:ANALISIS", "material:riil", "spek:material"];
  function isAhspLib(name) { return /^ahsp:[A-Z][A-Z0-9]{1,15}$/.test(name); }
  function isLibName(name) { return LIBNAMES.indexOf(name) >= 0 || isAhspLib(name); }
  var memLib = {}, memView = {}, lazyMeta = {}, libLoading = {};
  function setMem(name, v) { if (v === undefined) delete memLib[name]; else memLib[name] = v; delete memView[name]; }
  function isLazy(name) { return !!lazyMeta[name]; }
  function libLoaded(name) { return !isLazy(name) || memLib[name] !== undefined; }
  function lib(name) {
    if (memLib[name] !== undefined) { if (memView[name] === undefined) memView[name] = clone(memLib[name]); return memView[name]; }   // satu salinan kerja per versi (pustaka besar: hindari clone MB tiap panggilan)
    if (isLazy(name)) return name.indexOf("ahsp:") === 0 ? {} : null;   // belum dimuat: anggap kosong (halaman memanggil loadLib dulu)
    var o = load("da_lib:" + name, undefined); return o !== undefined ? o : libBase(name);
  }
  function libStore(name, val) {   // simpan lokal: memori untuk pustaka besar, localStorage untuk yang kecil
    if (isLazy(name) || /^harga:(?!index$)[A-Z0-9_]+$/.test(name) || (name.indexOf("ahsp:") === 0 && JSON.stringify(val || {}).length > 262144)) {
      setMem(name, clone(val)); lazyMeta[name] = lazyMeta[name] || { __lazy: true, at: nowIso() }; del("da_lib:" + name); return true;
    }
    return save("da_lib:" + name, val);
  }
  function libPrev(name) { return memLib[name] !== undefined ? clone(memLib[name]) : load("da_lib:" + name, undefined); }
  /* muat pustaka besar dari server. Resolve {ok, data, error}. Dipanggil otomatis oleh ready() untuk <body data-libs="..."> */
  function loadLib(name) {
    if (!isLazy(name) || memLib[name] !== undefined) return Promise.resolve({ ok: true, data: lib(name) });
    if (libLoading[name]) return libLoading[name];
    if (!window.fetch || !session().username) return Promise.resolve({ ok: false, error: "Belum masuk." });
    libLoading[name] = fetch(apiUrl("data.php?action=lib&key=" + encodeURIComponent(name) + "&_=" + Date.now()), { method: "GET", credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (res) { return res.json(); })
      .then(function (j) {
        delete libLoading[name];
        if (!j || !j.ok) return { ok: false, error: (j && j.message) || "Gagal memuat pustaka." };
        setMem(name, j.data == null ? (name.indexOf("ahsp:") === 0 ? {} : null) : j.data);
        emit("lib", { name: name, loaded: true });
        return { ok: true, data: lib(name) };
      })
      .catch(function () { delete libLoading[name]; return { ok: false, error: "Server tidak terjangkau; pustaka master belum termuat." }; });
    return libLoading[name];
  }
  function loadLibs(names) { return Promise.all((names || []).filter(isLibName).map(loadLib)); }
  function libMeta(name) { var all = load("da_libmeta_all", {}) || {}; return all[name] || null; }
  /* Head & CEO menyunting master langsung. Team Leader & Staff mengajukan usulan harga (disetujui TL/Head/CEO). */
  function canMaster() { return atLeast("Head"); }
  function setLib(name, val) {
    if (!canMaster()) return false;
    var prev = libPrev(name);
    var big = isLazy(name) && prev && typeof prev === "object" && name.indexOf("ahsp:") === 0;
    var ok = libStore(name, val);
    if (ok) {
      save("da_libmeta:" + name, { at: nowIso() });
      audit("Ubah pustaka " + name, "");
      if (big) queueAhspPatch(name, prev, val); else queueMutation("save_lib", { name: name, data: val });
      if (window.DAUndo) DAUndo.push({ label: "Ubah " + libLabel(name),
        undo: function () {
          if (prev === undefined) { del("da_lib:" + name); setMem(name, undefined); queueMutation("reset_lib", { name: name }); }
          else if (big) { libStore(name, prev); queueAhspPatch(name, val, prev); }
          else { libStore(name, prev); queueMutation("save_lib", { name: name, data: prev }); }
          emit("lib", { name: name, undo: true }); emit("data", { key: libKey(name), undo: true });
        },
        redo: function () {
          libStore(name, val); if (big) queueAhspPatch(name, prev, val); else queueMutation("save_lib", { name: name, data: val });
          emit("lib", { name: name }); emit("data", { key: libKey(name) });
        } });
      emit("lib", { name: name }); emit("data", { key: libKey(name) });
    }
    return ok;
  }
  /* kirim hanya analisa yang berubah (pustaka AHSP master bisa >3 MB) */
  function queueAhspPatch(name, a, b) {
    a = a || {}; b = b || {}; var n = 0;
    // bandingkan isi yang berarti (uraian, satuan, overhead, kode & koefisien komponen); harga/jumlah hasil hitung ulang tidak dihitung sebagai perubahan
    Object.keys(b).forEach(function (k) { if (!a[k] || ahspSig(a[k]) !== ahspSig(b[k])) { queueMutation("patch_lib", { key: name, code: k, item: b[k] }); n++; } });
    Object.keys(a).forEach(function (k) { if (!(k in b)) { queueMutation("patch_lib", { key: name, code: k, item: null }); n++; } });
    return n;
  }
  /* ubah SATU baris harga master (Head/CEO). kode kota DEFAULT = kota bawaan. row null = hapus. */
  function patchHarga(kode, group, code, row) {
    if (!canMaster()) return false;
    var key = !kode || kode === "DEFAULT" ? "harga" : "harga:" + kode, H = normHarga(clone(lib(key)) || emptyHarga()), rows = H[group] || [], i = -1;
    rows.forEach(function (r, j) { if (String(r.code).toLowerCase() === String(code).toLowerCase()) i = j; });
    if (row) { if (i >= 0) rows[i] = Object.assign({}, rows[i], row, { code: code }); else rows.push(Object.assign({}, row, { code: code })); }
    else if (i >= 0) rows.splice(i, 1);
    H[group] = rows; if (group === "jasa") H.upah = rows; delete H.upah;
    save("da_lib:" + key, H); save("da_libmeta:" + key, { at: nowIso() });
    queueMutation("patch_lib", { key: key, group: group, code: code, row: row || null });
    emit("lib", { name: key }); emit("data", { key: libKey(key) });
    return true;
  }
  /* ---- usulan material / harga baru (perlu persetujuan Team Leader, Head, atau CEO) ---- */
  function proposals() { return load("da_mprop", []) || []; }
  function canApprove(p) { return atLeast("Team Leader") && (!p || atLeast("Head") || !sameUser(p.by, session().username)); }
  function proposeHarga(o) {   // o = {kind:'baru'|'ubah', group, row:{code,name,unit,cat,src,note}, prices:{DEFAULT:..}, reason}
    return postDataApi(Object.assign({ action: "propose_master" }, o)).then(function (r) { if (r.proposals) save("da_mprop", r.proposals); emit("proposals", {}); return r; });
  }
  function reviewProposal(id, approve, note) {
    return postDataApi({ action: "review_master", id: id, decision: approve ? "approve" : "reject", note: note || "" }).then(function (r) {
      if (r.proposals) save("da_mprop", r.proposals);
      emit("proposals", {});
      return sync({}).then(function () { emit("lib", { name: "harga" }); return r; }, function () { return r; });
    });
  }
  /* muat data awal database biaya do/ing (Head/CEO). mode 'fill' = hanya pustaka kosong; 'replace' = timpa. */
  function seedMaster(mode, keys) {
    return postDataApi({ action: "seed_master", mode: mode || "fill", keys: keys || null }).then(function (r) {
      memLib = {}; memView = {}; return sync({}).then(function () { emit("lib", { name: "*" }); return r; }, function () { return r; });
    });
  }
  function libKey(name) { return "lib:" + name; }
  function libLabel(name) { return name === "harga" ? "harga Bahan/Jasa/Sewa (master)" : name === "spek:material" ? "spesifikasi material (master)" : name.indexOf("harga:") === 0 ? "harga kota " + name.slice(6) : name === "ahsp:index" ? "daftar kategori AHSP" : AHSP_SETS[name.split(":")[1] === "ANALISIS" ? "PROYEK" : name.split(":")[1]] || name; }
  function resetLib(name) {
    if (!canMaster()) return false;
    del("da_lib:" + name); del("da_libmeta:" + name); setMem(name, undefined);
    audit("Kembalikan pustaka " + name, "");
    queueMutation("reset_lib", { name: name });
    emit("lib", { name: name }); emit("data", { key: libKey(name) });
    return true;
  }
  function libEdited(name) { return isLazy(name) || memLib[name] !== undefined || load("da_lib:" + name, undefined) !== undefined; }

  /* ---- master ---- */
  function normHarga(h) { h = h || emptyHarga(); h.bahan = h.bahan || []; h.sewa = h.sewa || []; h.jasa = h.jasa || h.upah || []; h.upah = h.jasa; h.basis = h.basis || ""; return h; }
  function masterAhsp(set) { return lib(mkey(set || "PUPR")) || {}; }
  function setMasterAhsp(set, val) { return setLib(mkey(set), val); }
  function masterAhspInfo(set) {
    var k = mkey(set), m = load("da_libmeta:" + k, null);
    if (isLazy(k) && memLib[k] === undefined) { var z = lazyMeta[k]; return { count: z.n || 0, filled: z.n || 0, edited: true, updated: z.at || (m && m.at) || "", lazy: true, versi: z.versi || "" }; }
    return Object.assign(ahspStat(masterAhsp(set), libEdited(k), (m && m.at) || ""), { versi: ((libMeta(k) || {}).versi) || "" });
  }
  function masterHarga(kode) {
    if (!kode || kode === "DEFAULT") return normHarga(lib("harga"));
    var h = lib("harga:" + kode); return h ? normHarga(h) : null;   // null = belum dimuat / kosong
  }
  function setMasterHarga(kode, val) { return setLib(!kode || kode === "DEFAULT" ? "harga" : "harga:" + kode, val); }
  function masterHargaIndex() { var x = lib("harga:index"); return (x && x.cities) || []; }
  function resetMasterHarga(kode) { return !kode || kode === "DEFAULT" ? false : resetLib("harga:" + kode); }
  function setMasterHargaIndex(cities) { return setLib("harga:index", { cities: cities }); }
  function hargaCount(h) { return h ? (h.bahan || []).length + (h.jasa || h.upah || []).length + (h.sewa || []).length : 0; }
  /* Kota bawaan master = Jakarta (Jabodetabek). Disimpan dengan kunci internal "DEFAULT" (pustaka "harga"),
     ditampilkan dengan kode kota biasa JKT. Kode JKT dicadangkan untuk kota bawaan. */
  var DEF_KODE = "JKT";
  function defaultKotaInfo() {
    var h = lib("harga") || {}, b = String(h.basis || ""), prov = b.split(",").slice(1).join(",").trim(), y = /20\d\d/.exec(b);
    return { kode: DEF_KODE, nama: "Jakarta & sekitarnya (Jabodetabek)", provinsi: prov || "DKI JAKARTA", tahun: String(h.tahun || (y ? y[0] : "")) };
  }
  function kotaLabel(k) {
    if (!k || k === "DEFAULT" || k === DEF_KODE) return "Jakarta (" + DEF_KODE + ")";
    var c = masterHargaIndex().filter(function (x) { return x.kode === k; })[0];
    return c ? c.nama + " (" + k + ")" : k;
  }
  function defaultKota() { var b = (lib("harga") || {}).basis || ""; var m = /KAB\.?\s*[^,]+,\s*.+$/i.exec(b) || /KOTA\s+[^,]+,\s*.+$/i.exec(b); return m ? m[0] : (b || "belum diisi"); }
  /* muat satu kota dari server (bootstrap tidak membawa semua kota). Resolve ke {ok:true, data, empty?, cached?} atau {ok:false, error}.
     empty = server menyatakan belum ada data (kota baru). cached = server tak terjangkau, memakai salinan lokal. */
  function loadMasterHarga(kode) {
    if (!kode || kode === "DEFAULT") return Promise.resolve({ ok: true, data: masterHarga() });
    if (!/^[A-Z0-9_]{2,32}$/.test(kode)) return Promise.resolve({ ok: false, error: "Kode kota tidak valid." });
    var cached = masterHarga(kode);
    function fail(msg) { return cached ? { ok: true, data: cached, cached: true } : { ok: false, error: msg || "Data kota belum termuat." }; }
    if (!window.fetch || !session().username) return Promise.resolve(fail());
    return fetch(apiUrl("data.php?action=lib&key=" + encodeURIComponent("harga:" + kode) + "&_=" + Date.now()), { method: "GET", credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (res) { return res.json(); })
      .then(function (j) {
        if (!j || !j.ok) return fail(j && j.message);
        if (j.data == null) return { ok: true, data: cached, empty: true };
        return outboxGetAll().then(function (ops) {
          var pend = (ops || []).some(function (o) { return o && o.action === "save_lib" && o.payload && o.payload.name === "harga:" + kode; });
          if (!pend) { setMem("harga:" + kode, j.data); lazyMeta["harga:" + kode] = lazyMeta["harga:" + kode] || { __lazy: true }; del("da_lib:harga:" + kode); }   // simpanan tertunda di outbox lebih baru daripada server; harga kota hanya di memori (hemat localStorage)
          return { ok: true, data: masterHarga(kode), pending: pend };
        });
      })
      .catch(function () { return fail(); });
  }

  /* ---- ringkasan & pembanding analisa ---- */
  function ahspStat(A, edited, updated) {
    var ks = Object.keys(A || {}), filled = 0;
    ks.forEach(function (k) { var a = A[k]; if (a && (a.groups || []).some(function (g) { return (g.rows || []).some(function (r) { return +r.koef; }); })) filled++; });
    return { count: ks.length, filled: filled, edited: !!edited, updated: updated || "" };
  }
  /* tanda tangan analisa: uraian, satuan, overhead, dan baris (kelompok, kode, koefisien). Harga tidak ikut (mengikuti harga proyek). */
  function ahspSig(a) {
    if (!a) return "";
    var o = [String(a.name || "").trim(), String(a.unit || "").trim(), +a.ohPct || 0];
    (a.groups || []).forEach(function (g) { (g.rows || []).forEach(function (r) { o.push(String(g.name).toUpperCase().slice(0, 3) + "|" + r.code + "|" + String(r.name || "").trim() + "|" + (+r.koef || 0)); }); });
    return o.join("\n");
  }
  function ahspSame(a, b) { return ahspSig(a) === ahspSig(b); }

  /* ---- proyek: salinan AHSP + harga ---- */
  var seeded = {}, memSeed = {}, seededMem = {}, hydrated = {};
  function pdk(code, key) { return "da_pd:" + code + ":" + key; }
  function canSeed() { return !!session().username && atLeast("Team Leader"); }
  function putRaw(code, key, val) {   // simpan data proyek tanpa undo (dipakai migrasi)
    if (!code || code === "_none") return false;
    if (save(pdk(code, key), val)) { queueMutation("save_project_data", { project: code, key: key, data: val }); audit("Salin pustaka ke proyek: " + key, code); return true; }
    return false;
  }
  function itemsOfRab(rab) { var o = []; (rab || []).forEach(function (s) { (s.subs || []).forEach(function (b) { (b.items || []).forEach(function (it) { o.push(it); }); }); }); return o; }
  /* MIGRASI (idempotent, satu tempat): proyek lama yang item RAB/RAP-nya merujuk kode AHSP, tetapi belum punya salinan, diberi salinan
     persis kode yang dirujuk dari pustaka (yang mungkin sudah disunting) + harga proyek dari harga bawaan. Tim Leader ke atas: disimpan;
     lainnya: hanya di memori. Proyek tanpa rujukan mulai kosong. */
  function ensureProject(code) {
    if (!code || seeded[code] || seeding) return;
    var hyd = !!hydrated[code];   // belum dimuat dari server: hanya seed memori, jangan simpan/antrekan (bisa menimpa data server)
    if (!hyd && seededMem[code]) return;
    seeding = true;
    try {
      var rab = load(pdk(code, "rab"), undefined), b = baseData(code);
      if (rab === undefined) rab = b && b.rab ? b.rab : [];
      var refs = { PUPR: {}, DKI: {}, RABSENDIRI: {}, DOING: {} }, any = false, items = itemsOfRab(rab);
      PSETS.forEach(function (k) { if (AHSP_META[k] && AHSP_META[k].custom) refs[k] = {}; });
      items.forEach(function (it) {
        if (it.ahsp) { var s = refs[it.ahspSet] ? it.ahspSet : (it.ahspSet === "PROYEK" ? null : "PUPR"); if (s) { refs[s][it.ahsp] = 1; any = true; } }
        var rc = it.ahspRap || it.ahsp; if (rc && it.ahspRapSet !== "PROYEK") { refs[refs[it.ahspRapSet] ? it.ahspRapSet : "DOING"][rc] = 1; any = true; }
      });
      Object.keys(refs).forEach(function (s) {
        var key = pkey(s), ks = Object.keys(refs[s]);
        if (!ks.length || load(pdk(code, key), undefined) !== undefined || memSeed[code + "|" + key]) return;
        var M = masterAhsp(s), out = {}, n = 0;
        ks.forEach(function (c) { if (M[c]) { var a = clone(M[c]); a.src = { set: mkey(s).slice(5), at: nowIso(), by: session().username || "", migrasi: true }; out[c] = a; n++; } });
        if (!n) return;
        if (!(hyd && canSeed() && load(pdk(code, key), undefined) === undefined && putRaw(code, key, out))) memSeed[code + "|" + key] = out;
      });
      var hasProy = Object.keys(load(pdk(code, "ahspProyek"), {}) || {}).length > 0;
      if (load(pdk(code, "harga"), undefined) === undefined && !memSeed[code + "|harga"] && (any || hasProy || items.length)) {
        var h = normHarga(clone(lib("harga"))); delete h.upah; h.src = { kota: "DEFAULT", at: nowIso(), migrasi: true };
        if (hargaCount(h) && !(hyd && canSeed() && load(pdk(code, "harga"), undefined) === undefined && putRaw(code, "harga", h))) memSeed[code + "|harga"] = h;
      }
    } finally { seeding = false; }
    if (hyd) seeded[code] = true; else seededMem[code] = true;
  }
  var seeding = false;
  function projGetData(code, key, fb) {
    ensureProject(code);
    var v = load(pdk(code, key), undefined);
    if (v === undefined) v = memSeed[code + "|" + key] !== undefined ? clone(memSeed[code + "|" + key]) : fb;
    return v;
  }
  function harga(code) { code = code || currentCode() || "_none"; var h = projGetData(code, "harga", null); return normHarga(h ? h : emptyHarga()); }
  function ahspOf(set, code) { code = code || currentCode() || "_none"; return projGetData(code, pkey(set || "PUPR"), {}) || {}; }
  function ahspInfo(set, code) {
    code = code || currentCode() || "_none";
    var A = ahspOf(set, code), at = "", by = "";
    Object.keys(A).forEach(function (k) { var s = A[k] && A[k].src; if (s && s.at && s.at > at) at = s.at; });
    return Object.assign(ahspStat(A, load(pdk(code, pkey(set)), undefined) !== undefined, at), { master: mkey(set) });
  }
  function setAhsp(set, val, code) { code = code || currentCode(); if (!code) return false; delete memSeed[code + "|" + pkey(set)]; return setData(pkey(set), val, code); }
  function setHarga(val, code) { code = code || currentCode(); if (!code) return false; delete memSeed[code + "|harga"]; return setData("harga", val, code); }
  /* panggil analisa dari master ke proyek. codes = array kode atau "all". */
  function pullAhsp(set, codes, o, code) {
    o = o || {}; code = code || currentCode() || "_none";
    var r = { added: 0, skipped: 0, overwritten: 0, missing: 0 };
    if (!canSeed()) { r.denied = true; return r; }
    var M = masterAhsp(set), P = ahspOf(set, code), list = codes === "all" ? Object.keys(M) : (codes || []);
    var want = {}, q = list.slice();
    while (q.length) {   // ikutkan analisa penunjang (komponen HSP.n yang menaut ke analisa lain) agar breakdown material lengkap
      var c0 = q.shift(); if (want[c0]) continue; want[c0] = list.indexOf(c0) >= 0 ? 1 : 2;
      ((M[c0] && M[c0].groups) || []).forEach(function (g) { (g.rows || []).forEach(function (x) { if (x.link && M[x.link] && !want[x.link]) q.push(x.link); }); });
    }
    Object.keys(want).forEach(function (c) {
      if (!M[c]) { r.missing++; return; }
      if (P[c]) { if (!o.overwrite || want[c] === 2) { if (want[c] === 1) r.skipped++; return; } r.overwritten++; } else if (want[c] === 1) r.added++; else r.linked = (r.linked || 0) + 1;
      var a = clone(M[c]); a.src = { set: mkey(set).slice(5), at: nowIso(), by: session().username || "" }; P[c] = a;
    });
    if (r.added + r.overwritten + (r.linked || 0)) setAhsp(set, P, code);
    return r;
  }
  /* panggil harga dasar kota ke proyek. Mengembalikan Promise {ok, added, updated, count, reason}. */
  function pullHarga(kode, o, code) {
    o = o || {}; code = code || currentCode() || "_none"; kode = kode || "DEFAULT";
    if (!canSeed()) return Promise.resolve({ ok: false, reason: "Hanya Team Leader ke atas." });
    return loadMasterHarga(kode).then(function (lr) {
      if (!lr || !lr.ok) return { ok: false, reason: (lr && lr.error) || "Data harga kota belum termuat." };
      var src = lr.data;
      if (!src || !hargaCount(src)) return { ok: false, reason: "Data harga kota ini masih kosong." };
      var stamp = { kota: kode, at: nowIso() }, out, added = 0, updated = 0, tb = o.tambahan || {};
      /* tambahan harga lokasi (%) per kelompok: diterapkan sekali saat memanggil; dicatat di src */
      if (["bahan", "jasa", "sewa"].some(function (g) { return +tb[g]; })) {
        src = clone(src);
        ["bahan", "jasa", "sewa"].forEach(function (g) { var f = 1 + (+tb[g] || 0) / 100; if (f !== 1) (src[g] || []).forEach(function (r) { r.price = Math.round((+r.price || 0) * f * 100) / 100; }); });
        stamp.tambahan = { bahan: +tb.bahan || 0, jasa: +tb.jasa || 0, sewa: +tb.sewa || 0 };
      }
      if (o.mode === "merge") {
        out = harga(code); delete out.upah;
        ["bahan", "jasa", "sewa"].forEach(function (g) {
          (src[g] || []).forEach(function (r) {
            var hit = (out[g] = out[g] || []).filter(function (x) { return x.code === r.code && String(x.name).trim().toLowerCase() === String(r.name).trim().toLowerCase(); })[0];
            if (hit) { if (+hit.price !== +r.price) { hit.price = r.price; updated++; } } else { out[g].push(clone(r)); added++; }
          });
        });
        out.basis = out.basis || src.basis;
      } else { out = clone(src); delete out.upah; added = hargaCount(src); }
      out.src = stamp;
      return { ok: setHarga(out, code), added: added, updated: updated, count: hargaCount(out), tambahan: !!stamp.tambahan };
    });
  }

  function data(key, code) {
    if (key === "dhsp") return harga(code);
    if (key === "ahsp") return ahspOf("PUPR", code);
    code = code || currentCode() || "_none";
    var ov = load("da_pd:" + code + ":" + key, undefined);
    if (ov !== undefined) return ov;
    var b = baseData(code);
    if (key === "weeks") { var p = projGet(code) || {}; return b && b.weeks ? clone(b.weeks) : weeksOf(p); }
    if (b && b[key] !== undefined) return clone(b[key]);
    return clone(EMPTY[key] !== undefined ? EMPTY[key] : null);
  }
  function setData(key, val, code) {
    if (key === "dhsp") { var h = Object.assign({}, val); h.jasa = val.jasa || val.upah || []; delete h.upah; return setData("harga", h, code); }
    if (key === "ahsp") return setAhsp("PUPR", val, code);
    code = code || currentCode();
    if (!code) return false;   // tanpa proyek aktif: jangan antre op untuk "_none"
    var k = "da_pd:" + code + ":" + key, prev = load(k, undefined);
    var ok = save(k, val);
    if (ok) {
      delete memSeed[code + "|" + key];
      audit("Ubah data " + key, code);
      queueMutation("save_project_data", { project: code, key: key, data: val });
      emit("data", { key: key, code: code });
      // Sinkron 2 arah: ubah tanggal mulai / durasi di Jadwal & Kurva S → perbarui data proyek di Dashboard
      if (key === "weeks" && Array.isArray(val) && val.length && val[0] && /^\d{4}-\d{2}-\d{2}$/.test(val[0].start || "")) {
        var pl = projList(), pi = pl.findIndex(function (p) { return p.code === code; });
        if (pi >= 0 && (pl[pi].start !== val[0].start || +pl[pi].weeks !== val.length)) {
          pl[pi].start = val[0].start;
          pl[pi].weeks = val.length;
          save("da_projects", pl);
          queueMutation("save_project", { code: code, project: pl[pi] });
          emit("projects", pl);
        }
      }
      if (window.DAUndo) DAUndo.push({ label: "Ubah " + key.toUpperCase(),
        undo: function () {
          if (prev === undefined) { del(k); queueMutation("reset_project_data", { project: code, key: key }); }
          else { save(k, prev); queueMutation("save_project_data", { project: code, key: key, data: prev }); }
          emit("data", { key: key, code: code, undo: true });
        },
        redo: function () {
          save(k, val); queueMutation("save_project_data", { project: code, key: key, data: val });
          emit("data", { key: key, code: code });
        } });
    }
    return ok;
  }
  function resetData(key, code) {
    if (key === "dhsp") return resetData("harga", code);
    if (key === "ahsp") return resetData("ahsp:PUPR", code);
    code = code || currentCode();
    if (!code) return false;
    del("da_pd:" + code + ":" + key);
    audit(key === "rab" ? "Hapus RAB" : "Kembalikan data " + key + " ke Excel", code);
    queueMutation("reset_project_data", { project: code, key: key });
    emit("data", { key: key, code: code });
  }
  function isEdited(key, code) { if (key === "dhsp") key = "harga"; if (key === "ahsp") key = "ahsp:PUPR"; return load("da_pd:" + (code || currentCode() || "_none") + ":" + key, undefined) !== undefined; }
  function hasBase(code) { var p = projGet(code || currentCode() || "_none"); return !!(p && p.dataFile); }

  /* ---------------- dokumen / laporan ---------------- */
  var STATUS = {
    draf: ["neutral", "Draf"], diajukan: ["info", "Diajukan"], diperiksa: ["warn", "Diperiksa"],
    disetujui: ["ok", "Disetujui"], dibayar: ["ok", "Dibayar"], dikembalikan: ["bad", "Dikembalikan"], aktif: ["ok", "Aktif"], arsip: ["neutral", "Arsip"]
  };
  function docKey(scope, code) { return "da_docs:" + (scope === "global" ? "_global" : (code || currentCode() || "_none")); }
  function allDocs(scope, code) { return load(docKey(scope, code), []); }
  function writeDocs(scope, arr, code) { return save(docKey(scope, code), arr); }
  var GLOBAL_TYPES = { VND: 1, LEAD: 1, PNW: 1, KRY: 1, KAR: 1, ABK: 1, CUTI: 1, GAJI: 1, SRP: 1, LGP: 1, ASET: 1, KNP: 1, JU: 1, COA: 1, LKSET: 1 };
  function scopeOf(type) {
    var sc = (window.DAForms && DAForms.schema(type)) || {};
    if (sc.scope) return sc.scope === "global" ? "global" : "project";
    return GLOBAL_TYPES[type] ? "global" : "project";
  }
  function docList(q) {
    q = q || {};
    var arr = allDocs(q.scope || (q.type ? scopeOf(q.type) : "project"), q.project);
    return arr.filter(function (d) {
      if (q.type && (Array.isArray(q.type) ? q.type.indexOf(d.type) < 0 : d.type !== q.type)) return false;
      if (q.status && (Array.isArray(q.status) ? q.status.indexOf(d.status) < 0 : d.status !== q.status)) return false;
      if (q.where && !q.where(d)) return false;
      return true;
    }).sort(function (a, b) { return (b.updated || "").localeCompare(a.updated || ""); });
  }
  function docGet(id, scopeOrProject) {
    if (scopeOrProject && scopeOrProject !== "project" && scopeOrProject !== "global") {
      return allDocs("project", scopeOrProject).filter(function (d) { return d.id === id; })[0] || null;
    }
    var hit = allDocs(scopeOrProject || "project").filter(function (d) { return d.id === id; })[0];
    if (!hit && !scopeOrProject) hit = allDocs("global").filter(function (d) { return d.id === id; })[0];
    return hit || null;
  }
  function nextNo(type, pattern, scope, code) {
    var p = projGet(code || currentCode() || "_none") || {};
    var seqs = allDocs(scope, code).filter(function (d) { return d.type === type; }).map(function (d) { return d.seq || 0; });
    var seq = (seqs.length ? Math.max.apply(null, seqs) : 0) + 1;
    var w = calc.weekOf(todayIso());
    var no = (pattern || type + "-{S}-{nnn}")
      .replace("{S}", function () { return p.short || "X"; })
      .replace("{nnn}", function () { return String(seq).padStart(3, "0"); })
      .replace("{nn}", function () { return String(seq).padStart(2, "0"); })
      .replace("{YY}", function () { return todayIso().slice(2, 4); })
      .replace("{MM}", function () { return todayIso().slice(5, 7); })
      .replace("{ww}", function () { return String(Math.max(1, w)).padStart(2, "0"); });
    return { no: no, seq: seq };
  }
  function docCreate(type, init, opts) {
    opts = opts || {};
    var sc = (window.DAForms && DAForms.schema(type)) || {};
    var scope = scopeOf(type);
    var code = scope === "global" ? null : (opts.project && projGet(opts.project) ? opts.project : currentCode());
    if (scope !== "global" && !code) throw new Error("Belum ada proyek. Buat proyek di Daftar proyek.");
    var n = nextNo(type, opts.pattern || sc.no, scope, code);
    var s = session();
    var d = {
      id: uid(type.toLowerCase()), type: type, project: scope === "global" ? "_global" : code,
      no: n.no, seq: n.seq, rev: 0, title: (init && init.title) || "", status: sc.workflow === false ? "aktif" : "draf",
      author: s.username, authorName: s.name, created: nowIso(), updated: nowIso(), data: Object.assign({}, (init && init.data) || {}),
      history: [{ t: nowIso(), by: s.username, action: "Dibuat", note: opts.note || "" }], links: (init && init.links) || []
    };
    if (opts.persist !== false) docSave(d, true);
    return d;
  }
  function docSave(d, isNew, opts) {
    opts = opts || {};
    var scope = d.project === "_global" ? "global" : "project", code = scope === "project" ? d.project : null;
    var arr = allDocs(scope, code), i = arr.findIndex(function (x) { return x.id === d.id; });
    d.updated = nowIso();
    if (i < 0) arr.push(d); else arr[i] = d;
    var ok = writeDocs(scope, arr, code);
    if (ok) {
      if (isNew) audit("Buat " + d.type, d.no);
      if (!opts.noSync) queueMutation("save_doc", { doc: d, isNew: !!isNew });
      emit("docs", d);
    }
    return ok;
  }
  function docRemove(id, ropts) {
    var d = docGet(id); if (!d) return false;
    var scope = d.project === "_global" ? "global" : "project", code = scope === "project" ? d.project : null;
    var fids = collectFiles(d);
    writeDocs(scope, allDocs(scope, code).filter(function (x) { return x.id !== id; }), code);
    audit("Hapus " + d.type, d.no);
    queueMutation("delete_doc", { id: id, project: d.project });
    emit("docs", { id: id, removed: true });
    Promise.all(fids.map(function (fid) { return DAFiles.get(fid).catch(function () { return null; }); })).then(function (recs) {
      fids.forEach(function (fid) { DAFiles.remove(fid); });
      if (window.DAUndo && !(ropts && ropts.noUndo)) DAUndo.push({ label: "hapus " + d.no,
        undo: function () {
          Promise.all(recs.filter(Boolean).map(function (r) { return tx("readwrite", function (st) { return st.put(r); }); })).then(function () {
            writeDocs(scope, allDocs(scope, code).concat([d]), code);
            audit("Pulihkan " + d.type, d.no);
            queueMutation("save_doc", { doc: d, isNew: true });
            emit("docs", d); emit("data", { undo: true, doc: d });
            try { window.dispatchEvent(new HashChangeEvent("hashchange")); } catch (e) {}
          });
        },
        redo: function () { docRemove(id, { noUndo: true }); } });
    });
    return true;
  }
  function collectFiles(d) {
    var ids = [];
    (function walk(v) {
      if (!v) return;
      if (Array.isArray(v)) { v.forEach(walk); return; }
      if (typeof v === "object") { if (v.fileId) ids.push(v.fileId); Object.keys(v).forEach(function (k) { walk(v[k]); }); }
    })(d.data);
    return ids;
  }

  /* Hak alur persetujuan. sc.approve = { check: "Team Leader", approve: "Head" } (tingkat minimum) */
  function perms(d) {
    var s = session(), sc = (window.DAForms && DAForms.schema(d.type)) || {};
    var ap = Object.assign({ check: "Team Leader", approve: "Head" }, sc.approve || {});
    var mine = sameUser(d.author, s.username), ceo = atLeast("CEO");
    var authorTier = ((load("da_users", []) || []).filter(function (u) { return sameUser(u.username, d.author); })[0] || {}).tier || "Staff";
    var higher = rank(s.tier) < rank(authorTier) || ceo;
    var editable = ["draf", "dikembalikan", "aktif"].indexOf(d.status) >= 0;
    return {
      edit: editable && (mine || atLeast("Head") || (sc.sharedEdit && atLeast(sc.sharedEdit))),
      remove: ((d.status === "draf" || d.status === "aktif" || d.status === "dikembalikan") && (mine || ceo)) || (ceo && d.type === "RAB"),
      submit: (d.status === "draf" || d.status === "dikembalikan") && (mine || atLeast("Head")),
      check: d.status === "diajukan" && atLeast(ap.check) && (!mine || ceo) && higher,
      approve: (d.status === "diperiksa" || (d.status === "diajukan" && atLeast(ap.approve))) && atLeast(ap.approve) && (!mine || ceo) && (higher || ceo),
      ret: (d.status === "diajukan" || d.status === "diperiksa") && atLeast(ap.check) && (!mine || ceo),
      revise: d.status === "disetujui" && (mine || atLeast("Head"))
    };
  }
  var ACTIONS = {
    ajukan: { from: ["draf", "dikembalikan"], to: "diajukan", label: "Diajukan", perm: "submit" },
    periksa: { from: ["diajukan"], to: "diperiksa", label: "Diperiksa", perm: "check" },
    setujui: { from: ["diajukan", "diperiksa"], to: "disetujui", label: "Disetujui", perm: "approve" },
    kembalikan: { from: ["diajukan", "diperiksa"], to: "dikembalikan", label: "Dikembalikan", perm: "ret" },
    revisi: { from: ["disetujui"], to: "draf", label: "Revisi dibuka", perm: "revise" }
  };

  /* ---------------- notifikasi ---------------- */
  function notifAll() { return load("da_notif", []) || []; }
  function notifTarget(n) { return (n && (n.to || n.target_user)) || ""; }
  function notifAdd(list) {   // list: [{to, type, text, href, docId, docType, project}]
    if (!list || !list.length) return [];
    var s = session(), all = notifAll(), t = nowIso(), added = [];
    list.forEach(function (n) {
      var target = notifTarget(n);
      if (!target || sameUser(target, s.username)) return;
      var item = Object.assign({ id: uid("n"), from: s.username, fromName: s.name, time: t, read: false }, n, { to: target, target_user: target });
      all.unshift(item);
      added.push(item);
    });
    if (all.length > 300) all.length = 300;
    save("da_notif", all); emit("notif", added);
    return added;
  }
  var notif = {
    mine: function () { var u = session().username; return notifAll().filter(function (n) { return sameUser(notifTarget(n), u); }); },
    unread: function () { return notif.mine().filter(function (n) { return !n.read; }).length; },
    read: function (id) {
      var all = notifAll();
      all.forEach(function (n) { if (n.id === id) n.read = true; });
      save("da_notif", all);
      queueMutation("read_notif", { id: id });
      emit("notif");
    },
    readAll: function () {
      var u = session().username, all = notifAll();
      all.forEach(function (n) { if (sameUser(notifTarget(n), u)) n.read = true; });
      save("da_notif", all);
      queueMutation("read_all_notif", {});
      emit("notif");
    },
    add: function (n) { return notifAdd([].concat(n)); }
  };

  /* siapa yang berhak memeriksa/menyetujui dokumen d (untuk notifikasi) */
  function reviewers(d, stage) {
    var sc = (window.DAForms && DAForms.schema(d.type)) || {};
    var ap = Object.assign({ check: "Team Leader", approve: "Head" }, sc.approve || {});
    var minTier = stage === "check" ? ap.check : ap.approve;
    var authorTier = ((load("da_users", []) || []).filter(function (u) { return sameUser(u.username, d.author); })[0] || {}).tier || "Staff";
    var deck = document.body && document.body.getAttribute("data-deck");   // kode deck halaman ini, mis. "D4"
    return (load("da_users", []) || []).filter(function (u) {
      if ((u.status || (u.active ? "active" : "inactive")) !== "active" || sameUser(u.username, d.author)) return false;
      if (rank(u.tier) > rank(minTier)) return false;
      if (u.tier !== "CEO" && rank(u.tier) >= rank(authorTier)) return false;
      if (u.tier !== "CEO" && d.project !== "_global" && u.projects && u.projects.length && u.projects.indexOf(d.project) < 0) return false;
      if (u.tier !== "CEO" && deck && window.DAPortal && DAPortal.allowedDecks) { try { if (DAPortal.allowedDecks(u).indexOf(deck) < 0) return false; } catch (e) {} }
      return true;
    }).map(function (u) { return u.username; });
  }
  function docHref(d) {
    var page = PAGES[d.type];
    if (!page) {
      var m = location.pathname.match(/\/portal\/(.+)$/);
      page = m ? m[1].replace(/index\.html$/, "") : "";
    }
    return page + "#" + d.type + ":" + d.id;
  }
  function transitionNotify(d, action) {
    var label = (d.title ? d.title + " · " : "") + d.no, s = session(), baseInfo = { docId: d.id, docType: d.type, project: d.project, href: docHref(d), type: action };
    var out = [];
    if (action === "ajukan") {
      var chk = reviewers(d, "check"), apv = reviewers(d, "approve");
      var to = chk.length ? chk : apv;
      to.forEach(function (u) { out.push(Object.assign({ to: u, text: s.name + " meminta tanda tangan: " + label }, baseInfo)); });
    } else if (action === "periksa") {
      reviewers(d, "approve").forEach(function (u) { out.push(Object.assign({ to: u, text: s.name + " sudah memeriksa, menunggu persetujuan Anda: " + label }, baseInfo)); });
      out.push(Object.assign({ to: d.author, text: label + " sudah diperiksa oleh " + s.name }, baseInfo));
    } else if (action === "setujui") out.push(Object.assign({ to: d.author, text: label + " disetujui & ditandatangani " + s.name }, baseInfo));
    else if (action === "kembalikan") out.push(Object.assign({ to: d.author, text: label + " dikembalikan oleh " + s.name }, baseInfo));
    return notifAdd(out);
  }

  function transition(id, action, note, opts) {
    opts = opts || {};
    var d = docGet(id), A = ACTIONS[action];
    if (!d || !A) throw new Error("Aksi tidak dikenal.");
    if (!perms(d)[A.perm]) throw new Error("Anda tidak berwenang untuk aksi ini pada status " + d.status + ".");
    d.status = A.to;
    if (action === "revisi") d.rev = (d.rev || 0) + 1;
    if (action === "setujui") { d.approvedBy = session().username; d.approvedAt = nowIso(); }
    if (action === "periksa") { d.checkedBy = session().username; d.checkedAt = nowIso(); }
    if (action === "ajukan") { d.submittedAt = nowIso(); }
    var at = nowIso();
    if (action === "revisi") d.signs = [];
    if (opts.sign && window.DASign) {   // E-Sign: tanda tangan + tanggal & jam (detik)
      var su = session(), slot = action === "ajukan" ? 0 : action === "periksa" ? 1 : 2;
      d.signs = (d.signs || []).filter(function (x) { return x.slot !== slot; });
      d.signs.push({ slot: slot, user: su.username, name: su.name, tier: su.tier, at: at, ver: DASign.current(su.username) });
    }
    if (action === "ajukan") d.signs = (d.signs || []).filter(function (x) { return x.slot === 0 && opts.sign; });
    d.history.push({ t: at, by: session().username, action: A.label + (opts.sign ? " (E-Sign)" : ""), note: note || "" });
    docSave(d, false, { noSync: true });
    audit(A.label + " " + d.type, d.no + (note ? " — " + note : ""));
    var addedNotifs = [];
    try {
      addedNotifs = transitionNotify(d, action) || [];
      var me = session().username, all = notifAll(), ch = false;
      all.forEach(function (n) { if (sameUser(notifTarget(n), me) && n.docId === d.id && !n.read) { n.read = true; ch = true; } });
      if (ch) { save("da_notif", all); emit("notif"); }
    } catch (e) { console.error(e); }
    queueMutation("transition_doc", {
      id: d.id,
      project: d.project,
      transition: action,
      note: note || "",
      sign: !!opts.sign,
      doc: d,
      notifications: addedNotifs
    });
    emit("transition", { doc: d, action: action });
    return d;
  }
  function pending() {   // dokumen yang menunggu tindakan pengguna ini (semua jenis, proyek aktif + global)
    return docList({ status: ["diajukan", "diperiksa"] }).concat(docList({ scope: "global", status: ["diajukan", "diperiksa"] }))
      .filter(function (d) { var p = perms(d); return p.check || p.approve; });
  }

  /* ---------------- tanda tangan sync bridge ---------------- */
  function findSignEntry(all, username) {
    if (!all || !username) return null;
    if (all[username]) return { key: username, rec: all[username] };
    var low = normUserKey(username);
    var keys = Object.keys(all);
    for (var i = 0; i < keys.length; i++) {
      if (keys[i].toLowerCase() === low) return { key: keys[i], rec: all[keys[i]] };
    }
    return null;
  }
  var signStore = {
    getAll: function () { return load("da_sign", {}) || {}; },
    get: function (username) {
      var hit = findSignEntry(signStore.getAll(), username);
      return hit ? hit.rec : null;
    },
    save: function (username, record) {
      var all = signStore.getAll();
      var hit = findSignEntry(all, username);
      var key = hit ? hit.key : String(username || "");
      if (!key) throw new Error("Nama pengguna tanda tangan tidak valid.");
      all[key] = record;
      if (!save("da_sign", all)) throw new Error("Penyimpanan browser penuh; tanda tangan gagal disimpan.");
      queueMutation("save_sign", { username: key, sign: record });
      return record;
    }
  };

  /* ---------------- file & foto: validasi keamanan + server upload + IndexedDB ---------------- */
  var SAFE_EXTS = {
    jpg: 1, jpeg: 1, png: 1, webp: 1,
    pdf: 1, txt: 1, csv: 1,
    doc: 1, docx: 1, xls: 1, xlsx: 1
  };
  var SAFE_MIMES = {
    "image/jpeg": 1,
    "image/png": 1,
    "image/webp": 1,
    "application/pdf": 1,
    "text/plain": 1,
    "text/csv": 1,
    "application/csv": 1,
    "application/msword": 1,
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": 1,
    "application/vnd.ms-excel": 1,
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": 1
  };
  var BLOCKED_EXT_RE = /\.(svg|svgz|html?|xhtml|php\d*|phtml|phar|js|mjs|cjs|jsx|ts|xml|exe|bat|cmd|sh|cgi|pl|py|rb|asp|aspx|jsp|swf)$/i;
  var BLOCKED_MIME_RE = /(svg|html|javascript|ecmascript|php|application\/xml|text\/xml)/i;

  function validateUploadFile(file, fallbackName) {
    if (!file) return "Berkas kosong.";
    var name = String(file.name || fallbackName || "").trim();
    var type = String(file.type || "").trim().toLowerCase();
    if (BLOCKED_EXT_RE.test(name)) return "Format berkas " + name + " ditolak demi keamanan (SVG/HTML/skrip tidak diizinkan).";
    if (type && BLOCKED_MIME_RE.test(type)) return "Tipe MIME " + type + " ditolak demi keamanan (SVG/HTML/skrip tidak diizinkan).";
    var extMatch = /\.([a-z0-9]+)$/i.exec(name);
    var ext = extMatch ? extMatch[1].toLowerCase() : "";
    if (ext && !SAFE_EXTS[ext]) {
      return "Ekstensi ." + ext + " tidak diizinkan. Format yang didukung: JPG, PNG, WebP, PDF, TXT, CSV, DOC/DOCX, XLS/XLSX.";
    }
    if (type && type !== "application/octet-stream" && !SAFE_MIMES[type]) {
      return "Tipe file " + type + " tidak diizinkan. Gunakan JPG, PNG, WebP, PDF, TXT, CSV, atau dokumen Office.";
    }
    if (!ext && (!type || !SAFE_MIMES[type])) {
      return "Format file tidak dikenali atau tidak diizinkan.";
    }
    return null;
  }

  function uploadBinaryToServer(blob, meta) {
    if (!window.fetch) return Promise.reject(Object.assign(new Error("fetch tidak tersedia"), { network: true }));
    if (!session().username || !getCsrf()) return Promise.reject(Object.assign(new Error("Sesi server belum siap"), { network: true }));
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      return Promise.reject(Object.assign(new Error("Offline"), { network: true }));
    }
    var fd = new FormData();
    fd.append("csrf", getCsrf());
    fd.append("scope", "portal");
    fd.append("project", (meta && meta.project) || currentCode() || "");
    if (meta && meta.docType) { fd.append("doc_type", meta.docType); if (meta.docId) fd.append("doc_id", meta.docId); }   // lampiran dokumen global
    fd.append("file", blob, (meta && meta.name) || blob.name || "file");
    return fetch(apiUrl("upload.php"), {
      method: "POST",
      credentials: "same-origin",
      headers: { Accept: "application/json" },
      body: fd
    }).then(function (res) {
      var ct = res.headers.get("content-type") || "";
      if (res.status >= 502 && res.status <= 504) {
        throw Object.assign(new Error("Server unggah sibuk (" + res.status + ")"), { network: true, status: res.status });
      }
      if (ct.indexOf("application/json") < 0) {
        throw Object.assign(new Error("Respons server bukan JSON"), { network: true, status: res.status });
      }
      return res.json().then(function (data) {
        if (!res.ok || !data || !data.ok) {
          throw Object.assign(new Error((data && data.message) || ("Gagal unggah (HTTP " + res.status + ")")), { status: res.status, rejected: res.status >= 400 && res.status < 500 });
        }
        return data;
      });
    });
  }

  function resolveServerFileUrl(id, rawUrl) {
    if (rawUrl) {
      var u = String(rawUrl).trim();
      if (/^api\/upload\.php/i.test(u)) return base() + u;
      if (/^https?:\/\//i.test(u) || /^\/(?!\/)/.test(u)) return u;
    }
    return apiUrl("upload.php?id=" + encodeURIComponent(id));
  }

  var urlCache = {};
  var DAFiles = {
    /* simpan Blob/File → Promise<meta {fileId, url, name, type, size, w, h, origSize}> */
    put: function (blob, projectOrMeta) {
      var meta = typeof projectOrMeta === "string" ? { project: projectOrMeta } : (projectOrMeta || {});
      var errMsg = validateUploadFile(blob, meta.name);
      if (errMsg) return Promise.reject(new Error(errMsg));
      var max = meta.maxBytes || 25 * 1024 * 1024;
      if (blob.size > max) return Promise.reject(new Error((meta.name || blob.name || "File") + " terlalu besar (" + fmtBytes(blob.size) + "; maks " + fmtBytes(max) + ")."));

      var localId = uid("f");
      var m = Object.assign({
        fileId: localId,
        url: "",
        name: blob.name || "file",
        type: blob.type || "application/octet-stream",
        size: blob.size,
        at: nowIso(),
        by: session().username,
        project: currentCode()
      }, meta);
      delete m.maxBytes;

      return uploadBinaryToServer(blob, m).then(function (res) {
        var srvId = res.fileId || localId;
        var srvUrl = res.url || ("api/upload.php?id=" + encodeURIComponent(srvId));
        var syncedMeta = Object.assign({}, m, {
          fileId: srvId,
          url: srvUrl,
          name: res.name || m.name,
          type: res.type || m.type,
          size: res.size != null ? res.size : m.size,
          w: res.w != null ? res.w : m.w,
          h: res.h != null ? res.h : m.h,
          origSize: res.origSize != null ? res.origSize : m.origSize,
          pendingUpload: false,
          synced: true
        });
        return tx("readwrite", function (st) {
          return st.put({ id: srvId, blob: blob, meta: syncedMeta });
        }).catch(function () {}).then(function () { return syncedMeta; });
      }).catch(function (err) {
        if (err && err.rejected) return Promise.reject(err);
        // Offline / server tidak terjangkau → simpan Blob di IndexedDB + tandai pendingUpload
        var offMeta = Object.assign({}, m, { pendingUpload: true, synced: false });
        return tx("readwrite", function (st) {
          return st.put({ id: localId, blob: blob, meta: offMeta });
        }).then(function () {
          refreshPendingCount();
          return offMeta;
        });
      });
    },
    get: function (id) {
      if (!id) return Promise.resolve(null);
      return tx("readonly", function (st) { return st.get(id); }).then(function (rec) {
        if (rec && rec.aliasOf && !rec.blob) {
          return tx("readonly", function (st) { return st.get(rec.aliasOf); }).then(function (target) { return target || rec; });
        }
        return rec || null;
      }).catch(function () { return null; });
    },
    url: function (id) {
      if (!id) return Promise.resolve(null);
      if (urlCache[id]) return Promise.resolve(urlCache[id]);
      return DAFiles.get(id).then(function (rec) {
        if (rec && rec.blob) {
          urlCache[id] = URL.createObjectURL(rec.blob);
          return urlCache[id];
        }
        if (rec && rec.meta && rec.meta.url) {
          return resolveServerFileUrl(rec.meta.fileId || id, rec.meta.url);
        }
        if (session().username) return resolveServerFileUrl(id);
        return null;
      });
    },
    dataUrl: function (id) {
      return DAFiles.get(id).then(function (rec) {
        if (!rec || !rec.blob) return null;
        return new Promise(function (res) { var fr = new FileReader(); fr.onload = function () { res(fr.result); }; fr.readAsDataURL(rec.blob); });
      });
    },
    download: function (id, name) {
      return DAFiles.get(id).then(function (rec) {
        if (rec && rec.blob) {
          var a = document.createElement("a"); a.href = URL.createObjectURL(rec.blob); a.download = name || (rec.meta && rec.meta.name) || id;
          document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
          return;
        }
        if (session().username && window.fetch) {
          var u = resolveServerFileUrl(id, rec && rec.meta && rec.meta.url);
          return fetch(u, { credentials: "same-origin" }).then(function (res) {
            if (!res.ok) throw new Error("File tidak ditemukan di server (" + res.status + ").");
            return res.blob();
          }).then(function (blob) {
            var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name || (rec && rec.meta && rec.meta.name) || id;
            document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
          });
        }
        throw new Error("File tidak ditemukan di browser ini.");
      });
    },
    remove: function (id) { delete urlCache[id]; return tx("readwrite", function (st) { return st.delete(id); }).catch(function () {}); },
    /* unggah dari <input type=file>: validasi whitelist MIME/ekstensi, kompres foto otomatis */
    upload: function (file, opts) {
      opts = opts || {};
      var errMsg = validateUploadFile(file);
      if (errMsg) return Promise.reject(new Error(errMsg));
      if (/^image\/(jpeg|png|webp)$/i.test(file.type) && opts.compress !== false) {
        var prep = opts.watermark ? DAImage.resolveWatermark(opts) : Promise.resolve(null);
        return prep.then(function (wm) {
          var cOpts = wm ? Object.assign({}, opts, { watermark: wm }) : opts;
          return DAImage.compress(file, cOpts);
        }).then(function (r) {
          return DAFiles.put(r.blob, {
            name: r.name, type: r.blob.type, size: r.blob.size, w: r.width, h: r.height,
            origSize: file.size, origName: file.name, compressed: r.compressed,
            project: opts.project || currentCode(), docType: opts.docType, docId: opts.docId
          });
        });
      }
      var max = opts.maxBytes || 25 * 1024 * 1024;
      if (file.size > max) return Promise.reject(new Error(file.name + " terlalu besar (" + fmtBytes(file.size) + "; maks " + fmtBytes(max) + ")."));
      return DAFiles.put(file, { name: file.name, type: file.type, size: file.size, project: opts.project || currentCode(), docType: opts.docType, docId: opts.docId });
    },
    validate: validateUploadFile
  };
  function fmtBytes(n) { return n < 1024 ? n + " B" : n < 1048576 ? (n / 1024).toFixed(0) + " KB" : (n / 1048576).toFixed(1) + " MB"; }

  /* ---------------- kompres foto & auto-watermark lapangan (tanggal, jam, GPS) ---------------- */
  var webpOk = null;
  function supportsWebp() {
    if (webpOk !== null) return webpOk;
    try { var c = document.createElement("canvas"); c.width = c.height = 1; webpOk = c.toDataURL("image/webp").indexOf("data:image/webp") === 0; } catch (e) { webpOk = false; }
    return webpOk;
  }
  var gpsCache = { at: 0, text: "" };
  function getGpsText() {
    if (gpsCache.text && (Date.now() - gpsCache.at) < 600000) return Promise.resolve(gpsCache.text);
    if (!navigator.geolocation || !navigator.geolocation.getCurrentPosition) return Promise.resolve("");
    return new Promise(function (resolve) {
      var settled = false;
      var finish = function (val) { if (settled) return; settled = true; resolve(val || ""); };
      var t = setTimeout(function () { finish(""); }, 2400);
      try {
        navigator.geolocation.getCurrentPosition(function (pos) {
          clearTimeout(t);
          if (pos && pos.coords && isFinite(pos.coords.latitude) && isFinite(pos.coords.longitude)) {
            gpsCache = { at: Date.now(), text: pos.coords.latitude.toFixed(5) + ", " + pos.coords.longitude.toFixed(5) };
            finish(gpsCache.text);
          } else finish("");
        }, function () { clearTimeout(t); finish(""); }, { enableHighAccuracy: false, maximumAge: 300000, timeout: 2200 });
      } catch (e) { clearTimeout(t); finish(""); }
    });
  }
  function fmtStampNow() {
    var d = new Date(), p2 = function (n) { return (n < 10 ? "0" : "") + n; };
    var bln = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
    return p2(d.getDate()) + " " + bln[d.getMonth()] + " " + d.getFullYear() + " · " + p2(d.getHours()) + ":" + p2(d.getMinutes());
  }
  function drawWatermark(g, cw, ch, wm) {
    if (!wm || (!wm.line1 && !wm.line2)) return;
    var fs = Math.max(12, Math.min(24, Math.round(cw * 0.017)));
    var padX = Math.round(fs * 0.9), padY = Math.round(fs * 0.55);
    var lines = [wm.line1, wm.line2].filter(Boolean);
    var lineH = Math.round(fs * 1.38);
    var barH = padY * 2 + lineH * lines.length;
    var y0 = Math.max(0, ch - barH);
    g.save();
    g.fillStyle = "rgba(14, 14, 14, 0.74)";
    g.fillRect(0, y0, cw, barH);
    g.fillStyle = "rgba(255, 255, 255, 0.24)";
    g.fillRect(0, y0, cw, 1);
    g.textBaseline = "top";
    lines.forEach(function (txt, idx) {
      g.font = (idx === 0 ? "600 " : "400 ") + (idx === 0 ? fs : Math.max(11, Math.round(fs * 0.92))) + "px ui-monospace, SFMono-Regular, Menlo, Consolas, sans-serif";
      g.fillStyle = idx === 0 ? "#ffffff" : "rgba(255, 255, 255, 0.86)";
      g.fillText(String(txt), padX, y0 + padY + idx * lineH, Math.max(40, cw - padX * 2));
    });
    g.restore();
  }
  var DAImage = {
    PRESETS: {
      laporan: { maxSide: 1920, quality: 0.82, target: 450 * 1024 },
      portofolio: { maxSide: 1600, quality: 0.82, target: 350 * 1024 },
      sampul: { maxSide: 2000, quality: 0.8, target: 500 * 1024 },
      logo: { maxSide: 512, quality: 0.9, target: 150 * 1024, keepAlpha: true },
      thumb: { maxSide: 480, quality: 0.75, target: 60 * 1024 }
    },
    getGps: getGpsText,
    resolveWatermark: function (opts) {
      opts = opts || {};
      var wmIn = typeof opts.watermark === "object" ? opts.watermark : {};
      var p = projGet(opts.project || currentCode()) || {};
      var tag = [p.code || opts.project || "", p.name || "", wmIn.docNo || wmIn.docType || opts.docType || ""].filter(Boolean).join(" · ");
      return getGpsText().then(function (gps) {
        var line1 = wmIn.line1 || ("do/ing · " + (tag || "Dokumentasi Lapangan"));
        var locPart = gps ? ("GPS " + gps) : (p.location ? p.location : "");
        var line2 = wmIn.line2 || (fmtStampNow() + (locPart ? " · " + locPart : ""));
        return { line1: line1, line2: line2 };
      });
    },
    compress: function (file, opts) {
      if (file && ((file.type && BLOCKED_MIME_RE.test(file.type)) || BLOCKED_EXT_RE.test(file.name || ""))) {
        return Promise.reject(new Error("Format SVG/HTML tidak diizinkan. Gunakan JPG, PNG, atau WebP."));
      }
      opts = Object.assign({}, DAImage.PRESETS.laporan, opts && opts.preset ? DAImage.PRESETS[opts.preset] : {}, opts || {});
      var hasWm = !!(opts.watermark && (opts.watermark.line1 || opts.watermark.line2));
      return new Promise(function (res, rej) {
        var url = URL.createObjectURL(file), img = new Image();
        img.onload = function () {
          var w = img.naturalWidth, h = img.naturalHeight, sc = Math.min(1, opts.maxSide / Math.max(w, h));
          var cw = Math.max(1, Math.round(w * sc)), ch = Math.max(1, Math.round(h * sc));
          var c = document.createElement("canvas"); c.width = cw; c.height = ch;
          var g = c.getContext("2d");
          var alpha = opts.keepAlpha && /png|webp/i.test(file.type);
          if (!alpha) { g.fillStyle = "#fff"; g.fillRect(0, 0, cw, ch); }
          g.imageSmoothingQuality = "high"; g.drawImage(img, 0, 0, cw, ch);
          if (hasWm) drawWatermark(g, cw, ch, opts.watermark);
          URL.revokeObjectURL(url);
          var type = supportsWebp() ? "image/webp" : (alpha ? "image/png" : "image/jpeg");
          var q = opts.quality;
          (function attempt() {
            c.toBlob(function (blob) {
              if (!blob) { rej(new Error("Gagal mengompres " + file.name)); return; }
              if (blob.size > opts.target && q > 0.5 && type !== "image/png") { q = Math.round((q - 0.08) * 100) / 100; attempt(); return; }
              // Jika PNG atau masih melewati batas ukuran target (mis. <= 150KB untuk logo), perkecil dimensi bertahap
              if (blob.size > opts.target && Math.max(cw, ch) > 128) {
                cw = Math.max(64, Math.round(cw * 0.75));
                ch = Math.max(64, Math.round(ch * 0.75));
                var c2 = document.createElement("canvas"); c2.width = cw; c2.height = ch;
                var g2 = c2.getContext("2d");
                if (!alpha) { g2.fillStyle = "#fff"; g2.fillRect(0, 0, cw, ch); }
                g2.imageSmoothingQuality = "high"; g2.drawImage(c, 0, 0, cw, ch);
                c = c2;
                attempt();
                return;
              }
              var keepOrig = !hasWm && blob.size >= file.size && sc === 1 && /jpeg|webp/i.test(file.type) && blob.size <= opts.target;
              var out = keepOrig ? file : blob;
              var ext = (out.type.split("/")[1] || "jpg").replace("jpeg", "jpg");
              res({ blob: out, width: cw, height: ch, quality: q, compressed: !keepOrig,
                name: (file.name || "foto").replace(/\.[^.]+$/, "") + "." + ext });
            }, type, q);
          })();
        };
        img.onerror = function () { URL.revokeObjectURL(url); rej(new Error(file.name + ": format gambar tidak didukung browser ini (coba JPG/PNG/WebP).")); };
        img.src = url;
      });
    },
    /* versi dataURL (untuk data yang harus ikut diekspor, mis. portofolio & logo) */
    compressToDataUrl: function (file, opts) {
      return DAImage.compress(file, opts).then(function (r) {
        return new Promise(function (res) { var fr = new FileReader(); fr.onload = function () { res({ dataUrl: fr.result, name: r.name, width: r.width, height: r.height, size: r.blob.size, origSize: file.size }); }; fr.readAsDataURL(r.blob); });
      });
    },
    fmtBytes: fmtBytes
  };

  /* ---------------- logo / identitas (bisa diganti di D11) ---------------- */
  function isSafeCustomLogo(u) {
    if (!u || typeof u !== "string") return false;
    u = u.trim();
    if (/^\s*(javascript|vbscript|data:text|data:image\/svg)/i.test(u)) return false;
    if (/\.svg(\?|#|$)/i.test(u)) return false;
    if (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i.test(u)) return true;
    if (/^https?:\/\/[^\s"'<>]+$/i.test(u)) return true;
    return false;
  }
  var DABrand = {
    get: function () { return load("da_brand", {}) || {}; },
    logo: function () {
      var b = DABrand.get();
      return isSafeCustomLogo(b.logo) ? b.logo : (base() + "assets/logo.svg");
    },
    name: function () { return DABrand.get().name || "do/ing architecture"; },
    set: function (patch) {
      if (!atLeast("Head")) throw new Error("Hanya CEO dan Head yang bisa mengganti logo.");
      if (patch && patch.logo && !isSafeCustomLogo(patch.logo)) throw new Error("Format logo tidak diizinkan.");
      var b = Object.assign(DABrand.get(), patch, { updatedBy: session().username, updatedAt: nowIso() });
      if (!save("da_brand", b)) throw new Error("Penyimpanan browser penuh — pakai logo yang lebih kecil.");
      audit("Ganti identitas/logo", patch.logo ? "logo baru" : JSON.stringify(patch).slice(0, 60));
      queueMutation("save_brand", { brand: b });
      emit("brand", b);
      return b;
    },
    reset: function () {
      del("da_brand");
      audit("Logo dikembalikan ke bawaan", "");
      queueMutation("save_brand", { brand: {}, reset: true });
      emit("brand", {});
    },
    setLogoFile: function (file) {
      if (!file) return Promise.reject(new Error("Berkas logo kosong."));
      if (/svg|html|javascript|php|xml/i.test(file.type || "") || /\.(svg|svgz|html?|xhtml|php|js)$/i.test(file.name || "")) {
        return Promise.reject(new Error("Format SVG/HTML tidak diizinkan untuk logo. Gunakan PNG, JPG, atau WebP."));
      }
      if (!/^image\/(png|jpeg|webp)$/i.test(file.type || "") && !/\.(png|jpe?g|webp)$/i.test(file.name || "")) {
        return Promise.reject(new Error("Format logo harus PNG, JPG, atau WebP."));
      }
      return DAImage.compressToDataUrl(file, { preset: "logo", maxSide: 512, target: 150 * 1024, keepAlpha: true }).then(function (r) {
        if (!/^data:image\/(png|jpeg|webp);base64,/i.test(r.dataUrl || "") || r.size > 150 * 1024) {
          throw new Error("Ukuran logo melebihi 150 KB setelah dikompres. Pilih gambar yang lebih ringkas.");
        }
        return DABrand.set({ logo: r.dataUrl, logoName: r.name || file.name });
      });
    }
  };

  /* ---------------- rumus bersama (keterhubungan antar-format) ---------------- */
  var ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV", "XV"];
  var APPROVED_REAL_STATUS = { disetujui: 1, terbayar: 1, lunas: 1, approved: 1, verified: 1 };
  function isApprovedRealStatus(st) {
    return !!APPROVED_REAL_STATUS[String(st || "").trim().toLowerCase()];
  }
  var calc = {
    ROMAN: ROMAN,
    /* item RAB datar: [{wbs, name, unit, vol, hs, jml, bobot, plan[], ahsp, sec, sub, group, ref}] — bobot dihitung ulang dari jml/total */
    rabItems: function (rab) {
      rab = rab || data("rab"); var out = [];
      (rab || []).forEach(function (sec) {
        (sec.subs || []).forEach(function (sub) {
          (sub.items || []).forEach(function (it) { out.push(Object.assign({}, it, { sec: sec.no, secName: sec.name, sub: sub.no, subName: sub.name, ref: it })); });
        });
      });
      var tot = out.reduce(function (a, b) { return a + (+b.jml || 0); }, 0);
      out.forEach(function (it) { it.bobotCalc = tot > 0 ? (+it.jml || 0) / tot * 100 : 0; });
      return out;
    },
    rabTotal: function (rab) { return calc.rabItems(rab).reduce(function (a, b) { return a + (+b.jml || 0); }, 0); },
    /* hitung ulang jumlah & total seksi setelah RAB disunting (mutasi in place, kembalikan rab) */
    recalcRab: function (rab) {
      (rab || []).forEach(function (sec) {
        var st = 0;
        (sec.subs || []).forEach(function (sub) {
          var ss = 0;
          (sub.items || []).forEach(function (it) {
            it.hsRAP = (+it.hsMaterial || 0) + (+it.hsJasa || 0) || +it.hsRAP || 0;
            it.jmlRAP = round2((+it.vol || 0) * (+it.hsRAP || 0));
            it.jml = round2((+it.vol || 0) * (+it.hs || 0)); it.margin = round2(it.jml - it.jmlRAP); ss += it.jml;
          });
          sub.total = round2(ss); st += ss;
        });
        sec.total = round2(st);
      });
      var items = calc.rabItems(rab);
      items.forEach(function (it) { it.ref.bobot = round4(it.bobotCalc); });
      return rab;
    },
    /* pemeriksa konsistensi RAB/RAP: HS RAPL harus = HS material + HS jasa (bila keduanya diisi) */
    rabCheck: function (rab) {
      return calc.rabItems(rab).filter(function (i) {
        var mj = (+i.hsMaterial || 0) + (+i.hsJasa || 0);
        return mj > 0 && Math.abs(mj - (+i.hsRAP || 0)) > 0.5;
      }).map(function (i) { return { wbs: i.wbs, name: i.name, hsMaterial: +i.hsMaterial || 0, hsJasa: +i.hsJasa || 0, hsRAP: +i.hsRAP || 0, selisih: round2(((+i.hsMaterial || 0) + (+i.hsJasa || 0) - (+i.hsRAP || 0)) * (+i.vol || 0)) }; });
    },
    findItem: function (wbs, rab) { return calc.rabItems(rab).filter(function (i) { return i.wbs === wbs; })[0] || null; },
    /* harga satuan analisa AHSP dari komponen (opsional pakai harga DHSP terbaru) */
    ahspPrice: function (a, dhsp) {
      if (!a) return 0;
      dhsp = dhsp || null;
      var sub = 0;
      (a.groups || []).forEach(function (g) { (g.rows || []).forEach(function (r) {
        var hit = dhsp ? calc.dhspFind(r.code, r.name, calc.dhspGroup(g.name), dhsp) : null;
        sub += (+r.koef || 0) * (hit ? +hit.price || 0 : (+r.price || 0));
      }); });
      var oh = sub * (+a.ohPct || 0) / 100;
      return { subtotal: round2(sub), ohAmount: round2(oh), total: round2(sub + oh) };
    },
    dhspGroup: function (groupName) { var n = String(groupName || "").toUpperCase(); return /TENAGA|UPAH/.test(n) ? "upah" : /ALAT|SEWA/.test(n) ? "sewa" : "bahan"; },
    dhspFind: function (code, name, group, dhsp) {
      dhsp = dhsp || data("dhsp"); if (!code) return null;
      var rows = ((dhsp && dhsp[group]) || []).filter(function (r) { return r.code === code; });
      if (rows.length > 1 && name) { var nm = String(name).trim().toLowerCase(); rows = rows.filter(function (r) { return String(r.name).trim().toLowerCase() === nm; }).concat(rows); }
      return rows[0] || null;
    },
    weekOf: function (dateIso, code) {   // 0 = sebelum mulai (MC0 / W0); 1 = 7 hari pertama sejak tanggal mulai jadwal
      var st0 = startOf(code); if (!st0 || !dateIso) return 0;
      var d = (new Date(dateIso + "T00:00:00") - new Date(st0 + "T00:00:00")) / 864e5;
      return d < 0 ? 0 : Math.floor(d / 7) + 1;
    },
    dayOf: function (dateIso, code) {
      var st0 = startOf(code); if (!st0 || !dateIso) return 0;
      return Math.floor((new Date(dateIso + "T00:00:00") - new Date(st0 + "T00:00:00")) / 864e5) + 1;
    },
    /* Kurva S rencana dari rencana mingguan item RAB; menangani bobot CCO Kerja Kurang (-) dengan bersih */
    kurvaS: function (rab, nWeeks) {
      var items = calc.rabItems(rab), n = nWeeks || data("weeks").length || 14, plan = [];
      for (var i = 0; i < n; i++) plan.push(0);
      items.forEach(function (it) {
        var p = it.plan || [], s = p.reduce(function (a, b) { return a + (+b || 0); }, 0);
        if (s) {
          var k = it.bobotCalc / s;   // skala supaya Σ plan item = bobot item terkini (mempertahankan tanda bobotCalc)
          p.forEach(function (v, w) { if (w < n) plan[w] += (+v || 0) * k; });
        } else if (p.some(function (v) { return (+v || 0) !== 0; })) {
          // Penyesuaian +/- yang jumlahnya 0: pertahankan nilai mingguan apa adanya tanpa dibagi 0
          p.forEach(function (v, w) { if (w < n) plan[w] += (+v || 0); });
        }
      });
      var totalPlan = plan.reduce(function (a, b) { return a + b; }, 0);
      if (totalPlan > 100) {
        var norm = 100 / totalPlan;
        plan = plan.map(function (v) { return v * norm; });
      }
      var cum = 0;
      return plan.map(function (v, i) {
        cum += v;
        return { w: i + 1, plan: round4(v), cum: round4(cum) };
      });
    },
    planCumAt: function (dateIso, ks) {
      ks = ks || calc.kurvaS(); var day = calc.dayOf(dateIso); if (day <= 0) return 0;
      var w = Math.ceil(day / 7), within = day - (w - 1) * 7;
      var prev = w > 1 && ks[w - 2] ? ks[w - 2].cum : 0, cur = ks[w - 1] ? ks[w - 1].cum : 100;
      return round4(prev + (cur - prev) * within / 7);
    },
    /* Realisasi terverifikasi: HANYA status disetujui / terbayar / lunas (TIDAK PERNAH diajukan).
       Menggabungkan OPN (Opname) disetujui terbaru sebagai baseline + LH/PRO disetujui setelah tanggal opname + biaya BYR disetujui/lunas. */
    realisasi: function (opts) {
      opts = opts || {};
      var allowedSet = {};
      if (Array.isArray(opts.statuses) && opts.statuses.length) {
        opts.statuses.forEach(function (st) {
          if (isApprovedRealStatus(st)) allowedSet[String(st).trim().toLowerCase()] = 1;
        });
      }
      if (!Object.keys(allowedSet).length) allowedSet = APPROVED_REAL_STATUS;
      var okStatus = function (d) { return d && !!allowedSet[String(d.status || "").trim().toLowerCase()]; };
      var upTo = opts.upTo || "";

      var opnList = docList({ type: "OPN", project: opts.project }).filter(function (d) {
        if (!okStatus(d)) return false;
        var dt = (d.data && d.data.date) || "";
        return !upTo || dt <= upTo;
      }).sort(function (a, b) {
        var da = (a.data && a.data.date) || "", db2 = (b.data && b.data.date) || "";
        return db2.localeCompare(da) || (b.updated || "").localeCompare(a.updated || "");
      });
      var lastOpn = opnList[0] || null;
      var opnDate = lastOpn && lastOpn.data ? (lastOpn.data.date || "") : "";

      var vol = {};
      if (lastOpn && lastOpn.data && Array.isArray(lastOpn.data.rows)) {
        lastOpn.data.rows.forEach(function (r) {
          if (!r || !r.wbs) return;
          var vKum = r.volKum != null ? (+r.volKum || 0) : ((+r.volLalu || 0) + (+r.volIni || 0));
          vol[r.wbs] = (vol[r.wbs] || 0) + vKum;
        });
      }

      var lh = docList({ type: "LH", project: opts.project }).filter(function (d) {
        if (!okStatus(d)) return false;
        var dt = (d.data && d.data.date) || "";
        if (upTo && dt > upTo) return false;
        if (opnDate && dt <= opnDate) return false;
        return true;
      });
      lh.forEach(function (d) {
        ((d.data && d.data.pekerjaan) || []).forEach(function (r) {
          if (r && r.wbs) vol[r.wbs] = (vol[r.wbs] || 0) + (+r.vol || 0);
        });
      });

      var pro = docList({ type: "PRO", project: opts.project }).filter(function (d) {
        if (!okStatus(d)) return false;
        var dt = (d.data && d.data.date) || "";
        if (upTo && dt > upTo) return false;
        if (opnDate && dt <= opnDate) return false;
        return true;
      });
      pro.forEach(function (d) {
        var rows = (d.data && (d.data.pekerjaan || d.data.rows)) || [];
        rows.forEach(function (r) {
          if (r && r.wbs) vol[r.wbs] = (vol[r.wbs] || 0) + (+r.vol || +r.volIni || 0);
        });
      });

      var byr = docList({ type: "BYR", project: opts.project }).filter(function (d) {
        if (!okStatus(d)) return false;
        var dt = (d.data && d.data.date) || "";
        return !upTo || dt <= upTo;
      });
      var byt = docList({ type: "BYT", project: opts.project }).filter(function (d) {
        if (!okStatus(d)) return false;
        var dt = (d.data && d.data.date) || "";
        return !upTo || dt <= upTo;
      });
      var kas = docList({ type: "KAS", project: opts.project }).filter(function (d) {
        if (!okStatus(d)) return false;
        var dt = (d.data && (d.data.sampai || d.data.dari || d.data.date)) || "";
        return !upTo || dt <= upTo;
      });
      var mdr = docList({ type: "MDR", project: opts.project }).filter(function (d) {
        if (!okStatus(d)) return false;
        var dt = (d.data && d.data.date) || "";
        return !upTo || dt <= upTo;
      });
      var lbr = docList({ type: "LBR", project: opts.project }).filter(function (d) {
        if (!okStatus(d)) return false;
        var dt = (d.data && d.data.date) || "";
        return !upTo || dt <= upTo;
      });
      var costSum = byr.reduce(function (a, d) { return a + (+(d.data && d.data.nilai) || 0); }, 0) +
        byt.reduce(function (a, d) { return a + (+(d.data && (d.data.bruto || d.data.nilai)) || 0); }, 0) +
        kas.reduce(function (a, d) { return a + (+(d.data && d.data.keluar) || 0); }, 0) +
        mdr.reduce(function (a, d) { return a + (+(d.data && d.data.bruto) || 0); }, 0) +
        lbr.reduce(function (a, d) { return a + (+(d.data && d.data.total) || 0); }, 0);

      var items = calc.rabItems(opts.rab), byWbs = {}, total = 0;
      items.forEach(function (it) {
        var v = vol[it.wbs] || 0; if (!v) return;
        var denom = Math.abs(+it.vol || 0);
        var pct = denom ? Math.min(1, Math.max(0, v / denom)) : 0, b = pct * it.bobotCalc;
        byWbs[it.wbs] = { vol: round4(v), pct: round4(pct * 100), bobot: round4(b) };
        total += b;
      });
      if (!items.length && lastOpn && lastOpn.data && lastOpn.data.progress != null) {
        total = +lastOpn.data.progress || 0;
      }
      return {
        total: round4(total),
        byWbs: byWbs,
        reports: lh.length + (lastOpn ? 1 : 0) + pro.length,
        cost: Math.round(costSum),
        opnProgress: lastOpn && lastOpn.data ? round4(+lastOpn.data.progress || total) : 0,
        opnNilai: lastOpn && lastOpn.data ? Math.round(+lastOpn.data.nilaiKum || 0) : 0,
        byrCount: byr.length + byt.length
      };
    },
    /* termin dari dokumen Kontrak (KTR) disetujui/terakhir: [{no, label, pct, value, syarat, progress}] */
    termin: function () {
      var k = docList({ type: "KTR", status: ["disetujui"] })[0] || docList({ type: "KTR" })[0];
      var nilai = k ? +k.data.nilai || 0 : (projGet(currentCode()) || {}).value || 0;
      return ((k && k.data.termin) || []).map(function (t, i) {
        return { no: i + 1, label: t.label, pct: +t.pct || 0, value: Math.round(nilai * (+t.pct || 0) / 100), syarat: t.syarat, progress: +t.progress || 0, kontrak: k && k.no };
      });
    },
    sum: function (arr, key) { return (arr || []).reduce(function (a, r) { return a + (+(key ? r[key] : r) || 0); }, 0); }
  };
  function round2(x) { return Math.round((+x || 0) * 100) / 100; }
  function round4(x) { return Math.round((+x || 0) * 10000) / 10000; }

  /* ---------------- format angka/tanggal Indonesia ---------------- */
  var BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
  function escHtml(str) {
    return String(str == null ? "" : str).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function parseIsoDate(isoStr) {
    if (isoStr == null || isoStr === "") return null;
    var s = String(isoStr).trim();
    var m = /^(\d{4})-(\d{2})-(\d{2})(?:$|T|\s)/.exec(s);
    if (!m) return null;
    var mo = parseInt(m[2], 10), d = parseInt(m[3], 10);
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    return { y: m[1], mo: mo, moStr: m[2], d: d, dStr: m[3] };
  }
  var fmt = {
    num: function (x, d) {
      if (x === "" || x == null || isNaN(+x)) return "";
      d = d == null ? 0 : d;
      var s = (+x).toFixed(d).split("."), i = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, ".");
      return (i.replace("-", "−")) + (s[1] ? "," + s[1] : "");
    },
    rp: function (x) { return x === "" || x == null || isNaN(+x) ? "" : "Rp " + fmt.num(Math.round(+x)); },
    pct: function (x, d) { return x === "" || x == null || isNaN(+x) ? "" : fmt.num(x, d == null ? 2 : d) + "%"; },
    date: function (isoStr) {
      if (!isoStr) return "";
      var p = parseIsoDate(isoStr);
      if (!p) return escHtml(String(isoStr));
      return p.d + " " + BULAN[p.mo - 1] + " " + p.y;
    },
    dateShort: function (isoStr) {
      if (!isoStr) return "";
      var p = parseIsoDate(isoStr);
      if (!p) return escHtml(String(isoStr));
      return p.dStr + "/" + p.moStr + "/" + p.y.slice(2);
    },
    time: function (isoStr) {
      if (!isoStr) return "";
      var d = new Date(isoStr);
      if (isNaN(d.getTime())) return escHtml(String(isoStr));
      return fmt.dateShort(iso(d)) + " " + String(d.getHours()).padStart(2, "0") + "." + String(d.getMinutes()).padStart(2, "0");
    },
    bytes: fmtBytes,
    terbilang: function (n) {
      n = Math.floor(Math.abs(+n || 0));
      var s = ["", "satu", "dua", "tiga", "empat", "lima", "enam", "tujuh", "delapan", "sembilan", "sepuluh", "sebelas"];
      function t(x) {
        if (x < 12) return s[x]; if (x < 20) return t(x - 10) + " belas"; if (x < 100) return t(Math.floor(x / 10)) + " puluh " + t(x % 10);
        if (x < 200) return "seratus " + t(x - 100); if (x < 1000) return t(Math.floor(x / 100)) + " ratus " + t(x % 100);
        if (x < 2000) return "seribu " + t(x - 1000); if (x < 1e6) return t(Math.floor(x / 1000)) + " ribu " + t(x % 1000);
        if (x < 1e9) return t(Math.floor(x / 1e6)) + " juta " + t(x % 1e6); if (x < 1e12) return t(Math.floor(x / 1e9)) + " miliar " + t(x % 1e9);
        return t(Math.floor(x / 1e12)) + " triliun " + t(x % 1e12);
      }
      var r = t(n).replace(/\s+/g, " ").trim(); return (r || "nol") + " rupiah";
    },
    esc: escHtml
  };

  /* ---------------- pembersihan cache lokal sensitif saat keluar ---------------- */
  function clearLocalCache(opts) {
    opts = opts || {};
    try {
      storageKeys(localStorage).forEach(function (k) {
        if (k.indexOf("da_") === 0) del(k);
      });
    } catch (e) {}
    try {
      storageKeys(sessionStorage).forEach(function (k) {
        if (k.indexOf("da_") === 0) sessionStorage.removeItem(k);
      });
    } catch (e) {}
    setCsrf("");
    Object.keys(urlCache).forEach(function (id) {
      try { URL.revokeObjectURL(urlCache[id]); } catch (e) {}
      delete urlCache[id];
    });
    if (opts.clearIdb !== false) {
      outboxClear();
      tx("readwrite", function (st) { st.clear(); }).catch(function () {});
    }
    authPromise = null;
    readyPromise = null;
    setSyncState({ state: "synced", pending: 0, error: null });
  }

  refreshPendingCount().catch(function () {});
  try { refreshAhspSets(); } catch (e) {}   // kategori AHSP tambahan dari salinan lokal; diperbarui lagi setelah bootstrap

  window.DAStore = {
    notif: notif,
    sign: signStore,
    // umum
    GLOBAL_TYPES: GLOBAL_TYPES, scopeOf: scopeOf,
    AHSP_SETS: AHSP_SETS, AHSP_META: AHSP_META, PSETS: PSETS, ahspSetsFor: ahspSetsFor, addAhspSet: addAhspSet, updateAhspSet: updateAhspSet, removeAhspSet: removeAhspSet, refreshAhspSets: refreshAhspSets, ahspInfo: ahspInfo, lib: lib, setLib: setLib, resetLib: resetLib, libEdited: libEdited, harga: harga, ahsp: ahspOf, setAhsp: setAhsp,
    setHarga: setHarga, ahspKey: pkey, masterKey: mkey, canMaster: canMaster, ahspSame: ahspSame, hargaCount: hargaCount,
    masterAhsp: masterAhsp, setMasterAhsp: setMasterAhsp, masterAhspInfo: masterAhspInfo, masterHarga: masterHarga, setMasterHarga: setMasterHarga, resetMasterHarga: resetMasterHarga,
    masterHargaIndex: masterHargaIndex, setMasterHargaIndex: setMasterHargaIndex, loadMasterHarga: loadMasterHarga, defaultKota: defaultKota, defaultKotaInfo: defaultKotaInfo, kotaLabel: kotaLabel, DEF_KODE: DEF_KODE,
    pullAhsp: pullAhsp, pullHarga: pullHarga, weeksFrom: weeksFrom,
    loadLib: loadLib, loadLibs: loadLibs, libLoaded: libLoaded, libMeta: libMeta, patchHarga: patchHarga, seedMaster: seedMaster,
    proposals: proposals, canApprove: canApprove, proposeHarga: proposeHarga, reviewProposal: reviewProposal,
    load: load, save: save, del: del, uid: uid, today: todayIso, now: nowIso, base: base, apiUrl: apiUrl,
    on: on, emit: emit, clone: clone, fmt: fmt, sameUser: sameUser,
    session: session, rank: rank, atLeast: atLeast, users: users, TIERS: TIERS, audit: audit,
    checkAuth: checkAuth, sync: sync, syncStatus: syncStatus, flushOutbox: flushOutbox, flushPending: flushPending,
    clearLocalCache: clearLocalCache,
    // proyek
    STAGES: STAGES, TYPES: TYPES, SCOPES: SCOPES,
    projects: { list: projList, get: projGet, create: projCreate, update: projUpdate, remove: projRemove, suggestCode: suggestCode },
    current: currentCode, setCurrent: setCurrent, loadProject: loadProject, companyMode: companyMode, project: function () { return projGet(currentCode()); },
    ready: ready, data: data, setData: setData, resetData: resetData, isEdited: isEdited, hasBase: hasBase,
    // dokumen
    STATUS: STATUS, ACTIONS: ACTIONS,
    docs: { list: docList, get: docGet, create: docCreate, save: docSave, remove: docRemove, transition: transition, perms: perms, reviewers: reviewers, pending: pending, nextNo: nextNo },
    pages: PAGES, registerPage: function (type, path) { PAGES[type] = path; },
    href: function (type, id) { var p = PAGES[type]; return p ? base() + p + (id ? "#" + type + ":" + id : "#" + type) : null; }
  };
  window.DAFiles = DAFiles;
  window.DAImage = DAImage;
  window.DABrand = DABrand;
  window.DACalc = calc;
})();
