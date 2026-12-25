import { create } from 'zustand'
import type { Candle, CandleSet, DataSource, Instrument } from '../domain/types'
import { isMarketOpen, lastSessionClose } from '../domain/time'
import { cacheFor } from '../db/db'
import { indexLevel, sortLevels, type IndexLevel } from '../indices'
import { BENCHMARK_FOR } from '../market/client'
import { applyQuote } from '../providers/candles'
import { demoProvider } from '../providers/demo'
import { ProviderError } from '../providers/errors'
import { loadMarket as loadHistories } from '../providers/loader'
import type { MarketDataProvider } from '../providers/types'
import { BENCHMARK, DEMO_UNIVERSE } from '../providers/universe'
import { BREEZE_INDICES } from '../providers/breeze/codes'
import { adoptRow, loadMaster } from '../providers/breeze/master'
import { BreezeProvider } from '../providers/breeze/provider'
import { activeSession, createProvider, dropSession, useConnection, type BrokerSession } from './connection'
import { loadMarketData, useMarket } from './market'
import { clearProblem, errText, reportProblem } from './problems'
import { isWatched, useWatchlist, watchedExchanges } from './watchlist'

const DEMO_BARS = 400
/** One year of dailies fits a single FYERS history request. */
export const LIVE_BARS = 250
/** FYERS quotes cost API calls, so poll gently. Breeze ticks arrive over a socket and polling them is free. */
const POLL_MS: Record<'fyers' | 'breeze', number> = { fyers: 60_000, breeze: 4_000 }
/** Give the socket this long to connect and deliver a first tick before warning that prices are not arriving. */
const STREAM_GRACE_MS = 20_000

/**
 * What the user is looking at. `live` = refreshed from the provider this session; `cached` = served from this device with no
 * working connection; `stale` = a refresh failed part-way.
 */
export type FeedMode = 'demo' | 'eod' | 'live' | 'cached' | 'stale' | 'none'
export interface Feed {
  mode: FeedMode
  /** Last successful network refresh (history or quotes). */
  updatedAt: number | null
  message: string | null
  progress: { done: number; total: number } | null
}
const NO_FEED: Feed = { mode: 'none', updatedAt: null, message: null, progress: null }

/** Prices from the selected data source. */
interface LiveState {
  marketStatus: 'loading' | 'ready' | 'error'
  marketError: string | null
  feed: Feed
  instruments: Instrument[]
  sets: Map<string, CandleSet>
  benchmark: CandleSet | null
  /** Stocks and indices opened to look at, beyond the watchlist. Never fed to scanners. */
  extras: Map<string, CandleSet>
  indexLevels: IndexLevel[]
}
const EMPTY = { instruments: [], sets: new Map(), extras: new Map(), benchmark: null } satisfies Partial<LiveState>

export const useLive = create<LiveState>(() => ({ marketStatus: 'loading', marketError: null, feed: NO_FEED, indexLevels: [], ...EMPTY }))
const get = useLive.getState
const set = useLive.setState
const setFeed = (p: Partial<Feed>) => set({ feed: { ...get().feed, ...p } })

/* ── load token ── */

/**
 * Every load and source switch takes a new token. Work started under an older one may finish, but must check `isCurrent` after each
 * await before touching the store, so a slow answer from the previous source is dropped instead of shown.
 */
let token = 0
export const currentToken = () => token
export const isCurrent = (t: number) => t === token

let provider: MarketDataProvider | null = null
let session: BrokerSession | null = null
let pollTimer: ReturnType<typeof setInterval> | null = null
let streaming: BreezeProvider | null = null
let streamStartedAt = 0
/** What was last folded into the candles per instrument, so a repeated tick is not re-applied or re-rendered. */
const applied = new Map<string, string>()

export const currentProvider = () => provider

/** Stop everything the previous load started, and return the new token. */
export function stopLive(): number {
  stopTimers()
  provider = null
  session = null
  applied.clear()
  return ++token
}

/** Forget the old source's prices at once, before the new source has any. */
export function resetLive() {
  stopLive()
  breezeIndices.clear()
  set({ ...EMPTY, marketStatus: 'loading', marketError: null, feed: NO_FEED })
  recomputeIndices()
}

/** The broker rejected `rejected`. The session is dropped whoever is asking; only the load it belongs to may change the feed. */
export async function onAuthLost(t: number, rejected: BrokerSession | null, message: string) {
  if (isCurrent(t)) {
    stopTimers()
    setFeed({ mode: get().sets.size ? 'cached' : 'none', message })
  }
  await dropSession(rejected)
}
function stopTimers() {
  if (pollTimer) clearInterval(pollTimer)
  pollTimer = null
  streaming?.stopStream()
  streaming = null
}

/* ── indices ── */

/** Fetched from Breeze only when the shared backend has not published index bars. */
const breezeIndices = new Map<string, Candle[]>()

const indexNames = (): readonly { id: string; name: string }[] => {
  const h = useMarket.getState().indexHistory
  return h.size ? [...h].map(([id, { name }]) => ({ id, name })) : BREEZE_INDICES
}
export const indexCandles = (id: string) => useMarket.getState().indexHistory.get(id)?.candles ?? breezeIndices.get(id)
export const indexName = (id: string) => indexNames().find(i => i.id === id)?.name

function recomputeIndices(now = Date.now()) {
  const ticks = new Map((streaming?.liveIndices() ?? []).map(t => [t.id, t]))
  const levels = sortLevels(indexNames().map(ix => indexLevel(ix.id, ix.name, indexCandles(ix.id), ticks.get(ix.id), now)).filter((l): l is IndexLevel => !!l))
  const prev = get().indexLevels
  const same = levels.length === prev.length && levels.every((l, i) => l.id === prev[i].id && l.ltp === prev[i].ltp && l.at === prev[i].at && l.live === prev[i].live && l.prevClose === prev[i].prevClose)
  if (!same) set({ indexLevels: levels })
}
useMarket.subscribe((s, prev) => { if (s.indexHistory !== prev.indexHistory) recomputeIndices() })

/** Set by init, so Breeze waits for the shared index file before spending calls on the same bars. */
let indicesReady: Promise<void> = Promise.resolve()
export const waitForIndices = (p: Promise<void>) => { indicesReady = p }

async function loadBreezeIndices(t: number, p: BreezeProvider, now: number) {
  const what = 'Breeze index history'
  await indicesReady
  if (!isCurrent(t) || useMarket.getState().indexHistory.size >= 4) return
  const cache = cacheFor('breeze')
  const need = lastSessionClose(now)
  for (const ix of BREEZE_INDICES) {
    const key = `IDX:${ix.id}`
    const cached = await cache.get(key)
    let candles = cached?.candles
    if (!isCurrent(t)) return
    if (!cached || cached.fetchedAt < need) {
      try {
        candles = await p.getIndexCandles(ix.code, now - 14 * 86_400_000)
        if (candles.length) await cache.put(key, candles, now)
        clearProblem(what)
      } catch (e) {
        reportProblem(what, e)
        if (e instanceof ProviderError && (e.kind === 'auth' || e.kind === 'rate')) break
      }
    }
    if (!isCurrent(t)) return
    if (candles?.length) breezeIndices.set(ix.id, candles)
  }
  recomputeIndices(now)
}

/**
 * The broad index a stock is measured against. Synthetic and real prices are never compared: demo stocks use the demo benchmark,
 * and real ones use the shared index files, or the live benchmark for NSE when those are missing.
 */
export function benchmarkFor(s: CandleSet): CandleSet | null {
  const own = get().benchmark
  if (s.source === 'demo') return own?.source === 'demo' ? own : null
  const ex = s.instrument.exchange
  const id = BENCHMARK_FOR[ex]
  const c = useMarket.getState().indexHistory.get(id)?.candles
  if (c?.length) return { instrument: { id, exchange: ex, symbol: id, name: 'Benchmark', sector: 'Index', kind: 'index' }, timeframe: '1D', candles: c, source: 'market', asOf: c[c.length - 1].t }
  return ex === 'NSE' && own?.source !== 'demo' ? own : null
}

/* ── live quotes ── */

async function pollQuotes(t: number) {
  const p = provider
  const s = session
  const now = Date.now()
  if (!isCurrent(t) || !p || !activeSession(now) || !isMarketOpen(now) || document.visibilityState !== 'visible') return
  try {
    const quotes = await p.getQuotes([...get().instruments, BENCHMARK, ...[...get().extras.values()].map(e => e.instrument)])
    if (!isCurrent(t)) return
    recomputeIndices(now)
    if (quotes.length === 0) {
      const failed = streaming?.stream?.state === 'error'
      if (!failed && now - streamStartedAt < STREAM_GRACE_MS) return
      const why = streaming?.stream?.message ?? 'no prices have arrived yet'
      setFeed({ mode: 'stale', message: `Live prices are not arriving (${why}). Showing end-of-day data.` })
      return
    }
    // Read after the await: stocks may have been starred, removed or opened while the quotes were on their way.
    const sets = new Map(get().sets)
    const extras = new Map(get().extras)
    let benchmark = get().benchmark
    let changed = false
    for (const q of quotes) {
      const key = `${q.ltp}|${q.at}|${q.high}|${q.low}|${q.volume}`
      if (applied.get(q.instrumentId) === key) continue
      const fold = (cs: CandleSet): CandleSet => ({ ...cs, candles: applyQuote(cs.candles, q, now), asOf: q.at })
      const inSets = sets.get(q.instrumentId)
      const inExtras = extras.get(q.instrumentId)
      const isBenchmark = q.instrumentId === BENCHMARK.id && benchmark
      if (!inSets && !inExtras && !isBenchmark) continue
      if (inSets) sets.set(q.instrumentId, fold(inSets))
      if (inExtras) extras.set(q.instrumentId, fold(inExtras))
      if (isBenchmark) benchmark = fold(isBenchmark)
      applied.set(q.instrumentId, key)
      changed = true
    }
    if (changed) set({ sets, extras, benchmark })
    const f = get().feed
    if (f.mode !== 'live' || f.message || changed) setFeed({ mode: 'live', updatedAt: changed ? now : f.updatedAt, message: null })
  } catch (e) {
    if (e instanceof ProviderError && e.kind === 'auth') await onAuthLost(t, s, e.message)
    else if (isCurrent(t)) setFeed({ mode: 'stale', message: `Live updates paused: ${errText(e)}` })
  }
}

/* ── the watchlist's live side ── */

/** How a live source names an NSE stock, or undefined if it does not know it. BSE stocks have no live source here. */
async function liveInstruments(source: DataSource, ids: string[]): Promise<Instrument[]> {
  const symbols = ids.filter(id => id.startsWith('NSE:')).map(id => id.slice(4))
  if (source === 'breeze') {
    const bySym = new Map((await loadMaster()).map(r => [r.symbol, r]))
    return symbols.flatMap(sym => { const r = bySym.get(sym); return r ? [adoptRow(r)] : [] })
  }
  const known = new Map((useMarket.getState().searchIndex ?? []).map(i => [i[0], i]))
  return symbols.map(symbol => {
    const id = `NSE:${symbol}`
    const it = known.get(id)
    return { id, exchange: 'NSE', symbol, name: it?.[2] || symbol, sector: it?.[4] || 'Unclassified', kind: 'equity' }
  })
}

/** A stock starred while a live source is connected starts receiving live data at once. On failure it stays on end-of-day data. */
export async function attachLive(id: string) {
  const t = token
  const p = provider
  const { source } = useConnection.getState()
  if (!p || (source !== 'fyers' && source !== 'breeze') || !id.startsWith('NSE:') || !activeSession()) return
  const what = `Live prices for ${id.slice(4)}`
  const unwanted = () => !isCurrent(t) || !isWatched(id) || get().sets.has(id)
  try {
    const [inst] = await liveInstruments(source, [id])
    if (!inst || unwanted()) return
    const cs = await p.getHistoricalCandles(inst, '1D', LIVE_BARS)
    if (unwanted() || cs.candles.length < 2) return
    applied.delete(id)
    set({ instruments: [...get().instruments, inst], sets: new Map(get().sets).set(id, cs) })
    if (p instanceof BreezeProvider) p.watch(inst)
    clearProblem(what)
  } catch (e) { reportProblem(what, e) }
}

export function detachLive(id: string) {
  if (useConnection.getState().source === 'demo') return
  const sets = new Map(get().sets)
  if (sets.delete(id)) set({ sets, instruments: get().instruments.filter(i => i.id !== id) })
}

export const addExtra = (id: string, cs: CandleSet) => {
  applied.delete(id)
  set({ extras: new Map(get().extras).set(id, cs) })
}

/* ── loading the selected source ── */

export async function loadMarket() {
  const t = stopLive()
  const { source } = useConnection.getState()
  const put = (p: Partial<LiveState>) => { if (isCurrent(t)) set(p) }
  set({ marketStatus: 'loading', marketError: null, feed: NO_FEED })

  if (source === 'demo') {
    try {
      const sets = new Map<string, CandleSet>()
      await Promise.all(DEMO_UNIVERSE.map(async i => sets.set(i.id, await demoProvider.getHistoricalCandles(i, '1D', DEMO_BARS))))
      const benchmark = await demoProvider.getHistoricalCandles(BENCHMARK, '1D', DEMO_BARS)
      put({ instruments: DEMO_UNIVERSE, sets, benchmark, marketStatus: 'ready', feed: { ...NO_FEED, mode: 'demo' } })
    } catch (e) { put({ marketStatus: 'error', marketError: errText(e) }) }
    return
  }

  if (source === 'market') {
    // No broker: everything comes from the shared end-of-day files. Nothing is pre-loaded; the watchlist's exchanges are read
    // from this device (or downloaded once) so its stocks have prices.
    set({ instruments: [], sets: new Map(), benchmark: null, marketStatus: 'ready', feed: { ...NO_FEED, mode: 'eod' } })
    const exs = watchedExchanges()
    if (exs.length) void loadMarketData(exs)
    return
  }

  const p = provider = createProvider()
  const s = session = activeSession()
  const label = source === 'breeze' ? 'Breeze' : 'FYERS'
  const cache = cacheFor(source)
  const now = Date.now()
  let instruments: Instrument[] = []
  const load = (from: MarketDataProvider | null) => loadHistories({
    source, provider: from, instruments, benchmark: BENCHMARK, bars: LIVE_BARS, now, cache, cancelled: () => !isCurrent(t),
    onProgress: (done, total) => { if (from && isCurrent(t)) setFeed({ progress: { done, total } }) },
  })
  try {
    instruments = await liveInstruments(source, useWatchlist.getState().shortlist.map(i => i.instrumentId)).catch(e => {
      reportProblem('Broker stock list', e)
      return []
    })
    if (!isCurrent(t)) return
    await p?.connect()
    if (!isCurrent(t)) return
    const result = await load(p)
    if (result.authExpired) await onAuthLost(t, s, `Your ${label} session expired. Reconnect to refresh prices.`)
    if (!isCurrent(t)) return
    // An empty watchlist is fine: there is simply nothing to load beyond the index.
    if (result.sets.size === 0 && (instruments.length > 0 || !result.benchmark)) {
      set({ marketStatus: 'error', feed: NO_FEED, marketError: result.warnings[0] ?? `No ${label} data on this device yet. Connect ${label} in Settings, or switch to demo data.` })
      return
    }
    const connected = !!p && !result.authExpired
    set({
      // A stock removed from the watchlist during the load is left out.
      instruments: instruments.filter(i => result.sets.has(i.id) && isWatched(i.id)),
      sets: new Map([...result.sets].filter(([id]) => isWatched(id))),
      benchmark: result.benchmark, marketStatus: 'ready',
      feed: {
        // Breeze reports LIVE only once a real tick arrives (the poll sets updatedAt); history alone is end-of-day.
        mode: !connected ? 'cached' : result.stale ? 'stale' : 'live',
        updatedAt: connected && !(p instanceof BreezeProvider) ? now : null, progress: null,
        message: !connected ? (get().feed.message ?? 'Not connected. Showing data saved on this device.') : result.warnings[0] ?? null,
      },
    })
    if (!connected) return
    if (p instanceof BreezeProvider) {
      // Ticks need a moment to arrive, so Breeze waits for the first interval instead of polling an empty feed.
      p.startStream([...get().instruments, BENCHMARK, ...[...get().extras.values()].map(e => e.instrument)])
      streaming = p
      streamStartedAt = Date.now()
      void loadBreezeIndices(t, p, now)
    } else {
      void pollQuotes(t)
    }
    pollTimer = setInterval(() => void pollQuotes(t), POLL_MS[source])
    // Stocks starred while this load was running were not part of it.
    const loaded = new Set(instruments.map(i => i.id))
    for (const w of useWatchlist.getState().shortlist) if (!loaded.has(w.instrumentId)) void attachLive(w.instrumentId)
  } catch (e) {
    if (e instanceof ProviderError && e.kind === 'auth') await onAuthLost(t, s, e.message)
    if (!isCurrent(t)) return
    // A failed connect must not hide data we already hold: fall back to the cache, clearly labelled.
    const cached = await load(null)
    if (!isCurrent(t)) return
    if ((cached.sets.size || instruments.length === 0) && cached.benchmark) {
      set({ instruments: instruments.filter(i => cached.sets.has(i.id)), sets: cached.sets, benchmark: cached.benchmark, marketStatus: 'ready', feed: { ...NO_FEED, mode: 'cached', message: `${errText(e)} Showing data saved on this device.` } })
    } else {
      set({ marketStatus: 'error', marketError: errText(e), feed: NO_FEED })
    }
  }
}
