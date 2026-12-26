import { z } from 'zod'

/**
 * Zod speeds itself up by building code from text, which the content security policy forbids. It would notice and carry on, but
 * the browser reports the attempt every time. Imported first, because Zod decides when the first schema is made.
 */
z.config({ jitless: true })
