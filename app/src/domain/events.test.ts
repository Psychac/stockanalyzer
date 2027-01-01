import { describe, expect, it } from 'vitest'
import { eventMarks, eventWords } from './events'
import { sessionOpen } from './time'
import { aggregate } from './timeframes'
import type { CandleSet, PriceEvent } from './types'

const days = ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-28', '2026-12-29']
const bonus: PriceEvent = { date: '2026-12-24', factor: 1 / 3, what: 'Bonus 2:1' }
const set = (events?: PriceEvent[]): CandleSet => ({
  instrument: { id: 'NSE:SBCL', exchange: 'NSE', symbol: 'SBCL', name: 'SBCL', sector: '', kind: 'equity' }, timeframe: '1D', source: 'market', asOf: 0,
  candles: days.map(d => ({ t: sessionOpen(d), o: 1, h: 1, l: 1, c: 1, v: 1, closed: true })), events,
})

describe('splits and bonuses on the chart', () => {
  it('are on their own day', () => expect(eventMarks(set([bonus]))).toEqual([{ at: 3, label: 'Bonus', event: bonus }]))
  it('are in the week or month they fall in', () => {
    const daily = set([bonus, { ...bonus, date: '2026-12-29' }])
    const marks = (tf: '1W' | '1M') => eventMarks({ ...daily, timeframe: tf, candles: aggregate(daily.candles, tf, sessionOpen('2026-12-31')) }).map(m => m.at)
    expect(marks('1W')).toEqual([0, 1])
    expect(marks('1M')).toEqual([0, 0])
  })
  it('are left out when no price before them is shown', () => {
    expect(eventMarks(set([{ ...bonus, date: days[0] }]))).toEqual([])
    expect(eventMarks(set())).toEqual([])
  })
  it('say what happened, or that it is not known', () => {
    expect(eventWords(bonus, '24 Dec 2026')).toBe('Bonus 2:1 on 24 Dec 2026.')
    expect(eventMarks(set([{ ...bonus, what: null }]))[0].label).toBe('Adjusted')
    expect(eventMarks(set([{ ...bonus, what: 'Split, ₹10 to ₹2 and Bonus 3:1' }]))[0].label).toBe('Split')
    expect(eventWords({ date: days[3], factor: 0.9, what: null }, '24 Dec 2026')).toBe('The exchange changed the price by -10% on 24 Dec 2026; the reason is not known.')
  })
})
