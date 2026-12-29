import { useState } from 'react'
import type { Entry } from '../../../api/_lib/private/records'
import { worthOf, type Position } from '../../domain/holdings'
import { removeEntry, useHoldings } from '../../stores/holdings'
import { errText } from '../../stores/problems'
import { dateMs, dateOnly, pct, price, rupees, tone } from '../format'
import { Facts } from './bits'
import { EntrySheet } from './EntrySheet'

const DID: Record<Entry['side'], string> = { buy: 'Bought', sell: 'Sold', held: 'Held' }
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
      {open && <div className="mt-3"><button className="btn" onClick={() => setAdding(true)}>{mine.length ? 'Add a buy or sell' : 'I own this'}</button></div>}
      {adding && <EntrySheet stock={{ id, name }} onClose={() => setAdding(false)} />}
    </>
  )
}

function Held({ p, last }: { p: Position; last: number }) {
  const [error, setError] = useState<string | null>(null)
  const w = worthOf(p, last)
  const remove = (e: Entry) => {
    if (confirm(`Remove "${DID[e.side]} ${e.quantity.toLocaleString('en-IN')}" from ${p.account}, on all your devices?`)) removeEntry(e.id).then(() => setError(null), x => setError(errText(x)))
  }
  return (
    <section className="card mt-3" aria-label={`Held in ${p.account}`}>
      <div className="flex items-baseline justify-between gap-3"><h2 className="card-title">{p.quantity ? `You hold ${p.quantity.toLocaleString('en-IN')}` : 'Sold'}</h2><span className="shrink-0 text-[13px] text-mute">{p.account}</span></div>
      {p.short > 0 && <p className="mt-2 rounded-xl bg-hint p-3 text-sm">{missingWords(p.short)}</p>}
      {p.quantity > 0 && <Facts items={[['Average price', `₹${price(p.costPaise / 100 / p.quantity)}`], ['Paid', rupees(p.costPaise / 100)], ['Worth now', rupees(w.valuePaise / 100)], [w.gainPaise < 0 ? 'Loss' : 'Gain', `${rupees(Math.abs(w.gainPaise) / 100)}${w.gainPct === null ? '' : `, ${pct(w.gainPct)}`}`, tone(w.gainPaise)]]} />}
      <details className="mt-1.5">
        <summary className="btn-text list-none">Entries</summary>
        <ul className="divide-y divide-line">
          {p.entries.map(e => (
            <li key={e.id} className="flex min-h-12 items-center gap-3 text-sm">
              <span className="min-w-0 flex-1">{DID[e.side]} {e.quantity.toLocaleString('en-IN')} at ₹{price(e.amountPaise / 100 / e.quantity)}<span className="block text-[13px] text-mute">{e.date ? dateOnly(dateMs(e.date)) : 'Date not known'}</span></span>
              <button className="btn-text text-down" onClick={() => remove(e)}>Remove</button>
            </li>
          ))}
        </ul>
        {error && <p role="status" className="text-sm text-down">Not removed: {error}</p>}
      </details>
    </section>
  )
}
