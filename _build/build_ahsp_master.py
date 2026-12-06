#!/usr/bin/env python3
"""D1 Master data: AHSP master (kartu + penyunting master), DHSP master (daftar pekerjaan, hanya baca) dan Harga dasar per kota.
Master hanya dipakai bila proyek memanggilnya. Isi dirender oleh ahsp-master.js (+ d3-biaya.js mode master) dan master-data.js."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_portal as bp

bp.OUT = os.path.join(sys.argv[1] if len(sys.argv) > 1 else "..", "portal")

NOJS = '      <noscript><p class="mock-note">Halaman ini memerlukan JavaScript.</p></noscript>'

body = f'''      <div class="am" data-ahsp-master>
        <p class="muted">Memuat AHSP master…</p>
      </div>
      <div class="dc" data-d3="ahsp-master" hidden>
        <div data-dc="editor"></div>
      </div>
{NOJS}'''
bp.shell("D1", "data/ahsp", "AHSP master",
         "Pustaka analisa harga satuan acuan perusahaan: tiga set untuk RAB dan dua untuk RAP. Proyek memanggil analisa dari sini lalu menyuntingnya sendiri; master tidak otomatis masuk proyek.",
         body, scripts=["assets/xlsx.js", "assets/d3-biaya.js", "assets/master-import.js", "assets/ahsp-master.js"], styles=["assets/css/d3-biaya.css", "assets/css/ahsp-master.css", "assets/css/master-import.css"],
         subnav=bp.SUBNAV["D1"], doc_title="AHSP master")

body = f'''      <div class="am" data-master="dhsp">
        <p class="muted">Memuat daftar pekerjaan…</p>
      </div>
{NOJS}'''
bp.shell("D1", "data/dhsp", "DHSP master",
         "Daftar item pekerjaan yang diturunkan dari AHSP master. Hanya baca; harga satuan proyek dihitung dari AHSP dan harga di proyek itu sendiri.",
         body, scripts=["assets/xlsx.js", "assets/master-import.js", "assets/master-data.js"], styles=["assets/css/d3-biaya.css", "assets/css/ahsp-master.css", "assets/css/master-import.css"],
         subnav=bp.SUBNAV["D1"], doc_title="DHSP master")

body = f'''      <div class="am" data-master="harga">
        <p class="muted">Memuat harga dasar…</p>
      </div>
{NOJS}'''
bp.shell("D1", "data/harga", "Harga dasar per kota",
         "Harga dasar bahan, upah (jasa), dan sewa alat per kota di Indonesia. Kota bawaan sudah terisi; kota lain ditambah dan diisi lewat impor Excel/CSV atau penyuntingan. Proyek memanggil harga kota dari halaman Bahan, Jasa & Sewa.",
         body, scripts=["assets/xlsx.js", "assets/master-import.js", "assets/master-data.js"], styles=["assets/css/d3-biaya.css", "assets/css/ahsp-master.css", "assets/css/master-import.css"],
         subnav=bp.SUBNAV["D1"], doc_title="Harga dasar per kota")
print("D1 AHSP master, DHSP master, Harga dasar selesai")
