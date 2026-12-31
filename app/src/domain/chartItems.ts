import { STUDIES } from './fields.js'
import { PLOT_COLORS, type EvalContext, type ParamDef, type Plot, type PlotColor, type Study } from './indicator.js'
import { series } from './scanner.js'
import type { CandleSet, Series } from './types.js'

/** One study on the chart, with its own parameters: the same average can be there twice, with two periods. */
export interface ChartItem { study: string; params: Record<string, number>; /** For the lines that have no colour of their own. */ color: PlotColor }

export const studyOf = (item: ChartItem): Study => STUDIES.get(item.study)!
export const itemKey = (item: ChartItem) => `${item.study}|${(studyOf(item).params ?? []).map(p => item.params[p.name]).join(',')}`
/** "SMA 50" */
export const itemLabel = (item: ChartItem) => [studyOf(item).label, (studyOf(item).params ?? []).map(p => item.params[p.name]).join(', ')].filter(Boolean).join(' ')

export const defaultParams = (study: Study) => Object.fromEntries((study.params ?? []).map(p => [p.name, p.default]))

function badParam(p: ParamDef, v: number): string | null {
  if (!Number.isFinite(v) || v < p.min || v > p.max) return `${p.label} must be from ${p.min} to ${p.max}.`
  return p.step || Number.isInteger(v) ? null : `${p.label} must be a whole number.`
}
export function paramProblem(study: Study, params: Record<string, number>): string | null {
  for (const p of study.params ?? []) { const bad = badParam(p, params[p.name]); if (bad) return bad }
  return study.check?.(params) ?? null
}

const ownColor = (plot: Plot) => plot.type === 'line' && !plot.color && !plot.colorBy
export const usesColor = (study: Study) => study.plots.some(ownColor)
/** The first colour no other line has. With more lines than colours they start again. */
export function freeColor(items: ChartItem[]): PlotColor {
  const lines = items.filter(i => usesColor(studyOf(i)))
  return PLOT_COLORS.find(c => !lines.some(i => i.color === c)) ?? PLOT_COLORS[lines.length % PLOT_COLORS.length]
}
export const newItem = (study: Study, params: Record<string, number>, items: ChartItem[]): ChartItem => ({ study: study.id, params, color: usesColor(study) ? freeColor(items) : PLOT_COLORS[0] })

export const defaultItems = (): ChartItem[] =>
  STUDIES.list.flatMap(s => (s.on ?? []).map(o => ({ study: s.id, params: { ...defaultParams(s), ...o.params }, color: o.color ?? PLOT_COLORS[0] })))

/** What was saved on a device, leaving out anything that can no longer be drawn. Null when it is not a list. */
export function readItems(saved: unknown): ChartItem[] | null {
  if (!Array.isArray(saved)) return null
  const out = new Map<string, ChartItem>()
  for (const x of saved as Partial<ChartItem>[]) {
    const study = typeof x?.study === 'string' ? STUDIES.get(x.study) : undefined
    if (!study) continue
    const params = Object.fromEntries((study.params ?? []).map(p => [p.name, x.params?.[p.name] ?? p.default]))
    if (paramProblem(study, params)) continue
    const item: ChartItem = { study: study.id, params, color: PLOT_COLORS.find(c => c === x.color) ?? PLOT_COLORS[0] }
    if (!out.has(itemKey(item))) out.set(itemKey(item), item)
  }
  return [...out.values()]
}

/** Before 29 Dec 2026 each average was a switch of its own, saved as `{sma20: true}`. `on`: it was shown unless switched off. */
const SWITCHES: Record<string, { on?: true; item: ChartItem }> = {
  sma20: { item: { study: 'sma', params: { period: 20 }, color: 'amber' } },
  sma50: { on: true, item: { study: 'sma', params: { period: 50 }, color: 'sky' } },
  sma200: { on: true, item: { study: 'sma', params: { period: 200 }, color: 'violet' } },
  ema20: { item: { study: 'ema', params: { period: 20 }, color: 'orange' } },
  volume: { on: true, item: { study: 'volume', params: {}, color: 'amber' } },
  rsi: { item: { study: 'rsi', params: {}, color: 'amber' } },
  macd: { item: { study: 'macd', params: {}, color: 'amber' } },
}
export function fromSwitches(saved: unknown): ChartItem[] | null {
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return null
  return readItems(Object.entries(SWITCHES).filter(([id, s]) => (saved as Record<string, unknown>)[id] ?? s.on).map(([, s]) => s.item))
}

/** Why an item cannot be drawn on these candles, or null. */
export function whyNot(item: ChartItem, set: CandleSet): string | null {
  const study = studyOf(item)
  const n = set.candles.length
  const needs = study.warmup(item.params) + 1
  return study.unavailable?.(set) ?? (n < needs ? `Needs ${needs} bars, and this chart has ${n}.` : null)
}

export const plotSeries = (ctx: EvalContext, item: ChartItem, plot: Plot): Series => series(ctx, plot.field, { ...item.params, ...plot.params })
