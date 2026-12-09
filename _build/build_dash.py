#!/usr/bin/env python3
"""Dashboard proyek (D0, proyek/dashboard/): ringkasan proyek aktif. Isi dirender oleh portal/assets/proyek-dash.js.
Jalankan dari _build/:  python3 build_dash.py .."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_portal as bp

bp.OUT = os.path.join(sys.argv[1] if len(sys.argv) > 1 else "..", "portal")

body = '''      <div id="pd-app" class="pd">
        <section class="panel pd-focus" id="pd-focus" aria-live="polite" hidden></section>
        <section class="panel pd-journey" id="pd-journey" aria-label="Peta tahapan proyek" hidden></section>
        <div id="pd-card"><p class="muted">Memuat proyek aktif…</p></div>
        <div class="grid grid-4" id="pd-kpi" aria-live="polite"></div>
        <section class="panel" aria-labelledby="h-pd-links">
          <h2 id="h-pd-links">Bagian proyek</h2>
          <div class="grid grid-4" id="pd-links"></div>
        </section>
        <section class="panel" aria-labelledby="h-pd-quick">
          <h2 id="h-pd-quick">Pintasan buat dokumen</h2>
          <p class="muted small">Membuka formulir baru di proyek aktif.</p>
          <div class="btn-row" id="pd-quick"></div>
        </section>
        <div class="grid grid-2">
          <section class="panel" aria-labelledby="h-pd-appr">
            <h2 id="h-pd-appr">Perlu tindakan saya <span class="badge badge--warn" id="pd-approval-count">0 item</span></h2>
            <ul class="list" id="pd-approval-list"></ul>
          </section>
          <section class="panel" aria-labelledby="h-pd-recent">
            <h2 id="h-pd-recent">Dokumen terbaru</h2>
            <div id="pd-recent"></div>
          </section>
        </div>
        <div id="pd-kalender"></div>
        <section class="panel" aria-labelledby="h-pd-photo">
          <h2 id="h-pd-photo">Foto lapangan terbaru</h2>
          <div class="pd-photos" id="pd-photos"><p class="muted">Memuat foto…</p></div>
        </section>
      </div>'''

bp.shell("D0", "proyek/dashboard", "Dashboard proyek",
         "Kondisi proyek aktif: progres, tagihan, biaya, risiko lapangan, dan dokumen yang perlu tindakan Anda.", body,
         scripts=bp.PLUS_SC + ["assets/proyek-dash.js", "assets/kalender.js"], styles=["assets/css/core.css", "assets/css/proyek-dash.css", "assets/css/kalender.css"],
         libs=["material:riil"])
