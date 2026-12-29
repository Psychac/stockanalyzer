import { useEffect, useId, useState } from 'react'
import type { JobInfo } from '../../../api/_lib/jobsEndpoint'
import type { JobRun } from '../../../api/_lib/private/runs'
import { useAuth } from '../../market/auth'
import { loadJobs, runNow, useJobs } from '../../stores/jobs'
import { saveSection, useConfig } from '../../stores/config'
import { dateTime, daysAgo } from '../format'
import { SignIn } from './SignIn'
import { Skeleton } from './bits'

const POLL_MS = 5000
const TRIGGER = { schedule: 'nightly', manual: 'run by you', app: 'on opening the app' }
const STATUS: Record<JobRun['status'], [text: string, tone: string]> = {
  running: ['Running', 'text-ink'], paused: ['Unfinished', 'text-warn'], done: ['Done', 'text-up'], failed: ['Failed', 'text-down'],
}

function took(r: JobRun) {
  if (!r.finishedAt) return ''
  const s = Math.max(1, Math.round((Date.parse(r.finishedAt) - Date.parse(r.startedAt)) / 1000))
  return s < 60 ? ` · ${s} s` : ` · ${Math.round(s / 60)} min`
}

/** An action that needs a day first. */
function DayAction({ job, action: { label, params, date }, busy }: { job: string; action: JobInfo['actions'][number]; busy: boolean }) {
  const [day, setDay] = useState('')
  const about = useId()
  if (!date) return null
  return (
    <form className="inset space-y-2" onSubmit={e => { e.preventDefault(); void runNow(job, { ...params, [date.param]: day }) }}>
      <p id={about} className="note">{date.about}</p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="block min-w-40 flex-1">
          <span className="label">From</span>
          <input className="field mt-1" type="date" required min={daysAgo(date.daysBack)} max={daysAgo(0)} aria-describedby={about} value={day} onChange={e => setDay(e.target.value)} />
        </label>
        <button className="btn bg-panel" disabled={busy || !day}>{label}</button>
      </div>
    </form>
  )
}

/** Every job on the server, with Run now and what happened before. A new job appears here by itself. */
export function JobsCard() {
  const auth = useAuth()
  const { jobs, runs, problem, loaded, running, message } = useJobs()
  const nightly = useConfig(s => s.values.jobs.nightly)
  const shared = useConfig(s => s.shared)
  const [saving, setSaving] = useState(false)
  const [notSaved, setNotSaved] = useState<string | null>(null)
  // Development serves the jobs without a sign-in.
  const open = auth.signedIn || import.meta.env.DEV
  const working = running !== null || runs.some(r => r.status === 'running')

  async function setNightly(id: string, on: boolean) {
    setSaving(true)
    // In the order the server lists them, which is the order they depend on each other.
    setNotSaved(await saveSection('jobs', { nightly: jobs.map(j => j.id).filter(x => (x === id ? on : nightly.includes(x))) }))
    setSaving(false)
  }

  useEffect(() => { if (open) void loadJobs() }, [open])
  useEffect(() => {
    if (!open || !working) return
    const t = setInterval(() => { if (document.visibilityState === 'visible') void loadJobs() }, POLL_MS)
    return () => clearInterval(t)
  }, [open, working])

  return (
    <section className="card mt-3 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="card-title">Jobs</h2><p className="text-[13px] text-mute">Work done on the server so the app only has to read the result.</p></div>
      </div>
      {!open ? <SignIn why="Sign in to see and run jobs." /> : !loaded ? <Skeleton className="h-40" /> : (
        <>
          {jobs.map(j => (
            <div key={j.id} className="space-y-2">
              <h3 className="font-semibold">{j.label}</h3>
              <p className="text-[13px] text-mute">{j.about}</p>
              <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" className="size-5 accent-ink" disabled={!shared || saving} checked={nightly.includes(j.id)} onChange={e => void setNightly(j.id, e.target.checked)} />Run every night</label>
              <div className="flex flex-wrap gap-2">
                {j.actions.map((a, i) => !a.date && (
                  <button key={a.label} className={`btn ${i === 0 ? 'btn-primary' : a.confirm ? 'text-down' : ''}`} disabled={running !== null} onClick={() => { if (!a.confirm || confirm(a.confirm)) void runNow(j.id, a.params) }}>
                    {running === j.id && i === 0 ? 'Working…' : a.label}
                  </button>
                ))}
              </div>
              {j.actions.map(a => a.date && <DayAction key={a.label} job={j.id} action={a} busy={running !== null} />)}
            </div>
          ))}
          {notSaved && <p className="text-[13px] text-down" role="status">Not saved: {notSaved}</p>}
          {message && <p className={`text-[13px] ${message.ok ? 'text-up' : 'text-warn'}`} role="status">{message.text}{message.ok ? ' Reload the app to see new data.' : ''}</p>}
          <div>
            <h3 className="label mb-2">Latest runs</h3>
            {problem && <p className="text-[13px] text-warn">{problem}</p>}
            {!problem && runs.length === 0 && <p className="text-[13px] text-mute">No runs yet.</p>}
            <ul className="max-h-80 space-y-2 overflow-y-auto">
              {runs.map(r => (
                <li key={r.id} className="inset text-[13px]">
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
