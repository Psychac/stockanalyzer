import type { Entry } from '../../api/_lib/private/records.js'
import type { ChargesConfig, TaxConfig } from '../config/schema.js'
import { isTradingDay, nextTradingDay } from './calendar.js'
import { orderCharges } from './charges.js'
import { positionsOf, type Position } from './holdings.js'
import { longTermFrom } from './portfolio.js'
import { isFund } from './isFund.js'
import { taxSale, yearOf, yearReport, type TaxedSale } from './tax.js'
import { isDailyBarClosed, istDate } from './time.js'

/** What a sale would bring, worked out without recording anything. All money is in whole paise. */
export interface Outcome {
  day: string
  proceedsPaise: number
  costPaise: number
  /** Charges of the sale itself. */
  chargesPaise: number
  /** After the charges of buying and selling. */
  gainPaise: number
  /** How much this sale adds to the tax of its year, after what else was sold in it. Below 0: it lowers it. Null when it cannot be known. */
  taxPaise: number | null
  /** The shares sold, one for each purchase they come from. */
  sales: TaxedSale[]
}
export interface Selling {
  now: Outcome
  /** The later day with the least tax, when that is less than now, at the same price. */
  wait: { outcome: Outcome; days: number; savedPaise: number; /** The day is in a later tax year than now. */ nextYear: boolean } | null
  /** Sales already made this year that the tax cannot count, because a purchase or its date is missing. */
  uncounted: number
}

/** The first day on which a sale can still be made. */
export function sellDay(now: number): string {
  const today = istDate(now)
  return isTradingDay(today) && !isDailyBarClosed(today, now) ? today : nextTradingDay(today)
}

type Cfg = { tax: TaxConfig; charges: ChargesConfig }
const unclear = (s: TaxedSale) => s.group === 'undated' || s.group === 'unmatched'

function outcomeOn(positions: Position[], p: Position, quantity: number, price: number, day: string, cfg: Cfg): Outcome {
  const isin = p.entries.find(e => e.isin)?.isin
  const proceedsPaise = Math.round(quantity * price * 100)
  const bill = orderCharges('sell', proceedsPaise, p.instrumentId.startsWith('BSE:') ? 'BSE' : 'NSE', day, cfg.charges)
  // Funds pay next to no transaction tax: 0.001% on share funds, none on others.
  const chargesPaise = isFund({ isin, name: p.name }) ? bill.total - bill.stt : bill.total
  const sale: Entry = { id: 'what-if', account: p.account, instrumentId: p.instrumentId, name: p.name, side: 'sell', date: day, quantity, amountPaise: proceedsPaise, chargesPaise, addedAt: Number.MAX_SAFE_INTEGER, source: 'manual' }
  const [after] = positionsOf([...p.entries, sale])
  // Sales of one day are matched in the order they were entered, so this one comes last.
  const sales = after.sales.slice(p.sales.length).map(s => taxSale(s, cfg.tax))
  const year = yearOf(day)
  const without = yearReport(positions, year, cfg.tax).estimate, having = yearReport(positions.map(x => (x === p ? after : x)), year, cfg.tax).estimate
  const costPaise = sales.reduce((n, s) => n + s.costPaise, 0)
  return {
    day, proceedsPaise, costPaise, chargesPaise, sales,
    gainPaise: proceedsPaise - costPaise - chargesPaise - sales.reduce((n, s) => n + s.buyChargesPaise, 0),
    taxPaise: without && having && !sales.some(unclear) ? having.totalPaise - without.totalPaise : null,
  }
}

/** `p` is one of `positions`, and `quantity` no more than it holds. The price is in rupees. */
export function whatIfSold(positions: Position[], p: Position, quantity: number, price: number, day: string, cfg: Cfg): Selling {
  const now = outcomeOn(positions, p, quantity, price, day, cfg)
  // On a later day the oldest shares go first, so only their dates matter.
  const days = new Set<string>()
  let left = quantity
  for (const lot of p.lots) {
    if (left <= 0) break
    left -= lot.quantity
    const from = lot.date && longTermFrom(lot.date, cfg.tax.longTermMonths)
    if (from && from > day) days.add(isTradingDay(from) ? from : nextTradingDay(from))
  }
  let best: Outcome | null = null
  if (now.taxPaise !== null) {
    for (const d of [...days].sort()) {
      const o = outcomeOn(positions, p, quantity, price, d, cfg)
      if (o.taxPaise !== null && o.taxPaise < (best?.taxPaise ?? now.taxPaise)) best = o
    }
  }
  return {
    now, uncounted: yearReport(positions, yearOf(day), cfg.tax).sales.filter(unclear).length,
    wait: best && { outcome: best, days: Math.round((Date.parse(best.day) - Date.parse(day)) / 86_400_000), savedPaise: now.taxPaise! - best.taxPaise!, nextYear: yearOf(best.day) > yearOf(day) },
  }
}
