import type { MetalsConfig } from '../config/schema.js'
import type { Position } from './holdings.js'
import { valueOf, type Held } from './portfolio.js'
import { isFund } from './isFund.js'

/** How much gold and silver to buy this week, from how large a part of everything they are. */

export type Metal = 'gold' | 'silver'
export const METALS: Metal[] = ['gold', 'silver']

/** The metal a fund or a sovereign gold bond is for, or null. A company with gold in its name is a company. */
export function metalOf({ instrumentId, name, entries }: Pick<Position, 'instrumentId' | 'name' | 'entries'>): Metal | null {
  const text = `${name} ${instrumentId}`.toLowerCase()
  if (/:sgb|sovereign gold/.test(text)) return 'gold'
  if (!isFund({ name, isin: entries.find(e => e.isin)?.isin })) return null
  const gold = text.includes('gold'), silver = text.includes('silver')
  // One that holds both cannot be split.
  return gold === silver ? null : gold ? 'gold' : 'silver'
}

/** The Monday of a day's week (YYYY-MM-DD). */
export function mondayOf(day: string): string {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7))
  return d.toISOString().slice(0, 10)
}

export interface MetalPlan {
  metal: Metal
  valuePaise: number
  /** Of all holdings. */
  pct: number
  target: number
  range: [low: number, high: number]
  /** `far`: so far above the range that selling some makes sense. */
  state: 'below' | 'inside' | 'above' | 'far'
  /** What to buy this week in all, 0 when it is above its range, and what is left of it. Null until the usual amount is set. */
  week: { amountPaise: number; leftPaise: number } | null
  /** Bought since Monday, as far as the entries have a date. */
  boughtPaise: number
  /** What to sell to get back to the target, when far above. The money is taken to stay among the holdings. */
  sellPaise: number
  /** The fund of this metal you hold most of, and how many whole units what is left buys. */
  fund: { instrumentId: string; name: string; price: number; units: number } | null
}

/** A holding without a price counts at what it cost. Null when nothing is held. */
export function metalPlans(held: Held[], cfg: MetalsConfig, today: string): MetalPlan[] | null {
  const worth = (h: Held) => valueOf(h) ?? h.position.costPaise
  const sum = (list: Held[]) => list.reduce((n, h) => n + worth(h), 0)
  const total = sum(held), monday = mondayOf(today)
  if (total <= 0) return null
  const own = { gold: { target: cfg.goldPct, band: cfg.goldBand, usual: cfg.goldWeekly }, silver: { target: cfg.silverPct, band: cfg.silverBand, usual: cfg.silverWeekly } }
  return METALS.map(metal => {
    const { target, band, usual } = own[metal]
    const mine = held.filter(h => metalOf(h.position) === metal)
    const valuePaise = sum(mine), pct = (valuePaise / total) * 100
    const state = pct < target - band ? 'below' : pct <= target + band ? 'inside' : pct <= target + band * cfg.sellBands ? 'above' : 'far'
    const boughtPaise = mine.flatMap(h => h.position.entries).filter(e => e.side === 'buy' && e.date !== null && e.date >= monday && e.date <= today).reduce((n, e) => n + e.amountPaise, 0)
    const amountPaise = state === 'below' ? Math.round(usual * 100 * cfg.belowTimes) : state === 'inside' ? Math.round(usual * 100) : 0
    const week = usual > 0 ? { amountPaise, leftPaise: Math.max(0, amountPaise - boughtPaise) } : null
    const most = mine.filter(h => h.last && h.position.quantity > 0).sort((a, b) => worth(b) - worth(a))[0]
    return {
      metal, valuePaise, pct, target, range: [Math.max(0, target - band), Math.min(100, target + band)], state, week, boughtPaise,
      sellPaise: state === 'far' ? Math.round(valuePaise - (total * target) / 100) : 0,
      fund: most ? { instrumentId: most.position.instrumentId, name: most.position.name, price: most.last!.price, units: Math.floor((week?.leftPaise ?? 0) / Math.round(most.last!.price * 100)) } : null,
    }
  })
}
