import { useMemo, useState, type ReactNode } from 'react'
import type { Trade } from '../../../api/_lib/private/records'
import { boardWords } from '../../domain/board'
import { circuitLock, lockWords } from '../../domain/circuit'
import { positionsOf, worthOf, type Position } from '../../domain/holdings'
import { isFund } from '../../domain/isFund'
import { resultOf, usualCharges } from '../../domain/journal'
import { dayWords, longChecks, longOrder, nextTarget, roomWords, setupOrder, tradeOrder, trimCount } from '../../domain/page'
import { weights, type Held } from '../../domain/portfolio'
import { sellDay, whatIfSold } from '../../domain/selling'
import { watchWords } from '../../domain/surveillance'
import { istDate, sessionOpen } from '../../domain/time'
import { STRATEGIES } from '../../domain/trade'
import type { CandleSet } from '../../domain/types'
import { trendWords } from '../../domain/weak'
import { bestPlan, company, deliveryWords, entryOpen, holdOff, stockNote, testWords } from '../../domain/words'
import { isSynthetic } from '../../providers/registry'
import { useConfig } from '../../stores/config'
import { answerSplit, useHoldings } from '../../stores/holdings'
import { answerTradeSplit, useJournal } from '../../stores/journal'
import { listingFor, marketSet, useMarket, watchFor } from '../../stores/market'
import { AskDate } from '../components/AskDate'
import { Disclaimer, Facts, exchangeOf } from '../components/bits'
import { useCompared } from '../components/compared'
import { EntrySheet } from '../components/EntrySheet'
import { HoldingCard, missingWords } from '../components/HoldingCard'
import { FollowButton, Notes } from '../components/Notes'
import { Actions, ChartChoice, Checks, Do, PageBar, PagePrice, Part, Sentence, TOP, useChartView, type View } from '../components/page'
import { SellSheet } from '../components/SellSheet'
import { Setup, wordsOf } from '../components/Setup'
import { SplitNotice } from '../components/SplitNotice'
import { StopChart } from '../components/StopChart'
import { TradeCard, TradeDetails } from '../components/TradeCard'
import { ExitSheet, TradeSheet } from '../components/TradeSheet'
import { dateMs, dateOnly, dayLong, pct, price, rupees } from '../format'
import { NO_SECTOR, judge, splitOf, tradeSplitOf, useHeld, useQuote, useRules, useTrends, useWeakRules } from '../hooks'

const USUAL_DAYS = 20
const STOP = { key: 'stop', label: 'Stop' } as const, NIFTY = { key: 'index', label: 'Nifty' } as const

/** A company: a trade you are in, something you hold for long, or one you do not own. Each asks another question, so each says something else. */
export function CompanyPage({ set }: { set: CandleSet }) {
  const { id } = set.instrument
  const demo = isSynthetic(set.source)
  const positions = useHoldings(s => s.positions), all = useJournal(s => s.trades)
  // Demo prices never value what you really own.
  const mine = useMemo(() => (demo ? [] : positions.filter(p => p.instrumentId === id)), [demo, positions, id])
  const trades = useMemo(() => (demo ? [] : all.filter(t => t.instrumentId === id && resultOf(t).left > 0)), [demo, all, id])
  const held = mine.some(p => p.quantity > 0 || p.short > 0)
  const real = trades.find(t => t.account === 'real'), first = real ?? (held ? undefined : trades[0])
  if (first) return <InTrade key={first.id} set={set} t={first} others={trades.filter(t => t !== first)} mine={mine} />
  return held ? <Owned set={set} mine={mine} trades={trades} /> : <NotOwned set={set} sold={mine} />
}

/** The top of each: where you are, the price, what it means, and the picture of it. */
function Top({ set, name, sentence, children }: { set: CandleSet; /** As in the list it was opened from. */ name: string; sentence: string; children: ReactNode }) {
  const q = useQuote(set)
  return (
    <section className={TOP}>
      <PageBar id={set.instrument.id} name={company(name)} />
      <PagePrice value={price(q.last)} change={q.changePct} when={q.when} late={q.late} />
      <Sentence>{sentence}</Sentence>
      {children}
    </section>
  )
}

/** What an exchange says about it, or a limit it is stuck at: it can change what you do, so it comes first. */
function Marks({ set }: { set: CandleSet }) {
  const list = useMarket(s => s.surveillance)
  const { id } = set.instrument
  const lock = circuitLock(set.candles)
  const demo = isSynthetic(set.source)
  const { board, lot } = demo ? {} : listingFor(id)
  const watch = demo ? undefined : watchFor(id)
  const watched = list === null && !demo ? 'The surveillance list could not be read, so it is not known whether an exchange is watching this stock.' : list && watch !== undefined ? watchWords(watch, dayLong(sessionOpen(list.date))) : null
  return <>{[...(lock ? [lockWords(lock)] : []), ...(watched ? [watched] : []), ...boardWords(board, lot)].map(w => <p key={w} className="mt-3 notice">{w}</p>)}</>
}

/** How much of the day's trading was kept, and where it is listed. A live source has no delivery, so then it comes from the end-of-day data, if loaded. */
function useMore(set: CandleSet): { facts: [string, string][]; note: string | null } {
  const own = deliveryWords(set.candles, USUAL_DAYS)
  const eod = own || isSynthetic(set.source) ? undefined : marketSet(set.instrument.id)
  const d = own ?? (eod && deliveryWords(eod.candles, USUAL_DAYS))
  const { id } = set.instrument
  return {
    facts: [...(d ? [[`Delivery, ${dayLong(d.t)}`, `${d.pct}%${d.usual === null ? '' : `, usually ${d.usual}%`}`] as [string, string]] : []), ['Listed as', `${exchangeOf(id)}: ${id.slice(4)}`]],
    note: d ? 'Delivery is the share of traded shares that buyers kept instead of selling again the same day. A rise with more of it than usual means more of the buying was to hold.' : null,
  }
}

/** The setups, on a page that is about something else. */
function BuyMore({ set }: { set: CandleSet }) {
  const rules = useRules(isSynthetic(set.source))
  const plans = useMemo(() => judge(set, rules), [set, rules])
  const [picked, setPicked] = useState<string | null>(null)
  const plan = plans.find(p => p.strategyId === picked) ?? bestPlan(plans)!
  return (
    <details className="mt-6 border-t border-line">
      <summary className="row list-none"><span className="flex-1"><span className="block font-semibold">If you think of buying more</span><span className="block text-small text-quiet">{stockNote(plan, plan.kind, set.candles, Date.now())}</span></span></summary>
      <Setup aside set={set} plans={plans} plan={plan} rules={rules} onPick={setPicked} />
    </details>
  )
}

const Dates = ({ mine }: { mine: Position[] }) => <>{mine.flatMap(p => p.lots.filter(l => !l.date).map(l => (
  <AskDate key={l.id} id={l.id} question={`When did you buy ${l.quantity === 1 ? 'the share' : `the ${l.quantity.toLocaleString('en-IN')} shares`} in ${p.account} without a date? If on several days, add each purchase and remove this entry, under Numbers.`} />
)))}</>

// ── A trade

/** The shares of a trade as a holding, to ask what selling them would bring. */
const asPosition = (t: Trade, left: number): Position[] => positionsOf([{ id: t.id, account: 'Your trade', instrumentId: t.instrumentId, name: t.name, side: 'buy', date: t.opened, quantity: left, amountPaise: Math.round((t.amountPaise * left) / t.quantity), chargesPaise: Math.round((t.chargesPaise * left) / t.quantity), addedAt: t.addedAt, source: 'manual' }])

function InTrade({ set, t, others, mine }: { set: CandleSet; t: Trade; others: Trade[]; mine: Position[] }) {
  const { id } = set.instrument
  const [open, setOpen] = useState<'sell' | 'sold' | null>(null)
  const rates = useConfig(s => s.values.charges), sizing = useConfig(s => s.values.sizing)
  const { chart } = useCompared(set, t.name)
  const more = useMore(set)
  const r = resultOf(t), due = tradeSplitOf(t)
  const last = set.candles[set.candles.length - 1]
  const now = istDate(last.t) >= t.opened ? last.c : null
  const stop = t.stopPaise / 100, next = nextTarget(t), paid = t.amountPaise / 100 / t.quantity
  const order = tradeOrder(t, now, !!due)
  // Until it follows the split, its stop is one for the old shares.
  const views = due ? [NIFTY] : [STOP, NIFTY]
  const view = useChartView('trade', views)
  const words = due ? 'It had a split or bonus that this trade does not follow yet.' : roomWords(now, stop, next?.price ?? null)
  const shares = useMemo(() => asPosition(t, r.left), [t, r.left])

  /** What all of it makes when the rest is sold at this price, after every charge. */
  const madeAt = (p: number) => {
    const amountPaise = Math.round(p * 100) * r.left
    return r.netPaise + amountPaise - Math.round(((t.amountPaise + t.chargesPaise) * r.left) / t.quantity) - usualCharges({ side: 'sell', amountPaise, exchange: exchangeOf(id), date: istDate(Date.now()) }, rates)
  }
  const strategy = t.strategy && STRATEGIES.find(s => s.id === t.strategy!.id && s.version === t.strategy!.version)
  /** As it was when you bought: the day before, with nothing from later. */
  const then = useMemo(() => {
    const full = marketSet(id) ?? set
    const at = full.candles.findLastIndex(c => istDate(c.t) < t.opened)
    return strategy && at >= strategy.minBars ? { plan: strategy.evaluate(full, { rr: [sizing.rr1, sizing.rr2] }, undefined, at), day: full.candles[at].t } : null
  }, [id, set, strategy, t.opened, sizing])
  return (
    <>
      <Top set={set} name={t.name} sentence={words}>
        {view === 'stop' ? <StopChart candles={set.candles} stop={stop} target={next?.price ?? null} label={words} /> : chart}
        <ChartChoice id={id} kind="trade" views={views} />
      </Top>
      {t.account === 'paper' && <p className="mt-3 notice">This trade is on paper. No money is in it.</p>}
      <Marks set={set} />
      <Do order={order} />
      {due && <SplitNotice key={due.event.date} due={due} trade onAnswer={follow => answerTradeSplit(t.id, due, follow)} />}
      <div className="wide:grid wide:grid-cols-2 wide:items-start wide:gap-x-8">
        <div>
          <Checks title={then ? 'Why you bought it' : 'Why'} checks={then ? then.plan.checks.map(c => ({ what: c.label, ok: c.pass, figure: c.detail })) : []}>
            {then && <p className="note">The checks as they were on {dayLong(then.day)}.</p>}
            {t.strategy && !then && <p className="text-quiet">Its checks cannot be made again: {strategy ? 'there are too few prices from before you bought' : 'the plan has changed since'}.</p>}
            <p className="mt-2 notice font-semibold">{strategy ? testWords(strategy) : t.strategy ? 'This version of the plan has no result on past prices.' : 'This was your own idea, so there is no result on past prices.'}</p>
          </Checks>
        </div>
        <Part title="Numbers">
          <Facts items={[
            ['You paid', `₹${price(paid)}`], ['Bought on', dateOnly(dateMs(t.opened))], ['You have', r.left === t.quantity ? r.left.toLocaleString('en-IN') : `${r.left.toLocaleString('en-IN')} of ${t.quantity.toLocaleString('en-IN')}`],
            ...(due ? [] : [['Gain or loss', now === null ? 'Not known yet' : signed(madeAt(now))], ['If it stops', signed(madeAt(stop))]] as const),
            ...more.facts,
          ]} />
          {!due && <p className="note mt-2">Gain or loss counts all charges, and what you sold already. Not the tax.</p>}
          {more.note && <p className="note mt-1">{more.note}</p>}
          <details className="mt-1"><summary className="btn-text list-none">Your note, and everything about this trade</summary><TradeDetails t={t} /></details>
        </Part>
      </div>
      {others.map(x => <TradeCard key={x.id} t={x} here />)}
      {mine.map(p => <HoldingCard key={p.account} p={p} last={last.c} />)}
      <Dates mine={mine} />
      <BuyMore set={set} />
      <Notes id={id} offer />
      <Disclaimer />
      <Actions>
        {t.account === 'real' && !due && <button className="btn" onClick={() => setOpen('sell')}>What if I sell?</button>}
        <button className={`btn ${order.stop ? 'btn-stop' : ''}`} onClick={() => setOpen('sold')}>{t.exits.length ? 'I sold more' : 'I sold it'}</button>
      </Actions>
      {open === 'sell' && <SellSheet from={shares} last={last.c} onClose={() => setOpen(null)} />}
      {open === 'sold' && <ExitSheet trade={t} onClose={() => setOpen(null)} />}
    </>
  )
}
const signed = (paise: number) => `${paise > 0 ? '+' : paise < 0 ? '−' : ''}${rupees(Math.abs(paise) / 100)}`

// ── Something you hold

const fundOf = (h: Held) => isFund({ name: h.position.name, isin: h.position.entries.find(e => e.isin)?.isin })

function Owned({ set, mine, trades }: { set: CandleSet; mine: Position[]; trades: Trade[] }) {
  const { id } = set.instrument, { name } = mine[0]
  const [open, setOpen] = useState<'sell' | 'add' | 'trade' | null>(null)
  const cfg = useConfig(s => s.values)
  const most = cfg.portfolio
  const positions = useHoldings(s => s.positions), mayKeep = useHoldings(s => s.open)
  const { held } = useHeld()
  const trend = useTrends().find(t => t.id === id)?.trend ?? null
  const rules = useWeakRules()
  const { sentence, chart } = useCompared(set, name, mine)
  const more = useMore(set)
  const last = set.candles[set.candles.length - 1].c, today = istDate(Date.now())
  const from = mine.filter(p => p.quantity > 0), quantity = from.reduce((n, p) => n + p.quantity, 0)

  const long = held.filter(h => h.pool === 'long'), own = held.find(h => h.position.instrumentId === id)
  const swing = held.filter(h => h.position.instrumentId === id).every(h => h.pool === 'swing')
  const size = weights(long, h => h.position.instrumentId).find(w => w.name === id)
  const sector = own && own.sector !== NO_SECTOR ? weights(long, h => h.sector).find(w => w.name === own.sector) : undefined
  const over = !swing && size && own && !fundOf(own) && size.pct > most.maxStockPct ? { pct: size.pct, most: most.maxStockPct } : null
  const inLong = held.filter(h => h.pool === 'long' && h.position.instrumentId === id).reduce((n, h) => n + h.position.quantity, 0)
  const trim = over ? trimCount(inLong, over.pct, over.most) : 0
  /** Selling from the account with the most of it, now and on the day with less tax. */
  const sale = useMemo(() => {
    const p = [...from].sort((a, b) => b.quantity - a.quantity)[0]
    return trim > 0 && p && trim <= p.quantity ? { p, r: whatIfSold(positions, p, trim, last, sellDay(Date.now()), cfg) } : null
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [positions, mine, trim, last, cfg])
  const wait = sale?.r.wait && sale.r.wait.days <= most.taxWaitDays && sale.r.wait.savedPaise >= 100 ? sale.r.wait : null

  const splits = mine.flatMap(p => { const due = splitOf(p); return due ? [{ p, due }] : [] })
  const short = mine.find(p => p.short > 0)
  const order = longOrder({
    quantity: inLong, missing: short ? missingWords(short.short) : null, splitDue: splits.length > 0, swing, over, waitFor: wait?.outcome.day ?? null,
    weak: trend?.state === 'weak' ? trendWords(trend, rules) : null, today,
  })
  const closes = (marketSet(id) ?? set).candles.filter(c => c.closed).map(c => c.c)
  const average = closes.length >= most.weakAverage ? closes.slice(-most.weakAverage).reduce((a, b) => a + b, 0) / most.weakAverage : null
  const checks = longChecks({ trend, last: closes.at(-1) ?? last, average, days: most.weakAverage, size: !swing && size ? { pct: size.pct, most: most.maxStockPct } : null, sector: !swing && sector && own ? { name: own.sector, pct: sector.pct, most: most.maxSectorPct } : null })
  const worth = from.map(p => worthOf(p, last)), cost = from.reduce((n, p) => n + p.costPaise, 0), value = worth.reduce((n, w) => n + w.valuePaise, 0)
  return (
    <>
      <Top set={set} name={name} sentence={sentence}>{chart}<ChartChoice id={id} kind="long" views={[NIFTY]} /></Top>
      <Dates mine={mine} />
      <Marks set={set} />
      <Do order={order} />
      {splits.map(({ p, due }) => <SplitNotice key={p.account + due.event.date} due={due} onAnswer={follow => answerSplit(p, due, follow)} />)}
      {wait && sale && (
        <Part title={`Why wait until ${dayWords(wait.outcome.day, today)}`}>
          <dl className="divide-y divide-line border-t border-line">
            <Tax what="Tax if you sell now" paise={sale.r.now.taxPaise!} why="Some of it would count as short-term." />
            <Tax what={`Tax from ${dayWords(wait.outcome.day, today)}`} paise={wait.outcome.taxPaise!} why={`In ${wait.days} day${wait.days === 1 ? '' : 's'}, at the same price. A fall of ${((wait.savedPaise / wait.outcome.proceedsPaise) * 100).toFixed(1)}% would use up the saving.`} />
          </dl>
        </Part>
      )}
      <div className="wide:grid wide:grid-cols-2 wide:items-start wide:gap-x-8">
        <div><Checks title="Checks" checks={checks}>{trend?.state === 'below' && <p className="note mt-1">It {trendWords(trend, rules)}.</p>}</Checks></div>
        <Part title="Numbers">
          <Facts items={[
            ['You have', `${quantity.toLocaleString('en-IN')}, ${rupees(value / 100)}`], [value < cost ? 'Loss' : 'Gain', `${rupees(Math.abs(value - cost) / 100)}${cost > 0 ? `, ${pct((value / cost - 1) * 100, 1)}` : ''}`],
            quantity > 0 && ['You paid, on average', `₹${price(cost / 100 / quantity)}`], ...more.facts,
          ]} />
          {more.note && <p className="note mt-2">{more.note}</p>}
          {mine.map(p => <HoldingCard key={p.account} p={p} last={last} told={from.length === 1} />)}
        </Part>
      </div>
      {trades.map(t => <TradeCard key={t.id} t={t} here />)}
      <BuyMore set={set} />
      <Notes id={id} offer />
      <Disclaimer />
      <Actions>
        {from.length > 0 && <button className="btn" onClick={() => setOpen('sell')}>What if I sell?</button>}
        {mayKeep && (swing && !splits.length && !short ? <button className="btn btn-primary" onClick={() => setOpen('trade')}>Record the trade</button> : <button className="btn" onClick={() => setOpen('add')}>Add a buy or sell</button>)}
      </Actions>
      {swing && mayKeep && <button className="btn-text" onClick={() => setOpen('add')}>Add a buy or sell</button>}
      {open === 'sell' && <SellSheet from={from} last={last} quantity={trim || undefined} onClose={() => setOpen(null)} />}
      {open === 'add' && <EntrySheet stock={{ id, name }} onClose={() => setOpen(null)} />}
      {open === 'trade' && <TradeSheet stock={{ id, name }} onClose={() => setOpen(null)} />}
    </>
  )
}
const Tax = ({ what, paise, why }: { what: string; paise: number; why: string }) => (
  <div className="py-3"><dt className="flex justify-between gap-3 font-semibold"><span>{what}</span><span>{paise < 0 ? `${rupees(-paise / 100)} less` : rupees(paise / 100)}</span></dt><dd className="text-small text-quiet">{why}</dd></div>
)

// ── One you do not own

function NotOwned({ set, sold }: { set: CandleSet; sold: Position[] }) {
  const { id, name } = set.instrument
  const demo = isSynthetic(set.source)
  const [open, setOpen] = useState<'own' | 'took' | null>(null)
  const [picked, setPicked] = useState<string | null>(null)
  const rules = useRules(demo)
  const plans = useMemo(() => judge(set, rules), [set, rules])
  const plan = plans.find(p => p.strategyId === picked) ?? bestPlan(plans)!
  const mayKeep = useHoldings(s => s.open) && !demo
  const compared = useCompared(set, name)
  const more = useMore(set)
  const now = Date.now(), c = set.candles, last = c[c.length - 1].c
  const planned = wordsOf(plan, last, now), entry = entryOpen(plan, now) && !plan.refusal
  const order = setupOrder(plan, planned, STRATEGIES.find(s => s.id === plan.strategyId)!, now, holdOff(!demo && !!watchFor(id), circuitLock(c)))
  // Drawn only when there is something to act on: for a stock with no setup, the lines would read as a suggestion.
  const views: { key: View; label: string }[] = planned && !plan.refusal ? [{ key: 'stop', label: 'Plan' }, NIFTY] : [NIFTY]
  const view = useChartView('open', views)
  const sentence = planned ? `${stockNote(plan, plan.kind, c, now)}.` : compared.sentence
  return (
    <>
      <Top set={set} name={name} sentence={sentence}>
        {view === 'stop' ? <StopChart candles={c} stop={plan.stop} target={plan.targets[0]?.price ?? null} entry={plan.high ?? plan.entry} label={sentence} /> : compared.chart}
        <ChartChoice id={id} kind="open" views={views} />
      </Top>
      <Marks set={set} />
      <Do order={order}>{plan.provisional && plan.state !== 'watching' && <p className="mt-1 text-small">Not final until today&rsquo;s close.</p>}</Do>
      <div className="wide:grid wide:grid-cols-2 wide:items-start wide:gap-x-8">
        <div><Setup set={set} plans={plans} plan={plan} rules={rules} onPick={setPicked} /></div>
        <Part title="Numbers">
          <Facts items={more.facts} />
          {more.note && <p className="note mt-2">{more.note}</p>}
          {sold.map(p => <HoldingCard key={p.account} p={p} last={last} />)}
          {entry && mayKeep && <button className="btn-text" onClick={() => setOpen('own')}>I own this already</button>}
        </Part>
      </div>
      <Notes id={id} />
      <Disclaimer />
      <Actions>
        <FollowButton id={id} />
        {mayKeep && (entry ? <button className="btn" onClick={() => setOpen('took')}>I took this trade</button> : <button className="btn" onClick={() => setOpen('own')}>I own this</button>)}
      </Actions>
      {open === 'own' && <EntrySheet stock={{ id, name }} onClose={() => setOpen(null)} />}
      {open === 'took' && <TradeSheet stock={{ id, name }} plan={plan} onClose={() => setOpen(null)} />}
    </>
  )
}
