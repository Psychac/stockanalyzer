import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { create } from 'zustand'
import type { ShortlistItem, ShortlistStatus } from '../db/db'
import type { CandleSet } from '../domain/types'
import { isMarketOpen, marketPhase, type Phase } from '../domain/time'
import { STRATEGIES, type Strategy, type TradePlan } from '../domain/trade'
import { makeContext } from '../domain/scanner'
import { bestPlan, entryOpen, stockNote } from '../domain/words'
import { useSettings } from '../stores/config'
import { useLive } from '../stores/live'
import { marketSet, useMarket } from '../stores/market'
import { isSynthetic } from '../providers/registry'
import { setFor } from '../stores/stocks'
import { useWatchlist } from '../stores/watchlist'

const wide = matchMedia('(min-width: 64rem)')
const onWide = (f: () => void) => { wide.addEventListener('change', f); return () => wide.removeEventListener('change', f) }
/** Room for the list and the stock side by side. */
export const useWide = () => useSyncExternalStore(onWide, () => wide.matches)

/** What the market is doing, kept up to date. */
export function usePhase(): Phase {
  const [phase, setPhase] = useState(() => marketPhase(Date.now()))
  useEffect(() => {
    const t = setInterval(() => setPhase(marketPhase(Date.now())), 1_000)
    return () => clearInterval(t)
  }, [])
  return phase
}

/** When live prices last arrived, while they are really live. Null when stale, paused or after the close. */
export function useLiveSince(): number | null {
  usePhase()
  const feed = useLive(s => s.feed)
  return feed.mode === 'live' && isMarketOpen(Date.now()) ? feed.updatedAt : null
}

/** Real prices only: a demo price never values what you really own. */
export function heldSet(id: string): CandleSet | undefined {
  const set = setFor(id)
  return set && !isSynthetic(set.source) ? set : marketSet(id)
}

/** The group shown in the watchlist. Outside the screen, so it survives opening a stock and coming back. */
export const useGroup = create<{ group: ShortlistStatus | 'all' }>(() => ({ group: 'all' }))

export type Judged = TradePlan & { kind: string }
/** Every strategy's view of one stock. */
export function judge(set: CandleSet, rr: [number, number]): Judged[] {
  const ctx = makeContext(set, null)
  return STRATEGIES.map((st: Strategy) => ({ ...st.evaluate(set, { rr }, ctx), kind: st.kind }))
}

export interface WatchRow {
  item: ShortlistItem
  /** Undefined until its exchange's data is on this device. */
  set: CandleSet | undefined
  last: number
  changePct: number
  spark: number[]
  plan: Judged | undefined
  note: string
  /** An entry is open now, on a stock you have not rejected. */
  needsYou: boolean
}

/** The watchlist with prices and what the strategies say, the most pressing first. */
export function useWatchRows(): WatchRow[] {
  const items = useWatchlist(s => s.shortlist)
  const sets = useLive(s => s.sets)
  const extras = useLive(s => s.extras)
  const counts = useMarket(s => s.market.counts)
  const { rr1, rr2 } = useSettings()
  return useMemo(() => {
    const now = Date.now()
    const rows = items.map((item): WatchRow => {
      const set = setFor(item.instrumentId)
      const c = set?.candles
      if (!set || !c || c.length < 2) return { item, set: undefined, last: 0, changePct: 0, spark: [], plan: undefined, note: '', needsYou: false }
      const plan = bestPlan(judge(set, [rr1, rr2]))
      const last = c[c.length - 1].c
      return {
        item, set, last, plan, changePct: (last / c[c.length - 2].c - 1) * 100, spark: c.slice(-30).map(x => x.c),
        note: stockNote(plan, plan?.kind ?? '', c, now), needsYou: !!plan && item.status !== 'rejected' && entryOpen(plan, now),
      }
    })
    const rank = (r: WatchRow) => (r.item.status === 'rejected' ? 3 : r.needsYou ? 0 : r.plan?.state === 'setup_forming' ? 1 : 2)
    return rows.sort((a, b) => rank(a) - rank(b))
    // sets, extras and counts are what setFor reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, sets, extras, counts, rr1, rr2])
}
