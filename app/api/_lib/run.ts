import type { Client } from '@libsql/client'
import type { Config } from '../../src/config/schema.js'
import { JOBS, type Job, type JobResult, type Trigger } from './job.js'
import { configForJob } from './private/config.js'
import { privateDb, within } from './private/db.js'
import { finishRun, runOutput, saveOutput, saveProgress, startRun } from './private/runs.js'
import { saveSources } from './private/sources.js'
import type { Registry } from './registry.js'

/** Runs jobs and records them. A database that does not answer never stops a job: it then runs unrecorded, on the built-in config. */
export interface RunDeps {
  open?: () => Promise<Client> | null
  jobs?: Registry<Job>
  dbTimeoutMs?: number
}
export interface RunRequest { job: string; params?: unknown; trigger: Trigger; resume?: boolean; budgetMs: number }

export type RunReply =
  | ({ ok: true; job: string; run: number | null } & Omit<JobResult, 'output'>)
  | { ok: false; job: string; reason: 'unknown' | 'invalid' | 'busy' | 'limited'; why: string; retryAfterMs?: number }

const PROGRESS_EVERY_MS = 4000
const text = (e: unknown) => (e instanceof Error ? e.message : String(e))

export async function runJob(req: RunRequest, { open = privateDb, jobs = JOBS, dbTimeoutMs = 5000 }: RunDeps = {}): Promise<RunReply> {
  const no = (reason: 'unknown' | 'invalid' | 'busy' | 'limited', why: string, retryAfterMs?: number): RunReply => ({ ok: false, job: req.job, reason, why, retryAfterMs })
  const job = jobs.get(req.job)
  if (!job) return no('unknown', `There is no job "${req.job}".`)
  const asked = job.params.safeParse(req.params ?? {})
  if (!asked.success) return no('invalid', asked.error.issues[0].message)
  const resume = !!req.resume
  if (req.trigger === 'manual') {
    try {
      // Going on with a run is asked about as a plain run, which is let through while there is something left over.
      const refused = await job.refuse?.(resume ? {} : asked.data)
      if (refused) return no('limited', refused.why, refused.retryAfterMs)
    } catch { /* it cannot tell, so let the run itself say what is wrong */ }
  }

  const cfg = await configForJob(open, dbTimeoutMs)
  const warnings = cfg.problem ? [`Ran on the built-in config. ${cfg.problem}`] : []
  let db: Client | null = null
  let started = { id: null as number | null, params: asked.data, resumed: resume }
  try {
    const opening = open()
    db = opening && (await within(opening, dbTimeoutMs))
    if (db) {
      const s = await within(startRun(db, { job: job.id, params: asked.data, trigger: req.trigger, resume }), dbTimeoutMs)
      if (!s) return no('busy', `${job.label} is running already.`)
      started = s
    }
  } catch (e) {
    db = null
    warnings.push(`This run is not in the history. ${text(e)}`)
  }

  const record = async (f: (db: Client, id: number) => Promise<unknown>) => {
    if (!db || started.id === null) return
    try { await within(f(db, started.id), dbTimeoutMs) } catch (e) { console.warn('Job history:', text(e)) }
  }
  let saving: Promise<void> | null = null, savedAt = 0
  const progress = (t: string) => {
    if (saving || Date.now() - savedAt < PROGRESS_EVERY_MS) return
    savedAt = Date.now()
    saving = record((d, id) => saveProgress(d, id, t)).finally(() => { saving = null })
  }

  let before: unknown
  if (db && started.resumed && started.id !== null) try { before = await within(runOutput(db, started.id), dbTimeoutMs) } catch { /* it starts over */ }
  let result: JobResult
  try {
    result = await job.run(started.params, { config: cfg.config, version: cfg.version, before, trigger: req.trigger, resumed: started.resumed, budgetMs: req.budgetMs, progress })
  } catch (e) { result = { state: 'failed', summary: text(e) } }
  result = { ...result, warnings: [...warnings, ...(result.warnings ?? [])] }
  await saving
  const { sources, output, ...reply } = result
  if (output !== undefined && result.state !== 'failed') {
    // Kept before the run counts as finished, so a finished run always has its result.
    let kept = false
    await record(async (d, id) => { await saveOutput(d, id, job.id, result.state === 'done', output); kept = true })
    if (!kept) reply.warnings = [...(reply.warnings ?? []), 'The result could not be kept, as the private database did not take it']
  }
  await record((d, id) => finishRun(d, id, reply))
  if (sources?.length) await record(d => saveSources(d, sources))
  if (reply.state === 'failed' || reply.warnings?.length) console.warn(`Job ${job.id}: ${reply.state}.`, reply.summary, ...(reply.warnings ?? []))
  return { ok: true, job: job.id, run: started.id, ...reply, ...(sources && { sources }) }
}

/** Everything the config lists for the night, one after another, within one function call. A failing job does not stop the next. */
export async function runNightly(budgetMs: number, deps: RunDeps = {}, now: () => number = Date.now): Promise<RunReply[]> {
  const until = now() + budgetMs
  const { config }: { config: Config } = await configForJob(deps.open ?? privateDb, deps.dbTimeoutMs)
  const out: RunReply[] = []
  // With no time left a job stops at once as `paused`, so the history shows it and the next run picks it up.
  for (const job of config.jobs.nightly) out.push(await runJob({ job, trigger: 'schedule', budgetMs: Math.max(0, until - now()) }, deps))
  return out
}
