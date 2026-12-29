import { describe, expect, it } from 'vitest'
import { codeAt, codesNow, secretBytes } from './code'

describe('sign-in codes', () => {
  // The secret and times of RFC 6238, appendix B, cut to 6 digits.
  const key = secretBytes('GEZD GNBV GY3T QOJQ GEZD GNBV GY3T QOJQ')!
  it('are the ones an authenticator app shows', () => {
    expect(key.toString()).toBe('12345678901234567890')
    for (const [s, code] of [[59, '287082'], [1111111109, '081804'], [1234567890, '005924'], [2000000000, '279037']] as const) expect(codeAt(key, s * 1000)).toBe(code)
  })
  it('are accepted for half a minute either side', () => {
    expect(codesNow(key, 59_000 + 30_000)).toContain('287082')
    expect(codesNow(key, 59_000 + 90_000)).not.toContain('287082')
  })
  it('need a proper secret', () => {
    for (const bad of ['', 'ABC', 'not a base32 secret 0189!']) expect(secretBytes(bad)).toBeNull()
  })
})
