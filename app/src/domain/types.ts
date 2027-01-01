import type { Board } from './board.js'
import type { Watch } from './surveillance.js'

/** Chart timeframes. Scanners and the live-price providers still work on daily bars (`1D`) only. */
export type Timeframe = '1m' | '5m' | '15m' | '30m' | '1h' | '1D' | '1W' | '1M'

export type Exchange = 'NSE' | 'BSE'

/** Stable internal ID, e.g. "NSE:RELIANCE". NSE and BSE listings are distinct instruments. */
export interface Instrument {
  id: string
  exchange: Exchange
  symbol: string
  name: string
  sector: string
  kind: 'equity' | 'index'
  /** SME or trade-for-trade, when it is. */
  board?: Board
  /** An index, gold, silver or other fund, traded like a share. */
  fund?: boolean
  /** Whether an exchange keeps it under surveillance. Left out when there was no list to look at. */
  watch?: Watch
  /** Shares in one lot, for an SME stock when known. */
  lot?: number
}

/** The sector of a stock that none of the free industry lists has. */
export const UNCLASSIFIED = 'Unclassified'

/** A provider's id (see providers/registry.ts), or `market`: end-of-day data from the shared backend (NSE and BSE bhavcopy). */
export type DataSource = string

export interface Candle {
  /** Start of bar, UTC epoch milliseconds. */
  t: number
  o: number
  h: number
  l: number
  c: number
  v: number
  /** Share of the volume that was delivered, percent. Daily end-of-day bars of NSE stocks only. */
  d?: number
  /** Sessions without a trade just before this bar, which have no bar of their own. */
  gap?: number
  /** Closed candles only feed final signals. */
  closed: boolean
}

/** Prices before `date` (YYYY-MM-DD) were multiplied by `factor`. `what`: what NSE's list calls it, or null when it is not on it. */
export interface PriceEvent { date: string; factor: number; what: string | null }

export interface CandleSet {
  instrument: Instrument
  timeframe: Timeframe
  candles: Candle[]
  source: DataSource
  /** When the data was last refreshed (epoch ms). */
  asOf: number
  /** Splits, bonuses and the like in this time, oldest first. */
  events?: PriceEvent[]
}

export type Series = (number | null)[]
