import type { Bar, FetchedJson, IndexSource } from '../source.js'

export const INDICES = [
  { id: 'NSE:NIFTY50', name: 'Nifty 50', key: 'NSE_INDEX|Nifty 50' },
  { id: 'NSE:NIFTYBANK', name: 'Bank Nifty', key: 'NSE_INDEX|Nifty Bank' },
  { id: 'NSE:NIFTYIT', name: 'Nifty IT', key: 'NSE_INDEX|Nifty IT' },
  { id: 'NSE:NIFTYFIN', name: 'Fin Services', key: 'NSE_INDEX|Nifty Fin Service' },
  { id: 'NSE:NIFTYMID', name: 'Midcap Select', key: 'NSE_INDEX|NIFTY MID SELECT' },
  { id: 'NSE:NIFTY500', name: 'Nifty 500', key: 'NSE_INDEX|Nifty 500' },
  { id: 'NSE:INDIAVIX', name: 'India VIX', key: 'NSE_INDEX|India VIX' },
  { id: 'BSE:SENSEX', name: 'Sensex', key: 'BSE_INDEX|SENSEX' },
  { id: 'BSE:BSE500', name: 'BSE 500', key: 'BSE_INDEX|BSE500' },
  { id: 'BSE:BANKEX', name: 'Bankex', key: 'BSE_INDEX|BANKEX' },
] as const

const HISTORY_DAYS = 400
const daysBefore = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10)

/** One answer per index: the response, or why it could not be reached. */
type Raw = { id: string; name: string; res: FetchedJson | { error: string } }[]

const source: IndexSource<Raw> = {
  id: 'upstox-indices', order: 30, label: 'Index history (Upstox)', kind: 'indices',
  async fetch(net, date) {
    const out: Raw = []
    for (const { id, name, key } of INDICES) {
      const url = `https://api.upstox.com/v3/historical-candle/${encodeURIComponent(key)}/days/1/${date}/${daysBefore(date, HISTORY_DAYS)}`
      out.push({ id, name, res: await net.fetchJson(url).catch((e: unknown) => ({ error: e instanceof Error ? e.message : String(e) })) })
    }
    return out
  },
  parse: raw => raw.map(({ id, name, res }) => {
    try {
      if ('error' in res) throw new Error(res.error)
      if (res.status !== 200) throw new Error(`HTTP ${res.status}`)
      const candles = ((res.json as { data?: { candles?: unknown[][] } } | null)?.data?.candles ?? []) as Bar[]
      if (!candles.length) throw new Error('no bars returned')
      // Newest first, with a time on each date.
      return { id, name, bars: candles.map((c): Bar => [String(c[0]).slice(0, 10), c[1], c[2], c[3], c[4]]).reverse() }
    } catch (e) { return { id, name, problem: e instanceof Error ? e.message : String(e) } }
  }),
}
export default source
