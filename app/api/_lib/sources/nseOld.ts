import { fetchZipped, parseOldNse } from '../data/oldFiles.js'
import type { OldPriceSource } from '../source.js'

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']
export const oldNseUrl = (d: string) => {
  const year = d.slice(0, 4), month = MONTHS[Number(d.slice(5, 7)) - 1]
  return `https://nsearchives.nseindia.com/content/historical/EQUITIES/${year}/${month}/cm${d.slice(8, 10)}${month}${year}bhav.csv.zip`
}

const source: OldPriceSource = {
  // The present file goes back to some day between September and December 2019, and has delivery figures as well.
  id: 'nse-old', order: 60, label: 'NSE daily prices to 2019', kind: 'old-prices', exchange: 'NSE', until: '2019-12-31',
  fetch: (net, date) => fetchZipped(net, oldNseUrl(date)),
  parse: parseOldNse,
}
export default source
