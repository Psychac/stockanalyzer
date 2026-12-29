import type { Client, InStatement } from '@libsql/client'
import type { Config } from '../../../src/config/schema.js'
import { activeConfig } from './config.js'
import { change, type Change, type LayoutRecord, type ScannerRecord, type SyncResponse, type WatchItem } from './records.js'

const MAX_DEFINITION = 100_000
const ID = { watchlist: 'instrument_id', scanners: 'id', layouts: 'id' }

function statement(c: Change): InStatement {
  if (c.op === 'delete') return { sql: `DELETE FROM ${c.table} WHERE ${ID[c.table]} = ?`, args: [c.id] }
  if (c.table === 'watchlist') {
    const w = c.value
    return {
      sql: 'INSERT INTO watchlist (instrument_id, added_at, note, status, source) VALUES (?, ?, ?, ?, ?) ON CONFLICT (instrument_id) DO UPDATE SET '
        + (c.op === 'put'
          ? 'added_at = excluded.added_at, note = excluded.note, status = excluded.status, source = excluded.source'
          // Two devices, two notes: keep both. The instr check makes a repeated request harmless.
          : "note = CASE WHEN note = '' THEN excluded.note WHEN instr(note, excluded.note) > 0 THEN note ELSE note || char(10) || excluded.note END"),
      args: [w.instrumentId, w.addedAt, w.note, w.status, w.source],
    }
  }
  if (c.table === 'layouts') {
    return {
      sql: `INSERT INTO layouts (id, name, definition) VALUES (?, ?, ?) ON CONFLICT (id) DO ${c.op === 'put' ? 'UPDATE SET name = excluded.name, definition = excluded.definition' : 'NOTHING'}`,
      args: [c.value.id, c.value.name, JSON.stringify(c.value)],
    }
  }
  const s = c.value
  return {
    sql: 'INSERT INTO scanners (id, name, version, definition) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO '
      + (c.op === 'put' ? 'UPDATE SET name = excluded.name, version = excluded.version, definition = excluded.definition' : 'NOTHING'),
    args: [s.id, s.name, s.version, JSON.stringify(s)],
  }
}

/** Apply a device's changes in the order it made them, then return everything, so one round trip brings a device up to date. */
export async function sync(db: Client, raw: unknown[]): Promise<SyncResponse<Config>> {
  const rejected: SyncResponse['rejected'] = []
  const work: InStatement[] = []
  raw.forEach((r, index) => {
    const p = change.safeParse(r)
    if (!p.success) return void rejected.push({ index, why: p.error.issues[0].message })
    if (p.data.table === 'scanners' && p.data.op !== 'delete' && JSON.stringify(p.data.value).length > MAX_DEFINITION) return void rejected.push({ index, why: 'The scanner is too large.' })
    work.push(statement(p.data))
  })
  const [watch, scanners, layouts] = (await db.batch([...work, 'SELECT * FROM watchlist ORDER BY added_at DESC', 'SELECT definition FROM scanners ORDER BY name', 'SELECT definition FROM layouts ORDER BY name'], 'write')).slice(-3)
  return {
    watchlist: watch.rows.map(r => ({ instrumentId: String(r.instrument_id), addedAt: Number(r.added_at), note: String(r.note), status: String(r.status) as WatchItem['status'], source: String(r.source) })),
    scanners: scanners.rows.map(r => JSON.parse(String(r.definition)) as ScannerRecord),
    layouts: layouts.rows.map(r => JSON.parse(String(r.definition)) as LayoutRecord),
    rejected,
    config: await activeConfig(db),
  }
}
