import { hasRegularHours, nextTradingDay, upcomingDays } from './calendar.js'
import type { LeftOut, LeftOutWhy, outcome } from './compare.js'
import type { Upcoming } from './portfolio.js'
import { company } from './words.js'

/** The words and the order of Mine. What it looks like and why: docs/design/yardstick.md, section 3. No I/O here. */

export type SpanKey = '6m' | '1y' | '3y' | 'all'
/** `from`: the first day that counts, null for everything. */
export interface Span { key: SpanKey; label: string; from: string | null }
const BACK: { key: SpanKey; label: string; months: number; words: string }[] = [
  { key: '6m', label: '6M', months: 6, words: 'In the last six months' },
  { key: '1y', label: '1Y', months: 12, words: 'In the last year' },
  { key: '3y', label: '3Y', months: 36, words: 'In the last three years' },
]
function monthsBefore(day: string, months: number): string {
  const [y, m, d] = day.split('-').map(Number)
  const last = new Date(Date.UTC(y, m - months, 0)).getUTCDate()
  return new Date(Date.UTC(y, m - 1 - months, Math.min(d, last))).toISOString().slice(0, 10)
}
/**
 * How far back can be asked for: the times that are shorter than you have held anything, and everything. `oldest`: the first day there
 * are prices for. `first`: your first purchase with a date.
 */
export function spansOf(first: string | null, today: string, oldest: string): Span[] {
  if (!first) return []
  const short = BACK.map(b => ({ key: b.key, label: b.label, from: monthsBefore(today, b.months) })).filter(s => s.from > first && s.from > oldest)
  // Before the first price nothing can be compared, so then "everything" is the longest of the others.
  return first > oldest || !short.length ? [...short, { key: 'all', label: 'All', from: null }] : short
}
/** The one you chose, or the longest there is. */
export const spanFor = (spans: Span[], key: SpanKey): Span | undefined => spans.find(s => s.key === key) ?? spans.at(-1)

const inr = new Intl.NumberFormat('en-IN')
/** For the meaning, so only two figures of it: ₹16,000. */
export function about(paise: number): string {
  const n = Math.abs(paise) / 100
  const step = 10 ** Math.max(0, Math.floor(Math.log10(n || 1)) - 1)
  return `₹${inr.format(Math.round(n / step) * step)}`
}
/** What the comparison means, in rupees. `since`: the day it starts, for everything. */
export function againstWords(o: Pick<ReturnType<typeof outcome>, 'youPaise' | 'thanPaise' | 'aheadPaise' | 'points'>, span: SpanKey, since: string, yardstick: string): string {
  const when = BACK.find(b => b.key === span)?.words ?? `Since ${since}`
  const than = `than the same money in the ${yardstick}`
  if (Math.abs(o.points) < 0.05) return `${when} you did the same as the ${yardstick} with the same money.`
  const more = o.aheadPaise > 0
  if (o.youPaise < 0 && o.thanPaise < 0) return `${when} you lost about ${about(o.aheadPaise)} ${more ? 'less' : 'more'} ${than}.`
  if (o.youPaise < 0) return `${when} you ended about ${about(o.aheadPaise)} behind the same money in the ${yardstick}.`
  return `${when} you made about ${about(o.aheadPaise)} ${more ? 'more' : 'less'} ${than}.`
}
/** "+9.8", with a real minus. */
export const signed = (n: number): string => { const s = Math.abs(n).toFixed(1); return s === '0.0' ? s : `${n > 0 ? '+' : '−'}${s}` }

const WHY: Record<LeftOutWhy, string> = {
  date: 'no purchase date', purchase: 'sold, but no purchase is entered', cost: 'what it cost is not known', price: 'no prices for all of this time', split: 'a split to confirm first',
}
/** What the comparison leaves out, one line for each reason. */
export function leftOutWords(leftOut: LeftOut[]): { why: LeftOutWhy; text: string }[] {
  const order: LeftOutWhy[] = ['date', 'split', 'purchase', 'cost', 'price']
  return order.flatMap(why => {
    const names = [...new Set(leftOut.filter(l => l.why === why).map(l => company(l.name)))]
    return names.length ? [{ why, text: `${names.join(', ')}: ${WHY[why]}.` }] : []
  })
}

/** When prices can move again, while the market is closed: "today at 9:15", "Monday at 9:15". */
export function nextOpening(today: string, before: boolean): string {
  if (before && hasRegularHours(today)) return 'today at 9:15'
  let d = nextTradingDay(today)
  while (!hasRegularHours(d)) d = nextTradingDay(d)
  const at = Date.parse(`${d}T00:00:00Z`), days = Math.round((at - Date.parse(`${today}T00:00:00Z`)) / 86_400_000)
  const say = (o: Intl.DateTimeFormatOptions) => new Date(at).toLocaleDateString('en-GB', { timeZone: 'UTC', ...o })
  return `${days === 1 ? 'tomorrow' : days < 7 ? say({ weekday: 'long' }) : say({ day: 'numeric', month: 'long' })} at 9:15`
}

export interface Coming { date: string; what: string; /** The stock it is about. */ instrumentId?: string }
/** What is ahead: days the market keeps other hours, and shares that become long-term for tax. */
export function comingUp(next: Upcoming[], held: Map<string, number>, today: string, days: number, most = 4): Coming[] {
  const until = new Date(Date.parse(`${today}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)
  const market = upcomingDays(today).map(d => ({ date: d.date, what: d.kind === 'closed' ? `Market closed for ${d.name}` : d.kind === 'short' ? `${d.name}, a short session` : `Market open for ${d.name}` }))
  const tax = next.map(u => ({ date: u.from, instrumentId: u.instrumentId, what: u.quantity === held.get(u.instrumentId) ? `${company(u.name)} becomes long-term for tax` : `${inr.format(u.quantity)} of your ${company(u.name)} ${u.quantity === 1 ? 'becomes' : 'become'} long-term for tax` }))
  return [...market, ...tax].filter(c => c.date <= until).sort((a, b) => a.date.localeCompare(b.date)).slice(0, most)
}
