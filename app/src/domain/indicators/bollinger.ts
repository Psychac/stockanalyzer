import { period, type Indicator, type ParamDef } from '../indicator.js'
import type { Series } from '../types.js'
import { sma } from './sma.js'

/** The average of the last `period` closes, moved by `deviations` times their standard deviation (of all of them, not a sample). */
export function band(closes: number[], period: number, deviations: number): Series {
  return sma(closes, period).map((mean, i) => {
    if (mean === null) return null
    let sq = 0
    for (let j = i - period + 1; j <= i; j++) sq += (closes[j] - mean) ** 2
    return mean + deviations * Math.sqrt(sq / period)
  })
}

const params: ParamDef[] = [period(20), { name: 'deviations', label: 'Deviations', default: 2, min: 0.5, max: 5, step: 0.1 }]

const indicator: Indicator = {
  id: 'bollinger', order: 42,
  fields: [
    { id: 'bollUpper', label: 'Bollinger upper band', group: 'Volatility', unit: 'price', params, compute: (c, p) => band(c.closes, p.period, p.deviations) },
    { id: 'bollLower', label: 'Bollinger lower band', group: 'Volatility', unit: 'price', params, compute: (c, p) => band(c.closes, p.period, -p.deviations) },
  ],
  studies: [{
    id: 'bollinger', label: 'Bollinger', about: 'An average with a band on each side that widens when the price swings more.', pane: 'price',
    params, warmup: p => p.period - 1,
    plots: [{ type: 'line', field: 'bollUpper', width: 1 }, { type: 'line', field: 'sma', width: 1 }, { type: 'line', field: 'bollLower', width: 1 }],
  }],
}
export default indicator
