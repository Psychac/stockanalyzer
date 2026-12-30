import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG } from '../config/schema'
import type { Mood, Regime } from './regime'
import { applyRules, type RuleInput } from './rules'
import type { TradePlan } from './trade'
import { bestPlan, planHeadline, stockNote } from './words'

const NOW = Date.parse('2026-12-24T18:00:00+05:30')
const DAY = '2026-12-24'
const at = { exchange: 'NSE', day: DAY } as const
const plan = (over: Partial<TradePlan> = {}): TradePlan => ({
  strategyId: 's', strategyVersion: 1, state: 'entry_eligible', entry: 100, entryZone: [99, 100], stop: 95, brokenBelow: 95, targets: [{ rr: 2, price: 110 }, { rr: 3, price: 115 }],
  riskPerShare: 5, rewardRisk: 2, score: 80, checks: [{ label: 'a', pass: true, detail: '', weight: 1 }],
  summary: '', level: null, provisional: false, asOf: NOW, timeframe: '1D', holding: '', validBars: 2, validUntil: NOW + 2 * 86_400_000, ...over,
})
const regime = (mood: Mood): Regime => ({ mood, since: 0, sinceStart: false, latest: mood, waiting: 0, asOf: 0, close: 1, fast: 1, slow: 1, falling: false })
const rules = (capital: number, mood: Mood | null = 'on', over = {}): RuleInput => ({
  sizing: { ...DEFAULT_CONFIG.sizing, capital, maxPositionPct: 100, ...over }, charges: DEFAULT_CONFIG.charges, regimeRules: DEFAULT_CONFIG.regime, regime: mood && regime(mood), limits: DEFAULT_CONFIG.limits, book: null, swing: null,
})

describe('trade rules', () => {
  it('allows a plan whose second target earns twice the loss after charges', () => {
    // 1% of 5 lakh over ₹5 a share: 1,000 shares.
    const r = applyRules(plan(), at, rules(500_000))
    expect(r.shares?.shares).toBe(1000)
    // The first target is 2 times the risk before charges, so it is below 2 after them. It must not decide.
    expect(r.costs!.targets[0].rr).toBeLessThan(2)
    expect(r.costs!.targets[1].rr).toBeGreaterThan(2)
    expect(r.refusal).toBeNull()
  })
  it('refuses a trade too small for its charges, matching a calculation by hand', () => {
    // 1% of ₹10,000 is ₹100: 20 shares, bought for ₹2,000, sold at ₹1,900 (stop) or ₹2,300 (second target).
    // Buying: 20 + STT 2.00 + exchange 0.06 + stamp 0.30 + SEBI 0 + GST on 20.06 = 3.61: ₹25.97.
    // Stop: 20 + 1.90 + 0.06 + DP 20 + GST on 40.06 = 7.21: ₹49.17. So ₹75.14 of charges, and ₹175.14 lost.
    // Target: 20 + 2.30 + 0.07 + 20 + GST on 40.07 = 7.21: ₹49.58. So 300 - 75.55 = ₹224.45, 1.28 times the loss.
    const r = applyRules(plan(), at, rules(10_000))
    expect(r.costs).toMatchObject({ stoppedPaise: 7514, lossPaise: 17_514 })
    expect(r.costs!.targets[1].gainPaise).toBe(22_445)
    expect(r.refusal).toEqual({
      rule: 'reward', short: 'charges take too much of it',
      why: 'After charges, its last target earns only 1.2 times what you would lose. Your least is 2. The trade is too small for its charges, about ₹75 if stopped.',
    })
  })
  it('says so when the target itself is too near, or the trade would lose money', () => {
    const near = applyRules(plan({ targets: [{ rr: 1, price: 105 }, { rr: 1.5, price: 107.5 }] }), at, rules(500_000))
    expect(near.refusal).toMatchObject({ rule: 'reward', short: 'it earns too little for its risk' })
    expect(applyRules(plan(), at, rules(1000)).refusal?.why).toMatch(/^After charges, even its last target would lose money\./)
  })
  it('never prints the least itself for a plan that falls just short of it', () => {
    const { costs } = applyRules(plan(), at, rules(500_000))
    const least = costs!.targets[1].rr + 0.001
    expect(applyRules(plan(), at, rules(500_000, 'on', { minNetReward: least })).refusal?.why).toContain(`${(Math.floor(costs!.targets[1].rr * 10) / 10).toFixed(1)} times`)
    expect(applyRules(plan(), at, rules(10_000, 'on', { minNetReward: 0 })).refusal).toBeNull()
  })
  it('refuses every new trade in Risk-off, forming ones too, for that reason first', () => {
    for (const state of ['entry_eligible', 'setup_forming'] as const) {
      expect(applyRules(plan({ state }), at, rules(10_000, 'off')).refusal).toMatchObject({ rule: 'regime', why: 'The market is Risk-off, so your rules allow no new trades.' })
    }
    expect(applyRules(plan({ state: 'watching' }), at, rules(500_000, 'off')).refusal).toBeNull()
  })
  it('halves the risk in Caution', () => {
    const r = applyRules(plan(), at, rules(500_000, 'caution'))
    expect(r).toMatchObject({ riskPct: 0.5, shares: { shares: 500, plannedRisk: 2500 }, refusal: null })
  })
  it('refuses nothing for a mood that is not known', () => {
    expect(applyRules(plan(), at, rules(500_000, null))).toMatchObject({ riskPct: 1, refusal: null })
  })
  it('has nothing to judge when not one share fits', () => {
    expect(applyRules(plan(), at, rules(100))).toMatchObject({ shares: { shares: 0 }, costs: null, refusal: null })
  })
})

describe('limits on all trades together', () => {
  // 5 lakh of capital: 2% at risk is ₹10,000, 3% lost is ₹15,000. This plan risks 1%, ₹5,000.
  const why = (book: object, over = {}) => applyRules(plan(), at, { ...rules(500_000, 'on', over), book: { open: 0, openRiskPaise: 0, monthPaise: 0, fallPaise: 0, ...book } }).refusal
  it('allows a trade that just fits', () => {
    expect(why({ open: 4, openRiskPaise: 500_000, monthPaise: -1_499_999 })).toBeNull()
  })
  it('refuses one more than the most open trades', () => {
    expect(why({ open: 5 })).toEqual({ rule: 'open', short: 'you already have 5 open trades', why: 'You already have 5 open trades, and your limit is 5. Finish one first.' })
  })
  it('refuses more risk than all trades may have together', () => {
    expect(why({ open: 1, openRiskPaise: 750_000 })).toMatchObject({ rule: 'risk', why: 'Your open trades risk 1.5% of your capital and this one 1%. Together that is more than your limit of 2%.' })
    expect(why({ open: 1, openRiskPaise: 500_001 })?.rule).toBe('risk')
  })
  it('refuses every trade once the month has lost too much, but not for a gain', () => {
    expect(why({ monthPaise: -1_500_000 })).toMatchObject({ rule: 'month', why: 'You have lost ₹15,000 this month, 3% of your capital. Your limit is 3%, so no new trades until next month.' })
    expect(why({ monthPaise: 9_000_000 })).toBeNull()
  })
  it('pauses after a deep fall until there is a review', () => {
    // 10% of 5 lakh is ₹50,000.
    expect(why({ fallPaise: 4_999_999 })).toBeNull()
    expect(why({ fallPaise: 5_000_000, open: 9 })).toMatchObject({ rule: 'drawdown', why: 'Your trades are ₹50,000 below their best, 10% of your capital. Your limit is 10%, so no new trades until you write a review under Swing, Your trades.' })
  })
  it('checks nothing when your trades are not known', () => {
    expect(applyRules(plan(), at, rules(500_000)).refusal).toBeNull()
  })
})

describe('the cap on swing trades', () => {
  // This plan buys 1,000 shares at ₹100: ₹1,00,000. With 25 lakh in all, 10% is ₹2,50,000.
  const why = (usedPaise: number, wholePaise: number) => applyRules(plan(), at, { ...rules(500_000), swing: { usedPaise, wholePaise } }).refusal
  it('allows a trade that just fits', () => expect(why(15_000_000, 250_000_000)).toBeNull())
  it('refuses one that goes over it with the others', () => {
    expect(why(15_000_100, 250_000_000)).toEqual({
      rule: 'swing', short: 'it would put too much of your money in swing trades',
      why: 'You have ₹1,50,001 in swing trades and this one needs ₹1,00,000. Together that is more than your limit of ₹2,50,000, 10% of your money.',
    })
  })
  it('says what to change when the trade is too large by itself', () => {
    expect(why(0, 90_000_000)?.why).toMatch(/^This trade needs ₹1,00,000\. By itself that is more than your limit of ₹90,000, 10% of your money\. A smaller capital/)
  })
})

describe('a refused plan in words', () => {
  const refusal = { rule: 'regime', short: 'the market is Risk-off', why: '' } as const
  it('says why beside the setup, but not once the entry has expired', () => {
    expect(stockNote({ ...plan(), refusal }, 'Breakout', [], NOW)).toBe('Breakout entry is open, but the market is Risk-off')
    expect(planHeadline({ ...plan(), refusal }, 'Breakout', [], NOW)).toBe('Breakout entry is open, but the market is Risk-off. 1 of 1 checks pass.')
    expect(stockNote({ ...plan({ validUntil: NOW - 2 * 86_400_000 }), refusal }, 'Breakout', [], NOW)).toBe('Breakout entry has expired')
  })
  it('shows an allowed plan before a refused one in the same state', () => {
    const best = bestPlan([{ ...plan({ score: 95, strategyId: 'a' }), refusal }, { ...plan({ score: 60, strategyId: 'b' }), refusal: null }])
    expect(best?.strategyId).toBe('b')
  })
})
