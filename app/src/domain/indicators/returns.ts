import { period, type Indicator } from '../indicator.js'
import type { Series } from '../types.js'

/** Percentage return over `period` bars. */
export function pctReturn(closes: number[], period: number): Series {
  return closes.map((c, i) => (i >= period && closes[i - period] > 0 ? (c / closes[i - period] - 1) * 100 : null))
}

const indicator: Indicator = {
  id: 'returns', order: 15,
  fields: [
    { id: 'pctChange', label: '% change over N bars', group: 'Price & volume', unit: 'percent', params: [period(1, 1)], compute: (c, p) => pctReturn(c.closes, p.period) },
    {
      id: 'relStrength', label: 'Return vs benchmark (pp)', group: 'Relative', unit: 'percent', params: [period(63, 5)],
      compute: (c, p) => {
        if (!c.benchmarkCloses) return c.closes.map(() => null)
        const own = pctReturn(c.closes, p.period)
        const bench = pctReturn(c.benchmarkCloses, p.period)
        return own.map((v, i) => (v !== null && bench[i] !== null ? v - (bench[i] as number) : null))
      },
    },
  ],
}
export default indicator
