import { useEffect, useMemo, useRef } from 'react'
import {
  CandlestickSeries, ColorType, CrosshairMode, HistogramSeries, LineSeries, LineStyle, createChart,
  type IChartApi, type IPriceLine, type ISeriesApi, type Time, type UTCTimestamp,
} from 'lightweight-charts'
import type { CandleSet, Series } from '../../domain/types'
import { istDate } from '../../domain/time'
import { IST_SHIFT_S, isIntraday } from '../../domain/timeframes'
import { STUDIES } from '../../domain/fields'
import type { Plot, PlotColor } from '../../domain/indicator'
import { makeContext, series } from '../../domain/scanner'
import type { TradePlan } from '../../domain/trade'

/** Which studies are switched on, by study id. */
export type ChartOptions = Record<string, boolean>
/** What the chart will draw for this instrument. An index has no volume, so nothing can go in the volume strip. */
export const studiesFor = (isIndex: boolean) => STUDIES.list.filter(s => !isIndex || s.pane !== 'volume')
export const chartHeight = (options: ChartOptions) => 420 + STUDIES.list.filter(s => s.pane === 'own' && options[s.id]).length * 130

const C = { up: '#2dd48a', down: '#ff5c7a', text: '#8593ae', grid: 'rgba(32,44,68,0.45)', line: '#202c44' }
const PLOT_COLOR: Record<PlotColor, string> = { amber: '#f5b84a', sky: '#4cc2ff', violet: '#b38cff', orange: '#ff9f6b' }

interface Drawn { api: ISeriesApi<'Line'> | ISeriesApi<'Histogram'>; plot: Plot }
interface Built {
  chart: IChartApi
  id: string
  count: number
  candles: ISeriesApi<'Candlestick'>
  plots: Drawn[]
}

/** Daily and longer bars are placed by date. Intraday bars need real timestamps, shifted so the axis reads in Indian time. */
const time = (set: CandleSet, i: number): Time =>
  isIntraday(set.timeframe) ? ((Math.floor(set.candles[i].t / 1000) + IST_SHIFT_S) as UTCTimestamp) : (istDate(set.candles[i].t) as Time)
/** Identifies what the chart is drawing; a change means a rebuild rather than a live update. */
const keyOf = (set: CandleSet) => `${set.instrument.id}|${set.timeframe}`
const candle = (set: CandleSet, i: number) => { const c = set.candles[i]; return { time: time(set, i), open: c.o, high: c.h, low: c.l, close: c.c } }
/** One plotted value, or null where the indicator has none yet (warm-up). */
function point(set: CandleSet, plot: Plot, values: Series, i: number) {
  const value = values[i]
  if (value === null || value === undefined) return null
  if (plot.type === 'line') return { time: time(set, i), value }
  const c = set.candles[i]
  const color = plot.colorBy === 'candle'
    ? (c.c >= c.o ? 'rgba(45,212,138,0.35)' : 'rgba(255,92,122,0.35)')
    : (value >= 0 ? 'rgba(45,212,138,0.7)' : 'rgba(255,92,122,0.7)')
  return { time: time(set, i), value, color }
}
function fill(b: Built, set: CandleSet) {
  const ctx = makeContext(set, null)
  b.candles.setData(set.candles.map((_, i) => candle(set, i)))
  for (const { api, plot } of b.plots) {
    const values = series(ctx, plot.field, plot.params)
    api.setData(set.candles.flatMap((_, i) => point(set, plot, values, i) ?? []))
  }
}

/** Chart is built once per stock/option change. Live prices then touch only the latest bar, so it never flickers or loses zoom. */
export function PriceChart({ set, options, plan, height }: { set: CandleSet; options: ChartOptions; plan: TradePlan | null; height: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const built = useRef<Built | null>(null)
  const latest = useRef(set)
  latest.current = set

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const data = latest.current
    const chart = createChart(el, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: 'transparent' }, textColor: C.text, fontFamily: 'Inter, system-ui, sans-serif', fontSize: 11, panes: { separatorColor: C.line } },
      grid: { vertLines: { color: C.grid }, horzLines: { color: C.grid } },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: C.line },
      timeScale: { borderColor: C.line, timeVisible: isIntraday(data.timeframe), secondsVisible: false, rightOffset: 6 },
      localization: { locale: 'en-IN' },
    })
    const candles = chart.addSeries(CandlestickSeries, { upColor: C.up, downColor: C.down, borderUpColor: C.up, borderDownColor: C.down, wickUpColor: C.up, wickDownColor: C.down })
    const b: Built = { chart, id: keyOf(data), count: data.candles.length, candles, plots: [] }

    let panes = 0
    for (const study of studiesFor(data.instrument.kind === 'index')) {
      if (!options[study.id]) continue
      const own = study.pane === 'own'
      const pane = own ? ++panes : 0
      const apis = study.plots.map(plot => {
        const api = plot.type === 'line'
          ? chart.addSeries(LineSeries, { color: PLOT_COLOR[plot.color], lineWidth: plot.width ?? 2, priceLineVisible: false, lastValueVisible: !!plot.valueLabel, crosshairMarkerVisible: own, title: plot.title ?? '' }, pane)
          : chart.addSeries(HistogramSeries, { priceLineVisible: false, lastValueVisible: false, title: plot.title ?? '', ...(study.pane === 'volume' ? { priceFormat: { type: 'volume' as const }, priceScaleId: 'vol' } : {}) }, pane)
        b.plots.push({ api, plot })
        return api
      })
      if (study.pane === 'volume') apis[0].priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } })
      for (const level of study.levels ?? []) apis[0].createPriceLine({ price: level, color: C.text, lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: '' })
    }
    try {
      const panes = chart.panes()
      panes[0]?.setStretchFactor(3)
      for (let i = 1; i < panes.length; i++) panes[i].setStretchFactor(1)
    } catch { /* pane sizing is cosmetic */ }

    fill(b, data)

    const n = data.candles.length
    chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, n - 130), to: n + 6 })
    built.current = b
    return () => { built.current = null; chart.remove() }
  }, [set.instrument.id, set.timeframe, options])

  // Live data: update only the latest bar (and a new bar when the day rolls over).
  useEffect(() => {
    const b = built.current
    if (!b || b.id !== keyOf(set)) return
    const n = set.candles.length
    if (n < b.count || n > b.count + 1) {
      // History was replaced (a refresh after a gap), not just extended by a tick: refill everything once.
      fill(b, set)
      b.count = n
      return
    }
    const ctx = makeContext(set, null)
    b.candles.update(candle(set, n - 1))
    for (const { api, plot } of b.plots) {
      const p = point(set, plot, series(ctx, plot.field, plot.params), n - 1)
      if (p) api.update(p)
    }
    b.count = n
  }, [set])

  // Trade-plan lines. Keyed on the rounded numbers so a tick that does not move the plan does not redraw them.
  const planKey = useMemo(() => (plan ? JSON.stringify([plan.state, plan.level, plan.entryZone, plan.entry, plan.stop, plan.targets].flat(2).map(v => (typeof v === 'number' ? Math.round(v * 100) / 100 : v))) : ''), [plan])
  useEffect(() => {
    const b = built.current
    if (!b || !plan || plan.state === 'data_insufficient' || plan.riskPerShare <= 0) return
    const active = plan.state === 'entry_eligible' || plan.state === 'setup_forming'
    const style = (solid: boolean) => (active ? (solid ? LineStyle.Solid : LineStyle.Dashed) : LineStyle.Dotted)
    const lines: IPriceLine[] = []
    const add = (price: number, color: string, title: string, solid = false) =>
      lines.push(b.candles.createPriceLine({ price, color, lineWidth: 1, lineStyle: style(solid), axisLabelVisible: true, title }))
    const tag = active ? '' : '? '
    if (plan.level !== null) lines.push(b.candles.createPriceLine({ price: plan.level, color: C.text, lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: true, title: 'Level' }))
    add(plan.entryZone[0], '#4cc2ff', `${tag}Entry zone`)
    add(plan.entryZone[1], '#4cc2ff', '')
    add(plan.entry, '#4cc2ff', `${tag}Entry`, true)
    add(plan.stop, C.down, `${tag}Stop`, true)
    plan.targets.forEach(t => add(t.price, C.up, `${tag}T${t.rr}R`))
    return () => {
      // Effects clean up in order, so a rebuilt or unmounted chart is already gone here. Touching it again makes the library
      // schedule a repaint of a disposed chart, which throws asynchronously.
      if (built.current !== b) return
      for (const l of lines) { try { b.candles.removePriceLine(l) } catch { /* removed meanwhile */ } }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planKey, set.instrument.id, set.timeframe, options])

  return <div ref={ref} style={{ height }} className="w-full" />
}
