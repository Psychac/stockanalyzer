import type { ChargesConfig, LimitsConfig, RegimeConfig, Sizing as SizingConfig } from '../config/schema.js'
import { highestPrice } from './buying.js'
import { planCosts, type PlanCosts } from './charges.js'
import type { Book } from './journal.js'
import type { SwingMoney } from './portfolio.js'
import type { Regime } from './regime.js'
import { sizePosition, type Sizing, type TradePlan } from './trade.js'

/** Why a plan must not be taken, even though its setup is there. */
export interface Refusal {
  rule: 'regime' | 'drawdown' | 'month' | 'open' | 'risk' | 'swing' | 'reward'
  /** Ends a sentence such as "Breakout entry is open, but …". */
  short: string
  why: string
}

export interface RuleInput {
  sizing: SizingConfig
  charges: ChargesConfig
  regimeRules: RegimeConfig
  /** Null when it is not known: no plan is refused for it then, and the page says so. */
  regime: Regime | null
  limits: LimitsConfig
  /** The trades you have taken. Null when they are not known, or for demo prices: the limits are not checked then. */
  book: Book | null
  /** Null when it is not known, or for demo prices: the cap on swing trades is not checked then. */
  swing: SwingMoney | null
}

export interface Ruled {
  /** Percent of the capital this plan may lose, after the market mood. */
  riskPct: number
  /** The most to pay for a share, when the entry is open. Shares, charges and losses are worked out at this price, so that no price up to it risks more. */
  high: number | null
  /** Null when the stop is not below the entry. */
  shares: Sizing | null
  costs: PlanCosts | null
  /** What is lost, with charges, if it opens as far below the stop as it ever opened below a close. Null when it never did. */
  gap: { pct: number; lossPaise: number } | null
  refusal: Refusal | null
}

/** Rounded down, so that 1.96 never reads as the 2.0 it falls short of. */
const times = (n: number) => (Math.floor(n * 10 + 1e-9) / 10).toFixed(1)
const inr = (paise: number) => `₹${Math.round(paise / 100).toLocaleString('en-IN')}`

/** How many shares a plan may buy, what that costs, and whether your rules allow it. */
export function applyRules(plan: TradePlan, at: { lot?: number; exchange: 'NSE' | 'BSE'; day: string; /** The worst opening drop, in percent. */ worst?: number | null }, rules: RuleInput): Ruled {
  const { sizing: s, charges, regime, regimeRules } = rules
  const riskPct = regime?.mood === 'caution' ? Number(((s.riskPct * regimeRules.cautionRiskPct) / 100).toFixed(4)) : s.riskPct
  const buy = (entry: number) => {
    const shares = plan.riskPerShare > 0 ? sizePosition({ lot: at.lot, capital: s.capital, riskPct, entry, stop: plan.stop, maxPositionPct: s.maxPositionPct }) : null
    return { shares, costs: shares && planCosts({ ...plan, entry }, shares.shares, at.exchange, at.day, charges) }
  }
  const earns = (price: number) => (buy(price).costs?.targets.at(-1)?.rr ?? -Infinity) >= s.minNetReward
  const high = plan.state === 'entry_eligible' && earns(plan.entry) ? highestPrice(plan, earns) : null
  const { shares, costs } = buy(high ?? plan.entry)
  const gapped = at.worst && shares ? planCosts({ entry: high ?? plan.entry, stop: plan.stop * (1 + at.worst / 100), targets: [] }, shares.shares, at.exchange, at.day, charges) : null
  const waits = plan.state === 'entry_eligible' || plan.state === 'setup_forming'
  return { riskPct, high, shares, costs, gap: gapped && { pct: at.worst!, lossPaise: gapped.lossPaise }, refusal: waits ? refuse(plan, shares, costs, rules) : null }
}

/** Percent of the capital, as text. */
const share = (paise: number, capital: number) => `${Number((paise / capital).toFixed(2))}%`

/** Too much of all your money in swing trades. */
function overCap(shares: Sizing | null, { maxSwingPct }: LimitsConfig, { usedPaise, wholePaise }: SwingMoney): Refusal | null {
  const need = Math.round((shares?.capitalNeeded ?? 0) * 100), most = Math.round((wholePaise * maxSwingPct) / 100)
  if (need <= 0 || usedPaise + need <= most) return null
  const limit = `your limit of ${inr(most)}, ${maxSwingPct}% of your money`
  return {
    rule: 'swing', short: 'it would put too much of your money in swing trades',
    why: need > most ? `This trade needs ${inr(need)}. By itself that is more than ${limit}. A smaller capital or a lower most in one stock, under Settings, Risk and sizing, makes trades smaller.`
      : `You have ${inr(usedPaise)} in swing trades and this one needs ${inr(need)}. Together that is more than ${limit}.`,
  }
}

/** The first limit on your trades together that another one would break. */
function overLimit(shares: Sizing | null, capital: number, { maxOpen, maxOpenRiskPct, maxMonthLossPct, maxFallPct }: LimitsConfig, book: Book): Refusal | null {
  // Percent of rupees is paise: capital × 3 / 100 rupees = capital × 3 paise.
  if (book.fallPaise > 0 && book.fallPaise >= capital * maxFallPct) {
    return { rule: 'drawdown', short: 'trading is paused until you write a review', why: `Your trades are ${inr(book.fallPaise)} below their best, ${share(book.fallPaise, capital)} of your capital. Your limit is ${maxFallPct}%, so no new trades until you write a review under Mine, Your trades.` }
  }
  if (book.monthPaise < 0 && -book.monthPaise >= capital * maxMonthLossPct) {
    return { rule: 'month', short: 'you have reached your loss limit for this month', why: `You have lost ${inr(-book.monthPaise)} this month, ${share(-book.monthPaise, capital)} of your capital. Your limit is ${maxMonthLossPct}%, so no new trades until next month.` }
  }
  if (book.open >= maxOpen) return { rule: 'open', short: `you already have ${book.open} open trade${book.open === 1 ? '' : 's'}`, why: `You already have ${book.open} open trade${book.open === 1 ? '' : 's'}, and your limit is ${maxOpen}. Finish one first.` }
  const risk = Math.round((shares?.plannedRisk ?? 0) * 100)
  if (risk > 0 && Math.round(book.openRiskPaise) + risk > Math.round(capital * maxOpenRiskPct)) {
    return { rule: 'risk', short: 'your open trades leave too little room for its risk', why: `Your open trades risk ${share(book.openRiskPaise, capital)} of your capital and this one ${share(risk, capital)}. Together that is more than your limit of ${maxOpenRiskPct}%.` }
  }
  return null
}

function refuse(plan: TradePlan, shares: Sizing | null, costs: PlanCosts | null, { regime, limits, book, swing, sizing: { capital, minNetReward: least } }: RuleInput): Refusal | null {
  if (regime?.mood === 'off') return { rule: 'regime', short: 'the market is Risk-off', why: 'The market is Risk-off, so your rules allow no new trades.' }
  const over = book && capital > 0 ? overLimit(shares, capital, limits, book) : null
  if (over) return over
  const capped = swing && overCap(shares, limits, swing)
  if (capped) return capped
  // Judged on the last target: the first is 2 times the risk before charges, so it can never be 2 times after them.
  const target = plan.targets.at(-1), net = costs?.targets.at(-1)
  if (!costs || !target || !net || net.rr >= least) return null
  const earns = net.gainPaise > 0 ? `its last target earns only ${times(net.rr)} times what you would lose` : 'even its last target would lose money'
  const small = target.rr >= least
  return {
    rule: 'reward', short: small ? 'charges take too much of it' : 'it earns too little for its risk',
    why: `After charges, ${earns}. Your least is ${least}. ${small ? `The trade is too small for its charges, about ${inr(costs.stoppedPaise)} if stopped.` : 'Its targets are too near for that.'}`,
  }
}
