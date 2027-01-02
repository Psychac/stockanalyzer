import type { PlotColor } from '../../domain/indicator'

/**
 * The colours of chart lines, on a light and on a dark page. The names are kept in saved layouts, so they stay, but `sky` is a
 * teal and `orange` a grey: blue and orange only mean ahead and behind.
 */
export const PLOT_COLOR: Record<'light' | 'dark', Record<PlotColor, string>> = {
  light: { amber: '#6b6400', sky: '#0b6e64', violet: '#7a4bd0', orange: '#4a5967', pink: '#a82a72' },
  dark: { amber: '#d3ca5c', sky: '#5fd0c0', violet: '#b69bff', orange: '#a0b0bf', pink: '#ff8fc0' },
}
export const plotCss = (c: PlotColor) => `light-dark(${PLOT_COLOR.light[c]}, ${PLOT_COLOR.dark[c]})`
