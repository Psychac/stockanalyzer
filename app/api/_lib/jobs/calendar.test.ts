import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG } from '../../../src/config/schema.js'
import { calendarIssues, upcomingDays } from '../../../src/domain/calendar.js'
import { JOBS, type JobContext } from '../job.js'
import type { FetchedJson, Net } from '../source.js'
import holidays from '../sources/holidays.js'
import { calendarJob } from './calendar.js'

const real: unknown = JSON.parse(readFileSync(fileURLToPath(new URL('../../../../docs/samples/nse-holidays.json', import.meta.url)), 'utf8'))
const run = (answer: () => Promise<FetchedJson>, day = '2026-01-01') =>
  calendarJob({ fetchJson: answer } as unknown as Net, () => Date.parse(`${day}T20:00:00+05:30`)).run({}, { config: DEFAULT_CONFIG } as JobContext)

describe('the holiday check', () => {
  it('finds that the real list of 2026 agrees with the app for the whole year', async () => {
    expect(holidays.parse({ status: 200, json: real })).toHaveLength(20)
    expect(await run(async () => ({ status: 200, json: real }))).toEqual({ state: 'done', summary: "NSE's list for 2026 agrees with the one in the app.", warnings: [], sources: [{ id: 'holidays', day: '2026-01-01' }] })
  })
  it('fails, and says why, when the list cannot be read', async () => {
    expect(await run(async () => ({ status: 403, json: null }))).toMatchObject({ state: 'failed', summary: expect.stringContaining('HTTP 403'), sources: [{ id: 'holidays', error: 'HTTP 403' }] })
    expect(await run(async () => { throw new Error('timed out') })).toMatchObject({ state: 'failed', summary: expect.stringContaining('timed out') })
    for (const json of [null, {}, { CM: [] }, { CM: [{ tradingDate: '2026/01/26' }] }]) expect(await run(async () => ({ status: 200, json }))).toMatchObject({ state: 'failed' })
  })
  it('runs every night unless switched off, after the prices', () => {
    expect(DEFAULT_CONFIG.jobs.nightly).toEqual(['ingest', 'calendar'])
    for (const id of DEFAULT_CONFIG.jobs.nightly) expect(JOBS.get(id)?.params.safeParse({}).success, id).toBe(true)
  })
})

describe('differences', () => {
  const list = upcomingDays('2027-01-01').filter(d => d.date < '2028').map(({ date, name }) => ({ date, name }))
  it('are none for the same days, whether or not NSE lists the Muhurat day, and for weekends', () => {
    expect(calendarIssues([...list, { date: '2027-08-15', name: 'Independence Day' }], '2027-01-01')).toEqual([])
    expect(calendarIssues(list.filter(d => d.date !== '2027-10-29'), '2027-01-01')).toEqual([])
  })
  it('name a day that was added, moved or dropped', () => {
    const moved = list.map(d => (d.date === '2027-03-10' ? { ...d, date: '2027-03-11' } : d))
    expect(calendarIssues(moved, '2027-01-01')).toEqual([
      'NSE is closed on 2027-03-11 (Id-ul-Fitr), which the app takes for a trading day.',
      'The app takes 2027-03-10 (Id-ul-Fitr) for a holiday, and NSE does not list it.',
    ])
  })
  it('do not matter once the day is past', () => expect(calendarIssues(list.filter(d => d.date !== '2027-01-26'), '2027-01-27')).toEqual([]))
  it('include a year the app does not have, once', () => {
    expect(calendarIssues([...list, { date: '2028-01-26', name: 'Republic Day' }, { date: '2028-04-14', name: 'x' }], '2027-12-01')).toEqual(["NSE's list for 2028 is out, and the app does not have that year yet."])
  })
})
