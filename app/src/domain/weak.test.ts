import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG } from '../config/schema'
import type { Candle } from './types'
import { longTrend, trendWords, type WeakRules } from './weak'

/** Small numbers that can be worked out by hand: a 3-day average, 2 sessions, 30% under the high of 5 sessions. */
const cfg: WeakRules = { weakAverage: 3, weakSessions: 2, weakFallPct: 30, weakHighSessions: 5, splitPct: 25 }
const start = Date.parse('2026-01-01T03:45:00Z')
const bars = (closes: number[], over: Partial<Candle> = {}): Candle[] => closes.map((c, i) => ({ t: start + i * 86_400_000, o: c, h: c, l: c, c, v: 1, closed: true, ...(i === closes.length - 1 ? over : {}) }))

describe('the long-term trend', () => {
  it('is weak when below the average for long and far under the high', () => {
    // Averages from the third day: 90, 80, 70. The closes 80, 70 and 60 are below them, and 60 is 40% under 100.
    expect(longTrend(bars([100, 90, 80, 70, 60]), cfg, true)).toEqual({ state: 'weak', sessions: 3, orMore: true, fallPct: 40, high: 100, asOf: '2026-01-05' })
  })
  it('needs more than the fall: exactly 30% is not enough', () => {
    expect(longTrend(bars([100, 90, 80, 75, 70]), cfg, true)).toMatchObject({ state: 'below', sessions: 3 })
    expect(longTrend(bars([100, 90, 80, 75, 69.9]), cfg, true).state).toBe('weak')
  })
  it('needs the sessions in a row: one close above starts the count again', () => {
    // 100, 80, 64, 72, 60: averages 81.3, 72, 65.3. 72 is not below 72.
    expect(longTrend(bars([100, 80, 64, 72, 60]), cfg, true)).toMatchObject({ state: 'below', sessions: 1, orMore: false, fallPct: 40 })
  })
  it('is fine above the average, however far under the high', () => {
    expect(longTrend(bars([100, 80, 62, 50, 60]), { ...cfg, weakAverage: 2 }, true)).toMatchObject({ state: 'fine', sessions: 0, orMore: false })
  })
  it('looks for the high only as far back as it should', () => {
    expect(longTrend(bars([200, 160, 125, 100, 95, 90, 85, 80]), cfg, true)).toMatchObject({ state: 'below', high: 100, fallPct: 20 })
  })
  it('leaves out the day that is not finished', () => {
    expect(longTrend(bars([100, 90, 80, 70, 60, 75], { closed: false }), cfg, true)).toMatchObject({ state: 'weak', asOf: '2026-01-05' })
  })
  it('does not judge with too few prices', () => {
    expect(longTrend(bars([100, 90, 80]), cfg, true)).toEqual({ state: 'short', needs: 4 })
    expect(longTrend([], cfg, true).state).toBe('short')
  })
  it('judges a crash in one day when the prices follow splits', () => {
    // Averages from the third day: 83.3, 66.3, 49. The closes 50, 49 and 48 are below them, and 48 is 52% under 100.
    expect(longTrend(bars([100, 100, 50, 49, 48]), cfg, true)).toMatchObject({ state: 'weak', sessions: 3, fallPct: 52 })
  })
  it('does not take a split for a fall when they may not, once it is in the days that count', () => {
    expect(longTrend(bars([100, 100, 50, 49, 48]), cfg, false)).toEqual({ state: 'jump', day: '2026-01-03', pct: -50 })
    expect(longTrend(bars([100, 50, 49, 48, 47, 46, 45]), cfg, false).state).toBe('below')
  })
  it('works with the built-in values', () => {
    const own = { ...DEFAULT_CONFIG.portfolio, splitPct: DEFAULT_CONFIG.bets.splitPct }
    // 200 days at 100, then 60 days falling to 60 or to 80.
    const fall = (to: number) => bars([...Array<number>(200).fill(100), ...Array.from({ length: 60 }, (_, i) => 100 - ((100 - to) * (i + 1)) / 60)])
    expect(longTrend(fall(60), own, true)).toMatchObject({ state: 'weak', sessions: 60, orMore: false })
    expect(longTrend(fall(80), own, true).state).toBe('below')
    expect(longTrend(fall(60).slice(0, 258), own, true)).toEqual({ state: 'short', needs: 259 })
  })
  it('is said in words', () => {
    const t = longTrend(bars([100, 90, 80, 70, 60]), cfg, true)
    expect(t.state === 'weak' && trendWords(t, cfg)).toBe('has closed below its 3-day average for at least 3 sessions in a row, and is 40.0% under its highest price of the last 5 sessions, ₹100.00')
  })
})
