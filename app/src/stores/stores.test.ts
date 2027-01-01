import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Candle, CandleSet, DataSource, Instrument } from '../domain/types'
import { sessionOpen } from '../domain/time'
import { ProviderError } from '../providers/errors'
import type { MarketDataProvider, Quote } from '../providers/types'

/** A Wednesday in market hours, so quotes are polled. */
const NOW = Date.parse('2026-12-23T11:00:00+05:30')

const h = vi.hoisted(() => {
  Object.assign(globalThis, {
    location: { hash: '' }, history: { pushState: () => undefined }, window: { addEventListener: () => undefined }, document: { visibilityState: 'visible' },
  })
  return { provider: null as unknown, manifest: null as unknown, sync: null as unknown }
})

vi.mock('../db/db', () => {
  const table = () => ({ put: async () => undefined, update: async () => undefined, delete: async () => undefined, toArray: async () => [], orderBy: () => ({ reverse: () => ({ toArray: async () => [] }) }) })
  const nothing = async () => undefined
  return {
    db: { shortlist: table(), scanners: table(), scanRuns: table() },
    cacheFor: () => ({ get: nothing, put: nothing }), marketCache: { get: nothing, put: nothing },
    DEFAULT_SETTINGS: {}, saveSettings: nothing, loadSettings: async () => ({}), record: nothing, onRecorded: () => undefined, loadMarketMeta: async () => ({}), clearMarketCache: nothing,
    saveDataSource: nothing, saveLogin: nothing, clearSession: nothing, loadLogin: async () => null, loadDataSource: async () => 'market',
  }
})
vi.mock('../providers/fyers/provider', () => ({ FyersProvider: class { constructor() { return h.provider as object } } }))
vi.mock('../market/client', async original => ({
  ...(await original<typeof import('../market/client')>()),
  fetchManifest: async () => h.manifest,
  fetchSearchIndex: async () => null,
  syncExchange: (...a: unknown[]) => (h.sync as (...a: unknown[]) => unknown)(...a),
}))

import { restar, setSource, star, unstar } from './app'
import { dropSession, loginOf, patchLogin, useConnection } from './connection'
import { benchmarkFor, loadMarket, reconnectLive, resetLive, tendLive, useLive } from './live'
import { positionsOf } from '../domain/holdings'
import { useHoldings } from './holdings'
import { clearMarketData, historyOf, loadMarketData, useMarket } from './market'
import { openMarketStock, setFor, useStocks } from './stocks'
import { runWatchlistScan, useScanners } from './scanners'
import { useWatchlist, watchedExchanges } from './watchlist'
import { PRESETS } from '../domain/presets'

const deferred = <T,>() => { let resolve!: (v: T) => void, reject!: (e: unknown) => void; const promise = new Promise<T>((a, b) => { resolve = a; reject = b }); return { promise, resolve, reject } }
const settle = () => vi.advanceTimersByTimeAsync(0)
const bar = (date: string, c: number): Candle => ({ t: sessionOpen(date), o: c, h: c, l: c, c, v: 1, closed: true })
const BARS = [bar('2026-12-21', 100), bar('2026-12-22', 101)]
const setOf = (instrument: Instrument, source: DataSource, candles = BARS): CandleSet => ({ instrument, timeframe: '1D', candles, source, asOf: candles[candles.length - 1].t })
const quote = (id: string, ltp: number): Quote => ({ instrumentId: id, ltp, prevClose: 101, at: NOW, source: 'fyers' })
const watch = (...ids: string[]) => useWatchlist.setState({ shortlist: ids.map(instrumentId => ({ instrumentId, status: 'watching', note: '', addedAt: 1, source: 't' })) })
const session = () => ({ appId: 'A', accessToken: 'T', expiresAt: NOW + 3_600_000 })
const fakeProvider = (over: Partial<MarketDataProvider> = {}): MarketDataProvider => ({
  id: 'fyers', label: 'FYERS', isLive: true, connect: async () => undefined, disconnect: async () => undefined, getConnectionStatus: () => ({ state: 'connected', since: 0 }),
  getHistoricalCandles: async i => setOf(i, 'fyers'), getQuotes: async () => [], ...over,
})
const lastClose = (id: string) => useLive.getState().sets.get(id)?.candles.at(-1)?.c
const sources = () => new Set([...useLive.getState().sets.values()].map(s => s.source))

beforeEach(() => {
  vi.useFakeTimers({ now: NOW })
  patchLogin('fyers', { session: session() })
  useConnection.setState({ source: 'market' })
  watch('NSE:TCS')
  useScanners.setState({ runs: {} })
  resetLive()
})
afterEach(async () => {
  watch()
  await setSource('market') // stops timers left by a live source
  vi.useRealTimers()
})

describe('switching the data source', () => {
  it('drops a slow load from the source that was left', async () => {
    const slow = deferred<CandleSet>()
    h.provider = fakeProvider({ getHistoricalCandles: () => slow.promise })
    const first = setSource('fyers')
    await settle()
    await setSource('demo')
    slow.resolve(setOf({ id: 'NSE:TCS', exchange: 'NSE', symbol: 'TCS', name: 'TCS', sector: 'IT', kind: 'equity' }, 'fyers'))
    await first
    expect(sources()).toEqual(new Set(['demo']))
    expect(useLive.getState().feed.mode).toBe('demo')
  })

  it('stops asking the broker once nobody is waiting', async () => {
    watch('NSE:A', 'NSE:B', 'NSE:C')
    const slow = deferred<CandleSet>()
    const history = vi.fn((_i: Instrument) => slow.promise)
    h.provider = fakeProvider({ getHistoricalCandles: history })
    const first = setSource('fyers')
    await settle()
    await setSource('demo')
    slow.resolve(setOf(history.mock.calls[0][0], 'fyers'))
    await first
    expect(history).toHaveBeenCalledTimes(1)
  })

  it('takes the old prices off the screen before the new source has answered', async () => {
    await setSource('demo')
    expect(useLive.getState().sets.size).toBeGreaterThan(0)
    h.provider = fakeProvider({ connect: () => new Promise(() => undefined) })
    void setSource('fyers')
    expect(useLive.getState()).toMatchObject({ sets: new Map(), extras: new Map(), benchmark: null, marketStatus: 'loading' })
  })

  it('drops quotes that arrive after the switch', async () => {
    const late = deferred<Quote[]>()
    h.provider = fakeProvider({ getQuotes: () => late.promise })
    await setSource('fyers')
    await setSource('demo')
    const before = lastClose('NSE:TCS')
    late.resolve([quote('NSE:TCS', 9999)])
    await settle()
    expect(lastClose('NSE:TCS')).toBe(before)
    expect(useLive.getState().feed.mode).toBe('demo')
  })

  it('a late sign-in failure does not touch the new source', async () => {
    const connect = deferred<void>()
    h.provider = fakeProvider({ connect: () => connect.promise })
    const first = setSource('fyers')
    await settle()
    await setSource('demo')
    connect.reject(new ProviderError('expired', 'auth'))
    await first
    expect(useLive.getState().feed).toMatchObject({ mode: 'demo', message: null })
    expect(loginOf('fyers').session).toBeNull()
  })
})

describe('live prices that stop', () => {
  /** A socket: `tick` delivers a price now, `drop` breaks the connection. */
  const socket = () => {
    let status = { failed: false, message: null as string | null, lastAt: null as number | null }
    let quotes: Quote[] = []
    let running = false
    const starts = vi.fn(() => { running = true; quotes = []; status = { failed: false, message: null, lastAt: null } })
    h.provider = fakeProvider({ startStream: starts, stopStream: () => { running = false }, streamStatus: () => status, getQuotes: async () => quotes })
    return {
      starts, running: () => running,
      tick: (ltp: number) => { quotes = [{ ...quote('NSE:TCS', ltp), at: Date.now() }]; status = { failed: false, message: null, lastAt: Date.now() } },
      drop: () => { status = { ...status, failed: true, message: 'socket closed' } },
    }
  }
  const feed = () => useLive.getState().feed
  const pass = (s: number) => vi.advanceTimersByTimeAsync(s * 1000)
  const look = (visibilityState: string) => { Object.assign(document, { visibilityState }); tendLive() }
  const clock = (time: string) => vi.setSystemTime(Date.parse(`2026-12-23T${time}+05:30`))
  afterEach(() => { Object.assign(document, { visibilityState: 'visible' }) })

  it('are live from the first one, stale after 30 seconds of silence, and live again with the next', async () => {
    const s = socket()
    await setSource('fyers')
    await pass(2)
    expect(feed()).toMatchObject({ updatedAt: null }) // connected, nothing has arrived
    s.tick(110)
    await pass(1)
    expect(feed()).toMatchObject({ mode: 'live', updatedAt: NOW + 2000 })
    await pass(28)
    expect(feed().mode).toBe('live')
    await pass(1)
    expect(feed()).toMatchObject({ mode: 'stale', updatedAt: NOW + 2000, message: 'Live prices have stopped. Trying again by itself.' })
    s.tick(111)
    await pass(1)
    expect(feed()).toMatchObject({ mode: 'live', message: null })
  })
  it('are stale at once when the connection drops', async () => {
    const s = socket()
    await setSource('fyers')
    s.tick(110)
    await pass(1)
    s.drop()
    await pass(1)
    expect(feed()).toMatchObject({ mode: 'stale', message: 'Live prices have stopped (socket closed). Trying again by itself.' })
    reconnectLive()
    expect(s.starts).toHaveBeenCalledTimes(2)
    expect(feed()).toMatchObject({ mode: 'live', updatedAt: null })
  })
  it('hold no connection in the background, and start again on return', async () => {
    const s = socket()
    await setSource('fyers')
    expect(s.running()).toBe(true)
    look('hidden')
    expect(s.running()).toBe(false)
    await pass(600)
    expect(s.starts).toHaveBeenCalledTimes(1)
    look('visible')
    expect(s.starts).toHaveBeenCalledTimes(2)
    expect(feed()).toMatchObject({ mode: 'live', updatedAt: null }) // not the time from before
  })
  it('may be silent during the closing auction, and end with the day without a warning', async () => {
    const s = socket()
    patchLogin('fyers', { session: { ...session(), expiresAt: NOW + 86_400_000 } })
    await setSource('fyers')
    clock('15:30:00')
    s.tick(110)
    await pass(300)
    expect(feed().mode).toBe('live')
    s.drop()
    await pass(1)
    expect(feed().mode).toBe('stale')
    clock('15:45:00')
    await pass(1)
    expect(s.running()).toBe(false)
    expect(feed()).toMatchObject({ mode: 'live', message: null })
  })
  it('are not called live once the login has expired', async () => {
    const s = socket()
    await setSource('fyers')
    s.tick(110)
    await pass(1)
    clock('12:00:00') // when the test session ends
    await pass(1)
    expect(s.running()).toBe(false)
    expect(feed()).toMatchObject({ mode: 'cached', message: 'Your FYERS session expired. Reconnect to refresh prices.' })
  })
  it('start by themselves when the market opens', async () => {
    const s = socket()
    clock('09:14:30')
    await setSource('fyers')
    await pass(20)
    expect(s.running()).toBe(false)
    await pass(11)
    expect(s.running()).toBe(true)
  })
  it('that are polled each minute are late only after a missed turn, and say why a poll failed', async () => {
    const getQuotes = vi.fn(async () => [quote('NSE:TCS', 110)])
    h.provider = fakeProvider({ getQuotes })
    await setSource('fyers')
    await pass(59)
    expect(feed()).toMatchObject({ mode: 'live', updatedAt: NOW })
    getQuotes.mockRejectedValueOnce(new ProviderError('FYERS did not answer.', 'network'))
    await pass(1)
    expect(feed()).toMatchObject({ mode: 'stale', message: 'Live prices have stopped (FYERS did not answer). Trying again by itself.' })
    await pass(60)
    expect(feed().mode).toBe('live')
    look('hidden')
    await pass(600)
    expect(getQuotes).toHaveBeenCalledTimes(3)
  })
})

describe('changes during a poll', () => {
  it('keeps a removed stock removed, and still updates the others', async () => {
    watch('NSE:TCS', 'NSE:INFY')
    const late = deferred<Quote[]>()
    h.provider = fakeProvider({ getQuotes: () => late.promise })
    await setSource('fyers')
    await unstar('NSE:TCS')
    late.resolve([quote('NSE:TCS', 150), quote('NSE:INFY', 151)])
    await settle()
    expect([...useLive.getState().sets.keys()]).toEqual(['NSE:INFY'])
    expect(lastClose('NSE:INFY')).toBe(151)
  })

  it('keeps a stock starred while the quotes were on their way', async () => {
    const late = deferred<Quote[]>()
    h.provider = fakeProvider({ getQuotes: () => late.promise })
    await setSource('fyers')
    await star('NSE:INFY', 't')
    await settle()
    late.resolve([quote('NSE:TCS', 150)])
    await settle()
    expect([...useLive.getState().sets.keys()].sort()).toEqual(['NSE:INFY', 'NSE:TCS'])
    expect(lastClose('NSE:TCS')).toBe(150)
  })
})

it('loads a stock that was starred while the source was still loading', async () => {
  const slow = deferred<void>()
  h.provider = fakeProvider({ connect: () => slow.promise })
  const load = setSource('fyers')
  await settle()
  await star('NSE:INFY', 't')
  slow.resolve()
  await load
  await settle()
  expect([...useLive.getState().sets.keys()].sort()).toEqual(['NSE:INFY', 'NSE:TCS'])
})

it('never asks a broker or a scan for an index you follow, nor loads an exchange for it', async () => {
  watch('NSE:TCS', 'NSE:NIFTY50', 'BSE:SENSEX')
  const asked: string[] = []
  h.provider = fakeProvider({ getHistoricalCandles: async i => { asked.push(i.id); return setOf(i, 'fyers') } })
  await setSource('fyers')
  await star('NSE:NIFTYBANK', 't')
  await settle()
  expect([...useLive.getState().sets.keys()]).toEqual(['NSE:TCS'])
  expect(asked.filter(id => id !== 'NSE:TCS')).toHaveLength(1) // the benchmark
  expect(watchedExchanges()).toEqual(['NSE'])
  const scan = runWatchlistScan(PRESETS[0])
  await vi.advanceTimersByTimeAsync(1000)
  await scan
  expect(useScanners.getState().runs[PRESETS[0].id].results.map(r => r.instrumentId)).toEqual(['NSE:TCS'])
})

it('puts a removed stock back with its group and note', async () => {
  await setSource('market')
  const item = { instrumentId: 'NSE:TCS', status: 'ready' as const, note: 'mine', addedAt: 5, source: 't' }
  useWatchlist.setState({ shortlist: [item] })
  await unstar('NSE:TCS')
  expect(useWatchlist.getState().shortlist).toEqual([])
  await restar(item)
  await restar(item)
  expect(useWatchlist.getState().shortlist).toEqual([item])
})

it('refreshing the same source keeps the current prices until new ones arrive', async () => {
  h.provider = fakeProvider()
  await setSource('fyers')
  h.provider = fakeProvider({ connect: () => new Promise(() => undefined) })
  void loadMarket()
  expect(lastClose('NSE:TCS')).toBe(101)
})

it('a rejected session does not remove the one that replaced it', async () => {
  const old = loginOf('fyers').session
  const fresh = session()
  patchLogin('fyers', { session: fresh })
  await dropSession(old)
  expect(loginOf('fyers').session).toBe(fresh)
})

it('never measures demo prices against a real index, or the reverse', async () => {
  await setSource('demo')
  useMarket.setState({ indexHistory: new Map([['NSE:NIFTY500', { name: 'Nifty 500', candles: BARS }]]) })
  const i: Instrument = { id: 'NSE:X', exchange: 'NSE', symbol: 'X', name: 'X', sector: '', kind: 'equity' }
  expect(benchmarkFor(setOf(i, 'demo'))?.source).toBe('demo')
  expect(benchmarkFor(setOf(i, 'market'))?.instrument.id).toBe('NSE:NIFTY500')
  useMarket.setState({ indexHistory: new Map() })
  expect(benchmarkFor(setOf(i, 'market'))).toBeNull()
})

it('drops a watchlist scan when the source changes part-way', async () => {
  await setSource('demo')
  const cfg = PRESETS[0]
  const scan = runWatchlistScan(cfg)
  await setSource('market')
  await vi.advanceTimersByTimeAsync(10)
  await scan
  expect(useScanners.getState().runs[cfg.id]).toBeUndefined()
})

describe('market-wide data', () => {
  beforeEach(async () => {
    await clearMarketData()
    h.manifest = { latestDate: '2026-12-22', snapshots: {}, deltas: [], urls: {} }
  })
  const history = { dates: ['2026-12-22'], stocks: {} }

  it('downloads once when two callers want the same exchange', async () => {
    const sync = vi.fn(async () => ({ history, date: '2026-12-22', rev: 0, kind: 'snapshot' }))
    h.sync = sync
    expect(await Promise.all([loadMarketData(['NSE']), loadMarketData(['NSE'])])).toEqual([true, true])
    expect(sync).toHaveBeenCalledTimes(1)
  })

  const stock = (closes: number[]) => ({ version: 1, dates: ['2026-12-21', '2026-12-22', '2026-12-23'].slice(0, closes.length), stocks: { 'NSE:X': { id: 'NSE:X', ex: 'NSE', sym: 'X', ...Object.fromEntries(['o', 'h', 'l', 'c', 'v'].map(k => [k, closes.map(c => c * 100)])) } } })
  it('loads the same days again once they were published again, as after a rebuild', async () => {
    const sync = vi.fn(async (_ex: unknown, m: { snapshots: { NSE: { rev: number } } }) => ({ history: { version: 1, dates: [], stocks: {} }, date: '2026-12-22', rev: m.snapshots.NSE.rev, kind: 'snapshot' }))
    h.sync = sync
    const publish = (rev: number) => { h.manifest = { latestDate: '2026-12-22', snapshots: { NSE: { file: 'f', date: '2026-12-22', rev } }, deltas: [], urls: {} } }
    publish(16)
    await loadMarketData(['NSE'])
    await loadMarketData(['NSE'])
    expect(sync).toHaveBeenCalledTimes(1)
    publish(17)
    await loadMarketData(['NSE'])
    await loadMarketData(['NSE'])
    expect(sync).toHaveBeenCalledTimes(2)
  })
  it('gives an opened stock the new day when it comes, and does not put an older day over live prices', async () => {
    h.sync = async () => ({ history: stock([10, 11]), date: '2026-12-22', rev: 0, kind: 'snapshot' })
    await openMarketStock('NSE:X')
    expect(setFor('NSE:X')?.candles.at(-1)?.c).toBe(11)
    const update = async (closes: number[], latestDate: string) => {
      h.manifest = { latestDate, snapshots: {}, deltas: [], urls: {} }
      h.sync = async () => ({ history: stock(closes), date: latestDate, rev: 0, kind: 'deltas' })
      await loadMarketData(['NSE'])
    }
    const cs = setFor('NSE:X')!
    useLive.setState({ extras: new Map([['NSE:X', { ...cs, candles: [...cs.candles, bar('2026-12-23', 99)] }]]) })
    await update([10, 11], '2026-12-22b')
    expect(setFor('NSE:X')?.candles.at(-1)?.c).toBe(99)
    await update([10, 11, 12], '2026-12-23')
    expect(setFor('NSE:X')?.candles.at(-1)?.c).toBe(12)
  })
  describe('live prices for holdings', () => {
    const hold = (...ids: string[]) => useHoldings.setState({ positions: positionsOf(ids.map((instrumentId, i) => ({ id: String(i), account: 'Groww', instrumentId, name: instrumentId, side: 'buy', date: '2026-01-05', quantity: 1, amountPaise: 100, chargesPaise: 0, addedAt: 1, source: 'manual' }))) })
    const asked = vi.fn((_i: Instrument) => undefined)
    const quoted = vi.fn((_i: string[]) => undefined)
    const connect = async (over: Partial<MarketDataProvider> = {}) => {
      h.provider = fakeProvider({ getHistoricalCandles: async i => { asked(i); return setOf(i, 'fyers') }, getQuotes: async l => { quoted(l.map(i => i.id)); return l.map(i => quote(i.id, 150)) }, ...over })
      await setSource('fyers')
      await settle()
    }
    const pass = () => vi.advanceTimersByTimeAsync(60_000)
    const closes = (id: string) => setFor(id)?.candles.map(c => c.c)
    beforeEach(() => {
      watch()
      asked.mockClear()
      quoted.mockClear()
      h.sync = async () => ({ history: stock([10, 11]), date: '2026-12-22', rev: 0, kind: 'snapshot' })
    })
    afterEach(() => useHoldings.setState({ positions: [] }))

    it('go on top of the end-of-day prices, without asking the source for candles', async () => {
      hold('NSE:X', 'BSE:Y')
      await connect()
      // At once, not a minute later.
      expect(closes('NSE:X')).toEqual([10, 11, 150])
      expect(setFor('NSE:X')?.candles.at(-1)?.closed).toBe(false)
      expect(asked.mock.calls.map(([i]) => i.id)).not.toContain('NSE:X')
      // BSE has no live source, and is not asked for.
      expect(quoted.mock.calls.flat(2)).not.toContain('BSE:Y')
    })
    it('start from the source when the end-of-day prices are a day behind, or do not have the stock', async () => {
      h.sync = async () => ({ history: stock([10]), date: '2026-12-21', rev: 0, kind: 'snapshot' })
      hold('NSE:X', 'NSE:TINY')
      await connect()
      await pass()
      expect(closes('NSE:X')).toEqual([100, 101, 150])
      expect(closes('NSE:TINY')).toEqual([100, 101, 150])
    })
    it('come for a stock added while connected, and stay when it leaves the watchlist', async () => {
      await connect()
      hold('NSE:X')
      await settle()
      await pass()
      expect(closes('NSE:X')).toEqual([10, 11, 150])
      await star('NSE:X', 't')
      useHoldings.setState({ positions: [...useHoldings.getState().positions] })
      await settle()
      await unstar('NSE:X')
      await pass()
      expect(closes('NSE:X')?.at(-1)).toBe(150)
    })
    it('of one stock that fails do not hold up the others', async () => {
      hold('NSE:GONE', 'NSE:X')
      await connect({ getHistoricalCandles: async i => { if (i.id === 'NSE:GONE') throw new Error('no such stock'); return setOf(i, 'fyers') } })
      await pass()
      expect(closes('NSE:GONE')).toBeUndefined()
      expect(closes('NSE:X')).toEqual([10, 11, 150])
    })
    it('are dropped with the source that brought them', async () => {
      hold('NSE:X')
      await connect()
      await pass()
      await setSource('market')
      await loadMarketData(['NSE'])
      expect(closes('NSE:X')).toEqual([10, 11])
    })
  })
  it('says so when a stock is not in the data that is loaded', async () => {
    h.sync = async () => ({ history: stock([10, 11]), date: '2026-12-22', rev: 0, kind: 'snapshot' })
    await loadMarketData(['NSE'])
    await openMarketStock('NSE:GONE')
    expect(useStocks.getState().extraStatus).toMatchObject({ id: 'NSE:GONE', state: 'error', message: expect.stringContaining('no recent') })
  })

  it('stays cleared when cleared during a download', async () => {
    const slow = deferred<unknown>()
    h.sync = () => slow.promise
    const load = loadMarketData(['NSE'])
    const clear = clearMarketData()
    slow.resolve({ history, date: '2026-12-22', rev: 0, kind: 'snapshot' })
    await Promise.all([load, clear])
    expect(historyOf('NSE')).toBeUndefined()
    expect(useMarket.getState().market.status).toBe('idle')
  })

  it('carries on after a failed download', async () => {
    h.sync = async () => { throw new Error('offline') }
    expect(await loadMarketData(['NSE'])).toBe(false)
    expect(useMarket.getState().market).toMatchObject({ status: 'error', message: 'offline' })
    h.sync = async () => ({ history, date: '2026-12-22', rev: 0, kind: 'snapshot' })
    expect(await loadMarketData(['NSE'])).toBe(true)
  })
})
