# For you: what only you can do or check

These need the exchange sites, a broker login, a real phone or your own judgement. Work from the top. Tick a box when what you see matches; if it does not, write what you saw next to it. Finished checks are removed from time to time.

**This file is public.** Never write a password, key, token, account number, amount or number of shares in it.

1. [Going live](#1-going-live)
2. [After the rebuild](#2-after-the-rebuild)
3. [Older prices, back to 2005](#3-older-prices-back-to-2005)
4. [Charts](#4-charts)
5. [Live prices](#5-live-prices)
6. [Holdings](#6-holdings)
7. [Portfolio, tax, gold and silver](#7-portfolio-tax-gold-and-silver)
8. [Swing trades](#8-swing-trades)
9. [On a real phone](#9-on-a-real-phone)
10. [Files and facts to find](#10-files-and-facts-to-find)

**Decisions waiting for you** are in [choices-to-review.md](choices-to-review.md), the ones to look at first on top, and under [Open questions](plan.md#open-questions) in the plan.

## 1. Going live

`advofin-splits` is merged, and everything below builds on it. A rebuild done before the merge does not count.

- [ ] Wait until Vercel shows the new version of `main` as ready. Then open the live app, not a preview: a preview shares the live app's data.
- [ ] More → **Data and jobs** → **Rebuild all**. Leave it open until it says Done, a few minutes; the app shows the old data meanwhile. *(Without this the nightly run does it, which may take two nights.)*
- [ ] Close the app fully on each device and open it again. It downloads the prices once more, about 6 MB per exchange. *(Until then, stocks with a split can show a jump.)*

## 2. After the rebuild

### Sources

Several files were only ever downloaded from the home PC, not from Vercel. After a nightly run, look at More → **Data and jobs**:

- [ ] Every line under **Sources** says Working, with the time and day of its data. Look above all at **NSE splits and bonuses**, **NSE index closes** and the **NSE surveillance list**. If one does not, copy its message here: ______
- [ ] No warning says "Industries could not all be read". A-One Steels, a recent listing, shows Capital Goods as its sector.
- [ ] **Market holidays** has Run every night ticked. Press **Check now**: NSE's list agrees with the one in the app. The days of 2027 match the exchange's list.
- [ ] The number of stocks per exchange is somewhat lower than before, not wildly different.
- [ ] **Fetch again**: pick a day about a week back. It ends with "Fetched again from …", and a stock you know has the same prices as before.
- [ ] When one exchange's file is late one evening, Markets shows the other's new prices and says which one is behind. The next update fills it in. *(This may take a while to happen.)*

### Splits and bonuses

- [ ] Search SBCL. The chart has a mark on 24 Dec 2026 and no fall of 67%; that day was about -0.8%. **Prices as traded** shows the jump.
- [ ] The same for a BSE stock that had a split or bonus in the last year.
- [ ] If you own a stock that had one, Portfolio asks about it. Check the new number of shares with your broker before you say yes. An import made after the event should not be asked about.
- [ ] If the job warns about a split, compare that one with NSE's site.

### What stocks show

- [ ] Nifty 50 on Markets is that day's close on NSE's site.
- [ ] An NSE stock has a **Delivery** card, and the percentage matches NSE's site for five stocks. BSE stocks have no such card.
- [ ] A stock on NSE's ASM list says so on its page, with the stage and the day of the list, and has the mark ASM in Your stocks.
- [ ] An NSE SME stock shows its company name, not only its symbol, and is marked SME in search and on its page.
- [ ] A scan of BSE says how many stocks were left out as under surveillance or with unknown status. With **Include SME stocks** on, under More → **Scanners and market**, SME stocks can appear, marked.
- [ ] Markets → **ETFs**: note any fund in the wrong group, or under Others that you know: ______ An ETF's page shows no Breakout or Pullback, and a scan of NSE says how many funds it left out.

## 3. Older prices, back to 2005

After Rebuild all. This is the first real run.

- [ ] More → Data and jobs → Older prices → **Get older prices**. It takes about an hour or two with the page open. You can stop and press it again later; it goes on where it was.
- [ ] If it stops with a message, press it once more. If it says the same again, leave it: the exchange may not want to be asked from Vercel. Copy the message here: ______
- [ ] In that case it can run on the home PC: put `BLOB_READ_WRITE_TOKEN` (Vercel → Storage → the Blob store) in `app/.env`, then `npm run backfill` in `app`. The token is a secret and may stand in no other file. Never run both at the same time.
- [ ] Copy the last message here, with the first day of each exchange and any missing days: ______
- [ ] Vercel → Storage → the Blob store → Usage: note the size and the number of advanced operations: ______ *(Expected: under 500 MB and about 500 operations.)*
- [ ] Open a company you know, such as Reliance, and tap **5 yr**, then **Max**. Compare a few old closes with another site, and look for jumps on days without a split: ______
- [ ] The same for an ETF, a BSE stock, and one that changed its symbol: ______

Then test the strategies on all those years:

- [ ] Swing → **Test the strategies** → All years → **Test all years**. Keep the app open for a few minutes. Note how long it took, and the message if it stops: ______
- [ ] Note what it says for Together: the heading, the yearly result beside the index, the worst fall and the finished trades: ______
- [ ] Look up two of the **Best and worst trades** on the chart (**Max**, then **Prices as traded**). The dates and the direction should fit: ______

## 4. Charts

- [ ] The averages you had switched on before are still there, as chips under the chart.
- [ ] **+ Indicator**: add Bollinger and Supertrend, and compare their last values with another site, with the same stock, day and settings. *(Small differences are normal without the older years.)*
- [ ] On an NSE stock, add **Delivery %**: bars with an average line.
- [ ] On the phone, press and hold on the chart: the numbers follow your finger, and return to the last bar when you let go. Up and down scrolls the page; sideways and pinching move the chart.
- [ ] **Layouts**: save one for all stocks on the phone. Within a minute it is on the laptop and gives the same chart. One saved for a single stock opens with that stock only.
- [ ] On mobile data, close the app fully and open it on a stock page: the chart is there in under 2 seconds.
- [ ] On mobile data, open a stock you have not opened before, with 3 indicators, and tap **5 yr**: under 2 seconds. *(Needs part 3.)* ______

## 5. Live prices

With ICICI Breeze connected, on a trading day:

- [ ] The chip at the top says Pre-open from 09:00, Open from 09:15, Closing from 15:15 and Closed from 15:40. Tapping it opens the list of holidays.
- [ ] Portfolio says "Live" with the time, and the value and day's change agree with the ICICI app. Holdings on BSE stay at their last close, and the page says how many are live.
- [ ] After 15:40, the last price of a big stock such as Reliance is the exchange's official close. *(It comes from an auction that ends at 15:35.)*

## 6. Holdings

- [ ] Before you save an import from ICICI Direct, compare the sheet with the ICICI app: every stock, its shares and its average price. Note whether it asked for average prices, and any stock it did not recognise: ______
- [ ] Give an imported stock its purchase date, then import again: nothing has changed, and the date is kept.
- [ ] Portfolio, **Add a stock you own**: enter one from Groww. Value and gain match the Groww app, allowing for the day of the price.
- [ ] Enter a sale and remove it again: shares and average are as before.
- [ ] **Paste a list** of your Groww holdings (name, shares, average price), and compare the preview with the Groww app before you save.
- [ ] A new holding is on the other device after a sync. Sign out there and Portfolio no longer shows it; sign in and it is back.
- [ ] A week after the last change, Portfolio asks whether the Groww account is still right. Tap Nothing changed: it goes away on the other device too.

## 7. Portfolio, tax, gold and silver

- [ ] After the evening's update, total value and the day's change match Groww and ICICI together. *(Brokers may count shares traded that day in their own way.)*
- [ ] The sectors make sense. Note any stock under "Sector not known" that matters to you, if you do not mind its name being public: ______
- [ ] A stock bought about a year ago becomes long-term the day after 12 full months.
- [ ] **Groups.** Mark each stock you hold as a trade as Swing. Portfolio → Groups shows how your money is divided, on both devices.
- [ ] **Large holdings.** The warnings above 12% in a stock and 30% in a sector are right. Change the limits under More → **Risk and sizing** if they do not suit you.
- [ ] **Weak holdings.** Compare one it names with another site: its close, 200-day simple average and 52-week high.
- [ ] **Tax report.** Enter last year's sales of one account with their purchases, and compare 2025-26 with that broker's own report. A gold ETF says "Taxed as income" or "Gold and other funds", not "Shares". Set your highest tax slab at the bottom.
- [ ] Before you file with it, have the rates and the order of losses confirmed by the income tax site or your accountant.
- [ ] **What if I sell?** Compare the value and gain with your broker's app. *(The charges are Upstox's rates.)*
- [ ] **Gold and silver.** Enter what you usually buy each week. Every such fund you own is counted, the percentages look right, and the amount goes down after you enter this week's purchase.

## 8. Swing trades

- [ ] **Charges.** Compare the contract note of a delivery trade with More → Risk and sizing. Which broker will you use for swing trades? Its rates can be added: ______
- [ ] **Market mood on 3 past dates.** On another site, open the Nifty 500 (daily) with its 50-day and 200-day simple averages. For the latest close, compare them with Markets → How it is worked out. For two past dates, note the close, both averages, and the 50-day average 10 sessions earlier: ______
- [ ] **Limits.** Under More → Risk and sizing, check that these suit you: 5 open trades, 2% at risk, 3% lost in a month, a pause 10% below your best, and 10% of your money in swing trades. Check that the capital is what you really plan to trade with.
- [ ] With a very small capital, an open setup says "Do not take this one", with the reason. Put your capital back afterwards.
- [ ] **Order note.** On an open entry, copy it on the phone and paste it somewhere. The limit and stop are prices your broker accepts.
- [ ] **Journal.** Add a paper trade on the phone, sell part of it, and see the same on the laptop. Then remove it.
- [ ] **Same bet.** With two or more real trades open, do the groups and the number of separate bets make sense, for example for two banks? If not, say so and the threshold (`bets.alikePct`) can be changed.
- [ ] **Test the strategies → The last year**, on the phone. Note how long it takes and whether the page stays smooth: ______ "Not proven" is expected.

## 9. On a real phone

None of this blocks a phase.

- [ ] Every page in light and in dark: text is easy to read, and nothing sits under the notch or the bottom bar. Changing the phone's setting changes the app, including an open chart. More → **Appearance** can fix it to one.
- [ ] Scrolling is smooth on Markets and on a stock page.
- [ ] The phone's own Back button goes from a stock to the list, at the place you left it.
- [ ] Tap a group on Markets to filter. Change a stock's group and note on its page.
- [ ] Find Nifty 50 in search, tap its star and see it under Your stocks. Swipe a row left to remove it, then Undo. The swipe does not take you back a page.
- [ ] The plan sentence on a stock matches its numbers under "All the numbers".
- [ ] Add it to the home screen: the name is Advofin and the icon is the "A". An older installed app may keep its old name until it is removed and added again. **Export a backup before removing it.**

## 10. Files and facts to find

Files go in `docs/samples/`. They are public exchange data, so they can be committed.

- [ ] **BSE's splits and bonuses.** On BSE's site, open the corporate actions for equities, choose December 2026, and save the download as `bse-corporate-actions.csv`. Note if SBCL's bonus of 24 Dec is missing: ______ *(BSE refused the automatic download.)*
- [ ] **Closing auction.** On NSE's page of market timings, check: 15:15 to 15:35 for stocks with futures and options, since 3 Aug 2026. Note any difference: ______

FYERS has never been tried with a real account, as there is none.
