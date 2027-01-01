# Manual checks

What is still open, grouped by what you need at hand. Tick a box when what you see matches. If it does not, write what you saw under it. Finished checks are removed; git keeps them.

**40 open, as of 1 Jan 2027:** 38 for you, 2 for Claude.

**This file is public.** Never write a password, key, token, account number, amount or number of shares in it.

| Group | Open |
| --- | --- |
| [A. Phone](#a-phone) | 10 |
| [B. Phone on mobile data](#b-phone-on-mobile-data) | 2 |
| [C. Groww and ICICI apps](#c-groww-and-icici-apps) | 8 |
| [D. Your own judgement](#d-your-own-judgement) | 6 |
| [E. On a trading day](#e-on-a-trading-day) | 2 |
| [F. Only when it happens](#f-only-when-it-happens) | 6 |
| [G. Exchange sites and tax](#g-exchange-sites-and-tax) | 4 |
| [H. For Claude](#h-for-claude) | 2 |

Decisions waiting for you are in [choices-to-review.md](choices-to-review.md). Problems already found are in the plan, under [Known problems](plan.md#known-problems).

## A. Phone

- [ ] **New version.** Close the app fully and open it again. Search SBCL on NSE: 24 Dec 2026 shows about -0.8%, not a fall of 67%. Do this on every device.
- [ ] **Your chart averages.** The ones you had switched on before are still there, as chips under the chart.
- [ ] **Touch on a chart.** Press and hold: the numbers follow your finger, and go back to the last bar when you let go. Up and down scrolls the page; sideways and pinching move the chart.
- [ ] **Layouts.** Save one for all stocks. Within a minute the laptop has it, with the same chart.
- [ ] **Paper trade.** In the journal, add one and sell part of it. The laptop shows the same. Then remove it.
- [ ] **Star and swipe.** Star Nifty 50. Under Your stocks, swipe its row left, then tap Undo. The swipe must not take you back a page.
- [ ] **Back button.** It goes from a stock to the list, at the place you left it.
- [ ] **Light and dark.** Change the phone's setting: every page follows, an open chart too. Text is easy to read, and nothing sits under the notch or the bottom bar.
- [ ] **Smoothness.** Scrolling is smooth on Markets and on a stock page. Swing → Test the strategies → The last year: the page stays smooth. Seconds it took: ______
- [ ] **Home screen.** Export a backup first. Then remove the old app and add it again: the name is Advofin and the icon is the "A".

## B. Phone on mobile data

- [ ] Close the app fully and open it on a stock page: the chart is there in under 2 seconds.
- [ ] Open a stock you have not opened before, with 3 indicators, and tap **5 yr**: under 2 seconds.

## C. Groww and ICICI apps

- [ ] **ICICI import.** Before you save, compare every stock, its shares and its average price with the ICICI app. Any stock it did not recognise: ______
- [ ] **Import again.** Give an imported stock its purchase date, then import once more: nothing changes, and the date stays.
- [ ] **Add one Groww stock** by hand. Value and gain match the Groww app.
- [ ] **Paste a list** of your Groww holdings. Compare the preview with the Groww app before you save.
- [ ] **Sync.** A new holding appears on the other device. Sign out there and Portfolio hides it; sign in and it is back.
- [ ] **Total in the evening.** After the update, total value and the day's change match Groww and ICICI together. *(Small differences are normal if you traded that day.)*
- [ ] **What if I sell?** Value and gain match your broker's app. *(The charges are Upstox's rates.)*
- [ ] **Order note.** Copy it from an open entry and paste it somewhere. Your broker accepts the limit and stop prices.

## D. Your own judgement

- [ ] **Limits.** More → Risk and sizing: 5 open trades, 2% at risk, 3% lost in a month, a pause 10% below your best, 10% of your money in swing trades. The capital is what you really plan to trade with.
- [ ] **Large holdings.** Warnings above 12% in a stock and 30% in a sector suit you.
- [ ] **Groups.** Mark the stocks you hold as trades as Swing. Portfolio → Groups then shows how your money is divided, on both devices.
- [ ] **Sectors.** They make sense. A stock under "Sector not known" that matters to you: ______
- [ ] **Gold and silver.** Enter what you usually buy each week. Every such fund is counted, and the amount goes down once you enter this week's purchase.
- [ ] **Charges.** Compare the contract note of a delivery trade with More → Risk and sizing. The broker you will use for swing trades: ______

## E. On a trading day

With ICICI Breeze connected:

- [ ] **Morning.** The chip at the top says Pre-open from 09:00 and Open from 09:15.
- [ ] **Live portfolio.** Portfolio says Live with the time, and the value and day's change match the ICICI app. BSE holdings stay at their last close, and the page says how many are live.

## F. Only when it happens

- [ ] **A stock you own has a split or bonus.** Portfolio asks about it. Check the new number of shares with your broker before you say yes.
- [ ] **A week without changes.** Portfolio asks whether the Groww account is still right. Tap Nothing changed: it goes away on the other device too.
- [ ] **A stock bought a year ago** becomes long-term the day after 12 full months.
- [ ] **A weak holding is named.** Compare its close, 200-day average and 52-week high with another site. *(None on 1 Jan 2027.)*
- [ ] **Two or more real trades are open.** The number of separate bets makes sense, for example for two banks.
- [ ] **Before you file tax with the app.** The income tax site or your accountant confirms the rates and the order of losses.

## G. Exchange sites and tax

- [ ] **Tax report.** Enter last year's sales of one account with their purchases, and compare 2025-26 with that broker's report. A gold ETF must not be under Shares. Set your highest tax slab at the bottom.
- [ ] **BSE's splits and bonuses.** On BSE's site, open corporate actions for equities, choose December 2026, and save the file as `docs/samples/bse-corporate-actions.csv`. *(BSE refuses automatic downloads.)*
- [ ] **SBCL in that file.** Its bonus of 24 Dec is there: ______
- [ ] **Closing auction.** NSE's page of market timings says 15:15 to 15:35 for stocks with futures and options.

## H. For Claude

- [ ] **Fetch again**, for a day about a week back: it ends with "Fetched again from …", and a stock has the same prices as before.
- [ ] **Number of stocks** per exchange is not wildly different from before the rebuild. Now: 2,685 on NSE and 1,968 on BSE.
