import type { MarketConfig } from '../../src/config/schema.js'
import type { Holiday } from '../../src/domain/calendar.js'
import type { Surveillance } from '../../src/domain/surveillance.js'
import type { Listed } from './data/actions.js'
import type { Exchange } from './data/history.js'
import type { Meta } from './data/meta.js'
import type { OldParsed } from './data/oldFiles.js'
import type { Parsed } from './data/parse.js'

export interface Fetched { status: number; text: string }
export interface FetchedJson { status: number; json: unknown }
/** How sources reach the network. The ingest passes the real thing, with timeouts and retries; tests pass canned files. */
export interface Net {
  fetchText: (url: string) => Promise<Fetched>
  fetchBytes: (url: string) => Promise<{ status: number; bytes: Uint8Array }>
  fetchJson: (url: string) => Promise<FetchedJson>
  /** A gzipped JSON file served as plain bytes. */
  fetchGzJson: (url: string) => Promise<FetchedJson>
}

interface Base<Kind extends string, Raw, Out> {
  id: string
  order?: number
  label: string
  kind: Kind
  /** Get the raw files for a day (YYYY-MM-DD). */
  fetch(net: Net, date: string, config: MarketConfig): Promise<Raw>
  /** Pure, so it can be tested against saved files. */
  parse(raw: Raw): Out
}

/** One exchange's prices for one day. `parse` gives null when the columns are not the expected ones. */
export interface PriceSource extends Base<'prices', Fetched, Parsed | null> { exchange: Exchange }

/** A file out of a zip, with its own name. */
export interface OldFile extends Fetched { name: string }
/** One exchange's prices for one day, up to `until`, from the files it published before its present ones. For the older-prices job only. */
export interface OldPriceSource extends Base<'old-prices', OldFile, OldParsed | null> { exchange: Exchange; until: string }

/** [date, open, high, low, close] */
export type Bar = [string, number, number, number, number]
export interface IndexBars { id: string; name: string; bars: Bar[] }
/** Index history up to a day: bars or a problem for each index, so one bad index never loses the others. */
export type IndexSource<Raw = unknown> = Omit<Base<'indices', Raw, (IndexBars | { id: string; name: string; problem: string })[]>, 'fetch'> & { /** `from`: for the older years. An index can then come in several pieces, some of them with a problem because it did not exist yet. */ fetch(net: Net, date: string, config: MarketConfig, from?: string): Promise<Raw> }

/** One exchange's index levels for one day, by index id; an index it does not have is left out. Null when the columns are not the expected ones. */
export interface IndexDaySource<Raw = unknown> extends Base<'index-day', Raw, { date: string | null; bars: Record<string, Bar> } | null> { exchange: Exchange }

/**
 * ISIN, names and industries. `parse` throws when the file is unusable, so what was published before is kept. `problems` names
 * the parts that are missing while the rest is fine.
 */
export type CompanySource<Raw = unknown> = Base<'companies', Raw, Omit<Meta, 'date'> & { problems?: string[] }>

/** Which stocks are under surveillance on a day: symbol -> codes (see domain/surveillance.ts). Null when the columns are not the expected ones. */
export type SurveillanceSource = Base<'surveillance', Fetched, Surveillance['nse'] | null>

/** Splits, bonuses and the like, from a day up to another. `parse` throws when any part of the answer is unusable. */
export type ActionSource = Omit<Base<'actions', FetchedJson[], Listed[]>, 'fetch'> & { fetch(net: Net, date: string, config: MarketConfig, from: string): Promise<FetchedJson[]> }

/** The exchange's holidays for shares. `parse` throws when the answer is unusable. Read by the calendar job. */
export type HolidaySource = Base<'holidays', FetchedJson, Holiday[]>

/** Where published market data comes from. Each file in `sources/` default-exports one. */
export type Source = PriceSource | OldPriceSource | IndexSource | IndexDaySource<Fetched & { names: { id: string; name: string }[] }> | CompanySource | SurveillanceSource | ActionSource | HolidaySource
