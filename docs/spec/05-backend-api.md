# 5. Backend API

Vercel serverless functions under `app/api/`. Public market data is in Vercel Blob; private data (config versions, watchlist, scanners, chart layouts, holdings) is in a Turso database that only functions reach. Access to private data, the maintenance endpoints and the Breeze relay is gated by one password (`APP_PASSWORD`); there are no accounts, and broker logins are never stored. The Breeze secret key is an environment variable.

## 5.1 Endpoints

| Endpoint | Auth | Purpose |
|---|---|---|
| `GET /api/data/manifest` | Public | Current manifest: which data files exist and their public URLs. 200 with the manifest; 404 if nothing is published or no Blob store is connected; 502 on a storage error. Edge-cached (`s-maxage=300`, `stale-while-revalidate=3600`). |
| `GET /api/data/refresh` | Public | Catch-up when the app is opened while the data is behind. Runs the ingest job for up to 35 s, at most once in 10 minutes (once an hour when only the surveillance list is behind, from 19:30 on); does nothing when the data is current. |
| `GET /api/jobs` | Signed-in cookie | The jobs with their Run now options, the latest 30 runs, and for each source when it last worked, its newest day and its last problem. |
| `GET /api/jobs?output=<job>` | Signed-in cookie | `{output}`: what the last finished run of that job made, or null. 404 no such job. |
| `POST /api/jobs` | Signed-in cookie | Body `{job, params, resume}`. Runs it for up to 240 s and answers `{state, summary, warnings, run}`; while `state` is `more`, call again with `resume: true`. 400 bad parameters, 404 no such job, 409 already running, 429 not needed yet, 502 the job failed. |
| `GET /api/jobs?nightly=1` | `Authorization: Bearer $CRON_SECRET` only | The cron. Runs the jobs listed in the config (`jobs.nightly`), one after another. 502 if one failed. |
| `POST /api/sync` | Signed-in cookie | Body `{changes}` (at most 100). Applies them in order and returns the whole watchlist, all scanners and chart layouts, the entries of your holdings, what each is for and when you last checked each account, your trades and your reviews (null without `TOTP_SECRET`), the refused changes by position, and the config in use. |
| `GET /api/config`, `?id=` | Signed-in cookie | The latest version and the history, or one version. |
| `POST /api/config` | Signed-in cookie | Body `{base, note, change}`, where `change` is `{yaml}`, `{section, values}` or `{restore: id}`. Saves a new version; 400 if invalid, 409 if `base` is no longer the latest. |
| `POST /api/breeze/session` | Optional `X-Relay-Code` | Relays ICICI's session exchange (`/breezeapi/api/v1/customerdetails`). |
| `GET /api/breeze/history` | Optional `X-Relay-Code` | Relays ICICI history v2 (`/api/v2/historicalcharts`). |
| `GET /api/breeze/holdings` | Signed-in cookie, `TOTP_SECRET` and `BREEZE_SECRET_KEY` | Signs and sends ICICI's `dematholdings` and `portfolioholdings`, and returns both answers as `{demat, portfolio}`. Takes no parameters. 403 with `relayError: setup` says what is missing. |
| `GET /api/breeze/ping` | Optional `X-Relay-Code` | Reachability check used by the Run test. |
| `POST` (or GET) `/api/breeze/callback` | None | ICICI redirect target: extracts `apisession` and redirects the browser into the app with a GET. |

The private endpoints answer 503 when no database is set up and 502 when it cannot be reached.

**Job runs** are kept for 180 days in the private database (`job_runs`): parameters, what started it (`schedule`, `manual`, `app`), status (`running`, `paused`, `done`, `failed`), progress, times and errors. The table also stops the same job from running twice at once; a run that has been silent for 5.5 minutes counts as lost. A paused run is finished by the next plain run. If the database does not answer within 5 s, jobs run anyway, unrecorded.

**Job results** (`job_outputs`, one row per run, the last ten for each job): what a job returns as `output`, as JSON. An unfinished run's part is handed back to it when it goes on. It is not in the answer of the run itself.

**Source status** (`source_status`, one row per source) is updated after each run from what the job reports. An error stays until the source works again; when both have the same time, it worked in part. A source that had nothing out yet is not touched.

**Ingest parameters**: `refreshMeta` re-fetches company metadata and rewrites snapshots even with no new day; `rebuild` builds the history again beside the published one and swaps it in when complete (two or three calls of about four minutes). `from` (a day up to today) does the same for that day and every later one, keeping the days before it; if a file cannot be had it is dropped, and the published data stays. By hand, an update is refused for 30 minutes after a fully successful one, `from` for 10 minutes, the other two for an hour.

**Calendar job** (`calendar`, nightly after the ingest): compares NSE's holiday list with `src/domain/calendar.ts`, from today on, and warns about days added or dropped and years the app does not have. It changes nothing. It fails when the list cannot be read.

**Older prices job** (`older-prices`, by hand; `api/_lib/data/backfill.ts` and `archive.ts`): collects the daily files from the latest day back to `archive.fromYear`, and builds the archive. Settings are under `archive` in the config. It is not in the nightly list, but can be ticked there.

1. **Read**, newest year first, both exchanges side by side. Each year becomes one raw file. Progress is kept in `older/state.json.gz`, so a call that runs out of time, or a new run days later, goes on from there.
2. **List**: NSE's splits and bonuses for all those years. If it cannot be read, the previous closes decide, and the result says so.
3. **Match** rows to companies across years, by ISIN, else by symbol or code.
4. **Build** the shards in four rounds. `shardOf(id, count)` says which one a stock is in. A shard has everything of its stocks, raw prices with factors as in the daily history, companies that no longer trade included. What was built before stays until all new ones are there.

An exchange that refuses, sends three unusable files in a row or goes silent for 15 days is stopped with a message, and nothing is lost. Once built, the job does nothing until the archive is `archive.renewDays` old; then it adds the time since. **Build again** (`rebuild`) also reads years with broken or missing days again. It goes on from the same state with `npm run backfill`, which needs `BLOB_READ_WRITE_TOKEN` in `app/.env` and must not run at the same time as the job on Vercel. A first run takes about 500 storage operations of the 2,000 a month.

It also gets the levels of the market indices from `archive.fromYear` on, from Upstox in pieces of at most ten years. If that fails, the result says so and the next run tries again; the prices are not affected.

**Long backtest job** (`backtest`, by hand; `api/_lib/data/longTest.ts`): replays the strategies (4.13) on the archive. It reads the shards one after another, finds all signals, then replays all strategies together and each alone. Each call finishes at least one of these reports; the rest follows in the next call, if the prices and the config version are still the same. It fails with a message when there are no older prices or too few days of the index.

**Breeze relay constraints**: fixed ICICI hosts and paths; history parameters whitelisted (`interval`, `stock_code`, `exch_code`, `from_date`, `to_date`, `product_type`, `expiry_date`, `right`, `strike_price`) with a value pattern; credentials limited to printable ASCII up to 512 chars; request body at most 4 KB, response at most 5 MB; 9 s upstream timeout (under Vercel's 10 s); same-origin callers only (plus loopback Host check on dev servers); `no-store`; nothing stored or logged. The same module (`api/_lib/breezeRelay.ts`) runs as Vercel functions and inside the Vite dev and preview servers.

## 5.2 Ingest behaviour

Source files (public, per session): NSE `sec_bhavdata_full_DDMMYYYY.csv` and BSE `BhavCopy_BSE_CM_0_0_0_YYYYMMDD_F_0000.CSV`. NSE index levels from NSE's `ind_close_all_DDMMYYYY.csv`, one day at a time; past index bars, the BSE indices and days that file lacks from Upstox daily candles; NSE metadata from Upstox's instrument master; industries from the Nifty Total Market, Microcap 250 and IPO lists; splits and bonuses from NSE's corporate-actions list. Each is a module in `api/_lib/sources`.

Older years come in other files, which only the older-prices job reads (`nse-old` up to 2019, `bse-old` up to 2023; `api/_lib/data/oldFiles.ts`): one zipped CSV a day. NSE's have an ISIN in 2015 but not in 2005; BSE's never do, and give the day only in the name of the file. Rows without an ISIN still contain some funds and must be matched to a company first. Groups of BSE shares the reader does not know are left out and counted.

The liquidity floors and the index list come from the config. If the private database cannot be read within 5 s, the run uses the built-in values and says so in its warnings.

1. Read the manifest. If its `dataVersion` is older than `DATA_VERSION` (currently **4**), rebuild automatically.
2. Advance day by day from the last stored date to the latest session, within the time budget. Each exchange has its own last date: one whose file is late or broken is held at that day while the other goes on, and catches up in order on a later run. A missing file is given up on after `market.waitDays`. An interrupted run resumes. About 1.4 s per trading day, so a one-year backfill takes about 6 minutes.
3. Skip non-trading days. BSE answers a missing day with HTTP 200 and an HTML page, which is treated as "no file", not an error.
4. Apply each day with the liquidity rule, BSE series filter, and the day's splits and bonuses from NSE's corporate-actions list, read once per run and only when there is a new day (doc 3). A `DayRow` carries the factor, so devices need no list of their own.
5. Enrich rows with ISIN, name and industry. A metadata failure never blocks prices; it is reported as `metaError`.
6. Write: small days as **delta** files; a long catch-up or a week of deltas folds into new **snapshots**. Rebuild the search list, pulse and (weekly) metadata. Write the manifest last.

Its result is put into words for the run history by `api/_lib/jobs/ingest.ts`.

## 5.3 Published files (Vercel Blob, public, gzipped JSON except the manifest)

| File | Contents |
|---|---|
| `data/manifest.json` | See below. Cached 5 minutes. |
| `snapshot-<EX>-<date>-r<rev>.json.gz` | Whole exchange history (`History`: `dates[]`, `stocks{}`), up to 260 sessions |
| `delta-<EX>-<date>.json.gz` | One exchange, one day: `DayRow[]` |
| `snapshot-<EX>-INACTIVE-…`, `delta-<EX>-INACTIVE-…` | The same for stocks that no longer trade enough. Only the ingest reads them |
| `indices-<date>-<hash>.json.gz` | Index OHLC bars (about 270 each). `<date>` is the last session every index has; one that lags or fails keeps its older bars and is asked for again |
| `surveillance-<date>-<hash>.json.gz` | ASM, GSM and ESM codes by NSE symbol and by ISIN (about 32 KB). `<date>` is the day of NSE's list, which can come out after the prices |
| `search-<date>-r<rev>.json.gz` | `[id, symbol, name, isin, sector]` per stock |
| `meta-<date>-r<rev>.json.gz` | NSE symbol to ISIN and name; ISIN to industry |
| `pulse-<date>-r<rev>.json.gz` | Breadth, 52-week highs and lows, top movers per exchange |
| `older/index.json.gz` | For the app: from when to when each exchange's older prices go, and the file of each shard. Cached 5 minutes. Not in the manifest |
| `older/indices-….json.gz` | The levels of the market indices since `archive.fromYear`. Named in `older/index.json.gz` |
| `older/state.json.gz` | How far the older-prices job is. Only the job reads it |
| `older/<EX>-<year>-<n>.json.gz` | One year as the exchange gave it (`YearFile`) |
| `older/<EX>-part<shard>-<n>.json.gz` | One shard (`Shard`): all years of some stocks |
| `older/splits-…`, `older/<EX>-companies-…` | NSE's list for those years; which rows belong together, while building |

Manifest fields: `version`, `dataVersion`, `latestDate`, `latest{NSE,BSE}` (the last day of each exchange), `snapshots{NSE,BSE,NSE-INACTIVE,BSE-INACTIVE}`, `deltas[]`, `indices`, `surveillance`, `meta`, `search`, `pulse`, `rev`, `unchecked` (the first day whose splits were not checked against NSE's list), `updatedAt`, `urls{file: publicUrl}`, `retired[]`. A replaced file is retired, not deleted: it stays downloadable for at least 2 hours, because a cached manifest can be up to 65 minutes old, and a later run deletes it. Files are immutable per name and cached for a year; a same-date rewrite gets a new `-rN` name so neither the CDN nor a device cache serves stale bytes.

## 5.4 Hosting constraints (Vercel Hobby)

| Limit | Design response |
|---|---|
| One cron a day, fires within a one-hour window | Single daily ingest at `30 14 * * *` UTC (20:00 IST), after both exchanges publish |
| 300 s function limit | Chunked, resumable backfill |
| 1 GB Blob, 2,000 uploads a month | Overwrite rather than accumulate; about 4 uploads on a normal day, 40 to 60 a month |
| Overage is a hard stop for 30 days | Stay well under; surface clear errors |

## 5.5 Configuration

| Variable | Where | Purpose |
|---|---|---|
| `BLOB_READ_WRITE_TOKEN` | Server | Added by connecting a public Blob store to the project |
| `APP_PASSWORD` | Server | The deployment's one password. `/api/auth` (GET status, POST `{password, code}` sign in, DELETE sign out) sets a signed, HttpOnly, SameSite=Strict cookie valid 30 days; changing the password signs every device out. Required for the Breeze relay and running jobs from the app on Vercel. Wrong attempts are slowed and locked out per server instance |
| `TOTP_SECRET` | Server | The key of the 6-digit sign-in code (base32, from `npm run code-secret`). With it, signing in needs the code too, and holdings may be stored. |
| `BREEZE_SECRET_KEY` | Server | The secret key of the Breeze app, only for reading holdings. It could sign orders too, so treat it like a password. Ignored without `TOTP_SECRET`. |
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | Server | The private database. Tables are created on first use. Without them the app works but shares nothing between devices, and the ingest runs on the built-in config |
| `CRON_SECRET` | Server | Bearer secret for the scheduled cron and scripts calling `/api/jobs?nightly=1` |
| `VITE_BREEZE_APP_KEY` | Build | Optional prefill of the Breeze app key. Baked into the bundle, so never a secret. |
| `MARKET_DATA_ORIGIN` | Local dev | Required for market data in `npm run dev` and `vite preview`; where they proxy `/api/data` and `/api/auth`. No default. Read from `app/.env` |

First-time setup: create the Blob store, set `CRON_SECRET`, then sign in and press Update now under More, Data and jobs; it repeats by itself until it has caught up. Details in [`../backend-design.md`](../backend-design.md).

## 5.6 Known risks

- NSE or BSE may later refuse datacenter IPs; reachability from a Mumbai Vercel deployment was confirmed once.
- Exchange redistribution terms must be reviewed before the deployment is shared beyond personal use.
- Upstox endpoints (daily index candles, instrument master, intraday history) are public but undocumented as such and can be closed.
- Live BSE prices have no source.
- The Mumbai region choice is an untested assumption for ICICI.
