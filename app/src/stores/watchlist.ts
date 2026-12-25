import { create } from 'zustand'
import type { Exchange } from '../../api/_lib/data/history'
import { db, type ShortlistItem } from '../db/db'

/** The stocks you follow. Adding or removing one from the app goes through `star` and `unstar` in app.ts, which also handle live prices. */
export const useWatchlist = create<{ shortlist: ShortlistItem[] }>(() => ({ shortlist: [] }))
const items = () => useWatchlist.getState().shortlist
const update = (shortlist: ShortlistItem[]) => useWatchlist.setState({ shortlist })

export const isWatched = (id: string) => items().some(s => s.instrumentId === id)
export const watchedExchanges = () => [...new Set(items().map(s => s.instrumentId.slice(0, 3)))].filter((x): x is Exchange => x === 'NSE' || x === 'BSE')

export const loadWatchlist = async () => update(await db.shortlist.orderBy('addedAt').reverse().toArray())

/** False when it was already there. */
export async function addItem(instrumentId: string, source: string): Promise<boolean> {
  if (isWatched(instrumentId)) return false
  const item: ShortlistItem = { instrumentId, status: 'watching', note: '', addedAt: Date.now(), source }
  await db.shortlist.put(item)
  if (isWatched(instrumentId)) return false // a second tap while the first was saving
  update([item, ...items()])
  return true
}
export async function updateItem(instrumentId: string, patch: Partial<Pick<ShortlistItem, 'status' | 'note'>>) {
  await db.shortlist.update(instrumentId, patch)
  update(items().map(s => (s.instrumentId === instrumentId ? { ...s, ...patch } : s)))
}
export async function removeItem(instrumentId: string) {
  await db.shortlist.delete(instrumentId)
  update(items().filter(s => s.instrumentId !== instrumentId))
}
