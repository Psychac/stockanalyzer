/**
 * Compact market-wide daily history, shared by the server ingest and the browser client so both apply days identically.
 * Pure TypeScript: no Node or browser APIs.
 *
 * Prices are integer paise, volume is a raw integer, and every stock's arrays line up with `dates` (0 = no trade that day).
 * Exchange files carry unadjusted prices, so each day's previous close is used to detect splits, bonuses and similar actions
 * and back-adjust older bars; otherwise an event looks like a crash.
 */
import type { Board } from '../../../src/domain/board.js'

export type Exchange = 'NSE' | 'BSE'

export interface DayRow {
  id: string
  ex: Exchange
  sym: string
  isin?: string
  name?: string
  /** Industry, when a free list knows it (about a third of liquid stocks). */
  sector?: string
  o: number; h: number; l: number; c: number
  /** Previous close, paise, as reported by the exchange for that day. */
  pc: number
  v: number
  /** Share of the volume that was delivered, whole percent. Left out when the exchange gives none (BSE never does). */
  d?: number
  /** Left out for an ordinary main-board stock. */
  b?: Board
  /** Shares in one lot, for an SME stock whose exchange gives it. */
  lot?: number
}

export interface Stock {
  id: string
  ex: Exchange
  sym: string
  isin?: string
  name?: string
  sector?: string
  o: number[]; h: number[]; l: number[]; c: number[]; v: number[]
  /** Delivery, whole percent, -1 when not known. Only on stocks that have had one. */
  d?: number[]
  /** Not traded enough: still recorded every day, but kept out of the files the app downloads (see `updateActive`). */
  inactive?: true
  /** From which day it was SME or trade-for-trade, and '' from when it was neither. Only on stocks that have been one. */
  board?: [date: string, board: Board | ''][]
  lot?: number
}

/** How the stock trades now. */
export const boardNow = (s: Pick<Stock, 'board'>): Board | undefined => s.board?.at(-1)?.[1] || undefined

export interface History {
  version: 1
  dates: string[]
  stocks: Record<string, Stock>
}

export const MAX_SESSIONS = 260
/** Ignore previous-close differences smaller than this ratio; rounding to paise is not an action. */
const ADJUST_EPS = 0.0005

const turnover = (c: number, v: number) => (c / 100) * v

/**
 * Liquidity rule. About 9,700 NSE and BSE stocks trade, but thousands barely do, and shipping them all would cost ~28 MB per
 * device for rows no sensible scan would use. A new stock is admitted only on a day its turnover reaches `floor` rupees, and
 * `updateActive` later sets aside those whose average falls below a lower floor (lower, to avoid churn). Only the ingest applies
 * it, with the floors in the config: published rows have passed it already.
 */
export const admissible = (h: History, rows: DayRow[], floor: number) => rows.filter(r => r.id in h.stocks || turnover(r.c, r.v) >= floor)

/** Average turnover a session over the last `sessions`, or since the stock's first bar if that is later. Days without a trade count as zero. */
export function avgTurnover(s: Stock, sessions = Infinity): number {
  const first = s.c.findIndex(x => x > 0)
  if (first < 0) return 0
  const from = Math.max(first, s.c.length - sessions)
  let t = 0
  for (let i = from; i < s.c.length; i++) t += turnover(s.c[i], s.v[i])
  return t / (s.c.length - from)
}

export interface Floors { admitTurnover: number; keepTurnover: number; recentSessions: number }

/**
 * Decide which stocks are active: those averaging the lower floor over the whole history, or the higher one lately, so a stock
 * that wakes up is not held back by a quiet year. The others stay in history as inactive, so a backtest can still see them. One
 * that has not had a single day good enough to be admitted is removed: everything from when it was active is gone by then.
 */
export function updateActive(h: History, f: Floors): { inactive: number; removed: number } {
  const n = { inactive: 0, removed: 0 }
  for (const [id, s] of Object.entries(h.stocks)) {
    delete s.inactive
    if (avgTurnover(s) >= f.keepTurnover || avgTurnover(s, f.recentSessions) >= f.admitTurnover) continue
    if (s.c.some((c, i) => turnover(c, s.v[i]) >= f.admitTurnover)) { s.inactive = true; n.inactive++ }
    else { delete h.stocks[id]; n.removed++ }
  }
  return n
}

export const EXCHANGES: readonly Exchange[] = ['NSE', 'BSE']
/** History is published in parts: a device that only wants NSE does not download BSE, and none downloads the inactive stocks. */
export type Part = Exchange | `${Exchange}-INACTIVE`
export const partsOf = (ex: Exchange): Part[] => [ex, `${ex}-INACTIVE`]
export const partOf = (s: Pick<Stock, 'ex' | 'inactive'>): Part => (s.inactive ? `${s.ex}-INACTIVE` : s.ex)
/** The last session in a history, or '' when it is empty. */
export const lastDate = (h: History): string => h.dates[h.dates.length - 1] ?? ''
export const sliceOf = (h: History, part: Part): History => ({ version: 1, dates: h.dates, stocks: Object.fromEntries(Object.entries(h.stocks).filter(([, s]) => partOf(s) === part)) })

export function mergeHistories(parts: History[]): History {
  const out = emptyHistory()
  const longest = parts.reduce((a, b) => (b.dates.length > a.length ? b.dates : a), [] as string[])
  out.dates = [...longest]
  for (const p of parts) Object.assign(out.stocks, p.stocks)
  return out
}

export const emptyHistory = (): History => ({ version: 1, dates: [], stocks: {} })

const lastNonZero = (a: number[]) => { for (let i = a.length - 1; i >= 0; i--) if (a[i] > 0) return a[i]; return 0 }

function adjustPast(s: Stock, ratio: number) {
  for (let i = 0; i < s.c.length; i++) {
    if (s.c[i] <= 0) continue
    s.o[i] = Math.round(s.o[i] * ratio); s.h[i] = Math.round(s.h[i] * ratio)
    s.l[i] = Math.round(s.l[i] * ratio); s.c[i] = Math.round(s.c[i] * ratio)
    s.v[i] = Math.round(s.v[i] / ratio)
  }
}

/** Append one trading day. Days must arrive in order; a repeat or older date is ignored and reported as false. */
export function applyDay(h: History, date: string, rows: DayRow[]): boolean {
  if (h.dates.length && date <= h.dates[h.dates.length - 1]) return false
  const n = h.dates.length
  h.dates.push(date)
  const seen = new Set<string>()
  for (const r of rows) {
    if (seen.has(r.id)) continue
    seen.add(r.id)
    let s = h.stocks[r.id]
    if (!s) {
      s = h.stocks[r.id] = { id: r.id, ex: r.ex, sym: r.sym, isin: r.isin, name: r.name, sector: r.sector, o: new Array(n).fill(0), h: new Array(n).fill(0), l: new Array(n).fill(0), c: new Array(n).fill(0), v: new Array(n).fill(0) }
    } else {
      s.sym = r.sym
      if (r.isin) s.isin = r.isin
      if (r.name) s.name = r.name
      if (r.sector) s.sector = r.sector
      const last = lastNonZero(s.c)
      if (last > 0 && r.pc > 0) {
        const ratio = r.pc / last
        if (Math.abs(ratio - 1) > ADJUST_EPS && ratio > 0.01 && ratio < 100) adjustPast(s, ratio)
      }
    }
    s.o.push(r.o); s.h.push(r.h); s.l.push(r.l); s.c.push(r.c); s.v.push(r.v)
    if ((r.b ?? '') !== (boardNow(s) ?? '')) (s.board ??= []).push([date, r.b ?? ''])
    if (r.lot) s.lot = r.lot
    if (r.d !== undefined) (s.d ??= new Array(n).fill(-1)).push(r.d)
    else s.d?.push(-1)
  }
  for (const s of Object.values(h.stocks)) {
    if (s.c.length === n) { s.o.push(0); s.h.push(0); s.l.push(0); s.c.push(0); s.v.push(0); s.d?.push(-1) }
  }
  if (h.dates.length > MAX_SESSIONS) trim(h, h.dates.length - MAX_SESSIONS)
  return true
}

/** Take off every day from `date` on, so those days can be applied again. False when there were none. */
export function cutFrom(h: History, date: string): boolean {
  const n = h.dates.findIndex(d => d >= date)
  if (n < 0) return false
  h.dates.length = n
  for (const [id, s] of Object.entries(h.stocks)) {
    for (const a of [s.o, s.h, s.l, s.c, s.v]) a.length = n
    if (s.d) s.d.length = n
    if (s.board) s.board = s.board.filter(([from]) => from < date)
    if (!s.board?.length) delete s.board
    if (!s.c.some(x => x > 0)) delete h.stocks[id]
  }
  return true
}

function trim(h: History, drop: number) {
  h.dates.splice(0, drop)
  for (const [id, s] of Object.entries(h.stocks)) {
    s.o.splice(0, drop); s.h.splice(0, drop); s.l.splice(0, drop); s.c.splice(0, drop); s.v.splice(0, drop); s.d?.splice(0, drop)
    if (!s.c.some(x => x > 0)) delete h.stocks[id]
  }
}

/** A stock's bars as the app's Candle shape (rupees, caller-supplied timestamp), skipping non-trading days. */
export function candlesOf(h: History, id: string, openMs: (date: string) => number): { t: number; o: number; h: number; l: number; c: number; v: number }[] {
  const s = h.stocks[id]
  if (!s) return []
  const out = []
  for (let i = 0; i < h.dates.length; i++) if (s.c[i] > 0) out.push({ t: openMs(h.dates[i]), o: s.o[i] / 100, h: s.h[i] / 100, l: s.l[i] / 100, c: s.c[i] / 100, v: s.v[i] })
  return out
}
