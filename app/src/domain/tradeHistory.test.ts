import { describe, expect, it } from 'vitest'
import { historyOf, type BrokerTrade, type Demerger, type HistoryOptions } from './tradeHistory'
import type { PriceEvent } from './types'

/** Price in rupees. Charges are 1 rupee. */
const trade = (side: 'buy' | 'sell', quantity: number, price: number, date: string, code = 'ITC'): BrokerTrade => ({ code, side, date, quantity, amountPaise: quantity * price * 100, chargesPaise: 100 })
const run = (trades: BrokerTrade[], events: Record<string, PriceEvent[]> = {}, demergers: Demerger[] = []) => {
  const o: HistoryOptions = { account: 'ICICI Direct', source: 'breeze', addedAt: 5, eventsOf: id => events[id], jumpPct: 25, demergers }
  return historyOf(trades, code => (code === '?' ? undefined : { instrumentId: `NSE:${code}`, name: code, isin: `IN${code}` }), o)
}

describe('what the trades say of each stock', () => {
  it('takes off sales, oldest purchase first, and keeps dates, cost and charges', () => {
    const p = run([trade('sell', 10, 150, '2024-01-10'), trade('buy', 5, 120, '2023-05-02'), trade('buy', 10, 100, '2021-03-01'), trade('buy', 1, 1, '2021-03-01', '?')])
    expect([...p.keys()]).toEqual(['NSE:ITC'])
    expect(p.get('NSE:ITC')).toMatchObject({ quantity: 5, short: 0, costPaise: 60_000, lots: [{ date: '2023-05-02', chargesPaise: 100 }], sales: [{ bought: '2021-03-01', sold: '2024-01-10', proceedsPaise: 150_000, costPaise: 100_000 }] })
  })
  it('keeps what was sold completely, and says when a purchase is missing', () => {
    expect(run([trade('buy', 5, 100, '2023-05-02'), trade('sell', 5, 110, '2023-06-02')]).get('NSE:ITC')).toMatchObject({ quantity: 0, short: 0 })
    expect(run([trade('sell', 3, 100, '2021-03-01'), trade('buy', 5, 100, '2022-03-01')]).get('NSE:ITC')).toMatchObject({ quantity: 5, short: 3 })
  })
  it('gives the same ids whatever the order, and different ones to two alike on a day', () => {
    const list = [trade('buy', 5, 100, '2023-05-02'), trade('buy', 5, 100, '2023-05-02'), trade('buy', 2, 100, '2023-05-02')]
    const ids = (t: BrokerTrade[]) => run(t).get('NSE:ITC')!.entries.map(e => [e.id, e.quantity]).sort()
    expect(ids(list)).toEqual(ids([...list].reverse()))
    expect(new Set(ids(list).map(x => x[0])).size).toBe(3)
  })
  it('follows splits and bonuses, one after the other, and passes one whose terms are not known', () => {
    const events = { 'NSE:ITC': [{ date: '2022-06-10', factor: 0.2, what: 'Split, ₹10 to ₹2' }, { date: '2023-06-10', factor: 0.5, what: 'Bonus 1:1' }, { date: '2023-08-10', factor: 0.5, what: null }] }
    // 10 become 50, then 100. The 7 bought later stay 7.
    expect(run([trade('buy', 10, 100, '2021-03-01'), trade('buy', 7, 10, '2024-03-01')], events).get('NSE:ITC')).toMatchObject({ quantity: 107, costPaise: 107_000 })
  })
})

describe('a company that parted', () => {
  const TATA: Demerger = { from: 'NSE:TMPV', to: 'NSE:TMCV', toName: 'Tata Motors', date: '2025-10-14', get: 1, per: 1, costPct: 31.15 }
  const fall = { 'NSE:TMPV': [{ date: '2025-10-14', factor: 0.6, what: 'Demerger' }] }
  // 50 bought and 12 sold before the day: 38 are left. 12 more that day and later give nothing of the new company.
  const trades = [trade('buy', 50, 800, '2024-12-19', 'TMPV'), trade('sell', 12, 700, '2025-03-03', 'TMPV'), trade('buy', 2, 400, '2025-10-14', 'TMPV'), trade('buy', 10, 400, '2025-11-20', 'TMPV')]

  it('gives shares of the new one with the old date, and shares the cost between them', () => {
    for (const events of [fall, {}]) {
      const p = run(trades, events, [TATA]), old = p.get('NSE:TMPV')!, parted = p.get('NSE:TMCV')!
      // 38 x 800 = 30,400 rupees: 68.85% is 20,930.40 and 31.15% is 9,469.60.
      expect(old).toMatchObject({ quantity: 50, short: 0, costPaise: 2_093_040 + 480_000 })
      expect(parted).toMatchObject({ quantity: 38, short: 0, costPaise: 946_960, lots: [{ date: '2024-12-19' }], name: 'Tata Motors' })
      // What was sold before it keeps its whole cost.
      expect(old.sales).toMatchObject([{ quantity: 12, costPaise: 960_000 }])
    }
  })
  it('adds later trades in the new one', () => {
    expect(run([...trades, trade('sell', 8, 350, '2025-12-01', 'TMCV')], fall, [TATA]).get('NSE:TMCV')).toMatchObject({ quantity: 30, sales: [{ quantity: 8, bought: '2024-12-19' }] })
  })
  it('gives nothing when the old shares were bought after, sold before, or are not all known', () => {
    expect(run(trades.slice(2), fall, [TATA]).has('NSE:TMCV')).toBe(false)
    expect(run([trades[0], trade('sell', 50, 700, '2025-03-03', 'TMPV')], fall, [TATA]).has('NSE:TMCV')).toBe(false)
    expect(run([trade('sell', 60, 700, '2024-01-03', 'TMPV'), ...trades], fall, [TATA]).has('NSE:TMCV')).toBe(false)
  })
})
