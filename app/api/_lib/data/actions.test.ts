import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG } from '../../../src/config/schema.js'
import { toCandleSet } from '../../../src/market/client.js'
import { describe as describeRun } from '../jobs/ingest.js'
import source, { actionUrls } from '../sources/corporateActions.js'
import { ActionList, actionWords, actionsIn, doubtWords, markRows, parseActions, revise } from './actions.js'
import { adjustedOf, applyDay, emptyHistory, type DayRow, type History } from './history.js'
import { advance, type Deps } from './ingest.js'
import { parseNse } from './parse.js'
import { memoryStore } from './store.js'

const sample = (name: string) => readFileSync(fileURLToPath(new URL(`../../../../docs/samples/${name}`, import.meta.url)), 'utf8')
/** NSE's own list for December 2026. */
const real = JSON.parse(sample('nse-corporate-actions.json')) as Record<string, unknown>[]

describe("NSE's list", () => {
  it('gives the splits, bonuses and rights of December 2026, and nothing for dividends, buybacks and bonds', () => {
    expect(parseActions(real).map(l => [l.symbol, l.actions[0].exDate, l.actions.map(actionWords).join()])).toEqual([
      ['KAPSTON', '2026-12-10', 'Split, ₹5 to ₹1'], ['SPAL', '2026-12-10', 'Split, ₹10 to ₹2'], ['CHOICEIN', '2026-12-18', 'Bonus 1:1'],
      ['CAMLINFINE', '2026-12-18', 'Rights 51:290 @ Premium Rs 73/-'], ['BOSCHLTD', '2026-12-23', 'Split, ₹10 to ₹2'], ['BOSCHLTD', '2026-12-23', 'Bonus 3:1'],
      ['SBCL', '2026-12-24', 'Bonus 2:1'], ['ASMS', '2026-12-30', 'Rights 22:63 @ Premium Rs 3.60/-'],
    ])
  })
  it('reads other ways of saying it', () => {
    const kinds = (s: string) => actionsIn(s, '2026-12-10').map(a => (a.kind === 'other' ? 'other' : a.kind === 'split' ? `${a.from}>${a.to}` : `${a.free}:${a.held}`))
    expect(kinds('Bonus 1:1/Face Value Split (Sub-Division) - From Rs 10/- Per Share To Re 1/- Per Share')).toEqual(['1000>100', '1:1'])
    expect(kinds('Face Value Split From Rs.2/- To Rs.0.50/-')).toEqual(['200>50'])
    expect(kinds('Consolidation Of Shares From Re 1/- Per Share To Rs 10/- Per Share')).toEqual(['100>1000'])
    expect(kinds('Bonus 1:2 / Interim Dividend - Rs 3 Per Share')).toEqual(['1:2'])
    expect(kinds('Demerger')).toEqual(['other'])
    expect(kinds('Bonus 1:1 And Demerger')).toEqual(['1:1', 'other'])
    // Something is given, but not in shares, or not how much: never guessed.
    expect(kinds('Bonus Debentures 4:1')).toEqual(['other'])
    expect(kinds('Face Value Split')).toEqual(['other'])
    expect(kinds('Annual General Meeting/Dividend - Rs 12 Per Share')).toEqual([])
  })
  it('reads the lists of SME companies and of funds, each event once', () => {
    const r = (symbol: string, series: string, exDate: string, subject: string, isin: string) => ({ symbol, series, exDate, subject, isin })
    const sme = [r('CKKRETAIL', 'SM', '08-Dec-2026', 'BONUS 5:1', '488453'), r('PSRAJ', 'SM', '24-Jul-2026', 'FACE VALUE SPLIT (SUB-DIVISION) - FROM RS10/- PER SHARE TO RS 2/- PER SHARE', '477059')]
    const mf = ['EQ', 'BL'].map(s => r('GOLDADD', s, '28-Aug-2026', 'Face Value Split (Sub-Division) - From Rs 10/- Per Unit To Re 1/- Per Unit', 'INF740KA1SW3'))
    const twice = [{ ...sme[0], subject: 'Bonus 5:1' }]
    const got = source.parse([sme, mf, twice].map(json => ({ status: 200, json })))
    expect(got.map(l => [l.symbol, l.actions.map(actionWords).join()])).toEqual([['CKKRETAIL', 'Bonus 5:1'], ['PSRAJ', 'Split, ₹10 to ₹2'], ['GOLDADD', 'Split, ₹10 to ₹1']])
  })
  it('refuses an answer that is not a list, and part of a list', () => {
    expect(() => parseActions({ message: 'no' })).toThrow(/not a list/)
    expect(() => parseActions([{ symbol: 'A' }])).toThrow(/unexpected fields/)
    expect(() => source.parse([{ status: 200, json: [] }, { status: 403, json: null }])).toThrow('HTTP 403')
  })
  it('asks for a long time in parts that leave no day out', () => {
    const all = actionUrls('2026-01-01', '2026-12-31')
    const urls = all.filter(u => u.includes('index=equities')).map(u => /from_date=(\S+)&to_date=(\S+)/.exec(u)!.slice(1))
    expect(all.filter(u => !u.includes('index=equities')).map(u => u.split('?')[1])).toEqual(['index=sme&from_date=01-01-2026&to_date=31-12-2026', 'index=mf&from_date=01-01-2026&to_date=31-12-2026'])
    expect(urls).toHaveLength(5)
    expect([urls[0], urls[1][0], urls.at(-1)![1]]).toEqual([['01-01-2026', '31-03-2026'], '01-04-2026', '31-12-2026'])
  })
})

const row = (ex: 'NSE' | 'BSE', sym: string, c: number, pc: number, over: Partial<DayRow> = {}): DayRow => ({ id: `${ex}:${sym}`, ex, sym, o: c, h: c, l: c, c, pc, v: 3000, ...over })
const list = new ActionList(parseActions(real))
const always = () => true

describe('prices and the list together', () => {
  it('shows no fall on the real day of a bonus that NSE left out of the previous close: SBCL, 24 Dec 2026', () => {
    const day = parseNse(sample('sec_bhavdata_full_24122026.csv'))!.rows.filter(r => r.sym === 'SBCL')
    expect(day[0]).toMatchObject({ pc: 116540, o: 38860, c: 38540 })
    const h = emptyHistory()
    applyDay(h, '2026-12-23', [row('NSE', 'SBCL', 116540, 0)])
    const { rows, doubts } = markRows(h, '2026-12-24', day, list, always)
    applyDay(h, '2026-12-24', rows)
    expect(h.stocks['NSE:SBCL'].f).toEqual([['2026-12-24', 1, 3, 'Bonus 2:1']])
    const set = toCandleSet(h, 'NSE:SBCL')!
    expect(set.candles.map(c => c.c)).toEqual([388.47, 385.4]) // 1165.40 / 3; down 0.8%, not 66.9%
    expect(set.candles[0].v).toBe(9000)
    expect(set.events).toEqual([{ date: '2026-12-24', factor: 1 / 3, what: 'Bonus 2:1' }])
    expect(toCandleSet(h, 'NSE:SBCL', undefined, true)!.candles.map(c => c.c)).toEqual([1165.4, 385.4])
    expect(doubts.map(doubtWords)).toEqual(['NSE SBCL, 2026-12-24: "Bonus 2:1" is listed (times 0.333), but the previous close says times 1. The list was used, as trading opened nearer to it.'])
  })
  it('joins a split and a bonus of one day, and finds the company on BSE although its ISIN changed', () => {
    const h = emptyHistory()
    applyDay(h, '2026-12-22', [row('NSE', 'BOSCHLTD', 6_000_000, 0), row('BSE', '500530', 6_000_000, 0, { isin: 'INE323A01018' })])
    const { rows } = markRows(h, '2026-12-23', [row('NSE', 'BOSCHLTD', 327_000, 6_000_000), row('BSE', '500530', 327_000, 300_000, { isin: 'INE323A01026' })], list, always)
    applyDay(h, '2026-12-23', rows)
    for (const id of ['NSE:BOSCHLTD', 'BSE:500530']) {
      expect(h.stocks[id].f).toEqual([['2026-12-23', 1, 20, 'Split, ₹10 to ₹2 and Bonus 3:1']])
      expect(adjustedOf(h.dates, h.stocks[id]).c).toEqual([300_000, 327_000])
    }
  })
  it('says what the list lacks only where the list would have it', () => {
    const h = emptyHistory()
    applyDay(h, '2026-12-22', [row('NSE', 'A', 1000, 0)])
    const half = [row('NSE', 'A', 500, 500)]
    expect(markRows(h, '2026-12-23', half, list, always).doubts).toMatchObject([{ why: 'unlisted' }])
    const quiet = markRows(h, '2026-12-23', half, list, () => false)
    expect(quiet.doubts).toEqual([])
    applyDay(h, '2026-12-23', quiet.rows)
    expect(adjustedOf(h.dates, h.stocks['NSE:A']).c).toEqual([500, 500]) // from the previous close, as before
  })
  it('counts an event for a stock that did not trade that day from its next one, and never twice', () => {
    const h = emptyHistory()
    const add = (date: string, rows: DayRow[]) => applyDay(h, date, markRows(h, date, rows, list, always).rows)
    add('2026-12-23', [row('NSE', 'SBCL', 116540, 0)])
    add('2026-12-24', [])
    add('2026-12-28', [row('NSE', 'SBCL', 38540, 116540)])
    add('2026-12-29', [row('NSE', 'SBCL', 38600, 38540)])
    expect(h.stocks['NSE:SBCL'].f).toEqual([['2026-12-28', 1, 3, 'Bonus 2:1']])
  })
})

describe('looking again', () => {
  const stored = () => {
    const h = emptyHistory()
    applyDay(h, '2026-12-23', [row('NSE', 'SBCL', 116540, 0), row('NSE', 'CHOICEIN', 100, 0), row('BSE', '1', 700, 0)])
    applyDay(h, '2026-12-24', [row('NSE', 'SBCL', 38540, 116540), row('NSE', 'CHOICEIN', 101, 100), row('BSE', '1', 700, 700)])
    return h
  }
  it('puts right a day stored without the list, once, and leaves the rest alone', () => {
    const h = stored()
    expect(h.stocks['NSE:SBCL'].f).toBeUndefined()
    expect(revise(h, list, '2026-12-01').changed).toEqual(['NSE:SBCL'])
    expect(h.stocks['NSE:SBCL']).toMatchObject({ c: [116540, 38540], f: [['2026-12-24', 1, 3, 'Bonus 2:1']] })
    expect(revise(h, list, '2026-12-01')).toEqual({ changed: [], doubts: [] })
    expect(revise(stored(), list, '2026-12-25').changed).toEqual([]) // before the days asked about
  })
  it('puts the exact terms in place of a rounded previous close', () => {
    const h = emptyHistory()
    applyDay(h, '2026-12-23', [row('NSE', 'SBCL', 116540, 0)])
    applyDay(h, '2026-12-24', [row('NSE', 'SBCL', 38540, 38845)])
    expect(h.stocks['NSE:SBCL'].f).toEqual([['2026-12-24', 38845, 116540]])
    expect(revise(h, list, '2026-12-01').changed).toEqual(['NSE:SBCL'])
    expect(h.stocks['NSE:SBCL'].f).toEqual([['2026-12-24', 1, 3, 'Bonus 2:1']])
  })
})

describe('the nightly job', () => {
  const HEAD = 'SYMBOL, SERIES, DATE1, PREV_CLOSE, OPEN_PRICE, HIGH_PRICE, LOW_PRICE, LAST_PRICE, CLOSE_PRICE, AVG_PRICE, TTL_TRD_QNTY, TURNOVER_LACS, NO_OF_TRADES, DELIV_QTY, DELIV_PER'
  const price: Record<string, [pc: number, c: number]> = { '22': [1160, 1160], '23': [1160, 1165.4], '24': [1165.4, 385.4], '28': [385.4, 390], '29': [390, 392] }
  /** Only NSE answers, with SBCL alone. */
  const on = (day: string, answer: { status: number; json: unknown } | Error): Deps & { asked: string[] } => {
    const asked: string[] = []
    return {
      store, asked, now: () => Date.parse(`2026-12-${day}T14:30:00Z`),
      fetchText: async url => {
        const d = /bhavdata_full_(\d{2})122026/.exec(url)?.[1]
        return d && price[d] && d <= day ? { status: 200, text: `${HEAD}\nSBCL, EQ, ${d}-Dec-2026, ${price[d][0]}, ${price[d][1]}, ${price[d][1]}, ${price[d][1]}, ${price[d][1]}, ${price[d][1]}, 1, 1000000, 1, 1, 1, 1` } : { status: 404, text: '' }
      },
      fetchJson: async url => { if (!url.includes('corporateActions')) return { status: 403, json: null }; asked.push(url); if (answer instanceof Error) throw answer; return answer },
      fetchBytes: async () => ({ status: 403, bytes: new Uint8Array() }),
    fetchGzJson: async () => ({ status: 403, json: null }),
    }
  }
  let store = memoryStore()
  const listed = { status: 200, json: real }
  const saved = async () => (await store.getJson<History>(store.manifest()!.snapshots.NSE!.file))!.stocks['NSE:SBCL']
  const run = (deps: Deps, opts = {}) => advance(deps, { config: DEFAULT_CONFIG.market, ...opts })

  it('publishes the day of a bonus with its factor, and asks for the list only when there is a day to add', async () => {
    store = memoryStore()
    await run(on('23', listed), { startDate: '2026-12-22' })
    const d = on('24', listed)
    const r = await run(d)
    expect(r.applied).toEqual(['2026-12-24'])
    expect(describeRun(r).warnings).toContainEqual(expect.stringMatching(/^NSE SBCL, 2026-12-24: "Bonus 2:1" is listed/))
    const delta = store.manifest()!.deltas.find(x => x.date === '2026-12-24')!
    expect((await store.getJson<DayRow[]>(delta.file))![0].f).toEqual([1, 3, 'Bonus 2:1'])
    expect(d.asked.map(u => /index=(\w+)/.exec(u)![1])).toEqual(['equities', 'sme', 'mf'])
    const again = on('24', listed)
    await run(again)
    expect(again.asked).toEqual([])
  })
  it('goes on when the list cannot be read, says so, and puts the day right in the next run', async () => {
    store = memoryStore()
    await run(on('23', listed), { startDate: '2026-12-22' })
    const r = await run(on('24', { status: 403, json: null }))
    expect(r).toMatchObject({ applied: ['2026-12-24'], actionsIssue: 'HTTP 403' })
    expect(describeRun(r)).toMatchObject({ state: 'done', warnings: expect.arrayContaining([expect.stringMatching(/could not be compared with NSE's list: HTTP 403/)]) })
    expect(store.manifest()!.unchecked).toBe('2026-12-24')
    expect((await run(on('28', new Error('timed out')))).actionsIssue).toBe('timed out')
    expect(store.manifest()!.unchecked).toBe('2026-12-24') // still from the first day missed
    const fixed = await run(on('29', listed))
    expect(fixed.revised).toEqual(['NSE:SBCL'])
    expect(store.manifest()!.unchecked).toBeUndefined()
    expect(store.manifest()!.deltas).toEqual([]) // new files, so every device gets it
    expect(await saved()).toMatchObject({ c: [116000, 116540, 38540, 39000, 39200], f: [['2026-12-24', 1, 3, 'Bonus 2:1']] })
  })
  it('gives the same from scratch', async () => {
    store = memoryStore()
    await run(on('29', listed), { startDate: '2026-12-22' })
    expect((await saved()).f).toEqual([['2026-12-24', 1, 3, 'Bonus 2:1']])
  })
})
