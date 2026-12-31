import type { Indicator, ParamDef } from '../indicator.js'
import type { Series } from '../types.js'
import { ema } from './ema.js'

export interface MacdResult { macd: Series; signal: Series; hist: Series }

export function macd(closes: number[], fast = 12, slow = 26, signalP = 9): MacdResult {
  const f = ema(closes, fast)
  const s = ema(closes, slow)
  const line: Series = closes.map((_, i) => (f[i] !== null && s[i] !== null ? (f[i] as number) - (s[i] as number) : null))
  const signal = ema(line, signalP)
  const hist: Series = line.map((m, i) => (m !== null && signal[i] !== null ? m - (signal[i] as number) : null))
  return { macd: line, signal, hist }
}

const params: ParamDef[] = [
  { name: 'fast', label: 'Fast', default: 12, min: 2, max: 100 },
  { name: 'slow', label: 'Slow', default: 26, min: 3, max: 200 },
  { name: 'signal', label: 'Signal', default: 9, min: 2, max: 100 },
]
const of = (closes: number[], p: Record<string, number>) => macd(closes, p.fast, p.slow, p.signal)

const indicator: Indicator = {
  id: 'macd', order: 70,
  fields: [
    { id: 'macd', label: 'MACD line', group: 'Momentum', unit: 'macd', params, compute: (c, p) => of(c.closes, p).macd },
    { id: 'macdSignal', label: 'MACD signal', group: 'Momentum', unit: 'macd', params, compute: (c, p) => of(c.closes, p).signal },
    { id: 'macdHist', label: 'MACD histogram', group: 'Momentum', unit: 'macd', params, compute: (c, p) => of(c.closes, p).hist },
  ],
  studies: [{
    id: 'macd', label: 'MACD', about: 'The gap between a fast and a slow average, a signal line that follows it, and bars for the difference between the two.', pane: 'own',
    params, check: p => (p.fast < p.slow ? null : 'Fast must be smaller than Slow.'), warmup: p => p.slow + p.signal - 2,
    plots: [
      { type: 'histogram', field: 'macdHist', colorBy: 'sign' },
      { type: 'line', field: 'macd', color: 'sky', width: 1 },
      { type: 'line', field: 'macdSignal', color: 'amber', width: 1 },
    ],
  }],
}
export default indicator
