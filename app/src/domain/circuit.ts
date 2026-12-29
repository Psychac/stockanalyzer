import type { Candle } from './types'

/**
 * Did the last day end stuck at its price limit? The daily files do not give a stock's limit, so this is worked out: it closed at
 * the high (or low) of the day, and that price is a step or less from one of the limits the exchanges use. A stock can end there
 * by chance, so what is shown says "looks".
 */
export interface Lock { side: 'up' | 'down'; pct: number }

/** The limits the exchanges set, in percent of the previous close. */
const LIMITS = [2, 5, 10, 20]

/** The smallest price step, in paise, by price in rupees (NSE circular CMTR67133, from 15 Apr 2025). */
const STEPS: [below: number, paise: number][] = [[250, 1], [1000, 5], [5000, 10], [10_000, 50], [20_000, 100], [Infinity, 500]]
export const stepAt = (paise: number) => STEPS.find(([below]) => paise / 100 < below)![1]

/** Moves of fewer steps than this say nothing: on a share of a few rupees one ordinary step can equal a limit. */
const MIN_STEPS = 4

export function circuitLock(candles: Candle[]): Lock | null {
  const last = candles[candles.length - 1], before = candles[candles.length - 2]
  if (!last?.closed || !before) return null
  const [close, high, low, prev] = [last.c, last.h, last.l, before.c].map(x => Math.round(x * 100))
  const side = close > prev && close === high ? 'up' : close < prev && close === low ? 'down' : null
  if (!side) return null
  const step = stepAt(close)
  const move = Math.abs(close - prev)
  if (move < MIN_STEPS * step) return null
  const pct = LIMITS.find(p => Math.abs(move - (prev * p) / 100) <= step)
  return pct ? { side, pct } : null
}

export const lockMark = (l: Lock | null | undefined) => (l ? ` · At its ${l.side === 'up' ? 'upper' : 'lower'} limit` : '')

/** What it means for someone about to trade. */
export const lockWords = ({ side, pct }: Lock) =>
  side === 'up'
    ? `It looks to have closed at its upper limit for the day, ${pct}% up. There may be no sellers at that price, so an order to buy may not go through.`
    : `It looks to have closed at its lower limit for the day, ${pct}% down. There may be no buyers at that price, so you may not be able to sell, even at your stop.`
