#!/usr/bin/env python3
"""Deck inti: D0 Dashboard, D1 Master data, D2 CRM, D11 Akses & akun.
Isi dirender oleh portal/assets/core-decks.js (data live dari DAStore); builder ini hanya kerangka HTML.
Jalankan dari _build/:  python3 build_core.py .."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_portal as bp

bp.OUT = os.path.join(sys.argv[1] if len(sys.argv) > 1 else "..", "portal")
SCRIPTS = ["assets/core-decks.js"]
STYLES = ["assets/css/core.css"]

def page(code, folder, title, intro, body, scripts=(), styles=()):
    bp.shell(code, folder, title, intro, body, scripts=SCRIPTS + list(scripts), styles=STYLES + list(styles), subnav=bp.SUBNAV.get(code))

# ---------------------------------------------------------------- D0
def d0():
    body = '''      <div id="dash-app" class="core">
        <section class="panel core-focus" id="dash-focus" aria-live="polite" hidden></section>
        <div class="grid grid-4" id="dash-kpi" aria-live="polite"></div>
        <section class="panel" aria-labelledby="h-portfolio">
          <div class="panel__head"><h2 id="h-portfolio">Portofolio proyek</h2><span class="btn-row"><a class="btn btn--sm" href="../proyek/klien/">Portal klien &amp; WhatsApp</a><a class="btn btn--sm btn--primary" href="../proyek/">Semua proyek</a></span></div>
          <div id="dash-portfolio"><p class="muted">Memuat ringkasan proyek…</p></div>
        </section>
        <section class="panel" id="dash-migration" aria-labelledby="h-mig"></section>
        <section class="panel" id="dash-appr-panel" aria-labelledby="h-appr">
          <h2 id="h-appr">Akun menunggu persetujuan <span class="badge badge--ok" id="approval-count">0 item</span></h2>
          <ul class="list" id="approval-list"></ul>
          <p class="muted" id="dash-appr-empty">Tidak ada akun yang menunggu persetujuan.</p>
        </section>
      </div>'''
    page("D0", "dashboard", "Dashboard perusahaan",
         "Ringkasan seluruh proyek yang dapat Anda akses: nilai kontrak, tagihan, biaya, persetujuan, dan kondisi lapangan.", body,
         scripts=["assets/xlsx.js", "assets/master-import.js", "assets/spek-seed.js", "assets/migrasi-excel.js"])

# ---------------------------------------------------------------- D1
def d1():
    body = '''      <div class="core" id="data-app">
        <div class="grid grid-4" id="vnd-kpi" aria-live="polite"></div>
        <section class="panel" aria-labelledby="h-pool">
          <h2 id="h-pool">Data pool terpusat</h2>
          <p class="muted small">AHSP dan harga bahan, upah, sewa untuk semua proyek. Tidak bergantung pada proyek aktif: proyek mengambil data dari sini, lalu menyuntingnya di proyek tanpa mengubah master. Harga bawaan Jakarta (JKT).</p>
          <div class="grid grid-3" id="vnd-links"></div>
        </section>
        <section class="panel" aria-labelledby="h-vnd">
          <h2 id="h-vnd">Vendor, subkon &amp; mandor</h2>
          <p class="muted small">Registri bersama untuk semua proyek; dipilih saat membuat PO dan pengeluaran.</p>
          <div data-forms="VND"></div>
        </section>
      </div>'''
    page("D1", "data", "Master data &amp; data pool",
         "Pusat data perusahaan: AHSP, harga bahan, upah, dan sewa per kota, serta registri vendor, subkon, dan mandor. Satu sumber untuk semua proyek.", body)

# ---------------------------------------------------------------- D2
def d2():
    body = '''      <div class="core" id="crm-app">
        <section class="panel" aria-labelledby="h-pipe">
          <div class="panel__head"><h2 id="h-pipe">Pipeline lead</h2>
            <span class="muted small" id="crm-filter-info"></span></div>
          <p class="muted small">Pilih nama tahap untuk menyaring daftar lead di bawah; pindahkan tahap lead lewat pilihan di tiap kartu.</p>
          <div class="kanban" id="crm-board"></div>
        </section>
        <section class="panel" aria-labelledby="h-crm">
          <h2 id="h-crm">Lead &amp; penawaran</h2>
          <div data-forms="LEAD PNW"></div>
        </section>
      </div>'''
    page("D2", "crm", "CRM &amp; penawaran",
         "Catat calon klien, kelola tahap pipeline, buat surat penawaran, dan jadikan lead yang menang sebagai proyek.", body)

# ---------------------------------------------------------------- D11
def d11():
    kasta = bp.table(["Pembuat akun", "Boleh membuat", "Divisi", "Status akun baru", "Boleh mengelola"], [
        ("CEO", "CEO (serah/bagi wewenang setara), Head, Team Leader, Staff", "Semua divisi", "Langsung aktif", "Semua akun selain dirinya; minimal 1 CEO aktif"),
        ("Head", "Team Leader, Staff", "Divisinya sendiri", "Menunggu persetujuan CEO", "Akun di bawahnya, divisi sendiri"),
        ("Team Leader", "—", "—", "—", "—"), ("Staff", "—", "—", "—", "—"),
    ])
    projects = '<p class="muted small">Belum ada proyek.</p>'
    body = f'''      <div id="akses-app" class="core">
      <nav class="sec-tabs" role="tablist" aria-label="Menu Akses &amp; Akun" data-sec-tabs data-sec-default="pengguna">
        <button type="button" class="sec-tab is-active" role="tab" aria-selected="true" data-sec-tab="pengguna">Daftar Pengguna &amp; Persetujuan</button>
        <button type="button" class="sec-tab" role="tab" aria-selected="false" data-sec-tab="peran" data-ceo-only>Peran &amp; Wewenang</button>
        <button type="button" class="sec-tab" role="tab" aria-selected="false" data-sec-tab="tambah">+ Tambah Akun</button>
        <button type="button" class="sec-tab" role="tab" aria-selected="false" data-sec-tab="keamanan">Keamanan &amp; Cadangan</button>
        <button type="button" class="sec-tab" role="tab" aria-selected="false" data-sec-tab="identitas">Identitas &amp; Logo</button>
        <button type="button" class="sec-tab" role="tab" aria-selected="false" data-sec-tab="audit" data-ceo-only>Matriks &amp; Log Audit</button>
      </nav>

      <section class="panel" id="roles-panel" data-sec-panel="peran" data-ceo-only aria-labelledby="h-roles">
        <div id="roles-app"><p class="muted small">Memuat daftar peran dan wewenang…</p></div>
      </section>

      <section class="panel" id="user-form-panel" data-sec-panel="tambah" aria-labelledby="h-new">
        <h2 id="h-new">Tambah akun baru</h2>
        <p class="muted" id="creator-rule">—</p>
        <form id="user-form" class="form" novalidate>
          <div class="field"><label for="u-name">Nama lengkap</label><input id="u-name" name="fullname" required></div>
          <div class="field"><label for="u-user">Nama pengguna</label><input id="u-user" name="username" autocomplete="off" required><span class="hint">4–32 karakter: huruf, angka, titik, minus, garis bawah.</span></div>
          <div class="field"><label for="u-pass">Kata sandi awal</label><div class="pw-wrap"><input id="u-pass" name="password" type="password" autocomplete="new-password" required><button class="pw-toggle" type="button" data-pw-toggle="u-pass" aria-label="Tampilkan kata sandi" aria-pressed="false"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z"/><circle cx="12" cy="12" r="3"/></svg></button></div><span class="hint">Pemilik akun wajib menggantinya saat pertama masuk. Disimpan sebagai hash Argon2id.</span></div>
          <div class="field"><label for="u-tier">Peran (Role)</label><select id="u-tier" name="tier"></select></div>
          <div class="field"><label for="u-div">Divisi</label><select id="u-div" name="division"></select></div>
          <fieldset class="field" id="user-projects"><legend>Akses proyek</legend>{projects}</fieldset>
          <div class="field field--full"><label class="check"><input type="checkbox" name="showOnStudio" id="u-studio"> Tampilkan di halaman Studio publik (Tim kami) — bisa diubah kapan saja oleh CEO/Head</label></div>
          <p id="user-msg" class="form-msg" role="status" hidden></p>
          <div class="field--full"><button class="btn btn--primary" type="submit">Buat akun</button></div>
        </form>
      </section>

      <section class="panel" id="persetujuan" data-sec-panel="pengguna" aria-labelledby="h-pending">
        <div class="panel__head"><h2 id="h-pending">Pengajuan &amp; pendaftaran akun menunggu persetujuan (CEO / Head)</h2><span class="muted" id="pending-count"></span></div>
        <div class="table-wrap"><table class="table"><thead><tr><th scope="col">Nama</th><th scope="col">Peran · divisi</th><th scope="col">Sumber / diajukan</th><th scope="col">Keputusan</th></tr></thead>
          <tbody id="pending-rows"></tbody></table></div>
      </section>

      <section class="panel" data-sec-panel="pengguna" aria-labelledby="h-users">
        <div class="panel__head"><h2 id="h-users">Daftar pengguna</h2><span class="muted" id="user-count"></span></div>
        <div class="table-wrap"><table class="table"><thead><tr><th scope="col">Nama</th><th scope="col">Peran</th><th scope="col">Divisi</th><th scope="col">Proyek</th><th scope="col">Status</th><th scope="col">2FA</th><th scope="col">Tanda tangan</th><th scope="col">Tim Studio</th><th scope="col">Dibuat oleh</th><th scope="col">Aksi</th></tr></thead>
          <tbody id="user-rows"></tbody></table></div>
        <p class="muted small" style="margin-top:8px" data-ceo-only>Kata sandi semua akun dilindungi hash Argon2id di server. Gunakan menu Akun di bilah atas atau tombol Tanda tangan di daftar pengguna untuk mengelola tanda tangan digital.</p>
      </section>

      <section class="panel" id="keamanan" data-sec-panel="keamanan" data-ceo-only aria-labelledby="h-2fa">
        <h2 id="h-2fa">Verifikasi dua langkah (2FA)</h2>
        <p class="muted small">Akun yang wajib tetapi belum memasang 2FA harus memasangnya saat masuk berikutnya, sebelum bisa memakai portal.</p>
        <fieldset class="sec-policy" id="twofa-policy">
          <legend class="visually-hidden">Kebijakan 2FA</legend>
          <label class="sec-opt"><input type="radio" name="twofa-policy" value="leaders"><span><strong>Wajibkan 2FA untuk CEO &amp; Head</strong><span class="muted small">Bawaan. Staff dan Team Leader boleh memasang sendiri.</span></span></label>
          <label class="sec-opt"><input type="radio" name="twofa-policy" value="all"><span><strong>Wajibkan 2FA untuk semua akun</strong><span class="muted small">Setiap akun harus memasang 2FA.</span></span></label>
          <label class="sec-opt"><input type="radio" name="twofa-policy" value="off"><span><strong>Tidak wajib</strong><span class="muted small">Setiap akun boleh memilih sendiri.</span></span></label>
        </fieldset>
        <div class="btn-row" style="margin-top:12px"><button class="btn btn--primary" type="button" id="twofa-policy-save" disabled>Simpan kebijakan</button></div>
        <p class="form-msg" id="twofa-policy-msg" role="status" hidden></p>
      </section>

      <section data-sec-backup data-sec-panel="keamanan"></section>

      <section class="panel" data-sec-panel="tambah" aria-labelledby="h-kasta"><h2 id="h-kasta">Aturan kasta penambahan akun</h2>{kasta}</section>

      <section class="panel" id="identitas" data-sec-panel="identitas" aria-labelledby="h-brand">
        <h2 id="h-brand">Identitas &amp; logo</h2>
        <p class="muted small">Logo dan nama brand dipakai di kop dan kaki semua laporan/PDF portal. Hanya CEO dan Head yang dapat mengubahnya.</p>
        <div id="brand-denied" class="muted" hidden>Peran Anda tidak dapat mengubah identitas. Pratinjau kop di bawah memperlihatkan tampilan saat ini.</div>
        <div class="core-brand" id="brand-box">
          <div class="core-brand__logo"><img id="brand-logo" alt="Logo laporan saat ini" width="160" height="60"></div>
          <div class="core-brand__form">
            <div class="field"><label for="brand-name">Nama brand (kaki laporan)</label>
              <input id="brand-name" type="text" autocomplete="off">
              <span class="hint">Tampil di kaki setiap laporan.</span></div>
            <div class="btn-row">
              <button class="btn btn--primary" type="button" id="brand-save">Simpan nama brand</button>
              <label class="btn" for="brand-file">Unggah logo baru…</label>
              <input type="file" id="brand-file" class="sr-only" accept="image/svg+xml,image/png,image/jpeg,image/webp,.svg,.png,.jpg,.jpeg,.webp">
              <button class="btn" type="button" id="brand-reset">Kembalikan logo bawaan</button>
            </div>
            <p class="form-msg" id="brand-msg" role="status" hidden></p>
            <p class="muted small">Format SVG, PNG, JPG, atau WebP. Gambar raster dikompres otomatis (maks 800 px). Pengembalian logo bawaan juga mengembalikan nama brand.</p>
          </div>
        </div>
        <h3>Pratinjau kop laporan</h3>
        <div class="report-actions no-print"><button class="btn" type="button" data-print-report="kop-contoh">Unduh PDF pratinjau</button></div>
        <div class="fx-paper core-kop" id="kop-host"></div>
        <p class="muted small" style="margin-top:12px"><strong>Catatan:</strong> pengaturan di atas hanya mengubah laporan/PDF di portal ini (tersimpan di browser). Logo situs publik tidak ikut berubah: ganti berkas <code>assets/img/logo.svg</code> (atau teks logo di header setiap halaman situs) saat mengunggah situs.</p>
      </section>

      <section class="panel" id="data-browser" data-sec-panel="keamanan" aria-labelledby="h-store">
        <h2 id="h-store">Data di browser ini</h2>
        <p class="muted small">Semua isian portal tersimpan di browser ini saja. Buat cadangan sebelum membersihkan data browser atau berpindah perangkat.</p>
        <div class="grid grid-3" id="store-kpi"></div>
        <div id="store-groups" style="margin-top:16px"></div>
        <div class="btn-row" style="margin-top:16px">
          <button class="btn btn--primary" type="button" id="bk-download">Unduh cadangan (JSON)</button>
          <label class="btn" for="bk-file" data-ceo-only>Pulihkan dari cadangan…</label>
          <input type="file" id="bk-file" class="sr-only" accept="application/json,.json" data-ceo-only>
          <button class="btn btn--danger" type="button" id="bk-clear" data-ceo-only>Kosongkan data proyek contoh</button>
        </div>
        <p class="form-msg" id="bk-msg" role="status" hidden></p>
        <p class="muted small">Cadangan JSON berisi data kerja proyek (daftar proyek, dokumen, isian proyek, dan pengaturan logo) serta mengecualikan sesi masuk, <strong>akun pengguna, hash kata sandi, dan log audit</strong> (yang tetap tersimpan di server). <strong>Foto dan file unggahan (IndexedDB) tidak ikut</strong> dalam ekspor JSON dan harus dicadangkan terpisah. Pulihkan menimpa data kerja saat ini; Kosongkan menghapus dokumen, data isian proyek, dan penanda contoh (akun dan daftar proyek tetap).</p>
      </section>

      <section class="panel" data-sec-panel="audit" data-ceo-only aria-labelledby="h-matrix"><h2 id="h-matrix">Matriks peran (tingkat × divisi × deck)</h2>
        <div id="role-matrix"></div>
        <h3 style="margin-top:16px">Akses proyek</h3><div id="proj-matrix"></div></section>
      <section class="panel" data-sec-panel="audit" data-ceo-only aria-labelledby="h-audit"><h2 id="h-audit">Log audit</h2>
        <div class="table-wrap"><table class="table"><caption>Aktivitas di browser ini</caption><thead><tr><th scope="col">Waktu</th><th scope="col">Pengguna</th><th scope="col">Aksi</th><th scope="col">Detail</th></tr></thead><tbody id="audit-live"></tbody></table></div>
      </section>
      </div>'''
    # Panel cadangan & enkripsi (agen DATA) mengisi <section data-sec-backup>. Bila berkasnya belum ada,
    # tag 404 tidak memengaruhi halaman (bagian itu tetap kosong).
    page("D11", "akses", "Admin pengguna &amp; akses",
         "Buat akun, kelola peran & wewenang (RBAC), setujui pengajuan, kelola logo laporan, dan cadangkan data.", body,
         scripts=["assets/sec-admin.js", "assets/roles-admin.js"], styles=["assets/css/sec-admin.css", "assets/css/roles-admin.css"])

if __name__ == "__main__":
    d0(); d1(); d2(); d11()
    print("ok core")
