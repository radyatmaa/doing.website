#!/usr/bin/env python3
"""D4 mutu & logistik: MR, LPI, NCR, CCO, BA (formulir lewat DAForms; skema di portal/assets/d4-mutu.js)."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_portal as bp

bp.OUT = os.path.join(os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else ".."), "portal")

D4_SUBNAV = bp.SUBNAV["D4"]

PAGES = [
    ("konstruksi/material", "Permintaan material", "MR", "Permintaan material ke Pengadaan: isi otomatis dari Kalender & material (RAB, AHSP proyek, dan jadwal), lalu buat PO setelah disetujui."),
    ("konstruksi/inspeksi", "Inspeksi mutu &amp; K3", "LPI K3", "Laporan pemeriksaan mutu (LPI) sesuai RPB serta log K3 / SMKK &amp; Toolbox Meeting lapangan."),
    ("konstruksi/ncr", "Ketidaksesuaian (NCR)", "NCR", "Temuan, akar penyebab, tindakan koreksi, dan dampak biaya/waktu."),
    ("konstruksi/perubahan", "Perubahan pekerjaan (CCO)", "CCO", "Usulan pekerjaan tambah/kurang; setelah disetujui dapat diterapkan ke RAB."),
    ("konstruksi/berita-acara", "Berita acara", "BA", "Mulai kerja, serah terima sebagian, BAST-1, BAST-2, dan pemeriksaan kemajuan."),
]
for folder, title, typ, intro in PAGES:
    # MR: kebutuhan material dihitung kalender.js (RAB × AHSP proyek × jadwal); material:riil untuk satuan beli
    mr = typ == "MR"
    bp.shell("D4", folder, title, intro, f'<div data-forms="{typ}"></div>',
             scripts=(["assets/kalender.js"] if mr else []) + ["assets/d4-mutu.js"], styles=["assets/css/d4-mutu.css"], subnav=D4_SUBNAV,
             libs=["material:riil"] if mr else ())
print("OK d4-mutu")
