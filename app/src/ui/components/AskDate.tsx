import { useId, useState } from 'react'
import { istDate } from '../../domain/time'
import { dateEntry } from '../../stores/holdings'
import { errText } from '../../stores/problems'

/** Asks when shares were bought, which imports leave out. `id` is the entry without a date. */
export function AskDate({ id, question }: { id: string; question: string }) {
  const uid = useId()
  const [date, setDate] = useState('')
  const [error, setError] = useState<string | null>(null)
  return (
    <form className="mt-3 rounded-xl bg-hint p-3 text-sm" onSubmit={e => { e.preventDefault(); dateEntry(id, date).then(setError, x => setError(errText(x))) }}>
      <label htmlFor={uid}>{question}</label>
      <div className="mt-2 flex gap-2"><input id={uid} className="field min-w-0 flex-1" type="date" required max={istDate(Date.now())} value={date} onChange={e => { setDate(e.target.value); setError(null) }} /><button className="btn">Save</button></div>
      {error && <p role="status" className="mt-1 text-down">Not saved: {error}</p>}
    </form>
  )
}
