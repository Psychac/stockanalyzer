import { useMemo, type ReactNode } from 'react'
import { outcome } from '../../domain/compare'
import { thin } from '../../domain/gap'
import type { Position } from '../../domain/holdings'
import { beside, besideWords, noPointsWords, pctWords, pointsWords } from '../../domain/page'
import { istDate } from '../../domain/time'
import type { CandleSet } from '../../domain/types'
import { company } from '../../domain/words'
import { isSynthetic } from '../../providers/registry'
import { useConfig } from '../../stores/config'
import { useLive } from '../../stores/live'
import { marketSet, useMarket } from '../../stores/market'
import { useAgainst } from '../against'
import { dateMs, dateOnly } from '../format'
import { Gap, Skeleton } from './parts'

/** Points drawn: more than a phone is wide shows nothing more. */
const ON_CHART = 260
const YEAR_MS = 365 * 86_400_000
/** The published year can start some days later than a year ago. */
const ABOUT_MS = 10 * 86_400_000
const NO_GROUPS: never[] = [], NOTHING: Position[] = []

/** Something against the index: your own money in it when you own it and its dates are known, else its price over a year. */
export function useCompared(set: CandleSet, name: string, own: Position[] = NOTHING): { sentence: string; chart: ReactNode } {
  const { id } = set.instrument
  const demo = isSynthetic(set.source)
  const { yardstick: indexId, newDays } = useConfig(s => s.values.portfolio)
  const published = useMarket(s => s.indexHistory.get(indexId)?.candles)
  const counts = useMarket(s => s.market.counts)
  const made = useLive(s => (s.benchmark && isSynthetic(s.benchmark.source) ? s.benchmark.candles : undefined))
  const index = demo ? made : published
  const a = useAgainst(NO_GROUPS, 'all', own)
  const than = demo ? 'demo index' : a.yardstick
  const you = company(name), today = istDate(Date.now())
  // The published prices follow splits, which those of a broker may not.
  const year = useMemo(() => {
    const candles = (demo ? set : marketSet(id) ?? set).candles
    const from = Date.now() - YEAR_MS
    const b = index && beside(candles, index, istDate(from))
    return b ? { b, whole: dateMs(b.days[0]) < from + ABOUT_MS } : null
    // counts is what marketSet changes with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demo, set, id, index, counts])

  const gap = (o: { days: string[]; you: number[]; than: number[] }, label: string, when: string) => {
    const at = thin(o.days.map((_, i) => i), ON_CHART), end = o.days.length - 1
    return (
      <>
        <Gap values={at.map(i => o.you[i])} yardstick={at.map(i => o.than[i])} label={label} you={{ name: you, value: pctWords(o.you[end]) }} than={{ name: than, value: pctWords(o.than[end]) }}
          on={n => ({ day: dateOnly(dateMs(o.days[at[n]])), you: pctWords(o.you[at[n]]), than: pctWords(o.than[at[n]]) })} />
        <p className="px-5 pt-1.5 text-small text-quiet">{when}</p>
      </>
    )
  }
  const w = a.whole
  if (own.length && (a.state === 'loading' || a.state === 'reading')) return { sentence: `Comparing your purchases with the ${than}…`, chart: <div className="px-5"><Skeleton className="h-60" /></div> }
  if (own.length && a.state === 'ready' && a.span && w && w.days.length > 1 && !w.tooNew && !w.leftOut.length) {
    const buys = [...new Set(own.flatMap(p => p.entries.flatMap(e => ((e.side === 'buy' || e.side === 'held') && e.date && e.amountPaise > 0 ? [e.date] : []))))].sort()
    const percent = (v: number[]) => v.map(n => (n / w.moneyPaise) * 100)
    const sentence = pointsWords(outcome(w.index, w.moneyPaise), than, { since: buys[0], span: a.span.key, often: buys.length > 1, today })
    return { sentence, chart: gap({ days: w.days, you: percent(w.index.youPaise), than: percent(w.index.thanPaise) }, sentence, `Your money in it since ${dateOnly(dateMs(w.days[1]))}, charges included`) }
  }
  const beginning = year && besideWords(year.b, than, year.whole, today)
  return {
    sentence: own.length ? (a.state === 'error' ? 'Older prices could not be read, so your purchases are not compared.' : noPointsWords(w, than, newDays)) : beginning ?? `There are too few prices to compare it with the ${than}.`,
    chart: year ? gap(year.b, beginning!, year.whole ? 'The price over a year' : `The price since ${dateOnly(dateMs(year.b.days[0]))}`) : <p className="px-5 py-10 text-center text-small text-quiet">Too few prices for a comparison.</p>,
  }
}
