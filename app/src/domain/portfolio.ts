import type { AccountCheck, Pool, PoolRecord, Trade } from '../../api/_lib/private/records.js'
import type { Lot, Position } from './holdings.js'
import { resultOf } from './journal.js'
import { istDate } from './time.js'

/** The latest price of a stock in rupees, the close before it, and the day it is from (YYYY-MM-DD). */
export interface Last { price: number; prev: number | null; date: string }
export interface Held {
  position: Position
  /** Null when there is no price for it. */
  last: Last | null
  sector: string
  pool: Pool
}

/** What a holding is for: long-term until you say otherwise. */
export const poolOf = (pools: PoolRecord[], account: string, instrumentId: string): Pool => pools.find(p => p.account === account && p.instrumentId === instrumentId)?.pool ?? 'long'

export interface Kept { account: string; /** The last change to it, or when you last said it is right. */ at: number; /** Calendar days since then. */ days: number; /** No broker import keeps it, so only you can. */ byHand: boolean }
/** The accounts that hold something, the one left alone longest first. `imports`: whether a source of entries is a broker import. */
export function accountsKept(positions: Position[], checks: AccountCheck[], today: string, imports: (source: string) => boolean): Kept[] {
  return [...new Set(positions.filter(p => p.quantity > 0).map(p => p.account))].map(account => {
    const own = positions.filter(p => p.account === account)
    const at = Math.max(...own.map(p => p.updatedAt), checks.find(c => c.account === account)?.checkedAt ?? 0)
    return { account, at, days: Math.max(0, Math.round((Date.parse(today) - Date.parse(istDate(at))) / 86_400_000)), byHand: !own.some(p => p.entries.some(e => imports(e.source))) }
  }).sort((a, b) => a.at - b.at || a.account.localeCompare(b.account))
}

const paise = (rupees: number) => Math.round(rupees * 100)
export const valueOf = (h: Held): number | null => (h.last && h.position.quantity > 0 ? paise(h.last.price) * h.position.quantity : null)

/**
 * The money in each swing trade, at cost: the open real-money trades and the holdings marked as swing. A stock that is both is the
 * same shares, so the larger of the two counts.
 */
export function swingParts(held: Held[], trades: Trade[]): Map<string, { name: string; paise: number }> {
  const taken = new Map<string, { name: string; paise: number }>(), kept: typeof taken = new Map()
  const add = (to: typeof taken, id: string, name: string, paise: number) => { if (paise > 0) to.set(id, { name, paise: (to.get(id)?.paise ?? 0) + paise }) }
  for (const t of trades) if (t.account === 'real') add(taken, t.instrumentId, t.name, Math.round((t.amountPaise * resultOf(t).left) / t.quantity))
  for (const h of held) if (h.pool === 'swing') add(kept, h.position.instrumentId, h.position.name, h.position.costPaise)
  for (const [id, k] of kept) if (k.paise > (taken.get(id)?.paise ?? 0)) taken.set(id, k)
  return taken
}

/** What is in swing trades, and all the money it is a part of. */
export interface SwingMoney { usedPaise: number; wholePaise: number }
/**
 * The whole is the long-term holdings at today's value (at cost without a price) and the capital for swing trades. Null without
 * long-term holdings: then it is not known what the trades are a part of.
 */
export function swingMoney(held: Held[], trades: Trade[], capital: number): SwingMoney | null {
  const long = held.filter(h => h.pool === 'long').reduce((n, h) => n + (valueOf(h) ?? h.position.costPaise), 0)
  if (long <= 0) return null
  const usedPaise = [...swingParts(held, trades).values()].reduce((n, p) => n + p.paise, 0)
  return { usedPaise, wholePaise: long + Math.max(paise(capital), usedPaise) }
}

/**
 * What the last day added or took, for the shares still held. Shares bought that day count from what they cost, and shares bought
 * after the day of the price not at all. A stock whose price is from before `day` did not trade on it, so nothing changed.
 */
export function dayChange(h: Held, day: string): number | null {
  if (!h.last || h.last.prev === null) return null
  const { price, prev, date } = h.last
  if (date < day) return 0
  return h.position.lots.reduce((n, l) => n + (l.date && l.date > date ? 0 : paise(price) * l.quantity - (l.date === date ? l.costPaise : paise(prev) * l.quantity)), 0)
}

export interface Totals {
  valuePaise: number
  /** What the shares that have a price cost. */
  costPaise: number
  dayPaise: number
  /** Of the value before that day's change. Null when there was none. */
  dayPct: number | null
  /** The newest day any price is from. */
  day: string | null
  /** Holdings left out, because they have no price. */
  without: number
}
export function totals(held: Held[]): Totals {
  const own = held.filter(h => h.position.quantity > 0)
  const priced = own.filter(h => h.last)
  const day = priced.reduce<string | null>((d, h) => (d && d > h.last!.date ? d : h.last!.date), null)
  const sum = (f: (h: Held) => number) => priced.reduce((n, h) => n + f(h), 0)
  const valuePaise = sum(h => valueOf(h)!)
  const dayPaise = sum(h => dayChange(h, day!) ?? 0)
  const before = valuePaise - dayPaise
  return { valuePaise, costPaise: sum(h => h.position.costPaise), dayPaise, dayPct: before > 0 ? (dayPaise / before) * 100 : null, day, without: own.length - priced.length }
}

export interface Weight { name: string; valuePaise: number; pct: number }
/** How the value is divided, the largest part first. */
export function weights(held: Held[], by: (h: Held) => string): Weight[] {
  const parts = new Map<string, number>()
  for (const h of held) { const v = valueOf(h); if (v) parts.set(by(h), (parts.get(by(h)) ?? 0) + v) }
  const total = [...parts.values()].reduce((a, b) => a + b, 0)
  return [...parts].map(([name, valuePaise]) => ({ name, valuePaise, pct: (valuePaise / total) * 100 })).sort((a, b) => b.valuePaise - a.valuePaise || a.name.localeCompare(b.name))
}

/** One line for each stock, whichever accounts it is in, by value. Those without a price come last. */
export interface Stake { instrumentId: string; name: string; accounts: string[]; quantity: number; costPaise: number; valuePaise: number | null; short: number; last: Last | null }
export function stakes(held: Held[]): Stake[] {
  const out = new Map<string, Stake>()
  for (const h of held) {
    const { instrumentId, name, account, quantity, costPaise, short } = h.position
    const had = out.get(instrumentId)
    const value = valueOf(h)
    if (!had) { out.set(instrumentId, { instrumentId, name, accounts: [account], quantity, costPaise, valuePaise: value, short, last: h.last }); continue }
    had.accounts.push(account)
    had.quantity += quantity
    had.costPaise += costPaise
    had.short += short
    if (value !== null) had.valuePaise = (had.valuePaise ?? 0) + value
  }
  return [...out.values()].sort((a, b) => (b.valuePaise ?? -1) - (a.valuePaise ?? -1) || a.name.localeCompare(b.name))
}

/**
 * The first day a sale counts as long-term. The shares must be held for more than the months, so it is the day after they are full:
 * bought on 5 Jan 2026, that is 6 Jan 2027 with 12 months.
 */
export function longTermFrom(bought: string, months: number): string {
  const [y, m, d] = bought.split('-').map(Number)
  const lastDay = new Date(Date.UTC(y, m + months, 0)).getUTCDate()
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, lastDay) + 1)).toISOString().slice(0, 10)
}
export interface Age { from: string; /** 0 when it is long-term already. */ daysLeft: number }
export function ageOf(lot: Pick<Lot, 'date'>, today: string, months: number): Age | null {
  if (!lot.date) return null
  const from = longTermFrom(lot.date, months)
  return { from, daysLeft: Math.max(0, Math.round((Date.parse(from) - Date.parse(today)) / 86_400_000)) }
}

export interface Upcoming { instrumentId: string; name: string; quantity: number; from: string; daysLeft: number }
/** How many shares are held long enough, and which come next. `unknown`: stocks with shares that have no date. */
export function holdingPeriods(positions: Position[], today: string, months: number): { long: number; short: number; unknown: { instrumentId: string; name: string }[]; next: Upcoming[] } {
  let long = 0, short = 0
  const unknown = new Map<string, { instrumentId: string; name: string }>()
  const next = new Map<string, Upcoming>()
  for (const { lots, instrumentId, name } of positions) {
    for (const lot of lots) {
      const age = ageOf(lot, today, months)
      if (!age) { unknown.set(instrumentId, { instrumentId, name }); continue }
      if (!age.daysLeft) { long += lot.quantity; continue }
      short += lot.quantity
      const key = `${instrumentId}|${age.from}`
      const had = next.get(key)
      if (had) had.quantity += lot.quantity
      else next.set(key, { instrumentId, name, quantity: lot.quantity, ...age })
    }
  }
  return { long, short, unknown: [...unknown.values()], next: [...next.values()].sort((a, b) => a.daysLeft - b.daysLeft || a.name.localeCompare(b.name)) }
}

/** A company or sector that is a larger part of the long-term holdings than it should be. Swing trades have limits of their own. */
export interface TooMuch { kind: 'stock' | 'sector'; id: string; name: string; pct: number; most: number; /** What is above the limit, at today's value. */ overPaise: number }
/** Funds hold many companies, so only their sector counts, and only when it is known. The furthest above its limit comes first. */
export function tooMuch(all: Held[], most: { maxStockPct: number; maxSectorPct: number }, isFund: (h: Held) => boolean, unknown: string): TooMuch[] {
  const held = all.filter(h => h.pool === 'long')
  const over = (kind: TooMuch['kind'], parts: Weight[], limit: number, nameOf: (id: string) => string) =>
    parts.filter(w => w.pct > limit).map(w => ({ kind, id: w.name, name: nameOf(w.name), pct: w.pct, most: limit, overPaise: Math.round(w.valuePaise * (1 - limit / w.pct)) }))
  const funds = new Set(held.filter(isFund).map(h => h.position.instrumentId))
  const names = new Map(held.map(h => [h.position.instrumentId, h.position.name]))
  return [
    ...over('stock', weights(held, h => h.position.instrumentId).filter(w => !funds.has(w.name)), most.maxStockPct, id => names.get(id)!),
    ...over('sector', weights(held, h => h.sector).filter(w => w.name !== unknown), most.maxSectorPct, id => id),
  ].sort((a, b) => b.pct / b.most - a.pct / a.most)
}
