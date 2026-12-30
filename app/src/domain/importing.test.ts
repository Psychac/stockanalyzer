import { describe, expect, it } from 'vitest'
import type { Entry } from '../../api/_lib/private/records'
import { positionsOf } from './holdings'
import { planImport, type MatchedRow } from './importing'

let n = 0
const entry = (id: string, side: Entry['side'], quantity: number, amountPaise: number, source = 'manual'): Entry =>
  ({ id: `e${++n}`, account: 'ICICI Direct', instrumentId: `NSE:${id}`, name: id, side, date: side === 'held' ? null : '2026-01-05', quantity, amountPaise, chargesPaise: 0, addedAt: n, source })
const row = (id: string, quantity: number, averagePaise: number | null = 10_000): MatchedRow => ({ code: id, isin: `IN${id}`, instrumentId: `NSE:${id}`, name: id, quantity, averagePaise })
const plan = (rows: MatchedRow[], entries: Entry[] = []) => planImport(rows, positionsOf(entries), 'breeze')
const brief = (rows: MatchedRow[], entries?: Entry[]) => plan(rows, entries).map(c => [c.name, c.kind, c.was, c.quantity, c.amountPaise])

describe('importing holdings', () => {
  it('adds what is new, with the cost of all shares together', () => {
    expect(brief([row('A', 3, 12_345.67)])).toEqual([['A', 'new', 0, 3, 37_037]]) // 37,037.01
  })
  it('keeps entries made by hand while the number of shares agrees, as they know the dates', () => {
    expect(brief([row('A', 10, 99)], [entry('A', 'buy', 10, 1_000_000)])).toMatchObject([['A', 'same', 10, 10, 990]])
  })
  it('replaces them when it does not', () => {
    const mine = [entry('A', 'buy', 10, 1_000_000), entry('A', 'sell', 4, 500_000)]
    const [c] = plan([row('A', 8)], mine)
    expect(c).toMatchObject({ kind: 'changed', was: 6, quantity: 8, amountPaise: 80_000 })
    expect(c.old).toHaveLength(2)
  })
  it('follows a new average only where the entry came from an import', () => {
    expect(brief([row('A', 10, 200)], [entry('A', 'held', 10, 1000, 'breeze')])).toEqual([['A', 'changed', 10, 10, 2000]])
    expect(brief([row('A', 10, 100)], [entry('A', 'held', 10, 1000, 'breeze')])[0][1]).toBe('same')
    expect(brief([row('A', 10, null)], [entry('A', 'held', 10, 1000, 'breeze')])[0][1]).toBe('same')
  })
  it('removes what the broker no longer has, but keeps the record of what you sold', () => {
    expect(brief([], [entry('A', 'buy', 10, 1000), entry('B', 'buy', 5, 1000), entry('B', 'sell', 5, 2000)])).toEqual([['A', 'gone', 10, 0, 0]])
  })
  it('says so when a stock sold completely before is held again, as its old sales would go', () => {
    const [c] = plan([row('A', 8)], [entry('A', 'buy', 10, 1_000_000), entry('A', 'sell', 10, 1_200_000)])
    expect(c).toMatchObject({ kind: 'changed', was: 0, quantity: 8 })
    expect(c.old).toHaveLength(2)
  })
  it('leaves an unknown price open, and joins two rows of one stock', () => {
    expect(brief([row('A', 1, null)])).toEqual([['A', 'new', 0, 1, null]])
    expect(brief([row('A', 1, 100), row('A', 3, 200)])).toEqual([['A', 'new', 0, 4, 700]])
    expect(brief([row('A', 1, 100), row('A', 3, null)])[0][4]).toBeNull()
  })
})
