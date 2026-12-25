import { registry } from '../../api/_lib/registry'
import type { Indicator } from './indicator'
import entries from './indicators/index'

export const INDICATORS = registry<Indicator>('indicator', entries)
/** Everything a scanner rule can use. */
export const FIELDS = registry('field', INDICATORS.list.flatMap(i => i.fields))
/** Everything a chart can switch on. */
export const STUDIES = registry('chart study', INDICATORS.list.flatMap(i => i.studies ?? []))
