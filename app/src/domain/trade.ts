import { isTradingDay } from './calendar'
import { istDate } from './time'
import type { CandleSet, Timeframe } from './types'
import type { EvalContext } from './indicator'
import { makeContext, series } from './scanner'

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
  evaluate: (set: CandleSet, params?: StrategyParams, ctx?: EvalContext) => TradePlan
}

const lastOf = (s: (number | null)[]) => s[s.length - 1]

export function buildTargets(entry: number, stop: number, rr: number[]) {
  const risk = entry - stop
  return rr.map(m => ({ rr: m, price: entry + risk * m }))
}

const DAY = 86_400_000
/** Advance by n trading days. */
function addTradingDays(t: number, n: number) {
  let d = t
  for (let left = n; left > 0;) { d += DAY; if (isTradingDay(istDate(d))) left-- }
  return d
}

function finish(
  st: Strategy, set: CandleSet, params: StrategyParams,
  checks: Check[], state: SignalState, entry: number, zone: [number, number], stop: number, level: number | null, summary: string, brokenBelow = stop,
): TradePlan {
  const totalW = checks.reduce((a, c) => a + c.weight, 0)
  const score = totalW ? (checks.filter(c => c.pass).reduce((a, c) => a + c.weight, 0) / totalW) * 100 : 0
  const risk = entry - stop
  const targets = risk > 0 ? buildTargets(entry, stop, params.rr) : []
  const lastCandle = set.candles[set.candles.length - 1]
  return {
    strategyId: st.id, strategyVersion: st.version, state, entry, entryZone: zone, stop, brokenBelow, targets,
    riskPerShare: Math.max(risk, 0), rewardRisk: risk > 0 ? params.rr[0] : 0, score, checks, summary, level,
    provisional: !lastCandle.closed, asOf: lastCandle.t,
    timeframe: st.timeframe, holding: st.holding, validBars: st.validBars, validUntil: addTradingDays(lastCandle.t, st.validBars),
  }
}

function insufficient(st: Strategy, set: CandleSet, params: StrategyParams, need: number): TradePlan {
  const c = set.candles[set.candles.length - 1]?.c ?? 0
  return finish(st, set, params, [{ label: 'History', pass: false, detail: `Needs ${need} bars, have ${set.candles.length}`, weight: 1 }], 'data_insufficient', c, [c, c], c, null, 'Not enough history to evaluate this strategy.')
}

const pct = (a: number, b: number) => ((a / b - 1) * 100).toFixed(1)
const rs = (n: number) => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/* ── Swing breakout ─────────────────────────────────────────────── */

export const swingBreakout: Strategy = {
  id: 'swing-breakout', version: 1, name: 'Swing breakout', kind: 'Breakout', timeframe: '1D', holding: '5–20 trading days', validBars: 3, minBars: 210,
  description: 'Close above the prior 20-day high with volume confirmation inside an uptrend. Stop sits one ATR below the broken level.',
  evaluate(set, params = DEFAULT_PARAMS, ctx = makeContext(set, null)) {
    if (set.candles.length < this.minBars) return insufficient(this, set, params, this.minBars)
    const n = set.candles.length - 1
    const close = ctx.closes[n]
    const level = lastOf(series(ctx, 'highest', { period: 20 })) as number
    const atr = lastOf(series(ctx, 'atr', { period: 14 })) as number
    const s50 = lastOf(series(ctx, 'sma', { period: 50 })) as number
    const s200 = lastOf(series(ctx, 'sma', { period: 200 })) as number
    const rv = lastOf(series(ctx, 'relVolume', { period: 20 })) as number

    const zone: [number, number] = [level, level + 1 * atr]
    const stop = level - atr
    const trend = close > s50 && s50 > s200
    const broke = close > level
    const volOk = rv >= 1.5
    const notExtended = close <= zone[1]
    const near = !broke && close >= level * 0.97
    const checks: Check[] = [
      { label: 'Uptrend', pass: trend, detail: `Price ${rs(close)}, 50-day average ${rs(s50)}, 200-day average ${rs(s200)}`, weight: 2 },
      { label: 'Closed above its 20-day high', pass: broke, detail: `The high is ${rs(level)}; the close is ${pct(close, level)}% from it`, weight: 3 },
      { label: 'Volume at least 1.5 times the average', pass: volOk, detail: `${rv.toFixed(2)} times the average`, weight: 2 },
      { label: 'Has not run too far above that high', pass: !broke || notExtended, detail: `Up to ${rs(zone[1])} is still close enough, one usual day’s range (ATR)`, weight: 1 },
    ]

    let state: SignalState = 'watching'
    let summary = 'No breakout setup: it is not in an uptrend, or not near its 20-day high.'
    let entry = level
    if (trend && broke && volOk && notExtended) { state = 'entry_eligible'; entry = close; summary = `Closed above ${rs(level)} on ${rv.toFixed(1)} times the usual volume. Buy between ${rs(zone[0])} and ${rs(zone[1])}.` }
    else if (trend && broke && !notExtended) { state = 'missed_entry'; entry = close; summary = 'Broke out, but the price has already run more than one usual day’s range above the high. Buying here widens the risk.' }
    else if (trend && broke && !volOk) { state = 'setup_forming'; entry = close; summary = 'Closed above its 20-day high, but on ordinary volume. Wait for volume to confirm it.' }
    else if (trend && near) { state = 'setup_forming'; summary = `Within 3% of its 20-day high, ${rs(level)}. The trigger is a close above it on strong volume.` }
    // Back below the high it broke out of, the breakout has failed. A pullback fails only at its stop.
    return finish(this, set, params, checks, state, entry, zone, stop, level, summary, level)
  },
}

/* ── Trend pullback ─────────────────────────────────────────────── */

/** How far from its 20-day average, in percent, a price still counts as having come back to it. */
const NEAR_PCT = 2.5

/** Version 2: the entry zone reaches as far above the average as the check allows. It ended 1% above it, so many plans had no room above the last close. */
export const trendPullback: Strategy = {
  id: 'trend-pullback', version: 2, name: 'Trend pullback', kind: 'Pullback', timeframe: '1D', holding: '3–10 trading days', validBars: 2, minBars: 210,
  description: 'Uptrend with a pullback to the 20 EMA and a bullish confirmation bar. Stop sits below the recent 5-day low.',
  evaluate(set, params = DEFAULT_PARAMS, ctx = makeContext(set, null)) {
    if (set.candles.length < this.minBars) return insufficient(this, set, params, this.minBars)
    const n = set.candles.length - 1
    const c = set.candles
    const close = c[n].c
    const ema20 = lastOf(series(ctx, 'ema', { period: 20 })) as number
    const s50 = lastOf(series(ctx, 'sma', { period: 50 })) as number
    const s200 = lastOf(series(ctx, 'sma', { period: 200 })) as number
    const atr = lastOf(series(ctx, 'atr', { period: 14 })) as number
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
    const stop = Math.min(...c.slice(n - 4).map(x => x.l)) - 0.25 * atr
    const checks: Check[] = [
      { label: 'Uptrend', pass: trend, detail: `Price ${rs(close)}, 50-day average ${rs(s50)}, 200-day average ${rs(s200)}`, weight: 3 },
      { label: 'Rose well above its 20-day average first', pass: ran, detail: ran ? 'Closed at least 4% above it in the last 10 days' : 'Never 4% above it in the last 10 days', weight: 1 },
      { label: `Came back to within ${NEAR_PCT}% of that average`, pass: near, detail: `The average (EMA) is ${rs(ema20)}; the close is ${dist.toFixed(1)}% from it`, weight: 2 },
      { label: 'Turned up on the last day', pass: bullish, detail: bullish ? 'Closed above its open and the day before' : 'Did not close above both its open and the day before', weight: 2 },
      { label: 'Momentum (RSI) at least 40 and rising', pass: rsiOk, detail: `${rsi.toFixed(0)}, was ${rsiPrev.toFixed(0)} the day before`, weight: 1 },
    ]
    let state: SignalState = 'watching'
    let summary = 'Not a pullback in an uptrend right now.'
    if (trend && near && bullish && rsiOk) { state = 'entry_eligible'; summary = `Bounced from its 20-day average, ${rs(ema20)}, with momentum turning up.` }
    else if (trend && near) { state = 'setup_forming'; summary = 'Resting near its 20-day average. Waiting for a day that closes up with momentum rising.' }
    const entry = close
    const zone: [number, number] = [Math.min(close, ema20), Math.max(close, ema20 * (1 + NEAR_PCT / 100))]
    return finish(this, set, params, checks, state, entry, zone, stop, ema20, summary)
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
