import { create } from 'zustand'
import type { Trade, TradeExit } from '../../api/_lib/private/records'
import { tradeProblem } from '../domain/journal'
import { uid } from '../domain/scanner'
import { istDate } from '../domain/time'
import { db, record } from '../db/db'
import { useConfig } from './config'

/** The trades you took, on this device and in the private database. They may be kept only where holdings may (`useHoldings.open`). */
export const useJournal = create<{ trades: Trade[] }>(() => ({ trades: [] }))
const get = useJournal.getState

export async function loadJournal() {
  const trades = await db.trades.toArray()
  if (JSON.stringify(trades) !== JSON.stringify(get().trades)) useJournal.setState({ trades })
}

async function put(t: Trade): Promise<string | null> {
  const problem = tradeProblem(t, istDate(Date.now()))
  if (problem) return problem
  await record({ table: 'trades', op: 'put', value: t })
  await loadJournal()
  return null
}
const change = (id: string, make: (t: Trade) => Trade) => {
  const t = get().trades.find(x => x.id === id)
  return t ? put(make(t)) : Promise.resolve('This trade is no longer there.')
}

/** Each of these gives what is wrong, or null when it was saved. */
export const addTrade = (t: Omit<Trade, 'id' | 'addedAt' | 'exits' | 'configVersion'>) =>
  put({ ...t, id: uid(), addedAt: Date.now(), exits: [], configVersion: useConfig.getState().version })
export const addExit = (id: string, exit: TradeExit) => change(id, t => ({ ...t, exits: [...t.exits, exit].sort((a, b) => a.date.localeCompare(b.date)) }))
export const undoExit = (id: string) => change(id, t => ({ ...t, exits: t.exits.slice(0, -1) }))
export const noteTrade = (id: string, note: string) => change(id, t => ({ ...t, note }))

export async function removeTrade(id: string) {
  await record({ table: 'trades', op: 'delete', id })
  await loadJournal()
}
