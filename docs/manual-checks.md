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

- [X] Wait until Vercel shows the new version of `main` as ready. Then open the live app, not a preview: a preview shares the live app's data. **Ready on 1 Jan 2027.**
- [X] More → **Data and jobs** → **Rebuild all**. Leave it open until it says Done, a few minutes; the app shows the old data meanwhile. *(Without this the nightly run does it, which may take two nights.)* **Done on 1 Jan 2027 at 15:08.**
- [ ] Close the app fully on each device and open it again. It downloads the prices once more, about 6 MB per exchange. *(Until then, stocks with a split can show a jump.)* **1 Jan 2027: this is not enough. A device that already has prices of the same day keeps its copy from before the rebuild, as only the date is compared. It gets them with the next trading day, or after Remove from this device. Fixed and live on 1 Jan 2027.**

## 2. After the rebuild

### Sources

Several files were only ever downloaded from the home PC, not from Vercel. After a nightly run, look at More → **Data and jobs**:

- [ ] Every line under **Sources** says Working, with the time and day of its data. Look above all at **NSE splits and bonuses**, **NSE index closes** and the **NSE surveillance list**. If one does not, copy its message here: ______ **1 Jan 2027: splits and bonuses, index closes, the surveillance list and both daily files say Working. Still to run: company names, and the two old daily files.** **1 Jan 2027: all say Working but BSE daily prices to 2023, Worked in part: "The zip file is unusable: it does not hold exactly one file". That is about single days, see Older prices.**
- [X] No warning says "Industries could not all be read". A-One Steels, a recent listing, shows Capital Goods as its sector. **1 Jan 2027: after Refresh company info, A-One Steels has Capital Goods.**
- [X] **Market holidays** has Run every night ticked. Press **Check now**: NSE's list agrees with the one in the app. The days of 2027 match the exchange's list. **1 Jan 2027: NSE agrees, and the days of 2027 match. Run every night is not ticked yet.** **1 Jan 2027: Run every night is ticked.**
- [ ] The number of stocks per exchange is somewhat lower than before, not wildly different.
- [ ] **Fetch again**: pick a day about a week back. It ends with "Fetched again from …", and a stock you know has the same prices as before.
- [X] When one exchange's file is late one evening, Markets shows the other's new prices and says which one is behind. The next update fills it in. *(This may take a while to happen.)* **Works, 1 Jan 2027: BSE was up to 1 Jan and NSE still at 31 Dec, and Markets said so.**

### Splits and bonuses

- [X] Search SBCL. The chart has a mark on 24 Dec 2026 and no fall of 67%; that day was about -0.8%. **Prices as traded** shows the jump. **1 Jan 2027: right on BSE, with the mark and with Prices as traded. The published NSE prices are right too, but a device can still show its old copy, see part 1.** **Right in the live app on NSE too, 1 Jan 2027.**
- [X] The same for a BSE stock that had a split or bonus in the last year. **SBCL, 1 Jan 2027.**
- [ ] If you own a stock that had one, Portfolio asks about it. Check the new number of shares with your broker before you say yes. An import made after the event should not be asked about.
- [X] If the job warns about a split, compare that one with NSE's site. **1 Jan 2027: 236 warnings. NSE keeps splits of SME stocks and of ETFs in lists of their own (index=sme and index=mf), which the app does not read, so about 30 of them are not adjusted. Demergers are listed without terms, and the previous close does not show them: INDIAGLYCO, VEDL, TRIVENI, BHAGYANGR, VERANDA and DCMSRIND show a fall that did not happen. Fixed and live on 1 Jan 2027.** **1 Jan 2027: compared with NSE's lists.**

### What stocks show

- [X] Nifty 50 on Markets is that day's close on NSE's site. **The close of 31 Dec is the same as in NSE's file.**
- [X] An NSE stock has a **Delivery** card, and the percentage matches NSE's site for five stocks. BSE stocks have no such card. **1 Jan 2027: all 2,521 published figures and 2,618 closes of 31 Dec match NSE's file.**
- [X] A stock on NSE's ASM list says so on its page, with the stage and the day of the list, and has the mark ASM in Your stocks. **1 Jan 2027: A-One Steels says so, and all 3,641 stocks match NSE's list of 31 Dec.**
- [X] An NSE SME stock shows its company name, not only its symbol, and is marked SME in search and on its page. **1 Jan 2027: all 193 NSE SME stocks have a name in the published list. A device that already has the prices of that day shows it only after the fix of part 1.** **AIMTRON shows its name in the live app, 1 Jan 2027.**
- [X] A scan of BSE says how many stocks were left out as under surveillance or with unknown status. With **Include SME stocks** on, under More → **Scanners and market**, SME stocks can appear, marked. **1 Jan 2027: it says so. Not tried yet with SME stocks included.** **1 Jan 2027: with SME stocks included, AIMTRON appears, marked SME. The setting is off again.**
- [X] Markets → **ETFs**: note any fund in the wrong group, or under Others that you know: ______ An ETF's page shows no Breakout or Pullback, and a scan of NSE says how many funds it left out. **1 Jan 2027: 41 are under Others, such as GROWWSLVR (silver), HDFCNIFBAN and ABSLBANETF (bank), IT, TECH, HDFCNIFIT and SBIIT (IT), HDFCSML250 (smallcap), HDFCNIMEG (metal), GROWWDEFNC (defence) and SBIEQLWT50 (equal weight). NSE's ETF list says what each one follows. Fixed and live on 1 Jan 2027. Under Others are only NIFTYJBLK, AXISTECETF and an Axis bond fund of 2026.** **NIFTYBEES shows no Breakout or Pullback, and the NSE scan left out 51 funds.**

## 3. Older prices, back to 2005

After Rebuild all. This is the first real run.

- [X] More → Data and jobs → Older prices → **Get older prices**. It takes about an hour or two with the page open. You can stop and press it again later; it goes on where it was. **1 Jan 2027: all days are read, NSE from 2005 and BSE from 2006. Building stopped at NSE part 3 of 4 with HTTP 504. To be run again once the cheaper, time-limited reads are live.** **1 Jan 2027: done for both exchanges, about 15 minutes for building both again.**
- [X] If it stops with a message, press it once more. If it says the same again, leave it: the exchange may not want to be asked from Vercel. Copy the message here: ______ **1 Jan 2027: it stopped twice with HTTP 504, as a part was begun too late for Vercel's five minutes. Fixed.**
- [X] In that case it can run on the home PC: put `BLOB_READ_WRITE_TOKEN` (Vercel → Storage → the Blob store) in `app/.env`, then `npm run backfill` in `app`. The token is a secret and may stand in no other file. Never run both at the same time. **1 Jan 2027: not needed.**
- [X] Copy the last message here, with the first day of each exchange and any missing days: ______ **1 Jan 2027: could not be used: NSE 2022-08-08; BSE 2011-06-02, 2011-10-13 and 2014-03-26.** **1 Jan 2027: NSE also says a day seems to be missing before 2021-11-08 and 2022-08-10.** **1 Jan 2027: NSE: 5,077 stocks from 2005-01-03 to 2026-12-31. BSE: 8,347 stocks from 2006-03-01 to 2026-12-31. Many splits and similar events of BSE, more than 1,558, do not agree with NSE's list.**
- [X] Vercel → Storage → the Blob store → Usage: note the size and the number of advanced operations: ______ *(Expected: under 500 MB and about 500 operations.)* **1 Jan 2027: 1.2K of 2,000 advanced operations in 30 days, before the last build. Storage 439 MB, transfer 2.92 of 10 GB.** **1 Jan 2027: after building both again: 580 MB, above what was expected, but under the limit of 1 GB. 1.4K of 2,000 advanced operations and 4.17 of 10 GB transfer in 30 days.**
- [X] Open a company you know, such as Reliance, and tap **5 yr**, then **Max**. Compare a few old closes with another site, and look for jumps on days without a split: ______ **1 Jan 2027: in an archive built on the home PC from the same files, Reliance goes back to 3 Jan 2005 with its bonuses of 2009, 2017 and 2024 and its demerger of 2023, and no false jump. Not seen in the app yet, nor compared with another site.** **1 Jan 2027: in the live app Reliance has 5,454 days, with its bonuses and demerger marked. 5 yr loaded in about 0.3 seconds on the home PC. The closes of 2006 to 2026 are within 2% of Yahoo's; SBI, with its split of 2014, and NIFTYBEES match. One false jump: Reliance, 18 Jan 2006, -25%, its demerger of that time, which NSE's list does not have.** **1 Jan 2027: done.**
- [X] The same for an ETF, a BSE stock, and one that changed its symbol: ______ **1 Jan 2027: in that archive BSE Reliance and HEG, now HEGAM, are right. GOLDBEES and NIFTYBEES had no split on 19 Dec 2019, as it was built with the list without funds. ETERNAL begins in April 2025: a company first listed after 2019 is not joined with its old symbol.** **1 Jan 2027: NIFTYBEES and HEGAM also have all years in the live app. BSE is not built yet.** **1 Jan 2027: BSE Reliance (500325) has 5,138 days in the live app from March 2006, with its bonuses and demerger and no false jump. Yahoo has too few days of BSE to compare.**

Then test the strategies on all those years:

- [X] Swing → **Test the strategies** → All years → **Test all years**. Keep the app open for a few minutes. Note how long it took, and the message if it stops: ______ **1 Jan 2027: about one minute, no message. 4,611 companies, 1,389 of them gone.**
- [X] Note what it says for Together: the heading, the yearly result beside the index, the worst fall and the finished trades: ______ **1 Jan 2027: on the home PC, with the built-in settings and that archive: 1,418 finished trades since October 2005, -8.5% a year beside +12.0% of the index, worst fall 86%. Breakout alone -4.4% and pullback alone -5.5% a year. Provisional, see the next line.** **1 Jan 2027: in the live app, with own settings: Not proven. 1,365 finished trades, -9.8% a year beside +12.0% of the index, worst fall 90%. Breakout alone -3.2% and pullback alone -1.9% a year.**
- [X] Look up two of the **Best and worst trades** on the chart (**Max**, then **Prices as traded**). The dates and the direction should fit: ______ **1 Jan 2027: the three best fit the prices. AURUM (2020 to 2021, from 984 to 44) was Majesco, which seems to have paid out a dividend of about 974 a share on 23 Dec 2020, and INDIABULLS (2006, from 590 to 198) a demerger the list does not have. The test counts both as losses that holders did not have. To be decided.** **1 Jan 2027: checked against the stored prices, not on the chart: RNRL, INDIACEM, SATYAMCOMP and AURUM fit. AURUM and INDIABULLS are still among the three worst.**

## 4. Charts

- [ ] The averages you had switched on before are still there, as chips under the chart.
- [X] **+ Indicator**: add Bollinger and Supertrend, and compare their last values with another site, with the same stock, day and settings. *(Small differences are normal without the older years.)* **1 Jan 2027: for Reliance on 31 Dec, Bollinger 20, 2 is the same as worked out separately from NSE prices, and Supertrend 10, 3 looked the same on the chart. With Breeze prices Supertrend differs (1,338 instead of 1,285): its daily highs and lows are not those of NSE, for example 1,266.20 instead of 1,237.70 on 28 Dec. To be decided.** **1 Jan 2027: with the prices of Yahoo, Bollinger is the same and Supertrend 1,284.70 instead of 1,284.52. Yahoo has the highs and lows of NSE, not those of Breeze.**
- [X] On an NSE stock, add **Delivery %**: bars with an average line. **1 Jan 2027: works on NSE prices. On a stock you follow with Breeze connected it says "not shown", as Breeze has no delivery.**
- [ ] On the phone, press and hold on the chart: the numbers follow your finger, and return to the last bar when you let go. Up and down scrolls the page; sideways and pinching move the chart.
- [ ] **Layouts**: save one for all stocks on the phone. Within a minute it is on the laptop and gives the same chart. One saved for a single stock opens with that stock only. **1 Jan 2027: one saved for Reliance opens with Reliance only. Not tried from the phone.**
- [ ] On mobile data, close the app fully and open it on a stock page: the chart is there in under 2 seconds.
- [ ] On mobile data, open a stock you have not opened before, with 3 indicators, and tap **5 yr**: under 2 seconds. *(Needs part 3.)* ______

## 5. Live prices

With ICICI Breeze connected, on a trading day:

- [ ] The chip at the top says Pre-open from 09:00, Open from 09:15, Closing from 15:15 and Closed from 15:40. Tapping it opens the list of holidays. **1 Jan 2027: Closing and Closed (at 15:40) are right, and it opens Data and jobs with the holidays. Pre-open and Open not seen yet.**
- [ ] Portfolio says "Live" with the time, and the value and day's change agree with the ICICI app. Holdings on BSE stay at their last close, and the page says how many are live.
- [X] After 15:40, the last price of a big stock such as Reliance is the exchange's official close. *(It comes from an auction that ends at 15:35.)* **1 Jan 2027: Reliance shows 1,230.70 after 15:40. Compare with that day’s NSE file in the evening.** **1 Jan 2027: right: NSE's file says 1,230.70 too.**

## 6. Holdings

- [ ] Before you save an import from ICICI Direct, compare the sheet with the ICICI app: every stock, its shares and its average price. Note whether it asked for average prices, and any stock it did not recognise: ______
- [ ] Give an imported stock its purchase date, then import again: nothing has changed, and the date is kept.
- [ ] Portfolio, **Add a stock you own**: enter one from Groww. Value and gain match the Groww app, allowing for the day of the price.
- [X] Enter a sale and remove it again: shares and average are as before. **1 Jan 2027: works, with a test holding that was removed afterwards.**
- [ ] **Paste a list** of your Groww holdings (name, shares, average price), and compare the preview with the Groww app before you save.
- [ ] A new holding is on the other device after a sync. Sign out there and Portfolio no longer shows it; sign in and it is back.
- [ ] A week after the last change, Portfolio asks whether the Groww account is still right. Tap Nothing changed: it goes away on the other device too.

## 7. Portfolio, tax, gold and silver

- [ ] After the evening's update, total value and the day's change match Groww and ICICI together. *(Brokers may count shares traded that day in their own way.)*
- [ ] The sectors make sense. Note any stock under "Sector not known" that matters to you, if you do not mind its name being public: ______
- [ ] A stock bought about a year ago becomes long-term the day after 12 full months.
- [ ] **Groups.** Mark each stock you hold as a trade as Swing. Portfolio → Groups shows how your money is divided, on both devices.
- [ ] **Large holdings.** The warnings above 12% in a stock and 30% in a sector are right. Change the limits under More → **Risk and sizing** if they do not suit you.
- [ ] **Weak holdings.** Compare one it names with another site: its close, 200-day simple average and 52-week high. **1 Jan 2027: no holding is named as weak today, so there was nothing to compare.**
- [ ] **Tax report.** Enter last year's sales of one account with their purchases, and compare 2025-26 with that broker's own report. A gold ETF says "Taxed as income" or "Gold and other funds", not "Shares". Set your highest tax slab at the bottom.
- [ ] Before you file with it, have the rates and the order of losses confirmed by the income tax site or your accountant.
- [ ] **What if I sell?** Compare the value and gain with your broker's app. *(The charges are Upstox's rates.)*
- [ ] **Gold and silver.** Enter what you usually buy each week. Every such fund you own is counted, the percentages look right, and the amount goes down after you enter this week's purchase.

## 8. Swing trades

- [ ] **Charges.** Compare the contract note of a delivery trade with More → Risk and sizing. Which broker will you use for swing trades? Its rates can be added: ______
- [X] **Market mood on 3 past dates.** On another site, open the Nifty 500 (daily) with its 50-day and 200-day simple averages. For the latest close, compare them with Markets → How it is worked out. For two past dates, note the close, both averages, and the 50-day average 10 sessions earlier: ______ **1 Jan 2027: against Yahoo for 31 Dec, 11 Dec and 16 Nov 2026 the closes are the same. The averages differ by at most 0.13%, as Yahoo leaves out three sessions. 31 Dec: 23,642.85, 50 days 23,476.07, 200 days 22,903.12. The mood is the same.**
- [ ] **Limits.** Under More → Risk and sizing, check that these suit you: 5 open trades, 2% at risk, 3% lost in a month, a pause 10% below your best, and 10% of your money in swing trades. Check that the capital is what you really plan to trade with.
- [X] With a very small capital, an open setup says "Do not take this one", with the reason. Put your capital back afterwards. **1 Jan 2027: right with ₹20,000. With ₹2,000, too little for one share, it says so, but still offers "I took this trade". To be fixed. The capital is as before.**
- [ ] **Order note.** On an open entry, copy it on the phone and paste it somewhere. The limit and stop are prices your broker accepts.
- [ ] **Journal.** Add a paper trade on the phone, sell part of it, and see the same on the laptop. Then remove it. **1 Jan 2027: add, sell part and remove work on the laptop. Not tried between phone and laptop.**
- [ ] **Same bet.** With two or more real trades open, do the groups and the number of separate bets make sense, for example for two banks? If not, say so and the threshold (`bets.alikePct`) can be changed.
- [ ] **Test the strategies → The last year**, on the phone. Note how long it takes and whether the page stays smooth: ______ "Not proven" is expected.

## 9. On a real phone

None of this blocks a phase.

- [ ] Every page in light and in dark: text is easy to read, and nothing sits under the notch or the bottom bar. Changing the phone's setting changes the app, including an open chart. More → **Appearance** can fix it to one.
- [ ] Scrolling is smooth on Markets and on a stock page.
- [ ] The phone's own Back button goes from a stock to the list, at the place you left it.
- [X] Tap a group on Markets to filter. Change a stock's group and note on its page. **1 Jan 2027: works.**
- [ ] Find Nifty 50 in search, tap its star and see it under Your stocks. Swipe a row left to remove it, then Undo. The swipe does not take you back a page. **1 Jan 2027: search and star work. The swipe and Undo have to be tried on a phone.**
- [X] The plan sentence on a stock matches its numbers under "All the numbers". **1 Jan 2027: AIMTRON: shares, cost and loss add up.**
- [ ] Add it to the home screen: the name is Advofin and the icon is the "A". An older installed app may keep its old name until it is removed and added again. **Export a backup before removing it.**

## 10. Files and facts to find

Files go in `docs/samples/`. They are public exchange data, so they can be committed.

- [ ] **BSE's splits and bonuses.** On BSE's site, open the corporate actions for equities, choose December 2026, and save the download as `bse-corporate-actions.csv`. Note if SBCL's bonus of 24 Dec is missing: ______ *(BSE refused the automatic download.)*
- [ ] **Closing auction.** On NSE's page of market timings, check: 15:15 to 15:35 for stocks with futures and options, since 3 Aug 2026. Note any difference: ______ **1 Jan 2027: news and broker sites give the same times. NSE's own page was not seen.**

FYERS has never been tried with a real account, as there is none.
