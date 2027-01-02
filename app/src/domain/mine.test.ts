import { describe, expect, it } from 'vitest'
import { about, againstWords, comingUp, leftOutWords, nextOpening, signed, spanFor, spansOf } from './mine'

const keys = (first: string | null, oldest = '2005-01-03') => spansOf(first, '2027-01-02', oldest).map(s => s.key)
const o = (you: number, than: number, points = (you - than) / 100) => ({ youPaise: you * 100, thanPaise: than * 100, aheadPaise: (you - than) * 100, points })

describe('how far back', () => {
  it('offers only times shorter than you have held anything, and everything', () => {
    expect(keys('2020-05-01')).toEqual(['6m', '1y', '3y', 'all'])
    expect(keys('2024-11-18')).toEqual(['6m', '1y', 'all'])
    expect(keys('2026-09-01')).toEqual(['all'])
    expect(keys(null)).toEqual([])
  })
  it('offers nothing from before there are prices', () => {
    expect(keys('2020-05-01', '2025-11-27')).toEqual(['6m', '1y'])
    expect(keys('2026-03-01', '2025-11-27')).toEqual(['6m', 'all'])
  })
  it('falls back to the longest, and counts months by their last day', () => {
    expect(spanFor(spansOf('2026-09-01', '2027-01-02', '2005-01-03'), '1y')?.key).toBe('all')
    expect(spansOf('2020-01-01', '2026-08-31', '2005-01-03')[0].from).toBe('2026-02-28')
  })
})

describe('the sentence', () => {
  it('rounds to what it means', () => {
    expect([about(1_614_200), about(-98_700), about(4_200), about(12_345_600_00)]).toEqual(['₹16,000', '₹990', '₹42', '₹1,20,00,000'])
  })
  it('says more, less, and who lost', () => {
    const say = (a: number, b: number) => againstWords(o(a, b), '1y', '1 Jan 2026', 'Nifty 500')
    expect(say(100_000, 116_000)).toBe('In the last year you made about ₹16,000 less than the same money in the Nifty 500.')
    expect(say(9_000, -7_000)).toBe('In the last year you made about ₹16,000 more than the same money in the Nifty 500.')
    expect(say(-4_000, -20_000)).toBe('In the last year you lost about ₹16,000 less than the same money in the Nifty 500.')
    expect(say(-6_000, 10_000)).toBe('In the last year you ended about ₹16,000 behind the same money in the Nifty 500.')
    expect(againstWords(o(100, 100), 'all', '18 Nov 2024', 'Nifty 500')).toBe('Since 18 Nov 2024 you did the same as the Nifty 500 with the same money.')
  })
  it('signs points with a real minus, and nothing with none', () => {
    expect([signed(9.84), signed(-1.9), signed(-0.02)]).toEqual(['+9.8', '−1.9', '0.0'])
  })
  it('names what is left out, once for each reason', () => {
    const l = (name: string, why: 'date' | 'price', account = 'Groww') => ({ account, instrumentId: `NSE:${name}`, name, why })
    expect(leftOutWords([l('ITC Limited', 'price'), l('Infosys Limited', 'date'), l('Infosys Limited', 'date', 'ICICI'), l('TCS', 'date')]))
      .toEqual([{ why: 'date', text: 'Infosys, TCS: no purchase date.' }, { why: 'price', text: 'ITC: no prices for all of this time.' }])
  })
})

describe('what is ahead', () => {
  it('says when prices can move again', () => {
    expect(nextOpening('2027-01-01', true)).toBe('today at 9:15')
    expect(nextOpening('2027-01-01', false)).toBe('Monday at 9:15')
    expect(nextOpening('2027-01-04', false)).toBe('tomorrow at 9:15')
    // 26 January is a holiday.
    expect(nextOpening('2027-01-25', false)).toBe('Wednesday at 9:15')
  })
  it('puts holidays and tax days in order, up to a day', () => {
    const u = (name: string, quantity: number, from: string) => ({ instrumentId: `NSE:${name}`, name, quantity, from, daysLeft: 1 })
    expect(comingUp([u('ITC', 10, '2027-01-28'), u('TCS', 5, '2027-01-10'), u('LT', 1, '2027-06-01')], new Map([['NSE:ITC', 10], ['NSE:TCS', 20]]), '2027-01-02', 45).map(c => `${c.date} ${c.what}`))
      .toEqual(['2027-01-10 5 of your TCS become long-term for tax', '2027-01-26 Market closed for Republic Day', '2027-01-28 ITC becomes long-term for tax'])
  })
})
