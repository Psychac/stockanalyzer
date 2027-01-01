# Advofin — Spec v2

Status: plan, last updated 24 Dec 2026. Master copy: this file (edit here, not elsewhere).

Advofin is a personal, mobile-first investing app for Indian markets: market data and charts, a scanner and trade planner, your holdings, weekly reviews of long-term holdings and gold/silver ETFs, and swing strategies in backtest and paper mode. It only suggests; live orders come later. It grows out of the existing [stockanalyzer](https://github.com/Psychac/stockanalyzer) repo (TypeScript, Vercel, about Phases 1–3 already built), reworked to the guiding principles below. This spec replaces the November spec and is written for Claude to build from.

## Guiding principles

These seven rules decide every design and build choice. When two pull against each other, the higher one wins, except that a speed target is never given up.

1. **Simple.** Build the simplest thing that works. No always-on server until live orders need one. Nothing is built before a phase needs it.
2. **Configurable.** Every tunable value (times, thresholds, caps, sources, symbol lists, markets) lives in versioned config, never in code.
3. **Extensible.** Brokers, data sources, jobs, indicators, rules and alert channels are registries. Adding one is one new module plus its config section, with nothing else changed.
4. **Modular.** Each module exposes a small interface and owns its own data. Logic modules (indicators, rules, strategies) do no I/O, so jobs, backtests and the app run the same code.
5. **Fast.** Work is done ahead of time by jobs, so the app only reads prepared files. On 4G: any screen with stored data under 1 second, search results while typing, a chart under 2 seconds.
6. **Intuitive.** Useful on first open with no setup. Every number shows its date or live state; every suggestion shows its reasons on the same screen; the same patterns everywhere (bottom sheets for add and edit, one stock page for everything).
7. **Smooth.** Screens paint from cache at once and refresh in the background; skeletons, never blank screens or layout jumps; 60 fps scrolling and chart gestures; subtle motion that respects reduced-motion settings.

## Architecture

Scheduled jobs do all the work and write results; the app only reads. Nothing runs all day until live orders need a server.

```text
Exchange files ──fetch──▶ Jobs (TypeScript) ──write──▶ Market data files ──read──▶ App (PWA)
NSE and BSE, nightly      Vercel cron, chunked,        Vercel Blob: snapshot       static on Vercel;
                          resumable                    per exchange + deltas       charts, indicators,
                              │                                                    scanner on device
                              └──write results──▶ Private database ◀──read, write── Functions (TS) ◀── App
                                                  Turso: holdings, config,          login, saves, Breeze
                                                  journal, reviews, paper           relay, run now
                                                                                         │
                                                                    ICICI Breeze ◀──session, quotes
                                                                    (live feed: app connects directly)
```

| Part | Runs on | Does |
| --- | --- | --- |
| Jobs | Vercel functions in Mumbai, started by the daily cron or from the app. Long work is chunked to the 300-second limit and resumes where it stopped. NSE, BSE and Upstox were confirmed reachable from there | Nightly data, backfill, weekly reviews, paper trading, Telegram alerts |
| Market data files | Vercel Blob behind its CDN (public: it is public market data) | Per exchange: one history snapshot plus small daily deltas, a search list, an index file. Never one file per stock (Blob allows 2,000 uploads a month) |
| Private database | Turso (hosted SQLite), reached only through functions | Config versions, holdings and lots, watchlist, journal, review results, paper ledger, job runs |
| Functions | Vercel serverless, TypeScript | Owner login, saves, the Breeze relay (its session call and data host can’t be reached from a browser), Run now |
| App | Static PWA on Vercel, React + TypeScript | Search, charts, indicators, scanner, portfolio, reviews; works offline from its local cache |

- **Live prices:** Breeze’s live feed accepts browser connections, so the app streams directly (real-token ticks still to verify). Polling quotes through the relay is the fallback. FYERS (already built) is an optional second live provider that needs no relay.
- **Later:** live orders need a fixed IP (SEBI), so they bring back a small VM. Nothing before that needs one.

## Phases

Build in order; a phase starts only when the previous one’s done-when checks pass. Each phase has its own section under Phase details, with modules, behaviour, data, screens and checks. The whole MVP (Phases 0–10) only suggests and places no orders.

| Phase | Name | After this phase you can |
| --- | --- | --- |
| 0 | Rework the base | Use the existing app, restructured to the guiding principles: CI, split state, registries, versioned config, private database, login |
| 1 | Market data | Search every NSE and BSE stock, ETF and index; see yesterday’s numbers with delivery % and tradability flags; run any job now |
| 2 | History and charts | See multi-year adjusted history with indicators and saved layouts |
| 3 | Live prices | See verified live prices in market hours, with closed and stale states handled |
| 4 | Holdings | Sync ICICI holdings through Breeze; enter or import Groww holdings |
| 5 | Portfolio, watchlist, tax | See value, weights and lots; keep a watchlist; get the yearly gains report |
| 6 | Gold and silver review | Get the weekly buy amount, premium check and drivers panel |
| 7 | Fundamentals | Have results, shareholding and sector data for held and watchlist stocks |
| 8 | Holdings review | Get weekly Buy more / Average down / Hold / Trim / Exit with reasons |
| 9 | Swing planning | Use the scanner and trade plans inside the risk framework, with a journal that tracks every signal |
| 10 | Backtest and paper | Backtest scanners and strategies with real costs, then run them on paper |
| Later | Not scheduled | Live orders, SIP assessment, more strategies, market-brief link, options, intraday |

## Decisions

| Topic | Decision |
| --- | --- |
| Codebase | Grow the existing `stockanalyzer` repo into Advofin. Every existing feature stays if it follows the guiding principles; anything that doesn’t is reworked first (Phase 0) |
| Users | One owner. Friends, if ever, run their own copy with their own keys |
| Orders | None until Later. Every output is a suggestion; you trade by hand in Groww, ICICI Direct or Upstox |
| Brokers | ICICI Breeze for live NSE prices, fallback data and ICICI holdings (no BSE). FYERS kept as an optional live provider. Groww holdings by hand or import. A broker for live orders is chosen Later. All behind one provider registry |
| Budget | ₹0 a month: free data, Vercel Hobby, Turso free tier. A domain is optional |
| Language | TypeScript everywhere: app, functions and jobs. Indicators and rules exist once, in `src/domain`, used by the app, jobs and backtests |
| Risk framework | From the repo’s `v2-proposal.md`: capital preservation first, core and satellite (only a capped satellite is traded), market regime states, delivery only, and evidence before money (backtest and paper before any real size) |
| Device | Phone first; desktop is a wider layout of the same app |
| Markets | India only in the MVP. Market, exchange, currency, calendar, tax and charges are data and config |
| Two pools | Every position is tagged long\_term or bot; bot logic never touches long\_term |
| AI | No LLM in any decision. The daily market brief stays a separate Claude skill |
| Advice | Nothing in the app is financial advice; it is a personal decision-support tool |

## Data sources

Each source is an adapter in the sources registry. Sources marked verify are tested in the Phase 0 spike before code depends on them.

| Need | Primary (free) | Fallback | Status |
| --- | --- | --- | --- |
| Daily prices, delivery % | NSE `sec_bhavdata_full`, BSE UDiFF bhavcopy | Breeze daily candles (NSE) | Built and verified from Vercel. Delivery % is stored for NSE; BSE's file has none |
| Universe and search | Exchange files, Upstox instrument master, Breeze security master | — | Built for liquid stocks |
| Sector | Nifty Total Market, Microcap 250 and IPO lists, matched to both exchanges by ISIN | Shown as unknown | Built, all three: 869 companies on 31 Dec 2026 |
| Surveillance (ASM, GSM) | NSE `REG1_IND<ddmmyy>.csv` in `nsearchives.nseindia.com/content/cm/`, matched to BSE by ISIN | Shown as unknown | Built on 31 Dec 2026 and tried on real files; not yet downloaded from Vercel. ESM, for very small companies, is read from it too. In it 100 means not flagged and 0 is a real GSM stage |
| Index levels | NSE index closing file | Upstox index candles (also gives past bars, Sensex, BSE 500, Bankex) | Both built; the NSE file was tried on 31 Dec 2026, not yet from Vercel. Upstox is an undocumented endpoint and may close |
| Corporate actions | NSE's corporate-actions list, also for the same companies on BSE | Previous-close ratio in the daily files | Built on 31 Dec 2026 and tested on NSE's December list and SBCL's real bonus day; the list has not been downloaded by the job yet. BSE's own list is not read: BSE refused the download |
| Trading calendar | NSE and BSE holiday lists | Bundled in `src/domain/calendar.ts` | 2026 and 2027 bundled and in use. The `calendar` job compares them with NSE's list every night and warns (built 31 Dec 2026); BSE's list is not read |
| Live prices | Breeze live feed (NSE only) | Breeze quotes through the relay; FYERS | Built; real-token ticks unverified |
| Intraday charts | Upstox public candles | — | Built; undocumented endpoint, may close |
| Holdings | Breeze (ICICI Direct); Groww by hand or export | ICICI export | Not built |
| Fundamentals | Screener.in Excel upload | Exchange XBRL, later | Not built |
| ETF NAV, iNAV and what each ETF follows | AMFI NAV file, NSE ETF quotes | What it follows: its name | Not built; samples are on the home list. ETFs have a page and a section of their own since 31 Dec 2026, without these |
| Macro (USD-INR, US real yield, dollar index, COT) | FBIL/RBI, FRED, CFTC | — | Not built |

Rules for every source: store the raw file unchanged, record source and fetch time on every row, respect each site’s terms and rate limits, and never reuse stale data silently.

## Config and registries

- **Config** is one YAML document validated by a schema, stored as versions in the private database. Each module owns its section (`sources`, `jobs`, `live`, `alerts`, `rules`, `metals`, `charges`, `strategies`, …). It is edited in the app through settings forms, never as raw text. Every save is a new version; any version can be restored; every recommendation records the version it used.
- **Registries** are how Advofin grows. Adding one is one module plus its config section:

| Registry | Interface | Entries today | Next |
| --- | --- | --- | --- |
| providers | candles, quotes, live feed, login | demo, FYERS, Breeze | Upstox, others |
| sources | `fetch(date)`, `parse(raw)` | NSE, BSE, Upstox (inside the ingest) | Calendar, NAV, macro |
| jobs | `run(params, ctx)`, chunked and resumable | ingest | calendar, review, metals, paper |
| indicators | declaration + pure `compute` | SMA, EMA, RSI, MACD, ATR, VWAP, relative volume | Bollinger, Supertrend, delivery % |
| scanners | typed rule tree + ranking weights | 7 presets plus your own | Tradability filters |
| rules | `check(inputs, config) -> pass / warn / fail + value` | — | Stock, sector and metals checks |
| strategies | `signals(date, bars, universe, positions)` | Breakout, trend pullback | Momentum rotation |
| alerts | `send(message)` | — | Telegram |

## Build conventions

- Keep the repo’s layers: `src/domain` (pure logic: indicators, rules, scanner, sizing; no React, no I/O), `src/providers`, `src/market`, `src/db`, `src/ui`, and `api/` for functions with shared code in `api/_lib`. Jobs live in `api/_lib/jobs`.
- State is split into small stores per area (live feed, market data, scanners, watchlist, auth), each re-reading state after every await.
- CI on every push: `tsc`, `vitest`, build, `oxlint` (no empty catch; a comment-only catch is for cosmetic cases, never a failed data load). Every rule and indicator has hand-checked tests; data code has real-file fixtures, including a real split day.
- Two modes: **dev** (your laptop, fixtures and a local SQLite file, `MARKET_DATA_ORIGIN` pointing at your own deployment) and **prod**. Real holdings never go into the repo, CI or dev.
- Money in integer paise in ledgers and tax; never floats.
- Times: schedules in IST, stored in UTC; jobs ask the trading calendar, never the weekday.
- When a source fails or an undocumented endpoint closes, stop and report back with options; never scrape around a block.
- Keep `docs/decisions.md` with every choice made while building; keep the repo’s as-built spec in `docs/spec` current.

## Open questions

- [x] Private database: Turso (see `decisions.md`)
- [x] Login: password only in Phase 0; a 6-digit code is added in Phase 4, before holdings are stored
- [ ] Does a real Breeze token stream ticks to the browser, including index ticks, and how long does a session last? (Phase 3)
- [ ] Where can we get Sensex and BSE index closes if Upstox closes its public endpoint? (Phase 1)
- [x] Market files keep only liquid stocks (about 2,400 per exchange); a holding outside them is priced privately from Phase 4 (see `decisions.md`)
- [x] Sectors come from three official Nifty lists; no clean free source covers every stock, so the rest show as unknown (see `decisions.md`)
- [ ] Do the Groww and ICICI Direct exports include buy dates, and if not, which report gives them? (before Phase 4)
- [ ] What are your gold and silver targets and bands, and how much do you buy of each every week? (before Phase 6)
- [ ] Which of your holdings should count together as one sector for the sector cap (for example, all private banks)? (before Phase 8)
- [ ] What are your satellite size, risk per trade, open-position limit and loss stops? The `v2-proposal.md` values are the starting point. (before Phase 9)
- [x] What should the app look like: colours, type and overall feel? See `design/README.md`
- [ ] Is Advofin safe as a public name? An Austrian litigation funder, AdvoFin Prozessfinanzierung AG, has used it since 2001 (advofin.at). Fine for personal use; check IP India and WIPO before publishing anything.

## Phase details

*Standing exception to the build order, 30 Dec 2026: anything that can be built on the work PC may be built before the earlier phases are closed, without asking again. That leaves out what needs the nightly job, a long price history, a real broker login, a sample file or a decision of the owner. A phase is still done only when its checks pass. The exceptions noted in each section say what is built so far.*

One section per phase, in build order. Each has the same parts: modules and extension points, behaviour, data, screens, done when, open items.

## Phase 0 — Rework the base

Phase 0 restructures the existing `stockanalyzer` app to the guiding principles before anything new is added. Nothing the app does today is lost; the user-visible change is the new navigation and settings that follow you across devices.

### What exists today

A TypeScript PWA on Vercel with 204 passing tests: market-wide NSE and BSE end-of-day data (daily cron into Vercel Blob), search, charts with 8 timeframes, a scanner with 7 presets, trade plans with position sizing, a watchlist, demo, FYERS and Breeze providers, the Breeze relay and live feed, and a password sign-in. Its own `code-review.md` lists what needs fixing.

### Rework

| Area | Today | After Phase 0 |
| --- | --- | --- |
| Name and navigation | Stock Analyzer: Dashboard, Discover, Shortlist, Charts, Settings | Advofin: Markets, Portfolio (from Phase 4), Swing, More; one stock page for everything |
| State | One 775-line `store.ts` with races after awaits | Small stores per area; each re-reads state after an await; a load token drops stale results |
| Registries | Providers have a contract; the rest is wired by hand | One registry helper used by providers, sources, jobs, indicators and scanners |
| Config | Values scattered in code (liquidity floors, index list, which jobs run, scanner defaults) | One schema (Zod) in `src/config`; versions stored in the private database; More shows it as settings forms, never as raw text, with history and Restore. If the database is unreachable, jobs run on the built-in defaults and flag the run. The cron time stays in `vercel.json` |
| User data | Watchlist, scanners and settings in IndexedDB on one device | In the private database (Turso) through functions, so phone and laptop match; IndexedDB stays as the offline cache |
| Jobs | One ingest endpoint | A job registry with a `job_runs` table; the ingest becomes the first job; Data screen shows runs and Run now |
| Delivery | No CI | GitHub Actions: `tsc`, `vitest`, build, `oxlint` (no empty catch) on every push |
| Security | CSP in report-only; import half-validated | CSP enforced; full Zod validation of imports; dependency audit clean |

### Data

| Table | Columns |
| --- | --- |
| config\_versions | id, created\_at, yaml, note |
| job\_runs | id, job, params, trigger (schedule, manual), status, progress, started\_at, finished\_at, error |
| watchlist | instrument\_id, added\_at, note, status, source |
| scanners | id, name, version, definition (JSON) |

### Done when

- [ ] CI is green on every push, and the existing 204 tests still pass.
- [ ] Switching data source quickly or polling during a load never shows the old source’s data.
- [ ] Saving config creates a version; an invalid value is refused; Restore works.
- [ ] A watchlist change on the phone shows on the laptop.
- [ ] A dummy provider and a dummy indicator, each added as one module, appear in the app with no other code changed.

### Open items

- None. Decided: Turso, and password only until Phase 4 (see `decisions.md`).

## Phase 1 — Market data

Phase 1 fills the gaps in the existing end-of-day pipeline: a real trading calendar, delivery %, tradability flags, honest liquidity, and history that keeps stocks that drop out.

### Already built

The daily ingest (Vercel cron at 20:00 IST) fetches NSE `sec_bhavdata_full` and the BSE bhavcopy, filters BSE to real shares, keeps liquid stocks, keeps raw prices with split and bonus factors beside them, and publishes per-exchange snapshots plus daily deltas, a search list and an index file to Blob. Rebuilds are staged and swapped in only when complete. Search covers both exchanges; a company on both counts once.

### Gaps to fill

| Gap | Change |
| --- | --- |
| No holiday calendar; “2 trading days old” guesses | Holidays bundled in the code, which every job and staleness check asks; a `calendar` job that warns when NSE's list differs. No table: NSE changes the list a few times a year, and a misread file must not close a trading day |
| Delivery % dropped at ingest | Stored per day for NSE (BSE's daily file has none); shown on the stock page; available to scanners |
| Liquidity averaged only over days traded | Averaged over all sessions, with the floors in config |
| No tradability flags | Per stock per day: series (T2T, SME; on BSE from its group code), ASM/GSM surveillance, circuit-locked close; scanners and trade plans can exclude them. A stock listed only on BSE has surveillance status unknown, never clear, and scans leave it out unless a config setting includes it |
| Surveillance file comes out close to the job (19:40 and 19:55 IST on two days checked; the job starts at 20:00) | If the day's file is not there yet, try again later in the evening. Until it arrives, show the last known status with its date |
| Sector known for about a third of stocks | Add the Nifty Microcap 250 and IPO lists (751 to 869 companies). A sector filter says how many stocks it left out because their sector is unknown |
| SME stocks kept on BSE but dropped on NSE | Kept on both, above the same liquidity floors, and marked SME wherever they appear. Scans leave them out unless a config setting or the scanner includes them. They trade in fixed lots, so a trade plan rounds to whole lots |
| Dropped stocks disappear from history | Kept with an inactive flag, so later backtests see them, in a file the app does not download |
| NSE indices only from Upstox (undocumented) | NSE index closing file first; Upstox stays the fallback and the only source for BSE indices |
| Silent failures | Telegram alert on any failed or one-sided day (alerts registry, first entry). Moved to Phase 10 on 29 Dec 2026 |
| One fixed cron | Ingest, calendar and later jobs are registered; config decides which run each day; Run now takes a job and a first day, and goes on to the latest (days have to be applied in order) |

### Screens

- **Markets:** index strip, market state and data date, watchlist, top movers and breadth (as today).
- **Stock page:** today’s snapshot plus delivery % and any tradability flag, with what it means.
- **Data (More):** each source’s last success, runs with progress, Run now, the calendar.

### Done when

- [ ] The nightly job runs unattended for 10 trading days; holidays produce no run and no warning.
- [ ] Delivery % and flags match the exchange files for 20 sample stocks.
- [ ] A stock that falls below the liquidity floor stays in history as inactive.
- [ ] When one exchange's source is broken, the run says so and the other exchange still publishes.

### Open items

- Does the NSE surveillance file download from Vercel? The daily prices already come from the same server.
- Where to get lot sizes for NSE SME stocks. BSE's daily file has a lot size column.

## Phase 2 — History and charts

*Exception to the build order, 29 Dec 2026: the Indicators and Layouts rows, and what the chart itself shows and how it is touched (first two points under Screens, except split markers), may be built before Phase 1 is closed. So may the calculation behind Adjustment, as long as nothing uses it yet. Depth, Backfill, and connecting Adjustment to the nightly job, the chart or the Data screen may not.*

Phase 2 extends history from about one year to 10+ years, makes split adjustment exact and reversible, and turns indicators into a registry.

### Already built

The readers for the older daily files of both exchanges, on 31 Dec 2026, tested on real files of 2005 and 2015. The job that walks them, the matching of rows without an ISIN, and the archive, on 31 Dec 2026. Tested with made-up exchanges and the real sample files; the first real run is still to be done. The chart loads the archive when it is scrolled back, with stretches up to Max, on the same day; tested in a browser with made-up prices. The long backtest reads it on the server (Phase 10).

Adjustment, on 31 Dec 2026: raw prices with factors, checked against NSE's list, with marks and an as-traded view on the chart. Mismatches are shown as warnings of the job on the Data screen.

Charts (Lightweight Charts) with 1m to 1M timeframes, weekly and monthly rolled up from daily, live updates to the last candle, moving averages, and index charts. Indicators: SMA, EMA, RSI, MACD, ATR, VWAP, relative volume. History is about 260 sessions.

### Changes

| Area | Change |
| --- | --- |
| Depth | Past years go into a per-exchange archive split into shards by instrument (count in config, default 64). Opening a chart loads the current snapshot; scrolling back loads that stock’s shard once and caches it. Shards are rebuilt yearly and after a backfill, so uploads stay far under 2,000 a month |
| Backfill | A chunked, resumable job walks the archived daily files back to 2005 (or the earliest available), one day per step at about 1.4 s a day. It runs in several 300-second passes, or from your laptop with `npm run backfill` |
| Adjustment | Store raw prices plus a list of factors per stock, instead of rewriting history. This removes the rounding drift the code review found and allows a Raw/Adjusted toggle. Each factor is checked against the exchange’s corporate-action file; a mismatch is flagged on the Data screen |
| Indicators | One registry: each indicator declares name, parameters with limits, pane, outputs and warm-up; the add menu and parameter form are built from that. Add Bollinger, Supertrend and delivery % |
| Layouts | Chart setups saved by name, for one stock or all, in the private database |

### Screens

- The chart stays the main element of the stock page; ranges up to Max; split and bonus markers on ex-dates.
- Touch first: pinch, drag, press and hold for the crosshair; the legend always shows values.
- Add indicator as a bottom sheet with a parameter form; each indicator as a chip under the chart.

### Done when

- [ ] 10+ years of history exist for every instrument that has it, including inactive ones.
- [x] A real split day (fixture) shows no jump when adjusted and the jump when raw.
- [ ] A new indicator added as one module appears in the add menu with its form.
- [ ] A 5-year chart with 3 indicators opens in under 2 seconds on 4G.

### Open items

- Exact boundary dates of the archived files, and the earliest NSE index closes. Probed from a dev PC (not Vercel) on 30 Oct 2026:

| Exchange | Current format | Older format (needs its own parser) |
| --- | --- | --- |
| NSE | `sec_bhavdata_full_DDMMYYYY.csv`, from between Sep and Dec 2019 | `cmDDMONYYYYbhav.csv.zip` under `content/historical/EQUITIES/`, found from 2001 to Mar 2024, gone by Mar 2025. Has previous close, no delivery %. ISIN is in the file of 15 Jan 2015 but not in that of 13 Jan 2005, so older rows must be matched by symbol |
| BSE | UDiFF bhavcopy, from about Dec 2023 | `EQDDMMYY_CSV.ZIP`, found from 2015 (the address for 13 Jan 2005 gives a web page) to Mar 2024, gone by Mar 2025. Has previous close, no ISIN (scrip code only) |

- So delivery % exists only from late 2019. On NSE holidays the new-format URL can return the previous session's file, so parsers must check the date inside the file. One BSE request failed and worked on retry, so the fetcher needs retries.

## Phase 3 — Live prices

*Exception to the build order, 29 Dec 2026: the Market state and Stale rows, and stopping in the background, may be built before Phases 1 and 2 are closed. The rest may not.*

Phase 3 proves the live path with a real Breeze login and makes every price say whether it is live, stale or a close.

### Already built

The Breeze relay (session call and daily history through a function; ICICI’s POST callback handled), the Breeze live feed straight from the browser (socket.io, NSE stocks, `4.1!<token>` channels), FYERS as a no-server alternative (quotes polled each minute), the symbol map from ICICI’s security master, data badges (LIVE, EOD, CACHED, STALE, NO DATA), and live updates to the last candle. Watchlist stocks are what go live.

### Changes

| Area | Change |
| --- | --- |
| Verification | Run the built-in Run test with a real token: ticks arrive, index codes and index tick layout are right, session lifetime is recorded. Results go in `docs/decisions.md` |
| Market state | Pre-open, open, closing (from 15:15, the closing auction included), closed and holiday from the trading calendar (Phase 1), shown in the status chip; outside market hours no live connection is held |
| Stale | No tick for 30 seconds (config) on an open market, or a dropped socket, turns the badge to STALE with the last tick time; reconnects back off automatically |
| Scope | What goes live: the open stock, the index strip, and visible watchlist and holdings rows; nothing when the app is in the background |
| Fallback | If streaming fails, poll quotes through the relay every 30 seconds (config) within Breeze’s 100 calls a minute |
| BSE | No live source (Breeze has no BSE): BSE prices stay end-of-day and say so |

### Done when

- [ ] With a real token, live prices on the stock page and index strip match the broker app within about a second.
- [ ] Cutting the network shows STALE within 30 seconds and recovers without a reload.
- [ ] Leaving a stock or backgrounding the app stops its updates.
- [ ] Switching between stream, poll and FYERS is a config change.

### Open items

- How long a Breeze session lasts and what an expired one returns.

## Phase 4 — Holdings

*Exception to the build order, 29 Dec 2026: hand-entered holdings, the Portfolio tab and the 6-digit code may be built before the earlier phases are closed. Built so far: those three, and importing ICICI holdings through Breeze (works with a real login since 1 Jan 2027; adding by hand and pasting a list are not yet checked by the owner). Since 30 Dec the pool tags may be built too, and are: long-term or swing. A list can be pasted too, which is a first form of the Groww import. Reading the files of Groww and ICICI as they are, and prices for stocks outside the market files, are still to do.*

Phase 4 brings every holding into one portfolio: ICICI Direct through Breeze, Groww by hand or from an export. Hand-entered holdings count exactly like synced ones.

### Modules and extension points

- **holdings:** one common format (instrument, quantity, average cost, lots, account, pool).
- **importers** registry: `icici_breeze` (sync), `icici_csv`, `groww_csv`, `manual`. A new broker or file format is one importer.

### Behaviour

- **ICICI sync:** on demand after the daily Breeze login; a function pulls holdings, the app shows what would change, and after you confirm it replaces that account’s entries. Entries made by hand stay while the number of shares agrees. CSV export is the fallback.
- **Groww:** add a buy or sell (quantity, price, date), which updates average cost and creates a lot; or set a whole position list with a paste grid. Importing a Groww export replaces the account’s rows after you confirm.
- Every row is matched to an instrument by ISIN; unmatched rows are listed for fixing.
- Each holding gets a pool tag (long\_term by default). ETF kind (gold, silver, other) comes from the instrument.
- Lots (date, quantity, price) drive holding period and tax. Missing buy dates can be entered by hand or from a tradebook upload.
- Each hand-kept account shows when it was last updated; Portfolio asks about accounts not updated for `portfolio.staleDays` (7), and you can answer that nothing changed. The reviews will flag them too.
- Holdings live only in the private database, never in market files.
- A holding missing from the market files, which keep only liquid stocks, gets its price separately; that price is stored with the private data, because adding the stock to a public file could reveal what is owned.
- Sign-in gains a 6-digit code before the first holding is stored.

### Data

| Table | Columns |
| --- | --- |
| entries | id, account, instrument\_id, isin, name, side (buy, sell, held), date (null when not known), quantity, amount\_paise, charges\_paise, added\_at, source |
| pools | id (account and instrument), pool (long, swing), definition |
| checks | id (account), checked\_at, definition |

Quantities, average costs, lots and each account’s last change are worked out from the entries on the device, never stored. A sync or an import puts `held` entries in place of those that no longer add up.

### Screens

- **Portfolio tab** appears, starting as a holdings list grouped by account, with a last-updated line on hand-kept accounts.
- **Add a buy or sell:** a bottom sheet from the stock page or Portfolio.
- **Import:** pick file → preview matched and unmatched rows → confirm.

### Done when

- [ ] An ICICI sync and a sample Groww export both load with quantities and costs matching the broker apps.
- [ ] A hand-entered Groww holding appears everywhere an imported one does.
- [ ] Unmatched ISINs are listed and fixable.
- [ ] No holding data appears in any public file or log.

### Open items

- Do Groww and ICICI exports include buy dates? If not, which report gives lots.

## Phase 5 — Portfolio, watchlist and tax

*Exception to the build order, 29 Dec 2026: the portfolio view and the tax report may be built before the earlier phases are closed. Built so far: value and the day's change, weights by sector and account with filters, the average cost on the chart, holding periods, and the tax report with its file. Since 30 Dec the pools and live prices for holdings that are not in the watchlist may be built too. Both are, the live prices not yet tried with a real broker login. BSE holdings stay at the last close, as no source has live BSE prices here. So may the watchlist changes, which are built: indices can be found and followed, and a swipe removes a row.*

Phase 5 turns holdings into a portfolio view, adds a watchlist, and produces the yearly realised-gains report.

### Modules and extension points

- **portfolio:** values, weights and lots, computed on the device from holdings plus market files (small data, so it is instant).
- **tax:** rules per market and financial year in config (rates, 12-month threshold, exemption), so a rule change is a config edit.
- **watchlist:** a list in the private database.

### Behaviour

- Portfolio value and day change: live in market hours (Phase 3), last close otherwise, always with its badge.
- Weights by stock, sector, pool and broker; lots with holding period and days to 12 months.
- Watchlist: add any stock or index from search or the stock page; swipe to remove; live prices for visible rows.
- Tax report per financial year: realised short- and long-term gains from sells and lots, estimated tax, CSV export.
- What if I sell: on a holding, the gain, charges and estimated tax of a sale, and what waiting until it is long-term would save. Built 30 Dec 2026.

### Screens

- **Portfolio:** value and day change on top; a list sorted by value with filters for broker, pool and sector; sector weight bars.
- **Stock page:** a Your position card when you hold it (quantity, average cost line on the chart, lots, gain).
- **Markets:** the watchlist replaces Recently opened.
- **More → Tax report:** pick a year; totals and the list of sells.

### Done when

- [ ] Portfolio totals match the broker apps, allowing for price timing.
- [ ] A test year with known trades matches a hand calculation of the tax report.
- [ ] Watchlist changes persist across devices.

## Phase 6 — Gold and silver review

*Exception to the build order, 30 Dec 2026: the weekly amounts may be built before the earlier phases are closed. Built, worked out on the device from your holdings, targets and bands. Still to do: the Saturday job with its stored results, the premium to iNAV, the drivers panel and the tilts, which need outside data or a long history.*

Phase 6 suggests each week’s gold and silver ETF buy from your targets and bands, and flags when an ETF trades at a premium.

### Modules and extension points

- **metals review:** a job, Saturday morning and on demand. Tilts are entries in the rules registry; each can be switched on in config.
- **sources:** `amfi_nav`, `nse_etf_inav`, `fbil_usdinr`, `fred`, `cftc_cot`.

### Rules (defaults; all in config)

| Setting | Default |
| --- | --- |
| Targets (share of total portfolio) | Gold 10%, silver 5% |
| Bands | Gold ±3 points, silver ±2 points |
| Base weekly buy | Your current weekly amount per metal |
| Below band | Weekly buy × 1.5 |
| Inside band | Weekly buy × 1.0 |
| Above band | Pause; above by 2× the band width → suggest trimming to target |
| Premium to iNAV | Over 1% gold, 2% silver → suggest delaying this week’s buy |
| Gold/silver ratio tilt (off) | Ratio above its 5-year 80th percentile → move 25% of the gold buy to silver; below 20th → the reverse |
| Trend tilt (off) | Price below 200-day MA → buy × 0.75 |

Tilts stay off until a backtest shows they help. The drivers are information only and never change amounts.

### Behaviour

- Output per metal: suggested amount in rupees, the reasons as short lines, the values behind them, and the config version used.
- Drivers panel: domestic price split into international price, USD-INR and the rest; US real yield; dollar index; COT positioning; gold/silver ratio. A missing driver is shown as missing and never blocks the suggestion.

### Screens

Portfolio → Metals: weight vs target band for each metal, this week’s amounts with reasons, premium/discount, and the drivers panel with small charts.

### Done when

- [ ] The weekly suggestion is reproducible from stored inputs and config version.
- [ ] The panel explains a month’s move in rupee terms.
- [ ] Turning a tilt on changes amounts with no code change.

### Open items

- Your current weekly amounts (a setting that starts empty). The default targets and bands are accepted.
- A free daily source for international gold and silver prices, and whether iNAV is available at end of day.

## Phase 7 — Fundamentals

Phase 7 collects the fundamentals the holdings review needs, for held and watchlist stocks only (about 20–50).

### Modules and extension points

- **fundamentals sources** registry: `screener_xlsx` (upload, the guaranteed path) first; `exchange_xbrl` later; a paid API only if the budget changes.
- **sector data:** sector index history, P/E and P/B from the index files already fetched.

### Behaviour

- Upload a Screener.in Excel export from the stock page or More; a job parses it and stores each figure with its source and date.
- Inputs kept: quarterly and annual revenue and profit, ROE, ROCE, debt/equity, promoter holding, pledged %, P/E or P/B history.
- A missing figure is shown as missing; any check that needs it is skipped with a note, never passed.

### Data

`fundamentals` (instrument\_id, period\_end, metric, value, source, fetched\_at) in the private database; sector index P/E history in the market files.

### Screens

- Stock page: a fundamentals summary (growth, returns, debt, shareholding) with each figure’s date.
- More → Fundamentals: which held and watchlist stocks are missing data, with an upload button.

### Done when

- [ ] Every held stock has the inputs the Phase 8 checks need, or a clearly shown gap.
- [ ] A new fundamentals source added as one module is used with no other change.

### Open items

- Is a manual upload enough for 20–50 stocks, or is XBRL parsing needed sooner?

## Phase 8 — Holdings review

*Exception to the build order, 30 Dec 2026: the warnings for a stock above 12% or a sector above 30% may be built before the earlier phases are closed. Built, on the long-term holdings. The Trend check's Fail is built too, as a warning on Portfolio and the stock page. Overlap groups are still to do, and so is the rest of this phase.*

Phase 8 reviews every long-term holding each week and suggests one action with its reasons: Buy more, Average down, Hold, Trim or Exit.

### Modules and extension points

- **rules** registry: each check returns pass, warn or fail plus its value. Thresholds live in config; a new check is one module.
- **review:** a job (Saturday morning and on demand) that runs the checks and applies the action order below.

### Stock checks (defaults)

| Check | Fail when | Warn when |
| --- | --- | --- |
| Business health | 2+ of: profit falling 2 straight years, ROE < 10%, debt/equity > 1.5 (non-financials), pledge > 20% or rising, promoter stake down > 5 points in a year | 1 of those |
| Valuation | P/E (P/B for banks) above the 90th percentile of its own 5-year range | Above the 75th, or > 1.5× sector median |
| Trend | Below 200-day MA for 60+ trading days and > 30% off the 52-week high | Below 200-day MA |
| Peer rank | Bottom quarter of its sector on 2+ of ROE, growth, P/E | Bottom quarter on 1 |

### Portfolio checks (defaults)

Single stock ≤ 12% of long-term equity; sector ≤ 30% (overlap groups you define count as one sector); weak sector = index 6-month return lags Nifty 50 by > 10 points; stretched sector = index P/E above the 80th percentile of 10 years.

### Action order (first match wins)

1. **Exit** — business health fails.
2. **Trim** — over a cap, or valuation fails, or peer rank fails while a stronger peer passes everything (the swap is named).
3. **Average down** — 15%+ below average cost, health passes, valuation not failing, sector not stretched, under both caps after the add.
4. **Buy more** — all checks pass or warn at most once, sector neither weak nor stretched, under both caps after the add.
5. **Hold** — everything else.

Adds are suggested in steps of at most a third of the gap to the cap. A Trim or Exit within 30 days of the 12-month mark shows the tax saved by waiting.

### Screens

- Portfolio: this week’s actions grouped by type, each with a one-line reason.
- Stock page → Your position: the action, every check’s value and history, lots and tax effect.

### Done when

- [ ] Every check has unit tests for pass, warn and fail.
- [ ] Every suggestion lists its reasons, inputs and config version.
- [ ] A weekly run on your real portfolio finishes in under 5 minutes.

### Open items

- Sectors, put off by the owner on 30 Dec 2026. Only about a third of the stocks have one. Proposed: first let the owner choose one of the 22 official NSE and BSE sectors for a stock that has none, kept private; then a slow nightly lookup of the missing ones on BSE's site, which gives all four official levels but is undocumented (its terms and whether it answers Vercel are to be checked first; stop if it refuses). NSE's site blocks such requests. With the finer levels, overlap groups such as private banks are probably not needed.

## Phase 9 — Swing planning

*Exception to the build order, 29 Dec 2026: the charges, reward after costs, the market regime, the trade journal and the limits on open trades, total open risk and monthly loss, and the trade plan's buying range and order note may be built before the earlier phases are closed. Built: the charges, refusing a plan whose second target earns less than 2 times the loss after charges, and the regime. The regime's hand check on 3 past dates with real index data is still to do. The journal of trades you take and those three limits are built too, and so are the buying range, skip rule, order note and the loss if a price jumps past the stop; the drawdown pause with its written review followed on 30 Dec. The satellite size, as a cap on what is in swing trades, was built on 30 Dec too, and so was the check whether open trades are the same bet, with the number of separate bets. Signal tracking may not be built yet.*

Phase 9 puts the existing scanner and trade planner inside the risk framework from `v2-proposal.md`, and starts a journal that records whether its calls work. Capital preservation comes first; “no trade” is a valid answer.

### Already built

The scanner (typed rule tree, 7 presets, your own scanners, a plain-language checklist for every match, ranking), trade plans (entry, ATR stop, 2R and 3R targets) and position sizing (fixed fraction with a cap). Costs were a flat 0.3%; since 29 Dec 2026 they are real charges, and reward-to-risk is after them.

### Changes

| Area | Change |
| --- | --- |
| Risk rules | In config and enforced, not suggested: satellite size, risk per trade (0.5% of satellite), open positions (3–5), total open risk (2%), position cap (20–25%), monthly loss stop (3%: no new entries that month), drawdown pause (10%: stop until a written review), minimum trade size (costs under 0.5% of the position). A plan that breaks a rule is refused with the reason |
| Market regime | Risk-on, Caution or Risk-off from Nifty 500 vs its 200-day and 50-day averages, held for a set number of sessions before switching. Caution halves risk per trade; Risk-off allows no new entries. Shown on Markets and Swing with its evidence |
| Swing universe | Top stocks by 6-month average turnover, main-board EQ only, excluding T2T, ASM/GSM, circuit-locked stocks and results within a few sessions (Phase 1 flags) |
| Trade plan | A limit range for the next session and a skip rule if it opens above; real charges from the charges config instead of a flat 0.3%; net reward-to-risk after costs must be at least 2, measured on the second target; the loss if it gaps through the stop is shown beside the planned loss; an order ticket to copy into your broker |
| Signal tracking | Every scanner match is stored; the nightly job marks it triggered, stopped, target hit or expired from end-of-day bars. No trading needed |
| Journal | Trades you take by hand (paper or real): entry, stop, exit, fees, R multiple, strategy version, notes. Win rate, average R and expectancy with confidence ranges, always against just holding the index |
| Portfolio risk | Open risk, sector concentration and effective number of independent bets across swing positions |

### Data

`signals` (scanner, version, instrument, date, plan, state, state\_date) and `trades`, the journal (account paper or real, instrument, entry, stop, exit, fees\_paise, r\_multiple, strategy\_version, notes) in the private database.

### Screens

Swing tab: regime card, risk budget used, scanner results, the trade plan as a bottom sheet, signal history, journal and its stats.

### Done when

- [ ] Every risk rule has tests that show a plan refused for the right reason.
- [ ] The regime matches a hand check on 3 past dates.
- [ ] Net reward-to-risk matches a hand calculation with real charges.
- [ ] A month of scanner matches is tracked to their outcomes without any input.

### Open items

- Your satellite size and risk values (the proposal’s are the starting point).

## Phase 10 — Backtest and paper

*Exception to the build order, 30 Dec 2026: the backtester may be built before the earlier phases are closed. Built: replaying the two swing strategies on the prices on the device, with the trade rules, charges, slippage, held-out part and flags. On 31 Dec 2026: the test of all years as a job on the server, over the older prices of Phase 2, inactive NSE stocks included, with stored results and turnover. Tested with made-up prices only; it needs the first real run of Older prices. Still to do: checking a sample month by hand, runs on a laptop (`npm run backtest`), momentum rotation, Kelly and paper mode.*

Phase 10 tests strategies honestly on history, with real costs and stocks that later dropped out, then runs the survivors on paper. A strategy earns real money only by passing both, and that happens Later.

### Modules and extension points

- **backtester:** daily and event-driven. A signal at day D’s close fills at D+1’s open with slippage, real charges and circuit limits. Universes are point-in-time and include inactive stocks.
- **strategies** registry: `signals(date, bars, universe, positions)`, no I/O. The scanner presets with their trade-plan exits become strategies; momentum rotation is added.
- **paper** adapter: fills against end-of-day prices with the same costs; positions are tagged bot and never touch long\_term.
- **charges:** a dated, versioned config per broker.

### First new strategy: momentum rotation

Nifty 200 ranked by 12-month return skipping the last month; hold the top 10–20; rebalance monthly; new buys only in Risk-on (Phase 9 regime). All parameters in config.

### Charges (Upstox delivery, config v1)

| Charge | Rate | Side |
| --- | --- | --- |
| Brokerage | ₹20 per executed order | Both |
| STT | 0.1% of value | Both |
| NSE transaction | 0.00307% of value | Both |
| DP charge | ₹20 per scrip per day | Sell |
| Stamp duty | 0.015% of value | Buy |
| SEBI fee | ₹10 per crore | Both |
| GST | 18% on brokerage, transaction and DP | — |

Check values (tests must match within ₹2): ₹50,000 round trip ≈ ₹182; ₹10,000 ≈ ₹93; ₹1,00,000 ≈ ₹293. Default slippage: next open ±0.1% against you.

### Behaviour

- Backtests run as a chunked job or from your laptop (`npm run backtest`); results, equity curve and config version are stored.
- The last part of history (config, default 30%) is held out; a strategy is judged on it.
- Results are flagged when trades are few (under 50), a handful of winners carry them, small parameter changes erase them, or fills beat the pessimistic defaults. A flagged strategy can’t be promoted without a written note.
- Each strategy shows its Kelly fraction from the lower end of its confidence range as information; sizes above a quarter of it are blocked.
- Paper mode: after the nightly ingest, the job fills that day’s signals at the next open in the paper ledger and sends a Telegram summary.

### Screens

Swing tab → Strategies: cards per strategy (mode, equity curve, drawdown, flags), backtest reports (CAGR, max drawdown and its length, Sharpe, win rate, turnover, cost drag, vs the index), Run backtest, paper positions.

### Done when

- [ ] A 10-year backtest completes and matches a hand-checked sample month.
- [ ] Charge tests reproduce the check values.
- [ ] Paper mode completes a full monthly cycle for momentum rotation.
- [ ] A broken data source sends one Telegram alert (moved here from Phase 1).

### Open items

- The graduation rule from paper to live (starting suggestion: 8+ weeks, 30+ trades, drawdown under 10%).

## Later

Not scheduled. Each starts only after its gate passes; Phases 0–9 are designed so none of these needs a rewrite.

| Item | Adds | Gate |
| --- | --- | --- |
| Live swing orders | A small VM with a fixed IP (SEBI rule), a live broker adapter with LIMIT orders, daily broker login, order states, kill switch, reconciliation, throttle | Paper meets the graduation rule; swing capital and drawdown limits decided |
| SIP assessment | Mutual-fund SIPs: invested, value, XIRR, vs a one-time buy, vs benchmark, missed instalments; Continue / Raise / Lower / Pause / Switch to direct / Replace | Phase 4 lots and Phase 8 reviews working; fund data source chosen |
| More strategies | Donchian breakout with ATR sizing, RSI(2) pullback, quality and low-volatility screens, then post-earnings drift and index inclusion | Each passes backtest and paper on its own |
| Metals execution | The app places the weekly gold and silver buys | You opt in; live order plumbing proven |
| Broker holdings sync | Groww or Upstox holdings by API | Phase 4 stable; budget allows |
| Market-brief link | Show the daily brief inside the app | Link method decided |
| Intraday charts | 1- and 5-minute charts and stored intraday history | Phase 3 stable; storage decided |
| Options, other styles | Separate designs | Swing live is stable |
