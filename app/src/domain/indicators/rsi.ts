import { period, type Indicator } from '../indicator.js'
import type { Series } from '../types.js'

const nulls = (n: number): Series => new Array(n).fill(null)

/** Wilder's RSI. First value at index `period`. */
export function rsi(closes: number[], period = 14): Series {
  const out = nulls(closes.length)
  if (closes.length <= period) return out
  let gain = 0
  let loss = 0
  for (let i = 1; i <= period; i++) {
    const d = closes[i] - closes[i - 1]
    if (d >= 0) gain += d; else loss -= d
  }
  gain /= period
  loss /= period
  const val = () => (loss === 0 ? (gain === 0 ? 50 : 100) : 100 - 100 / (1 + gain / loss))
  out[period] = val()
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1]
    gain = (gain * (period - 1) + Math.max(d, 0)) / period
    loss = (loss * (period - 1) + Math.max(-d, 0)) / period
    out[i] = val()
  }
  return out
}

const indicator: Indicator = {
  id: 'rsi', order: 60,
  fields: [{ id: 'rsi', label: 'RSI', group: 'Momentum', unit: 'oscillator', params: [period(14)], compute: (c, p) => rsi(c.closes, p.period) }],
  studies: [{
    id: 'rsi', label: 'RSI', about: 'How strong the rises were against the falls, from 0 to 100. Above 70 is often called overbought, below 30 oversold.', pane: 'own',
    params: [period(14)], warmup: p => p.period, levels: [30, 70], plots: [{ type: 'line', field: 'rsi', color: 'sky', valueLabel: true }],
  }],
}
export default indicator
