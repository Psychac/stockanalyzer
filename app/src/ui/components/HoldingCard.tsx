import { useState } from 'react'
import type { Entry, Pool } from '../../../api/_lib/private/records'
import { worthOf, type Lot, type Position } from '../../domain/holdings'
import { ageOf, poolOf } from '../../domain/portfolio'
import { istDate } from '../../domain/time'
import { useConfig } from '../../stores/config'
import { removeEntry, setPool, useHoldings } from '../../stores/holdings'
import { errText } from '../../stores/problems'
import { dateMs, dateOnly, pct, price, rupees } from '../format'
import { Facts } from './bits'
import { Choice } from './parts'

const DID: Record<Entry['side'], string> = { buy: 'Bought', sell: 'Sold', held: 'Held', split: 'Split' }
const many = (n: number) => n.toLocaleString('en-IN')
const didWhat = (e: Entry) => (e.side === 'split' ? e.costPct ? `Demerger, ${e.costPct}% of the cost stays here` : (e.quantity === e.per ? 'Split or bonus, already counted' : `Split, ${many(e.quantity)} for every ${many(e.per ?? 1)}`) : e.source === 'bonus' ? `Bonus, ${many(e.quantity)} free` : `${DID[e.side]} ${many(e.quantity)}`)
export const POOLS: { key: Pool; label: string }[] = [{ key: 'long', label: 'Long-term' }, { key: 'swing', label: 'Swing' }]
export const missingWords = (short: number) => `${short.toLocaleString('en-IN')} more sold than bought. An entry is missing or wrong.`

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
          return <li key={l.id} className="py-2 text-small">{l.quantity.toLocaleString('en-IN')} bought {dateOnly(dateMs(l.date!))} at ₹{price(l.costPaise / 100 / l.quantity)}<span className="block text-small text-quiet">{age.daysLeft ? `Long-term from ${dateOnly(dateMs(age.from))}, in ${age.daysLeft} day${age.daysLeft === 1 ? '' : 's'}` : `Long-term since ${dateOnly(dateMs(age.from))}`}</span></li>
        })}
      </ul>
    </details>
  )
}

/** What you hold of a stock in one account: its figures, what it is for, and every entry. */
export function HoldingCard({ p, last, told }: { p: Position; last: number; /** Its figures stand above it already. */ told?: boolean }) {
  const [error, setError] = useState<string | null>(null)
  const pool = useHoldings(s => poolOf(s.pools, p.account, p.instrumentId))
  const [unsaved, setUnsaved] = useState<string | null>(null)
  const w = worthOf(p, last)
  const remove = (e: Entry) => {
    if (confirm(`Remove "${didWhat(e)}" from ${p.account}, on all your devices?`)) removeEntry(e.id).then(() => setError(null), x => setError(errText(x)))
  }
  return (
    <section className="card mt-3" aria-label={`Held in ${p.account}`}>
      <div className="flex items-baseline justify-between gap-3"><h3 className="font-semibold">{p.quantity ? `You have ${p.quantity.toLocaleString('en-IN')}` : 'Sold'}</h3><span className="shrink-0 text-small text-quiet">{p.account}</span></div>
      {p.short > 0 && <p className="mt-2 notice">{missingWords(p.short)}</p>}
      {p.quantity > 0 && !told && <Facts items={[['Average price', `₹${price(p.costPaise / 100 / p.quantity)}`], ['Paid', rupees(p.costPaise / 100)], ['Worth now', rupees(w.valuePaise / 100)], [w.gainPaise < 0 ? 'Loss' : 'Gain', `${rupees(Math.abs(w.gainPaise) / 100)}${w.gainPct === null ? '' : `, ${pct(w.gainPct)}`}`]]} />}
      {p.quantity > 0 && (
        <div className="mt-3">
          <Choice label="What it is for" value={pool} options={POOLS} onPick={k => void setPool(p.account, p.instrumentId, k).then(() => setUnsaved(null), x => setUnsaved(errText(x)))} />
          <p className="note mt-1.5">{pool === 'long' ? 'Counts towards your limits for one company and one sector.' : 'A trade: left out of your limits for one company and one sector.'} Tax goes by the dates, not by this.</p>
          {unsaved && <p role="status" className="text-small font-semibold text-ink">Not saved: {unsaved}</p>}
        </div>
      )}
      <Lots lots={p.lots} />
      <details className="mt-1.5">
        <summary className="btn-text list-none">Entries</summary>
        <ul className="divide-y divide-line">
          {p.entries.map(e => (
            <li key={e.id} className="flex min-h-12 items-center gap-3 text-small">
              <span className="min-w-0 flex-1">{didWhat(e)}{e.side !== 'split' && e.source !== 'bonus' && ` at ₹${price(e.amountPaise / 100 / e.quantity)}`}<span className="block text-small text-quiet">{e.date ? dateOnly(dateMs(e.date)) : 'Date not known'}</span></span>
              <button className="btn-text" onClick={() => remove(e)}>Remove</button>
            </li>
          ))}
        </ul>
        {error && <p role="status" className="text-small font-semibold text-ink">Not removed: {error}</p>}
      </details>
    </section>
  )
}
