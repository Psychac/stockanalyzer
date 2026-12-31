# 1. Product

Personal, mobile-first PWA for Indian equities (NSE and BSE). **It only suggests: it never places orders.** Signals are rule-based; every score is explained and none is a probability. Single user. The look and its rules are in [`../design/README.md`](../design/README.md).

## 1.1 Navigation

Four destinations: a bar at the bottom on a phone, at the top on a wide screen (from 64rem).

| Address | Page |
|---|---|
| `#/markets` | Markets: the day, your stocks, the whole market |
| `#/stock/NSE:RELIANCE` | The one stock page, for any stock or index, wherever it was opened from |
| `#/portfolio` | Portfolio: what you hold, and how it is divided |
| `#/portfolio/metals` | Gold and silver: what to buy this week |
| `#/swing` | Swing: scanners and their results |
| `#/swing/journal` | Your trades: open, finished, and what they show (see 4.11). Real money and paper apart, with how much of your limits is used, how many separate bets your trades are, and which are largely one. A trade is added there, or with "I took this trade" on an open plan |
| `#/swing/test` | Test the strategies: a replay of past days with your own rules (see 4.13) |
| `#/more`, `#/more/<section>` | More: `devices`, `data`, `source`, `sizing`, `config`, `appearance`, `backup` |

- On a phone, search opens from the icon at the top. On a wide screen it is always there, and Markets shows the list on the left with the chosen stock on the right.
- Back returns to the page you came from, at the place you left it. A page opened directly goes back to Markets.
- Old addresses still open: `dashboard`, `shortlist` and `charts` go to Markets, `discover` to Swing, `settings` to More.
- The top line always says which day the prices are from, or that they are live or demo.

## 1.2 Markets

- **Headline**: the day in one sentence, from fixed rules (`src/domain/words.ts`). Index and breadth share a sentence only when they are from the same day; an index older than the stocks is named with its date.
- **Indices**: Nifty 50 with a line of its recent closes, then the others in config order. Each shows its date or `live` when it differs. India VIX has no colour, because its rise is neither good nor bad. On demo data only a demo index shows.
- **Needs you**: only there when an entry that your rules allow is open now on a stock you follow. Up to three, with the entry and stop. Not for a stock under surveillance or one that looks stuck at its upper limit: its line under Your stocks says so instead.
- **Market mood**: Risk-on, Caution or Risk-off, since when, what it means for new trades, and the figures behind it. Also on Swing.
- **Your stocks**: the watchlist of stocks and indices, filtered by group (Watching, Researching, Ready to plan, Rejected). Each row has a plain note (open, forming, expired, below its 50-day average), a 30-day line, price and day change. Open entries come first. An index says whether it is above its 50-day average, and is never scanned or given a plan. With a finger, swiping a row left removes it, with Undo for 8 seconds; elsewhere the star on its page does.
- **The whole market**, per exchange: how many stocks rose, highs and lows, and the biggest moves among liquid stocks. From the backend's daily summary; worked out from the synthetic stocks in demo mode.

## Portfolio

- What all holdings are worth, the change of the last trading day, the gain or loss against what was paid (without charges), and the day of the prices or how many are live. The day's change covers shares still held; those bought that day count from what they cost.
- How the value is divided over sectors, groups (long-term or swing) or accounts, as bars. Tapping one shows only its stocks; a sector, a group and an account can be combined.
- **Weak for a long time** (`src/domain/weak.ts`): shown when a long-term holding has closed below its 200-day average for 60 sessions in a row or more and is over 30% under its highest price of 250 sessions (`portfolio.weak…`). Price only; it asks you to look at the business and does not say to sell. Funds and swing holdings are left out. A stock with too few prices (259 sessions are needed), is named as not checked; so is one priced only by a broker that moved 25% or more in a day, as those prices may not follow splits. The stock page shows the same, and also when it is only below the average.
- **Splits and bonuses** (`src/domain/ownSplits.ts`): Portfolio lists the stocks you own or trade whose number of shares does not follow an event yet, and the holding or trade offers the new number, or "Already counted". It knows of the events in the published prices, about a year. A split is an entry (every `per` shares became `quantity`), a bonus free shares dated the ex-date; removing either undoes it. Imports and "already held" entries made after the event are taken as right. On a trade the shares, stop, targets and earlier sales change together; until you answer it raises no alert. An event without terms is only pointed out, and only when it changed the price by `bets.splitPct` (25%) or more.
- **Is this account still right?**: shown when an account you keep by hand was last updated 7 days ago or more (`portfolio.staleDays`). "Nothing changed" starts the days again on all your devices; so does any new entry, and a pasted list that changes nothing. An account with entries from a broker import is left out. Under Accounts, each one shows when it was last updated.
- **Too much in one place**: shown when a stock is more than `portfolio.maxStockPct` (12%) or a sector more than `portfolio.maxSectorPct` (30%) of the long-term holdings, with how much it is over. A fund does not count as one company.
- **Gold and silver**: what to buy of each this week (`src/domain/metals.ts`). Each has a part of all holdings it should be and a range around it (`metals`: gold 10% ± 3, silver 5% ± 2). Below the range it is 1.5 times your usual weekly amount, inside it the usual, above it nothing; above the target by more than 2 times the band it says what to sell. What was bought since Monday is taken off. Funds are known by name, gold bonds too. The usual amounts start empty and are set on the page. It does not check the price against the fund's own value (iNAV), and says so.
- The stocks, by value: shares, average price, part of the whole, value and gain. One held in several accounts is one line. Tapping it opens its stock page.
- **Held over 12 months**: how many shares are long-term for tax, which come next and when, and which have no purchase date. The number of months is in the config (`tax.longTermMonths`).
- **Add a stock you own**: bought, sold or already held; shares, price, date (may be left out for shares already held), charges if known, and the account. Selling more than was held on that day is refused.
- **Import from ICICI Direct** (after the day's Breeze login): shows what is new, changed, gone and the same, and saves only after you confirm. Entries made by hand are kept while the number of shares agrees; otherwise one undated entry takes their place, and the sheet says so. Stocks it does not recognise can be chosen by hand, and a missing average price is asked for.
- **Paste a list** (`src/domain/pasting.ts`): one stock on each line with its shares and average price, typed or copied from a spreadsheet, with or without column names. Read on the device; the text itself is not kept. Lines that are unclear are listed with the reason, stocks are known by ISIN, symbol or whole name, and the same preview as for Breeze follows. Stocks not in the list stay, unless you say it is the whole account.
- The stock page shows your average cost as a line on the chart (it can be turned off), and what you hold of it, each purchase with the day it becomes long-term, whether it is long-term or swing in that account, a field for a missing purchase date, its entries, and a button to add one.
- **What if I sell?** (stock page, `src/domain/selling.ts`): for a number of shares and a price, what you keep after charges and tax, the gain, how many shares are long-term, and how much the sale adds to or takes off this year's tax. If the tax is lower once the shares are long-term, it says from which day, by how much, and what fall in the price would use that up. It asks for a missing purchase date. Nothing is saved or ordered. Charges are those of the broker in the config, whichever account holds the shares.
- Always real prices, also in demo mode. A stock without a price in the market data is listed, and left out of the total.
- Only on a deployment with the 6-digit code; otherwise the tab says what to do. Holdings leave the device when signing out, which needs a connection.

## 1.3 Stock page

- Name, price, change and the time of the price; then what the strategy sees, in one sentence.
- **ETFs** have a page of their own (`FundView`), without a trade plan: what the fund follows, a warning when it trades under `funds.thinTurnover` (1 crore rupees) a day, how it is taxed, returns, your holding, and other funds that follow the same with their returns and trading. iNAV, yearly cost and tracking have no source yet, and the page says so. Markets links to **ETFs** (`#/markets/funds`), every fund of the NSE data by kind. What a fund follows comes from its symbol or name through `funds.follows` (`src/domain/funds.ts`). In search and Your stocks a fund is marked ETF, and it never needs you.
- **Chart**: candlesticks (TradingView Lightweight Charts), 1m to 1M, times in IST. Above it, the bar being pointed at in numbers, else the last: date, change, volume, open, high, low and close. Below it, how far back to show, up to everything there is. Up and down swipes scroll the page, sideways and pinching move the chart, press and hold points at a bar. **+ Indicator** adds SMA, EMA, VWAP, Bollinger, Supertrend, volume, delivery %, RSI, MACD or ATR, each with its own settings, as often as wanted. Each is a chip under the chart with its value at the last bar, or at the bar being pointed at; tap it to change or remove it. One that cannot be drawn says why. The choice is kept per device. **Layouts** saves the indicators and timeframe under a name, for all stocks or only this one, shared between devices. A stock with a layout of its own opens with it. Splits and bonuses have a mark on their day (1D, 1W, 1M) and a sentence under the chart; **Prices as traded**, shown only for such stocks, switches to the prices of the time. A live price changes only the latest candle, so zoom is kept. Entry, stop and targets are drawn on 1D, and only when there is a plan.
- **Breakout or Pullback**: one plan each. The better one opens first.
- **Plan**: the trade as a sentence (how many shares, up to what price, where to get out, what to aim for), its cost and the loss if stopped, the loss if the price jumps past the stop, the day to buy and when to skip it, and an order note to copy (see 4.12). "All the numbers" has the rest. With no setup it says so; the trigger is there for reference. A signal past its last valid day is called expired, never open. A setup your rules refuse says "Do not take this one" and why (see 4.10).
- **Your notes**: group and note, for stocks you follow. Saved with a button, and also when you leave the page or the app.
- **Why**: every check, passed or not, with its numbers, and the score.
- **An index** can be found in search and followed with the star, with a group and note. It has returns, range and trend, and deliberately no plan, because it cannot be bought directly.

The star follows or unfollows a stock. With FYERS or Breeze connected, NSE stocks you follow get live prices (see doc 3); BSE stocks stay end-of-day. The list is the same on every signed-in device; changes made offline are sent later.

## 1.4 Swing

- **Scanners**: seven built in, plus your own. Built-in ones cannot be changed; "Change a copy" makes one that can. Import and export as JSON.
- **Making one**: name, description, timeframe, nested All/Any groups of conditions, which stocks to look at (price, traded value, sectors), four ranking weights. Saving raises its `version`. An invalid condition blocks saving and says why (doc 4).
- **Where to look**: My stocks, NSE, BSE or Both. Both can show a company listed on both exchanges only once (default on, matched by ISIN).
- **Running**: a whole exchange is downloaded once (about 6 MB), then checked in chunks with progress. These scans keep matches only; My stocks keeps everything, so you can see what did not match and why.
- **Results**: ranked by score, each with its main reason. Opening the arrow shows every rule and the score's four parts.
- The last run of each scanner is kept on the device and shown offline.
- Scanners that need data the app lacks (Intraday VWAP momentum, Quality at a reasonable price) are listed but blocked, with the reason.

## 1.5 Search

Searches every liquid NSE and BSE stock from a small list (tens of KB, no price download), plus, with Breeze connected, NSE stocks missing from it (fetched on demand, never fed to scanners). Opening a stock loads that exchange's data once. A company on both exchanges appears as two entries.

## 1.6 More

- **Your devices**: whether watchlist, scanners, chart layouts and config are shared, what waits to be sent, and the sign-in.
- **Data and jobs**: what is downloaded per exchange, when each source last worked and what is wrong with it if it does not, every job on the server with its Run now buttons and latest runs, and the coming market holidays and special sessions. **Fetch again** takes a day and reads the files from that day up to the latest once more, for when a day came out wrong. Sources and jobs need the sign-in.
- **Price source**: End of day (default), FYERS, ICICI Breeze, Demo, each with its login and instructions. Breeze has a staged **Run test**. After a broker login the app returns here.
- **Risk and sizing**: capital (default ₹5,00,000), risk per trade (1%), most in one stock (25%), targets (2 and 3 times the risk), least reward after charges (2 times the loss). Saved with a button, as a config version. Below it, the limits on all trades together, how much one stock or sector may be of your holdings, and whose charges trade plans use, with what three sizes of trade cost.
- **Scanners and market** (address `config`): forms for what the built-in scanners start from, the turnover at which a stock is added or dropped, and the indices with their order. Below them every saved version, saying what changed, with Restore. Needs the private database. Which jobs run each night is a switch under Data and jobs.
- **Appearance**: follow the phone, light or dark. Kept per device.
- **Backup and restore**: scanners, watchlist, chart layouts and sizing as JSON. **Credentials and holdings are never exported.** Also erases everything on the device; what is shared comes back at the next sync.

Background loads that failed are listed at the top of More.

### Tax report

More, Tax report. For each financial year with a sale: the gains by kind, an estimate of the tax with cess, losses not used, and how much long-term gain on shares is still free of tax. Below it every sale with the purchase it was matched with, and a spreadsheet file (CSV).

- Sales are matched inside one account and one listing (NSE or BSE): shares bought that day first, then the oldest.
- A sale without a purchase date or without a purchase is listed to be completed, and left out of the estimate.
- Rates, the free amount, the cess and the words that mark gold and debt funds are in the config (`tax`). A year before the first rates shows gains only.
- Not included: surcharge, rebates, losses of earlier years, an unused basic exemption, dividends, and the 31 January 2018 price for older shares (the report says when it matters).

## 1.7 Data honesty rules

- Every number shows its date or that it is live. Demo data says so on every page, never claims to be live, and is never mixed with real candles.
- Missing inputs never pass a condition: a rule lacking history counts as not met and says so.
- An unclosed candle marks a plan as not final until the close.
- Every page with a suggestion says that the rules are untested and are not advice.

## 1.8 Not built

Automatic paper trading, alerts, a persisted signal lifecycle (target hit, stop hit), backtests over many years, fundamentals, intraday scanners, streaming for FYERS (quotes are polled each minute), live BSE prices. The plan for each is in [`../spec-v2.md`](../spec-v2.md).
