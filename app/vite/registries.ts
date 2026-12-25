import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import type { Plugin } from 'vite'

/** Folders where every module is one registry entry (its default export). */
export const REGISTRY_DIRS = ['src/domain/indicators', 'src/domain/scanners', 'src/providers/entries', 'api/_lib/sources', 'api/_lib/jobs']

const isEntry = (file: string) => /^[a-z][\w-]*\.tsx?$/i.test(file) && !/^index\.|\.test\./.test(file)

/** The `index.ts` of a registry folder. Imports end in .js because the Vercel functions run as plain Node modules. */
export function indexSource(files: string[]): string {
  const names = files.filter(isEntry).map(f => f.replace(/\.tsx?$/, '')).sort()
  const local = (n: string) => `_${n.replace(/\W/g, '_')}`
  return [
    '// Written by vite/registries.ts from the files in this folder. Do not edit: add or remove a file instead.',
    ...names.map(n => `import ${local(n)} from './${n}.js'`),
    '',
    `export default [${names.map(local).join(', ')}]`,
    '',
  ].join('\n')
}

/** Write a folder's index if it is out of date. Returns whether it changed. */
export function writeIndex(dir: string): boolean {
  const file = join(dir, 'index.ts')
  const next = indexSource(readdirSync(dir))
  if (existsSync(file) && readFileSync(file, 'utf8').replaceAll('\r\n', '\n') === next) return false
  writeFileSync(file, next)
  return true
}

/**
 * Keeps the registry indexes in step with their folders in dev, test and build. They are committed, because `tsc` and Vercel's
 * function build read them without Vite; CI fails when a committed one is out of date.
 */
export function registries(): Plugin {
  let dirs: string[] = []
  return {
    name: 'registries',
    configResolved(config) {
      dirs = REGISTRY_DIRS.map(d => resolve(config.root, d))
      dirs.forEach(writeIndex)
    },
    configureServer(server) {
      const update = (path: string) => {
        const dir = resolve(dirname(path))
        if (dirs.includes(dir) && isEntry(basename(path))) writeIndex(dir)
      }
      server.watcher.add(dirs)
      server.watcher.on('add', update).on('unlink', update)
    },
  }
}
