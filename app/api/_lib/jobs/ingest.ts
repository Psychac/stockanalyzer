import { z } from 'zod'
import { HISTORY_DAYS, advance, istDay, realDeps, type Deps, type Result } from '../data/ingest.js'
import { doubtWords } from '../data/actions.js'
import { blobStore } from '../data/store.js'
import { STATE_FILE, checkThrottle, isProblemStop, modeOf, recordRun, waitText, type ThrottleState } from '../data/throttle.js'
import type { Job, JobResult } from '../job.js'

const params = z.strictObject({ refreshMeta: z.boolean().optional(), rebuild: z.boolean().optional(),
  /** Read this day and every later one again. */
  from: z.iso.date('Pick a day.').refine(d => d <= istDay(Date.now()), 'Pick a day up to today.').optional(),
})
type Params = z.infer<typeof params>

const NAMES = { update: 'an update', refreshMeta: 'a company info refresh', rebuild: 'a rebuild', refetch: 'fetching days again' }

/** What a run did, in words. */
export function describe(r: Result): JobResult {
  return { ...inWords(r), ...(r.sources.length ? { sources: r.sources } : {}) }
}

/** Splits named one by one. A rebuild can find many. */
const MOST = 5

function inWords(r: Result): JobResult {
  const { NSE, BSE } = r.latest ?? {}
  const upTo = !r.latestDate ? 'Nothing is published yet.' : NSE && BSE && NSE !== BSE ? `NSE is up to ${NSE}, BSE up to ${BSE}.` : `Data is up to ${r.latestDate}.`
  const one = r.oneSided ?? []
  const doubts = [...(r.doubts ?? [])].sort((a, b) => b.date.localeCompare(a.date))
  const warnings = [
    ...(r.abandoned ? [] : r.behind ?? []).map(b => `${b.ex} stays at ${b.latest || 'no data'}: ${b.why} (${b.date}). It catches up by itself once the file can be read.`),
    ...(one.length > 3 ? [`${one.length} days had a file from one exchange only, the last on ${one[one.length - 1].date}`] : one.map(d => `${d.date}: ${d.missing} had no file`)),
    ...(r.metaError ? [`Company info could not be refreshed: ${r.metaError}`] : []),
    ...(r.industryIssues?.length ? [`Industries could not all be read: ${r.industryIssues.join('; ')}`] : []),
    ...(r.actionsIssue ? [`Splits and bonuses could not be compared with NSE's list: ${r.actionsIssue}. The previous closes were used, and the next update compares them`] : []),
    ...(r.revised?.length ? [`Earlier splits were put right for ${r.revised.slice(0, MOST).join(', ')}${r.revised.length > MOST ? ` and ${r.revised.length - MOST} more` : ''}`] : []),
    ...doubts.slice(0, MOST).map(doubtWords),
    ...(doubts.length > MOST ? [`${doubts.length - MOST} more splits or similar events do not agree with NSE's list`] : []),
    ...(r.surveillanceIssue ? [`The surveillance list is not up to date: ${r.surveillanceIssue}`] : []),
    ...(r.indexIssues?.length ? [`Indices behind: ${r.indexIssues.join('; ')}`] : []),
  ]
  if (r.abandoned) return { state: 'failed', summary: `The days from ${r.refetch} on could not all be fetched again, so nothing was changed. ${r.stopped && !/not published yet/.test(r.stopped) ? r.stopped : (r.behind ?? []).map(b => `${b.ex}, ${b.date}: ${b.why}`).join('; ') || 'A file that was there before is missing'}.`, warnings }
  if (isProblemStop(r)) return { state: 'failed', summary: r.stopped!, warnings }
  if (r.stopped?.includes('time budget')) return { state: 'more', summary: `${r.refetch ? `Fetching again from ${r.refetch}` : r.rebuilt ? 'Rebuilding' : 'Catching up'}, now at ${r.latestDate ?? 'the start'}.`, warnings }
  if (r.staged) return { state: 'failed', summary: `The rebuild waits for ${(r.behind ?? []).map(b => b.ex).join(' and ') || 'newer files'}. The app keeps showing the data from before it, and the next update goes on with it.`, warnings }
  const days = r.applied.length
  const did = r.refetch ? `Fetched again from ${r.refetch}.` : r.rebuilt ? 'Rebuilt.' : days ? `Added ${days} day${days === 1 ? '' : 's'}.` : /not published yet/.test(r.stopped ?? '') ? "Today's exchange files are not out yet." : r.holiday ? `The market is closed today (${r.holiday}).` : 'Nothing new.'
  return { state: 'done', summary: `${did} ${upTo}`, warnings }
}

function deps(): Deps {
  if (!process.env.BLOB_READ_WRITE_TOKEN) throw new Error('No Blob store is connected to this project (BLOB_READ_WRITE_TOKEN is missing).')
  return realDeps(blobStore())
}

/** The daily market data: exchange files in, published files out (see data/ingest.ts). It resumes from what is published. */
export const ingestJob = (open: () => Deps): Job<Params> => ({
  id: 'ingest', order: 1, label: 'Market data', params,
  about: 'Downloads the NSE and BSE end-of-day files and the indices, and publishes them for the app.',
  actions: [
    { label: 'Update now', params: {} },
    { label: 'Refresh company info', params: { refreshMeta: true } },
    { label: 'Fetch again', params: {}, date: { param: 'from', daysBack: HISTORY_DAYS, about: 'If a day looks wrong or is missing, read its files again. Every later day is read again too. The app keeps the data it has until that has worked.' } },
    { label: 'Rebuild all', params: { rebuild: true }, confirm: 'Throw away the published market history and rebuild it? This takes several minutes, and is only needed after a change to how data is processed.' },
  ],
  async refuse(p) {
    const d = open()
    // A missing or unreadable state file must not block a run.
    const state = await d.store.getJson<ThrottleState>(STATE_FILE).catch(() => null)
    const v = checkThrottle(state, modeOf({ rebuild: !!p.rebuild, refreshMeta: !!p.refreshMeta, from: p.from }), d.now())
    return v.limited ? { why: `Not needed: ${NAMES[v.mode]} finished a short while ago. You can run it again in ${waitText(v.retryAfterMs)}.`, retryAfterMs: v.retryAfterMs } : null
  },
  async run(p, ctx) {
    const d = open()
    const flags = { rebuild: !ctx.resumed && !!p.rebuild, refreshMeta: !ctx.resumed && !!p.refreshMeta, from: ctx.resumed ? undefined : p.from }
    const r = await advance(d, { ...flags, budgetMs: ctx.budgetMs, config: ctx.config.market, onDay: date => ctx.progress(`Reading ${date}`) })
    // Runs from the app keep their own, longer-lived claim (see api/data/refresh.ts), and Blob uploads are limited.
    if (ctx.trigger !== 'app') {
      const state = await d.store.getJson<ThrottleState>(STATE_FILE).catch(() => null)
      await d.store.putJson(STATE_FILE, recordRun(state, modeOf(flags), r, d.now())).catch(() => { /* losing the record only loosens the limit */ })
    }
    return describe(r)
  },
})

export default ingestJob(deps)
