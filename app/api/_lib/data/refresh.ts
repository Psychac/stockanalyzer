import { isTradingDay } from '../../../src/domain/calendar.js'

/**
 * When published data is behind the market, shared by the server (enforces it) and the app (decides whether to ask). Pure, so it
 * can be tested without Blob. Everything is by IST date and clock, never by an exchange's own close time: a special session
 * (Muhurat trading) just produces a bar dated that day, which is all the checks look at.
 */
const IST = 5.5 * 3600_000
/** Daily bars are final a little after the 15:30 close. */
const CLOSE_MINUTES = 15 * 60 + 45
/** Between automatic attempts, however many people open the app. */
export const REFRESH_COOLDOWN_MS = 10 * 60_000
/** The same when only the surveillance list is missing: it may not come at all, and nothing else waits for it. */
const SURVEILLANCE_COOLDOWN_MS = 60 * 60_000
/** NSE's list came out at 19:40 and 19:55 on the days checked. */
const SURVEILLANCE_MINUTES = 19 * 60 + 30
export const REFRESH_STATE_FILE = 'refresh-state.json'

export const istDate = (now: number) => new Date(now + IST).toISOString().slice(0, 10)

/** A trading day, from shortly after the close. */
export function afterClose(now: number): boolean {
  const d = new Date(now + IST)
  return isTradingDay(istDate(now)) && d.getUTCHours() * 60 + d.getUTCMinutes() >= CLOSE_MINUTES
}

export interface Published { latestDate: string | null; latest?: { NSE?: string; BSE?: string }; indices: { date: string } | null; surveillance?: { date: string } | null }

/** The last published session of one exchange, or ''. Manifests from before each had its own only have the shared one. */
export const latestOf = (m: Pick<Published, 'latestDate' | 'latest'>, ex: 'NSE' | 'BSE'): string => (m.latest ? m.latest[ex] : m.latestDate) ?? ''

/** The exchanges that are behind the other one. */
export const lagging = (m: Pick<Published, 'latestDate' | 'latest'>) => (['NSE', 'BSE'] as const).filter(ex => latestOf(m, ex) < (m.latestDate ?? ''))

/**
 * After the close, anything published before today may have a newer version waiting. Indices that end before the stocks do,
 * and an exchange that is behind the other, are known to be late, so they are asked for at any hour.
 */
export function needsRefresh(m: Published | null, now: number): boolean {
  return pricesBehind(m, now) || surveillanceBehind(m, now)
}

/** How long to wait after the last attempt. */
export const cooldownFor = (m: Published | null, now: number) => (pricesBehind(m, now) ? REFRESH_COOLDOWN_MS : SURVEILLANCE_COOLDOWN_MS)

/** From the evening of the last NSE session. The first list ever comes with the nightly run. */
function surveillanceBehind(m: Published | null, now: number): boolean {
  if (!m?.surveillance) return false
  const day = latestOf(m, 'NSE')
  return m.surveillance.date < day && now >= Date.parse(`${day}T00:00:00Z`) - IST + SURVEILLANCE_MINUTES * 60_000
}

function pricesBehind(m: Published | null, now: number): boolean {
  if (m?.latestDate && ((m.indices?.date ?? '') < m.latestDate || lagging(m).length)) return true
  if (!afterClose(now)) return false
  const today = istDate(now)
  return !m || (m.latestDate ?? '') < today || (m.indices?.date ?? '') < today
}
