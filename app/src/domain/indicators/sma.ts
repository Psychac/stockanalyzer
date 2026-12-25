import { period, type Indicator } from '../indicator'
import type { Series } from '../types'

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
  studies: [
    { id: 'sma20', label: 'SMA 20', pane: 'price', plots: [{ type: 'line', field: 'sma', params: { period: 20 }, color: 'amber', title: 'SMA20' }] },
    { id: 'sma50', label: 'SMA 50', on: true, pane: 'price', plots: [{ type: 'line', field: 'sma', params: { period: 50 }, color: 'sky', title: 'SMA50' }] },
    { id: 'sma200', label: 'SMA 200', on: true, pane: 'price', plots: [{ type: 'line', field: 'sma', params: { period: 200 }, color: 'violet', title: 'SMA200' }] },
  ],
}
export default indicator
