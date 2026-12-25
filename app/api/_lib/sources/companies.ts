import { parseIndustryCsv, parseUpstoxNse, type Meta } from '../data/meta.js'
import type { CompanySource, Fetched, FetchedJson } from '../source.js'

const UPSTOX_NSE_MASTER = 'https://assets.upstox.com/market-quote/instruments/exchange/NSE.json.gz'
const INDUSTRY_LISTS = ['https://www.niftyindices.com/IndexConstituent/ind_niftytotalmarket_list.csv']

interface Raw { master: FetchedJson; industries: Fetched[] }

const source: CompanySource<Raw> = {
  id: 'companies', order: 40, label: 'Company names and industries (Upstox, Nifty Indices)', kind: 'companies',
  async fetch(net) {
    const master = await net.fetchGzJson(UPSTOX_NSE_MASTER)
    const industries: Fetched[] = []
    if (master.status === 200) {
      for (const url of INDUSTRY_LISTS) {
        try { industries.push(await net.fetchText(url)) } catch { /* industries are optional */ }
      }
    }
    return { master, industries }
  },
  parse({ master, industries }) {
    if (master.status !== 200) throw new Error(`Upstox instrument master: HTTP ${master.status}`)
    const nse = parseUpstoxNse(master.json)
    if (!Object.keys(nse).length) throw new Error('Upstox instrument master had no NSE equities')
    const sector: Meta['sector'] = {}
    for (const r of industries) if (r.status === 200) Object.assign(sector, parseIndustryCsv(r.text))
    return { nse, sector }
  },
}
export default source
