import { create } from 'zustand'
import type { LayoutRecord } from '../../api/_lib/private/records'
import { itemKey, readItems, type ChartItem } from '../domain/chartItems'
import { uid } from '../domain/scanner'
import { CHART_TFS } from '../domain/timeframes'
import type { Timeframe } from '../domain/types'
import { db, record } from '../db/db'

/** What a chart shows: its indicators and its timeframe. */
export interface ChartSetup { items: ChartItem[]; tf: Timeframe }
/** A setup saved by name, for one stock or index, or for all (`instrumentId` null). Shared between your devices. */
export interface Layout extends ChartSetup { id: string; name: string; instrumentId: string | null; savedAt: number }

export const useLayouts = create<{ layouts: Layout[] }>(() => ({ layouts: [] }))
const all = () => useLayouts.getState().layouts

/** An indicator this version of the app does not have is left out; the saved layout keeps it. */
const read = ({ id, name, instrumentId, savedAt, items, timeframe }: LayoutRecord): Layout =>
  ({ id, name, instrumentId, savedAt, items: readItems(items) ?? [], tf: CHART_TFS.find(t => t.key === timeframe)?.key ?? '1D' })

export async function loadLayouts() {
  const next = (await db.layouts.toArray()).map(read).sort((a, b) => a.name.localeCompare(b.name))
  if (JSON.stringify(next) !== JSON.stringify(all())) useLayouts.setState({ layouts: next })
}

/** Those that can be used on a stock: its own first, then the ones for all. */
export const layoutsFor = (layouts: Layout[], id: string) => [...layouts.filter(l => l.instrumentId === id), ...layouts.filter(l => l.instrumentId === null)]
/** What a stock opens with: the layout last saved for it alone, if it has one. */
export const ownLayout = (layouts: Layout[], id: string) => layouts.filter(l => l.instrumentId === id).sort((a, b) => b.savedAt - a.savedAt)[0] as Layout | undefined

const sign = ({ items, tf }: ChartSetup) => [tf, ...items.map(i => `${itemKey(i)}|${i.color}`)].join(';')
export const sameSetup = (a: ChartSetup, b: ChartSetup) => sign(a) === sign(b)

const nameKey = (s: string) => s.trim().toLowerCase()
/** The layout that saving under this name would replace. */
export const namesake = (layouts: Layout[], name: string, instrumentId: string | null) => layouts.find(l => l.instrumentId === instrumentId && nameKey(l.name) === nameKey(name))

export async function saveLayout(name: string, instrumentId: string | null, { items, tf }: ChartSetup) {
  const id = namesake(all(), name, instrumentId)?.id ?? uid()
  await record({ table: 'layouts', op: 'put', value: { id, name: name.trim(), instrumentId, timeframe: tf, items, savedAt: Date.now() } })
  await loadLayouts()
}
export async function deleteLayout(id: string) {
  await record({ table: 'layouts', op: 'delete', id })
  await loadLayouts()
}
