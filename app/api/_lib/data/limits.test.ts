import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'
import { circuitLock } from '../../../src/domain/circuit.js'

/**
 * NSE's list of 30 Dec 2026 names every stock that touched its price limit that day. Those whose last trade was there ended the day
 * at it. The app has neither the list nor the last trade, and works it out from the day's prices.
 */
const sample = (name: string) => readFileSync(fileURLToPath(new URL(`../../../../docs/samples/${name}`, import.meta.url)), 'utf8')
type Side = 'up' | 'down'
const list = JSON.parse(sample('price-band-hitters.json')) as Record<'upper' | 'lower' | 'both', { AllSec: { data: { symbol: string; series: string; priceBand: string }[] } }>
const touched = new Map<string, { sides: Side[]; band: number }>()
for (const [kind, sides] of [['upper', ['up']], ['lower', ['down']], ['both', ['up', 'down']]] as const)
  for (const r of list[kind].AllSec.data) touched.set(`${r.symbol} ${r.series}`, { sides: [...sides], band: Number(r.priceBand) })

const [head, ...lines] = sample('sec_bhavdata_full_30122026.csv').trim().split(/\r?\n/).map(l => l.split(',').map(x => x.trim()))
const days = lines.map(l => Object.fromEntries(head.map((h, i) => [h, l[i]])))
  // Shares, traded enough to be in the app (market.admitTurnover).
  .filter(r => ['EQ', 'BE', 'SM', 'ST'].includes(r.SERIES) && Number(r.TURNOVER_LACS) >= 50)

it("agrees with NSE's own list of stocks at their price limit", () => {
  let ended = 0, right = 0
  const wrong: string[] = []
  for (const r of days) {
    const [prev, o, h, l, c, last] = [r.PREV_CLOSE, r.OPEN_PRICE, r.HIGH_PRICE, r.LOW_PRICE, r.CLOSE_PRICE, r.LAST_PRICE].map(Number)
    const nse = touched.get(`${r.SYMBOL} ${r.SERIES}`)
    const side: Side | null = last > prev && last === h ? 'up' : last < prev && last === l ? 'down' : null
    const truth = nse && side && nse.sides.includes(side) ? { side, pct: nse.band } : null
    const bar = { h, l, v: 1, closed: true }
    const mark = circuitLock([{ ...bar, t: 0, o: prev, h: prev, l: prev, c: prev }, { ...bar, t: 1, o, c }])
    if (truth) ended++
    if (truth && mark?.side === truth.side && mark.pct === truth.pct) right++
    else if (mark) wrong.push(r.SYMBOL)
  }
  // Those missed reached it in the last minutes, so the close, an average of the last half hour, is still further off.
  // GATECH costs 50 paise, where a limit is only a few steps away. IEML did touch its limit, and last traded a step under it.
  expect({ ended, right, wrong }).toEqual({ ended: 52, right: 43, wrong: ['GATECH', 'IEML'] })
})
