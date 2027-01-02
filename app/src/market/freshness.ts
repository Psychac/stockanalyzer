import { isTradingDay } from '../domain/calendar'

const DAY = 86_400_000
const IST = 5.5 * 3600_000

/**
 * Trading days strictly after `date` up to and including yesterday (IST), i.e. sessions whose files should already be out.
 * Today is left out because its file is published in the evening. A holiday announced at short notice is not known here, so
 * callers should allow some slack.
 */
export function sessionsBehind(date: string, now: number): number {
  const last = Date.parse(`${date}T00:00:00Z`)
  const yesterday = Math.floor((now + IST) / DAY) * DAY - DAY
  let n = 0
  for (let t = last + DAY; t <= yesterday; t += DAY) {
    if (isTradingDay(new Date(t).toISOString().slice(0, 10))) n++
  }
  return n
}

/** Two missed sessions, not one, so a holiday announced late or a late cron run does not raise a false alarm. */
export const STALE_AFTER = 2

export function staleNote(date: string | null | undefined, now = Date.now()): string | null {
  if (!date) return null
  const n = sessionsBehind(date, now)
  return n >= STALE_AFTER ? `This data is ${n} trading days old (latest ${date}). The nightly update may be failing; run an update under Settings, Data and jobs.` : null
}
