import type { ChargesConfig } from '../config/schema.js'
import type { Review, Trade, TradeExit } from '../../api/_lib/private/records.js'
import { orderCharges } from './charges.js'
import { istDate } from './time.js'
import type { Candle } from './types.js'

/**
 * The trades you took, and what they show together. A result is counted in R: 1 R is what the plan would have lost at its stop,
 * charges included, so a trade stopped out at its stop is -1. All money is in whole paise.
 */

type Order = { side: 'buy' | 'sell'; amountPaise: number; exchange: 'NSE' | 'BSE'; date: string }
/** What an order costs at your broker's rates, for when the real charges are not entered. */
export const usualCharges = ({ side, amountPaise, exchange, date }: Order, cfg: ChargesConfig) => orderCharges(side, amountPaise, exchange, date, cfg).total

/** What is lost if every share is sold at the stop: the 1 R of this trade. */
export function riskOf(t: Pick<Trade, 'quantity' | 'amountPaise' | 'chargesPaise' | 'stopPaise'>, exchange: 'NSE' | 'BSE', date: string, cfg: ChargesConfig): number {
  const atStop = t.quantity * t.stopPaise
  return t.amountPaise + t.chargesPaise - atStop + usualCharges({ side: 'sell', amountPaise: atStop, exchange, date }, cfg)
}

export interface Result {
  /** Shares not sold yet. */
  left: number
  /** The day the last share was sold, or null while some are left. */
  closed: string | null
  /** What the shares sold so far made, after all charges on them. */
  netPaise: number
  /** The final result in R. Null while shares are left. */
  r: number | null
}
export function resultOf(t: Trade): Result {
  const sold = t.exits.reduce((n, x) => n + x.quantity, 0)
  const left = t.quantity - sold
  const paid = t.amountPaise + t.chargesPaise
  const cost = left === 0 ? paid : Math.round((paid * sold) / t.quantity)
  const netPaise = t.exits.reduce((n, x) => n + x.amountPaise - x.chargesPaise, 0) - cost
  const last = t.exits.reduce((d, x) => (x.date > d ? x.date : d), '')
  return { left, closed: left === 0 ? last : null, netPaise, r: left === 0 ? netPaise / t.riskPaise : null }
}

/** What the trades taken so far leave room for. */
export interface Book {
  open: number
  /** Lost if every open trade ends at its stop, without charges, as the size of a plan is worked out too. */
  openRiskPaise: number
  /** Made or lost on the shares sold this month, after charges. */
  monthPaise: number
  /** How far the result of all sales is below its best, or below where it was at the last review if that is less. */
  fallPaise: number
}

/** What one sale made, after its share of the charges. */
const saleNet = (t: Trade, x: TradeExit) => x.amountPaise - x.chargesPaise - Math.round(((t.amountPaise + t.chargesPaise) * x.quantity) / t.quantity)
const realSales = (trades: Trade[]) => trades.filter(t => t.account === 'real').flatMap(t => t.exits.map(x => ({ date: x.date, net: saleNet(t, x) })))
export const madeSoFar = (trades: Trade[]) => realSales(trades).reduce((n, s) => n + s.net, 0)

function fallOf(trades: Trade[], reviews: Review[]): number {
  const review = [...reviews].sort((a, b) => a.addedAt - b.addedAt).at(-1)
  const sales = realSales(trades).sort((a, b) => a.date.localeCompare(b.date))
  const total = sales.reduce((n, s) => n + s.net, 0)
  const later = sales.filter(s => !review || s.date > review.date)
  let now = total - later.reduce((n, s) => n + s.net, 0)
  // The review draws a line: earlier highs no longer count. Sales on its own day made after it still do, through `total`.
  let best = Math.max(now, review?.resultPaise ?? 0)
  for (const s of later) { now += s.net; best = Math.max(best, now) }
  return best - total
}
/** Trades with real money only: a paper trade never takes up room. `today` is YYYY-MM-DD. */
export function bookOf(trades: Trade[], today: string, reviews: Review[] = []): Book {
  const book: Book = { open: 0, openRiskPaise: 0, monthPaise: 0, fallPaise: fallOf(trades, reviews) }
  for (const t of trades) {
    if (t.account !== 'real') continue
    const { left } = resultOf(t)
    if (left > 0) { book.open++; book.openRiskPaise += Math.round((t.amountPaise * left) / t.quantity) - left * t.stopPaise }
    for (const x of t.exits) if (x.date.slice(0, 7) === today.slice(0, 7)) book.monthPaise += saleNet(t, x)
  }
  return book
}

/** Why this trade cannot be saved, or null. */
export function tradeProblem(t: Trade, today: string): string | null {
  if (t.opened > today) return 'The date is in the future.'
  if (t.stopPaise * t.quantity >= t.amountPaise) return 'The stop must be below the price you paid.'
  if (t.exits.some(x => x.date > today)) return 'The date is in the future.'
  if (t.exits.some(x => x.date < t.opened)) return 'You cannot sell before you bought.'
  const over = t.exits.reduce((n, x) => n + x.quantity, 0) - t.quantity
  return over > 0 ? `That is ${over.toLocaleString('en-IN')} more than this trade has left.` : null
}

/** What an open trade's latest price, in rupees, calls for. A price from before the trade was opened calls for nothing. */
export function tradeAlert(t: Trade, price: number, day: string): 'stop' | 'target' | null {
  if (day < t.opened) return null
  const paise = Math.round(price * 100)
  if (paise <= t.stopPaise) return 'stop'
  // Once some are sold, the first target has done its work.
  const next = t.targetsPaise[Math.min(t.exits.length, t.targetsPaise.length - 1)]
  return next !== undefined && paise >= next ? 'target' : null
}

/** What the same money would have made in the index, from the close of the day bought to that of each sale. Null when the index does not cover those days. */
export function indexResult(t: Trade, index: Candle[]): number | null {
  // By halves: a long backtest asks this thousands of times.
  const at = (day: string) => {
    let a = 0, b = index.length
    while (a < b) { const m = (a + b) >> 1; if (istDate(index[m].t) <= day) a = m + 1; else b = m }
    while (a > 0 && !index[a - 1].closed) a--
    return a ? index[a - 1].c : null
  }
  const from = at(t.opened)
  const last = index.findLast(b => b.closed)
  if (from === null || t.exits.some(x => x.date > istDate(last!.t))) return null
  let made = 0
  for (const x of t.exits) made += ((t.amountPaise * x.quantity) / t.quantity) * (at(x.date)! / from - 1)
  return Math.round(made)
}

/** How far a mean of `n` values can be from the true one, in standard errors, 95 times in 100 (Student's t, two-sided). */
const T95 = [12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.16, 2.145, 2.131, 2.12, 2.11, 2.101, 2.093, 2.086, 2.08, 2.074, 2.069, 2.064, 2.06, 2.056, 2.052, 2.048, 2.045, 2.042]
const t95 = (n: number) => T95[n - 2] ?? 1.96 + 2.5 / (n - 1)

type Range = [low: number, high: number]
/** Where the true share of wins lies, 95 times in 100, in percent (Wilson). Good for few trades too. */
export function winRange(wins: number, n: number): Range {
  const z = 1.96, p = wins / n, d = 1 + (z * z) / n
  const mid = (p + (z * z) / (2 * n)) / d, half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d
  return [Math.max(0, mid - half) * 100, Math.min(1, mid + half) * 100]
}

export interface Stats {
  closed: number
  wins: number
  winPct: number
  winRange: Range
  averageR: number
  /** Null for a single trade: one result says nothing about the next. */
  rRange: Range | null
  netPaise: number
  /** The same money in the index over the same days, beside what those trades made. Null when none can be compared. */
  index: { netPaise: number; indexPaise: number; trades: number } | null
}
/** What the finished trades show, or null when there are none. */
export function statsOf(trades: Trade[], index: Candle[]): Stats | null {
  const done = trades.flatMap(t => { const r = resultOf(t); return r.r === null ? [] : [{ t, net: r.netPaise, r: r.r }] })
  const n = done.length
  if (!n) return null
  const wins = done.filter(d => d.net > 0).length
  const averageR = done.reduce((a, d) => a + d.r, 0) / n
  const spread = n > 1 ? Math.sqrt(done.reduce((a, d) => a + (d.r - averageR) ** 2, 0) / (n - 1)) : 0
  const half = n > 1 ? (t95(n) * spread) / Math.sqrt(n) : 0
  const beside = done.flatMap(d => { const i = indexResult(d.t, index); return i === null ? [] : [{ net: d.net, i }] })
  return {
    closed: n, wins, winPct: (wins / n) * 100, winRange: winRange(wins, n), averageR, rRange: n > 1 ? [averageR - half, averageR + half] : null,
    netPaise: done.reduce((a, d) => a + d.net, 0),
    index: beside.length ? { netPaise: beside.reduce((a, b) => a + b.net, 0), indexPaise: beside.reduce((a, b) => a + b.i, 0), trades: beside.length } : null,
  }
}

const signed = (r: number) => `${r <= -0.05 ? '−' : ''}${Math.abs(r).toFixed(1)}`
/** What the average may mean, in one or two sentences. */
export function statsWords(s: Stats): string {
  const made = `On average you ${s.averageR < 0 ? 'lost' : 'made'} ${Math.abs(s.averageR).toFixed(1)} times what each trade risked.`
  if (!s.rRange) return `${made} One trade says nothing about the next.`
  const [low, high] = s.rRange
  const verdict = low > 0 ? 'This is unlikely to be luck alone.' : high < 0 ? 'This is unlikely to be bad luck alone.' : 'Too few trades, or too uneven, to tell skill from luck.'
  return `${made} The true average is probably between ${signed(low)} and ${signed(high)}. ${verdict}`
}

/** Newest first: open trades by the day bought, finished ones by the day the last share was sold. */
export function splitTrades(trades: Trade[]): { open: Trade[]; done: Trade[] } {
  const by = (day: (t: Trade) => string) => (a: Trade, b: Trade) => day(b).localeCompare(day(a)) || b.addedAt - a.addedAt
  const isOpen = (t: Trade) => resultOf(t).closed === null
  return { open: trades.filter(isOpen).sort(by(t => t.opened)), done: trades.filter(t => !isOpen(t)).sort(by(t => resultOf(t).closed!)) }
}

export type { Trade, TradeExit }
