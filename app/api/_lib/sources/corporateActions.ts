import { parseActions, type Listed } from '../data/actions.js'
import type { ActionSource, FetchedJson } from '../source.js'

const DAY = 86_400_000
/** Days asked for at once. */
const SPAN = 90
const nse = (ms: number) => new Date(ms).toISOString().slice(0, 10).split('-').reverse().join('-')

export const actionUrls = (from: string, to: string): string[] => {
  const out: string[] = []
  for (let a = Date.parse(from); a <= Date.parse(to); a += SPAN * DAY) {
    out.push(`https://www.nseindia.com/api/corporates-corporateActions?index=equities&from_date=${nse(a)}&to_date=${nse(Math.min(a + (SPAN - 1) * DAY, Date.parse(to)))}`)
  }
  return out
}

const source: ActionSource = {
  id: 'corporate-actions', order: 15, label: 'NSE splits and bonuses', kind: 'actions',
  async fetch(net, date, _config, from) {
    const out: FetchedJson[] = []
    for (const url of actionUrls(from, date)) {
      const r = await net.fetchJson(url)
      out.push(r)
      // Half a list would look like days without events, so the rest is not asked for.
      if (r.status !== 200) break
    }
    return out
  },
  parse: raw => raw.flatMap(({ status, json }): Listed[] => {
    if (status !== 200) throw new Error(`HTTP ${status}`)
    return parseActions(json)
  }),
}
export default source
