import { create } from 'zustand'
import type { Exchange } from '../../api/_lib/data/history'
import type { ScannerDefaults } from '../config/schema'
import { isPreset, presetsWith } from '../domain/presets'
import { runScannerLazy, scannerSchema, type LazyScan, type ScannerConfig, type ScanRun } from '../domain/scanner'
import { db, record } from '../db/db'
import { toCandleSet } from '../market/client'
import { isSynthetic } from '../providers/registry'
import { useConfig } from './config'
import { useConnection } from './connection'
import { benchmarkFor } from './live'
import { historyOf, listingFor, loadMarketData, loadSurveillance, nseNamesNow, useMarket, watchFor } from './market'
import { setFor } from './stocks'
import { watchedStocks } from './watchlist'

interface ScannersState {
  userScanners: ScannerConfig[]
  /** The latest run of each scanner. */
  runs: Record<string, ScanRun>
  /** Progress of the market-wide scan that is running. */
  scan: { done: number; total: number; label: string } | null
}
export const useScanners = create<ScannersState>(() => ({ userScanners: [], runs: {}, scan: null }))
const get = useScanners.getState
const set = useScanners.setState

export const allScanners = (user: ScannerConfig[], defaults: ScannerDefaults) => [...presetsWith(defaults), ...user]

export async function loadScanners() {
  const [, runs] = await Promise.all([loadUserScanners(), db.scanRuns.toArray()])
  set({ runs: Object.fromEntries(runs.map(r => [r.id, r])) })
}
/** Just your own scanners, without the runs, which can be large. */
export async function loadUserScanners() {
  const next = (await db.scanners.toArray()).filter(s => scannerSchema.safeParse(s).success)
  if (JSON.stringify(next) !== JSON.stringify(get().userScanners)) set({ userScanners: next })
}

export async function saveScanner(s: ScannerConfig) {
  await record({ table: 'scanners', op: 'put', value: scannerSchema.parse(s) })
  await loadUserScanners()
}
export async function deleteScanner(id: string) {
  if (isPreset(id)) return
  started.delete(id)
  await record({ table: 'scanners', op: 'delete', id })
  await db.scanRuns.delete(id)
  const { [id]: _drop, ...rest } = get().runs
  set({ runs: rest })
  await loadUserScanners()
}

/** The newest run started per scanner. An older one still going, or one whose scanner was deleted, stops and saves nothing. */
const started = new Map<string, symbol>()

async function scan(cfg: ScannerConfig, o: Omit<LazyScan, 'cancelled'>, alsoCancelled = () => false) {
  const mine = Symbol(cfg.id)
  started.set(cfg.id, mine)
  const cancelled = () => started.get(cfg.id) !== mine || alsoCancelled()
  // The settings for every scan add to what the scanner itself asks for.
  const real = !isSynthetic(o.source)
  if (real && !useMarket.getState().surveillance) await loadSurveillance()
  const list = real ? useMarket.getState().surveillance : undefined
  const make: LazyScan['make'] = !list ? o.make : id => {
    const s = o.make(id)
    return s && { ...s, instrument: { ...s.instrument, watch: watchFor(id) } }
  }
  const { includeSme, skipT2t, skipLocked, includeWatched, includeUnchecked } = useConfig.getState().values.scanners
  const { universe } = cfg
  const run = await runScannerLazy({ ...cfg, universe: { ...universe, includeSme: universe.includeSme || includeSme, skipT2t: universe.skipT2t || skipT2t, skipLocked: universe.skipLocked || skipLocked, includeWatched: universe.includeWatched || includeWatched, includeUnchecked: universe.includeUnchecked || includeUnchecked } }, { ...o, make, cancelled })
  if (!run || cancelled()) return
  if (real) run.surveillance = list?.date ?? null
  set({ runs: { ...get().runs, [cfg.id]: run } })
  await db.scanRuns.put({ ...run, id: cfg.id })
}

/** Scan the watchlist (the stocks you have starred). Dropped if the data source changes part-way. */
export async function runWatchlistScan(cfg: ScannerConfig) {
  const { source } = useConnection.getState()
  await scan(cfg, {
    ids: watchedStocks(), label: 'My stocks', keepAll: true, source,
    make: id => {
      const s = setFor(id)
      return s ? (isSynthetic(source) ? s : { ...s, instrument: { ...s.instrument, ...listingFor(id) } }) : null
    },
    benchmarkFor,
  }, () => useConnection.getState().source !== source)
}

let marketScanRunning = false
/** `listedOnce` skips a BSE listing when the same company (by ISIN) is also on NSE, so "Both" does not count it twice. */
export async function runMarketScan(cfg: ScannerConfig, universe: 'NSE' | 'BSE' | 'ALL', opts?: { listedOnce?: boolean }) {
  if (marketScanRunning) return
  const exs: Exchange[] = universe === 'ALL' ? ['NSE', 'BSE'] : [universe]
  marketScanRunning = true
  try {
    if (!(await loadMarketData(exs))) return
    // Held for the whole scan, so clearing the downloaded data meanwhile cannot pull it from under us.
    const nse = historyOf('NSE')
    const bse = historyOf('BSE')
    const from = (id: string) => (id.startsWith('NSE:') ? nse : bse)
    let ids = exs.flatMap(ex => Object.keys((ex === 'NSE' ? nse : bse)?.stocks ?? {}))
    let label = universe === 'ALL' ? 'All NSE + BSE' : `All ${universe}`
    if (universe === 'ALL' && opts?.listedOnce && nse && bse) {
      // Prefer the NSE listing (deeper liquidity); drop a BSE twin that shares its ISIN.
      const nseIsins = new Set(Object.values(nse.stocks).map(s => s.isin).filter(Boolean))
      ids = ids.filter(id => id.startsWith('NSE:') || !nseIsins.has(bse.stocks[id].isin))
      label += ' (each company once)'
    }
    set({ scan: { done: 0, total: ids.length, label } })
    const names = nseNamesNow()
    await scan(cfg, {
      ids, label, source: 'market', benchmarkFor,
      make: id => { const h = from(id); return h ? toCandleSet(h, id, names) : null },
      onProgress: (done, total) => set({ scan: { done, total, label } }),
    })
  } finally {
    marketScanRunning = false
    set({ scan: null })
  }
}
