import { z } from 'zod'
import { calendarIssues } from '../../../src/domain/calendar.js'
import { istDay, realNet } from '../data/ingest.js'
import type { Job } from '../job.js'
import holidays from '../sources/holidays.js'
import type { Net } from '../source.js'

/** Compares NSE's holiday list with the one in the app (src/domain/calendar.ts). It only warns: the list is corrected there. */
export const calendarJob = (net: Net, now: () => number = Date.now): Job<Record<string, never>> => ({
  id: 'calendar', order: 2, label: 'Market holidays', params: z.strictObject({}),
  about: "Compares NSE's holiday list with the one in the app, and warns when they differ. It changes nothing by itself.",
  actions: [{ label: 'Check now', params: {} }],
  async run(_params, { config }) {
    const today = istDay(now())
    try {
      const listed = holidays.parse(await holidays.fetch(net, today, config.market))
      const warnings = calendarIssues(listed, today)
      const years = [...new Set(listed.map(h => h.date.slice(0, 4)))].sort().join(' and ')
      return { state: 'done', summary: warnings.length ? `NSE's list for ${years} differs from the one in the app.` : `NSE's list for ${years} agrees with the one in the app.`, warnings, sources: [{ id: holidays.id, day: today }] }
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e)
      return { state: 'failed', summary: `NSE's holiday list could not be read: ${why}. The app goes on with its own list.`, sources: [{ id: holidays.id, error: why }] }
    }
  },
})

export default calendarJob(realNet)
