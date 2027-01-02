import { useCallback, useEffect, useMemo } from 'react'
import type { Exchange } from '../../../api/_lib/data/history'
import { sessionOpen } from '../../domain/time'
import type { CandleSet } from '../../domain/types'
import { asTraded, toCandleSet } from '../../market/client'
import { joinOlder, withOlder } from '../../market/older'
import { historyOf } from '../../stores/market'
import { loadOlder, loadOlderIndex, useOlder } from '../../stores/older'
import { dateOnly } from '../format'

export interface OlderChart {
  /** The daily candles, with the older ones in front once they are loaded. */
  set: CandleSet
  /** How far back there may be more that is not loaded, or null. */
  oldest: number | null
  loading: boolean
  /** Why there is no more, when that needs saying. */
  problem: string | null
  load: () => void
}

/**
 * A chart's candles and the years before them. Those fit only the shared end-of-day prices: a broker adjusts and stamps its own
 * bars in its own way, so they are never put in front of a broker's.
 */
export function useOlderChart(set: CandleSet, raw: boolean): OlderChart {
  const { id, kind } = set.instrument
  const ex = id.slice(0, 3) as Exchange
  const fits = set.source === 'market' && kind === 'equity'
  const has = useOlder(s => (fits ? s.index?.ex[ex] : undefined))
  const mine = useOlder(s => (fits ? s.stocks[id] : undefined))
  useEffect(() => { if (fits) void loadOlderIndex() }, [fits])
  const load = useCallback(() => void loadOlder(id), [id])

  const older = mine?.state === 'ready' ? mine.older : null
  const published = historyOf(ex)
  const days = published?.dates.length
  const upTo = has?.to
  // Only when the prices are loaded or a day is added, not with every live price.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const joined = useMemo(() => (published && older && upTo ? joinOlder(published, id, older, upTo) : null), [published, days, id, older, upTo])
  const all = useMemo(() => (joined && joined !== 'behind' ? { history: joined, set: toCandleSet(joined, id) } : null), [joined, id])
  const full = useMemo(() => {
    const longer = all?.set ? withOlder(set, all.set) : set
    return raw ? asTraded(longer, all?.history ?? published) : longer
  }, [set, all, raw, published])

  const more = !!has && (!mine || mine.state === 'loading' || mine.state === 'error')
  return {
    set: full, load, loading: mine?.state === 'loading', oldest: more ? sessionOpen(has.from) : null,
    problem: mine?.state === 'error' ? `Older prices could not be loaded: ${mine.message}`
      : joined === 'behind' ? `There are older prices up to ${dateOnly(sessionOpen(upTo!))}, but not for the time after that. Run Older prices under Settings, Data and jobs.` : null,
  }
}
