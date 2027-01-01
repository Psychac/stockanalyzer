import { describe, expect, it } from 'vitest'
import { applyDay, cutFrom, emptyHistory, type DayRow, type History } from '../../api/_lib/data/history'
import { toCandleSet } from './client'
import { pack, unpack } from './packed'

const row = (id: string, c: number, over: Partial<DayRow> = {}): DayRow => ({ id, ex: 'NSE', sym: id.slice(4), o: c - 1, h: c + 2, l: c - 2, c, pc: 0, v: 100, ...over })
const sample = () => {
  const h = emptyHistory()
  applyDay(h, '2026-12-21', [row('NSE:A', 10_000, { name: 'A Ltd', sector: 'Banks', isin: 'INE1' }), row('NSE:B', 500, { b: 'S', lot: 1000 })])
  applyDay(h, '2026-12-22', [row('NSE:A', 10_100, { d: 45 })])
  applyDay(h, '2026-12-23', [row('NSE:A', 10_200, { v: 5_000_000_000 }), row('NSE:B', 510)]) // more shares than a small number holds
  return h
}
/** As plain objects, to compare. What is not there and what is undefined are the same. */
const plain = (h: History) => ({ dates: h.dates, stocks: Object.values(h.stocks).map(s => JSON.parse(JSON.stringify({ id: s.id, ex: s.ex, sym: s.sym, isin: s.isin, name: s.name, sector: s.sector, board: s.board, lot: s.lot, o: s.o, h: s.h, l: s.l, c: s.c, v: s.v, d: s.d, f: s.f }))) })
/** What the browser's own store does to it. */
const stored = (h: History) => unpack(structuredClone(pack(h)))

describe('the copy kept on the device', () => {
  it('gives back exactly what went in', () => {
    const back = stored(sample())
    expect(plain(back)).toEqual(plain(sample()))
    expect(back.stocks['NSE:B'].d).toBeUndefined()
    expect(toCandleSet(back, 'NSE:A')).toEqual(toCandleSet(sample(), 'NSE:A'))
    expect(toCandleSet(back, 'NSE:B')).toEqual(toCandleSet(sample(), 'NSE:B'))
  })
  it('takes further days like a fresh one: a split, a new stock, a first delivery figure and a stock that did not trade', () => {
    const day = [row('NSE:A', 5_100, { pc: 5_100 }), row('NSE:C', 900, { d: 60 })]
    const [a, b] = [sample(), stored(sample())]
    for (const h of [a, b]) {
      expect(applyDay(h, '2026-12-24', day)).toBe(true)
      expect(applyDay(h, '2026-12-28', [row('NSE:B', 515, { d: 30 })])).toBe(true)
    }
    expect(b.stocks['NSE:A'].c[0]).toBe(10_000)
    expect(b.stocks['NSE:A'].f).toEqual([['2026-12-24', 5_100, 10_200]])
    expect(toCandleSet(b, 'NSE:A')!.candles[0].c).toBe(50)
    expect(toCandleSet(b, 'NSE:A', undefined, true)!.candles[0].c).toBe(100)
    expect(plain(b)).toEqual(plain(a))
    expect(plain(stored(b))).toEqual(plain(a))
  })
  it('can have days taken off', () => {
    const [a, b] = [sample(), stored(sample())]
    for (const h of [a, b]) cutFrom(h, '2026-12-23')
    expect(plain(b)).toEqual(plain(a))
  })
  it('keeps a price too large for a small number', () => {
    const h = emptyHistory()
    applyDay(h, '2026-12-21', [row('NSE:X', 3_000_000_000)])
    expect(stored(h).stocks['NSE:X'].c).toEqual([3_000_000_000])
  })
  it('does not change with the history it was made from', () => {
    const h = sample(), p = pack(h)
    applyDay(h, '2026-12-24', [])
    expect(plain(unpack(p))).toEqual(plain(sample()))
  })
  it('works when empty', () => expect(plain(stored(emptyHistory()))).toEqual({ dates: [], stocks: [] }))
})
