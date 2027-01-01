import type { Candle, CandleSet, Series, Timeframe } from './types.js'

/** Only fields with the same unit can be compared in a rule. */
export type Unit = 'price' | 'volume' | 'percent' | 'oscillator' | 'ratio' | 'money' | 'macd'

/** A whole number, unless `step` says otherwise. */
export interface ParamDef { name: string; label: string; default: number; min: number; max: number; step?: number }
export const period = (def: number, min = 2, max = 400): ParamDef => ({ name: 'period', label: 'Period', default: def, min, max })

/** How the scanner builder groups fields, in this order. */
export const FIELD_GROUPS = ['Price & volume', 'Trend', 'Momentum', 'Volatility', 'Lookback', 'Relative'] as const

export interface EvalContext {
  candles: Candle[]
  closes: number[]
  /** Already aligned to this stock's own candles by date (see makeContext). */
  benchmarkCloses: number[] | null
  timeframe: Timeframe
  cache: Map<string, Series>
}

/** One series a scanner rule can use and a chart can draw. Saved scanners refer to it by id, so never rename one. */
export interface FieldDef {
  id: string
  label: string
  group: (typeof FIELD_GROUPS)[number]
  unit: Unit
  params: ParamDef[]
  /** Only valid on intraday timeframes. */
  intradayOnly?: boolean
  compute: (ctx: EvalContext, p: Record<string, number>) => Series
}

/** Named rather than hex, so the look stays the chart's business. */
export const PLOT_COLORS = ['amber', 'sky', 'violet', 'orange', 'pink'] as const
export type PlotColor = (typeof PLOT_COLORS)[number]

/** One series drawn by a study. Its field gets the study's parameters by name; `params` sets any that differ. */
export type Plot = { field: string; params?: Record<string, number> } & (
  | { type: 'line'; /** Left out: the colour the user's own copy of the study was given, so two averages can be told apart. */ color?: PlotColor; /** Green while the close is above the line, red while below. */ colorBy?: 'close'; width?: 1 | 2; /** Show the latest value on the price axis. */ valueLabel?: boolean }
  | { type: 'histogram'; /** Green or red by the value's own sign, or by whether the candle rose. */ colorBy: 'sign' | 'candle' }
)

/**
 * Something the chart can draw. The add menu and the form for its parameters are built from this. Which ones are on is saved by
 * id and parameter name, so never rename either.
 */
export interface Study {
  id: string
  label: string
  /** What it shows, in one plain sentence. */
  about: string
  params?: ParamDef[]
  /** What is wrong with parameters that are each within their limits. */
  check?: (p: Record<string, number>) => string | null
  /** How many bars pass before every plot has a value. */
  warmup: (p: Record<string, number>) => number
  /** Why it cannot be drawn on these candles, or null. */
  unavailable?: (set: CandleSet) => string | null
  /** The copies shown until the user chooses otherwise. */
  on?: { params?: Record<string, number>; color?: PlotColor }[]
  /** Over the candles, in the volume strip below them (hidden for indices, which have no volume), or in a pane of its own. */
  pane: 'price' | 'volume' | 'own'
  /** Dotted guide lines, e.g. RSI 30 and 70. */
  levels?: number[]
  plots: Plot[]
}

/** One indicator: what it adds to scanners and to the chart. Each file in `indicators/` default-exports one. */
export interface Indicator {
  id: string
  order?: number
  fields: FieldDef[]
  studies?: Study[]
}
