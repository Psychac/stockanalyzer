import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG } from '../../../src/config/schema.js'
import { signalsOf } from '../../../src/domain/backtest.js'
import { STRATEGIES } from '../../../src/domain/trade.js'
import { istDate } from '../../../src/domain/time.js'
import type { CandleSet } from '../../../src/domain/types.js'
import { demoProvider } from '../../../src/providers/demo.js'
import { backtestJob } from '../jobs/backtest.js'
import type { JobContext } from '../job.js'
import upstox from '../sources/upstoxIndices.js'
import type { Net } from '../source.js'
import { OLDER_INDEX, type ArchiveStock, type OlderIndex, type Shard } from './archive.js'
import { NotReady, longTest, rawSet } from './longTest.js'
import { memoryStore } from './store.js'

const paise = (x: number) => Math.round(x * 100)
const stockOf = (set: CandleSet, more: Partial<ArchiveStock> = {}): ArchiveStock => ({
  sym: set.instrument.symbol, isin: 'INE000A01011', at: 0, v: set.candles.map(c => c.v),
  o: set.candles.map(c => paise(c.o)), h: set.candles.map(c => paise(c.h)), l: set.candles.map(c => paise(c.l)), c: set.candles.map(c => paise(c.c)), ...more,
})
const config = { ...DEFAULT_CONFIG, scanners: { ...DEFAULT_CONFIG.scanners, minPrice: null, minAvgTradedValueCr: null } }
let store: ReturnType<typeof memoryStore>, sets: CandleSet[], dates: string[]

beforeEach(async () => {
  store = memoryStore()
  const list = (await demoProvider.getInstruments!()).slice(0, 6)
  sets = await Promise.all(list.map(i => demoProvider.getHistoricalCandles(i, '1D', 700)))
  dates = sets[0].candles.map(c => istDate(c.t))
  const shard = (from: number, to: number, more: Record<string, ArchiveStock> = {}): Shard => ({ version: 1, dates, stocks: { ...Object.fromEntries(sets.slice(from, to).map(s => [s.instrument.id, stockOf(s)])), ...more } })
  // One that stopped trading half way, and a fund.
  const half = stockOf(sets[5]), cut = 400
  for (const k of ['o', 'h', 'l', 'c', 'v'] as const) half[k].length = cut
  await store.putJson('older/a', shard(0, 3))
  await store.putJson('older/b', shard(3, 5, { 'NSE:GONE': { ...half, sym: 'GONE' }, 'NSE:GOLDBEES': stockOf(sets[5], { sym: 'GOLDBEES', isin: 'INF000A01011' }) }))
  await store.putJson('older/i', { date: dates.at(-1), items: [{ id: DEFAULT_CONFIG.regime.index, name: 'x', bars: dates.map((d, i) => [d, 1000 + i, 1000 + i, 1000 + i, 1000 + i]) }] })
  await store.putJson(OLDER_INDEX, { version: 1, ex: { NSE: { from: dates[0], to: dates.at(-1)!, files: ['older/a', null, 'older/b'] } }, indices: 'older/i' } satisfies OlderIndex)
})

describe('the test of all years', () => {
  it('covers every company, those that are gone too, but no funds', async () => {
    const { test, done } = await longTest(store, config, 7, { now: () => 5, budgetMs: 1e9 })
    expect(done).toBe(true)
    expect(test).toMatchObject({ to: dates.at(-1), stocks: 6, gone: 1, version: 7, ranAt: 5 })
    expect(Object.keys(test.reports)).toEqual(['all', ...STRATEGIES.map(s => s.id)])
    expect(test.reports.all!.all.stats!.closed).toBeGreaterThan(5)
    // The same signals as the app finds in the same prices.
    const from = test.reports.all!.all.from
    const same = [...sets.slice(0, 5), { ...sets[5], candles: sets[5].candles.slice(0, 400) }].flatMap(s => signalsOf(s, STRATEGIES, [2, 3], from, config.scanners))
    expect(test.signals).toBe(same.length)
    expect(JSON.stringify(test).length).toBeLessThan(60_000)
  })
  it('finishes one part a call when time is short, with the same result', async () => {
    const whole = (await longTest(store, config, 7, { now: () => 0, budgetMs: 1e9 })).test
    // Each look at the clock is 20 seconds later.
    let t = 0
    const job = backtestJob(() => store, () => (t += 20_000))
    const ctx: JobContext = { config, version: 7, trigger: 'manual', resumed: false, budgetMs: 150_000, progress: () => undefined }
    const first = await job.run({}, ctx)
    expect(first.state).toBe('more')
    let last = first
    for (let i = 0; last.state === 'more' && i < 5; i++) last = await job.run({}, { ...ctx, resumed: true, before: last.output })
    expect(last.state).toBe('done')
    expect((last.output as typeof whole).reports).toEqual(whole.reports)
    expect((last.output as typeof whole).signals).toBe(whole.signals)
    // Other settings in between: what was finished no longer counts.
    const other = await longTest(store, config, 8, { now: () => 0, budgetMs: 1e9, before: { ...whole, reports: { all: null } } })
    expect(other.test.reports.all).not.toBeNull()
  })
  it('says what is missing', async () => {
    await expect(longTest(memoryStore(), config, null, { now: () => 0, budgetMs: 1e9 })).rejects.toThrow(NotReady)
    store.files.delete('older/i')
    await expect(longTest(store, config, null, { now: () => 0, budgetMs: 1e9 })).rejects.toThrow('too few days of the index')
    await expect(longTest(store, config, null, { now: () => 0, budgetMs: 1e9 })).rejects.toThrow(NotReady)
  })
  it('counts days without a trade, as the average of what is traded needs them', () => {
    const s: ArchiveStock = { sym: 'A', at: 1, o: [100, 0, 0, 200], h: [100, 0, 0, 200], l: [100, 0, 0, 200], c: [100, 0, 0, 200], v: [1, 0, 0, 1], f: [['2026-10-05', 1, 2, 'Bonus 1:1']] }
    const set = rawSet('NSE:A', s, [0, 1, 2, 3, 4])!
    expect(set.candles.map(c => [c.t, c.c, c.gap])).toEqual([[1, 1, undefined], [4, 2, 2]])
    expect(set.events).toEqual([{ date: '2026-10-05', factor: 0.5, what: 'Bonus 1:1' }])
  })
})

it('asks for the years of an index in pieces of ten, without a gap', async () => {
  const urls: string[] = []
  const net = { fetchJson: async (url: string) => { urls.push(url.split('/').slice(-2).join(' ')); return { status: 200, json: { data: { candles: urls.length === 1 ? [['2026-01-02T00:00:00+05:30', 1, 2, 1, 2]] : [] } } } } } as unknown as Net
  const one = { ...DEFAULT_CONFIG.market, indices: DEFAULT_CONFIG.market.indices.slice(0, 1) }
  const raw = await upstox.fetch(net, '2026-12-30', one, '2005-01-01')
  expect(urls).toEqual(['2026-12-30 2017-02-20', '2017-02-19 2007-04-13', '2007-04-12 2005-01-01'])
  expect(upstox.parse(raw)).toEqual([{ id: 'NSE:NIFTY50', name: 'Nifty 50', bars: [['2026-01-02', 1, 2, 1, 2]] }, expect.objectContaining({ problem: 'no bars returned' }), expect.objectContaining({ problem: 'no bars returned' })])
  urls.length = 0
  await upstox.fetch(net, '2026-12-30', one)
  expect(urls).toEqual(['2026-12-30 2025-11-25'])
})
