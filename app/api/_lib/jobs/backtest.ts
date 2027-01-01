import { z } from 'zod'
import { longTest, type LongTest } from '../data/longTest.js'
import { blobStore, type Store } from '../data/store.js'
import type { Job } from '../job.js'

const params = z.strictObject({})

function realStore(): Store {
  if (!process.env.BLOB_READ_WRITE_TOKEN) throw new Error('No Blob store is connected to this project (BLOB_READ_WRITE_TOKEN is missing).')
  return blobStore()
}

/** The strategies on all years (see data/longTest.ts). The result is private, as it depends on your capital and rules. */
export const backtestJob = (open: () => Store, now: () => number = Date.now): Job => ({
  id: 'backtest', order: 4, label: 'Long backtest', params,
  about: 'Tests the swing strategies on all the older prices, companies that are gone included. Needs Older prices first. The result is under Swing, Test the strategies.',
  actions: [{ label: 'Test all years', params: {} }],
  async run(_, ctx) {
    const { test, done } = await longTest(open(), ctx.config, ctx.version, { now, budgetMs: ctx.budgetMs, before: ctx.before as LongTest | null, onProgress: ctx.progress })
    const n = Object.keys(test.reports).length
    return {
      state: done ? 'done' : 'more', output: test,
      summary: done ? `Tested ${test.stocks.toLocaleString('en-IN')} companies up to ${test.to}, ${test.signals.toLocaleString('en-IN')} signals.` : `${n} part${n === 1 ? '' : 's'} of the test finished.`,
    }
  },
})

export default backtestJob(realStore)
