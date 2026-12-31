import { z } from 'zod'
import { backfill, type BackfillResult } from '../data/backfill.js'
import { realDeps, type Deps } from '../data/ingest.js'
import { blobStore } from '../data/store.js'
import type { Job, JobResult } from '../job.js'

const params = z.strictObject({ rebuild: z.boolean().optional() })
type Params = z.infer<typeof params>

const some = (list: string[], most = 5) => `${list.slice(0, most).join(', ')}${list.length > most ? ` and ${list.length - most} more` : ''}`

/** What a run did, in words. */
export function describe(r: BackfillResult): JobResult {
  const { exchanges, sources } = r
  if (!exchanges.length) return { state: 'failed', summary: 'There are no prices yet. Update the market data first.' }
  const summary = exchanges.map(({ ex, open, back, built, error }) =>
    error ? `${ex} stopped: ${error}.` : !open && built ? `${ex}: ${built.stocks.toLocaleString('en-IN')} stocks from ${built.from} to ${built.to}.`
      : back ? `${ex} is read back to ${back}.` : `${ex} has just begun.`).join(' ')
  const warnings = exchanges.flatMap(({ ex, open, built, bad }) => [
    ...(bad.length ? [`${ex}: the files of ${some(bad)} could not be used`] : []),
    ...(open || !built ? [] : [
      ...(built.gaps.length ? [`${ex}: a day seems to be missing before ${some(built.gaps)}`] : []),
      ...(built.listIssue ? [`${ex}: NSE's list of splits could not be read in full (${built.listIssue}). Before that, the previous closes were used`] : []),
      ...built.examples,
      ...(built.doubts > built.examples.length ? [`${ex}: ${built.doubts - built.examples.length} more splits or similar events do not agree with NSE's list`] : []),
    ]),
  ])
  if (r.indexIssue) warnings.push(`The older index levels could not be read: ${r.indexIssue}. The next run tries again`)
  return {
    state: r.state, summary: r.worked || r.state !== 'done' ? summary : `Nothing to do. ${summary}`,
    // Said when it was built, not every night after.
    ...(r.worked && warnings.length ? { warnings } : {}), ...(sources.length ? { sources } : {}),
  }
}

function deps(): Deps {
  if (!process.env.BLOB_READ_WRITE_TOKEN) throw new Error('No Blob store is connected to this project (BLOB_READ_WRITE_TOKEN is missing).')
  return realDeps(blobStore())
}

/** The archive of older prices (see data/backfill.ts). Every call goes on from where the last one stopped. */
export const olderPricesJob = (open: () => Deps): Job<Params> => ({
  id: 'older-prices', order: 3, label: 'Older prices', params,
  about: 'Collects the daily prices of the years before, as far back as the exchanges have them. The first time takes about an hour or two, and can be stopped and continued at any time. After that it is only needed about once a year.',
  actions: [
    { label: 'Get older prices', params: {} },
    { label: 'Build again', params: { rebuild: true }, confirm: 'Read the days that failed again, and put the older prices together once more? This takes several minutes, and is only needed if something in them looks wrong.' },
  ],
  async run(p, ctx) {
    return describe(await backfill(open(), { market: ctx.config.market, archive: ctx.config.archive, budgetMs: ctx.budgetMs, rebuild: !ctx.resumed && !!p.rebuild, onProgress: ctx.progress }))
  },
})

export default olderPricesJob(deps)
