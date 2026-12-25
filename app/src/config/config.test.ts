import { describe, expect, it } from 'vitest'
import { PRESETS, presetsWith } from '../domain/presets'
import { sortLevels } from '../indices'
import { DEFAULT_YAML } from './defaults'
import { DEFAULT_CONFIG } from './schema'
import { parseConfig, patchConfig } from './yaml'

const error = (yaml: string) => { const r = parseConfig(yaml); return r.ok ? null : r.error }

describe('config document', () => {
  it('says exactly what the built-in values say', () => {
    expect(parseConfig(DEFAULT_YAML)).toEqual({ ok: true, config: DEFAULT_CONFIG })
  })
  it('fills in what is left out', () => {
    expect(parseConfig('sizing:\n  riskPct: 2\n')).toEqual({ ok: true, config: { ...DEFAULT_CONFIG, sizing: { ...DEFAULT_CONFIG.sizing, riskPct: 2 } } })
  })
  it('names the line of a mistake', () => {
    expect(error('sizing:\n  riskPct: 1\n  rr1: [\n')).toMatch(/^Line \d+: /)
    expect(error('sizing:\n  capital: 5\n  riskPct: lots\n')).toMatch(/^Line 3: sizing\.riskPct: /)
    expect(error('sizing:\n  capitol: 5\n')).toMatch(/capitol/)
    expect(error('market:\n  admitTurnover: 1\n  keepTurnover: 2\n')).toBe('Line 3: market.keepTurnover: must not be above admitTurnover')
    expect(error('')).toBe('The config is empty.')
  })
  it('refuses an index listed twice', () => {
    expect(error('market:\n  indices:\n    - { id: "NSE:A", name: A, upstox: x }\n    - { id: "NSE:A", name: B, upstox: y }\n')).toMatch(/^Line 4: .*listed twice/)
  })
  it('keeps comments when one section is changed', () => {
    const next = patchConfig(DEFAULT_YAML, 'sizing', { capital: 900_000 })
    expect(next).toContain('capital: 900000 # rupees')
    expect(next.replace('900000', '500000')).toBe(DEFAULT_YAML)
  })
})

describe('config in use', () => {
  it('gives the built-in scanners their starting values, except where one sets its own', () => {
    const changed = presetsWith({ ...DEFAULT_CONFIG.scanners, minPrice: 100, minAvgTradedValueCr: 7 })
    expect(changed.every(s => s.universe.minPrice === 100)).toBe(true)
    const before = PRESETS.map(s => s.universe.minAvgTradedValueCr), after = changed.map(s => s.universe.minAvgTradedValueCr)
    expect(after).toEqual(before.map(v => (v === 5 ? 7 : v)))
    expect(before).toContain(10)
  })
  it('orders the indices as listed', () => {
    expect(sortLevels([{ id: 'NSE:A' }, { id: 'NSE:B' }, { id: 'NSE:C' }], [{ id: 'NSE:C' }, { id: 'NSE:A' }]).map(x => x.id)).toEqual(['NSE:C', 'NSE:A', 'NSE:B'])
  })
})
