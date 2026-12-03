#!/usr/bin/env python3
"""D3 Perencanaan — halaman kerangka; tabel dirender oleh portal/assets/perencanaan.js."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_portal import shell, badge

SCRIPTS = ["data/leis.js", "assets/report.js", "assets/perencanaan.js"]
SUBNAV = [("Ringkasan", "perencanaan"), ("Kontrak", "perencanaan/kontrak"), ("RAB", "perencanaan/rab"),
          ("RAP", "perencanaan/rap"), ("AHSP", "perencanaan/ahsp"), ("Jadwal &amp; Kurva S", "perencanaan/jadwal"),
          ("Pengawasan", "perencanaan/pengawasan"), ("Dokumen", "perencanaan/dokumen")]
DATE = "2026-12-03"

def report(rid, title, no, body, status, meta="", sign=None, landscape=False, note=""):
    cls = "report report--landscape" if landscape else "report"
    s = f' data-report-sign="{sign}"' if sign else ""
    m = f' data-report-meta="{meta}"' if meta else ""
    return f'''      <div class="report-actions no-print">
        <button class="btn" type="button" data-print-report="{rid}">Unduh PDF</button>
        {status}{note}
      </div>
      <article class="{cls}" id="{rid}" data-report-title="{title}" data-report-no="{no}" data-report-date="{DATE}"{m}{s}>
{body}
      </article>'''

def page(folder, title, intro, body):
    shell("D3", folder, title, intro, body, scripts=SCRIPTS, subnav=SUBNAV, doc_title=title)

def R(name): return f'        <div data-render="{name}"></div>'

# Ringkasan
page("perencanaan", "Perencanaan proyek", "Ringkasan dokumen perencanaan DA-LEIS-2608: status, pemilik, dan alur persetujuan.",
 f'''      <section class="panel"><h2>Ringkasan proyek</h2>
{R("idx-ringkas")}</section>
      <section class="panel"><h2>Status dokumen</h2>
{R("idx-status")}</section>
      <section class="panel"><h2>Alur persetujuan</h2>
{R("idx-alur")}</section>''')

page("perencanaan/kontrak", "Ringkasan kontrak &amp; termin", "Format KTR: nilai, waktu, termin pembayaran (asumsi) dan kerangka pasal kunci.",
 report("ktr-leis-01", "RINGKASAN KONTRAK &amp; TERMIN PEMBAYARAN", "KTR-LEIS-01", R("ktr"), badge("info", "Diajukan"),
        meta="NILAI KONTRAK|Rp 575.960.000;MASA PELAKSANAAN|30 Nov 2026 – 7 Mar 2027 (14 minggu);NO. KONTRAK|(asumsi) 001/DA-LEIS/XI/2026",
        sign="Dibuat oleh|Head Finance;Diperiksa oleh|Head Konstruksi;Disetujui oleh|CEO"))

page("perencanaan/rab", "Rencana Anggaran Biaya (RAB)", "Bill of quantity lengkap per seksi, sub, grup, dan item; rekapitulasi, total, dan pembulatan.",
 report("rab-leis", "RENCANA ANGGARAN BIAYA (BILL OF QUANTITY)", "RAB-LEIS", R("rab"), badge("ok", "Disetujui"), landscape=True,
        meta="NILAI RAB|Rp 575.960.000 (dibulatkan);LUAS|398,15 m²",
        sign="Dibuat oleh|Head Desain;Diperiksa oleh|Head Konstruksi;Disetujui oleh|CEO"))

page("perencanaan/rap", "Rencana Anggaran Pelaksanaan (RAP)", "Harga jual RAB dibandingkan biaya pelaksanaan (kolom RAPL BoQ), dengan acuan AHSP sebagai pembanding; internal.",
 report("rap-leis", "RENCANA ANGGARAN PELAKSANAAN (INTERNAL)", "RAP-LEIS", R("rap"), badge("warn", "Diperiksa") + ' <span class="badge badge--bad">Rahasia internal</span>', landscape=True,
        sign="Dibuat oleh|Head Konstruksi;Diperiksa oleh|Head Finance;Disetujui oleh|CEO"))

page("perencanaan/ahsp", "Analisa Harga Satuan (AHSP)", "Daftar kode AHSP yang dipakai di RAB dan analisa per kode (tenaga, bahan, peralatan).",
 report("ahsp-leis", "ANALISA HARGA SATUAN PEKERJAAN", "AHSP-LEIS",
        '        <h3>A. Daftar kode AHSP yang dipakai</h3>\n' + R("ahsp-list") + '\n        <div data-render="ahsp-detail"></div>',
        badge("warn", "Diperiksa"), sign="Dibuat oleh|Head Desain;Diperiksa oleh|Head Konstruksi;Disetujui oleh|CEO"))

page("perencanaan/jadwal", "Jadwal pelaksanaan &amp; Kurva S", "Kurva S rencana, bobot per minggu, dan jadwal mingguan bergaya Gantt (14 minggu).",
 report("jdw-leis", "JADWAL PELAKSANAAN &amp; KURVA S", "JDW-LEIS", R("kurvas") + '\n' + R("gantt"), badge("ok", "Disetujui"), landscape=True,
        meta="MINGGU BERJALAN|W1, hari ke-4 (3 Des 2026)",
        sign="Dibuat oleh|Team Leader;Diperiksa oleh|Head Konstruksi;Disetujui oleh|CEO"))

rpb = report("rpb-leis", "RENCANA PENGAWASAN BERKALA", "RPB-LEIS", '        <h3>A. Titik periksa per tahap</h3>\n' + R("rpb"), badge("neutral", "Draf"), landscape=True,
        sign="Dibuat oleh|Team Leader;Diperiksa oleh|Head Konstruksi &amp; Head Desain;Disetujui oleh|CEO")
lamp = report("rpb-leis-lamp", "LAMPIRAN: STATUS QA ESTIMASI (CEK KESESUAIAN)", "RPB-LEIS-LAMP", R("cek"), badge("warn", "19 temuan"), landscape=True, sign="none")
page("perencanaan/pengawasan", "Rencana pengawasan berkala", "Titik periksa (hold/witness) per tahap dan lampiran cek kesesuaian estimasi.", rpb + "\n" + lamp)

up = '''      <p class="muted small no-print">Unggah prototipe: pilih berkas, lalu versi/tanggal/pengunggah tercatat di browser ini (localStorage). Isi berkas tidak disimpan. Status: ''' + " ".join([badge("neutral", "WIP"), badge("warn", "Review"), badge("ok", "Published"), badge("neutral", "Digantikan")]) + '''</p>
''' + report("gbr-leis", "DAFTAR GAMBAR KERJA", "GBR-LEIS", R("gbr"), badge("warn", "Diperiksa"), sign="none") + '''
      <h2 style="margin-top:32px">Dokumen unggahan lain</h2>
''' + R("slots")
page("perencanaan/dokumen", "Dokumen perencanaan (unggah)", "Gambar kerja, RKS, RKK, RMPK, dan laporan awal/menengah/akhir — slot unggah dengan versi dan status.", up)
print("D3 selesai")
