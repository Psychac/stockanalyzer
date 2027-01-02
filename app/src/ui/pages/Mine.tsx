import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { create } from 'zustand'
import type { Trade } from '../../../api/_lib/private/records'
import { outcome, type Comparison } from '../../domain/compare'
import { thin } from '../../domain/gap'
import { isFund } from '../../domain/isFund'
import { resultOf } from '../../domain/journal'
import { againstWords, comingUp, leftOutWords, nextOpening, signed, type SpanKey } from '../../domain/mine'
import { holdingPeriods, stakes, tooMuch, totals, type Held, type Stake } from '../../domain/portfolio'
import { isMarketOpen, istDate, marketPhase } from '../../domain/time'
import { company } from '../../domain/words'
import { useConfig } from '../../stores/config'
import { confirmAccount, useHoldings } from '../../stores/holdings'
import { useJournal } from '../../stores/journal'
import { useLive } from '../../stores/live'
import { useMarket } from '../../stores/market'
import { go } from '../../stores/nav'
import { setOrder } from '../../stores/order'
import { errText } from '../../stores/problems'
import { openMarketStock } from '../../stores/stocks'
import { useAgainst, type Against, type Group } from '../against'
import { AddWays, useAdding, type Adding } from '../components/AddWays'
import { Disclaimer } from '../components/bits'
import { DatesSheet } from '../components/DatesSheet'
import { missingWords } from '../components/HoldingCard'
import { Icon } from '../components/icon'
import { Locked } from '../components/Locked'
import { Choice, Gap, Missing, Row, Skeleton, SmallGap } from '../components/parts'
import { dateMs, dateOnly, dayLong, dayMonth, rupees, tone } from '../format'
import { NO_SECTOR, heldSet, tradeSplitOf, useHeld, useKept, useMetals, usePhase, usePrices, useSplitsDue, useTradeAlerts, useTrends } from '../hooks'
import { useTodos } from '../todo'
import { STILL_RIGHT } from '../todo/accounts'
import { metalsLine } from './Metals'
import { tradesLine } from './Trades'

/** Under Mine: what you paid, how it is divided, and how long you have held it. */
export const FIGURES = 'figures'
/** Points drawn: more than a phone is wide shows nothing more. */
const ON_CHART = 260, IN_ROW = 48
/** From edge to edge on a phone, up to the heading. */
const TOP = 'bg-chart max-wide:-mx-5 max-wide:first:-mt-2 wide:pt-3'

/** Outside the page, so it is as you left it after a visit to a stock. It opens on a year: the shortest time that says something. */
const useView = create<{ span: SpanKey; all: boolean }>(() => ({ span: '1y', all: false }))

const nameAndIsin = (h: Held) => ({ name: h.position.name, isin: h.position.entries.find(e => e.isin)?.isin })

/** What you own, and whether it does better than the same money in the index. */
export function MinePage() {
  const open = useHoldings(s => s.open)
  const { add, sheet } = useAdding()
  const { held } = useHeld()
  const trades = useJournal(s => s.trades)
  usePrices()
  if (!open && !held.length) return <Locked known={open === false} what="holdings" />
  return (
    <>
      {held.length ? <Owned held={held} onAdd={add} /> : <First onAdd={add}>{trades.length > 0 && <TradesLink />}</First>}
      {sheet}
      <Disclaimer />
    </>
  )
}

function Owned({ held, onAdd }: { held: Held[]; onAdd: (a: Adding) => void }) {
  const { span, all } = useView()
  const [dating, setDating] = useState(false)
  const loading = useMarket(s => s.market.status === 'loading')
  const positions = useHoldings(s => s.positions), pools = useHoldings(s => s.pools)
  const todos = useTodos()
  const t = totals(held)

  // By what is held, and not by its prices: the sums are of finished days, so a live price must not start them again.
  const groups = useMemo((): Group[] => {
    const by = new Map<string, Group>()
    for (const h of held) {
      const key = `${h.pool}|${h.position.instrumentId}`
      const g = by.get(key)
      if (g) g.positions.push(h.position)
      else by.set(key, { key, positions: [h.position] })
    }
    return [...by.values()]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [positions, pools])
  const a = useAgainst(groups, span)

  const quiet = !!t.day && !loading && !todos.length
  const list = <Lists held={held} a={a} loading={loading} />
  const many = groups.length
  return (
    <>
      <section className={TOP} aria-label="Your money">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 px-5">
          {t.day ? <><p className="text-big font-semibold">{rupees(t.valuePaise / 100)}</p><p className="text-small text-quiet">{signedRupees(t.dayPaise)} {t.day === istDate(Date.now()) ? 'today' : `on ${dayLong(dateMs(t.day))}`}</p></>
            : loading ? <Skeleton className="h-11 w-52" /> : <p className="text-say">No prices for these stocks yet.</p>}
        </div>
        <Compared a={a} />
      </section>
      {t.without > 0 && !loading && t.day && <p className="mt-3 notice">{t.without === 1 ? 'One holding has' : `${t.without} holdings have`} no price in the market data, so the total leaves {t.without === 1 ? 'it' : 'them'} out.</p>}
      <LeftOut a={a} onDates={() => setDating(true)} />
      {quiet ? (
        <>
          <Quiet />
          <ComingUp />
          <button className="row mt-4 border-t border-line" aria-expanded={all} onClick={() => useView.setState({ all: !all })}>
            <span className="flex-1"><span className="block font-semibold">Everything you own</span><span className="block text-small text-quiet">{many} thing{many === 1 ? '' : 's'}</span></span>
            <Icon name="up" className={`size-6 text-quiet ${all ? '' : 'rotate-180'}`} />
          </button>
          {all && list}
        </>
      ) : <>{list}<ComingUp /></>}
      <StillRight onAdd={account => onAdd({ account })} />
      <button className="btn mt-6 w-full" onClick={() => onAdd('choose')}>Add something you own</button>
      {dating && <DatesSheet onClose={() => setDating(false)} />}
    </>
  )
}
const signedRupees = (paise: number) => `${paise > 0 ? '+' : paise < 0 ? '−' : ''}${rupees(Math.abs(paise) / 100)}`

/** The sentence, the gap, and how far back. */
function Compared({ a }: { a: Against }) {
  const { whole: w, span } = a
  const minDays = useConfig(s => s.values.portfolio.newDays)
  const choice = a.spans.length > 1 && span && <Choice onChart label="How far back" value={span.key} onPick={key => useView.setState({ span: key })} options={a.spans.map(({ key, label }) => ({ key, label }))} />
  const say = (text: string) => <p className="px-5 pt-2 pb-3 text-say text-pretty">{text}</p>
  if (a.state === 'loading' || a.state === 'reading') {
    return <><div className="px-5 pt-3 pb-3">{a.state === 'reading' ? <p role="status" className="text-small text-quiet">Reading older prices, {a.done} of {a.of}. Only the first time takes this long.</p> : <Skeleton className="h-14" />}<Skeleton className="mt-3 h-52" /></div>{choice}</>
  }
  if (a.state === 'error') return <><div className="px-5 pt-2 pb-3"><p className="text-say">Older prices could not be read.</p><p className="text-small text-quiet">{a.message}</p><button className="btn-text" onClick={a.retry}>Try again</button></div>{choice}</>
  if (!w || !w.days.length || !span) return <>{say(`Say when you bought your stocks, and see here whether they do better than the ${a.yardstick}.`)}{choice}</>
  if (w.tooNew) return <>{say(`You bought less than ${minDays} days ago. That is too early to compare.`)}{choice}</>
  const o = outcome(w.index, w.moneyPaise)
  const pct = (paise: number) => `${signed((paise / w.moneyPaise) * 100)}%`
  const at = thin(w.days.map((_, i) => i), ON_CHART)
  const since = dateOnly(dateMs(w.days[1] ?? w.days[0]))
  const sentence = againstWords(o, w.days[0] > (span.from ?? '') ? 'all' : span.key, since, a.yardstick)
  return (
    <>
      {say(sentence)}
      <Gap values={at.map(i => w.index.youPaise[i])} yardstick={at.map(i => w.index.thanPaise[i])} you={{ name: 'You', value: pct(o.youPaise) }} than={{ name: a.yardstick, value: pct(o.thanPaise) }}
        label={`Since ${since} your money is ${pct(o.youPaise)}, and the ${a.yardstick} ${pct(o.thanPaise)}`}
        on={n => ({ day: dateOnly(dateMs(w.days[at[n]])), you: pct(w.index.youPaise[at[n]]), than: pct(w.index.thanPaise[at[n]]) })} />
      {choice || <div className="h-3" />}
    </>
  )
}

/** What the comparison does without, and the way to add it. */
function LeftOut({ a, onDates }: { a: Against; onDates: () => void }) {
  const why = a.state === 'ready' && a.whole ? leftOutWords(a.whole.leftOut) : []
  const undated = useHoldings(s => s.positions).some(p => p.lots.some(l => !l.date))
  if (a.state === 'none' ? !undated : !why.length) return null
  const dates = a.state === 'none' || why.some(w => w.why === 'date')
  return (
    <div className="mt-3">
      <Missing what={a.state === 'none' ? 'Your holdings have no purchase dates' : 'Left out of the comparison'} action={dates ? 'Give the dates' : undefined} onAction={onDates}>
        {a.state === 'none' ? 'Without them it is not known how long the same money would have been in the index.' : why.map(w => <span key={w.why} className="block">{w.text}</span>)}
      </Missing>
    </div>
  )
}

/** Said, and not left open, so that you can close the app again. */
function Quiet() {
  const phase = usePhase()
  const now = Date.now()
  return (
    <section className="pt-6">
      <h2 className="text-do font-semibold text-balance">Nothing needs you today.</h2>
      <p className="mt-2 text-quiet">No trade is at its stop, and no entry you wait for is open.{!isMarketOpen(now) && ` Prices stay as they are until ${nextOpening(istDate(now), phase === 'pre-open' || marketPhase(now) === 'pre-open')}.`}</p>
    </section>
  )
}

function ComingUp() {
  const positions = useHoldings(s => s.positions)
  const months = useConfig(s => s.values.tax.longTermMonths), within = useConfig(s => s.values.portfolio.comingDays)
  const today = istDate(Date.now())
  const list = useMemo(() => {
    const held = new Map<string, number>()
    for (const p of positions) held.set(p.instrumentId, (held.get(p.instrumentId) ?? 0) + p.quantity)
    return comingUp(holdingPeriods(positions, today, months).next, held, today, within)
  }, [positions, today, months, within])
  if (!list.length) return null
  return (
    <section>
      <Heading title="Coming up" />
      <ul>{list.map(c => {
        const inner = <><span className="w-16 shrink-0 font-semibold whitespace-nowrap">{dayMonth(dateMs(c.date))}</span><span>{c.what}</span></>
        return <li key={c.date + c.what}>{c.instrumentId ? <button className="flex min-h-11 w-full items-center gap-3 text-left" onClick={() => void openMarketStock(c.instrumentId!)}>{inner}</button> : <p className="flex min-h-11 items-center gap-3">{inner}</p>}</li>
      })}</ul>
    </section>
  )
}

const Heading = ({ title, what }: { title: string; what?: string }) => (
  <div className="flex flex-wrap items-baseline justify-between gap-x-3 pt-6 pb-1"><h2 className="text-say font-semibold">{title}</h2>{what && <span className="text-small text-quiet">{what}</span>}</div>
)

/** Trades first, as only they can need you tomorrow. Then stocks, then the rest. */
function Lists({ held, a, loading }: { held: Held[]; a: Against; loading: boolean }) {
  const long = held.filter(h => h.pool === 'long')
  const funds = stakes(long.filter(h => isFund(nameAndIsin(h)))), stocks = stakes(long.filter(h => !isFund(nameAndIsin(h))))
  const most = useConfig(s => s.values.portfolio)
  const over = tooMuch(held, most, h => isFund(nameAndIsin(h)), NO_SECTOR)
  const weak = new Set(useTrends().filter(t => t.trend.state === 'weak').map(t => t.id))
  const splits = new Set(useSplitsDue().map(s => s.id))
  const metals = useMetals()
  const newest = totals(held).day

  /** What there is to do about it, in a few words. */
  const todoOf = (s: Stake): string | null =>
    s.short > 0 ? missingWords(s.short) : splits.has(s.instrumentId) ? 'A split or bonus to confirm'
      : over.some(f => f.kind === 'stock' && f.id === s.instrumentId) ? `Over your ${most.maxStockPct}% limit` : weak.has(s.instrumentId) ? 'Weak for a long time' : null
  const first = (list: Stake[]) => list.map(s => ({ s, todo: todoOf(s) })).sort((x, y) => Number(!x.todo) - Number(!y.todo))
  const ofStocks = first(stocks), ofFunds = first(funds), ofTrades = useTradeRows(held)
  // The arrows on a page follow this, so it is the order of the rows below.
  const order = [...ofTrades.rows.map(r => r.t.instrumentId), ...ofTrades.without.map(h => h.position.instrumentId), ...[...ofStocks, ...ofFunds].map(r => r.s.instrumentId)].join()
  useEffect(() => setOrder('mine', order ? order.split(',') : []), [order])
  const rows = (list: typeof ofStocks) => list.map(({ s, todo }) => <li key={s.instrumentId}><StakeRow s={s} todo={todo} c={a.parts.get(`long|${s.instrumentId}`)} newest={newest} loading={loading} /></li>)
  const sectors = over.filter(f => f.kind === 'sector').map(f => f.name)
  const points = a.state === 'none' ? undefined : `points against ${a.yardstick}`
  return (
    <>
      <Trades {...ofTrades} />
      {stocks.length > 0 && <section><Heading title="Stocks" what={points} /><ul>{rows(ofStocks)}</ul></section>}
      {funds.length > 0 && <section><Heading title="Funds, gold and silver" what={points} /><ul>{rows(ofFunds)}</ul></section>}
      <div className="mt-4 border-t border-line">
        {metals && <Row leads name="Gold and silver, week by week" second={metalsLine(metals)} onClick={() => go('mine', 'metals')} />}
        <Row leads name="In figures" todo={sectors.length > 0} second={sectors.length ? `Too much in ${sectors.join(' and ')}` : 'What you paid, sectors, accounts, how long held'} onClick={() => go('mine', FIGURES)} /></div>
    </>
  )
}

function StakeRow({ s, todo, c, newest, loading }: { s: Stake; todo: string | null; c: Comparison | null | undefined; newest: string | null; loading: boolean }) {
  const value = s.valuePaise !== null ? rupees(s.valuePaise / 100) : loading ? 'Loading…' : 'No price'
  const old = s.last && newest && s.last.date < newest ? `, price of ${dayLong(dateMs(s.last.date))}` : ''
  const known = c && c.days.length > 0 && !c.leftOut.length
  const o = known && !c.tooNew ? outcome(c.index, c.moneyPaise) : null
  const undated = c?.leftOut.some(l => l.why === 'date')
  return (
    <Row name={company(s.name)} todo={!!todo} second={todo ?? `${value}${old}${undated ? ', no purchase date' : ''}`} onClick={() => void openMarketStock(s.instrumentId)}
      gap={o && <SmallGap ahead={thin(c!.index.youPaise.map((y, i) => y - c!.index.thanPaise[i]), IN_ROW)} />}
      value={o ? signed(o.points) : known ? 'New' : undefined} tone={o ? tone(Number(o.points.toFixed(1))) : 'text-quiet'} />
  )
}

/** Each open trade with how far its price can fall before the stop, the least room first. `without`: marked as swing, with no trade recorded. */
function useTradeRows(held: Held[]) {
  const trades = useJournal(s => s.trades)
  // What heldSet reads.
  useLive(s => s.sets)
  useLive(s => s.extras)
  const open = trades.filter(t => t.account === 'real' && resultOf(t).left > 0)
  const rows = open.map(t => {
    const set = tradeSplitOf(t) ? undefined : heldSet(t.instrumentId)
    const last = set?.candles.at(-1)
    const stop = t.stopPaise / 100
    return { t, room: last && istDate(last.t) >= t.opened ? (1 - stop / last.c) * 100 : null, above: set ? set.candles.filter(c => istDate(c.t) >= t.opened).map(c => c.c / stop - 1) : [] }
  }).sort((x, y) => (x.room ?? -Infinity) - (y.room ?? -Infinity))
  const without = held.filter(h => h.pool === 'swing' && !open.some(t => t.instrumentId === h.position.instrumentId))
  return { rows, without }
}

function Trades({ rows, without }: ReturnType<typeof useTradeRows>) {
  const alerts = useTradeAlerts()
  if (!rows.length && !without.length) return <div className="pt-3"><TradesLink /></div>
  const doing = (t: Trade): string | null => {
    const kind = alerts.find(x => x.t.id === t.id)?.kind
    return kind === 'stop' ? 'At or below its stop' : kind === 'target' ? 'Reached a target' : tradeSplitOf(t) ? 'A split or bonus to confirm' : null
  }
  const today = istDate(Date.now())
  return (
    <section>
      <Heading title="Trades" what="room to the stop" />
      <ul>
        {rows.map(({ t, room, above }) => <li key={t.id}><Row name={company(t.name)} todo={!!doing(t)} second={doing(t) ?? (t.opened === today ? 'Bought today' : `Bought ${dateOnly(dateMs(t.opened))}`)} gap={<SmallGap ahead={thin(above, IN_ROW)} />}
          value={room === null ? undefined : `${room < 0 ? '−' : ''}${Math.abs(room).toFixed(1)}%`} tone={tone(room ?? 0)} onClick={() => void openMarketStock(t.instrumentId)} /></li>)}
        {without.map(h => <li key={h.position.account + h.position.instrumentId}><Row name={company(h.position.name)} todo second="Marked as swing, with no stop written down" onClick={() => void openMarketStock(h.position.instrumentId)} /></li>)}
      </ul>
      <TradesLink />
    </section>
  )
}
/** The trades with real money. Those on paper are under Strategies. */
function TradesLink() {
  const trades = useJournal(s => s.trades)
  return <Row leads name="Your trades" second={tradesLine(trades, 'real') ?? 'Keep a record of what you take, and see if it works'} onClick={() => go('mine', 'trades')} />
}

/** Only there when an account you keep by hand has not been updated for some time. */
function StillRight({ onAdd }: { onAdd: (account: string) => void }) {
  const after = useConfig(s => s.values.portfolio.staleDays)
  const [error, setError] = useState<string | null>(null)
  const old = useKept().filter(k => k.byHand && k.days >= after)
  if (!old.length) return null
  return (
    <section id={STILL_RIGHT} aria-label="Still right?" className="mt-6 notice">
      <h2 className="font-semibold">{old.length === 1 ? `Is ${old[0].account} still right?` : 'Are these still right?'}</h2>
      <ul>
        {old.map(k => (
          <li key={k.account} className="mt-1.5 text-small">
            <p>You last updated {old.length === 1 ? 'it' : <span className="font-semibold">{k.account}</span>} {k.days} day{k.days === 1 ? '' : 's'} ago, on {dateOnly(k.at)}. Did you buy or sell anything there since?</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button className="btn" aria-label={`Nothing changed in ${k.account}`} onClick={() => void confirmAccount(k.account).then(() => setError(null), x => setError(errText(x)))}>Nothing changed</button>
              <button className="btn" aria-label={`Add changes in ${k.account}`} onClick={() => onAdd(k.account)}>Add changes</button>
            </div>
          </li>
        ))}
      </ul>
      {error && <p role="status" className="mt-1.5 text-small font-semibold text-ink">Not saved: {error}</p>}
    </section>
  )
}

/** Made up, for its shape only. */
const EXAMPLE = { you: [0, 2, 1, 4, 3, 6, 5, 4, 7, 9, 8, 11, 13, 12, 15], than: [0, 1, 3, 3, 5, 5, 7, 6, 6, 8, 9, 9, 10, 11, 11] }
/** Nothing owned yet: what you will get, and then what it takes. */
function First({ onAdd, children }: { onAdd: (a: Adding) => void; children?: ReactNode }) {
  return (
    <>
      <section className={TOP}>
        <h1 className="px-5 pt-2 pb-3 text-say text-pretty">Are you doing better than an index fund? Add what you own and see.</h1>
        <div className="opacity-45"><Gap values={EXAMPLE.you} yardstick={EXAMPLE.than} label="An example of the comparison you will see" /></div>
        <p className="px-5 pt-2 pb-4 text-small text-quiet">An example, not your money</p>
      </section>
      <Heading title="Add what you own" />
      <AddWays onPick={onAdd} />
      {children}
      <p className="mt-4 notice text-quiet">Kept in your private database. Never in backups or on public pages.</p>
      <button className="btn mt-4 w-full" onClick={() => go('market')}>Look at the market first</button>
    </>
  )
}
