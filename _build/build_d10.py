#!/usr/bin/env python3
"""D10 Jurnal & situs + Portofolio (editor ala Medium) + halaman publik cerita proyek.
Jalankan: python3 build_d10.py "$SITE"   (aman dijalankan ulang / idempoten)"""
import os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_portal as bp

SITE = sys.argv[1] if len(sys.argv) > 1 else os.environ.get("DA_SITE", ".")

def read(p):
    with open(os.path.join(SITE, p), encoding="utf-8") as f: return f.read()
def write(p, s):
    full = os.path.join(SITE, p); os.makedirs(os.path.dirname(full), exist_ok=True)
    with open(full, "w", encoding="utf-8") as f: f.write(s)

# ---------------------------------------------------------------- Halaman portal D10
CSS = ["assets/css/d10.css"]
SUB = [("Ringkasan &amp; situs", "jurnal"), ("Jurnal (artikel)", "jurnal/artikel"), ("Portofolio", "jurnal/portofolio")]

def field(fid, label, inner, full=False, hint=""):
    h = f'<span class="hint">{hint}</span>' if hint else ""
    return f'<div class="field{" field--full" if full else ""}"><label for="{fid}">{label}</label>{inner}{h}</div>'

SUMMARY = field("pf-f-summary", 'Ringkasan untuk SEO (<span id="pf-sum-lang">ID</span>)', '<textarea id="pf-f-summary" data-f="summary" rows="3" maxlength="300"></textarea>', full=True,
                hint='Dipakai sebagai meta description. Ideal 120–155 karakter: <span class="pf-count" id="pf-sumcount">0 / 155</span>')

def slug_field(path):
    return field("pf-f-slug", "Slug (alamat)", '<input id="pf-f-slug" data-f="slug" maxlength="60" placeholder="huruf-kecil-dan-minus" autocomplete="off">',
                 hint=f'Huruf kecil, angka, tanda minus. Alamat: <span id="pf-slug-url">/{path}?id=…</span>')

META_PF = "".join([
    field("pf-f-location", "Lokasi", '<input id="pf-f-location" data-f="location" maxlength="80" placeholder="Mis. Sukabumi">'),
    field("pf-f-year", "Tahun", '<input id="pf-f-year" data-f="year" inputmode="numeric" maxlength="4" placeholder="2026">'),
    field("pf-f-type", "Tipe", '<select id="pf-f-type" data-f="type"><option value="rumah">Rumah tinggal</option><option value="komersial">Komersial</option><option value="renovasi">Renovasi</option><option value="interior">Interior</option></select>'),
    field("pf-f-scope", "Lingkup", '<select id="pf-f-scope" data-f="scope"><option value="db">Design &amp; Build</option><option value="desain">Desain saja</option><option value="build">Bangun saja</option></select>'),
    field("pf-f-area", "Luas (m²)", '<input id="pf-f-area" data-f="area" inputmode="decimal" maxlength="8" placeholder="Opsional">'),
    slug_field("proyek/kabar/"), SUMMARY])
META_JR = "".join([
    field("pf-f-category", "Kategori", '<select id="pf-f-category" data-f="category"><option value="panduan">Panduan</option><option value="lapangan">Catatan lapangan</option><option value="riset">Riset</option></select>'),
    slug_field("jurnal/baca/"), SUMMARY])

DENIED_PF = """      <div id="pf-denied" class="panel pf-denied" hidden>
        <h2>Akses dibatasi</h2>
        <p>Hanya Head dan CEO yang bisa menyunting portofolio.</p>
        <p class="muted small">Peran Anda saat ini: <strong data-role-label>—</strong>. Hubungi Head divisi Desain atau CEO bila perlu mengubah cerita proyek.</p>
      </div>
"""
DENIED_JR = '      <div id="pf-denied" class="panel pf-denied" hidden><h2>Akses dibatasi</h2><p>Akun Anda tidak punya akses ke editor jurnal.</p></div>\n'

def editor_body(kind):
    jr = kind == "jurnal"
    noun = "artikel" if jr else "cerita"
    denied = DENIED_JR if jr else DENIED_PF
    meta = META_JR if jr else META_PF
    help_img = "Gambar diperkecil dan dikompres otomatis (sampul maks. 2000 px, isi maks. 1600 px, WebP/JPEG, ± 350–500 KB) dan disimpan di browser. Pilih teks di paragraf untuk memunculkan tebal, miring, dan tautan."
    list_intro = ('Tulis artikel panduan, catatan lapangan, atau riset. Semua peran boleh menulis; <strong>menerbitkan hanya Head dan CEO</strong> — peran lain memakai “Ajukan terbit”.' if jr
                  else 'Tulis cerita proyek ala Medium lalu terbitkan ke situs publik. Hanya Head dan CEO yang bisa menyunting.')
    datafile = "jurnal.js" if jr else "portfolio.js"
    return f'''      <div id="pf-root" data-kind="{kind}">
{denied}      <div id="pf-app" hidden>
        <div id="pf-list-view">
          <section class="panel" aria-labelledby="h-pf-list">
            <div class="panel__head"><h2 id="h-pf-list">{"Artikel jurnal" if jr else "Cerita proyek"}</h2><button class="btn btn--primary" id="pf-new" type="button">{"Tulis artikel baru" if jr else "Tulis cerita baru"}</button></div>
            <p class="pf-help">{list_intro}</p>
            <p class="pf-who" id="pf-who"></p>
            <p class="pf-store" id="pf-store" role="status"></p>
            <div class="pf-cards" id="pf-cards"></div>
          </section>
          <section class="panel" aria-labelledby="h-pf-exp">
            <h2 id="h-pf-exp">Ekspor untuk situs</h2>
            <p class="pf-help">Di prototipe ini, situs publik yang dibuka di <strong>browser yang sama</strong> langsung membaca {noun} tayang dari penyimpanan browser (localStorage). Agar tayang untuk semua pengunjung, unduh file di bawah lalu unggah ke <code>assets/data/{datafile}</code> di hosting (Hostinger), menimpa file lama. Nanti bagian ini diganti server.</p>
            <p class="muted small" id="pf-exp-info"></p>
            <div class="btn-row"><button class="btn" id="pf-export" type="button">Unduh {datafile}</button></div>
          </section>
        </div>

        <div id="pf-editor-view" hidden>
          <div class="pf-bar" role="toolbar" aria-label="Aksi {noun}">
            <button class="btn btn--sm" id="pf-back" type="button">← Daftar</button>
            <span class="badge badge--neutral" id="pf-status">Draf</span>
            <span class="pf-saved" id="pf-saved" role="status" aria-live="polite"></span>
            <span class="pf-spacer"></span>
            <button class="btn btn--sm" id="pf-preview" type="button">Pratinjau</button>
            <button class="btn btn--sm" id="pf-save" type="button">Simpan</button>
            <button class="btn btn--sm btn--primary" id="pf-publish" type="button">Terbitkan</button>
            <button class="btn btn--sm btn--danger" id="pf-delete" type="button">Hapus</button>
          </div>
          <p class="form-msg" id="pf-msg" role="status" hidden></p>
          <div class="pf-lang" role="group" aria-label="Bahasa isi">
            <button type="button" data-lang="id" aria-pressed="true">Bahasa Indonesia</button>
            <button type="button" data-lang="en" aria-pressed="false">English (opsional)</button>
            <button class="btn btn--sm" id="pf-copy" type="button" hidden>Salin isi dari Indonesia</button>
          </div>
          <div class="pf-sheet">
            <div class="pf-canvas">
              <div class="pf-cover" id="pf-cover"></div>
              <label class="visually-hidden" for="pf-title">Judul</label>
              <textarea class="pf-title" id="pf-title" rows="1" maxlength="160" placeholder="Judul {noun}"></textarea>
              <label class="visually-hidden" for="pf-sub">Subjudul</label>
              <textarea class="pf-sub" id="pf-sub" rows="1" maxlength="300" placeholder="Subjudul (opsional)"></textarea>
              <p class="pf-count" id="pf-tcount" role="status"></p>
              <div class="pf-blocks" id="pf-blocks"></div>
              <div class="pf-add">
                <button class="pf-plus" id="pf-plus" type="button" aria-expanded="false" aria-controls="pf-menu" aria-label="Tambah blok">+</button>
                <div class="pf-menu" id="pf-menu" hidden>
                  <button class="btn btn--sm" type="button" data-add="p">Paragraf</button>
                  <button class="btn btn--sm" type="button" data-add="h">Heading</button>
                  <button class="btn btn--sm" type="button" data-add="q">Kutipan</button>
                  <button class="btn btn--sm" type="button" data-add="img">Gambar</button>
                  <button class="btn btn--sm" type="button" data-add="ul">Daftar</button>
                </div>
              </div>
            </div>
          </div>
          <section class="panel pf-meta" aria-labelledby="h-pf-meta">
            <h2 id="h-pf-meta">{"Keterangan artikel" if jr else "Keterangan proyek"}</h2>
            <div class="form">{meta}</div>
            <p class="pf-help" style="margin-top:12px">{help_img}</p>
          </section>
        </div>
      </div>
      <div class="pf-fmt" id="pf-fmt" role="toolbar" aria-label="Format teks" hidden>
        <button type="button" data-cmd="bold" aria-label="Tebal"><strong>B</strong></button>
        <button type="button" data-cmd="italic" aria-label="Miring"><em>I</em></button>
        <button type="button" data-cmd="link" aria-label="Tautan">Tautan</button>
        <button type="button" data-cmd="unlink" aria-label="Hapus tautan">✕</button>
      </div>
      </div>'''

def sfield(key, label, tag, maxlen, rows=""):
    r = f' rows="{rows}"' if rows else ""
    if tag == "textarea":
        inner = f'<textarea id="s-{key}" data-s="{key}" maxlength="{maxlen}"{r}></textarea>'
    else:
        inner = f'<input id="s-{key}" data-s="{key}" maxlength="{maxlen}">'
    return field(f"s-{key}", label, inner, full=(tag == "textarea"), hint=f'<span data-sc="{key}">0 / {maxlen}</span>')

site_body = f'''      <div id="pf-root" data-kind="site">
      <section class="panel" aria-labelledby="h-st">
        <h2 id="h-st">Ringkasan konten situs</h2>
        <div class="stats" id="st-stats"></div>
        <div class="btn-row"><a class="btn btn--primary" href="artikel/">Buka editor jurnal</a><a class="btn" href="portofolio/">Buka editor portofolio</a>
          <a class="btn" href="../../jurnal/" target="_blank" rel="noopener">Lihat halaman Jurnal</a><a class="btn" href="../../proyek/kabar/" target="_blank" rel="noopener">Lihat cerita proyek</a></div>
        <p class="pf-store" id="pf-store" role="status"></p>
      </section>
      <section class="panel" aria-labelledby="h-rv">
        <h2 id="h-rv">Artikel menunggu terbit</h2>
        <ul class="st-review" id="st-review"></ul>
      </section>
      <section class="panel" aria-labelledby="h-set">
        <h2 id="h-set">Judul &amp; pengantar halaman Jurnal</h2>
        <p class="pf-help">Mengganti judul besar dan kalimat pengantar di halaman /jurnal/ dan /en/journal/. Kosongkan untuk memakai teks bawaan. Hanya Head dan CEO yang bisa mengubah.</p>
        <p class="pf-help" id="st-note" hidden>Anda hanya bisa melihat pengaturan ini.</p>
        <div class="form">
          {sfield("titleId", "Judul (Indonesia)", "input", 90)}{sfield("titleEn", "Title (English)", "input", 90)}
          {sfield("leadId", "Pengantar (Indonesia)", "textarea", 220, 3)}{sfield("leadEn", "Intro (English)", "textarea", 220, 3)}
        </div>
        <p class="form-msg" id="st-msg" role="status" hidden></p>
        <div class="btn-row"><button class="btn btn--primary" id="st-save" type="button">Simpan pengaturan</button><button class="btn" id="st-reset" type="button">Kembalikan ke bawaan</button></div>
      </section>
      <section class="panel" aria-labelledby="h-sync">
        <h2 id="h-sync">Sinkron ke hosting</h2>
        <p class="pf-help">Konten tayang disimpan di browser ini. Unduh berkas data lalu unggah ke <code>assets/data/</code> di hosting (menimpa file lama) agar semua pengunjung melihatnya. <code>jurnal.js</code> sudah memuat pengaturan judul/pengantar di atas.</p>
        <p class="muted small" id="st-exp-info"></p>
        <div class="btn-row"><button class="btn" id="st-exp-jurnal" type="button">Unduh jurnal.js</button><button class="btn" id="st-exp-pf" type="button">Unduh portfolio.js</button></div>
      </section>
      </div>'''

bp.shell("D10", "jurnal", "Jurnal &amp; situs", "Ringkasan konten, pengaturan halaman Jurnal, dan sinkron ke hosting.", site_body,
         scripts=["../assets/data/portfolio.js", "../assets/data/jurnal.js", "assets/portofolio.js"], styles=CSS, subnav=SUB)
bp.shell("D10", "jurnal/artikel", "Jurnal &amp; situs", "Tulis dan terbitkan artikel jurnal untuk situs publik.", editor_body("jurnal"),
         scripts=["../assets/data/jurnal.js", "assets/portofolio.js"], styles=CSS, subnav=SUB, doc_title="Jurnal (artikel)")
bp.shell("D10", "jurnal/portofolio", "Jurnal &amp; situs", "Tulis dan terbitkan cerita proyek untuk halaman Proyek di situs publik.", editor_body("portofolio"),
         scripts=["../assets/data/portfolio.js", "assets/portofolio.js"], styles=CSS, subnav=SUB, doc_title="Portofolio proyek")

# ---------------------------------------------------------------- Halaman publik (ID & EN)
def tail_of(src):
    """Dari <footer ... sampai </body>, tanpa skrip site.js."""
    i = src.index("<footer"); j = src.index("</body>")
    return src[i:j]

def head_block(src):
    i = src.index('<a class="skip-link"'); j = src.index("<main")
    return src[i:j]

def public_page(lang):
    if lang == "id":
        base_file, up, d1, here = "proyek/index.html", "../../", "../", "proyek/kabar/"
        canon, alt = "https://www.doing-architecture.com/proyek/kabar/", "https://www.doing-architecture.com/en/projects/stories/"
        out = "proyek/kabar/index.html"
        T = dict(title="Cerita proyek — doing architecture", desc="Cerita di balik proyek rumah, komersial, interior, dan renovasi doing architecture: proses, keputusan desain, dan hasil akhirnya.",
                 eyebrow="Portofolio", h1="Cerita proyek", lead="Catatan di balik proyek kami: bagaimana ruang dibaca, diputuskan, dan dibangun.",
                 empty="Belum ada cerita proyek yang tayang.", allp="← Semua proyek", crumb2="Proyek", loc="id_ID", loc2="en_US",
                 ogalt="doing architecture — Design &amp; Build Jakarta", noscript="Aktifkan JavaScript untuk membaca cerita proyek.", home="Beranda", bc="Cerita proyek")
        pat = r'(href|src)="\.\./'
        rep = r'\1="../../'
    else:
        base_file, up, d1, here = "en/projects/index.html", "../../../", "../../", "en/projects/stories/"
        canon, alt = "https://www.doing-architecture.com/en/projects/stories/", "https://www.doing-architecture.com/proyek/kabar/"
        out = "en/projects/stories/index.html"
        T = dict(title="Project stories — doing architecture", desc="The stories behind doing architecture's houses, commercial spaces, interiors and renovations: process, design decisions and the finished result.",
                 eyebrow="Portfolio", h1="Project stories", lead="Notes from behind our projects: how a space is read, decided and built.",
                 empty="No project stories have been published yet.", allp="← All projects", crumb2="Projects", loc="en_US", loc2="id_ID",
                 ogalt="doing architecture — Design &amp; Build Jakarta", noscript="Please enable JavaScript to read the project stories.", home="Home", bc="Project stories")
        pat = r'(href|src)="\.\./\.\./'
        rep = r'\1="../../../'
    src = read(base_file)
    hdr = re.sub(pat, rep, head_block(src))
    ftr = re.sub(pat, rep, tail_of(src))
    # pengalih bahasa menunjuk halaman cerita (pasangannya)
    sw_id = f'{up}proyek/kabar/'; sw_en = f'{up}en/projects/stories/'
    sw_label = "Pilih bahasa" if lang == "id" else "Choose language"
    cur = ' aria-current="true"'
    switch = ('<div class="lang-switch" role="group" aria-label="%s"><a href="%s" hreflang="id" lang="id"%s>ID</a>'
              '<a href="%s" hreflang="en" lang="en"%s>EN</a></div>') % (sw_label, sw_id, cur if lang == "id" else "", sw_en, cur if lang == "en" else "")
    hdr = re.sub(r'<div class="lang-switch".*?</div>', lambda m: switch, hdr, count=1, flags=re.S)
    # menu: Proyek tetap aktif (sudah aria-current di sumber)
    html_lang = lang
    ld = f'''{{
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  "itemListElement": [
    {{"@type": "ListItem", "position": 1, "name": "{T['home']}", "item": "https://www.doing-architecture.com/{'' if lang=='id' else 'en/'}"}},
    {{"@type": "ListItem", "position": 2, "name": "{T['crumb2']}", "item": "https://www.doing-architecture.com/{'proyek/' if lang=='id' else 'en/projects/'}"}},
    {{"@type": "ListItem", "position": 3, "name": "{T['bc']}", "item": "{canon}"}}
  ]
}}'''
    idh, enh = ("https://www.doing-architecture.com/proyek/kabar/", "https://www.doing-architecture.com/en/projects/stories/")
    page = f'''<!DOCTYPE html>
<html lang="{html_lang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{T['title']}</title>
  <meta name="description" content="{T['desc']}">
  <meta name="robots" content="index, follow, max-image-preview:large">
  <meta name="author" content="doing architecture">
  <meta name="geo.region" content="ID-JK">
  <meta name="geo.placename" content="Jakarta Selatan">
  <link rel="canonical" href="{canon}">
  <link rel="alternate" hreflang="id" href="{idh}">
  <link rel="alternate" hreflang="en" href="{enh}">
  <link rel="alternate" hreflang="x-default" href="{idh}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="doing architecture">
  <meta property="og:locale" content="{T['loc']}">
  <meta property="og:locale:alternate" content="{T['loc2']}">
  <meta property="og:title" content="{T['title']}">
  <meta property="og:description" content="{T['desc']}">
  <meta property="og:url" content="{canon}">
  <meta property="og:image" content="https://www.doing-architecture.com/assets/img/og-default.png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="{T['ogalt']}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="{T['title']}">
  <meta name="twitter:description" content="{T['desc']}">
  <link rel="icon" href="{up}favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="{up}assets/css/site.css">
  <script type="application/ld+json">
{ld}
  </script>
</head>
<body>
  {hdr}<main id="isi" data-portfolio data-root="{up}">
    <section class="page-hero" data-pf-listhead>
      <div class="container">
        <p class="eyebrow">{T['eyebrow']}</p>
        <h1>{T['h1']}</h1>
        <p class="lead">{T['lead']}</p>
      </div>
    </section>
    <section class="section--tight" style="padding-bottom:var(--s12)" aria-label="{T['h1']}" data-pf-listbody>
      <div class="container">
        <div class="cards" data-pf-cards></div>
        <p data-pf-empty>{T['empty']}</p>
        <noscript><p>{T['noscript']}</p></noscript>
        <p style="margin-top:var(--s5)"><a class="link-arrow" href="{up}{'proyek/' if lang=='id' else 'en/projects/'}">{T['allp']}</a></p>
      </div>
    </section>
    <div data-pf-article hidden></div>
  </main>

  {ftr}  <script src="{up}assets/js/site.js" defer></script>
  <script src="{up}assets/data/portfolio.js" defer></script>
  <script src="{up}assets/js/portfolio.js" defer></script>
</body>
</html>
'''
    write(out, page)

# ---------------------------------------------------------------- Sisipan di halaman daftar proyek + sitemap
MARK = re.compile(r"[ \t]*<!-- \[D10-PORTOFOLIO\] mulai -->.*?<!-- \[D10-PORTOFOLIO\] selesai -->\n?", re.S)

def inject(path, lang):
    s = read(path)
    s = MARK.sub("", s)
    if lang == "id":
        root, href, h2, more, label = "../", "kabar/", "Cerita proyek terbaru", "Semua cerita", "Cerita proyek terbaru"
    else:
        root, href, h2, more, label = "../../", "stories/", "Latest project stories", "All stories", "Latest project stories"
    block = f'''  <!-- [D10-PORTOFOLIO] mulai -->
    <section class="section--tight section--surface" aria-labelledby="pf-latest-h" data-pf-latest data-root="{root}" data-pf-href="{href}" data-limit="3" hidden>
      <div class="container">
        <div class="section__head"><h2 id="pf-latest-h">{h2}</h2><a class="link-arrow" href="{href}">{more}</a></div>
        <div class="cards" data-pf-cards></div>
      </div>
    </section>
  <!-- [D10-PORTOFOLIO] selesai -->
'''
    scripts = f'''  <!-- [D10-PORTOFOLIO] mulai -->
  <script src="{root}assets/data/portfolio.js" defer></script>
  <script src="{root}assets/js/portfolio.js" defer></script>
  <!-- [D10-PORTOFOLIO] selesai -->
'''
    assert "</main>" in s and "</body>" in s
    s = s.replace("  </main>", block + "  </main>", 1)
    s = s.replace("</body>", scripts + "</body>", 1)
    write(path, s)

def sitemap():
    s = read("sitemap.xml")
    add = ""
    for loc in ("https://www.doing-architecture.com/proyek/kabar/", "https://www.doing-architecture.com/en/projects/stories/"):
        if f"<loc>{loc}</loc>" in s: continue
        add += f'''  <url>
    <loc>{loc}</loc>
    <lastmod>2026-12-03</lastmod>
    <priority>0.6</priority>
    <xhtml:link rel="alternate" hreflang="id" href="https://www.doing-architecture.com/proyek/kabar/"/>
    <xhtml:link rel="alternate" hreflang="en" href="https://www.doing-architecture.com/en/projects/stories/"/>
    <xhtml:link rel="alternate" hreflang="x-default" href="https://www.doing-architecture.com/proyek/kabar/"/>
  </url>
'''
    if add:
        s = s.replace("</urlset>", add + "</urlset>")
        write("sitemap.xml", s)

public_page("id"); public_page("en")
inject("proyek/index.html", "id"); inject("en/projects/index.html", "en")
sitemap()
print("d10 ok")

# ---------------------------------------------------------------- Jurnal dinamis: halaman baca + sisipan daftar
JMARK = re.compile(r"[ \t]*<!-- \[D10-JURNAL\] mulai -->.*?<!-- \[D10-JURNAL\] selesai -->\n?", re.S)

def jurnal_read(lang):
    if lang == "id":
        src, up, out = read("jurnal/index.html"), "../../", "jurnal/baca/index.html"
        canon, idh, enh = "https://www.doing-architecture.com/jurnal/baca/", "https://www.doing-architecture.com/jurnal/baca/", "https://www.doing-architecture.com/en/journal/read/"
        T = dict(title="Artikel — doing architecture", desc="Artikel jurnal doing architecture: panduan membangun, catatan lapangan, dan riset desain.", noscript="Aktifkan JavaScript untuk membaca artikel.", loc="id_ID", loc2="en_US", sw="Pilih bahasa")
        pat, rep = r'(href|src)="\.\./', r'\1="../../'
    else:
        src, up, out = read("en/journal/index.html"), "../../../", "en/journal/read/index.html"
        canon, idh, enh = "https://www.doing-architecture.com/en/journal/read/", "https://www.doing-architecture.com/jurnal/baca/", "https://www.doing-architecture.com/en/journal/read/"
        T = dict(title="Article — doing architecture", desc="Articles from doing architecture: building guides, site notes and design research.", noscript="Please enable JavaScript to read the article.", loc="en_US", loc2="id_ID", sw="Choose language")
        pat, rep = r'(href|src)="\.\./\.\./', r'\1="../../../'
    hdr = re.sub(pat, rep, head_block(src)); ftr = re.sub(pat, rep, tail_of(src))
    cur = ' aria-current="true"'
    switch = ('<div class="lang-switch" role="group" aria-label="%s"><a href="%sjurnal/baca/" hreflang="id" lang="id"%s>ID</a>'
              '<a href="%sen/journal/read/" hreflang="en" lang="en"%s>EN</a></div>') % (T["sw"], up, cur if lang == "id" else "", up, cur if lang == "en" else "")
    hdr = re.sub(r'<div class="lang-switch".*?</div>', lambda m: switch, hdr, count=1, flags=re.S)
    page = f"""<!DOCTYPE html>
<html lang="{lang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{T['title']}</title>
  <meta name="description" content="{T['desc']}">
  <meta name="robots" content="index, follow, max-image-preview:large">
  <meta name="author" content="doing architecture">
  <link rel="canonical" href="{canon}">
  <link rel="alternate" hreflang="id" href="{idh}">
  <link rel="alternate" hreflang="en" href="{enh}">
  <link rel="alternate" hreflang="x-default" href="{idh}">
  <meta property="og:type" content="article">
  <meta property="og:site_name" content="doing architecture">
  <meta property="og:locale" content="{T['loc']}">
  <meta property="og:locale:alternate" content="{T['loc2']}">
  <meta property="og:title" content="{T['title']}">
  <meta property="og:description" content="{T['desc']}">
  <meta property="og:url" content="{canon}">
  <meta property="og:image" content="https://www.doing-architecture.com/assets/img/og-default.png">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="{T['title']}">
  <meta name="twitter:description" content="{T['desc']}">
  <link rel="icon" href="{up}favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="{up}assets/css/site.css">
</head>
<body>
  {hdr}<main id="isi" data-jd-read data-root="{up}">
    <div data-jd-article><div class="container"><p>{T['noscript']}</p></div></div>
  </main>

  {ftr}  <script src="{up}assets/js/site.js" defer></script>
  <script src="{up}assets/data/jurnal.js" defer></script>
  <script src="{up}assets/js/jurnal-dinamis.js" defer></script>
</body>
</html>
"""
    write(out, page)

def jurnal_inject(path, lang):
    s = JMARK.sub("", read(path))
    root = "../" if lang == "id" else "../../"
    href, h2 = ("baca/", "Artikel terbaru dari tim") if lang == "id" else ("read/", "Latest articles from the team")
    block = f"""  <!-- [D10-JURNAL] mulai -->
    <section class="section--tight" aria-labelledby="jd-latest-h" data-jd-latest data-root="{root}" data-jd-href="{href}" data-limit="12" hidden>
      <div class="container">
        <h2 id="jd-latest-h" style="margin-bottom:var(--s3)">{h2}</h2>
        <div class="cards cards--2" data-jd-cards></div>
      </div>
    </section>
  <!-- [D10-JURNAL] selesai -->
"""
    scripts = f"""  <!-- [D10-JURNAL] mulai -->
  <script src="{root}assets/data/jurnal.js" defer></script>
  <script src="{root}assets/js/jurnal-dinamis.js" defer></script>
  <!-- [D10-JURNAL] selesai -->
"""
    # penanda judul/pengantar agar pengaturan portal bisa menggantinya (idempoten)
    s = re.sub(r'(<section class="page-hero">.*?<h1)(?![^>]*data-jd-h1)', r'\1 data-jd-h1', s, count=1, flags=re.S)
    s = re.sub(r'(<section class="page-hero">.*?<p class="lead")(?![^>]*data-jd-lead)', r'\1 data-jd-lead', s, count=1, flags=re.S)
    i = s.index('<section class="section--tight"', s.index('page-hero'))
    s = s[:i] + block[2:] + "    " + s[i:]
    s = s.replace("</body>", scripts + "</body>", 1)
    write(path, s)

def jurnal_sitemap():
    s = read("sitemap.xml"); add = ""
    for loc in ("https://www.doing-architecture.com/jurnal/baca/", "https://www.doing-architecture.com/en/journal/read/"):
        if f"<loc>{loc}</loc>" in s: continue
        add += f"""  <url>
    <loc>{loc}</loc>
    <lastmod>2026-12-03</lastmod>
    <priority>0.4</priority>
    <xhtml:link rel="alternate" hreflang="id" href="https://www.doing-architecture.com/jurnal/baca/"/>
    <xhtml:link rel="alternate" hreflang="en" href="https://www.doing-architecture.com/en/journal/read/"/>
    <xhtml:link rel="alternate" hreflang="x-default" href="https://www.doing-architecture.com/jurnal/baca/"/>
  </url>
"""
    if add: write("sitemap.xml", s.replace("</urlset>", add + "</urlset>"))

# berkas data awal (jangan timpa bila sudah diekspor dari portal)
if not os.path.exists(os.path.join(SITE, "assets/data/jurnal.js")):
    write("assets/data/jurnal.js", "/* doing architecture — data artikel jurnal dinamis.\n   Diekspor dari portal (D10 › Jurnal). Unggah ke assets/data/ di hosting. Hanya status \"tayang\" yang dibaca situs. */\nwindow.DA_JURNAL = [];\nwindow.DA_JURNAL_SETTINGS = {};\n")
jurnal_read("id"); jurnal_read("en")
jurnal_inject("jurnal/index.html", "id"); jurnal_inject("en/journal/index.html", "en")
jurnal_sitemap()
print("d10 jurnal ok")
