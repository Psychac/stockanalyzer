import { useState } from 'react'
import type { Trade } from '../../../api/_lib/private/records'
import { resultOf, tradeAlert } from '../../domain/journal'
import { istDate } from '../../domain/time'
import { STRATEGIES } from '../../domain/trade'
import { company, say } from '../../domain/words'
import { answerTradeSplit, noteTrade, removeTrade, undoExit } from '../../stores/journal'
import { errText } from '../../stores/problems'
import { openMarketStock } from '../../stores/stocks'
import { dateMs, dateOnly, dayLong, pct, price, rupees, tone } from '../format'
import { heldSet, tradeSplitOf } from '../hooks'
import { Facts } from './bits'
import { SplitNotice } from './SplitNotice'
import { ExitSheet } from './TradeSheet'

const times = (r: number) => `${r < 0 ? '−' : '+'}${Math.abs(r).toFixed(1)} R`
const many = (n: number) => n.toLocaleString('en-IN')
const made = (paise: number) => `${paise < 0 ? 'Lost' : 'Made'} ${rupees(Math.abs(paise) / 100)}`

/** One trade: what it is at now or how it ended, and everything kept about it. `here`: shown on its stock's own page. */
export function TradeCard({ t, here }: { t: Trade; here?: boolean }) {
  const [selling, setSelling] = useState(false)
  const r = resultOf(t)
  const last = r.left ? heldSet(t.instrumentId)?.candles.at(-1) : undefined
  const paid = t.amountPaise / 100 / t.quantity
  const due = tradeSplitOf(t)
  // Until it follows the split, the stop is one for the old shares.
  const alert = last && !due && tradeAlert(t, last.c, istDate(last.t))
  const title = here ? (r.left ? 'Another open trade' : 'A trade') : company(t.name)
  return (
    <section className="card mt-3" aria-label={`Trade in ${company(t.name)}`}>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="card-title min-w-0">{here ? title : <button className="text-left" onClick={() => void openMarketStock(t.instrumentId)}>{title}</button>}</h3>
        <span className="shrink-0 text-small text-quiet">{t.account === 'paper' ? 'On paper' : 'Real money'}</span>
      </div>
      {r.closed ? (
        <p className="mt-1"><span className={`font-semibold ${tone(r.netPaise)}`}>{made(r.netPaise)}, {times(r.r!)}</span><span className="note block">{dateOnly(dateMs(t.opened))} to {dateOnly(dateMs(r.closed))}, after charges</span></p>
      ) : (
        <>
          <p className="mt-1">{many(r.left)} at {say(paid)}, get out below {say(t.stopPaise / 100)}.</p>
          <p className="note">{last ? <>{last.closed ? 'Closed at' : 'Now'} {say(last.c)}, <span className={tone(last.c - paid)}>{pct((last.c / paid - 1) * 100)}</span>, on {dayLong(last.t)}</> : 'No price yet'}</p>
          {due && <SplitNotice key={due.event.date} due={due} trade onAnswer={follow => answerTradeSplit(t.id, due, follow)} />}
          {alert === 'stop' && <p className="mt-2 rounded-xl bg-stop px-4 py-3 font-semibold text-on-stop">It is at or below your stop. Your plan says to sell.</p>}
          {alert === 'target' && <p className="mt-2 notice">It has reached your next target.</p>}
          {t.exits.length > 0 && <p className="note mt-1">{many(t.quantity - r.left)} sold so far: {made(r.netPaise).toLowerCase()} after charges.</p>}
          <div className="mt-3"><button className="btn" onClick={() => setSelling(true)}>I sold {t.exits.length ? 'more' : 'it'}</button></div>
        </>
      )}
      <details className="mt-1">
        <summary className="btn-text list-none">Details</summary>
        <TradeDetails t={t} />
      </details>
      {selling && <ExitSheet trade={t} onClose={() => setSelling(false)} />}
    </section>
  )
}

/** Everything kept about a trade, with its note, and the ways to correct it. */
export function TradeDetails({ t }: { t: Trade }) {
  const [note, setNote] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const paid = t.amountPaise / 100 / t.quantity
  const strategy = t.strategy && STRATEGIES.find(s => s.id === t.strategy!.id)
  const run = (work: Promise<string | null | void>) => { void work.then(x => setError(x ?? null), (e: unknown) => setError(errText(e))) }
  return (
    <>
        <Facts items={[
          ['Bought', `${many(t.quantity)} at ₹${price(paid)}`], ['On', dateOnly(dateMs(t.opened))], ['Stop', `₹${price(t.stopPaise / 100)}`], ['Risked, with charges (1 R)', rupees(t.riskPaise / 100)],
          ...t.targetsPaise.map((x, i) => [`Target ${i + 1}`, `₹${price(x / 100)}`] as const),
          ['Charges', rupees((t.chargesPaise + t.exits.reduce((n, x) => n + x.chargesPaise, 0)) / 100)], ['Strategy', t.strategy ? `${strategy?.name ?? t.strategy.id}, version ${t.strategy.version}` : 'Your own'],
        ]} />
        {t.splits?.some(s => s.get !== s.per) && <p className="note mt-2">In today&rsquo;s shares, after the split or bonus of {t.splits.filter(s => s.get !== s.per).map(s => dateOnly(dateMs(s.date))).join(' and ')}.</p>}
        {t.exits.length > 0 && <ul className="mt-3 text-small">{t.exits.map((x, i) => <li key={i} className="py-1">Sold {many(x.quantity)} at ₹{price(x.amountPaise / 100 / x.quantity)}<span className="text-quiet">, {dateOnly(dateMs(x.date))}</span></li>)}</ul>}
        <form className="mt-3" onSubmit={e => { e.preventDefault(); if (note !== null) run(noteTrade(t.id, note.trim()).then(x => { if (!x) setNote(null); return x })) }}>
          <label className="block"><span className="label">Note</span><textarea rows={2} maxLength={20_000} className="field mt-1 resize-y py-2" placeholder="What you learned" value={note ?? t.note} onChange={e => setNote(e.target.value)} /></label>
          {note !== null && note !== t.note && <button type="submit" className="btn mt-2">Save the note</button>}
        </form>
        <div className="flex flex-wrap gap-x-5">
          {t.exits.length > 0 && <button className="btn-text" onClick={() => { if (confirm('Take back the last sale?')) run(undoExit(t.id)) }}>Take back the last sale</button>}
          <button className="btn-text" onClick={() => { if (confirm(`Remove this trade in ${company(t.name)}, on all your devices?`)) run(removeTrade(t.id)) }}>Remove</button>
        </div>
      {error && <p role="status" className="text-small font-semibold text-ink">Not saved: {error}</p>}
    </>
  )
}
