import { describe, expect, it } from 'vitest'
import { gapShapes, smallGapShapes } from './gap'

describe('gap', () => {
  it('puts the area above or below the yardstick', () => {
    // From 0 to 10 with 6% room: 0 is at 112 / 1.12 * 1.06 = 106, 10 at 6.
    const up = gapShapes([0, 10], [0, 0], 100, 112)!
    expect(up.line).toBe('M0.0 106.0L100.0 6.0')
    expect(up.yardstick).toBe('M0.0 106.0L100.0 106.0')
    expect(up.above).toBe('M0.0 106.0L100.0 6.0L100.0 106.0L0.0 106.0Z')
    expect(up.below).toBe('')
    expect(gapShapes([0, 0], [0, 10], 100, 112)!.above).toBe('')
  })
  it('splits the area where the lines cross', () => {
    // 10 below becomes 10 above: they meet halfway.
    const g = gapShapes([0, 20], [10, 10], 100, 112)!
    expect(g.below).toBe('M0.0 106.0L50.0 56.0L0.0 56.0Z')
    expect(g.above).toBe('M50.0 56.0L100.0 6.0L100.0 56.0Z')
  })
  it('draws nothing rather than something wrong', () => {
    expect(gapShapes([1], [1], 100, 100)).toBeNull()
    expect(gapShapes([1, 2, 3], [1, 2], 100, 100)).toBeNull()
    expect(gapShapes([1, NaN], [1, 2], 100, 100)).toBeNull()
    expect(smallGapShapes([], 72, 32)).toBeNull()
  })
  it('stays inside when nothing moved', () => {
    const g = gapShapes([5, 5], [5, 5], 100, 100)!
    expect(g.line).toBe('M0.0 50.0L100.0 50.0')
    expect(g.above + g.below).toBe('')
    expect(smallGapShapes([0, 0], 72, 32)!.line).toBe('M1.0 16.0L71.0 16.0')
  })
  it('scales a small gap to itself, around its middle', () => {
    expect(smallGapShapes([0, 5], 72, 32)!.line).toBe('M1.0 16.0L71.0 3.0')
    expect(smallGapShapes([0, -500], 72, 32)!.line).toBe('M1.0 16.0L71.0 29.0')
  })
})
