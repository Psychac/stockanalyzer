import { create } from 'zustand'
import type { Exchange } from '../../api/_lib/data/history'
import type { AccountCheck, Entry, Pool, PoolRecord } from '../../api/_lib/private/records'
import { istDate } from '../domain/time'
import { dateProblem, entryProblem, positionsOf, type Position } from '../domain/holdings'
import type { BrokerRow, ImportChange, Stock } from '../domain/importing'
import { eventEntries, type Due } from '../domain/ownSplits'
import { historyOf, type TradedStock } from '../domain/tradeHistory'
import { keepListing, matchPasted, type PastedRow } from '../domain/pasting'
import { resultOf } from '../domain/journal'
import { uid } from '../domain/scanner'
import { clearPrivate, db, holdingsOpen, record } from '../db/db'
import type { ProviderEntry, TradeList } from '../providers/entry'
import { useConfig } from './config'
import { loginOf } from './connection'
import { loadJournal, useJournal } from './journal'
import { isinFor, loadMarketData, loadSearchIndex, marketSet, useMarket } from './market'
import { watchedExchanges } from './watchlist'

/** What you hold, on this device and in the private database. `open`: may it be kept? Null until a server has said so. */
export const useHoldings = create<{ entries: Entry[]; positions: Position[]; pools: PoolRecord[]; checks: AccountCheck[]; open: boolean | null }>(() => ({ entries: [], positions: [], pools: [], checks: [], open: null }))
const get = useHoldings.getState

export async function loadHoldings() {
  const [entries, pools, checks, open] = await Promise.all([db.entries.toArray(), db.pools.toArray(), db.checks.toArray(), holdingsOpen()])
  if (open !== get().open) useHoldings.setState({ open })
  if (JSON.stringify(pools) !== JSON.stringify(get().pools)) useHoldings.setState({ pools })
  if (JSON.stringify(checks) !== JSON.stringify(get().checks)) useHoldings.setState({ checks })
  if (JSON.stringify(entries) !== JSON.stringify(get().entries)) useHoldings.setState({ entries, positions: positionsOf(entries) })
}

/** The stocks you hold, or have an open trade in. */
export const ownedIds = (): string[] =>
  [...new Set([...get().positions.filter(p => p.quantity > 0), ...useJournal.getState().trades.filter(t => resultOf(t).left > 0)].map(x => x.instrumentId))]
/** The exchanges whose prices the app needs: those of the stocks you follow, hold or trade. */
export const followedExchanges = (): Exchange[] => [...new Set([...watchedExchanges(), ...ownedIds().map(id => id.slice(0, 3) as Exchange)])]

/** An account by its name: "groww" and "Groww" are one. */
export const accountNamed = (name: string) => get().entries.find(x => x.account.toLowerCase() === name.trim().toLowerCase())?.account ?? name.trim()

export type NewEntry = Pick<Entry, 'account' | 'instrumentId' | 'name' | 'side' | 'date' | 'quantity' | 'amountPaise' | 'chargesPaise'>
/** Gives what is wrong with it, or null when it was saved. */
export async function addEntry(e: NewEntry): Promise<string | null> {
  const account = accountNamed(e.account)
  const isin = isinFor(e.instrumentId)
  const now = Date.now()
  const value: Entry = { ...e, account, ...(isin ? { isin } : {}), id: uid(), addedAt: now, source: 'manual' }
  const problem = entryProblem(get().entries, value, istDate(now))
  if (problem) return problem
  await record({ table: 'entries', op: 'add', value })
  await loadHoldings()
  return null
}
/** Say when shares were bought. Gives what is wrong with the date, or null when it was saved. */
export async function dateEntry(id: string, date: string): Promise<string | null> {
  const e = get().entries.find(x => x.id === id)
  if (!e) return 'This entry is no longer there.'
  const problem = dateProblem(get().entries, id, date, istDate(Date.now()))
  if (problem) return problem
  await record({ table: 'entries', op: 'put', value: { ...e, date } })
  await loadHoldings()
  return null
}
/** Let a holding follow a split or bonus, or say that its numbers were right already. */
export async function answerSplit(p: Position, due: Due, follow: boolean): Promise<null> {
  await record(...eventEntries(p, due, follow, Date.now()).map(value => ({ table: 'entries' as const, op: 'put' as const, value })))
  await loadHoldings()
  return null
}
export async function removeEntry(id: string) {
  await record({ table: 'entries', op: 'delete', id })
  await loadHoldings()
}

/** Say what a holding is for. One id for each, so two devices change the same record. */
export async function setPool(account: string, instrumentId: string, pool: Pool) {
  await record({ table: 'pools', op: 'put', value: { id: `${account}|${instrumentId}`, account, instrumentId, pool } })
  await loadHoldings()
}

const checked = (account: string, checkedAt: number) => ({ table: 'checks' as const, op: 'put' as const, value: { id: account, account, checkedAt } })
/** Say that an account is still as it is here. */
export async function confirmAccount(name: string) {
  await record(checked(accountNamed(name), Date.now()))
  await loadHoldings()
}

/** What a broker says you hold, with the stock each row is, or null when it is not recognised. Changes nothing. */
export async function fetchFrom(from: ProviderEntry): Promise<(BrokerRow & { stock: Stock | null })[]> {
  const session = loginOf(from.id).session
  if (!from.holdings || !session) throw new Error(`Log in to ${from.label} first.`)
  const [rows] = await Promise.all([from.holdings.fetch(session), loadSearchIndex()])
  const byIsin = new Map<string, Stock>()
  // Most certain last, as the last one wins: BSE, then NSE, then what you chose yourself in an earlier import.
  const listed = (useMarket.getState().searchIndex ?? []).filter(i => i[3])
  for (const ex of ['BSE:', 'NSE:']) for (const i of listed) if (i[0].startsWith(ex)) byIsin.set(i[3], { instrumentId: i[0], name: i[2] || i[1] })
  for (const e of get().entries) if (e.source === from.id && e.isin) byIsin.set(e.isin, { instrumentId: e.instrumentId, name: e.name })
  const found = (r: BrokerRow) => (r.isin ? byIsin.get(r.isin) : undefined)
  const byCode = await from.holdings.byCode(rows.filter(r => !found(r)).map(r => r.code))
  const held = heldByIsin(from.holdings.account)
  return rows.map(r => ({ ...r, stock: known(found(r) ?? byCode.get(r.code), r.isin, held) }))
}

/** What a broker says you bought and sold, with the stock for each of its codes. Changes nothing. */
export async function fetchTradesFrom(from: ProviderEntry, onProgress: (from: string, found: number) => void): Promise<TradeList & { stocks: Map<string, Stock> }> {
  const session = loginOf(from.id).session
  if (!from.holdings?.trades || !session) throw new Error(`Log in to ${from.label} first.`)
  // The market files have the splits and bonuses.
  const [list] = await Promise.all([from.holdings.trades(session, onProgress), loadMarketData(['NSE', 'BSE']), loadSearchIndex()])
  return { ...list, stocks: await from.holdings.byCode([...new Set(list.trades.map(t => t.code))]) }
}
/** Each stock as those trades have it. A stock among the holdings is the one it was recognised as there. */
export function historiesFrom({ trades, stocks }: Awaited<ReturnType<typeof fetchTradesFrom>>, rows: (BrokerRow & { stock: Stock | null })[], from: ProviderEntry): Map<string, Position> {
  const held = new Map(rows.flatMap(r => (r.stock ? [[r.code, { ...r.stock, isin: r.isin }] as const] : [])))
  const stockOf = (code: string): TradedStock | undefined => {
    const s = held.get(code) ?? stocks.get(code)
    return s && { isin: isinFor(s.instrumentId), ...s }
  }
  const { bets, demergers } = useConfig.getState().values
  return historyOf(trades, stockOf, { account: accountNamed(from.holdings!.account), source: from.id, addedAt: Date.now(), eventsOf: id => marketSet(id)?.events, jumpPct: bets.splitPct, demergers: demergers.parted })
}

/** The listing of each company this account holds already. */
const heldByIsin = (account: string) => new Map(get().positions.filter(p => p.account === accountNamed(account) && p.quantity > 0).flatMap(p => {
  const isin = p.entries.find(e => e.isin)?.isin ?? isinFor(p.instrumentId)
  return isin ? [[isin, { instrumentId: p.instrumentId, name: p.name }] as const] : []
}))
const known = (stock: Stock | undefined, isin: string | null, held: Map<string, Stock>) => (stock ? keepListing(stock, isin, held) : null)

/** The stock each pasted row is, or null when it is not recognised. Changes nothing. */
export async function matchPaste(rows: PastedRow[], account: string): Promise<(BrokerRow & { stock: Stock | null })[]> {
  await loadSearchIndex()
  const list = useMarket.getState().searchIndex
  if (!list) throw new Error('The list of stocks could not be loaded. Check your connection and try again.')
  return matchPasted(rows, list, heldByIsin(account))
}
export const PASTED = 'pasted'

/** Save what the preview showed, all of it or nothing. One id for each stock, so importing on two devices does not count the shares twice. A pasted list can be of any account, so there the account is part of it. */
export async function applyImport(accountName: string, source: string, changes: ImportChange[]) {
  const account = accountNamed(accountName)
  const addedAt = Date.now()
  const from = source === PASTED ? `${source}:${account}` : source
  await record(...changes.flatMap(c => [
    ...c.old.map(e => ({ table: 'entries' as const, op: 'delete' as const, id: e.id })),
    ...(c.history ? c.history.entries.map(value => ({ table: 'entries' as const, op: 'put' as const, value })) : c.quantity > 0 ? [{ table: 'entries' as const, op: 'put' as const, value: { id: `${from}:${c.instrumentId}`, account, instrumentId: c.instrumentId, ...(c.isin ? { isin: c.isin } : {}), name: c.name, side: 'held' as const, date: null, quantity: c.quantity, amountPaise: c.amountPaise!, chargesPaise: 0, addedAt, source } }] : []),
  ]), checked(account, addedAt))
  await loadHoldings()
}

/** After signing out, holdings and trades do not stay behind on this device. Those the server does not have yet do, or they would be lost. */
export async function forgetHoldings() {
  await clearPrivate()
  await Promise.all([loadHoldings(), loadJournal()])
}
