import type { RegimeConfig } from '../config/schema.js'
import { sma } from './indicators/sma.js'
import type { Candle } from './types.js'

/** The state of the whole market, best first: new trades are fine, take less risk, or take none. */
export const MOODS = ['on', 'caution', 'off'] as const
export type Mood = (typeof MOODS)[number]
export const MOOD_LABEL: Record<Mood, string> = { on: 'Risk-on', caution: 'Caution', off: 'Risk-off' }

export interface Regime {
  mood: Mood
  /** The session on which it switched to this mood. */
  since: number
  /** No switch is in the history there is, so it has lasted at least since `since`. */
  sinceStart: boolean
  /** What the latest session alone says, and for how many sessions in a row it has differed from `mood` in that direction. */
  latest: Mood
  waiting: number
  /** The figures behind the latest session. */
  asOf: number
  close: number
  fast: number
  slow: number
  /** The fast average is lower than it was `turnSessions` ago. */
  falling: boolean
}

/**
 * The mood after the last closed session, or null when the history is too short. One session is Risk-off when the index closes below
 * its slow average, Risk-on when the fast average is above the slow one and not falling, and Caution in between. The mood itself
 * moves only after `holdSessions` sessions in a row on the same side of it, and then no further than all of them agree on.
 */
export const marketRegime = (candles: Candle[], cfg: RegimeConfig): Regime | null => regimeHistory(candles, cfg).at(-1) ?? null

/** The mood after each closed session, from the first that has all the averages. Each one uses nothing from after it. */
export function regimeHistory(candles: Candle[], cfg: RegimeConfig): Regime[] {
  const bars = candles.filter(c => c.closed)
  const closes = bars.map(c => c.c)
  const fast = sma(closes, cfg.fastDays), slow = sma(closes, cfg.slowDays)
  let mood = -1, since = 0, sinceStart = true
  let days: number[] = []
  const out: Regime[] = []
  for (let i = 0; i < bars.length; i++) {
    const f = fast[i], s = slow[i], before = fast[i - cfg.turnSessions]
    if (f === null || s === null || before === null || before === undefined) continue
    const falling = f < before
    const today = closes[i] < s ? 2 : f > s && !falling ? 0 : 1
    if (mood < 0) { mood = today; since = bars[i].t }
    // Sessions in a row on one side of the mood; one on it, or on the other side, starts the count again.
    days = today === mood ? [] : days.length && days[0] > mood === today > mood ? [...days, today] : [today]
    if (days.length >= cfg.holdSessions) {
      mood = today > mood ? Math.min(...days) : Math.max(...days)
      since = bars[i].t
      sinceStart = false
      days = []
    }
    out.push({ mood: MOODS[mood], since, sinceStart, latest: MOODS[today], waiting: days.length, asOf: bars[i].t, close: closes[i], fast: f, slow: s, falling })
  }
  return out
}

const points = (n: number) => Math.round(n).toLocaleString('en-IN')
/** Two averages that would print the same are told apart by their decimals. */
const apart = (n: number, other: number) => (points(n) === points(other) ? n.toFixed(2) : points(n))

/** What to do in this mood. */
export function moodAdvice(mood: Mood, cfg: RegimeConfig): string {
  if (mood === 'off') return 'No new trades. Keep your stops, and do not buy more of what is falling.'
  return mood === 'on' ? 'New trades are fine, within your limits.' : `New trades only with ${cfg.cautionRiskPct}% of your usual risk.`
}

/** The figures that decide it, as sentences. */
export function moodWords(r: Regime, name: string, cfg: RegimeConfig): string {
  const away = (r.close / r.slow - 1) * 100
  return `${name} closed ${Math.abs(away).toFixed(1)}% ${away < 0 ? 'below' : 'above'} its ${cfg.slowDays}-day average. Its ${cfg.fastDays}-day average is ${r.fast > r.slow ? 'above' : r.fast < r.slow ? 'below' : 'level with'} the ${cfg.slowDays}-day one, and ${r.falling ? 'falling' : 'not falling'}.`
}

/** Said while the latest sessions point elsewhere but not for long enough. */
export function waitingWords(r: Regime, cfg: RegimeConfig): string | null {
  if (r.latest === r.mood || !r.waiting) return null
  const left = cfg.holdSessions - r.waiting
  return `The latest close points to ${MOOD_LABEL[r.latest]}. The mood changes if the next ${left === 1 ? 'session agrees' : `${left} sessions agree`}.`
}

export const moodLevels = (r: Regime) => ({ close: points(r.close), fast: apart(r.fast, r.slow), slow: apart(r.slow, r.fast) })
