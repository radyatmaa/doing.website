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
 "D1": _esc_nav([("Vendor & data pool", "data"), ("AHSP master", "data/ahsp"), ("DHSP master", "data/dhsp"), ("Harga dasar per kota", "data/harga")]),
 "D3": _esc_nav([("Ringkasan", "perencanaan"), ("Kontrak", "perencanaan/kontrak"), ("RAB (kontrak/tender)", "perencanaan/rab"), ("RAP (acuan pelaksanaan)", "perencanaan/rap"),
       ("RAPL (realisasi lapangan)", "perencanaan/rapl"), ("AHSP", "perencanaan/ahsp"), ("DHSP", "perencanaan/dhsp"), ("Bahan, Jasa & Sewa", "perencanaan/harga"),
       ("Jadwal & Kurva S", "perencanaan/jadwal"), ("Teknik: gambar, MAR, RFI, EOT", "perencanaan/teknik"), ("Pengawasan", "perencanaan/pengawasan"), ("Dokumen unggah", "perencanaan/dokumen")]),
 "D5": _esc_nav([("PO & penerimaan", "pengadaan"), ("Stok, waste & MOS", "pengadaan/stok")]),
 "D6": _esc_nav([("Tagihan & cost control", "finance"), ("Paket tagihan termin", "finance/billing"), ("Pajak", "finance/pajak"),
       ("Arus kas & Earned RAP", "finance/arus-kas"), ("Kas kecil", "finance/kas-kecil"), ("Laporan keuangan proyek", "finance/laporan")]),
 "D7": _esc_nav([("Pekerja proyek & upah", "hr"), ("Mandor, kasbon & lembur", "hr/mandor")]),
 # tingkat perusahaan (bukan per proyek)
 "CO_D6": _esc_nav([("Ringkasan", "perusahaan/finance"), ("Laporan keuangan", "perusahaan/finance/laporan"), ("Jurnal umum & akun", "perusahaan/finance/jurnal")]),
 "CO_D7": _esc_nav([("Ringkasan", "perusahaan/hr"), ("Karyawan perusahaan", "perusahaan/hr/karyawan"), ("Absensi & cuti", "perusahaan/hr/absensi"), ("Penggajian", "perusahaan/hr/gaji")]),
 "CO_D8": _esc_nav([("Ringkasan", "perusahaan/administrasi"), ("Surat & arsip", "perusahaan/administrasi/surat"), ("Legalitas & izin usaha", "perusahaan/administrasi/legal"),
       ("Aset & inventaris", "perusahaan/administrasi/aset"), ("Kontrak & langganan", "perusahaan/administrasi/kontrak")]),
 "D8": _esc_nav([("Surat & legal", "administrasi"), ("Perizinan PBG / SIMBG", "administrasi/perizinan")]),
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

def shell(code, folder, title, intro, body, scripts=(), subnav=None, doc_title=None, styles=(), min_tier=None):
    """Kerangka halaman deck portal.
    code    : kode deck, mis. "D3" (menentukan menu aktif & hak akses)
    folder  : folder di bawah portal/, boleh bertingkat, mis. "perencanaan/rab"
    scripts : file JS tambahan relatif ke portal/, mis. ["assets/d4-progres.js"]. store.js, portal.js, report.js,
              forms.js SELALU dimuat (jangan dicantumkan). Data seed proyek dimuat otomatis oleh DAStore.ready() lewat api/data.php.
    styles  : file CSS tambahan relatif ke portal/, mis. ["assets/css/d4.css"]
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
            rows.append(f'        <li><a href="{P}{f}/" data-deck="{c}"{mt}{AC if cur is it else ""}>{lbl}</a></li>')
    nav = "\n".join(rows)
    if cur is not None and len(cur) > 3 and not min_tier:
        min_tier = cur[3]
    scope_label = "Perusahaan" if grp == "Perusahaan" else '<span data-active-project>Proyek</span>'
    sub = ""
    if subnav:
        items = "".join(f'<li><a href="{P}{f}/"{AC if f==folder else ""}>{lbl}</a></li>' for lbl, f in subnav)
        sub = f'      <nav class="subnav" aria-label="Sub-halaman {title}"><ul>{items}</ul></nav>\n'
    core = ["assets/store.js", "assets/ui.js", "assets/portal.js", "assets/report.js", "assets/forms.js", "assets/topbar.js"]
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
  <link rel="stylesheet" href="{P}assets/portal.css?v={V}">
  <link rel="stylesheet" href="{P}assets/css/topbar.css?v={V}">
  <link rel="stylesheet" href="{P}assets/css/nav.css?v={V}">
{css}  <script src="{P}assets/store.js?v={V}" defer></script>
  <script src="{P}assets/ui.js?v={V}" defer></script>
  <script src="{P}assets/portal.js?v={V}" defer></script>
  <script src="{P}assets/report.js?v={V}" defer></script>
  <script src="{P}assets/forms.js?v={V}" defer></script>
  <script src="{P}assets/topbar.js?v={V}" defer></script>
{extra}</head>
<body data-deck="{code}" data-base="{P}" data-scope="{"perusahaan" if grp == "Perusahaan" else "proyek"}"{f' data-min-tier="{min_tier}"' if min_tier else ""}>
  <a class="skip-link" href="#isi">Langsung ke isi</a>
  <header class="topbar">
    <a class="topbar__brand" href="{P}dashboard/">do<span>/</span>ing <span class="topbar__sub">portal</span></a>
    <div class="topbar__project">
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
    html = f'''<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content">
  <meta name="robots" content="noindex, nofollow">
  <title>Masuk — Portal do/ing architecture</title>
  <meta name="description" content="Halaman masuk portal internal do/ing architecture.">
  <link rel="icon" href="../favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="assets/portal.css?v={V}">
  <script src="assets/store.js?v={V}" defer></script>
  <script src="assets/ui.js?v={V}" defer></script>
  <script src="assets/portal.js?v={V}" defer></script>
</head>
<body data-page="login" data-base="./">
  <a class="skip-link" href="#isi">Langsung ke isi</a>
  <main id="isi" class="login-page">
    <div class="login-shell">
      <header class="login-head">
        <a class="login-brand" href="../">do<span>/</span>ing architecture · portal</a>
        <h1>Masuk ke portal internal</h1>
        <p class="muted small">Gunakan akun resmi do/ing architecture. Sesi otomatis berakhir setelah 30 menit tidak aktif.</p>
        <p id="current-session" class="muted small" hidden>Sesi aktif di browser ini: <span></span> · <a href="dashboard/">Lanjutkan ke Dashboard →</a></p>
      </header>
      <div class="login-box login-box--single">
        <section class="panel" aria-labelledby="h-login">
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
            <div class="field">
              <label for="captcha-input">Verifikasi keamanan (CAPTCHA)</label>
              <div class="captcha-row">
                <div class="captcha-img" id="captcha-img" aria-live="polite">Memuat…</div>
                <button class="btn btn--sm captcha-refresh" id="captcha-refresh" type="button" aria-label="Muat ulang kode verifikasi" title="Ganti soal">↻</button>
              </div>
              <input id="captcha-input" name="captcha" type="text" inputmode="numeric" autocomplete="off" placeholder="Ketik hasil hitungan di atas" required>
            </div>
            <p id="login-msg" class="form-msg" role="alert" hidden></p>
            <button class="btn btn--primary btn--block" id="login-submit" type="submit">Masuk</button>
          </form>
          <p class="muted small" style="margin-top:16px">Akun baru dibuat oleh CEO atau Head divisi lewat deck D11 Akses &amp; akun.</p>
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
