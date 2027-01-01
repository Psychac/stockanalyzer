import { period, type Indicator } from '../indicator.js'
import type { Series } from '../types.js'

const nulls = (n: number): Series => new Array(n).fill(null)

/** Highest value of `values` over the previous `period` bars, excluding the current bar. */
export function highestPrior(values: number[], period: number): Series {
  const out = nulls(values.length)
  for (let i = period; i < values.length; i++) {
    let m = -Infinity
    for (let j = i - period; j < i; j++) m = Math.max(m, values[j])
    out[i] = m
  }
  return out
}

export function lowestPrior(values: number[], period: number): Series {
  const out = nulls(values.length)
  for (let i = period; i < values.length; i++) {
    let m = Infinity
    for (let j = i - period; j < i; j++) m = Math.min(m, values[j])
    out[i] = m
  }
  return out
}

const indicator: Indicator = {
  id: 'lookback', order: 90,
  fields: [
    { id: 'highest', label: 'Highest high (prior N bars)', group: 'Lookback', unit: 'price', params: [period(20)], compute: (c, p) => highestPrior(c.candles.map(x => x.h), p.period) },
    { id: 'lowest', label: 'Lowest low (prior N bars)', group: 'Lookback', unit: 'price', params: [period(20)], compute: (c, p) => lowestPrior(c.candles.map(x => x.l), p.period) },
    { id: 'prevClose', label: 'Prior close', group: 'Lookback', unit: 'price', params: [], compute: c => c.closes.map((_, i) => (i > 0 ? c.closes[i - 1] : null)) },
  ],
}
export default indicator
