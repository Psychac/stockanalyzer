import { period, type Indicator, type ParamDef } from '../indicator.js'
import type { Candle, Series } from '../types.js'
import { atr } from './atr.js'

/**
 * A line that trails the price by `multiplier` times the ATR: under it in a rise, above it in a fall. It only moves towards the
 * price, and changes side when a close crosses it. It starts on the upper side, as is usual.
 */
export function supertrend(candles: Candle[], period = 10, multiplier = 3): Series {
  const range = atr(candles, period)
  let upper = 0, lower = 0, rising = false
  return candles.map((c, i) => {
    const a = range[i]
    if (a === null) return null
    const mid = (c.h + c.l) / 2
    const [up, low] = [mid + multiplier * a, mid - multiplier * a]
    const before = i > period ? candles[i - 1].c : null
    upper = before === null || up < upper || before > upper ? up : upper
    lower = before === null || low > lower || before < lower ? low : lower
    rising = rising ? c.c >= lower : c.c > upper
    return rising ? lower : upper
  })
}

const params: ParamDef[] = [period(10), { name: 'multiplier', label: 'Multiplier', default: 3, min: 0.5, max: 10, step: 0.1 }]

const indicator: Indicator = {
  id: 'supertrend', order: 44,
  fields: [{ id: 'supertrend', label: 'Supertrend', group: 'Trend', unit: 'price', params, compute: (c, p) => supertrend(c.candles, p.period, p.multiplier) }],
  studies: [{
    id: 'supertrend', label: 'Supertrend', about: 'A line that trails the price: green below it in a rise, red above it in a fall. It changes side when a close crosses it.', pane: 'price',
    params, warmup: p => p.period, plots: [{ type: 'line', field: 'supertrend', colorBy: 'close' }],
  }],
}
export default indicator
