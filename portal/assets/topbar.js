/* Bilah atas: jam, tanggal, dan cuaca di area proyek aktif (Open-Meteo, tanpa kunci). */
(function () {
  "use strict";
  var S = window.DAStore; if (!S) return;
  var DAYS = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
  var MON = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  var TTL = 15 * 60 * 1000;
  var root, btn, pop, st = { proj: null, wx: null, off: 7 * 3600, abbr: "WIB", timer: 0, fetchTimer: 0, loading: false, err: false };

  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function validCoord(p) { return p && typeof p.lat === "number" && typeof p.lon === "number" && isFinite(p.lat) && isFinite(p.lon); }
  function zoneByLon(lon) { return lon < 115 ? [7, "WIB"] : lon < 127.5 ? [8, "WITA"] : [9, "WIT"]; }
  function abbrOf(off, api) { return off === 25200 ? "WIB" : off === 28800 ? "WITA" : off === 32400 ? "WIT" : (api || "GMT" + (off >= 0 ? "+" : "-") + Math.abs(off / 3600)); }

  /* WMO → [label, ikon] */
  function wmo(c, day) {
    if (c === 0) return ["Cerah", day ? "sun" : "moon"];
    if (c === 1) return ["Cerah berawan", day ? "partly" : "moon"];
    if (c === 2) return ["Berawan sebagian", "partly"];
    if (c === 3) return ["Berawan", "cloud"];
    if (c === 45 || c === 48) return ["Kabut", "fog"];
    if (c >= 51 && c <= 57) return ["Gerimis", "drizzle"];
    if (c === 61 || c === 80 || c === 66) return ["Hujan ringan", "rain"];
    if (c === 63 || c === 81 || c === 67) return ["Hujan sedang", "rain"];
    if (c === 65 || c === 82) return ["Hujan lebat", "rain"];
    if (c >= 71 && c <= 77 || c === 85 || c === 86) return ["Salju", "cloud"];
    if (c === 95) return ["Hujan petir", "storm"];
    if (c === 96 || c === 99) return ["Hujan petir & es", "storm"];
    return ["Tidak diketahui", "cloud"];
  }
  var CL = '<path d="M7 18h10a4 4 0 0 0 .5-7.97A5.5 5.5 0 0 0 7 9.5 4.25 4.25 0 0 0 7 18z"/>';
  var ICON = {
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4 6.5 6.5 0 0 0 20 14.5z"/>',
    partly: '<path d="M8 3v1.5M2.5 9H4M4.2 5.2l1 1M12 5.2l-1 1"/><path d="M5.5 11a3 3 0 0 1 5.6-1.5"/><path d="M9 20h8.5a3.5 3.5 0 0 0 .4-6.97A4.8 4.8 0 0 0 9 12.5 3.8 3.8 0 0 0 9 20z"/>',
    cloud: CL,
    fog: '<path d="M7 14h10a4 4 0 0 0 .5-7.97A5.5 5.5 0 0 0 7 5.5 4.25 4.25 0 0 0 7 14z"/><path d="M4 18h16M7 21h10"/>',
    drizzle: CL.replace("18h10", "14h10").replace("10a4 4 0 0 0 .5-7.97A5.5 5.5 0 0 0 7 9.5 4.25 4.25 0 0 0 7 18z", "10a4 4 0 0 0 .5-7.97A5.5 5.5 0 0 0 7 5.5 4.25 4.25 0 0 0 7 14z") + '<path d="M9 18v1.5M13 18v1.5M17 18v1.5"/>',
    rain: '<path d="M7 14h10a4 4 0 0 0 .5-7.97A5.5 5.5 0 0 0 7 5.5 4.25 4.25 0 0 0 7 14z"/><path d="M8 17l-1 3M12 17l-1 3M16 17l-1 3"/>',
    storm: '<path d="M7 14h10a4 4 0 0 0 .5-7.97A5.5 5.5 0 0 0 7 5.5 4.25 4.25 0 0 0 7 14z"/><path d="M12 14l-2 4h3l-2 4"/>'
  };
  function svg(name, cls) { return '<svg class="' + (cls || "tb-ico") + '" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + ICON[name] + "</svg>"; }
  var CLOCK = '<svg class="tb-clock" viewBox="0 0 32 32" width="26" height="26" aria-hidden="true" focusable="false"><circle cx="16" cy="16" r="14" fill="none" stroke="currentColor" stroke-width="1.5"/>' +
    '<path d="M16 3.5v2M16 26.5v2M3.5 16h2M26.5 16h2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>' +
    '<line class="tb-h" x1="16" y1="16" x2="16" y2="9" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' +
    '<line class="tb-m" x1="16" y1="16" x2="16" y2="5.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>' +
    '<line class="tb-s" x1="16" y1="18" x2="16" y2="4.5" stroke="currentColor" stroke-width="0.9" stroke-linecap="round" opacity=".7"/><circle cx="16" cy="16" r="1.2" fill="currentColor"/></svg>';

  /* waktu proyek: geser UTC lalu baca dengan getUTC* */
  function pt() { return new Date(Date.now() + st.off * 1000); }
  function dateStr(d) { return DAYS[d.getUTCDay()] + ", " + d.getUTCDate() + " " + MON[d.getUTCMonth()] + " " + d.getUTCFullYear(); }
  function timeStr(d) { return pad(d.getUTCHours()) + ":" + pad(d.getUTCMinutes()) + ":" + pad(d.getUTCSeconds()); }
  function shortTime(ts, off) { var d = new Date(ts + off * 1000); return pad(d.getUTCHours()) + ":" + pad(d.getUTCMinutes()); }

  var elHm, elSec, elDate, elHandH, elHandM, elHandS, lastDateStr = "", lastLabelTime = "";

  function build() {
    var bar = document.querySelector("header.topbar"); if (!bar || document.querySelector(".tb-wx")) return !!document.querySelector(".tb-wx");
    root = document.createElement("div"); root.className = "tb-wx";
    root.innerHTML = '<button type="button" class="tb-btn" aria-haspopup="dialog" aria-expanded="false" aria-controls="tb-pop">' + CLOCK +
      '<span class="tb-txt"><span class="tb-time" data-tb="time"><span class="tb-hm">--:--</span><span class="tb-sec">:--</span></span><span class="tb-date" data-tb="date"></span></span>' +
      '<span class="tb-w" data-tb="wx"></span></button>' +
      '<div class="tb-pop" id="tb-pop" role="dialog" aria-label="Waktu dan cuaca proyek" hidden></div>';
    var sp = bar.querySelector(".topbar__spacer");
    if (sp && sp.nextSibling) bar.insertBefore(root, sp.nextSibling); else bar.appendChild(root);
    btn = root.querySelector(".tb-btn"); pop = root.querySelector(".tb-pop");
    elHm = root.querySelector(".tb-hm");
    elSec = root.querySelector(".tb-sec");
    elDate = q("date");
    elHandH = root.querySelector(".tb-h");
    elHandM = root.querySelector(".tb-m");
    elHandS = root.querySelector(".tb-s");
    btn.addEventListener("click", function () { pop.hidden ? open() : close(); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !pop.hidden) { close(); btn.focus(); } });
    document.addEventListener("click", function (e) { if (!pop.hidden && !root.contains(e.target)) close(); });
    return true;
  }
  function open() { renderPop(); pop.hidden = false; btn.setAttribute("aria-expanded", "true"); }
  function close() { pop.hidden = true; btn.setAttribute("aria-expanded", "false"); }
  function q(k) { return root.querySelector('[data-tb="' + k + '"]'); }

  function tick() {
    if (!root) return;
    var d = pt(), h = d.getUTCHours() % 12, m = d.getUTCMinutes(), s = d.getUTCSeconds();
    var hm = pad(d.getUTCHours()) + ":" + pad(m);
    var sec = ":" + pad(s) + " " + st.abbr;
    if (elHm && elHm.textContent !== hm) elHm.textContent = hm;
    if (elSec && elSec.textContent !== sec) elSec.textContent = sec;
    var ds = dateStr(d);
    if (elDate && lastDateStr !== ds) { elDate.textContent = ds; lastDateStr = ds; }
    if (elHandH) elHandH.setAttribute("transform", "rotate(" + ((h + m / 60) * 30) + " 16 16)");
    if (elHandM) elHandM.setAttribute("transform", "rotate(" + ((m + s / 60) * 6) + " 16 16)");
    if (elHandS) elHandS.setAttribute("transform", "rotate(" + (s * 6) + " 16 16)");
    if (!pop.hidden) { var pt2 = pop.querySelector("[data-tb=ptime]"); if (pt2) pt2.textContent = ds + " · " + timeStr(d) + " " + st.abbr; }
    if (lastLabelTime !== hm) { lastLabelTime = hm; label(); }
  }
  function label() {
    var d = pt(), p = st.proj, w = st.wx, t = dateStr(d) + ", " + pad(d.getUTCHours()) + ":" + pad(d.getUTCMinutes()) + " " + st.abbr;
    if (w) t += ". Cuaca " + (p ? p.location || p.code : "") + ": " + wmo(w.code, w.day)[0] + ", " + Math.round(w.temp) + " derajat Celsius";
    btn.setAttribute("aria-label", t + ". Tekan untuk rincian.");
  }
  function renderBadge() {
    if (!root) return;
    var w = st.wx, el = q("wx");
    if (!validCoord(st.proj)) el.innerHTML = '<span class="tb-na">' + (S.atLeast("Head") ? "Atur lokasi" : "Lokasi belum diatur") + "</span>";
    else if (w) { var c = wmo(w.code, w.day); el.innerHTML = svg(c[1]) + '<span class="tb-temp">' + Math.round(w.temp) + '°C</span><span class="tb-cond">' + esc(c[0]) + "</span>"; }
    else el.innerHTML = '<span class="tb-na">' + (st.err ? "Cuaca tidak tersedia" : "Memuat cuaca…") + "</span>";
    label();
    if (!pop.hidden) renderPop();
  }
  function renderPop() {
    var p = st.proj || {}, w = st.wx, can = S.atLeast("Head"), h = "";
    h += '<p class="tb-pop__loc">' + esc(p.location || p.name || "Proyek") + '</p><p class="tb-pop__t" data-tb="ptime"></p>';
    if (!validCoord(p)) h += '<p class="tb-pop__m">Koordinat proyek belum diisi. Zona waktu memakai WIB.</p>';
    else if (w) {
      var c = wmo(w.code, w.day);
      h += '<div class="tb-pop__main">' + svg(c[1], "tb-ico tb-ico--lg") + '<div><strong>' + Math.round(w.temp) + "°C</strong><br>" + esc(c[0]) + "</div></div>" +
        '<dl class="tb-pop__dl"><dt>Kelembapan</dt><dd>' + Math.round(w.hum) + "%</dd><dt>Curah hujan</dt><dd>" + (+w.rain).toFixed(1) + " mm</dd><dt>Angin</dt><dd>" + Math.round(w.wind) + " km/jam</dd><dt>Diperbarui</dt><dd>" + esc(shortTime(w.at, st.off) + " " + st.abbr) + "</dd></dl>";
    } else h += '<p class="tb-pop__m">' + (st.err ? "Cuaca tidak tersedia. Periksa koneksi internet." : "Memuat cuaca…") + "</p>";
    if (can) h += '<a class="tb-pop__a" href="' + esc(S.base() + "proyek/#edit=" + encodeURIComponent(p.code || "")) + '">' + (validCoord(p) ? "Ubah lokasi proyek" : "Atur lokasi") + "</a>";
    else if (!validCoord(p)) h += '<p class="tb-pop__m">Minta Head atau CEO mengatur lokasi proyek.</p>';
    pop.innerHTML = h; tick();
  }

  function key(code) { return "da_weather:" + code; }
  function readCache(p) {
    try { var c = JSON.parse(localStorage.getItem(key(p.code)) || "null"); if (c && c.lat === p.lat && c.lon === p.lon && c.w) return c; } catch (e) {}
    return null;
  }
  function apply(c) { st.wx = c.w; st.off = c.off; st.abbr = abbrOf(c.off, c.abbr); }
  function load(force) {
    clearTimeout(st.fetchTimer);
    var p = st.proj; if (!root || !p) return;
    if (!validCoord(p)) { st.wx = null; st.err = false; var z = isFinite(p.lon) && p.lon != null ? zoneByLon(+p.lon) : [7, "WIB"]; st.off = z[0] * 3600; st.abbr = z[1]; renderBadge(); tick(); return; }
    var z2 = zoneByLon(p.lon); var cache = readCache(p);
    if (cache) { apply(cache); st.err = false; } else { st.wx = null; st.off = z2[0] * 3600; st.abbr = z2[1]; }
    renderBadge(); tick();
    var fresh = cache && Date.now() - cache.at < TTL;
    if (fresh && !force) { st.fetchTimer = setTimeout(function () { load(true); }, TTL - (Date.now() - cache.at) + 500); return; }
    var code = p.code;
    var url = "https://api.open-meteo.com/v1/forecast?latitude=" + p.lat + "&longitude=" + p.lon + "&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,is_day&timezone=auto";
    var done = function () { st.fetchTimer = setTimeout(function () { load(true); }, TTL); };
    try {
      fetch(url).then(function (r) { if (!r.ok) throw new Error("http " + r.status); return r.json(); }).then(function (j) {
        if (!st.proj || st.proj.code !== code) return;
        var c = j.current; if (!c) throw new Error("kosong");
        var rec = { at: Date.now(), lat: p.lat, lon: p.lon, off: j.utc_offset_seconds != null ? j.utc_offset_seconds : z2[0] * 3600, abbr: j.timezone_abbreviation,
          w: { temp: c.temperature_2m, hum: c.relative_humidity_2m, rain: c.precipitation, code: c.weather_code, wind: c.wind_speed_10m, day: c.is_day !== 0, at: Date.now() } };
        try { localStorage.setItem(key(code), JSON.stringify(rec)); } catch (e) {}
        apply(rec); st.err = false; renderBadge(); tick(); done();
      }).catch(function () { if (st.proj && st.proj.code === code) { st.err = !st.wx; renderBadge(); } done(); });
    } catch (e) { st.err = !st.wx; renderBadge(); done(); }
  }
  function refresh() { st.proj = S.project(); load(false); }

  /* Versi portal (label di kaki menu samping). */
  var VERSION = "v1.0";
  function versionLabel() {
    var nav = document.querySelector(".sidenav");
    if (!nav || nav.querySelector(".sidenav__ver")) return;
    var d = document.createElement("div"); d.className = "sidenav__ver"; d.textContent = "do/ing architecture portal " + VERSION;
    nav.appendChild(d);
  }

  /* Tanpa proyek: halaman grup Proyek menampilkan keadaan kosong, bukan galat.
     #isi tidak ditulis ulang (modul tetap memegang elemennya): keadaan kosong disisipkan sebelum #isi, lalu #isi disembunyikan. */
  function emptyState() {
    var box = document.getElementById("empty-proyek"), main = document.getElementById("isi");
    if (S.projects.list().length && S.companyMode && S.companyMode()) { coModeState(main, box); return; }
    if (S.projects.list().length) {
      if (box) { box.remove(); if (main) main.hidden = false; location.reload(); }   // muat ulang agar modul mulai dengan proyek
      return;
    }
    var none = "Belum ada proyek";
    var els = document.querySelectorAll("[data-active-project]");
    for (var i = 0; i < els.length; i++) els[i].textContent = none;
    var sel = document.getElementById("project-select");
    if (sel) { sel.innerHTML = '<option value="">' + none + "</option>"; sel.disabled = true; }
    var lbl = document.querySelector(".projpick__t"); if (lbl) lbl.textContent = none;
    if (document.body.getAttribute("data-scope") !== "proyek") return;
    if (!main || box) return;
    var t = main.querySelector("h1") || document.querySelector("h1");
    box = document.createElement("div");
    box.id = "empty-proyek"; box.className = main.className;
    box.innerHTML = (t ? "<h1>" + esc(t.textContent) + "</h1>" : "") + '<div class="empty-proyek"><p>Belum ada proyek. Buat proyek di Daftar proyek.</p><p><a class="btn" href="' + esc(S.base() + "proyek/") + '">Buka Daftar proyek</a></p></div>';
    main.parentNode.insertBefore(box, main);
    main.hidden = true;
  }

  /* Mode perusahaan: halaman grup Proyek tidak dibuka sampai proyek dipilih. */
  function coModeState(main, box) {
    if (document.body.getAttribute("data-scope") !== "proyek" || !main || box) return;
    var t = main.querySelector("h1") || document.querySelector("h1"), sess = (S.session && S.session()) || {};
    var list = S.projects.list().filter(function (p) {
      return p.status !== "arsip" && (sess.tier === "CEO" || !sess.projects || !sess.projects.length || sess.projects.indexOf(p.code) >= 0);
    });
    box = document.createElement("div");
    box.id = "empty-proyek"; box.className = main.className;
    box.innerHTML = (t ? "<h1>" + esc(t.textContent) + "</h1>" : "") +
      '<div class="empty-proyek"><p><strong>Mode perusahaan aktif.</strong> Halaman ini milik proyek, jadi pilih proyek dulu. Menu Perusahaan tetap bisa dibuka kapan saja.</p>' +
      (list.length ? '<ul class="empty-proyek__list">' + list.map(function (p) {
        return '<li><button type="button" class="btn" data-pick-proj="' + esc(p.code) + '">' + esc(p.code) + " · " + esc(p.name || "") + "</button></li>";
      }).join("") + "</ul>" : '<p class="muted">Belum ada proyek aktif yang bisa Anda buka.</p>') +
      '<p><a class="btn" href="' + esc(S.base() + "dashboard/") + '">Ke Dashboard perusahaan</a></p></div>';
    box.addEventListener("click", function (e) {
      var b = e.target.closest && e.target.closest("[data-pick-proj]");
      if (!b) return;
      S.setCurrent(b.getAttribute("data-pick-proj"));
      location.reload();
    });
    main.parentNode.insertBefore(box, main);
    main.hidden = true;
  }

  function init() {
    versionLabel();
    if (S.ready) S.ready().then(emptyState, emptyState);
    S.on("projects", emptyState);
    if (!build()) return;
    S.on("project", refresh); S.on("projects", refresh);
    window.addEventListener("online", function () { load(true); });
    refresh();
    st.timer = setInterval(tick, 1000); tick();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
