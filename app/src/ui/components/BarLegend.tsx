import type { CandleSet } from '../../domain/types'
import { compact, pct, price, tone } from '../format'

/** Paise say nothing on a price this large, and all of them have to fit on two lines of a phone. */
const short = (n: number) => (n >= 10_000 ? Math.round(n).toLocaleString('en-IN') : price(n))
/** Bars before this one that say what volume is usual. */
const USUAL_BARS = 20

/** One bar in numbers: the one being pointed at, else the last. Always two lines high, so the chart never moves; with large text it takes more. */
export function BarLegend({ set, at }: { set: CandleSet | null; at: number | null }) {
  const i = at ?? (set?.candles.length ?? 0) - 1
  const c = set?.candles[i]
  if (!set || !c) return <div className="h-10" />
  const before = set.candles[i - 1]
  const change = before ? (c.c / before.c - 1) * 100 : null
  const usual = i >= USUAL_BARS ? set.candles.slice(i - USUAL_BARS, i).reduce((n, x) => n + x.v, 0) / USUAL_BARS : 0
  return (
    <p className="min-h-10 px-5 text-small text-quiet" role="group" aria-label="Bar">
      <b className="font-semibold text-ink">{short(c.c)}</b>{change !== null && <b className={`ml-1.5 font-semibold ${tone(change)}`}>{pct(change)}</b>} open {short(c.o)}, high {short(c.h)}, low {short(c.l)}
      {set.instrument.kind !== 'index' && <>, volume {compact(c.v)}{usual > 0 && `, ${(c.v / usual).toFixed(1)} times usual`}</>}
    </p>
  )
}
