"""Three from-scratch directions (Signal, Agenda, Map), sample data only. Run after draw_next.py."""
import os,sys,json,re
T_=os.path.join(os.path.dirname(os.path.abspath(__file__)),'draw_next.py')
g={'__file__':T_,'__name__':'lib'}; exec(open(T_,encoding='utf8').read(),g)
H,TOTAL,DAY,inr,part,CD=g['H'],g['TOTAL'],g['DAY'],g['inr'],g['part'],g['C']
TOTAL+=12*3948+100*391.2; DAY+=100*(391.2-391.2/1.0287)-12*3948*(1/.981-1)
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','canvas')
IC={'search':'<circle cx="11" cy="11" r="7"></circle><path d="m20 20-4-4"></path>','back':'<path d="m15 5-7 7 7 7"></path>','set':'<path d="M5 7h8M17 7h2M5 17h2M11 17h8"></path><circle cx="15" cy="7" r="2"></circle><circle cx="9" cy="17" r="2"></circle>','star':'<path d="m12 3 2.7 5.8 6.300.7-4.700 4.300 1.300 6.200L12 16.900 6.400 20l1.300-6.200L3 9.500l6.300-.7z"></path>','chev':'<path d="m9 6 6 6-6 6"></path>','ok':'<path d="m5 12 5 5 9-10"></path>','no':'<path d="m7 7 10 10M17 7 7 17"></path>','up':'<path d="m6 15 6-6 6 6"></path>'}
def ic(n,s=22,c='currentColor',w=2): return f'<svg width="{s}" height="{s}" viewBox="0 0 24 24" fill="none" stroke="{c}" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex: none">{IC[n]}</svg>'
def ib(n,l,c,bg='transparent',s=44): return f'<button type="button" aria-label="{l}" style="width: {s}px; height: {s}px; display: grid; place-items: center; flex: none; border: 0; border-radius: {s//2}px; padding: 0; background: {bg}; color: {c}">{ic(n)}</button>'
def page(f,title,font,css,body,h,bg,ink):
    open(f'{OUT}/{f}.dc.html','w',encoding='utf8',newline='\n').write(f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>{title}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family={font.replace(' ','+')}:wght@400;500;600;700;800&display=swap">
<style>
body{{margin:0}}
a{{color:{ink}}}a:hover{{opacity:.8}}
button{{font-family:inherit;cursor:pointer}}
</style>
</helmet>
<div style="width: 390px; height: {h}px; box-sizing: border-box; overflow: hidden; position: relative; display: flex; flex-direction: column; background: {bg}; color: {ink}; font-family: '{font}', system-ui, sans-serif; font-size: 15px; line-height: 1.4; font-variant-numeric: {'proportional-nums' if font.startswith('Schib') else 'tabular-nums'}">
{body}
</div>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{{"$preview":{{"width":390,"height":{h}}}}}'>
class Component extends DCLogic {{
renderVals() {{ return {{}}; }}
}}
</script>
</body>
</html>
''')
pc=lambda x,d=2:f"{'+' if x>0 else '−'}{abs(x):.{d}f}%"

# ───────── 1. Signal: one decision at a time, and every stock drawn as a place between two prices
F='Schibsted Grotesk'; INK='#14201b'; MUTE='#56625c'; BG='#ffffff'; LINE='#dfe5e1'; GO='#0b6b4b'; STOP='#c2341a'; ON='#ffd9cf'
def rail(lo,hi,now,ticks,w=350,bad=None,good=None,c=INK):
    """A price between two others. ticks: (price, label)."""
    x=lambda p:max(7,min(w-7,7+(p-lo)/(hi-lo)*(w-14))); s=f'<line x1="0" x2="{w}" y1="13" y2="13" stroke="{LINE}" stroke-width="6" stroke-linecap="round"></line>'
    if bad: s+=f'<line x1="3" x2="{x(bad):.1f}" y1="13" y2="13" stroke="{STOP}" stroke-width="6" stroke-linecap="round"></line>'
    if good: s+=f'<line x1="{x(good):.1f}" x2="{w-3}" y1="13" y2="13" stroke="{GO}" stroke-width="6" stroke-linecap="round"></line>'
    for p,l in ticks: s+=f'<line x1="{x(p):.1f}" x2="{x(p):.1f}" y1="6" y2="20" stroke="{MUTE}" stroke-width="2"></line>'
    s+=f'<circle cx="{x(now):.1f}" cy="13" r="8" fill="{c}" stroke="#ffffff" stroke-width="3"></circle>'
    return f'<svg viewBox="0 0 {w} 26" aria-hidden="true" style="display: block; width: 100%; height: auto">{s}</svg>'
def pos(name,val,sub,svg,l,r,c=INK): return f'<a href="SignalStock.dc.html" style="display: block; padding: 13px 20px; color: {INK}; text-decoration: none"><span style="display: flex; justify-content: space-between; gap: 12px; align-items: baseline"><span style="font-size: 17px; font-weight: 600">{name}</span><span style="font-size: 17px; font-weight: 600; color: {c}">{val}</span></span><span style="display: block; margin: 5px 0 1px">{svg}</span><span style="display: flex; justify-content: space-between; gap: 12px; font-size: 13px; color: {MUTE}"><span>{l}</span><span>{r}</span></span></a>'
def sec(t,r): return f'<div style="display: flex; justify-content: space-between; align-items: baseline; padding: 22px 20px 4px"><h2 style="margin: 0; font-size: 21px; font-weight: 700; letter-spacing: -0.01em">{t}</h2><span style="font-size: 14px; color: {MUTE}">{r}</span></div>'
def navA(on):
    s=''.join(f'<a href="{h}.dc.html" {"aria-current=\"page\"" if l==on else ""} style="flex: {len(l)+4}; min-height: 52px; display: grid; place-items: center; border-radius: 26px; text-decoration: none; font-size: 15px; font-weight: 600; color: {"#ffffff" if l==on else INK}; background: {INK if l==on else "transparent"}">{l}</a>' for l,h in (('Now','SignalNow'),('Own','SignalOwn'),('Markets','SignalMarkets'),('Strategies','SignalStrategy')))
    return f'<div style="margin-top: auto; display: flex; gap: 10px; padding: 14px 16px 22px"><nav aria-label="Main" style="flex: 1; display: flex; padding: 4px; border-radius: 30px; background: #edf1ee">{s}</nav></div>'
up=lambda x:GO if x>0 else STOP
now=f'''<section aria-label="To decide" style="background: {STOP}; color: #ffffff; padding: 10px 20px 20px; border-radius: 0 0 30px 30px">
<div style="display: flex; align-items: center; justify-content: space-between; margin-right: -10px"><span style="font-size: 14px">Thu 24 Dec, closed. Opens Mon 28</span><span style="display: flex">{ib("search","Search","#ffffff")}{ib("set","Settings","#ffffff")}</span></div>
<h1 style="margin: 14px 0 0; font-size: 42px; font-weight: 800; line-height: 1; letter-spacing: -0.03em">Sell Larsen &amp; Toubro</h1>
<p style="margin: 12px 0 0; font-size: 17px; line-height: 1.35">It closed at ₹3,948, under your stop of ₹3,960. Selling all 12 now loses about ₹2,124.</p>
<div style="display: flex; gap: 10px; margin-top: 18px"><button type="button" style="min-height: 50px; padding: 0 24px; border: 0; border-radius: 25px; background: #ffffff; color: {INK}; font-size: 16px; font-weight: 700">I sold it</button><button type="button" style="min-height: 50px; padding: 0 20px; border: 2px solid #ffffff; border-radius: 25px; background: transparent; color: #ffffff; font-size: 16px; font-weight: 600">Look first</button></div>
<div style="display: flex; align-items: center; gap: 6px; margin-top: 22px"><span style="width: 28px; height: 6px; border-radius: 3px; background: #ffffff"></span><span style="width: 6px; height: 6px; border-radius: 3px; background: #ffffff"></span><span style="width: 6px; height: 6px; border-radius: 3px; background: #ffffff"></span><span style="margin-left: 8px; font-size: 14px">Next: buy ₹3,000 of gold</span></div>
</section>
@STRIP@
<div style="display: flex; justify-content: space-between; align-items: flex-end; padding: 22px 20px 0"><div><div style="font-size: 14px; color: {MUTE}">Everything you own</div><div style="font-size: 32px; font-weight: 700; letter-spacing: -0.02em; line-height: 1.15">{inr(TOTAL)}</div></div><div style="text-align: right"><div style="font-weight: 700; color: {GO}">+{inr(DAY)}</div><div style="font-size: 14px; color: {MUTE}">today, {pc(DAY/(TOTAL-DAY)*100)}</div></div></div>
'''+sec('Trades','stop to target')+pos('Larsen &amp; Toubro','Past its stop','',rail(3900,4640,3948,[(4125,'')],bad=3960,good=4455),'Stop 3,960','Target 4,455',STOP)+pos('Tata Power','4.4% of room','',rail(366,440,391.20,[(392,'')],bad=374,good=428),'Stop 374','Target 428')\
+sec('Close to a price you wait for','watching')+pos('Reliance','₹7.40 to go','',rail(1340,1430,1412.60,[],good=1420),'1,412.60 now','Breaks out above 1,420')\
+sec('Long-term','year’s low to high')+''.join(pos(n,pc((l/p-1)*100,1),'',rail(lo,hi,l,[(p,'')]),f'Low {lo:,}',f'High {hi:,}',up(l-p)) for n,p,l,lo,hi in (('ICICI Bank',1105,1387.40,1060,1420),('HDFC Bank',812,982.35,780,1020),('Tata Consultancy',3540,3286,3110,4180)))\
+f'<p style="margin: 6px 20px 0; font-size: 13px; color: {MUTE}">The dot is today’s price. The thin mark is what you paid.</p>'+navA('Now')
def zone(w=390,h=330):
    lo,hi=330,446; y=lambda p:10+(hi-p)/(hi-lo)*(h-20); n=len(CD); st=(w-76)/n
    s=f'<rect x="0" y="{y(374):.0f}" width="{w}" height="{h-y(374):.0f}" fill="#fbe5df"></rect><rect x="0" y="0" width="{w}" height="{y(428):.0f}" fill="#d9efe4"></rect>'
    for i,(o,a,b,c,v) in enumerate(CD):
        x=14+i*st; k=GO if c>=o else STOP; s+=f'<path d="M{x+3:.1f} {y(a):.1f}V{y(b):.1f}" stroke="{k}" stroke-width="1.5"></path><rect x="{x:.1f}" y="{y(max(o,c)):.1f}" width="6" height="{max(2,abs(y(o)-y(c))):.1f}" rx="1" fill="{k}"></rect>'
    yy=y(391.2); s+=f'<line x1="0" x2="{w-66}" y1="{yy:.0f}" y2="{yy:.0f}" stroke="{INK}" stroke-dasharray="2 4"></line><rect x="{w-64}" y="{yy-13:.0f}" width="56" height="26" rx="13" fill="{INK}"></rect><text x="{w-36}" y="{yy+5:.0f}" font-size="13" font-weight="700" fill="#ffffff" text-anchor="middle">391.20</text>'
    s+=f'<text x="16" y="{y(428)-10:.0f}" font-size="14" font-weight="700" fill="{GO}">Target 428</text><text x="16" y="{y(374)+22:.0f}" font-size="14" font-weight="700" fill="#a62b14">Stop 374</text>'
    return f'<svg viewBox="0 0 {w} {h}" role="img" aria-label="Tata Power, daily candles, between the stop at 374 and the target at 428" style="display: block; width: 100%; height: auto">{s}</svg>'
big=lambda a,b,c=INK:f'<div style="flex: 1"><div style="font-size: 24px; font-weight: 700; letter-spacing: -0.02em; color: {c}">{a}</div><div style="font-size: 13px; line-height: 1.3; color: {MUTE}">{b}</div></div>'
seg=lambda xs:'<div role="group" aria-label="Part of the page" style="display: flex; gap: 22px; padding: 0 20px; border-bottom: 1px solid '+LINE+'">'+''.join(f'<button type="button" aria-pressed="{"true" if i==0 else "false"}" style="min-height: 48px; padding: 0; border: 0; border-bottom: 3px solid {INK if i==0 else "transparent"}; background: none; font-size: 16px; font-weight: 600; color: {INK if i==0 else MUTE}">{x}</button>' for i,x in enumerate(xs))+'</div>'
ranges='<div role="group" aria-label="How far back" style="display: flex; padding: 6px 12px">'+''.join(f'<button type="button" style="flex: 1; min-height: 44px; border: 0; border-radius: 22px; background: {"#edf1ee" if x=="3M" else "transparent"}; color: {INK if x=="3M" else MUTE}; font-size: 14px; font-weight: 600">{x}</button>' for x in ('1D','1M','3M','1Y','5Y','Max'))+'</div>'
chk=lambda ok,t,d:f'<li style="display: flex; gap: 10px; padding: 8px 0">{ic("ok" if ok else "no",22,GO if ok else STOP,2.6)}<span><span style="font-weight: 600">{t}</span><span style="display: block; font-size: 14px; color: {MUTE}">{d}</span></span></li>'
stock=f'''<div style="display: flex; align-items: center; padding: 8px 8px 0"><a href="SignalNow.dc.html" aria-label="Back" style="width: 44px; height: 44px; display: grid; place-items: center; color: {INK}">{ic("back")}</a><span style="flex: 1; text-align: center; font-weight: 600">Tata Power</span>{ib("star","Stop following",INK)}</div>
<div style="display: flex; align-items: flex-end; justify-content: space-between; padding: 8px 20px 14px"><h1 style="margin: 0; font-size: 48px; font-weight: 800; letter-spacing: -0.035em; line-height: 1">391.20</h1><div style="text-align: right"><div style="font-weight: 700; color: {GO}">+2.87% today</div><div style="font-size: 14px; color: {MUTE}">Close of Thu 24 Dec</div></div></div>
{zone()}{ranges}{seg(('Your trade','Setup','About'))}
<div style="display: flex; gap: 14px; padding: 18px 20px 0">{big("4.4%","down to your stop",STOP)}{big("9.4%","up to your target",GO)}{big("₹1,800","lost if it stops")}</div>
<p style="margin: 16px 20px 0; font-size: 17px; line-height: 1.4">You have 100, bought at ₹392 today. You are about even. Nothing to do until it closes under ₹374 or reaches ₹428.</p>
<div style="margin: 18px 20px 0; padding: 16px; border-radius: 20px; background: #edf1ee"><h2 style="margin: 0; font-size: 17px; font-weight: 700">Would you buy it again today?</h2><p style="margin: 4px 0 6px; font-size: 14px; color: {MUTE}">4 of 5 checks pass</p><ul style="margin: 0; padding: 0; list-style: none">{chk(1,"Uptrend","Above its 200-day average of 362.40")}{chk(1,"Pulled back, then turned up","On 1.6 times the usual volume")}{chk(0,"Weekly trend is still flat","Its 10-week average has not turned")}</ul><p style="margin: 8px 0 0; font-size: 14px; line-height: 1.4; font-weight: 600">On past prices, plans like this lost 1.9% a year. The Nifty 500 made 12.0%.</p></div>
<div style="margin-top: auto; display: flex; gap: 10px; padding: 18px 16px 22px"><button type="button" style="flex: 1; min-height: 56px; border: 0; border-radius: 28px; background: {INK}; color: #ffffff; font-size: 17px; font-weight: 700">I sold it</button><button type="button" style="flex: 1; min-height: 56px; border: 0; border-radius: 28px; background: #edf1ee; color: {INK}; font-size: 17px; font-weight: 600">What if I sell?</button></div>'''
page('SignalStock','Signal: a stock',F,'',stock,1120,BG,INK)

# ───────── Signal with everything in the plan: market, funds, strategies, paper and automatic trades
import math
PALE='#edf1ee'
link=lambda h,x,st='':f'<a href="{h}.dc.html" style="color: {INK}; text-decoration: none; {st}">{x}</a>'
tabs=lambda xs,on:'<div role="group" aria-label="Part of the page" style="display: flex; gap: 6px; padding: 12px 16px 0">'+''.join(f'<button type="button" aria-pressed="{"true" if x==on else "false"}" style="min-height: 44px; padding: 0 15px; border: 0; border-radius: 22px; background: {INK if x==on else PALE}; color: {"#ffffff" if x==on else INK}; font-size: 15px; font-weight: 600">{x}</button>' for x in xs)+'</div>'
topA=lambda l,c=INK:f'<div style="display: flex; align-items: center; justify-content: space-between; padding: 10px 8px 0 20px"><span style="font-size: 14px; color: {MUTE if c==INK else c}">{l}</span><span style="display: flex">{ib("search","Search any stock, fund or index",c)}{ib("set","Settings",c)}</span></div>'
backA=lambda h,t,star=True:f'<div style="display: flex; align-items: center; padding: 8px 8px 0"><a href="{h}.dc.html" aria-label="Back" style="width: 44px; height: 44px; display: grid; place-items: center; color: {INK}">{ic("back")}</a><span style="flex: 1; text-align: center; font-weight: 600">{t}</span>{ib("star","Stop following",INK) if star else ib("search","Search",INK)}</div>'
def row(a,b,c,d='',col=INK,h=None,pad='0 20px'):
    i=f'<span style="flex: 1; min-width: 0"><span style="display: block; font-size: 16px; font-weight: 600; line-height: 1.3">{a}</span><span style="display: block; font-size: 14px; line-height: 1.35; color: {MUTE}">{b}</span></span><span style="text-align: right; flex: none"><span style="display: block; font-size: 16px; font-weight: 600; color: {col}">{c}</span><span style="display: block; font-size: 14px; color: {MUTE}">{d}</span></span>'
    st=f'display: flex; align-items: center; gap: 12px; min-height: 60px; padding: {pad}'
    return f'<a href="{h}.dc.html" style="{st}; color: {INK}; text-decoration: none">{i}</a>' if h else f'<div style="{st}">{i}</div>'
def strip(): return f'<a href="SignalMarkets.dc.html" style="display: flex; align-items: center; gap: 12px; margin: 14px 16px 0; padding: 12px 10px 12px 16px; border-radius: 20px; background: {PALE}; color: {INK}; text-decoration: none"><span style="flex: 1"><span style="display: block; font-weight: 600">Nifty 50 rose 0.42% to 24,812</span><span style="display: block; font-size: 14px; color: {MUTE}">Risk-on. 6 in 10 stocks rose</span></span><svg width="76" height="32" viewBox="0 0 76 32" aria-hidden="true"><path d="{wave(76,32,18)}" fill="none" stroke="{GO}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"></path></svg>{ic("chev",20,MUTE)}</a>'
def series(n): return [100+i*34/n+5*math.sin(i*.55)+3*math.sin(i*1.37+1)+(1.8 if i%3 else -1.2) for i in range(n+1)]
def path(v,w,h,lo,hi,p=3): return ' '.join(f"{'M' if i==0 else 'L'}{p+i*(w-2*p)/(len(v)-1):.1f} {h-p-(q-lo)/(hi-lo)*(h-2*p):.1f}" for i,q in enumerate(v))
def wave(w,h,n): v=series(n); return path(v,w,h,min(v),max(v))
coming=lambda xs:''.join(f'<div style="display: flex; gap: 16px; align-items: center; min-height: 56px; padding: 0 20px"><span style="width: 40px; text-align: center; line-height: 1.1; flex: none"><span style="display: block; font-size: 19px; font-weight: 700">{d}</span><span style="font-size: 13px; color: {MUTE}">{m}</span></span><span style="flex: 1"><span style="display: block; font-weight: 600">{t}</span><span style="display: block; font-size: 14px; color: {MUTE}">{s}</span></span></div>' for d,m,t,s in xs)
body=lambda x,m=8:f'<p style="margin: {m}px 20px 0; font-size: 15px; line-height: 1.45; color: {MUTE}">{x}</p>'
act2=lambda a,b:f'<div style="display: flex; gap: 10px; padding: 18px 16px 4px"><button type="button" style="flex: 1; min-height: 52px; border: 0; border-radius: 26px; background: {INK}; color: #ffffff; font-size: 16px; font-weight: 700">{a}</button><button type="button" style="flex: 1; min-height: 52px; border: 0; border-radius: 26px; background: {PALE}; color: {INK}; font-size: 16px; font-weight: 600">{b}</button></div>'

# money: twelve SIP dates a year for two years, at a yearly rate
def sip(rate,n=24,amt=5000):
    m=(1+rate)**(1/12)-1; v=0; out=[0]
    for _ in range(n): v=(v+amt)*(1+m); out.append(v)
    return out
FV,IV=sip(.108),sip(.129); FUND=FV[-1]; ALLM=TOTAL+FUND
STK=[h for h in H if 'ETF' not in h[0]]; SV=sum(h[2]*h[4] for h in STK); GOLD=700*101.05; SILV=150*137.6; TRV=12*3948+100*391.2

# 1. Opening screen, every kind of trade together
def tr(name,who,val,r,l,rr,c=INK,paper=False):
    tag=f'<span style="font-size: 13px; font-weight: 500; color: {MUTE}">{who}</span>'
    if paper: r=r.replace(f'fill="{INK}" stroke="#ffffff"',f'fill="#ffffff" stroke="{INK}"').replace(f'stroke="{LINE}" stroke-width="6" stroke-linecap="round"',f'stroke="#aab5af" stroke-width="3" stroke-dasharray="2 6" stroke-linecap="round"')
    return pos(f'{name} {tag}',val,'',r,l,rr,c)
mixed=f'''<section aria-label="Next automatic order" style="background: {INK}; color: #ffffff; padding: 0 0 20px; border-radius: 0 0 30px 30px">{topA("Thu 24 Dec, closed. Opens Mon 28","#ffffff")}
<div style="padding: 0 20px"><h1 style="margin: 12px 0 0; font-size: 36px; font-weight: 800; line-height: 1.04; letter-spacing: -0.03em">Selling Larsen &amp; Toubro on Monday at 9:15</h1>
<p style="margin: 12px 0 0; font-size: 17px; line-height: 1.35">It closed under its stop of ₹3,960. The app sells all 12, a loss of about ₹2,124. You don’t need to do anything.</p>
<div style="display: flex; gap: 10px; margin-top: 18px"><button type="button" style="min-height: 50px; padding: 0 22px; border: 0; border-radius: 25px; background: #ffffff; color: {INK}; font-size: 16px; font-weight: 700">Cancel this order</button><button type="button" style="min-height: 50px; padding: 0 20px; border: 2px solid #ffffff; border-radius: 25px; background: transparent; color: #ffffff; font-size: 16px; font-weight: 600">See why</button></div></div></section>
{strip()}'''+sec('Needs you','2')+row('Buy ₹4,500 of gold, ₹1,500 of silver','Both are under your range, so 1.5 times your usual','This week','',STOP,'SignalEtf')+row('Change your Flexi Cap SIP','The direct plan costs 0.9% less a year','By 5 Jan','',STOP,'SignalFund')\
+sec('Trades with real money',inr(TRV))+tr('Larsen &amp; Toubro','automatic','Sells Monday',rail(3900,4640,3948,[(4125,'')],bad=3960,good=4455),'Stop 3,960','Target 4,455',STOP)+tr('Tata Power','yours','4.4% of room',rail(366,440,391.20,[(392,'')],bad=374,good=428),'Stop 374','Target 428')\
+sec('Trades on paper','not your money')+tr('Bharat Electronics','Momentum','+3.1%',rail(-30,-1,-4,[(-10,'')],bad=-20),'Sold if it falls below 20th','Ranked 4th',GO,True)+f'<div style="padding: 2px 20px 0">{link("SignalStrategy","9 more on paper, up 1.8% together","display: flex; align-items: center; justify-content: space-between; min-height: 48px; font-weight: 600")}</div>'\
+sec('Coming up','')+coming((('25','Dec','Market closed','Christmas'),('5','Jan','Flexi Cap SIP','₹5,000 leaves your bank'),('27','Jan','ICICI Bank becomes long-term','Selling 90 shares is taxed less from then')))+navA('Now')
page('SignalMixed','Signal: Now, with automatic and paper trades',F,'',mixed,1420,BG,INK)

# 2. Markets
v=[24812.4*(x/series(60)[-1]) for x in series(60)]; v[-2]=24812.4/1.0042; lo,hi=min(v),max(v)*1.01
mk=f'<svg viewBox="0 0 390 190" role="img" aria-label="Nifty 50 over three months, now 24,812.40" style="display: block; width: 100%; height: auto; margin-top: 8px"><path d="{path(v,390,180,lo,hi,0)} L390 190 L0 190Z" fill="#d9efe4"></path><path d="{path(v,390,180,lo,hi,0)}" fill="none" stroke="{GO}" stroke-width="3" stroke-linejoin="round"></path></svg>'
idx=lambda n,p,c,k=None:f'<div style="flex: 1; padding: 10px 12px; border-radius: 16px; background: {PALE}"><span style="display: block; font-size: 14px; color: {MUTE}">{n}</span><span style="display: block; font-size: 16px; font-weight: 700; color: {k or up(c)}">{pc(c)}</span></div>'
def sector(n,c):
    w=abs(c)/2.4*50; l=50 if c>0 else 50-w
    return f'<div style="display: flex; align-items: center; gap: 12px; min-height: 34px; padding: 0 20px"><span style="width: 104px; flex: none">{n}</span><span style="position: relative; flex: 1; height: 12px"><span style="position: absolute; left: {l:.1f}%; width: {w:.1f}%; top: 0; height: 12px; border-radius: 3px; background: {up(c)}"></span><span style="position: absolute; left: 50%; top: -5px; width: 1px; height: 22px; background: #aab5af"></span></span><span style="width: 58px; text-align: right; font-weight: 600; color: {up(c)}">{pc(c)}</span></div>'
breadth=f'<div style="display: flex; gap: 3px; margin: 8px 20px 0"><span style="flex: 1412; height: 14px; border-radius: 7px 2px 2px 7px; background: {GO}"></span><span style="flex: 74; height: 14px; background: #aab5af"></span><span style="flex: 934; height: 14px; border-radius: 2px 7px 7px 2px; background: {STOP}"></span></div><div style="display: flex; justify-content: space-between; padding: 6px 20px 0; font-size: 14px; color: {MUTE}"><span>1,412 rose</span><span>74 flat</span><span>934 fell</span></div>'
mv=lambda xs:'<div style="flex: 1">'+''.join(f'<a href="SignalStock.dc.html" style="display: flex; justify-content: space-between; align-items: center; min-height: 44px; color: {INK}; text-decoration: none"><span style="font-weight: 600">{n}</span><span style="font-weight: 600; color: {up(c)}">{pc(c,1)}</span></a>' for n,c in xs)+'</div>'
mkt=topA('Close of Thu 24 Dec')+tabs(('Overview','Watching','Scans','Funds'),'Overview')+f'''<div style="display: flex; justify-content: space-between; align-items: flex-end; padding: 18px 20px 0"><div><div style="font-weight: 600">Nifty 50</div><h1 style="margin: 0; font-size: 44px; font-weight: 800; letter-spacing: -0.035em; line-height: 1.05">24,812.40</h1></div><div style="text-align: right; font-weight: 700; color: {GO}">+0.42% today</div></div>{mk}{ranges}
<div style="display: flex; gap: 8px; padding: 6px 16px 0">{idx("Sensex",0,.38)}{idx("Bank Nifty",0,-.21)}{idx("India VIX",0,-2.10,INK)}</div>'''\
+sec('Mood: Risk-on','since 10 Nov')+body('New trades are fine, within your limits. The Nifty 500 is 5.1% above its 200-day average.',2)\
+sec('More stocks rose than fell','NSE')+breadth+sec('Sectors','today')+''.join(sector(*x) for x in (('Auto',1.84),('Oil and gas',1.12),('Pharma',.46),('Banks',-.21),('IT',-.94)))\
+sec('Biggest moves','liquid stocks')+f'<div style="display: flex; gap: 28px; padding: 0 20px">{mv((("KAYNES",8.4),("BSE",6.9),("CDSL",5.2)))}{mv((("IDEA",-6.1),("PAYTM",-4.8),("NYKAA",-3.9)))}</div>'\
+sec('Find stocks','matches today')+row('Momentum leaders','Beating the market over 3 months','11')+row('Trend pullback','Uptrend, resting near its average','6')+row('Breakout hunter','Above its 20-day high, strong volume','3')+f'<div style="padding: 0 20px"><button type="button" style="min-height: 48px; padding: 0; border: 0; background: none; color: {GO}; font-size: 16px; font-weight: 600">All 7 scans, or make your own</button></div>'+navA('Markets')
page('SignalMarkets','Signal: Markets',F,'',mkt,1525,BG,INK)

# 3. Everything you own
parts=[('Stocks',SV,'#0b6b4b'),('Mutual funds',FUND,'#5f9d84'),('Trades',TRV,INK),('Gold',GOLD,'#c79a1e'),('Silver',SILV,'#8d9a93')]
bar='<div style="display: flex; gap: 3px; margin: 16px 20px 6px">'+''.join(f'<span style="flex: {v_:.0f}; height: 22px; border-radius: 5px; background: {c}"></span>' for _,v_,c in parts)+'</div><div style="padding: 0 20px">'+''.join(f'<div style="display: flex; align-items: center; gap: 10px; min-height: 30px"><span style="width: 12px; height: 12px; border-radius: 4px; background: {c}"></span><span style="flex: 1">{n}</span><span style="color: {MUTE}">{v_/ALLM*100:.1f}%</span><span style="width: 84px; text-align: right; font-weight: 600">{inr(v_)}</span></div>' for n,v_,c in parts)+'</div>'
def held(h,a): w=h[2]*h[4]; return row(h[0].replace('&','&amp;'),f'{a}, {w/SV*100:.1f}% of your stocks',inr(w),pc((h[4]/h[3]-1)*100,1),h='SignalStock')
big2=[h for h in STK if h[2]*h[4]/SV>.12]; rest=[h for h in STK if h not in big2]
trim=''.join(pos(h[0],f'{h[2]*h[4]/SV*100:.1f}%','',rail(0,20,h[2]*h[4]/SV*100,[(12,'')]).replace('<circle',f'<line x1="{7+12/20*336:.1f}" x2="347" y1="13" y2="13" stroke="#eeb3a5" stroke-width="6" stroke-linecap="round"></line><circle',1),inr(h[2]*h[4]),'Your cap is 12%',STOP) for h in big2)
def met(n,x,a,b,t): return pos(n,f'{x:.1f}%','',rail(0,16,x,[(t,'')]).replace('<circle',f'<line x1="{7+a/16*336:.1f}" x2="{7+b/16*336:.1f}" y1="13" y2="13" stroke="{GO}" stroke-width="6" stroke-linecap="round"></line><circle',1),f'Aim {t}%',f'Fine from {a}% to {b}%')
own=topA('Close of Thu 24 Dec')+f'<div style="padding: 6px 20px 0"><h1 style="margin: 0; font-size: 44px; font-weight: 800; letter-spacing: -0.035em; line-height: 1.05">{inr(ALLM)}</h1><p style="margin: 6px 0 0; font-weight: 600; color: {GO}">+{inr(DAY)} today <span style="font-weight: 400; color: {MUTE}">without funds, priced at night</span></p></div>'+bar+sec('Too much in one stock','trim')+trim\
+sec('Your other stocks','this week’s review')+''.join(held(h,a) for h,a in zip(rest,('Hold','Buy more','Hold','Hold','Hold','Hold','Hold')))\
+sec('Mutual funds','1 SIP')+row('Flexi Cap Fund','Change to direct, 24 instalments',inr(FUND),'10.8% a year',h='SignalFund')\
+sec('Gold and silver','part of everything')+met('Gold',GOLD/ALLM*100,7,13,10)+met('Silver',SILV/ALLM*100,3,7,5)+sec('Tax this year','ends 31 Mar')+row('Long-term gain used','Of ₹1,25,000 that is tax free','₹0')+navA('Own')
page('SignalOwn','Signal: Own',F,'',own,1660,BG,INK)

# 4. A strategy
def gate(t,now_,need,f,s):
    return f'<div style="padding: 9px 0"><div style="display: flex; justify-content: space-between"><span style="font-weight: 600">{t}</span><span style="color: {MUTE}"><span style="font-weight: 700; color: {INK}">{now_}</span> {need}</span></div><div style="height: 8px; margin-top: 7px; border-radius: 4px; background: #d3dbd6"><div style="width: {f*100:.0f}%; height: 8px; border-radius: 4px; background: {GO}"></div></div><div style="margin-top: 4px; font-size: 14px; color: {MUTE}">{s}</div></div>'
def stage(n,t,s,k): 
    b,c,o={'done':(GO,'#ffffff',GO),'on':(INK,'#ffffff',INK),'no':('#ffffff',MUTE,'#aab5af')}[k]
    return f'<li {"aria-current=\"step\"" if k=="on" else ""} style="flex: 1; display: flex; flex-direction: column; gap: 6px"><span style="width: 34px; height: 34px; box-sizing: border-box; display: grid; place-items: center; border: 2px solid {o}; border-radius: 17px; background: {b}; color: {c}; font-weight: 700">{ic("ok",18,"#ffffff",3) if k=="done" else n}</span><span style="font-weight: 700; line-height: 1.2">{t}<span style="display: block; font-size: 14px; font-weight: 400; color: {MUTE}">{s}</span></span></li>'
A=[100+i*(1.8/30)+.9*math.sin(i*.5)-(1.6*math.exp(-((i-13)/4)**2)) for i in range(31)]; A=[x-(A[0]-100)*(1-i/30)-(A[-1]-101.8)*(i/30) for i,x in enumerate(A)]; N=[100+i*(1.1/30)+.5*math.sin(i*.7)*(1-i/30) for i in range(31)]
sl,sh=97.8,102.9
pk=0; DD=0
for x in A: pk=max(pk,x); DD=max(DD,(1-x/pk)*100)
sch=f'<svg viewBox="0 0 390 150" role="img" aria-label="Momentum on paper, up 1.8% in six weeks. The Nifty 500 rose 1.1%" style="display: block; width: 100%; height: auto"><g transform="translate(20 0)"><line x1="0" x2="262" y1="{150-3-(100-sl)/(sh-sl)*144:.0f}" y2="{150-3-(100-sl)/(sh-sl)*144:.0f}" stroke="#aab5af" stroke-dasharray="2 5"></line><path d="{path(N,262,150,sl,sh)}" fill="none" stroke="#8d9a93" stroke-width="2.5"></path><path d="{path(A,262,150,sl,sh)}" fill="none" stroke="{INK}" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"></path><text x="268" y="{150-3-(A[-1]-sl)/(sh-sl)*144+2:.0f}" font-size="14" font-weight="700" fill="{INK}">Paper +1.8%</text><text x="268" y="{150-3-(N[-1]-sl)/(sh-sl)*144+12:.0f}" font-size="14" fill="{MUTE}">Nifty +1.1%</text></g></svg>'
st=topA('Strategies')+f'''<div style="padding: 4px 20px 0"><h1 style="margin: 0; font-size: 40px; font-weight: 800; letter-spacing: -0.03em; line-height: 1.05">Momentum</h1><p style="margin: 8px 0 0; font-size: 17px; line-height: 1.4">Holds the 10 strongest large stocks and changes them once a month. It is trading on paper, not with your money.</p></div>
<ol style="display: flex; gap: 10px; margin: 20px 20px 4px; padding: 0; list-style: none">{stage(1,"Past prices","Passed","done")}{stage(2,"Paper","Week 6","on")}{stage(3,"Real money","Locked","no")}</ol>'''\
+sec('On paper since 12 Nov','after charges')+sch+f'''<section style="margin: 16px 16px 0; padding: 14px 18px; border-radius: 22px; background: {PALE}"><h2 style="margin: 0 0 4px; font-size: 19px; font-weight: 700">Before it may use real money</h2>{gate("Weeks on paper","6","of 8",.75,"2 more weeks")}{gate("Finished trades","19","of 30",19/30,"11 more trades")}{gate("Biggest fall",f"{DD:.1f}%","of 10% allowed",DD/10,"Over 10% and it goes back to testing")}</section>'''\
+sec('On past prices','10 years')+row('A year, after charges','The Nifty 500 made 12.0%','+14.6%')+row('Biggest fall','The Nifty 500 fell 38%','−27%')+f'<div style="padding: 0 20px"><button type="button" style="min-height: 48px; padding: 0; border: 0; background: none; color: {GO}; font-size: 16px; font-weight: 600">Test it again with other rules</button></div>'\
+sec('Limits','with real money')+row('Most it may use','Never touches your long-term stocks','₹1,00,000')+row('Orders','Ask me first, or automatic','Ask me first')+act2('Pause it','Change limits')\
+sec('Your other strategies','')+row('Breakout','Failed on past prices, never traded','−3.2% a year','',STOP)+row('Pullback','Failed on past prices, never traded','−1.9% a year','',STOP)+navA('Strategies')
page('SignalStrategy','Signal: a strategy',F,'',st,1560,BG,INK)

# 5. A mutual fund
PUT=[5000*i for i in range(25)]; wob=lambda v_:[x*(1+.022*math.sin(i*.9)*(1-i/24)) for i,x in enumerate(v_)]
m=150000; ps=[('M0 '+f'{217-0:.0f} '+' '.join(f'H{i*300/24:.1f} V{217-PUT[i]/m*210:.1f}' for i in range(1,25)),'#aab5af',2),(path(wob(IV),300,220,0,m,3),'#8d9a93',2.5),(path(wob(FV),300,220,0,m,3),INK,3.5)]
yy=lambda q:217-q/m*214
fch=f'<svg viewBox="0 0 390 232" role="img" aria-label="Your fund is worth {inr(FUND)}. The same money in the Nifty 500 would be {inr(IV[-1])}. You paid in ₹1,20,000" style="display: block; width: 100%; height: auto"><g transform="translate(12 6)">'+''.join(f'<path d="{d_}" fill="none" stroke="{c}" stroke-width="{w}" stroke-linejoin="round"></path>' for d_,c,w in ps)+f'<text x="306" y="{yy(IV[-1])-6:.0f}" font-size="14" fill="{MUTE}">Nifty 500</text><text x="306" y="{yy(FUND)+12:.0f}" font-size="14" font-weight="700" fill="{INK}">This fund</text><text x="306" y="{yy(120000)+14:.0f}" font-size="14" fill="{MUTE}">Paid in</text></g></svg>'
fd=backA('SignalOwn','Mutual fund',False)+f'''<div style="padding: 6px 20px 8px"><h1 style="margin: 0; font-size: 34px; font-weight: 800; letter-spacing: -0.03em; line-height: 1.05">Flexi Cap Fund</h1><p style="margin: 6px 0 0; color: {MUTE}">Regular plan. Worth at the close of Wed 23 Dec</p></div>{fch}
<div style="display: flex; gap: 14px; padding: 14px 20px 0">{big(inr(FUND),"worth now")}{big("10.8%","a year, on your dates")}{big("−2.1%","a year against the Nifty 500",STOP)}</div>
<section style="margin: 20px 16px 0; padding: 18px; border-radius: 22px; background: {PALE}"><h2 style="margin: 0; font-size: 22px; font-weight: 700; letter-spacing: -0.01em; line-height: 1.2">Change this SIP to the direct plan</h2><p style="margin: 8px 0 0; line-height: 1.45">It is the same fund without the seller’s commission. Yours costs 1.6% a year, direct costs 0.7%. That is about {inr(FUND*.009)} a year on what you have now.</p><p style="margin: 8px 0 0; font-size: 14px; color: {MUTE}">Moving the units you already have counts as selling them, so check tax and exit charges first.</p></section>{act2("I changed it","Keep it")}'''\
+sec('Why change it','4 checks')+f'<ul style="margin: 0 20px; padding: 0; list-style: none">{chk(0,"Costs more than it needs to","1.6% a year, 0.9 points over direct")}{chk(0,"Behind the Nifty 500","On the same dates and amounts")}{chk(1,"No instalments missed","24 of 24, ₹5,000 each month")}{chk(1,"Not a copy of your stocks","18% of it is in stocks you own")}</ul>'\
+sec('Your SIP','')+row('Next instalment','On the 5th of each month','₹5,000','Tue 5 Jan')+row('Paid in so far','Since January 2025','₹1,20,000',f'+{inr(FUND-120000)}')+navA('Own')
page('SignalFund','Signal: a mutual fund',F,'',fd,1340,BG,INK)

# 6. An ETF
def cmp_(n,s,p,c,t,mine=False): return f'<tr style="background: {PALE if mine else "transparent"}"><th scope="row" style="padding: 11px 8px 11px 20px; text-align: left; font-weight: 600; white-space: nowrap">{n}<span style="display: block; font-size: 13px; font-weight: 400; color: {MUTE}">{s}</span></th><td style="padding: 11px 8px; text-align: right; font-weight: 600; color: {STOP if p>.3 else GO}">{pc(p)}</td><td style="padding: 11px 8px; text-align: right">{c}</td><td style="padding: 11px 20px 11px 8px; text-align: right">{t}</td></tr>'
et=backA('SignalOwn','ETF')+f'''<div style="padding: 6px 20px 0"><h1 style="margin: 0; font-size: 34px; font-weight: 800; letter-spacing: -0.03em; line-height: 1.05">Gold ETF</h1><div style="display: flex; justify-content: space-between; align-items: baseline; margin-top: 6px"><span style="font-size: 26px; font-weight: 700">₹101.05</span><span style="font-weight: 700; color: {GO}">+0.52% today</span></div></div>
<section style="margin: 18px 16px 0; padding: 18px; border-radius: 22px; background: {PALE}"><h2 style="margin: 0; font-size: 22px; font-weight: 700; letter-spacing: -0.01em; line-height: 1.2">Keep yours. Buy this week’s gold in Gold ETF B</h2><p style="margin: 8px 0 0; line-height: 1.45">This one sells for 0.9% more than its gold is worth. On ₹4,500 you would pay ₹40 too much. B follows the same gold at a fair price.</p></section>'''\
+sec('Price against worth','close of Thu 24 Dec')+f'''<div style="padding: 6px 20px 0">{rail(99.15,101.15,101.05,[(100.15,'')]).replace('<circle',f'<line x1="{7+.75/2*336:.1f}" x2="{7+1.25/2*336:.1f}" y1="13" y2="13" stroke="{GO}" stroke-width="6" stroke-linecap="round"></line><circle',1)}<div style="display: flex; justify-content: space-between; font-size: 14px; color: {MUTE}"><span>1% cheaper</span><span>Worth ₹100.15</span><span>1% dearer</span></div></div>'''\
+body('Green is fair, within 0.25%. Worth comes once a day, so during the day this is a guide.')+sec('Funds that follow gold','3 of 14')+f'<table style="width: 100%; border-collapse: collapse; font-size: 15px"><thead><tr style="font-size: 13px; color: {MUTE}"><th scope="col" style="padding: 4px 8px 6px 20px; text-align: left; font-weight: 400">Fund</th><th scope="col" style="padding: 4px 8px 6px; text-align: right; font-weight: 400">Against worth</th><th scope="col" style="padding: 4px 8px 6px; text-align: right; font-weight: 400">Cost a year</th><th scope="col" style="padding: 4px 20px 6px 8px; text-align: right; font-weight: 400">Traded a day</th></tr></thead><tbody>{cmp_("Gold ETF","Yours",.90,"0.79%","₹48 Cr",True)}{cmp_("Gold ETF B","Best now",.06,"0.50%","₹31 Cr")}{cmp_("Gold ETF C","Little traded",-.18,"0.35%","₹0.6 Cr")}</tbody></table>'\
+sec('How good is it?','')+f'<ul style="margin: 0 20px; padding: 0; list-style: none">{chk(1,"Easy to sell","₹48 Cr traded on a usual day")}{chk(1,"Stays close to gold","0.9 points behind it over a year")}{chk(0,"Not the cheapest","0.79% a year, others ask 0.35% to 0.50%")}</ul>'\
+sec('Yours','700 units')+row('Worth now','Paid ₹78.40 each',inr(GOLD),pc((101.05/78.4-1)*100,1))+row('Tax when you sell','Long-term after 12 months','12.5%','of the gain')+navA('Own')
page('SignalEtf','Signal: an ETF',F,'',et,1280,BG,INK)

page('SignalNow','Signal: Now',F,'',now.replace('@STRIP@',strip()),1420,BG,INK)

# ───────── 2. Agenda: money as a diary of things to do and things coming
F='Bricolage Grotesque' if 0 else 'Figtree'; I2='#1b1740'; M2='#5d5a78'; B2='#f1effb'; AC='#4a32d4'; SUN='#ffcf3f'; W='#ffffff'
days=[('Mon',21,''),('Tue',22,''),('Wed',23,''),('Thu',24,'on'),('Fri',25,'h'),('Mon',28,'t'),('Tue',29,'t')]
def dayc(d,n,k):
    on=k=='on'; hol=k=='h'
    return f'<div style="flex: 1; display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 8px 0 9px; border-radius: 16px; background: {AC if on else "transparent"}; color: {W if on else M2 if hol else I2}"><span style="font-size: 13px">{d}</span><span style="font-size: 19px; font-weight: 700; {"text-decoration: line-through" if hol else ""}">{n}</span><span style="width: 6px; height: 6px; border-radius: 3px; background: {SUN if on else AC if k in ("t","b") else "transparent"}"></span></div>'
def task(t,d,when='',key=False,act=''):
    return f'<li style="display: flex; gap: 14px; padding: 16px; border-radius: 22px; background: {SUN if key else W}; color: {I2}"><button type="button" aria-label="Done: {t}" style="width: 44px; height: 44px; margin: -8px -6px -8px -8px; display: grid; place-items: center; flex: none; border: 0; background: none; padding: 0"><span style="width: 26px; height: 26px; box-sizing: border-box; border: 2.5px solid {I2}; border-radius: 13px"></span></button><span style="flex: 1"><span style="display: block; font-size: 18px; font-weight: 700; line-height: 1.25">{t}</span><span style="display: block; margin-top: 3px; font-size: 15px; color: {I2 if key else M2}">{d}</span>{act}</span></li>'
def grp(t,x): return f'<section style="padding: 22px 16px 0"><h2 style="margin: 0 4px 10px; font-size: 16px; font-weight: 700">{t}</h2><ul style="margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 8px">{x}</ul></section>'
def soon(d,m,t,s): return f'<li style="display: flex; gap: 16px; align-items: center; padding: 7px 4px"><span style="width: 42px; text-align: center; line-height: 1.1"><span style="display: block; font-size: 21px; font-weight: 700">{d}</span><span style="font-size: 13px; color: {M2}">{m}</span></span><span style="flex: 1"><span style="display: block; font-weight: 600">{t}</span><span style="font-size: 14px; color: {M2}">{s}</span></span></li>'
def nav2(on): return f'<nav aria-label="Main" style="margin-top: auto; display: flex; padding: 8px 12px 18px; background: {W}">'+''.join(f'<a href="AgendaDay.dc.html" {"aria-current=\"page\"" if l==on else ""} style="flex: 1; min-height: 48px; display: grid; place-items: center; text-decoration: none; font-size: 15px; font-weight: {700 if l==on else 500}; color: {AC if l==on else M2}">{l}</a>' for l in ('Agenda','Money','Stocks','Search'))+'</nav>'
ag=f'''<header style="padding: 12px 20px 0; display: flex; justify-content: space-between; align-items: flex-start"><div><h1 style="margin: 0; font-size: 36px; font-weight: 800; letter-spacing: -0.03em; line-height: 1.1">2 things to do before Monday</h1></div>{ib("set","Settings",I2)}</header>
<div style="display: flex; gap: 2px; padding: 16px 14px 0">{"".join(dayc(*d) for d in days)}</div>
<a href="AgendaDay.dc.html" style="display: flex; justify-content: space-between; align-items: center; margin: 14px 16px 0; padding: 14px 18px; border-radius: 22px; background: {I2}; color: {W}; text-decoration: none"><span><span style="display: block; font-size: 14px">Your money</span><span style="font-size: 24px; font-weight: 700; letter-spacing: -0.02em">{inr(TOTAL)}</span></span><span style="text-align: right"><span style="display: block; font-size: 14px">Today</span><span style="font-size: 18px; font-weight: 700; color: #8ff0c0">+{inr(DAY)}</span></span></a>
'''+grp('Before Mon 28 Dec, 9:15',task('Sell 12 Larsen &amp; Toubro','Closed at ₹3,948, under your stop of ₹3,960',key=True)+task('Decide on Bharat Electronics','Breakout open until Tue 29. Plans like this lost money on past prices'))\
+grp('This week',task('Buy ₹3,000 of gold','Your usual amount. Gold is 7.9%, you aim for 10%')+task('Check Groww','Nothing entered for 9 days. Did anything change?'))\
+grp('Coming up',soon(25,'Dec','Market closed','Christmas')+soon(27,'Jan','ICICI Bank becomes long-term','Selling 90 shares is taxed less from then')+soon(31,'Mar','Tax year ends','₹1,25,000 of long-term gain is tax free, ₹0 used'))\
+f'<p style="margin: 16px 20px 20px; font-size: 14px; color: {M2}">Done on Thursday: prices updated, 2 trades and 11 holdings checked.</p>'+nav2('Agenda')
page('AgendaDay','Agenda: the day',F,'',ag,1230,B2,I2)
def linec(w,h,c,sw=3,fill=None,lo=330,hi=412):
    cl=[x[3] for x in CD]; X=lambda i:i*(w)/(len(cl)-1); Y=lambda p:h-(p-lo)/(hi-lo)*h
    d=' '.join(f"{'M' if i==0 else 'L'}{X(i):.1f} {Y(p):.1f}" for i,p in enumerate(cl)); return d,X,Y
d,X,Y=linec(330,190,AC)
ev=[(26,401,'Followed'),(35,380.28,'Bought')]
ch=f'<svg viewBox="0 0 390 230" role="img" aria-label="Tata Power since November, with the days you followed and bought it" style="display: block; width: 100%; height: auto"><g transform="translate(20 20)"><line x1="0" x2="350" y1="{Y(374):.0f}" y2="{Y(374):.0f}" stroke="#b3261e" stroke-width="2" stroke-dasharray="3 5"></line><text x="0" y="{Y(374)+20:.0f}" font-size="14" font-weight="600" fill="#b3261e">Stop 374</text><path d="{d}" fill="none" stroke="{AC}" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"></path>'+f'<circle cx="{X(26):.0f}" cy="{Y(CD[26][3]):.0f}" r="8" fill="{W}" stroke="{I2}" stroke-width="3"></circle><circle cx="{X(len(CD)-1):.0f}" cy="{Y(CD[-1][3]):.0f}" r="9" fill="{SUN}" stroke="{I2}" stroke-width="3"></circle></g></svg>'
def log(dt,t,s,c=AC,last=False): return f'<li style="display: flex; gap: 14px"><span style="display: flex; flex-direction: column; align-items: center"><span style="width: 14px; height: 14px; margin-top: 5px; border-radius: 7px; background: {c}"></span>'+('' if last else f'<span style="flex: 1; width: 2px; background: #cfcaf0"></span>')+f'</span><span style="flex: 1; padding-bottom: 18px"><span style="font-size: 14px; color: {M2}">{dt}</span><span style="display: block; font-size: 17px; font-weight: 700; line-height: 1.3">{t}</span><span style="display: block; font-size: 15px; color: {M2}">{s}</span></span></li>'
as_=f'''<div style="display: flex; align-items: center; padding: 8px 8px 0"><a href="AgendaDay.dc.html" aria-label="Back" style="width: 44px; height: 44px; display: grid; place-items: center; color: {I2}">{ic("back")}</a><span style="flex: 1"></span>{ib("star","Stop following",I2)}</div>
<div style="padding: 4px 20px 0"><h1 style="margin: 0; font-size: 36px; font-weight: 800; letter-spacing: -0.03em; line-height: 1.1">Tata Power</h1><p style="margin: 6px 0 0; font-size: 20px; font-weight: 600">₹391.20 <span style="color: #0a6b45">+2.87%</span></p></div>{ch}
<section style="margin: 8px 16px 0; padding: 18px; border-radius: 22px; background: {W}"><h2 style="margin: 0; font-size: 20px; font-weight: 700; line-height: 1.3">Hold. Nothing to do today.</h2><p style="margin: 6px 0 0; color: {M2}">100 shares at ₹392. Sell if a day closes under ₹374. Take profit at ₹428.</p><div style="display: flex; gap: 8px; margin-top: 14px"><button type="button" style="min-height: 48px; padding: 0 20px; border: 0; border-radius: 24px; background: {AC}; color: {W}; font-size: 16px; font-weight: 700">I sold it</button><button type="button" style="min-height: 48px; padding: 0 18px; border: 0; border-radius: 24px; background: {B2}; color: {I2}; font-size: 16px; font-weight: 600">What if I sell?</button></div></section>
<section style="padding: 24px 20px 0"><h2 style="margin: 0 0 12px; font-size: 20px; font-weight: 700">Plan and history</h2><ul style="margin: 0; padding: 0; list-style: none">{log("If it closes under ₹374","Sell all 100","You lose about ₹1,800","#b3261e")}{log("If it reaches ₹428","Sell half","You make about ₹1,800 on 50","#0a6b45")}{log("Today","Up 2.87%, on 1.6 times the usual volume","4.4% above your stop",SUN)}{log("Thu 24 Dec","You bought 100 at ₹392","Pullback plan, 4 of 5 checks")}{log("Wed 9 Dec","You followed it","“Waiting for the pullback to hold”",AC,True)}</ul></section>'''+nav2('Stocks')
page('AgendaStock','Agenda: a stock',F,'',as_,1120,B2,I2)

# ───────── 3. Map: all of it in one picture, no tabs
F='Hanken Grotesk'; D='#131313'; P3='#232323'; WH='#ffffff'; G3='#b9b9b9'
def squarify(items,x,y,w,h):
    items=sorted(items,key=lambda i:-i[1]); tot=sum(i[1] for i in items); k=w*h/tot; out=[]; row=[]; 
    def worst(r,s): a=[i[1]*k for i in r]; t=sum(a); return max(max(s*s*q/(t*t),t*t/(s*s*q)) for q in a)
    def lay(r):
        nonlocal x,y,w,h
        t=sum(i[1]*k for i in r)
        if w>=h:
            cw=t/h; yy=y
            for i in r: hh=i[1]*k/cw; out.append((i,x,yy,cw,hh)); yy+=hh
            x+=cw; w-=cw
        else:
            rh=t/w; xx=x
            for i in r: ww=i[1]*k/rh; out.append((i,xx,y,ww,rh)); xx+=ww
            y+=rh; h-=rh
    for i in items:
        s=min(w,h)
        if row and worst(row+[i],s)>worst(row,s): lay(row); row=[i]
        else: row.append(i)
    lay(row); return out
mix=g['mix']
def heat(x): return mix('#14794c' if x>0 else '#b23327','#3a3a3a',min(1,.25+abs(x)/1.3*.75))
SH={'Tata Consultancy':'TCS','Reliance Industries':'Reliance','Maruti Suzuki':'Maruti','Titan Company':'Titan','Larsen & Toubro':'L&T'}
it=[(h[0],h[2]*h[4],h[5]) for h in H]+[('Larsen & Toubro',12*3948,-1.9),('Tata Power',100*391.2,2.87)]
def tile(i,x,y,w,h):
    n=SH.get(i[0],i[0]).replace('&','&amp;'); fs=22 if w*h>17000 else 17 if w*h>9500 else 14; stop=i[0].startswith('Larsen'); tiny=h<45; n='Silver' if tiny else n; fs=13 if w<75 else fs; pad='2px 10px' if tiny else '9px 8px' if w<75 else '9px 10px'; row='display: flex; justify-content: space-between; align-items: center; ' if tiny else ''
    bg='#ffe14d' if stop else heat(i[2]); c='#131313' if stop else WH
    return f'<a href="MapStock.dc.html" style="position: absolute; left: {x:.1f}px; top: {y:.1f}px; width: {w-3:.1f}px; height: {h-3:.1f}px; box-sizing: border-box; {row}padding: {pad}; border-radius: 8px; overflow: hidden; background: {bg}; color: {c}; text-decoration: none"><span style="display: block; font-size: {fs}px; font-weight: 700; line-height: 1.1">{n}</span><span style="display: block; margin-top: {0 if tiny else 3}px; font-size: {13 if w<75 or tiny else 14}px; font-weight: 500">{"At its stop" if stop else pc(i[2])}</span></a>'
ALL=sum(i[1] for i in it)
mp='<div style="position: relative; height: 470px; margin: 14px 10px 0 12px">'+''.join(tile(*q) for q in squarify(it,0,0,368,470))+'</div>'
def chips(xs,on,f): return f'<div role="group" aria-label="{f}" style="display: flex; gap: 6px; padding: 0 16px">'+''.join(f'<button type="button" aria-pressed="{"true" if x==on else "false"}" style="min-height: 44px; padding: 0 16px; border: 0; border-radius: 22px; background: {WH if x==on else P3}; color: {D if x==on else WH}; font-size: 15px; font-weight: 600">{x}</button>' for x in xs)+'</div>'
def todo(a,b,c): return f'<a href="MapStock.dc.html" style="display: flex; align-items: center; gap: 12px; min-height: 60px; color: {D}; text-decoration: none"><span style="width: 12px; height: 12px; flex: none; border-radius: 6px; background: {c}"></span><span style="flex: 1"><span style="display: block; font-size: 17px; font-weight: 700; line-height: 1.25">{a}</span><span style="font-size: 14px; color: #565656">{b}</span></span>{ic("chev",20,"#565656")}</a>'
mh=f'''<header style="display: flex; align-items: flex-start; justify-content: space-between; padding: 12px 8px 12px 20px"><div><h1 style="margin: 0; font-size: 42px; font-weight: 700; letter-spacing: -0.035em; line-height: 1.1">{inr(ALL)}</h1><p style="margin: 2px 0 0; font-size: 16px; color: {G3}"><span style="color: #6be0a5; font-weight: 600">{inr(sum(a[1]-a[1]/(1+a[2]/100) for a in it))} up today</span>, close of Thu 24 Dec</p></div>{ib("set","Settings",WH)}</header>
{chips(("Mine","Watching","Market"),"Mine","What the map shows")}{mp}
<p style="margin: 8px 20px 0; font-size: 14px; color: {G3}">Bigger is more money. Yellow needs you.</p>
<section aria-label="To do" style="margin-top: 18px; padding: 10px 20px 14px; border-radius: 28px 28px 0 0; background: {WH}; color: {D}; flex: 1; display: flex; flex-direction: column"><span style="width: 40px; height: 5px; margin: 0 auto 10px; border-radius: 3px; background: #c9c9c9"></span><h2 style="margin: 0 0 4px; font-size: 22px; font-weight: 700; letter-spacing: -0.01em">3 things to do</h2>{todo("Sell Larsen &amp; Toubro","₹3,948, under your stop of ₹3,960","#e0a800")}{todo("Buy ₹3,000 of gold","Your amount for this week","#8a8a8a")}{todo("Is Groww still right?","Nothing entered for 9 days","#8a8a8a")}
<button type="button" style="margin-top: auto; display: flex; align-items: center; gap: 12px; min-height: 56px; padding: 0 18px; border: 0; border-radius: 28px; background: #ededed; color: #4c4c4c; font-size: 16px">{ic("search")}Any stock, fund, index or scan</button></section>'''
page('MapHome','Map: home',F,'',mh,1010,D,WH)
d,X,Y=linec(390,330,WH,lo=322,hi=440)
ms=f'''<div style="display: flex; align-items: center; padding: 8px 8px 0"><a href="MapHome.dc.html" aria-label="Back to the map" style="width: 44px; height: 44px; display: grid; place-items: center; color: {WH}">{ic("back")}</a><span style="flex: 1; font-size: 17px; font-weight: 600">Tata Power</span>{ib("star","Stop following",WH)}</div>
<div style="padding: 10px 20px 0"><h1 style="margin: 0; font-size: 60px; font-weight: 700; letter-spacing: -0.045em; line-height: 1">391.20</h1><p style="margin: 6px 0 0; font-size: 17px"><span style="color: #6be0a5; font-weight: 600">+2.87% today</span><span style="color: {G3}">, about even since you bought</span></p></div>
<svg viewBox="0 0 390 350" role="img" aria-label="Tata Power over three months, above the stop at 374" style="display: block; width: 100%; height: auto; margin-top: 6px"><path d="{d} L390 350 L0 350Z" fill="#1d5f41"></path><path d="{d}" fill="none" stroke="#6be0a5" stroke-width="3"></path><line x1="0" x2="390" y1="{Y(428):.0f}" y2="{Y(428):.0f}" stroke="{WH}" stroke-dasharray="2 6"></line><text x="20" y="{Y(428)-9:.0f}" font-size="14" font-weight="600" fill="{WH}">Target 428</text><line x1="0" x2="390" y1="{Y(374):.0f}" y2="{Y(374):.0f}" stroke="#ffe14d" stroke-width="2"></line><text x="20" y="{Y(374)-9:.0f}" font-size="14" font-weight="600" fill="#ffe14d">Stop 374</text></svg>
<div style="background: #1d5f41; padding-bottom: 14px">{chips(("1M","3M","1Y","5Y","Max"),"3M","How far back")}</div>
<section style="margin-top: -2px; padding: 20px 20px 22px; background: {WH}; color: {D}; flex: 1; display: flex; flex-direction: column"><h2 style="margin: 0; font-size: 26px; font-weight: 700; letter-spacing: -0.02em; line-height: 1.2">Hold your 100. Sell under ₹374, or at ₹428.</h2><p style="margin: 8px 0 0; font-size: 16px; color: #565656">You would lose about ₹1,800 at the stop, or make about ₹3,600 at the target.</p>
<details style="margin-top: 14px; border-top: 1px solid #dedede"><summary style="display: flex; justify-content: space-between; align-items: center; min-height: 56px; font-size: 17px; font-weight: 600; list-style: none; cursor: pointer">Why this plan<span style="font-weight: 400; color: #565656">4 of 5 checks</span></summary><p style="margin: 0 0 14px; color: #565656">Uptrend, pulled back, turned up on volume, stronger than the Nifty 500. Its weekly trend is still flat.</p></details>
<details style="border-top: 1px solid #dedede"><summary style="display: flex; justify-content: space-between; align-items: center; min-height: 56px; font-size: 17px; font-weight: 600; list-style: none; cursor: pointer">Did such plans work?<span style="font-weight: 600; color: #b23327">Lost 1.9% a year</span></summary><p style="margin: 0 0 14px; color: #565656">The Nifty 500 made 12.0% a year over the same years.</p></details>
<details style="border-top: 1px solid #dedede"><summary style="display: flex; justify-content: space-between; align-items: center; min-height: 56px; font-size: 17px; font-weight: 600; list-style: none; cursor: pointer">Your notes<span style="font-weight: 400; color: #565656">1 note</span></summary><p style="margin: 0 0 14px; color: #565656">Waiting for the pullback to hold.</p></details>
<div style="display: flex; gap: 10px; margin-top: auto; padding-top: 14px"><button type="button" style="flex: 1; min-height: 56px; border: 0; border-radius: 28px; background: {D}; color: {WH}; font-size: 17px; font-weight: 700">I sold it</button><button type="button" style="flex: 1; min-height: 56px; border: 0; border-radius: 28px; background: #ededed; color: {D}; font-size: 17px; font-weight: 600">What if I sell?</button></div></section>'''
page('MapStock','Map: a stock',F,'',ms,1060,D,WH)

# ───────── the canvas page
P=f'{OUT}/canvas.json'; i=json.load(open(P,encoding='utf8'))
i['pages']=[p for p in i['pages'] if p['id'] not in ('scratch','signal')]+[{'id':'scratch','name':'From scratch'},{'id':'signal','name':'Signal'}]
i['launch']={'view':'canvas','page':'signal'}
i['notes']={k:v for k,v in i['notes'].items() if v.get('page') not in ('scratch','signal')}
def place(pg,groups):
    x=0
    for key,t,bs in groups:
        i['notes'][pg+'-'+key]={'x':x,'y':-300,'text':t,'kind':'title1','maxW':470*len(bs)-80,'page':pg}
        for f,l in bs:
            n=f+'.dc.html'; h=int(re.search(r'width: 390px; height: (\d+)px',open(f'{OUT}/{n}',encoding='utf8').read())[1])
            i['boards'][n]={'x':x,'y':0,'w':390,'h':h,'title':l,'page':pg,'is_interactive':True}
            if n not in i['order']: i['order'].append(n)
            x+=470
        x+=160
place('signal',(('today','Works with the app as it is',(('SignalNow','Now'),('SignalStock','A stock you own'),('SignalMarkets','Markets'))),
    ('later','Needs parts that are not built yet, made-up results',(('SignalMixed','Now, with automatic and paper trades'),('SignalOwn','Own: stocks, funds, gold and silver'),('SignalStrategy','A strategy: test, paper, real money'),('SignalFund','A mutual fund with a SIP'),('SignalEtf','An ETF, evaluated')))))
place('scratch',(('agenda','Agenda: a to-do list with dates',(('AgendaDay','Agenda: Opening screen'),('AgendaStock','Agenda: A stock you own'))),
    ('map','Map: all you own in one picture',(('MapHome','Map: Opening screen'),('MapStock','Map: A stock you own')))))
open(P,'w',encoding='utf8',newline='\n').write(json.dumps(i,ensure_ascii=False,indent=1)+'\n')
