import { describe, expect, it } from 'vitest'
import type { Entry } from '../../api/_lib/private/records'
import { DEFAULT_CONFIG } from '../config/schema'
import { positionsOf } from './holdings'
import { estimate, kindOf, toCsv, yearName, yearOf, yearReport, yearsOf, type Group } from './tax'

const cfg = DEFAULT_CONFIG.tax, rates = cfg.years[0]
let n = 0
/** Rupees in, paise stored. */
const entry = (id: string, side: Entry['side'], date: string | null, quantity: number, price: number, over: Partial<Entry> = {}): Entry =>
  ({ id: `e${++n}`, account: 'Groww', instrumentId: `NSE:${id}`, name: id, side, date, quantity, amountPaise: Math.round(quantity * price * 100), chargesPaise: 0, addedAt: n, source: 'manual', ...over })
const L = 1_00_000 * 100
const net = (o: Partial<Record<Group, number>>) => ({ equityLong: 0, equityShort: 0, otherLong: 0, slab: 0, intraday: 0, undated: 0, unmatched: 0, ...o })

describe('financial years', () => {
  it('run from April to March', () => {
    expect([yearOf('2026-03-31'), yearOf('2026-04-01'), yearOf('2027-01-05')]).toEqual([2025, 2026, 2026])
    expect([yearName(2026), yearName(2099)]).toEqual(['2026-27', '2099-00'])
  })
})

describe('how a holding is taxed', () => {
  const kind = (name: string, isin?: string, id = 'X') => kindOf({ instrumentId: `NSE:${id}`, name, isin }, cfg)
  it('tells gold and debt funds from shares, but not a company with gold in its name', () => {
    expect(kind('Nippon India Etf Gold Bees', 'INF204KB17I5', 'GOLDBEES')).toBe('other')
    expect(kind('HDFC Silver Etf')).toBe('other')
    expect(kind('Nippon India Etf Liquid Bees', 'INF732E01037')).toBe('debt')
    expect(kind('Nippon India Etf Nifty Bees', 'INF204KB14I2')).toBe('equity')
    expect(kind('Goldiam International Limited', 'INE025B01025')).toBe('equity')
    // It holds Indian shares.
    expect(kind('SBI MSCI INDIA ETF', 'INF200K01AB1', 'SBIMSCIETF')).toBe('equity')
    expect(kindOf({ instrumentId: 'NSE:X', name: 'X' }, { ...cfg, kinds: { 'NSE:X': 'debt' } })).toBe('debt')
  })
})

describe('what a sale is taxed on', () => {
  const sale = (over: Partial<Entry>, sold: Partial<Entry> = {}) =>
    yearReport(positionsOf([entry('X', 'buy', '2026-04-06', 10, 1000, { chargesPaise: 2000, ...over }), entry('X', 'sell', '2026-05-06', 10, 1100, { chargesPaise: 2000, ...over, ...sold })]), 2026, cfg).sales[0]
  it('leaves the transaction tax out of the charges of shares, but not of funds, which pay next to none', () => {
    // 0.1% of 10,000 and of 11,000 is 10 and 11 rupees, out of 20 and 20.
    expect(sale({ isin: 'INE025B01025' })).toMatchObject({ group: 'equityShort', chargesPaise: 1900, gainPaise: 98_100 })
    expect(sale({ isin: 'INF204KB14I2' })).toMatchObject({ group: 'equityShort', chargesPaise: 4000, gainPaise: 96_000 })
  })
  it('knows a fund by the ISIN of any of its entries', () => {
    const name = 'GOLDBEES'
    expect(sale({ name, isin: 'INF204KB17I5' }, { isin: undefined }).kind).toBe('other')
  })
})

describe('the estimate', () => {
  it('taxes long-term gains on shares over the free part', () => {
    // 3 lakh less 1.25 lakh = 1.75 lakh at 12.5% = 21,875. With 4% cess 22,750.
    expect(estimate(net({ equityLong: 3 * L }), rates, 30)).toMatchObject({ parts: { equityLong: { freePaise: 1.25 * L, taxPaise: 21_875_00 } }, cessPaise: 875_00, totalPaise: 22_750_00 })
    expect(estimate(net({ equityLong: 1.25 * L }), rates, 30).totalPaise).toBe(0)
  })
  it('gives gold no free part, and taxes it as income when it was held short', () => {
    expect(estimate(net({ otherLong: 1 * L }), rates, 30).totalPaise).toBe(13_000_00) // 12,500 and cess
    expect(estimate(net({ slab: 1 * L }), rates, 30).totalPaise).toBe(31_200_00)
    expect(estimate(net({ equityShort: 1 * L }), rates, 30).totalPaise).toBe(20_800_00)
  })
  it('takes losses off before the free part', () => {
    // 3 lakh less 1.5 lakh of loss is 1.5 lakh; 25,000 of it is taxed.
    const e = estimate(net({ equityLong: 3 * L, equityShort: -1.5 * L }), rates, 30)
    expect(e.parts.equityLong).toMatchObject({ gainPaise: 1.5 * L, taxPaise: 3_125_00 })
    expect(e.left).toEqual({ short: 0, long: 0, intraday: 0 })
  })
  it('sets a short-term loss against the highest rate first', () => {
    const e = estimate(net({ slab: 1 * L, equityShort: -0.4 * L, otherLong: 1 * L }), rates, 30)
    expect([e.parts.slab.gainPaise, e.parts.otherLong.gainPaise]).toEqual([0.6 * L, 1 * L])
    expect(estimate(net({ slab: -1 * L, equityShort: 0.4 * L, otherLong: 1 * L }), rates, 30).parts).toMatchObject({ equityShort: { gainPaise: 0 }, otherLong: { gainPaise: 0.4 * L } })
  })
  it('sets a long-term loss only against long-term gains, and intraday only against itself', () => {
    const e = estimate(net({ equityLong: -1 * L, equityShort: 1 * L, otherLong: 0.25 * L, intraday: -500 }), rates, 30)
    expect(e.parts.equityShort.taxPaise).toBe(20_000_00)
    expect(e.left).toEqual({ short: 0, long: 0.75 * L, intraday: 500 })
  })
})

describe('a year with known trades', () => {
  const trades = [
    // Held from 1 Jun 2024 to 5 May 2026: long. Gain 100 x (3500 - 2000) = 1,50,000.
    entry('TCS', 'buy', '2024-06-01', 100, 2000), entry('TCS', 'sell', '2026-05-05', 100, 3500),
    // Bought 10 Jun 2025, sold 10 Jun 2026: exactly 12 months, so still short. Gain 10 x 100 = 1,000.
    entry('ITC', 'buy', '2025-06-10', 10, 400), entry('ITC', 'sell', '2026-06-10', 10, 500),
    // One day later it is long: gain 2,000.
    entry('SBIN', 'buy', '2025-06-10', 10, 600), entry('SBIN', 'sell', '2026-06-11', 10, 800),
    // Gold held 5 months: as income. Gain 100 x 10 = 1,000.
    entry('GOLDBEES', 'buy', '2026-05-01', 100, 80, { isin: 'INF204KB17I5' }), entry('GOLDBEES', 'sell', '2026-10-01', 100, 90, { isin: 'INF204KB17I5' }),
    // Same day.
    entry('INFY', 'buy', '2026-07-01', 5, 1500), entry('INFY', 'sell', '2026-07-01', 5, 1490),
    // Not of this year.
    entry('NTPC', 'buy', '2025-05-01', 1, 300), entry('NTPC', 'sell', '2026-03-31', 1, 400),
  ]
  const all = positionsOf(trades)
  it('gives what working it out by hand gives', () => {
    const r = yearReport(all, 2026, cfg)
    expect(r.net).toEqual(net({ equityLong: 152_000_00, equityShort: 1_000_00, slab: 1_000_00, intraday: -50_00 }))
    // Long: 1,52,000 - 1,25,000 = 27,000 at 12.5% = 3,375. Short: 200. Income: 300. Together 3,875, and 4% cess = 155.
    expect(r.estimate).toMatchObject({ cessPaise: 155_00, totalPaise: 4_030_00, left: { intraday: 50_00 } })
    expect(r.sales.map(s => s.instrumentId.slice(4))).toEqual(['GOLDBEES', 'INFY', 'SBIN', 'ITC', 'TCS'])
    expect(yearReport(all, 2025, cfg).net.equityShort).toBe(100_00)
    expect(yearsOf(all, '2026-12-29')).toEqual([2026, 2025])
  })
  it('deducts charges, but not the transaction tax in them', () => {
    // 100 x 100 = 10,000 each way, so 10 of the 25 is transaction tax, twice. Deducted: 15 + 15.
    const c = { chargesPaise: 25_00 }
    const pair = (id: string, over = {}) => yearReport(positionsOf([entry(id, 'buy', '2026-05-01', 100, 100, { ...c, ...over }), entry(id, 'sell', '2026-06-01', 100, 100, { ...c, ...over })]), 2026, cfg)
    expect(pair('A').net.equityShort).toBe(-30_00)
    expect(pair('GOLDBEES', { isin: 'INF204KB17I5' }).net.slab).toBe(-50_00) // gold funds pay none
  })
  it('keeps sales it cannot judge out of the estimate, and says so', () => {
    const r = yearReport(positionsOf([entry('A', 'held', null, 5, 100), entry('A', 'sell', '2026-06-01', 5, 200), entry('B', 'buy', '2026-05-01', 1, 10), entry('B', 'sell', '2026-06-01', 3, 20)]), 2026, cfg)
    expect(r.sales.map(s => [s.name, s.group, s.quantity, s.gainPaise])).toEqual([['A', 'undated', 5, 500_00], ['B', 'unmatched', 2, null], ['B', 'equityShort', 1, 10_00]])
    expect(r.estimate!.totalPaise).toBe(2_08) // 20% of 10 and cess
  })
  it('estimates nothing for a year without rates, and flags shares from before February 2018', () => {
    const r = yearReport(positionsOf([entry('A', 'buy', '2017-05-01', 1, 100), entry('A', 'sell', '2024-06-01', 1, 200)]), 2024, cfg)
    expect(r).toMatchObject({ estimate: null, old: 1 })
  })
  it('goes into a spreadsheet, with no text that acts as a formula', () => {
    const rows = toCsv(yearReport(positionsOf([entry('A', 'buy', '2026-05-01', 2, 10.5, { name: '=A "x"' }), entry('A', 'sell', '2026-06-01', 2, 12, { name: '=A "x"' })]), 2026, cfg).sales, g => g).split('\r\n')
    expect(rows[1]).toBe(`"'=A ""x""","NSE:A","","Groww",2026-05-01,2026-06-01,2,21.00,24.00,0.00,3.00,"equityShort"`)
  })
})
