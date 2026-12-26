import type { Client, Row } from '@libsql/client'
import { DEFAULT_YAML } from '../../../src/config/defaults.js'
import { DEFAULT_CONFIG, type Config } from '../../../src/config/schema.js'
import { parseConfig, patchConfig } from '../../../src/config/yaml.js'
import { JOBS } from '../job.js'
import { within } from './db.js'

export interface ConfigVersion { id: number; createdAt: string; note: string }
export interface SavedConfig extends ConfigVersion { yaml: string }
/** The config in use. `version` is null when nothing is saved, or when `problem` made the built-in values take over. */
export interface ActiveConfig { version: number | null; config: Config; problem?: string }

const versionOf = (r: Row): ConfigVersion => ({ id: Number(r.id), createdAt: String(r.created_at), note: String(r.note) })

export const listVersions = async (db: Client) =>
  (await db.execute('SELECT id, created_at, note FROM config_versions ORDER BY id DESC LIMIT 100')).rows.map(versionOf)

export async function getVersion(db: Client, id?: number): Promise<SavedConfig | null> {
  const { rows: [r] } = await db.execute(id === undefined ? 'SELECT * FROM config_versions ORDER BY id DESC LIMIT 1' : { sql: 'SELECT * FROM config_versions WHERE id = ?', args: [id] })
  return r ? { ...versionOf(r), yaml: String(r.yaml) } : null
}

/** What to save: a whole document, some values of one section, or an earlier version. */
export type Change = { yaml: string } | { section: string; values: Record<string, unknown> } | { restore: number }
export type SaveResult = { ok: true; id: number; config: Config } | { ok: false; status: 400 | 404 | 409; error: string }

/** Save a new version. `base` is the version the change was made from; if another device has saved since, nothing is written. */
export async function saveConfig(db: Client, change: Change, note: string, base: number, now = Date.now()): Promise<SaveResult> {
  let yaml: string
  if ('yaml' in change) yaml = change.yaml
  else if ('restore' in change) {
    const old = await getVersion(db, change.restore)
    if (!old) return { ok: false, status: 404, error: `There is no version ${change.restore}.` }
    yaml = old.yaml
  } else {
    const current = await getVersion(db)
    yaml = patchConfig(current?.yaml ?? DEFAULT_YAML, change.section, change.values)
  }
  const parsed = parseConfig(yaml)
  if (!parsed.ok) return { ok: false, status: 400, error: parsed.error }
  // The schema also runs in the app, which does not know the jobs.
  const noJob = parsed.config.jobs.nightly.find(id => !JOBS.get(id))
  if (noJob) return { ok: false, status: 400, error: `jobs.nightly: there is no job "${noJob}". There is: ${JOBS.list.map(j => j.id).join(', ')}.` }
  const r = await db.execute({
    sql: 'INSERT INTO config_versions (created_at, yaml, note) SELECT ?, ?, ? WHERE (SELECT COALESCE(MAX(id), 0) FROM config_versions) = ?',
    args: [new Date(now).toISOString(), yaml, note, base],
  })
  if (!r.rowsAffected) return { ok: false, status: 409, error: 'The settings were changed on another device. They arrive here within a minute; then make your change again.' }
  return { ok: true, id: Number(r.lastInsertRowid), config: parsed.config }
}

export async function activeConfig(db: Client): Promise<ActiveConfig> {
  const saved = await getVersion(db)
  if (!saved) return { version: null, config: DEFAULT_CONFIG }
  const r = parseConfig(saved.yaml)
  return r.ok ? { version: saved.id, config: r.config } : { version: null, config: DEFAULT_CONFIG, problem: `Config version ${saved.id} is not valid: ${r.error}` }
}

/** For jobs, which must run whatever happens to the database: any trouble means the built-in values, and says so. */
export async function configForJob(open: () => Promise<Client> | null, timeoutMs = 5000): Promise<ActiveConfig> {
  try {
    const db = open()
    if (!db) return { version: null, config: DEFAULT_CONFIG, problem: 'No private database is set up.' }
    return await within(db.then(activeConfig), timeoutMs)
  } catch (e) {
    return { version: null, config: DEFAULT_CONFIG, problem: `The private database could not be read: ${e instanceof Error ? e.message : String(e)}` }
  }
}
