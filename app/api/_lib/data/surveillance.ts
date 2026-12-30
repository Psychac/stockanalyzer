import type { Surveillance } from '../../../src/domain/surveillance.js'
import type { Meta } from './meta.js'
import { table } from './parse.js'

/** In the file, 100 means the stock is not on that list. Any other number is its stage; for GSM, 0 is a stage too. */
const CLEAR = 100
const LISTS = [['G', 'GSM'], ['L', 'Long_Term_Additional'], ['S', 'Short_Term_Additional'], ['E', 'ESM']] as const

/** NSE `REG1_IND`: symbol -> codes, '' when clear. Null when the columns are not the expected ones. */
export function parseSurveillance(csv: string): Surveillance['nse'] | null {
  const { col, rows } = table(csv)
  const at = LISTS.map(([code, head]) => [code, Object.keys(col).find(k => k === head || k.startsWith(`${head}_`))] as const)
  if (!('Symbol' in col) || at.some(([, k]) => !k) || !rows.length) return null
  const out: Surveillance['nse'] = {}
  for (const r of rows) {
    const stages = at.map(([code, k]) => [code, r[col[k!]]] as const)
    // A value that is not a number says nothing, so the stock is left out and counts as not known.
    if (!r[col.Symbol] || stages.some(([, v]) => !/^\d+$/.test(v ?? ''))) continue
    out[r[col.Symbol]] = stages.filter(([, v]) => Number(v) !== CLEAR).map(([code, v]) => `${code}${Number(v)}`).join(' ')
  }
  return Object.keys(out).length ? out : null
}

export function buildSurveillance(date: string, nse: Surveillance['nse'], meta: Meta | null): Surveillance {
  const isin: Surveillance['isin'] = {}
  for (const [sym, codes] of Object.entries(nse)) if (meta?.nse[sym]) isin[meta.nse[sym][0]] = codes
  return { date, nse, isin }
}
