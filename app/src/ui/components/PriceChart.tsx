import { useEffect, useMemo, useRef } from 'react'
import {
  CandlestickSeries, ColorType, CrosshairMode, HistogramSeries, LineSeries, LineStyle, TrackingModeExitMode, createChart, createSeriesMarkers,
  type IChartApi, type IPriceLine, type ISeriesApi, type LogicalRange, type Time, type UTCTimestamp,
} from 'lightweight-charts'
import type { CandleSet, Series } from '../../domain/types'
import { eventMarks } from '../../domain/events'
import { istDate } from '../../domain/time'
import { IST_SHIFT_S, isIntraday } from '../../domain/timeframes'
import { useTheme } from '../../stores/theme'
import { itemLabel, plotSeries, studyOf, type ChartItem } from '../../domain/chartItems'
import type { Plot } from '../../domain/indicator'
import { makeContext } from '../../domain/scanner'
import { PLOT_COLOR } from './plotColors'
import type { TradePlan } from '../../domain/trade'

/** The page's own colours. The chart draws on a canvas, which cannot read them from CSS, so they are looked up when it is built. */
function palette() {
  const probe = document.body.appendChild(document.createElement('i'))
  const read = (name: string) => { probe.style.color = `var(--color-${name})`; return getComputedStyle(probe).color }
  const dark = getComputedStyle(probe).colorScheme === 'dark' || (getComputedStyle(probe).colorScheme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches)
  const c = { up: read('ahead'), down: read('behind'), upFill: read('ahead-fill'), downFill: read('behind-fill'), ink: read('ink'), text: read('quiet'), line: read('line'), yard: read('yard') }
  probe.remove()
  return { ...c, plot: PLOT_COLOR[dark ? 'dark' : 'light'] }
}
type Palette = ReturnType<typeof palette>

interface Drawn { api: ISeriesApi<'Line'> | ISeriesApi<'Histogram'>; plot: Plot; item: ChartItem }
interface Built {
  chart: IChartApi
  id: string
  count: number
  /** The oldest bar. */
  first: string
  candles: ISeriesApi<'Candlestick'>
  plots: Drawn[]
  colors: Palette
}

/** Daily and longer bars are placed by date. Intraday bars need real timestamps, shifted so the axis reads in Indian time. */
const time = (set: CandleSet, i: number): Time =>
  isIntraday(set.timeframe) ? ((Math.floor(set.candles[i].t / 1000) + IST_SHIFT_S) as UTCTimestamp) : (istDate(set.candles[i].t) as Time)
/** Identifies what the chart is drawing; a change means a rebuild rather than a live update. */
const keyOf = (set: CandleSet) => `${set.instrument.id}|${set.timeframe}`
/** It changes when the older bars do: after a split they all get new prices, and with a new day the oldest can drop off. */
const firstOf = ({ candles: [c] }: CandleSet) => `${c?.t}|${c?.c}`
const candle = (set: CandleSet, i: number) => { const c = set.candles[i]; return { time: time(set, i), open: c.o, high: c.h, low: c.l, close: c.c } }
/** One plotted value, or null where the indicator has none yet (warm-up). */
function point(set: CandleSet, plot: Plot, values: Series, i: number, C: Palette) {
  const value = values[i]
  if (value === null || value === undefined) return null
  const c = set.candles[i]
  if (plot.type === 'line') return { time: time(set, i), value, ...(plot.colorBy ? { color: c.c >= value ? C.up : C.down } : {}) }
  const color = (plot.colorBy === 'candle' ? c.c >= c.o : value >= 0) ? C.upFill : C.downFill
  return { time: time(set, i), value, color }
}
function fill(b: Built, set: CandleSet) {
  const ctx = makeContext(set, null)
  b.candles.setData(set.candles.map((_, i) => candle(set, i)))
  for (const { api, plot, item } of b.plots) {
    const values = plotSeries(ctx, item, plot)
    api.setData(set.candles.flatMap((_, i) => point(set, plot, values, i, b.colors) ?? []))
  }
}

/** Bars left before the first one when `onStart` is called, so more can come before it is reached. */
const NEAR_START = 20
/** Bars in view when a chart opens. */
const USUAL = 130
const usual = (n: number) => ({ from: Math.max(0, n - USUAL), to: n + 6 })
/**
 * What to show once there are `n` bars where there were `count`. With older bars in front, what was in view stays there, but a
 * chart that had only a few and showed them all shows as many as any other. Null when nothing was in view yet.
 */
function viewAfter(view: { from: number; to: number } | null, count: number, n: number) {
  if (!view || (n > count + 1 && count < USUAL && view.from <= 0 && view.to >= count - 1)) return usual(n)
  const added = n > count + 1 ? n - count : 0
  return { from: view.from + added, to: view.to + added }
}

/** Chart is built once per stock/option change. Live prices then touch only the latest bar, so it never flickers or loses zoom. */
export default function PriceChart({ set, items, plan, cost, height, show, onPoint, onStart }: { set: CandleSet; /** Only those that can be drawn on these candles. */ items: ChartItem[]; plan: TradePlan | null; /** A line at what your shares cost. */ cost?: number | null; height: number; /** Move to the bars from this one on. A new object moves again. */ show?: { from: number } | null; /** The bar being pointed at, by position. */ onPoint?: (at: number | null) => void; /** The oldest bars have come into view. */ onStart?: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const built = useRef<Built | null>(null)
  /** What was in view when the chart was last taken down, so a new indicator does not undo the zoom. */
  const seen = useRef<{ id: string; count: number; range: LogicalRange } | null>(null)
  const latest = useRef(set)
  latest.current = set
  const pointed = useRef(onPoint)
  pointed.current = onPoint
  const reached = useRef(onStart)
  reached.current = onStart
  const dark = useTheme(s => s.dark)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const data = latest.current
    const C = palette()
    const chart = createChart(el, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: 'transparent' }, textColor: C.text, fontFamily: "'Anek Latin', system-ui, sans-serif", fontSize: 15, panes: { separatorColor: C.line } },
      grid: { vertLines: { visible: false }, horzLines: { visible: false } },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderVisible: false },
      timeScale: { borderVisible: false, timeVisible: isIntraday(data.timeframe), secondsVisible: false, rightOffset: 6, minBarSpacing: 0.05 },
      // Up and down moves the page; sideways and pinching move the chart. Press and hold points at a bar until let go.
      handleScroll: { vertTouchDrag: false },
      trackingMode: { exitMode: TrackingModeExitMode.OnTouchEnd },
      localization: { locale: 'en-IN' },
    })
    // Hollow rose, filled fell: it reads without colour.
    const candles = chart.addSeries(CandlestickSeries, { upColor: 'transparent', downColor: C.down, borderUpColor: C.up, borderDownColor: C.down, wickUpColor: C.up, wickDownColor: C.down, priceLineColor: C.ink })
    const b: Built = { chart, id: keyOf(data), count: data.candles.length, first: firstOf(data), candles, plots: [], colors: C }

    let panes = 0
    for (const item of items) {
      const study = studyOf(item)
      const own = study.pane === 'own'
      const pane = own ? ++panes : 0
      const apis = study.plots.map(plot => {
        const api = plot.type === 'line'
          ? chart.addSeries(LineSeries, { color: C.plot[plot.color ?? item.color], lineWidth: plot.width ?? 2, priceLineVisible: false, lastValueVisible: !!plot.valueLabel, crosshairMarkerVisible: own, title: plot.valueLabel ? itemLabel(item) : '' }, pane)
          : chart.addSeries(HistogramSeries, { priceLineVisible: false, lastValueVisible: false, ...(study.pane === 'volume' ? { priceFormat: { type: 'volume' as const }, priceScaleId: 'vol' } : {}) }, pane)
        b.plots.push({ api, plot, item })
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
    chart.timeScale().setVisibleLogicalRange(seen.current?.id === b.id ? viewAfter(seen.current.range, seen.current.count, n) : usual(n))
    chart.subscribeCrosshairMove(e => pointed.current?.(e.time !== undefined && e.logical !== undefined && e.logical < latest.current.candles.length ? e.logical : null))
    chart.timeScale().subscribeVisibleLogicalRangeChange(r => { if (r && r.from < NEAR_START) reached.current?.() })
    built.current = b
    return () => { const range = chart.timeScale().getVisibleLogicalRange(); seen.current = range && { id: b.id, count: b.count, range }; built.current = null; chart.remove(); pointed.current?.(null) }
  }, [set.instrument.id, set.timeframe, items, dark])

  // Live data: update only the latest bar (and a new bar when the day rolls over).
  useEffect(() => {
    const b = built.current
    if (!b || b.id !== keyOf(set)) return
    const n = set.candles.length
    if (n < b.count || n > b.count + 1 || firstOf(set) !== b.first) {
      // History was replaced (a refresh after a gap), not just extended by a tick: refill everything once.
      const view = b.chart.timeScale().getVisibleLogicalRange()
      fill(b, set)
      if (n > b.count + 1) b.chart.timeScale().setVisibleLogicalRange(viewAfter(view, b.count, n))
      b.count = n
      b.first = firstOf(set)
      return
    }
    const ctx = makeContext(set, null)
    b.candles.update(candle(set, n - 1))
    for (const { api, plot, item } of b.plots) {
      const p = point(set, plot, plotSeries(ctx, item, plot), n - 1, b.colors)
      if (p) api.update(p)
    }
    b.count = n
  }, [set])

  // After the bars, which may have come together with this.
  useEffect(() => {
    if (!show) return
    const n = latest.current.candles.length
    // A little room on the right, in proportion, so the last bar is not against the prices.
    built.current?.chart.timeScale().setVisibleLogicalRange({ from: show.from - 0.5, to: n + (n - show.from) * 0.04 })
  }, [show])

  // Trade-plan lines. Keyed on the rounded numbers so a tick that does not move the plan does not redraw them.
  const planKey = useMemo(() => (plan ? JSON.stringify([plan.state, plan.entry, plan.stop, plan.targets].flat(2).map(v => (typeof v === 'number' ? Math.round(v * 100) / 100 : v))) : ''), [plan])
  useEffect(() => {
    const b = built.current
    if (!b || !plan || plan.state === 'data_insufficient' || plan.riskPerShare <= 0) return
    const C = b.colors
    const lines: IPriceLine[] = []
    const add = (price: number, color: string, title: string, solid = false) =>
      lines.push(b.candles.createPriceLine({ price, color, lineWidth: 1, lineStyle: solid ? LineStyle.Solid : LineStyle.Dashed, axisLabelVisible: true, title }))
    // Only what you act on. The zone and the level are under "All the numbers"; here their labels would cover the prices.
    // The last price is in large type above the chart, and an open entry usually sits right on it.
    b.candles.applyOptions({ lastValueVisible: false, priceLineVisible: false })
    add(plan.entry, C.ink, 'Entry', true)
    add(plan.stop, C.ink, 'Stop', true)
    plan.targets.forEach(t => add(t.price, C.ink, 'Target'))
    return () => {
      // Effects clean up in order, so a rebuilt or unmounted chart is already gone here. Touching it again makes the library
      // schedule a repaint of a disposed chart, which throws asynchronously.
      if (built.current !== b) return
      b.candles.applyOptions({ lastValueVisible: true, priceLineVisible: true })
      for (const l of lines) { try { b.candles.removePriceLine(l) } catch { /* removed meanwhile */ } }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planKey, set.instrument.id, set.timeframe, items, dark])

  // Splits and bonuses, on their day.
  const eventKey = isIntraday(set.timeframe) ? '' : eventMarks(set).map(m => `${time(set, m.at)}|${m.label}`).join(';')
  useEffect(() => {
    const b = built.current
    if (!b || !eventKey) return
    const marks = createSeriesMarkers(b.candles, eventKey.split(';').map(k => {
      const [day, text] = k.split('|')
      return { time: day as Time, position: 'aboveBar' as const, shape: 'circle' as const, size: 0.5, color: b.colors.text, text }
    }))
    return () => {
      if (built.current !== b) return
      try { marks.detach() } catch { /* removed meanwhile */ }
    }
  }, [eventKey, set.instrument.id, set.timeframe, items, dark])

  // What your shares cost on average.
  useEffect(() => {
    const b = built.current
    if (!b || !cost) return
    const line = b.candles.createPriceLine({ price: cost, color: b.colors.yard, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: 'Your average' })
    return () => {
      if (built.current !== b) return
      try { b.candles.removePriceLine(line) } catch { /* removed meanwhile */ }
    }
  }, [cost, set.instrument.id, set.timeframe, items, dark])

  return <div ref={ref} style={{ height }} className="w-full select-none [-webkit-touch-callout:none]" />
}
