import { isIntraday } from '../../domain/timeframes'
import type { CandleSet } from '../../domain/types'
import { compact, dateOnly, dateTime, pct, price, tone } from '../format'

/** Paise say nothing on a price this large, and four of them have to fit beside each other on a phone. */
const short = (n: number) => (n >= 10_000 ? Math.round(n).toLocaleString('en-IN') : price(n))

/** One bar in numbers: the one being pointed at, else the last. Always as high, so the chart never moves; with large text it takes more lines. */
export function BarLegend({ set, at }: { set: CandleSet | null; at: number | null }) {
  const i = at ?? (set?.candles.length ?? 0) - 1
  const c = set?.candles[i]
  if (!set || !c) return <div className="h-10" />
  const before = set.candles[i - 1]
  const change = before ? (c.c / before.c - 1) * 100 : null
  return (
    <div className="min-h-10 px-5 text-small whitespace-nowrap wide:px-0" role="group" aria-label="Bar">
      <div className="flex flex-wrap gap-x-3">
        <span className="font-semibold">{isIntraday(set.timeframe) ? dateTime(c.t) : dateOnly(c.t)}</span>
        {change !== null && <span className={tone(change)}>{pct(change)}</span>}
        {set.instrument.kind !== 'index' && <span className="text-quiet">Vol <span className="text-ink">{compact(c.v)}</span></span>}
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(4.75rem,1fr))] wide:flex wide:gap-4">
        {([['O', 'Open', c.o], ['H', 'High', c.h], ['L', 'Low', c.l], ['C', 'Close', c.c]] as const).map(([k, name, v]) => <span key={k} className="text-quiet"><abbr title={name} className="no-underline">{k}</abbr> <span className="text-ink">{short(v)}</span></span>)}
      </div>
    </div>
  )
}
