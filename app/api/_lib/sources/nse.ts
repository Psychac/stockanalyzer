import { parseNse } from '../data/parse.js'
import type { PriceSource } from '../source.js'

const ddmmyyyy = (d: string) => `${d.slice(8, 10)}${d.slice(5, 7)}${d.slice(0, 4)}`
export const nseUrl = (d: string) => `https://nsearchives.nseindia.com/products/content/sec_bhavdata_full_${ddmmyyyy(d)}.csv`

const source: PriceSource = {
  id: 'nse', order: 10, label: 'NSE daily prices', kind: 'prices', exchange: 'NSE',
  fetch: (net, date) => net.fetchText(nseUrl(date)),
  parse: raw => parseNse(raw.text),
}
export default source
