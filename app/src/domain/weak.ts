import type { PortfolioConfig } from '../config/schema.js'
import { sma } from './indicators/sma.js'
import { istDate } from './time.js'
import type { Candle } from './types.js'

/**
 * Whether the price of a long-term holding has been weak for long: below its slow average for many sessions in a row, and far under
 * its highest price of about a year. Both are needed, so a dip in a rising stock and a slow drift sideways are not called weak.
 */
export interface Trend {
  /** `below`: under the average, but not for long or not by enough. */
  state: 'weak' | 'below' | 'fine'
  /** Sessions in a row that closed below the average, up to the latest. */
  sessions: number
  /** The run goes back to the first average there is, so it may be longer. */
  orMore: boolean
  /** Percent under the highest price. */
  fallPct: number
  high: number
  /** The day of the latest close (YYYY-MM-DD). */
  asOf: string
}
/** `short`: too few prices. `jump`: only with prices that may not follow splits, a move so large in one day that it may be a split, which would make the fall a false one. */
export type NotJudged = { state: 'short'; needs: number } | { state: 'jump'; day: string; pct: number }

export type WeakRules = Pick<PortfolioConfig, 'weakAverage' | 'weakSessions' | 'weakFallPct' | 'weakHighSessions'> & { splitPct: number }

/** Only finished days count, so the answer does not flicker while the market is open. `adjusted`: the prices follow splits, so a large move is a real one. */
export function longTrend(candles: Candle[], cfg: WeakRules, adjusted: boolean): Trend | NotJudged {
  const bars = candles.filter(c => c.closed)
  const needs = cfg.weakAverage + cfg.weakSessions - 1
  if (bars.length < needs) return { state: 'short', needs }
  const used = bars.slice(-Math.max(needs, cfg.weakHighSessions))
  if (!adjusted) for (let i = used.length - 1; i > 0; i--) {
    const pct = (used[i].c / used[i - 1].c - 1) * 100
    if (Math.abs(pct) >= cfg.splitPct) return { state: 'jump', day: istDate(used[i].t), pct }
  }
  const average = sma(bars.map(c => c.c), cfg.weakAverage)
  let first = bars.length
  while (first > 0 && average[first - 1] !== null && bars[first - 1].c < average[first - 1]!) first--
  const sessions = bars.length - first
  const last = bars[bars.length - 1]
  const high = Math.max(...bars.slice(-cfg.weakHighSessions).map(c => c.h))
  const fallPct = ((high - last.c) / high) * 100
  return {
    state: !sessions ? 'fine' : sessions >= cfg.weakSessions && fallPct > cfg.weakFallPct ? 'weak' : 'below',
    sessions, orMore: sessions > 0 && first === cfg.weakAverage - 1, fallPct, high, asOf: istDate(last.t),
  }
}

/** The figures behind it, to follow the name of the stock. */
export function trendWords(t: Trend, cfg: WeakRules): string {
  const price = t.high.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return `has closed below its ${cfg.weakAverage}-day average for ${t.orMore ? 'at least ' : ''}${t.sessions} session${t.sessions === 1 ? '' : 's'}${t.sessions === 1 ? '' : ' in a row'}, and is ${t.fallPct.toFixed(1)}% under its highest price of the last ${cfg.weakHighSessions} sessions, ₹${price}`
}
