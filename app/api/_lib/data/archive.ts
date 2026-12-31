import { factorOn, type Action } from '../../../src/domain/adjust.js'
import type { Board } from '../../../src/domain/board.js'
import { wordsOf, type ActionList, type StockDoubt } from './actions.js'
import { boardNow, type DayRow, type Exchange, type Stock } from './history.js'

/**
 * The older prices, one exchange at a time. The daily files are first collected into one file a year, as the exchange gave them.
 * From all years together the shards are made: each holds some of the stocks, with everything there is of them, so a chart
 * needs one file. Pure TypeScript: no Node or browser APIs.
 */

/** Columns from the stock's first trade to its last, 0 on a day without one. */
interface Bars { at: number; o: number[]; h: number[]; l: number[]; c: number[]; v: number[]; d?: number[]; board?: [date: string, board: Board | ''][] }

export interface YearStock extends Bars {
  sym: string
  isin?: string
  name?: string
  /** The previous close the exchange gave, only where it is not the last close in this file. 0 elsewhere. */
  p: number[]
}
export interface YearFile { version: 1; dates: string[]; stocks: Record<string, YearStock> }

/** `at` counts from the start of the shard's dates. Prices as traded, with the factors beside them, as in the daily history. */
export interface ArchiveStock extends Bars { sym: string; isin?: string; name?: string; f?: Stock['f'] }
export interface Shard { version: 1; dates: string[]; stocks: Record<string, ArchiveStock> }

/** What the app reads first: which file each shard is in. `files` by shard number, null for an empty one. */
export interface OlderIndex { version: 1; ex: Partial<Record<Exchange, { from: string; to: string; files: (string | null)[] }>>; /** The indices' years, as in the published index file. */ indices?: string }
/** Beside the published market files, under a name that never changes. */
export const OLDER_INDEX = 'older/index.json.gz'

export const emptyYear = (): YearFile => ({ version: 1, dates: [], stocks: {} })

const PRICES = ['o', 'h', 'l', 'c', 'v'] as const

/** Add zeros up to a day the stock traded again. */
function pad(s: Bars & { p?: number[] }, upTo: number) {
  while (s.at + s.c.length < upTo) { for (const k of PRICES) s[k].push(0); s.p?.push(0); s.d?.push(-1) }
}

/** Append a day. Days must come in order. */
export function addDay(y: YearFile, date: string, rows: DayRow[]) {
  if (y.dates.length && date <= y.dates[y.dates.length - 1]) throw new Error(`${date} is not after the last day`)
  const n = y.dates.length
  y.dates.push(date)
  const seen = new Set<string>()
  for (const r of rows) {
    if (seen.has(r.id)) continue
    seen.add(r.id)
    const s = y.stocks[r.id] ??= { sym: r.sym, at: n, o: [], h: [], l: [], c: [], v: [], p: [] }
    // A stock's last bar is always a trade, because days without one are only filled in here.
    const last = s.c[s.c.length - 1] ?? 0
    pad(s, n)
    s.sym = r.sym
    if (r.isin) s.isin = r.isin
    if (r.name) s.name = r.name
    for (const k of PRICES) s[k].push(r[k])
    s.p.push(r.pc === last ? 0 : r.pc)
    if (r.d !== undefined) (s.d ??= new Array<number>(s.c.length - 1).fill(-1)).push(r.d)
    else s.d?.push(-1)
    if ((r.b ?? '') !== (boardNow(s) ?? '')) (s.board ??= []).push([date, r.b ?? ''])
  }
}

/** Where a stock was seen: once for each year it traded. */
export interface Sighting { year: string; id: string; isin?: string; first: string; last: string; /** The previous close on the first day. */ pc: number; /** The close on the last day. */ c: number }

export const sightingsIn = (year: string, y: YearFile): Sighting[] => Object.entries(y.stocks).map(([id, s]) => ({
  year, id, ...(s.isin && { isin: s.isin }), first: y.dates[s.at], last: y.dates[s.at + s.c.length - 1], pc: s.p[0], c: s.c[s.c.length - 1],
}))

/** Which company each row belongs to: year -> id in that year's file -> id in the archive, only where they differ. And their ISINs. */
export interface Matches { ids: Record<string, Record<string, string>>; isins: Record<string, string>; /** Stocks whose ISIN is not known. */ unknown: number }

/** The company and kind of share: the rest of an ISIN changes with a split. */
const issueOf = (isin: string) => isin.slice(0, 9)
const daysBetween = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000

/**
 * Tell companies apart. The same symbol or code goes on being the same company, unless it was away for longer than `matchDays`
 * and came back at another price: then it was given to someone else. Two symbols with the same ISIN, one after the other, are one
 * company that changed its symbol. `known`: the ISINs of today, for files that have none.
 */
export function matchStocks(seen: Sighting[], known: Record<string, string>, matchDays: number): Matches {
  interface Life { id: string; first: string; last: string; pc: number; c: number; isins: string[]; seen: Sighting[] }
  const lives: Life[] = []
  const newest = seen.reduce((a, s) => (s.last > a ? s.last : a), '')
  const byId = new Map<string, Sighting[]>()
  for (const s of seen) { const l = byId.get(s.id); if (l) l.push(s); else byId.set(s.id, [s]) }
  for (const [id, list] of byId) {
    let life: Life | null = null
    for (const s of list.sort((a, b) => a.first.localeCompare(b.first))) {
      const same: boolean = !!life && (daysBetween(life.last, s.first) <= matchDays || s.pc === life.c || (!!s.isin && life.isins.some(i => issueOf(i) === issueOf(s.isin!))))
      if (!life || !same) lives.push(life = { id, first: s.first, last: s.last, pc: s.pc, c: s.c, isins: [], seen: [] })
      life.last = s.last
      life.c = s.c
      if (s.isin) life.isins.push(s.isin)
      life.seen.push(s)
    }
    if (life && known[id] && !life.isins.length && daysBetween(life.last, newest) <= matchDays) life.isins.push(known[id])
    // A symbol that is still used can have got a new ISIN since the last file that has one.
    else if (life && known[id] && issueOf(known[id]) === issueOf(life.isins.at(-1) ?? '')) life.isins.push(known[id])
  }

  // Newest first, so a company goes by the symbol it has now.
  lives.sort((a, b) => b.last.localeCompare(a.last) || a.id.localeCompare(b.id))
  const out: Matches = { ids: {}, isins: {}, unknown: 0 }
  const owners = new Map<string, { id: string; first: string }>()
  const taken = new Set<string>()
  for (const life of lives) {
    const issues = [...new Set(life.isins.map(issueOf))]
    // Trading at the same time makes them two, whatever the ISIN says.
    const owner = issues.map(i => owners.get(i)).find(o => o && life.last < o.first)
    let id = owner?.id
    if (!id) {
      id = life.id
      for (let year = life.last.slice(0, 4), n = 1; taken.has(id); n++) id = `${life.id}@${year}${n > 1 ? `-${n}` : ''}`
      taken.add(id)
      const isin = life.isins.at(-1)
      if (isin) out.isins[id] = isin
      else out.unknown++
    }
    const now = owner ?? { id, first: life.first }
    now.first = life.first
    for (const i of issues) if (!owners.has(i)) owners.set(i, now)
    for (const s of life.seen) if (s.id !== id) (out.ids[s.year] ??= {})[s.id] = id
  }
  return out
}

/** Which shard a stock is in. Must never change: the app works it out by itself. */
export function shardOf(id: string, shards: number): number {
  let h = 0x811c9dc5
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193) >>> 0
  return h % shards
}

/** From this many shares with another previous close than their last, and this part of all, a day is missing in between. */
const GAP_LEAST = 20, GAP_PART = 0.25
/** No price moves more than this in the few days that can be missing, so a larger change is a split. */
const GAP_MOVE = 1.5

export interface Built { shards: Map<number, Shard>; /** The first day after each missing one. */ gaps: string[]; doubts: StockDoubt[] }

/**
 * The shards that `wanted` asks for. `years` oldest first, holding at least the stocks of those shards. The factors come from NSE's list, or from
 * the previous close where it says nothing, as for the daily history.
 */
export function buildShards(ex: Exchange, years: { year: string; file: YearFile }[], m: Matches, list: ActionList, shards: number, wanted: (shard: number) => boolean): Built {
  const dates = years.flatMap(y => y.file.dates)
  const stocks = new Map<string, ArchiveStock & { p: number[] }>()
  let start = 0
  for (const { year, file } of years) {
    // In the order they traded, for a symbol that changed during the year.
    for (const [raw, y] of Object.entries(file.stocks).sort((a, b) => a[1].at - b[1].at)) {
      const id = m.ids[year]?.[raw] ?? raw
      if (!wanted(shardOf(id, shards))) continue
      let s = stocks.get(id)
      if (!s) stocks.set(id, s = { sym: y.sym, at: start + y.at, o: [], h: [], l: [], c: [], v: [], p: [] })
      pad(s, start + y.at)
      s.sym = y.sym
      if (y.name) s.name = y.name
      if (y.d && !s.d) s.d = new Array<number>(s.c.length).fill(-1)
      for (let i = 0; i < y.c.length; i++) {
        for (const k of PRICES) s[k].push(y[k][i])
        s.p.push(y.p[i])
        s.d?.push(y.d?.[i] ?? -1)
      }
      // A year's file starts from an ordinary stock, so one that was something else before may have changed back.
      const boards: NonNullable<YearStock['board']> = y.board?.[0]?.[0] === file.dates[y.at] ? y.board : [[file.dates[y.at], ''], ...(y.board ?? [])]
      for (const b of boards) if (b[1] !== (boardNow(s) ?? '')) (s.board ??= []).push(b)
    }
    start += file.dates.length
  }

  // A file that is missing, for example of a session on a Saturday, makes nearly every previous close differ the day after.
  const met = new Uint32Array(dates.length), moved = new Uint32Array(dates.length)
  for (const s of stocks.values()) {
    for (let i = 1; i < s.c.length; i++) {
      if (!s.c[i] || !s.c[i - 1]) continue
      met[s.at + i]++
      if (s.p[i] && s.p[i] !== s.c[i - 1]) moved[s.at + i]++
    }
  }
  const isGap = dates.map((_, i) => moved[i] >= GAP_LEAST && moved[i] >= met[i] * GAP_PART)
  // How many of them there were up to each day.
  const gapsTo = isGap.reduce<number[]>((a, g) => (a.push((a.at(-1) ?? 0) + (g ? 1 : 0)), a), [])

  const out: Built = { shards: new Map(), gaps: dates.filter((_, i) => isGap[i]), doubts: [] }
  for (const [id, { p, ...s }] of stocks) {
    const isin = m.isins[id]
    if (isin) s.isin = isin
    const f = factors(id, ex, s, p)
    if (f.length) s.f = f
    const n = shardOf(id, shards)
    let shard = out.shards.get(n)
    if (!shard) out.shards.set(n, shard = { version: 1, dates, stocks: {} })
    shard.stocks[id] = s
  }
  return out

  function factors(id: string, ex: Exchange, s: ArchiveStock, p: number[]): NonNullable<Stock['f']> {
    const f: NonNullable<Stock['f']> = []
    const actions: Action[] = [...list.of({ ex, sym: s.sym, isin: s.isin })].sort((a, b) => a.exDate.localeCompare(b.exDate))
    let next = 0
    while (next < actions.length && actions[next].exDate <= dates[s.at]) next++
    let last = 0
    for (let i = 1; i < s.c.length; i++) {
      if (!s.c[i]) continue
      const date = dates[s.at + i], before = s.c[last]
      const from = next
      while (next < actions.length && actions[next].exDate <= date) next++
      const due = actions.slice(from, next)
      let pc = p[i] || before
      if (pc !== before && gapsTo[s.at + i] > gapsTo[s.at + last] && pc / before < GAP_MOVE && before / pc < GAP_MOVE) pc = before
      last = i
      if (pc === before && !due.length) continue
      const { factor, doubt } = factorOn(before, { date, o: s.o[i], c: s.c[i], pc }, due)
      // What the list does not have is ordinary here: it is not known how far back it goes.
      if (doubt && doubt.why !== 'unlisted') out.doubts.push({ ...doubt, id, sym: s.sym, what: wordsOf(due) })
      if (factor) f.push(due.length ? [date, factor.num, factor.den, wordsOf(due)] : [date, factor.num, factor.den])
    }
    return f
  }
}
