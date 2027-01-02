import type { Entry, Trade } from '../../api/_lib/private/records.js'
import { asOf, positionsOf, type Position } from './holdings.js'
import { resultOf } from './journal.js'
import type { PriceEvent } from './types.js'

/**
 * Splits and bonuses in what you own. Prices follow them by themselves, but the number of shares is yours to say: this finds the
 * holdings and open trades that still have the number from before, and works out the new one.
 */
export interface Ratio { /** Shares there are afterwards, for every `per` before. */ get: number; per: number }
export interface Terms { split: Ratio | null; /** Free shares for every `per` held, after the split if both are on one day. */ bonus: Ratio | null }

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)
const ratio = (get: number, per: number): Ratio => { const g = gcd(get, per); return { get: get / g, per: per / g } }
const paise = (rupees: string) => Math.round(Number(rupees) * 100)

/** Read from the words the nightly job made of NSE's list (actionWords). Null when they, or the change of the price, do not tell the new number of shares. */
export function termsOf(e: PriceEvent): Terms | null {
  const terms: Terms = { split: null, bonus: null }
  for (const part of e.what?.split(' and ') ?? []) {
    const split = /^(?:Split|Merged shares), ₹([\d.]+) to ₹([\d.]+)$/.exec(part), bonus = /^Bonus (\d+):(\d+)$/.exec(part)
    if (split && !terms.split) terms.split = ratio(paise(split[1]), paise(split[2]))
    else if (bonus && !terms.bonus) terms.bonus = ratio(Number(bonus[1]), Number(bonus[2]))
    else return null
  }
  if (!terms.split && !terms.bonus) return null
  const all = total(terms)
  return Math.abs((e.factor * all.get) / all.per - 1) < 0.01 ? terms : null
}
/** Both together. */
function total({ split, bonus }: Terms): Ratio {
  const s = split ?? { get: 1, per: 1 }, b = bonus ?? { get: 0, per: 1 }
  return ratio(s.get * (b.get + b.per), s.per * b.per)
}
const times = (n: number, r: Ratio) => Math.floor((n * r.get) / r.per)

export interface Due {
  event: PriceEvent
  /** Null when the new number is not known. */
  terms: Terms | null
  /** Shares from before it, and what they became. */
  was: number
  now: number | null
}
/** One id for each, so two devices record the same event once. */
const idOf = (kind: 'split' | 'bonus', p: Pick<Position, 'account' | 'instrumentId'>, date: string) => `${kind}:${p.account}:${p.instrumentId}:${date}`
export const splitId = (p: Pick<Position, 'account' | 'instrumentId'>, date: string) => idOf('split', p, date)
/** Something the list has no terms for is only worth a question when the price changed a lot. */
const large = (e: PriceEvent, jumpPct: number) => Math.abs(e.factor - 1) * 100 >= jumpPct

/** The oldest event a holding does not follow yet, or null. */
export function holdingDue(p: Position, events: PriceEvent[] | undefined, jumpPct: number): Due | null {
  for (const event of events ?? []) {
    const done = p.entries.some(e => e.id === idOf('split', p, event.date) || e.id === idOf('bonus', p, event.date)
      // Free shares entered by hand.
      || (e.side === 'buy' && e.amountPaise === 0 && e.source !== 'bonus' && e.date! >= event.date))
    if (done) continue
    const earlier = p.entries.filter(e => (e.date ?? '') < event.date)
    const old = new Set(earlier.filter(e => asOf(e) < event.date).map(e => e.id))
    const was = (positionsOf(earlier)[0]?.lots ?? []).reduce((n, l) => n + (old.has(l.id) ? l.quantity : 0), 0)
    if (!was) continue
    const terms = termsOf(event)
    const now = terms && (n => n + (terms.bonus ? times(n, terms.bonus) : 0))(terms.split ? times(was, terms.split) : was)
    if (now === null ? large(event, jumpPct) : now > 0 && now !== was) return { event, terms, was, now }
  }
  return null
}

/** What to record: with `follow` the new shares, else only that the numbers were right already. */
export function eventEntries(p: Position, { event: { date }, terms, was }: Due, follow: boolean, addedAt: number): Entry[] {
  const isin = p.entries.find(e => e.isin)?.isin
  const base = { account: p.account, instrumentId: p.instrumentId, name: p.name, ...(isin ? { isin } : {}), date, amountPaise: 0, chargesPaise: 0, addedAt }
  const split = (r: Ratio): Entry => ({ ...base, id: idOf('split', p, date), side: 'split', quantity: r.get, per: r.per, source: 'split' })
  if (!follow || !terms) return [split({ get: 1, per: 1 })]
  const free = terms.bonus ? times(terms.split ? times(was, terms.split) : was, terms.bonus) : 0
  return [
    ...(terms.split ? [split(terms.split)] : []),
    ...(free > 0 ? [{ ...base, id: idOf('bonus', p, date), side: 'buy' as const, quantity: free, source: 'bonus' }] : []),
  ]
}

/** The oldest event an open trade does not follow yet, or null. */
export function tradeDue(t: Trade, events: PriceEvent[] | undefined, jumpPct: number): Due | null {
  if (!resultOf(t).left) return null
  for (const event of events ?? []) {
    if (event.date <= t.opened || t.splits?.some(s => s.date === event.date)) continue
    const was = t.quantity - t.exits.reduce((n, x) => n + (x.date < event.date ? x.quantity : 0), 0)
    if (!was) continue
    const terms = termsOf(event)
    const now = terms && times(was, total(terms))
    if (now === null ? large(event, jumpPct) : now > 0 && now !== was) return { event, terms, was, now }
  }
  return null
}

/**
 * The trade in the new shares: more of them, each with a lower stop and targets. The money and 1 R stay as they are. Sales made
 * before the event are counted in new shares too; later ones already are.
 */
export function tradeAfter(t: Trade, { event: { date }, terms }: Due, follow: boolean): Trade {
  const r = follow && terms ? total(terms) : { get: 1, per: 1 }
  const each = (paise: number) => Math.max(1, Math.round((paise * r.per) / r.get))
  return {
    ...t, quantity: times(t.quantity, r), stopPaise: each(t.stopPaise), targetsPaise: t.targetsPaise.map(each),
    exits: t.exits.map(x => (x.date < date ? { ...x, quantity: Math.max(1, times(x.quantity, r)) } : x)),
    splits: [...(t.splits ?? []), { date, ...r }],
  }
}
