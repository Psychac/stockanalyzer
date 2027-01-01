"""Draws the proposed structure (Today, Portfolio, Swing, Markets, and a stock you are in) into ../canvas as Next*.dc.html.

python draw_next.py

It uses the style and the parts of draw.py, without drawing its screens again. Every figure is a sample, worked out below so that the screens agree.
"""
import os
HERE=os.path.dirname(os.path.abspath(__file__))
__file__=os.path.join(HERE,'draw.py')
exec(open(__file__,encoding='utf8').read().split('# Only the generated boards')[0])

def inr(n):
    s=str(round(abs(n))); a,b=s[:-3],s[-3:]; g=[]
    while a: g.insert(0,a[-2:]); a=a[:-2]
    return ('−' if n<0 else '')+'₹'+','.join(g+[b])
# name, sector, shares, paid, last, today %
H=[('ICICI Bank','Financial Services',90,1105,1387.40,.62),('HDFC Bank','Financial Services',120,812,982.35,.31),('ITC','Consumer goods',200,402.50,431.20,.18),('Reliance Industries','Oil and gas',60,1298,1412.60,1.24),
   ('Tata Consultancy','Information Technology',25,3540,3286,-.68),('Sun Pharma','Healthcare',45,1650,1812,.44),('Maruti Suzuki','Automobile',6,11900,12840,.85),('Infosys','Information Technology',50,1385,1498.75,-1.12),
   ('Titan Company','Consumer goods',20,3300,3610,1.05),('Gold ETF','Gold and silver',700,78.40,101.05,.52),('Silver ETF','Gold and silver',150,104,137.60,.90)]
H.sort(key=lambda h:-h[2]*h[4])
TOTAL=sum(h[2]*h[4] for h in H); PAID=sum(h[2]*h[3] for h in H); DAY=sum(h[2]*(h[4]-h[4]/(1+h[5]/100)) for h in H)
part=lambda h:h[2]*h[4]/TOTAL*100
OVER=[h for h in H if part(h)>12]
SECT={}
for h in H: SECT[h[1]]=SECT.get(h[1],0)+part(h)
SECT=sorted(SECT.items(),key=lambda x:-x[1])
CAP=500000
# name, shares, paid, last, stop
TR=[('Larsen & Toubro',12,4125,3948,3960),('Tata Power',100,392,391.20,374)]
USED=sum(x[1]*x[2] for x in TR); RISK=sum(x[1]*(x[2]-x[4]) for x in TR)/CAP*100; SWINGMAX=(TOTAL+CAP)*.2

I.update({'today':'<path d="M5 5h14v15H5zM5 10h14M9 3v4M15 3v4M9 15l2 2 4-4"></path>','portfolio':'<path d="M4 8h16v11H4zM9 8V5h6v3M4 13h16"></path>','down':'<path d="m6 9 6 6 6-6"></path>'})
def nav(t,act):
    s=''
    for n,l,f in (('today','Today','Today'),('portfolio','Portfolio','Portfolio'),('swing','Swing','Swing'),('markets','Markets','Markets')):
        on=n==act; c=t['ink'] if on else t['mute']
        s+=f'<a href="{t["n"]}{f}.dc.html" {'aria-current="page"' if on else ""} style="flex: 1; min-height: 56px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; font-size: 12px; font-weight: {600 if on else 500}; color: {c}; text-decoration: none">{ic(n)}<span>{l}</span></a>'
    return f'<nav aria-label="Main" style="display: flex; margin-top: auto; background: {t["panel"]}; padding: 4px 8px 10px">{s}</nav>'
def head(t): return top(t,DATE,right=f'<span style="display: flex">{iconbtn("search","Search stocks",t["ink"])}{iconbtn("conf","Settings",t["ink"])}</span>')
def h1(t,x,sub=''): return f'<div style="padding: 0 20px 4px"><h1 style="margin: 0; font-size: 25px; font-weight: 600; letter-spacing: -0.015em; line-height: 1.16; text-wrap: balance">{x}</h1>'+(f'<p style="margin: 6px 0 0; color: {t["mute"]}">{sub}</p>' if sub else '')+'</div>'
def btn(t,x,main=False): return f'<button type="button" style="min-height: 44px; padding: 0 16px; border: 0; border-radius: 22px; background: {t["acc"] if main else t["soft"]}; color: {t["onacc"] if main else t["ink"]}; font-size: 14px; font-weight: 600">{x}</button>'
def note(t,x,m=8): return f'<p style="margin: {m}px 0 0; font-size: 13px; color: {t["mute"]}">{x}</p>'
def tint(t,x): return f'<p style="margin: 10px 0 0; padding: 12px; border-radius: 12px; background: {t["hint"][0]}; font-size: 14px">{x}</p>'
def need(t,who,what,more='',href=None,extra=''):
    c=t['hint'][1]; body=f'<span style="flex: 1; min-width: 0"><span style="display: block; font-size: 13px; font-weight: 600; color: {c}">{who}</span><span style="display: block; margin-top: 2px; font-size: 16px; font-weight: 600; line-height: 1.35">{what}</span>'+(f'<span style="display: block; margin-top: 2px; font-size: 13px">{more}</span>' if more else '')+'</span>'
    st='display: flex; align-items: center; gap: 12px; padding: 11px 14px 11px 18px; color: '+t['ink']+'; text-decoration: none'
    return f'<a href="{href}" style="{st}">{body}{ic("chev",20,c)}</a>' if href else f'<div style="{st}">{body}</div>'+(f'<div style="display: flex; gap: 8px; padding: 0 18px 10px">{extra}</div>' if extra else '')
def needs(t,x): return f'<section aria-label="Needs you" style="margin: 14px 16px 0; padding: 5px 0; border-radius: {t["r"]}px; background: {t["hint"][0]}">{x}</section>'
def link(t,a,b,href='#',right=''): return f'<a href="{href}" style="display: flex; align-items: center; gap: 12px; margin: 12px 16px 0; padding: 14px 14px 14px 18px; min-height: 44px; box-sizing: border-box; border-radius: {t["r"]}px; background: {t["panel"]}; color: {t["ink"]}; text-decoration: none"><span style="flex: 1; min-width: 0"><span style="display: block; font-size: 16px; font-weight: 600">{a}</span><span style="display: block; font-size: 13px; color: {t["mute"]}">{b}</span></span>{right}{ic("chev",20,t["mute"])}</a>'
def fold(t,a,b,inner,open_=False): return f'<details {"open" if open_ else ""} style="margin: 12px 16px 0; border-radius: {t["r"]}px; background: {t["panel"]}"><summary style="display: flex; align-items: center; gap: 12px; padding: 14px 14px 14px 18px; cursor: pointer; list-style: none"><span style="flex: 1; min-width: 0"><span style="display: block; font-size: 16px; font-weight: 600">{a}</span><span style="display: block; font-size: 13px; color: {t["mute"]}">{b}</span></span>{ic("down",20,t["mute"])}</summary><div style="padding: 0 18px 16px">{inner}</div></details>'
def meter(t,l,v,p): return f'<div style="margin-top: 12px"><div style="display: flex; justify-content: space-between; gap: 12px; font-size: 14px"><span>{l}</span><span style="font-weight: 600">{v}</span></div><div style="height: 6px; margin-top: 6px; border-radius: 3px; background: {t["soft"]}"><div style="width: {min(p,100):.0f}%; height: 6px; border-radius: 3px; background: {t["ink"]}"></div></div></div>'
market=lambda t: link(t,f'Nifty 50 <span style="color: {t["up"]}">+0.42%</span>, more stocks rose than fell','Risk-on since 10 Nov: new trades are fine',t['n']+'Markets.dc.html')
TESTED='On past prices, Breakout plans lost 3.2% a year, while the Nifty 500 made 12.0%. Do not use them with real money.'
NT={"TATAPOWER":"In a trade, stop at ₹374","RELIANCE":"Forming, needs a close above ₹1,420","HDFCBANK":"No setup","TCS":"Below its 50-day average","INFY":"Below its 50-day average"}
def mylist(t,hot=True): return box(t,h2(t,'Your stocks')+filt(t)+rowlink(t,'','Bharat Electronics','Breakout entry is open' if hot else 'No setup','402.65',1.35,5,hot=hot,href='#')+''.join(rowlink(t,n,f,NT[n],v,x,k,href=t['n']+'Stock.dc.html' if n=='TATAPOWER' else '#') for n,f,v,x,k in WS))
def today(t): return head(t)+h1(t,'One trade is at its stop, and one entry is open.')+needs(t,
    need(t,'Larsen &amp; Toubro','At or below your stop. Your plan says to sell.','₹3,948 on Thu 24 Dec, stop ₹3,960','#')
    +need(t,'Bharat Electronics','Breakout entry is open. Buy for up to ₹406, get out below ₹389.','On past prices, Breakout plans lost money.','#')
    +need(t,'Gold, this week','Buy ₹3,000 of gold.','7.9% of your holdings, inside your range','#')
    +need(t,'Groww','Not updated for 9 days. Is it still right?','',None,btn(t,'Nothing changed')+btn(t,'Add changes')))+market(t)+mylist(t)
def quiet(t): return head(t)+h1(t,'Nothing needs you today.','Your 2 open trades are above their stops, and no entry is open.')+market(t)+mylist(t,False)
def stake(t,h):
    g=(h[4]/h[3]-1)*100
    return f'<a href="#" style="display: flex; align-items: center; gap: 12px; min-height: 58px; text-decoration: none; color: {t["ink"]}"><span style="flex: 1; min-width: 0"><span style="display: block; font-size: 16px; font-weight: 600">{h[0]}</span><span style="display: block; font-size: 13px; color: {t["mute"]}">{h[2]} at {h[3]:,.2f}, {part(h):.1f}% of all</span></span><span style="display: flex; flex-direction: column; text-align: right"><span style="font-size: 16px; font-weight: 600">{inr(h[2]*h[4])}</span>{chg(t,g)}</span></a>'
def portfolio(t):
    g=TOTAL-PAID
    hero=f'<div style="padding: 0 20px"><h1 style="margin: 0; font-size: 14px; font-weight: 400; color: {t["mute"]}">Your holdings</h1><div style="font-size: 40px; font-weight: 600; letter-spacing: -0.02em; line-height: 1.2">{inr(TOTAL)}</div><div style="font-weight: 600; color: {t["up"]}">Today +{inr(DAY)}, +{DAY/(TOTAL-DAY)*100:.2f}%</div><div>In all up <span style="font-weight: 600; color: {t["up"]}">{inr(g)}, +{g/PAID*100:.2f}%</span></div></div>'
    names=' and '.join(h[0] for h in OVER)
    warn=f'<details style="margin: 14px 16px 0; border-radius: {t["r"]}px; background: {t["hint"][0]}"><summary style="display: flex; align-items: center; gap: 12px; padding: 13px 14px 13px 18px; cursor: pointer; list-style: none"><span style="flex: 1"><span style="display: block; font-size: 16px; font-weight: 600">2 things to look at</span><span style="display: block; font-size: 13px">Too much in {names}. Groww not updated for 9 days.</span></span>{ic("down",20,t["hint"][1])}</summary><div style="padding: 0 18px 14px; font-size: 14px">'+''.join(f'<p style="margin: 0 0 8px"><b>{h[0]}</b> is {part(h):.1f}%. Your most is 12%, so it is about {inr(h[2]*h[4]-TOTAL*.12)} over.</p>' for h in OVER)+f'<p style="margin: 0 0 8px"><b>Groww</b>: did you buy or sell anything since 15 Dec?</p><div style="display: flex; gap: 8px">{btn(t,"Nothing changed")}{btn(t,"Add changes")}</div></div></details>'
    rows=box(t,f'<div style="display: flex; justify-content: space-between; align-items: center"><h2 style="margin: 0; font-size: 18px; font-weight: 600">{len(H)} holdings</h2>{btn(t,"Add")}</div>'+''.join(stake(t,h) for h in H[:6])+f'<button type="button" style="min-height: 44px; border: 0; padding: 0; background: none; color: {t["ink"]}; font-size: 14px; font-weight: 600; text-decoration: underline; text-underline-offset: 4px">Show all {len(H)}</button>')
    div=fold(t,'How it is divided',f'{SECT[0][0]} {SECT[0][1]:.0f}%, {SECT[1][0]} {SECT[1][1]:.0f}%',''.join(meter(t,n,f'{p:.1f}%',p) for n,p in SECT))
    return head(t)+hero+warn+rows+div+link(t,'Gold and silver','Buy ₹3,000 of gold this week')+link(t,'Tax and holding periods','2 holdings become long-term by March. Report for 2026-27')
def trade(t,x,stop):
    n,q,p,l,s=x; g=(l/p-1)*100
    return box(t,h2(t,n,'Real money')+f'<p style="margin: 6px 0 0">{q} at ₹{p:,.0f}, now ₹{l:,.2f} {chg(t,g)}</p>'+(f'<p style="margin: 10px 0 0; padding: 12px; border-radius: 12px; background: {t["hint"][0]}; font-weight: 600">At or below your stop of ₹{s:,}. Your plan says to sell.</p>' if stop else note(t,f'Stop ₹{s:,}, {(l/s-1)*100:.1f}% below the price',4))+f'<div style="display: flex; gap: 8px; margin-top: 12px">{btn(t,"I sold it",stop)}{btn(t,"Details")}</div>')
def swing(t):
    sc=''.join(f'<a href="#" style="display: flex; align-items: center; gap: 12px; padding: 9px 0; text-decoration: none; color: {t["ink"]}"><span style="flex: 1; min-width: 0"><span style="display: block; font-size: 16px; font-weight: 600">{n}</span><span style="display: block; font-size: 13px; color: {t["mute"]}">{d}</span></span><span style="min-width: 40px; height: 40px; display: grid; place-items: center; border-radius: 20px; background: {t["soft"]}; font-weight: 700">{c}</span></a>' for n,c,d in SC[:4])
    return head(t)+h1(t,'2 open trades, 1 at its stop.','Risk-on: new trades are fine, within your limits.')+trade(t,TR[0],True)+trade(t,TR[1],False)+box(t,h2(t,'Room for a new trade')+meter(t,'Open trades','2 of 5',40)+meter(t,'Capital at risk',f'{RISK:.1f}% of 2%',RISK/2*100)+meter(t,'In swing trades',f'{inr(USED)} of {inr(SWINGMAX)}',USED/SWINGMAX*100))+box(t,h2(t,'Find a trade','NSE, Thu 24 Dec')+sc+f'<div style="display: flex; gap: 8px; margin-top: 10px">{btn(t,"All 7 scanners")}{btn(t,"Make your own")}</div>')+link(t,'Finished trades','3 so far, made ₹1,207 after charges')+link(t,'Do the strategies work?',f'<span style="color: {t["down"]}; font-weight: 600">Lost 9.8% a year</span> on all past years. Nifty 500: +12.0%')
def stock(t):
    s=shead(t).replace(t['m'],t['n']+'Swing.dc.html').replace('Back to Markets','Back to Swing').replace('A pullback entry is open. 4 of 5 checks agree.','You are in a trade. It is 4.6% above your stop.')
    mine_=box(t,h2(t,'Your trade','Real money')+f'<p style="margin: 6px 0 0; font-size: 18px; font-weight: 600; line-height: 1.35">100 at ₹392. Get out below <span style="color: {t["down"]}">₹374</span>. Next target <span style="color: {t["up"]}">₹428</span>.</p>'+note(t,f'Down {inr(80)} so far. You would lose about {inr(1800)} at the stop, before charges.')+f'<div style="display: flex; gap: 8px; margin-top: 12px">{btn(t,"I sold it",True)}{btn(t,"Details")}</div>')
    p=box(t,h2(t,'Pullback','4 of 5 checks')+f'<p style="margin: 8px 0 0">The entry is still open, but you are in this stock already. Buying more would repeat the same bet.</p>'+tint(t,'On past prices, Pullback plans lost 1.9% a year, while the Nifty 500 made 12.0%. Do not use them with real money.')+f'<h3 style="margin: 16px 0 0; font-size: 15px; font-weight: 600">Why</h3><ul style="margin: 2px 0 0; padding: 0; list-style: none">{chk(t,"")}</ul>')
    return s+mine_+chartbox(t)+p+fold(t,'Breakout','No setup','<p style="margin: 0">It is not near its 20-day high.</p>')+fold(t,'Your notes','Researching. Waiting for the pullback to hold','')+fold(t,'Delivery','52%, usually 44%','')
def markets(t):
    mood=box(t,h2(t,'Risk-on','since 10 Nov')+'<p style="margin: 4px 0 0">New trades are fine, within your limits.</p>'+note(t,'Nifty 500 closed 5.1% above its 200-day average. Its 50-day average is above the 200-day one, and not falling.'))
    return head(t)+hero(t).replace(ask(t),'').replace(f'color: {t["down"]}">−2.10%',f'color: {t["mute"]}">−2.10%')+mood+breadth(t)+movers(t)+link(t,'ETFs','Index, gold, sector and other funds you buy like a share')
SCREENS=[('Today','Today, something to do',today,'today'),('Quiet','Today, nothing to do',quiet,'today'),('Portfolio','Portfolio',portfolio,'portfolio'),('Swing','Swing',swing,'swing'),('Stock','A stock you are in',stock,'swing'),('Markets','Markets',markets,'markets')]
NOT_ADVICE='Suggestions from fixed rules, not investment advice. Tested on past prices, Breakout and Pullback plans lost money. '
# Measured in Chrome with the Geist font. Measure again when a screen gets longer or shorter.
HEIGHT=dict(Today=1319,Quiet=901,Portfolio=1161,Swing=1450,Stock=1751,Markets=1098)
if __name__=='__main__':
    idx=json.load(open(OUT+'/canvas.json',encoding='utf8'))
    idx['launch']={'view':'canvas','page':'next'}
    y=0
    for t in FINAL:
        t['n']='Next'+('' if t['mode']=='light' else 'Dark')
        idx['notes']['next-'+t['mode']]={'x':0,'y':y-300,'text':f'Proposed, {t["mode"]}','kind':'title1','maxW':1800,'page':'next'}
        for i,(f,title_,draw,tab) in enumerate(SCREENS):
            name=f'{t["n"]}{f}.dc.html'; HT[name]=HEIGHT[f]
            out(name,f'Proposed {t["mode"]}, {title_}',t,draw(t)+foot(t,NOT_ADVICE+SAMPLE)+nav(t,tab))
            idx['boards'][name]=dict(x=i*470,y=y,w=390,h=HEIGHT[f],title=f'Proposed {t["mode"]}: {title_}',page='next',is_interactive=True)
            if name not in idx['order']: idx['order'].append(name)
        y+=max(HEIGHT.values())+440
    json.dump(idx,open(OUT+'/canvas.json','w',encoding='utf8',newline='\n'),ensure_ascii=False,indent=1)
    print('total',inr(TOTAL),'over',[h[0] for h in OVER],'sectors',[(a,round(b,1)) for a,b in SECT],'gold',round(part([h for h in H if h[0]=='Gold ETF'][0]),1),'risk',round(RISK,2))
