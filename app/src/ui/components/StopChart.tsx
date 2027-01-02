import { candleShapes, spread } from '../../domain/candleShapes'
import type { Candle } from '../../domain/types'
import { price } from '../format'

/** Days drawn: about three months. */
const DAYS = 60
/** Kept free on the right for the labels, as a part of the width. */
const ROOM = 0.24
/** As high as its text, which follows the size set on the phone. */
const labelHeight = () => 24 * (parseFloat(getComputedStyle(document.documentElement).fontSize) / 16)
/** A target this many times the price would press the candles flat, so it is only told in words. */
const FAR = 1.5

/** The price between its stop and its target. It runs from edge to edge. `label` says what it means, in the words on the screen. */
export function StopChart({ candles, stop, target: aim, entry, label, height = 240 }: { candles: Candle[]; stop: number; target: number | null; /** The most to pay, while nothing is bought. */ entry?: number | null; label: string; height?: number }) {
  const shown = candles.slice(-DAYS), last = shown.at(-1)
  const target = aim !== null && last && aim < last.c * FAR ? aim : null
  const g = candleShapes(shown, [stop, ...(target === null ? [] : [target]), ...(entry ? [entry] : [])], ROOM)
  if (!g || !last) return null
  const LABEL = labelHeight()
  const at = (p: number) => g.y(p) * height
  // A label stands on its own side of its line: above a target, below a stop. The last price is at its own height.
  const labels = [
    ...(target === null ? [] : [{ key: 'target', text: `Target ${price(target)}`, top: at(target) - LABEL }]),
    { key: 'last', text: price(last.c), top: at(last.c) - LABEL / 2 },
    { key: 'stop', text: `Stop ${price(stop)}`, top: at(stop) + 2 },
  ]
  const tops = spread(labels.map(l => l.top), LABEL, height)
  return (
    <div role="img" aria-label={label} className="relative overflow-hidden bg-chart" style={{ height }}>
      <svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden className="absolute inset-0 size-full">
        <rect x="0" width="1" y={g.y(stop)} height={Math.max(0, 1 - g.y(stop))} fill="var(--color-under)" />
        {target !== null && <path d={`M0 ${g.y(target)}H1`} stroke="var(--color-ink)" strokeWidth="2" strokeDasharray="2 5" vectorEffect="non-scaling-stroke" />}
        {entry && <path d={`M0 ${g.y(entry)}H1`} stroke="var(--color-yard)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />}
        {g.candles.map((c, i) => {
          const color = c.rose ? 'var(--color-ahead)' : 'var(--color-behind)', x = c.x + c.w / 2
          // Two wicks, so that a hollow candle stays hollow.
          return <g key={i} stroke={color} strokeWidth="1.5"><path d={`M${x} ${c.high}V${c.top}M${x} ${c.bottom}V${c.low}`} vectorEffect="non-scaling-stroke" /><rect x={c.x} width={c.w} y={c.top} height={Math.max(c.bottom - c.top, 0.002)} fill={c.rose ? 'none' : color} vectorEffect="non-scaling-stroke" /></g>
        })}
        <path d={`M0 ${g.y(stop)}H1`} stroke="var(--color-ink)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
      {entry && <span aria-hidden className="absolute left-5 text-small" style={{ top: Math.max(0, at(entry) - LABEL) }}>Up to {price(entry)}</span>}
      {labels.map((l, i) => <span key={l.key} aria-hidden className={`absolute right-3 flex h-6 items-center text-small font-semibold whitespace-nowrap ${l.key === 'last' ? 'rounded-xl bg-ink px-2 text-on-ink' : ''}`} style={{ top: tops[i] }}>{l.text}</span>)}
    </div>
  )
}
