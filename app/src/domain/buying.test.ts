import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG } from '../config/schema'
import { buyingDay, highestPrice, orderNote, skipWords, stepDown, stepUp, worstOpening } from './buying'
import { applyRules, type RuleInput } from './rules'
import { ema } from './indicators/ema'
import { trendPullback, type TradePlan } from './trade'
import { entryOpen } from './words'
import type { Candle } from './types'

const at = (d: string) => Date.parse(`${d}:00+05:30`)
const plan = (over: Partial<TradePlan> = {}): TradePlan => ({
  strategyId: 's', strategyVersion: 1, state: 'entry_eligible', entry: 100, entryZone: [99, 104], stop: 95, brokenBelow: 99, targets: [{ rr: 2, price: 110 }, { rr: 3, price: 115 }],
  riskPerShare: 5, rewardRisk: 2, score: 80, checks: [], summary: '', level: 99, provisional: false, asOf: at('2026-12-29T09:15'), timeframe: '1D', holding: '', validBars: 2, validUntil: at('2026-12-31T09:15'), ...over,
})
const rules = (capital: number, over = {}): RuleInput =>
  ({ sizing: { ...DEFAULT_CONFIG.sizing, capital, maxPositionPct: 100, ...over }, charges: DEFAULT_CONFIG.charges, regimeRules: DEFAULT_CONFIG.regime, regime: null, limits: DEFAULT_CONFIG.limits, book: null, swing: null })
const where = { exchange: 'NSE', day: '2026-12-29' } as const

describe('the most to pay', () => {
  it('is a price the exchange accepts', () => {
    // Steps: 1 paisa below ₹250, 5 below ₹1,000, 10 below ₹5,000.
    expect([stepDown(123.456), stepDown(412.34), stepDown(2923.67)]).toEqual([123.45, 412.3, 2923.6])
    expect([stepUp(123.456), stepUp(412.34), stepUp(2818.47), stepUp(2818.4)]).toEqual([123.46, 412.35, 2818.5, 2818.4])
  })
  it('stops where the reward gets too small, and never leaves the zone', () => {
    // Without charges: (115 - p) / (p - 95) is 2 at p = 101.666…
    const earns = (p: number) => (115 - p) / (p - 95) >= 2
    expect(highestPrice(plan(), earns)).toBe(101.66)
    expect(highestPrice(plan({ entryZone: [99, 101] }), earns)).toBe(101)
    expect(highestPrice(plan({ entryZone: [98, 99] }), earns)).toBe(100)
  })
  it('keeps the loss within the limit at that price, with real charges', () => {
    const r = applyRules(plan(), where, rules(500_000))
    // Charges push it below 101.66. Shares are sized at it, not at the entry, where 1,000 would fit.
    expect(r.high).toBeGreaterThan(100.5)
    expect(r.high).toBeLessThan(101.66)
    expect(r.shares!.shares).toBe(Math.floor(5000 / (r.high! - 95)))
    expect(r.shares!.plannedRisk).toBeLessThanOrEqual(5000)
    expect(r.costs!.targets[1].rr).toBeGreaterThanOrEqual(2)
    const more = applyRules(plan({ entry: r.high! + 0.02, entryZone: [99, 104] }), where, rules(500_000))
    expect(more.refusal?.rule).toBe('reward')
  })
  it('is there only for an open entry that earns enough', () => {
    expect(applyRules(plan({ state: 'setup_forming' }), where, rules(500_000)).high).toBeNull()
    expect(applyRules(plan(), where, rules(10_000))).toMatchObject({ high: null, refusal: { rule: 'reward' } })
  })
})

describe('the pullback zone', () => {
  it('reaches 2.5% above the 20-day average, as far as the check allows', () => {
    // A steady rise, one small dip, and a day that turns up again: about 2% above the average.
    const closes = [...Array.from({ length: 220 }, (_, i) => 100 + i * 0.5), 209, 210]
    const candles = closes.map((c, i): Candle => ({ t: at('2026-01-01T09:15') + i * 86_400_000, o: c - 0.4, h: c + 1, l: c - 1, c, v: 1000, closed: true }))
    const p = trendPullback.evaluate({ instrument: { id: 'NSE:T', exchange: 'NSE', symbol: 'T', name: 'T', sector: 'X', kind: 'equity' }, timeframe: '1D', candles, source: 'demo', asOf: 0 })
    const average = ema(closes, 20).at(-1)!
    expect(p.state).toBe('entry_eligible')
    expect(210 / average).toBeGreaterThan(1.01)
    expect(210 / average).toBeLessThan(1.025)
    expect(p.entryZone[0]).toBeCloseTo(average, 9)
    expect(p.entryZone[1]).toBeCloseTo(average * 1.025, 9)
    // There is room above the close now, and never beyond the zone.
    const { high } = applyRules(p, where, rules(500_000))
    expect(high).toBeGreaterThan(210)
    expect(high).toBeLessThanOrEqual(p.entryZone[1])
  })
})

describe('a jump past the stop', () => {
  const bar = (o: number, c: number): Candle => ({ t: 0, o, h: o, l: c, c, v: 1, closed: true })
  it('takes the worst opening of the last sessions', () => {
    const c = [bar(100, 100), bar(80, 100), bar(94, 100), bar(101, 101)]
    expect(worstOpening(c, 250)).toBeCloseTo(-20, 6)
    expect(worstOpening(c, 2)).toBeCloseTo(-6, 6)
    expect(worstOpening(c, 1)).toBeNull()
  })
  it('counts the loss from the price paid, with charges', () => {
    // At most ₹101 is paid: 5,000 / 6 = 833 shares. 10% below ₹95 is ₹85.50: 833 × 15.50 = ₹12,911.50, and charges.
    const r = applyRules(plan({ entryZone: [99, 101] }), { ...where, worst: -10 }, rules(500_000))
    expect(r).toMatchObject({ high: 101, shares: { shares: 833 }, gap: { pct: -10 } })
    const charges = r.gap!.lossPaise - 1_291_150
    expect(charges).toBeGreaterThan(20_000)
    expect(charges).toBeLessThan(30_000)
    expect(applyRules(plan(), where, rules(500_000)).gap).toBeNull()
  })
})

describe('the order note', () => {
  it('is for the first session after the signal that is not over', () => {
    const signal = at('2026-12-24T09:15')
    // 25 Dec is a holiday, 26 and 27 are a weekend.
    expect(buyingDay(signal, at('2026-12-24T18:00'))).toBe('2026-12-28')
    expect(buyingDay(signal, at('2026-12-28T11:00'))).toBe('2026-12-28')
    expect(buyingDay(signal, at('2026-12-28T16:00'))).toBe('2026-12-29')
  })
  it('never falls after the entry has expired', () => {
    expect(entryOpen(plan(), at('2026-12-31T15:00'))).toBe(true)
    expect(entryOpen(plan(), at('2026-12-31T15:45'))).toBe(false)
  })
  it('says what to buy, when to skip and where to get out', () => {
    expect(skipWords(plan(), 101.2)).toBe('Skip it if it opens above ₹101.20 or below ₹99.00.')
    expect(orderNote(plan({ stop: 95.004 }), { id: 'NSE:TCS', shares: 1200, high: 101.2, day: 'Wed 30 Dec' })).toBe([
      'BUY 1,200 TCS on NSE, delivery, limit ₹101.20', 'For Wed 30 Dec. Place it after the market has opened at 09:15.', 'Skip it if it opens above ₹101.20 or below ₹99.00.',
      'Once bought, set a stop: SELL 1,200 if it falls to ₹95.01', 'Targets: ₹110.00, then ₹115.00',
    ].join('\n'))
  })
})
