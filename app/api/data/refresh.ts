import type { IncomingMessage, ServerResponse } from 'node:http'
import { send } from '../_lib/http.js'
import { DATA_VERSION } from '../_lib/data/ingest.js'
import { REFRESH_STATE_FILE, cooldownFor, needsRefresh } from '../_lib/data/refresh.js'
import { blobStore } from '../_lib/data/store.js'
import { runJob } from '../_lib/run.js'

/**
 * Catch-up when the app is opened after the market has closed, or while indices lag the stocks, so nobody waits for the nightly run. No sign-in
 * is needed: it only republishes public exchange data, exits at once when the data is already current, and runs at most once
 * every few minutes however many people ask. A rebuild (changed data rules) is left to the nightly run.
 */
export const config = { maxDuration: 60 }

export default async function handler(_req: IncomingMessage, res: ServerResponse) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return send(res, 503, { error: 'No Blob store is connected to this project.' })
  try {
    const store = blobStore()
    const now = Date.now()
    const before = await store.getManifest()
    if (!before || before.dataVersion !== DATA_VERSION || !needsRefresh(before, now)) return send(res, 200, { ran: false, changed: false })
    const state = await store.getJson<{ at: number }>(REFRESH_STATE_FILE).catch(() => null)
    const wait = cooldownFor(before, now)
    if (state && now - state.at < wait) return send(res, 200, { ran: false, changed: false, retryAfterSec: Math.ceil((state.at + wait - now) / 1000) })
    // Claimed before running, so people arriving together do not all start one.
    await store.putJson(REFRESH_STATE_FILE, { at: now }).catch(() => { /* losing it only loosens the limit */ })
    // Under the 60 s limit even when the private database does not answer.
    const r = await runJob({ job: 'ingest', trigger: 'app', budgetMs: 35_000 })
    if (!r.ok) return send(res, 200, { ran: false, changed: false })
    const after = await store.getManifest()
    const changed = after?.latestDate !== before.latestDate || JSON.stringify(after?.latest) !== JSON.stringify(before.latest) || after?.indices?.file !== before.indices?.file || after?.surveillance?.file !== before.surveillance?.file
    send(res, 200, { ran: true, changed })
  } catch (e) {
    send(res, 500, { error: e instanceof Error ? e.message : String(e) })
  }
}
