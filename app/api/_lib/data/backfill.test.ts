import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG } from '../../../src/config/schema.js'
import { describe as words } from '../jobs/olderPrices.js'
import bseOld from '../sources/bseOld.js'
import nseOld from '../sources/nseOld.js'
import type { ActionSource, IndexSource, OldPriceSource, PriceSource, Source } from '../source.js'
import { OLDER_INDEX, shardOf, type ArchiveStock, type OlderIndex, type Shard } from './archive.js'
import { STATE, backfill, sourceFor, type ArchiveState, type BackfillOptions } from './backfill.js'
import type { DayRow, Exchange } from './history.js'
import type { Deps } from './ingest.js'
import { emptyManifest, memoryStore } from './store.js'

const weekday = (d: string) => ![0, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay())
const LATEST = '2016-03-10'
let store: ReturnType<typeof memoryStore>
let clock: number
let asked: string[]
/** What an exchange answers for a day, instead of its file. */
let instead: (ex: Exchange, date: string) => number | 'broken' | null
let listStatus: number

/** Prices that go up a little each day; NSE begins in 2014, BSE in 2015. */
const rows = (ex: Exchange, date: string): DayRow[] => ['A', 'B', 'C', 'D', 'E', 'F'].map((sym, i) => {
  const c = 10_000 + i, half = sym === 'A' && date >= '2015-06-01'
  return { id: `${ex}:${sym}`, ex, sym, isin: `INE00${i}A01011`, o: half ? c / 2 : c, h: c, l: 1, c: half ? c / 2 : c, pc: half && date > '2015-06-01' || half ? c / 2 : c, v: 10 }
})
const prices = (ex: Exchange, kind: 'prices' | 'old-prices') => ({
  id: `${ex}-${kind}`, label: ex, kind, exchange: ex, until: '2015-12-31',
  fetch: async (_: unknown, date: string) => {
    asked.push(`${ex} ${date} ${kind}`)
    clock += 1000
    const other = instead(ex, date)
    if (other === 'broken') throw new Error('The zip file is unusable')
    const has = weekday(date) && date >= (ex === 'NSE' ? '2014-01-01' : '2015-01-01')
    return { status: other ?? (has ? 200 : 404), text: date, name: '' }
  },
  parse: ({ text }: { text: string }) => ({ date: text, rows: rows(ex, text), unknown: {} }),
}) as unknown as PriceSource | OldPriceSource
const list: ActionSource = {
  id: 'corporate-actions', label: 'list', kind: 'actions',
  fetch: async (_, date, _c, from) => { asked.push(`list ${from} ${date}`); return [{ status: listStatus, json: null }] },
  parse: ([{ status }]) => { if (status !== 200) throw new Error(`HTTP ${status}`); return [{ symbol: 'A', isin: 'INE000A01011', actions: [{ kind: 'bonus', exDate: '2015-06-01', free: 1, held: 1 }] }] },
}
const levels: IndexSource = {
  id: 'levels', label: 'levels', kind: 'indices',
  fetch: async (_, date, _c, from) => { asked.push(`list levels ${from} ${date}`); return listStatus },
  // Newest piece first, as they are asked for, and none for before it began.
  parse: raw => (raw === 200 ? [{ id: 'I', name: 'I', bars: [['2016-01-04', 2, 2, 2, 2]] }, { id: 'I', name: 'I', bars: [['2014-01-01', 1, 1, 1, 1]] }, { id: 'I', name: 'I', problem: 'no bars returned' }] : [{ id: 'I', name: 'I', problem: `HTTP ${raw}` }]),
}
const SOURCES: Source[] = [levels, prices('NSE', 'prices'), prices('BSE', 'prices'), prices('NSE', 'old-prices'), prices('BSE', 'old-prices'), list]

const run = (o: Partial<BackfillOptions> = {}) =>
  backfill({ store, now: () => clock } as unknown as Deps, { market: DEFAULT_CONFIG.market, archive: { ...DEFAULT_CONFIG.archive, fromYear: 2012 }, budgetMs: 1e9, ...o }, SOURCES)
const state = async () => (await store.getJson<ArchiveState>(STATE))!
async function stock(id: string): Promise<{ s: ArchiveStock; dates: string[] }> {
  const { built } = (await state()).ex[id.slice(0, 3) as Exchange]!
  const shard = (await store.getJson<Shard>(built!.shards[shardOf(id, built!.count)]!))!
  return { s: shard.stocks[id], dates: shard.dates }
}
const latest = (date: string) => store.putManifest({ ...emptyManifest(), latestDate: date, latest: { NSE: date, BSE: date } })

beforeEach(async () => {
  store = memoryStore()
  clock = Date.parse('2016-03-11T00:00:00Z')
  asked = []
  instead = () => null
  listStatus = 200
  await latest(LATEST)
})

describe('the older prices', () => {
  it('go back to where each exchange begins, with splits, and then there is nothing to do', async () => {
    const r = await run()
    expect(r).toMatchObject({ state: 'done', worked: true })
    expect(r.exchanges.map(x => [x.ex, x.built?.from, x.built?.to, x.built?.stocks])).toEqual([['NSE', '2014-01-01', LATEST, 6], ['BSE', '2015-01-01', LATEST, 6]])
    const { s, dates } = await stock('NSE:A')
    expect(dates[0]).toBe('2014-01-01')
    expect(dates.at(-1)).toBe(LATEST)
    expect(s.c).toHaveLength(dates.length)
    expect(s.f).toEqual([['2015-06-01', 1, 2, 'Bonus 1:1']])
    expect((await stock('BSE:A')).s.f).toEqual([['2015-06-01', 1, 2, 'Bonus 1:1']])
    // The older files up to the day they are for, then the present ones, and the newest year first.
    expect(asked).toContain('NSE 2015-12-31 old-prices')
    expect(asked).toContain('NSE 2016-01-01 prices')
    expect(asked.slice(0, 2)).toEqual([`list levels 2012-01-01 ${LATEST}`, 'NSE 2016-01-01 prices'])
    // Only what is in use is kept: the state, the list, three and two years, and the shards.
    const st = await state()
    const used = [STATE, OLDER_INDEX, st.indices!.file, st.list!.file, ...Object.values(st.ex).flatMap(x => [...Object.values(x!.years).map(y => y.file), ...x!.built!.shards])].filter(f => !!f)
    expect([...store.files.keys()].sort()).toEqual([...new Set(used)].sort())
    expect((await store.getJson<OlderIndex>(OLDER_INDEX))!.ex.BSE).toEqual({ from: '2015-01-01', to: LATEST, files: st.ex.BSE!.built!.shards })
    expect(await store.getJson((await store.getJson<OlderIndex>(OLDER_INDEX))!.indices!)).toEqual({ date: LATEST, items: [{ id: 'I', name: 'I', bars: [['2014-01-01', 1, 1, 1, 1], ['2016-01-04', 2, 2, 2, 2]] }] })
    asked = []
    const puts = store.puts()
    expect(await run()).toMatchObject({ state: 'done', worked: false })
    expect([asked, store.puts()]).toEqual([[], puts])
  })

  it('give the same when stopped and continued many times, without asking twice', async () => {
    await run()
    const once = [await stock('NSE:A'), await stock('BSE:C')], days = asked.filter(a => !a.startsWith('list')).sort()
    store = memoryStore()
    await latest(LATEST)
    asked = []
    clock = Date.parse('2016-03-11T00:00:00Z')
    let calls = 1
    while ((await run({ budgetMs: 150_000 })).state === 'more') if (++calls > 60) throw new Error('it does not get anywhere')
    expect(calls).toBeGreaterThan(5)
    expect([await stock('NSE:A'), await stock('BSE:C')]).toEqual(once)
    expect(asked.filter(a => !a.startsWith('list')).sort()).toEqual(days)
  })

  it('leave out a broken day, and read its year again when built again', async () => {
    instead = (ex, d) => (ex === 'NSE' && d === '2015-03-03' ? 'broken' : null)
    const r = await run()
    expect(r.state).toBe('done')
    expect(words(r).warnings).toContain('NSE: the files of 2015-03-03 could not be used')
    expect((await stock('NSE:B')).dates).not.toContain('2015-03-03')
    instead = () => null
    asked = []
    expect((await run({ rebuild: true })).state).toBe('done')
    expect((await stock('NSE:B')).dates).toContain('2015-03-03')
    expect(asked.some(a => a.startsWith('NSE 2014') || a.startsWith('BSE'))).toBe(false)
  })

  it('stop asking an exchange that refuses, let the other go on, and lose nothing', async () => {
    instead = (ex, d) => (ex === 'BSE' && d < '2016-01-01' && d >= '2015-05-05' ? 403 : null)
    const r = await run()
    expect(r.state).toBe('failed')
    expect(asked.filter(a => a.startsWith('BSE 2015-05')).length).toBeLessThanOrEqual(10)
    expect(r.exchanges.find(x => x.ex === 'BSE')?.error).toBe('BSE: HTTP 403 (2015-05-07)')
    expect((await state()).ex.NSE!.built).toBeTruthy()
    instead = () => null
    expect((await run()).state).toBe('done')
    expect((await stock('BSE:B')).dates).toContain('2015-05-05')
  })

  it('do not take silence for the beginning', async () => {
    instead = (ex, d) => (ex === 'NSE' && d >= '2015-04-01' && d < '2016-01-01' ? 404 : null)
    expect((await run()).exchanges[0]).toMatchObject({ error: 'no file for any day after 2015-03-31', open: true })
    // Nothing at all any more, from the turn of a year.
    let silent = false
    instead = (ex, d) => { if (ex === 'NSE' && d.startsWith('2014')) silent = true; return ex === 'NSE' && silent ? 404 : null }
    expect((await run()).exchanges[0].error).toBe('no file for any day of 2014, nor for 2015-01-01, which it had before')
    instead = () => null
    expect((await run()).state).toBe('done')
    expect((await stock('NSE:B')).dates[0]).toBe('2014-01-01')
  })
  it('say so when an exchange has no file at all', async () => {
    instead = ex => (ex === 'BSE' ? 404 : null)
    const r = await run()
    expect(r.exchanges.find(x => x.ex === 'BSE')?.error).toBe('no file for any day after 2015-12-31')
    expect(asked.filter(a => a.startsWith('BSE')).length).toBeLessThan(20)
  })

  it('do without the list of splits, and say so', async () => {
    listStatus = 403
    const r = await run()
    expect(r.state).toBe('done')
    expect((await stock('NSE:A')).s.f).toEqual([['2015-06-01', 1, 2]])
    expect(words(r).warnings?.[0]).toMatch(/list of splits could not be read in full \(HTTP 403, for 2016\)/)
    expect(asked.filter(a => a.startsWith('list 2'))).toHaveLength(1)
    expect(words(r).warnings?.at(-1)).toMatch(/index levels could not be read: HTTP 403/)
    // Only those are asked for again.
    listStatus = 200
    asked = []
    expect((await run()).state).toBe('done')
    expect(asked).toEqual([`list levels 2012-01-01 ${LATEST}`])
    expect((await store.getJson<OlderIndex>(OLDER_INDEX))!).toMatchObject({ indices: expect.any(String), ex: { NSE: expect.anything() } })
  })

  it('add the time since after the days in the settings, keeping the old ones until then', async () => {
    await run()
    await latest('2016-12-01')
    expect((await run()).worked).toBe(false)
    await latest('2017-01-05')
    asked = []
    const before = (await state()).ex.NSE!.built!
    expect((await run({ budgetMs: 50_000 })).state).toBe('more')
    expect((await state()).ex.NSE!.built).toEqual(before)
    expect((await run()).state).toBe('done')
    expect((await stock('NSE:B')).dates.at(-1)).toBe('2017-01-05')
    expect(asked.filter(a => a.startsWith('NSE')).some(a => a < `NSE ${LATEST}`)).toBe(false)
  })

  it('begin no part that does not fit in the time left', async () => {
    while ((await run({ budgetMs: 5_000_000 })).state === 'more') { /* until all is built once */ }
    const st = await state()
    for (const e of Object.values(st.ex)) { e!.open = true; e!.built = undefined; e!.matches = undefined }
    await store.putJson(STATE, st)
    // A year's file takes 15 seconds to read here, so NSE's three years make a part of 45 seconds.
    const { getJson } = store
    store.getJson = async <T>(file: string) => { if (/older\/(NSE|BSE)-\d{4}-/.test(file)) clock += 15_000; return getJson<T>(file) }
    let calls = 0, longest = 0
    for (let more = true; more;) {
      const from = clock
      more = (await run({ budgetMs: 240_000 })).state === 'more'
      longest = Math.max(longest, clock - from)
      if (++calls > 20) throw new Error('it does not get anywhere')
    }
    expect(calls).toBeGreaterThan(1)
    expect(longest).toBeLessThanOrEqual(240_000)
  })
  it('begin building again when the rules changed halfway, and read the list again', async () => {
    await run()
    const st = await state(), nse = st.ex.NSE!
    await store.putJson('older/NSE-part0-999.json.gz', { version: 1, dates: [], stocks: {} })
    nse.open = true
    nse.building = { round: 3, shards: ['older/NSE-part0-999.json.gz'], stocks: 0, unknown: 0, gaps: [], doubts: 0, examples: [] }
    delete st.list!.rules
    await store.putJson(STATE, st)
    asked = []
    expect((await run()).state).toBe('done')
    expect(asked.some(a => a.startsWith('list 2016'))).toBe(true)
    expect(store.files.has('older/NSE-part0-999.json.gz')).toBe(false)
    expect((await state()).ex.NSE!.built!.stocks).toBe(6)
    expect((await stock('NSE:A')).s.f).toEqual([['2015-06-01', 1, 2, 'Bonus 1:1']])
  })
  it('read a year again whose file is gone', async () => {
    await run()
    store.files.delete((await state()).ex.NSE!.years['2015'].file!)
    expect((await run({ rebuild: true })).state).toBe('failed')
    expect((await run()).state).toBe('done')
    expect((await stock('NSE:B')).dates).toContain('2015-07-01')
  })

  it('wait for the first market data', async () => {
    store = memoryStore()
    expect(words(await run())).toEqual({ state: 'failed', summary: 'There are no prices yet. Update the market data first.' })
  })
})

it('reads the real files of both exchanges into the archive', async () => {
  const zip = (n: string) => new Uint8Array(readFileSync(fileURLToPath(new URL(`../../../../docs/samples/${n}`, import.meta.url))))
  const files: Record<string, Uint8Array> = { 'cm15JAN2015bhav.csv.zip': zip('cm15JAN2015bhav.csv.zip'), 'EQ150115_CSV.ZIP': zip('EQ150115_CSV.ZIP') }
  await latest('2015-01-15')
  const net = { fetchBytes: async (url: string) => { const bytes = files[url.split('/').at(-1)!]; return bytes ? { status: 200, bytes } : { status: 404, bytes: new Uint8Array() } } }
  const r = await backfill({ store, now: () => clock, ...net } as unknown as Deps, { market: DEFAULT_CONFIG.market, archive: { ...DEFAULT_CONFIG.archive, fromYear: 2015 }, budgetMs: 1e9 }, [nseOld, bseOld, list])
  expect(r.exchanges.map(x => [x.ex, x.built?.stocks, x.built?.unknown])).toEqual([['NSE', 1505, 0], ['BSE', 3022, 3022]])
  expect((await stock('NSE:20MICRONS')).s).toMatchObject({ isin: 'INE144J01027', c: [4565] })
  expect((await stock('NSE:NIFTYBEES')).s.isin).toMatch(/^INF/)
  expect(sourceFor([nseOld, bseOld, ...SOURCES], 'NSE', '2015-01-15')).toBe(nseOld)
})
