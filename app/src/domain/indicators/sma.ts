import { period, type Indicator } from '../indicator.js'
import type { Series } from '../types.js'

const nulls = (n: number): Series => new Array(n).fill(null)

export function sma(values: Series, period: number): Series {
  const out = nulls(values.length)
  let sum = 0
  let count = 0
  for (let i = 0; i < values.length; i++) {
    const v = values[i]
    if (v === null) { sum = 0; count = 0; continue }
    sum += v
    count++
    if (count > period) { sum -= values[i - period] as number; count = period }
    if (count === period) out[i] = sum / period
  }
  return out
}

const indicator: Indicator = {
  id: 'sma', order: 20,
  fields: [{ id: 'sma', label: 'SMA', group: 'Trend', unit: 'price', params: [period(50)], compute: (c, p) => sma(c.closes, p.period) }],
  studies: [{
    id: 'sma', label: 'SMA', about: 'Simple moving average: the average close of the last bars, each counted the same.', pane: 'price',
    params: [period(20)], warmup: p => p.period - 1, plots: [{ type: 'line', field: 'sma' }],
    on: [{ params: { period: 50 }, color: 'sky' }, { params: { period: 200 }, color: 'violet' }],
  }],
}
export default indicator
