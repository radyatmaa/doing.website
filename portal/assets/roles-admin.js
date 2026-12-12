/* =========================================================
   do/ing architecture — D11 Manajemen Peran & Wewenang (RBAC)
   - Tambah peran baru, rename peran (bawaan & kustom), atur rentang
     tanggal berlaku (validFrom–validUntil), dan checklist 18 wewenang.
   - Berkomunikasi dengan api/roles.php & menyinkronkan dropdown peran di portal.js.
   ========================================================= */
(function () {
  "use strict";

  var LEVEL_LABELS = {
    5: "Lv.5 · Setara CEO (Penuh)",
    4: "Lv.4 · Setara Head (Kepala Divisi)",
    3: "Lv.3 · Setara Team Leader / PM",
    2: "Lv.2 · Setara Staff (Pelaksana)",
    1: "Lv.1 · Viewer (Baca Saja)"
  };

  var PRESET_BY_LEVEL = {
    5: null, // semua
    4: ["proj_view", "design_rab", "field_ops", "procurement", "handover_docs", "crm_leads", "client_portal", "finance_cash", "payroll_view", "cms_portfolio", "cms_web", "approve_docs", "user_manage", "brand_config"],
    3: ["proj_view", "design_rab", "field_ops", "procurement", "handover_docs", "crm_leads", "client_portal", "cms_portfolio", "approve_docs"],
    2: ["proj_view", "design_rab", "field_ops", "procurement", "cms_portfolio"],
    1: ["proj_view"]
  };

  var roles = [];
  var catalog = [];
  var canEdit = false;
  var selectedId = "";
  var isCreating = false;
  var draft = null;
  var dirty = false;

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function apiUrl(ep) {
    if (window.DAStore && DAStore.apiUrl) return DAStore.apiUrl(ep);
    var b = document.body && document.body.getAttribute("data-base");
    return (b ? (/\/$/.test(b) ? b : b + "/") : "../") + "api/" + ep;
  }
  function csrf() {
    if (window.DAPortal && DAPortal.csrf) return DAPortal.csrf();
    try { return sessionStorage.getItem("da_csrf") || ""; } catch (e) { return ""; }
  }
  function toast(msg, tone) {
    if (window.DAUI && DAUI.toast) DAUI.toast(msg, tone || "ok");
  }
  function allKeys() {
    var out = [];
    catalog.forEach(function (g) {
      (g.items || []).forEach(function (it) { out.push(it.key); });
    });
    return out;
  }
  function todayIso() {
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function addDaysIso(baseDate, days) {
    var p = String(baseDate || todayIso()).split("-");
    var dt = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    dt.setDate(dt.getDate() + days);
    return dt.getFullYear() + "-" + String(dt.getMonth() + 1).padStart(2, "0") + "-" + String(dt.getDate()).padStart(2, "0");
  }
  function fmtDateShort(iso) {
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "";
    var months = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
    var p = iso.split("-");
    return Number(p[2]) + " " + months[Number(p[1]) - 1] + " " + p[0];
  }
  function statusBadge(r) {
    if (r.status === "expired") return '<span class="badge badge--bad">Kedaluwarsa</span>';
    if (r.status === "scheduled") return '<span class="badge badge--warn">Terjadwal</span>';
    return '<span class="badge badge--ok">Aktif</span>';
  }
  function dateSummary(r) {
    if (!r.validFrom && !r.validUntil) return "Berlaku selamanya";
    if (r.validFrom && r.validUntil) return fmtDateShort(r.validFrom) + " – " + fmtDateShort(r.validUntil);
    if (r.validFrom) return "Mulai " + fmtDateShort(r.validFrom);
    return "Sampai " + fmtDateShort(r.validUntil);
  }
  function cloneRole(r) {
    return {
      id: r.id || "",
      name: r.name || "",
      baseLevel: Number(r.baseLevel) || 2,
      isSystem: !!r.isSystem,
      description: r.description || "",
      authorities: Array.isArray(r.authorities) ? r.authorities.slice() : [],
      validFrom: r.validFrom || "",
      validUntil: r.validUntil || "",
      status: r.status || "active",
      userCount: Number(r.userCount) || 0
    };
  }
  function notifyUpdated() {
    try {
      document.dispatchEvent(new CustomEvent("da:roles-updated", { detail: { roles: roles.slice() } }));
    } catch (e) {}
  }

  async function fetchRoles() {
    try {
      var res = await fetch(apiUrl("roles.php?_=" + Date.now()), {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        headers: { Accept: "application/json" }
      });
      var d = await res.json();
      if (!res.ok || !d || !d.ok) return false;
      roles = Array.isArray(d.roles) ? d.roles : [];
      catalog = Array.isArray(d.catalog) ? d.catalog : [];
      canEdit = !!d.canEdit;
      if (!selectedId && roles.length) selectedId = roles[0].id;
      notifyUpdated();
      return true;
    } catch (e) {
      return false;
    }
  }

  async function postRole(payload) {
    var tok = csrf();
    payload.csrf = tok;
    var res = await fetch(apiUrl("roles.php"), {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", Accept: "application/json", "X-CSRF-Token": tok },
      body: JSON.stringify(payload)
    });
    var d = await res.json().catch(function () { return { ok: false, message: "Respons server tidak valid." }; });
    if (!res.ok || !d || !d.ok) {
      throw new Error((d && d.message) || ("HTTP " + res.status));
    }
    if (Array.isArray(d.roles)) {
      roles = d.roles;
      notifyUpdated();
    }
    return d;
  }

  function startCreate() {
    isCreating = true;
    selectedId = "";
    dirty = true;
    draft = {
      id: "",
      name: "",
      baseLevel: 3,
      isSystem: false,
      description: "",
      authorities: (PRESET_BY_LEVEL[3] || []).slice(),
      validFrom: todayIso(),
      validUntil: "",
      status: "active",
      userCount: 0
    };
    render();
    var nm = document.getElementById("rbac-name");
    if (nm) nm.focus();
  }

  function selectRole(id) {
    var hit = roles.filter(function (r) { return r.id === id; })[0];
    if (!hit) return;
    isCreating = false;
    selectedId = hit.id;
    draft = cloneRole(hit);
    dirty = false;
    render();
  }

  function render() {
    var host = document.getElementById("roles-app");
    if (!host) return;
    if (!roles.length && !isCreating) {
      host.innerHTML = '<p class="muted">Memuat daftar peran dan wewenang…</p>';
      return;
    }
    if (!draft && roles.length) {
      selectedId = roles[0].id;
      draft = cloneRole(roles[0]);
      dirty = false;
    }

    var totalAuth = allKeys().length || 18;
    var activeCnt = roles.filter(function (r) { return r.status === "active"; }).length;
    var expiredCnt = roles.filter(function (r) { return r.status === "expired"; }).length;

    var headHtml =
      '<div class="rbac-head">' +
        '<div>' +
          '<h2 id="h-roles">Peran &amp; Wewenang (RBAC)</h2>' +
          '<p class="muted small">Tambah peran kustom, ubah nama peran, atur masa berlaku (tanggal mulai–selesai), dan sesuaikan checklist wewenang per modul.</p>' +
        '</div>' +
        '<div class="btn-row">' +
          '<span class="badge badge--ok">' + activeCnt + ' aktif</span>' +
          (expiredCnt ? '<span class="badge badge--bad">' + expiredCnt + ' kedaluwarsa</span>' : '') +
          (canEdit ? '<button type="button" class="btn btn--primary" data-rbac-act="new">+ Tambah Peran Baru</button>' : '') +
        '</div>' +
      '</div>';

    var listHtml = '<div class="rbac-list" role="listbox" aria-label="Daftar peran">' +
      roles.map(function (r) {
        var sel = !isCreating && r.id === selectedId;
        return '<button type="button" class="rbac-card' + (sel ? ' is-selected' : '') + '" data-rbac-select="' + esc(r.id) + '" aria-selected="' + (sel ? 'true' : 'false') + '">' +
          '<div class="rbac-card__top">' +
            '<span class="rbac-card__name">' + esc(r.name) + '</span>' +
            '<span class="rbac-card__lv">Lv.' + esc(r.baseLevel) + '</span>' +
          '</div>' +
          '<div class="rbac-card__meta">' +
            statusBadge(r) +
            '<span>' + esc(r.authorities.length + '/' + totalAuth + ' wewenang') + '</span>' +
            '<span>· ' + esc(r.userCount + ' akun') + '</span>' +
            (r.isSystem ? '<span>· Bawaan</span>' : '<span>· Kustom</span>') +
          '</div>' +
          '<div class="rbac-card__dates">' + esc(dateSummary(r)) + '</div>' +
        '</button>';
      }).join("") +
      '</div>';

    var isCeoRole = !isCreating && draft && draft.id === "ceo";
    var lockedAuth = isCeoRole || !canEdit;
    var levelOpts = [5, 4, 3, 2, 1].map(function (lv) {
      return '<option value="' + lv + '"' + (Number(draft.baseLevel) === lv ? ' selected' : '') + '>' + esc(LEVEL_LABELS[lv]) + '</option>';
    }).join("");

    var groupsHtml = catalog.map(function (g, gIdx) {
      var items = g.items || [];
      var checkedCnt = items.filter(function (it) { return draft.authorities.indexOf(it.key) >= 0; }).length;
      var allOn = checkedCnt === items.length && items.length > 0;
      return '<div class="rbac-group">' +
        '<div class="rbac-group__head">' +
          '<h4 class="rbac-group__title">' + esc(g.group) + ' <span class="rbac-group__cnt">(' + checkedCnt + '/' + items.length + ')</span></h4>' +
          (!lockedAuth ? '<button type="button" class="btn btn--sm" data-rbac-grp="' + gIdx + '">' + (allOn ? 'Kosongkan grup' : 'Pilih semua') + '</button>' : '') +
        '</div>' +
        '<div class="rbac-group__items">' +
          items.map(function (it) {
            var on = draft.authorities.indexOf(it.key) >= 0;
            return '<label class="rbac-item' + (on ? ' is-checked' : '') + (lockedAuth ? ' is-locked' : '') + '">' +
              '<input type="checkbox" data-rbac-auth="' + esc(it.key) + '"' + (on ? ' checked' : '') + (lockedAuth ? ' disabled' : '') + '>' +
              '<span class="rbac-item__body">' +
                '<span class="rbac-item__label">' + esc(it.label) + '</span>' +
                '<span class="rbac-item__desc">' + esc(it.desc) + '</span>' +
              '</span>' +
            '</label>';
          }).join("") +
        '</div>' +
      '</div>';
    }).join("");

    var editorHtml =
      '<div class="rbac-editor">' +
        '<div class="rbac-editor__head">' +
          '<div>' +
            '<h3 class="rbac-editor__title">' + (isCreating ? 'Tambah Peran Baru' : ('Kelola Peran: ' + esc(draft.name))) + '</h3>' +
            '<p class="rbac-editor__sub">' +
              (isCeoRole
                ? 'Peran CEO selalu memiliki wewenang penuh dan tidak memiliki batas tanggal agar sistem tidak terkunci. Anda tetap dapat me-rename nama tampilannya.'
                : (isCreating
                    ? 'Isi nama peran, pilih tingkat dasar, rentang tanggal berlaku (opsional), dan centang wewenang yang diizinkan.'
                    : 'Anda dapat me-rename nama peran, mengubah masa berlaku tanggal, serta mencentang/menghapus wewenang di bawah ini.')) +
            '</p>' +
          '</div>' +
          (!isCreating ? statusBadge(draft) : '<span class="badge badge--info">Draf Baru</span>') +
        '</div>' +

        '<div>' +
          '<p class="rbac-sec-title">1. Identitas &amp; Masa Berlaku Peran</p>' +
          '<div class="rbac-fields">' +
            '<div class="field">' +
              '<label for="rbac-name">Nama peran (bisa di-rename)</label>' +
              '<input id="rbac-name" type="text" maxlength="48" placeholder="Mis. Site Manager, QS, Arsitek Proyek…" value="' + esc(draft.name) + '"' + (!canEdit ? ' disabled' : '') + '>' +
              '<span class="hint">Mengubah nama peran otomatis memperbarui label pada semua akun yang memakainya.</span>' +
            '</div>' +
            '<div class="field">' +
              '<label for="rbac-level">Tingkat dasar (hierarki)</label>' +
              '<select id="rbac-level"' + (isCeoRole || !canEdit ? ' disabled' : '') + '>' + levelOpts + '</select>' +
              '<span class="hint">Menentukan posisi hierarki persetujuan dan pengelolaan tim.</span>' +
            '</div>' +
            '<div class="field">' +
              '<label for="rbac-from">Berlaku mulai tanggal (opsional)</label>' +
              '<input id="rbac-from" type="date" value="' + esc(draft.validFrom) + '"' + (isCeoRole || !canEdit ? ' disabled' : '') + '>' +
            '</div>' +
            '<div class="field">' +
              '<label for="rbac-until">Berlaku sampai tanggal (opsional)</label>' +
              '<input id="rbac-until" type="date" value="' + esc(draft.validUntil) + '"' + (isCeoRole || !canEdit ? ' disabled' : '') + '>' +
              (!isCeoRole && canEdit
                ? '<div class="rbac-quick-dates">' +
                    '<button type="button" class="rbac-qbtn" data-rbac-dur="forever">Tanpa batas</button>' +
                    '<button type="button" class="rbac-qbtn" data-rbac-dur="30">+30 hari</button>' +
                    '<button type="button" class="rbac-qbtn" data-rbac-dur="90">+90 hari</button>' +
                    '<button type="button" class="rbac-qbtn" data-rbac-dur="365">+1 tahun</button>' +
                  '</div>'
                : '') +
            '</div>' +
            '<div class="field field--full">' +
              '<label for="rbac-desc">Deskripsi singkat peran</label>' +
              '<input id="rbac-desc" type="text" maxlength="200" placeholder="Jelaskan tanggung jawab utama peran ini…" value="' + esc(draft.description) + '"' + (!canEdit ? ' disabled' : '') + '>' +
            '</div>' +
          '</div>' +
        '</div>' +

        '<div>' +
          '<div class="rbac-auth-head">' +
            '<p class="rbac-sec-title">2. Checklist Wewenang (Authorities · ' + draft.authorities.length + '/' + totalAuth + ' dipilih)</p>' +
            (!lockedAuth
              ? '<div class="rbac-auth-tools">' +
                  '<button type="button" class="btn btn--sm" data-rbac-act="preset">Isi sesuai tingkat</button>' +
                  '<button type="button" class="btn btn--sm" data-rbac-act="check-all">Centang semua</button>' +
                  '<button type="button" class="btn btn--sm" data-rbac-act="uncheck-all">Kosongkan</button>' +
                '</div>'
              : '') +
          '</div>' +
          '<div class="rbac-groups">' + groupsHtml + '</div>' +
        '</div>' +

        '<p id="rbac-msg" class="form-msg" role="status" hidden></p>' +

        '<div class="rbac-foot">' +
          '<div class="rbac-foot__left">' +
            (dirty ? '<span class="rbac-dirty">Ada perubahan belum disimpan</span>' : '<span class="muted small">Tersimpan di server</span>') +
          '</div>' +
          '<div class="rbac-foot__right">' +
            (isCreating ? '<button type="button" class="btn" data-rbac-act="cancel">Batal</button>' : '') +
            (!isCreating && draft.isSystem && canEdit ? '<button type="button" class="btn" data-rbac-act="reset">Reset bawaan</button>' : '') +
            (!isCreating && !draft.isSystem && canEdit ? '<button type="button" class="btn btn--danger" data-rbac-act="delete">Hapus peran</button>' : '') +
            (canEdit ? '<button type="button" class="btn btn--primary" data-rbac-act="save">' + (isCreating ? 'Buat peran baru' : 'Simpan perubahan') + '</button>' : '') +
          '</div>' +
        '</div>' +
      '</div>';

    host.innerHTML = headHtml + '<div class="rbac-grid">' + listHtml + editorHtml + '</div>';
  }

  function showErr(text) {
    var m = document.getElementById("rbac-msg");
    if (!m) return;
    m.textContent = text;
    m.className = "form-msg form-msg--bad";
    m.hidden = false;
  }

  function bindEvents() {
    var host = document.getElementById("roles-app");
    if (!host || host._rbacBound) return;
    host._rbacBound = true;

    host.addEventListener("input", function (e) {
      if (!draft) return;
      var t = e.target;
      if (t.id === "rbac-name") { draft.name = t.value; dirty = true; }
      else if (t.id === "rbac-desc") { draft.description = t.value; dirty = true; }
      else if (t.id === "rbac-from") { draft.validFrom = t.value; dirty = true; }
      else if (t.id === "rbac-until") { draft.validUntil = t.value; dirty = true; }
      var dirtyEl = host.querySelector(".rbac-foot__left");
      if (dirtyEl && dirty) dirtyEl.innerHTML = '<span class="rbac-dirty">Ada perubahan belum disimpan</span>';
    });

    host.addEventListener("change", function (e) {
      if (!draft) return;
      var t = e.target;
      if (t.id === "rbac-level") {
        draft.baseLevel = Number(t.value) || 2;
        dirty = true;
        render();
        return;
      }
      var authKey = t.getAttribute && t.getAttribute("data-rbac-auth");
      if (authKey) {
        var idx = draft.authorities.indexOf(authKey);
        if (t.checked && idx < 0) draft.authorities.push(authKey);
        else if (!t.checked && idx >= 0) draft.authorities.splice(idx, 1);
        dirty = true;
        render();
      }
    });

    host.addEventListener("click", async function (e) {
      var selBtn = e.target.closest("[data-rbac-select]");
      if (selBtn) {
        selectRole(selBtn.getAttribute("data-rbac-select"));
        return;
      }

      var durBtn = e.target.closest("[data-rbac-dur]");
      if (durBtn && draft) {
        var d = durBtn.getAttribute("data-rbac-dur");
        if (d === "forever") {
          draft.validFrom = "";
          draft.validUntil = "";
        } else {
          var days = Number(d) || 30;
          if (!draft.validFrom) draft.validFrom = todayIso();
          draft.validUntil = addDaysIso(draft.validFrom, days);
        }
        dirty = true;
        render();
        return;
      }

      var grpBtn = e.target.closest("[data-rbac-grp]");
      if (grpBtn && draft) {
        var g = catalog[Number(grpBtn.getAttribute("data-rbac-grp"))];
        if (!g || !g.items) return;
        var keys = g.items.map(function (it) { return it.key; });
        var allOn = keys.every(function (k) { return draft.authorities.indexOf(k) >= 0; });
        if (allOn) {
          draft.authorities = draft.authorities.filter(function (k) { return keys.indexOf(k) < 0; });
        } else {
          keys.forEach(function (k) { if (draft.authorities.indexOf(k) < 0) draft.authorities.push(k); });
        }
        dirty = true;
        render();
        return;
      }

      var actBtn = e.target.closest("[data-rbac-act]");
      if (!actBtn) return;
      var act = actBtn.getAttribute("data-rbac-act");

      if (act === "new") { startCreate(); return; }
      if (act === "cancel") {
        isCreating = false;
        if (roles.length) selectRole(roles[0].id);
        return;
      }
      if (act === "preset" && draft) {
        var p = PRESET_BY_LEVEL[Number(draft.baseLevel)];
        draft.authorities = p ? p.slice() : allKeys();
        dirty = true;
        render();
        return;
      }
      if (act === "check-all" && draft) {
        draft.authorities = allKeys();
        dirty = true;
        render();
        return;
      }
      if (act === "uncheck-all" && draft) {
        draft.authorities = [];
        dirty = true;
        render();
        return;
      }

      if (act === "save" && draft) {
        var name = String(draft.name || "").trim();
        if (name.length < 2) { showErr("Nama peran wajib diisi (minimal 2 karakter)."); return; }
        if (draft.validFrom && draft.validUntil && draft.validUntil < draft.validFrom) {
          showErr("Tanggal berlaku sampai tidak boleh lebih awal dari tanggal mulai.");
          return;
        }
        actBtn.disabled = true;
        try {
          var res = await postRole({
            action: isCreating ? "create" : "update",
            id: draft.id,
            name: name,
            baseLevel: Number(draft.baseLevel) || 2,
            description: String(draft.description || "").trim(),
            validFrom: draft.validFrom || "",
            validUntil: draft.validUntil || "",
            authorities: draft.authorities.slice()
          });
          toast(res.message || "Peran disimpan.", "ok");
          var targetId = isCreating ? (res.id || (roles[0] && roles[0].id)) : draft.id;
          isCreating = false;
          selectRole(targetId);
        } catch (err) {
          showErr(err && err.message ? err.message : "Gagal menyimpan peran.");
        } finally {
          actBtn.disabled = false;
        }
        return;
      }

      if (act === "reset" && draft && draft.isSystem) {
        var okR = window.DAUI ? await DAUI.confirm("Kembalikan peran \"" + draft.name + "\" ke nama, tanggal, dan checklist wewenang bawaan?", { title: "Reset Peran Bawaan", okLabel: "Reset" }) : true;
        if (!okR) return;
        actBtn.disabled = true;
        try {
          var resR = await postRole({ action: "reset", id: draft.id });
          toast(resR.message || "Peran direset.", "ok");
          selectRole(draft.id);
        } catch (err) {
          showErr(err && err.message ? err.message : "Gagal mereset peran.");
        } finally {
          actBtn.disabled = false;
        }
        return;
      }

      if (act === "delete" && draft && !draft.isSystem) {
        var okD = window.DAUI ? await DAUI.confirm("Hapus peran kustom \"" + draft.name + "\" secara permanen?", { title: "Hapus Peran", okLabel: "Hapus", danger: true }) : true;
        if (!okD) return;
        actBtn.disabled = true;
        try {
          var resD = await postRole({ action: "delete", id: draft.id });
          toast(resD.message || "Peran dihapus.", "ok");
          if (roles.length) selectRole(roles[0].id);
        } catch (err) {
          showErr(err && err.message ? err.message : "Gagal menghapus peran.");
        } finally {
          actBtn.disabled = false;
        }
      }
    });
  }

  function init() {
    var host = document.getElementById("roles-app");
    if (!host) return;
    bindEvents();
    fetchRoles().then(function (ok) {
      if (ok) render();
      else host.innerHTML = '<p class="muted small">Manajemen peran hanya tersedia saat terhubung ke server portal.</p>';
    });
  }

  window.DARoles = {
    list: function () { return roles.slice(); },
    reload: function () { return fetchRoles().then(function (ok) { if (ok) render(); return roles.slice(); }); }
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
