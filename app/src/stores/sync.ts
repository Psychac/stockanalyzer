import { create } from 'zustand'
import { MAX_CHANGES } from '../../api/_lib/private/records'
import { applyShared, onRecorded, pendingChanges } from '../db/db'
import { onSignIn } from '../market/auth'
import { PrivateError, postChanges, type PrivateErrorKind } from '../market/private'
import { receiveConfig, useConfig } from './config'
import { clearProblem, errText, reportProblem } from './problems'

/**
 * Keeps this device and the private database in step. Every change is saved here first and queued, so the app works offline; a
 * sync sends the queue and takes back everything, with whatever was changed meanwhile put on top.
 */
interface SyncState {
  status: 'off' | 'syncing' | 'ok' | PrivateErrorKind
  message: string | null
  /** The last sync that worked (epoch ms). */
  at: number | null
  /** Changes made here that the other devices do not have yet. */
  pending: number
}
export const useSync = create<SyncState>(() => ({ status: 'off', message: null, at: null, pending: 0 }))
const set = useSync.setState

const POLL_MS = 60_000
const REFUSED = 'Changes the server refused'

let running: Promise<void> | null = null
let again = false
/** Counts the sign-outs. */
let signOuts = 0
/** After signing out: an answer still on its way would put holdings back on this device. */
export function dropSync() {
  signOuts++
  set({ status: 'signedOut', message: null })
}

let onPulled: () => Promise<void> = async () => undefined

/** One at a time. Called while one is running, it runs once more afterwards. */
export function syncNow(): Promise<void> {
  if (running) { again = true; return running }
  running = (async () => {
    do { again = false; await once() } while (again)
  })().finally(() => { running = null })
  return running
}

async function once() {
  const before = signOuts
  set({ status: 'syncing', message: null })
  try {
    let more = true
    while (more) {
      const queue = await pendingChanges()
      const batch = queue.slice(0, MAX_CHANGES)
      const had = useConfig.getState().version
      const r = await postChanges(batch.map(q => q.change))
      // What was sent stays queued: sending it again changes nothing.
      if (signOuts !== before) return
      const refused = new Set(r.rejected.map(x => x.index))
      await applyShared(r, batch.filter((_, i) => !refused.has(i)).map(q => q.seq))
      if (r.rejected.length) reportProblem(REFUSED, r.rejected[0].why)
      else clearProblem(REFUSED)
      await receiveConfig(r.config, had)
      // Refused changes stay on this device and in the queue, so only go on while something is getting through.
      more = queue.length > batch.length && refused.size < batch.length
    }
    await onPulled()
    set({ status: 'ok', at: Date.now(), pending: (await pendingChanges()).length })
  } catch (e) {
    if (signOuts !== before) return
    set({ status: e instanceof PrivateError ? e.kind : 'failed', message: errText(e), pending: (await pendingChanges()).length })
  }
}

/** Sync now, after every change, when the app is looked at again, and every minute while it is open. */
export function startSync(pulled: () => Promise<void>) {
  onPulled = pulled
  onRecorded(() => void syncNow())
  onSignIn(() => void syncNow())
  const retry = () => {
    const { status } = useSync.getState()
    if (document.visibilityState === 'visible' && status !== 'signedOut' && status !== 'unavailable') void syncNow()
  }
  document.addEventListener('visibilitychange', retry)
  window.addEventListener('online', retry)
  setInterval(retry, POLL_MS)
  return syncNow()
}
