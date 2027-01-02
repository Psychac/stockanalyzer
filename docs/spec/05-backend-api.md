# 5. Backend

Vercel functions under `app/api`. Public market data is in Vercel Blob. Private data is in a Turso database that only functions reach, behind one password and, for holdings, a 6-digit code. Broker logins are never stored. Setting it up is in [app/README.md](../../app/README.md#deploy-on-vercel).

## 5.1 Endpoints

| Endpoint | Who may call it | Does |
| --- | --- | --- |
| `GET /api/data/manifest` | Anyone | Says which data files exist and where. 404 if nothing is published. Cached for 5 minutes |
| `GET /api/data/refresh` | Anyone | Catches up when the app is opened while the data is behind. Up to 35 s, at most once in 10 minutes; once an hour, from 19:30, when only the surveillance list is behind |
| `/api/auth` | Anyone | GET status, POST `{password, code}` to sign in, DELETE to sign out |
| `GET /api/jobs` | Signed in | The jobs and their buttons, the latest 30 runs, and the state of each source |
| `GET /api/jobs?output=<job>` | Signed in | What the last finished run of that job made, or null |
| `POST /api/jobs` | Signed in | Body `{job, params, resume}`. Runs up to 240 s. While `state` is `more`, call again with `resume: true` |
| `GET /api/jobs?nightly=1` | `Bearer $CRON_SECRET` only | The schedule. Runs the jobs in `jobs.nightly`, one after another |
| `POST /api/sync` | Signed in | Body `{changes}`, at most 100. Applies them in order; returns everything that is shared, the refused changes and the config |
| `GET /api/config`, `?id=` | Signed in | The latest version and the history, or one version |
| `POST /api/config` | Signed in | Body `{base, note, change}`, with `{yaml}`, `{section, values}` or `{restore: id}` as the change. Saves a new version |
| `POST /api/breeze/session`, `GET /api/breeze/history` | Signed in | Pass ICICI's login and daily history on |
| `GET /api/breeze/holdings` | Signed in, with `TOTP_SECRET` and `BREEZE_SECRET_KEY` set | Signs and sends ICICI's `dematholdings` and `portfolioholdings`. With `exchange` (NSE or BSE), `from` and `to`: its `trades` of those days instead. Takes nothing else |
| `GET /api/breeze/ping` | The app itself | Says that the relay is there |
| `/api/breeze/callback` | Anyone | Where ICICI returns to. Sends the browser into the app |

**Answers that are not 200.** Jobs: 400 bad parameters, 404 no such job, 409 already running, 429 not needed yet, 502 the job failed. Config: 400 invalid, 409 when another device saved since. Private data: 503 without a database, 502 when it cannot be reached.

**Signing in** sets a signed, HttpOnly, SameSite=Strict cookie for 30 days. Changing the password or the key of the code signs every device out. Wrong attempts are slowed and then refused, but each server instance counts for itself, so the password has to be long.

**The Breeze relay** is narrow on purpose: fixed addresses, a list of allowed parameters, at most 4 KB in and 5 MB out, 9 s to answer, callers of the same origin only, nothing stored or logged. It has no rate limit of its own.

## 5.2 Jobs

| Job | Runs | Does |
| --- | --- | --- |
| `ingest`, Market data | Every night | Publishes the day's prices (5.3) |
| `calendar`, Market holidays | Every night, after it | Compares NSE's holiday list with the one in the code, from today on, and warns. Changes nothing |
| `older-prices`, Older prices | By hand | Collects the years before and builds the archive (5.4) |
| `backtest`, Long backtest | By hand | Replays the strategies on the archive ([4.13](04-scanner-and-strategies.md#413-backtest)). Each call finishes at least one report; the next does the rest, if prices and config are still the same |

- **Runs** are kept for 180 days in `job_runs`, which also stops a job from running twice at once. One that has been silent for 5.5 minutes counts as lost. A paused run is finished by the next plain run.
- **Results** are kept in `job_outputs`, the last ten for each job.
- **Sources**: `source_status` has when each last worked. An error stays until the source works again.
- If the database does not answer within 5 s, jobs run on the built-in config, unrecorded, and say so.

## 5.3 The nightly market data

It starts at 14:30 UTC (20:00 IST), within Vercel's one-hour window.

1. **Read the manifest.** If its `dataVersion` is older than `DATA_VERSION` (now **4**), everything is rebuilt.
2. **Go on day by day** from the last stored day, within the time there is, at about 1.4 s a day. Each exchange has its own last day: one whose file is late or broken waits while the other goes on. A missing file is given up on after `market.waitDays` (5). A file that stays broken blocks its exchange, loudly, rather than being skipped.
3. **Apply each day**: the liquidity rule, the series and groups, and the day's splits and bonuses ([3.3](03-market-data.md#33-the-shared-end-of-day-data)).
4. **Add** ISIN, name and industry, fetched weekly. If that fails, prices are published anyway.
5. **Write** small daily files, or new snapshots after a week of them or a long catch-up. The manifest comes last, so a run that is cut short changes nothing the app sees.

By hand it can also refresh company info, rebuild everything, or fetch again from a given day. A rebuild is made beside the published data and swapped in when complete. An update is refused for 30 minutes after a successful one, Fetch again for 10 minutes, the others for an hour.

### Files it reads

| From | File |
| --- | --- |
| NSE | `sec_bhavdata_full_DDMMYYYY.csv` (prices), `ind_close_all_DDMMYYYY.csv` (indices), `REG1_IND<ddmmyy>.csv` (surveillance), the lists of corporate actions and holidays |
| BSE | `BhavCopy_BSE_CM_0_0_0_YYYYMMDD_F_0000.CSV`. For a day without a file BSE answers 200 with a web page, which counts as no file |
| Upstox | Daily index candles (past bars, the BSE indices, days NSE's file lacks) and the instrument list |
| Nifty Indices | The Total Market, Microcap 250 and IPO lists |
| Only for older prices | NSE `cm…bhav.csv.zip` up to 2019, BSE `EQ…_CSV.ZIP` up to 2023 (`api/_lib/data/oldFiles.ts`) |

Each is a module in `api/_lib/sources`.

## 5.4 Older prices

`api/_lib/data/backfill.ts` and `archive.ts`, with settings under `archive` in the config.

1. **Read** the daily files, newest year first, back to `archive.fromYear` (2005). Each year becomes one raw file. Progress is kept, so a later run goes on from there.
2. **List** NSE's splits and bonuses for those years. If it cannot be read, the previous closes decide, and the result says so.
3. **Match** rows to companies across years, by ISIN, else by symbol or code. Old NSE files and all old BSE files have no ISIN.
4. **Build** 64 files per exchange, each with all years of some stocks, those that no longer trade included. What was built before stays until all new ones are there.

It also gets the index levels since that year from Upstox. An exchange that refuses, sends three unusable files in a row or goes silent for 15 days is stopped with a message, and nothing is lost. Once built, the job does nothing for `archive.renewDays` (300) days. **Build again** also reads broken or missing days again.

`npm run backfill` does the same from a computer, going on from the same state. It needs `BLOB_READ_WRITE_TOKEN` in `app/.env` and must not run while the job does. A first run takes about 500 of the 2,000 storage operations a month.

## 5.5 Published files

In Vercel Blob, public, as gzipped JSON except for the manifest.

| File | Holds |
| --- | --- |
| `data/manifest.json` | Which files are current |
| `snapshot-<EX>-<date>-r<rev>` | An exchange's whole history, up to 260 sessions |
| `delta-<EX>-<date>` | One exchange, one day |
| `snapshot-<EX>-INACTIVE-…`, `delta-<EX>-INACTIVE-…` | The same for stocks that no longer trade enough. Only the server reads them |
| `indices-<date>-<hash>` | Index bars. The date is the last session every index has |
| `surveillance-<date>-<hash>` | ASM, GSM and ESM by NSE symbol and ISIN. The date is that of NSE's list |
| `search-…`, `meta-…`, `pulse-…` | The search list; names, ISINs and industries; the summary for Markets |
| `older/index` | From when to when the older prices go, and which file has which stocks. Not in the manifest |
| `older/<EX>-part<shard>-<n>`, `older/indices-…` | The older prices and index levels |
| `older/state`, `older/<EX>-<year>-<n>`, `older/splits-…`, `older/<EX>-companies-…` | What the job itself needs |

A file never changes under its name. A day that is published again gets a new revision, so no cache can serve the old one. A replaced file stays for at least 2 hours, because a cached manifest can be up to 65 minutes old; a later run deletes it. The manifest's `unchecked` is the first day whose splits were not checked against NSE's list.

## 5.6 Limits of the free hosting

| Limit | What follows |
| --- | --- |
| One schedule a day, within a one-hour window | One nightly call runs all jobs |
| 300 s for a function | Long work is cut into pieces that resume |
| 12 functions | One `/api/jobs` for all jobs |
| 1 GB of files, 2,000 uploads a month | Never a file per stock. A normal day takes a handful of uploads |
| Going over stops the store for 30 days | Stay well under, and show errors clearly |

## 5.7 Known risks

- NSE or BSE may refuse requests from data centres. Prices have come through from Mumbai so far.
- The exchanges' terms on passing data on have to be read before this is shared beyond personal use. So have those of FYERS on keeping its data.
- The Upstox addresses are public but not documented for this use, and can close.
- Live BSE prices have no source.
