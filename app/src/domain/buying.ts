import { nextTradingDay } from './calendar.js'
import { stepAt } from './circuit.js'
import { isDailyBarClosed, istDate } from './time.js'
import type { TradePlan } from './trade.js'
import type { Candle } from './types.js'

/** Prices in rupees that an exchange accepts: a whole number of its price steps. */
const onStep = (price: number, round: (n: number) => number) => {
  const paise = Number((price * 100).toFixed(4)), step = stepAt(paise)
  return (round(paise / step) * step) / 100
}
export const stepDown = (price: number) => onStep(price, Math.floor)
export const stepUp = (price: number) => onStep(price, Math.ceil)

/**
 * The most to pay: up to the top of the entry zone, the highest price at which `allowed` still holds. It is held at the entry, and
 * paying more only makes it worse, so halving the distance finds it.
 */
export function highestPrice(plan: Pick<TradePlan, 'entry' | 'entryZone'>, allowed: (price: number) => boolean): number {
  const top = Math.max(plan.entry, stepDown(plan.entryZone[1]))
  if (allowed(top)) return top
  let good = plan.entry, bad = top
  while (bad - good > 0.005) {
    const mid = (good + bad) / 2
    if (allowed(mid)) good = mid
    else bad = mid
  }
  return Math.max(plan.entry, stepDown(good))
}

/** The furthest a stock opened below its last close in its latest `days` sessions, in percent (negative), or null if it never did. */
export function worstOpening(candles: Candle[], days: number): number | null {
  const from = Math.max(1, candles.length - days)
  let worst = 0
  for (let i = from; i < candles.length; i++) worst = Math.min(worst, (candles[i].o / candles[i - 1].c - 1) * 100)
  return worst < 0 ? worst : null
}

/** The first trading day after the signal that is not over yet (YYYY-MM-DD). */
export function buyingDay(signal: number, now: number): string {
  let day = nextTradingDay(istDate(signal))
  while (isDailyBarClosed(day, now)) day = nextTradingDay(day)
  return day
}

const two = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
/** To the paisa, unlike the prices in sentences: a limit must not be rounded up. */
export const exact = (price: number) => `₹${two.format(price)}`

/** When not to buy after all, e.g. "Skip it if it opens above ₹104.00 or below ₹99.50." */
export const skipWords = (plan: Pick<TradePlan, 'brokenBelow'>, high: number) => `Skip it if it opens above ${exact(high)} or below ${exact(stepUp(plan.brokenBelow))}.`

/** The trade as text to copy into a broker's app. It places nothing. */
export function orderNote(plan: Pick<TradePlan, 'stop' | 'targets' | 'brokenBelow'>, { id, shares, high, day }: { id: string; shares: number; high: number; /** As shown, e.g. "Thu 31 Dec". */ day: string }): string {
  const [exchange, symbol] = id.split(':'), n = shares.toLocaleString('en-IN')
  return [
    `BUY ${n} ${symbol} on ${exchange}, delivery, limit ${exact(high)}`,
    `For ${day}. Place it after the market has opened at 09:15.`,
    skipWords(plan, high),
    `Once bought, set a stop: SELL ${n} if it falls to ${exact(stepUp(plan.stop))}`,
    ...(plan.targets.length ? [`Targets: ${plan.targets.map(t => exact(stepDown(t.price))).join(', then ')}`] : []),
  ].join('\n')
}
