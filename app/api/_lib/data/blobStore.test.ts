import { gzipSync } from 'node:zlib'
import { afterEach, expect, it, vi } from 'vitest'

const blob = vi.hoisted(() => ({ head: vi.fn(), del: vi.fn(), put: vi.fn(), list: vi.fn(), BlobNotFoundError: class extends Error {} }))
vi.mock('@vercel/blob', () => blob)
const { blobStore } = await import('./store.js')

afterEach(() => { vi.unstubAllGlobals(); vi.resetAllMocks() })

it('reads and deletes by name, without a list, which would count like an upload', async () => {
  blob.head.mockResolvedValue({ url: 'https://blob/x' })
  vi.stubGlobal('fetch', vi.fn(async () => new Response(gzipSync('{"a":1}'))))
  expect(await blobStore().getJson('x.json.gz')).toEqual({ a: 1 })
  expect(blob.head.mock.calls[0][0]).toBe('data/x.json.gz')
  await blobStore().remove(['x.json.gz'])
  expect(blob.del.mock.calls[0][0]).toEqual(['data/x.json.gz'])
  await blobStore().remove([])
  expect(blob.del).toHaveBeenCalledTimes(1)
  expect(blob.list).not.toHaveBeenCalled()
})

it('tries a failed read again, and takes only a file that is not there for missing', async () => {
  blob.head.mockRejectedValueOnce(new blob.BlobNotFoundError())
  expect(await blobStore().getJson('gone')).toBeNull()
  blob.head.mockResolvedValue({ url: 'https://blob/x' })
  const answers = vi.fn().mockRejectedValueOnce(new Error('timeout')).mockResolvedValueOnce(new Response('{"rev":3}'))
  vi.stubGlobal('fetch', answers)
  expect(await blobStore().getManifest()).toEqual({ rev: 3 })
  vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 503 })))
  await expect(blobStore().getJson('x')).rejects.toThrow('HTTP 503')
})
