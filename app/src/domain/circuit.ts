import type { Candle } from './types.js'

/**
 * Did the last day end stuck at its price limit? The daily files do not give a stock's limit, so this is worked out: the high (or
 * low) of the day is exactly the price one of the exchanges' limits gives, and it closed there. A stock can end there by chance, so
 * what is shown says "looks". Compared with NSE's own list of 30 Dec 2026 in api/_lib/data/limits.test.ts.
 */
export interface Lock { side: 'up' | 'down'; pct: number }

/** The limits the exchanges set, in percent of the previous close. */
const LIMITS = [2, 5, 10, 20]

/** The smallest price step, in paise, by price in rupees (NSE circular CMTR67133, from 15 Apr 2025). */
const STEPS: [below: number, paise: number][] = [[250, 1], [1000, 5], [5000, 10], [10_000, 50], [20_000, 100], [Infinity, 500]]
export const stepAt = (paise: number) => STEPS.find(([below]) => paise / 100 < below)![1]

/** Some shares, mostly SME and closely watched ones, still move in steps of 5 paise at any price. */
const WIDE_STEP = 5
/** The published close is an average of the last half hour, so it can be this far off a limit reached in that time, in percent. */
const NEAR = 0.1

/** Moves of fewer steps than this say nothing: on a share of a few rupees one ordinary step can equal a limit. */
const MIN_STEPS = 4

export function circuitLock(candles: Candle[]): Lock | null {
  const last = candles[candles.length - 1], before = candles[candles.length - 2]
  if (!last?.closed || !before) return null
  const [close, high, low, prev] = [last.c, last.h, last.l, before.c].map(x => Math.round(x * 100))
  if (close === prev) return null
  const side = close > prev ? 'up' : 'down'
  const end = side === 'up' ? high : low
  if (Math.abs(close - end) * 100 > prev * NEAR) return null
  const steps = new Set([stepAt(prev), Math.max(WIDE_STEP, stepAt(prev))])
  for (const pct of LIMITS) for (const step of steps) {
    // A limit that falls between two steps is moved to the one nearer to the previous close.
    const limit = side === 'up' ? Math.floor((prev * (100 + pct)) / (100 * step)) * step : Math.ceil((prev * (100 - pct)) / (100 * step)) * step
    if (end === limit && Math.abs(end - prev) >= MIN_STEPS * step) return { side, pct }
  }
  return null
}

export const lockMark = (l: Lock | null | undefined) => (l ? ` · At its ${l.side === 'up' ? 'upper' : 'lower'} limit` : '')

/** What it means for someone about to trade. */
export const lockWords = ({ side, pct }: Lock) =>
  side === 'up'
    ? `It looks to have closed at its upper limit for the day, ${pct}% up. There may be no sellers at that price, so an order to buy may not go through.`
    : `It looks to have closed at its lower limit for the day, ${pct}% down. There may be no buyers at that price, so you may not be able to sell, even at your stop.`
