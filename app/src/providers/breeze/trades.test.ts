import { describe, expect, it } from 'vitest'
import { ProviderError } from '../errors'
import { RateLimiter } from '../rateLimiter'
import type { BreezeSession } from './session'
import { allTrades, fetchTrades, parseTrades, walkTrades, type TradePage } from './trades'

/** The example in ICICI's documentation. */
const ROW = { book_type: 'Trade-Book', trade_date: '05-Feb-2025', stock_code: 'ITC', action: 'Buy', quantity: '1', average_cost: '452.20', brokerage_amount: '1.50', product_type: 'limit', exchange_code: 'NSE', order_id: '20250205N300012345', total_taxes: '0.25', expiry_date: null, right: null, strike_price: null }
const session: BreezeSession = { appKey: 'KEY', sessionToken: 'T', userId: 'U', streamToken: 'S', obtainedAt: 0, expiresAt: Number.MAX_SAFE_INTEGER }

describe('the trade list', () => {
  it('reads a row, whose cost is for all its shares, leaves out options and counts what it cannot read', () => {
    expect(parseTrades([ROW, { ...ROW, action: 'Sell', quantity: '5', average_cost: '7,900.00' }, { ...ROW, expiry_date: '27-Feb-2025' }, { ...ROW, trade_date: 'soon' }, { ...ROW, quantity: '0' }])).toEqual({
      trades: [{ code: 'ITC', side: 'buy', date: '2025-02-05', quantity: 1, amountPaise: 45_220, chargesPaise: 175 }, { code: 'ITC', side: 'sell', date: '2025-02-05', quantity: 5, amountPaise: 790_000, chargesPaise: 175 }],
      unread: 2,
    })
  })
  it('tells no trades from a failure', async () => {
    const ask = (body: unknown, status = 200) => fetchTrades(session, 'NSE', '2025-01-01', '2025-01-30', new RateLimiter(1000, 1000), async () => new Response(JSON.stringify(body), { status }))
    expect(await ask({ Success: null, Status: 404, Error: 'No Data Found' })).toEqual({ trades: [], unread: 0 })
    expect((await ask({ Success: [ROW] })).trades).toHaveLength(1)
    await expect(ask({ Success: null, Status: 500, Error: 'Date range too long' })).rejects.toMatchObject({ kind: 'api' })
    await expect(ask({ Success: null, Error: 'Invalid checksum' })).rejects.toMatchObject({ kind: 'auth' })
    await expect(ask({ relayError: 'setup', message: 'BREEZE_SECRET_KEY is not set' }, 403)).rejects.toThrow('BREEZE_SECRET_KEY is not set')
  })
})

describe('going back through the trades', () => {
  const span = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1
  /** A broker with these trading days and a rule about what it answers. */
  const broker = (days: string[], rule: (from: string, to: string) => 'ok' | 'empty' | 'fail' = () => 'ok') => {
    const asked: [string, string][] = []
    const ask = async (from: string, to: string): Promise<TradePage> => {
      asked.push([from, to])
      const r = rule(from, to)
      if (r === 'fail') throw new ProviderError('Something went wrong', 'api')
      return { unread: 0, trades: r === 'empty' ? [] : days.filter(d => d >= from && d <= to).map(date => ({ code: 'ITC', side: 'buy', date, quantity: 1, amountPaise: 1, chargesPaise: 0 })) }
    }
    return { ask, asked }
  }
  const DAYS = ['2026-12-31', '2026-12-02', '2025-06-10', '2024-01-01']
  const datesOf = (w: { trades: { date: string }[] }) => w.trades.map(t => t.date)

  it('asks for every day once and stops after three quiet years', async () => {
    const { ask, asked } = broker(DAYS)
    const w = await walkTrades(ask, '2026-12-31')
    expect(datesOf(w)).toEqual(DAYS)
    expect(w).toMatchObject({ days: 30, failed: [], stopped: false })
    for (let i = 1; i < asked.length; i++) expect(span(asked[i][1], asked[i - 1][0])).toBe(2)
    expect(asked.at(-1)![0]).toBe('2000-01-01')
    expect(asked.length).toBeLessThan(80)
  })
  it('finds a trade from before a long pause', async () => {
    expect(datesOf(await walkTrades(broker([...DAYS, '2009-05-05']).ask, '2026-12-31'))).toEqual([...DAYS, '2009-05-05'])
  })
  it('uses short pieces when a month is refused, or quietly gives nothing', async () => {
    for (const no of ['fail', 'empty'] as const) {
      const w = await walkTrades(broker(DAYS, (a, b) => (span(a, b) > 10 ? no : 'ok')).ask, '2026-12-31')
      expect(datesOf(w), no).toEqual(DAYS)
      expect(w.days).toBe(10)
    }
  })
  it('stops after three failures in a row, and says where and why', async () => {
    const w = await walkTrades(broker(DAYS, from => (from < '2025-12-31' ? 'fail' : 'ok')).ask, '2026-12-31')
    expect(datesOf(w)).toEqual(DAYS.slice(0, 2))
    expect(w.stopped).toBe(true)
    expect(w.failed).toHaveLength(3)
    expect(w.failed[0].why).toBe('Something went wrong')
  })
  it('adds both exchanges, and does not ask BSE in short pieces once a month has worked', async () => {
    const nse = broker(DAYS), bse = broker([])
    const r = await allTrades(session, () => {}, (_s, ex, a, b) => (ex === 'NSE' ? nse : bse).ask(a, b))
    expect(r.note).toBeNull()
    expect(r.trades).toHaveLength(4)
    expect(bse.asked.length).toBeLessThan(45)
  })
  it('does not go on when the login is refused', async () => {
    await expect(walkTrades(async () => { throw new ProviderError('Log in again', 'auth') }, '2026-12-31')).rejects.toThrow('Log in again')
  })
})
