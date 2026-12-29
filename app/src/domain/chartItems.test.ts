import { describe, expect, it } from 'vitest'
import { defaultItems, defaultParams, freeColor, fromSwitches, itemLabel, newItem, paramProblem, plotSeries, readItems, whyNot, type ChartItem } from './chartItems'
import { STUDIES } from './fields'
import { PLOT_COLORS } from './indicator'
import { band } from './indicators/bollinger'
import { supertrend } from './indicators/supertrend'
import { fieldOperand, makeContext, operandLabel } from './scanner'
import type { Candle, CandleSet, Timeframe } from './types'

const bars = (n: number): Candle[] => Array.from({ length: n }, (_, i) => {
  const c = 100 + 10 * Math.sin(i / 5) + i / 10
  return { t: Date.UTC(2025, 0, 1) + i * 60_000, o: c - 1, h: c + 2, l: c - 2, c, v: 1000 + i, d: 40 + (i % 7), closed: true }
})
const set = (candles: Candle[], timeframe: Timeframe = '1D', kind: 'equity' | 'index' = 'equity'): CandleSet =>
  ({ instrument: { id: 'NSE:T', exchange: 'NSE', symbol: 'T', name: 'T', sector: '', kind }, timeframe, candles, source: 'market', asOf: 0 })
const sma = (period: number, color: ChartItem['color'] = 'amber'): ChartItem => ({ study: 'sma', params: { period }, color })

describe('Bollinger bands', () => {
  it('are the average plus and minus the deviations', () => {
    // Mean 5 and standard deviation 2, the textbook example.
    const closes = [2, 4, 4, 4, 5, 5, 7, 9]
    expect(band(closes, 8, 2).at(-1)).toBeCloseTo(9, 10)
    expect(band(closes, 8, -2).at(-1)).toBeCloseTo(1, 10)
    expect(band(closes, 8, 2).slice(0, 7)).toEqual(new Array(7).fill(null))
  })
})

describe('Supertrend', () => {
  it('trails the price, never backs away, and changes side on a close across it', () => {
    // Every bar is 2 high and closes in its middle. Period 1, so the ATR is that bar's own true range; multiplier 1.
    const c = [10, 10, 14, 15, 14, 9].map((x, i): Candle => ({ t: i, o: x, h: x + 1, l: x - 1, c: x, v: 1, closed: true }))
    // True ranges from the second bar: 2, 5, 2, 2, 6.
    // 1: upper 12, lower 8, starts above. 2: the close of 14 is above 12, so it goes under: 14 - 5 = 9.
    // 3: 15 - 2 = 13. 4: 14 - 2 = 12 would back away, so 13 stays. 5: a close of 9 is below 13, so it goes above: 9 + 6 = 15.
    expect(supertrend(c, 1, 1)).toEqual([null, 12, 9, 13, 13, 15])
  })
})

describe('every study', () => {
  it('has its first full set of values exactly after the warm-up it declares', () => {
    for (const s of STUDIES.list) {
      const item: ChartItem = { study: s.id, params: defaultParams(s), color: 'amber' }
      const ctx = makeContext(set(bars(300), '15m'), null)
      const first = Math.max(...s.plots.map(p => plotSeries(ctx, item, p).findIndex(v => v !== null)))
      expect(first, s.id).toBe(s.warmup(item.params))
    }
  })
  it('starts from parameters it accepts', () => {
    for (const s of STUDIES.list) expect(paramProblem(s, defaultParams(s)), s.id).toBeNull()
    for (const i of defaultItems()) expect(paramProblem(STUDIES.get(i.study)!, i.params)).toBeNull()
  })
})

describe('parameters', () => {
  it('are checked against their limits and each other', () => {
    const problem = (id: string, p: Record<string, number>) => paramProblem(STUDIES.get(id)!, p)
    expect(problem('sma', { period: 1 })).toBe('Period must be from 2 to 400.')
    expect(problem('sma', { period: NaN })).toMatch(/from 2 to 400/)
    expect(problem('sma', { period: 20.5 })).toMatch(/whole number/)
    expect(problem('bollinger', { period: 20, deviations: 2.5 })).toBeNull()
    expect(problem('macd', { fast: 26, slow: 12, signal: 9 })).toMatch(/smaller/)
  })
  it('reach the plots', () => {
    const ctx = makeContext(set(bars(60)), null)
    const at = (period: number) => plotSeries(ctx, sma(period), STUDIES.get('sma')!.plots[0]).findIndex(v => v !== null)
    expect([at(5), at(30)]).toEqual([4, 29])
  })
  it('leave the names of the usual MACD fields in scanners as they were', () => {
    expect(operandLabel(fieldOperand('macdHist'))).toBe('MACD histogram')
    expect(operandLabel(fieldOperand('macdHist', { fast: 5 }))).toBe('MACD histogram(5,26,9)')
    expect(operandLabel(fieldOperand('sma'))).toBe('SMA(50)')
  })
})

describe('what is on the chart', () => {
  it('is named with its parameters', () => {
    expect(itemLabel(sma(50))).toBe('SMA 50')
    expect(itemLabel({ study: 'macd', params: { fast: 12, slow: 26, signal: 9 }, color: 'amber' })).toBe('MACD 12, 26, 9')
    expect(itemLabel({ study: 'volume', params: {}, color: 'amber' })).toBe('Volume')
  })
  it('gets a colour no other line has, while there are any', () => {
    let items: ChartItem[] = defaultItems()
    for (const p of [10, 20, 30]) items = [...items, newItem(STUDIES.get('sma')!, { period: p }, items)]
    const lines = items.filter(i => i.study === 'sma').map(i => i.color)
    expect(new Set(lines).size).toBe(PLOT_COLORS.length)
    expect(PLOT_COLORS).toContain(freeColor(items))
  })
  it('is read back from the device, without what cannot be drawn', () => {
    const good = [sma(50, 'sky'), sma(20, 'pink')]
    expect(readItems(JSON.parse(JSON.stringify(good)))).toEqual(good)
    expect(readItems([sma(50), sma(50), { study: 'gone' }, null, 'x', sma(9999), { study: 'rsi' }])).toEqual([sma(50), { study: 'rsi', params: { period: 14 }, color: 'amber' }])
    expect(readItems([])).toEqual([]) // everything removed on purpose
    expect(readItems({})).toBeNull()
  })
  it('carries over the switches from before', () => {
    const labels = (x: unknown) => fromSwitches(x)?.map(itemLabel)
    expect(labels({ sma20: true, sma50: false, sma200: true, ema20: true, volume: true, rsi: true, macd: false })).toEqual(['SMA 20', 'SMA 200', 'EMA 20', 'Volume', 'RSI 14'])
    expect(labels({ rsi: true })).toEqual(['SMA 50', 'SMA 200', 'Volume', 'RSI 14'])
    expect(fromSwitches(null)).toBeNull()
  })
  it('says why something cannot be drawn', () => {
    const on = (study: string, s: CandleSet) => whyNot({ study, params: defaultParams(STUDIES.get(study)!), color: 'amber' }, s)
    expect(whyNot(sma(200), set(bars(150)))).toBe('Needs 200 bars, and this chart has 150.')
    expect(whyNot(sma(150), set(bars(150)))).toBeNull()
    expect(on('volume', set(bars(50), '1D', 'index'))).toMatch(/no volume/)
    expect(on('vwap', set(bars(50)))).toMatch(/intraday/)
    expect(on('vwap', set(bars(50), '5m'))).toBeNull()
    expect(on('delivery', set(bars(50)))).toBeNull()
    expect(on('delivery', set(bars(50).map(c => ({ ...c, d: undefined }))))).toMatch(/no delivery/)
  })
})
