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

const OTHER_FUNDS = ['gold', 'silver', 'nasdaq', 's&p 500', 'hang seng', 'fang']
/** The built-in list until 31 Dec 2026. Saved settings hold a copy of it. The MSCI funds in India hold Indian shares, so the word is gone. */
const OTHER_FUNDS_BEFORE = [...OTHER_FUNDS, 'msci'].join()

const tax = z.strictObject({
  longTermMonths: z.number().int().min(1).max(60).default(12),
  slabPct: pct.default(30),
  sttPct: pct.default(0.1),
  years: z.array(z.strictObject({
    from: z.number().int().min(2000).max(2100), equityShortPct: pct, equityLongPct: pct, equityLongFree: z.number().nonnegative(), otherLongPct: pct, cessPct: pct,
  })).min(1).default([{ from: 2025, equityShortPct: 20, equityLongPct: 12.5, equityLongFree: 125_000, otherLongPct: 12.5, cessPct: 4 }]),
  words: z.strictObject({ other: z.array(z.string().min(1)).transform(w => (w.join() === OTHER_FUNDS_BEFORE ? OTHER_FUNDS : w)), debt: z.array(z.string().min(1)) }).default({
    other: OTHER_FUNDS, debt: ['liquid', 'overnight', 'gilt', 'g-sec', 'gsec', 'sdl', 'bond', 'debt', '1d rate'],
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
  newDays: z.number().int().min(1).max(365).default(30),
  unlistedDays: z.number().int().min(0).max(90).default(15),
  yardstick: z.string().min(1).default('NSE:NIFTY500'),
  comingDays: z.number().int().min(1).max(365).default(45),
  taxWaitDays: z.number().int().min(0).max(365).default(90),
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

const demergers = z.strictObject({ parted: z.array(z.strictObject({
  from: z.string().regex(/^(NSE|BSE):\S+$/), to: z.string().regex(/^(NSE|BSE):\S+$/), toName: z.string().min(1), date: day,
  get: z.number().int().positive(), per: z.number().int().positive(), costPct: z.number().positive().lt(100),
})).default([
  { from: 'NSE:TMPV', to: 'NSE:TMCV', toName: 'Tata Motors', date: '2025-10-14', get: 1, per: 1, costPct: 31.15 },
]) })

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

type Follow = { name: string; kind: 'index' | 'sector' | 'strategy' | 'metal' | 'foreign' | 'bond' | 'cash'; words: string[] }
const FOLLOWS: Follow[] = [
  { name: 'Cash', kind: 'cash', words: ['liquid', 'liq', 'overnight', 'cash', '1d rate', 'money market'] },
  { name: 'Government and other bonds', kind: 'bond', words: ['gilt', 'gsec', 'g-sec', 'sdl', 'bond', 'ebbetf', 'bbetf'] },
  { name: 'Gold and silver together', kind: 'metal', words: ['gold silver', 'gold and silver', 'silver gold'] },
  { name: 'Silver', kind: 'metal', words: ['silver', 'silv', 'sbisil', 'slvr'] },
  { name: 'Gold', kind: 'metal', words: ['gold'] },
  { name: 'Nasdaq', kind: 'foreign', words: ['nasdaq', 'mon100', 'monq50'] },
  { name: 'S&P 500', kind: 'foreign', words: ['s&p 500', 'masptop50'] },
  { name: 'US technology giants', kind: 'foreign', words: ['fang'] },
  { name: 'Hang Seng Tech', kind: 'foreign', words: ['hang seng tech', 'mahktech'] },
  { name: 'Hang Seng', kind: 'foreign', words: ['hang seng', 'hngsng'] },
  { name: 'Equal weight', kind: 'strategy', words: ['equal', '100ew', 'eqlwt', 'top10add'] },
  { name: 'Low volatility', kind: 'strategy', words: ['low vol', 'alpl30'] },
  { name: 'Momentum', kind: 'strategy', words: ['moment', 'mom30', 'mom50', 'mommidcap', 'mommidtm', 'mommtm', 'midmtm', 'smidmom', 'midmom'] },
  { name: 'Quality', kind: 'strategy', words: ['qual', 'qlity'] },
  { name: 'Alpha', kind: 'strategy', words: ['alpha'] },
  { name: 'Value', kind: 'strategy', words: ['value', 'val30', 'valetf', 'nv20'] },
  { name: 'Dividend', kind: 'strategy', words: ['dividend', 'divopp'] },
  { name: 'Growth sectors', kind: 'strategy', words: ['hdfcgrowth'] },
  { name: 'Shariah', kind: 'strategy', words: ['shariah'] },
  { name: 'PSU Bank', kind: 'sector', words: ['psu bank', 'psubnk', 'psubk', 'bank psu'] },
  { name: 'Private Bank', kind: 'sector', words: ['private bank', 'pvt bank', 'pvtban', 'pvtbnk', 'pvtbk'] },
  { name: 'Bank', kind: 'sector', words: ['bank', 'bnketf', 'nifban', 'banetf'] },
  { name: 'Insurance', kind: 'sector', words: ['insur'] },
  { name: 'Financial Services', kind: 'sector', words: ['financial', 'finietf', 'bfsi'] },
  { name: 'IT', kind: 'sector', words: ['nifty it', 'itbees', 'itetf', 'itietf', 'itadd', 'itaxis', 'itbeta', 'information technology', 'nifit', 'sbiit', 'kotakit', 'birlaslamc - tech'] },
  { name: 'Health and pharma', kind: 'sector', words: ['health', 'pharma', 'hospi'] },
  { name: 'Auto and electric vehicles', kind: 'sector', words: ['auto', 'evietf', 'electric vehicle', 'evindia', 'growwev'] },
  { name: 'Consumption', kind: 'sector', words: ['fmcg', 'consum'] },
  { name: 'Metal', kind: 'sector', words: ['metal', 'nimeg'] },
  { name: 'Infrastructure', kind: 'sector', words: ['infra'] },
  { name: 'Oil, gas and power', kind: 'sector', words: ['oil', 'energy', 'power'] },
  { name: 'Realty', kind: 'sector', words: ['realty', 'rlty'] },
  { name: 'Defence', kind: 'sector', words: ['defence', 'defenc', 'sbidef', 'defnc'] },
  { name: 'Public sector companies', kind: 'sector', words: ['cpse', 'bharat 22', 'abslpse', 'icicib22', 'bharatiwin', 'growwrail'] },
  { name: 'Manufacturing', kind: 'sector', words: ['manufac', 'manufg', 'makeindia', 'mamfg'] },
  { name: 'Commodities', kind: 'sector', words: ['commo'] },
  { name: 'Capital markets', kind: 'sector', words: ['capital market', 'capitalmkt', 'mocapital', 'growwcapm'] },
  { name: 'Chemicals', kind: 'sector', words: ['chemical', 'growwchem'] },
  { name: 'Cement', kind: 'sector', words: ['cement', 'cemnt'] },
  { name: 'Internet and digital', kind: 'sector', words: ['internet', 'digital', 'growwnet', 'tnidetf'] },
  { name: 'Tourism', kind: 'sector', words: ['tourism', 'motour'] },
  { name: 'Multinational companies', kind: 'sector', words: ['kotakmnc'] },
  { name: 'Sensex Next 30', kind: 'index', words: ['snxt30', 'sensex next 30'] },
  { name: 'Next 50', kind: 'index', words: ['next 50', 'junior'] },
  { name: 'Large and midcap', kind: 'index', words: ['largemidcap', 'elm250'] },
  { name: 'Large, mid and small', kind: 'index', words: ['multicap'] },
  { name: 'MSCI India', kind: 'index', words: ['msci india'] },
  { name: 'Smallcap', kind: 'index', words: ['small', 'sml100', 'sml250'] },
  { name: 'Midcap', kind: 'index', words: ['midcap', 'mid150', 'midselect', 'midsel', 'mid100'] },
  { name: 'Nifty 500 and wider', kind: 'index', words: ['nifty 500', 'bse 500', 'nifty500', 'bse500', 'total market', 'aonetotal', 'birlatotal'] },
  { name: 'Nifty 100', kind: 'index', words: ['nifty 100', 'nif100', 'top100'] },
  { name: 'Sensex', kind: 'index', words: ['sensex', 'licnetfsen'] },
  { name: 'Nifty 50', kind: 'index', words: ['nifty 50', 'niftybees', 'niftyetf', 'niftyietf', 'niftycase', 'niftyadd', 'niftybeta', 'niftybetf', 'niftyaxis', 'nifty1', 'bslnifty', 'enifty', 'monifty', 'hdfcnifty', 'ivzinnifty', 'growwnifty', 'aonenifty', 'qnifty', 'licnetfn50', 'idfnifty'] },
]
/** Added on 1 Jan 2027, from NSE's list of ETFs. Saved settings hold a copy of the list without them, and get the new one. */
const FOLLOWS_ADDED = new Set([
  'slvr', 'eqlwt', 'top10add', 'hdfcgrowth', 'shariah', 'nifban', 'banetf', 'nifit', 'sbiit', 'kotakit', 'birlaslamc - tech', 'hospi', 'evindia', 'growwev', 'nimeg', 'rlty', 'defnc',
  'abslpse', 'icicib22', 'bharatiwin', 'growwrail', 'makeindia', 'mamfg', 'capital market', 'capitalmkt', 'mocapital', 'growwcapm', 'chemical', 'growwchem', 'cement', 'cemnt',
  'internet', 'digital', 'growwnet', 'tnidetf', 'tourism', 'motour', 'kotakmnc', 'largemidcap', 'elm250', 'multicap', 'msci india', 'sml250', 'aonetotal', 'birlatotal',
])
const FOLLOWS_BEFORE = JSON.stringify(FOLLOWS.map(f => [f.name, f.words.filter(w => !FOLLOWS_ADDED.has(w))] as const).filter(([, words]) => words.length))

const funds = z.strictObject({
  thinTurnover: fee.default(10_000_000),
  follows: z.array(z.strictObject({ name: z.string().min(1), kind: z.enum(['index', 'sector', 'strategy', 'metal', 'foreign', 'bond', 'cash']), words: z.array(z.string().regex(/[a-z0-9]/i)).min(1) }))
    .transform(f => (JSON.stringify(f.map(x => [x.name, x.words])) === FOLLOWS_BEFORE ? FOLLOWS : f)).default(FOLLOWS),
})
export type FundsConfig = z.infer<typeof funds>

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

const archive = z.strictObject({
  fromYear: z.number().int().min(1995).max(2100).default(2005),
  shards: z.number().int().min(1).max(256).default(64),
  atOnce: z.number().int().min(1).max(5).default(3),
  matchDays: z.number().int().min(30).max(3650).default(400),
  // The app holds about 380 days itself, so the archive must be renewed before that.
  renewDays: z.number().int().min(7).max(350).default(300),
})
export type ArchiveConfig = z.infer<typeof archive>

const jobs = z.strictObject({
  nightly: z.array(z.string()).refine(ids => new Set(ids).size === ids.length, 'a job is listed twice').default(['ingest', 'calendar']),
})

export const configSchema = z.strictObject({ sizing: sizing.prefault({}), jobs: jobs.prefault({}), market: market.prefault({}), archive: archive.prefault({}), scanners: scanners.prefault({}), live: live.prefault({}), tax: tax.prefault({}), charges: charges.prefault({}), regime: regime.prefault({}), limits: limits.prefault({}), bets: bets.prefault({}), portfolio: portfolio.prefault({}), demergers: demergers.prefault({}), metals: metals.prefault({}), funds: funds.prefault({}), backtest: backtest.prefault({}) })
export type Config = z.infer<typeof configSchema>

export const DEFAULT_CONFIG: Config = configSchema.parse({})
