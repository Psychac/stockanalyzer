import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG } from '../config/schema'
import { marks } from './board'
import { followsOf, groupsOf, tradedADay, type Fund } from './funds'
import type { Candle } from './types'

const of = (sym: string, name?: string) => followsOf({ sym, name }, DEFAULT_CONFIG.funds)?.name ?? null

describe('what a fund follows', () => {
  it('is known from symbols of the NSE file of 30 Dec 2026', () => {
    expect(['NIFTYBEES', 'JUNIORBEES', 'MID150BEES', 'MOSMALL250', 'MONIFTY500', 'NIF100BEES', 'SENSEXIETF'].map(s => of(s))).toEqual(['Nifty 50', 'Next 50', 'Midcap', 'Smallcap', 'Nifty 500 and wider', 'Nifty 100', 'Sensex'])
    expect(['GOLDBEES', 'SBISILVER', 'LIQUIDBEES', 'GILT5YBEES', 'MON100', 'MAFANG', 'HNGSNGBEES'].map(s => of(s))).toEqual(['Gold', 'Silver', 'Cash', 'Government and other bonds', 'Nasdaq', 'US technology giants', 'Hang Seng'])
    expect(['BANKBEES', 'PSUBNKBEES', 'PVTBANIETF', 'ITBEES', 'PHARMABEES', 'CPSEETF'].map(s => of(s))).toEqual(['Bank', 'PSU Bank', 'Private Bank', 'IT', 'Health and pharma', 'Public sector companies'])
  })
  it('is known from the name when the symbol says nothing, and the narrower answer wins', () => {
    expect(of('X', 'HDFC Nifty 50 ETF')).toBe('Nifty 50')
    expect(of('X', 'Some Nifty50 Value 20 ETF')).toBe('Value')
    expect(of('X', 'Some Nifty 50 Equal Weight ETF')).toBe('Equal weight')
    expect(of('X', 'Some Nifty 500 ETF')).toBe('Nifty 500 and wider')
    expect(of('X', 'Some Nifty PSU Bank ETF')).toBe('PSU Bank')
    expect(of('X', 'Some Gold and Silver ETF')).toBe('Gold and silver together')
  })
  it('is not guessed otherwise', () => {
    expect(of('MOMSBELIEF')).toBeNull()
    expect(of('NEWETF', 'A New ETF')).toBeNull()
  })
})

it('counts days without a trade in what is traded a day', () => {
  const day = (c: number, v: number, gap?: number): Candle => ({ t: 0, o: c, h: c, l: c, c, v, closed: true, ...(gap && { gap }) })
  // 1,000 and 3,000 rupees over two days with trades and two without.
  expect(tradedADay([day(10, 100), day(10, 300, 2)])).toBe(1000)
  expect(tradedADay([day(10, 100), { ...day(10, 900), closed: false }])).toBe(1000)
  expect(tradedADay([])).toBeNull()
})

it('puts funds that follow the same together, the most traded first', () => {
  const fund = (id: string, name: string | null, traded: number): Fund => ({ id, name: id, follows: name === null ? null : { name, kind: 'index' }, price: 1, changePct: 0, yearPct: null, traded })
  const all = [fund('A', 'Next 50', 30), fund('B', 'Nifty 50', 10), fund('C', 'Nifty 50', 25), fund('D', null, 99)]
  expect(groupsOf(all, 'index').map(g => [g.name, g.funds.map(f => f.id)])).toEqual([['Nifty 50', ['C', 'B']], ['Next 50', ['A']]])
  expect(groupsOf(all, 'unknown').map(g => g.funds.length)).toEqual([1])
})

it('has a mark in lists', () => expect(marks('NSE:NIFTYBEES', undefined, true)).toBe(' · ETF'))
