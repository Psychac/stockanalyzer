import type { Client, InStatement } from '@libsql/client'
import type { Config } from '../../../src/config/schema.js'
import { activeConfig } from './config.js'
import { change, type AccountCheck, type Change, type Entry, type LayoutRecord, type PoolRecord, type Review, type ScannerRecord, type SyncResponse, type Trade, type WatchItem } from './records.js'

const MAX_DEFINITION = 100_000
const ID = { watchlist: 'instrument_id', scanners: 'id', layouts: 'id', entries: 'id', trades: 'id', reviews: 'id', pools: 'id', checks: 'id' }
/** Kept only where signing in needs the code. */
const PRIVATE = ['entries', 'trades', 'reviews', 'pools', 'checks']
const COLUMNS = ['id', 'account', 'instrument_id', 'isin', 'name', 'side', 'date', 'quantity', 'amount_paise', 'charges_paise', 'added_at', 'source', 'per', 'cost_pct']
const NO_CODE = 'Holdings and trades are only kept once signing in needs a 6-digit code (TOTP_SECRET).'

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
  if (c.table === 'trades' || c.table === 'reviews' || c.table === 'pools' || c.table === 'checks') {
    const [column, value] = c.table === 'trades' ? ['opened', c.value.opened] : c.table === 'reviews' ? ['date', c.value.date] : c.table === 'pools' ? ['pool', c.value.pool] : ['checked_at', c.value.checkedAt]
    return {
      sql: `INSERT INTO ${c.table} (id, ${column}, definition) VALUES (?, ?, ?) ON CONFLICT (id) DO ${c.op === 'put' ? `UPDATE SET ${column} = excluded.${column}, definition = excluded.definition` : 'NOTHING'}`,
      args: [c.value.id, value, JSON.stringify(c.value)],
    }
  }
  if (c.table === 'entries') {
    const e = c.value
    return {
      sql: `INSERT INTO entries (${COLUMNS.join(', ')}) VALUES (${COLUMNS.map(() => '?').join(', ')}) ON CONFLICT (id) DO ${c.op === 'put' ? `UPDATE SET ${COLUMNS.slice(1).map(x => `${x} = excluded.${x}`).join(', ')}` : 'NOTHING'}`,
      args: [e.id, e.account, e.instrumentId, e.isin ?? null, e.name, e.side, e.date, e.quantity, e.amountPaise, e.chargesPaise, e.addedAt, e.source, e.per ?? null, e.costPct ?? null],
    }
  }
  const s = c.value
  return {
    sql: 'INSERT INTO scanners (id, name, version, definition) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO '
      + (c.op === 'put' ? 'UPDATE SET name = excluded.name, version = excluded.version, definition = excluded.definition' : 'NOTHING'),
    args: [s.id, s.name, s.version, JSON.stringify(s)],
  }
}

/** Apply a device's changes in the order it made them, then return everything, so one round trip brings a device up to date. `holdings`: may they, and trades, be kept here? */
export async function sync(db: Client, raw: unknown[], holdings = false): Promise<SyncResponse<Config>> {
  const rejected: SyncResponse['rejected'] = []
  const work: InStatement[] = []
  raw.forEach((r, index) => {
    const p = change.safeParse(r)
    if (!p.success) return void rejected.push({ index, why: p.error.issues[0].message })
    if (PRIVATE.includes(p.data.table) && !holdings) return void rejected.push({ index, why: NO_CODE })
    if (p.data.table === 'scanners' && p.data.op !== 'delete' && JSON.stringify(p.data.value).length > MAX_DEFINITION) return void rejected.push({ index, why: 'The scanner is too large.' })
    work.push(statement(p.data))
  })
  const [watch, scanners, layouts, entries, trades, reviews, pools, checks] = (await db.batch([...work, 'SELECT * FROM watchlist ORDER BY added_at DESC', 'SELECT definition FROM scanners ORDER BY name', 'SELECT definition FROM layouts ORDER BY name', holdings ? 'SELECT * FROM entries ORDER BY added_at' : 'SELECT 1 WHERE 0', holdings ? 'SELECT definition FROM trades ORDER BY opened' : 'SELECT 1 WHERE 0', holdings ? 'SELECT definition FROM reviews ORDER BY date' : 'SELECT 1 WHERE 0', holdings ? 'SELECT definition FROM pools ORDER BY id' : 'SELECT 1 WHERE 0', holdings ? 'SELECT definition FROM checks ORDER BY id' : 'SELECT 1 WHERE 0'], 'write')).slice(-8)
  return {
    watchlist: watch.rows.map(r => ({ instrumentId: String(r.instrument_id), addedAt: Number(r.added_at), note: String(r.note), status: String(r.status) as WatchItem['status'], source: String(r.source) })),
    scanners: scanners.rows.map(r => JSON.parse(String(r.definition)) as ScannerRecord),
    layouts: layouts.rows.map(r => JSON.parse(String(r.definition)) as LayoutRecord),
    entries: holdings ? entries.rows.map(r => ({
      id: String(r.id), account: String(r.account), instrumentId: String(r.instrument_id), ...(r.isin ? { isin: String(r.isin) } : {}), name: String(r.name), side: String(r.side) as Entry['side'],
      date: r.date === null ? null : String(r.date), quantity: Number(r.quantity), amountPaise: Number(r.amount_paise), chargesPaise: Number(r.charges_paise), addedAt: Number(r.added_at), source: String(r.source), ...(r.per ? { per: Number(r.per) } : {}), ...(r.cost_pct ? { costPct: Number(r.cost_pct) } : {}),
    })) : null,
    trades: holdings ? trades.rows.map(r => JSON.parse(String(r.definition)) as Trade) : null,
    reviews: holdings ? reviews.rows.map(r => JSON.parse(String(r.definition)) as Review) : null,
    pools: holdings ? pools.rows.map(r => JSON.parse(String(r.definition)) as PoolRecord) : null,
    checks: holdings ? checks.rows.map(r => JSON.parse(String(r.definition)) as AccountCheck) : null,
    rejected,
    config: await activeConfig(db),
  }
}
