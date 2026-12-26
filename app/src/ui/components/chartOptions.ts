import { STUDIES } from '../../domain/fields'

/** Which studies are switched on, by study id. */
export type ChartOptions = Record<string, boolean>
/** What the chart will draw for this instrument. An index has no volume, so nothing can go in the volume strip. */
export const studiesFor = (isIndex: boolean) => STUDIES.list.filter(s => !isIndex || s.pane !== 'volume')
export const chartHeight = (options: ChartOptions, base: number) => base + STUDIES.list.filter(s => s.pane === 'own' && options[s.id]).length * 130
