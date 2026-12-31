import { period, type Indicator } from '../indicator.js'
import type { Candle, Series } from '../types.js'

const nulls = (n: number): Series => new Array(n).fill(null)

/** Wilder's ATR. First value at index `period`. */
export function atr(candles: Candle[], period = 14): Series {
  const out = nulls(candles.length)
  if (candles.length <= period) return out
  const tr = (i: number) => {
    const c = candles[i]
    const pc = candles[i - 1].c
    return Math.max(c.h - c.l, Math.abs(c.h - pc), Math.abs(c.l - pc))
  }
  let a = 0
  for (let i = 1; i <= period; i++) a += tr(i)
  a /= period
  out[period] = a
  for (let i = period + 1; i < candles.length; i++) {
    a = (a * (period - 1) + tr(i)) / period
    out[i] = a
  }
  return out
}

const indicator: Indicator = {
  id: 'atr', order: 80,
  fields: [
    { id: 'atr', label: 'ATR', group: 'Volatility', unit: 'price', params: [period(14)], compute: (c, p) => atr(c.candles, p.period) },
    { id: 'atrPct', label: 'ATR % of close', group: 'Volatility', unit: 'percent', params: [period(14)], compute: (c, p) => atr(c.candles, p.period).map((a, i) => (a !== null ? (a / c.closes[i]) * 100 : null)) },
  ],
  studies: [{
    id: 'atr', label: 'ATR', about: 'Average true range: how far the price usually moves in one bar, in rupees.', pane: 'own',
    params: [period(14)], warmup: p => p.period, plots: [{ type: 'line', field: 'atr', color: 'amber', valueLabel: true }],
  }],
}
export default indicator
