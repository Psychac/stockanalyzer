import { describe, expect, it } from 'vitest'
import type { Entry } from '../../api/_lib/private/records'
import { DEFAULT_CONFIG } from '../config/schema'
import { positionsOf } from './holdings'
import { sellDay, whatIfSold } from './selling'

const cfg = DEFAULT_CONFIG
/** No charges, so that the tax can be worked out in the head. */
const free = { ...cfg, charges: { ...cfg.charges, brokers: cfg.charges.brokers.map(b => ({ ...b, brokerageMin: 0, brokerageMax: 0, dpPerSale: 0 })), common: cfg.charges.common.map(c => ({ ...c, sttPct: 0, nsePct: 0, bsePct: 0, stampPct: 0, sebiPerCrore: 0 })) }, tax: { ...cfg.tax, sttPct: 0 } }
let n = 0
/** Rupees in, paise stored. */
const entry = (id: string, side: Entry['side'], date: string | null, quantity: number, price: number, over: Partial<Entry> = {}): Entry =>
  ({ id: `e${++n}`, account: 'Groww', instrumentId: `NSE:${id}`, name: id, side, date, quantity, amountPaise: Math.round(quantity * price * 100), chargesPaise: 0, addedAt: n, source: 'manual', ...over })
const ask = (entries: Entry[], quantity: number, price: number, day: string, c = free, id = 'X') => {
  const all = positionsOf(entries)
  return whatIfSold(all, all.find(p => p.instrumentId === `NSE:${id}`)!, quantity, price, day, c)
}

describe('what a sale would bring', () => {
  it('takes off the charges of the sale and of the purchase', () => {
    // Sale of 1,00,000: brokerage 20, transaction tax 100, exchange 3.07, SEBI 0.10, depository 20, GST 18% of 43.17 = 7.77. Together 150.94.
    const { now } = ask([entry('X', 'buy', '2026-07-01', 100, 900, { chargesPaise: 120_00 })], 100, 1000, '2026-10-01', cfg)
    expect(now).toMatchObject({ proceedsPaise: 1_00_000_00, costPaise: 90_000_00, chargesPaise: 150_94, gainPaise: 9_729_06 })
    // The transaction tax (90 and 100) may not be deducted for tax: 10,000 - 30 - 50.94 = 9,919.06 at 20%, and 4% cess.
    expect(now.sales[0].gainPaise).toBe(9_919_06)
    expect(now.taxPaise).toBe(1_983_81 + 79_35)
  })
  it('counts no transaction tax on funds', () => {
    expect(ask([entry('X', 'buy', '2026-07-01', 100, 900, { isin: 'INF204KB14I2' })], 100, 1000, '2026-10-01', cfg).now.chargesPaise).toBe(50_94)
  })
  it('changes nothing in what is held', () => {
    const all = positionsOf([entry('X', 'buy', '2026-07-01', 100, 900)]), before = structuredClone(all)
    whatIfSold(all, all[0], 60, 1000, '2026-10-01', free)
    expect(all).toEqual(before)
  })
})

describe('its tax', () => {
  it('is what it adds to the year, after losses and the free part already used', () => {
    const held = entry('X', 'buy', '2025-01-01', 100, 1000)
    // A long-term gain of 1,00,000 is free by itself.
    expect(ask([held], 100, 2000, '2026-10-01').now.taxPaise).toBe(0)
    // With 1,00,000 already taken this year, 75,000 is over the free part: 9,375 and 4% cess.
    const other = [entry('Y', 'buy', '2025-01-01', 100, 1000), entry('Y', 'sell', '2026-05-05', 100, 2000)]
    expect(ask([held, ...other], 100, 2000, '2026-10-01').now.taxPaise).toBe(9_750_00)
  })
  it('is below 0 when a loss lowers the tax on other sales', () => {
    const other = [entry('Y', 'buy', '2026-04-06', 100, 1000), entry('Y', 'sell', '2026-05-05', 100, 1500, { account: 'ICICI' }), entry('Y', 'sell', '2026-05-06', 100, 1500)]
    // 20,000 of loss at 20%, and cess.
    const r = ask([entry('X', 'buy', '2026-07-01', 100, 1000), ...other], 100, 800, '2026-10-01')
    expect(r.now).toMatchObject({ gainPaise: -20_000_00, taxPaise: -4_160_00 })
    expect(r.wait).toBeNull() // a year later it could no longer lower that tax
    expect(r.uncounted).toBe(1) // the sale in ICICI has no purchase
  })
  it('is not known without the purchase date', () => {
    const r = ask([entry('X', 'held', null, 100, 1000)], 100, 1500, '2026-10-01')
    expect([r.now.gainPaise, r.now.taxPaise, r.wait]).toEqual([50_000_00, null, null])
  })
})

describe('waiting', () => {
  it('saves the short-term tax once the shares are long-term', () => {
    // Bought 5 Jan 2026, long-term from 6 Jan 2027. 50,000 at 20% and cess now, free of tax then.
    const r = ask([entry('X', 'buy', '2026-01-05', 100, 1000)], 100, 1500, '2026-12-30')
    expect(r.now.taxPaise).toBe(10_400_00)
    expect(r.wait).toMatchObject({ days: 7, savedPaise: 10_400_00, nextYear: false, outcome: { day: '2027-01-06', taxPaise: 0 } })
  })
  it('goes by the shares that would be sold: the oldest ones', () => {
    const lots = [entry('X', 'buy', '2025-06-02', 50, 1000), entry('X', 'buy', '2026-01-05', 50, 1000)]
    expect(ask(lots, 50, 1500, '2026-12-30').wait).toBeNull()
    expect(ask(lots, 51, 1500, '2026-12-30').wait).toMatchObject({ savedPaise: 104_00, days: 7 })
  })
  it('ends on a day the market is open, and says when that is in the next tax year', () => {
    // Long-term from Saturday 5 Jun 2027.
    expect(ask([entry('X', 'buy', '2026-06-04', 100, 1000)], 100, 1500, '2026-12-30').wait).toMatchObject({ nextYear: true, outcome: { day: '2027-06-07' } })
  })
  it('is not worth it for a debt fund, which stays taxed as income', () => {
    expect(ask([entry('X', 'buy', '2026-01-05', 100, 1000, { name: 'Liquid ETF' })], 100, 1500, '2026-12-30').wait).toBeNull()
  })
  it('picks the day with the least tax when several purchases come of age', () => {
    const lots = [entry('X', 'buy', '2026-01-05', 100, 1000), entry('X', 'buy', '2026-02-02', 100, 1000)]
    expect(ask(lots, 200, 1500, '2026-12-30').wait).toMatchObject({ outcome: { day: '2027-02-03', taxPaise: 0 }, savedPaise: 20_800_00 })
  })
})

describe('the day of the sale', () => {
  it('is today until the close, else the next trading day', () => {
    expect(sellDay(Date.parse('2026-12-30T11:00:00+05:30'))).toBe('2026-12-30')
    expect(sellDay(Date.parse('2026-12-30T20:00:00+05:30'))).toBe('2026-12-31')
    expect(sellDay(Date.parse('2026-12-25T11:00:00+05:30'))).toBe('2026-12-28')
  })
  it('makes shares bought that day intraday', () => {
    expect(ask([entry('X', 'buy', '2026-12-30', 10, 100)], 10, 110, '2026-12-30').now.sales[0].group).toBe('intraday')
  })
})
