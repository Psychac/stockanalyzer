import { OLDER_INDEX, shardOf, type ArchiveStock, type OlderIndex, type Shard } from '../../api/_lib/data/archive'
import type { Exchange, History, Stock } from '../../api/_lib/data/history'
import { sessionOpen } from '../domain/time'
import type { Candle, CandleSet } from '../domain/types'
import { fetchManifest, realNet, type IndexFile, type Net } from './client'

/** A stock's years from the archive (api/_lib/data/archive.ts), with only the days from its first bar on. */
export interface OlderStock { dates: string[]; stock: ArchiveStock }
export interface OlderCache {
  index(): Promise<OlderIndex | undefined>
  putIndex(i: OlderIndex): Promise<void>
  /** Undefined when it is not there, or came from another file. `data` null: the file does not have this stock. */
  get(id: string, file: string): Promise<{ data: OlderStock | null } | undefined>
  put(id: string, file: string, data: OlderStock | null): Promise<void>
  /** One index's closes, when they came from this file. */
  closes(id: string, file: string): Promise<[string, number][] | undefined>
  putCloses(id: string, file: string, closes: [string, number][]): Promise<void>
}

/** Where the archive's files are: beside the other market files. */
async function baseUrl(net: Net): Promise<string | null> {
  return Object.values((await fetchManifest(net)).urls)[0] ?? null
}

/** Which older prices there are. Without a connection, or before there are any, what this device last knew, else null. */
export async function fetchOlderIndex(cache: OlderCache, net: Net = realNet): Promise<OlderIndex | null> {
  try {
    const base = await baseUrl(net)
    if (!base) return null
    const index = await net.gz<OlderIndex>(new URL(OLDER_INDEX, base).href)
    await cache.putIndex(index)
    return index
  } catch { return (await cache.index()) ?? null }
}

/** One stock's older prices, from this device or else from its shard. Null when the archive does not have it. */
export async function fetchOlder(id: string, index: OlderIndex, cache: OlderCache, net: Net = realNet): Promise<OlderStock | null> {
  const files = index.ex[id.slice(0, 3) as Exchange]?.files
  const file = files?.[shardOf(id, files.length)]
  if (!file) return null
  const saved = await cache.get(id, file)
  if (saved) return saved.data
  const base = await baseUrl(net)
  if (!base) return null
  const shard = await net.gz<Shard>(new URL(file, base).href)
  const s = shard.stocks[id]
  const data = s ? { dates: shard.dates.slice(s.at, s.at + s.c.length), stock: { ...s, at: 0 } } : null
  // A device without room still shows them.
  await cache.put(id, file, data).catch(() => undefined)
  return data
}

/** An index's closes over the archive's years, as candles. Empty when the archive does not have it. */
export async function fetchOlderCloses(id: string, index: OlderIndex, cache: OlderCache, net: Net = realNet): Promise<Candle[]> {
  const file = index.indices
  if (!file) return []
  let closes = await cache.closes(id, file)
  if (!closes) {
    const base = await baseUrl(net)
    if (!base) return []
    const all = await net.gz<IndexFile>(new URL(file, base).href)
    closes = (all.items.find(i => i.id === id)?.bars ?? []).map(([day, , , , c]) => [day, c])
    await cache.putCloses(id, file, closes).catch(() => undefined) // without room on the device they are still used
  }
  return closes.map(([day, c]) => ({ t: sessionOpen(day), o: c, h: c, l: c, c, v: 0, closed: true }))
}

/**
 * The published history of one stock with the older years in front. The two meet at the stock's first bar in the published one:
 * days and factors up to it come from the archive, later ones do not. 'behind' when the archive ends before that, because then days, and
 * maybe a split, would be missing in between. Null when there is nothing older.
 */
export function joinOlder(h: History, id: string, older: OlderStock, upTo: string): History | 'behind' | null {
  const s = h.stocks[id]
  const at = s?.c.findIndex(c => c > 0) ?? -1
  if (at < 0) return null
  const meet = h.dates[at]
  if (upTo < (h.dates[at - 1] ?? meet)) return 'behind'
  const { dates, stock: a } = older
  const n = dates.findIndex(d => d >= meet)
  const cut = n < 0 ? dates.length : n
  if (!cut) return null
  const both = (k: 'o' | 'h' | 'l' | 'c' | 'v') => [...a[k].slice(0, cut), ...s[k].slice(at)]
  const length = h.dates.length - at
  const d = a.d || s.d ? [...(a.d?.slice(0, cut) ?? new Array<number>(cut).fill(-1)), ...(s.d?.slice(at) ?? new Array<number>(length).fill(-1))] : undefined
  const f = [...(a.f ?? []).filter(x => x[0] <= meet), ...(s.f ?? []).filter(x => x[0] > meet)]
  const joined: Stock = { id, ex: s.ex, sym: s.sym, isin: s.isin, name: s.name, sector: s.sector, board: s.board, lot: s.lot, o: both('o'), h: both('h'), l: both('l'), c: both('c'), v: both('v'), ...(d && { d }), ...(f.length && { f }) }
  return { version: 1, dates: [...dates.slice(0, cut), ...h.dates.slice(at)], stocks: { [id]: joined } }
}

/** The candles on the chart, with those of `all` from before them in front. The ones it has stay, as the last may be a live price. */
export function withOlder(set: CandleSet, all: CandleSet): CandleSet {
  const first = set.candles[0]?.t
  return first === undefined ? set : { ...set, candles: [...all.candles.filter(c => c.t < first), ...set.candles], ...(all.events && { events: all.events }) }
}
