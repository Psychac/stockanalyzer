import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG } from '../config/schema'
import { betWords, moveMatch, sameBet, spreadOf, type Bet } from './bets'
import type { Candle } from './types'

const cfg = { ...DEFAULT_CONFIG.bets, days: 8, minDays: 4 }
const DAY = 86_400_000, START = Date.parse('2026-12-01T09:15:00+05:30')
/** Candles whose closes change by these percentages, one a day. */
const moving = (moves: number[], from = 0): Candle[] => {
  let c = 100
  return [0, ...moves].map((m, i) => { c *= 1 + m / 100; return { t: START + (from + i) * DAY, o: c, h: c, l: c, c, v: 1, closed: true } })
}
// By hand: A·B = 0 (1 - 1 - 1 + 1, twice), both with mean 0, so they do not match at all. C = A half as large: a match of 1.
const A = [1, 1, -1, -1, 1, 1, -1, -1], B = [1, -1, 1, -1, 1, -1, 1, -1], C = A.map(x => x / 2)
const bet = (id: string, moves: number[], sector: string | null = null, paise = 100): Bet => ({ id, name: id, sector, paise, candles: moving(moves) })

describe('how closely two stocks move together', () => {
  const match = (a: number[], b: number[]) => moveMatch(moving(a), moving(b), cfg)
  it('is 1 for the same direction in step, 0 for unrelated moves and -1 for opposite ones', () => {
    expect(match(A, C)).toBeCloseTo(1, 10)
    expect(match(A, B)).toBeCloseTo(0, 10)
    expect(match(A, A.map(x => -x))).toBeCloseTo(-1, 10)
  })
  it('matches a hand calculation in between', () => {
    // [2, 0, -2, 0] and [2, 2, -2, -2]: sum of products 8, squares 8 and 16, so 8 / sqrt(128) = 0.7071
    expect(match([2, 0, -2, 0], [2, 2, -2, -2])).toBeCloseTo(Math.SQRT1_2, 10)
  })
  it('compares the same dates, and is not known with too few of them', () => {
    // Moved 2 days on, A meets its own opposite.
    expect(moveMatch(moving(A), moving(A, 2), cfg)).toBeCloseTo(-1, 10)
    expect(moveMatch(moving(A), moving(A, 5), cfg)).toBeNull()
    expect(moveMatch(moving(A), [], cfg)).toBeNull()
  })
  it('leaves out a split and the unfinished day', () => {
    const split = [...A]; split[3] = -50
    expect(match(split, A)).toBeCloseTo(1, 10)
    const c = moving(A); c[8] = { ...c[8], c: 200, closed: false }
    expect(moveMatch(c, moving(A), cfg)).toBeCloseTo(1, 10)
  })
  it('is not known for a price that never moves', () => expect(match(A, A.map(() => 0))).toBeNull())
})

describe('a new trade beside the open ones', () => {
  const stock = { id: 'X', name: 'X', sector: 'Banks', candles: moving(A) }
  it('repeats those of its industry and those that move with it', () => {
    const s = sameBet(stock, [bet('KIN', B, 'Banks', 300), bet('MOVES', C, 'IT', 200), bet('OTHER', B, 'IT', 900)], cfg)
    expect(s.alike.map(a => [a.bet.id, a.sector, a.together])).toEqual([['KIN', true, false], ['MOVES', false, true]])
    expect(s).toMatchObject({ own: false, paise: 500, unknown: [] })
    expect(betWords(s, 'Banks', 120, b => b.name)).toBe('This is largely the same bet as KIN and MOVES. KIN is in the same industry, Banks. MOVES mostly rose and fell on the same days as this stock, over up to 120 sessions. If one falls to its stop, the others may too.')
  })
  it('says when you are in the stock already', () => {
    const s = sameBet(stock, [bet('X', A, 'Banks', 250)], cfg)
    expect(s).toMatchObject({ own: true, alike: [], paise: 250 })
    expect(betWords(s, 'Banks', 120, b => b.name)).toBe('You are already in this stock.')
  })
  it('says nothing about unrelated trades, and names those it cannot compare', () => {
    const s = sameBet(stock, [bet('OTHER', B, 'IT'), bet('NEW', [1], null), bet('FAR', [1], 'IT')], cfg)
    expect(s.unknown.map(b => b.id)).toEqual(['NEW'])
    expect(betWords(s, 'Banks', 120, b => b.name)).toBeNull()
  })
  it('never takes two unknown industries for the same one', () => expect(sameBet({ ...stock, sector: null }, [bet('O', B)], cfg).alike).toEqual([]))
})

describe('how many separate bets', () => {
  it('counts unrelated ones fully and matching ones once', () => {
    expect(spreadOf([bet('1', A), bet('2', B)], cfg).separate).toBeCloseTo(2, 10)
    expect(spreadOf([bet('1', A), bet('2', C)], cfg).separate).toBeCloseTo(1, 10)
    // Thirds: 3 x 1/9 + 2 x 1/9 for the matching pair = 5/9, so 1.8
    expect(spreadOf([bet('1', A), bet('2', C), bet('3', B)], cfg).separate).toBeCloseTo(1.8, 10)
  })
  it('counts by money: 90 and 10 are little more than one', () => expect(spreadOf([bet('1', A, null, 90), bet('2', B, null, 10)], cfg).separate).toBeCloseTo(1 / 0.82, 10))
  it('does not count opposite moves as more than separate', () => expect(spreadOf([bet('1', A), bet('2', A.map(x => -x))], cfg).separate).toBeCloseTo(2, 10))
  it('is not known when two cannot be compared, but still groups by industry', () => {
    const s = spreadOf([bet('1', A, 'Banks'), bet('2', [1], 'Banks'), bet('3', B, 'IT')], cfg)
    expect(s.separate).toBeNull()
    expect(s.groups.map(g => g.map(b => b.id))).toEqual([['1', '2']])
  })
  it('joins groups that share a trade', () => {
    expect(spreadOf([bet('1', A, 'Banks'), bet('2', B, 'IT'), bet('3', C, 'IT')], cfg).groups.map(g => g.map(b => b.id))).toEqual([['1', '2', '3']])
  })
  it('has nothing to say without trades', () => expect(spreadOf([], cfg)).toEqual({ separate: null, groups: [] }))
})
