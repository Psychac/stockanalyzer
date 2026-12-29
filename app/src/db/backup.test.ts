import { describe, expect, it } from 'vitest'
import { PRESETS } from '../domain/presets'
import { fieldOperand, newGroup, newRule } from '../domain/scanner'
import { parseBackup } from './backup'

const item = { instrumentId: 'NSE:RELIANCE', status: 'watching', note: 'n', addedAt: 1_790_000_000_000, source: 'Search' }
const settings = { capital: 500000, riskPct: 1, maxPositionPct: 25, rr1: 2, rr2: 3 }
const file = (over: object = {}) => JSON.parse(JSON.stringify({ app: 'stock-analyzer', schema: 1, exportedAt: 'x', scanners: [], shortlist: [item], settings, ...over })) as unknown

describe('parseBackup', () => {
  it('returns what a real export holds, unchanged', () => {
    const scanners = PRESETS.filter(p => !p.requires)
    expect(scanners.length).toBeGreaterThan(0)
    expect(parseBackup(file({ scanners }))).toEqual({ scanners: JSON.parse(JSON.stringify(scanners)), shortlist: [item], layouts: [], settings })
  })
  it('accepts a file with sections left out', () => {
    expect(parseBackup({ app: 'stock-analyzer', schema: 1 })).toEqual({ scanners: [], shortlist: [], layouts: [] })
  })
  it('leaves out a setting that no longer exists', () => {
    expect(parseBackup(file({ settings: { ...settings, roundTripCostPct: 0.3 } })).settings).toEqual(settings)
  })
  it('refuses other files and unknown versions', () => {
    for (const bad of [null, 'text', [], {}, { app: 'other', schema: 1 }]) expect(() => parseBackup(bad)).toThrow('Not an Advofin backup')
    expect(() => parseBackup(file({ schema: 2 }))).toThrow('Unsupported export version (2)')
    expect(() => parseBackup({ app: 'stock-analyzer' })).toThrow('Unsupported export version (undefined)')
  })
  it('refuses settings that would break position sizing', () => {
    expect(() => parseBackup(file({ settings: { ...settings, capital: 'x' } }))).toThrow('settings.capital')
    expect(() => parseBackup(file({ settings: { ...settings, riskPct: -1 } }))).toThrow('settings.riskPct')
    expect(() => parseBackup(file({ settings: { ...settings, maxPositionPct: 101 } }))).toThrow('settings.maxPositionPct')
  })
  it('refuses bad shortlist rows and names the row', () => {
    expect(() => parseBackup(file({ shortlist: [item, { ...item, status: 'bought' }] }))).toThrow('shortlist.1.status')
    expect(() => parseBackup(file({ shortlist: [{ ...item, instrumentId: 'RELIANCE' }] }))).toThrow('shortlist.0.instrumentId')
  })
  it('refuses a scanner with a field the app does not have', () => {
    const scanner = { ...PRESETS[0], id: 'mine', root: newGroup('ALL', [newRule({ left: fieldOperand('nope') })]) }
    expect(() => parseBackup(file({ scanners: [scanner] }))).toThrow('Unknown field "nope"')
  })
})
