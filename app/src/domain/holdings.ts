import type { Entry } from '../../api/_lib/private/records.js'
import { istDate } from './time.js'

/**
 * What you hold, worked out from what was bought and sold. Nothing derived is stored, so two devices can never disagree, and
 * removing a wrong entry puts everything right. All money is in whole paise.
 */
export interface Lot { /** The entry it came from. */ id: string; date: string | null; quantity: number; costPaise: number; /** What was paid on top of it. */ chargesPaise: number }

/** Shares sold, matched with one purchase. A sale that takes shares from two purchases gives two. */
export interface Sale {
  account: string
  instrumentId: string
  name: string
  isin?: string
  quantity: number
  sold: string
  /** Null when the purchase has no date. */
  bought: string | null
  /** The entry of the purchase. Null when none says these shares were bought; the cost is then not known. */
  boughtBy: string | null
  costPaise: number
  proceedsPaise: number
  buyChargesPaise: number
  sellChargesPaise: number
  /** Bought and sold on one day, so never delivered. */
  intraday: boolean
}
export interface Position {
  account: string
  instrumentId: string
  name: string
  quantity: number
  /** What the shares still held cost, without charges. */
  costPaise: number
  /** Oldest first. Shares are sold in this order, which is also how gains are taxed. Those bought on the day of the sale go before them, as they never reach the account. */
  lots: Lot[]
  /** Shares sold that no entry says were bought. Not 0 means an entry is missing or wrong. */
  short: number
  /** In the order they were made. */
  sales: Sale[]
  /** Newest first. */
  entries: Entry[]
  updatedAt: number
}

/** The day whose number of shares an entry gives. One for shares you `held` says how many there were when it was made, whatever its date. */
export const asOf = (e: Entry) => (e.side === 'held' || !e.date ? istDate(e.addedAt) : e.date)

const TURN: Record<Entry['side'], number> = { split: 0, buy: 1, held: 1, sell: 2 }
/** By day, undated ones first. A split comes before what was bought that day, and that before what was sold. */
const inOrder = (a: Entry, b: Entry) =>
  (a.date ?? '').localeCompare(b.date ?? '') || TURN[a.side] - TURN[b.side] || a.addedAt - b.addedAt || a.id.localeCompare(b.id)

/** Take `quantity` of the `of` shares an amount is for. The rest keeps whatever is not taken, so no paisa is lost to rounding. */
const part = (paise: number, quantity: number, of: number) => (quantity === of ? paise : Math.round((paise * quantity) / of))

/** Take the shares of one sale out of the lots. What no purchase accounts for comes last. */
function sell(lots: Lot[], e: Entry, isin: string | undefined, boughtThatDay: (l: Lot) => boolean): Sale[] {
  const out: Sale[] = []
  let left = e.quantity, proceeds = e.amountPaise, charges = e.chargesPaise
  const take = (lot: Lot | null, quantity: number, intraday: boolean) => {
    const got = part(proceeds, quantity, left), paid = part(charges, quantity, left)
    const cost = lot ? part(lot.costPaise, quantity, lot.quantity) : 0, buyCharges = lot ? part(lot.chargesPaise, quantity, lot.quantity) : 0
    out.push({ account: e.account, instrumentId: e.instrumentId, name: e.name, ...(isin ? { isin } : {}), quantity, sold: e.date!, bought: lot?.date ?? null, boughtBy: lot?.id ?? null, costPaise: cost, proceedsPaise: got, buyChargesPaise: buyCharges, sellChargesPaise: paid, intraday })
    left -= quantity
    proceeds -= got
    charges -= paid
    if (lot) { lot.quantity -= quantity; lot.costPaise -= cost; lot.chargesPaise -= buyCharges }
  }
  for (const lot of lots.filter(boughtThatDay)) if (left > 0) take(lot, Math.min(left, lot.quantity), true)
  for (const lot of lots) if (left > 0 && lot.quantity > 0) take(lot, Math.min(left, lot.quantity), false)
  if (left > 0) take(null, left, false)
  lots.splice(0, lots.length, ...lots.filter(l => l.quantity > 0))
  return out
}

/** Every `per` shares become `get`, and cost what they did together. Broken shares are left off the total, as they are paid out in cash. */
function split(lots: Lot[], get: number, per: number, isOld: (l: Lot) => boolean) {
  let before = 0, after = 0, cost = 0, charges = 0
  for (const lot of lots.filter(isOld)) {
    before += lot.quantity
    lot.quantity = Math.floor((before * get) / per) - after
    after += lot.quantity
    // A lot too small for one new share passes what it cost to the next.
    cost += lot.costPaise
    charges += lot.chargesPaise
    if (lot.quantity > 0) { lot.costPaise = cost; lot.chargesPaise = charges; cost = charges = 0 }
  }
  lots.splice(0, lots.length, ...lots.filter(l => l.quantity > 0))
}

/** One position per account and stock, by account and name. Those sold completely have a quantity of 0. */
export function positionsOf(entries: Entry[]): Position[] {
  const groups = new Map<string, Entry[]>()
  for (const e of entries) {
    const key = `${e.account}|${e.instrumentId}`
    const g = groups.get(key)
    if (g) g.push(e)
    else groups.set(key, [e])
  }
  return [...groups.values()].map(group => {
    const sorted = [...group].sort(inOrder)
    const lots: Lot[] = []
    const sales: Sale[] = []
    // Free shares are from a bonus, not bought to be sold the same day.
    const boughtOn = new Map(sorted.flatMap(e => (e.side === 'buy' && e.amountPaise > 0 ? [[e.id, e.date] as const] : [])))
    const from = new Map(sorted.map(e => [e.id, asOf(e)]))
    const isin = sorted.findLast(e => e.isin)?.isin
    for (const e of sorted) {
      if (e.side === 'sell') sales.push(...sell(lots, e, e.isin ?? isin, l => boughtOn.get(l.id) === e.date))
      else if (e.side === 'split') { 
        const isOld = (l: Lot) => from.get(l.id)! < e.date!
        if (e.costPct) for (const l of lots.filter(isOld)) { l.costPaise = Math.round((l.costPaise * e.costPct) / 100); l.chargesPaise = Math.round((l.chargesPaise * e.costPct) / 100) }
        if (e.per) split(lots, e.quantity, e.per, isOld)
      }
      else lots.push({ id: e.id, date: e.date, quantity: e.quantity, costPaise: e.amountPaise, chargesPaise: e.chargesPaise })
    }
    const { account, instrumentId, name } = sorted[sorted.length - 1]
    return {
      account, instrumentId, name, lots, sales, short: sales.reduce((n, s) => n + (s.boughtBy === null ? s.quantity : 0), 0), entries: sorted.reverse(),
      quantity: lots.reduce((n, l) => n + l.quantity, 0), costPaise: lots.reduce((n, l) => n + l.costPaise, 0),
      updatedAt: Math.max(...group.map(e => e.addedAt)),
    }
  }).sort((a, b) => a.account.localeCompare(b.account) || a.name.localeCompare(b.name))
}

/** What a share of this stock cost on average over all accounts, in rupees. Null when none is held, or all were free. */
export function averageOf(positions: Position[], instrumentId: string): number | null {
  const own = positions.filter(p => p.instrumentId === instrumentId)
  const cost = own.reduce((n, p) => n + p.costPaise, 0)
  return cost > 0 ? cost / 100 / own.reduce((n, p) => n + p.quantity, 0) : null
}

export interface Worth { valuePaise: number; gainPaise: number; /** Null when it cost nothing. */ gainPct: number | null }
/** What a position is worth at a price in rupees. */
export function worthOf(p: Pick<Position, 'quantity' | 'costPaise'>, price: number): Worth {
  const valuePaise = Math.round(price * 100) * p.quantity
  return worth(valuePaise, p.costPaise)
}
export const worth = (valuePaise: number, costPaise: number): Worth =>
  ({ valuePaise, gainPaise: valuePaise - costPaise, gainPct: costPaise > 0 ? (valuePaise / costPaise - 1) * 100 : null })

/** Why an undated entry cannot get this date, or null. Shares cannot arrive after they were sold. */
export function dateProblem(entries: Entry[], id: string, date: string, today: string): string | null {
  if (date > today) return 'The date is in the future.'
  const missing = (list: Entry[]) => positionsOf(list).reduce((n, p) => n + p.short, 0)
  return missing(entries.map(e => (e.id === id ? { ...e, date } : e))) > missing(entries) ? 'Some of these shares were sold before that day.' : null
}

/** Why this entry cannot be added, or null. */
export function entryProblem(entries: Entry[], e: Entry, today: string): string | null {
  if (e.date && e.date > today) return 'The date is in the future.'
  if (!e.date && e.side !== 'held') return 'Enter the date.'
  const short = (list: Entry[]) => positionsOf(list).find(p => p.account === e.account && p.instrumentId === e.instrumentId)?.short ?? 0
  const more = short([...entries, e]) - short(entries)
  return more > 0 ? `That is ${more.toLocaleString('en-IN')} more than you held in ${e.account} on that day.` : null
}
