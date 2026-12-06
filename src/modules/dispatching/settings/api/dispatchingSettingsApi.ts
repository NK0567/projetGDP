import httpClient from '@/core/api/httpClient'
import type { SingleResponse } from '@/types/api-response.types'
import type { DispatchingSettings, DispatchingSettingsSection } from '../domain/dispatchingSettings'

export interface DispatchingSettingsApi extends DispatchingSettings {
  modifiedAt: string
  modifiedBy: string
}

const basePath = '/dispatching/settings'

export const dispatchingSettingsApi = {
  get: () => httpClient.get<SingleResponse<DispatchingSettingsApi>>(basePath),
  /** What the bon and tour screens adapt to, readable by every signed-in user. */
  rules: () => httpClient.get<SingleResponse<DispatchingSettings>>(`${basePath}/rules`),
  updateSection: <S extends DispatchingSettingsSection>(
    section: S,
    values: DispatchingSettings[S]
  ) => httpClient.put<SingleResponse<DispatchingSettingsApi>>(`${basePath}/${section}`, values)
}
