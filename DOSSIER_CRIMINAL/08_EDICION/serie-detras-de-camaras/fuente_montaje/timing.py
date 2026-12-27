import re, json, unicodedata
B="/home/user/docs/DOSSIER_CRIMINAL/"; V="/tmp/claude-0/s/682653726511/scratchpad/vid/"
def norm(s): 
    s=re.sub(r"\[[^\]]*\]","",s); s=s.replace("23:40","once y cuarenta de la noche")
    return re.sub(r"[^a-z0-9ñáéíóúü]","",s.lower())
def sec(t): h,m,s=t.split(":"); s,ms=s.split(","); return int(h)*3600+int(m)*60+int(s)+int(ms)/1000
out={}
files={1:"ep01_desmonetizacion",2:"ep02_palabra_prohibida",3:"ep03_verificar_un_dato",4:"ep04_prompt_sin_rostros"}
for n,f in files.items():
    md=open(B+f"03_GUIONES/serie-detras-de-camaras/{f}.md").read()
    blocks=re.findall(r"\*\*\[(\d\d:\d\d)–\d\d:\d\d\]\*\*\n🎙️(.*?)\n🎬(.*?)\n",md)
    cues=[(sec(a),sec(b),norm(c)) for a,b,c in re.findall(r"(\d\d:\d\d:\d\d,\d+) --> (\d\d:\d\d:\d\d,\d+)\n(.+?)(?:\n\n|\Z)",open(V+f"ep0{n}_borrador.srt").read(),re.S)]
    i=0; res=[]; 
    for lab,nar,vis in blocks:
        L=len(norm(nar)); acc=0; st=cues[i][0]
        while acc< L*0.97 and i<len(cues): acc+=len(cues[i][2]); i+=1
        res.append({"label":lab,"start":st,"end":cues[i-1][1],"nar":nar.strip(),"vis":vis.strip()})
    assert i==len(cues),(n,i,len(cues))
    for k in range(len(res)-1): res[k]["end"]=res[k+1]["start"]
    out[n]=res
    print(n,[round(r["end"]-r["start"],1) for r in res])
json.dump(out,open("blocks.json","w"),ensure_ascii=False,indent=1)
