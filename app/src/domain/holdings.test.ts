import { describe, expect, it } from 'vitest'
import type { Entry } from '../../api/_lib/private/records'
import { dateProblem, entryProblem, positionsOf, worthOf } from './holdings'

let n = 0
/** Rupees in, paise stored. */
const entry = (side: Entry['side'], quantity: number, price: number, date: string | null, over: Partial<Entry> = {}): Entry =>
  ({ id: `e${++n}`, account: 'Groww', instrumentId: 'NSE:TCS', name: 'TCS', side, date, quantity, amountPaise: Math.round(quantity * price * 100), chargesPaise: 0, addedAt: n, source: 'manual', ...over })

describe('positions', () => {
  it('adds up what was bought, and sells the oldest first', () => {
    const [p] = positionsOf([entry('buy', 10, 100, '2026-01-05'), entry('buy', 10, 200, '2026-02-05'), entry('sell', 15, 250, '2026-03-05')])
    // 10 at 100 are gone, and 5 of those at 200. Left: 5 at 200.
    expect(p).toMatchObject({ quantity: 5, costPaise: 100_000, short: 0, lots: [{ date: '2026-02-05', quantity: 5, costPaise: 100_000 }] })
  })
  it('goes by date, not by the order of entry, and takes undated shares as the oldest', () => {
    const [p] = positionsOf([entry('sell', 5, 300, '2026-03-01'), entry('buy', 5, 200, '2026-02-01'), entry('held', 5, 100, null)])
    expect(p).toMatchObject({ quantity: 5, costPaise: 100_000, short: 0 })
  })
  it('counts shares bought and sold on one day, in whichever order they were entered', () => {
    expect(positionsOf([entry('sell', 5, 101, '2026-02-01'), entry('buy', 5, 100, '2026-02-01')])[0]).toMatchObject({ quantity: 0, short: 0 })
  })
  it('sells shares bought that day before older ones, and remembers what each sale was matched with', () => {
    const [p] = positionsOf([entry('buy', 10, 100, '2026-01-05', { chargesPaise: 100 }), entry('buy', 5, 200, '2026-02-05'), entry('sell', 9, 210, '2026-02-05', { chargesPaise: 90 })])
    expect(p.sales).toMatchObject([
      { quantity: 5, bought: '2026-02-05', intraday: true, costPaise: 100_000, proceedsPaise: 105_000, sellChargesPaise: 50, buyChargesPaise: 0 },
      { quantity: 4, bought: '2026-01-05', intraday: false, costPaise: 40_000, proceedsPaise: 84_000, sellChargesPaise: 40, buyChargesPaise: 40 },
    ])
    expect(p.lots).toMatchObject([{ quantity: 6, costPaise: 60_000, chargesPaise: 60 }])
  })
  it('loses no paisa when a lot does not divide evenly', () => {
    const rest = positionsOf([entry('buy', 3, 0, '2026-01-01', { amountPaise: 1000 }), entry('sell', 1, 5, '2026-01-02')])[0]
    expect(rest.costPaise).toBe(667) // 1000 less a third, 333
    expect(positionsOf([...rest.entries, entry('sell', 2, 5, '2026-01-03')])[0]).toMatchObject({ quantity: 0, costPaise: 0 })
  })
  it('keeps accounts and stocks apart', () => {
    const all = positionsOf([entry('buy', 1, 1, '2026-01-01'), entry('buy', 2, 1, '2026-01-01', { account: 'Direct' }), entry('buy', 3, 1, '2026-01-01', { instrumentId: 'BSE:532540', name: 'TCS B' })])
    expect(all.map(p => [p.account, p.instrumentId, p.quantity])).toEqual([['Direct', 'NSE:TCS', 2], ['Groww', 'NSE:TCS', 1], ['Groww', 'BSE:532540', 3]])
  })
  it('takes free shares at no cost, as after a bonus', () => {
    expect(positionsOf([entry('buy', 10, 300, '2026-01-01'), entry('buy', 20, 0, '2026-02-01')])[0]).toMatchObject({ quantity: 30, costPaise: 300_000 })
  })
  it('says when more was sold than bought', () => {
    expect(positionsOf([entry('buy', 5, 100, '2026-01-01'), entry('sell', 8, 100, '2026-01-02')])[0]).toMatchObject({ quantity: 0, short: 3 })
  })
})

describe('worth', () => {
  it('compares the value now with the cost', () => {
    expect(worthOf({ quantity: 10, costPaise: 100_000 }, 125.5)).toEqual({ valuePaise: 125_500, gainPaise: 25_500, gainPct: expect.closeTo(25.5) })
    expect(worthOf({ quantity: 10, costPaise: 0 }, 1).gainPct).toBeNull()
  })
})

describe('checking a new entry', () => {
  const had = [entry('buy', 10, 100, '2026-02-01')]
  it('refuses to sell what was not there, on that day', () => {
    expect(entryProblem(had, entry('sell', 11, 100, '2026-03-01'), '2026-12-29')).toBe('That is 1 more than you held in Groww on that day.')
    expect(entryProblem(had, entry('sell', 10, 100, '2026-01-01'), '2026-12-29')).toMatch(/10 more/)
    expect(entryProblem(had, entry('sell', 10, 100, '2026-03-01'), '2026-12-29')).toBeNull()
  })
  it('needs a date that has been, except for shares already held', () => {
    expect(entryProblem([], entry('buy', 1, 1, '2026-12-30'), '2026-12-29')).toMatch(/future/)
    expect(entryProblem([], entry('buy', 1, 1, null), '2026-12-29')).toMatch(/date/)
    expect(entryProblem([], entry('held', 1, 1, null), '2026-12-29')).toBeNull()
  })
})

describe('dating an entry', () => {
  it('is refused when shares were sold before it, or it is in the future', () => {
    const e = entry('held', 10, 100, null), all = [e, entry('sell', 4, 120, '2026-03-01')]
    expect(dateProblem(all, e.id, '2026-02-01', '2026-12-29')).toBeNull()
    expect(dateProblem(all, e.id, '2026-04-01', '2026-12-29')).toMatch(/sold before/)
    expect(dateProblem(all, e.id, '2026-12-30', '2026-12-29')).toMatch(/future/)
  })
})
