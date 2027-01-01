import type { Indicator } from '../indicator.js'
import { istDate } from '../time.js'
import { isIntraday } from '../timeframes.js'
import type { Candle, Series } from '../types.js'

const nulls = (n: number): Series => new Array(n).fill(null)

/** Session VWAP: resets each IST trading day. Only meaningful for intraday candles. */
export function vwap(candles: Candle[]): Series {
  const out = nulls(candles.length)
  let day = ''
  let pv = 0
  let vol = 0
  for (let i = 0; i < candles.length; i++) {
    const d = istDate(candles[i].t)
    if (d !== day) { day = d; pv = 0; vol = 0 }
    const typical = (candles[i].h + candles[i].l + candles[i].c) / 3
    pv += typical * candles[i].v
    vol += candles[i].v
    out[i] = vol > 0 ? pv / vol : null
  }
  return out
}

const indicator: Indicator = {
  id: 'vwap', order: 40,
  fields: [{ id: 'vwap', label: 'VWAP (session)', group: 'Trend', unit: 'price', params: [], intradayOnly: true, compute: c => vwap(c.candles) }],
  studies: [{
    id: 'vwap', label: 'VWAP', about: 'The average price paid so far that day, weighted by volume. It starts again every morning.', pane: 'price',
    warmup: () => 0, unavailable: s => (s.instrument.kind === 'index' ? 'An index has no volume.' : isIntraday(s.timeframe) ? null : 'Only on intraday charts, 1m to 1h.'),
    plots: [{ type: 'line', field: 'vwap' }],
  }],
}
export default indicator
