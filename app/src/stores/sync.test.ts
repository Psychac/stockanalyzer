import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import type { Client } from '@libsql/client'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => {
  Object.assign(globalThis, { location: { hash: '' }, window: globalThis, addEventListener: () => undefined, document: { visibilityState: 'visible', addEventListener: () => undefined } })
  return { post: null as unknown, save: null as unknown }
})
vi.mock('../market/private', async original => ({
  ...(await original<typeof import('../market/private')>()),
  postChanges: (...a: unknown[]) => (h.post as (...a: unknown[]) => unknown)(...a),
  postConfig: (...a: unknown[]) => (h.save as (...a: unknown[]) => unknown)(...a),
}))

import { saveConfig as saveOnServer } from '../../api/_lib/private/config'
import { openDb } from '../../api/_lib/private/db'
import { sync } from '../../api/_lib/private/sync'
import { DEFAULT_CONFIG } from '../config/schema'
import { DEFAULT_SETTINGS, db, pendingChanges, record, saveSettings } from '../db/db'
import { PrivateError } from '../market/private'
import { loadConfig, setSettings, useConfig } from './config'
import { syncNow, useSync } from './sync'
import { addItem, loadWatchlist, removeItem, updateItem, useWatchlist } from './watchlist'

/** The real server code on a real database; only the network between them is left out. */
let server: Client
const add = (id: string, note = '') => ({ table: 'watchlist' as const, op: 'add' as const, value: { instrumentId: id, status: 'watching' as const, note, addedAt: 1, source: 't' } })
const wire = <T,>(x: T) => JSON.parse(JSON.stringify(x)) as T
const online = () => {
  h.post = async (c: unknown[]) => wire(await sync(server, wire(c)))
  h.save = async (change: never, note: string, base: number) => {
    const r = await saveOnServer(server, change, note, base)
    if (!r.ok) throw new PrivateError(r.error, 'failed')
    return wire({ version: r.id, config: r.config })
  }
}
const offline = () => { h.post = h.save = async () => { throw new PrivateError('Could not reach the server.', 'offline') } }
const local = async () => (await db.shortlist.toArray()).map(s => s.instrumentId).sort()
const remote = async () => (await sync(server, [])).watchlist.map(s => s.instrumentId).sort()

/** What version 3 of the app left on a device, before anything was shared. */
beforeAll(async () => {
  const old = new Dexie('stock-analyzer')
  old.version(3).stores({ shortlist: 'instrumentId, status, addedAt', scanners: 'id, name', scanRuns: 'id, ranAt', settings: 'key', candles: 'id, fetchedAt', credentials: 'key', market: 'ex' })
  await old.open()
  await old.table('shortlist').put({ instrumentId: 'NSE:OLD', status: 'ready', note: 'mine', addedAt: 3, source: 'x' })
  await old.table('scanners').put({ id: 's1', name: 'Mine', version: 2 })
  old.close()
})
beforeEach(async () => {
  server = await openDb(':memory:')
  online()
})
afterEach(async () => {
  await Promise.all([db.shortlist.clear(), db.scanners.clear(), db.outbox.clear(), db.settings.clear()])
  await loadWatchlist()
  await loadConfig()
  server.close()
})
afterAll(() => db.close())

describe('sharing the watchlist and scanners', () => {
  it('sends what the device held before sharing existed, once', async () => {
    expect((await pendingChanges()).map(p => p.change.op)).toEqual(['add', 'add'])
    await sync(server, [add('NSE:OTHER')])
    await syncNow()
    expect(await remote()).toEqual(['NSE:OLD', 'NSE:OTHER'])
    expect(await local()).toEqual(['NSE:OLD', 'NSE:OTHER'])
    expect((await db.scanners.toArray()).map(s => s.id)).toEqual(['s1'])
    expect(await pendingChanges()).toEqual([])
    expect(useSync.getState()).toMatchObject({ status: 'ok', pending: 0 })
  })
  it('keeps changes made offline and sends them later', async () => {
    offline()
    await addItem('NSE:A', 't')
    await updateItem('NSE:A', { note: 'hello' })
    await syncNow()
    expect(useSync.getState()).toMatchObject({ status: 'offline', pending: 2 })
    expect(await local()).toEqual(['NSE:A'])
    online()
    await syncNow()
    expect((await sync(server, [])).watchlist).toMatchObject([{ instrumentId: 'NSE:A', note: 'hello' }])
  })
  it('takes removals from another device, and sends its own', async () => {
    await record(add('NSE:A'), add('NSE:B'))
    await syncNow()
    await sync(server, [{ table: 'watchlist', op: 'delete', id: 'NSE:A' }])
    await loadWatchlist()
    await removeItem('NSE:B')
    await syncNow()
    expect(await local()).toEqual([])
    expect(await remote()).toEqual([])
  })
  it('does not lose a change made while a sync is on its way', async () => {
    h.post = async (c: unknown[]) => {
      const r = wire(await sync(server, wire(c)))
      if (!useWatchlist.getState().shortlist.length) await addItem('NSE:LATE', 't')
      return r
    }
    await syncNow()
    expect(await local()).toEqual(['NSE:LATE'])
    expect(await pendingChanges()).toHaveLength(1)
    await syncNow()
    expect(await remote()).toEqual(['NSE:LATE'])
  })
  it('keeps a refused change here, and stops rather than sending it for ever', async () => {
    await record(add('NSE:GOOD'), add('NSE:LONG', 'x'.repeat(20_001)))
    await syncNow()
    expect(await remote()).toEqual(['NSE:GOOD'])
    expect(await local()).toEqual(['NSE:GOOD', 'NSE:LONG'])
    expect(useSync.getState()).toMatchObject({ status: 'ok', pending: 1 })
  })
  it('sends a long queue in parts', async () => {
    await record(...Array.from({ length: 250 }, (_, i) => add(`NSE:S${i}`)))
    await syncNow()
    expect(await remote()).toHaveLength(250)
    expect(await pendingChanges()).toEqual([])
  })
})

describe('sharing the config', () => {
  it('brings the sizing of the first device along', async () => {
    await saveSettings({ ...DEFAULT_SETTINGS, capital: 123_000 })
    await loadConfig()
    await syncNow()
    expect(useConfig.getState()).toMatchObject({ version: 1, shared: true, values: { sizing: { capital: 123_000 } } })
  })
  it('does not let unusable values from an earlier version block sharing', async () => {
    await saveSettings({ ...DEFAULT_SETTINGS, riskPct: 150 })
    await loadConfig()
    expect(await setSettings({ ...DEFAULT_SETTINGS, riskPct: 150 })).toMatch(/riskPct/)
    await syncNow()
    expect(useConfig.getState()).toMatchObject({ version: null, shared: true, values: DEFAULT_CONFIG })
  })
  it('gives a second device the shared sizing, also when it is offline later', async () => {
    await saveOnServer(server, { section: 'sizing', values: { capital: 1 } }, '', 0)
    await saveSettings({ ...DEFAULT_SETTINGS, capital: 2 })
    await loadConfig()
    await syncNow()
    offline()
    useConfig.setState({ values: DEFAULT_CONFIG, version: null, shared: false })
    await loadConfig()
    expect(useConfig.getState()).toMatchObject({ version: 1, values: { sizing: { capital: 1 } } })
  })
  it('saves sizing as a version, and refuses offline or after another device saved', async () => {
    await syncNow()
    expect(await setSettings({ ...DEFAULT_SETTINGS, riskPct: 2 })).toBeNull()
    expect(useConfig.getState().version).toBe(1)
    await saveOnServer(server, { section: 'sizing', values: { riskPct: 3 } }, '', 1)
    expect(await setSettings({ ...DEFAULT_SETTINGS, riskPct: 4 })).toMatch(/another device/)
    offline()
    expect(await setSettings({ ...DEFAULT_SETTINGS, riskPct: 4 })).toMatch(/reach/)
    expect(useConfig.getState().values.sizing.riskPct).toBe(2)
    online()
    await syncNow()
    expect(useConfig.getState().values.sizing.riskPct).toBe(3)
  })
})
