import Dexie, { type Table } from 'dexie'
import type { ScannerConfig, ScanRun } from '../domain/scanner'
import type { Candle, DataSource } from '../domain/types'
import type { Login, Session } from '../providers/entry'
import type { CandleCache } from '../providers/loader'
import type { Exchange } from '../../api/_lib/data/history'
import type { MarketCache } from '../market/client'
import type { OlderCache, OlderStock } from '../market/older'
import type { OlderIndex } from '../../api/_lib/data/archive'
import { pack, unpack, type Packed } from '../market/packed'
import { DEFAULT_CONFIG, configSchema, type Config, type Sizing } from '../config/schema'
import type { AccountCheck, Change, Entry, LayoutRecord, PoolRecord, Review, SyncResponse, Trade, WatchItem } from '../../api/_lib/private/records'
import { BACKUP_APP, BACKUP_SCHEMA } from './backup'

export type ShortlistStatus = WatchItem['status']
export const STATUSES: { key: ShortlistStatus; label: string }[] = [
  { key: 'watching', label: 'Watching' },
  { key: 'researching', label: 'Researching' },
  { key: 'ready', label: 'Ready to plan' },
  { key: 'rejected', label: 'Rejected' },
]

/** `source` is where it came from, e.g. the scanner name. */
export type ShortlistItem = WatchItem
export type Settings = Sizing
export const DEFAULT_SETTINGS: Settings = DEFAULT_CONFIG.sizing

interface OlderRow { id: string; file: string; at: number; data: OlderStock | null }

class AppDB extends Dexie {
  candles!: Table<{ id: string; candles: Candle[]; fetchedAt: number }, string>
  /** One row per provider. Secrets live here, in their own table, and are never read by export. */
  credentials!: Table<{ key: string } & Record<string, unknown>, string>
  market!: Table<{ ex: string; packed?: Packed; date: string; rev?: number; format?: number }, string>
  /** The years before `market`, for stocks whose chart was scrolled back that far. `file` is the one it came from. */
  older!: Table<OlderRow, string>
  scanners!: Table<ScannerConfig, string>
  shortlist!: Table<ShortlistItem, string>
  layouts!: Table<LayoutRecord, string>
  /** What was bought and sold. Private: never exported, and cleared when signing out. */
  entries!: Table<Entry, string>
  /** The trade journal. As private as holdings. */
  trades!: Table<Trade, string>
  /** What was written after a fall. Goes with the trades. */
  reviews!: Table<Review, string>
  /** What each holding is for. Goes with the holdings. */
  pools!: Table<PoolRecord, string>
  /** When each account was last said to be right. Goes with the holdings. */
  checks!: Table<AccountCheck, string>
  /** Changes to the watchlist, scanners, layouts, holdings and trades that the private database does not have yet, oldest first. */
  outbox!: Table<{ seq?: number; change: Change }, number>
  settings!: Table<{ key: string; value: unknown }, string>
  scanRuns!: Table<ScanRun & { id: string }, string>

  constructor() {
    super('stock-analyzer')
    this.version(1).stores({
      scanners: 'id, name',
      shortlist: 'instrumentId, status, addedAt',
      settings: 'key',
      // One cached run per scanner (id = scannerId) so results are available offline.
      scanRuns: 'id, ranAt',
    })
    // v2: market-data cache and provider credentials (additive; v1 data is untouched).
    this.version(2).stores({ candles: 'id, fetchedAt', credentials: 'key' })
    // v3: market-wide history downloaded from the shared backend, one row per exchange (additive).
    this.version(3).stores({ market: 'ex' })
    // v4: changes waiting to be shared. What the device already holds goes in first, so it is not lost when devices join up.
    this.version(4).stores({ outbox: '++seq' }).upgrade(async tx => {
      const items = await tx.table<ShortlistItem>('shortlist').toArray()
      const scanners = await tx.table<ScannerConfig>('scanners').toArray()
      const changes: Change[] = [...items.map(value => ({ table: 'watchlist' as const, op: 'add' as const, value })), ...scanners.map(value => ({ table: 'scanners' as const, op: 'add' as const, value }))]
      await tx.table('outbox').bulkAdd(changes.map(change => ({ change })))
    })
    // v5: chart layouts (additive).
    this.version(5).stores({ layouts: 'id' })
    // v6: holdings (additive).
    this.version(6).stores({ entries: 'id' })
    // v7: the trade journal (additive).
    this.version(7).stores({ trades: 'id' })
    // v8: reviews (additive).
    this.version(8).stores({ reviews: 'id' })
    // v9: what each holding is for (additive).
    this.version(9).stores({ pools: 'id' })
    // v10: when each account was last checked (additive).
    this.version(10).stores({ checks: 'id' })
    // v11: older prices, one row per stock (additive).
    this.version(11).stores({ older: 'id, at' })
  }
}

export const db = new AppDB()

/* ── what is shared between devices ── */

/** What is yours alone: kept only where signing in needs the code, and off this device at sign-out. */
const own = [db.entries, db.trades, db.reviews, db.pools, db.checks]

async function apply(c: Change) {
  const table = db.table<object, string>(c.table === 'watchlist' ? 'shortlist' : c.table)
  if (c.op === 'delete') return table.delete(c.id)
  if (c.op === 'put' || !(await table.get(c.table === 'watchlist' ? c.value.instrumentId : c.value.id))) await table.put(c.value)
}

let recorded = () => {}
/** Called after a change has been saved and queued. */
export const onRecorded = (f: () => void) => { recorded = f }

/** The one way to change the watchlist, a scanner, a layout, a holding or a trade: saved here and queued for the other devices together, or not at all. */
export async function record(...changes: Change[]) {
  await db.transaction('rw', [db.shortlist, db.scanners, db.layouts, ...own, db.outbox], async () => {
    for (const change of changes) {
      await apply(change)
      await db.outbox.add({ change })
    }
  })
  recorded()
}
export const pendingChanges = async () => (await db.outbox.orderBy('seq').toArray()) as { seq: number; change: Change }[]

/** Replace the shared tables with the server's, then put back what was changed here since. `sent` is what the server now has. */
export async function applyShared(r: Pick<SyncResponse, 'watchlist' | 'scanners' | 'layouts' | 'entries' | 'trades' | 'reviews' | 'pools' | 'checks'>, sent: number[]) {
  await db.transaction('rw', [db.shortlist, db.scanners, db.layouts, ...own, db.settings, db.outbox], async () => {
    await db.outbox.bulkDelete(sent)
    await db.shortlist.clear()
    await db.shortlist.bulkPut(r.watchlist)
    await db.scanners.clear()
    await db.scanners.bulkPut(r.scanners as unknown as ScannerConfig[])
    await db.layouts.clear()
    await db.layouts.bulkPut(r.layouts)
    await db.entries.clear()
    await db.entries.bulkPut(r.entries ?? [])
    await db.trades.clear()
    await db.trades.bulkPut(r.trades ?? [])
    await db.reviews.clear()
    await db.reviews.bulkPut(r.reviews ?? [])
    await db.pools.clear()
    await db.pools.bulkPut(r.pools ?? [])
    await db.checks.clear()
    await db.checks.bulkPut(r.checks ?? [])
    await db.settings.put({ key: 'holdingsOpen', value: !!r.entries })
    for (const { change } of await pendingChanges()) await apply(change)
  })
}

/** Whether the server said holdings and trades may be kept, or null when it has not been asked. */
export async function holdingsOpen(): Promise<boolean | null> {
  const v = (await db.settings.get('holdingsOpen'))?.value
  return typeof v === 'boolean' ? v : null
}
/** Take the holdings and the trades off this device, each only once all of its changes have reached the server. */
export async function clearPrivate() {
  await db.transaction('rw', [...own, db.settings, db.outbox], async () => {
    const waiting = new Set<string>((await db.outbox.toArray()).map(q => q.change.table))
    for (const t of own) if (!waiting.has(t.name)) await t.clear()
    if (!own.some(t => waiting.has(t.name))) await db.settings.delete('holdingsOpen')
  })
}

/** The shared config as last received, so it also works offline. */
export async function loadCachedConfig(): Promise<{ version: number | null; values: Config } | null> {
  const row = (await db.settings.get('config'))?.value as { version: number | null; values: unknown } | undefined
  // Read through the schema: a section added since then takes its built-in values.
  const values = configSchema.safeParse(row?.values)
  return row && values.success ? { version: row.version, values: values.data } : null
}
export const saveCachedConfig = (c: { version: number | null; values: Config }) => db.settings.put({ key: 'config', value: c })

/** Candles are cached per provider: FYERS and Breeze adjust and stamp bars differently, so they must never mix. */
export const cacheFor = (source: DataSource): CandleCache => ({
  get: async id => db.candles.get(`${source}:${id}`),
  put: async (id, candles, fetchedAt) => { await db.candles.put({ id: `${source}:${id}`, candles, fetchedAt }) },
})

/**
 * Raise when `applyDay` starts keeping something new. A copy an older app kept up to date would lack it from some day on, without
 * any sign of it, so it is downloaded again.
 */
const MARKET_FORMAT = 4

/** Not part of export/import: it is public market data that can be re-downloaded. */
export const marketCache: MarketCache = {
  get: async (ex: Exchange) => {
    const r = await db.market.get(ex)
    if (r?.format === MARKET_FORMAT && r.packed) return { history: unpack(r.packed), date: r.date, rev: r.rev }
    return undefined
  },
  put: async (ex, history, date, rev) => {
    await db.market.put({ ex, packed: pack(history), date, rev, format: MARKET_FORMAT })
    // A small summary for Settings, so it does not have to read megabytes to say what is on the device.
    await db.settings.put({ key: `marketMeta:${ex}`, value: { date, rev: rev ?? 0, stocks: Object.keys(history.stocks).length, at: Date.now() } })
  },
}

/** Stocks whose older prices are kept, about a quarter of a MB each. */
const OLDER_KEPT = 40
export const olderCache: OlderCache = {
  index: async () => (await db.settings.get('olderIndex'))?.value as OlderIndex | undefined,
  putIndex: async value => { await db.settings.put({ key: 'olderIndex', value }) },
  get: async (id, file) => { const r = await db.older.get(id); return r?.file === file ? { data: r.data } : undefined },
  put: async (id, file, data) => {
    await db.older.put({ id, file, at: Date.now(), data })
    const extra = (await db.older.count()) - OLDER_KEPT
    if (extra > 0) await db.older.bulkDelete(await db.older.orderBy('at').limit(extra).primaryKeys())
  },
  closes: async (id, file) => { const r = (await db.settings.get(`olderCloses:${id}`))?.value as { file: string; closes: [string, number][] } | undefined; return r?.file === file ? r.closes : undefined },
  putCloses: async (id, file, closes) => { await db.settings.put({ key: `olderCloses:${id}`, value: { file, closes } }) },
}

export interface MarketMeta { date: string; rev: number; stocks: number; at: number }
export async function loadMarketMeta(): Promise<Partial<Record<Exchange, MarketMeta>>> {
  const out: Partial<Record<Exchange, MarketMeta>> = {}
  for (const ex of ['NSE', 'BSE'] as const) {
    const r = await db.settings.get(`marketMeta:${ex}`)
    if (r) out[ex] = r.value as MarketMeta
  }
  return out
}
export async function clearMarketCache() {
  await db.market.clear()
  await db.older.clear()
  await db.settings.bulkDelete(['marketMeta:NSE', 'marketMeta:BSE', 'olderIndex'])
  await db.settings.where('key').startsWith('olderCloses:').delete()
}

/** What a provider's last login left on this device, or null. */
export async function loadLogin(provider: string): Promise<{ fields: Record<string, string>; session: Session | null } | null> {
  const row = await db.credentials.get(provider)
  if (!row) return null
  const { key: _key, session, ...rest } = row
  const fields = Object.fromEntries(Object.entries(rest).filter((e): e is [string, string] => typeof e[1] === 'string'))
  return { fields, session: (session as Session | undefined) ?? null }
}
export const saveLogin = (provider: string, { fields, session }: { fields: Login['fields']; session?: Session }) =>
  db.credentials.put({ ...fields, ...(session ? { session } : {}), key: provider })
/** Drop the session but keep what was remembered for the next login. */
export async function clearSession(provider: string) {
  const saved = await loadLogin(provider)
  if (saved) await saveLogin(provider, { fields: saved.fields })
}

/** New installs use the shared end-of-day data, which needs no broker. */
export async function loadDataSource(): Promise<DataSource> {
  const v = (await db.settings.get('dataSource'))?.value
  return typeof v === 'string' ? v : 'market'
}
export const saveDataSource = (v: DataSource) => db.settings.put({ key: 'dataSource', value: v })

export async function loadSettings(): Promise<Settings> {
  const row = await db.settings.get('settings')
  return { ...DEFAULT_SETTINGS, ...((row?.value as Partial<Settings>) ?? {}) }
}
export const saveSettings = (s: Settings) => db.settings.put({ key: 'settings', value: s })

/** Export user data only. Credentials are never stored here, so nothing secret can leak. */
export const exportData = async (settings: Settings) => ({
  app: BACKUP_APP, schema: BACKUP_SCHEMA, exportedAt: new Date().toISOString(),
  scanners: await db.scanners.toArray(), shortlist: await db.shortlist.toArray(), layouts: await db.layouts.toArray(), settings,
})
