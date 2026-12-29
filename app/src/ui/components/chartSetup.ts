import { useRef, useState } from 'react'
import { defaultItems, fromSwitches, readItems } from '../../domain/chartItems'
import { CHART_TFS } from '../../domain/timeframes'
import { ownLayout, useLayouts, type ChartSetup } from '../../stores/layouts'

const ITEMS = 'chartIndicators'
const TF = 'chartTf'
const read = (key: string) => { try { return localStorage.getItem(key) } catch { return null } }
const parsed = (key: string): unknown => { try { return JSON.parse(read(key) ?? 'null') } catch { return null } }

/** The setup every stock without a layout of its own opens with, remembered on this device. */
const shared = (): ChartSetup => ({ items: readItems(parsed(ITEMS)) ?? fromSwitches(parsed('chartOpts')) ?? defaultItems(), tf: CHART_TFS.find(t => t.key === read(TF))?.key ?? '1D' })
function remember({ items, tf }: ChartSetup) {
  try { localStorage.setItem(ITEMS, JSON.stringify(items)); localStorage.setItem(TF, tf) } catch { /* storage may be unavailable */ }
}

/**
 * What the chart of one stock shows. With a layout of its own it opens with that, and changes last until the page is left;
 * otherwise changes carry over to every other stock without one.
 */
export function useChartSetup(id: string) {
  const [state, setState] = useState(() => {
    const own = ownLayout(useLayouts.getState().layouts, id)
    return { own: !!own, setup: own ? { items: own.items, tf: own.tf } : shared() }
  })
  const before = useRef<ChartSetup | null>(null)
  before.current ??= shared()
  return {
    setup: state.setup,
    change: (patch: Partial<ChartSetup>) => {
      const setup = { ...state.setup, ...patch }
      setState({ ...state, setup })
      if (!state.own) remember(setup)
    },
    /** It was just saved for this stock alone, so what was changed here is not for the others. */
    keepToItself: () => {
      if (!state.own && before.current) remember(before.current)
      setState({ ...state, own: true })
    },
  }
}
