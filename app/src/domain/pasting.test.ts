import { describe, expect, it } from 'vitest'
import type { Stock } from './importing'
import { matchPasted, parsePaste, saysSo, type Listed } from './pasting'

const brief = (text: string) => parsePaste(text).rows.map(r => [r.code, r.quantity, r.averagePaise])
const why = (text: string) => parsePaste(text).unread.map(u => u.why)

describe('a typed list', () => {
  it('reads a stock, its shares and its average price, however they are divided', () => {
    for (const line of ['HDFC Bank 25 1650.5', 'HDFC Bank 25 1,650.50', 'HDFC Bank, 25, 1,650.50', 'HDFC Bank,25,1650.5', 'HDFC Bank\t25\t₹1,650.50', 'HDFC Bank 25 Rs. 1,650.50', 'HDFC Bank; 25; 1650.50', '"HDFC Bank","25","1,650.50"']) {
      expect(brief(line), line).toEqual([['HDFC Bank', 25, 165_050]])
    }
  })
  it('reads Indian thousands, many lines, and shares without a price', () => {
    expect(brief('IDEA 1,00,000 8.25\r\n\r\nTCS 5')).toEqual([['IDEA', 100_000, 825], ['TCS', 5, null]])
  })
  it('takes an ISIN from anywhere in the line', () => {
    expect(parsePaste('Infosys INE009A01021 10 1500').rows).toEqual([{ code: 'Infosys', isin: 'INE009A01021', quantity: 10, averagePaise: 150_000 }])
    expect(brief('INE009A01021 10')).toEqual([['INE009A01021', 10, null]])
  })
  it('does not guess: unclear lines are left out, with the reason', () => {
    expect(brief('HDFC Bank,10,1,650')).toEqual([]) // 10 shares at 1,650, or three numbers?
    expect(why('HDFC Bank,10,1,650')[0]).toMatch(/more than two numbers/)
    expect(why('TCS 2450.50 10')[0]).toMatch(/before the price/)
    expect(why('TCS 0 10')[0]).toMatch(/above 0/)
    expect(why('TCS -5 10')).toEqual([]) // "TCS -5": a name no stock has, so it is asked for
    expect(why('Hello there')[0]).toMatch(/no number of shares/)
    expect(why('10 2450')[0]).toMatch(/no stock name/)
  })
})

describe('a table with column names', () => {
  it('finds its columns by name, below lines about the account', () => {
    const text = 'Holdings of\tSomeone\nStock Name\tISIN\tQuantity\tAverage buy price\tBuy value\tClosing price\nInfosys Ltd\tINE009A01021\t10\t1,500.25\t15,002.50\t1,600'
    expect(parsePaste(text)).toEqual({ rows: [{ code: 'Infosys Ltd', isin: 'INE009A01021', quantity: 10, averagePaise: 150_025 }], unread: [{ line: 'Holdings of Someone', why: 'It is above the column names.' }] })
  })
  it('works out the average from what was paid', () => expect(brief('Symbol,Qty,Invested value\nTCS,4,"10,001"')).toEqual([['TCS', 4, 250_025]]))
  it('leaves a missing price open, and refuses one it cannot read', () => {
    expect(brief('Symbol,Qty,Avg price\nTCS,4,-')).toEqual([['TCS', 4, null]])
    expect(why('Symbol,Qty,Avg price\nTCS,4,abc')).toEqual(['"abc" is not a price.'])
  })
  it('refuses a price broken in two by its own comma', () => expect(why('Symbol,Qty,Avg price\nTCS,4,1,650')).toEqual(['It has more values than there are column names.']))
  it('leaves out totals and does not choose between two kinds of quantity', () => {
    expect(why('Name\tQuantity\nTotal\t')[0]).toMatch(/whole number/)
    expect(why('Symbol,Quantity Available,Quantity Pledged,Average Price\nTCS,4,2,10')[0]).toMatch(/More than one column/)
  })
})

describe('which stock it is', () => {
  const list: Listed[] = [['NSE:HDFCBANK', 'HDFCBANK', 'HDFC Bank Limited', 'INE1'], ['BSE:HDFCBANK', 'HDFCBANK', 'HDFC Bank Ltd', 'INE1'], ['NSE:M&M', 'M&M', 'Mahindra & Mahindra Limited', 'INE2'], ['NSE:A1', 'A1', 'Twin Ltd', 'INE3'], ['NSE:A2', 'A2', 'Twin Ltd', 'INE4'], ['BSE:ONLY', 'ONLY', 'Only On BSE Ltd', 'INE5']]
  const match = (code: string, held = new Map<string, Stock>(), isin: string | null = null) => matchPasted([{ code, isin, quantity: 1, averagePaise: null }], list, held)[0]
  it('goes by symbol or the whole name, NSE first', () => {
    for (const code of ['hdfcbank', 'HDFCBANK-EQ', 'NSE:HDFCBANK', 'HDFC Bank', 'HDFC BANK LTD.']) expect(match(code), code).toMatchObject({ isin: 'INE1', stock: { instrumentId: 'NSE:HDFCBANK' } })
    expect(match('BSE:HDFCBANK').stock?.instrumentId).toBe('BSE:HDFCBANK')
    expect(match('Mahindra and Mahindra').stock?.instrumentId).toBe('NSE:M&M')
    expect(match('only on bse').stock?.instrumentId).toBe('BSE:ONLY')
  })
  it('leaves a part of a name, a shared name and an unlisted ISIN open', () => {
    for (const code of ['HDFC', 'Twin', '']) expect(match(code).stock, code).toBeNull()
    expect(match('HDFC Bank', undefined, 'INE9').stock).toBeNull()
  })
  it('stays with the listing you hold already, so the shares are not counted twice', () => {
    const held = new Map([['INE1', { instrumentId: 'BSE:HDFCBANK', name: 'HDFC Bank' }]])
    expect(match('HDFCBANK', held).stock?.instrumentId).toBe('BSE:HDFCBANK')
  })
  it('knows when the name says it all', () => {
    expect(saysSo('hdfc bank', { instrumentId: '', name: 'HDFC Bank Limited' })).toBe(true)
    expect(saysSo('ONLY', { instrumentId: '', name: 'Only On BSE Ltd' })).toBe(false)
  })
})
