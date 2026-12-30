import { DEFAULT_CONFIG } from '../../../src/config/schema.js'
import { table } from '../data/parse.js'
import type { Bar, Fetched, IndexDaySource } from '../source.js'

export const nseIndicesUrl = (d: string) => `https://nsearchives.nseindia.com/content/indices/ind_close_all_${d.slice(8, 10)}${d.slice(5, 7)}${d.slice(0, 4)}.csv`

interface Raw extends Fetched { names: { id: string; name: string }[] }

/** What NSE calls an index in its file. A config saved before `nse` existed has the built-in one; most names are the same at Upstox. */
const nameOf = (ix: { id: string; upstox: string; nse?: string }) =>
  ix.nse ?? DEFAULT_CONFIG.market.indices.find(d => d.id === ix.id)?.nse ?? ix.upstox.slice(ix.upstox.indexOf('|') + 1)

const source: IndexDaySource<Raw> = {
  id: 'nse-indices', order: 28, label: 'NSE index closes', kind: 'index-day', exchange: 'NSE',
  async fetch(net, date, { indices }) {
    return { ...(await net.fetchText(nseIndicesUrl(date))), names: indices.filter(i => i.id.startsWith('NSE:')).map(i => ({ id: i.id, name: nameOf(i).toLowerCase() })) }
  },
  parse({ text, names }) {
    const { col, rows } = table(text)
    const at = ['Open Index Value', 'High Index Value', 'Low Index Value', 'Closing Index Value'].map(k => col[k])
    if (!('Index Name' in col) || !('Index Date' in col) || at.some(i => i === undefined)) return null
    const byName = new Map(rows.map(r => [r[col['Index Name']].toLowerCase(), r]))
    const day = /^(\d{2})-(\d{2})-(\d{4})$/.exec(rows[0]?.[col['Index Date']] ?? '')
    const date = day ? `${day[3]}-${day[2]}-${day[1]}` : null
    const bars: Record<string, Bar> = {}
    for (const { id, name } of names) {
      // Some indices have "-" for all but the close. The volatility index has four decimals, and two everywhere else.
      const [o, h, l, c] = at.map(i => Math.round(Number(byName.get(name)?.[i] ?? NaN) * 100) / 100)
      if (date && [o, h, l, c].every(x => x > 0)) bars[id] = [date, o, h, l, c]
    }
    return { date, bars }
  },
}
export default source
