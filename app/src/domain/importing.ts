import type { Entry } from '../../api/_lib/private/records.js'
import type { Position } from './holdings.js'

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
  /** `same` keeps your entries. `new` and `changed` put one `held` entry in their place, and `gone` removes them. */
  kind: 'new' | 'changed' | 'same' | 'gone'
  isin: string | null
  was: number
  quantity: number
  /** What the shares cost together. Null when it still has to be filled in. */
  amountPaise: number | null
  /** The entries it replaces. */
  old: Entry[]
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
 * long as they add up to the same number of shares. `source` is what marks the entries of earlier imports.
 */
export function planImport(rows: MatchedRow[], held: Position[], source: string): ImportChange[] {
  const before = new Map(held.map(p => [p.instrumentId, p]))
  const out = merged(rows).map(({ instrumentId, name, isin, quantity, averagePaise }): ImportChange => {
    const p = before.get(instrumentId)
    before.delete(instrumentId)
    const amountPaise = averagePaise === null ? null : Math.round(averagePaise * quantity)
    const base = { instrumentId, name, isin, quantity, amountPaise, was: p?.quantity ?? 0, old: p?.entries ?? [] }
    if (!p) return { ...base, kind: 'new' }
    // Also one sold completely before: its entries would go, and the sales with them, which must be said.
    if (p.quantity !== quantity || p.short > 0) return { ...base, kind: 'changed' }
    const imported = p.entries.every(e => e.source === source)
    return { ...base, kind: imported && amountPaise !== null && amountPaise !== p.costPaise ? 'changed' : 'same' }
  })
  // Something sold completely before has nothing left to remove.
  for (const p of before.values()) if (p.quantity > 0 || p.short > 0) out.push({ kind: 'gone', instrumentId: p.instrumentId, name: p.name, isin: null, was: p.quantity, quantity: 0, amountPaise: 0, old: p.entries })
  const order = ['new', 'changed', 'gone', 'same']
  return out.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.name.localeCompare(b.name))
}
