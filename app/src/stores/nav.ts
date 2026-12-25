import { create } from 'zustand'

export type Route = 'dashboard' | 'discover' | 'shortlist' | 'charts' | 'journal' | 'news' | 'settings'
export const ROUTES: Route[] = ['dashboard', 'discover', 'shortlist', 'charts', 'journal', 'news', 'settings']

const fromHash = (): Route => {
  const h = location.hash.replace('#/', '').split('/')[0] as Route
  return ROUTES.includes(h) ? h : 'dashboard'
}

export const useNav = create<{ route: Route }>(() => ({ route: fromHash() }))

export const go = (r: Route) => { location.hash = `#/${r}` }
export const followHash = () => window.addEventListener('hashchange', () => useNav.setState({ route: fromHash() }))
