"""Draws every screen on the Advofin design canvas into ../canvas. See ../README.md.

python draw.py            write the screens and canvas.json
node shot.mjs <folder>    measure them, and save pictures to <folder>
"""
import math,random,re,json,os
HERE=os.path.dirname(os.path.abspath(__file__)); OUT=os.path.join(HERE,'..','canvas')
random.seed(11)
def spark(seed,up,n=26):
    r=random.Random(seed); v=[50]
    for i in range(n): v.append(v[-1]+r.uniform(-4,4)+(1.1 if up else -1.1))
    return v
def line(v,w,h,p=2):
    a,b=min(v),max(v); s=(b-a) or 1
    return ' '.join(f"{'M' if i==0 else 'L'}{p+i*(w-2*p)/(len(v)-1):.1f} {h-p-(x-a)/s*(h-2*p):.1f}" for i,x in enumerate(v))
def sp(seed,up,c,w=64,h=26): return f'<svg width="{w}" height="{h}" viewBox="0 0 {w} {h}" aria-hidden="true" style="flex: none"><path d="{line(spark(seed,up),w,h)}" fill="none" stroke="{c}" stroke-width="1.6" stroke-linejoin="round"></path></svg>'
# daily candles: rise, pull back, turn up. Last two closes are 380.28 and 391.20
base=[338,341,339,345,350,348,355,361,358,364,371,369,377,384,381,389,396,393,401,406,403,399,401,394,389,391,385,380,383,378,376,381,379,377,382,380.28,391.20]
C=[];r=random.Random(4);o=336
for i,c in enumerate(base):
    hi=max(o,c)+r.uniform(1,4); lo=min(o,c)-r.uniform(1,4); C.append((o,hi,lo,c,r.uniform(.35,.8) if i<len(base)-1 else 1)); o=c+r.uniform(-1.2,1.2)
def candles(w,h,t,ph,right=52):
    lo,hi=326,452; y=lambda p:8+(hi-p)/(hi-lo)*(ph-8); n=len(C); step=(w-right-10)/n; s=''
    for p in (340,358,410): s+=f'<line x1="0" x2="{w-right}" y1="{y(p):.1f}" y2="{y(p):.1f}" stroke="{t["line"]}"></line><text x="{w-right+6}" y="{y(p)+4:.1f}" font-size="11" fill="{t["mute"]}">{p}</text>'
    for i,(o,H,L,c,v) in enumerate(C):
        x=8+i*step; k=t['up'] if c>=o else t['down']; b=step*.62
        s+=f'<path d="M{x+b/2:.1f} {y(H):.1f}V{y(L):.1f}" stroke="{k}"></path><rect x="{x:.1f}" y="{y(max(o,c)):.1f}" width="{b:.1f}" height="{max(1.5,abs(y(o)-y(c))):.1f}" fill="{k}"></rect><rect x="{x:.1f}" y="{h-v*(h-ph-10):.1f}" width="{b:.1f}" height="{v*(h-ph-10):.1f}" fill="{k}" opacity=".35"></rect>'
    ma=[sum(x[3] for x in C[max(0,i-9):i+1])/min(10,i+1)+(-3) for i in range(n)]
    s+='<path d="'+' '.join(f"{'M' if i==0 else 'L'}{8+i*step+2:.1f} {y(m):.1f}" for i,m in enumerate(ma))+f'" fill="none" stroke="{t["ma"]}" stroke-width="1.6"></path>'
    for p,k,l in ((428,t['up'],'Target'),(392,t['ink'],'Entry'),(374,t['down'],'Stop')):
        s+=f'<line x1="0" x2="{w-right}" y1="{y(p):.1f}" y2="{y(p):.1f}" stroke="{k}" stroke-dasharray="5 4"></line><rect x="{w-right}" y="{y(p)-9:.1f}" width="{right}" height="18" rx="3" fill="{k}"></rect><text x="{w-right/2}" y="{y(p)+4:.1f}" font-size="11" font-weight="600" text-anchor="middle" fill="{t["onsig"]}">{p}.00</text><text x="8" y="{y(p)-5:.1f}" font-size="11" fill="{k}">{l}</text>'
    return f'<svg width="{w}" height="{h}" viewBox="0 0 {w} {h}" role="img" aria-label="Daily candles for Tata Power with entry, stop and target lines" style="display: block; max-width: 100%">{s}</svg>'
W=[("RELIANCE","Reliance Industries","1,412.60",1.24,3),("TATAPOWER","Tata Power","391.20",2.87,8),("HDFCBANK","HDFC Bank","982.35",.31,5),("TCS","Tata Consultancy","3,286.00",-.68,6),("INFY","Infosys","1,498.75",-1.12,9)]
IX=[("Nifty 50","24,812.40",.42,1),("Sensex","81,236.15",.38,2),("Bank Nifty","53,104.90",-.21,4),("India VIX","13.42",-2.10,7)]
G=[("KAYNES","5,870.00",8.4),("BSE","2,744.10",6.9),("CDSL","1,618.30",5.2)]
L=[("IDEA","9.42",-6.1),("PAYTM","1,204.00",-4.8),("NYKAA","238.15",-3.9)]
CH=[(1,"Above its 200-day average","391.20 against 362.40"),(1,"Pulled back to the 20-day average","Low of 376 touched it"),(1,"Turned up on higher volume","1.6 times the 20-day average"),(1,"Stronger than Nifty 500","By 4.1% over 3 months"),(0,"Weekly trend also up","10-week average is still flat")]
pc=lambda x:f"{'+' if x>0 else '−'}{abs(x):.2f}%"
I={'search':'<circle cx="11" cy="11" r="7"></circle><path d="m20 20-4-4"></path>','back':'<path d="m15 5-7 7 7 7"></path>','star':'<path d="m12 3 2.700 5.800 6.300.7-4.700 4.300 1.300 6.200L12 16.900 6.400 20l1.300-6.200L3 9.500l6.300-.7z"></path>','markets':'<path d="M4 19V9M10 19V5M16 19v-7M21 19H3"></path>','swing':'<path d="m3 16 5-6 4 4 8-9M15 5h5v5"></path>','more':'<path d="M4 7h16M4 12h16M4 17h16"></path>','chev':'<path d="m9 6 6 6-6 6"></path>','ok':'<path d="m5 12 5 5 9-10"></path>','no':'<path d="m7 7 10 10M17 7 7 17"></path>'}
def ic(n,s=22,c='currentColor',f='none',w=1.9): return f'<svg width="{s}" height="{s}" viewBox="0 0 24 24" fill="{f}" stroke="{c}" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex: none">{I[n]}</svg>'
col=lambda t,x:t['up'] if x>0 else t['down']
def iconbtn(n,label,c,extra=''): return f'<button aria-label="{label}" style="width: 44px; height: 44px; display: grid; place-items: center; border: 0; background: none; padding: 0; color: {c}; {extra}">{ic(n)}</button>'
SAMPLE='Sample prices, for the design only.'
chk=lambda t,sep:''.join(f'<li style="display: flex; gap: 10px; padding: 9px 0; {sep}">{ic("ok" if p else "no",20,t["up"] if p else t["down"],w=2.4)}<span style="display: flex; flex-direction: column"><span style="font-weight: 500">{l}</span><span style="font-size: 13px; color: {t["mute"]}">{d}</span></span></li>' for p,l,d in CH)
I.update({'sync':'<path d="M4 11a8 8 0 0 1 14-4l2 2M20 4v5h-5M20 13a8 8 0 0 1-14 4l-2-2M4 20v-5h5"></path>','data':'<ellipse cx="12" cy="6" rx="7" ry="3"></ellipse><path d="M5 6v12c0 1.700 3 3 7 3s7-1.300 7-3V6M5 12c0 1.700 3 3 7 3s7-1.300 7-3"></path>','link':'<path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1"></path>','size':'<circle cx="12" cy="12" r="8"></circle><path d="M12 7v5l3 2"></path>','conf':'<path d="M5 7h8M17 7h2M5 17h2M11 17h8"></path><circle cx="15" cy="7" r="2"></circle><circle cx="9" cy="17" r="2"></circle>','sun':'<circle cx="12" cy="12" r="4"></circle><path d="M12 3v2M12 19v2M3 12h2M19 12h2M6 6l1 1M17 17l1 1M18 6l-1 1M7 17l-1 1"></path>','file':'<path d="M6 3h8l4 4v14H6zM14 3v4h4"></path>'})
HT=json.load(open(HERE+'/heights.json')) if os.path.exists(HERE+'/heights.json') else {}
U=dict(light=dict(up='#0a7544',down='#b93329',onsig='#ffffff'),dark=dict(up='#3fd08f',down='#ff8080',onsig='#101214'))
def T(key,name,font,mode,r,**k): 
    t=dict(U[mode],key=key,name=name,font=font,mode=mode,r=r,**k); t['ma']=t['mute']; t['p']=name+('' if mode=='light' else 'Dark'); t['s']=t['p']+'Stock2.dc.html'; t['m']=t['p']+'Home2.dc.html'; return t
TH=[
 [T('night','Night','Geist','light',18,bg='#f5f5f3',panel='#ffffff',ink='#15171a',mute='#5b6068',line='#e3e3df',acc='#15171a',onacc='#ffffff',soft='#ebebe7'),
  T('night','Night','Geist','dark',18,bg='#0f1012',panel='#1a1c1f',ink='#f3f3f0',mute='#a0a4aa',line='#2c2f33',acc='#f3f3f0',onacc='#0f1012',soft='#26292d')],
 [T('brief','Briefing','Figtree','light',20,bg='#eef2f1',panel='#ffffff',ink='#10292d',mute='#4c6063',line='#dde5e4',acc='#0f4c55',onacc='#ffffff',soft='#d9e8e6',field='#0f4c55',fsoft='#bfe0dd'),
  T('brief','Briefing','Figtree','dark',20,bg='#0c1719',panel='#142326',ink='#e9f2f1',mute='#9db3b4',line='#24373a',acc='#8fd3cd',onacc='#0c1719',soft='#1f3539',field='#134a52',fsoft='#c2e2df')],
 [T('open','Open','Hanken Grotesk','light',12,bg='#ffffff',panel='#ffffff',ink='#111318',mute='#5d636e',line='#eceef1',acc='#2146d0',onacc='#ffffff',soft='#f1f3f6'),
  T('open','Open','Hanken Grotesk','dark',12,bg='#0b0d12',panel='#0b0d12',ink='#f2f4f8',mute='#9aa1ae',line='#20242d',acc='#9db4ff',onacc='#0b0d12',soft='#191d26')],
 [T('tiles','Tiles','Red Hat Display','light',10,bg='#e9ebee',panel='#ffffff',ink='#14181f',mute='#555d68',line='#dcdfe4',acc='#14181f',onacc='#ffffff',soft='#eef0f3'),
  T('tiles','Tiles','Red Hat Display','dark',10,bg='#0a0c10',panel='#171b22',ink='#f1f4f8',mute='#a2aab6',line='#272d37',acc='#f1f4f8',onacc='#0a0c10',soft='#232933')],
 [T('first','Marigold','Plus Jakarta Sans','light',24,bg='#f4f4f1',panel='#ffffff',ink='#1b1a17',mute='#5f5d56',line='#e6e5df',acc='#ffcf33',onacc='#1b1a17',soft='#ecebe5'),
  T('first','Marigold','Plus Jakarta Sans','dark',24,bg='#141310',panel='#201f1b',ink='#f5f3ea',mute='#aeaa9d',line='#33312a',acc='#ffcf33',onacc='#1b1a17',soft='#2d2b25')],
 [T('mix','Mix','Geist','light',18,bg='#f5f5f3',panel='#ffffff',ink='#15171a',mute='#5b6068',line='#e3e3df',acc='#15171a',onacc='#ffffff',soft='#ebebe7'),
  T('mix','Mix','Geist','dark',18,bg='#0f1012',panel='#1a1c1f',ink='#f3f3f0',mute='#a0a4aa',line='#2c2f33',acc='#f3f3f0',onacc='#0f1012',soft='#26292d')]]
TH=TH[-1:]+TH[:-1]
# The chosen style: Mix with a quiet card, not a yellow block, for what needs you.
# `key` picks the layout, `page` the canvas page.
for p in TH:
    for t in p: t['page']=t['key']
FINAL=[]
for m in TH[0]:
    t=dict(m,name='Final',page='final',hint=('#fbf4dd','#7d5600') if m['mode']=='light' else ('#26231b','#e9c46a')); t['p']='Final'+('' if t['mode']=='light' else 'Dark'); t['s']=t['p']+'Stock2.dc.html'; t['m']=t['p']+'Home2.dc.html'; FINAL.append(t)
TH=[FINAL]+TH
NOTE={"TATAPOWER":"Pullback entry is open","RELIANCE":"Forming, needs a close above 1,420","HDFCBANK":"No setup","TCS":"Below its 50-day average","INFY":"Below its 50-day average"}
WS=[W[1],W[0]]+W[2:]
arr=lambda x:f"{'▲' if x>0 else '▼'} {abs(x):.2f}%"
def box(t,inner,pad=18,extra='',field=False):
    k=t['key']
    if k=='open' and not field: return f'<section style="margin: 30px 22px 0; {extra}">{inner}</section>'
    g=8 if k=='tiles' else 16; bg=t['panel']; c=t['ink']
    if field: bg,c=(t['acc'],t['onacc']) if k=='first' else ((t['soft'],t['ink']) if k=='open' else (t['panel'],t['ink']))
    m=6 if k=='tiles' else 12
    return f'<section style="margin: {m}px {g}px 0; padding: {pad}px; border-radius: {t["r"]}px; background: {bg}; color: {c}; {extra}">{inner}</section>'
def h2(t,x,r=''): return f'<div style="display: flex; justify-content: space-between; align-items: baseline; gap: 12px"><h2 style="margin: 0; font-size: {22 if t["key"]=="open" else 18}px; font-weight: {700 if t["key"] in ("tiles","first") else 600}; line-height: 1.25">{x}</h2><span style="font-size: 13px; color: {t["mute"]}; white-space: nowrap">{r}</span></div>'
def filt(t):
    s=''
    for i,x in enumerate(('All','Watching 2','Researching 1','Ready 1','Rejected 1')):
        s+=f'<button type="button" style="flex: none; min-height: 44px; padding: 0 2px; border: 0; background: none"><span style="display: block; padding: 7px 11px; border-radius: {min(t["r"],16)}px; font-size: 13px; font-weight: 600; white-space: nowrap; background: {t["acc"] if i==0 else (t["panel"] if t["key"]=="tiles" else t["soft"])}; color: {t["onacc"] if i==0 else t["mute"]}">{x}</span></button>'
    return f'<div role="group" aria-label="Filter by group" style="display: flex; gap: 2px; margin: 6px 0 4px -2px; overflow-x: auto; scrollbar-width: none">{s}</div>'
def rowlink(t,n,f,note,v,x,k,spk=True,hot=False,href=None):
    return f'<a href="{href or t["s"]}" style="display: flex; align-items: center; gap: 12px; min-height: 64px; text-decoration: none; color: {t["ink"]}"><span style="flex: 1; min-width: 0; display: flex; flex-direction: column"><span style="font-weight: 600; font-size: 16px">{f}</span><span style="font-size: 13px; line-height: 1.35; color: {t["ink"] if hot else t["mute"]}; font-weight: {600 if hot else 400}">{note}</span></span>{sp(k+20,x>0,col(t,x),56,28) if spk else ""}<span style="flex: none; width: 76px; display: flex; flex-direction: column; text-align: right"><span style="font-weight: 600; font-size: 16px">{v}</span>{chg(t,x)}</span></a>'
def chg(t,x):
    if t['key']!='mix': return f'<span style="font-size: 13px; font-weight: 500; color: {col(t,x)}">{pc(x)}</span>'
    return f'<span style="align-self: flex-end; margin-top: 2px; padding: 1px 7px; border-radius: 7px; font-size: 13px; font-weight: 600; color: {t["ink"]}; background: {mix(t["up"] if x>0 else t["down"],t["panel"],.10+min(abs(x),3)/3*.28)}">{pc(x)}</span>'
def mix(a,b,p):
    A,B=[[int(z[i:i+2],16) for i in (1,3,5)] for z in (a,b)]; return '#'+''.join(f'{round(u*p+v*(1-p)):02x}' for u,v in zip(A,B))
def tile(t,n,f,note,v,x,big=False):
    p=.10+min(abs(x),3)/3*(.24 if t['mode']=='light' else .30); bg=mix(t['up'] if x>0 else t['down'],t['panel'],p)
    return f'<a href="{t["s"]}" style="grid-column: span {2 if big else 1}; display: flex; flex-direction: column; min-height: {118 if big else 128}px; box-sizing: border-box; padding: 14px; border-radius: {t["r"]}px; background: {bg}; color: {t["ink"]}; text-decoration: none"><span style="font-weight: 700; font-size: 15px">{f}</span><span style="font-size: 13px; line-height: 1.35">{note}</span><span style="margin-top: auto; display: flex; justify-content: space-between; align-items: baseline; gap: 8px; flex-wrap: wrap"><span style="font-size: {28 if big else 20}px; font-weight: 700; line-height: 1.2">{pc(x)}</span><span style="font-size: 14px; font-weight: 500">{v}</span></span></a>'
def watch(t):
    k=t['key']
    if k=='tiles': return f'<section aria-label="Watchlist" style="margin: 6px 8px 0"><div style="padding: 12px 6px 0">{h2(t,"Your stocks","Stronger colour, bigger move")}{filt(t)}</div><div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px">'+''.join(tile(t,n,f,NOTE[n],v,x,i==0) for i,(n,f,v,x,_) in enumerate(WS))+'</div></section>'
    rows=''.join(rowlink(t,n,f,NOTE[n],v,x,kk,k!='first',n=='TATAPOWER') for n,f,v,x,kk in WS)
    return box(t,h2(t,'Your stocks')+filt(t)+rows,18)
def breadth(t):
    k=t['key']; bar=f'<div style="display: flex; gap: 3px; height: {26 if k=="tiles" else 10}px; margin: 12px 0 8px"><span style="width: 60%; border-radius: 5px; background: {t["up"]}"></span><span style="flex: 1; border-radius: 5px; background: {t["down"]}"></span></div>'
    return box(t,h2(t,'6 in 10 stocks rose','NSE')+bar+f'<p style="margin: 0; font-size: 14px; color: {t["mute"]}">1,412 up, 934 down, 74 flat</p>')
def mvs(t,l): return ''.join(f'<div style="display: flex; justify-content: space-between; min-height: 34px; align-items: center; font-size: 14px"><span style="font-weight: 500">{n}</span><span style="color: {col(t,x)}; font-weight: 600">{"+" if x>0 else "−"}{abs(x):.1f}%</span></div>' for n,v,x in l)
def movers(t): return box(t,h2(t,'Biggest moves','Last session')+f'<div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 28px; margin-top: 8px"><div>{mvs(t,G)}</div><div>{mvs(t,L)}</div></div>')
def ixgrid(t,c,sc,colour=True,cols=2): return f'<div style="display: grid; grid-template-columns: repeat({cols}, minmax(0, 1fr)); gap: 14px 18px">'+''.join(f'<div><div style="font-size: 13px; color: {sc}">{n}</div><div style="font-size: 17px; font-weight: 600; color: {c}">{v}</div><div style="font-size: 14px; font-weight: 500; color: {col(t,x) if colour else c}">{arr(x)}</div></div>' for n,v,x,_ in IX)+'</div>'
def words(t,size,c,sc): return f'<h1 style="margin: 0; font-size: {size}px; font-weight: {700 if t["key"] in ("tiles","first") else 600}; line-height: 1.16; letter-spacing: -0.015em; text-wrap: balance; color: {c}">Nifty rose 0.42%, and more stocks rose than fell.</h1><p style="margin: 8px 0 0; font-size: 15px; color: {sc}">Banks slipped a little. {"" if t["key"]=="mix" else "One of your stocks has an entry open."}</p>'
v0=[x+(4*math.sin(i/6)) for i,x in enumerate(spark(1,True,60))]
def area(t,w,h):
    p=line(v0,w,h,4); return f'<svg viewBox="0 0 {w} {h}" role="img" aria-label="Nifty 50 over three months, rising" style="display: block; width: 100%; height: auto"><path d="{p} L{w-4} {h} L4 {h}Z" fill="{t["up"]}" opacity=".12"></path><path d="{p}" fill="none" stroke="{t["up"]}" stroke-width="2.2" stroke-linejoin="round"></path></svg>'
DATE='Thu 24 Dec, after the close'
def top(t,label,c=None,right=''): return f'<header style="display: flex; align-items: center; justify-content: space-between; padding: 8px 6px 0 {22 if t["key"]=="open" else 20}px; min-height: 48px"><span style="font-size: 14px; color: {c or t["mute"]}">{label}</span>{right or iconbtn("search","Search stocks",c or t["ink"])}</header>'
def ask(t):
    if 'hint' in t:
        bg,c=t['hint']
        return f'<a href="{t["s"]}" style="display: flex; align-items: center; gap: 12px; margin: 12px 16px 0; padding: 14px 14px 14px 18px; border-radius: {t["r"]}px; background: {bg}; color: {t["ink"]}; text-decoration: none"><span style="flex: 1; min-width: 0"><span style="display: block; font-size: 13px; font-weight: 600; color: {c}">Tata Power needs you</span><span style="display: block; margin-top: 3px; font-size: 16px; font-weight: 600; line-height: 1.35">Pullback entry is open. Buy near ₹392, get out below ₹374.</span></span>{ic("chev",20,c)}</a>'
    return f'<section style="margin: 12px 16px 0; padding: 18px; border-radius: 18px; background: #ffcf33; color: #1b1a17"><h2 style="margin: 0; font-size: 14px; font-weight: 600">One thing needs you: Tata Power</h2><p style="margin: 6px 0 0; font-size: 20px; font-weight: 600; line-height: 1.28; letter-spacing: -0.01em; text-wrap: balance">Pullback entry is open. Buy near ₹392, get out below ₹374.</p><a href="{t["s"]}" style="display: inline-flex; align-items: center; min-height: 44px; margin-top: 12px; padding: 0 18px; border-radius: 22px; background: #1b1a17; color: #ffffff; font-weight: 600; text-decoration: none">See the plan</a></section>'
def hero(t,desk=False):
    k=t['key']
    if k in('night','mix'): return f'<div style="padding: 0 20px">{words(t,25,t["ink"],t["mute"])}<div style="display: flex; align-items: baseline; gap: 10px; margin-top: 18px"><span style="font-size: 14px; color: {t["mute"]}">Nifty 50</span><span style="font-size: 26px; font-weight: 600">24,812.40</span><span style="font-weight: 600; color: {t["up"]}">+0.42%</span></div></div>{area(t,390,120)}<div style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; padding: 12px 16px 0">'+''.join(f'<div style="padding: 10px 12px; border-radius: 14px; background: {t["panel"]}"><div style="font-size: 13px; color: {t["mute"]}">{n}</div><div style="font-weight: 600; color: {col(t,x)}">{pc(x)}</div></div>' for n,_,x,_k in IX[1:])+'</div>'+(ask(t) if k=='mix' else '')
    if k=='brief': return f'<div style="background: {t["field"]}; color: #ffffff; padding: 0 0 24px; border-radius: 0 0 28px 28px">{"" if desk else top(t,DATE,t["fsoft"],iconbtn("search","Search stocks","#ffffff"))}<div style="padding: {24 if desk else 4}px 20px 0">{words(t,29,"#ffffff",t["fsoft"])}<div style="height: 18px"></div>{ixgrid(t,"#ffffff",t["fsoft"],False)}</div></div>'
    if k=='open': return f'<div style="padding: 10px 22px 0">{words(t,34,t["ink"],t["mute"])}<div style="height: 24px"></div>{ixgrid(t,t["ink"],t["mute"])}</div>'
    if k=='tiles': return f'<div style="margin: 0 8px; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px"><div style="grid-column: span 2; padding: 18px; border-radius: 10px; background: {t["acc"]}">{words(t,24,t["onacc"],t["onacc"])}</div>'+''.join(f'<div style="padding: 12px 14px; border-radius: 10px; background: {t["panel"]}"><div style="font-size: 13px; color: {t["mute"]}">{n}</div><div style="font-size: 18px; font-weight: 700">{v}</div><div style="font-size: 14px; font-weight: 600; color: {col(t,x)}">{arr(x)}</div></div>' for n,v,x,_ in IX)+'</div>'
    return f'<div style="padding: 2px 20px 4px"><h1 style="margin: 0; font-size: 28px; font-weight: 700; line-height: 1.2; letter-spacing: -0.02em">One thing needs you</h1></div>'+box(t,f'<div style="display: flex; justify-content: space-between; font-size: 14px; font-weight: 600"><span>Tata Power</span><span>391.20, +2.87%</span></div><p style="margin: 10px 0 0; font-size: 23px; font-weight: 700; line-height: 1.22; letter-spacing: -0.01em">A pullback entry is open. Buy near ₹392, get out below ₹374.</p><a href="{t["s"]}" style="display: inline-flex; align-items: center; min-height: 44px; margin-top: 14px; padding: 0 18px; border-radius: 22px; background: {t["onacc"]}; color: #ffffff; font-weight: 600; text-decoration: none">See the plan</a>',20,'',True)+box(t,f'<h2 style="margin: 0 0 14px; font-size: 18px; font-weight: 700; line-height: 1.3">Nifty rose 0.42%, and more stocks rose than fell</h2>{ixgrid(t,t["ink"],t["mute"])}',20)
def foot(t,x=SAMPLE): return f'<p style="margin: 16px 22px; font-size: 12px; color: {t["mute"]}">{x}</p>'
def nav2(t,act):
    k=t['key']; s=''
    for n,l,h in (('markets','Markets','Home2'),('swing','Swing','Swing2'),('more','More','More2')):
        on=n==act; pill=k in('brief','first'); hot=t['onacc'] if (k=='first' or (k=='tiles')) and on else (t['acc'] if on else t['mute'])
        ico=f'<span style="display: grid; place-items: center; width: 56px; height: 28px; border-radius: 14px; background: {(t["acc"] if k=="first" else t["soft"]) if on and pill else "transparent"}">{ic(n)}</span>' if pill else ic(n)
        lab=t['ink'] if k=='first' and on else hot
        s+=f'<a href="{t["p"]}{h}.dc.html" {"aria-current=\"page\"" if on else ""} style="flex: 1; min-height: 56px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; border-radius: {t["r"] if k=="tiles" else 0}px; background: {t["acc"] if k=="tiles" and on else "transparent"}; font-size: 12px; font-weight: {600 if on else 500}; color: {hot}; text-decoration: none">{ico}<span style="color: {lab}">{l}</span></a>'
    st={'open':f'border-top: 1px solid {t["line"]}; padding: 4px 8px 10px','tiles':f'background: {t["panel"]}; padding: 6px 8px 10px; gap: 6px'}.get(k,f'background: {t["panel"]}; padding: 4px 8px 10px')
    return f'<nav aria-label="Main" style="display: flex; margin-top: auto; {st}">{s}</nav>'
def tf(t): return '<div role="group" aria-label="Timeframe" style="display: flex; gap: 2px">'+''.join(f'<button type="button" style="flex: 1; min-height: 44px; border: 0; padding: 0; border-radius: {min(t["r"],22)}px; background: {t["acc"] if x=="1D" else "transparent"}; color: {t["onacc"] if x=="1D" else t["mute"]}; font-size: 14px; font-weight: 600">{x}</button>' for x in ('5m','15m','1h','1D','1W','1M'))+'</div>'
def chart(t,w=390,h=300):
    s=candles(w,h,t,h-62); s=re.sub(r'<svg width="\d+" height="\d+"','<svg',s,count=1).replace('display: block; max-width: 100%','display: block; width: 100%; height: auto',1); return s
def plan(t):
    k=t['key']; st=(('Buy','277 shares near ₹392','Costs about ₹1,08,584'),('Get out','Below ₹374','You would lose about ₹4,986, 1% of your capital'),('Aim for','₹428, then ₹446','Gains of 2 and 3 times the risk'))
    if k in('open','mix'): return box(t,f'<h2 style="margin: 0 0 10px; font-size: 14px; font-weight: 600; color: {t["mute"]}">If you take it</h2><p style="margin: 0; font-size: {25 if k=="open" else 22}px; font-weight: 600; line-height: 1.3; letter-spacing: -0.01em">Buy 277 shares near ₹392. Get out below <span style="color: {t["down"]}">₹374</span>. Aim for <span style="color: {t["up"]}">₹428</span>, then ₹446.</p><p style="margin: 12px 0 0; color: {t["mute"]}">Costs about ₹1,08,584. You would lose about ₹4,986 if stopped, 1% of your capital.</p>')
    if k=='tiles':
        c=[t['panel'],mix(t['down'],t['panel'],.22),mix(t['up'],t['panel'],.22)]
        return '<section aria-label="If you take it" style="margin: 6px 8px 0; display: grid; gap: 6px">'+''.join(f'<div style="display: flex; justify-content: space-between; align-items: center; gap: 14px; padding: 14px 16px; border-radius: 10px; background: {b}"><span style="flex: none; font-size: 15px; font-weight: 600">{a}</span><span style="text-align: right"><span style="display: block; font-size: 19px; font-weight: 700; line-height: 1.25">{x}</span><span style="font-size: 13px">{y}</span></span></div>' for (a,x,y),b in zip(st,c))+'</section>'
    if k=='first': return box(t,f'<h2 style="margin: 0 0 6px; font-size: 18px; font-weight: 700">If you take it</h2>'+''.join(f'<div style="display: flex; gap: 12px; padding: 7px 0"><span style="flex: none; width: 70px; font-weight: 700">{a}</span><span style="flex: 1"><span style="font-weight: 700">{x}</span><span style="display: block; font-size: 14px">{y}</span></span></div>' for a,x,y in st),20,'',True)
    return box(t,h2(t,'If you take it')+'<div style="height: 6px"></div>'+''.join(f'<div style="display: flex; gap: 12px; padding: 7px 0"><span style="flex: none; width: 70px; color: {t["mute"]}">{a}</span><span style="flex: 1"><span style="font-weight: 600; font-size: 16px; color: {[t["ink"],t["down"],t["up"]][i]}">{x}</span><span style="display: block; font-size: 14px; color: {t["mute"]}">{y}</span></span></div>' for i,(a,x,y) in enumerate(st)))
def why(t): return box(t,h2(t,'Why')+f'<ul style="margin: 4px 0 0; padding: 0; list-style: none">{chk(t,"")}</ul>')
def mine(t,s=''):
    i=t['p']+s
    return box(t,h2(t,'Your notes')+f'<label for="g{i}" style="display: block; margin-top: 12px; font-size: 13px; color: {t["mute"]}">Group</label><select id="g{i}" style="width: 100%; min-height: 44px; margin-top: 4px; padding: 0 12px; box-sizing: border-box; border: 1px solid {t["mute"]}; border-radius: {min(t["r"],12)}px; background: {t["panel"]}; color: {t["ink"]}; font: inherit; font-weight: 600"><option>Ready to plan</option><option>Watching</option><option>Researching</option><option>Rejected</option></select><label for="n{i}" style="display: block; margin-top: 12px; font-size: 13px; color: {t["mute"]}">Note</label><textarea id="n{i}" rows="2" style="width: 100%; margin-top: 4px; padding: 10px 12px; box-sizing: border-box; border: 1px solid {t["mute"]}; border-radius: {min(t["r"],12)}px; background: {t["panel"]}; color: {t["ink"]}; font: inherit; resize: none">Waiting for the pullback to end. Results are in late January.</textarea>')
def shead(t,back=True):
    k=t['key']; f=k=='brief'; c='#ffffff' if f else t['ink']; m=t['fsoft'] if f else t['mute']
    sc=t['acc'] if k=='open' else c
    b=f'<a href="{t["m"]}" aria-label="Back to Markets" style="width: 44px; height: 44px; display: grid; place-items: center; color: {c}">{ic("back")}</a>' if back else '<span style="width: 14px"></span>'
    bar=f'<div style="display: flex; align-items: center; padding: 6px 6px 0">{b}<span style="flex: 1; font-size: 14px; color: {m}">NSE: TATAPOWER</span><button type="button" aria-label="Remove from watchlist" style="width: 44px; height: 44px; display: grid; place-items: center; border: 0; background: none; padding: 0">{ic("star",22,sc,sc)}</button></div>'
    chg=f'<span style="font-size: 16px; font-weight: 600; color: {"#ffffff" if f else t["up"]}">{"▲ 2.87%" if f else "+2.87%"}</span>'
    big=(40 if k in('night','open','mix') else 32)
    say=f'<p style="margin: 12px 0 0; font-size: 19px; font-weight: 600; line-height: 1.3; color: {c}">A pullback entry is open. 4 of 5 checks agree.</p>'
    body=f'<div style="padding: 0 {22 if k=="open" else 20}px"><h1 style="margin: 0; font-size: 19px; font-weight: 600; line-height: 1.3">Tata Power</h1><div style="display: flex; align-items: baseline; gap: 10px"><span style="font-size: {big}px; font-weight: {700 if k in ("tiles","first") else 600}; letter-spacing: -0.02em; line-height: 1.2">₹391.20</span>{chg}</div><p style="margin: 0; font-size: 13px; color: {m}">Close of Thu 24 Dec</p>{say}</div>'
    return (f'<div style="background: {t["field"]}; color: #ffffff; padding-bottom: 22px; border-radius: 0 0 28px 28px">' if f else '<div style="padding-bottom: 4px">')+bar+body+'</div>'
def chartbox(t,w=390,h=300):
    if t['key'] in('night','open','mix'): return f'<div style="margin-top: 12px">{chart(t,w,h)}</div><div style="margin: 10px 16px 0">{tf(t)}</div>'
    g=8 if t['key']=='tiles' else 16
    return f'<section aria-label="Chart" style="margin: 12px {g}px 0; padding: 8px 0; border-radius: {t["r"]}px; background: {t["panel"]}"><div style="padding: 0 10px 6px">{tf(t)}</div>{chart(t,w-2*g,h)}</section>'
SC=[('Trend pullback',6,'Uptrend intact, resting near its 20-day average'),('Breakout hunter',3,'Closed above its 20-day high on strong volume'),('Momentum leaders',11,'Beating the market over 3 months'),('Reversal candidates',2,'Oversold, then a confirmed turn'),('Positional trend',9,'Steady trend with strong trading')]
RS=[("TATAPOWER","Tata Power","Touched its 20-day average, volume 1.6 times normal","391.20",2.87,8,82),("KAYNES","Cummins India","Resting on its 20-day average for 3 days","3,912.00",.94,3,78),("X","Bharat Electronics","Turned up today, a little ahead of the market","402.65",1.35,5,74),("Y","Trent","Pullback of 6%, volume still light","5,120.00",-.42,6,66)]
def title(t,x,sub): return f'<div style="padding: 0 {22 if t["key"]=="open" else 20}px 4px"><h1 style="margin: 0; font-size: {34 if t["key"]=="open" else 28}px; font-weight: {700 if t["key"] in ("tiles","first") else 600}; letter-spacing: -0.015em; line-height: 1.2; text-wrap: balance">{x}</h1><p style="margin: 6px 0 0; color: {t["mute"]}">{sub}</p></div>'
def ttl(t,x,sub):
    if t['key']!='brief': return top(t,DATE)+title(t,x,sub)
    q=dict(t,mute=t['fsoft']); return f'<div style="background: {t["field"]}; color: #ffffff; padding-bottom: 22px; border-radius: 0 0 28px 28px">{top(t,DATE,t["fsoft"],iconbtn("search","Search stocks","#ffffff"))}{title(q,x,sub)}</div>'
def scan(t):
    k=t['key']; s=''
    for i,(n,c,d) in enumerate(SC[:4]):
        on=i==0; bg=t['acc'] if on else (t['soft'] if k=='open' else t['panel']); co=t['onacc'] if on else t['ink']; m=t['onacc'] if on else t['mute']
        s+=f'<button type="button" aria-pressed="{"true" if on else "false"}" style="display: flex; flex-direction: column; text-align: left; gap: 2px; padding: 14px; border: 0; border-radius: {min(t["r"],18)}px; background: {bg}; color: {co}"><span style="font-size: 26px; font-weight: 700; line-height: 1.1">{c}</span><span style="font-size: 15px; font-weight: 600">{n}</span><span style="font-size: 13px; line-height: 1.35; color: {m}">{d}</span></button>'
    g={'open':22,'tiles':8}.get(k,16); gap=6 if k=='tiles' else 10
    return f'<div role="group" aria-label="Scanners" style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: {gap}px; margin: 16px {g}px 0">{s}</div><div style="display: flex; justify-content: space-between; margin: 0 {g}px"><button type="button" style="min-height: 44px; border: 0; background: none; padding: 0; color: {t["ink"]}; font-size: 14px; font-weight: 600; text-decoration: underline; text-underline-offset: 4px">All 7 scanners</button><button type="button" style="min-height: 44px; border: 0; background: none; padding: 0; color: {t["ink"]}; font-size: 14px; font-weight: 600; text-decoration: underline; text-underline-offset: 4px">Make your own</button></div>'
def res(t):
    seg='<div role="group" aria-label="Where to look" style="display: flex; gap: 2px; margin: 12px 0 6px; padding: 3px; border-radius: %dpx; background: %s">'%(min(t['r'],16),t['soft'])+''.join(f'<button type="button" style="flex: 1; min-height: 44px; border: 0; padding: 0; border-radius: {min(t["r"],13)}px; font-size: 14px; font-weight: 600; background: {t["panel"] if i==1 else "transparent"}; color: {t["ink"] if i==1 else t["mute"]}">{x}</button>' for i,x in enumerate(('My stocks','NSE','BSE')))+'</div>'
    rows=''.join(f'<a href="{t["s"]}" style="display: flex; align-items: center; gap: 12px; padding: 11px 0; text-decoration: none; color: {t["ink"]}"><span aria-label="Score {sc} of 100" style="flex: none; width: 40px; height: 40px; border-radius: {min(t["r"],20)}px; display: grid; place-items: center; font-weight: 700; font-size: 15px; background: {t["soft"]}">{sc}</span><span style="flex: 1; min-width: 0; display: flex; flex-direction: column"><span style="font-weight: 600; font-size: 16px">{f}</span><span style="font-size: 13px; line-height: 1.35; color: {t["mute"]}">{d}</span></span><span style="flex: none; width: 72px; display: flex; flex-direction: column; text-align: right"><span style="font-weight: 600">{v}</span>{chg(t,x)}</span></a>' for n,f,d,v,x,_,sc in RS)
    return box(t,h2(t,'Trend pullback','6 matches in 2,420')+seg+rows+f'<button type="button" style="width: 100%; min-height: 44px; border: 0; background: none; padding: 0; color: {t["ink"]}; font-size: 14px; font-weight: 600; text-decoration: underline; text-underline-offset: 4px">Show all 6</button><button type="button" style="width: 100%; min-height: 48px; margin-top: 8px; border: 0; border-radius: {min(t["r"],24)}px; background: {t["acc"]}; color: {t["onacc"]}; font-size: 15px; font-weight: 600">Run again</button><p style="margin: 8px 0 0; font-size: 13px; color: {t["mute"]}; text-align: center">Last run today, 8:42 pm</p>')
MO=[('Your data',[('sync','Your devices','Up to date, 8:40 pm'),('data','Data and jobs','Last night: added 1 day'),('link','Price source','End of day. No broker connected')]),('Your rules',[('size','Risk and sizing','₹5,00,000, 1% risk per trade'),('conf','Config','Version 3, saved 25 Dec')]),('This app',[('sun','Appearance','Follows your phone'),('file','Backup and restore','Export or import a file')])]
def more(t):
    s=''
    for h,items in MO:
        s+=box(t,f'<h2 style="margin: 0 0 4px; font-size: 14px; font-weight: 600; color: {t["mute"]}">{h}</h2>'+''.join(f'<button type="button" style="width: 100%; min-height: 62px; display: flex; align-items: center; gap: 14px; border: 0; background: none; padding: 0; color: {t["ink"]}; text-align: left"><span style="flex: none; width: 40px; height: 40px; border-radius: {min(t["r"],14)}px; display: grid; place-items: center; background: {t["acc"] if t["key"]=="first" else t["soft"]}; color: {t["onacc"] if t["key"]=="first" else t["ink"]}">{ic(i,20)}</span><span style="flex: 1; display: flex; flex-direction: column"><span style="font-size: 16px; font-weight: 600">{n}</span><span style="font-size: 14px; color: {t["mute"]}">{d}</span></span>{ic("chev",20,t["mute"])}</button>' for i,n,d in items),16)
    return s
def out(f,ttl_,t,body,w=390,desk=False):
    h=HT.get(f); fam=t['font']; W_=f'width: 100%; min-height: {h or 860}px' if desk else f'width: 390px; height: {str(h)+"px" if h else "auto"}; overflow: hidden'
    open(f'{OUT}/{f}','w',encoding='utf8',newline='\n').write(f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>{ttl_}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family={fam.replace(' ','+')}:wght@400;500;600;700&display=swap">
<style>
body{{margin:0}}
a{{color:{t['ink']}}}a:hover{{color:{t['mute']}}}
button{{font-family:inherit;cursor:pointer}}
</style>
</helmet>
<div style="{W_}; box-sizing: border-box; display: flex; flex-direction: column; background: {t['bg']}; color: {t['ink']}; font-family: '{fam}', system-ui, sans-serif; font-size: 15px; line-height: 1.4; font-variant-numeric: tabular-nums; color-scheme: {t['mode']}">
{body}
</div>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{{"$preview":{{"width":{w},"height":{h or 860}}}}}'>
class Component extends DCLogic {{
renderVals() {{ return {{}}; }}
}}
</script>
</body>
</html>
'''); return h or 860
def desktop(t):
    n=''.join(f'<a href="{t["p"]}{h}.dc.html" style="display: inline-flex; align-items: center; min-height: 44px; padding: 0 14px; border-radius: {min(t["r"],22)}px; text-decoration: none; font-weight: 600; background: {t["acc"] if i==0 else "transparent"}; color: {t["onacc"] if i==0 else t["mute"]}">{l}</a>' for i,(l,h) in enumerate((('Markets','Home2'),('Swing','Swing2'),('More','More2'))))
    bar=f'<header style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 10px 24px"><span style="font-size: 19px; font-weight: 700; margin-right: 18px">Advofin</span><nav aria-label="Main" style="display: flex; gap: 4px">{n}</nav><label for="q{t["p"]}" style="position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%)">Search stocks</label><input id="q{t["p"]}" type="search" placeholder="Search NSE and BSE stocks" style="flex: 1 1 220px; max-width: 420px; min-height: 44px; margin-left: auto; box-sizing: border-box; padding: 0 16px; border: 1px solid {t["mute"]}; border-radius: {min(t["r"],22)}px; background: {t["panel"]}; color: {t["ink"]}; font: inherit"></header>'
    left=(hero(t,True) if t['key'] not in('night','mix') else hero(t).replace('viewBox="0 0 390 120"','viewBox="0 0 390 120"'))
    if t['key']=='brief': left=left.replace('border-radius: 0 0 28px 28px','border-radius: 20px; margin: 0 16px')
    sh=shead(t,False)
    if t['key']=='brief': sh=sh.replace('border-radius: 0 0 28px 28px','border-radius: 20px; margin: 0 16px')
    return bar+f'<main style="display: flex; flex-wrap: wrap; align-items: flex-start; gap: 8px; max-width: 1480px; width: 100%; margin: 0 auto; box-sizing: border-box; padding: 6px 8px 0"><div style="flex: 1 1 370px; min-width: 0; max-width: 100%">{left}{watch(t)}{breadth(t)}</div><div style="flex: 2.1 1 600px; min-width: 0">{sh}{chartbox(t,820,360)}<div style="display: flex; flex-wrap: wrap; align-items: flex-start"><div style="flex: 1 1 320px; min-width: 0">{plan(t)}{mine(t,"D")}</div><div style="flex: 1 1 320px; min-width: 0">{why(t)}</div></div></div></main>'+foot(t)
# Only the generated boards (*2.dc.html) are replaced; anything else on the canvas stays.
idx=json.load(open(OUT+'/canvas.json',encoding='utf8'))
mine_=[a['page'] for a,_ in TH]+['compare','round1']
idx['pages']=[{"id":a['page'],"name":a['name']} for a,_ in TH]+[{"id":"compare","name":"Compare"},{"id":"round1","name":"Round 1"}]+[p for p in idx['pages'] if p['id'] not in mine_]
idx['launch']={"view":"canvas","page":"final"}
idx['boards']={f:b for f,b in idx['boards'].items() if not f.endswith('2.dc.html')}
idx['order']=[f for f in idx['order'] if not f.endswith('2.dc.html')]
B,N,O=idx['boards'],idx['notes'],idx['order']
def add(f,x,y,w,h,ti,pg,**k): B[f]={"x":x,"y":y,"w":w,"h":h,"title":ti,"page":pg,"is_interactive":True,**k}; O.append(f)
DESC={'mix':'Chosen, then toned down: see Final. Night, with one yellow block for what needs you, the plan as a sentence, and stronger colour for bigger moves.','night':'Clean panels, one big line on top. Colour only for up and down.','brief':'A teal field says what happened, white cards hold the detail.','open':'No boxes and no lines at all. Large type and space do the work.','tiles':'Each stock is a tile, and stronger colour means a bigger move.','first':'What needs you comes first, in yellow. The market comes after.'}
FN=[]
for ti_,(a,b) in enumerate(TH,-1):
    y=0
    for t in (a,b):
        nm=t['name']+(' dark' if t['mode']=='dark' else ' light'); hs=[]
        S=[('Home2','Markets',(top(t,DATE) if t['key']!='brief' else '')+hero(t)+watch(t)+breadth(t)+movers(t)+foot(t)+nav2(t,'markets')),
           ('Stock2','Stock page',shead(t)+chartbox(t)+plan(t)+why(t)+mine(t)+foot(t,'A suggestion from fixed rules, not advice. '+SAMPLE)+nav2(t,'markets')),
           ('Swing2','Swing',ttl(t,'6 stocks are pulling back in an uptrend','Scanned after the close. Pick a scanner to see its matches.')+scan(t)+res(t)+foot(t)+nav2(t,'swing')),
           ('More2','More',ttl(t,'More','Everything is up to date.')+more(t)+foot(t,'Signals come from fixed rules and are not advice. Charts by TradingView.')+nav2(t,'more'))]
        for i,(suf,l,body) in enumerate(S):
            f=f'{t["p"]}{suf}.dc.html'; h=out(f,f'{nm}, {l}',t,body); FN.append((f,390)); hs.append(h); add(f,i*470,y,390,h,f'{nm}: {l}',t['page'])
            if ti_>=0 and suf in('Home2','Stock2') and ((t['mode']=='light')==(suf=='Home2')):
                g=f'Cmp{t["name"]}{suf}.dc.html'; out_h=HT.get(f); 
                if out_h: HT[g]=out_h
                h=out(g,f'{nm}, {l}',t,body); row=0 if suf=='Home2' else 1; add(g,ti_*470,0 if row==0 else 1900,390,h,f'{t["name"]}: {l}','compare')
        f=f'{t["p"]}Desktop2.dc.html'; h=out(f,f'{nm}, desktop',t,desktop(t),1280,True); FN.append((f,1280)); hs.append(h); add(f,4*470,y,1280,h,f'{nm}: Desktop',t['page'],expand='fill')
        N[f'{t["page"]}-{t["mode"]}']={"x":0,"y":y-300,"text":f'{t["name"]}, {t["mode"]}',"kind":"title1","maxW":1800,"page":t['page']}
        y+=max(hs)+440
    if ti_>=0: N[t['key']+'-d']={"x":ti_*470,"y":-200,"w":390,"text":f'{t["name"]}. {DESC[t["key"]]}',"size":"m","page":"compare"}
N['cmp1']={"x":0,"y":-460,"text":"Markets, in light","kind":"title1","maxW":2740,"page":"compare"}
N['cmp2']={"x":0,"y":1660,"text":"Stock page, in dark","kind":"title1","maxW":2740,"page":"compare"}
json.dump(idx,open(OUT+'/canvas.json','w',encoding='utf8',newline='\n'),ensure_ascii=False,indent=1)
json.dump(FN,open(HERE+'/screens.json','w'))
def lum(h): return sum(c*((v/12.92) if v<=.03928 else ((v+.055)/1.055)**2.4) for c,v in zip((.2126,.7152,.0722),[int(h[i:i+2],16)/255 for i in (1,3,5)]))
def cr(a,b): a,b=sorted((lum(a),lum(b)),reverse=True); return (a+.05)/(b+.05)
for p in TH:
    for t in p:
        for f,g in [(x,y) for x in('ink','mute','up','down') for y in('bg','panel')]+[('mute','soft'),('onacc','acc'),('ink','soft')]:
            if cr(t[f],t[g])<4.5: print('LOW',t['p'],f,g,round(cr(t[f],t[g]),2))
for t in FINAL:
    for f in(t['ink'],t['hint'][1]):
        if cr(f,t['hint'][0])<4.5: print('LOW hint',t['mode'],f)
