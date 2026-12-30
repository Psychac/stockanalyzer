import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { buildSurveillance, parseSurveillance } from './surveillance.js'

const real = parseSurveillance(readFileSync(fileURLToPath(new URL('../../../../docs/samples/REG1_IND241226.csv', import.meta.url)), 'utf8'))!
const HEAD = 'Symbol,GSM,Long_Term_Additional_A,Short_Term_Additional_B,ESM'

describe('the NSE surveillance file', () => {
  it('gives every stock in the real file of 24 Dec 2026 a status', () => {
    const codes = Object.values(real)
    const on = (letter: string) => codes.filter(c => c.split(' ').some(x => x[0] === letter)).length
    expect(codes).toHaveLength(3641)
    // Counted in the file by hand: every value but 100, per column.
    expect([on('G'), on('L'), on('S'), on('E')]).toEqual([73, 107, 51, 184])
    expect(real.RELIANCE).toBe('')
  })
  it('takes 0 as a stage and 100 as clear, and joins lists', () => {
    expect(parseSurveillance(`${HEAD}\nA,0,100,100,100\nB,100,1,100,2\nC,100,100,100,100`)).toEqual({ A: 'G0', B: 'L1 E2', C: '' })
  })
  it('leaves out a stock with a value it cannot read, rather than calling it clear', () => {
    expect(parseSurveillance(`${HEAD}\nA,,100,100,100\nB,100,100,100,100`)).toEqual({ B: '' })
  })
  it('refuses a file without the expected columns', () => {
    expect(parseSurveillance('Symbol,GSM,ESM\nA,100,100')).toBeNull()
    expect(parseSurveillance('<html></html>')).toBeNull()
  })
  it('adds the ISINs that are known', () => {
    expect(buildSurveillance('2026-12-24', { A: 'L1', B: '' }, { date: '', nse: { A: ['INE1', 'A Ltd'] }, sector: {} })).toEqual({ date: '2026-12-24', nse: { A: 'L1', B: '' }, isin: { INE1: 'L1' } })
  })
})
