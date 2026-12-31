import { describe, expect, it } from 'vitest'
import { ActionList, type Listed } from './actions.js'
import { addDay, buildShards, emptyYear, matchStocks, shardOf, sightingsIn, type Sighting, type YearFile } from './archive.js'
import { adjustedOf, type DayRow, type Stock } from './history.js'

/** One price for the whole day, in paise. */
const row = (sym: string, c: number, pc: number, more: Partial<DayRow> = {}): DayRow => ({ id: `NSE:${sym}`, ex: 'NSE', sym, o: c, h: c, l: c, c, pc, v: 100, ...more })
const year = (days: Record<string, DayRow[]>): YearFile => { const y = emptyYear(); for (const [d, rows] of Object.entries(days)) addDay(y, d, rows); return y }
const NONE = new ActionList([])
const build = (years: Record<string, YearFile>, list = NONE, known: Record<string, string> = {}) => {
  const files = Object.entries(years).map(([y, file]) => ({ year: y, file }))
  const m = matchStocks(files.flatMap(({ year: y, file }) => sightingsIn(y, file)), known, 400)
  const b = buildShards('NSE', files, m, list, 1, () => true)
  return { ...b, m, stocks: b.shards.get(0)!.stocks, dates: b.shards.get(0)!.dates }
}

describe('a year of days', () => {
  it('starts each stock at its first trade and fills days without one', () => {
    const y = year({ '2015-01-01': [row('A', 100, 98)], '2015-01-02': [row('B', 50, 50)], '2015-01-05': [row('A', 110, 100, { d: 40 })], '2015-01-06': [row('A', 55, 56, { b: 'T' })] })
    expect(y.stocks['NSE:A']).toMatchObject({ at: 0, c: [100, 0, 110, 55], v: [100, 0, 100, 100], p: [98, 0, 0, 56], d: [-1, -1, 40, -1], board: [['2015-01-06', 'T']] })
    expect(y.stocks['NSE:B']).toMatchObject({ at: 1, c: [50], p: [50] })
    expect(() => addDay(y, '2015-01-06', [])).toThrow('not after')
  })
})

describe('years put together', () => {
  it('lines up with the days, across years and boards', () => {
    const { stocks, dates } = build({
      2014: year({ '2014-12-30': [row('B', 9, 9)], '2014-12-31': [row('A', 100, 98, { b: 'T' })] }),
      2015: year({ '2015-01-01': [row('B', 9, 9)], '2015-01-02': [row('A', 101, 100, { d: 30 })] }),
    })
    expect(dates).toEqual(['2014-12-30', '2014-12-31', '2015-01-01', '2015-01-02'])
    expect(stocks['NSE:A']).toEqual({ sym: 'A', at: 1, o: [100, 0, 101], h: [100, 0, 101], l: [100, 0, 101], c: [100, 0, 101], v: [100, 0, 100], d: [-1, -1, 30], board: [['2014-12-31', 'T'], ['2015-01-02', '']] })
    expect(stocks['NSE:B'].c).toEqual([9, 0, 9])
  })
  it('takes a split over the end of a year from the previous close, or in the words of the list', () => {
    const years = { 2014: year({ '2014-12-31': [row('A', 1001, 1000)] }), 2015: year({ '2015-01-01': [row('A', 510, 501)], '2015-01-02': [row('A', 520, 510)] }) }
    expect(build(years).stocks['NSE:A'].f).toEqual([['2015-01-01', 501, 1001]])
    const listed: Listed[] = [{ symbol: 'A', isin: '', actions: [{ kind: 'bonus', exDate: '2015-01-01', free: 1, held: 1 }] }]
    const { stocks, dates } = build(years, new ActionList(listed))
    expect(stocks['NSE:A'].f).toEqual([['2015-01-01', 1, 2, 'Bonus 1:1']])
    // 1001 paise becomes 500.5, rounded, and twice the shares.
    const p = adjustedOf(dates, stocks['NSE:A'] as unknown as Stock)
    expect(p.c).toEqual([501, 510, 520])
    expect(p.v).toEqual([200, 100, 100])
  })
  it('does not take the day after a missing one for an event of every stock, but still sees a split on it', () => {
    const names = Array.from({ length: 30 }, (_, i) => `S${i}`)
    const { gaps, stocks } = build({ 2015: year({
      '2015-02-27': names.map(n => row(n, 1000, 1000)),
      // Saturday the 28th is not there: all previous closes are from it. One stock was split 10 to 1 as well.
      '2015-03-02': names.map(n => (n === 'S0' ? row(n, 103, 102) : row(n, 1030, 1020))),
      '2015-03-03': names.map(n => (n === 'S0' ? row(n, 103, 103) : n === 'S1' ? row(n, 520, 515) : row(n, 1030, 1030))),
    }) })
    expect(gaps).toEqual(['2015-03-02'])
    expect(stocks['NSE:S5'].f).toBeUndefined()
    expect(stocks['NSE:S0'].f).toEqual([['2015-03-02', 51, 500]])
    expect(stocks['NSE:S1'].f).toEqual([['2015-03-03', 1, 2]])
  })
})

describe('which company it is', () => {
  const seen = (y: number, sym: string, more: Partial<Sighting> = {}): Sighting => ({ year: `${y}`, id: `NSE:${sym}`, first: `${y}-01-02`, last: `${y}-12-30`, pc: 100, c: 200, ...more })
  const X = 'INE111A01011', X2 = 'INE111A01029', Z = 'INE999Z01010'

  it('follows a changed symbol by its ISIN, also when a split changed the last digits', () => {
    const m = matchStocks([seen(2012, 'OLD', { isin: X }), seen(2013, 'OLD', { isin: X, last: '2013-06-03' }), seen(2013, 'NEW', { isin: X2, first: '2013-06-04' }), seen(2014, 'NEW', { isin: X2 })], {}, 400)
    expect(m).toEqual({ ids: { 2012: { 'NSE:OLD': 'NSE:NEW' }, 2013: { 'NSE:OLD': 'NSE:NEW' } }, isins: { 'NSE:NEW': X2 }, unknown: 0 })
  })
  it('knows a symbol without an ISIN by the years after it, and by the list of today', () => {
    expect(matchStocks([seen(2010, 'A'), seen(2011, 'A', { isin: X }), seen(2021, 'A', { first: '2012-01-02' })], {}, 400).isins).toEqual({ 'NSE:A': X })
    expect(matchStocks([seen(2025, 'A')], { 'NSE:A': X }, 400).isins).toEqual({ 'NSE:A': X })
    // One that is gone is not the company that has its symbol today.
    expect(matchStocks([seen(2010, 'A'), seen(2025, 'B')], { 'NSE:A': X }, 400)).toEqual({ ids: {}, isins: {}, unknown: 2 })
  })
  it('keeps two companies apart that had the same symbol', () => {
    const m = matchStocks([seen(2008, 'A'), seen(2015, 'A', { isin: Z })], {}, 400)
    expect(m).toEqual({ ids: { 2008: { 'NSE:A': 'NSE:A@2008' } }, isins: { 'NSE:A': Z }, unknown: 1 })
  })
  it('takes one back that was suspended for years, by its price or its ISIN', () => {
    expect(matchStocks([seen(2008, 'A'), seen(2015, 'A', { pc: 200 })], {}, 400).ids).toEqual({})
    expect(matchStocks([seen(2012, 'A', { isin: X }), seen(2018, 'A', { isin: X2 })], {}, 400).ids).toEqual({})
  })
  it('does not join two that traded at the same time', () => {
    expect(matchStocks([seen(2015, 'A', { isin: X }), seen(2015, 'B', { isin: X2 })], {}, 400).ids).toEqual({})
  })
})

it('puts a stock in the same shard for ever', () => {
  expect(['NSE:RELIANCE', 'NSE:SBIN', 'BSE:500325'].map(id => shardOf(id, 32))).toEqual([20, 11, 20])
})
