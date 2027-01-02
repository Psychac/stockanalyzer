import { listed } from './bets.js'
import { exact } from './buying.js'
import type { PlanCosts } from './charges.js'
import type { Lock } from './circuit.js'
import type { Candle } from './types.js'
import type { Refusal } from './rules.js'
import { isDailyBarClosed, istDate } from './time.js'
import type { Sizing, Strategy, TradePlan } from './trade.js'

/** What the numbers say, in plain words. Every sentence is built from fixed rules, so the same data always reads the same. */

const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 })
/** Prices in a sentence: no needless decimals, and whole rupees from ₹1,000 up. The exact ones are listed under the plan. */
export const say = (n: number) => `₹${inr.format(n >= 1000 ? Math.round(n) : Math.round(n * 10) / 10)}`

/** Smaller moves than this are called flat. */
const FLAT = 0.05

/** A company name without the "Ltd." every one of them ends in. */
export const company = (name: string) => name.replace(/[\s,]+(limited|ltd)\.?\s*$/i, '') || name

export interface MarketFacts {
  name: string
  /** Null when the previous close is not known. */
  changePct: number | null
  live: boolean
  /** The day it is about, when that is not the latest session, e.g. "18 Dec". */
  on?: string | null
  /** How many stocks rose and fell. Leave out when it is from another session than the index. */
  breadth?: { adv: number; dec: number } | null
}
export function marketWords({ name, changePct: x, live, on, breadth }: MarketFacts): string | null {
  const size = x === null ? '' : `${Math.abs(x).toFixed(2)}%${on ? ` on ${on}` : ''}`
  const index = x === null ? null : Math.abs(x) < FLAT ? `${name} ${live ? 'is' : 'was'} flat${on ? ` on ${on}` : ''}` : x > 0 ? `${name} ${live ? 'is up' : 'rose'} ${size}` : `${name} ${live ? 'is down' : 'fell'} ${size}`
  if (!breadth) return index && `${index}.`
  const lead = breadth.adv - breadth.dec
  const most = lead === 0 ? 'as many stocks rose as fell' : lead > 0 ? 'more stocks rose than fell' : 'more stocks fell than rose'
  if (!index) return `${most[0].toUpperCase()}${most.slice(1)}.`
  const against = x !== null && Math.abs(x) >= FLAT && lead !== 0 && x > 0 !== lead > 0
  return `${index}, ${against ? 'but' : 'and'} ${most}.`
}

/** "6 in 10 stocks rose" */
export function breadthWords(adv: number, total: number): string {
  const tenths = Math.round((adv / total) * 10)
  if (tenths === 0) return adv === 0 ? 'No stocks rose' : 'Hardly any stocks rose'
  return tenths === 10 ? (adv === total ? 'Every stock rose' : 'Nearly all stocks rose') : `${tenths} in 10 stocks rose`
}

const RANK: Record<TradePlan['state'], number> = { entry_eligible: 4, setup_forming: 3, missed_entry: 2, watching: 1, data_insufficient: 0 }
/** The plan worth showing first: an open entry, then one that is forming, then one your rules allow, then the best score. */
export const bestPlan = <P extends Pick<TradePlan, 'state' | 'score'> & { refusal?: Refusal | null }>(plans: P[]): P | undefined =>
  [...plans].sort((a, b) => RANK[b.state] - RANK[a.state] || Number(!!a.refusal) - Number(!!b.refusal) || b.score - a.score)[0]

/** An entry that is open now. A signal whose days have run out (old data) is not. */
export const entryOpen = (p: Pick<TradePlan, 'state' | 'validUntil'>, now: number) => p.state === 'entry_eligible' && !isDailyBarClosed(istDate(p.validUntil), now)

/** Why an open entry should wait, though your rules allow it. Null when nothing speaks against it. A lower limit does not stop a purchase. */
export const holdOff = (watched: boolean, lock: Lock | null): string | null => (watched ? 'the exchange has it under surveillance' : lock?.side === 'up' ? 'it looks stuck at its upper limit' : null)

type Tested = Pick<Strategy, 'kind' | 'version' | 'tested'>
/** The result on past prices, if it was made with this version. */
export const testOf = (s: Tested) => (s.tested?.version === s.version ? s.tested : null)
/** How a strategy did on past prices, beside its plan. */
export function testWords(s: Tested): string {
  const t = testOf(s)
  if (!t) return `${s.kind} plans have not been tested on past prices.`
  const did = (n: number) => `${n < 0 ? 'lost' : 'made'} ${Math.abs(n).toFixed(1)}%`
  return `On past prices, ${s.kind} plans ${did(t.yearPct)} a year, while the Nifty 500 ${did(t.indexPct)}.${t.yearPct < 0 ? ' Do not use them with real money.' : ''}`
}
/** The same for all strategies in one sentence, for the foot of a page. */
export function testedWords(all: Tested[]): string {
  const kinds = (of: Tested[]) => listed(of.map(s => s.kind))
  const lost = all.filter(s => (testOf(s)?.yearPct ?? 0) < 0), untested = all.filter(s => !testOf(s))
  return [lost.length && `Tested on past prices, ${kinds(lost)} plans lost money.`, untested.length && `${kinds(untested)} plans have not been tested on past prices.`].filter(Boolean).join(' ')
}

/** What Watching says first. `open`: how many have an entry you may take now. */
export function watchingWords(open: number, all: number): string {
  const of = all === 1 ? 'the one you follow' : `the ${all} you follow`
  return open === 0 ? `No entry is open on ${of}.` : open === all ? `An entry is open on ${of}.` : `An entry is open on ${open} of ${of}.`
}

/** Where a followed stock stands in the list, the most pressing first: one that needs you, any other open entry, one that is forming, the rest, rejected ones. */
export const watchRank = (r: { rejected: boolean; needsYou: boolean; open: boolean; forming: boolean }) => (r.rejected ? 4 : r.needsYou ? 0 : r.open ? 1 : r.forming ? 2 : 3)

type Refusable = TradePlan & { refusal?: Refusal | null }
/** One line about a watched stock, and why its setup must not be taken, if so. `kind` is the strategy's short name, e.g. Breakout. */
export function stockNote(plan: Refusable | undefined, kind: string, candles: Candle[], now: number): string {
  const note = setupNote(plan, kind, candles, now)
  return plan?.refusal && (entryOpen(plan, now) || plan.state === 'setup_forming') ? `${note}, but ${plan.refusal.short}` : note
}
function setupNote(plan: TradePlan | undefined, kind: string, candles: Candle[], now: number): string {
  if (!plan || plan.state === 'data_insufficient') return 'Not enough history yet'
  if (plan.state === 'entry_eligible') return entryOpen(plan, now) ? `${kind} entry is open` : `${kind} entry has expired`
  const last = candles[candles.length - 1].c
  if (plan.state === 'setup_forming') return plan.entry > last ? `${kind} forming, needs a close above ${say(plan.entry)}` : `${kind} forming, not confirmed yet`
  if (plan.state === 'missed_entry') return `${kind} has run too far to enter`
  if (candles.length >= 50) {
    const avg = candles.slice(-50).reduce((a, c) => a + c.c, 0) / 50
    if (last < avg) return 'Below its 50-day average'
  }
  return 'No setup'
}

/** The headline of a stock page: what the strategy sees, and how many of its checks pass. */
export function planHeadline(plan: Refusable, kind: string, candles: Candle[], now: number): string {
  if (plan.state === 'data_insufficient') return 'Not enough history to check this stock.'
  const pass = plan.checks.filter(c => c.pass).length
  const note = plan.state === 'watching' ? `No ${kind.toLowerCase()} setup right now` : stockNote(plan, kind, candles, now)
  return `${note}. ${pass} of ${plan.checks.length} checks pass.`
}

export interface PlanWords {
  title: string
  /** What must happen before the plan counts, if anything. */
  first: string | null
  buy: string
  stop: string
  targets: string[]
  /** Cost and possible loss; null when not even one share fits. */
  cost: string | null
}
/** The plan as sentences. Null when there is no setup to plan for, or its entry has expired. */
export function planWords(plan: TradePlan, sizing: Sizing | null, riskPct: number, last: number, now: number, costs: PlanCosts | null = null, high: number | null = null): PlanWords | null {
  const open = entryOpen(plan, now)
  if ((!open && plan.state !== 'setup_forming') || plan.riskPerShare <= 0 || !sizing) return null
  const n = sizing.shares
  const waits = plan.state === 'setup_forming'
  const at = high !== null ? `for up to ${exact(high)}` : `near ${say(plan.entry)}`
  const most = high !== null ? ' at most' : ''
  return {
    title: waits ? 'If it triggers' : 'If you take it',
    first: !waits ? null : plan.entry > last ? `Wait for a close above ${say(plan.entry)}.` : 'Wait until it is confirmed.',
    buy: n > 0 ? `Buy ${n.toLocaleString('en-IN')} share${n === 1 ? '' : 's'} ${at}.` : `Buy ${at}.`,
    stop: say(plan.stop),
    targets: plan.targets.map(t => say(t.price)),
    cost: n > 0
      ? `Costs${most} about ${rupees(sizing.capitalNeeded)}. You would lose${most} about ${rupees(sizing.plannedRisk)} if stopped${sizing.limitedBy === 'risk' ? `, ${riskPct}% of your capital` : ''}.${costs ? ` Charges add about ${rupees(costs.stoppedPaise / 100)}.` : ''}`
      : null,
  }
}
const rupees = (n: number) => `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(n)}`

/** The latest delivery figure beside the average of the `usualOver` days before it. Null when there is none, as for BSE stocks. */
export function deliveryWords(candles: Candle[], usualOver: number): { pct: number; usual: number | null; t: number } | null {
  const known = candles.filter(c => c.d !== undefined)
  const last = known.at(-1)
  if (!last) return null
  const before = known.slice(-1 - usualOver, -1)
  return { pct: last.d!, usual: before.length === usualOver ? Math.round(before.reduce((a, c) => a + c.d!, 0) / usualOver) : null, t: last.t }
}
