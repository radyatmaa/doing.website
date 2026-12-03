#!/usr/bin/env python3
"""Bangun ulang seluruh situs: python3 _build/build_all.py  (dari folder repo) atau python3 build_all.py .. (dari _build/)."""
import os, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(HERE)
ORDER = ["build_public.py", "build_portal.py", "build_core.py", "build_ops.py",
         "build_d3_biaya.py", "build_d3_umum.py", "build_d4_progres.py", "build_d4_mutu.py",
         "build_d10.py"]   # build_d10 terakhir: menyisipkan blok cerita ke halaman publik /proyek/
for f in ORDER:
    p = os.path.join(HERE, f)
    if not os.path.exists(p):
        print("lewati (belum ada):", f); continue
    r = subprocess.run([sys.executable, p, os.path.abspath(SITE)], cwd=HERE, capture_output=True, text=True)
    print(("OK   " if r.returncode == 0 else "GAGAL"), f, (r.stderr.strip().splitlines() or [""])[-1] if r.returncode else "")
    if r.returncode: sys.exit(r.returncode)
