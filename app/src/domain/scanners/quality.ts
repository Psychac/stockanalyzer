import { root, type Preset } from '../preset.js'

const preset: Preset = {
  id: 'preset:quality', order: 70, name: 'Quality at a reasonable price', version: 1, timeframe: '1D', requires: 'fundamentals',
  description: 'Profitability, debt and valuation filters. Needs a fundamentals source and is not simulated from prices.',
  root: root([]),
}
export default preset
