import type { Client } from '@libsql/client'
import type { SourceReport } from '../job.js'

/** How each source of market data is doing, over all runs. */
export interface SourceStatus {
  id: string
  /** When it last gave something usable. */
  okAt: string | null
  /** The newest day it has given. */
  day: string | null
  /** What went wrong the last time it was asked, or null when nothing did. Same time as `okAt`: it worked in part. */
  error: string | null
  errorAt: string | null
}

export function saveSources(db: Client, reports: SourceReport[], now = Date.now()) {
  const at = new Date(now).toISOString()
  return db.batch(reports.map(({ id, day = null, error = null }) => ({
    // Reading old days again must not make the newest day look older.
    sql: `INSERT INTO source_status (id, ok_at, day, error, error_at) VALUES (?, ?, ?, ?, ?)
          ON CONFLICT (id) DO UPDATE SET ok_at = COALESCE(excluded.ok_at, ok_at), day = NULLIF(MAX(COALESCE(day, ''), COALESCE(excluded.day, '')), ''),
            error = excluded.error, error_at = excluded.error_at`,
    args: [id, day && at, day, error, error && at],
  })), 'write')
}

export async function listSources(db: Client): Promise<SourceStatus[]> {
  const text = (v: unknown) => (v === null ? null : String(v))
  return (await db.execute('SELECT * FROM source_status')).rows.map(r => ({ id: String(r.id), okAt: text(r.ok_at), day: text(r.day), error: text(r.error), errorAt: text(r.error_at) }))
}
