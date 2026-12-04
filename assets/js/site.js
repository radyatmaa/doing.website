/* doing architecture — JS situs publik (seminimal mungkin)
   1. Menu mobile  2. Filter proyek  3. Tahun berjalan  4. Form demo */
(function () {
  "use strict";

  /* 1. Menu mobile */
  var toggle = document.querySelector(".menu-toggle");
  var nav = document.getElementById("site-nav");
  if (toggle && nav) {
    toggle.addEventListener("click", function () {
      var open = nav.classList.toggle("is-open");
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
    });
  }

  /* 2. Filter proyek: tombol [data-filter-group][data-value], kartu [data-tipe][data-lingkup] */
  var grid = document.querySelector("[data-filter-grid]");
  if (grid) {
    var state = { tipe: "semua", lingkup: "semua" };
    var chips = document.querySelectorAll(".chip[data-filter-group]");
    var count = document.querySelector("[data-filter-count]");
    var empty = document.querySelector("[data-filter-empty]");
    var apply = function () {
      var shown = 0;
      grid.querySelectorAll(".card").forEach(function (card) {
        var ok = (state.tipe === "semua" || card.dataset.tipe === state.tipe) &&
                 (state.lingkup === "semua" || card.dataset.lingkup === state.lingkup);
        card.hidden = !ok;
        if (ok) shown++;
      });
      if (count) count.textContent = count.dataset.template.replace("{n}", shown);
      if (empty) empty.hidden = shown !== 0;
    };
    chips.forEach(function (chip) {
      chip.addEventListener("click", function () {
        var group = chip.dataset.filterGroup;
        state[group] = chip.dataset.value;
        chips.forEach(function (c) {
          if (c.dataset.filterGroup === group) c.setAttribute("aria-pressed", c === chip ? "true" : "false");
        });
        apply();
      });
    });
    document.addEventListener("da:portfolio-rendered", apply);
    apply();
  }

  /* 3. Tahun berjalan di footer */
  document.querySelectorAll(".js-year").forEach(function (el) {
    el.textContent = new Date().getFullYear();
  });

  /* 4. Form brief: kirim ke form/brief.php (PHP di Hostinger).
        Tanpa JS, form tetap terkirim biasa lalu diarahkan ke halaman terima kasih. */
  document.querySelectorAll("form[data-brief]").forEach(function (form) {
    var ts = form.querySelector('input[name="ts"]');
    if (ts) ts.value = Date.now();
    var page = form.querySelector('input[name="halaman"]');
    if (page) page.value = location.pathname;
    var status = form.querySelector(".form-status");
    var btn = form.querySelector('button[type="submit"]');
    var say = function (text, isError) {
      status.textContent = text;
      status.classList.toggle("form-status--error", !!isError);
      status.hidden = false;
      status.focus();
    };
    form.addEventListener("submit", function (e) {
      if (!window.fetch || !window.FormData) return;   // browser lama: kirim biasa
      e.preventDefault();
      btn.disabled = true;
      fetch(form.action, { method: "POST", body: new FormData(form), headers: { Accept: "application/json" } })
        .then(function (res) {
          return res.json().catch(function () { return { ok: false, offline: true }; });
        })
        .then(function (data) {
          if (data.ok) { say(data.message || form.dataset.ok); form.reset(); }
          else if (data.offline) { say(form.dataset.local, true); }
          else { say(data.message || form.dataset.fail, true); }
        })
        .catch(function () { say(form.dataset.fail, true); })
        .then(function () { btn.disabled = false; });
    });
  });
})();
