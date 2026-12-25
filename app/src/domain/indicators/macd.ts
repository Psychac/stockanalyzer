import type { Indicator } from '../indicator'
import type { Series } from '../types'
import { ema } from './ema'

export interface MacdResult { macd: Series; signal: Series; hist: Series }

export function macd(closes: number[], fast = 12, slow = 26, signalP = 9): MacdResult {
  const f = ema(closes, fast)
  const s = ema(closes, slow)
  const line: Series = closes.map((_, i) => (f[i] !== null && s[i] !== null ? (f[i] as number) - (s[i] as number) : null))
  const signal = ema(line, signalP)
  const hist: Series = line.map((m, i) => (m !== null && signal[i] !== null ? m - (signal[i] as number) : null))
  return { macd: line, signal, hist }
}

const indicator: Indicator = {
  id: 'macd', order: 70,
  fields: [
    { id: 'macd', label: 'MACD line', group: 'Momentum', unit: 'macd', params: [], compute: c => macd(c.closes).macd },
    { id: 'macdSignal', label: 'MACD signal', group: 'Momentum', unit: 'macd', params: [], compute: c => macd(c.closes).signal },
    { id: 'macdHist', label: 'MACD histogram', group: 'Momentum', unit: 'macd', params: [], compute: c => macd(c.closes).hist },
  ],
  studies: [{
    id: 'macd', label: 'MACD', pane: 'own',
    plots: [
      { type: 'histogram', field: 'macdHist', colorBy: 'sign', title: 'MACD' },
      { type: 'line', field: 'macd', color: 'sky', width: 1 },
      { type: 'line', field: 'macdSignal', color: 'amber', width: 1 },
    ],
  }],
}
export default indicator
