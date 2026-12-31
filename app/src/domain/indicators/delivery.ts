import { period, type Indicator } from '../indicator.js'
import type { Candle, Series } from '../types.js'
import { sma } from './sma.js'

/** Share of the day's volume that buyers took home, in percent. Null where the exchange gives none (BSE, trade-for-trade days). */
const delivery = (candles: Candle[]): Series => candles.map(c => c.d ?? null)

const indicator: Indicator = {
  id: 'delivery', order: 55,
  fields: [
    { id: 'delivery', label: 'Delivery %', group: 'Price & volume', unit: 'percent', params: [], compute: c => delivery(c.candles) },
    { id: 'avgDelivery', label: 'Avg delivery %', group: 'Price & volume', unit: 'percent', params: [period(20)], compute: (c, p) => sma(delivery(c.candles), p.period) },
  ],
  studies: [{
    id: 'delivery', label: 'Delivery %', about: 'The share of each day’s volume that buyers kept, with its average.', pane: 'own',
    params: [{ ...period(20), label: 'Average of' }], warmup: p => p.period - 1,
    unavailable: s => (s.candles.some(c => c.d !== undefined) ? null : 'These candles have no delivery figure. NSE stocks have one on 1D, with end-of-day prices.'),
    plots: [{ type: 'histogram', field: 'delivery', colorBy: 'candle' }, { type: 'line', field: 'avgDelivery', color: 'amber' }],
  }],
}
export default indicator
