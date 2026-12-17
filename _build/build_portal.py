#!/usr/bin/env python3
"""Generator sekali-pakai untuk portal mock do/ing architecture."""
import os, sys, time
V = time.strftime("%Y%m%d%H%M")   # versi aset → paksa browser memuat file terbaru setelah build
OUT = os.path.join(os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else (os.environ.get("DA_SITE") or os.path.dirname(os.path.dirname(os.path.abspath(__file__))))), "portal")

DECKS = [  # kode, folder, label menu, judul halaman
 ("D0", "dashboard", "Dashboard", "Dashboard pusat"),
 ("D1", "data", "Master data", "Master data &amp; data pool"),
 ("D2", "crm", "CRM", "CRM &amp; penawaran"),
 ("D3", "perencanaan", "Perencanaan", "Perencanaan proyek"),
 ("D4", "konstruksi", "Konstruksi", "Konstruksi — lapangan"),
 ("D5", "pengadaan", "Pengadaan", "Pengadaan &amp; logistik"),
 ("D6", "finance", "Finance", "Finance &amp; cost control"),
 ("D7", "hr", "HR", "HR &amp; tenaga kerja"),
 ("D8", "administrasi", "Administrasi", "Administrasi &amp; legal"),
 ("D9", "serah-terima", "Serah terima", "Serah terima &amp; pemeliharaan"),
 ("D10", "jurnal", "Jurnal &amp; situs", "Jurnal &amp; situs"),
 ("D11", "akses", "Akses &amp; akun", "Admin pengguna &amp; akses"),
]

def _esc_nav(lst): return [(l.replace("&", "&amp;"), f) for l, f in lst]
# sub-halaman per deck (dipakai build_d3_*, build_ops, build_plus, build_portal)
SUBNAV = {
 "D1": _esc_nav([("Vendor & data pool", "data"), ("AHSP master", "data/ahsp"), ("DHSP master", "data/dhsp"), ("Harga dasar per kota", "data/harga"), ("Spesifikasi material", "data/spesifikasi")]),
 "D3": _esc_nav([
       ("Ringkasan", "perencanaan"),
       ("Kontrak", "perencanaan/kontrak"),
       ("Bahan, Jasa & Sewa", "perencanaan/harga"),
       ("Rekapitulasi", "perencanaan/rekapitulasi"),
       ("RAB", "perencanaan/rab"),
       ("RAP", "perencanaan/rap"),
       ("Spesifikasi Teknik", "perencanaan/spesifikasi"),
       ("Backup Volume", "perencanaan/volume"),
       ("Perkiraan Tenaga Kerja", "perencanaan/tenaga-kerja"),
       ("DHSP", "perencanaan/dhsp"),
       ("AHSP", "perencanaan/ahsp"),
       ("Jadwal & Kurva S", "perencanaan/jadwal"),
       ("Kalender & Material", "perencanaan/kalender"),
       ("Teknik", "perencanaan/teknik"),
       ("Pengawasan", "perencanaan/pengawasan"),
       ("Dokumen", "perencanaan/dokumen")]),
 # Konstruksi. Entri ke-3 = deck hak akses bila berbeda (RAPL memuat angka RAP → akses Perencanaan/D3).
 "D4": [("Ringkasan", "konstruksi"), ("Input lapangan", "konstruksi/lapangan"), ("Harian", "konstruksi/harian"),
        ("Absensi", "konstruksi/absensi"), ("Mingguan", "konstruksi/mingguan"), ("Bulanan", "konstruksi/bulanan"),
        ("Opname", "konstruksi/opname"), ("RAPL (realisasi biaya)", "konstruksi/rapl", "D3"), ("Material", "konstruksi/material"),
        ("Inspeksi &amp; K3", "konstruksi/inspeksi"), ("NCR", "konstruksi/ncr"), ("Perubahan", "konstruksi/perubahan"), ("Berita acara", "konstruksi/berita-acara")],
 "D5": _esc_nav([("RFQ, PO & penerimaan", "pengadaan"), ("Stok, waste & MOS", "pengadaan/stok")]),
 "D6": _esc_nav([("Tagihan & Scan Nota", "finance"), ("Pengeluaran & Opname Tukang", "finance/pengeluaran"), ("Jurnal Proyek", "finance/jurnal"),
       ("Cost Control", "finance/cost-control"), ("Paket tagihan termin", "finance/billing"), ("Kas kecil", "finance/kas-kecil"),
       ("Arus kas & Earned RAP", "finance/arus-kas"), ("Pajak", "finance/pajak"), ("Laporan keuangan proyek", "finance/laporan")]),
 "D7": _esc_nav([("Pekerja proyek & upah", "hr"), ("Mandor, kasbon & lembur", "hr/mandor")]),
 # tingkat perusahaan (bukan per proyek)
 "CO_D6": _esc_nav([("Ringkasan", "perusahaan/finance"), ("Laporan keuangan", "perusahaan/finance/laporan"), ("Jurnal umum & akun", "perusahaan/finance/jurnal")]),
 "CO_D7": _esc_nav([("Ringkasan", "perusahaan/hr"), ("Karyawan perusahaan", "perusahaan/hr/karyawan"), ("Absensi & cuti", "perusahaan/hr/absensi"), ("Penggajian", "perusahaan/hr/gaji")]),
 "CO_D8": _esc_nav([("Ringkasan", "perusahaan/administrasi"), ("Surat & arsip", "perusahaan/administrasi/surat"), ("Legalitas & izin usaha", "perusahaan/administrasi/legal"),
       ("Aset & inventaris", "perusahaan/administrasi/aset"), ("Kontrak & langganan", "perusahaan/administrasi/kontrak")]),
 "D8": _esc_nav([("Surat, legal & rapat", "administrasi"), ("Perizinan PBG / SIMBG", "administrasi/perizinan")]),
}
PLUS_SC = ["assets/plus-biaya.js", "assets/plus-teknik.js"]
PLUS_ST = ["assets/css/plus.css"]

# Hierarki menu (sidebar). Kode deck tetap dipakai untuk hak akses divisi; halaman proyek mengikuti proyek aktif.
# (kode, folder, label, tier minimum opsional)
NAV = [
 ("Perusahaan", [
  ("D0", "dashboard", "Dashboard perusahaan"),
  ("D0", "proyek", "Daftar proyek"),
  ("D0", "perusahaan/klien", "Klien", "Team Leader"),
  ("D2", "crm", "CRM"),
  ("D6", "perusahaan/finance", "Finance"),
  ("D7", "perusahaan/hr", "HR"),
  ("D5", "perusahaan/pengadaan", "Pengadaan"),
  ("D8", "perusahaan/administrasi", "Administrasi"),
  ("D1", "data", "Master data"),
  ("D10", "jurnal", "Jurnal &amp; situs"),
  ("D11", "akses", "Akses &amp; akun"),
 ]),
 ("Proyek", [
  ("D0", "proyek/dashboard", "Dashboard proyek"),
  ("D3", "perencanaan", "Perencanaan"),
  ("D4", "konstruksi", "Konstruksi"),
  ("D5", "pengadaan", "Pengadaan"),
  ("D6", "finance", "Finance"),
  ("D7", "hr", "HR"),
  ("D8", "administrasi", "Administrasi"),
  ("D9", "serah-terima", "Serah terima"),
  ("D0", "proyek/klien", "Portal klien"),
 ]),
]
def nav_match(folder):
    """Entri NAV dengan prefiks folder terpanjang → (grup, entri) atau (None, None)."""
    best = (None, None, -1)
    for g, items in NAV:
        for it in items:
            f = it[1]
            if (folder == f or folder.startswith(f + "/")) and len(f) > best[2]:
                best = (g, it, len(f))
    return best[0], best[1]

NUM = ' class="num"'
AC = ' aria-current="page"'

def table(headers, rows, caption=None, num_cols=(), foot=None, cls=""):
    th = "".join(f'<th scope="col"{NUM if i in num_cols else ""}>{h}</th>' for i, h in enumerate(headers))
    body = "\n".join("<tr>" + "".join(f'<td{NUM if i in num_cols else ""}>{c}</td>' for i, c in enumerate(r)) + "</tr>" for r in rows)
    cap = f"<caption>{caption}</caption>" if caption else ""
    tf = ""
    if foot:
        tf = "<tfoot><tr>" + "".join(f'<td{NUM if i in num_cols else ""}>{c}</td>' for i, c in enumerate(foot)) + "</tr></tfoot>"
    return f'<div class="table-wrap"><table class="table {cls}">{cap}<thead><tr>{th}</tr></thead><tbody>\n{body}\n</tbody>{tf}</table></div>'

def _ico(paths, cls="navico", size=16):
    return (f'<svg class="{cls}" viewBox="0 0 24 24" width="{size}" height="{size}" '
            f'fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" '
            f'stroke-linejoin="round" aria-hidden="true">{paths}</svg>')

NAV_ICONS = {
    "dashboard": '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
    "proyek": '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/>',
    "perusahaan/klien": '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    "crm": '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
    "perusahaan/finance": '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/><path d="M6 15h4"/>',
    "perusahaan/hr": '<circle cx="12" cy="8" r="4"/><path d="M4 20a8 8 0 0 1 16 0"/>',
    "perusahaan/pengadaan": '<path d="M12 2L3 7v10l9 5 9-5V7l-9-5z"/><path d="M3 7l9 5 9-5"/><path d="M12 22V12"/>',
    "perusahaan/administrasi": '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8M8 17h5"/>',
    "data": '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.66 3.58 3 8 3s8-1.34 8-3V5"/><path d="M4 12c0 1.66 3.58 3 8 3s8-1.34 8-3"/>',
    "jurnal": '<path d="M2 4h7a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H2V4z"/><path d="M22 4h-7a3 3 0 0 0-3 3v13a2 2 0 0 1 2-2h8V4z"/>',
    "akses": '<path d="M12 2l8 4v6c0 5-3.4 9.4-8 10-4.6-.6-8-5-8-10V6l8-4z"/><path d="M9 12l2 2 4-4"/>',
    "proyek/dashboard": '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 6-7"/>',
    "perencanaan": '<path d="M3 21L21 3"/><path d="M15 3h6v6"/><path d="M4 10V4h6"/><path d="M14 20h6v-6"/>',
    "konstruksi": '<path d="M3 18h18"/><path d="M5 18v-3a7 7 0 0 1 14 0v3"/><path d="M12 8V4"/>',
    "pengadaan": '<path d="M12 2L3 7v10l9 5 9-5V7l-9-5z"/><path d="M3 7l9 5 9-5"/><path d="M12 22V12"/>',
    "finance": '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/><path d="M6 15h4"/>',
    "hr": '<circle cx="9" cy="7" r="3.5"/><path d="M2 20a7 7 0 0 1 14 0"/><circle cx="17" cy="9" r="2.5"/><path d="M17 14a5 5 0 0 1 5 6"/>',
    "administrasi": '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8M8 17h5"/>',
    "serah-terima": '<circle cx="12" cy="12" r="9"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/>',
    "proyek/klien": '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><path d="M15 3h6v6"/><path d="M10 14L21 3"/>',
}

BRAND_MARK = '<svg class="topbar__mark" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><rect x="1" y="1" width="22" height="22" rx="3" fill="#ffffff"/><path d="M14.5 6L9.5 18" stroke="#0e0e0e" stroke-width="2.6" stroke-linecap="round"/></svg>'

def shell(code, folder, title, intro, body, scripts=(), subnav=None, doc_title=None, styles=(), min_tier=None, libs=()):
    """Kerangka halaman deck portal.
    code    : kode deck, mis. "D3" (menentukan menu aktif & hak akses)
    folder  : folder di bawah portal/, boleh bertingkat, mis. "perencanaan/rab"
    scripts : file JS tambahan relatif ke portal/, mis. ["assets/d4-progres.js"]. store.js, portal.js, report.js,
              forms.js SELALU dimuat (jangan dicantumkan). Data seed proyek dimuat otomatis oleh DAStore.ready() lewat api/data.php.
    styles  : file CSS tambahan relatif ke portal/, mis. ["assets/css/d4.css"]
    libs    : pustaka master besar yang dimuat sebelum halaman tampil, mis. ["ahsp:PUPR", "material:riil"] (lihat DAStore.loadLib)
    subnav  : daftar (label, folder) untuk tab sub-halaman di dalam deck (opsional)
    """
    P = "../" * (folder.count("/") + 1)          # jalur ke folder portal/
    grp, cur = nav_match(folder)
    rows = []
    for g, items in NAV:
        head = g if g == "Perusahaan" else 'Proyek <span class="sidenav__proj" data-active-project></span>'
        rows.append(f'        <li class="sidenav__group" role="presentation" data-navgroup="{g}">{head}</li>')
        for it in items:
            c, f, lbl = it[0], it[1], it[2]
            mt = f' data-min-tier="{it[3]}"' if len(it) > 3 else ""
            ico = _ico(NAV_ICONS.get(f, '<circle cx="12" cy="12" r="4"/>'))
            rows.append(f'        <li><a href="{P}{f}/" data-deck="{c}"{mt}{AC if cur is it else ""}>{ico}<span>{lbl}</span></a></li>')
    nav = "\n".join(rows)
    if cur is not None and len(cur) > 3 and not min_tier:
        min_tier = cur[3]
    scope_label = "Perusahaan" if grp == "Perusahaan" else '<span data-active-project>Proyek</span>'
    sub = ""
    if subnav:
        def _sub(t):
            dk = ' data-deck="' + t[2] + '"' if len(t) > 2 else ""
            return f'<li><a href="{P}{t[1]}/"{dk}{AC if t[1] == folder else ""}>{t[0]}</a></li>'
        items = "".join(_sub(t) for t in subnav)
        sub = f'      <nav class="subnav" aria-label="Sub-halaman {title}"><ul>{items}</ul></nav>\n'
    core = ["assets/store.js", "assets/ui.js", "assets/cropper.js", "assets/portal.js", "assets/report.js", "assets/forms.js", "assets/topbar.js"]
    extra_lines = []
    for x in scripts:
        if x in core:
            continue
        if x == "data/lib.js":
            extra_lines.append(f'  <script src="{P}api/data.php?action=seed_asset&amp;file=lib" defer></script>\n')
        elif x.startswith("../assets/data/"):
            extra_lines.append(f'  <script src="{P}{x}" defer></script>\n')
        else:
            extra_lines.append(f'  <script src="{P}{x}?v={V}" defer></script>\n')
    extra = "".join(extra_lines)
    css = "".join(f'  <link rel="stylesheet" href="{P}{x}?v={V}">\n' for x in styles)
    html = f'''<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content">
  <meta name="robots" content="noindex, nofollow">
  <title>{code} {doc_title or title} — Portal do/ing architecture</title>
  <meta name="description" content="Portal internal do/ing architecture: {doc_title or title}.">
  <link rel="icon" href="{P}../favicon.svg" type="image/svg+xml">
  <link rel="manifest" href="{P}manifest.webmanifest">
  <meta name="theme-color" content="#111111">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <link rel="stylesheet" href="{P}assets/portal.css?v={V}">
  <link rel="stylesheet" href="{P}assets/css/topbar.css?v={V}">
  <link rel="stylesheet" href="{P}assets/css/nav.css?v={V}">
  <link rel="stylesheet" href="{P}assets/css/security.css?v={V}">
  <link rel="stylesheet" href="{P}assets/css/cropper.css?v={V}">
  <link rel="stylesheet" href="{P}assets/css/table-nav.css?v={V}">
{css}  <script src="{P}assets/store.js?v={V}" defer></script>
  <script src="{P}assets/ui.js?v={V}" defer></script>
  <script src="{P}assets/cropper.js?v={V}" defer></script>
  <script src="{P}assets/portal.js?v={V}" defer></script>
  <script src="{P}assets/report.js?v={V}" defer></script>
  <script src="{P}assets/forms.js?v={V}" defer></script>
  <script src="{P}assets/topbar.js?v={V}" defer></script>
  <script src="{P}assets/table-nav.js?v={V}" defer></script>
{extra}</head>
<body data-deck="{code}" data-base="{P}" data-scope="{"perusahaan" if grp == "Perusahaan" else "proyek"}"{f' data-min-tier="{min_tier}"' if min_tier else ""}{f' data-libs="{" ".join(libs)}"' if libs else ""}>
  <a class="skip-link" href="#isi">Langsung ke isi</a>
  <header class="topbar">
    <a class="topbar__brand" href="{P}dashboard/">{BRAND_MARK}<span class="topbar__word">do<span>/</span>ing <span class="topbar__sub">portal</span></span></a>
    <div class="topbar__project">
      <span class="topbar__mode" title="{"Halaman perusahaan merekap semua proyek; proyek aktif tidak dipakai di sini." if grp == "Perusahaan" else "Halaman ini memakai data proyek aktif."}">{"Perusahaan" if grp == "Perusahaan" else "Proyek"}</span>
      <label for="project-select">Proyek aktif</label>
      <select id="project-select">
        <option value="">Memuat proyek…</option>
      </select>
      <a class="topbar__add" href="{P}proyek/" data-add-project hidden title="Tambah atau kelola proyek (CEO &amp; Head)">+ Proyek</a>
    </div>
    <span class="topbar__spacer"></span>
    <span class="topbar__sync" id="sync-badge" data-sync-badge aria-live="polite" hidden></span>
    <span class="topbar__user" data-user-name>—</span>
    <span class="role-chip" data-role-label>—</span>
    <button class="btn-logout" id="logout" type="button">Keluar</button>
  </header>
  <div class="layout">
    <nav class="sidenav" aria-label="Menu deck">
      <ul>
{nav}
      </ul>
    </nav>
    <main id="isi" class="content">
      <header>
        <p class="muted small">{scope_label}</p>
        <h1>{title}</h1>
        <p>{intro}</p>
      </header>
{sub}{body}
      <p class="portal-footer">Portal internal do/ing architecture · data proyek disinkronkan ke server bila terhubung dan tersimpan sementara di browser ini saat offline.</p>
    </main>
  </div>
</body>
</html>
'''
    d = os.path.join(OUT, folder)
    os.makedirs(d, exist_ok=True)
    with open(os.path.join(d, "index.html"), "w", encoding="utf-8") as f:
        f.write(html)

# ================================================================ LOGIN
def login():
    eye_svg = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z"/><circle cx="12" cy="12" r="3"/></svg>'
    shield_svg = _ico('<path d="M12 2l8 4v6c0 5-3.4 9.4-8 10-4.6-.6-8-5-8-10V6l8-4z"/><path d="M9 12l2 2 4-4"/>', cls="login-ico", size=15)
    html = f'''<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content">
  <meta name="robots" content="noindex, nofollow">
  <title>Masuk — Portal do/ing architecture</title>
  <meta name="description" content="Halaman masuk portal internal do/ing architecture.">
  <link rel="icon" href="../favicon.svg" type="image/svg+xml">
  <link rel="manifest" href="manifest.webmanifest">
  <meta name="theme-color" content="#111111">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <link rel="stylesheet" href="assets/portal.css?v={V}">
  <link rel="stylesheet" href="assets/css/security.css?v={V}">
  <script src="assets/store.js?v={V}" defer></script>
  <script src="assets/ui.js?v={V}" defer></script>
  <script src="assets/portal.js?v={V}" defer></script>
</head>
<body data-page="login" data-base="./">
  <a class="skip-link" href="#isi">Langsung ke isi</a>
  <main id="isi" class="login-page">
    <div class="login-shell">
      <div class="login-sheetbar" aria-hidden="true"><span>{shield_svg} PORTAL INTERNAL · AKSES TERBATAS</span><span>do/ing</span></div>
      <header class="login-head">
        <a class="login-brand" href="../">{BRAND_MARK}<span>do/ing architecture</span></a>
        <h1>Masuk ke portal internal</h1>
        <p class="muted small">Gunakan akun resmi do/ing architecture. Sesi otomatis berakhir setelah 30 menit tidak aktif.</p>
        <p id="current-session" class="muted small" hidden>Sesi aktif di browser ini: <span></span> · <a href="dashboard/">Lanjutkan ke Dashboard →</a></p>
      </header>
      <div class="login-box login-box--single">
        <section class="panel" aria-labelledby="h-login">
          <div class="login-tabs" role="tablist" aria-label="Pilih mode akses">
            <button type="button" class="login-tab is-active" role="tab" aria-selected="true" id="tab-login" data-auth-tab="login">Masuk</button>
            <button type="button" class="login-tab" role="tab" aria-selected="false" id="tab-register" data-auth-tab="register">Daftar Akun</button>
          </div>
          <h2 id="h-login">Masuk dengan akun</h2>
          <form id="login-form" class="form" style="grid-template-columns:1fr" novalidate>
            <div class="hp" aria-hidden="true"><label for="hp-website">Website</label><input id="hp-website" name="website" tabindex="-1" autocomplete="off"></div>
            <div class="field">
              <label for="username">Nama pengguna</label>
              <input id="username" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required>
            </div>
            <div class="field">
              <label for="password">Kata sandi</label>
              <div class="pw-wrap">
                <input id="password" name="password" type="password" autocomplete="current-password" required>
                <button class="pw-toggle" type="button" data-pw-toggle="password" aria-label="Tampilkan kata sandi" aria-pressed="false">{eye_svg}</button>
              </div>
            </div>
            <div class="field" id="captcha-field">
              <label for="captcha-input">Verifikasi keamanan (CAPTCHA)</label>
              <div class="captcha-row">
                <div class="captcha-img" id="captcha-img" aria-live="polite">Memuat…</div>
                <button class="btn btn--sm captcha-refresh" id="captcha-refresh" type="button" aria-label="Muat ulang kode verifikasi" title="Ganti soal">↻</button>
              </div>
              <input id="captcha-input" name="captcha" type="text" inputmode="text" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" placeholder="Ketik kode pada gambar di atas" required>
            </div>
            <p id="login-msg" class="form-msg" role="alert" hidden></p>
            <button class="btn btn--primary btn--block" id="login-submit" type="submit">Masuk</button>
          </form>
          <form id="register-form" class="form" style="grid-template-columns:1fr" novalidate hidden>
            <div class="hp" aria-hidden="true"><label for="reg-website">Website</label><input id="reg-website" name="website" tabindex="-1" autocomplete="off"></div>
            <div class="field">
              <label for="reg-name">Nama lengkap</label>
              <input id="reg-name" name="fullname" autocomplete="name" maxlength="80" placeholder="Nama lengkap Anda" required>
            </div>
            <div class="field">
              <label for="reg-user">Nama pengguna</label>
              <input id="reg-user" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="32" placeholder="Mis. budi.santoso" required>
              <span class="hint">3–32 karakter: huruf, angka, titik, minus, atau garis bawah.</span>
            </div>
            <div class="field">
              <label for="reg-div">Divisi</label>
              <select id="reg-div" name="division" required>
                <option value="">— Pilih divisi —</option>
                <option value="Desain">Desain</option>
                <option value="Konstruksi">Konstruksi</option>
                <option value="Finance">Finance</option>
                <option value="HR">HR</option>
                <option value="Administrasi">Administrasi</option>
              </select>
            </div>
            <div class="field">
              <label for="reg-role">Role pekerjaan / jabatan</label>
              <select id="reg-role" name="studioRole">
                <option value="">— Pilih role pekerjaan —</option>
              </select>
            </div>
            <div class="field" id="reg-role-other-wrap" hidden>
              <label for="reg-role-other">Tulis role pekerjaan</label>
              <input id="reg-role-other" maxlength="80" placeholder="Mis. BIM Coordinator, Landscape Architect">
            </div>
            <div class="field">
              <span class="label-like"><strong>Foto profil 1:1</strong> <span class="badge badge--bad" style="font-size:.66rem;vertical-align:middle">Wajib</span></span>
              <div class="sig-field">
                <div class="u-photo-prev" id="reg-photo-prev"><span class="muted small">1:1</span></div>
                <div class="btn-row">
                  <button type="button" class="btn btn--sm" id="reg-photo-btn">Unggah foto 1:1</button>
                  <button type="button" class="btn btn--sm btn--danger" id="reg-photo-clear" hidden>Hapus</button>
                </div>
                <input type="file" id="reg-photo-file" class="sr-only" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp">
              </div>
              <span class="hint">Wajib diunggah saat mendaftar akun. Otomatis dipotong persegi 1:1.</span>
            </div>
            <div class="field">
              <label for="reg-pass">Kata sandi</label>
              <div class="pw-wrap">
                <input id="reg-pass" name="password" type="password" autocomplete="new-password" required>
                <button class="pw-toggle" type="button" data-pw-toggle="reg-pass" aria-label="Tampilkan kata sandi" aria-pressed="false">{eye_svg}</button>
              </div>
            </div>
            <div class="field">
              <label for="reg-pass2">Ulangi kata sandi</label>
              <div class="pw-wrap">
                <input id="reg-pass2" name="password2" type="password" autocomplete="new-password" required>
                <button class="pw-toggle" type="button" data-pw-toggle="reg-pass2" aria-label="Tampilkan kata sandi" aria-pressed="false">{eye_svg}</button>
              </div>
            </div>
            <div id="reg-captcha-slot"></div>
            <p id="reg-msg" class="form-msg" role="status" hidden></p>
            <button class="btn btn--primary btn--block" id="reg-submit" type="submit">Daftar Akun</button>
          </form>
          <form id="login-2fa-form" class="form sec-l2" style="grid-template-columns:1fr" novalidate hidden>
            <p class="muted small" id="l2-hint">Perangkat ini belum dikenal. Buka aplikasi autentikator di ponsel, lalu masukkan kode 6 digit. Setelah itu perangkat ini diingat 30 hari.</p>
            <p class="small sec-l2__who">Akun: <strong id="l2-user"></strong></p>
            <div class="field">
              <label for="l2-code" id="l2-label">Kode 6 digit</label>
              <input id="l2-code" name="code" class="sec-otp" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]*" maxlength="6" autocapitalize="off" spellcheck="false" placeholder="000000" required>
            </div>
            <p id="l2-msg" class="form-msg" role="alert" hidden></p>
            <button class="btn btn--primary btn--block" id="l2-submit" type="submit" disabled>Verifikasi</button>
            <div class="sec-l2__alt"><button type="button" class="sec-linkbtn" id="l2-toggle">Pakai kode cadangan</button><button type="button" class="sec-linkbtn" id="l2-back">Kembali</button></div>
          </form>
          <p class="muted small" id="auth-foot-note" style="margin-top:16px">Belum punya akun? Pilih tab <strong>Daftar Akun</strong> di atas. Akun aktif setelah disetujui oleh CEO atau Head divisi.</p>
        </section>
      </div>
      <p class="muted small" style="margin-top:16px;text-align:center"><a href="../">← Kembali ke situs</a></p>
    </div>
  </main>
</body>
</html>
'''
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, "index.html"), "w", encoding="utf-8") as f:
        f.write(html)

# ================================================================ Daftar & tambah proyek
def dproyek():
    body = '<div id="proyek-app" class="fx"><p class="muted">Memuat daftar proyek…</p></div>'
    shell("D0", "proyek", "Proyek", "Daftar semua proyek. CEO dan Head bisa menambah proyek baru; data proyek baru (RAB, AHSP, jadwal, laporan) diisi langsung di web.",
          body, scripts=["assets/proyek.js"], doc_title="Daftar & tambah proyek")

if __name__ == "__main__":
    # Deck portal lainnya dibangun oleh generator masing-masing (build_core.py, build_ops.py,
    # build_d3_*.py, build_d4_*.py, build_d10.py) yang mengimpor shell() dari file ini.
    login(); dproyek()
    print("ok")
