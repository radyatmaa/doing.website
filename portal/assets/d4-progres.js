/* =========================================================
   do/ing architecture — D4 Konstruksi: progres
   LH Laporan harian · ABS Absensi mingguan · LM Laporan mingguan · LB Laporan bulanan · OPN Opname/BAKP
   + halaman Input lapangan (mobile) + Ringkasan D4.
   Semua memakai DAForms/DAStore/DACalc (berkas inti). Kontrak data: docs/panduan-pengembangan-portal.md §5.
   ========================================================= */
(function () {
  "use strict";
  var S = window.DAStore, DF = window.DAForms, CA = window.DACalc;
  if (!S || !DF || !CA) return;
  var F = S.fmt, esc = F.esc;

  var SUBM = ["diajukan", "diperiksa", "disetujui"];
  var D4TYPES = ["LH", "ABS", "LM", "LB", "OPN", "MR", "LPI", "K3", "NCR", "CCO", "BA"];
  var D4NAMES = { LH: "Laporan harian", ABS: "Absensi mingguan", LM: "Laporan mingguan", LB: "Laporan bulanan", OPN: "Opname / BAKP",
    MR: "Permintaan material", LPI: "Inspeksi", K3: "Keselamatan (K3 / SMKK)", NCR: "NCR", CCO: "Perubahan (CCO)", BA: "Berita acara" };
  var HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
  var BLN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  var CUACA = ["Cerah", "Berawan", "Mendung", "Hujan ringan", "Hujan deras"];
  var HR3 = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];

  /* ---------------- util ---------------- */
  function pad(n, w) { return String(n).padStart(w, "0"); }
  function numv(v) { v = +v; return isFinite(v) ? v : 0; }
  function r2(x) { return Math.round(numv(x) * 100) / 100; }
  function r4(x) { return Math.round(numv(x) * 10000) / 10000; }
  function sum(a) { return (a || []).reduce(function (s, v) { return s + numv(v); }, 0); }
  function d2(iso) { return new Date(iso + "T00:00:00"); }
  function isoOf(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1, 2) + "-" + pad(d.getDate(), 2); }
  function addDays(iso, n) { var d = d2(iso); d.setDate(d.getDate() + n); return isoOf(d); }
  function dayName(iso) { return iso ? HARI[d2(iso).getDay()] : ""; }
  function rangeLabel(a, b) {
    if (!a || !b) return "";
    var x = d2(a), y = d2(b);
    return x.getDate() + " " + BLN[x.getMonth()] + (x.getFullYear() !== y.getFullYear() ? " " + x.getFullYear() : "") + " – " + y.getDate() + " " + BLN[y.getMonth()] + " " + y.getFullYear();
  }
  function weeks() { return S.data("weeks") || []; }
  function weekInfo(w) { return w ? weeks()[w - 1] || null : null; }
  function clean(n) { return String(n || "").replace(/^-\s*/, ""); }
  function byWbs(items) { var m = {}; items.forEach(function (it) { m[it.wbs] = it; }); return m; }
  function planK(it) { var s = sum(it.plan); return s ? it.bobotCalc / s : 0; }
  function planCumItem(it, w) { var p = it.plan || [], k = planK(it), s = 0; for (var j = 0; j < w && j < p.length; j++) s += numv(p[j]) * k; return s; }
  function plural(n, a) { return n + " " + a; }
  function shortCode() { var p = S.project(); return (p && p.short) || "X"; }
  function noOverride(doc, pattern) {
    if (!doc || doc.rev || ["draf", "dikembalikan", undefined].indexOf(doc.status) < 0) return;
    doc.no = pattern.replace("{S}", shortCode());
  }
  function statusDev(dev) {
    return dev >= 0 ? "Sesuai / lebih cepat" : dev >= -5 ? "Terlambat ringan" : "Kritis";
  }
  function statusDevBadge(dev) {
    var k = dev >= 0 ? "ok" : dev >= -5 ? "warn" : "bad";
    return '<span class="badge badge--' + k + '">' + statusDev(dev) + "</span>";
  }
  function signed(v, d) { v = numv(v); return (v > 0 ? "+" : "") + F.num(v, d == null ? 2 : d) + "%"; }

  /* LH yang dihitung (diajukan/diperiksa/disetujui) */
  function lhDocs() { return S.docs.list({ type: "LH", status: SUBM }); }
  function lhVolMap(from, to, excludeId) {
    var m = {};
    lhDocs().forEach(function (d) {
      var dt = d.data.date || "";
      if (excludeId && d.id === excludeId) return;
      if (from && dt < from) return;
      if (to && dt > to) return;
      (d.data.pekerjaan || []).forEach(function (r) { if (r.wbs) m[r.wbs] = (m[r.wbs] || 0) + numv(r.vol); });
    });
    return m;
  }
  function lhInRange(from, to) {
    return lhDocs().filter(function (d) { var dt = d.data.date || ""; return dt >= from && dt <= to; })
      .sort(function (a, b) { return (a.data.date || "").localeCompare(b.data.date || ""); });
  }
  function weekOptions(c) { return (c.weeks || []).map(function (w) { return { value: w.w, label: "Minggu " + w.w + " · " + rangeLabel(w.start, w.end) }; }); }
  function tenagaDefault() {
    var t = (S.data("tukang") || []).filter(function (x) { return x.name && x.name !== String(x.name).toUpperCase() && numv(x.peak) > 0; }).map(function (x) { return x.name; });
    return t.length >= 3 ? t : ["Mandor", "Kepala Tukang", "Tukang Batu", "Tukang Kayu", "Tukang Besi", "Pekerja"];
  }
  function tenagaJenis() {
    var t = (S.data("tukang") || []).map(function (x) { return x.name; }).filter(function (n) { return n && n !== String(n).toUpperCase(); });
    return t.length >= 3 ? t : ["Mandor", "Kepala Tukang", "Tukang Batu", "Tukang Kayu", "Tukang Besi", "Tukang Cat", "Tukang Pipa", "Tukang Listrik", "Pekerja"];
  }
  function volStep(v) { v = numv(v); return v >= 200 ? 10 : v >= 20 ? 1 : v >= 2 ? 0.5 : 0.1; }

  /* tabel gaya laporan (rtable) untuk blok html */
  function rtable(headers, rows, opt) {
    opt = opt || {};
    var h = '<div class="rtable-wrap"><table class="rtable"><thead><tr>' + headers.map(function (x) { return "<th>" + esc(x) + "</th>"; }).join("") +
      '</tr><tr class="colno">' + headers.map(function (_, i) { return "<th>[" + (i + 1) + "]</th>"; }).join("") + "</tr></thead><tbody>";
    rows.forEach(function (r) { h += "<tr>" + r.map(function (c, i) { return '<td class="' + ((opt.num || []).indexOf(i) >= 0 ? "num" : i === 0 && opt.ctr0 ? "ctr" : "") + '">' + c + "</td>"; }).join("") + "</tr>"; });
    if (!rows.length) h += '<tr><td colspan="' + headers.length + '" class="ctr">—</td></tr>';
    h += "</tbody>";
    if (opt.foot) h += "<tfoot><tr>" + opt.foot.map(function (c, i) { return '<td class="' + ((opt.num || []).indexOf(i) >= 0 ? "num" : "") + '">' + c + "</td>"; }).join("") + "</tr></tfoot>";
    return h + "</table></div>";
  }
  function dupMsg(doc, type, test, label) {
    var hit = S.docs.list({ type: type, where: function (x) { return x.id !== doc.id && x.status !== "dikembalikan" && test(x); } })[0];
    return hit ? label + " sudah ada (" + hit.no + ")" : null;
  }
  function sayMsg(msg, title) {
    if (window.DAUI && DAUI.alert) return Promise.resolve(DAUI.alert(msg, title ? { title: title } : {}));
    if (window.DAUI && DAUI.toast) DAUI.toast(msg, "info");
    return Promise.resolve();
  }
  function askMsg(msg, opts) {
    return window.DAUI && DAUI.confirm ? Promise.resolve(DAUI.confirm(msg, opts || {})) : Promise.resolve(false);
  }
  function wbsMatch(a, b) {
    a = String(a || "").trim(); b = String(b || "").trim();
    if (!a || !b) return false;
    return a === b || a.indexOf(b + ".") === 0 || b.indexOf(a + ".") === 0;
  }
  function activeHoldPoints() {
    var lpis = S.docs.list({ type: "LPI" }).filter(function (d) { return d.status !== "dikembalikan"; });
    var ncrs = S.docs.list({ type: "NCR" });
    return lpis.filter(function (d) {
      if (!d.data || d.data.kesimpulan !== "Tahan") return false;
      var linkedNcr = ncrs.filter(function (n) { return n.data && n.data.lpi === d.id; });
      if (linkedNcr.length && linkedNcr.every(function (n) { return /tutup/i.test(String(n.data.statusNcr || "")); })) return false;
      var wList = (d.data.rows || []).map(function (r) { return String(r.wbs || "").trim(); }).filter(Boolean);
      var clearedLater = lpis.some(function (other) {
        if (other.id === d.id || !other.data || other.data.kesimpulan === "Tahan") return false;
        if (SUBM.indexOf(other.status) < 0) return false;
        if ((other.data.date || "") < (d.data.date || "")) return false;
        if ((other.data.date || "") === (d.data.date || "") && (other.seq || 0) <= (d.seq || 0)) return false;
        var ow = (other.data.rows || []).map(function (r) { return String(r.wbs || "").trim(); }).filter(Boolean);
        if (!wList.length) return (other.data.tahap || "") === (d.data.tahap || "");
        return wList.some(function (w1) { return ow.some(function (w2) { return wbsMatch(w1, w2); }); });
      });
      return !clearedLater;
    }).map(function (d) {
      return {
        doc: d,
        tahap: d.data.tahap || "",
        date: d.data.date || "",
        wbsList: (d.data.rows || []).map(function (r) { return String(r.wbs || "").trim(); }).filter(Boolean)
      };
    }).concat(S.docs.list({ type: "HP" }).filter(function (d) {   // hold point terencana (perencanaan/teknik): kunci sampai dilepas
      return d.status !== "dikembalikan" && !(d.status === "disetujui" && d.data && d.data.hasil === "Lolos") && (d.data.wbsList || []).length;
    }).map(function (d) {
      return { doc: d, tahap: d.data.tahap || "Hold point", date: d.data.rencana || "", wbsList: d.data.wbsList.slice() };
    }));
  }
  function holdPointBlocksFor(wbsList) {
    var holds = activeHoldPoints();
    if (!holds.length) return [];
    var arr = (wbsList || []).filter(Boolean);
    return holds.filter(function (h) {
      if (!h.wbsList.length) return true;
      if (!arr.length) return true;
      return arr.some(function (w) { return h.wbsList.some(function (hw) { return wbsMatch(w, hw); }); });
    });
  }
  function holdPointBannerHtml(blocks) {
    if (!blocks || !blocks.length) return "";
    return '<div class="d4-hold" role="alert"><strong>Hold-Point Inspeksi Aktif (Tahan):</strong> Pekerjaan terkait tidak dapat diajukan sampai inspeksi lanjutan atau NCR terkait ditutup.<ul>' +
      blocks.map(function (b) {
        var href = b.doc.type === "HP" ? S.base() + "perencanaan/teknik/#HP:" + b.doc.id : (S.href("LPI", b.doc.id) || "#");
        return '<li><a href="' + esc(href) + '"><strong>' + esc(b.doc.no) + "</strong></a>" + (b.tahap ? " · " + esc(b.tahap) : "") + (b.wbsList.length ? " (WBS: " + esc(b.wbsList.join(", ")) + ")" : "") + (b.date ? " — " + esc(F.dateShort(b.date)) : "") + "</li>";
      }).join("") + "</ul></div>";
  }

  /* =========================================================
     LH — Laporan harian
     ========================================================= */
  var LH = {
    type: "LH", title: "Laporan Harian", reportTitle: "LAPORAN HARIAN", no: "LH-{S}-{nnn}", orientation: "portrait",
    page: "konstruksi/harian/", create: "Staff", approve: { check: "Team Leader", approve: "Head" },
    sign: [["Dibuat oleh", "Pelaksana Lapangan"], ["Diperiksa oleh", "Site Manager"], ["Diketahui oleh", "Head Konstruksi"]],
    intro: "Dibuat pelaksana setiap hari kerja sampai 17.00, diperiksa Site Manager, diketahui Head Konstruksi. Untuk mengisi dari lapangan (HP) pakai halaman Input lapangan.",
    list: [
      { label: "Tanggal", get: function (d) { return esc(dayName(d.data.date) + ", " + F.dateShort(d.data.date)); } },
      { label: "Hari ke", num: true, get: function (d) { return CA.dayOf(d.data.date) || ""; } },
      { label: "Cuaca", get: function (d) { return esc(d.data.cuaca || ""); } },
      { label: "Tenaga", num: true, get: function (d) { return F.num(sum((d.data.tenaga || []).map(function (t) { return t.jumlah; }))); } },
      { label: "Progres hari ini", num: true, get: function (d) { return F.pct(d.data.progresHari, 3); } },
      { label: "Kumulatif", num: true, get: function (d) { return F.pct(d.data.kumReal, 2); } }
    ],
    summary: function (d) { return "Hari ke-" + (CA.dayOf(d.data.date) || "?") + " · " + (d.data.pekerjaan || []).length + " item · " + F.pct(d.data.progresHari, 3); },
    fields: [
      { key: "_holdBanner", type: "html", print: function () { return ""; },
        render: function (doc) {
          var wbs = (doc.data.pekerjaan || []).map(function (r) { return r.wbs; }).filter(Boolean);
          return holdPointBannerHtml(wbs.length ? holdPointBlocksFor(wbs) : activeHoldPoints());
        } },
      { key: "date", label: "Tanggal", type: "date", required: true, meta: true },
      { key: "jamKerja", label: "Jam kerja", type: "text", default: "08.00–16.00", meta: true, placeholder: "08.00–16.00" },
      { key: "jamEfektif", label: "Jam efektif (jam)", type: "number", default: 7, meta: true, min: 0, max: 24 },
      { key: "cuacaPagi", label: "Cuaca pagi", type: "select", options: CUACA, default: "Cerah", meta: true },
      { key: "cuacaSiang", label: "Cuaca siang", type: "select", options: CUACA, default: "Cerah", meta: true },
      { key: "cuacaSore", label: "Cuaca sore", type: "select", options: CUACA, default: "Cerah", meta: true },
      { key: "tenaga", label: "A. Tenaga kerja", type: "table", addLabel: "Tambah jenis tenaga",
        newRow: function () { return { jenis: "", rencana: "", jumlah: 0, ket: "" }; },
        totals: ["rencana", "jumlah", "selisih"],
        columns: [
          { key: "jenis", label: "Jenis tenaga", type: "text", list: function () { return tenagaJenis(); }, width: "34%" },
          { key: "rencana", label: "Rencana (org)", type: "number", min: 0 },
          { key: "jumlah", label: "Hadir (org)", type: "number", min: 0 },
          { key: "selisih", label: "Selisih", type: "computed", format: "number" },
          { key: "ket", label: "Keterangan", type: "text" }
        ] },
      { key: "pekerjaan", label: "B. Pekerjaan dilaksanakan", type: "table", seedLabel: "Isi otomatis (rencana minggu ini)", addLabel: "Tambah item pekerjaan",
        totals: ["bobot"],
        seed: function (doc, c) {
          var w = CA.weekOf(doc.data.date);
          if (!w) return [];
          return c.items.filter(function (it) { return it.plan && numv(it.plan[w - 1]) > 0; }).map(function (it) {
            return { wbs: it.wbs, uraian: clean(it.name), sat: it.unit, volRab: it.vol, lokasi: "", vol: 0 };
          });
        },
        newRow: function () { return { wbs: "", uraian: "", sat: "", volRab: "", lokasi: "", vol: 0 }; },
        columns: [
          { key: "wbs", label: "Kode WBS", type: "wbs", fill: { uraian: "name", sat: "unit", volRab: "vol" }, width: "11%" },
          { key: "uraian", label: "Uraian pekerjaan", type: "text", width: "21%" },
          { key: "sat", label: "Sat", type: "text", width: "5%" },
          { key: "volRab", label: "Vol kontrak", type: "number", readonly: true },
          { key: "lokasi", label: "Lokasi / as", type: "text", width: "12%" },
          { key: "vol", label: "Terpasang hari ini", type: "number", min: 0 },
          { key: "volLalu", label: "Kum. s.d. kemarin", type: "computed", format: "number", decimals: 2 },
          { key: "volKum", label: "Kum. s.d. hari ini", type: "computed", format: "number", decimals: 2 },
          { key: "pct", label: "Progres item %", type: "computed", format: "percent", decimals: 1 },
          { key: "bobot", label: "Bobot hari ini %", type: "computed", format: "percent", decimals: 3 }
        ] },
      { key: "progresHari", label: "Progres proyek hari ini", type: "computed", format: "percent", decimals: 3 },
      { key: "kumReal", label: "Realisasi kumulatif", type: "computed", format: "percent", decimals: 2 },
      { key: "kumRencana", label: "Rencana kumulatif (Kurva S)", type: "computed", format: "percent", decimals: 2 },
      { key: "deviasi", label: "Deviasi", type: "computed", format: "percent", decimals: 2 },
      { key: "material", label: "C. Material masuk", type: "table", addLabel: "Tambah material",
        newRow: function () { return { ref: "", nama: "", sat: "", vol: "", ket: "Baik" }; },
        columns: [
          { key: "ref", label: "No. MR / PO", type: "text", width: "16%" },
          { key: "nama", label: "Material", type: "text", width: "34%" },
          { key: "sat", label: "Sat", type: "text", width: "8%" },
          { key: "vol", label: "Jumlah diterima", type: "number", min: 0 },
          { key: "ket", label: "Kondisi / ket.", type: "text", list: ["Baik", "Rusak", "Kurang"] }
        ] },
      { key: "alat", label: "D. Alat", type: "table", addLabel: "Tambah alat",
        newRow: function () { return { nama: "", jumlah: 1, jam: "", ket: "Baik" }; },
        columns: [
          { key: "nama", label: "Alat", type: "text", width: "40%" },
          { key: "jumlah", label: "Jumlah", type: "number", min: 0 },
          { key: "jam", label: "Jam pakai", type: "number", min: 0 },
          { key: "ket", label: "Kondisi", type: "text", list: ["Baik", "Perlu servis", "Rusak"] }
        ] },
      { key: "kendala", label: "E. Kendala dan RFI", type: "textarea", full: true, printLabel: "E. Kendala dan RFI" },
      { key: "tindakan", label: "Tindakan / usulan", type: "textarea", full: true },
      { key: "toolbox", label: "K3 — toolbox meeting", type: "select", options: ["Ya", "Tidak"], default: "Ya", printLabel: "K3 — Toolbox meeting" },
      { key: "insiden", label: "K3 — insiden / nyaris celaka", type: "text", default: "Nihil", printLabel: "K3 — Insiden / nyaris celaka" },
      { key: "foto", label: "G. Foto progres", type: "photos", printLabel: "G. Foto progres (keterangan = kode WBS + lokasi)" }
    ],
    meta: function (doc, c) {
      var d = doc.data; if (!d.date) return [];
      var n = CA.dayOf(d.date), w = CA.weekOf(d.date), wi = weekInfo(w), tot = ((c.project || {}).weeks || 0) * 7;
      return [["HARI / TANGGAL", dayName(d.date) + ", " + F.date(d.date)], ["HARI KE-", n > 0 ? n + (tot ? " dari " + tot : "") : "—"],
        ["MINGGU KE-", w > 0 ? w + (wi ? " (" + rangeLabel(wi.start, wi.end) + ")" : "") : "—"], ["CUACA", d.cuaca || ""],
        ["JAM KERJA", (d.jamKerja || "") + (d.jamEfektif ? " (efektif " + d.jamEfektif + " jam)" : "")]];
    },
    init: function (doc) { doc.data.tenaga = tenagaDefault().map(function (j) { return { jenis: j, rencana: "", jumlah: 0, ket: "" }; }); },
    compute: function (doc, c) {
      var d = doc.data, parts = [];
      if (d.cuacaPagi) parts.push("Pagi " + String(d.cuacaPagi).toLowerCase());
      if (d.cuacaSiang) parts.push("Siang " + String(d.cuacaSiang).toLowerCase());
      if (d.cuacaSore) parts.push("Sore " + String(d.cuacaSore).toLowerCase());
      d.cuaca = parts.join(" · ");
      (d.tenaga || []).forEach(function (t) { t.selisih = t.rencana === "" || t.rencana == null ? "" : numv(t.jumlah) - numv(t.rencana); });
      var map = byWbs(c.items), lalu = d.date ? lhVolMap(null, addDays(d.date, -1), doc.id) : {}, tot = 0;
      (d.pekerjaan || []).forEach(function (r) {
        var it = map[r.wbs], vl = r.wbs ? numv(lalu[r.wbs]) : 0, v = numv(r.vol);
        if (it && (r.volRab === "" || r.volRab == null)) r.volRab = it.vol;
        var vr = numv(r.volRab);
        r.volLalu = r2(vl); r.volKum = r2(vl + v);
        r.pct = vr ? Math.min(100, (vl + v) / vr * 100) : 0;
        r.bobot = it && vr ? r4(Math.min(v, Math.max(0, vr - vl)) / vr * it.bobotCalc) : 0;
        tot += r.bobot;
      });
      d.progresHari = r4(tot);
      var prev = d.date ? CA.realisasi({ upTo: addDays(d.date, -1) }).total : 0;
      d.kumReal = r4(prev + tot);
      d.kumRencana = d.date ? CA.planCumAt(d.date) : 0;
      d.deviasi = r4(d.kumReal - d.kumRencana);
    },
    validate: function (doc) {
      var m = [], d = doc.data;
      if (!(d.pekerjaan || []).length && !d.kendala) m.push("Pekerjaan (atau isi kendala bila hari itu tidak ada pekerjaan)");
      (d.pekerjaan || []).forEach(function (r, i) { if (!r.wbs) m.push("Kode WBS pada baris pekerjaan " + (i + 1)); });
      var blocks = holdPointBlocksFor((d.pekerjaan || []).filter(function (r) { return numv(r.vol) > 0; }).map(function (r) { return r.wbs; }));
      blocks.forEach(function (b) { m.push("Hold-Point aktif pada " + b.doc.no + " (" + (b.tahap || "Inspeksi") + ") berstatus Tahan — tutup ketidaksesuaian terlebih dahulu"); });
      var du = d.date && dupMsg(doc, "LH", function (x) { return x.data.date === d.date; }, "LH tanggal ini"); if (du) m.push(du);
      return m;
    }
  };

  /* =========================================================
     ABS — Absensi mingguan
     ========================================================= */
  function kryList() {
    var all = S.docs.list({ type: "PKJ" }); try { all = all.concat(S.docs.list({ type: "KRY", scope: "global" })); } catch (e) {}   // PKJ = pekerja proyek; KRY = dokumen lama
    return all.filter(function (k) { return !/non|keluar|berhenti|resign/i.test(String((k.data || {}).statusKerja || "")) && (k.data || {}).skema !== "Borongan"; })
      .map(function (k) { return k.data; }).filter(function (k) { return k && k.nama; });
  }
  function upahList() { return ((S.data("dhsp") || {}).upah || []); }
  function upahByName(nm) { nm = String(nm || "").trim().toLowerCase(); return upahList().filter(function (u) { return String(u.name).trim().toLowerCase() === nm; })[0] || null; }
  function upahByCode(cd) { return upahList().filter(function (u) { return u.code === cd; })[0] || null; }
  function attendance(week, jenis, idx, dateIso) {   // orang ke-idx (0-based) jenis tertentu hadir pada tanggal (dari LH)
    var hit = lhDocs().filter(function (l) { return l.data.date === dateIso; });
    if (!hit.length) return 0;
    var n = 0; hit.forEach(function (l) { (l.data.tenaga || []).forEach(function (t) { if (String(t.jenis).toLowerCase() === String(jenis).toLowerCase()) n = Math.max(n, numv(t.jumlah)); }); });
    return n > idx ? 1 : 0;
  }
  function absBuild(week) {
    var wi = weekInfo(week); if (!wi) return [];
    var rows = [], kry = kryList(), cnt = {};
    function mk(nama, jenis, kode, upah) {
      var k = String(jenis).toLowerCase(); cnt[k] = cnt[k] || 0; var idx = cnt[k]++;
      var r = { nama: nama, jenis: jenis, kodeUpah: kode || "", upah: numv(upah) };
      for (var i = 0; i < 7; i++) r["h" + i] = attendance(week, jenis, idx, addDays(wi.start, i));
      return r;
    }
    if (kry.length) kry.forEach(function (k) {
      var j = k.keahlian || k.jenis || "";
      var u = upahByName(j) || upahByName(k.jenis) || (k.kodeUpah ? upahByCode(k.kodeUpah) : null);
      rows.push(mk(k.nama, j, k.kodeUpah || (u && u.code) || "", k.upah || (u && u.price) || 0));
    });
    else {   // belum ada registri karyawan → dari tenaga LH minggu itu
      var mx = {};
      lhInRange(wi.start, wi.end).forEach(function (l) { (l.data.tenaga || []).forEach(function (t) { if (numv(t.jumlah) > 0) mx[t.jenis] = Math.max(mx[t.jenis] || 0, numv(t.jumlah)); }); });
      Object.keys(mx).forEach(function (j) { for (var n = 1; n <= mx[j]; n++) { var u = upahByName(j); rows.push(mk(j + " " + n, j, u ? u.code : "", u ? u.price : 0)); } });
    }
    return rows;
  }
  function absRekap(doc) {
    var d = doc.data, wi = weekInfo(+d.week), by = {}, lh = {};
    (d.rows || []).forEach(function (r) { var j = r.jenis || "(tanpa jenis)"; by[j] = by[j] || { oh: 0, biaya: 0 }; by[j].oh += numv(r.oh); by[j].biaya += numv(r.jumlah); });
    if (wi) lhInRange(wi.start, wi.end).forEach(function (l) { (l.data.tenaga || []).forEach(function (t) { if (t.jenis) lh[t.jenis] = (lh[t.jenis] || 0) + numv(t.jumlah); }); });
    var keys = Object.keys(by); Object.keys(lh).forEach(function (k) { if (keys.indexOf(k) < 0) keys.push(k); });
    var tOh = 0, tLh = 0, tB = 0;
    var rows = keys.map(function (k) {
      var o = (by[k] || { oh: 0, biaya: 0 }), l = lh[k] || 0; tOh += o.oh; tLh += l; tB += o.biaya;
      return [esc(k), F.num(o.oh, 1), F.num(l, 1), F.num(o.oh - l, 1), F.num(o.biaya)];
    });
    return rtable(["Jenis tenaga", "OH absensi", "OH menurut LH", "Selisih", "Biaya upah (Rp)"], rows,
      { num: [1, 2, 3, 4], foot: ["JUMLAH", F.num(tOh, 1), F.num(tLh, 1), F.num(tOh - tLh, 1), F.num(tB)] });
  }

  var ABS = {
    type: "ABS", title: "Absensi Mingguan", reportTitle: "REKAP ABSENSI & UPAH MINGGUAN", no: "ABS-{S}-{nn}", orientation: "portrait",
    page: "konstruksi/absensi/", create: "Staff", approve: { check: "Team Leader", approve: "Head" },
    sign: [["Dibuat oleh", "Pelaksana Lapangan"], ["Diperiksa oleh", "Site Manager"], ["Disetujui oleh", "Head Konstruksi"]],
    intro: "Kehadiran harian per pekerja (1 = penuh, 0,5 = setengah hari, 0 = tidak hadir). Setelah disetujui, tombol “Buat upah mingguan” meneruskan rekap ke HR.",
    list: [
      { label: "Minggu", get: function (d) { return esc(d.data.week ? "Minggu " + d.data.week : ""); } },
      { label: "Periode", get: function (d) { var w = weekInfo(+d.data.week); return esc(w ? rangeLabel(w.start, w.end) : ""); } },
      { label: "Pekerja", num: true, get: function (d) { return (d.data.rows || []).length; } },
      { label: "Total OH", num: true, get: function (d) { return F.num(d.data.totalOH, 1); } },
      { label: "Total upah", num: true, get: function (d) { return F.rp(d.data.totalUpah); } }
    ],
    summary: function (d) { return "Minggu " + d.data.week + " · " + (d.data.rows || []).length + " pekerja · " + F.rp(d.data.totalUpah); },
    fields: [
      { key: "week", label: "Minggu", type: "select", options: weekOptions, required: true, meta: true, empty: "— pilih minggu —", default: function () { var w = CA.weekOf(S.today()); return w > 0 ? w : ""; } },
      { key: "date", label: "Tanggal awal minggu", type: "computed", format: "date", meta: true },
      { key: "rows", label: "Absensi pekerja", type: "table", seedLabel: "Isi otomatis (KRY aktif + kehadiran LH)", addLabel: "Tambah pekerja", printLabel: "A. Absensi per pekerja",
        totals: ["h0", "h1", "h2", "h3", "h4", "h5", "h6", "oh", "jumlah"],
        newRow: function () { return { nama: "", jenis: "", kodeUpah: "", upah: 0, h0: 0, h1: 0, h2: 0, h3: 0, h4: 0, h5: 0, h6: 0 }; },
        seed: function (doc) { if (!doc.data.week) { if (window.DAUI && DAUI.toast) DAUI.toast("Pilih minggu dulu.", "warn"); return null; } return absBuild(+doc.data.week); },
        columns: [
          { key: "nama", label: "Nama", type: "text", width: "17%", list: function () { return kryList().map(function (k) { return k.nama; }); } },
          { key: "jenis", label: "Jenis tenaga", type: "text", width: "12%", list: function () { return tenagaJenis(); } },
          { key: "kodeUpah", label: "Kode upah", type: "text", width: "7%", list: function () { return upahList().map(function (u) { return u.code; }); } },
          { key: "upah", label: "Upah/OH (Rp)", type: "number", min: 0, width: "9%" }
        ].concat(HR3.map(function (n, i) { return { key: "h" + i, label: n, type: "number", min: 0, max: 1, step: 0.5, width: "4%" }; })).concat([
          { key: "oh", label: "OH", type: "computed", format: "number", decimals: 1, width: "5%" },
          { key: "jumlah", label: "Jumlah (Rp)", type: "computed", format: "number", decimals: 0, width: "11%" }
        ]) },
      { key: "totalOH", label: "Total OH", type: "computed", format: "number", decimals: 1 },
      { key: "totalUpah", label: "Total upah (Rp)", type: "computed", format: "money" },
      { key: "rekap", label: "Rekap per jenis tenaga", type: "html", render: function (doc, c, ro) { return "<h3>B. Rekap per jenis tenaga</h3>" + absRekap(doc); } },
      { key: "catatan", label: "Catatan", type: "textarea" }
    ],
    meta: function (doc) {
      var d = doc.data, wi = weekInfo(+d.week), m = (d.rows || []).filter(function (r) { return /mandor/i.test(r.jenis) && !/kepala/i.test(r.jenis); })[0];
      return [["MINGGU KE-", d.week || ""], ["PERIODE", wi ? rangeLabel(wi.start, wi.end) : ""], ["MANDOR", m ? m.nama : ""]];
    },
    compute: function (doc) {
      var d = doc.data; d.week = +d.week || ""; var wi = weekInfo(d.week); if (wi) d.date = wi.start;
      if (d.week) noOverride(doc, "ABS-{S}-" + pad(d.week, 2));
      var oh = 0, jm = 0;
      (d.rows || []).forEach(function (r) {
        r.hari = [0, 1, 2, 3, 4, 5, 6].map(function (i) { return numv(r["h" + i]); });
        r.oh = r2(sum(r.hari)); r.jumlah = Math.round(r.oh * numv(r.upah)); oh += r.oh; jm += r.jumlah;
      });
      d.totalOH = r2(oh); d.totalUpah = jm;
    },
    onChange: function (doc, path, value) {
      var m = /^rows\.(\d+)\.(\w+)$/.exec(path); if (!m) return;
      var r = doc.data.rows[+m[1]], k = m[2];
      if (k === "nama") {
        var kr = kryList().filter(function (x) { return String(x.nama).toLowerCase() === String(value).trim().toLowerCase(); })[0];
        if (kr) {
          var kj = kr.keahlian || kr.jenis || "";
          var u = upahByName(kj) || upahByName(kr.jenis) || (kr.kodeUpah ? upahByCode(kr.kodeUpah) : null);
          r.jenis = kj || r.jenis; r.kodeUpah = kr.kodeUpah || (u && u.code) || r.kodeUpah; r.upah = numv(kr.upah) || (u && u.price) || r.upah;
        }
      } else if (k === "jenis") {
        var u2 = upahByName(value); if (u2) { r.kodeUpah = u2.code; r.upah = u2.price; }
      } else if (k === "kodeUpah") {
        var u3 = upahByCode(value); if (u3) { r.upah = u3.price; if (!r.jenis) r.jenis = u3.name; }
      }
    },
    validate: function (doc) {
      var m = [], d = doc.data;
      if (!(d.rows || []).length) m.push("Minimal satu pekerja");
      (d.rows || []).forEach(function (r, i) { if (!String(r.nama || "").trim()) m.push("Nama pada baris " + (i + 1)); });
      var du = d.week && dupMsg(doc, "ABS", function (x) { return +x.data.week === +d.week; }, "Absensi minggu " + d.week); if (du) m.push(du);
      return m;
    },
    actions: [{
      label: "Buat upah mingguan", show: function (d) { return d.status === "disetujui"; },
      run: function (d) {
        var exByt = S.docs.list({ type: "BYT", where: function (x) { return x.data && x.data.abs === d.id && x.status !== "dikembalikan" && x.status !== "ditolak"; } })[0];
        if (exByt) {
          if (window.DAUI && DAUI.toast) DAUI.toast("Absensi ini sudah dibayarkan lewat Opname Tukang " + exByt.no + ".", "info");
          var canD6 = true;
          try { if (window.DAPortal && DAPortal.allowedDecks) canD6 = DAPortal.allowedDecks(S.session()).indexOf("D6") >= 0; } catch (e) {}
          return canD6 ? S.href("BYT", exByt.id) : "";
        }
        var ex = S.docs.list({ type: "UPH", where: function (x) { return x.data && x.data.abs === d.id && x.status !== "dikembalikan"; } })[0];
        if (ex) { return S.href("UPH", ex.id); }
        return DF.createFrom("UPH", { data: { week: d.data.week, abs: d.id, rows: (d.data.rows || []).map(function (r) { return { nama: r.nama, oh: r.oh, upah: r.upah, jumlah: r.jumlah }; }), total: d.data.totalUpah }, links: [d.id] }, "Dari " + d.no);
      }
    }]
  };

  /* =========================================================
     LM — Laporan mingguan
     ========================================================= */
  function lmBuild(w) {
    var items = CA.rabItems(), wi = weekInfo(w); if (!wi || !items.length) return null;
    var lalu = lhVolMap(null, addDays(wi.start, -1)), mg = lhVolMap(wi.start, wi.end), rows = [], depan = [];
    items.forEach(function (it) {
      var p = it.plan || [], k = planK(it), rMg = numv(p[w - 1]) * k, rKum = planCumItem(it, w), vl = numv(lalu[it.wbs]), vm = numv(mg[it.wbs]);
      if (rMg > 0 || rKum > 0 || vl > 0 || vm > 0)
        rows.push({ wbs: it.wbs, uraian: clean(it.name), sat: it.unit, volRab: it.vol, bobot: r4(it.bobotCalc), rencanaMg: r4(rMg), rencanaKum: r4(rKum), volLalu: r2(vl), volMg: r2(vm) });
      var s = sum(p);
      if (s && numv(p[w]) > 0) depan.push({ wbs: it.wbs, uraian: clean(it.name), sat: it.unit, vol: r2(it.vol * p[w] / s), bobot: r4(numv(p[w]) * k) });
    });
    var ten = {}, mat = {}, ken = [], lhs = lhInRange(wi.start, wi.end);
    lhs.forEach(function (l) {
      (l.data.tenaga || []).forEach(function (t) { if (!t.jenis) return; var o = ten[t.jenis] = ten[t.jenis] || { jenis: t.jenis, oh: 0, hari: 0 }; o.oh += numv(t.jumlah); if (numv(t.jumlah) > 0) o.hari++; });
      (l.data.material || []).forEach(function (m) { if (!m.nama) return; var key = m.nama + "|" + m.sat; var o = mat[key] = mat[key] || { nama: m.nama, sat: m.sat, vol: 0 }; o.vol += numv(m.vol); });
      if (l.data.kendala) ken.push(F.dateShort(l.data.date) + ": " + l.data.kendala + (l.data.tindakan ? " → " + l.data.tindakan : ""));
    });
    S.docs.list({ type: "NCR" }).forEach(function (n) { var st = String((n.data || {}).statusNcr || ""); if (st && !/tutup/i.test(st)) ken.push(n.no + " (NCR terbuka, " + st + "): " + (n.data.uraian || "")); });
    return { rows: rows, depan: depan, tenaga: Object.keys(ten).map(function (k) { return ten[k]; }), material: Object.keys(mat).map(function (k) { return mat[k]; }), kendala: ken.join("\n") };
  }
  function fillLM(doc) {
    var b = lmBuild(+doc.data.week); if (!b) return false;
    doc.data.rows = b.rows; doc.data.tenaga = b.tenaga; doc.data.material = b.material; doc.data.rencanaDepan = b.depan;
    if (!doc.data.kendala) doc.data.kendala = b.kendala;
    return true;
  }
  function kurvaSvg(w, doc) {
    var ks = CA.kurvaS(), n = ks.length || 1, W = 560, H = 216, L = 34, R = 10, T = 14, B = 26, pw = W - L - R, ph = H - T - B;
    function X(i) { return L + pw * i / n; }
    function Y(v) { return T + ph * (1 - Math.max(0, Math.min(100, v)) / 100); }
    var d = (doc && doc.data) || {}, hasDocRows = !!(d.rows && d.rows.length);
    var lmByW = {};
    S.docs.list({ type: "LM" }).forEach(function (lm) {
      var lw = +(lm.data && lm.data.week);
      if (lw > 0 && (!doc || lm.id !== doc.id) && !lmByW[lw]) lmByW[lw] = lm.data;
    });
    var planCums = ks.map(function (k, j) {
      var wn = j + 1;
      if (wn === w && hasDocRows && d.rencanaKum != null) return numv(d.rencanaKum);
      return lmByW[wn] && (lmByW[wn].rows || []).length ? numv(lmByW[wn].rencanaKum) : numv(k.cum);
    });
    var s = '<svg class="d4-ks__svg" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Kurva S mini: rencana dan realisasi kumulatif" xmlns="http://www.w3.org/2000/svg" font-family="Arial, sans-serif">';
    [0, 25, 50, 75, 100].forEach(function (v) { s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v) + '" y2="' + Y(v) + '" stroke="#ccc" stroke-width="0.6"/><text x="' + (L - 4) + '" y="' + (Y(v) + 3) + '" font-size="9" text-anchor="end" fill="#333">' + v + '%</text>'; });
    for (var i = 1; i <= n; i++) s += '<text x="' + X(i) + '" y="' + (H - 12) + '" font-size="8" text-anchor="middle" fill="#333">W' + i + "</text>";
    var pts = [X(0) + "," + Y(0)].concat(planCums.map(function (v, j) { return X(j + 1) + "," + Y(v); }));
    s += '<polyline points="' + pts.join(" ") + '" fill="none" stroke="#000" stroke-width="1.4" stroke-dasharray="5 3"/>';
    var rp = [X(0) + "," + Y(0)], dots = "", lastPlan = w > 0 ? (planCums[w - 1] != null ? planCums[w - 1] : numv(d.rencanaKum)) : 0, lastReal = 0;
    for (var j = 1; j <= Math.min(w || 0, n); j++) {
      var wi = weekInfo(j); if (!wi && !(j === w && hasDocRows)) continue;
      var v;
      if (j === w && (hasDocRows || d.realisasiKum > 0)) v = numv(d.realisasiKum);
      else if (lmByW[j] && ((lmByW[j].rows || []).length || lmByW[j].realisasiKum > 0)) v = numv(lmByW[j].realisasiKum);
      else v = wi ? CA.realisasi({ upTo: wi.end }).total : 0;
      lastReal = v;
      rp.push(X(j) + "," + Y(v)); dots += '<circle cx="' + X(j) + '" cy="' + Y(v) + '" r="3" fill="#000"/>';
    }
    if (rp.length > 1) s += '<polyline points="' + rp.join(" ") + '" fill="none" stroke="#000" stroke-width="2.4"/>' + dots;
    s += '<line x1="' + L + '" x2="' + (L + 22) + '" y1="' + (T + 2) + '" y2="' + (T + 2) + '" stroke="#000" stroke-width="1.4" stroke-dasharray="5 3"/><text x="' + (L + 26) + '" y="' + (T + 5) + '" font-size="9" fill="#000">Rencana (' + F.num(lastPlan, 2) + '%)</text>' +
      '<line x1="' + (L + 135) + '" x2="' + (L + 157) + '" y1="' + (T + 2) + '" y2="' + (T + 2) + '" stroke="#000" stroke-width="2.4"/><text x="' + (L + 161) + '" y="' + (T + 5) + '" font-size="9" fill="#000">Realisasi (' + F.num(lastReal, 2) + '%)</text>';
    return s + "</svg>";
  }
  function lmMeta(doc) {
    var d = doc.data, wi = weekInfo(+d.week);
    return [["MINGGU KE-", d.week || ""], ["PERIODE", wi ? rangeLabel(wi.start, wi.end) : ""], ["STATUS JADWAL", d.week ? statusDev(numv(d.deviasi)) : ""]];
  }
  function fillButton(act, label, help, doc, ro) {
    if (ro) return "";
    return '<div class="d4-fill"><button type="button" class="btn btn--primary" data-d4="' + act + '">' + esc(label) + "</button><p class=\"fx-help\">" + esc(help) + "</p></div>";
  }
  function bindFill(el, act, doc, mount, fn, needMsg) {
    var b = el.querySelector('[data-d4="' + act + '"]'); if (!b) return;
    b.onclick = async function () {
      if (needMsg && !doc.data[needMsg[0]]) { sayMsg(needMsg[1]); return; }
      if ((doc.data.rows || []).length) {
        var ok = await askMsg("Ganti isi tabel dengan data terbaru dari LH?", { title: "Isi ulang tabel", okLabel: "Ganti", danger: true });
        if (!ok) return;
      }
      if (!fn(doc)) { sayMsg("Belum ada RAB/jadwal atau data LH untuk periode ini."); return; }
      mount.save(true); mount.edit(doc);
    };
  }

  var LM = {
    type: "LM", title: "Laporan Mingguan", reportTitle: "LAPORAN MINGGUAN", no: "LM-{S}-{ww}", orientation: "portrait",
    page: "konstruksi/mingguan/", create: "Team Leader", approve: { check: "Head", approve: "CEO" },
    sign: [["Dibuat oleh", "Team Leader"], ["Diperiksa oleh", "Head Konstruksi"], ["Disetujui oleh", "CEO"]],
    intro: "Dibuat dari LH minggu yang dipilih (tombol Isi otomatis), lalu Team Leader menambah narasi. Rencana dari Kurva S jadwal, realisasi dari LH.",
    list: [
      { label: "Minggu", get: function (d) { return esc(d.data.week ? "Minggu " + d.data.week : ""); } },
      { label: "Periode", get: function (d) { var w = weekInfo(+d.data.week); return esc(w ? rangeLabel(w.start, w.end) : ""); } },
      { label: "Rencana kum.", num: true, get: function (d) { return F.pct(d.data.rencanaKum, 2); } },
      { label: "Realisasi kum.", num: true, get: function (d) { return F.pct(d.data.realisasiKum, 2); } },
      { label: "Deviasi", num: true, get: function (d) { return signed(d.data.deviasi); } },
      { label: "Jadwal", get: function (d) { return d.data.week ? statusDevBadge(numv(d.data.deviasi)) : ""; } }
    ],
    summary: function (d) { return "Minggu " + d.data.week + " · realisasi " + F.pct(d.data.realisasiKum, 2) + " vs rencana " + F.pct(d.data.rencanaKum, 2); },
    fields: [
      { key: "week", label: "Minggu", type: "select", options: weekOptions, required: true, meta: true, empty: "— pilih minggu —", default: function () { var w = CA.weekOf(S.today()); return w > 0 ? w : ""; } },
      { key: "date", label: "Tanggal", type: "computed", format: "date", meta: true },
      { key: "auto", label: "Isi otomatis", type: "html", render: function (doc, c, ro) { return fillButton("lm-fill", "Isi otomatis dari LH minggu ini", "Menggabungkan semua LH (diajukan/diperiksa/disetujui) minggu terpilih: volume per item WBS, tenaga, material, kendala, dan rencana minggu depan.", doc, ro); }, print: function () { return ""; } },
      { key: "rencanaMinggu", label: "Rencana minggu ini", type: "computed", format: "percent", decimals: 3 },
      { key: "rencanaKum", label: "Rencana kumulatif", type: "computed", format: "percent", decimals: 3 },
      { key: "realisasiMinggu", label: "Realisasi minggu ini", type: "computed", format: "percent", decimals: 3 },
      { key: "realisasiKum", label: "Realisasi kumulatif", type: "computed", format: "percent", decimals: 3 },
      { key: "deviasi", label: "Deviasi (realisasi − rencana)", type: "computed", format: "percent", decimals: 3 },
      { key: "statusJadwal", label: "Status jadwal", type: "computed" },
      { key: "rows", label: "A. Progres per item", type: "table", seedLabel: "Isi item dari LH", addLabel: "Tambah item",
        totals: ["rencanaMg", "rencanaKum", "realMg", "realKum", "dev"],
        seed: function (doc) { var b = lmBuild(+doc.data.week); if (!doc.data.week) { sayMsg("Pilih minggu dulu."); return []; } return b ? b.rows : []; },
        newRow: function () { return { wbs: "", uraian: "", sat: "", volRab: "", bobot: "", volMg: 0 }; },
        columns: [
          { key: "wbs", label: "Kode WBS", type: "wbs", width: "9%", fill: { uraian: "name", sat: "unit", volRab: "vol", bobot: function (it) { return r4(it.bobotCalc); } } },
          { key: "uraian", label: "Uraian", type: "text", width: "19%" },
          { key: "sat", label: "Sat", type: "text", width: "4%" },
          { key: "volRab", label: "Vol kontrak", type: "number", readonly: true },
          { key: "bobot", label: "Bobot %", type: "number", readonly: true },
          { key: "rencanaMg", label: "Rencana bobot minggu ini", type: "number", readonly: true, decimals: 3 },
          { key: "rencanaKum", label: "Rencana bobot kum.", type: "number", readonly: true, decimals: 3 },
          { key: "volLalu", label: "Vol s.d. minggu lalu", type: "number", readonly: true, print: false },
          { key: "volMg", label: "Vol realisasi minggu ini", type: "number", min: 0 },
          { key: "volKum", label: "Vol realisasi kum.", type: "computed", format: "number", decimals: 2 },
          { key: "pct", label: "Progres item %", type: "computed", format: "percent", decimals: 1 },
          { key: "realMg", label: "Realisasi bobot minggu ini", type: "computed", format: "percent", decimals: 3 },
          { key: "realKum", label: "Realisasi bobot kum.", type: "computed", format: "percent", decimals: 3 },
          { key: "dev", label: "Deviasi", type: "computed", format: "percent", decimals: 3 }
        ] },
      { key: "tenaga", label: "B. Rekap tenaga kerja", type: "table", addLabel: "Tambah jenis", totals: ["oh"],
        newRow: function () { return { jenis: "", oh: 0, hari: 0 }; },
        columns: [{ key: "jenis", label: "Jenis tenaga", type: "text", list: function () { return tenagaJenis(); } }, { key: "oh", label: "Orang-hari (Σ hadir LH)", type: "number", min: 0 }, { key: "hari", label: "Hari ada pekerja", type: "number", min: 0 }] },
      { key: "material", label: "C. Material masuk minggu ini", type: "table", addLabel: "Tambah material",
        newRow: function () { return { nama: "", sat: "", vol: 0 }; },
        columns: [{ key: "nama", label: "Material", type: "text", width: "55%" }, { key: "sat", label: "Sat", type: "text" }, { key: "vol", label: "Jumlah diterima", type: "number", min: 0 }] },
      { key: "kendala", label: "D. Kendala dan NCR terbuka", type: "textarea", rows: 5 },
      { key: "rencanaDepan", label: "E. Rencana minggu depan", type: "table", addLabel: "Tambah item", totals: ["bobot"],
        newRow: function () { return { wbs: "", uraian: "", sat: "", vol: 0, bobot: 0 }; },
        seed: function (doc) { var b = lmBuild(+doc.data.week); return b ? b.depan : []; },
        columns: [
          { key: "wbs", label: "Kode WBS", type: "wbs", width: "14%", fill: { uraian: "name", sat: "unit" } },
          { key: "uraian", label: "Uraian", type: "text", width: "44%" }, { key: "sat", label: "Sat", type: "text" },
          { key: "vol", label: "Vol rencana", type: "number", min: 0 }, { key: "bobot", label: "Bobot rencana %", type: "number", decimals: 3, min: 0 }
        ] },
      { key: "narasi", label: "Catatan / narasi Team Leader", type: "textarea", rows: 4 },
      { key: "kurva", label: "F. Kurva S", type: "html",
        render: function (doc) { return doc.data.week ? '<h3>F. Kurva S (rencana vs realisasi)</h3><figure class="d4-ks">' + kurvaSvg(+doc.data.week, doc) + "</figure>" : ""; },
        print: function (doc) { return doc.data.week ? '<h3>F. Kurva S (rencana vs realisasi)</h3><figure class="d4-ks">' + kurvaSvg(+doc.data.week, doc) + "</figure>" : ""; } }
    ],
    meta: lmMeta,
    compute: function (doc, c) {
      var d = doc.data; d.week = +d.week || ""; var wi = weekInfo(d.week); if (wi) d.date = wi.start;
      if (d.week) noOverride(doc, "LM-{S}-" + pad(d.week, 2));
      var map = byWbs(c.items), lalu = null;
      var a = 0, b = 0, cc = 0, e = 0;
      (d.rows || []).forEach(function (r) {
        var it = map[r.wbs];
        if (it) {
          if (r.volRab === undefined || r.volRab === "") r.volRab = it.vol;
          if (r.bobot === undefined || r.bobot === "") r.bobot = r4(it.bobotCalc);
          if (r.rencanaMg === undefined && d.week) { r.rencanaMg = r4(numv((it.plan || [])[d.week - 1]) * planK(it)); r.rencanaKum = r4(planCumItem(it, d.week)); }
        }
        if (r.volLalu === undefined) { if (wi && !lalu) lalu = lhVolMap(null, addDays(wi.start, -1)); r.volLalu = r2(wi ? numv((lalu || {})[r.wbs]) : 0); }
        var vr = numv(r.volRab), vl = numv(r.volLalu), vm = numv(r.volMg), bo = numv(r.bobot);
        r.volKum = r2(vl + vm);
        r.pct = vr ? Math.min(100, (vl + vm) / vr * 100) : 0;
        r.realMg = vr ? r4(Math.min(vm, Math.max(0, vr - vl)) / vr * bo) : 0;
        r.realKum = r4(r.pct / 100 * bo);
        r.dev = r4(r.realKum - numv(r.rencanaKum));
        a += numv(r.rencanaMg); b += numv(r.rencanaKum); cc += r.realMg; e += r.realKum;
      });
      d.rencanaMinggu = r4(a); d.rencanaKum = r4(b); d.realisasiMinggu = r4(cc); d.realisasiKum = r4(e); d.deviasi = r4(e - b);
      d.statusJadwal = d.week ? statusDev(d.deviasi) : "";
    },
    validate: function (doc) {
      var m = [], d = doc.data;
      if (!(d.rows || []).length) m.push("Tabel progres per item kosong (tekan Isi otomatis)");
      var du = d.week && dupMsg(doc, "LM", function (x) { return +x.data.week === +d.week; }, "Laporan mingguan minggu " + d.week); if (du) m.push(du);
      return m;
    },
    afterRender: function (el, doc, c, mount) { bindFill(el, "lm-fill", doc, mount, fillLM, ["week", "Pilih minggu dulu."]); }
  };

  /* =========================================================
     LB — Laporan bulanan (per 4 minggu)
     ========================================================= */
  function periodWeeks(p) { var a = (p - 1) * 4 + 1, n = weeks().length; return { a: a, b: Math.min(a + 3, n) }; }
  function periodOptions() {
    var n = Math.ceil(weeks().length / 4), out = [];
    for (var p = 1; p <= n; p++) { var pw = periodWeeks(p), s = weekInfo(pw.a), e = weekInfo(pw.b); out.push({ value: p, label: "Bulan ke-" + p + " · W" + pw.a + "–W" + pw.b + (s && e ? " (" + rangeLabel(s.start, e.end) + ")" : "") }); }
    return out;
  }
  function lbBuild(p) {
    var items = CA.rabItems(), pw = periodWeeks(p), s = weekInfo(pw.a), e = weekInfo(pw.b); if (!s || !e || !items.length) return null;
    var realEnd = CA.realisasi({ upTo: e.end }).byWbs, realStart = CA.realisasi({ upTo: addDays(s.start, -1) }).byWbs, secs = {}, order = [];
    items.forEach(function (it) {
      var o = secs[it.sec]; if (!o) { o = secs[it.sec] = { no: it.sec, name: it.secName, nilai: 0, bobot: 0, renLalu: 0, renKum: 0, realLalu: 0, realKum: 0 }; order.push(it.sec); }
      o.nilai += numv(it.jml); o.bobot += it.bobotCalc; o.renLalu += planCumItem(it, pw.a - 1); o.renKum += planCumItem(it, pw.b);
      o.realLalu += numv((realStart[it.wbs] || {}).bobot); o.realKum += numv((realEnd[it.wbs] || {}).bobot);
    });
    var rows = order.map(function (k) { var o = secs[k]; return { no: o.no, name: o.name, nilai: Math.round(o.nilai), bobot: r4(o.bobot), renLalu: r4(o.renLalu), renIni: r4(o.renKum - o.renLalu), realLalu: r4(o.realLalu), realIni: r4(o.realKum - o.realLalu) }; });
    var lms = S.docs.list({ type: "LM", where: function (x) { var w = +x.data.week; return w >= pw.a && w <= pw.b; } });
    var ken = [], fotos = [];
    lms.sort(function (x, y) { return +x.data.week - +y.data.week; }).forEach(function (l) { if (l.data.kendala) ken.push("Minggu " + l.data.week + ": " + String(l.data.kendala).split("\n").join(" | ")); });
    lhInRange(s.start, e.end).forEach(function (l) {
      if (!lms.length && l.data.kendala) ken.push(F.dateShort(l.data.date) + ": " + l.data.kendala);
      (l.data.foto || []).forEach(function (f) { if (f.fileId) fotos.push({ ref: f.fileId, caption: f.caption || "", lh: l.no }); });
    });
    return { rows: rows, masalah: ken.join("\n"), lm: lms.map(function (x) { return x.no; }), fotoAll: fotos };
  }
  function lbPhotos(doc) {
    var p = +doc.data.bulan, pw = p ? periodWeeks(p) : null, s = pw && weekInfo(pw.a), e = pw && weekInfo(pw.b), out = [];
    if (!s || !e) return out;
    lhInRange(s.start, e.end).forEach(function (l) { (l.data.foto || []).forEach(function (f) { if (f.fileId) out.push({ ref: f.fileId, caption: f.caption || "", lh: l.no, date: l.data.date }); }); });
    return out;
  }
  function lbFinance(doc) {
    var d = doc.data || {}, total = CA.rabTotal(), items = CA.rabItems(), rapDirect = sum(items.map(function (it) { return numv(it.jmlRAP); }));
    var rapTotal = (window.DAPlus && DAPlus.btlCalc) ? (DAPlus.btlCalc().rapTotal || rapDirect) : rapDirect;
    var p = +d.bulan, pw = p ? periodWeeks(p) : null, ew = pw && weekInfo(pw.b);
    var cutoff = (ew && ew.end) || d.date || "";
    var isDocOk = function (x) { return /^(disetujui|terbayar|lunas)$/i.test(String((x && x.status) || "").trim()); };
    var inCut = function (dt) { return !cutoff || !dt || String(dt) <= String(cutoff); };
    var inv = S.docs.list({ type: "INV" }).filter(function (x) { return isDocOk(x) && inCut(x.data && x.data.date); });
    var invOpns = {};
    inv.forEach(function (x) { if (x.data && x.data.opn) invOpns[x.data.opn] = 1; });
    var bil = S.docs.list({ type: "BIL" }).filter(function (x) { return isDocOk(x) && inCut(x.data && x.data.date) && !(x.data && x.data.opn && invOpns[x.data.opn]); });
    var cco = S.docs.list({ type: "CCO" }).filter(function (x) { return inCut(x.data && x.data.date); });
    var payOf = function (x) {
      var dx = x.data || {}, sb = String(dx.statusBayar || "").trim().toLowerCase();
      if (!sb || sb === "belum") return 0;
      if (dx.tglBayar && !inCut(dx.tglBayar)) return 0;
      var fullAmt = numv(dx.neto || dx.tagihan || dx.nilai);
      if (sb === "sebagian") return Math.min(numv(dx.diterima), fullAmt || numv(dx.diterima));
      return /lunas|bayar|terbayar/i.test(sb) ? fullAmt : 0;
    };
    var tagCount = inv.length + bil.length;
    var tertagih = sum(inv.map(function (x) { var dx = x.data || {}; return numv(dx.tagihan || dx.nilai); })) +
      sum(bil.map(function (x) { var dx = x.data || {}; return numv(dx.tagihan || dx.neto); }));
    var terbayar = sum(inv.map(payOf)) + sum(bil.map(payOf));

    var biaya = 0, costCount = 0;
    if (window.DAPlus && DAPlus.rapl) {
      var rl = DAPlus.rapl(cutoff);
      biaya = numv(rl.total);
      costCount = (rl.rows || []).length;
    } else {
      var byr = S.docs.list({ type: "BYR" }).filter(function (x) { return isDocOk(x) && inCut(x.data && x.data.date); });
      var byt = S.docs.list({ type: "BYT" }).filter(function (x) { return isDocOk(x) && inCut(x.data && x.data.date); });
      var kas = S.docs.list({ type: "KAS" }).filter(function (x) { return isDocOk(x) && inCut(x.data && (x.data.sampai || x.data.dari || x.data.date)); });
      var mdr = S.docs.list({ type: "MDR" }).filter(function (x) { return isDocOk(x) && inCut(x.data && x.data.date); });
      var lbr = S.docs.list({ type: "LBR" }).filter(function (x) { return isDocOk(x) && inCut(x.data && x.data.date); });
      biaya = sum(byr.map(function (x) { return numv(x.data && x.data.nilai); })) +
        sum(byt.map(function (x) { return numv(x.data && (x.data.bruto || x.data.nilai)); })) +
        sum(kas.map(function (x) { return numv(x.data && x.data.keluar); })) +
        sum(mdr.map(function (x) { return numv(x.data && x.data.bruto); })) +
        sum(lbr.map(function (x) { return numv(x.data && x.data.total); }));
      costCount = byr.length + byt.length + kas.length + mdr.length + lbr.length;
    }
    var prest = numv(d.realisasiKum) / 100 * total;
    var volMap = cutoff ? lhVolMap(null, cutoff) : lhVolMap(null, null), earnedRap = 0;
    items.forEach(function (it) {
      var vr = Math.abs(numv(it.vol));
      if (!vr) return;
      var pct = Math.min(1, Math.max(0, numv(volMap[it.wbs]) / vr));
      earnedRap += pct * numv(it.jmlRAP);
    });
    var btlShare = (rapTotal > rapDirect && rapDirect > 0) ? (rapTotal - rapDirect) * (numv(d.realisasiKum) / 100) : 0;
    var bcwp = earnedRap > 0 ? Math.round(earnedRap + btlShare) : Math.round(numv(d.realisasiKum) / 100 * (rapTotal || total));
    var spi = numv(d.rencanaKum) ? numv(d.realisasiKum) / numv(d.rencanaKum) : null;
    var cpi = biaya > 0 ? bcwp / biaya : null;
    var rows = [
      ["Nilai prestasi RAB s.d. periode (Rp)", F.num(prest)],
      ["Earned Value RAP / BCWP s.d. periode (Rp)", F.num(bcwp)],
      ["Termin tertagih (INV/BIL, Rp) — " + tagCount + " tagihan disetujui", tagCount ? F.num(tertagih) : "Belum ada tagihan disetujui"],
      ["Termin terbayar (Rp) s.d. periode", tagCount ? F.num(terbayar) : "—"],
      ["Biaya realisasi (BYR/BYT/KAS/MDR/LBR, Rp) — " + costCount + " pos disetujui", costCount ? F.num(biaya) : "Belum ada catatan pengeluaran disetujui"],
      ["SPI = realisasi ÷ rencana", spi == null ? "—" : F.num(spi, 2)],
      ["CPI = Earned Value RAP ÷ biaya realisasi", cpi == null ? "—" : F.num(cpi, 2)],
      ["CCO disetujui / menunggu", cco.filter(function (x) { return x.status === "disetujui"; }).length + " / " + cco.filter(function (x) { return x.status !== "disetujui"; }).length]
    ];
    return '<h3>B. Keuangan (dibaca dari tagihan, seluruh pengeluaran disetujui, dan CCO s.d. periode)</h3><table class="report__kv rtable--kv">' + rows.map(function (r) { return "<tr><th>" + esc(r[0]) + "</th><td>:</td><td>" + esc(r[1]) + "</td></tr>"; }).join("") + "</table>";
  }
  function lbPhotoPicker(doc, ro) {
    var all = lbPhotos(doc), sel = (doc.data.fotoPilihan || []).map(function (f) { return f.ref; });
    var h = '<h3>D. Foto pilihan (maks. 6)</h3>';
    if (!all.length) return h + '<p class="muted small">Belum ada foto di LH periode ini. Foto diambil lewat Input lapangan, lalu dipilih di sini.</p>';
    if (ro) return h + '<div class="report__photos">' + (doc.data.fotoPilihan || []).map(function (f, i) { return '<figure><img alt="' + esc(f.caption) + '" data-file-id="' + esc(f.ref) + '"><figcaption>' + (i + 1) + ". " + esc(f.caption || f.lh || "") + "</figcaption></figure>"; }).join("") + "</div>";
    return h + '<p class="fx-help">Centang foto yang ikut dilaporkan (<span data-d4-pickcount>' + sel.length + "</span> dipilih).</p><div class=\"d4-pick\">" + all.map(function (f) {
      return '<label class="d4-pick__i"><input type="checkbox" data-d4-pick="' + esc(f.ref) + '"' + (sel.indexOf(f.ref) >= 0 ? " checked" : "") + '><img alt="' + esc(f.caption || f.lh) + '" data-file-id="' + esc(f.ref) + '"><span>' + esc(f.lh + (f.caption ? " · " + f.caption : "")) + "</span></label>";
    }).join("") + "</div>";
  }
  var LB = {
    type: "LB", title: "Laporan Bulanan", reportTitle: "LAPORAN PROGRES BULANAN", no: "LB-{S}-{nn}", orientation: "portrait",
    page: "konstruksi/bulanan/", create: "Team Leader", approve: { check: "Head", approve: "CEO" },
    sign: [["Dibuat oleh", "Team Leader"], ["Diperiksa oleh", "Head Konstruksi"], ["Disetujui oleh", "CEO"]],
    intro: "Per 4 minggu (LB-01 = W1–W4, dst). Pilih bulan lalu Isi otomatis: progres per seksi dari rencana Kurva S dan LH, masalah dari LM/LH.",
    list: [
      { label: "Periode", get: function (d) { var o = periodOptions()[+d.data.bulan - 1]; return esc(o ? o.label.replace(/^Bulan ke-\d+ · /, "") : ""); } },
      { label: "Rencana kum.", num: true, get: function (d) { return F.pct(d.data.rencanaKum, 2); } },
      { label: "Realisasi kum.", num: true, get: function (d) { return F.pct(d.data.realisasiKum, 2); } },
      { label: "Deviasi", num: true, get: function (d) { return signed(d.data.deviasi); } },
      { label: "Jadwal", get: function (d) { return d.data.bulan ? statusDevBadge(numv(d.data.deviasi)) : ""; } }
    ],
    summary: function (d) { return "Bulan ke-" + d.data.bulan + " · realisasi " + F.pct(d.data.realisasiKum, 2); },
    fields: [
      { key: "bulan", label: "Bulan (periode 4 minggu)", type: "select", options: periodOptions, required: true, meta: true, empty: "— pilih bulan —", default: function () { var w = CA.weekOf(S.today()); return w > 0 ? Math.ceil(w / 4) : ""; } },
      { key: "date", label: "Tanggal", type: "computed", format: "date", meta: true },
      { key: "auto", label: "Isi otomatis", type: "html", print: function () { return ""; },
        render: function (doc, c, ro) {
          var b = doc.data.bulan ? periodWeeks(+doc.data.bulan) : null, lms = b ? S.docs.list({ type: "LM", where: function (x) { return +x.data.week >= b.a && +x.data.week <= b.b; } }) : [];
          return fillButton("lb-fill", "Isi otomatis dari LM/LH bulan ini", "Progres per seksi dihitung dari Kurva S dan LH; masalah diambil dari LM (atau LH bila belum ada LM).", doc, ro) +
            (b ? '<p class="small muted">LM terkait: ' + (lms.length ? lms.map(function (x) { return '<a href="' + esc(S.href("LM", x.id)) + '">' + esc(x.no) + "</a>"; }).join(", ") : "belum ada") + "</p>" : ""); } },
      { key: "rencanaKum", label: "Rencana kumulatif", type: "computed", format: "percent", decimals: 3 },
      { key: "realisasiKum", label: "Realisasi kumulatif", type: "computed", format: "percent", decimals: 3 },
      { key: "deviasi", label: "Deviasi", type: "computed", format: "percent", decimals: 3 },
      { key: "statusJadwal", label: "Status jadwal", type: "computed" },
      { key: "rows", label: "A. Progres per seksi", type: "table", seedLabel: "Isi per seksi dari RAB", addLabel: "Tambah seksi",
        totals: ["nilai", "bobot", "renLalu", "renIni", "renKum", "realLalu", "realIni", "realKum", "dev", "prestasi"],
        seed: function (doc) { if (!doc.data.bulan) { if (window.DAUI && DAUI.toast) DAUI.toast("Pilih bulan dulu.", "warn"); return null; } var b = lbBuild(+doc.data.bulan); return b ? b.rows : []; },
        newRow: function () { return { no: "", name: "", nilai: 0, bobot: 0, renLalu: 0, renIni: 0, realLalu: 0, realIni: 0 }; },
        columns: [
          { key: "name", label: "Uraian seksi", type: "text", width: "17%" },
          { key: "nilai", label: "Nilai RAB (Rp)", type: "number", min: 0, width: "10%" },
          { key: "bobot", label: "Bobot %", type: "number", decimals: 3 },
          { key: "renLalu", label: "Rencana kum. lalu", type: "number", decimals: 3 },
          { key: "renIni", label: "Rencana periode ini", type: "number", decimals: 3 },
          { key: "renKum", label: "Rencana kum.", type: "computed", format: "percent", decimals: 3 },
          { key: "realLalu", label: "Realisasi kum. lalu", type: "number", decimals: 3 },
          { key: "realIni", label: "Realisasi periode ini", type: "number", decimals: 3 },
          { key: "realKum", label: "Realisasi kum.", type: "computed", format: "percent", decimals: 3 },
          { key: "dev", label: "Deviasi", type: "computed", format: "percent", decimals: 3 },
          { key: "prestasi", label: "Nilai prestasi (Rp)", type: "computed", format: "number", decimals: 0, width: "10%" }
        ] },
      { key: "keuangan", label: "Keuangan", type: "html", render: function (doc) { return lbFinance(doc); }, print: function (doc) { return lbFinance(doc); } },
      { key: "masalah", label: "C. Kendala utama dan keputusan yang dibutuhkan", type: "textarea", rows: 5 },
      { key: "foto", label: "D. Foto pilihan", type: "html", render: function (doc, c, ro) { return lbPhotoPicker(doc, ro); },
        print: function (doc) { var f = doc.data.fotoPilihan || []; return f.length ? '<h3>D. Foto pilihan</h3><div class="report__photos">' + f.map(function (x, i) { return '<figure><img alt="' + esc(x.caption || x.lh || "") + '" data-file-id="' + esc(x.ref) + '"><figcaption>' + (i + 1) + ". " + esc((x.lh || "") + (x.caption ? " · " + x.caption : "")) + "</figcaption></figure>"; }).join("") + "</div>" : ""; } },
      { key: "rencanaBerikut", label: "E. Rencana periode berikut", type: "textarea", rows: 4 }
    ],
    meta: function (doc) {
      var d = doc.data, o = periodOptions()[+d.bulan - 1];
      return [["BULAN KE-", d.bulan || ""], ["PERIODE", o ? o.label.replace(/^Bulan ke-\d+ · /, "") : ""], ["STATUS JADWAL", d.bulan ? statusDev(numv(d.deviasi)) : ""]];
    },
    compute: function (doc, c) {
      var d = doc.data; d.bulan = +d.bulan || ""; var total = c.items.length ? CA.rabTotal() : 0;
      if (d.bulan) { var s = weekInfo(periodWeeks(d.bulan).a); if (s) d.date = s.start; noOverride(doc, "LB-{S}-" + pad(d.bulan, 2)); }
      var rk = 0, re = 0;
      (d.rows || []).forEach(function (r, i) {
        r.no = c.calc.ROMAN[i] || String(i + 1);
        r.renKum = r4(numv(r.renLalu) + numv(r.renIni)); r.realKum = r4(numv(r.realLalu) + numv(r.realIni));
        r.dev = r4(r.realKum - r.renKum); r.prestasi = Math.round(r.realKum / 100 * total); rk += r.renKum; re += r.realKum;
      });
      d.rencanaKum = r4(rk); d.realisasiKum = r4(re); d.deviasi = r4(re - rk); d.statusJadwal = d.bulan ? statusDev(d.deviasi) : "";
      var sel = (d.fotoPilihan || []); if (sel.length > 6) d.fotoPilihan = sel.slice(0, 6);
    },
    validate: function (doc) {
      var m = [], d = doc.data;
      if (!(d.rows || []).length) m.push("Tabel progres per seksi kosong (tekan Isi otomatis)");
      var du = d.bulan && dupMsg(doc, "LB", function (x) { return +x.data.bulan === +d.bulan; }, "Laporan bulan ke-" + d.bulan); if (du) m.push(du);
      return m;
    },
    afterRender: function (el, doc, c, mount) {
      bindFill(el, "lb-fill", doc, mount, function (dd) {
        var b = lbBuild(+dd.data.bulan); if (!b) return false; dd.data.rows = b.rows; if (!dd.data.masalah) dd.data.masalah = b.masalah; return true;
      }, ["bulan", "Pilih bulan dulu."]);
      el.querySelectorAll("[data-d4-pick]").forEach(function (cb) {
        cb.onchange = function () {
          var all = lbPhotos(doc), old = doc.data.fotoPilihan || [], ref = cb.getAttribute("data-d4-pick");
          var sel = old.filter(function (x) { return x.ref !== ref; });   // idempoten: buang dulu, tambah bila tercentang
          if (cb.checked) {
            if (sel.length >= 6) { cb.checked = false; if (window.DAUI && DAUI.toast) DAUI.toast("Maksimal 6 foto pilihan untuk Laporan Bulanan.", "warn"); return; }
            var meta = all.filter(function (x) { return x.ref === ref; })[0];
            sel.push({ ref: ref, caption: meta ? meta.caption : "", lh: meta ? meta.lh : "" });
          }
          doc.data.fotoPilihan = sel;
          var n = el.querySelector("[data-d4-pickcount]"); if (n) n.textContent = sel.length;
          mount.markDirty();
        };
      });
    }
  };

  /* =========================================================
     OPN — Opname & BAKP
     ========================================================= */
  function lastOpn(doc) {
    var dt = doc.data.date || S.today();
    return S.docs.list({ type: "OPN", status: "disetujui", where: function (x) { return x.id !== doc.id && (x.data.date || "") < dt; } })
      .sort(function (a, b) { return (b.data.date || "").localeCompare(a.data.date || ""); })[0] || null;
  }
  function opnBuild(doc) {
    var items = CA.rabItems(), last = lastOpn(doc), dt = doc.data.date || S.today(), lalu = {};
    if (!items.length) return null;
    if (last) (last.data.rows || []).forEach(function (r) { if (r.wbs) lalu[r.wbs] = numv(r.volKum); });
    var lh = lhVolMap(last ? addDays(last.data.date, 1) : null, dt), rows = [];
    items.forEach(function (it) {
      var vl = numv(lalu[it.wbs]), vi = numv(lh[it.wbs]);
      if (vl > 0 || vi > 0) rows.push({ wbs: it.wbs, uraian: clean(it.name), sat: it.unit, volRab: it.vol, hs: it.hs, jml: it.jml, bobot: r4(it.bobotCalc), volLalu: r2(vl), volLH: r2(vi), volIni: r2(vi), ket: "" });
    });
    return rows;
  }
  function terminInfo(doc) {
    var ts = CA.termin(), prog = numv(doc.data.progress);
    if (!ts.length) return { none: true };
    var liveBill = function (x) {
      return ["draf", "dikembalikan", "ditolak"].indexOf(String(x.status || "").toLowerCase()) < 0;
    };
    var bills = S.docs.list({ type: "INV" }).filter(liveBill).concat(S.docs.list({ type: "BIL" }).filter(liveBill));
    var has = function (i) { return bills.some(function (x) { return x.data && x.data.termin !== "" && x.data.termin != null && +x.data.termin === i; }); };
    var bast2Ok = S.docs.list({ type: "BA", status: ["disetujui"] }).some(function (b) {
      var x = b.data || {};
      return x.jenis === "ST2" || /bast\s*-?\s*2|serah terima kedua/i.test(String(x.jenis || "") + " " + String(x.judul || ""));
    });
    var isRetensi = function (t) {
      return /retensi|pemeliharaan|bast\s*-?\s*2/i.test(String((t && t.label) || "") + " " + String((t && t.syarat) || ""));
    };
    var next = null, ok = null;
    for (var i = 0; i < ts.length; i++) {
      if (has(i)) continue;
      next = { t: ts[i], i: i };
      if (isRetensi(ts[i])) {
        if (bast2Ok && prog >= numv(ts[i].progress)) ok = next;
        else next.needBast2 = !bast2Ok;
      } else if (prog >= numv(ts[i].progress)) {
        ok = next;
      }
      break;
    }
    return { ts: ts, next: next, ok: ok, prog: prog, bast2Ok: bast2Ok };
  }
  function terminLabel(doc) { var ti = terminInfo(doc); return ti.none ? "—" : ti.ok ? "Termin " + ti.ok.t.no + " (" + ti.ok.t.label + ")" : "—"; }
  function opnBakp(doc, c, print) {
    var d = doc.data, ti = terminInfo(doc), p = c.project || {}, h = "";
    var ket = !d.date ? "" : "Pada hari ini, " + dayName(d.date) + ", " + F.date(d.date) + ", telah dilakukan pemeriksaan bersama atas kemajuan pekerjaan " + (p.name || "") + " dengan hasil progres fisik kumulatif sebesar " +
      F.num(d.progress, 3) + "% senilai " + F.rp(d.nilaiKum) + ", sehingga ";
    if (ti.none) ket += "belum dapat dikaitkan dengan termin karena kontrak/termin belum dibuat.";
    else if (ti.ok) ket += "memenuhi syarat Termin " + ti.ok.t.no + " (" + ti.ok.t.label + ", minimum " + F.num(ti.ok.t.progress, 1) + "%).";
    else if (ti.next && ti.next.needBast2) ket += "Termin " + ti.next.t.no + " (" + ti.next.t.label + ") menunggu persetujuan Berita Acara Serah Terima Kedua (BAST-2).";
    else if (ti.next) ket += "belum memenuhi syarat Termin " + ti.next.t.no + " (" + ti.next.t.label + ", minimum " + F.num(ti.next.t.progress, 1) + "%).";
    else ket += "seluruh termin telah ditagih.";
    h += '<h3>Berita Acara Kemajuan Pekerjaan (BAKP)</h3><p class="d4-bakp">' + esc(ket) + "</p>";
    if (print) h += '<div class="d4-ttd"><span>Mengetahui,</span><span class="d4-ttd__line"></span><strong>Pemberi Tugas</strong></div>';
    else if (ti.none) h += '<p class="small"><span class="badge badge--warn">Termin</span> Kontrak/termin belum ada. <a href="' + esc(S.href("KTR")) + '">Buka halaman Kontrak</a> untuk membuat termin.</p>';
    else if (ti.ok) h += '<p class="small"><span class="badge badge--ok">Termin</span> Memenuhi syarat Termin ' + ti.ok.t.no + ": setelah disetujui, tombol “Buat tagihan termin” membuat tagihan senilai " + esc(F.rp(ti.ok.t.value)) + ".</p>";
    else if (ti.next && ti.next.needBast2) h += '<p class="small"><span class="badge badge--warn">Retensi</span> ' + esc(ti.next.t.label) + ' belum dapat ditagih sebelum dokumen <strong>BAST-2 (ST2)</strong> disetujui.</p>';
    else h += '<p class="small"><span class="badge badge--neutral">Termin</span> ' + (ti.next ? "Termin berikutnya: " + esc(ti.next.t.label) + " (minimum " + F.num(ti.next.t.progress, 1) + "%)." : "Semua termin sudah ditagih.") + "</p>";
    return h;
  }
  var OPN = {
    type: "OPN", title: "Opname / BAKP", reportTitle: "OPNAME & BERITA ACARA KEMAJUAN PEKERJAAN", no: "OPN-{S}-{nn}", orientation: "landscape",
    page: "konstruksi/opname/", create: "Team Leader", approve: { check: "Head", approve: "CEO" },
    sign: [["Dibuat oleh", "Site Manager"], ["Diperiksa oleh", "Head Konstruksi"], ["Disetujui oleh", "CEO"]],
    intro: "Pemeriksaan volume bersama. Isi otomatis memuat semua item yang sudah terpasang (volume lalu dari opname disetujui sebelumnya + LH sejak itu). Selisih ukur vs LH lebih dari 5% wajib diberi alasan.",
    list: [
      { label: "Tanggal", get: function (d) { return F.dateShort(d.data.date); } },
      { label: "Minggu", get: function (d) { return esc(d.data.week ? "W" + d.data.week : ""); } },
      { label: "Progres lalu", num: true, get: function (d) { return F.pct(d.data.progressLalu, 3); } },
      { label: "Progres kum.", num: true, get: function (d) { return F.pct(d.data.progress, 3); } },
      { label: "Nilai prestasi", num: true, get: function (d) { return F.rp(d.data.nilaiKum); } }
    ],
    summary: function (d) { return "Progres " + F.pct(d.data.progress, 3) + " · " + F.rp(d.data.nilaiKum); },
    fields: [
      { key: "_holdBanner", type: "html", print: function () { return ""; },
        render: function (doc) {
          var wbs = (doc.data.rows || []).map(function (r) { return r.wbs; }).filter(Boolean);
          return holdPointBannerHtml(wbs.length ? holdPointBlocksFor(wbs) : activeHoldPoints());
        } },
      { key: "date", label: "Tanggal opname", type: "date", required: true, meta: true },
      { key: "week", label: "Minggu ke-", type: "select", options: weekOptions, meta: true, empty: "— pilih minggu —" },
      { key: "auto", label: "Isi otomatis", type: "html", print: function () { return ""; },
        render: function (doc, c, ro) { var l = lastOpn(doc); return fillButton("opn-fill", "Isi otomatis dari LH", "Memuat semua item terpasang. " + (l ? "Volume lalu dari " + l.no + "; volume periode ini dari LH sejak " + F.dateShort(l.data.date) + "." : "Belum ada opname disetujui sebelumnya — volume dihitung dari seluruh LH."), doc, ro); } },
      { key: "progressLalu", label: "Progres kumulatif lalu", type: "computed", format: "percent", decimals: 3 },
      { key: "progressIni", label: "Progres periode ini", type: "computed", format: "percent", decimals: 3 },
      { key: "progress", label: "Progres kumulatif", type: "computed", format: "percent", decimals: 3 },
      { key: "nilaiKum", label: "Nilai prestasi kumulatif (Rp)", type: "computed", format: "money" },
      { key: "rows", label: "Daftar volume terpasang", type: "table", printLabel: "", seedLabel: "Isi item dari LH", addLabel: "Tambah item",
        totals: ["jml", "nilai", "bobotKum"], fixedRows: false,
        seed: function (doc) { var r = opnBuild(doc); return r || []; },
        newRow: function () { return { wbs: "", uraian: "", sat: "", volRab: "", hs: "", jml: "", bobot: "", volLalu: 0, volLH: 0, volIni: 0, ket: "" }; },
        columns: [
          { key: "wbs", label: "Kode WBS", type: "wbs", width: "6%", fill: { uraian: "name", sat: "unit", volRab: "vol", hs: "hs", jml: "jml", bobot: function (it) { return r4(it.bobotCalc); } } },
          { key: "uraian", label: "Uraian", type: "text", width: "16%" },
          { key: "sat", label: "Sat", type: "text", width: "3%" },
          { key: "volRab", label: "Vol kontrak", type: "number", readonly: true },
          { key: "hs", label: "Harga satuan (Rp)", type: "number", readonly: true },
          { key: "jml", label: "Jumlah harga (Rp)", type: "number", readonly: true },
          { key: "bobot", label: "Bobot %", type: "number", readonly: true, decimals: 3 },
          { key: "volLalu", label: "Vol s.d. opname lalu", type: "number", min: 0 },
          { key: "volLH", label: "Usulan dari LH", type: "number", readonly: true, print: false },
          { key: "volIni", label: "Vol periode ini (hasil ukur)", type: "number", min: 0 },
          { key: "volKum", label: "Vol s.d. opname ini", type: "computed", format: "number", decimals: 2 },
          { key: "pct", label: "Progres item %", type: "computed", format: "percent", decimals: 1 },
          { key: "nilai", label: "Nilai prestasi s.d. ini (Rp)", type: "computed", format: "number", decimals: 0 },
          { key: "bobotKum", label: "Bobot prestasi s.d. ini %", type: "computed", format: "percent", decimals: 3 },
          { key: "ket", label: "Keterangan", type: "text", width: "10%" }
        ] },
      { key: "bakp", label: "BAKP", type: "html", render: function (doc, c) { return opnBakp(doc, c, false); }, print: function (doc, c) { return '<h3>Rekap</h3><table class="report__kv"><tr><th>Progres kumulatif lalu</th><td>:</td><td>' + esc(F.pct(doc.data.progressLalu, 3)) + '</td></tr><tr><th>Progres periode ini</th><td>:</td><td>' + esc(F.pct(doc.data.progressIni, 3)) + '</td></tr><tr><th>Progres kumulatif</th><td>:</td><td>' + esc(F.pct(doc.data.progress, 3)) + '</td></tr><tr><th>Nilai prestasi kumulatif</th><td>:</td><td>' + esc(F.rp(doc.data.nilaiKum)) + '</td></tr></table>' + opnBakp(doc, c, true); } },
      { key: "catatan", label: "Catatan", type: "textarea", rows: 3 }
    ],
    meta: function (doc) {
      var d = doc.data, last = lastOpn(doc), from = last ? addDays(last.data.date, 1) : ((S.project() || {}).start || d.date);
      return [["PERIODE OPNAME", from && d.date ? rangeLabel(from, d.date) : ""], ["OPNAME KE-", doc.seq || ""], ["TERMIN TERKAIT", terminLabel(doc)]];
    },
    compute: function (doc, c) {
      var d = doc.data; if (d.week !== "" && d.week != null) d.week = +d.week || "";
      if (!d.week && d.date) { var w = CA.weekOf(d.date); if (w > 0) d.week = w; }
      var map = byWbs(c.items), pk = 0, pl = 0, nk = 0;
      (d.rows || []).forEach(function (r) {
        var it = map[r.wbs];
        if (it) { if (r.volRab === "" || r.volRab == null) r.volRab = it.vol; if (r.hs === "" || r.hs == null) r.hs = it.hs; if (r.jml === "" || r.jml == null) r.jml = it.jml; if (r.bobot === "" || r.bobot == null) r.bobot = r4(it.bobotCalc); }
        var vr = numv(r.volRab), vk = numv(r.volLalu) + numv(r.volIni);
        r.volKum = r2(vk); r.pct = vr ? Math.min(100, vk / vr * 100) : 0;
        r.nilai = Math.round(Math.min(vk, vr || vk) * numv(r.hs)); r.bobotKum = r4(r.pct / 100 * numv(r.bobot));
        pk += r.bobotKum; nk += r.nilai;
        pl += (vr ? Math.min(100, numv(r.volLalu) / vr * 100) : 0) / 100 * numv(r.bobot);
        // kolom pengisi untuk laporan: pct & bobot lalu tidak disimpan terpisah
      });
      d.progress = r4(pk); d.progressLalu = r4(pl); d.progressIni = r4(pk - pl); d.nilaiKum = nk;
      var tr = terminInfo(doc); d.terminTerkait = tr.ok ? tr.ok.i : "";
    },
    validate: function (doc) {
      var m = [], d = doc.data;
      if (!(d.rows || []).length) m.push("Daftar volume kosong (tekan Isi otomatis)");
      (d.rows || []).forEach(function (r, i) {
        var u = numv(r.volLH), v = numv(r.volIni);
        if ((u ? Math.abs(v - u) / u > 0.05 : v > 0) && !String(r.ket || "").trim()) m.push("Alasan selisih >5% vs LH pada baris " + (i + 1) + " (" + (r.wbs || "?") + ")");
      });
      var blocks = holdPointBlocksFor((d.rows || []).filter(function (r) { return numv(r.volIni) > 0; }).map(function (r) { return r.wbs; }));
      blocks.forEach(function (b) { m.push("Hold-Point aktif pada " + b.doc.no + " (" + (b.tahap || "Inspeksi") + ") berstatus Tahan — tutup ketidaksesuaian terlebih dahulu"); });
      return m;
    },
    actions: [{
      label: "Buat tagihan termin", show: function (d) { return d.status === "disetujui"; },
      run: function (d) {
        var ti = terminInfo(d);
        if (ti.none) { sayMsg("Belum ada kontrak/termin. Buat kontrak dengan tabel termin dulu di halaman Kontrak."); return S.href("KTR"); }
        if (!ti.ok) {
          if (ti.next && ti.next.needBast2) sayMsg("Termin " + ti.next.t.no + " (" + ti.next.t.label + ") belum dapat ditagih karena Berita Acara Serah Terima Kedua (BAST-2) belum disetujui.");
          else sayMsg(ti.next ? "Progres " + F.num(d.data.progress, 3) + "% belum memenuhi syarat Termin " + ti.next.t.no + " (" + ti.next.t.label + ", minimum " + F.num(ti.next.t.progress, 1) + "%)." : "Semua termin sudah memiliki tagihan.");
          return;
        }
        var ktr = S.docs.list({ type: "KTR", status: ["disetujui"] })[0] || S.docs.list({ type: "KTR" })[0];
        var invUrl = DF.createFrom("INV", { data: { termin: ti.ok.i, kontrak: ktr ? ktr.id : "", opn: d.id, date: S.today(), nilai: ti.ok.t.value, ppnPct: 11, pphPct: 1.75 }, links: [d.id] }, "Dari " + d.no + " · termin " + ti.ok.t.no);
        var canD6 = true;
        try { if (window.DAPortal && DAPortal.allowedDecks) canD6 = DAPortal.allowedDecks(S.session()).indexOf("D6") >= 0; } catch (e) {}
        if (!canD6) {
          if (window.DAUI && DAUI.toast) DAUI.toast("Draf tagihan Termin " + ti.ok.t.no + " berhasil dibuat dan siap ditinjau tim Finance.", "ok");
          return "";
        }
        return invUrl;
      }
    }],
    afterRender: function (el, doc, c, mount) { bindFill(el, "opn-fill", doc, mount, function (dd) { var r = opnBuild(dd); if (!r || !r.length) return false; dd.data.rows = r; return true; }); }
  };

  [LH, ABS, LM, LB, OPN].forEach(function (s) { DF.define(s); });

  /* =========================================================
     Input lapangan (mobile) — menulis dokumen LH yang sama
     ========================================================= */
  function initLapangan(root) {
    var PH = window.matchMedia("(max-width: 560px)");
    var st = { allRecent: false, doc: null, isNew: false, dirty: false, timer: null, q: "", msg: "" };
    var sch = DF.schema("LH");
    function ro() { return !S.docs.perms(st.doc).edit; }
    function newDoc(date) {
      var d = S.docs.create("LH", { data: {} }, { persist: false }), c = DF.ctx();
      sch.fields.forEach(function (f) { if (f.default !== undefined && d.data[f.key] === undefined) d.data[f.key] = f.default; });
      d.data.date = date; d.data.pekerjaan = []; d.data.material = []; d.data.alat = []; d.data.foto = [];
      sch.init(d, c); DF.compute(d); st.doc = d; st.isNew = true; st.dirty = false;
    }
    function open(date, id) {
      flush();
      var hit = id ? S.docs.get(id) : null;
      if (hit && hit.type !== "LH") hit = null;
      if (!hit) { var ex = S.docs.list({ type: "LH", where: function (d) { return d.data.date === date; } }); hit = ex.filter(function (d) { return S.docs.perms(d).edit; })[0] || ex[0]; }
      if (hit) { st.doc = hit; st.isNew = false; st.dirty = false; DF.compute(hit); } else newDoc(date);
      render();
    }
    function flush() { if (st.dirty) doSave(); }
    function setSaved(t) { var e = root.querySelector("#d4l-saved"); if (e) e.textContent = t; }
    function doSave() {
      clearTimeout(st.timer);
      if (!st.doc || !st.dirty || ro()) return true;
      DF.compute(st.doc);
      var ok = S.docs.save(st.doc, st.isNew);
      if (ok) { st.isNew = false; st.dirty = false; setSaved("Draf tersimpan " + F.time(st.doc.updated)); metaLine(); }
      else setSaved("Gagal menyimpan — penyimpanan browser penuh");
      return ok;
    }
    function changed() { st.dirty = true; DF.compute(st.doc); live(); setSaved("Menyimpan…"); clearTimeout(st.timer); st.timer = setTimeout(doSave, 800); }
    window.addEventListener("beforeunload", flush);
    window.addEventListener("da:before-project-switch", flush);

    function metaLine() {
      var e = root.querySelector("#d4l-meta"); if (!e || !st.doc) return;
      var d = st.doc, n = CA.dayOf(d.data.date), w = CA.weekOf(d.data.date);
      e.innerHTML = "<strong>" + esc(d.no) + "</strong> · " + esc(dayName(d.data.date)) + " · hari ke-" + (n > 0 ? n : "?") + " · minggu " + (w > 0 ? w : "?") + " " + (d.status ? DF.statusBadge(d.status) : "") + (st.isNew ? ' <span class="muted small">(belum disimpan)</span>' : "");
    }
    function infoHtml(r) {
      var vr = numv(r.volRab);
      return "Kontrak " + F.num(vr, 2) + " " + esc(r.sat || "") + " · s.d. kemarin " + F.num(r.volLalu, 2) + " · kumulatif " + F.num(r.volKum, 2) + " (" + F.num(r.pct, 1) + "%)";
    }
    function holdBoxHtml() {
      var wbs = ((st.doc && st.doc.data && st.doc.data.pekerjaan) || []).map(function (r) { return r.wbs; }).filter(Boolean);
      return holdPointBannerHtml(wbs.length ? holdPointBlocksFor(wbs) : activeHoldPoints());
    }
    function live() {
      var d = st.doc.data;
      root.querySelectorAll("[data-info]").forEach(function (el) { var r = (d.pekerjaan || [])[+el.getAttribute("data-info")]; if (r) el.innerHTML = infoHtml(r); });
      var s = root.querySelector("#d4l-sum"); if (s) s.innerHTML = sumHtml();
      var t = root.querySelector("#d4l-tot"); if (t) t.textContent = F.num(sum((d.tenaga || []).map(function (x) { return x.jumlah; }))) + " orang";
      secSums(d);
      var hb = root.querySelector("#d4l-hold"); if (hb) hb.innerHTML = holdBoxHtml();
    }
    function secSums(d) {
      var n = function (a) { return (a || []).length; }, ph = (d.pekerjaan || []), kv = String(d.kendala || "").trim();
      var v = [d.cuacaPagi + " / " + d.cuacaSiang + " / " + d.cuacaSore + " · " + (d.jamEfektif !== "" && d.jamEfektif != null ? d.jamEfektif + " jam efektif" : "jam efektif –"),
        F.num(sum((d.tenaga || []).map(function (x) { return x.jumlah; }))) + " orang",
        n(ph) ? n(ph) + " item · progres " + F.pct(d.progresHari, 2) : "belum ada item",
        n(d.material) ? n(d.material) + " material" : "tidak ada", n(d.alat) ? n(d.alat) + " alat" : "tidak ada",
        kv ? (kv.length > 36 ? kv.slice(0, 36) + "…" : kv) : "tidak ada kendala", n(d.foto) ? n(d.foto) + " foto" : "belum ada foto"];
      root.querySelectorAll("[data-sum]").forEach(function (e) { e.textContent = v[+e.getAttribute("data-sum") - 1] || ""; });
    }
    function sumHtml() {
      var d = st.doc.data;
      return "<span>Progres hari ini <strong>" + F.pct(d.progresHari, 3) + "</strong></span><span>Kumulatif <strong>" + F.pct(d.kumReal, 2) + "</strong> · rencana " + F.pct(d.kumRencana, 2) + "</span>" +
        '<span class="' + (numv(d.deviasi) < 0 ? "d4l-neg" : "") + '">Deviasi <strong>' + signed(d.deviasi) + "</strong></span>";
    }

    function itemCard(r, i, dis) {
      return '<article class="d4l-card"><header><div><strong>' + esc(r.wbs) + "</strong> " + esc(r.uraian) + '</div><button type="button" class="d4l-x" data-act="del" data-sec="pekerjaan" data-i="' + i + '" aria-label="Hapus item ' + esc(r.wbs) + '"' + dis + ">×</button></header>" +
        '<details class="d4l-hd"><summary>Info kontrak dan kumulatif</summary><p class="d4l-info" data-info="' + i + '">' + infoHtml(r) + "</p></details>" +
        '<div class="d4l-stepper"><button type="button" data-act="step" data-sec="pekerjaan" data-k="vol" data-i="' + i + '" data-dir="-1" aria-label="Kurangi volume"' + dis + '>−</button>' +
        '<label class="sr-only" for="d4l-vol-' + i + '">Volume terpasang hari ini</label><input id="d4l-vol-' + i + '" type="number" inputmode="decimal" step="any" min="0" data-f="pekerjaan.' + i + '.vol" value="' + esc(r.vol) + '"' + dis + ">" +
        '<span class="d4l-unit">' + esc(r.sat || "") + '</span><button type="button" data-act="step" data-sec="pekerjaan" data-k="vol" data-i="' + i + '" data-dir="1" aria-label="Tambah volume"' + dis + ">+</button></div>" +
        '<input type="text" class="d4l-in" data-f="pekerjaan.' + i + '.lokasi" value="' + esc(r.lokasi) + '" placeholder="Lokasi / as (mis. Lt.1 as A–C)" aria-label="Lokasi ' + esc(r.wbs) + '"' + dis + "></article>";
    }
    function tenagaRow(t, i, dis) {
      return '<div class="d4l-trow"><span class="d4l-tn">' + esc(t.jenis) + (t.rencana !== "" && t.rencana != null ? '<small>rencana ' + esc(t.rencana) + "</small>" : "") + "</span>" +
        '<div class="d4l-stepper d4l-stepper--s"><button type="button" data-act="step" data-sec="tenaga" data-k="jumlah" data-i="' + i + '" data-dir="-1" aria-label="Kurangi ' + esc(t.jenis) + '"' + dis + '>−</button>' +
        '<input type="number" inputmode="numeric" min="0" step="1" data-f="tenaga.' + i + '.jumlah" value="' + esc(t.jumlah) + '" aria-label="Jumlah ' + esc(t.jenis) + '"' + dis + '><button type="button" data-act="step" data-sec="tenaga" data-k="jumlah" data-i="' + i + '" data-dir="1" aria-label="Tambah ' + esc(t.jenis) + '"' + dis + ">+</button></div></div>";
    }
    function photosHtml(dis) {
      var f = st.doc.data.foto || [];
      return (f.length ? '<div class="d4l-photos">' + f.map(function (m, i) {
        return '<figure><img alt="' + esc(m.caption || m.name) + '" data-file-id="' + esc(m.fileId) + '"><input type="text" class="d4l-in" data-f="foto.' + i + '.caption" value="' + esc(m.caption || "") + '" placeholder="Keterangan (kode WBS + lokasi)" aria-label="Keterangan foto ' + (i + 1) + '"' + dis + '>' +
          '<figcaption>' + esc(F.bytes(m.size || 0)) + (m.origSize && m.origSize > m.size ? " (asli " + esc(F.bytes(m.origSize)) + ")" : "") + '</figcaption><button type="button" class="btn btn--sm" data-act="delfoto" data-i="' + i + '"' + dis + ">Hapus foto</button></figure>";
      }).join("") + "</div>" : '<p class="muted small">Belum ada foto.</p>');
    }
    function listHtml(sec, fields, dis) {
      var rows = st.doc.data[sec] || [];
      return rows.map(function (r, i) {
        return '<article class="d4l-card d4l-card--s"><div class="d4l-g">' + fields.map(function (f) {
          return '<label class="' + (f.w || "") + '"><span>' + esc(f.l) + '</span><input type="' + (f.t || "text") + '"' + (f.t === "number" ? ' inputmode="decimal" step="any" min="0"' : "") + ' data-f="' + sec + "." + i + "." + f.k + '" value="' + esc(r[f.k]) + '"' + dis + "></label>";
        }).join("") + '</div><button type="button" class="btn btn--sm" data-act="del" data-sec="' + sec + '" data-i="' + i + '"' + dis + ">Hapus</button></article>";
      }).join("") || '<p class="muted small">Tidak ada.</p>';
    }
    var MAT_FIELDS = [{ k: "ref", l: "No. MR / PO", w: "w1" }, { k: "nama", l: "Material", w: "w2" }, { k: "sat", l: "Sat" }, { k: "vol", l: "Jumlah", t: "number" }, { k: "ket", l: "Kondisi" }];
    var ALAT_FIELDS = [{ k: "nama", l: "Alat", w: "w2" }, { k: "jumlah", l: "Jumlah", t: "number" }, { k: "jam", l: "Jam pakai", t: "number" }, { k: "ket", l: "Kondisi" }];
    function recents() {
      var l = S.docs.list({ type: "LH" }).sort(function (a, b) { return (b.data.date || "").localeCompare(a.data.date || ""); }).slice(0, PH.matches && !st.allRecent ? 3 : 8), more = PH.matches && !st.allRecent && S.docs.list({ type: "LH" }).length > 3;
      return l.map(function (d) { return '<button type="button" class="d4l-chip' + (st.doc && d.id === st.doc.id ? " is-on" : "") + '" data-act="open" data-date="' + esc(d.data.date) + '" data-id="' + esc(d.id) + '">' + esc(F.dateShort(d.data.date)) + ' <small>' + esc((S.STATUS[d.status] || [0, d.status])[1]) + "</small></button>"; }).join("") + (more ? '<button type="button" class="d4l-chip" data-act="allrecent">Tampilkan semua</button>' : "");
    }
    function render() {
      var openState = Array.prototype.map.call(root.querySelectorAll("details.d4l-sec"), function (x) { return x.open; });
      var d = st.doc, dd = d.data, P = S.docs.perms(d), dis = ro() ? " disabled" : "", hasRab = CA.rabItems().length > 0;
      var h = '<section class="d4l" aria-label="Input lapangan laporan harian">';
      h += '<div class="d4l-head"><div class="d4l-date"><label for="d4l-date">Tanggal laporan</label><input type="date" id="d4l-date" value="' + esc(dd.date) + '"></div>' +
        '<button type="button" class="btn" data-act="today">Hari ini</button></div>';
      h += '<div class="d4l-chips" role="group" aria-label="Laporan terakhir">' + recents() + "</div>";
      h += '<p class="d4l-net" id="d4l-net" role="status" hidden>Tidak ada sinyal. Isian dan foto tetap tersimpan di perangkat ini. Ajukan setelah sinyal kembali.</p>';
      h += '<p class="d4l-meta" id="d4l-meta"></p>';
      if (dis) h += '<p class="fx-lock">LH ini berstatus <strong>' + esc((S.STATUS[d.status] || [0, d.status])[1]) + "</strong> atau milik pengguna lain — hanya baca. " + (P.revise ? "Buat revisi dari halaman Harian. " : "") + '<a href="' + esc(S.href("LH", d.id) || "#") + '">Buka di Laporan harian</a></p>';
      h += '<p class="d4l-sum" id="d4l-sum" aria-live="polite">' + sumHtml() + "</p>";
      h += '<div id="d4l-hold">' + holdBoxHtml() + "</div>";
      h += '<details class="d4l-sec" open><summary>1. Cuaca dan jam kerja<span class="d4l-s1" data-sum="1"></span></summary><div class="d4l-g d4l-g--3">';
      [["cuacaPagi", "Pagi"], ["cuacaSiang", "Siang"], ["cuacaSore", "Sore"]].forEach(function (x) {
        h += '<label><span>' + x[1] + '</span><select data-f="' + x[0] + '"' + dis + ">" + CUACA.map(function (o) { return "<option" + (o === dd[x[0]] ? " selected" : "") + ">" + o + "</option>"; }).join("") + "</select></label>";
      });
      h += '</div><div class="d4l-g"><label><span>Jam kerja</span><input type="text" data-f="jamKerja" value="' + esc(dd.jamKerja) + '"' + dis + '></label><label><span>Jam efektif</span><input type="number" inputmode="decimal" min="0" max="24" data-f="jamEfektif" value="' + esc(dd.jamEfektif) + '"' + dis + "></label></div></details>";
      h += '<details class="d4l-sec" open><summary>2. Tenaga kerja <span id="d4l-tot" class="d4l-badge"></span><span class="d4l-s1" data-sum="2"></span></summary><div id="d4l-ten">' + (dd.tenaga || []).map(function (t, i) { return tenagaRow(t, i, dis); }).join("") + "</div>";
      var have = (dd.tenaga || []).map(function (t) { return t.jenis; });
      if (!dis) h += '<div class="d4l-add"><label class="sr-only" for="d4l-tadd">Tambah jenis tenaga</label><select id="d4l-tadd"><option value="">+ jenis tenaga lain…</option>' + tenagaJenis().filter(function (j) { return have.indexOf(j) < 0; }).map(function (j) { return "<option>" + esc(j) + "</option>"; }).join("") + '</select><button type="button" class="btn" data-act="addten">Tambah</button></div>';
      h += "</details>";
      h += '<details class="d4l-sec" open><summary>3. Pekerjaan hari ini<span class="d4l-s1" data-sum="3"></span></summary>';
      if (!hasRab) h += '<p class="fx-lock">Proyek ini belum punya RAB, jadi item pekerjaan belum bisa dipilih. Isi RAB di <a href="' + esc(S.href("RAB")) + '">Perencanaan → RAB</a>. Bagian lain tetap bisa diisi.</p>';
      else if (!dis) h += '<div class="d4l-search"><label for="d4l-q">Cari item RAB (kode atau nama)</label><input type="search" id="d4l-q" placeholder="mis. bekisting, 3.03, plester" autocomplete="off" value="' + esc(st.q) + '"><div id="d4l-res" class="d4l-res"></div></div>' +
        '<button type="button" class="btn btn--block d4l-big" data-act="fillplan">Isi item rencana minggu ini</button>';
      h += '<div id="d4l-items">' + ((dd.pekerjaan || []).length ? dd.pekerjaan.map(function (r, i) { return itemCard(r, i, dis); }).join("") : '<p class="muted small">Belum ada item. Cari item di atas atau isi dari rencana minggu ini.</p>') + "</div></details>";
      h += '<details class="d4l-sec"><summary>4. Material masuk<span class="d4l-s1" data-sum="4"></span></summary><div id="d4l-mat">' + listHtml("material", MAT_FIELDS, dis) + "</div>" +
        (dis ? "" : '<button type="button" class="btn btn--block" data-act="addrow" data-sec="material">+ Tambah material masuk</button>') + "</details>";
      h += '<details class="d4l-sec"><summary>5. Alat<span class="d4l-s1" data-sum="5"></span></summary><div id="d4l-alat">' + listHtml("alat", ALAT_FIELDS, dis) + "</div>" +
        (dis ? "" : '<button type="button" class="btn btn--block" data-act="addrow" data-sec="alat">+ Tambah alat</button>') + "</details>";
      h += '<details class="d4l-sec" open><summary>6. Kendala dan tindakan<span class="d4l-s1" data-sum="6"></span></summary><label class="d4l-l"><span>Kendala</span><textarea data-f="kendala" rows="3"' + dis + ">" + esc(dd.kendala) + '</textarea></label><label class="d4l-l"><span>Tindakan / usulan</span><textarea data-f="tindakan" rows="3"' + dis + ">" + esc(dd.tindakan) + "</textarea></label>" +
        '<div class="d4l-g"><label><span>Toolbox meeting</span><select data-f="toolbox"' + dis + "><option" + (dd.toolbox === "Ya" ? " selected" : "") + ">Ya</option><option" + (dd.toolbox === "Tidak" ? " selected" : "") + '>Tidak</option></select></label><label><span>Insiden / nyaris celaka</span><input type="text" data-f="insiden" value="' + esc(dd.insiden) + '"' + dis + "></label></div></details>";
      h += '<details class="d4l-sec" open><summary>7. Foto progres<span class="d4l-s1" data-sum="7"></span></summary>' + (dis ? "" : '<div class="d4l-cams"><label class="btn btn--primary d4l-big">Ambil foto<input type="file" accept="image/*" capture="environment" class="sr-only" id="d4l-cam"></label><label class="btn d4l-big">Pilih dari galeri<input type="file" accept="image/*" multiple class="sr-only" id="d4l-gal"></label></div><label class="small" style="display:inline-flex;align-items:center;gap:6px;margin:6px 0 2px;cursor:pointer"><input type="checkbox" id="d4l-wm" checked> Stempel tanggal, proyek &amp; GPS pada foto</label><p class="small muted" id="d4l-fmsg">Foto dikompres otomatis &amp; distempel agar sah untuk laporan.</p>') +
        '<div id="d4l-fotos">' + photosHtml(dis) + "</div></details>";
      var more = '<button type="button" class="btn" data-act="pdf">PDF</button><button type="button" class="btn" data-act="view">Laporan</button>';
      h += '<div class="d4l-foot" aria-label="Lainnya">' + more + "</div>";
      h += '<div class="d4l-bar" role="group" aria-label="Aksi laporan"><span id="d4l-saved" class="d4l-saved" aria-live="polite">' + (st.isNew ? (st.dirty ? "Belum disimpan" : "Draf baru — belum ada perubahan") : "Tersimpan " + esc(F.time(d.updated))) + "</span>" +
        (dis ? "" : '<button type="button" class="btn d4l-save" data-act="save">Simpan draf</button>') + (P.submit ? '<button type="button" class="btn btn--primary" data-act="ajukan">Ajukan</button>' : "") +
        '<span class="d4l-more">' + more + "</span></div>";
      root.innerHTML = h + "</section>";
      if (openState.length) root.querySelectorAll("details.d4l-sec").forEach(function (x, i) { if (openState[i] !== undefined) x.open = openState[i]; });
      if (PH.matches && !openState.length) { var op = root.querySelectorAll("details.d4l-sec[open]"); for (var oi = 1; oi < op.length; oi++) op[oi].open = false; if (!op.length) root.querySelector("details.d4l-sec").open = true; }
      metaLine(); live(); DF.loadImages(root); netState();
      if (st.q) searchRes();
    }
    function searchRes() {
      var box = root.querySelector("#d4l-res"); if (!box) return;
      var q = st.q.trim().toLowerCase(), have = (st.doc.data.pekerjaan || []).map(function (r) { return r.wbs; });
      if (!q) { box.innerHTML = ""; return; }
      var hits = CA.rabItems().filter(function (it) {
        if (have.indexOf(it.wbs) >= 0) return false;
        var hay = (it.wbs + " " + (it.name || "") + " " + (it.group || "") + " " + (it.subName || "") + " " + (it.secName || "")).toLowerCase();
        return hay.indexOf(q) >= 0;
      }).slice(0, 15);
      box.innerHTML = hits.length ? hits.map(function (it) {
        var ctx = [it.subName, it.group].filter(Boolean).join(" › ");
        return '<button type="button" class="d4l-hit" data-act="additem" data-wbs="' + esc(it.wbs) + '"><strong>' + esc(it.wbs) + "</strong> " + esc(clean(it.name)) + " <small>(" + esc(it.unit) + ")" + (ctx ? " · " + esc(ctx) : "") + "</small></button>";
      }).join("") : '<p class="muted small">Tidak ada item cocok.</p>';
    }
    function addItem(it) {
      var rows = st.doc.data.pekerjaan = st.doc.data.pekerjaan || [];
      var nm = clean(it.name);
      rows.push({ wbs: it.wbs, uraian: it.group ? "[" + it.group + "] " + nm : nm, sat: it.unit, volRab: it.vol, lokasi: "", vol: 0 });
    }
    function rerenderItems() {
      var box = root.querySelector("#d4l-items");
      if (box) box.innerHTML = (st.doc.data.pekerjaan || []).map(function (r, i) { return itemCard(r, i, ro() ? " disabled" : ""); }).join("") || '<p class="muted small">Belum ada item. Cari item di atas atau isi dari rencana minggu ini.</p>';
      live();
    }
    function rerenderSec(sec) {
      var dis = ro() ? " disabled" : "";
      if (sec === "pekerjaan") { rerenderItems(); return; }
      if (sec === "material") { var me = root.querySelector("#d4l-mat"); if (me) me.innerHTML = listHtml("material", MAT_FIELDS, dis); }
      else if (sec === "alat") { var ae = root.querySelector("#d4l-alat"); if (ae) ae.innerHTML = listHtml("alat", ALAT_FIELDS, dis); }
      else if (sec === "tenaga") { var te = root.querySelector("#d4l-ten"); if (te) te.innerHTML = (st.doc.data.tenaga || []).map(function (t, i) { return tenagaRow(t, i, dis); }).join(""); }
      live();
    }
    /* HP: satu langkah terbuka; yang lain tinggal ringkasan satu baris */
    var userTgl = false, userTglT = 0;   // toggle dari render() tidak boleh menggulir; hanya yang dipicu ketukan/papan ketik pada summary
    function markUser(e) {
      if (e.type === "keydown" && e.key !== "Enter" && e.key !== " ") return;
      if (e.target.closest && e.target.closest("details.d4l-sec > summary")) { userTgl = true; clearTimeout(userTglT); userTglT = setTimeout(function () { userTgl = false; }, 600); }
    }
    root.addEventListener("click", markUser, true); root.addEventListener("keydown", markUser, true);
    root.addEventListener("toggle", function (e) {
      var t = e.target; if (!PH.matches || !t.open || !t.classList || !t.classList.contains("d4l-sec")) return;
      root.querySelectorAll("details.d4l-sec[open]").forEach(function (x) { if (x !== t) x.open = false; });
      if (!userTgl) return;
      setTimeout(function () { try { t.scrollIntoView({ block: "start", behavior: "smooth" }); } catch (x) {} }, 60);
    }, true);
    function setPath(path, val) { DF.setP(st.doc.data, path, val); }

    root.addEventListener("input", function (e) {
      var t = e.target;
      if (t.id === "d4l-q") { st.q = t.value; searchRes(); return; }
      var p = t.getAttribute("data-f"); if (!p || !st.doc || ro()) return;
      var v = t.type === "number" ? (t.value === "" ? "" : +t.value) : t.value;
      setPath(p, v); changed();
    });
    root.addEventListener("change", function (e) {
      var t = e.target;
      if (t.id === "d4l-date") { if (t.value) open(t.value); return; }
      if (t.id === "d4l-cam" || t.id === "d4l-gal") { addPhotos(t); return; }
      var p = t.getAttribute("data-f"); if (p && t.tagName === "SELECT" && st.doc && !ro()) { setPath(p, t.value); changed(); }
    });
    root.addEventListener("click", async function (e) {
      var b = e.target.closest("[data-act]"); if (!b || !root.contains(b)) return;
      var act = b.getAttribute("data-act"), d = st.doc && st.doc.data, sec = b.getAttribute("data-sec"), i = +b.getAttribute("data-i");
      switch (act) {
        case "today": open(S.today()); break;
        case "allrecent": st.allRecent = true; root.querySelector(".d4l-chips").innerHTML = recents(); break;
        case "open": open(b.getAttribute("data-date"), b.getAttribute("data-id")); break;
        case "step": {
          var k = b.getAttribute("data-k"), row = d[sec][i], dir = +b.getAttribute("data-dir"), stp = sec === "tenaga" ? 1 : volStep(row.volRab);
          var nv = Math.max(0, Math.round((numv(row[k]) + dir * stp) * 1000) / 1000); row[k] = nv;
          var inp = root.querySelector('[data-f="' + sec + "." + i + "." + k + '"]'); if (inp) inp.value = nv; changed(); break;
        }
        case "del": {
          var okDel = await askMsg("Hapus baris " + (sec === "pekerjaan" ? "pekerjaan" : sec) + " ini?", { title: "Hapus baris", okLabel: "Hapus", danger: true });
          if (!okDel) break;
          d[sec].splice(i, 1); changed(); rerenderSec(sec); break;
        }
        case "addrow": {
          d[sec] = d[sec] || []; d[sec].push(sec === "material" ? { ref: "", nama: "", sat: "", vol: "", ket: "Baik" } : { nama: "", jumlah: 1, jam: "", ket: "Baik" });
          changed(); rerenderSec(sec);
          var last = root.querySelector("#d4l-" + (sec === "material" ? "mat" : "alat") + " .d4l-card:last-child input"); if (last) last.focus();
          break;
        }
        case "addten": {
          var sel = root.querySelector("#d4l-tadd"); if (!sel.value) { sel.focus(); break; }
          var tVal = sel.value;
          (d.tenaga = d.tenaga || []).push({ jenis: tVal, rencana: "", jumlah: 0, ket: "" });
          if (sel.selectedIndex >= 0) sel.remove(sel.selectedIndex); sel.value = "";
          changed(); rerenderSec("tenaga"); break;
        }
        case "additem": {
          var it = CA.findItem(b.getAttribute("data-wbs"));
          if (it) {
            addItem(it); st.q = ""; changed(); rerenderItems(); searchRes();
            var qi = root.querySelector("#d4l-q"); if (qi) { qi.value = ""; qi.focus(); }
          }
          break;
        }
        case "fillplan": {
          var w = CA.weekOf(d.date), have = (d.pekerjaan || []).map(function (r) { return r.wbs; }), n = 0;
          if (!w) { sayMsg("Tanggal ini di luar jadwal proyek (minggu " + w + ")."); break; }
          CA.rabItems().forEach(function (it2) { if (it2.plan && numv(it2.plan[w - 1]) > 0 && have.indexOf(it2.wbs) < 0) { addItem(it2); n++; } });
          if (!n) sayMsg("Tidak ada item rencana baru untuk minggu " + w + "."); else { changed(); rerenderItems(); }
          break;
        }
        case "delfoto": {
          var m = d.foto[i];
          var okFoto = await askMsg("Hapus foto ini?", { title: "Hapus foto", okLabel: "Hapus", danger: true });
          if (!okFoto) break;
          DAFiles.remove(m.fileId); d.foto.splice(i, 1); changed(); root.querySelector("#d4l-fotos").innerHTML = photosHtml(""); DF.loadImages(root); break;
        }
        case "save":
          if (!st.dirty) {
            setSaved(st.isNew ? "Belum ada perubahan" : "Sudah tersimpan " + F.time(st.doc.updated));
            if (window.DAUI && DAUI.toast) DAUI.toast(st.isNew ? "Belum ada perubahan" : "Tidak ada perubahan baru", "info");
            break;
          }
          if (doSave()) { setSaved("Tersimpan " + F.time(st.doc.updated)); }
          break;
        case "ajukan": {
          if (st.dirty) { if (!doSave()) break; }
          if (st.isNew) { sayMsg("Isi laporan harian terlebih dahulu sebelum mengajukan."); break; }
          var miss = []; if (!d.date) miss.push("Tanggal"); miss = miss.concat(sch.validate(st.doc, DF.ctx()) || []);
          if (miss.length) { sayMsg("Lengkapi dulu: " + miss.join(", "), "Tidak bisa diajukan"); break; }
          var sig = window.DASign && DASign.esign
            ? await DASign.esign({ title: "Ajukan & tanda tangani", text: "Anda mengajukan " + st.doc.no + " untuk diperiksa/disetujui. Tanda tangan Anda dibubuhkan sebagai pembuat.", okLabel: "Ajukan + tanda tangani", note: false })
            : { note: "Dari input lapangan" };
          if (!sig) break;
          sig.sign = true;
          if (!sig.note) sig.note = "Dari input lapangan";
          try { S.docs.transition(st.doc.id, "ajukan", sig); st.doc = S.docs.get(st.doc.id); render(); setSaved("LH diajukan ke Site Manager"); } catch (err) { sayMsg(err.message, "Gagal mengajukan"); }
          break;
        }
        case "pdf":
          if (st.dirty) { if (!doSave()) DF.compute(st.doc); }
          else if (st.isNew) DF.compute(st.doc);
          DF.print(st.doc); break;
        case "view":
          if (st.dirty) doSave();
          if (!st.isNew) location.href = S.href("LH", st.doc.id) + ":view";
          else sayMsg("Isi sesuatu dulu agar laporan tersimpan.");
          break;
      }
    });
    /* sinyal, tinggi tab bawah, dan papan ketik (bilah aksi tidak boleh tertutup) */
    function netState() { var n = root.querySelector("#d4l-net"); if (n) n.hidden = navigator.onLine !== false; }
    window.addEventListener("online", netState); window.addEventListener("offline", netState);
    root.addEventListener("focusin", function (e) {
      var t = e.target; if (t.id !== "d4l-q") return;
      setTimeout(function () { try { t.scrollIntoView({ block: "start", behavior: "smooth" }); } catch (x) { t.scrollIntoView(); } }, 320);
    });
    function addPhotos(input) {
      var files = Array.prototype.slice.call(input.files || []); if (!files.length || ro()) return;
      var msg = root.querySelector("#d4l-fmsg"), before = 0, after = 0;
      var wmEl = root.querySelector("#d4l-wm"), useWm = !wmEl || wmEl.checked;
      if (msg) msg.textContent = (useWm ? "Memberi stempel & mengompres " : "Mengompres & menyimpan ") + files.length + " foto…";
      files.reduce(function (pr, f) {
        return pr.then(function () { return DAFiles.upload(f, { preset: "laporan", watermark: useWm ? { docType: "LH", docNo: (st.doc && st.doc.no) || "LH" } : false }).then(function (m) { before += f.size; after += m.size; (st.doc.data.foto = st.doc.data.foto || []).push({ fileId: m.fileId, name: m.name, size: m.size, origSize: m.origSize, w: m.w, h: m.h, type: m.type, caption: "" }); }); });
      }, Promise.resolve()).then(function () {
        changed(); doSave(); root.querySelector("#d4l-fotos").innerHTML = photosHtml(""); DF.loadImages(root);
        if (msg) msg.textContent = files.length + " foto tersimpan · " + F.bytes(before) + " → " + F.bytes(after);
        input.value = "";
      }).catch(function (err) { if (msg) msg.textContent = "Gagal: " + err.message; sayMsg(err.message); });
    }
    var h = decodeURIComponent(location.hash.slice(1)).split(":");
    if (h[0] === "LH" && h[1] && S.docs.get(h[1])) { var dc = S.docs.get(h[1]); open(dc.data.date, dc.id); } else open(S.today());
  }

  /* =========================================================
     Ringkasan D4
     ========================================================= */
  function createLhToday() {
    var d = S.docs.create("LH", { data: {} }, { persist: false }), sch = DF.schema("LH");
    sch.fields.forEach(function (f) { if (f.default !== undefined && d.data[f.key] === undefined) d.data[f.key] = f.default; });
    d.data.date = S.today(); d.data.pekerjaan = []; d.data.material = []; d.data.alat = []; d.data.foto = [];
    sch.init(d, DF.ctx()); DF.compute(d); S.docs.save(d, true); return d;
  }
  function initHome(root) {
    var p = S.project(), today = S.today(), items = CA.rabItems(), hasRab = items.length > 0;
    var real = CA.realisasi({ upTo: today }).total, plan = hasRab ? CA.planCumAt(today) : 0, dev = real - plan, w = CA.weekOf(today), tot = (p && p.weeks) || 0;
    var h = holdPointBannerHtml(activeHoldPoints()) + '<div class="d4-grid">';
    h += '<section class="panel d4-card"><h2>Progres proyek</h2>';
    if (!hasRab) h += '<p class="muted">Proyek ini belum punya RAB/jadwal, jadi progres belum bisa dihitung. Isi dulu di <a href="' + esc(S.href("RAB")) + '">Perencanaan → RAB</a> dan <a href="' + esc(S.href("JDW")) + '">Jadwal</a>.</p>';
    else h += '<p class="muted small">' + esc(p.name) + " · " + (w > 0 ? "hari ke-" + CA.dayOf(today) + ", minggu " + w + (tot ? " dari " + tot : "") : "belum mulai (" + F.date(p.start) + ")") + "</p>" +
      '<div class="d4-bar"><span>Rencana</span><div class="d4-bar__t"><i style="width:' + Math.min(100, plan) + '%" class="d4-bar__p"></i></div><strong>' + F.pct(plan, 2) + "</strong></div>" +
      '<div class="d4-bar"><span>Realisasi</span><div class="d4-bar__t"><i style="width:' + Math.min(100, real) + '%" class="d4-bar__r"></i></div><strong>' + F.pct(real, 2) + "</strong></div>" +
      "<p>Deviasi <strong>" + signed(dev) + "</strong> " + statusDevBadge(dev) + '</p><p class="small muted">Realisasi dari ' + CA.realisasi({ upTo: today }).reports + " LH yang diajukan/disetujui.</p>";
    h += "</section>";
    var lh = S.docs.list({ type: "LH", where: function (d) { return d.data.date === today; } })[0];
    h += '<section class="panel d4-card"><h2>LH hari ini</h2>';
    if (lh) h += "<p><strong>" + esc(lh.no) + "</strong> " + DF.statusBadge(lh.status) + "</p><p class=\"small muted\">" + esc(dayName(today) + ", " + F.date(today)) + " · progres " + F.pct(lh.data.progresHari, 3) + " · " + (lh.data.pekerjaan || []).length + ' item</p><div class="btn-row"><a class="btn btn--primary" href="' + esc(S.base() + "konstruksi/lapangan/#LH:" + lh.id) + '">Lanjut isi di lapangan</a><a class="btn" href="' + esc(S.href("LH", lh.id)) + '">Buka laporan</a></div>';
    else h += '<p>Belum ada LH untuk <strong>' + esc(dayName(today) + ", " + F.date(today)) + '</strong>.</p><button type="button" class="btn btn--primary btn--lg" id="d4-newlh">+ Buat LH hari ini</button>';
    h += "</section>";
    var pend = S.docs.pending().filter(function (d) { return D4TYPES.indexOf(d.type) >= 0; });
    h += '<section class="panel d4-card"><h2>Perlu tindakan saya <span class="badge badge--' + (pend.length ? "warn" : "neutral") + '">' + pend.length + "</span></h2>";
    h += pend.length ? '<ul class="d4-list is-short">' + pend.slice(0, 8).map(function (d) { return '<li><a href="' + esc(S.href(d.type, d.id)) + '"><strong>' + esc(d.no) + "</strong></a> " + DF.statusBadge(d.status) + ' <span class="small muted">' + esc(D4NAMES[d.type] || d.type) + (d.data && d.data.date ? " · " + F.dateShort(d.data.date) : "") + "</span></li>"; }).join("") + "</ul>" + (pend.length > 3 ? '<button type="button" class="btn d4-moreb" data-more>Tampilkan semua (' + pend.length + ")</button>" : "") : '<p class="muted">Tidak ada dokumen D4 yang menunggu pemeriksaan atau persetujuan Anda.</p>';
    h += "</section></div>";

    var cnt = {}; D4TYPES.forEach(function (t) { cnt[t] = S.docs.list({ type: t }); });
    var STs = ["draf", "diajukan", "diperiksa", "disetujui", "dikembalikan"];
    h += '<section class="panel d4-wide"><details class="d4-tbl"' + (window.matchMedia("(max-width: 560px)").matches ? "" : " open") + '><summary><h2>Dokumen D4 per jenis dan status</h2></summary><div class="table-wrap"><table class="table"><thead><tr><th>Jenis</th>' + STs.map(function (s) { return '<th class="num">' + S.STATUS[s][1] + "</th>"; }).join("") + '<th class="num">Total</th></tr></thead><tbody>';
    D4TYPES.forEach(function (t) {
      h += '<tr><td><a href="' + esc(S.href(t)) + '"><strong>' + t + "</strong> · " + esc(D4NAMES[t]) + "</a></td>" + STs.map(function (s) { return '<td class="num">' + cnt[t].filter(function (d) { return d.status === s; }).length + "</td>"; }).join("") + '<td class="num"><strong>' + cnt[t].length + "</strong></td></tr>";
    });
    h += "</tbody></table></div></details></section>";

    var ts = CA.termin(), inv = S.docs.list({ type: "INV" }).concat(S.docs.list({ type: "BIL" }));
    var flow = [["RAB", items.length + " item", hasRab ? F.rp(CA.rabTotal()) : "belum ada", S.href("RAB")], ["LH", cnt.LH.length + " laporan", cnt.LH.filter(function (d) { return d.status === "disetujui"; }).length + " disetujui", S.href("LH")],
      ["LM", cnt.LM.length + " laporan", "rencana vs realisasi", S.href("LM")], ["OPN", cnt.OPN.length + " opname", cnt.OPN.filter(function (d) { return d.status === "disetujui"; }).length + " disetujui", S.href("OPN")], ["Termin", inv.length + " tagihan", ts.length ? "dari " + ts.length + " termin" : "kontrak belum ada", S.href("INV")]];
    h += '<section class="panel d4-wide"><h2>Alur progres ke penagihan</h2><ol class="d4-flow">' + flow.map(function (f) { return '<li><a href="' + esc(f[3]) + '"><strong>' + esc(f[0]) + "</strong><span>" + esc(f[1]) + "</span><small>" + esc(f[2]) + "</small></a></li>"; }).join("") + "</ol>" +
      '<details class="d4-hd"><summary>Cara kerja alur ini</summary><p class="small muted">RAB menjadi dasar bobot → LH mencatat volume harian → LM/LB merangkum terhadap Kurva S → OPN memeriksa volume bersama → tagihan termin (D6) dibuat dari opname yang disetujui.</p></details></section>';
    root.innerHTML = h;
    var mb = root.querySelector("[data-more]"); if (mb) mb.onclick = function () { root.querySelector(".d4-list").classList.remove("is-short"); mb.remove(); };
    var nb = root.querySelector("#d4-newlh");
    if (nb) nb.onclick = function () { var d = createLhToday(); location.href = S.base() + "konstruksi/lapangan/#LH:" + d.id; };
  }

  /* HP: ukur tinggi tab bawah dan papan ketik agar bilah aksi lengket tidak tertutup (dipakai semua halaman D4) */
  function d4Viewport() {
    if (window.__d4ViewportBound) return; window.__d4ViewportBound = true;
    var b = document.body, vv = window.visualViewport;
    function tabH() { var t = document.querySelector(".mtabs"); if (t && t.offsetHeight) b.style.setProperty("--d4l-tab", t.offsetHeight + "px"); }
    function kb() {
      if (!vv) return;
      var h = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      b.classList.toggle("d4l-kb", h > 120); b.style.setProperty("--d4l-kb", (h > 120 ? h : 0) + "px");
    }
    tabH(); window.addEventListener("resize", tabH);
    if (vv) { vv.addEventListener("resize", kb); vv.addEventListener("scroll", kb); }
    document.addEventListener("focusout", function () { setTimeout(function () { var a = document.activeElement; if (!a || !/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) { b.classList.remove("d4l-kb"); kb(); } }, 150); });
    document.addEventListener("focusin", function (e) {
      var t = e.target; if (!t.closest || !t.closest(".fx-form, .d4l") || !/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.type === "file" || t.id === "d4l-q") return;
      setTimeout(function () { try { t.scrollIntoView({ block: "center", behavior: "smooth" }); } catch (x) { t.scrollIntoView(); } }, 320);
    });
  }

  /* ---------------- mulai ---------------- */
  S.ready().then(function () {
    d4Viewport();
    var l = document.getElementById("d4-lapangan"); if (l) initLapangan(l);
    var hm = document.getElementById("d4-home"); if (hm) initHome(hm);
  });
})();
