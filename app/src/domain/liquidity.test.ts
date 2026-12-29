import { describe, expect, it } from 'vitest'
import { avgTradedValue } from './indicators/volume'
import { deliveryWords } from './words'
import type { Candle } from './types'

const bar = (i: number, over: Partial<Candle> = {}): Candle => ({ t: Date.UTC(2026, 9, 1 + i), o: 10, h: 10, l: 10, c: 10, v: 100, closed: true, ...over })

describe('average traded value', () => {
  it('is the plain average when the stock trades every session', () => {
    expect(avgTradedValue([bar(0), bar(1, { v: 200 }), bar(2, { v: 300 })], 2)).toEqual([null, 1500, 2500])
  })
  it('counts sessions without a trade as nothing traded', () => {
    // 1,000 traded, three sessions without a trade, then 1,000 again: over 5 sessions that is 400 a day, not 1,000.
    expect(avgTradedValue([bar(0), bar(4, { gap: 3 })], 5)).toEqual([null, 400])
    expect(avgTradedValue([bar(0), bar(4, { gap: 3 })], 2)).toEqual([null, 500]) // the first trade is outside the last two sessions
  })
})

describe('delivery in words', () => {
  const day = (i: number, d?: number) => bar(i, d === undefined ? {} : { d })
  it('compares the latest day with the days before it', () => {
    expect(deliveryWords([day(0, 40), day(1, 50), day(2, 60)], 2)).toMatchObject({ pct: 60, usual: 45, t: day(2).t })
  })
  it('uses the last day that has a figure, and says nothing without one', () => {
    expect(deliveryWords([day(0, 40), day(1, 50), day(2)], 5)).toMatchObject({ pct: 50, usual: null, t: day(1).t })
    expect(deliveryWords([day(0), day(1)], 5)).toBeNull()
  })
})
