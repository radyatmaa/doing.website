#!/usr/bin/env python3
"""Halaman perusahaan: HR dan Administrasi perusahaan (karyawan, gaji, surat, legalitas, aset, kontrak), roll-up lintas proyek, Pengadaan. Finance perusahaan dibangun oleh build_lapkeu.py.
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

page("D5", "perusahaan/pengadaan", "pengadaan", "Pengadaan perusahaan",
     "Roll-up pengadaan lintas proyek: PO disetujui per proyek dan per vendor, status penerimaan barang, serta PO yang lewat tanggal kirim tetapi belum diterima penuh. Registri vendor ada di Master data.",
     extra='      <p class="co-note"><a class="btn btn--sm" href="../../data/">Buka registri vendor (Master data)</a></p>\n')

HR_SC = ["assets/co-hr.js"]; HR_ST = ["assets/css/ops.css", "assets/css/co.css"]
ADM_SC = ["assets/co-adm.js"]

def mount(code, folder, title, intro, forms, subnav, scripts, styles=HR_ST, extra=""):
    body = extra + (f'      <div data-forms="{forms}"></div>' if forms else "")
    bp.shell(code, folder, title, intro, body, scripts=scripts, styles=styles, subnav=subnav)

# ---- HR perusahaan
hr_extra = ('      <section data-cohr="ringkasan" aria-live="polite"></section>\n'
            '      <h2 class="co-h2">Tenaga proyek</h2>\n'
            '      <p class="muted small">Pekerja proyek (tukang, mandor, laden) dari seluruh proyek yang boleh Anda akses.</p>\n'
            '      <section data-co="hr" aria-live="polite"></section>\n')
bp.shell("D7", "perusahaan/hr", "HR perusahaan",
         "Karyawan kantor, cuti, dan biaya gaji. Pekerja proyek diringkas di bagian bawah.", hr_extra,
         scripts=HR_SC + SC, styles=HR_ST + ST, subnav=bp.SUBNAV["CO_D7"])
mount("D7", "perusahaan/hr/karyawan", "Karyawan perusahaan", "Data karyawan kantor. Gaji, NPWP, BPJS, dan rekening hanya terlihat oleh Head ke atas serta divisi HR dan Finance.", "KAR", bp.SUBNAV["CO_D7"], HR_SC)
mount("D7", "perusahaan/hr/absensi", "Absensi & cuti", "Rekap kehadiran bulanan dan permohonan cuti karyawan.", "ABK CUTI", bp.SUBNAV["CO_D7"], HR_SC)
mount("D7", "perusahaan/hr/gaji", "Penggajian", "Daftar gaji bulanan, slip gaji, dan rekap. Tarif BPJS dan PPh 21 diisi sendiri; periksa tarif yang berlaku.", "GAJI", bp.SUBNAV["CO_D7"], HR_SC)

# ---- Administrasi perusahaan
adm_extra = ('      <section data-coadm="ringkasan" aria-live="polite"></section>\n'
             '      <h2 class="co-h2">Administrasi proyek</h2>\n'
             '      <p class="muted small">Dokumen legal proyek dan perizinan dari seluruh proyek yang boleh Anda akses.</p>\n'
             '      <section data-co="administrasi" aria-live="polite"></section>\n')
bp.shell("D8", "perusahaan/administrasi", "Administrasi perusahaan",
         "Surat, legalitas usaha, aset, dan kontrak kantor. Ringkasan lintas proyek ada di bagian bawah.", adm_extra,
         scripts=ADM_SC + SC, styles=HR_ST + ST, subnav=bp.SUBNAV["CO_D8"])
mount("D8", "perusahaan/administrasi/surat", "Surat & arsip", "Register surat masuk dan keluar dengan nomor otomatis.", "SRP", bp.SUBNAV["CO_D8"], ADM_SC)
mount("D8", "perusahaan/administrasi/legal", "Legalitas & izin usaha", "Akta, NIB, NPWP badan, SBU, SKK, KTA, dan dokumen lain beserta masa berlakunya.", "LGP", bp.SUBNAV["CO_D8"], ADM_SC)
mount("D8", "perusahaan/administrasi/aset", "Aset & inventaris", "Aset tetap dan inventaris kantor dengan pratinjau penyusutan.", "ASET", bp.SUBNAV["CO_D8"], ADM_SC)
mount("D8", "perusahaan/administrasi/kontrak", "Kontrak & langganan", "Sewa kantor, langganan software, asuransi, dan vendor tetap dengan pengingat jatuh tempo.", "KNP", bp.SUBNAV["CO_D8"], ADM_SC)
print("ok build_perusahaan")
