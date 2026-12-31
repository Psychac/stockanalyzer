import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { MAX_SESSIONS, adjustedOf, admissible, applyDay, avgTurnover, candlesOf, cutFrom, emptyHistory, mergeHistories, sliceOf, updateActive, type DayRow, type Exchange, type History } from './history.js'
import { nseDate, parseBse, parseNse, splitCsv } from './parse.js'
import { DATA_VERSION, advance, type Deps } from './ingest.js'
import { bseUrl } from '../sources/bse.js'
import { nseUrl } from '../sources/nse.js'
import { DEFAULT_CONFIG } from '../../../src/config/schema.js'
import { describe as describeRun, ingestJob } from '../jobs/ingest.js'
import { buildSearchIndex, parseIndustryCsv, type Meta } from './meta.js'
import { memoryStore } from './store.js'
import type { Surveillance } from '../../../src/domain/surveillance.js'
import { buildPulse } from './pulse.js'
import { needsRefresh } from './refresh.js'

const NSE_CSV = (date: string, rows: string[]) => `SYMBOL, SERIES, DATE1, PREV_CLOSE, OPEN_PRICE, HIGH_PRICE, LOW_PRICE, LAST_PRICE, CLOSE_PRICE, AVG_PRICE, TTL_TRD_QNTY, TURNOVER_LACS, NO_OF_TRADES, DELIV_QTY, DELIV_PER\n${rows.map(r => r.replace('DATE', date)).join('\n')}`
const BSE_HEAD = 'TradDt,BizDt,Sgmt,Src,FinInstrmTp,FinInstrmId,ISIN,TckrSymb,SctySrs,XpryDt,FininstrmActlXpryDt,StrkPric,OptnTp,FinInstrmNm,OpnPric,HghPric,LwPric,ClsPric,LastPric,PrvsClsgPric,UndrlygPric,SttlmPric,OpnIntrst,ChngInOpnIntrst,TtlTradgVol,TtlTrfVal,TtlNbOfTxsExctd,SsnId,NewBrdLotQty,Rmks,Rsvd1,Rsvd2,Rsvd3,Rsvd4'
const bseRow = (date: string, id: string, sym: string, name: string, o: number, h: number, l: number, c: number, pc: number, v: number, tp = 'STK') =>
  `${date},${date},CM,BSE,${tp},${id},INE000A01000,${sym},A,,,,,${name},${o},${h},${l},${c},${c},${pc},,${c},,,${v},1,1,F1,1,,,,,`

const FLOORS = { admitTurnover: 5_000_000, keepTurnover: 2_500_000, recentSessions: 20 }
const row = (id: string, c: number, pc: number, v = 1_000_000): DayRow => ({ id, ex: 'NSE', sym: id.slice(4), o: c, h: c, l: c, c, pc, v })

describe('parsers', () => {
  it('splits quoted CSV fields', () => {
    expect(splitCsv('a, "b, c" ,d,"e ""q"""')).toEqual(['a', 'b, c', 'd', 'e "q"'])
  })
  it('parses the NSE file: keeps shares and marks SME and trade-for-trade, drops other series and bad rows, converts to paise', () => {
    const p = parseNse(NSE_CSV('27-Oct-2026', [
      'ABC, EQ, DATE, 100.00, 101.50, 105.25, 99.00, 104, 104.10, 103, 5000, 5.0, 10, 100, 50.0',
      'XYZ, BE, DATE, 10.00, 10.00, 10.50, 9.90, 10, 10.20, 10, 700, 1.0, 5, 1, 1',
      'SME, SM, DATE, 50, 50, 51, 49, 50, 50, 50, 10, 1, 1, 1, 1',
      'SMT, ST, DATE, 50, 50, 51, 49, 50, 50, 50, 10, 1, 1, 1, 1',
      'BOND, N1, DATE, 50, 50, 51, 49, 50, 50, 50, 10, 1, 1, 1, 1',
      'LATE, BZ, DATE, 50, 50, 51, 49, 50, 50, 50, 10, 1, 1, 1, 1',
      'BAD, EQ, DATE, 5, -, 6, 4, 5, 5, 5, 10, 1, 1, 1, 1',
    ]))!
    expect(p.date).toBe('2026-10-27')
    expect(p.rows).toEqual([
      { id: 'NSE:ABC', ex: 'NSE', sym: 'ABC', o: 10150, h: 10525, l: 9900, c: 10410, pc: 10000, v: 5000, d: 50 },
      { id: 'NSE:XYZ', ex: 'NSE', sym: 'XYZ', o: 1000, h: 1050, l: 990, c: 1020, pc: 1000, v: 700, d: 1, b: 'T' },
      { id: 'NSE:SME', ex: 'NSE', sym: 'SME', o: 5000, h: 5100, l: 4900, c: 5000, pc: 5000, v: 10, d: 1, b: 'S' },
      { id: 'NSE:SMT', ex: 'NSE', sym: 'SMT', o: 5000, h: 5100, l: 4900, c: 5000, pc: 5000, v: 10, d: 1, b: 'ST' },
    ])
    expect(nseDate('1-Jan-2026')).toBe('2026-01-01')
    expect(nseDate('garbage')).toBeNull()
  })
  it('reads delivery as a whole percent, and keeps "none given" apart from zero', () => {
    const r = (sym: string, pct: string) => `${sym}, EQ, DATE, 100, 100, 105, 99, 104, 104, 103, 5000, 5.0, 10, -, ${pct}`
    expect(parseNse(NSE_CSV('27-Oct-2026', [r('A', '63.48'), r('B', '-'), r('C', '0.00'), r('D', '')]))!.rows.map(x => x.d)).toEqual([63, undefined, 0, undefined])
  })
  it('rejects a file whose columns are not the expected ones', () => {
    expect(parseNse('foo,bar\n1,2')).toBeNull()
    expect(parseBse('foo,bar\n1,2')).toBeNull()
  })
  it('keeps only real shares from the BSE file: drops funds, ETFs, bonds and government securities', () => {
    const r = (id: string, sym: string, series: string, isin: string) => bseRow('2026-10-27', id, sym, sym, 100, 101, 99, 100, 100, 10).replace(',A,', `,${series},`).replace('INE000A01000', isin)
    const p = parseBse([
      BSE_HEAD,
      r('1', 'SHARE', 'A', 'INE117A01022'), r('2', 'SME', 'MT', 'INE0AAA01010'), r('3', 'TTRADE', 'T', 'INE222B01015'),
      r('4', 'ETF', 'B', 'INF740KA1EU7'), r('5', 'BOND', 'F', 'INE652X07100'), r('6', 'GSEC', 'G', 'IN0020230010'), r('7', 'INFRA', 'IF', 'INE333C01010'),
    ].join('\n'))!
    expect(p.rows.map(x => [x.sym, x.b])).toEqual([['SHARE', undefined], ['SME', 'ST'], ['TTRADE', 'T']])
  })
  it('parses the BSE file keyed by scrip code, equity only', () => {
    const p = parseBse([BSE_HEAD, bseRow('2026-10-27', '500002', 'ABB', 'ABB INDIA LIMITED', 6371.5, 6542, 6340.65, 6542, 6350, 9990), bseRow('2026-10-27', '800001', 'DEBT', 'A BOND', 100, 100, 100, 100, 100, 5, 'DBT')].join('\n'))!
    expect(p.date).toBe('2026-10-27')
    expect(p.rows).toHaveLength(1)
    expect(p.rows[0]).toMatchObject({ id: 'BSE:500002', ex: 'BSE', sym: 'ABB', name: 'ABB INDIA LIMITED', c: 654200, pc: 635000, v: 9990 })
  })
})

describe('history', () => {
  it('aligns every stock to the shared dates and pads absences with zero', () => {
    const h = emptyHistory()
    applyDay(h, '2026-10-26', [row('NSE:A', 10000, 10000), row('NSE:B', 5000, 5000)])
    applyDay(h, '2026-10-27', [row('NSE:A', 10100, 10000), row('NSE:C', 700, 700)])
    expect(h.dates).toEqual(['2026-10-26', '2026-10-27'])
    expect(h.stocks['NSE:A'].c).toEqual([10000, 10100])
    expect(h.stocks['NSE:B'].c).toEqual([5000, 0])
    expect(h.stocks['NSE:C'].c).toEqual([0, 700])
    for (const s of Object.values(h.stocks)) expect(s.v).toHaveLength(2)
  })
  it('gives the same history when days are cut off and applied again, across a split', () => {
    const days: [string, DayRow[]][] = [
      ['2026-10-19', [row('NSE:A', 20000, 19900)]],
      ['2026-10-20', [row('NSE:A', 20200, 20000)]],
      ['2026-10-21', [row('NSE:A', 10200, 10100, 2_000_000)]], // 1:2 split, so the previous close is halved
      ['2026-10-22', [{ ...row('NSE:A', 10300, 10200), b: 'S', d: 40 }, row('NSE:NEW', 5000, 5000)]],
    ]
    const h = emptyHistory()
    for (const [d, r] of days) applyDay(h, d, r)
    const before = structuredClone(h)
    expect(before.stocks['NSE:A'].c).toEqual([20000, 20200, 10200, 10300])
    expect(adjustedOf(before.dates, before.stocks['NSE:A']).c).toEqual([10000, 10100, 10200, 10300])
    expect(cutFrom(h, '2026-10-20')).toBe(true)
    expect(h.dates).toEqual(['2026-10-19'])
    expect(Object.keys(h.stocks)).toEqual(['NSE:A']) // the other had no day left
    expect(h.stocks['NSE:A'].board).toBeUndefined()
    expect(h.stocks['NSE:A'].f).toBeUndefined()
    for (const [d, r] of days.slice(1)) applyDay(h, d, r)
    expect(h).toEqual(before)
    expect(cutFrom(h, '2026-10-23')).toBe(false)
    expect(h).toEqual(before)
  })
  it('ignores a repeated or older day', () => {
    const h = emptyHistory()
    expect(applyDay(h, '2026-10-27', [row('NSE:A', 10000, 10000)])).toBe(true)
    expect(applyDay(h, '2026-10-27', [row('NSE:A', 99900, 10000)])).toBe(false)
    expect(applyDay(h, '2026-10-20', [row('NSE:A', 99900, 10000)])).toBe(false)
    expect(h.stocks['NSE:A'].c).toEqual([10000])
  })
  it('back-adjusts price and volume across a 1:2 split so it does not look like a crash', () => {
    const h = emptyHistory()
    applyDay(h, '2026-10-26', [row('NSE:S', 20000, 20000, 1_000_000)])
    applyDay(h, '2026-10-27', [row('NSE:S', 10200, 10000, 2_200_000)]) // pc is half of yesterday's close
    expect(h.stocks['NSE:S'].c).toEqual([20000, 10200]) // kept as the exchange gave them
    const s = adjustedOf(h.dates, h.stocks['NSE:S'])
    expect(s.c).toEqual([10000, 10200])
    expect(s.v).toEqual([2_000_000, 2_200_000])
    expect(s.o[0]).toBe(10000)
  })
  it('adjusts for a bonus (ratio above one is impossible here, but a 1:1 bonus halves the price) and leaves normal moves alone', () => {
    const h = emptyHistory()
    applyDay(h, '2026-10-26', [row('NSE:A', 10000, 10000)])
    applyDay(h, '2026-10-27', [row('NSE:A', 10400, 10000)]) // +4% move, prev close matches
    expect(h.stocks['NSE:A'].c).toEqual([10000, 10400])
  })
  it('skips adjustment when the previous close is unknown or absurd', () => {
    const h = emptyHistory()
    applyDay(h, '2026-10-26', [row('NSE:A', 10000, 10000)])
    applyDay(h, '2026-10-27', [row('NSE:A', 10100, 0)])
    applyDay(h, '2026-10-28', [row('NSE:A', 10100, 1)]) // ratio 0.0001: ignore rather than destroy history
    expect(h.stocks['NSE:A'].c).toEqual([10000, 10100, 10100])
  })
  it('admits a new stock only when liquid enough, always tracks known ones, and sets the persistently illiquid aside', () => {
    const day = (h: History, date: string, rows: DayRow[]) => applyDay(h, date, admissible(h, rows, 5_000_000))
    const h = emptyHistory()
    day(h, '2026-10-26', [row('NSE:LIQ', 10000, 10000, 1_000_000), row('NSE:THIN', 10000, 10000, 10_000)])
    expect(Object.keys(h.stocks)).toEqual(['NSE:LIQ']) // THIN's turnover is Rs 10 lakh: not admitted
    day(h, '2026-10-27', [row('NSE:LIQ', 10000, 10000, 1_000)]) // a quiet day for a known stock is still recorded
    expect(h.stocks['NSE:LIQ'].v).toEqual([1_000_000, 1_000])
    const quiet = emptyHistory()
    day(quiet, '2026-10-26', [row('NSE:X', 10000, 10000, 55_000)]) // admitted at Rs 55 lakh
    day(quiet, '2026-10-27', [row('NSE:X', 10000, 10000, 1_000)])
    day(quiet, '2026-10-28', [row('NSE:X', 10000, 10000, 1_000)])
    expect(updateActive(quiet, FLOORS)).toEqual({ inactive: 1, removed: 0 }) // average now far below the keep threshold
    expect(quiet.stocks['NSE:X']).toMatchObject({ inactive: true, c: [10000, 10000, 10000] })
    expect(Object.keys(sliceOf(quiet, 'NSE').stocks)).toEqual([])
    expect(Object.keys(sliceOf(quiet, 'NSE-INACTIVE').stocks)).toEqual(['NSE:X'])
  })
  it('averages turnover over every session since the first bar, not only those with a trade', () => {
    const h = emptyHistory()
    applyDay(h, '2026-10-23', [row('NSE:OTHER', 10000, 10000)])
    applyDay(h, '2026-10-26', [row('NSE:A', 10000, 10000, 60_000)]) // Rs 60 lakh, then two sessions without a trade
    applyDay(h, '2026-10-27', [])
    applyDay(h, '2026-10-28', [])
    expect(avgTurnover(h.stocks['NSE:A'])).toBe(2_000_000)
    expect(avgTurnover(h.stocks['NSE:A'], 2)).toBe(0)
    expect(updateActive(h, FLOORS).inactive).toBe(1) // Rs 20 lakh a session; over traded days only it looked like Rs 60 lakh
  })
  it('brings a stock back once it trades enough again, and removes one with no such day left', () => {
    const h = emptyHistory()
    const day = (i: number, v: number) => applyDay(h, new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), [row('NSE:A', 10000, 10000, v)])
    day(0, 55_000)
    for (let i = 1; i < 60; i++) day(i, 100)
    updateActive(h, FLOORS)
    expect(h.stocks['NSE:A'].inactive).toBe(true)
    for (let i = 60; i < 80; i++) day(i, 60_000) // twenty sessions at Rs 60 lakh; the average since January is still only Rs 16 lakh
    expect(updateActive(h, FLOORS)).toEqual({ inactive: 0, removed: 0 })
    expect(h.stocks['NSE:A'].inactive).toBeUndefined()
    const thin = emptyHistory()
    applyDay(thin, '2026-10-27', [row('NSE:T', 10000, 10000, 100)])
    expect(updateActive(thin, FLOORS)).toEqual({ inactive: 0, removed: 1 })
  })
  it('takes the lot size of BSE SME stocks only', () => {
    const r = (id: string, series: string) => bseRow('2026-10-27', id, `S${id}`, 'X', 100, 101, 99, 100, 100, 10).replace(',A,', `,${series},`).replace(',F1,1,', ',F1,1200,')
    expect(parseBse([BSE_HEAD, r('1', 'M'), r('2', 'A')].join('\n'))!.rows.map(x => [x.b, x.lot])).toEqual([['S', 1200], [undefined, undefined]])
  })
  it('remembers from when a stock was SME or trade-for-trade', () => {
    const h = emptyHistory()
    const b = (date: string, board?: 'S' | 'T') => applyDay(h, date, [{ ...row('NSE:A', 10000, 10000), ...(board && { b: board }) }, row('NSE:M', 10000, 10000)])
    b('2026-10-23', 'S'); b('2026-10-26', 'S'); b('2026-10-27'); b('2026-10-28', 'T')
    expect(h.stocks['NSE:A'].board).toEqual([['2026-10-23', 'S'], ['2026-10-27', ''], ['2026-10-28', 'T']])
    expect(h.stocks['NSE:M'].board).toBeUndefined()
    expect(buildSearchIndex(h).items.map(i => i[5])).toEqual(['T', undefined])
  })
  it('keeps delivery in line with the dates, whatever is missing', () => {
    const h = emptyHistory()
    applyDay(h, '2026-10-23', [row('NSE:A', 10000, 10000)])
    applyDay(h, '2026-10-26', [{ ...row('NSE:A', 10000, 10000), d: 0 }, row('NSE:B', 10000, 10000)])
    applyDay(h, '2026-10-27', [])
    applyDay(h, '2026-10-28', [{ ...row('NSE:A', 5000, 5000), d: 60 }]) // a split changes prices, not percentages
    expect(h.stocks['NSE:A'].d).toEqual([-1, 0, -1, 60])
    expect(h.stocks['NSE:B'].d).toBeUndefined()
    for (let i = 0; i < MAX_SESSIONS; i++) applyDay(h, new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10), [{ ...row('NSE:A', 5000, 5000), d: 70 }])
    expect(h.stocks['NSE:A'].d).toEqual(new Array(MAX_SESSIONS).fill(70))
  })
  it('keeps only the last MAX_SESSIONS and drops stocks that vanish from the window', () => {
    const h = emptyHistory()
    applyDay(h, '2020-01-01', [row('NSE:OLD', 10000, 10000)])
    for (let i = 0; i < MAX_SESSIONS; i++) applyDay(h, `2021-${String(1 + Math.floor(i / 28)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}`, [row('NSE:A', 10000, 10000)])
    expect(h.dates).toHaveLength(MAX_SESSIONS)
    expect(h.stocks['NSE:OLD']).toBeUndefined()
    expect(h.stocks['NSE:A'].c).toHaveLength(MAX_SESSIONS)
  })
  it('turns a stock into candles in rupees, skipping non-trading days', () => {
    const h = emptyHistory()
    applyDay(h, '2026-10-26', [row('NSE:A', 10050, 10050, 1_000_007)])
    applyDay(h, '2026-10-27', [])
    applyDay(h, '2026-10-28', [row('NSE:A', 10200, 10050, 1_000_009)])
    expect(candlesOf(h, 'NSE:A', d => Date.parse(`${d}T00:00:00Z`)).map(c => [c.c, c.v])).toEqual([[100.5, 1_000_007], [102, 1_000_009]])
  })
})

/** Fake exchanges: a map of date -> {nse, bse} availability, with a settable "now". */
const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')
const surveillanceCsv = (asm: number) => ({ status: 200, text: `Symbol,GSM,Long_Term_Additional_X (Long Term ASM),Short_Term_Additional_X (Short Term ASM),ESM\nAAA,100,${asm},100,100\n` })
function world(opts: { today: string; actions?: { status: number; json: unknown }; nseIndices?: (d: string) => { status: number; text: string } | undefined; surveillance?: (d: string) => { status: number; text: string } | undefined; metaFails?: boolean; htmlHolidays?: string[]; holidays?: string[]; nseOnly?: string[]; stale?: string[]; fail?: string[]; bseFails?: string[]; hour?: string; indexLast?: string; indexFails?: string[] }) {
  const calls: string[] = []
  const nowMs = Date.parse(`${opts.today}T${opts.hour ?? '14:30'}:00Z`)
  const dateOf = (url: string) => {
    const m = /(\d{2})(\d{2})(\d{4})\.csv/.exec(url)
    return m ? `${m[3]}-${m[2]}-${m[1]}` : /(\d{4})(\d{2})(\d{2})_F_0000/.exec(url)!.slice(1).join('-')
  }
  const fetchText: Deps['fetchText'] = async url => {
    calls.push(url)
    if (url.includes('niftyindices')) {
      return opts.metaFails ? { status: 503, text: '' } : { status: 200, text: 'Company Name,Industry,Symbol,Series,ISIN Code\nAAA Industries Ltd.,Capital Goods,AAA,EQ,INE000A01000\n' }
    }
    const reg = /REG1_IND(\d{2})(\d{2})(\d{2})\.csv/.exec(url)
    if (reg) return (opts.surveillance ?? (() => surveillanceCsv(100)))(`20${reg[3]}-${reg[2]}-${reg[1]}`) ?? { status: 404, text: '' }
    const d = dateOf(url)
    if (url.includes('ind_close_all')) return opts.nseIndices?.(d) ?? { status: 404, text: '' }
    const isNse = url.includes('nsearchives')
    if (opts.fail?.includes(d) || (!isNse && opts.bseFails?.includes(d))) return { status: 503, text: '' }
    if (opts.holidays?.includes(d)) return { status: 404, text: '' }
    if (opts.htmlHolidays?.includes(d) && !isNse) return { status: 200, text: '<!DOCTYPE html><html><body>Not found</body></html>' }
    if (!isNse && opts.nseOnly?.includes(d)) return { status: 404, text: '' }
    const filed = opts.stale?.includes(d) ? '2020-01-02' : d
    const day = Number(d.slice(8))
    if (isNse) {
      const nd = `${String(Number(filed.slice(8))).padStart(2, '0')}-${MONTHS[Number(filed.slice(5, 7)) - 1]}-${filed.slice(0, 4)}`
      return { status: 200, text: NSE_CSV(nd, [`AAA, EQ, DATE, 0, ${100 + day}, ${105 + day}, ${99 + day}, ${100 + day}, ${100 + day}, 1, 1000000, 1, 1, 1, 1`]) }
    }
    return { status: 200, text: [BSE_HEAD, bseRow(filed, '500001', 'BBB', 'B LTD', 50 + day, 55 + day, 49 + day, 50 + day, 0, 4_000_000)].join('\n') }
  }
  const fetchJson: Deps['fetchJson'] = async url => {
    calls.push(url)
    if (url.includes('corporateActions')) return opts.actions ?? { status: 200, json: [] }
    if (opts.indexFails?.some(k => url.includes(encodeURIComponent(k)))) return { status: 403, json: null }
    return { status: 200, json: { data: { candles: [[`${opts.indexLast ?? opts.today}T00:00:00+05:30`, 1, 2, 0.5, 1.5, 0, 0], ['2026-01-02T00:00:00+05:30', 1, 2, 0.5, 1.2, 0, 0]] } } }
  }
  // Upstox's NSE master: AAA is the NSE listing of the same company as BSE 500001 (they share an ISIN), plus a bond that must be ignored.
  const fetchGzJson: Deps['fetchGzJson'] = async url => {
    calls.push(url)
    if (opts.metaFails) return { status: 503, json: null }
    return { status: 200, json: [
      { segment: 'NSE_EQ', instrument_type: 'EQ', trading_symbol: 'AAA', isin: 'INE000A01000', name: 'AAA INDUSTRIES LIMITED' },
      { segment: 'NSE_EQ', instrument_type: 'SG', trading_symbol: '749RJ35', isin: 'IN2920250163', name: 'SDL RJ 7.49% 2035' },
      { segment: 'NSE_FO', instrument_type: 'EQ', trading_symbol: 'AAA', isin: 'WRONG', name: 'derivative' },
    ] }
  }
  const fetchBytes: Deps['fetchBytes'] = async () => ({ status: 404, bytes: new Uint8Array() })
  return { fetchText, fetchBytes, fetchJson, fetchGzJson, calls, now: () => nowMs }
}

describe('ingest', () => {
  it('first run backfills every trading day, skipping weekends and holidays, and writes one snapshot', async () => {
    const store = memoryStore()
    const w = world({ today: '2026-10-28', holidays: ['2026-10-21'] })
    const r = await advance({ store, ...w }, { startDate: '2026-10-19' })
    expect(r.applied).toEqual(['2026-10-19', '2026-10-20', '2026-10-22', '2026-10-23', '2026-10-26', '2026-10-27', '2026-10-28'])
    expect(r.skipped).toEqual(['2026-10-21'])
    expect(r.stopped).toBeNull()
    expect(r.wrote.filter(f => f.startsWith('snapshot'))).toHaveLength(2) // one per exchange
    expect(r.wrote.some(f => f.startsWith('delta'))).toBe(false)
    const m = store.manifest()!
    expect(m).toMatchObject({ latestDate: '2026-10-28', deltas: [], snapshots: { NSE: { date: '2026-10-28' }, BSE: { date: '2026-10-28' } } })
    expect(m.indices?.file).toMatch(/^indices-2026-10-28-[0-9a-f]{8}\.json\.gz$/)
    const idx = await store.getJson<{ items: { id: string; bars: unknown[][] }[] }>(m.indices!.file)
    expect(idx!.items).toHaveLength(DEFAULT_CONFIG.market.indices.length)
    expect(idx!.items[0].bars[0][0]).toBe('2026-01-02') // oldest first
    // NSE and BSE both made it into one history
    expect(Object.keys((await store.getJson<{ stocks: object }>(m.snapshots.NSE!.file))!.stocks)).toEqual(['NSE:AAA'])
    expect(Object.keys((await store.getJson<{ stocks: object }>(m.snapshots.BSE!.file))!.stocks)).toEqual(['BSE:500001'])
  })

  it('follows the liquidity floors and the index list of the config', async () => {
    const store = memoryStore()
    const [nifty] = DEFAULT_CONFIG.market.indices
    // AAA trades about Rs 12.6 crore a day and B LTD Rs 30 crore, so only the second gets in.
    const market = { ...DEFAULT_CONFIG.market, admitTurnover: 200_000_000, indices: [{ ...nifty, name: 'My Nifty' }] }
    await advance({ store, ...world({ today: '2026-10-26' }) }, { startDate: '2026-10-26', config: market })
    const m = store.manifest()!
    const stocks = await Promise.all((['NSE', 'BSE'] as const).map(async x => Object.keys((m.snapshots[x] && (await store.getJson<{ stocks: object }>(m.snapshots[x].file))?.stocks) ?? {})))
    expect(stocks.flat()).toEqual(['BSE:500001'])
    expect((await store.getJson<{ items: { name: string }[] }>(m.indices!.file))!.items.map(i => i.name)).toEqual(['My Nifty'])
  })

  it('works as a job: reports in words, follows the config, and holds back a repeat by hand', async () => {
    const store = memoryStore()
    await advance({ store, ...world({ today: '2026-10-22', metaFails: true }) }, { startDate: '2026-10-22' })
    const job = ingestJob(() => ({ store, ...world({ today: '2026-10-26', metaFails: true }) }))
    const said: string[] = []
    const ctx = { config: DEFAULT_CONFIG, version: null, trigger: 'manual' as const, resumed: false, budgetMs: 60_000, progress: (t: string) => said.push(t) }
    const first = await job.run({}, ctx)
    expect(first).toMatchObject({ state: 'done', summary: expect.stringMatching(/^Added 2 days\. Data is up to 2026-10-26\.$/) })
    expect(first.warnings?.[0]).toMatch(/^Company info/)
    expect(said.at(-1)).toBe('Reading 2026-10-26')
    expect(await job.refuse!({})).toBeNull() // not fully successful, so it may be tried again
    const good = ingestJob(() => ({ store, ...world({ today: '2026-10-26' }) }))
    expect(await good.run({}, ctx)).toMatchObject({ state: 'done', warnings: [] })
    expect((await good.refuse!({}))?.why).toMatch(/30 min/)
    expect(await good.refuse!({ rebuild: true })).toBeNull()
    // A continued rebuild must not start over.
    expect((await good.run({ rebuild: true }, { ...ctx, resumed: true })).summary).not.toMatch(/Rebuilt/)
    const down = ingestJob(() => ({ store, ...world({ today: '2026-10-28', fail: ['2026-10-28'] }) }))
    expect(await down.run({}, ctx)).toMatchObject({ state: 'failed', summary: expect.stringContaining('2026-10-28') })
  })

  it('a nightly run adds a small delta instead of rewriting the snapshot, and is a no-op when nothing is new', async () => {
    const store = memoryStore()
    await advance({ store, ...world({ today: '2026-10-27' }) }, { startDate: '2026-10-26' })
    const before = store.puts()
    const r = await advance({ store, ...world({ today: '2026-10-28' }) })
    expect(r.applied).toEqual(['2026-10-28'])
    expect(r.wrote).toEqual(['delta-NSE-2026-10-28.json.gz', 'delta-BSE-2026-10-28.json.gz', 'pulse-2026-10-28-r1.json.gz', store.manifest()!.indices!.file, store.manifest()!.surveillance!.file, 'manifest.json'])
    expect(store.puts() - before).toBe(6)
    expect(store.files.has('pulse-2026-10-27-r1.json.gz')).toBe(true) // replaced, but a cached manifest may still point at it
    expect(store.manifest()!.deltas.map(d => d.date)).toEqual(['2026-10-28', '2026-10-28'])
    expect(store.manifest()!.retired!.map(r => r.file.slice(0, 18)).sort()).toEqual(['indices-2026-10-27', 'pulse-2026-10-27-r', 'surveillance-2026-'])

    const again = await advance({ store, ...world({ today: '2026-10-28' }) })
    expect(again.applied).toEqual([])
    expect(again.stopped).toBeNull()
    expect(store.puts() - before).toBe(6) // nothing written
  })

  it('rebuilds the same history from snapshot plus deltas as from scratch', async () => {
    const a = memoryStore()
    await advance({ store: a, ...world({ today: '2026-10-26' }) }, { startDate: '2026-10-19' })
    await advance({ store: a, ...world({ today: '2026-10-27' }) })
    await advance({ store: a, ...world({ today: '2026-10-28' }) })
    const b = memoryStore()
    await advance({ store: b, ...world({ today: '2026-10-28' }) }, { startDate: '2026-10-19' })
    const hist = async (s: typeof a) => { const m = s.manifest()!; return s.getJson<{ dates: string[] }>(m.snapshots.NSE!.file) }
    expect(a.manifest()!.deltas).toHaveLength(4) // two days, two exchanges
    expect((await hist(b))!.dates).toEqual(['2026-10-19', '2026-10-20', '2026-10-21', '2026-10-22', '2026-10-23', '2026-10-26', '2026-10-27', '2026-10-28'])
    // the incremental store's latest state, replayed, equals the from-scratch one
    const next = await advance({ store: a, ...world({ today: '2026-10-28' }) })
    expect(next.applied).toEqual([])
  })

  it('folds into a new snapshot when a week of deltas piles up', async () => {
    const store = memoryStore()
    await advance({ store, ...world({ today: '2026-10-05' }) }, { startDate: '2026-10-05' })
    const days = ['2026-10-06', '2026-10-07', '2026-10-08', '2026-10-09', '2026-10-12', '2026-10-13', '2026-10-14', '2026-10-15']
    for (const d of days) await advance({ store, ...world({ today: d }) })
    const m = store.manifest()!
    expect(new Set(m.deltas.map(d => d.date)).size).toBeLessThanOrEqual(7)
    expect(m.snapshots.NSE!.date >= '2026-10-12').toBe(true) // rolled by the weekly metadata refresh at the latest
    const waiting = new Set(m.retired!.map(r => r.file))
    expect([...store.files.keys()].filter(f => f.startsWith('snapshot') && !waiting.has(f))).toHaveLength(2) // one per exchange
    // Nothing piles up: every stored file is in use or was retired by the latest run that changed something.
    expect([...store.files.keys()].filter(f => !m.urls[f] && !waiting.has(f))).toEqual([])
    expect(m.retired!.every(r => r.at === Date.parse('2026-10-15T14:30:00Z'))).toBe(true)
  })

  it('publishes the exchange that is out, and adds the other when it comes', async () => {
    const store = memoryStore()
    const r = await advance({ store, ...world({ today: '2026-10-28', nseOnly: ['2026-10-28'] }) }, { startDate: '2026-10-27' })
    expect(r.latest).toEqual({ NSE: '2026-10-28', BSE: '2026-10-27' })
    expect(r.behind).toEqual([{ ex: 'BSE', latest: '2026-10-27', date: '2026-10-28', why: 'its file is not out yet', waiting: true }])
    expect(needsRefresh(store.manifest(), Date.parse('2026-10-29T03:00:00Z'))).toBe(true) // asked for again at any hour
    const early = store.manifest()!.pulse!.file
    const later = await advance({ store, ...world({ today: '2026-10-28' }) })
    expect(later).toMatchObject({ applied: ['2026-10-28'], latest: { NSE: '2026-10-28', BSE: '2026-10-28' } })
    expect(later.behind).toBeUndefined()
    expect(store.manifest()!.pulse!.file).not.toBe(early) // same day, other content: never the same name
  })

  it('goes on with NSE while the BSE source is broken, then catches BSE up day by day to the same result', async () => {
    const store = memoryStore()
    const broken = ['2026-10-26', '2026-10-27', '2026-10-28']
    await advance({ store, ...world({ today: '2026-10-23' }) }, { startDate: '2026-10-22' })
    for (const today of broken) {
      const r = await advance({ store, ...world({ today, bseFails: broken }) })
      expect(r).toMatchObject({ applied: [today], stopped: null, latest: { NSE: today, BSE: '2026-10-23' }, behind: [{ ex: 'BSE', date: '2026-10-26', waiting: false }] })
      expect(describeRun(r)).toMatchObject({ state: 'done', summary: `Added 1 day. NSE is up to ${today}, BSE up to 2026-10-23.`, warnings: [expect.stringMatching(/^BSE stays at 2026-10-23: .*503/)] })
    }
    const pulse = await store.getJson<{ NSE: { date: string }; BSE: { date: string } }>(store.manifest()!.pulse!.file)
    expect([pulse!.NSE.date, pulse!.BSE.date]).toEqual(['2026-10-28', '2026-10-23'])
    const back = await advance({ store, ...world({ today: '2026-10-29' }) }, { refreshMeta: true })
    expect(back.latest).toEqual({ NSE: '2026-10-29', BSE: '2026-10-29' })
    const whole = memoryStore()
    await advance({ store: whole, ...world({ today: '2026-10-29' }) }, { startDate: '2026-10-22' })
    for (const ex of ['NSE', 'BSE'] as const) {
      const saved = (s: typeof store) => s.getJson<History>(s.manifest()!.snapshots[ex]!.file)
      expect(await saved(store)).toEqual(await saved(whole))
    }
  })

  it('does not replace the published data with a rebuild that lacks what one exchange already had', async () => {
    const store = memoryStore()
    await advance({ store, ...world({ today: '2026-10-28' }) }, { startDate: '2026-10-26' })
    const r = await advance({ store, ...world({ today: '2026-10-28', bseFails: ['2026-10-27'] }) }, { rebuild: true, startDate: '2026-10-26' })
    expect(r.staged).toBe(true)
    expect(describeRun(r)).toMatchObject({ state: 'failed', summary: expect.stringMatching(/^The rebuild waits for BSE\./) })
    expect(store.manifest()!.latest).toEqual({ NSE: '2026-10-28', BSE: '2026-10-28' })
    const done = await advance({ store, ...world({ today: '2026-10-28' }) })
    expect(done.staged).toBeUndefined()
    expect(store.manifest()!.staging).toBeUndefined()
  })

  it('accepts a one-exchange day once it is old enough to be a genuine exchange holiday', async () => {
    const r = await advance({ store: memoryStore(), ...world({ today: '2026-10-28', nseOnly: ['2026-10-20'] }) }, { startDate: '2026-10-20' })
    expect(r.applied[0]).toBe('2026-10-20')
    expect(r.oneSided).toEqual([{ date: '2026-10-20', missing: 'BSE' }]) // applied, but never silently
  })

  it('reports no one-sided days when both exchanges published', async () => {
    const r = await advance({ store: memoryStore(), ...world({ today: '2026-10-28' }) }, { startDate: '2026-10-27' })
    expect(r.oneSided).toBeUndefined()
  })

  it("treats BSE's HTML page for a missing day as no file, not as an error", async () => {
    const r = await advance({ store: memoryStore(), ...world({ today: '2026-10-28', htmlHolidays: ['2026-10-21'], holidays: [] }) }, { startDate: '2026-10-20' })
    expect(r.stopped).toBeNull()
    expect(r.applied).toContain('2026-10-21') // NSE has it; BSE had none, and the day is old enough to accept
  })

  it('treats an unpublished today as a clean stop, not an error', async () => {
    const r = await advance({ store: memoryStore(), ...world({ today: '2026-10-28', holidays: ['2026-10-28'] }) }, { startDate: '2026-10-27' })
    expect(r.applied).toEqual(['2026-10-27'])
    expect(r.stopped).toBe('today is not published yet')
  })

  it('never files a stale file under the requested date', async () => {
    const r = await advance({ store: memoryStore(), ...world({ today: '2026-10-28', stale: ['2026-10-26'] }) }, { startDate: '2026-10-26' })
    expect(r.applied).toEqual(['2026-10-27', '2026-10-28'])
    expect(r.skipped).toEqual(['2026-10-26'])
  })

  it('stops on a server error and resumes from there next time', async () => {
    const store = memoryStore()
    const r = await advance({ store, ...world({ today: '2026-10-28', fail: ['2026-10-27'] }) }, { startDate: '2026-10-26' })
    expect(r.applied).toEqual(['2026-10-26'])
    expect(r.stopped).toContain('2026-10-27')
    expect(store.manifest()!.latestDate).toBe('2026-10-26')
    const ok = await advance({ store, ...world({ today: '2026-10-28' }) })
    expect(ok.applied).toEqual(['2026-10-27', '2026-10-28'])
  })

  it('honours the time budget and day cap so a long backfill is resumable', async () => {
    const store = memoryStore()
    const r = await advance({ store, ...world({ today: '2026-10-28' }) }, { startDate: '2026-10-05', maxDays: 3 })
    expect(r.applied).toHaveLength(3)
    expect(r.stopped).toContain('run again')
    const rest = await advance({ store, ...world({ today: '2026-10-28' }) })
    expect(rest.applied[0]).toBe('2026-10-08')
    expect(rest.stopped).toBeNull()
  })

  it('uses the documented file URLs', () => {
    expect(nseUrl('2026-10-27')).toBe('https://nsearchives.nseindia.com/products/content/sec_bhavdata_full_27102026.csv')
    expect(bseUrl('2026-10-27')).toBe('https://www.bseindia.com/download/BhavCopy/Equity/BhavCopy_BSE_CM_0_0_0_20261027_F_0000.CSV')
  })
})

describe('industry lists', () => {
  it('reads the real Nifty IPO list', () => {
    const sector = parseIndustryCsv(readFileSync(fileURLToPath(new URL('../../../../docs/samples/ind_niftyIPO_list.csv', import.meta.url)), 'utf8'))!
    expect(Object.keys(sector)).toHaveLength(147)
    expect(sector.INE0OTC01025).toBe('Capital Goods')
  })
  it('one that cannot be read is reported, and its companies keep the industry they had', async () => {
    const store = memoryStore()
    await advance({ store, ...world({ today: '2026-10-27' }) }, { startDate: '2026-10-27' })
    const w = world({ today: '2026-10-28' })
    const page = { status: 200, text: '<html>Not found</html>' }
    const r = await advance({ store, ...w, fetchText: url => (url.includes('niftyindices') ? Promise.resolve(page) : w.fetchText(url)) }, { refreshMeta: true })
    expect(r.metaError).toBeUndefined()
    expect(describeRun(r).warnings).toEqual(['Industries could not all be read: Nifty IPO: unexpected columns; Nifty Microcap 250: unexpected columns; Nifty Total Market: unexpected columns'])
    expect((await store.getJson<Meta>(store.manifest()!.meta!.file))!.sector).toEqual({ INE000A01000: 'Capital Goods' })
  })
})

describe('stocks that stop trading enough', () => {
  it('stay in history as inactive, are still updated, and never reach the app', async () => {
    const store = memoryStore()
    const quiet = (today: string, nseQty: number) => {
      const w = world({ today })
      return { ...w, fetchText: async (url: string) => { const r = await w.fetchText(url); return url.includes('nsearchives') ? { ...r, text: r.text.replace(', 1000000,', `, ${nseQty},`) } : r } }
    }
    const saved = async () => mergeHistories((await Promise.all(Object.values(store.manifest()!.snapshots).map(s => store.getJson<History>(s!.file)))) as History[])
    await advance({ store, ...quiet('2026-10-05', 60_000) }, { startDate: '2026-10-05' })
    expect(store.manifest()!.snapshots.NSE).toBeDefined()
    // Thirteen quiet sessions, in steps of at least four so that each run writes new snapshots.
    for (const today of ['2026-10-09', '2026-10-15', '2026-10-22']) await advance({ store, ...quiet(today, 10) })
    const m = store.manifest()!
    expect(m.snapshots['NSE-INACTIVE']).toBeDefined()
    expect(Object.keys((await store.getJson<History>(m.snapshots.NSE!.file))!.stocks)).toEqual([])
    expect((await store.getJson<{ items: string[][] }>(m.search!.file))!.items.map(i => i[0])).toEqual(['BSE:500001'])
    expect((await saved()).stocks['NSE:AAA']).toMatchObject({ inactive: true })
    // A single day goes into a daily file of its own, which the app does not read.
    await advance({ store, ...quiet('2026-10-23', 10) })
    expect(store.manifest()!.deltas.map(d => d.ex).sort()).toEqual(['BSE', 'NSE-INACTIVE'])
    // Trading picks up: it is published again, with every bar it had.
    for (const today of ['2026-10-29', '2026-11-05']) await advance({ store, ...quiet(today, 1_000_000) })
    const back = (await store.getJson<History>(store.manifest()!.snapshots.NSE!.file))!
    expect(back.stocks['NSE:AAA'].inactive).toBeUndefined()
    expect(back.stocks['NSE:AAA'].c.filter(c => c > 0)).toHaveLength(back.dates.length)
  })
})

describe('holidays and special sessions', () => {
  it('asks for nothing on a holiday, and says why', async () => {
    const store = memoryStore()
    await advance({ store, ...world({ today: '2026-12-24' }) }, { startDate: '2026-12-24' })
    const asked: string[] = []
    const r = await advance({ store, ...world({ today: '2026-12-25' }) }, { onDay: d => asked.push(d) })
    expect(r).toMatchObject({ applied: [], stopped: null, holiday: 'Christmas' })
    expect(asked).toEqual([])
    expect(describeRun(r)).toMatchObject({ state: 'done', summary: 'The market is closed today (Christmas). Data is up to 2026-12-24.', warnings: [] })
  })
  it('still picks up a past holiday the exchange moved', async () => {
    const store = memoryStore()
    await advance({ store, ...world({ today: '2026-12-24' }) }, { startDate: '2026-12-24' })
    expect((await advance({ store, ...world({ today: '2026-12-28' }) })).applied).toEqual(['2026-12-25', '2026-12-28'])
    const usual = memoryStore()
    await advance({ store: usual, ...world({ today: '2026-12-24' }) }, { startDate: '2026-12-24' })
    expect(await advance({ store: usual, ...world({ today: '2026-12-28', holidays: ['2026-12-25'] }) })).toMatchObject({ applied: ['2026-12-28'], skipped: ['2026-12-25'] })
  })
  it('includes the Sunday sessions', async () => {
    const r = await advance({ store: memoryStore(), ...world({ today: '2026-02-02' }) }, { startDate: '2026-01-30' })
    expect(r.applied).toEqual(['2026-01-30', '2026-02-01', '2026-02-02'])
  })
})

describe('replaced files', () => {
  it('can still be downloaded through the previous manifest, and are deleted by a later run', async () => {
    const store = memoryStore()
    await advance({ store, ...world({ today: '2026-10-26' }) }, { startDate: '2026-10-26' })
    const cached = store.manifest()!
    await advance({ store, ...world({ today: '2026-10-27' }) })
    for (const f of Object.keys(cached.urls)) expect(store.files.has(f), f).toBe(true)
    await advance({ store, ...world({ today: '2026-10-28' }) })
    expect(store.files.has(cached.pulse!.file)).toBe(false)
    expect(store.files.has(cached.indices!.file)).toBe(false)
    for (const f of Object.keys(store.manifest()!.urls)) expect(store.files.has(f), f).toBe(true)
  })
})

describe('indices', () => {
  const read = async (store: ReturnType<typeof memoryStore>) => (await store.getJson<{ items: { id: string; bars: [string][] }[] }>(store.manifest()!.indices!.file))!.items
  const ends = async (store: ReturnType<typeof memoryStore>) => Object.fromEntries((await read(store)).map(i => [i.id, i.bars.at(-1)![0]]))

  it('publishes late bars under their own date, then catches up the next morning without a new trading day', async () => {
    const store = memoryStore()
    await advance({ store, ...world({ today: '2026-10-26' }) }, { startDate: '2026-10-26' })
    const late = await advance({ store, ...world({ today: '2026-10-28', indexLast: '2026-10-27' }) })
    expect(store.manifest()).toMatchObject({ latestDate: '2026-10-28', indices: { date: '2026-10-27' } })
    expect(late.indexIssues).toContain('Nifty 50: ends 2026-10-27')
    const morning = await advance({ store, ...world({ today: '2026-10-29', hour: '03:00', holidays: ['2026-10-29'], indexLast: '2026-10-28' }) })
    expect(morning.applied).toEqual([])
    expect(morning.indexIssues).toBeUndefined()
    expect(store.manifest()!.indices!.date).toBe('2026-10-28')
  })

  it('catches up on a holiday, when the source has no bar for today', async () => {
    const store = memoryStore()
    await advance({ store, ...world({ today: '2026-10-28', indexLast: '2026-10-23' }) }, { startDate: '2026-10-27' })
    const r = await advance({ store, ...world({ today: '2026-10-29', holidays: ['2026-10-29'], indexLast: '2026-10-28' }) })
    expect(store.manifest()!.indices!.date).toBe('2026-10-28')
    expect(r.indexIssues).toBeUndefined()
  })

  it('one failing index keeps its old bars and does not hold back the others', async () => {
    const store = memoryStore()
    await advance({ store, ...world({ today: '2026-10-27' }) }, { startDate: '2026-10-27' })
    const r = await advance({ store, ...world({ today: '2026-10-28', indexFails: ['BSE_INDEX|SENSEX'] }) })
    expect(await ends(store)).toMatchObject({ 'BSE:SENSEX': '2026-10-27', 'NSE:NIFTY50': '2026-10-28' })
    expect(r.indexIssues).toEqual(['Sensex: HTTP 403'])
    expect(store.manifest()!.indices!.date).toBe('2026-10-27') // still asked for again
  })

  it('keeps the published file when the source is down, and never goes back to older bars', async () => {
    const store = memoryStore()
    await advance({ store, ...world({ today: '2026-10-27' }) }, { startDate: '2026-10-27' })
    const file = store.manifest()!.indices!.file
    const down = await advance({ store, ...world({ today: '2026-10-28', indexFails: ['INDEX'] }) })
    expect(down.applied).toEqual(['2026-10-28'])
    expect(down.indexIssues).toHaveLength(DEFAULT_CONFIG.market.indices.length)
    expect(store.manifest()!.indices!.file).toBe(file)
    expect(store.manifest()!.urls[file]).toBeTruthy()
    await advance({ store, ...world({ today: '2026-10-28', indexLast: '2026-10-20' }) })
    expect((await ends(store))['NSE:NIFTY50']).toBe('2026-10-27')
  })
})

describe("NSE's own index file", () => {
  const file = (d: string, close = 7, filed = d) => ({ status: 200, text: `Index Name,Index Date,Open Index Value,High Index Value,Low Index Value,Closing Index Value\n${['Nifty 50', 'Nifty Bank', 'Nifty IT', 'Nifty Financial Services', 'Nifty Midcap Select', 'Nifty 500', 'India VIX'].map(n => `${n},${filed.split('-').reverse().join('-')},${close},${close},${close},${close}`).join('\n')}` })
  const nifty = async (store: ReturnType<typeof memoryStore>, id = 'NSE:NIFTY50') => (await store.getJson<{ items: { id: string; bars: [string, number, number, number, number][] }[] }>(store.manifest()!.indices!.file))!.items.find(i => i.id === id)!.bars.map(b => [b[0], b[4]])
  const upstoxCalls = (calls: string[]) => calls.filter(u => u.includes('historical-candle')).map(u => decodeURIComponent(u.split('/')[5]))
  const start = async () => {
    const store = memoryStore()
    await advance({ store, ...world({ today: '2026-10-26' }) }, { startDate: '2026-10-26' })
    return store
  }

  it('adds the new day, and Upstox is asked for the BSE indices only', async () => {
    const store = await start()
    const w = world({ today: '2026-10-27', nseIndices: d => file(d) })
    const r = await advance({ store, ...w })
    expect((await nifty(store)).slice(-2)).toEqual([['2026-10-26', 1.5], ['2026-10-27', 7]])
    expect(upstoxCalls(w.calls).every(k => k.startsWith('BSE_INDEX'))).toBe(true)
    expect(upstoxCalls(w.calls)).toHaveLength(3)
    expect(r.indexIssues).toBeUndefined()
    expect(r.sources.find(s => s.id === 'nse-indices')).toEqual({ id: 'nse-indices', day: '2026-10-27' })
  })
  it('fills in the days Upstox does not have yet, on a first run too', async () => {
    const store = memoryStore()
    await advance({ store, ...world({ today: '2026-10-28', indexLast: '2026-10-26', nseIndices: d => file(d) }) }, { startDate: '2026-10-26' })
    expect((await nifty(store)).slice(-3)).toEqual([['2026-10-26', 1.5], ['2026-10-27', 7], ['2026-10-28', 7]])
  })
  it('never leaves a gap: a day neither has is waited for', async () => {
    const store = await start()
    const r = await advance({ store, ...world({ today: '2026-10-28', indexLast: '2026-10-26', nseIndices: d => (d === '2026-10-27' ? undefined : file(d)) }) })
    expect((await nifty(store)).at(-1)).toEqual(['2026-10-26', 1.5])
    expect(r.indexIssues).toContain('Nifty 50: ends 2026-10-26')
  })
  it('falls back on Upstox when the file is refused, unreadable, late or for another day', async () => {
    const cases: [ReturnType<typeof file> | undefined, RegExp | null][] = [[{ status: 403, text: '' }, /HTTP 403/], [{ status: 200, text: 'a,b\n1,2' }, /unexpected columns/], [undefined, null], [file('2026-10-27', 7, '2026-10-26'), null]]
    for (const [answer, error] of cases) {
      const store = await start()
      const r = await advance({ store, ...world({ today: '2026-10-27', nseIndices: () => answer }) })
      expect((await nifty(store)).at(-1)).toEqual(['2026-10-27', 1.5])
      const said = r.sources.find(s => s.id === 'nse-indices')
      if (error) expect(said!.error).toMatch(error)
      else expect(said).toBeUndefined()
    }
  })
  it('keeps NSE indices going when Upstox closes', async () => {
    const store = await start()
    const r = await advance({ store, ...world({ today: '2026-10-27', indexFails: ['INDEX'], nseIndices: d => file(d) }) })
    expect((await nifty(store)).at(-1)).toEqual(['2026-10-27', 7])
    expect((await nifty(store, 'BSE:SENSEX')).at(-1)).toEqual(['2026-10-26', 1.5])
    expect(r.indexIssues).toEqual(['Sensex: HTTP 403', 'Bankex: HTTP 403', 'BSE 500: HTTP 403'])
  })
})

describe('surveillance list', () => {
  const csv = surveillanceCsv
  const read = async (store: ReturnType<typeof memoryStore>) => store.getJson<Surveillance>(store.manifest()!.surveillance!.file)

  it('is published with the prices, for both exchanges', async () => {
    const store = memoryStore()
    const r = await advance({ store, ...world({ today: '2026-10-28', surveillance: () => csv(1) }) }, { startDate: '2026-10-27' })
    expect(await read(store)).toEqual({ date: '2026-10-28', nse: { AAA: 'L1' }, isin: { INE000A01000: 'L1' } })
    expect(r.surveillanceIssue).toBeUndefined()
    expect(r.sources.find(s => s.id === 'surveillance')).toEqual({ id: 'surveillance', day: '2026-10-28' })
  })
  it('comes later the same evening when it was not out yet, and until then the last one stays', async () => {
    const store = memoryStore()
    await advance({ store, ...world({ today: '2026-10-27', surveillance: () => csv(100) }) }, { startDate: '2026-10-27' })
    const early = await advance({ store, ...world({ today: '2026-10-28', surveillance: d => (d < '2026-10-28' ? csv(100) : undefined) }) })
    expect(early.surveillanceIssue).toBeUndefined()
    expect(store.manifest()).toMatchObject({ latestDate: '2026-10-28', surveillance: { date: '2026-10-27' } })
    expect(await read(store)).toMatchObject({ date: '2026-10-27' })
    const evening = Date.parse('2026-10-28T19:29:00+05:30')
    expect(needsRefresh(store.manifest(), evening)).toBe(false)
    expect(needsRefresh(store.manifest(), evening + 60_000)).toBe(true)
    const later = await advance({ store, ...world({ today: '2026-10-28', surveillance: () => csv(2) }) })
    expect(later.applied).toEqual([])
    expect(await read(store)).toMatchObject({ date: '2026-10-28', nse: { AAA: 'L2' } })
    for (const f of Object.keys(store.manifest()!.urls)) expect(store.files.has(f), f).toBe(true)
  })
  it('takes the newest there is when the last session has none, and says so once that day is over', async () => {
    const store = memoryStore()
    await advance({ store, ...world({ today: '2026-10-28', surveillance: () => undefined }) }, { startDate: '2026-10-26' })
    expect(store.manifest()!.surveillance).toBeUndefined()
    const r = await advance({ store, ...world({ today: '2026-10-29', holidays: ['2026-10-29'], surveillance: d => (d === '2026-10-27' ? csv(1) : undefined) }) })
    expect(store.manifest()!.surveillance!.date).toBe('2026-10-27')
    expect(r.surveillanceIssue).toBe('there is none for 2026-10-28')
    expect(describeRun(r).warnings).toContain('The surveillance list is not up to date: there is none for 2026-10-28')
  })
  it('never holds up the prices, and stays as it was when the file cannot be read or during a rebuild', async () => {
    const store = memoryStore()
    await advance({ store, ...world({ today: '2026-10-27', surveillance: () => csv(1) }) }, { startDate: '2026-10-26' })
    const { file } = store.manifest()!.surveillance!
    for (const bad of [{ status: 403, text: '' }, { status: 200, text: 'a,b\n1,2' }]) {
      const s = memoryStore()
      const r = await advance({ store: s, ...world({ today: '2026-10-28', surveillance: () => bad }) }, { startDate: '2026-10-28' })
      expect(r.latestDate).toBe('2026-10-28')
      expect(r.sources.find(x => x.id === 'surveillance')!.error).toMatch(/^2026-10-28: (HTTP 403|unexpected columns)$/)
    }
    await advance({ store, ...world({ today: '2026-10-27', surveillance: () => undefined }) }, { rebuild: true, startDate: '2026-10-26' })
    expect(store.manifest()!.surveillance!.file).toBe(file)
    expect(store.manifest()!.urls[file]).toBeTruthy()
    expect(store.files.has(file)).toBe(true)
  })
})

describe('metadata: ISIN, names, industry, search list', () => {
  it('fills NSE ISIN and name from the instrument master, industry by ISIN for both exchanges, and ignores bonds and derivatives', async () => {
    const store = memoryStore()
    await advance({ store, ...world({ today: '2026-10-28' }) }, { startDate: '2026-10-27' })
    const m = store.manifest()!
    const nse = await store.getJson<{ stocks: Record<string, { isin?: string; name?: string; sector?: string }> }>(m.snapshots.NSE!.file)
    const bse = await store.getJson<{ stocks: Record<string, { isin?: string; name?: string; sector?: string }> }>(m.snapshots.BSE!.file)
    expect(nse!.stocks['NSE:AAA']).toMatchObject({ isin: 'INE000A01000', name: 'AAA INDUSTRIES LIMITED', sector: 'Capital Goods' })
    expect(bse!.stocks['BSE:500001']).toMatchObject({ isin: 'INE000A01000', name: 'B LTD', sector: 'Capital Goods' }) // BSE's own name wins; sector by shared ISIN
    expect(m.meta).not.toBeNull()
  })

  it('publishes a small search list covering both exchanges', async () => {
    const store = memoryStore()
    await advance({ store, ...world({ today: '2026-10-28' }) }, { startDate: '2026-10-27' })
    const idx = await store.getJson<{ items: string[][] }>(store.manifest()!.search!.file)
    expect(idx!.items).toEqual([['NSE:AAA', 'AAA', 'AAA INDUSTRIES LIMITED', 'INE000A01000', 'Capital Goods'], ['BSE:500001', 'BBB', 'B LTD', 'INE000A01000', 'Capital Goods']].sort((a, b) => a[1].localeCompare(b[1])))
  })

  it('a failed metadata fetch never blocks prices; stocks just stay unenriched and the error is reported', async () => {
    const store = memoryStore()
    const r = await advance({ store, ...world({ today: '2026-10-28', metaFails: true }) }, { startDate: '2026-10-27' })
    expect(r.applied).toEqual(['2026-10-27', '2026-10-28'])
    expect(r.metaError).toBeTruthy()
    expect(store.manifest()!.meta).toBeNull()
    const nse = await store.getJson<{ stocks: Record<string, { isin?: string }> }>(store.manifest()!.snapshots.NSE!.file)
    expect(nse!.stocks['NSE:AAA'].isin).toBeUndefined()
  })

  it('refreshing metadata with no new day rewrites the snapshots under a new revision and retires the old files', async () => {
    const store = memoryStore()
    await advance({ store, ...world({ today: '2026-10-28', metaFails: true }) }, { startDate: '2026-10-27' }) // published without metadata
    const before = store.manifest()!
    expect(before.rev).toBe(1)
    const r = await advance({ store, ...world({ today: '2026-10-28' }) }, { refreshMeta: true })
    expect(r.applied).toEqual([])
    const after = store.manifest()!
    expect(after.rev).toBe(2)
    expect(after.snapshots.NSE!.date).toBe(before.snapshots.NSE!.date) // same day...
    expect(after.snapshots.NSE!.file).not.toBe(before.snapshots.NSE!.file) // ...new file name, so no CDN or cache can serve the old bytes
    expect(after.retired!.map(r => r.file)).toContain(before.snapshots.NSE!.file)
    const nse = await store.getJson<{ stocks: Record<string, { sector?: string }> }>(after.snapshots.NSE!.file)
    expect(nse!.stocks['NSE:AAA'].sector).toBe('Capital Goods')
  })

  it('daily deltas carry the metadata too, so clients that only apply deltas stay enriched', async () => {
    const store = memoryStore()
    await advance({ store, ...world({ today: '2026-10-27' }) }, { startDate: '2026-10-27' })
    await advance({ store, ...world({ today: '2026-10-28' }) })
    const m = store.manifest()!
    const delta = await store.getJson<{ id: string; isin?: string; sector?: string }[]>(m.deltas.find(d => d.ex === 'NSE')!.file)
    expect(delta![0]).toMatchObject({ id: 'NSE:AAA', isin: 'INE000A01000', sector: 'Capital Goods' })
  })
})

describe('rebuild', () => {
  it('replaces the whole published set from scratch and retires every old file', async () => {
    const store = memoryStore()
    await advance({ store, ...world({ today: '2026-10-28' }) }, { startDate: '2026-10-27' })
    const old = store.manifest()!
    const oldFiles = [...store.files.keys()]
    const r = await advance({ store, ...world({ today: '2026-10-28' }) }, { startDate: '2026-10-26', rebuild: true })
    expect(r.applied).toEqual(['2026-10-26', '2026-10-27', '2026-10-28']) // starts over, rather than continuing after the old latest day
    const now = store.manifest()!
    expect(now.rev).toBe(old.rev + 1)
    const nse = await store.getJson<{ dates: string[] }>(now.snapshots.NSE!.file)
    expect(nse!.dates).toHaveLength(3)
    // Metadata is still valid, and the indices and the surveillance list have not changed, so they are kept.
    expect(now.retired!.map(r => r.file).sort()).toEqual(oldFiles.filter(f => !/^(meta|indices|surveillance)-/.test(f)).sort())
    expect(now.meta).toEqual(old.meta)
    // Every file the manifest points at must be downloadable: a missing url is what made the index strip vanish.
    expect(now.urls[now.indices!.file]).toBeTruthy()
    expect(store.files.has(now.indices!.file)).toBe(true)
    expect(now.urls[now.meta!.file]).toBeTruthy()
  })
})

describe('fetching days again', () => {
  const start = async () => {
    const store = memoryStore()
    await advance({ store, ...world({ today: '2026-10-28' }) }, { startDate: '2026-10-19' })
    return store
  }
  const data = async (store: ReturnType<typeof memoryStore>, ex: Exchange) => (await store.getJson<History>(store.manifest()!.snapshots[ex]!.file))!

  it('reads only the days from the chosen one on, and publishes the same history under a new revision', async () => {
    const store = await start()
    const old = store.manifest()!
    const [nse, bse] = [await data(store, 'NSE'), await data(store, 'BSE')]
    const w = world({ today: '2026-10-28' })
    const r = await advance({ store, ...w }, { from: '2026-10-26' })
    expect(r).toMatchObject({ applied: ['2026-10-26', '2026-10-27', '2026-10-28'], refetch: '2026-10-26' })
    expect(w.calls.some(u => u.includes('23102026'))).toBe(false)
    expect(store.manifest()).toMatchObject({ rev: old.rev + 1, latestDate: '2026-10-28' })
    expect(store.manifest()!.staging).toBeUndefined()
    expect(store.manifest()!.refetch).toBeUndefined()
    // These files adjust every price every day, so undoing and redoing it may round a value differently, by one at most.
    for (const [ex, was] of [['NSE', nse], ['BSE', bse]] as const) {
      const now = await data(store, ex)
      expect(now.dates).toEqual(was.dates)
      expect(Object.keys(now.stocks)).toEqual(Object.keys(was.stocks))
      for (const [id, s] of Object.entries(was.stocks)) {
        for (const k of ['o', 'h', 'l', 'c', 'v'] as const) s[k].forEach((x, i) => expect(Math.abs(now.stocks[id][k][i] - x)).toBeLessThanOrEqual(1))
      }
    }
  })
  it('fills in a day that one exchange lacked', async () => {
    const store = memoryStore()
    await advance({ store, ...world({ today: '2026-10-28', nseOnly: ['2026-10-19'] }) }, { startDate: '2026-10-16' })
    expect((await data(store, 'BSE')).dates).not.toContain('2026-10-19')
    await advance({ store, ...world({ today: '2026-10-28' }) }, { from: '2026-10-19' })
    expect((await data(store, 'BSE')).dates).toEqual((await data(store, 'NSE')).dates)
  })
  it('is a plain update when the day is later than the last one', async () => {
    const store = await start()
    const r = await advance({ store, ...world({ today: '2026-10-29' }) }, { from: '2026-10-29' })
    expect(r.applied).toEqual(['2026-10-29'])
    expect(r.rebuilt).toBeUndefined()
  })
  it('goes on where it ran out of time, with the old data published meanwhile', async () => {
    const store = await start()
    const old = store.manifest()!
    const part = await advance({ store, ...world({ today: '2026-10-28' }) }, { from: '2026-10-22', maxDays: 2 })
    expect(part).toMatchObject({ staged: true })
    expect(store.manifest()!.snapshots).toEqual(old.snapshots)
    const rest = await advance({ store, ...world({ today: '2026-10-28' }) })
    expect(rest).toMatchObject({ applied: ['2026-10-26', '2026-10-27', '2026-10-28'], refetch: '2026-10-22' })
    expect(store.manifest()!.staging).toBeUndefined()
    expect((await data(store, 'NSE')).dates).toHaveLength(8)
  })
  it('changes nothing when a file cannot be had, at once or half way, and does not hold up the next day', async () => {
    const store = await start()
    const old = store.manifest()!
    const ctx = { config: DEFAULT_CONFIG, version: null, trigger: 'manual' as const, resumed: false, budgetMs: 60_000, progress: () => undefined }
    const job = ingestJob(() => ({ store, ...world({ today: '2026-10-28', bseFails: ['2026-10-27'] }) }))
    expect(await job.run({ from: '2026-10-26' }, ctx)).toMatchObject({ state: 'failed', summary: expect.stringMatching(/nothing was changed\. BSE, 2026-10-27: .*503/), warnings: [] })
    expect(store.manifest()).toEqual(old)
    expect(await job.refuse!({ from: '2026-10-26' })).toBeNull()

    await advance({ store, ...world({ today: '2026-10-28' }) }, { from: '2026-10-22', maxDays: 2 })
    expect(await advance({ store, ...world({ today: '2026-10-28', holidays: ['2026-10-28'] }) })).toMatchObject({ abandoned: true })
    expect(store.manifest()!.staging).toBeUndefined()
    expect(store.manifest()!.snapshots).toEqual(old.snapshots)
    expect((await advance({ store, ...world({ today: '2026-10-29' }) })).applied).toEqual(['2026-10-29'])
  })
  it('gives way to a full rebuild', async () => {
    const store = await start()
    await advance({ store, ...world({ today: '2026-10-28' }) }, { from: '2026-10-22', maxDays: 2 })
    const r = await advance({ store, ...world({ today: '2026-10-28' }) }, { rebuild: true, startDate: '2026-10-26' })
    expect(r.applied).toEqual(['2026-10-26', '2026-10-27', '2026-10-28'])
    expect(r.refetch).toBeUndefined()
  })
  it('takes a real day up to today only', () => {
    const { params } = ingestJob(() => { throw new Error('not needed') })
    expect(params.safeParse({ from: '2026-10-26' }).success).toBe(true)
    for (const from of ['2026-02-30', '26-10-2026', '2999-01-01', '']) expect(params.safeParse({ from }).success).toBe(false)
  })
})

describe('source reports', () => {
  it('say what each source gave, and what went wrong with it', async () => {
    const store = memoryStore()
    const r = await advance({ store, ...world({ today: '2026-10-28', bseFails: ['2026-10-28'], indexFails: [DEFAULT_CONFIG.market.indices[0].upstox] }) }, { startDate: '2026-10-27' })
    const of = (id: string) => r.sources.find(s => s.id === id)
    expect(of('nse')).toEqual({ id: 'nse', day: '2026-10-28' })
    expect(of('bse')).toEqual({ id: 'bse', day: '2026-10-27', error: expect.stringMatching(/^2026-10-28: .*503/) })
    expect(of('upstox-indices')).toMatchObject({ day: '2026-10-28', error: expect.stringContaining('403') })
    expect(of('companies')).toMatchObject({ day: '2026-10-28' })
  })
  it('leave out a source that had nothing to give yet', async () => {
    const store = memoryStore()
    await advance({ store, ...world({ today: '2026-10-27' }) }, { startDate: '2026-10-27' })
    const r = await advance({ store, ...world({ today: '2026-10-28', holidays: ['2026-10-28'], hour: '08:00' }) })
    expect(r.sources.filter(s => s.id === 'nse' || s.id === 'bse')).toEqual([])
  })
  it('report a failed company list', async () => {
    const r = await advance({ store: memoryStore(), ...world({ today: '2026-10-28', metaFails: true }) }, { startDate: '2026-10-28' })
    expect(r.sources.find(s => s.id === 'companies')).toEqual({ id: 'companies', error: expect.stringContaining('503') })
  })
})

describe('market pulse', () => {
  const mk = (id: string, ex: Exchange, closes: number[], v = 1_000_000, name = id): DayRow[] => closes.map((c, i) => ({ id, ex, sym: id.split(':')[1], name, o: c, h: c, l: c, c, pc: i ? closes[i - 1] : c, v }))
  const history = (series: Record<string, [Exchange, number[], number?]>) => {
    const h = emptyHistory()
    const len = Math.max(...Object.values(series).map(x => x[1].length))
    for (let d = 0; d < len; d++) {
      const rows: DayRow[] = []
      for (const [id, [ex, closes, v]] of Object.entries(series)) if (closes[d] !== undefined) rows.push(mk(id, ex, closes, v)[d])
      applyDay(h, new Date(Date.UTC(2026, 0, 1 + d)).toISOString().slice(0, 10), rows)
    }
    return h
  }

  it("counts advancing, declining and unchanged stocks per exchange, using each stock's own previous close", () => {
    const p = buildPulse(history({ 'NSE:UP': ['NSE', [10000, 10500]], 'NSE:DN': ['NSE', [10000, 9500]], 'NSE:FL': ['NSE', [10000, 10000]], 'BSE:B1': ['BSE', [10000, 10200]] }))
    expect(p.date).toBe('2026-01-02')
    expect(p.NSE).toMatchObject({ total: 3, adv: 1, dec: 1, unch: 1 })
    expect(p.BSE).toMatchObject({ total: 1, adv: 1, dec: 0 })
  })

  it('ranks movers by change, best first and worst first, and keeps illiquid jumps off the list', () => {
    const p = buildPulse(history({
      'NSE:A': ['NSE', [10000, 11000]], 'NSE:B': ['NSE', [10000, 10300]], 'NSE:C': ['NSE', [10000, 9000]], 'NSE:D': ['NSE', [10000, 9800]],
      'NSE:THIN': ['NSE', [10000, 15000], 60_000], // +50%, but about Rs 90 lakh a day: below the Rs 5 crore movers bar
    }), { top: 2 })
    expect(p.NSE!.gainers.map(m => [m.sym, m.chg])).toEqual([['A', 10], ['B', 3]])
    expect(p.NSE!.losers.map(m => [m.sym, m.chg])).toEqual([['C', -10], ['D', -2]])
    expect(p.NSE!.total).toBe(5) // illiquid stocks still count toward breadth
  })

  it('leaves funds out of everything, and keeps a company whose symbol only sounds like one', () => {
    const h = history({
      'NSE:GOLDIAM': ['NSE', [10000, 10500]], 'NSE:OILBETA': ['NSE', [10000, 12000]], 'NSE:NIFTYBEES': ['NSE', [10000, 9000]],
    })
    h.stocks['NSE:GOLDIAM'].isin = 'INE025B01025'
    h.stocks['NSE:OILBETA'].isin = 'INF000X01AB1' // known by its ISIN; NIFTYBEES has none here, and is known by its symbol
    const p = buildPulse(h)
    expect(p.NSE).toMatchObject({ total: 1, adv: 1, dec: 0, losers: [] })
    expect(p.NSE!.gainers.map(m => m.sym)).toEqual(['GOLDIAM'])
  })

  it('skips stocks that did not trade on the latest session, and has no entry for an exchange with nothing', () => {
    const h = emptyHistory()
    applyDay(h, '2026-01-01', [mk('NSE:X', 'NSE', [10000])[0], mk('NSE:Y', 'NSE', [10000])[0]])
    applyDay(h, '2026-01-02', [mk('NSE:X', 'NSE', [10000, 10100])[1]])
    const p = buildPulse(h)
    expect(p.NSE!.total).toBe(1)
    expect(p.BSE).toBeUndefined()
    expect(buildPulse(emptyHistory())).toEqual({ date: '' })
  })

  it('counts 52-week highs and lows only for stocks with enough history', () => {
    const rising = Array.from({ length: 130 }, (_, i) => 10000 + i * 10)
    const falling = Array.from({ length: 130 }, (_, i) => 20000 - i * 10)
    const short = [10000, 11000, 12000]
    const p = buildPulse(history({ 'NSE:R': ['NSE', rising], 'NSE:F': ['NSE', falling], 'NSE:S': ['NSE', short.concat(new Array(127).fill(12000))] }))
    expect(p.NSE).toMatchObject({ highs: 2, lows: 1 }) // R and the flat S sit at their highs; F at its low
  })

  it('is published with each ingest and listed in the manifest', async () => {
    const store = memoryStore()
    await advance({ store, ...world({ today: '2026-10-28' }) }, { startDate: '2026-10-27' })
    const m = store.manifest()!
    expect(m.pulse).toMatchObject({ date: '2026-10-28' })
    const pulse = await store.getJson<{ date: string; NSE?: { total: number } }>(m.pulse!.file)
    expect(pulse).toMatchObject({ date: '2026-10-28', NSE: { total: 1 } })
  })
})

describe('manifests from before revisions existed', () => {
  it('upgrades a manifest with no rev to a numeric revision, never NaN', async () => {
    const store = memoryStore()
    await advance({ store, ...world({ today: '2026-10-27' }) }, { startDate: '2026-10-27' })
    const old: Record<string, unknown> = JSON.parse(JSON.stringify(store.manifest()))
    delete old.rev; delete old.meta; delete old.search; delete old.pulse // what the very first deployment published
    await store.putManifest(old as never)
    const r = await advance({ store, ...world({ today: '2026-10-28' }) })
    expect(r.wrote.some(f => f.includes('NaN') || f.includes('undefined'))).toBe(false)
    expect(Number.isInteger(store.manifest()!.rev)).toBe(true)
    const rb = await advance({ store, ...world({ today: '2026-10-28' }) }, { rebuild: true, startDate: '2026-10-27' })
    expect(rb.wrote.some(f => f.includes('NaN'))).toBe(false)
    expect(Number.isInteger(store.manifest()!.rev)).toBe(true)
  })
})

describe('automatic rebuild when the data version is outdated', () => {
  it('rebuilds by itself once, then carries on normally, with no flag needed', async () => {
    const store = memoryStore()
    await advance({ store, ...world({ today: '2026-10-27' }) }, { startDate: '2026-10-26' })
    const m = JSON.parse(JSON.stringify(store.manifest()))
    expect(m.dataVersion).toBe(DATA_VERSION) // freshly published data is current
    delete m.dataVersion // what a deployment from before versioning left behind
    await store.putManifest(m)
    const first = await advance({ store, ...world({ today: '2026-10-28' }) }, { startDate: '2026-10-26' })
    expect(first.rebuilt).toBe(true)
    expect(first.applied).toEqual(['2026-10-26', '2026-10-27', '2026-10-28']) // started over, not just the new day
    expect(store.manifest()!.dataVersion).toBe(DATA_VERSION)
    const second = await advance({ store, ...world({ today: '2026-10-28' }) })
    expect(second.rebuilt).toBeUndefined()
    expect(second.applied).toEqual([])
  })

  it('a rebuild cut short by the time budget leaves the published data alone and finishes next run', async () => {
    const store = memoryStore()
    await advance({ store, ...world({ today: '2026-10-27' }) }, { startDate: '2026-10-26' })
    const m = JSON.parse(JSON.stringify(store.manifest())); delete m.dataVersion
    await store.putManifest(m)
    const liveFiles = [...store.files.keys()]
    const cut = await advance({ store, ...world({ today: '2026-10-28' }) }, { startDate: '2026-10-19', maxDays: 3 })
    expect(cut.rebuilt).toBe(true)
    expect(cut.staged).toBe(true)
    expect(cut.applied).toHaveLength(3)
    // Clients still see the old, complete data: same latest date, same files, all still downloadable.
    const mid = store.manifest()!
    expect(mid.latestDate).toBe('2026-10-27')
    expect(mid.dataVersion).toBeUndefined()
    expect(mid.snapshots).toEqual(m.snapshots)
    for (const f of liveFiles) expect(store.files.has(f), f).toBe(true)
    expect(mid.staging?.latestDate).toBe('2026-10-21')
    const rest = await advance({ store, ...world({ today: '2026-10-28' }) })
    expect(rest.staged).toBeUndefined()
    expect(rest.applied[0]).toBe('2026-10-22') // resumed from the staged progress, not restarted
    expect(rest.stopped).toBeNull()
    const done = store.manifest()!
    expect(done.latestDate).toBe('2026-10-28')
    expect(done.dataVersion).toBe(DATA_VERSION)
    expect(done.staging).toBeUndefined()
    for (const f of liveFiles.filter(f => !f.startsWith('meta-'))) expect(done.retired!.map(r => r.file), f).toContain(f)
    for (const f of Object.keys(done.urls)) expect(store.files.has(f), f).toBe(true)
    const nse = await store.getJson<{ dates: string[] }>(done.snapshots.NSE!.file)
    expect(nse!.dates[0]).toBe('2026-10-19')
  })

  it('never rebuilds a brand-new, empty store', async () => {
    const r = await advance({ store: memoryStore(), ...world({ today: '2026-10-28' }) }, { startDate: '2026-10-27' })
    expect(r.rebuilt).toBeUndefined()
  })
})
