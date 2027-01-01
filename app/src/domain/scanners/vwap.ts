import { f, r, root, v, type Preset } from '../preset.js'

const preset: Preset = {
  id: 'preset:vwap', order: 60, name: 'Intraday VWAP momentum', version: 1, timeframe: '15m', requires: 'intraday',
  description: 'Reclaims or holds above session VWAP with volume. Needs intraday candles (Breeze milestone).',
  root: root([
    r({ left: f('close'), op: 'above', right: f('vwap') }),
    r({ left: f('relVolume', { period: 20 }), op: 'atLeast', right: v(1.3) }),
    r({ left: f('rsi', { period: 14 }), op: 'atLeast', right: v(55) }),
  ]),
}
export default preset
