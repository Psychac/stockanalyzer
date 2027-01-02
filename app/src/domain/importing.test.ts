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
  describe('with what the trades say', () => {
    const buy = (id: string, quantity: number, over: Partial<Entry> = {}): Entry => ({ ...entry(id, 'buy', quantity, quantity * 10_000, 'breeze'), id: `breeze:${id}:${quantity}`, ...over })
    const sell = (id: string, quantity: number): Entry => ({ ...buy(id, quantity), id: `breeze:${id}:s${quantity}`, side: 'sell', date: '2026-02-05' })
    const withTrades = (rows: MatchedRow[], trades: Entry[], entries: Entry[] = []) => planImport(rows, positionsOf(entries), 'breeze', new Map(positionsOf(trades).map(p => [p.instrumentId, p])))
    const kinds = (...a: Parameters<typeof withTrades>) => withTrades(...a).map(c => [c.name, c.kind, c.quantity, !!c.history])
    it('uses them when they lead to the shares there are, and not otherwise', () => {
      expect(kinds([row('A', 6), row('B', 9)], [buy('A', 10), sell('A', 4), buy('B', 5)])).toEqual([['A', 'new', 6, true], ['B', 'new', 9, false]])
      expect(kinds([row('A', 6)], [buy('A', 6), { ...sell('A', 2), date: '2025-01-01' }])).toEqual([['A', 'new', 6, false]])
    })
    it('puts them in place of an earlier import, and then leaves them alone', () => {
      const trades = [buy('A', 10), sell('A', 4)]
      const [c] = withTrades([row('A', 6)], trades, [entry('A', 'held', 6, 60_000, 'breeze')])
      expect(c).toMatchObject({ kind: 'dated', quantity: 6, amountPaise: 60_000 })
      expect(c.old).toHaveLength(1)
      expect(kinds([row('A', 6)], trades, trades)).toEqual([['A', 'same', 6, true]])
      // Also when the trades cannot be read the next time, and the broker's average differs.
      expect(kinds([row('A', 6, 9_900)], [], trades)).toEqual([['A', 'same', 6, false]])
    })
    it('corrects an earlier import whose cost was wrong, and never takes trades far from the average of the broker', () => {
      const wrong = [buy('A', 5, { amountPaise: 250_000 })], right = [buy('A', 5)]
      expect(withTrades([row('A', 5)], right, wrong)).toMatchObject([{ kind: 'dated', amountPaise: 50_000 }])
      expect(kinds([row('A', 5)], wrong)).toEqual([['A', 'new', 5, false]])
      expect(withTrades([row('A', 5)], wrong, wrong)).toMatchObject([{ kind: 'changed', amountPaise: 50_000 }])
      // After a demerger the broker may still show the old cost.
      expect(kinds([row('A', 5, 32_000)], [buy('A', 5, { id: 'breeze:A:2025-10-14:from:0' })])).toEqual([['A', 'new', 5, true]])
    })
    it('keeps what was entered by hand while the number of shares agrees', () => {
      expect(kinds([row('A', 10)], [buy('A', 10)], [entry('A', 'buy', 10, 5)])).toEqual([['A', 'same', 10, true]])
      expect(kinds([row('A', 12)], [buy('A', 12)], [entry('A', 'buy', 10, 5)])).toEqual([['A', 'changed', 12, true]])
    })
    it('adds what was sold completely, once, and not over what was entered by hand', () => {
      const trades = [buy('A', 10), sell('A', 10)]
      expect(kinds([], trades)).toEqual([['A', 'past', 0, true]])
      expect(kinds([], trades, trades)).toEqual([])
      expect(kinds([], trades, [entry('A', 'held', 10, 5, 'breeze')])).toEqual([['A', 'past', 0, true]])
      expect(kinds([], trades, [entry('A', 'buy', 10, 5)])).toEqual([['A', 'gone', 0, false]])
      // Bought so lately that the account does not show it yet.
      expect(kinds([], [buy('A', 10)])).toEqual([])
    })
  })
  it('leaves an unknown price open, and joins two rows of one stock', () => {
    expect(brief([row('A', 1, null)])).toEqual([['A', 'new', 0, 1, null]])
    expect(brief([row('A', 1, 100), row('A', 3, 200)])).toEqual([['A', 'new', 0, 4, 700]])
    expect(brief([row('A', 1, 100), row('A', 3, null)])[0][4]).toBeNull()
  })
})
