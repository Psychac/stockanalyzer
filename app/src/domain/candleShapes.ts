import type { Candle } from './types.js'

/** The simple chart of a page: candles with the prices you act on. Shares of the height and width, from 0 to 1. No colours here. */
export interface CandleShapes {
  candles: { x: number; w: number; high: number; low: number; top: number; bottom: number; rose: boolean }[]
  /** Where a price lies, from the top. */
  y: (price: number) => number
}
/** `levels`: prices that have to be in view. `room`: the part on the right kept free for the last price. */
export function candleShapes(candles: readonly Candle[], levels: readonly number[], room = 0): CandleShapes | null {
  if (candles.length < 2) return null
  const all = [...candles.flatMap(c => [c.h, c.l]), ...levels]
  const low = Math.min(...all), high = Math.max(...all)
  if (!Number.isFinite(low) || !Number.isFinite(high)) return null
  const pad = (high - low || high * 0.01 || 1) * 0.12
  const top = high + pad, span = high - low + 2 * pad
  const y = (price: number) => (top - price) / span
  const step = (1 - room) / candles.length
  return { y, candles: candles.map((c, i) => ({ x: step * i + step * 0.15, w: step * 0.7, high: y(c.h), low: y(c.l), top: y(Math.max(c.o, c.c)), bottom: y(Math.min(c.o, c.c)), rose: c.c >= c.o })) }
}
/** Labels as tall as `tall` that must not cover each other: each keeps its order and moves down or up just enough. All in the same units, `size` the height. */
export function spread(tops: readonly number[], tall: number, size: number): number[] {
  const order = tops.map((t, i) => ({ t, i })).sort((a, b) => a.t - b.t)
  for (let n = 0; n < order.length; n++) order[n].t = Math.max(order[n].t, n ? order[n - 1].t + tall : 0)
  for (let n = order.length - 1; n >= 0; n--) order[n].t = Math.min(order[n].t, n < order.length - 1 ? order[n + 1].t - tall : size - tall)
  const out = [...tops]
  for (const { t, i } of order) out[i] = t
  return out
}
