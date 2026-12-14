#!/usr/bin/env python3
"""Fase 2–3: halaman tambahan portal (pajak, paket tagihan, arus kas, kas kecil, stok, mandor, teknik, perizinan, portal klien).
Biaya tidak langsung (BTL) kini bagian halaman RAP; realisasi lapangan di konstruksi/rapl (build_d3_biaya.py).
Jalankan lewat build_all.py. Logika: portal/assets/plus-biaya.js + plus-teknik.js, gaya: portal/assets/css/plus.css."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_portal as bp

bp.OUT = os.path.join(os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else ".."), "portal")

def page(code, folder, title, intro, panel=None, forms=None):
    body = ""
    if panel:
        body += f'      <section data-plus="{panel}" aria-live="polite"></section>\n'
    if forms:
        body += f'      <div data-forms="{forms}"></div>'
    bp.shell(code, folder, title, intro, body, scripts=bp.PLUS_SC, styles=bp.PLUS_ST, subnav=bp.SUBNAV.get(code), doc_title=title)

# D3 Perencanaan
page("D3", "perencanaan/teknik", "Teknik: gambar, MAR, RFI, hold point &amp; EOT",
     "Register gambar dengan status SUPERSEDED otomatis, persetujuan material &amp; mock-up, RFI berbatas waktu, hold point yang mengunci pekerjaan, dan perpanjangan waktu.", "teknik", "GBR MAR RFI HP EOT")
# D5 Pengadaan
page("D5", "pengadaan/stok", "Stok, waste &amp; MOS", "Rekonsiliasi material dari penerimaan (PNR) terhadap pemakaian dan hitung fisik: stok teoretis, waste terhadap batas, dan nilai material on site.", "stok", "STK")
# D6 Finance
page("D6", "finance/billing", "Paket tagihan termin", "Uang muka, tagihan progres dengan pengembalian uang muka pro-rata dan retensi 5%, pelepasan retensi — lengkap dengan pajak, kuitansi, dan penanda e-Meterai.", None, "BIL")
page("D6", "finance/pajak", "Pajak jasa konstruksi", "Profil pajak proyek (PPh Final 4(2) PP 9/2022, PPN 12% DPP nilai lain 11/12 PMK 131/2024), kalkulator cepat, dan rekap setor/lapor per masa.", "pajak")
page("D6", "finance/arus-kas", "Arus kas &amp; Earned RAP", "Kinerja biaya: RAP (anggaran) terhadap RAPL (realisasi) — CPI, SPI, EAC, proyeksi margin, dan Kurva S arus kas rencana vs aktual dengan kebutuhan modal kerja puncak.", "arus-kas")
page("D6", "finance/kas-kecil", "Kas kecil proyek", "Imprest kas lapangan per periode: pengeluaran berbukti per kategori dan item RAB, saldo, serta permintaan pengisian kembali.", None, "KAS")
bp.shell(
    "D6", "finance/scan-nota", "Scan Nota &amp; Invoice (AI)",
    "Pindai foto nota tulisan tangan maupun struk kasir toko bangunan (satuan atau batch), audit matematika otomatis, ekspor Excel/CSV, lalu simpan 1-klik ke Pengeluaran (BYR), Kas Kecil (KAS), atau Penerimaan Barang (PNR).",
    '      <div id="scan-nota-app" class="sn-app" aria-live="polite"><p class="muted">Memuat pemindai nota AI…</p></div>',
    scripts=["assets/xlsx.js", "assets/master-import.js", "assets/ops-decks.js", "assets/plus-biaya.js", "assets/scan-nota.js"],
    styles=["assets/css/ops.css", "assets/css/plus.css", "assets/css/scan-nota.css"],
    subnav=bp.SUBNAV.get("D6"),
    doc_title="Scan Nota & Invoice (AI)",
)
# D7 HR
page("D7", "hr/mandor", "Mandor, kasbon &amp; lembur", "Opname mandor borongan dengan potongan kasbon otomatis dan retensi mandor, catatan kasbon, serta rekap lembur sesuai Kepmenaker 102/2004.", "mandor", "MDR KSB LBR")
# D8 Administrasi
page("D8", "administrasi/perizinan", "Perizinan PBG / SIMBG", "Tahapan PBG &amp; SLF di SIMBG, izin pengelola cluster, dan izin lingkungan — dengan target, retribusi, dan log kegiatan.", "izin", "IZN")
# D0 Portal klien
page("D0", "proyek/klien", "Portal klien &amp; WhatsApp", "Buat tautan baca-saja untuk klien (Kurva S, foto, termin, persetujuan material/CCO) dan kirim pesan operasional lewat WhatsApp dalam satu klik.", "klien")
print("ok build_plus")
