import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG } from '../config/schema'
import { bookOf, indexResult, resultOf, riskOf, splitTrades, statsOf, statsWords, tradeAlert, tradeProblem, winRange, type Trade, type TradeExit } from './journal'
import type { Candle } from './types'

/** 100 shares at ₹100 with ₹50 of charges and a stop at ₹95. 1 R is ₹600. */
const trade = (over: Partial<Trade> = {}): Trade => ({
  id: 't', account: 'real', instrumentId: 'NSE:TCS', name: 'TCS', strategy: null, configVersion: null, opened: '2026-12-01', quantity: 100, amountPaise: 1_000_000, chargesPaise: 5000,
  stopPaise: 9500, targetsPaise: [11_000, 11_500], riskPaise: 60_000, exits: [], note: '', addedAt: 1, ...over,
})
const exit = (date: string, quantity: number, rupees: number, chargesPaise = 5000): TradeExit => ({ date, quantity, amountPaise: quantity * rupees * 100, chargesPaise })
/** Finished with this many R. */
const ended = (r: number, over: Partial<Trade> = {}) => trade({ exits: [{ date: '2026-12-10', quantity: 100, amountPaise: 1_005_000 + r * 60_000, chargesPaise: 0 }], ...over })
const bar = (day: string, c: number): Candle => ({ t: Date.parse(`${day}T09:15:00+05:30`), o: c, h: c, l: c, c, v: 0, closed: true })

describe('one trade', () => {
  it('risks the way to the stop and the charges of both orders', () => {
    // Sold at the stop for ₹9,500: 20 + STT 9.50 + exchange 0.29 + SEBI 0.01 + DP 20 + GST on 40.30 = 7.25: ₹57.05.
    // 10,000 + 50 - 9,500 + 57.05 = ₹607.05.
    expect(riskOf(trade(), 'NSE', '2026-12-01', DEFAULT_CONFIG.charges)).toBe(60_705)
  })
  it('is open until the last share is sold, then has a result in R', () => {
    expect(resultOf(trade())).toEqual({ left: 100, closed: null, netPaise: 0, r: null })
    // Half at ₹110: 5,500 - 50 - half of 10,050 = ₹425.
    const half = trade({ exits: [exit('2026-12-05', 50, 110)] })
    expect(resultOf(half)).toEqual({ left: 50, closed: null, netPaise: 42_500, r: null })
    // The rest at ₹115: 5,500 + 5,750 - 100 - 10,050 = ₹1,100, over ₹600.
    const all = resultOf({ ...half, exits: [...half.exits, exit('2026-12-09', 50, 115)] })
    expect(all).toMatchObject({ left: 0, closed: '2026-12-09', netPaise: 110_000 })
    expect(all.r).toBeCloseTo(1.8333, 4)
  })
  it('is -1 R when stopped out at the stop', () => {
    const charges = DEFAULT_CONFIG.charges
    const t = trade({ riskPaise: riskOf(trade(), 'NSE', '2026-12-01', charges), exits: [exit('2026-12-03', 100, 95, 5705)] })
    expect(resultOf(t).r).toBe(-1)
  })
  it('refuses what cannot be', () => {
    const why = (over: Partial<Trade>) => tradeProblem(trade(over), '2026-12-29')
    expect(why({})).toBeNull()
    expect(why({ opened: '2026-12-30' })).toMatch(/future/)
    expect(why({ stopPaise: 10_000 })).toMatch(/below the price/)
    expect(why({ exits: [exit('2026-11-30', 10, 100)] })).toMatch(/before you bought/)
    expect(why({ exits: [exit('2026-12-30', 10, 100)] })).toMatch(/future/)
    expect(why({ exits: [exit('2026-12-02', 60, 100), exit('2026-12-03', 60, 100)] })).toBe('That is 20 more than this trade has left.')
  })
  it('calls for attention at its stop, and at the next target', () => {
    expect([95.01, 95, 109.99, 110].map(p => tradeAlert(trade(), p, '2026-12-01'))).toEqual([null, 'stop', null, 'target'])
    const half = trade({ exits: [exit('2026-12-05', 50, 110)] })
    expect([112, 115].map(p => tradeAlert(half, p, '2026-12-06'))).toEqual([null, 'target'])
    expect(tradeAlert(trade({ targetsPaise: [] }), 500, '2026-12-06')).toBeNull()
    expect(tradeAlert(trade(), 90, '2026-11-30')).toBeNull()
  })
  it('is compared with the index over the same days, each sale by its own', () => {
    const index = [bar('2026-12-01', 1000), bar('2026-12-04', 1020), bar('2026-12-09', 1050)]
    // Half to 5 Dec, a day without a bar: 2% of ₹5,000. Half to 9 Dec: 5% of ₹5,000. ₹100 + ₹250.
    const t = trade({ exits: [exit('2026-12-05', 50, 110), exit('2026-12-09', 50, 115)] })
    expect(indexResult(t, index)).toBe(35_000)
    expect(indexResult(t, index.slice(1))).toBeNull()
    expect(indexResult(t, index.slice(0, 2))).toBeNull()
    expect(indexResult(t, [])).toBeNull()
  })
})

describe('what the trades leave room for', () => {
  it('counts open real trades, their way to the stop, and what was sold this month', () => {
    const book = bookOf([
      // 100 shares, ₹5 each to the stop: ₹500.
      trade(),
      // Half sold on 5 Dec at ₹90: 4,500 - 50 - half of 10,050 = -₹575. The other half risks ₹250.
      trade({ exits: [exit('2026-12-05', 50, 90)] }),
      // Finished in November and in December: only December counts, 5,500 - 50 - 5,025 = ₹425. November lost 1,075.
      // All sales: -1,075 + 425 - 575 = ₹1,225 below the start.
      trade({ opened: '2026-11-02', exits: [exit('2026-11-20', 50, 80), exit('2026-12-02', 50, 110)] }),
      trade({ account: 'paper', exits: [exit('2026-12-05', 50, 50)] }),
    ], '2026-12-29')
    expect(book).toEqual({ open: 2, openRiskPaise: 75_000, monthPaise: -15_000, fallPaise: 122_500 })
  })
  it('measures a fall from the best result, and from a review once there is one', () => {
    const on = (day: string, r: number) => ended(r, { exits: [{ date: day, quantity: 100, amountPaise: 1_005_000 + r * 60_000, chargesPaise: 0 }] })
    // ₹600 each: +2, then -3, then +1. The best is 1,200, the end is 0.
    const trades = [on('2026-12-05', -3), on('2026-12-02', 2), on('2026-12-08', 1)]
    const fall = (list: Trade[], r: { date: string; resultPaise: number }[] = []) => bookOf(list, '2026-12-29', r.map((x, i) => ({ ...x, id: String(i), text: 'x', addedAt: i }))).fallPaise
    expect(fall(trades)).toBe(120_000)
    // Reviewed on 8 Dec at 0: the high of 1,200 no longer counts, a new loss does, on the same day too.
    const review = [{ date: '2026-12-08', resultPaise: 0 }]
    expect(fall(trades, review)).toBe(0)
    expect(fall([...trades, on('2026-12-08', -1)], review)).toBe(60_000)
    expect(fall([...trades, on('2026-12-10', 1), on('2026-12-11', -2)], review)).toBe(120_000)
    expect(fall([])).toBe(0)
  })
  it('starts a new month at nothing', () => {
    expect(bookOf([ended(-1)], '2027-01-01')).toEqual({ open: 0, openRiskPaise: 0, monthPaise: 0, fallPaise: 60_000 })
  })
})

describe('all trades together', () => {
  it('gives the average with the range it can be in', () => {
    // 2, -1, 2, -1: average 0.5, spread √(4 × 1.5² / 3) = 1.7321, times 3.182 / √4 = 2.7557.
    const s = statsOf([ended(2), ended(-1), ended(2), ended(-1), trade()], [])!
    expect(s).toMatchObject({ closed: 4, wins: 2, winPct: 50, netPaise: 120_000, index: null })
    expect(s.averageR).toBeCloseTo(0.5, 6)
    expect(s.rRange![0]).toBeCloseTo(-2.2557, 3)
    expect(s.rRange![1]).toBeCloseTo(3.2557, 3)
    expect(statsWords(s)).toBe('On average you made 0.5 times what each trade risked. The true average is probably between −2.3 and 3.3. Too few trades, or too uneven, to tell skill from luck.')
  })
  it('gives the range of wins that is in the books', () => {
    // Wilson, 5 of 10: 23.7% to 76.3%. None of 10: 0 to 27.8%.
    expect(winRange(5, 10).map(x => Number(x.toFixed(1)))).toEqual([23.7, 76.3])
    expect(winRange(0, 10).map(x => Number(x.toFixed(1)))).toEqual([0, 27.8])
  })
  it('says little about one trade, and nothing about none', () => {
    expect(statsOf([trade()], [])).toBeNull()
    const s = statsOf([ended(-1)], [])!
    expect(s.rRange).toBeNull()
    expect(statsWords(s)).toBe('On average you lost 1.0 times what each trade risked. One trade says nothing about the next.')
  })
  it('compares only trades the index covers, with their own results', () => {
    const index = [bar('2026-12-01', 1000), bar('2026-12-10', 1010)]
    const s = statsOf([ended(1), ended(1, { opened: '2025-01-01' })], index)!
    expect(s.index).toEqual({ netPaise: 60_000, indexPaise: 10_000, trades: 1 })
  })
  it('lists the newest first', () => {
    const { open, done } = splitTrades([trade({ id: 'a' }), trade({ id: 'b', opened: '2026-12-08' }), ended(1, { id: 'c' })])
    expect([open.map(t => t.id), done.map(t => t.id)]).toEqual([['b', 'a'], ['c']])
  })
})
