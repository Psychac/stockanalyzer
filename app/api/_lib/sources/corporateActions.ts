import { parseActions } from '../data/actions.js'
import type { ActionSource, FetchedJson } from '../source.js'

const DAY = 86_400_000
/** NSE keeps SME companies and funds in lists of their own. Those are short, so a year of them is asked for at once. */
const LISTS = [{ index: 'equities', days: 90 }, { index: 'sme', days: 366 }, { index: 'mf', days: 366 }]
const nse = (ms: number) => new Date(ms).toISOString().slice(0, 10).split('-').reverse().join('-')

export const actionUrls = (from: string, to: string): string[] => {
  const out: string[] = []
  for (const { index, days } of LISTS) {
    for (let a = Date.parse(from); a <= Date.parse(to); a += days * DAY) {
      out.push(`https://www.nseindia.com/api/corporates-corporateActions?index=${index}&from_date=${nse(a)}&to_date=${nse(Math.min(a + (days - 1) * DAY, Date.parse(to)))}`)
    }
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
  // Read together, so that an event that is in two of the lists counts once.
  parse: raw => parseActions(raw.flatMap(({ status, json }): unknown[] => {
    if (status !== 200) throw new Error(`HTTP ${status}`)
    if (!Array.isArray(json)) throw new Error('the answer is not a list')
    return json
  })),
}
export default source
