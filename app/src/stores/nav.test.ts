import { describe, expect, it, vi } from 'vitest'
vi.hoisted(() => { vi.stubGlobal('location', { hash: '' }) })
import { hashOf, placeOf } from './nav'

describe('addresses', () => {
  it('survive the round trip, with any symbol', () => {
    for (const id of ['NSE:RELIANCE', 'NSE:M&M', 'NSE:BAJAJ-AUTO', 'BSE:500325']) expect(placeOf(hashOf('stock', id))).toEqual({ route: 'stock', sub: id })
    expect(hashOf('stock', 'NSE:RELIANCE')).toBe('#/stock/NSE:RELIANCE')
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
