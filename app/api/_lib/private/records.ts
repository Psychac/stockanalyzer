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

/** `add` never replaces what is there, so adding the same stock on two devices keeps both notes. `put` replaces. */
const op = <N extends string, T extends z.ZodType>(table: N, value: T) => [
  z.object({ table: z.literal(table), op: z.enum(['add', 'put']), value }),
  z.object({ table: z.literal(table), op: z.literal('delete'), id: z.string().min(1).max(100) }),
] as const
export const change = z.union([...op('watchlist', watchItem), ...op('scanners', scannerRecord)])
export type Change = z.infer<typeof change>

/** The most changes in one request; the app sends the rest in the next one. */
export const MAX_CHANGES = 100
export const syncRequest = z.object({ changes: z.array(z.unknown()).max(MAX_CHANGES) })

export interface SyncResponse<Config = unknown> {
  watchlist: WatchItem[]
  scanners: ScannerRecord[]
  /** Positions in the request of changes that were refused, and why. The rest were applied. */
  rejected: { index: number; why: string }[]
  /** `version` is null when nothing has been saved yet, or `problem` says why the built-in values are in use. */
  config: { version: number | null; config: Config; problem?: string }
}
