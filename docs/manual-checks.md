# For you: decisions and manual checks

Everything that waits for you is in this file: decisions to make, and checks that need the real accounts. It grows as each step is built.

## Decisions waiting for you

Each has a recommendation, which is what gets built if you do not say otherwise. Write your answer next to it, or say it in the chat. Once settled, a decision moves to [decisions.md](decisions.md).

**Open: read [choices-to-review.md](choices-to-review.md).** It lists the choices built into the app that affect what it shows or does, the ones to look at first on top.

Settled on 25 Dec 2026 and recorded in [decisions.md](decisions.md): the look (D1), light and dark (D2), the Shortlist's groups and notes (D3). The final style is in [design/README.md](design/README.md).

# To do at home

These need the exchange sites or a broker login, which the work network blocks. Files go in `docs/samples/` (make the folder); they are public exchange data, so they can be committed.

- [X] **Holiday list.** Open [nseindia.com](https://www.nseindia.com) first, then `https://www.nseindia.com/api/holiday-master?type=trading`. Save the text it shows as `docs/samples/nse-holidays.json`. If it does not open, note what you saw here. *(For the job that keeps the trading calendar current.)* **Saved on 30 Dec 2026. It lists 2026 only, so 2027 still has to be fetched once NSE adds it.** **2027 saved on 1 Jan 2027 as `nse-holidays-2027.json`. Its weekday holidays are the same as in the app.**
- [X] **Index closing file.** Save `https://nsearchives.nseindia.com/content/indices/ind_close_all_24122026.csv` as `docs/samples/ind_close_all_24122026.csv`. *(For taking NSE index levels from NSE itself.)* **Saved on 30 Dec 2026.**
- [X] **NSE daily file.** Save `https://nsearchives.nseindia.com/products/content/sec_bhavdata_full_24122026.csv` as `docs/samples/sec_bhavdata_full_24122026.csv`. *(To test delivery % on a real file.)* **Saved on 30 Dec 2026.**
- [X] **Surveillance file.** Save `https://nsearchives.nseindia.com/content/cm/REG1_IND241226.csv` as `docs/samples/REG1_IND241226.csv`. *(For marking stocks the exchange is watching, ASM and GSM.)* **Saved on 30 Dec 2026.**
- [X] **Price limits.** On NSE's site, look at the list of price band hitters (under Market data) after the close, and save it as `docs/samples/price-band-hitters.csv` together with that day's daily file, named as above. *(To see how often "at its limit" is right: the app works it out from the day's prices.)* **Saved on 30 Dec 2026, as `price-band-hitters.json` (NSE's own form), with the daily file of 30 Dec.**
- [X] **Address of the Nifty IPO list.** On [niftyindices.com](https://www.niftyindices.com), open the Nifty IPO index and copy the link of its constituents download (it ends in `.csv`) here: `https://www.niftyindices.com/IndexConstituent/ind_niftyIPO_list.csv` *(For the sectors of about 100 more companies.)* **Found on 30 Dec 2026: 147 companies, saved as `ind_niftyIPO_list.csv`.**
- [ ] **Phase 2: splits and bonuses.** On NSE's site, open the list of corporate actions for equities, choose dates that include 24 Dec 2026 (a month is enough), and save the download as `docs/samples/nse-corporate-actions.csv`. Do the same on BSE's site as `docs/samples/bse-corporate-actions.csv`. Note here if SBCL's bonus is missing from either: ______ *(For adjusting prices exactly.)* **NSE done on 30 Dec 2026: December saved as `nse-corporate-actions.json`, and SBCL's 2:1 bonus is in it. BSE refused the automatic download, so save that one from the browser.**
- [X] **Phase 2: old NSE daily files.** Save `https://nsearchives.nseindia.com/content/historical/EQUITIES/2015/JAN/cm15JAN2015bhav.csv.zip` and `https://nsearchives.nseindia.com/content/historical/EQUITIES/2005/JAN/cm13JAN2005bhav.csv.zip` in `docs/samples/`, under their own names. *(For 10+ years of history. The addresses could not be tried from here.)* **Saved on 30 Dec 2026. The 2005 file has no ISIN column; the 2015 one has.**
- [X] **Phase 2: old BSE daily files.** The same for `https://www.bseindia.com/download/BhavCopy/Equity/EQ150115_CSV.ZIP` and `https://www.bseindia.com/download/BhavCopy/Equity/EQ130105_CSV.ZIP`. The second may not exist: note what you saw here: ______ *(It is not known how far back BSE's files go.)* **The 2015 file was saved on 30 Dec 2026. The 2005 address gives a web page, not a file.**
- [X] **ETFs: worth, cost and index.** On NSE's site, open the ETF list under Market data, and save its download as `docs/samples/nse-etf.csv`, or the address its data comes from. On [amfiindia.com](https://www.amfiindia.com), save the daily NAV text file as `docs/samples/amfi-nav.txt`. Note here whether NSE's list has a column for the NAV or iNAV, and for the index: ______ *(To show when an ETF costs more than it is worth.)* **Saved on 1 Jan 2027, during market hours: `nse-etf.json` from `https://www.nseindia.com/api/etf`, and `amfi-nav.txt` from `https://www.amfiindia.com/spages/NAVAll.txt`. NSE has the NAV in `nav` (370 of 373 funds) and what the fund follows in `assets`. There is no field named iNAV.**
- [X] **Breeze with the browser console open.** See "Security policy" under part 2.

# Going live

- [X] Merge `advofin-phase-2-indicators` into `main`. **Done; it has everything up to the calendar check.**
- [X] Merge `advofin-splits`, which adjusts prices for splits and bonuses. **Done on 1 Jan 2027. The rebuild done before it does not count: do it again, below.**

  ```
  git switch main
  git pull
  git fetch
  git merge origin/advofin-splits
  git push
  ```

- **Until it is merged, do not run jobs, save settings or answer a split question on its preview.** A preview shares the live app's data, and the live app would show the new files with a jump on every split.
- [ ] Wait until Vercel shows the new version of `main` as ready, then open the live app, not a preview.
- [ ] There: More → **Data and jobs** → **Rebuild all**, and leave it open until it says Done (a few minutes; the app shows the old data meanwhile). Without this, the nightly run does it, which may take two nights.

After `advofin-splits` is merged and rebuilt:

- [ ] Close the app fully on each device and open it again. Until a device has the new version, stocks with a split can show a jump. It downloads the prices once more, about 6 MB per exchange.
- [ ] More → Data and jobs: **NSE splits and bonuses** says Working. *(The job's own download was never tried, neither at home nor on Vercel. If it says otherwise, copy the message here: ______ . Prices still come in then, adjusted by the exchange's previous close as before.)*
- [ ] Search SBCL. The chart has a mark on 24 Dec 2026 and no fall of 67%; that day was about -0.8%. **Prices as traded** under the chart shows the real prices, with the jump.
- [ ] The same for a stock on BSE that had a split or bonus in the last year.
- [ ] If you own a stock that had a split or bonus in the last year: Portfolio asks about it. Check the new number of shares with your broker before you say yes. An import from ICICI Direct should not be asked about, unless it was made before the event.
- [ ] Warnings of the job that name a stock with a split: compare one with NSE's site.
- [ ] Markets → **ETFs**: look through the kinds. Note any fund in the wrong place, or under Others that you know: ______ An ETF's page shows no Breakout or Pullback, and a scan of NSE says how many funds it left out.

# Older prices, back to 2005

After `advofin-splits` is merged and Rebuild all is done. The download was never tried by code: this is its first real run.

- [ ] More → Data and jobs → Older prices → **Get older prices**. Leave the page open; it takes about an hour or two. You can stop and press it again later: it goes on where it was. The app works as usual meanwhile.
- [ ] If it stops with a message, copy it here: ______ . Pressing again once is fine. If it says the same again, do not keep trying: the exchange may not want to be asked from Vercel, and we choose another way.
- [ ] If the exchanges refuse Vercel, it can run on the home PC instead: put `BLOB_READ_WRITE_TOKEN` (Vercel → Storage → the Blob store) in `app/.env`, then `npm run backfill` in `app`. The token is a secret and may stand in no other file. Never run both at the same time.
- [ ] Copy the last message here, with the first day of each exchange and any missing days: ______
- [ ] Vercel → Storage → the Blob store → Usage: note the size and the number of advanced operations: ______ *(Expected: under 500 MB, and about 500 operations.)*
- [ ] Open a company you know, such as Reliance, and tap **5 yr**, then **Max**. Compare a few old closes with another site, and look for jumps on days without a split: ______
- [ ] Then Swing → **Test the strategies** → All years → **Test all years**. Keep the app open; it should take a few minutes. Note how long it took, and the message if it stops: ______
- [ ] Note what it says for Together: the heading, what it made a year beside the index, the worst fall and the finished trades: ______
- [ ] Open **Best and worst trades** and look up two of them on the chart (tap **Max**, then **Prices as traded**). The dates and the direction should fit: ______
- [ ] On the phone, on mobile data: open a stock you have not opened before, with 3 indicators, and tap **5 yr**. It should show in under 2 seconds: ______
- [ ] The same for an ETF, a BSE stock, and one that changed its symbol: ______

# Phase 1: after the rebuild

- [ ] If one exchange's file is late one evening, Markets shows the other's new prices and says which one is behind. The next update fills it in. *(This may take a while to happen by itself.)*
- [ ] An NSE stock's page has a **Delivery** card, and the percentage for five stocks matches NSE's site for that day. BSE stocks have no such card, as BSE's daily file has no figure.
- [ ] After the rebuild, no warning says "Industries could not all be read". *(The Microcap 250 and IPO lists were downloaded from the home PC, but not yet from Vercel.)* A-One Steels, a recent listing, shows Capital Goods as its sector.
- [ ] An NSE SME stock shows its company name, not only its symbol, and is marked SME in search and on its page. *(Names come from Upstox, whose codes for SME stocks are assumed.)*
- [ ] Under More → **Scanners and market**, turn on **Include SME stocks** and run a scan on BSE: SME stocks can appear, marked. Turn it off again if you do not want them.
- [ ] **Holiday check.** Under More → Data and jobs, **Market holidays** has Run every night ticked. If not, tick it. Press **Check now**: it says NSE's list agrees with the one in the app. *(The list was only downloaded from the home PC, not yet from Vercel. NSE had no 2027 yet on 31 Dec 2026.)*
- [ ] **Index levels.** After the nightly run, More → Data and jobs says NSE index closes is Working, and Nifty 50 on Markets is that day's close on NSE's site. *(The file was only downloaded from the home PC, not yet from Vercel.)*
- [ ] **Surveillance.** After the nightly run, More → Data and jobs says the NSE surveillance list is Working. *(It was only downloaded from the home PC, not yet from Vercel.)* A stock on NSE's ASM list says so on its page, with the stage and the day of the list, and has the mark ASM in Your stocks.
- [ ] Run a scan on BSE: under the results it says how many stocks were left out as under surveillance or with unknown status. They can be included under More → **Scanners and market**.
- [ ] More → **Data and jobs**, after a run: every line under **Sources** says Working, with the time and the day of its data. *("Not known yet" is normal until the first run.)*
- [ ] **Fetch again**: pick a day about a week back. It ends with "Fetched again from …", and a stock you know has the same prices as before.
- [ ] **Market holidays** there matches the exchange's list for 2027.
- [ ] The number of stocks per exchange, under Data and jobs, is somewhat lower than before, not wildly different. *(Quiet days now count against a stock.)*

# Phase 2: indicators and layouts

- [ ] On a stock page, the averages you had switched on before are still there, now as chips under the chart.
- [ ] Tap **+ Indicator** and add Bollinger and Supertrend. Compare their last values with another charting site, same stock, day and settings. *(Small differences are normal while the app has only about a year of history.)*
- [ ] Press and hold on the chart, on the phone: the numbers above it and on the chips follow your finger, and go back to the last bar when you let go. Swiping up and down over the chart scrolls the page; sideways and pinching move the chart.
- [ ] On an NSE stock, add **Delivery %**: bars with an average line. *(Needs the Phase 1 rebuild first.)*

- [ ] Close the app fully, on mobile data, and open it again on a stock page: the chart is there in under 2 seconds. *(On the work PC, imitating a phone with a made-up 5-year chart, it now takes about 1.1 seconds, or 1.8 when the app itself has to download again. The very first opening after this update takes a few seconds longer, once.)*
- [ ] **Layouts**, under a chart: save one for all stocks on the phone. It is in the list on the laptop within a minute, and tapping it there gives the same chart.
- [ ] Save one for a single stock. That stock opens with it; the others do not.

# Phase 3: is the price live?

With ICICI Breeze connected, on a trading day:

- [ ] The chip at the top says Pre-open from 09:00, Open from 09:15, Closing from 15:15 and Closed from 15:40. Tapping it opens the list of holidays.
- [ ] With the market open, turn on flight mode: within 30 seconds the top line says Stale with the time of the last price. Turn it off: prices are live again without a reload.
- [ ] Switch to another app for a minute and come back: prices are live again within a few seconds.
- [ ] After 15:40, the last price of a big stock such as Reliance is the exchange's official close. *(Its close now comes from an auction that ends at 15:35. Whether Breeze sends that price could not be tried here.)*
- [ ] On NSE's site, find the market timings page and check: closing auction 15:15 to 15:35 for stocks with futures and options, since 3 Aug 2026. Note any difference: ______

# Phase 4: your holdings

- [X] **Turn on the 6-digit code first**: the steps are in `app/README.md`, under "The 6-digit code". Until then, Portfolio only says so. Do it at home, and never write the key in this file. **Works on the live app, 1 Jan 2027.**
- [X] Sign in on phone and laptop with the password and a code. A wrong code is refused.
- [ ] Portfolio, **Add a stock you own**: enter one from Groww. Value and gain match the Groww app, allowing for the day of the price.
- [ ] It is on the other device after a sync. Sign out there: Portfolio no longer shows it. Sign in again: it is back.
- [ ] Enter a sale and remove it again: shares and average are as before.
- [X] **Import from ICICI Direct.** Set it up as in `app/README.md`, under "Importing holdings from ICICI Direct". Never write the key in this file. **Works with a real login, 1 Jan 2027.**
- [ ] Before saving, compare the sheet with the ICICI app: every stock, its number of shares and its average price. Note whether it asked for average prices, and any stock it did not recognise (no quantities here).
- [X] Save, then import again: it says nothing has changed.
- [ ] Give an imported stock its purchase date on its stock page, then import again: still nothing has changed, and the date is kept.
- [ ] **Paste a list.** Put your Groww holdings in a list (name, shares, average price), or copy them with the column names from a spreadsheet, and paste them under Portfolio, Paste a list. Compare the shares and averages in the preview with the Groww app before you save. Never paste them into this file.

# Phase 5: portfolio view

- [ ] After the close, with the evening's prices in: total value and the day's change match Groww and ICICI together. A broker may count shares bought or sold that day in its own way.
- [ ] The sectors make sense. Note any stock under "Sector not known" that matters to you (its name only if you do not mind it being public).
- [ ] A stock bought about a year ago: the day it becomes long-term is the day after 12 full months.
- [ ] **Tax report.** Enter last year's sales of one account with their purchases, then compare More → Tax report for 2025-26 with that broker's own tax report: long-term, short-term and intraday gains. Small differences come from charges.
- [ ] Sell or look up a gold ETF there: it says "Taxed as income" or "Gold and other funds", not "Shares".
- [ ] Set your highest tax slab at the bottom of the report.
- [ ] **What if I sell?** On a stock you hold, compare the sale value and gain with your broker's app, and the charges with a contract note of a sale. They are Upstox's rates, so Groww and ICICI will differ. Do not note amounts here.
- [ ] Before you rely on it for filing: have the rates and the order of losses confirmed by the income tax site or your accountant.

# Phase 9: charges, trade rules, market mood and journal

- [ ] Take a contract note of a delivery trade and compare its charges with More → Risk and sizing. Which broker will you use for swing trades? Its rates can be added next to Upstox's.
- [ ] **Market mood on 3 past dates.** On another chart site, open Nifty 500 (daily) with its 50-day and 200-day simple averages. For the latest close, compare the three figures with Markets → How it is worked out. Then pick two past dates and note close, both averages and the 50-day average 10 sessions earlier, so they can be checked against the app's rule.
- [ ] A stock with an open setup and a very small capital under Risk and sizing says "Do not take this one", with the reason. Put your capital back afterwards.
- [ ] **Trade journal** (needs the 6-digit code turned on). Add a paper trade under Swing → Your trades on the phone, sell part of it, and see the same on the laptop. Then remove it.
- [ ] **Order note.** On a stock with an open entry, tap Order note, then Copy, on the phone, and paste it somewhere. Check that the limit and stop are prices your broker accepts.
- [ ] **Limits.** Under More → Risk and sizing, check that 5 open trades, 2% at risk and 3% lost in a month suit you. With 1% risk per trade, 2% leaves room for two full-size trades; the plan suggests 0.5% per trade.
- [ ] **Pause after a fall.** On the same page, check that 10% below your best suits you. After that no new trades are suggested until you write a review under Swing → Your trades.
- [ ] **Large holdings.** With your real holdings in, Portfolio warns about a stock above 12% or a sector above 30%. Check that the sectors are right, and change the limits under More → Risk and sizing if they do not suit you.
- [ ] **Reminder.** A week after the last change to your Groww holdings, Portfolio asks whether it is still right. Tap Nothing changed: it goes away on the other device too.
- [ ] **Weak holdings.** With your holdings in, Portfolio names companies that have been weak for long. Compare one with a chart on another site: its close, its 200-day simple average and its 52-week high. If a stock had a split or bonus in the last year, check that it is not named wrongly.
- [ ] **Groups.** Open each stock you hold as a trade and mark it as Swing; everything else counts as long-term. Portfolio → Groups then shows how your money is divided, on both devices.
- [ ] **Swing cap.** With your holdings in, Swing → Your trades shows how much may be in swing trades: 10% of your long-term holdings and swing capital together. Check that the capital under More → Risk and sizing is what you really plan to trade with. If plans are refused for being too large by themselves, lower that capital or the most in one stock.
- [ ] **Live holdings** (at home, in market hours, logged in to Breeze). Portfolio says "Live" with the time, and the value and the day's change agree with the ICICI app. Holdings on BSE stay at their last close, and the page then says how many are live.
- [ ] **Gold and silver.** Under Portfolio → Gold and silver, enter what you usually buy of each a week and save. Check that every gold and silver fund you own is counted, that the percentages look right, and that the amount goes down after you enter this week's purchase.
- [ ] **Watchlist** (on the phone). Search for Nifty 50, tap its star and see it under Your stocks. Swipe a row left to remove it, then tap Undo. Check that scrolling up and down over the list still feels normal, and that the swipe does not take you back a page.
- [ ] **Same bet.** With two or more real swing trades open, look at Swing, Your trades. Do the groups and the number of separate bets make sense to you, for example for two banks? If too much or too little is grouped, change `bets.alikePct` in the shared settings.
- [ ] **Test the strategies** (Swing → Test the strategies), on the phone with end-of-day prices. Note how long it takes and whether the page stays smooth. "Not proven" is expected: it has only a few months of prices. Take one trade under Best and worst trades and find its days on the chart.

# Manual checks

Work from the top; tick a box when what you see matches. If something does not, note what you saw next to it.

Never write a password, token or account number in this file: the repository is public.

## 1. Set up (once)

- [X] **Create the private database.** At [turso.tech](https://turso.tech), make a free account and one database, in Mumbai or the nearest region offered. Create a token for it that can read and write.
- [X] **Add it to Vercel.** Project → Settings → Environment Variables: `TURSO_DATABASE_URL` (starts with `libsql://`) and `TURSO_AUTH_TOKEN`, for Production and Preview.
- [X] **Check the others are there for Preview too:** `APP_PASSWORD`, `CRON_SECRET`, `BLOB_READ_WRITE_TOKEN`.
- [X] **Redeploy** the `advofin-phase-0` branch, so it picks the variables up, and open its preview address.

A preview that has the same variables uses your real database and your real published market data. That is fine for these checks, but it is not a sandbox.

## 2. On the preview, before merging to `main`

### Deployment

- [X] Vercel's build finishes with no error. *(The functions now use code from `src/`, which has only been tried in plain Node, not on Vercel.)*
- [X] Markets shows index levels and market data with the date of the last trading day.

### Sign-in and sharing (step 4)

Before you start, note the Risk and sizing values in the live app. A preview has its own address, so it cannot see them, and whatever you save here becomes the shared config for the live app too.

- [X] More → **Your devices**: after signing in it says "Up to date". "Not set up" means the Turso variables are missing.
- [X] Sign in on a second device. Stocks starred on either one show on both. *(It starts empty: what the live app has stored on a device is not visible here. That move is checked in part 3.)*
- [X] Star a stock on the phone, then open the app on the laptop: it is there within a minute.
- [X] Turn on flight mode, change a note, turn it off again: the note reaches the other device.
- [X] On a stock you follow, type a note and press **Save**: it says Saved. Type more and leave the page without saving: it is kept too.
- [X] More → **Scanners and market**: change a value and Save. A new version, saying what changed, appears under Earlier versions.
- [X] Under Stocks in the app, make the second value larger than the first and Save: it is refused, at the field.
- [X] **Restore** the earlier version: its values are back. *(This includes Risk and sizing.)*
- [X] Change **Risk and sizing** and Save: the trade plan on a chart uses the new numbers, on both devices.

### Jobs (step 5)

- [X] More → **Data and jobs** → **Update now**. It finishes with "Added … days" or "Nothing new", and the run appears under Latest runs as Done.
- [X] Press **Update now** again straight away: it says the last one finished a short while ago.
- [X] **Refresh company info** finishes as Done. *(This is the first real run against Upstox since the data sources were reorganised.)*
- [X] Open Data and jobs on a second device while a job runs: it shows as Running, with its progress.
- [X] Any warning under a run makes sense to you. "Indices behind" is normal in the evening and should be gone the next morning.
- [X] Optional, about 6 minutes: **Rebuild all**. The run continues by itself until Done, and the app keeps showing the old data meanwhile.

### Brokers (step 3 reorganised these)

- **FYERS**: skipped, as there is no account to test with. Its login and live prices have not been checked with a real account.
- [X] **ICICI Breeze**: log in, press **Run test**. Every stage passes; in market hours prices move by themselves.
- [X] Switch quickly between End-of-day, Demo and Breeze: the prices always belong to the source that is selected.

### Screens (step 6)

**Not blocking.** Settled on 29 Dec 2026: these are UI refinements, done alongside later phases.

Checked here in a desktop browser at phone and laptop sizes, with demo and real end-of-day prices. A real phone is still needed for:

- [ ] Every page in light and in dark: text is easy to read, and nothing sits under the notch or the bottom bar.
- [ ] Changing the phone between light and dark changes the app, including an open chart. More → **Appearance** can fix it to one.
- [ ] Scrolling is smooth on Markets and on a stock page, and a chart can be dragged and zoomed without the page moving.
- [ ] The phone's own Back button: from a stock to the list, at the place you left it.
- [ ] Your groups and notes: tap a group on Markets to filter; change the group and note on the stock's page.
- [ ] Add it to the home screen: the name is Advofin and the icon is the new "A". An app installed earlier may keep the old name and icon until it is removed and added again. **Export a backup before removing it.**
- [ ] The plan sentence on a stock you know matches its numbers under "All the numbers".
- [X] Biggest moves on 24 Dec 2026 shows SBCL at -66.9%. Not a real fall: it was a 2:1 bonus issue (one share became three) with 24 Dec as the ex-date. *(The exchange's previous close did not reflect it, so the app did not adjust it. Until Phase 2 checks prices against the exchange's list, SBCL's chart, averages and scans across that date are wrong.)*

### Security policy (step 7)

The browser now blocks anything the app is not meant to load. Tried here on the production build with no violations; the preview is the first real deployment that has it.

- [X] On a laptop, open the preview with the browser's console showing (F12). Go through Markets, a stock, a 5m chart, Swing and More: no red line mentions "Content Security Policy". *(Vercel's own comment toolbar, `vercel.live`, may be blocked on previews. That is fine: it is not part of the app.)*
- [X] **Do this at home, not on the work computer.** The same while logged in to ICICI Breeze with **Run test**, in market hours. Its live connection could not be tried here with a real login.

### Charts

- [X] A stock's 5m and 1h charts load. *(They come from Upstox, which could not be reached from the development network.)*
- [X] An index chart does too, for example Nifty 50 and Sensex.
- [X] More → Backup and restore: export a file, then import it again. The counts match.

## 3. After merging to `main`

- [X] An old bookmark, for example one ending in `#/shortlist`, opens Markets.
- [X] The live app shows what you had before: starred stocks, notes and your own scanners. Do this on each device you used. If an installed app still looks old, close and reopen it once.
- [X] More → **Risk and sizing** has the values you want. If you saved any config on the preview, that version is in use now, not what this device had before: enter your own values and Save.
- [X] **The next trading day after about 21:00 IST**: Latest runs has a "nightly" run that is Done. Vercel only runs the schedule for the live app, so this cannot be checked earlier.
- [X] Vercel → Settings → Cron Jobs shows one job, `/api/jobs?nightly=1`.
