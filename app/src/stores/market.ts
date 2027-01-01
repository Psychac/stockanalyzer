import { create } from 'zustand'
import { boardNow, type Exchange, type History } from '../../api/_lib/data/history'
import type { Board } from '../domain/board'
import { isListedFund } from '../domain/isFund'
import { watchOf, type Surveillance, type Watch } from '../domain/surveillance'
import type { Candle, CandleSet } from '../domain/types'
import { clearMarketCache, loadMarketMeta, marketCache, type MarketMeta } from '../db/db'
import { latestOf } from '../../api/_lib/data/refresh'
import { MarketUnavailable, behindNote, catchUp, fetchIndexBars, fetchManifest, fetchPulse, fetchSearchIndex, fetchSurveillance, realNet, syncExchange, toCandleSet, type Manifest, type Pulse, type SearchItem } from '../market/client'
import { loadMaster } from '../providers/breeze/master'
import { clearProblem, errText, reportProblem } from './problems'

export interface IndexHistory { name: string; candles: Candle[] }

/** Market-wide end-of-day data from the shared backend (NSE and BSE). Independent of the selected data source. */
interface MarketState {
  market: { status: 'idle' | 'loading' | 'ready' | 'error'; message: string | null; progress: { loaded: number; total: number } | null; date: string | null; counts: Partial<Record<Exchange, number>> }
  /** Every liquid NSE and BSE stock (symbol, name, ISIN, industry), for search and sector filters. Loaded on demand, tens of KB. */
  searchIndex: SearchItem[] | null
  marketSectors: string[]
  /** Daily bars per index (Nifty, Sensex, ...). */
  indexHistory: ReadonlyMap<string, IndexHistory>
  /** Latest session the shared data covers, known as soon as the manifest is read. */
  publishedDate: string | null
  /** Set when one exchange is behind the other. */
  behind: string | null
  /** Recent closes per index, for the dashboard's sparkline. */
  indexSpark: Record<string, number[]>
  /** Whole-market summary; null until published. */
  pulse: Pulse | null
  /** Undefined until asked for; null when there is none or it could not be read. */
  surveillance: Surveillance | null | undefined
  /** What is saved on this device for each exchange. */
  marketMeta: Partial<Record<Exchange, MarketMeta>>
}

export const useMarket = create<MarketState>(() => ({
  market: { status: 'idle', message: null, progress: null, date: null, counts: {} },
  searchIndex: null, marketSectors: [], indexHistory: new Map(), indexSpark: {}, publishedDate: null, behind: null, pulse: null, surveillance: undefined, marketMeta: {},
}))
const get = useMarket.getState
const set = useMarket.setState

/** The histories are tens of MB, so they stay outside the store; `market.counts` changes when they do. */
const histories: Partial<Record<Exchange, { history: History; date: string; /** Goes up when the same days are published again, as after a rebuild. */ rev: number }>> = {}
let nseNames: Map<string, string> | undefined
/** Candle sets built from the histories, reused until that data changes (a fresh object each render would redraw charts). */
const setCache = new Map<string, CandleSet>()

const exchangeOf = (id: string) => id.slice(0, 3) as Exchange
export const historyOf = (ex: Exchange): History | undefined => histories[ex]?.history
export const nseNamesNow = () => nseNames

function store(ex: Exchange, history: History, date: string, rev: number) {
  histories[ex] = { history, date, rev }
  for (const k of setCache.keys()) if (exchangeOf(k) === ex) setCache.delete(k)
}
const countsOf = () => Object.fromEntries(Object.entries(histories).map(([ex, h]) => [ex, Object.keys(h.history.stocks).length])) as Partial<Record<Exchange, number>>

/** One stock's end-of-day candles, if its exchange's data is loaded. */
export function marketSet(id: string): CandleSet | undefined {
  const cached = setCache.get(id)
  if (cached) return cached
  const h = historyOf(exchangeOf(id))
  const built = h ? toCandleSet(h, id, nseNames) : null
  if (built) setCache.set(id, built)
  return built ?? undefined
}

/** ISIN for a stock, if known: needed to request intraday candles. */
export const isinFor = (id: string): string | undefined =>
  historyOf(exchangeOf(id))?.stocks[id]?.isin || get().searchIndex?.find(i => i[0] === id)?.[3] || undefined

/** How a stock trades, if known. A live source does not say, so it always comes from the end-of-day data. */
export function listingFor(id: string): { board?: Board; lot?: number; fund?: boolean } {
  const s = historyOf(exchangeOf(id))?.stocks[id]
  return s ? { board: boardNow(s), lot: s.lot, fund: isListedFund(s) } : { board: get().searchIndex?.find(i => i[0] === id)?.[5], fund: isFundAt(id) }
}
/** Whether this is a fund. The prices tell, else the search list, else its symbol. */
export function isFundAt(id: string, name?: string): boolean {
  const s = historyOf(exchangeOf(id))?.stocks[id]
  if (s) return isListedFund(s)
  const item = get().searchIndex?.find(i => i[0] === id)
  return isListedFund({ sym: id.slice(4), name: item?.[2] || name, isin: item?.[3] || undefined })
}

/** Whether an exchange is watching this stock. Undefined while there is no list, or a BSE stock's ISIN is still to be loaded. */
export function watchFor(id: string): Watch | undefined {
  const list = get().surveillance
  if (!list) return undefined
  if (id.startsWith('NSE:')) return watchOf(list, id)
  const isin = isinFor(id)
  return isin || historyOf('BSE')?.stocks[id] ? watchOf(list, id, isin) : undefined
}

/**
 * Loading, reading the saved copy and clearing run one after another. Two callers wanting the same exchange therefore share one
 * download (the second finds it current), and an older saved copy can never replace a newer one.
 */
let queue: Promise<unknown> = Promise.resolve()
function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const p = queue.then(job)
  queue = p.catch(() => undefined) // the caller handles the failure; the queue only needs to go on
  return p
}

async function readSaved(ex: Exchange) {
  if (histories[ex]) return
  const c = await marketCache.get(ex)
  if (c) store(ex, c.history, c.date, c.rev ?? 0)
}

/** Show what this device already holds, without downloading anything. */
export const loadCachedMarket = (exs: Exchange[]) => inTurn(async () => {
  for (const ex of exs) await readSaved(ex)
  const m = get().market
  set({ market: { ...m, status: Object.keys(histories).length ? 'ready' : m.status, date: histories[exs[0]]?.date ?? m.date, counts: countsOf() } })
})

/** Bring these exchanges up to date (about 6 MB each the first time). False when there is nothing usable at all. */
export const loadMarketData = (exchanges: Exchange[]) => inTurn(async (): Promise<boolean> => {
  set({ market: { ...get().market, status: 'loading', message: null, progress: { loaded: 0, total: 0 } } })
  try {
    const m = await fetchManifest()
    for (const ex of exchanges) {
      const held = histories[ex]
      if (held && held.date === latestOf(m, ex) && held.rev >= (m.snapshots[ex]?.rev ?? 0)) continue
      const r = await syncExchange(ex, m, marketCache, realNet, (loaded, total) => set({ market: { ...get().market, progress: { loaded, total } } }))
      if (!r) throw new MarketUnavailable(`${ex} market data has not been published.`)
      store(ex, r.history, r.date, r.rev)
    }
    nseNames ??= await loadMaster().then(rows => new Map(rows.map(r => [r.symbol, r.name]))).catch(() => new Map<string, string>())
    // The date is that of the exchange that is furthest behind, so nothing is taken for newer than it is.
    set({ market: { status: 'ready', message: behindNote(m, exchanges), progress: null, date: exchanges.map(ex => latestOf(m, ex)).sort()[0] || null, counts: countsOf() } })
    void refreshMarketMeta()
    void loadSearchIndex()
    return true
  } catch (e) {
    // Offline or the service is down: a copy already on this device is still useful, and is labelled as such.
    for (const ex of exchanges) await readSaved(ex)
    if (exchanges.every(ex => histories[ex])) {
      const d = histories[exchanges[0]]?.date ?? null
      set({ market: { status: 'ready', message: `Could not reach the market data service (${errText(e)}). Using the copy saved on this device${d ? ` from ${d}` : ''}.`, progress: null, date: d, counts: countsOf() } })
      return true
    }
    set({ market: { status: 'error', message: errText(e), progress: null, date: null, counts: countsOf() } })
    return false
  }
})

export const clearMarketData = () => inTurn(async () => {
  await clearMarketCache()
  for (const ex of ['NSE', 'BSE'] as const) delete histories[ex]
  setCache.clear()
  set({ marketMeta: {}, market: { status: 'idle', message: null, progress: null, date: null, counts: {} } })
})

export const refreshMarketMeta = async () => set({ marketMeta: await loadMarketMeta() })

const SEARCH = 'Stock search list'
let searchLoading: Promise<void> | null = null
/** Asked for twice at once, both wait for the same answer. */
export const loadSearchIndex = (): Promise<void> => (get().searchIndex ? Promise.resolve() : (searchLoading ??= fetchIndex()))
async function fetchIndex() {
  try {
    const idx = await fetchSearchIndex(await fetchManifest())
    if (idx) set({ searchIndex: idx.items, marketSectors: [...new Set(idx.items.map(i => i[4]).filter(Boolean))].sort() })
    clearProblem(SEARCH)
  } catch (e) { reportProblem(SEARCH, e) } finally { searchLoading = null }
}

const INDICES = 'Index levels'
const PULSE = 'Market summary'
const SURVEILLANCE = 'Surveillance list'

/** Which stocks an exchange is watching. When it cannot be read, the list already here stays, under its own date. */
export async function loadSurveillance(manifest?: Manifest) {
  try {
    set({ surveillance: (await fetchSurveillance(manifest ?? (await fetchManifest()))) ?? get().surveillance ?? null })
    clearProblem(SURVEILLANCE)
  } catch (e) {
    set({ surveillance: get().surveillance ?? null })
    reportProblem(SURVEILLANCE, e)
  }
}

/**
 * Index bars and the market summary: small files, so they load at startup for every data source. What is published shows right
 * away; if the backend then picks up today's close, the indices and any loaded stocks update.
 */
export async function loadIndices(askBackend = true) {
  try {
    const manifest = await fetchManifest()
    set({ publishedDate: manifest.latestDate, behind: behindNote(manifest) })
    if (askBackend) void catchUp(manifest).then(changed => {
      if (!changed) return
      void loadIndices(false)
      const exs = Object.keys(histories) as Exchange[]
      if (exs.length) void loadMarketData(exs)
    })
    void loadSurveillance(manifest)
    void fetchPulse(manifest).then(pulse => { if (pulse) set({ pulse }); clearProblem(PULSE) }).catch(e => reportProblem(PULSE, e))
    const items = await fetchIndexBars(manifest)
    if (items.length) {
      set({
        indexHistory: new Map(items.map(i => [i.id, { name: i.name, candles: i.candles }])),
        indexSpark: Object.fromEntries(items.map(i => [i.id, i.candles.slice(-60).map(c => c.c)])),
      })
    }
    clearProblem(INDICES)
  } catch (e) { reportProblem(INDICES, e) }
}
