import type { TaxConfig } from '../config/schema'
import type { Position, Sale } from './holdings'
import { longTermFrom } from './portfolio'

/**
 * Gains of a financial year (April to March) and an estimate of the tax, for a person resident in India. Rates are in the config.
 * It leaves out surcharge, rebates, an unused basic exemption and losses of earlier years.
 */

/** How a holding is taxed. `other`: gold, silver and foreign funds. `debt`: always as income, however long it was held. */
export type Kind = TaxConfig['kinds'][string]
export type Group = 'equityLong' | 'equityShort' | 'otherLong' | 'slab' | 'intraday' | 'undated' | 'unmatched'
export const GROUPS: Group[] = ['equityLong', 'equityShort', 'otherLong', 'slab', 'intraday', 'undated', 'unmatched']

/** Funds have an ISIN that starts with INF, companies INE. Without one, only the name can tell. */
export const isFund = (s: Pick<Sale, 'isin' | 'name'>) => (s.isin ? s.isin.startsWith('INF') : /\b(etf|bees)\b/i.test(s.name))
/** The same for a stock of the market data, whose name can be only its symbol, such as NIFTYBEES. */
export const isListedFund = (s: { isin?: string; name?: string; sym: string }) => isFund({ isin: s.isin, name: s.name ?? '' }) || (!s.isin && /(etf|bees)$/i.test(s.sym))
export function kindOf(s: Pick<Sale, 'instrumentId' | 'isin' | 'name'>, cfg: Pick<TaxConfig, 'words' | 'kinds'>): Kind {
  if (cfg.kinds[s.instrumentId]) return cfg.kinds[s.instrumentId]
  if (!isFund(s)) return 'equity'
  const text = `${s.name} ${s.instrumentId}`.toLowerCase()
  const has = (words: string[]) => words.some(w => text.includes(w.toLowerCase()))
  return has(cfg.words.debt) ? 'debt' : has(cfg.words.other) ? 'other' : 'equity'
}

/** 2026 is the year from April 2026 to March 2027. */
export const yearOf = (date: string) => Number(date.slice(0, 4)) - (date.slice(5, 7) < '04' ? 1 : 0)
export const yearName = (year: number) => `${year}-${String((year + 1) % 100).padStart(2, '0')}`

export interface TaxedSale extends Sale {
  kind: Kind
  group: Group
  /** Charges that may be deducted. */
  chargesPaise: number
  /** Null when the cost is not known. */
  gainPaise: number | null
}
export function taxSale(s: Sale, cfg: TaxConfig): TaxedSale {
  const kind = kindOf(s, cfg)
  // The transaction tax is inside the charges a broker shows, but may not be deducted from a capital gain on shares. On a share fund it is
  // only 0.001% of a sale, too little to matter.
  const allowed = (charges: number, value: number) => (kind === 'equity' && !isFund(s) && !s.intraday ? Math.max(0, charges - Math.round((value * cfg.sttPct) / 100)) : charges)
  const chargesPaise = allowed(s.buyChargesPaise, s.costPaise) + allowed(s.sellChargesPaise, s.proceedsPaise)
  const long = s.bought !== null && s.sold >= longTermFrom(s.bought, cfg.longTermMonths)
  const group: Group = s.boughtBy === null ? 'unmatched' : s.intraday ? 'intraday' : kind === 'debt' ? 'slab' : s.bought === null ? 'undated'
    : long ? (kind === 'equity' ? 'equityLong' : 'otherLong') : kind === 'equity' ? 'equityShort' : 'slab'
  return { ...s, kind, group, chargesPaise, gainPaise: group === 'unmatched' ? null : s.proceedsPaise - s.costPaise - chargesPaise }
}

export interface Taxed { /** What is left after losses. */ gainPaise: number; freePaise: number; pct: number; taxPaise: number }
export interface Estimate {
  parts: Record<'equityLong' | 'equityShort' | 'otherLong' | 'slab' | 'intraday', Taxed>
  cessPaise: number
  totalPaise: number
  /** Losses that found no gain this year. */
  left: { short: number; long: number; intraday: number }
}
type Net = Record<Group, number>

/**
 * Losses go against gains of the same year first, and what is free of tax counts after that. A long-term loss can only lower long-term
 * gains, and an intraday loss only intraday gains. Within that, the gains with the highest rate are lowered first.
 */
export function estimate(net: Net, rates: TaxConfig['years'][number], slabPct: number): Estimate {
  const gain = { slab: Math.max(0, net.slab), equityShort: Math.max(0, net.equityShort), otherLong: Math.max(0, net.otherLong), equityLong: Math.max(0, net.equityLong) }
  const lossOf = (...groups: Group[]) => groups.reduce((n, g) => n + Math.max(0, -net[g]), 0)
  const lower = (loss: number, order: (keyof typeof gain)[]) => {
    for (const g of order) { const used = Math.min(loss, gain[g]); gain[g] -= used; loss -= used }
    return loss
  }
  const long = lower(lossOf('otherLong', 'equityLong'), ['otherLong', 'equityLong'])
  const shortOrder = slabPct >= rates.equityShortPct ? ['slab', 'equityShort'] as const : ['equityShort', 'slab'] as const
  const short = lower(lossOf('slab', 'equityShort'), [...shortOrder, 'otherLong', 'equityLong'])
  const at = (gainPaise: number, pct: number, free = 0): Taxed => {
    const freePaise = Math.min(gainPaise, free)
    return { gainPaise, freePaise, pct, taxPaise: Math.round(((gainPaise - freePaise) * pct) / 100) }
  }
  const parts = {
    equityLong: at(gain.equityLong, rates.equityLongPct, Math.round(rates.equityLongFree * 100)), equityShort: at(gain.equityShort, rates.equityShortPct),
    otherLong: at(gain.otherLong, rates.otherLongPct), slab: at(gain.slab, slabPct), intraday: at(Math.max(0, net.intraday), slabPct),
  }
  const tax = Object.values(parts).reduce((n, p) => n + p.taxPaise, 0)
  const cessPaise = Math.round((tax * rates.cessPct) / 100)
  return { parts, cessPaise, totalPaise: tax + cessPaise, left: { short, long, intraday: Math.max(0, -net.intraday) } }
}

export interface YearReport {
  year: number
  /** Newest first. */
  sales: TaxedSale[]
  net: Net
  /** Null for a year before the first rates in the config. */
  estimate: Estimate | null
  /** Shares from before February 2018 may count at their price of 31 January 2018, which lowers the gain. */
  old: number
}
export function yearReport(positions: Position[], year: number, cfg: TaxConfig): YearReport {
  const sales = positions.flatMap(p => p.sales).filter(s => yearOf(s.sold) === year).map(s => taxSale(s, cfg))
    .sort((a, b) => b.sold.localeCompare(a.sold) || a.name.localeCompare(b.name) || (a.bought ?? '').localeCompare(b.bought ?? ''))
  const net = Object.fromEntries(GROUPS.map(g => [g, sales.reduce((n, s) => n + (s.group === g ? s.gainPaise ?? 0 : 0), 0)])) as Net
  const rates = cfg.years.filter(y => y.from <= year).sort((a, b) => b.from - a.from)[0]
  return { year, sales, net, estimate: rates ? estimate(net, rates, cfg.slabPct) : null, old: sales.filter(s => s.group === 'equityLong' && s.bought! < '2018-02-01').length }
}

/** Years with a sale, and the present one, newest first. */
export const yearsOf = (positions: Position[], today: string) => [...new Set([yearOf(today), ...positions.flatMap(p => p.sales.map(s => yearOf(s.sold)))])].sort((a, b) => b - a)

/** For a spreadsheet. A text that could be read as a formula is made harmless. */
export function toCsv(sales: TaxedSale[], groupName: (g: Group) => string): string {
  const text = (v: string) => `"${(/^[=+\-@\t]/.test(v) ? `'${v}` : v).replaceAll('"', '""')}"`
  const money = (p: number | null) => (p === null ? '' : (p / 100).toFixed(2))
  const rows = sales.map(s => [text(s.name), text(s.instrumentId), text(s.isin ?? ''), text(s.account), s.bought ?? '', s.sold, s.quantity, s.boughtBy === null ? '' : money(s.costPaise), money(s.proceedsPaise), money(s.chargesPaise), money(s.gainPaise), text(groupName(s.group))])
  return [['Stock', 'Symbol', 'ISIN', 'Account', 'Bought', 'Sold', 'Shares', 'Cost', 'Sale value', 'Charges deducted', 'Gain', 'Taxed as'], ...rows].map(r => r.join(',')).join('\r\n') + '\r\n'
}
