// Collects the older prices from this computer instead of Vercel, where each call may take only five minutes. Stop it with Ctrl+C
// at any time; the next run goes on. Do not run it while the same job runs on the Data screen.
//
// It writes to the live store, so it needs BLOB_READ_WRITE_TOKEN in app/.env (Vercel, Storage, the Blob store, .env.local tab).
// It uses the built-in settings, not the ones you saved.
import { createServer, loadEnv } from 'vite'

const token = process.env.BLOB_READ_WRITE_TOKEN || loadEnv('development', process.cwd(), '').BLOB_READ_WRITE_TOKEN
if (!token) {
  console.error('BLOB_READ_WRITE_TOKEN is not set. Put it in app/.env first.')
  process.exit(1)
}
process.env.BLOB_READ_WRITE_TOKEN = token
const vite = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error' })
try {
  const { default: job } = await vite.ssrLoadModule('/api/_lib/jobs/olderPrices.ts')
  const { DEFAULT_CONFIG: config } = await vite.ssrLoadModule('/src/config/schema.ts')
  let said = 0
  const progress = text => { if (Date.now() - said > 5000) { said = Date.now(); console.log(text) } }
  for (let first = true; ; first = false) {
    const r = await job.run(first && process.argv.includes('--rebuild') ? { rebuild: true } : {}, { config, trigger: 'manual', resumed: !first, budgetMs: 240_000, progress })
    console.log(r.summary, ...(r.warnings ?? []).map(w => `\n- ${w}`))
    if (r.state === 'failed') process.exitCode = 1
    if (r.state !== 'more') break
  }
} finally { await vite.close() }
