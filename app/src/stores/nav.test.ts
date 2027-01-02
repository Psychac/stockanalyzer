import { describe, expect, it, vi } from 'vitest'
vi.hoisted(() => { vi.stubGlobal('location', { hash: '' }) })
import { chartOf, hashOf, placeOf, stockOf } from './nav'

describe('addresses', () => {
  it('survive the round trip, with any symbol', () => {
    for (const id of ['NSE:RELIANCE', 'NSE:M&M', 'NSE:BAJAJ-AUTO', 'BSE:500325']) expect(placeOf(hashOf('stock', id))).toEqual({ route: 'stock', sub: id })
    expect(hashOf('stock', 'NSE:RELIANCE')).toBe('#/stock/NSE:RELIANCE')
    expect(hashOf('stock', chartOf('NSE:M&M'))).toBe('#/stock/NSE:M%26M/chart')
    expect(stockOf(placeOf(hashOf('stock', chartOf('NSE:M&M'))).sub!)).toEqual({ id: 'NSE:M&M', full: true })
    expect(stockOf('NSE:TCS')).toEqual({ id: 'NSE:TCS', full: false })
    expect(placeOf(hashOf('settings', 'source'))).toEqual({ route: 'settings', sub: 'source' })
  })
  it('from the old app still open the right screen', () => {
    const moved: Record<string, string> = {
      dashboard: 'market', charts: 'market', shortlist: 'watching', discover: 'market/scans', markets: 'market', 'markets/funds': 'market/funds',
      portfolio: 'mine', 'portfolio/metals': 'mine/metals', swing: 'market/scans', 'swing/journal': 'mine/trades', 'swing/test': 'strategies/test',
      more: 'settings', 'more/source': 'settings/source',
    }
    for (const [was, is] of Object.entries(moved)) expect(placeOf(`#/${was}`), was).toEqual(placeOf(`#/${is}`))
    expect(placeOf('#/swing/journal')).toEqual({ route: 'mine', sub: 'trades' })
  })
  it('that make no sense open Mine', () => {
    for (const h of ['', '#', '#/', '#/nothing', '#/constructor', '#/stock', '#/stock/']) expect(placeOf(h)).toEqual({ route: 'mine', sub: null })
    expect(placeOf('#/stock/%E0%A4%A').route).toBe('mine')
  })
})
