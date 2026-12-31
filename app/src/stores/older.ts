import { create } from 'zustand'
import type { OlderIndex } from '../../api/_lib/data/archive'
import type { Exchange } from '../../api/_lib/data/history'
import { olderCache } from '../db/db'
import { fetchOlder, fetchOlderIndex, type OlderStock } from '../market/older'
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
