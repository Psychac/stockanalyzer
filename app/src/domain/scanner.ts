import { z } from 'zod'
import { isSme, isT2t } from './board.js'
import { circuitLock, type Lock } from './circuit.js'
import { watchNames } from './surveillance.js'
import { UNCLASSIFIED, type Candle, type CandleSet, type Instrument, type Series, type Timeframe } from './types.js'
import { FIELDS } from './fields.js'
import type { EvalContext } from './indicator.js'
import { istDate } from './time.js'

/* ───────────────────────── Rule model ───────────────────────── */

export const OPERATORS = [
  { key: 'above', label: 'is above' },
  { key: 'atLeast', label: 'is at least' },
  { key: 'below', label: 'is below' },
  { key: 'atMost', label: 'is at most' },
  { key: 'crossesAbove', label: 'crosses above' },
  { key: 'crossesBelow', label: 'crosses below' },
  { key: 'withinPct', label: 'is within % of' },
] as const
export type OperatorKey = (typeof OPERATORS)[number]['key']

const operandSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('field'), field: z.string(), params: z.record(z.string(), z.number()).default({}) }),
  z.object({ kind: z.literal('value'), value: z.number() }),
])
export type Operand = z.infer<typeof operandSchema>

export const ruleSchema = z.object({
  type: z.literal('rule'),
  id: z.string(),
  enabled: z.boolean().default(true),
  left: operandSchema,
  op: z.enum(['above', 'atLeast', 'below', 'atMost', 'crossesAbove', 'crossesBelow', 'withinPct']),
  right: operandSchema,
  /** Tolerance for `withinPct`. */
  pct: z.number().optional(),
})
export type Rule = z.infer<typeof ruleSchema>

export interface Group { type: 'group'; id: string; enabled: boolean; mode: 'ALL' | 'ANY'; children: Node[] }
export type Node = Rule | Group

export const groupSchema: z.ZodType<Group> = z.lazy(() =>
  z.object({
    type: z.literal('group'),
    id: z.string(),
    enabled: z.boolean().default(true),
    mode: z.enum(['ALL', 'ANY']),
    children: z.array(z.union([ruleSchema, groupSchema])),
  }),
) as z.ZodType<Group>

export const scannerSchema = z.object({
  id: z.string(),
  name: z.string().min(1),
  description: z.string().default(''),
  timeframe: z.enum(['1D', '15m']),
  universe: z.object({
    minPrice: z.number().nullable(),
    maxPrice: z.number().nullable(),
    /** Minimum 20-bar average traded value in ₹ crore. */
    minAvgTradedValueCr: z.number().nullable(),
    sectors: z.array(z.string()),
    /** SME stocks are left out unless this is on. */
    includeSme: z.boolean().optional(),
    /** Leave out trade-for-trade stocks. */
    skipT2t: z.boolean().optional(),
    /** Leave out stocks that look to have closed at their price limit. */
    skipLocked: z.boolean().optional(),
    /** Stocks an exchange keeps under surveillance are left out unless this is on. */
    includeWatched: z.boolean().optional(),
    /** So are those whose surveillance status is not known. */
    includeUnchecked: z.boolean().optional(),
  }),
  root: groupSchema,
  ranking: z.object({ trend: z.number(), relStrength: z.number(), volume: z.number(), momentum: z.number() }),
  version: z.number().int().min(1),
  /** Presets that need data the app does not have yet. */
  requires: z.enum(['intraday', 'fundamentals']).nullable().default(null),
})
export type ScannerConfig = z.infer<typeof scannerSchema>

let counter = 0
export const uid = () => `${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`

export const fieldOperand = (field: string, params: Record<string, number> = {}): Operand => ({ kind: 'field', field, params })
export const valueOperand = (value: number): Operand => ({ kind: 'value', value })

export function newRule(partial: Partial<Rule> = {}): Rule {
  return { type: 'rule', id: uid(), enabled: true, left: fieldOperand('close'), op: 'above', right: fieldOperand('sma', { period: 50 }), ...partial }
}
export function newGroup(mode: 'ALL' | 'ANY' = 'ALL', children: Node[] = []): Group {
  return { type: 'group', id: uid(), enabled: true, mode, children }
}

/** Typed validation: operands must be comparable. Returns an error message or null. */
export function validateRule(rule: Rule, tf: Timeframe): string | null {
  for (const side of [rule.left, rule.right]) {
    if (side.kind === 'field') {
      const def = FIELDS.get(side.field)
      if (!def) return `Unknown field "${side.field}"`
      if (def.intradayOnly && tf === '1D') return `${def.label} needs an intraday timeframe`
      for (const p of def.params) {
        const v = side.params[p.name] ?? p.default
        if (!Number.isFinite(v) || v < p.min || v > p.max) return `${def.label}: ${p.label} must be ${p.min}–${p.max}`
      }
    } else if (!Number.isFinite(side.value)) return 'Enter a number'
  }
  if (rule.left.kind === 'value') return 'Left side must be a field'
  if (rule.right.kind === 'field') {
    const l = FIELDS.get(rule.left.field)
    const r = FIELDS.get(rule.right.field)
    if (l && r && l.unit !== r.unit) return `Cannot compare ${l.unit} (${l.label}) with ${r.unit} (${r.label})`
  }
  if (rule.op === 'withinPct' && !(rule.pct !== undefined && rule.pct >= 0)) return 'Set a tolerance %'
  if (rule.op === 'withinPct' && rule.right.kind === 'value') return '"Within %" needs a field on the right'
  return null
}

export function validateTree(node: Node, tf: Timeframe): string | null {
  if (!node.enabled) return null
  if (node.type === 'rule') return validateRule(node, tf)
  for (const c of node.children) { const e = validateTree(c, tf); if (e) return e }
  return null
}

/* ───────────────────────── Evaluation ───────────────────────── */

/** Benchmark closes sampled on each of the stock's own bar dates, carrying the last value over any gap. */
function alignToDates(own: Candle[], bench: Candle[]): number[] {
  const byDate = new Map(bench.map(c => [istDate(c.t), c.c]))
  let prev = bench[0]?.c ?? 0
  return own.map(c => { prev = byDate.get(istDate(c.t)) ?? prev; return prev })
}

export function makeContext(set: CandleSet, benchmark: CandleSet | null): EvalContext {
  return {
    candles: set.candles,
    closes: set.candles.map(c => c.c),
    benchmarkCloses: benchmark ? alignToDates(set.candles, benchmark.candles) : null,
    timeframe: set.timeframe,
    cache: new Map(),
  }
}

export function series(ctx: EvalContext, field: string, params: Record<string, number> = {}): Series {
  const def = FIELDS.get(field)
  if (!def) throw new Error(`Unknown field "${field}"`)
  // A backtest asks for each bar, so finding what is there already must be quick.
  let key = field
  for (const p of def.params) key += `|${params[p.name] ?? p.default}`
  let s = ctx.cache.get(key)
  if (!s) {
    s = def.compute(ctx, Object.fromEntries(def.params.map(p => [p.name, params[p.name] ?? p.default])))
    ctx.cache.set(key, s)
  }
  return s
}

function operandSeries(ctx: EvalContext, o: Operand): { at: (i: number) => number | null } {
  if (o.kind === 'value') return { at: () => o.value }
  const s = series(ctx, o.field, o.params)
  return { at: i => (i >= 0 ? s[i] ?? null : null) }
}

export function operandLabel(o: Operand): string {
  if (o.kind === 'value') return fmtNum(o.value)
  const def = FIELDS.get(o.field)
  if (!def) return o.field
  const ps = def.params.map(p => o.params[p.name] ?? p.default)
  // One number says which average it is. A list of the usual ones, as for MACD, only makes the rule longer.
  const usual = ps.length > 1 && def.params.every((p, i) => ps[i] === p.default)
  return ps.length && !usual ? `${def.label.replace(/ \(.*\)| over N bars/, '')}(${ps.join(',')})` : def.label
}

export function ruleLabel(r: Rule): string {
  const op = OPERATORS.find(o => o.key === r.op)!.label
  const tol = r.op === 'withinPct' ? ` ${r.pct ?? 0}%` : ''
  return `${operandLabel(r.left)} ${op}${tol} ${operandLabel(r.right)}`
}

export const fmtNum = (n: number | null | undefined, digits = 2) =>
  n === null || n === undefined || !Number.isFinite(n)
    ? '—'
    : Math.abs(n) >= 1e7
      ? n.toExponential(2)
      : Number(n.toFixed(digits)).toLocaleString('en-IN', { maximumFractionDigits: digits })

export interface RuleResult {
  type: 'rule'; id: string; label: string; pass: boolean
  /** True when an input was unavailable (insufficient history). Missing never passes. */
  missing: boolean
  left: number | null; right: number | null
}
export interface GroupResult { type: 'group'; id: string; mode: 'ALL' | 'ANY'; pass: boolean; children: NodeResult[] }
export type NodeResult = RuleResult | GroupResult

export function evalRule(ctx: EvalContext, r: Rule): RuleResult {
  const i = ctx.candles.length - 1
  const L = operandSeries(ctx, r.left)
  const R = operandSeries(ctx, r.right)
  const l = L.at(i)
  const rr = R.at(i)
  const base = { type: 'rule' as const, id: r.id, label: ruleLabel(r), left: l, right: rr }
  const needsPrev = r.op === 'crossesAbove' || r.op === 'crossesBelow'
  const lp = needsPrev ? L.at(i - 1) : 0
  const rp = needsPrev ? R.at(i - 1) : 0
  if (l === null || rr === null || lp === null || rp === null) return { ...base, pass: false, missing: true }
  let pass = false
  switch (r.op) {
    case 'above': pass = l > rr; break
    case 'atLeast': pass = l >= rr; break
    case 'below': pass = l < rr; break
    case 'atMost': pass = l <= rr; break
    case 'crossesAbove': pass = lp <= rp && l > rr; break
    case 'crossesBelow': pass = lp >= rp && l < rr; break
    case 'withinPct': pass = rr !== 0 && (Math.abs(l - rr) / Math.abs(rr)) * 100 <= (r.pct ?? 0); break
  }
  return { ...base, pass, missing: false }
}

export function evalNode(ctx: EvalContext, n: Node): NodeResult | null {
  if (!n.enabled) return null
  if (n.type === 'rule') return evalRule(ctx, n)
  const children = n.children.map(c => evalNode(ctx, c)).filter((x): x is NodeResult => x !== null)
  const pass = children.length === 0 ? true : n.mode === 'ALL' ? children.every(c => c.pass) : children.some(c => c.pass)
  return { type: 'group', id: n.id, mode: n.mode, pass, children }
}

export function collectRules(n: NodeResult): RuleResult[] {
  return n.type === 'rule' ? [n] : n.children.flatMap(collectRules)
}

/* ───────────────────────── Ranking ───────────────────────── */

export interface Factor { key: 'trend' | 'relStrength' | 'volume' | 'momentum'; label: string; score: number | null; weight: number; note: string }

const clamp01 = (x: number) => Math.max(0, Math.min(1, x))
const last = (s: Series) => s[s.length - 1] ?? null

/** Each factor is 0–100 and fully explained. This is a setup-quality score, not a probability. */
export function rankFactors(ctx: EvalContext, weights: ScannerConfig['ranking']): Factor[] {
  const i = ctx.closes.length - 1
  const close = ctx.closes[i]
  const s20 = last(series(ctx, 'sma', { period: 20 }))
  const s50s = series(ctx, 'sma', { period: 50 })
  const s50 = last(s50s)
  const s200 = last(series(ctx, 'sma', { period: 200 }))

  let trend: number | null = null
  let trendNote = 'Needs 200 days of history'
  if (s20 !== null && s50 !== null && s200 !== null) {
    const prev50 = s50s[i - 10]
    const pts = [close > s50 ? 25 : 0, s50 > s200 ? 25 : 0, close > s200 ? 15 : 0, s20 > s50 ? 20 : 0, prev50 != null && s50 > prev50 ? 15 : 0]
    trend = pts.reduce((a, b) => a + b, 0)
    trendNote = `${close > s50 ? 'Above' : 'Below'} its 50-day average, which is ${s50 > s200 ? 'above' : 'below'} the 200-day`
  }

  const rs = last(series(ctx, 'relStrength', { period: 63 }))
  const relStrength = rs === null ? null : clamp01((rs + 10) / 40) * 100
  const rsNote = rs === null ? 'Needs 63 days of history and an index to compare with' : `${Math.abs(rs).toFixed(1)} points ${rs >= 0 ? 'ahead of' : 'behind'} the index over 63 days`

  const rv = last(series(ctx, 'relVolume', { period: 20 }))
  const volume = rv === null ? null : clamp01((rv - 0.5) / 2.5) * 100
  const rsi = last(series(ctx, 'rsi', { period: 14 }))
  const hist = last(series(ctx, 'macdHist'))
  const momentum = rsi === null ? null : (clamp01((rsi - 40) / 30) * 0.6 + (hist !== null && hist > 0 ? 0.4 : 0)) * 100

  return [
    { key: 'trend', label: 'Trend alignment', score: trend, weight: weights.trend, note: trendNote },
    { key: 'relStrength', label: 'Relative strength', score: relStrength, weight: weights.relStrength, note: rsNote },
    { key: 'volume', label: 'Volume confirmation', score: volume, weight: weights.volume, note: rv === null ? 'No usual volume to compare with' : `Volume ${rv.toFixed(1)} times its 20-day average` },
    { key: 'momentum', label: 'Momentum', score: momentum, weight: weights.momentum, note: rsi === null ? 'Needs 15 days of history' : `RSI ${rsi.toFixed(0)}, MACD ${hist !== null && hist > 0 ? 'rising' : 'not rising'}` },
  ]
}

export function combineScore(factors: Factor[]): number | null {
  const usable = factors.filter(f => f.score !== null && f.weight > 0)
  const w = usable.reduce((a, f) => a + f.weight, 0)
  if (w === 0) return null
  return usable.reduce((a, f) => a + (f.score as number) * f.weight, 0) / w
}

/* ───────────────────────── Running a scan ───────────────────────── */

/** Left out for what kind of stock it is, or because that is not known: worth a mention, unlike a price outside the range. */
export type LeftOut = 'fund' | 'sector' | 'sme' | 't2t' | 'locked' | 'watched' | 'unchecked'

export interface ScanResult {
  instrumentId: string
  symbol: string
  name: string
  sector: string
  close: number
  changePct: number
  board?: Instrument['board']
  watch?: Instrument['watch']
  /** It looks to have closed at its price limit. */
  lock?: Lock
  matched: boolean
  excludedBy: string | null
  /** Set when the stock fits otherwise, and was left out for one of the reasons a run counts. */
  leftOut?: LeftOut
  score: number | null
  factors: Factor[]
  tree: GroupResult | null
  warnings: string[]
  asOf: number
}

export interface ScanRun {
  scannerId: string
  scannerName: string
  scannerVersion: number
  ranAt: number
  /** How many stocks were looked at. */
  universeSize: number
  source: CandleSet['source']
  /** Which stock universe this ran on, e.g. "My stocks" or "All NSE". */
  universe?: string
  /** Large scans keep only the matches, so the saved run stays small. */
  matchesOnly?: boolean
  leftOut?: Partial<Record<LeftOut, number>>
  /** The day of the surveillance list used, or null when there was none. Left out for demo prices. */
  surveillance?: string | null
  results: ScanResult[]
}

/** Evaluate one stock. Null when it has too little history to look at. */
export function scanStock(config: ScannerConfig, set: CandleSet, benchmark: CandleSet | null): ScanResult | null {
  const inst = set.instrument
  const n = set.candles.length
  if (n < 2) return null
  const ctx = makeContext(set, benchmark)
  const close = ctx.closes[n - 1]
  const lock = set.timeframe === '1D' ? circuitLock(set.candles) ?? undefined : undefined
  const base = {
    lock, instrumentId: inst.id, symbol: inst.symbol, name: inst.name, sector: inst.sector, board: inst.board, watch: inst.watch, close,
    changePct: (close / ctx.closes[n - 2] - 1) * 100, asOf: set.asOf,
  }
  const u = config.universe
  const avgTv = last(series(ctx, 'avgTradedValue', { period: 20 }))
  let excludedBy: string | null = null
  let leftOut: LeftOut | undefined
  if (u.minPrice !== null && close < u.minPrice) excludedBy = `Price below ₹${u.minPrice}`
  else if (u.maxPrice !== null && close > u.maxPrice) excludedBy = `Price above ₹${u.maxPrice}`
  else if (u.minAvgTradedValueCr !== null && (avgTv === null || avgTv / 1e7 < u.minAvgTradedValueCr)) {
    excludedBy = avgTv === null ? 'Liquidity unknown' : `Avg traded value ₹${(avgTv / 1e7).toFixed(1)} Cr below minimum`
  } else if (inst.fund) { excludedBy = 'A fund, not a company'; leftOut = 'fund' }
  else if (u.sectors.length && !u.sectors.includes(inst.sector)) {
    excludedBy = inst.sector === UNCLASSIFIED ? 'Sector not known' : `Sector ${inst.sector} not selected`
    if (inst.sector === UNCLASSIFIED) leftOut = 'sector'
  } else if (isSme(inst.board) && !u.includeSme) { excludedBy = 'SME stock'; leftOut = 'sme' }
  else if (isT2t(inst.board) && u.skipT2t) { excludedBy = 'Trade-for-trade stock'; leftOut = 't2t' }
  else if (lock && u.skipLocked) { excludedBy = 'Closed at its price limit'; leftOut = 'locked' }
  else if (inst.watch && !u.includeWatched) { excludedBy = `Under surveillance (${watchNames(inst.watch)})`; leftOut = 'watched' }
  else if (inst.watch === null && !u.includeUnchecked) { excludedBy = 'Surveillance status not known'; leftOut = 'unchecked' }
  if (excludedBy) return { ...base, matched: false, excludedBy, leftOut, score: null, factors: [], tree: null, warnings: [] }

  const tree = evalNode(ctx, config.root) as GroupResult
  const factors = rankFactors(ctx, config.ranking)
  const warnings: string[] = []
  if (collectRules(tree).some(r => r.missing)) warnings.push('Some conditions lacked enough history and were treated as not met')
  if (!set.candles[n - 1].closed) warnings.push('Latest candle is still forming')
  if (!benchmark) warnings.push('No benchmark data: relative strength unavailable')
  else if (benchmark.candles.length && istDate(benchmark.candles[benchmark.candles.length - 1].t) < istDate(set.candles[n - 1].t)) {
    warnings.push(`Benchmark ends ${istDate(benchmark.candles[benchmark.candles.length - 1].t)}, before this stock: relative strength is approximate`)
  }
  return { ...base, matched: tree.pass, excludedBy: null, score: combineScore(factors), factors, tree, warnings }
}

const byRank = (a: ScanResult, b: ScanResult) => Number(b.matched) - Number(a.matched) || (b.score ?? -1) - (a.score ?? -1)

const count = (n: NonNullable<ScanRun['leftOut']>, r: ScanResult | null) => { if (r?.leftOut) n[r.leftOut] = (n[r.leftOut] ?? 0) + 1 }

/** "Left out: 12 whose sector is not known, 34 SME." Null when there is nothing to say. */
export function leftOutWords(n: ScanRun['leftOut']): string | null {
  const parts = ([['fund', 'that are funds'], ['sector', 'whose sector is not known'], ['sme', 'SME'], ['t2t', 'trade-for-trade'], ['locked', 'at a price limit'], ['watched', 'under surveillance'], ['unchecked', 'whose surveillance status is not known']] as const).flatMap(([k, words]) => (n?.[k] ? [`${n[k].toLocaleString('en-IN')} ${words}`] : []))
  return parts.length ? `Left out: ${parts.join(', ')}.` : null
}

export function runScanner(config: ScannerConfig, universe: CandleSet[], benchmark: CandleSet | null): ScanRun {
  const results: ScanResult[] = []
  const leftOut: ScanRun['leftOut'] = {}
  for (const set of universe) {
    const r = scanStock(config, set, benchmark)
    count(leftOut, r)
    if (r) results.push(r)
  }
  results.sort(byRank)
  return {
    scannerId: config.id, scannerName: config.name, scannerVersion: config.version, ranAt: Date.now(),
    universeSize: universe.length, source: universe[0]?.source ?? 'demo', leftOut, results,
  }
}

export interface LazyScan {
  ids: string[]
  /** Builds one stock's candles on demand, so thousands of stocks never sit in memory as candle objects at once. */
  make: (id: string) => CandleSet | null
  benchmarkFor: (set: CandleSet) => CandleSet | null
  label: string
  source: CandleSet['source']
  onProgress?: (done: number, total: number) => void
  /** Check between chunks; return true to stop early. */
  cancelled?: () => boolean
  /** Keep non-matches too, so "why didn't it match" can be answered. For small universes only. */
  keepAll?: boolean
}

/** Same result as `runScanner`, but yields to the browser between chunks and keeps only matches (a big scan's non-matches are noise). */
export async function runScannerLazy(config: ScannerConfig, o: LazyScan, chunk = 120): Promise<ScanRun | null> {
  const results: ScanResult[] = []
  const leftOut: ScanRun['leftOut'] = {}
  let looked = 0
  for (let i = 0; i < o.ids.length; i += chunk) {
    if (o.cancelled?.()) return null
    for (const id of o.ids.slice(i, i + chunk)) {
      const set = o.make(id)
      if (!set) continue
      const r = scanStock(config, set, o.benchmarkFor(set))
      looked++
      count(leftOut, r)
      if (r && (r.matched || o.keepAll)) results.push(r)
    }
    o.onProgress?.(Math.min(i + chunk, o.ids.length), o.ids.length)
    await new Promise<void>(r => setTimeout(r, 0))
  }
  results.sort(byRank)
  return {
    scannerId: config.id, scannerName: config.name, scannerVersion: config.version, ranAt: Date.now(),
    universeSize: looked, source: o.source, universe: o.label, matchesOnly: !o.keepAll, leftOut, results,
  }
}
