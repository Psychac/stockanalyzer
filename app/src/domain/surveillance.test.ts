import { describe, expect, it } from 'vitest'
import { leftOutWords, newGroup, runScanner, type ScannerConfig } from './scanner'
import { watchMark, watchOf, watchWords, type Surveillance, type Watch } from './surveillance'
import type { Candle, CandleSet } from './types'

const list: Surveillance = { date: '2026-12-24', nse: { A: '', B: 'L1 E2' }, isin: { INE1: 'G0' } }

describe('surveillance status', () => {
  it('goes by symbol on NSE and by ISIN on BSE, and is unknown for what is not on the list', () => {
    expect([watchOf(list, 'NSE:A'), watchOf(list, 'NSE:B'), watchOf(list, 'NSE:NEW')]).toEqual(['', 'L1 E2', null])
    expect([watchOf(list, 'BSE:500001', 'INE1'), watchOf(list, 'BSE:500002', 'INE2'), watchOf(list, 'BSE:500003')]).toEqual(['G0', null, null])
  })
  it('is explained with its stage and the day of the list', () => {
    expect(watchMark('L1 S1 E2')).toBe(' · ASM, ESM')
    expect([watchMark(''), watchMark(null), watchMark(undefined)]).toEqual(['', '', ''])
    expect(watchWords('G0', '24 Dec')).toContain('graded surveillance (GSM), stage 0, on the list of 24 Dec')
    expect(watchWords(null, '24 Dec')).toContain('not known')
    expect(watchWords('', '24 Dec')).toBeNull()
  })
})

describe('scans', () => {
  const candles: Candle[] = [10, 11, 12].map((c, i) => ({ t: Date.UTC(2026, 9, 1 + i), o: c, h: c + 1, l: c, c, v: 100, closed: true }))
  const stock = (symbol: string, watch?: Watch): CandleSet => ({ instrument: { id: `NSE:${symbol}`, exchange: 'NSE', symbol, name: symbol, sector: 'Power', kind: 'equity', watch }, timeframe: '1D', candles, source: 'market', asOf: 0 })
  const run = (u: Partial<ScannerConfig['universe']> = {}) => runScanner({
    id: 'user:x', name: 'x', description: '', version: 1, timeframe: '1D', requires: null, root: newGroup(),
    universe: { minPrice: null, maxPrice: null, minAvgTradedValueCr: null, sectors: [], ...u }, ranking: { trend: 1, relStrength: 1, volume: 1, momentum: 1 },
  }, [stock('CLEAR', ''), stock('ASM', 'L1'), stock('UNKNOWN', null), stock('NOLIST')], null)
  const matched = (u?: Partial<ScannerConfig['universe']>) => run(u).results.filter(r => r.matched).map(r => r.symbol).sort()

  it('leave out what is watched or not known unless asked for, but nothing when there was no list', () => {
    expect(matched()).toEqual(['CLEAR', 'NOLIST'])
    expect(matched({ includeWatched: true })).toEqual(['ASM', 'CLEAR', 'NOLIST'])
    expect(matched({ includeUnchecked: true })).toEqual(['CLEAR', 'NOLIST', 'UNKNOWN'])
    expect(leftOutWords(run().leftOut)).toBe('Left out: 1 under surveillance, 1 whose surveillance status is not known.')
  })
})
