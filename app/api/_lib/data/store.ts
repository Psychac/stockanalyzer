import { gunzipSync, gzipSync } from 'node:zlib'
import { BlobNotFoundError, del, head, put } from '@vercel/blob'
import type { Exchange, Part } from './history.js'

/** `rev` counts rewrites of the published files; a client whose cache has a lower rev downloads again even for the same date. */
export interface FileRef { file: string; date: string; rev?: number }

export interface Manifest {
  version: 1
  /** Version of the rules that built the published data (see DATA_VERSION). A mismatch makes the next ingest rebuild. */
  dataVersion?: number
  /** Last session folded into the history, or null before the first run. */
  latestDate: string | null
  /** The last session of each exchange: one whose file is late or broken stays behind `latestDate` until it has caught up. */
  latest?: Partial<Record<Exchange, string>>
  /** One snapshot per exchange, and one of its inactive stocks, which only the server reads. Each has its own date. */
  snapshots: Partial<Record<Part, FileRef>>
  /** Single-day updates after the snapshots, oldest first, one file per part per day. */
  deltas: (FileRef & { ex: Part })[]
  /** `date` is the last session every index has; some may be newer. */
  indices: FileRef | null
  /** Which stocks are under surveillance. NSE's list can come out hours after the prices, so it has a date of its own. */
  surveillance?: FileRef | null
  /** Company metadata (ISIN, names, industries) and the search list, both rebuilt when a snapshot is written. */
  meta: FileRef | null
  search: FileRef | null
  /** Whole-market summary (breadth, highs and lows, top movers) for the latest session. */
  pulse: FileRef | null
  rev: number
  updatedAt: string
  /**
   * A rebuild in progress. Clients ignore it and keep using the fields above; it is swapped in (and removed) once it has caught
   * up with `latestDate`, so a rebuild cut short by the time budget never publishes a partial history.
   */
  staging?: Manifest
  /** From which day on the splits still have to be compared with NSE's list, when it could not be read. */
  unchecked?: string
  /** On a rebuild in progress that only reads the days from this one on again. */
  refetch?: string
  /** Files no longer used, waiting to be deleted: a cached copy of an older manifest may still point at them. */
  retired?: { file: string; at: number }[]
  /** Public URLs by file name, so clients need no knowledge of the storage host. */
  urls: Record<string, string>
}

export const emptyManifest = (): Manifest => ({ version: 1, latestDate: null, snapshots: {}, deltas: [], indices: null, meta: null, search: null, pulse: null, rev: 0, updatedAt: new Date(0).toISOString(), urls: {} })

/** Where data files live. Blob in production, memory in tests. Everything is stored gzipped except the manifest. */
export interface Store {
  getManifest(): Promise<Manifest | null>
  putManifest(m: Manifest): Promise<void>
  getJson<T>(file: string): Promise<T | null>
  /** Returns the public URL. `maxAge`: seconds it may be cached, for a file that will be written again under the same name. */
  putJson(file: string, value: unknown, maxAge?: number): Promise<string>
  remove(files: string[]): Promise<void>
}

const gz = (v: unknown) => gzipSync(Buffer.from(JSON.stringify(v)), { level: 9 })

/** A read or write that hangs would otherwise hold the whole job until the host ends it. */
const PATIENCE = 30_000, TRIES = 3

/**
 * Files are looked up by name, never listed: a list counts as one of the 2,000 advanced operations a month, like an upload, and a
 * lookup does not. Deleting is free.
 */
export function blobStore(token?: string): Store {
  const opts = token ? { token } : {}
  /** Null only when there is no such file. Anything else throws, so that a fault is never taken for a missing file. */
  const read = async (pathname: string): Promise<Buffer | null> => {
    for (let attempt = 1; ; attempt++) {
      const abortSignal = AbortSignal.timeout(PATIENCE)
      try {
        const { url } = await head(pathname, { ...opts, abortSignal })
        const res = await fetch(`${url}?t=${Date.now()}`, { signal: abortSignal })
        if (!res.ok) throw new Error(`${pathname} could not be read: HTTP ${res.status}`)
        return Buffer.from(await res.arrayBuffer())
      } catch (e) {
        if (e instanceof BlobNotFoundError) return null
        if (attempt === TRIES) throw e
      }
    }
  }
  return {
    async getManifest() {
      const b = await read('data/manifest.json')
      return b && (JSON.parse(b.toString('utf8')) as Manifest)
    },
    async putManifest(m) {
      // Short CDN lifetime: clients should see a new day within minutes, but a burst of clients should not all reach the origin.
      await put('data/manifest.json', JSON.stringify(m), { access: 'public', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json', cacheControlMaxAge: 300, abortSignal: AbortSignal.timeout(PATIENCE), ...opts })
    },
    async getJson<T>(file: string) {
      const b = await read(`data/${file}`)
      return b && (JSON.parse(gunzipSync(b).toString('utf8')) as T)
    },
    async putJson(file, value, maxAge = 31_536_000) {
      // Files are immutable per name (dated), so they can be cached for a long time.
      const r = await put(`data/${file}`, gz(value), { access: 'public', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/octet-stream', cacheControlMaxAge: maxAge, abortSignal: AbortSignal.timeout(2 * PATIENCE), ...opts })
      return r.url
    },
    async remove(files) {
      if (files.length) await del(files.map(f => `data/${f}`), opts)
    },
  }
}

/** In-memory store for tests and local runs. */
export function memoryStore(): Store & { files: Map<string, Buffer>; manifest: () => Manifest | null; puts: () => number } {
  const files = new Map<string, Buffer>()
  let manifest: Manifest | null = null
  let puts = 0
  return {
    files, manifest: () => manifest, puts: () => puts,
    async getManifest() { return manifest ? (JSON.parse(JSON.stringify(manifest)) as Manifest) : null },
    async putManifest(m) { puts++; manifest = JSON.parse(JSON.stringify(m)) as Manifest },
    async getJson<T>(file: string) { const b = files.get(file); return b ? (JSON.parse(gunzipSync(b).toString('utf8')) as T) : null },
    async putJson(file, value) { puts++; files.set(file, gz(value)); return `memory://${file}` },
    async remove(names) { for (const n of names) files.delete(n) },
  }
}
