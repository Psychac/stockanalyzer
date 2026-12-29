import { createHmac } from 'node:crypto'

/** The 6-digit codes of an authenticator app (TOTP, RFC 6238: SHA-1, a new code every 30 seconds). */
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const STEP_MS = 30_000

/** The bytes of a base32 secret, or null when it is not one, or shorter than 16 characters. */
export function secretBytes(secret: string): Buffer | null {
  const text = secret.replace(/[\s=-]/g, '').toUpperCase()
  if (text.length < 16) return null
  const out: number[] = []
  let bits = 0, value = 0
  for (const ch of text) {
    const i = LETTERS.indexOf(ch)
    if (i < 0) return null
    value = ((value << 5) | i) & 0xfff
    bits += 5
    if (bits >= 8) { bits -= 8; out.push((value >> bits) & 0xff) }
  }
  return Buffer.from(out)
}

export function codeAt(key: Buffer, now: number): string {
  const count = Buffer.alloc(8)
  count.writeBigUInt64BE(BigInt(Math.floor(now / STEP_MS)))
  const mac = createHmac('sha1', key).update(count).digest()
  return String((mac.readUInt32BE(mac[19] & 15) & 0x7fffffff) % 1_000_000).padStart(6, '0')
}

/** The codes accepted now: this one and its neighbours, as the phone's clock may be a little off. */
export const codesNow = (key: Buffer, now: number) => [-1, 0, 1].map(i => codeAt(key, now + i * STEP_MS))
