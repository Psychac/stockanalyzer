import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { OLDER_INDEX, shardOf, type OlderIndex, type Shard } from '../../api/_lib/data/archive'
import type { History, Stock } from '../../api/_lib/data/history'
import { db, olderCache } from '../db/db'
import { MarketUnavailable, toCandleSet, type Net } from './client'
import { fetchOlder, fetchOlderCloses, fetchOlderIndex, joinOlder, withOlder, type OlderStock } from './older'

const flat = (c: number[]) => ({ o: c, h: c, l: c, c, v: c.map(x => (x ? 100 : 0)) })
const older = (dates: string[], c: number[], more: Partial<OlderStock['stock']> = {}): OlderStock => ({ dates, stock: { sym: 'A', at: 0, ...flat(c), ...more } })
const history = (dates: string[], c: number[], more: Partial<Stock> = {}): History => ({ version: 1, dates, stocks: { 'NSE:A': { id: 'NSE:A', ex: 'NSE', sym: 'A', name: 'A Ltd', ...flat(c), ...more } } })
const closes = (h: History) => toCandleSet(h, 'NSE:A')!.candles.map(c => c.c)

describe('joining the older years', () => {
  it('meets at the first published bar, with every split counted once', () => {
    // ₹40, halved on the 2nd (archive only), halved again on the 5th (both know it), again on the 6th (published only).
    const a = older(['2025-01-01', '2025-01-02', '2025-01-03', '2025-01-05'], [4000, 2000, 2000, 1000], { f: [['2025-01-02', 1, 2, 'Bonus 1:1'], ['2025-01-05', 1, 2]], d: [-1, 30, 31, 32] })
    const h = history(['2025-01-03', '2025-01-05', '2025-01-06'], [2000, 1000, 500], { f: [['2025-01-05', 1, 2, 'Split'], ['2025-01-06', 1, 2]] })
    const j = joinOlder(h, 'NSE:A', a, '2025-01-05') as History
    expect(j.dates).toEqual(['2025-01-01', '2025-01-02', '2025-01-03', '2025-01-05', '2025-01-06'])
    expect(j.stocks['NSE:A'].f).toEqual([['2025-01-02', 1, 2, 'Bonus 1:1'], ['2025-01-05', 1, 2, 'Split'], ['2025-01-06', 1, 2]])
    expect(j.stocks['NSE:A'].d).toEqual([-1, 30, -1, -1, -1])
    expect(closes(j)).toEqual([5, 5, 5, 5, 5])
  })
  it('keeps a split on the very day they meet, which the published prices no longer have', () => {
    const a = older(['2025-01-01', '2025-01-02'], [2000, 1000], { f: [['2025-01-02', 1, 2]] })
    expect(closes(joinOlder(history(['2025-01-02', '2025-01-03'], [1000, 1000]), 'NSE:A', a, '2025-01-02') as History)).toEqual([10, 10, 10])
  })
  it('refuses to leave a hole', () => {
    const a = older(['2025-01-01'], [1000])
    expect(joinOlder(history(['2025-01-02', '2025-01-03'], [0, 1000]), 'NSE:A', a, '2025-01-01')).toBe('behind')
    expect(closes(joinOlder(history(['2025-01-02', '2025-01-03'], [0, 1000]), 'NSE:A', a, '2025-01-02') as History)).toEqual([10, 10])
    // The archive must reach the published prices, else nobody knows what lies between.
    expect(joinOlder(history(['2025-06-02'], [1000]), 'NSE:A', a, '2025-01-01')).toBe('behind')
  })
  it('has nothing for a stock that is new', () => {
    expect(joinOlder(history(['2025-01-02'], [1000]), 'NSE:A', older(['2025-01-02'], [1000]), '2025-01-02')).toBeNull()
  })
  it('leaves the bars on the chart as they are, a live one too', () => {
    const h = history(['2025-01-02', '2025-01-03'], [1000, 1000])
    const set = toCandleSet(h, 'NSE:A')!
    const live = { ...set, candles: [...set.candles.slice(0, -1), { ...set.candles[1], c: 11, closed: false }] }
    const all = toCandleSet(joinOlder(h, 'NSE:A', older(['2025-01-01'], [900]), '2025-01-02') as History, 'NSE:A')!
    expect(withOlder(live, all).candles.map(c => c.c)).toEqual([9, 10, 11])
  })
})

describe('getting them', () => {
  const N = shardOf('NSE:A', 4)
  const index = (file: string): OlderIndex => ({ version: 1, ex: { NSE: { from: '2025-01-01', to: '2025-01-03', files: [0, 1, 2, 3].map(i => (i === N ? file : null)) } } })
  let asked: string[], online: boolean, now: OlderIndex
  const shard: Shard = { version: 1, dates: ['2025-01-01', '2025-01-02', '2025-01-03'], stocks: { 'NSE:A': { sym: 'A', at: 1, ...flat([500, 600]) } } }
  const net: Net = {
    json: async <T>() => { if (!online) throw new Error('offline'); return { urls: { x: 'https://files.test/data/snapshot-NSE.json.gz' } } as T },
    gz: async <T>(url: string) => {
      asked.push(url)
      if (url.endsWith(OLDER_INDEX)) return now as T
      if (!online) throw new MarketUnavailable('offline')
      return shard as T
    },
  }
  beforeEach(async () => { asked = []; online = true; now = index('older/one.json.gz'); await db.older.clear(); await db.settings.clear() })

  it('downloads a shard once, and works without a connection after that', async () => {
    const i = (await fetchOlderIndex(olderCache, net))!
    const got = await fetchOlder('NSE:A', i, olderCache, net)
    expect(got).toEqual({ dates: ['2025-01-02', '2025-01-03'], stock: { sym: 'A', at: 0, ...flat([500, 600]) } })
    expect(asked).toEqual(['https://files.test/data/older/index.json.gz', 'https://files.test/data/older/one.json.gz'])
    online = false
    expect(await fetchOlder('NSE:A', (await fetchOlderIndex(olderCache, net))!, olderCache, net)).toEqual(got)
    expect(asked).toHaveLength(2)
  })
  it('downloads again when the archive was built again', async () => {
    await fetchOlder('NSE:A', now, olderCache, net)
    await fetchOlder('NSE:A', index('older/two.json.gz'), olderCache, net)
    expect(asked).toHaveLength(2)
  })
  it('reads an index once from its own file, and again when that is built again', async () => {
    const levels: Net = { ...net, gz: async <T>(url: string) => { asked.push(url); return { date: '2025-01-02', items: [{ id: 'NSE:X', name: 'X', bars: [['2025-01-01', 1, 2, 1, 100], ['2025-01-02', 1, 2, 1, 110]] }] } as T } }
    const at = (file?: string) => fetchOlderCloses('NSE:X', { ...now, indices: file }, olderCache, levels)
    expect((await at('older/i1.json.gz')).map(c => c.c)).toEqual([100, 110])
    expect((await at('older/i1.json.gz')).map(c => c.closed)).toEqual([true, true])
    expect(asked).toEqual(['https://files.test/data/older/i1.json.gz'])
    await at('older/i2.json.gz')
    expect(asked).toHaveLength(2)
    expect(await at()).toEqual([])
  })
  it('knows when there is no archive, or no such stock', async () => {
    online = false
    expect(await fetchOlderIndex(olderCache, net)).toBeNull()
    expect(await fetchOlder('BSE:1', now, olderCache, net)).toBeNull()
  })
  it('keeps only the latest stocks', async () => {
    for (let i = 0; i < 43; i++) await db.older.put({ id: `NSE:${i}`, file: 'f', at: i, data: null })
    await olderCache.put('NSE:A', 'f', null)
    expect(await db.older.count()).toBe(40)
    expect(await db.older.get('NSE:3')).toBeUndefined()
    expect(await olderCache.get('NSE:A', 'f')).toEqual({ data: null })
  })
})
