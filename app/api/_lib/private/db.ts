import { createClient, type Client } from '@libsql/client'

/**
 * The private database (Turso, or a local SQLite file in dev). Only functions reach it. Times are UTC ISO text, except
 * `added_at`, which keeps the app's own epoch milliseconds.
 */
const TABLES = [
  'CREATE TABLE IF NOT EXISTS config_versions (id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL, yaml TEXT NOT NULL, note TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS watchlist (instrument_id TEXT PRIMARY KEY, added_at INTEGER NOT NULL, note TEXT NOT NULL, status TEXT NOT NULL, source TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS scanners (id TEXT PRIMARY KEY, name TEXT NOT NULL, version INTEGER NOT NULL, definition TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS layouts (id TEXT PRIMARY KEY, name TEXT NOT NULL, definition TEXT NOT NULL)',
  // What was bought and sold. Quantities, averages and lots are worked out from it, never stored.
  'CREATE TABLE IF NOT EXISTS entries (id TEXT PRIMARY KEY, account TEXT NOT NULL, instrument_id TEXT NOT NULL, isin TEXT, name TEXT NOT NULL, side TEXT NOT NULL, date TEXT, quantity INTEGER NOT NULL, amount_paise INTEGER NOT NULL, charges_paise INTEGER NOT NULL, added_at INTEGER NOT NULL, source TEXT NOT NULL)',
  // The trade journal. `opened` is the day it was bought; the rest of a trade is in its definition.
  'CREATE TABLE IF NOT EXISTS trades (id TEXT PRIMARY KEY, opened TEXT NOT NULL, definition TEXT NOT NULL)',
  // What you wrote after a fall in your trades.
  'CREATE TABLE IF NOT EXISTS reviews (id TEXT PRIMARY KEY, date TEXT NOT NULL, definition TEXT NOT NULL)',
  // Which holdings are for swing trades. The rest are long-term.
  'CREATE TABLE IF NOT EXISTS pools (id TEXT PRIMARY KEY, pool TEXT NOT NULL, definition TEXT NOT NULL)',
  // When you last said an account is still right.
  'CREATE TABLE IF NOT EXISTS checks (id TEXT PRIMARY KEY, checked_at INTEGER NOT NULL, definition TEXT NOT NULL)',
  // `touched_at` is the last sign of life, so a run whose function was killed can be told from one still working.
  'CREATE TABLE IF NOT EXISTS job_runs (id INTEGER PRIMARY KEY AUTOINCREMENT, job TEXT NOT NULL, params TEXT NOT NULL, "trigger" TEXT NOT NULL, status TEXT NOT NULL, progress TEXT NOT NULL, started_at TEXT NOT NULL, touched_at TEXT NOT NULL, finished_at TEXT, error TEXT)',
  // What a job made for the app to show, by run. `done` is 0 while the run has work left.
  'CREATE TABLE IF NOT EXISTS job_outputs (run_id INTEGER PRIMARY KEY, job TEXT NOT NULL, done INTEGER NOT NULL, output TEXT NOT NULL)',
  // One row per source: when it last gave something and the newest day it gave, and the last problem until it works again.
  'CREATE TABLE IF NOT EXISTS source_status (id TEXT PRIMARY KEY, ok_at TEXT, day TEXT, error TEXT, error_at TEXT)',
]

/** Give up waiting after `ms`. The database can hang as well as fail, and nothing may wait for it for long. */
export async function within<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('The private database did not answer in time.')), ms) })
  try { return await Promise.race([work, late]) } finally { clearTimeout(timer) }
}

export async function openDb(url: string, authToken?: string): Promise<Client> {
  const db = createClient({ url, authToken })
  await db.batch(TABLES, 'write')
  // Added on 31 Dec 2026. Older databases have the table without it.
  const { rows } = await db.execute('PRAGMA table_info(entries)')
  if (!rows.some(r => r.name === 'per')) await db.execute('ALTER TABLE entries ADD COLUMN per INTEGER')
  if (!rows.some(r => r.name === 'cost_pct')) await db.execute('ALTER TABLE entries ADD COLUMN cost_pct REAL')
  return db
}

let opened: Promise<Client> | null = null
/** The deployment's database, or null when none is set up. Opened once per instance; a failed attempt is tried again. */
export function privateDb(env: Record<string, string | undefined> = process.env): Promise<Client> | null {
  if (!env.TURSO_DATABASE_URL) return null
  opened ??= openDb(env.TURSO_DATABASE_URL, env.TURSO_AUTH_TOKEN).catch(e => { opened = null; throw e })
  return opened
}
