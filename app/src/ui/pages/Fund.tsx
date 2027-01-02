import { useMemo, useState } from 'react'
import { followsOf, tradedADay } from '../../domain/funds'
import { worthOf } from '../../domain/holdings'
import { resultOf } from '../../domain/journal'
import { kindOf } from '../../domain/tax'
import type { CandleSet } from '../../domain/types'
import { company } from '../../domain/words'
import { indexStats } from '../../indices'
import { useConfig } from '../../stores/config'
import { answerSplit, useHoldings } from '../../stores/holdings'
import { useJournal } from '../../stores/journal'
import { isinFor } from '../../stores/market'
import { go } from '../../stores/nav'
import { AskDate } from '../components/AskDate'
import { Disclaimer, Facts, exchangeOf } from '../components/bits'
import { useCompared } from '../components/compared'
import { EntrySheet } from '../components/EntrySheet'
import { HoldingCard, missingWords } from '../components/HoldingCard'
import { FollowButton, Notes } from '../components/Notes'
import { Actions, ChartChoice, Do, PageBar, PagePrice, Part, Sentence, TOP } from '../components/page'
import { SellSheet } from '../components/SellSheet'
import { SplitNotice } from '../components/SplitNotice'
import { TradeCard } from '../components/TradeCard'
import { pct, perDay, price, rupees } from '../format'
import { splitOf, useFunds, useQuote } from '../hooks'
import { FUNDS, FundRow } from './Funds'

const SAME = 5
/** A fund is judged by what it follows, how easily it trades and what others like it did, not by the setups for companies. */
export function FundPage({ set }: { set: CandleSet }) {
  const { id, name: listed, symbol } = set.instrument
  const positions = useHoldings(s => s.positions), mayKeep = useHoldings(s => s.open)
  const trades = useJournal(s => s.trades)
  const cfg = useConfig(s => s.values.funds), tax = useConfig(s => s.values.tax)
  const { funds } = useFunds()
  const [every, setEvery] = useState(false)
  const [open, setOpen] = useState<'sell' | 'add' | null>(null)
  const mine = useMemo(() => positions.filter(p => p.instrumentId === id), [positions, id])
  const name = mine[0]?.name ?? listed
  const from = mine.filter(p => p.quantity > 0), short = mine.find(p => p.short > 0)
  const compared = useCompared(set, name, from.length ? mine : undefined)
  const q = useQuote(set)
  const stats = indexStats(set.candles)
  const traded = tradedADay(set.candles)
  const follows = followsOf({ sym: symbol, name: listed }, cfg)
  const same = follows ? funds.filter(f => f.follows?.name === follows.name && f.id !== id).sort((a, b) => b.traded - a.traded) : []
  const taxed = { equity: `Like shares, long-term after ${tax.longTermMonths} months`, other: `Like gold, long-term after ${tax.longTermMonths} months`, debt: 'As income, however long you hold it' }[kindOf({ instrumentId: id, name: listed, isin: isinFor(id) }, tax)]
  const thinly = traded !== null && traded < cfg.thinTurnover
  const splits = mine.flatMap(p => { const due = splitOf(p); return due ? [{ p, due }] : [] })
  const quantity = from.reduce((n, p) => n + p.quantity, 0), cost = from.reduce((n, p) => n + p.costPaise, 0), value = from.reduce((n, p) => n + worthOf(p, q.last).valuePaise, 0)
  const better = same.some(f => f.traded > (traded ?? 0))
  const order = short ? { head: 'Correct your entries first.', why: missingWords(short.short) }
    : splits.length ? { head: 'Confirm the split or bonus first.', why: 'Until then the number of units may be wrong.' }
    : from.length ? { head: 'Hold. Nothing to do.', why: thinly ? 'It hardly trades, so when you sell, use a limit order.' : null }
    : thinly ? { head: better ? 'Take one that trades more.' : 'Buy it only with a limit order.', why: `Only about ${perDay(traded!)} a day is traded. You may pay more than it is worth, or get less when you sell.${better ? ' Others that follow the same are below.' : ''}` }
    : { head: 'Check its worth before you buy.', why: 'Compare the price with the fund\u2019s own value (iNAV) on its website. Paying above it is a loss from the first day.' }
  return (
    <>
      <section className={TOP}>
        <PageBar id={id} name={company(name)} />
        <PagePrice value={price(q.last)} change={q.changePct} when={q.when} late={q.late} />
        <Sentence>{from.length ? compared.sentence : follows ? `An ETF that follows ${follows.name}.` : 'An ETF. Its name does not say what it follows.'}</Sentence>
        {compared.chart}
        <ChartChoice id={id} kind="fund" views={[{ key: 'index', label: 'Nifty' }]} />
      </section>
      {mine.flatMap(p => p.lots.filter(l => !l.date).map(l => <AskDate key={l.id} id={l.id} question={`When did you buy the ${l.quantity.toLocaleString('en-IN')} in ${p.account} without a date?`} />))}
      <Do order={order} />
      {splits.map(({ p, due }) => <SplitNotice key={p.account + due.event.date} due={due} onAnswer={follow => answerSplit(p, due, follow)} />)}
      {follows?.kind === 'metal' && <button className="btn mt-3" onClick={() => go('mine', 'metals')}>Gold and silver this week</button>}
      {same.length > 0 && (
        <Part title={`Others that follow ${follows!.name}`}>
          <ul>{(every ? same : same.slice(0, SAME)).map(f => <FundRow key={f.id} f={f} />)}</ul>
          {same.length > SAME && <button className="btn-text" onClick={() => setEvery(!every)}>{every ? 'Fewer' : `All ${same.length}`}</button>}
          <p className="note mt-1.5">Two funds on the very same index should return nearly the same. If one returned less, it usually costs more or follows less closely. These are put together by name, so some may be on slightly different indices.</p>
        </Part>
      )}
      <Part title="Numbers">
        <Facts items={[
          from.length > 0 && ['You have', `${quantity.toLocaleString('en-IN')}, ${rupees(value / 100)}`],
          from.length > 0 && [value < cost ? 'Loss' : 'Gain', `${rupees(Math.abs(value - cost) / 100)}${cost > 0 ? `, ${pct((value / cost - 1) * 100, 1)}` : ''}`],
          from.length > 0 && follows ? ['Follows', follows.name] : null,
          ['Traded a day, last month', traded === null ? 'Not known' : perDay(traded)], ['Taxed', taxed],
          ...(stats ? [
            ...stats.returns.map(r => [r.label, r.pct === null ? 'Not enough history' : pct(r.pct)] as const),
            [`From the high of ${Math.min(252, stats.bars)} days`, pct(stats.fromHighPct)] as const,
            ['200-day average', stats.sma200 === null ? 'Not enough history' : `₹${price(stats.sma200)}, ${stats.last > stats.sma200 ? 'above' : 'below'}`] as const,
          ] : []),
          ['Listed as', `${exchangeOf(id)}: ${symbol}`],
        ]} />
        <p className="note mt-3">Returns are of the price only, without dividends. The app does not know the iNAV, the yearly cost, or how closely the fund follows. The fund&rsquo;s website has all three.</p>
        {mine.map(p => <HoldingCard key={p.account} p={p} last={q.last} told={from.length === 1} />)}
      </Part>
      {trades.filter(t => t.instrumentId === id && resultOf(t).left > 0).map(t => <TradeCard key={t.id} t={t} here />)}
      <button className="btn-text mt-3" onClick={() => go('market', FUNDS)}>All ETFs</button>
      <Notes id={id} offer={from.length > 0} />
      <Disclaimer />
      <Actions>
        {from.length > 0 ? <button className="btn" onClick={() => setOpen('sell')}>What if I sell?</button> : <FollowButton id={id} />}
        {mayKeep && <button className="btn" onClick={() => setOpen('add')}>{mine.length ? 'Add a buy or sell' : 'I own this'}</button>}
      </Actions>
      {open === 'sell' && <SellSheet from={from} last={q.last} onClose={() => setOpen(null)} />}
      {open === 'add' && <EntrySheet stock={{ id, name }} onClose={() => setOpen(null)} />}
    </>
  )
}
