import { period, type Indicator } from '../indicator'
import type { Candle, Series } from '../types'
import { sma } from './sma'

/** Share of the day's volume that buyers took home, in percent. Null where the exchange gives none (BSE, trade-for-trade days). */
const delivery = (candles: Candle[]): Series => candles.map(c => c.d ?? null)

const indicator: Indicator = {
  id: 'delivery', order: 55,
  fields: [
    { id: 'delivery', label: 'Delivery %', group: 'Price & volume', unit: 'percent', params: [], compute: c => delivery(c.candles) },
    { id: 'avgDelivery', label: 'Avg delivery %', group: 'Price & volume', unit: 'percent', params: [period(20)], compute: (c, p) => sma(delivery(c.candles), p.period) },
  ],
}
export default indicator
