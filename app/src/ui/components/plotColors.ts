import type { PlotColor } from '../../domain/indicator'

/** The colours of chart lines, on a light and on a dark page. */
export const PLOT_COLOR: Record<'light' | 'dark', Record<PlotColor, string>> = {
  light: { amber: '#a86a00', sky: '#1f6fc4', violet: '#7a4bd0', orange: '#c2551b', pink: '#b8327a' },
  dark: { amber: '#e9c46a', sky: '#6cb8ff', violet: '#b69bff', orange: '#ff9f6b', pink: '#ff8fc0' },
}
export const plotCss = (c: PlotColor) => `light-dark(${PLOT_COLOR.light[c]}, ${PLOT_COLOR.dark[c]})`
