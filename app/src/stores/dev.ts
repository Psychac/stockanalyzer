import { useConnection } from './connection'
import { useLive } from './live'
import { useMarket } from './market'
import { useNav } from './nav'
import { useProblems } from './problems'
import { useScanners } from './scanners'
import { useConfig } from './config'
import { useJobs } from './jobs'
import { useSync } from './sync'
import { useStocks } from './stocks'
import { useWatchlist } from './watchlist'

/** Dev server only (see main.tsx): `__app.live.setState(...)` and so on in the console or a browser test. */
Object.assign(window, { __app: { connection: useConnection, live: useLive, market: useMarket, nav: useNav, problems: useProblems, scanners: useScanners, config: useConfig, sync: useSync, jobs: useJobs, stocks: useStocks, watchlist: useWatchlist } })
