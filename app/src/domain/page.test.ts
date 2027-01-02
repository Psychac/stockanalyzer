import { describe, expect, it } from 'vitest'
import type { Trade } from '../../api/_lib/private/records'
import { candleShapes, spread } from './candleShapes'
import { averageWords, beside, besideWords, longChecks, longOrder, nextTarget, noPointsWords, placeIn, pointsWords, roomWords, setupOrder, tradeOrder, trimCount, type LongFacts } from './page'
import { sessionOpen } from './time'
import type { Candle } from './types'

const trade = (o: Partial<Trade> = {}): Trade => ({
  id: 't', account: 'real', instrumentId: 'NSE:TATAPOWER', name: 'Tata Power', strategy: null, configVersion: null, opened: '2026-12-24', quantity: 100, amountPaise: 3_920_000,
  chargesPaise: 0, stopPaise: 37_400, targetsPaise: [42_800, 44_600], riskPaise: 180_000, exits: [], note: '', addedAt: 1, ...o,
})
const sold = (quantity: number) => ({ date: '2026-12-30', quantity, amountPaise: quantity * 42_800, chargesPaise: 0 })
const bar = (day: string, c: number, o = c): Candle => ({ t: sessionOpen(day), o, h: Math.max(o, c) + 1, l: Math.min(o, c) - 1, c, v: 1, closed: true })

describe('a trade', () => {
  it('has room to both sides', () => {
    expect(roomWords(391.2, 374, 428)).toBe('It can fall 4.4% to your stop, or rise 9.4% to your target.')
    expect(roomWords(391.2, 374, null)).toBe('It can fall 4.4% to your stop.')
    expect(roomWords(374, 374, 428)).toBe('It is at or below your stop of ₹374.00.')
    expect(roomWords(430, 374, 428)).toBe('It has reached your target of ₹428.00, and can fall 13.0% to your stop.')
    expect(roomWords(null, 374, 428)).toBe('There is no price since you bought it.')
  })
  it('sells half at the first target and the rest at the last', () => {
    expect(nextTarget(trade())).toEqual({ price: 428, sell: 50 })
    expect(nextTarget(trade({ exits: [sold(50)] }))).toEqual({ price: 446, sell: 50 })
    expect(nextTarget(trade({ quantity: 1 }))).toEqual({ price: 428, sell: 1 })
    expect(nextTarget(trade({ targetsPaise: [] }))).toBeNull()
  })
  it('says what to do, the stop first', () => {
    expect(tradeOrder(trade(), 391.2, false)).toEqual({ head: 'Hold. Nothing to do.', why: 'Sell all 100 at ₹374.00 or lower. Sell half at ₹428.00.' })
    expect(tradeOrder(trade(), 374, false)).toMatchObject({ head: 'Sell all 100.', stop: true })
    expect(tradeOrder(trade(), 428, false).head).toBe('Sell half.')
    expect(tradeOrder(trade({ quantity: 101 }), 428, false).head).toBe('Sell 51 of your 101.')
    expect(tradeOrder(trade({ exits: [sold(50)] }), 450, false).head).toBe('Sell all 50.')
    expect(tradeOrder(trade(), 200, true).stop).toBeUndefined()
  })
})

describe('something you own', () => {
  const today = '2027-01-02', at = { since: '2026-01-27', span: 'all' as const, often: false, today }
  it('is ahead or behind, since when', () => {
    expect(pointsWords({ points: 9.8 }, 'Nifty 500', at)).toBe('Ahead of the Nifty 500 by 9.8 points since you bought it in January 2026.')
    expect(pointsWords({ points: -1 }, 'Nifty 500', { ...at, often: true })).toBe('Behind the Nifty 500 by 1.0 point since you first bought it in January 2026.')
    expect(pointsWords({ points: 0.02 }, 'Nifty 500', { ...at, span: '3y' })).toBe('Level with the Nifty 500 in the last three years.')
    expect(noPointsWords(null, 'Nifty 500', 30)).toMatch(/^Say when/)
  })
  it('is trimmed by enough, as what is sold leaves the whole too', () => {
    // 90 shares are 15.6 of 100. Selling 24 leaves 11.44 of 95.84, which is 11.9%; selling 23 leaves 12.1%.
    expect(trimCount(90, 15.6, 12)).toBe(24)
    expect(trimCount(90, 12, 12)).toBe(0)
    expect(trimCount(3, 100, 12)).toBe(3)
  })
  const f: LongFacts = { quantity: 90, missing: null, splitDue: false, swing: false, over: null, waitFor: null, weak: null, today }
  it('says what to do, the most pressing first', () => {
    expect(longOrder(f).head).toBe('Hold. Nothing to do.')
    expect(longOrder({ ...f, over: { pct: 15.6, most: 12 }, waitFor: '2027-01-28', weak: 'x' }).head).toBe('Trim 24 of your 90, from 28 January.')
    expect(longOrder({ ...f, splitDue: true, over: { pct: 15.6, most: 12 } }).head).toMatch(/^Confirm/)
    expect(longOrder({ ...f, weak: 'has closed below' }).head).toBe('Hold, but buy no more yet.')
  })
  it('is checked on trend, size and sector, and says what is not known', () => {
    const c = longChecks({ trend: null, last: 111, average: 100, days: 200, size: { pct: 15.6, most: 12 }, sector: null })
    expect(c.map(x => [x.what, x.ok])).toEqual([['Trend', true], ['Size', false], ['Sector', null]])
    expect(c[0].figure).toBe('11.0% above its 200-day average')
  })
})

describe('something you do not own', () => {
  const plan = { state: 'entry_eligible', validUntil: Date.parse('2027-01-06'), summary: 'S', kind: 'Pullback' } as Parameters<typeof setupOrder>[0]
  const planned = { title: '', first: null, buy: 'Buy 30 shares for up to ₹392.00.', stop: '₹374', targets: ['₹428'], cost: null }
  const now = Date.parse('2027-01-02'), tested = (yearPct: number) => ({ kind: 'Pullback', version: 1, tested: { version: 1, on: '', yearPct, indexPct: 12 } })
  it('is only to be bought when such plans did better than the index', () => {
    expect(setupOrder(plan, planned, tested(-1.9), now, null).head).toBe('Leave it, or try it on paper.')
    expect(setupOrder(plan, planned, tested(15), now, null).head).toBe('Buy 30 shares for up to ₹392.00.')
    expect(setupOrder(plan, planned, { kind: 'Pullback', version: 2 }, now, null).head).toBe('Try it on paper first.')
    expect(setupOrder(plan, planned, tested(15), now, 'it looks stuck').head).toBe('Wait.')
    expect(setupOrder({ ...plan, refusal: { why: 'No' } }, planned, tested(15), now, null).head).toBe('Do not take this one.')
    expect(setupOrder(plan, null, tested(15), now, null)).toEqual({ head: 'Nothing to do.', why: 'S' })
  })
  it('is compared on the days both have, from the day before', () => {
    const own = [bar('2026-12-28', 100), bar('2026-12-29', 110), bar('2026-12-31', 121)], index = [bar('2026-12-28', 200), bar('2026-12-29', 200), bar('2026-12-30', 190), bar('2026-12-31', 210)]
    const b = beside(own, index, '2026-12-29')!
    expect(b.days).toEqual(['2026-12-28', '2026-12-29', '2026-12-31'])
    expect(b.points).toBeCloseTo(16)
    expect(besideWords(b, 'Nifty 500', true, '2027-01-02')).toBe('Ahead of the Nifty 500 by 16.0 points in the last year.')
    expect(beside(own, index, '2027-01-01')).toBeNull()
  })
})

it('puts an index beside its own average', () => {
  expect([averageWords(105, 100, 200), averageWords(96.6, 100, 200), averageWords(100, 100, 200)]).toEqual(['5.0% above its 200-day average.', '3.4% below its 200-day average.', 'At its 200-day average.'])
})
it('knows its place in the list', () => {
  expect(placeIn(['a', 'b', 'c'], 'b')).toEqual({ at: 2, of: 3, before: 'a', after: 'c' })
  expect([placeIn(['a', 'b'], 'z'), placeIn(['a'], 'a')]).toEqual([null, null])
})
it('draws candles with the stop and target in view, and labels apart', () => {
  const s = candleShapes([bar('2026-12-28', 100, 90), bar('2026-12-29', 95, 100)], [80, 130], 0.2)!
  expect(s.candles.map(c => c.rose)).toEqual([true, false])
  expect(s.y(130)).toBeGreaterThan(0)
  expect(s.y(80)).toBeLessThan(1)
  expect(s.candles[1].x + s.candles[1].w).toBeLessThanOrEqual(0.8)
  expect(spread([10, 12, 100], 20, 110)).toEqual([10, 30, 90])
  expect(spread([95, 96], 20, 110)).toEqual([70, 90])
})
