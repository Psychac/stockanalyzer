import { newGroup, type Node, type ScannerConfig } from './scanner.js'

/**
 * A built-in scanner. Each file in `scanners/` default-exports one; its fixed `preset:` id lets saved runs find it again. Whatever
 * it leaves out of `universe` and `ranking` comes from the `scanners` section of the config.
 */
export interface Preset extends Omit<ScannerConfig, 'universe' | 'ranking'> {
  order?: number
  universe?: Partial<ScannerConfig['universe']>
  ranking?: ScannerConfig['ranking']
}

export const root = (children: Node[]) => newGroup('ALL', children)
export { fieldOperand as f, newGroup, newRule as r, valueOperand as v } from './scanner.js'
