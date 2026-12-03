#!/usr/bin/env python3
"""D3 Perencanaan (umum): Ringkasan, Kontrak, Jadwal & Kurva S, Pengawasan, Dokumen unggah.
RAB/RAP/DHSP/AHSP dibuat oleh build_d3_*.py lain. Logika ada di portal/assets/d3-umum.js."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_portal as bp

bp.OUT = os.path.join(sys.argv[1] if len(sys.argv) > 1 else "..", "portal")

D3_SUBNAV = [("Ringkasan", "perencanaan"), ("Kontrak", "perencanaan/kontrak"), ("RAB", "perencanaan/rab"), ("RAP", "perencanaan/rap"),
             ("AHSP", "perencanaan/ahsp"), ("DHSP", "perencanaan/dhsp"), ("Bahan, Jasa & Sewa", "perencanaan/harga"), ("Jadwal & Kurva S", "perencanaan/jadwal"),
             ("Pengawasan", "perencanaan/pengawasan"), ("Dokumen unggah", "perencanaan/dokumen")]
D3_SUBNAV = [(l.replace("&", "&amp;"), f) for l, f in D3_SUBNAV]
SCRIPTS = ["assets/d3-umum.js"]
STYLES = ["assets/css/d3-umum.css"]

def page(folder, title, intro, body):
    bp.shell("D3", folder, title, intro, body, scripts=SCRIPTS, styles=STYLES, subnav=D3_SUBNAV)

page("perencanaan", "Perencanaan proyek",
     "Ringkasan dokumen perencanaan proyek aktif: status tiap format, angka kunci, dan tautan ke setiap halaman.",
     '<div data-d3="ringkasan"></div>')
page("perencanaan/kontrak", "Kontrak & termin",
     "Nilai kontrak, para pihak, waktu, termin pembayaran, dan pasal pokok. Disusun di web, bisa disimpan sebagai draf, lalu diajukan dan diunduh sebagai PDF.",
     '<div data-forms="KTR"></div>')
page("perencanaan/jadwal", "Jadwal & Kurva S",
     "Atur rencana mingguan per item RAB; Kurva S rencana dan realisasi terbentuk otomatis. Bekukan sebagai dokumen untuk persetujuan dan PDF.",
     '<div data-d3="jadwal"></div>\n      <section class="panel"><div data-forms="JDW"></div></section>')
page("perencanaan/pengawasan", "Pengawasan berkala",
     "Rencana titik periksa (RPB) dan laporan pengawasan berkala (LPB). Butir tidak sesuai dapat langsung dijadikan NCR.",
     '<div data-forms="RPB LPB"></div>')
page("perencanaan/dokumen", "Dokumen unggah",
     "Gambar, RKS, RKK, Justek, RMPK, dan laporan awal/menengah/akhir. Hanya diunggah dan diunduh; versi naik otomatis.",
     '<div data-d3="dok"></div>\n      <section class="panel"><div data-forms="DOK"></div></section>')
print("D3 umum selesai")
