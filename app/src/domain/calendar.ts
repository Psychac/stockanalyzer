/**
 * When NSE and BSE trade shares. Shared by the app and the server, so no React and no I/O here. Dates are IST, YYYY-MM-DD.
 *
 * The exchanges publish each year's list in December and sometimes change it later (an election, a moon sighting). A year that is
 * not listed is treated as having no holidays, so anything that would lose data must not rely on a holiday being right: the
 * ingest still asks for the files of a past holiday. The `calendar` job compares this list with NSE's every night and warns.
 *
 * 2026: broker copies of the exchange list that agree with each other, including the election holiday added in January.
 * 2027: NSE circular CMTR78111 of 22 Dec 2026. Holidays on a weekend are left out, as nothing changes on those days.
 */
const HOLIDAYS: Record<string, string> = {
  '2026-01-15': 'Maharashtra municipal elections',
  '2026-01-26': 'Republic Day',
  '2026-03-03': 'Holi',
  '2026-03-26': 'Ram Navami',
  '2026-03-31': 'Mahavir Jayanti',
  '2026-04-03': 'Good Friday',
  '2026-04-14': 'Ambedkar Jayanti',
  '2026-05-01': 'Maharashtra Day',
  '2026-05-28': 'Bakri Id',
  '2026-06-26': 'Muharram',
  '2026-09-14': 'Ganesh Chaturthi',
  '2026-10-02': 'Gandhi Jayanti',
  '2026-10-20': 'Dussehra',
  '2026-11-10': 'Diwali Balipratipada',
  '2026-11-24': 'Guru Nanak Jayanti',
  '2026-12-25': 'Christmas',
  '2027-01-26': 'Republic Day',
  '2027-03-10': 'Id-ul-Fitr',
  '2027-03-22': 'Holi',
  '2027-03-26': 'Good Friday',
  '2027-04-14': 'Ambedkar Jayanti',
  '2027-04-15': 'Ram Navami',
  '2027-04-19': 'Mahavir Jayanti',
  '2027-05-17': 'Bakri Id',
  '2027-06-16': 'Muharram',
}

/** Sessions on a day that would otherwise be closed. `regular`: the usual 09:15 to 15:30; the others are about an hour long. */
const SPECIAL: Record<string, { name: string; regular: boolean }> = {
  '2026-02-01': { name: 'Union Budget', regular: true },
  '2026-11-08': { name: 'Diwali Muhurat trading', regular: false },
  '2027-10-29': { name: 'Diwali Muhurat trading', regular: false },
}

const DAY = 86_400_000
const nextDate = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) + DAY).toISOString().slice(0, 10)

export function isWeekend(date: string): boolean {
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay()
  return dow === 0 || dow === 6
}

/** The holiday that closes the market on a weekday, or null. */
export const holidayOn = (date: string): string | null => (date in SPECIAL || isWeekend(date) ? null : HOLIDAYS[date] ?? null)

/** Is there a session of any length, and so a daily bar? */
export const isTradingDay = (date: string): boolean => date in SPECIAL || (!isWeekend(date) && !(date in HOLIDAYS))

/** Is there a session at the usual hours? */
export const hasRegularHours = (date: string): boolean => (SPECIAL[date] ? SPECIAL[date].regular : isTradingDay(date))

/** A day on which the market does not keep its usual hours. */
export interface CalendarDay { date: string; name: string; kind: 'closed' | 'open' | 'short' }

/** The holidays and special sessions from `date` on, in order. */
export const upcomingDays = (date: string): CalendarDay[] => [
  ...Object.keys(HOLIDAYS).filter(holidayOn).map((d): CalendarDay => ({ date: d, name: HOLIDAYS[d], kind: 'closed' })),
  ...Object.entries(SPECIAL).map(([d, s]): CalendarDay => ({ date: d, name: s.name, kind: s.regular ? 'open' : 'short' })),
].filter(d => d.date >= date).sort((a, b) => a.date.localeCompare(b.date))

/** The last day the lists above cover. */
export const CALENDAR_UNTIL = `${Object.keys(HOLIDAYS).sort().at(-1)!.slice(0, 4)}-12-31`

export interface Holiday { date: string; name: string }

/** Where the exchange's list of holidays differs from the one above, from `today` on. Weekends are closed anyway. */
export function calendarIssues(listed: Holiday[], today: string): string[] {
  const yearOf = (d: string) => d.slice(0, 4)
  const years = new Set(listed.map(h => yearOf(h.date)))
  const unknown = [...years].filter(y => y > yearOf(CALENDAR_UNTIL)).sort()
  const ahead = (d: string) => d >= today && !isWeekend(d) && !unknown.includes(yearOf(d))
  // A day with only an evening session is a holiday to the exchange.
  const added = listed.filter(h => ahead(h.date) && hasRegularHours(h.date))
  const dates = new Set(listed.map(h => h.date))
  const dropped = Object.keys(HOLIDAYS).filter(d => ahead(d) && years.has(yearOf(d)) && holidayOn(d) && !dates.has(d))
  return [
    ...added.map(h => `NSE is closed on ${h.date} (${h.name}), which the app takes for a trading day.`),
    ...dropped.map(d => `The app takes ${d} (${HOLIDAYS[d]}) for a holiday, and NSE does not list it.`),
    ...unknown.map(y => `NSE's list for ${y} is out, and the app does not have that year yet.`),
  ]
}

export function nextTradingDay(date: string): string {
  let d = nextDate(date)
  while (!isTradingDay(d)) d = nextDate(d)
  return d
}
