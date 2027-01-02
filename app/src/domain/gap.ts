/** The shapes of a gap: a line, its yardstick, and the area between them, split where the two cross. No colours here. */
export interface GapShapes { line: string; yardstick: string; /** Where the line is above its yardstick. */ above: string; below: string }

type Scale = (value: number) => number
const at = (x: number, y: number) => `${x.toFixed(1)} ${y.toFixed(1)}`
const line = (v: readonly number[], x: Scale, y: Scale) => v.map((n, i) => `${i ? 'L' : 'M'}${at(x(i), y(n))}`).join('')

function shapes(a: readonly number[], b: readonly number[], x: Scale, y: Scale): GapShapes {
  let above = '', below = ''
  const add = (up: boolean, d: string) => { if (up) above += d; else below += d }
  for (let i = 0; i + 1 < a.length; i++) {
    const d0 = a[i] - b[i], d1 = a[i + 1] - b[i + 1]
    if (d0 === 0 && d1 === 0) continue
    if (d0 * d1 < 0) {
      const t = d0 / (d0 - d1)
      const cross = at(x(i + t), y(a[i] + (a[i + 1] - a[i]) * t))
      add(d0 > 0, `M${at(x(i), y(a[i]))}L${cross}L${at(x(i), y(b[i]))}Z`)
      add(d1 > 0, `M${cross}L${at(x(i + 1), y(a[i + 1]))}L${at(x(i + 1), y(b[i + 1]))}Z`)
    } else add(d0 + d1 > 0, `M${at(x(i), y(a[i]))}L${at(x(i + 1), y(a[i + 1]))}L${at(x(i + 1), y(b[i + 1]))}L${at(x(i), y(b[i]))}Z`)
  }
  return { line: line(a, x, y), yardstick: line(b, x, y), above, below }
}
/** At most `most` of the values, evenly spread, with the first and the last: more than the width can show only makes drawing slow. */
export const thin = <T>(v: readonly T[], most: number): T[] => (v.length <= most ? [...v] : Array.from({ length: most }, (_, i) => v[Math.round((i * (v.length - 1)) / (most - 1))]))
const usable = (v: readonly number[]) => v.length > 1 && v.every(Number.isFinite)

/** Both lines in the same units, over the same days. Null when there is nothing to draw: under two days, or a value is missing. */
export function gapShapes(values: readonly number[], yardstick: readonly number[], width: number, height: number): GapShapes | null {
  if (!usable(values) || !usable(yardstick) || values.length !== yardstick.length) return null
  const all = [...values, ...yardstick]
  const low = Math.min(...all), high = Math.max(...all)
  const room = (high - low || 1) * 0.06
  const top = high + room, span = high - low + 2 * room
  return shapes(values, yardstick, i => (i * width) / (values.length - 1), v => ((top - v) / span) * height)
}

/** How far above or below the yardstick, as one line around a flat one. Each is scaled to itself: it shows the shape, and the number beside it the size. */
export function smallGapShapes(ahead: readonly number[], width: number, height: number): GapShapes | null {
  if (!usable(ahead)) return null
  const most = Math.max(...ahead.map(Math.abs)) || 1
  const half = height / 2
  // Room for the thickness of the line.
  return shapes(ahead, ahead.map(() => 0), i => 1 + (i * (width - 2)) / (ahead.length - 1), v => half - (v / most) * (half - 3))
}
