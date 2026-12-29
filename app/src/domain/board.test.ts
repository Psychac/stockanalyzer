import { describe, expect, it } from 'vitest'
import { boardWords, marks } from './board'
import { runScanner, scanStock, leftOutWords, newGroup, type ScannerConfig } from './scanner'
import { sizePosition } from './trade'
import { UNCLASSIFIED, type Candle, type CandleSet, type Instrument } from './types'

const candles: Candle[] = [10, 11, 12].map((c, i) => ({ t: Date.UTC(2026, 9, 1 + i), o: c, h: c, l: c, c, v: 100, closed: true }))
const stock = (symbol: string, over: Partial<Instrument> = {}): CandleSet => ({ instrument: { id: `NSE:${symbol}`, exchange: 'NSE', symbol, name: symbol, sector: 'Power', kind: 'equity', ...over }, timeframe: '1D', candles, source: 'market', asOf: 0 })
const scanner = (universe: Partial<ScannerConfig['universe']> = {}): ScannerConfig => ({
  id: 'user:x', name: 'x', description: '', version: 1, timeframe: '1D', requires: null, root: newGroup(),
  universe: { minPrice: null, maxPrice: null, minAvgTradedValueCr: null, sectors: [], ...universe }, ranking: { trend: 1, relStrength: 1, volume: 1, momentum: 1 },
})

describe('SME and trade-for-trade stocks', () => {
  const all = [stock('MAIN'), stock('SMALL', { board: 'S' }), stock('T', { board: 'T' }), stock('BOTH', { board: 'ST' })]
  const matched = (u?: Partial<ScannerConfig['universe']>) => runScanner(scanner(u), all, null).results.filter(r => r.matched).map(r => r.symbol).sort()
  it('leaves SME out of a scan unless asked for, and trade-for-trade only when asked to', () => {
    expect(matched()).toEqual(['MAIN', 'T'])
    expect(matched({ includeSme: true })).toEqual(['BOTH', 'MAIN', 'SMALL', 'T'])
    expect(matched({ includeSme: true, skipT2t: true })).toEqual(['MAIN', 'SMALL'])
    expect(scanStock(scanner(), all[1], null)).toMatchObject({ matched: false, excludedBy: 'SME stock', board: 'S' })
  })
  it('says how many stocks were left out for something other than the price', () => {
    const run = runScanner(scanner({ sectors: ['Power'] }), [...all, stock('X', { sector: UNCLASSIFIED }), stock('Y', { sector: 'Metals' })], null)
    expect(run.leftOut).toEqual({ sme: 2, sector: 1 })
    expect(leftOutWords(run.leftOut)).toBe('Left out: 1 whose sector is not known, 2 SME.')
    expect(leftOutWords({})).toBeNull()
    expect(leftOutWords(undefined)).toBeNull()
  })
  it('does not count a stock that the price would have left out anyway', () => {
    expect(runScanner(scanner({ minPrice: 50 }), all, null).leftOut).toEqual({})
  })
  it('explains the marks', () => {
    expect(marks('BSE:1', 'ST')).toBe(' · BSE · SME · T2T')
    expect(marks('NSE:A')).toBe('')
    expect(boardWords('S', 1200)[0]).toContain('lots of 1,200 shares')
    expect(boardWords('ST')).toHaveLength(2)
    expect(boardWords(undefined)).toEqual([])
  })
})

describe('sizing in lots', () => {
  const base = { capital: 500_000, riskPct: 1, entry: 100, stop: 95, maxPositionPct: 100, roundTripCostPct: 0.3 }
  it('rounds down to whole lots', () => {
    expect(sizePosition({ ...base, lot: 300 })).toMatchObject({ shares: 900, plannedRisk: 4500 })
  })
  it('buys nothing when one lot is already too much', () => {
    expect(sizePosition({ ...base, lot: 1200 })).toMatchObject({ shares: 0, capitalNeeded: 0 })
  })
})
