import { create } from 'zustand'

/** Light, dark, or whatever the phone is set to. Kept on this device: a laptop and a phone may want different ones. */
export type Theme = 'system' | 'light' | 'dark'
const KEY = 'theme'
const PAGE = { light: '#f5f5f3', dark: '#0f1012' }

const phoneDark = matchMedia('(prefers-color-scheme: dark)')
const read = (): Theme => { try { const v = localStorage.getItem(KEY); return v === 'light' || v === 'dark' ? v : 'system' } catch { return 'system' } }
const isDark = (t: Theme) => (t === 'system' ? phoneDark.matches : t === 'dark')

export const useTheme = create<{ theme: Theme; dark: boolean }>(() => ({ theme: read(), dark: isDark(read()) }))

function apply() {
  const { theme, dark } = useTheme.getState()
  if (theme === 'system') delete document.documentElement.dataset.theme
  else document.documentElement.dataset.theme = theme
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? PAGE.dark : PAGE.light)
}

export function setTheme(theme: Theme) {
  try { localStorage.setItem(KEY, theme) } catch { /* lasts until the app is closed */ }
  useTheme.setState({ theme, dark: isDark(theme) })
}

/** Called before the first paint. */
export function startTheme() {
  apply()
  useTheme.subscribe(apply)
  phoneDark.addEventListener('change', () => useTheme.setState(s => ({ dark: isDark(s.theme) })))
}
