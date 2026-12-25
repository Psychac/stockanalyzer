import { newGroup, type Node, type ScannerConfig } from './scanner'

/** A built-in scanner. Each file in `scanners/` default-exports one; its fixed `preset:` id lets saved runs find it again. */
export interface Preset extends ScannerConfig { order?: number }

/** Shared starting points for the built-in scanners. */
export const universe = { minPrice: 50, maxPrice: null, minAvgTradedValueCr: 5, sectors: [] as string[] }
export const ranking = { trend: 3, relStrength: 2, volume: 2, momentum: 1 }

export const root = (children: Node[]) => newGroup('ALL', children)
export { fieldOperand as f, newGroup, newRule as r, valueOperand as v } from './scanner'
