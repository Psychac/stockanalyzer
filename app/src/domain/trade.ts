import { isTradingDay } from './calendar.js'
import { istDate } from './time.js'
import type { CandleSet, Timeframe } from './types.js'
import type { EvalContext } from './indicator.js'
import { makeContext, series } from './scanner.js'

/** Snapshot states. Persistent lifecycle tracking (target/stop/expired) arrives with the signals table. */
export type SignalState = 'watching' | 'setup_forming' | 'entry_eligible' | 'missed_entry' | 'data_insufficient'

export const STATE_LABEL: Record<SignalState, string> = {
  watching: 'Watching',
  setup_forming: 'Setup forming',
  entry_eligible: 'Entry eligible',
  missed_entry: 'Missed entry',
  data_insufficient: 'Not enough data',
}

export interface Check { label: string; pass: boolean; detail: string; weight: number }

export interface TradePlan {
  strategyId: string
  strategyVersion: number
  state: SignalState
  /** Entry reference price for sizing. For forming setups this is the trigger level. */
  entry: number
  entryZone: [number, number]
  stop: number
  /** Opening below this, the setup is no longer there. */
  brokenBelow: number
  targets: { rr: number; price: number }[]
  riskPerShare: number
  /** Reward/risk of the first target. */
  rewardRisk: number
  /** Share of weighted criteria met, 0–100. A setup score, not a probability. */
  score: number
  checks: Check[]
  summary: string
  /** Horizontal level the setup is built around, when applicable. */
  level: number | null
  /** The signal comes from a candle that has closed. */
  provisional: boolean
  asOf: number
  /** Candle timeframe the plan was evaluated on. */
  timeframe: Timeframe
  /** Typical holding period for this strategy, for display. */
  holding: string
  /** Trading bars the entry stays valid after asOf; the setup expires after that. */
  validBars: number
  /** Approximate expiry timestamp (weekends and exchange holidays skipped). */
  validUntil: number
}

export interface StrategyParams { rr: [number, number] }
export const DEFAULT_PARAMS: StrategyParams = { rr: [2, 3] }

export interface Strategy {
  id: string
  version: number
  name: string
  /** One word for a sentence: "Pullback entry is open". */
  kind: string
  description: string
  timeframe: Timeframe
  /** Typical holding period, e.g. "5–15 trading days". */
  holding: string
  /** Trading bars an entry signal stays valid. */
  validBars: number
  minBars: number
  /** The most sessions a backtest holds a trade before selling it. */
  maxHold: number
  /** What the test of all years gave, in percent a year, beside the Nifty 500. It counts only for the version it was made with. */
  tested?: { version: number; on: string; yearPct: number; indexPct: number }
  /** `at` is the bar to stand on, the latest one if left out. Nothing after it may be used. */
  evaluate: (set: CandleSet, params?: StrategyParams, ctx?: EvalContext, at?: number) => TradePlan
}

export function buildTargets(entry: number, stop: number, rr: number[]) {
  const risk = entry - stop
  return rr.map(m => ({ rr: m, price: entry + risk * m }))
}

const DAY = 86_400_000
const ahead = new Map<number, number>()
/** Advance by n trading days. Remembered, as a backtest asks for the same days for every stock. */
function addTradingDays(t: number, n: number) {
  const key = Math.floor(t / DAY) * 100 + n, known = ahead.get(key)
  if (known !== undefined) return t + known
  let d = t
  for (let left = n; left > 0;) { d += DAY; if (isTradingDay(istDate(d))) left-- }
  ahead.set(key, d - t)
  return d
}
/** A check whose text is only made when it is read: a backtest makes millions of checks and reads none. */
const check = (label: string, pass: boolean, weight: number, detail: () => string): Check => ({ label, pass, weight, get detail() { return detail() } })

function finish(
  st: Strategy, set: CandleSet, at: number, params: StrategyParams,
  checks: Check[], state: SignalState, entry: number, zone: [number, number], stop: number, level: number | null, summary: string, brokenBelow = stop,
): TradePlan {
  const totalW = checks.reduce((a, c) => a + c.weight, 0)
  const score = totalW ? (checks.filter(c => c.pass).reduce((a, c) => a + c.weight, 0) / totalW) * 100 : 0
  const risk = entry - stop
  const targets = risk > 0 ? buildTargets(entry, stop, params.rr) : []
  const lastCandle = set.candles[at]
  return {
    strategyId: st.id, strategyVersion: st.version, state, entry, entryZone: zone, stop, brokenBelow, targets,
    riskPerShare: Math.max(risk, 0), rewardRisk: risk > 0 ? params.rr[0] : 0, score, checks, summary, level,
    provisional: !lastCandle.closed, asOf: lastCandle.t,
    timeframe: st.timeframe, holding: st.holding, validBars: st.validBars, validUntil: addTradingDays(lastCandle.t, st.validBars),
  }
}

function insufficient(st: Strategy, set: CandleSet, at: number, params: StrategyParams, need: number): TradePlan {
  const c = set.candles[at]?.c ?? 0
  return finish(st, set, at, params, [{ label: 'History', pass: false, detail: `Needs ${need} bars, have ${at + 1}`, weight: 1 }], 'data_insufficient', c, [c, c], c, null, 'Not enough history to evaluate this strategy.')
}

const pct = (a: number, b: number) => ((a / b - 1) * 100).toFixed(1)
const two = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const rs = (n: number) => two.format(n)

/* ── Swing breakout ─────────────────────────────────────────────── */

export const swingBreakout: Strategy = {
  id: 'swing-breakout', version: 1, name: 'Swing breakout', kind: 'Breakout', timeframe: '1D', holding: '5–20 trading days', validBars: 3, maxHold: 20, minBars: 210,
  tested: { version: 1, on: '2027-01-01', yearPct: -3.2, indexPct: 12 },
  description: 'Close above the prior 20-day high with volume confirmation inside an uptrend. Stop sits one ATR below the broken level.',
  evaluate(set, params = DEFAULT_PARAMS, ctx = makeContext(set, null), n = set.candles.length - 1) {
    if (n + 1 < this.minBars) return insufficient(this, set, n, params, this.minBars)
    const close = ctx.closes[n]
    const level = series(ctx, 'highest', { period: 20 })[n] as number
    const atr = series(ctx, 'atr', { period: 14 })[n] as number
    const s50 = series(ctx, 'sma', { period: 50 })[n] as number
    const s200 = series(ctx, 'sma', { period: 200 })[n] as number
    const rv = series(ctx, 'relVolume', { period: 20 })[n] as number

    const zone: [number, number] = [level, level + 1 * atr]
    const stop = level - atr
    const trend = close > s50 && s50 > s200
    const broke = close > level
    const volOk = rv >= 1.5
    const notExtended = close <= zone[1]
    const near = !broke && close >= level * 0.97
    const checks: Check[] = [
      check('Uptrend', trend, 2, () => `Price ${rs(close)}, 50-day average ${rs(s50)}, 200-day average ${rs(s200)}`),
      check('Closed above its 20-day high', broke, 3, () => `The high is ${rs(level)}; the close is ${pct(close, level)}% from it`),
      check('Volume at least 1.5 times the average', volOk, 2, () => `${rv.toFixed(2)} times the average`),
      check('Has not run too far above that high', !broke || notExtended, 1, () => `Up to ${rs(zone[1])} is still close enough, one usual day’s range (ATR)`),
    ]

    let state: SignalState = 'watching'
    let summary = 'No breakout setup: it is not in an uptrend, or not near its 20-day high.'
    let entry = level
    if (trend && broke && volOk && notExtended) { state = 'entry_eligible'; entry = close; summary = `Closed above ${rs(level)} on ${rv.toFixed(1)} times the usual volume. Buy between ${rs(zone[0])} and ${rs(zone[1])}.` }
    else if (trend && broke && !notExtended) { state = 'missed_entry'; entry = close; summary = 'Broke out, but the price has already run more than one usual day’s range above the high. Buying here widens the risk.' }
    else if (trend && broke && !volOk) { state = 'setup_forming'; entry = close; summary = 'Closed above its 20-day high, but on ordinary volume. Wait for volume to confirm it.' }
    else if (trend && near) { state = 'setup_forming'; summary = `Within 3% of its 20-day high, ${rs(level)}. The trigger is a close above it on strong volume.` }
    // Back below the high it broke out of, the breakout has failed. A pullback fails only at its stop.
    return finish(this, set, n, params, checks, state, entry, zone, stop, level, summary, level)
  },
}

/* ── Trend pullback ─────────────────────────────────────────────── */

/** How far from its 20-day average, in percent, a price still counts as having come back to it. */
const NEAR_PCT = 2.5

/** Version 2: the entry zone reaches as far above the average as the check allows. It ended 1% above it, so many plans had no room above the last close. */
export const trendPullback: Strategy = {
  id: 'trend-pullback', version: 2, name: 'Trend pullback', kind: 'Pullback', timeframe: '1D', holding: '3–10 trading days', validBars: 2, maxHold: 10, minBars: 210,
  tested: { version: 2, on: '2027-01-01', yearPct: -1.9, indexPct: 12 },
  description: 'Uptrend with a pullback to the 20 EMA and a bullish confirmation bar. Stop sits below the recent 5-day low.',
  evaluate(set, params = DEFAULT_PARAMS, ctx = makeContext(set, null), n = set.candles.length - 1) {
    if (n + 1 < this.minBars) return insufficient(this, set, n, params, this.minBars)
    const c = set.candles
    const close = c[n].c
    const ema20 = series(ctx, 'ema', { period: 20 })[n] as number
    const s50 = series(ctx, 'sma', { period: 50 })[n] as number
    const s200 = series(ctx, 'sma', { period: 200 })[n] as number
    const atr = series(ctx, 'atr', { period: 14 })[n] as number
    const rsiS = series(ctx, 'rsi', { period: 14 })
    const rsi = rsiS[n] as number
    const rsiPrev = rsiS[n - 1] as number
    const emaS = series(ctx, 'ema', { period: 20 })

    let ran = false
    for (let i = n - 10; i < n; i++) if (c[i].c >= (emaS[i] as number) * 1.04) ran = true

    const dist = (close / ema20 - 1) * 100
    const trend = s50 > s200 && close > s50
    const near = Math.abs(dist) <= NEAR_PCT
    const bullish = close > c[n].o && close > c[n - 1].c
    const rsiOk = rsi >= 40 && rsi > rsiPrev
    const stop = Math.min(...c.slice(n - 4, n + 1).map(x => x.l)) - 0.25 * atr
    const checks: Check[] = [
      check('Uptrend', trend, 3, () => `Price ${rs(close)}, 50-day average ${rs(s50)}, 200-day average ${rs(s200)}`),
      check('Rose well above its 20-day average first', ran, 1, () => ran ? 'Closed at least 4% above it in the last 10 days' : 'Never 4% above it in the last 10 days'),
      check(`Came back to within ${NEAR_PCT}% of that average`, near, 2, () => `The average (EMA) is ${rs(ema20)}; the close is ${dist.toFixed(1)}% from it`),
      check('Turned up on the last day', bullish, 2, () => bullish ? 'Closed above its open and the day before' : 'Did not close above both its open and the day before'),
      check('Momentum (RSI) at least 40 and rising', rsiOk, 1, () => `${rsi.toFixed(0)}, was ${rsiPrev.toFixed(0)} the day before`),
    ]
    let state: SignalState = 'watching'
    let summary = 'Not a pullback in an uptrend right now.'
    if (trend && near && bullish && rsiOk) { state = 'entry_eligible'; summary = `Bounced from its 20-day average, ${rs(ema20)}, with momentum turning up.` }
    else if (trend && near) { state = 'setup_forming'; summary = 'Resting near its 20-day average. Waiting for a day that closes up with momentum rising.' }
    const entry = close
    const zone: [number, number] = [Math.min(close, ema20), Math.max(close, ema20 * (1 + NEAR_PCT / 100))]
    return finish(this, set, n, params, checks, state, entry, zone, stop, ema20, summary)
  },
}

export const STRATEGIES: Strategy[] = [swingBreakout, trendPullback]

/* ── Position sizing ────────────────────────────────────────────── */

export interface SizingInput {
  capital: number
  riskPct: number
  entry: number
  stop: number
  /** Cap a single position at this % of capital. */
  maxPositionPct: number
  /** Shares are bought in multiples of this. */
  lot?: number
}

export interface Sizing {
  shares: number
  /** Theoretical loss if stopped out at the stop price, excluding costs and gaps. */
  plannedRisk: number
  riskBudget: number
  capitalNeeded: number
  limitedBy: 'risk' | 'capital' | 'invalid'
}

/** shares = floor(risk budget / risk per share), capped by position size and capital, in whole lots. */
export function sizePosition(i: SizingInput): Sizing {
  const riskPerShare = i.entry - i.stop
  const riskBudget = (i.capital * i.riskPct) / 100
  if (!(riskPerShare > 0) || !(i.entry > 0)) return { shares: 0, plannedRisk: 0, riskBudget, capitalNeeded: 0, limitedBy: 'invalid' }
  const byRisk = Math.floor(riskBudget / riskPerShare)
  const byCapital = Math.floor((i.capital * i.maxPositionPct) / 100 / i.entry)
  const lot = i.lot ?? 1
  const shares = Math.max(0, Math.floor(Math.min(byRisk, byCapital) / lot) * lot)
  const capitalNeeded = shares * i.entry
  return {
    shares, riskBudget, plannedRisk: shares * riskPerShare, capitalNeeded, limitedBy: byCapital < byRisk ? 'capital' : 'risk',
  }
}
