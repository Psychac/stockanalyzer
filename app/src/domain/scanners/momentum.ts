import { f, r, root, universe, v, type Preset } from '../preset'

const preset: Preset = {
  id: 'preset:momentum', order: 30, name: 'Momentum leaders', version: 1, timeframe: '1D', universe, ranking: { trend: 2, relStrength: 4, volume: 1, momentum: 2 }, requires: null,
  description: 'Outperforming the benchmark over 3 months, positive trend and momentum.',
  root: root([
    r({ left: f('relStrength', { period: 63 }), op: 'atLeast', right: v(8) }),
    r({ left: f('close'), op: 'above', right: f('sma', { period: 50 }) }),
    r({ left: f('rsi', { period: 14 }), op: 'atLeast', right: v(55) }),
    r({ left: f('macdHist'), op: 'above', right: v(0) }),
    r({ left: f('relVolume', { period: 20 }), op: 'atLeast', right: v(0.8) }),
  ]),
}
export default preset
