import type { Entry } from '../../api/_lib/private/records.js'
import { positionsOf, type Position } from './holdings.js'
import { eventEntries, holdingDue, splitId } from './ownSplits.js'
import type { PriceEvent } from './types.js'

/** One purchase or sale as a broker reports it. */
export interface BrokerTrade { code: string; side: 'buy' | 'sell'; date: string; quantity: number; amountPaise: number; chargesPaise: number }
/** Part of a company became a company of its own: every `per` shares of `from` gave `get` of `to`, which take `costPct` of the cost. */
export interface Demerger { from: string; to: string; toName: string; date: string; get: number; per: number; costPct: number }
export interface TradedStock { instrumentId: string; name: string; isin?: string | null }
export interface HistoryOptions {
  account: string
  source: string
  addedAt: number
  eventsOf: (instrumentId: string) => PriceEvent[] | undefined
  jumpPct: number
  demergers: Demerger[]
}

/**
 * What the trades say of each stock, by stock: the entries to keep, with splits, bonuses and demergers followed. Shares from an IPO, a
 * transfer or trades that are too old are not among the trades, so whoever uses this has to compare the number of shares first.
 * The ids follow from the trades, so importing on two devices does not count them twice.
 */
export function historyOf(trades: BrokerTrade[], stockOf: (code: string) => TradedStock | undefined, o: HistoryOptions): Map<string, Position> {
  const groups = new Map<string, { stock: TradedStock; trades: BrokerTrade[] }>()
  for (const t of trades) {
    const stock = stockOf(t.code)
    if (!stock) continue
    const g = groups.get(stock.instrumentId)
    if (g) g.trades.push(t)
    else groups.set(stock.instrumentId, { stock, trades: [t] })
  }
  const out = new Map<string, Position>()
  const build = (stock: TradedStock, own: BrokerTrade[], inherited: Entry[]) => {
    const base = { account: o.account, instrumentId: stock.instrumentId, name: stock.name, ...(stock.isin ? { isin: stock.isin } : {}), addedAt: o.addedAt }
    const seen = new Map<string, number>()
    const sorted = [...own].sort((a, b) => a.date.localeCompare(b.date) || a.side.localeCompare(b.side) || a.quantity - b.quantity || a.amountPaise - b.amountPaise || a.chargesPaise - b.chargesPaise)
    const entries = [...inherited, ...sorted.map(({ side, date, quantity, amountPaise, chargesPaise }): Entry => {
      const key = `${date}:${side}`, n = seen.get(key) ?? 0
      seen.set(key, n + 1)
      return { ...base, id: `${o.source}:${stock.instrumentId}:${key}:${n}`, side, date, quantity, amountPaise, chargesPaise, source: o.source }
    })]
    const parted = o.demergers.filter(d => d.from === stock.instrumentId && entries.some(e => e.date! < d.date))
    for (const d of parted) entries.push({ ...base, id: splitId(base, d.date), side: 'split', date: d.date, quantity: 1, per: 1, costPct: 100 - d.costPct, amountPaise: 0, chargesPaise: 0, source: 'split' })
    let [p] = positionsOf(entries)
    const events = o.eventsOf(stock.instrumentId)
    // Every answer settles one event, so this ends.
    for (let due = p && holdingDue(p, events, o.jumpPct); due; due = holdingDue(p, events, o.jumpPct)) {
      entries.push(...eventEntries(p, due, due.now !== null, o.addedAt));
      [p] = positionsOf(entries)
    }
    if (p) out.set(stock.instrumentId, p)
    return { parted, entries }
  }
  /** The shares of the new company, one entry for each purchase of the old one. They count as held since then, for tax too. */
  const inherit = (d: Demerger, entries: Entry[]): Entry[] => {
    const [before] = positionsOf(entries.filter(e => e.date! < d.date))
    if (!before || before.short) return []
    return before.lots.flatMap((l, i): Entry[] => {
      const quantity = Math.floor((l.quantity * d.get) / d.per)
      const rest = (paise: number) => paise - keptCost(paise, 100 - d.costPct)
      return quantity ? [{ id: `${o.source}:${d.to}:${d.date}:from:${i}`, account: o.account, instrumentId: d.to, name: d.toName, side: 'buy', date: l.date, quantity, amountPaise: rest(l.costPaise), chargesPaise: rest(l.chargesPaise), addedAt: o.addedAt, source: o.source }] : []
    })
  }
  const children = new Set(o.demergers.map(d => d.to))
  const inherited = new Map<string, Entry[]>()
  const take = ({ parted, entries }: ReturnType<typeof build>) => {
    for (const d of parted) inherited.set(d.to, [...(inherited.get(d.to) ?? []), ...inherit(d, entries)])
  }
  for (const [id, g] of groups) if (!children.has(id)) take(build(g.stock, g.trades, []))
  // In the order of the list, so a company that parted twice comes right when its first parting is listed first.
  for (const d of [...o.demergers].sort((a, b) => a.date.localeCompare(b.date))) {
    if (out.has(d.to)) continue
    const from = inherited.get(d.to) ?? [], g = groups.get(d.to)
    if (from.length || g) take(build(g?.stock ?? { instrumentId: d.to, name: d.toName }, g?.trades ?? [], from))
  }
  return out
}
/** Whether part of its cost moved in a demerger, which brokers may not follow. */
export const hasParted = (p: Position) => p.entries.some(e => e.costPct || e.id.includes(':from:'))
/** What stays of a cost, in whole paise. */
const keptCost = (paise: number, pct: number) => Math.round((paise * pct) / 100)
