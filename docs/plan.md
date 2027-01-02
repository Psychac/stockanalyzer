# Advofin: the plan

What is being built, in what order, and when each part counts as done. This is the master copy: when the plan changes, edit this file. How the app works today is in [spec/](spec/README.md).

Advofin is a personal, mobile-first investing app for Indian markets. It shows market data and charts, scans for setups and plans trades, keeps your holdings, reviews them every week, and tests swing strategies on past prices and on paper. **It only suggests.** Live orders come later, if at all.

## Contents

- [Guiding principles](#guiding-principles)
- [Where things stand](#where-things-stand)
- [Architecture](#architecture)
- [Decisions that shape everything](#decisions-that-shape-everything)
- [Data sources](#data-sources)
- [Config and registries](#config-and-registries)
- [Build conventions](#build-conventions)
- [Open questions](#open-questions)
- [Known problems](#known-problems)
- Phases: [0](#phase-0-rework-the-base) · [1](#phase-1-market-data) · [2](#phase-2-history-and-charts) · [3](#phase-3-live-prices) · [4](#phase-4-holdings) · [5](#phase-5-portfolio-watchlist-and-tax) · [6](#phase-6-gold-and-silver-review) · [7](#phase-7-fundamentals) · [8](#phase-8-holdings-review) · [9](#phase-9-swing-planning) · [10](#phase-10-backtest-and-paper) · [Later](#later)
- [Redesign: Yardstick](#redesign-yardstick), before Phases 7, 8 and the rest of 10

## Guiding principles

These decide every choice. When two conflict, the higher one wins, except that a speed target is never given up.

1. **Simple.** The simplest thing that works. No always-on server until live orders need one. Nothing is built before a phase needs it.
2. **Configurable.** Every tunable value (times, thresholds, caps, sources, symbol lists, markets) lives in versioned config, never in code.
3. **Extensible.** Brokers, data sources, jobs, indicators, rules and alert channels are registries. Adding one is one new module plus its config section, with nothing else changed.
4. **Modular.** Each module has a small interface and owns its data. Logic (indicators, rules, strategies) does no I/O, so jobs, backtests and the app run the same code.
5. **Fast.** Jobs do the work ahead of time; the app only reads prepared files. On 4G: a screen with stored data under 1 second, search results while typing, a chart under 2 seconds.
6. **Intuitive.** Useful on first open. Every number shows its date or live state; every suggestion shows its reasons on the same screen; the same patterns everywhere.
7. **Smooth.** Screens paint from cache and refresh in the background. Skeletons, never blank screens or layout jumps; 60 fps; reduced motion is respected.

## Where things stand

| Phase | After it you can | State |
| --- | --- | --- |
| 0. Rework the base | Use the app on its new structure, shared between devices | Done |
| 1. Market data | Search every liquid stock, ETF and index, with delivery % and warnings | Built; being checked on the live app |
| 2. History and charts | See many years of adjusted history, with indicators and layouts | Built; the first real run of Older prices is to do |
| 3. Live prices | See live prices in market hours, and know when they are stale | Mostly built |
| 4. Holdings | Import ICICI holdings, and enter or paste the others | Mostly built |
| 5. Portfolio, watchlist, tax | See value, weights and lots; get the yearly gains report | Built; being checked |
| 6. Gold and silver review | Get each week's buy amount, premium check and drivers | Weekly amounts built |
| Redesign: Yardstick | See whether your money does better than the index, and decide with a clear head | Designed, provisionally approved; next to build |
| 7. Fundamentals | Have results, shareholding and sector data for your stocks | Not started |
| 8. Holdings review | Get a weekly action for each holding, with reasons | Two warnings built |
| 9. Swing planning | Plan trades inside fixed risk limits, and keep a journal | Mostly built |
| 10. Backtest and paper | Test strategies on history, then on paper | Backtest built |
| Later | Live orders and more | Not scheduled |

### How phases work

- **Next to build: the [redesign](#redesign-yardstick)**, ahead of Phases 7, 8 and the rest of 10.
- Phases are closed in order, and a phase is done only when every check under "Done when" passes.
- **Standing exception** (30 Dec 2026): anything that can be built on the work PC may be built early, without asking. That leaves out what needs the nightly job, a long price history, a real broker login, a sample file or a decision of the owner.
- What only the owner can check is in [manual-checks.md](manual-checks.md).

## Architecture

Scheduled jobs do the work and write results; the app only reads. Nothing runs all day.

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
| Jobs | Vercel functions in Mumbai, started by the daily cron or from the app. Long work is cut into pieces under the 300-second limit and resumes where it stopped | Nightly data, older prices, long backtest; later the weekly reviews, paper trading and alerts |
| Market data files | Vercel Blob behind its CDN. Public, as it is public data | One history snapshot per exchange plus small daily files. Never one file per stock: Blob allows 2,000 uploads a month |
| Private database | Turso (hosted SQLite), reached only through functions | Config versions, holdings, watchlist, journal, review results, paper ledger, job runs |
| Functions | Vercel serverless | Sign-in, saves, the Breeze relay, Run now |
| App | Static PWA on Vercel, React and TypeScript | Everything you see. Works offline from its local cache |

Live orders need a fixed IP (a SEBI rule), so they would bring a small VM. Nothing before that needs one.

## Decisions that shape everything

The full log is in [decisions.md](decisions.md).

| Topic | Decision |
| --- | --- |
| Users | One owner. Friends, if ever, run their own copy with their own keys |
| Orders | None until Later. You trade by hand in Groww, ICICI Direct or Upstox |
| Brokers | ICICI Breeze for live NSE prices, fallback data and ICICI holdings (it has no BSE). FYERS is an optional live source. Groww holdings by hand or import. All behind one provider registry |
| Budget | ₹0 a month: free data, Vercel Hobby, Turso's free tier. A domain is optional |
| Language | TypeScript everywhere. Indicators and rules exist once, in `src/domain` |
| Risk | Capital preservation first. Core and satellite: only a capped part of the money is traded. Delivery only. Market mood decides whether new trades are allowed. Evidence (backtest and paper) before any real size |
| Device | Phone first; the desktop is a wider layout of the same app |
| Markets | India only. Market, exchange, currency, calendar, tax and charges are data and config |
| Two pools | Every position is long-term or swing. Automated trading, paper included, never touches long-term holdings |
| AI | No LLM in any decision. The daily market brief stays a separate Claude skill |
| Advice | Nothing in the app is financial advice |

## Data sources

Each source is a module in the sources registry. Every source keeps to the site's terms and rate limits, records where a value came from and when, and never reuses stale data silently.

| Need | Source | Fallback | State |
| --- | --- | --- | --- |
| Daily prices, delivery % | NSE `sec_bhavdata_full`, BSE UDiFF bhavcopy | Breeze daily candles (NSE) | In use. BSE gives no delivery % |
| Older prices | The exchanges' former daily files | — | Built, first real run to do |
| Sector | Nifty Total Market, Microcap 250 and IPO lists, by ISIN | Shown as unknown | In use: 869 companies |
| Surveillance (ASM, GSM, ESM) | NSE `REG1_IND<ddmmyy>.csv`, matched to BSE by ISIN | Shown as unknown | Built; to be seen working from Vercel |
| Index levels | NSE's index closing file | Upstox index candles, which also give past bars and the BSE indices | Built; NSE's file to be seen working from Vercel |
| Splits and bonuses | NSE's corporate-actions list, also for the same companies on BSE | Previous close in the daily files | Built; to be seen working from Vercel. BSE refused the download of its own list |
| Trading calendar | Bundled in `src/domain/calendar.ts` for 2026 and 2027 | — | In use. A nightly job compares it with NSE's list and warns |
| Live prices | Breeze live feed (NSE only) | Breeze quotes through the relay (not built), FYERS | In use |
| Intraday charts | Upstox public candles | — | In use. Undocumented, may close |
| Holdings | Breeze for ICICI Direct; typed or pasted for the rest | ICICI export | In use. Reading export files is not built |
| ETF worth and index | NSE's ETF list (`nav`, `assets`), AMFI's NAV file | The fund's name | Samples saved on 1 Jan 2027, not built. Neither has an iNAV |
| Fundamentals | Screener.in Excel upload | Exchange XBRL, later | Not built |
| Macro (USD-INR, US real yield, dollar index, COT) | FBIL or RBI, FRED, CFTC | — | Not built |

## Config and registries

**Config** is one document checked by a schema and stored as versions in the private database. Each module owns a section. It is edited through settings forms, never as raw text. Every save is a new version, any version can be restored, and every recommendation records the version it used.

**Registries** are how the app grows:

| Registry | An entry gives | Today | Next |
| --- | --- | --- | --- |
| Providers | Candles, quotes, live feed, login, holdings | Demo, FYERS, Breeze | Upstox, others |
| Sources | `fetch(date)`, `parse(raw)` | NSE, BSE, their older files, Upstox, company lists, splits, holidays, surveillance | NAV, macro |
| Jobs | `run(params, ctx)`, in resumable pieces | Market data, calendar, older prices, long backtest | Review, metals, paper |
| Indicators | A declaration and a pure `compute` | SMA, EMA, VWAP, Bollinger, Supertrend, volume, delivery %, RSI, MACD, ATR | As needed |
| Scanners | A rule tree and ranking weights | 7 built in, plus your own | — |
| Rules | `check(inputs, config)`: pass, warn or fail, with the value | — | Stock, sector and metals checks |
| Strategies | `signals(date, bars, universe, positions)` | Breakout, pullback (not yet a registry) | Momentum rotation |
| Alerts | `send(message)` | — | Telegram |

## Build conventions

- Layers: `src/domain` (pure logic), `src/providers`, `src/market`, `src/db`, `src/ui`, and `api/` for functions, with shared code in `api/_lib` and jobs in `api/_lib/jobs`.
- State lives in small stores per area; each re-reads state after every await.
- CI on every push: `tsc`, `vitest`, build, `oxlint`. No empty catch; one with only a comment is for cosmetic cases, never a failed data load.
- Every rule and indicator has hand-checked tests; data code has real-file fixtures.
- Development uses fixtures and a local SQLite file. Real holdings never go into the repo, CI or dev.
- Money is in whole paise in ledgers and tax, never floats.
- Schedules are in IST and stored times in UTC. Jobs ask the trading calendar, never the weekday.
- When a source fails or an undocumented one closes, stop and report back with options. Never scrape around a block.

## Open questions

| Question | Needed for |
| --- | --- |
| Do index levels arrive live from Breeze, how long does a session last, and what does an expired one return? | Phase 3 |
| Where can Sensex and BSE index closes come from if Upstox closes its endpoint? | Phase 1 |
| Where are the lot sizes of NSE's SME stocks published? | Phase 1 |
| Do the Groww and ICICI Direct exports include buy dates? If not, which report does? | Phase 4 |
| What is a free daily source for international gold and silver prices, and for the iNAV at the end of the day? | Phase 6 |
| Is a manual upload enough for 20 to 50 stocks, or is XBRL needed sooner? | Phase 7 |
| Which holdings should count as one sector, for example all private banks? | Phase 8 |
| How much to risk per trade: 1% of the swing capital as now, or the 0.5% this plan proposes? | Phase 9 |
| When does a strategy move from paper to real money? Suggested: 8 weeks or more, 30 trades or more, a fall under 10% | Phase 10 |
| Is the name safe to publish? An Austrian litigation funder, AdvoFin Prozessfinanzierung AG, has used it since 2001. Fine for personal use; check IP India and WIPO first | Publishing anything |

## Known problems

Found while checking the live app on 1 Jan 2027. None is fixed yet.

| Problem | Effect | Idea |
| --- | --- | --- |
| Both swing strategies lose money on all years: together -9.8% a year beside +12.0% for the Nifty 500, with a worst fall of 90%. Breakout alone -3.2%, pullback alone -1.9% | Not to be used with real money | Change or replace the rules before Phase 10 goes on |
| Breeze's daily highs and lows differ from NSE's (Reliance, 28 Dec 2026: 1,266.20 instead of 1,237.70) | Supertrend, and maybe stops, are off for followed stocks | NSE's prices for past days, Breeze only for today |
| A stock's first **5 yr** chart with 3 indicators takes 2.1 to 2.3 seconds on an emulated 4G phone (9 Mbit/s, processor slowed 4 times); 1.7 with the two averages only | Just over the target of 2 seconds | Smaller files, or fetch the older years when the stock is opened |
| With too little capital for one share, a plan still offers "I took this trade" | A trade of no shares could be noted | Hide the button, at the latest in step 6 of the redesign |
| Large one-time dividends and demergers missing from NSE's list count as falls (AURUM 2020, INDIABULLS 2006, Reliance on 18 Jan 2006) | False jumps on old charts, and losses in the test that holders did not have | A short list of our own for such events |
| A company first listed after 2019 is not joined with its old symbol (ETERNAL, formerly ZOMATO) | Its chart begins at the new name | Find out why first: companies are already told apart by ISIN |
| More than 1,558 splits and similar events on BSE do not agree with NSE's list | Some old BSE charts may be wrong | BSE's own file, see [manual checks](manual-checks.md#g-exchange-sites-and-tax) |
| Files of single days are unusable (NSE 2022-08-08; BSE 2011-06-02, 2011-10-13, 2014-03-26), and NSE seems to lack a day before 2021-11-08 and 2022-08-10 | Those days are missing, and BSE's old prices say "Worked in part" under Sources | Leave |
| The price files take 580 MB of 1 GB, and a full build of the older prices about 200 of 2,000 monthly operations | Little room for repeated rebuilds | Rebuild only when a rule changes |

---

## Phase 0: Rework the base

**Done**, closed on 29 Dec 2026. Small stores instead of one, registries, versioned config, the private database, a job history, CI and an enforced security policy. The screen checks on a real phone are still open in [manual-checks.md](manual-checks.md); they block nothing.

## Phase 1: Market data

A complete and honest end-of-day pipeline.

**Built.** Nightly prices for both exchanges, each able to go on without the other. Delivery %. SME, trade-for-trade, price-limit and surveillance marks. Turnover averaged over all sessions. Stocks that drop out kept as inactive. NSE's own index levels. A trading calendar checked every night. Run now and Fetch again. See [spec, Market data](spec/03-market-data.md).

**To do**

- Lot sizes for NSE's SME stocks, once a source is found. Trade plans already round to whole lots on BSE.

**Done when**

- [ ] The nightly job runs unattended for 10 trading days, and holidays produce no warning.
- [ ] Delivery % and marks match the exchange files for 20 sample stocks.
- [ ] A stock that falls below the turnover floor stays in history as inactive.
- [ ] When one exchange's source is broken, the run says so and the other still publishes.

## Phase 2: History and charts

More than 10 years of history, exact and reversible split adjustment, and indicators as a registry.

**Built.** Raw prices with split and bonus factors beside them. The Older prices job, back to 2005, with an archive of 64 files per exchange. Charts that load older years when pulled back, with ranges up to Max. The indicator registry with its add menu and forms. Named layouts. Touch.

**To do**

- Join a company listed after 2019 with its old symbol (see [Known problems](#known-problems)).

The first real run was on 1 Jan 2027: NSE has 5,077 stocks from January 2005, BSE 8,347 from March 2006.

**Done when**

- [ ] 10 or more years of history exist for every stock that has them, inactive ones included.
- [x] A real split day shows no jump when adjusted, and the jump when raw.
- [ ] A new indicator added as one module appears in the add menu with its form.
- [ ] A 5-year chart with 3 indicators opens in under 2 seconds on 4G.

**Good to know: the exchanges' older files**

| Exchange | Present format | Older format |
| --- | --- | --- |
| NSE | `sec_bhavdata_full_DDMMYYYY.csv`, from late 2019 | `cmDDMONYYYYbhav.csv.zip` under `content/historical/EQUITIES/`, found from 2001 to Mar 2024. No delivery %. ISIN in 2015, not in 2005 |
| BSE | UDiFF bhavcopy, from about Dec 2023 | `EQDDMMYY_CSV.ZIP`, found from 2015 to Mar 2024. Never an ISIN. The address for 2005 gives a web page |

On a holiday NSE's present address can return the previous session's file, so the date inside the file is always checked.

## Phase 3: Live prices

Live prices that always say whether they are live, stale or a close.

**Built.** The Breeze login, relay and live feed, used with a real login. FYERS as an alternative, never tried with a real account. Market state in the status chip. Stale warnings. No connection outside market hours or in the background. Live prices for the watchlist, holdings and open trades.

**To do**

- If the stream fails, ask for quotes through the relay every 30 seconds (config), within Breeze's 100 calls a minute.
- Record in [decisions.md](decisions.md) what a real login shows: index codes, index ticks and how long a session lasts.

BSE prices stay end-of-day and say so, as Breeze has no BSE.

**Done when**

- [ ] Live prices on the stock page and index strip match the broker's app within about a second.
- [x] Cutting the network shows Stale within 30 seconds, and it recovers without a reload.
- [ ] Leaving a stock or the app stops its updates.
- [ ] Switching between stream, polling and FYERS is a config change.

## Phase 4: Holdings

Every holding in one portfolio, from any broker. Entries made by hand count exactly like imported ones.

**Built.** One table of entries, from which shares, averages and lots are worked out. Import from ICICI Direct through Breeze, used with a real login, with purchase dates, sales and charges from its trade list. Adding by hand. Pasting a list. Long-term and swing groups. The reminder for accounts kept by hand. The 6-digit code.

**To do**

- Read the export files of Groww and ICICI Direct as they are.
- Price a holding that is not in the market files, which keep only liquid stocks. The price is stored with the private data, because adding the stock to a public file could reveal what is owned. With Breeze connected, its live price already fills the gap for NSE stocks.
- Purchase dates for stocks the trade list does not explain: by hand for now, a tradebook file if it turns out to be needed.

**Done when**

- [ ] An ICICI import and a sample Groww export both load, with shares and costs matching the brokers' apps.
- [ ] A Groww holding entered by hand appears everywhere an imported one does.
- [ ] Unmatched ISINs are listed and can be fixed.
- [ ] No holding appears in any public file or log.

## Phase 5: Portfolio, watchlist and tax

**Built.** Value and the day's change, weights by sector, group and account, holding periods, your position on the stock page, What if I sell, the watchlist with indices, and the tax report with its file. See [spec, Product](spec/01-product.md).

**Done when**

- [ ] Portfolio totals match the brokers' apps, allowing for the time of the prices.
- [ ] A test year with known trades matches a tax report worked out by hand.
- [ ] Watchlist changes persist across devices.

## Phase 6: Gold and silver review

Each week's gold and silver purchase, from your targets, with a warning when a fund costs more than it is worth.

**Built.** The weekly amounts, worked out on the device: [spec, Mine](spec/01-product.md#13-mine). Targets are gold 10% ± 3 points and silver 5% ± 2.

**To do**

- **A Saturday job**, also on demand, that stores each result with its inputs and config version.
- **Premium to iNAV**: over 1% for gold or 2% for silver, suggest delaying this week's purchase.
- **Drivers panel**, for information only; it never changes an amount. The domestic price split into international price, USD-INR and the rest; US real yield; dollar index; COT positioning; gold/silver ratio. A missing driver is shown as missing and blocks nothing.
- **Tilts**, each an entry in the rules registry, off until a backtest shows that it helps:

| Tilt | Rule |
| --- | --- |
| Gold/silver ratio | Above its 5-year 80th percentile, move 25% of the gold purchase to silver. Below the 20th, the reverse |
| Trend | Price below its 200-day average: buy 0.75 times the amount |

**Done when**

- [ ] The weekly suggestion can be reproduced from stored inputs and config version.
- [ ] The panel explains a month's move in rupees.
- [ ] Turning a tilt on changes amounts with no code change.

## Redesign: Yardstick

The whole app on one idea: **is this doing better than its yardstick?** What each part looks like and why is in [design/yardstick.md](design/yardstick.md), with links to the drawings in [design/README.md](design/README.md). This section only gives the order of building.

**Provisionally approved** by the owner on 1 Jan 2027. So after each step the owner looks at it with real data, and what has to change is changed in `yardstick.md` first, then in the app.

**When.** Before Phases 7 and 8 and the rest of Phase 10, because those add screens that would otherwise be built twice. Checks still open in Phases 1 to 6 go on beside it. Every step leaves an app that works completely: an old screen goes only when its replacement does all it did.

| Step | Builds | Needs first |
| --- | --- | --- |
| 1. Colours, font, parts | The Sky colours and sizes as the one list of tokens, Anek Latin in the build, and the shared parts: gap, small gap, row, check, buttons, field, choice, missing states. The old screens take the new colours and font at once. **Built 2 Jan 2027**; the gap, small gap and row wait for their first screen | — |
| 2. The sums | In `src/domain`, no screens: the daily value of your holdings, the same rupees in the Nifty 500, points ahead or behind, and "left alone". Sales, splits and new money included. **Built 2 Jan 2027** | — |
| 3. Structure | Mine, Watching, Market, Strategies and search; settings behind its icon; back to where you were. The bar and the To do sheet, fed by a registry: a stop, a split, an open entry, a target, gold and silver, an account to check. The old pages move under the new lists. **Built 2 Jan 2027**; "Coming up" and what the app does by itself wait for what they show | 1 |
| 4. Mine | The list, the quiet day, the first opening, adding something you own, and every missing purchase date on one sheet. What the old page held besides is under "In figures". **Built 2 Jan 2027** | 2, 3 |
| 5. The page | One page for a trade, a long-term stock, an ETF and an index, and the full chart. **Built 2 Jan 2027** | 2, 3 |
| 6. Deciding | At a stop, before buying, recording, What if I sell, Ask me again tomorrow. Stores your sentence when buying and your reason for keeping | 5 |
| 7. Watching and Market | The price you wait for, NSE and BSE side by side, one row for each company, the market as one config entry, sectors, scans and their sentences, biggest moves closed until asked for | 5 |
| 8. Strategies and Your decisions | A strategy's page and a past test; what helped and hurt, with its line on Mine ("Your trades cost ₹11,000 of that"), and whether plans were kept | 2, 6 |
| 9. Settings and upkeep | Settings, limits (loosening starts the next day), prices and data, accounts, importing, tax, gold and silver, splits, sign-in | 3 |
| 10. Desktop and finish | Three columns from 1,024 wide, two from 700; the keyboard; large text; speed. The old parts, colours and font removed; the spec and `design/README.md` rewritten for the new look | 4 to 9 |

**Left out until its phase**, absent and not greyed out:

| Part | Comes with |
| --- | --- |
| An ETF's price against its worth | Phase 6, premium. Until then an ETF is compared with the Nifty 500 |
| Business health and price checks on a long-term stock | Phases 7 and 8. Until then: trend, size and sector |
| Paper results, "The app is doing" | Phase 10, paper mode, and live orders in Later |
| Mutual funds and SIPs | SIP assessment in Later |

**Done when**

- [x] On a made-up set of holdings with a sale, a split and money added later, the yearly result and the same money in the Nifty 500 match sums done by hand.
- [x] Holdings without a purchase date are left out of the comparison and named, and a date can be given from there.
- [ ] Everything that could be done before the redesign can still be done: gone through with the spec, page by page.
- [ ] A trade under its stop is visible on all four lists, and is two taps from being recorded as sold.
- [x] No colour or text size outside the tokens, checked in CI; text contrast at least 4.5 to 1 in light and dark.
- [ ] The speed targets hold on a phone: a screen with stored data under 1 second, a chart under 2.
- [ ] Every main task works at 200% text, with a keyboard alone and with a screen reader.
- [ ] The owner has used it for a week and approved it.

## Phase 7: Fundamentals

The figures the holdings review needs, for held and followed stocks only (about 20 to 50).

**To do**

- A registry of fundamentals sources. First `screener_xlsx`, an upload from the stock page or More, which always works. Exchange XBRL later; a paid source only if the budget changes.
- Keep quarterly and annual revenue and profit, ROE, ROCE, debt/equity, promoter holding, pledged %, and P/E or P/B history, each with its source and date, in a private table `fundamentals` (instrument, period end, metric, value, source, fetched at).
- Sector index history with P/E and P/B, from the index files already fetched, in the market files.
- On the stock page, a summary of growth, returns, debt and shareholding. Under More, which stocks lack data, with an upload button.

A missing figure is shown as missing. A check that needs it is skipped with a note, never passed.

**Done when**

- [ ] Every held stock has the inputs Phase 8 needs, or a clearly shown gap.
- [ ] A new source added as one module is used with no other change.

## Phase 8: Holdings review

Every long-term holding gets one action a week, with its reasons: Buy more, Average down, Hold, Trim or Exit.

**Built.** Warnings for a stock above 12% or a sector above 30% of the long-term holdings, and for holdings that have been weak for long (the failing Trend check below).

**To do**

- A review job, on Saturday morning and on demand, that runs the checks below and picks the action.
- The `rules` registry, with every threshold in config.
- This week's actions on Portfolio, grouped by kind, each with a one-line reason. On the stock page the action, every check's value and history, lots and the effect on tax.
- Groups of stocks that count as one sector.
- Sectors for the stocks that have none (see below).

**Checks on a stock**

| Check | Fails when | Warns when |
| --- | --- | --- |
| Business health | 2 or more of: profit falling 2 years in a row, ROE under 10%, debt/equity over 1.5 (not for financials), pledge over 20% or rising, promoter stake down over 5 points in a year | 1 of those |
| Valuation | P/E (P/B for banks) above the 90th percentile of its own 5 years | Above the 75th, or over 1.5 times the sector's median |
| Trend | Below the 200-day average for 60 sessions or more, and over 30% off the 52-week high | Below the 200-day average |
| Peer rank | In the bottom quarter of its sector on 2 or more of ROE, growth and P/E | On 1 of them |

**Checks on the portfolio.** A stock at most 12% and a sector at most 30% of long-term equity. A sector is weak when its index trails the Nifty 50 by over 10 points in 6 months, and stretched when its P/E is above the 80th percentile of 10 years.

**The action is the first that matches**

1. **Exit**: business health fails.
2. **Trim**: over a cap, or valuation fails, or peer rank fails while a stronger peer, which is named, passes everything.
3. **Average down**: 15% or more below average cost, health passes, valuation does not fail, the sector is not stretched, and both caps hold after the purchase.
4. **Buy more**: every check passes, or at most one warns; the sector is neither weak nor stretched; both caps hold after the purchase.
5. **Hold**: everything else.

A purchase is at most a third of the gap to the cap. A Trim or Exit within 30 days of the 12-month mark shows the tax saved by waiting.

**Done when**

- [ ] Every check has tests for pass, warn and fail.
- [ ] Every suggestion lists its reasons, inputs and config version.
- [ ] A weekly run on the real portfolio takes under 5 minutes.

**Sectors, put off by the owner on 30 Dec 2026.** Only some of the stocks have one. Proposed: first let the owner choose one of the 22 official sectors for a stock that has none, kept private. Then a slow nightly lookup of the missing ones on BSE's site, which gives all four official levels but is undocumented: check its terms and whether it answers Vercel first, and stop if it refuses. NSE's site blocks such requests. With the finer levels, groups such as private banks are probably not needed.

## Phase 9: Swing planning

Trade plans inside fixed risk limits, and a journal that shows whether they work. "No trade" is a valid answer.

**Built.** Real charges and the reward after them. The market mood. Limits on open trades, open risk, a month's loss, a fall from the best, and the money in swing trades. The buying range, skip rule, order note and the loss on a jump past the stop. The journal with its statistics. The same-bet warning. See [spec, Scanner and strategies](spec/04-scanner-and-strategies.md).

**To do**

- **Signal tracking.** Every scanner match is stored (scanner, version, stock, date, plan, state), and the nightly job marks it triggered, stopped, target hit or expired. No trading needed.
- **Swing universe.** The top stocks by 6-month average turnover, main board only, without trade-for-trade, watched or price-locked stocks, and without those with results in the next few sessions.
- **Smallest trade.** Refuse a trade whose charges are over 0.5% of the position.

**Done when**

- [ ] Every risk rule has tests that show a plan refused for the right reason.
- [ ] The market mood matches a check by hand on 3 past dates.
- [ ] Reward after charges matches a calculation by hand.
- [ ] A month of scanner matches is tracked to its outcomes without any input.

## Phase 10: Backtest and paper

Test strategies honestly on history, then run those that survive on paper. Only a strategy that passes both may ever trade real money.

**Built.** The backtester, with charges, slippage, a held-out part and flags on weak results. The last year runs on the device; all years run as a job on the server, with stocks that are gone. See [spec, Backtest](spec/04-scanner-and-strategies.md#413-backtest).

**To do**

- The first real test of all years, once Older prices has run.
- **Momentum rotation.** The Nifty 200 ranked by 12-month return without the last month. Hold the top 10 to 20, change monthly, buy only in Risk-on. All in config.
- **Paper mode.** After the nightly update the job fills the day's signals at the next open, in a paper ledger with the same costs. Its positions never touch long-term holdings.
- **Telegram**, the first entry of the alerts registry: a daily paper summary, and an alert on a failed or one-sided night.
- **Kelly.** Show each strategy's Kelly fraction, from the lower end of its confidence range, and block sizes above a quarter of it.
- A written note before a flagged strategy can be promoted.
- `npm run backtest`, to run tests on a laptop.

**Done when**

- [ ] A 10-year backtest completes and matches a sample month checked by hand.
- [ ] Charge tests reproduce these round trips within ₹2: ₹10,000 costs about ₹93, ₹50,000 about ₹182, ₹1,00,000 about ₹293.
- [ ] Paper mode completes a full month of momentum rotation.
- [ ] A broken data source sends one Telegram alert.

## Later

Not scheduled. Each starts only when its gate is passed; nothing before it should need a rewrite for it.

| Item | Adds | Gate |
| --- | --- | --- |
| Live swing orders | A small VM with a fixed IP, a broker adapter with limit orders, daily login, order states, a kill switch, reconciliation, a throttle | Paper meets the rule for promotion; swing capital and limits decided |
| SIP assessment | Mutual-fund SIPs: value, XIRR, against a one-time purchase and a benchmark, missed instalments; Continue, Raise, Lower, Pause, Switch to direct or Replace | Phases 4 and 8 working; a source for fund data |
| More strategies | Donchian breakout, RSI(2) pullback, quality and low-volatility screens, then drift after results and index inclusion | Each passes backtest and paper by itself |
| Metals orders | The app places the weekly gold and silver purchases | You opt in; live orders proven |
| Broker holdings | Groww or Upstox holdings by API | Phase 4 stable; budget allows |
| Another market, for example the US | One config entry (money, hours, holidays, exchanges, indices, yardstick) and its sources; values in rupees; its tax and charges. The page is [designed](design/yardstick.md#exchanges-and-markets) | You want to invest there; a free source of daily prices and exchange rates whose terms allow it |
| Market brief | The daily brief inside the app | How to link it is decided |
| Stored intraday history | Intraday prices kept by the app | Phase 3 stable; storage decided |
| Options, other styles | Designs of their own | Live swing trading is stable |

**Ideas, not planned.** A simulator that replays your journal's results to show likely falls and losing streaks. A monitor that moves a strategy to a smaller size or paper when its results fade. A small trial size for strategies without proof. A list of defensive stocks for falling markets. The cost of a protective put on the index.
