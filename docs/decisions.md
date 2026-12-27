# Decisions

Choices made while building Advofin, newest first. The plan itself is [spec-v2.md](spec-v2.md).

| Date | Choice | Why | Alternatives |
| --- | --- | --- | --- |
| 2026-12-27 | Scans leave out stocks whose ASM/GSM status is unknown, with a setting to include them | Chosen by the owner. A scan result should not look safe when it could not be checked. About 44 BSE-only stocks, besides SME | Include them with a warning |
| 2026-12-27 | SME stocks are kept on both exchanges, marked SME, and left out of scans unless switched on | The owner wants them included and marked. Until now they were kept on BSE and dropped on NSE. They trade in fixed lots, often thinly, so they should not appear among ordinary scan results unasked | Leave them out; scan them like any other stock |
| 2026-12-27 | ASM and GSM status comes from NSE's daily surveillance file and is applied to BSE by ISIN. A stock listed only on BSE shows "unknown" | The file had all 1,827 liquid NSE stocks on 24 Dec, and all 852 liquid BSE shares that are also on NSE. That a flag on NSE also holds on BSE is an assumption. BSE's own page refuses automated requests | A broker's copy of the BSE list; treating unknown as clear |
| 2026-12-27 | Sectors come from the official Nifty Total Market, Microcap 250 and IPO lists, by ISIN; the rest show as unknown | Same method as before, with 869 companies instead of 751 | A community list on GitHub with about 92% of NSE main-board stocks, collected by working around NSE's bot protection |
| 2026-12-27 | Market files keep only liquid stocks (about 2,400 per exchange). From Phase 4, a holding outside them is priced separately and stored with the private data | Chosen by the owner. Thinly traded stocks give false signals and stops that may not fill, and more stocks make every download bigger. Adding a holding to a public file could reveal what is owned | Every listed stock |
| 2026-12-26 | The config is edited through settings forms; the YAML editor is gone. It is still stored as one YAML document, and the server still accepts one | Asked for by the owner: raw text is easy to get wrong on a phone. The storage and history did not need to change | Keep the editor as an advanced option; store JSON |
| 2026-12-26 | The app writes what a save changed into its history | Replaces the typed note and the raw view of a version, so there is still something to choose by when restoring | A typed note; showing the old document |
| 2026-12-26 | Nifty 50, Nifty 500 and BSE 500 cannot be removed from the indices | Stocks are compared with them | Allow it and lose relative strength |
| 2026-12-26 | A stock's note has a Save button, and is also saved when the page or the app is left | It was saved without saying so. Forgetting the button must not lose a note | Save only with the button; save as you type |
| 2026-12-26 | The content security policy is enforced on the branch now, after a clean run of the production build under it on this computer; the owner checks the preview before merging | The preview shows any problem before the live app has it | Keep reporting only until a deployed copy has been checked |
| 2026-12-26 | `typeRoots` is set in `app/tsconfig.json` | With TypeScript 7, Vercel compiles `api/` from a temporary config outside the project, where the names in `types` cannot be found; every function logged three errors | Ignore them (the output is the same, but real errors would be hidden); downgrade TypeScript |
| 2026-12-26 | `vite preview` sends the headers of `vercel.json` | The policy can be tried before every deployment | Check only on Vercel |
| 2026-12-26 | Zod runs without building code from text (`src/noEval.ts`) | The policy forbids it, and every start reported a violation. Checking data is slightly slower | Allow `unsafe-eval` |
| 2026-12-26 | A test compares the hosts named in the code with the policy | A new data source would otherwise work in dev and be blocked once deployed | Remember to do it |
| 2026-12-25 | Addresses are `markets`, `stock/<id>`, `swing` and `more/<section>`; the old ones redirect | A reload or a bookmark opens the same stock, and Back works everywhere | Keep the chosen stock only in memory, as before |
| 2026-12-25 | On a wide screen Markets and the stock page are one view: list left, stock right | The list keeps its place while you go through stocks | The phone pages, only wider |
| 2026-12-25 | Colours are CSS `light-dark()` tokens; the choice of light or dark is kept per device | One list of colours, and following the phone needs no code | A second set of dark classes; sharing the choice through the config |
| 2026-12-25 | The Geist font is part of the build | No request to Google, so nothing extra to allow when the CSP is enforced, and it works offline | Google Fonts |
| 2026-12-25 | Sentences about the market and a plan come from fixed rules in `src/domain/words.ts`, with tests | The same data always reads the same | Write them inside the pages |
| 2026-12-25 | Checks and reasons use plain words; only the wording changed, not the rules | Every suggestion must be understandable on its own screen | Keep SMA50 > SMA200 |
| 2026-12-25 | A signal past its last valid day is called expired, not open | Old data must not look like something to act on | Show the state as computed |
| 2026-12-25 | Plan lines are drawn only when there is a plan, and only entry, stop and targets | Lines on a stock with no setup read as a suggestion, and more labels covered the prices | Draw all levels, dotted, with a question mark |
| 2026-12-25 | An index older than the stock prices is named with its date in the headline | The headline is read first and must not pass for today | Only the amber date under it |
| 2026-12-25 | "Ltd." is left off company names on screen | Names fit on a phone. The rest of the name stays as the exchange writes it | Change capitals too, which would break names like ICICI |
| 2026-12-25 | The device database and backup file keep the name `stock-analyzer` | Renaming would lose what devices hold and refuse old backups | Rename and migrate |
| 2026-12-25 | The look is "Mix": clean panels with no ruled lines, the plan as a sentence, change chips that get stronger with the move, and a quiet tinted card for a stock that needs you. Details in [design/README.md](design/README.md) | Chosen by the owner from six themes; a solid yellow block was too loud | Night, Briefing, Open, Tiles, Marigold |
| 2026-12-25 | The design files and the script that draws them live in `docs/design` | Design can continue from any computer | Only on the online canvas |
| 2026-12-25 | Light and dark, following the phone's setting | Chosen by the owner | One of the two |
| 2026-12-25 | The Shortlist's groups and notes stay. Markets gets a filter by group; the group and note are edited on the stock page | The plan moves the watchlist into Markets but does not mention them, and nothing already written should be lost | Drop the groups |
| 2026-12-25 | One `/api/jobs` endpoint for the cron, Run now and the history; `/api/data/ingest` is gone | A new job needs no new function, and the Hobby plan allows 12 (10 used) | One function per job |
| 2026-12-25 | The nightly run accepts only the cron secret, and everything else only the sign-in | Each key opens one thing | Either key for both, as before |
| 2026-12-25 | A long run stays one row in `job_runs` and is continued by the next plain run | The history shows runs, not calls | A row per call |
| 2026-12-25 | `job_runs` has an extra column, `touched_at`, and rows are kept 180 days | Tells a run whose function was killed from one still working, so it never blocks the next | A fixed time limit from the start |
| 2026-12-25 | Jobs run without a history when the private database does not answer | An outage there must not stop market data | Fail the run |
| 2026-12-25 | The catch-up on opening the app goes through the same runner | It cannot collide with the nightly run, and shows in the history | Leave it outside |
| 2026-12-25 | Run now asks the server whether a repeat is needed, instead of the app keeping its own countdown | One place for the rule, and the reply says how long to wait | Keep the countdown on the buttons |
| 2026-12-25 | Manual checks are collected in `docs/manual-checks.md` | They can be done in one sitting | List them in each step's report |
| 2026-12-25 | Config starts with three sections: position sizing, market data (liquidity floors, indices) and scanner defaults | These are the tunable values that exist today. Jobs join in the jobs step, the rest with their phase | Write every section of the plan now, unused |
| 2026-12-25 | Position sizing is part of the config, saved with a button | One place for tunable values, with history. Saving on every keystroke would make a version each time | A separate settings table |
| 2026-12-25 | The server parses and checks YAML; the app only receives checked values | Keeps the YAML library out of the download, and an invalid version can never be saved | Check in the browser too |
| 2026-12-25 | A config save names the version it started from, and is refused if another device saved since | Nothing is overwritten unseen | Last save wins |
| 2026-12-25 | Watchlist and scanner changes are saved on the device, queued, then sent; the server applies them in the order they arrive | Works offline and stays simple. For one person, last to arrive wins is enough | Merge by time stamp, which trusts every device's clock; a sync library |
| 2026-12-25 | Each sync returns the whole watchlist and all scanners | A few KB, and removals need no markers | Send only differences |
| 2026-12-25 | Starring the same stock on two devices keeps both notes | Joining up devices must not lose anything | Newest note wins |
| 2026-12-25 | The first device to connect brings its position sizing; on later ones the shared config replaces theirs | One device has to be the starting point | Ask on each device |
| 2026-12-25 | The liquidity floors are applied by the ingest only | Devices would need the config of every past day to get the same result | Apply on both sides |
| 2026-12-25 | The cron secret does not open private data | It is for running jobs; a leaked one should not expose anything personal | One check for all endpoints |
| 2026-12-25 | Development uses a local SQLite file for private data | Real private data never reaches a development run, and no account is needed to work on the app | A second Turso database |
| 2026-12-25 | A registry is a folder of modules. A small Vite plugin writes the folder's `index.ts`, which is committed and checked in CI | Adding one is then really one file, and the same list works in the browser and in Vercel functions, which later jobs need for indicators and scanners | `import.meta.glob` (works only inside Vite); a hand-kept list (a second file to change) |
| 2026-12-25 | An indicator module declares its scanner fields and its chart studies together | One file adds it to both places. Parameter forms and warm-up come in Phase 2 | Separate field and chart registries |
| 2026-12-25 | Fields, chart studies and presets keep their ids; broker logins keep their stored shape | Saved scanners, chart choices and logins carry over without a migration | Rename and migrate |
| 2026-12-25 | A broker's Settings form belongs to its provider and loads when first shown | A provider can be added without touching Settings, and the forms stay out of the first download | A generic form built from a field list |
| 2026-12-25 | End-of-day data is not a provider | It is the shared base everything falls back to, not a connection to choose, log in to or poll | A provider with most of the interface empty |
| 2026-12-25 | The ingest joins the jobs registry in the jobs step, using the same helper | Until job history and Run now exist, nothing would read the entry | Register it now, unused |
| 2026-12-25 | Publish whatever index bars the source has, each shown with its own date | Bars that did not end on the exact day asked for were thrown away, so a late source or a holiday published nothing and the levels froze at 18 Dec | Keep waiting for the exact day |
| 2026-12-25 | Replaced data files stay for at least 2 hours before a later run deletes them | A cached manifest up to 65 minutes old still points at them | Shorten the manifest cache, which costs more function calls |
| 2026-12-24 | State is one small store per area in `src/stores`, with actions as plain functions; `app.ts` holds the ones that span stores | Each store can be read and tested alone, and none imports `app.ts` | One store built from slices |
| 2026-12-24 | One load token for the selected source; downloads of market files run one at a time | Late results are dropped in one place, and two callers share one download | Abort signals through every provider |
| 2026-12-24 | Synthetic demo prices are never compared with a real index, or the reverse | A demo watchlist scan used the real Nifty 500 for relative strength | Leave it |
| 2026-12-24 | Failed background loads are listed in Settings until the Data screen exists | They were swallowed | A banner on every page |
| 2026-12-24 | Private database: Turso | Free tier has 5 GB, 10M row writes a month and 1-day restore | Supabase: 500 MB, no backups, pauses after a week idle |
| 2026-12-24 | Password only in Phase 0; add a 6-digit code in Phase 4, before holdings are stored | Nothing sensitive is stored until then | Add the code now |
| 2026-12-24 | Keep the current styling through Phase 0; settle the visual design before the navigation step | Structure first, so screens are reworked once | Redesign screens now |
| 2026-12-24 | Lint with `oxlint` | `typescript-eslint` 8.77 supports TypeScript below 6.1; the repo uses 7.0 | ESLint with TypeScript downgraded |
| 2026-12-24 | Lint rules `react/purity`, `react/refs` and `react/set-state-in-effect` are off | They flag four working patterns in chart and badge code (live clock, latest-value ref, load status), and the app does not use the React Compiler | Rewrite that code before its screens are reworked |
| 2026-12-24 | `@vercel/blob` 3 | Clears four high advisories. Its release notes list only a Node 22 minimum as breaking | Stay on 2.x |
| 2026-12-24 | Override `glob` to 14 inside `workbox-build` | Clears the build-time advisories; the fix npm offers is downgrading `vite-plugin-pwa` to 1.1. Remove once `workbox-build` updates | Downgrade the plugin |
| 2026-12-24 | A backup import is all or nothing | A half-applied file is harder to notice than a refused one | Skip bad rows |
| 2026-12-24 | The watchlist table has a `source` column | The app already shows which scanner a stock came from | Drop it |
| 2026-12-24 | Cron time stays in `vercel.json`; config picks which jobs run | Vercel cron times are fixed at deploy. Review Vercel Schedules (beta) in Phase 1 | Adopt Schedules now |
| 2026-12-24 | Jobs fall back to built-in config when the private database is unreachable, and flag the run | A database outage must not stop market data | Fail the job |
| 2026-12-24 | Removed the old `specs`, `roadmap.md`, workbench spec, `system-design-v3.md` and `persistence-design.md` | Superseded by the plan. The archive probe results moved to its Phase 2 section. The last three remain on the `persistence-layer` branch | Keep them beside the plan |
