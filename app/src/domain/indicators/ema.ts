import { period, type Indicator } from '../indicator.js'
import type { Series } from '../types.js'

const nulls = (n: number): Series => new Array(n).fill(null)

/** EMA seeded with the SMA of the first `period` values (warm-up = period-1 nulls). */
export function ema(values: Series, period: number): Series {
  const out = nulls(values.length)
  const k = 2 / (period + 1)
  let prev: number | null = null
  let seed = 0
  let seedN = 0
  for (let i = 0; i < values.length; i++) {
    const v = values[i]
    if (v === null) continue
    if (prev === null) {
      seed += v
      seedN++
      if (seedN === period) { prev = seed / period; out[i] = prev }
    } else {
      prev = v * k + prev * (1 - k)
      out[i] = prev
    }
  }
  return out
}

const indicator: Indicator = {
  id: 'ema', order: 30,
  fields: [{ id: 'ema', label: 'EMA', group: 'Trend', unit: 'price', params: [period(20)], compute: (c, p) => ema(c.closes, p.period) }],
  studies: [{
    id: 'ema', label: 'EMA', about: 'Exponential moving average: the latest closes count more, so it turns sooner than an SMA.', pane: 'price',
    params: [period(20)], warmup: p => p.period - 1, plots: [{ type: 'line', field: 'ema' }],
  }],
}
export default indicator
