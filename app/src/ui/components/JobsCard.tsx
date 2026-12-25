import { useEffect } from 'react'
import type { JobRun } from '../../../api/_lib/private/runs'
import { useAuth } from '../../market/auth'
import { loadJobs, runNow, useJobs } from '../../stores/jobs'
import { useConfig } from '../../stores/config'
import { dateTime } from '../format'
import { SignIn, SignOutButton } from './SignIn'
import { Skeleton } from './bits'

const POLL_MS = 5000
const TRIGGER = { schedule: 'nightly', manual: 'run by you', app: 'on opening the app' }
const STATUS: Record<JobRun['status'], [text: string, tone: string]> = {
  running: ['Running', 'text-accent'], paused: ['Unfinished', 'text-warn'], done: ['Done', 'text-up'], failed: ['Failed', 'text-down'],
}

function took(r: JobRun) {
  if (!r.finishedAt) return ''
  const s = Math.max(1, Math.round((Date.parse(r.finishedAt) - Date.parse(r.startedAt)) / 1000))
  return s < 60 ? ` · ${s} s` : ` · ${Math.round(s / 60)} min`
}

/** Every job on the server, with Run now and what happened before. A new job appears here by itself. */
export function JobsCard() {
  const auth = useAuth()
  const { jobs, runs, problem, loaded, running, message } = useJobs()
  const nightly = useConfig(s => s.values.jobs.nightly)
  // Development serves the jobs without a sign-in.
  const open = auth.signedIn || import.meta.env.DEV
  const working = running !== null || runs.some(r => r.status === 'running')

  useEffect(() => { if (open) void loadJobs() }, [open])
  useEffect(() => {
    if (!open || !working) return
    const t = setInterval(() => { if (document.visibilityState === 'visible') void loadJobs() }, POLL_MS)
    return () => clearInterval(t)
  }, [open, working])

  return (
    <section className="card space-y-4 p-5 lg:col-span-2">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="font-semibold">Jobs</h2><p className="text-xs text-mute">Work done on the server so the app only has to read the result. Which jobs run each night is in the config.</p></div>
        {auth.signedIn && <SignOutButton />}
      </div>
      {!open ? <SignIn why="Sign in to see and run jobs." /> : !loaded ? <Skeleton className="h-40" /> : (
        <>
          {jobs.map(j => (
            <div key={j.id} className="space-y-2">
              <div className="text-sm font-medium">{j.label} <span className="chip ml-1">{nightly.includes(j.id) ? 'every night' : 'by hand'}</span></div>
              <p className="text-xs text-mute">{j.about}</p>
              <div className="flex flex-wrap gap-2">
                {j.actions.map((a, i) => (
                  <button key={a.label} className={`btn ${i === 0 ? 'btn-primary' : a.confirm ? 'text-down' : ''}`} disabled={running !== null} onClick={() => { if (!a.confirm || confirm(a.confirm)) void runNow(j.id, a.params) }}>
                    {running === j.id && i === 0 ? 'Working…' : a.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
          {message && <p className={`text-xs ${message.ok ? 'text-up' : 'text-warn'}`} role="status">{message.text}{message.ok ? ' Reload the app to see new data.' : ''}</p>}
          <div>
            <h3 className="label mb-2">Latest runs</h3>
            {problem && <p className="text-xs text-warn">{problem}</p>}
            {!problem && runs.length === 0 && <p className="text-xs text-mute">No runs yet.</p>}
            <ul className="max-h-80 space-y-2 overflow-y-auto">
              {runs.map(r => (
                <li key={r.id} className="rounded-xl border border-line/80 p-2.5 text-xs">
                  <div className="flex flex-wrap justify-between gap-x-3">
                    <span><span className={`font-medium ${STATUS[r.status][1]}`}>{STATUS[r.status][0]}</span> · {jobs.find(j => j.id === r.job)?.label ?? r.job}</span>
                    <span className="text-mute">{dateTime(Date.parse(r.startedAt))} · {TRIGGER[r.trigger]}{took(r)}</span>
                  </div>
                  {r.progress && <p className="mt-1 text-mute">{r.progress}</p>}
                  {r.error && <p className={`mt-1 break-words ${r.status === 'failed' ? 'text-down' : 'text-warn'}`}>{r.error}</p>}
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </section>
  )
}
