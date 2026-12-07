import {
  DEFAULT_DISPATCHING_SETTINGS,
  type DispatchingSettings
} from '@/modules/dispatching/settings/domain/dispatchingSettings'
import type { MockDatabase } from '../../db/database'
import { DISPATCHING_SETTINGS_NO } from '../../fixtures/dispatching/settings'

/** The fixed limits the loading screens of Planning rely on; no screen edits them. */
export function dispatchingSettings(db: MockDatabase): DispatchingSettings {
  const row = db.dispatchingSettings.findOrFail(
    DISPATCHING_SETTINGS_NO
  ) as Partial<DispatchingSettings>
  const defaults = structuredClone(DEFAULT_DISPATCHING_SETTINGS)
  return {
    measures: { ...defaults.measures, ...(row.measures ?? {}) },
    deviation: { ...defaults.deviation, ...(row.deviation ?? {}) }
  }
}
