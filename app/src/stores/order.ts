import { create } from 'zustand'
import type { List } from './nav'

/** What each list shows, in its order, so that the page of a stock can lead to the next one. */
export const useOrder = create<Partial<Record<List, string[]>>>(() => ({}))
export function setOrder(list: List, ids: string[]) {
  const next = [...new Set(ids)]
  if (next.join() !== useOrder.getState()[list]?.join()) useOrder.setState({ [list]: next })
}
