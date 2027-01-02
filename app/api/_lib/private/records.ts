import { z } from 'zod'

/** What phone and laptop share, and how changes to it travel. Used by the app and the server, so no Node or browser code here. */
export const watchItem = z.object({
  instrumentId: z.string().max(64).regex(/^(NSE|BSE):\S+$/, 'expected an id like NSE:RELIANCE'),
  status: z.enum(['watching', 'researching', 'ready', 'rejected']),
  note: z.string().max(20_000).default(''),
  addedAt: z.number().int().nonnegative(),
  source: z.string().max(500).default(''),
})
export type WatchItem = z.infer<typeof watchItem>

/** Only what the server needs to file it. The app checks the rules themselves, on the way in and on the way out. */
export const scannerRecord = z.looseObject({ id: z.string().min(1).max(100), name: z.string().min(1).max(200), version: z.number().int().min(1) })
export type ScannerRecord = z.infer<typeof scannerRecord>

/** A chart setup saved by name. What the indicators in it mean is for the app to check, as with scanners. */
export const layoutRecord = z.object({
  id: z.string().min(1).max(100),
  name: z.string().trim().min(1).max(60),
  /** The one stock or index it is for, or null for all. */
  instrumentId: z.string().max(64).nullable(),
  timeframe: z.string().min(1).max(5),
  items: z.array(z.object({ study: z.string().min(1).max(50), params: z.record(z.string().max(30), z.number()), color: z.string().max(20) })).max(50),
  savedAt: z.number().int().nonnegative(),
})
export type LayoutRecord = z.infer<typeof layoutRecord>

/**
 * One thing you did in a broker account: bought, sold, or `held` for shares you had already, whose date may not be known. A `split`
 * changes the number of shares held before its date. What you hold is worked out from these (src/domain/holdings.ts). Money is in whole paise, and the amount is for all the shares together.
 */
export const entryRecord = z.object({
  id: z.string().min(1).max(100),
  account: z.string().trim().min(1).max(40),
  instrumentId: watchItem.shape.instrumentId,
  isin: z.string().max(12).optional(),
  name: z.string().min(1).max(200),
  side: z.enum(['buy', 'sell', 'held', 'split']),
  date: z.iso.date().nullable(),
  quantity: z.number().int().positive(),
  /** Only for a split: every `per` shares became `quantity`. 1 and 1 says the entries were right already. */
  per: z.number().int().positive().optional(),
  /** Only for a split that is a demerger: how much of the cost stays with these shares, in percent. */
  costPct: z.number().positive().max(100).optional(),
  amountPaise: z.number().int().nonnegative(),
  chargesPaise: z.number().int().nonnegative().default(0),
  addedAt: z.number().int().nonnegative(),
  /** What put it there. `manual`: entered by hand. */
  source: z.string().min(1).max(30),
})
export type Entry = z.infer<typeof entryRecord>

/** What a holding in one account is for. Apart from its entries, which an import replaces. One without a record is long-term. */
export const poolRecord = z.object({
  id: z.string().min(1).max(110),
  account: entryRecord.shape.account,
  instrumentId: watchItem.shape.instrumentId,
  pool: z.enum(['long', 'swing']),
})
export type PoolRecord = z.infer<typeof poolRecord>
export type Pool = PoolRecord['pool']

/** When you last said that an account is still as it is here. Changes to its entries carry their own time. */
export const checkRecord = z.object({ id: entryRecord.shape.account, account: entryRecord.shape.account, checkedAt: z.number().int().nonnegative() })
export type AccountCheck = z.infer<typeof checkRecord>

const paise = z.number().int().nonnegative()
const exit = z.object({ date: z.iso.date(), quantity: z.number().int().positive(), amountPaise: paise, chargesPaise: paise })
export type TradeExit = z.infer<typeof exit>
/**
 * One trade you took by hand, with real money or on paper. What it made is worked out (src/domain/journal.ts), except `riskPaise`:
 * what it would have lost at its stop when it was bought, charges included, which must not move with later rates.
 */
export const tradeRecord = z.object({
  id: z.string().min(1).max(100),
  account: z.enum(['real', 'paper']),
  instrumentId: watchItem.shape.instrumentId,
  name: z.string().min(1).max(200),
  /** The strategy whose plan it was, or null for one of your own. */
  strategy: z.object({ id: z.string().min(1).max(100), version: z.number().int().min(1) }).nullable(),
  /** The config the plan was made with, or null for the built-in one. */
  configVersion: z.number().int().nullable(),
  opened: z.iso.date(),
  quantity: z.number().int().positive(),
  amountPaise: paise,
  chargesPaise: paise,
  /** For one share. */
  stopPaise: z.number().int().positive(),
  targetsPaise: z.array(z.number().int().positive()).max(5),
  riskPaise: z.number().int().positive(),
  /** In the order they were made. */
  exits: z.array(exit).max(50),
  /** The splits and bonuses that the numbers above follow already: every `per` shares became `get`. */
  splits: z.array(z.object({ date: z.iso.date(), get: z.number().int().positive(), per: z.number().int().positive() })).max(20).optional(),
  note: z.string().max(20_000),
  addedAt: z.number().int().nonnegative(),
})
export type Trade = z.infer<typeof tradeRecord>

/** What you wrote after a fall, which ends the pause it caused. `resultPaise`: what all finished sales had made by then. */
export const reviewRecord = z.object({ id: z.string().min(1).max(100), date: z.iso.date(), text: z.string().trim().min(1).max(10_000), resultPaise: z.number().int(), addedAt: z.number().int().nonnegative() })
export type Review = z.infer<typeof reviewRecord>

/** `add` never replaces what is there, so adding the same stock on two devices keeps both notes. `put` replaces. */
const op = <N extends string, T extends z.ZodType>(table: N, value: T) => [
  z.object({ table: z.literal(table), op: z.enum(['add', 'put']), value }),
  z.object({ table: z.literal(table), op: z.literal('delete'), id: z.string().min(1).max(110) }),
] as const
export const change = z.union([...op('watchlist', watchItem), ...op('scanners', scannerRecord), ...op('layouts', layoutRecord), ...op('entries', entryRecord), ...op('trades', tradeRecord), ...op('reviews', reviewRecord), ...op('pools', poolRecord), ...op('checks', checkRecord)])
export type Change = z.infer<typeof change>

/** The most changes in one request; the app sends the rest in the next one. */
export const MAX_CHANGES = 100
export const syncRequest = z.object({ changes: z.array(z.unknown()).max(MAX_CHANGES) })

export interface SyncResponse<Config = unknown> {
  watchlist: WatchItem[]
  scanners: ScannerRecord[]
  layouts: LayoutRecord[]
  /** Null where holdings are not kept: a deployment whose sign-in has no 6-digit code. */
  entries: Entry[] | null
  /** Null in the same case. */
  trades: Trade[] | null
  reviews: Review[] | null
  pools: PoolRecord[] | null
  checks: AccountCheck[] | null
  /** Positions in the request of changes that were refused, and why. The rest were applied. */
  rejected: { index: number; why: string }[]
  /** `version` is null when nothing has been saved yet, or `problem` says why the built-in values are in use. */
  config: { version: number | null; config: Config; problem?: string }
}
