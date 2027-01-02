import type { Entry } from '../../api/_lib/private/records.js'
import type { Position } from './holdings.js'
import { hasParted } from './tradeHistory.js'

/** One holding as a broker reports it. */
export interface BrokerRow {
  /** The broker's own name for the stock. */
  code: string
  isin: string | null
  quantity: number
  /** Average cost of a share in paise, not rounded. Null when the broker did not say. */
  averagePaise: number | null
}
export interface Stock { instrumentId: string; name: string }
export type MatchedRow = BrokerRow & Stock

export interface ImportChange extends Stock {
  /**
   * `same` keeps your entries. `new` and `changed` put others in their place: the trades when they are known, else one `held` entry. `dated`
   * does so too, with the number of shares unchanged. `past` adds a stock that was sold completely, and `gone` removes them.
   */
  kind: 'new' | 'changed' | 'dated' | 'past' | 'same' | 'gone'
  isin: string | null
  was: number
  quantity: number
  /** What the shares cost together. Null when it still has to be filled in. */
  amountPaise: number | null
  /** The entries it replaces. */
  old: Entry[]
  /** What the trades say, when they lead to exactly these shares. */
  history?: Position
}

/** Trades whose average is not even near the broker's own are misread. Smaller differences are normal: sales, charges and demergers are counted in several ways. */
const farOff = (p: Position, averagePaise: number | null) => {
  if (averagePaise === null || !p.quantity || hasParted(p)) return false
  const ratio = p.costPaise / p.quantity / averagePaise
  return ratio > 2 || ratio < 0.5
}

/** The same things done, whenever they were written down. */
function alike(a: Entry[], b: Entry[]) {
  const facts = (list: Entry[]) => list.map(e => [e.id, e.side, e.date, e.quantity, e.per, e.costPct, e.amountPaise, e.chargesPaise].join()).sort().join(';')
  return facts(a) === facts(b)
}

/** Two rows for one stock (say, some of it pledged) are one holding. */
function merged(rows: MatchedRow[]): MatchedRow[] {
  const out = new Map<string, MatchedRow>()
  for (const r of rows) {
    const had = out.get(r.instrumentId)
    if (!had) { out.set(r.instrumentId, r); continue }
    const quantity = had.quantity + r.quantity
    const known = had.averagePaise !== null && r.averagePaise !== null
    out.set(r.instrumentId, { ...had, quantity, averagePaise: known ? (had.averagePaise! * had.quantity + r.averagePaise! * r.quantity) / quantity : null })
  }
  return [...out.values()]
}

/**
 * What importing would change in one account. Entries made by hand know the dates, which brokers leave out, so they are kept as
 * long as they add up to the same number of shares. `source` is what marks the entries of earlier imports. `histories` are the stocks as the
 * broker's trades have them (tradeHistory.ts). One is only used when it leads to exactly the shares that are there, at a cost that can be right.
 */
export function planImport(rows: MatchedRow[], held: Position[], source: string, histories: Map<string, Position> = new Map()): ImportChange[] {
  const byHand = (p: Position) => p.entries.some(e => e.source !== source && e.source !== 'split' && e.source !== 'bonus')
  const before = new Map(held.map(p => [p.instrumentId, p]))
  const out = merged(rows).map(({ instrumentId, name, isin, quantity, averagePaise }): ImportChange => {
    const p = before.get(instrumentId), h = histories.get(instrumentId)
    before.delete(instrumentId)
    if (h && h.quantity === quantity && !h.short && !farOff(h, averagePaise)) {
      const agrees = !!p && p.quantity === quantity && !p.short
      const kind = !p ? 'new' : !agrees ? 'changed' : byHand(p) || alike(p.entries, h.entries) ? 'same' : 'dated'
      return { kind, instrumentId, name, isin, quantity, amountPaise: h.costPaise, was: p?.quantity ?? 0, old: p?.entries ?? [], history: h }
    }
    const amountPaise = averagePaise === null ? null : Math.round(averagePaise * quantity)
    const base = { instrumentId, name, isin, quantity, amountPaise, was: p?.quantity ?? 0, old: p?.entries ?? [] }
    if (!p) return { ...base, kind: 'new' }
    // Also one sold completely before: its entries would go, and the sales with them, which must be said.
    if (p.quantity !== quantity || p.short > 0) return { ...base, kind: 'changed' }
    // Trades imported before know more than the average does.
    const imported = p.entries.every(e => e.source === source && e.side === 'held')
    const wrong = imported ? amountPaise !== null && amountPaise !== p.costPaise : !byHand(p) && farOff(p, averagePaise)
    return { ...base, kind: wrong ? 'changed' : 'same' }
  })
  const listed = new Set(rows.map(r => r.instrumentId))
  for (const h of histories.values()) {
    const p = before.get(h.instrumentId)
    if (listed.has(h.instrumentId) || h.quantity || h.short || (p && byHand(p))) continue
    before.delete(h.instrumentId)
    if (!p || !alike(p.entries, h.entries)) out.push({ kind: 'past', instrumentId: h.instrumentId, name: h.name, isin: null, was: p?.quantity ?? 0, quantity: 0, amountPaise: 0, old: p?.entries ?? [], history: h })
  }
  // Something sold completely before has nothing left to remove.
  for (const p of before.values()) if (p.quantity > 0 || p.short > 0) out.push({ kind: 'gone', instrumentId: p.instrumentId, name: p.name, isin: null, was: p.quantity, quantity: 0, amountPaise: 0, old: p.entries })
  const order = ['new', 'changed', 'dated', 'past', 'gone', 'same']
  return out.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.name.localeCompare(b.name))
}
