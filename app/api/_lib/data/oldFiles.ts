import type { Board } from '../../../src/domain/board.js'
import type { DayRow } from './history.js'
import { BSE_GROUPS, NSE_SERIES, int, nseDate, paise, table } from './parse.js'
import type { Net, OldFile } from '../source.js'
import { unzipOne } from './unzip.js'

/**
 * The daily files the exchanges published before their present ones. Without an ISIN a fund cannot be told from a share, and a
 * symbol or code can have changed hands since, so rows with no `isin` must be matched to a company before they are used.
 */
export interface OldParsed {
  /** Null when the file does not say. */
  date: string | null
  rows: DayRow[]
  /** Groups of shares this reader does not know, with their number of rows. Left out, and worth a word. */
  unknown: Record<string, number>
}

/** A zipped file. One that is not there gives 404: BSE answers with a web page instead. */
export async function fetchZipped(net: Net, url: string): Promise<OldFile> {
  const { status, bytes } = await net.fetchBytes(url)
  if (status !== 200) return { status, name: '', text: '' }
  if (/^\s*</.test(Buffer.from(bytes.subarray(0, 64)).toString('latin1'))) return { status: 404, name: '', text: '' }
  const { name, data } = unzipOne(bytes)
  return { status, name, text: data.toString('latin1') }
}

const numbers = (r: string[], at: number[]) => at.map(i => paise(r[i]))

/** NSE `cmDDMONYYYYbhav.csv`. The older ones have no ISIN. Null when the columns are not the expected ones. */
export function parseOldNse({ text }: OldFile): OldParsed | null {
  const { col, rows } = table(text)
  const need = ['OPEN', 'HIGH', 'LOW', 'CLOSE', 'PREVCLOSE', 'SYMBOL', 'SERIES', 'TOTTRDQTY', 'TIMESTAMP']
  if (need.some(k => !(k in col))) return null
  const prices = need.slice(0, 5).map(k => col[k])
  const out: DayRow[] = []
  let date: string | null = null
  for (const r of rows) {
    const board = NSE_SERIES[r[col.SERIES]]
    // Funds stay in, as in the present files: these series hold shares and funds only.
    const isin = r[col.ISIN] || undefined
    if (board === undefined) continue
    const [o, h, l, c, pc] = numbers(r, prices)
    if (!(o && h && l && c) || h < l) continue
    date ??= nseDate(r[col.TIMESTAMP])
    const sym = r[col.SYMBOL]
    out.push({ id: `NSE:${sym}`, ex: 'NSE', sym, ...(isin && { isin }), o, h, l, c, pc, v: int(r[col.TOTTRDQTY]), ...(board && { b: board }) })
  }
  return { date, rows: out, unknown: {} }
}

/** D and DT, for new listings, are gone since. E held only funds then, F bonds. */
const OLD_GROUPS: Record<string, Board | ''> = { ...BSE_GROUPS, D: '', DT: 'T' }
const NOT_SHARES = ['E', 'F', 'G']

/** BSE `EQDDMMYY.CSV`. The day is only in the name of the file, there is no ISIN, and names are cut at 12 letters. */
export function parseOldBse({ name, text }: OldFile): OldParsed | null {
  const { col, rows } = table(text)
  const need = ['OPEN', 'HIGH', 'LOW', 'CLOSE', 'PREVCLOSE', 'SC_CODE', 'SC_NAME', 'SC_GROUP', 'SC_TYPE', 'NO_OF_SHRS']
  if (need.some(k => !(k in col))) return null
  const prices = need.slice(0, 5).map(k => col[k])
  const out: DayRow[] = []
  const unknown: Record<string, number> = {}
  for (const r of rows) {
    const group = r[col.SC_GROUP]
    // Q is a share. The others are bonds, preference shares and a depository receipt.
    if (r[col.SC_TYPE] !== 'Q' || NOT_SHARES.includes(group)) continue
    const board = OLD_GROUPS[group]
    if (board === undefined) { unknown[group] = (unknown[group] ?? 0) + 1; continue }
    const [o, h, l, c, pc] = numbers(r, prices)
    if (!(o && h && l && c) || h < l) continue
    out.push({ id: `BSE:${r[col.SC_CODE]}`, ex: 'BSE', sym: r[col.SC_NAME], o, h, l, c, pc, v: int(r[col.NO_OF_SHRS]), ...(board && { b: board }) })
  }
  const d = /^EQ(\d{2})(\d{2})(\d{2})\.CSV$/i.exec(name)
  return { date: d && `20${d[3]}-${d[2]}-${d[1]}`, rows: out, unknown }
}
