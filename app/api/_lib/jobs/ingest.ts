import { z } from 'zod'
import { advance, realDeps, type Deps, type Result } from '../data/ingest.js'
import { blobStore } from '../data/store.js'
import { STATE_FILE, checkThrottle, isProblemStop, modeOf, recordRun, waitText, type ThrottleState } from '../data/throttle.js'
import type { Job, JobResult } from '../job.js'

const params = z.strictObject({ refreshMeta: z.boolean().optional(), rebuild: z.boolean().optional() })
type Params = z.infer<typeof params>

const NAMES = { update: 'an update', refreshMeta: 'a company info refresh', rebuild: 'a rebuild' }

/** What a run did, in words. */
export function describe(r: Result): JobResult {
  const { NSE, BSE } = r.latest ?? {}
  const upTo = !r.latestDate ? 'Nothing is published yet.' : NSE && BSE && NSE !== BSE ? `NSE is up to ${NSE}, BSE up to ${BSE}.` : `Data is up to ${r.latestDate}.`
  const one = r.oneSided ?? []
  const warnings = [
    ...(r.behind ?? []).map(b => `${b.ex} stays at ${b.latest || 'no data'}: ${b.why} (${b.date}). It catches up by itself once the file can be read.`),
    ...(one.length > 3 ? [`${one.length} days had a file from one exchange only, the last on ${one[one.length - 1].date}`] : one.map(d => `${d.date}: ${d.missing} had no file`)),
    ...(r.metaError ? [`Company info could not be refreshed: ${r.metaError}`] : []),
    ...(r.industryIssues?.length ? [`Industries could not all be read: ${r.industryIssues.join('; ')}`] : []),
    ...(r.indexIssues?.length ? [`Indices behind: ${r.indexIssues.join('; ')}`] : []),
  ]
  if (isProblemStop(r)) return { state: 'failed', summary: r.stopped!, warnings }
  if (r.stopped?.includes('time budget')) return { state: 'more', summary: `${r.rebuilt ? 'Rebuilding' : 'Catching up'}, now at ${r.latestDate ?? 'the start'}.`, warnings }
  if (r.staged) return { state: 'failed', summary: `The rebuild waits for ${(r.behind ?? []).map(b => b.ex).join(' and ') || 'newer files'}. The app keeps showing the data from before it, and the next update goes on with it.`, warnings }
  const days = r.applied.length
  const did = r.rebuilt ? 'Rebuilt.' : days ? `Added ${days} day${days === 1 ? '' : 's'}.` : /not published yet/.test(r.stopped ?? '') ? "Today's exchange files are not out yet." : r.holiday ? `The market is closed today (${r.holiday}).` : 'Nothing new.'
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
    { label: 'Rebuild all', params: { rebuild: true }, confirm: 'Throw away the published market history and rebuild it? This takes several minutes, and is only needed after a change to how data is processed.' },
  ],
  async refuse(p) {
    const d = open()
    // A missing or unreadable state file must not block a run.
    const state = await d.store.getJson<ThrottleState>(STATE_FILE).catch(() => null)
    const v = checkThrottle(state, modeOf({ rebuild: !!p.rebuild, refreshMeta: !!p.refreshMeta }), d.now())
    return v.limited ? { why: `Not needed: ${NAMES[v.mode]} finished a short while ago. You can run it again in ${waitText(v.retryAfterMs)}.`, retryAfterMs: v.retryAfterMs } : null
  },
  async run(p, ctx) {
    const d = open()
    const flags = { rebuild: !ctx.resumed && !!p.rebuild, refreshMeta: !ctx.resumed && !!p.refreshMeta }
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
