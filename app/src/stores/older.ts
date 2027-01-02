import { create } from 'zustand'
import type { Candle, CandleSet } from '../domain/types'
import type { OlderIndex } from '../../api/_lib/data/archive'
import type { Exchange } from '../../api/_lib/data/history'
import { olderCache } from '../db/db'
import { toCandleSet } from '../market/client'
import { fetchOlder, fetchOlderCloses, fetchOlderIndex, joinOlder, type OlderStock } from '../market/older'
import { historyOf, useMarket } from './market'
import { errText } from './problems'

export type OlderState = { state: 'loading' | 'none' } | { state: 'error'; message: string } | { state: 'ready'; older: OlderStock }

/** The years before the published market data. Only charts use them, and only for stocks where they were asked for. */
interface OlderStore {
  /** Null until it is read, and while there is no archive. */
  index: OlderIndex | null
  stocks: Record<string, OlderState>
}
export const useOlder = create<OlderStore>(() => ({ index: null, stocks: {} }))

/** Stocks held in memory. Each is a quarter of a MB, and one that is dropped is still saved on the device. */
const KEPT = 10
const put = (id: string, s: OlderState) => useOlder.setState(({ stocks }) => ({ stocks: { ...Object.fromEntries(Object.entries(stocks).filter(([k]) => k !== id).slice(1 - KEPT)), [id]: s } }))

let asked: Promise<void> | null = null
/** Learn whether there are older prices: a small file, read once. While there are none, the next chart asks again. */
export const loadOlderIndex = () => asked ??= fetchOlderIndex(olderCache).then(index => {
  useOlder.setState({ index })
  if (!index) asked = null
})

/** Get a stock's older prices, unless they are here or on their way. After an error it tries again, with a new index: the file may have been replaced. */
export async function loadOlder(id: string) {
  const was = useOlder.getState().stocks[id]?.state
  if (!useOlder.getState().index?.ex[id.slice(0, 3) as Exchange] || (was && was !== 'error')) return
  put(id, { state: 'loading' })
  try {
    if (was === 'error') { asked = null; await loadOlderIndex() }
    const { index } = useOlder.getState()
    const older = index && (await fetchOlder(id, index, olderCache))
    put(id, older ? { state: 'ready', older } : { state: 'none' })
  } catch (e) { put(id, { state: 'error', message: errText(e) }) }
}

/** All years of several stocks and of one index, for a comparison that starts before the published year. */
export interface Years {
  /** What was asked for. */
  key: string
  state: 'loading' | 'ready' | 'error'
  /** Stocks read, of how many. */
  done: number; of: number
  message: string | null
  index: Candle[]
  sets: Map<string, CandleSet>
}
/** The list and a page beside it each ask for their own, so the last few are kept, the newest last. */
export const useYears = create<{ all: Years[] }>(() => ({ all: [] }))
const YEARS_KEPT = 4
export const yearsKey = (ids: string[], yardstick: string, publishedDate: string | null | undefined) => [publishedDate, yardstick, ...[...ids].sort()].join()
/** Stocks read at the same time. */
const AT_ONCE = 4

/** Read them, unless they are here or on their way. The prices of their exchanges have to be loaded. After an error, asking again tries again. */
export async function loadYears(ids: string[], yardstick: string) {
  const { publishedDate, indexHistory } = useMarket.getState()
  const key = yearsKey(ids, yardstick, publishedDate)
  const find = () => useYears.getState().all.find(y => y.key === key)
  const was = find()
  if (was && was.state !== 'error') return
  const sets = new Map<string, CandleSet>()
  const now: Years = { key, state: 'loading', done: 0, of: ids.length, message: null, index: [], sets }
  const put = (more: Partial<Years>) => useYears.setState(({ all }) => ({ all: all.map(y => (y.key === key ? { ...y, ...more } : y)) }))
  useYears.setState(({ all }) => ({ all: [...all.filter(y => y.key !== key), now].slice(-YEARS_KEPT) }))
  try {
    if (was?.state === 'error') asked = null
    await loadOlderIndex()
    const { index } = useOlder.getState()
    if (!index) throw new Error('The list of older prices could not be read.')
    const before = await fetchOlderCloses(yardstick, index, olderCache)
    const published = indexHistory.get(yardstick)?.candles ?? []
    const from = published[0]?.t ?? Infinity
    const waiting = [...ids]
    let done = 0
    const read = async () => {
      for (let id = waiting.shift(); id && find(); id = waiting.shift()) {
        const ex = id.slice(0, 3) as Exchange, upTo = index.ex[ex]?.to
        const older = upTo ? await fetchOlder(id, index, olderCache) : null
        const history = historyOf(ex)
        const joined = older && history && upTo ? joinOlder(history, id, older, upTo) : null
        const set = joined && joined !== 'behind' ? toCandleSet(joined, id) : null
        if (set) sets.set(id, set)
        put({ done: ++done })
      }
    }
    await Promise.all(Array.from({ length: AT_ONCE }, read))
    put({ state: 'ready', index: [...before.filter(c => c.t < from), ...published] })
  } catch (e) { put({ state: 'error', message: errText(e) }) }
}
