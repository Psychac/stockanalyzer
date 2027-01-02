import { describe, expect, it } from 'vitest'
import type { Candle } from './types'
import type { TradePlan } from './trade'
import { STRATEGIES, sizePosition } from './trade'
import { bestPlan, breadthWords, company, entryOpen, holdOff, marketWords, planHeadline, planWords, say, stockNote, testWords, testedWords, watchRank } from './words'

const DAY = 86_400_000
const NOW = Date.parse('2026-12-24T18:00:00+05:30')
const bars = (closes: number[]): Candle[] => closes.map((c, i) => ({ t: NOW - (closes.length - i) * DAY, o: c, h: c, l: c, c, v: 1, closed: true }))
const plan = (over: Partial<TradePlan> = {}): TradePlan => ({
  strategyId: 's', strategyVersion: 1, state: 'entry_eligible', entry: 392, entryZone: [380, 395], stop: 374, brokenBelow: 374, targets: [{ rr: 2, price: 428 }, { rr: 3, price: 446 }],
  riskPerShare: 18, rewardRisk: 2, score: 80, checks: [{ label: 'a', pass: true, detail: '', weight: 1 }, { label: 'b', pass: false, detail: '', weight: 1 }],
  summary: '', level: null, provisional: false, asOf: NOW, timeframe: '1D', holding: '', validBars: 2, validUntil: NOW + 2 * DAY, ...over,
})

describe('a reason to wait with an open entry', () => {
  it('is surveillance, or a price stuck at the upper limit, but not at the lower one', () => {
    expect(holdOff(true, { side: 'up', pct: 5 })).toBe('the exchange has it under surveillance')
    expect(holdOff(false, { side: 'up', pct: 5 })).toBe('it looks stuck at its upper limit')
    expect(holdOff(false, { side: 'down', pct: 5 })).toBeNull()
    expect(holdOff(false, null)).toBeNull()
  })
})

describe('market sentence', () => {
  const nifty = { name: 'Nifty 50', live: false }
  it('joins the index and the number of stocks that moved with it, or against it', () => {
    expect(marketWords({ ...nifty, changePct: 0.42, breadth: { adv: 1412, dec: 934 } })).toBe('Nifty 50 rose 0.42%, and more stocks rose than fell.')
    expect(marketWords({ ...nifty, changePct: 0.42, breadth: { adv: 900, dec: 1400 } })).toBe('Nifty 50 rose 0.42%, but more stocks fell than rose.')
    expect(marketWords({ ...nifty, changePct: -1.2, breadth: { adv: 900, dec: 1400 } })).toBe('Nifty 50 fell 1.20%, and more stocks fell than rose.')
    expect(marketWords({ ...nifty, changePct: 0.01, breadth: { adv: 5, dec: 5 } })).toBe('Nifty 50 was flat, and as many stocks rose as fell.')
  })
  it('names the day when it is not the latest session', () => {
    expect(marketWords({ ...nifty, changePct: 0.27, on: '18 Dec' })).toBe('Nifty 50 rose 0.27% on 18 Dec.')
    expect(marketWords({ ...nifty, changePct: 0, on: '18 Dec' })).toBe('Nifty 50 was flat on 18 Dec.')
  })
  it('drops only a closing Ltd from a company name', () => {
    expect(company('RELIANCE INDUSTRIES LTD.')).toBe('RELIANCE INDUSTRIES')
    expect(company('Infosys Limited')).toBe('Infosys')
    expect(company('Limited')).toBe('Limited')
    expect(company('Unlimited Foods')).toBe('Unlimited Foods')
  })
  it('says only what is known', () => {
    expect(marketWords({ ...nifty, changePct: 0.42, live: true })).toBe('Nifty 50 is up 0.42%.')
    expect(marketWords({ ...nifty, changePct: null, breadth: { adv: 2, dec: 1 } })).toBe('More stocks rose than fell.')
    expect(marketWords({ ...nifty, changePct: null })).toBeNull()
  })
  it('counts in tenths, without rounding to all or none', () => {
    expect(breadthWords(1412, 2420)).toBe('6 in 10 stocks rose')
    expect(breadthWords(2400, 2420)).toBe('Nearly all stocks rose')
    expect(breadthWords(20, 2420)).toBe('Hardly any stocks rose')
    expect(breadthWords(0, 10)).toBe('No stocks rose')
    expect(breadthWords(10, 10)).toBe('Every stock rose')
  })
})

describe('stock note', () => {
  it('leads with the open entry, and stops calling it open when its days have run out', () => {
    expect(stockNote(plan(), 'Pullback', bars([390, 391]), NOW)).toBe('Pullback entry is open')
    const old = plan({ validUntil: NOW - 2 * DAY })
    expect(entryOpen(old, NOW)).toBe(false)
    expect(stockNote(old, 'Pullback', bars([390, 391]), NOW)).toBe('Pullback entry has expired')
    expect(planWords(old, null, 1, 391, NOW)).toBeNull()
  })
  it('names the trigger of a forming setup only when it is above the price', () => {
    expect(stockNote(plan({ state: 'setup_forming', entry: 1420 }), 'Breakout', bars([1400, 1412.6]), NOW)).toBe('Breakout forming, needs a close above ₹1,420')
    expect(stockNote(plan({ state: 'setup_forming', entry: 391 }), 'Pullback', bars([390, 391]), NOW)).toBe('Pullback forming, not confirmed yet')
  })
  it('falls back to the 50-day average, or says there is no setup', () => {
    const watching = plan({ state: 'watching' })
    expect(stockNote(watching, 'Breakout', bars([...Array(49).fill(100), 90]), NOW)).toBe('Below its 50-day average')
    expect(stockNote(watching, 'Breakout', bars([...Array(49).fill(100), 110]), NOW)).toBe('No setup')
    expect(stockNote(watching, 'Breakout', bars([100, 90]), NOW)).toBe('No setup')
    expect(planHeadline(watching, 'Breakout', bars([100, 90]), NOW)).toBe('No breakout setup right now. 1 of 2 checks pass.')
  })
  it('prefers an open entry to a better score', () => {
    const best = bestPlan([plan({ state: 'watching', score: 95, strategyId: 'a' }), plan({ score: 60, strategyId: 'b' }), plan({ state: 'setup_forming', score: 90, strategyId: 'c' })])
    expect(best?.strategyId).toBe('b')
  })
})

describe('plan in words', () => {
  const size = (capital: number, maxPositionPct = 100) => sizePosition({ capital, riskPct: 1, entry: 392, stop: 374, maxPositionPct })
  it('reads as it was designed', () => {
    // 1% of 5,00,000 is 5,000; 5,000 / 18 = 277 shares; 277 × 392 = 1,08,584; 277 × 18 = 4,986.
    expect(planWords(plan(), size(500_000), 1, 391.2, NOW)).toEqual({
      title: 'If you take it', first: null, buy: 'Buy 277 shares near ₹392.', stop: '₹374', targets: ['₹428', '₹446'],
      cost: 'Costs about ₹1,08,584. You would lose about ₹4,986 if stopped, 1% of your capital.',
    })
  })
  it('adds the charges', () => {
    expect(planWords(plan(), size(500_000), 1, 391.2, NOW, { stoppedPaise: 30_449, lossPaise: 0, targets: [] })?.cost).toMatch(/1% of your capital\. Charges add about ₹304\.$/)
  })
  it('does not claim the full risk when the position size is the limit', () => {
    expect(planWords(plan(), size(500_000, 10), 1, 391.2, NOW)?.cost).toBe('Costs about ₹49,784. You would lose about ₹2,286 if stopped.')
  })
  it('waits for a trigger, and has no cost when not one share fits', () => {
    const w = planWords(plan({ state: 'setup_forming' }), size(1000), 1, 385, NOW)
    expect(w).toMatchObject({ title: 'If it triggers', first: 'Wait for a close above ₹392.', buy: 'Buy near ₹392.', cost: null })
  })
  it('has nothing to say without a setup', () => {
    expect(planWords(plan({ state: 'watching' }), size(500_000), 1, 391, NOW)).toBeNull()
    expect(planWords(plan({ state: 'missed_entry' }), size(500_000), 1, 391, NOW)).toBeNull()
  })
  it('writes prices simply', () => expect([say(391.96), say(1420.4), say(374)]).toEqual(['₹392', '₹1,420', '₹374']))
})

describe('how a strategy did on past prices', () => {
  const lost = { kind: 'Breakout', version: 1, tested: { version: 1, on: '2027-01-01', yearPct: -3.2, indexPct: 12 } }
  const won = { kind: 'Rotation', version: 1, tested: { version: 1, on: '2027-01-01', yearPct: 14, indexPct: 12 } }
  it('warns against real money only when it lost', () => {
    expect(testWords(lost)).toBe('On past prices, Breakout plans lost 3.2% a year, while the Nifty 500 made 12.0%. Do not use them with real money.')
    expect(testWords(won)).toBe('On past prices, Rotation plans made 14.0% a year, while the Nifty 500 made 12.0%.')
  })
  it('does not count for a later version', () => {
    expect(testWords({ ...lost, version: 2 })).toBe('Breakout plans have not been tested on past prices.')
    expect(testedWords([lost, { ...lost, kind: 'Pullback', version: 2 }, won])).toBe('Tested on past prices, Breakout plans lost money. Pullback plans have not been tested on past prices.')
  })
  it('is known for the strategies in use', () => {
    expect(testedWords(STRATEGIES)).toBe('Tested on past prices, Breakout and Pullback plans lost money.')
  })
})

describe('the order of followed stocks', () => {
  it('puts an open entry your limits refuse before one that is forming, and rejected ones last', () => {
    const r = { rejected: false, needsYou: false, open: false, forming: false }
    const list = [{ ...r, rejected: true, open: true }, r, { ...r, forming: true }, { ...r, open: true }, { ...r, open: true, needsYou: true }]
    expect(list.map(watchRank)).toEqual([4, 3, 2, 1, 0])
  })
})
