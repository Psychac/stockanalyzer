import { period, type Indicator } from '../indicator.js'
import type { Candle, Series } from '../types.js'
import { sma } from './sma.js'

/** Volume relative to the average of the previous `period` bars (excludes the current bar). */
export function relVolume(candles: Candle[], period = 20): Series {
  const vols: Series = candles.map(c => c.v)
  const avg = sma(vols, period)
  return candles.map((c, i) => (i > 0 && avg[i - 1] ? c.v / (avg[i - 1] as number) : null))
}

/** Average traded value a session. Sessions without a trade have no bar, and count as zero. */
export function avgTradedValue(candles: Candle[], period = 20): Series {
  const value = candles.map(c => c.c * c.v)
  if (!candles.some(c => c.gap)) return sma(value, period)
  // The session each bar falls on, counted from the first bar.
  const at: number[] = []
  candles.forEach((c, i) => at.push(i ? at[i - 1] + 1 + (c.gap ?? 0) : 0))
  let from = 0, sum = 0
  return candles.map((_, i) => {
    sum += value[i]
    while (at[from] <= at[i] - period) sum -= value[from++]
    return at[i] + 1 >= period ? sum / period : null
  })
}

const indicator: Indicator = {
  id: 'volume', order: 50,
  fields: [
    { id: 'volume', label: 'Volume', group: 'Price & volume', unit: 'volume', params: [], compute: c => c.candles.map(x => x.v) },
    { id: 'tradedValue', label: 'Traded value (₹)', group: 'Price & volume', unit: 'money', params: [], compute: c => c.candles.map(x => x.c * x.v) },
    { id: 'avgTradedValue', label: 'Avg traded value (₹)', group: 'Price & volume', unit: 'money', params: [period(20)], compute: (c, p) => avgTradedValue(c.candles, p.period) },
    { id: 'relVolume', label: 'Relative volume', group: 'Price & volume', unit: 'ratio', params: [period(20)], compute: (c, p) => relVolume(c.candles, p.period) },
  ],
  studies: [{
    id: 'volume', label: 'Volume', about: 'Shares traded in each bar. Green when the bar closed above its open.', pane: 'volume',
    warmup: () => 0, unavailable: s => (s.instrument.kind === 'index' ? 'An index has no volume.' : null), plots: [{ type: 'histogram', field: 'volume', colorBy: 'candle' }], on: [{}],
  }],
}
export default indicator
