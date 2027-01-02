import { createContext, useContext, useRef, type ReactNode, type TouchEvent } from 'react'
import { createPortal } from 'react-dom'
import { create } from 'zustand'
import type { CheckLine, Order } from '../../domain/page'
import { placeIn } from '../../domain/page'
import { chartOf, back, go, swap, useNav } from '../../stores/nav'
import { useOrder } from '../../stores/order'
import { pct } from '../format'
import { useWide } from '../hooks'
import { Icon } from './icon'
import { Check, Choice } from './parts'

/* What the page of every stock, fund and index is made of, from top to bottom. The rules are in docs/design/yardstick.md, section 3. */

/** From edge to edge on a phone, up to the top of the screen. */
export const TOP = 'bg-chart max-wide:-mx-5 max-wide:first:-mt-2'

/** The one before and after it in the list it was opened from. */
function usePlace(id: string) {
  const { route, list } = useNav()
  const place = placeIn(useOrder(s => s[list]) ?? [], id)
  // On a desktop the list itself can be the address. Then Back has to lead to it.
  return { place, open: (next: string) => (route === 'stock' ? swap : go)('stock', next) }
}

/** Under this many pixels it was not meant as a swipe. The edges belong to the phone's own way back. */
const SWIPE = 70, EDGE = 24
/** A page you can also leave sideways, to the next in the list. Not from a chart or a field, where a finger does other things. */
export function Pages({ id, children }: { id: string; children: ReactNode }) {
  const { place, open } = usePlace(id)
  const from = useRef<{ x: number; y: number } | null>(null)
  const start = (e: TouchEvent) => {
    const { clientX: x, clientY: y } = e.touches[0]
    const busy = e.touches.length > 1 || x < EDGE || x > innerWidth - EDGE || (e.target as Element).closest('[role=slider], canvas, input, textarea, select, dialog, .overflow-x-auto')
    from.current = busy ? null : { x, y }
  }
  const end = (e: TouchEvent) => {
    const was = from.current, now = e.changedTouches[0]
    from.current = null
    if (!was || !place) return
    const dx = now.clientX - was.x
    if (Math.abs(dx) < SWIPE || Math.abs(now.clientY - was.y) > Math.abs(dx) / 2) return
    const next = dx < 0 ? place.after : place.before
    if (next) open(next)
  }
  return <div onTouchStart={start} onTouchEnd={end}>{children}</div>
}

/** Where you are: back, its name, and the way to the next one. */
export function PageBar({ id, name }: { id: string; name: string }) {
  const wide = useWide()
  const { place, open } = usePlace(id)
  const step = (to: string | null, icon: string, label: string) => <button className="icon-btn disabled:opacity-45" aria-label={label} disabled={!to} onClick={() => to && open(to)}><Icon name="up" className={icon} /></button>
  return (
    <div className="flex min-h-12 flex-wrap items-center pr-2 pl-2">
      {wide ? <span className="w-3" /> : <button className="icon-btn" aria-label="Back" onClick={() => back(useNav.getState().list)}><Icon name="back" /></button>}
      {/* With large text the arrows go to a line of their own before the name is cut to nothing. */}
      <h1 className="min-w-32 flex-1 truncate font-semibold">{name}</h1>
      {place && <div className="ml-auto flex items-center"><span className="px-1 text-small whitespace-nowrap text-quiet">{place.at} of {place.of}</span>{step(place.before, 'size-6', 'The one before')}{step(place.after, 'size-6 rotate-180', 'The next one')}</div>}
    </div>
  )
}

/** The price, what it did today, and always the time it is from. Without colour: a fact, before any opinion. */
export const PagePrice = ({ value, change, when, late }: { value: string; change: number | null; when: string; /** It should be newer. */ late?: boolean }) => (
  <div className="flex flex-wrap items-center justify-between gap-x-3 px-5">
    <p className="text-big font-semibold">{value}</p>
    <p className="text-right text-small text-quiet">{change !== null && <span className="block">{pct(change)}</span>}<span className={late ? 'font-semibold text-ink' : ''}>{when}</span></p>
  </div>
)
export const Sentence = ({ children }: { children: ReactNode }) => <p className="px-5 pt-1 pb-3 text-say text-pretty">{children}</p>

export type View = 'stop' | 'index'
/** What the chart shows, for each kind of page. Outside the page, so the next stock opens the same way. */
const useView = create<Record<string, View>>(() => ({}))
export const useChartView = (kind: string, views: { key: View; label: string }[]): View | undefined => {
  const chosen = useView(s => s[kind])
  return (views.find(v => v.key === chosen) ?? views[0])?.key
}
/** Under the chart: what it shows, and the way to the full one. */
export function ChartChoice({ id, kind, views }: { id: string; kind: string; views: { key: View; label: string }[] }) {
  const value = useChartView(kind, views)
  const full = () => go('stock', chartOf(id))
  if (!value) return <div className="bg-chart px-4 pt-2 pb-3"><button className="min-h-11 w-full rounded-xl bg-page text-small font-semibold" onClick={full}>Full chart</button></div>
  return <Choice<View | 'full'> onChart label="What the chart shows" value={value} options={[...views, { key: 'full', label: 'Full chart' }]} onPick={k => (k === 'full' ? full() : useView.setState({ [kind]: k }))} />
}

/** What to do, as an order. Red only when a stop was hit. */
export const Do = ({ order, children }: { order: Order; children?: ReactNode }) => (
  <section aria-label="What to do" className={order.stop ? 'mt-4 rounded-xl bg-stop px-4 py-4 text-on-stop' : 'pt-6'}>
    <h2 className="text-do font-semibold text-balance">{order.head}</h2>
    {order.why && <p className={`mt-1.5 text-pretty ${order.stop ? '' : 'text-quiet'}`}>{order.why}</p>}
    {children}
  </section>
)
export const Part = ({ title, what, children }: { title: string; what?: ReactNode; children: ReactNode }) => (
  <section className="min-w-0 pt-6"><div className="flex flex-wrap items-baseline justify-between gap-x-3 pb-1"><h2 className="text-say font-semibold">{title}</h2>{what && <span className="text-small text-quiet">{what}</span>}</div>{children}</section>
)
/** Passed and failed together, each with its figure. */
export const Checks = ({ title, checks, children }: { title: string; checks: CheckLine[]; children?: ReactNode }) => (
  <Part title={title} what={checks.length > 0 && `${checks.filter(c => c.ok).length} of ${checks.length} ${checks.length === 1 ? 'check passes' : 'checks pass'}`}>
    <ul>{checks.map(c => <Check key={c.what} ok={c.ok} what={c.what} figure={c.figure} />)}</ul>
    {children}
  </Part>
)

/** Where the two buttons of a page go: over the lists at the bottom of a phone, in reach of the thumb. */
export const ActionSlot = createContext<HTMLElement | null>(null)
export function Actions({ children }: { children: ReactNode }) {
  const slot = useContext(ActionSlot)
  const wide = useWide()
  const row = <div className="flex flex-wrap gap-2 [&>.btn]:flex-1 [&>.btn]:whitespace-nowrap">{children}</div>
  if (wide) return <div className="sticky bottom-0 mt-6 bg-page py-3">{row}</div>
  return slot && createPortal(<div className="px-1 pt-1 pb-1.5">{row}</div>, slot)
}
