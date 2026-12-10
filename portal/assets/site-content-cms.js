/* do/ing architecture — D10 › Konten Web (CMS Semua Halaman Publik)
 * Menghubungkan SELURUH 18 kelompok halaman publik (ID & EN + Global) ke satu editor terpusat.
 * API: portal/api/site-content.php (SQLite cms_settings: site_content → assets/data/site-content.js).
 * Unggah foto: portal/api/upload.php (scope=public, kind=site, preset=hero → WebP + JPEG kompres otomatis).
 */
(function () {
  "use strict";

  var root = document.getElementById("sc-root");
  if (!root) return;

  var $ = function (id) { return document.getElementById(id); };
  function base() { return document.body.getAttribute("data-base") || "../../"; }
  function siteRoot() { return base() + "../"; }
  function csrf() { return window.DAPortal && DAPortal.csrf ? DAPortal.csrf() : ""; }
  function isHead() {
    try { if (window.DAStore && DAStore.atLeast) return !!DAStore.atLeast("Head"); } catch (e) {}
    return false;
  }

  function showMsg(text, ok) {
    var el = $("sc-msg");
    if (!el) return;
    el.textContent = text || "";
    el.hidden = !text;
    el.className = "form-msg" + (text ? (ok ? " form-msg--ok" : " form-msg--err") : "");
  }

  /* ------------------------------------------------------------------
   * Definisi lengkap 18 kelompok halaman publik (SEMUA halaman terhubung!)
   * ------------------------------------------------------------------ */
  var PAGES = [
    {
      id: "global",
      group: "Pengaturan Global",
      title: "Global: Header, Footer & Kontak",
      desc: "Berlaku di seluruh halaman situs publik (alamat, email, telepon, WhatsApp, media sosial, tagline footer).",
      urlId: "",
      urlEn: "en/",
      globalOnly: true,
      fields: [
        { type: "section", label: "Kontak Utama & WhatsApp" },
        { key: "email", scope: "global", label: "Email studio", input: "email", def: "halo@doing-architecture.com" },
        { key: "phone", scope: "global", label: "Nomor telepon", input: "text", def: "+62 21 0000 0000" },
        { key: "wa_num", scope: "global", label: "Nomor WhatsApp Utama Studio (angka, diawali 62)", input: "text", def: "6281234567890" },
        { key: "wa_display", scope: "global", label: "Tampilan nomor WhatsApp", input: "text", def: "+62 812-3456-7890" },
        { key: "wa_msg_id", scope: "global", label: "Pesan default WhatsApp (ID)", input: "text", def: "Halo do/ing architecture, saya ingin berdiskusi soal proyek." },
        { key: "wa_msg_en", scope: "global", label: "Default WhatsApp message (EN)", input: "text", def: "Hello do/ing architecture, I'd like to discuss a project." },
        { type: "section", label: "Chat WhatsApp Pop-up Melayang (Floating Button)" },
        { key: "wa_float_num", scope: "global", label: "Nomor WhatsApp Pop-up Melayang (kosongkan jika sama dengan nomor utama)", input: "text", def: "" },
        { key: "wa_float_msg_id", scope: "global", label: "Pesan otomatis tombol WhatsApp melayang (ID)", input: "text", def: "Halo do/ing architecture, saya ingin mendiskusikan proyek." },
        { key: "wa_float_msg_en", scope: "global", label: "Floating WhatsApp button message (EN)", input: "text", def: "Hello do/ing architecture, I'd like to discuss a project." },
        { type: "section", label: "SEO & AI Discovery (Google, ChatGPT, Perplexity, Gemini)" },
        { key: "seo_site_title_id", scope: "global", label: "Meta Title Beranda (ID)", input: "text", def: "do/ing architecture — Jasa Arsitek & Kontraktor Design & Build Jakarta" },
        { key: "seo_site_title_en", scope: "global", label: "Home Meta Title (EN)", input: "text", def: "do/ing architecture — Architecture & Design-Build Studio Jakarta" },
        { key: "seo_site_desc_id", scope: "global", label: "Meta Description Beranda (ID, maks. 160 karakter)", input: "textarea", def: "Studio Design & Build di Jakarta. Jasa arsitek, desain interior, RAB terbuka, perizinan PBG, konstruksi, dan renovasi rumah dalam satu tim." },
        { key: "seo_site_desc_en", scope: "global", label: "Home Meta Description (EN, max 160 chars)", input: "textarea", def: "Design & Build architecture and construction studio in Jakarta. One team for design, interior, open RAB, permits and construction." },
        { key: "seo_keywords_id", scope: "global", label: "Kata Kunci SEO Global (ID, pisahkan koma)", input: "textarea", def: "jasa arsitek jakarta, design and build jakarta, kontraktor rumah jakarta, renovasi rumah, desain interior, do/ing architecture" },
        { key: "seo_keywords_en", scope: "global", label: "Global SEO Keywords (EN, comma separated)", input: "textarea", def: "jakarta architect, design and build indonesia, house contractor jakarta, interior design build, doing architecture" },
        { key: "seo_service_area", scope: "global", label: "Area Layanan (Schema.org & AI, pisahkan koma)", input: "text", def: "Jakarta, Bogor, Depok, Tangerang, Tangerang Selatan, Bekasi" },
        { key: "seo_ai_summary_id", scope: "global", label: "Ringkasan Studio untuk Mesin AI (llms.txt & JSON-LD, ID)", input: "textarea", def: "do/ing architecture adalah studio Design & Build di Jakarta Selatan. Satu tim menangani desain arsitektur, desain interior, RAB terbuka, perizinan PBG, dan konstruksi sampai serah terima kunci di Jabodetabek." },
        { key: "seo_ai_summary_en", scope: "global", label: "Studio AI Summary (llms.txt & JSON-LD, EN)", input: "textarea", def: "do/ing architecture is a Design & Build studio in South Jakarta handling architectural design, interiors, transparent RAB, PBG permits, and construction across Greater Jakarta." },
        { key: "seo_google_verify", scope: "global", label: "Kode Verifikasi Google Search Console (isi atribut content saja)", input: "text", def: "" },
        { key: "seo_bing_verify", scope: "global", label: "Kode Verifikasi Bing Webmaster (isi atribut content saja)", input: "text", def: "" },
        { type: "section", label: "Alamat, Jam Kerja & Tagline Footer" },
        { key: "address_id", scope: "global", label: "Alamat studio (ID)", input: "textarea", def: "Jl. Lorem Ipsum No. 00, Kebayoran Baru, Jakarta Selatan 12000" },
        { key: "address_en", scope: "global", label: "Studio address (EN)", input: "textarea", def: "Jl. Lorem Ipsum No. 00, Kebayoran Baru, South Jakarta 12000" },
        { key: "hours_id", scope: "global", label: "Jam kerja (ID)", input: "text", def: "Senin–Jumat, 09.00–17.00 WIB" },
        { key: "hours_en", scope: "global", label: "Office hours (EN)", input: "text", def: "Monday–Friday, 09.00–17.00 WIB" },
        { key: "tagline_id", scope: "global", label: "Tagline footer (ID)", input: "textarea", def: "Studio Design & Build di Jakarta. Satu tim dari sketsa pertama sampai serah terima kunci." },
        { key: "tagline_en", scope: "global", label: "Footer tagline (EN)", input: "textarea", def: "A Design & Build studio in Jakarta. One team from the first sketch to the handover of keys." },
        { key: "rights_id", scope: "global", label: "Teks hak cipta footer (ID)", input: "text", def: "Hak cipta dilindungi." },
        { key: "rights_en", scope: "global", label: "Footer rights text (EN)", input: "text", def: "All rights reserved." },
        { type: "section", label: "Tautan Media Sosial" },
        { key: "social_instagram", scope: "global", label: "URL Instagram", input: "url", def: "https://instagram.com/..." },
        { key: "social_linkedin", scope: "global", label: "URL LinkedIn", input: "url", def: "https://linkedin.com/company/..." },
        { key: "social_maps", scope: "global", label: "URL Google Maps", input: "url", def: "https://maps.google.com/..." }
      ]
    },
    {
      id: "home",
      group: "Halaman Utama",
      title: "Beranda (Home)",
      desc: "Halaman utama / dan /en/. Termasuk foto hero, headline, ringkasan angka, 5 langkah proses, prinsip studio, dan CTA.",
      urlId: "",
      urlEn: "en/",
      fields: [
        { type: "section", label: "Hero & Foto Utama" },
        { key: "home.hero", type: "image", label: "Foto Hero Beranda (16:9)", hint: "Otomatis dikompres ke WebP + JPEG (maks. 1600 px) saat diunggah." },
        { key: "home.stamp_left", label: "Stamp kiri atas", defId: "6°14′S 106°48′E · JAKARTA", defEn: "6°14′S 106°48′E · JAKARTA" },
        { key: "home.stamp_right", label: "Stamp kanan atas", defId: "DESIGN & BUILD STUDIO · SHEET 01", defEn: "DESIGN & BUILD STUDIO · SHEET 01" },
        { key: "home.eyebrow", label: "Eyebrow hero", defId: "do/ing architecture — Jakarta", defEn: "do/ing architecture — Jakarta" },
        { key: "home.hero_l1", label: "Judul Hero (baris 1)", defId: "Desain dan bangun,", defEn: "Design and build," },
        { key: "home.hero_l2", label: "Judul Hero (baris 2)", defId: "satu tim.", defEn: "one team." },
        { key: "home.hero_sub", label: "Subjudul Hero", input: "textarea",
          defId: "Kami merancang dan membangun rumah, ruang usaha, dan interior di Jabodetabek — satu tim, satu kontrak, dari sketsa pertama sampai serah terima kunci.",
          defEn: "We design and build homes, commercial spaces and interiors across Greater Jakarta — one team, one contract, from the first sketch to the handover of keys." },
        { type: "section", label: "Strip Angka Studio (4 Kartu)" },
        { key: "home.ledger", type: "ledger", label: "4 Kartu Ringkasan Studio", count: 4 },
        { type: "section", label: "Portofolio & Proses" },
        { type: "callout", text: "Daftar proyek pilihan di Beranda dikelola otomatis dari Editor Portofolio.", href: "../portofolio/", cta: "Buka Editor Portofolio →" },
        { key: "home.projects_title", label: "Judul seksi Portofolio", defId: "Proyek pilihan", defEn: "Selected projects" },
        { key: "home.projects_lead", label: "Pengantar seksi Portofolio", input: "textarea",
          defId: "Rumah, ruang usaha, interior, dan renovasi yang kami rancang, bangun, atau keduanya.",
          defEn: "Homes, commercial spaces, interiors and renovations that we designed, built, or both." },
        { key: "home.steps_title", label: "Judul seksi 5 Langkah", defId: "Satu pintu, lima langkah", defEn: "One door, five steps" },
        { key: "home.steps", type: "steps", label: "5 Langkah Interaktif Design & Build", count: 5 },
        { type: "section", label: "Pemilih Lingkup, Pernyataan & CTA" },
        { key: "home.scope_title", label: "Judul Pemilih Lingkup", defId: "Belum yakin butuh layanan apa? Jawab tiga pertanyaan.", defEn: "Not sure which service you need? Answer three questions." },
        { key: "home.statement", label: "Pernyataan Studio (pakai *teks* untuk cetak miring)", input: "textarea",
          defId: "Gambar yang baik baru selesai ketika *bangunannya berdiri*.",
          defEn: "A good drawing is only finished when *the building stands*." },
        { key: "home.cta_title", label: "Judul CTA Form Brief", defId: "Diskusikan proyek Anda", defEn: "Let’s talk about your project" },
        { key: "home.cta_lead", label: "Pengantar CTA Form Brief", input: "textarea",
          defId: "Ceritakan rencana Anda lewat WhatsApp atau form singkat ini. Kami membalas di hari kerja yang sama.",
          defEn: "Tell us your plans on WhatsApp or with this short form. We reply on the same working day." }
      ]
    },
    {
      id: "projects",
      group: "Halaman Utama",
      title: "Proyek (Daftar Portofolio)",
      desc: "Halaman /proyek/ dan /en/projects/.",
      urlId: "proyek/",
      urlEn: "en/projects/",
      fields: [
        { type: "callout", text: "Item proyek, foto, urutan drag & drop, dan arsip dikelola di Editor Portofolio.", href: "../portofolio/", cta: "Buka Editor Portofolio →" },
        { key: "projects.h1", label: "Judul halaman (H1)", defId: "Proyek", defEn: "Projects" },
        { key: "projects.lead", label: "Pengantar halaman", input: "textarea",
          defId: "Pilih tipe dan lingkup untuk melihat proyek yang kami desain, bangun, atau kerjakan dari awal sampai akhir.",
          defEn: "Filter by type and scope to see projects we designed, built, or delivered from start to finish." },
        { key: "projects.ledger", type: "ledger", label: "4 Kartu Ringkasan Portofolio", count: 4 },
        { type: "section", label: "CTA Penutup" },
        { key: "projects.cta_title", label: "Judul CTA", defId: "Punya rencana membangun atau renovasi?", defEn: "Planning a new build or renovation?" },
        { key: "projects.cta_desc", label: "Pengantar CTA", input: "textarea",
          defId: "Ceritakan rencana Anda lewat WhatsApp atau form singkat ini. Kami membalas di hari kerja yang sama.",
          defEn: "Tell us your plans on WhatsApp or with this short form. We reply on the same working day." }
      ]
    },
    {
      id: "stories",
      group: "Halaman Utama",
      title: "Cerita Proyek (Detail Portofolio)",
      desc: "Halaman /proyek/kabar/ dan /en/projects/stories/ (serta halaman statis /proyek/<slug>/).",
      urlId: "proyek/kabar/",
      urlEn: "en/projects/stories/",
      fields: [
        { type: "callout", text: "Isi cerita dan galeri tiap proyek disunting langsung melalui Editor Portofolio.", href: "../portofolio/", cta: "Buka Editor Portofolio →" },
        { key: "stories.eyebrow", label: "Eyebrow halaman", defId: "Portofolio", defEn: "Portfolio" },
        { key: "stories.h1", label: "Judul halaman (H1)", defId: "Cerita proyek", defEn: "Project stories" },
        { key: "stories.lead", label: "Pengantar halaman", input: "textarea",
          defId: "Cerita lengkap di balik proyek yang kami desain dan bangun.",
          defEn: "Full stories behind the projects we designed and built." },
        { key: "stories.empty", label: "Teks bila belum ada cerita", defId: "Belum ada cerita proyek yang ditayangkan.", defEn: "No project stories published yet." }
      ]
    },
    {
      id: "services",
      group: "Halaman Layanan",
      title: "Layanan (Daftar Utama)",
      desc: "Halaman /layanan/ dan /en/services/. Kartu layanan di halaman ini otomatis mengikuti judul & pengantar masing-masing halaman detail layanan.",
      urlId: "layanan/",
      urlEn: "en/services/",
      fields: [
        { key: "services.h1", label: "Judul halaman (H1)", defId: "Layanan arsitek, kontraktor, dan interior di Jakarta", defEn: "Architecture, construction and interior services in Jakarta" },
        { key: "services.lead", label: "Pengantar halaman", input: "textarea",
          defId: "Pilih desain saja, bangun saja, atau keduanya dalam satu tim. Semua layanan tersedia di Jakarta, Bogor, Depok, Tangerang, dan Bekasi.",
          defEn: "Choose design only, build only, or both with one team. All services are available in Jakarta, Bogor, Depok, Tangerang and Bekasi." },
        { key: "services.ledger", type: "ledger", label: "4 Kartu Ringkasan Layanan", count: 4 },
        { type: "section", label: "CTA Penutup" },
        { key: "services.cta_title", label: "Judul CTA", defId: "Belum yakin layanan mana yang tepat?", defEn: "Not sure which service fits your plan?" },
        { key: "services.cta_desc", label: "Pengantar CTA", input: "textarea",
          defId: "Ceritakan rencana Anda lewat WhatsApp atau form singkat ini. Kami membalas di hari kerja yang sama.",
          defEn: "Tell us your plans on WhatsApp or with this short form. We reply on the same working day." }
      ]
    },
    makeServicePage("db", "Layanan: Design & Build", "layanan/jasa-design-and-build/", "en/services/design-and-build/",
      "Jasa Design & Build rumah di Jakarta", "Design & Build services in Jakarta",
      "Satu tim untuk desain, RAB, perizinan, dan konstruksi. Anda cukup memegang satu kontrak dan satu penanggung jawab, dari konsultasi pertama sampai serah terima kunci.",
      "One team for design, cost planning, permits and construction. You hold one contract with one point of responsibility, from the first consultation to the handover of keys.",
      "Pemilik lahan yang ingin membangun rumah baru atau ruang usaha tanpa harus mengoordinasikan arsitek dan kontraktor secara terpisah.",
      "Landowners who want to build a new house or commercial space without coordinating a separate architect and builder."),
    makeServicePage("arsitek", "Layanan: Jasa Arsitek", "layanan/jasa-arsitek/", "en/services/architectural-design/",
      "Jasa arsitek & desain rumah di Jakarta", "Architectural and house design services in Jakarta",
      "Desain rumah dan bangunan yang siap dibangun: dari konsep, gambar kerja, sampai RAB dan spesifikasi teknis. Disusun bersama tim lapangan agar tidak meleset saat konstruksi.",
      "Building designs that are ready to build: from concept and working drawings to cost plan and technical specification. Developed with our site team so nothing is lost in construction.",
      "Anda yang sudah punya kontraktor sendiri, atau ingin memegang desain lengkap sebelum memutuskan pembangunan.",
      "Clients who already have a builder, or who want a complete design before deciding how to build."),
    makeServicePage("kontraktor", "Layanan: Kontraktor Rumah", "layanan/kontraktor-rumah/", "en/services/house-construction/",
      "Kontraktor bangun rumah di Jakarta", "House construction contractor in Jakarta",
      "Pembangunan rumah dan ruang usaha oleh tim kami sendiri, dengan RAB terbuka per item pekerjaan, jadwal Kurva S, dan laporan progres mingguan.",
      "Houses and commercial spaces built by our own team, with an open cost plan per work item, an S-curve schedule and weekly progress reports.",
      "Anda yang sudah memiliki gambar kerja dari arsitek lain dan membutuhkan kontraktor yang rapi administrasinya.",
      "Clients who already have working drawings from another architect and need a builder with tidy administration."),
    makeServicePage("renovasi", "Layanan: Renovasi Rumah", "layanan/renovasi-rumah/", "en/services/house-renovation/",
      "Jasa renovasi rumah di Jakarta", "House renovation services in Jakarta",
      "Renovasi ringan sampai total, termasuk tambah lantai. Kami cek kondisi bangunan dulu, lalu mendesain dan membangunnya dalam satu tim.",
      "From light renovations to complete rebuilds, including adding a storey. We check the existing building first, then design and build it as one team.",
      "Rumah lama yang perlu tambah ruang, perbaikan atap dan kebocoran, atau perubahan tata ruang.",
      "Older houses that need more space, roof and leak repairs, or a new layout."),
    makeServicePage("interior", "Layanan: Desain Interior", "layanan/desain-interior/", "en/services/interior-design/",
      "Jasa desain & build interior di Jakarta", "Interior design and build services in Jakarta",
      "Desain interior rumah, apartemen, dan ruang usaha, lengkap dengan pembuatan furnitur built-in dan pemasangan oleh tim kami.",
      "Interior design for homes, apartments and commercial spaces, complete with built-in furniture made and installed by our team.",
      "Apartemen baru, rumah yang ingin diperbarui, kafe, kantor kecil, dan toko.",
      "New apartments, homes that need refreshing, cafés, small offices and shops."),
    {
      id: "process",
      group: "Halaman Utama",
      title: "Proses (Cara Kerja & FAQ)",
      desc: "Halaman /proses/ dan /en/process/. Termasuk skema Opsi A/B, peta 7 tahapan, dan daftar FAQ.",
      urlId: "proses/",
      urlEn: "en/process/",
      fields: [
        { key: "process.h1", label: "Judul halaman (H1)", defId: "Design & Build satu pintu", defEn: "Design & Build under one roof" },
        { key: "process.lead", label: "Pengantar singkat", input: "textarea",
          defId: "Satu tim, satu kontrak, satu penanggung jawab — dari gambar pertama sampai kunci diserahkan.",
          defEn: "One team, one contract, one point of responsibility — from the first drawing to the handover of keys." },
        { key: "process.intro", label: "Paragraf penjelasan", input: "textarea",
          defId: "Dengan Design & Build, Anda cukup berurusan dengan satu tim untuk desain, biaya, perizinan, dan pembangunan...",
          defEn: "With Design & Build you deal with a single team for design, cost, permits and construction..." },
        { key: "process.ledger", type: "ledger", label: "4 Kartu Ringkasan Proses", count: 4 },
        { type: "section", label: "Skema Kerja (Opsi A & B)" },
        { key: "process.options_title", label: "Judul seksi Skema Kerja", defId: "Dua cara bekerja dengan kami", defEn: "Two ways to work with us" },
        { key: "process.opt_a_title", label: "Judul Opsi A", defId: "Desain saja", defEn: "Design only" },
        { key: "process.opt_a", label: "Deskripsi Opsi A", input: "textarea",
          defId: "Untuk Anda yang sudah punya kontraktor, atau ingin memegang desain lengkap lebih dulu. 5 titik termin.",
          defEn: "For clients who already have a builder, or who want a complete design first. 5 payment points." },
        { key: "process.opt_b_title", label: "Judul Opsi B", defId: "Design & Build", defEn: "Design & Build" },
        { key: "process.opt_b", label: "Deskripsi Opsi B", input: "textarea",
          defId: "Desain dan pembangunan oleh tim yang sama. 2 termin desain + 6 termin konstruksi sesuai progres.",
          defEn: "Design and construction by the same team. 2 design payments + 6 construction payments based on progress." },
        { type: "section", label: "Peta Tahapan & FAQ" },
        { key: "process.roadmap_title", label: "Judul Peta Tahapan", defId: "Peta tahapan", defEn: "Step by step" },
        { key: "process.roadmap", type: "roadmap", label: "7 Tahapan Roadmap", count: 7 },
        { key: "process.faq_title", label: "Judul FAQ", defId: "Pertanyaan yang sering diajukan", defEn: "Frequently asked questions" },
        { key: "process.faq", type: "faq", label: "Daftar FAQ Proses" },
        { type: "section", label: "CTA Penutup" },
        { key: "process.cta_title", label: "Judul CTA", defId: "Siap memulai tahap pertama?", defEn: "Ready to begin stage one?" },
        { key: "process.cta_desc", label: "Pengantar CTA", input: "textarea",
          defId: "Ceritakan rencana Anda lewat WhatsApp atau form singkat ini. Kami membalas di hari kerja yang sama.",
          defEn: "Tell us your plans on WhatsApp or with this short form. We reply on the same working day." }
      ]
    },
    {
      id: "studio",
      group: "Halaman Utama",
      title: "Studio (Tentang & Tim)",
      desc: "Halaman /studio/ dan /en/studio/. Termasuk arti nama Do/ing, pendekatan kerja, nilai studio, dan pengantar tim & company profile.",
      urlId: "studio/",
      urlEn: "en/studio/",
      fields: [
        { key: "studio.h1", label: "Judul halaman (H1)", defId: "Kami berpraktik, meneliti, dan membangun.", defEn: "We practise, research and build." },
        { key: "studio.lead", label: "Pengantar Studio", input: "textarea",
          defId: "do/ing architecture adalah studio Design & Build kecil di Jakarta. Kami mengerjakan desain dan pembangunannya sendiri, supaya yang digambar benar-benar bisa — dan benar-benar — dibangun.",
          defEn: "do/ing architecture is a small Design & Build studio in Jakarta. We design and build our projects ourselves, so that what we draw can be — and actually is — built." },
        { key: "studio.ledger", type: "ledger", label: "4 Kartu Ringkasan Studio", count: 4 },
        { type: "section", label: "Arti Nama Do/ing (3 Pilar)" },
        { key: "studio.parts_title", label: "Judul seksi Arti Nama", defId: "Arti nama Do/ing", defEn: "What Do/ing means" },
        { key: "studio.part1_t", label: "Pilar 01 — Judul", defId: "Do — berpraktik", defEn: "Do — practising" },
        { key: "studio.part1_d", label: "Pilar 01 — Deskripsi", input: "textarea", defId: "Arsitektur adalah pekerjaan tangan...", defEn: "Architecture is hands-on work..." },
        { key: "studio.part2_t", label: "Pilar 02 — Judul", defId: "Do — meneliti", defEn: "Do — researching" },
        { key: "studio.part2_d", label: "Pilar 02 — Deskripsi", input: "textarea", defId: "Setiap proyek dimulai dari membaca: lahan, iklim...", defEn: "Every project starts with reading: the site, the climate..." },
        { key: "studio.part3_t", label: "Pilar 03 — Judul", defId: "ing — membangun", defEn: "ing — building" },
        { key: "studio.part3_d", label: "Pilar 03 — Deskripsi", input: "textarea", defId: "Akhiran -ing berarti pekerjaan yang terus berjalan...", defEn: "The -ing stands for work in progress..." },
        { type: "section", label: "Pendekatan Kerja" },
        { key: "studio.approach_title", label: "Judul Pendekatan Kerja", defId: "Pendekatan kerja", defEn: "How we work" },
        { key: "studio.approach1", label: "Paragraf 1", input: "textarea", defId: "Tim desain dan tim lapangan kami bekerja di bawah satu atap...", defEn: "Our design team and site team work under one roof..." },
        { key: "studio.approach2", label: "Paragraf 2", input: "textarea", defId: "Selama konstruksi, klien menerima laporan progres mingguan...", defEn: "During construction, clients receive weekly progress reports..." },
        { type: "section", label: "Tim Kami & Nilai Studio" },
        { type: "callout", text: "Foto 1:1 anggota tim, jabatan, dan pop-up Quick Resume dikelola di Editor Tim Studio.", href: "../tim/", cta: "Buka Editor Tim Studio →" },
        { key: "studio.team_title", label: "Judul seksi Tim", defId: "Tim kami", defEn: "Our team" },
        { key: "studio.team_note", label: "Catatan seksi Tim", defId: "Klik foto atau profil anggota tim untuk membaca ringkasan pengalaman.", defEn: "Click any team member to view their quick resume." },
        { key: "studio.values_title", label: "Judul seksi Nilai Studio", defId: "Nilai studio", defEn: "Studio values" },
        { key: "studio.val1_t", label: "Nilai 01 — Judul", defId: "Jujur soal biaya", defEn: "Honest about cost" },
        { key: "studio.val1_d", label: "Nilai 01 — Deskripsi", input: "textarea", defId: "RAB terbuka per item pekerjaan. Perubahan dihitung dan disetujui sebelum dikerjakan.", defEn: "An open cost plan per work item. Changes are costed and approved before they are built." },
        { key: "studio.val2_t", label: "Nilai 02 — Judul", defId: "Detail sampai lapangan", defEn: "Detail down to the site" },
        { key: "studio.val2_d", label: "Nilai 02 — Deskripsi", input: "textarea", defId: "Detail yang kami gambar adalah detail yang kami pasang sendiri.", defEn: "The details we draw are the details we install ourselves." },
        { key: "studio.val3_t", label: "Nilai 03 — Judul", defId: "Bertanggung jawab penuh", defEn: "Fully accountable" },
        { key: "studio.val3_d", label: "Nilai 03 — Deskripsi", input: "textarea", defId: "Satu penanggung jawab dari desain sampai masa pemeliharaan selesai.", defEn: "One point of responsibility from design until the end of the maintenance period." },
        { type: "section", label: "Seksi Company Profile di Studio" },
        { key: "studio.cp_title", label: "Judul Company Profile", defId: "Company profile", defEn: "Company profile" },
        { key: "studio.cp_lead", label: "Pengantar Company Profile", input: "textarea",
          defId: "Ringkasan studio, layanan, dan cara kerja kami. Balik halamannya di sini, atau buka laman profil perusahaan untuk mengunduh PDF.",
          defEn: "A summary of our studio, services and way of working. Turn the pages here, or open the company profile page to download the PDF." }
      ]
    },
    {
      id: "profile",
      group: "Halaman Pendukung",
      title: "Profil Perusahaan (Flipbook A5)",
      desc: "Halaman /profil-perusahaan/ dan /en/company-profile/.",
      urlId: "profil-perusahaan/",
      urlEn: "en/company-profile/",
      fields: [
        { type: "callout", text: "Unggah atau ganti PDF Company Profile (yang otomatis di-render jadi halaman flipbook A5) melalui Ringkasan & Situs.", href: "../#sf-root", cta: "Kelola PDF Company Profile →" },
        { key: "profile.eyebrow", label: "Eyebrow", defId: "Company profile · A5", defEn: "Company profile · A5" },
        { key: "profile.h1", label: "Judul halaman (H1)", defId: "Profil perusahaan", defEn: "Company profile" },
        { key: "profile.lead", label: "Pengantar", input: "textarea",
          defId: "Studio Design & Build di Jakarta. Satu tim dari sketsa pertama sampai serah terima kunci.",
          defEn: "A Design & Build studio in Jakarta. One team from the first sketch to the handover of keys." },
        { key: "profile.hint", label: "Petunjuk flipbook", defId: "Klik atau geser halaman untuk membalik. Di keyboard: tombol panah kiri/kanan.", defEn: "Click or drag a page to turn it. On a keyboard: left/right arrow keys." },
        { key: "profile.summary_title", label: "Judul Ringkasan Profil", defId: "Ringkasan profil", defEn: "Profile summary" }
      ]
    },
    {
      id: "journal",
      group: "Halaman Utama",
      title: "Jurnal & Baca Jurnal",
      desc: "Halaman /jurnal/, /en/journal/, /jurnal/baca/, dan /en/journal/read/.",
      urlId: "jurnal/",
      urlEn: "en/journal/",
      fields: [
        { type: "callout", text: "Penulisan, unggah foto, dan penerbitan artikel jurnal dilakukan melalui Editor Jurnal.", href: "../artikel/", cta: "Buka Editor Jurnal →" },
        { key: "journal.h1", label: "Judul halaman (H1)", defId: "Catatan dari studio dan lapangan", defEn: "Notes from the studio and the site" },
        { key: "journal.lead", label: "Pengantar halaman", input: "textarea",
          defId: "Panduan membangun, catatan lapangan, dan riset kecil dari proyek-proyek kami.",
          defEn: "Building guides, site notes and small research from our projects." },
        { type: "section", label: "CTA Penutup" },
        { key: "journal.cta_title", label: "Judul CTA", defId: "Ada pertanyaan soal desain atau bangun rumah?", defEn: "Questions about designing or building a home?" },
        { key: "journal.cta_desc", label: "Pengantar CTA", input: "textarea",
          defId: "Ceritakan rencana Anda lewat WhatsApp atau form singkat ini. Kami membalas di hari kerja yang sama.",
          defEn: "Tell us your plans on WhatsApp or with this short form. We reply on the same working day." }
      ]
    },
    {
      id: "contact",
      group: "Halaman Utama",
      title: "Kontak & Form Brief",
      desc: "Halaman /kontak/ dan /en/contact/. Email, telepon, WA, alamat, dan jam kerja juga mengikuti Pengaturan Global.",
      urlId: "kontak/",
      urlEn: "en/contact/",
      fields: [
        { key: "contact.h1", label: "Judul halaman (H1)", defId: "Ceritakan rencana Anda", defEn: "Tell us your plans" },
        { key: "contact.lead", label: "Pengantar halaman", input: "textarea",
          defId: "Cara tercepat: chat WhatsApp. Atau isi form brief di bawah — semakin lengkap, semakin tepat jawaban kami.",
          defEn: "The fastest way is WhatsApp. Or fill in the brief form below — the more detail, the more accurate our reply." },
        { key: "contact.info_title", label: "Judul Info Studio", defId: "Info studio", defEn: "Studio details" },
        { key: "contact.area", label: "Area layanan", defId: "Jakarta, Bogor, Depok, Tangerang, Bekasi", defEn: "Jakarta, Bogor, Depok, Tangerang, Bekasi" },
        { key: "contact.map", type: "image", label: "Foto Studio / Peta Lokasi (16:9)", hint: "Mengganti gambar placeholder peta di halaman Kontak (otomatis dikompres)." },
        { type: "section", label: "Form Brief Proyek" },
        { key: "contact.brief_title", label: "Judul Form Brief", defId: "Form brief proyek", defEn: "Project brief form" },
        { key: "contact.brief", label: "Pengantar Form Brief", input: "textarea",
          defId: "Isian ini membantu kami menyiapkan perkiraan awal sebelum konsultasi. Data Anda hanya dipakai untuk menghubungi Anda soal proyek ini.",
          defEn: "This helps us prepare an initial estimate before the consultation. Your details are only used to contact you about this project." }
      ]
    },
    {
      id: "thanks",
      group: "Halaman Pendukung",
      title: "Terima Kasih (Pasca Form Brief)",
      desc: "Halaman /terima-kasih/ dan /en/thank-you/ yang tampil setelah pengunjung mengirim form brief.",
      urlId: "terima-kasih/",
      urlEn: "en/thank-you/",
      fields: [
        { key: "thanks.eyebrow", label: "Eyebrow", defId: "Brief terkirim", defEn: "Brief sent" },
        { key: "thanks.h1", label: "Judul halaman (H1)", defId: "Terima kasih.", defEn: "Thank you." },
        { key: "thanks.lead", label: "Pesan konfirmasi", input: "textarea",
          defId: "Brief Anda sudah kami terima. Kami akan menghubungi Anda lewat WhatsApp di hari kerja.",
          defEn: "We have received your brief and will contact you on WhatsApp within working hours." }
      ]
    },
    {
      id: "client",
      group: "Halaman Pendukung",
      title: "Portal Klien Publik (/klien/)",
      desc: "Halaman pemantauan progres proyek untuk klien di /klien/.",
      urlId: "klien/",
      urlEn: "",
      fields: [
        { key: "client.eyebrow", label: "Eyebrow", defId: "Portal klien", defEn: "Client portal" },
        { key: "client.loading", label: "Teks awal / pemuatan", defId: "Memuat data proyek…", defEn: "Loading project data…" }
      ]
    },
    {
      id: "notfound",
      group: "Halaman Pendukung",
      title: "Halaman 404 (Tidak Ditemukan)",
      desc: "Halaman /404.html yang tampil saat pengunjung membuka alamat yang tidak tersedia.",
      urlId: "404.html",
      urlEn: "",
      fields: [
        { key: "notfound.eyebrow", label: "Eyebrow", defId: "ERROR · 404", defEn: "ERROR · 404" },
        { key: "notfound.h1", label: "Judul (H1)", defId: "Halaman tidak ditemukan.", defEn: "Page not found." },
        { key: "notfound.lead", label: "Pesan bantuan", input: "textarea",
          defId: "Mungkin alamatnya berubah atau salah ketik. Page not found.",
          defEn: "The address may have changed or been mistyped." }
      ]
    }
  ];

  function makeServicePage(key, title, urlId, urlEn, h1Id, h1En, leadId, leadEn, fitId, fitEn) {
    return {
      id: "svc_" + key,
      group: "Halaman Layanan",
      title: title,
      desc: "Halaman detail /" + urlId + " dan /" + urlEn + ". Judul & pengantar juga otomatis memperbarui kartu di /layanan/.",
      urlId: urlId,
      urlEn: urlEn,
      fields: [
        { key: "svc." + key + ".h1", label: "Judul layanan (H1)", defId: h1Id, defEn: h1En },
        { key: "svc." + key + ".lead", label: "Pengantar layanan", input: "textarea", defId: leadId, defEn: leadEn },
        { key: "svc." + key + ".inc", type: "list", label: "Yang termasuk (1 baris = 1 poin)", hint: "Kosongkan untuk memakai daftar bawaan." },
        { key: "svc." + key + ".fit", label: "Cocok untuk", input: "textarea", defId: fitId, defEn: fitEn },
        { key: "svc." + key + ".faq", type: "faq", label: "FAQ Layanan" }
      ]
    };
  }

  /* ------------------------------------------------------------------
   * State & Data helpers
   * ------------------------------------------------------------------ */
  var state = {
    lang: "id",
    pageId: "home",
    search: "",
    data: { global: {}, id: {}, en: {}, images: {} },
    dirty: false,
    saving: false,
    version: 0,
    updatedBy: "",
    updatedAt: ""
  };

  function ensureBuckets() {
    if (!state.data || typeof state.data !== "object") state.data = {};
    if (!state.data.global || typeof state.data.global !== "object") state.data.global = {};
    if (!state.data.id || typeof state.data.id !== "object") state.data.id = {};
    if (!state.data.en || typeof state.data.en !== "object") state.data.en = {};
    if (!state.data.images || typeof state.data.images !== "object") state.data.images = {};
  }

  function bucketOf(field) {
    ensureBuckets();
    if (field.type === "image") return state.data.images;
    if (field.scope === "global") return state.data.global;
    return state.data[state.lang];
  }

  function countCustomForPage(pg) {
    ensureBuckets();
    var n = 0;
    pg.fields.forEach(function (f) {
      if (!f.key) return;
      if (f.type === "image") {
        if (state.data.images[f.key] && state.data.images[f.key].url) n++;
      } else if (f.scope === "global") {
        if (state.data.global[f.key]) n++;
      } else {
        if (hasValue(state.data.id[f.key]) || hasValue(state.data.en[f.key])) n++;
      }
    });
    return n;
  }

  function hasValue(v) {
    if (typeof v === "string") return v.trim().length > 0;
    if (Array.isArray(v)) return v.length > 0;
    return false;
  }

  function updateMeta() {
    var m = $("sc-meta");
    if (!m) return;
    var parts = [];
    if (state.version) parts.push("Versi " + state.version);
    if (state.updatedAt) {
      try {
        var d = new Date(state.updatedAt);
        if (!isNaN(d)) parts.push("Terakhir disimpan: " + d.toLocaleString("id-ID"));
      } catch (e) {}
    }
    if (state.updatedBy) parts.push("Oleh: " + state.updatedBy);
    if (state.dirty) parts.push("• Ada perubahan belum disimpan");
    m.textContent = parts.length ? parts.join(" · ") : "Memakai konten bawaan situs (belum ada perubahan disimpan).";
  }

  /* ------------------------------------------------------------------
   * Render Navigasi 18 Halaman Publik
   * ------------------------------------------------------------------ */
  function renderNav() {
    var list = $("sc-nav-list");
    if (!list) return;
    list.textContent = "";
    var q = state.search.trim().toLowerCase();
    var lastGroup = "";
    PAGES.forEach(function (pg) {
      if (q && pg.title.toLowerCase().indexOf(q) < 0 && pg.desc.toLowerCase().indexOf(q) < 0 && pg.group.toLowerCase().indexOf(q) < 0) {
        return;
      }
      if (pg.group !== lastGroup) {
        lastGroup = pg.group;
        var g = document.createElement("div");
        g.className = "sc-nav__group";
        g.textContent = pg.group;
        list.appendChild(g);
      }
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "sc-nav__btn";
      if (pg.id === state.pageId) btn.setAttribute("aria-current", "true");
      var span = document.createElement("span");
      span.textContent = pg.title;
      btn.appendChild(span);
      var cnt = countCustomForPage(pg);
      if (cnt > 0) {
        var b = document.createElement("span");
        b.className = "sc-nav__badge";
        b.textContent = String(cnt);
        b.title = cnt + " kolom diubah";
        btn.appendChild(b);
      }
      btn.addEventListener("click", function () {
        state.pageId = pg.id;
        renderNav();
        renderEditor();
      });
      list.appendChild(btn);
    });
  }

  /* ------------------------------------------------------------------
   * Render Editor untuk Halaman Aktif
   * ------------------------------------------------------------------ */
  function currentPage() {
    for (var i = 0; i < PAGES.length; i++) {
      if (PAGES[i].id === state.pageId) return PAGES[i];
    }
    return PAGES[0];
  }

  var DRAFT_KEY = "da_site_content_draft";
  function saveDraftLocal() {
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ data: state.data, savedAt: Date.now() })); } catch (e) {}
  }
  function clearDraftLocal() {
    try { localStorage.removeItem(DRAFT_KEY); } catch (e) {}
  }
  function loadDraftLocal() {
    try {
      var raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      return parsed && parsed.data && typeof parsed.data === "object" ? parsed : null;
    } catch (e) { return null; }
  }
  function markDirty() {
    state.dirty = true;
    saveDraftLocal();
    updateMeta();
    renderNav();
  }

  function renderEditor() {
    var pg = currentPage();
    $("sc-page-group").textContent = pg.group + (pg.globalOnly ? " · Semua Bahasa" : (" · Bahasa: " + state.lang.toUpperCase()));
    $("sc-page-title").textContent = pg.title;
    $("sc-page-desc").textContent = pg.desc;

    // Tombol pratinjau langsung ke halaman publik ID & EN
    var links = $("sc-page-links");
    links.textContent = "";
    if (pg.urlId !== undefined) {
      var aId = document.createElement("a");
      aId.className = "btn btn--sm";
      aId.href = siteRoot() + pg.urlId;
      aId.target = "_blank";
      aId.rel = "noopener";
      aId.textContent = "Buka halaman (ID) ↗";
      links.appendChild(aId);
    }
    if (pg.urlEn) {
      var aEn = document.createElement("a");
      aEn.className = "btn btn--sm";
      aEn.href = siteRoot() + pg.urlEn;
      aEn.target = "_blank";
      aEn.rel = "noopener";
      aEn.textContent = "Open page (EN) ↗";
      links.appendChild(aEn);
    }

    var wrap = $("sc-fields");
    wrap.textContent = "";

    pg.fields.forEach(function (f) {
      if (f.type === "section") {
        var h = document.createElement("h3");
        h.className = "sc-section-title";
        h.textContent = f.label;
        wrap.appendChild(h);
        return;
      }
      if (f.type === "callout") {
        var c = document.createElement("div");
        c.className = "sc-callout";
        var sp = document.createElement("span");
        sp.textContent = f.text;
        var lnk = document.createElement("a");
        lnk.className = "btn btn--sm";
        lnk.href = f.href;
        lnk.textContent = f.cta;
        c.appendChild(sp);
        c.appendChild(lnk);
        wrap.appendChild(c);
        return;
      }
      if (f.type === "image") {
        wrap.appendChild(buildImageField(f));
        return;
      }
      if (f.type === "list") {
        wrap.appendChild(buildListField(f));
        return;
      }
      if (f.type === "faq") {
        wrap.appendChild(buildFaqField(f));
        return;
      }
      if (f.type === "ledger") {
        wrap.appendChild(buildLedgerField(f));
        return;
      }
      if (f.type === "steps") {
        wrap.appendChild(buildStepsField(f));
        return;
      }
      if (f.type === "roadmap") {
        wrap.appendChild(buildRoadmapField(f));
        return;
      }
      wrap.appendChild(buildTextField(f));
    });
  }

  function buildTextField(f) {
    var box = document.createElement("div");
    box.className = "sc-field";
    var fid = "scf-" + f.key.replace(/[^a-z0-9]/gi, "-");
    var lbl = document.createElement("label");
    lbl.setAttribute("for", fid);
    lbl.textContent = f.label;
    box.appendChild(lbl);

    var bucket = bucketOf(f);
    var cur = typeof bucket[f.key] === "string" ? bucket[f.key] : "";
    var isTa = f.input === "textarea";
    var inp = document.createElement(isTa ? "textarea" : "input");
    inp.id = fid;
    if (!isTa) inp.type = f.input || "text";
    else inp.rows = 3;
    inp.value = cur;
    var defTxt = f.scope === "global" ? (f.def || "") : (state.lang === "en" ? (f.defEn || f.defId || "") : (f.defId || ""));
    inp.placeholder = defTxt ? ("Bawaan: " + defTxt) : "Kosongkan untuk teks bawaan";
    inp.addEventListener("input", function () {
      var v = inp.value.trim();
      if (v) bucket[f.key] = inp.value;
      else delete bucket[f.key];
      markDirty();
    });
    box.appendChild(inp);

    if (defTxt) {
      var defEl = document.createElement("span");
      defEl.className = "sc-field__def";
      defEl.textContent = "Bawaan: " + defTxt;
      box.appendChild(defEl);
    }
    return box;
  }

  function buildListField(f) {
    var box = document.createElement("div");
    box.className = "sc-field";
    var fid = "scf-" + f.key.replace(/[^a-z0-9]/gi, "-");
    var lbl = document.createElement("label");
    lbl.setAttribute("for", fid);
    lbl.textContent = f.label;
    box.appendChild(lbl);

    var bucket = bucketOf(f);
    var arr = Array.isArray(bucket[f.key]) ? bucket[f.key] : [];
    var ta = document.createElement("textarea");
    ta.id = fid;
    ta.rows = 6;
    ta.value = arr.join("\n");
    ta.placeholder = "Tulis 1 item per baris. Kosongkan untuk memakai daftar bawaan.";
    ta.addEventListener("input", function () {
      var lines = ta.value.split("\n").map(function (s) { return s.trim(); }).filter(Boolean);
      if (lines.length) bucket[f.key] = lines;
      else delete bucket[f.key];
      markDirty();
    });
    box.appendChild(ta);

    if (f.hint) {
      var h = document.createElement("span");
      h.className = "sc-field__def";
      h.textContent = f.hint;
      box.appendChild(h);
    }
    return box;
  }

  function buildImageField(f) {
    var box = document.createElement("div");
    box.className = "sc-field";
    var lbl = document.createElement("label");
    lbl.textContent = f.label;
    box.appendChild(lbl);

    var bucket = bucketOf(f);
    var entry = bucket[f.key] && typeof bucket[f.key] === "object" ? bucket[f.key] : null;

    var imgBox = document.createElement("div");
    imgBox.className = "sc-img-box";

    var prev = document.createElement("div");
    prev.className = "sc-img-prev";
    function refreshPrev() {
      prev.textContent = "";
      if (entry && entry.url) {
        var im = document.createElement("img");
        im.src = entry.url.charAt(0) === "/" ? (siteRoot() + entry.url.slice(1)) : entry.url;
        im.alt = entry.altId || f.label;
        prev.appendChild(im);
      } else {
        prev.textContent = "Foto bawaan";
      }
    }
    refreshPrev();
    imgBox.appendChild(prev);

    var ctrl = document.createElement("div");
    ctrl.className = "sc-img-ctrl";

    var row = document.createElement("div");
    row.className = "btn-row";

    var fileInp = document.createElement("input");
    fileInp.type = "file";
    fileInp.accept = "image/jpeg,image/png,image/webp";
    fileInp.hidden = true;

    var upBtn = document.createElement("button");
    upBtn.type = "button";
    upBtn.className = "btn btn--sm btn--primary";
    upBtn.textContent = entry && entry.url ? "Ganti foto…" : "Unggah foto…";
    upBtn.addEventListener("click", function () { fileInp.click(); });

    var rmBtn = document.createElement("button");
    rmBtn.type = "button";
    rmBtn.className = "btn btn--sm btn--danger";
    rmBtn.textContent = "Reset foto";
    rmBtn.hidden = !(entry && entry.url);
    rmBtn.addEventListener("click", function () {
      delete bucket[f.key];
      entry = null;
      refreshPrev();
      upBtn.textContent = "Unggah foto…";
      rmBtn.hidden = true;
      altId.value = "";
      altEn.value = "";
      markDirty();
    });

    fileInp.addEventListener("change", function () {
      var file = fileInp.files && fileInp.files[0];
      fileInp.value = "";
      if (!file) return;
      var defRatio = /hero/i.test(f.key || "") ? "16:9" : "3:2";
      var cropP = (window.DACropper && DACropper.open)
        ? DACropper.open(file, {
            title: "Potong Foto Halaman Publik & Watermark",
            defaultRatio: defRatio,
            defaultGrid: "thirds",
            watermark: true
          })
        : Promise.resolve({ file: file });
      cropP.then(function (cropped) {
        if (!cropped) return;
        var srcFile = cropped.file || file;
        upBtn.disabled = true;
        upBtn.textContent = "Mengunggah & mengompres…";
        showMsg("", true);
        var tok = csrf();
        var fd = new FormData();
        fd.append("file", srcFile, srcFile.name || "foto.jpg");
        fd.append("scope", "public");
        fd.append("kind", "site");
        fd.append("preset", "hero");
        fd.append("csrf", tok);
        return fetch(base() + "api/upload.php", {
          method: "POST",
          credentials: "same-origin",
          headers: { "X-CSRF-Token": tok },
          body: fd
        })
          .then(function (r) { return r.json(); })
          .then(function (res) {
            if (!res || !res.ok || !res.url) {
              throw new Error((res && res.message) || "Gagal mengunggah gambar.");
            }
            entry = {
              url: res.url,
              srcset: res.srcset || "",
              altId: altId.value.trim(),
              altEn: altEn.value.trim()
            };
            bucket[f.key] = entry;
            refreshPrev();
            rmBtn.hidden = false;
            upBtn.textContent = "Ganti foto…";
            markDirty();
            showMsg("Foto berhasil dipotong & diunggah. Klik Simpan & Terbitkan agar tayang di situs.", true);
          })
          .catch(function (err) {
            showMsg(err.message || "Gagal mengunggah foto.", false);
            upBtn.textContent = entry && entry.url ? "Ganti foto…" : "Unggah foto…";
          })
          .finally(function () {
            upBtn.disabled = false;
          });
      }).catch(function (err) {
        showMsg((err && err.message) || "Foto tidak bisa diproses.", false);
      });
    });

    row.appendChild(upBtn);
    row.appendChild(rmBtn);
    row.appendChild(fileInp);
    ctrl.appendChild(row);

    var altId = document.createElement("input");
    altId.type = "text";
    altId.placeholder = "Teks alt foto (Indonesia, opsional)";
    altId.value = entry && entry.altId ? entry.altId : "";
    altId.addEventListener("input", function () {
      if (!entry) return;
      entry.altId = altId.value.trim();
      markDirty();
    });

    var altEn = document.createElement("input");
    altEn.type = "text";
    altEn.placeholder = "Photo alt text (English, optional)";
    altEn.value = entry && entry.altEn ? entry.altEn : "";
    altEn.addEventListener("input", function () {
      if (!entry) return;
      entry.altEn = altEn.value.trim();
      markDirty();
    });

    ctrl.appendChild(altId);
    ctrl.appendChild(altEn);
    if (f.hint) {
      var h = document.createElement("span");
      h.className = "sc-field__def";
      h.textContent = f.hint;
      ctrl.appendChild(h);
    }

    imgBox.appendChild(ctrl);
    box.appendChild(imgBox);
    return box;
  }

  function buildFaqField(f) {
    var box = document.createElement("div");
    box.className = "sc-field";
    var lbl = document.createElement("label");
    lbl.textContent = f.label + " (kosongkan semua untuk FAQ bawaan)";
    box.appendChild(lbl);

    var bucket = bucketOf(f);
    var rep = document.createElement("div");
    rep.className = "sc-repeater";

    function getArr() {
      return Array.isArray(bucket[f.key]) ? bucket[f.key] : [];
    }

    function syncArr(arr) {
      var clean = arr.filter(function (x) { return (x.q || "").trim() || (x.a || "").trim(); });
      if (clean.length) bucket[f.key] = arr;
      else delete bucket[f.key];
      markDirty();
    }

    function draw() {
      rep.textContent = "";
      var arr = getArr();
      arr.forEach(function (item, idx) {
        var card = document.createElement("div");
        card.className = "sc-rep-item";
        var head = document.createElement("div");
        head.className = "sc-rep-item__head";
        head.textContent = "FAQ #" + (idx + 1);
        var del = document.createElement("button");
        del.type = "button";
        del.className = "btn btn--sm btn--danger";
        del.textContent = "Hapus";
        del.addEventListener("click", function () {
          arr.splice(idx, 1);
          syncArr(arr);
          draw();
        });
        head.appendChild(del);
        card.appendChild(head);

        var qi = document.createElement("input");
        qi.type = "text";
        qi.placeholder = "Pertanyaan…";
        qi.value = item.q || "";
        qi.addEventListener("input", function () { item.q = qi.value; syncArr(arr); });

        var ai = document.createElement("textarea");
        ai.rows = 2;
        ai.placeholder = "Jawaban…";
        ai.value = item.a || "";
        ai.addEventListener("input", function () { item.a = ai.value; syncArr(arr); });

        card.appendChild(qi);
        card.appendChild(ai);
        rep.appendChild(card);
      });

      var addBtn = document.createElement("button");
      addBtn.type = "button";
      addBtn.className = "btn btn--sm";
      addBtn.textContent = "+ Tambah pertanyaan FAQ";
      addBtn.addEventListener("click", function () {
        var next = getArr().slice();
        next.push({ q: "", a: "" });
        bucket[f.key] = next;
        draw();
      });
      rep.appendChild(addBtn);
    }

    draw();
    box.appendChild(rep);
    return box;
  }

  function buildLedgerField(f) {
    var box = document.createElement("div");
    box.className = "sc-field";
    var lbl = document.createElement("label");
    lbl.textContent = f.label + " (isi kartu yang ingin diubah saja)";
    box.appendChild(lbl);

    var bucket = bucketOf(f);
    var rep = document.createElement("div");
    rep.className = "sc-repeater";
    var count = f.count || 4;
    var arr = Array.isArray(bucket[f.key]) ? bucket[f.key] : [];

    function writeBack() {
      var hasAny = arr.some(function (x) {
        return x && ((x.val || "").trim() || (x.suf || "").trim() || (x.label || "").trim() || (x.desc || "").trim());
      });
      if (hasAny) bucket[f.key] = arr;
      else delete bucket[f.key];
      markDirty();
    }

    for (var i = 0; i < count; i++) {
      (function (idx) {
        if (!arr[idx]) arr[idx] = { val: "", suf: "", label: "", desc: "" };
        var card = document.createElement("div");
        card.className = "sc-rep-item";
        var head = document.createElement("div");
        head.className = "sc-rep-item__head";
        head.textContent = "Kartu 0" + (idx + 1);
        card.appendChild(head);

        var grid = document.createElement("div");
        grid.className = "sc-rep-grid";
        [
          ["val", "Angka (mis. 100)"],
          ["suf", "Akhiran (mis. % / + / bln)"],
          ["label", "Judul kartu"],
          ["desc", "Deskripsi singkat"]
        ].forEach(function (pair) {
          var inp = document.createElement("input");
          inp.type = "text";
          inp.placeholder = pair[1];
          inp.value = arr[idx][pair[0]] || "";
          inp.addEventListener("input", function () {
            arr[idx][pair[0]] = inp.value;
            writeBack();
          });
          grid.appendChild(inp);
        });
        card.appendChild(grid);
        rep.appendChild(card);
      })(i);
    }

    box.appendChild(rep);
    return box;
  }

  function buildStepsField(f) {
    var box = document.createElement("div");
    box.className = "sc-field";
    var lbl = document.createElement("label");
    lbl.textContent = f.label + " (kosongkan yang tidak ingin diubah)";
    box.appendChild(lbl);

    var bucket = bucketOf(f);
    var rep = document.createElement("div");
    rep.className = "sc-repeater";
    var count = f.count || 5;
    var arr = Array.isArray(bucket[f.key]) ? bucket[f.key] : [];

    function writeBack() {
      var hasAny = arr.some(function (x) {
        return x && ((x.title || "").trim() || (x.desc || "").trim() || (x.out || "").trim() || (x.dur || "").trim());
      });
      if (hasAny) bucket[f.key] = arr;
      else delete bucket[f.key];
      markDirty();
    }

    for (var i = 0; i < count; i++) {
      (function (idx) {
        if (!arr[idx]) arr[idx] = { title: "", desc: "", out: "", dur: "" };
        var card = document.createElement("div");
        card.className = "sc-rep-item";
        var head = document.createElement("div");
        head.className = "sc-rep-item__head";
        head.textContent = "Langkah 0" + (idx + 1);
        card.appendChild(head);

        var grid = document.createElement("div");
        grid.className = "sc-rep-grid";
        [
          ["title", "Nama langkah"],
          ["dur", "Perkiraan durasi (mis. 2–4 bulan)"],
          ["desc", "Deskripsi singkat"],
          ["out", "Hasil / deliverable"]
        ].forEach(function (pair) {
          var inp = document.createElement("input");
          inp.type = "text";
          inp.placeholder = pair[1];
          inp.value = arr[idx][pair[0]] || "";
          inp.addEventListener("input", function () {
            arr[idx][pair[0]] = inp.value;
            writeBack();
          });
          grid.appendChild(inp);
        });
        card.appendChild(grid);
        rep.appendChild(card);
      })(i);
    }

    box.appendChild(rep);
    return box;
  }

  function buildRoadmapField(f) {
    var box = document.createElement("div");
    box.className = "sc-field";
    var lbl = document.createElement("label");
    lbl.textContent = f.label + " (kosongkan yang tidak ingin diubah)";
    box.appendChild(lbl);

    var bucket = bucketOf(f);
    var rep = document.createElement("div");
    rep.className = "sc-repeater";
    var count = f.count || 7;
    var arr = Array.isArray(bucket[f.key]) ? bucket[f.key] : [];

    function writeBack() {
      var hasAny = arr.some(function (x) {
        return x && ((x.title || "").trim() || (x.out || "").trim() || (x.dur || "").trim());
      });
      if (hasAny) bucket[f.key] = arr;
      else delete bucket[f.key];
      markDirty();
    }

    for (var i = 0; i < count; i++) {
      (function (idx) {
        if (!arr[idx]) arr[idx] = { title: "", out: "", dur: "" };
        var card = document.createElement("div");
        card.className = "sc-rep-item";
        var head = document.createElement("div");
        head.className = "sc-rep-item__head";
        head.textContent = "Tahap 0" + (idx + 1);
        card.appendChild(head);

        var grid = document.createElement("div");
        grid.className = "sc-rep-grid";
        [
          ["title", "Nama tahap"],
          ["out", "Yang Anda dapat"],
          ["dur", "Perkiraan durasi"]
        ].forEach(function (pair) {
          var inp = document.createElement("input");
          inp.type = "text";
          inp.placeholder = pair[1];
          inp.value = arr[idx][pair[0]] || "";
          inp.addEventListener("input", function () {
            arr[idx][pair[0]] = inp.value;
            writeBack();
          });
          grid.appendChild(inp);
        });
        card.appendChild(grid);
        rep.appendChild(card);
      })(i);
    }

    box.appendChild(rep);
    return box;
  }

  /* ------------------------------------------------------------------
   * Simpan, Reset & Unduh Cadangan
   * ------------------------------------------------------------------ */
  function parseApiResp(r) {
    return r.text().then(function (txt) {
      var j = null;
      try { j = JSON.parse(txt); } catch (e) {}
      if (!r.ok) {
        throw new Error((j && j.message) || ("Gagal menghubungi server (HTTP " + r.status + ")."));
      }
      if (!j) throw new Error("Respons server tidak valid.");
      return j;
    });
  }
  function notify(msg, ok) {
    showMsg(msg, ok);
    if (window.DAUI && DAUI.toast) DAUI.toast(msg, ok ? "ok" : "bad", { ms: ok ? 3800 : 5000 });
  }
  function saveAll() {
    if (state.saving) return;
    state.saving = true;
    var b1 = $("sc-save"), b2 = $("sc-save-bottom");
    if (b1) { b1.disabled = true; b1.textContent = "Menyimpan…"; }
    if (b2) { b2.disabled = true; b2.textContent = "Menyimpan…"; }
    showMsg("", true);

    fetch(base() + "api/site-content.php", {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": csrf()
      },
      body: JSON.stringify({
        action: "save",
        csrf: csrf(),
        page: currentPage().id,
        data: state.data
      })
    })
      .then(parseApiResp)
      .then(function (res) {
        if (!res || !res.ok) throw new Error((res && res.message) || "Gagal menyimpan konten.");
        state.data = res.data || {};
        ensureBuckets();
        state.version = res.version || state.version;
        state.updatedBy = res.updatedBy || state.updatedBy;
        state.updatedAt = res.updatedAt || state.updatedAt;
        state.dirty = false;
        clearDraftLocal();
        window.DA_SITE_CONTENT = state.data;
        updateMeta();
        renderNav();
        renderEditor();
        notify("Berhasil disimpan & langsung tayang di situs publik (versi " + state.version + ").", true);
      })
      .catch(function (err) {
        notify(err.message || "Gagal menyimpan ke server.", false);
      })
      .finally(function () {
        state.saving = false;
        if (b1) { b1.disabled = false; b1.textContent = "Simpan & Terbitkan"; }
        if (b2) { b2.disabled = false; b2.textContent = "Simpan & Terbitkan"; }
      });
  }

  function resetCurrentPage() {
    var pg = currentPage();
    if (!window.confirm("Kembalikan semua kolom pada \"" + pg.title + "\" ke teks/foto bawaan?")) return;
    ensureBuckets();
    pg.fields.forEach(function (f) {
      if (!f.key) return;
      if (f.type === "image") delete state.data.images[f.key];
      else if (f.scope === "global") delete state.data.global[f.key];
      else {
        delete state.data.id[f.key];
        delete state.data.en[f.key];
      }
    });
    markDirty();
    renderEditor();
    showMsg("Kolom halaman ini dikosongkan ke bawaan. Klik Simpan & Terbitkan untuk menerapkan.", true);
  }

  function resetAllSite() {
    if (!window.confirm("Reset SELURUH perubahan konten web publik (semua 18 halaman) ke teks & foto bawaan?")) return;
    fetch(base() + "api/site-content.php", {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": csrf()
      },
      body: JSON.stringify({ action: "reset", csrf: csrf() })
    })
      .then(parseApiResp)
      .then(function (res) {
        if (!res || !res.ok) throw new Error((res && res.message) || "Gagal mereset.");
        state.data = { global: {}, id: {}, en: {}, images: {} };
        state.version = res.version || 0;
        state.updatedAt = res.updatedAt || "";
        state.dirty = false;
        clearDraftLocal();
        updateMeta();
        renderNav();
        renderEditor();
        notify("Seluruh konten situs publik berhasil dikembalikan ke bawaan.", true);
      })
      .catch(function (err) {
        notify(err.message || "Gagal mereset konten.", false);
      });
  }

  function downloadBackup() {
    var js = "/* do/ing architecture — Cadangan Konten Web Publik (CMS) */\nwindow.DA_SITE_CONTENT = " + JSON.stringify(state.data, null, 2) + ";\n";
    var blob = new Blob([js], { type: "application/javascript;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "site-content.js";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  /* ------------------------------------------------------------------
   * Inisialisasi
   * ------------------------------------------------------------------ */
  var booted = false;
  function boot() {
    if (booted) return;
    booted = true;

    if (!isHead()) {
      $("sc-denied").hidden = false;
      $("sc-app").hidden = true;
      return;
    }
    $("sc-denied").hidden = true;
    $("sc-app").hidden = false;

    document.querySelectorAll("[data-sc-lang]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.lang = btn.getAttribute("data-sc-lang") === "en" ? "en" : "id";
        document.querySelectorAll("[data-sc-lang]").forEach(function (b) {
          b.setAttribute("aria-pressed", b === btn ? "true" : "false");
        });
        renderEditor();
      });
    });

    $("sc-search").addEventListener("input", function (e) {
      state.search = e.target.value || "";
      renderNav();
    });
    $("sc-save").addEventListener("click", saveAll);
    $("sc-save-bottom").addEventListener("click", saveAll);
    $("sc-reset-page").addEventListener("click", resetCurrentPage);
    $("sc-reset-all").addEventListener("click", resetAllSite);
    $("sc-download").addEventListener("click", downloadBackup);

    window.addEventListener("beforeunload", function (e) {
      if (state.dirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    });

    // Muat data terbaru dari server (fallback ke window.DA_SITE_CONTENT bila offline)
    fetch(base() + "api/site-content.php?_=" + Date.now(), { credentials: "same-origin", cache: "no-store" })
      .then(parseApiResp)
      .then(function (res) {
        if (res && res.ok) {
          state.data = res.data || {};
          state.version = res.version || 0;
          state.updatedBy = res.updatedBy || "";
          state.updatedAt = res.updatedAt || "";
        } else if (window.DA_SITE_CONTENT) {
          state.data = JSON.parse(JSON.stringify(window.DA_SITE_CONTENT));
        }
      })
      .catch(function () {
        if (window.DA_SITE_CONTENT) {
          state.data = JSON.parse(JSON.stringify(window.DA_SITE_CONTENT));
        }
      })
      .finally(function () {
        var draft = loadDraftLocal();
        if (draft && draft.data) {
          state.data = draft.data;
          state.dirty = true;
          showMsg("Draf lokal yang belum diterbitkan dipulihkan. Klik Simpan & Terbitkan agar tayang ke website publik.", true);
        }
        ensureBuckets();
        updateMeta();
        renderNav();
        renderEditor();
      });
  }

  document.addEventListener("da:ready", boot);
  if (window.DAStore && typeof DAStore.ready === "function") {
    DAStore.ready().then(boot, boot);
  } else {
    setTimeout(function () { if (!booted) boot(); }, 600);
  }
})();
