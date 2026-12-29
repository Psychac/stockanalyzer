import type { ChargesConfig, RegimeConfig, Sizing as SizingConfig } from '../config/schema'
import { planCosts, type PlanCosts } from './charges'
import type { Regime } from './regime'
import { sizePosition, type Sizing, type TradePlan } from './trade'

/** Why a plan must not be taken, even though its setup is there. */
export interface Refusal {
  rule: 'regime' | 'reward'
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
}

export interface Ruled {
  /** Percent of the capital this plan may lose, after the market mood. */
  riskPct: number
  /** Null when the stop is not below the entry. */
  shares: Sizing | null
  costs: PlanCosts | null
  refusal: Refusal | null
}

/** Rounded down, so that 1.96 never reads as the 2.0 it falls short of. */
const times = (n: number) => (Math.floor(n * 10 + 1e-9) / 10).toFixed(1)
const inr = (paise: number) => `₹${Math.round(paise / 100).toLocaleString('en-IN')}`

/** How many shares a plan may buy, what that costs, and whether your rules allow it. */
export function applyRules(plan: TradePlan, at: { lot?: number; exchange: 'NSE' | 'BSE'; day: string }, { sizing: s, charges, regime, regimeRules }: RuleInput): Ruled {
  const riskPct = regime?.mood === 'caution' ? Number(((s.riskPct * regimeRules.cautionRiskPct) / 100).toFixed(4)) : s.riskPct
  const shares = plan.riskPerShare > 0 ? sizePosition({ lot: at.lot, capital: s.capital, riskPct, entry: plan.entry, stop: plan.stop, maxPositionPct: s.maxPositionPct }) : null
  const costs = shares && planCosts(plan, shares.shares, at.exchange, at.day, charges)
  const waits = plan.state === 'entry_eligible' || plan.state === 'setup_forming'
  return { riskPct, shares, costs, refusal: waits ? refuse(plan, costs, regime, s.minNetReward) : null }
}

function refuse(plan: TradePlan, costs: PlanCosts | null, regime: Regime | null, least: number): Refusal | null {
  if (regime?.mood === 'off') return { rule: 'regime', short: 'the market is Risk-off', why: 'The market is Risk-off, so your rules allow no new trades.' }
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
