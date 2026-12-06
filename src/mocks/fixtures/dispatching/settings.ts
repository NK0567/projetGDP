import {
  DEFAULT_DISPATCHING_SETTINGS,
  type DispatchingSettings
} from '@/modules/dispatching/settings/domain/dispatchingSettings'
import type { CollectionDefinition, MockRow } from '../../db/collection'
import { seedAudit } from '../seedAudit'

export type DispatchingSettingsRow = MockRow & DispatchingSettings

export const DISPATCHING_SETTINGS_NO = 'DISPATCHING'

export const dispatchingSettingsCollection: CollectionDefinition<DispatchingSettingsRow> = {
  name: 'dispatching-settings',
  seed: () => [
    { no: DISPATCHING_SETTINGS_NO, ...structuredClone(DEFAULT_DISPATCHING_SETTINGS), ...seedAudit }
  ]
}
