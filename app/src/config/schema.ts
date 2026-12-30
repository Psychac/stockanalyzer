import { z } from 'zod'

/**
 * Every value you can tune. One YAML document holds them all, saved as versions in the private database; anything left out of it
 * takes the built-in value below, so an older version stays valid when a section is added. Each module owns its section.
 * Runs on the server too, so no React or browser code here. Keep the comments in defaults.ts in step.
 */
const pct = z.number().min(0).max(100)

/** Settings that no longer exist are dropped, so a config or backup saved with them stays valid. */
const without = (...gone: string[]) => (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter(([k]) => !gone.includes(k))) : v)

const sizing = z.preprocess(without('roundTripCostPct'), z.strictObject({
  capital: z.number().nonnegative().default(500_000),
  riskPct: pct.default(1),
  maxPositionPct: pct.default(25),
  rr1: z.number().nonnegative().default(2),
  rr2: z.number().nonnegative().default(3),
  minNetReward: z.number().min(0).max(20).default(2),
  gapDays: z.number().int().min(20).max(1000).default(250),
}))
export type Sizing = z.infer<typeof sizing>

const index = z.strictObject({
  id: z.string().regex(/^(NSE|BSE):[A-Z0-9]+$/, 'expected an id like NSE:NIFTY50'),
  name: z.string().min(1),
  upstox: z.string().min(1),
  nse: z.string().min(1).optional(),
})
export type IndexConfig = z.infer<typeof index>

const market = z.strictObject({
  admitTurnover: z.number().nonnegative().default(5_000_000),
  keepTurnover: z.number().nonnegative().default(2_500_000),
  waitDays: z.number().int().min(1).max(30).default(5),
  recentSessions: z.number().int().min(1).max(260).default(20),
  indices: z.array(index).min(1).default([
    { id: 'NSE:NIFTY50', name: 'Nifty 50', upstox: 'NSE_INDEX|Nifty 50' },
    { id: 'BSE:SENSEX', name: 'Sensex', upstox: 'BSE_INDEX|SENSEX' },
    { id: 'NSE:NIFTYBANK', name: 'Bank Nifty', upstox: 'NSE_INDEX|Nifty Bank' },
    { id: 'NSE:NIFTYIT', name: 'Nifty IT', upstox: 'NSE_INDEX|Nifty IT' },
    { id: 'NSE:NIFTYFIN', name: 'Fin Services', upstox: 'NSE_INDEX|Nifty Fin Service', nse: 'Nifty Financial Services' },
    { id: 'BSE:BANKEX', name: 'Bankex', upstox: 'BSE_INDEX|BANKEX' },
    { id: 'NSE:NIFTYMID', name: 'Midcap Select', upstox: 'NSE_INDEX|NIFTY MID SELECT', nse: 'Nifty Midcap Select' },
    { id: 'NSE:NIFTY500', name: 'Nifty 500', upstox: 'NSE_INDEX|Nifty 500' },
    { id: 'BSE:BSE500', name: 'BSE 500', upstox: 'BSE_INDEX|BSE500' },
    { id: 'NSE:INDIAVIX', name: 'India VIX', upstox: 'NSE_INDEX|India VIX' },
  ]),
}).superRefine((m, ctx) => {
  if (m.keepTurnover > m.admitTurnover) ctx.addIssue({ code: 'custom', path: ['keepTurnover'], message: 'must not be above admitTurnover' })
  const seen = new Set<string>()
  m.indices.forEach((ix, i) => {
    if (seen.has(ix.id)) ctx.addIssue({ code: 'custom', path: ['indices', i, 'id'], message: `${ix.id} is listed twice` })
    seen.add(ix.id)
  })
})
export type MarketConfig = z.infer<typeof market>

const weight = z.number().min(0).max(5)
const scanners = z.strictObject({
  minPrice: z.number().nonnegative().nullable().default(50),
  minAvgTradedValueCr: z.number().nonnegative().nullable().default(5),
  includeSme: z.boolean().default(false),
  skipT2t: z.boolean().default(false),
  skipLocked: z.boolean().default(false),
  includeWatched: z.boolean().default(false),
  includeUnchecked: z.boolean().default(false),
  ranking: z.strictObject({ trend: weight.default(3), relStrength: weight.default(2), volume: weight.default(2), momentum: weight.default(1) }).prefault({}),
})
export type ScannerDefaults = z.infer<typeof scanners>

const live = z.strictObject({
  staleSec: z.number().int().min(5).max(600).default(30),
})

const tax = z.strictObject({
  longTermMonths: z.number().int().min(1).max(60).default(12),
  slabPct: pct.default(30),
  sttPct: pct.default(0.1),
  years: z.array(z.strictObject({
    from: z.number().int().min(2000).max(2100), equityShortPct: pct, equityLongPct: pct, equityLongFree: z.number().nonnegative(), otherLongPct: pct, cessPct: pct,
  })).min(1).default([{ from: 2025, equityShortPct: 20, equityLongPct: 12.5, equityLongFree: 125_000, otherLongPct: 12.5, cessPct: 4 }]),
  words: z.strictObject({ other: z.array(z.string().min(1)), debt: z.array(z.string().min(1)) }).default({
    other: ['gold', 'silver', 'nasdaq', 's&p 500', 'hang seng', 'fang', 'msci'], debt: ['liquid', 'overnight', 'gilt', 'g-sec', 'gsec', 'sdl', 'bond', 'debt', '1d rate'],
  }),
  kinds: z.record(z.string(), z.enum(['equity', 'other', 'debt'])).default({}),
})
export type TaxConfig = z.infer<typeof tax>

const day = z.iso.date()
const fee = z.number().nonnegative()
const charges = z.strictObject({
  broker: z.string().default('upstox'),
  brokers: z.array(z.strictObject({ id: z.string().min(1), name: z.string().min(1), from: day, brokeragePct: pct, brokerageMin: fee, brokerageMax: fee, dpPerSale: fee })).min(1).default([
    { id: 'upstox', name: 'Upstox', from: '2026-03-01', brokeragePct: 0, brokerageMin: 20, brokerageMax: 20, dpPerSale: 20 },
  ]),
  common: z.array(z.strictObject({ from: day, sttPct: pct, nsePct: pct, bsePct: pct, stampPct: pct, sebiPerCrore: fee, gstPct: pct })).min(1).default([
    { from: '2026-03-01', sttPct: 0.1, nsePct: 0.00307, bsePct: 0.00375, stampPct: 0.015, sebiPerCrore: 10, gstPct: 18 },
  ]),
}).superRefine((c, ctx) => {
  if (!c.brokers.some(b => b.id === c.broker)) ctx.addIssue({ code: 'custom', path: ['broker'], message: `there are no rates for "${c.broker}" under brokers` })
  c.brokers.forEach((b, i) => { if (b.brokerageMin > b.brokerageMax) ctx.addIssue({ code: 'custom', path: ['brokers', i, 'brokerageMin'], message: 'must not be above brokerageMax' }) })
})
export type ChargesConfig = z.infer<typeof charges>

const limits = z.strictObject({
  maxOpen: z.number().int().min(1).max(100).default(5),
  maxOpenRiskPct: pct.default(2),
  maxMonthLossPct: pct.default(3),
  maxFallPct: pct.default(10),
  maxSwingPct: pct.default(10),
})
export type LimitsConfig = z.infer<typeof limits>

const portfolio = z.strictObject({
  maxStockPct: pct.default(12),
  maxSectorPct: pct.default(30),
  weakAverage: z.number().int().min(20).max(250).default(200),
  weakSessions: z.number().int().min(1).max(250).default(60),
  weakFallPct: pct.default(30),
  weakHighSessions: z.number().int().min(20).max(1000).default(250),
  staleDays: z.number().int().min(1).max(365).default(7),
})
export type PortfolioConfig = z.infer<typeof portfolio>

const bets = z.strictObject({
  alikePct: z.number().min(10).max(100).default(60),
  days: z.number().int().min(20).max(1000).default(120),
  minDays: z.number().int().min(10).max(1000).default(60),
  splitPct: z.number().min(5).max(100).default(25),
}).superRefine((b, ctx) => {
  if (b.minDays > b.days) ctx.addIssue({ code: 'custom', path: ['minDays'], message: 'must not be above days' })
})
export type BetsConfig = z.infer<typeof bets>

const metals = z.strictObject({
  goldPct: pct.default(10),
  goldBand: pct.default(3),
  goldWeekly: fee.default(0),
  silverPct: pct.default(5),
  silverBand: pct.default(2),
  silverWeekly: fee.default(0),
  belowTimes: z.number().min(1).max(10).default(1.5),
  sellBands: z.number().min(1).max(10).default(2),
})
export type MetalsConfig = z.infer<typeof metals>

const backtest = z.strictObject({
  slippagePct: z.number().min(0).max(5).default(0.1),
  firstTargetPct: pct.default(50),
  holdoutPct: z.number().min(10).max(50).default(30),
  minTrades: z.number().int().min(1).max(1000).default(50),
  minYears: z.number().min(0).max(30).default(3),
  luckyTrades: z.number().int().min(1).max(50).default(5),
})
export type BacktestConfig = z.infer<typeof backtest>

const sessions = z.number().int().min(1)
const regime = z.strictObject({
  index: z.string().min(1).default('NSE:NIFTY500'),
  fastDays: sessions.max(200).default(50),
  slowDays: sessions.max(250).default(200),
  turnSessions: sessions.max(60).default(10),
  holdSessions: sessions.max(30).default(5),
  cautionRiskPct: pct.default(50),
}).superRefine((r, ctx) => {
  if (r.fastDays >= r.slowDays) ctx.addIssue({ code: 'custom', path: ['fastDays'], message: 'must be below slowDays' })
})
export type RegimeConfig = z.infer<typeof regime>

const jobs = z.strictObject({
  nightly: z.array(z.string()).refine(ids => new Set(ids).size === ids.length, 'a job is listed twice').default(['ingest', 'calendar']),
})

export const configSchema = z.strictObject({ sizing: sizing.prefault({}), jobs: jobs.prefault({}), market: market.prefault({}), scanners: scanners.prefault({}), live: live.prefault({}), tax: tax.prefault({}), charges: charges.prefault({}), regime: regime.prefault({}), limits: limits.prefault({}), bets: bets.prefault({}), portfolio: portfolio.prefault({}), metals: metals.prefault({}), backtest: backtest.prefault({}) })
export type Config = z.infer<typeof configSchema>

export const DEFAULT_CONFIG: Config = configSchema.parse({})
