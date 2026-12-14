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

# D6 Finance — 1) Tagihan & Scan Nota (AI)
FIN_TAGIHAN_BODY = '''      <div class="fin-tabs" data-fin="tagihan-tabs" role="tablist" aria-label="Menu Tagihan &amp; Scan Nota">
        <div class="fin-tabs__seg">
          <button type="button" class="fin-tabs__btn is-active" role="tab" aria-selected="true" data-fin-tab="tagihan">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8M8 17h5"/></svg>
            <span>Tagihan Termin (INV) &amp; Piutang</span>
          </button>
          <button type="button" class="fin-tabs__btn" role="tab" aria-selected="false" data-fin-tab="scan">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 7V5a1 1 0 0 1 1-1h2M17 4h2a1 1 0 0 1 1 1v2M20 17v2a1 1 0 0 1-1 1h-2M7 20H5a1 1 0 0 1-1-1v-2"/><path d="M8 12h8M8 9h5M8 15h6"/></svg>
            <span>Scan Nota &amp; Invoice (AI)</span>
          </button>
        </div>
        <div class="fin-tabs__links">
          <a href="pengeluaran/">Pengeluaran &amp; Opname Tukang</a>
          <a href="jurnal/">Jurnal Proyek</a>
          <a href="cost-control/">Cost Control →</a>
        </div>
      </div>
      <div data-fin-pane="tagihan">
        <section data-ops="fin-tagihan" aria-live="polite"></section>
        <div data-forms="INV"></div>
      </div>
      <div data-fin-pane="scan" hidden>
        <div id="scan-nota-app" class="sn-app" aria-live="polite"><p class="muted">Memuat pemindai nota AI…</p></div>
      </div>'''
bp.shell(
    "D6", "finance", "Tagihan &amp; Scan Nota (AI)",
    "Tagihan termin ke pemberi tugas (INV), pelacak piutang klien (AR Aging), serta pemindai nota &amp; invoice AI (satuan maupun batch dengan persetujuan penginput).",
    FIN_TAGIHAN_BODY,
    scripts=["assets/xlsx.js", "assets/master-import.js", "assets/ops-decks.js", "assets/plus-biaya.js", "assets/scan-nota.js", "assets/finance-hub.js"],
    styles=["assets/css/ops.css", "assets/css/plus.css", "assets/css/scan-nota.css", "assets/css/finance-hub.css"],
    subnav=bp.SUBNAV.get("D6"),
    doc_title="Tagihan & Scan Nota (AI)",
)

# D6 Finance — 2) Pengeluaran & Opname Tukang (Material/SMKK BYR terpisah dari Opname Tukang BYT + Pratinjau PDF)
FIN_EXP_BODY = '''      <section data-fin="pengeluaran" aria-live="polite"></section>
      <div data-forms="BYR BYT"></div>'''
bp.shell(
    "D6", "finance/pengeluaran", "Pengeluaran &amp; Opname Tukang",
    "Catat pengeluaran Material, Alat &amp; SMKK (BYR) terpisah dari Opname Tukang Harian/Borongan (BYT), lengkap dengan Pratinjau &amp; Cetak PDF Keseluruhan Pengeluaran beserta foto bukti invoice.",
    FIN_EXP_BODY,
    scripts=["assets/xlsx.js", "assets/ops-decks.js", "assets/plus-biaya.js", "assets/finance-hub.js"],
    styles=["assets/css/ops.css", "assets/css/plus.css", "assets/css/finance-hub.css"],
    subnav=bp.SUBNAV.get("D6"),
    doc_title="Pengeluaran & Opname Tukang",
)

# D6 Finance — 3) Jurnal Proyek (Kronologis per tanggal: Debit, Kredit, Saldo, Bukti Invoice)
bp.shell(
    "D6", "finance/jurnal", "Jurnal Proyek",
    "Tracking kronologis seluruh transaksi keuangan proyek berdasarkan tanggal — lengkap dengan No. Transaksi, Jenis, Kategori RAB, Uraian, Debit, Kredit, Saldo Berjalan, dan Bukti Invoice.",
    '      <section data-fin="jurnal" aria-live="polite"></section>',
    scripts=["assets/xlsx.js", "assets/ops-decks.js", "assets/plus-biaya.js", "assets/finance-hub.js"],
    styles=["assets/css/ops.css", "assets/css/plus.css", "assets/css/finance-hub.css"],
    subnav=bp.SUBNAV.get("D6"),
    doc_title="Jurnal Proyek",
)

# D6 Finance — 4) Cost Control (Terpisah dari Tagihan; termasuk pengeluaran belum alokasi RAB)
FIN_CC_BODY = '''      <section data-ops="fin-cost" aria-live="polite"></section>
      <div data-forms="CC"></div>'''
bp.shell(
    "D6", "finance/cost-control", "Cost Control Proyek",
    "Kontrol biaya per Kategori RAB terhadap RAP (komitmen PO, realisasi BYR Material/SMKK + BYT Opname Tukang + Kas Kecil, termasuk pengeluaran yang belum dialokasikan ke kategori RAB) serta AP Aging.",
    FIN_CC_BODY,
    scripts=["assets/ops-decks.js", "assets/plus-biaya.js", "assets/finance-hub.js"],
    styles=["assets/css/ops.css", "assets/css/plus.css", "assets/css/finance-hub.css"],
    subnav=bp.SUBNAV.get("D6"),
    doc_title="Cost Control Proyek",
)

page("D7", "hr", "HR &amp; tenaga kerja", "Pekerja proyek (tukang, mandor, laden, helper) dan daftar upah mingguan dari absensi. Karyawan kantor ada di HR perusahaan.", "hr-sum", "PKJ UPH")
page("D8", "administrasi", "Administrasi, legal &amp; rapat", "Surat keluar/masuk bernomor otomatis, dokumen legal &amp; masa berlaku, serta notulen rapat proyek (MoM) beserta pelacak tindak lanjutnya.", "adm-exp", "SRT LGL MOM")
page("D9", "serah-terima", "Serah terima &amp; pemeliharaan", "Punch list, garansi/komplain, hitung mundur masa pemeliharaan, dan retensi.", "ser-status", "PL GRS")
print("ok build_ops")
