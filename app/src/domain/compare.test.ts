import { describe, expect, it } from 'vitest'
import type { Entry } from '../../api/_lib/private/records'
import { compare, outcome, type CompareInput } from './compare'
import { positionsOf } from './holdings'
import { splitId } from './ownSplits'
import type { Candle, PriceEvent } from './types'

/** Six days far enough apart to compare: 31 Dec, then five in the new year. */
const DAYS = ['2025-12-31', '2026-01-30', '2026-02-27', '2026-03-31', '2026-04-30', '2026-05-29']
const bars = (prices: number[], days = DAYS): Candle[] => prices.map((c, i) => ({ t: Date.parse(`${days[i]}T09:15:00+05:30`), o: c, h: c, l: c, c, v: 1, closed: true }))
let n = 0
const entry = (sym: string, side: Entry['side'], quantity: number, rupees: number, date: string | null, over: Partial<Entry> = {}): Entry =>
  ({ id: `e${++n}`, account: 'Groww', instrumentId: `NSE:${sym}`, name: sym, side, date, quantity, amountPaise: rupees * 100, chargesPaise: 0, addedAt: Date.parse('2025-01-01'), source: 'manual', ...over })
/** A split that was answered: recorded under the id of its event. */
const split = (sym: string, date: string, over: Partial<Entry>) => entry(sym, 'split', 1, 0, date, { id: splitId({ account: 'Groww', instrumentId: `NSE:${sym}` }, date), source: 'split', ...over })
const INDEX = [100, 110, 100, 120, 125, 130]
type Sets = Record<string, { prices: number[]; days?: string[]; events?: PriceEvent[] }>
const run = (entries: Entry[], sets: Sets, over: Partial<CompareInput> = {}) => compare({
  positions: positionsOf(entries), index: bars(INDEX), demergers: [], jumpPct: 15, from: '2026-01-01', minDays: 30, gapDays: 15,
  setOf: id => { const s = sets[id.slice(4)]; return s && { candles: bars(s.prices, s.days), events: s.events } }, ...over,
})
const end = (r: ReturnType<typeof run>) => outcome(r!.index, r!.moneyPaise)

describe('the same money in the index', () => {
  it('matches a sum done by hand, with a sale, a split and money added later', () => {
    const r = run([
      // 100 shares, ₹100 each at the end of the year: ₹10,000. Split 2 for 1 in March, so 200 shares of ₹50 in today's prices.
      entry('AAA', 'buy', 100, 8000, '2025-06-02'), split('AAA', '2026-03-31', { quantity: 2, per: 1 }),
      // 50 of the 200 sold on 30 April for ₹3,500, less ₹20.
      entry('AAA', 'sell', 50, 3500, '2026-04-30', { chargesPaise: 2000 }),
      // ₹6,000 and ₹30 for BBB on 27 February, all of it new money.
      entry('BBB', 'buy', 60, 6000, '2026-02-27', { chargesPaise: 3000 }),
    ], { AAA: { prices: [50, 55, 52, 60, 70, 80], events: [{ date: '2026-03-31', factor: 0.5, what: 'Split, ₹2 to ₹1' }] }, BBB: { prices: [90, 95, 101, 90, 95, 105] } })!
    // You. AAA kept: 150 x (80 - 50) = 4,500. AAA sold: 3,480 - 50 x 50 = 980. BBB: 60 x 105 - 6,030 = 270. Together 5,750.
    // Index. 7,500 x 30% = 2,250. 2,500 x 25% = 625, as it was sold at 125. 6,030 x (130 / 100 - 1) = 1,809. Together 4,684.
    // Money. 10,000 on the first day and 6,030 added: 16,030.
    expect(r.moneyPaise).toBe(1_603_000)
    expect(end(r)).toMatchObject({ youPaise: 575_000, thanPaise: 468_400, aheadPaise: 106_600 })
    expect(end(r).youPct).toBeCloseTo(35.87, 2)
    expect(end(r).thanPct).toBeCloseTo(29.22, 2)
    expect(end(r).points).toBeCloseTo(6.65, 2)
    // On 27 February: 200 x (52 - 50) = 400, and BBB at 60 x 101 - 6,030 = 30. The index is back at 100.
    expect(r.days).toEqual(DAYS)
    expect(r.index.youPaise[2]).toBe(43_000)
    expect(r.index.thanPaise[2]).toBe(0)
    expect([r.index.youPaise[0], r.index.thanPaise[0]]).toEqual([0, 0])
    // The stocks apart add up to the whole.
    expect(r.parts).toEqual([{ account: 'Groww', instrumentId: 'NSE:AAA', youPaise: 548_000, thanPaise: 287_500 }, { account: 'Groww', instrumentId: 'NSE:BBB', youPaise: 27_000, thanPaise: 180_900 }])
    // Left alone: 200 shares from ₹50 to ₹80 is +60%. 6,030 added at ₹52 becomes 6,030 x 80 / 52 = 9,276.92. Together 6,000 + 3,246.92.
    expect(outcome(r.leftAlone!, r.moneyPaise)).toMatchObject({ youPaise: 575_000, thanPaise: 924_692 })
  })
  it('leaves out a split that waits for an answer, but not one from before the app asks', () => {
    const own = [entry('AAA', 'buy', 100, 5000, '2025-06-02')], sets = { AAA: { prices: [50, 55, 52, 60, 70, 80], events: [{ date: '2026-03-31', factor: 0.5, what: 'Split, ₹2 to ₹1' }] } }
    expect(run(own, sets, { asksFrom: '2026-03-31' })!.leftOut[0].why).toBe('split')
    const r = run(own, sets, { asksFrom: '2026-04-01' })!
    expect(r.leftOut).toEqual([])
    // As entered: 100 shares from ₹50 to ₹80.
    expect(end(r).youPaise).toBe(300_000)
  })
  it('counts from the first purchase when that is later, or when everything is asked for', () => {
    const own = [entry('AAA', 'buy', 10, 1000, '2026-02-27')], sets = { AAA: { prices: [90, 95, 101, 90, 95, 110] } }
    for (const from of ['2026-01-01', null]) {
      const r = run(own, sets, { from })!
      expect(r.days[0]).toBe('2026-01-30')
      expect(r.moneyPaise).toBe(100_000)
      // As the gain on the stock's own page: 1,100 for 1,000.
      expect(end(r)).toMatchObject({ youPct: 10, thanPct: 30 })
      expect(r.leftAlone).toBeNull()
    }
  })
  it('does not count money from a sale as new when it buys again', () => {
    const r = run([entry('AAA', 'buy', 10, 900, '2025-06-02'), entry('AAA', 'sell', 10, 1200, '2026-02-27'), entry('BBB', 'buy', 10, 1500, '2026-02-27')], { AAA: { prices: [100, 110, 120, 50, 50, 50] }, BBB: { prices: [150, 150, 150, 150, 150, 165] } })!
    // 1,000 on the first day, and 300 on top of the 1,200.
    expect(r.moneyPaise).toBe(130_000)
    expect(end(r)).toMatchObject({ youPaise: 35_000, thanPaise: 45_000 })
    // Left alone AAA halves: 1,000 becomes 500, and 300 at 120 becomes 125.
    expect(r.leftAlone!.thanPaise.at(-1)).toBe(-67_500)
  })
  it('comes out even when what you hold is the index itself', () => {
    // Bought, added to, sold in parts and bought again, at the close of each day.
    const at = (side: Entry['side'], quantity: number, i: number) => entry('FUND', side, quantity, quantity * INDEX[i], DAYS[i])
    const r = run([entry('FUND', 'buy', 30, 2000, '2025-06-02'), at('buy', 7, 1), at('sell', 20, 2), at('buy', 11, 3), at('sell', 28, 4), at('buy', 5, 5)], { FUND: { prices: INDEX } })!
    expect(r.index.youPaise).toEqual(r.index.thanPaise)
    expect(end(r).points).toBe(0)
  })
  it('says when it is too early', () => {
    const r = run([entry('AAA', 'buy', 10, 1000, '2026-05-29')], { AAA: { prices: [1, 1, 1, 1, 1, 100] } }, { minDays: 30 })!
    expect(r.days).toEqual(['2026-04-30', '2026-05-29'])
    expect(r.tooNew).toBe(true)
    expect(run([entry('AAA', 'buy', 10, 1000, '2025-06-02')], { AAA: { prices: [1, 1, 1, 1, 1, 1] } })!.tooNew).toBe(false)
  })
})

describe('shares that change', () => {
  const bonus: PriceEvent = { date: '2026-02-27', factor: 0.5, what: 'Bonus 1:1' }
  it('counts free shares with those they came from, also when they arrive later', () => {
    for (const date of ['2026-02-27', '2026-03-05']) {
      const r = run([entry('AAA', 'buy', 10, 1000, '2025-06-02'), entry('AAA', 'buy', 10, 0, date)], { AAA: { prices: [50, 50, 50, 50, 50, 60], events: [bonus] } })!
      expect(r.leftOut).toEqual([])
      expect(r.moneyPaise).toBe(100_000)
      expect(r.index.youPaise).toEqual([0, 0, 0, 0, 0, 20_000])
    }
  })
  it('counts free shares on top of a split of the same day', () => {
    // 10 shares become 50, and 50 free ones make 100. ₹1,000 a share before, so ₹100.
    const r = run([entry('AAA', 'buy', 10, 10_000, '2025-06-02'), split('AAA', '2026-02-27', { quantity: 5, per: 1 }), entry('AAA', 'buy', 50, 0, '2026-02-27', { id: 'bonus:AAA', source: 'bonus' })],
      { AAA: { prices: [100, 100, 100, 100, 100, 120], events: [{ date: '2026-02-27', factor: 0.1, what: 'Split, ₹10 to ₹2 and Bonus 1:1' }] } })!
    expect(r.leftOut).toEqual([])
    expect(r.moneyPaise).toBe(1_000_000)
    expect(r.index.youPaise.at(-1)).toBe(200_000)
  })
  it('knows shares that were sold before a split', () => {
    // 10 shares of ₹100 sold for ₹110 each. Today's prices before the split are half.
    const r = run([entry('AAA', 'buy', 10, 900, '2025-06-02'), entry('AAA', 'sell', 10, 1100, '2026-01-30')], { AAA: { prices: [50, 55, 50, 50, 50, 50], events: [bonus] } })!
    expect(r.moneyPaise).toBe(100_000)
    expect(end(r)).toMatchObject({ youPaise: 10_000, thanPaise: 10_000 })
    expect(r.leftAlone!.thanPaise.at(-1)).toBe(0)
  })
  it('follows a company into the two it became', () => {
    // ₹100 before. 60% stays with OLD and 40% goes to NEW, which is first traded a month later.
    const demergers = [{ from: 'NSE:OLD', to: 'NSE:NEW', toName: 'NEW', date: '2026-02-27', get: 1, per: 1, costPct: 30 }]
    const old = { prices: [60, 66, 60, 60, 60, 60], events: [{ date: '2026-02-27', factor: 0.6, what: 'Demerger' }] }
    const own = [entry('OLD', 'buy', 10, 800, '2025-06-02'), split('OLD', '2026-02-27', { per: 1, costPct: 70 }), entry('NEW', 'buy', 10, 240, '2025-06-02')]
    const r = run(own, { OLD: old, NEW: { prices: [45, 45, 50], days: DAYS.slice(3) } }, { demergers })!
    expect(r.leftOut).toEqual([])
    expect(r.moneyPaise).toBe(100_000)
    // ₹110 in January, ₹104 on the day it parted, as NEW has no price yet and keeps its last; then 60 + 45, and 60 + 50.
    expect(r.index.youPaise).toEqual([0, 10_000, 4_000, 5_000, 5_000, 10_000])
    // Without the change of the price nothing says what each part was worth.
    expect(run(own, { OLD: { prices: old.prices }, NEW: { prices: [45, 45, 50], days: DAYS.slice(3) } }, { demergers })!.leftOut.map(x => x.why).sort()).toEqual(['price', 'split'])
  })
})

describe('what is left out', () => {
  const good = entry('AAA', 'buy', 10, 1000, '2025-06-02'), flat = { prices: [100, 100, 100, 100, 100, 100] }
  const why = (own: Entry[], sets: Sets = {}) => { const r = run([good, ...own], { AAA: flat, BBB: flat, ...sets })!; expect(r.moneyPaise).toBe(100_000); return r.leftOut.map(x => [x.name, x.why]) }
  it('names it, and why', () => {
    expect(why([])).toEqual([])
    expect(why([entry('BBB', 'held', 5, 500, null)])).toEqual([['BBB', 'date']])
    expect(why([entry('BBB', 'sell', 5, 500, '2026-03-31')])).toEqual([['BBB', 'purchase']])
    expect(why([entry('BBB', 'held', 5, 0, '2026-02-27')])).toEqual([['BBB', 'cost']])
    expect(why([entry('CCC', 'buy', 5, 500, '2025-06-02')])).toEqual([['CCC', 'price']])
    expect(why([entry('BBB', 'buy', 5, 500, '2025-06-02')], { BBB: { ...flat, events: [{ date: '2026-02-27', factor: 0.5, what: 'Bonus 1:1' }] } })).toEqual([['BBB', 'split']])
  })
  it('does not mind what was over before the time starts', () => {
    expect(why([entry('BBB', 'sell', 5, 500, '2025-07-01')])).toEqual([])
  })
  it('still says so when nothing is left', () => {
    const r = run([entry('BBB', 'held', 5, 500, null)], { BBB: flat })!
    expect(r.days).toEqual([])
    expect(r.leftOut).toHaveLength(1)
    expect(run([], {})).toBeNull()
  })
  it('counts shares at cost until they are listed, but not for long', () => {
    const ipo = (days: string[]) => run([entry('BBB', 'buy', 10, 1000, '2026-02-20')], { BBB: { prices: [130, 150], days } })!
    expect(ipo(['2026-02-27', '2026-05-29']).index.youPaise.at(-1)).toBe(50_000)
    expect(ipo(['2026-03-31', '2026-05-29']).leftOut[0].why).toBe('price')
  })
})
