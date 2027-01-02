import { create } from 'zustand'

/** The four lists, from your money outwards. */
export const LISTS = ['mine', 'watching', 'market', 'strategies'] as const
export type List = (typeof LISTS)[number]
/** `sub` is the stock on the stock page (NSE:RELIANCE), and otherwise a page under a list or a section of Settings. */
export type Route = List | 'settings' | 'stock'
export interface Place { route: Route; sub: string | null }
const ROUTES: Route[] = [...LISTS, 'settings', 'stock']
const HOME: Place = { route: 'mine', sub: null }

/** Addresses from before the app was reorganised, which may be bookmarked or in an installed copy. */
const MOVED: Record<string, string> = {
  dashboard: 'market', charts: 'market', shortlist: 'watching', discover: 'market/scans',
  markets: 'market', portfolio: 'mine', swing: 'market/scans', 'swing/journal': 'mine/trades', 'swing/test': 'strategies/test', more: 'settings',
}

export function placeOf(hash: string): Place {
  const path = hash.replace(/^#\/?/, '')
  const [old, ...under] = path.split('/')
  const [first, ...rest] = (Object.hasOwn(MOVED, path) ? MOVED[path] : Object.hasOwn(MOVED, old) ? [MOVED[old], ...under].join('/') : path).split('/')
  const route = ROUTES.find(r => r === first)
  if (!route) return HOME
  let sub: string | null = null
  try { sub = decodeURIComponent(rest.join('/')) || null } catch { /* a mangled address: just open the page */ }
  return route === 'stock' && !sub ? HOME : { route, sub }
}
export const hashOf = (route: Route, sub?: string | null) => `#/${route}${sub ? `/${encodeURIComponent(sub).replaceAll('%3A', ':').replaceAll('%2F', '/')}` : ''}`

/** The full chart is a page under that of its stock. No symbol has a slash. */
const CHART = '/chart'
export const chartOf = (id: string) => id + CHART
export const stockOf = (sub: string): { id: string; full: boolean } => (sub.endsWith(CHART) ? { id: sub.slice(0, -CHART.length), full: true } : { id: sub, full: false })

/** The list a page belongs to. A stock belongs to the one it was opened from, and Settings to Mine, where its icon is. */
const listOf = (route: Route, from: List): List => (route === 'stock' ? from : route === 'settings' ? 'mine' : route)
type Past = { depth?: number; list?: List } | null
const start = placeOf(location.hash)
/** A reload keeps what was noted with this page. */
const noted = (globalThis.history?.state ?? null) as Past
export const useNav = create<Place & { /** Pages visited inside the app, so Back knows whether it would leave it. */ depth: number; list: List }>(() => ({ ...start, depth: Number(noted?.depth ?? 0), list: listOf(start.route, noted?.list ?? 'market') }))

export function go(route: Route, sub?: string | null) {
  const hash = hashOf(route, sub)
  if (location.hash === hash) return
  const { depth, list } = useNav.getState()
  history.pushState({ depth: depth + 1, list: listOf(route, list) } satisfies Past, '', hash)
  follow()
}
/** The same as `go`, in place of this page: Back then leads to where this one was opened from. */
export function swap(route: Route, sub?: string | null) {
  const { depth, list } = useNav.getState()
  history.replaceState({ depth, list: listOf(route, list) } satisfies Past, '', hashOf(route, sub))
  follow()
}
/** Back to where you came from, or to `fallback` when the app was opened on this page. */
export function back(fallback: Route, sub?: string | null) {
  if (useNav.getState().depth > 0) history.back()
  else { history.replaceState({ depth: 0 } satisfies Past, '', hashOf(fallback, sub)); follow() }
}

function follow() {
  const next = placeOf(location.hash)
  const past = history.state as Past
  const now = useNav.getState()
  const depth = Number(past?.depth ?? 0), list = listOf(next.route, past?.list ?? now.list)
  if (next.route !== now.route || next.sub !== now.sub || depth !== now.depth || list !== now.list) useNav.setState({ ...next, depth, list })
}
export const followHash = () => { history.scrollRestoration = 'manual'; window.addEventListener('popstate', follow); window.addEventListener('hashchange', follow) }
