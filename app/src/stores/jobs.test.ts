import { beforeEach, describe, expect, it, vi } from 'vitest'
import { runNow, useJobs } from './jobs'

let posts: unknown[]
const reply = (status: number, body: unknown) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })
const server = (...answers: [number, unknown][]) => {
  posts = []
  vi.stubGlobal('fetch', async (_: string, init: RequestInit) => {
    if (init.method !== 'POST') return reply(200, { jobs: [], runs: [] })
    posts.push(JSON.parse(String(init.body)))
    return reply(...answers[Math.min(posts.length, answers.length) - 1])
  })
}
const message = () => useJobs.getState().message
beforeEach(() => useJobs.setState({ running: null, message: null }))

describe('Run now', () => {
  it('calls again while there is work left, as a continuation', async () => {
    server([200, { ok: true, state: 'more', summary: 'half' }], [200, { ok: true, state: 'done', summary: 'Added 9 days.', warnings: [] }])
    await runNow('ingest', { rebuild: true })
    expect(posts).toEqual([{ job: 'ingest', params: { rebuild: true }, resume: false }, { job: 'ingest', params: { rebuild: true }, resume: true }])
    expect(message()).toEqual({ ok: true, text: 'Added 9 days.' })
    expect(useJobs.getState().running).toBeNull()
  })
  it('gives up after a bounded number of calls', async () => {
    server([200, { ok: true, state: 'more', summary: 'Still going.' }])
    await runNow('ingest', {})
    expect(posts).toHaveLength(30)
    expect(message()?.text).toMatch(/Run it again/)
  })
  it('says why nothing ran, what failed, and what went wrong on the side', async () => {
    const cases: [number, unknown, RegExp][] = [
      [429, { ok: false, why: 'Run it again in 12 min.' }, /12 min/], [502, { ok: true, state: 'failed', summary: 'HTTP 403' }, /Failed: HTTP 403/],
      [200, { ok: true, state: 'done', summary: 'Added 1 day.', warnings: ['Indices behind'] }, /Added 1 day\. Indices behind/], [401, { error: 'x' }, /Sign in/], [504, '<html>', /HTTP 504/],
    ]
    for (const [status, body, text] of cases) {
      server([status, body])
      await runNow('ingest', {})
      expect(message()).toMatchObject({ ok: false, text: expect.stringMatching(text) })
      expect(posts).toHaveLength(1)
    }
  })
})
