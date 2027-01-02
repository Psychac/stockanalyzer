import type { Entry } from '../../api/_lib/private/records.js'
import { positionsOf } from './holdings.js'
import { eventEntries, holdingDue } from './ownSplits.js'
import type { PriceEvent } from './types.js'

/** One purchase or sale as a broker reports it. */
export interface BrokerTrade { code: string; side: 'buy' | 'sell'; date: string; quantity: number; amountPaise: number; chargesPaise: number }
export interface HeldRow { code: string; instrumentId: string | null; name: string; quantity: number }
export interface Explained {
  code: string
  name: string
  /** Shares in the account now. */
  held: number
  /** Shares the trades lead to, with splits and bonuses followed. */
  fromTrades: number
  /** Shares sold that no trade says were bought. */
  short: number
  /** The trades explain every share, so their dates can be trusted. */
  matches: boolean
  /** The oldest purchase of the shares still held. */
  since: string | null
}

/**
 * Whether the trades of each stock lead to the shares that are held now. Shares from an IPO, a transfer or trades that are too old
 * are not among the trades, so such a stock does not match, and its dates are not to be used.
 */
export function explainHoldings(held: HeldRow[], trades: BrokerTrade[], eventsOf: (instrumentId: string) => PriceEvent[] | undefined, jumpPct: number): Explained[] {
  const stocks = new Map<string, HeldRow>()
  for (const h of held) stocks.set(h.code, { ...h, quantity: h.quantity + (stocks.get(h.code)?.quantity ?? 0) })
  return [...stocks.values()].map(({ code, instrumentId, name, quantity }) => {
    const entries = trades.filter(t => t.code === code).map((t, i): Entry => ({
      id: `${i}`, account: 'broker', instrumentId: instrumentId ?? code, name, side: t.side, date: t.date, quantity: t.quantity, amountPaise: t.amountPaise, chargesPaise: t.chargesPaise, addedAt: 0, source: 'broker',
    }))
    let p = positionsOf(entries)[0]
    const events = instrumentId ? eventsOf(instrumentId) : undefined
    // Every answer settles one event, so this ends.
    for (let due = p && holdingDue(p, events, jumpPct); due; due = holdingDue(p, events, jumpPct)) {
      entries.push(...eventEntries(p, due, due.now !== null, 0))
      p = positionsOf(entries)[0]
    }
    const fromTrades = p?.quantity ?? 0, short = p?.short ?? 0, matches = fromTrades === quantity && short === 0
    return { code, name, held: quantity, fromTrades, short, matches, since: matches ? (p?.lots[0]?.date ?? null) : null }
  }).sort((a, b) => Number(a.matches) - Number(b.matches) || a.name.localeCompare(b.name))
}
