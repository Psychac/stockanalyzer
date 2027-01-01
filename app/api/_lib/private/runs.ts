import type { Client, Row } from '@libsql/client'
import type { JobResult, Trigger } from '../job.js'

/** The history of job runs. It is also what stops the same job from running twice at once. */
export type RunStatus = 'running' | 'paused' | 'done' | 'failed'
export interface JobRun {
  id: number
  job: string
  params: Record<string, unknown>
  trigger: Trigger
  /** `paused`: it ran out of time and goes on at the next call. */
  status: RunStatus
  progress: string
  startedAt: string
  finishedAt: string | null
  /** Why it failed, or what went wrong without stopping it. */
  error: string | null
}

/** Functions are killed at 300 s, so a run that has said nothing for longer than this is gone. */
export const LOST_MS = 330_000
const KEEP_DAYS = 180

const iso = (ms: number) => new Date(ms).toISOString()
const runOf = (r: Row): JobRun => ({
  id: Number(r.id), job: String(r.job), params: JSON.parse(String(r.params)) as Record<string, unknown>, trigger: String(r.trigger) as Trigger, status: String(r.status) as RunStatus,
  progress: String(r.progress), startedAt: String(r.started_at), finishedAt: r.finished_at === null ? null : String(r.finished_at), error: r.error === null ? null : String(r.error),
})

const sweep = (db: Client, now: number) => db.batch([
  { sql: "UPDATE job_runs SET status = 'failed', finished_at = touched_at, error = 'Stopped without finishing.' WHERE status = 'running' AND touched_at < ?", args: [iso(now - LOST_MS)] },
  { sql: 'DELETE FROM job_runs WHERE started_at < ?', args: [iso(now - KEEP_DAYS * 86_400_000)] },
], 'write')

export async function listRuns(db: Client, now = Date.now(), limit = 30): Promise<JobRun[]> {
  await sweep(db, now)
  return (await db.execute({ sql: 'SELECT * FROM job_runs ORDER BY id DESC LIMIT ?', args: [limit] })).rows.map(runOf)
}

export interface Started { id: number; params: Record<string, unknown>; resumed: boolean }

/** Begin a run, or go on with one that was paused. Null when the job is running already. */
export async function startRun(db: Client, r: { job: string; params: Record<string, unknown>; trigger: Trigger; resume: boolean }, now = Date.now()): Promise<Started | null> {
  await sweep(db, now)
  const { rows: [last] } = await db.execute({ sql: 'SELECT * FROM job_runs WHERE job = ? ORDER BY id DESC LIMIT 1', args: [r.job] })
  const params = JSON.stringify(r.params)
  if (last && last.status === 'paused') {
    // A plain run finishes what was left over. Asking for something else starts afresh.
    if (r.resume || params === '{}' || params === last.params) {
      const { rowsAffected } = await db.execute({ sql: "UPDATE job_runs SET status = 'running', touched_at = ? WHERE id = ? AND status = 'paused'", args: [iso(now), last.id] })
      return rowsAffected ? { id: Number(last.id), params: runOf(last).params, resumed: true } : null
    }
    await db.execute({ sql: "UPDATE job_runs SET status = 'failed', finished_at = touched_at, error = 'Replaced by a later run.' WHERE id = ? AND status = 'paused'", args: [last.id] })
  }
  const { rowsAffected, lastInsertRowid } = await db.execute({
    sql: `INSERT INTO job_runs (job, params, "trigger", status, progress, started_at, touched_at) SELECT ?, ?, ?, 'running', '', ?, ?
          WHERE NOT EXISTS (SELECT 1 FROM job_runs WHERE job = ? AND status = 'running')`,
    args: [r.job, params, r.trigger, iso(now), iso(now), r.job],
  })
  return rowsAffected ? { id: Number(lastInsertRowid), params: r.params, resumed: r.resume } : null
}

export const saveProgress = (db: Client, id: number, text: string, now = Date.now()) =>
  db.execute({ sql: "UPDATE job_runs SET progress = ?, touched_at = ? WHERE id = ? AND status = 'running'", args: [text, iso(now), id] })

export function finishRun(db: Client, id: number, r: JobResult, now = Date.now()) {
  const status: RunStatus = r.state === 'more' ? 'paused' : r.state
  const problems = [...(r.state === 'failed' ? [r.summary] : []), ...(r.warnings ?? [])].join(' · ')
  return db.execute({
    // A failed run keeps its last progress, which shows where it got to.
    sql: `UPDATE job_runs SET status = ?, ${r.state === 'failed' ? '' : 'progress = ?, '}error = ?, touched_at = ?, finished_at = ? WHERE id = ?`,
    args: [status, ...(r.state === 'failed' ? [] : [r.summary]), problems || null, iso(now), status === 'paused' ? null : iso(now), id],
  })
}

/** Results kept for each job. */
const KEEP_OUTPUTS = 10

export const saveOutput = (db: Client, run: number, job: string, done: boolean, output: unknown) => db.batch([
  { sql: 'INSERT INTO job_outputs (run_id, job, done, output) VALUES (?, ?, ?, ?) ON CONFLICT (run_id) DO UPDATE SET done = excluded.done, output = excluded.output', args: [run, job, done ? 1 : 0, JSON.stringify(output)] },
  { sql: 'DELETE FROM job_outputs WHERE job = ? AND run_id NOT IN (SELECT run_id FROM job_outputs WHERE job = ? ORDER BY run_id DESC LIMIT ?)', args: [job, job, KEEP_OUTPUTS] },
], 'write')

const outputOf = (rows: Row[]): unknown => (rows.length ? JSON.parse(String(rows[0].output)) : null)
/** What a run has made so far. */
export const runOutput = async (db: Client, run: number) => outputOf((await db.execute({ sql: 'SELECT output FROM job_outputs WHERE run_id = ?', args: [run] })).rows)
/** What the last finished run of a job made, or null. */
export const latestOutput = async (db: Client, job: string) => outputOf((await db.execute({ sql: 'SELECT output FROM job_outputs WHERE job = ? AND done = 1 ORDER BY run_id DESC LIMIT 1', args: [job] })).rows)
