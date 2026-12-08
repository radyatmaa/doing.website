#!/usr/bin/env python3
"""Company profile bawaan situs (dipakai selama belum ada PDF yang diunggah dari portal).

Menghasilkan assets/company-profile/:
  company-profile.pdf   PDF untuk tombol unduh (gambar besar dikompres ulang agar < 20 MB)
  p-001.jpg …           gambar halaman flipbook, lebar 1000 px
  profile.json          manifes: {"companyProfile": {url, name, size, updated, pages:{dir,count,w,h,v}}}

Kebutuhan (hanya di komputer pengembang, bukan di Hostinger): pdftoppm (poppler) dan `pip install pikepdf pillow`.
Pemakaian:  python3 -I _build/tools/company_profile_default.py <file.pdf> [folder-situs]
Cara biasa untuk pemilik tetap lewat portal: Jurnal & Situs › Company profile (PDF).
"""
import glob, io, json, os, subprocess, sys, time, zlib

MAX_SIDE, QUALITY, PAGE_W = 2600, 82, 1000


def shrink(src, dst):
    import pikepdf
    from pikepdf import Name, PdfImage
    from PIL import Image
    pdf = pikepdf.open(src)
    for o in list(pdf.objects):
        if not isinstance(o, pikepdf.Stream) or o.get("/Subtype") != Name.Image:
            continue
        raw = len(o.read_raw_bytes())
        if raw < 250_000 or o.get("/BitsPerComponent") != 8 or "/Decode" in o:
            continue
        try:
            im = PdfImage(o).as_pil_image()
        except Exception:
            continue
        if im.mode not in ("RGB", "L"):
            continue
        s = min(1.0, MAX_SIDE / max(im.size))
        if s < 1:
            im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
        buf = io.BytesIO()
        im.save(buf, "JPEG", quality=QUALITY, optimize=True)
        if len(buf.getvalue()) >= raw:
            continue
        o.write(buf.getvalue(), filter=Name.DCTDecode)
        o.Width, o.Height = im.size
        if "/DecodeParms" in o:
            del o["/DecodeParms"]
        sm = o.get("/SMask")
        if sm is not None and s < 1:
            mi = PdfImage(sm).as_pil_image().resize(im.size, Image.LANCZOS)
            sm.write(zlib.compress(mi.tobytes()), filter=Name.FlateDecode)
            sm.Width, sm.Height = im.size
            if "/DecodeParms" in sm:
                del sm["/DecodeParms"]
    pdf.save(dst, compress_streams=True, object_stream_mode=pikepdf.ObjectStreamMode.generate)


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    src = os.path.abspath(sys.argv[1])
    site = os.path.abspath(sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), "..", ".."))
    out = os.path.join(site, "assets", "company-profile")
    os.makedirs(out, exist_ok=True)
    for f in glob.glob(os.path.join(out, "p-*.jpg")):
        os.remove(f)
    pdf_out = os.path.join(out, "company-profile.pdf")
    shrink(src, pdf_out)
    tmp = os.path.join(out, "_tmp")
    subprocess.run(["pdftoppm", "-scale-to-x", str(PAGE_W), "-scale-to-y", "-1", "-jpeg",
                    "-jpegopt", "quality=80,progressive=y", src, tmp], check=True)
    pages = sorted(glob.glob(tmp + "-*.jpg"), key=lambda p: int(p.rsplit("-", 1)[1][:-4]))
    for i, p in enumerate(pages, 1):
        os.replace(p, os.path.join(out, f"p-{i:03d}.jpg"))
    from PIL import Image
    w, h = Image.open(os.path.join(out, "p-001.jpg")).size
    stamp = time.strftime("%Y%m%d%H%M%S", time.gmtime())
    man = {"companyProfile": {
        "url": "assets/company-profile/company-profile.pdf",
        "name": os.path.basename(src)[:120],
        "size": os.path.getsize(pdf_out),
        "updated": time.strftime("%Y-%m-%dT%H:%M:%S+00:00", time.gmtime()),
        "pages": {"dir": "assets/company-profile", "count": len(pages), "w": w, "h": h, "v": stamp},
    }}
    with open(os.path.join(out, "profile.json"), "w", encoding="utf-8") as f:
        json.dump(man, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print(f"{len(pages)} halaman, PDF {os.path.getsize(pdf_out) / 1e6:.1f} MB → {out}")


if __name__ == "__main__":
    main()
