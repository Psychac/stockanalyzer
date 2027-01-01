import { describe, expect, it } from 'vitest'
import { adjustedOf, applyDay, emptyHistory } from '../../api/_lib/data/history'
import { adjusted, factorsOf, type Action, type Columns, type RawDay } from './adjust'

/** Made-up days, in paise: [open, close, previous close as reported], from 1 Dec 2026 on. */
const date = (i: number) => `2026-12-${String(i + 1).padStart(2, '0')}`
const daysOf = (rows: [o: number, c: number, pc: number][]): RawDay[] => rows.map(([o, c, pc], i) => ({ date: date(i), o, c, pc }))
const columns = (days: RawDay[], v = 1000): Columns => ({ dates: days.map(d => d.date), o: days.map(d => d.o), h: days.map(d => Math.max(d.o, d.c)), l: days.map(d => Math.min(d.o, d.c)), c: days.map(d => d.c), v: days.map(d => (d.c ? v : 0)) })
const split = (i: number, from: number, to: number): Action => ({ kind: 'split', exDate: date(i), from, to })
const bonus = (i: number, free: number, held: number): Action => ({ kind: 'bonus', exDate: date(i), free, held })
const fractions = (days: RawDay[], actions: Action[]) => factorsOf(days, actions).factors.map(f => [f.date, f.num, f.den])

describe('factors', () => {
  it('takes a split, a merger of shares and a bonus from their terms', () => {
    expect(fractions(daysOf([[10000, 10000, 10000], [2000, 2010, 2000]]), [split(1, 1000, 200)])).toEqual([[date(1), 1, 5]]) // Rs 10 to Rs 2
    expect(fractions(daysOf([[100, 100, 100], [1000, 1010, 1000]]), [split(1, 100, 1000)])).toEqual([[date(1), 10, 1]])
    expect(fractions(daysOf([[10000, 10000, 10000], [6000, 6010, 6000]]), [bonus(1, 2, 3)])).toEqual([[date(1), 3, 5]]) // 2 free for 3 held
  })
  it('uses the exact terms when the previous close is only rounded', () => {
    const r = factorsOf(daysOf([[10000, 10000, 10000], [3340, 3350, 3335]]), [bonus(1, 2, 1)]) // a third is 3333.33
    expect(r.factors[0]).toMatchObject({ num: 1, den: 3 })
    expect(r.doubts).toEqual([])
  })
  it('joins two events of one day', () => {
    const r = factorsOf(daysOf([[10000, 10000, 10000], [1000, 1010, 1000]]), [split(1, 1000, 200), bonus(1, 1, 1)])
    expect(r.factors).toMatchObject([{ num: 1, den: 10 }])
    expect(r.doubts).toEqual([])
  })
  it('counts an event on a day without a trade from the next day with one', () => {
    expect(fractions(daysOf([[10000, 10000, 10000], [0, 0, 0], [5000, 5000, 5000]]), [bonus(1, 1, 1)])).toEqual([[date(2), 1, 2]])
  })
  it('leaves ordinary days alone, and events before the first day or after the last', () => {
    const days = daysOf([[10000, 10000, 10000], [10400, 10800, 10000], [9000, 8900, 10800]])
    expect(factorsOf(days, [bonus(0, 1, 1), bonus(5, 1, 1)])).toEqual({ factors: [], doubts: [] })
  })
  it('refuses terms that make no sense', () => {
    expect(() => factorsOf(daysOf([[100, 100, 100], [50, 50, 50]]), [split(1, 0, 100)])).toThrow(/2026-12-02/)
  })
})

describe('when the list and the previous close disagree', () => {
  it('uses the bonus when the previous close was left as it was, as with SBCL on 24 Dec 2026', () => {
    const r = factorsOf(daysOf([[30000, 30000, 30000], [10000, 9930, 30000]]), [bonus(1, 2, 1)])
    expect(r.factors).toMatchObject([{ num: 1, den: 3 }])
    expect(r.doubts).toEqual([{ date: date(1), why: 'differs', listed: 1 / 3, reported: 1, used: 1 / 3 }])
  })
  it('does not use an event that the price shows did not happen', () => {
    const r = factorsOf(daysOf([[30000, 30000, 30000], [30100, 30200, 30000]]), [bonus(1, 2, 1)])
    expect(r.factors).toEqual([])
    expect(r.doubts).toMatchObject([{ why: 'differs', used: 1 }])
  })
  it('uses the previous close for a change that is not listed, and says so', () => {
    const r = factorsOf(daysOf([[20000, 20000, 20000], [10000, 10100, 10000]]), [])
    expect(r.factors).toMatchObject([{ num: 1, den: 2, actions: [] }])
    expect(r.doubts).toMatchObject([{ why: 'unlisted', listed: null, reported: 0.5, used: 0.5 }])
  })
  it('takes a demerger from the previous close, or from the opening price when that did not move', () => {
    const demerger: Action = { kind: 'other', exDate: date(1), what: 'Demerger' }
    const moved = factorsOf(daysOf([[10000, 10000, 10000], [8000, 8000, 8000]]), [demerger])
    expect(moved.factors).toMatchObject([{ num: 4, den: 5 }])
    expect(moved.doubts).toEqual([])
    const still = factorsOf(daysOf([[10000, 10000, 10000], [8000, 8000, 10000]]), [demerger])
    expect(still.factors).toMatchObject([{ num: 4, den: 5 }])
    expect(still.doubts).toMatchObject([{ why: 'opened', listed: null, reported: 1, used: 0.8 }])
    // INDIAGLYCO on 2 Sep 2026: 1111.70, then opened at 225 and closed at 236.20. The day itself was up 5%.
    expect(factorsOf(daysOf([[111170, 111170, 111170], [22500, 23620, 111170]]), [demerger]).factors).toMatchObject([{ num: 2250, den: 11117 }])
  })
  it('does not take an opening price for a demerger that shows no fall, or for a rights issue', () => {
    const other = (what: string): Action => ({ kind: 'other', exDate: date(1), what })
    expect(factorsOf(daysOf([[10000, 10000, 10000], [10100, 10000, 10000]]), [other('Demerger')])).toMatchObject({ factors: [], doubts: [{ why: 'no-factor' }] })
    expect(factorsOf(daysOf([[10000, 10000, 10000], [8000, 8000, 10000]]), [other('Rights 3:5 @ Premium Rs 45/-')])).toMatchObject({ factors: [], doubts: [{ why: 'no-factor' }] })
  })
  it('ignores a previous close that is missing or absurd', () => {
    expect(factorsOf(daysOf([[10000, 10000, 10000], [10100, 10100, 0], [10100, 10100, 1]]), [])).toEqual({ factors: [], doubts: [] })
  })
})

describe('adjusted prices', () => {
  // Rs 303.01, then a 2:1 bonus, then a split from Rs 10 to Rs 5.
  const days = daysOf([[30301, 30301, 30301], [10100, 10100, 10100], [5050, 5060, 5050], [5100, 5110, 5060]])
  const { factors } = factorsOf(days, [bonus(1, 2, 1), split(2, 1000, 500)])
  const raw = columns(days, 1000)

  it('show no jump, while the raw ones do, and the raw ones stay as they were', () => {
    const kept = structuredClone(raw)
    const a = adjusted(raw, factors)
    expect(a.c).toEqual([5050, 5050, 5060, 5110]) // 30301 / 6 = 5050.17, 10100 / 2
    expect(a.v).toEqual([6000, 2000, 1000, 1000])
    expect(raw).toEqual(kept)
    expect(raw.c[1] / raw.c[0]).toBeLessThan(0.34)
  })
  it('round once, however many events there are', () => {
    // 101 paise halved twice is 25.25. Rounding at each event would give 51, then 26.
    const cheap = daysOf([[101, 101, 101], [51, 51, 51], [26, 26, 26]])
    const f = factorsOf(cheap, [bonus(1, 1, 1), bonus(2, 1, 1)]).factors
    expect(f).toMatchObject([{ num: 1, den: 2 }, { num: 1, den: 2 }])
    expect(adjusted(columns(cheap), f).c[0]).toBe(25)
    const h = emptyHistory()
    for (const d of cheap) applyDay(h, d.date, [{ id: 'NSE:A', ex: 'NSE', sym: 'A', o: d.o, h: d.o, l: d.o, c: d.c, pc: d.pc, v: 1000 }])
    expect(h.stocks['NSE:A'].c).toEqual([101, 51, 26]) // stored as they were
    expect(adjustedOf(h.dates, h.stocks['NSE:A']).c).toEqual([26, 26, 26]) // 101 x 51/101 x 26/51, from the previous closes
  })
  it('keep days without a trade empty, and do not care in which order the factors come', () => {
    const gap = columns(daysOf([[10000, 10000, 10000], [0, 0, 0], [5000, 5000, 5000]]))
    expect(adjusted(gap, factorsOf(daysOf([[10000, 10000, 10000], [0, 0, 0], [5000, 5000, 5000]]), [bonus(1, 1, 1)]).factors).c).toEqual([5000, 0, 5000])
    expect(adjusted(raw, [...factors].reverse())).toEqual(adjusted(raw, factors))
  })
  it('stay right when many odd factors no longer fit in whole numbers', () => {
    const many = Array.from({ length: 6 }, (_, i) => ({ date: date(i + 1), num: 99991, den: 99989, actions: [] }))
    const a = adjusted({ dates: [date(0)], o: [10_000_000], h: [10_000_000], l: [10_000_000], c: [10_000_000], v: [10_000_000] }, many)
    expect(a.c).toEqual([10_001_200]) // (1 + 2 / 99989) to the 6th is 1.00012002
    expect(a.v).toEqual([9_998_800])
  })
})
