#!/usr/bin/env python3
"""Registri Klien (perusahaan/klien). Data sensitif; hanya Team Leader ke atas (portal.js + api/clients.php).
Jalankan dari _build/:  python3 build_klien.py .."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_portal as bp

bp.OUT = os.path.join(sys.argv[1] if len(sys.argv) > 1 else "..", "portal")

body = '''      <div id="klien-app" class="klien" aria-live="polite"><p class="muted">Memuat data klien…</p></div>'''
bp.shell("D0", "perusahaan/klien", "Klien",
         "Registri klien perusahaan yang tertaut ke proyek: kontak, KTP/NIK, dan alamat. Data sensitif — hanya Team Leader, Head, dan CEO yang dapat membuka halaman ini; NIK disamarkan dan setiap pembukaan NIK dicatat di jejak audit.",
         body, scripts=["assets/klien-reg.js"], styles=["assets/css/klien-reg.css"], min_tier="Team Leader")
print("ok build_klien")
