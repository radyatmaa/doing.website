/* =========================================================
   doing architecture — lapisan data portal (prototipe, di browser)
   Dimuat PERTAMA di setiap halaman portal (sebelum portal.js).

   window.DAStore   proyek, data proyek (RAB, AHSP, DHSP, jadwal…), dokumen/laporan + alur status, audit
   window.DAFiles   file & foto unggahan (IndexedDB — muat ratusan MB, bukan localStorage)
   window.DAImage   kompres foto sebelum disimpan/diunggah (optimal untuk internet)
   window.DABrand   logo laporan yang bisa diganti (D11 → Identitas & logo)
   window.DACalc    rumus bersama yang menghubungkan format (bobot, Kurva S, progres, termin)

   Semua data disimpan di browser ini saja (localStorage + IndexedDB). Nanti diganti server.
   Panduan untuk pengembang: docs/panduan-pengembangan-portal.md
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
  function base() { return (document.body && document.body.getAttribute("data-base")) || "./"; }
  var listeners = {};
  function on(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); }
  function emit(ev, detail) { (listeners[ev] || []).forEach(function (fn) { try { fn(detail); } catch (e) { console.error(e); } }); }

  /* ---------------- sesi & peran (dibaca langsung dari localStorage) ---------------- */
  var TIERS = ["CEO", "Head", "Team Leader", "Staff"];
  function session() {
    var s = load("da_session", null);
    if (!s || s.demo || !s.username) return { username: "", name: "", tier: "", division: "" };
    return s;
  }
  function rank(tier) { var i = TIERS.indexOf(tier); return i < 0 ? 99 : i; }
  function atLeast(tier, s) { return rank((s || session()).tier) <= rank(tier); }   // atLeast("Head") → Head atau CEO
  function users() { return (load("da_users", []) || []).filter(function (u) { return (u.status || (u.active ? "active" : "inactive")) === "active"; }); }

  function audit(action, detail) {
    var log = load("da_audit", []);
    log.unshift({ t: nowIso(), actor: session().username, action: action, detail: detail || "" });
    save("da_audit", log.slice(0, 300));
  }

  /* ---------------- peta jenis dokumen → halaman (untuk tautan antar-format) ----------------
     Path relatif ke folder portal/. Jenis baru boleh ditambahkan lewat DAStore.registerPage(). */
  var PAGES = {
    // D3 Perencanaan
    KTR: "perencanaan/kontrak/", RAB: "perencanaan/rab/", RAP: "perencanaan/rap/", DHSP: "perencanaan/dhsp/",
    AHSP: "perencanaan/ahsp/", JDW: "perencanaan/jadwal/", RPB: "perencanaan/pengawasan/", LPB: "perencanaan/pengawasan/",
    DOK: "perencanaan/dokumen/",
    // D4 Konstruksi
    LH: "konstruksi/harian/", ABS: "konstruksi/absensi/", LM: "konstruksi/mingguan/", LB: "konstruksi/bulanan/",
    OPN: "konstruksi/opname/", MR: "konstruksi/material/", LPI: "konstruksi/inspeksi/", NCR: "konstruksi/ncr/",
    CCO: "konstruksi/perubahan/", BA: "konstruksi/berita-acara/",
    // deck lain
    LEAD: "crm/", PNW: "crm/", VND: "data/", KRY: "hr/", UPH: "hr/", PO: "pengadaan/", PNR: "pengadaan/",
    INV: "finance/", BYR: "finance/", CC: "finance/", SRT: "administrasi/", LGL: "administrasi/", PL: "serah-terima/", GRS: "serah-terima/",
    ART: "jurnal/"
  };

  /* ---------------- proyek ---------------- */
  var SEED_PROJECTS = [{
    code: "DA-LEIS-2608", short: "LEIS", name: "Renovasi LEIS", client: "Klien LEIS",
    location: "Sukabumi, Jawa Barat", lat: -6.9277, lon: 106.93, type: "Renovasi", scope: "Design & Build",
    work: "Struktur, Arsitektur, MEP, Interior", area: 398.15, start: "2026-11-30", weeks: 14,
    value: 575960000, stage: "Konstruksi", status: "aktif", dataFile: "data/leis.js",
    createdBy: "sistem", createdAt: "2026-11-29"
  }];
  var STAGES = ["Prospek", "Desain", "Konstruksi", "Serah terima", "Pemeliharaan", "Selesai"];
  var TYPES = ["Rumah tinggal", "Komersial", "Renovasi", "Interior"];
  var SCOPES = ["Design & Build", "Desain saja", "Bangun saja"];

  function projList() {
    var l = load("da_projects", null);
    if (!l || !l.length) { l = clone(SEED_PROJECTS); save("da_projects", l); }
    // lengkapi koordinat proyek contoh di browser lama (untuk cuaca di bilah atas)
    l.forEach(function (p) { var sd = SEED_PROJECTS.filter(function (x) { return x.code === p.code; })[0]; if (sd && p.lat == null && sd.lat != null) { p.lat = sd.lat; p.lon = sd.lon; } });
    return l;
  }
  function projGet(code) { return projList().filter(function (p) { return p.code === code; })[0] || null; }
  function currentCode() {
    var c = load("da_project", null), l = projList();
    if (!c || !l.some(function (p) { return p.code === c; })) { c = (l.filter(function (p) { return p.status !== "arsip"; })[0] || l[0]).code; save("da_project", c); }
    return c;
  }
  function setCurrent(code) { if (projGet(code)) { save("da_project", code); emit("project", code); } }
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
    return p;
  }
  function projUpdate(code, patch) {
    if (!atLeast("Head")) throw new Error("Hanya CEO dan Head yang bisa mengubah proyek.");
    var l = projList(), i = l.findIndex(function (p) { return p.code === code; });
    if (i < 0) throw new Error("Proyek tidak ditemukan.");
    delete patch.code; l[i] = Object.assign(l[i], patch); save("da_projects", l);
    audit("Ubah proyek", code); emit("projects", l); return l[i];
  }
  function projRemove(code) {
    if (session().tier !== "CEO") throw new Error("Hanya CEO yang bisa menghapus proyek.");
    var l = projList().filter(function (p) { return p.code !== code; });
    if (!l.length) throw new Error("Minimal satu proyek harus ada.");
    save("da_projects", l);
    Object.keys(localStorage).forEach(function (k) { if (k.indexOf("da_pd:" + code + ":") === 0 || k === "da_docs:" + code) del(k); });
    if (load("da_project") === code) save("da_project", l[0].code);
    audit("Hapus proyek", code); emit("projects", l);
  }

  /* ---------------- data proyek (RAB, AHSP, DHSP, jadwal, …) ----------------
     Basis = file data Excel (mis. data/leis.js → window.DA_DATA) bila ada; suntingan web disimpan
     sebagai override per kunci di localStorage "da_pd:<kode>:<kunci>". */
  var EMPTY = { rab: [], ahsp: {}, dhsp: { basis: "", upah: [], bahan: [], sewa: [] }, schedule: [], kurvaS: [],
    drawings: [], tukang: [], material: [], cek: [], rekap: [] };
  var loaded = {};
  function loadScript(src) {
    return new Promise(function (res) {
      var s = document.createElement("script"); s.src = src; s.onload = function () { res(true); }; s.onerror = function () { res(false); };
      document.head.appendChild(s);
    });
  }
  function ready() {
    var p = projGet(currentCode());
    if (!loaded.lib) loaded.lib = window.DA_LIB ? Promise.resolve(true) : loadScript(base() + "data/lib.js");
    if (!p || !p.dataFile) return loaded.lib;
    return loaded.lib.then(function () { return readyProj(p); });
  }
  function readyProj(p) {
    if (window.DA_DATA && window.DA_DATA.project && window.DA_DATA.project.code === p.code) return Promise.resolve();
    if (!loaded[p.dataFile]) loaded[p.dataFile] = loadScript(base() + p.dataFile);
    return loaded[p.dataFile];
  }
  function baseData(code) {
    var D = window.DA_DATA;
    if (D && D.project && D.project.code === code) return D;
    return null;
  }
  function weeksOf(p) {
    var out = [], st = new Date((p.start || todayIso()) + "T00:00:00");
    for (var i = 0; i < (p.weeks || 12); i++) {
      var a = new Date(st.getTime() + i * 7 * 864e5), b = new Date(a.getTime() + 6 * 864e5);
      out.push({ w: i + 1, start: iso(a), end: iso(b) });
    }
    return out;
  }
  function iso(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  /* ---------------- pustaka global: harga dasar (Bahan/Jasa/Sewa) + AHSP PUPR / DOING ----------------
     Basis = data/lib.js (window.DA_LIB); suntingan web → localStorage "da_lib:<nama>".
     AHSP "PROYEK" (analisa sendiri) = data proyek "ahspProyek" (per proyek).
     Kompatibel: data("dhsp") = harga dasar {basis, upah(=jasa), bahan, sewa}; data("ahsp") = AHSP PUPR. */
  var AHSP_SETS = { PUPR: "AHSP PUPR", DOING: "AHSP RAP V1 (doing architecture)", PROYEK: "AHSP analisa sendiri (proyek)" };
  function libBase(name) {
    var L = window.DA_LIB || {};
    if (name === "harga") return clone(L.harga) || { basis: "", bahan: [], jasa: [], sewa: [] };
    if (name === "ahsp:PUPR") return clone((L.ahspPupr || {}).items) || {};
    if (name === "ahsp:DOING") {   // V1 = salinan PUPR tanpa overhead/keuntungan (biaya pelaksanaan) sampai disunting
      var a = lib("ahsp:PUPR");
      Object.keys(a).forEach(function (k) { var x = a[k]; x.ohPct = 0; x.ohAmount = 0; x.total = x.subtotal; });
      return a;
    }
    return null;
  }
  function lib(name) { var o = load("da_lib:" + name, undefined); return o !== undefined ? o : libBase(name); }
  function setLib(name, val) {
    var prev = load("da_lib:" + name, undefined);
    var ok = save("da_lib:" + name, val);
    if (ok) {
      audit("Ubah pustaka " + name, "");
      if (window.DAUndo) DAUndo.push({ label: "Ubah " + libLabel(name), undo: function () { if (prev === undefined) del("da_lib:" + name); else save("da_lib:" + name, prev); emit("lib", { name: name, undo: true }); emit("data", { key: libKey(name), undo: true }); },
        redo: function () { save("da_lib:" + name, val); emit("lib", { name: name }); emit("data", { key: libKey(name) }); } });
      emit("lib", { name: name }); emit("data", { key: libKey(name) });
    }
    return ok;
  }
  function libKey(name) { return name === "harga" ? "dhsp" : name === "ahsp:PUPR" ? "ahsp" : name; }
  function libLabel(name) { return name === "harga" ? "harga Bahan/Jasa/Sewa" : AHSP_SETS[name.split(":")[1]] || name; }
  function resetLib(name) { del("da_lib:" + name); audit("Kembalikan pustaka " + name, ""); emit("lib", { name: name }); emit("data", { key: libKey(name) }); }
  function libEdited(name) { return load("da_lib:" + name, undefined) !== undefined; }
  function harga() { var h = lib("harga"); h.upah = h.jasa; return h; }   // upah = alias jasa (kompatibel)
  function ahspOf(set, code) {
    set = set || "PUPR";
    if (set === "PROYEK") return data("ahspProyek", code) || {};
    return lib("ahsp:" + set) || {};
  }
  function setAhsp(set, val, code) { return set === "PROYEK" ? setData("ahspProyek", val, code) : setLib("ahsp:" + set, val); }

  function data(key, code) {
    if (key === "dhsp") return harga();
    if (key === "ahsp") return lib("ahsp:PUPR");
    code = code || currentCode();
    var ov = load("da_pd:" + code + ":" + key, undefined);
    if (ov !== undefined) return ov;
    var b = baseData(code);
    if (key === "weeks") { var p = projGet(code) || {}; return b && b.weeks ? clone(b.weeks) : weeksOf(p); }
    if (b && b[key] !== undefined) return clone(b[key]);
    return clone(EMPTY[key] !== undefined ? EMPTY[key] : null);
  }
  function setData(key, val, code) {
    if (key === "dhsp") { var h = Object.assign({}, val); h.jasa = val.jasa || val.upah || []; delete h.upah; return setLib("harga", h); }
    if (key === "ahsp") return setLib("ahsp:PUPR", val);
    code = code || currentCode();
    var k = "da_pd:" + code + ":" + key, prev = load(k, undefined);
    var ok = save(k, val);
    if (ok) {
      audit("Ubah data " + key, code); emit("data", { key: key, code: code });
      if (window.DAUndo) DAUndo.push({ label: "Ubah " + key.toUpperCase(),
        undo: function () { if (prev === undefined) del(k); else save(k, prev); emit("data", { key: key, code: code, undo: true }); },
        redo: function () { save(k, val); emit("data", { key: key, code: code }); } });
    }
    return ok;
  }
  function resetData(key, code) {
    if (key === "dhsp") return resetLib("harga");
    if (key === "ahsp") return resetLib("ahsp:PUPR");
    code = code || currentCode(); del("da_pd:" + code + ":" + key); audit("Kembalikan data " + key + " ke Excel", code); emit("data", { key: key, code: code }); }
  function isEdited(key, code) { if (key === "dhsp") return libEdited("harga"); if (key === "ahsp") return libEdited("ahsp:PUPR"); return load("da_pd:" + (code || currentCode()) + ":" + key, undefined) !== undefined; }
  function hasBase(code) { var p = projGet(code || currentCode()); return !!(p && p.dataFile); }

  /* ---------------- dokumen / laporan ----------------
     doc = { id, type, project, no, seq, rev, title, status, author, created, updated, data:{}, history:[{t,by,action,note}] }
     status: draf → diajukan → diperiksa → disetujui ; "dikembalikan" (bisa disunting lagi) ; registri tanpa alur: "aktif" */
  var STATUS = {
    draf: ["neutral", "Draf"], diajukan: ["info", "Diajukan"], diperiksa: ["warn", "Diperiksa"],
    disetujui: ["ok", "Disetujui"], dikembalikan: ["bad", "Dikembalikan"], aktif: ["ok", "Aktif"], arsip: ["neutral", "Arsip"]
  };
  // code: proyek pemilik dokumen (bawaan: proyek aktif). Dokumen selalu disimpan ke proyeknya sendiri.
  function docKey(scope, code) { return "da_docs:" + (scope === "global" ? "_global" : (code || currentCode())); }
  function allDocs(scope, code) { return load(docKey(scope, code), []); }
  function writeDocs(scope, arr, code) { return save(docKey(scope, code), arr); }
  // jenis lintas proyek (registri) — dikenal di semua halaman walau skemanya tidak dimuat
  var GLOBAL_TYPES = { VND: 1, LEAD: 1, PNW: 1, KRY: 1 };
  function scopeOf(type) {
    var sc = (window.DAForms && DAForms.schema(type)) || {};
    if (sc.scope) return sc.scope === "global" ? "global" : "project";
    return GLOBAL_TYPES[type] ? "global" : "project";
  }
  function docList(q) {
    q = q || {};
    var arr = allDocs(q.scope || (q.type ? scopeOf(q.type) : "project"));
    return arr.filter(function (d) {
      if (q.type && (Array.isArray(q.type) ? q.type.indexOf(d.type) < 0 : d.type !== q.type)) return false;
      if (q.status && (Array.isArray(q.status) ? q.status.indexOf(d.status) < 0 : d.status !== q.status)) return false;
      if (q.where && !q.where(d)) return false;
      return true;
    }).sort(function (a, b) { return (b.updated || "").localeCompare(a.updated || ""); });
  }
  function docGet(id, scope) {
    var hit = allDocs(scope || "project").filter(function (d) { return d.id === id; })[0];
    if (!hit && !scope) hit = allDocs("global").filter(function (d) { return d.id === id; })[0];
    return hit || null;
  }
  function nextNo(type, pattern, scope, code) {
    var p = projGet(code || currentCode()) || {};
    var seqs = allDocs(scope, code).filter(function (d) { return d.type === type; }).map(function (d) { return d.seq || 0; });
    var seq = (seqs.length ? Math.max.apply(null, seqs) : 0) + 1;
    var w = calc.weekOf(todayIso());
    var no = (pattern || type + "-{S}-{nnn}")
      .replace("{S}", p.short || "X").replace("{nnn}", String(seq).padStart(3, "0")).replace("{nn}", String(seq).padStart(2, "0"))
      .replace("{YY}", todayIso().slice(2, 4)).replace("{MM}", todayIso().slice(5, 7)).replace("{ww}", String(Math.max(1, w)).padStart(2, "0"));
    return { no: no, seq: seq };
  }
  function docCreate(type, init, opts) {
    opts = opts || {};
    var sc = (window.DAForms && DAForms.schema(type)) || {};
    var scope = scopeOf(type);
    var code = scope === "global" ? null : (opts.project && projGet(opts.project) ? opts.project : currentCode());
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
  function docSave(d, isNew) {
    var scope = d.project === "_global" ? "global" : "project", code = scope === "project" ? d.project : null;
    var arr = allDocs(scope, code), i = arr.findIndex(function (x) { return x.id === d.id; });
    d.updated = nowIso();
    if (i < 0) arr.push(d); else arr[i] = d;
    var ok = writeDocs(scope, arr, code);
    if (ok) { if (isNew) audit("Buat " + d.type, d.no); emit("docs", d); }
    return ok;
  }
  function docRemove(id, ropts) {
    var d = docGet(id); if (!d) return false;
    var scope = d.project === "_global" ? "global" : "project", code = scope === "project" ? d.project : null;
    var fids = collectFiles(d);
    writeDocs(scope, allDocs(scope, code).filter(function (x) { return x.id !== id; }), code);
    audit("Hapus " + d.type, d.no); emit("docs", { id: id, removed: true });
    // file disimpan dulu di memori supaya penghapusan bisa diurungkan (Cmd/Ctrl+Z)
    Promise.all(fids.map(function (fid) { return DAFiles.get(fid).catch(function () { return null; }); })).then(function (recs) {
      fids.forEach(function (fid) { DAFiles.remove(fid); });
      if (window.DAUndo && !(ropts && ropts.noUndo)) DAUndo.push({ label: "hapus " + d.no,
        undo: function () {
          Promise.all(recs.filter(Boolean).map(function (r) { return tx("readwrite", function (st) { return st.put(r); }); })).then(function () {
            writeDocs(scope, allDocs(scope, code).concat([d]), code); audit("Pulihkan " + d.type, d.no); emit("docs", d); emit("data", { undo: true, doc: d });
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
    var mine = d.author === s.username, ceo = s.tier === "CEO";
    var authorTier = ((load("da_users", []) || []).filter(function (u) { return u.username === d.author; })[0] || {}).tier || "Staff";
    var higher = rank(s.tier) < rank(authorTier) || ceo;
    var editable = ["draf", "dikembalikan", "aktif"].indexOf(d.status) >= 0;
    return {
      edit: editable && (mine || atLeast("Head") || (sc.sharedEdit && atLeast(sc.sharedEdit))),
      remove: (d.status === "draf" || d.status === "aktif" || d.status === "dikembalikan") && (mine || ceo),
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
  function notifAdd(list) {   // list: [{to, type, text, href, docId, docType, project}]
    if (!list.length) return;
    var s = session(), all = notifAll(), t = nowIso();
    list.forEach(function (n) {
      if (!n.to || n.to === s.username) return;
      all.unshift(Object.assign({ id: uid("n"), from: s.username, fromName: s.name, time: t, read: false }, n));
    });
    if (all.length > 300) all.length = 300;
    save("da_notif", all); emit("notif", list);
  }
  var notif = {
    mine: function () { var u = session().username; return notifAll().filter(function (n) { return n.to === u; }); },
    unread: function () { return notif.mine().filter(function (n) { return !n.read; }).length; },
    read: function (id) { var all = notifAll(); all.forEach(function (n) { if (n.id === id) n.read = true; }); save("da_notif", all); emit("notif"); },
    readAll: function () { var u = session().username, all = notifAll(); all.forEach(function (n) { if (n.to === u) n.read = true; }); save("da_notif", all); emit("notif"); },
    add: function (n) { notifAdd([].concat(n)); }
  };
  /* siapa yang berhak memeriksa/menyetujui dokumen d (untuk notifikasi) */
  function reviewers(d, stage) {
    var sc = (window.DAForms && DAForms.schema(d.type)) || {};
    var ap = Object.assign({ check: "Team Leader", approve: "Head" }, sc.approve || {});
    var minTier = stage === "check" ? ap.check : ap.approve;
    var authorTier = ((load("da_users", []) || []).filter(function (u) { return u.username === d.author; })[0] || {}).tier || "Staff";
    var deck = document.body && document.body.getAttribute("data-deck");   // kode deck halaman ini, mis. "D4"
    return (load("da_users", []) || []).filter(function (u) {
      if ((u.status || (u.active ? "active" : "inactive")) !== "active" || u.username === d.author) return false;
      if (rank(u.tier) > rank(minTier)) return false;
      if (u.tier !== "CEO" && rank(u.tier) >= rank(authorTier)) return false;
      if (u.tier !== "CEO" && d.project !== "_global" && u.projects && u.projects.length && u.projects.indexOf(d.project) < 0) return false;
      if (u.tier !== "CEO" && deck && window.DAPortal && DAPortal.allowedDecks) { try { if (DAPortal.allowedDecks(u).indexOf(deck) < 0) return false; } catch (e) {} }
      return true;
    }).map(function (u) { return u.username; });
  }
  function docHref(d) {
    var m = location.pathname.match(/\/portal\/(.+)$/);
    var page = m ? m[1].replace(/index\.html$/, "") : "";
    return page + "#" + d.type + ":" + d.id;
  }
  function transitionNotify(d, action) {
    var label = (d.title ? d.title + " · " : "") + d.no, s = session(), base = { docId: d.id, docType: d.type, project: d.project, href: docHref(d), type: action };
    var out = [];
    if (action === "ajukan") {
      var chk = reviewers(d, "check"), apv = reviewers(d, "approve");
      var to = chk.length ? chk : apv;
      to.forEach(function (u) { out.push(Object.assign({ to: u, text: s.name + " meminta tanda tangan: " + label }, base)); });
    } else if (action === "periksa") {
      reviewers(d, "approve").forEach(function (u) { out.push(Object.assign({ to: u, text: s.name + " sudah memeriksa, menunggu persetujuan Anda: " + label }, base)); });
      out.push(Object.assign({ to: d.author, text: label + " sudah diperiksa oleh " + s.name }, base));
    } else if (action === "setujui") out.push(Object.assign({ to: d.author, text: label + " disetujui & ditandatangani " + s.name }, base));
    else if (action === "kembalikan") out.push(Object.assign({ to: d.author, text: label + " dikembalikan oleh " + s.name }, base));
    notifAdd(out);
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
    docSave(d); audit(A.label + " " + d.type, d.no + (note ? " — " + note : ""));
    try {
      transitionNotify(d, action);
      var me = session().username, all = notifAll(), ch = false;   // notifikasi saya untuk dokumen ini → dibaca
      all.forEach(function (n) { if (n.to === me && n.docId === d.id && !n.read) { n.read = true; ch = true; } });
      if (ch) { save("da_notif", all); emit("notif"); }
    } catch (e) { console.error(e); }
    emit("transition", { doc: d, action: action });
    return d;
  }
  function pending() {   // dokumen yang menunggu tindakan pengguna ini (semua jenis, proyek aktif + global)
    return docList({ status: ["diajukan", "diperiksa"] }).concat(docList({ scope: "global", status: ["diajukan", "diperiksa"] }))
      .filter(function (d) { var p = perms(d); return p.check || p.approve; });
  }

  /* ---------------- file & foto: IndexedDB ---------------- */
  var dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise(function (res, rej) {
      if (!window.indexedDB) { rej(new Error("IndexedDB tidak tersedia di browser ini.")); return; }
      var r = indexedDB.open("da_files", 1);
      r.onupgradeneeded = function () { r.result.createObjectStore("files", { keyPath: "id" }); };
      r.onsuccess = function () {
        var d = r.result;
        d.onversionchange = function () { d.close(); dbp = null; };   // jangan menahan hapus/upgrade dari tab lain
        res(d);
      };
      r.onerror = function () { rej(r.error); };
      r.onblocked = function () { console.warn("IndexedDB da_files tertahan tab lain; tutup tab portal lain lalu muat ulang."); };
    });
    return dbp;
  }
  function tx(mode, fn) {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var t = d.transaction("files", mode), st = t.objectStore("files"), out = fn(st);
        t.oncomplete = function () { res(out && out.result !== undefined ? out.result : out); };
        t.onerror = function () { rej(t.error); };
      });
    });
  }
  var urlCache = {};
  var DAFiles = {
    /* simpan Blob/File → Promise<meta {fileId, name, type, size, w, h, origSize}> */
    put: function (blob, meta) {
      var id = uid("f");
      var m = Object.assign({ fileId: id, name: blob.name || "file", type: blob.type || "application/octet-stream", size: blob.size, at: nowIso(), by: session().username, project: currentCode() }, meta || {});
      return tx("readwrite", function (st) { return st.put({ id: id, blob: blob, meta: m }); }).then(function () { return m; });
    },
    get: function (id) { return tx("readonly", function (st) { return st.get(id); }); },
    url: function (id) {
      if (urlCache[id]) return Promise.resolve(urlCache[id]);
      return DAFiles.get(id).then(function (rec) { if (!rec) return null; urlCache[id] = URL.createObjectURL(rec.blob); return urlCache[id]; });
    },
    dataUrl: function (id) {
      return DAFiles.get(id).then(function (rec) {
        if (!rec) return null;
        return new Promise(function (res) { var fr = new FileReader(); fr.onload = function () { res(fr.result); }; fr.readAsDataURL(rec.blob); });
      });
    },
    download: function (id, name) {
      return DAFiles.get(id).then(function (rec) {
        if (!rec) throw new Error("File tidak ditemukan di browser ini.");
        var a = document.createElement("a"); a.href = URL.createObjectURL(rec.blob); a.download = name || rec.meta.name;
        document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
      });
    },
    remove: function (id) { delete urlCache[id]; return tx("readwrite", function (st) { return st.delete(id); }).catch(function () {}); },
    /* unggah dari <input type=file>: foto dikompres otomatis, file lain disimpan apa adanya (maks 25 MB) */
    upload: function (file, opts) {
      opts = opts || {};
      if (/^image\/(jpeg|png|webp|heic|heif|gif|bmp)$/i.test(file.type) && opts.compress !== false) {
        return DAImage.compress(file, opts).then(function (r) {
          return DAFiles.put(r.blob, { name: r.name, type: r.blob.type, size: r.blob.size, w: r.width, h: r.height, origSize: file.size, origName: file.name, compressed: r.compressed });
        });
      }
      var max = opts.maxBytes || 25 * 1024 * 1024;
      if (file.size > max) return Promise.reject(new Error(file.name + " terlalu besar (" + fmtBytes(file.size) + "; maks " + fmtBytes(max) + ")."));
      return DAFiles.put(file, { name: file.name, type: file.type, size: file.size });
    }
  };
  function fmtBytes(n) { return n < 1024 ? n + " B" : n < 1048576 ? (n / 1024).toFixed(0) + " KB" : (n / 1048576).toFixed(1) + " MB"; }

  /* ---------------- kompres foto ----------------
     Ubah ukuran sisi terpanjang ke maks 1920 px (laporan) / 1600 px (portofolio), simpan WebP (atau JPEG bila
     browser tak mendukung) dengan kualitas 0,82; turunkan kualitas bertahap bila masih > target (bawaan 450 KB).
     Orientasi EXIF dihormati browser modern saat menggambar <img>. Foto yang sudah kecil tidak diperbesar. */
  var webpOk = null;
  function supportsWebp() {
    if (webpOk !== null) return webpOk;
    try { var c = document.createElement("canvas"); c.width = c.height = 1; webpOk = c.toDataURL("image/webp").indexOf("data:image/webp") === 0; } catch (e) { webpOk = false; }
    return webpOk;
  }
  var DAImage = {
    PRESETS: { laporan: { maxSide: 1920, quality: 0.82, target: 450 * 1024 }, portofolio: { maxSide: 1600, quality: 0.82, target: 350 * 1024 },
      sampul: { maxSide: 2000, quality: 0.8, target: 500 * 1024 }, logo: { maxSide: 800, quality: 0.9, target: 120 * 1024, keepAlpha: true },
      thumb: { maxSide: 480, quality: 0.75, target: 60 * 1024 } },
    compress: function (file, opts) {
      opts = Object.assign({}, DAImage.PRESETS.laporan, opts && opts.preset ? DAImage.PRESETS[opts.preset] : {}, opts || {});
      return new Promise(function (res, rej) {
        var url = URL.createObjectURL(file), img = new Image();
        img.onload = function () {
          var w = img.naturalWidth, h = img.naturalHeight, sc = Math.min(1, opts.maxSide / Math.max(w, h));
          var cw = Math.max(1, Math.round(w * sc)), ch = Math.max(1, Math.round(h * sc));
          var c = document.createElement("canvas"); c.width = cw; c.height = ch;
          var g = c.getContext("2d");
          var alpha = opts.keepAlpha && /png|webp|gif/i.test(file.type);
          if (!alpha) { g.fillStyle = "#fff"; g.fillRect(0, 0, cw, ch); }
          g.imageSmoothingQuality = "high"; g.drawImage(img, 0, 0, cw, ch);
          URL.revokeObjectURL(url);
          var type = supportsWebp() ? "image/webp" : (alpha ? "image/png" : "image/jpeg");
          var q = opts.quality;
          (function attempt() {
            c.toBlob(function (blob) {
              if (!blob) { rej(new Error("Gagal mengompres " + file.name)); return; }
              if (blob.size > opts.target && q > 0.5 && type !== "image/png") { q = Math.round((q - 0.08) * 100) / 100; attempt(); return; }
              var keepOrig = blob.size >= file.size && sc === 1 && /jpeg|webp/i.test(file.type);
              var out = keepOrig ? file : blob;
              var ext = (out.type.split("/")[1] || "jpg").replace("jpeg", "jpg");
              res({ blob: out, width: cw, height: ch, quality: q, compressed: !keepOrig,
                name: (file.name || "foto").replace(/\.[^.]+$/, "") + "." + ext });
            }, type, q);
          })();
        };
        img.onerror = function () { URL.revokeObjectURL(url); rej(new Error(file.name + ": format gambar tidak didukung browser ini (coba JPG/PNG).")); };
        img.src = url;
      });
    },
    /* versi dataURL (untuk data yang harus ikut diekspor, mis. portofolio & logo) */
    compressToDataUrl: function (file, opts) {
      return DAImage.compress(file, opts).then(function (r) {
        return new Promise(function (res) { var fr = new FileReader(); fr.onload = function () { res({ dataUrl: fr.result, width: r.width, height: r.height, size: r.blob.size, origSize: file.size }); }; fr.readAsDataURL(r.blob); });
      });
    },
    fmtBytes: fmtBytes
  };

  /* ---------------- logo / identitas (bisa diganti di D11) ---------------- */
  var DABrand = {
    get: function () { return load("da_brand", {}) || {}; },
    logo: function () { var b = DABrand.get(); return b.logo || (base() + "assets/logo.svg"); },
    name: function () { return DABrand.get().name || "doing/architecture"; },
    set: function (patch) {
      if (!atLeast("Head")) throw new Error("Hanya CEO dan Head yang bisa mengganti logo.");
      var b = Object.assign(DABrand.get(), patch, { updatedBy: session().username, updatedAt: nowIso() });
      if (!save("da_brand", b)) throw new Error("Penyimpanan browser penuh — pakai logo yang lebih kecil.");
      audit("Ganti identitas/logo", patch.logo ? "logo baru" : JSON.stringify(patch).slice(0, 60)); emit("brand", b); return b;
    },
    reset: function () { del("da_brand"); audit("Logo dikembalikan ke bawaan", ""); emit("brand", {}); },
    setLogoFile: function (file) {
      if (/svg/i.test(file.type)) {
        if (file.size > 200 * 1024) return Promise.reject(new Error("SVG maks 200 KB."));
        return new Promise(function (res, rej) {
          var fr = new FileReader();
          fr.onload = function () {
            var txt = String(fr.result);
            if (/<script|on\w+\s*=|javascript:/i.test(txt)) { rej(new Error("SVG berisi skrip — tidak diizinkan.")); return; }
            res(DABrand.set({ logo: "data:image/svg+xml;base64," + btoa(unescape(encodeURIComponent(txt))), logoName: file.name }));
          };
          fr.readAsText(file);
        });
      }
      return DAImage.compressToDataUrl(file, { preset: "logo" }).then(function (r) { return DABrand.set({ logo: r.dataUrl, logoName: file.name }); });
    }
  };

  /* ---------------- rumus bersama (keterhubungan antar-format) ---------------- */
  var ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV", "XV"];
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
      out.forEach(function (it) { it.bobotCalc = tot ? (+it.jml || 0) / tot * 100 : 0; });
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
    /* kelompok DHSP dari nama kelompok AHSP: TENAGA → upah, BAHAN → bahan, PERALATAN → sewa */
    dhspGroup: function (groupName) { var n = String(groupName || "").toUpperCase(); return /TENAGA|UPAH/.test(n) ? "upah" : /ALAT|SEWA/.test(n) ? "sewa" : "bahan"; },
    /* cari baris DHSP: kode yang sama bisa muncul di kelompok berbeda (A.1 bahan ≠ A.1 sewa) → cocokkan kelompok + kode (+ uraian bila ganda) */
    dhspFind: function (code, name, group, dhsp) {
      dhsp = dhsp || data("dhsp"); if (!code) return null;
      var rows = ((dhsp && dhsp[group]) || []).filter(function (r) { return r.code === code; });
      if (rows.length > 1 && name) { var nm = String(name).trim().toLowerCase(); rows = rows.filter(function (r) { return String(r.name).trim().toLowerCase() === nm; }).concat(rows); }
      return rows[0] || null;
    },
    /* minggu ke-n dari tanggal ISO (1-based; 0 = sebelum mulai) */
    weekOf: function (dateIso, code) {
      var p = projGet(code || currentCode()) || {}; if (!p.start || !dateIso) return 0;
      var d = (new Date(dateIso + "T00:00:00") - new Date(p.start + "T00:00:00")) / 864e5;
      return d < 0 ? 0 : Math.floor(d / 7) + 1;
    },
    dayOf: function (dateIso, code) {
      var p = projGet(code || currentCode()) || {}; if (!p.start || !dateIso) return 0;
      return Math.floor((new Date(dateIso + "T00:00:00") - new Date(p.start + "T00:00:00")) / 864e5) + 1;
    },
    /* Kurva S rencana dari rencana mingguan item RAB (item.plan[] = bobot % per minggu) */
    kurvaS: function (rab, nWeeks) {
      var items = calc.rabItems(rab), n = nWeeks || data("weeks").length || 14, plan = [];
      for (var i = 0; i < n; i++) plan.push(0);
      items.forEach(function (it) {
        var p = it.plan || [], s = p.reduce(function (a, b) { return a + (+b || 0); }, 0);
        if (!s) return;
        var k = it.bobotCalc / s;   // skala supaya Σ plan item = bobot item terkini
        p.forEach(function (v, w) { if (w < n) plan[w] += (+v || 0) * k; });
      });
      var cum = 0;
      return plan.map(function (v, i) { cum += v; return { w: i + 1, plan: round4(v), cum: round4(Math.min(cum, 100)) }; });
    },
    planCumAt: function (dateIso, ks) {
      ks = ks || calc.kurvaS(); var day = calc.dayOf(dateIso); if (day <= 0) return 0;
      var w = Math.ceil(day / 7), within = day - (w - 1) * 7;
      var prev = w > 1 && ks[w - 2] ? ks[w - 2].cum : 0, cur = ks[w - 1] ? ks[w - 1].cum : 100;
      return round4(prev + (cur - prev) * within / 7);
    },
    /* realisasi dari Laporan Harian (LH) yang disetujui/diajukan: Σ volume per WBS → bobot terpasang.
       opts.upTo (ISO), opts.statuses (bawaan: diajukan, diperiksa, disetujui) */
    realisasi: function (opts) {
      opts = opts || {};
      var st = opts.statuses || ["diajukan", "diperiksa", "disetujui"];
      var lh = docList({ type: "LH", status: st }).filter(function (d) { return !opts.upTo || (d.data.date || "") <= opts.upTo; });
      var vol = {};
      lh.forEach(function (d) { (d.data.pekerjaan || []).forEach(function (r) { if (r.wbs) vol[r.wbs] = (vol[r.wbs] || 0) + (+r.vol || 0); }); });
      var items = calc.rabItems(), byWbs = {}, total = 0;
      items.forEach(function (it) {
        var v = vol[it.wbs] || 0; if (!v) return;
        var pct = it.vol ? Math.min(1, v / it.vol) : 0, b = pct * it.bobotCalc;
        byWbs[it.wbs] = { vol: round4(v), pct: round4(pct * 100), bobot: round4(b) }; total += b;
      });
      return { total: round4(total), byWbs: byWbs, reports: lh.length };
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
  var fmt = {
    num: function (x, d) {
      if (x === "" || x == null || isNaN(+x)) return "";
      d = d == null ? 0 : d;
      var s = (+x).toFixed(d).split("."), i = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, ".");
      return (i.replace("-", "−")) + (s[1] ? "," + s[1] : "");
    },
    rp: function (x) { return x === "" || x == null || isNaN(+x) ? "" : "Rp " + fmt.num(Math.round(+x)); },
    pct: function (x, d) { return x === "" || x == null || isNaN(+x) ? "" : fmt.num(x, d == null ? 2 : d) + "%"; },
    date: function (isoStr) { if (!isoStr) return ""; var p = String(isoStr).slice(0, 10).split("-"); return p.length === 3 ? (+p[2]) + " " + BULAN[+p[1] - 1] + " " + p[0] : isoStr; },
    dateShort: function (isoStr) { if (!isoStr) return ""; var p = String(isoStr).slice(0, 10).split("-"); return p.length === 3 ? p[2] + "/" + p[1] + "/" + p[0].slice(2) : isoStr; },
    time: function (isoStr) { if (!isoStr) return ""; var d = new Date(isoStr); return fmt.dateShort(iso(d)) + " " + String(d.getHours()).padStart(2, "0") + "." + String(d.getMinutes()).padStart(2, "0"); },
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
    esc: function (str) { return String(str == null ? "" : str).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  };

  window.DAStore = {
    notif: notif,
    // umum
    GLOBAL_TYPES: GLOBAL_TYPES, scopeOf: scopeOf,
    AHSP_SETS: AHSP_SETS, lib: lib, setLib: setLib, resetLib: resetLib, libEdited: libEdited, harga: harga, ahsp: ahspOf, setAhsp: setAhsp,
    load: load, save: save, uid: uid, today: todayIso, now: nowIso, base: base, on: on, emit: emit, clone: clone, fmt: fmt,
    session: session, rank: rank, atLeast: atLeast, users: users, TIERS: TIERS, audit: audit,
    // proyek
    STAGES: STAGES, TYPES: TYPES, SCOPES: SCOPES,
    projects: { list: projList, get: projGet, create: projCreate, update: projUpdate, remove: projRemove, suggestCode: suggestCode },
    current: currentCode, setCurrent: setCurrent, project: function () { return projGet(currentCode()); },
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
