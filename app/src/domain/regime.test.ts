import { describe, expect, it } from 'vitest'
import { configSchema } from '../config/schema'
import { marketRegime, moodAdvice, moodLevels, moodWords, waitingWords } from './regime'
import type { Candle } from './types'

const DAY = 86_400_000
const bars = (closes: number[]): Candle[] => closes.map((c, i) => ({ t: i * DAY, o: c, h: c, l: c, c, v: 0, closed: true }))
/** Averages of 2 and 4 sessions, falling against 1 session ago, 2 sessions to switch: small enough to work out by hand. */
const cfg = { ...configSchema.parse({}).regime, fastDays: 2, slowDays: 4, turnSessions: 1, holdSessions: 2 }
const mood = (closes: number[], c = cfg) => marketRegime(bars(closes), c)

describe('market mood', () => {
  it('matches three sessions worked out by hand', () => {
    // 10 11 12 13: fast (12+13)/2 = 12.5, was 11.5; slow 46/4 = 11.5; close 13 above it.
    expect(mood([10, 11, 12, 13])).toMatchObject({ mood: 'on', close: 13, fast: 12.5, slow: 11.5, falling: false })
    // 10 14 13 12.5: fast 12.75, was 13.5; slow 49.5/4 = 12.375; close 12.5 above it, but the fast one falls.
    expect(mood([10, 14, 13, 12.5])).toMatchObject({ mood: 'caution', fast: 12.75, slow: 12.375, falling: true })
    // 13 12 11 10: slow 11.5; close 10 below it.
    expect(mood([13, 12, 11, 10])).toMatchObject({ mood: 'off', fast: 10.5, slow: 11.5 })
  })
  it('is Caution above the slow average while the fast one is still below it', () => {
    // 20 10 11 16: fast 13.5, was 10.5, rising; slow 57/4 = 14.25; close 16.
    expect(mood([20, 10, 11, 16])).toMatchObject({ mood: 'caution', fast: 13.5, slow: 14.25, falling: false })
  })
  it('changes only after enough sessions in a row, and says since when', () => {
    const up = [10, 11, 12, 13]
    // Slow of 11 12 13 8 = 11, of 12 13 8 7 = 10: both closes are below.
    expect(mood([...up, 8])).toMatchObject({ mood: 'on', latest: 'off', waiting: 1, since: 3 * DAY, sinceStart: true })
    expect(mood([...up, 8, 7])).toMatchObject({ mood: 'off', latest: 'off', waiting: 0, since: 5 * DAY, sinceStart: false })
  })
  it('starts counting again when a session agrees with the mood', () => {
    // 8 is Risk-off. Then 30: fast 19 was 10.5, slow 63/4 = 15.75, so Risk-on again. Then 5 is Risk-off: slow 56/4 = 14.
    expect(mood([10, 11, 12, 13, 8, 30, 5])).toMatchObject({ mood: 'on', latest: 'off', waiting: 1 })
  })
  it('goes no further than all the waiting sessions agree on', () => {
    // 11 12 13 12.2: close above slow 12.05, fast 12.6 was 12.5, so Risk-on. 12.3: slow 12.375, below: Risk-off.
    // 14: slow 12.875, fast 13.15 was 12.25: Risk-on. 13.2: slow 12.925, fast 13.6: Risk-on. 13.1: slow 13.15: Risk-off.
    // 13.3: slow 13.4: Risk-off again, so it switches.
    const all = [10, 11, 12, 13, 12.2, 12.3, 14, 13.2, 13.1, 13.3]
    expect(mood(all.slice(0, 6))).toMatchObject({ latest: 'off', mood: 'on' })
    expect(mood(all)).toMatchObject({ latest: 'off', mood: 'off' })
    // Risk-off, then Caution: 11 12 13 8 (slow 11), then 12 13 8 11: slow 11, close 11 not below it, fast 9.5 below it.
    expect(mood([10, 11, 12, 13, 8, 11])).toMatchObject({ latest: 'caution', mood: 'caution' })
  })
  it('is not known with too little history, and leaves out a day that is not over', () => {
    expect(mood([10, 11, 12])).toBeNull()
    expect(marketRegime([], cfg)).toBeNull()
    const b = bars([10, 11, 12, 13, 1])
    b[4].closed = false
    expect(marketRegime(b, cfg)?.asOf).toBe(3 * DAY)
    expect(marketRegime(bars(Array.from({ length: 199 }, (_, i) => 100 + i)), configSchema.parse({}).regime)).toBeNull()
    expect(marketRegime(bars(Array.from({ length: 200 }, (_, i) => 100 + i)), configSchema.parse({}).regime)?.mood).toBe('on')
  })
  it('says it in words', () => {
    const r = mood([10, 11, 12, 13, 8])!
    expect(moodWords(r, 'Nifty 500', cfg)).toBe('Nifty 500 closed 27.3% below its 4-day average. Its 2-day average is below the 4-day one, and falling.')
    expect(waitingWords(r, cfg)).toBe('The latest close points to Risk-off. The mood changes if the next session agrees.')
    expect(waitingWords(mood([10, 11, 12, 13])!, cfg)).toBeNull()
    expect(moodAdvice('caution', cfg)).toBe('New trades only with 50% of your usual risk.')
    expect(moodLevels({ ...r, fast: 100.2, slow: 100.4 })).toMatchObject({ fast: '100.20', slow: '100.40' })
  })
})
