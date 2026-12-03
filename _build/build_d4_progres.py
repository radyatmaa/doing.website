#!/usr/bin/env python3
"""D4 Konstruksi — progres: ringkasan, input lapangan, LH, ABS, LM, LB, OPN.
Jalankan dari _build/:  python3 build_d4_progres.py ..
Isi halaman dibuat oleh portal/assets/d4-progres.js (skema DAForms) — builder ini hanya kerangka."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_portal as bp
bp.OUT = os.path.join(sys.argv[1] if len(sys.argv) > 1 else "..", "portal")

D4_SUBNAV = [("Ringkasan", "konstruksi"), ("Input lapangan", "konstruksi/lapangan"), ("Harian", "konstruksi/harian"),
             ("Absensi", "konstruksi/absensi"), ("Mingguan", "konstruksi/mingguan"), ("Bulanan", "konstruksi/bulanan"),
             ("Opname", "konstruksi/opname"), ("Material", "konstruksi/material"), ("Inspeksi", "konstruksi/inspeksi"),
             ("NCR", "konstruksi/ncr"), ("Perubahan", "konstruksi/perubahan"), ("Berita acara", "konstruksi/berita-acara")]
SC = ["assets/d4-progres.js"]
ST = ["assets/css/d4-progres.css"]

def page(folder, title, intro, body):
    bp.shell("D4", folder, title, intro, body, scripts=SC, styles=ST, subnav=D4_SUBNAV)

page("konstruksi", "Konstruksi — ringkasan",
     "Progres proyek aktif, laporan harian hari ini, dokumen yang menunggu tindakan Anda, dan alur dari RAB sampai tagihan termin.",
     '<div id="d4-home" class="d4-home"><noscript>Halaman ini membutuhkan JavaScript.</noscript></div>')

page("konstruksi/lapangan", "Input lapangan",
     "Isi laporan harian dari HP: pilih tanggal, cari item pekerjaan, ketuk +/− untuk volume dan tenaga, ambil foto. Tersimpan otomatis sebagai draf dan muncul di Laporan harian.",
     '<div id="d4-lapangan" class="d4-lapangan"><noscript>Halaman ini membutuhkan JavaScript.</noscript></div>')

page("konstruksi/harian", "Laporan harian (LH)",
     "Dibuat pelaksana setiap hari kerja sampai 17.00, diperiksa Site Manager, diketahui Head Konstruksi. Untuk mengisi dari lapangan pakai <a href=\"../lapangan/\">Input lapangan</a>.",
     '<div data-forms="LH"></div>')

page("konstruksi/absensi", "Absensi mingguan (ABS)",
     "Rekap kehadiran per pekerja dan upah mingguan. Setelah disetujui, upah diteruskan ke HR.",
     '<div data-forms="ABS"></div>')

page("konstruksi/mingguan", "Laporan mingguan (LM)",
     "Progres minggu ini terhadap Kurva S, dirangkum otomatis dari laporan harian.",
     '<div data-forms="LM"></div>')

page("konstruksi/bulanan", "Laporan bulanan (LB)",
     "Progres per seksi tiap 4 minggu untuk klien dan manajemen.",
     '<div data-forms="LB"></div>')

page("konstruksi/opname", "Opname dan BAKP (OPN)",
     "Pemeriksaan volume bersama dan berita acara kemajuan pekerjaan; dasar penagihan termin.",
     '<div data-forms="OPN"></div>')
print("D4 progres: 7 halaman")
