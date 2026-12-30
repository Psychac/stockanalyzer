import { create } from 'zustand'
import type { Candle, CandleSet, DataSource, Instrument } from '../domain/types'
import { isMarketOpen, istDate, lastSessionClose, marketPhase } from '../domain/time'
import { cacheFor } from '../db/db'
import { indexLevel, sortLevels, type IndexLevel } from '../indices'
import { BENCHMARK_FOR } from '../market/client'
import { applyQuote, finalizeCandles } from '../providers/candles'
import type { ProviderEntry, Session } from '../providers/entry'
import { ProviderError } from '../providers/errors'
import { loadMarket as loadHistories } from '../providers/loader'
import type { IndexTick, MarketDataProvider } from '../providers/types'
import { isSynthetic } from '../providers/registry'
import { BENCHMARK } from '../providers/universe'
import { useConfig } from './config'
import { activeSession, canConnect, createProvider, currentEntry, dropSession, useConnection } from './connection'
import { loadMarketData, marketSet, useMarket } from './market'
import { clearProblem, errText, reportProblem } from './problems'
import { isWatched, useWatchlist } from './watchlist'
import { followedExchanges, ownedIds, useHoldings } from './holdings'
import { useJournal } from './journal'

const DEMO_BARS = 400
/** One year of dailies: a single history request at every provider so far. */
export const LIVE_BARS = 250
/** How often to look whether prices still arrive, and whether live prices should be running at all. */
const TEND_MS = 1_000

/**
 * What the user is looking at. `live` = refreshed from the provider this session; `cached` = served from this device with no
 * working connection; `stale` = a refresh failed part-way, or live prices have stopped arriving.
 */
export type FeedMode = 'demo' | 'eod' | 'live' | 'cached' | 'stale' | 'none'
export interface Feed {
  mode: FeedMode
  /** When live prices last arrived, to the minute. Null until the first ones do. */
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
  /** Stocks and indices opened to look at, held or traded, beyond the watchlist. Never fed to scanners. */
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
let session: Session | null = null
let pollTimer: ReturnType<typeof setInterval> | null = null
let streaming: MarketDataProvider | null = null
/** The connected source, whether its live prices are running now or paused. Null when there is none. */
let wanted: { t: number; p: MarketDataProvider; entry: ProviderEntry } | null = null
let tendTimer: ReturnType<typeof setInterval> | null = null
/** Since when live prices are running, and when a poll last brought some. */
let startedAt = 0
let polledAt: number | null = null
/** Why the last poll failed, if it did. */
let failure: string | null = null
/** The feed is stale because live prices stopped, not because loading history failed. */
let stopped = false
/** The last tick of each index. Kept while paused, so an index does not fall back to yesterday. */
const indexTicks = new Map<string, IndexTick>()
/** What was last folded into the candles per instrument, so a repeated tick is not re-applied or re-rendered. */
const applied = new Map<string, string>()
/** The holdings and open trades that were joined to the live feed, or are being. */
const joined = new Set<string>()

export const currentProvider = () => provider

/** Stop everything the previous load started, and return the new token. */
export function stopLive(): number {
  stopTimers()
  provider = null
  session = null
  applied.clear()
  joined.clear()
  indexTicks.clear()
  return ++token
}

/** Forget the old source's prices at once, before the new source has any. */
export function resetLive() {
  stopLive()
  ownIndices.clear()
  set({ ...EMPTY, marketStatus: 'loading', marketError: null, feed: NO_FEED })
  recomputeIndices()
}

/** The broker rejected `rejected`. The session is dropped whoever is asking; only the load it belongs to may change the feed. */
export async function onAuthLost(t: number, rejected: Session | null, message: string) {
  if (isCurrent(t)) {
    stopTimers()
    setFeed({ mode: get().sets.size ? 'cached' : 'none', message })
  }
  await dropSession(rejected)
}
function stopTimers() {
  pause()
  wanted = null
  if (tendTimer) clearInterval(tendTimer)
  tendTimer = null
}

/* ── running and pausing ── */

function pause() {
  if (pollTimer) clearInterval(pollTimer)
  pollTimer = null
  streaming?.stopStream?.()
  streaming = null
}

function run({ t, p, entry }: NonNullable<typeof wanted>) {
  startedAt = Date.now()
  polledAt = failure = null
  setFeed({ updatedAt: null, ...(stopped ? { mode: 'live' as const, message: null } : {}) })
  stopped = false
  pollTimer = setInterval(() => void pollQuotes(t), entry.pollMs)
  if (p.startStream) {
    // Ticks need a moment to arrive, so a stream waits for the first interval instead of polling an empty feed.
    p.startStream([...get().instruments, BENCHMARK, ...[...get().extras.values()].map(e => e.instrument)])
    streaming = p
  } else void pollQuotes(t)
}

/** Live prices run only while the market is open and the app is being looked at. Otherwise no connection is held. */
export function tendLive() {
  if (!wanted) return
  const now = Date.now()
  const visible = document.visibilityState === 'visible'
  const open = isMarketOpen(now)
  if (open && !canConnect(now)) {
    const message = `Your ${wanted.entry.short} session expired. Reconnect to refresh prices.`
    stopTimers()
    return setFeed({ mode: 'cached', message })
  }
  if (!visible || !open) {
    pause()
    // After the close nothing is meant to arrive, so there is nothing to warn about.
    if (stopped && !open) { stopped = false; setFeed({ mode: 'live', message: null }) }
  } else if (!pollTimer) run(wanted)
  else judgeFeed(now)
  if (visible) tendTimer ??= setInterval(tendLive, TEND_MS)
  else if (tendTimer) { clearInterval(tendTimer); tendTimer = null }
}

/** The network is back: connect at once instead of waiting for the next try. */
export function reconnectLive() {
  if (!pollTimer) return
  pause()
  tendLive()
}

/** Say whether live prices are arriving. */
function judgeFeed(now: number) {
  if (!wanted || !pollTimer) return
  const stream = streaming?.streamStatus?.()
  const at = streaming ? stream?.lastAt ?? null : polledAt
  // A source that is polled is late only when it has missed a turn.
  const patience = Math.max(useConfig.getState().values.live.staleSec * 1000, streaming ? 0 : 2 * wanted.entry.pollMs)
  // In the closing auction many stocks do not trade for minutes, so silence means nothing then.
  const silent = marketPhase(now) === 'open' && now - (at ?? startedAt) >= patience
  const why = navigator.onLine === false ? 'this device is offline' : failure ?? (stream?.failed ? stream.message ?? 'the connection was lost' : null)
  const f = get().feed
  if (why || silent) {
    stopped = true
    const message = `${at ? 'Live prices have stopped' : 'Live prices are not arriving'}${why ? ` (${why.replace(/\.$/, '')})` : ''}. Trying again by itself.`
    if (f.mode !== 'stale' || f.message !== message) setFeed({ mode: 'stale', updatedAt: at ?? f.updatedAt, message })
  } else if (at) {
    stopped = false
    const minute = (ms: number | null) => Math.floor((ms ?? 0) / 60_000)
    if (f.mode !== 'live' || f.message || minute(f.updatedAt) !== minute(at)) setFeed({ mode: 'live', updatedAt: at, message: null })
  }
}

/* ── indices ── */

/** The provider's own indices, used only when the shared backend has not published index bars. */
const ownIndices = new Map<string, { name: string; candles?: Candle[] }>()

const indexList = () => { const shared = useMarket.getState().indexHistory; return shared.size ? shared : ownIndices }
export const indexCandles = (id: string) => useMarket.getState().indexHistory.get(id)?.candles ?? ownIndices.get(id)?.candles
export const indexName = (id: string) => indexList().get(id)?.name

function recomputeIndices(now = Date.now()) {
  for (const t of streaming?.liveIndices?.() ?? []) indexTicks.set(t.id, t)
  const levels = sortLevels([...indexList()].map(([id, { name }]) => indexLevel(id, name, indexCandles(id), indexTicks.get(id), now)).filter((l): l is IndexLevel => !!l), useConfig.getState().values.market.indices)
  const prev = get().indexLevels
  const same = levels.length === prev.length && levels.every((l, i) => l.id === prev[i].id && l.ltp === prev[i].ltp && l.at === prev[i].at && l.live === prev[i].live && l.prevClose === prev[i].prevClose)
  if (!same) set({ indexLevels: levels })
}
useMarket.subscribe((s, prev) => { if (s.indexHistory !== prev.indexHistory) recomputeIndices() })

/** Set by init, so a provider waits for the shared index file before spending calls on the same bars. */
let indicesReady: Promise<void> = Promise.resolve()
export const waitForIndices = (p: Promise<void>) => { indicesReady = p }

async function loadOwnIndices(t: number, p: MarketDataProvider, source: DataSource, label: string, now: number) {
  if (!p.indices) return
  for (const { id, name } of p.indices) ownIndices.set(id, { ...ownIndices.get(id), name })
  if (!p.getIndexCandles) return
  const what = `${label} index history`
  await indicesReady
  if (!isCurrent(t) || useMarket.getState().indexHistory.size >= 4) return
  const cache = cacheFor(source)
  const need = lastSessionClose(now)
  for (const { id, name } of p.indices) {
    const key = `IDX:${id}`
    const cached = await cache.get(key)
    let candles = cached?.candles
    if (!isCurrent(t)) return
    if (!cached || cached.fetchedAt < need) {
      try {
        candles = await p.getIndexCandles(id, now - 14 * 86_400_000)
        if (candles.length) await cache.put(key, candles, now)
        clearProblem(what)
      } catch (e) {
        reportProblem(what, e)
        if (e instanceof ProviderError && (e.kind === 'auth' || e.kind === 'rate')) break
      }
    }
    if (!isCurrent(t)) return
    if (candles?.length) ownIndices.set(id, { name, candles })
  }
  recomputeIndices(now)
}

/**
 * The broad index a stock is measured against. Synthetic and real prices are never compared: demo stocks use the demo benchmark,
 * and real ones use the shared index files, or the live benchmark for NSE when those are missing.
 */
export function benchmarkFor(s: CandleSet): CandleSet | null {
  const own = get().benchmark
  if (isSynthetic(s.source)) return own?.source === s.source ? own : null
  const ex = s.instrument.exchange
  const id = BENCHMARK_FOR[ex]
  const c = useMarket.getState().indexHistory.get(id)?.candles
  if (c?.length) return { instrument: { id, exchange: ex, symbol: id, name: 'Benchmark', sector: 'Index', kind: 'index' }, timeframe: '1D', candles: c, source: 'market', asOf: c[c.length - 1].t }
  return ex === 'NSE' && !isSynthetic(own?.source) ? own : null
}

/* ── live quotes ── */

async function pollQuotes(t: number) {
  const p = provider
  const s = session
  const now = Date.now()
  if (!isCurrent(t) || !p || !pollTimer) return
  try {
    const quotes = await p.getQuotes([...get().instruments, BENCHMARK, ...[...get().extras.values()].map(e => e.instrument)])
    if (!isCurrent(t)) return
    failure = null
    if (quotes.length) polledAt = now
    recomputeIndices(now)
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
    judgeFeed(now)
  } catch (e) {
    if (e instanceof ProviderError && e.kind === 'auth') await onAuthLost(t, s, e.message)
    else if (isCurrent(t)) { failure = errText(e); judgeFeed(now) }
  }
}

/* ── the watchlist's live side ── */

/** How a live source names an NSE stock, or undefined if it does not know it. BSE stocks have no live source here. */
async function liveInstruments(entry: ProviderEntry, ids: string[]): Promise<Instrument[]> {
  const symbols = ids.filter(id => id.startsWith('NSE:')).map(id => id.slice(4))
  if (entry.instruments) return entry.instruments(symbols)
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
  const entry = currentEntry()
  if (!p || !entry || !id.startsWith('NSE:') || !canConnect()) return
  const what = `Live prices for ${id.slice(4)}`
  const unwanted = () => !isCurrent(t) || !isWatched(id) || get().sets.has(id)
  try {
    const [inst] = await liveInstruments(entry, [id])
    if (!inst || unwanted()) return
    const cs = await p.getHistoricalCandles(inst, '1D', LIVE_BARS)
    if (unwanted() || cs.candles.length < 2) return
    applied.delete(id)
    set({ instruments: [...get().instruments, inst], sets: new Map(get().sets).set(id, cs) })
    p.watch?.(inst)
    clearProblem(what)
  } catch (e) { reportProblem(what, e) }
}

export function detachLive(id: string) {
  if (currentEntry()?.synthetic) return
  const sets = new Map(get().sets)
  if (sets.delete(id)) set({ sets, instruments: get().instruments.filter(i => i.id !== id) })
  void joinOwned()
}

/** Daily candles of one stock from the live source, asked for once a day. */
export async function ownHistory(p: MarketDataProvider, source: DataSource, inst: Instrument): Promise<CandleSet> {
  const cache = cacheFor(source)
  const now = Date.now()
  const cached = await cache.get(inst.id)
  let candles = cached && cached.fetchedAt >= lastSessionClose(now) ? cached.candles : undefined
  if (!candles) {
    candles = (await p.getHistoricalCandles(inst, '1D', LIVE_BARS)).candles
    if (candles.length) await cache.put(inst.id, candles, now)
  }
  if (candles.length < 2) throw new ProviderError(`${inst.symbol} has no daily history there.`, 'api')
  return { instrument: inst, timeframe: '1D', candles: finalizeCandles(candles, now), source, asOf: candles[candles.length - 1].t }
}

/**
 * What you hold or trade gets live prices too. They go on top of the shared end-of-day candles, which costs no request; the source is
 * asked for candles only when those are missing or a day behind, as today's change would then be measured from the wrong close.
 */
async function joinOwned() {
  const t = token
  const p = provider
  const entry = currentEntry()
  if (!p || !entry || !wanted) return
  const ids = ownedIds().filter(id => id.startsWith('NSE:') && !joined.has(id) && !get().sets.has(id))
  if (!ids.length) return
  for (const id of ids) joined.add(id)
  const what = 'Live prices for your holdings'
  const missing: string[] = []
  const s = session
  try {
    const list = await liveInstruments(entry, ids)
    if (!isCurrent(t)) return
    if (list.length) await loadMarketData(['NSE'])
    for (const inst of list) {
      if (!isCurrent(t)) return
      const recent = (cs?: CandleSet) => !!cs && istDate(cs.candles.at(-1)!.t) >= istDate(lastSessionClose(Date.now()))
      try {
        if (!recent(get().extras.get(inst.id))) {
          const shared = marketSet(inst.id)
          const cs = shared && recent(shared) ? shared : await ownHistory(p, entry.id, inst)
          if (!isCurrent(t)) return
          addExtra(inst.id, cs)
        }
        p.watch?.(inst)
      } catch (e) {
        if (e instanceof ProviderError && (e.kind === 'auth' || e.kind === 'rate')) throw e
        missing.push(inst.symbol)
      }
    }
    // A source that is polled may not be asked again for a minute.
    if (!streaming) void pollQuotes(t)
    if (missing.length) reportProblem(what, new Error(`Not for ${missing.join(', ')}.`))
    else clearProblem(what)
  } catch (e) {
    // The next change to your holdings, or the next load, tries again.
    if (isCurrent(t)) for (const id of ids) joined.delete(id)
    reportProblem(what, e)
    if (e instanceof ProviderError && e.kind === 'auth') await onAuthLost(t, s, e.message)
  }
}
useHoldings.subscribe((s, prev) => { if (s.positions !== prev.positions) void joinOwned() })
useJournal.subscribe((s, prev) => { if (s.trades !== prev.trades) void joinOwned() })

export const addExtra = (id: string, cs: CandleSet) => {
  applied.delete(id)
  set({ extras: new Map(get().extras).set(id, cs) })
}

/** Stocks opened with end-of-day prices follow that data when it is updated. One with live prices on top keeps them until the day is in. */
useMarket.subscribe((s, prev) => {
  if (s.market.counts === prev.market.counts) return
  for (const [id, cs] of get().extras) {
    const fresh = cs.source === 'market' ? marketSet(id) : undefined
    if (fresh && fresh !== cs && istDate(fresh.candles.at(-1)!.t) >= istDate(cs.candles.at(-1)!.t)) addExtra(id, fresh)
  }
})

/* ── loading the selected source ── */

export async function loadMarket() {
  const t = stopLive()
  const { source } = useConnection.getState()
  const put = (p: Partial<LiveState>) => { if (isCurrent(t)) set(p) }
  set({ marketStatus: 'loading', marketError: null, feed: NO_FEED })

  const entry = currentEntry()
  if (!entry) {
    // No broker: everything comes from the shared end-of-day files. Nothing is pre-loaded; the watchlist's exchanges and those of your holdings
    // are read from this device (or downloaded once) so their stocks have prices.
    set({ instruments: [], sets: new Map(), benchmark: null, marketStatus: 'ready', feed: { ...NO_FEED, mode: 'eod' } })
    const exs = followedExchanges()
    if (exs.length) void loadMarketData(exs)
    return
  }

  if (entry.synthetic) {
    try {
      const made = entry.create(null)
      const instruments = await made.getInstruments?.() ?? []
      const sets = new Map(await Promise.all(instruments.map(async i => [i.id, await made.getHistoricalCandles(i, '1D', DEMO_BARS)] as const)))
      const benchmark = await made.getHistoricalCandles(BENCHMARK, '1D', DEMO_BARS)
      put({ instruments, sets, benchmark, marketStatus: 'ready', feed: { ...NO_FEED, mode: 'demo' } })
    } catch (e) { put({ marketStatus: 'error', marketError: errText(e) }) }
    return
  }

  const p = provider = createProvider()
  const s = session = activeSession()
  const label = entry.short
  const cache = cacheFor(source)
  const now = Date.now()
  let instruments: Instrument[] = []
  const load = (from: MarketDataProvider | null) => loadHistories({
    source, provider: from, instruments, benchmark: BENCHMARK, bars: LIVE_BARS, now, cache, cancelled: () => !isCurrent(t),
    onProgress: (done, total) => { if (from && isCurrent(t)) setFeed({ progress: { done, total } }) },
  })
  try {
    instruments = await liveInstruments(entry, useWatchlist.getState().shortlist.map(i => i.instrumentId)).catch(e => {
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
      set({ marketStatus: 'error', feed: NO_FEED, marketError: result.warnings[0] ?? `No ${label} data on this device yet. Connect ${label} under More, Price source, or switch to demo data.` })
      return
    }
    const connected = !!p && !result.authExpired
    set({
      // A stock removed from the watchlist during the load is left out.
      instruments: instruments.filter(i => result.sets.has(i.id) && isWatched(i.id)),
      sets: new Map([...result.sets].filter(([id]) => isWatched(id))),
      benchmark: result.benchmark, marketStatus: 'ready',
      feed: {
        // Prices count as live only once some arrive (see judgeFeed); history alone is end-of-day.
        mode: !connected ? 'cached' : result.stale ? 'stale' : 'live',
        updatedAt: null, progress: null,
        message: !connected ? (get().feed.message ?? 'Not connected. Showing data saved on this device.') : result.warnings[0] ?? null,
      },
    })
    if (!connected) return
    stopped = false
    wanted = { t, p, entry }
    tendLive()
    void loadOwnIndices(t, p, source, label, now)
    // Stocks starred while this load was running were not part of it.
    const loaded = new Set(instruments.map(i => i.id))
    for (const w of useWatchlist.getState().shortlist) if (!loaded.has(w.instrumentId)) void attachLive(w.instrumentId)
    void joinOwned()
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
