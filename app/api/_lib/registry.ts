/** What every registry entry has. `order` places it in lists; entries without one come last, in the order given. */
export interface Entry { id: string; order?: number }

export interface Registry<T> {
  readonly list: readonly T[]
  get(id: string): T | undefined
}

/**
 * How Advofin grows: one entry per module, found by id, listed in order. The modules in a registry folder are collected into its
 * `index.ts` by vite/registries.ts, so adding one means adding one file. Shared by the app and the server, so no Vite or React here.
 */
export function registry<T extends Entry>(kind: string, entries: readonly T[]): Registry<T> {
  const byId = new Map<string, T>()
  for (const e of entries) {
    if (byId.has(e.id)) throw new Error(`Two ${kind} entries have the id "${e.id}".`)
    byId.set(e.id, e)
  }
  const place = (e: T) => e.order ?? Infinity
  const list = [...entries].sort((a, b) => (place(a) === place(b) ? 0 : place(a) - place(b)))
  return { list, get: id => byId.get(id) }
}
