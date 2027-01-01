import { stepAt } from './circuit.js'

/**
 * Splits, bonuses and the like, kept apart from the prices. Raw prices are never changed: each event is a factor, and adjusted
 * prices are worked out from the raw ones in a single step, so rounding never adds up and either can be shown.
 *
 * The nightly job finds the factors (api/_lib/data/actions.ts) and publishes them beside the raw prices; the app adjusts.
 */

/** What the exchange's list says happened. Dividends are not part of it: exchanges do not adjust prices for ordinary ones. */
export type Action = { exDate: string } & (
  /** Face value before and after, in paise. After is the larger one when shares are merged. */
  | { kind: 'split'; from: number; to: number }
  /** `free` new shares for every `held`: a 2:1 bonus is free 2, held 1. */
  | { kind: 'bonus'; free: number; held: number }
  /** A rights issue, demerger and so on: the terms alone do not give the factor. */
  | { kind: 'other'; what: string }
)

/** Prices before `date` are multiplied by num / den, volumes by den / num, so the rupees traded stay the same. */
export interface Factor { date: string; num: number; den: number; actions: Action[] }

/** Something a person should look at. `used` is what was chosen, 1 being no change. */
export interface Doubt {
  date: string
  why:
    /** The previous close moved, and the list has nothing for it. */
    | 'unlisted'
    /** The list and the previous close disagree. The one nearer to where trading opened was used. */
    | 'differs'
    /** A rights issue or demerger is listed, but the previous close did not move. */
    | 'no-factor'
    /** A demerger is listed, but the previous close did not move. The opening price was used. */
    | 'opened'
  listed: number | null
  reported: number
  used: number
}

/** One trading day as the exchange gave it, in paise. `pc` is the previous close it reports, 0 when unknown. */
export interface RawDay { date: string; o: number; c: number; pc: number }

/** One stock's days in columns, in paise. A close of 0 is a day without a trade. */
export interface Columns { dates: string[]; o: number[]; h: number[]; l: number[]; c: number[]; v: number[] }

type Fraction = [num: number, den: number]
const ONE: Fraction = [1, 1]

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)

/** Exact, unless many odd fractions meet and no longer fit in whole numbers; then as exact as a number can be. */
function times([a, b]: Fraction, [c, d]: Fraction): Fraction {
  const num = a * c, den = b * d
  if (!Number.isSafeInteger(num) || !Number.isSafeInteger(den)) return [num / den, 1]
  const g = gcd(num, den)
  return [num / g, den / g]
}

function fractionOf(a: Action): Fraction | null {
  if (a.kind === 'other') return null
  const f: Fraction = a.kind === 'split' ? [a.to, a.from] : [a.held, a.held + a.free]
  if (!f.every(x => Number.isSafeInteger(x) && x > 0)) throw new Error(`Not a usable ${a.kind} on ${a.exDate}`)
  return times(ONE, f)
}

/** A previous close this near to the last one has not moved. */
const SAME = 0.0005
/** Beyond these a reported previous close is a mistake, not an event. */
const LEAST = 0.01, MOST = 100
/** What is left of a company after a demerger trades from a price found in an auction that morning, so the opening tells its size. */
const DEMERGER = /de-?merger|spin.?off/i
/** Prices moved in steps of 5 paise before April 2025, whatever the price. */
const OLD_STEP = 5

/**
 * The factor for one day, given the last raw close before it and what is listed since then. When the list and the previous close
 * agree, the list's fraction is used: it is exact, while the previous close is rounded to a price step.
 */
export function factorOn(last: number, day: RawDay, actions: Action[]): { factor: Factor | null; doubt: Doubt | null } {
  const { date, pc } = day
  const ratio = pc / last
  const moved = Math.abs(ratio - 1) > SAME && ratio > LEAST && ratio < MOST
  const reported: Fraction = moved ? times(ONE, [pc, last]) : ONE
  const known = actions.map(fractionOf).filter(f => f !== null)
  const listed = known.length ? known.reduce(times, ONE) : null
  const unpriced = known.length < actions.length

  let used = reported
  let why: Doubt['why'] | null = null
  if (listed) {
    const due = (last * listed[0]) / listed[1]
    if (pc > 0 && Math.abs(pc - due) <= Math.max(OLD_STEP, stepAt(pc))) used = listed
    else if (!(unpriced && moved)) {
      // Either can be wrong: a previous close left as it was, or an event that was put off. Where trading opened tells.
      const opened = (day.o || day.c) / last
      const off = ([n, d]: Fraction) => Math.abs(Math.log((opened * d) / n))
      used = off(listed) < off(reported) ? listed : reported
      why = 'differs'
    }
  } else if (moved && !unpriced) why = 'unlisted'
  else if (unpriced && !moved) {
    const parted = actions.every(a => a.kind === 'other' && DEMERGER.test(a.what)) && day.o > 0 && day.o < last && day.o / last > LEAST
    if (parted) used = times(ONE, [day.o, last])
    why = parted ? 'opened' : 'no-factor'
  }

  const value = ([n, d]: Fraction) => n / d
  return {
    factor: used[0] === used[1] ? null : { date, num: used[0], den: used[1], actions },
    doubt: why && { date, why, listed: listed && value(listed), reported: value(reported), used: value(used) },
  }
}

/** Every factor in a stock's history. An event on a day the stock did not trade counts from the next day it did. */
export function factorsOf(days: RawDay[], actions: Action[]): { factors: Factor[]; doubts: Doubt[] } {
  const factors: Factor[] = [], doubts: Doubt[] = []
  let before: RawDay | null = null
  for (const day of days) {
    if (day.c <= 0) continue
    if (before) {
      const since = before.date
      const { factor, doubt } = factorOn(before.c, day, actions.filter(a => a.exDate > since && a.exDate <= day.date))
      if (factor) factors.push(factor)
      if (doubt) doubts.push(doubt)
    }
    before = day
  }
  return { factors, doubts }
}

/** The adjusted copy of raw prices. The raw ones are left as they are. */
export function adjusted(raw: Columns, factors: Pick<Factor, 'date' | 'num' | 'den'>[]): Columns {
  const out: Columns = { dates: raw.dates, o: [...raw.o], h: [...raw.h], l: [...raw.l], c: [...raw.c], v: [...raw.v] }
  const newest = [...factors].sort((a, b) => (a.date < b.date ? 1 : -1))
  let k = 0
  let f = ONE
  for (let i = raw.dates.length - 1; i >= 0; i--) {
    while (k < newest.length && newest[k].date > raw.dates[i]) { f = times(f, [newest[k].num, newest[k].den]); k++ }
    const [num, den] = f
    if (num === den || raw.c[i] <= 0) continue
    for (const x of [out.o, out.h, out.l, out.c]) x[i] = Math.round((x[i] * num) / den)
    out.v[i] = Math.round((out.v[i] * den) / num)
  }
  return out
}
