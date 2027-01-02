import { lazy, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { STATUSES, type ShortlistStatus } from '../../db/db'
import { betWords, listed, sameBet, type Bet } from '../../domain/bets'
import { boardWords, isSme } from '../../domain/board'
import { circuitLock, lockWords } from '../../domain/circuit'
import { eventMarks, eventWords } from '../../domain/events'
import { itemKey, studyOf, whyNot, type ChartItem } from '../../domain/chartItems'
import { buyingDay, exact, orderNote, skipWords } from '../../domain/buying'
import { watchWords } from '../../domain/surveillance'
import { sessionOpen } from '../../domain/time'
import { isIntraday, rangesFor } from '../../domain/timeframes'
import type { CandleSet } from '../../domain/types'
import { bestPlan, company, deliveryWords, entryOpen, planHeadline, planWords, testWords } from '../../domain/words'
import { indexStats, isGauge } from '../../indices'
import { averageOf } from '../../domain/holdings'
import { followsOf, tradedADay } from '../../domain/funds'
import { resultOf } from '../../domain/journal'
import { kindOf } from '../../domain/tax'
import { STRATEGIES } from '../../domain/trade'
import { useConfig } from '../../stores/config'
import { useHoldings } from '../../stores/holdings'
import { useJournal } from '../../stores/journal'
import { layoutsFor, sameSetup, useLayouts } from '../../stores/layouts'
import { useLive } from '../../stores/live'
import { isFundAt, isinFor, listingFor, marketSet, useMarket, watchFor } from '../../stores/market'
import { back, go } from '../../stores/nav'
import { errText, reportProblem } from '../../stores/problems'
import { setFor, useStocks } from '../../stores/stocks'
import { updateItem, useWatchlist } from '../../stores/watchlist'
import { isSynthetic } from '../../providers/registry'
import { Disclaimer, Facts, Icon, NoData, Pass, Segmented, Skeleton, StarButton, exchangeOf } from '../components/bits'
import { FUNDS, FundRow } from './Funds'
import { BarLegend } from '../components/BarLegend'
import { HoldingCard } from '../components/HoldingCard'
import { useChartSetup } from '../components/chartSetup'
import { SaveBar } from '../components/form'
import { IndicatorChips, IndicatorSheet } from '../components/Indicators'
import { LayoutSheet } from '../components/LayoutSheet'
import { useOlderChart } from '../components/olderChart'
import { LazyPanel } from '../components/LazyPanel'
import { TradeCard } from '../components/TradeCard'
import { TradeSheet } from '../components/TradeSheet'
import { TF_NAME, TimeframeBar, useTimeframeData } from '../components/timeframe'
import { dateMs, dateOnly, dayLong, pct, perDay, price, rupees, timeOnly, tone } from '../format'
import { judge, sectorOf, useBets, useFunds, useLiveSince, usePrices, useRules, useWide, type Judged } from '../hooks'

const loadChart = () => import('../components/PriceChart')
const PriceChart = lazy(loadChart)
// Opened on a stock: fetch the chart while the prices are being read, not after. If that fails, the panel tries again and says so.
if (location.hash.startsWith('#/stock/')) loadChart().catch(() => undefined)

const USUAL_DAYS = 20
const PANE_HEIGHT = 130
/** Splits and the like told in words under the chart, the latest ones. */
const MOST_EVENTS = 3

/** One page for any stock or index, wherever it was opened from. */
export function StockPage({ id }: { id: string }) {
  const status = useLive(s => s.marketStatus)
  const extraStatus = useStocks(s => s.extraStatus)
  // What setFor reads: live prices, newly opened stocks and freshly loaded market data redraw the page.
  const sets = useLive(s => s.sets)
  const extras = useLive(s => s.extras)
  const counts = useMarket(s => s.market.counts)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const set = useMemo(() => setFor(id), [id, sets, extras, counts])
  const mine = extraStatus?.id === id ? extraStatus : null

  const listed = useMarket(s => s.searchIndex) // what isFundAt reads
  const fund = useMemo(() => !!set && !isSynthetic(set.source) && isFundAt(id, set.instrument.name), [id, set, listed]) // eslint-disable-line react-hooks/exhaustive-deps
  if (set) return set.instrument.kind === 'index' ? <IndexView key={id} set={set} /> : fund ? <FundView key={id} set={set} /> : <StockView key={id} set={set} />
  const loading = status === 'loading' || mine?.state === 'loading'
  return (
    <>
      <Bar id={id} />
      {loading ? (
        <><p className="px-1 text-mute">Loading {id.slice(4)}. The first stock from an exchange downloads its prices once, about 6 MB.</p><Skeleton className="mt-3 h-[420px]" /></>
      ) : <NoData why={mine?.message} />}
    </>
  )
}

function Bar({ id }: { id: string }) {
  const wide = useWide()
  return (
    <div className={`flex items-center ${wide ? 'px-1' : '-mx-2.5'}`}>
      {!wide && <button className="icon-btn" aria-label="Back" onClick={() => back('markets')}><Icon name="back" /></button>}
      <span className="min-w-0 flex-1 truncate text-sm text-mute">{exchangeOf(id)}: {id.slice(4)}</span>
      <StarButton instrumentId={id} source="Stock page" />
    </div>
  )
}

/** Name, price, change, and always the time the price is from. */
function Head({ name, value, change, when, children }: { name: string; value: string; change: number | null; when: ReactNode; children?: ReactNode }) {
  return (
    <div className="px-1">
      <h1 className="text-[19px] font-semibold leading-snug">{name}</h1>
      <div className="flex flex-wrap items-baseline gap-x-2.5">
        <span className="text-[40px] font-semibold leading-tight tracking-[-0.02em]">{value}</span>
        {change !== null && <span className={`font-semibold ${tone(change)}`}>{pct(change)}</span>}
      </div>
      <p className="text-[13px] text-mute">{when}</p>
      {children}
    </div>
  )
}

function Chart({ set, plan, cost }: { set: CandleSet; plan: Judged | null; /** What your shares cost on average, in rupees. */ cost: number | null }) {
  const id = set.instrument.id
  const { setup, change, keepToItself } = useChartSetup(id)
  const { items, tf } = setup
  const layout = useLayouts(s => layoutsFor(s.layouts, id).find(l => sameSetup(l, setup)))
  const [open, setOpen] = useState<ChartItem | 'add' | 'layouts' | null>(null)
  const [at, setAt] = useState<number | null>(null)
  const [show, setShow] = useState<{ tf: string; from: number } | null>(null)
  const [showPlan, setShowPlan] = useState(true)
  const [showCost, setShowCost] = useState(true)
  const [traded, setTraded] = useState(false)
  const older = useOlderChart(set, traded)
  // The shorter candles come from Upstox, not from our own prices and factors.
  const events = isIntraday(tf) ? [] : eventMarks(older.set).map(m => m.event)
  const raw = traded && events.length > 0
  const td = useTimeframeData(older.set, tf)
  const wide = useWide()
  // A longer stretch than is loaded: get it, then show it.
  const [wanted, setWanted] = useState<string | null>(null)
  const oldest = isIntraday(tf) ? null : older.oldest
  const ranges = td.view ? rangesFor(td.view.candles, oldest) : []
  const reach = (label: string) => {
    const r = ranges.find(x => x.label === label) ?? ranges.at(-1)
    if (!r) return
    if (r.from !== null) return setShow({ tf, from: r.from })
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
  const view = td.view
  const fits = view ? items.filter(i => !whyNot(i, view)) : items
  const key = fits.map(i => `${itemKey(i)}|${i.color}`).join(';')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const drawn = useMemo(() => fits, [key])
  const height = (wide ? 420 : 340) + PANE_HEIGHT * drawn.filter(i => studyOf(i).pane === 'own').length
  return (
    <section aria-label="Chart" className="mt-3">
      <div className="-mx-4 wide:mx-0">
        <BarLegend set={view} at={at} />
        {td.error ? (
          <div className="grid place-items-center px-8 text-center" style={{ height }}>
            <div className="max-w-sm"><p className="font-semibold">{TF_NAME[tf]} candles are not available</p><p className="note mt-1">{td.error}</p></div>
          </div>
        ) : !td.view ? (
          <div className="px-4 wide:px-0" style={{ height }}><Skeleton className="h-full" /></div>
        ) : (
          <LazyPanel loading={<div style={{ height }} />}><PriceChart set={td.view} items={drawn} plan={showPlan && tf === '1D' ? plan : null} cost={showCost ? cost : null} height={height} show={show?.tf === tf ? show : null} onPoint={setAt} onStart={oldest !== null && !older.problem ? older.load : undefined} /></LazyPanel>
        )}
      </div>
      <div className="mt-1 flex min-h-11" role="group" aria-label="Show">
        {ranges.map(r => <button key={r.label} className="min-h-11 min-w-0 flex-1 text-[13px] font-semibold whitespace-nowrap text-mute" aria-busy={wanted === r.label} onClick={() => reach(r.label)}>{r.label}</button>)}
      </div>
      <div><TimeframeBar tf={tf} onChange={t => change({ tf: t })} /></div>
      <div className="mt-1">
        <div className="flex flex-wrap gap-x-1.5" role="group" aria-label="On the chart">
          <IndicatorChips items={items} set={view} at={at} onOpen={setOpen} />
          <button className="pill max-w-full" aria-haspopup="dialog" onClick={() => setOpen('layouts')}><span className="truncate">{layout ? `Layout: ${layout.name}` : 'Layouts'}</span></button>
          {plan && <button className="pill" aria-pressed={showPlan} onClick={() => setShowPlan(!showPlan)}><span>Trade plan lines</span></button>}
          {cost !== null && <button className="pill" aria-pressed={showCost} onClick={() => setShowCost(!showCost)}><span>Your average {price(cost)}</span></button>}
          {events.length > 0 && <button className="pill" aria-pressed={traded} onClick={() => setTraded(!traded)}><span>Prices as traded</span></button>}
        </div>
        <p className="note px-1">
          {td.view ? `${TF_NAME[tf]} candles, ${td.view.candles.length} bars` : TF_NAME[tf]}{isIntraday(tf) ? '. Upstox public data, which may be delayed; refreshes every 45 seconds while the market is open' : tf === '1D' ? '' : ', built from daily candles'}.
          {plan && tf !== '1D' && ' The plan comes from daily candles, so its lines show on 1D only.'}
          <span role="status">{isIntraday(tf) ? '' : older.loading ? ' Loading older prices…' : older.problem ? ` ${older.problem}` : ''}</span>
        </p>
        {events.length > 0 && (
          <p className="note px-1">
            {events.slice(-MOST_EVENTS).map(e => eventWords(e, dateOnly(sessionOpen(e.date)))).join(' ')}{events.length > MOST_EVENTS ? ` ${events.length - MOST_EVENTS} earlier ones are marked on the chart.` : ''} {raw ? 'Prices are shown as they were traded, so there is a jump, which the indicators take for a real move.' : 'Earlier prices and volumes are shown in today\u2019s shares, so there is no jump.'}
          </p>
        )}
      </div>
      {open === 'layouts' ? <LayoutSheet id={id} setup={setup} onUse={l => change({ items: l.items, tf: l.tf })} onSavedForOne={keepToItself} onClose={() => setOpen(null)} />
        : open && <IndicatorSheet open={open} items={items} set={view} onChange={next => change({ items: next })} onClose={() => setOpen(null)} />}
    </section>
  )
}

function StockView({ set }: { set: CandleSet }) {
  const demo = isSynthetic(set.source)
  const rules = useRules(demo)
  const { charges, regime } = rules
  const feed = useLive(s => s.feed)
  const since = useLiveSince()
  const id = set.instrument.id
  const positions = useHoldings(s => s.positions)
  const watched = useWatchlist(s => s.shortlist.some(x => x.instrumentId === id))
  const plans = useMemo(() => judge(set, rules), [set, rules])
  const mayKeep = useHoldings(s => s.open)
  const trades = useJournal(s => s.trades)
  const openTrades = trades.filter(t => t.instrumentId === id && resultOf(t).left > 0)
  const [taking, setTaking] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)
  const plan = plans.find(p => p.strategyId === picked) ?? bestPlan(plans)!
  const lock = circuitLock(set.candles)
  const { board, lot } = demo ? {} : listingFor(id)
  const list = useMarket(s => s.surveillance)
  const watch = demo ? undefined : watchFor(id)
  const watchNote = list === null && !demo ? 'The surveillance list could not be read, so it is not known whether an exchange is watching this stock.' : list && watch !== undefined ? watchWords(watch, dayLong(sessionOpen(list.date))) : null

  const now = Date.now()
  const c = set.candles
  const last = c[c.length - 1]
  const cost = demo ? null : averageOf(positions, id)
  const today = !last.closed
  const when = today && since ? <><span className="mr-1.5 inline-block size-2 animate-pulse rounded-full bg-up" />Live, {timeOnly(since)}</> : today && feed.mode === 'stale' && feed.updatedAt ? <span className="text-warn">Stale, last price at {timeOnly(feed.updatedAt)}</span> : `${last.closed ? 'Close' : 'Last price'} of ${dayLong(last.t)}${demo ? ', demo price' : ''}`
  const { shares: sizing, costs, riskPct, high, gap } = plan
  const planned = planWords(plan, sizing, riskPct, last.c, now, costs, high)
  const refusal = planned && plan.refusal
  const words = refusal ? null : planned
  const brokerName = charges.brokers.find(b => b.id === charges.broker)?.name
  const hasLevels = plan.state !== 'data_insufficient' && plan.riskPerShare > 0

  return (
    <>
      <Bar id={id} />
      <Head name={company(set.instrument.name)} value={`₹${price(last.c)}`} change={(last.c / c[c.length - 2].c - 1) * 100} when={when}>
        <p className="mt-3 text-[19px] font-semibold leading-snug text-balance">{planHeadline(plan, plan.kind, c, now)}</p>
        {[...(lock ? [lockWords(lock)] : []), ...(watchNote ? [watchNote] : []), ...boardWords(board, lot)].map(w => <p key={w} className="mt-2 rounded-xl bg-hint p-3 text-sm">{w}</p>)}
        {plan.provisional && plan.state !== 'watching' && <p className="mt-1 text-sm text-warn">Not final until today&rsquo;s close.</p>}
      </Head>
      {/* Lines only when there is something to act on: drawn for a stock with no setup, they would read as a suggestion. */}
      <Chart set={set} plan={words ? plan : null} cost={cost} />
      {!demo && openTrades.map(t => <TradeCard key={t.id} t={t} here />)}
      {!demo && <HoldingCard id={id} name={set.instrument.name} last={last.c} />}

      <div className="mt-3"><Segmented label="Strategy" value={plan.strategyId} onPick={setPicked} options={plans.map(p => ({ key: p.strategyId, label: p.kind, hint: p.refusal && (entryOpen(p, now) || p.state === 'setup_forming') ? 'refused' : entryOpen(p, now) ? 'open' : p.state === 'setup_forming' ? 'forming' : p.state === 'missed_entry' ? 'missed' : 'no setup' }))} /></div>

      <div className="wide:grid wide:grid-cols-2 wide:items-start wide:gap-x-3">
        <div>
          <section className="card mt-3" aria-label="Plan">
            {words ? (
              <>
                <h2 className="text-sm font-semibold text-mute">{words.title}</h2>
                <p className="mt-2 text-[22px] font-semibold leading-[1.3] tracking-[-0.01em]">
                  {words.first && `${words.first} `}{words.buy} Get out below <span className="text-down">{words.stop}</span>. Aim for <span className="text-up">{words.targets[0]}</span>{words.targets[1] ? `, then ${words.targets[1]}` : ''}.
                </p>
                <p className="mt-2.5 text-mute">{words.cost ?? `Your risk and position limits are too small for one ${lot ? `lot of ${lot.toLocaleString('en-IN')} shares` : 'share'} with this stop.`}{isSme(board) && !lot && ' Change the number of shares to whole lots before you order.'}</p>
                <p className="mt-2 rounded-xl bg-hint p-3 text-sm">{testWords(STRATEGIES.find(s => s.id === plan.strategyId)!)}</p>
                {gap && <p className="mt-2 text-mute">A price can jump past the stop. Its worst opening in the last {rules.sizing.gapDays} sessions was {Math.abs(gap.pct).toFixed(1)}% down; that far below your stop, you would lose about {rupees(gap.lossPaise / 100)} with charges.</p>}
                {high !== null && sizing!.shares > 0 && <Order plan={plan} id={id} high={high} shares={sizing!.shares} now={now} />}
                {regime?.mood === 'caution' && <p className="mt-2 rounded-xl bg-hint p-3 text-sm">The market is in Caution, so this plan risks {riskPct}% of your capital instead of {rules.sizing.riskPct}%.</p>}
                {!regime && <p className="mt-2 rounded-xl bg-hint p-3 text-sm">The market mood is not known, so this plan does not take it into account.</p>}
                {!demo && !rules.book && <p className="note mt-2">Your limits on open trades and losses are not checked, as your trades are not known here.</p>}
                {!demo && rules.book && !rules.swing && <p className="note mt-2">Your limit on money in swing trades is not checked until your long-term holdings are in Portfolio.</p>}
                {!demo && <SameBet set={set} adds={sizing?.capitalNeeded ?? 0} />}
                {mayKeep && !demo && entryOpen(plan, now) && <div className="mt-3"><button className="btn" onClick={() => setTaking(true)}>I took this trade</button></div>}
                {taking && <TradeSheet stock={{ id, name: set.instrument.name }} plan={plan} onClose={() => setTaking(false)} />}
              </>
            ) : refusal ? (
              <>
                <h2 className="card-title">Do not take this one</h2>
                <p className="mt-1.5">{refusal.why}</p>
              </>
            ) : (
              <>
                <h2 className="card-title">Nothing to plan right now</h2>
                <p className="mt-1.5 text-mute">{plan.summary}</p>
              </>
            )}
            {hasLevels && (
              <details className="mt-1.5">
                <summary className="btn-text list-none">{planned ? 'All the numbers' : 'Where it would trigger'}</summary>
                {!words && <p className="note">For reference only, not a signal to trade.</p>}
                <Facts items={[
                  [plan.entry > last.c ? 'Trigger' : 'Entry', `₹${price(plan.entry)}`], ['Entry zone', `${price(plan.entryZone[0])} to ${price(plan.entryZone[1])}`],
                  ['Stop', `₹${price(plan.stop)}`, 'text-down'], ['Risk per share', `₹${price(plan.riskPerShare)}`],
                  ...plan.targets.map(t => [`Target, ${t.rr} times the risk`, `₹${price(t.price)}`, 'text-up'] as const),
                  high !== null && ['Most to pay', exact(high)],
                  sizing && ['Shares', sizing.shares.toLocaleString('en-IN')], sizing && ['Cost to buy', rupees(sizing.capitalNeeded)],
                  sizing && ['Loss if stopped', rupees(sizing.plannedRisk), 'text-down'], sizing && ['Your risk limit', `${rupees(sizing.riskBudget)} (${riskPct}%)`],
                  costs && ['Charges if stopped', rupees(costs.stoppedPaise / 100)], costs && ['Loss with charges', rupees(costs.lossPaise / 100), 'text-down'],
                  ...(costs?.targets ?? []).map((t, i) => [`Target ${i + 1}, after charges`, `${rupees(t.gainPaise / 100)}, ${t.rr.toFixed(1)}× the loss`, tone(t.gainPaise)] as const),
                  sizing && ['Shares limited by', sizing.limitedBy === 'capital' ? 'Position size' : 'Risk limit'],
                  ['Usually held', plan.holding], ['Signal from', dateOnly(plan.asOf)], ['Entry valid until about', dateOnly(plan.validUntil)], ['Candles', plan.timeframe === '1D' ? 'Daily' : plan.timeframe],
                ]} />
                <p className="note mt-3">{high !== null && 'Shares, losses and what the targets leave are worked out at the most to pay. '}Charges are {brokerName}&rsquo;s rates for buying and selling once. A price that jumps past the stop costs more. Change your capital and risk under More, Risk and sizing.</p>
              </details>
            )}
          </section>
          {watched && <Notes key={id} id={id} />}
        </div>
        <div><Why plan={plan} /><Delivery set={set} /></div>
      </div>
      <Disclaimer />
    </>
  )
}

/** Only there when this trade would repeat one you are in, or cannot be compared with one. */
function SameBet({ set, adds }: { set: CandleSet; /** Rupees this trade needs. */ adds: number }) {
  usePrices()
  const open = useBets()
  const cfg = useConfig(s => s.values.bets)
  const { id, name } = set.instrument
  const sector = sectorOf(id, set)
  const same = useMemo(() => sameBet({ id, name, sector, candles: set.candles }, open, cfg), [id, name, sector, set.candles, open, cfg])
  const nameOf = (b: Bet) => company(b.name)
  const words = betWords(same, sector, cfg.days, nameOf)
  return (
    <>
      {words && <p className="mt-2 rounded-xl bg-hint p-3 text-sm">{words} With this trade, {rupees(same.paise / 100 + adds)} would be in it.</p>}
      {same.unknown.length > 0 && <p className="note mt-2">Not checked for being the same bet as {listed(same.unknown.map(nameOf))}: the industry is not known and there are too few prices to compare.</p>}
    </>
  )
}

/** The order for the next session, to copy into a broker's app. Nothing is sent anywhere. */
function Order({ plan, id, high, shares, now }: { plan: Judged; id: string; high: number; shares: number; now: number }) {
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null)
  const day = dayLong(dateMs(buyingDay(plan.asOf, now)))
  const text = orderNote(plan, { id, shares, high, day })
  const copy = () => navigator.clipboard.writeText(text).then(() => setCopied('yes'), () => setCopied('no'))
  return (
    <>
      <p className="mt-2 font-semibold">On {day}: {skipWords(plan, high).replace(/^S/, 's')}</p>
      <details>
        <summary className="btn-text list-none">Order note</summary>
        <p className="rounded-xl bg-soft p-3 text-sm whitespace-pre-line select-text">{text}</p>
        <div className="mt-2 flex items-center gap-3"><button className="btn" onClick={() => void copy()}>Copy</button><span role="status" className="text-sm text-mute">{copied === 'yes' ? 'Copied' : copied === 'no' ? 'Not copied. Select the text instead.' : ''}</span></div>
        <p className="note mt-2">Only text for your broker&rsquo;s app. Advofin places no order.</p>
      </details>
    </>
  )
}

/** How much of the day's trading was kept. A live source has no such figure, so then it comes from the end-of-day data, if loaded. */
function Delivery({ set }: { set: CandleSet }) {
  const own = deliveryWords(set.candles, USUAL_DAYS)
  const eod = own || isSynthetic(set.source) ? undefined : marketSet(set.instrument.id)
  const d = own ?? (eod && deliveryWords(eod.candles, USUAL_DAYS))
  if (!d) return null
  return (
    <section className="card mt-3">
      <h2 className="card-title">Delivery</h2>
      <Facts items={[[dayLong(d.t), `${d.pct}%`], [`Average of the ${USUAL_DAYS} days before`, d.usual === null ? 'Not enough history' : `${d.usual}%`]]} />
      <p className="note mt-3">The share of traded shares that buyers kept instead of selling again the same day. A rise in price with more delivery than usual means more of the buying was to hold.</p>
    </section>
  )
}

function Why({ plan }: { plan: Judged }) {
  return (
    <section className="card mt-3">
      <div className="flex items-baseline justify-between gap-3"><h2 className="card-title">Why</h2>{plan.state !== 'data_insufficient' && <span className="text-[13px] text-mute" title="The share of checks that pass, by weight. Not a probability of profit.">Score {Math.round(plan.score)} of 100</span>}</div>
      <ul className="mt-1.5">
        {plan.checks.map(ch => <li key={ch.label} className="flex gap-2.5 py-2"><Pass ok={ch.pass} /><span><span className="block font-medium">{ch.label}</span><span className="note block">{ch.detail}</span></span></li>)}
      </ul>
      <p className="note mt-1.5">{plan.summary}</p>
    </section>
  )
}

/** The group and note you keep on a stock you follow. */
function Notes({ id }: { id: string }) {
  const item = useWatchlist(s => s.shortlist.find(x => x.instrumentId === id))
  const uid = useId()
  /** What is typed and not saved yet. */
  const [text, setText] = useState<string | null>(null)
  const [state, setState] = useState<{ busy?: boolean; saved?: boolean; error?: string | null }>({})
  const changed = text !== null && text !== item?.note
  const unsaved = useRef<string | null>(null)
  useEffect(() => { unsaved.current = changed ? text : null })
  // Leaving the page or the app keeps what was typed too: forgetting to press Save must not lose a note.
  useEffect(() => {
    const keep = () => { if (unsaved.current !== null) void updateItem(id, { note: unsaved.current }).catch((e: unknown) => reportProblem('Your note', e)) }
    const hidden = () => { if (document.visibilityState === 'hidden') keep() }
    document.addEventListener('visibilitychange', hidden)
    return () => { document.removeEventListener('visibilitychange', hidden); keep() }
  }, [id])
  if (!item) return null

  async function save() {
    if (text === null) return
    setState({ busy: true })
    try {
      await updateItem(id, { note: text })
      setText(null)
      setState({ saved: true })
    } catch (e) { setState({ error: errText(e) }) }
  }
  return (
    <section className="card mt-3">
      <h2 className="card-title">Your notes</h2>
      <label htmlFor={`${uid}g`} className="label mt-3 mb-1 block">Group</label>
      <select id={`${uid}g`} className="field font-semibold" value={item.status} onChange={e => void updateItem(id, { status: e.target.value as ShortlistStatus })}>
        {STATUSES.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
      </select>
      <form onSubmit={e => { e.preventDefault(); void save() }}>
        <label htmlFor={`${uid}n`} className="label mt-3 mb-1 block">Note</label>
        <textarea id={`${uid}n`} rows={3} maxLength={20_000} className="field mb-2 resize-y py-2" placeholder="Why you follow it, and what would change your mind" value={text ?? item.note} disabled={state.busy} onChange={e => { setText(e.target.value); setState({}) }} />
        <SaveBar changed={changed} {...state} undo={() => { setText(null); setState({}) }} />
      </form>
      <p className="note mt-2">Added {dateOnly(item.addedAt)}, from {item.source}.</p>
    </section>
  )
}

const SAME = 5
/** A fund is judged by what it follows, how easily it trades and what others like it did, not by the setups for companies. */
function FundView({ set }: { set: CandleSet }) {
  const { id, name, symbol } = set.instrument
  const positions = useHoldings(s => s.positions)
  const trades = useJournal(s => s.trades)
  const cfg = useConfig(s => s.values.funds)
  const tax = useConfig(s => s.values.tax)
  const { feed } = useLive()
  const since = useLiveSince()
  const { funds } = useFunds()
  const [every, setEvery] = useState(false)
  const last = set.candles[set.candles.length - 1]
  const stats = indexStats(set.candles)
  const traded = tradedADay(set.candles)
  const follows = followsOf({ sym: symbol, name }, cfg)
  const same = follows ? funds.filter(f => f.follows?.name === follows.name && f.id !== id).sort((a, b) => b.traded - a.traded) : []
  const taxed = { equity: `Like shares, long-term after ${tax.longTermMonths} months`, other: `Like gold, long-term after ${tax.longTermMonths} months`, debt: 'As income, however long you hold it' }[kindOf({ instrumentId: id, name, isin: isinFor(id) }, tax)]
  const when = !last.closed && since ? `Live, ${timeOnly(since)}` : !last.closed && feed.mode === 'stale' && feed.updatedAt ? `Stale, last price at ${timeOnly(feed.updatedAt)}` : `${last.closed ? 'Close' : 'Last price'} of ${dayLong(last.t)}`
  return (
    <>
      <Bar id={id} />
      <Head name={company(name)} value={`₹${price(last.c)}`} change={stats?.changePct ?? null} when={when}>
        <p className="mt-3 text-[19px] font-semibold leading-snug text-balance">{follows ? `An ETF that follows ${follows.name}.` : 'An ETF. Its name does not say what it follows.'}</p>
        {traded !== null && traded < cfg.thinTurnover && <p className="mt-2 rounded-xl bg-hint p-3 text-sm">Thinly traded: only about {perDay(traded)} a day. You may pay more than it is worth, or get less when you sell. Use a limit order{same.some(f => f.traded > traded) ? ', or take one below that trades more' : ''}.</p>}
      </Head>
      <Chart set={set} plan={null} cost={averageOf(positions, id)} />
      {trades.filter(t => t.instrumentId === id && resultOf(t).left > 0).map(t => <TradeCard key={t.id} t={t} here />)}
      <HoldingCard id={id} name={name} last={last.c} />
      <div className="wide:grid wide:grid-cols-2 wide:items-start wide:gap-x-3">
        <section className="card mt-3">
          <h2 className="card-title">Before you buy</h2>
          <p className="mt-1.5">Compare the price with the fund&rsquo;s own value (iNAV) on its website. Paying above it is a loss from the first day.</p>
          <Facts items={[['Traded a day, last month', traded === null ? 'Not known' : perDay(traded)], ['Taxed', taxed]]} />
          <p className="note mt-3">The app does not know the iNAV, the yearly cost, or how closely the fund follows. The fund&rsquo;s website has all three.</p>
          {follows?.kind === 'metal' && <button className="btn mt-3" onClick={() => go('portfolio', 'metals')}>Gold and silver this week</button>}
        </section>
        {stats && (
          <section className="card mt-3">
            <h2 className="card-title">Returns</h2>
            <Facts items={[
              ...stats.returns.map(r => [r.label, r.pct === null ? 'Not enough history' : pct(r.pct), r.pct === null ? 'text-mute' : tone(r.pct)] as const),
              [`From the high of ${Math.min(252, stats.bars)} days`, pct(stats.fromHighPct), tone(stats.fromHighPct)],
              ['200-day average', stats.sma200 === null ? 'Not enough history' : `₹${price(stats.sma200)}, ${stats.last > stats.sma200 ? 'above' : 'below'}`],
            ]} />
            <p className="note mt-3">Of the price only, without dividends.</p>
          </section>
        )}
      </div>
      {same.length > 0 && (
        <section className="card mt-3">
          <h2 className="card-title">Others that follow {follows!.name}</h2>
          <ul>{(every ? same : same.slice(0, SAME)).map(f => <FundRow key={f.id} f={f} />)}</ul>
          {same.length > SAME && <button className="btn-text" onClick={() => setEvery(!every)}>{every ? 'Fewer' : `All ${same.length}`}</button>}
          <p className="note mt-1.5">Two funds on the very same index should return nearly the same. If one returned less, it usually costs more or follows less closely. These are put together by name, so some may be on slightly different indices.</p>
        </section>
      )}
      <button className="btn-text px-1" onClick={() => go('markets', FUNDS)}>All ETFs</button>
      <Notes id={id} />
      <Disclaimer />
    </>
  )
}

/** An index cannot be bought, so there is no plan: the picture, the levels, and how it has been trending. */
function IndexView({ set }: { set: CandleSet }) {
  const level = useLive(s => s.indexLevels.find(l => l.id === set.instrument.id))
  const since = useLiveSince()
  const stats = useMemo(() => indexStats(set.candles), [set])
  const last = set.candles[set.candles.length - 1]
  const change = level?.prevClose ? (level.ltp / level.prevClose - 1) * 100 : stats?.changePct ?? null
  const colour = (n: number) => (isGauge(set.instrument.id) ? '' : tone(n))
  return (
    <>
      <Bar id={set.instrument.id} />
      <Head name={set.instrument.symbol} value={price(level?.ltp ?? last.c)} change={change} when={level?.live ? `${since ? 'Live' : 'Last level'}, ${timeOnly(level.at)}` : `Close of ${dayLong(last.t)}`} />
      <Chart set={set} plan={null} cost={null} />
      {stats && (
        <div className="wide:grid wide:grid-cols-2 wide:items-start wide:gap-x-3">
          <section className="card mt-3">
            <h2 className="card-title">Returns</h2>
            <Facts items={stats.returns.map(r => [r.label, r.pct === null ? 'Not enough history' : pct(r.pct), r.pct === null ? 'text-mute' : colour(r.pct)] as const)} />
          </section>
          <section className="card mt-3">
            <h2 className="card-title">Range and trend</h2>
            <Facts items={[
              [`High, ${Math.min(252, stats.bars)} days`, price(stats.high)], ['Low', price(stats.low)], ['From the high', pct(stats.fromHighPct), colour(stats.fromHighPct)], ['Previous close', price(stats.prev)],
              ...([['50-day average', stats.sma50], ['200-day average', stats.sma200]] as const).map(([k, v]) => [k, v === null ? 'Not enough history' : `${price(v)}, ${stats.last > v ? 'above' : 'below'}`] as const),
            ]} />
            <p className="note mt-3">An index cannot be bought directly, so there is no trade plan. Levels are points, not rupees.</p>
          </section>
        </div>
      )}
      <Notes id={set.instrument.id} />
      <Disclaimer />
    </>
  )
}
