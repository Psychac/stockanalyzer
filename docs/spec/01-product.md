# 1. Product

A personal, mobile-first app for Indian shares on NSE and BSE, for one user. **It only suggests and never places orders.** Suggestions come from fixed rules, every score is explained, and none is a probability. How it looks is in [design](../design/README.md).

## 1.1 Navigation

Four lists, from your money outwards, in a bar at the bottom on a phone and at the top on a wide screen (from 64rem).

| Address | Page |
| --- | --- |
| `#/mine` | What you hold, and how it is divided. The app opens here |
| `#/mine/trades` | Your trades with real money |
| `#/mine/figures` | What you paid, gains, and how it is divided |
| `#/mine/metals` | Gold and silver: what to buy this week |
| `#/watching` | The stocks and indices you follow |
| `#/market` | The day, the mood, the whole market |
| `#/market/scans` | Scanners and their results |
| `#/market/funds` | Every ETF in the NSE data, by kind |
| `#/strategies` | Each strategy's result on past prices |
| `#/strategies/test` | Test the strategies |
| `#/strategies/paper` | Your trades on paper |
| `#/stock/NSE:RELIANCE` | The one page for any stock, ETF or index |
| `#/settings`, `#/settings/<section>` | `devices`, `tax`, `data`, `source`, `sizing`, `config`, `appearance`, `backup` |

- **Search** is beside the lists on a phone and opens over the page. On a wide screen it is always there, at the top.
- **Settings** is the icon at the top right of Mine; on a wide screen it is always there.
- A list opens where you left it. Tapping it again goes to its top. Back returns to the page you came from, at the place you left it.
- A stock belongs to the list it was opened from. On a wide screen that list stays on the left, with the stock on the right.
- Old addresses still open their new page (`MOVED` in `src/stores/nav.ts`).
- The top line always says which day the prices are from, or that they are live or demo.

### What needs you

One line above the lists, on the four lists only: the most urgent thing and how many wait behind it. Red only for a stop that was hit. Nothing due: no line, and Mine says "Nothing needs you today." Tapping it opens all of them over the list: the first with its figures and buttons, the others as rows that lead to where each is decided.

| In this order | When |
| --- | --- |
| Stop | The latest price of an open trade is at or below its stop. Real money before paper |
| Split or bonus | A holding or open trade does not follow it yet |
| Open entry | An entry your rules allow is open on a stock you follow |
| Target | An open trade is at its next target |
| Gold and silver | Something is left to buy this week |
| Account | One kept by hand was last updated 7 days ago or more |

Each is a file in `src/ui/todo/`, listed in its `index.ts`. They use real prices only, also while the rest of the app shows demo ones.

## 1.2 Watching and Market

### Watching

- **First sentence.** On how many of the stocks you follow an entry is open.
- **Open entries.** Only there when an entry your rules allow is open now on a stock you follow. Up to three, with the entry and stop. Never for a stock under surveillance or one that looks stuck at its upper limit; its line in the list says so instead.
- **The list.** The stocks and indices you follow, open entries first (those your rules allow before those they refuse), then setups that are forming, filtered by group: Watching, Researching, Ready to plan, Rejected. Each row has a plain note, a 30-day line, the price and the day's change. Swiping a row left removes it, with Undo for 8 seconds.

### Market

- **Headline.** The day in one sentence, from fixed rules (`src/domain/words.ts`). An index older than the stocks is named with its date.
- **Indices.** Nifty 50 with a line of its recent closes, then the others in the order of the config. Each shows its date, or `live`, when it differs. India VIX has no colour, because its rise is neither good nor bad.
- **Market mood.** Risk-on, Caution or Risk-off, since when, what it means for new trades, and the figures behind it ([4.9](04-scanner-and-strategies.md#49-market-mood)).
- **Scans** and **ETFs** lead to their own pages.
- **The whole market**, per exchange: how many companies rose, highs and lows, and the biggest moves among liquid stocks. ETFs are not counted.

## 1.3 Mine

Only on a deployment with the 6-digit code; otherwise the page says what to do. Prices are always real, also in demo mode. Holdings leave the device when you sign out.

### The list

- **Value**, and the change of the last trading day.
- **Against the Nifty 500** (`portfolio.yardstick`): what you made, and what the same rupees would have made in the index from the same days, over 6 months, a year, 3 years or everything (`src/domain/compare.ts`, `mine.ts`). Press the chart, or use the arrow keys, for one day's figures. Finished days only, charges included, dividends on neither side.
- **Left out** and named: holdings without a purchase date, price or cost, or with a split to confirm. "Give the dates" lists every purchase without one. Splits from before the published year are never asked about, so entries from then are taken as in today's shares.
- **Trades**: each open one with the room to its stop. **Stocks** and **funds**: points ahead or behind since you bought, within the time chosen; under 30 days "New" (`portfolio.newDays`). What is over a limit, weak or has a split to confirm comes first.
- **Nothing needs you today**, when nothing does. Then the list is closed until you open it.
- **Coming up** within 45 days (`portfolio.comingDays`): market holidays, and shares that become long-term for tax.
- **Nothing owned yet**: an example, and the three ways to add.

### In figures

- **Value**, the change of the last trading day, and the gain or loss against what was paid, without charges. It says the day of the prices or how many are live. Shares bought that day count from what they cost.
- **Divided** over sectors, groups (long-term or swing) or accounts, as bars. Tapping one shows only its stocks, and the three can be combined.
- **The stocks**, by value: shares, average price, part of the whole, value and gain. One held in several accounts is one line. A stock without a price is listed, and left out of the total.
- **Held over 12 months**: how many shares are long-term for tax, which come next and when, and which have no purchase date.

### What it warns about

| Warning | When |
| --- | --- |
| Too much in one place | A stock is over 12%, or a sector over 30%, of the long-term holdings (`portfolio.maxStockPct`, `maxSectorPct`). A fund does not count as one company |
| Weak for a long time | A long-term holding closed below its 200-day average for 60 sessions in a row or more, and is over 30% under its highest price of 250 sessions (`portfolio.weak…`, `src/domain/weak.ts`) |
| Is this account still right? | An account kept by hand was last updated 7 days ago or more (`portfolio.staleDays`). "Nothing changed" starts the days again on all devices |
| Splits and bonuses | The number of shares in a holding or open trade does not follow an event of about the last year |

- **Weak** looks at the price only. It asks you to look at the business and never says to sell. Funds and swing holdings are left out. A stock with under 259 sessions of prices is named as not checked; so is one priced only by a broker that moved 25% or more in a day, as those prices may not follow splits.
- **Splits and bonuses** (`src/domain/ownSplits.ts`) are applied only when you agree, or you can say "Already counted". A split is an entry of its own and a bonus is free shares dated the ex-date, so removing the entry undoes it. Imports and "already held" entries made after the event are taken as right. On a trade the shares, stop, targets and earlier sales change together; until you answer, it raises no alert. An event without terms is only pointed out, when it changed the price by 25% or more.

### Adding holdings

- **Type one in**: bought, sold or already held, with shares, price, date, charges if known, and the account. The date may be left out for shares already held. Selling more than was held on that day is refused.
- **Import from ICICI Direct**, after the day's Breeze login. It shows what is new, changed, gone and the same, and saves only after you confirm. Entries made by hand are kept while the number of shares agrees; otherwise one undated entry takes their place, and the sheet says so. Stocks it does not recognise can be chosen by hand. It also reads your past trades (about two minutes, or go on without). A stock whose trades, with splits, bonuses and demergers followed, lead to exactly the shares held gets every purchase and sale with its date and charges, to look at before saving; one sold completely is added for the tax report. The others get one undated entry.
- **Paste a list** (`src/domain/pasting.ts`): a stock on each line with its shares and average price, typed or from a spreadsheet. It is read on the device. Unclear lines are listed with the reason, and the same preview follows. Stocks not in the list stay, unless you say it is the whole account.

### Gold and silver

`src/domain/metals.ts` suggests what to buy of each this week. The targets are 10% ± 3 points of all holdings for gold and 5% ± 2 for silver (`metals`).

| Your share is | It suggests |
| --- | --- |
| Below the range | 1.5 times your usual weekly amount |
| Inside the range | Your usual amount |
| Above the range | Nothing |
| Above the target by more than 2 times the band | Selling some, back to the target |

What was bought since Monday is taken off. Your usual amounts start empty and are set on the page. Funds and gold bonds are known by name. The price is not compared with the fund's own value (iNAV), and the page says so.

## 1.4 The page of a stock, ETF or index

One kind of page for everything (`src/ui/pages/Stock.tsx`, its words in `src/domain/page.ts`). What stands where, and why: [design/yardstick.md](../design/yardstick.md#3-structure).

- **Top.** Name, place in the list it was opened from, arrows to the one before and after it (or a swipe sideways), price, change, the time of the price, one sentence, and a chart. Under the chart: what it shows, kept for each kind of page, and **Full chart**.
- **What to do**, as an order with its reason, then the checks, the numbers, your note, and two buttons.
- Marks such as SME, T2T or ASM and a price stuck at its limit are explained above what to do.

| It is | The sentence and chart | What to do | Checks |
| --- | --- | --- | --- |
| A trade you are in | Room to the stop and to the next target; candles, or the price against the Nifty 500 | Hold, sell at the stop, or sell half at a target | Those of its strategy on the day before you bought, with the result on past prices |
| Something you hold | Points ahead of or behind the Nifty 500 since you bought | Correct the entries, confirm a split, write down a stop, trim, buy no more yet, or nothing | Trend (200-day average), size and sector against your limits |
| A company you do not own | The plan, when there is one; else the price against the Nifty 500 over a year | By the plan, your rules and the result on past prices | Every check of the chosen strategy, and the score |
| An ETF | As above; what it follows | Use a limit order when under ₹1 crore a day is traded (`funds.thinTurnover`); check its worth first | None. Others that follow the same |
| An index | Against its 200-day average | Nothing: it cannot be bought directly | None. Returns, range and trend |

- **Trim** says how many shares bring a company under your limit. If waiting lowers the tax and the day is within 90 days (`portfolio.taxWaitDays`), it names that day, with the tax now and then.
- **Breakout or Pullback.** One plan each; the better one opens first. On something you own they are under "If you think of buying more".
- **The plan.** The trade as a sentence: how many shares, up to what price, where to get out, what to aim for. Then its cost, the loss if stopped, the loss if the price jumps past the stop, the day to buy and when to skip it, and an order note to copy ([4.12](04-scanner-and-strategies.md#412-buying-range-and-order-note)). A setup your rules refuse says "Do not take this one" and why ([4.10](04-scanner-and-strategies.md#410-trade-rules)). A signal past its last valid day is called expired.
- **Numbers.** What you paid, gain or loss and the result at the stop (after all charges, before tax), delivery, and for each account its purchases with the day they become long-term, long-term or swing, and its entries. A missing date is asked for at the top.
- **What if I sell?** (`src/domain/selling.ts`) For an account, a number of shares and a price: what you keep after charges and tax, and what the sale does to this year's tax. If waiting lowers the tax, it says from which day, by how much, and what fall in the price would use that up. Nothing is saved or ordered.
- **Your note.** Note and group, for stocks you follow. Saved with a button, and when you leave the page. A trade keeps its own note.

What an ETF follows is worked out from its symbol or name (`funds.follows`, `src/domain/funds.ts`). Its iNAV, yearly cost and tracking have no source yet, and the page says so.

### Full chart

A page of its own (`#/stock/NSE:TCS/chart`, `src/ui/pages/FullChart.tsx`).

- Candles from 1 minute to 1 month, chosen with the button at the top right, with times in IST. Below the chart, how far back to show, up to everything there is. Older years load when you pull the chart back to its first bars.
- The line above shows the bar you point at, else the last one: change, open, high, low, volume, and how that compares with the 20 bars before.
- Up and down swipes scroll the page. Sideways and pinching move the chart. Press and hold points at a bar.
- **Add an indicator**: SMA, EMA, VWAP, Bollinger, Supertrend, volume, delivery %, RSI, MACD or ATR, each with its own settings and as often as wanted. Each is a chip under the chart with its value; tap it to change or remove it. One that cannot be drawn says why.
- **Layouts** saves the indicators and timeframe under a name, for all stocks or only this one, shared between devices. A stock with a layout of its own opens with it.
- Splits and bonuses have a mark on their day. **Prices as traded**, only on such stocks, shows the prices of the time.
- Your stop and next target, else the entry, stop and targets of a plan, are drawn on daily candles; your average cost on all. Each can be switched off.

## 1.5 Scans and strategies

- **Scanners.** Seven built in, plus your own. "Change a copy" makes a built-in one yours. Import and export as JSON. Two need data the app lacks (Intraday VWAP momentum, Quality at a reasonable price); they are listed but blocked, with the reason.
- **Making one.** Name, timeframe, nested All and Any groups of conditions, which stocks to look at, and four ranking weights. An invalid condition blocks saving and says why.
- **Where to look.** My stocks, NSE, BSE or Both. Both can show a company listed on both exchanges only once.
- **Running.** A whole exchange is downloaded once (about 6 MB), then checked in pieces with progress. These scans keep matches only. My stocks keeps everything, so you can see what did not match and why.
- **Results.** Ranked by score, each with its main reason. Opening one shows every rule and the score's four parts. The last run of each scanner is kept and shown offline.
- **Your trades.** Those with real money are under Mine, where the link says how many are at or below their stop; those on paper are under Strategies. Open and finished, with how much of your limits is used and how many separate bets your trades are ([4.11](04-scanner-and-strategies.md#411-trade-journal)). Add one there, or with "I took this trade" on an open plan.
- **Strategies.** What each made a year on past prices, and by how many points that was ahead of or behind the Nifty 500.
- **Test the strategies.** A replay of past days with your own rules ([4.13](04-scanner-and-strategies.md#413-backtest)).

## 1.6 Search

Every liquid NSE and BSE stock, and ETFs, from a small list, without downloading prices. With Breeze connected, also NSE stocks missing from it; these are fetched on demand and never scanned. Opening a stock loads that exchange's data once. A company on both exchanges appears twice.

## 1.7 Settings

- **Your devices.** What is shared, what waits to be sent, and the sign-in.
- **Tax report.** See 1.8.
- **Data and jobs.** What is downloaded, when each source last worked and what is wrong if it does not, every job with its buttons and latest runs, and the coming holidays. **Fetch again** reads the files from a chosen day up to the latest once more.
- **Price source.** End of day (default), FYERS, ICICI Breeze or Demo, each with its login. Breeze has a **Run test**.
- **Risk and sizing.** Capital, risk per trade, most in one stock, targets and least reward after charges; the limits on all trades together and on holdings; whose charges plans use, with what three sizes of trade cost.
- **Scanners and market.** What the built-in scanners start from, the turnover at which a stock joins or is set aside, and the indices. Below them every saved version of the config, with Restore.
- **Appearance.** Follow the phone, light or dark. Kept per device.
- **Backup and restore.** Scanners, watchlist, layouts and sizing as JSON. **Logins, holdings and trades are never exported.** Also erases everything on the device; what is shared comes back at the next sync.

Background loads that failed are listed at the top.

## 1.8 Tax report

For each financial year with a sale: the gains by kind, an estimate of the tax with cess, losses not used, and how much long-term gain on shares is still free of tax. Below it every sale with the purchase it was matched with, and a CSV file.

- Sales are matched inside one account and one listing: shares bought that day first, then the oldest.
- A sale without a purchase or its date is listed to be completed, and left out of the estimate.
- Rates, the free amount and the words that mark gold and debt funds are in the config (`tax`). A year before the first rates shows gains only.
- Not included: surcharge, rebates, losses of earlier years, an unused basic exemption, dividends, and the 31 January 2018 price for older shares (the report says when it matters).

## 1.9 Rules for honest data

- Every number shows its date or that it is live.
- Demo data says so on every page, never claims to be live, and is never mixed with real prices.
- A missing input never passes a condition, and the rule says so.
- A candle that is still forming marks a plan as not final until the close.
- Every page with a suggestion says that it is not advice, and how the strategies did on past prices. A plan to buy says it beside the sentence, with the figures. They are kept with each strategy and count only for the version that was tested.

## 1.10 Not built

Paper trading by itself, alerts, tracking what became of each signal, fundamentals, intraday scanners, streaming for FYERS, live BSE prices. See the [plan](../plan.md).
