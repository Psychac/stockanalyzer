# Manual checks

What is still open, grouped by what you need at hand. Tick a box when what you see matches. If it does not, write what you saw under it. Finished checks are removed; git keeps them.

**29 open, as of 1 Jan 2027.** Claude can do the 9 marked **[Claude]** in Chrome, once you have signed in to the broker there yourself. The other 20 need you, your phone, or an event that has not happened yet.

**This file is public.** Never write a password, key, token, account number, amount or number of shares in it.

| Group | Open |
| --- | --- |
| [A. Phone](#a-phone) | 4 |
| [B. Phone on mobile data](#b-phone-on-mobile-data) | 1 |
| [C. Groww and ICICI apps](#c-groww-and-icici-apps) | 7 |
| [D. Your own judgement](#d-your-own-judgement) | 6 |
| [E. On a trading day](#e-on-a-trading-day) | 2 |
| [F. Only when it happens](#f-only-when-it-happens) | 6 |
| [G. Exchange sites and tax](#g-exchange-sites-and-tax) | 3 |

Decisions waiting for you are in [choices-to-review.md](choices-to-review.md). Problems already found are in the plan, under [Known problems](plan.md#known-problems).

## A. Phone

Touch, swipe, Back, smooth scrolling, light and dark, and sync between two devices were checked on 1 Jan 2027 in Chrome's phone mode. This is what it cannot show.

- [ ] **New version.** Close the app fully and open it again. Search SBCL on NSE: 24 Dec 2026 shows about -0.8%, not a fall of 67%. Do this on every device.
- [ ] **Your chart averages.** The ones you had switched on before are still there, as chips under the chart.
- [ ] **Notch.** The top row is below it. *(The bottom menu was right.)*
- [ ] **Home screen.** Export a backup first. Then remove the old app and add it again: the name is Advofin and the icon is the "A".

## B. Phone on mobile data

- [ ] Open a stock you have not opened before, with 3 indicators, and tap **5 yr**: under 2 seconds. *(2.1 to 2.3 seconds on an emulated 4G phone.)*

## C. Groww and ICICI apps

- [ ] **[Claude]** **ICICI import.** Before you save, compare every stock, its shares and its average price with the ICICI app. Any stock it did not recognise: ______
- [ ] **Dates from ICICI.** Mine → **Import from ICICI Direct**, and wait about two minutes. Open a few stocks in the preview and compare the trades with ICICI's transaction history. Tata Motors should show 38 shares with the dates of the old ones. Then save. Wrong or missing: ______
- [ ] **[Claude]** **Import again.** Give an imported stock its purchase date, then import once more: nothing changes, and the date stays.
- [ ] **[Claude]** **Add one Groww stock** by hand. Value and gain match the Groww app.
- [ ] **[Claude]** **Paste a list** of your Groww holdings. Compare the preview with the Groww app before you save.
- [ ] **[Claude]** **Total in the evening.** After the update, total value and the day's change match Groww and ICICI together. *(Small differences are normal if you traded that day.)*
- [ ] **[Claude]** **What if I sell?** Value and gain match your broker's app. *(The charges are Upstox's rates.)*
- [ ] **Order note.** Copy it from an open entry and paste it somewhere. Your broker accepts the limit and stop prices.

## D. Your own judgement

- [ ] **Limits.** Settings → Risk and sizing: 5 open trades, 2% at risk, 3% lost in a month, a pause 10% below your best, 10% of your money in swing trades. The capital is what you really plan to trade with.
- [ ] **Large holdings.** Warnings above 12% in a stock and 30% in a sector suit you.
- [ ] **Groups.** Mark the stocks you hold as trades as Swing. Mine → Groups then shows how your money is divided, on both devices.
- [ ] **Sectors.** They make sense. A stock under "Sector not known" that matters to you: ______
- [ ] **Gold and silver.** Enter what you usually buy each week. Every such fund is counted, and the amount goes down once you enter this week's purchase.
- [ ] **Charges.** Compare the contract note of a delivery trade with Settings → Risk and sizing. The broker you will use for swing trades: ______

## E. On a trading day

With ICICI Breeze connected:

- [ ] **[Claude]** **Morning.** The chip at the top says Pre-open from 09:00 and Open from 09:15.
- [ ] **[Claude]** **Live portfolio.** Mine says Live with the time, and the value and day's change match the ICICI app. BSE holdings stay at their last close, and the page says how many are live.

## F. Only when it happens

- [ ] **A stock you own has a split or bonus.** Mine asks about it. Check the new number of shares with your broker before you say yes.
- [ ] **A week without changes.** Mine asks whether the Groww account is still right. Tap Nothing changed: it goes away on the other device too.
- [ ] **Against the Nifty 500.** Mine → 1Y and All. The sentence sounds right for what you know of your stocks. Nothing is left out that you can explain, and **Give the dates** brings the Groww holdings in.
- [ ] **The page of a stock.** Go through everything you own with the arrows. What it says to do is what you would expect, and the paid price, gain and points are right. On a phone, a swipe sideways goes to the next one, and **Full chart** also works lying on its side.
- [ ] **A stock bought a year ago** becomes long-term the day after 12 full months.
- [ ] **A weak holding is named.** Compare its close, 200-day average and 52-week high with another site. *(None on 1 Jan 2027.)*
- [ ] **Two or more real trades are open.** The number of separate bets makes sense, for example for two banks.
- [ ] **Before you file tax with the app.** The income tax site or your accountant confirms the rates and the order of losses.

## G. Exchange sites and tax

- [ ] **[Claude]** **Tax report.** Enter last year's sales of one account with their purchases, and compare 2025-26 with that broker's report. A gold ETF must not be under Shares. Set your highest tax slab at the bottom.
- [ ] **BSE's splits and bonuses.** On BSE's site, open corporate actions for equities, choose December 2026, and save the file as `docs/samples/bse-corporate-actions.csv`. *(BSE refuses automatic downloads.)*
- [ ] **SBCL in that file.** Its bonus of 24 Dec is there: ______
