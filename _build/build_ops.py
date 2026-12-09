#!/usr/bin/env python3
"""Deck operasional D5 Pengadaan, D6 Finance, D7 HR, D8 Administrasi, D9 Serah terima.
Jalankan: python3 build_ops.py ..   Logika ada di portal/assets/ops-decks.js (skema DAForms PO PNR INV BYR CC PKJ UPH SRT LGL PL GRS)."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_portal as bp

bp.OUT = os.path.join(sys.argv[1] if len(sys.argv) > 1 else "..", "portal")
SC = ["assets/ops-decks.js"]
ST = ["assets/css/ops.css"]

def page(code, folder, title, intro, panel, forms):
    body = (f'      <section data-ops="{panel}" aria-live="polite"></section>\n' if panel else "") + f'      <div data-forms="{forms}"></div>'
    bp.shell(code, folder, title, intro, body, scripts=SC, styles=ST, subnav=bp.SUBNAV.get(code))

page("D5", "pengadaan", "Pengadaan &amp; logistik", "Dari permintaan material, perbandingan harga 3 vendor (RFQ), Purchase Order, hingga penerimaan barang di lokasi.", "po-mr", "RFQ PO PNR")
page("D6", "finance", "Finance &amp; cost control", "Tagihan termin, pengeluaran, dan panel biaya live per seksi RAB, termin, dan arus kas.", "fin-cost", "INV BYR CC")
page("D7", "hr", "HR &amp; tenaga kerja", "Pekerja proyek (tukang, mandor, laden, helper) dan daftar upah mingguan dari absensi. Karyawan kantor ada di HR perusahaan.", "hr-sum", "PKJ UPH")
page("D8", "administrasi", "Administrasi, legal &amp; rapat", "Surat keluar/masuk bernomor otomatis, dokumen legal &amp; masa berlaku, serta notulen rapat proyek (MoM) beserta pelacak tindak lanjutnya.", "adm-exp", "SRT LGL MOM")
page("D9", "serah-terima", "Serah terima &amp; pemeliharaan", "Punch list, garansi/komplain, hitung mundur masa pemeliharaan, dan retensi.", "ser-status", "PL GRS")
print("ok build_ops")
