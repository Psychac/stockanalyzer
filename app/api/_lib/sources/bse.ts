import { parseBse } from '../data/parse.js'
import type { PriceSource } from '../source.js'

export const bseUrl = (d: string) => `https://www.bseindia.com/download/BhavCopy/Equity/BhavCopy_BSE_CM_0_0_0_${d.replaceAll('-', '')}_F_0000.CSV`

const source: PriceSource = {
  id: 'bse', order: 20, label: 'BSE daily prices', kind: 'prices', exchange: 'BSE',
  fetch: (net, date) => net.fetchText(bseUrl(date)),
  parse: raw => parseBse(raw.text),
}
export default source
