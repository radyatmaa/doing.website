#!/usr/bin/env python3
"""D4 Konstruksi — pusat laporan + subhalaman per format (LEIS, DA-LEIS-2608).
Jalankan: python3 build_d4.py "$SITE"  (idempoten). Isi tabel dirender klien oleh portal/assets/laporan.js."""
import os, sys, shutil
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_portal as bp
from build_portal import shell, badge

SCRIPTS = ["data/leis.js", "assets/report.js", "assets/laporan.js"]
SUB = [("Ringkasan", "konstruksi"), ("Lapangan", "konstruksi/lapangan"), ("Harian", "konstruksi/harian"),
       ("Absensi", "konstruksi/absensi"), ("Mingguan", "konstruksi/mingguan"), ("Bulanan", "konstruksi/bulanan"),
       ("Opname", "konstruksi/opname"), ("Material", "konstruksi/material"), ("Inspeksi", "konstruksi/inspeksi"),
       ("NCR", "konstruksi/ncr"), ("Perubahan", "konstruksi/perubahan"), ("Berita acara", "konstruksi/berita-acara")]

SIGN_LH = "Dibuat oleh|Pelaksana Lapangan;Diperiksa oleh|Site Manager;Diketahui oleh|Head Konstruksi"
CONTOH = '<span class="badge badge--neutral">Contoh</span>'

# alur persetujuan §5: (membuat, memeriksa, menyetujui)
def flow(idx, who):
    labels = [("Draf", who[0]), ("Diajukan", who[0]), ("Diperiksa", who[1]), ("Disetujui", who[2])]
    # idx = posisi status saat ini (0 Draf .. 3 Disetujui)
    li = ""
    for i, (a, b) in enumerate(labels):
        cls = ' class="done"' if i < idx else ""
        cur = ' aria-current="step"' if i == idx else ""
        li += f'<li{cls}{cur}>{a}<br><small>{b}</small></li>'
    return f'<ol class="stepper no-print" aria-label="Alur persetujuan">{li}</ol>'

def article(aid, title, no, date, meta, sign, lap, status, who, idx, landscape=False, extra_note="", bodyid=None):
    cls = "report report--landscape" if landscape else "report"
    return f'''      <div class="report-actions no-print">
        <button class="btn btn--primary" type="button" data-print-report="{aid}">Unduh PDF</button>
        {badge({"Draf": "neutral", "Diajukan": "info", "Diperiksa": "warn", "Disetujui": "ok", "Belum ada": "neutral", "Belum dibuat": "neutral", "Terbuka": "bad"}[status], status)} {CONTOH}
        <span class="muted small">{no}</span>
      </div>
      {flow(idx, who)}
      <article class="{cls}" id="{aid}" data-report-title="{title}" data-report-no="{no}" data-report-date="{date}"
        data-report-meta="{meta}" data-report-sign="{sign}">
        <div data-lap="{lap}"></div>
      </article>
'''

def page(folder, title, intro, body, doc_title=None):
    shell("D4", folder, title, intro, body, scripts=SCRIPTS, subnav=SUB, doc_title=doc_title)

MINGGU1 = "1 (30 Nov – 6 Des 2026)"

def build():
    # ------------------------------------------------ Harian
    body = '''      <p class="muted small" id="lh-draf-note" role="status"></p>
      <h2 class="h-lap">Riwayat LH minggu 1</h2>
      <div data-lap="lhriwayat"></div>
''' + article("lh-leis-004", "LAPORAN HARIAN", "LH-LEIS-004", "2026-12-03",
        "HARI / TANGGAL|Kamis, 3 Desember 2026;HARI KE-|4 dari 98;MINGGU KE-|" + MINGGU1 + ";CUACA|Pagi cerah · Siang berawan · Sore hujan;JAM KERJA|08.00–16.00 (efektif 7 jam)",
        SIGN_LH, "lh", "Diajukan", ("Pelaksana", "Site Manager", "Head Konstruksi"), 1, landscape=True)
    page("konstruksi/harian", "Laporan harian (LH)", "Dibuat pelaksana setiap hari kerja sampai 17.00, diperiksa Site Manager, diketahui Head Konstruksi. Isi lewat <a href=\"../lapangan/\">form lapangan</a>.", body, "Laporan harian")

    # ------------------------------------------------ Absensi
    body = article("abs-leis-01", "REKAP ABSENSI &amp; UPAH MINGGUAN", "ABS-LEIS-01", "2026-12-03",
        "MINGGU KE-|1;PERIODE|30 Nov – 6 Des 2026;MANDOR|(nama contoh)", "Dibuat oleh|Pelaksana Lapangan;Diperiksa oleh|Site Manager;Disetujui oleh|Head Konstruksi;Diketahui oleh|Head Finance",
        "abs", "Draf", ("Pelaksana", "Site Manager", "Head Konstruksi"), 0, landscape=True)
    page("konstruksi/absensi", "Absensi &amp; upah mingguan (ABS)", "Rekap hadir per orang, dihitung mingguan; upah dibayar lewat HR/Finance.", body, "Absensi")

    # ------------------------------------------------ Mingguan
    body = article("lm-leis-01", "LAPORAN MINGGUAN", "LM-LEIS-01", "2026-12-03",
        "MINGGU KE-|1;PERIODE|30 Nov – 6 Des 2026;STATUS JADWAL|Terlambat ringan (draf berjalan s.d. hari ke-4)", "Dibuat oleh|Site Manager;Diperiksa oleh|Head Konstruksi;Disetujui oleh|CEO",
        "lm", "Draf", ("Site Manager", "Head Konstruksi", "CEO"), 0, landscape=True)
    page("konstruksi/mingguan", "Laporan mingguan (LM)", "Turunan otomatis dari LH dan ABS; Site Manager menambah narasi pada Senin berikutnya.", body, "Laporan mingguan")

    # ------------------------------------------------ Bulanan
    body = article("lb-leis-01", "LAPORAN PROGRES BULANAN", "LB-LEIS-01", "",
        "PERIODE|W1–W4 (30 Nov – 27 Des 2026);LAPORAN KE-|1", "Dibuat oleh|Site Manager;Diperiksa oleh|Head Konstruksi · Head Finance;Disetujui oleh|CEO",
        "lb", "Belum ada", ("Site Manager", "Head Konstruksi + Finance", "CEO"), 0, landscape=True)
    page("konstruksi/bulanan", "Laporan bulanan (LB)", "Per 4 minggu (LB-01 W1–W4 … LB-04 W13–W14). Kerangka; terisi dari LM yang disetujui.", body, "Laporan bulanan")

    # ------------------------------------------------ Opname
    body = article("opn-leis-01", "OPNAME &amp; BERITA ACARA KEMAJUAN PEKERJAAN", "OPN-LEIS-01", "",
        "PERIODE OPNAME|W1–W2 (30 Nov – 13 Des 2026);OPNAME KE-|1;TERMIN TERKAIT|—", "Dibuat oleh|Site Manager;Diperiksa oleh|Head Konstruksi;Disetujui oleh|CEO;Mengetahui|Pemberi Tugas",
        "opn", "Belum dibuat", ("Site Manager", "Head Konstruksi", "CEO"), 0, landscape=True)
    page("konstruksi/opname", "Opname &amp; BAKP (OPN)", "Pemeriksaan volume bersama per 2 minggu; pada W6, W8, W14 menjadi dasar penagihan termin.", body, "Opname")

    # ------------------------------------------------ Material
    body = article("mr-leis-001", "PERMINTAAN MATERIAL", "MR-LEIS-001", "2026-11-27",
        "PERIODE MATERIAL|P1 (W1–W2);DIBUTUHKAN TANGGAL|2 Desember 2026;PRIORITAS|Normal", "Dibuat oleh|Site Manager;Diperiksa oleh|Site Manager;Disetujui oleh|Head Konstruksi",
        "mr", "Disetujui", ("Site Manager", "Site Manager", "Head Konstruksi"), 3, landscape=True)
    page("konstruksi/material", "Permintaan material (MR)", "Setelah Disetujui, diteruskan ke Pengadaan (D5) menjadi PO. Penerimaan dicatat di LH bagian C.", body, "Permintaan material")

    # ------------------------------------------------ Inspeksi
    body = article("lpi-leis-001", "LAPORAN PENGAWASAN / INSPEKSI", "LPI-LEIS-001", "2026-12-02",
        "TAHAP|Struktur praktis;REF RPB|RPB-LEIS · 3.03.*;REF GAMBAR|S2-01, S3-01;JENIS|Hold point (sebelum cor)", "Dibuat oleh|Site Manager;Diperiksa oleh|Head Konstruksi;Diketahui oleh|CEO",
        "lpi", "Diperiksa", ("Site Manager", "Head Konstruksi", "Head Konstruksi"), 2)
    page("konstruksi/inspeksi", "Pengawasan / inspeksi (LPI)", "Butir periksa mengikuti RPB-LEIS. Titik hold yang ditahan memblokir item terkait di LH.", body, "Inspeksi")

    # ------------------------------------------------ NCR
    body = article("ncr-leis-001", "LAPORAN KETIDAKSESUAIAN", "NCR-LEIS-001", "2026-12-01",
        "SUMBER|CEK KESESUAIAN No. 6;KATEGORI|Desain;TINGKAT|Mayor", "Dibuat oleh|Pelapor;Diperiksa oleh|Head Konstruksi;Ditutup oleh|Head Konstruksi",
        "ncr", "Terbuka", ("Siapa pun", "Head Konstruksi", "Head Konstruksi"), 1, landscape=True)
    page("konstruksi/ncr", "Ketidaksesuaian (NCR)", "Dibuat siapa pun, diperiksa dan ditutup Head Konstruksi; kategori Desain atau biaya besar disetujui CEO.", body, "NCR")

    # ------------------------------------------------ Perubahan
    body = article("cco-leis-01", "USULAN PERUBAHAN PEKERJAAN", "CCO-LEIS-01", "",
        "SUMBER|NCR / RFI / permintaan klien;STATUS|Belum ada usulan", "Dibuat oleh|Site Manager / Head Desain;Diperiksa oleh|Head Konstruksi · Head Finance;Disetujui oleh|CEO;Menyetujui|Pemberi Tugas",
        "cco", "Belum ada", ("Site Manager / HD", "HK + HF", "CEO + klien"), 0, landscape=True)
    page("konstruksi/perubahan", "Perubahan pekerjaan (CCO)", "Setelah disetujui menjadi revisi RAB (-R1) dan kolom Adendum di Finance.", body, "Perubahan pekerjaan")

    # ------------------------------------------------ Berita acara (tab)
    def ba(aid, no, title, lap, status, idx, date="", meta=""):
        return article(aid, title, no, date, meta, "Pihak Pertama|Pemberi Tugas;Pihak Kedua|CEO doing architecture;Saksi|Head Konstruksi",
                       lap, status, ("Site Manager", "Head Konstruksi", "CEO + klien"), idx)
    items = [
        ("Mulai kerja", ba("ba-leis-mk-01", "BA-LEIS-MK-01", "BERITA ACARA MULAI KERJA", "bamk", "Disetujui", 3, "2026-11-30", "JENIS|Mulai kerja / serah terima lapangan;TANGGAL|30 Nov 2026")),
        ("Serah terima sebagian", ba("ba-leis-sts-01", "BA-LEIS-STS-01", "BERITA ACARA SERAH TERIMA SEBAGIAN", "basts", "Belum ada", 0, "", "JENIS|Serah terima sebagian (per area)")),
        ("BAST-1", ba("ba-leis-st1-01", "BA-LEIS-ST1-01", "BERITA ACARA SERAH TERIMA 1 (BAST-1)", "bast1", "Belum ada", 0, "", "JENIS|Selesai fisik;RENCANA|W14")),
        ("BAST-2", ba("ba-leis-st2-01", "BA-LEIS-ST2-01", "BERITA ACARA SERAH TERIMA 2 (BAST-2)", "bast2", "Belum ada", 0, "", "JENIS|Akhir masa pemeliharaan")),
    ]
    page("konstruksi/berita-acara", "Berita acara (BA)", "Per peristiwa: mulai kerja, serah terima sebagian, BAST-1, BAST-2. Ditandatangani klien.", bp.tabs("ba", items), "Berita acara")

    lapangan()
    hub()

# ---------------------------------------------------------------- form lapangan
def lapangan():
    tiles = [("Laporan harian", "harian/", "LH-LEIS-004 · Diajukan"), ("Absensi tukang", "../absensi/", "17 / 18 hadir"),
             ("Permintaan material", "../material/", "MR-001 Disetujui"), ("Masalah &amp; RFI", "../ncr/", "1 NCR terbuka"),
             ("Checklist mutu", "../inspeksi/", "LPI-001 Struktur praktis"), ("Opname", "../opname/", "W1–W2")]
    t = "".join(f'<a class="tile" href="{h if h.startswith(".") else "../" + h}"><strong>{a}</strong><span>{b}</span></a>' for a, h, b in tiles)
    cuaca = lambda name, sel: f'<select name="{name}" id="{name}">' + "".join(f'<option{" selected" if o == sel else ""}>{o}</option>' for o in ("Cerah", "Berawan", "Hujan")) + "</select>"
    body = f'''      <div class="field-app lap-app">
        <div class="sync" role="status"><span id="lh-sync">Draf di perangkat</span><button class="btn btn--sm" type="button" data-sync-toggle>Simulasi offline</button></div>
        <a class="btn-giant" href="#form-harian">Isi laporan hari ini<small>Kamis, 3 Desember 2026 · hari ke-4 · LH-LEIS-004</small></a>
        <h2>Pintasan</h2>
        <div class="tiles">{t}</div>

        <section class="panel" id="form-harian" aria-labelledby="h-form">
          <h2 id="h-form">Laporan harian</h2>
          <p class="muted small" id="lh-info" role="status"></p>
          <form class="form lap-form" id="lh-form" style="grid-template-columns:1fr" novalidate>
            <div class="field"><label for="tgl">Tanggal</label><input id="tgl" name="tgl" type="date" min="2026-11-30" max="2027-03-07" value="2026-12-03"></div>
            <fieldset class="field"><legend>Cuaca</legend>
              <div class="lap-g3">
                <label>Pagi{cuaca("cp", "Cerah")}</label><label>Siang{cuaca("cs", "Berawan")}</label><label>Sore{cuaca("cso", "Hujan")}</label>
              </div>
            </fieldset>
            <div class="lap-g3">
              <div class="field"><label for="jm">Jam mulai</label><input id="jm" name="jm" type="time" value="08:00"></div>
              <div class="field"><label for="js">Jam selesai</label><input id="js" name="js" type="time" value="16:00"></div>
              <div class="field"><label for="je">Jam efektif</label><input id="je" name="je" type="text" inputmode="decimal" value="7"></div>
            </div>
            <fieldset class="field"><legend>Tenaga kerja hadir (orang)</legend><div id="lh-tenaga"></div></fieldset>
            <fieldset class="field"><legend>Pekerjaan per kode WBS</legend>
              <div id="lh-rows"></div>
              <div class="lap-add"><label for="lh-add-sel">Tambah pekerjaan</label><select id="lh-add-sel"></select><button class="btn" type="button" id="lh-add">+ Tambah</button></div>
            </fieldset>
            <fieldset class="field"><legend>Material masuk</legend>
              <div class="lap-g2"><label>No. MR / PO<input name="matmr" type="text" placeholder="MR-LEIS-001"></label><label>Material<input name="matnama" type="text" placeholder="Semen Portland"></label></div>
              <div class="lap-g2"><label>Jumlah diterima<input name="matjml" type="text" inputmode="decimal"></label><label>Kondisi<select name="matkond"><option>Baik</option><option>Rusak</option><option>Kurang</option></select></label></div>
            </fieldset>
            <fieldset class="field"><legend>Alat dipakai</legend>
              <label class="check"><input type="checkbox" name="alat" value="Concrete mixer" checked> Concrete mixer</label>
              <label class="check"><input type="checkbox" name="alat" value="Scaffolding" checked> Scaffolding</label>
              <label class="check"><input type="checkbox" name="alat" value="Vibrator beton"> Vibrator beton</label>
              <label class="check"><input type="checkbox" name="alat" value="Pompa air"> Pompa air</label>
            </fieldset>
            <div class="field"><label for="kendala">Kendala / RFI</label><textarea id="kendala" name="kendala" placeholder="mis. hujan sore, bahan terlambat"></textarea></div>
            <div class="field"><label for="tindakan">Tindakan / usulan</label><textarea id="tindakan" name="tindakan"></textarea></div>
            <fieldset class="field" id="k3"><legend>K3</legend>
              <div class="lap-g2"><label>Toolbox meeting<select name="toolbox"><option>Ya</option><option>Tidak</option></select></label><label>Insiden / nyaris celaka (jumlah)<input name="insiden" type="text" inputmode="numeric" value="0"></label></div>
              <div class="lap-g2"><label>Ber-APD lengkap (org)<input name="apdh" type="text" inputmode="numeric"></label><label>Dari total (org)<input name="apdt" type="text" inputmode="numeric"></label></div>
              <label>Uraian insiden<input name="insidenu" type="text"></label>
            </fieldset>
            <div class="field"><label for="foto">Foto progres</label><input id="foto" type="file" accept="image/*" capture="environment" multiple><span class="hint">Prototipe: berkas tidak disimpan; catat nomor foto pada tiap pekerjaan.</span></div>
            <div class="lap-live" id="lh-live" role="status" aria-live="polite"></div>
            <p class="form-msg" id="lh-msg" role="status" hidden></p>
            <button class="btn btn--primary btn--block lap-big" type="submit">Simpan draf</button>
            <button class="btn btn--block lap-big" type="button" id="lh-show">Simpan &amp; tampilkan sebagai laporan</button>
            <button class="btn btn--sm" type="button" id="lh-clear">Hapus draf tanggal ini</button>
          </form>
          <p class="report__note">Progres bobot = volume terpasang ÷ volume RAB × bobot item. Draf hanya tersimpan di browser ini (localStorage <code>da_lh</code>), belum diajukan. Kumulatif s.d. kemarin memakai contoh LH-001…003.</p>
        </section>
      </div>
      <div id="lh-pratinjau" class="lap-pratinjau" hidden></div>
'''
    page("konstruksi/lapangan", "Lapangan — isi laporan harian", "Form untuk ponsel. Hasil isian bisa ditampilkan sebagai Laporan Harian berformat dan diunduh PDF.", body, "Lapangan")

# ---------------------------------------------------------------- hub
def hub():
    R = [  # kode, nama, folder, frekuensi, alur, status, ref
        ("LH", "Laporan Harian", "harian", "Harian", "Pelaksana → Site Mgr → HK", "Diajukan", "LH-LEIS-004"),
        ("ABS", "Absensi &amp; Upah Mingguan", "absensi", "Mingguan", "Pelaksana → Site Mgr → HK (HF diketahui)", "Draf", "ABS-LEIS-01"),
        ("LM", "Laporan Mingguan", "mingguan", "Mingguan", "Site Mgr → HK → CEO", "Draf", "LM-LEIS-01"),
        ("LB", "Laporan Bulanan", "bulanan", "Per 4 minggu", "Site Mgr → HK + HF → CEO", "Belum ada", "LB-LEIS-01"),
        ("OPN", "Opname &amp; BAKP", "opname", "2 mingguan / termin", "Site Mgr → HK → CEO (+ klien)", "Belum dibuat", "OPN-LEIS-01"),
        ("MR", "Permintaan Material", "material", "Saat dibutuhkan", "Pelaksana/Site Mgr → Site Mgr → HK", "Disetujui", "MR-LEIS-001"),
        ("LPI", "Pengawasan / Inspeksi", "inspeksi", "Sesuai RPB", "Site Mgr → HK", "Diperiksa", "LPI-LEIS-001"),
        ("NCR", "Ketidaksesuaian", "ncr", "Saat ada temuan", "Siapa pun → HK (tutup)", "Terbuka", "NCR-LEIS-001"),
        ("CCO", "Perubahan Pekerjaan", "perubahan", "Saat dibutuhkan", "Site Mgr/HD → HK + HF → CEO + klien", "Belum ada", "CCO-LEIS-01"),
        ("BA", "Berita Acara", "berita-acara", "Per peristiwa", "Site Mgr → HK → CEO + klien", "Disetujui", "BA-LEIS-MK-01"),
    ]
    kinds = {"Draf": "neutral", "Diajukan": "info", "Diperiksa": "warn", "Disetujui": "ok", "Belum ada": "neutral", "Belum dibuat": "neutral", "Terbuka": "bad"}
    rows = "".join(f'<tr><td class="ctr"><strong>{k}</strong></td><td><a href="{f}/">{n}</a></td><td class="ctr">{ref}</td><td>{fr}</td><td>{al}</td><td class="ctr">{badge(kinds[s], s)}</td></tr>' for k, n, f, fr, al, s, ref in R)
    chain = ["RAB (kode WBS)", "Jadwal / Kurva S", "LH harian", "LM mingguan", "LB bulanan"]
    chain2 = ["LM", "OPN + BAKP", "Termin (Finance)"]
    node = lambda x: f'<li>{x}</li>'
    body = f'''      <p class="lap-today"><strong>Hari ini:</strong> Kamis, 3 Desember 2026 · hari ke-<span data-lap-stat="hari">4 dari 98</span> · minggu 1. Progres kumulatif contoh <span data-lap-stat="cum"></span> dari rencana proporsional <span data-lap-stat="plan"></span> (deviasi <span data-lap-stat="dev"></span>) {CONTOH}</p>
      <p><a class="btn btn--primary btn--lg" href="lapangan/">Isi laporan hari ini</a></p>
      <section class="panel" aria-labelledby="h-jenis"><h2 id="h-jenis">Jenis laporan</h2>
        <div class="table-wrap"><table class="table"><caption>Semua laporan konstruksi proyek DA-LEIS-2608 (status terakhir contoh)</caption>
          <thead><tr><th scope="col">Kode</th><th scope="col">Laporan</th><th scope="col">Dokumen terakhir</th><th scope="col">Frekuensi</th><th scope="col">Alur (membuat → memeriksa → menyetujui)</th><th scope="col">Status</th></tr></thead>
          <tbody>{rows}</tbody></table></div>
        <p class="report__note">Status dokumen: Draf → Diajukan → Diperiksa → Disetujui. Penyetuju selalu satu tingkat atau lebih di atas pembuat.</p>
      </section>
      <section class="panel" aria-labelledby="h-alur"><h2 id="h-alur">Keterhubungan laporan</h2>
        <ol class="lap-chain" aria-label="Alur data utama">{"".join(node(x) for x in chain)}</ol>
        <ol class="lap-chain" aria-label="Alur penagihan">{"".join(node(x) for x in chain2)}</ol>
        <p class="report__note">Kunci penghubung: kode WBS. LH menjumlah volume terpasang per item → LM menghitung bobot realisasi dan deviasi terhadap Kurva S → OPN memeriksa volume bersama → BAKP menjadi dasar penagihan termin. MR → Pengadaan (PO) → material masuk di LH; ABS → upah (HR/Finance); LPI → NCR → CCO → revisi RAB.</p>
      </section>
'''
    page("konstruksi", "Konstruksi — pusat laporan", "Format laporan lapangan seragam untuk proyek DA-LEIS-2608 (Renovasi LEIS), siap cetak dan Unduh PDF.", body, "Pusat laporan")

CSS_OPEN, CSS_CLOSE = "/* [D4-KONSTRUKSI] mulai */", "/* [D4-KONSTRUKSI] selesai */"
CSS = r'''
.lap-today { padding: 10px 12px; border: 1px solid var(--line); border-radius: var(--radius); background: #fff; font-size: 14px; }
.btn--lg { min-height: 52px; display: inline-flex; align-items: center; padding: 0 24px; font-size: 16px; }
.lap-chain { list-style: none; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin: 0 0 var(--s1); padding: 0; }
.lap-chain li { border: 1px solid #222; border-radius: 4px; background: #fff; padding: 8px 12px; font-size: 13px; font-weight: 600; }
.lap-chain li + li::before { content: "→"; position: relative; left: -20px; margin-right: -12px; font-weight: 400; }
.lap-chain li + li { margin-left: 18px; }
.h-lap { font-size: 16px; margin: var(--s2) 0 var(--s1); }
body[data-deck="D4"] .report__meta th { white-space: nowrap; min-width: 0; padding-right: 8px; }
body[data-deck="D4"] .report__meta td { overflow-wrap: anywhere; }
body[data-deck="D4"] .rtable--kv th { width: 45%; text-align: left; background: #f4f4f4; font-weight: 600; }
body[data-deck="D4"] .rtable-wrap { max-width: 100%; }
.lap-fotos { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; }
.lap-foto { margin: 0; page-break-inside: avoid; }
.lap-foto__box { border: 1px dashed #666; aspect-ratio: 4 / 3; display: grid; place-items: center; color: #555; font-size: 12px; background: #fafafa; }
.lap-foto figcaption { font-size: 11px; color: #444; margin-top: 4px; }
.lap-app .tile { min-height: 72px; }
.lap-form input[type="text"], .lap-form input[type="date"], .lap-form input[type="time"], .lap-form select, .lap-form textarea { min-height: 48px; font-size: 16px; width: 100%; box-sizing: border-box; }
.lap-form label { display: block; font-size: 13px; }
.lap-form label.check { display: flex; align-items: center; gap: 10px; min-height: 44px; }
.lap-g3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.lap-g2 { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; margin-bottom: 8px; }
.lap-step { display: grid; grid-template-columns: 1fr 52px 64px 52px; gap: 6px; align-items: center; margin-bottom: 6px; }
.lap-step__lbl small { display: block; color: var(--ink-muted); font-size: 12px; }
.lap-step__b { min-height: 48px; font-size: 22px; padding: 0; }
.lap-step input { text-align: center; }
.lap-row { border: 1px solid var(--line); border-radius: var(--radius); padding: 10px; margin-bottom: 10px; background: #fff; }
.lap-row__h { display: flex; justify-content: space-between; gap: 8px; align-items: flex-start; font-size: 14px; }
.lap-row__i, .lap-row__b { font-size: 12px; color: var(--ink-muted); margin: 6px 0; }
.lap-row__g { display: grid; grid-template-columns: 1fr 1fr 90px; gap: 8px; }
.lap-add { display: grid; grid-template-columns: 1fr auto; gap: 8px; align-items: end; margin-top: 8px; }
.lap-add label { grid-column: 1 / -1; }
.lap-add select, .lap-add .btn { min-height: 48px; }
.lap-live { position: sticky; bottom: 64px; background: #fff; border: 1px solid #222; border-radius: var(--radius); padding: 10px 12px; font-size: 13px; z-index: 5; }
.lap-big { min-height: 56px; }
.lap-pratinjau { margin-top: var(--s3); }
.report__sign { page-break-inside: avoid; }
@media (max-width: 560px) {
  .lap-fotos { grid-template-columns: 1fr; }
  .lap-row__g { grid-template-columns: 1fr 1fr; }
  .lap-row__g label:last-child { grid-column: 1 / -1; }
  .lap-g3 { grid-template-columns: 1fr; }
  .lap-chain li + li::before { left: -18px; }
  .lap-chain { flex-direction: column; align-items: flex-start; }
  .lap-chain li + li { margin-left: 0; }
  .lap-chain li + li::before { content: "↓"; left: 0; margin-right: 6px; }
}
'''

def patch_css():
    p = os.path.join(bp.OUT, "assets", "portal.css")
    s = open(p, encoding="utf-8").read()
    a, b = s.index(CSS_OPEN), s.index(CSS_CLOSE)
    s = s[:a] + CSS_OPEN + "\n" + CSS.strip("\n") + "\n" + s[b:]
    open(p, "w", encoding="utf-8").write(s)

if __name__ == "__main__":
    # timpa isi lama folder konstruksi/ (subfolder lama dibersihkan)
    old = os.path.join(bp.OUT, "konstruksi")
    if os.path.isdir(old):
        for n in os.listdir(old):
            q = os.path.join(old, n)
            if os.path.isdir(q): shutil.rmtree(q)
    build()
    patch_css()
    print("D4 ok")
