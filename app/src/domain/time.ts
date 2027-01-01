import { hasRegularHours, holidayOn } from './calendar.js'

/** Indian market time. IST is a fixed +05:30 offset with no DST, so plain arithmetic is exact. */
export const IST_OFFSET_MS = 5.5 * 3600 * 1000
const MIN = 60_000
const DAY = 24 * 60 * MIN

/**
 * A regular day on NSE and BSE, in minutes after IST midnight. All stocks trade until 15:30. Since 3 Aug 2026 those that have
 * futures and options then get their close from an auction, which ends at a random moment from 15:38 to 15:40.
 */
const PRE_OPEN_MIN = 9 * 60
const OPEN_MIN = 9 * 60 + 15
const AUCTION_MIN = 15 * 60 + 30
/** The auction's end and five minutes for its prices to arrive. From here on the daily bar is final. */
const FINAL_MIN = 15 * 60 + 45

/** Each day's date once worked out: a backtest asks for the same few hundred a million times. */
const dates = new Map<number, string>()
/** YYYY-MM-DD in Asia/Kolkata. */
export function istDate(t: number): string {
  const day = Math.floor((t + IST_OFFSET_MS) / DAY)
  let date = dates.get(day)
  if (!date) dates.set(day, date = new Date(day * DAY).toISOString().slice(0, 10))
  return date
}

/** Minutes after IST midnight. */
function istMinutes(t: number) {
  const d = new Date(t + IST_OFFSET_MS)
  return d.getUTCHours() * 60 + d.getUTCMinutes()
}

/** UTC epoch ms of the IST wall-clock moment `minutes` after midnight on `date`. */
function istMoment(date: string, minutes: number): number {
  return Date.parse(`${date}T00:00:00Z`) - IST_OFFSET_MS + minutes * MIN
}

/** Canonical start-of-bar timestamp for a daily candle: the 09:15 IST open of that date. */
export const sessionOpen = (date: string) => istMoment(date, OPEN_MIN)

export type Phase = 'pre-open' | 'open' | 'closing' | 'closed' | 'holiday'

/** What the market is doing. A short special session (Muhurat trading) counts as closed, as its hours differ every year. */
export function marketPhase(now: number): Phase {
  const date = istDate(now)
  if (holidayOn(date)) return 'holiday'
  const min = istMinutes(now)
  if (!hasRegularHours(date) || min < PRE_OPEN_MIN || min >= FINAL_MIN) return 'closed'
  return min < OPEN_MIN ? 'pre-open' : min < AUCTION_MIN ? 'open' : 'closing'
}

/** True while prices can still change, the closing auction included. Live prices are only asked for then. */
export function isMarketOpen(now: number): boolean {
  const phase = marketPhase(now)
  return phase === 'open' || phase === 'closing'
}

/** When the next regular session opens (epoch ms). */
export function nextOpen(now: number): number {
  let date = istDate(now)
  while (!hasRegularHours(date) || sessionOpen(date) <= now) date = istDate(sessionOpen(date) + DAY)
  return sessionOpen(date)
}

/** Is the daily bar for `date` final at time `now`? */
export function isDailyBarClosed(date: string, now: number): boolean {
  return now >= istMoment(date, FINAL_MIN)
}

/** When the most recent regular session became final (epoch ms). */
export function lastSessionClose(now: number): number {
  let date = istDate(now)
  for (let i = 0; i < 8; i++) {
    const close = istMoment(date, FINAL_MIN)
    if (hasRegularHours(date) && close <= now) return close
    date = istDate(Date.parse(`${date}T00:00:00Z`) - DAY)
  }
  return now
}

/** FYERS access tokens lapse at 06:30 IST each day. Returns the next such moment after `now`. */
export function nextTokenExpiry(now: number): number {
  const today = istMoment(istDate(now), 6 * 60 + 30)
  return now < today ? today : today + DAY
}
