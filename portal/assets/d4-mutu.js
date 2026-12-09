/* =========================================================
   do/ing architecture — D4 Konstruksi: mutu & logistik
   MR Permintaan Material · LPI Inspeksi · NCR Ketidaksesuaian · CCO Perubahan · BA Berita Acara
   Semua lewat DAForms.define (lihat docs/panduan-pengembangan-portal.md). Dimuat SETELAH forms.js.
   ========================================================= */
(function () {
  "use strict";
  if (!window.DAForms || !window.DAStore) return;
  var S = DAStore, F = S.fmt, esc = F.esc, D = DAForms;

  /* ---------------- pembantu umum ---------------- */
  function pad(n) { return String(n).padStart(2, "0"); }
  function today() { return S.today(); }
  function addDays(iso, n) {
    var d = new Date(iso + "T00:00:00"); d.setDate(d.getDate() + n);
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }
  function r2(x) { return Math.round((+x || 0) * 100) / 100; }
  function key(s) { return String(s || "").trim().toLowerCase(); }
  function editable(d) { return ["draf", "dikembalikan", "aktif"].indexOf(d.status) >= 0; }
  function badge(kind, text) { return '<span class="badge badge--' + kind + '">' + esc(text) + "</span>"; }
  function sum(rows, k) { return (rows || []).reduce(function (a, r) { return a + (+r[k] || 0); }, 0); }
  function userName(u) { var x = (S.users() || []).filter(function (y) { return y.username === u; })[0]; return x ? x.name : (u || ""); }
  function dayName(iso) { return iso ? ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"][new Date(iso + "T00:00:00").getDay()] : ""; }
  function cut(s, n) { s = String(s || ""); return s.length > n ? s.slice(0, n - 1) + "…" : s; }

  var _cache = {};
  function cached(k, fn) {   // cache pendek agar hitungan per baris tidak membaca ulang penyimpanan
    var t = Date.now(), h = _cache[k];
    if (h && t - h.t < 400) return h.v;
    var v = fn(); _cache[k] = { t: t, v: v }; return v;
  }
  function bust() { _cache = {}; }
  function docsOf(type) { return cached("docs:" + type, function () { return S.docs.list({ type: type }); }); }

  /* periode material P1..Pn (2 minggu), n mengikuti jumlah minggu Jadwal & Kurva S */
  function weekNow() { return DACalc.weekOf(today()); }
  function nPeriod() { return Math.max(1, Math.ceil((S.data("weeks") || []).length / 2)) || 6; }
  function periodNow() { return Math.min(nPeriod(), Math.max(1, Math.ceil((weekNow() || 1) / 2))); }
  function periodEnd(p) { var wk = S.data("weeks") || [], b = wk[p * 2 - 1] || wk[(p - 1) * 2]; return b ? b.end : null; }
  function periodStart(p) { var w = (S.data("weeks") || [])[(p - 1) * 2]; return w ? w.start : null; }
  function periodLabel(p) {
    var wk = S.data("weeks") || [], a = wk[(p - 1) * 2], b = wk[p * 2 - 1] || a;
    return "P" + p + " · W" + (2 * p - 1) + "–W" + (2 * p) + (a ? " (" + F.dateShort(a.start) + "–" + F.dateShort(b.end) + ")" : "");
  }

  /* harga bahan dari DHSP */
  function bahanMap() {
    return cached("bahan", function () {
      var m = {}; ((S.data("dhsp") || {}).bahan || []).forEach(function (b) { var k = key(b.name); if (k && !m[k]) m[k] = b; });
      return m;
    });
  }
  function harga(nama) { var b = bahanMap()[key(nama)]; return b ? (+b.price || 0) : 0; }

  /* saran nama material: satu datalist bersama (DHSP bahan + kebutuhan material proyek) */
  function ensureBahanList(root) {
    var dl = document.getElementById("mt-bahan-dl");
    if (!dl) {
      dl = document.createElement("datalist"); dl.id = "mt-bahan-dl";
      var seen = {}, names = [];
      (S.data("material") || []).forEach(function (m) { if (m.name && !seen[key(m.name)]) { seen[key(m.name)] = 1; names.push(m.name); } });
      ((S.data("dhsp") || {}).bahan || []).forEach(function (b) { if (b.name && !seen[key(b.name)]) { seen[key(b.name)] = 1; names.push(b.name); } });
      dl.innerHTML = names.map(function (n) { return '<option value="' + esc(n) + '">'; }).join("");
      document.body.appendChild(dl);
    }
    root.querySelectorAll('input[data-path$=".nama"]').forEach(function (i) { i.setAttribute("list", "mt-bahan-dl"); });
  }

  /* ======================================================
     MR — Permintaan Material
     ====================================================== */
  function ordered(mrId) {   // volume per material yang sudah dipesan lewat PO yang menautkan MR ini
    return cached("ord:" + mrId, function () {
      var by = {};
      docsOf("PO").forEach(function (po) {
        if (!po.data || po.data.mr !== mrId) return;
        (po.data.items || []).forEach(function (it) { var k = key(it.nama); by[k] = (by[k] || 0) + (+it.vol || 0); });
      });
      return by;
    });
  }

  D.define({
    type: "MR", title: "Permintaan Material", reportTitle: "PERMINTAAN MATERIAL", newLabel: "Buat permintaan material",
    no: "MR-{S}-{nnn}", orientation: "portrait", create: "Staff", approve: { check: "Team Leader", approve: "Head" },
    sign: [["Dibuat oleh", "Pelaksana Lapangan"], ["Diperiksa oleh", "Site Manager"], ["Disetujui oleh", "Head Konstruksi"]],
    intro: "Daftar material yang diminta ke Pengadaan. “Isi otomatis” menghitung kebutuhan periode dari Kalender & material (volume RAB × koefisien AHSP proyek × jadwal harian/mingguan); setelah disetujui, tekan “Buat PO dari MR ini”.",
    list: [
      { label: "Tanggal", get: function (d) { return F.dateShort(d.data.date); } },
      { label: "Perlu tanggal", get: function (d) { return F.dateShort(d.data.perlu); } },
      { label: "Isi", get: function (d) { var it = d.data.items || []; return esc(it.length + " material" + (it.length ? " — " + cut(it[0].nama, 36) + (it.length > 1 ? ", …" : "") : "")); } },
      { label: "Prioritas", get: function (d) { return d.data.prioritas === "Mendesak" ? badge("warn", "Mendesak") : badge("neutral", d.data.prioritas || "Normal"); } }
    ],
    summary: function (d) { return (d.data.items || []).length + " material"; },
    init: function (d) {
      var p = +d.data.periode || periodNow(), st = periodStart(p);
      d.data.perlu = st && st > today() ? st : today();
      if (d.data.perlu < addDays(today(), 3)) d.data.prioritas = "Mendesak";
    },
    onChange: function (d, p, v) {
      if (p === "periode") { var st = periodStart(+v); d.data.perlu = st && st > today() ? st : today(); }
      if ((p === "periode" || p === "perlu") && d.data.perlu) d.data.prioritas = d.data.perlu < addDays(today(), 3) ? "Mendesak" : "Normal";
    },
    meta: function (d, c) {
      return [["TANGGAL", F.date(d.data.date)], ["PERIODE MATERIAL", d.data.periode ? periodLabel(+d.data.periode) : ""],
        ["DIBUTUHKAN TANGGAL", F.date(d.data.perlu)], ["PRIORITAS", d.data.prioritas || ""]];
    },
    validate: function (d) {
      var m = [], it = d.data.items || [];
      if (!it.length) m.push("minimal satu material");
      it.forEach(function (r, i) { if (!r.nama || !(+r.vol > 0)) m.push("baris " + (i + 1) + " (nama & volume)"); });
      return m;
    },
    afterRender: function (el, d) { if (editable(d)) ensureBahanList(el); },
    actions: [{
      label: "Buat PO dari MR ini", show: function (d) { return d.status === "disetujui"; },
      run: function (d) {
        var ord = ordered(d.id), items = [], tot = 0;
        (d.data.items || []).forEach(function (r) {
          var sisa = r2((+r.vol || 0) - (ord[key(r.nama)] || 0));
          if (r.nama && sisa > 0) { var h = (+r.hargaPasar > 0 ? +r.hargaPasar : harga(r.nama)), j = Math.round(sisa * h); tot += j; items.push({ kode: r.kode || "", nama: r.nama, sat: r.sat || "", vol: sisa, harga: h, jumlah: j, wbs: r.wbs || "" }); }
        });
        if (!items.length) throw new Error("Semua material pada MR ini sudah dipesan lewat PO.");
        var mv = d.data.vendor && !/^Kategori |^Belum ditentukan$/i.test(d.data.vendor) ? d.data.vendor : "";
        var url = D.createFrom("PO", { data: { mr: d.id, vendor: mv, kirim: d.data.perlu || "", date: today(), items: items, total: tot }, links: [d.id] }, "Dari " + d.no);
        bust(); return url;
      }
    }, {
      label: "Bandingkan 3 vendor (RFQ)", show: function (d) { return d.status === "disetujui" && (d.data.items || []).length > 0; },
      run: function (d) {
        var ord = ordered(d.id), items = [];
        (d.data.items || []).forEach(function (r) {
          var sisa = r2((+r.vol || 0) - (ord[key(r.nama)] || 0));
          if (r.nama && sisa > 0) { var h = (+r.hargaPasar > 0 ? +r.hargaPasar : harga(r.nama)); items.push({ kode: r.kode || "", nama: r.nama, sat: r.sat || "", vol: sisa, h1: h || "", h2: "", h3: "", wbs: r.wbs || "" }); }
        });
        if (!items.length) throw new Error("Semua material pada MR ini sudah dipesan lewat PO.");
        var mv = d.data.vendor && !/^Kategori |^Belum ditentukan$/i.test(d.data.vendor) ? d.data.vendor : "";
        return D.createFrom("RFQ", { data: { mr: d.id, v1: mv, perlu: d.data.perlu || "", date: today(), items: items, itemsInit: true }, links: [d.id] }, "RFQ dari " + d.no);
      }
    }, {
      label: "Kirim MR via WhatsApp", show: function (d) { return (d.data.items || []).length > 0; },
      run: function (d) {
        var p = S.project() || {}, x = d.data || {};
        var lines = [
          "*PERMINTAAN MATERIAL — " + d.no + "*",
          "Proyek: " + (p.name || p.code || "-") + (p.location ? " (" + p.location + ")" : ""),
          "Perlu tgl: " + (x.perlu ? F.date(x.perlu) : "-") + " · Prioritas: " + (x.prioritas || "Normal"),
          (x.vendor ? "Vendor acuan: " + x.vendor : ""),
          "",
          "*Daftar Material:*"
        ].filter(Boolean);
        (x.items || []).forEach(function (r, i) {
          lines.push((i + 1) + ". " + (r.nama || "-") + " — " + (+r.vol || 0) + " " + (r.sat || "") + (r.wbs ? " [WBS " + r.wbs + "]" : "") + (r.tgl ? " · perlu " + F.dateShort(r.tgl) : ""));
        });
        if (x.catatan) lines.push("", "Catatan: " + x.catatan);
        lines.push("", "Dikirim dari portal do/ing architecture.");
        window.open("https://wa.me/?text=" + encodeURIComponent(lines.join("\n")), "_blank", "noopener,noreferrer");
      }
    }],
    fields: [
      { key: "date", label: "Tanggal permintaan", type: "date", required: true, meta: true },
      { key: "periode", label: "Periode material", type: "select", required: true, meta: true, default: function () { return String(periodNow()); },
        options: function () { var o = []; for (var p = 1; p <= nPeriod(); p++) o.push({ value: String(p), label: periodLabel(p) }); return o; },
        help: "Patokan jadwal material (tiap periode 2 minggu dari Jadwal & Kurva S)." },
      { key: "perlu", label: "Dibutuhkan tanggal", type: "date", required: true, meta: true, help: "Kurang dari 3 hari dari hari ini otomatis berprioritas Mendesak." },
      { key: "prioritas", label: "Prioritas", type: "select", options: ["Normal", "Mendesak"], default: "Normal", meta: true },
      { key: "_s1", type: "section", label: "Daftar material" },
      { key: "items", label: "Material diminta", type: "table", required: true, addLabel: "Tambah material",
        seedLabel: "Isi otomatis dari kebutuhan periode",
        seed: function (d, c) {
          var p = +d.data.periode || periodNow(), out = [], a = periodStart(p), b = periodEnd(p);
          /* utama: kebutuhan dari Kalender & material (RAB × AHSP proyek × jadwal harian/mingguan), dalam satuan beli riil bila ada */
          if (window.DAKalender && DAKalender.mats && a && b) {
            var K = DAKalender.mats(a, b, d.id);   // sudah dikurangi stok gudang (STK) + PO aktif + MR lain yang belum jadi PO
            K.list.forEach(function (x) {
              out.push({ kode: x.code || "", nama: x.name, sat: x.buy ? x.buy.unit : x.unit, vol: x.buy ? x.buy.n : r2(Math.ceil(x.qty * 100) / 100), wbs: x.for.length === 1 ? x.for[0] : "",
                tgl: x.needDate || d.data.perlu || today(), hargaPasar: x.buy && x.buy.price > 0 ? x.buy.price : 0,
                ket: "Kalender: " + r2(x.qty) + " " + x.unit + ", dipakai " + F.dateShort(x.first) + " (H−" + (x.lead || 0) + ")" + (x.buy && x.buy.merek ? " · " + x.buy.merek : "") + (x.for.length > 1 ? " · WBS " + x.for.join(", ") : "") });
            });
            if (out.length) return out;
          }
          (c.data("material") || []).forEach(function (m) {   // cadangan: rencana material lama per periode
            var v = +(m.periods || [])[p - 1] || 0;
            if (v > 0) out.push({ nama: m.name, sat: m.unit || "", vol: r2(Math.ceil(v * 100) / 100), wbs: "", tgl: d.data.perlu || today(), ket: "" });
          });
          return out;
        },
        newRow: function (d) { return { tgl: d.data.perlu || today() }; },
        columns: [
          { key: "nama", label: "Material", type: "text", width: "24%", placeholder: "ketik / pilih saran" },
          { key: "sat", label: "Sat", type: "text", width: "7%" },
          { key: "vol", label: "Volume", type: "number", width: "9%" },
          { key: "wbs", label: "WBS pemakai", type: "wbs", width: "15%" },
          { key: "tgl", label: "Perlu tanggal", type: "date", width: "11%" },
          { key: "ket", label: "Keterangan", type: "text", width: "14%" },
          { key: "dipesan", label: "Sudah dipesan", type: "computed", format: "number", decimals: 2, width: "9%",
            calc: function (r, d) { return r2(ordered(d.id)[key(r.nama)] || 0); } },
          { key: "sisa", label: "Belum dipesan", type: "computed", format: "number", decimals: 2, width: "9%",
            calc: function (r) { return Math.max(0, r2((+r.vol || 0) - (+r.dipesan || 0))); } }
        ] },
      { key: "catatan", label: "Catatan", type: "textarea" }
    ]
  });

  /* ======================================================
     LPI — Laporan Pemeriksaan / Inspeksi
     ====================================================== */
  function ncrFor(lpiId, i) {
    return docsOf("NCR").filter(function (n) { return n.data && n.data.lpi === lpiId && n.data.lpiRow === i; })[0] || null;
  }
  function weekIn(txt, w) {   // "W1–W9", "W1, W6–W10", "3" → apakah minggu w termasuk
    var re = /W?\s*(\d+)(?:\s*[–\-]\s*W?\s*(\d+))?/gi, m, ok = false, t = String(txt == null ? "" : txt);
    while ((m = re.exec(t))) { var a = +m[1], b = m[2] ? +m[2] : a; if (w >= Math.min(a, b) && w <= Math.max(a, b)) ok = true; }
    return ok;
  }

  var STATUS_LPI = ["Sesuai", "Perlu konfirmasi", "Tidak sesuai"];
  function kesBadge(v) { return v === "Tahan" ? badge("bad", v) : v === "Lanjut dengan catatan" ? badge("warn", v) : v ? badge("ok", v) : ""; }

  D.define({
    type: "LPI", title: "Laporan Inspeksi", reportTitle: "LAPORAN PEMERIKSAAN / INSPEKSI", newLabel: "Buat laporan inspeksi",
    no: "LPI-{S}-{nnn}", orientation: "portrait", create: "Team Leader", approve: { check: "Team Leader", approve: "Head" },
    sign: [["Dibuat oleh", "Team Leader / Site Manager"], ["Diperiksa oleh", "Head Konstruksi"], ["Disetujui oleh", "Head Konstruksi"]],
    intro: "Pemeriksaan sesuai titik RPB. Butir berstatus Tidak sesuai dapat langsung dijadikan NCR.",
    list: [
      { label: "Tanggal", get: function (d) { return F.dateShort(d.data.date); } },
      { label: "Tahap", get: function (d) { return esc(d.data.tahap || "—"); } },
      { label: "Butir", get: function (d) { var r = d.data.rows || [], x = r.filter(function (y) { return y.status === "Tidak sesuai"; }).length; return esc(r.length + " butir" + (x ? " · " + x + " tidak sesuai" : "")); } },
      { label: "Kesimpulan", get: function (d) { return kesBadge(d.data.kesimpulan); } }
    ],
    summary: function (d) { return (d.data.tahap || "") + " · " + (d.data.rows || []).length + " butir"; },
    meta: function (d) {
      var rp = d.data.rpb ? S.docs.get(d.data.rpb) : null;
      return [["TANGGAL", F.date(d.data.date)], ["TAHAP", d.data.tahap || ""], ["REF RPB", rp ? rp.no : ""], ["KESIMPULAN", d.data.kesimpulan || ""]];
    },
    validate: function (d) {
      var m = [], r = d.data.rows || [];
      if (!r.length) m.push("minimal satu butir periksa");
      r.forEach(function (x, i) { if (!x.butir) m.push("butir periksa baris " + (i + 1)); if (!x.status) m.push("status baris " + (i + 1)); });
      var miss = r.filter(function (x, i) { return x.status === "Tidak sesuai" && !ncrFor(d.id, i); }).length;
      if (miss) m.push("buat NCR untuk " + miss + " butir Tidak sesuai (tombol “Buat NCR”)");
      return m;
    },
    actions: [{
      label: "Buat NCR dari butir Tidak sesuai",
      show: function (d) { return (d.data.rows || []).some(function (r) { return r.status === "Tidak sesuai"; }); },
      run: function (d) {
        var made = [], first = null, exist = null;
        bust();
        (d.data.rows || []).forEach(function (r, i) {
          if (r.status !== "Tidak sesuai") return;
          var ex = ncrFor(d.id, i);
          if (ex) { exist = exist || ex; return; }
          var url = D.createFrom("NCR", { data: {
            date: today(), lpi: d.id, lpiRow: i, wbs: r.wbs || "", kategori: "Mutu", tingkat: "Minor",
            uraian: (r.butir || "") + (r.hasil ? " — hasil: " + r.hasil : ""), acuan: r.kriteria || "",
            statusNcr: "Terbuka", target: addDays(today(), 7), biaya: 0, hari: 0
          }, links: [d.id] }, "Dari " + d.no + " butir " + (i + 1));
          made.push(i + 1); first = first || url;
        });
        bust();
        if (!first) {
          if (exist) return S.href("NCR", exist.id);
          throw new Error("Tidak ada butir Tidak sesuai.");
        }
        if (window.DAUI && DAUI.alert) DAUI.alert(made.length + " NCR dibuat dari butir no. " + made.join(", ") + ". Lengkapi akar penyebab, tindakan koreksi, PIC, dan targetnya.");
        return first;
      }
    }],
    afterRender: function (el, d) {
      el.addEventListener("change", function (ev) {
        var t = ev.target;
        if (!t || !t.getAttribute || t.getAttribute("data-path") !== "kesimpulan") return;
        var box = el.querySelector("[data-lpi-hold]");
        if (box) box.style.display = t.value === "Tahan" ? "" : "none";
      });
    },
    fields: [
      { key: "_holdBanner", type: "html", print: function () { return ""; },
        render: function (d) {
          var on = d && d.data && d.data.kesimpulan === "Tahan";
          var wbs = ((d && d.data && d.data.rows) || []).map(function (r) { return r.wbs; }).filter(Boolean);
          return '<div class="notice d4-hold" data-lpi-hold role="alert" style="background:#fff5f5;border:1.5px solid #b42318;padding:10px 14px;border-radius:8px;margin-bottom:12px;' + (on ? "" : "display:none;") + '">' +
            '<strong style="color:#b42318;">Hold-Point Aktif (Tahan):</strong> Pengajuan progres terkait (Laporan Harian, Input Lapangan, dan Opname)' +
            (wbs.length ? " pada WBS <code>" + esc(wbs.join(", ")) + "</code>" : "") +
            " diblokir sampai inspeksi lanjutan menyetujui atau seluruh NCR terkait ditutup.</div>";
        } },
      { key: "date", label: "Tanggal inspeksi", type: "date", required: true, meta: true },
      { key: "tahap", label: "Tahap pekerjaan", type: "text", placeholder: "mis. Struktur praktis", meta: true },
      { key: "rpb", label: "Ref. RPB (rencana pengawasan)", type: "doc", docType: "RPB", empty: "— tanpa RPB —", meta: true },
      { key: "_s1", type: "section", label: "Butir periksa" },
      { key: "rows", label: "Butir periksa", type: "table", required: true, addLabel: "Tambah butir", seedLabel: "Isi otomatis dari RPB minggu ini", printLabel: "",
        seed: function (d, c) {
          var rp = (d.data.rpb && S.docs.get(d.data.rpb)) || S.docs.list({ type: "RPB" })[0];
          if (!rp) return [];
          var w = weekNow(), out = [];
          ((rp.data && rp.data.rows) || []).forEach(function (r) {
            if (!weekIn(r.minggu, w)) return;
            out.push({ wbs: r.wbs || "", butir: r.titik || r.tahap || "", kriteria: [r.kriteria, r.acuan].filter(Boolean).join(" — "), metode: "Visual", hasil: "", status: "", ncr: "" });
          });
          if (out.length) { if (!d.data.rpb) d.data.rpb = rp.id; if (!d.data.tahap) d.data.tahap = ((rp.data.rows || [])[0] || {}).tahap || ""; }
          return out;
        },
        newRow: function () { return { metode: "Visual" }; },
        columns: [
          { key: "wbs", label: "Kode WBS", type: "wbs", width: "13%" },
          { key: "butir", label: "Butir periksa", type: "text", width: "19%" },
          { key: "kriteria", label: "Kriteria / acuan", type: "text", width: "19%" },
          { key: "metode", label: "Metode", type: "select", options: ["Visual", "Ukur", "Uji", "Dokumen"], width: "8%" },
          { key: "hasil", label: "Hasil ukur / temuan", type: "text", width: "17%" },
          { key: "status", label: "Status", type: "select", options: STATUS_LPI, width: "12%" },
          { key: "ncr", label: "No. NCR", type: "computed", width: "10%",
            calc: function (r, d, c, i) { var n = ncrFor(d.id, i); return n ? n.no : ""; } }
        ] },
      { key: "kesimpulan", label: "Kesimpulan", type: "select", required: true, options: ["Boleh lanjut", "Lanjut dengan catatan", "Tahan"],
        help: "Tahan = pekerjaan pada titik ini tidak boleh dilanjutkan sampai ketidaksesuaian ditutup." },
      { key: "catatan", label: "Catatan / rekomendasi", type: "textarea" },
      { key: "foto", label: "Foto inspeksi", type: "photos", printLabel: "Foto inspeksi" }
    ]
  });

  /* ======================================================
     K3 — Inspeksi K3 / SMKK & Toolbox Meeting (Permen PUPR 10/2021)
     ====================================================== */
  var K3_KEGIATAN = ["Toolbox Meeting (TBM)", "Safety Induction Pekerja Baru", "Inspeksi APD & Area Kerja", "Laporan Insiden / Near-Miss"];
  var K3_INSIDEN = ["Zero Accident (Nihil Kecelakaan)", "Near-Miss (Hampir Celaka)", "Cedera Ringan (P3K)", "Cedera Sedang / Berat"];
  var K3_DEFAULT_ROWS = [
    { item: "Helm keselamatan (Safety Helmet) dipakai seluruh pekerja", status: "Patuh", catatan: "" },
    { item: "Rompi reflektif & sepatu keselamatan (Safety Shoes)", status: "Patuh", catatan: "" },
    { item: "Full Body Harness & tali pengaman untuk pekerjaan ketinggian > 1,8 m", status: "Patuh", catatan: "" },
    { item: "Perancah / scaffolding stabil, terkunci & diberi papan kerja", status: "Patuh", catatan: "" },
    { item: "Panel listrik kerja rapi, kabel tidak terkelupas & ada ELCB", status: "Patuh", catatan: "" },
    { item: "Kotak P3K terisi & APAR tersedia di area mudah dijangkau", status: "Patuh", catatan: "" },
    { item: "Area kerja bersih (housekeeping), rambu & barikade lubang terpasang", status: "Patuh", catatan: "" }
  ];
  function k3Score(d) {
    var rows = ((d && d.data && d.data.cek) || []).filter(function (r) { return r.item && r.status && r.status !== "N/A"; });
    if (!rows.length) return null;
    var ok = rows.filter(function (r) { return r.status === "Patuh"; }).length;
    return Math.round(ok / rows.length * 100);
  }
  function k3InsBadge(v) {
    if (!v || /^Zero Accident/i.test(v)) return badge("ok", "Zero Accident");
    if (/Near-Miss/i.test(v)) return badge("warn", "Near-Miss");
    return badge("bad", v);
  }
  D.define({
    type: "K3", title: "K3 / SMKK & Toolbox Meeting", tabLabel: "K3 / SMKK (K3)", reportTitle: "LAPORAN K3 / SMKK & TOOLBOX MEETING", newLabel: "Catat K3 / Toolbox",
    no: "K3-{S}-{nnn}", orientation: "portrait", create: "Staff", approve: { check: "Team Leader", approve: "Head" },
    sign: [["Petugas K3 / Pengawas", "Pelaksana"], ["Diperiksa oleh", "Site Manager"], ["Diketahui oleh", "Head Konstruksi"]],
    intro: "Catatan harian/mingguan keselamatan kerja (SMKK — Permen PUPR 10/2021): Toolbox Meeting, kepatuhan APD, status Zero Accident, dan foto bertanda stempel GPS.",
    list: [
      { label: "Tanggal", get: function (d) { return F.dateShort(d.data.date); } },
      { label: "Kegiatan", get: function (d) { return esc(d.data.kegiatan || "—"); } },
      { label: "Peserta", num: true, get: function (d) { return (+d.data.peserta || 0) ? String(+d.data.peserta) + " org" : "—"; } },
      { label: "Kepatuhan APD", num: true, get: function (d) { var sc = k3Score(d); return sc == null ? "—" : badge(sc >= 90 ? "ok" : sc >= 70 ? "warn" : "bad", sc + "%"); } },
      { label: "Insiden", get: function (d) { return k3InsBadge(d.data.insiden); } }
    ],
    summary: function (d) { return (d.data.kegiatan || "K3") + " — " + cut(d.data.topik, 60); },
    meta: function (d) {
      var sc = k3Score(d);
      return [["TANGGAL", F.date(d.data.date)], ["KEGIATAN", d.data.kegiatan || ""], ["PESERTA", (+d.data.peserta || 0) ? d.data.peserta + " orang" : ""], ["KEPATUHAN K3", sc != null ? sc + "%" : "—"], ["STATUS INSIDEN", d.data.insiden || "Zero Accident"]];
    },
    compute: function (d) {
      var x = d.data;
      if (!x.date) x.date = today();
      if (!x.kegiatan) x.kegiatan = K3_KEGIATAN[0];
      if (!x.insiden) x.insiden = K3_INSIDEN[0];
      var sc = k3Score(d);
      x.skorK3 = sc != null ? (sc + "%") : "Belum diisi";
    },
    validate: function (d) { return d.data.topik ? [] : ["topik / lokasi inspeksi K3"]; },
    actions: [
      { label: "Buat NCR K3 dari temuan",
        show: function (d) {
          var bad = ((d.data.cek || []).some(function (r) { return r.status === "Tidak patuh" || r.status === "Perlu perbaikan"; })) || (d.data.insiden && !/^Zero Accident/i.test(d.data.insiden));
          return !!bad;
        },
        run: function (d) {
          var x = d.data || {}, fails = (x.cek || []).filter(function (r) { return r.status === "Tidak patuh" || r.status === "Perlu perbaikan"; });
          var desc = fails.map(function (r) { return "• [" + r.status + "] " + r.item + (r.catatan ? " (" + r.catatan + ")" : ""); }).join("\n");
          if (x.insiden && !/^Zero Accident/i.test(x.insiden)) desc = "Insiden: " + x.insiden + "\n" + desc;
          if (x.uraian) desc += (desc ? "\n\n" : "") + x.uraian;
          return D.createFrom("NCR", {
            data: { date: today(), kategori: "K3", tingkat: /Sedang|Berat/i.test(x.insiden || "") ? "Kritis" : "Mayor", uraian: ("Temuan K3 dari " + d.no + " (" + (x.topik || "") + "):\n" + desc).trim(), acuan: "SMKK — Permen PUPR 10/2021", statusNcr: "Terbuka" },
            links: [d.id]
          }, "NCR K3 dari " + d.no);
        } },
      { label: "Kirim ringkasan K3 via WhatsApp", show: function (d) { return !!d.data.topik; },
        run: function (d) {
          var p = S.project() || {}, x = d.data || {}, sc = k3Score(d);
          var fails = (x.cek || []).filter(function (r) { return r.status === "Tidak patuh" || r.status === "Perlu perbaikan"; });
          var lines = [
            "*LAPORAN K3 / SMKK — " + d.no + "*",
            "Proyek: " + (p.name || p.code || "-"),
            "Tanggal: " + (x.date ? F.date(x.date) : "-") + " · " + (x.kegiatan || "K3"),
            "Topik / Lokasi: " + (x.topik || "-") + ((+x.peserta || 0) ? " (" + x.peserta + " pekerja)" : ""),
            "Kepatuhan APD/Area: *" + (sc != null ? sc + "%" : "-") + "* · Status: *" + (x.insiden || "Zero Accident") + "*"
          ];
          if (fails.length) {
            lines.push("", "*Perlu perhatian:*");
            fails.forEach(function (r, i) { lines.push((i + 1) + ". " + r.item + " — " + r.status + (r.catatan ? " (" + r.catatan + ")" : "")); });
          }
          if (x.uraian) lines.push("", "Catatan: " + x.uraian);
          lines.push("", "Dikirim dari portal do/ing architecture.");
          window.open("https://wa.me/?text=" + encodeURIComponent(lines.join("\n")), "_blank", "noopener,noreferrer");
        } }
    ],
    fields: [
      { key: "date", label: "Tanggal", type: "date", required: true, meta: true },
      { key: "kegiatan", label: "Jenis kegiatan K3", type: "select", required: true, options: K3_KEGIATAN, default: K3_KEGIATAN[0], meta: true },
      { key: "peserta", label: "Jumlah pekerja hadir", type: "number", min: 0 },
      { key: "topik", label: "Topik toolbox / lokasi inspeksi", type: "text", full: true, required: true, placeholder: "mis. Briefing kerja ketinggian lantai 2 & cek panel listrik" },
      { key: "_s1", type: "section", label: "Checklist Kepatuhan APD & Area (SMKK)" },
      { key: "cek", label: "Butir pemeriksaan K3", type: "table", addLabel: "Tambah butir K3", seedLabel: "Isi checklist standar K3 / APD",
        seed: function () { return K3_DEFAULT_ROWS.map(function (r) { return Object.assign({}, r); }); },
        newRow: function () { return { item: "", status: "Patuh", catatan: "" }; },
        columns: [
          { key: "item", label: "Item K3 / APD", type: "text", width: "44%" },
          { key: "status", label: "Status", type: "select", options: ["Patuh", "Perlu perbaikan", "Tidak patuh", "N/A"], width: "18%" },
          { key: "catatan", label: "Temuan / tindakan segera", type: "text", width: "38%" }
        ] },
      { key: "skorK3", label: "Skor kepatuhan K3", type: "computed" },
      { key: "_s2", type: "section", label: "Status insiden & dokumentasi" },
      { key: "insiden", label: "Status insiden", type: "select", required: true, options: K3_INSIDEN, default: K3_INSIDEN[0], meta: true },
      { key: "uraian", label: "Catatan bahaya / kronologi / tindakan segera", type: "textarea" },
      { key: "foto", label: "Foto toolbox meeting / inspeksi APD", type: "photos", printLabel: "Dokumentasi K3" }
    ]
  });

  /* ======================================================
     NCR — Laporan Ketidaksesuaian
     ====================================================== */
  var NCR_STATUS = ["Terbuka", "Proses", "Menunggu verifikasi", "Tutup"];
  function ncrBadge(v) { return badge(v === "Tutup" ? "ok" : v === "Terbuka" ? "bad" : v === "Proses" ? "warn" : "info", v || "Terbuka"); }

  D.define({
    type: "NCR", title: "Laporan Ketidaksesuaian (NCR)", reportTitle: "LAPORAN KETIDAKSESUAIAN (NCR)", newLabel: "Buat NCR",
    no: "NCR-{S}-{nnn}", orientation: "portrait", create: "Staff", approve: { check: "Team Leader", approve: "Head" },
    sign: [["Dibuat oleh", "Pelapor"], ["Diperiksa oleh", "Site Manager"], ["Ditutup oleh", "Head Konstruksi"]],
    intro: "Temuan ketidaksesuaian mutu/desain/K3 beserta akar penyebab, tindakan koreksi, dan dampaknya. Persetujuan = NCR ditutup.",
    list: [
      { label: "Tanggal", get: function (d) { return F.dateShort(d.data.date); } },
      { label: "WBS", get: function (d) { return esc(d.data.wbs || "—"); } },
      { label: "Uraian", get: function (d) { return esc(cut(d.data.uraian, 60)); } },
      { label: "Target", get: function (d) { return F.dateShort(d.data.target); } },
      { label: "Status NCR", get: function (d) { return ncrBadge(d.data.statusNcr); } },
      { label: "Dampak", num: true, get: function (d) { var b = +d.data.biaya || 0, h = +d.data.hari || 0; return b || h ? esc((b ? F.rp(b) : "") + (b && h ? " · " : "") + (h ? h + " hari" : "")) : "—"; } }
    ],
    summary: function (d) { return cut(d.data.uraian, 80); },
    meta: function (d) {
      var l = d.data.lpi ? S.docs.get(d.data.lpi) : null;
      var src = l ? l.no : d.data.cek ? "CEK KESESUAIAN No. " + d.data.cek : "";
      return [["TANGGAL", F.date(d.data.date)], ["SUMBER", src], ["KATEGORI", d.data.kategori || ""], ["TINGKAT", d.data.tingkat || ""], ["STATUS NCR", d.data.statusNcr || ""]];
    },
    compute: function (d) {   // NCR yang disetujui = ditutup
      if (d.status === "disetujui") { d.data.statusNcr = "Tutup"; if (!d.data.tglVerifikasi) d.data.tglVerifikasi = (d.approvedAt || S.now()).slice(0, 10); }
    },
    onTransition: function (d, act) {
      if (act === "setujui" && d.status === "disetujui") { S.docs.save(d); }
    },
    validate: function (d) {
      var m = [];
      if (d.data.statusNcr === "Tutup" && !(d.data.tindakan)) m.push("tindakan koreksi (untuk status Tutup)");
      return m;
    },
    actions: [{
      label: "Buat CCO dari NCR ini", show: function (d) { return (+d.data.biaya || 0) > 0 || (+d.data.hari || 0) > 0; },
      run: function self_run(d) {
        var ex = S.docs.list({ type: "CCO" }).filter(function (x) { return x.data && x.data.ncr === d.id; })[0];
        if (ex && !d.__ccoNew) {
          DAUI.modal({ title: "CCO sudah ada", body: '<p class="ui-modal__msg">NCR ini sudah punya ' + DAUI.esc(ex.no) + ". Buka CCO tersebut atau buat CCO baru?</p>", dismiss: null,
            buttons: [{ label: "Batal", value: null }, { label: "Buat CCO baru", value: "new" }, { label: "Buka " + ex.no, value: "open", primary: true }] })
            .then(function (v) {
              if (v === "open") location.href = S.href("CCO", ex.id);
              else if (v === "new") { d.__ccoNew = true; try { var u = self_run(d); if (typeof u === "string") location.href = u; } finally { delete d.__ccoNew; } }
            });
          return;
        }
        var b = +d.data.biaya || 0, it = DACalc.findItem(d.data.wbs);
        var url = D.createFrom("CCO", { data: {
          date: today(), ncr: d.id, hari: +d.data.hari || 0,
          alasan: "Tindak lanjut " + d.no + ": " + (d.data.uraian || ""),
          items: b > 0 ? [{ wbs: d.data.wbs || "", uraian: "Perbaikan sesuai " + d.no + (it ? " — " + it.name.replace(/^-\s*/, "") : ""), sat: "Ls", vol: 1, hs: b, jumlah: b }] : [],
          total: b
        }, links: [d.id] }, "Dari " + d.no);
        bust(); return url;
      }
    }],
    fields: [
      { key: "date", label: "Tanggal temuan", type: "date", required: true, meta: true },
      { key: "kategori", label: "Kategori", type: "select", options: ["Mutu", "K3", "Desain", "Administrasi"], default: "Mutu", meta: true },
      { key: "tingkat", label: "Tingkat", type: "select", options: ["Minor", "Mayor", "Kritis"], default: "Minor", meta: true },
      { key: "lpi", label: "Sumber: laporan inspeksi (LPI)", type: "doc", docType: "LPI", empty: "— bukan dari LPI —", meta: true },
      { key: "cek", label: "Sumber: No. CEK KESESUAIAN", type: "number", meta: true, help: "Isi bila temuan berasal dari hasil cek kesesuaian dokumen." },
      { key: "wbs", label: "Kode WBS terkait", type: "wbs" },
      { key: "_s1", type: "section", label: "Ketidaksesuaian" },
      { key: "uraian", label: "Uraian ketidaksesuaian", type: "textarea", required: true },
      { key: "acuan", label: "Acuan yang dilanggar", type: "text", help: "Gambar, RKS, SNI, atau butir RMPK." },
      { key: "penyebab", label: "Akar penyebab", type: "textarea" },
      { key: "tindakan", label: "Tindakan koreksi", type: "textarea" },
      { key: "_s2", type: "section", label: "Tindak lanjut" },
      { key: "pic", label: "PIC", type: "user", required: true },
      { key: "target", label: "Target selesai", type: "date", required: true },
      { key: "statusNcr", label: "Status NCR", type: "select", required: true, options: NCR_STATUS, default: "Terbuka", meta: true },
      { key: "tglVerifikasi", label: "Tanggal verifikasi", type: "date", help: "Isi saat status Menunggu verifikasi / Tutup." },
      { key: "biaya", label: "Dampak biaya", type: "money", default: 0, help: "Bila lebih dari 0 atau ada dampak hari, tombol “Buat CCO” muncul." },
      { key: "hari", label: "Dampak waktu (hari)", type: "number", default: 0 },
      { key: "fotoSebelum", label: "Foto sebelum perbaikan", type: "photos" },
      { key: "fotoSesudah", label: "Foto sesudah perbaikan", type: "photos" }
    ]
  });

  /* ======================================================
     CCO — Usulan Perubahan Pekerjaan (tambah/kurang)
     ====================================================== */
  var ROMAN = (window.DACalc && DACalc.ROMAN) || ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV", "XV"];

  async function applyToRab(d, c, mount) {
    if (d.data.diterapkan) throw new Error("CCO ini sudah diterapkan ke RAB.");
    if (!S.atLeast("Head")) throw new Error("Hanya CEO/Head yang dapat menerapkan CCO ke RAB.");
    var rawItems = (d.data.items || []).filter(function (x) { return x.uraian && (+x.vol || 0) !== 0; });
    if (!rawItems.length) throw new Error("Tidak ada item bervolume untuk diterapkan.");
    var rab = S.data("rab") || [];
    var baseVol = {}, oldTotal = DACalc.rabTotal(rab);
    DACalc.rabItems(rab).forEach(function (it) {
      if (it.wbs) baseVol[it.wbs] = (baseVol[it.wbs] || 0) + (+it.vol || 0);
      if (it.refWbs) baseVol[it.refWbs] = (baseVol[it.refWbs] || 0) + (+it.vol || 0);
    });
    var clamped = [], applied = [], netto = 0;
    rawItems.forEach(function (it) {
      var v = +it.vol || 0, hs = +it.hs || 0;
      if (v < 0 && it.wbs && Object.prototype.hasOwnProperty.call(baseVol, it.wbs)) {
        var nextCum = baseVol[it.wbs] + v;
        if (nextCum < 0) {
          var allowed = -Math.max(0, baseVol[it.wbs]);
          clamped.push(it.wbs + " (" + it.uraian + "): " + v + " → " + r2(allowed) + " (kumulatif min. 0)");
          v = r2(allowed);
        }
        baseVol[it.wbs] = Math.max(0, baseVol[it.wbs] + v);
      }
      if (v !== 0) {
        var jml = r2(v * hs);
        netto += jml;
        applied.push({ src: it, vol: v, hs: hs, jml: jml });
      }
    });
    if (!applied.length) {
      if (window.DAUI && DAUI.alert) await DAUI.alert("Seluruh pengurangan volume menghasilkan kumulatif 0 atau nol efektif sehingga tidak ada perubahan yang dapat diterapkan.", { title: "Validasi CCO" });
      return;
    }
    var rawNewTotal = oldTotal + netto;
    if (rawNewTotal < 0) {
      if (window.DAUI && DAUI.alert) await DAUI.alert("Pengurangan nilai CCO (" + F.rp(netto) + ") melebihi total RAB saat ini (" + F.rp(oldTotal) + "); total kumulatif RAB tidak boleh kurang dari Rp 0.", { title: "Validasi Kerja Kurang" });
      return;
    }
    var wks = S.clone(S.data("weeks") || []);
    var proj = S.project() || {};
    var curWeeks = wks.length || +proj.weeks || 14;
    var deltaWeeks = Math.round((+d.data.hari || 0) / 7);
    var newWeeks = Math.max(1, curWeeks + deltaWeeks);
    var msg = "Terapkan " + applied.length + " item (netto " + F.rp(netto) + ") ke RAB seksi PEKERJAAN TAMBAH/KURANG?\n\n" +
      "Total RAB: " + F.rp(oldTotal) + " → " + F.rp(Math.max(0, rawNewTotal)) +
      (deltaWeeks ? "\nDurasi proyek: " + curWeeks + " → " + newWeeks + " minggu (" + (deltaWeeks > 0 ? "+" : "") + deltaWeeks + " mgg)" : "") +
      (clamped.length ? "\n\nPenyesuaian batas kumulatif ≥ 0:\n• " + clamped.join("\n• ") : "") +
      "\n\nIni hanya dapat dilakukan sekali per CCO.";
    var ok = window.DAUI && DAUI.confirm ? await DAUI.confirm(msg, { title: "Terapkan CCO ke RAB", okLabel: "Terapkan" }) : false;
    if (!ok) return;

    if (deltaWeeks && wks.length) {
      if (newWeeks > wks.length) {
        for (var wi = wks.length; wi < newWeeks; wi++) {
          var prevEnd = wks[wi - 1] && wks[wi - 1].end;
          var ws = prevEnd ? addDays(prevEnd, 1) : addDays(proj.start || today(), wi * 7);
          wks.push({ w: wi + 1, start: ws, end: addDays(ws, 6) });
        }
      } else if (newWeeks < wks.length) {
        wks = wks.slice(0, newWeeks);
      }
      S.setData("weeks", wks);
    }
    (rab || []).forEach(function (sec0) {
      (sec0.subs || []).forEach(function (sub0) {
        (sub0.items || []).forEach(function (item0) {
          var pl = item0.plan || [];
          while (pl.length < newWeeks) pl.push(0);
          if (pl.length > newWeeks) pl = pl.slice(0, newWeeks);
          item0.plan = pl;
        });
      });
    });

    var idx = -1;
    rab.forEach(function (s, i) { if (/TAMBAH\s*\/\s*KURANG/i.test(s.name || "")) idx = i; });
    if (idx < 0) { rab.push({ no: ROMAN[rab.length] || String(rab.length + 1), name: "PEKERJAAN TAMBAH/KURANG", total: 0, subs: [{ no: "-", name: "", total: 0, items: [] }] }); idx = rab.length - 1; }
    var sec = rab[idx];
    if (!sec.subs || !sec.subs.length) sec.subs = [{ no: "-", name: "", total: 0, items: [] }];
    var sub = sec.subs[0]; sub.items = sub.items || [];
    var wNow = Math.max(1, Math.min(newWeeks, weekNow() || 1));
    var remWeeks = Math.max(1, newWeeks - wNow + 1);
    var totForBobot = Math.max(0, rawNewTotal);
    applied.forEach(function (row) {
      var it = row.src, n = sub.items.length + 1, plan = [];
      for (var i = 0; i < newWeeks; i++) plan.push(0);
      var bobotItem = totForBobot > 0 ? Math.round((row.jml / totForBobot * 100) * 10000) / 10000 : 0;
      if (bobotItem !== 0) {
        var each = Math.round((bobotItem / remWeeks) * 10000) / 10000, used = 0;
        for (var j = wNow - 1; j < newWeeks; j++) {
          var val = j === newWeeks - 1 ? Math.round((bobotItem - used) * 10000) / 10000 : each;
          plan[j] = val;
          used += val;
        }
      }
      sub.items.push({ wbs: (idx + 1) + ".00.01." + pad(n), refWbs: it.wbs || "", name: "- " + it.uraian, group: "PEK. TAMBAH/KURANG", spec: "Ref. " + d.no, unit: it.sat || "Ls",
        vol: row.vol, hsMaterial: null, hsJasa: null, hsRAP: row.hs, hs: row.hs, ahsp: null, plan: plan, cco: d.no });
    });
    DACalc.recalcRab(rab);
    if (!S.setData("rab", rab)) {
      if (window.DAUI && DAUI.alert) await DAUI.alert("Gagal menyimpan RAB: penyimpanan browser penuh.");
      return;
    }
    var finalTotal = Math.max(0, Math.round(DACalc.rabTotal(rab)));
    if (S.projects && S.projects.update) {
      try { S.projects.update(S.current(), { value: finalTotal, weeks: newWeeks }); } catch (e) {}
    }
    var ktr = S.docs.list({ type: "KTR", status: ["disetujui"] })[0] || S.docs.list({ type: "KTR" })[0];
    if (ktr && ktr.data) {
      ktr.data.nilai = Math.max(0, Math.round((+ktr.data.nilai || oldTotal) + netto));
      if (deltaWeeks) ktr.data.durasiMinggu = newWeeks;
      ktr.data.ccoTotal = r2((+ktr.data.ccoTotal || 0) + netto);
      S.docs.save(ktr);
    }
    d.data.diterapkan = { tgl: today(), oleh: S.session().username, items: applied.length, netto: netto, newTotal: finalTotal, newWeeks: newWeeks };
    S.docs.save(d);
    if (window.DAUI && DAUI.alert) await DAUI.alert(applied.length + " item diterapkan ke RAB seksi " + sec.no + ". PEKERJAAN TAMBAH/KURANG. Total RAB sekarang " + F.rp(finalTotal) + ".", { title: "CCO diterapkan ke RAB" });
    if (mount) mount.edit(S.docs.get(d.id));
  }

  D.define({
    type: "CCO", title: "Perubahan Pekerjaan (CCO)", reportTitle: "USULAN PERUBAHAN PEKERJAAN (CCO)", newLabel: "Buat CCO",
    no: "CCO-{S}-{nn}", orientation: "portrait", create: "Team Leader", approve: { check: "Head", approve: "CEO" },
    sign: [["Dibuat oleh", "Team Leader"], ["Diperiksa oleh", "Head Konstruksi"], ["Disetujui oleh", "CEO"]],
    intro: "Pekerjaan tambah/kurang. Setelah disetujui CEO, CEO/Head dapat menerapkannya ke RAB (seksi PEKERJAAN TAMBAH/KURANG).",
    list: [
      { label: "Tanggal", get: function (d) { return F.dateShort(d.data.date); } },
      { label: "Ref. NCR", get: function (d) { var n = d.data.ncr ? S.docs.get(d.data.ncr) : null; return esc(n ? n.no : "—"); } },
      { label: "Netto", num: true, get: function (d) { return esc(F.rp(d.data.total || 0)); } },
      { label: "Hari", num: true, get: function (d) { return esc(String(+d.data.hari || 0)); } },
      { label: "RAB", get: function (d) { return d.data.diterapkan ? badge("ok", "Diterapkan") : badge("neutral", "Belum"); } }
    ],
    summary: function (d) { return cut(d.data.alasan, 80); },
    meta: function (d) {
      var n = d.data.ncr ? S.docs.get(d.data.ncr) : null;
      return [["TANGGAL", F.date(d.data.date)], ["REF NCR", n ? n.no : ""], ["DAMPAK WAKTU", (+d.data.hari || 0) ? d.data.hari + " hari" : ""], ["NETTO", F.rp(d.data.total || 0)]];
    },
    validate: function (d) {
      var m = [], it = d.data.items || [];
      if (!it.length) m.push("minimal satu item perubahan");
      it.forEach(function (r, i) { if (!r.uraian || !(+r.vol)) m.push("baris " + (i + 1) + " (uraian & volume)"); });
      return m;
    },
    actions: [{
      label: "Terapkan ke RAB",
      show: function (d) { return d.status === "disetujui" && !d.data.diterapkan && S.atLeast("Head"); },
      run: applyToRab
    }],
    fields: [
      { key: "date", label: "Tanggal usulan", type: "date", required: true, meta: true },
      { key: "ncr", label: "Ref. NCR", type: "doc", docType: "NCR", empty: "— tanpa NCR (permintaan klien/RFI) —", meta: true },
      { key: "hari", label: "Dampak waktu (hari)", type: "number", default: 0, help: "Tambahan (+) atau pengurangan (−) hari kerja." },
      { key: "alasan", label: "Alasan perubahan", type: "textarea", required: true },
      { key: "_s1", type: "section", label: "Item tambah / kurang" },
      { key: "items", label: "Item perubahan", type: "table", required: true, addLabel: "Tambah item", totals: ["jumlah"], seedLabel: "Isi dari NCR terkait",
        help: "Volume positif = tambah, negatif = kurang.",
        seed: function (d) {
          var n = d.data.ncr ? S.docs.get(d.data.ncr) : null;
          if (!n || !(+n.data.biaya > 0)) return [];
          return [{ wbs: n.data.wbs || "", uraian: "Perbaikan sesuai " + n.no + ": " + cut(n.data.uraian, 70), sat: "Ls", vol: 1, hs: +n.data.biaya, jumlah: +n.data.biaya }];
        },
        columns: [
          { key: "wbs", label: "Kode WBS (opsional)", type: "wbs", width: "16%", fill: { uraian: "name", sat: "unit", hs: "hs" } },
          { key: "uraian", label: "Uraian", type: "text", width: "28%" },
          { key: "sat", label: "Sat", type: "text", width: "7%" },
          { key: "vol", label: "Volume (±)", type: "number", width: "10%" },
          { key: "hs", label: "Harga satuan", type: "money", width: "15%" },
          { key: "jumlah", label: "Jumlah", type: "computed", format: "money", width: "15%", calc: function (r) { return r2((+r.vol || 0) * (+r.hs || 0)); } }
        ] },
      { key: "tambah", label: "Total tambah", type: "computed", format: "money", calc: function (d) { return r2((d.data.items || []).reduce(function (a, r) { return a + Math.max(0, +r.jumlah || 0); }, 0)); } },
      { key: "kurang", label: "Total kurang", type: "computed", format: "money", calc: function (d) { return r2((d.data.items || []).reduce(function (a, r) { return a + Math.min(0, +r.jumlah || 0); }, 0)); } },
      { key: "total", label: "Netto perubahan", type: "computed", format: "money", calc: function (d) { return r2(sum(d.data.items, "jumlah")); } },
      { key: "rabInfo", type: "html", label: "Status RAB",
        render: function (d) { return d.data.diterapkan ? badge("ok", "Sudah diterapkan ke RAB " + F.dateShort(d.data.diterapkan.tgl)) : badge("neutral", "Belum diterapkan ke RAB") + ' <span class="muted small">Setelah disetujui, CEO/Head menekan “Terapkan ke RAB”.</span>'; },
        print: function (d) { return '<p class="report__note">Status RAB: ' + (d.data.diterapkan ? "diterapkan ke seksi PEKERJAAN TAMBAH/KURANG pada " + esc(F.date(d.data.diterapkan.tgl)) : "belum diterapkan") + ".</p>"; } }
    ]
  });

  /* ======================================================
     BA — Berita Acara
     ====================================================== */
  var JENIS = {
    MK: "Mulai kerja", STS: "Serah terima sebagian", ST1: "Serah terima pertama (BAST-1)",
    ST2: "Serah terima kedua (BAST-2, akhir pemeliharaan)", PK: "Pemeriksaan kemajuan pekerjaan"
  };
  var JUDUL = {
    MK: "BERITA ACARA MULAI KERJA", STS: "BERITA ACARA SERAH TERIMA SEBAGIAN PEKERJAAN",
    ST1: "BERITA ACARA SERAH TERIMA PERTAMA (BAST-1)", ST2: "BERITA ACARA SERAH TERIMA KEDUA (BAST-2)",
    PK: "BERITA ACARA PEMERIKSAAN KEMAJUAN PEKERJAAN"
  };
  function openPL() {
    var out = [];
    S.docs.list({ type: "PL" }).forEach(function (p) {
      ((p.data && p.data.rows) || []).forEach(function (r) { if (!r.selesai) out.push({ no: p.no, lokasi: r.lokasi || "", uraian: r.uraian || "", pic: r.pic || "", target: r.target || "" }); });
    });
    return out;
  }
  function ktr() { return S.docs.list({ type: "KTR", status: ["disetujui"] })[0] || S.docs.list({ type: "KTR" })[0] || null; }
  function renumber(d) {
    var j = d.data.jenis; if (!j) return;
    var sh = (S.project() || {}).short || "X", re = new RegExp("^BA-" + sh.replace(/[^A-Za-z0-9]/g, "") + "-" + j + "-\\d+$");
    if (re.test(d.no)) return;
    var mx = 0;
    S.docs.list({ type: "BA" }).forEach(function (x) {
      if (x.id === d.id || (x.data || {}).jenis !== j) return;
      var m = /-(\d+)$/.exec(x.no || ""); if (m) mx = Math.max(mx, +m[1]);
    });
    d.no = "BA-" + sh + "-" + j + "-" + pad(mx + 1);
  }
  function showJ() { var js = Array.prototype.slice.call(arguments); return function (d) { return js.indexOf(d.data.jenis) >= 0; }; }
  function plList(c, ro, forPrint) {
    var pl = openPL();
    if (!pl.length) return '<p class="muted small">Tidak ada punch list terbuka' + (S.docs.list({ type: "PL" }).length ? "." : " (belum ada dokumen punch list).") + "</p>";
    var h = '<table class="' + (forPrint ? "rtable" : "mt-pltable") + '"><thead><tr><th>Lokasi</th><th>Uraian</th><th>PIC</th><th>Target</th></tr></thead><tbody>' +
      pl.map(function (r) { return "<tr><td>" + esc(r.lokasi) + "</td><td>" + esc(r.uraian) + "</td><td>" + esc(r.pic) + "</td><td>" + esc(F.dateShort(r.target)) + "</td></tr>"; }).join("") + "</tbody></table>";
    return (forPrint ? "<h3>Punch list terbuka (" + pl.length + ")</h3>" : '<p class="small"><strong>' + pl.length + " butir punch list masih terbuka</strong> — dikelola di modul Serah terima.</p>") + h;
  }

  function baReport(d, c) {
    var x = d.data, j = x.jenis, p = S.project() || {}, sc = D.schema("BA"), h = "";
    var rowsF = sc.fields.filter(function (f) { return f.key === "rows"; })[0];
    h += "<p>Pada hari ini, <strong>" + esc(dayName(x.date)) + "</strong>, tanggal <strong>" + esc(F.date(x.date)) + "</strong>, bertempat di " + esc(x.tempat || p.location || "lokasi proyek") + ", kami yang bertanda tangan di bawah ini:</p>";
    h += '<table class="report__kv"><tr><th>1. Nama</th><td>:</td><td>' + esc(x.nama1 || "…") + "</td></tr><tr><th>&nbsp;&nbsp;&nbsp;Jabatan</th><td>:</td><td>" + esc(x.jab1 || "Pemberi Tugas") + ", selanjutnya disebut <strong>PIHAK PERTAMA</strong></td></tr>" +
      "<tr><th>2. Nama</th><td>:</td><td>" + esc(x.nama2 || "…") + "</td></tr><tr><th>&nbsp;&nbsp;&nbsp;Jabatan</th><td>:</td><td>" + esc(x.jab2 || "do/ing architecture") + ", selanjutnya disebut <strong>PIHAK KEDUA</strong></td></tr></table>";
    var obj = "pekerjaan <strong>" + esc(p.name || "") + "</strong> (" + esc(p.code || "") + ") di " + esc(p.location || "") + ".";
    if (j === "MK") {
      h += "<p>Menyatakan bahwa Pihak Pertama telah menyerahkan lapangan dan Pihak Kedua menyatakan <strong>mulai melaksanakan</strong> " + obj + " Pelaksanaan dimulai pada " + esc(F.date(x.rencanaMulai)) + (x.rencanaSelesai ? " dengan rencana selesai " + esc(F.date(x.rencanaSelesai)) : "") + ".</p>";
      if (x.kondisi) h += "<h3>Kondisi lapangan saat penyerahan</h3><p>" + esc(x.kondisi).replace(/\n/g, "<br>") + "</p>";
    } else if (j === "STS") {
      h += "<p>Menyatakan bahwa telah dilakukan <strong>serah terima sebagian</strong> " + obj + " Area / lingkup yang diserahterimakan: <strong>" + esc(x.area || "—") + "</strong>.</p>";
      h += D.tableReport(rowsF, x.rows || [], c, d);
    } else if (j === "ST1") {
      h += "<p>Menyatakan bahwa " + obj + " telah selesai secara fisik dengan progres terealisasi <strong>" + esc(F.pct(x.progres || 0, 2)) + "</strong>, dan diserahterimakan dari Pihak Kedua kepada Pihak Pertama (BAST-1). Masa pemeliharaan <strong>" + esc(String(x.masaPemeliharaan || 0)) + " hari</strong> berakhir pada " + esc(F.date(x.akhirPemeliharaan)) + ".</p>";
      h += D.tableReport(rowsF, x.rows || [], c, d) + plList(c, true, true);
    } else if (j === "ST2") {
      var b1 = x.refST1 ? S.docs.get(x.refST1) : null;
      h += "<p>Menyatakan bahwa masa pemeliharaan " + obj + (b1 ? " (berdasarkan " + esc(b1.no) + ")" : "") + " telah berakhir dan Pihak Kedua telah memenuhi kewajiban perbaikan. Pekerjaan diserahterimakan secara akhir (BAST-2)." + (x.retensiPct ? " Retensi sebesar " + esc(F.pct(x.retensiPct, 2)) + " dapat diproses pencairannya." : "") + "</p>";
      if (x.kondisiAkhir) h += "<h3>Kondisi akhir pekerjaan</h3><p>" + esc(x.kondisiAkhir).replace(/\n/g, "<br>") + "</p>";
      h += D.tableReport(rowsF, x.rows || [], c, d);
    } else if (j === "PK") {
      var o = x.opn ? S.docs.get(x.opn) : null;
      h += "<p>Menyatakan bahwa telah dilakukan <strong>pemeriksaan bersama atas kemajuan pekerjaan</strong> " + obj + "</p>";
      h += '<table class="report__kv"><tr><th>Progres hasil laporan harian</th><td>:</td><td>' + esc(F.pct(x.progres || 0, 2)) + "</td></tr>" +
        (o ? "<tr><th>Ref. opname</th><td>:</td><td>" + esc(o.no) + (o.data.progress != null ? " — progres " + esc(F.pct(o.data.progress, 2)) : "") + "</td></tr>" : "") + "</table>";
      if (x.hasil) h += "<h3>Hasil pemeriksaan / kesepakatan</h3><p>" + esc(x.hasil).replace(/\n/g, "<br>") + "</p>";
    } else h += "<p>(jenis berita acara belum dipilih)</p>";
    if (x.catatan) h += "<h3>Catatan</h3><p>" + esc(x.catatan).replace(/\n/g, "<br>") + "</p>";
    h += "<p>Demikian Berita Acara ini dibuat dalam rangkap dua bermeterai cukup, masing-masing mempunyai kekuatan hukum yang sama.</p>";
    var stamp = d.status === "disetujui" && d.approvedAt ? "✓ Disetujui " + F.dateShort(d.approvedAt.slice(0, 10)) : "";
    h += '<section class="report__sign"><div><span>PIHAK PERTAMA</span><span class="report__sign-line"></span><span class="report__sign-name">' + esc(x.nama1 || "") + "</span><strong>" + esc(x.jab1 || "Pemberi Tugas") + "</strong></div>" +
      '<div><span>PIHAK KEDUA</span><span class="report__sign-line">' + (stamp ? '<em class="report__stamp">' + esc(stamp) + "</em>" : "") + '</span><span class="report__sign-name">' + esc(x.nama2 || "") + "</span><strong>" + esc(x.jab2 || "do/ing architecture") + "</strong></div></section>";
    return h;
  }

  D.define({
    type: "BA", title: "Berita Acara", reportTitle: function (d) { return JUDUL[d.data.jenis] || "BERITA ACARA"; }, newLabel: "Buat berita acara",
    no: "BA-{S}-{nn}", orientation: "portrait", create: "Team Leader", approve: { check: "Head", approve: "CEO" },
    sign: function () { return "none"; },   // tanda tangan dua pihak digambar di dalam laporan (baReport)
    intro: "Mulai kerja, serah terima sebagian, BAST-1, BAST-2, dan pemeriksaan kemajuan. Pilih jenis dulu; isian menyesuaikan.",
    list: [
      { label: "Jenis", get: function (d) { return esc(JENIS[d.data.jenis] || "—"); } },
      { label: "Tanggal", get: function (d) { return F.dateShort(d.data.date); } },
      { label: "Keterangan", get: function (d) {
        var x = d.data; return esc(x.jenis === "ST1" || x.jenis === "PK" ? "Progres " + F.pct(x.progres || 0, 2) : x.jenis === "STS" ? cut(x.area, 40) : x.jenis === "MK" ? "Mulai " + F.dateShort(x.rencanaMulai) : cut(x.catatan || x.hasil || x.kondisiAkhir, 50));
      } }
    ],
    summary: function (d) { return JENIS[d.data.jenis] || ""; },
    meta: function (d) { return [["JENIS", JENIS[d.data.jenis] || ""], ["TANGGAL", F.date(d.data.date)]]; },
    init: function (d) {
      var p = S.project() || {}, ceo = (S.users() || []).filter(function (u) { return u.tier === "CEO"; })[0];
      d.data.tempat = p.location || ""; d.data.nama1 = p.client || ""; d.data.jab1 = "Pemberi Tugas";
      d.data.nama2 = ceo ? ceo.name : ""; d.data.jab2 = "CEO do/ing architecture";
      var k = ktr(); if (k && k.data.pemeliharaanHari) d.data.masaPemeliharaan = +k.data.pemeliharaanHari; if (k && k.data.retensiPct) d.data.retensiPct = +k.data.retensiPct;
    },
    compute: function (d) {
      renumber(d);
      if (!editable(d)) return;
      var j = d.data.jenis;
      if (j === "ST1" || j === "PK") d.data.progres = r2(DACalc.realisasi().total);
      if (j === "ST1") d.data.akhirPemeliharaan = d.data.date && +d.data.masaPemeliharaan ? addDays(d.data.date, +d.data.masaPemeliharaan) : "";
      if (j === "PK") { var o = d.data.opn ? S.docs.get(d.data.opn) : null; d.data.progresOpn = o && o.data.progress != null ? +o.data.progress : ""; }
    },
    report: baReport,
    validate: function (d) {
      var m = [], j = d.data.jenis;
      if (j === "MK" && !d.data.rencanaMulai) m.push("tanggal mulai");
      if (j === "STS" && !d.data.area) m.push("area yang diserahterimakan");
      if ((j === "STS" || j === "ST1" || j === "ST2") && !(d.data.rows || []).length) m.push("daftar kondisi pekerjaan");
      return m;
    },
    afterRender: function (el, d, c, mount) {   // ganti jenis → render ulang agar isian & nomor menyesuaikan
      if (el.__baBound) return; el.__baBound = true;
      el.addEventListener("change", function (e) {
        var t = e.target;
        if (!t || !t.getAttribute || t.getAttribute("data-path") !== "jenis" || !mount.doc || mount.doc.type !== "BA") return;
        var doc = mount.doc; DAForms.compute(doc);
        var wasNew = mount.isNew;
        if (mount.save(true) !== false) { if (wasNew) mount.isNew = false; }
        mount.edit(S.docs.get(doc.id) || doc);
      });
    },
    fields: [
      { key: "jenis", label: "Jenis berita acara", type: "select", required: true, meta: true,
        options: function () { return Object.keys(JENIS).map(function (k) { return { value: k, label: JENIS[k] }; }); }, help: "Nomor dokumen mengikuti jenis (BA-…-jenis-nn)." },
      { key: "date", label: "Tanggal", type: "date", required: true, meta: true },
      { key: "tempat", label: "Tempat", type: "text" },
      { key: "_s1", type: "section", label: "Para pihak" },
      { key: "nama1", label: "Pihak Pertama — nama", type: "text", required: true },
      { key: "jab1", label: "Pihak Pertama — jabatan", type: "text", default: "Pemberi Tugas" },
      { key: "nama2", label: "Pihak Kedua — nama", type: "text", required: true },
      { key: "jab2", label: "Pihak Kedua — jabatan", type: "text", default: "CEO do/ing architecture" },

      { key: "_sMK", type: "section", label: "Mulai kerja", show: showJ("MK") },
      { key: "rencanaMulai", label: "Tanggal mulai", type: "date", show: showJ("MK"), default: function (c) { return (c.project || {}).start || ""; } },
      { key: "rencanaSelesai", label: "Rencana selesai", type: "date", show: showJ("MK") },
      { key: "kondisi", label: "Kondisi lapangan saat penyerahan", type: "textarea", show: showJ("MK") },

      { key: "_sSTS", type: "section", label: "Serah terima sebagian", show: showJ("STS") },
      { key: "area", label: "Area / lingkup yang diserahterimakan", type: "text", show: showJ("STS") },

      { key: "_sST1", type: "section", label: "Serah terima pertama (BAST-1)", show: showJ("ST1") },
      { key: "progres", label: "Progres fisik terealisasi (dari laporan harian)", type: "computed", format: "percent", decimals: 2, show: showJ("ST1", "PK") },
      { key: "masaPemeliharaan", label: "Masa pemeliharaan (hari)", type: "number", show: showJ("ST1"), help: "Bawaan dari kontrak bila ada." },
      { key: "akhirPemeliharaan", label: "Masa pemeliharaan berakhir", type: "computed", format: "date", show: showJ("ST1") },
      { key: "plInfo", type: "html", label: "Punch list terbuka", show: showJ("ST1"), render: function (d, c, ro) { return plList(c, ro, false); }, print: function () { return ""; } },

      { key: "_sST2", type: "section", label: "Serah terima kedua (BAST-2)", show: showJ("ST2") },
      { key: "refST1", label: "Ref. berita acara BAST-1", type: "doc", docType: "BA", empty: "— pilih BAST-1 —", show: showJ("ST2"),
        where: function (x) { return x.data && x.data.jenis === "ST1"; } },
      { key: "retensiPct", label: "Retensi (%)", type: "percent", show: showJ("ST2") },
      { key: "kondisiAkhir", label: "Kondisi akhir pekerjaan", type: "textarea", show: showJ("ST2") },

      { key: "_sPK", type: "section", label: "Pemeriksaan kemajuan", show: showJ("PK") },
      { key: "opn", label: "Ref. opname (OPN)", type: "doc", docType: "OPN", empty: "— pilih opname —", show: showJ("PK") },
      { key: "progresOpn", label: "Progres menurut opname", type: "computed", format: "percent", decimals: 2, show: showJ("PK") },
      { key: "hasil", label: "Hasil pemeriksaan / kesepakatan", type: "textarea", show: showJ("PK") },

      { key: "_sRows", type: "section", label: "Kondisi pekerjaan / area", show: showJ("STS", "ST1", "ST2") },
      { key: "rows", label: "Kondisi pekerjaan / area", type: "table", show: showJ("STS", "ST1", "ST2"), addLabel: "Tambah baris", seedLabel: "Isi dari punch list terbuka", printLabel: "Kondisi pekerjaan / area",
        seed: function () {
          return openPL().map(function (r) { return { kode: r.lokasi, uraian: r.uraian, kondisi: "Dengan catatan", cacat: r.uraian, batas: r.target }; });
        },
        newRow: function () { return { kondisi: "Baik" }; },
        columns: [
          { key: "kode", label: "Kode WBS / area", type: "text", width: "18%" },
          { key: "uraian", label: "Uraian pekerjaan / area", type: "text", width: "28%" },
          { key: "kondisi", label: "Kondisi", type: "select", options: ["Baik", "Dengan catatan"], width: "14%" },
          { key: "cacat", label: "Catatan cacat (punch list)", type: "text", width: "24%" },
          { key: "batas", label: "Batas perbaikan", type: "date", width: "14%" }
        ] },
      { key: "catatan", label: "Catatan", type: "textarea" }
    ]
  });

  /* tombol aksi yang bergantung data (show) ikut diperbarui saat isian berubah/disimpan, tanpa muat ulang */
  ["MR", "LPI", "NCR", "CCO"].forEach(function (t) {
    var sc = D.schema(t), orig = sc.afterRender;
    sc.afterRender = function (el, d, c, mount) {
      if (orig) orig.apply(this, arguments);
      if (el.__actSync) return; el.__actSync = true;
      function sync() {
        var doc = mount.doc, bar = el.querySelector(".fx-actions"); if (!doc || !bar) return;
        var cx = D.ctx();
        sc.actions.forEach(function (a, i) {
          var want = !a.show || a.show(doc, cx), btn = bar.querySelector('[data-act="custom"][data-i="' + i + '"]');
          if (want && !btn) {
            btn = document.createElement("button"); btn.type = "button"; btn.className = "btn"; btn.setAttribute("data-act", "custom"); btn.setAttribute("data-i", i); btn.textContent = a.label;
            bar.insertBefore(btn, bar.querySelector(".fx-spacer"));
          } else if (!want && btn) btn.remove();
        });
      }
      ["input", "change", "click"].forEach(function (ev) { el.addEventListener(ev, function () { setTimeout(sync, 0); }); });
    };
  });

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

  if (document.readyState === "complete") d4Viewport(); else window.addEventListener("load", d4Viewport);
})();
