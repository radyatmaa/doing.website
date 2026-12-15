/* Perencanaan › Kalender & material (perencanaan/kalender/) + kartu "Minggu ini" di Dashboard proyek.
   Alur terintegrasi Site Manager:
   RAB → RAP → Jadwal & Kurva S (mingguan) → Jadwal Harian (profil pakai: awal/rata/akhir + realisasi LH + deteksi item molor) →
   Breakdown Material (AHSP proyek + faktor waste lapangan + pilihan kemasan pasar terkunci per proyek) →
   Ringkasan Belanja (potong stok gudang STK + PO/MR berbasis kode & nama + carry-over sisa kemasan + lead time per kategori/material + harga beli kemasan riil) →
   1-klik Buat MR (tanggal perlu per baris + kode material DHSP).
   Data harian disimpan di data proyek "harian": { marks, lead, ahead, workdays, pola, pkg, waste, leadMap, profile }.
   Tanpa handler inline (CSP script-src 'self'). */
(function () {
  "use strict";
  var S = window.DAStore, C = window.DACalc;
  if (!S || !C) return;
  var F = S.fmt, esc = F.esc;
  var DOW = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"], BLN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  var BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

  /* ---------------- util tanggal & angka ---------------- */
  function iso(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  function dt(s) { return new Date(s + "T00:00:00"); }
  function addDays(s, n) { var d = dt(s); d.setDate(d.getDate() + n); return iso(d); }
  function dow(s) { return dt(s).getDay(); }
  function dShort(s) { var d = dt(s); return DOW[d.getDay()] + " " + d.getDate() + " " + BLN[d.getMonth()]; }
  function nf(n, d) { return F.num(n, d == null ? 0 : d); }
  function q(n) { var a = Math.abs(n); return nf(n, a >= 100 ? 0 : a >= 10 ? 1 : a >= 1 ? 2 : 3); }
  function sum(a) { return (a || []).reduce(function (x, y) { return x + (+y || 0); }, 0); }
  function badge(k, t) { return '<span class="badge badge--' + k + '">' + esc(t) + "</span>"; }
  function nm(it) { return String(it.name || "").replace(/^-\s*/, ""); }
  function link(p) { return S.base() + p; }
  function normTxt(s) { return String(s || "").trim().toLowerCase().replace(/\s+/g, " "); }
  function unitEq(a, b) {
    function cu(u) {
      u = String(u || "").toLowerCase().replace("³", "3").replace("²", "2").replace(/\s+/g, "");
      return ({ bh: "buah", pcs: "buah", btg: "batang", lbr: "lembar", m1: "m", "m'": "m", ltr: "liter", lt: "liter", l: "liter" })[u] || u;
    }
    return cu(a) === cu(b);
  }

  /* ---------------- model ---------------- */
  function H() {
    var h = S.data("harian") || {};
    h.marks = h.marks || {};
    h.lead = h.lead == null ? 1 : +h.lead;
    h.ahead = +h.ahead || 14;
    h.workdays = h.workdays || [1, 2, 3, 4, 5, 6];
    h.pkg = h.pkg || {};           // { matCode: mrCode } — kemasan pasar terkunci per proyek
    h.waste = h.waste || {};       // { matCode: pct } — faktor waste lapangan (%)
    h.leadMap = h.leadMap || {};   // { matCode: days } — lead time khusus per material
    h.profile = h.profile || {};   // { wbs: "rata" | "awal" | "akhir" } — profil pemakaian material
    h.vendorMap = h.vendorMap || {}; // { matCode: vendorName } — vendor langganan per material
    h.moq = h.moq == null ? 1500000 : +h.moq; // batas minimal nilai belanja/kirim (MOQ, Rp)
    h.groupBy = h.groupBy || "tanggal";       // "tanggal" | "vendor"
    return h;
  }
  function canEdit() { return S.atLeast("Staff"); }

  function marDocs() {
    var out = [];
    try {
      S.docs.list({ type: "MAR" }).forEach(function (d) {
        if (d.status !== "disetujui") return;
        var k = d.data && d.data.klien;
        if (k && k.status === "tolak") return;
        out.push({ no: d.no, wbs: String(d.data.wbs || "").trim(), material: String(d.data.material || "").trim(), merek: String(d.data.merek || "").trim(), tipe: String(d.data.tipe || "").trim(), pemasok: String(d.data.pemasok || "").trim(), klienOk: !!(k && k.status === "setuju") });
      });
      // Prioritaskan MAR yang sudah disetujui klien
      out.sort(function (a, b) { return (b.klienOk ? 1 : 0) - (a.klienOk ? 1 : 0); });
    } catch (e) {}
    return out;
  }
  function vndInfoMap() {
    var by = {}, names = [];
    try {
      S.docs.list({ type: "VND", scope: "global" }).forEach(function (d) {
        var x = d.data || {}; if (!x.nama) return;
        by[normTxt(x.nama)] = x;
        if (names.indexOf(x.nama) < 0) names.push(x.nama);
      });
    } catch (e) {}
    return { by: by, names: names.sort() };
  }
  function poVendorHistory() {
    var byCode = {}, byName = {};
    try {
      S.docs.list({ type: "PO" }).forEach(function (po) {
        if (po.status === "dikembalikan" || po.status === "ditolak") return;
        var v = String((po.data || {}).vendor || "").trim(); if (!v) return;
        ((po.data || {}).items || []).forEach(function (r) {
          var cd = String(r.kode || r.code || "").trim().toUpperCase(), nk = normTxt(r.nama);
          if (cd && !byCode[cd]) byCode[cd] = v;
          if (nk && !byName[nk]) byName[nk] = v;
        });
      });
    } catch (e) {}
    return { byCode: byCode, byName: byName };
  }

  function M() {   // model proyek aktif, dihitung sekali per render
    var p = S.project() || {}, weeks = S.data("weeks") || [], rab = S.data("rab") || [], items = C.rabItems(rab), h = H();
    var hg = S.harga(), sets = {}, riil = ((S.lib("material:riil") || {}).items) || [];
    (S.PSETS || ["PUPR", "DKI", "RABSENDIRI", "DOING", "PROYEK"]).forEach(function (k) { sets[k] = S.ahsp(k) || {}; });
    var master = {};
    (S.PSETS || []).filter(function (k) { return k !== "PROYEK" && k !== "RABSENDIRI"; }).forEach(function (k) { master[k] = S.libLoaded && S.libLoaded("ahsp:" + k) && S.masterAhsp ? (S.masterAhsp(k) || {}) : {}; });
    var byRef = {}, byCode = {};
    riil.forEach(function (r) {
      if (r.code) byCode[r.code] = r;
      if (r.ref) (byRef[r.ref] = byRef[r.ref] || []).push(r);
    });
    return { p: p, weeks: weeks, items: items, h: h, hg: hg, sets: sets, master: master, riil: riil, byRef: byRef, byCode: byCode, mat: {}, lh: lhMap(), mar: marDocs(), vnd: vndInfoMap(), poVnd: poVendorHistory(), today: S.today(), fut: {} };
  }

  /* Realisasi harian dari Laporan Harian (LH diajukan/diperiksa/disetujui) */
  var LHST = ["diajukan", "diperiksa", "disetujui"];
  function lhMap() {
    var by = {}, tot = {}, n = 0;
    try {
      S.docs.list({ type: "LH" }).forEach(function (d) {
        var x = d.data || {}; if (LHST.indexOf(d.status) < 0 || !x.date) return; n++;
        (x.pekerjaan || []).forEach(function (r) {
          var v = +r.vol || 0; if (!r.wbs || !(v > 0)) return;
          var o = by[r.wbs] || (by[r.wbs] = {}); o[x.date] = (o[x.date] || 0) + v; tot[r.wbs] = (tot[r.wbs] || 0) + v;
        });
      });
    } catch (e) {}
    return { by: by, tot: tot, n: n };
  }

  function weekIdx(m, date) {
    for (var i = 0; i < m.weeks.length; i++) if (date >= m.weeks[i].start && date <= m.weeks[i].end) return i;
    return -1;
  }
  function weekDays(m, i) { var w = m.weeks[i], o = []; if (!w) return o; for (var k = 0; k < 7; k++) o.push(addDays(w.start, k)); return o; }
  function planOf(it) { return (it.plan || []).map(function (v) { return +v || 0; }); }
  function plannedWeeks(it) { var o = []; planOf(it).forEach(function (v, i) { if (v > 0) o.push(i); }); return o; }
  function marksIn(m, it, i) { var mk = m.h.marks[it.wbs] || {}; return weekDays(m, i).filter(function (d) { return mk[d]; }); }
  function isWork(m, d) { return m.h.workdays.indexOf(dow(d)) >= 0; }

  /* Volume rencana harian item pada tanggal d, menghormati profil pakai */
  function planVol(m, it, d) {
    var i = weekIdx(m, d); if (i < 0) return null;
    var pl = planOf(it), s = sum(pl); if (!s || !(pl[i] > 0)) return null;
    var wv = (+it.vol || 0) * pl[i] / s;
    var mk = marksIn(m, it, i), mark = (m.h.marks[it.wbs] || {})[d];
    var activeDays = mk.length ? mk : weekDays(m, i).filter(function (x) { return isWork(m, x); });
    if (!activeDays.length || activeDays.indexOf(d) < 0) return null;
    var prof = (m.h.profile && m.h.profile[it.wbs]) || "rata";
    var est = !mk.length, st = mk.length ? mark : 0;
    if (prof === "awal") return d === activeDays[0] ? { vol: wv, est: est, st: st, prof: prof } : null;
    if (prof === "akhir") return d === activeDays[activeDays.length - 1] ? { vol: wv, est: est, st: st, prof: prof } : null;
    return { vol: wv / activeDays.length, est: est, st: st, prof: prof };
  }

  function futPlan(m, it) {
    if (m.fut[it.wbs] != null) return m.fut[it.wbs];
    var t = 0, last = m.weeks.length ? m.weeks[m.weeks.length - 1].end : m.today;
    for (var d = m.today; d <= last; d = addDays(d, 1)) { var x = planVol(m, it, d); if (x) t += x.vol; }
    return (m.fut[it.wbs] = t);
  }

  function dayVol(m, it, d) {
    var lv = (m.lh.by[it.wbs] || {})[d];
    if (lv) return { vol: lv, est: false, st: 2, lh: true };
    var r = planVol(m, it, d); if (!r) return null;
    var done = m.lh.tot[it.wbs] || 0, vol = +it.vol || 0;
    if (done > 0 && d >= m.today) {
      if (done >= vol * 0.999) return null;
      var f = futPlan(m, it); if (f > 0) r.vol = r.vol * (vol - done) / f;
    }
    return r;
  }

  /* Deteksi pekerjaan molor: masih ada sisa volume (> 0,1%) tetapi jadwal minggunya sudah lewat (futPlan === 0) */
  function delayedItems(m) {
    var out = [];
    m.items.forEach(function (it) {
      var vol = +it.vol || 0, pw = plannedWeeks(it);
      if (!(vol > 0) || !pw.length) return;
      var done = m.lh.tot[it.wbs] || 0, rem = vol - done;
      if (rem <= vol * 0.001) return;
      var lastW = m.weeks[pw[pw.length - 1]];
      if (lastW && lastW.end < m.today && futPlan(m, it) <= 1e-9) {
        out.push({ it: it, vol: vol, done: done, rem: rem, lastEnd: lastW.end });
      }
    });
    return out;
  }
  function delayedBanner(m) {
    var dl = delayedItems(m);
    if (!dl.length) return "";
    return '<div class="kl-warn" role="alert"><strong>⚠ ' + dl.length + ' item pekerjaan melewati jadwal namun belum selesai</strong> (sisa volume tidak masuk belanja otomatis sampai dijadwal ulang): ' +
      dl.slice(0, 5).map(function (x) { return '<span><strong>' + esc(x.it.wbs) + "</strong> " + esc(nm(x.it)) + " (sisa " + q(x.rem) + " " + esc(x.it.unit || "") + ")</span>"; }).join(" · ") +
      (dl.length > 5 ? " · +" + (dl.length - 5) + " lainnya" : "") +
      ' — <a href="' + link("perencanaan/jadwal/") + '">Perpanjang / Auto-shift di Jadwal &amp; Kurva S →</a></div>';
  }

  /* AHSP item: RAP do/ing bila ada, selain itu AHSP RAB; fallback ke master bila dimuat */
  function ahspOf(m, it) {
    var rs = it.ahspRapSet && it.ahspRapSet !== "DOING" && m.sets[it.ahspRapSet] ? it.ahspRapSet : "DOING", rc = it.ahspRap || it.ahsp;
    if (rc && m.sets[rs][rc]) return { a: m.sets[rs][rc], set: rs, code: rc, A: m.sets[rs] };
    var bs = m.sets[it.ahspSet] ? it.ahspSet : "PUPR";
    if (it.ahsp && m.sets[bs][it.ahsp]) return { a: m.sets[bs][it.ahsp], set: bs, code: it.ahsp, A: m.sets[bs] };
    var MD = m.master.DOING || {}, mc = it.ahspRap || (it.ahsp ? (bs === "DKI" ? "JKT-" + it.ahsp : it.ahsp) : "");
    if (mc && MD[mc]) return { a: MD[mc], set: "DOING", code: mc, A: MD, master: true };
    var MB = m.master[bs] || {};
    if (it.ahsp && MB[it.ahsp]) return { a: MB[it.ahsp], set: bs, code: it.ahsp, A: MB, master: true };
    return null;
  }

  /* Material per 1 satuan pekerjaan (rekursif hingga 4 tingkat analisa penunjang) */
  function matPerUnit(m, it) {
    var k = it.wbs; if (m.mat[k]) return m.mat[k];
    var x = ahspOf(m, it), out = {};
    function walk(a, mult, depth, A) {
      (a.groups || []).forEach(function (g) {
        if (C.dhspGroup(g.name) !== "bahan") return;
        (g.rows || []).forEach(function (r) {
          var kf = (+r.koef || 0) * mult; if (!kf) return;
          if (r.link && A[r.link] && depth < 4) { walk(A[r.link], kf, depth + 1, A); return; }
          var hit = C.dhspFind(r.code, r.name, "bahan", m.hg), key = r.code + "|" + normTxt(r.name);
          var o = out[key] || (out[key] = { code: r.code, name: hit ? hit.name : r.name, unit: (hit && hit.unit) || r.unit || "", koef: 0, price: hit ? +hit.price || 0 : +r.price || 0, cat: (hit && hit.cat) || "" });
          o.koef += kf;
        });
      });
    }
    if (x) walk(x.a, 1, 0, x.A);
    var list = Object.keys(out).map(function (key) { return out[key]; }).sort(function (a, b) { return a.name < b.name ? -1 : 1; });
    m.mat[k] = { src: x, list: list };
    return m.mat[k];
  }

  /* Faktor waste lapangan (%) & lead time cerdas per kategori/material */
  function wastePctOf(m, mat) {
    var w = m.h.waste && mat.code && m.h.waste[mat.code] != null ? +m.h.waste[mat.code] : 0;
    return isFinite(w) && w > 0 ? Math.min(30, w) : 0;
  }
  function defaultLeadOf(m, mat) {
    var base = Math.max(0, +m.h.lead || 0);
    var cat = String(mat.cat || (mat.code ? mat.code.split(".")[0] : "")).toUpperCase();
    var nmL = normTxt(mat.name);
    if (/kusen|aluminium|upvc|sanitair|kloset|panel|lift|kaca tempered|granit impor/.test(nmL) || ["J", "K", "L", "M"].indexOf(cat) >= 0) return Math.max(base, 14);
    if (/keramik|granit|marmer|pintu|jendela|atap|genteng/.test(nmL) || ["G", "H", "I"].indexOf(cat) >= 0) return Math.max(base, 7);
    if (/besi|baja|wiremesh|readymix|ready mix|beton/.test(nmL) || ["B", "C"].indexOf(cat) >= 0) return Math.max(base, 3);
    if (cat === "D") return Math.max(base, 2);
    return base;
  }
  function leadFor(m, mat) {
    if (m.h.leadMap && mat.code && m.h.leadMap[mat.code] != null && m.h.leadMap[mat.code] !== "") {
      return Math.max(0, Math.min(60, Math.round(+m.h.leadMap[mat.code] || 0)));
    }
    return defaultLeadOf(m, mat);
  }

  /* Kandidat kemasan pasar (material-riil) + pencocokan MAR & Vendor */
  function nameTokens(s) {
    return normTxt(s).replace(/[^a-z0-9./]+/g, " ").split(" ").filter(function (w) { return w.length >= 2 && ["dan", "atau", "untuk", "lokal", "standar", "per", "uk"].indexOf(w) < 0; });
  }
  function marFor(m, mat, wbsList) {
    if (!m.mar || !m.mar.length) return null;
    var mt = nameTokens(mat.name), wl = wbsList || [];
    for (var i = 0; i < m.mar.length; i++) {
      var r = m.mar[i], rt = nameTokens(r.material), hit = 0;
      mt.forEach(function (w) { if (rt.indexOf(w) >= 0) hit++; });
      var wbsHit = r.wbs && wl.indexOf(r.wbs) >= 0;
      if ((wbsHit && hit >= 1) || hit >= 2 || (rt.length === 1 && hit === 1)) return r;
    }
    return null;
  }
  function vendorFor(m, mat, wbsList) {
    var cd = String(mat.code || "").trim().toUpperCase();
    if (m.h.vendorMap && mat.code && m.h.vendorMap[mat.code]) return m.h.vendorMap[mat.code];
    var mar = marFor(m, mat, wbsList);
    if (mar && mar.pemasok) return mar.pemasok;
    if (cd && m.poVnd && m.poVnd.byCode[cd]) return m.poVnd.byCode[cd];
    var nk = normTxt(mat.name);
    if (nk && m.poVnd && m.poVnd.byName[nk]) return m.poVnd.byName[nk];
    return mat.cat ? "Kategori " + mat.cat : "Belum ditentukan";
  }

  function buyOptions(m, mat) {
    var list = (m.byRef[mat.code] || []).filter(function (r) { return unitEq(r.baseUnit, mat.unit) && +r.isi > 0; });
    if (!list.length && mat.name) {
      var mt = nameTokens(mat.name);
      if (mt.length) {
        list = m.riil.filter(function (r) {
          if (!unitEq(r.baseUnit, mat.unit) || !(+r.isi > 0)) return false;
          var rt = nameTokens(r.name), hit = 0;
          mt.forEach(function (w) { if (rt.indexOf(w) >= 0) hit++; });
          return hit >= 2 || (mt.length === 1 && hit === 1);
        });
      }
    }
    return list.slice().sort(function (a, b) { return (a.price / a.isi) - (b.price / b.isi); });
  }

  /* Pilih kemasan pasar:
     1. Bila Site Manager sudah mengunci kemasan di proyek (h.pkg[code]), pakai itu.
     2. Bila ada MAR disetujui dengan merek cocok di daftar kemasan, utamakan merek MAR tersebut!
     3. Selain itu pilih kemasan ekonomis yang proporsional terhadap targetQty. */
  function buyUnit(m, mat, targetQty, wbsList) {
    var lockedCode = m.h.pkg && mat.code ? m.h.pkg[mat.code] : "";
    if (lockedCode === "__BASE__") return null;
    if (lockedCode && m.byCode[lockedCode] && unitEq(m.byCode[lockedCode].baseUnit, mat.unit)) {
      return m.byCode[lockedCode];
    }
    var opts = buyOptions(m, mat);
    if (!opts.length) return null;
    var mar = marFor(m, mat, wbsList || mat.for);
    if (mar && mar.merek) {
      var mb = normTxt(mar.merek);
      var marOpts = opts.filter(function (o) { return normTxt(o.merek).indexOf(mb) >= 0 || normTxt(o.name).indexOf(mb) >= 0; });
      if (marOpts.length) opts = marOpts;
    }
    if (targetQty != null && targetQty > 0) {
      var practical = opts.filter(function (r) { return r.isi <= Math.max(targetQty * 2.2, 1); });
      if (practical.length) return practical[0];
      return opts.slice().sort(function (a, b) { return a.isi - b.isi; })[0];
    }
    return opts[0];
  }

  /* Biaya belanja riil: bila dibeli dalam kemasan pasar dengan harga pasar, pakai jumlah_beli × harga_kemasan */
  function buyCost(qtyBase, basePrice, pkg, buyCount) {
    if (pkg && +pkg.price > 0 && buyCount != null) return buyCount * (+pkg.price);
    return qtyBase * (+basePrice || 0);
  }

  /* Kebutuhan material harian (sudah menerapkan faktor waste lapangan per material) */
  function needs(m, from, to) {
    var out = [];
    for (var d = from; d <= to; d = addDays(d, 1)) {
      var day = { date: d, works: [], mats: {} };
      m.items.forEach(function (it) {
        var v = dayVol(m, it, d); if (!v || !v.vol) return;
        day.works.push({ it: it, vol: v.vol, est: v.est, st: v.st, lh: !!v.lh });
        matPerUnit(m, it).list.forEach(function (x) {
          var key = x.code + "|" + x.name;
          var o = day.mats[key] || (day.mats[key] = { code: x.code, name: x.name, unit: x.unit, price: x.price, cat: x.cat, qty: 0, for: [] });
          var wf = 1 + wastePctOf(m, x) / 100;
          o.qty += x.koef * v.vol * wf;
          if (o.for.indexOf(it.wbs) < 0) o.for.push(it.wbs);
        });
      });
      out.push(day);
    }
    return out;
  }

  /* Pesanan berjalan: PO (diajukan s.d. dibayar) + MR aktif belum jadi PO.
     Diindeks lewat KODE material (kode) DAN nama kecil (kompatibilitas mundur)! */
  var ORDST = ["diajukan", "diperiksa", "disetujui", "dibayar"];
  function orders(excludeId) {
    var byCode = {}, byName = {}, poMr = {};
    function add(r, dt0) {
      var vol = +r.vol || 0; if (!(vol > 0)) return;
      var rec = { sat: String(r.sat || ""), vol: vol, date: String(r.tgl || dt0 || "").slice(0, 10) };
      var cd = String(r.kode || r.code || "").trim().toUpperCase();
      var nmK = normTxt(r.nama);
      if (cd) (byCode[cd] = byCode[cd] || []).push(rec);
      else if (nmK) (byName[nmK] = byName[nmK] || []).push(rec);
    }
    try {
      S.docs.list({ type: "PO" }).forEach(function (po) {
        if (ORDST.indexOf(po.status) < 0) return;
        if (po.data && po.data.mr) poMr[po.data.mr] = 1;
        var pd = (po.data || {}).kirim || (po.data || {}).date;
        ((po.data || {}).items || []).forEach(function (r) { add(r, pd); });
      });
      S.docs.list({ type: "MR" }).forEach(function (mr) {
        if (mr.id === excludeId || poMr[mr.id] || ORDST.indexOf(mr.status) < 0) return;
        var md = (mr.data || {}).perlu || (mr.data || {}).date;
        ((mr.data || {}).items || []).forEach(function (r) { add(r, md); });
      });
    } catch (e) {}
    return { byCode: byCode, byName: byName };
  }

  /* Stok fisik gudang dari dokumen Stok Opname (STK) terbaru yang aktif */
  function stockOnSite() {
    var byCode = {}, byName = {}, date = "";
    try {
      var stks = S.docs.list({ type: "STK" }).filter(function (d) { return d.status !== "dikembalikan" && d.status !== "ditolak"; })
        .sort(function (a, b) { return (b.seq || 0) - (a.seq || 0); });
      var last = stks[0];
      if (last && last.data && Array.isArray(last.data.rows)) {
        date = String(last.data.date || "");
        last.data.rows.forEach(function (r) {
          var teori = (+r.diterima || 0) - (+r.terpakai || 0);
          var fis = r.fisik === "" || r.fisik == null ? teori : (+r.fisik || 0);
          if (!(fis > 0)) return;
          var rec = { sat: String(r.sat || ""), vol: fis };
          var cd = String(r.kode || r.code || "").trim().toUpperCase();
          var nk = normTxt(r.nama);
          if (cd) (byCode[cd] = byCode[cd] || []).push(rec);
          if (nk) (byName[nk] = byName[nk] || []).push(rec);
        });
      }
    } catch (e) {}
    return { byCode: byCode, byName: byName, date: date };
  }

  function toBaseUnit(m, x, sat, vol) {
    if (!sat || unitEq(sat, x.unit)) return vol;
    var opts = buyOptions(m, x);
    for (var i = 0; i < opts.length; i++) {
      if (unitEq(sat, opts[i].buyUnit)) return vol * opts[i].isi;
    }
    var b = buyUnit(m, x);
    if (b && unitEq(sat, b.buyUnit)) return vol * b.isi;
    return 0;
  }

  function orderedBase(m, x, O, from) {
    var cd = String(x.code || "").trim().toUpperCase();
    var nk = normTxt(x.name);
    var L = (cd && O.byCode[cd] ? O.byCode[cd] : []).concat(nk && O.byName[nk] ? O.byName[nk] : []);
    var t = { early: 0, late: 0 };
    L.forEach(function (o) {
      var v = toBaseUnit(m, x, o.sat, o.vol);
      if (!(v > 0)) return;
      if (o.date && o.date < from) t.early += v; else t.late += v;
    });
    return t;
  }

  function stockBase(m, x, STK) {
    var cd = String(x.code || "").trim().toUpperCase();
    var nk = normTxt(x.name);
    var L = (cd && STK.byCode[cd] && STK.byCode[cd].length) ? STK.byCode[cd] : (nk && STK.byName[nk] ? STK.byName[nk] : []);
    var tot = 0;
    L.forEach(function (o) { tot += toBaseUnit(m, x, o.sat, o.vol); });
    return tot;
  }

  /* Kurangi kebutuhan harian N dengan (1) Stok Gudang (STK) + (2) PO & MR berjalan */
  function deductOrders(m, N, from, excludeId) {
    var O = orders(excludeId), STK = stockOnSite();
    var out = { ded: {}, n: 0, nStk: 0, stkDate: STK.date };
    var hasO = Object.keys(O.byCode).length || Object.keys(O.byName).length;
    var hasS = Object.keys(STK.byCode).length || Object.keys(STK.byName).length;
    if ((!hasO && !hasS) || !N.length) return out;
    var r = projRange(m), before = {}, cov = {}, stkUsed = {};
    if (hasO && r && from > r.from) {
      needs(m, r.from, addDays(from, -1)).forEach(function (d) {
        Object.keys(d.mats).forEach(function (k) { before[k] = (before[k] || 0) + d.mats[k].qty; });
      });
    }
    N.forEach(function (d) {
      Object.keys(d.mats).forEach(function (k) {
        var x = d.mats[k];
        if (cov[k] == null) {
          var ob = hasO ? orderedBase(m, x, O, from) : { early: 0, late: 0 };
          var sb = hasS ? stockBase(m, x, STK) : 0;
          if (sb > 0) stkUsed[k] = sb;
          cov[k] = sb + Math.max(0, ob.early - (before[k] || 0)) + ob.late;
        }
        var c = Math.min(cov[k], x.qty); if (!(c > 0)) return;
        x.qty -= c; cov[k] -= c;
        if (!out.ded[k]) {
          out.n++;
          if (stkUsed[k] > 0) out.nStk++;
        }
        out.ded[k] = (out.ded[k] || 0) + c;
      });
    });
    return out;
  }

  function projRange(m) { return m.weeks.length ? { from: m.weeks[0].start, to: m.weeks[m.weeks.length - 1].end } : null; }
  function saveH(h) { return S.setData("harian", h); }

  /* =====================================================
     Halaman Kalender & material
     ===================================================== */
  var root = document.querySelector("[data-kalender]");
  var st = { tab: "kalender", month: "", day: "", week: 0, all: false, from: "", open: {}, sec: "", sub: "", q: "" };
  function itemCrumb(it) {
    var parts = [];
    if (it.secName) parts.push((it.sec ? it.sec + ". " : "") + it.secName);
    if (it.subName) parts.push((it.sub ? it.sub + ". " : "") + it.subName);
    if (it.group) parts.push(it.group);
    return parts.join(" › ");
  }
  function rabSecList(m) {
    var out = [], seen = {};
    (m.items || []).forEach(function (it) {
      if (!seen[it.sec]) { seen[it.sec] = 1; out.push({ no: it.sec, name: it.secName || "" }); }
    });
    return out;
  }
  function rabSubList(m, secNo) {
    if (!secNo) return [];
    var out = [], seen = {};
    (m.items || []).forEach(function (it) {
      if (it.sec !== secNo || !it.subName) return;
      var k = (it.sub || "") + "||" + it.subName;
      if (!seen[k]) { seen[k] = 1; out.push({ key: k, label: (it.sub ? it.sub + ". " : "") + it.subName }); }
    });
    return out;
  }
  function filterItems(m, list) {
    var qLow = String(st.q || "").trim().toLowerCase();
    return (list || []).filter(function (it) {
      if (st.sec && it.sec !== st.sec) return false;
      if (st.sub && ((it.sub || "") + "||" + (it.subName || "")) !== st.sub) return false;
      if (qLow) {
        var hay = (it.wbs + " " + (it.name || "") + " " + (it.group || "") + " " + (it.subName || "") + " " + (it.secName || "")).toLowerCase();
        if (hay.indexOf(qLow) < 0) return false;
      }
      return true;
    });
  }
  function catFilterBar(m) {
    var secs = rabSecList(m), subs = rabSubList(m, st.sec);
    if (st.sub && !subs.some(function (s) { return s.key === st.sub; })) st.sub = "";
    return '<div class="kl-flt">' +
      '<label>Kategori Pekerjaan<select data-k-f="sec"><option value="">Semua kategori (' + secs.length + ')</option>' +
        secs.map(function (s) { return '<option value="' + esc(s.no) + '"' + (st.sec === s.no ? " selected" : "") + '>' + esc(s.no + ". " + s.name) + '</option>'; }).join("") +
      '</select></label>' +
      '<label>Sub Kategori<select data-k-f="sub"' + (subs.length ? "" : " disabled") + '><option value="">' + (subs.length ? "Semua sub kategori (" + subs.length + ")" : "Pilih kategori dulu") + '</option>' +
        subs.map(function (sb) { return '<option value="' + esc(sb.key) + '"' + (st.sub === sb.key ? " selected" : "") + '>' + esc(sb.label) + '</option>'; }).join("") +
      '</select></label>' +
      '<label>Cari Pekerjaan / Kelompok / WBS<input type="search" data-k-f="q" placeholder="mis. kolom, bekisting, plester…" value="' + esc(st.q) + '"></label>' +
    '</div>';
  }
  function tabs() {
    var T = [["kalender", "Kalender"], ["mingguan", "Jadwal mingguan"], ["harian", "Jadwal harian"], ["material", "Breakdown material"], ["belanja", "Ringkasan belanja"], ["biaya", "Biaya mingguan (RAP vs RAPL)"]];
    return '<div class="dc-tabs kl-tabs" role="tablist" aria-label="Bagian kalender">' + T.map(function (t) { return '<button type="button" role="tab" data-k-act="tab" data-k="' + t[0] + '" aria-selected="' + (st.tab === t[0]) + '">' + t[1] + "</button>"; }).join("") + "</div>";
  }
  function empty(m) {
    if (!S.project()) return '<section class="panel"><p>Belum ada proyek aktif. Pilih atau buat proyek di <a href="' + link("proyek/") + '">Daftar proyek</a>.</p></section>';
    if (!m.items.length) return '<section class="panel"><h2>Belum ada RAB</h2><p>Kalender dan kebutuhan material disusun dari item RAB, rencana mingguan, dan AHSP proyek. Susun RAB dulu.</p><p><a class="btn btn--primary" href="' + link("perencanaan/rab/") + '">Buka RAB</a></p></section>';
    if (!m.items.some(function (it) { return sum(it.plan) > 0; })) return '<section class="panel"><h2>Rencana mingguan belum diisi</h2><p>Atur dulu rencana mingguan per item RAB (bobot per minggu). Sesudah itu jadwal harian, kalender, dan kebutuhan material terisi.</p><p><a class="btn btn--primary" href="' + link("perencanaan/jadwal/") + '">Atur rencana mingguan</a></p></section>';
    return "";
  }

  /* ---- kalender bulanan ---- */
  function viewKalender(m) {
    var today = S.today(), r = projRange(m), mon = st.month || (r && (today < r.from || today > r.to) ? r.from.slice(0, 7) : today.slice(0, 7));
    st.month = mon;
    var y = +mon.slice(0, 4), mo = +mon.slice(5, 7) - 1, first = new Date(y, mo, 1), start = addDays(iso(first), -((first.getDay() + 6) % 7)), last = iso(new Date(y, mo + 1, 0));
    var end = addDays(last, (7 - dt(last).getDay()) % 7), N = needs(m, start, end), by = {};
    N.forEach(function (d) { by[d.date] = d; });
    var buy = buyPlan(m, N, null, m.h.pola || "minggu"), buyBy = {}; buy.forEach(function (b) { buyBy[b.date] = b; });
    var h = delayedBanner(m) + '<section class="panel"><div class="kl-head"><button type="button" class="btn btn--sm" data-k-act="mon" data-k="-1" aria-label="Bulan sebelumnya">←</button><h2>' + BULAN[mo] + " " + y + '</h2><button type="button" class="btn btn--sm" data-k-act="mon" data-k="1" aria-label="Bulan berikutnya">→</button>' +
      '<button type="button" class="btn btn--sm btn--ghost" data-k-act="today">Hari ini</button></div>' +
      '<p class="muted small">Tiap tanggal menampilkan pekerjaan terjadwal (● rencana, ✓ selesai menurut Laporan Harian atau tanda manual, ○ perkiraan) dan tanda 🛒 bila ada material harus dibeli (menghitung waktu kirim per kategori material).</p>' +
      '<div class="kl-cal" role="grid" aria-label="Kalender ' + BULAN[mo] + " " + y + '"><div class="kl-dow" role="row">' + ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"].map(function (x) { return '<span role="columnheader">' + x + "</span>"; }).join("") + "</div>";
    for (var d = start; d <= end; d = addDays(d, 1)) {
      if (dow(d) === 1) h += '<div class="kl-row" role="row">';
      var x = by[d], n = x ? x.works.length : 0, done = x ? x.works.filter(function (w) { return w.st === 2; }).length : 0, est = x ? x.works.filter(function (w) { return w.est; }).length : 0, bm = buyBy[d];
      var cls = "kl-day" + (d.slice(0, 7) !== mon ? " is-out" : "") + (d === today ? " is-today" : "") + (d === st.day ? " is-sel" : "") + (weekIdx(m, d) < 0 ? " is-off" : "");
      h += '<button type="button" role="gridcell" class="' + cls + '" data-k-act="day" data-k="' + d + '" aria-label="' + esc(dShort(d)) + ": " + n + ' pekerjaan"><span class="kl-num">' + dt(d).getDate() + "</span>" +
        (n ? '<span class="kl-n">' + (done ? done + "✓ " : "") + (n - done - est ? (n - done - est) + "● " : "") + (est ? est + "○" : "") + "</span>" : "") +
        (bm ? '<span class="kl-buy" title="' + bm.mats.length + ' material harus dibeli">🛒 ' + bm.mats.length + "</span>" : "") + "</button>";
      if (dow(d) === 0) h += "</div>";
    }
    h += "</div></section>";
    if (st.day) h += dayPanel(m, st.day);
    return h;
  }

  function dayPanel(m, d) {
    var x = needs(m, d, d)[0], wk = weekIdx(m, d), ed = canEdit();
    var h = '<section class="panel kl-daypanel" id="kl-day"><h2>' + esc(dShort(d)) + " " + dt(d).getFullYear() + (wk >= 0 ? ' <span class="muted small">· minggu ke-' + (wk + 1) + "</span>" : "") + "</h2>";
    if (!x.works.length) return h + '<p class="muted">Tidak ada pekerjaan terjadwal pada tanggal ini.</p></section>';
    h += '<h3>Pekerjaan</h3><div class="dc-twrap"><table class="dc-table"><thead><tr><th>WBS</th><th>Uraian &amp; Kategori RAB</th><th class="num">Volume hari ini</th><th>Status</th>' + (ed ? "<th></th>" : "") + "</tr></thead><tbody>";
    x.works.forEach(function (w) {
      var s = w.lh ? badge("ok", "Realisasi LH") : w.st === 2 ? badge("ok", "Selesai") : w.est ? badge("neutral", "Perkiraan (belum dijadwalkan harian)") : badge("info", "Rencana");
      var cr = itemCrumb(w.it);
      h += "<tr><td>" + esc(w.it.wbs) + "</td><td><strong>" + esc(nm(w.it)) + "</strong>" + (cr ? '<span class="kl-crumb">' + esc(cr) + "</span>" : "") + '</td><td class="num">' + q(w.vol) + " " + esc(w.it.unit || "") + "</td><td>" + s + "</td>" +
        (ed ? '<td class="mi-ops">' + (w.lh ? '<span class="muted small">dari LH</span>' : '<button type="button" class="btn btn--sm' + (w.st === 2 ? "" : " btn--primary") + '" data-k-act="done" data-w="' + esc(w.it.wbs) + '" data-k="' + d + '">' + (w.st === 2 ? "Batalkan selesai" : "Tandai selesai") + "</button>") + "</td>" : "") + "</tr>";
    });
    h += "</tbody></table></div>";
    var mats = Object.keys(x.mats).map(function (k) { return x.mats[k]; }).sort(function (a, b) { return a.name < b.name ? -1 : 1; });
    h += "<h3>Material yang dipakai</h3>" + (mats.length ? matTable(m, mats, true) : '<p class="muted">Pekerjaan hari ini belum terhubung ke AHSP berisi bahan (isi kode AHSP di RAB).</p>');
    return h + "</section>";
  }

  function matTable(m, mats, withFor) {
    var tot = 0, h = '<div class="dc-twrap"><table class="dc-table"><thead><tr><th>Kode</th><th>Material</th><th class="num">Kebutuhan</th><th>Satuan beli</th><th class="num">Harga pasar</th><th class="num">Estimasi belanja (Rp)</th>' + (withFor ? "<th>Untuk WBS</th>" : "") + "</tr></thead><tbody>";
    mats.forEach(function (x) {
      var b = buyUnit(m, x, x.qty), nBuy = b ? Math.ceil(x.qty / b.isi - 1e-9) : null;
      var amt = buyCost(x.qty, x.price, b, nBuy); tot += amt;
      h += "<tr><td>" + esc(x.code) + "</td><td>" + esc(x.name) + '</td><td class="num">' + q(x.qty) + " " + esc(x.unit) + "</td><td>" + (b ? nBuy + " " + esc(b.buyUnit) : '<span class="muted">' + esc(x.unit) + "</span>") +
        '</td><td class="num">' + nf(b && +b.price > 0 ? b.price : x.price) + '</td><td class="num">' + nf(amt) + "</td>" + (withFor ? "<td>" + esc(x.for.join(", ")) + "</td>" : "") + "</tr>";
    });
    return h + '</tbody><tfoot><tr><td colspan="5">Jumlah</td><td class="num">' + nf(tot) + "</td>" + (withFor ? "<td></td>" : "") + "</tr></tfoot></table></div>";
  }

  /* ---- jadwal mingguan (format LEIS + 4-Level Kategori RAB + Prasyarat FS & Jalur Kritis) ---- */
  function parsePreds(s) {
    return String(s || "").split(/[,;]+/).map(function (x) { return x.trim(); }).filter(Boolean);
  }
  function criticalSet(m) {
    var byW = {}, endMax = 0, crit = {};
    m.items.forEach(function (it) {
      var pw = plannedWeeks(it), s = pw.length ? pw[0] + 1 : 0, e = pw.length ? pw[pw.length - 1] + 1 : 0;
      byW[it.wbs] = { s: s, e: e, preds: parsePreds((it.ref && it.ref.pred) || it.pred) };
      if (e > endMax) endMax = e;
    });
    var q = Object.keys(byW).filter(function (w) { return endMax > 0 && byW[w].e === endMax; }), seen = {};
    while (q.length) {
      var cur = q.shift(); if (seen[cur]) continue; seen[cur] = 1; crit[cur] = 1;
      (byW[cur].preds || []).forEach(function (p) { if (byW[p] && byW[p].e > 0 && (byW[cur].s - byW[p].e) <= 1) q.push(p); });
    }
    return crit;
  }
  function viewMingguan(m) {
    var n = m.weeks.length, crit = criticalSet(m), list = filterItems(m, m.items);
    var h = delayedBanner(m) + '<section class="panel"><h2>Jadwal pelaksanaan pekerjaan (mingguan)</h2><p class="muted small">Mengikuti hierarki 4 tingkat RAB (Kategori › Sub Kategori › Kelompok › Uraian) dari <a href="' + link("perencanaan/jadwal/") + '">Jadwal &amp; Kurva S</a>.</p>' +
      catFilterBar(m) +
      '<div class="dc-twrap"><table class="dc-table kl-gantt"><thead><tr><th>WBS</th><th>Uraian pekerjaan</th><th>Prasyarat</th><th>Sat</th><th class="num">Volume</th><th class="num">Bobot %</th><th class="num">Mulai</th><th class="num">Selesai</th><th class="num">Durasi (mg)</th>' +
      m.weeks.map(function (w) { return '<th class="num" title="' + esc(w.start) + '">W' + w.w + "</th>"; }).join("") + "</tr></thead><tbody>";
    if (!list.length) h += '<tr><td colspan="' + (9 + n) + '" class="dc-empty">Tidak ada item RAB yang cocok dengan filter ini.</td></tr>';
    var sec = null, subK = null, grpK = null;
    list.forEach(function (it) {
      if (it.sec !== sec) { sec = it.sec; subK = null; grpK = null; h += '<tr class="kl-sec"><td>' + esc(it.sec) + '</td><td colspan="' + (8 + n) + '">' + esc(it.secName || "") + "</td></tr>"; }
      var sk = (it.sub || "") + "||" + (it.subName || "");
      if (it.subName && sk !== subK) { subK = sk; grpK = null; h += '<tr class="kl-sub"><td>' + esc(it.sub || "") + '</td><td colspan="' + (8 + n) + '">' + esc(it.subName) + "</td></tr>"; }
      var gk = String(it.group || "").trim();
      if (gk !== grpK) { grpK = gk; if (gk) h += '<tr class="kl-grp"><td colspan="' + (9 + n) + '">▸ ' + esc(gk) + "</td></tr>"; }
      var pw = plannedWeeks(it), pl = planOf(it), s = sum(pl), b = it.bobotCalc || 0;
      var pred = (it.ref && it.ref.pred) || it.pred || "";
      h += "<tr><td>" + esc(it.wbs) + "</td><td>" + esc(nm(it)) + (crit[it.wbs] ? " " + badge("bad", "Kritis") : "") + "</td><td>" + (pred ? esc(pred) : '<span class="muted">—</span>') + "</td><td>" + esc(it.unit || "") + '</td><td class="num">' + q(+it.vol || 0) + '</td><td class="num">' + nf(b, 3) + '</td><td class="num">' + (pw.length ? pw[0] + 1 : "") + '</td><td class="num">' + (pw.length ? pw[pw.length - 1] + 1 : "") + '</td><td class="num">' + (pw.length ? pw[pw.length - 1] - pw[0] + 1 : "") + "</td>";
      for (var i = 0; i < n; i++) h += '<td class="num' + (pl[i] > 0 ? " kl-on" : "") + '">' + (pl[i] > 0 ? nf(b * pl[i] / s, 2) : "") + "</td>";
      h += "</tr>";
    });
    return h + "</tbody></table></div></section>";
  }

  /* ---- jadwal harian (format LEIS + 4-Level Kategori RAB + 1-Klik Tandai Kelompok) ---- */
  function viewHarian(m) {
    var n = m.weeks.length; if (!n) return "";
    var today = S.today(), wi = st.week || Math.max(0, weekIdx(m, today)) || 0; if (wi >= n) wi = n - 1; st.week = wi;
    var days = weekDays(m, wi), ed = canEdit(), w = m.weeks[wi];
    var list = filterItems(m, m.items.filter(function (it) { var lb = m.lh.by[it.wbs] || {}; return st.all || planOf(it)[wi] > 0 || marksIn(m, it, wi).length || days.some(function (d) { return lb[d]; }); }));
    var h = delayedBanner(m) + '<section class="panel"><h2>Jadwal harian · minggu ke-' + (wi + 1) + ' <span class="muted small">(' + esc(dShort(w.start)) + " – " + esc(dShort(w.end)) + ")</span></h2>" +
      '<div class="dc-tools"><button type="button" class="btn btn--sm" data-k-act="wk" data-k="-1"' + (wi ? "" : " disabled") + '>← Minggu sebelumnya</button><select class="dc-in" data-k-f="week" aria-label="Pilih minggu">' +
      m.weeks.map(function (x, i) { return '<option value="' + i + '"' + (i === wi ? " selected" : "") + ">W" + x.w + " · " + esc(dShort(x.start)) + "</option>"; }).join("") + '</select><button type="button" class="btn btn--sm" data-k-act="wk" data-k="1"' + (wi < n - 1 ? "" : " disabled") + ">Minggu berikutnya →</button>" +
      '<label class="mi-chk"><input type="checkbox" data-k-f="all"' + (st.all ? " checked" : "") + "> Tampilkan semua item</label></div>" +
      catFilterBar(m) +
      '<p class="muted small">Ketuk sel: kosong → <strong>x</strong> (rencana) → <strong>✓</strong> (selesai). Gunakan tombol <strong>Tandai kelompok</strong> untuk mengisi hari kerja seluruh item dalam satu Kelompok Pekerjaan sekaligus.</p>';
    if (ed) h += '<div class="dc-tools"><button type="button" class="btn btn--sm btn--primary" data-k-act="auto">Isi otomatis minggu ini (hari kerja)</button><button type="button" class="btn btn--sm" data-k-act="clear">Kosongkan tanda minggu ini</button>' +
      '<span class="muted small">Hari kerja: ' + [1, 2, 3, 4, 5, 6, 0].map(function (k) { return '<label class="kl-wd"><input type="checkbox" data-k-f="wd" value="' + k + '"' + (m.h.workdays.indexOf(k) >= 0 ? " checked" : "") + "> " + DOW[k] + "</label>"; }).join("") + "</span></div>";
    h += '<div class="dc-twrap"><table class="dc-table kl-daily"><thead><tr><th>WBS</th><th>Uraian pekerjaan</th><th>Sat</th><th class="num">Vol minggu</th><th class="num">LH</th><th>Profil pakai</th><th>Cek</th>' +
      days.map(function (d) { return '<th class="ctr' + (d === today ? " is-today" : "") + '">' + DOW[dow(d)] + "<br>" + dt(d).getDate() + "</th>"; }).join("") + "</tr></thead><tbody>";
    if (!list.length) h += '<tr><td colspan="14" class="dc-empty">Tidak ada pekerjaan yang direncanakan minggu ini (pada filter ini).</td></tr>';
    var sec = null, subK = null, grpK = null;
    list.forEach(function (it) {
      if (it.sec !== sec) { sec = it.sec; subK = null; grpK = null; h += '<tr class="kl-sec"><td>' + esc(it.sec) + '</td><td colspan="13">' + esc(it.secName || "") + "</td></tr>"; }
      var sk = (it.sub || "") + "||" + (it.subName || "");
      if (it.subName && sk !== subK) { subK = sk; grpK = null; h += '<tr class="kl-sub"><td>' + esc(it.sub || "") + '</td><td colspan="13">' + esc(it.subName) + "</td></tr>"; }
      var gk = String(it.group || "").trim();
      if (gk !== grpK) {
        grpK = gk;
        if (gk) {
          var gKey = it.sec + "||" + (it.sub || "") + "||" + gk;
          h += '<tr class="kl-grp"><td colspan="14"><div class="kl-grp__row"><span>▸ ' + esc(gk) + '</span>' +
            (ed ? '<button type="button" class="btn btn--sm" data-k-act="markgrp" data-k="' + esc(gKey) + '">Tandai kelompok minggu ini</button>' : "") + '</div></td></tr>';
        }
      }
      var pl = planOf(it), s = sum(pl), wv = s && pl[wi] > 0 ? (+it.vol || 0) * pl[wi] / s : 0, mk = m.h.marks[it.wbs] || {}, lb = m.lh.by[it.wbs] || {}, cnt = days.filter(function (d) { return mk[d] || lb[d]; }).length;
      var lw = 0; days.forEach(function (d) { lw += lb[d] || 0; });
      var prof = (m.h.profile && m.h.profile[it.wbs]) || "rata";
      var cek = !(pl[wi] > 0) ? (cnt ? badge("warn", "Di luar rencana") : badge("neutral", "—")) : cnt ? badge("ok", "OK") : badge("warn", "Perkiraan");
      var profSel = '<select class="dc-in kl-prof" data-k-f="prof" data-w="' + esc(it.wbs) + '" aria-label="Profil pakai ' + esc(it.wbs) + '"' + (ed ? "" : " disabled") + '>' +
        [["rata", "Rata harian"], ["awal", "Awal tahap"], ["akhir", "Akhir tahap"]].map(function (o) { return '<option value="' + o[0] + '"' + (prof === o[0] ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select>";
      h += "<tr><td>" + esc(it.wbs) + "</td><td>" + esc(nm(it)) + "</td><td>" + esc(it.unit || "") + '</td><td class="num">' + (wv ? q(wv) : "") + '</td><td class="num">' + (lw ? q(lw) : "") + "</td><td>" + profSel + "</td><td>" + cek + "</td>";
      days.forEach(function (d) {
        if (lb[d]) { h += '<td class="ctr"><span class="kl-cell kl-c2 kl-lh" title="Realisasi Laporan Harian: ' + esc(q(lb[d]) + " " + (it.unit || "")) + '">✓</span></td>'; return; }
        var v = mk[d] || 0, lab = v === 2 ? "✓" : v === 1 ? "x" : "";
        h += '<td class="ctr"><button type="button" class="kl-cell kl-c' + v + (isWork(m, d) ? "" : " is-off") + '" data-k-act="cell" data-w="' + esc(it.wbs) + '" data-k="' + d + '"' + (ed ? "" : " disabled") +
          ' aria-label="' + esc(it.wbs + " " + dShort(d) + ": " + (v === 2 ? "selesai" : v === 1 ? "rencana" : "kosong")) + '">' + lab + "</button></td>";
      });
      h += "</tr>";
    });
    return h + "</tbody></table></div></section>";
  }

  /* ---- breakdown material per item AHSP (dikelompokkan 4-level RAB) + konversi kemasan pasar ---- */
  function viewMaterial(m) {
    var tot = {}, ed = canEdit(), list = filterItems(m, m.items);
    var h = delayedBanner(m) + '<section class="panel"><h2>Breakdown material per pekerjaan</h2><p class="muted small">Kebutuhan = volume item × koefisien bahan di AHSP proyek (RAP do/ing bila ada, selain itu AHSP RAB) × (1 + waste lapangan %). Saring per Kategori/Sub Kategori untuk fokus per zona pekerjaan.</p>' +
      catFilterBar(m);
    var noA = 0, sec = null, subK = null, grpK = null;
    if (!list.length) h += '<p class="muted">Tidak ada item RAB yang cocok dengan filter ini.</p>';
    list.forEach(function (it) {
      if (it.sec !== sec) { sec = it.sec; subK = null; grpK = null; h += '<div class="kl-mat-sec">' + esc(it.sec + ". " + (it.secName || "")) + '</div>'; }
      var sk = (it.sub || "") + "||" + (it.subName || "");
      if (it.subName && sk !== subK) { subK = sk; grpK = null; h += '<div class="kl-mat-sub">' + esc((it.sub ? it.sub + ". " : "") + it.subName) + '</div>'; }
      var gk = String(it.group || "").trim();
      if (gk !== grpK) { grpK = gk; if (gk) h += '<div class="kl-mat-grp">▸ ' + esc(gk) + '</div>'; }
      var mp = matPerUnit(m, it), vol = +it.vol || 0;
      var rows = mp.list.map(function (x) {
        var wf = 1 + wastePctOf(m, x) / 100;
        return { code: x.code, name: x.name, unit: x.unit, price: x.price, cat: x.cat, koef: x.koef, qty: x.koef * vol * wf, for: [it.wbs] };
      });
      if (!mp.src) noA++;
      rows.forEach(function (r) { var k = r.code + "|" + r.name, o = tot[k] || (tot[k] = { code: r.code, name: r.name, unit: r.unit, price: r.price, cat: r.cat, qty: 0, for: [] }); o.qty += r.qty; o.for.push(it.wbs); });
      var open = !!st.open[it.wbs];
      h += '<details class="d3-sec kl-item" data-k-det="' + esc(it.wbs) + '"' + (open ? " open" : "") + "><summary><strong>" + esc(it.wbs) + "</strong> " + esc(nm(it)) + ' <span class="muted small">' + q(vol) + " " + esc(it.unit || "") +
        (mp.src ? " · AHSP " + esc(mp.src.code) + " (" + esc((S.AHSP_META[mp.src.set] || {}).short || mp.src.set) + (mp.src.master ? ", master" : "") + ")" : "") + " · " + rows.length + " material</span>" + (mp.src ? "" : " " + badge("warn", "Tanpa AHSP")) + "</summary>";
      if (open) h += rows.length ? '<div class="dc-twrap"><table class="dc-table"><thead><tr><th>Kode</th><th>Material</th><th class="num">Koef / ' + esc(it.unit || "sat") + '</th><th class="num">Kebutuhan</th><th class="num">Harga AHSP</th><th class="num">Jumlah (Rp)</th></tr></thead><tbody>' +
        rows.map(function (r) { return "<tr><td>" + esc(r.code) + "</td><td>" + esc(r.name) + '</td><td class="num">' + nf(r.koef, 4) + '</td><td class="num">' + q(r.qty) + " " + esc(r.unit) + '</td><td class="num">' + nf(r.price) + '</td><td class="num">' + nf(r.qty * r.price) + "</td></tr>"; }).join("") + "</tbody></table></div>" : '<p class="muted small kl-pad">Tidak ada bahan di AHSP item ini.</p>';
      h += "</details>";
    });
    if (noA) h += '<p class="muted small">' + noA + ' item belum punya kode AHSP di RAB, jadi belum ada breakdown materialnya.</p>';
    h += "</section>";

    var list = Object.keys(tot).map(function (k) { return tot[k]; }).sort(function (a, b) { return a.name < b.name ? -1 : 1; });
    var grandBuy = 0;
    h += '<section class="panel"><h2>Kebutuhan material proyek &amp; konversi item pasar</h2><p class="muted small">Merek dari <strong>MAR disetujui</strong> otomatis diprioritaskan pada kemasan pasar. Anda juga dapat mengunci kemasan, menunjuk <strong>Vendor / Toko</strong> (otomatis mengisi dari MAR / riwayat PO), mengatur <strong>Waste %</strong>, dan <strong>Lead time (hari)</strong>.</p>' +
      '<datalist id="kl-vnd-list">' + m.vnd.names.map(function (vn) { return '<option value="' + esc(vn) + '"></option>'; }).join("") + "</datalist>" +
      '<div class="dc-twrap"><table class="dc-table"><thead><tr><th>Kode</th><th>Material (AHSP)</th><th class="num">Total butuh</th><th>Kemasan pasar (satuan beli)</th><th>Vendor / Toko</th><th class="num">Waste %</th><th class="num">Lead (hr)</th><th class="num">Jumlah dibeli</th><th class="num">Belanja riil (Rp)</th></tr></thead><tbody>' +
      (list.length ? list.map(function (x) {
        var opts = buyOptions(m, x), b = buyUnit(m, x, x.qty, x.for), nBuy = b ? Math.ceil(x.qty / b.isi - 1e-9) : Math.ceil(x.qty - 1e-9);
        var cost = buyCost(x.qty, x.price, b, b ? nBuy : null); grandBuy += cost;
        var mar = marFor(m, x, x.for), autoVnd = vendorFor(m, x, x.for), setVnd = (m.h.vendorMap && x.code && m.h.vendorMap[x.code]) || "";
        var marTag = mar ? '<br>' + badge(mar.klienOk ? "ok" : "info", "MAR ✓ " + (mar.merek || mar.no)) : "";
        var curPkg = (m.h.pkg && m.h.pkg[x.code]) || (b ? b.code : "__BASE__");
        var pkgSel = opts.length && ed
          ? '<select class="dc-in kl-pkg" data-k-f="pkg" data-c="' + esc(x.code) + '" aria-label="Kemasan ' + esc(x.name) + '">' +
            opts.map(function (o) { return '<option value="' + esc(o.code) + '"' + (curPkg === o.code ? " selected" : "") + ">" + esc(o.buyUnit) + (o.merek ? " · " + esc(o.merek) : "") + " (isi " + nf(o.isi, 2) + ", Rp " + nf(o.price) + ")</option>"; }).join("") +
            '<option value="__BASE__"' + (curPkg === "__BASE__" ? " selected" : "") + '>Satuan AHSP (' + esc(x.unit) + ")</option></select>"
          : (b ? esc(b.buyUnit) + ' <span class="muted small">' + esc(b.merek || "") + " (isi " + nf(b.isi, 2) + ")</span>" : '<span class="muted">' + esc(x.unit) + "</span>");
        var vIn = ed
          ? '<input type="text" list="kl-vnd-list" class="dc-in kl-vnd" data-k-f="vmap" data-c="' + esc(x.code) + '" value="' + esc(setVnd) + '" placeholder="' + esc(autoVnd) + '" aria-label="Vendor ' + esc(x.name) + '">'
          : esc(autoVnd);
        var wVal = wastePctOf(m, x), lVal = leadFor(m, x);
        var wIn = ed ? '<input type="number" min="0" max="30" step="1" class="dc-in kl-mini" data-k-f="waste" data-c="' + esc(x.code) + '" value="' + wVal + '" aria-label="Waste % ' + esc(x.name) + '">' : wVal + "%";
        var lIn = ed ? '<input type="number" min="0" max="60" step="1" class="dc-in kl-mini" data-k-f="lmap" data-c="' + esc(x.code) + '" value="' + lVal + '" aria-label="Lead time ' + esc(x.name) + '">' : lVal;
        return "<tr><td>" + esc(x.code) + "</td><td>" + esc(x.name) + marTag + '</td><td class="num">' + q(x.qty) + " " + esc(x.unit) + "</td><td>" + pkgSel + "</td><td>" + vIn +
          '</td><td class="num">' + wIn + '</td><td class="num">' + lIn + '</td><td class="num"><strong>' + nBuy + " " + esc(b ? b.buyUnit : x.unit) + '</strong></td><td class="num">' + nf(cost) + "</td></tr>";
      }).join("") : '<tr><td colspan="9" class="dc-empty">Belum ada material (isi kode AHSP di RAB dan panggil AHSP dari master).</td></tr>') +
      (list.length ? '</tbody><tfoot><tr><td colspan="8">Total estimasi belanja riil (kemasan pasar)</td><td class="num"><strong>Rp ' + nf(grandBuy) + "</strong></td></tr></tfoot>" : "</tbody>") +
      "</table></div></section>";
    return h;
  }

  /* ---- ringkasan belanja (carry-over sisa kemasan + lead time + MAR + grouping vendor + MOQ) ---- */
  function buyPlan(m, N, from, pola) {
    var today = S.today(), by = {};
    N.forEach(function (d) {
      Object.keys(d.mats).forEach(function (k) {
        var x = d.mats[k]; if (!(x.qty > 0)) return;
        var lead = leadFor(m, x);
        var bd = addDays(d.date, -lead), late = bd < today && d.date >= today; if (late) bd = today;
        if (pola === "minggu") {
          var mo = addDays(addDays(d.date, -((dow(d.date) + 6) % 7)), -lead);
          late = mo < today && d.date >= today;
          bd = late ? today : mo;
        } else if (pola === "sekali" && from && d.date >= today) {
          var first = addDays(from, -lead);
          late = first < today;
          bd = late ? today : first;
        }
        var g = by[bd] || (by[bd] = { date: bd, mats: {}, late: false }); if (late) g.late = true;
        var o = g.mats[k] || (g.mats[k] = { code: x.code, name: x.name, unit: x.unit, price: x.price, cat: x.cat, qty: 0, lead: lead, use: [], for: [] });
        o.qty += x.qty;
        if (o.use.indexOf(d.date) < 0) o.use.push(d.date);
        x.for.forEach(function (w) { if (o.for.indexOf(w) < 0) o.for.push(w); });
      });
    });

    /* Terapkan carry-over sisa kemasan lintas tanggal beli agar tidak terjadi inflasi pembulatan! */
    var carry = {}, dates = Object.keys(by).sort(), result = [];
    dates.forEach(function (dk) {
      var g = by[dk], outMats = [];
      Object.keys(g.mats).sort().forEach(function (mk) {
        var o = g.mats[mk], prevCarry = carry[mk] || 0;
        var netQty = Math.max(0, o.qty - prevCarry);
        var usedCarry = Math.min(prevCarry, o.qty);
        if (netQty <= 1e-9) {
          carry[mk] = Math.max(0, prevCarry - o.qty);
          return;   // seluruh kebutuhan hari ini sudah tertutup sisa kemasan dari pembelian sebelumnya!
        }
        var b = buyUnit(m, o, netQty, o.for);
        var nBuy = b ? Math.ceil(netQty / b.isi - 1e-9) : null;
        var boughtBase = b ? nBuy * b.isi : netQty;
        var nextCarry = Math.max(0, boughtBase - netQty);
        carry[mk] = nextCarry;
        o.rawQty = o.qty;
        o.qty = netQty;
        o.carryUsed = usedCarry;
        o.carryLeft = nextCarry;
        o.pkg = b;
        o.buyN = nBuy;
        o.buyCost = buyCost(netQty, o.price, b, nBuy);
        o.mar = marFor(m, o, o.for);
        o.vendor = vendorFor(m, o, o.for);
        outMats.push(o);
      });
      if (outMats.length) {
        outMats.sort(function (a, b) { return a.name < b.name ? -1 : 1; });
        result.push({ date: g.date, late: g.late, mats: outMats });
      }
    });
    return result;
  }

  /* Gabungkan daftar belanja per Vendor / Toko agar ongkir & MOQ optimal */
  function groupByVendor(m, plan) {
    var byV = {};
    plan.forEach(function (g) {
      g.mats.forEach(function (x) {
        var v = x.vendor || "Belum ditentukan";
        var vg = byV[v] || (byV[v] = { vendor: v, mats: {}, late: false, minDate: g.date });
        if (g.late) vg.late = true;
        if (g.date < vg.minDate) vg.minDate = g.date;
        var mk = x.code + "|" + x.name;
        var o = vg.mats[mk] || (vg.mats[mk] = { code: x.code, name: x.name, unit: x.unit, price: x.price, cat: x.cat, qty: 0, lead: x.lead, buyDate: g.date, use: [], for: [], mar: x.mar, vendor: v });
        o.qty += x.qty;
        if (g.date < o.buyDate) o.buyDate = g.date;
        x.use.forEach(function (ud) { if (o.use.indexOf(ud) < 0) o.use.push(ud); });
        x.for.forEach(function (w) { if (o.for.indexOf(w) < 0) o.for.push(w); });
      });
    });
    return Object.keys(byV).sort().map(function (vk) {
      var vg = byV[vk], total = 0;
      var mats = Object.keys(vg.mats).map(function (mk) {
        var o = vg.mats[mk];
        o.use.sort();
        var b = buyUnit(m, o, o.qty, o.for);
        var nBuy = b ? Math.ceil(o.qty / b.isi - 1e-9) : null;
        o.pkg = b; o.buyN = nBuy; o.buyCost = buyCost(o.qty, o.price, b, nBuy);
        total += o.buyCost;
        return o;
      }).sort(function (a, b) { return a.buyDate < b.buyDate ? -1 : a.buyDate > b.buyDate ? 1 : a.name < b.name ? -1 : 1; });
      return { vendor: vg.vendor, info: m.vnd.by[normTxt(vg.vendor)] || null, late: vg.late, minDate: vg.minDate, mats: mats, total: total };
    });
  }

  function viewBelanja(m) {
    var today = S.today(), r = projRange(m), from = st.from || (r && today < r.from ? r.from : today), ahead = m.h.ahead, to = addDays(from, ahead - 1), lead = m.h.lead, ed = canEdit();
    var N = needs(m, from, to), DD = deductOrders(m, N, from), pola = m.h.pola || "minggu", plan = buyPlan(m, N, from, pola);
    var groupMode = st.groupBy || m.h.groupBy || "tanggal", moq = Math.max(0, +m.h.moq || 0);
    var h = delayedBanner(m) + '<section class="panel"><h2>Ringkasan belanja material (item pasar)</h2><p class="muted small">Tanggal beli = tanggal dipakai − waktu kirim tiap material. Merek mengikuti <strong>MAR disetujui</strong>, sisa kemasan otomatis dibawa (<em>carry-over</em>), dan dapat dikelompokkan <strong>per Vendor / Toko</strong> dengan peringatan <strong>MOQ kirim</strong>.</p>' +
      '<div class="dc-tools kl-opts"><label>Mulai<input type="date" class="dc-in" data-k-f="from" value="' + esc(from) + '"></label>' +
      '<label>Rentang<select class="dc-in" data-k-f="ahead">' + [[7, "1 minggu"], [14, "2 minggu"], [21, "3 minggu"], [28, "4 minggu"]].map(function (o) { return '<option value="' + o[0] + '"' + (ahead === o[0] ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") +
      (([7, 14, 21, 28].indexOf(ahead) < 0) ? '<option value="' + ahead + '" selected>' + ahead + " hari</option>" : "") + "</select></label>" +
      '<label>Atau hari<input type="number" min="1" max="120" class="dc-in kl-num" data-k-f="aheadN" value="' + ahead + '"' + (ed ? "" : " disabled") + "></label>" +
      '<label>Lead standar (hr)<input type="number" min="0" max="30" class="dc-in kl-num" data-k-f="lead" value="' + lead + '"' + (ed ? "" : " disabled") + "></label>" +
      '<label>Pola beli<select class="dc-in" data-k-f="pola"' + (ed ? "" : " disabled") + ">" + [["hari", "Tiap hari dipakai"], ["minggu", "Sekali seminggu, sebelum minggu pakai"], ["sekali", "Sekaligus di awal rentang"]].map(function (o) { return '<option value="' + o[0] + '"' + (pola === o[0] ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select></label>" +
      '<label>Tampilan<select class="dc-in" data-k-f="groupBy">' + [["tanggal", "Per tanggal beli"], ["vendor", "Per vendor / toko"]].map(function (o) { return '<option value="' + o[0] + '"' + (groupMode === o[0] ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select></label>" +
      '<label>MOQ kirim (Rp)<input type="number" min="0" step="100000" class="dc-in kl-moq" data-k-f="moq" value="' + moq + '"' + (ed ? "" : " disabled") + "></label>" +
      '<button type="button" class="btn btn--sm" data-k-act="print">Cetak / PDF</button></div>' +
      '<p class="small">Periode pakai: <strong>' + esc(dShort(from)) + " – " + esc(dShort(to)) + "</strong>." +
      (DD.n ? " " + DD.n + " material sudah dikurangi " + (DD.nStk ? "stok gudang (STK " + esc(DD.stkDate || "terbaru") + ") &amp; " : "") + "pesanan berjalan (PO/MR)." : " Belum ada stok gudang (STK) atau PO/MR aktif yang memotong kebutuhan.") + "</p>";
    if (plan.length && S.atLeast("Staff")) h += '<div class="dc-tools"><button type="button" class="btn btn--sm btn--primary" data-k-act="mkmr" data-k="' + esc(from) + "|" + esc(to) + '">Buat Permintaan Material (MR) semua item</button><span class="muted small">Setiap baris MR otomatis diisi tanggal perlu masing-masing material &amp; kode DHSP.</span></div>';
    if (!plan.length) return h + '<p class="muted">Tidak ada material yang perlu dibeli pada rentang ini.</p></section>';

    var grand = 0;
    if (groupMode === "vendor") {
      var vgroups = groupByVendor(m, plan);
      vgroups.forEach(function (vg) {
        grand += vg.total;
        var moqBadge = moq > 0 ? (vg.total < moq ? " " + badge("warn", "< MOQ Rp " + nf(moq) + " · gabung belanja") : " " + badge("ok", "≥ MOQ")) : "";
        var contact = vg.info ? [vg.info.pic, vg.info.telp].filter(Boolean).join(" · ") : "";
        h += '<div class="kl-buyday"><div class="kl-vhead"><h3>' + esc(vg.vendor) + (vg.late ? " " + badge("bad", "Ada item terlambat") : "") + moqBadge +
          ' <span class="muted small">· ' + vg.mats.length + " material · Rp " + nf(vg.total) + (contact ? " · " + esc(contact) : "") + "</span></h3>" +
          (S.atLeast("Staff") ? '<button type="button" class="btn btn--sm" data-k-act="mkmrv" data-k="' + esc(from) + "|" + esc(to) + '" data-v="' + esc(vg.vendor) + '">Buat MR vendor ini</button>' : "") + "</div>" +
          '<div class="dc-twrap"><table class="dc-table"><thead><tr><th>Material</th><th class="num">Butuh bersih</th><th>Beli (pasar)</th><th class="num">Belanja riil (Rp)</th><th>Tgl beli / Dipakai</th><th>Untuk WBS</th></tr></thead><tbody>' +
          vg.mats.map(function (x) {
            var b = x.pkg;
            var marTag = x.mar ? '<br>' + badge(x.mar.klienOk ? "ok" : "info", "MAR ✓ " + (x.mar.merek || x.mar.no)) : "";
            return "<tr><td>" + esc(x.code) + " " + esc(x.name) + marTag + '</td><td class="num">' + q(x.qty) + " " + esc(x.unit) + "</td><td><strong>" + (b ? x.buyN + " " + esc(b.buyUnit) : q(x.qty) + " " + esc(x.unit)) + "</strong>" + (b && b.merek ? ' <span class="muted small">' + esc(b.merek) + "</span>" : "") +
              '</td><td class="num">' + nf(x.buyCost) + "</td><td><strong>" + esc(dShort(x.buyDate)) + '</strong><br><span class="muted small">pakai ' + esc(x.use.map(dShort).join(", ")) + " (H−" + x.lead + ")</span></td><td>" + esc(x.for.join(", ")) + "</td></tr>";
          }).join("") + "</tbody></table></div></div>";
      });
    } else {
      plan.forEach(function (g) {
        var t = 0; g.mats.forEach(function (x) { t += x.buyCost; }); grand += t;
        var moqBadge = moq > 0 && t < moq ? " " + badge("warn", "< MOQ Rp " + nf(moq) + " · gabung belanja") : "";
        h += '<div class="kl-buyday"><h3>' + esc(dShort(g.date)) + " " + dt(g.date).getFullYear() + (g.date === today ? " " + badge("warn", "Hari ini") : "") + (g.late ? " " + badge("bad", "Terlambat: segera beli") : "") + moqBadge +
          ' <span class="muted small">· ' + g.mats.length + " material · Rp " + nf(t) + "</span></h3>" +
          '<div class="dc-twrap"><table class="dc-table"><thead><tr><th>Material</th><th>Vendor / Toko</th><th class="num">Butuh bersih</th><th>Beli (pasar)</th><th class="num">Belanja riil (Rp)</th><th>Dipakai (lead)</th><th>Untuk WBS</th></tr></thead><tbody>' +
          g.mats.map(function (x) {
            var b = x.pkg;
            var marTag = x.mar ? '<br>' + badge(x.mar.klienOk ? "ok" : "info", "MAR ✓ " + (x.mar.merek || x.mar.no)) : "";
            var carryNote = x.carryUsed > 1e-4 ? '<br><span class="muted small">−' + q(x.carryUsed) + ' sisa kemarin</span>' : "";
            var leftNote = x.carryLeft > 1e-4 ? '<br><span class="muted small">sisa +' + q(x.carryLeft) + " " + esc(x.unit) + "</span>" : "";
            return "<tr><td>" + esc(x.code) + " " + esc(x.name) + marTag + "</td><td>" + esc(x.vendor || "—") + '</td><td class="num">' + q(x.qty) + " " + esc(x.unit) + carryNote + "</td><td><strong>" + (b ? x.buyN + " " + esc(b.buyUnit) : q(x.qty) + " " + esc(x.unit)) + "</strong>" + (b && b.merek ? ' <span class="muted small">' + esc(b.merek) + "</span>" : "") + leftNote +
              '</td><td class="num">' + nf(x.buyCost) + "</td><td>" + esc(x.use.map(dShort).join(", ")) + ' <span class="muted small">(H−' + x.lead + ")</span></td><td>" + esc(x.for.join(", ")) + "</td></tr>";
          }).join("") + "</tbody></table></div></div>";
      });
    }
    h += '<p class="kl-grand">Total anggaran belanja riil (kemasan pasar): <strong>Rp ' + nf(grand) + "</strong></p>";
    return h + '<p class="muted small">Anggaran dihitung dari jumlah kemasan pasar × harga pasar. Atur vendor langganan per material di tab <em>Breakdown material</em> atau daftarkan di <em>Vendor &amp; Subkon (VND)</em>.</p></section>';
  }

  /* ---- biaya mingguan: RAP rencana vs RAPL nyata ---- */
  function viewBiaya(m) {
    var n = m.weeks.length, P = window.DAPlus, rows = P && P.rapl ? (P.rapl().rows || []) : [];
    var plan = [], planB = [], act = [], actB = [], undated = 0, i;
    for (i = 0; i < n; i++) { plan.push(0); planB.push(0); act.push(0); actB.push(0); }
    m.items.forEach(function (it) {
      var pl = planOf(it), s = sum(pl); if (!s) return;
      var rap = +it.jmlRAP || (+it.hsRAP || 0) * (+it.vol || 0), bh = (+it.hsMaterial || 0) * (+it.vol || 0);
      for (var w = 0; w < n; w++) if (pl[w] > 0) { plan[w] += rap * pl[w] / s; planB[w] += bh * pl[w] / s; }
    });
    var btlTotal = (P && P.btlCalc) ? (+P.btlCalc().btl || 0) : 0;
    var planSum = sum(plan);
    if (btlTotal > 0 && planSum > 0) {
      for (i = 0; i < n; i++) plan[i] += btlTotal * (plan[i] / planSum);
    }
    rows.forEach(function (r) {
      var w = r.date ? weekIdx(m, String(r.date).slice(0, 10)) : -1, v = +r.nilai || 0;
      if (w < 0) { undated += v; return; }
      act[w] += v; if (r.kat === "bahan") actB[w] += v;
    });
    var wNow = weekIdx(m, m.today), h = delayedBanner(m) + '<section class="panel"><h2>Biaya mingguan: RAP rencana vs RAPL nyata</h2>' +
      '<p class="muted small">RAP rencana = nilai RAP tiap item RAB' + (btlTotal > 0 ? " (termasuk BTL proporsional)" : "") + ' dibagi menurut bobot rencana mingguannya. RAPL nyata = biaya dari PO/penerimaan, opname tukang (BYT), mandor, lembur, kas kecil, dan pembayaran lain yang disetujui. Selisih positif = lebih hemat dari rencana.</p>';
    if (!P || !P.rapl) return h + '<p class="muted">Modul RAPL belum termuat.</p></section>';
    h += '<div class="dc-twrap"><table class="dc-table"><thead><tr><th>Minggu</th><th>Tanggal</th><th class="num">RAP rencana</th><th class="num">RAPL nyata</th><th class="num">Selisih</th><th class="num">Bahan rencana</th><th class="num">Bahan nyata</th><th class="num">RAP kumulatif</th><th class="num">RAPL kumulatif</th><th class="num">Selisih kumulatif</th></tr></thead><tbody>';
    var cp = 0, ca = 0;
    for (i = 0; i < n; i++) {
      cp += plan[i]; ca += act[i]; var past = i <= wNow || wNow < 0 && m.weeks[i] && m.weeks[i].start <= m.today, d1 = plan[i] - act[i], dc = cp - ca;
      h += '<tr' + (i === wNow ? ' class="is-today"' : "") + "><td>W" + m.weeks[i].w + (i === wNow ? " " + badge("info", "Minggu ini") : "") + "</td><td>" + esc(dShort(m.weeks[i].start)) + " – " + esc(dShort(m.weeks[i].end)) + '</td><td class="num">' + nf(plan[i]) + '</td><td class="num">' + (act[i] ? nf(act[i]) : past ? "0" : "") +
        '</td><td class="num">' + (past ? (d1 < 0 ? "−" : "") + nf(Math.abs(d1)) : "") + '</td><td class="num">' + nf(planB[i]) + '</td><td class="num">' + (actB[i] ? nf(actB[i]) : "") + '</td><td class="num">' + nf(cp) + '</td><td class="num">' + (past ? nf(ca) : "") +
        '</td><td class="num">' + (past ? (dc < 0 ? badge("bad", "−" + nf(Math.abs(dc))) : nf(dc)) : "") + "</td></tr>";
    }
    h += "</tbody></table></div>";
    if (undated) h += '<p class="muted small">Rp ' + nf(undated) + " biaya nyata tanpa tanggal atau di luar jadwal tidak masuk minggu mana pun.</p>";
    return h + '<p class="muted small">Rincian sumber biaya nyata ada di <a href="' + link("konstruksi/rapl/") + '">RAPL (realisasi biaya)</a>.</p></section>';
  }

  /* 1-klik Buat MR (semua item atau khusus per vendor/toko): tanggal perlu per baris, MAR & kode DHSP */
  function makeMR(from, to, vendorFilter) {
    var K = matsRange(from, to), today = S.today(), m = M(), wi = weekIdx(m, from), per = wi >= 0 ? Math.floor(wi / 2) + 1 : 1;
    var rows = vendorFilter ? K.list.filter(function (x) { return x.vendor === vendorFilter; }) : K.list;
    if (!rows.length) { if (window.DAUI && DAUI.alert) DAUI.alert("Tidak ada kekurangan material pada rentang ini" + (vendorFilter ? " untuk vendor " + vendorFilter : "") + "."); return; }
    var earliestNeed = rows.reduce(function (minD, x) { return x.needDate < minD ? x.needDate : minD; }, rows[0].needDate);
    var items = rows.map(function (x) {
      return {
        kode: x.code || "",
        nama: x.name,
        sat: x.buy ? x.buy.unit : x.unit,
        vol: x.buy ? x.buy.n : Math.ceil(x.qty * 100) / 100,
        wbs: x.for.length === 1 ? x.for[0] : "",
        tgl: x.needDate,
        hargaPasar: x.buy && x.buy.price > 0 ? x.buy.price : 0,
        ket: "Kalender: " + q(x.qty) + " " + x.unit + ", dipakai " + dShort(x.first) + " (H−" + x.lead + ")" + (x.mar ? " · " + x.mar.no + (x.mar.merek ? " (" + x.mar.merek + ")" : "") : (x.buy && x.buy.merek ? " · " + x.buy.merek : "")) + (x.vendor && !vendorFilter ? " · " + x.vendor : "") + (x.for.length > 1 ? " · WBS " + x.for.join(", ") : "")
      };
    });
    var note = "Dari Kalender & material (" + from + " – " + to + (vendorFilter ? " · " + vendorFilter : "") + ")";
    var d = S.docs.create("MR", { data: { date: today, periode: String(per), perlu: earliestNeed, prioritas: earliestNeed < addDays(today, 3) ? "Mendesak" : "Normal", items: items, vendor: vendorFilter || "", sumber: "Kalender " + from + " s.d. " + to + (vendorFilter ? " · Vendor: " + vendorFilter : ""), catatan: vendorFilter ? "Dikelompokkan untuk vendor/toko: " + vendorFilter : "" } },
      { pattern: "MR-{S}-{nnn}", note: note });
    var canD4 = true;
    try { if (window.DAPortal && DAPortal.allowedDecks) canD4 = DAPortal.allowedDecks(S.session()).indexOf("D4") >= 0; } catch (e) {}
    if (!canD4) {
      if (window.DAUI && DAUI.toast) DAUI.toast("Draf MR " + d.no + " berhasil dibuat dan siap ditinjau tim Konstruksi.", "ok");
      if (S.flushPending) S.flushPending().catch(function () {});
      return;
    }
    var go = function () { location.href = S.href("MR", d.id) || link("konstruksi/material/") + "#MR:" + d.id; };
    if (window.DAUI && DAUI.toast) DAUI.toast("MR " + d.no + (vendorFilter ? " (" + vendorFilter + ")" : "") + " dibuat. Membuka halaman Permintaan material…", "ok");
    Promise.race([S.flushPending ? S.flushPending() : Promise.resolve(), new Promise(function (r) { setTimeout(r, 4000); })]).then(go, go);
  }

  function render() {
    if (!root) return;
    var m = M(), e = empty(m), h = tabs();
    if (e) { root.innerHTML = h + e; return; }
    h += st.tab === "mingguan" ? viewMingguan(m) : st.tab === "harian" ? viewHarian(m) : st.tab === "material" ? viewMaterial(m) : st.tab === "belanja" ? viewBelanja(m) : st.tab === "biaya" ? viewBiaya(m) : viewKalender(m);
    root.innerHTML = h;
  }
  function setMark(wbs, d, v) {
    var h = H(), mk = h.marks[wbs] || (h.marks[wbs] = {});
    if (v) mk[d] = v; else delete mk[d];
    if (!Object.keys(mk).length) delete h.marks[wbs];
    return saveH(h);
  }
  function setH(fn) { var h = H(); fn(h); saveH(h); render(); }

  if (root) {
    root.addEventListener("click", function (e) {
      var b = e.target.closest("[data-k-act]"); if (!b) return;
      var a = b.getAttribute("data-k-act"), k = b.getAttribute("data-k");
      if (a === "tab") { st.tab = k; location.hash = k === "kalender" ? "" : k; render(); }
      else if (a === "mon") { var y = +st.month.slice(0, 4), mo = +st.month.slice(5, 7) - 1 + (+k); st.month = iso(new Date(y, mo, 1)).slice(0, 7); render(); }
      else if (a === "today") { st.month = S.today().slice(0, 7); st.day = S.today(); render(); }
      else if (a === "day") { st.day = st.day === k ? "" : k; render(); var p = document.getElementById("kl-day"); if (p) p.scrollIntoView({ behavior: "smooth", block: "nearest" }); }
      else if (a === "wk") { st.week = Math.max(0, st.week + (+k)); render(); }
      else if (a === "print") window.print();
      else if (a === "mkmr" && S.atLeast("Staff")) { var rg = String(k).split("|"); makeMR(rg[0], rg[1]); }
      else if (a === "mkmrv" && S.atLeast("Staff")) { var rgv = String(k).split("|"); makeMR(rgv[0], rgv[1], b.getAttribute("data-v") || ""); }
      else if (!canEdit()) return;
      else if (a === "cell") { var cur = (H().marks[b.getAttribute("data-w")] || {})[k] || 0; setMark(b.getAttribute("data-w"), k, (cur + 1) % 3); render(); }
      else if (a === "done") { var c2 = (H().marks[b.getAttribute("data-w")] || {})[k] || 0; setMark(b.getAttribute("data-w"), k, c2 === 2 ? 1 : 2); render(); }
      else if (a === "markgrp") {
        var m2 = M(), wi2 = st.week, days2 = weekDays(m2, wi2);
        var parts = String(k || "").split("||");
        setH(function (h) {
          m2.items.forEach(function (it) {
            if (it.sec !== parts[0] || (it.sub || "") !== parts[1] || String(it.group || "").trim() !== parts[2]) return;
            var mk = h.marks[it.wbs] || {};
            days2.forEach(function (d) { if (h.workdays.indexOf(dow(d)) >= 0 && !mk[d]) mk[d] = 1; });
            if (Object.keys(mk).length) h.marks[it.wbs] = mk;
          });
        });
      }
      else if (a === "auto" || a === "clear") {
        var m = M(), wi = st.week, days = weekDays(m, wi);
        setH(function (h) {
          m.items.forEach(function (it) {
            var mk = h.marks[it.wbs] || {};
            if (a === "clear") days.forEach(function (d) { if (mk[d] !== 2) delete mk[d]; });
            else if (planOf(it)[wi] > 0 && !days.some(function (d) { return mk[d]; })) days.forEach(function (d) { if (h.workdays.indexOf(dow(d)) >= 0) mk[d] = 1; });
            if (Object.keys(mk).length) h.marks[it.wbs] = mk; else delete h.marks[it.wbs];
          });
        });
      }
    });
    var kqTmr = null;
    root.addEventListener("input", function (e) {
      var t = e.target;
      if (t.getAttribute && t.getAttribute("data-k-f") === "q") {
        st.q = t.value;
        var pos = t.selectionStart;
        clearTimeout(kqTmr);
        kqTmr = setTimeout(function () {
          render();
          var inp = root.querySelector('[data-k-f="q"]');
          if (inp) { inp.focus(); try { inp.setSelectionRange(pos, pos); } catch (err) {} }
        }, 180);
      }
    });
    root.addEventListener("change", function (e) {
      var t = e.target, f = t.getAttribute("data-k-f"); if (!f) return;
      if (f === "sec") { st.sec = t.value; st.sub = ""; render(); }
      else if (f === "sub") { st.sub = t.value; render(); }
      else if (f === "week") { st.week = +t.value; render(); }
      else if (f === "all") { st.all = t.checked; render(); }
      else if (f === "from") { st.from = t.value; render(); }
      else if (f === "groupBy") { var gm = t.value === "vendor" ? "vendor" : "tanggal"; st.groupBy = gm; if (canEdit()) setH(function (h) { h.groupBy = gm; }); else render(); }
      else if (!canEdit()) return;
      else if (f === "ahead" || f === "aheadN") { var v = Math.max(1, Math.min(120, Math.round(+t.value || 14))); setH(function (h) { h.ahead = v; }); }
      else if (f === "pola") { var pv = t.value; setH(function (h) { h.pola = pv; }); }
      else if (f === "lead") { var l = Math.max(0, Math.min(30, Math.round(+t.value || 0))); setH(function (h) { h.lead = l; }); }
      else if (f === "moq") { var mv = Math.max(0, Math.round(+t.value || 0)); setH(function (h) { h.moq = mv; }); }
      else if (f === "wd") { var wd = []; root.querySelectorAll('[data-k-f="wd"]').forEach(function (x) { if (x.checked) wd.push(+x.value); }); setH(function (h) { h.workdays = wd.length ? wd : [1, 2, 3, 4, 5, 6]; }); }
      else if (f === "pkg") { var c = t.getAttribute("data-c"); setH(function (h) { h.pkg[c] = t.value; }); }
      else if (f === "vmap") { var cv = t.getAttribute("data-c"), vv = String(t.value || "").trim(); setH(function (h) { if (vv) h.vendorMap[cv] = vv; else delete h.vendorMap[cv]; }); }
      else if (f === "waste") { var c2 = t.getAttribute("data-c"), wv = Math.max(0, Math.min(30, +t.value || 0)); setH(function (h) { if (wv > 0) h.waste[c2] = wv; else delete h.waste[c2]; }); }
      else if (f === "lmap") { var c3 = t.getAttribute("data-c"), lv = Math.max(0, Math.min(60, Math.round(+t.value || 0))); setH(function (h) { h.leadMap[c3] = lv; }); }
      else if (f === "prof") { var wbs = t.getAttribute("data-w"); setH(function (h) { if (t.value === "rata") delete h.profile[wbs]; else h.profile[wbs] = t.value; }); }
    });
    root.addEventListener("toggle", function (e) { var w = e.target.getAttribute && e.target.getAttribute("data-k-det"); if (w != null) { var was = !!st.open[w]; st.open[w] = e.target.open; if (!was && e.target.open) render(); } }, true);
  }

  /* =====================================================
     Kartu "Minggu ini" di Dashboard proyek
     ===================================================== */
  function renderDash() {
    var el = document.getElementById("pd-kalender"); if (!el) return;
    if (!S.project()) { el.innerHTML = ""; return; }
    var m = M(), today = S.today();
    if (!m.items.some(function (it) { return sum(it.plan) > 0; })) { el.innerHTML = '<section class="panel"><h2>Kalender proyek</h2><p class="muted">Rencana mingguan belum diisi. <a href="' + link("perencanaan/jadwal/") + '">Atur jadwal</a>.</p></section>'; return; }
    var start = addDays(today, -((dow(today) + 6) % 7)), N = needs(m, start, addDays(start, 6));
    var buyN = needs(m, today, addDays(today, 21));
    deductOrders(m, buyN, today);
    var buy = buyPlan(m, buyN, null, m.h.pola || "minggu").filter(function (g) { return g.date <= addDays(today, 6); });
    var h = '<section class="panel kl-dash"><h2>Kalender proyek · minggu ini</h2>' + delayedBanner(m) + '<div class="kl-strip">' + N.map(function (d) {
      var n = d.works.length, done = d.works.filter(function (w) { return w.st === 2; }).length;
      return '<a class="kl-sday' + (d.date === today ? " is-today" : "") + '" href="' + link("perencanaan/kalender/") + '#hari=' + d.date + '"><span class="kl-num">' + esc(dShort(d.date)) + "</span><span>" + (n ? n + " pekerjaan" : "—") + "</span>" + (n ? '<span class="muted small">' + done + " selesai</span>" : "") + "</a>";
    }).join("") + "</div>" +
      '<p class="small">' + (buy.length ? "Belanja 7 hari ke depan: " + buy.map(function (g) { return "<strong>" + esc(dShort(g.date)) + "</strong> " + g.mats.length + " material"; }).join(" · ") : "Tidak ada belanja material 7 hari ke depan.") + "</p>" +
      '<p><a class="btn btn--sm" href="' + link("perencanaan/kalender/") + '">Buka kalender</a> <a class="btn btn--sm" href="' + link("perencanaan/kalender/") + '#belanja">Ringkasan belanja</a></p></section>';
    el.innerHTML = h;
  }

  function start() {
    var hs = (location.hash || "").slice(1), mm = /^hari=(\d{4}-\d{2}-\d{2})$/.exec(hs);
    if (mm) { st.day = mm[1]; st.month = mm[1].slice(0, 7); }
    else if (["mingguan", "harian", "material", "belanja", "biaya"].indexOf(hs) >= 0) st.tab = hs;
    render(); renderDash();
  }
  var later = (function () { var t; return function () { clearTimeout(t); t = setTimeout(function () { render(); renderDash(); }, 120); }; })();
  S.on("data", later); S.on("lib", later); S.on("docs", function (d) { if (!d || !d.type || ["LH", "PO", "MR", "PNR", "STK", "BYR", "BYT", "MDR", "LBR", "UPH", "ABS", "KAS", "RPL", "MAR", "VND"].indexOf(d.type) >= 0) later(); });
  if (S.ready) S.ready().then(start, start); else start();

  /* Kebutuhan material satu rentang (dipakai MR auto-fill & 1-klik Buat MR):
     sudah dikurangi STK (stok gudang) + PO/MR aktif, lengkap dengan kode DHSP, MAR, vendor, lead time & needDate */
  function matsRange(from, to, excludeId) {
    var m = M(), today = S.today(), N = needs(m, from, to), agg = {}, noA = {}, D = deductOrders(m, N, from, excludeId);
    N.forEach(function (day) {
      day.works.forEach(function (w) { if (!ahspOf(m, w.it)) noA[w.it.wbs] = 1; });
      Object.keys(day.mats).forEach(function (k) {
        var x = day.mats[k], o = agg[k] || (agg[k] = { code: x.code, name: x.name, unit: x.unit, price: x.price, cat: x.cat, qty: 0, first: day.date, for: [] });
        o.qty += x.qty;
        x.for.forEach(function (w) { if (o.for.indexOf(w) < 0) o.for.push(w); });
      });
    });
    var list = Object.keys(agg).map(function (k) {
      var o = agg[k], b = buyUnit(m, o, o.qty, o.for), ld = leadFor(m, o);
      var nd = addDays(o.first, -ld); if (nd < today) nd = today;
      o.lead = ld;
      o.needDate = nd;
      o.mar = marFor(m, o, o.for);
      o.vendor = vendorFor(m, o, o.for);
      o.buy = b ? { code: b.code, unit: b.buyUnit, n: Math.ceil(o.qty / b.isi - 1e-9), isi: b.isi, price: +b.price || 0, merek: b.merek || "" } : null;
      return o;
    })
      .filter(function (o) { return o.qty > 0; })
      .sort(function (a, b) { return a.needDate < b.needDate ? -1 : a.needDate > b.needDate ? 1 : a.name < b.name ? -1 : 1; });
    return { list: list, noAhsp: Object.keys(noA).length, lead: m.h.lead, dikurangi: D.n, dikurangiStok: D.nStk, delayed: delayedItems(m).length };
  }

  window.DAKalender = { needs: function (from, to) { return needs(M(), from, to); }, mats: matsRange, render: render };
})();
