import type { FundsConfig } from '../config/schema.js'
import type { Candle } from './types.js'

/**
 * Exchange-traded funds. A fund is a basket, so it is not judged by the setups for companies: what counts is what it follows, how
 * easily it trades and what it costs next to others that follow the same.
 */
export type FundKind = FundsConfig['follows'][number]['kind']
/** In the order they are shown. */
export const FUND_KINDS: { key: FundKind | 'unknown'; label: string }[] = [
  { key: 'index', label: 'Whole market' }, { key: 'metal', label: 'Gold and silver' }, { key: 'sector', label: 'Sectors' }, { key: 'strategy', label: 'Strategies' },
  { key: 'foreign', label: 'Foreign' }, { key: 'bond', label: 'Bonds' }, { key: 'cash', label: 'Cash' }, { key: 'unknown', label: 'Others' },
]

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
export interface Follows { name: string; kind: FundKind }

/** What a fund follows, as far as its name or symbol tells. The first line of the config with a word in either counts. */
export function followsOf(f: { name?: string; sym: string }, cfg: Pick<FundsConfig, 'follows'>): Follows | null {
  const texts = [plain(f.sym), plain(f.name ?? '')]
  const line = cfg.follows.find(l => l.words.some(w => texts.some(t => t.includes(plain(w)))))
  return line ? { name: line.name, kind: line.kind } : null
}

const DAYS = 20
/** Rupees traded on an ordinary day of the last month, a day without a trade counting as nothing. Null without prices. */
export function tradedADay(candles: Candle[]): number | null {
  const days = candles.filter(c => c.closed).slice(-DAYS)
  if (!days.length) return null
  return days.reduce((n, c) => n + c.c * c.v, 0) / days.reduce((n, c) => n + 1 + (c.gap ?? 0), 0)
}

export interface Fund {
  id: string
  name: string
  follows: Follows | null
  price: number
  changePct: number | null
  /** Over about a year, null when it is younger. */
  yearPct: number | null
  traded: number
}
export interface FundGroup { name: string; funds: Fund[] }

/** Those of one kind, together with the ones that follow the same, the most traded first. */
export function groupsOf(funds: Fund[], kind: FundKind | 'unknown'): FundGroup[] {
  const groups = new Map<string, Fund[]>()
  for (const f of funds) if ((f.follows?.kind ?? 'unknown') === kind) {
    const name = f.follows?.name ?? 'Not known what they follow'
    groups.set(name, [...(groups.get(name) ?? []), f])
  }
  const sum = (g: FundGroup) => g.funds.reduce((n, f) => n + f.traded, 0)
  return [...groups].map(([name, list]) => ({ name, funds: list.sort((a, b) => b.traded - a.traded) })).sort((a, b) => sum(b) - sum(a))
}
