import { lazy, useEffect, useMemo, useState } from 'react'
import { itemKey, studyOf, whyNot, type ChartItem } from '../../domain/chartItems'
import { eventMarks, eventWords } from '../../domain/events'
import { averageOf } from '../../domain/holdings'
import { resultOf } from '../../domain/journal'
import { nextTarget } from '../../domain/page'
import { sessionOpen } from '../../domain/time'
import { CHART_TFS, isIntraday, rangesFor } from '../../domain/timeframes'
import type { CandleSet } from '../../domain/types'
import { bestPlan, company } from '../../domain/words'
import { isSynthetic } from '../../providers/registry'
import { useHoldings } from '../../stores/holdings'
import { useJournal } from '../../stores/journal'
import { layoutsFor, sameSetup, useLayouts } from '../../stores/layouts'
import { isFundAt } from '../../stores/market'
import { back } from '../../stores/nav'
import { BarLegend } from '../components/BarLegend'
import { useChartSetup } from '../components/chartSetup'
import { Icon } from '../components/icon'
import { IndicatorChips, IndicatorSheet } from '../components/Indicators'
import { LayoutSheet } from '../components/LayoutSheet'
import { LazyPanel } from '../components/LazyPanel'
import { loadChart } from '../components/loadChart'
import { useOlderChart } from '../components/olderChart'
import { TOP } from '../components/page'
import { Pass, Skeleton } from '../components/parts'
import type { Line } from '../components/PriceChart'
import { wordsOf } from '../components/Setup'
import { Sheet } from '../components/Sheet'
import { TF_NAME, useTimeframeData } from '../components/timeframe'
import { dateOnly, dateTime, dayLong, price } from '../format'
import { judge, tradeSplitOf, useHeight, useOwnName, useRules } from '../hooks'

const PriceChart = lazy(loadChart)

const PANE_HEIGHT = 130
/** Splits and the like told in words under the chart, the latest ones. */
const MOST_EVENTS = 3
/** What the screen needs besides the chart, upright and lying on its side, and the least and most height the chart gets. */
const AROUND = 400, LYING = 130, LEAST = 240, MOST = 620

type Lines = { key: 'stop' | 'plan' | 'cost'; label: string; lines: Line[] }
/** The prices that mean something to you here: of your trade, else of a plan you could take, and what you paid. */
function useLines(set: CandleSet): Lines[] {
  const { id, kind, name } = set.instrument
  const demo = isSynthetic(set.source)
  const rules = useRules(demo)
  const trades = useJournal(s => s.trades)
  const positions = useHoldings(s => s.positions)
  return useMemo(() => {
    const out: Lines[] = []
    const open = demo ? [] : trades.filter(t => t.instrumentId === id && resultOf(t).left > 0 && !tradeSplitOf(t)).sort((a, b) => Number(a.account === 'paper') - Number(b.account === 'paper'))
    if (open[0]) {
      const stop = open[0].stopPaise / 100, next = nextTarget(open[0])
      out.push({ key: 'stop', label: `Your stop ${price(stop)}`, lines: [{ price: stop, title: 'Stop', solid: true }, ...(next ? [{ price: next.price, title: 'Target' }] : [])] })
    } else if (kind !== 'index' && (demo || !isFundAt(id, name))) {
      // Only when there is something to act on: drawn for a stock with no setup, they would read as a suggestion.
      const plan = bestPlan(judge(set, rules)), last = set.candles[set.candles.length - 1]
      if (plan && !plan.refusal && wordsOf(plan, last.c, Date.now())) out.push({ key: 'plan', label: `${plan.kind} plan`, lines: [{ price: plan.entry, title: 'Entry', solid: true }, { price: plan.stop, title: 'Stop', solid: true }, ...plan.targets.map(t => ({ price: t.price, title: 'Target' }))] })
    }
    const cost = demo ? null : averageOf(positions, id)
    if (cost !== null) out.push({ key: 'cost', label: `Your average ${price(cost)}`, lines: [{ price: cost, title: 'Your average', quiet: true }] })
    return out
  }, [set, id, kind, name, demo, rules, trades, positions])
}

/** Every bar, range and indicator of one stock, fund or index, for the minutes you really want them. */
export function FullChart({ set }: { set: CandleSet }) {
  const { id, symbol } = set.instrument
  const name = useOwnName(id, set.instrument.name)
  const { setup, change, keepToItself } = useChartSetup(id)
  const { items, tf } = setup
  const layout = useLayouts(s => layoutsFor(s.layouts, id).find(l => sameSetup(l, setup)))
  const [open, setOpen] = useState<ChartItem | 'add' | 'layouts' | 'size' | null>(null)
  const [at, setAt] = useState<number | null>(null)
  const [show, setShow] = useState<{ tf: string; from: number; label: string } | null>(null)
  const own = useLines(set)
  const [hidden, setHidden] = useState<Lines['key'][]>([])
  const [traded, setTraded] = useState(false)
  const older = useOlderChart(set, traded)
  // The shorter candles come from Upstox, not from our own prices and factors.
  const events = isIntraday(tf) ? [] : eventMarks(older.set).map(m => m.event)
  const raw = traded && events.length > 0
  const { view, error } = useTimeframeData(older.set, tf)
  // A longer stretch than is loaded: get it, then show it.
  const [wanted, setWanted] = useState<string | null>(null)
  const oldest = isIntraday(tf) ? null : older.oldest
  const ranges = view ? rangesFor(view.candles, oldest) : []
  const reach = (label: string) => {
    const r = ranges.find(x => x.label === label) ?? ranges.at(-1)
    if (!r) return
    if (r.from !== null) return setShow({ tf, from: r.from, label: r.label })
    setWanted(label)
    older.load()
  }
  useEffect(() => {
    if (!wanted || older.loading) return
    // Without them, there is nothing further back than what was in view.
    if (oldest === null) reach(wanted)
    setWanted(null)
  }, [older.loading, oldest]) // eslint-disable-line react-hooks/exhaustive-deps
  // The chart is built again when this list changes, so it must stay the same one while prices tick.
  const fits = view ? items.filter(i => !whyNot(i, view)) : items
  const key = fits.map(i => `${itemKey(i)}|${i.color}`).join(';')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const drawn = useMemo(() => fits, [key])
  // The plan and the stop come from daily candles, and are for today's shares.
  const lines = useMemo(() => own.filter(l => !hidden.includes(l.key) && (l.key === 'cost' || tf === '1D') && !raw).flatMap(l => l.lines), [own, hidden, tf, raw])
  const room = useHeight()
  const height = Math.round(Math.min(MOST, Math.max(LEAST, room - (room < 500 ? LYING : AROUND)))) + PANE_HEIGHT * drawn.filter(i => studyOf(i).pane === 'own').length
  const bar = view?.candles[at ?? view.candles.length - 1]
  return (
    <>
      <section aria-label="Chart" className={TOP}>
        <div className="flex min-h-12 items-center gap-1 pr-3 pl-2">
          <button className="icon-btn" aria-label={`Back to ${company(name)}`} onClick={() => back('stock', id)}><Icon name="back" /></button>
          <h1 className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 font-semibold"><span className="max-w-full truncate">{set.instrument.kind === 'index' ? symbol : company(name)}</span>{bar && <span className="text-small whitespace-nowrap font-normal text-quiet">{isIntraday(tf) ? dateTime(bar.t) : tf === '1D' ? dayLong(bar.t) : `From ${dateOnly(bar.t)}`}</span>}</h1>
          <button className="min-h-11 rounded-xl bg-page px-3 text-small font-semibold" aria-haspopup="dialog" aria-label={`Candles: ${TF_NAME[tf]}`} onClick={() => setOpen('size')}>{TF_NAME[tf]}</button>
        </div>
        <BarLegend set={view} at={at} />
        {error ? (
          <div className="grid place-items-center px-8 text-center" style={{ height }}>
            <div className="max-w-sm"><p className="font-semibold">{TF_NAME[tf]} candles are not available</p><p className="note mt-1">{error}</p></div>
          </div>
        ) : !view ? (
          <div className="px-5" style={{ height }}><Skeleton className="h-full" /></div>
        ) : (
          <LazyPanel loading={<div style={{ height }} />}><PriceChart set={view} items={drawn} lines={lines} height={height} show={show?.tf === tf ? show : null} onPoint={setAt} onStart={oldest !== null && !older.problem ? older.load : undefined} /></LazyPanel>
        )}
        <div className="grid min-h-11 grid-cols-[repeat(auto-fit,minmax(2.6rem,1fr))] px-2 pt-1 pb-2" role="group" aria-label="How far back">
          {ranges.map(r => { const on = show?.tf === tf && show.label === r.label; return <button key={r.label} aria-pressed={on} className={`min-h-11 rounded-xl text-small whitespace-nowrap ${on ? 'bg-page font-semibold' : ''}`} aria-busy={wanted === r.label} onClick={() => reach(r.label)}>{r.label}</button> })}
        </div>
      </section>
      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="On the chart">
        <IndicatorChips items={items} set={view} at={at} onOpen={setOpen} />
        {own.map(l => { const on = !hidden.includes(l.key); return <button key={l.key} className="pill" aria-pressed={on} onClick={() => setHidden(on ? [...hidden, l.key] : hidden.filter(k => k !== l.key))}>{l.label}</button> })}
        {events.length > 0 && <button className="pill" aria-pressed={traded} onClick={() => setTraded(!traded)}>Prices as traded</button>}
      </div>
      <div className="mt-4 flex flex-wrap gap-2 [&>*]:flex-1">
        <button className="btn" aria-haspopup="dialog" onClick={() => setOpen('add')}>Add an indicator</button>
        <button className="btn min-w-0" aria-haspopup="dialog" onClick={() => setOpen('layouts')}><span className="truncate">{layout ? `Layout: ${layout.name}` : 'Layouts'}</span></button>
      </div>
      <p className="note mt-3">
        {view ? `${TF_NAME[tf]} candles, ${view.candles.length.toLocaleString('en-IN')} bars` : TF_NAME[tf]}{isIntraday(tf) ? '. Upstox public data, which may be delayed; refreshes every 45 seconds while the market is open' : tf === '1D' ? '' : ', built from daily candles'}.
        {own.some(l => l.key !== 'cost') && tf !== '1D' && ' A stop and its target show on daily candles only.'}
        {raw && own.length > 0 && ' Your own prices are for today\u2019s shares, so they are not drawn here.'}
        <span role="status">{isIntraday(tf) ? '' : older.loading ? ' Loading older prices…' : older.problem ? ` ${older.problem}` : ''}</span>
      </p>
      {events.length > 0 && (
        <p className="note mt-1">
          {events.slice(-MOST_EVENTS).map(e => eventWords(e, dateOnly(sessionOpen(e.date)))).join(' ')}{events.length > MOST_EVENTS ? ` ${events.length - MOST_EVENTS} earlier ones are marked on the chart.` : ''} {raw ? 'Prices are shown as they were traded, so there is a jump, which the indicators take for a real move.' : 'Earlier prices and volumes are shown in today\u2019s shares, so there is no jump.'}
        </p>
      )}
      {open === 'size' ? (
        <Sheet title="What one candle covers" onClose={() => setOpen(null)}>
          <ul className="divide-y divide-line pb-2">{CHART_TFS.map(t => <li key={t.key}><button className="row" aria-pressed={t.key === tf} onClick={() => { change({ tf: t.key }); setOpen(null) }}><span className={`flex-1 ${t.key === tf ? 'font-semibold' : ''}`}>{TF_NAME[t.key]}</span>{t.key === tf && <Pass ok />}</button></li>)}</ul>
        </Sheet>
      ) : open === 'layouts' ? <LayoutSheet id={id} setup={setup} onUse={l => change({ items: l.items, tf: l.tf })} onSavedForOne={keepToItself} onClose={() => setOpen(null)} />
        : open && <IndicatorSheet open={open} items={items} set={view} onChange={next => change({ items: next })} onClose={() => setOpen(null)} />}
    </>
  )
}
