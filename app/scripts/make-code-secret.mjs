// Makes the secret for the 6-digit sign-in code. Run it yourself: what it prints is a secret, so do not paste it anywhere but the two places it names.
import { randomBytes } from 'node:crypto'

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const secret = [...randomBytes(32)].map(b => LETTERS[b & 31]).join('')
console.log(`
${secret.match(/.{4}/g).join(' ')}

1. In your authenticator app, add an account by hand ("enter a setup key"): name Advofin, this key, time-based.
2. In Vercel, add it as the environment variable TOTP_SECRET (Production and Preview), then deploy again.

Every device then has to sign in again, with the password and a code.
Keep the authenticator's backup on: without it, put a new secret in Vercel.
`)
