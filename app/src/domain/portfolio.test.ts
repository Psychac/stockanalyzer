import { describe, expect, it } from 'vitest'
import type { Entry, Trade } from '../../api/_lib/private/records'
import type { Lot, Position } from './holdings'
import { accountsKept, ageOf, dayChange, holdingPeriods, longTermFrom, poolOf, stakes, swingMoney, tooMuch, totals, weights, type Held, type Last } from './portfolio'

let n = 0
/** Lots as [date, shares, price in rupees]. */
const held = (id: string, lots: [string | null, number, number][], last: Last | null, over: { account?: string; sector?: string; pool?: Held['pool'] } = {}): Held => {
  const own: Lot[] = lots.map(([date, quantity, price]) => ({ id: `l${++n}`, date, quantity, costPaise: quantity * price * 100, chargesPaise: 0 }))
  const position: Position = { account: over.account ?? 'Groww', instrumentId: `NSE:${id}`, name: id, lots: own, sales: [], short: 0, entries: [], updatedAt: 0, quantity: own.reduce((q, l) => q + l.quantity, 0), costPaise: own.reduce((q, l) => q + l.costPaise, 0) }
  return { position, last, sector: over.sector ?? 'IT', pool: over.pool ?? 'long' }
}
const DAY = '2026-12-29'
const at = (price: number, prev: number | null, date = DAY): Last => ({ price, prev, date })

describe('the change of the day', () => {
  it('counts from the close before', () => expect(dayChange(held('A', [['2026-01-05', 10, 50]], at(102, 100)), DAY)).toBe(2_000))
  it('counts shares bought that day from what they cost', () => {
    // 10 x (102 - 100) and 5 x (102 - 101)
    expect(dayChange(held('A', [['2026-01-05', 10, 50], [DAY, 5, 101]], at(102, 100)), DAY)).toBe(2_500)
  })
  it('leaves out shares bought after the day of the price', () => expect(dayChange(held('A', [['2026-12-30', 5, 90]], at(102, 100)), DAY)).toBe(0))
  it('counts undated shares as held before, and a stock that did not trade as unchanged', () => {
    expect(dayChange(held('A', [[null, 10, 50]], at(99, 100)), DAY)).toBe(-1_000)
    expect(dayChange(held('A', [[null, 10, 50]], at(99, 100, '2026-12-28')), DAY)).toBe(0)
  })
  it('is not known without a price or a close before it', () => {
    expect(dayChange(held('A', [[null, 1, 1]], null), DAY)).toBeNull()
    expect(dayChange(held('A', [[null, 1, 1]], at(1, null)), DAY)).toBeNull()
  })
})

describe('totals', () => {
  it('adds up what has a price, and says how many do not', () => {
    const t = totals([held('A', [[null, 10, 50]], at(102, 100)), held('B', [[null, 5, 200]], at(196, 200)), held('C', [[null, 5, 200]], null)])
    // 1020 + 980 = 2000 now. 20 up and 20 down that day. Paid 500 + 1000.
    expect(t).toEqual({ valuePaise: 200_000, costPaise: 150_000, dayPaise: 0, dayPct: 0, day: DAY, without: 1 })
    expect(totals([held('A', [[null, 10, 50]], at(102, 100))])).toMatchObject({ dayPaise: 2_000, dayPct: expect.closeTo(2) })
  })
  it('is empty with nothing held', () => expect(totals([])).toEqual({ valuePaise: 0, costPaise: 0, dayPaise: 0, dayPct: null, day: null, without: 0 }))
})

describe('weights and stakes', () => {
  const all = [held('A', [[null, 1, 100]], at(100, 100)), held('A', [[null, 2, 50]], at(100, 100), { account: 'Direct' }), held('B', [[null, 1, 100]], at(100, 100), { sector: 'Banks' }), held('C', [[null, 9, 1]], null, { sector: 'Banks' })]
  it('divide the value, the largest first', () => {
    expect(weights(all, h => h.sector)).toEqual([{ name: 'IT', valuePaise: 30_000, pct: 75 }, { name: 'Banks', valuePaise: 10_000, pct: 25 }])
    expect(weights(all, h => h.position.account).map(w => [w.name, w.pct])).toEqual([['Direct', 50], ['Groww', 50]])
    expect(weights([all[3]], h => h.sector)).toEqual([])
  })
  it('join the accounts of a stock, by value, those without a price last', () => {
    expect(stakes(all)).toMatchObject([{ name: 'A', accounts: ['Groww', 'Direct'], quantity: 3, costPaise: 20_000, valuePaise: 30_000 }, { name: 'B', valuePaise: 10_000 }, { name: 'C', valuePaise: null }])
  })
})

describe('holding period', () => {
  it('is long-term the day after the months are full', () => {
    expect(longTermFrom('2026-01-05', 12)).toBe('2027-01-06')
    expect(longTermFrom('2025-12-31', 12)).toBe('2027-01-01')
    expect(longTermFrom('2024-02-29', 12)).toBe('2025-03-01')
    expect(longTermFrom('2026-08-31', 6)).toBe('2027-03-01')
  })
  it('counts the days left', () => {
    expect(ageOf({ date: '2025-12-30' }, DAY, 12)).toEqual({ from: '2026-12-31', daysLeft: 2 })
    expect(ageOf({ date: '2025-12-28' }, DAY, 12)).toEqual({ from: '2026-12-29', daysLeft: 0 })
    expect(ageOf({ date: null }, DAY, 12)).toBeNull()
  })
  it('sums up all shares, joining the same stock and day across accounts', () => {
    const p = [held('A', [['2024-01-05', 4, 1], ['2026-01-05', 2, 1]], null), held('A', [['2026-01-05', 3, 1]], null, { account: 'Direct' }), held('B', [[null, 7, 1], ['2025-12-30', 1, 1]], null)].map(h => h.position)
    expect(holdingPeriods(p, DAY, 12)).toEqual({
      long: 4, short: 6, unknown: [{ instrumentId: 'NSE:B', name: 'B' }],
      next: [{ instrumentId: 'NSE:B', name: 'B', quantity: 1, from: '2026-12-31', daysLeft: 2 }, { instrumentId: 'NSE:A', name: 'A', quantity: 5, from: '2027-01-06', daysLeft: 8 }],
    })
  })
})

describe('too much in one place', () => {
  const one = (id: string, rupees: number, sector: string, account?: string) => held(id, [[null, 1, 1]], at(rupees, rupees), { sector, account })
  it('names companies and sectors above their limit, all accounts together, the worst first', () => {
    // Of 1,000: A 100 + 100, B 150, C 100, a fund 300 and 250 in others. Banks: A and B, 350.
    const all = [one('A', 100, 'Banks'), one('A', 100, 'Banks', 'Direct'), one('B', 150, 'Banks'), one('C', 100, 'IT'), one('FUND', 300, '?'), one('D', 120, 'Power'), one('E', 120, 'Autos'), one('F', 10, 'IT')]
    const found = tooMuch(all, { maxStockPct: 12, maxSectorPct: 30 }, h => h.position.name === 'FUND', '?')
    expect(found.map(f => [f.name, Math.round(f.pct), f.overPaise])).toEqual([['A', 20, 8_000], ['B', 15, 3_000], ['Banks', 35, 5_000]])
    // Exactly at the limit is fine: D and E are 12%.
    // Swing trades neither count nor make the rest look smaller: B is 60 of the 100 that are long-term.
    const mixed = [{ ...one('A', 900, 'Banks'), pool: 'swing' as const }, one('B', 60, 'IT'), one('FUND', 40, '?')]
    expect(tooMuch(mixed, { maxStockPct: 12, maxSectorPct: 70 }, h => h.position.name === 'FUND', '?').map(f => [f.name, f.pct])).toEqual([['B', 60]])
    expect(tooMuch([], { maxStockPct: 12, maxSectorPct: 30 }, () => false, '?')).toEqual([])
  })
})

it('takes a holding as long-term until its own account says otherwise', () => {
  const pools = [{ id: 'x', account: 'Groww', instrumentId: 'NSE:A', pool: 'swing' as const }]
  expect([poolOf(pools, 'Groww', 'NSE:A'), poolOf(pools, 'ICICI Direct', 'NSE:A'), poolOf(pools, 'Groww', 'NSE:B')]).toEqual(['swing', 'long', 'long'])
})

describe('how long an account was left alone', () => {
  const on = (day: string, time = '10:00') => Date.parse(`${day}T${time}:00+05:30`)
  const own = (account: string, updatedAt: number, source = 'manual', quantity = 1): Position => ({ ...held('A', [[null, quantity, 1]], null, { account }).position, quantity, updatedAt, entries: [{ source } as Entry] })
  const kept = (positions: Position[], checks: { id: string; account: string; checkedAt: number }[] = []) => accountsKept(positions, checks, DAY, s => s === 'breeze')
  it('counts calendar days in India from the newest change', () => {
    expect(kept([own('Groww', on('2026-12-01')), own('Groww', on('2026-12-22', '23:59'))])).toEqual([{ account: 'Groww', at: on('2026-12-22', '23:59'), days: 7, byHand: true }])
    expect(kept([own('Groww', on('2026-12-23', '00:01'))])[0].days).toBe(6)
  })
  it('starts again when you say nothing changed, in that account only', () => {
    const checks = [{ id: 'Groww', account: 'Groww', checkedAt: on('2026-12-28') }]
    expect(kept([own('Groww', on('2026-12-01')), own('Other', on('2026-12-10'))], checks).map(k => [k.account, k.days])).toEqual([['Other', 19], ['Groww', 1]])
    // A change after that counts from itself.
    expect(kept([own('Groww', on(DAY))], checks)[0].days).toBe(0)
  })
  it('knows an account a broker import keeps, and leaves out one that is empty', () => {
    expect(kept([own('ICICI', 0), own('ICICI', 0, 'breeze'), own('Pasted', 0, 'pasted'), own('Old', 0, 'manual', 0)]).map(k => [k.account, k.byHand])).toEqual([['ICICI', false], ['Pasted', true]])
  })
  it('is never below 0, when another device has a faster clock', () => expect(kept([own('Groww', on('2026-12-31'))])[0].days).toBe(0))
})

describe('money in swing trades', () => {
  const trade = (id: string, quantity: number, sold = 0, account: Trade['account'] = 'real') => ({
    account, instrumentId: `NSE:${id}`, quantity, amountPaise: quantity * 10_000, chargesPaise: 0, riskPaise: 1, exits: sold ? [{ date: DAY, quantity: sold, amountPaise: 1, chargesPaise: 0 }] : [],
  }) as unknown as Trade
  const long = held('L', [['2026-01-05', 10, 50]], at(200, 100)), bare = held('N', [['2026-01-05', 10, 50]], null)
  it('counts open real trades at cost, and the same shares only once', () => {
    // T: 10 bought, 4 sold: ₹600. S: a trade of ₹500 and holdings of ₹300 and ₹400: ₹700. Paper counts nothing.
    const swing = (account: string, n: number) => held('S', [['2026-01-05', n, 100]], at(500, 100), { account, pool: 'swing' })
    // The whole: ₹2,000 at today's price, ₹500 at cost without one, and ₹5,000 of capital.
    expect(swingMoney([long, bare, swing('Groww', 3), swing('Direct', 4)], [trade('T', 10, 4), trade('S', 5), trade('P', 90, 0, 'paper')], 5000)).toEqual({ usedPaise: 130_000, wholePaise: 750_000 })
  })
  it('takes what is in trades when that is more than the capital', () => expect(swingMoney([long], [trade('T', 10)], 300)).toEqual({ usedPaise: 100_000, wholePaise: 300_000 }))
  it('is not known without long-term holdings', () => expect(swingMoney([], [trade('T', 10)], 5000)).toBeNull())
})
