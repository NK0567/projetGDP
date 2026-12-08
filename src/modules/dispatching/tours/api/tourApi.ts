import httpClient from '@/core/api/httpClient'
import { createCrudApi, resourcePath } from '@/core/factories'
import type { SingleResponse } from '@/types/api-response.types'
import type { TourApi, PlanEntry, TourOptionsApi, TourVehicleInput } from '../types/tour.types'

const BASE = '/dispatching/tours'

export interface TourHeaderInput {
  description: string
  depotSiteNo: string
  loadingDate: string
  validUntil: string | null
  region: string
  requestNos: string[]
  vehicles: TourVehicleInput[]
}

const data = <T>(promise: Promise<{ data: SingleResponse<T> }>) => promise.then((r) => r.data.data)

export const tourApi = {
  ...createCrudApi<TourApi>({ basePath: BASE }),
  options: (except?: string) =>
    data(
      httpClient.get<SingleResponse<TourOptionsApi>>(`${BASE}/options`, {
        params: except ? { except } : {}
      })
    ),
  validate: (no: string) =>
    data(httpClient.post<SingleResponse<TourApi>>(`${resourcePath(BASE, no)}/validate`, {})),
  dispatch: (no: string) =>
    data(httpClient.post<SingleResponse<TourApi>>(`${resourcePath(BASE, no)}/dispatch`, {})),
  review: (no: string) =>
    data(httpClient.post<SingleResponse<TourApi>>(`${resourcePath(BASE, no)}/review`, {})),
  propose: (no: string, dryRun = false) =>
    data(httpClient.post<SingleResponse<TourApi>>(`${resourcePath(BASE, no)}/propose`, { dryRun })),
  savePlan: (no: string, entries: PlanEntry[], dryRun = false) =>
    data(
      httpClient.put<SingleResponse<TourApi>>(`${resourcePath(BASE, no)}/plan`, { entries, dryRun })
    )
}
