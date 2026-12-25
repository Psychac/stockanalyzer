import type { IncomingMessage, ServerResponse } from 'node:http'

export function send(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(body))
}

/** The JSON body, whether or not the host has parsed it already. Throws when it is not JSON or is longer than `max` bytes. */
export async function readJson(req: IncomingMessage, max: number): Promise<unknown> {
  const pre = (req as { body?: unknown }).body
  if (pre && typeof pre === 'object' && !Buffer.isBuffer(pre)) return pre
  const text = typeof pre === 'string' ? pre : Buffer.isBuffer(pre) ? pre.toString('utf8') : await new Promise<string>((resolve, reject) => {
    let size = 0
    const chunks: Buffer[] = []
    req.on('data', (c: Buffer) => { size += c.length; if (size > max) { reject(new Error('too large')); req.destroy() } else chunks.push(c) })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
  return JSON.parse(text)
}

/** False when a browser says the request came from another site's page. */
export function sameOrigin(req: IncomingMessage): boolean {
  const origin = req.headers.origin
  if (typeof origin !== 'string') return true
  try { return new URL(origin).host === req.headers.host } catch { return false }
}
