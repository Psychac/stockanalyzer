import type { IncomingMessage, ServerResponse } from 'node:http'
import { z } from 'zod'
import { hasCronSecret, hasSession } from './auth.js'
import { SOURCES } from './data/ingest.js'
import { readJson, sameOrigin, send } from './http.js'
import { JOBS, type Job } from './job.js'
import { privateDb, within } from './private/db.js'
import { latestOutput, listRuns, type JobRun } from './private/runs.js'
import { listSources, type SourceStatus } from './private/sources.js'
import { runJob, runNightly, type RunDeps, type RunReply } from './run.js'

/** Under Vercel's 300 s limit, with room to publish after the last piece of work. */
const BUDGET_MS = 240_000

export type JobInfo = Pick<Job, 'id' | 'label' | 'about' | 'actions'>
/** `problem`: why there is no history. Jobs can be run without it. */
export interface JobsReply { jobs: JobInfo[]; runs: JobRun[]; sources: (SourceStatus & { label: string })[]; problem?: string }

const request = z.strictObject({ job: z.string().max(50), params: z.record(z.string(), z.unknown()).default({}), resume: z.boolean().default(false) })

const codeOf = (r: RunReply) => (r.ok ? (r.state === 'failed' ? 502 : 200) : { unknown: 404, invalid: 400, busy: 409, limited: 429 }[r.reason])

/**
 * GET: the jobs, their latest runs and how each source is doing. POST `{job, params, resume}`: run one now; call again with `resume` while it answers
 * `more`. GET `?output=<job>`: what its last finished run made. All need the sign-in. GET `?nightly=1` is the cron, and needs its secret.
 */
export function jobsEndpoint(deps: RunDeps & { allowed?: (req: IncomingMessage) => boolean } = {}) {
  const { allowed = hasSession, open = privateDb, jobs = JOBS } = deps
  return async (req: IncomingMessage, res: ServerResponse) => {
    try {
      if (req.method === 'GET' && new URL(req.url ?? '', 'http://x').searchParams.has('nightly')) {
        if (!hasCronSecret(req)) return send(res, 401, { error: 'The nightly run needs the cron secret.' })
        const runs = await runNightly(BUDGET_MS, deps)
        // An error status makes a failing night show as failed in Vercel's own log too.
        return send(res, runs.some(r => (r.ok ? r.state === 'failed' : r.reason !== 'busy')) ? 502 : 200, { runs })
      }
      if (!allowed(req)) return send(res, 401, { error: 'Sign in first.' })
      if (!sameOrigin(req)) return send(res, 403, { error: 'Cross-origin requests are not allowed.' })
      const wanted = req.method === 'GET' && new URL(req.url ?? '', 'http://x').searchParams.get('output')
      if (wanted) {
        if (!jobs.get(wanted)) return send(res, 404, { error: 'There is no such job.' })
        try {
          const opening = open()
          if (!opening) return send(res, 503, { error: 'Results need the private database, which is not set up.' })
          return send(res, 200, { output: await within(opening.then(db => latestOutput(db, wanted)), 8000) })
        } catch { return send(res, 502, { error: 'The result could not be read. Try again.' }) }
      }
      if (req.method === 'GET') {
        const reply: JobsReply = { jobs: jobs.list.map(({ id, label, about, actions }) => ({ id, label, about, actions })), runs: [], sources: [] }
        try {
          const opening = open()
          if (opening) {
            const [runs, status] = await within(opening.then(db => Promise.all([listRuns(db), listSources(db)])), 5000)
            reply.runs = runs
            reply.sources = SOURCES.list.map(({ id, label }) => ({ okAt: null, day: null, error: null, errorAt: null, ...status.find(s => s.id === id), id, label }))
          }
          else reply.problem = 'The run history needs the private database, which is not set up.'
        } catch { reply.problem = 'The run history could not be read. Try again.' }
        return send(res, 200, reply)
      }
      if (req.method !== 'POST') return send(res, 405, { error: 'Use GET or POST.' })
      let body: unknown
      try { body = await readJson(req, 4096) } catch { return send(res, 400, { error: 'Invalid request body.' }) }
      const r = request.safeParse(body)
      if (!r.success) return send(res, 400, { error: 'Invalid request body.' })
      const reply = await runJob({ ...r.data, trigger: 'manual', budgetMs: BUDGET_MS }, deps)
      send(res, codeOf(reply), reply.ok ? reply : { ...reply, error: reply.why })
    } catch (e) {
      console.error('Jobs:', e instanceof Error ? e.message : String(e))
      send(res, 500, { error: 'The job could not be run.' })
    }
  }
}
