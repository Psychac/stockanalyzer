import { useState } from 'react'
import type { Entry } from '../../../api/_lib/private/records'
import { istDate } from '../../domain/time'
import { company } from '../../domain/words'
import { dateEntry, useHoldings } from '../../stores/holdings'
import { errText } from '../../stores/problems'
import { price } from '../format'
import { Field } from './parts'
import { Sheet } from './Sheet'

const undated = (e: Entry) => !e.date && e.side !== 'split'

/** Every purchase without a date, on one sheet: the quickest way to bring all of it into the comparison. What you leave empty stays as it is. */
export function DatesSheet({ onClose }: { onClose: () => void }) {
  const entries = useHoldings(s => s.entries)
  const [dates, setDates] = useState<Record<string, string>>({})
  const [wrong, setWrong] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const list = entries.filter(undated).sort((a, b) => b.amountPaise - a.amountPaise)
  const given = list.filter(e => dates[e.id])

  async function submit() {
    setBusy(true)
    const problems: Record<string, string> = {}
    for (const e of given) {
      try {
        const problem = await dateEntry(e.id, dates[e.id])
        if (problem) problems[e.id] = problem
      } catch (x) { problems[e.id] = errText(x) }
    }
    setWrong(problems)
    setBusy(false)
    if (!Object.keys(problems).length) onClose()
  }
  return (
    <Sheet title="When did you buy these?" onClose={onClose}>
      <form className="space-y-4 pt-1 pb-3" onSubmit={e => { e.preventDefault(); void submit() }}>
        <p className="text-quiet">Your broker&rsquo;s app shows it under each holding or in the order history. Give the ones you know now.</p>
        {list.map(e => (
          <div key={e.id}>
            <p className="font-semibold">{company(e.name)}</p>
            <Field label={`${e.quantity.toLocaleString('en-IN')} at ₹${price(e.amountPaise / 100 / e.quantity)}, ${e.account}`}>
              <input className="field" type="date" aria-label={`Day you bought ${company(e.name)}, ${e.account}`} max={istDate(Date.now())} value={dates[e.id] ?? ''} onChange={x => { setDates({ ...dates, [e.id]: x.target.value }); setWrong(w => Object.fromEntries(Object.entries(w).filter(([id]) => id !== e.id))) }} />
            </Field>
            {wrong[e.id] && <p role="status" className="mt-1 text-small font-semibold">Not saved: {wrong[e.id]}</p>}
          </div>
        ))}
        <p className="note">Bought on several days? Open the stock, add each purchase, and remove the entry without a date.</p>
        <button type="submit" className="btn btn-primary w-full" disabled={busy || !given.length}>{busy ? 'Saving…' : given.length > 1 ? `Save ${given.length} dates` : 'Save'}</button>
      </form>
    </Sheet>
  )
}
