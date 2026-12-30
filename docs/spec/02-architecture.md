# 2. Architecture

## 2.1 Stack

TypeScript, React 19, Vite 8, Tailwind 4, Zustand (state), Dexie over IndexedDB (storage), Zod (scanner schema), TradingView Lightweight Charts, socket.io-client (Breeze stream), `vite-plugin-pwa`, Vitest. Backend: Vercel serverless functions, Vercel Blob, one Vercel cron. All of it lives under [`app/`](../../app).

## 2.2 Layers

| Layer | Path | Rule |
|---|---|---|
| Domain | `src/domain` | Indicators, typed rule engine, ranking, presets, strategies, position sizing, time and timeframes. **No React and no provider imports.** Deterministic, unit-tested. |
| Providers | `src/providers` | `MarketDataProvider` contract (`types.ts`) plus adapters: `demo`, `fyers`, `breeze`. What the app knows of each is its entry (`entry.ts`). `loader.ts` is the cache-first loader. |
| Market | `src/market` | Client for the shared backend (`client.ts`), intraday candles (`intraday.ts`), breadth summary for demo (`pulse.ts`). |
| Config | `src/config` | The Zod schema of the config, its built-in values and their YAML text. Runs in the app and on the server; only the server parses YAML. |
| Persistence | `src/db` | Dexie schema, the queue of unsent changes, settings, candle cache, market cache, credentials, export/import. |
| State | `src/stores/` | One small Zustand store per area: `nav`, `config` (the config in use, position sizing included), `sync` (shares changes with the private database), `jobs` (jobs on the server and their runs), `connection` (data source and broker logins), `market` (shared end-of-day data), `live` (prices from the selected source), `watchlist`, `stocks` (what is being looked at), `scanners`, `problems` (failed background loads, listed in More), `theme` (light or dark, per device). Actions are plain functions beside each store; those spanning several are in `app.ts`. Every load takes a token, and results from an older token are dropped. |
| UI | `src/ui` | Pages (`pages/`), components (`components/`) and shared hooks (`hooks.ts`). Colours are `light-dark()` tokens in `index.css`; the chart reads them from there. The Geist font is part of the build, so no other site is asked for it. |
| Backend | `api/` | Vercel functions. `api/_lib` holds shared modules (underscore keeps Vercel from routing them). |
| Vite plugins | `vite/` | `registries.ts` writes the registry indexes (2.3). `breezeHelper.ts` serves the same Breeze relay inside `vite dev` and `vite preview`. `privateApi.ts` serves `/api/sync`, `/api/config` and `/api/jobs` there from a local SQLite file. |

`api/_lib/data/history.ts` is pure TypeScript and imported by **both** the server ingest and the browser client, so both apply daily updates identically.

## 2.3 Registries

Each folder below holds one entry per file, as its default export. Adding a file adds the entry; deleting it removes it. Nothing else changes.

| Registry | Folder | An entry declares |
|---|---|---|
| Indicators | `src/domain/indicators` | Scanner fields (with a pure `compute`) and chart studies: parameters with limits, pane, plots, guide lines, warm-up, and when it cannot be drawn. The add menu and parameter form are built from these. `chartItems.ts` holds what is on a chart |
| Built-in scanners | `src/domain/scanners` | A scanner config with a fixed `preset:` id |
| Providers | `src/providers/entries` | Labels, polling interval, how to create it, and optionally its login, stock list and panel under Price source |
| Data sources | `api/_lib/sources` | `fetch(net, date)` and a pure `parse(raw)`, of kind `prices`, `indices` or `companies` |
| Jobs | `api/_lib/jobs` | `run(params, ctx)`, a schema for its parameters, its Run now buttons, and optionally when to refuse a repeat |

`vite/registries.ts` lists each folder's files in its `index.ts` when dev, tests or a build start, and when a file is added or removed while dev runs. The indexes are committed because `tsc` and Vercel's function build read them without Vite; CI fails if one is out of date. `registry()` in `api/_lib/registry.ts` looks entries up by id, sorts them by `order` and refuses duplicate ids.

Ids are stored on devices (saved scanners, chart choices, logins, the candle cache), so an id is never renamed.

## 2.4 Data flow

1. **Startup** (`init`): open the database, load the config as last received, shortlist, scanners, cached scan runs, credentials and the chosen data source.
2. **Universe**: demo mode loads 50 synthetic stocks. Otherwise there is **no preset list**: what is loaded is the watchlist (and the stock being viewed). Market-wide data comes from the backend on demand.
3. **Candles** reach the UI as `CandleSet { instrument, timeframe, candles, source, asOf }`. Candle times are UTC epoch ms; a daily bar is stamped with the 09:15 IST open of its date.
4. **Live providers** load cache-first (`loader.ts`): a series fetched after the last session close is reused with zero network calls; otherwise only the gap is requested. An expired token or rate block stops further calls and leaves cached data marked stale.
5. **Scans** run over lazily built candle sets, in chunks that yield to the browser, so thousands of stocks never sit in memory as objects at once.

## 2.5 Sharing between devices

The private database (Turso) holds the watchlist, your scanners, your chart layouts, what you bought and sold, and the config versions. IndexedDB is the offline copy.

1. A change to the watchlist, a scanner or a layout is saved on the device and added to its `outbox` in one transaction, so the app never waits for the network.
2. A sync (`src/stores/sync.ts`) posts up to 100 queued changes and gets back everything. The device replaces its copy with that, then puts any changes made meanwhile back on top. It runs at start, after each change, on sign-in, when the app is looked at or comes online, and every minute while visible.
3. The server applies changes in the order they arrive, so the last to arrive wins. `add` never replaces: if two devices starred the same stock, both notes are kept.
4. A change the server refuses stays on the device and is listed as a problem in More.
5. The upgrade to database version 4 queues what the device already held, as `add`. The first device to connect also brings its position sizing; after that the server's config wins.

The config is saved online only, as a new version. A save names the version it started from, and is refused if another device saved in between.

## 2.6 Storage (IndexedDB database `stock-analyzer`)

The database and the backup file keep the old name: renaming would lose what devices hold and refuse old backups.

| Table | Key | Contents | Exported? |
|---|---|---|---|
| `scanners` | `id` | User scanner configs (presets are code, not rows) | Yes |
| `shortlist` | `instrumentId` | Watchlist items: status, note, addedAt, source | Yes |
| `outbox` | Sequence number | Changes the private database does not have yet | No |
| `settings` | `key` | `settings` (sizing until the device shares its config), `config` (last received), `dataSource`, `marketMeta:NSE/BSE` | Position sizing only |
| `scanRuns` | `id` = scanner id | Last run per scanner | No |
| `candles` | `<source>:<instrument id>` | Per-provider candle cache | No |
| `market` | `NSE` / `BSE` | Whole-exchange history downloaded from the backend | No |
| `credentials` | Provider id | App IDs, secrets, sessions | **Never** |

Market history is kept packed (`src/market/packed.ts`): one typed array for each kind of number, stock after stock, unpacked per stock on first use. Schema versions are additive: v1 user data, v2 candle cache and credentials, v3 market cache, v4 outbox. Candles are cached **per provider** because FYERS and Breeze adjust and stamp bars differently and must never mix. Export carries `app: 'stock-analyzer'`, `schema: 1`; import validates every scanner with Zod and rejects other files.

## 2.7 Security and privacy rules

- `vercel.json` sends an enforced Content-Security-Policy: only the app's own script files run, no code is built from text, no other site can frame it, and it can connect only to itself, FYERS, Upstox, ICICI's stream and Vercel Blob. A host used by new code must be added there; `src/csp.test.ts` fails otherwise. `vite preview` sends the same headers, `vite dev` does not.
- No provider secret in the bundle or the repository (it is public). `VITE_BREEZE_APP_KEY` is optional, identifies the app only, and is visible to anyone who opens the site.
- Credentials live in their own table and are excluded from export.
- Watchlist, scanners and config go to the private database, only through functions that need the sign-in cookie; the cron secret does not open them. Broker credentials never leave the device.
- The Breeze relay is stateless, forwards four fixed ICICI endpoints that only read, accepts only whitelisted parameters and same-origin callers, never logs bodies, and, when deployed, answers only a browser signed in with the deployment's password (`APP_PASSWORD`, see the backend spec). It has no rate limiting of its own. The two holdings requests are signed with `BREEZE_SECRET_KEY`, which stays on the server, is used for nothing else, and needs `TOTP_SECRET` to be set.
- The FYERS app is created with **Market Data permission only**; the app never has trading rights.
- Display of third-party chart library attribution is included in the UI.

## 2.8 Deployment

| Target | How |
|---|---|
| Static PWA | `npm run build` (type-check plus Vite build). Installable and works offline for cached data. |
| Vercel | Root Directory `app`. Functions pinned to Mumbai (`bom1`), an untested assumption about ICICI and foreign IPs. Cron `30 14 * * *` UTC (20:00 IST) calls `/api/jobs?nightly=1`. |
| Local | `npm run dev` on port 5173. Serves the Breeze relay through a Vite plugin and proxies `/api/data` and `/api/auth` to the deployment named by `MARKET_DATA_ORIGIN` (no default; without it dev has no market data). Private data goes to `app/.data/private.sqlite` (ignored by git), never to the real database. |

A plain static host has no relay and no backend data; the app says so rather than failing silently, and falls back to demo data and cache.

## 2.9 Testing

Vitest suites cover indicators, the rule engine and trade maths (`domain.test.ts`), features (`features.test.ts`), timeframes, the registries (including a dummy indicator and a dummy provider), broker logins, the job runner, the config, the private database and sync (real server code against SQLite), the market client, FYERS and Breeze providers, the Breeze relay, and the backend ingest, parsing, history and pulse code (`api/_lib/data/data.test.ts`). Live network behaviour of Breeze (index codes, tick layout) is covered by synthetic fixtures only. There are no end-to-end browser tests. GitHub Actions runs `oxlint`, the tests and the build on every push.
