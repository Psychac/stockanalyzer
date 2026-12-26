import { describe, expect, it, vi } from 'vitest'
vi.hoisted(() => { vi.stubGlobal('location', { hash: '' }) })
import { hashOf, placeOf } from './nav'

describe('addresses', () => {
  it('survive the round trip, with any symbol', () => {
    for (const id of ['NSE:RELIANCE', 'NSE:M&M', 'NSE:BAJAJ-AUTO', 'BSE:500325']) expect(placeOf(hashOf('stock', id))).toEqual({ route: 'stock', sub: id })
    expect(hashOf('stock', 'NSE:RELIANCE')).toBe('#/stock/NSE:RELIANCE')
    expect(placeOf(hashOf('more', 'source'))).toEqual({ route: 'more', sub: 'source' })
  })
  it('from the old app still open the right screen', () => {
    expect(['dashboard', 'shortlist', 'charts', 'discover', 'settings'].map(r => placeOf(`#/${r}`).route)).toEqual(['markets', 'markets', 'markets', 'swing', 'more'])
  })
  it('that make no sense open Markets', () => {
    for (const h of ['', '#', '#/', '#/nothing', '#/stock', '#/stock/']) expect(placeOf(h)).toEqual({ route: 'markets', sub: null })
    expect(placeOf('#/stock/%E0%A4%A').route).toBe('markets')
  })
})
