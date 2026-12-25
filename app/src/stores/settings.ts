import { create } from 'zustand'
import { DEFAULT_SETTINGS, saveSettings, type Settings } from '../db/db'

export const useSettings = create<Settings>(() => DEFAULT_SETTINGS)

export async function setSettings(s: Settings) {
  useSettings.setState(s, true)
  await saveSettings(s)
}
