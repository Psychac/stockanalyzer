import { f, r, ranking, root, universe, v, type Preset } from '../preset'

const preset: Preset = {
  id: 'preset:positional', order: 50, name: 'Positional trend', version: 1, timeframe: '1D', universe: { ...universe, minAvgTradedValueCr: 10 }, ranking, requires: null,
  description: 'Full moving-average alignment with controlled volatility and strong liquidity.',
  root: root([
    r({ left: f('close'), op: 'above', right: f('sma', { period: 50 }) }),
    r({ left: f('sma', { period: 50 }), op: 'above', right: f('sma', { period: 200 }) }),
    r({ left: f('ema', { period: 20 }), op: 'above', right: f('sma', { period: 50 }) }),
    r({ left: f('relStrength', { period: 63 }), op: 'atLeast', right: v(0) }),
    r({ left: f('atrPct', { period: 14 }), op: 'atMost', right: v(3.5) }),
  ]),
}
export default preset
