import { parseIndustryCsv, parseUpstoxNse, type Meta } from '../data/meta.js'
import type { CompanySource, Fetched, FetchedJson } from '../source.js'

const UPSTOX_NSE_MASTER = 'https://assets.upstox.com/market-quote/instruments/exchange/NSE.json.gz'
/** Index member lists that carry an industry. Where two name the same company, the later one counts. */
const INDUSTRY_LISTS = [
  { name: 'Nifty IPO', url: 'https://www.niftyindices.com/IndexConstituent/ind_niftyIPO_list.csv' },
  { name: 'Nifty Microcap 250', url: 'https://www.niftyindices.com/IndexConstituent/ind_niftymicrocap250_list.csv' },
  { name: 'Nifty Total Market', url: 'https://www.niftyindices.com/IndexConstituent/ind_niftytotalmarket_list.csv' },
]

interface Raw { master: FetchedJson; industries: { name: string; res: Fetched | { error: string } }[] }

const source: CompanySource<Raw> = {
  id: 'companies', order: 40, label: 'Company names and industries (Upstox, Nifty Indices)', kind: 'companies',
  async fetch(net) {
    const master = await net.fetchGzJson(UPSTOX_NSE_MASTER)
    const industries: Raw['industries'] = []
    if (master.status === 200) {
      for (const { name, url } of INDUSTRY_LISTS) industries.push({ name, res: await net.fetchText(url).catch((e: unknown) => ({ error: e instanceof Error ? e.message : String(e) })) })
    }
    return { master, industries }
  },
  parse({ master, industries }) {
    if (master.status !== 200) throw new Error(`Upstox instrument master: HTTP ${master.status}`)
    const nse = parseUpstoxNse(master.json)
    if (!Object.keys(nse).length) throw new Error('Upstox instrument master had no NSE equities')
    const sector: Meta['sector'] = {}
    const problems: string[] = []
    for (const { name, res } of industries) {
      // A wrong address answers 200 with a web page, which has none of the columns.
      const list = 'error' in res || res.status !== 200 ? null : parseIndustryCsv(res.text)
      if (list) Object.assign(sector, list)
      else problems.push(`${name}: ${'error' in res ? res.error : res.status !== 200 ? `HTTP ${res.status}` : 'unexpected columns'}`)
    }
    return { nse, sector, problems }
  },
}
export default source
