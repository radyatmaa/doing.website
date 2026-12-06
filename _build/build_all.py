#!/usr/bin/env python3
"""Bangun ulang seluruh situs: python3 _build/build_all.py  (dari folder repo) atau python3 build_all.py .. (dari _build/)."""
import os, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else os.path.dirname(HERE)
ORDER = ["build_public.py", "build_portal.py", "build_core.py", "build_ops.py",
         "build_d3_biaya.py", "build_d3_umum.py", "build_d4_progres.py", "build_d4_mutu.py", "build_plus.py", "build_perusahaan.py", "build_lapkeu.py", "build_dash.py", "build_klien.py", "build_ahsp_master.py",
         "build_d10.py"]   # build_d10 terakhir: menyisipkan blok cerita ke halaman publik /proyek/
for f in ORDER:
    p = os.path.join(HERE, f)
    if not os.path.exists(p):
        print("lewati (belum ada):", f); continue
    r = subprocess.run([sys.executable, p, SITE], cwd=HERE, capture_output=True, text=True)
    if r.returncode:
        print(f"GAGAL {f} (exit {r.returncode})", file=sys.stderr)
        if r.stdout and r.stdout.strip():
            print("--- stdout ---\n" + r.stdout.rstrip(), file=sys.stderr)
        if r.stderr and r.stderr.strip():
            print("--- stderr ---\n" + r.stderr.rstrip(), file=sys.stderr)
        sys.exit(r.returncode)
    print("OK   ", f)
