import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG } from '../config/schema'
import { orderCharges, planCosts, roundTrip } from './charges'

const cfg = DEFAULT_CONFIG.charges, DAY = '2026-12-29'
const L = 1_00_000 * 100

describe('charges', () => {
  it('come to the check values of the plan', () => {
    const trip = (rupees: number) => roundTrip(rupees * 100, rupees * 100, 'NSE', DAY, cfg) / 100
    expect(trip(50_000)).toBeCloseTo(182, 0)
    expect(trip(10_000)).toBeCloseTo(93, 0)
    expect(trip(1_00_000)).toBeCloseTo(293, 0)
  })
  it('are worked out item by item', () => {
    // ₹1,00,000. Buying: 20 + 100 + 3.07 + 15 + 0.10, and 18% of 23.17 = 4.17. Selling: no stamp duty, but 20 for the depository.
    expect(orderCharges('buy', L, 'NSE', DAY, cfg)).toEqual({ brokerage: 2000, stt: 10_000, exchange: 307, stamp: 1500, sebi: 10, dp: 0, gst: 417, total: 14_234 })
    expect(orderCharges('sell', L, 'NSE', DAY, cfg)).toEqual({ brokerage: 2000, stt: 10_000, exchange: 307, stamp: 0, sebi: 10, dp: 2000, gst: 777, total: 15_094 })
    expect(orderCharges('buy', L, 'BSE', DAY, cfg).exchange).toBe(375)
    expect(orderCharges('buy', 0, 'NSE', DAY, cfg).total).toBe(0)
  })
  it('follow the broker, and the rates of the day', () => {
    const percent = { id: 'p', name: 'P', from: '2026-01-01', brokeragePct: 0.1, brokerageMin: 5, brokerageMax: 20, dpPerSale: 0 }
    const other = { ...cfg, broker: 'p', brokers: [...cfg.brokers, percent, { ...percent, from: '2027-01-01', brokerageMax: 30 }] }
    const fee = (rupees: number, day = DAY) => orderCharges('buy', rupees * 100, 'NSE', day, other).brokerage / 100
    expect([fee(1_000), fee(10_000), fee(1_00_000), fee(1_00_000, '2027-01-01'), fee(1_00_000, '2020-01-01')]).toEqual([5, 10, 20, 30, 20])
  })
})

describe('a plan with its charges', () => {
  it('loses more at the stop, and earns less at the target', () => {
    // 100 shares, 500 to 480 or 540. Buying 50,000 costs 20+50+1.54+7.5+0.05 and GST 3.89 = 82.98.
    // Selling 48,000: 20+48+1.47+0.05+20 and GST 7.47 = 96.99. Selling 54,000: 20+54+1.66+0.05+20 and GST 7.51 = 103.22.
    const c = planCosts({ entry: 500, stop: 480, targets: [{ rr: 2, price: 540 }] }, 100, 'NSE', DAY, cfg)!
    expect(c).toMatchObject({ stoppedPaise: 17_997, lossPaise: 217_997, targets: [{ gainPaise: 381_380 }] })
    expect(c.targets[0].rr).toBeCloseTo(3813.8 / 2179.97, 6)
  })
  it('hits a small trade hard', () => {
    // ₹5,000 with ₹200 at risk: twice the risk before charges, less than once after.
    expect(planCosts({ entry: 500, stop: 480, targets: [{ rr: 2, price: 540 }] }, 10, 'NSE', DAY, cfg)!.targets[0].rr).toBeLessThan(1.3)
    expect(planCosts({ entry: 500, stop: 480, targets: [] }, 0, 'NSE', DAY, cfg)).toBeNull()
  })
})
