import { describe, expect, it } from 'vitest'
import type { Entry, Trade } from '../../api/_lib/private/records'
import { positionsOf } from './holdings'
import { bookOf, resultOf } from './journal'
import { eventEntries, holdingDue, termsOf, tradeAfter, tradeDue } from './ownSplits'
import type { PriceEvent } from './types'

let n = 0
const at = (day: string) => Date.parse(`${day}T12:00:00+05:30`)
/** Rupees in, paise stored. Entered on the day itself unless said otherwise. */
const entry = (side: Entry['side'], quantity: number, price: number, date: string | null, over: Partial<Entry> = {}): Entry =>
  ({ id: `e${++n}`, account: 'Groww', instrumentId: 'NSE:TCS', name: 'TCS', side, date, quantity, amountPaise: Math.round(quantity * price * 100), chargesPaise: 0, addedAt: at(date ?? '2026-01-01'), source: 'manual', ...over })
const SPLIT: PriceEvent = { date: '2026-06-10', factor: 0.2, what: 'Split, ₹10 to ₹2' }
const BONUS: PriceEvent = { date: '2026-06-10', factor: 0.5, what: 'Bonus 1:1' }
const BOTH: PriceEvent = { date: '2026-06-10', factor: 0.25, what: 'Split, ₹10 to ₹5 and Bonus 1:1' }
const UNKNOWN: PriceEvent = { date: '2026-06-10', factor: 0.5, what: null }

/** What the holding is after saying yes. */
function followed(entries: Entry[], e: PriceEvent) {
  const [p] = positionsOf(entries)
  return positionsOf([...entries, ...eventEntries(p, holdingDue(p, [e], 25)!, true, at('2026-06-11'))])[0]
}

describe('the terms of an event', () => {
  it('are read from its words', () => {
    expect(termsOf(SPLIT)).toEqual({ split: { get: 5, per: 1 }, bonus: null })
    expect(termsOf({ ...BONUS, factor: 2 / 3, what: 'Bonus 1:2' })).toEqual({ split: null, bonus: { get: 1, per: 2 } })
    expect(termsOf(BOTH)).toEqual({ split: { get: 2, per: 1 }, bonus: { get: 1, per: 1 } })
    expect(termsOf({ date: '2026-06-10', factor: 10, what: 'Merged shares, ₹1 to ₹10' })?.split).toEqual({ get: 1, per: 10 })
  })
  it('are not known without words, with something else on that day, or when the price changed by another amount', () => {
    expect(termsOf(UNKNOWN)).toBeNull()
    expect(termsOf({ ...BONUS, what: 'Bonus 1:1 and Demerger' })).toBeNull()
    expect(termsOf({ ...BONUS, factor: 0.9 })).toBeNull()
  })
})

describe('a holding', () => {
  it('gets the new shares of a split, with the same cost and date', () => {
    const had = [entry('buy', 100, 500, '2026-01-05')]
    expect(holdingDue(positionsOf(had)[0], [SPLIT], 25)).toMatchObject({ was: 100, now: 500 })
    const p = followed(had, SPLIT)
    expect(p).toMatchObject({ quantity: 500, costPaise: 5_000_000, lots: [{ date: '2026-01-05', quantity: 500, costPaise: 5_000_000 }] })
    expect(holdingDue(p, [SPLIT], 25)).toBeNull()
  })
  it('gets the free shares of a bonus at no cost, dated that day', () => {
    const p = followed([entry('buy', 100, 500, '2026-01-05')], BONUS)
    expect(p).toMatchObject({ quantity: 200, costPaise: 5_000_000, lots: [{ quantity: 100, costPaise: 5_000_000 }, { date: '2026-06-10', quantity: 100, costPaise: 0 }] })
    expect(holdingDue(p, [BONUS], 25)).toBeNull()
  })
  it('gets both when they fall on one day, the split first', () => {
    // 10 become 20, and 20 more are free.
    const p = followed([entry('buy', 10, 500, '2026-01-05')], BOTH)
    expect(p.lots.map(l => [l.quantity, l.costPaise])).toEqual([[20, 500_000], [20, 0]])
  })
  it('leaves sales from before as they were, and shares bought from that day on', () => {
    const p = followed([entry('buy', 100, 500, '2026-01-05'), entry('sell', 40, 600, '2026-03-05'), entry('buy', 7, 120, '2026-06-10')], SPLIT)
    expect(p.quantity).toBe(60 * 5 + 7)
    expect(p.sales).toMatchObject([{ quantity: 40, costPaise: 2_000_000 }])
  })
  it('puts right a sale in new shares that looked like too many', () => {
    const had = [entry('buy', 100, 500, '2026-01-05'), entry('sell', 300, 120, '2026-07-01')]
    expect(positionsOf(had)[0].short).toBe(200)
    expect(followed(had, SPLIT)).toMatchObject({ short: 0, quantity: 200, costPaise: 2_000_000 })
  })
  it('is not asked about shares counted after the event: an import, or "already held"', () => {
    const later = { addedAt: at('2026-07-01') }
    expect(holdingDue(positionsOf([entry('held', 500, 100, null, { ...later, source: 'breeze' })])[0], [SPLIT], 25)).toBeNull()
    // A date given later does not change how many there are.
    expect(holdingDue(positionsOf([entry('held', 500, 100, '2024-01-05', later)])[0], [SPLIT], 25)).toBeNull()
    expect(holdingDue(positionsOf([entry('held', 100, 500, null)])[0], [SPLIT], 25)).toMatchObject({ was: 100 })
    // A purchase typed in later is still the purchase of that day, and only it changes.
    expect(followed([entry('held', 500, 100, null, later), entry('buy', 10, 500, '2026-01-05', later)], SPLIT).quantity).toBe(550)
  })
  it('is not asked again once free shares were entered by hand, or the numbers were right', () => {
    const had = [entry('buy', 100, 500, '2026-01-05')]
    expect(holdingDue(positionsOf([...had, entry('buy', 100, 0, '2026-06-12')])[0], [BONUS], 25)).toBeNull()
    const [p] = positionsOf(had)
    const right = positionsOf([...had, ...eventEntries(p, holdingDue(p, [SPLIT], 25)!, false, 1)])[0]
    expect(right.quantity).toBe(100)
    expect(holdingDue(right, [SPLIT], 25)).toBeNull()
  })
  it('is asked about one event at a time, the oldest first', () => {
    const next: PriceEvent = { date: '2026-09-01', factor: 0.5, what: 'Bonus 1:1' }
    const p = followed([entry('buy', 100, 500, '2026-01-05')], SPLIT)
    expect(holdingDue(p, [SPLIT, next], 25)).toMatchObject({ event: next, was: 500, now: 1000 })
  })
  it('hears of a change without terms only when it is large', () => {
    const [p] = positionsOf([entry('buy', 100, 500, '2026-01-05')])
    expect(holdingDue(p, [UNKNOWN], 25)).toMatchObject({ was: 100, now: null })
    expect(holdingDue(p, [{ ...UNKNOWN, factor: 0.97 }], 25)).toBeNull()
  })
  it('loses no cost when shares are merged and a purchase is too small for a whole one', () => {
    // 5 and 27 make 32: 3 new shares, and 2 paid out in cash.
    const p = followed([entry('buy', 5, 10, '2026-01-05'), entry('buy', 27, 10, '2026-02-05')], { date: '2026-06-10', factor: 10, what: 'Merged shares, ₹1 to ₹10' })
    expect(p).toMatchObject({ quantity: 3, costPaise: 32_000 })
  })
  it('does not take a sale on the day of a bonus for a same-day trade', () => {
    const p = followed([entry('buy', 100, 500, '2026-01-05'), entry('sell', 50, 260, '2026-06-10')], BONUS)
    expect(p.sales).toMatchObject([{ bought: '2026-01-05', intraday: false }])
  })
})

describe('an open trade', () => {
  const trade = (over: Partial<Trade> = {}): Trade => ({
    id: 't', account: 'real', instrumentId: 'NSE:TCS', name: 'TCS', strategy: null, configVersion: null, opened: '2026-06-01', quantity: 100, amountPaise: 1_000_000, chargesPaise: 5000,
    stopPaise: 9500, targetsPaise: [11_000, 11_500], riskPaise: 60_000, exits: [], note: '', addedAt: 1, ...over,
  })
  const after = (t: Trade, e = SPLIT) => tradeAfter(t, tradeDue(t, [e], 25)!, true)
  it('gets more shares with a lower stop and targets, and risks the same', () => {
    const t = after(trade())
    expect(t).toMatchObject({ quantity: 500, stopPaise: 1900, targetsPaise: [2200, 2300], amountPaise: 1_000_000, riskPaise: 60_000 })
    expect(bookOf([t], '2026-06-20').openRiskPaise).toBe(bookOf([trade()], '2026-06-20').openRiskPaise)
    expect(tradeDue(t, [SPLIT], 25)).toBeNull()
    expect(after(trade(), BONUS)).toMatchObject({ quantity: 200, stopPaise: 4750 })
  })
  it('counts sales from before in new shares, and keeps what they made', () => {
    const half = trade({ exits: [{ date: '2026-06-05', quantity: 50, amountPaise: 550_000, chargesPaise: 5000 }] })
    expect(tradeDue(half, [SPLIT], 25)).toMatchObject({ was: 50, now: 250 })
    expect(resultOf(after(half))).toEqual({ ...resultOf(half), left: 250 })
  })
  it('is not asked when bought from that day on, already sold, or answered', () => {
    expect(tradeDue(trade({ opened: '2026-06-10' }), [SPLIT], 25)).toBeNull()
    expect(tradeDue(trade({ exits: [{ date: '2026-06-05', quantity: 100, amountPaise: 1, chargesPaise: 0 }] }), [SPLIT], 25)).toBeNull()
    const kept = tradeAfter(trade(), tradeDue(trade(), [SPLIT], 25)!, false)
    expect(kept).toMatchObject({ quantity: 100, stopPaise: 9500 })
    expect(tradeDue(kept, [SPLIT], 25)).toBeNull()
  })
})
