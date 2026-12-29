import { z } from 'zod'

/**
 * Every value you can tune. One YAML document holds them all, saved as versions in the private database; anything left out of it
 * takes the built-in value below, so an older version stays valid when a section is added. Each module owns its section.
 * Runs on the server too, so no React or browser code here. Keep the comments in defaults.ts in step.
 */
const pct = z.number().min(0).max(100)

const sizing = z.strictObject({
  capital: z.number().nonnegative().default(500_000),
  riskPct: pct.default(1),
  maxPositionPct: pct.default(25),
  roundTripCostPct: pct.default(0.3),
  rr1: z.number().nonnegative().default(2),
  rr2: z.number().nonnegative().default(3),
})
export type Sizing = z.infer<typeof sizing>

const index = z.strictObject({
  id: z.string().regex(/^(NSE|BSE):[A-Z0-9]+$/, 'expected an id like NSE:NIFTY50'),
  name: z.string().min(1),
  upstox: z.string().min(1),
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
    { id: 'NSE:NIFTYFIN', name: 'Fin Services', upstox: 'NSE_INDEX|Nifty Fin Service' },
    { id: 'BSE:BANKEX', name: 'Bankex', upstox: 'BSE_INDEX|BANKEX' },
    { id: 'NSE:NIFTYMID', name: 'Midcap Select', upstox: 'NSE_INDEX|NIFTY MID SELECT' },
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

const jobs = z.strictObject({
  nightly: z.array(z.string()).refine(ids => new Set(ids).size === ids.length, 'a job is listed twice').default(['ingest']),
})

export const configSchema = z.strictObject({ sizing: sizing.prefault({}), jobs: jobs.prefault({}), market: market.prefault({}), scanners: scanners.prefault({}), live: live.prefault({}), tax: tax.prefault({}) })
export type Config = z.infer<typeof configSchema>

export const DEFAULT_CONFIG: Config = configSchema.parse({})
