import { z } from 'zod'
import { scannerSchema, validateTree } from '../domain/scanner'

export const BACKUP_APP = 'stock-analyzer'
/** Bump when the file's shape changes, and teach `parseBackup` to read the older one. */
export const BACKUP_SCHEMA = 1

const pct = z.number().min(0).max(100)

const scanner = scannerSchema.superRefine((s, ctx) => {
  const problem = validateTree(s.root, s.timeframe)
  if (problem) ctx.addIssue({ code: 'custom', message: problem, path: ['root'] })
})

const shortlistItem = z.object({
  instrumentId: z.string().regex(/^(NSE|BSE):\S+$/, 'expected an id like NSE:RELIANCE'),
  status: z.enum(['watching', 'researching', 'ready', 'rejected']),
  note: z.string().default(''),
  addedAt: z.number().int().nonnegative(),
  source: z.string().default(''),
})

const settings = z.object({
  capital: z.number().nonnegative(), riskPct: pct, maxPositionPct: pct, roundTripCostPct: pct,
  rr1: z.number().nonnegative(), rr2: z.number().nonnegative(),
}).partial()

const backup = z.object({
  scanners: z.array(scanner).default([]),
  shortlist: z.array(shortlistItem).default([]),
  settings: settings.optional(),
})
export type Backup = z.infer<typeof backup>

/** Checks an exported file completely before any of it is stored. Throws an Error that names the first problem. */
export function parseBackup(raw: unknown): Backup {
  const head = z.object({ app: z.literal(BACKUP_APP), schema: z.unknown().optional() }).safeParse(raw)
  if (!head.success) throw new Error('Not a Stock Analyzer export')
  if (head.data.schema !== BACKUP_SCHEMA) throw new Error(`Unsupported export version (${String(head.data.schema)}); this app reads version ${BACKUP_SCHEMA}.`)
  const r = backup.safeParse(raw)
  if (r.success) return r.data
  const issue = r.error.issues[0]
  throw new Error(`${issue.path.join('.') || 'file'}: ${issue.message}`)
}
