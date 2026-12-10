/* do/ing architecture — portal klien baca-saja (/klien/#TOKEN)
   Data: portal/api/client.php?action=view. Semua teks dirender lewat textContent (tanpa innerHTML dari data). */
(function () {
  "use strict";
  var app = document.getElementById("klien-app");
  if (!app) return;
  var API = app.getAttribute("data-api") || "../portal/api/client.php";
  var token = (location.hash || "").replace(/^#/, "").trim();
  var BLN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

  function el(tag, attrs, kids) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === "text") e.textContent = attrs[k];
      else if (k === "class") e.className = attrs[k];
      else if (attrs[k] != null && attrs[k] !== false) e.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c != null) e.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return e;
  }
  function num(x, d) { var v = (+x || 0).toFixed(d || 0).split("."); return v[0].replace(/\B(?=(\d{3})+(?!\d))/g, ".") + (v[1] ? "," + v[1] : ""); }
  function rp(x) { return "Rp " + num(Math.round(+x || 0)); }
  function date(s) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || "")); return m ? (+m[3]) + " " + BLN[+m[2] - 1] + " " + m[1] : ""; }
  function photoUrl(id) { return API + "?action=photo&t=" + encodeURIComponent(token) + "&id=" + encodeURIComponent(id); }
  function fail(msg) { app.textContent = ""; app.appendChild(el("p", { class: "eyebrow", text: "Portal klien" })); app.appendChild(el("h1", { text: "Halaman tidak tersedia" })); app.appendChild(el("p", { class: "lead", text: msg }));
    app.appendChild(el("p", {}, [el("a", { class: "btn btn--secondary", href: "../kontak/", text: "Hubungi tim kami" })])); }
  window.addEventListener("hashchange", function () { location.reload(); });

  if (!/^[a-f0-9]{48}$/.test(token)) { fail("Tautan tidak lengkap. Buka tautan persis seperti yang dikirim tim proyek kami."); return; }

  function curve(c) {
    var plan = c.plan || [], act = c.actual || [], n = Math.max(plan.length, 1), W = 720, H = 260, L = 40, R = 12, T = 12, B = 30, NS = "http://www.w3.org/2000/svg";
    function x(w) { return L + (W - L - R) * (w - 0.5) / n; }
    function y(v) { return T + (H - T - B) * (100 - v) / 100; }
    var svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 " + W + " " + H); svg.setAttribute("class", "klien-curve"); svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Kurva S rencana dan realisasi progres");
    function add(tag, a, text) { var e = document.createElementNS(NS, tag); Object.keys(a).forEach(function (k) { e.setAttribute(k, a[k]); }); if (text != null) e.textContent = text; svg.appendChild(e); return e; }
    [0, 25, 50, 75, 100].forEach(function (v) { add("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), class: "g" }); add("text", { x: L - 6, y: y(v) + 4, "text-anchor": "end", class: "t" }, v + "%"); });
    plan.forEach(function (p, i) { if (i % Math.ceil(n / 12) === 0) add("text", { x: x(p.w), y: H - 10, "text-anchor": "middle", class: "t" }, "M" + p.w); });
    function path(arr) { return arr.map(function (p, i) { return (i ? "L" : "M") + x(p.w).toFixed(1) + "," + y(+p.cum || 0).toFixed(1); }).join(""); }
    if (plan.length) add("path", { d: path(plan), class: "plan" });
    if (act.length) add("path", { d: path(act), class: "act" });
    return el("figure", { class: "klien-fig" }, [svg, el("figcaption", {}, [el("span", { class: "k k--plan" }), "Rencana  ", el("span", { class: "k k--act" }), "Realisasi terverifikasi"])]);
  }

  function decideForm(a, onDone) {
    var name = el("input", { type: "text", maxlength: "80", autocomplete: "name", autocapitalize: "words", enterkeyhint: "next", required: "required" });
    var note = el("textarea", { rows: "3", maxlength: "600", enterkeyhint: "enter" });
    var msg = el("p", { class: "form-status", role: "status" });
    function send(decision) {
      if (name.value.trim().length < 2) { msg.textContent = "Isi nama Anda terlebih dahulu."; name.focus(); return; }
      if (decision === "tolak" && !note.value.trim()) { msg.textContent = "Tuliskan alasan penolakan agar tim kami bisa menindaklanjuti."; note.focus(); return; }
      btnOk.disabled = btnNo.disabled = true; msg.textContent = "Mengirim…";
      fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "omit",
        body: JSON.stringify({ action: "decide", t: token, docId: a.id, decision: decision, name: name.value.trim(), note: note.value.trim() }) })
        .then(function (r) { return r.json().then(function (j) { if (!r.ok || !j.ok) throw new Error(j.message || "Gagal mengirim."); return j; }); })
        .then(function (j) { onDone(j.decision); })
        .catch(function (e) { msg.textContent = e.message; btnOk.disabled = btnNo.disabled = false; });
    }
    var btnOk = el("button", { type: "button", class: "btn btn--primary", text: "Setujui" });
    var btnNo = el("button", { type: "button", class: "btn btn--secondary", text: "Tolak" });
    btnOk.addEventListener("click", function () { send("setuju"); });
    btnNo.addEventListener("click", function () { send("tolak"); });
    return el("div", { class: "klien-decide" }, [
      el("label", {}, ["Nama Anda", name]), el("label", {}, ["Catatan (wajib bila menolak)", note]),
      el("div", { class: "btn-row" }, [btnOk, btnNo]), msg]);
  }
  function decisionBadge(d) {
    return el("p", { class: "klien-badge klien-badge--" + (d.status === "setuju" ? "ok" : "bad"),
      text: (d.status === "setuju" ? "Disetujui" : "Ditolak") + " oleh " + (d.nama || "klien") + " · " + date(d.at) + (d.catatan ? " — " + d.catatan : "") });
  }

  function render(j) {
    var s = j.snapshot || {}, p = s.project || {};
    app.textContent = "";
    document.title = (p.name || "Proyek") + " — Portal klien do/ing architecture";
    app.appendChild(el("p", { class: "eyebrow", text: "Portal klien · " + (p.code || "") }));
    app.appendChild(el("h1", { text: p.name || "Proyek" }));
    if (s.clientName) app.appendChild(el("p", { class: "lead", text: "Selamat datang, " + s.clientName + "." }));
    app.appendChild(el("p", { class: "lead", text: [p.location, p.start ? "mulai " + date(p.start) : "", p.weeks ? p.weeks + " minggu" : ""].filter(Boolean).join(" · ") }));
    app.appendChild(el("p", { class: "muted small", text: "Data per " + date(j.updated) + ". Tautan berlaku sampai " + date(j.expires) + "." }));

    var diff = (+s.progress || 0) - (+s.planNow || 0);
    app.appendChild(el("div", { class: "klien-kpis" }, [
      el("div", { class: "klien-kpi" }, [el("span", { text: "Progres terverifikasi" }), el("strong", { text: num(s.progress, 2) + "%" })]),
      el("div", { class: "klien-kpi" }, [el("span", { text: "Rencana hari ini" }), el("strong", { text: num(s.planNow, 2) + "%" })]),
      el("div", { class: "klien-kpi klien-kpi--" + (diff >= -0.5 ? "ok" : "warn") }, [el("span", { text: "Selisih" }), el("strong", { text: (diff >= 0 ? "+" : "−") + num(Math.abs(diff), 2) + "%" })])
    ]));

    app.appendChild(el("h2", { text: "Kurva S" }));
    app.appendChild(curve(s.curve || {}));

    var appr = s.approvals || [];
    if (appr.length) {
      app.appendChild(el("h2", { id: "persetujuan", text: "Menunggu keputusan Anda" }));
      var list = el("div", { class: "klien-appr" });
      appr.forEach(function (a) {
        var typeLbl = a.type === "MAR" ? "Persetujuan material" : a.type === "GBR" ? "Pengesahan gambar kerja" : a.type === "BA" ? "Berita acara serah terima" : "Perubahan pekerjaan (CCO)";
        var card = el("article", { class: "klien-card" }, [
          el("p", { class: "eyebrow", text: typeLbl + " · " + (a.no || "") }),
          el("h3", { text: a.title || "" }), a.detail ? el("p", { text: a.detail }) : null]);
        if ((a.photos || []).length) card.appendChild(el("div", { class: "klien-thumbs" }, a.photos.map(function (ph) {
          return el("img", { src: photoUrl(ph.id), alt: ph.cap || a.title || "Foto", loading: "lazy", width: "160", height: "120", "data-lightbox": "", "data-lb-group": "appr-" + a.id, "data-lb-src": photoUrl(ph.id), "data-lb-caption": ph.cap || "" });
        })));
        var slot = el("div");
        if (a.decision) slot.appendChild(decisionBadge(a.decision));
        else slot.appendChild(decideForm(a, function (d) { slot.textContent = ""; slot.appendChild(decisionBadge(d)); }));
        card.appendChild(slot);
        list.appendChild(card);
      });
      app.appendChild(list);
    }

    if ((s.photos || []).length) {
      app.appendChild(el("h2", { text: "Foto progres" }));
      app.appendChild(el("div", { class: "klien-photos" }, s.photos.map(function (ph) {
        return el("figure", {}, [el("img", { src: photoUrl(ph.id), alt: ph.cap || "Foto progres " + date(ph.date), loading: "lazy", width: "400", height: "300", "data-lightbox": "", "data-lb-group": "progres", "data-lb-src": photoUrl(ph.id), "data-lb-caption": (ph.cap ? ph.cap + " · " : "") + date(ph.date) }),
          el("figcaption", { text: date(ph.date) + (ph.cap ? " · " + ph.cap : "") })]);
      })));
    }

    if ((s.updates || []).length) {
      app.appendChild(el("h2", { text: "Kabar lapangan" }));
      app.appendChild(el("ul", { class: "klien-updates" }, s.updates.map(function (u) { return el("li", {}, [el("strong", { text: date(u.date) }), " — " + (u.text || "")]); })));
    }

    if ((s.termin || []).length) {
      app.appendChild(el("h2", { text: "Termin pembayaran" }));
      var tb = el("tbody");
      s.termin.forEach(function (t) {
        tb.appendChild(el("tr", {}, [el("td", { text: "T" + t.no }), el("td", { text: t.label || "" }), el("td", { class: "num", text: num(t.pct, 2) + "%" }), el("td", { class: "num", text: rp(t.value) }),
          el("td", {}, [el("span", { class: "klien-badge klien-badge--" + (t.status === "Lunas" ? "ok" : t.status === "Ditagihkan" ? "warn" : "neutral"), text: t.status + (t.jatuhTempo && t.status === "Ditagihkan" ? " · jatuh tempo " + date(t.jatuhTempo) : "") })])]));
      });
      app.appendChild(el("div", { class: "table-wrap" }, [el("table", { class: "klien-table" }, [el("thead", {}, [el("tr", {}, ["No", "Termin", "Bobot", "Nilai", "Status"].map(function (h, i) { return el("th", { class: i === 2 || i === 3 ? "num" : null, text: h }); }))]), tb])]));
    }
    app.appendChild(el("p", { class: "muted small klien-foot", text: "Halaman ini baca-saja dan khusus untuk Anda — mohon tidak dibagikan. Pertanyaan? Hubungi " + ((s.contact || {}).pm || "tim proyek kami") + " melalui WhatsApp." }));
  }

  fetch(API + "?action=view&t=" + encodeURIComponent(token) + "&_=" + Date.now(), { credentials: "omit", cache: "no-store" })
    .then(function (r) { return r.json().catch(function () { return { ok: false, message: "Server tidak merespons dengan benar." }; }).then(function (j) { if (!r.ok || !j.ok) throw new Error(j.message || "Tautan tidak dapat dibuka."); return j; }); })
    .then(render)
    .catch(function (e) { fail(e.message); });
})();
