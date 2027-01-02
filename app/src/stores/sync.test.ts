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
import { deleteLayout, layoutsFor, loadLayouts, ownLayout, sameSetup, saveLayout, useLayouts } from './layouts'
import { defaultItems } from '../domain/chartItems'
import { planImport } from '../domain/importing'
import { historyOf } from '../domain/tradeHistory'
import { holdingDue, tradeDue } from '../domain/ownSplits'
import { addEntry, answerSplit, applyImport, confirmAccount, forgetHoldings, loadHoldings, PASTED, removeEntry, setPool, useHoldings } from './holdings'
import { addExit, addReview, addTrade, answerTradeSplit, loadJournal, noteTrade, removeTrade, undoExit, useJournal } from './journal'
import { signOutHere } from './app'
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
  await Promise.all([db.shortlist.clear(), db.scanners.clear(), db.layouts.clear(), db.entries.clear(), db.outbox.clear(), db.settings.clear()])
  await loadWatchlist()
  await loadLayouts()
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

describe('chart layouts', () => {
  const setup = { items: defaultItems(), tf: '1W' as const }
  const names = () => useLayouts.getState().layouts.map(l => l.name)
  const remoteNames = async () => (await sync(server, [])).layouts.map(l => l.name)

  it('are saved here, shared, and come back as they were', async () => {
    await saveLayout('  Weekly ', null, setup)
    await syncNow()
    expect(await remoteNames()).toEqual(['Weekly'])
    await db.layouts.clear()
    await syncNow()
    await loadLayouts()
    const [l] = useLayouts.getState().layouts
    expect(l).toMatchObject({ name: 'Weekly', instrumentId: null })
    expect(sameSetup(l, setup)).toBe(true)
    expect(sameSetup(l, { ...setup, tf: '1D' })).toBe(false)
    await deleteLayout(l.id)
    await syncNow()
    expect([names(), await remoteNames()]).toEqual([[], []])
  })
  it('replace one of the same name, but not one for another stock', async () => {
    await saveLayout('Trend', null, setup)
    await saveLayout('trend', null, { ...setup, items: [] })
    await saveLayout('Trend', 'NSE:A', setup)
    expect(useLayouts.getState().layouts.map(l => [l.name, l.instrumentId, l.items.length])).toEqual(expect.arrayContaining([['trend', null, 0], ['Trend', 'NSE:A', 3]]))
    expect(names()).toHaveLength(2)
  })
  it('for one stock show only there, and the last saved is what it opens with', async () => {
    vi.useFakeTimers({ now: 1000, toFake: ['Date'] })
    try {
      await saveLayout('All', null, setup)
      await saveLayout('First', 'NSE:A', setup)
      vi.setSystemTime(2000)
      await saveLayout('Alpha', 'NSE:A', setup)
      vi.setSystemTime(3000)
      await saveLayout('First', 'NSE:A', { ...setup, items: [] })
    } finally { vi.useRealTimers() }
    const { layouts } = useLayouts.getState()
    expect(layoutsFor(layouts, 'NSE:A').map(l => l.name)).toEqual(['Alpha', 'First', 'All'])
    expect(layoutsFor(layouts, 'NSE:B').map(l => l.name)).toEqual(['All'])
    expect(ownLayout(layouts, 'NSE:A')?.name).toBe('First')
    expect(ownLayout(layouts, 'NSE:B')).toBeUndefined()
  })
  it('leave out an indicator this app does not have, without losing it from what is saved', async () => {
    const value = { id: 'x', name: 'New', instrumentId: null, timeframe: '9Z', items: [{ study: 'from-the-future', params: { a: 1 }, color: 'gold' }, ...setup.items], savedAt: 1 }
    await sync(server, [{ table: 'layouts', op: 'put', value }])
    await syncNow()
    await loadLayouts()
    expect(useLayouts.getState().layouts[0]).toMatchObject({ tf: '1D', items: setup.items })
    expect(await db.layouts.get('x')).toEqual(value)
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

describe('holdings', () => {
  const buy = { account: 'Groww', instrumentId: 'NSE:TCS', name: 'TCS', side: 'buy' as const, date: '2026-01-05', quantity: 10, amountPaise: 3_000_000, chargesPaise: 0 }
  const open = () => { h.post = async (c: unknown[]) => wire(await sync(server, wire(c), true)) }
  const sent = async () => { await syncNow(); await loadHoldings() }
  const kept = async () => (await sync(server, [], true)).entries!
  beforeEach(loadHoldings)
  afterEach(async () => { await db.entries.clear(); await db.settings.clear(); await loadHoldings() })

  it('are not known to be allowed until the server says so', async () => {
    expect(useHoldings.getState().open).toBeNull()
    await sent()
    expect(useHoldings.getState().open).toBe(false)
    open()
    await sent()
    expect(useHoldings.getState().open).toBe(true)
  })
  it('are saved here at once and then in the private database, and removed from both', async () => {
    open()
    expect(await addEntry(buy)).toBeNull()
    expect(await addEntry({ ...buy, account: ' groww ', side: 'sell', date: '2026-02-05', quantity: 4 })).toBeNull()
    expect(useHoldings.getState().positions).toMatchObject([{ account: 'Groww', quantity: 6, costPaise: 1_800_000 }])
    await sent()
    expect((await kept()).map(e => [e.side, e.account])).toEqual([['buy', 'Groww'], ['sell', 'Groww']])
    await removeEntry(useHoldings.getState().entries.find(e => e.side === 'sell')!.id)
    await sent()
    expect(await kept()).toHaveLength(1)
    expect(useHoldings.getState().positions).toMatchObject([{ quantity: 10 }])
  })
  it('follow a split once, though two devices answer, and go back when it is removed', async () => {
    open()
    const e = { date: '2026-06-10', factor: 0.2, what: 'Split, ₹10 to ₹2' }
    await addEntry(buy)
    const [p] = useHoldings.getState().positions
    const due = holdingDue(p, [e], 25)!
    await answerSplit(p, due, true)
    await answerSplit(p, due, true)
    await sent()
    expect(await kept()).toHaveLength(2)
    expect(useHoldings.getState().positions).toMatchObject([{ quantity: 50, costPaise: 3_000_000 }])
    await removeEntry(useHoldings.getState().entries.find(x => x.side === 'split')!.id)
    expect(useHoldings.getState().positions).toMatchObject([{ quantity: 10 }])
    expect(await addTrade({ account: 'paper', instrumentId: 'NSE:TCS', name: 'TCS', strategy: null, opened: '2026-06-01', quantity: 10, amountPaise: 100_000, chargesPaise: 0, stopPaise: 9500, targetsPaise: [11_000], riskPaise: 5000, note: '' })).toBeNull()
    const t = useJournal.getState().trades[0]
    expect(await answerTradeSplit(t.id, tradeDue(t, [e], 25)!, true)).toBeNull()
    await sent()
    expect((await sync(server, [], true)).trades).toMatchObject([{ quantity: 50, stopPaise: 1900, splits: [{ date: '2026-06-10', get: 5, per: 1 }] }])
    await removeTrade(t.id)
    await sent()
  })
  it('refuse a sale of more than there is, and save nothing', async () => {
    expect(await addEntry({ ...buy, side: 'sell' })).toMatch(/10 more than you held in Groww/)
    expect(await pendingChanges()).toEqual([])
  })
  it('imported on two devices are counted once, and replace what was entered by hand', async () => {
    open()
    const load = async (quantity: number) => applyImport('Groww', 'breeze', planImport([{ code: 'T', isin: 'INE1', instrumentId: 'NSE:TCS', name: 'TCS', quantity, averagePaise: 100 }], useHoldings.getState().positions, 'breeze'))
    await addEntry(buy)
    await load(12)
    await sent()
    expect(await kept()).toMatchObject([{ side: 'held', date: null, quantity: 12, amountPaise: 1200, source: 'breeze' }])
    // The other device has not seen that yet.
    await db.entries.clear()
    await loadHoldings()
    await load(15)
    await sent()
    expect(useHoldings.getState().positions).toMatchObject([{ quantity: 15, costPaise: 1500 }])
    expect(await kept()).toHaveLength(1)
  })
  it('imported with their trades keep dates and a demerger on the server, also from two devices', async () => {
    open()
    const trades = historyOf([{ code: 'T', side: 'buy', date: '2024-12-19', quantity: 10, amountPaise: 100_000, chargesPaise: 50 }], () => ({ instrumentId: 'NSE:TMPV', name: 'Tata', isin: 'INE1' }), {
      account: 'Groww', source: 'breeze', addedAt: 1, eventsOf: () => undefined, jumpPct: 25, demergers: [{ from: 'NSE:TMPV', to: 'NSE:TMCV', toName: 'Tata Motors', date: '2025-10-14', get: 1, per: 1, costPct: 30 }] })
    const rows = ['TMPV', 'TMCV'].map(s => ({ code: s, isin: null, instrumentId: `NSE:${s}`, name: s, quantity: 10, averagePaise: 1 }))
    const load = () => applyImport('Groww', 'breeze', planImport(rows, useHoldings.getState().positions, 'breeze', trades).filter(c => c.kind !== 'same'))
    await load()
    await sent()
    await db.entries.clear()
    await loadHoldings()
    await load()
    await sent()
    expect(await kept()).toHaveLength(3)
    expect(useHoldings.getState().positions.map(p => [p.instrumentId, p.quantity, p.costPaise, p.lots[0].date]).sort()).toEqual([['NSE:TMCV', 10, 30_000, '2024-12-19'], ['NSE:TMPV', 10, 70_000, '2024-12-19']])
  })
  it('pasted into two accounts are kept apart, and pasted again replace only their own', async () => {
    open()
    const load = async (account: string, quantity: number) => applyImport(account, PASTED, planImport([{ code: 'T', isin: 'INE1', instrumentId: 'NSE:TCS', name: 'TCS', quantity, averagePaise: 100 }], useHoldings.getState().positions.filter(p => p.account === account), PASTED))
    await load('Groww', 12)
    await load('Other', 5)
    await load('Groww', 15)
    await sent()
    expect(useHoldings.getState().positions.map(p => [p.account, p.quantity]).sort()).toEqual([['Groww', 15], ['Other', 5]])
    expect(await kept()).toHaveLength(2)
  })
  it('keep what they are for when an import replaces their entries, and leave with them', async () => {
    open()
    await addEntry(buy)
    await setPool('Groww', 'NSE:TCS', 'swing')
    await applyImport('Groww', 'breeze', planImport([{ code: 'T', isin: 'INE1', instrumentId: 'NSE:TCS', name: 'TCS', quantity: 12, averagePaise: 100 }], useHoldings.getState().positions, 'breeze'))
    await sent()
    expect(useHoldings.getState().pools).toMatchObject([{ account: 'Groww', instrumentId: 'NSE:TCS', pool: 'swing' }])
    await setPool('Groww', 'NSE:TCS', 'long')
    await sent()
    expect((await sync(server, [], true)).pools).toMatchObject([{ pool: 'long' }])
    expect((await sync(server, [])).pools).toBeNull()
    await forgetHoldings()
    expect(useHoldings.getState().pools).toEqual([])
  })
  it('remember when an account was last said to be right, on every device, and leave with it', async () => {
    open()
    await addEntry(buy)
    await confirmAccount('groww')
    await sent()
    const [check] = useHoldings.getState().checks
    expect(check).toMatchObject({ id: 'Groww', account: 'Groww' })
    expect((await sync(server, [], true)).checks).toEqual([check])
    expect((await sync(server, [])).checks).toBeNull()
    // Said again, or a list pasted that changes nothing: still one record, with the newer time.
    await new Promise(r => setTimeout(r, 2))
    await applyImport('Groww', PASTED, [])
    await sent()
    expect(useHoldings.getState().checks).toHaveLength(1)
    expect(useHoldings.getState().checks[0].checkedAt).toBeGreaterThan(check.checkedAt)
    await forgetHoldings()
    expect(useHoldings.getState().checks).toEqual([])
  })
  it('leave the device when signing out, except what the server does not have yet', async () => {
    open()
    await addEntry(buy)
    await forgetHoldings()
    expect(useHoldings.getState().entries).toHaveLength(1)
    await sent()
    await forgetHoldings()
    expect(useHoldings.getState()).toMatchObject({ entries: [], positions: [], open: null })
    expect(await kept()).toHaveLength(1)
  })
  it('do not come back with an answer that was on its way when you signed out', async () => {
    open()
    await addEntry(buy)
    await sent()
    vi.stubGlobal('fetch', async () => new Response('{}'))
    let answer: (() => void) | undefined
    const post = h.post as (c: unknown[]) => Promise<unknown>
    h.post = async (c: unknown[]) => { const r = await post(c); await new Promise<void>(go => { answer = go }); return r }
    const syncing = syncNow()
    await vi.waitFor(() => expect(answer).toBeDefined())
    expect(await signOutHere()).toBeNull()
    answer!()
    await syncing
    expect(await db.entries.count()).toBe(0)
    expect(useSync.getState().status).toBe('signedOut')
    vi.unstubAllGlobals()
  })
  it('stay when the server could not be told, as the next sync would bring them back', async () => {
    open()
    await addEntry(buy)
    await sent()
    vi.stubGlobal('fetch', async () => { throw new TypeError('offline') })
    expect(await signOutHere()).toMatch(/still signed in/)
    expect(await db.entries.count()).toBe(1)
    vi.unstubAllGlobals()
  })
})

describe('the trade journal', () => {
  const bought = {
    account: 'real' as const, instrumentId: 'NSE:TCS', name: 'TCS', strategy: null, opened: '2026-01-05', quantity: 10, amountPaise: 100_000, chargesPaise: 0,
    stopPaise: 9500, targetsPaise: [11_000], riskPaise: 5000, note: '',
  }
  const sale = { date: '2026-01-09', quantity: 4, amountPaise: 44_000, chargesPaise: 0 }
  const trades = () => useJournal.getState().trades
  const kept = async () => (await sync(server, [], true)).trades!
  const sent = async () => { await syncNow(); await loadHoldings(); await loadJournal() }
  beforeEach(async () => { h.post = async (c: unknown[]) => wire(await sync(server, wire(c), true)); await loadJournal() })
  afterEach(async () => { await db.trades.clear(); await db.settings.clear(); await loadHoldings(); await loadJournal() })

  it('keeps a trade, its sales and notes here at once and then in the private database', async () => {
    expect(await addTrade(bought)).toBeNull()
    const [{ id }] = trades()
    expect(await addExit(id, sale)).toBeNull()
    expect(await addExit(id, { ...sale, quantity: 7 })).toBe('That is 1 more than this trade has left.')
    expect(await noteTrade(id, 'too early')).toBeNull()
    await sent()
    expect(await kept()).toMatchObject([{ id, exits: [sale], note: 'too early', configVersion: null }])
    expect(await undoExit(id)).toBeNull()
    await sent()
    expect(await kept()).toMatchObject([{ exits: [] }])
    await removeTrade(id)
    await sent()
    expect([trades(), await kept()]).toEqual([[], []])
    expect(await noteTrade(id, 'x')).toMatch(/no longer there/)
  })
  it('keeps a review, and refuses one that says nothing', async () => {
    await addTrade(bought)
    await addExit(trades()[0].id, sale)
    expect(await addReview('oops')).toMatch(/at least 100/)
    expect(await addReview('I bought before the close confirmed the breakout. '.repeat(3))).toBeNull()
    await sent()
    // 440 for 4 shares that cost 400.
    expect((await sync(server, [], true)).reviews).toMatchObject([{ resultPaise: 4000, text: expect.stringMatching(/^I bought before/) }])
    expect((await sync(server, [])).reviews).toBeNull()
    await forgetHoldings()
    expect(useJournal.getState().reviews).toEqual([])
  })
  it('refuses a stop above the price, and saves nothing', async () => {
    expect(await addTrade({ ...bought, stopPaise: 12_000 })).toMatch(/below the price/)
    expect(await pendingChanges()).toEqual([])
  })
  it('leaves the device when signing out, except what the server does not have yet', async () => {
    await addTrade(bought)
    await forgetHoldings()
    expect(trades()).toHaveLength(1)
    await sent()
    await forgetHoldings()
    expect(trades()).toEqual([])
    expect(await kept()).toHaveLength(1)
  })
})
