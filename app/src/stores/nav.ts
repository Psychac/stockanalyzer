import { create } from 'zustand'

/** `sub` is the stock on the stock page (NSE:RELIANCE) and the section under More, Swing or Portfolio. */
export type Route = 'markets' | 'portfolio' | 'stock' | 'swing' | 'more'
export interface Place { route: Route; sub: string | null }
const ROUTES: Route[] = ['markets', 'portfolio', 'stock', 'swing', 'more']

/** Addresses from before the app was reorganised, which may be bookmarked or in an installed copy. */
const MOVED: Record<string, Place> = {
  dashboard: { route: 'markets', sub: null }, shortlist: { route: 'markets', sub: null }, charts: { route: 'markets', sub: null },
  discover: { route: 'swing', sub: null }, settings: { route: 'more', sub: null },
}

export function placeOf(hash: string): Place {
  const [first = '', ...rest] = hash.replace(/^#\/?/, '').split('/')
  if (MOVED[first]) return MOVED[first]
  const route = ROUTES.find(r => r === first) ?? 'markets'
  let sub: string | null = null
  try { sub = decodeURIComponent(rest.join('/')) || null } catch { /* a mangled address: just open the page */ }
  return route === 'stock' && !sub ? { route: 'markets', sub: null } : { route, sub }
}
export const hashOf = (route: Route, sub?: string | null) => `#/${route}${sub ? `/${encodeURIComponent(sub).replaceAll('%3A', ':')}` : ''}`

export const useNav = create<Place & { /** Pages visited inside the app, so Back knows whether it would leave it. */ depth: number }>(() => ({ ...placeOf(location.hash), depth: 0 }))

export function go(route: Route, sub?: string | null) {
  const hash = hashOf(route, sub)
  if (location.hash === hash) return
  history.pushState({ depth: useNav.getState().depth + 1 }, '', hash)
  follow()
}
/** Back to where you came from, or to `fallback` when the app was opened on this page. */
export function back(fallback: Route) {
  if (useNav.getState().depth > 0) history.back()
  else { history.replaceState(null, '', hashOf(fallback)); follow() }
}

function follow() {
  const next = placeOf(location.hash)
  const depth = Number((history.state as { depth?: number } | null)?.depth ?? 0)
  const now = useNav.getState()
  if (next.route !== now.route || next.sub !== now.sub || depth !== now.depth) useNav.setState({ ...next, depth })
}
export const followHash = () => { history.scrollRestoration = 'manual'; window.addEventListener('popstate', follow); window.addEventListener('hashchange', follow) }
