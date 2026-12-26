import { create } from 'zustand'
import { changesBetween } from '../config/names'
import { DEFAULT_CONFIG, configSchema, type Config, type Sizing } from '../config/schema'
import { loadCachedConfig, loadSettings, saveCachedConfig, saveSettings } from '../db/db'
import { postConfig } from '../market/private'
import type { Change as ConfigChange } from '../../api/_lib/private/config'
import type { SyncResponse } from '../../api/_lib/private/records'
import { clearProblem, errText, reportProblem } from './problems'

/** The config in use. Until this device has reached the private database, only position sizing can be changed, and only here. */
interface ConfigState {
  values: Config
  /** The saved version these values come from; null for the built-in ones. */
  version: number | null
  /** Changes are saved as versions in the private database, for every device. */
  shared: boolean
}
export const useConfig = create<ConfigState>(() => ({ values: DEFAULT_CONFIG, version: null, shared: false }))
const get = useConfig.getState
const set = useConfig.setState

const PROBLEM = 'Config'
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

const checkSizing = (sizing: unknown) => configSchema.safeParse({ sizing })

export async function loadConfig() {
  const cached = await loadCachedConfig()
  if (cached) set({ ...cached, shared: true })
  else {
    // Earlier versions saved whatever was typed. Values the server would refuse must not be offered to it on every sync.
    const own = checkSizing(await loadSettings())
    set({ values: own.success ? own.data : DEFAULT_CONFIG, version: null, shared: false })
  }
}

async function adopt(version: number | null, values: Config) {
  const now = get()
  if (now.shared && now.version === version && same(now.values, values)) return
  set({ version, values, shared: true })
  await saveCachedConfig({ version, values })
}

/** Take the config that came with a sync, which began when this device had version `had`. The first device to connect brings the sizing it already had. */
export async function receiveConfig({ version, config, problem }: SyncResponse<Config>['config'], had: number | null) {
  // A newer version of the app may have saved something this one cannot read. What this device had is better than built-in values.
  if (problem) return reportProblem(PROBLEM, problem)
  clearProblem(PROBLEM)
  const { shared, values } = get()
  // A version saved from this device while the sync was on its way is newer.
  if (shared && get().version !== had && (version ?? 0) < (get().version ?? 0)) return
  if (version === null && !shared && !same(values.sizing, DEFAULT_CONFIG.sizing)) {
    try { return await saveConfig({ section: 'sizing', values: values.sizing }, 'Moved from this device') } catch (e) { return reportProblem(PROBLEM, e) }
  }
  await adopt(version, config)
}

/** Save a new version. `base` is the version being changed. Throws when it was not saved. */
export async function saveConfig(change: ConfigChange, note: string, base = get().version ?? 0) {
  const r = await postConfig(change, note, base)
  await adopt(r.version, r.config)
}

export const useSettings = () => useConfig(s => s.values.sizing)

/** Save some values of one section for every device. Resolves to an error message, or null when saved. */
export async function saveSection<K extends keyof Config>(section: K, values: Partial<Config[K]>): Promise<string | null> {
  try {
    await saveConfig({ section, values }, changesBetween(get().values[section], values))
    return null
  } catch (e) { return errText(e) }
}

/** The same for position sizing, which can also be changed before anything is shared. */
export async function setSettings(sizing: Sizing): Promise<string | null> {
  if (get().shared) return saveSection('sizing', sizing)
  try {
    const issue = checkSizing(sizing).error?.issues[0]
    if (issue) return `${String(issue.path.at(-1))}: ${issue.message}`
    await saveSettings(sizing)
    set({ values: { ...get().values, sizing } })
    return null
  } catch (e) { return errText(e) }
}
