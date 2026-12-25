import type { IncomingMessage, ServerResponse } from 'node:http'
import { hasSession, isAuthorized } from '../_lib/auth.js'
import { advance, realDeps } from '../_lib/data/ingest.js'
import { blobStore } from '../_lib/data/store.js'
import { configForJob } from '../_lib/private/config.js'
import { privateDb } from '../_lib/private/db.js'
import { STATE_FILE, checkThrottle, isProblemStop, modeOf, recordRun, waitText, type ThrottleState } from '../_lib/data/throttle.js'

/**
 * Daily market-data ingest. Vercel Cron calls this with `Authorization: Bearer $CRON_SECRET`; a browser signed in with the app password (see
 * auth.ts) may call it too, which is what the Update button does. Run it by hand to backfill (call again if the response says it stopped on the time budget). Refuses to run when neither secret is set.
 *
 * Manual calls are rate limited: after a fully successful run the same kind of run is refused with 429 for a while (see
 * throttle.ts). The scheduled cron is exempt, so a manual run can never make it skip a day.
 */
export const config = { maxDuration: 300 }

const send = (res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) => {
  res.statusCode = status
  res.setHeader('content-type', 'application/json')
  res.setHeader('cache-control', 'no-store')
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v)
  res.end(JSON.stringify(body))
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (!process.env.CRON_SECRET && !process.env.APP_PASSWORD) return send(res, 503, { error: 'Neither APP_PASSWORD nor CRON_SECRET is set on this deployment.' })
  if (!isAuthorized(req)) return send(res, 401, { error: 'unauthorized' })
  if (!process.env.BLOB_READ_WRITE_TOKEN) return send(res, 503, { error: 'No Blob store is connected to this project (BLOB_READ_WRITE_TOKEN is missing).' })
  try {
    // ?refreshMeta=1 re-fetches company metadata (ISIN, names, industries) and rewrites the snapshots even with no new day.
    const params = new URL(req.url ?? '', 'http://x').searchParams
    const refreshMeta = params.get('refreshMeta') === '1'
    const rebuild = params.get('rebuild') === '1'
    const mode = modeOf({ rebuild, refreshMeta })
    const store = blobStore()
    // The throttle exemption is for the scheduled cron only: it must come with the secret, never just a browser session.
    const isCron = String(req.headers['user-agent'] ?? '').startsWith('vercel-cron') && !hasSession(req)
    // A missing or unreadable state file must not block ingesting, so reads fail open.
    const state = await store.getJson<ThrottleState>(STATE_FILE).catch(() => null)
    const verdict = isCron ? { limited: false as const } : checkThrottle(state, mode, Date.now())
    if (verdict.limited) {
      const secs = Math.ceil(verdict.retryAfterMs / 1000)
      return send(res, 429, {
        limited: true, mode: verdict.mode, retryAfterSec: secs,
        error: `Rate limited: a ${verdict.mode === 'update' ? 'normal update' : verdict.mode === 'refreshMeta' ? 'company-info refresh' : 'rebuild'} already finished successfully recently. Try again in ${waitText(verdict.retryAfterMs)}.`,
      }, { 'retry-after': String(secs) })
    }
    const cfg = await configForJob(privateDb)
    const r = await advance(realDeps(store), { budgetMs: 240_000, refreshMeta, rebuild, config: cfg.config.market })
    r.configVersion = cfg.version
    if (cfg.problem) { r.configProblem = cfg.problem; console.warn('Ran on the built-in config:', cfg.problem) }
    if (r.indexIssues) console.warn('Indices behind:', r.indexIssues.join('; '))
    await store.putJson(STATE_FILE, recordRun(state, mode, r, Date.now())).catch(() => { /* losing the record only loosens the limit */ })
    // 502 for a stop that needs attention, so a failing cron shows as failed in Vercel's logs; the body is the same either way.
    send(res, isProblemStop(r) ? 502 : 200, r)
  } catch (e) {
    send(res, 500, { error: e instanceof Error ? e.message : String(e) })
  }
}
