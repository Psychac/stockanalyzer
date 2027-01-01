import type { Trade } from '../../api/_lib/private/records.js'
import type { BacktestConfig, ScannerDefaults } from '../config/schema.js'
import { isSme, isT2t, type Board } from './board.js'
import { stepUp } from './buying.js'
import { orderCharges } from './charges.js'
import { circuitLock } from './circuit.js'
import { bookOf, resultOf, riskOf, statsOf, type Stats } from './journal.js'
import { regimeHistory } from './regime.js'
import { applyRules, type Refusal, type RuleInput } from './rules.js'
import { makeContext, series } from './scanner.js'
import { istDate } from './time.js'
import type { Strategy, TradePlan } from './trade.js'
import type { Candle, CandleSet, Instrument } from './types.js'

/**
 * Replays the strategies on past days with the rules the app gives today: a signal at one day's close is ordered that evening and
 * filled at the next day's opening. Whatever cannot be known from daily bars is taken as the worse of the possibilities.
 */

/** An entry that was open at a day's close. `traded` is what the stock usually trades a day, in rupees. */
export interface Signal { day: string; instrument: Instrument; strategy: Strategy; plan: TradePlan; traded: number }

/** For each bar, what turns its prices into today's shares: every later split and the like, multiplied. */
function factorsAfter({ candles, events }: Pick<CandleSet, 'candles' | 'events'>): Float64Array {
  const out = new Float64Array(candles.length).fill(1)
  const newest = [...events ?? []].sort((a, b) => b.date.localeCompare(a.date))
  let f = 1, k = 0
  for (let i = candles.length - 1; newest.length && i >= 0; i--) {
    const day = istDate(candles[i].t)
    while (k < newest.length && newest[k].date > day) f *= newest[k++].factor
    out[i] = f
  }
  return out
}

/** Bars before a split that are looked at after it. About what the app holds, and more than any strategy needs. */
const LOOK_BACK = 260
/** The bars before one split at a time, in the shares of that time, each with the bars before it and from which one on they count. */
function* stretches(set: CandleSet): Generator<{ set: CandleSet; from: number }> {
  const f = factorsAfter(set), { candles } = set
  for (let a = 0, b; a < candles.length; a = b) {
    b = a + 1
    while (b < candles.length && f[b] === f[a]) b++
    const start = a && Math.max(0, a - LOOK_BACK)
    const paise = (x: number, by: number) => Math.round(x * by * 100) / 100
    yield { from: a - start, set: { ...set, candles: a === 0 && b === candles.length ? candles : candles.slice(start, b).map((c, i) => {
      const by = f[start + i] / f[a]
      return by === 1 ? c : { ...c, o: paise(c.o, by), h: paise(c.h, by), l: paise(c.l, by), c: paise(c.c, by), v: Math.round(c.v / by) }
    }) } }
  }
}

type Universe = Pick<ScannerDefaults, 'minPrice' | 'minAvgTradedValueCr' | 'includeSme' | 'skipT2t' | 'skipLocked'>
/**
 * Every open entry of one stock from the day `from` on, each judged on the bars up to its own day only. `set` has the prices as
 * traded: in today's shares, one that was split often since would have been too cheap to buy then. `boards` says how it traded when, if that is
 * known; else as it does now.
 */
export function signalsOf(set: CandleSet, strategies: Strategy[], rr: [number, number], from: string, u: Universe, boards?: [date: string, board: Board | ''][]): Signal[] {
  const { instrument } = set
  const barred = (board?: Board) => (isSme(board) && !u.includeSme) || (isT2t(board) && u.skipT2t)
  if (instrument.fund || (!boards && barred(instrument.board))) return []
  const out: Signal[] = []
  const least = Math.min(...strategies.map(s => s.minBars)) - 1
  let next = 0, kept = false
  for (const part of stretches(set)) {
    const { candles } = part.set
    const ctx = makeContext(part.set, null)
    const traded = series(ctx, 'avgTradedValue', { period: 20 })
    for (let i = Math.max(part.from, least); i < candles.length; i++) {
      const value = traded[i]
      if (!candles[i].closed || value === null) continue
      if ((u.minPrice !== null && candles[i].c < u.minPrice) || (u.minAvgTradedValueCr !== null && value < u.minAvgTradedValueCr * 1e7)) continue
      const day = istDate(candles[i].t)
      if (day < from) continue
      while (boards && next < boards.length && boards[next][0] <= day) kept = barred(boards[next++][1] || undefined)
      if (kept) continue
      for (const strategy of strategies) {
        const plan = strategy.evaluate(part.set, { rr }, ctx, i)
        if (plan.state !== 'entry_eligible' || (u.skipLocked && circuitLock(candles.slice(i - 1, i + 1)))) continue
        // Without the words about it, which hold on to all the stock's bars.
        out.push({ day, instrument, strategy, plan: { ...plan, checks: [], summary: '' }, traded: value })
      }
    }
  }
  return out
}

/** One stock's prices as a run needs them, kept small: there can be thousands of stocks with twenty years each. */
export interface Track { on(day: string, since: string): Pick<Candle, 'o' | 'h' | 'l' | 'c'> | undefined; last: string }
const dayNumber = (day: string) => Date.parse(day) / 86_400_000
/** From prices as traded. `on` gives a day's prices in the shares of the day `since`, so a split while a trade is open changes nothing. */
export function trackOf(set: Pick<CandleSet, 'candles' | 'events'>): Track {
  const { candles } = set, n = candles.length
  const days = Int32Array.from(candles, c => dayNumber(istDate(c.t)))
  const prices = new Float64Array(n * 4)
  candles.forEach((c, i) => prices.set([c.o, c.h, c.l, c.c], i * 4))
  const f = set.events?.length ? factorsAfter(set) : null
  const find = (day: string) => {
    const d = dayNumber(day)
    let a = 0, b = n - 1
    while (a <= b) { const m = (a + b) >> 1; if (days[m] === d) return m; if (days[m] < d) a = m + 1; else b = m - 1 }
    return -1
  }
  return {
    last: istDate(candles[n - 1].t),
    on(day, since) {
      const i = find(day)
      if (i < 0) return undefined
      const by = f ? f[i] / f[find(since)] : 1
      const [o, h, l, c] = prices.subarray(i * 4, i * 4 + 4)
      return { o: o * by, h: h * by, l: l * by, c: c * by }
    },
  }
}

export interface Point { day: string; equityPaise: number; index: number }
export interface Run {
  curve: Point[]
  /** Every trade taken, in the journal's own form. Those still open at the end have shares left. */
  trades: Trade[]
  /** Orders that were not filled, because the opening was outside the range or the stock did not trade freely. */
  skipped: number
  refused: Partial<Record<Refusal['rule'], number>>
  /** Trades sold at the last known price, because the stock has none after it. */
  vanished: number
}
export interface Rules extends Omit<RuleInput, 'regime' | 'book' | 'swing'> { backtest: BacktestConfig }
/** What a run is changed by, to see whether its result hangs on small things. */
export interface Twist { slippagePct?: number; /** Multiplies the way to the targets. */ targets?: number; /** Multiplies the longest time held. */ hold?: number }

interface Held { trade: Trade; left: number; days: number; signal: Signal; targets: { price: number; quantity: number }[]; mark: number }
interface Order { signal: Signal; high: number; shares: number }

/** The first day that can be tested, when the market mood is first known. Null when the index is too short. */
export const firstDay = (index: Candle[], rules: Rules): string | null => {
  const first = regimeHistory(index, rules.regimeRules)[0]
  return first ? istDate(first.asOf) : null
}

/** `track` gives a stock's prices. Signals may come in any order. Idle money earns nothing. */
export function simulate(signals: Signal[], track: (id: string) => Track, index: Candle[], rules: Rules, twist: Twist = {}): Run {
  const { charges, backtest: cfg } = rules
  const slip = (twist.slippagePct ?? cfg.slippagePct) / 100
  const moods = regimeHistory(index, rules.regimeRules)
  const byDay = new Map<string, Signal[]>()
  for (const s of signals) { const day = byDay.get(s.day); if (day) day.push(s); else byDay.set(s.day, [s]) }
  const barOf = (s: Signal, day: string) => track(s.instrument.id).on(day, s.day)

  let cash = Math.round(rules.sizing.capital * 100), nextId = 0
  let held: Held[] = [], orders: Order[] = []
  /** The trades that are open or had a sale this month, which is all the limits look at. */
  let recent: Trade[] = []
  const run: Run = { curve: [], trades: [], skipped: 0, refused: {}, vanished: 0 }

  const sell = (h: Held, quantity: number, price: number, day: string) => {
    const amountPaise = Math.round(price * 100 * quantity)
    const chargesPaise = orderCharges('sell', amountPaise, h.signal.instrument.exchange, day, charges).total
    h.trade.exits.push({ date: day, quantity, amountPaise, chargesPaise })
    h.left -= quantity
    cash += amountPaise - chargesPaise
  }
  /** A day on which every trade was at one price is taken as stuck at a limit: nothing is filled. */
  const free = (b: Pick<Candle, 'h' | 'l'>) => b.h > b.l

  for (const regime of moods) {
    const day = istDate(regime.asOf)

    for (const { signal, high, shares } of orders) {
      const { plan, instrument, strategy } = signal
      const b = barOf(signal, day)
      if (!b || !free(b) || b.o > high || b.o < stepUp(plan.brokenBelow) || b.o <= plan.stop) { run.skipped++; continue }
      const amountPaise = Math.round(Math.min(high, b.o * (1 + slip)) * 100 * shares)
      const chargesPaise = orderCharges('buy', amountPaise, instrument.exchange, day, charges).total
      const base = { quantity: shares, amountPaise, chargesPaise, stopPaise: Math.round(plan.stop * 100) }
      const trade: Trade = {
        ...base, id: String(nextId++), account: 'real', instrumentId: instrument.id, name: instrument.name, strategy: { id: strategy.id, version: strategy.version }, configVersion: null,
        opened: day, targetsPaise: plan.targets.map(t => Math.round(t.price * 100)), riskPaise: riskOf(base, instrument.exchange, day, charges), exits: [], note: '', addedAt: 0,
      }
      const lot = instrument.lot ?? 1
      const first = plan.targets.length > 1 ? Math.floor((shares * cfg.firstTargetPct) / 100 / lot) * lot : 0
      const at = plan.targets.map(t => plan.entry + (t.price - plan.entry) * (twist.targets ?? 1))
      const targets = [...(first > 0 ? [{ price: at[0], quantity: first }] : []), ...(shares > first ? [{ price: at.at(-1)!, quantity: shares - first }] : [])]
      cash -= amountPaise + chargesPaise
      run.trades.push(trade)
      recent.push(trade)
      held.push({ trade, left: shares, days: 0, signal, targets, mark: b.o })
    }
    orders = []

    for (const h of held) {
      const { stop } = h.signal.plan
      const over = h.days >= Math.max(1, Math.round(h.signal.strategy.maxHold * (twist.hold ?? 1)))
      const b = barOf(h.signal, day)
      h.days++
      if (!b) {
        if (over && day > track(h.signal.instrument.id).last) { sell(h, h.left, h.mark * (1 - slip), day); run.vanished++ }
        continue
      }
      if (free(b)) {
        // The stop is looked at before the targets: a daily bar does not say which came first.
        if (over || b.o <= stop) sell(h, h.left, b.o * (1 - slip), day)
        else if (b.l <= stop) sell(h, h.left, stop * (1 - slip), day)
        // A price that only touches a target may not have reached your order in the queue.
        else while (h.targets.length && b.h > h.targets[0].price) { const t = h.targets.shift()!; sell(h, t.quantity, Math.max(t.price, b.o), day) }
      }
      h.mark = b.c
    }
    held = held.filter(h => h.left > 0)
    const equity = cash + held.reduce((n, h) => n + Math.round(h.mark * 100) * h.left, 0)
    run.curve.push({ day, equityPaise: equity, index: regime.close })

    const today = byDay.get(day)
    if (!today || equity <= 0) continue
    // The pause after a fall ends with a review, which a test cannot write, so it is left out. So is the cap on swing trades: your other holdings of that time are not known.
    recent = recent.filter(t => resultOf(t).left > 0 || t.exits.at(-1)!.date.slice(0, 7) === day.slice(0, 7))
    const book = { ...bookOf(recent, day), fallPaise: 0 }
    let spare = cash
    const taken = new Set(held.map(h => h.signal.instrument.id))
    const refuse = (rule: Refusal['rule']) => { run.refused[rule] = (run.refused[rule] ?? 0) + 1 }
    // These do not depend on the stock, so they hold for the rest of the day too.
    let shut: Refusal['rule'] | null = null
    for (const signal of [...today].sort((a, b) => b.plan.score - a.plan.score || b.traded - a.traded || a.instrument.id.localeCompare(b.instrument.id))) {
      const { instrument, plan } = signal
      if (taken.has(instrument.id)) continue
      if (shut) { refuse(shut); continue }
      // Room for the charges is left in the cash.
      const maxPositionPct = Math.max(0, Math.min(rules.sizing.maxPositionPct, (spare / equity) * 99.5))
      const r = applyRules(plan, { lot: instrument.lot, exchange: instrument.exchange, day }, { ...rules, sizing: { ...rules.sizing, capital: equity / 100, maxPositionPct }, regime, book, swing: null })
      if (r.refusal) {
        const { rule } = r.refusal
        refuse(rule)
        if (rule === 'regime' || rule === 'month' || rule === 'open') shut = rule
        continue
      }
      if (r.high === null || !r.shares?.shares) continue
      orders.push({ signal, high: r.high, shares: r.shares.shares })
      taken.add(instrument.id)
      // An order counts as a trade at once: that evening you do not know which will be filled.
      book.open++
      book.openRiskPaise += Math.round(r.shares.plannedRisk * 100)
      spare -= Math.round(r.shares.capitalNeeded * 100)
    }
  }
  return run
}

export interface Measure {
  from: string
  to: string
  sessions: number
  years: number
  returnPct: number
  /** Null under a year: a short stretch must not be blown up to a yearly figure. */
  yearlyPct: number | null
  /** The deepest fall from a high, in percent (0 or negative), and the longest stretch below one, in sessions. */
  worstFallPct: number
  longestFall: number
  sharpe: number | null
  index: { returnPct: number; yearlyPct: number | null; worstFallPct: number }
  /** The finished trades that were opened in this stretch. */
  stats: Stats | null
  chargesPaise: number
  /** Money put into trades a year, and paid in charges a year, as a part of the average money there was. */
  turnover: number
  chargesPct: number
}

function falls(values: number[]): { worst: number; longest: number } {
  let top = values[0], worst = 0, longest = 0, since = 0
  for (const v of values) {
    if (v >= top) { top = v; since = 0 } else longest = Math.max(longest, ++since)
    worst = Math.min(worst, (v / top - 1) * 100)
  }
  return { worst, longest }
}

/** What a stretch of a run shows. `curve` starts with the day before it, as what it began with. */
export function measure(curve: Point[], trades: Trade[], index: Candle[]): Measure {
  const first = curve[0], last = curve[curve.length - 1]
  const years = (Date.parse(last.day) - Date.parse(first.day)) / 86_400_000 / 365.25
  const gain = (a: number, b: number) => (b / a - 1) * 100
  const yearly = (a: number, b: number) => (years < 1 ? null : b <= 0 ? -100 : ((b / a) ** (1 / years) - 1) * 100)
  const daily = curve.slice(1).map((p, i) => p.equityPaise / curve[i].equityPaise - 1)
  const mean = daily.reduce((a, b) => a + b, 0) / daily.length
  const spread = Math.sqrt(daily.reduce((a, b) => a + (b - mean) ** 2, 0) / (daily.length - 1))
  const own = falls(curve.map(p => p.equityPaise))
  const mine = trades.filter(t => t.opened > first.day && t.opened <= last.day)
  const average = curve.reduce((n, p) => n + p.equityPaise, 0) / curve.length
  const chargesPaise = mine.reduce((n, t) => n + t.chargesPaise + t.exits.reduce((m, x) => m + x.chargesPaise, 0), 0)
  return {
    from: first.day, to: last.day, sessions: curve.length - 1, years, returnPct: gain(first.equityPaise, last.equityPaise), yearlyPct: yearly(first.equityPaise, last.equityPaise),
    worstFallPct: own.worst, longestFall: own.longest, sharpe: daily.length > 20 && spread > 0 ? (mean / spread) * Math.sqrt(250) : null,
    index: { returnPct: gain(first.index, last.index), yearlyPct: yearly(first.index, last.index), worstFallPct: falls(curve.map(p => p.index)).worst },
    stats: statsOf(mine, index), chargesPaise, turnover: mine.reduce((n, t) => n + t.amountPaise, 0) / average / years, chargesPct: (chargesPaise / average / years) * 100,
  }
}

export interface Report {
  run: Run
  all: Measure
  /** The latest part, by itself. */
  latest: Measure
  /** Why the result says little, or is bad, as sentences. Empty is the best there is. */
  doubts: string[]
  open: number
}

const TWISTS: { name: string; twist: (c: BacktestConfig) => Twist }[] = [
  { name: 'every order is filled 0.2% worse', twist: c => ({ slippagePct: c.slippagePct + 0.2 }) },
  { name: 'targets are 10% nearer', twist: () => ({ targets: 0.9 }) },
  { name: 'targets are 10% further', twist: () => ({ targets: 1.1 }) },
  { name: 'trades are held half as long', twist: () => ({ hold: 0.5 }) },
]

/** One run and everything there is to say about it, or null when fewer than two days can be tested. */
export function report(signals: Signal[], track: (id: string) => Track, index: Candle[], rules: Rules): Report | null {
  const run = simulate(signals, track, index, rules)
  const { curve, trades } = run
  if (curve.length < 3) return null
  const cfg = rules.backtest
  const cut = Math.min(curve.length - 2, Math.floor(curve.length * (1 - cfg.holdoutPct / 100)))
  const all = measure(curve, trades, index), latest = measure(curve.slice(cut), trades, index)
  const n = all.stats?.closed ?? 0
  const doubts: string[] = []
  if (all.years < cfg.minYears) doubts.push(`It covers only ${all.sessions} trading days. A fair test needs at least ${cfg.minYears} years, with good and bad markets.`)
  if (n < cfg.minTrades) doubts.push(`Only ${n} finished trade${n === 1 ? '' : 's'}. With fewer than ${cfg.minTrades}, luck decides much of the result.`)
  if (n && all.returnPct <= 0) doubts.push('It lost money.')
  else if (n) {
    const nets = trades.map(resultOf).filter(r => r.r !== null).map(r => r.netPaise).sort((a, b) => b - a)
    if (nets.slice(cfg.luckyTrades).reduce((a, b) => a + b, 0) <= 0) doubts.push(`Without its best ${cfg.luckyTrades} trades it would have made nothing.`)
    for (const { name, twist } of TWISTS) {
      const end = simulate(signals, track, index, rules, twist(cfg)).curve.at(-1)!.equityPaise
      if (end <= curve[0].equityPaise) doubts.push(`The gain is gone when ${name}.`)
    }
    if (latest.returnPct <= 0) doubts.push(`It lost money in the latest ${cfg.holdoutPct}% of the days.`)
  }
  if (n && all.returnPct <= all.index.returnPct) doubts.push('Just holding the index did as well or better.')
  return { run, all, latest, doubts, open: trades.filter(t => resultOf(t).left > 0).length }
}

/** One finished trade, to look at. */
export interface Sample { id: string; name: string; opened: string; closed: string; netPaise: number }
/** What is kept and shown of a report. Small enough to store and send, however long the test was. */
export interface Summary extends Pick<Report, 'all' | 'latest' | 'doubts' | 'open'>, Pick<Run, 'skipped' | 'refused' | 'vanished'> {
  /** The money at even steps, in paise. */
  curve: number[]
  /** The best three trades and the worst three. */
  samples: Sample[]
  /** Each calendar year, the first and last only from and up to the days tested. */
  years: { year: string; returnPct: number; indexPct: number }[]
}
const POINTS = 400

export function summaryOf({ run, all, latest, doubts, open }: Report): Summary {
  const { curve } = run
  const step = Math.max(1, (curve.length - 1) / (POINTS - 1))
  const at = Array.from({ length: Math.min(curve.length, POINTS) }, (_, i) => curve[Math.round(i * step)].equityPaise)
  const best = run.trades.map(t => ({ t, r: resultOf(t) })).filter(x => x.r.r !== null).sort((a, b) => b.r.netPaise - a.r.netPaise)
  const years: Summary['years'] = []
  let before = curve[0]
  curve.forEach((p, i) => {
    const year = p.day.slice(0, 4)
    if (curve[i + 1]?.day.slice(0, 4) === year) return
    years.push({ year, returnPct: (p.equityPaise / before.equityPaise - 1) * 100, indexPct: (p.index / before.index - 1) * 100 })
    before = p
  })
  return {
    all, latest, doubts, open, skipped: run.skipped, refused: run.refused, vanished: run.vanished, curve: at, years,
    samples: [...new Set([...best.slice(0, 3), ...best.slice(-3)])].map(({ t, r }) => ({ id: t.id, name: t.name, opened: t.opened, closed: r.closed!, netPaise: r.netPaise })),
  }
}
