import { useAuth } from '../../market/auth'
import { useJobs } from '../../stores/jobs'
import { dateMs, dateTime, dayLong } from '../format'
import { Skeleton } from './parts'

const time = (iso: string) => dateTime(Date.parse(iso))

/** When each source last worked, and what is wrong with it if it does not. The jobs card below loads it. */
export function SourcesCard() {
  const auth = useAuth()
  const { sources, loaded } = useJobs()
  if (!auth.signedIn && !import.meta.env.DEV) return null
  if (loaded && !sources.length) return null
  return (
    <section className="card mt-3 space-y-3">
      <div><h2 className="card-title">Sources</h2><p className="note mt-1">Where the server gets its data, and when each last worked.</p></div>
      {!loaded ? <Skeleton className="h-64" /> : (
        <ul className="divide-y divide-line">
          {sources.map(s => {
            const [state, tone] = s.error ? (s.okAt === s.errorAt ? ['Worked in part', 'text-ink'] : ['Not working', 'text-behind']) : s.okAt ? ['Working', 'text-ahead'] : ['Not known yet', 'text-quiet']
            return (
              <li key={s.id} className="py-3 text-small first:pt-0 last:pb-0">
                <div className="flex justify-between gap-3"><span className="font-semibold">{s.label}</span><span className={`shrink-0 font-semibold ${tone}`}>{state}</span></div>
                <p className="note mt-0.5">{s.okAt ? `Last worked ${time(s.okAt)}${s.day ? `, with data up to ${dayLong(dateMs(s.day))}` : ''}.` : s.error ? 'Has not worked yet.' : 'It shows here after the next run.'}</p>
                {s.error && s.errorAt && <p className={`mt-0.5 text-small break-words ${tone}`}>{time(s.errorAt)}: {s.error}</p>}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
