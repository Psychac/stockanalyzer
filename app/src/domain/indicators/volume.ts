import { period, type Indicator } from '../indicator'
import type { Candle, Series } from '../types'
import { sma } from './sma'

/** Volume relative to the average of the previous `period` bars (excludes the current bar). */
export function relVolume(candles: Candle[], period = 20): Series {
  const vols: Series = candles.map(c => c.v)
  const avg = sma(vols, period)
  return candles.map((c, i) => (i > 0 && avg[i - 1] ? c.v / (avg[i - 1] as number) : null))
}

const indicator: Indicator = {
  id: 'volume', order: 50,
  fields: [
    { id: 'volume', label: 'Volume', group: 'Price & volume', unit: 'volume', params: [], compute: c => c.candles.map(x => x.v) },
    { id: 'tradedValue', label: 'Traded value (₹)', group: 'Price & volume', unit: 'money', params: [], compute: c => c.candles.map(x => x.c * x.v) },
    { id: 'avgTradedValue', label: 'Avg traded value (₹)', group: 'Price & volume', unit: 'money', params: [period(20)], compute: (c, p) => sma(c.candles.map(x => x.c * x.v), p.period) },
    { id: 'relVolume', label: 'Relative volume', group: 'Price & volume', unit: 'ratio', params: [period(20)], compute: (c, p) => relVolume(c.candles, p.period) },
  ],
  studies: [{ id: 'volume', label: 'Volume', on: true, pane: 'volume', plots: [{ type: 'histogram', field: 'volume', colorBy: 'candle' }] }],
}
export default indicator
