import { describe, expect, it } from 'vitest'
import { CALENDAR_UNTIL, hasRegularHours, holidayOn, isTradingDay, nextTradingDay, upcomingDays } from './calendar'
import { isMarketOpen, lastSessionClose, marketPhase, nextOpen, sessionOpen } from './time'
import { aggregate } from './timeframes'
import type { Candle } from './types'

const ist = (s: string) => Date.parse(`${s}:00+05:30`)
const daysOf = (year: number) => {
  const out: string[] = []
  for (let t = Date.UTC(year, 0, 1); t < Date.UTC(year + 1, 0, 1); t += 86_400_000) out.push(new Date(t).toISOString().slice(0, 10))
  return out
}
const bar = (date: string, c: number): Candle => ({ t: sessionOpen(date), o: c, h: c, l: c, c, v: 1, closed: true })

describe('trading calendar', () => {
  it('has as many weekday holidays as the exchange lists', () => {
    expect(daysOf(2026).filter(holidayOn)).toHaveLength(16)
    expect(daysOf(2027).filter(holidayOn)).toHaveLength(9) // ten in the circular; 29 October has the Muhurat session
  })
  it('knows holidays, weekends and special sessions', () => {
    expect(isTradingDay('2026-12-24')).toBe(true)
    expect(isTradingDay('2026-12-25')).toBe(false)
    expect(holidayOn('2026-12-25')).toBe('Christmas')
    expect(isTradingDay('2026-12-26')).toBe(false)
    expect(holidayOn('2026-12-26')).toBeNull()
    expect([isTradingDay('2026-02-01'), hasRegularHours('2026-02-01')]).toEqual([true, true])
    expect([isTradingDay('2026-11-08'), hasRegularHours('2026-11-08')]).toEqual([true, false])
    expect([isTradingDay('2027-10-29'), hasRegularHours('2027-10-29')]).toEqual([true, false])
  })
  it('finds the next session over a long weekend', () => {
    expect(nextTradingDay('2026-12-24')).toBe('2026-12-28')
    expect(nextTradingDay('2026-01-30')).toBe('2026-02-01')
    expect(nextTradingDay('2027-04-13')).toBe('2027-04-16')
  })
  it('lists what is coming, today included, with special sessions in their place', () => {
    expect(upcomingDays('2026-12-25').slice(0, 2)).toEqual([{ date: '2026-12-25', name: 'Christmas', kind: 'closed' }, { date: '2027-01-26', name: 'Republic Day', kind: 'closed' }])
    expect(upcomingDays('2026-11-01').slice(0, 2)).toEqual([{ date: '2026-11-08', name: 'Diwali Muhurat trading', kind: 'short' }, { date: '2026-11-10', name: 'Diwali Balipratipada', kind: 'closed' }])
    expect(upcomingDays('2026-02-01')[0]).toMatchObject({ name: 'Union Budget', kind: 'open' })
    expect(CALENDAR_UNTIL).toBe('2027-12-31')
    expect(upcomingDays('2028-01-01')).toEqual([])
  })
  it('treats a year it has no list for as weekdays', () => {
    expect(isTradingDay('2031-01-01')).toBe(true)
    expect(isTradingDay('2031-01-04')).toBe(false)
  })
})

describe('what follows from it', () => {
  it('is not open on a holiday, but is on the Budget Sunday', () => {
    expect(isMarketOpen(ist('2026-12-25T11:00'))).toBe(false)
    expect(isMarketOpen(ist('2026-02-01T11:00'))).toBe(true)
    expect(isMarketOpen(ist('2026-11-08T11:00'))).toBe(false)
  })
  it('looks past a holiday for the latest finished session', () => {
    expect(lastSessionClose(ist('2026-12-25T18:00'))).toBe(ist('2026-12-24T15:40'))
    expect(lastSessionClose(ist('2026-02-01T18:00'))).toBe(ist('2026-02-01T15:40'))
  })
  it('ends a week with its last session, whichever day that is', () => {
    const closed = (dates: string[], now: string) => aggregate(dates.map(d => bar(d, 10)), '1W', ist(now)).at(-1)!.closed
    expect(closed(['2026-04-01', '2026-04-02'], '2026-04-02T18:00')).toBe(true) // Good Friday is next
    expect(closed(['2026-12-22', '2026-12-23'], '2026-12-23T18:00')).toBe(false)
    expect(closed(['2026-01-29', '2026-01-30'], '2026-01-30T18:00')).toBe(false) // Budget Sunday still to come
  })
})

describe('what the market is doing', () => {
  it('goes through the phases of a day, the closing auction included', () => {
    const at = (time: string) => marketPhase(ist(`2026-12-29T${time}`))
    expect(['08:59', '09:00', '09:14', '09:15', '15:14', '15:15', '15:39', '15:40'].map(at)).toEqual(['closed', 'pre-open', 'pre-open', 'open', 'open', 'closing', 'closing', 'closed'])
  })
  it('knows holidays, weekends and short sessions', () => {
    expect(marketPhase(ist('2026-12-25T11:00'))).toBe('holiday')
    expect(marketPhase(ist('2026-12-26T11:00'))).toBe('closed')
    expect(marketPhase(ist('2026-11-08T11:00'))).toBe('closed') // Muhurat day, at the usual hours
  })
  it('knows when it opens next', () => {
    expect(nextOpen(ist('2026-12-29T09:00'))).toBe(ist('2026-12-29T09:15'))
    expect(nextOpen(ist('2026-12-29T09:15'))).toBe(ist('2026-12-30T09:15'))
    expect(nextOpen(ist('2026-12-24T16:00'))).toBe(ist('2026-12-28T09:15')) // Christmas, then a weekend
  })
})
