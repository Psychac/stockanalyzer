import type { Trade } from '../../api/_lib/private/records.js'
import { exact } from './buying.js'
import type { Comparison, outcome } from './compare.js'
import { resultOf } from './journal.js'
import { signed, type SpanKey } from './mine.js'
import { istDate } from './time.js'
import type { TradePlan } from './trade.js'
import type { Candle } from './types.js'
import type { Trend, NotJudged } from './weak.js'
import { entryOpen, testOf, testWords, type PlanWords } from './words.js'

/** What the page of a stock says: one sentence, what to do, and why. The rules are in docs/design/yardstick.md, sections 3 and 16. No I/O here. */

/** What to do, as an order, and its reason. */
export interface Order { head: string; why: string | null; /** A stop was hit. */ stop?: boolean }
export interface CheckLine { what: string; ok: boolean | null; figure: string }

const many = (n: number) => n.toLocaleString('en-IN')
const one = (n: number) => `${Math.abs(n).toFixed(1)}%`
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
/** "28 January", with its year when that is not this one. */
export function dayWords(day: string, today: string): string {
  const [y, m, d] = day.split('-').map(Number)
  return `${d} ${MONTHS[m - 1]}${y === Number(today.slice(0, 4)) ? '' : ` ${y}`}`
}
const monthWords = (day: string, today: string) => dayWords(day, today).replace(/^\d+ /, '')

// ── A trade

/** The target that is next, in rupees, and how many shares to sell there: half while another one follows, then the rest. */
export function nextTarget(t: Trade): { price: number; sell: number } | null {
  const { left } = resultOf(t)
  const at = t.targetsPaise[Math.min(t.exits.length, t.targetsPaise.length - 1)]
  if (at === undefined || left <= 0) return null
  return { price: at / 100, sell: t.exits.length < t.targetsPaise.length - 1 ? Math.ceil(left / 2) : left }
}
/** The room to both sides. `last`: null when there is no price from since it was bought. */
export function roomWords(last: number | null, stop: number, target: number | null): string {
  if (last === null) return 'There is no price since you bought it.'
  if (last <= stop) return `It is at or below your stop of ${exact(stop)}.`
  const fall = `fall ${one((1 - stop / last) * 100)} to your stop`
  if (target === null) return `It can ${fall}.`
  return last >= target ? `It has reached your target of ${exact(target)}, and can ${fall}.` : `It can ${fall}, or rise ${one((target / last - 1) * 100)} to your target.`
}
/** `due`: a split it does not follow yet, so its stop is one for the old shares. */
export function tradeOrder(t: Trade, last: number | null, due: boolean): Order {
  const { left } = resultOf(t), stop = t.stopPaise / 100, next = nextTarget(t)
  const all = left === 1 ? 'your share' : `all ${many(left)}`
  const some = (n: number) => (n === left ? all : n * 2 === left ? 'half' : `${many(n)} of your ${many(left)}`)
  if (due) return { head: 'Confirm the split first.', why: 'Until then your stop and your number of shares may be wrong.' }
  if (last !== null && last <= stop) return { head: `Sell ${all}.`, why: `Your plan says to get out at ${exact(stop)} or lower.`, stop: true }
  if (next && last !== null && last >= next.price) return { head: `Sell ${some(next.sell)}.`, why: `It reached ${exact(next.price)}, as you planned.${next.sell < left ? ' Keep the rest until the next target or your stop.' : ''}` }
  return { head: 'Hold. Nothing to do.', why: `Sell ${all} at ${exact(stop)} or lower.${next ? ` Sell ${some(next.sell)} at ${exact(next.price)}.` : ''}` }
}

// ── Something you own

const WITHIN: Partial<Record<SpanKey, string>> = { '6m': 'in the last six months', '1y': 'in the last year', '3y': 'in the last three years' }
/** `since`: the first purchase that counts. `span`: how far back was compared. `often`: bought on more than one day. */
export function pointsWords(o: Pick<ReturnType<typeof outcome>, 'points'>, yardstick: string, when: { since: string; span: SpanKey; often: boolean; today: string }): string {
  const time = WITHIN[when.span] ?? `since you ${when.often ? 'first ' : ''}bought it in ${monthWords(when.since, when.today)}`
  return `${aheadWords(o.points, yardstick)} ${time}.`
}
function aheadWords(points: number, yardstick: string): string {
  const n = Math.abs(points).toFixed(1)
  return n === '0.0' ? `Level with the ${yardstick}` : `${points > 0 ? 'Ahead of' : 'Behind'} the ${yardstick} by ${n} point${n === '1.0' ? '' : 's'}`
}
/** Why there is no such sentence. */
export function noPointsWords(c: Comparison | null, yardstick: string, minDays: number): string {
  const why = c?.leftOut[0]?.why
  if (!c || why === 'date') return `Say when you bought it, and see whether it does better than the ${yardstick}.`
  if (why) return { purchase: 'Some of what you sold has no purchase, so it cannot be compared.', cost: 'What it cost is not known, so it cannot be compared.', price: 'There are no prices for all of the time you have had it, so it cannot be compared.', split: 'Confirm the split or bonus first, then it can be compared.' }[why]
  return `You bought it less than ${minDays} days ago. That is too early to compare.`
}

/**
 * How many shares to sell so that a stock is no longer over its limit. What you sell leaves the whole as well, so this is enough
 * whether you buy something else with the money or not.
 */
export const trimCount = (quantity: number, pct: number, most: number): number => (pct <= most || most >= 100 ? 0 : Math.min(quantity, Math.ceil(quantity * ((pct - most) / (100 - most)) * (100 / pct) - 1e-9)))

export interface LongFacts {
  quantity: number
  /** What is wrong with the entries, if anything. */
  missing: string | null
  splitDue: boolean
  /** Marked as a trade, with no trade recorded. */
  swing: boolean
  /** Over the limit for one company. */
  over: { pct: number; most: number } | null
  /** Less tax from this day, when that is worth waiting for. */
  waitFor: string | null
  /** What the trend says, when it has been weak for long. */
  weak: string | null
  today: string
}
export function longOrder(f: LongFacts): Order {
  if (f.missing) return { head: 'Correct your entries first.', why: f.missing }
  if (f.splitDue) return { head: 'Confirm the split or bonus first.', why: 'Until then the number of shares may be wrong.' }
  if (f.swing) return { head: 'Write down a stop.', why: 'You marked it as a trade, and a trade needs a price at which you get out. Record it with one, or mark it as long-term under Numbers.' }
  if (f.over) {
    const n = trimCount(f.quantity, f.over.pct, f.over.most)
    return {
      head: `Trim ${many(n)} of your ${many(f.quantity)}${f.waitFor ? `, from ${dayWords(f.waitFor, f.today)}` : ''}.`,
      why: `It is ${one(f.over.pct)} of your long-term holdings. Your most is ${f.over.most}%, so that one company cannot hurt you too much.`,
    }
  }
  if (f.weak) return { head: 'Hold, but buy no more yet.', why: `It ${f.weak}. First find out whether the business has become worse.` }
  return { head: 'Hold. Nothing to do.', why: null }
}

/** Without the health of the business and its price, which come later. `part`: what it is a part of, in percent, null when that is not known. */
export function longChecks(o: { trend: Trend | NotJudged | null; last: number; average: number | null; days: number; size: { pct: number; most: number } | null; sector: { name: string; pct: number; most: number } | null }): CheckLine[] {
  const { trend: t, average: a, size, sector } = o
  const from = a === null ? '' : `${one((o.last / a - 1) * 100)} ${o.last >= a ? 'above' : 'below'} its ${o.days}-day average`
  return [
    { what: 'Trend', ok: a === null || t?.state === 'jump' ? null : o.last >= a, figure: a === null ? `Under ${o.days} days of prices` : t?.state === 'jump' ? 'A large jump in the price may be a split, so this is not known' : `${from}${t && 'sessions' in t && t.sessions ? `, for ${t.orMore ? 'at least ' : ''}${t.sessions} session${t.sessions === 1 ? '' : 's'}` : ''}` },
    ...(size ? [{ what: 'Size', ok: size.pct <= size.most, figure: `${one(size.pct)} of your long-term holdings, your most is ${size.most}%` }] : []),
    { what: 'Sector', ok: sector && sector.pct <= sector.most, figure: sector ? `${sector.name}, ${one(sector.pct)} of your long-term holdings, your most is ${sector.most}%` : 'Its industry is not known' },
  ]
}

// ── Something you do not own

type Judged = TradePlan & { kind: string; refusal?: { why: string } | null }
type Tested = Parameters<typeof testWords>[0]
/** A plan may be right and its kind still a bad idea: the result on past prices decides what is said first. `wait`: why to hold off, if so. */
export function setupOrder(plan: Judged, planned: PlanWords | null, strategy: Tested, now: number, wait: string | null): Order {
  if (plan.state === 'data_insufficient') return { head: 'Nothing to say yet.', why: 'There is not enough history to check this stock.' }
  if (!planned) return { head: 'Nothing to do.', why: plan.summary }
  if (plan.refusal) return { head: 'Do not take this one.', why: plan.refusal.why }
  if (!entryOpen(plan, now)) return { head: planned.first ?? 'Wait.', why: 'Only then does the plan below count.' }
  if (wait) return { head: 'Wait.', why: `An entry is open, but ${wait}.` }
  const t = testOf(strategy)
  if (!t) return { head: 'Try it on paper first.', why: testWords(strategy) }
  if (t.yearPct <= t.indexPct) return { head: 'Leave it, or try it on paper.', why: testWords(strategy) }
  return { head: planned.buy, why: `Get out below ${planned.stop}. Aim for ${planned.targets[0]}.` }
}

// ── The price beside an index

/** Both from 0 percent on the day before `from`, on the days both have. Null with under two such days. */
export interface Beside { days: string[]; you: number[]; than: number[]; points: number }
export function beside(candles: Candle[], index: Candle[], from: string): Beside | null {
  const at = new Map(index.filter(c => c.closed).map(c => [istDate(c.t), c.c]))
  const both = candles.filter(c => c.closed).flatMap(c => { const day = istDate(c.t), than = at.get(day); return than === undefined ? [] : [{ day, you: c.c, than }] })
  const start = Math.max(0, both.findLastIndex(d => d.day < from))
  const used = both.slice(start), first = used[0]
  if (used.length < 2 || !(first.you > 0) || !(first.than > 0)) return null
  const you = used.map(d => (d.you / first.you - 1) * 100), than = used.map(d => (d.than / first.than - 1) * 100)
  return { days: used.map(d => d.day), you, than, points: you.at(-1)! - than.at(-1)! }
}
/** `whole`: there were prices for all of the year. */
export const besideWords = (b: Beside, yardstick: string, whole: boolean, today: string): string => `${aheadWords(b.points, yardstick)} ${whole ? 'in the last year' : `since ${monthWords(b.days[0], today)}`}.`
export const pctWords = (n: number) => `${signed(n)}%`

/** An index against its own long average. */
export function averageWords(last: number, average: number, days: number): string {
  const d = (last / average - 1) * 100
  return Math.abs(d) < 0.05 ? `At its ${days}-day average.` : `${one(d)} ${d > 0 ? 'above' : 'below'} its ${days}-day average.`
}

// ── The list it was opened from

/** Where it stands in that list, and what comes before and after it. Null when it is not in it, or alone. */
export function placeIn(ids: readonly string[], id: string): { at: number; of: number; before: string | null; after: string | null } | null {
  const i = ids.indexOf(id)
  return i < 0 || ids.length < 2 ? null : { at: i + 1, of: ids.length, before: ids[i - 1] ?? null, after: ids[i + 1] ?? null }
}
