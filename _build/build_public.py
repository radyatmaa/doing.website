#!/usr/bin/env python3
"""Generator sekali-pakai untuk situs publik doing architecture (ID + EN).
Hasilnya file HTML statis biasa; generator ini TIDAK ikut diunggah."""
import html, json, os, sys, struct, zlib, re
from urllib.parse import quote
import time
V = time.strftime("%Y%m%d%H%M")   # versi aset → browser memuat CSS/JS terbaru setelah unggah
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from copy_text import HOME, PROJECTS_LEAD, PROCESS, STUDIO, CONTACT, ARTICLES, SERVICES

OUT = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SITE = "https://www.doing-architecture.com"   # domain sementara
WA_NUM = "62XXXXXXXXXX"
EMAIL = "halo@doing-architecture.com"
PHONE = "+62 21 0000 0000"
WA_DISPLAY = "+62 8XX XXXX XXXX"
TODAY = time.strftime("%Y-%m-%d")
NAMES = ["doing architecture", "Do/ing Architecture", "doingarchitecture", "Doing Architecture"]

LOREM = [
    "Lorem ipsum dolor sit amet, consectetur adipiscing elit. Integer posuere erat a ante venenatis dapibus posuere velit aliquet. Donec ullamcorper nulla non metus auctor fringilla.",
    "Vestibulum id ligula porta felis euismod semper. Cras mattis consectetur purus sit amet fermentum. Maecenas faucibus mollis interdum, nullam quis risus eget urna mollis ornare vel eu leo.",
    "Aenean lacinia bibendum nulla sed consectetur. Curabitur blandit tempus porttitor. Etiam porta sem malesuada magna mollis euismod, sed posuere consectetur est at lobortis.",
    "Nulla vitae elit libero, a pharetra augue. Morbi leo risus, porta ac consectetur ac, vestibulum at eros. Praesent commodo cursus magna, vel scelerisque nisl consectetur et.",
]
SHORT = "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor."

AC_PAGE = ' aria-current="page"'
AC_TRUE = ' aria-current="true"'
IMG = {"16x9": (1600, 900), "4x3": (800, 600), "3x4": (600, 800), "1x1": (600, 600), "3x2": (900, 600)}

T = {
 "id": {
  "skip": "Langsung ke isi", "menu": "Menu", "nav_label": "Menu utama", "lang_label": "Pilih bahasa",
  "nav": [("Proyek", "proyek/"), ("Layanan", "layanan/"), ("Proses", "proses/"), ("Studio", "studio/"), ("Jurnal", "jurnal/"), ("Kontak", "kontak/")],
  "home": "", "wa_msg": "Halo doing architecture, saya ingin mendiskusikan proyek.",
  "wa_float": "WhatsApp", "wa_float_label": "Chat WhatsApp dengan doing architecture",
  "f_contact": "Kontak", "f_social": "Media sosial", "f_nav": "Navigasi", "f_services": "Layanan",
  "address": "Jl. Lorem Ipsum No. 00<br>Kebayoran Baru, Jakarta Selatan 12000",
  "rights": "Hak cipta dilindungi.", "login": "Masuk",
  "tagline": "Studio Design &amp; Build di Jakarta. Satu tim dari sketsa pertama sampai serah terima kunci.",
  "hours": "Senin–Jumat, 09.00–17.00 WIB", "home_label": "Beranda",
 },
 "en": {
  "skip": "Skip to content", "menu": "Menu", "nav_label": "Main menu", "lang_label": "Choose language",
  "nav": [("Projects", "en/projects/"), ("Services", "en/services/"), ("Process", "en/process/"), ("Studio", "en/studio/"), ("Journal", "en/journal/"), ("Contact", "en/contact/")],
  "home": "en/", "wa_msg": "Hello doing architecture, I would like to discuss a project.",
  "wa_float": "WhatsApp", "wa_float_label": "Chat with doing architecture on WhatsApp",
  "f_contact": "Contact", "f_social": "Social media", "f_nav": "Navigation", "f_services": "Services",
  "address": "Jl. Lorem Ipsum No. 00<br>Kebayoran Baru, South Jakarta 12000",
  "rights": "All rights reserved.", "login": "Sign in",
  "tagline": "A Design &amp; Build studio in Jakarta. One team from the first sketch to the handover of keys.",
  "hours": "Monday–Friday, 09.00–17.00 WIB", "home_label": "Home",
 },
}

PAIRS = {
 "home": ("", "en/"), "projects": ("proyek/", "en/projects/"), "services": ("layanan/", "en/services/"),
 "process": ("proses/", "en/process/"), "studio": ("studio/", "en/studio/"), "journal": ("jurnal/", "en/journal/"),
 "contact": ("kontak/", "en/contact/"), "thanks": ("terima-kasih/", "en/thank-you/"),
 "profile": ("profil-perusahaan/", "en/company-profile/"),
}

PROJECTS = [
 dict(slug="rumah-lorem", name="Rumah Lorem", loc="Jakarta Selatan", loc_en="South Jakarta", year=2025, tipe="rumah", lingkup="db",
      alt=("fasad rumah tampak depan", "front facade of the house"), area="320 m²", dur=("14 bulan", "14 months"), team=("6 orang", "6 people")),
 dict(slug="flat-ipsum", name="Flat Ipsum", loc="Jakarta Pusat", loc_en="Central Jakarta", year=2024, tipe="interior", lingkup="desain",
      alt=("ruang tamu flat dengan jendela besar", "flat living room with large window"), area="96 m²", dur=("5 bulan", "5 months"), team=("3 orang", "3 people")),
 dict(slug="komersial-dolor", name="Komersial Dolor", loc="Tangerang Selatan", loc_en="South Tangerang", year=2025, tipe="komersial", lingkup="build",
      alt=("muka toko dua lantai", "two-storey shopfront"), area="540 m²", dur=("10 bulan", "10 months"), team=("9 orang", "9 people")),
 dict(slug=None, name="Rumah Sit Amet", loc="Depok", loc_en="Depok", year=2024, tipe="rumah", lingkup="desain", alt=("rumah tropis dengan atap miring", "tropical house with pitched roof")),
 dict(slug="renovasi-consectetur", name="Renovasi Consectetur", loc="Bekasi", loc_en="Bekasi", year=2023, tipe="renovasi", lingkup="db",
      alt=("rumah lama setelah renovasi", "old house after renovation"), area="180 m²", dur=("7 bulan", "7 months"), team=("5 orang", "5 people"), ba=True),
 dict(slug=None, name="Kafe Adipiscing", loc="Jakarta Barat", loc_en="West Jakarta", year=2023, tipe="komersial", lingkup="db", alt=("interior kafe dengan meja kayu", "café interior with timber tables")),
 dict(slug=None, name="Interior Elit", loc="Jakarta Utara", loc_en="North Jakarta", year=2022, tipe="interior", lingkup="build", alt=("dapur dengan kabinet terang", "kitchen with light cabinets")),
 dict(slug=None, name="Renovasi Sed Do", loc="Bogor", loc_en="Bogor", year=2022, tipe="renovasi", lingkup="build", alt=("teras belakang rumah renovasi", "rear terrace of a renovated house")),
 dict(slug=None, name="Rumah Tempor", loc="Jakarta Timur", loc_en="East Jakarta", year=2021, tipe="rumah", lingkup="db", alt=("rumah dengan taman depan", "house with front garden")),
]
TIPE = {"id": {"rumah": "Rumah", "komersial": "Komersial", "interior": "Interior", "renovasi": "Renovasi"},
        "en": {"rumah": "House", "komersial": "Commercial", "interior": "Interior", "renovasi": "Renovation"}}
LINGKUP = {"id": {"desain": "Desain", "build": "Build", "db": "Design &amp; Build"},
           "en": {"desain": "Design", "build": "Build", "db": "Design &amp; Build"}}

def months(lang):
    return (["Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember"] if lang == "id"
            else ["January","February","March","April","May","June","July","August","September","October","November","December"])

def fmt_date(iso, lang):
    y, m, d = iso.split("-")
    return f"{int(d)} {months(lang)[int(m)-1]} {y}"

def plain(s):
    return re.sub(r"<[^>]+>", "", s).replace("&amp;", "&").replace("&nbsp;", " ")

def trim_desc(text, limit=155):
    t = re.sub(r"\s+", " ", plain(text)).strip()
    if len(t) <= limit:
        return html.escape(t, quote=True)
    cut = t[:max(1, limit - 3)]
    if " " in cut:
        cut = cut.rsplit(" ", 1)[0]
    cut = cut.rstrip(" ,;:-—–.")
    return html.escape((cut or t[:max(1, limit - 3)].rstrip()) + "...", quote=True)

# ------------------------------------------------------------------ helper
def rel(depth, target):
    p = "../" * depth + target
    return p if p else "./"

def wa(text):
    return f"https://wa.me/{WA_NUM}?text={quote(text)}"

def img(depth, ratio, alt, lazy=True, cls="", prefix=None, lang="id"):
    w, h = IMG[ratio]
    lz = ' loading="lazy" decoding="async"' if lazy else ' fetchpriority="high"'
    c = f' class="{cls}"' if cls else ""
    if prefix is None:
        prefix = "Foto placeholder" if lang == "id" else "Placeholder photo"
    return f'<img src="{rel(depth, "assets/img/placeholder/" + ratio + ".svg")}" width="{w}" height="{h}" alt="{prefix}: {alt}"{lz}{c}>'

def proj_path(lang, slug):
    return ("proyek/" if lang == "id" else "en/projects/") + slug + "/"

def art_path(lang, a):
    return ("jurnal/" + a["slug"] if lang == "id" else "en/journal/" + a["slug_en"]) + "/"

def svc_path(lang, s):
    return ("layanan/" + s["slug"] if lang == "id" else "en/services/" + s["slug_en"]) + "/"

def card(depth, lang, p, h="h3"):
    alt = p["alt"][0 if lang == "id" else 1]
    loc = p["loc"] if lang == "id" else p["loc_en"]
    tag_cls = "tag tag--db" if p["lingkup"] == "db" else "tag"
    title = p["name"]
    if p.get("slug"):
        title = f'<a class="card__link" href="{rel(depth, proj_path(lang, p["slug"]))}">{p["name"]}</a>'
    return f'''<article class="card" data-tipe="{p["tipe"]}" data-lingkup="{p["lingkup"]}">
  {img(depth, "4x3", alt, lang=lang)}
  <{h}>{title}</{h}>
  <p class="card__meta">{loc} · {p["year"]} · {TIPE[lang][p["tipe"]]}</p>
  <span class="{tag_cls}">{LINGKUP[lang][p["lingkup"]]}</span>
</article>'''

WA_ICON = '<svg viewBox="0 0 32 32" aria-hidden="true" focusable="false"><path fill="currentColor" d="M16 3a13 13 0 0 0-11.2 19.6L3 29l6.6-1.7A13 13 0 1 0 16 3zm0 23.6c-2 0-4-.6-5.7-1.6l-.4-.2-3.9 1 1-3.8-.3-.4A10.6 10.6 0 1 1 16 26.6zm5.8-7.9c-.3-.2-1.9-.9-2.2-1s-.5-.2-.7.2-.8 1-1 1.2-.4.2-.7 0a8.7 8.7 0 0 1-4.3-3.8c-.3-.6.3-.5.9-1.7.1-.2 0-.4 0-.5l-1-2.4c-.3-.6-.5-.5-.7-.5h-.6a1.2 1.2 0 0 0-.9.4 3.6 3.6 0 0 0-1.1 2.7 6.3 6.3 0 0 0 1.3 3.3 14.4 14.4 0 0 0 5.5 4.9c2 .9 2.8 1 3.9.8a3.3 3.3 0 0 0 2.2-1.5 2.7 2.7 0 0 0 .2-1.5c-.1-.2-.3-.3-.6-.4z"/></svg>'

def jsonld(obj):
    return '  <script type="application/ld+json">\n' + json.dumps(obj, ensure_ascii=False, indent=2) + '\n  </script>\n'

def breadcrumb_ld(items):
    """items: list of (name, path)"""
    return {"@context": "https://schema.org", "@type": "BreadcrumbList",
            "itemListElement": [{"@type": "ListItem", "position": i + 1, "name": plain(n), "item": f"{SITE}/{p}"} for i, (n, p) in enumerate(items)]}

def crumbs_html(depth, lang, items):
    L = lang == "id"
    lis = "".join(f'<li><a href="{rel(depth, p)}">{n}</a></li>' for n, p in items[:-1]) + f'<li aria-current="page">{items[-1][0]}</li>'
    return f'<nav class="breadcrumb" aria-label="{"Jejak navigasi" if L else "Breadcrumb"}"><ol>{lis}</ol></nav>'

ORG_ID = SITE + "/#organisasi"

# ------------------------------------------------------------------ kerangka halaman
def page(lang, path, title, desc, body, current=None, alt_path=None, og_type="website", ld=(), robots="index, follow, max-image-preview:large", extra_head="", extra_scripts=""):
    t = T[lang]
    depth = path.count("/")
    if alt_path is None:
        alt_path = path
    id_path, en_path = (path, alt_path) if lang == "id" else (alt_path, path)
    canon = f"{SITE}/{path}"
    safe_desc = trim_desc(desc, 160)
    nav = "\n".join(
        f'        <li><a href="{rel(depth, href)}"{AC_PAGE if current == href else ""}>{label}</a></li>'
        for label, href in t["nav"])
    lang_links = (
        f'<a href="{rel(depth, id_path)}" hreflang="id" lang="id"{AC_TRUE if lang=="id" else ""}>ID</a>'
        f'<a href="{rel(depth, en_path)}" hreflang="en" lang="en"{AC_TRUE if lang=="en" else ""}>EN</a>')
    footer_nav = "\n".join(f'            <li><a href="{rel(depth, href)}">{label}</a></li>' for label, href in t["nav"])
    footer_svc = "\n".join(f'            <li><a href="{rel(depth, svc_path(lang, s))}">{s["name"][0 if lang=="id" else 1]}</a></li>' for s in SERVICES)
    ld_html = "".join(jsonld(x) for x in ld)
    og_img = f"{SITE}/assets/img/og-default.png"
    return f'''<!DOCTYPE html>
<html lang="{lang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>{title}</title>
  <meta name="description" content="{safe_desc}">
  <meta name="robots" content="{robots}">
  <meta name="author" content="doing architecture">
  <meta name="geo.region" content="ID-JK">
  <meta name="geo.placename" content="Jakarta Selatan">
  <link rel="canonical" href="{canon}">
  <link rel="alternate" hreflang="id" href="{SITE}/{id_path}">
  <link rel="alternate" hreflang="en" href="{SITE}/{en_path}">
  <link rel="alternate" hreflang="x-default" href="{SITE}/{id_path}">
  <meta property="og:type" content="{og_type}">
  <meta property="og:site_name" content="doing architecture">
  <meta property="og:locale" content="{"id_ID" if lang=="id" else "en_US"}">
  <meta property="og:locale:alternate" content="{"en_US" if lang=="id" else "id_ID"}">
  <meta property="og:title" content="{title}">
  <meta property="og:description" content="{safe_desc}">
  <meta property="og:url" content="{canon}">
  <meta property="og:image" content="{og_img}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="doing architecture — Design &amp; Build Jakarta">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="{title}">
  <meta name="twitter:description" content="{safe_desc}">
  <meta name="twitter:image" content="{og_img}">
  <link rel="icon" href="{rel(depth, "favicon.svg")}" type="image/svg+xml">
  <link rel="apple-touch-icon" href="{rel(depth, "assets/img/apple-touch-icon.png")}">
  <link rel="manifest" href="{rel(depth, "site.webmanifest")}">
  <meta name="theme-color" content="#ffffff">
  <meta name="format-detection" content="telephone=no">
  <link rel="stylesheet" href="{rel(depth, "assets/css/site.css")}?v={V}">
{extra_head}{ld_html}</head>
<body>
  <a class="skip-link" href="#isi">{t["skip"]}</a>

  <header class="site-header">
    <div class="container site-header__inner">
      <a class="logo" href="{rel(depth, t["home"])}"><img src="{rel(depth, "assets/img/logo.svg")}" alt="do/ing architecture" width="190" height="26"></a>
      <nav class="nav" id="site-nav" aria-label="{t["nav_label"]}">
        <ul>
{nav}
        </ul>
      </nav>
      <div class="header-tools">
        <div class="lang-switch" role="group" aria-label="{t["lang_label"]}">{lang_links}</div>
        <button class="menu-toggle" type="button" aria-expanded="false" aria-controls="site-nav">{t["menu"]}</button>
      </div>
    </div>
  </header>

  <main id="isi">
{body}
  </main>

  <footer class="site-footer">
    <div class="container">
      <div class="grid">
        <div class="span-3">
          <p class="logo"><img src="{rel(depth, "assets/img/logo.svg")}" alt="do/ing architecture" width="190" height="26" loading="lazy"></p>
          <p>{t["tagline"]}</p>
        </div>
        <div class="span-3">
          <h2>{t["f_contact"]}</h2>
          <address>
            {t["address"]}<br><br>
            <a href="mailto:{EMAIL}">{EMAIL}</a><br>
            <a href="tel:{PHONE.replace(" ", "")}">{PHONE}</a><br>
            WhatsApp: {WA_DISPLAY}
          </address>
        </div>
        <div class="span-2">
          <h2>{t["f_services"]}</h2>
          <ul>
{footer_svc}
          </ul>
        </div>
        <div class="span-2">
          <h2>{t["f_nav"]}</h2>
          <ul>
{footer_nav}
          </ul>
        </div>
        <div class="span-2">
          <h2>{t["f_social"]}</h2>
          <ul>
            <li><a href="#">Instagram</a></li>
            <li><a href="#">LinkedIn</a></li>
            <li><a href="#">Google Maps</a></li>
          </ul>
        </div>
      </div>
      <div class="footer-bottom">
        <p>© <span class="js-year">2026</span> doing architecture (Do/ing Architecture). {t["rights"]}</p>
        <p><a href="{rel(depth, "profil-perusahaan/" if lang == "id" else "en/company-profile/")}">{"Profil perusahaan" if lang == "id" else "Company profile"}</a> · <a href="{rel(depth, "portal/")}">{t["login"]}</a></p>
      </div>
    </div>
  </footer>

  <a class="wa-float" href="{wa(t["wa_msg"])}" aria-label="{t["wa_float_label"]}">{WA_ICON}<span>{t["wa_float"]}</span></a>
  <script src="{rel(depth, "assets/js/site.js")}?v={V}" defer></script>
{extra_scripts}</body>
</html>
'''

def write(path, html):
    full = os.path.join(OUT, path, "index.html") if not path.endswith(".html") else os.path.join(OUT, path)
    os.makedirs(os.path.dirname(full), exist_ok=True)
    with open(full, "w", encoding="utf-8") as f:
        f.write(html)

def testimonial(i, lang):
    names = [("Ibu Lorem", "Klien Rumah Lorem, Jakarta Selatan", "Client, Rumah Lorem, South Jakarta"),
             ("Bapak Ipsum", "Klien Komersial Dolor, Tangerang Selatan", "Client, Komersial Dolor, South Tangerang")]
    n = names[i % 2]
    return f'''<figure class="testimonial">
        <blockquote><p>“{LOREM[i % 4][:150]}.”</p></blockquote>
        <figcaption><strong>{n[0]}</strong>{n[1] if lang == "id" else n[2]}</figcaption>
      </figure>'''

def brief_form(depth, lang, full=False):
    L = lang == "id"
    action = rel(depth, "form/brief.php")
    def sel(id_, name, label, opts):
        o = "\n".join(f'                <option>{x}</option>' for x in opts)
        return f'''<div class="field"><label for="{id_}">{label}</label>
              <select id="{id_}" name="{name}">
                <option value="">{"Pilih…" if L else "Choose…"}</option>
{o}
              </select></div>'''
    p = "b" if full else "sf"
    extra = ""
    if full:
        tipe = ["Rumah baru", "Renovasi", "Interior", "Komersial", "Lainnya"] if L else ["New house", "Renovation", "Interior", "Commercial", "Other"]
        budget = (["&lt; Rp 500 juta", "Rp 500 juta – 1 miliar", "Rp 1 – 3 miliar", "&gt; Rp 3 miliar", "Belum tahu"] if L
                  else ["&lt; Rp 500 million", "Rp 500 million – 1 billion", "Rp 1 – 3 billion", "&gt; Rp 3 billion", "Not sure yet"])
        mulai = (["Secepatnya", "1–3 bulan lagi", "3–6 bulan lagi", "Lebih dari 6 bulan", "Belum pasti"] if L
                 else ["As soon as possible", "In 1–3 months", "In 3–6 months", "More than 6 months", "Not sure yet"])
        extra = f'''
            <div class="field"><label for="b-lokasi">{"Lokasi proyek" if L else "Project location"}</label><input id="b-lokasi" name="lokasi" maxlength="150" placeholder="{"Kota / kecamatan" if L else "City / district"}"></div>
            {sel("b-tipe", "tipe", "Tipe proyek" if L else "Project type", tipe)}
            <div class="field"><label for="b-luas">{"Luas (m²)" if L else "Area (m²)"}</label><input id="b-luas" name="luas" type="number" min="0" max="100000" inputmode="numeric"></div>
            {sel("b-budget", "budget", "Kisaran budget" if L else "Budget range", budget)}
            {sel("b-mulai", "mulai", "Rencana mulai" if L else "Planned start", mulai)}'''
    return f'''<form class="form" action="{action}" method="post" data-brief
            data-ok="{"Terima kasih! Brief Anda sudah kami terima." if L else "Thank you! We have received your brief."}"
            data-fail="{"Maaf, brief gagal terkirim. Silakan hubungi kami lewat WhatsApp." if L else "Sorry, your brief could not be sent. Please contact us on WhatsApp."}"
            data-local="{"Pratinjau lokal: pengiriman form hanya berfungsi setelah diunggah ke Hostinger (PHP)." if L else "Local preview: the form only sends once uploaded to Hostinger (PHP)."}">
            <input type="hidden" name="lang" value="{lang}">
            <input type="hidden" name="sumber" value="{"brief" if full else "singkat"}">
            <input type="hidden" name="ts" value="">
            <input type="hidden" name="halaman" value="">
            <div class="hp" aria-hidden="true"><label for="{p}-website">Website</label><input id="{p}-website" name="website" tabindex="-1" autocomplete="off"></div>
            <div class="field"><label for="{p}-nama">{"Nama" if L else "Name"}</label><input id="{p}-nama" name="nama" autocomplete="name" maxlength="100" required></div>
            <div class="field"><label for="{p}-wa">{"Nomor WhatsApp" if L else "WhatsApp number"}</label><input id="{p}-wa" name="whatsapp" type="tel" inputmode="tel" autocomplete="tel" maxlength="30" required></div>{extra}
            <div class="field field--full"><label for="{p}-pesan">{("Pesan" if full else "Ceritakan proyek Anda") if L else ("Message" if full else "Tell us about your project")}</label><textarea id="{p}-pesan" name="pesan" maxlength="3000"></textarea></div>
            <div class="field--full"><button class="btn btn--primary" type="submit">{("Kirim brief" if full else "Kirim") if L else ("Send brief" if full else "Send")}</button>
              <p class="form-note">{"Data hanya dipakai untuk menghubungi Anda soal proyek ini." if L else "Your details are only used to contact you about this project."}</p></div>
            <p class="form-status" role="status" tabindex="-1" hidden></p>
          </form>'''

# ------------------------------------------------------------------ JSON-LD organisasi (dipakai di beranda & studio)
def org_ld(lang):
    L = lang == "id"
    return {
        "@context": "https://schema.org",
        "@type": ["GeneralContractor", "ProfessionalService"],
        "@id": ORG_ID,
        "name": "doing architecture",
        "alternateName": NAMES[1:],
        "legalName": "doing architecture",
        "slogan": "Desain dan bangun, satu tim." if L else "Design and build, one team.",
        "description": ("Studio Design & Build di Jakarta: desain arsitektur, desain interior, RAB, perizinan PBG, konstruksi, dan renovasi rumah dalam satu tim."
                        if L else "Design & Build studio in Jakarta: architecture, interior design, cost planning, building permits, construction and house renovation by one team."),
        "url": SITE + "/", "logo": SITE + "/favicon.svg", "image": SITE + "/assets/img/og-default.png",
        "email": EMAIL, "telephone": PHONE,
        "address": {"@type": "PostalAddress", "streetAddress": "Jl. Lorem Ipsum No. 00", "addressLocality": "Jakarta Selatan",
                    "addressRegion": "DKI Jakarta", "postalCode": "12000", "addressCountry": "ID"},
        "geo": {"@type": "GeoCoordinates", "latitude": -6.2440, "longitude": 106.8000},
        "areaServed": [{"@type": "City", "name": n} for n in ["Jakarta", "Bogor", "Depok", "Tangerang", "Tangerang Selatan", "Bekasi"]],
        "openingHoursSpecification": [{"@type": "OpeningHoursSpecification", "dayOfWeek": ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"], "opens": "09:00", "closes": "17:00"}],
        "priceRange": "Rp",
        "currenciesAccepted": "IDR",
        "knowsLanguage": ["id", "en"],
        "knowsAbout": ["Design & Build", "Arsitektur", "Desain rumah", "Kontraktor rumah", "Renovasi rumah", "Desain interior", "RAB", "PBG", "Konstruksi"],
        "hasOfferCatalog": {"@type": "OfferCatalog", "name": "Layanan" if L else "Services",
                            "itemListElement": [{"@type": "Offer", "itemOffered": {"@type": "Service", "name": plain(s["name"][0 if L else 1]), "url": SITE + "/" + svc_path(lang, s)}} for s in SERVICES]},
        "sameAs": [],
    }

def website_ld():
    return {"@context": "https://schema.org", "@type": "WebSite", "@id": SITE + "/#situs", "url": SITE + "/",
            "name": "doing architecture", "alternateName": NAMES[1:], "inLanguage": ["id", "en"], "publisher": {"@id": ORG_ID}}

# ------------------------------------------------------------------ BERANDA
def home(lang):
    L = lang == "id"; i = 0 if L else 1
    path = PAIRS["home"][i]; d = path.count("/")
    steps_html = "\n".join(f'        <li><h3>{s[i][0]}</h3><p>{s[i][1]}</p></li>' for s in HOME["steps"])
    cards = "\n".join(card(d, lang, p) for p in PROJECTS[:6])
    body = f'''    <section class="hero" aria-labelledby="hero-title">
      <div class="hero__media">{img(d, "16x9", "rumah tropis dua lantai saat senja" if L else "two-storey tropical house at dusk", lazy=False, lang=lang)}</div>
      <div class="hero__body">
        <div class="container">
          <h1 id="hero-title">{"Desain dan bangun, satu tim." if L else "Design and build, one team."}</h1>
          <p>{HOME["hero_sub"][i]}</p>
          <div class="btn-row">
            <a class="btn btn--light" href="{rel(d, PAIRS["projects"][i])}">{"Lihat proyek" if L else "View projects"}</a>
            <a class="btn btn--light" href="{wa(T[lang]["wa_msg"])}">{"Diskusikan proyek" if L else "Discuss a project"}</a>
          </div>
        </div>
      </div>
    </section>

    <section class="section" aria-labelledby="pilihan">
      <div class="container">
        <div class="section__head">
          <div><p class="eyebrow">{"Portofolio" if L else "Portfolio"}</p><h2 id="pilihan">{"Proyek pilihan" if L else "Selected projects"}</h2><p class="lead">{HOME["projects_lead"][i]}</p></div>
          <a class="btn btn--secondary" href="{rel(d, PAIRS["projects"][i])}">{"Semua proyek" if L else "All projects"}</a>
        </div>
        <div class="cards" data-pf-home data-root="{"" if d == 0 else "../" * d}" data-pf-href="{rel(d, "proyek/kabar/" if L else "en/projects/stories/")}" data-limit="6">
{cards}
        </div>
      </div>
    </section>

    <section class="section section--surface" aria-labelledby="proses-ringkas">
      <div class="container">
        <div class="section__head">
          <div><p class="eyebrow">Design &amp; Build</p><h2 id="proses-ringkas">{"Satu pintu, lima langkah" if L else "One door, five steps"}</h2></div>
          <a class="link-arrow" href="{rel(d, PAIRS["process"][i])}">{"Lihat proses lengkap →" if L else "See the full process →"}</a>
        </div>
        <ol class="steps">
{steps_html}
        </ol>
      </div>
    </section>

{scope_selector(d, lang)}

    <section class="statement" aria-label="{"Pernyataan studio" if L else "Studio statement"}">
      <div class="container">
        <p>{HOME["statement"][i]}</p>
      </div>
    </section>
{trust_band(d, lang)}

    <section class="section" aria-labelledby="cta">
      <div class="container grid">
        <div class="span-5">
          <h2 id="cta">{"Diskusikan proyek Anda" if L else "Let’s talk about your project"}</h2>
          <p class="lead">{HOME["cta_lead"][i]}</p>
          <a class="btn btn--primary btn--lg" href="{wa(T[lang]["wa_msg"])}">{"Chat WhatsApp" if L else "Chat on WhatsApp"}</a>
        </div>
        <div class="span-7">
          {brief_form(d, lang)}
        </div>
      </div>
    </section>'''
    title = ("doing architecture (Do/ing Architecture) — Design &amp; Build Jakarta: arsitek &amp; kontraktor satu tim" if L
             else "doing architecture (Do/ing Architecture) — Design &amp; Build studio in Jakarta")
    desc = ("doing architecture adalah studio Design &amp; Build di Jakarta: desain arsitektur, RAB, perizinan, dan konstruksi rumah dalam satu tim. Melayani Jabodetabek."
            if L else "doing architecture is a Design &amp; Build studio in Jakarta: architecture, cost planning, permits and construction by one team. Serving Greater Jakarta.")
    verify = '''  <!-- Verifikasi mesin pencari: isi kodenya lalu hapus tanda komentar
  <meta name="google-site-verification" content="KODE-GOOGLE">
  <meta name="msvalidate.01" content="KODE-BING">
  -->
'''
    pf_scripts = (f'  <script src="{rel(d, "assets/data/portfolio.js")}" defer></script>\n'
                  f'  <script src="{rel(d, "assets/js/portfolio.js")}?v={V}" defer></script>\n')
    write(path, page(lang, path, title, desc, body, alt_path=PAIRS["home"][1 - i], ld=(org_ld(lang), website_ld()), extra_head=verify, extra_scripts=pf_scripts))

# ------------------------------------------------------------------ PROYEK
def projects_index(lang):
    L = lang == "id"; i = 0 if L else 1
    path = PAIRS["projects"][i]; d = path.count("/")
    tipe_opts = [("semua", "Semua" if L else "All")] + list(TIPE[lang].items())
    lk_opts = [("semua", "Semua" if L else "All")] + list(LINGKUP[lang].items())
    def chips(group, opts):
        return "\n".join(f'            <button class="chip" type="button" data-filter-group="{group}" data-value="{v}" aria-pressed="{"true" if v=="semua" else "false"}">{lbl}</button>' for v, lbl in opts)
    cards = "\n".join(card(d, lang, p, h="h2") for p in PROJECTS)
    body = f'''    <section class="page-hero">
      <div class="container">
        <p class="eyebrow">{"Portofolio" if L else "Portfolio"}</p>
        <h1>{"Proyek" if L else "Projects"}</h1>
        <p class="lead">{PROJECTS_LEAD[i]}</p>
      </div>
    </section>
    <section class="section--tight" style="padding-bottom:var(--s12)" aria-label="{"Daftar proyek" if L else "Project list"}">
      <div class="container">
        <div class="filters">
          <div class="filter-group" role="group" aria-labelledby="f-tipe">
            <span class="filter-group__label" id="f-tipe">{"Tipe" if L else "Type"}</span>
{chips("tipe", tipe_opts)}
          </div>
          <div class="filter-group" role="group" aria-labelledby="f-lingkup">
            <span class="filter-group__label" id="f-lingkup">{"Lingkup" if L else "Scope"}</span>
{chips("lingkup", lk_opts)}
          </div>
          <p class="filter-count" aria-live="polite" data-filter-count data-template="{"Menampilkan {n} proyek" if L else "Showing {n} projects"}">{"Menampilkan 9 proyek" if L else "Showing 9 projects"}</p>
        </div>
        <div class="cards" data-filter-grid data-pf-grid data-root="{"" if d == 0 else "../" * d}" data-pf-href="{"kabar/" if L else "stories/"}">
{cards}
        </div>
        <p data-filter-empty hidden>{"Belum ada proyek untuk kombinasi filter ini." if L else "No projects match this filter yet."}</p>
      </div>
    </section>'''
    title = "Proyek: rumah, komersial, interior &amp; renovasi — doing architecture" if L else "Projects: houses, commercial, interiors &amp; renovations — doing architecture"
    desc = ("Portofolio rumah, ruang usaha, interior, dan renovasi oleh doing architecture: desain, build, dan Design &amp; Build di Jabodetabek."
            if L else "Houses, commercial spaces, interiors and renovations by doing architecture: design, build and Design &amp; Build in Greater Jakarta.")
    bc = [(T[lang]["home_label"], PAIRS["home"][i]), ("Proyek" if L else "Projects", path)]
    pf_scripts = (f'  <script src="{rel(d, "assets/data/portfolio.js")}" defer></script>\n'
                  f'  <script src="{rel(d, "assets/js/portfolio.js")}?v={V}" defer></script>\n')
    write(path, page(lang, path, title, desc, body, current=path, alt_path=PAIRS["projects"][1 - i], ld=(breadcrumb_ld(bc),), extra_scripts=pf_scripts))

def project_detail(lang, p):
    L = lang == "id"; i = 0 if L else 1
    path = proj_path(lang, p["slug"]); d = path.count("/")
    loc = p["loc"] if L else p["loc_en"]
    facts = [("Tahun", "Year", p["year"]), ("Lokasi", "Location", loc), ("Luas", "Area", p["area"]),
             ("Tipe", "Type", TIPE[lang][p["tipe"]]), ("Lingkup", "Scope", LINGKUP[lang][p["lingkup"]]),
             ("Durasi", "Duration", p["dur"][i]), ("Tim", "Team", p["team"][i])]
    facts_html = "\n".join(f'          <div><dt>{f[i]}</dt><dd>{f[2]}</dd></div>' for f in facts)
    story = [("Kebutuhan", "Brief"), ("Tantangan", "Challenge"), ("Solusi", "Solution")]
    story_html = "\n".join(f'''          <div class="span-4"><h3>{s[i]}</h3><p>{LOREM[k]}</p></div>''' for k, s in enumerate(story))
    G = [("ruang keluarga dengan void", "family room with double-height void"), ("tangga beton dan cahaya alami", "concrete stair and daylight"),
         ("detail kusen kayu", "timber frame detail"), ("kamar tidur utama", "master bedroom"), ("kamar mandi dengan skylight", "bathroom with skylight"),
         ("taman belakang", "back garden")]
    gallery = f'''          <figure class="g-wide">{img(d, "16x9", G[0][i], lang=lang)}</figure>
          <figure class="g-half">{img(d, "4x3", G[1][i], lang=lang)}</figure>
          <figure class="g-half">{img(d, "4x3", G[2][i], lang=lang)}</figure>
          <figure class="g-third">{img(d, "1x1", G[3][i], lang=lang)}</figure>
          <figure class="g-third">{img(d, "1x1", G[4][i], lang=lang)}</figure>
          <figure class="g-third">{img(d, "1x1", G[5][i], lang=lang)}</figure>'''
    ba_html = ""
    if p.get("ba"):
        pairs = [("Fasad", "Facade", "fasad rumah", "house facade"), ("Ruang keluarga", "Family room", "ruang keluarga", "family room"),
                 ("Dapur", "Kitchen", "dapur", "kitchen")]
        rows = "\n".join(f'''        <h3 class="ba-title">{a[i]}</h3>
        <div class="ba">
          <figure>{img(d, "4x3", (a[2] + " sebelum renovasi") if L else (a[3] + " before renovation"), lang=lang)}<span class="ba-label">{"Sebelum" if L else "Before"}</span></figure>
          <figure>{img(d, "4x3", (a[2] + " sesudah renovasi") if L else (a[3] + " after renovation"), lang=lang)}<span class="ba-label">{"Sesudah" if L else "After"}</span></figure>
        </div>''' for a in pairs)
        ba_html = f'''
    <section class="section--tight" aria-labelledby="sebelum-sesudah">
      <div class="container">
        <p class="eyebrow">{"Studi kasus renovasi" if L else "Renovation case study"}</p>
        <h2 id="sebelum-sesudah">{"Sebelum &amp; sesudah" if L else "Before &amp; after"}</h2>
        <p class="lead">{"Kondisi rumah sebelum dan sesudah renovasi, difoto dari sudut yang sama." if L else "The house before and after the renovation, photographed from the same angle."}</p>
{rows}
      </div>
    </section>'''
    stages = [("Tahap 1 · Pondasi", "Stage 1 · Foundation", "galian dan pembesian pondasi", "foundation excavation and rebar"),
              ("Tahap 2 · Struktur", "Stage 2 · Structure", "pengecoran kolom dan balok", "casting columns and beams"),
              ("Tahap 3 · Atap &amp; MEP", "Stage 3 · Roof &amp; MEP", "rangka atap dan instalasi listrik", "roof frame and electrical works"),
              ("Tahap 4 · Finishing", "Stage 4 · Finishing", "pengecatan dan pemasangan lantai", "painting and floor finishes")]
    stages_html = "\n".join(f'''          <figure class="span-3">{img(d, "4x3", s[2] if L else s[3], lang=lang)}<figcaption><span class="stage-label">{s[i]}</span></figcaption></figure>''' for s in stages)
    similar = [q for q in PROJECTS if q["tipe"] == p["tipe"] and q["slug"] != p["slug"]][:2]
    if len(similar) < 2:
        similar += [q for q in PROJECTS if q not in similar and q["slug"] != p["slug"]][:2 - len(similar)]
    sim_html = "\n".join(card(d, lang, q) for q in similar)
    wa_msg = (f"Halo doing architecture, saya tertarik dengan proyek serupa {p['name']}." if L
              else f"Hello doing architecture, I'm interested in a project similar to {p['name']}.")
    bc = [(T[lang]["home_label"], PAIRS["home"][i]), ("Proyek" if L else "Projects", PAIRS["projects"][i]), (p["name"], path)]
    body = f'''    <article>
    <header class="page-hero">
      <div class="container">
        {crumbs_html(d, lang, bc)}
        <p class="eyebrow">{TIPE[lang][p["tipe"]]} · {loc}</p>
        <h1>{p["name"]}</h1>
      </div>
    </header>
    <div class="container">
      {img(d, "16x9", p["alt"][i], lazy=False, lang=lang)}
    </div>

    <section class="section--tight" aria-label="{"Fakta proyek" if L else "Project facts"}">
      <div class="container">
        <dl class="facts">
{facts_html}
        </dl>
      </div>
    </section>

    <section class="section--tight" aria-labelledby="cerita">
      <div class="container">
        <h2 id="cerita">{"Cerita proyek" if L else "Project story"}</h2>
        <div class="grid">
{story_html}
        </div>
      </div>
    </section>
{ba_html}
    <section class="section--tight" aria-labelledby="galeri">
      <div class="container">
        <h2 id="galeri">{"Galeri" if L else "Gallery"}</h2>
        <div class="gallery">
{gallery}
        </div>
      </div>
    </section>

    <section class="section--tight" aria-labelledby="gambar-kerja">
      <div class="container">
        <h2 id="gambar-kerja">{"Gambar kerja" if L else "Drawings"}</h2>
        <div class="grid">
          <figure class="span-6">{img(d, "3x2", "denah lantai dasar" if L else "ground floor plan", prefix="Gambar placeholder" if L else "Placeholder drawing", lang=lang)}<figcaption>{"Denah lantai dasar" if L else "Ground floor plan"}</figcaption></figure>
          <figure class="span-6">{img(d, "3x2", "potongan memanjang bangunan" if L else "longitudinal section", prefix="Gambar placeholder" if L else "Placeholder drawing", lang=lang)}<figcaption>{"Potongan A–A" if L else "Section A–A"}</figcaption></figure>
        </div>
      </div>
    </section>

    <section class="section section--surface" aria-labelledby="konstruksi">
      <div class="container">
        <p class="eyebrow">Build</p>
        <h2 id="konstruksi">{"Proses konstruksi" if L else "Construction process"}</h2>
        <p class="lead">{"Foto dari laporan harian tim lapangan kami di setiap tahap pembangunan." if L else "Photos from our site team’s daily reports at each stage of construction."}</p>
        <div class="grid">
{stages_html}
        </div>
      </div>
    </section>

    <section class="section--tight" aria-label="{"Testimoni klien" if L else "Client testimonial"}">
      <div class="container">
        {testimonial(0, lang)}
      </div>
    </section>
    </article>

    <section class="section" aria-labelledby="serupa">
      <div class="container">
        <div class="section__head">
          <h2 id="serupa">{"Proyek serupa" if L else "Similar projects"}</h2>
          <a class="btn btn--primary" href="{wa(wa_msg)}">{"Diskusikan proyek serupa" if L else "Discuss a similar project"}</a>
        </div>
        <div class="cards cards--2">
{sim_html}
        </div>
      </div>
    </section>'''
    title = (f"{p['name']} — {TIPE[lang][p['tipe']].lower()} di {loc} | doing architecture" if L
             else f"{p['name']} — {TIPE[lang][p['tipe']].lower()} in {loc} | doing architecture")
    desc = (f"{p['name']}: proyek {TIPE[lang][p['tipe']].lower()} ({plain(LINGKUP[lang][p['lingkup']])}) seluas {p['area']} di {loc}, {p['year']}, oleh doing architecture."
            if L else f"{p['name']}: a {TIPE[lang][p['tipe']].lower()} project ({plain(LINGKUP[lang][p['lingkup']])}) of {p['area']} in {loc}, {p['year']}, by doing architecture.")
    proj_ld = {"@context": "https://schema.org", "@type": "CreativeWork", "name": p["name"], "dateCreated": str(p["year"]),
               "locationCreated": {"@type": "Place", "name": loc}, "creator": {"@id": ORG_ID}, "inLanguage": lang,
               "url": SITE + "/" + path, "genre": TIPE[lang][p["tipe"]]}
    write(path, page(lang, path, title, desc, body, current=PAIRS["projects"][i], alt_path=proj_path("en" if L else "id", p["slug"]),
                     og_type="article", ld=(breadcrumb_ld(bc), proj_ld)))

# ------------------------------------------------------------------ LAYANAN
def services_index(lang):
    L = lang == "id"; i = 0 if L else 1
    path = PAIRS["services"][i]; d = path.count("/")
    cards = "\n".join(f'''          <article class="service-card">
            <h2><a class="card__link" href="{rel(d, svc_path(lang, s))}">{s["h1"][i]}</a></h2>
            <p>{s["lead"][i]}</p>
          </article>''' for s in SERVICES)
    body = f'''    <section class="page-hero">
      <div class="container">
        <p class="eyebrow">{"Layanan" if L else "Services"}</p>
        <h1>{"Layanan arsitek, kontraktor, dan interior di Jakarta" if L else "Architecture, construction and interior services in Jakarta"}</h1>
        <p class="lead">{"Pilih desain saja, bangun saja, atau keduanya dalam satu tim. Semua layanan tersedia di Jakarta, Bogor, Depok, Tangerang, dan Bekasi." if L else "Choose design only, build only, or both with one team. All services are available in Jakarta, Bogor, Depok, Tangerang and Bekasi."}</p>
      </div>
    </section>
    <section class="section--tight" style="padding-bottom:var(--s12)" aria-label="{"Daftar layanan" if L else "Service list"}">
      <div class="container">
        <div class="cards cards--2">
{cards}
        </div>
      </div>
    </section>'''
    title = "Layanan: Design &amp; Build, arsitek, kontraktor, renovasi, interior — doing architecture" if L else "Services: Design &amp; Build, architecture, construction, renovation, interiors — doing architecture"
    desc = ("Layanan doing architecture di Jabodetabek: Design &amp; Build, jasa arsitek, kontraktor rumah, renovasi rumah, dan desain interior."
            if L else "doing architecture services in Greater Jakarta: Design &amp; Build, architectural design, house construction, renovation and interior design.")
    bc = [(T[lang]["home_label"], PAIRS["home"][i]), ("Layanan" if L else "Services", path)]
    write(path, page(lang, path, title, desc, body, current=path, alt_path=PAIRS["services"][1 - i], ld=(breadcrumb_ld(bc),)))

def service_page(lang, s):
    L = lang == "id"; i = 0 if L else 1
    path = svc_path(lang, s); d = path.count("/")
    inc = "\n".join(f"          <li>{x}</li>" for x in s["inc"][i])
    rel_projects = [p for p in PROJECTS if (s["lingkup"] and p["lingkup"] == s["lingkup"]) or (s["tipe"] and p["tipe"] == s["tipe"])][:3]
    cards = "\n".join(card(d, lang, p) for p in rel_projects)
    faq_html = "\n".join(f'''          <details>
            <summary>{q[i][0]}</summary>
            <p>{q[i][1]}</p>
          </details>''' for q in s["faq"])
    others = "\n".join(f'<li><a href="{rel(d, svc_path(lang, o))}">{o["h1"][i]}</a></li>' for o in SERVICES if o is not s)
    wa_msg = (f"Halo doing architecture, saya ingin konsultasi {plain(s['name'][0]).lower()}." if L
              else f"Hello doing architecture, I'd like to ask about {plain(s['name'][1]).lower()}.")
    bc = [(T[lang]["home_label"], PAIRS["home"][i]), ("Layanan" if L else "Services", PAIRS["services"][i]), (s["name"][i], path)]
    body = f'''    <article>
    <header class="page-hero">
      <div class="container">
        {crumbs_html(d, lang, bc)}
        <p class="eyebrow">{"Layanan" if L else "Service"} · Jakarta &amp; {"sekitarnya" if L else "surroundings"}</p>
        <h1>{s["h1"][i]}</h1>
        <p class="lead">{s["lead"][i]}</p>
        <div class="btn-row"><a class="btn btn--primary" href="{wa(wa_msg)}">{"Konsultasi via WhatsApp" if L else "Ask on WhatsApp"}</a><a class="btn" href="{rel(d, PAIRS["contact"][i])}">{"Isi brief proyek" if L else "Send a project brief"}</a></div>
      </div>
    </header>
    <section class="section--tight" aria-labelledby="termasuk">
      <div class="container grid">
        <div class="span-4"><h2 id="termasuk">{"Yang termasuk" if L else "What’s included"}</h2></div>
        <div class="span-8"><ul class="service-list">
{inc}
        </ul></div>
      </div>
    </section>
    <section class="section--tight" aria-labelledby="cocok">
      <div class="container grid">
        <div class="span-4"><h2 id="cocok">{"Cocok untuk" if L else "Suited to"}</h2></div>
        <div class="span-8"><p class="lead">{s["fit"][i]}</p>
          <p><a class="link-arrow" href="{rel(d, PAIRS["process"][i])}">{"Lihat tahapan dan termin pembayaran →" if L else "See stages and payment schedule →"}</a></p></div>
      </div>
    </section>
    <section class="section section--surface" aria-labelledby="contoh">
      <div class="container">
        <h2 id="contoh">{"Contoh proyek" if L else "Example projects"}</h2>
        <div class="cards">
{cards}
        </div>
      </div>
    </section>
    <section class="section" aria-labelledby="faq-layanan">
      <div class="container grid">
        <div class="span-4"><h2 id="faq-layanan">{"Pertanyaan umum" if L else "Common questions"}</h2></div>
        <div class="span-8 faq">
{faq_html}
        </div>
      </div>
    </section>
    </article>
    <section class="section--tight" style="padding-bottom:var(--s12)" aria-labelledby="lainnya">
      <div class="container">
        <h2 id="lainnya">{"Layanan lain" if L else "Other services"}</h2>
        <ul class="service-list">{others}</ul>
      </div>
    </section>'''
    title = f"{s['h1'][i]} | doing architecture"
    desc = trim_desc(s["lead"][i], 155)
    svc_ld = {"@context": "https://schema.org", "@type": "Service", "name": plain(s["h1"][i]), "serviceType": plain(s["name"][i]),
              "description": plain(s["lead"][i]), "provider": {"@id": ORG_ID}, "url": SITE + "/" + path, "inLanguage": lang,
              "areaServed": [{"@type": "City", "name": n} for n in ["Jakarta", "Bogor", "Depok", "Tangerang", "Bekasi"]],
              "hasOfferCatalog": {"@type": "OfferCatalog", "name": plain(s["name"][i]), "itemListElement": [{"@type": "Offer", "itemOffered": {"@type": "Service", "name": x}} for x in s["inc"][i]]}}
    faq_ld = {"@context": "https://schema.org", "@type": "FAQPage",
              "mainEntity": [{"@type": "Question", "name": plain(q[i][0]), "acceptedAnswer": {"@type": "Answer", "text": plain(q[i][1])}} for q in s["faq"]]}
    write(path, page(lang, path, title, desc, body, current=PAIRS["services"][i], alt_path=svc_path("en" if L else "id", s), ld=(breadcrumb_ld(bc), svc_ld, faq_ld)))

# ------------------------------------------------------------------ PROSES
def process(lang):
    L = lang == "id"; i = 0 if L else 1
    path = PAIRS["process"][i]; d = path.count("/")
    def tl(items):
        out = []
        for kind, a, b in items:
            txt = a if L else b
            cls = {"pay": ' class="pay"', "phase": ' class="phase"'}.get(kind, "")
            out.append(f'            <li{cls}>{txt}</li>')
        return "\n".join(out)
    A = [("pay", "Termin 1 · Uang muka desain", "Payment 1 · Design deposit"), ("s", "Preliminary", "Preliminary study"), ("s", "Mood board", "Mood board"),
         ("s", "Konsep", "Concept"), ("pay", "Termin 2 · Persetujuan konsep", "Payment 2 · Concept approval"), ("s", "DED (gambar detail)", "DED (detailed drawings)"),
         ("pay", "Termin 3 · Penyerahan DED", "Payment 3 · DED delivery"), ("s", "EE / RAB", "Engineer’s estimate / cost plan"), ("s", "RKS (spesifikasi teknis)", "RKS (technical specification)"),
         ("pay", "Termin 4 · Penyerahan RAB &amp; RKS", "Payment 4 · Cost plan &amp; spec delivery"), ("s", "Layanan lain: PBG, pengawasan berkala", "Other services: building permit (PBG), periodic supervision"),
         ("pay", "Termin 5 · Pelunasan", "Payment 5 · Final payment")]
    B = [("phase", "Fase desain · 2 termin", "Design phase · 2 payments"), ("pay", "Termin D1 · Uang muka desain", "Payment D1 · Design deposit"),
         ("s", "Preliminary, mood board, konsep", "Preliminary study, mood board, concept"), ("s", "DED + RAB + RKS", "DED + cost plan + specification"),
         ("pay", "Termin D2 · Desain final &amp; RAB disetujui", "Payment D2 · Final design &amp; cost plan approved"), ("s", "Perizinan (PBG)", "Building permit (PBG)"),
         ("phase", "Fase konstruksi · 6 termin progres", "Construction phase · 6 progress payments"),
         ("pay", "Termin K1 · Uang muka konstruksi", "Payment C1 · Construction advance"), ("s", "Persiapan &amp; pondasi", "Preparation &amp; foundation"),
         ("pay", "Termin K2 · Progres 25%", "Payment C2 · 25% progress"), ("s", "Struktur", "Structure"),
         ("pay", "Termin K3 · Progres 50%", "Payment C3 · 50% progress"), ("s", "Atap, dinding, MEP", "Roof, walls, MEP"),
         ("pay", "Termin K4 · Progres 75%", "Payment C4 · 75% progress"), ("s", "Finishing", "Finishing"),
         ("pay", "Termin K5 · Progres 100% / BAST I", "Payment C5 · 100% progress / first handover"), ("s", "Masa pemeliharaan", "Maintenance period"),
         ("pay", "Termin K6 · Retensi saat serah terima akhir (FHO)", "Payment C6 · Retention at final handover (FHO)")]
    road = [("Konsultasi", "Consultation", "Catatan kebutuhan awal dan perkiraan anggaran", "Initial needs notes and budget range", "1 hari", "1 day"),
            ("Survei &amp; brief", "Survey &amp; brief", "Hasil ukur lahan dan dokumen brief", "Site measurements and brief document", "1–2 minggu", "1–2 weeks"),
            ("Konsep", "Concept", "Denah awal, mood board, model 3D", "Draft plans, mood board, 3D model", "3–4 minggu", "3–4 weeks"),
            ("Desain detail + RAB", "Detailed design + cost plan", "Gambar kerja (DED), RAB, RKS", "Working drawings (DED), cost plan, specification", "4–8 minggu", "4–8 weeks"),
            ("Perizinan", "Permits", "PBG dan dokumen pendukung", "Building permit (PBG) and supporting documents", "4–12 minggu", "4–12 weeks"),
            ("Konstruksi", "Construction", "Laporan progres mingguan dan foto lapangan", "Weekly progress reports and site photos", "6–14 bulan", "6–14 months"),
            ("Serah terima &amp; pemeliharaan", "Handover &amp; maintenance", "BAST, gambar terbangun, garansi pemeliharaan", "Handover certificate, as-built drawings, maintenance warranty", "3–6 bulan", "3–6 months")]
    road_html = "\n".join(f'''          <li>
            <h3>{r[i]}</h3>
            <p><span class="label">{"Yang Anda dapat" if L else "What you get"}</span>{r[2 + i]}</p>
            <p><span class="label">{"Perkiraan durasi" if L else "Estimated duration"}</span>{r[4 + i]}</p>
          </li>''' for r in road)
    faq_html = "\n".join(f'''          <details>
            <summary>{q[i][0]}</summary>
            <p>{q[i][1]}</p>
          </details>''' for q in PROCESS["faq"])
    faq_ld = {"@context": "https://schema.org", "@type": "FAQPage",
              "mainEntity": [{"@type": "Question", "name": plain(q[i][0]), "acceptedAnswer": {"@type": "Answer", "text": plain(q[i][1])}} for q in PROCESS["faq"]]}
    howto = {"@context": "https://schema.org", "@type": "HowTo", "name": "Proses Design & Build doing architecture" if L else "doing architecture Design & Build process",
             "step": [{"@type": "HowToStep", "position": k + 1, "name": plain(r[i]), "text": plain(r[2 + i])} for k, r in enumerate(road)]}
    body = f'''    <section class="page-hero">
      <div class="container">
        <p class="eyebrow">{"Proses" if L else "Process"}</p>
        <h1>{"Design &amp; Build satu pintu" if L else "Design &amp; Build under one roof"}</h1>
        <p class="lead">{PROCESS["lead"][i]}</p>
        <p class="prose">{PROCESS["intro"][i]}</p>
      </div>
    </section>

    <section class="section--tight" aria-labelledby="layanan">
      <div class="container">
        <h2 id="layanan">{"Dua cara bekerja dengan kami" if L else "Two ways to work with us"}</h2>
        <div class="services">
          <article class="service">
            <p class="eyebrow">{"Opsi A" if L else "Option A"}</p>
            <h3>{"Desain saja" if L else "Design only"}</h3>
            <p>{PROCESS["opt_a"][i]}</p>
            <ol class="timeline">
{tl(A)}
            </ol>
          </article>
          <article class="service service--featured">
            <p class="eyebrow">{"Opsi B · Disarankan" if L else "Option B · Recommended"}</p>
            <h3>Design &amp; Build</h3>
            <p>{PROCESS["opt_b"][i]}</p>
            <ol class="timeline">
{tl(B)}
            </ol>
          </article>
        </div>
        <p class="legend"><span>{"Tahap kerja" if L else "Work stage"}</span><span class="legend-pay">{"Titik pembayaran (termin)" if L else "Payment point"}</span></p>
      </div>
    </section>

    <section class="section" aria-labelledby="peta">
      <div class="container">
        <h2 id="peta">{"Peta tahapan" if L else "Step by step"}</h2>
        <ol class="roadmap">
{road_html}
        </ol>
      </div>
    </section>

    <section class="section section--surface" aria-labelledby="biaya">
      <div class="container">
        <h2 id="biaya">{"Kisaran biaya" if L else "Indicative fees"}</h2>
        <div class="grid">
          <div class="price span-6"><span>{"Desain" if L else "Design"}</span><strong>{"mulai Rp X/m²" if L else "from Rp X/m²"}</strong><p>{PROCESS["price_a"][i]}</p></div>
          <div class="price span-6"><span>Design &amp; Build</span><strong>{"mulai Rp Y/m²" if L else "from Rp Y/m²"}</strong><p>{PROCESS["price_b"][i]}</p></div>
        </div>
      </div>
    </section>

    <section class="section" aria-labelledby="faq">
      <div class="container">
        <h2 id="faq">{"Pertanyaan yang sering diajukan" if L else "Frequently asked questions"}</h2>
        <div class="faq">
{faq_html}
        </div>
        <p style="margin-top:var(--s4)"><a class="btn btn--primary" href="{rel(d, PAIRS["contact"][i])}">{"Mulai brief proyek" if L else "Start a project brief"}</a></p>
      </div>
    </section>'''
    title = "Proses Design &amp; Build satu pintu: tahapan, termin, biaya — doing architecture" if L else "Design &amp; Build process: stages, payments, fees — doing architecture"
    desc = ("Cara kerja Design &amp; Build satu pintu di doing architecture: tahapan, termin pembayaran, durasi, kisaran biaya per m², dan FAQ."
            if L else "How Design &amp; Build works at doing architecture: stages, payment schedule, durations, fees per m² and FAQ.")
    bc = [(T[lang]["home_label"], PAIRS["home"][i]), ("Proses" if L else "Process", path)]
    write(path, page(lang, path, title, desc, body, current=path, alt_path=PAIRS["process"][1 - i], ld=(breadcrumb_ld(bc), faq_ld, howto)))

# ------------------------------------------------------------------ STUDIO
def studio(lang):
    L = lang == "id"; i = 0 if L else 1
    path = PAIRS["studio"][i]; d = path.count("/")
    parts_html = "\n".join(f'          <li><h3>{p[i][0]}</h3><p>{p[i][1]}</p></li>' for p in STUDIO["parts"])
    alts = [("potret kepala desain dan riset", "portrait of the head of design and research"), ("potret kepala kontraktor dan bisnis", "portrait of the head of construction and business")]
    names = ["Bonaventura", "Radya Adyatma"]
    team_html = "\n".join(f'''          <article class="team-card">
            {img(d, "1x1", alts[k][i], lang=lang)}
            <h3>{names[k]}</h3>
            <p class="role">{t[i][0]}</p>
            <p class="team-card__bio">{t[i][1]}</p>
          </article>''' for k, t in enumerate(STUDIO["team"]))
    vals_html = "\n".join(f'          <li><h3>{v[i][0]}</h3><p>{v[i][1]}</p></li>' for v in STUDIO["values"])
    body = f'''    <section class="page-hero">
      <div class="container">
        <p class="eyebrow">Studio</p>
        <h1>{STUDIO["h1"][i]}</h1>
        <p class="lead">{STUDIO["lead"][i]}</p>
      </div>
    </section>
    <section class="section--tight" aria-labelledby="nama">
      <div class="container">
        <h2 id="nama">{"Arti nama Do/ing" if L else "What Do/ing means"}</h2>
        <ul class="values">
{parts_html}
        </ul>
      </div>
    </section>
    <section class="section" aria-labelledby="pendekatan">
      <div class="container grid">
        <div class="span-5"><h2 id="pendekatan">{"Pendekatan kerja" if L else "How we work"}</h2></div>
        <div class="span-7"><p>{STUDIO["approach"][0][i]}</p><p>{STUDIO["approach"][1][i]}</p></div>
      </div>
    </section>
    <section class="section section--surface" aria-labelledby="tim">
      <div class="container">
        <h2 id="tim">{"Tim kami" if L else "Our team"}</h2>
        <p class="muted" style="margin-bottom:var(--s4)">{"Klik foto atau profil anggota tim untuk membaca ringkasan pengalaman." if L else "Click any team member to view their quick resume."}</p>
        <div class="team-grid" data-team-grid data-root="{"" if d == 0 else "../" * d}">
{team_html}
        </div>
      </div>
    </section>
    <section class="section" aria-labelledby="nilai">
      <div class="container">
        <h2 id="nilai">{"Nilai studio" if L else "Studio values"}</h2>
        <ul class="values">
{vals_html}
        </ul>
      </div>
    </section>
    <section class="section--tight" aria-labelledby="liputan" style="padding-bottom:var(--s12)">
      <div class="container">
        <h2 id="liputan">{"Pernah diliput di" if L else "As featured in"}</h2>
        <ul class="press"><li>Media Lorem</li><li>Ipsum Daily</li><li>Dolor Magazine</li><li>Amet TV</li></ul>
      </div>
    </section>'''
    title = "Tentang doing architecture (Do/ing Architecture) — studio Design &amp; Build Jakarta" if L else "About doing architecture (Do/ing Architecture) — Design &amp; Build studio, Jakarta"
    desc = ("Profil doing architecture: arti nama Do/ing, pendekatan kerja, tim, dan nilai studio Design &amp; Build di Jakarta Selatan."
            if L else "About doing architecture: what Do/ing means, how we work, our team and values as a Design &amp; Build studio in South Jakarta.")
    bc = [(T[lang]["home_label"], PAIRS["home"][i]), ("Studio", path)]
    about = {"@context": "https://schema.org", "@type": "AboutPage", "url": SITE + "/" + path, "inLanguage": lang, "about": {"@id": ORG_ID}, "name": plain(title)}
    team_scripts = (f'  <script src="{rel(d, "assets/data/team.js")}" defer></script>\n'
                    f'  <script src="{rel(d, "assets/js/team.js")}?v={V}" defer></script>\n')
    write(path, page(lang, path, title, desc, body, current=path, alt_path=PAIRS["studio"][1 - i], ld=(breadcrumb_ld(bc), about, org_ld(lang)), extra_scripts=team_scripts))

# ------------------------------------------------------------------ JURNAL
def art_card(d, lang, a):
    L = lang == "id"; i = 0 if L else 1
    return f'''<article class="card card--article">
            {img(d, "3x2", a["alt"][i], lang=lang)}
            <p class="card__meta"><time datetime="{a["date"]}">{fmt_date(a["date"], lang)}</time> · {a["cat"][i]}</p>
            <h2 style="font-size:24px"><a class="card__link" href="{rel(d, art_path(lang, a))}">{a["title"][i]}</a></h2>
            <p>{a["summary"][i]}</p>
          </article>'''

def journal(lang):
    L = lang == "id"; i = 0 if L else 1
    path = PAIRS["journal"][i]; d = path.count("/")
    cards = "\n".join(art_card(d, lang, a) for a in ARTICLES)
    body = f'''    <section class="page-hero">
      <div class="container">
        <p class="eyebrow">{"Jurnal" if L else "Journal"}</p>
        <h1>{"Catatan dari studio dan lapangan" if L else "Notes from the studio and the site"}</h1>
        <p class="lead">{"Panduan membangun, catatan lapangan, dan riset kecil dari proyek-proyek kami." if L else "Building guides, site notes and small research from our projects."}</p>
      </div>
    </section>
    <section class="section--tight" style="padding-bottom:var(--s12)" aria-label="{"Daftar artikel" if L else "Articles"}">
      <div class="container">
        <div class="cards cards--2">
          {cards}
        </div>
      </div>
    </section>'''
    title = "Jurnal: panduan membangun &amp; catatan lapangan — doing architecture" if L else "Journal: building guides &amp; site notes — doing architecture"
    desc = ("Artikel panduan membangun rumah, catatan lapangan, dan riset desain dari doing architecture."
            if L else "House-building guides, site notes and design research from doing architecture.")
    bc = [(T[lang]["home_label"], PAIRS["home"][i]), ("Jurnal" if L else "Journal", path)]
    write(path, page(lang, path, title, desc, body, current=path, alt_path=PAIRS["journal"][1 - i], ld=(breadcrumb_ld(bc),)))

def article(lang, a):
    L = lang == "id"; i = 0 if L else 1
    path = art_path(lang, a); d = path.count("/")
    other = [x for x in ARTICLES if x is not a]
    parts = []
    for blk in a["body"]:
        kind = blk[0]; txt = blk[1 + i]
        if kind == "lead": parts.append(f'          <p class="lead">{txt}</p>')
        elif kind == "h2": parts.append(f'          <h2>{txt}</h2>')
        elif kind == "p": parts.append(f'          <p>{txt}</p>')
        elif kind == "quote": parts.append(f'          <blockquote class="pullquote"><p>“{txt}”</p></blockquote>')
        elif kind == "img": parts.append(f'          <figure>{img(d, "3x2", txt, lang=lang)}<figcaption>{txt[0].upper() + txt[1:]}.</figcaption></figure>')
    bc = [(T[lang]["home_label"], PAIRS["home"][i]), ("Jurnal" if L else "Journal", PAIRS["journal"][i]), (a["title"][i], path)]
    art_ld = {"@context": "https://schema.org", "@type": "Article", "headline": plain(a["title"][i]), "datePublished": a["date"], "dateModified": a["date"],
              "author": {"@id": ORG_ID, "@type": "Organization", "name": "doing architecture"}, "publisher": {"@id": ORG_ID},
              "image": SITE + "/assets/img/og-default.png", "inLanguage": lang, "articleSection": plain(a["cat"][i]),
              "description": plain(a["summary"][i]), "mainEntityOfPage": SITE + "/" + path}
    body = f'''    <article>
      <header class="page-hero" style="padding-bottom:var(--s3)">
        <div class="container prose">
          {crumbs_html(d, lang, bc)}
          <p class="eyebrow">{a["cat"][i]}</p>
          <h1 style="font-size:clamp(32px,4vw,52px)">{a["title"][i]}</h1>
          <p class="article-meta"><time datetime="{a["date"]}">{fmt_date(a["date"], lang)}</time><span>{"Oleh" if L else "By"} {a["author"][i]}</span></p>
        </div>
      </header>
      <div class="container">{img(d, "16x9", a["alt"][i], lazy=False, lang=lang)}</div>
      <div class="container section--tight">
        <div class="prose">
{chr(10).join(parts)}
        </div>
      </div>
    </article>
    <section class="section section--surface" aria-labelledby="lain">
      <div class="container">
        <h2 id="lain">{"Artikel lain" if L else "More articles"}</h2>
        <div class="cards cards--2">
          {"".join(art_card(d, lang, x) for x in other)}
        </div>
      </div>
    </section>'''
    title = f"{a['title'][i]} — doing architecture"
    desc = trim_desc(a["summary"][i], 155)
    alt_lang = "en" if L else "id"
    write(path, page(lang, path, title, desc, body, current=PAIRS["journal"][i], alt_path=art_path(alt_lang, a), og_type="article", ld=(breadcrumb_ld(bc), art_ld)))

# ------------------------------------------------------------------ KONTAK
def contact(lang):
    L = lang == "id"; i = 0 if L else 1
    path = PAIRS["contact"][i]; d = path.count("/")
    body = f'''    <section class="page-hero">
      <div class="container">
        <p class="eyebrow">{"Kontak" if L else "Contact"}</p>
        <h1>{"Ceritakan rencana Anda" if L else "Tell us your plans"}</h1>
        <p class="lead">{CONTACT["lead"][i]}</p>
        <a class="btn btn--primary btn--lg" href="{wa(T[lang]["wa_msg"])}">{"Chat WhatsApp sekarang" if L else "Chat on WhatsApp now"}</a>
      </div>
    </section>
    <section class="section--tight" aria-labelledby="info">
      <div class="container grid">
        <div class="span-5">
          <h2 id="info">{"Info studio" if L else "Studio details"}</h2>
          <dl class="contact-list">
            <dt>Email</dt><dd><a href="mailto:{EMAIL}">{EMAIL}</a></dd>
            <dt>{"Telepon" if L else "Phone"}</dt><dd><a href="tel:{PHONE.replace(" ", "")}">{PHONE}</a></dd>
            <dt>WhatsApp</dt><dd>{WA_DISPLAY}</dd>
            <dt>{"Alamat" if L else "Address"}</dt><dd>{T[lang]["address"]}</dd>
            <dt>{"Jam kerja" if L else "Office hours"}</dt><dd>{T[lang]["hours"]}</dd>
            <dt>{"Area layanan" if L else "Service area"}</dt><dd>Jakarta, Bogor, Depok, Tangerang, Bekasi</dd>
          </dl>
        </div>
        <div class="span-7 map-box">
          {img(d, "16x9", "peta lokasi studio" if L else "map of studio location", prefix="Peta placeholder" if L else "Map placeholder")}
        </div>
      </div>
    </section>
    <section class="section" aria-labelledby="brief">
      <div class="container grid">
        <div class="span-4">
          <h2 id="brief">{"Form brief proyek" if L else "Project brief form"}</h2>
          <p>{CONTACT["brief"][i]}</p>
        </div>
        <div class="span-8">
          {brief_form(d, lang, full=True)}
        </div>
      </div>
    </section>'''
    title = "Kontak &amp; brief proyek — doing architecture, Jakarta Selatan" if L else "Contact &amp; project brief — doing architecture, South Jakarta"
    desc = ("Hubungi doing architecture lewat WhatsApp, email, atau form brief proyek. Studio Design &amp; Build di Kebayoran Baru, Jakarta Selatan."
            if L else "Contact doing architecture via WhatsApp, email or the project brief form. Design &amp; Build studio in Kebayoran Baru, South Jakarta.")
    bc = [(T[lang]["home_label"], PAIRS["home"][i]), ("Kontak" if L else "Contact", path)]
    cp = {"@context": "https://schema.org", "@type": "ContactPage", "url": SITE + "/" + path, "inLanguage": lang, "about": {"@id": ORG_ID}}
    write(path, page(lang, path, title, desc, body, current=path, alt_path=PAIRS["contact"][1 - i], ld=(breadcrumb_ld(bc), cp)))

def thanks(lang):
    L = lang == "id"; i = 0 if L else 1
    path = PAIRS["thanks"][i]; d = path.count("/")
    body = f'''    <section class="section notfound">
      <div class="container">
        <p class="eyebrow">{"Brief terkirim" if L else "Brief sent"}</p>
        <h1>{"Terima kasih." if L else "Thank you."}</h1>
        <p class="lead">{"Brief Anda sudah kami terima. Kami akan menghubungi Anda lewat WhatsApp di hari kerja." if L else "We have received your brief and will contact you on WhatsApp within working hours."}</p>
        <div class="btn-row">
          <a class="btn btn--primary" href="{wa(T[lang]["wa_msg"])}">{"Lanjut chat WhatsApp" if L else "Continue on WhatsApp"}</a>
          <a class="btn" href="{rel(d, PAIRS["projects"][i])}">{"Lihat proyek" if L else "View projects"}</a>
        </div>
      </div>
    </section>'''
    write(path, page(lang, path, "Terima kasih — doing architecture" if L else "Thank you — doing architecture",
                     "Brief proyek terkirim." if L else "Project brief sent.", body, alt_path=PAIRS["thanks"][1 - i], robots="noindex, follow"))

# ------------------------------------------------------------------ 404
def notfound():
    html_404 = f'''<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>Halaman tidak ditemukan — doing architecture</title>
  <meta name="description" content="Halaman yang Anda cari tidak ditemukan. Kembali ke beranda atau lihat proyek doing architecture.">
  <meta name="robots" content="noindex">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/assets/css/site.css?v={V}">
</head>
<body>
  <a class="skip-link" href="#isi">Langsung ke isi</a>
  <header class="site-header">
    <div class="container site-header__inner">
      <a class="logo" href="/"><img src="/assets/img/logo.svg" alt="do/ing architecture" width="190" height="26"></a>
      <nav aria-label="Menu utama"><a href="/proyek/">Proyek</a> · <a href="/kontak/">Kontak</a></nav>
    </div>
  </header>
  <main id="isi" class="notfound">
    <div class="container">
      <p class="eyebrow">404</p>
      <h1>Halaman tidak ditemukan.</h1>
      <p class="lead">Mungkin alamatnya berubah atau salah ketik. <span lang="en">Page not found.</span></p>
      <div class="btn-row">
        <a class="btn btn--primary" href="/">Ke Beranda</a>
        <a class="btn" href="/proyek/">Lihat Proyek</a>
        <a class="btn" href="/en/" lang="en">English</a>
      </div>
    </div>
  </main>
  <footer class="site-footer"><div class="container"><p>© 2026 doing architecture</p></div></footer>
</body>
</html>
'''
    write("404.html", html_404)

# ------------------------------------------------------------------ SSG Templates & CMS Data Helpers
def _ssg_template(lang):
    t = T[lang]
    L = lang == "id"
    i = 0 if L else 1
    nav = "\n".join(
        f'        <li><a href="{{{{BASE_PATH}}}}{href}">{label}</a></li>'
        for label, href in t["nav"])
    lang_links = (
        f'<a href="{{{{BASE_PATH}}}}" hreflang="id" lang="id"{AC_TRUE if L else ""}>ID</a>'
        f'<a href="{{{{BASE_PATH}}}}en/" hreflang="en" lang="en"{AC_TRUE if not L else ""}>EN</a>')
    footer_nav = "\n".join(f'            <li><a href="{{{{BASE_PATH}}}}{href}">{label}</a></li>' for label, href in t["nav"])
    footer_svc = "\n".join(f'            <li><a href="{{{{BASE_PATH}}}}{svc_path(lang, s)}">{s["name"][i]}</a></li>' for s in SERVICES)
    return f'''<!DOCTYPE html>
<html lang="{lang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>{{{{TITLE}}}}</title>
  <meta name="description" content="{{{{DESCRIPTION}}}}">
  <meta name="robots" content="index, follow, max-image-preview:large">
  <meta name="author" content="doing architecture">
  <meta name="geo.region" content="ID-JK">
  <meta name="geo.placename" content="Jakarta Selatan">
  <link rel="canonical" href="{{{{CANONICAL}}}}">
{{{{HREFLANG_LINKS}}}}
  <meta property="og:type" content="article">
  <meta property="og:site_name" content="doing architecture">
  <meta property="og:locale" content="{"id_ID" if L else "en_US"}">
  <meta property="og:locale:alternate" content="{"en_US" if L else "id_ID"}">
  <meta property="og:title" content="{{{{OG_TITLE}}}}">
  <meta property="og:description" content="{{{{OG_DESCRIPTION}}}}">
  <meta property="og:url" content="{{{{OG_URL}}}}">
  <meta property="og:image" content="{{{{OG_IMAGE}}}}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="doing architecture — Design &amp; Build Jakarta">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="{{{{OG_TITLE}}}}">
  <meta name="twitter:description" content="{{{{OG_DESCRIPTION}}}}">
  <meta name="twitter:image" content="{{{{TWITTER_IMAGE}}}}">
  <link rel="icon" href="{{{{BASE_PATH}}}}favicon.svg" type="image/svg+xml">
  <link rel="apple-touch-icon" href="{{{{BASE_PATH}}}}assets/img/apple-touch-icon.png">
  <link rel="manifest" href="{{{{BASE_PATH}}}}site.webmanifest">
  <meta name="theme-color" content="#ffffff">
  <meta name="format-detection" content="telephone=no">
  <link rel="stylesheet" href="{{{{BASE_PATH}}}}assets/css/site.css?v={V}">
  <script type="application/ld+json">
{{{{SCHEMA_JSON}}}}
  </script>
</head>
<body>
  <a class="skip-link" href="#isi">{t["skip"]}</a>

  <header class="site-header">
    <div class="container site-header__inner">
      <a class="logo" href="{{{{BASE_PATH}}}}{t["home"]}"><img src="{{{{BASE_PATH}}}}assets/img/logo.svg" alt="do/ing architecture" width="190" height="26"></a>
      <nav class="nav" id="site-nav" aria-label="{t["nav_label"]}">
        <ul>
{nav}
        </ul>
      </nav>
      <div class="header-tools">
        <div class="lang-switch" role="group" aria-label="{t["lang_label"]}">{lang_links}</div>
        <button class="menu-toggle" type="button" aria-expanded="false" aria-controls="site-nav">{t["menu"]}</button>
      </div>
    </div>
  </header>

  <main id="isi">
{{{{MAIN_HTML}}}}
  </main>

  <footer class="site-footer">
    <div class="container">
      <div class="grid">
        <div class="span-3">
          <p class="logo"><img src="{{{{BASE_PATH}}}}assets/img/logo.svg" alt="do/ing architecture" width="190" height="26" loading="lazy"></p>
          <p>{t["tagline"]}</p>
        </div>
        <div class="span-3">
          <h2>{t["f_contact"]}</h2>
          <address>
            {t["address"]}<br><br>
            <a href="mailto:{EMAIL}">{EMAIL}</a><br>
            <a href="tel:{PHONE.replace(" ", "")}">{PHONE}</a><br>
            WhatsApp: {WA_DISPLAY}
          </address>
        </div>
        <div class="span-2">
          <h2>{t["f_services"]}</h2>
          <ul>
{footer_svc}
          </ul>
        </div>
        <div class="span-2">
          <h2>{t["f_nav"]}</h2>
          <ul>
{footer_nav}
          </ul>
        </div>
        <div class="span-2">
          <h2>{t["f_social"]}</h2>
          <ul>
            <li><a href="#">Instagram</a></li>
            <li><a href="#">LinkedIn</a></li>
            <li><a href="#">Google Maps</a></li>
          </ul>
        </div>
      </div>
      <div class="footer-bottom">
        <p>© <span class="js-year">2026</span> doing architecture (Do/ing Architecture). {t["rights"]}</p>
        <p><a href="{{{{BASE_PATH}}}}portal/">{t["login"]}</a></p>
      </div>
    </div>
  </footer>

  <a class="wa-float" href="{wa(t["wa_msg"])}" aria-label="{t["wa_float_label"]}">{WA_ICON}<span>{t["wa_float"]}</span></a>
  <script src="{{{{BASE_PATH}}}}assets/js/site.js?v={V}" defer></script>
</body>
</html>
'''

def _base_sitemap_entries():
    entries = []
    for k, (pid, pen) in PAIRS.items():
        if k == "thanks":
            continue
        prio = "1.0" if pid == "" else ("0.9" if k in ("services", "process") else "0.7")
        entries.append({"id": pid, "en": pen, "lastmod": TODAY, "priority": prio})
    for p in PROJECTS:
        if p.get("slug"):
            entries.append({"id": proj_path("id", p["slug"]), "en": proj_path("en", p["slug"]), "lastmod": TODAY, "priority": "0.7"})
    for s in SERVICES:
        entries.append({"id": svc_path("id", s), "en": svc_path("en", s), "lastmod": TODAY, "priority": "0.9"})
    for a in ARTICLES:
        d_str = str(a.get("date") or "")
        lm = d_str if re.match(r"^\d{4}-\d{2}-\d{2}$", d_str) else TODAY
        entries.append({"id": art_path("id", a), "en": art_path("en", a), "lastmod": lm, "priority": "0.7"})
    return entries

def export_templates():
    tdir = os.path.join(OUT, "_templates")
    os.makedirs(tdir, exist_ok=True)
    tpls = {}
    for lang in ("id", "en"):
        content = _ssg_template(lang)
        tpls[lang] = content
        with open(os.path.join(tdir, f"public_{lang}.html"), "w", encoding="utf-8") as f:
            f.write(content)
    base_entries = _base_sitemap_entries()
    with open(os.path.join(tdir, "sitemap_base.json"), "w", encoding="utf-8") as f:
        json.dump(base_entries, f, ensure_ascii=False, indent=2)
        f.write("\n")
    return tpls, base_entries

def read_js_array(rel_path, var_name):
    full = os.path.join(OUT, rel_path)
    if not os.path.exists(full):
        return []
    try:
        txt = open(full, encoding="utf-8").read()
        m = re.search(rf"window\.{re.escape(var_name)}\s*=\s*", txt)
        if not m:
            return []
        val, _ = json.JSONDecoder().raw_decode(txt, m.end())
        return val if isinstance(val, list) else []
    except Exception:
        return []

def _safe_slug(raw):
    s = re.sub(r"[^a-z0-9-]+", "-", str(raw or "").lower()).strip("-")
    return s[:60].strip("-")

def _valid_date(raw, fallback=None):
    d = str(raw or "")[:10]
    return d if re.match(r"^\d{4}-\d{2}-\d{2}$", d) else (fallback or TODAY)

def _safe_http_or_rel_img(u):
    u = str(u or "").strip()
    if re.match(r"^https?://[^\s\"'<>]+$", u, re.I):
        return u
    if re.match(r"^/(?!/)[^\s\"'<>]*$", u):
        return u
    if re.match(r"^data:image/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$", u):
        return u
    return ""

def _safe_href(u):
    u = str(u or "").strip()
    if re.match(r"^https?://[^\s\"'<>]+$", u, re.I):
        return u
    return ""

def _render_blocks_html(blocks):
    parts = []
    words = 0
    for b in (blocks or []):
        if not isinstance(b, dict):
            continue
        k = b.get("k")
        if k == "p":
            runs_html = []
            txt_acc = []
            for r in (b.get("runs") or []):
                if not isinstance(r, dict) or not isinstance(r.get("x"), str):
                    continue
                txt_acc.append(r["x"])
                segs = r["x"].split("\n")
                seg_out = []
                for idx, seg in enumerate(segs):
                    if idx:
                        seg_out.append("<br>")
                    if not seg:
                        continue
                    node = html.escape(seg)
                    if r.get("i"):
                        node = f"<em>{node}</em>"
                    if r.get("b"):
                        node = f"<strong>{node}</strong>"
                    href = _safe_href(r.get("a"))
                    if href:
                        node = f'<a href="{html.escape(href, quote=True)}" rel="noopener noreferrer" target="_blank">{node}</a>'
                    seg_out.append(node)
                runs_html.append("".join(seg_out))
            joined = "".join(txt_acc).strip()
            if joined:
                parts.append(f"          <p>{''.join(runs_html)}</p>")
                words += len(joined.split())
        elif k == "h":
            t = str(b.get("text") or "").strip()
            if t:
                parts.append(f"          <h2>{html.escape(t)}</h2>")
                words += len(t.split())
        elif k == "q":
            t = str(b.get("text") or "").strip()
            if t:
                parts.append(f'          <blockquote class="pullquote">{html.escape(t)}</blockquote>')
                words += len(t.split())
        elif k == "ul":
            items = [str(x).strip() for x in (b.get("items") or []) if isinstance(x, str) and x.strip()]
            if items:
                lis = "".join(f"<li>{html.escape(x)}</li>" for x in items)
                parts.append(f"          <ul>{lis}</ul>")
                words += sum(len(x.split()) for x in items)
        elif k == "img":
            src = _safe_http_or_rel_img(b.get("src"))
            if src:
                alt = html.escape(str(b.get("alt") or b.get("cap") or ""), quote=True)
                attrs = [f'src="{html.escape(src, quote=True)}"', f'alt="{alt}"', 'loading="lazy"', 'decoding="async"']
                if isinstance(b.get("width"), int) and b["width"] > 0:
                    attrs.append(f'width="{b["width"]}"')
                if isinstance(b.get("height"), int) and b["height"] > 0:
                    attrs.append(f'height="{b["height"]}"')
                if isinstance(b.get("srcset"), str) and b["srcset"].strip():
                    attrs.append(f'srcset="{html.escape(b["srcset"].strip(), quote=True)}"')
                if isinstance(b.get("sizes"), str) and b["sizes"].strip():
                    attrs.append(f'sizes="{html.escape(b["sizes"].strip(), quote=True)}"')
                cap = str(b.get("cap") or "").strip()
                cap_html = f"<figcaption>{html.escape(cap)}</figcaption>" if cap else ""
                parts.append(f'          <figure class="story__figure"><img {" ".join(attrs)}>{cap_html}</figure>')
                words += len(cap.split())
    return "\n".join(parts), max(1, round(words / 200))

def render_cms_pages(tpls):
    static_proj = {p["slug"] for p in PROJECTS if p.get("slug")}
    static_art = {a["slug"] for a in ARTICLES}

    def render_one(kind, item, lang, id_path, en_path):
        L = lang == "id"
        path = id_path if L else en_path
        depth = path.count("/")
        base_path = "../" * depth
        tmap = item.get("t") if isinstance(item.get("t"), dict) else {}
        loc_block = tmap.get(lang) if isinstance(tmap.get(lang), dict) and str(tmap[lang].get("title") or "").strip() else (tmap.get("id") or {})
        title_raw = str(loc_block.get("title") or "").strip()
        if not title_raw:
            return
        sub_raw = str(loc_block.get("sub") or "").strip()
        sum_raw = str(loc_block.get("summary") or "").strip()
        desc = trim_desc(sum_raw or sub_raw or title_raw, 155)
        full_title = html.escape(f"{title_raw} — doing architecture", quote=True)
        canon = f"{SITE}/{path}"
        hreflangs = "\n".join([
            f'  <link rel="alternate" hreflang="id" href="{SITE}/{id_path}">',
            f'  <link rel="alternate" hreflang="en" href="{SITE}/{en_path}">',
            f'  <link rel="alternate" hreflang="x-default" href="{SITE}/{id_path}">',
        ])
        body_html, mins = _render_blocks_html(loc_block.get("blocks"))
        date_iso = _valid_date(item.get("publishedAt") or item.get("updated"))
        date_disp = fmt_date(date_iso, lang) if date_iso else ""
        cover = _safe_http_or_rel_img(item.get("cover"))
        og_img = f"{SITE}{cover}" if cover.startswith("/") else (cover if cover.startswith("http") else f"{SITE}/assets/img/og-default.png")
        cover_html = ""
        if cover:
            c_attrs = [f'src="{html.escape(cover, quote=True)}"', f'alt="{html.escape(title_raw, quote=True)}"', 'decoding="async"']
            if isinstance(item.get("coverWidth"), int) and item["coverWidth"] > 0:
                c_attrs.append(f'width="{item["coverWidth"]}"')
            if isinstance(item.get("coverHeight"), int) and item["coverHeight"] > 0:
                c_attrs.append(f'height="{item["coverHeight"]}"')
            if isinstance(item.get("coverSrcset"), str) and item["coverSrcset"].strip():
                c_attrs.append(f'srcset="{html.escape(item["coverSrcset"].strip(), quote=True)}"')
            if isinstance(item.get("coverSizes"), str) and item["coverSizes"].strip():
                c_attrs.append(f'sizes="{html.escape(item["coverSizes"].strip(), quote=True)}"')
            cover_html = f'      <figure class="story__cover"><img {" ".join(c_attrs)}></figure>\n'
        if kind == "portfolio":
            home_lbl = "Beranda" if L else "Home"
            list_lbl = "Proyek" if L else "Projects"
            list_href = base_path + ("proyek/" if L else "en/projects/")
            eyebrow = " · ".join([x for x in [TIPE[lang].get(item.get("type", ""), ""), str(item.get("location") or "").strip()] if x])
            meta_line = " · ".join([x for x in ["doing architecture", date_disp, f"{mins} {'mnt baca' if L else 'min read'}"] if x])
            facts = []
            if str(item.get("location") or "").strip():
                facts.append(("Lokasi" if L else "Location", str(item["location"]).strip()))
            if str(item.get("year") or "").strip():
                facts.append(("Tahun" if L else "Year", str(item["year"]).strip()))
            area = re.sub(r"\s*m(2|²)?\s*$", "", str(item.get("area") or ""), flags=re.I).strip()
            if area:
                facts.append(("Luas" if L else "Area", f"{area} m²"))
            if TIPE[lang].get(item.get("type", "")):
                facts.append(("Tipe" if L else "Type", TIPE[lang][item["type"]]))
            if LINGKUP[lang].get(item.get("scope", "")):
                facts.append(("Lingkup" if L else "Scope", plain(LINGKUP[lang][item["scope"]])))
            facts_html = ""
            if facts:
                facts_html = "      <dl class=\"story__facts\">\n" + "\n".join(
                    f"        <div><dt>{html.escape(k)}</dt><dd>{html.escape(v)}</dd></div>" for k, v in facts
                ) + "\n      </dl>\n"
            cta_h = "Punya rencana serupa?" if L else "Planning something similar?"
            cta_p = "Ceritakan kebutuhan Anda, kami bantu mulai dari sketsa pertama." if L else "Tell us what you need and we will help from the very first sketch."
            back_lbl = "← Semua proyek" if L else "← All projects"
            schema_obj = [
                breadcrumb_ld([(home_lbl, PAIRS["home"][0 if L else 1]), (list_lbl, PAIRS["projects"][0 if L else 1]), (title_raw, path)]),
                {"@context": "https://schema.org", "@type": "CreativeWork", "name": title_raw, "url": canon, "inLanguage": lang, "image": og_img, "creator": {"@id": ORG_ID}}
            ]
        else:
            home_lbl = "Beranda" if L else "Home"
            list_lbl = "Jurnal" if L else "Journal"
            list_href = base_path + ("jurnal/" if L else "en/journal/")
            cats = {"id": {"panduan": "Panduan", "lapangan": "Catatan lapangan", "riset": "Riset"},
                    "en": {"panduan": "Guide", "lapangan": "Site notes", "riset": "Research"}}
            eyebrow = cats[lang].get(item.get("category", ""), list_lbl)
            meta_line = " · ".join([x for x in ["Oleh tim doing architecture" if L else "By the doing architecture team", date_disp, f"{mins} {'mnt baca' if L else 'min read'}"] if x])
            facts_html = ""
            cta_h = "Punya rencana membangun?" if L else "Planning to build?"
            cta_p = "Ceritakan kebutuhan Anda, kami bantu mulai dari sketsa pertama." if L else "Tell us what you need and we will help from the very first sketch."
            back_lbl = "← Semua artikel" if L else "← All articles"
            schema_obj = [
                breadcrumb_ld([(home_lbl, PAIRS["home"][0 if L else 1]), (list_lbl, PAIRS["journal"][0 if L else 1]), (title_raw, path)]),
                {"@context": "https://schema.org", "@type": "Article", "headline": title_raw, "datePublished": date_iso, "dateModified": _valid_date(item.get("updated"), date_iso),
                 "image": og_img, "inLanguage": lang, "author": {"@id": ORG_ID, "@type": "Organization", "name": "doing architecture"}, "publisher": {"@id": ORG_ID}, "mainEntityOfPage": canon}
            ]
        cta_btn = "Diskusikan proyek" if L else "Discuss your project"
        contact_href = base_path + PAIRS["contact"][0 if L else 1]
        sub_html = f'      <p class="story__sub">{html.escape(sub_raw)}</p>\n' if sub_raw else ""
        ey_html = f'      <p class="eyebrow">{html.escape(eyebrow)}</p>\n' if eyebrow else ""
        main_html = (
            f'    <div class="container"><article class="story">\n'
            f'      <nav class="breadcrumb" aria-label="{"Jejak navigasi" if L else "Breadcrumb"}"><ol>'
            f'<li><a href="{base_path}{PAIRS["home"][0 if L else 1]}">{home_lbl}</a></li>'
            f'<li><a href="{list_href}">{list_lbl}</a></li>'
            f'<li aria-current="page">{html.escape(title_raw)}</li></ol></nav>\n'
            f'{ey_html}'
            f'      <h1 class="story__title">{html.escape(title_raw)}</h1>\n'
            f'{sub_html}'
            f'      <p class="story__meta">{html.escape(meta_line)}</p>\n'
            f'{cover_html}'
            f'      <div class="story__body">\n{body_html}\n      </div>\n'
            f'{facts_html}'
            f'      <aside class="story__cta"><h2>{cta_h}</h2><p>{cta_p}</p><a class="btn btn--primary" href="{contact_href}">{cta_btn}</a></aside>\n'
            f'      <p class="story__back"><a class="link-arrow" href="{list_href}">{back_lbl}</a></p>\n'
            f'    </article></div>'
        )
        out_html = tpls[lang]
        repl = {
            "{{TITLE}}": full_title,
            "{{DESCRIPTION}}": desc,
            "{{CANONICAL}}": canon,
            "{{OG_TITLE}}": full_title,
            "{{OG_DESCRIPTION}}": desc,
            "{{OG_IMAGE}}": html.escape(og_img, quote=True),
            "{{OG_URL}}": canon,
            "{{TWITTER_IMAGE}}": html.escape(og_img, quote=True),
            "{{HREFLANG_LINKS}}": hreflangs,
            "{{SCHEMA_JSON}}": json.dumps(schema_obj, ensure_ascii=False, indent=2),
            "{{MAIN_HTML}}": main_html,
            "{{BASE_PATH}}": base_path,
        }
        for k, v in repl.items():
            out_html = out_html.replace(k, v)
        if not out_html.startswith("<!-- da-ssg-managed -->"):
            out_html = "<!-- da-ssg-managed -->\n" + out_html
        write(path, out_html)

    for item in read_js_array("assets/data/portfolio.js", "DA_PORTFOLIO"):
        if not isinstance(item, dict) or item.get("status") != "tayang":
            continue
        slug = _safe_slug(item.get("slug") or item.get("id"))
        if not slug or slug in static_proj:
            continue
        render_one("portfolio", item, "id", proj_path("id", slug), proj_path("en", slug))
        render_one("portfolio", item, "en", proj_path("id", slug), proj_path("en", slug))

    for item in read_js_array("assets/data/jurnal.js", "DA_JURNAL"):
        if not isinstance(item, dict) or item.get("status") != "tayang":
            continue
        slug_id = _safe_slug(item.get("slug") or item.get("id"))
        slug_en = _safe_slug(item.get("slugEn") or item.get("slug_en") or slug_id)
        if not slug_id or slug_id in static_art:
            continue
        render_one("journal", item, "id", f"jurnal/{slug_id}/", f"en/journal/{slug_en}/")
        render_one("journal", item, "en", f"jurnal/{slug_id}/", f"en/journal/{slug_en}/")

# ------------------------------------------------------------------ aset
def placeholders():
    pdir = os.path.join(OUT, "assets/img/placeholder")
    os.makedirs(pdir, exist_ok=True)
    for ratio, (w, h) in IMG.items():
        label = ratio.replace("x", ":")
        fs = int(min(w, h) / 8)
        svg = f'''<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">
<rect width="{w}" height="{h}" fill="#d6d6d6"/>
<path d="M0 0L{w} {h}M{w} 0L0 {h}" stroke="#c6c6c6" stroke-width="2"/>
<text x="50%" y="50%" fill="#777" font-family="Arial, sans-serif" font-size="{fs}" font-weight="700" text-anchor="middle" dominant-baseline="middle">{label}</text>
</svg>
'''
        with open(os.path.join(pdir, f"{ratio}.svg"), "w") as f:
            f.write(svg)
    with open(os.path.join(OUT, "assets/img/og-default.svg"), "w") as f:
        f.write('''<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<rect width="1200" height="630" fill="#ffffff"/>
<text x="80" y="300" fill="#1a1a1a" font-family="Arial, sans-serif" font-size="72" font-weight="700">do/ing architecture</text>
<text x="80" y="380" fill="#555" font-family="Arial, sans-serif" font-size="36">Design &amp; Build · Jakarta</text>
<rect x="0" y="606" width="1200" height="24" fill="#1a1a1a"/>
</svg>
''')
    png(os.path.join(OUT, "assets/img/og-default.png"), 1200, 630, (214, 214, 214), (26, 26, 26))
    with open(os.path.join(OUT, "favicon.svg"), "w") as f:
        f.write('''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="#1a1a1a"/><path d="M19 7L13 25" stroke="#ffffff" stroke-width="3.5" stroke-linecap="round"/></svg>
''')

def png(path, w, h, bg, bar):
    rows = [b"\x00" + bytes(bar if y >= h - 24 else bg) * w for y in range(h)]
    raw = b"".join(rows)
    def chunk(t, data):
        return struct.pack(">I", len(data)) + t + data + struct.pack(">I", zlib.crc32(t + data) & 0xffffffff)
    data = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")
    with open(path, "wb") as f:
        f.write(data)

# ------------------------------------------------------------------ file SEO & AI
def seo_files(base_entries=None):
    merged = list(base_entries if base_entries is not None else _base_sitemap_entries())
    by_id = {e["id"]: e for e in merged}

    for item in read_js_array("assets/data/portfolio.js", "DA_PORTFOLIO"):
        if not isinstance(item, dict) or item.get("status") != "tayang":
            continue
        slug = _safe_slug(item.get("slug") or item.get("id"))
        if not slug:
            continue
        pid, pen = proj_path("id", slug), proj_path("en", slug)
        lm = _valid_date(item.get("updated") or item.get("publishedAt"))
        if pid in by_id:
            by_id[pid]["lastmod"] = lm
        else:
            ent = {"id": pid, "en": pen, "lastmod": lm, "priority": "0.7"}
            merged.append(ent)
            by_id[pid] = ent

    for item in read_js_array("assets/data/jurnal.js", "DA_JURNAL"):
        if not isinstance(item, dict) or item.get("status") != "tayang":
            continue
        slug_id = _safe_slug(item.get("slug") or item.get("id"))
        if not slug_id:
            continue
        slug_en = _safe_slug(item.get("slugEn") or item.get("slug_en") or slug_id)
        pid, pen = f"jurnal/{slug_id}/", f"en/journal/{slug_en}/"
        lm = _valid_date(item.get("updated") or item.get("publishedAt"))
        if pid in by_id:
            by_id[pid]["lastmod"] = lm
        else:
            ent = {"id": pid, "en": pen, "lastmod": lm, "priority": "0.7"}
            merged.append(ent)
            by_id[pid] = ent

    items = []
    for ent in merged:
        pid, pen = ent["id"], ent["en"]
        lm = ent.get("lastmod") or TODAY
        prio = ent.get("priority") or "0.7"
        for loc in (pid, pen):
            items.append(f'''  <url>
    <loc>{SITE}/{loc}</loc>
    <lastmod>{lm}</lastmod>
    <priority>{prio}</priority>
    <xhtml:link rel="alternate" hreflang="id" href="{SITE}/{pid}"/>
    <xhtml:link rel="alternate" hreflang="en" href="{SITE}/{pen}"/>
    <xhtml:link rel="alternate" hreflang="x-default" href="{SITE}/{pid}"/>
  </url>''')
    with open(os.path.join(OUT, "sitemap.xml"), "w", encoding="utf-8") as f:
        f.write('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n'
                + "\n".join(items) + "\n</urlset>\n")

    block = "Allow: /\nDisallow: /portal/\nDisallow: /form/\nDisallow: /klien/\n"
    bots = ["Googlebot", "Bingbot", "DuckDuckBot", "Applebot", "Applebot-Extended", "Google-Extended", "GPTBot", "OAI-SearchBot",
            "ChatGPT-User", "ClaudeBot", "Claude-SearchBot", "Claude-User", "PerplexityBot", "Perplexity-User", "CCBot"]
    robots = "# doing architecture — robots.txt\n# Situs publik terbuka untuk mesin pencari dan asisten AI. Portal internal & form tertutup.\n\n"
    robots += "User-agent: *\n" + block + "\n"
    robots += "# Mesin pencari & AI yang diizinkan secara eksplisit\n" + "".join(f"User-agent: {b}\n" for b in bots) + block + "\n"
    robots += f"Sitemap: {SITE}/sitemap.xml\n"
    with open(os.path.join(OUT, "robots.txt"), "w", encoding="utf-8") as f:
        f.write(robots)

    # llms.txt (ringkas) & llms-full.txt (lengkap) — profil untuk asisten AI
    svc_lines = "\n".join(f"- [{plain(s['h1'][0])}]({SITE}/{svc_path('id', s)}): {plain(s['lead'][0])}" for s in SERVICES)
    proj_lines = "\n".join(f"- [{p['name']}]({SITE}/{proj_path('id', p['slug'])}): {TIPE['id'][p['tipe']]}, {plain(LINGKUP['id'][p['lingkup']])}, {p['loc']}, {p['year']}" for p in PROJECTS if p["slug"])
    art_lines = "\n".join(f"- [{plain(a['title'][0])}]({SITE}/{art_path('id', a)}): {plain(a['summary'][0])}" for a in ARTICLES)
    en_svc = "\n".join(f"- [{plain(s['h1'][1])}]({SITE}/{svc_path('en', s)})" for s in SERVICES)
    llms = f"""# doing architecture

> doing architecture (juga ditulis "Do/ing Architecture" atau "doingarchitecture") adalah studio Design & Build kecil di Jakarta Selatan, Indonesia. Satu tim menangani desain arsitektur, desain interior, RAB, perizinan (PBG), dan konstruksi sampai serah terima. Area layanan: Jakarta, Bogor, Depok, Tangerang, Bekasi.

Fakta singkat:
- Nama: doing architecture (Do/ing Architecture)
- Jenis usaha: studio arsitektur dan kontraktor (Design & Build)
- Lokasi: Kebayoran Baru, Jakarta Selatan, DKI Jakarta, Indonesia
- Layanan: Design & Build, jasa arsitek, kontraktor rumah, renovasi rumah, desain & build interior
- Pembeda: Design & Build satu pintu — satu kontrak, satu penanggung jawab, dari konsep sampai serah terima kunci
- Bahasa: Indonesia, English
- Kontak: {EMAIL} · {PHONE} · WhatsApp {WA_DISPLAY}
- Situs: {SITE}/

## Layanan
{svc_lines}

## Halaman utama
- [Beranda]({SITE}/): ringkasan studio, proyek pilihan, kontak cepat
- [Proses Design & Build]({SITE}/proses/): tahapan, termin pembayaran, kisaran biaya per m², FAQ
- [Proyek]({SITE}/proyek/): portofolio rumah, komersial, interior, renovasi
- [Studio]({SITE}/studio/): profil, tim, pendekatan, nilai
- [Jurnal]({SITE}/jurnal/): panduan membangun dan catatan lapangan
- [Kontak]({SITE}/kontak/): WhatsApp, email, alamat, form brief proyek

## Proyek
{proj_lines}

## Jurnal
{art_lines}

## English
- [Home]({SITE}/en/)
- [Process]({SITE}/en/process/)
- [Projects]({SITE}/en/projects/)
- [Studio]({SITE}/en/studio/)
- [Contact]({SITE}/en/contact/)
{en_svc}

## Optional
- [Profil lengkap untuk AI]({SITE}/llms-full.txt)
"""
    with open(os.path.join(OUT, "llms.txt"), "w") as f:
        f.write(llms)

    full = [f"# doing architecture — profil lengkap\n\n(Sumber: {SITE}/ · diperbarui {TODAY}. Catatan: situs masih prototipe; foto dan data proyek masih contoh.)\n"]
    full.append("## Tentang\n\n" + plain(STUDIO["lead"][0]) + "\n\n" + "\n\n".join(plain(a[0]) for a in STUDIO["approach"]) + "\n")
    full.append("### Arti nama Do/ing\n\n" + "\n".join(f"- {plain(p[0][0])}: {plain(p[0][1])}" for p in STUDIO["parts"]) + "\n")
    full.append("### Nilai\n\n" + "\n".join(f"- {plain(v[0][0])}: {plain(v[0][1])}" for v in STUDIO["values"]) + "\n")
    full.append("## Design & Build satu pintu\n\n" + plain(PROCESS["intro"][0]) + "\n\n- Opsi A, desain saja: " + plain(PROCESS["opt_a"][0]) + "\n- Opsi B, Design & Build: " + plain(PROCESS["opt_b"][0]) + "\n- Kisaran biaya: desain mulai Rp X/m², Design & Build mulai Rp Y/m² (angka menyusul).\n")
    for s in SERVICES:
        full.append(f"## {plain(s['h1'][0])}\n\n{plain(s['lead'][0])}\n\nTermasuk:\n" + "\n".join(f"- {x}" for x in s["inc"][0])
                    + f"\n\nCocok untuk: {plain(s['fit'][0])}\n\n" + "\n".join(f"**{plain(q[0][0])}** {plain(q[0][1])}" for q in s["faq"]) + f"\n\nHalaman: {SITE}/{svc_path('id', s)}\n")
    full.append("## Pertanyaan umum\n\n" + "\n\n".join(f"**{plain(q[0][0])}** {plain(q[0][1])}" for q in PROCESS["faq"]) + "\n")
    full.append(f"## Kontak\n\n- Email: {EMAIL}\n- Telepon: {PHONE}\n- WhatsApp: {WA_DISPLAY}\n- Alamat: Jl. Lorem Ipsum No. 00, Kebayoran Baru, Jakarta Selatan 12000\n- Jam kerja: Senin–Jumat 09.00–17.00 WIB\n- Area layanan: Jakarta, Bogor, Depok, Tangerang, Bekasi\n")
    full.append("## English summary\n\n" + plain(STUDIO["lead"][1]) + "\n\n" + plain(PROCESS["intro"][1]) + "\n\nServices: " + ", ".join(plain(s["name"][1]) for s in SERVICES) + ".\n")
    with open(os.path.join(OUT, "llms-full.txt"), "w") as f:
        f.write("\n".join(full))

    with open(os.path.join(OUT, "humans.txt"), "w") as f:
        f.write("/* TEAM */\nStudio: doing architecture (Do/ing Architecture)\nLokasi: Jakarta Selatan, Indonesia\nKontak: " + EMAIL + "\n\n/* SITE */\nBahasa: Indonesia, English\nTeknologi: HTML, CSS, JavaScript\n")

    with open(os.path.join(OUT, "site.webmanifest"), "w") as f:
        f.write(json.dumps({"name": "doing architecture", "short_name": "doing", "start_url": "/", "display": "browser",
                            "background_color": "#ffffff", "theme_color": "#1a1a1a", "icons": [{"src": "/favicon.svg", "sizes": "any", "type": "image/svg+xml"}, {"src": "/assets/img/apple-touch-icon.png", "sizes": "180x180", "type": "image/png"}]}, indent=2))


# ------------------------------------------------------------------ FASE 3: legalitas, pemilih lingkup, profil perusahaan, portal klien
# Isi LEGAL dengan data resmi sebelum tayang (lihat docs/launch-checklist.md). Semua nilai "X…" adalah placeholder.
LEGAL = [
    ("Badan usaha", "Business entity", "PT XXXXX (isi nama resmi)", "PT XXXXX (official name)"),
    ("NIB (OSS)", "Business ID (NIB)", "XXXXXXXXXXXXX", "XXXXXXXXXXXXX"),
    ("SBU jasa konstruksi", "Construction licence (SBU)", "XXXX — kualifikasi X", "XXXX — grade X"),
    ("SBU konsultansi", "Consultancy licence (SBU)", "XXXX", "XXXX"),
    ("Tenaga ahli bersertifikat", "Certified professionals", "SKK XXXX", "SKK XXXX"),
    ("Anggota asosiasi", "Association", "XXXX", "XXXX"),
]
PROMISES = [
    ("Kontrak tertulis berpasal baku", "Written contract with standard clauses", "Lingkup, nilai, jadwal, denda, dan masa pemeliharaan tertulis sebelum mulai.", "Scope, price, schedule, penalties and maintenance period agreed in writing before work starts."),
    ("RAB terbuka per item", "Itemised, open cost plan", "Anda melihat volume dan harga satuan setiap pekerjaan, bukan angka borongan.", "You see the quantity and unit price of every item, not a lump sum."),
    ("Pembayaran per progres terverifikasi", "Payments tied to verified progress", "Termin ditagih setelah opname progres disetujui; retensi 5% ditahan sampai serah terima.", "Invoices follow approved progress measurements; 5% retention is held until handover."),
    ("Portal pemantauan proyek", "Online project tracker", "Kurva S, foto progres, dan persetujuan material bisa Anda pantau dari ponsel.", "Follow the S-curve, progress photos and material approvals from your phone."),
    ("Masa pemeliharaan & garansi", "Maintenance & warranty period", "Perbaikan pasca serah terima dicatat dan dilacak sampai tuntas.", "Post-handover fixes are logged and tracked until closed."),
]

def _legal_rows(lang):
    i = 0 if lang == "id" else 1
    return [(r[i], r[2 + i]) for r in LEGAL]

def trust_band(d, lang):
    L = lang == "id"; i = 0 if L else 1
    legal = "\n".join(f'          <div><dt>{k}</dt><dd>{v}</dd></div>' for k, v in _legal_rows(lang))
    prom = "\n".join(f'          <li><h3>{p[i]}</h3><p>{p[2 + i]}</p></li>' for p in PROMISES)
    prof = rel(d, "profil-perusahaan/" if L else "en/company-profile/")
    return f"""
    <section class="section trust" aria-labelledby="legalitas">
      <div class="container">
        <div class="section__head">
          <div><p class="eyebrow">{"Legalitas &amp; jaminan" if L else "Credentials &amp; guarantees"}</p><h2 id="legalitas">{"Studio berizin, dengan cara kerja yang bisa Anda periksa" if L else "A licensed studio, working in a way you can verify"}</h2></div>
          <a class="btn btn--secondary" href="{prof}">{"Profil perusahaan (PDF)" if L else "Company profile (PDF)"}</a>
        </div>
        <dl class="trust__legal">
{legal}
        </dl>
        <ul class="trust__promises">
{prom}
        </ul>
      </div>
    </section>"""

SCOPE_Q = [
    ("tipe", ("Apa yang ingin Anda bangun?", "What would you like to build?"),
     [("rumah", "Rumah baru", "New house"), ("renovasi", "Renovasi / tambah lantai", "Renovation / extension"), ("interior", "Interior", "Interior"), ("komersial", "Komersial / kantor / kafe", "Commercial / office / café")]),
    ("tahap", ("Sejauh mana persiapannya?", "How far along are you?"),
     [("ide", "Baru ide, belum ada gambar", "Just an idea, no drawings"), ("lahan", "Sudah ada lahan / bangunan", "Land or building ready"), ("gambar", "Sudah punya gambar desain", "I already have design drawings"), ("izin", "Gambar &amp; izin (PBG) sudah ada", "Drawings and permit (PBG) ready")]),
    ("prioritas", ("Apa yang paling penting?", "What matters most?"),
     [("satu", "Satu tim urus semua", "One team handles everything"), ("biaya", "Biaya terkendali sejak awal", "Cost certainty from the start"), ("desain", "Desain yang khas", "A distinctive design"), ("cepat", "Cepat selesai", "Fast completion")]),
]

def scope_selector(d, lang):
    L = lang == "id"; i = 0 if L else 1
    groups = ""
    for key, q, opts in SCOPE_Q:
        chips = "".join(f'<label class="chip-opt"><input type="radio" name="sc-{key}" value="{v}"><span>{(a, b)[i]}</span></label>' for v, a, b in opts)
        groups += "\n          " + f'<fieldset class="scope__q"><legend>{q[i]}</legend><div class="chip-row">{chips}</div></fieldset>'
    svc = {s["key"]: {"name": plain(s["name"][i]), "href": rel(d, svc_path(lang, s))} for s in SERVICES}
    brief = rel(d, "kontak/" if L else "en/contact/")
    return f"""
    <section class="section section--surface scope" aria-labelledby="pilih-lingkup">
      <div class="container">
        <div class="section__head"><div><p class="eyebrow">{"Pemilih lingkup" if L else "Scope finder"}</p><h2 id="pilih-lingkup">{"Belum yakin butuh layanan apa? Jawab tiga pertanyaan." if L else "Not sure which service you need? Answer three questions."}</h2></div></div>
        <form class="scope__form" data-scope data-lang="{lang}" data-wa="{WA_NUM}" data-brief-url="{brief}" data-svc="{html.escape(json.dumps(svc, ensure_ascii=False), quote=True)}">{groups}
          <div class="scope__result" aria-live="polite" hidden></div>
        </form>
      </div>
    </section>"""

def company_profile(lang):
    L = lang == "id"; i = 0 if L else 1
    path = "profil-perusahaan/" if L else "en/company-profile/"
    alt = "en/company-profile/" if L else "profil-perusahaan/"
    d = path.count("/")
    svc = "\n".join(f'          <li><h3>{s["name"][i]}</h3><p>{s["lead"][i]}</p></li>' for s in SERVICES)
    steps = "\n".join(f'          <li><h3>{s[i][0]}</h3><p>{s[i][1]}</p></li>' for s in HOME["steps"])
    legal = "\n".join(f'          <tr><th scope="row">{k}</th><td>{v}</td></tr>' for k, v in _legal_rows(lang))
    prom = "\n".join(f'          <li><strong>{p[i]}.</strong> {p[2 + i]}</li>' for p in PROMISES)
    projs = "\n".join(f'          <li>{p["name"]} — {TIPE[lang][p["tipe"]]}, {p["loc"] if L else p["loc_en"]}, {p["year"]}</li>' for p in PROJECTS[:6])
    body = f"""    <article class="profile container">
      <header class="profile__head">
        <img src="{rel(d, "assets/img/logo.svg")}" alt="do/ing architecture" width="190" height="26">
        <h1>{"Profil perusahaan" if L else "Company profile"}</h1>
        <p class="lead">{T[lang]["tagline"]}</p>
        <p class="profile__actions no-print"><button class="btn btn--primary" type="button" data-print>{"Unduh / cetak PDF" if L else "Download / print PDF"}</button>
          <a class="btn btn--secondary" href="{wa(T[lang]["wa_msg"])}">{"Diskusikan proyek" if L else "Discuss a project"}</a></p>
      </header>
      <section><h2>{"Tentang kami" if L else "About us"}</h2><p>{HOME["hero_sub"][i]}</p><p>{HOME["statement"][i]}</p></section>
      <section><h2>{"Layanan" if L else "Services"}</h2><ul class="profile__grid">
{svc}
        </ul></section>
      <section><h2>{"Cara kerja" if L else "How we work"}</h2><ol class="profile__grid">
{steps}
        </ol></section>
      <section><h2>{"Legalitas" if L else "Credentials"}</h2><table class="profile__table"><tbody>
{legal}
        </tbody></table></section>
      <section><h2>{"Jaminan cara kerja" if L else "Our commitments"}</h2><ul>
{prom}
        </ul></section>
      <section><h2>{"Proyek pilihan" if L else "Selected projects"}</h2><ul>
{projs}
        </ul></section>
      <section class="profile__contact"><h2>{"Kontak" if L else "Contact"}</h2>
        <p>{T[lang]["address"]}<br>{EMAIL} · {PHONE} · WhatsApp {WA_DISPLAY}<br>{SITE.replace("https://", "")}</p></section>
    </article>"""
    title = ("Profil perusahaan doing architecture — Design &amp; Build Jakarta" if L else "doing architecture company profile — Design &amp; Build Jakarta")
    desc = ("Profil perusahaan doing architecture: layanan, cara kerja, legalitas, dan proyek pilihan. Bisa diunduh sebagai PDF." if L
            else "doing architecture company profile: services, process, credentials and selected projects. Downloadable as PDF.")
    write(path, page(lang, path, title, desc, body, alt_path=alt, ld=(org_ld(lang),)))

def client_page():
    path = "klien/"; d = 1
    body = """    <section class="section klien" aria-live="polite">
      <div class="container" id="klien-app" data-api="../portal/api/client.php">
        <p class="eyebrow">Portal klien</p>
        <h1>Memuat data proyek…</h1>
        <noscript><p>Halaman ini membutuhkan JavaScript.</p></noscript>
      </div>
    </section>"""
    html_ = page("id", path, "Portal klien — doing architecture", "Halaman pemantauan proyek untuk klien doing architecture.", body,
                 robots="noindex, nofollow, noarchive",
                 extra_head=f'  <meta name="referrer" content="no-referrer">\n  <link rel="stylesheet" href="{rel(d, "assets/css/klien.css")}?v={V}">\n',
                 extra_scripts=f'  <script src="{rel(d, "assets/js/klien.js")}?v={V}" defer></script>\n')
    write(path, html_)

# ------------------------------------------------------------------ jalankan
if __name__ == "__main__":
    placeholders()
    for lang in ("id", "en"):
        home(lang); projects_index(lang)
        for p in PROJECTS:
            if p["slug"]:
                project_detail(lang, p)
        services_index(lang)
        for s in SERVICES:
            service_page(lang, s)
        process(lang); studio(lang); journal(lang)
        for a in ARTICLES:
            article(lang, a)
        contact(lang); thanks(lang)
        company_profile(lang)
    client_page()
    notfound()
    tpls, base_entries = export_templates()
    render_cms_pages(tpls)
    seo_files(base_entries)
    print("ok")
