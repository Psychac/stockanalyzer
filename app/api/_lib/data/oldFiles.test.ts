import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG } from '../../../src/config/schema.js'
import bse, { oldBseUrl } from '../sources/bseOld.js'
import nse, { oldNseUrl } from '../sources/nseOld.js'
import type { Net, OldPriceSource } from '../source.js'
import { parseOldBse } from './oldFiles.js'
import { unzipOne } from './unzip.js'

const zip = (name: string) => new Uint8Array(readFileSync(fileURLToPath(new URL(`../../../../docs/samples/${name}`, import.meta.url))))
const asked: string[] = []
const get = (source: OldPriceSource, date: string, bytes: Uint8Array, status = 200) =>
  source.fetch({ fetchBytes: async (url: string) => { asked.push(url); return { status, bytes } } } as unknown as Net, date, DEFAULT_CONFIG.market)
const read = async (source: OldPriceSource, date: string, name: string) => {
  const p = source.parse(await get(source, date, zip(name)))!
  return { ...p, by: new Map(p.rows.map(r => [r.id, r])) }
}

describe('the real old files', () => {
  it('NSE, 15 Jan 2015: shares and funds, by their ISIN', async () => {
    const { date, rows, by } = await read(nse, '2015-01-15', 'cm15JAN2015bhav.csv.zip')
    expect(date).toBe('2015-01-15')
    expect(by.get('NSE:20MICRONS')).toEqual({ id: 'NSE:20MICRONS', ex: 'NSE', sym: '20MICRONS', isin: 'INE144J01027', o: 4600, h: 4750, l: 4215, c: 4565, pc: 4570, v: 103198 })
    expect(rows.every(r => r.isin?.startsWith('IN'))).toBe(true)
    expect(by.get('NSE:NIFTYBEES')?.isin).toMatch(/^INF/)
    expect(rows.length).toBe(1505) // 1460 EQ and BE shares, 1 SME, 40 funds, 4 shares with other voting rights
    expect(rows.filter(r => r.b === 'T').length).toBeGreaterThan(50)
  })
  it('NSE, 13 Jan 2005: no ISIN, so funds are still among them', async () => {
    const { date, rows, by } = await read(nse, '2005-01-13', 'cm13JAN2005bhav.csv.zip')
    expect(date).toBe('2005-01-13')
    expect(by.get('NSE:3MINDIA')).toEqual({ id: 'NSE:3MINDIA', ex: 'NSE', sym: '3MINDIA', o: 55200, h: 55200, l: 53800, c: 53800, pc: 53855, v: 200 })
    expect(rows.length).toBe(809) // 748 EQ and 61 BE, without two bonds
    expect(by.has('NSE:NIFTYBEES')).toBe(true)
  })
  it('BSE, 15 Jan 2015: the day comes from the name of the file', async () => {
    const { date, rows, by, unknown } = await read(bse, '2015-01-15', 'EQ150115_CSV.ZIP')
    expect(date).toBe('2015-01-15')
    expect(by.get('BSE:500002')).toEqual({ id: 'BSE:500002', ex: 'BSE', sym: 'ABB LTD.', o: 129900, h: 129900, l: 126110, c: 126765, pc: 125690, v: 6934 })
    expect(unknown).toEqual({})
    // A 316, B 2144, T 497, M 23, Z 18, P 17, D 5, DT 1, MT 1. Not the funds in E, nor what is no share.
    expect(rows.length).toBe(3022)
    expect(['BSE:590095', 'BSE:580001', 'BSE:700102'].some(id => by.has(id))).toBe(false)
  })
  it('are asked for under their addresses', () => {
    expect(asked).toEqual([oldNseUrl('2015-01-15'), oldNseUrl('2005-01-13'), oldBseUrl('2015-01-15')])
    expect(oldNseUrl('2015-01-15')).toBe('https://nsearchives.nseindia.com/content/historical/EQUITIES/2015/JAN/cm15JAN2015bhav.csv.zip')
    expect(oldBseUrl('2015-01-15')).toBe('https://www.bseindia.com/download/BhavCopy/Equity/EQ150115_CSV.ZIP')
  })
})

describe('what is not a usable file', () => {
  const page = new TextEncoder().encode('\r\n<!DOCTYPE html><html></html>')
  it('is a missing day when BSE sends a web page, or the answer is 404', async () => {
    expect((await get(bse, '2005-01-13', page)).status).toBe(404)
    expect((await get(nse, '2005-01-13', new Uint8Array(), 404)).status).toBe(404)
  })
  it('is an error when the zip is cut short, changed or something else', async () => {
    const good = zip('EQ150115_CSV.ZIP')
    await expect(get(bse, '2015-01-15', good.slice(0, 5000))).rejects.toThrow('not complete')
    await expect(get(bse, '2015-01-15', new TextEncoder().encode('Busy'))).rejects.toThrow('not complete')
    const changed = good.slice()
    changed[2000] ^= 0xff
    expect(() => unzipOne(changed)).toThrow()
  })
  it('has other columns', () => {
    expect(nse.parse({ status: 200, name: 'x', text: 'a,b\n1,2' })).toBeNull()
    expect(bse.parse({ status: 200, name: 'x', text: 'a,b\n1,2' })).toBeNull()
  })
  it('names groups it does not know, and gives no day when the name has none', () => {
    const head = 'SC_CODE,SC_NAME,SC_GROUP,SC_TYPE,OPEN,HIGH,LOW,CLOSE,LAST,PREVCLOSE,NO_TRADES,NO_OF_SHRS,NET_TURNOV,TDCLOINDI'
    const p = parseOldBse({ status: 200, name: 'other.csv', text: `${head}\n500001,X  ,B1,Q,1,1,1,1,1,1,1,1,1,\n500002,Y,A ,Q,1,1,1,1,1,1,1,1,1,` })!
    expect(p).toMatchObject({ date: null, unknown: { B1: 1 } })
    expect(p.rows.map(r => r.id)).toEqual(['BSE:500002'])
  })
})
