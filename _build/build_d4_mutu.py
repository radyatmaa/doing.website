#!/usr/bin/env python3
"""D4 mutu & logistik: MR, LPI, NCR, CCO, BA (formulir lewat DAForms; skema di portal/assets/d4-mutu.js)."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_portal as bp

bp.OUT = os.path.join(os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else ".."), "portal")

D4_SUBNAV = [("Ringkasan","konstruksi"),("Input lapangan","konstruksi/lapangan"),("Harian","konstruksi/harian"),
             ("Absensi","konstruksi/absensi"),("Mingguan","konstruksi/mingguan"),("Bulanan","konstruksi/bulanan"),
             ("Opname","konstruksi/opname"),("Material","konstruksi/material"),("Inspeksi","konstruksi/inspeksi"),
             ("NCR","konstruksi/ncr"),("Perubahan","konstruksi/perubahan"),("Berita acara","konstruksi/berita-acara")]

PAGES = [
    ("konstruksi/material", "Permintaan material", "MR", "Permintaan material ke Pengadaan: isi otomatis dari kebutuhan periode, lalu buat PO setelah disetujui."),
    ("konstruksi/inspeksi", "Inspeksi", "LPI", "Laporan pemeriksaan sesuai RPB; butir tidak sesuai dapat langsung dijadikan NCR."),
    ("konstruksi/ncr", "Ketidaksesuaian (NCR)", "NCR", "Temuan, akar penyebab, tindakan koreksi, dan dampak biaya/waktu."),
    ("konstruksi/perubahan", "Perubahan pekerjaan (CCO)", "CCO", "Usulan pekerjaan tambah/kurang; setelah disetujui dapat diterapkan ke RAB."),
    ("konstruksi/berita-acara", "Berita acara", "BA", "Mulai kerja, serah terima sebagian, BAST-1, BAST-2, dan pemeriksaan kemajuan."),
]
for folder, title, typ, intro in PAGES:
    bp.shell("D4", folder, title, intro, f'<div data-forms="{typ}"></div>',
             scripts=["assets/d4-mutu.js"], styles=["assets/css/d4-mutu.css"], subnav=D4_SUBNAV)
print("OK d4-mutu")
