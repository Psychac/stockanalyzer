import type { Bar, FetchedJson, IndexSource } from '../source.js'

const HISTORY_DAYS = 400
/** Upstox gives at most ten years of daily bars at once. */
const SPAN = 3600
const daysBefore = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10)

/** One answer per index: the response, or why it could not be reached. */
type Raw = { id: string; name: string; res: FetchedJson | { error: string } }[]

const source: IndexSource<Raw> = {
  id: 'upstox-indices', order: 30, label: 'Index history (Upstox)', kind: 'indices',
  async fetch(net, date, { indices }, from = daysBefore(date, HISTORY_DAYS)) {
    const out: Raw = []
    for (const { id, name, upstox: key } of indices) {
      for (let to = date; to > from; to = daysBefore(to, SPAN + 1)) {
        const start = daysBefore(to, SPAN)
        const url = `https://api.upstox.com/v3/historical-candle/${encodeURIComponent(key)}/days/1/${to}/${start > from ? start : from}`
        out.push({ id, name, res: await net.fetchJson(url).catch((e: unknown) => ({ error: e instanceof Error ? e.message : String(e) })) })
      }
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
