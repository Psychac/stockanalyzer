import type { IncomingMessage, ServerResponse } from 'node:http'
import { deployedRelay } from '../_lib/breezeRelay.js'

// Needs BREEZE_SECRET_KEY, and TOTP_SECRET so that signing in takes a 6-digit code (see deployedRelay).
const relay = deployedRelay()

export default function handler(req: IncomingMessage, res: ServerResponse) {
  return relay.holdings(req, res)
}
