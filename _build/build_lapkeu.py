#!/usr/bin/env python3
"""Finance perusahaan & laporan keuangan (SAK EMKM).
Halaman: perusahaan/finance (ringkasan, perusahaan.js), perusahaan/finance/laporan, perusahaan/finance/jurnal, finance/laporan (proyek).
Logika: portal/assets/lapkeu.js; gaya: portal/assets/css/lapkeu.css; data lintas proyek: portal/api/summary.php?action=lapkeu."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_portal as bp

bp.OUT = os.path.join(os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else ".."), "portal")

LK_SC = ["assets/xlsx.js", "assets/lapkeu.js"]
LK_ST = ["assets/css/lapkeu.css"]

# Ringkasan finance perusahaan (judul & intro sama dengan build_perusahaan.py), kini dengan sub-menu CO_D6
bp.shell("D6", "perusahaan/finance", "Finance perusahaan",
         "Roll-up keuangan seluruh proyek yang boleh Anda akses: piutang tagihan, arus kas 12 bulan terakhir, serta tagihan, penerimaan, dan biaya per proyek. Klik kode proyek untuk membuka Finance proyek tersebut.",
         '      <section data-co="finance" aria-live="polite"></section>\n',
         scripts=["assets/perusahaan.js"], styles=["assets/css/perusahaan.css"], subnav=bp.SUBNAV["CO_D6"])

bp.shell("D6", "perusahaan/finance/laporan", "Laporan keuangan",
         "Laporan posisi keuangan, laba rugi, arus kas, perubahan ekuitas, dan catatan atas laporan keuangan menurut SAK EMKM. Angka disusun dari jurnal umum serta dokumen proyek, penggajian, dan aset yang sudah disetujui.",
         '      <section data-lk="perusahaan" aria-live="polite"></section>\n',
         scripts=LK_SC, styles=LK_ST, subnav=bp.SUBNAV["CO_D6"], doc_title="Laporan keuangan perusahaan")

bp.shell("D6", "perusahaan/finance/jurnal", "Jurnal umum & akun",
         "Catat saldo awal, setoran modal, pinjaman, beban kantor, setoran pajak, dan penyesuaian. Jurnal harus seimbang dan disetujui sebelum masuk laporan. Bagan akun ada di bagian bawah.",
         '      <div data-forms="JU"></div>\n      <section data-lk="coa" aria-live="polite"></section>\n',
         scripts=LK_SC, styles=LK_ST, subnav=bp.SUBNAV["CO_D6"])

bp.shell("D6", "finance/laporan", "Laporan keuangan proyek",
         "Nilai kontrak, pendapatan diakui, tagihan dan piutang, biaya per kategori terhadap anggaran, laba kotor, arus kas per bulan, dan estimasi PPh final proyek aktif. Hanya dokumen yang disetujui dihitung.",
         '      <section data-lk="proyek" aria-live="polite"></section>\n',
         scripts=["assets/plus-biaya.js"] + LK_SC, styles=LK_ST, subnav=bp.SUBNAV["D6"])
print("ok build_lapkeu")
