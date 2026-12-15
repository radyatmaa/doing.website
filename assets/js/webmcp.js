/* =========================================================
   do/ing architecture — WebMCP Tool Registration (In-Browser Agents)
   Registers structured tools via navigator.modelContext.registerTool()
   when supported by the browser/agent runtime.
   ========================================================= */
(function () {
  "use strict";

  function registerTools() {
    try {
      var mc = typeof navigator !== "undefined" ? navigator.modelContext : null;
      if (!mc || typeof mc.registerTool !== "function") return;
      if (window.__DA_WEBMCP_REGISTERED__) return;
      window.__DA_WEBMCP_REGISTERED__ = true;

      var ORIGIN = location.origin || "https://www.doing-architecture.com";
      var SERVICES = [
        {
          key: "db",
          name_id: "Jasa Design & Build",
          name_en: "Design & Build",
          url_id: ORIGIN + "/layanan/jasa-design-and-build/",
          url_en: ORIGIN + "/en/services/design-and-build/",
          summary: "Single-team architecture, open BOQ/RAB cost planning, PBG building permits, and construction through key handover."
        },
        {
          key: "arsitek",
          name_id: "Jasa Arsitek & Desain Rumah",
          name_en: "Architectural & House Design",
          url_id: ORIGIN + "/layanan/jasa-arsitek/",
          url_en: ORIGIN + "/en/services/architectural-design/",
          summary: "Build-ready architectural concept, working drawings, BOQ/RAB, and technical specifications."
        },
        {
          key: "bangun",
          name_id: "Kontraktor Bangun Rumah",
          name_en: "House Construction Contractor",
          url_id: ORIGIN + "/layanan/kontraktor-rumah/",
          url_en: ORIGIN + "/en/services/house-construction/",
          summary: "Residential and commercial construction with itemized open BOQ/RAB, S-curve scheduling, and weekly progress reports."
        },
        {
          key: "renovasi",
          name_id: "Jasa Renovasi Rumah",
          name_en: "House Renovation",
          url_id: ORIGIN + "/layanan/renovasi-rumah/",
          url_en: ORIGIN + "/en/services/house-renovation/",
          summary: "Light to total home renovations and floor additions backed by structural inspection."
        },
        {
          key: "interior",
          name_id: "Desain & Build Interior",
          name_en: "Interior Design & Build",
          url_id: ORIGIN + "/layanan/desain-interior/",
          url_en: ORIGIN + "/en/services/interior-design/",
          summary: "Residential, apartment, and commercial interior design with custom built-in joinery and installation."
        }
      ];

      mc.registerTool({
        name: "list_services",
        description: "List architecture, Design & Build, house construction, renovation, and interior services offered by do/ing architecture in Greater Jakarta (Jabodetabek).",
        inputSchema: {
          type: "object",
          properties: {
            lang: { type: "string", enum: ["id", "en"], description: "Preferred language (id or en)." }
          }
        },
        execute: function (args) {
          var lang = args && args.lang === "en" ? "en" : "id";
          return {
            studio: "do/ing architecture",
            lang: lang,
            services: SERVICES.map(function (s) {
              return {
                key: s.key,
                name: lang === "en" ? s.name_en : s.name_id,
                url: lang === "en" ? s.url_en : s.url_id,
                summary: s.summary
              };
            })
          };
        }
      });

      mc.registerTool({
        name: "list_projects",
        description: "List published architecture and construction portfolio projects by do/ing architecture, with optional scope or project type filters.",
        inputSchema: {
          type: "object",
          properties: {
            scope: { type: "string", enum: ["db", "desain", "build"], description: "Filter by service scope: db (Design & Build), desain, or build." },
            type: { type: "string", enum: ["rumah", "komersial", "interior", "renovasi"], description: "Filter by project type." }
          }
        },
        execute: function (args) {
          var scope = (args && args.scope) ? String(args.scope).toLowerCase() : "";
          var type = (args && args.type) ? String(args.type).toLowerCase() : "";
          var load = Array.isArray(window.DA_PORTFOLIO) && window.DA_PORTFOLIO.length
            ? Promise.resolve(window.DA_PORTFOLIO)
            : fetch("/portal/api/public-data.php?kind=portofolio&_=" + Date.now(), { cache: "no-store" })
                .then(function (r) { return r.ok ? r.json() : null; })
                .then(function (j) { return (j && Array.isArray(j.items)) ? j.items : []; })
                .catch(function () { return []; });
          return load.then(function (list) {
            var filtered = list.filter(function (it) {
              if (!it || it.status !== "tayang") return false;
              if (scope && String(it.scope || "").toLowerCase() !== scope) return false;
              if (type && String(it.type || "").toLowerCase() !== type) return false;
              return true;
            }).map(function (it) {
              var slug = String(it.slug || it.id || "");
              var tid = (it.t && it.t.id) || {};
              var ten = (it.t && it.t.en) || {};
              return {
                id: it.id || "",
                slug: slug,
                title_id: tid.title || "",
                title_en: ten.title || tid.title || "",
                scope: it.scope || "",
                type: it.type || "",
                location: it.location || "",
                year: it.year || "",
                url_id: ORIGIN + "/proyek/kabar/?slug=" + encodeURIComponent(slug),
                url_en: ORIGIN + "/en/projects/stories/?slug=" + encodeURIComponent(slug)
              };
            });
            return { count: filtered.length, projects: filtered };
          });
        }
      });

      mc.registerTool({
        name: "get_studio_info",
        description: "Get verified business details, address, working hours, service area, contact links, and legal/about pages for do/ing architecture.",
        inputSchema: {
          type: "object",
          properties: {}
        },
        execute: function () {
          return {
            name: "do/ing architecture",
            type: "Architecture & Design-Build Studio",
            location: "Kebayoran Baru, Jakarta Selatan, DKI Jakarta, Indonesia",
            areaServed: ["Jakarta", "Bogor", "Depok", "Tangerang", "Tangerang Selatan", "Bekasi"],
            hours: "Monday–Friday, 09:00–17:00 WIB",
            languages: ["id", "en"],
            email: "halo@doing-architecture.com",
            pages: {
              home: ORIGIN + "/",
              about: ORIGIN + "/studio/",
              about_en: ORIGIN + "/en/studio/",
              contact: ORIGIN + "/kontak/",
              contact_en: ORIGIN + "/en/contact/",
              terms: ORIGIN + "/ketentuan/",
              terms_en: ORIGIN + "/en/terms/",
              company_profile: ORIGIN + "/profil-perusahaan/",
              llms: ORIGIN + "/llms.txt",
              mcp_server_card: ORIGIN + "/.well-known/mcp/server-card.json"
            }
          };
        }
      });

      mc.registerTool({
        name: "submit_project_brief",
        description: "Submit a project consultation brief to do/ing architecture with client name, WhatsApp number, email, and project description.",
        inputSchema: {
          type: "object",
          required: ["nama", "whatsapp", "email", "pesan"],
          properties: {
            nama: { type: "string", description: "Client full name." },
            whatsapp: { type: "string", description: "Client WhatsApp phone number (e.g. +62812...)." },
            email: { type: "string", description: "Client email address." },
            pesan: { type: "string", description: "Project description, location, scope, and rough timeline or budget." },
            lang: { type: "string", enum: ["id", "en"], description: "Language of the inquiry." }
          }
        },
        execute: function (args) {
          var a = args || {};
          if (!a.nama || !a.whatsapp || !a.email || !a.pesan) {
            return { ok: false, error: "Fields nama, whatsapp, email, and pesan are all required." };
          }
          var fd = new FormData();
          fd.append("nama", String(a.nama).trim());
          fd.append("whatsapp", String(a.whatsapp).trim());
          fd.append("email", String(a.email).trim());
          fd.append("pesan", String(a.pesan).trim());
          fd.append("lang", a.lang === "en" ? "en" : "id");
          fd.append("sumber", "webmcp");
          fd.append("halaman", location.pathname || "/");
          fd.append("ts", String(Math.floor(Date.now() / 1000) - 5));
          return fetch("/form/brief.php", {
            method: "POST",
            body: fd,
            headers: { Accept: "application/json" }
          })
            .then(function (r) { return r.json().catch(function () { return { ok: r.ok }; }); })
            .catch(function (err) { return { ok: false, error: err && err.message ? err.message : "Network error" }; });
        }
      });
    } catch (e) {
      // Abaikan diam-diam pada peramban yang belum mendukung WebMCP
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", registerTools);
  } else {
    registerTools();
  }
})();
