# Advofin

Personal, mobile-first investing app for Indian markets (NSE and BSE). It grows out of this repo (formerly Stock Analyzer).
It only suggests: no code path places a real order until the "Later" phase.

**The plan is `docs/plan.md`. Read it before starting any work.** It is the master copy: when the plan changes, edit that file.
`docs/spec/` describes the app as built; update it when something is built, and shorten its entry in the plan.
`docs/README.md` lists every document. Each fact has one home; the others link to it.
`docs/design/yardstick.md` is the chosen design: every screen, colour, size and word, each with its reason. Follow it for any UI work. `docs/design/README.md` links the drawings and describes the old look, which holds for screens not yet rebuilt.

## Guiding principles (decide every choice; higher wins when two conflict, but a speed target is never given up)

1. **Simple.** The simplest thing that works. No always-on server until live orders need one. Nothing built before a phase needs it.
2. **Configurable.** Every tunable value (times, thresholds, caps, sources, symbol lists, markets) lives in versioned config, never in code.
3. **Extensible.** Providers, sources, jobs, indicators, scanners, rules, strategies and alerts are registries. Adding one = one module + its config section, nothing else changed.
4. **Modular.** Each module has a small interface and owns its data. Logic in `src/domain` (indicators, rules, scanner, sizing, strategies) does no I/O and imports no React.
5. **Fast.** Jobs do the work ahead of time; the app only reads prepared files. On 4G: a screen with stored data under 1 s, search results while typing, a chart under 2 s.
6. **Intuitive.** Useful on first open. Every number shows its date or live state; every suggestion shows its reasons on the same screen; the same patterns everywhere.
7. **Smooth.** Paint from cache, refresh in the background; skeletons, no blank screens or layout jumps; 60 fps; respect reduced motion.

## How to work

- Work phase by phase, in order. A phase is done only when every "Done when" check in its section passes. Don't start the next phase before that. Standing exception: anything that can be built on the work PC may be built now (see "How phases work" in the plan).
- Read the phase's section first; if the code disagrees with the plan, stop and say so instead of guessing.
- Record every choice made while building in `docs/decisions.md`, under its topic (date, choice, why, alternatives). Remove the entry it replaces.
- When a data source fails, or an undocumented endpoint (Upstox) closes, stop and report back with options. Never scrape around a block.

## Conventions

- TypeScript everywhere: app, Vercel functions and jobs. Keep the layers: `src/domain`, `src/providers`, `src/market`, `src/db`, `src/ui`, `api/` (functions), shared server code in `api/_lib`, jobs in `api/_lib/jobs`.
- State lives in small stores per area; re-read state after every `await`; drop stale results with a load token.
- Market data goes to Vercel Blob per exchange (snapshot + daily deltas), never one file per stock: Blob allows 2,000 uploads a month.
- Private data (config versions, holdings, watchlist, journal, reviews, paper ledger, job runs) goes to the private database through functions only. Never into public files, logs, the repo, CI or dev.
- Money in integer paise in ledgers and tax; never floats. Schedules in IST, timestamps stored in UTC; ask the trading calendar, never the weekday.
- Every rule and indicator has hand-checked tests; data code has real-file fixtures. CI must stay green: `tsc`, `vitest`, build, `oxlint` (no empty catch).
- No secrets in code: this repo is public.
