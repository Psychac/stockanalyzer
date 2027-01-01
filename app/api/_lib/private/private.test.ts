import { Readable } from 'node:stream'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Client } from '@libsql/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_YAML } from '../../../src/config/defaults'
import { DEFAULT_CONFIG } from '../../../src/config/schema'
import { activeConfig, configForJob, getVersion, listVersions, saveConfig } from './config'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createClient } from '@libsql/client'
import { openDb } from './db'
import { configEndpoint, syncEndpoint, type PrivateOptions } from './endpoints'
import { sync } from './sync'

let db: Client
beforeEach(async () => {
  db = await openDb(':memory:')
})
afterEach(() => db.close())

const item = (over = {}) => ({ instrumentId: 'NSE:TCS', status: 'watching', note: '', addedAt: 5, source: 'manual', ...over })
const watch = (op: string, over = {}) => ({ table: 'watchlist', op, value: item(over) })
const layout = (op: string, over = {}) => ({ table: 'layouts', op, value: { id: 'l', name: 'Mine', instrumentId: null, timeframe: '1D', items: [{ study: 'sma', params: { period: 50 }, color: 'sky' }], savedAt: 1, ...over } })
const scanner = (op: string, over = {}) => ({ table: 'scanners', op, value: { id: 'a', name: 'Mine', version: 1, root: { any: 'thing' }, ...over } })

describe('config versions', () => {
  it('uses the built-in values until something is saved', async () => {
    expect(await activeConfig(db)).toEqual({ version: null, config: DEFAULT_CONFIG })
  })
  it('makes a version of every save, and of a restore', async () => {
    expect(await saveConfig(db, { yaml: DEFAULT_YAML.replace('riskPct: 1 ', 'riskPct: 2 ') }, 'bolder', 0)).toMatchObject({ ok: true, id: 1, config: { sizing: { riskPct: 2 } } })
    expect(await saveConfig(db, { section: 'sizing', values: { riskPct: 3 } }, '', 1)).toMatchObject({ ok: true, id: 2 })
    expect(await saveConfig(db, { restore: 1 }, 'back', 2)).toMatchObject({ ok: true, id: 3, config: { sizing: { riskPct: 2 } } })
    expect((await listVersions(db)).map(v => [v.id, v.note])).toEqual([[3, 'back'], [2, ''], [1, 'bolder']])
    expect((await getVersion(db, 3))?.yaml).toBe((await getVersion(db, 1))?.yaml)
    expect((await activeConfig(db)).version).toBe(3)
  })
  it('refuses invalid YAML, invalid values and unknown versions, and saves nothing', async () => {
    expect(await saveConfig(db, { yaml: 'sizing: [' }, '', 0)).toMatchObject({ ok: false, status: 400 })
    expect(await saveConfig(db, { section: 'sizing', values: { riskPct: 500 } }, '', 0)).toMatchObject({ ok: false, status: 400 })
    expect(await saveConfig(db, { section: 'nonsense', values: { a: 1 } }, '', 0)).toMatchObject({ ok: false, status: 400 })
    expect(await saveConfig(db, { restore: 9 }, '', 0)).toMatchObject({ ok: false, status: 404 })
    expect(await saveConfig(db, { yaml: 'jobs:\n  nightly: [ingest, nonsense]\n' }, '', 0)).toMatchObject({ ok: false, status: 400, error: expect.stringContaining('no job "nonsense"') })
    expect(await listVersions(db)).toEqual([])
  })
  it('refuses a change made from a version that is no longer the latest', async () => {
    await saveConfig(db, { yaml: DEFAULT_YAML }, 'phone', 0)
    expect(await saveConfig(db, { yaml: DEFAULT_YAML }, 'laptop', 0)).toMatchObject({ ok: false, status: 409 })
    expect(await listVersions(db)).toHaveLength(1)
  })
})

describe('config for a job', () => {
  it('reads the saved version', async () => {
    await saveConfig(db, { section: 'market', values: { admitTurnover: 9_000_000 } }, '', 0)
    expect(await configForJob(() => Promise.resolve(db))).toMatchObject({ version: 1, config: { market: { admitTurnover: 9_000_000 } } })
  })
  it('runs on the built-in values, and says why, when there is no database, it fails, it hangs or its config is broken', async () => {
    await db.execute("INSERT INTO config_versions (created_at, yaml, note) VALUES ('x', 'sizing: 3', '')")
    const cases: [Parameters<typeof configForJob>[0], RegExp][] = [
      [() => null, /No private database/], [() => Promise.reject(new Error('refused')), /refused/],
      [() => new Promise(() => undefined), /in time/], [() => Promise.resolve(db), /version 1 is not valid/],
    ]
    for (const [open, why] of cases) {
      const r = await configForJob(open, 20)
      expect(r).toMatchObject({ version: null, config: DEFAULT_CONFIG })
      expect(r.problem).toMatch(why)
    }
  })
})

describe('sync', () => {
  it('stores changes and returns everything', async () => {
    const r = await sync(db, [watch('add'), scanner('add')])
    expect(r.watchlist).toEqual([item()])
    expect(r.scanners).toEqual([scanner('add').value]) // the whole definition, not only the columns
    expect(r.rejected).toEqual([])
  })
  it('keeps both notes when a stock was added on two devices, also when a request is repeated', async () => {
    await sync(db, [watch('add', { note: 'phone' })])
    await sync(db, [watch('add', { note: 'laptop' })])
    expect((await sync(db, [watch('add', { note: 'laptop' })])).watchlist[0].note).toBe('phone\nlaptop')
  })
  it('replaces on put, leaves an existing scanner alone on add, and applies changes in order', async () => {
    await sync(db, [watch('add', { note: 'old' }), scanner('add')])
    const r = await sync(db, [watch('put', { note: 'new', status: 'ready' }), scanner('add', { name: 'Other' })])
    expect(r.watchlist[0]).toMatchObject({ note: 'new', status: 'ready' })
    expect(r.scanners[0].name).toBe('Mine')
    const gone = await sync(db, [{ table: 'watchlist', op: 'delete', id: 'NSE:TCS' }, scanner('put', { name: 'Other' })])
    expect(gone.watchlist).toEqual([])
    expect(gone.scanners[0].name).toBe('Other')
    expect((await sync(db, [watch('add'), { table: 'watchlist', op: 'delete', id: 'NSE:TCS' }])).watchlist).toEqual([])
  })
  it('keeps chart layouts: add leaves one alone, put replaces, delete removes, and a bad one is refused', async () => {
    await sync(db, [layout('add')])
    expect((await sync(db, [layout('add', { name: 'Other' })])).layouts).toEqual([layout('add').value])
    expect((await sync(db, [layout('put', { name: 'Other', instrumentId: 'NSE:TCS' })])).layouts).toMatchObject([{ name: 'Other', instrumentId: 'NSE:TCS' }])
    const r = await sync(db, [layout('put', { name: ' ' }), layout('put', { items: [{ study: 'sma' }] }), { table: 'layouts', op: 'delete', id: 'l' }])
    expect(r.rejected.map(x => x.index)).toEqual([0, 1])
    expect(r.layouts).toEqual([])
  })
  it('keeps holdings only where that is allowed, and gives them back unchanged', async () => {
    const value = { id: 'e', account: 'Groww', instrumentId: 'NSE:TCS', isin: 'INE467B01029', name: 'TCS', side: 'buy', date: '2026-01-05', quantity: 10, amountPaise: 3_456_789, chargesPaise: 120, addedAt: 1, source: 'manual' }
    const buy = { table: 'entries', op: 'add', value }
    const refused = await sync(db, [buy, watch('add')])
    expect(refused).toMatchObject({ entries: null, rejected: [{ index: 0, why: expect.stringContaining('6-digit code') }], watchlist: [{ instrumentId: 'NSE:TCS' }] })
    const { isin: _isin, ...older } = { ...value, id: 'f', side: 'held', date: null, addedAt: 2 }
    expect((await sync(db, [buy, { table: 'entries', op: 'add', value: older }], true)).entries).toEqual([value, older])
    expect((await sync(db, [{ table: 'entries', op: 'put', value: { ...value, quantity: 11 } }, { table: 'entries', op: 'delete', id: 'f' }], true)).entries).toEqual([{ ...value, quantity: 11 }])
    expect((await sync(db, [{ ...buy, value: { ...value, amountPaise: 1.5 } }, { ...buy, value: { ...value, date: '2026-02-30' } }], true)).rejected).toHaveLength(2)
    const split = { ...value, id: 'g', side: 'split' as const, quantity: 5, per: 1 }
    expect((await sync(db, [{ table: 'entries', op: 'put', value: split }], true)).entries).toContainEqual(split)
    expect((await sync(db, [])).entries).toBeNull()
  })
  it('keeps trades only where holdings may be kept, and gives them back unchanged', async () => {
    const value = {
      id: 't', account: 'paper', instrumentId: 'NSE:TCS', name: 'TCS', strategy: { id: 'swing-breakout', version: 1 }, configVersion: 3, opened: '2026-12-01', quantity: 10, amountPaise: 100_000, chargesPaise: 10,
      stopPaise: 9500, targetsPaise: [11_000], riskPaise: 5100, exits: [], note: 'x', addedAt: 1,
    }
    const put = (v: object) => ({ table: 'trades', op: 'put', value: v })
    expect(await sync(db, [put(value)])).toMatchObject({ trades: null, rejected: [{ index: 0, why: expect.stringContaining('6-digit code') }] })
    expect((await sync(db, [put(value)], true)).trades).toEqual([value])
    const sold = { ...value, exits: [{ date: '2026-12-05', quantity: 10, amountPaise: 110_000, chargesPaise: 20 }] }
    expect((await sync(db, [put(sold), put({ ...value, id: 'bad', riskPaise: 0 })], true))).toMatchObject({ trades: [sold], rejected: [{ index: 1 }] })
    expect((await sync(db, [])).trades).toBeNull()
    expect((await sync(db, [{ table: 'trades', op: 'delete', id: 't' }], true)).trades).toEqual([])
  })
  it('refuses a bad change by position and applies the rest', async () => {
    const r = await sync(db, [watch('add', { instrumentId: 'nonsense' }), watch('add'), { table: 'config_versions', op: 'delete', id: '1' }, scanner('put', { blob: 'x'.repeat(100_001) })])
    expect(r.rejected.map(x => x.index)).toEqual([0, 2, 3])
    expect(r.watchlist).toHaveLength(1)
    expect(r.scanners).toEqual([])
  })
})

describe('endpoints', () => {
  const call = async (make: typeof syncEndpoint, options: PrivateOptions, { method = 'POST', url = '/api/x', body, headers = {} }: { method?: string; url?: string; body?: unknown; headers?: Record<string, string> } = {}) => {
    const req = Object.assign(Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]), { method, url, headers: { host: 'app.test', ...headers } })
    let text = ''
    const res = { statusCode: 200, setHeader: () => res, writeHead: (s: number) => { res.statusCode = s; return res }, end: (t?: string) => { text = t ?? '' } }
    await make(options)(req as unknown as IncomingMessage, res as unknown as ServerResponse)
    return { status: res.statusCode, body: JSON.parse(text) as Record<string, unknown> }
  }
  const open = () => Promise.resolve(db)
  const allowed = () => true

  it('needs a sign-in; the cron secret does not count', async () => {
    vi.stubEnv('APP_PASSWORD', 'a-long-enough-password')
    vi.stubEnv('CRON_SECRET', 'cron-secret-cron-secret')
    const opened = vi.fn(open)
    try {
      for (const make of [syncEndpoint, configEndpoint]) for (const headers of [{} as Record<string, string>, { authorization: 'Bearer cron-secret-cron-secret' }]) {
        expect((await call(make, { open: opened }, { body: { changes: [] }, headers })).status).toBe(401)
      }
      expect(opened).not.toHaveBeenCalled()
    } finally { vi.unstubAllEnvs() }
  })
  it('refuses other origins, other methods and bad bodies', async () => {
    expect((await call(syncEndpoint, { open, allowed }, { body: { changes: [] }, headers: { origin: 'https://evil.test' } })).status).toBe(403)
    expect((await call(syncEndpoint, { open, allowed }, { method: 'GET' })).status).toBe(405)
    expect((await call(syncEndpoint, { open, allowed }, { body: { changes: 'all' } })).status).toBe(400)
    expect((await call(configEndpoint, { open, allowed }, { body: { base: 0, change: { drop: 1 } } })).status).toBe(400)
  })
  it('says when there is no database, and logs the details of a failure but keeps them out of the reply', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    expect((await call(syncEndpoint, { open: () => null, allowed }, { body: { changes: [] } })).status).toBe(503)
    const r = await call(syncEndpoint, { open: () => Promise.reject(new TypeError('fetch failed', { cause: new Error('ENOTFOUND secret-host') })), allowed }, { body: { changes: [] } })
    expect(r.status).toBe(502)
    expect(JSON.stringify(r.body)).not.toContain('secret-host')
    expect(log).toHaveBeenCalledWith('Private database:', 'fetch failed (ENOTFOUND secret-host)')
    log.mockRestore()
  })
  it('serves and saves the config', async () => {
    expect((await call(configEndpoint, { open, allowed }, { method: 'GET' })).body).toEqual({ current: { id: 0, yaml: DEFAULT_YAML }, versions: [] })
    expect((await call(configEndpoint, { open, allowed }, { body: { base: 0, note: 'n', change: { yaml: DEFAULT_YAML } } })).body).toEqual({ version: 1, config: DEFAULT_CONFIG })
    expect((await call(configEndpoint, { open, allowed }, { method: 'GET', url: '/api/config?id=1' })).body).toMatchObject({ id: 1, note: 'n', yaml: DEFAULT_YAML })
    expect((await call(configEndpoint, { open, allowed }, { method: 'GET', url: '/api/config?id=2' })).status).toBe(404)
  })
})

it('a database from before splits gets the new column, and keeps what it holds', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'advofin-')), url = `file:${join(dir, 'old.db').replaceAll('\\', '/')}`
  const old = createClient({ url })
  await old.batch(['CREATE TABLE entries (id TEXT PRIMARY KEY, account TEXT NOT NULL, instrument_id TEXT NOT NULL, isin TEXT, name TEXT NOT NULL, side TEXT NOT NULL, date TEXT, quantity INTEGER NOT NULL, amount_paise INTEGER NOT NULL, charges_paise INTEGER NOT NULL, added_at INTEGER NOT NULL, source TEXT NOT NULL)', "INSERT INTO entries VALUES ('a', 'Groww', 'NSE:TCS', NULL, 'TCS', 'buy', '2026-01-05', 10, 100, 0, 1, 'manual')"], 'write')
  old.close()
  // Twice: the second time there is nothing left to do.
  for (let i = 0; i < 2; i++) {
    const now = await openDb(url)
    expect((await sync(now, [], true)).entries).toEqual([{ id: 'a', account: 'Groww', instrumentId: 'NSE:TCS', name: 'TCS', side: 'buy', date: '2026-01-05', quantity: 10, amountPaise: 100, chargesPaise: 0, addedAt: 1, source: 'manual' }])
    now.close()
  }
  try { rmSync(dir, { recursive: true, force: true }) } catch { /* Windows can hold the file a little longer; it is only a leftover. */ }
})
