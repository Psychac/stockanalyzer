import { LineCounter, isNode, parseDocument } from 'yaml'
import { configSchema, type Config } from './schema.js'

const MAX_LENGTH = 64_000

export type Parsed = { ok: true; config: Config } | { ok: false; error: string }

/** Check a config document completely. The error names the first problem and the line it is on. */
export function parseConfig(text: string): Parsed {
  if (text.length > MAX_LENGTH) return { ok: false, error: 'The config is too long.' }
  const lines = new LineCounter()
  const doc = parseDocument(text, { lineCounter: lines, prettyErrors: false })
  const at = (offset: number | undefined) => (offset === undefined ? '' : `Line ${lines.linePos(offset).line}: `)
  const bad = doc.errors[0]
  if (bad) return { ok: false, error: `${at(bad.pos[0])}${bad.message}` }
  let value: unknown
  try { value = doc.toJS({ maxAliasCount: 20 }) } catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) } }
  if (value === null || value === undefined) return { ok: false, error: 'The config is empty.' }
  const r = configSchema.safeParse(value)
  if (r.success) return { ok: true, config: r.data }
  const issue = r.error.issues[0]
  const path = issue.path.filter((k): k is string | number => typeof k !== 'symbol')
  // Point at the value itself, or at its parent when the value is missing.
  let node: unknown
  for (let n = path.length; n > 0 && !node; n--) node = doc.getIn(path.slice(0, n), true)
  return { ok: false, error: `${at(isNode(node) ? node.range?.[0] : undefined)}${path.length ? `${path.join('.')}: ` : ''}${issue.message}` }
}

/** Set some values of one section, keeping the comments and layout of everything else. */
export function patchConfig(text: string, section: string, values: Record<string, unknown>): string {
  const doc = parseDocument(text)
  for (const [k, v] of Object.entries(values)) doc.setIn([section, k], v)
  return doc.toString({ lineWidth: 0 })
}
