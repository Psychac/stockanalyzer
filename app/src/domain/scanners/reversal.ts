import { f, r, root, universe, v, type Preset } from '../preset'

const preset: Preset = {
  id: 'preset:reversal', order: 40, name: 'Reversal candidates', version: 1, timeframe: '1D', universe, ranking: { trend: 1, relStrength: 1, volume: 2, momentum: 3 }, requires: null,
  description: 'Oversold, then a confirmed turn. Early and lower-conviction: treat as a watchlist, not a setup.',
  root: root([
    r({ left: f('close'), op: 'below', right: f('sma', { period: 50 }) }),
    r({ left: f('rsi', { period: 14 }), op: 'crossesAbove', right: v(35) }),
    r({ left: f('close'), op: 'above', right: f('prevClose') }),
    r({ left: f('relVolume', { period: 20 }), op: 'atLeast', right: v(1.1) }),
  ]),
}
export default preset
