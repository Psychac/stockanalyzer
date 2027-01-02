# 3. Market data

Two kinds of prices meet in the app: the **shared end-of-day data**, which the backend publishes for every liquid stock, and an optional **price source** for the stocks you follow.

## 3.1 Price sources

The source decides where the prices of your own stocks come from. Scans of a whole exchange always use the shared data.

| Source | Needs | Covers | How fresh |
| --- | --- | --- | --- |
| `market`, End of day (default) | Nothing | Every liquid NSE and BSE stock | Daily, after the close |
| `breeze` | ICICI app key, daily login, the relay | NSE | Daily history, live ticks while the market is open |
| `fyers` | FYERS app ID and secret, daily login | NSE | Daily history, quotes once a minute |
| `demo` | Nothing | 50 stocks with made-up prices | Fixed. No intraday charts |

Breeze, FYERS and demo are entries in the providers registry and share one contract, `MarketDataProvider` in `src/providers/types.ts`: connect, daily history and quotes, plus optional parts such as a live stream. Errors are of kind `auth`, `rate`, `network` or `api`; the first two stop a batch of loads.

### ICICI Breeze

- **Why it needs a relay.** Its login call is a GET with a body, which a browser cannot send, and its data host sends no CORS headers. So `api/_lib/breezeRelay.ts` passes these calls on, in dev and on Vercel alike. The live stream accepts browsers directly.
- **Login.** You log in at ICICI, which POSTs a one-time code to `/api/breeze/callback`. That sends the browser into the app with a normal GET. The code can also be pasted.
- **History.** Needs only the headers `X-SessionToken` and `apikey`, no secret. Daily bars only.
- **Live.** A socket.io stream, channel `4.1!<token>`, with 21 fields per NSE quote.
- **Codes.** Breeze has its own stock codes (Reliance is `RELIND`), looked up in `master.json`, a copy of ICICI's list made at build time. The benchmark is an ETF (`NIFBEE`).
- **Holdings.** Two requests signed on the server ([5.1](05-backend-api.md#51-endpoints)).
- **Not confirmed with a real login**: the history codes of the other indices, and live index levels. **Run test** says whether index ticks arrive.

### FYERS

- The browser calls FYERS directly. Login goes to `generate-authcode`, comes back with `auth_code`, and `validate-authcode` gives the session, which ends at 06:30 IST.
- Symbols are `NSE:<SYMBOL>-EQ`, the benchmark `NSE:NIFTY50-INDEX`. History comes 365 days a call, quotes 50 stocks a call.
- FYERS allows 5 calls a second and 50 a minute. Breaking the second limit more than 3 times in a day blocks the account until the next, so the app stays at 4 and 40.
- **The app secret has to be on the device**, as FYERS has no login without it. It is kept only for the login unless you tick Remember, never exported, and should belong to an app with the Market Data permission only.
- **Never tried with a real account.** Open points: the time stamp of daily candles, whether `http://localhost` works as a redirect URL, and whether today's unfinished bar is in the history.

## 3.2 Live, stale or a close

Prices are always marked as one of `DEMO DATA`, `EOD`, `LIVE`, `CACHED`, `STALE` or `NO DATA`. A line at the top says from when they are, and a chip shows the market:

| From | Market |
| --- | --- |
| 09:00 | Pre-open |
| 09:15 | Open |
| 15:30 | Closing: the closing auction, until 15:40 at the latest, and a few minutes for its prices |
| 15:45 | Closed. The daily bar is now final |

Holidays and special sessions of 2026 and 2027 are in `src/domain/calendar.ts`. A year without a list is treated as plain weekdays.

- Live prices run only from 09:15 to 15:45 on trading days, and only while the app is visible.
- From 09:15 to 15:30, 30 seconds without a price (`live.staleSec`) turn the mark to `STALE` with the time of the last one. A source that is polled is given two turns. A dropped connection does so at once, at any hour.
- It returns to `LIVE` with the next price.

**What gets live prices**: NSE stocks you follow, hold or have an open trade in, with a broker connected. Holdings and trades join on top of the shared candles (`joinOwned` in `src/stores/live.ts`); the broker is asked for their history only when the shared one is missing or a day behind. A stock it cannot price keeps its last close and is named under More. BSE stocks have no live source.

## 3.3 The shared end-of-day data

Published by the backend ([doc 5](05-backend-api.md)), one history per exchange with up to **260 sessions**: open, high, low and close in whole paise, volume, and for NSE the delivery percentage.

### Which stocks are in it

- **NSE**: series EQ, BE, SM and ST. ETFs are under EQ and are kept, as holdings and the metals page need their prices; scans leave them out.
- **BSE**: groups A, B, T, X, XT, Z, P, E, M, MS and MT with an ISIN that starts with `INE`, so no funds or bonds.
- **Liquid ones only**, about 2,400 per exchange. A stock joins on a day ₹50 lakh of it is traded. It becomes inactive when its average falls under ₹25 lakh, counting days without a trade as zero, unless it averaged ₹50 lakh over the last 20 sessions. Inactive stocks are still updated, in files only the server reads. The values are in the config (`market`).
- `NSE:<SYMBOL>` and `BSE:<code>` are different instruments. The ISIN links them, for the option to count each company once.

### What is known of each stock

| Fact | Where it comes from |
| --- | --- |
| Name and ISIN | NSE: Upstox's public instrument list. BSE: its daily file |
| Sector | The free Nifty Total Market, Microcap 250 and IPO lists, by ISIN: 869 companies, about 4 in 10 NSE stocks. The rest are `Unclassified`. Choosing a sector in a scan leaves them out, and the scan says how many |
| SME, trade-for-trade | The series or group, stored as the days on which it changed (`src/domain/board.ts`). BSE also gives the lot size of SME stocks, to which trade plans round down |
| Surveillance | ASM, GSM and ESM with their stage, from NSE's daily `REG1_IND` file (`src/domain/surveillance.ts`). BSE listings get the status of the same company on NSE. A stock not on the list is unknown, never clear. Only the newest list is kept |
| Stuck at its price limit | Worked out from the day's prices (`src/domain/circuit.ts`): the high or low is exactly the price a 2, 5, 10 or 20% limit gives, and the close is within 0.1% of it. Against NSE's list of 30 Dec 2026 it found 43 of 52 and marked 2 wrongly |

### Splits and bonuses

Prices are stored as the exchange gave them, with each stock's splits and bonuses beside them as factors. The app and the backend work out adjusted prices in one step (`src/domain/adjust.ts`), so nothing drifts and both can be shown.

- The factor comes from NSE's lists of corporate actions, one each for shares, SME companies and funds. BSE listings of the same company are matched by the first nine characters of the ISIN, as the rest changes with a split.
- Where the list has nothing, a previous close more than 0.05% off the last close gives the factor. It is the only way for companies on BSE alone.
- When the two disagree, the one nearer to the day's opening price is used, and the job warns.
- A demerger is listed without terms. When the previous close did not move and the day opened lower, the opening price gives the factor, and the job warns. A rights issue gives none, with a warning.
- When the list cannot be read, the previous close is used, and the next run with a new day corrects it.
- On the ex-date itself, a live price is still compared with the old close until that evening's run.
- Ordinary dividends are not adjusted.
- A rebuild publishes the same days under a higher revision. A device takes those at its next check, not only when there is a new day.

### Published beside the prices

- **Indices**, about 270 bars each, listed in the config (`market.indices`): Nifty 50, Sensex, Bank Nifty, Nifty IT, Fin Services, Bankex, Midcap Select, Nifty 500, BSE 500, India VIX. Each shows the date of its own close. Stocks are compared with the Nifty 500 or the BSE 500.
- **Pulse**, a small daily summary for Market: how many companies rose, highs and lows among stocks with about 6 months of history, and the biggest moves.
- **Search list**, about 65 KB: id, symbol, name, ISIN and sector of every stock.

### How a device keeps up

1. The saved copy is shown before anything is asked of the network.
2. A copy that is up to date costs nothing. One that is a few days behind gets only the small daily files. Otherwise the whole snapshot is downloaded.
3. When a day is published again, its higher revision makes every device download anew.
4. Without the backend the copy stays usable and is marked as stale.

## 3.4 Older years

For charts, and for the comparison on Mine when it starts before the published year (`loadYears` in `src/stores/older.ts`, which also reads the index levels); scans and plans use the published year. When a chart is pulled back to its first bars, or a longer stretch is tapped, the file with that stock is downloaded once and the stock is kept on the device, at most 40 of them (`src/market/older.ts`, `src/stores/older.ts`).

The older years go in front of the shared prices, never of a broker's. They are refused when the archive ends before the stock's first published bar, as a split could be missing in between.

## 3.5 Timeframes

| Timeframe | Comes from | Goes back |
| --- | --- | --- |
| 1D | The price source, plus the older years | To 2005 at most |
| 1W, 1M | Rolled up from daily bars. The last one is forming until its period ends | The same |
| 1m | Upstox's public history | 6 days |
| 5m, 15m | The same | 30 days |
| 30m, 1h | The same | 90 days |

Intraday candles are fetched only for the chart in view, and again every 45 seconds while the market is open. They need the stock's ISIN. Upstox documents a login for this address but does not ask for one today, so **it could close at any time**; the chart names its source, and the daily chart does not depend on it. Scanners use daily bars only.
