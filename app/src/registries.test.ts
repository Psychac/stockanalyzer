import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registry } from '../api/_lib/registry'
import { indexSource, writeIndex } from '../vite/registries'
import type { Indicator } from './domain/indicator'
import type { Candle, Instrument } from './domain/types'
import { sessionOpen } from './domain/time'
import type { ProviderEntry } from './providers/entry'

vi.hoisted(() => { Object.assign(globalThis, { location: { hash: '' }, document: { visibilityState: 'visible' } }) })

/** A Wednesday in market hours, so quotes are polled. */
const NOW = Date.parse('2026-12-23T11:00:00+05:30')

/** The two dummies, each written the way a real module would be. Nothing else in the app knows of them. */
vi.mock('./domain/indicators/index', async original => {
  const dummy: Indicator = {
    id: 'dummy-indicator', order: 999,
    fields: [{ id: 'midpoint', label: 'Bar midpoint', group: 'Trend', unit: 'price', params: [], compute: c => c.candles.map(x => (x.h + x.l) / 2) }],
    studies: [{ id: 'midpoint', label: 'Midpoint', about: 'The middle of each bar.', warmup: () => 0, on: [{}], pane: 'price', plots: [{ type: 'line', field: 'midpoint' }] }],
  }
  return { default: [...(await original<{ default: Indicator[] }>()).default, dummy] }
})
vi.mock('./providers/entries/index', async original => {
  const bar = (date: string, c: number): Candle => ({ t: sessionOpen(date), o: c, h: c, l: c, c, v: 1, closed: true })
  const dummy: ProviderEntry = {
    id: 'dummy', label: 'Dummy broker', short: 'Dummy', pollMs: 5_000,
    create: () => ({
      id: 'dummy', label: 'Dummy broker', isLive: true,
      connect: async () => undefined, disconnect: async () => undefined, getConnectionStatus: () => ({ state: 'connected', since: 0 }),
      getHistoricalCandles: async i => ({ instrument: i, timeframe: '1D', candles: [bar('2026-12-21', 10), bar('2026-12-22', 11)], source: 'dummy', asOf: NOW }),
      getQuotes: async (list: Instrument[]) => list.map(i => ({ instrumentId: i.id, ltp: 12, prevClose: 11, at: NOW, source: 'dummy' })),
    }),
  }
  return { default: [...(await original<{ default: ProviderEntry[] }>()).default, dummy] }
})
vi.mock('./db/db', () => {
  const nothing = async () => undefined
  return { cacheFor: () => ({ get: nothing, put: nothing }), marketCache: { get: nothing, put: nothing }, DEFAULT_SETTINGS: {}, saveDataSource: nothing, db: {} }
})

import { defaultItems, itemLabel } from './domain/chartItems'
import { FIELDS, INDICATORS, STUDIES } from './domain/fields'
import { FIELD_GROUPS } from './domain/indicator'
import { PRESETS, duplicateScanner } from './domain/presets'
import { evalNode, fieldOperand as f, makeContext, newGroup, newRule, validateRule, validateTree } from './domain/scanner'
import { PROVIDERS } from './providers/registry'
import { setSource } from './stores/app'
import { useLive } from './stores/live'
import { useWatchlist } from './stores/watchlist'
import { SOURCES } from '../api/_lib/data/ingest'

describe('registry', () => {
  it('finds entries by id and lists them by order, unordered ones last', () => {
    const r = registry('thing', [{ id: 'c' }, { id: 'b', order: 2 }, { id: 'a', order: 1 }, { id: 'd' }])
    expect(r.list.map(e => e.id)).toEqual(['a', 'b', 'c', 'd'])
    expect(r.get('b')).toEqual({ id: 'b', order: 2 })
    expect(r.get('toString')).toBeUndefined()
  })
  it('refuses two entries with one id', () => {
    expect(() => registry('thing', [{ id: 'a' }, { id: 'a' }])).toThrow('Two thing entries have the id "a"')
  })
})

describe('the index of a registry folder', () => {
  let dir = ''
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'registry-')) })
  afterEach(() => rmSync(dir, { recursive: true }))

  it('picks up a new file, and drops a deleted one', () => {
    writeFileSync(join(dir, 'one.ts'), '')
    expect(writeIndex(dir)).toBe(true)
    expect(writeIndex(dir)).toBe(false)
    writeFileSync(join(dir, 'two-b.tsx'), '')
    expect(writeIndex(dir)).toBe(true)
    expect(readFileSync(join(dir, 'index.ts'), 'utf8')).toContain("import _two_b from './two-b.js'\n\nexport default [_one, _two_b]\n")
    rmSync(join(dir, 'one.ts'))
    writeIndex(dir)
    expect(readFileSync(join(dir, 'index.ts'), 'utf8')).not.toContain('_one')
  })
  it('does not count a Windows line ending as a change', () => {
    writeFileSync(join(dir, 'one.ts'), '')
    writeFileSync(join(dir, 'index.ts'), indexSource(['one.ts']).replaceAll('\n', '\r\n'))
    expect(writeIndex(dir)).toBe(false)
  })
  it('ignores tests, itself and anything that is not a module', () => {
    expect(indexSource(['index.ts', 'a.test.ts', 'notes.md', '.hidden.ts'])).toContain('export default []')
  })
})

describe('what is registered', () => {
  it('has the built-in entries, in their usual order', () => {
    expect(PROVIDERS.list.map(p => p.id)).toEqual(['fyers', 'breeze', 'demo', 'dummy'])
    expect(SOURCES.list.map(s => s.id)).toEqual(['nse', 'corporate-actions', 'bse', 'surveillance', 'nse-indices', 'upstox-indices', 'companies', 'holidays', 'nse-old', 'bse-old'])
    expect(PRESETS.map(p => p.id.slice(7))).toEqual(['breakout', 'pullback', 'momentum', 'reversal', 'positional', 'vwap', 'quality'])
    expect(STUDIES.list.map(s => s.id)).toEqual(['sma', 'ema', 'vwap', 'bollinger', 'supertrend', 'volume', 'delivery', 'rsi', 'macd', 'atr', 'midpoint'])
  })
  // Saved scanners and chart choices refer to these ids, so losing one breaks what is on people's devices.
  it('still has every field saved scanners can refer to', () => {
    const ids = ['close', 'open', 'high', 'low', 'volume', 'tradedValue', 'avgTradedValue', 'pctChange', 'gap', 'relVolume', 'delivery', 'avgDelivery', 'sma', 'ema', 'vwap', 'rsi', 'macd', 'macdSignal', 'macdHist', 'atr', 'atrPct', 'highest', 'lowest', 'prevClose', 'relStrength', 'bollUpper', 'bollLower', 'supertrend', 'midpoint']
    expect(FIELDS.list.map(x => x.id).sort()).toEqual(ids.sort())
  })
  it('has no preset or study that uses a missing field', () => {
    for (const p of PRESETS) expect(validateTree(p.root, p.timeframe), p.id).toBeNull()
    for (const s of STUDIES.list) for (const plot of s.plots) expect(FIELDS.get(plot.field), `${s.id}: ${plot.field}`).toBeDefined()
  })
  it('keeps the list position out of copies of a built-in scanner', () => {
    expect(duplicateScanner(PRESETS[0])).not.toHaveProperty('order')
  })
})

describe('adding one module', () => {
  it('a dummy indicator can be scanned on, and drawn', () => {
    expect(INDICATORS.get('dummy-indicator')).toBeDefined()
    expect(FIELD_GROUPS).toContain(FIELDS.get('midpoint')!.group)
    expect(STUDIES.get('midpoint')).toMatchObject({ label: 'Midpoint' })
    expect(defaultItems().map(itemLabel)).toEqual(['SMA 50', 'SMA 200', 'Volume', 'Midpoint'])
    const rule = newRule({ left: f('close'), op: 'above', right: f('midpoint') })
    expect(validateRule(rule, '1D')).toBeNull()
    const candles: Candle[] = [{ t: NOW, o: 5, h: 10, l: 2, c: 7, v: 1, closed: true }]
    const instrument: Instrument = { id: 'NSE:X', exchange: 'NSE', symbol: 'X', name: 'X', sector: '', kind: 'equity' }
    const ctx = makeContext({ instrument, timeframe: '1D', candles, source: 'market', asOf: NOW }, null)
    expect(evalNode(ctx, newGroup('ALL', [rule]))).toMatchObject({ pass: true, children: [{ left: 7, right: 6 }] })
  })

  it('a dummy provider can be selected, and supplies live prices', async () => {
    vi.useFakeTimers({ now: NOW })
    try {
      useWatchlist.setState({ shortlist: [{ instrumentId: 'NSE:TCS', status: 'watching', note: '', addedAt: 1, source: 't' }] })
      await setSource('dummy')
      await vi.advanceTimersByTimeAsync(0)
      expect(useLive.getState()).toMatchObject({ marketStatus: 'ready', feed: { mode: 'live', updatedAt: NOW } })
      const tcs = useLive.getState().sets.get('NSE:TCS')
      expect(tcs?.source).toBe('dummy')
      expect(tcs?.candles.at(-1)?.c).toBe(12)
    } finally {
      useWatchlist.setState({ shortlist: [] })
      await setSource('market')
      vi.useRealTimers()
    }
  })
})
