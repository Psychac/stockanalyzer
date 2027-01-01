import type { BrokerRow, Stock } from './importing.js'
import { company } from './words.js'

/**
 * Reads a list of holdings copied from a spreadsheet, or typed: one stock on each line, with its shares and average price. A line
 * that could be read in two ways is not read at all, and says why.
 */
export interface PastedRow extends BrokerRow { symbol?: string }
export interface Unread { line: string; why: string }
export interface Pasted { rows: PastedRow[]; unread: Unread[] }

const NUMBER = /^(\d+|\d{1,3}(,\d{2,3})*,\d{3})(\.\d+)?$/
const num = (s: string) => (NUMBER.test(s) ? Number(s.replace(/,/g, '')) : null)
const ISIN = /^IN[A-Z0-9]{9}\d$/i

/** A comma inside quotes does not divide. */
function quoted(line: string): string[] {
  const out = ['']
  let inside = false
  for (const ch of line) {
    if (ch === '"') inside = !inside
    else if (ch === ',' && !inside) out.push('')
    else out[out.length - 1] += ch
  }
  return out
}
const typedLine = (line: string) => { const words = line.split(/\s+/); return words.length > 1 && num(words.at(-1)!) !== null && words.every(w => !w.includes(',') || num(w) !== null) }
function cellsOf(line: string, table = false): string[] {
  const cells = line.includes('\t') ? line.split('\t')
    : line.includes(';') ? line.split(';') : line.includes('|') ? line.split('|')
    : line.includes('"') ? quoted(line)
    : table ? line.split(',')
    : /,\s/.test(line) ? line.split(/,\s+/)
    : typedLine(line) ? line.split(/\s+/) : line.split(',')
  return cells.map(c => c.trim())
}

interface Columns { count: number; name: number; symbol: number; isin: number; quantity: number; average: number; value: number; /** Several could be the shares. */ unclear: boolean }
/** The columns, when this line names them. */
function columnsOf(line: string): Columns | null {
  const cells = cellsOf(line, true).map(c => c.toLowerCase().replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim())
  const at = (re: RegExp) => cells.findIndex(c => re.test(c))
  const name = at(/^((stock|company|instrument|scrip|security|fund) )?name$|^(stock|company|instrument|scrip|security)$/), symbol = at(/^(trading ?)?symbol$|^ticker$/), isin = at(/^isin\b/)
  const exactly = at(/^((net|total|holding) )?(qty|quantity)$|^(((no|number) of )?shares|units)$/)
  const some = cells.flatMap((c, i) => (/^(qty|quantity)\b/.test(c) ? [i] : []))
  const quantity = exactly >= 0 ? exactly : some[0] ?? -1
  if (quantity < 0 || Math.max(name, symbol, isin) < 0) return null
  return {
    count: cells.length, name, symbol, isin, quantity, unclear: exactly < 0 && some.length > 1,
    average: at(/^(avg|average)\b|^(buy|purchase) (avg|average|price|rate)\b/), value: at(/^(buy|invested|investment|purchase) (value|amount)\b|^invested$/),
  }
}

const SHARES = 'The number of shares must be a whole number above 0, before the price.'
function rowFrom(code: string, shares: number | null, averagePaise: number | null, more: Partial<PastedRow>): PastedRow | string {
  if (!code) return 'There is no stock name.'
  if (shares === null || shares <= 0 || !Number.isSafeInteger(shares)) return SHARES
  return { code, isin: null, quantity: shares, averagePaise, ...more }
}

/** With column names above it. */
function tableRow(line: string, c: Columns): PastedRow | string {
  const cells = cellsOf(line, true)
  if (cells.slice(c.count).some(Boolean)) return 'It has more values than there are column names.'
  const text = (i: number) => (i < 0 ? '' : cells[i] ?? '')
  const amount = (i: number) => num(text(i).replace(/^(₹|rs\.?|inr)\s*/i, ''))
  const shares = amount(c.quantity)
  for (const i of [c.average, c.value]) if (text(i) && amount(i) === null && !/^[-–]$/.test(text(i))) return `"${text(i)}" is not a price.`
  const average = amount(c.average), value = amount(c.value)
  const averagePaise = average ? average * 100 : value && shares ? (value * 100) / shares : null
  const isin = ISIN.test(text(c.isin)) ? text(c.isin).toUpperCase() : null
  return rowFrom(text(c.name) || text(c.symbol) || (isin ?? ''), shares, averagePaise, { isin, ...(text(c.symbol) ? { symbol: text(c.symbol) } : {}) })
}

/** Without column names: the stock, its shares, then perhaps the average price. */
function plainRow(raw: string): PastedRow | string {
  const line = raw.replace(/(₹|\brs\.?|\binr)\s*(?=\d)/gi, '')
  let cells = cellsOf(line).filter(Boolean)
  if (cells.length === 1) cells = line.split(/\s+/)
  const isin = cells.find(c => ISIN.test(c))?.toUpperCase() ?? null
  cells = cells.filter(c => !ISIN.test(c))
  let from = cells.length
  while (from > 0 && num(cells[from - 1]) !== null) from--
  const numbers = cells.slice(from).map(c => num(c)!)
  if (!numbers.length) return 'There is no number of shares at its end.'
  if (numbers.length > 2) return 'It has more than two numbers. Give only the shares and the average price, or copy the column names too.'
  return rowFrom(cells.slice(0, from).join(' ') || (isin ?? ''), numbers[0], numbers[1] ? numbers[1] * 100 : null, { isin })
}

export function parsePaste(text: string): Pasted {
  const lines = text.split(/\r?\n/).filter(l => l.trim())
  // Only looked for near the top: exports start with a few lines about the account.
  const top = lines.slice(0, 30).findIndex(l => columnsOf(l))
  const columns = top < 0 ? null : columnsOf(lines[top])
  if (columns?.unclear) return { rows: [], unread: [{ line: lines[top].trim(), why: 'More than one column could be the number of shares. Name the right one "Quantity".' }] }
  const out: Pasted = { rows: [], unread: [] }
  lines.forEach((line, i) => {
    if (i === top) return
    const row = columns && i > top ? tableRow(line, columns) : columns ? 'It is above the column names.' : plainRow(line.trim())
    if (typeof row === 'string') out.unread.push({ line: line.trim().replace(/\t/g, ' '), why: row })
    else out.rows.push(row)
  })
  return out
}

const plain = (name: string) => company(name).toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim().replace(/^the /, '')
export type Listed = readonly [id: string, symbol: string, name: string, isin: string, ...unknown[]]

/** A stock you hold on one exchange stays there: the other listing of the same company is the same shares. `held` is by ISIN. */
export const keepListing = (stock: Stock, isin: string | null | undefined, held: Map<string, Stock>): Stock => (isin && held.get(isin)) || stock

/** The stock each row is, by ISIN, symbol or its whole name, or null. A name two companies share is nobody's. */
export function matchPasted(rows: PastedRow[], list: readonly Listed[], held: Map<string, Stock>): (BrokerRow & { stock: Stock | null })[] {
  const byIsin = new Map<string, Listed>(), bySymbol = new Map<string, Listed>(), byName = new Map<string, Listed | null>()
  // The last one wins: NSE over BSE.
  for (const ex of ['BSE:', 'NSE:']) for (const s of list) {
    if (!s[0].startsWith(ex)) continue
    if (s[3]) byIsin.set(s[3], s)
    bySymbol.set(s[1].toUpperCase(), s)
    bySymbol.set(s[0].toUpperCase(), s)
    const name = plain(s[2] || ''), had = byName.get(name)
    if (name) byName.set(name, had === undefined || (had && had[3] && had[3] === s[3]) ? s : null)
  }
  const symbolOf = (s: string) => bySymbol.get(s.toUpperCase().replace(/(-EQ|\.NS|\.BO)$/, '').trim())
  return rows.map(({ symbol, ...r }) => {
    // An ISIN that is not listed settles it: a name would only be a guess against it.
    const s = r.isin ? byIsin.get(r.isin) : (symbol && symbolOf(symbol)) || symbolOf(r.code) || byName.get(plain(r.code))
    const isin = r.isin ?? (s?.[3] || null)
    const stock = s ? keepListing({ instrumentId: s[0], name: s[2] || s[1] }, isin, held) : (isin && held.get(isin)) || null
    return { ...r, isin, stock }
  })
}
/** Whether what was written plainly names this stock, so that it need not be shown beside it. */
export const saysSo = (code: string, stock: Stock) => plain(code) === plain(stock.name)
