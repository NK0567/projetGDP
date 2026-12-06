import httpClient from '@/core/api/httpClient'
import { createCrudApi } from '@/core/factories'
import type { SingleResponse } from '@/types/api-response.types'
import type {
  BonApi,
  BonIncidentApi,
  TruckInfoApi,
  IncidentInput,
  IncidentLists,
  UnitaryBonInput
} from '../types/bon.types'

const BASE = '/dispatching/bons'
const data = <T>(response: { data: SingleResponse<T> }) => response.data.data

export const bonApi = {
  ...createCrudApi<BonApi>({ basePath: BASE }),
  incidents: (no: string) =>
    httpClient.get<SingleResponse<BonIncidentApi[]>>(`${BASE}/${no}/incidents`).then(data),
  truck: (vehicleNo: string) =>
    httpClient
      .get<SingleResponse<TruckInfoApi>>(`${BASE}/truck`, { params: { vehicleNo } })
      .then(data),
  incidentLists: () =>
    httpClient.get<SingleResponse<IncidentLists>>(`${BASE}/incident-lists`).then(data),
  createUnitary: (requestNo: string) =>
    httpClient.post<SingleResponse<BonApi>>(`${BASE}/unitary`, { requestNo }).then(data),
  updateUnitary: (no: string, input: UnitaryBonInput) =>
    httpClient.patch<SingleResponse<BonApi>>(`${BASE}/unitary/${no}`, input).then(data),
  confirmUnitary: (no: string, invoice: boolean) =>
    httpClient
      .post<SingleResponse<BonApi>>(`${BASE}/unitary/${no}/confirm`, { invoice })
      .then(data),
  incidentUnitary: (no: string, input: IncidentInput) =>
    httpClient.post<SingleResponse<BonApi>>(`${BASE}/unitary/${no}/incident`, input).then(data)
}
