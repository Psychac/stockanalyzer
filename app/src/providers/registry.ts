import { registry } from '../../api/_lib/registry'
import type { DataSource } from '../domain/types'
import type { ProviderEntry } from './entry'
import entries from './entries/index'

export const PROVIDERS = registry<ProviderEntry>('provider', entries)
/** Made-up prices, which must never be mixed with real ones. */
export const isSynthetic = (source: DataSource | undefined) => !!source && !!PROVIDERS.get(source)?.synthetic
