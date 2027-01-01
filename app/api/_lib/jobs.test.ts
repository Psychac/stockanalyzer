import { Readable } from 'node:stream'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Client } from '@libsql/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { JOBS, type Job, type JobContext, type JobResult } from './job'
import { jobsEndpoint } from './jobsEndpoint'
import { openDb } from './private/db'
import { saveConfig } from './private/config'
import { LOST_MS, latestOutput, listRuns, startRun } from './private/runs'
import { listSources } from './private/sources'
import { registry } from './registry'
import { runJob, runNightly } from './run'

let db: Client
const open = () => Promise.resolve(db)
let seen: { params: unknown; ctx: JobContext }[]
let answer: () => Promise<JobResult>
/** A job as one entry, the way a new module adds one. */
const dummy: Job = {
  id: 'dummy', label: 'Dummy', about: '', params: z.strictObject({ all: z.boolean().optional() }), actions: [{ label: 'Go', params: {} }],
  run: async (params, ctx) => { seen.push({ params, ctx }); return answer() },
}
const jobs = registry<Job>('job', [dummy])
const deps = { open, jobs, dbTimeoutMs: 200 }
const go = (over = {}) => runJob({ job: 'dummy', trigger: 'manual', budgetMs: 1000, ...over }, deps)
const last = async () => (await listRuns(db))[0]

beforeEach(async () => {
  db = await openDb(':memory:')
  seen = []
  answer = async () => ({ state: 'done', summary: 'All good.' })
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
})
afterEach(() => { db.close(); vi.restoreAllMocks() })

describe('running a job', () => {
  it('records what ran, how, and how it ended', async () => {
    expect(await go({ params: { all: true } })).toMatchObject({ ok: true, run: 1, state: 'done' })
    expect(await last()).toMatchObject({ job: 'dummy', params: { all: true }, trigger: 'manual', status: 'done', progress: 'All good.', error: null })
    answer = async () => { throw new Error('exchange is down') }
    expect(await go()).toMatchObject({ ok: true, state: 'failed', summary: 'exchange is down' })
    expect(await last()).toMatchObject({ status: 'failed', error: 'exchange is down' })
    answer = async () => ({ state: 'done', summary: 'ok', warnings: ['one file missing'] })
    await go()
    expect(await last()).toMatchObject({ status: 'done', error: 'one file missing' })
  })
  it('keeps when each source last worked, and its last problem until it works again', async () => {
    const run = async (sources: JobResult['sources']) => { answer = async () => ({ state: 'done', summary: 'ok', sources }); await go(); return (await listSources(db))[0] }
    const first = await run([{ id: 'nse', day: '2026-10-27' }])
    expect(first).toEqual({ id: 'nse', okAt: expect.any(String), day: '2026-10-27', error: null, errorAt: null })
    const failed = await run([{ id: 'nse', error: 'HTTP 503' }])
    expect(failed).toEqual({ ...first, error: 'HTTP 503', errorAt: expect.any(String) })
    const partly = await run([{ id: 'nse', day: '2026-10-28', error: 'one missing' }])
    expect(partly.okAt).toBe(partly.errorAt)
    expect(await run([{ id: 'nse', day: '2026-10-01' }])).toMatchObject({ day: '2026-10-28', error: null, errorAt: null })
    expect(await run([])).toMatchObject({ day: '2026-10-28' })
  })
  it('goes on with an unfinished run in the same row, keeping its parameters', async () => {
    answer = async () => ({ state: 'more', summary: 'Half way.' })
    await go({ params: { all: true } })
    expect(await last()).toMatchObject({ status: 'paused', finishedAt: null })
    answer = async () => ({ state: 'done', summary: 'Whole way.' })
    await go({ trigger: 'schedule' }) // the nightly run finishes what was left
    expect(seen[1]).toMatchObject({ params: { all: true }, ctx: { resumed: true } })
    expect(await listRuns(db)).toMatchObject([{ status: 'done', progress: 'Whole way.', trigger: 'manual' }])
  })
  it('keeps what a run made, hands it back when the run goes on, and leaves it out of the answer', async () => {
    answer = async () => ({ state: 'more', summary: 'Half way.', output: { parts: 1 } })
    expect(await go()).not.toHaveProperty('output')
    expect(await latestOutput(db, 'dummy')).toBeNull() // not finished
    answer = async () => ({ state: 'done', summary: 'ok', output: { parts: 2 } })
    await go()
    expect(seen.map(s => s.ctx.before)).toEqual([undefined, { parts: 1 }])
    expect(await latestOutput(db, 'dummy')).toEqual({ parts: 2 })
    // A failed run and another run's half do not replace it, and a new run starts without it.
    answer = async () => ({ state: 'failed', summary: 'no', output: { parts: 3 } })
    await go()
    answer = async () => ({ state: 'more', summary: 'Half way.', output: { parts: 4 } })
    await go()
    expect(seen.slice(2).map(s => s.ctx.before)).toEqual([undefined, undefined])
    expect(await latestOutput(db, 'dummy')).toEqual({ parts: 2 })
  })
  it('keeps the last ten results, and says when one could not be kept', async () => {
    for (let i = 1; i <= 12; i++) { answer = async () => ({ state: 'done', summary: 'ok', output: i }); await go() }
    expect((await db.execute('SELECT output FROM job_outputs ORDER BY run_id')).rows.map(r => Number(r.output))).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
    await db.execute('DROP TABLE job_outputs')
    expect(await go()).toMatchObject({ state: 'done', warnings: [expect.stringContaining('could not be kept')] })
  })
  it('starts afresh when something else is asked for', async () => {
    answer = async () => ({ state: 'more', summary: 'Half way.' })
    await go()
    await go({ params: { all: true } })
    expect(seen[1].ctx.resumed).toBe(false)
    expect((await listRuns(db)).map(r => r.status)).toEqual(['paused', 'failed'])
  })
  it('never runs twice at once, but does not wait for a run whose function was killed', async () => {
    let finish!: () => void
    answer = () => new Promise(r => { finish = () => r({ state: 'done', summary: 'slow' }) })
    const slow = go()
    await vi.waitFor(() => expect(seen).toHaveLength(1))
    expect(await go()).toMatchObject({ ok: false, reason: 'busy' })
    finish()
    await slow
    await startRun(db, { job: 'dummy', params: {}, trigger: 'schedule', resume: false }, Date.now() - LOST_MS - 1000)
    answer = async () => ({ state: 'done', summary: 'ok' })
    expect(await go()).toMatchObject({ ok: true })
    expect((await listRuns(db)).map(r => r.error)).toEqual([null, 'Stopped without finishing.', null])
  })
  it('saves progress while it works', async () => {
    let finish!: () => void
    dummy.run = async (_p, ctx) => { ctx.progress('Day 1'); ctx.progress('Day 2'); await new Promise<void>(r => { finish = r }); return { state: 'done', summary: 'ok' } }
    const run = go()
    await vi.waitFor(async () => expect(await last()).toMatchObject({ status: 'running', progress: 'Day 1' })) // Day 2 came too soon after
    finish()
    await run
    dummy.run = async (params, ctx) => { seen.push({ params, ctx }); return answer() }
  })
  it('runs without a history when the database is missing, fails or hangs, and says so', async () => {
    for (const bad of [() => null, () => Promise.reject(new Error('refused')), () => new Promise<Client>(() => undefined)]) {
      const r = await runJob({ job: 'dummy', trigger: 'schedule', budgetMs: 1000 }, { ...deps, open: bad, dbTimeoutMs: 20 })
      expect(r).toMatchObject({ ok: true, run: null, state: 'done' })
      expect(r.ok && r.warnings?.[0]).toMatch(/built-in config/)
    }
    expect(seen).toHaveLength(3)
  })
  it('refuses unknown jobs, bad parameters, and a repeat the job does not want, except from the schedule', async () => {
    expect(await go({ job: 'nope' })).toMatchObject({ reason: 'unknown' })
    expect(await go({ params: { drop: 1 } })).toMatchObject({ reason: 'invalid' })
    const picky = { ...deps, jobs: registry<Job>('job', [{ ...dummy, refuse: async () => ({ why: 'Just ran.', retryAfterMs: 5 }) }]) }
    expect(await runJob({ job: 'dummy', trigger: 'manual', budgetMs: 1 }, picky)).toMatchObject({ reason: 'limited', why: 'Just ran.' })
    expect(await runJob({ job: 'dummy', trigger: 'schedule', budgetMs: 1 }, picky)).toMatchObject({ ok: true })
    expect(await listRuns(db)).toHaveLength(1)
  })
})

describe('the nightly run', () => {
  it('runs what the config lists, in order, and goes on after a failure', async () => {
    const order: string[] = []
    const make = (id: string, state: 'done' | 'failed'): Job => ({ ...dummy, id, run: async () => { order.push(id); return { state, summary: id } } })
    await db.execute({ sql: "INSERT INTO config_versions (created_at, yaml, note) VALUES ('x', ?, '')", args: ['jobs:\n  nightly: [b, a]\n'] })
    const r = await runNightly(1000, { ...deps, jobs: registry<Job>('job', [make('a', 'done'), make('b', 'failed'), make('c', 'done')]) })
    expect(order).toEqual(['b', 'a'])
    expect(r.map(x => x.ok && x.state)).toEqual(['failed', 'done'])
  })
  it('can be switched off in the config', async () => {
    expect(await saveConfig(db, { yaml: 'jobs:\n  nightly: []\n' }, '', 0)).toMatchObject({ ok: true })
    expect(await runNightly(1000, deps)).toEqual([])
  })
  it('is the ingest unless changed', () => expect(JOBS.get('ingest')?.params.safeParse({}).success).toBe(true))
})

describe('jobs endpoint', () => {
  const call = async (method: string, { url = '/api/jobs', body, headers = {}, over = {} }: { url?: string; body?: unknown; headers?: Record<string, string>; over?: object } = {}) => {
    const req = Object.assign(Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]), { method, url, headers: { host: 'app.test', ...headers } })
    let text = ''
    const res = { statusCode: 200, setHeader: () => res, end: (t?: string) => { text = t ?? '' } }
    await jobsEndpoint({ ...deps, allowed: () => true, ...over })(req as unknown as IncomingMessage, res as unknown as ServerResponse)
    return { status: res.statusCode, body: JSON.parse(text) as Record<string, unknown> }
  }
  it('lists jobs with their runs, and still lists them without a database', async () => {
    await go()
    expect((await call('GET')).body).toMatchObject({ jobs: [{ id: 'dummy', actions: [{ label: 'Go' }] }], runs: [{ id: 1 }] })
    expect((await call('GET', { over: { open: () => null } })).body).toMatchObject({ jobs: [{ id: 'dummy' }], runs: [], problem: expect.stringContaining('not set up') })
  })
  it('gives the last result of a job, only when signed in', async () => {
    const url = '/api/jobs?output=dummy'
    expect(await call('GET', { url })).toEqual({ status: 200, body: { output: null } })
    answer = async () => ({ state: 'done', summary: 'ok', output: { parts: 2 } })
    await go()
    expect(await call('GET', { url })).toEqual({ status: 200, body: { output: { parts: 2 } } })
    expect((await call('GET', { url, over: { allowed: () => false } })).status).toBe(401)
    expect((await call('GET', { url: '/api/jobs?output=nope' })).status).toBe(404)
    expect((await call('GET', { url, over: { open: () => null } })).status).toBe(503)
    expect((await call('GET', { url, over: { open: () => Promise.reject(new Error('secret detail')) } }))).toEqual({ status: 502, body: { error: 'The result could not be read. Try again.' } })
  })
  it('lists every source, also one that has not been used', async () => {
    answer = async () => ({ state: 'done', summary: 'ok', sources: [{ id: 'nse', day: '2026-10-27' }] })
    await go()
    const { sources } = (await call('GET')).body as { sources: { id: string }[] }
    expect(sources.find(s => s.id === 'nse')).toMatchObject({ label: 'NSE daily prices', day: '2026-10-27' })
    expect(sources.find(s => s.id === 'bse')).toMatchObject({ label: 'BSE daily prices', okAt: null, day: null, error: null })
  })
  it('runs a job, and answers with a status that fits', async () => {
    expect(await call('POST', { body: { job: 'dummy' } })).toMatchObject({ status: 200, body: { state: 'done' } })
    expect((await call('POST', { body: { job: 'nope' } })).status).toBe(404)
    answer = async () => ({ state: 'failed', summary: 'no' })
    expect((await call('POST', { body: { job: 'dummy' } })).status).toBe(502)
  })
  it('keeps the sign-in and the cron secret apart, and refuses other origins', async () => {
    vi.stubEnv('CRON_SECRET', 'the-secret')
    vi.stubEnv('APP_PASSWORD', 'the-password')
    const cron = { authorization: 'Bearer the-secret' }
    try {
      const real = { allowed: undefined }
      expect((await call('POST', { body: { job: 'dummy' }, headers: cron, over: real })).status).toBe(401)
      expect((await call('GET', { headers: cron, over: real })).status).toBe(401)
      expect((await call('GET', { url: '/api/jobs?nightly=1' })).status).toBe(401) // signed in is not enough
      expect(seen).toHaveLength(0)
      expect((await call('POST', { body: { job: 'dummy' }, headers: { origin: 'https://evil.test' } })).status).toBe(403)
      // The dummy registry has no ingest, which the built-in config asks for: a night that did not run is reported as failed.
      expect((await call('GET', { url: '/api/jobs?nightly=1', headers: cron })).status).toBe(502)
    } finally { vi.unstubAllEnvs() }
  })
})
