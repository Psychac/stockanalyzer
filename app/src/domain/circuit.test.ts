import { describe, expect, it } from 'vitest'
import { circuitLock, lockMark, lockWords } from './circuit'
import { leftOutWords, newGroup, runScanner, type ScannerConfig } from './scanner'
import type { Candle, CandleSet } from './types'

const bar = (i: number, c: number, h = c, l = c, closed = true): Candle => ({ t: Date.UTC(2026, 9, 1 + i), o: c, h, l, c, v: 100, closed })
const lock = (prev: number, c: number, h = c, l = c, closed = true) => circuitLock([bar(0, prev), bar(1, c, h, l, closed)])

describe('closing at a price limit', () => {
  it('finds each limit, up and down, allowing for the price step', () => {
    expect(lock(100, 105, 105, 99)).toEqual({ side: 'up', pct: 5 })
    expect(lock(100, 95, 101, 95)).toEqual({ side: 'down', pct: 5 })
    expect(lock(100, 102, 102, 100)).toEqual({ side: 'up', pct: 2 })
    expect(lock(100, 80, 100, 80)).toEqual({ side: 'down', pct: 20 })
    expect(lock(333.35, 366.65, 366.65, 340)).toEqual({ side: 'up', pct: 10 }) // the limit is 366.685, the step 0.05
    expect(lock(12_345, 12_962, 12_962, 12_400)).toEqual({ side: 'up', pct: 5 }) // the limit is 12,962.25, the step 1
  })
  it('knows shares that still move in steps of 5 paise', () => {
    expect(lock(114.8, 109.1, 113.65, 109.1)).toEqual({ side: 'down', pct: 5 }) // the limit is 109.06, or 109.10 in such steps
  })
  it('allows for a close that is an average of the last half hour', () => {
    expect(lock(77.29, 73.44, 78.07, 73.43)).toEqual({ side: 'down', pct: 5 }) // the limit is 73.4255
    expect(lock(100, 104.9, 105, 99)).toEqual({ side: 'up', pct: 5 })
    expect(lock(100, 104.85, 105, 99)).toBeNull()
  })
  it('is not fooled by a big move that did not end at the high or low, or that is no limit', () => {
    expect(lock(100, 105, 106, 99)).toBeNull()
    expect(lock(100, 104.9, 104.9, 99)).toBeNull()
    expect(lock(100, 107, 107, 99)).toBeNull()
    expect(lock(100, 100)).toBeNull()
    expect(lock(100, 33.1, 40, 33.1)).toBeNull() // a bonus issue the prices were not adjusted for
  })
  it('says nothing about very cheap shares, an unfinished day or a first day', () => {
    expect(lock(1, 1.02)).toBeNull()
    expect(lock(100, 105, 105, 99, false)).toBeNull()
    expect(circuitLock([bar(0, 100)])).toBeNull()
    expect(circuitLock([])).toBeNull()
  })
  it('puts it in words', () => {
    expect(lockMark({ side: 'up', pct: 5 })).toBe(' · At its upper limit')
    expect(lockMark(null)).toBe('')
    expect(lockWords({ side: 'down', pct: 10 })).toMatch(/lower limit for the day, 10% down.*even at your stop/)
  })
})

describe('scans', () => {
  const stock = (symbol: string, close: number): CandleSet => ({ instrument: { id: `NSE:${symbol}`, exchange: 'NSE', symbol, name: symbol, sector: 'Power', kind: 'equity' }, timeframe: '1D', candles: [bar(0, 100), bar(1, close, close, 99)], source: 'market', asOf: 0 })
  const scanner = (skipLocked?: boolean): ScannerConfig => ({
    id: 'user:x', name: 'x', description: '', version: 1, timeframe: '1D', requires: null, root: newGroup(),
    universe: { minPrice: null, maxPrice: null, minAvgTradedValueCr: null, sectors: [], skipLocked }, ranking: { trend: 1, relStrength: 1, volume: 1, momentum: 1 },
  })
  const all = [stock('FREE', 103), stock('STUCK', 105)]
  it('mark such a stock, and leave it out when asked to', () => {
    const run = runScanner(scanner(), all, null)
    expect(run.results.filter(r => r.matched).map(r => [r.symbol, r.lock?.side]).sort()).toEqual([['FREE', undefined], ['STUCK', 'up']])
    const strict = runScanner(scanner(true), all, null)
    expect(strict.results.filter(r => r.matched).map(r => r.symbol)).toEqual(['FREE'])
    expect(leftOutWords(strict.leftOut)).toBe('Left out: 1 at a price limit.')
  })
})
