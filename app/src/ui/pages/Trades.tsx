import { useMemo, useState } from 'react'
import type { Trade } from '../../../api/_lib/private/records'
import { listed, spreadOf } from '../../domain/bets'
import { splitTrades, statsOf, statsWords, type Stats } from '../../domain/journal'
import type { Candle } from '../../domain/types'
import { useConfig } from '../../stores/config'
import { useHoldings } from '../../stores/holdings'
import { addReview, useJournal } from '../../stores/journal'
import { useLive } from '../../stores/live'
import { useMarket } from '../../stores/market'
import { back } from '../../stores/nav'
import { errText } from '../../stores/problems'
import { Disclaimer, Facts, PageTitle } from '../components/bits'
import { Icon } from '../components/icon'
import { Empty } from '../components/parts'
import { Locked } from '../components/Locked'
import { TradeCard } from '../components/TradeCard'
import { TradeSheet } from '../components/TradeSheet'
import { company } from '../../domain/words'
import { dateOnly, rupees, tone } from '../format'
import { useBets, useBook, usePrices, useSwing } from '../hooks'

/** Finished trades shown before asking for the rest. */
const FEW = 10
const NONE: Candle[] = []

type Account = Trade['account']
/** How many there are of one kind, in a few words. Null when none. */
export function tradesLine(trades: Trade[], account: Account): string | null {
  const { open, done } = splitTrades(trades.filter(t => t.account === account))
  return open.length + done.length ? `${open.length} open, ${done.length} finished` : null
}

/** The trades you took, and whether they beat simply holding the index. With real money it is under Mine, on paper under Strategies. */
export function TradesPage({ account }: { account: Account }) {
  const trades = useJournal(s => s.trades)
  const open = useHoldings(s => s.open)
  const [adding, setAdding] = useState(false)
  const [all, setAll] = useState(false)
  const market = useConfig(s => s.values.regime.index)
  const index = useMarket(s => s.indexHistory.get(market))
  // What the cards read their prices from.
  useLive(s => s.sets)
  useLive(s => s.extras)
  usePrices()

  const mine = useMemo(() => trades.filter(t => t.account === account), [trades, account])
  const lists = useMemo(() => splitTrades(mine), [mine])
  const stats = useMemo(() => statsOf(mine, index?.candles ?? NONE), [mine, index])
  const paper = account === 'paper'
  const bar = <button className="icon-btn -ml-2.5" aria-label="Back" onClick={() => back(paper ? 'strategies' : 'mine')}><Icon name="back" /></button>
  if (!open && !trades.length) return <>{bar}<Locked known={open === false} what="trades" /></>
  const add = <div className="mt-4"><button className="btn btn-primary" onClick={() => setAdding(true)}>Add a trade</button></div>
  const n = lists.open.length
  return (
    <>
      {bar}
      <PageTitle title={`${n ? `${n} open trade${n === 1 ? '' : 's'}` : paper ? 'Trades' : 'Your trades'}${paper ? ' on paper' : ''}`}>What you bought on a plan, how it ended, and whether it beats just holding {index?.name ?? 'the index'}.</PageTitle>
      {!mine.length ? <div className="mt-3"><Empty title={paper ? 'Try a plan on paper' : 'Record your first trade'}>{paper ? 'A paper trade costs nothing and counts the same way, so you see whether a plan works before your money is in it.' : 'The ones with real money. Those on paper are under Strategies.'} Tap &ldquo;I took this trade&rdquo; on a plan, or add it here.{add}</Empty></div> : (
        <>
          <div className="wide:grid wide:grid-cols-2 wide:items-start wide:gap-x-3">
            <div>{account === 'real' && <><Pause /><Room /></>}{lists.open.map(t => <TradeCard key={t.id} t={t} />)}</div>
            <div>{stats && <StatsCard s={stats} index={index?.name ?? 'the index'} />}</div>
          </div>
          {add}
          {lists.done.length > 0 && (
            <>
              <h2 className="mt-6 text-say font-semibold">Finished</h2>
              {lists.done.slice(0, all ? undefined : FEW).map(t => <TradeCard key={t.id} t={t} />)}
              {lists.done.length > FEW && <button className="btn-text" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${lists.done.length}`}</button>}
            </>
          )}
        </>
      )}
      {adding && <TradeSheet kind={account} onClose={() => setAdding(false)} />}
      <Disclaimer />
    </>
  )
}

/** After a deep fall: no new trades until you have written down what happened. Earlier reviews stay below. */
function Pause() {
  const book = useBook()
  const reviews = useJournal(s => s.reviews)
  const { limits, sizing } = useConfig(s => s.values)
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const paused = !!book && sizing.capital > 0 && book.fallPaise > 0 && book.fallPaise >= sizing.capital * limits.maxFallPct
  if (!paused && !reviews.length) return null
  const save = () => addReview(text).then(e => { setError(e); if (!e) setText('') }, (e: unknown) => setError(errText(e)))
  return (
    <section className="card mt-3" aria-label="Review">
      <h2 className="card-title">{paused ? 'Trading is paused' : 'Your reviews'}</h2>
      {paused && (
        <form onSubmit={e => { e.preventDefault(); void save() }}>
          <p className="mt-1.5">Your trades are {rupees(book.fallPaise / 100)} below their best, {(book.fallPaise / sizing.capital).toFixed(1)}% of your capital. Before the next one, write down what happened.</p>
          <label className="mt-3 block"><span className="label">Did you follow your rules? Was it the market or your choices? What will you do differently?</span><textarea rows={5} maxLength={10_000} className="field mt-1 resize-y py-2" value={text} onChange={e => { setText(e.target.value); setError(null) }} /></label>
          {error && <p role="status" className="mt-1 text-small font-semibold text-ink">Not saved: {error}</p>}
          <button type="submit" className="btn btn-primary mt-2">Save the review</button>
        </form>
      )}
      {reviews.length > 0 && <details className="mt-1" open={!paused && reviews.length === 1}><summary className="btn-text list-none">Written before</summary><ul className="divide-y divide-line">{[...reviews].sort((a, b) => b.addedAt - a.addedAt).map(x => <li key={x.id} className="py-2 text-small"><span className="text-small text-quiet">{dateOnly(x.addedAt)}</span><span className="block whitespace-pre-line">{x.text}</span></li>)}</ul></details>}
    </section>
  )
}

/** How much of your limits is used. */
function Room() {
  const book = useBook()
  const swing = useSwing()
  const { limits, sizing, bets: cfg } = useConfig(s => s.values)
  const bets = useBets()
  const spread = useMemo(() => spreadOf(bets, cfg), [bets, cfg])
  if (!book || !sizing.capital) return null
  const most = swing && (swing.wholePaise * limits.maxSwingPct) / 100
  const of = (paise: number) => `${(paise / sizing.capital).toFixed(1)}%`
  const lost = Math.max(0, -book.monthPaise)
  const full = book.open >= limits.maxOpen || book.openRiskPaise >= sizing.capital * limits.maxOpenRiskPct || (lost > 0 && lost >= sizing.capital * limits.maxMonthLossPct) || (most !== null && swing!.usedPaise >= most)
  return (
    <section className="card mt-3" aria-label="Your limits">
      <h2 className="card-title">{full ? 'No room for a new trade' : 'Your limits'}</h2>
      <Facts items={[
        ['Open trades', `${book.open} of ${limits.maxOpen}`], ['Capital at risk', `${of(book.openRiskPaise)} of ${limits.maxOpenRiskPct}%`],
        ['Lost this month', `${of(lost)} of ${limits.maxMonthLossPct}%`], ['Below your best result', `${of(book.fallPaise)} of ${limits.maxFallPct}%`],
        ['In swing trades', most === null ? 'Not checked' : `${rupees(swing!.usedPaise / 100)} of ${rupees(most / 100)}`],
        bets.length > 1 && ['Separate bets', spread.separate === null ? 'Not known' : `About ${spread.separate.toFixed(1)} of ${bets.length}`],
      ]} />
      {spread.groups.map(g => <p key={g[0].id} className="mt-3 notice">{listed(g.map(b => company(b.name)))} are largely one bet: they share an industry or their prices move together. {rupees(g.reduce((n, b) => n + b.paise, 0) / 100)} is in it.</p>)}
      <p className="note mt-3">{bets.length > 1 && `Separate bets counts stocks that move together as fewer${spread.separate === null ? ', and needs prices of all of them' : ''}. `}At risk is what you lose if every open trade ends at its stop, before charges. The month counts what you sold, after charges. {most === null ? 'What may be in swing trades is known once your long-term holdings are under Mine.' : `In swing trades you may have ${limits.maxSwingPct}% of your long-term holdings and swing capital together.`} Change the limits under Settings, Risk and sizing.</p>
    </section>
  )
}

const money = (paise: number) => `${paise < 0 ? '−' : ''}${rupees(Math.abs(paise) / 100)}`
function StatsCard({ s, index }: { s: Stats; index: string }) {
  const part = s.index && s.index.trades < s.closed
  return (
    <section className="card mt-3" aria-label="Results">
      <h2 className="card-title">{s.closed} finished trade{s.closed === 1 ? '' : 's'}</h2>
      <p className="mt-1.5">{statsWords(s)}</p>
      <Facts items={[
        ['Won', `${s.wins} of ${s.closed}, ${Math.round(s.winPct)}%`], ['True share of wins, probably', `${Math.round(s.winRange[0])} to ${Math.round(s.winRange[1])}%`],
        ['Made, after charges', money(s.netPaise), tone(s.netPaise)], ['Average per trade', money(s.netPaise / s.closed), tone(s.netPaise)],
        s.index && [part ? `Your trades that can be compared (${s.index.trades})` : 'Your trades', money(s.index.netPaise), tone(s.index.netPaise)],
        s.index && [`The same money in ${index}`, money(s.index.indexPaise), tone(s.index.indexPaise)],
      ]} />
      <p className="note mt-3">{s.index ? `${index} is taken from the close of the day you bought to that of the day you sold, without charges.` : `They cannot be compared with ${index} yet: its prices do not cover these days.`} &ldquo;Probably&rdquo; means 95 times in 100. Tax is not counted.</p>
    </section>
  )
}
