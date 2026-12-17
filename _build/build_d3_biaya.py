#!/usr/bin/env python3
"""D3 Perencanaan — biaya: DHSP (rekap), Bahan-Jasa-Sewa (harga), AHSP, RAB (kontrak/tender), RAP (pelaksanaan + biaya tidak langsung),
RAPL (realisasi lapangan). Halaman hanya kerangka; isi dirender oleh portal/assets/d3-biaya.js (DAStore.data: dhsp = harga proyek,
ahsp = salinan proyek, rab, btl). Ekspor/impor Excel: xlsx.js + master-import.js. BTL & RAPL dihitung di plus-biaya.js."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_portal as bp

bp.OUT = os.path.join(sys.argv[1] if len(sys.argv) > 1 else "..", "portal")

D3_SUBNAV = bp.SUBNAV["D3"]

SCRIPTS = ["assets/xlsx.js", "assets/master-import.js", "assets/d3-biaya.js"]
STYLES = ["assets/css/d3-biaya.css", "assets/css/master-import.css", "assets/css/detail-guide.css", "assets/css/backup-volume.css"]
PLUS = ["assets/plus-biaya.js"]   # BTL (RAP) dan RAPL


MASTER_LIBS = ["ahsp:PUPR", "ahsp:DKI", "ahsp:DOING"]   # AHSP master besar: dimuat saat halaman perlu "Panggil dari master"


def page(key, folder, title, intro, doc_type, extra=(), libs=(), after="", subnav=None):
    docs = f'''
        <section class="dc-docs" data-dc="docs" aria-label="Dokumen {doc_type} untuk persetujuan dan PDF">
          <div data-forms="{doc_type}"></div>
        </section>''' if doc_type else ""
    body = f'''      <div class="dc" data-d3="{key}">
        <div data-dc="editor"><p class="muted">Memuat data proyek…</p></div>{docs}
      </div>{after}
      <noscript><p class="mock-note">Halaman ini memerlukan JavaScript.</p></noscript>'''
    bp.shell("D3", folder, title, intro, body, scripts=list(extra) + SCRIPTS, styles=STYLES, subnav=subnav or D3_SUBNAV, doc_title=title, libs=libs)


page("rekap", "perencanaan/rekapitulasi", "Rekapitulasi RAB",
     "Rekapitulasi nilai dan bobot per Kategori & Sub Kategori RAB, pembulatan Rp 10.000, terbilang, serta perbandingan terhadap RAP langsung. Tersinkron otomatis dengan RAB proyek.", None)
page("rab", "perencanaan/rab", "Rencana Anggaran Biaya (RAB)",
     "Harga kontrak/tender untuk klien, dengan AHSP resmi (PUPR Cipta Karya, Jakarta) atau AHSP RAB sendiri. Seksi, sub, item; total, bobot, dan pembulatan terhitung otomatis. Impor/ekspor Excel, persetujuan, dan PDF.", "RAB",
     extra=["assets/detail-guide.js", "assets/backup-volume.js"])
page("rap", "perencanaan/rap", "Rencana Anggaran Pelaksanaan (RAP)",
     "Anggaran pelaksanaan internal dengan AHSP perusahaan sendiri: biaya langsung per item, biaya tidak langsung (overhead, BPJS Jakon, SMKK, kontinjensi), dan margin. Bukan untuk klien.", "RAP",
     extra=["assets/detail-guide.js"] + PLUS)
page("tenagakerja", "perencanaan/tenaga-kerja", "Perkiraan Tenaga Kerja",
     "Estimasi kebutuhan tenaga kerja (Orang-Hari / OH, rata-rata harian, puncak tenaga kerja, dan estimasi biaya upah) yang dihitung otomatis dari koefisien AHSP RAB dan jadwal pelaksanaan.", None)
# RAPL ada di menu Konstruksi (realisasi lapangan); hak akses tetap deck D3 karena memuat angka RAP.
page("rapl", "konstruksi/rapl", "Realisasi lapangan (RAPL)",
     "Biaya nyata di lapangan per item dan seksi WBS dari dokumen yang disetujui (pembelian, upah, mandor, lembur, kas kecil, pembayaran) dan realisasi manual, dibandingkan dengan RAB dan RAP.", "RPL", PLUS, subnav=bp.SUBNAV["D4"])
# alamat lama → alamat baru (bookmark)
_old = os.path.join(bp.OUT, "perencanaan", "rapl"); os.makedirs(_old, exist_ok=True)
open(os.path.join(_old, "index.html"), "w", encoding="utf-8").write('<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><meta name="robots" content="noindex, nofollow"><meta http-equiv="refresh" content="0; url=../../konstruksi/rapl/"><title>RAPL pindah ke Konstruksi</title></head><body><p>RAPL pindah ke <a href="../../konstruksi/rapl/">Konstruksi › RAPL</a>.</p></body></html>\n')
page("dhsp", "perencanaan/dhsp", "DHSP — Daftar Harga Satuan Pekerjaan",
     "Rekap harga satuan per item pekerjaan proyek ini, dihitung hanya dari AHSP dan harga yang ada di proyek: HS RAB, HS RAP, selisih, dan kode AHSP. Simpan sebagai dokumen untuk persetujuan dan PDF.", "DHSP")
page("harga", "perencanaan/harga", "Bahan, Jasa & Sewa (harga satuan dasar)",
     "Daftar harga bahan, jasa (tenaga), dan sewa alat milik proyek ini, dipakai semua analisa AHSP di proyek. Panggil harga dasar kota dari master (dengan tambahan harga lokasi bila perlu), lalu sesuaikan untuk proyek. Material atau harga baru untuk master diusulkan di bawah.", None,
     extra=["assets/master-usulan.js"], after='\n      <div data-usulan id="usulan"></div>')
page("ahsp", "perencanaan/ahsp", "Analisa Harga Satuan Pekerjaan (AHSP)",
     "AHSP proyek: salinan dari master (PUPR Cipta Karya, Jakarta, RAB sendiri, RAP do/ing) dan analisis sendiri. Panggil dari master, lalu sunting di proyek tanpa mengubah master. Harga mengikuti daftar Bahan, Jasa & Sewa proyek.", "AHSP", extra=["assets/detail-guide.js"], libs=MASTER_LIBS)

# Spesifikasi Teknik (sinkron uraian pekerjaan RAB + material AHSP + pemilihan kelas material A–D dari Master Data)
_spek_body = '''      <div class="dc st-wrap" data-spek="proyek">
        <div data-dc="editor" data-spek-root><p class="muted">Memuat spesifikasi teknik proyek…</p></div>
        <section class="dc-docs" data-dc="docs" aria-label="Dokumen SPK untuk persetujuan dan PDF">
          <div data-forms="SPK"></div>
        </section>
      </div>
      <noscript><p class="mock-note">Halaman ini memerlukan JavaScript.</p></noscript>'''
bp.shell("D3", "perencanaan/spesifikasi", "Spesifikasi Teknik &amp; Kelas Material",
         "Tersinkron otomatis dengan uraian pekerjaan RAB dan daftar material di AHSP. Pilih kelas mutu material (A–D) dari Master Data perusahaan, sunting spesifikasi teknis (RKS), lalu terbitkan sebagai dokumen laporan PDF resmi.",
         _spek_body, scripts=["assets/xlsx.js", "assets/master-import.js", "assets/spek-seed.js", "assets/spektek.js"],
         styles=["assets/css/d3-biaya.css", "assets/css/spektek.css"], subnav=D3_SUBNAV, doc_title="Spesifikasi Teknik")

# Backup Volume / Pemecahan Volume Pekerjaan (QTO tersinkron langsung ke Volume RAB)
_bv_body = '''      <div class="dc bv-wrap" data-bv="proyek">
        <div data-bv-root><p class="muted">Memuat daftar pekerjaan RAB &amp; tabel pemecahan volume…</p></div>
      </div>
      <noscript><p class="mock-note">Halaman ini memerlukan JavaScript.</p></noscript>'''
bp.shell("D3", "perencanaan/volume", "Backup Volume &amp; Pemecahan Pekerjaan (QTO)",
         "Tentukan jenis pekerjaan di RAB, lalu pecah perhitungan volumenya per lokasi/area, dimensi, panduan visual parametrik, dan pengurang bukaan (−) di sini. Total volume tersinkron otomatis ke kolom Volume RAB.",
         _bv_body, scripts=["assets/xlsx.js", "assets/detail-guide.js", "assets/backup-volume.js"],
         styles=["assets/css/d3-biaya.css", "assets/css/detail-guide.css", "assets/css/backup-volume.css"], subnav=D3_SUBNAV, doc_title="Backup Volume")
print("D3 biaya selesai")
