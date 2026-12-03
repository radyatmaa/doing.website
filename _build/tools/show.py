import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from xlsx_read import load, rows
z,ss,sh=load(sys.argv[1])
for spec in sys.argv[2:]:
    i,start,end,lim=(list(map(int,spec.split(':')))+[0,0,0])[:4]
    print("=== ",i,sh[i][0]); n=0
    for r,c in rows(z,ss,sh[i][1]):
        if start and r<start: continue
        if end and r>end: break
        print(r,{k:v for k,v in c.items() if not k.endswith('_f')}); n+=1
        if lim and n>=lim: break
