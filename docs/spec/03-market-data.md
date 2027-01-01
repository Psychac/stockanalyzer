# 3. Market data

## 3.1 Data sources

`DataSource` is a provider id (`demo`, `fyers`, `breeze`; see the providers registry in doc 2) or `market`. The source decides where the **watchlist's** prices come from; market-wide scans always use the backend's end-of-day data regardless of source. Default for new installs: `market`.

| Source | Needs | Coverage | Freshness |
|---|---|---|---|
| `market` (End-of-day) | Nothing | Every liquid NSE and BSE stock | Daily, after the close |
| `demo` | Nothing | 50 synthetic stocks, made-up prices, benchmark `NSE:NIFTY50` | Static. Intraday refused. |
| `fyers` | FYERS app ID and secret; daily login | NSE | Daily history plus quotes polled each minute |
| `breeze` | ICICI app key; daily login; relay | NSE only (no BSE, no MCX) | Daily history plus live ticks over a socket while the market is open |

### FYERS

Pure PWA: the browser calls FYERS directly (CORS is open). OAuth-style login: redirect to `generate-authcode`, return with `auth_code` to the registered redirect URL, `POST validate-authcode`. Auth header `app_id:access_token`. Symbols are `NSE:<SYMBOL>-EQ`; benchmark `NSE:NIFTY50-INDEX`. History is chunked to 365 days per call; quotes in batches of 50. Rate limited by `RateLimiter` (plan: 5 calls/s, 50/min, 5,000/day). **Sessions end at 06:30 IST**; the app reconnects each trading day.

### ICICI Breeze

Needs the relay because the session exchange is a GET with a JSON body and the data host sends no CORS headers. Flow: user logs in at ICICI; ICICI **POSTs** the one-time code to the registered redirect, which must be `https://<deployment>/api/breeze/callback`; the callback redirects into the app with a GET carrying `apisession`. A manual "paste session code" fallback exists. History v2 needs only `X-SessionToken` and `apikey` headers, no secret or checksum. Daily bars only. Live prices use ICICI's socket.io stream directly from the browser (join channel `4.1!<token>`, 21-field NSE quote array). Symbols are mapped from `master.json`, a **build-time snapshot** of ICICI's instrument master (that file has no CORS header). Index codes: benchmark is the NIFTY BeES ETF (`NIFBEE`) for the stream; other index history codes and the index tick layout are **unverified against a real login**; Run test reports whether index ticks arrive.

### Provider contract (`src/providers/types.ts`)

```ts
interface MarketDataProvider {
  id: DataSource; label: string; isLive: boolean   // demo is never live
  connect(); disconnect(); getConnectionStatus()
  getInstruments?()                                 // demo only
  getHistoricalCandles(instrument, interval, bars): Promise<CandleSet>
  getCandlesSince?(instrument, interval, sinceMs): Promise<Candle[]>
  getQuotes(instruments): Promise<Quote[]>
}
```

Errors are `ProviderError` with kind `auth | rate | network | api`; `auth` and `rate` stop a batch load.

## 3.2 Feed status and the data badge

`Feed.mode` is one of `demo | eod | live | cached | stale | none`, shown as a badge (`DEMO DATA`, `EOD`, `LIVE`, `CACHED`, `STALE`, `NO DATA`). A banner appears for `cached`, `stale` and `none` states or whenever a message needs attention. A line at the top says which prices these are and from when, and a chip on it shows the market: Pre-open (09:00), Open (09:15), Closing (15:15, the closing auction included), Closed (15:40) or Holiday. Live prices run only from 09:15 to 15:40 on trading days, and only while the app is visible. During 09:15 to 15:15, `live.staleSec` (30) seconds without a price turn the badge to `STALE` with the time of the last one; a source that is polled is given two turns. A dropped connection or no network does so at once, at any hour. It goes back to `LIVE` with the next price. `src/domain/calendar.ts` lists the holidays and special sessions of 2026 and 2027; a year without a list is treated as plain weekdays. A daily bar is treated as final at 15:40, when the closing auction is over.

## 3.3 What gets live prices

Starring an NSE stock while FYERS or Breeze is connected fetches only that stock's history and joins it to the live feed; un-starring drops it. BSE stocks, and everything scanned market-wide, are end-of-day only. Stocks found through Breeze-only search are fetched on demand and are never scanned.

NSE stocks you hold or have an open trade in get live prices too (`joinOwned` in `src/stores/live.ts`), on top of the shared end-of-day candles. Only when those are missing or a day behind is the source asked for candles of that stock. A stock it cannot price keeps its last close and is named in More, under "Some data could not be loaded". They are not part of a watchlist scan.

## 3.4 Market-wide end-of-day data

Published by the backend (doc 5), downloaded by the client.

- **Content**: per stock, arrays of open, high, low, close (integer paise) and volume aligned to a shared `dates` list, and for NSE delivery as a whole percent (-1 when not known); up to **260 sessions**; one history per exchange.
- **Liquidity rule**: a stock is admitted on a day its turnover reaches Rs 50 lakh; it becomes inactive when its average turnover, counting sessions without a trade as zero, falls under Rs 25 lakh, unless it averaged Rs 50 lakh over the last 20 sessions. Inactive stocks are still updated every day, in files only the server reads. The values are in the config (`market`) and applied by the ingest only. Result: about 2,400 stocks per exchange.
- **Shares only**: NSE series EQ, BE, SM and ST; BSE groups A, B, T, X, XT, Z, P, E and SME (M, MS, MT) with an ISIN starting `INE`, so BSE has no funds or bonds. NSE lists funds under EQ like shares; they are kept, as fund holdings and the metals page need their prices, and scans leave them out.
- **SME and trade-for-trade** (`src/domain/board.ts`): taken from the series or group, stored as the days on which it changed, and marked in lists as SME and T2T. BSE also gives the lot size of SME stocks, which the trade plan rounds down to.
- **Surveillance** (`src/domain/surveillance.ts`): ASM (long and short term), GSM and ESM with their stage, from NSE's daily `REG1_IND` file, in a small file of its own. BSE listings get the status of the same company on NSE, by ISIN; a stock not on the list is unknown, never clear. When the day's list is not out yet, the last one stays under its own date. Only the newest list is kept, so backtests do not use it.
- **Price limits** (`src/domain/circuit.ts`): a day whose high or low is exactly the price a 2, 5, 10 or 20% limit gives, in the share's price steps or in steps of 5 paise, and that closed within 0.1% of it, is marked as looking stuck at its limit. Worked out on the device from the candles. Against NSE's list of 30 Dec 2026 (`api/_lib/data/limits.test.ts`), among stocks traded enough to be in the app, it finds 43 of the 52 that ended at their limit and marks 2 that did not. The rest got there in the last minutes: the published close is an average of the last half hour, which had not caught up.
- **Corporate actions**: prices are stored as the exchange gave them, and each stock carries its splits and bonuses beside them as factors (`f`: date, numerator, denominator, words). The app and the ingest work out adjusted prices from the raw ones in one step (`src/domain/adjust.ts`), so nothing drifts and both can be shown. The factor comes from NSE's list of corporate actions (`api/_lib/data/actions.ts`); BSE listings of the same company are matched by the first nine characters of the ISIN, as the rest changes with a split. Where the list has nothing, a previous close more than 0.05% off the last close gives the factor, which is the only way for companies on BSE alone. When the list and the previous close disagree, the one nearer to the day's opening is used, and the job warns. When the list cannot be read, the previous close is used, and the first such day is kept in the manifest (`unchecked`); the next run with a new day corrects it. A live price on the ex-date itself is still compared with the unadjusted close until that evening's run.
- **At start**, the saved copy of the watched exchanges, and of the stock the app opens on, is shown before anything is asked of the network, then brought up to date.
- **Older years** (`src/market/older.ts`, `src/stores/older.ts`): for charts only. When a chart is pulled back to its first bars or a longer stretch is tapped, the stock's shard is downloaded once (`older/index.json.gz` says which file), and that one stock is kept in `db.older`, at most 40 of them. `joinOlder` puts the years in front of the published history: bars before the stock's first published one, and factors up to that day, come from the archive. It refuses when the archive ends earlier, since a split could be missing in between.
- **Sync** (`syncExchange`): a cache whose revision is current and date is latest costs nothing; one at or after the snapshot date applies only the daily delta files; otherwise the snapshot is downloaded and deltas applied on top. A rewrite with the same date carries a higher `rev`, which forces clients with older caches to download again.
- **Identity**: `NSE:<SYMBOL>` and `BSE:<code>` are different instruments. ISIN links them for display and for the "count each company once" option.
- **Metadata**: NSE ISIN and name come from Upstox's public instrument master; industry comes from the free Nifty Total Market, Microcap 250 and IPO lists by ISIN (869 companies on 31 Dec 2026, about 4 in 10 NSE stocks). The rest are `Unclassified`; choosing a sector excludes them, and the scan says how many.
- **Benchmarks** for relative strength: `NSE:NIFTY500` for NSE stocks, `BSE:BSE500` for BSE stocks.
- **Indices** published daily (about 270 bars each), listed in the config (`market.indices`): Nifty 50, Bank Nifty, Nifty IT, Nifty Fin Service, Nifty Midcap Select, Nifty 500, India VIX, Sensex, BSE 500, Bankex. Each shows the date of its own close, in amber when the stocks are from a later session.
- **Pulse**: a small daily summary (breadth, 52-week highs and lows among stocks with about 6 months of history, top movers) so the Markets page downloads no prices. It counts companies only: funds are left out, as a basket moving is not a company moving.
- **Search index**: every stock as `[id, symbol, name, isin, sector]`, about 65 KB gzipped.
- **Degradation**: if the backend is unreachable, the device cache stays usable and is labelled stale. Cached data is public and re-downloadable, so it is excluded from export.

## 3.5 Chart timeframes

| Timeframe | Source | History |
|---|---|---|
| 1D | Active source (market, FYERS, Breeze, demo) | up to 260 sessions |
| 1W, 1M | Rolled up from daily bars (`aggregate`), so they work on every source. The last bar is "forming" until its period ends (a week ends with Friday). | derived |
| 1m, 5m, 15m, 30m, 1h | **Upstox public history endpoint** (`api.upstox.com/v3/historical-candle`), keyed by `<EXCHANGE>_EQ|<ISIN>` or an index key, fetched only for the chart in view and refreshed every 45 s while the market is open | 1m: 6 days; 5m and 15m: 30 days; 30m and 1h: 90 days |

Intraday caveats: Upstox documents the endpoint as needing a login but does not enforce it today, so it **could be closed at any time**; the chart names its data source and falls back gracefully, leaving the daily chart untouched. A stock whose ISIN is unknown has no intraday. Demo data refuses intraday, because synthetic prices must not sit beside real candles. The trade plan is built on daily bars and drawn on the 1D chart only. **Scanners remain daily.**
