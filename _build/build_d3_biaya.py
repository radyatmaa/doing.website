#!/usr/bin/env python3
"""D3 Perencanaan — biaya: DHSP (rekap), Bahan-Jasa-Sewa (harga), AHSP, RAB, RAP (editor web + dokumen persetujuan + PDF).
Halaman hanya kerangka; isi dirender oleh portal/assets/d3-biaya.js (DAStore.data: dhsp, ahsp, rab)."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_portal as bp

bp.OUT = os.path.join(sys.argv[1] if len(sys.argv) > 1 else "..", "portal")

D3_SUBNAV = [("Ringkasan", "perencanaan"), ("Kontrak", "perencanaan/kontrak"), ("RAB", "perencanaan/rab"), ("RAP", "perencanaan/rap"),
             ("AHSP", "perencanaan/ahsp"), ("DHSP", "perencanaan/dhsp"), ("Bahan, Jasa & Sewa", "perencanaan/harga"), ("Jadwal & Kurva S", "perencanaan/jadwal"),
             ("Pengawasan", "perencanaan/pengawasan"), ("Dokumen unggah", "perencanaan/dokumen")]
D3_SUBNAV = [(l.replace("&", "&amp;"), f) for l, f in D3_SUBNAV]

SCRIPTS = ["assets/d3-biaya.js"]
STYLES = ["assets/css/d3-biaya.css"]


def page(key, folder, title, intro, doc_type):
    docs = f'''
        <section class="dc-docs" data-dc="docs" aria-label="Dokumen {doc_type} untuk persetujuan dan PDF">
          <div data-forms="{doc_type}"></div>
        </section>''' if doc_type else ""
    body = f'''      <div class="dc" data-d3="{key}">
        <div data-dc="editor"><p class="muted">Memuat data proyek…</p></div>{docs}
      </div>
      <noscript><p class="mock-note">Halaman ini memerlukan JavaScript.</p></noscript>'''
    bp.shell("D3", folder, title, intro, body, scripts=SCRIPTS, styles=STYLES, subnav=D3_SUBNAV, doc_title=title)


page("rab", "perencanaan/rab", "Rencana Anggaran Biaya (RAB)",
     "Susun RAB bertingkat seksi, sub, item; total, bobot, dan pembulatan terhitung otomatis. Simpan sebagai draf, ajukan untuk persetujuan, lalu unduh PDF.", "RAB")
page("rap", "perencanaan/rap", "Rencana Anggaran Pelaksanaan (RAP)",
     "Biaya pelaksanaan (RAPL) per item dibandingkan dengan RAB; margin dan acuan AHSP. Dokumen internal, bukan untuk klien.", "RAP")
page("dhsp", "perencanaan/dhsp", "DHSP — Daftar Harga Satuan Pekerjaan",
     "Rekap harga satuan per item pekerjaan: HS RAB (dari AHSP PUPR) dan HS RAP (dari AHSP doing), selisih, dan kode AHSP. Dihitung otomatis; simpan sebagai dokumen untuk persetujuan dan PDF.", "DHSP")
page("harga", "perencanaan/harga", "Bahan, Jasa & Sewa (harga satuan dasar)",
     "Satu daftar harga bahan, jasa (tenaga), dan sewa alat untuk semua set AHSP (PUPR, RAP V1 doing, Analisa sendiri). Perubahan harga langsung dipakai semua analisa.", None)
page("ahsp", "perencanaan/ahsp", "Analisa Harga Satuan Pekerjaan (AHSP)",
     "Tiga set analisa: AHSP PUPR (RAB), AHSP RAP V1 doing architecture (RAP), dan Analisa sendiri (khusus proyek ini). Harga mengikuti daftar Bahan, Jasa & Sewa terbaru.", "AHSP")
print("D3 biaya selesai")
