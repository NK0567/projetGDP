import { settingFieldIssues, type SettingField } from '@/core/utils/settingFields'

/**
 * Limits applied to the measures taken at the depot. The density range of a fuel is its reference
 * density (product sheet) plus or minus the tolerance below, so the product stays the source and
 * this page only sets how wide the range is.
 */
export interface MeasureSettings {
  densityTolerance: number
  temperatureMin: number
  temperatureMax: number
  volumeMax: number
}

/** What a dispatcher may choose for a delivery of a bon that cannot reach its point. */
export interface DeviationSettings {
  allowNewOrder: boolean
  allowDepotReturn: boolean
}

export interface DispatchingSettings {
  measures: MeasureSettings
  deviation: DeviationSettings
}

export const DISPATCHING_SETTINGS_SECTIONS = ['measures', 'deviation'] as const
export type DispatchingSettingsSection = (typeof DISPATCHING_SETTINGS_SECTIONS)[number]

export type DispatchingSettingUnit = 'density' | 'celsius' | 'liters'

type Field = SettingField<DispatchingSettingUnit>

export const DISPATCHING_SETTING_FIELDS: Record<DispatchingSettingsSection, readonly Field[]> = {
  measures: [
    { key: 'densityTolerance', kind: 'number', unit: 'density', min: 0.001, max: 0.5 },
    { key: 'temperatureMin', kind: 'number', unit: 'celsius', min: -60, max: 100 },
    { key: 'temperatureMax', kind: 'number', unit: 'celsius', min: -60, max: 100 },
    { key: 'volumeMax', kind: 'number', unit: 'liters', min: 1, max: 1_000_000 }
  ],
  deviation: [
    { key: 'allowNewOrder', kind: 'boolean' },
    { key: 'allowDepotReturn', kind: 'boolean' }
  ]
}

/** The values the company had before the page existed; an unset record reads them. */
export const DEFAULT_DISPATCHING_SETTINGS: DispatchingSettings = {
  measures: { densityTolerance: 0.025, temperatureMin: -20, temperatureMax: 60, volumeMax: 100000 },
  deviation: { allowNewOrder: true, allowDepotReturn: true }
}

export function isDispatchingSettingsSection(value: string): value is DispatchingSettingsSection {
  return (DISPATCHING_SETTINGS_SECTIONS as readonly string[]).includes(value)
}

export type DispatchingSettingIssue =
  | ReturnType<typeof settingFieldIssues>[number]
  | { field: string; code: 'minAboveMax' }
  | { field: string; code: 'noDestination' }

/** Field rules, then the rules that tie fields together. */
export function dispatchingSettingsIssues(
  section: DispatchingSettingsSection,
  values: Record<string, unknown>
): DispatchingSettingIssue[] {
  const issues: DispatchingSettingIssue[] = settingFieldIssues(
    DISPATCHING_SETTING_FIELDS[section],
    values
  )
  if (issues.length) return issues
  if (section === 'measures' && Number(values.temperatureMin) >= Number(values.temperatureMax)) {
    issues.push({ field: 'temperatureMax', code: 'minAboveMax' })
  }
  // A deviation needs a place to send the delivery: a pending order or the depot.
  if (section === 'deviation' && !values.allowNewOrder && !values.allowDepotReturn) {
    issues.push({ field: 'allowDepotReturn', code: 'noDestination' })
  }
  return issues
}

export function densityRangeOf(reference: number | null | undefined, tolerance: number) {
  if (reference == null) return { min: 0.5, max: 1.2 }
  const round = (value: number) => Math.round(value * 1000) / 1000
  return { min: round(reference - tolerance), max: round(reference + tolerance) }
}
