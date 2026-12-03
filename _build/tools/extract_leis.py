#!/usr/bin/env python3
"""Ekstrak data BoQ Renovasi LEIS dari boq.xlsx ke portal/data/leis.js.

Jalankan dengan: python3 -I extract_leis.py
Hanya stdlib. Memakai pembaca xlsx_read.py di folder yang sama.
"""
import sys, os, re, json, datetime

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import xlsx_read as X

SP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(SP, 'leis_in', 'boq.xlsx')
SITE = os.path.dirname(SP)  # _build/ → folder situs
OUT = os.path.join(SITE, 'portal', 'data', 'leis.js')
# pustaka global (dipakai semua proyek): AHSP PUPR + harga dasar Bahan/Jasa/Sewa
OUT_LIB = os.path.join(SITE, 'portal', 'data', 'lib.js')

ERRS = {'#REF!', '#DIV/0!', '#VALUE!', '#N/A', '#NAME?', '#NUM!', '#NULL!'}
NUMRE = re.compile(r'[-+]?(\d+\.?\d*|\.\d+)([Ee][-+]?\d+)?')
ANOM = []
ERRCELLS = [0]
WEEKS_N = 14
EPOCH = datetime.date(1899, 12, 30)
MONTHS = {'januari': 1, 'februari': 2, 'maret': 3, 'april': 4, 'mei': 5, 'juni': 6,
          'juli': 7, 'agustus': 8, 'september': 9, 'oktober': 10, 'november': 11, 'desember': 12}


def anom(msg):
    ANOM.append(msg)


def num(v):
    if v is None:
        return None
    if isinstance(v, (int, float)):
        return float(v)
    s = str(v).strip()
    if not s or s in ERRS or not NUMRE.fullmatch(s):
        return None
    return float(s)


def cells(raw):
    return {k: v for k, v in raw.items() if not k.endswith('_f')}


def cv(c, k):
    v = c.get(k)
    if v is None:
        return None
    if v in ERRS:
        ERRCELLS[0] += 1
        return None
    if isinstance(v, str) and not v.strip():
        return None
    return v


def txt(v):
    if v is None:
        return None
    s = str(v).strip()
    return s or None


def r2(x, nd=2):
    if x is None:
        return None
    v = round(float(x), nd)
    if v == 0:
        v = 0
    return int(v) if float(v).is_integer() else v


def n2col(n):
    s = ''
    while n > 0:
        n, rem = divmod(n - 1, 26)
        s = chr(65 + rem) + s
    return s


def roman(s):
    vals = {'I': 1, 'V': 5, 'X': 10, 'L': 50, 'C': 100, 'D': 500, 'M': 1000}
    if not re.fullmatch(r'[IVXLCDM]+', s or ''):
        return 0
    t, prev = 0, 0
    for ch in reversed(s):
        v = vals[ch]
        if v < prev:
            t -= v
        else:
            t += v
            prev = v
    return t


def iso_serial(n):
    return (EPOCH + datetime.timedelta(days=int(round(n)))).isoformat()


def serial_date(n):
    return EPOCH + datetime.timedelta(days=int(round(n)))


def name_cells(c, exclude=None):
    out = []
    for k in ('C', 'D', 'E', 'F', 'G', 'H'):
        if k == exclude:
            continue
        v = cv(c, k)
        if v is not None and num(v) is None:
            out.append((k, str(v).strip()))
    return out


def load_rows(z, ss, sh, idx, name):
    assert sh[idx][0] == name, f'sheet index {idx} bukan {name} tapi {sh[idx][0]}'
    return X.rows(z, ss, sh[idx][1])


# ---------------------------------------------------------------- RAB
def parse_rab(z, ss, sh):
    rows = load_rows(z, ss, sh, 9, 'RAB')
    head = {r: cells(raw) for r, raw in rows}
    start_serial = num(cv(head.get(12, {}), 'AA'))
    area = num(cv(head.get(9, {}), 'F'))
    sections, sec, sub, grp = [], None, None, None
    seqs = {}
    raw_total = 0.0
    n_items = 0
    unknown = []
    plan_check = []
    pq_check = []
    codes_used = set()

    def ensure_sec():
        nonlocal sec
        if sec is None:
            sec = {'no': '?', 'name': '', 'subs': []}
            sections.append(sec)
            anom('RAB: item di luar seksi (dibuat seksi "?")')
        return sec

    for r, raw in rows:
        if r <= 13:
            continue
        c = cells(raw)
        B = str(cv(c, 'B') or '').strip()
        O = cv(c, 'O')
        P = num(cv(c, 'P'))

        # seksi
        if re.fullmatch(r'[IVXL]+', B):
            nc = name_cells(c)
            sec = {'no': B, 'name': nc[0][1] if nc else '', 'subs': []}
            sections.append(sec)
            sub, grp = None, None
            continue

        # item: punya SAT (O) teks dan VOL (P) angka
        if O is not None and num(O) is None and P is not None:
            nc = name_cells(c)
            if not nc:
                anom(f'RAB r{r}: item tanpa nama')
                continue
            nk, name = nc[-1]
            ncol = X.col2n(nk)
            ensure_sec()
            if sub is None:
                sub = {'no': '-', 'name': '', 'items': [], 'tot': 0.0}
                sec['subs'].append(sub)
            if ncol >= 6 and grp is not None:
                gname, gno = grp
            else:
                gname, gno = '', 0
                if ncol < 6:
                    grp = None
            jml_raw = num(cv(c, 'X')) or 0.0
            bob_raw = num(cv(c, 'Z')) or 0.0
            key = (id(sec), id(sub), gno)
            seq = seqs.get(key, 0) + 1
            seqs[key] = seq
            sn = sub['no']
            subno = 0 if sn in ('-', '') else (ord(sn.upper()) - 64 if sn.isalpha() else int(float(sn)))
            wbs = f"{roman(sec['no'])}.{subno:02d}.{int(gno):02d}.{seq:02d}"
            plan_raw = []
            for w in range(1, WEEKS_N + 1):
                col = n2col(27 + 2 * (w - 1) + 1)  # AB, AD, ... (kolom Bobot per minggu)
                plan_raw.append(num(cv(c, col)) or 0.0)
            ps = sum(plan_raw)
            if abs(ps - bob_raw) > 1e-6:
                plan_check.append((r, name[:40], round(ps, 6), round(bob_raw, 6)))
            pw = num(cv(c, 'W')) or 0.0
            vol = P
            if abs(vol * pw - jml_raw) > 1.0 and jml_raw:
                pq_check.append((r, name[:40], round(vol * pw, 2), round(jml_raw, 2)))
            code = txt(cv(c, 'V'))
            if code:
                codes_used.add(code)
            it = {
                'wbs': wbs, 'name': name, 'group': gname,
                'spec': txt(cv(c, 'I')), 'unit': txt(O), 'vol': r2(vol, 6),
                'hsMaterial': r2(num(cv(c, 'Q'))), 'hsJasa': r2(num(cv(c, 'R'))),
                'hsRAP': r2(num(cv(c, 'S'))), 'jmlRAP': r2(num(cv(c, 'T'))),
                'margin': r2(num(cv(c, 'U'))), 'ahsp': code,
                'hs': r2(num(cv(c, 'W'))), 'jml': r2(jml_raw),
                'bobot': r2(bob_raw * 100, 4),
                'plan': [r2(p * 100, 4) for p in plan_raw],
                '_plan_raw': plan_raw,
            }
            sub['items'].append(it)
            sub['tot'] += jml_raw
            raw_total += jml_raw
            n_items += 1
            continue

        # sub-seksi: label huruf A..Z di C/D/E
        lab_sub = None
        for k in ('C', 'D', 'E'):
            v = cv(c, k)
            if v is not None and num(v) is None and re.fullmatch(r'[A-Z]{1,2}', str(v).strip()):
                lab_sub = k
                break
        if lab_sub:
            ensure_sec()
            nc = name_cells(c, exclude=lab_sub)
            if not nc:
                anom(f'RAB r{r}: sub {cv(c, lab_sub)} tanpa nama')
            sub = {'no': str(cv(c, lab_sub)).strip(), 'name': nc[-1][1] if nc else '', 'items': [], 'tot': 0.0}
            sec['subs'].append(sub)
            grp = None
            continue

        # grup: label angka di C/D/E
        lab_num = None
        for k in ('C', 'D', 'E'):
            if num(cv(c, k)) is not None:
                lab_num = k
                break
        if lab_num:
            ensure_sec()
            nc = name_cells(c, exclude=None)
            if nc:
                grp = (nc[-1][1], int(num(cv(c, lab_num))))
            else:
                anom(f'RAB r{r}: grup tanpa nama')
            continue

        # baris lain yang berisi teks (mis. Sub Jumlah) dicatat untuk diperiksa
        if name_cells(c):
            unknown.append((r, ' | '.join(v for _, v in name_cells(c))[:60]))

    rab = []
    for s in sections:
        subs_out = []
        for sb in s['subs']:
            subs_out.append({'no': sb['no'], 'name': sb['name'], 'total': r2(sb['tot']),
                             'items': sb['items']})
        rab.append({'no': s['no'], 'name': s['name'],
                    'total': r2(sum(sb['tot'] for sb in s['subs'])), 'subs': subs_out})
    # buang bantuan internal
    for s in rab:
        for sb in s['subs']:
            for it in sb['items']:
                it.pop('_plan_raw', None)
    diag = {'plan_check': plan_check, 'pq_check': pq_check, 'unknown': unknown}
    return rab, raw_total, n_items, codes_used, start_serial, area, diag


# ---------------------------------------------------------------- REKAP
def parse_rekap(z, ss, sh):
    rows = load_rows(z, ss, sh, 7, 'REKAP')
    secs, sec = [], None
    grand = rounded = None
    made = None
    for r, raw in rows:
        c = cells(raw)
        for v in c.values():
            m = re.search(r'Dibuat\s*:\s*(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})', str(v))
            if m and m.group(2).lower() in MONTHS:
                made = datetime.date(int(m.group(3)), MONTHS[m.group(2).lower()], int(m.group(1))).isoformat()
        H = str(cv(c, 'H') or '').upper()
        if 'TOTAL JUMLAH' in H:
            grand = num(cv(c, 'I'))
        if 'PEMBULATAN' in H:
            rounded = num(cv(c, 'I'))
        B = str(cv(c, 'B') or '').strip()
        if re.fullmatch(r'[IVXL]+', B):
            nc = name_cells(c)
            sec = {'no': B, 'name': nc[0][1] if nc else '', 'rap': r2(num(cv(c, 'I'))),
                   'total': r2(num(cv(c, 'J'))), 'subs': []}
            secs.append(sec)
            continue
        D = str(cv(c, 'D') or '').strip()
        if sec is not None and re.fullmatch(r'[A-Z]{1,2}', D):
            nc = name_cells(c, exclude='D')
            sec['subs'].append({'no': D, 'name': nc[-1][1] if nc else '',
                                'rap': r2(num(cv(c, 'I'))), 'total': r2(num(cv(c, 'J')))})
    return secs, grand, rounded, made


# ---------------------------------------------------------------- KURVA-S
def parse_kurva(z, ss, sh):
    rows = load_rows(z, ss, sh, 4, 'KURVA-S')
    NW = 11  # kolom I..S = W1..W11 pada sheet ini
    plan = [0.0] * NW
    hsum = 0.0
    for r, raw in rows:
        if r <= 10 or r >= 59:
            continue
        c = cells(raw)
        H = num(cv(c, 'H'))
        if H is None or cv(c, 'C') is None:
            continue
        hsum += H
        vals = [num(cv(c, n2col(9 + w))) or 0.0 for w in range(NW)]
        if abs(sum(vals) - H) > 1e-6:
            anom(f'KURVA-S r{r}: jumlah minggu {sum(vals):.6f} != bobot {H:.6f}')
        for w in range(NW):
            plan[w] += vals[w]
    out, cum = [], 0.0
    for w in range(NW):
        cum += plan[w]
        out.append({'w': w + 1, 'plan': r2(plan[w] * 100, 4), 'cum': r2(cum * 100, 4)})
    return out, hsum


# ---------------------------------------------------------------- JADWAL
def parse_schedule(z, ss, sh, weeks):
    rows = load_rows(z, ss, sh, 5, 'JADWAL PEKERJAAN - WEEK')
    out = []
    for r, raw in rows:
        if r < 15:
            continue
        c = cells(raw)
        K, L, M, J = num(cv(c, 'K')), num(cv(c, 'L')), num(cv(c, 'M')), num(cv(c, 'J'))
        if K is None or L is None:
            continue
        # nama pekerjaan ada di C..F (kolom H berisi satuan, bukan nama)
        nc = [(k, str(cv(c, k)).strip()) for k in ('C', 'D', 'E', 'F')
              if cv(c, k) is not None and num(cv(c, k)) is None]
        if not nc:
            continue
        name = nc[-1][1]
        if not (1 <= K <= WEEKS_N and 1 <= L <= WEEKS_N):
            anom(f'JADWAL r{r} {name[:30]}: minggu di luar 1..14 (K={K}, L={L})')
            continue
        Bl = str(cv(c, 'B') or '').strip()
        if name.startswith('- '):
            level = 'item'
        elif re.fullmatch(r'[IVXL]+', Bl):
            level = 'sec'
        else:
            level = 'group'
        out.append({'name': name, 'level': level, 'bobot': r2((J or 0) * 100),
                    'start': weeks[int(K) - 1]['start'], 'end': weeks[int(L) - 1]['end'],
                    'durWeeks': r2(M)})
    return out


# ---------------------------------------------------------------- AHSP
TITLE = re.compile(r'\d+(\.\d+){2,}')
UNITRE = re.compile(r'^\s*\d+(?:[.,]\d+)?\s+(\S+)\s+(.*\S)\s*$')


def parse_ahsp(z, ss, sh):
    out = {}
    dup = []
    basis = None
    for idx in range(22, 30):
        rows = X.rows(z, ss, sh[idx][1])
        if basis is None:
            for r, raw in rows:
                if r == 10 and txt(cells(raw).get('F')):
                    basis = txt(cells(raw).get('F'))
        cur, grp, skip = None, None, False
        for r, raw in rows:
            c = cells(raw)
            B = str(cv(c, 'B') or '').strip()
            C = txt(cv(c, 'C'))
            if TITLE.fullmatch(B) and C:
                m = UNITRE.match(C)
                unit, name = (m.group(1), m.group(2)) if m else ('', C)
                skip = B in out
                if skip:
                    dup.append(B)
                cur = {'name': name, 'unit': unit, 'total': r2(num(cv(c, 'L'))), 'subtotal': None,
                       'ohPct': None, 'ohAmount': None, 'groups': []}
                if not skip:
                    out[B] = cur
                grp = None
                continue
            if cur is None or skip:
                continue
            Cu = (C or '').upper()
            if B == 'D' and 'A+B+C' in Cu:
                cur['subtotal'] = r2(num(cv(c, 'L')))
                continue
            if B == 'E' and 'BIAYA UMUM' in Cu:
                pct = num(cv(c, 'K'))
                cur['ohPct'] = r2(pct * 100) if pct is not None else None
                cur['ohAmount'] = r2(num(cv(c, 'L')))
                continue
            if B == 'F' and 'HARGA SATUAN' in Cu:
                cur['total'] = r2(num(cv(c, 'L')))
                continue
            if B in ('A', 'B', 'C') and C:
                grp = {'name': C, 'rows': []}
                cur['groups'].append(grp)
                continue
            if re.fullmatch(r'\d+', B) and C and grp is not None and not C.upper().startswith('JUMLAH'):
                k = num(cv(c, 'J'))
                grp['rows'].append({
                    'code': txt(cv(c, 'H')), 'name': C, 'unit': txt(cv(c, 'I')),
                    'koef': r2(k, 6) if k is not None else None,
                    'price': r2(num(cv(c, 'K'))), 'amount': r2(num(cv(c, 'L')))})
    return out, dup, basis


# ---------------------------------------------------------------- DHSP (harga dasar)
# Sheet UPAH (18), BAHAN (19), SEWA (20): kolom B=kode, D=uraian, H=sat, I=harga.
# Kolom J dan seterusnya (bila ada) dianggap catatan.
PRICE_CODE = re.compile(r'[A-Z]\.\d[\d.]*')


def parse_price_sheet(z, ss, sh, idx, name):
    out, zero, nosat = [], 0, 0
    for r, raw in load_rows(z, ss, sh, idx, name):
        if r < 13:
            continue
        c = cells(raw)
        code = txt(cv(c, 'B'))
        if not code or not PRICE_CODE.fullmatch(code):
            continue  # judul grup, baris kosong, subtotal
        if c.get('I') is None and c.get('H') is None:
            continue  # baris header grup (kode tanpa satuan/harga)
        nm = [str(cv(c, k)).strip() for k in ('C', 'D', 'E', 'F', 'G')
              if cv(c, k) is not None and num(cv(c, k)) is None]
        if not nm:
            anom(f'{name} r{r} {code}: tanpa uraian')
        price = r2(num(cv(c, 'I')))
        if price == 0:
            zero += 1
        if txt(cv(c, 'H')) is None:
            nosat += 1
        notes = [str(v).strip() for k, v in c.items()
                 if not k.endswith('_f') and X.col2n(k) >= 10 and str(v).strip()]
        out.append({'code': code, 'name': nm[0] if nm else None, 'unit': txt(cv(c, 'H')),
                    'price': price, 'note': ' | '.join(notes) or None})
    return out, zero, nosat


def parse_dhsp(z, ss, sh):
    stats, parts, basis = {}, {}, None
    for key, idx, name in (('upah', 18, 'UPAH'), ('bahan', 19, 'BAHAN'), ('sewa', 20, 'SEWA')):
        rows, zero, nosat = parse_price_sheet(z, ss, sh, idx, name)
        parts[key] = rows
        stats[key] = (len(rows), zero, nosat)
        if basis is None:
            for r, raw in load_rows(z, ss, sh, idx, name):
                if r == 10 and txt(cells(raw).get('F')):
                    basis = txt(cells(raw).get('F'))
                    break
    return dict(basis=basis, **parts), stats


# ---------------------------------------------------------------- lain-lain
def parse_upah(z, ss, sh):
    out = []
    for r, raw in load_rows(z, ss, sh, 18, 'UPAH'):
        if r < 13:
            continue
        c = cells(raw)
        code = txt(cv(c, 'B'))
        price = num(cv(c, 'I'))
        if code and price is not None and re.match(r'[A-Z]\.\d', code):
            out.append({'code': code, 'name': txt(cv(c, 'D')), 'unit': txt(cv(c, 'H')), 'price': r2(price)})
    return out


def parse_drawings(z, ss, sh):
    out, group = [], ''
    for r, raw in load_rows(z, ss, sh, 1, 'DRAWING LIST'):
        if r < 13:
            continue
        c = cells(raw)
        B = str(cv(c, 'B') or '').strip()
        if re.fullmatch(r'[IVXL]+', B):
            nc = name_cells(c)
            group = nc[0][1] if nc else ''
            continue
        code = txt(cv(c, 'O'))
        name = txt(cv(c, 'E'))
        if code and name:
            out.append({'group': group, 'code': code, 'name': name, 'status': txt(cv(c, 'T')) or ''})
    return out


def parse_tukang(z, ss, sh):
    out = []
    for r, raw in load_rows(z, ss, sh, 2, 'KEBUTUHAN TUKANG'):
        if r < 13:
            continue
        c = cells(raw)
        if num(cv(c, 'B')) is None or txt(cv(c, 'C')) is None:
            continue
        out.append({'name': txt(cv(c, 'C')), 'totalOH': r2(num(cv(c, 'I'))),
                    'peak': r2(num(cv(c, 'K'))), 'avg': r2(num(cv(c, 'L')))})
    return out


def parse_material(z, ss, sh):
    out = []
    for r, raw in load_rows(z, ss, sh, 3, 'KEBUTUHAN MATERIAL'):
        if r < 13:
            continue
        c = cells(raw)
        if num(cv(c, 'B')) is None or txt(cv(c, 'C')) is None:
            continue
        out.append({'name': txt(cv(c, 'C')), 'unit': txt(cv(c, 'E')),
                    'total': r2(num(cv(c, 'I'))), 'buy': r2(num(cv(c, 'J'))),
                    'periods': [r2(num(cv(c, n))) for n in ('K', 'L', 'M', 'N', 'O', 'P')]})
    return out


def parse_cek(z, ss, sh):
    out = []
    for r, raw in load_rows(z, ss, sh, 31, 'CEK KESESUAIAN'):
        if r < 6:
            continue
        c = cells(raw)
        if num(cv(c, 'B')) is None:
            continue
        out.append({'no': int(num(cv(c, 'B'))), 'sheet': txt(cv(c, 'C')), 'lokasi': txt(cv(c, 'D')),
                    'uraian': txt(cv(c, 'E')), 'temuan': txt(cv(c, 'F')),
                    'rekomendasi': txt(cv(c, 'G')), 'status': txt(cv(c, 'H'))})
    return out


# ---------------------------------------------------------------- main
def main():
    z, ss, sh = X.load(SRC)

    rab, raw_total, n_items, codes_used, start_serial, area, diag = parse_rab(z, ss, sh)
    rekap, grand, rounded, made = parse_rekap(z, ss, sh)
    kurva, kurva_hsum = parse_kurva(z, ss, sh)

    start = serial_date(start_serial)
    weeks = []
    for w in range(WEEKS_N):
        s = start + datetime.timedelta(days=7 * w)
        weeks.append({'w': w + 1, 'start': s.isoformat(), 'end': (s + datetime.timedelta(days=6)).isoformat()})

    schedule = parse_schedule(z, ss, sh, weeks)
    ahsp_all, dup, basis = parse_ahsp(z, ss, sh)
    ahsp = {}
    missing = sorted(c for c in codes_used if c not in ahsp_all)
    for code in sorted(codes_used):
        if code in ahsp_all:
            ahsp[code] = ahsp_all[code]
    upah = parse_upah(z, ss, sh)
    dhsp, dhsp_stats = parse_dhsp(z, ss, sh)
    drawings = parse_drawings(z, ss, sh)
    tukang = parse_tukang(z, ss, sh)
    material = parse_material(z, ss, sh)
    cek = parse_cek(z, ss, sh)

    rekap_sum = sum((s['total'] or 0) for s in rekap)
    doc = {
        'project': {
            'code': 'DA-LEIS-2608',
            'name': 'Renovasi LEIS',
            'client': None,
            'location': 'Sukabumi, Jawa Barat',
            'area': r2(area),
            'scope': 'Struktur, Arsitektur, MEP, Interior',
            'start': start.isoformat(),
            'weeks': WEEKS_N,
            'total': r2(grand),
            'totalRounded': int(rounded) if rounded is not None else None,
            'madeOn': made,
            'ahspBasis': basis,
        },
        'weeks': weeks,
        'rekap': rekap,
        'rab': rab,
        'kurvaS': kurva,
        'schedule': schedule,
        'upah': upah,
        'drawings': drawings,
        'tukang': tukang,
        'material': material,
        'cek': cek,
    }

    js = 'window.DA_DATA = ' + json.dumps(doc, ensure_ascii=False, indent=1) + ';\n'
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, 'w', encoding='utf-8') as f:
        f.write(js)
    # AHSP & harga dasar pindah ke pustaka global (DAStore.lib): RAB memakai AHSP PUPR,
    # RAP memakai AHSP doing (turunan PUPR), analisa sendiri per proyek disunting di web.
    lib = {
        'harga': {'basis': dhsp.get('basis', ''), 'bahan': dhsp.get('bahan', []),
                  'jasa': dhsp.get('upah', []), 'sewa': dhsp.get('sewa', [])},
        'ahspPupr': {'versi': 'AHSP PUPR (dari BoQ LEIS)', 'basis': basis, 'items': ahsp},
    }
    with open(OUT_LIB, 'w', encoding='utf-8') as f:
        f.write('window.DA_LIB = ' + json.dumps(lib, ensure_ascii=False, separators=(',', ':')) + ';\n')

    # ---------------- verifikasi
    print('== VERIFIKASI ==')
    print(f'item rab: {n_items} (seksi {len(rab)})')
    print(f'total item jml: {raw_total:,.2f} | TOTAL REKAP: {grand:,.2f} | selisih: {raw_total - grand:,.2f}')
    print(f'rekap jumlah seksi: {rekap_sum:,.2f} | selisih vs TOTAL REKAP: {rekap_sum - grand:,.2f}')
    for s_rab in rab:
        s_rek = next((s for s in rekap if s['no'] == s_rab['no']), None)
        if s_rek is None:
            anom(f'seksi RAB {s_rab["no"]} tidak ada di REKAP')
            continue
        d = s_rab['total'] - (s_rek['total'] or 0)
        if abs(d) > 1:
            anom(f'seksi {s_rab["no"]} {s_rab["name"]}: RAB {s_rab["total"]:,.2f} vs REKAP {s_rek["total"]:,.2f} (selisih {d:,.2f})')
    print(f'kurvaS: {len(kurva)} minggu, kumulatif akhir = {kurva[-1]["cum"]}, total bobot H = {kurva_hsum:.6f}')
    print(f'kode ahsp dipakai rab: {len(codes_used)} | ditemukan & diekspor: {len(ahsp)} | tidak ditemukan: {len(missing)} {missing[:10]}')
    print(f'duplikat kode ahsp di sheet: {len(dup)} {dup[:10]}')
    print(f'jadwal: {len(schedule)} baris | upah: {len(upah)} | drawing: {len(drawings)} | tukang: {len(tukang)} | material: {len(material)} | cek: {len(cek)}')
    print(f'sel error Excel terdeteksi (jadi null): {ERRCELLS[0]}')
    oh_bad = []
    for code, a in ahsp.items():
        if a['subtotal'] is None or a['ohAmount'] is None or a['total'] is None:
            oh_bad.append((code, 'field kosong'))
        elif abs(a['subtotal'] + a['ohAmount'] - a['total']) > 1:
            oh_bad.append((code, a['subtotal'], a['ohAmount'], a['total']))
    print(f'AHSP subtotal+ohAmount != total: {len(oh_bad)} dari {len(ahsp)}; contoh: {oh_bad[:5]}')
    print(f'plan rab: {len(diag["plan_check"])} item bobot minggu != bobot total; contoh: {diag["plan_check"][:3]}')
    print(f'vol*hs != jml: {len(diag["pq_check"])} item; contoh: {diag["pq_check"][:3]}')
    print(f'baris tak terklasifikasi di RAB: {len(diag["unknown"])}; contoh: {diag["unknown"][:5]}')
    # ---- cross-check komponen AHSP vs DHSP
    # Kode yang sama bisa muncul di lebih dari satu sheet (mis. A.1 bahan vs A.1 sewa),
    # jadi komponen dicocokkan memakai pasangan (kode, uraian).
    def nkey(s):
        return re.sub(r'\W+', ' ', s or '').strip().lower()
    dh_by_pair = {}
    code_groups = {}
    for grp_key in ('upah', 'bahan', 'sewa'):
        print(f'dhsp.{grp_key}: {len(dhsp[grp_key])} baris; harga 0: {dhsp_stats[grp_key][1]}; tanpa satuan: {dhsp_stats[grp_key][2]}')
        for it in dhsp[grp_key]:
            dh_by_pair.setdefault((it['code'], nkey(it['name'])), (grp_key, it['price']))
            code_groups.setdefault(it['code'], set()).add(grp_key)
    print(f'kode yang dipakai di >1 sheet: {sum(1 for v in code_groups.values() if len(v) > 1)}')
    comps = {}
    for a in ahsp.values():
        for g in a['groups']:
            for row in g['rows']:
                if row['code']:
                    comps.setdefault((row['code'], nkey(row['name'])), (row['name'], row['price']))
    found = [k for k in comps if k in dh_by_pair]
    price_diff = [(k[0], comps[k][1], dh_by_pair[k][1]) for k in found if comps[k][1] != dh_by_pair[k][1]]
    missing_dh = sorted(k[0] + ' ' + comps[k][0][:30] for k in comps if k not in dh_by_pair)
    print(f'komponen AHSP unik (kode+uraian): {len(comps)} | ditemukan di dhsp: {len(found)}/{len(comps)} | harga beda: {len(price_diff)}')
    print(f'  contoh harga beda (kode, AHSP, DHSP): {price_diff[:5]}')
    print(f'  10 komponen tidak ditemukan: {missing_dh[:10]}')
    print(f'ukuran file: {os.path.getsize(OUT):,} byte -> {OUT}')
    print('== ANOMALI ==')
    for a in ANOM[:20]:
        print(' -', a)
    if len(ANOM) > 20:
        print(f' ... {len(ANOM) - 20} anomali lain')


if __name__ == '__main__':
    main()
