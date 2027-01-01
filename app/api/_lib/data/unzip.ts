import { crc32, inflateRawSync } from 'node:zlib'

/** Far above the largest daily file, which is under 1 MB. */
const MOST = 50_000_000

/** The one file in a zip, as the exchanges pack their old daily files. Throws when it is damaged or holds anything else. */
export function unzipOne(bytes: Uint8Array): { name: string; data: Buffer } {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const bad = (why: string) => new Error(`The zip file is unusable: ${why}`)
  // The list of contents is at the end. The sizes in front of the file itself may be left at 0.
  const end = b.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'))
  if (end < 0 || end + 22 > b.length) throw bad('it is not complete')
  if (b.readUInt16LE(end + 10) !== 1) throw bad('it does not hold exactly one file')
  const at = b.readUInt32LE(end + 16)
  if (at + 46 > b.length || b.readUInt32LE(at) !== 0x02014b50) throw bad('its contents are not listed')
  const method = b.readUInt16LE(at + 10), sum = b.readUInt32LE(at + 16), packed = b.readUInt32LE(at + 20), size = b.readUInt32LE(at + 24), head = b.readUInt32LE(at + 42)
  const name = b.toString('latin1', at + 46, at + 46 + b.readUInt16LE(at + 28))
  if (head + 30 > b.length || b.readUInt32LE(head) !== 0x04034b50) throw bad('the file in it is missing')
  if (size > MOST) throw bad('the file in it is too large')
  const from = head + 30 + b.readUInt16LE(head + 26) + b.readUInt16LE(head + 28)
  const body = b.subarray(from, from + packed)
  if (method !== 0 && method !== 8) throw bad('it is packed in an unknown way')
  const data = method === 8 ? inflateRawSync(body, { maxOutputLength: MOST }) : body
  if (data.length !== size || crc32(data) !== sum) throw bad('the file in it is damaged')
  return { name, data }
}
