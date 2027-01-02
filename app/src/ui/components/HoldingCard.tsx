import { useState } from 'react'
import type { Entry, Pool } from '../../../api/_lib/private/records'
import { worthOf, type Lot, type Position } from '../../domain/holdings'
import { ageOf, poolOf } from '../../domain/portfolio'
import { istDate } from '../../domain/time'
import { useConfig } from '../../stores/config'
import { answerSplit, removeEntry, setPool, useHoldings } from '../../stores/holdings'
import { errText } from '../../stores/problems'
import { dateMs, dateOnly, pct, price, rupees, tone } from '../format'
import { trendWords } from '../../domain/weak'
import { splitOf, useTrends, useWeakRules } from '../hooks'
import { AskDate } from './AskDate'
import { Facts, Segmented } from './bits'
import { EntrySheet } from './EntrySheet'
import { SellSheet } from './SellSheet'
import { SplitNotice } from './SplitNotice'

const DID: Record<Entry['side'], string> = { buy: 'Bought', sell: 'Sold', held: 'Held', split: 'Split' }
const many = (n: number) => n.toLocaleString('en-IN')
const didWhat = (e: Entry) => (e.side === 'split' ? e.costPct ? `Demerger, ${e.costPct}% of the cost stays here` : (e.quantity === e.per ? 'Split or bonus, already counted' : `Split, ${many(e.quantity)} for every ${many(e.per ?? 1)}`) : e.source === 'bonus' ? `Bonus, ${many(e.quantity)} free` : `${DID[e.side]} ${many(e.quantity)}`)
export const POOLS: { key: Pool; label: string }[] = [{ key: 'long', label: 'Long-term' }, { key: 'swing', label: 'Swing' }]
export const missingWords = (short: number) => `${short.toLocaleString('en-IN')} more sold than bought. An entry is missing or wrong.`

/** On a stock's page: what you hold of it, and the way to enter more. */
export function HoldingCard({ id, name, last }: { id: string; name: string; last: number }) {
  const { positions, open } = useHoldings()
  const [adding, setAdding] = useState(false)
  const mine = positions.filter(p => p.instrumentId === id)
  if (!open && !mine.length) return null
  return (
    <>
      {mine.map(p => <Held key={p.account} p={p} last={last} />)}
      {mine.length > 0 && <LongTrend id={id} />}
      {open && <div className="mt-3"><button className="btn" onClick={() => setAdding(true)}>{mine.length ? 'Add a buy or sell' : 'I own this'}</button></div>}
      {adding && <EntrySheet stock={{ id, name }} onClose={() => setAdding(false)} />}
    </>
  )
}

/** How its price has done for long, when that says something. */
function LongTrend({ id }: { id: string }) {
  const trend = useTrends().find(t => t.id === id)?.trend
  const rules = useWeakRules()
  if (!trend || trend.state === 'fine') return null
  if (trend.state === 'short') return <p className="note mt-3 px-1.5">Too few days of prices to say whether it has been weak for long: {trend.needs} are needed.</p>
  if (trend.state === 'jump') return <p className="note mt-3 px-1.5">Not checked for a long fall: the price moved {pct(trend.pct, 0)} on {dateOnly(dateMs(trend.day))}, which may be a split or bonus.</p>
  if (trend.state === 'below') return <p className="note mt-3 px-1.5">It {trendWords(trend, rules)}.</p>
  return <section aria-label="Weak for a long time" className="mt-3 rounded-[18px] bg-hint px-[18px] py-3.5"><h2 className="font-semibold">Weak for a long time</h2><p className="mt-1 text-sm">It {trendWords(trend, rules)}. This looks at the price only: find out whether the business has become worse before you buy more.</p></section>
}

function Lots({ lots }: { lots: Lot[] }) {
  const months = useConfig(s => s.values.tax.longTermMonths)
  const dated = lots.filter(l => l.date)
  if (!dated.length) return null
  const today = istDate(Date.now())
  const long = dated.reduce((n, l) => n + (ageOf(l, today, months)!.daysLeft ? 0 : l.quantity), 0)
  return (
    <details className="mt-1.5">
      <summary className="btn-text list-none">{long ? `${long.toLocaleString('en-IN')} held over ${months} months` : `None held over ${months} months yet`}</summary>
      <ul className="divide-y divide-line">
        {dated.map(l => {
          const age = ageOf(l, today, months)!
          return <li key={l.id} className="py-2 text-sm">{l.quantity.toLocaleString('en-IN')} bought {dateOnly(dateMs(l.date!))} at ₹{price(l.costPaise / 100 / l.quantity)}<span className="block text-[13px] text-mute">{age.daysLeft ? `Long-term from ${dateOnly(dateMs(age.from))}, in ${age.daysLeft} day${age.daysLeft === 1 ? '' : 's'}` : `Long-term since ${dateOnly(dateMs(age.from))}`}</span></li>
        })}
      </ul>
    </details>
  )
}

function Held({ p, last }: { p: Position; last: number }) {
  const [error, setError] = useState<string | null>(null)
  const pool = useHoldings(s => poolOf(s.pools, p.account, p.instrumentId))
  const [unsaved, setUnsaved] = useState<string | null>(null)
  const [selling, setSelling] = useState(false)
  const w = worthOf(p, last)
  const due = splitOf(p)
  const remove = (e: Entry) => {
    if (confirm(`Remove "${didWhat(e)}" from ${p.account}, on all your devices?`)) removeEntry(e.id).then(() => setError(null), x => setError(errText(x)))
  }
  return (
    <section className="card mt-3" aria-label={`Held in ${p.account}`}>
      <div className="flex items-baseline justify-between gap-3"><h2 className="card-title">{p.quantity ? `You hold ${p.quantity.toLocaleString('en-IN')}` : 'Sold'}</h2><span className="shrink-0 text-[13px] text-mute">{p.account}</span></div>
      {due && <SplitNotice key={due.event.date} due={due} onAnswer={follow => answerSplit(p, due, follow)} />}
      {p.short > 0 && <p className="mt-2 rounded-xl bg-hint p-3 text-sm">{missingWords(p.short)}</p>}
      {p.quantity > 0 && <Facts items={[['Average price', `₹${price(p.costPaise / 100 / p.quantity)}`], ['Paid', rupees(p.costPaise / 100)], ['Worth now', rupees(w.valuePaise / 100)], [w.gainPaise < 0 ? 'Loss' : 'Gain', `${rupees(Math.abs(w.gainPaise) / 100)}${w.gainPct === null ? '' : `, ${pct(w.gainPct)}`}`, tone(w.gainPaise)]]} />}
      {p.quantity > 0 && <button className="btn mt-3" onClick={() => setSelling(true)}>What if I sell?</button>}
      {selling && p.quantity > 0 && <SellSheet p={p} last={last} onClose={() => setSelling(false)} />}
      {p.quantity > 0 && (
        <div className="mt-3">
          <Segmented label="What it is for" value={pool} options={POOLS} onPick={k => void setPool(p.account, p.instrumentId, k).then(() => setUnsaved(null), x => setUnsaved(errText(x)))} />
          <p className="note mt-1.5">{pool === 'long' ? 'Counts towards your limits for one company and one sector.' : 'A trade: left out of your limits for one company and one sector.'} Tax goes by the dates, not by this.</p>
          {unsaved && <p role="status" className="text-sm text-down">Not saved: {unsaved}</p>}
        </div>
      )}
      {p.lots.filter(l => !l.date).map(l => <AskDate key={l.id} id={l.id} question={`When did you buy ${l.quantity === 1 ? 'the share' : `the ${l.quantity.toLocaleString('en-IN')} shares`} without a date? If on several days, add each purchase below and remove this entry.`} />)}
      <Lots lots={p.lots} />
      <details className="mt-1.5">
        <summary className="btn-text list-none">Entries</summary>
        <ul className="divide-y divide-line">
          {p.entries.map(e => (
            <li key={e.id} className="flex min-h-12 items-center gap-3 text-sm">
              <span className="min-w-0 flex-1">{didWhat(e)}{e.side !== 'split' && e.source !== 'bonus' && ` at ₹${price(e.amountPaise / 100 / e.quantity)}`}<span className="block text-[13px] text-mute">{e.date ? dateOnly(dateMs(e.date)) : 'Date not known'}</span></span>
              <button className="btn-text text-down" onClick={() => remove(e)}>Remove</button>
            </li>
          ))}
        </ul>
        {error && <p role="status" className="text-sm text-down">Not removed: {error}</p>}
      </details>
    </section>
  )
}
