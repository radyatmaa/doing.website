/* Registri Klien (portal/perusahaan/klien/). Hanya Team Leader+ (dijaga juga di api/clients.php). */
(function () {
  "use strict";
  var S = window.DAStore, esc = S.fmt.esc;
  var ST = { items: [], q: "", canDelete: false, err: "", loaded: false };
  function $(q, r) { return (r || document).querySelector(q); }

  function api(action, body) {
    var csrf = ""; try { csrf = sessionStorage.getItem("da_csrf") || ""; } catch (e) {}
    var url = S.apiUrl("clients.php" + (body ? "" : "?" + action + "&_=" + Date.now()));
    var opt = body
      ? { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf }, body: JSON.stringify(Object.assign({ action: action, csrf: csrf }, body)) }
      : { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } };
    return fetch(url, opt).then(function (r) {
      return r.json().catch(function () { return { ok: false, message: "Respons server tidak valid (" + r.status + ")." }; }).then(function (j) {
        if (!r.ok || j.ok === false) throw new Error(j.message || "Gagal (" + r.status + ").");
        return j;
      });
    });
  }
  function load() {
    return api("action=list").then(function (j) { ST.items = j.items || []; ST.canDelete = !!j.canDelete; ST.err = ""; })
      .catch(function (e) { ST.items = []; ST.err = e.message; }).then(function () { ST.loaded = true; render(); });
  }
  function projName(code) { var p = S.projects.get ? S.projects.get(code) : null; return p ? (p.short || p.code) : code; }

  function match(c) {
    var q = ST.q.trim().toLowerCase(); if (!q) return true;
    var hay = [c.nama, c.perusahaan, c.jenis, c.hp, c.email, c.projects.join(" ")].join(" ").toLowerCase();
    return hay.indexOf(q) >= 0;
  }
  function portalState(c, code) {
    var pt = (c.portal && c.portal[code]) || null;
    if (!pt || !pt.total) return '<span class="badge badge--neutral">Belum ada tautan</span>';
    if (pt.active > 0) return '<span class="badge badge--ok">Aktif s/d ' + esc(S.fmt.dateShort(String(pt.expires || "").slice(0, 10))) + "</span>" +
      (pt.lastView ? ' <span class="muted small">dibuka ' + esc(S.fmt.dateShort(String(pt.lastView).slice(0, 10))) + "</span>" : "");
    return '<span class="badge badge--bad">Dicabut / berakhir</span>';
  }
  function chips(c) {
    if (!c.projects.length) return '<span class="muted small">Belum ada proyek</span>';
    return '<div class="kl-chips">' + c.projects.map(function (code) {
      return '<div class="kl-chip" title="' + esc(code) + '"><strong>' + esc(projName(code)) + "</strong> " + portalState(c, code) +
        ' <a href="../../proyek/dashboard/" data-kl="go" data-code="' + esc(code) + '">Dashboard proyek</a>' +
        ' <a href="../../proyek/klien/" data-kl="go" data-code="' + esc(code) + '">Portal klien</a></div>';
    }).join("") + "</div>";
  }
  function waLink(hp) { var d = String(hp || "").replace(/\D/g, ""); return d ? "https://wa.me/" + d : ""; }

  function render() {
    var root = $("#klien-app"); if (!root) return;
    var rows = ST.items.filter(match);
    var h = '<div class="kl-bar"><input type="search" class="kl-search" id="kl-q" placeholder="Cari nama, HP, email, proyek…" aria-label="Cari klien" value="' + esc(ST.q) + '">' +
      '<button type="button" class="btn btn--primary" data-kl="new">+ Tambah klien</button></div>';
    if (ST.err) h += '<p class="form-error" role="alert">' + esc(ST.err) + "</p>";
    h += '<p class="muted small kl-note">Data sensitif. NIK ditampilkan tersamar; tombol “Lihat NIK” mencatat pembukaan data di jejak audit. Team Leader hanya melihat klien dari proyek yang dapat diaksesnya.</p>';
    if (!ST.loaded) h += '<p class="muted">Memuat data klien…</p>';
    else if (!rows.length) h += '<div class="panel"><p class="muted">' + (ST.items.length ? "Tidak ada klien yang cocok." : "Belum ada klien terdaftar.") + "</p></div>";
    else {
      h += '<div class="table-wrap"><table class="table"><thead><tr><th>Nama</th><th>Jenis</th><th>HP</th><th>NIK</th><th>Proyek</th><th><span class="sr-only">Aksi</span></th></tr></thead><tbody>';
      rows.forEach(function (c) {
        var wa = waLink(c.hp);
        h += '<tr id="kl-' + esc(c.id) + '"><td><strong>' + esc(c.nama) + "</strong>" + (c.leadId ? ' <span class="badge badge--info" title="Dibuat dari lead CRM">Dari CRM</span>' : "") + (c.perusahaan ? '<br><span class="muted small">' + esc(c.perusahaan) + (c.jabatan ? " · " + esc(c.jabatan) : "") + "</span>" : "") + "</td>" +
          '<td><span class="badge badge--neutral">' + esc(c.jenis) + "</span></td>" +
          "<td>" + (c.hp ? esc("+" + c.hp) : '<span class="muted">—</span>') + "</td>" +
          '<td class="kl-nik">' + (c.nik ? esc(c.nik) : '<span class="muted">—</span>') + "</td>" +
          "<td>" + chips(c) + "</td>" +
          '<td><div class="kl-act">' + (c.nik ? '<button type="button" class="btn btn--sm" data-kl="nik" data-id="' + esc(c.id) + '">Lihat NIK</button>' : "") +
          (wa ? '<a class="btn btn--sm" href="' + esc(wa) + '" target="_blank" rel="noopener noreferrer">WhatsApp</a>' : "") +
          '<button type="button" class="btn btn--sm" data-kl="edit" data-id="' + esc(c.id) + '">Ubah</button>' +
          (ST.canDelete ? '<button type="button" class="btn btn--sm btn--danger" data-kl="del" data-id="' + esc(c.id) + '">Hapus</button>' : "") +
          "</div></td></tr>";
      });
      h += "</tbody></table></div>";
    }
    var keep = document.activeElement && document.activeElement.id === "kl-q";
    root.innerHTML = h;
    if (keep) { var q = $("#kl-q"); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
  }

  function field(name, label, val, o) {
    o = o || {};
    var input = o.area ? '<textarea id="klf-' + name + '" name="' + name + '" rows="2" maxlength="' + (o.max || 400) + '">' + esc(val || "") + "</textarea>"
      : '<input id="klf-' + name + '" name="' + name + '" type="' + (o.type || "text") + '" value="' + esc(val || "") + '"' + (o.max ? ' maxlength="' + o.max + '"' : "") + (o.mode ? ' inputmode="' + o.mode + '"' : "") + (o.ph ? ' placeholder="' + esc(o.ph) + '"' : "") + ' autocomplete="off">';
    return '<div class="field' + (o.full ? " field--full" : "") + '"><label for="klf-' + name + '">' + esc(label) + "</label>" + input + (o.hint ? '<span class="hint">' + esc(o.hint) + "</span>" : "") + "</div>";
  }
  function formBody(c) {
    c = c || { jenis: "Orang pribadi", projects: [] };
    var cur = (S.current && S.current()) || "";
    var sel = c.id ? c.projects : (c.projects && c.projects.length ? c.projects : (cur ? [cur] : []));
    var projs = S.projects.list().map(function (p) {
      return '<label><input type="checkbox" name="projects" value="' + esc(p.code) + '"' + (sel.indexOf(p.code) >= 0 ? " checked" : "") + "> <span>" + esc(p.code) + " · " + esc(p.name || "") + "</span></label>";
    }).join("");
    return '<form class="kl-form" id="kl-form" novalidate autocomplete="off"><input type="hidden" name="id" value="' + esc(c.id || "") + '"><input type="hidden" name="leadId" value="' + esc(c.leadId || "") + '">' +
      '<div class="field"><label for="klf-jenis">Jenis</label><select id="klf-jenis" name="jenis"><option' + (c.jenis === "Orang pribadi" ? " selected" : "") + '>Orang pribadi</option><option' + (c.jenis === "Badan usaha" ? " selected" : "") + ">Badan usaha</option></select></div>" +
      field("nama", "Nama lengkap / penanggung jawab", c.nama, { max: 120 }) +
      field("nik", "NIK (KTP)", c.nik, { max: 16, mode: "numeric", hint: "16 digit. Disimpan di server, tersamar di daftar." }) +
      field("npwp", "NPWP", c.npwp, { max: 25 }) +
      field("perusahaan", "Perusahaan (badan usaha)", c.perusahaan, { max: 120 }) +
      field("jabatan", "Jabatan", c.jabatan, { max: 80 }) +
      field("hp", "No. HP / WhatsApp", c.hp, { type: "tel", mode: "tel", max: 30, ph: "08… atau +62…" }) +
      field("hp2", "No. HP cadangan", c.hp2, { type: "tel", mode: "tel", max: 30 }) +
      field("email", "Email", c.email, { type: "email", max: 120, full: true }) +
      field("alamat", "Alamat (KTP / domisili)", c.alamat, { area: true, full: true }) +
      field("alamatProyek", "Alamat proyek", c.alamatProyek, { area: true, full: true }) +
      field("catatan", "Catatan", c.catatan, { area: true, full: true, max: 1500 }) +
      '<fieldset class="field field--full"><legend>Proyek tertaut</legend><div class="kl-projs">' + (projs || '<span class="muted small">Belum ada proyek.</span>') + "</div></fieldset>" +
      '<p class="kl-err field--full" id="kl-err" role="alert" hidden></p></form>';
  }
  function collect(w) {
    var f = $("#kl-form", w), o = {};
    ["id", "leadId", "jenis", "nama", "nik", "npwp", "perusahaan", "jabatan", "hp", "hp2", "email", "alamat", "alamatProyek", "catatan"].forEach(function (k) { o[k] = f.elements[k] ? f.elements[k].value : ""; });
    o.projects = Array.prototype.map.call(f.querySelectorAll('input[name="projects"]:checked'), function (x) { return x.value; });
    return o;
  }
  function openForm(c) {
    return DAUI.modal({
      title: c ? "Ubah klien" : "Tambah klien", body: formBody(c), wide: true, dismiss: null,
      buttons: [{ label: "Batal", value: null }, {
        label: "Simpan", primary: true, value: function (w) {
          var err = $("#kl-err", w); err.hidden = true;
          var d = collect(w);
          if (!d.nama.trim()) { err.textContent = "Nama klien wajib diisi."; err.hidden = false; return undefined; }
          return api("save", { client: d }).then(function (j) { markLead(d.leadId, j.item); DAUI.toast("Data klien disimpan.", "ok"); return load().then(function () { return true; }); })
            .catch(function (e) { err.textContent = e.message; err.hidden = false; return undefined; });
        }
      }]
    });
  }
  /* Lead CRM (dokumen LEAD, penyimpanan global) → prefill form klien; setelah disimpan, lead ditandai terkonversi (clientId). */
  function leadDoc(id) { try { return id ? S.docs.get(id, "global") : null; } catch (e) { return null; } }
  function leadPrefill(id) {
    var d = leadDoc(id); if (!d || d.type !== "LEAD") return null;
    var D = d.data || {}, parts = String(D.kontak || "").split(/[\/,;\s]+/).filter(Boolean);
    var email = parts.filter(function (x) { return x.indexOf("@") > 0; })[0] || "";
    var hp = parts.filter(function (x) { return x.indexOf("@") < 0 && x.replace(/\D/g, "").length >= 8; })[0] || "";
    var note = ["Dari CRM " + (d.no || ""), D.kebutuhan, D.anggaran ? "Anggaran ± " + S.fmt.rp(D.anggaran) : "", D.catatan].filter(Boolean).join(" · ");
    return { jenis: "Orang pribadi", nama: D.nama || "", hp: hp, email: email, alamatProyek: D.lokasi || "", catatan: note.slice(0, 1500), projects: D.proyek ? [D.proyek] : [], leadId: d.id };
  }
  function markLead(leadId, item) {
    var d = leadDoc(leadId); if (!d || !item || d.data.clientId) return;
    try {
      d.data.clientId = item.id;
      d.history = d.history || [];
      d.history.push({ t: S.now(), by: S.session().username, action: "Dijadikan klien", note: "" });
      S.docs.save(d); S.audit("Lead dijadikan klien", d.no || d.id);
    } catch (e) {}
  }
  function getFull(id) { return api("action=get&id=" + encodeURIComponent(id)).then(function (j) { return j.item; }); }
  function row(label, v) { return "<dt>" + esc(label) + "</dt><dd>" + (v ? esc(v) : '<span class="muted">—</span>') + "</dd>"; }

  var ACT = {
    "new": function () { return openForm(null); },
    lead: function (id) { var pf = leadPrefill(id); if (!pf) { DAUI.toast("Lead tidak ditemukan.", "bad"); return openForm(null); } return openForm(pf); },
    edit: function (id) { return getFull(id).then(openForm); },
    nik: function (id) {
      return getFull(id).then(function (c) {
        return DAUI.modal({ title: "Data identitas · " + c.nama, dismiss: true,
          body: '<dl class="kl-dl">' + row("NIK (KTP)", c.nik) + row("NPWP", c.npwp) + row("Alamat", c.alamat) + row("HP", c.hp ? "+" + c.hp : "") + row("Email", c.email) + "</dl>" +
            '<p class="muted small">Pembukaan data ini dicatat di jejak audit.</p>',
          buttons: [{ label: "Tutup", value: true, primary: true }] });
      });
    },
    del: function (id) {
      var c = ST.items.filter(function (x) { return x.id === id; })[0]; if (!c) return;
      return DAUI.confirm("Hapus klien “" + c.nama + "” dari registri? Tindakan ini tidak dapat dibatalkan.", { title: "Hapus klien?", danger: true, okLabel: "Hapus" }).then(function (ok) {
        if (ok) return api("delete", { id: id }).then(function () { DAUI.toast("Klien dihapus.", "ok"); return load(); });
      });
    }
  };

  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-kl]"); if (!b || !$("#klien-app") || !$("#klien-app").contains(b)) return;
    var k = b.getAttribute("data-kl");
    if (k === "go") {
      e.preventDefault();
      try { S.setCurrent(b.getAttribute("data-code")); } catch (x) {}
      location.href = b.getAttribute("href");
      return;
    }
    if (!ACT[k]) return;
    b.disabled = true;
    Promise.resolve().then(function () { return ACT[k](b.getAttribute("data-id")); })
      .catch(function (err) { DAUI.alert(err.message); })
      .then(function () { b.disabled = false; });
  });
  document.addEventListener("input", function (e) {
    if (e.target.id === "kl-q") { ST.q = e.target.value; render(); }
  });

  /* Tautan dalam: #<id> membuka klien; #new?lead=<id> membuka form dari lead CRM */
  function openHash() {
    var h = decodeURIComponent((location.hash || "").replace(/^#/, "")); if (!h) return;
    var m = /^new\?lead=(.+)$/.exec(h), p;
    if (m) p = ACT.lead(m[1]);
    else if (h === "new") p = ACT["new"]();
    else if (ST.items.some(function (x) { return x.id === h; })) { var row = document.getElementById("kl-" + h); if (row) row.scrollIntoView({ block: "center" }); p = ACT.edit(h); }
    else return;
    try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {}
    return Promise.resolve(p).catch(function (err) { DAUI.alert(err.message); });
  }
  function init() {
    if (!$("#klien-app")) return;
    if (!S.atLeast("Team Leader")) { $("#klien-app").innerHTML = '<p class="form-error">Halaman ini hanya untuk Team Leader, Head, dan CEO.</p>'; return; }
    render();
    load().then(openHash);
    if (S.on) S.on("projects", render);
  }
  if (S.ready) S.ready().then(init, init); else init();
})();
