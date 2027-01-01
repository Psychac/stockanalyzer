import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { PRESETS, presetsWith } from '../domain/presets'
import { sortLevels } from '../indices'
import { DEFAULT_YAML } from './defaults'
import { DEFAULT_CONFIG } from './schema'
import { NAMES, changesBetween } from './names'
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
  it('still reads a config that has a setting from before', () => {
    expect(parseConfig('sizing:\n  riskPct: 2\n  roundTripCostPct: 0.3\n')).toEqual(parseConfig('sizing:\n  riskPct: 2\n'))
    expect(error('sizing:\n  roundTripCostPct: 0.3\n  capital: x\n')).toMatch(/^Line 3: sizing\.capital: /)
  })
  it('drops MSCI from a saved copy of the old list of funds, and keeps a list of your own', () => {
    const others = (list: string) => { const r = parseConfig(`tax:\n  words:\n    other: [ ${list} ]\n    debt: [ gilt ]\n`); return r.ok && r.config.tax.words.other }
    expect(others('gold, silver, nasdaq, s&p 500, hang seng, fang, msci')).toEqual(DEFAULT_CONFIG.tax.words.other)
    expect(DEFAULT_CONFIG.tax.words.other).not.toContain('msci')
    expect(others('gold, msci')).toEqual(['gold', 'msci'])
  })
  it('gives a saved copy of the old list of what funds follow the new one, and keeps a list of your own', () => {
    // As it was built in on 31 Dec 2026, cut from that version of the file.
    const old = readFileSync(fileURLToPath(new URL('./follows-2026.yaml', import.meta.url)), 'utf8')
    const follows = (yaml: string) => { const r = parseConfig(yaml); return r.ok && r.config.funds.follows }
    expect(follows(old)).toEqual(DEFAULT_CONFIG.funds.follows)
    const own = follows(old.replace('"cpse"', '"cpse", "mine"'))
    expect(own).not.toEqual(DEFAULT_CONFIG.funds.follows)
    expect(own).toHaveLength(42)
  })
  it('refuses a broker without rates', () => {
    expect(error('charges:\n  broker: nobody\n')).toBe('Line 2: charges.broker: there are no rates for "nobody" under brokers')
  })
  it('refuses an index listed twice', () => {
    expect(error('market:\n  indices:\n    - { id: "NSE:A", name: A, upstox: x }\n    - { id: "NSE:A", name: B, upstox: y }\n')).toMatch(/^Line 4: .*listed twice/)
  })
  it('keeps comments when one section is changed', () => {
    const next = patchConfig(DEFAULT_YAML, 'sizing', { capital: 900_000 })
    expect(next).toContain('capital: 900000 # rupees')
    expect(next.replace('900000', '500000')).toBe(DEFAULT_YAML)
  })
  it('takes lists and groups, as the settings screen sends them', () => {
    const indices = [...DEFAULT_CONFIG.market.indices.slice(1), { id: 'NSE:NIFTYPHARMA', name: 'Nifty Pharma', upstox: 'NSE_INDEX|Nifty Pharma' }]
    const ranking = { trend: 5, relStrength: 0, volume: 1, momentum: 2 }
    const next = patchConfig(patchConfig(patchConfig(DEFAULT_YAML, 'market', { indices }), 'scanners', { ranking }), 'jobs', { nightly: [] })
    expect(parseConfig(next)).toEqual({ ok: true, config: { ...DEFAULT_CONFIG, jobs: { nightly: [] }, market: { ...DEFAULT_CONFIG.market, indices }, scanners: { ...DEFAULT_CONFIG.scanners, ranking } } })
  })
})

describe('what a save changed', () => {
  const { sizing, scanners, market } = DEFAULT_CONFIG
  it('names the values, also inside a group, and leaves out the rest', () => {
    expect(changesBetween(sizing, { ...sizing, riskPct: 2, capital: 600_000 })).toBe('Capital for trading 5,00,000 to 6,00,000; Risk per trade 1 to 2')
    expect(changesBetween(scanners, { ...scanners, ranking: { ...scanners.ranking, volume: 0 } })).toBe('Volume confirmation 2 to 0')
    expect(changesBetween(market, { indices: market.indices.slice(1) })).toBe('Indices')
    expect(changesBetween(scanners, { ...scanners, includeSme: true })).toBe('Include SME stocks off to on')
    expect(changesBetween(sizing, sizing)).toBe('')
  })
  it('has a name for every setting', () => {
    const names = Object.values(DEFAULT_CONFIG).flatMap(s => Object.keys(s)).filter(k => k !== 'ranking')
    expect(names.filter(k => !(k in NAMES))).toEqual([])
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

describe('the tax section', () => {
  it('can be changed in a config saved before it existed', () => {
    const yaml = patchConfig(patchConfig('sizing:\n  capital: 100000\n', 'tax', { kinds: { 'NSE:GOLDCASE': 'other' } }), 'tax', { slabPct: 20 })
    expect(parseConfig(yaml)).toMatchObject({ ok: true, config: { sizing: { capital: 100_000 }, tax: { slabPct: 20, longTermMonths: 12, kinds: { 'NSE:GOLDCASE': 'other' }, years: DEFAULT_CONFIG.tax.years } } })
  })
})
