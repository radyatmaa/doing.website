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
         "Pustaka analisa harga satuan acuan perusahaan: AHSP PUPR Cipta Karya dan AHSP Jakarta untuk RAB, AHSP RAP do/ing untuk RAP. Koefisien tetap per analisa, harga mengikuti kota proyek. Proyek memanggil analisa dari sini lalu menyuntingnya sendiri; master tidak otomatis masuk proyek.",
         body, scripts=["assets/xlsx.js", "assets/detail-guide.js", "assets/d3-biaya.js", "assets/master-import.js", "assets/ahsp-master.js"], styles=["assets/css/d3-biaya.css", "assets/css/ahsp-master.css", "assets/css/master-import.css", "assets/css/detail-guide.css"],
         subnav=bp.SUBNAV["D1"], doc_title="AHSP master", libs=["ahsp:PUPR", "ahsp:DKI", "ahsp:DOING"])

body = f'''      <div class="am" data-master="dhsp">
        <p class="muted">Memuat daftar pekerjaan…</p>
      </div>
{NOJS}'''
bp.shell("D1", "data/dhsp", "DHSP master",
         "Daftar item pekerjaan yang diturunkan dari AHSP master. Hanya baca; harga satuan proyek dihitung dari AHSP dan harga di proyek itu sendiri.",
         body, scripts=["assets/xlsx.js", "assets/master-import.js", "assets/master-data.js"], styles=["assets/css/d3-biaya.css", "assets/css/ahsp-master.css", "assets/css/master-import.css"],
         subnav=bp.SUBNAV["D1"], doc_title="DHSP master", libs=["ahsp:PUPR", "ahsp:DKI", "ahsp:DOING"])

body = f'''      <div class="am" data-master="harga">
        <p class="muted">Memuat harga dasar…</p>
      </div>
{NOJS}'''
bp.shell("D1", "data/harga", "Harga dasar per kota",
         "Harga dasar bahan, upah (jasa), dan sewa alat per kota: Jabodetabek (bawaan), Semarang, Surabaya, Sukabumi, dan kota lain yang ditambahkan. Head dan CEO menyunting langsung; peran lain mengusulkan material atau harga baru untuk disetujui. Proyek memanggil harga kota dari halaman Bahan, Jasa & Sewa.",
         body, scripts=["assets/xlsx.js", "assets/master-import.js", "assets/master-data.js", "assets/master-usulan.js"], styles=["assets/css/d3-biaya.css", "assets/css/ahsp-master.css", "assets/css/master-import.css"],
         subnav=bp.SUBNAV["D1"], doc_title="Harga dasar per kota")

body = f'''      <div class="dc st-wrap" data-spek="master">
        <div data-spek-root><p class="muted">Memuat master spesifikasi material…</p></div>
      </div>
{NOJS}'''
bp.shell("D1", "data/spesifikasi", "Master Spesifikasi Material (Kelas A–D)",
         "Katalog acuan spesifikasi teknis (RKS), standar SNI, parameter uji mutu, dan klasifikasi merek material Kelas A (Premium) s/d Kelas D (Minimum/Red Flag). Head &amp; CEO dapat menambah, menyunting, dan mengekspor referensi untuk seluruh proyek.",
         body, scripts=["assets/xlsx.js", "assets/master-import.js", "assets/spek-seed.js", "assets/spektek.js"],
         styles=["assets/css/d3-biaya.css", "assets/css/spektek.css"],
         subnav=bp.SUBNAV["D1"], doc_title="Master Spesifikasi Material")
print("D1 AHSP master, DHSP master, Harga dasar, Spesifikasi material selesai")
