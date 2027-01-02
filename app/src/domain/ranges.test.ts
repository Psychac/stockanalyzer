import { describe, expect, it } from 'vitest'
import { rangesFor } from './timeframes'
import type { Candle } from './types'

const DAY = 86_400_000
const every = (n: number, step: number): Candle[] => Array.from({ length: n }, (_, i) => ({ t: i * step, o: 1, h: 1, l: 1, c: 1, v: 1, closed: true }))
const labels = (c: Candle[]) => rangesFor(c).map(r => r.label)

describe('ranges to show', () => {
  it('are those shorter than the history, and all of it', () => {
    expect(labels(every(380, DAY))).toEqual(['1M', '3M', '6M', '1Y', 'Max'])
    expect(labels(every(2000, DAY))).toEqual(['1M', '3M', '6M', '1Y', '3Y', '5Y', 'Max'])
  })
  it('leave out a stretch of only a few bars', () => {
    expect(labels(every(55, 7 * DAY))).toEqual(['3M', '6M', '1Y', 'Max'])
    expect(labels(every(30 * 24, DAY / 24))).toEqual(['1D', '1W', 'Max'])
    expect(labels(every(5, DAY))).toEqual(['Max'])
    expect(rangesFor([])).toEqual([])
  })
  it('offer longer ones that still have to be loaded, as far back as there may be any', () => {
    const c = every(380, DAY).map(x => ({ ...x, t: x.t + 1500 * DAY }))
    expect(rangesFor(c, 0).slice(3)).toEqual([{ label: '1Y', from: 15 }, { label: '3Y', from: null }, { label: '5Y', from: null }, { label: 'Max', from: null }])
  })
  it('start at the first bar inside the stretch', () => {
    const c = every(380, DAY)
    const { from } = rangesFor(c)[0]
    expect(c.length - from!).toBe(31)
    expect(rangesFor(c).at(-1)).toEqual({ label: 'Max', from: 0 })
  })
})
