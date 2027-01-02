import { useState } from 'react'
import { CALENDAR_UNTIL, upcomingDays } from '../../domain/calendar'
import { dateMs, dateOnly, dayLong, daysAgo } from '../format'

const FIRST = 5
const KIND = { closed: 'Closed', open: 'Open, usual hours', short: 'Open for about an hour' }

/** The days on which the market is closed, or open when it would not be. */
export function CalendarCard() {
  const [all, setAll] = useState(false)
  const today = daysAgo(0)
  const days = upcomingDays(today)
  const ended = CALENDAR_UNTIL < today
  return (
    <section className="card mt-3 space-y-3">
      <div>
        <h2 className="card-title">Market holidays</h2>
        <p className={`mt-1 ${ended ? 'text-small text-ink' : 'note'}`}>{ended ? `The list ended on ${dateOnly(dateMs(CALENDAR_UNTIL))}. Until it is updated, every weekday counts as a trading day.` : `NSE and BSE, weekends left out. The list goes up to ${dateOnly(dateMs(CALENDAR_UNTIL))}.`}</p>
      </div>
      {days.length > 0 && (
        <ul className="divide-y divide-line">
          {(all ? days : days.slice(0, FIRST)).map(d => (
            <li key={d.date} className="flex items-baseline justify-between gap-3 py-2.5 text-small">
              <span className="min-w-0"><span className="block font-semibold">{d.name}</span><span className="note">{KIND[d.kind]}</span></span>
              <span className="shrink-0 text-quiet">{dayLong(dateMs(d.date))}{d.date.slice(0, 4) !== today.slice(0, 4) && ` ${d.date.slice(0, 4)}`}</span>
            </li>
          ))}
        </ul>
      )}
      {days.length > FIRST && <button className="btn-text" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${days.length}`}</button>}
    </section>
  )
}
