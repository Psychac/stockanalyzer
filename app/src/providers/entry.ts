import type { ComponentType } from 'react'
import type { BrokerRow, Stock } from '../domain/importing'
import type { BrokerTrade } from '../domain/tradeHistory'
import type { Instrument } from '../domain/types'
import type { MarketDataProvider } from './types'

export interface Session { expiresAt: number }
/** All purchases and sales a broker can give. `note` says what is missing. */
export interface TradeList { trades: BrokerTrade[]; note: string | null }

/** A finished login: what to remember for next time, and the session. A field named `secret` is stored but never shown or exported. */
export interface Login<S extends Session = Session> { fields: Record<string, string | undefined>; session: S }

/**
 * One source of live prices. Each file in `entries/` default-exports one, and that is all it takes: it then appears under More, Price source
 * and works on every screen.
 */
export interface ProviderEntry<S extends Session | null = Session | null> {
  id: string
  order?: number
  /** In the source picker, e.g. "ICICI Breeze". */
  label: string
  /** In badges and messages, e.g. "Breeze". */
  short: string
  /** How often to ask for quotes while the market is open. */
  pollMs: number
  /** Made-up prices: they come with their own list of stocks and are never mixed with, or measured against, real ones. */
  synthetic?: boolean
  /** Called with a session that is still valid, or null for a provider that has no login. */
  create(session: S): MarketDataProvider
  /** Leave out when the provider needs no login. */
  login?: {
    /** Field values to start from when nothing is saved. */
    defaults?(): Record<string, string>
    /** Runs when the app starts. Null when the address is not this provider sending the user back from its login page. */
    complete(saved: Record<string, string>): Promise<Login<NonNullable<S>> | null>
  }
  /** Turn NSE symbols into stocks this provider can price, leaving out any it does not know. Leave out when it takes plain NSE symbols. */
  instruments?(symbols: string[]): Promise<Instrument[]>
  /** Every stock it can open on demand. Search adds those the shared market list leaves out. */
  catalog?(): Promise<Instrument[]>
  /** Read what you hold at this broker. `account` is the name it goes under in Portfolio. */
  holdings?: { account: string; fetch(session: NonNullable<S>): Promise<BrokerRow[]>; /** The stock for the broker's own code, when its ISIN is not known. */ byCode(codes: string[]): Promise<Map<string, Stock>>; /** What was bought and sold, if the broker tells. Throwing from `onProgress` stops it. */ trades?(session: NonNullable<S>, onProgress: (from: string, found: number) => void): Promise<TradeList> }
  /** A note for the price source page, for a provider that needs no form. */
  about?: { title: string; text: string }
  /** Login form and help for the price source page. Loaded when it is first shown. */
  panel?(): Promise<{ default: ComponentType }>
}
