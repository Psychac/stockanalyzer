import { fetchZipped, parseOldBse } from '../data/oldFiles.js'
import type { OldPriceSource } from '../source.js'

export const oldBseUrl = (d: string) => `https://www.bseindia.com/download/BhavCopy/Equity/EQ${d.slice(8, 10)}${d.slice(5, 7)}${d.slice(2, 4)}_CSV.ZIP`

const source: OldPriceSource = {
  // The present file goes back to about December 2023, and has the ISIN.
  id: 'bse-old', order: 61, label: 'BSE daily prices to 2023', kind: 'old-prices', exchange: 'BSE', until: '2023-12-31',
  fetch: (net, date) => fetchZipped(net, oldBseUrl(date)),
  parse: parseOldBse,
}
export default source
