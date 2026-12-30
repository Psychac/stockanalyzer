import { describe, expect, it } from 'vitest'
import type { Entry } from '../../api/_lib/private/records'
import { DEFAULT_CONFIG } from '../config/schema'
import { positionsOf } from './holdings'
import { metalOf, metalPlans, mondayOf } from './metals'
import type { Held } from './portfolio'

/** A Wednesday. */
const TODAY = '2026-12-30'
const cfg = { ...DEFAULT_CONFIG.metals, goldWeekly: 2000, silverWeekly: 1000 }
let n = 0
const buy = (id: string, name: string, quantity: number, price: number, date = '2026-01-05', isin?: string): Entry =>
  ({ id: String(++n), account: 'Groww', instrumentId: `NSE:${id}`, name, side: 'buy', date, quantity, amountPaise: quantity * price * 100, chargesPaise: 0, addedAt: n, source: 'manual', ...(isin ? { isin } : {}) })
/** Everything is priced at ₹100, unless it is left out. */
const held = (entries: Entry[], without: string[] = []): Held[] =>
  positionsOf(entries).map(position => ({ position, sector: '?', pool: 'long', last: without.includes(position.instrumentId.slice(4)) ? null : { price: 100, prev: 100, date: TODAY } }))
const gold = (units: number, date?: string) => buy('GOLDBEES', 'Nippon India Etf Gold Bees', units, 100, date)
const rest = (units: number) => buy('TCS', 'TCS', units, 100)
const plan = (entries: Entry[], over = {}, without?: string[]) => metalPlans(held(entries, without), { ...cfg, ...over }, TODAY)!

describe('which holdings are gold or silver', () => {
  const metal = (id: string, name: string, isin?: string) => metalOf(positionsOf([buy(id, name, 1, 1, undefined, isin)])[0])
  it('knows funds and gold bonds, not companies', () => {
    expect(metal('GOLDBEES', 'Nippon India Etf Gold Bees')).toBe('gold')
    expect(metal('SILVERIETF', 'ICICI Prudential Silver', 'INF109KC1Y56')).toBe('silver')
    expect(metal('SGBAUG30', '2.50% Gold Bonds 2030', 'IN0020220060')).toBe('gold')
    expect(metal('GOLDIAM', 'Goldiam International', 'INE025B01025')).toBeNull()
    expect(metal('NIFTYBEES', 'Nippon India Etf Nifty Bees')).toBeNull()
    expect(metal('MIX', 'Gold and Silver ETF')).toBeNull()
  })
})

describe('what to buy this week', () => {
  // Gold is meant to be 10% give or take 3, silver 5% give or take 2.
  it('is more below the range, the usual inside it and nothing above it', () => {
    const at = (units: number) => { const [g] = plan([...(units ? [gold(units)] : []), rest(100 - units)]); return [g.state, g.week!.amountPaise / 100] }
    expect(at(0)).toEqual(['below', 3000])
    expect(at(6)).toEqual(['below', 3000])
    expect(at(7)).toEqual(['inside', 2000])
    expect(at(13)).toEqual(['inside', 2000])
    expect(at(14)).toEqual(['above', 0])
    expect(at(16)).toEqual(['above', 0])
    expect(at(17)).toEqual(['far', 0])
  })
  it('says what to sell when far above, back to the target', () => {
    // 20 of 100 units at ₹100, and 10 are meant to be: ₹1,000.
    expect(plan([gold(20), rest(80)])[0].sellPaise).toBe(100_000)
    expect(plan([gold(14), rest(86)])[0].sellPaise).toBe(0)
  })
  it('takes off what was bought since Monday', () => {
    expect([mondayOf(TODAY), mondayOf('2026-12-28'), mondayOf('2027-01-03')]).toEqual(['2026-12-28', '2026-12-28', '2026-12-28'])
    // 10 of 100: inside. ₹500 on Monday counts, Sunday's does not.
    const [g] = plan([gold(4), gold(1, '2026-12-27'), gold(5, '2026-12-28'), rest(90)])
    expect(g).toMatchObject({ boughtPaise: 50_000, week: { amountPaise: 200_000, leftPaise: 150_000 }, fund: { instrumentId: 'NSE:GOLDBEES', units: 15 } })
    expect(plan([gold(5), gold(5, '2026-12-28'), rest(90)], { goldWeekly: 300 })[0].week!.leftPaise).toBe(0)
  })
  it('gives no amount until the usual one is set, and no fund for a metal not held', () => {
    const [g, s] = plan([gold(5), rest(95)], { goldWeekly: 0 })
    expect(g).toMatchObject({ state: 'below', week: null })
    expect(s).toMatchObject({ pct: 0, state: 'below', fund: null, week: { amountPaise: 150_000 } })
  })
  it('counts a holding without a price at cost, and nothing held as not known', () => {
    expect(plan([gold(10), rest(90)], {}, ['TCS'])[0].pct).toBe(10)
    expect(metalPlans([], cfg, TODAY)).toBeNull()
  })
})
