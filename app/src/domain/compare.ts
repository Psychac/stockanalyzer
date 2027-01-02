import type { Entry } from '../../api/_lib/private/records.js'
import { asOf, positionsOf, type Position } from './holdings.js'
import { holdingDue } from './ownSplits.js'
import { istDate } from './time.js'
import type { Demerger } from './tradeHistory.js'
import type { Candle, CandleSet } from './types.js'

/**
 * Your money against its yardstick, day by day: the same rupees in an index, or what you held left alone.
 *
 * Every purchase is compared by itself: its rupees, charges included, are in the index from the day you bought to the day you sold.
 * So what the stocks did apart adds up to what they did together. What you held when the time starts counts at its value then.
 * Dividends are in neither side. Percentages of both sides are of the same money, so they never disagree with the rupees.
 */
export interface CompareInput {
  positions: Position[]
  /** Daily. Its days are the days of the result, so it has to start before the time compared. */
  index: Candle[]
  /** Daily prices adjusted for splits and the like, with those events. Also of stocks sold since, and of a company that parted. */
  setOf: (instrumentId: string) => Pick<CandleSet, 'candles' | 'events'> | undefined
  demergers: Demerger[]
  /** As in holdingDue. */
  jumpPct: number
  /** The app never asks about splits from before this day, as entries from then are in the shares of after them. Null: it asks about all. */
  asksFrom?: string | null
  /** The first day that counts, or null for everything. A later first purchase moves it. */
  from: string | null
  /** Under this many days it is too early to compare. */
  minDays: number
  /** Shares may be without a price for this many days after they came, as before a listing. Until then they count at cost. */
  gapDays: number
}

/** `date`: a purchase has none. `purchase`: sold, and no entry says when they were bought. `cost`: not known. `price`: none for the time. `split`: one is not settled. */
export type LeftOutWhy = 'date' | 'purchase' | 'cost' | 'price' | 'split'
export interface LeftOut { account: string; instrumentId: string; name: string; why: LeftOutWhy }

/** What was made since the first day, in paise, on each day. */
export interface Against { youPaise: number[]; thanPaise: number[] }
export interface Comparison {
  /** The first is the day before anything counts, where both are at 0. */
  days: string[]
  /** Worth on the first day, and what was added since. Money from a sale that buys again is not new. */
  moneyPaise: number
  index: Against
  /** Had you kept what you held on the first day, with new money added in the same proportions. Null when you held nothing. */
  leftAlone: Against | null
  parts: { account: string; instrumentId: string; youPaise: number; thanPaise: number }[]
  leftOut: LeftOut[]
  tooNew: boolean
}

/** The last day of both sides, in percent of the money, and how far apart they are in points. */
export function outcome({ youPaise, thanPaise }: Against, moneyPaise: number) {
  const you = youPaise.at(-1)!, than = thanPaise.at(-1)!
  const pct = (n: number) => (moneyPaise > 0 ? (n / moneyPaise) * 100 : 0)
  return { youPaise: you, thanPaise: than, aheadPaise: you - than, youPct: pct(you), thanPct: pct(than), points: pct(you - than) }
}

/** Shares that came and went together. `quantity` counts them as they were at the end. */
interface Bet { bought: string | null; known: boolean; sold: string | null; quantity: number; costPaise: number; gotPaise: number }

const daysFrom = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000)
const closes = (candles: Candle[]) => candles.filter(c => c.closed).map(c => ({ day: istDate(c.t), price: c.c }))

/**
 * Free shares come out of those held, so here they are a split: then the shares from before count in new ones, and no day is without
 * them. They can arrive some days after the price changed; what counts is the change.
 */
function withBonusAsSplit(entries: Entry[], events: CandleSet['events'], gapDays: number): Entry[] {
  let out = [...entries]
  const free = entries.filter(e => e.side === 'buy' && e.amountPaise === 0 && e.date).sort((a, b) => a.date!.localeCompare(b.date!))
  for (const e of free) {
    const event = events?.findLast(x => x.date <= e.date!)
    const date = event && daysFrom(event.date, e.date!) <= gapDays ? event.date : e.date!
    const rest = out.filter(x => x.id !== e.id)
    const old = new Set(rest.filter(x => asOf(x) < date).map(x => x.id))
    // After a split of the same day: its free shares are for the new ones.
    const was = (positionsOf(rest.filter(x => (x.date ?? '') < date || (x.side === 'split' && x.date === date)))[0]?.lots ?? []).reduce((n, l) => n + (old.has(l.id) ? l.quantity : 0), 0)
    if (was) out = [...rest, { ...e, side: 'split', date, quantity: was + e.quantity, per: was, addedAt: Math.max(e.addedAt, ...rest.map(x => x.addedAt)) + 1 }]
  }
  return out
}

function betsOf(p: Position, events: CandleSet['events'], gapDays: number): Bet[] {
  const [q] = positionsOf(withBonusAsSplit(p.entries, events, gapDays))
  return [
    ...q.sales.map(s => ({ bought: s.bought, known: s.boughtBy !== null, sold: s.sold, quantity: s.quantity, costPaise: s.costPaise + s.buyChargesPaise, gotPaise: s.proceedsPaise - s.sellChargesPaise })),
    ...q.lots.map(l => ({ bought: l.date, known: true, sold: null, quantity: l.quantity, costPaise: l.costPaise + l.chargesPaise, gotPaise: 0 })),
  ]
}

/** What prices before or on `day` have to be multiplied by to be as they were on it. */
const since = (events: CandleSet['events'], day: string) => (events ?? []).reduce((f, e) => (e.date > day ? f / e.factor : f), 1)

export function compare(o: CompareInput): Comparison | null {
  const index = closes(o.index)
  if (index.length < 2) return null

  /** The closes of a stock. A company that came out of another is worth, before that, the part of the old price that left with it. */
  const pricesOf = (id: string) => {
    const set = o.setOf(id)
    if (!set) return null
    const own = closes(set.candles)
    const d = o.demergers.find(x => x.to === id), parent = d && o.setOf(d.from)
    const parting = parent?.events?.find(e => e.date === d!.date)
    if (!d || !parent || !parting) return own
    const then = parent.events!.reduce((f, e) => (e.date >= d.date ? f / e.factor : f), 1)
    const each = (then * (1 - parting.factor) * d.per) / d.get / since(set.events, d.date)
    return [...closes(parent.candles).filter(c => c.day < d.date).map(c => ({ day: c.day, price: c.price * each })), ...own.filter(c => c.day >= d.date)]
  }

  const all = o.positions.map(p => {
    const events = o.setOf(p.instrumentId)?.events
    return { p, events, bets: betsOf(p, events, o.gapDays), prices: pricesOf(p.instrumentId) }
  })
  type Item = (typeof all)[number]
  /** The place in the index of the day before anything counts. */
  const startFor = (items: Item[]): number | null => {
    const first = items.flatMap(i => i.bets.flatMap(b => b.bought ?? [])).sort()[0]
    if (!first) return null
    const from = o.from && o.from > first ? o.from : first
    return Math.max(0, index.findLastIndex(d => d.day < from))
  }
  const last = index.at(-1)!.day
  const counts = (b: Bet, base: string) => (b.sold === null || b.sold > base) && (b.bought === null || b.bought <= last)
  const why = ({ p, events, bets, prices }: Item, base: string): LeftOutWhy | null => {
    const own = bets.filter(b => counts(b, base))
    if (own.some(b => !b.known)) return 'purchase'
    if (own.some(b => !b.bought)) return 'date'
    if (own.some(b => b.bought! > base && b.costPaise === 0)) return 'cost'
    if (holdingDue(p, o.asksFrom ? events?.filter(e => e.date >= o.asksFrom!) : events, o.jumpPct)) return 'split'
    // The price fell by what left, and nothing says by how much.
    if (p.entries.some(e => e.costPct && e.date! > base && e.date! <= last && !events?.some(x => x.date === e.date))) return 'split'
    const first = prices?.[0]?.day
    return !first || own.some(b => (b.bought! <= base ? first > base : daysFrom(b.bought!, first) > o.gapDays && b.sold !== b.bought)) ? 'price' : null
  }

  let start = startFor(all)
  // Nothing has a date: still say so.
  const leftOut: LeftOut[] = []
  const used: Item[] = []
  for (const i of all) {
    const base = index[start ?? 0].day
    if (!i.bets.some(b => counts(b, base))) continue
    const reason = why(i, base)
    if (reason) leftOut.push({ account: i.p.account, instrumentId: i.p.instrumentId, name: i.p.name, why: reason })
    else used.push(i)
  }
  start = startFor(used)
  if (start === null) return leftOut.length ? { days: [], moneyPaise: 0, index: { youPaise: [], thanPaise: [] }, leftAlone: null, parts: [], leftOut, tooNew: true } : null

  const axis = index.slice(start), days = axis.map(d => d.day), base = days[0]
  /** The last day of the axis that is not after `day`. */
  const at = (day: string) => { let n = days.findLastIndex(d => d <= day); if (n < 0) n = 0; return n }
  const zero = () => days.map(() => 0)
  const you = zero(), than = zero(), kept = zero()
  const flows: { day: string; paise: number }[] = []
  let worth = 0

  const parts = used.map(({ p, events, bets, prices }) => {
    const price: (number | null)[] = []
    for (let d = 0, n = 0; d < days.length; d++) { while (n < prices!.length && prices![n].day <= days[d]) n++; price.push(n ? prices![n - 1].price : null) }
    let youPaise = 0, thanPaise = 0
    for (const b of bets) {
      if (!counts(b, base)) continue
      const terms = b.sold ? since(events, b.sold) : 1
      const valueAt = (d: number) => (price[d] === null ? null : price[d] * terms * 100 * b.quantity)
      const before = b.bought! <= base
      const basis = before ? valueAt(0)! : b.costPaise
      const from = before ? 0 : at(b.bought!), to = b.sold && b.sold <= last ? at(b.sold) : null
      if (before) { worth += basis; for (let d = 0; d < days.length; d++) kept[d] += valueAt(d)! }
      else flows.push({ day: b.bought!, paise: basis })
      if (to !== null) flows.push({ day: b.sold!, paise: -b.gotPaise })
      for (let d = from; d < days.length; d++) {
        const mine = (to !== null && d >= to ? b.gotPaise : valueAt(d) ?? basis) - basis
        const its = basis * (axis[Math.min(d, to ?? d)].price / axis[from].price - 1)
        you[d] += mine
        than[d] += its
        if (d === days.length - 1) { youPaise += mine; thanPaise += its }
      }
    }
    return { account: p.account, instrumentId: p.instrumentId, youPaise: Math.round(youPaise), thanPaise: Math.round(thanPaise) }
  })
  if (!parts.length) return null

  // Money from sales buys first; only what is then missing is new.
  const added: { at: number; paise: number }[] = []
  let cash = 0
  for (const f of flows.sort((a, b) => a.day.localeCompare(b.day) || a.paise - b.paise)) {
    cash -= f.paise
    if (cash < 0) { added.push({ at: at(f.day), paise: -cash }); cash = 0 }
  }
  const alone = zero()
  if (worth > 0) {
    let units = 1, put = worth, n = 0
    for (let d = 0; d < days.length; d++) {
      for (; n < added.length && added[n].at <= d; n++) { units += added[n].paise / kept[d]; put += added[n].paise }
      alone[d] = units * kept[d] - put
    }
  }
  const whole = (v: number[]) => v.map(n => Math.round(n))
  return {
    days, moneyPaise: Math.round(worth + added.reduce((n, a) => n + a.paise, 0)),
    index: { youPaise: whole(you), thanPaise: whole(than) },
    leftAlone: worth > 0 ? { youPaise: whole(you), thanPaise: whole(alone) } : null,
    parts, leftOut, tooNew: daysFrom(base, last) < o.minDays,
  }
}
