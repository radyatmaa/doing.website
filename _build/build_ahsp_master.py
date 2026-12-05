#!/usr/bin/env python3
"""D1 Master data — Template AHSP: lima slot template AHSP (RAB / RAP). Isi dirender oleh portal/assets/ahsp-master.js.
Import data AHSP menyusul pada pengembangan berikutnya."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_portal as bp

bp.OUT = os.path.join(sys.argv[1] if len(sys.argv) > 1 else "..", "portal")

body = '''      <div class="am" data-ahsp-master>
        <p class="muted">Memuat template AHSP…</p>
      </div>
      <noscript><p class="mock-note">Halaman ini memerlukan JavaScript.</p></noscript>'''

bp.shell("D1", "data/ahsp", "Template AHSP",
         "Lima slot template analisa harga satuan: tiga untuk menyusun RAB (harga penawaran) dan dua untuk biaya pelaksanaan (RAP). Data AHSP akan diimpor pada pengembangan berikutnya.",
         body, scripts=["assets/ahsp-master.js"], styles=["assets/css/ahsp-master.css"],
         subnav=bp.SUBNAV["D1"], doc_title="Template AHSP")
print("D1 Template AHSP selesai")
