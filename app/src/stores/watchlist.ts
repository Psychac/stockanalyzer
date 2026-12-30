import { create } from 'zustand'
import type { Exchange } from '../../api/_lib/data/history'
import { db, record, type ShortlistItem } from '../db/db'
import { useConfig } from './config'
import { useMarket } from './market'

/** The stocks and indices you follow. Adding or removing one from the app goes through `star` and `unstar` in app.ts, which also handle live prices. */
export const useWatchlist = create<{ shortlist: ShortlistItem[] }>(() => ({ shortlist: [] }))
const items = () => useWatchlist.getState().shortlist
const update = (shortlist: ShortlistItem[]) => useWatchlist.setState({ shortlist })

export const isWatched = (id: string) => items().some(s => s.instrumentId === id)
/** An index has its own files and its own live feed, so nothing that loads or scans stocks may ask for it. */
export const isIndex = (id: string) => useMarket.getState().indexHistory.has(id) || useConfig.getState().values.market.indices.some(i => i.id === id)
/** What you follow without the indices. */
export const watchedStocks = () => items().map(s => s.instrumentId).filter(id => !isIndex(id))
export const watchedExchanges = () => [...new Set(watchedStocks().map(id => id.slice(0, 3)))].filter((x): x is Exchange => x === 'NSE' || x === 'BSE')

export async function loadWatchlist() {
  const next = await db.shortlist.orderBy('addedAt').reverse().toArray()
  // Most syncs change nothing; the same list again would redraw every screen that uses it.
  if (JSON.stringify(next) !== JSON.stringify(items())) update(next)
}

/** False when it was already there. */
export async function addItem(instrumentId: string, source: string): Promise<boolean> {
  if (isWatched(instrumentId)) return false
  const item: ShortlistItem = { instrumentId, status: 'watching', note: '', addedAt: Date.now(), source }
  await record({ table: 'watchlist', op: 'add', value: item })
  if (isWatched(instrumentId)) return false // a second tap while the first was saving
  update([item, ...items()])
  return true
}
export async function updateItem(instrumentId: string, patch: Partial<Pick<ShortlistItem, 'status' | 'note'>>) {
  const item = items().find(s => s.instrumentId === instrumentId)
  if (!item) return
  const value = { ...item, ...patch }
  update(items().map(s => (s === item ? value : s)))
  await record({ table: 'watchlist', op: 'put', value })
}
/** Put back what was just removed, with its group and note. */
export async function restoreItem(item: ShortlistItem) {
  if (isWatched(item.instrumentId)) return
  await record({ table: 'watchlist', op: 'put', value: item })
  update([item, ...items()])
}
export async function removeItem(instrumentId: string) {
  await record({ table: 'watchlist', op: 'delete', id: instrumentId })
  update(items().filter(s => s.instrumentId !== instrumentId))
}
