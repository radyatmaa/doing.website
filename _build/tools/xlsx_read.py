"""Pembaca xlsx minimal (stdlib). Usage: xlsx_read.py file.xlsx [sheet_index|list] [max_rows]"""
import sys, zipfile, re, json
import xml.etree.ElementTree as ET
NS={'m':'http://schemas.openxmlformats.org/spreadsheetml/2006/main','r':'http://schemas.openxmlformats.org/officeDocument/2006/relationships'}
def load(path):
    z=zipfile.ZipFile(path)
    ss=[]
    if 'xl/sharedStrings.xml' in z.namelist():
        for si in ET.fromstring(z.read('xl/sharedStrings.xml')).findall('m:si',NS):
            ss.append(''.join(t.text or '' for t in si.iter('{%s}t'%NS['m'])))
    wb=ET.fromstring(z.read('xl/workbook.xml'))
    rels=ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))
    rmap={r.get('Id'):r.get('Target') for r in rels}
    sheets=[]
    for s in wb.find('m:sheets',NS):
        rid=s.get('{%s}id'%NS['r']); t=rmap[rid]; t=t.lstrip('/'); t=t if t.startswith('xl/') else 'xl/'+t
        sheets.append((s.get('name'),t,s.get('state')))
    return z,ss,sheets
def col2n(c):
    n=0
    for ch in c: n=n*26+ord(ch)-64
    return n
def rows(z,ss,target,maxr=None):
    root=ET.fromstring(z.read(target))
    out=[]
    for row in root.iter('{%s}row'%NS['m']):
        r=int(row.get('r')); cells={}
        for c in row.findall('m:c',NS):
            ref=c.get('r'); col=re.match(r'[A-Z]+',ref).group()
            v=c.find('m:v',NS); f=c.find('m:f',NS); t=c.get('t')
            val=None
            if t=='s' and v is not None: val=ss[int(v.text)]
            elif t=='inlineStr':
                val=''.join(x.text or '' for x in c.iter('{%s}t'%NS['m']))
            elif v is not None: val=v.text
            if val not in (None,''): cells[col]=val
            if f is not None and f.text: cells[col+'_f']=f.text
        if cells: out.append((r,cells))
        if maxr and len(out)>=maxr: break
    return out
if __name__=='__main__':
    z,ss,sheets=load(sys.argv[1])
    if len(sys.argv)<3 or sys.argv[2]=='list':
        for i,(n,t,st) in enumerate(sheets):
            root=ET.fromstring(z.read(t)); dim=root.find('m:dimension',NS)
            print(i,n,st or '',dim.get('ref') if dim is not None else '')
    else:
        i=int(sys.argv[2]); maxr=int(sys.argv[3]) if len(sys.argv)>3 else 60
        for r,c in rows(z,ss,sheets[i][1],maxr):
            print(r, {k:v for k,v in c.items() if not k.endswith('_f')})
