import { f, r, root, universe, v, type Preset } from '../preset'

const preset: Preset = {
  id: 'preset:breakout', order: 10, name: 'Breakout hunter', version: 1, timeframe: '1D', universe, ranking: { trend: 2, relStrength: 2, volume: 3, momentum: 1 }, requires: null,
  description: 'Close above the prior 20-day high on strong volume, inside an established uptrend.',
  root: root([
    r({ left: f('close'), op: 'above', right: f('highest', { period: 20 }) }),
    r({ left: f('relVolume', { period: 20 }), op: 'atLeast', right: v(1.5) }),
    r({ left: f('close'), op: 'above', right: f('sma', { period: 50 }) }),
    r({ left: f('sma', { period: 50 }), op: 'above', right: f('sma', { period: 200 }) }),
  ]),
}
export default preset
