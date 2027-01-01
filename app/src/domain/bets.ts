import type { BetsConfig } from '../config/schema.js'
import { istDate } from './time.js'
import type { Candle } from './types.js'

/**
 * Whether several swing trades are really one bet: stocks of one industry, or stocks whose prices move together, tend to reach
 * their stops on the same day. This warns; the limits in rules.ts refuse.
 */
export interface Bet {
  id: string
  name: string
  /** Null when it is not known. */
  sector: string | null
  /** The money in it. */
  paise: number
  /** Daily candles. Empty when there are none. */
  candles: Candle[]
}

/** The change of each finished day, by date. A split, or anything else as large as one, is no real move and is left out. */
function movesOf(candles: Candle[], { days, splitPct }: BetsConfig): Map<string, number> {
  const c = candles.filter(b => b.closed).slice(-days - 1)
  const out = new Map<string, number>()
  for (let i = 1; i < c.length; i++) {
    const move = c[i].c / c[i - 1].c - 1
    if (Math.abs(move) * 100 < splitPct) out.set(istDate(c[i].t), move)
  }
  return out
}

/** How closely the daily moves match: 1 is always, 0 not at all, -1 the opposite. Null with too few days in common. */
function matchOf(a: Map<string, number>, b: Map<string, number>, minDays: number): number | null {
  const both = [...a].flatMap(([day, x]) => { const y = b.get(day); return y === undefined ? [] : [[x, y]] })
  if (both.length < minDays) return null
  const mean = (k: 0 | 1) => both.reduce((n, p) => n + p[k], 0) / both.length
  const mx = mean(0), my = mean(1)
  let xy = 0, xx = 0, yy = 0
  for (const [x, y] of both) { xy += (x - mx) * (y - my); xx += (x - mx) ** 2; yy += (y - my) ** 2 }
  return xx > 0 && yy > 0 ? xy / Math.sqrt(xx * yy) : null
}
export const moveMatch = (a: Candle[], b: Candle[], cfg: BetsConfig) => matchOf(movesOf(a, cfg), movesOf(b, cfg), cfg.minDays)

export interface Alike { bet: Bet; /** They share a known industry. */ sector: boolean; /** Their prices moved together. */ together: boolean }
export interface SameBet {
  /** You are in this very stock already. */
  own: boolean
  alike: Alike[]
  /** What is in all of these now, this stock included. */
  paise: number
  /** Neither the industry nor the prices could be compared. */
  unknown: Bet[]
}
/** Which of your open trades a new one would repeat. */
export function sameBet(stock: Omit<Bet, 'paise'>, open: Bet[], cfg: BetsConfig): SameBet {
  const own = open.filter(b => b.id === stock.id)
  const alike: Alike[] = [], unknown: Bet[] = []
  const moves = movesOf(stock.candles, cfg)
  for (const bet of open) {
    if (bet.id === stock.id) continue
    const match = matchOf(moves, movesOf(bet.candles, cfg), cfg.minDays)
    const sector = stock.sector !== null && stock.sector === bet.sector
    const together = match !== null && match * 100 >= cfg.alikePct
    if (sector || together) alike.push({ bet, sector, together })
    else if (match === null && (stock.sector === null || bet.sector === null)) unknown.push(bet)
  }
  return { own: own.length > 0, alike, paise: [...own, ...alike.map(a => a.bet)].reduce((n, b) => n + b.paise, 0), unknown }
}

export interface Spread {
  /** How many equal, unrelated bets would swing as much as these do. Null when some could not be compared. */
  separate: number | null
  /** The trades that belong together, two or more each. */
  groups: Bet[][]
}
export function spreadOf(open: Bet[], cfg: BetsConfig): Spread {
  const moves = open.map(b => movesOf(b.candles, cfg))
  const total = open.reduce((n, b) => n + b.paise, 0)
  const group = open.map((_, i) => i)
  let swing: number | null = total > 0 ? open.reduce((n, b) => n + (b.paise / total) ** 2, 0) : null
  for (let i = 0; i < open.length; i++) {
    for (let j = 0; j < i; j++) {
      const match = matchOf(moves[i], moves[j], cfg.minDays)
      // Opposite moves count as unrelated: they are no reason to feel safer with more trades.
      swing = swing === null || match === null ? null : swing + (2 * open[i].paise * open[j].paise * Math.max(0, match)) / total ** 2
      const same = (open[i].sector !== null && open[i].sector === open[j].sector) || (match !== null && match * 100 >= cfg.alikePct)
      if (same && group[i] !== group[j]) { const [from, to] = [group[i], group[j]]; group.forEach((g, k) => { if (g === from) group[k] = to }) }
    }
  }
  const groups = [...new Set(group)].map(g => open.filter((_, i) => group[i] === g)).filter(g => g.length > 1)
  return { separate: swing && 1 / swing, groups }
}

export const listed = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`)

/** What to say under a plan. Null when it repeats nothing. */
export function betWords(s: SameBet, sector: string | null, days: number, nameOf: (b: Bet) => string): string | null {
  const names = (of: Alike[]) => listed(of.map(a => nameOf(a.bet)))
  const out: string[] = s.own ? ['You are already in this stock.'] : []
  if (s.alike.length) {
    out.push(`This is ${s.own ? 'also ' : ''}largely the same bet as ${names(s.alike)}.`)
    const kin = s.alike.filter(a => a.sector), moved = s.alike.filter(a => a.together)
    if (kin.length) out.push(`${names(kin)} ${kin.length > 1 ? 'are' : 'is'} in the same industry, ${sector}.`)
    if (moved.length) out.push(`${names(moved)} mostly rose and fell on the same days as this stock, over up to ${days} sessions.`)
    out.push('If one falls to its stop, the others may too.')
  }
  return out.length ? out.join(' ') : null
}
