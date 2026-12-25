import type { Instrument } from '../../domain/types'
import { registerExtra } from './codes'

/** One NSE cash-equity row from ICICI's instrument master: NSE symbol, Breeze stock_code, stream token, company name. */
export interface MasterRow { symbol: string; code: string; token: string; name: string }

let loading: Promise<MasterRow[]> | null = null

/**
 * The whole NSE equity list (about 3,000 stocks, ~170 KB). It is a separate chunk, fetched only when the user first
 * searches on Breeze. The source is `SecurityMaster.zip`, which sends no CORS header, so it is a build-time snapshot.
 */
export function loadMaster(): Promise<MasterRow[]> {
  loading ??= import('./master.json').then(m =>
    (m.default as unknown as [string, string, string, string][]).map(([symbol, code, token, name]) => ({ symbol, code, token, name })),
  )
  return loading
}

export const instrumentFromRow = (r: MasterRow): Instrument => ({
  id: `NSE:${r.symbol}`, exchange: 'NSE', symbol: r.symbol, name: r.name, sector: 'Other', kind: 'equity',
})

/** Make any NSE stock from the master usable by the Breeze provider and stream. */
export function adoptRow(r: MasterRow): Instrument {
  registerExtra(r.symbol, { code: r.code, token: r.token })
  return instrumentFromRow(r)
}
