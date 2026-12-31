import type { ChargesConfig } from '../config/schema.js'
import type { TradePlan } from './trade.js'

/** What a delivery trade costs on top of its price. All amounts are whole paise. */
export interface Bill { brokerage: number; stt: number; exchange: number; stamp: number; sebi: number; dp: number; gst: number; total: number }
export type Side = 'buy' | 'sell'

/** The rates in force on a day (YYYY-MM-DD). A day before the first ones gets those, as the nearest known. */
function ratesOn<R extends { from: string }>(rates: R[], day: string): R {
  let on: R | undefined, first = rates[0]
  for (const r of rates) {
    if (r.from < first.from) first = r
    if (r.from <= day && (!on || r.from >= on.from)) on = r
  }
  return on ?? first
}

/** The chosen broker's rates, found once for each config. */
const mine = new WeakMap<ChargesConfig, ChargesConfig['brokers']>()
function ownRates(cfg: ChargesConfig) {
  let own = mine.get(cfg)
  if (!own) mine.set(cfg, own = cfg.brokers.filter(b => b.id === cfg.broker))
  return own
}

/** To whole paise. A half that the computer stores as 0.49999… still rounds up. */
const round = (n: number) => Math.round(n + 5e-7)

/** One order: `valuePaise` is shares times price. The depository charge is for the first sale of a stock that day. */
export function orderCharges(side: Side, valuePaise: number, exchange: 'NSE' | 'BSE', day: string, cfg: ChargesConfig): Bill {
  if (valuePaise <= 0) return { brokerage: 0, stt: 0, exchange: 0, stamp: 0, sebi: 0, dp: 0, gst: 0, total: 0 }
  const own = ratesOn(ownRates(cfg), day), all = ratesOn(cfg.common, day)
  const of = (pct: number) => round((valuePaise * pct) / 100)
  const rupees = (n: number) => round(n * 100)
  const bill = {
    brokerage: Math.max(rupees(own.brokerageMin), Math.min(rupees(own.brokerageMax), of(own.brokeragePct))),
    stt: of(all.sttPct), exchange: of(exchange === 'BSE' ? all.bsePct : all.nsePct), stamp: side === 'buy' ? of(all.stampPct) : 0,
    sebi: round((valuePaise * all.sebiPerCrore) / 1e7), dp: side === 'sell' ? rupees(own.dpPerSale) : 0,
  }
  const gst = round(((bill.brokerage + bill.exchange + bill.sebi + bill.dp) * all.gstPct) / 100)
  return { ...bill, gst, total: Object.values(bill).reduce((a, b) => a + b, gst) }
}

export const roundTrip = (buyPaise: number, sellPaise: number, exchange: 'NSE' | 'BSE', day: string, cfg: ChargesConfig) =>
  orderCharges('buy', buyPaise, exchange, day, cfg).total + orderCharges('sell', sellPaise, exchange, day, cfg).total

export interface PlanCosts {
  /** Charges for buying at the entry and selling at the stop. */
  stoppedPaise: number
  /** What is lost at the stop, charges included. */
  lossPaise: number
  /** For each target: what is left after charges, and how many times that loss it is. */
  targets: { gainPaise: number; rr: number }[]
}
/** A plan with its charges, or null when nothing is bought. Slippage and a gap past the stop are not in it. */
export function planCosts(plan: Pick<TradePlan, 'entry' | 'stop' | 'targets'>, shares: number, exchange: 'NSE' | 'BSE', day: string, cfg: ChargesConfig): PlanCosts | null {
  if (shares <= 0 || plan.entry <= plan.stop) return null
  const at = (price: number) => Math.round(price * 100 * shares)
  const buy = at(plan.entry)
  const stoppedPaise = roundTrip(buy, at(plan.stop), exchange, day, cfg)
  const lossPaise = buy - at(plan.stop) + stoppedPaise
  return {
    stoppedPaise, lossPaise,
    targets: plan.targets.map(t => { const gainPaise = at(t.price) - buy - roundTrip(buy, at(t.price), exchange, day, cfg); return { gainPaise, rr: gainPaise / lossPaise } }),
  }
}
