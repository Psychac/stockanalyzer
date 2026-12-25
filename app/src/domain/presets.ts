import { registry } from '../../api/_lib/registry'
import type { Preset } from './preset'
import { newGroup, newRule, type Node, type ScannerConfig } from './scanner'
import entries from './scanners/index'

/** The built-in scanners. `order` is dropped so it cannot end up in a copy or a backup. */
export const PRESETS: ScannerConfig[] = registry<Preset>('scanner', entries).list.map(({ order: _order, ...scanner }) => scanner)

export const isPreset = (id: string) => id.startsWith('preset:')

export const REQUIRES_LABEL = { intraday: 'Needs intraday data', fundamentals: 'Needs fundamentals data' } as const

/** Deep-copy a config into a personal, editable scanner. */
export function duplicateScanner(src: ScannerConfig, name = `${src.name} (copy)`): ScannerConfig {
  const reId = (n: Node): Node => (n.type === 'rule' ? { ...JSON.parse(JSON.stringify(n)), id: newRule().id } : { ...n, id: newGroup().id, children: n.children.map(reId) })
  return {
    ...JSON.parse(JSON.stringify(src)), id: `user:${newGroup().id}`, name, version: 1,
    root: reId(src.root) as ScannerConfig['root'], requires: src.requires,
  }
}

export function blankScanner(): ScannerConfig {
  return {
    id: `user:${newGroup().id}`, name: 'My scanner', description: '', version: 1, timeframe: '1D', requires: null,
    universe: { minPrice: null, maxPrice: null, minAvgTradedValueCr: null, sectors: [] },
    ranking: { trend: 2, relStrength: 2, volume: 2, momentum: 2 },
    root: newGroup('ALL', [newRule()]),
  }
}
