import { useEffect, useMemo } from 'react'
import { compare, type Comparison } from '../domain/compare'
import type { Position } from '../domain/holdings'
import { spanFor, spansOf, type Span, type SpanKey } from '../domain/mine'
import { istDate } from '../domain/time'
import { useConfig } from '../stores/config'
import { useHoldings } from '../stores/holdings'
import { loadMarketData, marketSet, useMarket } from '../stores/market'
import { loadOlderIndex, loadYears, useOlder, useYears, yearsKey } from '../stores/older'

/** Holdings that share one row. */
export interface Group { key: string; positions: Position[] }
export interface Against {
  /** `none`: no purchase has a date. `reading`: older prices are on their way. */
  state: 'none' | 'loading' | 'reading' | 'error' | 'ready'
  message: string | null
  done: number; of: number
  spans: Span[]
  span: Span | undefined
  /** The name of the index. */
  yardstick: string
  whole: Comparison | null
  /** Each group by itself, from its own first purchase when that is later. */
  parts: Map<string, Comparison | null>
  retry: () => void
}
const NOTHING: Pick<Against, 'whole' | 'parts'> = { whole: null, parts: new Map() }

/** Your money against the same money in the index, for all of it and for each group. Finished days only, real prices only. `own`: only these, always the same array while they are the same. */
export function useAgainst(groups: Group[], pick: SpanKey, own?: Position[]): Against {
  const all = useHoldings(s => s.positions)
  const positions = own ?? all
  const { portfolio, demergers, bets } = useConfig(s => s.values)
  const id = portfolio.yardstick
  const listed = useConfig(s => s.values.market.indices.find(i => i.id === id)?.name)
  const published = useMarket(s => s.indexHistory.get(id))
  const counts = useMarket(s => s.market.counts)
  const failed = useMarket(s => s.market.status === 'error')
  const archive = useOlder(s => s.index)
  useEffect(() => { void loadOlderIndex() }, [])

  // Also of stocks sold since: they are part of what you made.
  const wanted = [...new Set(positions.map(p => p.instrumentId.slice(0, 3) as 'NSE' | 'BSE'))].filter(ex => counts[ex] === undefined).join()
  useEffect(() => { if (wanted) void loadMarketData(wanted.split(',') as ('NSE' | 'BSE')[]) }, [wanted])

  const today = istDate(Date.now())
  const yearFrom = published?.candles[0] ? istDate(published.candles[0].t) : null
  const { spans, span } = useMemo(() => {
    const first = positions.flatMap(p => p.entries.flatMap(e => ((e.side === 'buy' || e.side === 'held') && e.date ? [e.date] : []))).sort()[0] ?? null
    const oldest = archive?.indices ? Object.values(archive.ex).map(x => x.from).sort()[0] : yearFrom
    const spans = spansOf(first, today, oldest ?? today)
    return { spans, span: spanFor(spans, pick) }
  }, [positions, archive, yearFrom, today, pick])

  /** The stocks whose older prices this time needs, or null when the published year has it all. */
  const ids = useMemo(() => {
    if (!span || !yearFrom || (span.from && span.from > yearFrom)) return null
    const old = positions.filter(p => p.entries.some(e => (e.side === 'buy' || e.side === 'held') && e.date && e.date <= yearFrom) && (p.quantity > 0 || p.sales.some(s => !span.from || s.sold >= span.from))).map(p => p.instrumentId)
    return old.length ? [...new Set([...old, ...demergers.parted.filter(d => old.includes(d.to)).map(d => d.from)])] : null
  }, [positions, span, yearFrom, demergers])
  const waiting = !published || (!!wanted && !failed)
  const list = ids?.join()
  const date = useMarket(s => s.publishedDate)
  const years = useYears(s => (ids ? s.all.find(y => y.key === yearsKey(ids, id, date)) : undefined))
  useEffect(() => { if (list && !waiting) void loadYears(list.split(','), id) }, [list, waiting, id])

  const ready = !waiting && (!ids || years?.state === 'ready')
  const sums = useMemo(() => {
    if (!ready || !span || !published) return NOTHING
    const run = (own: Position[]) => compare({
      positions: own, index: ids ? years!.index : published.candles, setOf: x => (ids ? years!.sets.get(x) : undefined) ?? marketSet(x),
      demergers: demergers.parted, jumpPct: bets.splitPct, asksFrom: yearFrom, from: span.from, minDays: portfolio.newDays, gapDays: portfolio.unlistedDays,
    })
    return { whole: run(positions), parts: new Map(groups.map(g => [g.key, run(g.positions)])) }
    // counts is what marketSet changes with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, span, published, ids, years, positions, groups, demergers, bets, portfolio, counts, yearFrom])

  return {
    ...sums, spans, span, yardstick: published?.name ?? listed ?? id.slice(4), done: years?.done ?? 0, of: years?.of ?? 0,
    state: !span ? (waiting ? 'loading' : 'none') : waiting ? 'loading' : ready ? 'ready' : years?.state === 'error' ? 'error' : 'reading',
    message: years?.message ?? null, retry: () => { if (list) void loadYears(list.split(','), id) },
  }
}
