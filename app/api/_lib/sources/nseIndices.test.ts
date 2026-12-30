import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG } from '../../../src/config/schema.js'
import source from './nseIndices.js'

const text = readFileSync(fileURLToPath(new URL('../../../../docs/samples/ind_close_all_24122026.csv', import.meta.url)), 'utf8')
const read = async (body: string, market = DEFAULT_CONFIG.market) => source.parse(await source.fetch({ fetchText: async () => ({ status: 200, text: body }) } as never, '2026-12-24', market))

describe('the NSE index file', () => {
  it('has every NSE index of the built-in list in the real file of 24 Dec 2026, and leaves BSE out', async () => {
    const p = (await read(text))!
    expect(p.date).toBe('2026-12-24')
    expect(Object.keys(p.bars).sort()).toEqual(DEFAULT_CONFIG.market.indices.map(i => i.id).filter(id => id.startsWith('NSE:')).sort())
    expect(p.bars['NSE:NIFTY50']).toEqual(['2026-12-24', 25490.45, 25496.25, 25253, 25280.4])
    expect(p.bars['NSE:NIFTYMID'][4]).toBe(14182.95)
    expect(p.bars['NSE:INDIAVIX']).toEqual(['2026-12-24', 13.07, 13.49, 12.47, 12.66])
  })
  it('knows the names for a config saved before they were in it, and for an index you added', async () => {
    const indices = [...DEFAULT_CONFIG.market.indices.map(({ id, name, upstox }) => ({ id, name, upstox })), { id: 'NSE:PHARMA', name: 'Pharma', upstox: 'NSE_INDEX|Nifty Pharma' }, { id: 'NSE:NONE', name: 'None', upstox: 'NSE_INDEX|Not there' }]
    const { bars } = (await read(text, { ...DEFAULT_CONFIG.market, indices }))!
    expect(bars['NSE:NIFTYFIN'][4]).toBe(28273.35)
    expect(bars['NSE:PHARMA'][4]).toBeGreaterThan(0)
    expect(bars['NSE:NONE']).toBeUndefined()
  })
  it('leaves out an index with a close only, and refuses other columns', async () => {
    const indices = [{ id: 'NSE:DIV', name: 'x', upstox: 'NSE_INDEX|Nifty50 Dividend Points' }]
    expect((await read(text, { ...DEFAULT_CONFIG.market, indices }))!.bars).toEqual({})
    expect(await read('a,b\n1,2')).toBeNull()
  })
})
