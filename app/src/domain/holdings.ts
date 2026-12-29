import type { Entry } from '../../api/_lib/private/records'

/**
 * What you hold, worked out from what was bought and sold. Nothing derived is stored, so two devices can never disagree, and
 * removing a wrong entry puts everything right. All money is in whole paise.
 */
export interface Lot { /** The entry it came from. */ id: string; date: string | null; quantity: number; costPaise: number }
export interface Position {
  account: string
  instrumentId: string
  name: string
  quantity: number
  /** What the shares still held cost, without charges. */
  costPaise: number
  /** Oldest first. Shares are sold in this order, which is also how gains are taxed. */
  lots: Lot[]
  /** Shares sold that no entry says were bought. Not 0 means an entry is missing or wrong. */
  short: number
  /** Newest first. */
  entries: Entry[]
  updatedAt: number
}

/** By day, undated ones first, and what was bought on a day before what was sold on it. */
const inOrder = (a: Entry, b: Entry) =>
  (a.date ?? '').localeCompare(b.date ?? '') || Number(a.side === 'sell') - Number(b.side === 'sell') || a.addedAt - b.addedAt || a.id.localeCompare(b.id)

/** Take shares out of the oldest lots. Gives how many there were too few of. */
function sell(lots: Lot[], quantity: number): number {
  let left = quantity
  while (left > 0 && lots.length) {
    const lot = lots[0]
    if (lot.quantity <= left) { left -= lot.quantity; lots.shift(); continue }
    // The rest of the lot keeps whatever is not taken, so no paisa is lost to rounding.
    lot.costPaise -= Math.round((lot.costPaise * left) / lot.quantity)
    lot.quantity -= left
    left = 0
  }
  return left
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
    let short = 0
    for (const e of sorted) {
      if (e.side === 'sell') short += sell(lots, e.quantity)
      else lots.push({ id: e.id, date: e.date, quantity: e.quantity, costPaise: e.amountPaise })
    }
    const { account, instrumentId, name } = sorted[sorted.length - 1]
    return {
      account, instrumentId, name, lots, short, entries: sorted.reverse(),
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
