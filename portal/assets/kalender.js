/* Perencanaan › Kalender & material (perencanaan/kalender/) + kartu "Minggu ini" di Dashboard proyek.
   Alur mengikuti BoQ LEIS: rencana MINGGUAN per item RAB (Jadwal & Kurva S, it.plan) → jadwal HARIAN (tanda x per hari,
   kolom HARI KERJA dan CEK JADWAL) → checklist selesai per hari → breakdown material dari AHSP proyek per tanggal →
   ringkasan belanja (tanggal harus dibeli = tanggal dipakai − waktu kirim) untuk 1–2 minggu ke depan, dalam satuan beli riil.
   Data harian disimpan di data proyek "harian": { marks: {wbs: {tanggal: 1 rencana | 2 selesai}}, lead, ahead, workdays }.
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

  /* ---------------- model ---------------- */
  function H() {
    var h = S.data("harian") || {};
    h.marks = h.marks || {}; h.lead = h.lead == null ? 1 : +h.lead; h.ahead = +h.ahead || 14; h.workdays = h.workdays || [1, 2, 3, 4, 5, 6];
    return h;
  }
  function canEdit() { return S.atLeast("Staff"); }
  function M() {   // model proyek aktif, dihitung sekali per render
    var p = S.project() || {}, weeks = S.data("weeks") || [], rab = S.data("rab") || [], items = C.rabItems(rab), h = H();
    var hg = S.harga(), sets = {}, riil = ((S.lib("material:riil") || {}).items) || [];
    (S.PSETS || ["PUPR", "DKI", "RABSENDIRI", "DOING", "PROYEK"]).forEach(function (k) { sets[k] = S.ahsp(k) || {}; });   // termasuk kategori AHSP tambahan
    // Master AHSP (bila sudah dimuat di halaman ini): cadangan untuk item RAB yang analisanya belum dipanggil ke proyek.
    var master = {};
    (S.PSETS || []).filter(function (k) { return k !== "PROYEK" && k !== "RABSENDIRI"; }).forEach(function (k) { master[k] = S.libLoaded && S.libLoaded("ahsp:" + k) && S.masterAhsp ? (S.masterAhsp(k) || {}) : {}; });
    var byRef = {}; riil.forEach(function (r) { if (r.ref) (byRef[r.ref] = byRef[r.ref] || []).push(r); });
    return { p: p, weeks: weeks, items: items, h: h, hg: hg, sets: sets, master: master, byRef: byRef, mat: {}, lh: lhMap(), today: S.today(), fut: {} };
  }
  /* Realisasi harian dari Laporan Harian (LH diajukan/diperiksa/disetujui): {by: {wbs: {tanggal: vol}}, tot: {wbs: vol}, n: jumlah LH} */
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
  /* volume pekerjaan item pada tanggal d. est = true bila minggu itu belum dijadwalkan harian (dibagi rata ke hari kerja). */
  function dayVol(m, it, d) {
    var lv = (m.lh.by[it.wbs] || {})[d];
    if (lv) return { vol: lv, est: false, st: 2, lh: true };   // hari dengan LH = realisasi (selesai), volume dari LH
    var r = planVol(m, it, d); if (!r) return null;
    var done = m.lh.tot[it.wbs] || 0, vol = +it.vol || 0;
    if (done > 0 && d >= m.today) {   // item sudah berjalan: sisa volume dibagi ke rencana mulai hari ini
      if (done >= vol * 0.999) return null;
      var f = futPlan(m, it); if (f > 0) r.vol = r.vol * (vol - done) / f;
    }
    return r;
  }
  function futPlan(m, it) {   // total volume rencana item dari hari ini sampai akhir jadwal
    if (m.fut[it.wbs] != null) return m.fut[it.wbs];
    var t = 0, last = m.weeks.length ? m.weeks[m.weeks.length - 1].end : m.today;
    for (var d = m.today; d <= last; d = addDays(d, 1)) { var x = planVol(m, it, d); if (x) t += x.vol; }
    return (m.fut[it.wbs] = t);
  }
  function planVol(m, it, d) {
    var i = weekIdx(m, d); if (i < 0) return null;
    var pl = planOf(it), s = sum(pl); if (!s || !(pl[i] > 0)) return null;
    var wv = (+it.vol || 0) * pl[i] / s, mk = marksIn(m, it, i), mark = (m.h.marks[it.wbs] || {})[d];
    if (mk.length) return mark ? { vol: wv / mk.length, est: false, st: mark } : null;
    var wd = weekDays(m, i).filter(function (x) { return isWork(m, x); });
    return wd.indexOf(d) >= 0 ? { vol: wv / wd.length, est: true, st: 0 } : null;
  }
  /* AHSP item: RAP do/ing (biaya pelaksanaan) bila ada di proyek, selain itu AHSP RAB-nya.
     Bila analisanya belum dipanggil ke proyek, pakai master: RAP do/ing pasangannya dulu
     (kode sama untuk PUPR, awalan JKT- untuk AHSP Jakarta), lalu AHSP RAB master. */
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
  /* material per 1 satuan pekerjaan, termasuk urai pekerjaan penunjang (HSP.n → analisa tertaut) */
  function matPerUnit(m, it) {
    var k = it.wbs; if (m.mat[k]) return m.mat[k];
    var x = ahspOf(m, it), out = {};
    function walk(a, mult, depth, A) {
      (a.groups || []).forEach(function (g) {
        if (C.dhspGroup(g.name) !== "bahan") return;
        (g.rows || []).forEach(function (r) {
          var kf = (+r.koef || 0) * mult; if (!kf) return;
          if (r.link && A[r.link] && depth < 4) { walk(A[r.link], kf, depth + 1, A); return; }
          var hit = C.dhspFind(r.code, r.name, "bahan", m.hg), key = r.code + "|" + String(r.name || "").trim().toLowerCase();
          var o = out[key] || (out[key] = { code: r.code, name: hit ? hit.name : r.name, unit: (hit && hit.unit) || r.unit || "", koef: 0, price: hit ? +hit.price || 0 : +r.price || 0, cat: hit && hit.cat || "" });
          o.koef += kf;
        });
      });
    }
    if (x) walk(x.a, 1, 0, x.A);
    var list = Object.keys(out).map(function (key) { return out[key]; }).sort(function (a, b) { return a.name < b.name ? -1 : 1; });
    m.mat[k] = { src: x, list: list };
    return m.mat[k];
  }
  /* satuan beli riil (DA_05): pilih kemasan dengan satuan dasar sama */
  function buyUnit(m, mat) {
    var c = (m.byRef[mat.code] || []).filter(function (r) { return String(r.baseUnit || "").toLowerCase().replace("³", "3") === String(mat.unit || "").toLowerCase().replace("³", "3"); });
    if (!c.length) return null;
    c.sort(function (a, b) { return (a.price / a.isi) - (b.price / b.isi); });
    return c[0];
  }
  /* kebutuhan material harian: [{date, works:[{it, vol, est, st}], mats:{key:{...qty}}}] */
  function needs(m, from, to) {
    var out = [];
    for (var d = from; d <= to; d = addDays(d, 1)) {
      var day = { date: d, works: [], mats: {} };
      m.items.forEach(function (it) {
        var v = dayVol(m, it, d); if (!v || !v.vol) return;
        day.works.push({ it: it, vol: v.vol, est: v.est, st: v.st, lh: !!v.lh });
        matPerUnit(m, it).list.forEach(function (x) {
          var key = x.code + "|" + x.name, o = day.mats[key] || (day.mats[key] = { code: x.code, name: x.name, unit: x.unit, price: x.price, cat: x.cat, qty: 0, for: [] });
          o.qty += x.koef * v.vol; if (o.for.indexOf(it.wbs) < 0) o.for.push(it.wbs);
        });
      });
      out.push(day);
    }
    return out;
  }
  /* pesanan yang sudah berjalan: PO (diajukan s.d. dibayar) + MR aktif yang belum dijadikan PO. {nama kecil: [{sat, vol}]} */
  var ORDST = ["diajukan", "diperiksa", "disetujui", "dibayar"];
  function orders(excludeId) {
    var by = {}, poMr = {};
    function add(r, dt0) { var k = String(r.nama || "").trim().toLowerCase(); if (!k || !(+r.vol > 0)) return; (by[k] = by[k] || []).push({ sat: String(r.sat || ""), vol: +r.vol, date: String(r.tgl || dt0 || "").slice(0, 10) }); }
    try {
      S.docs.list({ type: "PO" }).forEach(function (po) { if (ORDST.indexOf(po.status) < 0) return; if (po.data && po.data.mr) poMr[po.data.mr] = 1; var pd = (po.data || {}).kirim || (po.data || {}).date; ((po.data || {}).items || []).forEach(function (r) { add(r, pd); }); });
      S.docs.list({ type: "MR" }).forEach(function (mr) { if (mr.id === excludeId || poMr[mr.id] || ORDST.indexOf(mr.status) < 0) return; var md = (mr.data || {}).perlu || (mr.data || {}).date; ((mr.data || {}).items || []).forEach(function (r) { add(r, md); }); });
    } catch (e) {}
    return by;
  }
  function unitEq(a, b) { return String(a || "").toLowerCase().replace("³", "3").replace(/\s+/g, "") === String(b || "").toLowerCase().replace("³", "3").replace(/\s+/g, ""); }
  function orderedBase(m, x, O, from) {   // volume pesanan dalam satuan AHSP material x (satuan beli dikonversi lewat material riil): {early: sebelum from, late: from dst.}
    var L = O[String(x.name || "").trim().toLowerCase()] || [], b = buyUnit(m, x), t = { early: 0, late: 0 };
    L.forEach(function (o) { var v = unitEq(o.sat, x.unit) || !o.sat ? o.vol : b && unitEq(o.sat, b.buyUnit) ? o.vol * b.isi : 0; if (o.date && o.date < from) t.early += v; else t.late += v; });
    return t;
  }
  /* kurangi kebutuhan harian N (mulai from) dengan pesanan yang belum terpakai. Pesanan bertanggal (perlu/kirim) sebelum from dianggap
     dipakai dulu untuk kebutuhan sejak awal jadwal sampai sebelum from; pesanan bertanggal from atau sesudahnya utuh untuk rentang ini.
     Mengubah N di tempat (urut tanggal). Mengembalikan {ded: {kunci: qty}, n: jumlah material terpotong}. */
  function deductOrders(m, N, from, excludeId) {
    var O = orders(excludeId), out = { ded: {}, n: 0 }; if (!Object.keys(O).length || !N.length) return out;
    var r = projRange(m), before = {}, cov = {};
    if (r && from > r.from) needs(m, r.from, addDays(from, -1)).forEach(function (d) { Object.keys(d.mats).forEach(function (k) { before[k] = (before[k] || 0) + d.mats[k].qty; }); });
    N.forEach(function (d) {
      Object.keys(d.mats).forEach(function (k) {
        var x = d.mats[k];
        if (cov[k] == null) { var ob = orderedBase(m, x, O, from); cov[k] = Math.max(0, ob.early - (before[k] || 0)) + ob.late; }
        var c = Math.min(cov[k], x.qty); if (!(c > 0)) return;
        x.qty -= c; cov[k] -= c; if (!out.ded[k]) out.n++; out.ded[k] = (out.ded[k] || 0) + c;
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
  var st = { tab: "kalender", month: "", day: "", week: 0, all: false, from: "", open: {} };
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
    var h = '<section class="panel"><div class="kl-head"><button type="button" class="btn btn--sm" data-k-act="mon" data-k="-1" aria-label="Bulan sebelumnya">←</button><h2>' + BULAN[mo] + " " + y + '</h2><button type="button" class="btn btn--sm" data-k-act="mon" data-k="1" aria-label="Bulan berikutnya">→</button>' +
      '<button type="button" class="btn btn--sm btn--ghost" data-k-act="today">Hari ini</button></div>' +
      '<p class="muted small">Tiap tanggal menampilkan pekerjaan terjadwal (● rencana, ✓ selesai menurut Laporan Harian atau tanda manual, ○ perkiraan dari rencana mingguan) dan tanda 🛒 bila ada material yang harus dibeli. Pilih tanggal untuk melihat rincian pekerjaan dan materialnya.</p>' +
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
    h += '<h3>Pekerjaan</h3><div class="dc-twrap"><table class="dc-table"><thead><tr><th>WBS</th><th>Uraian</th><th class="num">Volume hari ini</th><th>Status</th>' + (ed ? "<th></th>" : "") + "</tr></thead><tbody>";
    x.works.forEach(function (w) {
      var s = w.lh ? badge("ok", "Realisasi LH") : w.st === 2 ? badge("ok", "Selesai") : w.est ? badge("neutral", "Perkiraan (belum dijadwalkan harian)") : badge("info", "Rencana");
      h += "<tr><td>" + esc(w.it.wbs) + "</td><td>" + esc(nm(w.it)) + '</td><td class="num">' + q(w.vol) + " " + esc(w.it.unit || "") + "</td><td>" + s + "</td>" +
        (ed ? '<td class="mi-ops">' + (w.lh ? '<span class="muted small">dari LH</span>' : '<button type="button" class="btn btn--sm' + (w.st === 2 ? "" : " btn--primary") + '" data-k-act="done" data-w="' + esc(w.it.wbs) + '" data-k="' + d + '">' + (w.st === 2 ? "Batalkan selesai" : "Tandai selesai") + "</button>") + "</td>" : "") + "</tr>";
    });
    h += "</tbody></table></div>";
    var mats = Object.keys(x.mats).map(function (k) { return x.mats[k]; }).sort(function (a, b) { return a.name < b.name ? -1 : 1; });
    h += "<h3>Material yang dipakai</h3>" + (mats.length ? matTable(m, mats, true) : '<p class="muted">Pekerjaan hari ini belum terhubung ke AHSP berisi bahan (isi kode AHSP di RAB).</p>');
    return h + "</section>";
  }
  function matTable(m, mats, withFor) {
    var tot = 0, h = '<div class="dc-twrap"><table class="dc-table"><thead><tr><th>Kode</th><th>Material</th><th class="num">Kebutuhan</th><th>Satuan beli</th><th class="num">Harga</th><th class="num">Jumlah (Rp)</th>' + (withFor ? "<th>Untuk WBS</th>" : "") + "</tr></thead><tbody>";
    mats.forEach(function (x) {
      var b = buyUnit(m, x), amt = x.qty * x.price; tot += amt;
      h += "<tr><td>" + esc(x.code) + "</td><td>" + esc(x.name) + '</td><td class="num">' + q(x.qty) + " " + esc(x.unit) + "</td><td>" + (b ? Math.ceil(x.qty / b.isi - 1e-9) + " " + esc(b.buyUnit) : '<span class="muted">' + esc(x.unit) + "</span>") +
        '</td><td class="num">' + nf(x.price) + '</td><td class="num">' + nf(amt) + "</td>" + (withFor ? "<td>" + esc(x.for.join(", ")) + "</td>" : "") + "</tr>";
    });
    return h + '</tbody><tfoot><tr><td colspan="5">Jumlah</td><td class="num">' + nf(tot) + "</td>" + (withFor ? "<td></td>" : "") + "</tr></tfoot></table></div>";
  }

  /* ---- jadwal mingguan (format LEIS: MULAI, SELESAI, DURASI, W1..Wn) ---- */
  function viewMingguan(m) {
    var n = m.weeks.length, h = '<section class="panel"><h2>Jadwal pelaksanaan pekerjaan (mingguan)</h2><p class="muted small">Dari rencana mingguan di <a href="' + link("perencanaan/jadwal/") + '">Jadwal &amp; Kurva S</a>. Ubah bobot per minggu di sana; jadwal harian mengikuti minggu yang terisi.</p>' +
      '<div class="dc-twrap"><table class="dc-table kl-gantt"><thead><tr><th>WBS</th><th>Uraian pekerjaan</th><th>Sat</th><th class="num">Volume</th><th class="num">Bobot %</th><th class="num">Mulai</th><th class="num">Selesai</th><th class="num">Durasi (mg)</th>' +
      m.weeks.map(function (w) { return '<th class="num" title="' + esc(w.start) + '">W' + w.w + "</th>"; }).join("") + "</tr></thead><tbody>";
    var sec = null;
    m.items.forEach(function (it) {
      if (it.sec !== sec) { sec = it.sec; h += '<tr class="kl-sec"><td>' + esc(it.sec) + '</td><td colspan="' + (7 + n) + '">' + esc(it.secName || "") + "</td></tr>"; }
      var pw = plannedWeeks(it), pl = planOf(it), s = sum(pl), b = it.bobotCalc || 0;
      h += "<tr><td>" + esc(it.wbs) + "</td><td>" + esc(nm(it)) + "</td><td>" + esc(it.unit || "") + '</td><td class="num">' + q(+it.vol || 0) + '</td><td class="num">' + nf(b, 3) + '</td><td class="num">' + (pw.length ? pw[0] + 1 : "") + '</td><td class="num">' + (pw.length ? pw[pw.length - 1] + 1 : "") + '</td><td class="num">' + (pw.length ? pw[pw.length - 1] - pw[0] + 1 : "") + "</td>";
      for (var i = 0; i < n; i++) h += '<td class="num' + (pl[i] > 0 ? " kl-on" : "") + '">' + (pl[i] > 0 ? nf(b * pl[i] / s, 2) : "") + "</td>";
      h += "</tr>";
    });
    return h + "</tbody></table></div></section>";
  }

  /* ---- jadwal harian (format LEIS: HARI KERJA, CEK JADWAL, x per hari) ---- */
  function viewHarian(m) {
    var n = m.weeks.length; if (!n) return "";
    var today = S.today(), wi = st.week || Math.max(0, weekIdx(m, today)) || 0; if (wi >= n) wi = n - 1; st.week = wi;
    var days = weekDays(m, wi), ed = canEdit(), w = m.weeks[wi];
    var list = m.items.filter(function (it) { var lb = m.lh.by[it.wbs] || {}; return st.all || planOf(it)[wi] > 0 || marksIn(m, it, wi).length || days.some(function (d) { return lb[d]; }); });
    var h = '<section class="panel"><h2>Jadwal harian · minggu ke-' + (wi + 1) + ' <span class="muted small">(' + esc(dShort(w.start)) + " – " + esc(dShort(w.end)) + ")</span></h2>" +
      '<div class="dc-tools"><button type="button" class="btn btn--sm" data-k-act="wk" data-k="-1"' + (wi ? "" : " disabled") + '>← Minggu sebelumnya</button><select class="dc-in" data-k-f="week" aria-label="Pilih minggu">' +
      m.weeks.map(function (x, i) { return '<option value="' + i + '"' + (i === wi ? " selected" : "") + ">W" + x.w + " · " + esc(dShort(x.start)) + "</option>"; }).join("") + '</select><button type="button" class="btn btn--sm" data-k-act="wk" data-k="1"' + (wi < n - 1 ? "" : " disabled") + ">Minggu berikutnya →</button>" +
      '<label class="mi-chk"><input type="checkbox" data-k-f="all"' + (st.all ? " checked" : "") + "> Tampilkan semua item</label></div>" +
      '<p class="muted small">Atur mingguan dulu, lalu tandai hari kerjanya di sini. Ketuk sel: kosong → <strong>x</strong> (rencana) → <strong>✓</strong> (selesai) → kosong. Item yang belum diberi tanda memakai perkiraan (dibagi rata ke hari kerja minggu itu) untuk kebutuhan material. Hari yang sudah ada <strong>Laporan Harian</strong> otomatis bertanda ✓ dengan volume LH; sisa volume item dibagi ke rencana mulai hari ini.</p>';
    if (ed) h += '<div class="dc-tools"><button type="button" class="btn btn--sm btn--primary" data-k-act="auto">Isi otomatis minggu ini (hari kerja)</button><button type="button" class="btn btn--sm" data-k-act="clear">Kosongkan tanda minggu ini</button>' +
      '<span class="muted small">Hari kerja: ' + [1, 2, 3, 4, 5, 6, 0].map(function (k) { return '<label class="kl-wd"><input type="checkbox" data-k-f="wd" value="' + k + '"' + (m.h.workdays.indexOf(k) >= 0 ? " checked" : "") + "> " + DOW[k] + "</label>"; }).join("") + "</span></div>";
    h += '<div class="dc-twrap"><table class="dc-table kl-daily"><thead><tr><th>WBS</th><th>Uraian pekerjaan</th><th>Sat</th><th class="num">Volume minggu ini</th><th class="num">Realisasi LH</th><th class="num">Hari kerja</th><th>Cek jadwal</th>' +
      days.map(function (d) { return '<th class="ctr' + (d === today ? " is-today" : "") + '">' + DOW[dow(d)] + "<br>" + dt(d).getDate() + "</th>"; }).join("") + "</tr></thead><tbody>";
    if (!list.length) h += '<tr><td colspan="14" class="dc-empty">Tidak ada pekerjaan yang direncanakan minggu ini.</td></tr>';
    list.forEach(function (it) {
      var pl = planOf(it), s = sum(pl), wv = s && pl[wi] > 0 ? (+it.vol || 0) * pl[wi] / s : 0, mk = m.h.marks[it.wbs] || {}, lb = m.lh.by[it.wbs] || {}, cnt = days.filter(function (d) { return mk[d] || lb[d]; }).length;
      var lw = 0; days.forEach(function (d) { lw += lb[d] || 0; });
      var cek = !(pl[wi] > 0) ? (cnt ? badge("warn", "Di luar rencana mingguan") : badge("neutral", "Tidak direncanakan")) : cnt ? badge("ok", "OK") : badge("warn", "Belum dijadwalkan");
      h += "<tr><td>" + esc(it.wbs) + "</td><td>" + esc(nm(it)) + "</td><td>" + esc(it.unit || "") + '</td><td class="num">' + (wv ? q(wv) : "") + '</td><td class="num">' + (lw ? q(lw) : "") + '</td><td class="num">' + cnt + "</td><td>" + cek + "</td>";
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

  /* ---- breakdown material per item AHSP + total proyek (format LEIS: KEBUTUHAN MATERIAL) ---- */
  function viewMaterial(m) {
    var tot = {}, h = '<section class="panel"><h2>Breakdown material per pekerjaan</h2><p class="muted small">Kebutuhan = volume item × koefisien bahan di AHSP proyek (RAP do/ing bila ada, selain itu AHSP RAB; bila kode belum ditarik ke proyek, dipakai master data perusahaan), termasuk bahan dari pekerjaan penunjang. Harga dari daftar Bahan, Jasa &amp; Sewa proyek.</p>';
    var noA = 0;
    m.items.forEach(function (it) {
      var mp = matPerUnit(m, it), vol = +it.vol || 0, rows = mp.list.map(function (x) { return { code: x.code, name: x.name, unit: x.unit, price: x.price, koef: x.koef, qty: x.koef * vol, for: [it.wbs] }; });
      if (!mp.src) noA++;
      rows.forEach(function (r) { var k = r.code + "|" + r.name, o = tot[k] || (tot[k] = { code: r.code, name: r.name, unit: r.unit, price: r.price, qty: 0, for: [] }); o.qty += r.qty; o.for.push(it.wbs); });
      var open = !!st.open[it.wbs];
      h += '<details class="d3-sec kl-item" data-k-det="' + esc(it.wbs) + '"' + (open ? " open" : "") + "><summary><strong>" + esc(it.wbs) + "</strong> " + esc(nm(it)) + ' <span class="muted small">' + q(vol) + " " + esc(it.unit || "") +
        (mp.src ? " · AHSP " + esc(mp.src.code) + " (" + esc((S.AHSP_META[mp.src.set] || {}).short || mp.src.set) + (mp.src.master ? ", master" : "") + ")" : "") + " · " + rows.length + " material</span>" + (mp.src ? "" : " " + badge("warn", "Tanpa AHSP")) + "</summary>";
      if (open) h += rows.length ? '<div class="dc-twrap"><table class="dc-table"><thead><tr><th>Kode</th><th>Material</th><th class="num">Koef / ' + esc(it.unit || "sat") + '</th><th class="num">Kebutuhan</th><th class="num">Harga</th><th class="num">Jumlah (Rp)</th></tr></thead><tbody>' +
        rows.map(function (r) { return "<tr><td>" + esc(r.code) + "</td><td>" + esc(r.name) + '</td><td class="num">' + nf(r.koef, 4) + '</td><td class="num">' + q(r.qty) + " " + esc(r.unit) + '</td><td class="num">' + nf(r.price) + '</td><td class="num">' + nf(r.qty * r.price) + "</td></tr>"; }).join("") + "</tbody></table></div>" : '<p class="muted small kl-pad">Tidak ada bahan di AHSP item ini.</p>';
      h += "</details>";
    });
    if (noA) h += '<p class="muted small">' + noA + ' item belum punya kode AHSP di RAB, jadi belum ada breakdown materialnya.</p>';
    h += "</section>";
    var list = Object.keys(tot).map(function (k) { return tot[k]; }).sort(function (a, b) { return a.name < b.name ? -1 : 1; });
    h += '<section class="panel"><h2>Kebutuhan material proyek (satuan beli)</h2><p class="muted small">Total seluruh pekerjaan. Satuan beli dari daftar material riil lapangan (zak, batang, rit); bila tidak ada padanan, dibeli dalam satuan AHSP.</p>' +
      '<div class="dc-twrap"><table class="dc-table"><thead><tr><th>Kode</th><th>Material (sesuai AHSP)</th><th>Sat AHSP</th><th class="num">Total kebutuhan</th><th>Satuan beli (pasar)</th><th class="num">Isi / sat beli</th><th class="num">Jumlah dibeli</th><th class="num">Perkiraan (Rp)</th></tr></thead><tbody>' +
      (list.length ? list.map(function (x) {
        var b = buyUnit(m, x);
        return "<tr><td>" + esc(x.code) + "</td><td>" + esc(x.name) + "</td><td>" + esc(x.unit) + '</td><td class="num">' + q(x.qty) + "</td><td>" + (b ? esc(b.buyUnit) + ' <span class="muted small">' + esc(b.merek || "") + "</span>" : '<span class="muted">' + esc(x.unit) + "</span>") +
          '</td><td class="num">' + (b ? nf(b.isi, 3) : "1") + '</td><td class="num">' + (b ? Math.ceil(x.qty / b.isi - 1e-9) : Math.ceil(x.qty - 1e-9)) + '</td><td class="num">' + nf(x.qty * x.price) + "</td></tr>";
      }).join("") : '<tr><td colspan="8" class="dc-empty">Belum ada material (isi kode AHSP di RAB dan panggil AHSP dari master).</td></tr>') + "</tbody></table></div></section>";
    return h;
  }

  /* ---- ringkasan belanja ---- */
  /* kelompokkan kebutuhan harian per TANGGAL HARUS DIBELI (= tanggal dipakai − waktu kirim; tidak sebelum hari ini) */
  function buyPlan(m, N, from, pola) {
    var lead = Math.max(0, +m.h.lead || 0), today = S.today(), by = {};
    var first = from ? (addDays(from, -lead) < today ? today : addDays(from, -lead)) : today;
    N.forEach(function (d) {
      Object.keys(d.mats).forEach(function (k) {
        var x = d.mats[k]; if (!(x.qty > 0)) return;
        var bd = addDays(d.date, -lead), late = bd < today && d.date >= today; if (late) bd = today;
        if (pola === "minggu") { var mo = addDays(addDays(d.date, -((dow(d.date) + 6) % 7)), -lead); bd = mo < today && d.date >= today ? today : mo; }   // satu kali beli untuk seluruh minggu pakai (Sen–Min)
        else if (pola === "sekali" && from && d.date >= today) bd = first;
        var g = by[bd] || (by[bd] = { date: bd, mats: {}, late: false }); if (late) g.late = true;
        var o = g.mats[k] || (g.mats[k] = { code: x.code, name: x.name, unit: x.unit, price: x.price, qty: 0, use: [], for: [] });
        o.qty += x.qty; if (o.use.indexOf(d.date) < 0) o.use.push(d.date);
        x.for.forEach(function (w) { if (o.for.indexOf(w) < 0) o.for.push(w); });
      });
    });
    return Object.keys(by).sort().map(function (k) { var g = by[k]; g.mats = Object.keys(g.mats).map(function (x) { return g.mats[x]; }).sort(function (a, b) { return a.name < b.name ? -1 : 1; }); return g; });
  }
  function viewBelanja(m) {
    var today = S.today(), r = projRange(m), from = st.from || (r && today < r.from ? r.from : today), ahead = m.h.ahead, to = addDays(from, ahead - 1), lead = m.h.lead, ed = canEdit();
    var N = needs(m, from, to), DD = deductOrders(m, N, from), pola = m.h.pola || "minggu", plan = buyPlan(m, N, from, pola);
    var h = '<section class="panel"><h2>Ringkasan belanja material</h2><p class="muted small">Hari apa harus membeli material apa, sesuai jadwal harian. Tanggal beli = tanggal material dipakai dikurangi waktu kirim, lalu digabung sesuai pola beli. Item yang belum dijadwalkan harian memakai perkiraan dari rencana mingguan.</p>' +
      '<div class="dc-tools kl-opts"><label>Mulai<input type="date" class="dc-in" data-k-f="from" value="' + esc(from) + '"></label>' +
      '<label>Rentang<select class="dc-in" data-k-f="ahead">' + [[7, "1 minggu"], [14, "2 minggu"], [21, "3 minggu"], [28, "4 minggu"]].map(function (o) { return '<option value="' + o[0] + '"' + (ahead === o[0] ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") +
      (([7, 14, 21, 28].indexOf(ahead) < 0) ? '<option value="' + ahead + '" selected>' + ahead + " hari</option>" : "") + "</select></label>" +
      '<label>Atau hari<input type="number" min="1" max="120" class="dc-in kl-num" data-k-f="aheadN" value="' + ahead + '"' + (ed ? "" : " disabled") + "></label>" +
      '<label>Waktu kirim (hari)<input type="number" min="0" max="30" class="dc-in kl-num" data-k-f="lead" value="' + lead + '"' + (ed ? "" : " disabled") + "></label>" +
      '<label>Pola beli<select class="dc-in" data-k-f="pola"' + (ed ? "" : " disabled") + ">" + [["hari", "Tiap hari dipakai"], ["minggu", "Sekali seminggu, sebelum minggu pakai"], ["sekali", "Sekaligus di awal rentang"]].map(function (o) { return '<option value="' + o[0] + '"' + (pola === o[0] ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select></label>" +
      '<button type="button" class="btn btn--sm" data-k-act="print">Cetak / PDF</button></div>' +
      '<p class="small">Periode pakai: <strong>' + esc(dShort(from)) + " – " + esc(dShort(to)) + "</strong>." +
      (DD.n ? " " + DD.n + " material sudah dikurangi pesanan berjalan (PO dan MR yang belum jadi PO)." : " Belum ada pesanan (PO/MR) yang memotong kebutuhan.") + "</p>";
    if (plan.length && S.atLeast("Staff")) h += '<div class="dc-tools"><button type="button" class="btn btn--sm btn--primary" data-k-act="mkmr" data-k="' + esc(from) + "|" + esc(to) + '">Buat Permintaan Material (MR) dari rentang ini</button><span class="muted small">MR berisi kekurangan di atas dalam satuan beli; ajukan dari halaman Permintaan material.</span></div>';
    if (!plan.length) return h + '<p class="muted">Tidak ada material yang perlu dibeli pada rentang ini.</p></section>';
    var grand = 0;
    plan.forEach(function (g) {
      var t = 0; g.mats.forEach(function (x) { t += x.qty * x.price; }); grand += t;
      h += '<div class="kl-buyday"><h3>' + esc(dShort(g.date)) + " " + dt(g.date).getFullYear() + (g.date === today ? " " + badge("warn", "Hari ini") : "") + (g.late ? " " + badge("bad", "Terlambat: segera beli") : "") +
        ' <span class="muted small">· ' + g.mats.length + " material · Rp " + nf(t) + "</span></h3>" +
        '<div class="dc-twrap"><table class="dc-table"><thead><tr><th>Material</th><th class="num">Kebutuhan</th><th>Beli</th><th class="num">Perkiraan (Rp)</th><th>Dipakai</th><th>Untuk WBS</th></tr></thead><tbody>' +
        g.mats.map(function (x) {
          var b = buyUnit(m, x);
          return "<tr><td>" + esc(x.code) + " " + esc(x.name) + '</td><td class="num">' + q(x.qty) + " " + esc(x.unit) + "</td><td><strong>" + (b ? Math.ceil(x.qty / b.isi - 1e-9) + " " + esc(b.buyUnit) : q(x.qty) + " " + esc(x.unit)) + "</strong>" + (b && b.merek ? ' <span class="muted small">' + esc(b.merek) + "</span>" : "") +
            '</td><td class="num">' + nf(x.qty * x.price) + "</td><td>" + esc(x.use.map(dShort).join(", ")) + "</td><td>" + esc(x.for.join(", ")) + "</td></tr>";
        }).join("") + "</tbody></table></div></div>";
    });
    h += '<p class="kl-grand">Total perkiraan belanja: <strong>Rp ' + nf(grand) + "</strong></p>";
    return h + '<p class="muted small">Jumlah beli dibulatkan ke atas per tanggal. Gabungkan pembelian bila toko sama untuk menghemat ongkos kirim.</p></section>';
  }

  /* ---- biaya mingguan: RAP rencana (item RAP × bobot minggu) vs RAPL nyata (dokumen lapangan, menurut tanggal) ---- */
  function viewBiaya(m) {
    var n = m.weeks.length, P = window.DAPlus, rows = P && P.rapl ? (P.rapl().rows || []) : [];
    var plan = [], planB = [], act = [], actB = [], undated = 0, i;
    for (i = 0; i < n; i++) { plan.push(0); planB.push(0); act.push(0); actB.push(0); }
    m.items.forEach(function (it) {
      var pl = planOf(it), s = sum(pl); if (!s) return;
      var rap = +it.jmlRAP || (+it.hsRAP || 0) * (+it.vol || 0), bh = (+it.hsMaterial || 0) * (+it.vol || 0);
      for (var w = 0; w < n; w++) if (pl[w] > 0) { plan[w] += rap * pl[w] / s; planB[w] += bh * pl[w] / s; }
    });
    rows.forEach(function (r) {
      var w = r.date ? weekIdx(m, String(r.date).slice(0, 10)) : -1, v = +r.nilai || 0;
      if (w < 0) { undated += v; return; }
      act[w] += v; if (r.kat === "bahan") actB[w] += v;
    });
    var wNow = weekIdx(m, m.today), h = '<section class="panel"><h2>Biaya mingguan: RAP rencana vs RAPL nyata</h2>' +
      '<p class="muted small">RAP rencana = nilai RAP tiap item RAB dibagi menurut bobot rencana mingguannya (Jadwal &amp; Kurva S). RAPL nyata = biaya dari PO/penerimaan, upah, kas kecil, dan pembayaran lain yang disetujui, dikelompokkan menurut tanggal dokumen. Selisih positif = lebih hemat dari rencana.</p>';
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
  function makeMR(from, to) {
    var K = matsRange(from, to), today = S.today(), m = M(), wi = weekIdx(m, from), per = wi >= 0 ? Math.floor(wi / 2) + 1 : 1;
    if (!K.list.length) { if (window.DAUI && DAUI.alert) DAUI.alert("Tidak ada kekurangan material pada rentang ini."); return; }
    var perlu = addDays(K.list[0].first, -Math.max(0, +m.h.lead || 0)); if (perlu < today) perlu = today;
    var items = K.list.map(function (x) {
      return { nama: x.name, sat: x.buy ? x.buy.unit : x.unit, vol: x.buy ? x.buy.n : Math.ceil(x.qty * 100) / 100, wbs: x.for.length === 1 ? x.for[0] : "", tgl: perlu,
        ket: "Kalender: " + q(x.qty) + " " + x.unit + ", mulai dipakai " + dShort(x.first) + (x.for.length > 1 ? " · WBS " + x.for.join(", ") : "") };
    });
    var d = S.docs.create("MR", { data: { date: today, periode: String(per), perlu: perlu, prioritas: perlu < addDays(today, 3) ? "Mendesak" : "Normal", items: items, sumber: "Kalender " + from + " s.d. " + to } },
      { pattern: "MR-{S}-{nnn}", note: "Dari Kalender & material (" + from + " – " + to + ")" });
    var go = function () { location.href = S.href("MR", d.id) || link("konstruksi/material/") + "#MR:" + d.id; };
    if (window.DAUI && DAUI.toast) DAUI.toast("MR " + d.no + " dibuat. Membuka halaman Permintaan material…", "ok");
    Promise.race([S.flushPending ? S.flushPending() : Promise.resolve(), new Promise(function (r) { setTimeout(r, 4000); })]).then(go, go);   // kirim ke server dulu agar MR tidak hilang saat pindah halaman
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
      else if (!canEdit()) return;
      else if (a === "cell") { var cur = (H().marks[b.getAttribute("data-w")] || {})[k] || 0; setMark(b.getAttribute("data-w"), k, (cur + 1) % 3); render(); }
      else if (a === "done") { var c2 = (H().marks[b.getAttribute("data-w")] || {})[k] || 0; setMark(b.getAttribute("data-w"), k, c2 === 2 ? 1 : 2); render(); }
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
    root.addEventListener("change", function (e) {
      var t = e.target, f = t.getAttribute("data-k-f"); if (!f) return;
      if (f === "week") { st.week = +t.value; render(); }
      else if (f === "all") { st.all = t.checked; render(); }
      else if (f === "from") { st.from = t.value; render(); }
      else if (!canEdit()) return;
      else if (f === "ahead" || f === "aheadN") { var v = Math.max(1, Math.min(120, Math.round(+t.value || 14))); setH(function (h) { h.ahead = v; }); }
      else if (f === "pola") { var pv = t.value; setH(function (h) { h.pola = pv; }); }
      else if (f === "lead") { var l = Math.max(0, Math.min(30, Math.round(+t.value || 0))); setH(function (h) { h.lead = l; }); }
      else if (f === "wd") { var wd = []; root.querySelectorAll('[data-k-f="wd"]').forEach(function (x) { if (x.checked) wd.push(+x.value); }); setH(function (h) { h.workdays = wd.length ? wd : [1, 2, 3, 4, 5, 6]; }); }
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
    var start = addDays(today, -((dow(today) + 6) % 7)), N = needs(m, start, addDays(start, 6)), buy = buyPlan(m, needs(m, today, addDays(today, 6 + m.h.lead)), null, m.h.pola || "minggu").filter(function (g) { return g.date <= addDays(today, 6); });
    var h = '<section class="panel kl-dash"><h2>Kalender proyek · minggu ini</h2><div class="kl-strip">' + N.map(function (d) {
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
  S.on("data", later); S.on("lib", later); S.on("docs", function (d) { if (!d || !d.type || ["LH", "PO", "MR", "PNR", "BYR", "UPH", "ABS", "KAS", "RPL"].indexOf(d.type) >= 0) later(); });
  if (S.ready) S.ready().then(start, start); else start();
  /* kebutuhan material satu rentang, digabung per material (dipakai Permintaan Material/MR di Konstruksi):
     [{code, name, unit, qty, price, first, for:[wbs], buy:{unit, n}|null}] + noAhsp = jumlah item terjadwal tanpa AHSP */
  function matsRange(from, to, excludeId) {
    var m = M(), N = needs(m, from, to), agg = {}, noA = {}, D = deductOrders(m, N, from, excludeId);
    N.forEach(function (day) {
      day.works.forEach(function (w) { if (!ahspOf(m, w.it)) noA[w.it.wbs] = 1; });
      Object.keys(day.mats).forEach(function (k) {
        var x = day.mats[k], o = agg[k] || (agg[k] = { code: x.code, name: x.name, unit: x.unit, price: x.price, cat: x.cat, qty: 0, first: day.date, for: [] });
        o.qty += x.qty; x.for.forEach(function (w) { if (o.for.indexOf(w) < 0) o.for.push(w); });
      });
    });
    var list = Object.keys(agg).map(function (k) { var o = agg[k], b = buyUnit(m, o); o.buy = b ? { unit: b.buyUnit, n: Math.ceil(o.qty / b.isi - 1e-9) } : null; return o; })
      .filter(function (o) { return o.qty > 0; })
      .sort(function (a, b) { return a.first < b.first ? -1 : a.first > b.first ? 1 : a.name < b.name ? -1 : 1; });
    return { list: list, noAhsp: Object.keys(noA).length, lead: m.h.lead, dikurangi: D.n };
  }
  window.DAKalender = { needs: function (from, to) { return needs(M(), from, to); }, mats: matsRange, render: render };
})();
