#!/usr/bin/env python3
"""Ubah database biaya do/ing architecture (Excel v4) menjadi data awal Master data portal.

Masukan (satu folder, bawaan _build/costdb_in/):
  DA_01_UPAH_BAHAN_SEWA_2026.xlsx      harga dasar UPAH/BAHAN/SEWA per kota (Jabodetabek, Semarang, Surabaya, Sukabumi)
  DA_02_AHSP_PUPR_CK_2026.xlsx         AHSP PUPR Cipta Karya (RAB resmi)
  DA_03_AHSP_JAKARTA_2026.xlsx         AHSP Bangun Jakarta (RAB Jakarta)
  DA_04_AHSP_RAP_DA_2026.xlsx          AHSP RAP do/ing (koefisien tenaga lebih rendah, overhead 4%)
  DA_05_MATERIAL_RIIL_LAPANGAN_2026.xlsx  satuan beli riil (zak, batang, rit) untuk daftar belanja

Keluaran: portal/data/seed/*.json.gz + manifest.json (diblokir .htaccess; dibaca server lewat data.php action=seed_master).
Jalankan dari folder situs:  python3 -I _build/tools/import_cost_db.py [folder_masukan]
Hanya stdlib (memakai xlsx_read.py di folder yang sama). Angka diambil dari nilai tersimpan (cached value) di Excel.
"""
import sys, os, re, json, gzip, hashlib, datetime

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import xlsx_read as X

SITE = os.path.dirname(os.path.dirname(HERE))
SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.join(SITE, '_build', 'costdb_in')
OUT = os.path.join(SITE, 'portal', 'data', 'seed')
VERSION = 'DA-2026.v4'

# kota di DA_01: kolom J..M. Jabodetabek menjadi kota bawaan (DEFAULT).
CITIES = [('DEFAULT', 'J', 'JABODETABEK', 'DKI Jakarta & Bodetabek', 'DKI JAKARTA / JAWA BARAT / BANTEN', 'JKT'),
          ('SMG', 'K', 'Semarang', 'Kota Semarang', 'JAWA TENGAH', 'SMG'),
          ('SBY', 'L', 'Surabaya', 'Kota Surabaya', 'JAWA TIMUR', 'SBY'),
          ('SKB', 'M', 'Sukabumi', 'Kabupaten Sukabumi', 'JAWA BARAT', 'SKB')]
SETS = [('PUPR', 'DA_02_AHSP_PUPR_CK_2026.xlsx', 'AHSP PUPR Cipta Karya 2026 (RAB resmi)'),
        ('DKI', 'DA_03_AHSP_JAKARTA_2026.xlsx', 'AHSP Bangun Jakarta 2026 (RAB Jakarta)'),
        ('DOING', 'DA_04_AHSP_RAP_DA_2026.xlsx', 'AHSP RAP do/ing 2026')]
GL = {'upah': 'TENAGA KERJA', 'bahan': 'BAHAN', 'alat': 'PERALATAN'}
SEC = {'A': 'upah', 'B': 'bahan', 'C': 'alat'}


def num(v):
    if v is None:
        return None
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def r(x, nd=4):
    x = round(float(x), nd)
    return int(x) if x == int(x) else x


def txt(v):
    return re.sub(r'\s+', ' ', str(v)).strip() if v is not None else ''


def sheet(z, sh, name):
    for n, t, _ in sh:
        if n == name:
            return t
    raise SystemExit(f'Sheet "{name}" tidak ada')


def src_for(src, tag):
    """ambil bagian sumber untuk satu kota dari 'JKT: ... | SMG: ...'."""
    parts = [p.strip() for p in str(src or '').split(' | ')]
    hit = [p for p in parts if p.startswith(tag + ':')]
    if hit:
        return hit[0][len(tag) + 1:].strip()[:160]
    if tag != 'JKT':
        return 'turunan Jabodetabek (faktor IKK/UMK kota)'
    return (parts[0][4:] if parts and parts[0].startswith('JKT:') else parts[0] if parts else '')[:160]


# ---------------------------------------------------------------- harga dasar
def harga(path):
    z, ss, sh = X.load(path)
    # faktor & sumber kota dari PENGATURAN
    info = {}
    for rr, c in X.rows(z, ss, sheet(z, sh, 'PENGATURAN')):
        if rr >= 10 and c.get('B') and c.get('E'):
            info[txt(c['B']).upper()] = {'ikk': num(c.get('E')), 'fBahan': num(c.get('F')), 'umk': num(c.get('G')), 'fUpah': num(c.get('H')), 'sumber': txt(c.get('I'))}
    out = {k[0]: {'bahan': [], 'jasa': [], 'sewa': []} for k in CITIES}
    cats = {'bahan': {}, 'jasa': {}, 'sewa': {}}
    for sname, g in (('UPAH', 'jasa'), ('BAHAN', 'bahan'), ('SEWA', 'sewa')):
        cat = ''
        for rr, c in X.rows(z, ss, sheet(z, sh, sname)):
            if rr < 14:
                continue
            code, name, unit = txt(c.get('B')), txt(c.get('D')), txt(c.get('H'))
            if not code:
                continue
            if not unit:          # baris judul kelompok (mis. "A  Bahan Dasar ...")
                if len(code) > 6:  # catatan kaki di bawah tabel
                    continue
                cat = code
                cats[g][code] = name
                continue
            for kode, col, _, _, _, tag in CITIES:
                p = num(c.get(col))
                if p is None:
                    raise SystemExit(f'{sname} r{rr} {code}: harga {kode} kosong')
                row = {'code': code, 'name': name, 'unit': unit, 'price': r(p, 2), 'cat': cat, 'src': src_for(c.get('N'), tag)}
                if g == 'sewa' and num(c.get('O')) is not None:
                    f = num(c.get(col)) / (num(c.get('I')) or 1)   # skala per kota dari harga aktif
                    row['note'] = 'per jam Rp%s · per hari Rp%s · per 12 jam Rp%s' % tuple(
                        f'{round((num(c.get(k)) or 0) * f):,}'.replace(',', '.') for k in ('O', 'P', 'Q'))
                out[kode][g].append(row)
    meta = {}
    for kode, col, nama, wil, prov, tag in CITIES:
        i = info.get(nama.upper(), {})
        meta[kode] = {'nama': nama, 'wilayah': wil, 'provinsi': prov, 'sumber': i.get('sumber', ''),
                      'ikk': i.get('ikk'), 'faktorBahan': i.get('fBahan'), 'faktorUpah': i.get('fUpah')}
        out[kode]['basis'] = f'{nama} — {wil}, {prov}' if kode != 'DEFAULT' else f'JABODETABEK — {wil}, {prov}'
        out[kode]['cats'] = cats
        out[kode]['tahun'] = 2026
        out[kode]['versi'] = VERSION
    return out, meta


# ---------------------------------------------------------------- AHSP
def dhsp_units(z, ss, sh):
    units, blk = {}, ''
    for rr, c in X.rows(z, ss, sheet(z, sh, 'DHSP')):
        if rr < 14:
            continue
        code = txt(c.get('B'))
        if code == 'JKT':
            blk = 'JKT-'
            continue
        if code and c.get('H'):
            units.setdefault(blk + code, []).append(txt(c['H']))
    return units


LINK = re.compile(r'Link ke AHSP [A-Z ]+? (\d[\d.]*\d)\b')


def penunjang(z, ss, sh):
    """HSP.n: harga satuan pekerjaan yang dipakai sebagai komponen. Kembalikan {kode: kode AHSP tertaut}."""
    out = {}
    for rr, c in X.rows(z, ss, sheet(z, sh, 'HSP PENUNJANG')):
        code = txt(c.get('B'))
        if rr < 15 or not code.startswith('HSP.'):
            continue
        m = LINK.search(txt(c.get('J')))
        out[code] = m.group(1) if m else ''
    return out


def ahsp(path, key):
    z, ss, sh = X.load(path)
    units = dhsp_units(z, ss, sh)
    pen = penunjang(z, ss, sh)
    items, order, dups, used = {}, [], [], {}
    for name, target, _ in sh:
        if not name.startswith('AHSP '):
            continue
        sheet_name = name[5:]
        rows = X.rows(z, ss, target)
        cur, sec, blk, cats = None, None, '', {}
        for i, (rr, c) in enumerate(rows):
            b, cc, h = txt(c.get('B')), txt(c.get('C')), txt(c.get('H'))
            if b == 'JKT' or 'TAMBAHAN DARI AHSP JAKARTA' in cc.upper():
                blk = 'JKT-'
                continue
            nxt = txt(rows[i + 1][1].get('B')) if i + 1 < len(rows) else ''
            if b and cc and num(c.get('L')) is not None and nxt.startswith('Sumber'):
                code = (blk + b) if key == 'DOING' else b
                u = units.get(code) or units.get(b) or []
                n = used.get(code, 0)
                used[code] = n + 1
                unit = u[n] if n < len(u) else (u[0] if u else '')
                if code in items:   # kode ganda di sumber (sheet berbeda): beri akhiran agar keduanya tetap ada
                    dups.append((sheet_name, code, cc[:60]))
                    k2 = 2
                    while f'{code}#{k2}' in items:
                        k2 += 1
                    code = f'{code}#{k2}'
                src = nxt.split(':', 1)[1].strip() if ':' in nxt else nxt
                cur = {'name': cc, 'unit': unit, 'groups': {g: [] for g in GL}, 'ohPct': 0, 'src0': src[:200], 'sheet': sheet_name,
                       'cat': ' › '.join(cats[k] for k in sorted(cats) if k <= 1)}
                if blk and key == 'DOING':
                    cur['rabRef'] = {'set': 'DKI', 'code': b}
                elif key == 'DOING':
                    cur['rabRef'] = {'set': 'PUPR', 'code': b}
                items[code] = cur
                order.append(code)
                sec = None
                continue
            if cur is None:
                if b and cc and num(c.get('L')) is None and b not in ('NO',) and not b.startswith('Sumber'):
                    lvl = b.count('.')
                    cats = {k: v for k, v in cats.items() if k < lvl}
                    cats[lvl] = cc
                continue
            if b in SEC and cc.isupper():
                sec = SEC[b]
                continue
            if b == 'E' and num(c.get('K')) is not None:
                cur['ohPct'] = r(num(c['K']) * 100, 4)
                continue
            if b == 'F':
                cur = None
                continue
            if b.isdigit() and sec and h and h != '-':
                row = {'code': h, 'name': cc, 'unit': txt(c.get('I')), 'koef': r(num(c.get('J')) or 0, 7), 'price': r(num(c.get('K')) or 0, 2)}
                if h.startswith('HSP.') and pen.get(h):
                    row['link'] = pen[h]   # komponen = pekerjaan lain; diurai saat breakdown material
                cur['groups'][sec].append(row)
    for a in items.values():   # tautan penunjang: kode di set ini (blok tambahan Jakarta di RAP memakai awalan JKT-)
        for rows in a['groups'].values():
            for x in rows:
                if 'link' in x and x['link'] not in items:
                    x['link'] = ('JKT-' + x['link']) if ('JKT-' + x['link']) in items else ''
                if 'link' in x and not x['link']:
                    del x['link']
    out = {}
    for code in order:
        a = items[code]
        sub = 0.0
        groups = []
        for g in ('upah', 'bahan', 'alat'):
            rows = a['groups'][g]
            for x in rows:
                sub += x['koef'] * x['price']
            groups.append({'name': GL[g], 'rows': rows})
        oh = sub * a['ohPct'] / 100
        o = {'name': a['name'], 'unit': a['unit'], 'groups': groups, 'subtotal': r(sub, 2), 'ohPct': a['ohPct'], 'ohAmount': r(oh, 2), 'total': r(sub + oh, 2),
             'sumber': a['src0'], 'kategori': a['sheet'] + (' › ' + a['cat'] if a['cat'] else ''), 'src': {'set': key, 'versi': VERSION}}
        if 'rabRef' in a:
            o['rabRef'] = a['rabRef']
        out[code] = o
    return out, dups


# ---------------------------------------------------------------- material riil
def riil(path):
    z, ss, sh = X.load(path)
    out, cat = [], ''
    for rr, c in X.rows(z, ss, sheet(z, sh, 'MATERIAL RIIL')):
        if rr < 12:
            continue
        code = txt(c.get('B'))
        if not code:
            continue
        if not c.get('F'):
            cat = txt(c.get('C'))
            continue
        isi = num(c.get('G'))
        if not isi:
            continue
        ref = txt(c.get('K'))
        out.append({'code': code, 'name': txt(c.get('C')), 'spec': txt(c.get('D')), 'merek': txt(c.get('E')), 'buyUnit': txt(c.get('F')), 'isi': r(isi, 4),
                    'baseUnit': txt(c.get('H')), 'price': r(num(c.get('I')) or 0, 0), 'ref': ref if ref and ref != '-' else '', 'cat': cat, 'src': txt(c.get('N'))[:160]})
    return {'items': out, 'basis': 'Jabodetabek (toko bangunan / distributor), riset Des 2026', 'versi': VERSION}


def write(name, data, man, key, n):
    raw = json.dumps(data, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
    fn = name + '.json.gz'
    with open(os.path.join(OUT, fn), 'wb') as f:
        f.write(gzip.compress(raw, 9, mtime=0))
    man['files'][key] = {'file': fn, 'n': n, 'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}
    print(f'  {key:<14} {n:>6} baris  {len(raw)/1048576:5.2f} MB json')


def main():
    need = ['DA_01_UPAH_BAHAN_SEWA_2026.xlsx'] + [s[1] for s in SETS] + ['DA_05_MATERIAL_RIIL_LAPANGAN_2026.xlsx']
    miss = [f for f in need if not os.path.exists(os.path.join(SRC, f))]
    if miss:
        raise SystemExit('Berkas tidak ada di ' + SRC + ': ' + ', '.join(miss))
    os.makedirs(OUT, exist_ok=True)
    man = {'versi': VERSION, 'dibuat': datetime.date.today().isoformat(), 'files': {}, 'kota': []}
    H, meta = harga(os.path.join(SRC, need[0]))
    for kode, *_ in CITIES:
        n = sum(len(H[kode][g]) for g in ('bahan', 'jasa', 'sewa'))
        write('harga-' + kode, H[kode], man, 'harga' if kode == 'DEFAULT' else 'harga:' + kode, n)
        if kode != 'DEFAULT':
            m = meta[kode]
            man['kota'].append({'kode': kode, 'nama': m['nama'], 'provinsi': m['provinsi'], 'tahun': 2026, 'n': n, 'tambahan': 0,
                                'catatan': m['wilayah'] + '. ' + m['sumber']})
    man['kotaDefault'] = meta['DEFAULT']
    for key, fn, label in SETS:
        A, dups = ahsp(os.path.join(SRC, fn), key)
        write('ahsp-' + key, A, man, 'ahsp:' + key, len(A))
        man['files']['ahsp:' + key]['label'] = label
        if dups:
            print(f'    {len(dups)} kode ganda diberi akhiran #2 (mis. {dups[0][1]})')
        nounit = [k for k, a in A.items() if not a['unit']]
        if nounit:
            print(f'    {len(nounit)} analisa tanpa satuan (mis. {nounit[:3]})')
    R = riil(os.path.join(SRC, need[-1]))
    write('material-riil', R, man, 'material:riil', len(R['items']))
    with open(os.path.join(OUT, 'manifest.json'), 'w', encoding='utf-8') as f:
        json.dump(man, f, ensure_ascii=False, indent=1)
    print('selesai →', OUT)


if __name__ == '__main__':
    main()
