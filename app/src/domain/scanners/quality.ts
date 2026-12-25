import { ranking, root, universe, type Preset } from '../preset'

const preset: Preset = {
  id: 'preset:quality', order: 70, name: 'Quality at a reasonable price', version: 1, timeframe: '1D', universe, ranking, requires: 'fundamentals',
  description: 'Profitability, debt and valuation filters. Needs a fundamentals source and is not simulated from prices.',
  root: root([]),
}
export default preset
