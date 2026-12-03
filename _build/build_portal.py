#!/usr/bin/env python3
"""Generator sekali-pakai untuk portal mock doing architecture."""
import os, sys, time
V = time.strftime("%Y%m%d%H%M")   # versi aset → paksa browser memuat file terbaru setelah build
OUT = os.path.join(sys.argv[1] if len(sys.argv) > 1 else os.environ.get("DA_SITE", "."), "portal")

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

LEIS = "DA-LEIS-2608"
LEIS_NAME = "Renovasi LEIS"
LEIS_LOC = "Sukabumi, Jawa Barat"
LEIS_LUAS = "398,15 m²"
RAB_EXACT = 575_963_422.87
BAC = 575_960_000  # nilai bulat

NUM = ' class="num"'
AC = ' aria-current="page"'
WEB = '<br><span class="badge badge--info">Form situs</span>'

def rp(n):
    neg = n < 0
    s = f"{abs(round(n)):,}".replace(",", ".")
    return ("−" if neg else "") + "Rp " + s

def rpd(n):
    return "Rp " + f"{n:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")

def jt(n):  # juta
    return rp(n * 1_000_000)

def badge(kind, text):
    return f'<span class="badge badge--{kind}">{text}</span>'

def table(headers, rows, caption=None, num_cols=(), foot=None, cls=""):
    th = "".join(f'<th scope="col"{NUM if i in num_cols else ""}>{h}</th>' for i, h in enumerate(headers))
    body = "\n".join("<tr>" + "".join(f'<td{NUM if i in num_cols else ""}>{c}</td>' for i, c in enumerate(r)) + "</tr>" for r in rows)
    cap = f"<caption>{caption}</caption>" if caption else ""
    tf = ""
    if foot:
        tf = "<tfoot><tr>" + "".join(f'<td{NUM if i in num_cols else ""}>{c}</td>' for i, c in enumerate(foot)) + "</tr></tfoot>"
    return f'<div class="table-wrap"><table class="table {cls}">{cap}<thead><tr>{th}</tr></thead><tbody>\n{body}\n</tbody>{tf}</table></div>'

def tabs(name, items):
    """items: list of (label, html)"""
    btns = "".join(f'<button role="tab" id="{name}-t{i}" aria-controls="{name}-p{i}" aria-selected="{"true" if i==0 else "false"}" tabindex="{0 if i==0 else -1}">{lbl}</button>' for i, (lbl, _) in enumerate(items))
    panels = "".join(f'<div role="tabpanel" id="{name}-p{i}" aria-labelledby="{name}-t{i}"{"" if i==0 else " hidden"}>{h}</div>' for i, (_, h) in enumerate(items))
    return f'<div class="tabs"><div role="tablist" aria-label="Bagian">{btns}</div>{panels}</div>'

def shell(code, folder, title, intro, body, scripts=(), subnav=None, doc_title=None, styles=()):
    """Kerangka halaman deck portal.
    code    : kode deck, mis. "D3" (menentukan menu aktif & hak akses)
    folder  : folder di bawah portal/, boleh bertingkat, mis. "perencanaan/rab"
    scripts : file JS tambahan relatif ke portal/, mis. ["assets/d4-progres.js"]. store.js, portal.js, report.js,
              forms.js SELALU dimuat (jangan dicantumkan). Data Excel proyek dimuat otomatis oleh DAStore.ready().
    styles  : file CSS tambahan relatif ke portal/, mis. ["assets/css/d4.css"]
    subnav  : daftar (label, folder) untuk tab sub-halaman di dalam deck (opsional)
    """
    P = "../" * (folder.count("/") + 1)          # jalur ke folder portal/
    nav = "\n".join(
        f'        <li><a href="{P}{f}/" data-deck="{c}"{AC if c==code else ""}><span class="code">{c}</span>{lbl}</a></li>'
        for c, f, lbl, _ in DECKS)
    sub = ""
    if subnav:
        items = "".join(f'<li><a href="{P}{f}/"{AC if f==folder else ""}>{lbl}</a></li>' for lbl, f in subnav)
        sub = f'      <nav class="subnav" aria-label="Sub-halaman {title}"><ul>{items}</ul></nav>\n'
    core = ["assets/store.js", "assets/ui.js", "assets/portal.js", "assets/report.js", "assets/forms.js", "assets/topbar.js"]
    extra = "".join(f'  <script src="{P}{x}?v={V}" defer></script>\n' for x in scripts if x not in core and x != "data/leis.js")
    css = "".join(f'  <link rel="stylesheet" href="{P}{x}?v={V}">\n' for x in styles)
    html = f'''<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <title>{code} {doc_title or title} — Portal doing architecture</title>
  <meta name="description" content="Portal internal doing architecture (prototipe): {doc_title or title}.">
  <link rel="icon" href="{P}../favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="{P}assets/portal.css?v={V}">
  <link rel="stylesheet" href="{P}assets/css/topbar.css?v={V}">
{css}  <script src="{P}assets/store.js?v={V}" defer></script>
  <script src="{P}assets/ui.js?v={V}" defer></script>
  <script src="{P}assets/portal.js?v={V}" defer></script>
  <script src="{P}assets/report.js?v={V}" defer></script>
  <script src="{P}assets/forms.js?v={V}" defer></script>
  <script src="{P}assets/topbar.js?v={V}" defer></script>
{extra}</head>
<body data-deck="{code}" data-base="{P}">
  <a class="skip-link" href="#isi">Langsung ke isi</a>
  <header class="topbar">
    <a class="topbar__brand" href="{P}dashboard/">doing<span>/</span><span class="topbar__sub">portal</span></a>
    <div class="topbar__project">
      <label for="project-select">Proyek aktif</label>
      <select id="project-select">
        <option value="DA-LEIS-2608" selected>DA-LEIS-2608 · Renovasi LEIS</option>
      </select>
      <a class="topbar__add" href="{P}proyek/" data-add-project hidden title="Tambah atau kelola proyek (CEO &amp; Head)">+ Proyek</a>
    </div>
    <span class="topbar__spacer"></span>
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
        <p class="muted small">{code} · <span data-active-project>DA-LEIS-2608 · Renovasi LEIS</span></p>
        <h1>{title}</h1>
        <p>{intro}</p>
      </header>
{sub}{body}
      <p class="portal-footer">Prototipe: semua isian, draf, foto, dan file tersimpan di browser ini (localStorage + IndexedDB), tidak dikirim ke server. Data DA-LEIS-2608 dari BoQ 261130; contoh lain dummy.</p>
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
    tiers = "".join(f"<option>{t}</option>" for t in ["CEO", "Head", "Team Leader", "Staff"])
    divs = "".join(f"<option>{d}</option>" for d in ["Desain", "Konstruksi", "Finance", "HR", "Administrasi"])
    html = f'''<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <title>Masuk — Portal doing architecture</title>
  <meta name="description" content="Halaman masuk portal internal doing architecture (prototipe).">
  <link rel="icon" href="../favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="assets/portal.css?v={V}">
  <script src="assets/store.js?v={V}" defer></script>
  <script src="assets/ui.js?v={V}" defer></script>
  <script src="assets/portal.js?v={V}" defer></script>
</head>
<body data-page="login" data-base="./">
  <a class="skip-link" href="#isi">Langsung ke isi</a>
  <main id="isi" class="login-page">
    <div style="width:100%;max-width:920px">
      <header>
        <a class="login-brand" href="../">doing<span>/</span>architecture · portal</a>
        <h1>Masuk ke portal internal</h1>
        <p class="mock-note"><strong>Prototipe.</strong> Login ini hanya simulasi di browser (localStorage), bukan keamanan sungguhan. Jangan memakai kata sandi asli.</p>
        <p id="current-session" class="muted small" hidden>Sesi terakhir di browser ini: <span></span></p>
      </header>
      <div class="login-box">
        <section class="panel" aria-labelledby="h-login">
          <h2 id="h-login">Masuk dengan akun</h2>
          <form id="login-form" class="form" style="grid-template-columns:1fr" novalidate>
            <div class="field"><label for="username">Nama pengguna</label><input id="username" name="username" autocomplete="username" required></div>
            <div class="field"><label for="password">Kata sandi</label><input id="password" name="password" type="password" autocomplete="current-password" required></div>
            <p id="login-msg" class="form-msg" role="alert" hidden></p>
            <button class="btn btn--primary btn--block" type="submit">Masuk</button>
          </form>
          <p class="muted small" style="margin-top:16px">Akun baru dibuat oleh CEO atau Head divisi lewat deck D11 Akses &amp; akun.</p>
        </section>
        <section class="panel" aria-labelledby="h-demo">
          <h2 id="h-demo">Pemilih peran (mode demo)</h2>
          <p class="muted small">Untuk menguji tampilan menu per peran tanpa akun. Pilihan disimpan di localStorage.</p>
          <form id="demo-form" class="form" style="grid-template-columns:1fr 1fr">
            <div class="field"><label for="tier">Tingkat</label><select id="tier" name="tier">{tiers}</select></div>
            <div class="field"><label for="division">Divisi</label><select id="division" name="division">{divs}</select></div>
            <button class="btn btn--block field--full" type="submit">Masuk sebagai peran ini</button>
          </form>
          <div class="table-wrap" style="margin-top:16px">
            <table class="table"><caption>Deck yang tampil per peran</caption>
              <thead><tr><th scope="col">Tingkat</th><th scope="col">Deck</th></tr></thead>
              <tbody>
                <tr><td>CEO</td><td>Semua deck (D0–D11)</td></tr>
                <tr><td>Head</td><td>Dashboard, deck divisi, Jurnal, Akses (akun tim divisi)</td></tr>
                <tr><td>Team Leader / Staff</td><td>Dashboard, deck divisi, Jurnal</td></tr>
              </tbody></table>
          </div>
        </section>
      </div>
      <p class="muted small" style="margin-top:16px"><a href="../">← Kembali ke situs</a></p>
    </div>
  </main>
</body>
</html>
'''
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, "index.html"), "w", encoding="utf-8") as f:
        f.write(html)

# ================================================================ Kurva S (SVG statis)
def scurve(w=640, h=260, plan=None, actual=None, today_idx=None):
    plan = plan or [0, 2, 5, 9, 15, 23, 33, 44, 55, 65, 74, 82, 89, 94, 98, 100]
    actual = actual or [0, 1, 4, 8, 13, 20, 29, 39, 51, 58]
    pad = 40
    n = len(plan) - 1
    X = lambda i: pad + (w - pad - 12) * i / n
    Y = lambda v: h - pad + 8 - (h - pad - 8) * v / 100
    pp = " ".join(f"{X(i):.1f},{Y(v):.1f}" for i, v in enumerate(plan))
    pa = " ".join(f"{X(i):.1f},{Y(v):.1f}" for i, v in enumerate(actual))
    ti = today_idx if today_idx is not None else len(actual) - 1
    grid = "".join(f'<line x1="{pad}" x2="{w-12}" y1="{Y(v):.1f}" y2="{Y(v):.1f}" stroke="#e2dfd9"/><text x="{pad-6}" y="{Y(v)+4:.1f}" font-size="10" text-anchor="end" fill="#5c5c5c">{v}%</text>' for v in (0, 25, 50, 75, 100))
    xl = "".join(f'<text x="{X(i):.1f}" y="{h-12}" font-size="10" text-anchor="middle" fill="#5c5c5c">M{i}</text>' for i in range(0, n + 1, 3))
    return f'''<svg class="chart" viewBox="0 0 {w} {h}" role="img" aria-labelledby="sc-title sc-desc">
  <title id="sc-title">Kurva S rencana vs realisasi</title>
  <desc id="sc-desc">Minggu ke-{ti}: rencana {plan[ti]} persen, realisasi {actual[ti]} persen, deviasi {actual[ti]-plan[ti]} persen.</desc>
  {grid}{xl}
  <polyline points="{pp}" fill="none" stroke="#8a8a8a" stroke-width="2" stroke-dasharray="6 4"/>
  <polyline points="{pa}" fill="none" stroke="#1a1a1a" stroke-width="3"/>
  <line x1="{X(ti):.1f}" x2="{X(ti):.1f}" y1="8" y2="{h-pad+8}" stroke="#1a1a1a" stroke-dasharray="2 3"/>
  <text x="{X(ti)+4:.1f}" y="18" font-size="11" fill="#1a1a1a">Hari ini</text>
</svg>
<p class="chart-legend"><span>Rencana</span><span class="actual">Realisasi</span></p>'''

# ================================================================ D0 Dashboard
def d0():
    plan, act = 2.37, 3.11
    card = f'''        <article class="panel project-card">
          <p class="code">{LEIS} · Design &amp; Build · Renovasi</p>
          <h2>{LEIS_NAME}</h2>
          <p class="muted small">{LEIS_LOC} · {LEIS_LUAS} · Struktur, Arsitektur, MEP, Interior</p>
          <div class="meta-row"><span>Tahap saat ini</span>{badge("info", "Konstruksi")}<span class="muted small">Desain selesai (Drawing List: Done)</span></div>
          <div class="meta-row"><span>Nilai kontrak</span><strong>{rp(BAC)}</strong><span class="muted small">RAB {rpd(RAB_EXACT)}</span></div>
          <div class="meta-row"><span>Jadwal</span><strong>Minggu ke-1 / 14</strong><span class="muted small">30 Nov 2026 – ±6 Mar 2027 · hari ke-4</span></div>
          <div class="bars" aria-label="Progres {LEIS_NAME}">
            <div class="bar"><span>Rencana s.d. hari ini</span><span class="bar__track"><span class="bar__fill" style="width:{plan}%;display:block"></span></span><span class="num">2,37%</span></div>
            <div class="bar"><span>Realisasi (contoh)</span><span class="bar__track"><span class="bar__fill bar__fill--actual" style="width:{act}%;display:block"></span></span><span class="num">3,11%</span></div>
          </div>
          <div class="meta-row"><span>Deviasi Kurva S</span>{badge("ok", "+0,74% · Lebih cepat")}<span>SPI</span>{badge("ok", "1,31 · Contoh")}</div>
          <p class="btn-row" style="margin-top:12px"><a class="btn btn--sm" href="../perencanaan/">Perencanaan</a><a class="btn btn--sm btn--primary" href="../konstruksi/">Konstruksi</a></p>
        </article>'''
    kpi = f'''      <div class="grid grid-4">
        <div class="panel kpi"><span class="label">Nilai kontrak</span><span class="value">{jt(575.96)}</span><span class="muted small">dibulatkan dari {rpd(RAB_EXACT)}</span></div>
        <div class="panel kpi"><span class="label">Minggu berjalan</span><span class="value">1 / 14</span><span class="muted small">Kamis 3 Des 2026 · hari ke-4</span></div>
        <div class="panel kpi"><span class="label">Progres rencana vs realisasi</span><span class="value">2,37% / 3,11%</span><span class="muted small">s.d. hari ke-4 · rencana minggu 1 = 4,15% · realisasi contoh</span></div>
        <div class="panel kpi"><span class="label">Luas bangunan</span><span class="value">398,15 m²</span><span class="muted small">{rp(round(RAB_EXACT/398.15))}/m² (indikatif)</span></div>
      </div>'''
    tugas = [("Mobilisasi mandor &amp; tukang, pasang bowplank", "Konstruksi", badge("warn", "Berjalan")),
             ("Pasang bedeng kerja &amp; gudang material", "Konstruksi", badge("warn", "Berjalan")),
             ("Tagih termin DP 30% ke Klien LEIS", "Finance", badge("neutral", "Belum")),
             ("Lengkapi jadwal minggu 2 (bongkaran &amp; galian)", "Perencanaan", badge("neutral", "Belum")),
             ("Daftarkan BPJS Jasa Konstruksi tenaga lapangan", "HR", badge("warn", "Berjalan"))]
    tg = "\n".join(f'<li><span><strong>{a}</strong><br><span class="muted small">{b}</span></span>{c}</li>' for a, b, c in tugas)
    approvals = [(f"PO-LEIS-001 Material persiapan (bowplank, bedeng)", rp(9_800_000), "Pengadaan"),
                 ("Termin DP 30% — tagihan ke Klien LEIS", rp(172_788_000), "Finance"),
                 ("Jadwal pelaksanaan 14 minggu (rev. 1)", "—", "Perencanaan"),
                 ("CCO-01 (contoh): tambahan titik stop kontak", rp(4_500_000), "Administrasi")]
    appr = "\n".join(f'<li><span><strong>{a}</strong><br><span class="muted small">{c} · {b}</span></span><span class="btn-row"><button class="btn btn--sm" type="button">Tinjau</button></span></li>' for a, b, c in approvals)
    warns = [("ok", "Info", "Realisasi s.d. hari ke-4 di atas rencana (3,11% vs 2,37%, contoh dari Laporan Harian)."),
             ("warn", "Perhatian", "SKK mandor perlu dicek sebelum pekerjaan struktur."),
             ("ok", "Info", "Laporan harian hari ke-4 sudah masuk (contoh).")]
    warn_html = "\n".join(f'<li><span>{t}</span>{badge(k, l)}</li>' for k, l, t in warns)
    cal = [("05 Des 2026", "Rapat progres mingguan minggu ke-1", "Konstruksi"), ("07 Des 2026", "Jatuh tempo termin DP 30%", "Finance"),
           ("10 Des 2026", "Setor PPh 21 November", "Finance"), ("08 Jan 2027", "Opname progres ≥35% (termin 2)", "Konstruksi"),
           ("31 Des 2026", "Lapor SPT Masa PPN November", "Finance"), ("06 Mar 2027", "Target selesai &amp; BAST I", "Konstruksi")]
    body = f'''{kpi}
      <div class="grid grid-2">
{card}
        <section class="panel" aria-labelledby="h-tugas"><h2 id="h-tugas">Tugas minggu ini</h2><ul class="list">{tg}</ul></section>
      </div>
      <div class="grid grid-2">
        <section class="panel" aria-labelledby="h-appr"><h2 id="h-appr">Menunggu persetujuan saya <span class="badge badge--warn" id="approval-count">4 item</span></h2><ul class="list" id="approval-list">{appr}</ul></section>
        <section class="panel" aria-labelledby="h-warn"><h2 id="h-warn">Peringatan</h2><ul class="list">{warn_html}</ul></section>
      </div>
      <section class="panel" aria-labelledby="h-cal"><h2 id="h-cal">Kalender tenggat</h2>
        {table(["Tanggal", "Tenggat", "Divisi"], cal)}
      </section>'''
    shell("D0", "dashboard", "Dashboard pusat", f"Ringkasan proyek aktif {LEIS} {LEIS_NAME}, tugas, persetujuan, dan tenggat.", body)

# ================================================================ D1 Master data

ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"]
def _leis():
    import json
    t = open(os.path.join(OUT, "data", "leis.js"), encoding="utf-8").read()
    return json.loads(t[t.index("{"):t.rindex("}") + 1])

def d1():
    D = _leis()
    used = sorted(D["ahsp"].items(), key=lambda kv: [int(x) if x.isdigit() else 0 for x in kv[0].split(".")])
    pick = [kv for kv in used if kv[1]["total"]][:8]
    ahsp = table(["Kode", "Uraian", "Satuan", "Harga satuan (HSP)", "Dasar", "Status"],
        [(k, v["name"], v["unit"] or "—", rp(v["total"]), "SE 47/SE/DK/2026", badge("ok", "Berlaku")) for k, v in pick],
        num_cols=(3,))
    ahsp += f'<p class="muted small">{len(used)} kode AHSP dipakai di RAB LEIS ({sum(1 for _, v in used if not v["total"])} masih kosong). Daftar lengkap & analisa: <a href="../perencanaan/ahsp/">D3 → AHSP</a>.</p>'
    wrows = []
    for sec in D["rab"]:
        n = sum(len(sb["items"]) for sb in sec["subs"])
        wrows.append((f'{ROMAN.index(sec["no"]) + 1}.*', f'{sec["no"]}. {sec["name"].title().replace("Mep", "MEP")}', f'{n} item', rp(sec["total"]), '<a href="../perencanaan/rab/">lihat RAB</a>'))
    wbs = table(["Kode WBS", "Seksi BoQ LEIS", "Isi", "Jumlah", "Rincian"], wrows, num_cols=(3,))
    klien = table(["Kode", "Nama", "Kontak", "Proyek", "Sumber"], [
        ("KL-001", "Klien LEIS", "08XX-XXXX-0001", "DA-LEIS-2608", "Kontrak Design &amp; Build"),
        ("KL-002", "Lead A (contoh)", "08XX-XXXX-0002", "— (lead, belum jadi proyek)", "Form situs"),
        ("KL-003", "Lead B (contoh)", "08XX-XXXX-0003", "— (lead, belum jadi proyek)", "Referensi"),
    ])
    vendor = table(["Kode", "Nama", "Jenis", "Kategori", "Rapor", "Status"], [
        ("VD-011", "Toko bangunan A (contoh)", "Vendor", "Material umum", "4,5 / 5", badge("ok", "Aktif")),
        ("VD-014", "Supplier besi B (contoh)", "Vendor", "Besi &amp; baja", "4,1 / 5", badge("ok", "Aktif")),
        ("SK-003", "Subkon MEP C (contoh)", "Subkon", "MEP listrik", "3,6 / 5", badge("warn", "Evaluasi")),
        ("MD-007", "Mandor A (contoh)", "Mandor", "Struktur &amp; sipil", "4,7 / 5", badge("ok", "Aktif")),
        ("MD-009", "Mandor B (contoh)", "Mandor", "Finishing", "2,9 / 5", badge("bad", "Diblokir")),
    ])
    tenaga = table(["Jabatan", "Skema", "Upah", "Satuan"], [
        ("Pekerja", "Harian", rp(160_000), "OH"), ("Tukang batu", "Harian", rp(180_000), "OH"),
        ("Tukang kayu", "Harian", rp(180_000), "OH"), ("Tukang besi", "Harian", rp(180_000), "OH"),
        ("Kepala tukang", "Harian", rp(210_000), "OH"), ("Mandor", "Harian", rp(250_000), "OH"),
    ], num_cols=(2,))
    material = table(["Kode", "Material / alat", "Satuan", "Harga acuan", "Update"], [
        ("M-001", "Semen PCC 50 kg", "sak", rp(68_000), "01 Des 2026"), ("M-014", "Besi ulir D13", "kg", rp(14_700), "28 Nov 2026"),
        ("M-022", "Bata merah", "bh", rp(950), "20 Nov 2026"), ("M-031", "Pasir beton", "m³", rp(345_000), "20 Nov 2026"),
        ("A-004", "Sewa concrete mixer 0,35 m³", "hari", rp(275_000), "15 Nov 2026"), ("A-009", "Sewa scaffolding (set)", "bulan", rp(45_000), "15 Nov 2026"),
    ], num_cols=(3,))
    reg = table(["Parameter", "Nilai", "Dasar", "Berlaku sejak", "Status"], [
        ("PPN", "12%", "UU HPP", "01 Jan 2025", badge("ok", "Berlaku")),
        ("PPh 4(2) jasa konstruksi — pelaksana kualifikasi kecil", "1,75%", "PP 9/2022", "21 Feb 2022", badge("ok", "Berlaku")),
        ("PPh 4(2) jasa perencanaan (bersertifikat)", "3,5%", "PP 9/2022", "21 Feb 2022", badge("ok", "Berlaku")),
        ("UMP DKI Jakarta", rp(5_396_761), "Kepgub", "01 Jan 2025", badge("neutral", "Digantikan")),
        ("UMP DKI Jakarta", "Rp X (dummy)", "Kepgub", "01 Jan 2027", badge("warn", "Menunggu")),
    ])
    body = tabs("d1", [("AHSP induk", f'<p class="meta-row"><strong>Dasar aktif: SE Bina Konstruksi No. 47/SE/DK/2026</strong>{badge("ok", "Published")}</p>' + ahsp),
                       ("Item pekerjaan / WBS", wbs), ("Klien", klien), ("Vendor / subkon / mandor", vendor),
                       ("Tenaga kerja", tenaga), ("Material &amp; alat", material), ("Parameter regulasi", reg)])
    shell("D1", "data", "Master data &amp; data pool", "Satu sumber data acuan yang dipakai semua deck.", '<section class="panel">' + body + "</section>")

# ================================================================ D2 CRM
def d2():
    cols = [("Baru", [("Lead A (contoh)", "Rumah baru · 180 m² · Depok", True), ("Lead B (contoh)", "Renovasi · 90 m² · Bekasi", True)]),
            ("Dikualifikasi", [("Lead C (contoh)", "Kantor kecil · 420 m² · Jaksel", False)]),
            ("Estimasi", [("Lead D (contoh)", "Rumah baru · 250 m² · BSD", True)]),
            ("Penawaran", [("Lead E (contoh)", "Interior · 120 m² · Jakpus", False), ("Lead F (contoh)", "Renovasi · 200 m² · Bogor", True)]),
            ("Negosiasi", [("Lead G (contoh)", "Ruko 3 lt · 360 m² · Tangsel", False)]),
            ("Menang", [("Klien LEIS", "DA-LEIS-2608 · Renovasi · Rp 575,96 jt", False)]),
            ("Kalah", [("Lead H (contoh)", "Harga · Rumah 150 m²", True)])]
    board = "".join(f'''<section class="kanban__col" aria-label="Tahap {name}"><h2>{name} <span class="muted">{len(items)}</span></h2>
      {"".join(f'<div class="lead-card{" lead-card--web" if web else ""}"><strong>{n}</strong>{d}{WEB if web else ""}</div>' for n, d, web in items)}</section>''' for name, items in cols)
    detail = f'''<section class="panel" aria-labelledby="h-lead">
        <div class="panel__head"><h2 id="h-lead">Detail lead: Lead D (contoh)</h2>{badge("info", "Dari form brief situs")}</div>
        <div class="grid grid-2">
          {table(["Field", "Isi"], [("Nama", "Lead D (contoh)"), ("Nomor WhatsApp", "08XX-XXXX-1188"), ("Lokasi proyek", "BSD, Tangerang Selatan"),
             ("Tipe", "Rumah baru"), ("Luas", "250 m²"), ("Kisaran budget", "Rp 1 – 3 miliar"), ("Rencana mulai", "3–6 bulan lagi"),
             ("Pesan", "Rumah 2 lantai untuk keluarga 5 orang (contoh).")])}
          <div>
            <h3>Estimasi cepat</h3>
            {table(["Komponen", "Nilai"], [("Desain (Rp X/m² × 250)", jt(112)), ("Konstruksi (Rp Y/m² × 250)", jt(1_625)), ("Total indikatif", "<strong>" + jt(1_737) + "</strong>")], num_cols=(1,))}
            <h3 style="margin-top:16px">Riwayat</h3>
            <ul class="list small"><li>02 Des 2026 · Survei lahan dijadwalkan</li><li>28 Nov 2026 · Telepon pertama (Head Kontraktor)</li><li>27 Nov 2026 · Masuk dari form situs</li></ul>
            <div class="btn-row" style="margin-top:16px"><button class="btn btn--primary" type="button">Buat penawaran</button><button class="btn" type="button">Pindah tahap</button></div>
          </div>
        </div>
      </section>'''
    body = f'<div class="kanban">{board}</div>\n{detail}'
    shell("D2", "crm", "CRM &amp; penawaran", "Pipeline lead dari Baru sampai Menang/Kalah. Hanya Klien LEIS yang menjadi proyek berjalan; lainnya masih lead. Lead dari form situs ditandai.", body)

# ================================================================ D3 Perencanaan
def d3():
    status = {"WIP": "neutral", "Review": "warn", "Published": "ok", "Digantikan": "bad"}
    groups = [
        ("Kontrak", [("Kontrak induk DA-2601", "v2", "Published", "14 Agu 2026"), ("Adendum 01 — perubahan atap", "v1", "Published", "02 Okt 2026"), ("Adendum 02 — kanopi carport", "v1", "Review", "29 Nov 2026")]),
        ("Teknis (RKS, RKK, RMPK, gambar)", [("RKS arsitektur &amp; struktur", "v3", "Published", "10 Agu 2026"), ("RKK (K3 konstruksi)", "v1", "Published", "12 Agu 2026"),
            ("RMPK (mutu)", "v1", "WIP", "01 Des 2026"), ("Gambar kerja arsitektur", "v4", "Published", "20 Sep 2026"), ("Gambar kerja arsitektur", "v3", "Digantikan", "02 Sep 2026")]),
        ("Biaya (RAB, RAP, AHSP)", [("RAB kontrak", "v2", "Published", "14 Agu 2026"), ("RAB revisi (adendum 01)", "v3", "Published", "02 Okt 2026"), ("RAP internal", "v2", "Review", "25 Nov 2026"), ("Analisa AHSP proyek", "SE 47/2026", "Published", "29 Nov 2026")]),
        ("Jadwal (Kurva S, mingguan, harian)", [("Kurva S baseline", "v1", "Published", "15 Agu 2026"), ("Jadwal mingguan M15–M18", "v1", "Published", "28 Nov 2026"), ("Jadwal harian minggu ini", "v2", "WIP", "02 Des 2026")]),
        ("Laporan (awal, menengah, akhir, pengawasan berkala)", [("Laporan awal", "v1", "Published", "30 Agu 2026"), ("Laporan menengah", "v1", "WIP", "02 Des 2026"), ("Laporan pengawasan bulan November", "v1", "Review", "01 Des 2026"), ("Laporan akhir", "—", "WIP", "—")]),
    ]
    blocks = []
    for gi, (g, files) in enumerate(groups):
        items = "".join(f'''<li><div class="file-row"><span><strong>{n}</strong></span><span class="file-ver muted">{v}</span><span>{badge(status[s], s)}</span><span class="file-date muted small">{d}</span></div>
              <details><summary>Riwayat</summary><ul><li>{d} · {s} oleh Head Desain</li><li>Diunggah oleh Team Leader Desain</li></ul></details></li>''' for n, v, s, d in files)
        blocks.append(f'<section class="panel" aria-labelledby="g{gi}"><div class="panel__head"><h2 id="g{gi}">{gi+1}. {g}</h2><button class="btn btn--sm" type="button">Unggah versi</button></div><ul class="files">{items}</ul></section>')
    body = f'''      <section class="panel" aria-labelledby="h-sc">
        <div class="panel__head"><h2 id="h-sc">Kurva S — DA-LEIS-2608 Renovasi LEIS</h2><span>{badge("warn", "Deviasi −4% · Terlambat")}</span></div>
        {scurve()}
      </section>
      <p class="muted small" style="margin:16px 0 0">Legenda status berkas: {badge("neutral", "WIP")} {badge("warn", "Review")} {badge("ok", "Published")} {badge("bad", "Digantikan")}</p>
{"".join(blocks)}'''
    shell("D3", "perencanaan", "Perencanaan proyek", "Lima kelompok berkas per proyek, lengkap dengan versi, status, dan riwayat.", body)

# ================================================================ D4 Konstruksi (mobile-first)
def d4():
    def tiles(items):
        return '<div class="tiles">' + "".join(f'<a class="tile" href="#form-harian"><strong>{a}</strong><span>{b}</span></a>' for a, b in items) + "</div>"
    wbs_rows = [("C.03.02", "Pembesian kolom lt. 2", "420", "kg"), ("C.03.05", "Bekisting balok lt. 2", "36", "m²"), ("C.04.03", "Dinding bata lt. 1", "28", "m²")]
    wbs_html = "".join(f'''<div class="wbs-row">
              <div class="field"><label for="wbs{i}">Kode WBS</label><input id="wbs{i}" value="{c}" inputmode="text"></div>
              <div class="field"><label for="uraian{i}">Pekerjaan</label><input id="uraian{i}" value="{u}"></div>
              <div class="field"><label for="vol{i}">Volume</label><input id="vol{i}" value="{v}" inputmode="decimal"></div>
              <div class="field wbs-unit"><label for="sat{i}">Sat.</label><input id="sat{i}" value="{s}"></div>
            </div>''' for i, (c, u, v, s) in enumerate(wbs_rows))
    body = f'''      <div class="field-app">
        <div class="sync" role="status"><span>● Tersinkron · 08.42</span><button class="btn btn--sm" type="button" data-sync-toggle>Simulasi offline</button></div>
        <a class="btn-giant" href="#form-harian">Isi laporan hari ini<small>Kamis, 3 Desember 2026 · belum diisi</small></a>

        <h2>Harian</h2>
        {tiles([("Laporan harian", "Belum diisi"), ("Absensi tukang", "14 / 16 hadir"), ("Material masuk", "2 penerimaan"), ("Foto progres", "6 foto hari ini")])}
        <h2>Mingguan</h2>
        {tiles([("Progres vs Kurva S", "58% / 62%"), ("Opname", "Jumat"), ("Rencana minggu depan", "Draf"), ("Notulen rapat", "1 baru")])}
        <h2>Saat dibutuhkan</h2>
        {tiles([("Permintaan material", "1 menunggu"), ("Masalah &amp; RFI", "2 terbuka"), ("Checklist mutu", "Cor balok lt. 2"), ("K3 &amp; insiden", "0 insiden")])}

        <section class="panel" id="form-harian" aria-labelledby="h-form">
          <h2 id="h-form">Laporan harian</h2>
          <form class="form" style="grid-template-columns:1fr" data-demo="Laporan tersimpan di perangkat. Akan disinkron saat online (prototipe).">
            <div class="field"><label for="tgl">Tanggal</label><input id="tgl" type="date" value="2026-12-03"></div>
            <fieldset class="field"><legend>Cuaca</legend>
              <div class="radio-row">
                <label><input type="radio" name="cuaca" value="cerah" checked><span>☀ Cerah</span></label>
                <label><input type="radio" name="cuaca" value="berawan"><span>☁ Berawan</span></label>
                <label><input type="radio" name="cuaca" value="hujan"><span>☂ Hujan</span></label>
              </div>
            </fieldset>
            <div class="grid grid-2">
              <div class="field"><label for="jam-mulai">Jam mulai</label><input id="jam-mulai" type="time" value="08:00"></div>
              <div class="field"><label for="jam-selesai">Jam selesai</label><input id="jam-selesai" type="time" value="16:00"></div>
            </div>
            <div class="field"><label for="jam-efektif">Jam efektif</label><input id="jam-efektif" type="number" value="7" inputmode="decimal"><span class="hint">Dikurangi jeda hujan / istirahat.</span></div>
            <div class="field"><label for="tk">Tenaga kerja hadir</label><input id="tk" type="number" value="14" inputmode="numeric"></div>
            <fieldset class="field"><legend>Alat dipakai</legend>
              <label class="check"><input type="checkbox" checked> Concrete mixer</label>
              <label class="check"><input type="checkbox" checked> Scaffolding</label>
              <label class="check"><input type="checkbox"> Vibrator beton</label>
              <label class="check"><input type="checkbox"> Pompa air</label>
            </fieldset>
            <fieldset class="field"><legend>Pekerjaan per kode WBS</legend>
              {wbs_html}
              <button class="btn btn--sm" type="button" style="margin-top:8px">+ Tambah baris</button>
            </fieldset>
            <div class="field"><label for="foto">Foto progres</label><input id="foto" type="file" accept="image/*" capture="environment" multiple><span class="hint">Foto otomatis diberi tanggal &amp; lokasi (nanti).</span></div>
            <div class="field"><label for="catatan">Catatan / kendala</label><textarea id="catatan">Material hebel tiba sore; pemasangan dinding Lt.1 dilanjutkan besok.</textarea></div>
            <p class="form-msg" role="status" hidden></p>
            <button class="btn btn--primary btn--block" type="submit" style="min-height:56px">Simpan laporan</button>
          </form>
        </section>
      </div>'''
    shell("D4", "konstruksi", "Konstruksi — lapangan", "Untuk site manager di lapangan. Dirancang untuk ponsel.", body)

# ================================================================ D5 Pengadaan
def d5():
    flow = table(["Permintaan", "PO", "Penerimaan", "Invoice", "Material", "Nilai", "Pencocokan"], [
        ("MR-LEIS-001", "PO-LEIS-001", "GRN-LEIS-001", "INV-A-0101", "Kayu bowplank &amp; multipleks bedeng", rp(9_800_000), badge("ok", "Cocok 3 arah")),
        ("MR-LEIS-002", "PO-LEIS-002", "GRN-LEIS-002", "—", "Semen PCC 100 sak", rp(6_800_000), badge("warn", "Menunggu invoice")),
        ("MR-LEIS-003", "PO-LEIS-003", "—", "—", "Pasir &amp; batu pecah 2 rit", rp(3_500_000), badge("warn", "Menunggu kirim")),
        ("MR-LEIS-004", "—", "—", "—", "Besi ulir D13 (struktur, 1,2 ton)", rp(17_640_000), badge("neutral", "Menunggu PO")),
    ], num_cols=(5,))
    hutang = table(["Vendor", "Invoice", "Nilai", "Jatuh tempo", "Status"], [
        ("Toko bangunan A (contoh)", "INV-A-0101", rp(9_800_000), "17 Des 2026", badge("warn", "Belum dibayar")),
        ("Toko bangunan A (contoh)", "(menunggu)", rp(6_800_000), "—", badge("neutral", "Belum ditagih")),
        ("Supplier material B (contoh)", "(menunggu)", rp(3_500_000), "—", badge("neutral", "Belum ditagih")),
    ], num_cols=(2,), foot=["Total hutang usaha", "", rp(20_100_000), "", ""])
    stok = table(["Lokasi", "Material", "Stok", "Min.", "Status"], [
        ("Gudang LEIS", "Semen PCC", "100 sak", "40 sak", badge("ok", "Aman")),
        ("Gudang LEIS", "Kayu bowplank", "60 btg", "20 btg", badge("ok", "Aman")),
        ("Gudang LEIS", "Pasir", "0 rit", "1 rit", badge("warn", "Menunggu kirim")),
    ])
    alat = table(["Alat", "Lokasi", "Kepemilikan", "Kembali", "Kondisi"], [
        ("Bar bender &amp; bar cutter", "LEIS", "Milik", "—", badge("ok", "Baik")),
        ("Scaffolding 20 set", "LEIS", "Sewa", "06 Mar 2027", badge("ok", "Baik")),
    ])
    rapor = table(["Vendor", "Ketepatan waktu", "Kesesuaian mutu", "Harga", "Skor"], [
        ("Toko bangunan A (contoh)", "95%", "98%", "Sesuai", badge("ok", "4,5 · Baik")),
        ("Supplier material B (contoh)", "82%", "96%", "Sesuai", badge("ok", "4,1 · Baik")),
    ])
    body = f'''      <section class="panel"><h2>Permintaan → PO → penerimaan → invoice <span class="muted small">({LEIS})</span></h2>{flow}</section>
      <section class="panel"><h2>Hutang usaha</h2>{hutang}</section>
      <div class="grid grid-2">
        <section class="panel"><h2>Stok gudang proyek</h2>{stok}</section>
        <section class="panel"><h2>Alat</h2>{alat}</section>
      </div>
      <section class="panel"><h2>Rapor vendor</h2>{rapor}</section>
      <p class="muted small">Kebutuhan material per item pekerjaan mengikuti BoQ di <a href="../perencanaan/">Perencanaan</a>; pemakaian lapangan dicatat di <a href="../konstruksi/">Konstruksi</a>.</p>'''
    shell("D5", "pengadaan", "Pengadaan &amp; logistik", f"Alur material proyek {LEIS} dari permintaan lapangan sampai invoice, dengan pencocokan 3 arah.", body)

# ================================================================ D6 Finance
def d6():
    # (kode, uraian, RAB, komitmen, realisasi) — rupiah; realisasi & komitmen = contoh
    rows_raw = [
        ("I", "Pekerjaan persiapan", 40_272_000, 28_000_000, 11_800_000),
        ("II", "Pekerjaan tanah", 4_901_400, 3_500_000, 0),
        ("III", "Pekerjaan struktur", 18_302_625, 0, 0),
        ("IV", "Pekerjaan arsitektur", 280_723_398, 0, 0),
        ("V", "Pekerjaan MEP", 78_579_400, 0, 0),
        ("VI", "Pekerjaan landscape", 26_914_600, 0, 0),
        ("VII", "Interior lantai 1", 84_280_000, 0, 0),
        ("VIII", "Interior lantai 2", 36_990_000, 0, 0),
        ("IX", "Lain-lain", 5_000_000, 0, 0),
    ]
    rows = []
    tot = [0] * 8
    for code, name, rab, kom, real in rows_raw:
        vals = [rab, 0, rab, 0, rab, kom, real, rab]  # RAB, adendum, revisi, CCO, RAP, komitmen, realisasi, proyeksi
        for i, v in enumerate(vals): tot[i] += v
        rows.append((code, name) + tuple(rp(v) for v in vals) + (rp(rab - rab),))
    tot.append(0)
    cc = table(["Divisi", "Item", "RAB awal", "Adendum", "RAB revisi", "CCO pending", "RAP", "Komitmen", "Realisasi", "Proyeksi akhir", "Sisa / over"],
               rows, num_cols=tuple(range(2, 11)), foot=["", "Total"] + [rp(v) for v in tot])
    ev = f'''<div class="grid grid-4">
        <div class="panel kpi"><span class="label">Planned value (PV)</span><span class="value">{rp(13_645_067)}</span><span class="muted small">2,37% × RAB (rencana s.d. hari ke-4)</span></div>
        <div class="panel kpi"><span class="label">Earned value (EV, contoh)</span><span class="value">{rp(17_909_151)}</span><span class="muted small">3,11% × RAB (contoh)</span></div>
        <div class="panel kpi"><span class="label">SPI</span><span class="value">1,31</span>{badge("ok", "Lebih cepat · contoh")}</div>
        <div class="panel kpi"><span class="label">CPI (contoh)</span><span class="value">1,02</span>{badge("ok", "Sesuai")}</div>
      </div>'''
    termin = table(["Termin", "Syarat", "Nilai", "Jatuh tempo", "Status"], [
        ("T1 Uang muka 30%", "Tanda tangan kontrak", rp(172_788_000), "07 Des 2026", badge("warn", "Ditagih")),
        ("T2 Progres 20%", "Opname ≥35% (W6)", rp(115_192_000), "Jan 2027", badge("neutral", "Belum")),
        ("T3 Progres 20%", "Opname ≥70% (W8)", rp(115_192_000), "Jan 2027", badge("neutral", "Belum")),
        ("T4 Pelunasan 25%", "BAST I", rp(143_990_000), "Mar 2027", badge("neutral", "Belum")),
        ("T5 Retensi 5%", "FHO (pemeliharaan 90 hari)", rp(28_798_000), "Jun 2027", badge("neutral", "Belum")),
    ], num_cols=(2,), foot=["Total (30+20+20+25+5 = 100%)", "", rp(575_960_000), "", ""])
    pajak = table(["Tanggal", "Kewajiban", "Perkiraan", "Status"], [
        ("10 Des 2026", "Setor PPh 21 November", "—", badge("neutral", "Terjadwal")),
        ("15 Des 2026", "Setor PPh 4(2) jasa konstruksi (atas termin DP)", rp(round(172_788_000 * 0.0175)), badge("neutral", "Terjadwal")),
        ("20 Des 2026", "Lapor SPT Masa PPh 21", "—", badge("neutral", "Terjadwal")),
        ("31 Des 2026", "Setor &amp; lapor PPN November", "—", badge("neutral", "Terjadwal")),
    ], num_cols=(2,))
    months = [("Des 2026", 172.788, 60), ("Jan 2027", 230.384, 150), ("Feb 2027", 0, 180), ("Mar 2027", 143.99, 150), ("Apr 2027", 0, 35.96), ("Mei 2027", 0, 0), ("Jun 2027", 28.798, 0)]
    cash = []
    saldo = 0
    for m, masuk, keluar in months:
        saldo += masuk - keluar
        kind = "ok" if saldo > 30 else ("warn" if saldo > 0.001 else ("neutral" if abs(saldo) < 0.001 else "bad"))
        lbl = {"ok": "Aman", "warn": "Tipis", "bad": "Defisit", "neutral": "Nol"}[kind]
        cash.append((m, jt(masuk), jt(keluar), jt(round(saldo, 3)), badge(kind, lbl)))
    kas = table(["Bulan", "Kas masuk (termin)", "Kas keluar (biaya)", "Saldo akhir", "Status"], cash, num_cols=(1, 2, 3))
    body = f'''      {ev}
      <section class="panel"><h2>Cost control per divisi BoQ — {LEIS} <span class="muted small">(Rupiah; RAP = RAB, margin 0 di BoQ; komitmen &amp; realisasi = contoh)</span></h2>{cc}</section>
      <div class="grid grid-2">
        <section class="panel"><h2>Termin klien (dari nilai bulat {rp(BAC)})</h2>{termin}</section>
        <section class="panel"><h2>Kalender pajak</h2>{pajak}</section>
      </div>
      <section class="panel"><h2>Proyeksi kas 7 bulan — {LEIS} (contoh)</h2>{kas}</section>
      <p class="muted small">Hutang usaha per PO ada di <a href="../pengadaan/">Pengadaan</a>. RAB rinci per item ada di <a href="../perencanaan/">Perencanaan</a>.</p>'''
    shell("D6", "finance", "Finance &amp; cost control", f"Biaya per divisi BoQ, nilai hasil (EV), termin, pajak, dan arus kas proyek {LEIS}.", body)

# ================================================================ D7 HR
def d7():
    pekerja = table(["Nama", "Jabatan", "Skema", "Proyek", "Upah", "BPJS Jakon"], [
        ("Mandor A.", "Mandor", "Harian", LEIS, rp(250_000) + "/OH", badge("ok", "Terdaftar")),
        ("Kepala Tukang A.", "Kepala tukang", "Harian", LEIS, rp(210_000) + "/OH", badge("ok", "Terdaftar")),
        ("Tukang Batu A.", "Tukang batu", "Harian", LEIS, rp(180_000) + "/OH", badge("warn", "Proses")),
        ("Tukang Kayu A.", "Tukang kayu", "Harian", LEIS, rp(180_000) + "/OH", badge("ok", "Terdaftar")),
        ("Tukang Besi A.", "Tukang besi", "Harian", LEIS, rp(180_000) + "/OH", badge("warn", "Proses")),
        ("Pekerja A–D (4 org)", "Pekerja", "Harian", LEIS, rp(160_000) + "/OH", badge("warn", "Proses")),
    ])
    upah = table(["Proyek", "Minggu", "Orang", "Hari orang", "Total upah", "Status"], [
        (LEIS, "M1 (30 Nov–5 Des)", "9", "54 (rencana)", rp(8_760_000 + 360_000) + " (est.)", badge("warn", "Berjalan")),
    ], num_cols=(4,))
    bpjs = table(["Proyek", "Nilai kontrak", "Iuran Jakon (contoh)", "No. kepesertaan", "Status"], [
        (LEIS, jt(575.96), rp(1_036_728), "JK-XXXX-LEIS", badge("warn", "Proses pendaftaran")),
    ], num_cols=(1, 2))
    skk = table(["Nama", "SKK", "Jenjang", "Kedaluwarsa", "Status"], [
        ("Mandor A.", "Mandor tukang besi beton", "3", "24 Des 2026", badge("bad", "21 hari lagi")),
        ("Kepala Tukang A.", "Tukang pasang bata", "2", "15 Jan 2027", badge("warn", "43 hari lagi")),
        ("Pelaksana (contoh)", "Pelaksana lapangan pekerjaan gedung", "6", "02 Mar 2028", badge("ok", "Berlaku")),
    ])
    body = f'''      <section class="panel"><h2>Data pekerja — {LEIS}</h2>{pekerja}</section>
      <section class="panel"><h2>Rekap upah mingguan</h2>{upah}<p class="muted small">Absensi harian dicatat di <a href="../konstruksi/">Konstruksi</a>. Data personel dummy.</p></section>
      <div class="grid grid-2">
        <section class="panel"><h2>BPJS Jakon</h2>{bpjs}</section>
        <section class="panel"><h2>SKK mendekati kedaluwarsa</h2>{skk}</section>
      </div>'''
    shell("D7", "hr", "HR &amp; tenaga kerja", f"Pekerja harian, upah, BPJS Jasa Konstruksi, dan sertifikat kompetensi proyek {LEIS}.", body)

# ================================================================ D8 Administrasi
def d8():
    kontrak = table(["Proyek", "Nilai kontrak", "Uang muka", "Retensi", "Termin", "Masa pemeliharaan"], [
        (f"{LEIS} · {LEIS_NAME}", rp(BAC), "30%", "5%", "5 termin (DP, 2 progres, pelunasan, retensi)", "90 hari (contoh)"),
    ], num_cols=(1,))
    cco = table(["No. CCO", "Proyek", "Uraian", "Nilai", "Status", "Adendum"], [
        ("CCO-01 (contoh)", LEIS, "Tambahan titik stop kontak ruang kerja", rp(4_500_000), badge("neutral", "Draf"), "—"),
    ], num_cols=(3,))
    jaminan = table(["Jenis", "Proyek", "Penerbit", "Nilai", "Berlaku s.d.", "Status"], [
        ("Jaminan uang muka", LEIS, "Bank (contoh)", rp(172_788_000), "06 Mar 2027", badge("neutral", "Belum terbit")),
        ("Jaminan pelaksanaan 5%", LEIS, "Bank (contoh)", rp(28_798_000), "06 Mar 2027", badge("neutral", "Belum terbit")),
        ("Jaminan pemeliharaan", LEIS, "—", "—", "—", badge("neutral", "Belum")),
    ], num_cols=(3,))
    izin = table(["Proyek", "Izin", "Nomor", "Tahap", "Status"], [
        (LEIS, "Izin renovasi / PBG", "—", "Dicek dengan Klien LEIS", badge("warn", "Proses")),
        (LEIS, "SLF", "—", "Setelah BAST I", badge("neutral", "Belum")),
    ])
    surat = table(["No. surat", "Tanggal", "Perihal", "Kepada", "Arah"], [
        ("002/DA/XII/2026", "02 Des 2026", "Pemberitahuan mulai pekerjaan", "Klien LEIS", "Keluar"),
        ("001/DA/XI/2026", "29 Nov 2026", "Penyerahan BoQ &amp; jadwal 14 minggu", "Klien LEIS", "Keluar"),
        ("—", "28 Nov 2026", "Persetujuan BoQ", "Klien LEIS", "Masuk"),
    ])
    body = tabs("d8", [("Kontrak &amp; parameter", kontrak), ("Register CCO → adendum", cco), ("Jaminan", jaminan), ("Perizinan", izin), ("Surat", surat)])
    shell("D8", "administrasi", "Administrasi &amp; legal", f"Kontrak, perubahan pekerjaan, jaminan bank, perizinan, dan surat-menyurat proyek {LEIS}.", '<section class="panel">' + body + "</section>")

# ================================================================ D9 Serah terima
def d9():
    punch = table(["No.", "Lokasi", "Item", "PIC", "Status"], [
        ("—", "—", "Belum ada temuan: pekerjaan baru masuk minggu ke-1. Punch list diisi mendekati BAST I.", "—", badge("neutral", "Belum dimulai")),
    ])
    tiket = table(["Tiket", "Dilaporkan", "Keluhan", "Prioritas", "Status"], [
        ("—", "—", "Belum ada. Tiket cacat dibuka setelah BAST I (masa pemeliharaan 90 hari, contoh).", "—", badge("neutral", "Belum aktif")),
    ])
    body = f'''      <div class="grid grid-3">
        <section class="panel kpi"><span class="label">Menuju BAST I (target 06 Mar 2027)</span><span class="countdown">93</span><span>hari lagi</span>
          <div class="bars"><div class="bar"><span>Jadwal berjalan</span><span class="bar__track"><span class="bar__fill bar__fill--actual" style="width:4%;display:block"></span></span><span class="num">4%</span></div></div></section>
        <section class="panel kpi"><span class="label">Masa pemeliharaan</span><span class="value">Belum mulai</span>{badge("neutral", "Mulai setelah BAST I")}<span class="muted small">FHO ±04 Jun 2027 (90 hari, contoh)</span></section>
        <section class="panel kpi"><span class="label">Retensi 5%</span><span class="value">{rp(28_798_000)}</span>{badge("neutral", "Dicairkan saat FHO")}<span class="muted small">dari nilai {rp(BAC)}</span></section>
      </div>
      <section class="panel"><h2>Punch list — {LEIS}</h2>{punch}</section>
      <section class="panel"><h2>Tiket cacat masa pemeliharaan</h2>{tiket}</section>
      <section class="panel"><h2>Checklist BAST I &amp; FHO</h2><ul class="list">
        <li><span>Semua pekerjaan BoQ selesai (<a href="../konstruksi/">Konstruksi</a>)</span>{badge("neutral", "Belum")}</li>
        <li><span>Punch list selesai</span>{badge("neutral", "Belum")}</li>
        <li><span>Gambar terbangun (as-built) diserahkan</span>{badge("neutral", "Belum")}</li>
        <li><span>Manual &amp; garansi peralatan</span>{badge("neutral", "Belum")}</li>
        <li><span>Berita acara BAST I dan FHO</span>{badge("neutral", "Menunggu")}</li></ul></section>'''
    shell("D9", "serah-terima", "Serah terima &amp; pemeliharaan", f"Punch list, BAST I, tiket cacat, hitung mundur, FHO, dan retensi proyek {LEIS}.", body)

# ================================================================ D10 Jurnal & situs
def d10():
    editor = f'''<section class="panel" aria-labelledby="h-ed">
        <h2 id="h-ed">Editor jurnal</h2>
        <ol class="stepper" aria-label="Alur terbit"><li class="done">Draf</li><li aria-current="step">Review</li><li>Terbit</li></ol>
        <form class="form" data-demo="Draf tersimpan (prototipe).">
          <div class="field field--full"><label for="j-judul">Judul</label><input id="j-judul" value="Lima hal sebelum membangun rumah"></div>
          <div class="field field--full"><label for="j-isi">Isi</label><textarea id="j-isi" style="min-height:200px">Sebelum membangun, pastikan lima hal ini sudah jelas: anggaran, legalitas lahan, kebutuhan ruang, jadwal, dan siapa yang bertanggung jawab…</textarea></div>
          <div class="field"><label for="j-img">Gambar utama</label><input id="j-img" type="file" accept="image/*"></div>
          <div class="field"><label for="j-kat">Kategori</label><select id="j-kat"><option>Panduan</option><option>Catatan lapangan</option><option>Riset</option></select></div>
          <div class="field"><label for="j-mt">Meta title</label><input id="j-mt" value="Lima hal sebelum membangun rumah — doing architecture"><span class="hint">52 / 60 karakter</span></div>
          <div class="field"><label for="j-md">Meta description</label><input id="j-md" value="Panduan singkat lima hal yang perlu jelas sebelum membangun rumah."><span class="hint">63 / 155 karakter</span></div>
          <p class="form-msg" role="status" hidden></p>
          <div class="btn-row field--full"><button class="btn" type="submit">Simpan draf</button><button class="btn" type="button">Kirim ke review</button><button class="btn btn--primary" type="button">Terbitkan</button></div>
        </form>
      </section>'''
    drafts = table(["Halaman proyek", "Bahasa", "Penulis", "Status"], [
        ("Renovasi rumah di Sukabumi", "ID + EN", "Head Desain", badge("ok", "Terbit")),
        ("Komersial Dolor", "ID", "Staff Desain", badge("warn", "Review")),
        ("Rumah Sit Amet", "ID", "Staff Desain", badge("neutral", "Draf")),
    ])
    inbox = table(["Masuk", "Nama", "Tipe", "Luas", "Budget", "Tindak lanjut"], [
        ("02 Des 2026 14.10", "Lead A (contoh)", "Rumah baru", "180 m²", "Rp 1 – 3 miliar", badge("warn", "Belum dihubungi")),
        ("30 Nov 2026 09.22", "Lead B (contoh)", "Renovasi", "90 m²", "Rp 500 juta – 1 miliar", badge("ok", "Masuk CRM")),
        ("27 Nov 2026 19.45", "Lead D (contoh)", "Rumah baru", "250 m²", "Rp 1 – 3 miliar", badge("ok", "Masuk CRM")),
    ])
    body = f'''      {editor}
      <div class="grid grid-2">
        <section class="panel"><h2>Draf halaman proyek</h2>{drafts}</section>
        <section class="panel"><h2>Inbox form kontak</h2>{inbox}</section>
      </div>'''
    shell("D10", "jurnal", "Jurnal &amp; situs", "Kelola artikel jurnal, halaman proyek, dan pesan dari form situs.", body)

# ================================================================ D11 Akses
def d11():
    projects = "".join(f'<label class="check"><input type="checkbox" name="projects" value="{c}"> {c} · {n}</label>' for c, n in [("DA-LEIS-2608", "Renovasi LEIS")])
    kasta = table(["Pembuat akun", "Boleh membuat", "Divisi", "Status akun baru", "Boleh mengelola"], [
        ("CEO", "CEO (serah/bagi wewenang setara), Head, Team Leader, Staff", "Semua divisi", "Langsung aktif", "Semua akun selain dirinya; minimal 1 CEO aktif"),
        ("Head", "Team Leader, Staff", "Divisinya sendiri", "Menunggu persetujuan CEO", "Akun di bawahnya, divisi sendiri"),
        ("Team Leader", "—", "—", "—", "—"), ("Staff", "—", "—", "—", "—"),
    ])
    decks = ["D0", "D1", "D2", "D3", "D4", "D5", "D6", "D7", "D8", "D9", "D10", "D11"]
    div_decks = {"Desain": ["D3", "D10"], "Konstruksi": ["D3", "D4", "D5", "D9"], "Finance": ["D5", "D6"], "HR": ["D7"], "Administrasi": ["D1", "D2", "D8"]}
    mrows = [("CEO", "Semua") + tuple("✓" for _ in decks)]
    for div, own in div_decks.items():
        for tier in ("Head", "Staff / TL"):
            allow = set(["D0", "D10"] + own + (["D11"] if tier == "Head" else []))
            mrows.append((tier, div) + tuple("✓" if d in allow else "·" for d in decks))
    matrix = table(["Tingkat", "Divisi"] + decks, mrows)
    proj_access = table(["Pengguna", "DA-LEIS-2608"], [
        ("admin157 (CEO)", "✓"), ("head.konstruksi", "✓"), ("head.desain", "✓"), ("sm.leis", "✓"), ("staf.finance", "✓")])
    deleg = table(["Dari", "Kepada", "Wewenang", "Periode", "Status"], [
        ("head.konstruksi", "sm.leis", "Setujui permintaan material ≤ Rp 25 juta", "01–14 Des 2026", badge("ok", "Aktif")),
        ("admin157", "head.desain", "Terbitkan artikel jurnal", "20–30 Nov 2026", badge("neutral", "Berakhir")),
        ("admin157", "(akun CEO baru)", "Wewenang CEO penuh — dibuat lewat \"Tambah akun\" dengan tingkat CEO", "Tanpa batas", badge("info", "Cara serah wewenang")),
    ])
    audit_seed = table(["Waktu", "Pengguna", "Aksi", "Detail"], [
        ("2026-12-02 16:20", "head.konstruksi", "Buat akun", "sm.leis sebagai Team Leader · Konstruksi"),
        ("2026-12-02 09:02", "admin157", "Ubah matriks", "Finance boleh lihat D5"),
        ("2026-12-01 08:00", "sistem", "Buat akun", "admin157 sebagai CEO"),
    ])
    body = f'''      <div id="akses-app">
      <section class="panel" id="user-form-panel" aria-labelledby="h-new">
        <h2 id="h-new">Tambah akun baru</h2>
        <p class="muted" id="creator-rule">—</p>
        <form id="user-form" class="form" novalidate>
          <div class="field"><label for="u-name">Nama lengkap</label><input id="u-name" name="fullname" required></div>
          <div class="field"><label for="u-user">Nama pengguna</label><input id="u-user" name="username" autocomplete="off" required><span class="hint">huruf kecil, angka, titik. Contoh: staf.desain2</span></div>
          <div class="field"><label for="u-pass">Kata sandi awal</label><input id="u-pass" name="password" type="text" autocomplete="off" required><span class="hint">Min. 6 karakter. Prototipe: tersimpan polos di browser.</span></div>
          <div class="field"><label for="u-tier">Tingkat (kasta)</label><select id="u-tier" name="tier"></select></div>
          <div class="field"><label for="u-div">Divisi</label><select id="u-div" name="division"></select></div>
          <fieldset class="field"><legend>Akses proyek</legend>{projects}</fieldset>
          <p id="user-msg" class="form-msg" role="status" hidden></p>
          <div class="field--full"><button class="btn btn--primary" type="submit">Buat akun</button></div>
        </form>
      </section>

      <section class="panel" id="persetujuan" aria-labelledby="h-pending">
        <div class="panel__head"><h2 id="h-pending">Pengajuan akun menunggu persetujuan CEO</h2><span class="muted" id="pending-count"></span></div>
        <div class="table-wrap"><table class="table"><thead><tr><th scope="col">Nama</th><th scope="col">Tingkat · divisi</th><th scope="col">Diajukan oleh</th><th scope="col">Keputusan</th></tr></thead>
          <tbody id="pending-rows"></tbody></table></div>
      </section>

      <section class="panel" aria-labelledby="h-users">
        <div class="panel__head"><h2 id="h-users">Daftar pengguna</h2><span class="muted" id="user-count"></span></div>
        <div class="table-wrap"><table class="table"><thead><tr><th scope="col">Nama</th><th scope="col">Tingkat</th><th scope="col">Divisi</th><th scope="col">Proyek</th><th scope="col">Status</th><th scope="col">Dibuat oleh</th><th scope="col">Aksi</th></tr></thead>
          <tbody id="user-rows"></tbody></table></div>
        <p class="muted small" style="margin-top:8px" data-ceo-only>Data akun hanya tersimpan di browser ini. <button class="btn btn--sm" id="reset-demo" type="button">Reset ke akun bawaan</button></p>
      </section>

      <section class="panel" aria-labelledby="h-kasta"><h2 id="h-kasta">Aturan kasta penambahan akun</h2>{kasta}</section>

      <section class="panel" data-ceo-only aria-labelledby="h-matrix"><h2 id="h-matrix">Matriks peran (tingkat × divisi × deck)</h2>{matrix}
        <h3 style="margin-top:16px">Akses proyek</h3>{proj_access}</section>
      <section class="panel" data-ceo-only aria-labelledby="h-deleg"><h2 id="h-deleg">Delegasi</h2>{deleg}</section>
      <section class="panel" data-ceo-only aria-labelledby="h-audit"><h2 id="h-audit">Log audit</h2>
        <div class="table-wrap"><table class="table"><caption>Aktivitas di browser ini</caption><thead><tr><th scope="col">Waktu</th><th scope="col">Pengguna</th><th scope="col">Aksi</th><th scope="col">Detail</th></tr></thead><tbody id="audit-live"></tbody></table></div>
        <div style="margin-top:16px">{audit_seed.replace('<table class="table ">', '<table class="table "><caption>Contoh riwayat (dummy)</caption>')}</div>
      </section>
      </div>'''
    shell("D11", "akses", "Admin pengguna &amp; akses", "Buat akun, atur kasta, setujui pengajuan, dan pantau aktivitas. CEO melihat semuanya; Head mengajukan akun tim divisinya untuk disetujui CEO.", body)

# ================================================================ Daftar & tambah proyek
def dproyek():
    body = '<div id="proyek-app" class="fx"><p class="muted">Memuat daftar proyek…</p></div>'
    shell("D0", "proyek", "Proyek", "Daftar semua proyek. CEO dan Head bisa menambah proyek baru; data proyek baru (RAB, AHSP, jadwal, laporan) diisi langsung di web.",
          body, scripts=["assets/proyek.js"], doc_title="Daftar & tambah proyek")

if __name__ == "__main__":
    # D3 (perencanaan), D4 (konstruksi), D10 (jurnal) dibangun oleh generator masing-masing:
    #   build_d3_*.py, build_d4_*.py, build_d10.py — yang meng-import shell() dari file ini.
    # Deck lain kini dibangun builder masing-masing (lihat build_all.py). Fungsi d0…d11 di atas hanya referensi lama.
    login(); dproyek()
    print("ok")
