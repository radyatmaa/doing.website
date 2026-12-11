#!/usr/bin/env python3
"""D10 Jurnal & situs + Portofolio (editor ala Medium) + halaman publik cerita proyek.
Jalankan: python3 build_d10.py "$SITE"   (aman dijalankan ulang / idempoten)"""
import os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_portal as bp

SITE = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else (os.environ.get("DA_SITE") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
bp.OUT = os.path.join(SITE, "portal")

def read(p):
    with open(os.path.join(SITE, p), encoding="utf-8") as f: return f.read()
def write(p, s):
    full = os.path.join(SITE, p); os.makedirs(os.path.dirname(full), exist_ok=True)
    with open(full, "w", encoding="utf-8") as f: f.write(s)

# ---------------------------------------------------------------- Halaman portal D10
CSS = ["assets/css/d10.css"]
SUB = [("Ringkasan &amp; situs", "jurnal"), ("Konten Web (CMS)", "jurnal/konten"), ("Jurnal (artikel)", "jurnal/artikel"), ("Portofolio", "jurnal/portofolio"), ("Tim Studio", "jurnal/tim")]

def field(fid, label, inner, full=False, hint=""):
    h = f'<span class="hint">{hint}</span>' if hint else ""
    return f'<div class="field{" field--full" if full else ""}"><label for="{fid}">{label}</label>{inner}{h}</div>'

SUMMARY = (
    field("pf-f-summary", 'Ringkasan untuk SEO (<span id="pf-sum-lang">ID</span>)', '<textarea id="pf-f-summary" data-f="summary" rows="3" maxlength="300"></textarea>', full=True,
          hint='Dipakai sebagai ringkasan kartu &amp; cadangan meta description. Ideal 120–155 karakter: <span class="pf-count" id="pf-sumcount">0 / 155</span>')
    + field("pf-seo-title", 'SEO Meta Title (<span data-seo-lang>ID</span>)', '<input id="pf-seo-title" data-seo="seoTitle" maxlength="75" placeholder="Otomatis dari judul atau klik Buat SEO Otomatis (AI)">',
            hint='Ideal ≤ 60 karakter untuk Google &amp; mesin pencari AI.')
    + field("pf-seo-kw", 'SEO Kata Kunci / Keywords (<span data-seo-lang>ID</span>)', '<input id="pf-seo-kw" data-seo="seoKeywords" maxlength="240" placeholder="Mis. arsitek jakarta, design and build, rumah tropis minimalis">',
            hint='Pisahkan dengan koma (6–10 kata kunci relevan).')
    + field("pf-seo-desc", 'SEO Meta Description (<span data-seo-lang>ID</span>)', '<textarea id="pf-seo-desc" data-seo="seoDesc" rows="2" maxlength="180" placeholder="Deskripsi khusus hasil pencarian Google, Bing, ChatGPT, Perplexity, dan Gemini"></textarea>', full=True,
            hint='Kosongkan untuk otomatis memakai Ringkasan di atas. Ideal 120–155 karakter.')
)

def slug_field(path):
    return field("pf-f-slug", "Slug (alamat)", '<input id="pf-f-slug" data-f="slug" maxlength="60" placeholder="huruf-kecil-dan-minus" autocomplete="off">',
                 hint=f'Huruf kecil, angka, tanda minus. Alamat: <span id="pf-slug-url">/{path}?id=…</span>')

META_PF = "".join([
    field("pf-f-location", "Lokasi", '<input id="pf-f-location" data-f="location" maxlength="80" placeholder="Mis. Sukabumi">'),
    field("pf-f-year", "Tahun", '<input id="pf-f-year" data-f="year" inputmode="numeric" maxlength="4" placeholder="2026">'),
    field("pf-f-type", "Tipe", '<select id="pf-f-type" data-f="type"><option value="rumah">Rumah tinggal</option><option value="komersial">Komersial</option><option value="renovasi">Renovasi</option><option value="interior">Interior</option></select>'),
    field("pf-f-scope", "Lingkup", '<select id="pf-f-scope" data-f="scope"><option value="db">Design &amp; Build</option><option value="desain">Desain saja</option><option value="build">Bangun saja</option></select>'),
    field("pf-f-area", "Luas (m²)", '<input id="pf-f-area" data-f="area" inputmode="decimal" maxlength="8" placeholder="Opsional">'),
    field("pf-f-order", "Urutan di Beranda", '<input id="pf-f-order" data-f="order" type="number" min="1" max="99" inputmode="numeric" placeholder="1–6 (opsional)">', hint="Angka lebih kecil tampil lebih awal di Beranda."),
    '<div class="field field--full"><label class="check"><input id="pf-f-featured" data-f="featured" type="checkbox"> Tampilkan di Beranda (Proyek pilihan · maks. 6 kartu)</label></div>',
    slug_field("proyek/kabar/"), SUMMARY])
META_JR = "".join([
    field("pf-f-category", "Kategori", '<select id="pf-f-category" data-f="category"><option value="panduan">Panduan</option><option value="lapangan">Catatan lapangan</option><option value="riset">Riset</option></select>'),
    slug_field("jurnal/baca/"), SUMMARY])

DENIED_PF = """      <div id="pf-denied" class="panel pf-denied" hidden>
        <h2>Akses dibatasi</h2>
        <p>Hanya Head dan CEO yang bisa menyunting portofolio.</p>
        <p class="muted small">Peran Anda saat ini: <strong data-role-label>—</strong>. Hubungi Head divisi Desain atau CEO bila perlu mengubah cerita proyek.</p>
      </div>
"""
DENIED_JR = '      <div id="pf-denied" class="panel pf-denied" hidden><h2>Akses dibatasi</h2><p>Akun Anda tidak punya akses ke editor jurnal.</p></div>\n'

def editor_body(kind):
    jr = kind == "jurnal"
    noun = "artikel" if jr else "cerita"
    denied = DENIED_JR if jr else DENIED_PF
    meta = META_JR if jr else META_PF
    help_img = "Gambar diperkecil dan dikompres otomatis (sampul maks. 2000 px, isi maks. 1600 px, WebP/JPEG, ± 350–500 KB) sebelum disimpan. Pilih teks di paragraf untuk memunculkan tebal, miring, dan tautan."
    list_intro = ('Tulis artikel panduan, catatan lapangan, atau riset. Semua peran boleh menulis; <strong>menerbitkan hanya Head dan CEO</strong> — peran lain memakai “Ajukan terbit”.' if jr
                  else 'Semua portofolio di Beranda dan halaman Proyek terhubung ke sini. Tambah, ganti foto (otomatis dikompres), atau hapus proyek langsung dari web. Hanya Head dan CEO yang bisa menyunting.')
    datafile = "jurnal.js" if jr else "portfolio.js"
    return f'''      <div id="pf-root" data-kind="{kind}">
{denied}      <div id="pf-app" hidden>
        <div id="pf-list-view">
          <section class="panel" aria-labelledby="h-pf-list">
            <div class="panel__head"><h2 id="h-pf-list">{"Artikel jurnal" if jr else "Portofolio proyek"}</h2><button class="btn btn--primary" id="pf-new" type="button">{"Tulis artikel baru" if jr else "Tambah portofolio baru"}</button></div>
            <p class="pf-help">{list_intro}</p>
            <p class="pf-who" id="pf-who"></p>
            <p class="pf-store" id="pf-store" role="status"></p>
            <div class="pf-cards" id="pf-cards"></div>
          </section>
          <section class="panel" aria-labelledby="h-pf-exp">
            <h2 id="h-pf-exp">Sinkron ke situs publik</h2>
            <p class="pf-help">Di hosting (<strong>www.doing-architecture.com</strong>), setiap perubahan yang Anda terbitkan langsung disinkronkan ke situs publik untuk semua pengunjung. Anda juga bisa klik <strong>Sinkron langsung ke situs</strong> di bawah, atau unduh <code>{datafile}</code> sebagai cadangan / pratinjau lokal.</p>
            <p class="muted small" id="pf-exp-info"></p>
            <div class="btn-row"><button class="btn btn--primary" id="pf-sync" type="button">Sinkron langsung ke situs</button><button class="btn" id="pf-export" type="button">Unduh {datafile}</button></div>
          </section>
        </div>

        <div id="pf-editor-view" hidden>
          <div class="pf-bar" role="toolbar" aria-label="Aksi {noun}">
            <button class="btn btn--sm" id="pf-back" type="button">← Daftar</button>
            <span class="badge badge--neutral" id="pf-status">Draf</span>
            <span class="pf-saved" id="pf-saved" role="status" aria-live="polite"></span>
            <span class="pf-spacer"></span>
            <button class="btn btn--sm" id="pf-preview" type="button">Pratinjau</button>
            <button class="btn btn--sm" id="pf-save" type="button">Simpan</button>
            <button class="btn btn--sm btn--primary" id="pf-publish" type="button">Terbitkan</button>
            <button class="btn btn--sm btn--danger" id="pf-delete" type="button">Hapus</button>
          </div>
          <p class="form-msg" id="pf-msg" role="status" hidden></p>
          <div class="pf-lang" role="group" aria-label="Bahasa isi">
            <button type="button" data-lang="id" aria-pressed="true">Bahasa Indonesia</button>
            <button type="button" data-lang="en" aria-pressed="false">English (opsional)</button>
            <button class="btn btn--sm" id="pf-copy" type="button" hidden>Salin isi dari Indonesia</button>
          </div>
          <div class="pf-ai-bar" id="pf-ai-bar" role="toolbar" aria-label="Asisten AI Gemini">
            <span class="pf-ai-bar__lbl">Asisten AI Gemini</span>
            <div class="pf-ai-bar__btns">
              <button class="btn btn--sm" id="pf-ai-tr" type="button" data-ai-task="translate_en">Terjemahkan ID → EN</button>
              <button class="btn btn--sm" id="pf-ai-gram" type="button" data-ai-task="grammar">Perbaiki Grammar</button>
              <button class="btn btn--sm" id="pf-ai-sug" type="button" data-ai-task="suggest">Saran Kalimat</button>
              <button class="btn btn--sm btn--primary" id="pf-ai-seo" type="button" data-ai-task="seo">Buat SEO Otomatis</button>
            </div>
            <div class="pf-ai-out" id="pf-ai-out" hidden></div>
          </div>
          <div class="pf-sheet">
            <div class="pf-canvas">
              <div class="pf-cover" id="pf-cover"></div>
              <label class="visually-hidden" for="pf-title">Judul</label>
              <textarea class="pf-title" id="pf-title" rows="1" maxlength="160" placeholder="Judul {noun}"></textarea>
              <label class="visually-hidden" for="pf-sub">Subjudul</label>
              <textarea class="pf-sub" id="pf-sub" rows="1" maxlength="300" placeholder="Subjudul (opsional)"></textarea>
              <p class="pf-count" id="pf-tcount" role="status"></p>
              <div class="pf-blocks" id="pf-blocks"></div>
              <div class="pf-add">
                <button class="pf-plus" id="pf-plus" type="button" aria-expanded="false" aria-controls="pf-menu" aria-label="Tambah blok">+</button>
                <div class="pf-menu" id="pf-menu" hidden>
                  <button class="btn btn--sm" type="button" data-add="p">Paragraf</button>
                  <button class="btn btn--sm" type="button" data-add="h">Heading</button>
                  <button class="btn btn--sm" type="button" data-add="q">Kutipan</button>
                  <button class="btn btn--sm" type="button" data-add="img">Gambar</button>
                  <button class="btn btn--sm" type="button" data-add="ul">Daftar</button>
                </div>
              </div>
            </div>
          </div>
          <section class="panel pf-meta" aria-labelledby="h-pf-meta">
            <h2 id="h-pf-meta">{"Keterangan artikel" if jr else "Keterangan proyek"}</h2>
            <div class="form">{meta}</div>
            <p class="pf-help" style="margin-top:12px">{help_img}</p>
          </section>
        </div>
      </div>
      <div class="pf-fmt" id="pf-fmt" role="toolbar" aria-label="Format teks" hidden>
        <button type="button" data-cmd="bold" aria-label="Tebal"><strong>B</strong></button>
        <button type="button" data-cmd="italic" aria-label="Miring"><em>I</em></button>
        <button type="button" data-cmd="link" aria-label="Tautan">Tautan</button>
        <button type="button" data-cmd="unlink" aria-label="Hapus tautan">✕</button>
      </div>
      </div>'''

def sfield(key, label, tag, maxlen, rows=""):
    r = f' rows="{rows}"' if rows else ""
    if tag == "textarea":
        inner = f'<textarea id="s-{key}" data-s="{key}" maxlength="{maxlen}"{r}></textarea>'
    else:
        inner = f'<input id="s-{key}" data-s="{key}" maxlength="{maxlen}">'
    return field(f"s-{key}", label, inner, full=(tag == "textarea"), hint=f'<span data-sc="{key}">0 / {maxlen}</span>')

site_body = f'''      <div id="pf-root" data-kind="site">
      <nav class="sec-tabs" role="tablist" aria-label="Menu Jurnal &amp; Situs" data-sec-tabs data-sec-default="ringkasan">
        <button type="button" class="sec-tab is-active" role="tab" aria-selected="true" data-sec-tab="ringkasan">Ringkasan &amp; Sinkron</button>
        <button type="button" class="sec-tab" role="tab" aria-selected="false" data-sec-tab="ai" data-ceo-only>AI Gemini &amp; Memori</button>
        <button type="button" class="sec-tab" role="tab" aria-selected="false" data-sec-tab="wa">WhatsApp &amp; Jurnal</button>
        <button type="button" class="sec-tab" role="tab" aria-selected="false" data-sec-tab="pdf">Company Profile (PDF)</button>
      </nav>
      <section class="panel" data-sec-panel="ringkasan" aria-labelledby="h-st">
        <h2 id="h-st">Ringkasan konten situs</h2>
        <div class="stats" id="st-stats"></div>
        <div class="btn-row">
          <a class="btn btn--primary" href="portofolio/">Editor portofolio</a>
          <a class="btn btn--primary" href="konten/">Konten Web (CMS)</a>
          <a class="btn btn--primary" href="artikel/">Editor jurnal</a>
          <a class="btn btn--primary" href="tim/">Tim Studio (1:1)</a>
          <a class="btn" href="../../" target="_blank" rel="noopener">Beranda</a>
          <a class="btn" href="../../proyek/" target="_blank" rel="noopener">Halaman Proyek</a>
          <a class="btn" href="../../jurnal/" target="_blank" rel="noopener">Halaman Jurnal</a>
          <a class="btn" href="../../studio/" target="_blank" rel="noopener">Halaman Studio</a>
        </div>
        <p class="pf-store" id="pf-store" role="status"></p>
      </section>
      <section class="panel" data-sec-panel="pdf" aria-labelledby="h-sf" id="sf-root">
        <h2 id="h-sf">Company profile (PDF)</h2>
        <div id="sf-denied" class="pf-denied" hidden><p>Hanya CEO dan Head yang bisa mengelola company profile.</p></div>
        <div id="sf-app" hidden>
          <p class="pf-help">PDF ini menjadi flipbook di halaman Profil perusahaan dan section Company profile di Studio; tombol unduh PDF hanya ada di halaman Profil perusahaan. Tombol <strong>Company profile</strong> di Beranda, Studio, dan footer membuka halaman itu. Hanya PDF, maks. 20 MB. Selama belum ada unggahan, situs memakai company profile bawaan (48 halaman, Desember 2026).</p>
          <p class="pf-help">Setelah diunggah, setiap halaman PDF otomatis diubah menjadi gambar untuk <strong>flipbook</strong> (buku A5 yang bisa dibalik) di halaman Profil perusahaan. Biarkan halaman portal ini terbuka sampai muncul tulisan “Selesai”. Susun PDF dengan ukuran A5 tegak.</p>
          <p id="sf-current" class="muted small" role="status">Memuat…</p>
          <p id="sf-pages" class="muted small"></p>
          <p class="form-msg" id="sf-msg" role="status" hidden></p>
          <div class="btn-row">
            <button class="btn btn--primary" id="sf-pick" type="button">Pilih PDF…</button>
            <button class="btn" id="sf-rebuild" type="button" hidden>Buat ulang halaman flipbook</button>
            <button class="btn btn--danger" id="sf-del" type="button" hidden>Hapus PDF</button>
          </div>
          <input id="sf-file" type="file" accept="application/pdf,.pdf" hidden>
        </div>
      </section>
      <section class="panel" data-sec-panel="ringkasan" aria-labelledby="h-rv">
        <h2 id="h-rv">Artikel menunggu terbit</h2>
        <ul class="st-review" id="st-review"></ul>
      </section>
      <section class="panel" data-sec-panel="wa" aria-labelledby="h-set">
        <h2 id="h-set">Judul &amp; pengantar halaman Jurnal</h2>
        <p class="pf-help">Mengganti judul besar dan kalimat pengantar di halaman /jurnal/ dan /en/journal/. Kosongkan untuk memakai teks bawaan. Hanya Head dan CEO yang bisa mengubah.</p>
        <p class="pf-help" id="st-note" hidden>Anda hanya bisa melihat pengaturan ini.</p>
        <div class="form">
          {sfield("titleId", "Judul (Indonesia)", "input", 90)}{sfield("titleEn", "Title (English)", "input", 90)}
          {sfield("leadId", "Pengantar (Indonesia)", "textarea", 220, 3)}{sfield("leadEn", "Intro (English)", "textarea", 220, 3)}
        </div>
        <p class="form-msg" id="st-msg" role="status" hidden></p>
        <div class="btn-row"><button class="btn btn--primary" id="st-save" type="button">Simpan pengaturan</button><button class="btn" id="st-reset" type="button">Kembalikan ke bawaan</button></div>
      </section>
      <section class="panel" data-sec-panel="ai" aria-labelledby="h-ai-cfg" id="ai-cfg-root">
        <h2 id="h-ai-cfg">Pengaturan AI Gemini &amp; Chatbox Konsultan (CEO)</h2>
        <div id="ai-cfg-denied" class="pf-denied" hidden><p>Hanya CEO yang dapat mengatur Gemini API Key dan mengaktifkan Chatbox AI di situs publik.</p></div>
        <div id="ai-cfg-app" hidden>
          <p class="pf-help">Hubungkan akun Google AI Studio (<strong>radya.adyatma@gmail.com</strong> → <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer">aistudio.google.com/apikey</a>) agar editor <strong>Portofolio</strong>, <strong>Jurnal</strong>, dan <strong>Tim Studio</strong> bisa menerjemahkan ID → EN, memperbaiki grammar, menyarankan kalimat, mengisi SEO otomatis, serta menyalakan <strong>Chatbox Konsultan AI</strong> di situs publik yang otomatis masuk ke <strong>CRM (D2)</strong>. API Key dienkripsi AES-256-GCM di SQLite server (aman saat deploy ulang).</p>
          <p class="muted small" id="ai-cfg-status" role="status">Memuat status AI…</p>
          <div class="form">
            <div class="field field--full">
              <label for="ai-api-key">Gemini API Key (Google AI Studio)</label>
              <input id="ai-api-key" type="password" autocomplete="new-password" placeholder="AIzaSy… (kosongkan bila hanya mengubah model atau toggle chatbox)">
              <span class="hint">Disimpan terenkripsi di server. Tidak pernah dikirim ke browser pengunjung.</span>
            </div>
            <div class="field">
              <label for="ai-model">Model Gemini</label>
              <select id="ai-model">
                <option value="gemini-2.5-flash">gemini-2.5-flash (Cepat &amp; hemat — disarankan)</option>
                <option value="gemini-3.8-flash">gemini-3.8-flash (Generasi terbaru Google)</option>
                <option value="gemini-2.5-flash-lite">gemini-2.5-flash-lite (Paling ringan)</option>
                <option value="gemini-2.5-pro">gemini-2.5-pro (Kualitas editorial tertinggi)</option>
              </select>
              <div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap;align-items:center">
                <button class="btn btn--sm" id="ai-models-refresh" type="button">Muat model aktif dari Google</button>
              </div>
              <span class="hint">Jika Google memensiunkan model lama, sistem otomatis beralih ke model aktif.</span>
            </div>
            <div class="field">
              <label for="ai-model-custom">Model ID kustom (opsional)</label>
              <input id="ai-model-custom" maxlength="64" placeholder="Mis. gemini-3.8-flash (kosongkan untuk pakai pilihan di samping)">
              <span class="hint">Isi jika ingin memakai model baru dari Google AI Studio sebelum masuk daftar.</span>
            </div>
            <div class="field field--full">
              <span class="label-like">Pop-up Chat “Tanya Kami” di Situs Publik</span>
              <label class="check" style="margin-top:8px"><input id="ai-chat-on" type="checkbox"> Aktifkan pop-up “Tanya Kami” di situs publik (AI otomatis merangkum &amp; kirim Lead ke CRM D2)</label>
            </div>
            <div class="field field--full">
              <label for="ai-greet-id">Sapaan awal Chatbox (Indonesia)</label>
              <textarea id="ai-greet-id" rows="2" maxlength="400"></textarea>
            </div>
            <div class="field field--full">
              <label for="ai-greet-en">Initial greeting (English)</label>
              <textarea id="ai-greet-en" rows="2" maxlength="400"></textarea>
            </div>
          </div>
          <p class="form-msg" id="ai-cfg-msg" role="status" hidden></p>
          <div class="btn-row">
            <button class="btn btn--primary" id="ai-cfg-save" type="button">Simpan pengaturan AI</button>
            <button class="btn" id="ai-cfg-test" type="button">Tes koneksi Gemini</button>
            <button class="btn btn--danger" id="ai-cfg-clear" type="button" hidden>Hapus API Key</button>
          </div>

          <hr class="ai-mem-sep">
          <h3 id="h-ai-mem" style="margin:0 0 6px">Memori &amp; Aturan Penting AI Studio (Knowledge Base)</h3>
          <p class="pf-help">Unggah dokumen (<code>.txt</code>, <code>.md</code>, <code>.csv</code>, <code>.json</code>, atau <code>.pdf</code> teks, maks. 2 MB) atau tulis aturan langsung di bawah — mis. standar bahasa, kisaran biaya, prosedur survei, FAQ, promo, atau hal yang tidak boleh dijanjikan AI. Semua memori aktif otomatis dibaca oleh <strong>Chatbox Publik</strong> dan/atau <strong>Asisten Editorial</strong> dan aman saat deploy ulang.</p>

          <div class="form" style="margin-top:10px">
            <div class="field">
              <label for="ai-mem-title">Judul aturan / dokumen memori</label>
              <input id="ai-mem-title" maxlength="120" placeholder="Mis. Panduan Harga, SOP Survei &amp; Aturan Jawab Klien">
            </div>
            <div class="field">
              <label for="ai-mem-scope">Berlaku untuk</label>
              <select id="ai-mem-scope">
                <option value="all">Semua (Chatbox Publik + Editorial)</option>
                <option value="chat">Khusus Chatbox Konsultan AI Publik</option>
                <option value="editorial">Khusus Editorial (Portofolio, Jurnal &amp; Tim)</option>
              </select>
            </div>
            <div class="field field--full">
              <label for="ai-mem-content">Isi aturan &amp; informasi penting (teks langsung)</label>
              <textarea id="ai-mem-content" rows="5" maxlength="40000" placeholder="Contoh:&#10;- Jam operasional studio: Senin–Jumat 09.00–17.00 WIB.&#10;- Biaya survei lokasi Jabodetabek Rp 0 (gratis) untuk calon proyek serius.&#10;- Jangan pernah menjanjikan harga borongan fix per m² sebelum RAB disusun.&#10;- Gaya bahasa selalu tenang, arsitektural, tanpa kata hiperbola seperti 'mewah banget' atau 'murah meriah'."></textarea>
            </div>
          </div>
          <p class="form-msg" id="ai-mem-msg" role="status" hidden></p>
          <div class="btn-row">
            <button class="btn btn--primary" id="ai-mem-save" type="button">Simpan aturan teks</button>
            <button class="btn" id="ai-mem-cancel" type="button" hidden>Batal sunting</button>
            <button class="btn" id="ai-mem-upload-btn" type="button">Unggah file memori (.txt / .md / .pdf / .csv / .json)</button>
            <input id="ai-mem-file" type="file" accept=".txt,.md,.csv,.json,.pdf,text/plain,text/markdown,text/csv,application/json,application/pdf" hidden>
          </div>
          <p class="muted small" id="ai-mem-summary" style="margin-top:12px"></p>
          <div class="ai-mem-list" id="ai-mem-list"></div>
        </div>
      </section>
      <section class="panel" data-sec-panel="wa" aria-labelledby="h-waf" id="wa-float-root">
        <h2 id="h-waf">Nomor Chat WhatsApp Pop-up &amp; Situs Publik</h2>
        <div id="wa-float-denied" class="pf-denied" hidden><p>Hanya Head dan CEO yang dapat mengubah nomor WhatsApp situs publik.</p></div>
        <div id="wa-float-app" hidden>
          <p class="pf-help">Ganti nomor tombol <strong>Chat WhatsApp pop-up melayang</strong> di pojok kanan bawah seluruh halaman situs publik (ID &amp; EN). Bila kolom nomor pop-up dikosongkan, tombol melayang memakai nomor WhatsApp utama. Pengaturan lengkap teks &amp; SEO Global juga tersedia di <a href="konten/">Konten Web (CMS)</a>.</p>
          <div class="form">
            <div class="field">
              <label for="waf-main-num">Nomor WhatsApp Utama (format 628…)</label>
              <input id="waf-main-num" type="tel" inputmode="numeric" maxlength="20" placeholder="6281234567890">
              <span class="hint">Dipakai untuk tombol WhatsApp di halaman Kontak &amp; layanan.</span>
            </div>
            <div class="field">
              <label for="waf-float-num">Nomor Khusus Pop-up WhatsApp Melayang (opsional)</label>
              <input id="waf-float-num" type="tel" inputmode="numeric" maxlength="20" placeholder="Kosongkan agar sama dengan nomor utama">
              <span class="hint">Jika berbeda (mis. nomor admin CS khusus chat pop-up).</span>
            </div>
            <div class="field field--full">
              <label for="waf-display">Format tampilan nomor (opsional)</label>
              <input id="waf-display" maxlength="32" placeholder="+62 812-3456-7890">
            </div>
            <div class="field">
              <label for="waf-msg-id">Pesan default Pop-up WA (Indonesia)</label>
              <input id="waf-msg-id" maxlength="200" placeholder="Halo do/ing architecture, saya ingin mendiskusikan proyek.">
            </div>
            <div class="field">
              <label for="waf-msg-en">Default Pop-up WA message (English)</label>
              <input id="waf-msg-en" maxlength="200" placeholder="Hello do/ing architecture, I would like to discuss a project.">
            </div>
          </div>
          <p class="form-msg" id="waf-msg" role="status" hidden></p>
          <div class="btn-row">
            <button class="btn btn--primary" id="waf-save" type="button">Simpan &amp; terapkan ke seluruh situs</button>
            <a class="btn" href="konten/">Buka SEO Global &amp; CMS Konten →</a>
          </div>
        </div>
      </section>
      <section class="panel" data-sec-panel="ringkasan" aria-labelledby="h-sync">
        <h2 id="h-sync">Sinkron ke situs publik</h2>
        <p class="pf-help">Di hosting (<strong>www.doing-architecture.com</strong>), klik tombol sinkron untuk langsung memperbarui situs publik. Anda juga bisa mengunduh berkas data sebagai cadangan.</p>
        <p class="muted small" id="st-exp-info"></p>
        <div class="btn-row">
          <button class="btn btn--primary" id="st-sync-pf" type="button">Sinkron portofolio ke situs</button>
          <button class="btn btn--primary" id="st-sync-jurnal" type="button">Sinkron jurnal ke situs</button>
          <a class="btn" href="tim/">Sinkron Tim Studio →</a>
          <button class="btn" id="st-exp-pf" type="button">Unduh portfolio.js</button>
          <button class="btn" id="st-exp-jurnal" type="button">Unduh jurnal.js</button>
        </div>
      </section>
      </div>'''

tim_body = '''      <div id="tm-root">
      <div id="tm-denied" class="panel pf-denied" hidden>
        <h2>Akses dibatasi</h2>
        <p>Hanya CEO dan Head yang dapat menambah atau menyunting profil Tim Studio.</p>
        <p class="muted small">Peran Anda saat ini: <strong data-role-label>—</strong>.</p>
      </div>
      <div id="tm-app" hidden>
        <div id="tm-list-view">
          <section class="panel" aria-labelledby="h-tm-acc">
            <div class="panel__head">
              <h2 id="h-tm-acc">Akun karyawan (terhubung dari D11 Akses)</h2>
              <a class="btn btn--sm" href="../../akses/">Kelola akun di D11 →</a>
            </div>
            <p class="pf-help">CEO dan Head dapat memilih akun karyawan mana yang ditampilkan di halaman publik <code>/studio/</code>. Foto profil 1:1 tersinkron otomatis dua arah antara <strong>D11 Daftar Pengguna</strong> dan <strong>Tim Studio</strong>.</p>
            <div class="table-wrap"><table class="table">
              <thead><tr><th scope="col">Karyawan</th><th scope="col">Peran portal</th><th scope="col">Tampil di /studio/</th><th scope="col">Aksi</th></tr></thead>
              <tbody id="tm-acc-rows"></tbody>
            </table></div>
          </section>
          <section class="panel" aria-labelledby="h-tm-list">
            <div class="panel__head">
              <h2 id="h-tm-list">Semua profil &amp; slot Tim Studio (rasio 1:1 · 12+ slot)</h2>
              <div class="btn-row">
                <button class="btn btn--primary" id="tm-new" type="button">+ Tambah anggota tim</button>
                <a class="btn" href="../../../studio/" target="_blank" rel="noopener">Lihat halaman Studio</a>
              </div>
            </div>
            <p class="pf-help">Setiap profil tampil dengan foto rasio <strong>1:1</strong> di halaman <code>/studio/</code> dan <code>/en/studio/</code>. Saat diklik, muncul pop-up <strong>Quick Resume</strong>. Tersedia 10 slot tambahan siap diisi, dan Anda bisa menambah slot baru kapan saja.</p>
            <p class="muted small" id="tm-info"></p>
            <div class="pf-cards" id="tm-cards"></div>
          </section>
          <section class="panel" aria-labelledby="h-tm-sync">
            <h2 id="h-tm-sync">Sinkron Tim Studio ke situs publik</h2>
            <p class="pf-help">Setiap kali Anda menyimpan profil di hosting (<strong>www.doing-architecture.com</strong>), halaman Studio langsung diperbarui. Gunakan tombol di bawah untuk sinkron manual atau mengunduh cadangan <code>team.js</code>.</p>
            <p class="muted small" id="tm-sync-info"></p>
            <div class="btn-row">
              <button class="btn btn--primary" id="tm-sync" type="button">Sinkron langsung ke situs</button>
              <button class="btn" id="tm-export" type="button">Unduh team.js</button>
            </div>
          </section>
        </div>

        <div id="tm-editor-view" hidden>
          <section class="panel" aria-labelledby="h-tm-ed">
            <div class="panel__head">
              <h2 id="h-tm-ed">Sunting profil anggota tim</h2>
              <div class="btn-row">
                <button class="btn btn--sm" id="tm-back" type="button">← Daftar tim</button>
                <button class="btn btn--sm btn--primary" id="tm-save" type="button">Simpan &amp; sinkron</button>
                <button class="btn btn--sm btn--danger" id="tm-delete" type="button">Hapus</button>
              </div>
            </div>
            <div class="pf-ai-bar" id="tm-ai-bar" role="toolbar" aria-label="Asisten AI Gemini">
              <span class="pf-ai-bar__lbl">Asisten AI Gemini (Profil Tim)</span>
              <div class="pf-ai-bar__btns">
                <button class="btn btn--sm" id="tm-ai-tr" type="button">Terjemahkan Profil ID → EN</button>
                <button class="btn btn--sm btn--primary" id="tm-ai-polish" type="button">Poles Bio, Grammar &amp; Terjemahkan EN</button>
              </div>
              <div class="pf-ai-out" id="tm-ai-out" hidden></div>
            </div>
            <p class="form-msg" id="tm-msg" role="status" hidden></p>
            <div class="form">
              <div class="field field--full">
                <span class="label-like"><strong>Foto profil (rasio 1:1)</strong></span>
                <div style="display:flex;gap:16px;align-items:center;flex-wrap:wrap">
                  <div id="tm-photo-prev"></div>
                  <div>
                    <div class="btn-row">
                      <button class="btn btn--sm" id="tm-photo-btn" type="button">Unggah / ganti foto</button>
                      <button class="btn btn--sm btn--danger" id="tm-photo-rm" type="button">Hapus foto</button>
                    </div>
                    <p class="hint" id="tm-photo-info" style="margin-top:6px">Rasio 1:1 · otomatis dikompres &amp; tersinkron dua arah dengan Daftar Pengguna (D11).</p>
                  </div>
                </div>
              </div>
              <div class="field"><label for="tm-name">Nama lengkap</label><input id="tm-name" data-tm="name" maxlength="80" required></div>
              <div class="field"><label for="tm-status">Status tayang</label><select id="tm-status" data-tm="status"><option value="tayang">Tayang di /studio/</option><option value="draf">Draf (disembunyikan)</option></select></div>
              <div class="field"><label for="tm-role">Jabatan (Indonesia)</label><input id="tm-role" data-tm="role" maxlength="80" placeholder="Mis. Senior Architect"></div>
              <div class="field"><label for="tm-role-en">Role (English, opsional)</label><input id="tm-role-en" data-tm="roleEn" maxlength="80" placeholder="e.g. Senior Architect"></div>
              <div class="field"><label for="tm-order">Urutan tampil</label><input id="tm-order" data-tm="order" type="number" min="1" max="99" inputmode="numeric"></div>
              <div class="field"><label for="tm-edu">Pendidikan</label><input id="tm-edu" data-tm="education" maxlength="120" placeholder="Mis. S1 Arsitektur ITB"></div>
              <div class="field"><label for="tm-exp">Pengalaman</label><input id="tm-exp" data-tm="experience" maxlength="120" placeholder="Mis. 8 tahun · Rumah tinggal &amp; komersial"></div>
              <div class="field"><label for="tm-spec">Keahlian utama</label><input id="tm-spec" data-tm="specialties" maxlength="160" placeholder="Mis. Arsitektur Tropis, DED, BIM"></div>
              <div class="field field--full"><label for="tm-bio">Ringkasan singkat di kartu (Indonesia)</label><textarea id="tm-bio" data-tm="bio" rows="2" maxlength="220" placeholder="1–2 kalimat singkat yang tampil di bawah foto"></textarea></div>
              <div class="field field--full"><label for="tm-bio-en">Short bio on card (English, opsional)</label><textarea id="tm-bio-en" data-tm="bioEn" rows="2" maxlength="220"></textarea></div>
              <div class="field field--full"><label for="tm-resume">Quick Resume di pop-up (Indonesia)</label><textarea id="tm-resume" data-tm="resume" rows="5" maxlength="1500" placeholder="Muncul saat foto/kartu anggota tim diklik: latar belakang, peran di studio, proyek penting, pendekatan kerja…"></textarea></div>
              <div class="field field--full"><label for="tm-resume-en">Quick Resume in popup (English, opsional)</label><textarea id="tm-resume-en" data-tm="resumeEn" rows="4" maxlength="1500"></textarea></div>
            </div>
          </section>
        </div>
      </div>
      </div>'''

konten_body = '''      <div id="sc-root">
      <div id="sc-denied" class="panel pf-denied" hidden>
        <h2>Akses dibatasi</h2>
        <p>Hanya CEO dan Head yang dapat menyunting konten teks &amp; foto situs publik.</p>
        <p class="muted small">Peran Anda saat ini: <strong data-role-label>—</strong>.</p>
      </div>
      <div id="sc-app" hidden>
        <section class="panel sc-topbar">
          <div class="sc-topbar__info">
            <h2 id="h-sc-main">Editor Konten Semua Halaman Publik (CMS)</h2>
            <p class="pf-help" style="margin:4px 0 0">Semua <strong>18 kelompok halaman publik</strong> (ID &amp; EN) terhubung di sini. Kosongkan kolom mana pun untuk memakai teks/foto bawaan. Perubahan langsung tayang di situs dan aman saat deploy ulang.</p>
            <p class="muted small" id="sc-meta" role="status" style="margin:6px 0 0">Memuat data konten…</p>
          </div>
          <div class="sc-topbar__actions">
            <div class="pf-lang" role="group" aria-label="Bahasa konten">
              <button type="button" data-sc-lang="id" aria-pressed="true">Indonesia (ID)</button>
              <button type="button" data-sc-lang="en" aria-pressed="false">English (EN)</button>
            </div>
            <button class="btn btn--primary" id="sc-save" type="button">Simpan &amp; Terbitkan</button>
            <button class="btn" id="sc-download" type="button">Unduh site-content.js</button>
          </div>
        </section>
        <p class="form-msg" id="sc-msg" role="status" aria-live="polite" hidden></p>

        <div class="sc-layout">
          <aside class="panel sc-nav" aria-label="Daftar halaman publik">
            <div class="sc-nav__head">
              <label class="visually-hidden" for="sc-search">Cari halaman</label>
              <input id="sc-search" type="search" placeholder="Cari halaman publik…" autocomplete="off">
            </div>
            <div class="sc-nav__list" id="sc-nav-list"></div>
          </aside>

          <section class="panel sc-editor" aria-live="polite">
            <div class="sc-editor__head">
              <div>
                <p class="sc-editor__group" id="sc-page-group">—</p>
                <h2 id="sc-page-title">Memuat…</h2>
                <p class="muted small" id="sc-page-desc"></p>
              </div>
              <div class="btn-row" id="sc-page-links"></div>
            </div>
            <div id="sc-fields" class="sc-fields"></div>
            <div class="sc-editor__foot">
              <div class="btn-row">
                <button class="btn btn--primary" id="sc-save-bottom" type="button">Simpan &amp; Terbitkan</button>
                <button class="btn" id="sc-reset-page" type="button">Reset halaman ini ke bawaan</button>
              </div>
              <button class="btn btn--danger btn--sm" id="sc-reset-all" type="button">Reset seluruh situs ke bawaan</button>
            </div>
          </section>
        </div>
      </div>
      </div>'''

bp.shell("D10", "jurnal", "Jurnal &amp; situs", "Ringkasan konten, AI Gemini, Nomor WA Pop-up, CMS halaman publik, Jurnal, Portofolio, Tim Studio, dan sinkron ke hosting.", site_body,
         scripts=["../assets/data/portfolio.js", "../assets/data/jurnal.js", "../assets/data/team.js", "assets/portofolio.js", "assets/site-files.js", "assets/ai-admin.js"], styles=CSS, subnav=SUB)
bp.shell("D10", "jurnal/konten", "Jurnal &amp; situs", "Kelola teks, foto, FAQ, dan info kontak untuk seluruh halaman situs publik (ID &amp; EN).", konten_body,
         scripts=["../assets/data/site-content.js", "assets/site-content-cms.js"], styles=CSS + ["assets/css/site-content-cms.css"], subnav=SUB, doc_title="Konten Web (CMS)")
bp.shell("D10", "jurnal/artikel", "Jurnal &amp; situs", "Tulis dan terbitkan artikel jurnal untuk situs publik.", editor_body("jurnal"),
         scripts=["../assets/data/jurnal.js", "assets/portofolio.js"], styles=CSS, subnav=SUB, doc_title="Jurnal (artikel)")
bp.shell("D10", "jurnal/portofolio", "Jurnal &amp; situs", "Tulis dan terbitkan cerita proyek untuk Beranda dan halaman Proyek di situs publik.", editor_body("portofolio"),
         scripts=["../assets/data/portfolio.js", "assets/portofolio.js"], styles=CSS, subnav=SUB, doc_title="Portofolio proyek")
bp.shell("D10", "jurnal/tim", "Jurnal &amp; situs", "Kelola profil Tim Studio (rasio 1:1, 12+ slot) dan Quick Resume pop-up.", tim_body,
         scripts=["../assets/data/team.js", "assets/tim.js"], styles=CSS, subnav=SUB, doc_title="Tim Studio")

# ---------------------------------------------------------------- Halaman publik (ID & EN)
SHELL_URLS = (
    "https://www.doing-architecture.com/proyek/kabar/",
    "https://www.doing-architecture.com/en/projects/stories/",
    "https://www.doing-architecture.com/jurnal/baca/",
    "https://www.doing-architecture.com/en/journal/read/",
)

def tail_of(src):
    """Dari <footer ... sampai </body>, tanpa tag <script> atau sisipan D10."""
    i = src.index("<footer"); j = src.index("</body>")
    tail = src[i:j]
    tail = re.sub(r'[ \t]*<!-- \[D10-(?:JURNAL|PORTOFOLIO)\] mulai -->.*?<!-- \[D10-(?:JURNAL|PORTOFOLIO)\] selesai -->\n?', '', tail, flags=re.S)
    tail = re.sub(r'[ \t]*<script\b[^>]*>.*?</script>\s*', '', tail, flags=re.I | re.S)
    return tail.rstrip() + "\n"

def head_block(src):
    i = src.index('<a class="skip-link"'); j = src.index("<main")
    return src[i:j]

def public_page(lang):
    if lang == "id":
        base_file, up = "proyek/index.html", "../../"
        canon = "https://www.doing-architecture.com/proyek/kabar/"
        out = "proyek/kabar/index.html"
        T = dict(title="Cerita proyek — do/ing architecture", desc="Cerita di balik proyek rumah, komersial, interior, dan renovasi do/ing architecture: proses, keputusan desain, dan hasil akhirnya.",
                 eyebrow="Portofolio", h1="Cerita proyek", lead="Catatan di balik proyek kami: bagaimana ruang dibaca, diputuskan, dan dibangun.",
                 empty="Belum ada cerita proyek yang tayang.", allp="← Semua proyek", crumb2="Proyek", loc="id_ID", loc2="en_US",
                 ogalt="do/ing architecture — Design &amp; Build Jakarta", noscript="Aktifkan JavaScript untuk membaca cerita proyek.", home="Beranda", bc="Cerita proyek")
        pat = r'(href|src)="\.\./'
        rep = r'\1="../../'
    else:
        base_file, up = "en/projects/index.html", "../../../"
        canon = "https://www.doing-architecture.com/en/projects/stories/"
        out = "en/projects/stories/index.html"
        T = dict(title="Project stories — do/ing architecture", desc="The stories behind do/ing architecture's houses, commercial spaces, interiors and renovations: process, design decisions and the finished result.",
                 eyebrow="Portfolio", h1="Project stories", lead="Notes from behind our projects: how a space is read, decided and built.",
                 empty="No project stories have been published yet.", allp="← All projects", crumb2="Projects", loc="en_US", loc2="id_ID",
                 ogalt="do/ing architecture — Design &amp; Build Jakarta", noscript="Please enable JavaScript to read the project stories.", home="Home", bc="Project stories")
        pat = r'(href|src)="\.\./\.\./'
        rep = r'\1="../../../'
    src = read(base_file)
    hdr = re.sub(pat, rep, head_block(src))
    ftr = re.sub(pat, rep, tail_of(src))
    # pengalih bahasa menunjuk halaman cerita (pasangannya)
    sw_id = f'{up}proyek/kabar/'; sw_en = f'{up}en/projects/stories/'
    sw_label = "Pilih bahasa" if lang == "id" else "Choose language"
    cur = ' aria-current="true"'
    switch = ('<div class="lang-switch" role="group" aria-label="%s"><a href="%s" hreflang="id" lang="id"%s>ID</a>'
              '<a href="%s" hreflang="en" lang="en"%s>EN</a></div>') % (sw_label, sw_id, cur if lang == "id" else "", sw_en, cur if lang == "en" else "")
    hdr = re.sub(r'<div class="lang-switch".*?</div>', lambda m: switch, hdr, count=1, flags=re.S)
    html_lang = lang
    ld = f'''{{
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  "itemListElement": [
    {{"@type": "ListItem", "position": 1, "name": "{T['home']}", "item": "https://www.doing-architecture.com/{'' if lang=='id' else 'en/'}"}},
    {{"@type": "ListItem", "position": 2, "name": "{T['crumb2']}", "item": "https://www.doing-architecture.com/{'proyek/' if lang=='id' else 'en/projects/'}"}},
    {{"@type": "ListItem", "position": 3, "name": "{T['bc']}", "item": "{canon}"}}
  ]
}}'''
    idh, enh = ("https://www.doing-architecture.com/proyek/kabar/", "https://www.doing-architecture.com/en/projects/stories/")
    og_img = "https://www.doing-architecture.com/assets/img/og-default.png"
    page = f'''<!DOCTYPE html>
<html lang="{html_lang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content">
  <title>{T['title']}</title>
  <meta name="description" content="{T['desc']}">
  <meta name="robots" content="noindex, follow">
  <meta name="author" content="do/ing architecture">
  <meta name="geo.region" content="ID-JK">
  <meta name="geo.placename" content="Jakarta Selatan">
  <link rel="canonical" href="{canon}">
  <link rel="alternate" hreflang="id" href="{idh}">
  <link rel="alternate" hreflang="en" href="{enh}">
  <link rel="alternate" hreflang="x-default" href="{idh}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="do/ing architecture">
  <meta property="og:locale" content="{T['loc']}">
  <meta property="og:locale:alternate" content="{T['loc2']}">
  <meta property="og:title" content="{T['title']}">
  <meta property="og:description" content="{T['desc']}">
  <meta property="og:url" content="{canon}">
  <meta property="og:image" content="{og_img}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="{T['ogalt']}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="{T['title']}">
  <meta name="twitter:description" content="{T['desc']}">
  <meta name="twitter:image" content="{og_img}">
  <link rel="icon" href="{up}favicon.svg" type="image/svg+xml">
  <link rel="apple-touch-icon" href="{up}assets/img/apple-touch-icon.png">
  <link rel="manifest" href="{up}site.webmanifest">
  <meta name="theme-color" content="#ffffff">
  <meta name="format-detection" content="telephone=no">
  <link rel="stylesheet" href="{up}assets/css/site.css?v={bp.V}">
  <script type="application/ld+json">
{ld}
  </script>
</head>
<body>
  {hdr}<main id="isi" data-portfolio data-root="{up}">
    <section class="page-hero page-hero--arch" data-pf-listhead>
      <div class="container">
        <div class="page-hero__meta" aria-hidden="true"><span>SHEET 02B · {T['eyebrow'].upper()}</span><span>do/ing architecture</span></div>
        <p class="eyebrow" data-reveal data-cms="stories.eyebrow">{T['eyebrow']}</p>
        <h1 class="reveal-line"><span data-cms="stories.h1">{T['h1']}</span></h1>
        <hr class="arch-rule" data-draw-line aria-hidden="true">
        <p class="lead" data-reveal style="--d:1" data-cms="stories.lead">{T['lead']}</p>
      </div>
    </section>
    <section class="section--tight" style="padding-bottom:var(--s12)" aria-label="{T['h1']}" data-pf-listbody>
      <div class="container">
        <div class="cards" data-pf-cards></div>
        <p data-pf-empty data-cms="stories.empty">{T['empty']}</p>
        <noscript><p>{T['noscript']}</p></noscript>
        <p style="margin-top:var(--s5)"><a class="link-arrow" href="{up}{'proyek/' if lang=='id' else 'en/projects/'}">{T['allp']}</a></p>
      </div>
    </section>
    <div data-pf-article hidden></div>
  </main>

  {ftr}  <script src="{up}assets/data/site-content.js" defer></script>
  <script src="{up}assets/js/site-content.js?v={bp.V}" defer></script>
  <script src="{up}assets/js/site.js?v={bp.V}" defer></script>
  <script src="{up}assets/js/share.js?v={bp.V}" defer></script>
  <script src="{up}assets/js/chat.js?v={bp.V}" defer></script>
  <script src="{up}assets/data/portfolio.js" defer></script>
  <script src="{up}assets/js/portfolio.js?v={bp.V}" defer></script>
</body>
</html>
'''
    write(out, page)

# ---------------------------------------------------------------- Sisipan di halaman daftar proyek + bersihkan shell dari sitemap
MARK = re.compile(r"[ \t]*<!-- \[D10-PORTOFOLIO\] mulai -->.*?<!-- \[D10-PORTOFOLIO\] selesai -->\n?", re.S)

def inject(path, lang):
    s = read(path)
    cleaned = MARK.sub("", s)
    if cleaned != s:
        write(path, cleaned)

def clean_sitemap_shells():
    sp = os.path.join(SITE, "sitemap.xml")
    if not os.path.exists(sp):
        return
    s = read("sitemap.xml")
    orig = s
    for loc in SHELL_URLS:
        s = re.sub(r'[ \t]*<url>\s*<loc>' + re.escape(loc) + r'</loc>.*?</url>\n?', '', s, flags=re.S)
    if s != orig:
        write("sitemap.xml", s)

public_page("id"); public_page("en")
inject("proyek/index.html", "id"); inject("en/projects/index.html", "en")
clean_sitemap_shells()
print("d10 ok")

# ---------------------------------------------------------------- Jurnal dinamis: halaman baca + sisipan daftar
JMARK = re.compile(r"[ \t]*<!-- \[D10-JURNAL\] mulai -->.*?<!-- \[D10-JURNAL\] selesai -->\n?", re.S)

def jurnal_read(lang):
    if lang == "id":
        src, up, out = read("jurnal/index.html"), "../../", "jurnal/baca/index.html"
        canon, idh, enh = "https://www.doing-architecture.com/jurnal/baca/", "https://www.doing-architecture.com/jurnal/baca/", "https://www.doing-architecture.com/en/journal/read/"
        T = dict(title="Artikel — do/ing architecture", desc="Artikel jurnal do/ing architecture: panduan membangun, catatan lapangan, dan riset desain.", noscript="Aktifkan JavaScript untuk membaca artikel.", loc="id_ID", loc2="en_US", sw="Pilih bahasa", home="Beranda", crumb2="Jurnal", bc="Baca artikel")
        pat, rep = r'(href|src)="\.\./', r'\1="../../'
    else:
        src, up, out = read("en/journal/index.html"), "../../../", "en/journal/read/index.html"
        canon, idh, enh = "https://www.doing-architecture.com/en/journal/read/", "https://www.doing-architecture.com/jurnal/baca/", "https://www.doing-architecture.com/en/journal/read/"
        T = dict(title="Article — do/ing architecture", desc="Articles from do/ing architecture: building guides, site notes and design research.", noscript="Please enable JavaScript to read the article.", loc="en_US", loc2="id_ID", sw="Choose language", home="Home", crumb2="Journal", bc="Read article")
        pat, rep = r'(href|src)="\.\./\.\./', r'\1="../../../'
    hdr = re.sub(pat, rep, head_block(src)); ftr = re.sub(pat, rep, tail_of(src))
    cur = ' aria-current="true"'
    switch = ('<div class="lang-switch" role="group" aria-label="%s"><a href="%sjurnal/baca/" hreflang="id" lang="id"%s>ID</a>'
              '<a href="%sen/journal/read/" hreflang="en" lang="en"%s>EN</a></div>') % (T["sw"], up, cur if lang == "id" else "", up, cur if lang == "en" else "")
    hdr = re.sub(r'<div class="lang-switch".*?</div>', lambda m: switch, hdr, count=1, flags=re.S)
    og_img = "https://www.doing-architecture.com/assets/img/og-default.png"
    ld = f'''{{
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  "itemListElement": [
    {{"@type": "ListItem", "position": 1, "name": "{T['home']}", "item": "https://www.doing-architecture.com/{'' if lang=='id' else 'en/'}"}},
    {{"@type": "ListItem", "position": 2, "name": "{T['crumb2']}", "item": "https://www.doing-architecture.com/{'jurnal/' if lang=='id' else 'en/journal/'}"}},
    {{"@type": "ListItem", "position": 3, "name": "{T['bc']}", "item": "{canon}"}}
  ]
}}'''
    page = f"""<!DOCTYPE html>
<html lang="{lang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content">
  <title>{T['title']}</title>
  <meta name="description" content="{T['desc']}">
  <meta name="robots" content="noindex, follow">
  <meta name="author" content="do/ing architecture">
  <meta name="geo.region" content="ID-JK">
  <meta name="geo.placename" content="Jakarta Selatan">
  <link rel="canonical" href="{canon}">
  <link rel="alternate" hreflang="id" href="{idh}">
  <link rel="alternate" hreflang="en" href="{enh}">
  <link rel="alternate" hreflang="x-default" href="{idh}">
  <meta property="og:type" content="article">
  <meta property="og:site_name" content="do/ing architecture">
  <meta property="og:locale" content="{T['loc']}">
  <meta property="og:locale:alternate" content="{T['loc2']}">
  <meta property="og:title" content="{T['title']}">
  <meta property="og:description" content="{T['desc']}">
  <meta property="og:url" content="{canon}">
  <meta property="og:image" content="{og_img}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="do/ing architecture — Design &amp; Build Jakarta">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="{T['title']}">
  <meta name="twitter:description" content="{T['desc']}">
  <meta name="twitter:image" content="{og_img}">
  <link rel="icon" href="{up}favicon.svg" type="image/svg+xml">
  <link rel="apple-touch-icon" href="{up}assets/img/apple-touch-icon.png">
  <link rel="manifest" href="{up}site.webmanifest">
  <meta name="theme-color" content="#ffffff">
  <meta name="format-detection" content="telephone=no">
  <link rel="stylesheet" href="{up}assets/css/site.css?v={bp.V}">
  <script type="application/ld+json">
{ld}
  </script>
</head>
<body>
  {hdr}<main id="isi" data-jd-read data-root="{up}">
    <div data-jd-article><div class="container"><p>{T['noscript']}</p></div></div>
  </main>

  {ftr}  <script src="{up}assets/data/site-content.js" defer></script>
  <script src="{up}assets/js/site-content.js?v={bp.V}" defer></script>
  <script src="{up}assets/js/site.js?v={bp.V}" defer></script>
  <script src="{up}assets/js/share.js?v={bp.V}" defer></script>
  <script src="{up}assets/js/chat.js?v={bp.V}" defer></script>
  <script src="{up}assets/data/jurnal.js" defer></script>
  <script src="{up}assets/js/jurnal-dinamis.js?v={bp.V}" defer></script>
</body>
</html>
"""
    write(out, page)

def jurnal_inject(path, lang):
    s = JMARK.sub("", read(path))
    root = "../" if lang == "id" else "../../"
    href, h2 = ("baca/", "Artikel terbaru dari tim") if lang == "id" else ("read/", "Latest articles from the team")
    block = f"""  <!-- [D10-JURNAL] mulai -->
    <section class="section--tight" aria-labelledby="jd-latest-h" data-jd-latest data-root="{root}" data-jd-href="{href}" data-limit="12" hidden>
      <div class="container">
        <h2 id="jd-latest-h" style="margin-bottom:var(--s3)">{h2}</h2>
        <div class="cards cards--2" data-jd-cards></div>
      </div>
    </section>
  <!-- [D10-JURNAL] selesai -->
"""
    scripts = f"""  <!-- [D10-JURNAL] mulai -->
  <script src="{root}assets/data/jurnal.js" defer></script>
  <script src="{root}assets/js/jurnal-dinamis.js?v={bp.V}" defer></script>
  <!-- [D10-JURNAL] selesai -->
"""
    # penanda judul/pengantar agar pengaturan portal bisa menggantinya (idempoten)
    s = re.sub(r'(<section class="page-hero[^"]*">.*?<h1)(?![^>]*data-jd-h1)', r'\1 data-jd-h1', s, count=1, flags=re.S)
    s = re.sub(r'(<section class="page-hero[^"]*">.*?<p class="lead")(?![^>]*data-jd-lead)', r'\1 data-jd-lead', s, count=1, flags=re.S)
    i = s.index('<section class="section--tight"', s.index('page-hero'))
    s = s[:i] + block[2:] + "    " + s[i:]
    s = s.replace("</body>", scripts + "</body>", 1)
    write(path, s)

# berkas data awal (jangan timpa bila sudah diekspor dari portal)
if not os.path.exists(os.path.join(SITE, "assets/data/jurnal.js")):
    write("assets/data/jurnal.js", "/* do/ing architecture — data artikel jurnal dinamis.\n   Diekspor dari portal (D10 › Jurnal). Unggah ke assets/data/ di hosting. Hanya status \"tayang\" yang dibaca situs. */\nwindow.DA_JURNAL = [];\nwindow.DA_JURNAL_SETTINGS = {};\n")
jurnal_read("id"); jurnal_read("en")
jurnal_inject("jurnal/index.html", "id"); jurnal_inject("en/journal/index.html", "en")
clean_sitemap_shells()
print("d10 jurnal ok")
