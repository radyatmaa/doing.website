/* =========================================================
   do/ing architecture — Service Worker Mode Offline Lapangan
   Strategi: Network-First dengan fallback Cache untuk shell HTML & aset statis portal.
   KEAMANAN: Tidak pernah menyimpan /api/* (auth, CSRF, PII, data transaksi) ke Cache Storage.
   ========================================================= */
"use strict";

var CACHE_NAME = "da-portal-shell-v1";
var SHELL_EXT = /\.(?:html?|js|css|svg|png|jpe?g|webp|woff2?|webmanifest)$/i;

self.addEventListener("install", function (event) {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.map(function (k) {
          return k.indexOf("da-portal-shell-") === 0 && k !== CACHE_NAME ? caches.delete(k) : Promise.resolve();
        })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET") return;
  var url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;
  // Jangan pernah cache endpoint API (auth, CSRF, klien PII, unggahan, sinkronisasi)
  if (url.pathname.indexOf("/api/") >= 0 || url.pathname.slice(-4) === ".php") return;

  var isNav = req.mode === "navigate" || (req.headers.get("accept") || "").indexOf("text/html") >= 0;
  var isAsset = SHELL_EXT.test(url.pathname) || url.pathname.slice(-1) === "/";
  if (!isNav && !isAsset) return;

  event.respondWith(
    fetch(req).then(function (res) {
      if (res && res.status === 200 && res.type === "basic") {
        var copy = res.clone();
        caches.open(CACHE_NAME).then(function (cache) {
          cache.put(req, copy).catch(function () {});
        });
      }
      return res;
    }).catch(function () {
      return caches.match(req).then(function (hit) {
        if (hit) return hit;
        // Untuk aset ber-query ?v=..., cocokkan tanpa query bila versi lama yang ada di cache
        if (url.search) {
          return caches.match(req, { ignoreSearch: true }).then(function (hit2) {
            if (hit2) return hit2;
            return isNav ? caches.match(new URL("./konstruksi/lapangan/", self.registration.scope).href) : Response.error();
          });
        }
        return isNav ? caches.match(new URL("./dashboard/", self.registration.scope).href) : Response.error();
      });
    })
  );
});
