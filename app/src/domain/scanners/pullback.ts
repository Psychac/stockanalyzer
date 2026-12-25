import { f, newGroup, r, root, universe, v, type Preset } from '../preset'

const preset: Preset = {
  id: 'preset:pullback', order: 20, name: 'Trend pullback', version: 1, timeframe: '1D', universe, ranking: { trend: 3, relStrength: 1, volume: 1, momentum: 2 }, requires: null,
  description: 'Uptrend intact, price resting near the 20 EMA with momentum turning back up.',
  root: root([
    r({ left: f('sma', { period: 50 }), op: 'above', right: f('sma', { period: 200 }) }),
    r({ left: f('close'), op: 'above', right: f('sma', { period: 50 }) }),
    r({ left: f('close'), op: 'withinPct', pct: 2.5, right: f('ema', { period: 20 }) }),
    newGroup('ANY', [
      r({ left: f('rsi', { period: 14 }), op: 'crossesAbove', right: v(40) }),
      r({ left: f('macdHist'), op: 'above', right: v(0) }),
    ]),
    r({ left: f('rsi', { period: 14 }), op: 'below', right: v(65) }),
  ]),
}
export default preset
