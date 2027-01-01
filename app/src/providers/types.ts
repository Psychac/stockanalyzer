import type { Candle, CandleSet, DataSource, Instrument, Timeframe } from '../domain/types'

export type ConnectionStatus =
  | { state: 'demo'; note: string }
  | { state: 'disconnected'; note: string }
  | { state: 'connected'; since: number }
  | { state: 'error'; message: string }

export interface Quote {
  instrumentId: string
  ltp: number
  prevClose: number
  /** Today's session so far, when the provider supplies it. */
  open?: number
  high?: number
  low?: number
  volume?: number
  /** Epoch ms of the last tick or bar this price came from. */
  at: number
  source: DataSource
}

/** The latest level of an index from a live feed. */
export interface IndexTick {
  id: string
  ltp: number
  /** Null when the tick did not carry a previous close, so no change is shown rather than a made-up one. */
  prevClose: number | null
  at: number
}

/**
 * Provider-independent market-data contract (docs/spec/03-market-data.md): history plus quotes, which the app polls. The optional parts are for
 * providers that can do more; the app uses them when they are there.
 */
export interface MarketDataProvider {
  readonly id: DataSource
  readonly label: string
  /** True only for real market data. Demo data must never claim this. */
  readonly isLive: boolean
  connect(): Promise<void>
  disconnect(): Promise<void>
  getConnectionStatus(): ConnectionStatus
  /** Only demo data has a built-in list; live providers serve whichever stocks the app asks for. */
  getInstruments?(): Promise<Instrument[]>
  getHistoricalCandles(instrument: Instrument, interval: Timeframe, bars: number): Promise<CandleSet>
  /** Candles from `sinceMs` onwards. Lets callers extend a cache instead of refetching everything. */
  getCandlesSince?(instrument: Instrument, interval: Timeframe, sinceMs: number): Promise<Candle[]>
  getQuotes(instruments: Instrument[]): Promise<Quote[]>

  /** Prices pushed over a socket. `getQuotes` then only reads what has arrived, and prices count as live from the first tick. */
  startStream?(instruments: Instrument[]): void
  stopStream?(): void
  /** Add a stock to the running stream. */
  watch?(instrument: Instrument): void
  /** `lastAt`: when anything last arrived, by this device's clock. */
  streamStatus?(): { failed: boolean; message: string | null; lastAt: number | null }

  /** Indices it can price itself. Only used while the shared index file has none. */
  readonly indices?: readonly { id: string; name: string }[]
  liveIndices?(): IndexTick[]
  getIndexCandles?(id: string, sinceMs: number): Promise<Candle[]>
}

export type { Candle }
