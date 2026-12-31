import type { Indicator } from '../indicator.js'

const indicator: Indicator = {
  id: 'price', order: 10,
  fields: [
    { id: 'close', label: 'Close', group: 'Price & volume', unit: 'price', params: [], compute: c => c.closes },
    { id: 'open', label: 'Open', group: 'Price & volume', unit: 'price', params: [], compute: c => c.candles.map(x => x.o) },
    { id: 'high', label: 'High', group: 'Price & volume', unit: 'price', params: [], compute: c => c.candles.map(x => x.h) },
    { id: 'low', label: 'Low', group: 'Price & volume', unit: 'price', params: [], compute: c => c.candles.map(x => x.l) },
    { id: 'gap', label: 'Gap % vs prior close', group: 'Price & volume', unit: 'percent', params: [], compute: c => c.candles.map((x, i) => (i > 0 ? (x.o / c.candles[i - 1].c - 1) * 100 : null)) },
  ],
}
export default indicator
