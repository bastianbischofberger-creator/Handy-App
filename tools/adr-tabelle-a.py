#!/usr/bin/env python3
"""Stoffliste für Chemiewehr / Gefahrgut aus der amtlichen ADR-Ausgabe erzeugen (Tabelle A, Kapitel 3.2).
Erneuern (alle 2 Jahre, neue ADR-Ausgabe): «ADR 20xx Band I» (deutsch) beim ASTRA als PDF holen, dann
   pdftotext -layout adr-band-1.pdf /tmp/adrp/adr.txt
   python3 tools/adr-tabelle-a.py "ADR 20xx (gültig ab 1.1.20xx), amtliche Fassung des Bundes"
Prüfen: Ausgabe «count mismatch 0», Stichproben (1203 Benzin 33, 1017 Chlor 265, 1005 Ammoniak 268, 1230 Methanol 336).
Danach in chemiewehr/gg.js und gefahrgut/app.js ?v= von un-liste.js erhöhen und die sw.js-Caches.
Liest linke Tabellenseiten (UN, Benennung, Klasse, Code, Verpackungsgruppe) und rechte Seiten (Gefahrnummer vor UN + Benennung)
und ordnet sie pro UN-Nummer der Reihe nach zu. Silbentrennung am Zeilenende nur aufgelöst, wenn das Wort so im ADR-Text vorkommt."""
import sys
import re,json,collections
txt=open('/tmp/adrp/adr.txt').read().split('\n')
start=next(i for i,l in enumerate(txt) if re.match(r'^0004 ',l))
end=next(i for i,l in enumerate(txt) if i>start and re.match(r'^\s*3\.2\.2\b',l))
KL=r'(1|2|3|4\.1|4\.2|4\.3|5\.1|5\.2|6\.1|6\.2|7|8|9)'
L=[];R=collections.defaultdict(list)
i=start
while i<end:
    l=txt[i]
    m=re.match(r'^(\d{4}) (\S(?:\S| (?! ))*?)\s{2,}'+KL+r'\s+(\S+)(?:\s+(I{1,3})(?=\s))?',l)
    if not m: m=re.match(r'^(\d{4}) (\S(?:\S| (?! ))*?) '+KL+r'\s{2,}(\S+)(?:\s+(I{1,3})(?=\s))?',l)
    if m:
        cp=m.start(4)-1; parts=[m.group(2).strip()]
        j=i+1
        while j<end:
            n=txt[j]
            if not n.strip():
                k=j+1
                while k<end and not txt[k].strip(): k+=1
                if k<end and k-j<=2 and not re.match(r'^\d{4} ',txt[k]) and not txt[k][:5].strip() and txt[k][5:cp].strip(): j=k; continue
                break
            if re.match(r'^\d{4} ',n) or n[:5].strip(): break
            seg=n[5:cp].strip()
            if seg: parts.append(seg)
            j+=1
        name=''
        for pt in parts: name = (name[:-1]+'¬'+pt) if name.endswith('-') else (name+' '+pt if name else pt)
        name=re.sub(r'(\w)- ([A-ZÄÖÜ])',r'\1-\2',name); name=re.sub(r'([a-zäöüß])- (?!oder\b|und\b|bzw\b|sowie\b)([a-zäöüß])',r'\1\2',name); name=re.sub(r'([A-ZÄÖÜ])- ([a-z0-9])',r'\1-\2',name)
        L.append({'un':m.group(1),'kl':m.group(3),'code':m.group(4),'vg':m.group(5) or '','name':' '.join(name.split())})
    else:
        mr=re.search(r'\s(\d{4}) (\S.*)$',l)
        if mr and mr.start(1)>60 and not re.match(r'^\d{4} ',l):
            pre=l[:mr.start(1)].rstrip(); tok=pre.split()[-1] if pre.split() else ''
            gn=tok if re.fullmatch(r'X?\d{2,3}',tok) else None
            R[mr.group(1)].append(gn)
    i+=1
WORDS=set(w.lower() for w in re.findall(r'[A-Za-zÄÖÜäöüß]{4,}',open('/tmp/adrp/adr.txt').read()))
def dehy(n):
    def f(q):
        a,b=q.group(1),q.group(2)
        if b in ('oder','und','bzw','sowie'): return a+'- '+b
        return a+b if (a+b).lower() in WORDS else a+'-'+b
    n=re.sub(r'([A-Za-zÄÖÜäöüß]+)¬([A-Za-zÄÖÜäöüß]+)',f,n)
    return n.replace('¬','-')
for e in L: e['name']=dehy(e['name'])
LU=collections.defaultdict(list)
for e in L: LU[e['un']].append(e)
print('left entries',len(L),'uns',len(LU),'right uns',len(R))
bad=[u for u in LU if len(LU[u])!=len(R.get(u,[]))]
print('count mismatch',len(bad),bad[:20])
for u in LU:
    if len(LU[u])==len(R.get(u,[])):
        for e,g in zip(LU[u],R[u]): e['gn']=g or ''
json.dump(LU,open('/tmp/adrp/lu.json','w'),ensure_ascii=False)
if len(sys.argv) > 1:
    import os
    out={u:[[e['kl'],e['vg'],e.get('gn',''),e['name']] for e in v] for u,v in sorted(LU.items())}
    f=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','web','shared','un-liste.js')
    head=open(f,encoding='utf-8').read().split('window.FWUN_LISTE')[0]
    open(f,'w',encoding='utf-8').write(head+'window.FWUN_LISTE = '+json.dumps({'stand':sys.argv[1],'n':len(out),'d':out},ensure_ascii=False,separators=(',',':'))+';\n')
    print('geschrieben', f, len(out))
