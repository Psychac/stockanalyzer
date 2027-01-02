import { describe, expect, it } from 'vitest'
import { explainHoldings, type BrokerTrade } from './tradeHistory'

const trade = (side: 'buy' | 'sell', quantity: number, date: string, code = 'ITC'): BrokerTrade => ({ code, side, date, quantity, amountPaise: quantity * 10_000, chargesPaise: 0 })
const held = (quantity: number, code = 'ITC') => ({ code, instrumentId: `NSE:${code}`, name: code, quantity })
const none = () => undefined

describe('whether the trades explain what is held', () => {
  it('takes off sales, oldest purchase first, and dates what is left', () => {
    const trades = [trade('buy', 10, '2021-03-01'), trade('buy', 5, '2023-05-02'), trade('sell', 10, '2024-01-10')]
    expect(explainHoldings([held(5)], trades, none, 25)).toEqual([{ code: 'ITC', name: 'ITC', held: 5, fromTrades: 5, short: 0, matches: true, since: '2023-05-02' }])
  })
  it('does not match when shares came another way, or a purchase is missing', () => {
    expect(explainHoldings([held(25)], [trade('buy', 10, '2021-03-01')], none, 25)[0]).toMatchObject({ fromTrades: 10, matches: false, since: null })
    expect(explainHoldings([held(5)], [trade('sell', 3, '2021-03-01'), trade('buy', 5, '2022-03-01')], none, 25)[0]).toMatchObject({ fromTrades: 5, short: 3, matches: false, since: null })
    expect(explainHoldings([held(5)], [], none, 25)[0]).toMatchObject({ fromTrades: 0, matches: false })
  })
  it('follows splits and bonuses, one after the other', () => {
    const events = [{ date: '2022-06-10', factor: 0.2, what: 'Split, ₹10 to ₹2' }, { date: '2023-06-10', factor: 0.5, what: 'Bonus 1:1' }]
    // 10 become 50, then 100. The 7 bought later stay 7.
    expect(explainHoldings([held(107)], [trade('buy', 10, '2021-03-01'), trade('buy', 7, '2024-03-01')], () => events, 25)[0]).toMatchObject({ fromTrades: 107, matches: true, since: '2021-03-01' })
  })
  it('passes an event whose terms are not known', () => {
    expect(explainHoldings([held(20)], [trade('buy', 10, '2021-03-01')], () => [{ date: '2022-06-10', factor: 0.5, what: null }], 25)[0]).toMatchObject({ fromTrades: 10, matches: false })
  })
  it('adds up two rows of one stock, and puts what does not match first', () => {
    const r = explainHoldings([held(6), held(4), held(1, 'TCS')], [trade('buy', 10, '2021-03-01')], none, 25)
    expect(r.map(x => [x.code, x.held, x.matches])).toEqual([['TCS', 1, false], ['ITC', 10, true]])
  })
})
