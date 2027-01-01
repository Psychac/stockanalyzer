import { create } from 'zustand'
import type { JobsReply } from '../../api/_lib/jobsEndpoint'
import { fetchJobs, postJob } from '../market/private'
import { errText } from './problems'

/** The jobs on the server, their history, the state of their sources, and the one started from this screen. */
interface JobsState extends JobsReply {
  loaded: boolean
  /** The job this device is running, call after call, until it is finished. */
  running: string | null
  message: { ok: boolean; text: string } | null
}
export const useJobs = create<JobsState>(() => ({ jobs: [], runs: [], sources: [], loaded: false, running: null, message: null }))
const set = useJobs.setState

/** One call covers about four minutes of work. A full rebuild takes two or three, the first run of the older prices about 20. */
const MAX_CALLS = 30

export async function loadJobs() {
  try { set({ problem: undefined, ...(await fetchJobs()), loaded: true }) } catch (e) { set({ problem: errText(e), loaded: true }) }
}

/** Run a job now, calling again for as long as it has work left. */
export async function runNow(job: string, params: Record<string, unknown>) {
  if (useJobs.getState().running) return
  set({ running: job, message: null })
  // The run is in the history as soon as it has begun; show it without waiting for the end.
  const soon = setTimeout(() => void loadJobs(), 1500)
  try {
    for (let i = 0; ; i++) {
      const r = await postJob(job, params, i > 0)
      if (!r.ok) { set({ message: { ok: false, text: r.why ?? r.error ?? 'The job could not be run.' } }); break }
      if (r.state !== 'more' || i === MAX_CALLS - 1) {
        const warnings = r.warnings?.length ? ` ${r.warnings.join('. ')}` : ''
        set({ message: { ok: r.state === 'done' && !warnings, text: `${r.state === 'failed' ? 'Failed: ' : ''}${r.summary}${r.state === 'more' ? ' Run it again to continue.' : ''}${warnings}` } })
        break
      }
    }
  } catch (e) { set({ message: { ok: false, text: errText(e) } }) }
  clearTimeout(soon)
  set({ running: null })
  await loadJobs()
}
