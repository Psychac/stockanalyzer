import type { Trade } from '../../api/_lib/private/records'
import type { BacktestConfig, ScannerDefaults } from '../config/schema'
import { isSme, isT2t } from './board'
import { stepUp } from './buying'
import { orderCharges } from './charges'
import { circuitLock } from './circuit'
import { bookOf, resultOf, riskOf, statsOf, type Stats } from './journal'
import { regimeHistory } from './regime'
import { applyRules, type Refusal, type RuleInput } from './rules'
import { makeContext, series } from './scanner'
import { istDate } from './time'
import type { Strategy, TradePlan } from './trade'
import type { Candle, CandleSet, Instrument } from './types'

/**
 * Replays the strategies on past days with the rules the app gives today: a signal at one day's close is ordered that evening and
 * filled at the next day's opening. Whatever cannot be known from daily bars is taken as the worse of the possibilities.
 */

/** An entry that was open at a day's close. `traded` is what the stock usually trades a day, in rupees. */
export interface Signal { day: string; instrument: Instrument; strategy: Strategy; plan: TradePlan; traded: number }

type Universe = Pick<ScannerDefaults, 'minPrice' | 'minAvgTradedValueCr' | 'includeSme' | 'skipT2t' | 'skipLocked'>
/** Every open entry of one stock from the day `from` on. Each is judged on the bars up to its own day only. */
export function signalsOf(set: CandleSet, strategies: Strategy[], rr: [number, number], from: string, u: Universe): Signal[] {
  const { instrument, candles } = set
  if (instrument.fund || (isSme(instrument.board) && !u.includeSme) || (isT2t(instrument.board) && u.skipT2t)) return []
  const ctx = makeContext(set, null)
  const traded = series(ctx, 'avgTradedValue', { period: 20 })
  const out: Signal[] = []
  for (let i = Math.min(...strategies.map(s => s.minBars)) - 1; i < candles.length; i++) {
    const day = istDate(candles[i].t), value = traded[i]
    if (day < from || !candles[i].closed || value === null) continue
    if ((u.minPrice !== null && candles[i].c < u.minPrice) || (u.minAvgTradedValueCr !== null && value < u.minAvgTradedValueCr * 1e7)) continue
    for (const strategy of strategies) {
      const plan = strategy.evaluate(set, { rr }, ctx, i)
      if (plan.state !== 'entry_eligible' || (u.skipLocked && circuitLock(candles.slice(i - 1, i + 1)))) continue
      out.push({ day, instrument, strategy, plan, traded: value })
    }
  }
  return out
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

/** `bars` gives a stock's candles. Signals may come in any order. Idle money earns nothing. */
export function simulate(signals: Signal[], bars: (id: string) => Candle[], index: Candle[], rules: Rules, twist: Twist = {}): Run {
  const { charges, backtest: cfg } = rules
  const slip = (twist.slippagePct ?? cfg.slippagePct) / 100
  const moods = regimeHistory(index, rules.regimeRules)
  const byDay = new Map<string, Signal[]>()
  for (const s of signals) { const day = byDay.get(s.day); if (day) day.push(s); else byDay.set(s.day, [s]) }
  const dated = new Map<string, Map<string, Candle>>()
  const barOf = (id: string, day: string) => {
    let m = dated.get(id)
    if (!m) dated.set(id, m = new Map(bars(id).map(b => [istDate(b.t), b])))
    return m.get(day)
  }
  const lastDay = (id: string) => istDate(bars(id).at(-1)!.t)

  let cash = Math.round(rules.sizing.capital * 100), nextId = 0
  let held: Held[] = [], orders: Order[] = []
  const run: Run = { curve: [], trades: [], skipped: 0, refused: {}, vanished: 0 }

  const sell = (h: Held, quantity: number, price: number, day: string) => {
    const amountPaise = Math.round(price * 100 * quantity)
    const chargesPaise = orderCharges('sell', amountPaise, h.signal.instrument.exchange, day, charges).total
    h.trade.exits.push({ date: day, quantity, amountPaise, chargesPaise })
    h.left -= quantity
    cash += amountPaise - chargesPaise
  }
  /** A day on which every trade was at one price is taken as stuck at a limit: nothing is filled. */
  const free = (b: Candle) => b.h > b.l

  for (const regime of moods) {
    const day = istDate(regime.asOf)

    for (const { signal, high, shares } of orders) {
      const { plan, instrument, strategy } = signal
      const b = barOf(instrument.id, day)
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
      held.push({ trade, left: shares, days: 0, signal, targets, mark: b.o })
    }
    orders = []

    for (const h of held) {
      const id = h.signal.instrument.id, stop = h.signal.plan.stop
      const over = h.days >= Math.max(1, Math.round(h.signal.strategy.maxHold * (twist.hold ?? 1)))
      const b = barOf(id, day)
      h.days++
      if (!b) {
        if (over && day > lastDay(id)) { sell(h, h.left, h.mark * (1 - slip), day); run.vanished++ }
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
    const book = { ...bookOf(run.trades, day), fallPaise: 0 }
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
  return {
    from: first.day, to: last.day, sessions: curve.length - 1, years, returnPct: gain(first.equityPaise, last.equityPaise), yearlyPct: yearly(first.equityPaise, last.equityPaise),
    worstFallPct: own.worst, longestFall: own.longest, sharpe: daily.length > 20 && spread > 0 ? (mean / spread) * Math.sqrt(250) : null,
    index: { returnPct: gain(first.index, last.index), yearlyPct: yearly(first.index, last.index), worstFallPct: falls(curve.map(p => p.index)).worst },
    stats: statsOf(mine, index), chargesPaise: mine.reduce((n, t) => n + t.chargesPaise + t.exits.reduce((m, x) => m + x.chargesPaise, 0), 0),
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
export function report(signals: Signal[], bars: (id: string) => Candle[], index: Candle[], rules: Rules): Report | null {
  const run = simulate(signals, bars, index, rules)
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
      const end = simulate(signals, bars, index, rules, twist(cfg)).curve.at(-1)!.equityPaise
      if (end <= curve[0].equityPaise) doubts.push(`The gain is gone when ${name}.`)
    }
    if (latest.returnPct <= 0) doubts.push(`It lost money in the latest ${cfg.holdoutPct}% of the days.`)
  }
  if (n && all.returnPct <= all.index.returnPct) doubts.push('Just holding the index did as well or better.')
  return { run, all, latest, doubts, open: trades.filter(t => resultOf(t).left > 0).length }
}
