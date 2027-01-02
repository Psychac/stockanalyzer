# Decisions

What was chosen while building Advofin, and why. Grouped by topic, newest first in each. The plan itself is [plan.md](plan.md).

Add new choices to their topic, with the date, the reason and the alternatives. When a choice is replaced, remove the old entry.

- [How the work is done](#how-the-work-is-done)
- [Code and tools](#code-and-tools)
- [Settings and jobs](#settings-and-jobs)
- [Sign-in, sharing and backup](#sign-in-sharing-and-backup)
- [Market data](#market-data)
- [Splits and bonuses](#splits-and-bonuses)
- [Older prices](#older-prices)
- [Scans, surveillance and price limits](#scans-surveillance-and-price-limits)
- [ETFs](#etfs)
- [Live prices](#live-prices)
- [Charts](#charts)
- [Screens and design](#screens-and-design)
- [Holdings and imports](#holdings-and-imports)
- [Portfolio and tax](#portfolio-and-tax)
- [Gold and silver](#gold-and-silver)
- [Trade plans and limits](#trade-plans-and-limits)
- [Market mood](#market-mood)
- [Trade journal](#trade-journal)
- [Backtest](#backtest)

## How the work is done

| Date | Choice | Why | Alternatives |
| --- | --- | --- | --- |
| 2027-01-01 | The plan is `plan.md`. Finished reviews, the first proposal and the provider and backend notes are removed; what still holds moved into the plan, the spec and the app's README. This log is by topic, without replaced entries. Of the designs, only the chosen style is kept | Asked for by the owner: only what is current, and easy to read. The old files are in the git history | Keep them beside the current ones |
| 2026-12-30 | Anything that can be built on the work PC is an exception to the build order, without asking for each | Chosen by the owner. What needs the nightly job, long history, a broker login or a sample file still waits | Ask each time |
| 2026-12-29 | The Phase 1 check that a failed source sends a Telegram alert moves to Phase 10. That the other exchange still publishes stays in Phase 1 | Chosen by the owner. Phase 10 is the first phase that needs Telegram for something else | Keep Phase 1 open for it |
| 2026-12-29 | Phase 0 is closed with the phone screen checks still open, as UI refinements, and the Breeze console check to be done later from home | Chosen by the owner. Neither changes what Phase 1 builds on | Wait for both |

## Code and tools

| Date | Choice | Why | Alternatives |
| --- | --- | --- | --- |
| 2026-12-26 | `typeRoots` is set in `app/tsconfig.json` | With TypeScript 7, Vercel compiles `api/` from a temporary config outside the project, where the names in `types` cannot be found; every function logged three errors | Ignore them (the output is the same, but real errors would be hidden); downgrade TypeScript |
| 2026-12-26 | `vite preview` sends the headers of `vercel.json` | The policy can be tried before every deployment | Check only on Vercel |
| 2026-12-26 | Zod runs without building code from text (`src/noEval.ts`) | The policy forbids it, and every start reported a violation. Checking data is slightly slower | Allow `unsafe-eval` |
| 2026-12-26 | A test compares the hosts named in the code with the policy | A new data source would otherwise work in dev and be blocked once deployed | Remember to do it |
| 2026-12-25 | The device database and backup file keep the name `stock-analyzer` | Renaming would lose what devices hold and refuse old backups | Rename and migrate |
| 2026-12-25 | A registry is a folder of modules. A small Vite plugin writes the folder's `index.ts`, which is committed and checked in CI | Adding one is then really one file, and the same list works in the browser and in Vercel functions, which later jobs need for indicators and scanners | `import.meta.glob` (works only inside Vite); a hand-kept list (a second file to change) |
| 2026-12-25 | An indicator module declares its scanner fields and its chart studies together | One file adds it to both places. | Separate field and chart registries |
| 2026-12-25 | Fields, chart studies and presets keep their ids; broker logins keep their stored shape | Saved scanners, chart choices and logins carry over without a migration | Rename and migrate |
| 2026-12-25 | A broker's Settings form belongs to its provider and loads when first shown | A provider can be added without touching Settings, and the forms stay out of the first download | A generic form built from a field list |
| 2026-12-25 | End-of-day data is not a provider | It is the shared base everything falls back to, not a connection to choose, log in to or poll | A provider with most of the interface empty |
| 2026-12-24 | State is one small store per area in `src/stores`, with actions as plain functions; `app.ts` holds the ones that span stores | Each store can be read and tested alone, and none imports `app.ts` | One store built from slices |
| 2026-12-24 | One load token for the selected source; downloads of market files run one at a time | Late results are dropped in one place, and two callers share one download | Abort signals through every provider |
| 2026-12-24 | Synthetic demo prices are never compared with a real index, or the reverse | A demo watchlist scan used the real Nifty 500 for relative strength | Leave it |
| 2026-12-24 | Failed background loads are listed at the top of More | They were swallowed | A banner on every page |
| 2026-12-24 | Lint with `oxlint` | `typescript-eslint` 8.77 supports TypeScript below 6.1; the repo uses 7.0 | ESLint with TypeScript downgraded |
| 2026-12-24 | Lint rules `react/purity`, `react/refs` and `react/set-state-in-effect` are off | They flag four working patterns in chart and badge code (live clock, latest-value ref, load status), and the app does not use the React Compiler | Rewrite that code before its screens are reworked |
| 2026-12-24 | `@vercel/blob` 3 | Clears four high advisories. Its release notes list only a Node 22 minimum as breaking | Stay on 2.x |
| 2026-12-24 | Override `glob` to 14 inside `workbox-build` | Clears the build-time advisories; the fix npm offers is downgrading `vite-plugin-pwa` to 1.1. Remove once `workbox-build` updates | Downgrade the plugin |

## Settings and jobs

| Date | Choice | Why | Alternatives |
| --- | --- | --- | --- |
| 2026-12-31 | What a job makes goes in the private database (`job_outputs`), the last ten for each job | A test shows your capital and rules, so it cannot be a public file | Blob |
| 2026-12-31 | It runs in the one nightly call, after the market data | Vercel's free plan is used with one schedule; the call runs every job in `jobs.nightly` in turn | A schedule of its own |
| 2026-12-29 | Run now for chosen dates takes a first day only and always goes on to the latest | Days have to be applied in order: each one's previous close is what adjusts the days before it. Prices adjusted for a split may come out one paisa different | A first and a last day |
| 2026-12-29 | When fetching days again fails, it is dropped and nothing changes, while a full rebuild waits and goes on later | The published data is usable as it is, and waiting for one exchange would keep new days from the app | Wait, like a rebuild |
| 2026-12-29 | Each source's last success is one row in `source_status`, written after every run. A source that has nothing out yet is left as it was | The run history shows runs, not which source failed, and is cut after 180 days | Work it out from the run history |
| 2026-12-26 | The config is edited through settings forms; the YAML editor is gone. It is still stored as one YAML document, and the server still accepts one | Asked for by the owner: raw text is easy to get wrong on a phone. The storage and history did not need to change | Keep the editor as an advanced option; store JSON |
| 2026-12-26 | The app writes what a save changed into its history | Replaces the typed note and the raw view of a version, so there is still something to choose by when restoring | A typed note; showing the old document |
| 2026-12-25 | One `/api/jobs` endpoint for the cron, Run now and the history; `/api/data/ingest` is gone | A new job needs no new function, and the Hobby plan allows 12 (10 used) | One function per job |
| 2026-12-25 | The nightly run accepts only the cron secret, and everything else only the sign-in | Each key opens one thing | Either key for both, as before |
| 2026-12-25 | A long run stays one row in `job_runs` and is continued by the next plain run | The history shows runs, not calls | A row per call |
| 2026-12-25 | `job_runs` has an extra column, `touched_at`, and rows are kept 180 days | Tells a run whose function was killed from one still working, so it never blocks the next | A fixed time limit from the start |
| 2026-12-25 | Jobs run without a history when the private database does not answer | An outage there must not stop market data | Fail the run |
| 2026-12-25 | The catch-up on opening the app goes through the same runner | It cannot collide with the nightly run, and shows in the history | Leave it outside |
| 2026-12-25 | Run now asks the server whether a repeat is needed, instead of the app keeping its own countdown | One place for the rule, and the reply says how long to wait | Keep the countdown on the buttons |
| 2026-12-25 | Position sizing is part of the config, saved with a button | One place for tunable values, with history. Saving on every keystroke would make a version each time | A separate settings table |
| 2026-12-25 | The server parses and checks YAML; the app only receives checked values | Keeps the YAML library out of the download, and an invalid version can never be saved | Check in the browser too |
| 2026-12-25 | A config save names the version it started from, and is refused if another device saved since | Nothing is overwritten unseen | Last save wins |
| 2026-12-24 | Cron time stays in `vercel.json`; config picks which jobs run | Vercel cron times are fixed at deploy | Adopt Schedules now |
| 2026-12-24 | Jobs fall back to built-in config when the private database is unreachable, and flag the run | A database outage must not stop market data | Fail the job |

## Sign-in, sharing and backup

| Date | Choice | Why | Alternatives |
| --- | --- | --- | --- |
| 2026-12-30 | Signing out needs the server. Without it you stay signed in, are told so, and nothing is removed | Only the server can remove the sign-in cookie, so the next sync would bring the holdings back | Clear the device anyway |
| 2026-12-29 | The 6-digit code comes from an authenticator app (TOTP). Its key is the environment variable `TOTP_SECRET`, and it is part of what signs the cookie | No extra service or table, and turning it on ends every older session. Without it the server refuses holdings | Codes by e-mail; passkeys |
| 2026-12-29 | Holdings are not in the backup file, and leave the device when signing out | A backup is a plain file that is easily left in a downloads folder | Include them |
| 2026-12-25 | Watchlist and scanner changes are saved on the device, queued, then sent; the server applies them in the order they arrive | Works offline and stays simple. For one person, last to arrive wins is enough | Merge by time stamp, which trusts every device's clock; a sync library |
| 2026-12-25 | Each sync returns the whole watchlist and all scanners | A few KB, and removals need no markers | Send only differences |
| 2026-12-25 | Starring the same stock on two devices keeps both notes | Joining up devices must not lose anything | Newest note wins |
| 2026-12-25 | The first device to connect brings its position sizing; on later ones the shared config replaces theirs | One device has to be the starting point | Ask on each device |
| 2026-12-25 | The cron secret does not open private data | It is for running jobs; a leaked one should not expose anything personal | One check for all endpoints |
| 2026-12-25 | Development uses a local SQLite file for private data | Real private data never reaches a development run, and no account is needed to work on the app | A second Turso database |
| 2026-12-24 | Private database: Turso | Free tier has 5 GB, 10M row writes a month and 1-day restore | Supabase: 500 MB, no backups, pauses after a week idle |
| 2026-12-24 | A backup import is all or nothing | A half-applied file is harder to notice than a refused one | Skip bad rows |
| 2026-12-24 | The watchlist table has a `source` column | The app already shows which scanner a stock came from | Drop it |

## Market data

| Date | Choice | Why | Alternatives |
| --- | --- | --- | --- |
| 2026-12-31 | The calendar job compares NSE's holiday list with the one in the code every night and only warns. No `trading_calendar` table | Chosen by the owner. The list changes a few times a year, and a misread file must not make the app take a trading day for a holiday. Until it is corrected a sudden holiday is wrong in the app, but prices are safe: files of past holidays are still asked for | Store the list and use it by itself, as the plan said |
| 2026-12-31 | NSE index levels come from NSE's own daily file, added to the published bars one session at a time. Upstox is asked only for past bars, the BSE indices and days that file lacks | On 23, 24, 28 and 29 Dec both gave the same prices for all seven indices, and NSE had 30 Dec while Upstox did not. If Upstox closes, the NSE indices go on | Read a year of NSE files for the past bars |
| 2026-12-31 | A session no source has stops an index there until it is found | A bar after a gap would hide the missing day for good | Go on and leave the gap |
| 2026-12-30 | Market data on the device is kept as blocks of numbers, and a stock's lists are made when first used | Reading plain lists froze an imitated phone for over half a second at every start. A chart now opens in about 1.1 instead of 1.4 to 1.8 seconds | A store for each stock; reading it in a worker |
| 2026-12-30 | A copy saved in the old form is converted once, not downloaded again | It is 6 MB for each exchange | Download again |
| 2026-12-29 | Each exchange has a history and a last day of its own. When one file is late or broken, the other is published, and the late one catches up in order. A file that never comes is given up on after 5 days (`market.waitDays`), and the run says so | A BSE outage used to freeze NSE too. Filling a hole in shared dates later would make the next day look like a split | Publish both or neither; fill the day in afterwards |
| 2026-12-29 | An industry list that fails is a warning on the run, and its companies keep their industry | It used to be skipped without a word | Fail the refresh |
| 2026-12-29 | Delivery is stored as a whole percent, for NSE only | Adds about 0.6 MB to the NSE download, against 1.0 MB with a decimal (estimated on made-up values). BSE's daily file has no delivery figure | One decimal; BSE's separate delivery file |
| 2026-12-29 | Stocks that no longer trade enough stay in history as inactive, in a file of their own that only the server reads. They are still updated every day | Backtests need to see them, and prices after they were dropped; phones should not download them. About 25 more uploads a month | Flag them inside the files the app downloads; stop updating them |
| 2026-12-29 | An inactive stock is removed once no day in the stored year was good enough to be admitted | By then nothing is left from when it was active, and the file would only grow | Keep it for ever |
| 2026-12-29 | Average turnover counts sessions without a trade as zero, from the stock's first stored day. A stock is active at the lower floor over the whole history, or at the higher one over the last 20 sessions (`market.recentSessions`) | Averaging only traded days flattered stocks that rarely trade. The second test lets a stock that wakes up return without waiting for its yearly average | One average only |
| 2026-12-29 | A market copy saved by an older app version is downloaded again | An older version adds days without delivery, which would shift the figures to the wrong dates unnoticed | Try to repair it |
| 2026-12-29 | The ingest asks for nothing on a holiday, but still asks for the files of a past one | Exchanges sometimes move a holiday. Days are added in order, so one left out by mistake could not be added later. It costs two requests | Trust the list fully |
| 2026-12-29 | On a holiday the nightly run still happens and is recorded as "The market is closed today" | It also catches up a missed day and late indices. The plan says "no run" | Skip the run |
| 2026-12-27 | Sectors come from the official Nifty Total Market, Microcap 250 and IPO lists, by ISIN; the rest show as unknown | Same method as before, with 869 companies instead of 751 | A community list on GitHub with about 92% of NSE main-board stocks, collected by working around NSE's bot protection |
| 2026-12-27 | Market files keep only liquid stocks (about 2,400 per exchange). From Phase 4, a holding outside them is priced separately and stored with the private data | Chosen by the owner. Thinly traded stocks give false signals and stops that may not fill, and more stocks make every download bigger. Adding a holding to a public file could reveal what is owned | Every listed stock |
| 2026-12-26 | Nifty 50, Nifty 500 and BSE 500 cannot be removed from the indices | Stocks are compared with them | Allow it and lose relative strength |
| 2026-12-25 | The liquidity floors are applied by the ingest only | Devices would need the config of every past day to get the same result | Apply on both sides |
| 2026-12-25 | Publish whatever index bars the source has, each shown with its own date | Bars that did not end on the exact day asked for were thrown away, so a late source or a holiday published nothing and the levels froze at 18 Dec | Keep waiting for the exact day |
| 2026-12-25 | Replaced data files stay for at least 2 hours before a later run deletes them | A cached manifest up to 65 minutes old still points at them | Shorten the manifest cache, which costs more function calls |

## Splits and bonuses

| Date | Choice | Why | Alternatives |
| --- | --- | --- | --- |
| 2027-01-01 | NSE's older wordings are read too, such as "Fv Split Rs.10/- To Rs.2/". Bonus debentures and preference shares are not taken for shares | 161 splits and bonuses since 2005 were not read, SBI's of 2014 among them | Leave them to the previous close, which did not move on those days for many |
| 2027-01-01 | NSE's lists for SME companies and for funds are read too (`index=sme` and `index=mf`) | The list for shares has neither, so about 25 SME and ETF splits showed as falls of up to 99% | The list for shares only |
| 2027-01-01 | A demerger without terms takes its factor from that day's opening price, when the previous close did not move and trading opened lower. It is reported | NSE gives no terms and leaves the previous close as it was: India Glycols showed a fall of 79%. What is left of the company is priced in an auction that morning. The day's own market move before the open ends up in the factor | Leave the fall; enter each factor by hand |
| 2027-01-01 | A rights issue still gives no factor, and is reported | The opening price would count an ordinary fall as part of it | Work it out from the terms, which needs the price of the new shares |
| 2026-12-31 | A split or bonus is offered on each holding and open trade, and applied only when you agree | Whether your numbers already count it cannot always be known, and a wrong change would double the shares | Apply it by itself |
| 2026-12-31 | A split is an entry of its own (`side: split`, `quantity` for every `per`), a bonus is free shares dated the ex-date | Dates and cost stay as tax needs them, sales from before keep their numbers, and removing the entry undoes it | Rewrite the earlier entries |
| 2026-12-31 | "Already held" entries and imports count as of the day they were made, whatever date is given for the purchase | They are the number the broker shows that day, so a split before it is already in them | Go by the purchase date |
| 2026-12-31 | On a trade, the shares, stop, targets and earlier sales change together, and 1 R stays | The money at risk did not change. Until you answer, it raises no stop or target alert, as those are for the old shares | Work it out each time from the events |
| 2026-12-31 | Published prices stay as the exchange gave them, with split and bonus factors beside them; the app adjusts | One wrong factor can be corrected without the old prices, nothing drifts, and the real prices can be shown | Publish both raw and adjusted prices (twice the download) |
| 2026-12-31 | NSE's list decides, and the previous close only where the list has nothing | NSE left SBCL's previous close at ₹1,165.40 on its bonus day, 24 Dec 2026, so the app showed a fall of 66.9% instead of 0.8% | Previous close alone |
| 2026-12-31 | BSE stocks take NSE's list, matched by the first nine characters of the ISIN | BSE refused the download of its list. The last characters of an ISIN change with a split | Wait for BSE's list; companies on BSE alone still depend on the previous close |
| 2026-12-31 | Without the list, prices are published anyway and checked again at the next run | Late prices for the whole market would be worse than one stock wrong for a day | Hold the day back |
| 2026-12-31 | The chart is adjusted, with a mark and a sentence for each event. "Prices as traded" is a button only on stocks that have one, and is not remembered | It is seldom needed, and indicators are wrong over a jump. Plans, scans and holdings always use adjusted prices | A setting for all charts |
| 2026-12-29 | A factor is a fraction from the event's own terms (a 2:1 bonus is 1/3). Without listed terms it comes from the previous close | The previous close is rounded, so its ratio is slightly off | Always the previous close |
| 2026-12-29 | When the exchange's list and the previous close disagree, the one nearer to where trading opened is used, and it is reported | Either can be wrong: SBCL's previous close ignored its bonus, and a listed event can be put off. Small bonuses can still be judged wrongly, which is why each is reported | Always trust the list; always trust the previous close |

## Older prices

| Date | Choice | Why | Alternatives |
| --- | --- | --- | --- |
| 2027-01-01 | A part of the archive is only begun with 120 seconds left, or at the start of a call | A part takes about 90 seconds on Vercel, against 8 on the home PC. One begun late ran past the limit of 300 seconds (HTTP 504) and was lost | Smaller parts, which read all years more often and use more of the monthly data transfer |
| 2027-01-01 | Stored files are looked up by name, with 30 seconds and three tries for each. They are never listed | A read without a time limit could hold a job until Vercel ends it, and a list before each read also counted as an advanced operation: about 220 for building both exchanges | A list for each read |
| 2027-01-01 | An archive half built under other rules is begun again, and the list of splits is read again | Otherwise it would be a mix of both | Finish it, then build it again |
| 2026-12-31 | The older-prices job also gets the index levels back to 2005, from Upstox in pieces of at most ten years | The market mood of each day needs them, and Upstox gives no more in one request | A file of index levels by hand |
| 2026-12-31 | A chart gets a stock's older years only when it is pulled back to its first bars or a longer stretch is tapped. The last 40 stocks stay on the device | It is about 1.5 MB a stock, too much to load with every page | Load them with the page |
| 2026-12-31 | Only the chart uses the older years. Plans and scans still work on the published year | They need no more, and scanning stays fast | Use them everywhere |
| 2026-12-31 | Older years go in front of the shared end-of-day prices only, not of a broker's | A broker adjusts its bars in its own way, so a false jump could show where they meet | Join them anyway |
| 2026-12-31 | When the archive ends before a stock's first published bar, the chart does not join them and says why | A split in between would be missing, and all older prices wrong | Show a hole |
| 2026-12-31 | The app finds the archive through a small index file with a fixed name beside the market files | The nightly job writes the manifest over several minutes, so a second writer could undo its work | A field in the manifest |
| 2026-12-31 | Older prices are a job of their own, with files of their own under `data/older/`. The nightly job does not touch them | A fault in it cannot harm the prices the app shows | Put them in the manifest |
| 2026-12-31 | The daily files are first kept as one raw file per exchange and year, and the shards are built from those | A new rule, a better list of splits or another number of shards needs no second download of thousands of files. It costs about 150 MB of the 1 GB | Write the shards directly |
| 2026-12-31 | Newest year first, three days at a time per exchange, weekends included | Ten years are there long before 2005 is. There have been sessions on weekends, and the calendar knows only 2026 and 2027 | Oldest first; one day at a time |
| 2026-12-31 | 64 shards per exchange instead of the planned 32 | Measured with made-up prices on the real 2015 files: with 32, one is about 3 MB, too slow for a chart in 2 s on 4G. It costs 64 more uploads a build | 32; packing prices as differences saves only about a quarter more |
| 2026-12-31 | Companies are told apart by ISIN. Without one, a symbol stays the same company unless it was away for over 400 days and came back at another price. The earlier one is then kept as `SYMBOL@year` | The files of about 2005 to 2010, and all older ones of BSE, have no ISIN | Leave such rows out |
| 2026-12-31 | When at least a quarter of all previous closes differ from the last ones, a day is taken to be missing: they are no events, and the job names the day | Otherwise every stock would get a false split of a percent or two | Look for the missing file by hand |
| 2026-12-31 | Three unusable files in a row, or 15 days without any, stop that exchange with a message. The beginning is only believed when a later day can still be read | BSE answers with a web page both for a missing day and when something is wrong | Go on, and leave holes |
| 2026-12-31 | NSE's old files keep funds and shares with other voting rights | The present files have them, so an ETF's chart would have a hole from about 2011 to 2019 | Companies only |
| 2026-12-31 | The old daily files are read up to 31 Dec 2019 (NSE) and 31 Dec 2023 (BSE), the present ones after that | Both kinds were found around those days, so nothing is missed, and the present ones have more in them | Try one and then the other for each day: twice the requests |
| 2026-12-31 | Old rows without an ISIN are passed on as they are, funds included | A fund cannot be told from a share by its name for certain. Matching to companies decides, in the backfill | Leave out names with ETF or BEES, which misses some |
| 2026-12-31 | The zip files are opened with Node's own functions | They hold one plain file each, and the size and checksum are verified | A package |

## Scans, surveillance and price limits

| Date | Choice | Why | Alternatives |
| --- | --- | --- | --- |
| 2026-12-31 | A stock is marked as at its limit when the day's high or low is exactly a limit price, and the close is within 0.1% of it | Checked with NSE's list of 30 Dec 2026: 43 of 52 found instead of 35, with 2 wrong as before. Some shares still move in 5-paise steps, and the close is an average of the last half hour. A wider 0.5% finds 4 more and is wrong 9 times. One day only, so not tuned further | Download NSE's list every night; it covers NSE only |
| 2026-12-31 | The surveillance list is a published file of its own, by NSE symbol and ISIN, not part of the price history | It can come out after the prices, and this needs no rebuild and no second change to a day already published. It is one small upload a day | A field on each stock's day |
| 2026-12-31 | Only the newest surveillance list is kept | The app only needs today's status. Backtests do not use it, as today's list says nothing about the past. NSE keeps the old files if they are wanted later | A history per stock |
| 2026-12-31 | ESM counts as surveillance, besides ASM and GSM | It is in the same file and warns of the same risk. On 24 Dec it added 19 of about 1,750 actively traded main-board stocks | ASM and GSM only, as the plan says |
| 2026-12-31 | Scans leave out stocks under surveillance unless a setting includes them | Those with unknown status are already left out, and it would be odd to show the ones known to be watched | Show them with a mark |
| 2026-12-31 | When no surveillance list can be read at all, scans leave nothing out for it and say so | Every stock would be unknown, so no scan would find anything | Refuse to scan |
| 2026-12-31 | Without the day's list, opening the app asks for it from 19:30 IST, at most once an hour | The nightly run is at 20:00, and the list came out at 19:40 and 19:55 on the days checked. It may not come at all, so it is not asked for as often as prices | A second scheduled run |
| 2026-12-29 | Stocks that look stuck at a price limit stay in scans, marked, unless told otherwise. Texts say "looks" | It is worked out from the day's prices, so it can be wrong by chance | NSE's file of price bands |
| 2026-12-29 | SME and trade-for-trade come from the series (NSE: BE, SM, ST) and the group (BSE: T, XT, Z, M, MS, MT) in the daily files, stored as the days on which they changed | Point in time for backtests, at almost no size. The codes are from published guides, except that BSE's MS is taken as SME | A value for every day; only today's status |
| 2026-12-29 | NSE's BZ and SZ series stay out | They are for companies that break the listing rules, and were not kept before | Keep them, marked |
| 2026-12-29 | Trade-for-trade stocks stay in scans, marked, with a setting to leave them out | They were in scans before, and can be held for days like any other. The plan leaves the choice open until Phase 9 | Leave them out unless asked for |
| 2026-12-29 | A setting for all scans adds to what a scanner asks for; it never overrides it | One rule for built-in scanners and your own | Copy the setting into each scanner |
| 2026-12-29 | Lot sizes are known for BSE's SME stocks only. For an NSE one the page says to check it with the broker | NSE's daily file has none, and the source is still open | Guess from past volumes |
| 2026-12-27 | Scans leave out stocks whose ASM/GSM status is unknown, with a setting to include them | Chosen by the owner. A scan result should not look safe when it could not be checked. About 44 BSE-only stocks, besides SME | Include them with a warning |
| 2026-12-27 | SME stocks are kept on both exchanges, marked SME, and left out of scans unless switched on | The owner wants them included and marked. Until now they were kept on BSE and dropped on NSE. They trade in fixed lots, often thinly, so they should not appear among ordinary scan results unasked | Leave them out; scan them like any other stock |
| 2026-12-27 | ASM and GSM status comes from NSE's daily surveillance file and is applied to BSE by ISIN. A stock listed only on BSE shows "unknown" | The file had all 1,827 liquid NSE stocks on 24 Dec, and all 852 liquid BSE shares that are also on NSE. That a flag on NSE also holds on BSE is an assumption. BSE's own page refuses automated requests | A broker's copy of the BSE list; treating unknown as clear |

## ETFs

| Date | Choice | Why | Alternatives |
| --- | --- | --- | --- |
| 2026-12-31 | An ETF has its own page and a section under Markets, and no swing plan | Asked for by the owner. A fund is a basket: what it follows, how easily it trades and its price against its real worth matter, not a company's setup | Show the same page with a warning |
| 2027-01-01 | What a fund follows is worked out from its symbol or name with a list of words in config. The words were checked against NSE's ETF list of that day. Unknown ones are listed under Others, not guessed | A wrong one can be corrected without new code, and it needs no extra source each night. 41 funds were under Others before, 1 after (NIFTYJBLK, where NSE only says INDEX) | Read NSE's ETF list every night |
| 2027-01-01 | A saved copy of the earlier built-in word list is replaced by the new one. A list you changed is left alone | Saved settings hold a full copy, so the new words would never have reached them | Ask you to reset the setting |
| 2026-12-31 | The page shows no iNAV, yearly cost or tracking, and says so | There is no source yet. Returns of funds that follow the same stand in for cost and tracking | Leave it out in silence |
| 2026-12-31 | Funds stay in the NSE market data and are left out of every scan, with no setting for it | Holdings and the weekly metals buy need their prices; swing setups are meant for companies | Drop them from the data |

## Live prices

| Date | Choice | Why | Alternatives |
| --- | --- | --- | --- |
| 2026-12-30 | Holdings and open trades join the live feed on top of the shared end-of-day candles | It costs no request for most stocks, so a long list of holdings starts at once and stays within the broker's limits | Ask the broker for a year of candles of each, as for the watchlist |
| 2026-12-30 | The broker is asked for candles of a holding only when the shared ones are missing or a day behind | The day's change must be measured from the last close. It also prices holdings too small to be in the market data | Show no change; use the previous close in the quote |
| 2026-12-30 | They count as opened stocks, not as watchlist stocks | The watchlist and the scans on it stay what you chose | Add holdings to the watchlist |
| 2027-01-01 | The market is "closing" from 15:30 to 15:45, and a daily bar is final at 15:45 | NSE's page of the closing auction: 15:30 to 15:40, ending at a random moment from 15:38, for stocks with futures and options. Five minutes for its prices to arrive. The 15:15 to 15:35 used before came from broker and news pages | Final at 15:40, maybe before the auction's price is in |
| 2026-12-29 | Silence means stale only from 09:15 to 15:30. A dropped connection means stale at any time while live prices run | In the closing auction a stock may not trade for minutes | One rule all day |
| 2026-12-29 | A source that is polled is stale after two missed turns, if that is longer than `live.staleSec` | FYERS is asked once a minute, so 30 seconds of silence is normal there | Poll FYERS more often |
| 2026-12-29 | Live prices stop when the app is not visible, and connect anew on return | Saves battery and data. The first price brings the whole day's open, high, low and volume, so nothing is missed | Keep the connection for a while |

## Charts

| Date | Choice | Why | Alternatives |
| --- | --- | --- | --- |
| 2026-12-30 | Opened on a stock, the chart's code loads while the prices are read | It used to wait for them | Put it in the main file |
| 2026-12-30 | The app stays one main file | Two thirds of it are libraries every page needs, and all screens are within their targets. Loading the chart's code ahead on other pages made no clear difference | Load each page when it is opened |
| 2026-12-29 | A stock page the app opens on reads the saved prices before it asks the network, and is brought up to date afterwards. Opened stocks take over new end-of-day data by themselves | It waited for the index list first, about half a second on 4G, although the prices were on the device | Keep waiting; keep a small copy of the last stock |
| 2026-12-29 | Ranges are written "1 mo", "1 yr", and only those that fit the history are offered | "1M" and "1D" are candle sizes in the row below. Longer ones appear by themselves once there are more years | A fixed row |
| 2026-12-29 | On the chart, an up or down swipe scrolls the page; sideways and pinching move the chart; press and hold points at a bar until let go | A chart as tall as the screen would otherwise trap the page | The chart takes every touch |
| 2026-12-29 | A chart layout holds the indicators and the timeframe, and is shared like scanners: saved on the device, then synced | Works offline, and reuses what the watchlist and scanners have. Screen size, zoom and prices are not part of it | Indicators only; saving straight to the server |
| 2026-12-29 | A stock with a layout of its own opens with it, and changes made there last until the page is left. Everywhere else a change carries over to the next stock, as before | "Only this stock" would mean little if it had to be picked each time | Always pick by hand; remember a setup for every stock |
| 2026-12-29 | Saving under a name that exists for the same stocks replaces that layout, and the button says so | No separate edit or rename to learn | Refuse the name; keep two with one name |
| 2026-12-29 | SMA and EMA are one chart study each, with a period, and can be on the chart several times. The old switches (SMA 20, 50, 200, EMA 20) are carried over once from each device | The add menu and form can then be built from what an indicator declares | A switch for every period |
| 2026-12-29 | The chips under the chart show the values, and follow the bar being pointed at | One place for the name, colour and value of an indicator, off the candles | A legend drawn over the chart |
| 2026-12-29 | An indicator that cannot be drawn on a chart stays in the list as "not shown", with the reason when tapped | It comes back by itself on another stock or timeframe, and an empty pane says nothing | Draw an empty pane; remove it |
| 2026-12-29 | MACD's three numbers can be changed in scanners too. The usual 12, 26, 9 are left out of a rule's name | The chart and scanners share the same fields | Changeable on the chart only |
| 2026-12-29 | Supertrend uses the app's Wilder ATR and starts on the upper side | The usual rule, so it matches other charts after the first bars | A separate ATR for it |
| 2026-12-25 | Plan lines are drawn only when there is a plan, and only entry, stop and targets | Lines on a stock with no setup read as a suggestion, and more labels covered the prices | Draw all levels, dotted, with a question mark |

## Screens and design

| Date | Choice | Why | Alternatives |
| --- | --- | --- | --- |
| 2027-01-02 | The checks of a trade are those of the day before you bought, with that day named | After a pullback or breakout the same checks fail for good reasons, which would read as "sell" | Today's checks; storing them with the trade (older trades would have none) |
| 2027-01-02 | On a stock you do not own, "Buy" is said only when such plans beat the index on past prices. Otherwise "Leave it, or try it on paper", with the plan below | Both strategies lost money in the test, so an order to buy would contradict the box under it | Always the plan first |
| 2027-01-02 | "Trim" counts what you sell as leaving your holdings, so it says more shares than the amount over the limit under In figures | It is then enough whether you reinvest the money or not | The amount over the limit, which is too little if you take the money out |
| 2027-01-02 | Trimming waits for a lower tax at most 90 days (`portfolio.taxWaitDays`) | One company being too large is a risk every day, and the tax saved is small beside a fall | Always waiting; never waiting |
| 2027-01-02 | The full chart is a page with its own address | Back, a reload and turning the phone work by themselves, and the stock's page loads without its code | A sheet over the page; all of it on the stock's page, as before |
| 2027-01-02 | The arrows replace the page instead of adding one, and follow the order of the list it was opened from | Back then leads to the list after any number of them | Each a step for Back |
| 2027-01-02 | An index is compared with its own 200-day average | It is the yardstick itself. The older closes are one small file | The Nifty 500; no comparison |
| 2027-01-02 | NSE and BSE share the Market page, side by side; another country gets a page of its own. A company on both is one row | Asked for by the owner: BSE was missing, and markets may be added. The exchanges list mostly the same companies, while a market has its own money and hours | A switch between NSE and BSE; one page for the whole world |
| 2027-01-01 | The next look and structure is Yardstick in the Sky colours: each thing against its yardstick, four lists, one kind of page. Provisionally approved. Its colours, font and parts are in the app since 2 Jan 2027; the structure follows step by step. Details in [design/yardstick.md](design/yardstick.md) | Chosen by the owner. The app had grown by features, and this one is built on how investors think | Proposed (the old look, rearranged), Signal, Agenda, Map; the colours grey-green, Plain, Plum, Blush, Night |
| 2027-01-02 | The app opens on Mine, and old addresses lead to the new pages | Your own money is the first question. The last lists hold what you look at less often | Opening where it was closed |
| 2027-01-02 | What the old Mine page had beside the list (paid, gains, sectors, accounts, how long held) is a page "In figures" under it | It is looked up, not decided on, and nothing may be lost in the redesign | On Mine below the rows; dropped |
| 2027-01-02 | On a quiet day the list of what you own is closed, and opens with one tap | As drawn. Looking at every stock with nothing to do invites doing something | Always open |
| 2027-01-02 | The comparison trusts entries from before the published year to be in today's shares, and does not wait for their splits | The app asks only about splits of that year, and the form says to enter older purchases so. Otherwise they would be left out for good | Asking about all splits since 2005 |
| 2027-01-02 | Older prices for the comparison are read only when 3Y or All is chosen | Each stock is a download of about 1 MB the first time; a year needs none | Reading them when Mine opens |
| 2027-01-02 | What needs you is always from real prices and real records, also while demo prices are shown | A stop on your money must never be hidden. Demo entries show only in Watching | Leaving the bar out beside demo prices, as Markets did |
| 2027-01-02 | Trades with real money are a page under Mine, those on paper one under Strategies | Paper trades are not your money | One page with a switch |
| 2027-01-02 | A stock page belongs to the list it was opened from; on a wide screen that list stays at its left | Back, the marked tab and the list beside it then agree. Three columns come with step 10 | Always the watchlist beside it |
| 2027-01-02 | The kinds of things to do are hooks in `src/ui/todo`, and their order in the list is their urgency | Each reads other stores, and a new one is one file and one line | One long function; an urgency number in the config |
| 2027-01-02 | The old screens lose their white cards at once; space divides, as in Yardstick | White cards on a page that is nearly white do not show, and the new screens have none | Keeping cards in the quiet colour until each screen is rebuilt: boxes inside boxes |
| 2027-01-02 | Messages, errors, "Remove" and the planned stop are in text colour; red is only for a stop that was hit | One meaning for red. An error says "Not saved" in bold instead | Red for errors too |
| 2027-01-02 | Tailwind's own colours, sizes, corners, shadows and weights are switched off, and a test lists any class outside ours | A class outside the list then does nothing, so it is seen at once | Only a rule in the docs |
| 2027-01-02 | Chart lines keep their names in saved layouts (`sky`, `orange`), but the colours are now a teal and a grey | Blue and orange mean ahead and behind; renaming would break saved layouts | New names, with a change to every stored layout |
| 2027-01-02 | Against the Nifty 500, each purchase is matched by itself: the same rupees, from the day bought to the day sold | The stocks add up to the total, and money you take out to spend is not held against you | The index keeps all money for good (a withdrawal then counts as falling behind); the index sells the same rupees (it can go below zero) |
| 2027-01-02 | Both percentages are of the money put in: worth on the first day, and new money since. A sale that buys again is not new money | Points and rupees can then never disagree about who is ahead, and for one purchase it is the gain you know | Time-weighted returns, which can say "ahead" when you made less |
| 2027-01-02 | "Left alone" takes new money in the proportions of the first day, and does not sell. Money from your sales counts as yours, without interest | It asks what changing things was worth | Ending its share with each sale, which hides the time money lay idle |
| 2027-01-02 | A company that came out of another is worth, before that, the part of the old price that left with it | Without it Tata Motors seems to lose 40% in a day, or its new company to appear from nothing | Starting the new company on its first trading day |
| 2027-01-01 | The redesign is built before Phases 7, 8 and the rest of 10, in ten steps that each leave a complete app | Those phases add screens that would be built twice, and real use can correct the design early | After all phases; a separate new app, changed over at once |
| 2027-01-01 | The yearly result of a strategy is written beside its rules, with the version it was made with (`tested` in `src/domain/trade.ts`) | The pages said the rules were untested after the test had shown a loss. Kept with the version, it cannot outlive a change of the rules | Read the last test from the server, which is not there offline or signed out |
| 2026-12-31 | A stock under surveillance, or that looks stuck at its upper limit, is not under "Needs you". Its line says why, and its plan and warnings stay on its page. SME stocks and those with unknown status still are | Chosen by the owner. Scans leave watched stocks out too, and at the upper limit there may be nobody to buy from | Refuse the plan itself |
| 2026-12-31 | The market summary (rising and falling, highs and lows, biggest moves) counts companies only | Asked for by the owner. Several funds on one index would count the same move many times | Leave funds out of the biggest moves only |
| 2026-12-30 | An index is kept in the same list as stocks, but is left out of everything that loads, prices or scans stocks | One list to look at and to share between devices. A broker or a scan would not know it | A list of its own |
| 2026-12-30 | A swipe removes at once and offers Undo for 8 seconds, which brings back the group and note | No question to answer each time, and a slip loses nothing | Ask first |
| 2026-12-30 | Followed indices show no level beside demo prices | Real and made-up prices must not be read together | Show them |
| 2026-12-26 | A stock's note has a Save button, and is also saved when the page or the app is left | It was saved without saying so. Forgetting the button must not lose a note | Save only with the button; save as you type |
| 2026-12-25 | Colours are CSS `light-dark()` tokens; the choice of light or dark is kept per device | One list of colours, and following the phone needs no code | A second set of dark classes; sharing the choice through the config |
| 2027-01-02 | Anek Latin, weights 400 and 600, is part of the build | No request to Google, so nothing extra to allow in the CSP, and it works offline. Why this font: [yardstick.md](design/yardstick.md#7-type) | Google Fonts; the variable file, which is larger than the two weights |
| 2026-12-25 | Sentences about the market and a plan come from fixed rules in `src/domain/words.ts`, with tests | The same data always reads the same | Write them inside the pages |
| 2026-12-25 | Checks and reasons use plain words; only the wording changed, not the rules | Every suggestion must be understandable on its own screen | Keep SMA50 > SMA200 |
| 2026-12-25 | A signal past its last valid day is called expired, not open | Old data must not look like something to act on | Show the state as computed |
| 2026-12-25 | An index older than the stock prices is named with its date in the headline | The headline is read first and must not pass for today | Only the amber date under it |
| 2026-12-25 | "Ltd." is left off company names on screen | Names fit on a phone. The rest of the name stays as the exchange writes it | Change capitals too, which would break names like ICICI |
| 2026-12-25 | The design files and the script that draws them live in `docs/design` | Design can continue from any computer | Only on the online canvas |
| 2026-12-25 | Light and dark, following the phone's setting | Chosen by the owner | One of the two |
| 2026-12-25 | The Shortlist's groups and notes stay. Markets gets a filter by group; the group and note are edited on the stock page | The plan moves the watchlist into Markets but does not mention them, and nothing already written should be lost | Drop the groups |

## Holdings and imports

| Date | Choice | Why | Alternatives |
| --- | --- | --- | --- |
| 2026-12-30 | "Nothing changed" is kept as one record for each account in a new private table, `checks` | In most weeks nothing is bought or sold, and without it the reminder would never go away | Hide it on this device only; add an empty entry |
| 2026-12-30 | The reminder is on Portfolio, for accounts kept by hand only. The days are in `portfolio.staleDays`, not the plan's `holdings.stale_days` | The plan asks for it there; one section holds all of the portfolio's warnings | Also for imported accounts, which are only as new as the last import |
| 2026-12-30 | An import says so when it would remove the past sales of a stock you had sold completely and hold again | Those sales are needed for the tax report. Keeping them beside an undated import would match them with the wrong shares | Remove them unsaid; keep both |
| 2026-12-30 | A pasted list is read strictly: a line with two possible meanings is left out and says why | A wrong number of shares or price would spoil the value, the limits and the tax without being noticed | Take the likeliest reading |
| 2026-12-30 | Stocks that are not in a pasted list stay, unless you say the list is the whole account | A pasted list is often a part of it. Breeze gives the whole account, so there they go | Always remove them |
| 2026-12-30 | A name must match a listed company in full; a part of it is asked about | HDFC could be several companies | Take the best search result |
| 2026-12-30 | An import keeps the exchange a company is already held on in that account, found by ISIN | Its NSE and BSE listings are the same shares and would count twice | NSE always |
| 2026-12-30 | The id of a pasted entry includes the account | The same stock in two accounts would replace each other | One id for each stock, as with Breeze |
| 2027-01-02 | The import takes purchase dates, sales and charges from ICICI's trade list, for each stock whose trades lead to exactly the shares held. The others keep one undated entry. Entries made by hand stay while the number of shares agrees | Checked with the owner's login: the list went back to the first purchase and explained 13 of 14 stocks. Trades that do not add up would give wrong dates | A file from ICICI's website; dates by hand |
| 2027-01-02 | Trades are not used for a stock when their average cost is over 2 times, or under half, the broker's own, except after a demerger | ICICI's `average_cost` turned out to be the total of a trade, so the first import saved costs that were too high | Trust the trades; only a note in the preview |
| 2027-01-02 | Stocks sold completely are imported too | Their gains belong in the tax report | Only what is held |
| 2027-01-02 | Demergers are a list in the config: date, ratio and the part of the cost that moves. The new shares keep the old purchase date. Tata Motors on 14 Oct 2025 is the first: 31.15% to the commercial vehicles company | No list gives the cost split, which each company announces. It was the one stock the trades did not explain. The law counts the time the old shares were held | Cost and date by hand |
| 2027-01-02 | The trade list is asked for a month at a time, in pieces of 10 days if a month fails, until three years have no trade | The limit is not written down, and the order list takes 10 days | One request for everything, which may leave trades out without saying so |
| 2027-01-02 | The trade list shares the address of the holdings (`/api/breeze/holdings?exchange=…`) | It would have been the 12th and last function the Hobby plan allows | A function of its own |
| 2026-12-30 | Two groups: long-term, which is the default, and swing | It is all the limits need. Gold and silver ETFs follow from the stock itself | Groups you name yourself |
| 2026-12-30 | A group belongs to a stock in one account, and is kept apart from its entries | An import replaces entries and would lose it. The same stock can be long-term in one account and a trade in another | A field on each entry; one group per stock |
| 2026-12-29 | One table of entries (bought, sold, already held) instead of the plan's accounts, holdings, lots and transactions. The rest is worked out from it | Nothing can disagree: two devices can add entries offline, and removing a wrong one puts everything right | The four tables |
| 2026-12-29 | An entry stores the total amount in whole paise, not the price of a share | An average such as 123.4567 would lose rupees on a large holding when rounded to paise | Price a share in paise |
| 2026-12-29 | Shares are sold oldest first | That is how gains are taxed in India, and it gives the lots Phase 5 needs | Average cost |
| 2026-12-29 | ICICI holdings come through Breeze, signed on the server with the Breeze secret key kept as `BREEZE_SECRET_KEY` in Vercel | Chosen by the owner. ICICI only gives holdings to signed requests. The key could also sign orders, so the server uses it for three fixed read requests only (holdings, their cost, and the trade list, added on 2027-01-02), never sends it out, and refuses without the 6-digit code | Type the key on each device; import a file |
| 2026-12-29 | An import is shown first and saved only after you confirm. Entries made by hand stay while the number of shares agrees | ICICI's holdings have no buy dates, and entries made by hand have them | Always replace the whole account |
| 2026-12-29 | A holding ICICI gives no average price for asks for one | Its documents do not show whether NSE shares always have one. A cost of 0 would show a false gain | Count it as 0 |
| 2026-12-29 | An importer is an optional part of a price source's registry entry, not a registry of its own | One broker can be read so far, and it needs that source's login | The `importers` registry now |
| 2026-12-29 | An undated entry can be given a date, and a later import keeps it while the shares and cost agree, unless the trades give the dates | The trades do not explain every stock, and tax needs dates | Remove and enter it again |

## Portfolio and tax

| Date | Choice | Why | Alternatives |
| --- | --- | --- | --- |
| 2026-12-31 | Funds on MSCI India are taxed like shares. A saved copy of the old word list is replaced while reading it; a list of your own stays | They hold Indian shares. Saved settings hold every built-in value, so a new one alone would not reach them. A foreign MSCI fund would now need its kind set by hand | Change the built-in list only |
| 2026-12-31 | A holding with a one-day move of 25% or more is checked for weakness when its prices are from the shared data. This replaces leaving it out | Those prices follow splits now, so the move is real. A broker's prices may not, so there it is still left out | Check all of them |
| 2026-12-30 | A long-term holding is weak when it closed below its 200-day average for 60 sessions in a row and is over 30% under its high, the plan's two tests together. One close above the average starts the count again | It is the "Trend" check of the holdings review, and needs prices only | Count 60 of the last so many sessions |
| 2026-12-30 | The warning does not suggest selling | Price alone cannot tell a bad business from a bad year. The review decides that with fundamentals | Say Trim or Exit |
| 2026-12-30 | The tax in "What if I sell?" is the year's estimate with the sale less the estimate without it | It then counts losses, the free part and sales in other accounts, with the same rules as the tax report | The rate times the gain |
| 2026-12-30 | Waiting is shown only when it lowers the tax, for the day with the least, at the same price, with the fall that would use up the saving | A saving in tax alone could make a falling stock look worth keeping | Always show the long-term day |
| 2026-12-30 | "What if I sell?" leaves the transaction tax out for funds, and uses the configured broker's charges for every account | Funds pay 0.001% or none. Only Upstox's rates are in the config, and the sheet says so | Ask for the charges |
| 2026-12-30 | On share funds the transaction tax is not taken out of the charges | It is 0.001% of a sale there, not 0.1% | A second rate in the config |
| 2026-12-30 | The warnings on large holdings are a share of the long-term holdings only, and leave out funds | The plan says so. Swing trades have limits of their own, and a fund is already spread out | Keep counting everything |
| 2026-12-29 | The day's change counts shares bought that day from what they cost, and shares still held only | Counting them from the close before would show a gain or loss that was never made. A sale's gain belongs in the tax report | Price against the close before for all |
| 2026-12-29 | Shares are long-term from the day after 12 full months (`tax.longTermMonths`) | The law says held for more than 12 months. One day late is safe; one day early costs tax | Exactly 12 months later |
| 2026-12-29 | Tax rates from the year 2025-26: shares 20% short-term, 12.5% long-term above ₹1.25 lakh; gold, silver and foreign funds 12.5% long-term, else as income; debt funds always as income; 4% cess | Several tax sites agree, and that Budget 2026 changed none of it. The text of the Act was not seen. Earlier years show gains only, as rates changed in the middle of 2024-25 | Rates for older years |
| 2026-12-29 | Losses are taken off before the ₹1.25 lakh that is free | Tax sites disagree. The Act frees long-term gains above the limit, and gains are what is left after losses | The free part first |
| 2026-12-29 | Shares bought and sold on one day are matched with each other first, and count as intraday income | They are never delivered, so the older shares stay | Oldest first always |
| 2026-12-29 | The transaction tax is worked out (`tax.sttPct`) and left out of the charges that are deducted | It may not be deducted, and brokers show one sum for all charges | Ask for it separately |
| 2026-12-29 | Funds are told apart by ISIN (INF) and words in their name, and can be set by hand on a sale | No free list of fund kinds is in the data. The choice is kept in the config | Ask for every fund |

## Gold and silver

| Date | Choice | Why | Alternatives |
| --- | --- | --- | --- |
| 2026-12-30 | The targets are gold 10% ± 3 and silver 5% ± 2 | Chosen by the owner | — |
| 2026-12-30 | They are worked out on the device when the page is opened, and nothing is stored | It needs no job, and is always up to date. The Saturday job comes with Phase 1 running | A job now |
| 2026-12-30 | What was bought since Monday is taken off the week's amount | Otherwise it would ask for the same purchase again the next day | Ask once, on Saturday |
| 2026-12-30 | Selling is suggested above the target plus 2 times the band (gold above 16%), back to the target | The plan says 2 times the band width, which could be read as 6 or 12 points. The smaller one warns sooner | 22% |
| 2026-12-30 | The share is of everything under Portfolio, swing trades too | The plan says of the total portfolio | Long-term holdings only |
| 2026-12-30 | The page tells you to compare with the iNAV yourself | There is no source for it yet, and leaving it out in silence would hide a real cost | Say nothing |

## Trade plans and limits

| Date | Choice | Why | Alternatives |
| --- | --- | --- | --- |
| 2026-12-30 | Two trades are the same bet when they share an industry, or when their daily moves match by 60% or more over 120 sessions | The industry is known for only part of the stocks and says little for some. Prices catch the rest, funds too | Industry only; prices only |
| 2026-12-30 | The same bet is a warning on the plan, not a refusal | The limits on open trades, risk and money already cap the loss. Two stocks of one industry can both be good trades | Refuse a second or third one |
| 2026-12-30 | The number of separate bets is 1 divided by the sum of weight times weight times match over all pairs, weighed by the money in each | The usual formula for equal swings. Opposite moves count as unrelated, so the number is never above the count of trades | Count industries |
| 2026-12-30 | A day's move of 25% or more is left out when prices are compared | Splits were not adjusted at the time, and one of them would hide a match | Wait for the split adjustment |
| 2026-12-30 | At most 10% of your money in swing trades at the same time (`limits.maxSwingPct`) | Chosen by the owner, at the low end of the plan's 10 to 20%, as no strategy is proven yet | 20% |
| 2026-12-30 | Your money is the long-term holdings at today's value plus the capital for swing trades. Trades count at cost | The app does not know bank balances or funds held elsewhere | A field for all your savings |
| 2026-12-30 | The cap is not checked without long-term holdings, and the plan says so | It would be 10% of the swing capital alone, and refuse nearly every trade | Refuse |
| 2026-12-30 | An open trade and a holding marked as swing in the same stock count once, the larger of the two | They are the same shares, kept in two places | Add them up |
| 2026-12-30 | The drawdown pause starts when all sales together are 10% of the capital (`limits.maxFallPct`) below their best, or below where they were at the last review | It follows money really made or lost, like the monthly limit | Count open trades too, which needs a daily value of the account |
| 2026-12-30 | A review is at least 100 characters, is kept with the trades and cannot be changed | Long enough to need a thought. The app cannot judge what it says | Any text; a list of questions |
| 2026-12-30 | The pullback's entry zone ends 2.5% above its 20-day average instead of 1%. The strategy is now version 2 | Chosen by the owner. The strategy accepts a close up to 2.5% above it, so with 1% many plans allowed no more than the last close. The 2-times rule still caps the price | Leave it; loosen the skip rule |
| 2026-12-30 | The most to pay is the highest price in the entry zone at which the plan still earns `sizing.minNetReward` after charges | It is the rule that would refuse the trade, so no new number to choose | A fixed percentage above the close |
| 2026-12-30 | Shares, charges and losses of an open entry are worked out at that price, not at the close. This replaces sizing at the entry | No price up to the limit can then lose more than the risk per trade. It buys fewer shares | Size at the close and accept more risk |
| 2026-12-30 | A breakout is skipped when it opens below the high it broke out of, a pullback when it opens below its stop | Below that high the breakout has failed. A pullback that opens a little lower has not | The lower end of the entry zone for both |
| 2026-12-30 | The loss on a jump assumes an opening as far below the stop as the stock's worst opening below its last close in 250 sessions (`sizing.gapDays`) | It comes from the stock itself, so there is no percentage to guess. Worse can happen | A fixed percentage; a number of ATRs |
| 2026-12-30 | The order note says to order after 09:15 | An order placed before the opening would also be filled on a day the skip rule rules out | Order the evening before |
| 2026-12-30 | An entry expires at the close of its last day, not the next morning | That evening there is no session left to buy in | Leave it |
| 2026-12-30 | The limits are 5 open trades, 2% at risk in all of them and 3% lost in a month (`limits`) | Chosen by the owner | — |
| 2026-12-30 | The limits count real-money trades only, and never stop you from recording a trade | Paper trades risk nothing. The journal must show what happened, also when it broke a rule | Count paper trades apart; refuse the record |
| 2026-12-30 | Risk in open trades is counted to the stop without charges, like the size of a plan | With charges, two trades at 1% each would never fit in 2% | With charges |
| 2026-12-30 | The month's loss is what was sold in the calendar month, after charges. Losses on open trades are not in it | They are covered by the limit on open risk, and may still come back | Count open losses too |
| 2026-12-30 | A plan that does not fit in the risk that is left is refused, not made smaller | The plan says refuse, and a smaller trade often fails on charges | Fewer shares, so that it fits |
| 2026-12-30 | When your trades are not known on a device, the limits are not checked and the plan says so | Before the 6-digit code is on there is no journal, and plans should still work | Refuse every trade |
| 2026-12-29 | Charges start with Upstox's rates, per broker and dated in the config. They replace the flat 0.3% | Chosen by the owner. On ₹10,000 the real cost is 0.9%, three times the old estimate. A trade before the first date gets the first rates | A percentage |
| 2026-12-29 | A plan must earn at least 2 times its loss after charges (`sizing.minNetReward`), measured on the second target | Chosen by the owner. The first target is 2 times the risk before charges, so it could never pass | Measure on the first; move the targets |
| 2026-12-29 | `sizing.roundTripCostPct` is gone, and is ignored where a saved config or backup still has it | Refusing it would put every saved setting back to the built-in one | Keep an unused setting |
| 2026-12-29 | The number of shares still comes from the loss without charges; the plan shows the charges beside it | Risk in open trades is counted the same way | Fewer shares, so the loss with charges fits the limit |

## Market mood

| Date | Choice | Why | Alternatives |
| --- | --- | --- | --- |
| 2026-12-29 | Risk-off is a close below the 200-day average. Risk-on needs the 50-day above the 200-day and not lower than 10 sessions ago. Anything else is Caution (`regime`) | The proposal's test, with "has turned down" made exact. Breadth and distance from the high are left out: one more number each, with nothing yet to show they help | Add them now |
| 2026-12-29 | The mood changes after 5 sessions in a row on the same side of it, and no further than all of them agree on | The plan leaves the number open. Risk-off and Caution days in turn would otherwise never end Risk-on | Five sessions of exactly the same mood |
| 2026-12-29 | An unknown mood refuses nothing, and the plan says it was not taken into account | It is missing only when the shared index file is; the plan itself still holds | Refuse every trade |

## Trade journal

| Date | Choice | Why | Alternatives |
| --- | --- | --- | --- |
| 2026-12-29 | A trade is one row (`trades`) with its sales inside it, stored as JSON like a layout, not the plan's columns. Results are worked out, never stored | Selling in parts needs a list, and nothing queries the columns. If two devices change one trade while offline, the later one counts | A column for each value; a table of sales |
| 2026-12-29 | 1 R is the loss at the stop with charges, fixed when the trade is entered (`riskPaise`) | A trade stopped at its stop is then exactly -1, as in the plan's 2-times rule, and later rates or settings do not change old results | Without charges, as many books do |
| 2026-12-29 | Trades are kept only where holdings may be: with the 6-digit code, not in the backup file, off the device at sign-out | They are as private | Treat them like the watchlist |
| 2026-12-29 | Ranges are 95%: Student's t for the average, Wilson for the share of wins | The usual ones, and they stay honest with few trades | No ranges until there are 30 trades |
| 2026-12-29 | The index is compared close to close over the days of each trade, for the same money, without charges. Trades outside its published days (about 400) are left out and counted | No extra data is needed. The long history of Phase 2 fills the gap | Store index levels in each trade |
| 2026-12-29 | A real trade is not added to the holdings by itself | An import from the broker would count it twice | Write both |

## Backtest

| Date | Choice | Why | Alternatives |
| --- | --- | --- | --- |
| 2026-12-31 | The test of all years runs as a job on the server, and the app shows its result. The test of the last year stays on the device | All years of all companies are far too much to load on a phone. The one on the device needs no sign-in and takes seconds | Only one of them; only on a laptop |
| 2026-12-31 | The long test works with the prices of each day. Between two splits it uses the shares of that time, and an open trade follows a split | With today's shares an old price can be a few paise, so minimum prices, whole shares and flat charges would all be wrong | Adjust everything to today |
| 2026-12-31 | The long test uses today's charges, capital and rules for all years | It answers whether this plan is worth following now. The rates of each year are not collected | The charges of each year |
| 2026-12-31 | A call finishes one or more whole parts (all strategies together, then each alone), and the next call does the rest | A Vercel function stops at five minutes. Signals are found again in each call, which is simpler than storing them | Store the signals; one part per year |
| 2026-12-30 | The backtest leaves out the cap on swing trades | What you held at that time is not known | Assume an amount |
| 2026-12-30 | Where daily bars leave a doubt, the test takes the worse case: the stop before the target, a target only when the price goes past it, no fill on a day with a single price | A test that flatters is worse than none | The middle of the day's range |
| 2026-12-30 | An evening's orders take up room and cash at once, also when they are not filled the next day | That evening you cannot know which will be filled | Choose the next morning, knowing the openings |
| 2026-12-30 | In the test, half is sold at the first target (`backtest.firstTargetPct`), and what is left after 20 sessions (breakout) or 10 (pullback) is sold at the next opening | The plans give two targets and a usual holding time, but no rule for either. These are the simplest that fit them | All at the first target; a trailing stop |
| 2026-12-30 | The drawdown pause is left out of the test | It ends with a review you write, which a test cannot do | Stop for good at 10%; a fixed pause |
| 2026-12-30 | A result with any doubt is headed "Not proven": under 3 years, under 50 trades, a loss, a gain that hangs on 5 trades or on small changes, a loss in the latest 30%, or no better than the index | Today it covers a few months of one market, on stocks that still exist | Show the figures alone |
| 2026-12-30 | The explanation of a check is made when it is read, and charges are rounded without going through text | A test of 1,500 stocks took three times as long and froze the page for 7 seconds at the end. The results are the same to the last figure | A web worker |
