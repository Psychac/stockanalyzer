import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG } from '../config/schema'
import { demoProvider } from '../providers/demo'
import { firstDay, measure, report, signalsOf, simulate, summaryOf, trackOf, type Rules, type Signal } from './backtest'
import { nextTradingDay } from './calendar'
import { resultOf } from './journal'
import { sessionOpen } from './time'
import { STRATEGIES, swingBreakout, type TradePlan } from './trade'
import type { Candle, CandleSet } from './types'

const days = (n: number) => { const out = ['2026-10-01']; while (out.length < n) out.push(nextTradingDay(out[out.length - 1])); return out }
const D = days(40)
const bar = (day: string, o: number, h: number, l: number, c: number): Candle => ({ t: sessionOpen(day), o, h, l, c, v: 1e6, closed: true })
/** Rises a little every day, so the mood is Risk-on from the fourth day (D[3]). */
const index = D.map((d, i) => bar(d, 1000 + i, 1000 + i, 1000 + i, 1000 + i))
const T = (candles: Candle[]) => () => trackOf({ candles })
const free = { ...DEFAULT_CONFIG.charges, brokers: DEFAULT_CONFIG.charges.brokers.map(b => ({ ...b, brokerageMin: 0, brokerageMax: 0, dpPerSale: 0 })), common: DEFAULT_CONFIG.charges.common.map(c => ({ ...c, sttPct: 0, nsePct: 0, bsePct: 0, stampPct: 0, sebiPerCrore: 0 })) }
/** No charges and no slippage, 1 lakh, 1% risk: a stop ₹5 away gives 200 shares, or 250 with a cap of 25% at ₹100. */
const rules = (over: Partial<Rules> = {}): Rules => ({
  sizing: { ...DEFAULT_CONFIG.sizing, capital: 100_000 }, charges: free, limits: DEFAULT_CONFIG.limits, backtest: { ...DEFAULT_CONFIG.backtest, slippagePct: 0 },
  regimeRules: { ...DEFAULT_CONFIG.regime, fastDays: 2, slowDays: 4, turnSessions: 1, holdSessions: 2 }, ...over,
})
const instrument = (id: string) => ({ id, exchange: 'NSE' as const, symbol: id.slice(4), name: id.slice(4), sector: 'X', kind: 'equity' as const })
/** Buy at up to 100, stop 95, targets 110 and 115. */
const signal = (day: string, id = 'NSE:A', over: Partial<TradePlan> = {}): Signal => ({
  day, instrument: instrument(id), strategy: swingBreakout, traded: 1e9,
  plan: {
    strategyId: 'swing-breakout', strategyVersion: 1, state: 'entry_eligible', entry: 100, entryZone: [99, 100], stop: 95, brokenBelow: 98, targets: [{ rr: 2, price: 110 }, { rr: 3, price: 115 }],
    riskPerShare: 5, rewardRisk: 2, score: 80, checks: [], summary: '', level: 98, provisional: false, asOf: sessionOpen(day), timeframe: '1D', holding: '', validBars: 3, validUntil: 0, ...over,
  },
})
/** Bars from D[5] on; the signal is at the close of D[4]. */
const play = (bars: [number, number, number, number][], over: Partial<Rules> = {}, s = signal(D[4])) => simulate([s], T([bar(D[4], 100, 101, 99, 100), ...bars.map((b, i) => bar(D[5 + i], ...b))]), index, rules(over))
const end = (r: ReturnType<typeof play>) => r.curve.at(-1)!.equityPaise / 100

describe('one trade, by hand', () => {
  it('buys at the next opening, sells half at each target', () => {
    // 200 shares at 99. 100 at 110 and 100 at 115: 1,100 + 1,600.
    const r = play([[99, 101, 98.5, 100], [101, 111, 100, 110.5], [111, 116, 110, 115.5]])
    expect(r.trades).toMatchObject([{ opened: D[5], quantity: 200, amountPaise: 1_980_000, exits: [{ date: D[6], quantity: 100, amountPaise: 1_100_000 }, { date: D[7], quantity: 100, amountPaise: 1_150_000 }] }])
    expect(end(r)).toBe(102_700)
  })
  it('sells at the stop, and at the opening when that is lower', () => {
    expect(end(play([[99, 101, 98.5, 100], [97, 98, 94, 96]]))).toBe(100_000 - 200 * 4)
    expect(end(play([[99, 101, 98.5, 100], [90, 92, 89, 91]]))).toBe(100_000 - 200 * 9)
    // Also on the day it was bought.
    expect(end(play([[99, 100, 94, 96]]))).toBe(100_000 - 200 * 4)
  })
  it('takes the stop when a day reached both', () => {
    expect(end(play([[99, 101, 98.5, 100], [100, 120, 94, 118]]))).toBe(100_000 - 200 * 4)
  })
  it('does not count a target that was only touched, and sells at an opening above it', () => {
    expect(play([[99, 101, 98.5, 100], [100, 110, 99, 109]]).trades[0].exits.map(x => x.date)).toEqual([D[25]])
    // All at the opening of 117, above both targets.
    expect(end(play([[99, 101, 98.5, 100], [117, 118, 116, 117]]))).toBe(100_000 + 200 * 18)
  })
  it('skips an opening outside the range, a day at one price, and a day without trading', () => {
    for (const b of [[100.05, 103, 100, 102], [97.9, 100, 97, 99], [99, 99, 99, 99]] as [number, number, number, number][]) expect(play([b])).toMatchObject({ trades: [], skipped: 1 })
    expect(play([])).toMatchObject({ trades: [], skipped: 1 })
  })
  it('cannot sell on a day stuck at one price', () => {
    // Stuck at 90, then opens at 85.
    expect(end(play([[99, 101, 98.5, 100], [90, 90, 90, 90], [85, 86, 84, 85]]))).toBe(100_000 - 200 * 14)
  })
  it('sells at the opening after the longest time held', () => {
    const quiet = Array.from({ length: 25 }, (): [number, number, number, number] => [100, 101, 99, 100])
    const [t] = play(quiet).trades
    // Bought on D[5], held for 20 sessions up to D[24].
    expect(t.exits).toEqual([{ date: D[25], quantity: 200, amountPaise: 2_000_000, chargesPaise: 0 }])
  })
  it('gives up a stock that has no prices any more, at its last one', () => {
    const r = play([[99, 101, 98.5, 100], [97, 98, 96, 97]])
    expect(r.vanished).toBe(1)
    expect(end(r)).toBe(100_000 - 200 * 2)
  })
  it('takes off slippage and real charges', () => {
    const r = play([[99, 101, 98.5, 100], [97, 98, 94, 96]], { charges: DEFAULT_CONFIG.charges, sizing: { ...DEFAULT_CONFIG.sizing, capital: 1_000_000 }, backtest: { ...DEFAULT_CONFIG.backtest, slippagePct: 0.1 } })
    const [t] = r.trades
    // Bought at 99.099, sold at 94.905: 0.1% worse than the opening and than the stop.
    expect(t.amountPaise / t.quantity).toBeCloseTo(9909.9, 1)
    expect(t.exits[0].amountPaise / t.quantity).toBeCloseTo(9490.5, 1)
    expect(t.chargesPaise).toBeGreaterThan(0)
    expect(end(r) * 100).toBe(100_000_000 + resultOf(t).netPaise)
  })
})

describe('the rules of today', () => {
  const flat = T(D.map(d => bar(d, 100, 101, 99, 100)))
  const many = (n: number, over: Partial<TradePlan> = {}) => Array.from({ length: n }, (_, i) => signal(D[4], `NSE:S${i}`, over))
  it('takes no more trades than the limits allow, the best score first', () => {
    // 1% each: the limit of 2% on open risk leaves room for two.
    const r = simulate([...many(3), signal(D[4], 'NSE:BEST', { score: 99 })], flat, index, rules())
    expect(r.trades.map(t => t.instrumentId)).toEqual(['NSE:BEST', 'NSE:S0'])
    expect(r.refused).toEqual({ risk: 2 })
    const limits = { maxOpen: 3, maxOpenRiskPct: 100, maxMonthLossPct: 3, maxFallPct: 10, maxSwingPct: 10 }
    expect(simulate(many(5), flat, index, rules({ limits })).refused).toEqual({ open: 2 })
  })
  it('never spends money it does not have', () => {
    const r = simulate(many(9), flat, index, rules({ limits: { maxOpen: 9, maxOpenRiskPct: 100, maxMonthLossPct: 100, maxFallPct: 10, maxSwingPct: 10 }, sizing: { ...DEFAULT_CONFIG.sizing, capital: 100_000, riskPct: 5 } }))
    // A cap of 25% each: three full ones, most of a fourth, and a share or two for what is left.
    expect(r.trades.map(t => t.quantity)).toEqual([250, 250, 250, 248, 1])
    expect(r.trades.reduce((n, t) => n + t.amountPaise, 0)).toBeLessThanOrEqual(10_000_000)
  })
  it('buys nothing in Risk-off, and not the same stock twice', () => {
    const falling = D.map((d, i) => bar(d, 1000 - i, 1000 - i, 1000 - i, 1000 - i))
    expect(simulate([signal(D[4])], flat, falling, rules())).toMatchObject({ trades: [], refused: { regime: 1 } })
    expect(simulate([signal(D[4]), signal(D[4]), signal(D[6])], flat, index, rules()).trades).toHaveLength(1)
  })
})

describe('splits on the way', () => {
  const quiet = (n: number): [number, number, number, number][] => Array.from({ length: n }, () => [100, 101, 99, 100])
  it('changes nothing for a trade that is open meanwhile', () => {
    const before = play([[99, 101, 98.5, 100], [101, 111, 100, 110.5], [111, 116, 110, 115.5]])
    // The same, but five shares for each from the second day on.
    const candles = [bar(D[4], 100, 101, 99, 100), bar(D[5], 99, 101, 98.5, 100), bar(D[6], 20.2, 22.2, 20, 22.1), bar(D[7], 22.2, 23.2, 22, 23.1)]
    const after = simulate([signal(D[4])], () => trackOf({ candles, events: [{ date: D[6], factor: 1 / 5, what: 'Split' }] }), index, rules())
    expect(after.trades).toEqual(before.trades)
    expect(end(after)).toBe(end(before))
  })
  it('finds what was a signal in the prices of its day, whatever was split later', async () => {
    const [i] = await demoProvider.getInstruments!()
    const set = await demoProvider.getHistoricalCandles(i, '1D', 400)
    const u = { minPrice: 50, minAvgTradedValueCr: null, includeSme: true, skipT2t: false, skipLocked: false }
    const plain = signalsOf(set, STRATEGIES, [2, 3], '2000-01-01', u)
    expect(plain.length).toBeGreaterThan(3)
    // Two shares for one from bar 350 on: until then nothing may change, and afterwards it is the same at half the price.
    const at = 350, date = new Date(set.candles[at].t + 5.5 * 3600_000).toISOString().slice(0, 10)
    const split: CandleSet = { ...set, events: [{ date, factor: 0.5, what: 'Bonus 1:1' }], candles: set.candles.map((c, n) => (n < at ? c : { ...c, o: c.o / 2, h: c.h / 2, l: c.l / 2, c: c.c / 2, v: c.v * 2 })) }
    const found = signalsOf(split, STRATEGIES, [2, 3], '2000-01-01', { ...u, minPrice: null })
    expect(found.filter(s => s.day < date)).toEqual(signalsOf({ ...set, candles: set.candles.slice(0, at) }, STRATEGIES, [2, 3], '2000-01-01', u))
    const later = plain.filter(s => s.day >= date)
    expect(found.filter(s => s.day >= date).map(s => s.day)).toEqual(later.map(s => s.day))
    // The averages start 260 bars before the split, so they differ a little.
    found.filter(s => s.day >= date).forEach((s, n) => expect(s.plan.stop * 2 / later[n].plan.stop).toBeCloseTo(1, 3))
  })
  it('leaves out the days on which a stock was SME', async () => {
    const [i] = await demoProvider.getInstruments!()
    const set = await demoProvider.getHistoricalCandles(i, '1D', 400)
    const u = { minPrice: null, minAvgTradedValueCr: null, includeSme: false, skipT2t: false, skipLocked: false }
    const all = signalsOf(set, STRATEGIES, [2, 3], '2000-01-01', u), middle = all[Math.floor(all.length / 2)].day
    expect(signalsOf({ ...set, instrument: { ...set.instrument, board: 'S' } }, STRATEGIES, [2, 3], '2000-01-01', u, [['2000-01-03', 'S'], [middle, '']])).toHaveLength(all.filter(s => s.day >= middle).length)
  })
  it('keeps a test small', () => {
    const r = summaryOf(report([signal(D[4])], T([bar(D[4], 100, 101, 99, 100), ...quiet(25).map((b, i) => bar(D[5 + i], ...b))]), index, rules())!)
    expect(r.samples).toEqual([{ id: '0', name: 'A', opened: D[5], closed: D[25], netPaise: 0 }])
    expect(r.years.map(y => y.year)).toEqual([...new Set(D.slice(3).map(d => d.slice(0, 4)))])
    expect(r.curve).toHaveLength(37)
  })
})

describe('no look into the future', () => {
  it('finds the same signals when everything after each day is cut off', async () => {
    const list = await demoProvider.getInstruments!()
    let seen = 0
    for (const i of list.slice(0, 6)) {
      const set = await demoProvider.getHistoricalCandles(i, '1D', 400)
      for (const s of STRATEGIES) for (let n = 230; n < 400; n += 13) {
        const cut: CandleSet = { ...set, candles: set.candles.slice(0, n + 1) }
        expect(s.evaluate(set, undefined, undefined, n)).toEqual(s.evaluate(cut))
        seen++
      }
      const u = { minPrice: null, minAvgTradedValueCr: null, includeSme: true, skipT2t: false, skipLocked: false }
      const all = signalsOf(set, STRATEGIES, [2, 3], '2000-01-01', u)
      const early = signalsOf({ ...set, candles: set.candles.slice(0, 320) }, STRATEGIES, [2, 3], '2000-01-01', u)
      expect(all.slice(0, early.length)).toEqual(early)
    }
    expect(seen).toBeGreaterThan(100)
  })
})

describe('what a run shows', () => {
  const at = (equity: number[], idx: number[]) => equity.map((e, i) => ({ day: D[i], equityPaise: e * 100, index: idx[i] }))
  it('gives the return, the worst fall and how long it lasted', () => {
    // From a high of 120 down to 90 is 25%. Below that high for 3 sessions.
    expect(measure(at([100, 120, 90, 108, 119, 126], [100, 101, 99, 102, 103, 105]), [], index)).toMatchObject({
      sessions: 5, returnPct: expect.closeTo(26), worstFallPct: -25, longestFall: 3, yearlyPct: null, sharpe: null, index: { returnPct: expect.closeTo(5), worstFallPct: expect.closeTo(-1.9802, 3) },
    })
  })
  it('gives a yearly figure only over a year', () => {
    const m = measure([{ day: '2024-01-01', equityPaise: 100, index: 100 }, { day: '2025-01-01', equityPaise: 110, index: 100 }, { day: '2025-12-31', equityPaise: 121, index: 100 }], [], index)
    expect(m.yearlyPct).toBeCloseTo(10, 1)
  })
  it('doubts a result from few days and trades, one that a few trades made, and one worse than the index', () => {
    const r = report([signal(D[4])], T([bar(D[4], 100, 101, 99, 100), bar(D[5], 99, 101, 98.5, 100), bar(D[6], 117, 118, 116, 117)]), index, rules())!
    expect(r.all.stats).toMatchObject({ closed: 1, wins: 1 })
    expect(r.doubts).toEqual([expect.stringMatching(/^It covers only 36 trading days/), expect.stringMatching(/^Only 1 finished trade\./), 'Without its best 5 trades it would have made nothing.', 'It lost money in the latest 30% of the days.'])
    const lost = report([signal(D[4])], T([bar(D[4], 100, 101, 99, 100), bar(D[5], 99, 101, 94, 95)]), index, rules())!
    expect(lost.doubts.slice(2)).toEqual(['It lost money.', 'Just holding the index did as well or better.'])
  })
  it('starts when the mood is known', () => {
    expect(firstDay(index, rules())).toBe(D[3])
    expect(firstDay(index.slice(0, 3), rules())).toBeNull()
    expect(report([], T([bar(D[0], 1, 1, 1, 1)]), index.slice(0, 5), rules())).toBeNull()
  })
})
