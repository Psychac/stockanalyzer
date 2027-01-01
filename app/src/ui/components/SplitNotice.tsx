import { useState } from 'react'
import { eventWords } from '../../domain/events'
import type { Due } from '../../domain/ownSplits'
import { errText } from '../../stores/problems'
import { dateMs, dateOnly } from '../format'

const many = (n: number) => n.toLocaleString('en-IN')

/** A split or bonus that a holding or trade does not follow yet. `onAnswer` gives what is wrong, or null when it was saved. */
export function SplitNotice({ due: { event, was, now }, trade, onAnswer }: { due: Due; trade?: boolean; onAnswer: (follow: boolean) => Promise<string | null> }) {
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const answer = (follow: boolean) => { setBusy(true); void onAnswer(follow).then(setError, (e: unknown) => setError(errText(e))).finally(() => setBusy(false)) }
  return (
    <div className="mt-2 rounded-xl bg-hint p-3 text-sm">
      <p className="font-semibold">{eventWords(event, dateOnly(dateMs(event.date)))}</p>
      {now === null
        ? <p className="mt-1">{trade ? 'Your number of shares and your stop may have changed. Compare them with your broker.' : 'You may have more or fewer shares now, so compare with your broker. If you got extra shares, add them below as bought that day at a price of 0.'}</p>
        : <p className="mt-1">Your {many(was)} share{was === 1 ? '' : 's'} from before became {many(now)}, but {trade ? 'this trade' : 'this holding'} still has the old number, so the gain or loss shown is wrong. {trade ? 'The stop and targets change with it.' : 'What you paid stays the same.'}</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        {now !== null && <button className="btn" disabled={busy} onClick={() => answer(true)}>Change to {many(now)}</button>}
        <button className="btn" disabled={busy} onClick={() => answer(false)}>{now === null ? 'My numbers are right' : 'Already counted'}</button>
      </div>
      {error && <p role="status" className="mt-1 text-down">Not saved: {error}</p>}
    </div>
  )
}
