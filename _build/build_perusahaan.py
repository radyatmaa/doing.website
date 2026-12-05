#!/usr/bin/env python3
"""Halaman perusahaan: roll-up lintas proyek untuk Finance, HR, Pengadaan, Administrasi.
Data dari portal/api/summary.php; logika tampilan: portal/assets/perusahaan.js; gaya: portal/assets/css/perusahaan.css."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_portal as bp

bp.OUT = os.path.join(os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else ".."), "portal")

SC = ["assets/perusahaan.js"]
ST = ["assets/css/perusahaan.css"]

def page(code, folder, kind, title, intro, extra="", scripts=SC, styles=ST):
    body = f'      <section data-co="{kind}" aria-live="polite"></section>\n' + extra
    bp.shell(code, folder, title, intro, body, scripts=scripts, styles=styles)

page("D6", "perusahaan/finance", "finance", "Finance perusahaan",
     "Roll-up keuangan seluruh proyek yang boleh Anda akses: piutang tagihan, arus kas 12 bulan terakhir, serta tagihan, penerimaan, dan biaya per proyek. Klik kode proyek untuk membuka Finance proyek tersebut.")
page("D7", "perusahaan/hr", "hr", "HR perusahaan",
     "Roll-up tenaga kerja lintas proyek: jumlah karyawan, biaya upah, mandor, lembur, dan kasbon yang belum dipotong per proyek. Registri karyawan lintas proyek ada di bagian bawah halaman.",
     extra='      <div data-forms="KRY"></div>',
     scripts=["assets/ops-decks.js"] + SC, styles=["assets/css/ops.css"] + ST)
page("D5", "perusahaan/pengadaan", "pengadaan", "Pengadaan perusahaan",
     "Roll-up pengadaan lintas proyek: PO disetujui per proyek dan per vendor, status penerimaan barang, serta PO yang lewat tanggal kirim tetapi belum diterima penuh. Registri vendor ada di Master data.",
     extra='      <p class="co-note"><a class="btn btn--sm" href="../../data/">Buka registri vendor (Master data)</a></p>\n')
page("D8", "perusahaan/administrasi", "administrasi", "Administrasi perusahaan",
     "Roll-up administrasi lintas proyek: dokumen legal yang kedaluwarsa atau berakhir dalam 60 hari, kemajuan perizinan, dan jumlah surat per proyek.")
print("ok build_perusahaan")
