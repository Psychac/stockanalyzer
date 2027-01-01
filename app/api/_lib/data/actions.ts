import { factorOn, type Action, type Doubt } from '../../../src/domain/adjust.js'
import { lastTrade, type DayRow, type History, type Stock } from './history.js'
import { nseDate } from './parse.js'

/** Splits, bonuses and other events from NSE's list of corporate actions, and how they meet the prices (see src/domain/adjust.ts). */
export interface Listed { symbol: string; isin: string; actions: Action[] }

const paise = (rupees: string) => Math.round(Number(rupees) * 100)
/** Events that change what a share is worth by an amount the terms do not give. */
const OTHER = /rights|demerger|de-merger|spin.?off|scheme|arrangement|amalgamation|capital reduction|reduction of capital|split|sub-?division|consolidation|bonus/i

/** What one line of the list says. Dividends, interest and buybacks give nothing: exchanges do not adjust prices for them. */
export function actionsIn(subject: string, exDate: string): Action[] {
  const out: Action[] = []
  let rest = subject
  const take = (re: RegExp, make: (m: RegExpExecArray) => Action) => { const m = re.exec(rest); if (m) { out.push(make(m)); rest = rest.replace(m[0], ' ') } }
  // Older lines have no "from", and some no spaces: "Fv Split Rs.10/- To Rs.2/", "Split-Rs.10tors.2/".
  take(/(?:face value split|split|sub-?division|consolidation)[^/]*?\br[se]\.?\s*(\d+(?:\.\d+)?).*?(?:\b|(?<=\d))to\s*r[se]\.?\s*(\d+(?:\.\d+)?)/i, m => ({ kind: 'split', exDate, from: paise(m[1]), to: paise(m[2]) }))
  take(/bonus(?:\s+issue)?(?:\s+shares in the ratio of)?\s*-?\s*(\d+)\s*:\s*(\d+)/i, m => ({ kind: 'bonus', exDate, free: Number(m[1]), held: Number(m[2]) }))
  const usable = out.filter(a => a.kind === 'split' ? a.from > 0 && a.to > 0 && a.from !== a.to : a.kind === 'bonus' && a.free > 0 && a.held > 0)
  // What is left of a line that was read is only the rest of its wording, unless it names another event.
  const left = usable.length ? rest.replace(/face value|\bfv\b|\(?sub-?division\)?|split/gi, ' ') : subject
  return OTHER.test(left) ? [...usable, { kind: 'other', exDate, what: subject.trim().slice(0, 80) }] : usable
}

/** The series that are shares, as in the daily file. The list has government bonds too. */
const SHARES = ['EQ', 'BE', 'BZ', 'SM', 'ST']

/** Throws when the answer is not a list of corporate actions. */
export function parseActions(json: unknown): Listed[] {
  if (!Array.isArray(json)) throw new Error('the answer is not a list')
  const out: Listed[] = []
  const seen = new Set<string>()
  for (const r of json as { symbol?: unknown; series?: unknown; exDate?: unknown; subject?: unknown; isin?: unknown }[]) {
    if (typeof r?.symbol !== 'string' || typeof r.subject !== 'string' || typeof r.exDate !== 'string') throw new Error('the list has unexpected fields')
    const date = nseDate(r.exDate)
    const key = `${r.symbol}|${r.exDate}|${r.subject}`.toLowerCase()
    if (!date || !SHARES.includes(String(r.series)) || seen.has(key)) continue
    seen.add(key)
    const actions = actionsIn(r.subject, date)
    if (actions.length) out.push({ symbol: r.symbol, isin: typeof r.isin === 'string' ? r.isin : '', actions })
  }
  return out
}

/** The company and kind of share. The rest of an ISIN changes with a split, so it cannot be compared whole. */
const issueOf = (isin?: string) => (isin && isin.length === 12 ? isin.slice(0, 9) : undefined)

/** Finds what is listed for a stock: on NSE by symbol, on BSE by company. */
export class ActionList {
  #bySymbol = new Map<string, Action[]>()
  #byIssue = new Map<string, Action[]>()
  constructor(listed: Listed[]) {
    for (const { symbol, isin, actions } of listed) {
      this.#bySymbol.set(symbol, [...(this.#bySymbol.get(symbol) ?? []), ...actions])
      const issue = issueOf(isin)
      if (issue) this.#byIssue.set(issue, [...(this.#byIssue.get(issue) ?? []), ...actions])
    }
  }
  of(s: Pick<Stock, 'ex' | 'sym' | 'isin'>): Action[] {
    return (s.ex === 'NSE' ? this.#bySymbol.get(s.sym) : undefined) ?? this.#byIssue.get(issueOf(s.isin) ?? '') ?? []
  }
}

/** A few words for the chart. */
export const actionWords = (a: Action) => {
  const rs = (p: number) => `₹${p / 100}`
  return a.kind === 'split' ? `${a.to < a.from ? 'Split' : 'Merged shares'}, ${rs(a.from)} to ${rs(a.to)}` : a.kind === 'bonus' ? `Bonus ${a.free}:${a.held}` : a.what
}
export const wordsOf = (actions: Action[]) => actions.map(actionWords).join(' and ')

export interface StockDoubt extends Doubt { id: string; sym: string; what: string }

/**
 * Give the rows of one day the factor the list says, where it has something for them. A row without one is left to its previous
 * close (see `applyDay`). `covered`: whether the list would have this stock, so that a change it does not have is worth a word.
 */
export function markRows(h: History, date: string, rows: DayRow[], list: ActionList, covered: (r: DayRow) => boolean): { rows: DayRow[]; doubts: StockDoubt[] } {
  const doubts: StockDoubt[] = []
  const out = rows.map(r => {
    const s = h.stocks[r.id]
    const before = s && lastTrade(h, s)
    if (!before) return r
    const actions = list.of(r).filter(a => a.exDate > before.date && a.exDate <= date)
    const { factor, doubt } = factorOn(before.c, { date, o: r.o, c: r.c, pc: r.pc }, actions)
    if (doubt && (doubt.why !== 'unlisted' || covered(r))) doubts.push({ ...doubt, id: r.id, sym: r.sym, what: wordsOf(actions) })
    if (!actions.length) return r
    return { ...r, f: factor ? [factor.num, factor.den, wordsOf(actions)] as DayRow['f'] : [1, 1] as DayRow['f'] }
  })
  return { rows: out, doubts }
}

/**
 * Look again at days that are stored already, from `from` on, for when the list could not be read then or has changed since. The
 * stored prices are never touched, only the factors. Returns the stocks that changed.
 */
export function revise(h: History, list: ActionList, from: string): { changed: string[]; doubts: StockDoubt[] } {
  const changed: string[] = []
  const doubts: StockDoubt[] = []
  for (const s of Object.values(h.stocks)) {
    const actions = list.of(s).filter(a => a.exDate >= from)
    if (!actions.length) continue
    let last = -1
    for (let i = 0; i < h.dates.length; i++) {
      if (!(s.c[i] > 0)) continue
      const p = last
      last = i
      const date = h.dates[i]
      const due = p < 0 ? [] : actions.filter(a => a.exDate > h.dates[p] && a.exDate <= date)
      if (!due.length) continue
      const had = s.f?.find(f => f[0] === date)
      const was = had ? had[1] / had[2] : 1
      const { factor, doubt } = factorOn(s.c[p], { date, o: s.o[i], c: s.c[i], pc: s.c[p] * was }, due)
      if (Math.abs((factor ? factor.num / factor.den : 1) / was - 1) < 1e-9 && (!had || had[3])) continue
      const others = (s.f ?? []).filter(f => f[0] !== date)
      s.f = factor ? [...others, [date, factor.num, factor.den, wordsOf(due)] as NonNullable<Stock['f']>[number]].sort((a, b) => a[0].localeCompare(b[0])) : others
      if (!s.f.length) delete s.f
      changed.push(s.id)
      if (doubt) doubts.push({ ...doubt, id: s.id, sym: s.sym, what: wordsOf(due) })
    }
  }
  return { changed: [...new Set(changed)], doubts }
}

/** Why someone should look at it. */
export function doubtWords(d: StockDoubt): string {
  const at = `${d.id.slice(0, 3)} ${d.sym}, ${d.date}`
  const times = (x: number) => `${Math.round(x * 1000) / 1000}`
  if (d.why === 'unlisted') return `${at}: the previous close was changed (times ${times(d.reported)}), but NSE's list has nothing for it. The change was used.`
  if (d.why === 'no-factor') return `${at}: "${d.what}" is listed, but the previous close did not change, so older prices are as they were.`
  if (d.why === 'opened') return `${at}: "${d.what}" is listed without terms, and the previous close did not change. The opening price was used (times ${times(d.used)}).`
  return `${at}: "${d.what}" is listed (times ${times(d.listed!)}), but the previous close says times ${times(d.reported)}. ${d.used === d.listed ? 'The list was used' : 'The previous close was used'}, as trading opened nearer to it.`
}
